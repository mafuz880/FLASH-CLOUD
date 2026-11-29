import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { Request, Response } from 'express';

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
const TELEGRAM_KEY_PREFIX = 'tg--';
export const TELEGRAM_MANIFEST_KEY_PREFIX = 'tgm--';
const TELEGRAM_FILE_ID_RE = /^[a-zA-Z0-9_-]{8,180}$/;
const TELEGRAM_FILE_PATH_RE = /^[a-zA-Z0-9_./-]{1,300}$/;
const TELEGRAM_SAFE_MIME_RE = /^(image|video|audio|application|text)\/[a-zA-Z0-9.+_-]+$/;
const TELEGRAM_UNSAFE_INLINE_MIMES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
]);

// Telegram hosted Bot API getFile supports downloads up to 20 MB per individual Telegram document.
export const TELEGRAM_GET_FILE_MAX_BYTES = 20 * 1024 * 1024;
// Telegram Bot API sendDocument supports uploads up to 50 MB.
export const TELEGRAM_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;
// Maximum raw chunk size accepted by direct Express uploads (20 MiB ceiling matches Telegram getFile streaming limit).
export const TELEGRAM_DIRECT_PART_MAX_BYTES = TELEGRAM_GET_FILE_MAX_BYTES;

export function getExpressUploadCapabilities() {
  return {
    runtime: 'express' as const,
    maxDirectPartBytes: 20 * 1000 * 1000,
    recommendedLargeChunkBytes: 20 * 1000 * 1000,
    largeChunkThresholdBytes: 20 * 1000 * 1000,
  };
}

export class TelegramRateLimitError extends Error {
  retryAfterSeconds: number;
  constructor(message: string, retryAfterSeconds: number) {
    super(message);
    this.name = 'TelegramRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
// Maximum manifest-backed file size and part count stored across Telegram chunks.
export const TELEGRAM_MANIFEST_MAX_BYTES = 100 * 1024 * 1024;
export const TELEGRAM_MANIFEST_MAX_PARTS = 40;
// Bounded read-through disk cache for Telegram files so reloads & video seeks load instantaneously.
export const TELEGRAM_CACHE_MAX_BYTES = 300 * 1024 * 1024;
export const DEFAULT_TG_CACHE_DIR = path.resolve(process.cwd(), 'uploads', '_tg_cache');

export interface TelegramManifestPart {
  index: number;
  size: number;
  messageId: number;
  fileId: string;
}

export interface TelegramManifestPayload {
  v: 1;
  name: string;
  mimeType: string;
  totalSize: number;
  parts: TelegramManifestPart[];
}

export interface ParsedByteRange {
  start: number;
  end: number;
  isPartial: boolean;
}

interface CachedTelegramPath {
  filePath: string;
  expiresAt: number;
}

const filePathCache = new Map<string, CachedTelegramPath>();
const inFlightFilePath = new Map<string, Promise<string>>();
const inFlightCacheWrites = new Set<string>();
const FILE_PATH_CACHE_TTL_MS = 30 * 60 * 1000;
const FILE_PATH_CACHE_MAX = 500;

const manifestCache = new Map<string, { manifest: TelegramManifestPayload; expiresAt: number }>();
const MANIFEST_CACHE_TTL_MS = 30 * 60 * 1000;
const MANIFEST_CACHE_MAX = 200;

const discoveredChannelCache = new Map<string, { chatId: string; expiresAt: number }>();
const DISCOVERED_CHANNEL_TTL_MS = 10 * 60 * 1000;

export function getTelegramCacheKey(fileId: string): string {
  const trimmed = (fileId || '').trim();
  if (!TELEGRAM_FILE_ID_RE.test(trimmed)) {
    throw new Error('Invalid Telegram file ID');
  }
  return crypto.createHash('sha256').update(trimmed).digest('hex');
}

export function resolveTelegramCachePath(
  fileId: string,
  cacheDir: string = DEFAULT_TG_CACHE_DIR
): string | null {
  const trimmed = (fileId || '').trim();
  if (!TELEGRAM_FILE_ID_RE.test(trimmed)) {
    return null;
  }
  const resolvedDir = path.resolve(cacheDir);
  const key = crypto.createHash('sha256').update(trimmed).digest('hex');
  const target = path.resolve(resolvedDir, key);
  if (!target.startsWith(resolvedDir + path.sep)) {
    return null;
  }
  return target;
}

export async function pruneTelegramCache(
  cacheDir: string = DEFAULT_TG_CACHE_DIR,
  maxBytes: number = TELEGRAM_CACHE_MAX_BYTES
): Promise<void> {
  const resolvedDir = path.resolve(cacheDir);
  const names = await fs.promises.readdir(resolvedDir).catch(() => [] as string[]);
  const entries: Array<{ fullPath: string; size: number; mtimeMs: number }> = [];
  let totalBytes = 0;

  for (const name of names) {
    if (name.includes('.part-') || !/^[a-f0-9]{64}$/.test(name)) {
      continue;
    }
    const fullPath = path.resolve(resolvedDir, name);
    if (!fullPath.startsWith(resolvedDir + path.sep)) continue;
    try {
      const stat = await fs.promises.stat(fullPath);
      if (stat.isFile()) {
        totalBytes += stat.size;
        entries.push({ fullPath, size: stat.size, mtimeMs: stat.mtimeMs });
      }
    } catch {
      // ignore vanished entry
    }
  }

  if (totalBytes <= maxBytes) return;

  entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
  for (const entry of entries) {
    if (totalBytes <= maxBytes) break;
    try {
      await fs.promises.unlink(entry.fullPath);
      totalBytes -= entry.size;
    } catch {
      // ignore unlink failure
    }
  }
}

export async function seedTelegramCacheFromFile(
  fileId: string,
  sourcePath: string,
  cacheDir: string = DEFAULT_TG_CACHE_DIR
): Promise<boolean> {
  const targetPath = resolveTelegramCachePath(fileId, cacheDir);
  if (!targetPath) return false;

  try {
    const stat = await fs.promises.stat(sourcePath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > TELEGRAM_GET_FILE_MAX_BYTES) {
      return false;
    }
    await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
    try {
      await fs.promises.rename(sourcePath, targetPath);
    } catch {
      const tempPath = `${targetPath}.part-${crypto.randomUUID()}`;
      await fs.promises.copyFile(sourcePath, tempPath);
      await fs.promises.rename(tempPath, targetPath);
      await fs.promises.unlink(sourcePath).catch(() => {});
    }
    void pruneTelegramCache(cacheDir).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export async function evictTelegramCacheEntry(
  fileId: string,
  cacheDir: string = DEFAULT_TG_CACHE_DIR
): Promise<void> {
  const targetPath = resolveTelegramCachePath(fileId, cacheDir);
  if (!targetPath) return;
  await fs.promises.unlink(targetPath).catch(() => {});
}

export function isMatchingEtagHeader(headerValue: unknown, expectedEtag: string): boolean {
  if (typeof headerValue !== 'string' || !headerValue.trim()) return false;
  const normalizedTarget = expectedEtag.replace(/^W\//, '').trim();
  const candidates = headerValue.split(',').map((part) => part.replace(/^W\//, '').trim());
  return candidates.includes('*') || candidates.includes(normalizedTarget);
}

export interface TelegramConfig {
  botToken: string;
  channelId: string;
}

export type TelegramConfigState =
  | { status: 'unconfigured' }
  | { status: 'partial'; missingVar: 'TELEGRAM_BOT_TOKEN' | 'TELEGRAM_CHANNEL_ID' }
  | { status: 'ready'; config: TelegramConfig };

export type NormalizedChannelRef =
  | { kind: 'chat_id'; chatId: string }
  | { kind: 'invite_link' }
  | { kind: 'invalid' };

/**
 * Normalizes Telegram channel inputs entered in Secrets:
 * - `-1001234567890` -> `{ kind: 'chat_id', chatId: '-1001234567890' }`
 * - `1234567890` (6+ digits) -> `{ kind: 'chat_id', chatId: '-1001234567890' }`
 * - `@channelname` or `https://t.me/channelname` or `https://t.me/s/channelname` -> `@channelname`
 * - `https://t.me/c/1234567890/5` -> `-1001234567890`
 * - `https://t.me/+InviteHash` or `https://t.me/joinchat/...` -> `{ kind: 'invite_link' }`
 */
export function normalizeTelegramChannelRef(raw: string): NormalizedChannelRef {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { kind: 'invalid' };

  if (/^-\d{5,20}$/.test(trimmed)) {
    return { kind: 'chat_id', chatId: trimmed };
  }

  if (/^\d{6,20}$/.test(trimmed)) {
    const chatId = trimmed.startsWith('100') && trimmed.length >= 12 ? `-${trimmed}` : `-100${trimmed}`;
    return { kind: 'chat_id', chatId };
  }

  if (/^@[a-zA-Z][a-zA-Z0-9_]{3,63}$/.test(trimmed)) {
    return { kind: 'chat_id', chatId: trimmed };
  }

  // Handle Telegram URLs with or without https://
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
      // Private invite links: t.me/+Hash or t.me/joinchat/Hash
      if (first.startsWith('+') || first.toLowerCase() === 'joinchat') {
        return { kind: 'invite_link' };
      }

      // Private channel post link: t.me/c/1234567890/42
      if (first.toLowerCase() === 'c' && segments[1] && /^\d{5,20}$/.test(segments[1])) {
        return { kind: 'chat_id', chatId: `-100${segments[1]}` };
      }

      // Public web preview link: t.me/s/channelname
      const usernameSegment = first.toLowerCase() === 's' && segments[1] ? segments[1] : first;
      if (/^[a-zA-Z][a-zA-Z0-9_]{3,63}$/.test(usernameSegment)) {
        return { kind: 'chat_id', chatId: `@${usernameSegment}` };
      }

      return { kind: 'invalid' };
    } catch {
      return { kind: 'invalid' };
    }
  }

  // Bare channel username (no spaces, no slashes)
  if (/^[a-zA-Z][a-zA-Z0-9_]{4,63}$/.test(trimmed)) {
    return { kind: 'chat_id', chatId: `@${trimmed}` };
  }

  return { kind: 'invalid' };
}

function cleanTelegramEnvValue(raw?: string): string {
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

export function getTelegramConfigState(
  env: Record<string, string | undefined> = process.env
): TelegramConfigState {
  const botToken = cleanTelegramEnvValue(env.TELEGRAM_BOT_TOKEN);
  const channelId = cleanTelegramEnvValue(env.TELEGRAM_CHANNEL_ID);

  if (!botToken && !channelId) {
    return { status: 'unconfigured' };
  }
  if (!botToken) {
    return { status: 'partial', missingVar: 'TELEGRAM_BOT_TOKEN' };
  }
  if (!channelId) {
    return { status: 'partial', missingVar: 'TELEGRAM_CHANNEL_ID' };
  }
  return {
    status: 'ready',
    config: { botToken, channelId },
  };
}

function encodePrefixedTelegramKey(prefix: string, messageId: number, fileId: string): string {
  if (!Number.isInteger(messageId) || messageId <= 0) {
    throw new Error('Invalid Telegram message ID');
  }
  const trimmedId = fileId.trim();
  if (!TELEGRAM_FILE_ID_RE.test(trimmedId)) {
    throw new Error('Invalid Telegram file ID');
  }
  const encoded = `${prefix}${messageId}--${trimmedId}`;
  if (encoded.length > 200) {
    throw new Error('Telegram storage key exceeds length limit');
  }
  return encoded;
}

function parsePrefixedTelegramKey(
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
  if (!/^[1-9][0-9]{0,15}$/.test(messagePart)) {
    return null;
  }
  if (!TELEGRAM_FILE_ID_RE.test(filePart)) {
    return null;
  }
  const messageId = Number(messagePart);
  if (!Number.isSafeInteger(messageId) || messageId <= 0) {
    return null;
  }
  return { messageId, fileId: filePart };
}

export function encodeTelegramStorageKey(messageId: number, fileId: string): string {
  return encodePrefixedTelegramKey(TELEGRAM_KEY_PREFIX, messageId, fileId);
}

export function parseTelegramStorageKey(
  storageKey: string
): { messageId: number; fileId: string } | null {
  return parsePrefixedTelegramKey(storageKey, TELEGRAM_KEY_PREFIX);
}

export function encodeTelegramManifestKey(messageId: number, fileId: string): string {
  return encodePrefixedTelegramKey(TELEGRAM_MANIFEST_KEY_PREFIX, messageId, fileId);
}

export function parseTelegramManifestKey(
  storageKey: string
): { messageId: number; fileId: string } | null {
  return parsePrefixedTelegramKey(storageKey, TELEGRAM_MANIFEST_KEY_PREFIX);
}

export function isAnyTelegramStorageKey(storageKey: string): boolean {
  return Boolean(parseTelegramStorageKey(storageKey) || parseTelegramManifestKey(storageKey));
}

export function parseByteRangeHeader(
  rangeHeader: string | undefined,
  totalSize: number
): ParsedByteRange | 'unsatisfiable' {
  if (!Number.isInteger(totalSize) || totalSize <= 0) {
    return 'unsatisfiable';
  }
  if (typeof rangeHeader !== 'string' || !rangeHeader.trim()) {
    return { start: 0, end: totalSize - 1, isPartial: false };
  }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) {
    // Non-bytes or multi-range: fall back safely to full response
    return { start: 0, end: totalSize - 1, isPartial: false };
  }
  const rawStart = match[1];
  const rawEnd = match[2];
  if (!rawStart && !rawEnd) {
    return 'unsatisfiable';
  }

  if (!rawStart) {
    // Suffix byte range: bytes=-N (last N bytes)
    const suffixLen = Number(rawEnd);
    if (!Number.isSafeInteger(suffixLen) || suffixLen <= 0) {
      return 'unsatisfiable';
    }
    const start = Math.max(0, totalSize - suffixLen);
    return { start, end: totalSize - 1, isPartial: true };
  }

  const start = Number(rawStart);
  if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize) {
    return 'unsatisfiable';
  }

  if (!rawEnd) {
    return { start, end: totalSize - 1, isPartial: true };
  }

  const requestedEnd = Number(rawEnd);
  if (!Number.isSafeInteger(requestedEnd) || requestedEnd < start) {
    return 'unsatisfiable';
  }
  return {
    start,
    end: Math.min(requestedEnd, totalSize - 1),
    isPartial: true,
  };
}

export function sanitizeTelegramFilePath(filePath: string): string | null {
  if (typeof filePath !== 'string') return null;
  const trimmed = filePath.trim();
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

export interface TelegramUploaderInfo {
  username?: string;
  email?: string;
  phone?: string;
  dateLabel?: string;
  timeLabel?: string;
}

function sanitizeCaptionField(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t\0]+/g, ' ').trim().slice(0, maxLen);
}

function formatFallbackDateTime(now: Date = new Date()): { dateLabel: string; timeLabel: string } {
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = String(now.getFullYear());
  const hours24 = now.getHours();
  const hours12 = hours24 % 12 || 12;
  const mins = String(now.getMinutes()).padStart(2, '0');
  const secs = String(now.getSeconds()).padStart(2, '0');
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  return {
    dateLabel: `${day}-${month}-${year}`,
    timeLabel: `${hours12}:${mins}:${secs} ${ampm}`,
  };
}

export function formatTelegramCaption(
  ownerId: string,
  originalName: string,
  uploader?: TelegramUploaderInfo
): string {
  const safeName = originalName.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180) || 'file';
  const username = sanitizeCaptionField(uploader?.username, 80);
  const email = sanitizeCaptionField(uploader?.email, 120);
  const phone = sanitizeCaptionField(uploader?.phone, 40);
  const customDate = sanitizeCaptionField(uploader?.dateLabel, 40);
  const customTime = sanitizeCaptionField(uploader?.timeLabel, 40);

  if (username || email || phone || customDate || customTime) {
    const fallback = formatFallbackDateTime();
    return [
      'Flash Cloud',
      `File: ${safeName}`,
      `Username: ${username || 'N/A'}`,
      `Email: ${email || 'N/A'}`,
      `Phone: ${phone || 'N/A'}`,
      `Date: ${customDate || fallback.dateLabel}`,
      `Time: ${customTime || fallback.timeLabel}`,
    ]
      .join('\n')
      .slice(0, 900);
  }

  const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'user';
  return `Flash Cloud\nFile: ${safeName}\nOwner: ${safeOwner}`.slice(0, 900);
}

export function sanitizeContentTypeForInline(
  mimeType: string | undefined
): { contentType: string; forceAttachment: boolean } {
  const normalized = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (!normalized || !TELEGRAM_SAFE_MIME_RE.test(normalized)) {
    return { contentType: 'application/octet-stream', forceAttachment: false };
  }
  if (TELEGRAM_UNSAFE_INLINE_MIMES.has(normalized)) {
    return { contentType: 'application/octet-stream', forceAttachment: true };
  }
  return { contentType: normalized, forceAttachment: false };
}

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
  parameters?: {
    retry_after?: number;
  };
}

interface TelegramMessageResult {
  message_id: number;
  document?: { file_id: string; file_size?: number; mime_type?: string };
  video?: { file_id: string; file_size?: number; mime_type?: string };
  audio?: { file_id: string; file_size?: number; mime_type?: string };
  voice?: { file_id: string; file_size?: number; mime_type?: string };
  animation?: { file_id: string; file_size?: number; mime_type?: string };
  photo?: Array<{ file_id: string; file_size?: number }>;
}

interface TelegramUpdateItem {
  channel_post?: { chat?: { id?: number; type?: string } };
  edited_channel_post?: { chat?: { id?: number; type?: string } };
  my_chat_member?: {
    chat?: { id?: number; type?: string };
    new_chat_member?: { status?: string };
  };
}

function extractFileIdFromMessage(msg: TelegramMessageResult): string | null {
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
    const detail = payload?.description || `Telegram API error (${res.status})`;
    throw new Error(detail);
  }
  return payload.result;
}

function getTokenDigest(botToken: string): string {
  return crypto.createHash('sha256').update(botToken).digest('hex').slice(0, 16);
}

async function discoverChannelIdFromUpdates(botToken: string): Promise<string | null> {
  const cacheKey = getTokenDigest(botToken);
  const cached = discoveredChannelCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.chatId;
  }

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
        const chatId = String(memberChat.id);
        discoveredChannelCache.set(cacheKey, {
          chatId,
          expiresAt: Date.now() + DISCOVERED_CHANNEL_TTL_MS,
        });
        return chatId;
      }
      const postChat = u.channel_post?.chat || u.edited_channel_post?.chat;
      if (postChat?.type === 'channel' && typeof postChat.id === 'number') {
        const chatId = String(postChat.id);
        discoveredChannelCache.set(cacheKey, {
          chatId,
          expiresAt: Date.now() + DISCOVERED_CHANNEL_TTL_MS,
        });
        return chatId;
      }
    }
  } catch {
    // getUpdates can fail if webhook is set or token is invalid; fall through cleanly
  }
  return null;
}

export async function resolveEffectiveTelegramChatId(config: TelegramConfig): Promise<string> {
  const normalized = normalizeTelegramChannelRef(config.channelId);
  if (normalized.kind === 'chat_id') {
    return normalized.chatId;
  }
  const discovered = await discoverChannelIdFromUpdates(config.botToken);
  if (discovered) {
    return discovered;
  }
  if (normalized.kind === 'invite_link') {
    throw new Error(
      'Telegram invite links (t.me/+...) cannot be used as TELEGRAM_CHANNEL_ID. Use your @channelusername or numeric -100... Channel ID (or post one message in the channel after making the bot Admin).'
    );
  }
  throw new Error(
    'Invalid TELEGRAM_CHANNEL_ID format. Use @channelusername or numeric -100... Channel ID in Settings -> Secrets.'
  );
}

export async function verifyTelegramConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  botUsername?: string;
  channelTitle?: string;
  error?: string;
  runtime: 'express';
  maxDirectPartBytes: number;
  recommendedLargeChunkBytes: number;
  largeChunkThresholdBytes: number;
}> {
  const caps = getExpressUploadCapabilities();
  const state = getTelegramConfigState();
  if (state.status === 'unconfigured') {
    return {
      ...caps,
      configured: false,
      connected: false,
      error: 'Telegram Bot Token and Channel ID are not configured yet.',
    };
  }
  if (state.status === 'partial') {
    return {
      ...caps,
      configured: false,
      connected: false,
      error: `Missing ${state.missingVar} in server environment configuration.`,
    };
  }

  try {
    const me = await callTelegramJson<{ username?: string }>(state.config.botToken, 'getMe');
    const chatId = await resolveEffectiveTelegramChatId(state.config);
    const chat = await callTelegramJson<{ title?: string; username?: string }>(
      state.config.botToken,
      'getChat',
      { chat_id: chatId }
    );
    return {
      ...caps,
      configured: true,
      connected: true,
      botUsername: me.username,
      channelTitle: chat.title || chat.username || 'Linked Channel',
    };
  } catch (err) {
    return {
      ...caps,
      configured: true,
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to reach Telegram API',
    };
  }
}

export interface TelegramSyncResult {
  synced: boolean;
  status: 'synced' | 'unconfigured' | 'partial' | 'failed';
  missingVar?: 'TELEGRAM_BOT_TOKEN' | 'TELEGRAM_CHANNEL_ID';
  telegramMessageId?: number;
  storageKey?: string;
  warning?: string;
}

const SUPABASE_HOST_FALLBACK_RE = /^[a-z0-9-]+\.supabase\.(?:co|in|net)$/i;

function resolveConfiguredSupabaseHostname(env: Record<string, string | undefined>): string | null {
  const candidates = [
    env.VITE_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.PUBLIC_SUPABASE_URL,
    env.SUPABASE_URL,
  ];
  for (const raw of candidates) {
    const cleaned = cleanTelegramEnvValue(raw);
    if (!cleaned) continue;
    const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    try {
      const parsed = new URL(withProtocol);
      if (parsed.hostname) {
        return parsed.hostname.toLowerCase();
      }
    } catch {
      // ignore invalid env URL
    }
  }
  return null;
}

function isDisallowedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.includes(':') ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(lower)
  ) {
    return true;
  }
  return false;
}

export function validateSupabaseSignedUploadUrl(
  rawUrl: string,
  env: Record<string, string | undefined> = process.env
): URL {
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

  const configuredHost = resolveConfiguredSupabaseHostname(env);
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

async function sendBlobToTelegramChannel(params: {
  botToken: string;
  chatId: string;
  blob: Blob;
  originalName: string;
  ownerId: string;
  uploader?: TelegramUploaderInfo;
  customCaption?: string;
}): Promise<{ messageId: number; fileId: string }> {
  const url = `${TELEGRAM_API_ORIGIN}/bot${encodeURIComponent(params.botToken)}/sendDocument`;
  const safeBaseName = path.basename(params.originalName || 'file') || 'file';
  const caption =
    typeof params.customCaption === 'string' && params.customCaption.trim()
      ? params.customCaption.slice(0, 900)
      : formatTelegramCaption(params.ownerId, params.originalName, params.uploader);

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const form = new FormData();
    form.append('chat_id', params.chatId);
    form.append('document', params.blob, safeBaseName);
    form.append('caption', caption);

    let waitMs = 450;
    try {
      const res = await fetch(url, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(180000),
      });

      const payload = (await res.json().catch(() => null)) as
        | TelegramApiResponse<TelegramMessageResult>
        | null;

      if (res.ok && payload && payload.ok && payload.result) {
        const fileId = extractFileIdFromMessage(payload.result);
        if (!fileId) {
          throw new Error('Telegram did not return a file reference.');
        }
        return {
          messageId: payload.result.message_id,
          fileId,
        };
      }

      const detail = payload?.description || `Telegram upload failed (${res.status})`;
      lastError = new Error(detail);
      if (res.status === 429) {
        const retryAfter = Math.max(1, Number(payload?.parameters?.retry_after || 2));
        if (attempt === 0 && retryAfter <= 2) {
          waitMs = (retryAfter + 0.25) * 1000;
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          continue;
        }
        throw new TelegramRateLimitError(detail, retryAfter);
      }
      if (res.status >= 400 && res.status < 500) {
        throw lastError;
      }
    } catch (err) {
      if (err instanceof TelegramRateLimitError) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error('Telegram upload request failed');
      if (
        lastError.message.includes('Telegram did not return') ||
        lastError.message.includes('chat not found') ||
        lastError.message.includes('not enough rights')
      ) {
        throw lastError;
      }
    }

    if (attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  throw lastError || new Error('Telegram upload failed');
}

export async function uploadBufferToTelegramChannel(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  ownerId: string;
  mode: 'single' | 'chunk';
  partIndex?: number;
  totalParts?: number;
  uploader?: TelegramUploaderInfo;
}): Promise<
  | { mode: 'single'; messageId: number; fileId: string; storageKey: string }
  | { mode: 'chunk'; index: number; size: number; messageId: number; fileId: string }
> {
  if (!Buffer.isBuffer(params.buffer) || params.buffer.byteLength <= 0) {
    throw new Error('Uploaded payload is empty.');
  }
  if (params.buffer.byteLength > TELEGRAM_DIRECT_PART_MAX_BYTES) {
    throw new Error('Chunk payload exceeds the 20 MB Telegram streaming chunk limit.');
  }

  const state = getTelegramConfigState();
  if (state.status !== 'ready') {
    const missing =
      state.status === 'partial'
        ? state.missingVar
        : 'TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID';
    throw new Error(
      `Telegram channel storage is not configured on this server (missing ${missing} in Environment Variables).`
    );
  }
  const chatId = await resolveEffectiveTelegramChatId(state.config);
  const safeBaseName = path.basename(params.originalName || 'file').replace(/[\r\n\t\0]+/g, ' ').trim() || 'file';

  if (params.mode === 'chunk') {
    const partIndex = Number(params.partIndex);
    const totalParts = Number(params.totalParts);
    if (
      !Number.isInteger(partIndex) ||
      partIndex < 0 ||
      partIndex >= TELEGRAM_MANIFEST_MAX_PARTS ||
      !Number.isInteger(totalParts) ||
      totalParts < 1 ||
      totalParts > TELEGRAM_MANIFEST_MAX_PARTS ||
      partIndex >= totalParts
    ) {
      throw new Error('Invalid chunk index or total parts.');
    }

    const partFilename = `${safeBaseName.slice(0, 100)}.part${String(partIndex + 1).padStart(3, '0')}.bin`;
    const caption = `Flash Cloud Chunk ${partIndex + 1}/${totalParts}\nFile: ${safeBaseName.slice(0, 180)}`;
    const sent = await sendBlobToTelegramChannel({
      botToken: state.config.botToken,
      chatId,
      blob: new Blob([new Uint8Array(params.buffer)], { type: 'application/octet-stream' }),
      originalName: partFilename,
      ownerId: params.ownerId,
      customCaption: caption,
    });

    return {
      mode: 'chunk',
      index: partIndex,
      size: params.buffer.byteLength,
      messageId: sent.messageId,
      fileId: sent.fileId,
    };
  }

  const mime = params.mimeType || 'application/octet-stream';
  const sent = await sendBlobToTelegramChannel({
    botToken: state.config.botToken,
    chatId,
    blob: new Blob([new Uint8Array(params.buffer)], { type: mime }),
    originalName: safeBaseName,
    ownerId: params.ownerId,
    uploader: params.uploader,
  });

  return {
    mode: 'single',
    messageId: sent.messageId,
    fileId: sent.fileId,
    storageKey: encodeTelegramStorageKey(sent.messageId, sent.fileId),
  };
}

export async function commitTelegramManifest(params: {
  ownerId: string;
  fileName: string;
  mimeType: string;
  totalSize: number;
  parts: unknown[];
  uploader?: TelegramUploaderInfo;
}): Promise<{ synced: true; storageKey: string; telegramMessageId: number }> {
  const state = getTelegramConfigState();
  if (state.status !== 'ready') {
    const missing =
      state.status === 'partial'
        ? state.missingVar
        : 'TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID';
    throw new Error(
      `Telegram channel storage is not configured on this server (missing ${missing} in Environment Variables).`
    );
  }

  const totalSize = Number(params.totalSize);
  if (!Number.isInteger(totalSize) || totalSize <= 0 || totalSize > TELEGRAM_MANIFEST_MAX_BYTES) {
    throw new Error('Total file size exceeds the 100 MB limit.');
  }
  if (!Array.isArray(params.parts) || params.parts.length === 0 || params.parts.length > TELEGRAM_MANIFEST_MAX_PARTS) {
    throw new Error('Invalid manifest parts count.');
  }

  const normalizedParts: TelegramManifestPart[] = params.parts.map((raw) => {
    const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const index = Number(record.index);
    const size = Number(record.size);
    const messageId = Number(record.messageId);
    const fileId = typeof record.fileId === 'string' ? record.fileId.trim() : '';

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= params.parts.length ||
      !Number.isInteger(size) ||
      size <= 0 ||
      size > TELEGRAM_DIRECT_PART_MAX_BYTES ||
      !Number.isSafeInteger(messageId) ||
      messageId <= 0 ||
      !TELEGRAM_FILE_ID_RE.test(fileId)
    ) {
      throw new Error('Invalid chunk reference inside manifest.');
    }
    return { index, size, messageId, fileId };
  });

  normalizedParts.sort((a, b) => a.index - b.index);
  let summedSize = 0;
  for (let i = 0; i < normalizedParts.length; i += 1) {
    if (normalizedParts[i].index !== i) {
      throw new Error('Manifest parts must be sequential with no gaps.');
    }
    summedSize += normalizedParts[i].size;
  }
  if (summedSize !== totalSize) {
    throw new Error('Manifest part sizes do not match total file size.');
  }

  const safeName =
    path.basename(params.fileName || 'file').replace(/[\r\n\t\0]+/g, ' ').trim().slice(0, 180) ||
    'file';
  const safeMime =
    typeof params.mimeType === 'string' && TELEGRAM_SAFE_MIME_RE.test(params.mimeType.split(';')[0].trim().toLowerCase())
      ? params.mimeType.split(';')[0].trim().toLowerCase()
      : 'application/octet-stream';

  const manifest: TelegramManifestPayload = {
    v: 1,
    name: safeName,
    mimeType: safeMime,
    totalSize,
    parts: normalizedParts,
  };

  const chatId = await resolveEffectiveTelegramChatId(state.config);
  const manifestBytes = Buffer.from(JSON.stringify(manifest), 'utf8');
  const sizeMb = (totalSize / (1024 * 1024)).toFixed(1);
  const sent = await sendBlobToTelegramChannel({
    botToken: state.config.botToken,
    chatId,
    blob: new Blob([manifestBytes], { type: 'application/json' }),
    originalName: `${safeName.slice(0, 100)}.flashmanifest.json`,
    ownerId: params.ownerId,
    uploader: params.uploader,
    customCaption: formatTelegramCaption(
      params.ownerId,
      `${safeName} (${sizeMb} MB, ${normalizedParts.length} parts)`,
      params.uploader
    ),
  });

  return {
    synced: true,
    storageKey: encodeTelegramManifestKey(sent.messageId, sent.fileId),
    telegramMessageId: sent.messageId,
  };
}

export async function uploadFileToTelegram(
  diskFilePath: string,
  originalName: string,
  mimeType: string,
  ownerId: string,
  uploader?: TelegramUploaderInfo
): Promise<{
  storageKey: string;
  messageId: number;
  fileId: string;
  directTelegramStream: boolean;
}> {
  const state = getTelegramConfigState();
  if (state.status !== 'ready') {
    throw new Error('Telegram channel storage is not configured on the server.');
  }

  const chatId = await resolveEffectiveTelegramChatId(state.config);

  const stat = await fs.promises.stat(diskFilePath);
  if (stat.size > TELEGRAM_UPLOAD_MAX_BYTES) {
    throw new Error('File exceeds the 50 MB Telegram Bot API upload limit.');
  }

  const blob = await fs.openAsBlob(diskFilePath, {
    type: mimeType || 'application/octet-stream',
  });
  const sent = await sendBlobToTelegramChannel({
    botToken: state.config.botToken,
    chatId,
    blob,
    originalName,
    ownerId,
    uploader,
  });

  const storageKey = encodeTelegramStorageKey(sent.messageId, sent.fileId);
  const directTelegramStream = stat.size <= TELEGRAM_GET_FILE_MAX_BYTES;
  if (directTelegramStream) {
    void resolveTelegramFilePath(state.config.botToken, sent.fileId).catch(() => {});
  }
  return {
    storageKey,
    messageId: sent.messageId,
    fileId: sent.fileId,
    directTelegramStream,
  };
}

export async function syncSignedUrlToTelegram(params: {
  signedUrl: string;
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
  ownerId?: string;
  uploader?: TelegramUploaderInfo;
}): Promise<TelegramSyncResult> {
  const validatedUrl = validateSupabaseSignedUploadUrl(params.signedUrl);

  if (typeof params.sizeBytes === 'number' && params.sizeBytes > TELEGRAM_GET_FILE_MAX_BYTES) {
    throw new Error('File exceeds the 20 MB Telegram streaming limit.');
  }

  const state = getTelegramConfigState();
  if (state.status === 'unconfigured') {
    return {
      synced: false,
      status: 'unconfigured',
      warning:
        'Telegram channel is not configured on the server (TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID are missing).',
    };
  }
  if (state.status === 'partial') {
    return {
      synced: false,
      status: 'partial',
      missingVar: state.missingVar,
      warning: `Missing ${state.missingVar} on the server for Telegram file storage.`,
    };
  }

  try {
    const chatId = await resolveEffectiveTelegramChatId(state.config);
    const upstream = await fetch(validatedUrl.toString(), {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
    });

    if (!upstream.ok) {
      throw new Error(`Could not read transfer file (${upstream.status}).`);
    }

    const declaredLength = Number(upstream.headers.get('content-length') || '0');
    if (Number.isFinite(declaredLength) && declaredLength > TELEGRAM_GET_FILE_MAX_BYTES) {
      throw new Error('File exceeds the 20 MB Telegram streaming limit.');
    }

    const buffer = await upstream.arrayBuffer();
    if (buffer.byteLength <= 0) {
      throw new Error('Uploaded file payload is empty.');
    }
    if (buffer.byteLength > TELEGRAM_GET_FILE_MAX_BYTES) {
      throw new Error('File exceeds the 20 MB Telegram streaming limit.');
    }

    const blob = new Blob([buffer], {
      type: params.mimeType || upstream.headers.get('content-type') || 'application/octet-stream',
    });
    const sent = await sendBlobToTelegramChannel({
      botToken: state.config.botToken,
      chatId,
      blob,
      originalName: params.fileName || 'file',
      ownerId: params.ownerId || 'user',
      uploader: params.uploader,
    });

    return {
      synced: true,
      status: 'synced',
      telegramMessageId: sent.messageId,
      storageKey: encodeTelegramStorageKey(sent.messageId, sent.fileId),
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Telegram upload failed.';
    return {
      synced: false,
      status: 'failed',
      warning: `Telegram upload failed: ${reason}`,
    };
  }
}

async function resolveTelegramFilePath(botToken: string, fileId: string): Promise<string> {
  const now = Date.now();
  const cached = filePathCache.get(fileId);
  if (cached && cached.expiresAt > now) {
    return cached.filePath;
  }

  const pending = inFlightFilePath.get(fileId);
  if (pending) {
    return pending;
  }

  const lookupPromise = (async () => {
    const result = await callTelegramJson<{ file_path?: string }>(botToken, 'getFile', {
      file_id: fileId,
    });
    const safePath = sanitizeTelegramFilePath(result.file_path || '');
    if (!safePath) {
      throw new Error('Telegram returned an invalid file path.');
    }

    if (filePathCache.size >= FILE_PATH_CACHE_MAX) {
      const firstKey = filePathCache.keys().next().value;
      if (firstKey) filePathCache.delete(firstKey);
    }
    filePathCache.set(fileId, {
      filePath: safePath,
      expiresAt: Date.now() + FILE_PATH_CACHE_TTL_MS,
    });

    return safePath;
  })().finally(() => {
    inFlightFilePath.delete(fileId);
  });

  inFlightFilePath.set(fileId, lookupPromise);
  return lookupPromise;
}

export async function streamTelegramFile(
  req: Request,
  res: Response,
  fileId: string,
  options: {
    wantDownload: boolean;
    requestedName: string;
    requestedMime: string;
  }
): Promise<void> {
  const state = getTelegramConfigState();
  if (state.status !== 'ready') {
    res.status(503).json({ error: 'Telegram channel storage is not configured.' });
    return;
  }

  const etag = `"tg-${fileId}"`;
  const { contentType: requestedContentType, forceAttachment } = sanitizeContentTypeForInline(
    options.requestedMime || undefined
  );
  const attachMode = options.wantDownload || forceAttachment;

  if (!attachMode && isMatchingEtagHeader(req.headers['if-none-match'], etag)) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    res.status(304).end();
    return;
  }

  const setDispositionHeader = () => {
    if (attachMode) {
      const cleanFilename =
        path.basename(options.requestedName || 'file').replace(/[\r\n"\\/]/g, '_') || 'file';
      const asciiFilename = cleanFilename.replace(/[^\x20-\x7E]/g, '_') || 'file';
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(cleanFilename)}`
      );
    } else {
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    }
  };

  // Serve directly from read-through disk cache when present (instant latency + HTTP Range support)
  const cachePath = resolveTelegramCachePath(fileId);
  if (cachePath && fs.existsSync(cachePath)) {
    try {
      const stat = await fs.promises.stat(cachePath);
      if (stat.isFile() && stat.size > 0) {
        const nowTime = new Date();
        void fs.promises.utimes(cachePath, nowTime, nowTime).catch(() => {});
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Type', requestedContentType);
        res.setHeader('Accept-Ranges', 'bytes');
        setDispositionHeader();
        await new Promise<void>((resolve, reject) => {
          res.sendFile(
            cachePath,
            {
              etag: false,
              lastModified: false,
              headers: {
                'Content-Type': requestedContentType,
                'X-Content-Type-Options': 'nosniff',
                'Accept-Ranges': 'bytes',
              },
            },
            (sendErr) => {
              if (!sendErr || res.headersSent) {
                resolve();
              } else {
                reject(sendErr);
              }
            }
          );
        });
        return;
      }
    } catch {
      // fall through to live Telegram fetch if cache read failed before headers were sent
    }
  }

  const fetchUpstream = async (forceRefresh = false): Promise<globalThis.Response> => {
    if (forceRefresh) {
      filePathCache.delete(fileId);
    }
    const tgPath = await resolveTelegramFilePath(state.config.botToken, fileId);
    const fileUrl = `${TELEGRAM_API_ORIGIN}/file/bot${encodeURIComponent(
      state.config.botToken
    )}/${tgPath}`;
    const headers: Record<string, string> = {};
    if (typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range.trim())) {
      headers.Range = req.headers.range.trim();
    }
    return fetch(fileUrl, {
      headers,
      signal: AbortSignal.timeout(45000),
    });
  };

  let upstream = await fetchUpstream(false);
  if (upstream.status === 404) {
    upstream = await fetchUpstream(true);
  }

  if (!upstream.ok || !upstream.body) {
    res.status(upstream.status === 404 ? 404 : 502).json({
      error: 'Unable to retrieve file from Telegram channel.',
    });
    return;
  }

  const { contentType, forceAttachment: resolvedForceAttachment } = sanitizeContentTypeForInline(
    options.requestedMime || upstream.headers.get('content-type') || undefined
  );

  res.status(upstream.status);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', contentType);

  const contentLength = upstream.headers.get('content-length');
  if (contentLength) {
    res.setHeader('Content-Length', contentLength);
  }
  const contentRange = upstream.headers.get('content-range');
  if (contentRange) {
    res.setHeader('Content-Range', contentRange);
  }
  const acceptRanges = upstream.headers.get('accept-ranges');
  if (acceptRanges) {
    res.setHeader('Accept-Ranges', acceptRanges);
  } else {
    res.setHeader('Accept-Ranges', 'bytes');
  }

  if (options.wantDownload || resolvedForceAttachment) {
    const cleanFilename =
      path.basename(options.requestedName || 'file').replace(/[\r\n"\\/]/g, '_') || 'file';
    const asciiFilename = cleanFilename.replace(/[^\x20-\x7E]/g, '_') || 'file';
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(cleanFilename)}`
    );
  } else {
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
  }

  const nodeStream = Readable.fromWeb(
    upstream.body as unknown as import('node:stream/web').ReadableStream
  );

  // Tee full HTTP 200 Telegram responses into the bounded read-through cache without delaying streaming
  const parsedLen = contentLength ? Number(contentLength) : NaN;
  const shouldTeeCache =
    Boolean(cachePath) &&
    upstream.status === 200 &&
    !inFlightCacheWrites.has(fileId) &&
    (Number.isNaN(parsedLen) || (parsedLen > 0 && parsedLen <= TELEGRAM_GET_FILE_MAX_BYTES));

  let tempCachePath: string | null = null;
  let cacheWriter: fs.WriteStream | null = null;
  let cacheBytesWritten = 0;
  let cacheAborted = false;

  if (shouldTeeCache && cachePath) {
    inFlightCacheWrites.add(fileId);
    tempCachePath = `${cachePath}.part-${crypto.randomUUID()}`;
    try {
      fs.mkdirSync(path.dirname(cachePath), { recursive: true });
      cacheWriter = fs.createWriteStream(tempCachePath);
      cacheWriter.on('error', () => {
        cacheAborted = true;
      });
    } catch {
      inFlightCacheWrites.delete(fileId);
      tempCachePath = null;
      cacheWriter = null;
    }
  }

  const cleanupPartialCache = () => {
    if (cacheWriter) {
      cacheWriter.destroy();
      cacheWriter = null;
    }
    if (tempCachePath) {
      const p = tempCachePath;
      tempCachePath = null;
      void fs.promises.unlink(p).catch(() => {});
    }
    if (shouldTeeCache) {
      inFlightCacheWrites.delete(fileId);
    }
  };

  req.on('close', () => {
    if (!res.writableEnded) {
      cacheAborted = true;
      nodeStream.destroy();
      cleanupPartialCache();
    }
  });

  if (cacheWriter && tempCachePath && cachePath) {
    nodeStream.on('data', (chunk: Buffer) => {
      if (cacheAborted || !cacheWriter) return;
      cacheBytesWritten += chunk.length;
      if (cacheBytesWritten > TELEGRAM_GET_FILE_MAX_BYTES) {
        cacheAborted = true;
        cleanupPartialCache();
        return;
      }
      cacheWriter.write(chunk);
    });

    nodeStream.on('end', () => {
      if (cacheAborted || !cacheWriter || !tempCachePath) {
        cleanupPartialCache();
        return;
      }
      const finalizedTemp = tempCachePath;
      const writer = cacheWriter;
      tempCachePath = null;
      cacheWriter = null;
      writer.end(() => {
        if (cacheAborted || cacheBytesWritten <= 0) {
          void fs.promises.unlink(finalizedTemp).catch(() => {});
          inFlightCacheWrites.delete(fileId);
          return;
        }
        fs.promises
          .rename(finalizedTemp, cachePath)
          .then(() => pruneTelegramCache())
          .catch(() => fs.promises.unlink(finalizedTemp).catch(() => {}))
          .finally(() => {
            inFlightCacheWrites.delete(fileId);
          });
      });
    });
  }

  nodeStream.on('error', () => {
    cacheAborted = true;
    cleanupPartialCache();
    if (!res.headersSent) {
      res.status(502).end();
    } else {
      res.end();
    }
  });
  nodeStream.pipe(res);
}

export async function deleteTelegramMessage(messageId: number): Promise<void> {
  const state = getTelegramConfigState();
  if (state.status !== 'ready') return;

  const chatId = await resolveEffectiveTelegramChatId(state.config);

  try {
    await callTelegramJson<boolean>(state.config.botToken, 'deleteMessage', {
      chat_id: chatId,
      message_id: messageId,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('message to delete not found') || msg.includes("message can't be deleted")) {
      return;
    }
    throw err;
  }
}

export async function deleteTelegramMessagesBestEffort(messageIds: number[]): Promise<void> {
  const state = getTelegramConfigState();
  if (state.status !== 'ready') return;

  const uniqueIds = Array.from(
    new Set(messageIds.filter((id) => Number.isSafeInteger(id) && id > 0))
  ).slice(0, 60);
  if (uniqueIds.length === 0) return;

  const chatId = await resolveEffectiveTelegramChatId(state.config);
  const BATCH_SIZE = 5;
  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    const batch = uniqueIds.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map((messageId) =>
        callTelegramJson<boolean>(state.config.botToken, 'deleteMessage', {
          chat_id: chatId,
          message_id: messageId,
        }).catch(() => {})
      )
    );
  }
}

async function fetchTelegramManifest(
  botToken: string,
  manifestFileId: string
): Promise<TelegramManifestPayload> {
  const now = Date.now();
  const cached = manifestCache.get(manifestFileId);
  if (cached && cached.expiresAt > now) {
    return cached.manifest;
  }

  const fetchJson = async (forceRefresh: boolean): Promise<globalThis.Response> => {
    if (forceRefresh) filePathCache.delete(manifestFileId);
    const tgPath = await resolveTelegramFilePath(botToken, manifestFileId);
    const url = `${TELEGRAM_API_ORIGIN}/file/bot${encodeURIComponent(botToken)}/${tgPath}`;
    return fetch(url, { signal: AbortSignal.timeout(20000) });
  };

  let res = await fetchJson(false);
  if (res.status === 404) {
    res = await fetchJson(true);
  }
  if (!res.ok) {
    throw new Error(`Unable to fetch manifest (${res.status}).`);
  }

  const rawText = await res.text();
  if (rawText.length > 256 * 1024) {
    throw new Error('Manifest exceeds safety size limit.');
  }
  const parsed = JSON.parse(rawText) as Partial<TelegramManifestPayload> | null;
  if (
    !parsed ||
    parsed.v !== 1 ||
    !Number.isInteger(parsed.totalSize) ||
    (parsed.totalSize || 0) <= 0 ||
    (parsed.totalSize || 0) > TELEGRAM_MANIFEST_MAX_BYTES ||
    !Array.isArray(parsed.parts) ||
    parsed.parts.length === 0 ||
    parsed.parts.length > TELEGRAM_MANIFEST_MAX_PARTS
  ) {
    throw new Error('Invalid Telegram file manifest.');
  }

  const parts: TelegramManifestPart[] = [...parsed.parts]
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

  const manifest: TelegramManifestPayload = {
    v: 1,
    name: typeof parsed.name === 'string' && parsed.name ? parsed.name : 'file',
    mimeType:
      typeof parsed.mimeType === 'string' && parsed.mimeType
        ? parsed.mimeType
        : 'application/octet-stream',
    totalSize: parsed.totalSize!,
    parts,
  };

  if (manifestCache.size >= MANIFEST_CACHE_MAX) {
    const firstKey = manifestCache.keys().next().value;
    if (firstKey) manifestCache.delete(firstKey);
  }
  manifestCache.set(manifestFileId, {
    manifest,
    expiresAt: Date.now() + MANIFEST_CACHE_TTL_MS,
  });

  return manifest;
}

export async function deleteTelegramManifest(messageId: number, fileId: string): Promise<void> {
  const state = getTelegramConfigState();
  if (state.status !== 'ready') return;

  const messageIds: number[] = [messageId];
  try {
    const manifest = await fetchTelegramManifest(state.config.botToken, fileId);
    for (const part of manifest.parts) {
      messageIds.push(part.messageId);
      await evictTelegramCacheEntry(part.fileId);
    }
  } catch {
    // Manifest missing or already gone; still delete the manifest post itself
  }
  manifestCache.delete(fileId);
  await deleteTelegramMessagesBestEffort(messageIds);
}

async function writeChunkWithBackpressure(res: Response, chunk: Uint8Array): Promise<void> {
  if (chunk.byteLength === 0 || res.destroyed || res.writableEnded) return;
  if (!res.write(chunk)) {
    await new Promise<void>((resolve) => {
      res.once('drain', resolve);
      res.once('close', resolve);
    });
  }
}

export async function streamTelegramManifestFile(
  req: Request,
  res: Response,
  manifestFileId: string,
  options: {
    wantDownload: boolean;
    requestedName: string;
    requestedMime: string;
  }
): Promise<void> {
  const state = getTelegramConfigState();
  if (state.status !== 'ready') {
    res.status(503).json({ error: 'Telegram channel storage is not configured.' });
    return;
  }

  const etag = `"tgm-${manifestFileId}"`;
  const { forceAttachment: requestedForceAttach } = sanitizeContentTypeForInline(
    options.requestedMime || undefined
  );
  if (!options.wantDownload && !requestedForceAttach && isMatchingEtagHeader(req.headers['if-none-match'], etag)) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    res.status(304).end();
    return;
  }

  let manifest: TelegramManifestPayload;
  try {
    manifest = await fetchTelegramManifest(state.config.botToken, manifestFileId);
  } catch {
    res.status(404).json({ error: 'File manifest could not be retrieved from Telegram channel.' });
    return;
  }

  const range = parseByteRangeHeader(
    typeof req.headers.range === 'string' ? req.headers.range : undefined,
    manifest.totalSize
  );
  if (range === 'unsatisfiable') {
    res.setHeader('Content-Range', `bytes */${manifest.totalSize}`);
    res.status(416).end();
    return;
  }

  const { contentType, forceAttachment } = sanitizeContentTypeForInline(
    options.requestedMime || manifest.mimeType || undefined
  );
  const attachMode = options.wantDownload || forceAttachment;
  const responseLength = range.end - range.start + 1;

  res.status(range.isPartial ? 206 : 200);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(responseLength));
  res.setHeader('Accept-Ranges', 'bytes');
  if (range.isPartial) {
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${manifest.totalSize}`);
  }

  if (attachMode) {
    const cleanFilename =
      path.basename(options.requestedName || manifest.name || 'file').replace(/[\r\n"\\/]/g, '_') ||
      'file';
    const asciiFilename = cleanFilename.replace(/[^\x20-\x7E]/g, '_') || 'file';
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(cleanFilename)}`
    );
  } else {
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
  }

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const abortCtrl = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) {
      abortCtrl.abort();
    }
  };
  req.on('close', handleClose);

  try {
    let cursor = 0;
    for (const part of manifest.parts) {
      const partStart = cursor;
      const partEnd = cursor + part.size - 1;
      cursor += part.size;

      if (partEnd < range.start) continue;
      if (partStart > range.end) break;
      if (abortCtrl.signal.aborted || res.destroyed) break;

      const subStart = Math.max(0, range.start - partStart);
      const subEnd = Math.min(part.size - 1, range.end - partStart);
      const neededBytes = subEnd - subStart + 1;

      const cachePath = resolveTelegramCachePath(part.fileId);
      if (cachePath && fs.existsSync(cachePath)) {
        try {
          const stat = await fs.promises.stat(cachePath);
          if (stat.isFile() && stat.size === part.size) {
            const rs = fs.createReadStream(cachePath, { start: subStart, end: subEnd });
            for await (const buf of rs) {
              if (abortCtrl.signal.aborted) break;
              await writeChunkWithBackpressure(res, buf as Buffer);
            }
            continue;
          }
        } catch {
          // Fall through to Telegram fetch if disk cache read fails
        }
      }

      const fetchPart = async (forceRefresh: boolean): Promise<globalThis.Response> => {
        if (forceRefresh) filePathCache.delete(part.fileId);
        const tgPath = await resolveTelegramFilePath(state.config.botToken, part.fileId);
        const fileUrl = `${TELEGRAM_API_ORIGIN}/file/bot${encodeURIComponent(
          state.config.botToken
        )}/${tgPath}`;
        const headers: Record<string, string> = {};
        if (subStart > 0 || subEnd < part.size - 1) {
          headers.Range = `bytes=${subStart}-${subEnd}`;
        }
        return fetch(fileUrl, {
          headers,
          signal: AbortSignal.any([abortCtrl.signal, AbortSignal.timeout(45000)]),
        });
      };

      let upstream = await fetchPart(false);
      if (upstream.status === 404) {
        upstream = await fetchPart(true);
      }
      if (!upstream.ok || !upstream.body) {
        throw new Error(`Unable to stream Telegram part (${upstream.status}).`);
      }

      const upstreamFull200ForPartial = upstream.status === 200 && (subStart > 0 || subEnd < part.size - 1);
      const reader = upstream.body.getReader();
      let seenInUpstream = 0;
      let writtenFromPart = 0;
      try {
        while (true) {
          if (abortCtrl.signal.aborted) break;
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;

          if (upstreamFull200ForPartial) {
            const chunkStart = seenInUpstream;
            const chunkEnd = seenInUpstream + value.byteLength - 1;
            seenInUpstream += value.byteLength;
            if (chunkEnd < subStart || chunkStart > subEnd) continue;
            const sliceFrom = Math.max(0, subStart - chunkStart);
            const sliceTo = Math.min(value.byteLength, subEnd - chunkStart + 1);
            const subSlice = value.subarray(sliceFrom, sliceTo);
            writtenFromPart += subSlice.byteLength;
            await writeChunkWithBackpressure(res, subSlice);
          } else {
            const remaining = neededBytes - writtenFromPart;
            if (remaining <= 0) break;
            const out = value.byteLength > remaining ? value.subarray(0, remaining) : value;
            writtenFromPart += out.byteLength;
            await writeChunkWithBackpressure(res, out);
          }
        }
      } finally {
        reader.releaseLock();
      }
    }

    if (!res.writableEnded) {
      res.end();
    }
  } catch {
    if (!res.writableEnded) {
      res.end();
    }
  } finally {
    req.off('close', handleClose);
  }
}
