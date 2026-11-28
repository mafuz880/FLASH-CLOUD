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
const TELEGRAM_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;
const MAX_JSON_BODY_BYTES = 64 * 1024;
const SUPABASE_HOST_FALLBACK_RE = /^[a-z0-9-]+\.supabase\.(?:co|in|net)$/i;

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

function resolveConfiguredSupabaseHostname(): string | null {
  const candidates = [
    process.env.VITE_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_URL,
  ];
  for (const raw of candidates) {
    const cleaned = cleanValue(raw);
    if (!cleaned) continue;
    const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    try {
      const parsed = new URL(withProtocol);
      if (parsed.hostname) return parsed.hostname.toLowerCase();
    } catch {
      // ignore invalid URL
    }
  }
  return null;
}

function isDisallowedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.includes(':') ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(lower)
  );
}

function validateSupabaseSignedUrl(rawUrl: string): URL {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Missing signed file URL for Telegram sync.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid signed file URL for Telegram sync.');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
    throw new Error('Signed file URL must use standard HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (isDisallowedHostname(host)) {
    throw new Error('Signed file URL host is not allowed.');
  }
  const configuredHost = resolveConfiguredSupabaseHostname();
  if (configuredHost) {
    if (host !== configuredHost) {
      throw new Error('Signed file URL does not match the configured Supabase project host.');
    }
  } else if (!SUPABASE_HOST_FALLBACK_RE.test(host)) {
    throw new Error('Signed file URL must point to a valid Supabase Storage host.');
  }
  if (!parsed.pathname.startsWith('/storage/v1/object/sign/') || !parsed.searchParams.get('token')) {
    throw new Error('Signed file URL must be a valid Supabase Storage signed object link.');
  }
  return parsed;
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

  if (normalized.kind === 'invite_link') {
    throw new Error(
      'Telegram invite links (t.me/+...) cannot be used as TELEGRAM_CHANNEL_ID. Use @channelusername or numeric -100... Channel ID.'
    );
  }
  throw new Error('Invalid TELEGRAM_CHANNEL_ID format.');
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

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, 400, {
      synced: false,
      status: 'failed',
      error: err instanceof Error ? err.message : 'Invalid JSON payload.',
    });
    return;
  }

  const signedUrl = typeof body.signedUrl === 'string' ? body.signedUrl.trim() : '';
  const rawName = typeof body.fileName === 'string' ? body.fileName.trim() : 'file';
  const fileName = rawName.split(/[\\/]/).filter(Boolean).pop() || 'file';
  const mimeType =
    typeof body.mimeType === 'string' && body.mimeType.trim()
      ? body.mimeType.trim()
      : 'application/octet-stream';
  const sizeBytes =
    typeof body.sizeBytes === 'number' && Number.isFinite(body.sizeBytes) ? body.sizeBytes : 0;
  const ownerId = typeof body.ownerId === 'string' ? body.ownerId.trim().slice(0, 128) : 'user';

  let validatedUrl: URL;
  try {
    validatedUrl = validateSupabaseSignedUrl(signedUrl);
  } catch (err) {
    sendJson(res, 400, {
      synced: false,
      status: 'failed',
      error: err instanceof Error ? err.message : 'Invalid signed URL.',
    });
    return;
  }

  if (sizeBytes > TELEGRAM_UPLOAD_MAX_BYTES) {
    sendJson(res, 400, {
      synced: false,
      status: 'failed',
      error: 'File exceeds the 50 MB Telegram Bot API upload limit.',
    });
    return;
  }

  const botToken = cleanValue(process.env.TELEGRAM_BOT_TOKEN);
  const channelId = cleanValue(process.env.TELEGRAM_CHANNEL_ID);

  if (!botToken && !channelId) {
    sendJson(res, 200, {
      synced: false,
      status: 'unconfigured',
      warning:
        'Saved to Flash Cloud storage, but TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID are not set on the server.',
    });
    return;
  }

  if (!botToken || !channelId) {
    const missingVar = !botToken ? 'TELEGRAM_BOT_TOKEN' : 'TELEGRAM_CHANNEL_ID';
    sendJson(res, 200, {
      synced: false,
      status: 'partial',
      missingVar,
      warning: `Saved to Flash Cloud storage, but missing ${missingVar} on the server for Telegram sync.`,
    });
    return;
  }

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
    const upstream = await fetch(validatedUrl.toString(), {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
    });

    if (!upstream.ok) {
      throw new Error(`Could not download uploaded file from storage (${upstream.status}).`);
    }

    const declaredLen = Number(upstream.headers.get('content-length') || '0');
    if (Number.isFinite(declaredLen) && declaredLen > TELEGRAM_UPLOAD_MAX_BYTES) {
      throw new Error('File exceeds the 50 MB Telegram Bot API upload limit.');
    }

    const buffer = await upstream.arrayBuffer();
    if (buffer.byteLength <= 0) {
      throw new Error('Uploaded file payload is empty.');
    }
    if (buffer.byteLength > TELEGRAM_UPLOAD_MAX_BYTES) {
      throw new Error('File exceeds the 50 MB Telegram Bot API upload limit.');
    }

    const blob = new Blob([buffer], {
      type: mimeType || upstream.headers.get('content-type') || 'application/octet-stream',
    });
    const caption = formatCaption(ownerId, fileName, uploader);
    const sendUrl = `${TELEGRAM_API_ORIGIN}/bot${encodeURIComponent(botToken)}/sendDocument`;

    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const form = new FormData();
      form.append('chat_id', resolvedChatId);
      form.append('document', blob, fileName);
      form.append('caption', caption);

      const tgRes = await fetch(sendUrl, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(55000),
      });

      const tgPayload = (await tgRes.json().catch(() => null)) as
        | TelegramApiResponse<TelegramMessageResult>
        | null;

      if (tgRes.ok && tgPayload?.ok && tgPayload.result) {
        const fileId = extractFileId(tgPayload.result);
        sendJson(res, 200, {
          synced: true,
          status: 'synced',
          telegramMessageId: tgPayload.result.message_id,
          storageKey: fileId ? `tg--${tgPayload.result.message_id}--${fileId}` : undefined,
        });
        return;
      }

      const detail = tgPayload?.description || `Telegram upload failed (${tgRes.status})`;
      lastError = new Error(detail);
      if (tgRes.status >= 400 && tgRes.status < 500 && tgRes.status !== 429) {
        break;
      }
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
      }
    }

    throw lastError || new Error('Telegram upload failed');
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Telegram sync failed.';
    sendJson(res, 200, {
      synced: false,
      status: 'failed',
      warning: `Saved to Flash Cloud storage, but Telegram sync failed: ${reason}`,
    });
  }
}
