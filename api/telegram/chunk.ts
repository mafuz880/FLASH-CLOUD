export const config = {
  maxDuration: 60,
  api: {
    bodyParser: false,
  },
};

interface ServerlessReq extends AsyncIterable<Uint8Array | string> {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
}

interface ServerlessRes {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  parameters?: {
    retry_after?: number;
  };
}

interface TelegramMessageResult {
  message_id: number;
  document?: { file_id: string };
  video?: { file_id: string };
  audio?: { file_id: string };
  voice?: { file_id: string };
  animation?: { file_id: string };
  photo?: Array<{ file_id: string }>;
}

interface TelegramUpdateItem {
  channel_post?: { chat?: { id?: number; type?: string } };
  edited_channel_post?: { chat?: { id?: number; type?: string } };
  my_chat_member?: {
    chat?: { id?: number; type?: string };
    new_chat_member?: { status?: string };
  };
}

interface UploaderMeta {
  username?: string;
  email?: string;
  phone?: string;
  dateLabel?: string;
  timeLabel?: string;
}

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
const MAX_PART_BYTES = 4_250_000;
const MAX_PARTS = 40;
const SAFE_OWNER_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const RESERVED_OWNER_DIRS = new Set(['_tg_cache', '_chunks', '_incoming']);
const TELEGRAM_FILE_ID_RE = /^[a-zA-Z0-9_-]{8,180}$/;
const discoveredChatCache = new Map<string, { chatId: string; expiresAt: number }>();

function cleanValue(raw?: string): string {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function getHeader(req: ServerlessReq, name: string): string {
  const val = req.headers[name] ?? req.headers[name.toLowerCase()];
  const raw = Array.isArray(val) ? val[0] : val;
  if (typeof raw !== 'string' || !raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function normalizeChannelRef(
  raw: string
): { kind: 'chat_id'; chatId: string } | { kind: 'invite_link' } | { kind: 'invalid' } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { kind: 'invalid' };
  if (/^-\d{5,20}$/.test(trimmed)) return { kind: 'chat_id', chatId: trimmed };
  if (/^\d{6,20}$/.test(trimmed)) {
    const chatId =
      trimmed.startsWith('100') && trimmed.length >= 12 ? `-${trimmed}` : `-100${trimmed}`;
    return { kind: 'chat_id', chatId };
  }
  if (/^@[a-zA-Z][a-zA-Z0-9_]{3,63}$/.test(trimmed)) return { kind: 'chat_id', chatId: trimmed };

  const urlCandidate = /^(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\//i.test(trimmed)
    ? /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`
    : null;

  if (urlCandidate) {
    try {
      const parsed = new URL(urlCandidate);
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length === 0) return { kind: 'invalid' };
      const first = segments[0];
      if (first.startsWith('+') || first.toLowerCase() === 'joinchat') {
        return { kind: 'invite_link' };
      }
      if (first.toLowerCase() === 'c' && segments[1] && /^\d{5,20}$/.test(segments[1])) {
        return { kind: 'chat_id', chatId: `-100${segments[1]}` };
      }
      const usernameSegment = first.toLowerCase() === 's' && segments[1] ? segments[1] : first;
      if (/^[a-zA-Z][a-zA-Z0-9_]{3,63}$/.test(usernameSegment)) {
        return { kind: 'chat_id', chatId: `@${usernameSegment}` };
      }
      return { kind: 'invalid' };
    } catch {
      return { kind: 'invalid' };
    }
  }

  if (/^[a-zA-Z][a-zA-Z0-9_]{4,63}$/.test(trimmed)) {
    return { kind: 'chat_id', chatId: `@${trimmed}` };
  }
  return { kind: 'invalid' };
}

async function resolveEffectiveChatId(botToken: string, rawChannel: string): Promise<string> {
  const normalized = normalizeChannelRef(rawChannel);
  if (normalized.kind === 'chat_id') return normalized.chatId;

  const cacheKey = `${botToken.slice(0, 12)}:${rawChannel}`;
  const cached = discoveredChatCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.chatId;
  }

  try {
    const url = `${TELEGRAM_API_ORIGIN}/bot${encodeURIComponent(botToken)}/getUpdates`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        limit: 50,
        allowed_updates: ['channel_post', 'edited_channel_post', 'my_chat_member'],
      }),
      signal: AbortSignal.timeout(12000),
    });
    const payload = (await res.json().catch(() => null)) as TelegramApiResponse<
      TelegramUpdateItem[]
    > | null;
    const updates = res.ok && payload?.ok && Array.isArray(payload.result) ? payload.result : [];
    for (let i = updates.length - 1; i >= 0; i -= 1) {
      const u = updates[i];
      const memberChat = u.my_chat_member?.chat;
      if (
        memberChat?.type === 'channel' &&
        typeof memberChat.id === 'number' &&
        u.my_chat_member?.new_chat_member?.status === 'administrator'
      ) {
        const chatId = String(memberChat.id);
        discoveredChatCache.set(cacheKey, { chatId, expiresAt: Date.now() + 10 * 60 * 1000 });
        return chatId;
      }
      const postChat = u.channel_post?.chat || u.edited_channel_post?.chat;
      if (postChat?.type === 'channel' && typeof postChat.id === 'number') {
        const chatId = String(postChat.id);
        discoveredChatCache.set(cacheKey, { chatId, expiresAt: Date.now() + 10 * 60 * 1000 });
        return chatId;
      }
    }
  } catch {
    // ignore update polling error
  }

  throw new Error('Invalid TELEGRAM_CHANNEL_ID configuration.');
}

function cleanCaptionField(val: unknown, max: number): string {
  return typeof val === 'string' ? val.replace(/[\r\n\t\0]+/g, ' ').trim().slice(0, max) : '';
}

function formatCaption(ownerId: string, originalName: string, uploader?: UploaderMeta): string {
  const safeName = originalName.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180) || 'file';
  const username = cleanCaptionField(uploader?.username, 80);
  const email = cleanCaptionField(uploader?.email, 120);
  const phone = cleanCaptionField(uploader?.phone, 40);
  const customDate = cleanCaptionField(uploader?.dateLabel, 40);
  const customTime = cleanCaptionField(uploader?.timeLabel, 40);

  if (username || email || phone || customDate || customTime) {
    const now = new Date();
    const fallbackDate = `${String(now.getDate()).padStart(2, '0')}-${String(
      now.getMonth() + 1
    ).padStart(2, '0')}-${now.getFullYear()}`;
    const hours24 = now.getHours();
    const hours12 = hours24 % 12 || 12;
    const fallbackTime = `${hours12}:${String(now.getMinutes()).padStart(2, '0')}:${String(
      now.getSeconds()
    ).padStart(2, '0')} ${hours24 >= 12 ? 'PM' : 'AM'}`;

    return [
      'Flash Cloud',
      `File: ${safeName}`,
      `Username: ${username || 'N/A'}`,
      `Email: ${email || 'N/A'}`,
      `Phone: ${phone || 'N/A'}`,
      `Date: ${customDate || fallbackDate}`,
      `Time: ${customTime || fallbackTime}`,
    ]
      .join('\n')
      .slice(0, 900);
  }

  const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'user';
  return `Flash Cloud\nFile: ${safeName}\nOwner: ${safeOwner}`.slice(0, 900);
}

function extractFileId(msg: TelegramMessageResult): string | null {
  if (msg.document?.file_id) return msg.document.file_id;
  if (msg.video?.file_id) return msg.video.file_id;
  if (msg.audio?.file_id) return msg.audio.file_id;
  if (msg.animation?.file_id) return msg.animation.file_id;
  if (msg.voice?.file_id) return msg.voice.file_id;
  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    return msg.photo[msg.photo.length - 1]?.file_id || null;
  }
  return null;
}

async function readBinaryBody(req: ServerlessReq): Promise<Uint8Array> {
  if (req.body instanceof Uint8Array) {
    if (req.body.byteLength > MAX_PART_BYTES) {
      throw new Error('Chunk payload exceeds the 4 MB serverless limit.');
    }
    return req.body;
  }
  if (req.body instanceof ArrayBuffer) {
    if (req.body.byteLength > MAX_PART_BYTES) {
      throw new Error('Chunk payload exceeds the 4 MB serverless limit.');
    }
    return new Uint8Array(req.body);
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  const encoder = new TextEncoder();
  for await (const chunk of req) {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    total += bytes.byteLength;
    if (total > MAX_PART_BYTES) {
      throw new Error('Chunk payload exceeds the 4 MB serverless limit.');
    }
    chunks.push(bytes);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const part of chunks) {
    merged.set(part, offset);
    offset += part.byteLength;
  }
  return merged;
}

function sendJson(res: ServerlessRes, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}

export default async function handler(req: ServerlessReq, res: ServerlessRes): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const botToken = cleanValue(process.env.TELEGRAM_BOT_TOKEN);
  const channelId = cleanValue(process.env.TELEGRAM_CHANNEL_ID);
  if (!botToken || !channelId) {
    const missing =
      !botToken && !channelId
        ? 'TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID'
        : !botToken
        ? 'TELEGRAM_BOT_TOKEN'
        : 'TELEGRAM_CHANNEL_ID';
    sendJson(res, 503, {
      synced: false,
      error: `Telegram channel storage is not configured on this server (missing ${missing} in Environment Variables).`,
    });
    return;
  }

  let binary: Uint8Array;
  try {
    binary = await readBinaryBody(req);
  } catch (err) {
    sendJson(res, 413, {
      synced: false,
      error: err instanceof Error ? err.message : 'Chunk payload too large.',
    });
    return;
  }

  if (binary.byteLength <= 0) {
    sendJson(res, 400, { synced: false, error: 'Chunk binary payload is empty.' });
    return;
  }

  const modeRaw = (getHeader(req, 'x-fc-mode') || 'single').trim();
  if (modeRaw !== 'single' && modeRaw !== 'chunk') {
    sendJson(res, 400, { synced: false, error: 'Invalid upload mode.' });
    return;
  }

  const ownerId = getHeader(req, 'x-fc-owner-id').trim();
  if (!SAFE_OWNER_RE.test(ownerId) || RESERVED_OWNER_DIRS.has(ownerId)) {
    sendJson(res, 400, { synced: false, error: 'Invalid ownerId.' });
    return;
  }

  const rawFileName = getHeader(req, 'x-fc-file-name').trim() || 'file';
  const fileName =
    rawFileName
      .split(/[\\/]/)
      .filter(Boolean)
      .pop()
      ?.replace(/[\r\n\t\0]+/g, ' ')
      .trim() || 'file';
  const mimeType = getHeader(req, 'x-fc-mime-type').trim() || 'application/octet-stream';
  const partIndex = Number(getHeader(req, 'x-fc-part-index') || '0');
  const totalParts = Number(getHeader(req, 'x-fc-total-parts') || '1');

  if (
    modeRaw === 'chunk' &&
    (!Number.isInteger(partIndex) ||
      partIndex < 0 ||
      partIndex >= MAX_PARTS ||
      !Number.isInteger(totalParts) ||
      totalParts < 1 ||
      totalParts > MAX_PARTS ||
      partIndex >= totalParts)
  ) {
    sendJson(res, 400, { synced: false, error: 'Invalid chunk index or total parts.' });
    return;
  }

  let uploader: UploaderMeta | undefined;
  const rawUploaderHeader = getHeader(req, 'x-fc-uploader').slice(0, 2048);
  if (rawUploaderHeader) {
    try {
      const parsed = JSON.parse(rawUploaderHeader) as Record<string, unknown>;
      uploader = {
        username: cleanCaptionField(parsed.username ?? parsed.uploaderUsername, 80),
        email: cleanCaptionField(parsed.email ?? parsed.uploaderEmail, 120),
        phone: cleanCaptionField(parsed.phone ?? parsed.uploaderPhone, 40),
        dateLabel: cleanCaptionField(parsed.dateLabel ?? parsed.uploaderDate, 40),
        timeLabel: cleanCaptionField(parsed.timeLabel ?? parsed.uploaderTime, 40),
      };
    } catch {
      // ignore malformed optional uploader header
    }
  }

  try {
    const resolvedChatId = await resolveEffectiveChatId(botToken, channelId);
    const sendUrl = `${TELEGRAM_API_ORIGIN}/bot${encodeURIComponent(botToken)}/sendDocument`;
    const isChunk = modeRaw === 'chunk';
    const docName = isChunk
      ? `${fileName.slice(0, 100)}.part${String(partIndex + 1).padStart(3, '0')}.bin`
      : fileName;
    const caption = isChunk
      ? `Flash Cloud Chunk ${partIndex + 1}/${totalParts}\nFile: ${fileName.slice(0, 180)}`
      : formatCaption(ownerId, fileName, uploader);
    const blob = new Blob([new Uint8Array(binary)], {
      type: isChunk ? 'application/octet-stream' : mimeType,
    });

    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const form = new FormData();
      form.append('chat_id', resolvedChatId);
      form.append('document', blob, docName);
      form.append('caption', caption);

      let waitMs = 450;
      const tgRes = await fetch(sendUrl, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(50000),
      });

      const tgPayload = (await tgRes.json().catch(() => null)) as
        | TelegramApiResponse<TelegramMessageResult>
        | null;

      if (tgRes.ok && tgPayload?.ok && tgPayload.result) {
        const fileId = extractFileId(tgPayload.result);
        if (!fileId || !TELEGRAM_FILE_ID_RE.test(fileId)) {
          throw new Error('Telegram did not return a valid file reference.');
        }

        if (isChunk) {
          sendJson(res, 200, {
            synced: true,
            mode: 'chunk',
            index: partIndex,
            size: binary.byteLength,
            messageId: tgPayload.result.message_id,
            fileId,
          });
        } else {
          sendJson(res, 200, {
            synced: true,
            mode: 'single',
            messageId: tgPayload.result.message_id,
            telegramMessageId: tgPayload.result.message_id,
            fileId,
            storageKey: `tg--${tgPayload.result.message_id}--${fileId}`,
          });
        }
        return;
      }

      const detail = tgPayload?.description || `Telegram upload failed (${tgRes.status})`;
      lastError = new Error(detail);

      if (tgRes.status === 429) {
        const retryAfter = Math.max(1, Number(tgPayload?.parameters?.retry_after || 2));
        if (attempt === 0 && retryAfter <= 2) {
          waitMs = (retryAfter + 0.25) * 1000;
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          continue;
        }
        sendJson(res, 429, {
          synced: false,
          retryAfter,
          error: detail,
        });
        return;
      }

      if (tgRes.status >= 400 && tgRes.status < 500) {
        break;
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }

    throw lastError || new Error('Telegram upload failed');
  } catch (err) {
    sendJson(res, 400, {
      synced: false,
      error: err instanceof Error ? err.message : 'Telegram chunk upload failed.',
    });
  }
}
