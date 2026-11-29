interface ServerlessReq {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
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

interface TelegramUpdateItem {
  channel_post?: { chat?: { id?: number; type?: string } };
  edited_channel_post?: { chat?: { id?: number; type?: string } };
  my_chat_member?: {
    chat?: { id?: number; type?: string };
    new_chat_member?: { status?: string };
  };
}

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
const VERCEL_UPLOAD_CAPABILITIES = {
  runtime: 'vercel' as const,
  maxDirectPartBytes: 4 * 1000 * 1000,
  recommendedLargeChunkBytes: 4 * 1000 * 1000,
  largeChunkThresholdBytes: 20 * 1000 * 1000,
};

function isCapsOnlyRequest(req: ServerlessReq): boolean {
  const q = req.query?.caps;
  if (q === '1' || (Array.isArray(q) && q[0] === '1')) return true;
  if (req.url) {
    try {
      return new URL(req.url, 'https://localhost').searchParams.get('caps') === '1';
    } catch {
      return false;
    }
  }
  return false;
}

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
    signal: AbortSignal.timeout(12000),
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
    // ignore update polling error
  }

  if (normalized.kind === 'invite_link') {
    throw new Error(
      'Telegram invite links (t.me/+...) cannot be used as TELEGRAM_CHANNEL_ID. Use @channelusername or numeric -100... Channel ID.'
    );
  }
  throw new Error('Invalid TELEGRAM_CHANNEL_ID format.');
}

export default async function handler(req: ServerlessReq, res: ServerlessRes): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  const botToken = cleanValue(process.env.TELEGRAM_BOT_TOKEN);
  const channelId = cleanValue(process.env.TELEGRAM_CHANNEL_ID);

  if (isCapsOnlyRequest(req)) {
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ...VERCEL_UPLOAD_CAPABILITIES,
        configured: Boolean(botToken && channelId),
      })
    );
    return;
  }

  if (!botToken && !channelId) {
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ...VERCEL_UPLOAD_CAPABILITIES,
        configured: false,
        connected: false,
        error: 'Telegram Bot Token and Channel ID are not configured yet.',
      })
    );
    return;
  }

  if (!botToken || !channelId) {
    const missingVar = !botToken ? 'TELEGRAM_BOT_TOKEN' : 'TELEGRAM_CHANNEL_ID';
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ...VERCEL_UPLOAD_CAPABILITIES,
        configured: false,
        connected: false,
        error: `Missing ${missingVar} in server environment configuration.`,
      })
    );
    return;
  }

  try {
    const me = await callTelegramJson<{ username?: string }>(botToken, 'getMe');
    const resolvedChatId = await resolveEffectiveChatId(botToken, channelId);
    const chat = await callTelegramJson<{ title?: string; username?: string }>(
      botToken,
      'getChat',
      { chat_id: resolvedChatId }
    );
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ...VERCEL_UPLOAD_CAPABILITIES,
        configured: true,
        connected: true,
        botUsername: me.username,
        channelTitle: chat.title || chat.username || 'Linked Channel',
      })
    );
  } catch (err) {
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ...VERCEL_UPLOAD_CAPABILITIES,
        configured: true,
        connected: false,
        error: err instanceof Error ? err.message : 'Unable to reach Telegram API',
      })
    );
  }
}
