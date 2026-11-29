export const config = {
  maxDuration: 60,
};

interface ServerlessReq extends AsyncIterable<Uint8Array | string> {
  method?: string;
  body?: unknown;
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

interface ManifestPart {
  index: number;
  size: number;
  messageId: number;
  fileId: string;
}

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
const MAX_JSON_BODY_BYTES = 256 * 1024;
const MAX_PART_BYTES = 20 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 100 * 1024 * 1024;
const MAX_PARTS = 40;
const SAFE_OWNER_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const RESERVED_OWNER_DIRS = new Set(['_tg_cache', '_chunks', '_incoming']);
const TELEGRAM_FILE_ID_RE = /^[a-zA-Z0-9_-]{8,180}$/;
const SAFE_MIME_RE = /^(image|video|audio|application|text)\/[a-zA-Z0-9.+_-]+$/;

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
        return String(memberChat.id);
      }
      const postChat = u.channel_post?.chat || u.edited_channel_post?.chat;
      if (postChat?.type === 'channel' && typeof postChat.id === 'number') {
        return String(postChat.id);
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

function formatCaption(ownerId: string, labelName: string, uploader?: UploaderMeta): string {
  const safeName = labelName.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180) || 'file';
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

async function readJsonBody(req: ServerlessReq): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    const parsed = JSON.parse(req.body) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  const encoder = new TextEncoder();
  for await (const chunk of req) {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    totalBytes += bytes.byteLength;
    if (totalBytes > MAX_JSON_BODY_BYTES) {
      throw new Error('Request payload too large.');
    }
    chunks.push(bytes);
  }
  if (chunks.length === 0) return {};
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const part of chunks) {
    merged.set(part, offset);
    offset += part.byteLength;
  }
  const text = new TextDecoder().decode(merged).trim();
  if (!text) return {};
  const parsed = JSON.parse(text) as unknown;
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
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

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, 400, {
      synced: false,
      error: err instanceof Error ? err.message : 'Invalid JSON payload.',
    });
    return;
  }

  const ownerId = typeof body.ownerId === 'string' ? body.ownerId.trim() : '';
  if (!SAFE_OWNER_RE.test(ownerId) || RESERVED_OWNER_DIRS.has(ownerId)) {
    sendJson(res, 400, { synced: false, error: 'Invalid ownerId.' });
    return;
  }

  const totalSize = Number(body.totalSize);
  if (!Number.isInteger(totalSize) || totalSize <= 0 || totalSize > MAX_MANIFEST_BYTES) {
    sendJson(res, 400, { synced: false, error: 'Total file size exceeds the 100 MB limit.' });
    return;
  }

  const rawParts = Array.isArray(body.parts) ? body.parts : [];
  if (rawParts.length === 0 || rawParts.length > MAX_PARTS) {
    sendJson(res, 400, { synced: false, error: 'Invalid manifest parts count.' });
    return;
  }

  const parts: ManifestPart[] = [];
  for (const raw of rawParts) {
    const rec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const index = Number(rec.index);
    const size = Number(rec.size);
    const messageId = Number(rec.messageId);
    const fileId = typeof rec.fileId === 'string' ? rec.fileId.trim() : '';

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= rawParts.length ||
      !Number.isInteger(size) ||
      size <= 0 ||
      size > MAX_PART_BYTES ||
      !Number.isSafeInteger(messageId) ||
      messageId <= 0 ||
      !TELEGRAM_FILE_ID_RE.test(fileId)
    ) {
      sendJson(res, 400, { synced: false, error: 'Invalid chunk reference inside manifest.' });
      return;
    }
    parts.push({ index, size, messageId, fileId });
  }

  parts.sort((a, b) => a.index - b.index);
  let summedSize = 0;
  for (let i = 0; i < parts.length; i += 1) {
    if (parts[i].index !== i) {
      sendJson(res, 400, { synced: false, error: 'Manifest parts must be sequential with no gaps.' });
      return;
    }
    summedSize += parts[i].size;
  }
  if (summedSize !== totalSize) {
    sendJson(res, 400, { synced: false, error: 'Manifest part sizes do not match total file size.' });
    return;
  }

  const rawName = typeof body.fileName === 'string' ? body.fileName.trim() : 'file';
  const fileName =
    rawName
      .split(/[\\/]/)
      .filter(Boolean)
      .pop()
      ?.replace(/[\r\n\t\0]+/g, ' ')
      .trim()
      .slice(0, 180) || 'file';
  const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : '';
  const mimeType = rawMime && SAFE_MIME_RE.test(rawMime) ? rawMime : 'application/octet-stream';

  const rawUploader =
    body.uploader && typeof body.uploader === 'object'
      ? (body.uploader as Record<string, unknown>)
      : body;
  const uploader: UploaderMeta = {
    username: cleanCaptionField(rawUploader.username ?? rawUploader.uploaderUsername, 80),
    email: cleanCaptionField(rawUploader.email ?? rawUploader.uploaderEmail, 120),
    phone: cleanCaptionField(rawUploader.phone ?? rawUploader.uploaderPhone, 40),
    dateLabel: cleanCaptionField(rawUploader.dateLabel ?? rawUploader.uploaderDate, 40),
    timeLabel: cleanCaptionField(rawUploader.timeLabel ?? rawUploader.uploaderTime, 40),
  };

  try {
    const resolvedChatId = await resolveEffectiveChatId(botToken, channelId);
    const manifestJson = JSON.stringify({
      v: 1,
      name: fileName,
      mimeType,
      totalSize,
      parts,
    });
    const blob = new Blob([new TextEncoder().encode(manifestJson)], { type: 'application/json' });
    const sizeMb = (totalSize / (1024 * 1024)).toFixed(1);
    const caption = formatCaption(ownerId, `${fileName} (${sizeMb} MB, ${parts.length} parts)`, uploader);
    const sendUrl = `${TELEGRAM_API_ORIGIN}/bot${encodeURIComponent(botToken)}/sendDocument`;

    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const form = new FormData();
      form.append('chat_id', resolvedChatId);
      form.append('document', blob, `${fileName.slice(0, 100)}.flashmanifest.json`);
      form.append('caption', caption);

      let waitMs = 800 * (attempt + 1);
      const tgRes = await fetch(sendUrl, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(45000),
      });

      const tgPayload = (await tgRes.json().catch(() => null)) as
        | TelegramApiResponse<TelegramMessageResult>
        | null;

      if (tgRes.ok && tgPayload?.ok && tgPayload.result?.document?.file_id) {
        const msgId = tgPayload.result.message_id;
        const fileId = tgPayload.result.document.file_id;
        sendJson(res, 200, {
          synced: true,
          telegramMessageId: msgId,
          storageKey: `tgm--${msgId}--${fileId}`,
        });
        return;
      }

      const detail = tgPayload?.description || `Telegram manifest upload failed (${tgRes.status})`;
      lastError = new Error(detail);
      if (tgRes.status >= 400 && tgRes.status < 500 && tgRes.status !== 429) {
        break;
      }
      if (tgRes.status === 429) {
        const retryAfter = Number(tgPayload?.parameters?.retry_after || 0);
        if (Number.isFinite(retryAfter) && retryAfter > 0) {
          waitMs = Math.min(12000, (retryAfter + 0.5) * 1000);
        } else {
          waitMs = Math.min(10000, 2000 * (attempt + 1));
        }
      }
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }

    throw lastError || new Error('Could not finalize file manifest.');
  } catch (err) {
    sendJson(res, 400, {
      synced: false,
      error: err instanceof Error ? err.message : 'Could not finalize Telegram file manifest.',
    });
  }
}
