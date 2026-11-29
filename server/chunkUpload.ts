import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_UPLOAD_FILE_BYTES = 20 * 1024 * 1024; // 20 MB (Telegram streaming limit)
export const UPLOAD_CHUNK_SIZE_BYTES = 16 * 1024 * 1024; // 16 MB (safely below 32 MB nginx cap)
export const CHUNK_SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour for chunked uploads up to 20 MB

const SAFE_OWNER_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const RESERVED_OWNER_DIRS = new Set(['_tg_cache', '_chunks', '_incoming']);
const SAFE_UPLOAD_ID_RE = /^[a-zA-Z0-9-]{8,80}$/;

function isSafeOwnerId(ownerId: string): boolean {
  return SAFE_OWNER_RE.test(ownerId) && !RESERVED_OWNER_DIRS.has(ownerId);
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'image/svg+xml': '.svg',
  'image/bmp': '.bmp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'video/x-matroska': '.mkv',
  'application/zip': '.zip',
  'application/pdf': '.pdf',
};

export function buildStoredFilename(originalName: string, mimeType: string): string {
  const rawExt = path
    .extname(originalName || '')
    .replace(/[^a-zA-Z0-9.]/g, '')
    .slice(0, 16);
  const ext = rawExt || MIME_TO_EXT[(mimeType || '').toLowerCase()] || '';
  return `${Date.now()}-${crypto.randomUUID()}${ext}`;
}

export interface UploaderMeta {
  username?: string;
  email?: string;
  phone?: string;
  dateLabel?: string;
  timeLabel?: string;
}

export interface ChunkUploadSession {
  uploadId: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  totalSize: number;
  totalChunks: number;
  chunkSizeBytes: number;
  dir: string;
  receivedChunks: Map<number, number>;
  expiresAt: number;
  uploader?: UploaderMeta;
}

export interface CompletedChunkUpload {
  finalPath: string;
  storageKey: string;
  sizeBytes: number;
  mimeType: string;
  originalName: string;
  uploader?: UploaderMeta;
}

export class ChunkUploadManager {
  private readonly chunksRoot: string;
  private readonly chunkSizeBytes: number;
  private readonly sessions = new Map<string, ChunkUploadSession>();

  constructor(uploadRoot: string, chunkSizeBytes = UPLOAD_CHUNK_SIZE_BYTES) {
    this.chunksRoot = path.resolve(uploadRoot, '_chunks');
    this.chunkSizeBytes = chunkSizeBytes;
    fs.mkdirSync(this.chunksRoot, { recursive: true });
  }

  private resolveSessionDir(ownerId: string, uploadId: string): string {
    if (!isSafeOwnerId(ownerId)) {
      throw new Error('Invalid ownerId');
    }
    if (!SAFE_UPLOAD_ID_RE.test(uploadId)) {
      throw new Error('Invalid uploadId');
    }
    const ownerBase = path.resolve(this.chunksRoot, ownerId);
    if (!ownerBase.startsWith(this.chunksRoot + path.sep)) {
      throw new Error('Invalid upload owner path');
    }
    const sessionDir = path.resolve(ownerBase, uploadId);
    if (!sessionDir.startsWith(ownerBase + path.sep)) {
      throw new Error('Invalid upload session path');
    }
    return sessionDir;
  }

  private getChunkPath(session: ChunkUploadSession, chunkIndex: number): string {
    const chunkName = `chunk_${String(chunkIndex).padStart(5, '0')}`;
    const target = path.resolve(session.dir, chunkName);
    if (!target.startsWith(session.dir + path.sep)) {
      throw new Error('Invalid chunk path');
    }
    return target;
  }

  async cleanupExpired(): Promise<void> {
    const now = Date.now();
    for (const [id, session] of this.sessions.entries()) {
      if (session.expiresAt <= now) {
        this.sessions.delete(id);
        await fs.promises.rm(session.dir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }

  async initSession(params: {
    ownerId: string;
    fileName: string;
    mimeType: string;
    totalSize: number;
    uploader?: UploaderMeta;
  }): Promise<{ uploadId: string; chunkSize: number; totalChunks: number }> {
    await this.cleanupExpired();

    const ownerId = (params.ownerId || '').trim();
    if (!isSafeOwnerId(ownerId)) {
      throw new Error('Invalid ownerId');
    }

    const totalSize = Number(params.totalSize);
    if (!Number.isInteger(totalSize) || totalSize <= 0) {
      throw new Error('Invalid file size for chunked upload');
    }
    if (totalSize > MAX_UPLOAD_FILE_BYTES) {
      throw new Error('Files over 20 MB cannot be uploaded. Maximum limit is 20 MB per file.');
    }

    const uploadId = crypto.randomUUID();
    const dir = this.resolveSessionDir(ownerId, uploadId);
    await fs.promises.mkdir(dir, { recursive: true });

    const totalChunks = Math.ceil(totalSize / this.chunkSizeBytes);
    const cleanName = path.basename((params.fileName || 'file').replace(/[\r\n\0]+/g, '').trim()) || 'file';
    const cleanMime = (params.mimeType || 'application/octet-stream').trim().slice(0, 120) || 'application/octet-stream';
    const cleanField = (val: unknown, max: number) =>
      typeof val === 'string' ? val.replace(/[\r\n\t\0]+/g, ' ').trim().slice(0, max) : '';
    const uploader: UploaderMeta | undefined = params.uploader
      ? {
          username: cleanField(params.uploader.username, 80),
          email: cleanField(params.uploader.email, 120),
          phone: cleanField(params.uploader.phone, 40),
          dateLabel: cleanField(params.uploader.dateLabel, 40),
          timeLabel: cleanField(params.uploader.timeLabel, 40),
        }
      : undefined;

    this.sessions.set(uploadId, {
      uploadId,
      ownerId,
      fileName: cleanName,
      mimeType: cleanMime,
      totalSize,
      totalChunks,
      chunkSizeBytes: this.chunkSizeBytes,
      dir,
      receivedChunks: new Map(),
      expiresAt: Date.now() + CHUNK_SESSION_TTL_MS,
      uploader,
    });

    return {
      uploadId,
      chunkSize: this.chunkSizeBytes,
      totalChunks,
    };
  }

  expectedChunkByteLength(session: ChunkUploadSession, chunkIndex: number): number {
    if (chunkIndex === session.totalChunks - 1) {
      const rem = session.totalSize - chunkIndex * session.chunkSizeBytes;
      return rem;
    }
    return session.chunkSizeBytes;
  }

  async registerChunk(params: {
    ownerId: string;
    uploadId: string;
    chunkIndex: number;
    tempFilePath: string;
    byteLength: number;
  }): Promise<{ receivedChunks: number; totalChunks: number }> {
    const ownerId = (params.ownerId || '').trim();
    const uploadId = (params.uploadId || '').trim();
    const session = this.sessions.get(uploadId);

    if (!session || session.ownerId !== ownerId) {
      await fs.promises.unlink(params.tempFilePath).catch(() => {});
      throw new Error('Upload session not found or expired. Please try uploading again.');
    }

    if (session.expiresAt <= Date.now()) {
      await this.abortSession(ownerId, uploadId);
      await fs.promises.unlink(params.tempFilePath).catch(() => {});
      throw new Error('Upload session expired. Please start the upload again.');
    }

    const chunkIndex = Number(params.chunkIndex);
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.totalChunks) {
      await fs.promises.unlink(params.tempFilePath).catch(() => {});
      throw new Error('Invalid chunk index');
    }

    const expectedBytes = this.expectedChunkByteLength(session, chunkIndex);
    if (params.byteLength !== expectedBytes) {
      await fs.promises.unlink(params.tempFilePath).catch(() => {});
      throw new Error(
        `Chunk ${chunkIndex + 1} size mismatch (received ${params.byteLength} bytes, expected ${expectedBytes} bytes).`
      );
    }

    const destPath = this.getChunkPath(session, chunkIndex);
    await fs.promises.mkdir(session.dir, { recursive: true });
    await fs.promises.rename(params.tempFilePath, destPath);
    session.receivedChunks.set(chunkIndex, params.byteLength);
    session.expiresAt = Date.now() + CHUNK_SESSION_TTL_MS;

    return {
      receivedChunks: session.receivedChunks.size,
      totalChunks: session.totalChunks,
    };
  }

  async completeSession(params: {
    ownerId: string;
    uploadId: string;
    targetDir: string;
  }): Promise<CompletedChunkUpload> {
    const ownerId = (params.ownerId || '').trim();
    const uploadId = (params.uploadId || '').trim();
    const session = this.sessions.get(uploadId);

    if (!session || session.ownerId !== ownerId) {
      throw new Error('Upload session not found or expired.');
    }

    for (let idx = 0; idx < session.totalChunks; idx += 1) {
      if (!session.receivedChunks.has(idx)) {
        throw new Error(`Missing chunk ${idx + 1} of ${session.totalChunks}. Please retry the upload.`);
      }
    }

    await fs.promises.mkdir(params.targetDir, { recursive: true });
    const storageKey = buildStoredFilename(session.fileName, session.mimeType);
    const resolvedTargetDir = path.resolve(params.targetDir);
    const finalPath = path.resolve(resolvedTargetDir, storageKey);
    if (!finalPath.startsWith(resolvedTargetDir + path.sep)) {
      throw new Error('Invalid target upload path');
    }

    const writeStream = fs.createWriteStream(finalPath);
    try {
      for (let idx = 0; idx < session.totalChunks; idx += 1) {
        const chunkPath = this.getChunkPath(session, idx);
        await appendFileToStream(chunkPath, writeStream);
      }
      await new Promise<void>((resolve, reject) => {
        writeStream.on('finish', resolve);
        writeStream.on('error', reject);
        writeStream.end();
      });
    } catch (err) {
      writeStream.destroy();
      await fs.promises.unlink(finalPath).catch(() => {});
      throw err;
    }

    const stat = await fs.promises.stat(finalPath);
    if (stat.size !== session.totalSize) {
      await fs.promises.unlink(finalPath).catch(() => {});
      throw new Error('Assembled file size mismatch. Please retry the upload.');
    }

    this.sessions.delete(uploadId);
    await fs.promises.rm(session.dir, { recursive: true, force: true }).catch(() => {});

    return {
      finalPath,
      storageKey,
      sizeBytes: stat.size,
      mimeType: session.mimeType,
      originalName: session.fileName,
      uploader: session.uploader,
    };
  }

  async abortSession(ownerId: string, uploadId: string): Promise<void> {
    const session = this.sessions.get(uploadId);
    if (!session || session.ownerId !== ownerId) {
      return;
    }
    this.sessions.delete(uploadId);
    await fs.promises.rm(session.dir, { recursive: true, force: true }).catch(() => {});
  }
}

function appendFileToStream(chunkPath: string, dest: fs.WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    const reader = fs.createReadStream(chunkPath, { highWaterMark: 1024 * 1024 });
    reader.on('error', reject);
    dest.on('error', reject);
    reader.on('end', () => {
      reader.removeAllListeners();
      dest.off('error', reject);
      resolve();
    });
    reader.pipe(dest, { end: false });
  });
}
