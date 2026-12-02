interface ServerlessReq {
  method?: string;
}

interface ServerlessRes {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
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

function pickFirst(candidates: Array<string | undefined>): string {
  for (const candidate of candidates) {
    const cleaned = cleanValue(candidate);
    if (cleaned) return cleaned;
  }
  return '';
}

export default function handler(req: ServerlessReq, res: ServerlessRes): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  let url = pickFirst([
    process.env.VITE_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_URL,
  ]).replace(/\/+$/, '');

  if (url && !/^https?:\/\//i.test(url) && /^[a-z0-9-]+\.supabase\.[a-z]{2,}$/i.test(url)) {
    url = `https://${url}`;
  }

  const anonKey = pickFirst([
    process.env.VITE_SUPABASE_ANON_KEY,
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    process.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
    process.env.PUBLIC_SUPABASE_ANON_KEY,
    process.env.SUPABASE_ANON_KEY,
    process.env.SUPABASE_PUBLISHABLE_KEY,
  ]);

  const storageBucket =
    pickFirst([
      process.env.VITE_SUPABASE_STORAGE_BUCKET,
      process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET,
      process.env.SUPABASE_STORAGE_BUCKET,
    ]) || 'flashcloud-files';

  const rawPublicSiteUrl = pickFirst([
    process.env.VITE_PUBLIC_SITE_URL,
    process.env.VITE_SITE_URL,
    process.env.VITE_PUBLIC_APP_URL,
    process.env.PUBLIC_SITE_URL,
    process.env.PUBLIC_APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]).replace(/\/+$/, '');

  const publicSiteUrl =
    rawPublicSiteUrl && !/^https?:\/\//i.test(rawPublicSiteUrl)
      ? `https://${rawPublicSiteUrl}`
      : rawPublicSiteUrl;
  const vercelEnv = cleanValue(process.env.VERCEL_ENV).toLowerCase();

  const hasValidUrl = /^https?:\/\/[^/\s]+/i.test(url);

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      url: hasValidUrl ? url : '',
      anonKey,
      storageBucket,
      publicSiteUrl,
      vercelEnv,
      configured: Boolean(hasValidUrl && anonKey.length > 0),
    })
  );
}
