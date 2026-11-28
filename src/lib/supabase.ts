import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  resolveSupabaseClientConfig,
  type SupabaseClientEnvOverrides,
} from '../utils/cloudLogic';

const envOverrides: SupabaseClientEnvOverrides =
  (import.meta as { env?: SupabaseClientEnvOverrides }).env ?? {};

const supabaseConfig = resolveSupabaseClientConfig(envOverrides);

export const isSupabaseConfigured = supabaseConfig.configured;
export const ACTIVE_SUPABASE_URL = supabaseConfig.url;
export const SUPABASE_STORAGE_BUCKET = supabaseConfig.storageBucket;

export const supabase: SupabaseClient | null = supabaseConfig.configured
  ? createClient(supabaseConfig.url, supabaseConfig.anonKey, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export function requireSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment variables.'
    );
  }
  return supabase;
}

export async function getCurrentSupabaseUser(): Promise<User | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

export async function startGoogleOAuthLogin(options?: {
  requestGmailSendScope?: boolean;
}): Promise<void> {
  const client = requireSupabaseClient();
  const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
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
