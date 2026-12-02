import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  buildOAuthRedirectUrl,
  classifySupabaseTableProbe,
  isExplicitInvalidSessionError,
  resolveCanonicalOAuthRedirect,
  resolveSupabaseClientConfig,
  type SupabaseClientConfigShape,
  type SupabaseClientEnvOverrides,
  type SupabaseTableProbeStatus,
} from '../utils/cloudLogic';

declare const __FLASHCLOUD_SUPABASE_PUBLIC_CONFIG__:
  | {
      url?: string;
      anonKey?: string;
      storageBucket?: string;
      publicSiteUrl?: string;
      vercelEnv?: string;
    }
  | undefined;

const envOverrides: SupabaseClientEnvOverrides =
  (import.meta as { env?: SupabaseClientEnvOverrides }).env ?? {};

const buildDefinedConfig =
  typeof __FLASHCLOUD_SUPABASE_PUBLIC_CONFIG__ !== 'undefined'
    ? __FLASHCLOUD_SUPABASE_PUBLIC_CONFIG__
    : {};

let activeConfig: SupabaseClientConfigShape = resolveSupabaseClientConfig({
  ...buildDefinedConfig,
  ...envOverrides,
});

function createPkceSupabaseClient(cfg: SupabaseClientConfigShape): SupabaseClient | null {
  if (!cfg.configured) return null;
  return createClient(cfg.url, cfg.anonKey, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: true,
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}

let supabaseInstance: SupabaseClient | null = createPkceSupabaseClient(activeConfig);
let pendingHydrationPromise: Promise<SupabaseClientConfigShape> | null = null;

export let isSupabaseConfigured = activeConfig.configured;
export let ACTIVE_SUPABASE_URL = activeConfig.url;
export let SUPABASE_STORAGE_BUCKET = activeConfig.storageBucket;
export let supabase: SupabaseClient | null = supabaseInstance;

function applyResolvedConfig(nextConfig: SupabaseClientConfigShape): SupabaseClientConfigShape {
  activeConfig = nextConfig;
  isSupabaseConfigured = nextConfig.configured;
  ACTIVE_SUPABASE_URL = nextConfig.url;
  SUPABASE_STORAGE_BUCKET = nextConfig.storageBucket;
  if (nextConfig.configured && !supabaseInstance) {
    supabaseInstance = createPkceSupabaseClient(nextConfig);
    supabase = supabaseInstance;
  }
  return activeConfig;
}

export function getSupabaseConfigStatus(): SupabaseClientConfigShape {
  return activeConfig;
}

export function getSupabaseClient(): SupabaseClient | null {
  return supabaseInstance;
}

export function getSupabaseStorageBucket(): string {
  return activeConfig.storageBucket || 'flashcloud-files';
}

export function isSupabaseReady(): boolean {
  return activeConfig.configured && Boolean(supabaseInstance);
}

export async function ensureSupabaseConfigured(): Promise<SupabaseClientConfigShape> {
  if (isSupabaseReady()) {
    return activeConfig;
  }
  if (typeof window === 'undefined') {
    return activeConfig;
  }
  if (pendingHydrationPromise) {
    return pendingHydrationPromise;
  }

  pendingHydrationPromise = (async () => {
    try {
      const response = await fetch('/api/public-config', {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        return activeConfig;
      }
      const payload = (await response.json()) as Partial<{
        url: string;
        anonKey: string;
        storageBucket: string;
        publicSiteUrl: string;
        vercelEnv: string;
      }>;
      const merged = resolveSupabaseClientConfig({
        ...buildDefinedConfig,
        ...envOverrides,
        url: payload.url || activeConfig.url,
        anonKey: payload.anonKey || activeConfig.anonKey,
        storageBucket: payload.storageBucket || activeConfig.storageBucket,
        publicSiteUrl: payload.publicSiteUrl || activeConfig.publicSiteUrl,
        vercelEnv: payload.vercelEnv || activeConfig.vercelEnv,
      });
      return applyResolvedConfig(merged);
    } catch {
      return activeConfig;
    } finally {
      pendingHydrationPromise = null;
    }
  })();

  return pendingHydrationPromise;
}

export function requireSupabaseClient(): SupabaseClient {
  if (!supabaseInstance) {
    throw new Error(
      'Supabase keys missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel and redeploy.'
    );
  }
  return supabaseInstance;
}

export async function getCurrentSupabaseUser(): Promise<User | null> {
  if (!supabaseInstance) return null;
  const { data } = await supabaseInstance.auth.getUser();
  return data.user ?? null;
}

export async function resolveLiveSupabaseSession(client: SupabaseClient): Promise<{
  session: Session | null;
  invalidRefreshToken: boolean;
}> {
  try {
    const { data, error } = await client.auth.getSession();
    if (error && isExplicitInvalidSessionError(error)) {
      return { session: null, invalidRefreshToken: true };
    }
    const existing = data.session ?? null;
    if (existing) {
      const expiresAtMs = (existing.expires_at ?? 0) * 1000;
      const needsRefresh = expiresAtMs > 0 && expiresAtMs <= Date.now() + 60_000;
      if (!needsRefresh) {
        return { session: existing, invalidRefreshToken: false };
      }
      const { data: refreshed, error: refreshErr } = await client.auth.refreshSession();
      if (refreshed.session) {
        return { session: refreshed.session, invalidRefreshToken: false };
      }
      if (refreshErr && isExplicitInvalidSessionError(refreshErr)) {
        return { session: null, invalidRefreshToken: true };
      }
      return { session: existing, invalidRefreshToken: false };
    }

    const { data: refreshed, error: refreshErr } = await client.auth.refreshSession();
    if (refreshed.session) {
      return { session: refreshed.session, invalidRefreshToken: false };
    }
    if (refreshErr && isExplicitInvalidSessionError(refreshErr)) {
      return { session: null, invalidRefreshToken: true };
    }
    return { session: null, invalidRefreshToken: false };
  } catch (err) {
    return {
      session: null,
      invalidRefreshToken: isExplicitInvalidSessionError(err),
    };
  }
}

export function isEmbeddedPreviewFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function startGoogleOAuthLogin(options?: {
  requestGmailSendScope?: boolean;
}): Promise<{ externalOAuthUrl?: string }> {
  if (!supabaseInstance) {
    await ensureSupabaseConfigured();
  }
  const client = requireSupabaseClient();
  const redirectTo =
    typeof window !== 'undefined'
      ? resolveCanonicalOAuthRedirect(window.location.origin, {
          publicSiteUrl: activeConfig.publicSiteUrl,
          vercelEnv: activeConfig.vercelEnv,
        }).redirectTo || buildOAuthRedirectUrl(window.location.origin)
      : undefined;
  const embedded = isEmbeddedPreviewFrame();
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: embedded,
      queryParams: {
        prompt: 'select_account',
        ...(options?.requestGmailSendScope ? { access_type: 'offline' } : {}),
      },
      ...(options?.requestGmailSendScope
        ? { scopes: 'https://www.googleapis.com/auth/gmail.send' }
        : {}),
    },
  });

  if (error) {
    throw error;
  }
  if (embedded && data?.url) {
    return { externalOAuthUrl: data.url };
  }
  return {};
}

// In-memory only OAuth access token cache (never persisted to localStorage/sessionStorage).
let cachedGmailAccessToken: string | null = null;

export function setCachedGmailAccessToken(token: string | null): void {
  cachedGmailAccessToken = token;
}

export function getCachedGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export async function acquireGmailSendAccessToken(): Promise<string> {
  if (cachedGmailAccessToken) {
    return cachedGmailAccessToken;
  }

  const client = requireSupabaseClient();
  const { data } = await client.auth.getSession();
  if (data.session?.provider_token) {
    cachedGmailAccessToken = data.session.provider_token;
    return data.session.provider_token;
  }

  throw new Error(
    'Direct Gmail send permission was not granted in this session. Sign out and sign back in with Gmail send permission, or send to mail.flashcloud@gmail.com manually.'
  );
}

export interface SupabaseTableCheckResult {
  table: 'user_profiles' | 'username_claims' | 'folders' | 'files';
  status: SupabaseTableProbeStatus;
}

export interface LiveSupabaseHealthReport {
  config: SupabaseClientConfigShape;
  tables: SupabaseTableCheckResult[];
  allTablesReady: boolean;
  userDeletedColumnStatus: SupabaseTableProbeStatus;
  subAdminColumnStatus: SupabaseTableProbeStatus;
  adminSettingsTableStatus: SupabaseTableProbeStatus;
  schemaUpToDate: boolean;
  checkedAtMs: number;
}

const REQUIRED_TABLES: Array<{
  table: SupabaseTableCheckResult['table'];
  col: string;
}> = [
  { table: 'user_profiles', col: 'uid' },
  { table: 'username_claims', col: 'username_key' },
  { table: 'folders', col: 'id' },
  { table: 'files', col: 'id' },
];

async function probeSupabaseSelect(
  config: SupabaseClientConfigShape,
  table: string,
  col: string
): Promise<SupabaseTableProbeStatus> {
  try {
    const res = await fetch(`${config.url}/rest/v1/${table}?select=${col}&limit=1`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${config.anonKey}`,
        Accept: 'application/json',
      },
    });
    const text = await res.text().catch(() => '');
    return classifySupabaseTableProbe(res.status, text);
  } catch {
    return 'error';
  }
}

export async function runLiveSupabaseHealthCheck(): Promise<LiveSupabaseHealthReport> {
  const config = await ensureSupabaseConfigured();
  if (!config.configured) {
    return {
      config,
      tables: REQUIRED_TABLES.map((item) => ({ table: item.table, status: 'error' })),
      allTablesReady: false,
      userDeletedColumnStatus: 'error',
      subAdminColumnStatus: 'error',
      adminSettingsTableStatus: 'error',
      schemaUpToDate: false,
      checkedAtMs: Date.now(),
    };
  }

  const [
    tables,
    userDeletedColumnStatus,
    subAdminColumnStatus,
    adminSettingsTableStatus,
  ] = await Promise.all([
    Promise.all(
      REQUIRED_TABLES.map(async ({ table, col }): Promise<SupabaseTableCheckResult> => ({
        table,
        status: await probeSupabaseSelect(config, table, col),
      }))
    ),
    probeSupabaseSelect(config, 'files', 'user_deleted'),
    probeSupabaseSelect(config, 'user_profiles', 'is_sub_admin'),
    probeSupabaseSelect(config, 'admin_settings', 'id'),
  ]);

  const allTablesReady = tables.every((t) => t.status === 'ready');
  return {
    config,
    tables,
    allTablesReady,
    userDeletedColumnStatus,
    subAdminColumnStatus,
    adminSettingsTableStatus,
    schemaUpToDate:
      allTablesReady &&
      userDeletedColumnStatus === 'ready' &&
      subAdminColumnStatus === 'ready' &&
      adminSettingsTableStatus === 'ready',
    checkedAtMs: Date.now(),
  };
}

