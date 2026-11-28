import { cleanEnvValue, resolveSupabaseClientConfig } from '../src/utils/cloudLogic.ts';

interface ServerlessReq {
  method?: string;
}

interface ServerlessRes {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

export default function handler(req: ServerlessReq, res: ServerlessRes): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  const config = resolveSupabaseClientConfig({
    VITE_SUPABASE_URL: cleanEnvValue(process.env.VITE_SUPABASE_URL),
    VITE_SUPABASE_ANON_KEY: cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY),
    VITE_SUPABASE_PUBLISHABLE_KEY: cleanEnvValue(process.env.VITE_SUPABASE_PUBLISHABLE_KEY),
    VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY: cleanEnvValue(
      process.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY
    ),
    VITE_SUPABASE_STORAGE_BUCKET: cleanEnvValue(process.env.VITE_SUPABASE_STORAGE_BUCKET),
    NEXT_PUBLIC_SUPABASE_URL: cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: cleanEnvValue(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY: cleanEnvValue(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY
    ),
    NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET: cleanEnvValue(
      process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET
    ),
    PUBLIC_SUPABASE_URL: cleanEnvValue(process.env.PUBLIC_SUPABASE_URL),
    PUBLIC_SUPABASE_ANON_KEY: cleanEnvValue(process.env.PUBLIC_SUPABASE_ANON_KEY),
    SUPABASE_URL: cleanEnvValue(process.env.SUPABASE_URL),
    SUPABASE_ANON_KEY: cleanEnvValue(process.env.SUPABASE_ANON_KEY),
    SUPABASE_PUBLISHABLE_KEY: cleanEnvValue(process.env.SUPABASE_PUBLISHABLE_KEY),
    SUPABASE_STORAGE_BUCKET: cleanEnvValue(process.env.SUPABASE_STORAGE_BUCKET),
  });

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      url: config.url,
      anonKey: config.anonKey,
      storageBucket: config.storageBucket,
      configured: config.configured,
    })
  );
}
