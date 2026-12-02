import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import {
  ChunkUploadManager,
  MAX_UPLOAD_FILE_BYTES,
  UPLOAD_CHUNK_SIZE_BYTES,
  buildStoredFilename,
} from './server/chunkUpload';
import {
  DEFAULT_TG_CACHE_DIR,
  TELEGRAM_DIRECT_PART_MAX_BYTES,
  TELEGRAM_UPLOAD_MAX_BYTES,
  TelegramRateLimitError,
  type TelegramUploaderInfo,
  commitTelegramManifest,
  deleteTelegramManifest,
  deleteTelegramMessage,
  deleteTelegramMessagesBestEffort,
  evictTelegramCacheEntry,
  getExpressUploadCapabilities,
  getTelegramConfigState,
  isMatchingEtagHeader,
  parseTelegramManifestKey,
  parseTelegramStorageKey,
  sanitizeContentTypeForInline,
  seedTelegramCacheFromFile,
  streamTelegramFile,
  streamTelegramManifestFile,
  syncSignedUrlToTelegram,
  uploadBufferToTelegramChannel,
  uploadFileToTelegram,
  validateSupabaseSignedUploadUrl,
  verifyTelegramConnection,
} from './server/telegramStorage';
import { cleanEnvValue, resolveSupabaseClientConfig } from './src/utils/cloudLogic';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads');
const CHUNK_INCOMING_DIR = path.resolve(UPLOAD_ROOT, '_incoming');
fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
fs.mkdirSync(CHUNK_INCOMING_DIR, { recursive: true });
fs.mkdirSync(DEFAULT_TG_CACHE_DIR, { recursive: true });
const chunkManager = new ChunkUploadManager(UPLOAD_ROOT, UPLOAD_CHUNK_SIZE_BYTES);

const SAFE_OWNER_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const RESERVED_OWNER_DIRS = new Set(['_tg_cache', '_chunks', '_incoming']);
const SAFE_KEY_RE = /^[a-zA-Z0-9_.-]{1,200}$/;

function isAllowedOwnerId(ownerId: string): boolean {
  return SAFE_OWNER_RE.test(ownerId) && !RESERVED_OWNER_DIRS.has(ownerId);
}

function resolveSafeUploadPath(ownerId: string, storageKey?: string): string | null {
  if (!isAllowedOwnerId(ownerId)) {
    return null;
  }
  const ownerDir = path.resolve(UPLOAD_ROOT, ownerId);
  if (!ownerDir.startsWith(UPLOAD_ROOT + path.sep)) {
    return null;
  }
  if (!storageKey) {
    return ownerDir;
  }
  if (!SAFE_KEY_RE.test(storageKey) || storageKey.includes('..')) {
    return null;
  }
  const target = path.resolve(ownerDir, storageKey);
  if (!target.startsWith(ownerDir + path.sep)) {
    return null;
  }
  return target;
}

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const rawOwner =
      typeof req.body?.ownerId === 'string' && req.body.ownerId.trim()
        ? req.body.ownerId.trim()
        : typeof req.query?.ownerId === 'string'
        ? req.query.ownerId.trim()
        : '';
    const ownerDir = resolveSafeUploadPath(rawOwner);
    if (!ownerDir) {
      cb(new Error('Invalid ownerId'), '');
      return;
    }
    fs.mkdirSync(ownerDir, { recursive: true });
    cb(null, ownerDir);
  },
  filename: (_req, file, cb) => {
    cb(null, buildStoredFilename(file.originalname || 'file', file.mimetype || ''));
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_FILE_BYTES, // 100 MB max per file
  },
});

const chunkUpload = multer({
  dest: CHUNK_INCOMING_DIR,
  limits: {
    fileSize: UPLOAD_CHUNK_SIZE_BYTES + 2 * 1024 * 1024,
  },
});

app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok' });
});

app.get('/api/public-config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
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
    VITE_PUBLIC_SITE_URL: cleanEnvValue(process.env.VITE_PUBLIC_SITE_URL),
    VITE_SITE_URL: cleanEnvValue(process.env.VITE_SITE_URL),
    VITE_PUBLIC_APP_URL: cleanEnvValue(process.env.VITE_PUBLIC_APP_URL),
    PUBLIC_SITE_URL: cleanEnvValue(process.env.PUBLIC_SITE_URL),
    PUBLIC_APP_URL: cleanEnvValue(process.env.PUBLIC_APP_URL),
    NEXT_PUBLIC_SITE_URL: cleanEnvValue(process.env.NEXT_PUBLIC_SITE_URL),
    VERCEL_PROJECT_PRODUCTION_URL: cleanEnvValue(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    VERCEL_ENV: cleanEnvValue(process.env.VERCEL_ENV),
  });
  res.json({
    url: config.url,
    anonKey: config.anonKey,
    storageBucket: config.storageBucket,
    publicSiteUrl: config.publicSiteUrl || '',
    vercelEnv: config.vercelEnv || '',
    configured: config.configured,
  });
});

app.get('/api/telegram/status', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.query.caps === '1') {
    const state = getTelegramConfigState();
    res.json({
      ...getExpressUploadCapabilities(),
      configured: state.status === 'ready',
    });
    return;
  }
  const status = await verifyTelegramConnection();
  res.json(status);
});

app.post('/api/telegram/sync', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const signedUrl = typeof body.signedUrl === 'string' ? body.signedUrl.trim() : '';
    const fileName =
      typeof body.fileName === 'string' && body.fileName.trim()
        ? path.basename(body.fileName.trim())
        : 'file';
    const mimeType =
      typeof body.mimeType === 'string' && body.mimeType.trim()
        ? body.mimeType.trim()
        : 'application/octet-stream';
    const sizeBytes = typeof body.sizeBytes === 'number' && Number.isFinite(body.sizeBytes) ? body.sizeBytes : undefined;
    const ownerId = typeof body.ownerId === 'string' ? body.ownerId.trim().slice(0, 128) : 'user';
    const uploader = extractUploaderInfo(body.uploader) || extractUploaderInfo(body);

    validateSupabaseSignedUploadUrl(signedUrl);

    const result = await syncSignedUrlToTelegram({
      signedUrl,
      fileName,
      mimeType,
      sizeBytes,
      ownerId,
      uploader,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({
      synced: false,
      status: 'failed',
      error: err instanceof Error ? err.message : 'Invalid Telegram sync request.',
    });
  }
});

function decodeHeaderSafe(raw: string | string[] | undefined, fallback = ''): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string' || !value) return fallback;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

app.post(
  '/api/telegram/chunk',
  express.raw({ type: 'application/octet-stream', limit: '22mb' }),
  async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!Buffer.isBuffer(req.body) || req.body.byteLength <= 0) {
        res.status(400).json({ error: 'Chunk binary payload is empty.' });
        return;
      }
      if (req.body.byteLength > TELEGRAM_DIRECT_PART_MAX_BYTES) {
        res.status(413).json({ error: 'Chunk payload exceeds the 20 MB server chunk size limit.' });
        return;
      }

      const modeRaw = decodeHeaderSafe(req.headers['x-fc-mode'], 'single').trim();
      if (modeRaw !== 'single' && modeRaw !== 'chunk') {
        res.status(400).json({ error: 'Invalid upload mode.' });
        return;
      }

      const ownerId = decodeHeaderSafe(req.headers['x-fc-owner-id'], '').trim();
      if (!isAllowedOwnerId(ownerId)) {
        res.status(400).json({ error: 'Invalid ownerId.' });
        return;
      }

      const originalName =
        path.basename(decodeHeaderSafe(req.headers['x-fc-file-name'], 'file').trim()) || 'file';
      const mimeType =
        decodeHeaderSafe(req.headers['x-fc-mime-type'], 'application/octet-stream').trim() ||
        'application/octet-stream';
      const partIndex = Number(decodeHeaderSafe(req.headers['x-fc-part-index'], '0'));
      const totalParts = Number(decodeHeaderSafe(req.headers['x-fc-total-parts'], '1'));

      let uploader: TelegramUploaderInfo | undefined;
      const rawUploaderHeader = decodeHeaderSafe(req.headers['x-fc-uploader'], '').slice(0, 2048);
      if (rawUploaderHeader) {
        try {
          uploader = extractUploaderInfo(JSON.parse(rawUploaderHeader));
        } catch {
          // ignore malformed optional uploader metadata
        }
      }

      const uploaded = await uploadBufferToTelegramChannel({
        buffer: req.body,
        originalName,
        mimeType,
        ownerId,
        mode: modeRaw,
        partIndex,
        totalParts,
        uploader,
      });

      res.json({
        synced: true,
        ...uploaded,
        ...(uploaded.mode === 'single' ? { telegramMessageId: uploaded.messageId } : {}),
      });
    } catch (err) {
      if (err instanceof TelegramRateLimitError) {
        res.status(429).json({
          synced: false,
          retryAfter: err.retryAfterSeconds,
          error: err.message,
        });
        return;
      }
      res.status(400).json({
        synced: false,
        error: err instanceof Error ? err.message : 'Telegram chunk upload failed.',
      });
    }
  }
);

app.post('/api/telegram/manifest', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const ownerId = typeof body.ownerId === 'string' ? body.ownerId.trim() : '';
    if (!isAllowedOwnerId(ownerId)) {
      res.status(400).json({ error: 'Invalid ownerId.' });
      return;
    }

    const fileName =
      typeof body.fileName === 'string' && body.fileName.trim()
        ? path.basename(body.fileName.trim())
        : 'file';
    const mimeType =
      typeof body.mimeType === 'string' && body.mimeType.trim()
        ? body.mimeType.trim()
        : 'application/octet-stream';
    const totalSize = Number(body.totalSize);
    const parts = Array.isArray(body.parts) ? body.parts : [];
    const uploader = extractUploaderInfo(body.uploader) || extractUploaderInfo(body);

    const committed = await commitTelegramManifest({
      ownerId,
      fileName,
      mimeType,
      totalSize,
      parts,
      uploader,
    });
    res.json(committed);
  } catch (err) {
    res.status(400).json({
      synced: false,
      error: err instanceof Error ? err.message : 'Could not finalize Telegram file manifest.',
    });
  }
});

app.post('/api/telegram/cleanup-parts', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawIds = Array.isArray(body.messageIds) ? body.messageIds : [];
    const messageIds = rawIds.map((val) => Number(val)).filter((n) => Number.isSafeInteger(n) && n > 0);
    await deleteTelegramMessagesBestEffort(messageIds);
    res.json({ cleaned: true });
  } catch {
    res.status(200).json({ cleaned: false });
  }
});

function extractUploaderInfo(body: unknown): TelegramUploaderInfo | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const record = body as Record<string, unknown>;
  const clean = (val: unknown, max: number) =>
    typeof val === 'string' ? val.replace(/[\r\n\t\0]+/g, ' ').trim().slice(0, max) : '';
  const username = clean(record.uploaderUsername ?? record.username, 80);
  const email = clean(record.uploaderEmail ?? record.email, 120);
  const phone = clean(record.uploaderPhone ?? record.phone, 40);
  const dateLabel = clean(record.uploaderDate ?? record.dateLabel, 40);
  const timeLabel = clean(record.uploaderTime ?? record.timeLabel, 40);
  if (!username && !email && !phone && !dateLabel && !timeLabel) return undefined;
  return { username, email, phone, dateLabel, timeLabel };
}

async function finalizeUploadedDiskFile(params: {
  diskPath: string;
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  ownerId: string;
  uploader?: TelegramUploaderInfo;
}) {
  const { diskPath, filename, originalName, mimeType, sizeBytes, ownerId, uploader } = params;
  const tgState = getTelegramConfigState();

  if (tgState.status === 'partial') {
    return {
      storageKey: filename,
      sizeBytes,
      mimeType,
      originalName,
      storageProvider: 'local' as const,
      warning: `Saved to website storage. Missing ${tgState.missingVar} in Settings -> Secrets to sync uploads to your Telegram channel.`,
    };
  }

  if (sizeBytes > MAX_UPLOAD_FILE_BYTES || sizeBytes > TELEGRAM_UPLOAD_MAX_BYTES) {
    await fs.promises.unlink(diskPath).catch(() => {});
    throw new Error('Files over 100 MB cannot be uploaded. Maximum limit is 100 MB per file.');
  }

  if (tgState.status === 'ready') {

    try {
      const tgResult = await uploadFileToTelegram(diskPath, originalName, mimeType, ownerId, uploader);
      if (tgResult.directTelegramStream) {
        const seeded = await seedTelegramCacheFromFile(tgResult.fileId, diskPath);
        if (!seeded) {
          await fs.promises.unlink(diskPath).catch(() => {});
        }
        return {
          storageKey: tgResult.storageKey,
          sizeBytes,
          mimeType,
          originalName,
          storageProvider: 'telegram' as const,
          telegramMessageId: tgResult.messageId,
        };
      }
      // Files between 20MB and 50MB are archived to Telegram Channel AND served locally because
      // Telegram's cloud Bot API getFile download endpoint caps downloads at 20MB.
      return {
        storageKey: filename,
        sizeBytes,
        mimeType,
        originalName,
        storageProvider: 'telegram' as const,
        telegramMessageId: tgResult.messageId,
      };
    } catch (tgErr) {
      await fs.promises.unlink(diskPath).catch(() => {});
      const reason =
        tgErr instanceof Error ? tgErr.message : 'Telegram channel upload could not complete';
      throw new Error(`Telegram upload failed: ${reason}`);
    }
  }

  return {
    storageKey: filename,
    sizeBytes,
    mimeType,
    originalName,
    storageProvider: 'local' as const,
  };
}

function resolveUploadedOriginalName(bodyFileName: unknown, multerOriginalName?: string): string {
  if (typeof bodyFileName === 'string' && bodyFileName.trim()) {
    return path.basename(bodyFileName.trim()) || 'file';
  }
  const raw = multerOriginalName || 'file';
  // Multer decodes multipart header filenames as latin1; recover UTF-8 when high bytes are present.
  if (/[^\x00-\x7F]/.test(raw)) {
    try {
      const decoded = Buffer.from(raw, 'latin1').toString('utf8');
      if (decoded && !decoded.includes('\uFFFD')) {
        return path.basename(decoded) || 'file';
      }
    } catch {
      // fall back to raw filename
    }
  }
  return path.basename(raw) || 'file';
}

app.post('/api/upload', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  upload.single('file')(req, res, async (err) => {
    try {
      if (err) {
        const message =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'Files over 100 MB cannot be uploaded. Maximum limit is 100 MB per file.'
            : err.message || 'Upload failed';
        res.status(400).json({ error: message });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No file provided' });
        return;
      }

      const ownerId =
        typeof req.body?.ownerId === 'string' && req.body.ownerId.trim()
          ? req.body.ownerId.trim()
          : typeof req.query?.ownerId === 'string'
          ? req.query.ownerId.trim()
          : '';
      const resolvedName = resolveUploadedOriginalName(req.body?.fileName, req.file.originalname);
      const uploader = extractUploaderInfo(req.body);
      const result = await finalizeUploadedDiskFile({
        diskPath: req.file.path,
        filename: req.file.filename,
        originalName: resolvedName || req.file.filename,
        mimeType: req.file.mimetype || 'application/octet-stream',
        sizeBytes: req.file.size,
        ownerId,
        uploader,
      });
      res.json(result);
    } catch (unexpectedErr) {
      if (!res.headersSent) {
        res.status(500).json({
          error: unexpectedErr instanceof Error ? unexpectedErr.message : 'Upload processing failed',
        });
      }
    }
  });
});

app.post('/api/upload/init', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const ownerId = typeof req.body?.ownerId === 'string' ? req.body.ownerId.trim() : '';
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : 'file';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : '';
    const totalSize = Number(req.body?.totalSize);
    const uploader = extractUploaderInfo(req.body);

    const session = await chunkManager.initSession({
      ownerId,
      fileName,
      mimeType,
      totalSize,
      uploader,
    });
    res.json(session);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Could not initialize chunked upload',
    });
  }
});

app.post('/api/upload/chunk', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  chunkUpload.single('chunk')(req, res, async (err) => {
    try {
      if (err) {
        const message =
          err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
            ? 'Upload chunk exceeds server chunk size limit.'
            : err.message || 'Chunk upload failed';
        res.status(400).json({ error: message });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No chunk payload provided' });
        return;
      }

      const ownerId =
        typeof req.body?.ownerId === 'string' && req.body.ownerId.trim()
          ? req.body.ownerId.trim()
          : typeof req.query?.ownerId === 'string'
          ? req.query.ownerId.trim()
          : '';
      const uploadId =
        typeof req.body?.uploadId === 'string' && req.body.uploadId.trim()
          ? req.body.uploadId.trim()
          : typeof req.query?.uploadId === 'string'
          ? req.query.uploadId.trim()
          : '';
      const chunkIndex = Number(req.body?.chunkIndex ?? req.query?.chunkIndex);

      const status = await chunkManager.registerChunk({
        ownerId,
        uploadId,
        chunkIndex,
        tempFilePath: req.file.path,
        byteLength: req.file.size,
      });
      res.json(status);
    } catch (chunkErr) {
      if (req.file?.path) {
        await fs.promises.unlink(req.file.path).catch(() => {});
      }
      if (!res.headersSent) {
        res.status(400).json({
          error: chunkErr instanceof Error ? chunkErr.message : 'Chunk upload failed',
        });
      }
    }
  });
});

app.post('/api/upload/complete', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const ownerId = typeof req.body?.ownerId === 'string' ? req.body.ownerId.trim() : '';
    const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId.trim() : '';
    const ownerDir = resolveSafeUploadPath(ownerId);
    if (!ownerDir) {
      res.status(400).json({ error: 'Invalid ownerId' });
      return;
    }

    const assembled = await chunkManager.completeSession({
      ownerId,
      uploadId,
      targetDir: ownerDir,
    });
    const result = await finalizeUploadedDiskFile({
      diskPath: assembled.finalPath,
      filename: assembled.storageKey,
      originalName: assembled.originalName,
      mimeType: assembled.mimeType,
      sizeBytes: assembled.sizeBytes,
      ownerId,
      uploader: assembled.uploader,
    });
    res.json(result);
  } catch (err) {
    if (!res.headersSent) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not finalize uploaded file',
      });
    }
  }
});

app.post('/api/upload/abort', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const ownerId = typeof req.body?.ownerId === 'string' ? req.body.ownerId.trim() : '';
  const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId.trim() : '';
  if (ownerId && uploadId) {
    await chunkManager.abortSession(ownerId, uploadId).catch(() => {});
  }
  res.json({ aborted: true });
});

app.get('/api/storage/:ownerId/:storageKey', async (req, res) => {
  const { ownerId, storageKey } = req.params;
  if (!isAllowedOwnerId(ownerId) || !SAFE_KEY_RE.test(storageKey) || storageKey.includes('..')) {
    res.status(400).json({ error: 'Invalid storage path' });
    return;
  }

  const wantDownload = req.query.download === '1';
  const requestedName =
    typeof req.query.name === 'string' && req.query.name.trim()
      ? path.basename(req.query.name.trim()).replace(/[\r\n"]/g, '_')
      : storageKey;
  const requestedMime = typeof req.query.mime === 'string' ? req.query.mime.trim() : '';

  const tgRef = parseTelegramStorageKey(storageKey);
  if (tgRef) {
    try {
      await streamTelegramFile(req, res, tgRef.fileId, {
        wantDownload,
        requestedName,
        requestedMime,
      });
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Unable to retrieve file from Telegram channel' });
      }
    }
    return;
  }

  const tgManifestRef = parseTelegramManifestKey(storageKey);
  if (tgManifestRef) {
    try {
      await streamTelegramManifestFile(req, res, tgManifestRef.fileId, {
        wantDownload,
        requestedName,
        requestedMime,
      });
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Unable to retrieve file from Telegram channel' });
      }
    }
    return;
  }

  const filePath = resolveSafeUploadPath(ownerId, storageKey);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (wantDownload) {
    res.download(filePath, requestedName);
    return;
  }

  const { contentType, forceAttachment } = sanitizeContentTypeForInline(requestedMime);
  if (forceAttachment) {
    res.download(filePath, requestedName);
    return;
  }

  const localEtag = `"local-${storageKey}"`;
  if (isMatchingEtagHeader(req.headers['if-none-match'], localEtag)) {
    res.setHeader('ETag', localEtag);
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    res.status(304).end();
    return;
  }

  if (requestedMime && contentType !== 'application/octet-stream') {
    res.type(contentType);
  }
  res.setHeader('ETag', localEtag);
  res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
  res.setHeader('Accept-Ranges', 'bytes');
  res.sendFile(filePath, { etag: false, lastModified: false });
});

app.delete('/api/storage/:ownerId/:storageKey', async (req, res) => {
  const { ownerId, storageKey } = req.params;
  if (!isAllowedOwnerId(ownerId) || !SAFE_KEY_RE.test(storageKey) || storageKey.includes('..')) {
    res.status(400).json({ error: 'Invalid storage path' });
    return;
  }

  const tgRef = parseTelegramStorageKey(storageKey);
  if (tgRef) {
    try {
      await deleteTelegramMessage(tgRef.messageId);
      await evictTelegramCacheEntry(tgRef.fileId);
      res.json({ deleted: true });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Telegram delete failed',
      });
    }
    return;
  }

  const tgManifestRef = parseTelegramManifestKey(storageKey);
  if (tgManifestRef) {
    try {
      await deleteTelegramManifest(tgManifestRef.messageId, tgManifestRef.fileId);
      res.json({ deleted: true });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Telegram delete failed',
      });
    }
    return;
  }

  const filePath = resolveSafeUploadPath(ownerId, storageKey);
  if (!filePath) {
    res.status(400).json({ error: 'Invalid storage path' });
    return;
  }
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
  }
});

app.all('/api/*', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.path === '/api/upload') {
    res.status(405).json({ error: `Method ${req.method} not allowed on /api/upload. Use POST.` });
    return;
  }
  res.status(404).json({ error: `API endpoint ${req.path} not found.` });
});

app.use(
  '/api',
  (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (!res.headersSent) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unexpected server error',
      });
    }
  }
);

async function cleanupOrphanedTempFiles() {
  const cutoffMs = Date.now() - 2 * 60 * 60 * 1000;
  for (const dir of [CHUNK_INCOMING_DIR, DEFAULT_TG_CACHE_DIR]) {
    const names = await fs.promises.readdir(dir).catch(() => [] as string[]);
    for (const name of names) {
      if (dir === DEFAULT_TG_CACHE_DIR && !name.includes('.part-')) continue;
      const target = path.resolve(dir, name);
      if (!target.startsWith(dir + path.sep)) continue;
      try {
        const stat = await fs.promises.stat(target);
        if (stat.isFile() && stat.mtimeMs < cutoffMs) {
          await fs.promises.unlink(target);
        }
      } catch {
        // ignore missing temp file
      }
    }
  }
}

async function startServer() {
  void cleanupOrphanedTempFiles().catch(() => {});

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Flash Cloud server listening on http://0.0.0.0:${PORT}`);
  });
  server.requestTimeout = 30 * 60 * 1000;
  server.headersTimeout = 65_000;
  server.keepAliveTimeout = 60_000;
}

startServer();
