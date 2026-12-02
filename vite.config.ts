import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import {resolveSupabaseClientConfig} from './src/utils/cloudLogic';

export default defineConfig(({mode}) => {
  const fileEnv = loadEnv(mode, process.cwd(), '');
  const mergedEnv = {...fileEnv, ...process.env};
  const publicSupabaseConfig = resolveSupabaseClientConfig({
    VITE_SUPABASE_URL: mergedEnv.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: mergedEnv.VITE_SUPABASE_ANON_KEY,
    VITE_SUPABASE_PUBLISHABLE_KEY: mergedEnv.VITE_SUPABASE_PUBLISHABLE_KEY,
    VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY: mergedEnv.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
    VITE_SUPABASE_STORAGE_BUCKET: mergedEnv.VITE_SUPABASE_STORAGE_BUCKET,
    NEXT_PUBLIC_SUPABASE_URL: mergedEnv.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: mergedEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: mergedEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY:
      mergedEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
    NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET: mergedEnv.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET,
    PUBLIC_SUPABASE_URL: mergedEnv.PUBLIC_SUPABASE_URL,
    PUBLIC_SUPABASE_ANON_KEY: mergedEnv.PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_URL: mergedEnv.SUPABASE_URL,
    SUPABASE_ANON_KEY: mergedEnv.SUPABASE_ANON_KEY,
    SUPABASE_PUBLISHABLE_KEY: mergedEnv.SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_STORAGE_BUCKET: mergedEnv.SUPABASE_STORAGE_BUCKET,
    VITE_PUBLIC_SITE_URL: mergedEnv.VITE_PUBLIC_SITE_URL,
    VITE_SITE_URL: mergedEnv.VITE_SITE_URL,
    VITE_PUBLIC_APP_URL: mergedEnv.VITE_PUBLIC_APP_URL,
    PUBLIC_SITE_URL: mergedEnv.PUBLIC_SITE_URL,
    PUBLIC_APP_URL: mergedEnv.PUBLIC_APP_URL,
    NEXT_PUBLIC_SITE_URL: mergedEnv.NEXT_PUBLIC_SITE_URL,
    VERCEL_PROJECT_PRODUCTION_URL: mergedEnv.VERCEL_PROJECT_PRODUCTION_URL,
    VERCEL_ENV: mergedEnv.VERCEL_ENV,
  });

  return {
    define: {
      __FLASHCLOUD_SUPABASE_PUBLIC_CONFIG__: JSON.stringify({
        url: publicSupabaseConfig.url,
        anonKey: publicSupabaseConfig.anonKey,
        storageBucket: publicSupabaseConfig.storageBucket,
        publicSiteUrl: publicSupabaseConfig.publicSiteUrl || '',
        vercelEnv: publicSupabaseConfig.vercelEnv || '',
      }),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'motion/react'],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

