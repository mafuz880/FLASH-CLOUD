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

interface ManifestPart {
  index: number;
  size: number;
  messageId: number;
  fileId: string;
}

interface ManifestPayload {
  v: 1;
  name: string;
  mimeType: string;
  totalSize: number;
  parts: ManifestPart[];
}

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
const TELEGRAM_KEY_PREFIX = 'tg--';
const TELEGRAM_MANIFEST_KEY_PREFIX = 'tgm--';
const TELEGRAM_FILE_ID_RE = /^[a-zA-Z0-9_-]{8,180}$/;
const TELEGRAM_FILE_PATH_RE = /^[a-zA-Z0-9_./-]{1,300}$/;
const SAFE_OWNER_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const RESERVED_OWNER_DIRS = new Set(['_tg_cache', '_chunks', '_incoming']);
const SAFE_KEY_RE = /^[a-zA-Z0-9_.-]{1,200}$/;
const SAFE_MIME_RE = /^(image|video|audio|application|text)\/[a-zA-Z0-9.+_-]+$/;
const MAX_MANIFEST_BYTES = 100 * 1024 * 1024;
const MAX_PARTS = 40;
const UNSAFE_INLINE_MIMES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
]);

const manifestCache = new Map<string, { manifest: ManifestPayload; expiresAt: number }>();
const MANIFEST_CACHE_TTL_MS = 30 * 60 * 1000;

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

function getQueryParam(req: ServerlessReq, key: string): string {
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

function parsePrefixedKey(
  storageKey: string,
  prefix: string
): { messageId: number; fileId: string } | null {
  if (typeof storageKey !== 'string' || !storageKey.startsWith(prefix)) {
    return null;
  }
  const rest = storageKey.slice(prefix.length);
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

function parseByteRangeHeader(
  rangeHeader: string,
  totalSize: number
): { start: number; end: number; isPartial: boolean } | 'unsatisfiable' {
  if (!Number.isInteger(totalSize) || totalSize <= 0) return 'unsatisfiable';
  if (!rangeHeader.trim()) {
    return { start: 0, end: totalSize - 1, isPartial: false };
  }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) {
    return { start: 0, end: totalSize - 1, isPartial: false };
  }
  const rawStart = match[1];
  const rawEnd = match[2];
  if (!rawStart && !rawEnd) return 'unsatisfiable';

  if (!rawStart) {
    const suffixLen = Number(rawEnd);
    if (!Number.isSafeInteger(suffixLen) || suffixLen <= 0) return 'unsatisfiable';
    return { start: Math.max(0, totalSize - suffixLen), end: totalSize - 1, isPartial: true };
  }

  const start = Number(rawStart);
  if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize) return 'unsatisfiable';
  if (!rawEnd) return { start, end: totalSize - 1, isPartial: true };

  const requestedEnd = Number(rawEnd);
  if (!Number.isSafeInteger(requestedEnd) || requestedEnd < start) return 'unsatisfiable';
  return { start, end: Math.min(requestedEnd, totalSize - 1), isPartial: true };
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

async function resolveFileUrl(botToken: string, fileId: string): Promise<string> {
  const fileInfo = await callTelegramJson<{ file_path?: string }>(botToken, 'getFile', {
    file_id: fileId,
  });
  const safePath = sanitizeTelegramFilePath(fileInfo.file_path || '');
  if (!safePath) {
    throw new Error('Telegram returned an invalid file path.');
  }
  return `${TELEGRAM_API_ORIGIN}/file/bot${encodeURIComponent(botToken)}/${safePath}`;
}

async function fetchManifest(botToken: string, manifestFileId: string): Promise<ManifestPayload> {
  const cached = manifestCache.get(manifestFileId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.manifest;
  }

  const fileUrl = await resolveFileUrl(botToken, manifestFileId);
  const res = await fetch(fileUrl, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) {
    throw new Error(`Unable to fetch manifest (${res.status}).`);
  }
  const rawText = await res.text();
  if (rawText.length > 256 * 1024) {
    throw new Error('Manifest exceeds safety limit.');
  }
  const parsed = JSON.parse(rawText) as Partial<ManifestPayload> | null;
  if (
    !parsed ||
    parsed.v !== 1 ||
    !Number.isInteger(parsed.totalSize) ||
    (parsed.totalSize || 0) <= 0 ||
    (parsed.totalSize || 0) > MAX_MANIFEST_BYTES ||
    !Array.isArray(parsed.parts) ||
    parsed.parts.length === 0 ||
    parsed.parts.length > MAX_PARTS
  ) {
    throw new Error('Invalid Telegram file manifest.');
  }

  const parts: ManifestPart[] = [...parsed.parts]
    .map((part) => ({
      index: Number(part?.index),
      size: Number(part?.size),
      messageId: Number(part?.messageId),
      fileId: typeof part?.fileId === 'string' ? part.fileId.trim() : '',
    }))
    .filter(
      (part) =>
        Number.isInteger(part.index) &&
        Number.isInteger(part.size) &&
        part.size > 0 &&
        Number.isSafeInteger(part.messageId) &&
        part.messageId > 0 &&
        TELEGRAM_FILE_ID_RE.test(part.fileId)
    )
    .sort((a, b) => a.index - b.index);

  if (parts.length !== parsed.parts.length) {
    throw new Error('Corrupt chunk descriptor inside manifest.');
  }

  const manifest: ManifestPayload = {
    v: 1,
    name: typeof parsed.name === 'string' && parsed.name ? parsed.name : 'file',
    mimeType:
      typeof parsed.mimeType === 'string' && parsed.mimeType
        ? parsed.mimeType
        : 'application/octet-stream',
    totalSize: parsed.totalSize!,
    parts,
  };

  if (manifestCache.size >= 150) {
    const firstKey = manifestCache.keys().next().value;
    if (firstKey) manifestCache.delete(firstKey);
  }
  manifestCache.set(manifestFileId, {
    manifest,
    expiresAt: Date.now() + MANIFEST_CACHE_TTL_MS,
  });

  return manifest;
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

function setDisposition(res: ServerlessRes, attachMode: boolean, requestedName: string, etag: string): void {
  if (attachMode) {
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

  const tgRef = parsePrefixedKey(storageKey, TELEGRAM_KEY_PREFIX);
  const tgmRef = tgRef ? null : parsePrefixedKey(storageKey, TELEGRAM_MANIFEST_KEY_PREFIX);
  if (!tgRef && !tgmRef) {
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
      const messageIds: number[] = [];
      if (tgRef) {
        messageIds.push(tgRef.messageId);
      } else if (tgmRef) {
        messageIds.push(tgmRef.messageId);
        try {
          const manifest = await fetchManifest(botToken, tgmRef.fileId);
          for (const part of manifest.parts) {
            messageIds.push(part.messageId);
          }
        } catch {
          // Proceed deleting manifest message even if already removed
        }
        manifestCache.delete(tgmRef.fileId);
      }

      const uniqueIds = Array.from(new Set(messageIds)).slice(0, 60);
      for (let i = 0; i < uniqueIds.length; i += 5) {
        const batch = uniqueIds.slice(i, i + 5);
        await Promise.all(
          batch.map((messageId) =>
            callTelegramJson<boolean>(botToken, 'deleteMessage', {
              chat_id: resolvedChatId,
              message_id: messageId,
            }).catch(() => {})
          )
        );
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

  if (tgmRef) {
    const etag = `"tgm-${tgmRef.fileId}"`;
    const { forceAttachment: requestedForceAttach } = sanitizeContentTypeForInline(
      requestedMime || undefined
    );
    if (!wantDownload && !requestedForceAttach && isMatchingEtagHeader(getHeaderString(req, 'if-none-match'), etag)) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
      res.statusCode = 304;
      res.end();
      return;
    }

    let streamingStarted = false;
    try {
      const manifest = await fetchManifest(botToken, tgmRef.fileId);
      const range = parseByteRangeHeader(getHeaderString(req, 'range'), manifest.totalSize);
      if (range === 'unsatisfiable') {
        res.setHeader('Content-Range', `bytes */${manifest.totalSize}`);
        res.statusCode = 416;
        res.end();
        return;
      }

      const { contentType, forceAttachment } = sanitizeContentTypeForInline(
        requestedMime || manifest.mimeType || undefined
      );
      const attachMode = wantDownload || forceAttachment;
      const responseLength = range.end - range.start + 1;

      res.statusCode = range.isPartial ? 206 : 200;
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(responseLength));
      res.setHeader('Accept-Ranges', 'bytes');
      if (range.isPartial) {
        res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${manifest.totalSize}`);
      }
      setDisposition(res, attachMode, requestedName || manifest.name || 'file', etag);

      if (req.method === 'HEAD') {
        res.end();
        return;
      }

      streamingStarted = true;
      let cursor = 0;
      for (const part of manifest.parts) {
        const partStart = cursor;
        const partEnd = cursor + part.size - 1;
        cursor += part.size;

        if (partEnd < range.start) continue;
        if (partStart > range.end) break;

        const subStart = Math.max(0, range.start - partStart);
        const subEnd = Math.min(part.size - 1, range.end - partStart);
        const neededBytes = subEnd - subStart + 1;

        const partUrl = await resolveFileUrl(botToken, part.fileId);
        const headers: Record<string, string> = {};
        if (subStart > 0 || subEnd < part.size - 1) {
          headers.Range = `bytes=${subStart}-${subEnd}`;
        }

        const upstream = await fetch(partUrl, {
          headers,
          signal: AbortSignal.timeout(45000),
        });
        if (!upstream.ok || !upstream.body) {
          throw new Error(`Unable to stream Telegram part (${upstream.status}).`);
        }

        const upstreamFull200 = upstream.status === 200 && (subStart > 0 || subEnd < part.size - 1);
        const reader = upstream.body.getReader();
        let seenInUpstream = 0;
        let writtenFromPart = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value || value.byteLength === 0) continue;

            if (upstreamFull200) {
              const chunkStart = seenInUpstream;
              const chunkEnd = seenInUpstream + value.byteLength - 1;
              seenInUpstream += value.byteLength;
              if (chunkEnd < subStart || chunkStart > subEnd) continue;
              const sliceFrom = Math.max(0, subStart - chunkStart);
              const sliceTo = Math.min(value.byteLength, subEnd - chunkStart + 1);
              const subSlice = value.subarray(sliceFrom, sliceTo);
              writtenFromPart += subSlice.byteLength;
              res.write(subSlice);
            } else {
              const remaining = neededBytes - writtenFromPart;
              if (remaining <= 0) break;
              const out = value.byteLength > remaining ? value.subarray(0, remaining) : value;
              writtenFromPart += out.byteLength;
              res.write(out);
            }
          }
        } finally {
          reader.releaseLock();
        }
      }

      res.end();
    } catch {
      if (streamingStarted) {
        res.end();
      } else {
        sendJson(res, 502, { error: 'Unable to retrieve file from Telegram channel.' });
      }
    }
    return;
  }

  // Single tg-- Telegram object streaming
  const singleRef = tgRef!;
  const etag = `"tg-${singleRef.fileId}"`;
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
    const fileUrl = await resolveFileUrl(botToken, singleRef.fileId);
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

    setDisposition(res, attachMode || resolvedForceAttachment, requestedName, etag);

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
