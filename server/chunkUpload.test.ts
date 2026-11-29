import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ChunkUploadManager, MAX_UPLOAD_FILE_BYTES } from './chunkUpload';

test('ChunkUploadManager assembles multi-chunk uploads cleanly and cleans up temp chunks', async () => {
  const tempRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'flash-chunk-test-'));
  try {
    const manager = new ChunkUploadManager(tempRoot, 5); // 5-byte chunks for fast test
    const payload = Buffer.from('HelloFlashCloud2GB!'); // 19 bytes -> 4 chunks (5, 5, 5, 4)

    const session = await manager.initSession({
      ownerId: 'user_abc',
      fileName: 'big-video.mp4',
      mimeType: 'video/mp4',
      totalSize: payload.length,
    });

    assert.equal(session.totalChunks, 4);

    for (let i = 0; i < session.totalChunks; i += 1) {
      const start = i * 5;
      const end = Math.min(payload.length, start + 5);
      const slice = payload.subarray(start, end);
      const tmpChunk = path.join(tempRoot, `incoming_${i}`);
      await fs.promises.writeFile(tmpChunk, slice);
      await manager.registerChunk({
        ownerId: 'user_abc',
        uploadId: session.uploadId,
        chunkIndex: i,
        tempFilePath: tmpChunk,
        byteLength: slice.length,
      });
    }

    const ownerDir = path.join(tempRoot, 'user_abc');
    const result = await manager.completeSession({
      ownerId: 'user_abc',
      uploadId: session.uploadId,
      targetDir: ownerDir,
    });

    assert.equal(result.sizeBytes, payload.length);
    assert.equal(result.originalName, 'big-video.mp4');
    assert.match(result.storageKey, /\.mp4$/);
    const assembled = await fs.promises.readFile(result.finalPath);
    assert.deepEqual(assembled, payload);

    // Temp session folder should be deleted after completion
    const sessionDir = path.join(tempRoot, '_chunks', 'user_abc', session.uploadId);
    assert.equal(fs.existsSync(sessionDir), false);
  } finally {
    await fs.promises.rm(tempRoot, { recursive: true, force: true });
  }
});

test('ChunkUploadManager rejects files above 100 MB and blocks cross-owner access', async () => {
  const tempRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'flash-chunk-sec-'));
  try {
    const manager = new ChunkUploadManager(tempRoot, 1024);

    await assert.rejects(
      () =>
        manager.initSession({
          ownerId: 'user_a',
          fileName: 'too-big.iso',
          mimeType: 'application/octet-stream',
          totalSize: MAX_UPLOAD_FILE_BYTES + 1,
        }),
      /100 MB/i
    );

    const session = await manager.initSession({
      ownerId: 'user_a',
      fileName: 'ok.bin',
      mimeType: 'application/octet-stream',
      totalSize: 10,
    });

    const tmpChunk = path.join(tempRoot, 'spoof');
    await fs.promises.writeFile(tmpChunk, Buffer.alloc(10));

    await assert.rejects(
      () =>
        manager.registerChunk({
          ownerId: 'user_attacker',
          uploadId: session.uploadId,
          chunkIndex: 0,
          tempFilePath: tmpChunk,
          byteLength: 10,
        }),
      /not found|expired/i
    );
  } finally {
    await fs.promises.rm(tempRoot, { recursive: true, force: true });
  }
});
