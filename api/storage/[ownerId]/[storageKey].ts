export const config = {
  maxDuration: 60,
};

interface ServerlessReq {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
}

interface ServerlessRes {
  statusCode: number;
  setHeader(name: string, value: string): void;
  write(chunk: Uint8Array): boolean;
  end(body?: string | Uint8Array): void;
}

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
}

interface TelegramUpdateItem {
  channel_post?: { chat?: { id?: number; type?: string } };
  edited_channel_post?: { chat?: { id?: number; type?: string } };
  my_chat_member?: {
    chat?: { id?: number; type?: string };
    new_chat_member?: { status?: string };
  };
}

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
const TELEGRAM_KEY_PREFIX = 'tg--';
const TELEGRAM_FILE_ID_RE = /^[a-zA-Z0-9_-]{8,180}$/;
const TELEGRAM_FILE_PATH_RE = /^[a-zA-Z0-9_./-]{1,300}$/;
const SAFE_OWNER_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const RESERVED_OWNER_DIRS = new Set(['_tg_cache', '_chunks', '_incoming']);
const SAFE_KEY_RE = /^[a-zA-Z0-9_.-]{1,200}$/;
const SAFE_MIME_RE = /^(image|video|audio|application|text)\/[a-zA-Z0-9.+_-]+$/;
const UNSAFE_INLINE_MIMES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
]);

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

function getQueryParam(
  req: ServerlessReq,
  key: string
): string {
  const direct = req.query?.[key];
  if (typeof direct === 'string') return direct;
  if (Array.isArray(direct) && typeof direct[0] === 'string') return direct[0];
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'https://localhost');
      return parsed.searchParams.get(key) || '';
    } catch {
      return '';
    }
  }
  return '';
}

function getHeaderString(req: ServerlessReq, name: string): string {
  const val = req.headers[name] ?? req.headers[name.toLowerCase()];
  if (typeof val === 'string') return val;
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0];
  return '';
}

function isMatchingEtagHeader(headerValue: string, expectedEtag: string): boolean {
  if (!headerValue.trim()) return false;
  const normalizedTarget = expectedEtag.replace(/^W\//, '').trim();
  const candidates = headerValue.split(',').map((part) => part.replace(/^W\//, '').trim());
  return candidates.includes('*') || candidates.includes(normalizedTarget);
}

function parseTelegramStorageKey(
  storageKey: string
): { messageId: number; fileId: string } | null {
  if (typeof storageKey !== 'string' || !storageKey.startsWith(TELEGRAM_KEY_PREFIX)) {
    return null;
  }
  const rest = storageKey.slice(TELEGRAM_KEY_PREFIX.length);
  const sepIdx = rest.indexOf('--');
  if (sepIdx <= 0) return null;

  const messagePart = rest.slice(0, sepIdx);
  const filePart = rest.slice(sepIdx + 2);
  if (!/^[1-9][0-9]{0,15}$/.test(messagePart)) return null;
  if (!TELEGRAM_FILE_ID_RE.test(filePart)) return null;

  const messageId = Number(messagePart);
  if (!Number.isSafeInteger(messageId) || messageId <= 0) return null;
  return { messageId, fileId: filePart };
}

function sanitizeTelegramFilePath(filePath: string): string | null {
  const trimmed = (filePath || '').trim();
  if (
    !trimmed ||
    trimmed.startsWith('/') ||
    trimmed.includes('..') ||
    trimmed.includes('://') ||
    !TELEGRAM_FILE_PATH_RE.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

function sanitizeContentTypeForInline(
  mimeType: string | undefined
): { contentType: string; forceAttachment: boolean } {
  const normalized = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (!normalized || !SAFE_MIME_RE.test(normalized)) {
    return { contentType: 'application/octet-stream', forceAttachment: false };
  }
  if (UNSAFE_INLINE_MIMES.has(normalized)) {
    return { contentType: 'application/octet-stream', forceAttachment: true };
  }
  return { contentType: normalized, forceAttachment: false };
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

async function callTelegramJson<T>(
  botToken: string,
  method: string,
  body?: Record<string, unknown>
): Promise<T> {
  const url = `${TELEGRAM_API_ORIGIN}/bot${encodeURIComponent(botToken)}/${method}`;
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const payload = (await res.json().catch(() => null)) as TelegramApiResponse<T> | null;
  if (!res.ok || !payload || !payload.ok || payload.result === undefined) {
    throw new Error(payload?.description || `Telegram API error (${res.status})`);
  }
  return payload.result;
}

async function resolveEffectiveChatId(botToken: string, rawChannel: string): Promise<string> {
  const normalized = normalizeChannelRef(rawChannel);
  if (normalized.kind === 'chat_id') return normalized.chatId;

  try {
    const updates = await callTelegramJson<TelegramUpdateItem[]>(botToken, 'getUpdates', {
      limit: 50,
      allowed_updates: ['channel_post', 'edited_channel_post', 'my_chat_member'],
    });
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
    // ignore polling fallback failure
  }

  throw new Error('Invalid TELEGRAM_CHANNEL_ID configuration.');
}

function extractRouteParams(req: ServerlessReq): { ownerId: string; storageKey: string } {
  let ownerId = getQueryParam(req, 'ownerId');
  let storageKey = getQueryParam(req, 'storageKey');
  if ((!ownerId || !storageKey) && req.url) {
    try {
      const pathname = new URL(req.url, 'https://localhost').pathname;
      const parts = pathname.split('/').filter(Boolean);
      const idx = parts.indexOf('storage');
      if (idx >= 0 && parts.length >= idx + 3) {
        ownerId = ownerId || decodeURIComponent(parts[idx + 1] || '');
        storageKey = storageKey || decodeURIComponent(parts[idx + 2] || '');
      }
    } catch {
      // ignore parse errors
    }
  }
  return { ownerId, storageKey };
}

function sendJson(res: ServerlessRes, statusCode: number, data: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}

export default async function handler(req: ServerlessReq, res: ServerlessRes): Promise<void> {
  const { ownerId, storageKey } = extractRouteParams(req);

  if (
    !SAFE_OWNER_RE.test(ownerId) ||
    RESERVED_OWNER_DIRS.has(ownerId) ||
    !SAFE_KEY_RE.test(storageKey) ||
    storageKey.includes('..')
  ) {
    sendJson(res, 400, { error: 'Invalid storage path' });
    return;
  }

  const tgRef = parseTelegramStorageKey(storageKey);
  if (!tgRef) {
    sendJson(res, 404, { error: 'File not found' });
    return;
  }

  const botToken = cleanValue(process.env.TELEGRAM_BOT_TOKEN);
  const channelId = cleanValue(process.env.TELEGRAM_CHANNEL_ID);
  if (!botToken || !channelId) {
    sendJson(res, 503, { error: 'Telegram channel storage is not configured.' });
    return;
  }

  if (req.method === 'DELETE') {
    try {
      const resolvedChatId = await resolveEffectiveChatId(botToken, channelId);
      try {
        await callTelegramJson<boolean>(botToken, 'deleteMessage', {
          chat_id: resolvedChatId,
          message_id: tgRef.messageId,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (
          !msg.includes('message to delete not found') &&
          !msg.includes("message can't be deleted")
        ) {
          throw err;
        }
      }
      sendJson(res, 200, { deleted: true });
    } catch (err) {
      sendJson(res, 502, {
        error: err instanceof Error ? err.message : 'Telegram delete failed',
      });
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const wantDownload = getQueryParam(req, 'download') === '1';
  const rawName = getQueryParam(req, 'name').trim();
  const baseName = rawName ? rawName.split(/[\\/]/).filter(Boolean).pop() || storageKey : storageKey;
  const requestedName = baseName.replace(/[\r\n"\\/]/g, '_') || 'file';
  const requestedMime = getQueryParam(req, 'mime').trim();

  const etag = `"tg-${tgRef.fileId}"`;
  const { contentType: requestedContentType, forceAttachment } = sanitizeContentTypeForInline(
    requestedMime || undefined
  );
  const attachMode = wantDownload || forceAttachment;

  if (!attachMode && isMatchingEtagHeader(getHeaderString(req, 'if-none-match'), etag)) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    res.statusCode = 304;
    res.end();
    return;
  }

  try {
    const fileInfo = await callTelegramJson<{ file_path?: string }>(botToken, 'getFile', {
      file_id: tgRef.fileId,
    });
    const safePath = sanitizeTelegramFilePath(fileInfo.file_path || '');
    if (!safePath) {
      sendJson(res, 502, { error: 'Telegram returned an invalid file path.' });
      return;
    }

    const fileUrl = `${TELEGRAM_API_ORIGIN}/file/bot${encodeURIComponent(botToken)}/${safePath}`;
    const headers: Record<string, string> = {};
    const rangeHeader = getHeaderString(req, 'range').trim();
    if (/^bytes=\d*-\d*$/.test(rangeHeader)) {
      headers.Range = rangeHeader;
    }

    const upstream = await fetch(fileUrl, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers,
      signal: AbortSignal.timeout(45000),
    });

    if (!upstream.ok) {
      sendJson(res, upstream.status === 404 ? 404 : 502, {
        error: 'Unable to retrieve file from Telegram channel.',
      });
      return;
    }

    const { contentType: finalMime, forceAttachment: resolvedForceAttachment } =
      sanitizeContentTypeForInline(
        requestedMime || upstream.headers.get('content-type') || requestedContentType
      );

    res.statusCode = upstream.status;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', finalMime);

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);
    const acceptRanges = upstream.headers.get('accept-ranges');
    res.setHeader('Accept-Ranges', acceptRanges || 'bytes');

    if (attachMode || resolvedForceAttachment) {
      const asciiName = requestedName.replace(/[^\x20-\x7E]/g, '_') || 'file';
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(requestedName)}`
      );
    } else {
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    }

    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }

    const reader = upstream.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          res.write(value);
        }
      }
      res.end();
    } finally {
      reader.releaseLock();
    }
  } catch {
    sendJson(res, 502, { error: 'Unable to retrieve file from Telegram channel.' });
  }
}
