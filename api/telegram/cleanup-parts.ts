export const config = {
  maxDuration: 30,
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
const MAX_JSON_BODY_BYTES = 32 * 1024;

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

async function resolveEffectiveChatId(botToken: string, rawChannel: string): Promise<string | null> {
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
      signal: AbortSignal.timeout(10000),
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
    // ignore error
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

  const botToken = cleanValue(process.env.TELEGRAM_BOT_TOKEN);
  const channelId = cleanValue(process.env.TELEGRAM_CHANNEL_ID);
  if (!botToken || !channelId) {
    sendJson(res, 200, { cleaned: false });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const rawIds = Array.isArray(body.messageIds) ? body.messageIds : [];
    const uniqueIds = Array.from(
      new Set(
        rawIds.map((val) => Number(val)).filter((n) => Number.isSafeInteger(n) && n > 0)
      )
    ).slice(0, 60);

    if (uniqueIds.length === 0) {
      sendJson(res, 200, { cleaned: true });
      return;
    }

    const chatId = await resolveEffectiveChatId(botToken, channelId);
    if (!chatId) {
      sendJson(res, 200, { cleaned: false });
      return;
    }

    const url = `${TELEGRAM_API_ORIGIN}/bot${encodeURIComponent(botToken)}/deleteMessage`;
    for (let i = 0; i < uniqueIds.length; i += 5) {
      const batch = uniqueIds.slice(i, i + 5);
      await Promise.all(
        batch.map((messageId) =>
          fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, message_id: messageId }),
            signal: AbortSignal.timeout(8000),
          }).catch(() => {})
        )
      );
    }

    sendJson(res, 200, { cleaned: true });
  } catch {
    sendJson(res, 200, { cleaned: false });
  }
}
