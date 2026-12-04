import type { RealtimeChannel, User } from '@supabase/supabase-js';
import {
  getSupabaseClient,
  getSupabaseStorageBucket,
  requireSupabaseClient,
  resolveLiveSupabaseSession,
} from '../lib/supabase';
import type { AdminSecurityConfig, CloudFile, CloudFolder, UserProfile } from '../types/cloud';
import {
  DEFAULT_SERVERLESS_UPLOAD_CAPABILITIES,
  MAX_UPLOAD_FILE_BYTES,
  SCHEMA_LIMITS,
  TELEGRAM_DIRECT_PART_BYTES,
  type TelegramUploadCapabilities,
  type UploadServerPayload,
  categorizeFile,
  clampString,
  computeUploadChunks,
  formatSupabaseAuthError,
  hashUsernameKey,
  isMissingAdminSchemaError,
  isMissingUserDeletedSchemaError,
  normalizeTelegramUploadCapabilities,
  parseJsonApiResponse,
  resolveCanonicalMimeType,
  resolveTelegramUploadPlan,
  sanitizeId,
} from '../utils/cloudLogic';

export class UsernameTakenError extends Error {
  constructor(
    message = 'This username is already taken by another account. Please choose a different username.'
  ) {
    super(message);
    this.name = 'UsernameTakenError';
  }
}

export class AccountNotFoundError extends Error {
  constructor(
    message = 'No existing Flash Cloud account was found for this Gmail. Switch to Create Account to set up your username and phone number.'
  ) {
    super(message);
    this.name = 'AccountNotFoundError';
  }
}

export type AuthFlowMode = 'login' | 'signup' | 'session';

export interface UploaderMeta {
  username?: string;
  email?: string;
  phone?: string;
  dateLabel?: string;
  timeLabel?: string;
}

interface DbUserProfileRow {
  uid: string;
  username: string;
  username_key: string;
  email: string;
  phone: string;
  photo_url: string;
  locker_pin_hash: string;
  locker_pin_salt: string;
  is_banned: boolean;
  banned_at: string;
  is_sub_admin?: boolean;
  sub_admin_granted_at?: string;
  created_at: string;
  updated_at: string;
}

interface DbAdminSettingsRow {
  id: string;
  unlock_pin_hash: string;
  unlock_pin_salt: string;
  updated_by?: string;
  updated_at: string;
}

interface DbFolderRow {
  id: string;
  owner_id: string;
  name: string;
  parent_id: string;
  is_favorite: boolean;
  is_trashed: boolean;
  trashed_at: string;
  is_locked: boolean;
  created_at: string;
  updated_at: string;
}

interface DbFileRow {
  id: string;
  owner_id: string;
  name: string;
  folder_id: string;
  mime_type: string;
  category: string;
  size_bytes: number;
  storage_key: string;
  preview_url: string | null;
  is_favorite: boolean;
  is_trashed: boolean;
  trashed_at: string;
  user_deleted?: boolean;
  user_deleted_at?: string;
  is_locked: boolean;
  created_at: string;
  updated_at: string;
}

// Local immediate refresh listeners so UI updates instantaneously alongside Supabase Realtime
type RefreshTopic = 'user_profiles' | 'folders' | 'files' | 'admin_settings';
const localRefreshListeners: Record<RefreshTopic, Set<() => void>> = {
  user_profiles: new Set(),
  folders: new Set(),
  files: new Set(),
  admin_settings: new Set(),
};

function registerLocalRefresh(topic: RefreshTopic, fn: () => void): () => void {
  localRefreshListeners[topic].add(fn);
  return () => {
    localRefreshListeners[topic].delete(fn);
  };
}

function notifyLocalRefresh(topic: RefreshTopic): void {
  for (const fn of localRefreshListeners[topic]) {
    fn();
  }
}

let filesUserDeletedColumnSupported: boolean | null = null;

export function syncFilesUserDeletedColumnSupport(supported: boolean | null): void {
  filesUserDeletedColumnSupported = supported;
}

function formatCloudWriteError(
  err: { code?: string; message?: string },
  fallback: string
): Error {
  const msg = err.message || fallback;
  const lower = msg.toLowerCase();
  if (
    err.code === '42501' ||
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    lower.includes('row-level security') ||
    lower.includes('violates row-level security policy') ||
    lower.includes('permission denied for table') ||
    lower.includes('schema cache') ||
    lower.includes('could not find the') ||
    lower.includes('does not exist')
  ) {
    const formatted = formatSupabaseAuthError(err);
    return new Error(`${formatted.message} ${formatted.setupHint || ''}`.trim());
  }
  return new Error(msg);
}

async function requireAuthenticatedSessionUid(expectedUid?: string): Promise<string> {
  const client = requireSupabaseClient();
  const resolved = await resolveLiveSupabaseSession(client);
  const liveUid = resolved.session?.user?.id || '';
  if (!liveUid) {
    throw new Error(
      'Your login session expired or could not be verified. Please sign out and sign in with Gmail again.'
    );
  }
  if (expectedUid && liveUid !== expectedUid) {
    throw new Error('Account session changed. Please reload the page and try again.');
  }
  return liveUid;
}

// Ephemeral in-memory signed URL cache (45-minute TTL for 60-minute signed URLs)
const SIGNED_URL_TTL_MS = 45 * 60 * 1000;
const signedUrlCache = new Map<string, { url: string; expiresAtMs: number }>();

function buildSupabaseObjectPath(ownerId: string, storageKey: string): string {
  const cleanKey = (storageKey || '').trim().replace(/^\/+/, '');
  if (!cleanKey) return '';
  if (cleanKey.startsWith(`${ownerId}/`)) {
    return cleanKey;
  }
  return `${ownerId}/${cleanKey}`;
}

function toMillis(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === 'string' && val.trim()) {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return Date.now();
}

function mapUserProfileRow(row: Partial<DbUserProfileRow>, fallbackUid = ''): UserProfile {
  return {
    uid: String(row.uid || fallbackUid),
    username: String(row.username || ''),
    usernameKey: row.username_key ? String(row.username_key) : undefined,
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    photoURL: String(row.photo_url || ''),
    lockerPinHash: typeof row.locker_pin_hash === 'string' ? row.locker_pin_hash : '',
    lockerPinSalt: typeof row.locker_pin_salt === 'string' ? row.locker_pin_salt : '',
    isBanned: Boolean(row.is_banned),
    bannedAt: typeof row.banned_at === 'string' ? row.banned_at : '',
    isSubAdmin: Boolean(row.is_sub_admin),
    subAdminGrantedAt:
      typeof row.sub_admin_granted_at === 'string' ? row.sub_admin_granted_at : '',
    createdAtMs: toMillis(row.created_at),
    updatedAtMs: toMillis(row.updated_at),
  };
}

function mapAdminSecurityConfigRow(row: Partial<DbAdminSettingsRow>): AdminSecurityConfig {
  return {
    unlockPinHash: typeof row.unlock_pin_hash === 'string' ? row.unlock_pin_hash : '',
    unlockPinSalt: typeof row.unlock_pin_salt === 'string' ? row.unlock_pin_salt : '',
    updatedAtMs: toMillis(row.updated_at),
  };
}

function mapFolderRow(row: Partial<DbFolderRow>, fallbackOwner = ''): CloudFolder {
  return {
    id: String(row.id || ''),
    ownerId: String(row.owner_id || fallbackOwner),
    name: String(row.name || 'Untitled Folder'),
    parentId: String(row.parent_id || ''),
    isFavorite: Boolean(row.is_favorite),
    isTrashed: Boolean(row.is_trashed),
    trashedAt: String(row.trashed_at || ''),
    isLocked: Boolean(row.is_locked),
    createdAtMs: toMillis(row.created_at),
    updatedAtMs: toMillis(row.updated_at),
  };
}

function mapFileRow(row: Partial<DbFileRow>, fallbackOwner = ''): CloudFile {
  const name = String(row.name || 'Untitled');
  const mimeType = resolveCanonicalMimeType(String(row.mime_type || ''), name);
  const rawCategory = row.category as CloudFile['category'] | undefined;
  const category =
    rawCategory && rawCategory !== 'other' ? rawCategory : categorizeFile(mimeType, name);
  return {
    id: String(row.id || ''),
    ownerId: String(row.owner_id || fallbackOwner),
    name,
    folderId: String(row.folder_id || ''),
    mimeType,
    category,
    sizeBytes: Number(row.size_bytes || 0),
    storageKey: String(row.storage_key || ''),
    previewUrl: typeof row.preview_url === 'string' ? row.preview_url : undefined,
    isFavorite: Boolean(row.is_favorite),
    isTrashed: Boolean(row.is_trashed),
    trashedAt: String(row.trashed_at || ''),
    userDeleted: Boolean(row.user_deleted),
    userDeletedAt: typeof row.user_deleted_at === 'string' ? row.user_deleted_at : '',
    isLocked: Boolean(row.is_locked),
    createdAtMs: toMillis(row.created_at),
    updatedAtMs: toMillis(row.updated_at),
  };
}

async function hydrateSignedUrls(files: CloudFile[]): Promise<CloudFile[]> {
  const client = getSupabaseClient();
  if (!client || files.length === 0) return files;

  const now = Date.now();
  const pendingByPath = new Map<string, number[]>();
  const resolved = files.map((file, idx) => {
    if (file.previewUrl && file.previewUrl.startsWith('/assets/')) {
      return file;
    }
    if (
      !file.storageKey ||
      file.storageKey.startsWith('tg--') ||
      file.storageKey.startsWith('tgm--') ||
      !file.ownerId
    ) {
      return file;
    }
    const objectPath = buildSupabaseObjectPath(file.ownerId, file.storageKey);
    const cached = signedUrlCache.get(objectPath);
    if (cached && cached.expiresAtMs > now) {
      return { ...file, signedUrl: cached.url };
    }
    const list = pendingByPath.get(objectPath);
    if (list) {
      list.push(idx);
    } else {
      pendingByPath.set(objectPath, [idx]);
    }
    return file;
  });

  const paths = Array.from(pendingByPath.keys());
  if (paths.length === 0) {
    return resolved;
  }

  const BATCH_SIZE = 50;
  for (let i = 0; i < paths.length; i += BATCH_SIZE) {
    const chunk = paths.slice(i, i + BATCH_SIZE);
    const { data, error } = await client.storage
      .from(getSupabaseStorageBucket())
      .createSignedUrls(chunk, 3600);
    if (error || !Array.isArray(data)) {
      continue;
    }
    for (const item of data) {
      if (!item?.path || !item?.signedUrl) continue;
      signedUrlCache.set(item.path, {
        url: item.signedUrl,
        expiresAtMs: Date.now() + SIGNED_URL_TTL_MS,
      });
      const targetIndices = pendingByPath.get(item.path) ?? [];
      for (const idx of targetIndices) {
        resolved[idx] = { ...resolved[idx], signedUrl: item.signedUrl };
      }
    }
  }

  return resolved;
}

function extractUserAvatar(user: User): string {
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const candidates = [
    meta.avatar_url,
    meta.picture,
    user.identities?.[0]?.identity_data?.avatar_url,
    user.identities?.[0]?.identity_data?.picture,
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim()) {
      return clampString(val, SCHEMA_LIMITS.PHOTO_URL_MAX);
    }
  }
  return '';
}

function extractDisplayName(user: User, email: string): string {
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const raw =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    email.split('@')[0] ||
    'user';
  return clampString(raw, SCHEMA_LIMITS.USERNAME_MAX);
}

export async function upsertUserProfile(
  user: User,
  usernameInput: string,
  phoneInput: string,
  mode: AuthFlowMode = 'signup'
): Promise<UserProfile> {
  const client = requireSupabaseClient();
  const uid = user.id;
  const email = clampString(user.email || 'user@gmail.com', SCHEMA_LIMITS.EMAIL_MAX);
  const photoURL = extractUserAvatar(user);
  const requestedUsername = clampString(usernameInput, SCHEMA_LIMITS.USERNAME_MAX);
  const fallbackUsername = extractDisplayName(user, email);

  const explicitKey = requestedUsername ? await hashUsernameKey(requestedUsername) : null;
  const fallbackKey = await hashUsernameKey(fallbackUsername);

  const { data: existingRow, error: fetchErr } = await client
    .from('user_profiles')
    .select('*')
    .eq('uid', uid)
    .maybeSingle<DbUserProfileRow>();

  if (fetchErr) {
    throw new Error(fetchErr.message || 'Unable to verify account profile.');
  }

  if (existingRow) {
    const prevPhotoURL = clampString(existingRow.photo_url || '', SCHEMA_LIMITS.PHOTO_URL_MAX);
    const nextPhotoURL = photoURL || prevPhotoURL;

    if (existingRow.is_banned) {
      return mapUserProfileRow({ ...existingRow, photo_url: nextPhotoURL }, uid);
    }

    const nextUsername = clampString(
      (mode === 'signup' ? requestedUsername : '') || existingRow.username || fallbackUsername,
      SCHEMA_LIMITS.USERNAME_MAX
    );
    const nextPhone = clampString(
      (mode === 'signup' ? phoneInput.trim() : '') || existingRow.phone || '',
      SCHEMA_LIMITS.PHONE_MAX
    );
    const nextKey =
      mode === 'signup' && requestedUsername && explicitKey
        ? explicitKey
        : existingRow.username_key || (await hashUsernameKey(nextUsername));

    const { data: claimRow, error: claimFetchErr } = await client
      .from('username_claims')
      .select('username_key, owner_id')
      .eq('username_key', nextKey)
      .maybeSingle<{ username_key: string; owner_id: string }>();

    if (claimFetchErr) {
      throw new Error(claimFetchErr.message || 'Failed checking username availability.');
    }

    if (claimRow && claimRow.owner_id !== uid) {
      throw new UsernameTakenError();
    }

    if (
      mode !== 'signup' &&
      existingRow.username === nextUsername &&
      existingRow.username_key === nextKey &&
      existingRow.phone === nextPhone &&
      prevPhotoURL === nextPhotoURL &&
      claimRow
    ) {
      return mapUserProfileRow(existingRow, uid);
    }

    if (!claimRow) {
      const { error: claimInsertErr } = await client.from('username_claims').insert({
        username_key: nextKey,
        owner_id: uid,
      });
      if (claimInsertErr) {
        if (claimInsertErr.code === '23505') {
          throw new UsernameTakenError();
        }
        throw new Error(claimInsertErr.message || 'Could not reserve username.');
      }
    }

    const nowIso = new Date().toISOString();
    const { data: updatedRow, error: updateErr } = await client
      .from('user_profiles')
      .update({
        username: nextUsername,
        username_key: nextKey,
        phone: nextPhone,
        photo_url: nextPhotoURL,
        updated_at: nowIso,
      })
      .eq('uid', uid)
      .select('*')
      .single<DbUserProfileRow>();

    if (updateErr) {
      if (updateErr.code === '23505') {
        throw new UsernameTakenError();
      }
      throw new Error(updateErr.message || 'Failed updating profile.');
    }

    if (existingRow.username_key && existingRow.username_key !== nextKey) {
      await client
        .from('username_claims')
        .delete()
        .eq('username_key', existingRow.username_key)
        .eq('owner_id', uid);
    }

    notifyLocalRefresh('user_profiles');
    return mapUserProfileRow(updatedRow, uid);
  }

  if (mode === 'login' || mode === 'session') {
    throw new AccountNotFoundError();
  }

  const nextUsername = requestedUsername || fallbackUsername;
  const nextKey = explicitKey || fallbackKey;
  const nextPhone = clampString(phoneInput.trim(), SCHEMA_LIMITS.PHONE_MAX);

  const { data: existingClaim, error: checkErr } = await client
    .from('username_claims')
    .select('username_key, owner_id')
    .eq('username_key', nextKey)
    .maybeSingle<{ username_key: string; owner_id: string }>();

  if (checkErr) {
    throw new Error(checkErr.message || 'Failed verifying username.');
  }

  if (existingClaim && existingClaim.owner_id !== uid) {
    throw new UsernameTakenError();
  }

  let createdClaim = false;
  if (!existingClaim) {
    const { data: liveSessionData } = await client.auth.getSession();
    if (liveSessionData.session?.user?.id !== uid) {
      throw new Error('Auth session missing! Please sign in with Gmail again to finish creating your account.');
    }
    const { error: insertClaimErr } = await client.from('username_claims').insert({
      username_key: nextKey,
      owner_id: uid,
    });
    if (insertClaimErr) {
      if (insertClaimErr.code === '23505') {
        throw new UsernameTakenError();
      }
      throw new Error(insertClaimErr.message || 'Could not reserve username.');
    }
    createdClaim = true;
  }

  const nowIso = new Date().toISOString();
  const { data: insertedProfile, error: insertProfileErr } = await client
    .from('user_profiles')
    .insert({
      uid,
      username: nextUsername,
      username_key: nextKey,
      email,
      phone: nextPhone,
      photo_url: photoURL,
      locker_pin_hash: '',
      locker_pin_salt: '',
      is_banned: false,
      banned_at: '',
      created_at: nowIso,
      updated_at: nowIso,
    })
    .select('*')
    .single<DbUserProfileRow>();

  if (insertProfileErr) {
    if (createdClaim) {
      await client
        .from('username_claims')
        .delete()
        .eq('username_key', nextKey)
        .eq('owner_id', uid);
    }
    if (insertProfileErr.code === '23505') {
      throw new UsernameTakenError();
    }
    throw new Error(insertProfileErr.message || 'Failed creating user profile.');
  }

  notifyLocalRefresh('user_profiles');
  return mapUserProfileRow(insertedProfile, uid);
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    onData(null);
    return () => {};
  }

  let active = true;
  const load = async () => {
    const { data, error } = await client
      .from('user_profiles')
      .select('*')
      .eq('uid', uid)
      .maybeSingle<DbUserProfileRow>();
    if (!active) return;
    if (error) {
      onError?.(new Error(error.message));
      return;
    }
    onData(data ? mapUserProfileRow(data, uid) : null);
  };

  void load();
  const unsubLocal = registerLocalRefresh('user_profiles', () => void load());
  const channel: RealtimeChannel = client
    .channel(`user_profile_${uid}_${Math.random().toString(36).slice(2, 7)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'user_profiles', filter: `uid=eq.${uid}` },
      () => {
        void load();
      }
    )
    .subscribe();

  return () => {
    active = false;
    unsubLocal();
    void client.removeChannel(channel);
  };
}

export function subscribeFolders(
  uid: string,
  onData: (folders: CloudFolder[]) => void,
  onError?: (err: Error) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    onData([]);
    return () => {};
  }

  let active = true;
  const load = async () => {
    const { data, error } = await client
      .from('folders')
      .select('*')
      .eq('owner_id', uid)
      .order('updated_at', { ascending: false });
    if (!active) return;
    if (error) {
      onError?.(new Error(error.message));
      return;
    }
    onData((data || []).map((row) => mapFolderRow(row as DbFolderRow, uid)));
  };

  void load();
  const unsubLocal = registerLocalRefresh('folders', () => void load());
  const channel = client
    .channel(`folders_${uid}_${Math.random().toString(36).slice(2, 7)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'folders', filter: `owner_id=eq.${uid}` },
      () => {
        void load();
      }
    )
    .subscribe();

  return () => {
    active = false;
    unsubLocal();
    void client.removeChannel(channel);
  };
}

export function subscribeFiles(
  uid: string,
  onData: (files: CloudFile[]) => void,
  onError?: (err: Error) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    onData([]);
    return () => {};
  }

  let active = true;
  const load = async () => {
    const { data, error } = await client
      .from('files')
      .select('*')
      .eq('owner_id', uid)
      .order('updated_at', { ascending: false });
    if (!active) return;
    if (error) {
      onError?.(new Error(error.message));
      return;
    }
    const mapped = (data || []).map((row) => mapFileRow(row as DbFileRow, uid));
    const hydrated = await hydrateSignedUrls(mapped);
    if (!active) return;
    onData(hydrated);
  };

  void load();
  const unsubLocal = registerLocalRefresh('files', () => void load());
  const channel = client
    .channel(`files_${uid}_${Math.random().toString(36).slice(2, 7)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'files', filter: `owner_id=eq.${uid}` },
      () => {
        void load();
      }
    )
    .subscribe();

  return () => {
    active = false;
    unsubLocal();
    void client.removeChannel(channel);
  };
}

export async function createFolderInCloud(
  uid: string,
  name: string,
  parentId = '',
  isLocked = false
): Promise<string> {
  const client = requireSupabaseClient();
  const activeUid = await requireAuthenticatedSessionUid(uid);
  const folderId = sanitizeId(`fld_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const cleanName = clampString(name || 'New Folder', SCHEMA_LIMITS.FOLDER_NAME_MAX);
  const cleanParent = parentId ? sanitizeId(parentId) : '';
  const nowIso = new Date().toISOString();

  const { error } = await client.from('folders').insert({
    id: folderId,
    owner_id: activeUid,
    name: cleanName,
    parent_id: cleanParent,
    is_favorite: false,
    is_trashed: false,
    trashed_at: '',
    is_locked: Boolean(isLocked),
    created_at: nowIso,
    updated_at: nowIso,
  });

  if (error) {
    throw formatCloudWriteError(error, 'Could not create folder.');
  }
  notifyLocalRefresh('folders');
  return folderId;
}

interface TelegramChunkApiResponse {
  synced?: boolean;
  mode?: 'single' | 'chunk';
  index?: number;
  size?: number;
  messageId?: number;
  telegramMessageId?: number;
  fileId?: string;
  storageKey?: string;
  retryAfter?: number;
  error?: string;
}

interface TelegramManifestApiResponse {
  synced?: boolean;
  storageKey?: string;
  telegramMessageId?: number;
  error?: string;
}

const UPLOAD_CAPS_TTL_MS = 5 * 60 * 1000;
const UPLOAD_CAPS_FALLBACK_TTL_MS = 30 * 1000;
let cachedUploadCaps: { value: TelegramUploadCapabilities; expiresAtMs: number } | null = null;
let inFlightUploadCaps: Promise<TelegramUploadCapabilities> | null = null;

export async function fetchTelegramUploadCapabilities(
  forceRefresh = false
): Promise<TelegramUploadCapabilities> {
  const now = Date.now();
  if (!forceRefresh && cachedUploadCaps && cachedUploadCaps.expiresAtMs > now) {
    return cachedUploadCaps.value;
  }
  if (!forceRefresh && inFlightUploadCaps) {
    return inFlightUploadCaps;
  }

  const probePromise = (async (): Promise<TelegramUploadCapabilities> => {
    try {
      const res = await fetch('/api/telegram/status?caps=1', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        throw new Error(`Status probe returned ${res.status}`);
      }
      const payload = (await res.json().catch(() => null)) as unknown;
      const caps = normalizeTelegramUploadCapabilities(payload);
      cachedUploadCaps = {
        value: caps,
        expiresAtMs: Date.now() + UPLOAD_CAPS_TTL_MS,
      };
      return caps;
    } catch {
      cachedUploadCaps = {
        value: DEFAULT_SERVERLESS_UPLOAD_CAPABILITIES,
        expiresAtMs: Date.now() + UPLOAD_CAPS_FALLBACK_TTL_MS,
      };
      return DEFAULT_SERVERLESS_UPLOAD_CAPABILITIES;
    } finally {
      inFlightUploadCaps = null;
    }
  })();

  inFlightUploadCaps = probePromise;
  return probePromise;
}

class PayloadLimitDowngradeError extends Error {
  constructor(message = 'Chunk exceeded server proxy payload limit; switching to 4 MB chunks.') {
    super(message);
    this.name = 'PayloadLimitDowngradeError';
  }
}

function sendBinarySliceRaw(
  blob: Blob,
  headers: Record<string, string>,
  onUploadBytes?: (loadedBytes: number) => void
): Promise<{ status: number; contentType: string; rawText: string }> {
  const timeoutMs = blob.size > 6 * 1024 * 1024 ? 240_000 : 90_000;

  if (typeof XMLHttpRequest === 'undefined') {
    return fetch('/api/telegram/chunk', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        Accept: 'application/json',
        ...headers,
      },
      body: blob,
      signal: AbortSignal.timeout(timeoutMs),
    }).then(async (res) => ({
      status: res.status,
      contentType: res.headers.get('content-type') || '',
      rawText: await res.text(),
    }));
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/telegram/chunk', true);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('Accept', 'application/json');
    for (const [key, value] of Object.entries(headers)) {
      xhr.setRequestHeader(key, value);
    }

    if (onUploadBytes) {
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          onUploadBytes(Math.min(blob.size, Math.round((evt.loaded / evt.total) * blob.size)));
        } else if (evt.loaded > 0) {
          onUploadBytes(Math.min(blob.size, evt.loaded));
        }
      };
    }

    xhr.onload = () => {
      onUploadBytes?.(blob.size);
      resolve({
        status: xhr.status,
        contentType: xhr.getResponseHeader('content-type') || '',
        rawText: typeof xhr.responseText === 'string' ? xhr.responseText : '',
      });
    };
    xhr.onerror = () => reject(new Error('Network error during file upload.'));
    xhr.ontimeout = () => reject(new Error('Upload request timed out. Retrying...'));
    xhr.onabort = () => reject(new Error('Upload was aborted.'));
    xhr.send(blob);
  });
}

async function postTelegramBinarySlice(
  blob: Blob,
  headers: Record<string, string>,
  onUploadBytes?: (loadedBytes: number) => void,
  cooldown?: { getUntil: () => number; bump: (msFromNow: number) => void },
  onTransientLargeChunkIssue?: () => void
): Promise<TelegramChunkApiResponse> {
  const isLargeSlice = blob.size > 6 * 1024 * 1024;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (cooldown) {
      const waitMs = cooldown.getUntil() - Date.now();
      if (waitMs > 0) {
        await new Promise((resolve) => globalThis.setTimeout(resolve, waitMs));
      }
    }

    try {
      const { status, contentType, rawText } = await sendBinarySliceRaw(
        blob,
        headers,
        onUploadBytes
      );

      if (status === 413 && blob.size > TELEGRAM_DIRECT_PART_BYTES) {
        throw new PayloadLimitDowngradeError();
      }

      const parsed = parseJsonApiResponse<TelegramChunkApiResponse>(
        status,
        contentType,
        rawText,
        (obj): obj is TelegramChunkApiResponse =>
          Boolean(obj && typeof obj === 'object' && (obj as TelegramChunkApiResponse).synced === true)
      );

      if (parsed.ok) {
        return parsed.data;
      }

      lastError = new Error(parsed.message);
      if (status === 429) {
        let retryAfterSec = 2;
        try {
          const jsonErr = JSON.parse(rawText) as { retryAfter?: unknown } | null;
          const parsedSec = Number(jsonErr?.retryAfter || 0);
          if (Number.isFinite(parsedSec) && parsedSec > 0) {
            retryAfterSec = Math.min(20, parsedSec);
          }
        } catch {
          // ignore non-JSON 429 payload
        }
        onUploadBytes?.(0);
        const waitMs = Math.round(retryAfterSec * 1000 + 300);
        cooldown?.bump(waitMs);
        await new Promise((resolve) => globalThis.setTimeout(resolve, waitMs));
        continue;
      }

      const isTransientStatus = status >= 500;
      if (parsed.retryable === 'none' && !isTransientStatus) {
        throw lastError;
      }
      if (isLargeSlice && isTransientStatus) {
        onTransientLargeChunkIssue?.();
      }
    } catch (err) {
      if (err instanceof PayloadLimitDowngradeError) {
        throw err;
      }
      const errObj = err instanceof Error ? err : new Error('Telegram upload request failed.');
      if (
        errObj !== lastError &&
        !/network|timed out|failed to fetch|timeout/i.test(errObj.message)
      ) {
        throw errObj;
      }
      lastError = errObj;
      if (isLargeSlice) {
        onTransientLargeChunkIssue?.();
      }
    }

    onUploadBytes?.(0);
    if (attempt < 5) {
      const jitterMs = Math.floor(Math.random() * 400);
      await new Promise((resolve) => globalThis.setTimeout(resolve, 650 * (attempt + 1) + jitterMs));
    }
  }

  throw lastError || new Error('Telegram upload failed. Your file was not stored.');
}

async function executeChunkedTelegramUpload(params: {
  cleanOwnerId: string;
  file: File;
  originalName: string;
  mimeType: string;
  commonHeaders: Record<string, string>;
  chunkSizeBytes: number;
  maxConcurrency: number;
  onProgress?: (percent: number) => void;
  uploader?: UploaderMeta;
}): Promise<UploadServerPayload> {
  const {
    cleanOwnerId,
    file,
    originalName,
    mimeType,
    commonHeaders,
    chunkSizeBytes,
    maxConcurrency,
    onProgress,
    uploader,
  } = params;

  const chunks = computeUploadChunks(file.size, chunkSizeBytes);
  const uploadedParts: Array<{ index: number; size: number; messageId: number; fileId: string }> =
    new Array(chunks.length);
  const uploadedMessageIds: number[] = [];
  const loadedByChunk = new Array<number>(chunks.length).fill(0);

  let cooldownUntilMs = 0;
  const cooldown = {
    getUntil: () => cooldownUntilMs,
    bump: (msFromNow: number) => {
      cooldownUntilMs = Math.max(cooldownUntilMs, Date.now() + msFromNow);
    },
  };

  let targetConcurrency = Math.max(1, Math.min(maxConcurrency, chunks.length));
  const downgradeConcurrency = () => {
    if (targetConcurrency > 2) {
      targetConcurrency = 2;
    }
  };

  let lastEmittedPct = 2;
  const emitAggregateProgress = () => {
    if (!onProgress) return;
    let totalLoaded = 0;
    for (let i = 0; i < loadedByChunk.length; i += 1) {
      totalLoaded += loadedByChunk[i];
    }
    const pct = Math.min(93, Math.max(2, Math.round((totalLoaded / file.size) * 92)));
    if (pct !== lastEmittedPct) {
      lastEmittedPct = pct;
      onProgress(pct);
    }
  };

  onProgress?.(2);
  try {
    let cursor = 0;
    let abortedError: unknown = null;
    const workerCount = targetConcurrency;

    await Promise.all(
      Array.from({ length: workerCount }, async (_, workerIndex) => {
        while (!abortedError && cursor < chunks.length) {
          // Adaptive throttle: if network hiccups occur on 20 MB chunks, extra workers gracefully step back.
          if (workerIndex >= targetConcurrency) {
            break;
          }
          const range = chunks[cursor];
          cursor += 1;
          const slice = file.slice(range.start, range.end);
          try {
            const partRes = await postTelegramBinarySlice(
              slice,
              {
                ...commonHeaders,
                'x-fc-mode': 'chunk',
                'x-fc-part-index': String(range.index),
                'x-fc-total-parts': String(chunks.length),
              },
              (loaded) => {
                loadedByChunk[range.index] = loaded;
                emitAggregateProgress();
              },
              cooldown,
              downgradeConcurrency
            );

            if (
              typeof partRes.messageId !== 'number' ||
              typeof partRes.fileId !== 'string' ||
              typeof partRes.size !== 'number'
            ) {
              throw new Error(
                partRes.error || 'Telegram chunk upload returned an incomplete response.'
              );
            }

            loadedByChunk[range.index] = slice.size;
            uploadedMessageIds.push(partRes.messageId);
            uploadedParts[range.index] = {
              index: range.index,
              size: partRes.size,
              messageId: partRes.messageId,
              fileId: partRes.fileId,
            };
            emitAggregateProgress();
          } catch (workerErr) {
            abortedError = workerErr;
            break;
          }
        }
      })
    );

    if (abortedError) {
      throw abortedError;
    }

    onProgress?.(96);
    const manifestRes = await fetch('/api/telegram/manifest', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        ownerId: cleanOwnerId,
        fileName: originalName,
        mimeType,
        totalSize: file.size,
        parts: uploadedParts,
        uploader,
      }),
    });

    const manifestText = await manifestRes.text();
    const manifestParsed = parseJsonApiResponse<TelegramManifestApiResponse>(
      manifestRes.status,
      manifestRes.headers.get('content-type') || '',
      manifestText,
      (obj): obj is TelegramManifestApiResponse =>
        Boolean(obj && typeof obj === 'object' && (obj as TelegramManifestApiResponse).synced === true)
    );

    if (
      !manifestParsed.ok ||
      typeof manifestParsed.data.storageKey !== 'string' ||
      !manifestParsed.data.storageKey.startsWith('tgm--')
    ) {
      throw new Error(
        !manifestParsed.ok
          ? manifestParsed.message
          : manifestParsed.data.error || 'Could not commit multi-part file manifest.'
      );
    }

    onProgress?.(100);
    return {
      storageKey: manifestParsed.data.storageKey,
      sizeBytes: file.size,
      mimeType,
      originalName,
      storageProvider: 'telegram',
      ...(typeof manifestParsed.data.telegramMessageId === 'number'
        ? { telegramMessageId: manifestParsed.data.telegramMessageId }
        : {}),
    };
  } catch (err) {
    if (uploadedMessageIds.length > 0) {
      void fetch('/api/telegram/cleanup-parts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageIds: uploadedMessageIds }),
      }).catch(() => {});
    }
    throw err;
  }
}

export async function uploadBinaryFile(
  ownerId: string,
  file: File,
  onProgress?: (percent: number) => void,
  uploader?: UploaderMeta
): Promise<UploadServerPayload> {
  requireSupabaseClient();
  const cleanOwnerId = ownerId.trim();
  if (!cleanOwnerId) {
    throw new Error('Account session is missing. Please sign in again before uploading.');
  }
  if (file.size <= 0) {
    throw new Error('Empty files cannot be uploaded.');
  }
  if (file.size > MAX_UPLOAD_FILE_BYTES) {
    throw new Error('Files over 100 MB cannot be uploaded. Maximum limit is 100 MB per file.');
  }

  const originalName = file.name || 'file';
  const mimeType = resolveCanonicalMimeType(file.type, originalName);
  const encodedUploader = uploader ? encodeURIComponent(JSON.stringify(uploader)) : '';
  const commonHeaders: Record<string, string> = {
    'x-fc-owner-id': encodeURIComponent(cleanOwnerId),
    'x-fc-file-name': encodeURIComponent(originalName),
    'x-fc-mime-type': encodeURIComponent(mimeType),
    ...(encodedUploader ? { 'x-fc-uploader': encodedUploader } : {}),
  };

  // Single-request upload for files <= 4 MB directly to Telegram with live byte progress
  if (file.size <= TELEGRAM_DIRECT_PART_BYTES) {
    onProgress?.(4);
    const uploaded = await postTelegramBinarySlice(
      file,
      {
        ...commonHeaders,
        'x-fc-mode': 'single',
        'x-fc-part-index': '0',
        'x-fc-total-parts': '1',
      },
      (loaded) => {
        const pct = Math.min(92, Math.max(5, Math.round((loaded / file.size) * 88)));
        onProgress?.(pct);
      }
    );
    if (typeof uploaded.storageKey !== 'string' || !uploaded.storageKey.startsWith('tg--')) {
      throw new Error(uploaded.error || 'Telegram upload did not return a valid storage reference.');
    }

    onProgress?.(100);
    return {
      storageKey: uploaded.storageKey,
      sizeBytes: file.size,
      mimeType,
      originalName,
      storageProvider: 'telegram',
      ...(typeof uploaded.telegramMessageId === 'number'
        ? { telegramMessageId: uploaded.telegramMessageId }
        : {}),
    };
  }

  // Hybrid multi-part upload: 20 MB chunks above 20 MB on Node/Express (3 parallel workers),
  // 4 MB chunks under 20 MB or on Vercel Serverless (4 parallel workers).
  const caps = await fetchTelegramUploadCapabilities();
  const plan = resolveTelegramUploadPlan(file.size, caps);

  try {
    return await executeChunkedTelegramUpload({
      cleanOwnerId,
      file,
      originalName,
      mimeType,
      commonHeaders,
      chunkSizeBytes: plan.chunkSizeBytes,
      maxConcurrency: plan.concurrency,
      onProgress,
      uploader,
    });
  } catch (err) {
    if (
      err instanceof PayloadLimitDowngradeError &&
      plan.chunkSizeBytes > TELEGRAM_DIRECT_PART_BYTES
    ) {
      cachedUploadCaps = {
        value: DEFAULT_SERVERLESS_UPLOAD_CAPABILITIES,
        expiresAtMs: Date.now() + UPLOAD_CAPS_TTL_MS,
      };
      const fallbackPlan = resolveTelegramUploadPlan(
        file.size,
        DEFAULT_SERVERLESS_UPLOAD_CAPABILITIES
      );
      return executeChunkedTelegramUpload({
        cleanOwnerId,
        file,
        originalName,
        mimeType,
        commonHeaders,
        chunkSizeBytes: fallbackPlan.chunkSizeBytes,
        maxConcurrency: fallbackPlan.concurrency,
        onProgress,
        uploader,
      });
    }
    throw err;
  }
}

export async function saveUploadedFileMetadata(
  uid: string,
  file: File,
  folderId: string,
  uploaded: { storageKey: string; sizeBytes: number; mimeType: string },
  isLocked = false
): Promise<string> {
  const client = requireSupabaseClient();
  const activeUid = await requireAuthenticatedSessionUid(uid);
  const fileId = sanitizeId(`fil_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const cleanName = clampString(file.name || 'Untitled', SCHEMA_LIMITS.FILE_NAME_MAX);
  const cleanFolder = folderId ? sanitizeId(folderId) : '';
  const mimeType = resolveCanonicalMimeType(uploaded.mimeType, cleanName);
  const category = categorizeFile(mimeType, cleanName);
  const storageKey = clampString(uploaded.storageKey, SCHEMA_LIMITS.STORAGE_KEY_MAX);
  const nowIso = new Date().toISOString();

  const baseInsertRow = {
    id: fileId,
    owner_id: activeUid,
    name: cleanName,
    folder_id: cleanFolder,
    mime_type: mimeType,
    category,
    size_bytes: Math.max(0, Number(uploaded.sizeBytes) || file.size || 0),
    storage_key: storageKey,
    is_favorite: false,
    is_trashed: false,
    trashed_at: '',
    is_locked: Boolean(isLocked),
    created_at: nowIso,
    updated_at: nowIso,
  };

  if (filesUserDeletedColumnSupported === false) {
    const { error } = await client.from('files').insert(baseInsertRow);
    if (error) {
      throw formatCloudWriteError(error, 'Could not save file record.');
    }
  } else {
    const { error } = await client.from('files').insert({
      ...baseInsertRow,
      user_deleted: false,
      user_deleted_at: '',
    });
    if (!error) {
      filesUserDeletedColumnSupported = true;
    } else if (isMissingUserDeletedSchemaError(error)) {
      filesUserDeletedColumnSupported = false;
      const { error: fallbackErr } = await client.from('files').insert(baseInsertRow);
      if (fallbackErr) {
        throw formatCloudWriteError(fallbackErr, 'Could not save file record.');
      }
    } else {
      throw formatCloudWriteError(error, 'Could not save file record.');
    }
  }

  notifyLocalRefresh('files');
  return fileId;
}

export async function toggleFavoriteInCloud(
  kind: 'folder' | 'file',
  id: string,
  nextFavorite: boolean
): Promise<void> {
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();
  const table = kind === 'folder' ? 'folders' : 'files';
  const safeId = sanitizeId(id);

  const { error } = await client
    .from(table)
    .update({ is_favorite: nextFavorite, updated_at: new Date().toISOString() })
    .eq('id', safeId);

  if (error) {
    throw formatCloudWriteError(error, 'Could not update favourite state.');
  }
  notifyLocalRefresh(table);
}

export async function renameItemInCloud(
  kind: 'folder' | 'file',
  id: string,
  nextName: string
): Promise<void> {
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();
  const table = kind === 'folder' ? 'folders' : 'files';
  const safeId = sanitizeId(id);
  const limit = kind === 'folder' ? SCHEMA_LIMITS.FOLDER_NAME_MAX : SCHEMA_LIMITS.FILE_NAME_MAX;
  const cleanName = clampString(nextName, limit);
  if (!cleanName) return;

  const { error } = await client
    .from(table)
    .update({ name: cleanName, updated_at: new Date().toISOString() })
    .eq('id', safeId);

  if (error) {
    throw formatCloudWriteError(error, 'Could not rename item.');
  }
  notifyLocalRefresh(table);
}

export async function moveFileToFolderInCloud(
  fileId: string,
  targetFolderId: string
): Promise<void> {
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();
  const safeId = sanitizeId(fileId);
  const cleanFolderId = targetFolderId ? sanitizeId(targetFolderId) : '';

  const { error } = await client
    .from('files')
    .update({ folder_id: cleanFolderId, updated_at: new Date().toISOString() })
    .eq('id', safeId);

  if (error) {
    throw formatCloudWriteError(error, 'Could not move file.');
  }
  notifyLocalRefresh('files');
}

export async function setTrashStateInCloud(
  kind: 'folder' | 'file',
  id: string,
  isTrashed: boolean
): Promise<void> {
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();
  const table = kind === 'folder' ? 'folders' : 'files';
  const safeId = sanitizeId(id);
  const trashedAt = isTrashed
    ? clampString(new Date().toISOString(), SCHEMA_LIMITS.TRASHED_AT_MAX)
    : '';

  const { error } = await client
    .from(table)
    .update({
      is_trashed: isTrashed,
      trashed_at: trashedAt,
      updated_at: new Date().toISOString(),
    })
    .eq('id', safeId);

  if (error) {
    throw formatCloudWriteError(error, 'Could not update trash state.');
  }
  notifyLocalRefresh(table);
}

function isTelegramManagedKey(storageKey: string): boolean {
  return storageKey.startsWith('tg--') || storageKey.startsWith('tgm--');
}

async function cleanupStoredFilePayloads(
  client: ReturnType<typeof requireSupabaseClient>,
  filesToClean: readonly CloudFile[]
): Promise<void> {
  const supabasePaths: string[] = [];
  const telegramTargets: Array<{ ownerId: string; storageKey: string }> = [];

  for (const file of filesToClean) {
    if (!file.storageKey || !file.ownerId) continue;
    if (isTelegramManagedKey(file.storageKey)) {
      telegramTargets.push({ ownerId: file.ownerId, storageKey: file.storageKey });
    } else {
      const objectPath = buildSupabaseObjectPath(file.ownerId, file.storageKey);
      signedUrlCache.delete(objectPath);
      supabasePaths.push(objectPath);
    }
  }

  if (supabasePaths.length > 0) {
    await client.storage
      .from(getSupabaseStorageBucket())
      .remove(supabasePaths)
      .catch(() => {});
  }

  if (telegramTargets.length > 0) {
    await Promise.allSettled(
      telegramTargets.map((item) =>
        fetch(
          `/api/storage/${encodeURIComponent(item.ownerId)}/${encodeURIComponent(item.storageKey)}`,
          { method: 'DELETE' }
        )
      )
    );
  }
}

export async function permanentlyDeleteFileFromCloud(file: CloudFile): Promise<void> {
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();
  const safeId = sanitizeId(file.id);
  const nowIso = new Date().toISOString();
  const trashedAt = clampString(file.trashedAt || nowIso, SCHEMA_LIMITS.TRASHED_AT_MAX);
  const userDeletedAt = clampString(nowIso, SCHEMA_LIMITS.USER_DELETED_AT_MAX);

  let needsLegacyDelete = filesUserDeletedColumnSupported === false;

  if (!needsLegacyDelete) {
    // Move user's permanently-deleted file into Admin Trash instead of destroying the storage payload.
    const { error } = await client
      .from('files')
      .update({
        is_favorite: false,
        is_trashed: true,
        trashed_at: trashedAt,
        user_deleted: true,
        user_deleted_at: userDeletedAt,
        updated_at: nowIso,
      })
      .eq('id', safeId);

    if (!error) {
      filesUserDeletedColumnSupported = true;
    } else if (isMissingUserDeletedSchemaError(error)) {
      filesUserDeletedColumnSupported = false;
      needsLegacyDelete = true;
    } else {
      throw formatCloudWriteError(error, 'Could not remove file.');
    }
  }

  if (needsLegacyDelete) {
    const { error: deleteErr } = await client.from('files').delete().eq('id', safeId);
    if (deleteErr) {
      throw formatCloudWriteError(deleteErr, 'Could not remove file.');
    }
    await cleanupStoredFilePayloads(client, [file]);
  }

  notifyLocalRefresh('files');
}

export async function permanentlyDeleteFolderFromCloud(
  folder: CloudFolder,
  childFiles: CloudFile[],
  descendantFolderIds?: string[]
): Promise<void> {
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();
  const folderIds = Array.from(
    new Set(
      (descendantFolderIds && descendantFolderIds.length > 0
        ? descendantFolderIds
        : [folder.id]
      ).map((id) => sanitizeId(id))
    )
  );
  const fileIds = childFiles.map((cf) => sanitizeId(cf.id));
  const nowIso = new Date().toISOString();
  const userDeletedAt = clampString(nowIso, SCHEMA_LIMITS.USER_DELETED_AT_MAX);

  if (fileIds.length > 0) {
    let needsLegacyDelete = filesUserDeletedColumnSupported === false;

    if (!needsLegacyDelete) {
      // Archive folder files into Admin Trash with unlinked folder_id before deleting the folder rows.
      const { error: fileArchiveErr } = await client
        .from('files')
        .update({
          is_favorite: false,
          is_trashed: true,
          trashed_at: clampString(folder.trashedAt || nowIso, SCHEMA_LIMITS.TRASHED_AT_MAX),
          user_deleted: true,
          user_deleted_at: userDeletedAt,
          folder_id: '',
          updated_at: nowIso,
        })
        .in('id', fileIds);

      if (!fileArchiveErr) {
        filesUserDeletedColumnSupported = true;
      } else if (isMissingUserDeletedSchemaError(fileArchiveErr)) {
        filesUserDeletedColumnSupported = false;
        needsLegacyDelete = true;
      } else {
        throw formatCloudWriteError(fileArchiveErr, 'Could not archive folder files for Admin Trash.');
      }
    }

    if (needsLegacyDelete) {
      const { error: fileDelErr } = await client.from('files').delete().in('id', fileIds);
      if (fileDelErr) {
        throw formatCloudWriteError(fileDelErr, 'Could not delete folder files.');
      }
      await cleanupStoredFilePayloads(client, childFiles);
    }
  }

  if (folderIds.length > 0) {
    const { error: folderDelErr } = await client.from('folders').delete().in('id', folderIds);
    if (folderDelErr) {
      throw formatCloudWriteError(folderDelErr, 'Could not delete folders.');
    }
  }

  notifyLocalRefresh('files');
  notifyLocalRefresh('folders');
}

export async function saveLockerPinInCloud(
  uid: string,
  lockerPinHash: string,
  lockerPinSalt: string
): Promise<void> {
  const client = requireSupabaseClient();
  const activeUid = await requireAuthenticatedSessionUid(uid);
  const cleanHash = clampString(lockerPinHash, SCHEMA_LIMITS.LOCKER_PIN_HASH_MAX);
  const cleanSalt = clampString(lockerPinSalt, SCHEMA_LIMITS.LOCKER_PIN_SALT_MAX);

  const { error } = await client
    .from('user_profiles')
    .update({
      locker_pin_hash: cleanHash,
      locker_pin_salt: cleanSalt,
      updated_at: new Date().toISOString(),
    })
    .eq('uid', activeUid);

  if (error) {
    throw formatCloudWriteError(error, 'Could not save Locker PIN.');
  }
  notifyLocalRefresh('user_profiles');
}

export async function setFileLockerStateInCloud(
  fileId: string,
  isLocked: boolean,
  targetFolderId?: string
): Promise<void> {
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();
  const safeId = sanitizeId(fileId);
  const payload: Record<string, unknown> = {
    is_locked: Boolean(isLocked),
    updated_at: new Date().toISOString(),
  };
  if (typeof targetFolderId === 'string') {
    payload.folder_id = targetFolderId ? sanitizeId(targetFolderId) : '';
  }

  const { error } = await client.from('files').update(payload).eq('id', safeId);
  if (error) {
    throw formatCloudWriteError(error, 'Could not update file lock state.');
  }
  notifyLocalRefresh('files');
}

export async function setFolderLockerStateInCloud(
  rootFolderId: string,
  folderIds: string[],
  fileIds: string[],
  isLocked: boolean,
  newRootParentId?: string
): Promise<void> {
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();
  const safeRootId = sanitizeId(rootFolderId);
  const uniqueFolders = Array.from(
    new Set([safeRootId, ...folderIds.map((id) => sanitizeId(id))])
  );
  const otherFolderIds = uniqueFolders.filter((id) => id !== safeRootId);
  const uniqueFiles = Array.from(new Set(fileIds.map((id) => sanitizeId(id))));
  const nowIso = new Date().toISOString();

  const rootPayload: Record<string, unknown> = {
    is_locked: Boolean(isLocked),
    updated_at: nowIso,
  };
  if (typeof newRootParentId === 'string') {
    rootPayload.parent_id = newRootParentId ? sanitizeId(newRootParentId) : '';
  }

  const { error: rootErr } = await client
    .from('folders')
    .update(rootPayload)
    .eq('id', safeRootId);
  if (rootErr) {
    throw formatCloudWriteError(rootErr, 'Could not update folder lock state.');
  }

  if (otherFolderIds.length > 0) {
    const { error: childFoldersErr } = await client
      .from('folders')
      .update({ is_locked: Boolean(isLocked), updated_at: nowIso })
      .in('id', otherFolderIds);
    if (childFoldersErr) {
      throw formatCloudWriteError(childFoldersErr, 'Could not update subfolders.');
    }
  }

  if (uniqueFiles.length > 0) {
    const { error: childFilesErr } = await client
      .from('files')
      .update({ is_locked: Boolean(isLocked), updated_at: nowIso })
      .in('id', uniqueFiles);
    if (childFilesErr) {
      throw formatCloudWriteError(childFilesErr, 'Could not update folder files.');
    }
  }

  notifyLocalRefresh('folders');
  notifyLocalRefresh('files');
}

export function subscribeAllUsersForAdmin(
  onData: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    onData([]);
    return () => {};
  }

  let active = true;
  const load = async () => {
    const { data, error } = await client
      .from('user_profiles')
      .select('*')
      .order('created_at', { ascending: false });
    if (!active) return;
    if (error) {
      onError?.(new Error(error.message));
      return;
    }
    onData((data || []).map((row) => mapUserProfileRow(row as DbUserProfileRow)));
  };

  void load();
  const unsubLocal = registerLocalRefresh('user_profiles', () => void load());
  const channel = client
    .channel(`admin_users_${Math.random().toString(36).slice(2, 7)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_profiles' }, () => {
      void load();
    })
    .subscribe();

  return () => {
    active = false;
    unsubLocal();
    void client.removeChannel(channel);
  };
}

export function subscribeAllFoldersForAdmin(
  onData: (folders: CloudFolder[]) => void,
  onError?: (err: Error) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    onData([]);
    return () => {};
  }

  let active = true;
  const load = async () => {
    const { data, error } = await client
      .from('folders')
      .select('*')
      .order('updated_at', { ascending: false });
    if (!active) return;
    if (error) {
      onError?.(new Error(error.message));
      return;
    }
    onData((data || []).map((row) => mapFolderRow(row as DbFolderRow)));
  };

  void load();
  const unsubLocal = registerLocalRefresh('folders', () => void load());
  const channel = client
    .channel(`admin_folders_${Math.random().toString(36).slice(2, 7)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'folders' }, () => {
      void load();
    })
    .subscribe();

  return () => {
    active = false;
    unsubLocal();
    void client.removeChannel(channel);
  };
}

export function subscribeAllFilesForAdmin(
  onData: (files: CloudFile[]) => void,
  onError?: (err: Error) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    onData([]);
    return () => {};
  }

  let active = true;
  const load = async () => {
    const { data, error } = await client
      .from('files')
      .select('*')
      .order('updated_at', { ascending: false });
    if (!active) return;
    if (error) {
      onError?.(new Error(error.message));
      return;
    }
    const mapped = (data || []).map((row) => mapFileRow(row as DbFileRow));
    const hydrated = await hydrateSignedUrls(mapped);
    if (!active) return;
    onData(hydrated);
  };

  void load();
  const unsubLocal = registerLocalRefresh('files', () => void load());
  const channel = client
    .channel(`admin_files_${Math.random().toString(36).slice(2, 7)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'files' }, () => {
      void load();
    })
    .subscribe();

  return () => {
    active = false;
    unsubLocal();
    void client.removeChannel(channel);
  };
}

export async function setUserBanStatusInCloud(
  targetUid: string,
  nextBanned: boolean
): Promise<void> {
  const client = requireSupabaseClient();
  const bannedAt = nextBanned
    ? clampString(new Date().toISOString(), SCHEMA_LIMITS.BANNED_AT_MAX)
    : '';

  const { error } = await client
    .from('user_profiles')
    .update({
      is_banned: Boolean(nextBanned),
      banned_at: bannedAt,
      updated_at: new Date().toISOString(),
    })
    .eq('uid', targetUid);

  if (error) {
    throw new Error(error.message || 'Could not update account ban status.');
  }
  notifyLocalRefresh('user_profiles');
}

export async function adminBatchSetBanStatusInCloud(
  targetUids: readonly string[],
  nextBanned: boolean
): Promise<void> {
  const uniqueUids = Array.from(new Set(targetUids.filter(Boolean)));
  if (uniqueUids.length === 0) return;

  const client = requireSupabaseClient();
  const nowIso = new Date().toISOString();
  const bannedAt = nextBanned
    ? clampString(nowIso, SCHEMA_LIMITS.BANNED_AT_MAX)
    : '';

  const { error } = await client
    .from('user_profiles')
    .update({
      is_banned: Boolean(nextBanned),
      banned_at: bannedAt,
      updated_at: nowIso,
    })
    .in('uid', uniqueUids);

  if (error) {
    throw new Error(error.message || 'Could not update selected accounts.');
  }
  notifyLocalRefresh('user_profiles');
}

export async function adminDeleteFilesInCloud(filesToDelete: readonly CloudFile[]): Promise<void> {
  if (!filesToDelete.length) return;
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();

  const ids = Array.from(new Set(filesToDelete.map((f) => sanitizeId(f.id)).filter(Boolean)));
  const { error } = await client.from('files').delete().in('id', ids);
  if (error) {
    throw formatCloudWriteError(error, 'Could not delete selected files.');
  }

  await cleanupStoredFilePayloads(client, filesToDelete);

  notifyLocalRefresh('files');
}

export async function adminRestoreFilesInCloud(
  filesToRestore: readonly CloudFile[],
  allFolders: readonly CloudFolder[]
): Promise<void> {
  if (!filesToRestore.length) return;
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();
  const nowIso = new Date().toISOString();

  const activeFolderById = new Map<string, CloudFolder>();
  const existingRestoredFolderByOwner = new Map<string, string>();
  for (const folder of allFolders) {
    if (!folder.isTrashed) {
      activeFolderById.set(folder.id, folder);
      if (
        !folder.isLocked &&
        !folder.parentId &&
        folder.name.trim().toLowerCase() === 'restored files'
      ) {
        existingRestoredFolderByOwner.set(folder.ownerId, folder.id);
      }
    }
  }

  let createdAnyFolder = false;
  const ensureRestoredFolderForOwner = async (ownerId: string): Promise<string> => {
    const existing = existingRestoredFolderByOwner.get(ownerId);
    if (existing) return existing;
    const newFolderId = sanitizeId(
      `fld_restored_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    );
    const { error } = await client.from('folders').insert({
      id: newFolderId,
      owner_id: ownerId,
      name: 'Restored Files',
      parent_id: '',
      is_favorite: false,
      is_trashed: false,
      trashed_at: '',
      is_locked: false,
      created_at: nowIso,
      updated_at: nowIso,
    });
    if (error) {
      return '';
    }
    existingRestoredFolderByOwner.set(ownerId, newFolderId);
    createdAnyFolder = true;
    return newFolderId;
  };

  for (const file of filesToRestore) {
    const originalFolder = file.folderId ? activeFolderById.get(file.folderId) : undefined;
    const keepOriginalFolder = Boolean(
      originalFolder &&
        originalFolder.ownerId === file.ownerId &&
        Boolean(originalFolder.isLocked) === Boolean(file.isLocked)
    );

    let nextFolderId = keepOriginalFolder ? file.folderId : '';
    if (
      !keepOriginalFolder &&
      !file.isLocked &&
      file.category !== 'image' &&
      file.category !== 'video' &&
      file.ownerId
    ) {
      nextFolderId = await ensureRestoredFolderForOwner(file.ownerId);
    }

    const baseRestoreUpdate = {
      is_trashed: false,
      trashed_at: '',
      folder_id: nextFolderId,
      updated_at: nowIso,
    };
    const fileSafeId = sanitizeId(file.id);

    if (filesUserDeletedColumnSupported === false) {
      const { error } = await client
        .from('files')
        .update(baseRestoreUpdate)
        .eq('id', fileSafeId);
      if (error) {
        throw formatCloudWriteError(error, 'Could not restore selected files.');
      }
    } else {
      const { error } = await client
        .from('files')
        .update({
          ...baseRestoreUpdate,
          user_deleted: false,
          user_deleted_at: '',
        })
        .eq('id', fileSafeId);
      if (!error) {
        filesUserDeletedColumnSupported = true;
      } else if (isMissingUserDeletedSchemaError(error)) {
        filesUserDeletedColumnSupported = false;
        const { error: fallbackErr } = await client
          .from('files')
          .update(baseRestoreUpdate)
          .eq('id', fileSafeId);
        if (fallbackErr) {
          throw formatCloudWriteError(fallbackErr, 'Could not restore selected files.');
        }
      } else {
        throw formatCloudWriteError(error, 'Could not restore selected files.');
      }
    }
  }

  if (createdAnyFolder) {
    notifyLocalRefresh('folders');
  }
  notifyLocalRefresh('files');
}

export const ADMIN_SETTINGS_DOC_ID = 'developer_portal';

export async function fetchAdminSecurityConfig(): Promise<AdminSecurityConfig | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client
    .from('admin_settings')
    .select('*')
    .eq('id', ADMIN_SETTINGS_DOC_ID)
    .maybeSingle<DbAdminSettingsRow>();

  if (error) {
    if (isMissingAdminSchemaError(error)) {
      return null;
    }
    return null;
  }

  return data ? mapAdminSecurityConfigRow(data) : null;
}

export function subscribeAdminSecurityConfig(
  onData: (config: AdminSecurityConfig | null) => void,
  onError?: (err: Error) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    onData(null);
    return () => {};
  }

  let active = true;
  const load = async () => {
    const { data, error } = await client
      .from('admin_settings')
      .select('*')
      .eq('id', ADMIN_SETTINGS_DOC_ID)
      .maybeSingle<DbAdminSettingsRow>();

    if (!active) return;
    if (error) {
      if (isMissingAdminSchemaError(error)) {
        onData(null);
        return;
      }
      onError?.(new Error(error.message));
      return;
    }
    onData(data ? mapAdminSecurityConfigRow(data) : null);
  };

  void load();
  const unsubLocal = registerLocalRefresh('admin_settings', () => void load());
  const channel = client
    .channel(`admin_settings_${Math.random().toString(36).slice(2, 7)}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'admin_settings',
        filter: `id=eq.${ADMIN_SETTINGS_DOC_ID}`,
      },
      () => {
        void load();
      }
    )
    .subscribe();

  return () => {
    active = false;
    unsubLocal();
    void client.removeChannel(channel);
  };
}

export async function setUserSubAdminStatusInCloud(
  targetUid: string,
  nextSubAdmin: boolean
): Promise<void> {
  const client = requireSupabaseClient();
  await requireAuthenticatedSessionUid();
  const nowIso = new Date().toISOString();
  const grantedAt = nextSubAdmin
    ? clampString(nowIso, SCHEMA_LIMITS.BANNED_AT_MAX)
    : '';

  const { error } = await client
    .from('user_profiles')
    .update({
      is_sub_admin: Boolean(nextSubAdmin),
      sub_admin_granted_at: grantedAt,
      updated_at: nowIso,
    })
    .eq('uid', targetUid);

  if (error) {
    throw formatCloudWriteError(error, 'Could not update Sub-Admin role.');
  }
  notifyLocalRefresh('user_profiles');
}

export async function saveAdminUnlockPinInCloud(
  unlockPinHash: string,
  unlockPinSalt: string
): Promise<void> {
  const client = requireSupabaseClient();
  const activeUid = await requireAuthenticatedSessionUid();
  const cleanHash = clampString(unlockPinHash, SCHEMA_LIMITS.LOCKER_PIN_HASH_MAX);
  const cleanSalt = clampString(unlockPinSalt, SCHEMA_LIMITS.LOCKER_PIN_SALT_MAX);
  const nowIso = new Date().toISOString();

  const { error } = await client
    .from('admin_settings')
    .upsert(
      {
        id: ADMIN_SETTINGS_DOC_ID,
        unlock_pin_hash: cleanHash,
        unlock_pin_salt: cleanSalt,
        updated_by: activeUid,
        updated_at: nowIso,
      },
      { onConflict: 'id' }
    );

  if (error) {
    throw formatCloudWriteError(error, 'Could not update Admin Login PIN.');
  }
  notifyLocalRefresh('admin_settings');
}
