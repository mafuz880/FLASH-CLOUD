import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  TELEGRAM_DIRECT_PART_MAX_BYTES,
  TELEGRAM_GET_FILE_MAX_BYTES,
  encodeTelegramManifestKey,
  encodeTelegramStorageKey,
  evictTelegramCacheEntry,
  formatTelegramCaption,
  getExpressUploadCapabilities,
  getTelegramCacheKey,
  getTelegramConfigState,
  isAnyTelegramStorageKey,
  isMatchingEtagHeader,
  normalizeTelegramChannelRef,
  parseByteRangeHeader,
  parseTelegramManifestKey,
  parseTelegramStorageKey,
  pruneTelegramCache,
  resolveTelegramCachePath,
  sanitizeContentTypeForInline,
  sanitizeTelegramFilePath,
  seedTelegramCacheFromFile,
  validateSupabaseSignedUploadUrl,
} from './telegramStorage';

test('getTelegramConfigState detects unconfigured, partial, and ready states', () => {
  assert.deepEqual(getTelegramConfigState({}), { status: 'unconfigured' });
  assert.deepEqual(
    getTelegramConfigState({ TELEGRAM_BOT_TOKEN: '123:abc' }),
    { status: 'partial', missingVar: 'TELEGRAM_CHANNEL_ID' }
  );
  assert.deepEqual(
    getTelegramConfigState({ TELEGRAM_CHANNEL_ID: '-100123456' }),
    { status: 'partial', missingVar: 'TELEGRAM_BOT_TOKEN' }
  );
  assert.deepEqual(
    getTelegramConfigState({
      TELEGRAM_BOT_TOKEN: ' 123:abc ',
      TELEGRAM_CHANNEL_ID: ' -100123456 ',
    }),
    {
      status: 'ready',
      config: { botToken: '123:abc', channelId: '-100123456' },
    }
  );
  assert.deepEqual(
    getTelegramConfigState({
      TELEGRAM_BOT_TOKEN: '"123:abc"',
      TELEGRAM_CHANNEL_ID: "'@flashcloud_channel'",
    }),
    {
      status: 'ready',
      config: { botToken: '123:abc', channelId: '@flashcloud_channel' },
    }
  );
});

test('validateSupabaseSignedUploadUrl accepts Supabase signed links and blocks SSRF targets', () => {
  const valid = validateSupabaseSignedUploadUrl(
    'https://ioxuyyynzrmbepoylcew.supabase.co/storage/v1/object/sign/flashcloud-files/u1/test.png?token=abc123',
    { VITE_SUPABASE_URL: 'https://ioxuyyynzrmbepoylcew.supabase.co' }
  );
  assert.equal(valid.hostname, 'ioxuyyynzrmbepoylcew.supabase.co');

  assert.throws(
    () =>
      validateSupabaseSignedUploadUrl(
        'http://ioxuyyynzrmbepoylcew.supabase.co/storage/v1/object/sign/flashcloud-files/u1/test.png?token=abc123',
        {}
      ),
    /standard HTTPS/
  );
  assert.throws(
    () =>
      validateSupabaseSignedUploadUrl(
        'https://169.254.169.254/latest/meta-data/?token=abc',
        {}
      ),
    /not allowed/
  );
  assert.throws(
    () =>
      validateSupabaseSignedUploadUrl(
        'https://evil.example.com/storage/v1/object/sign/bucket/a.png?token=abc',
        {}
      ),
    /valid Supabase Storage host/
  );
  assert.throws(
    () =>
      validateSupabaseSignedUploadUrl(
        'https://otherproject.supabase.co/storage/v1/object/sign/bucket/a.png?token=abc',
        { VITE_SUPABASE_URL: 'https://ioxuyyynzrmbepoylcew.supabase.co' }
      ),
    /does not match the configured Supabase project host/
  );
  assert.throws(
    () =>
      validateSupabaseSignedUploadUrl(
        'https://ioxuyyynzrmbepoylcew.supabase.co/rest/v1/files?token=abc',
        {}
      ),
    /signed object link/
  );
});

test('normalizeTelegramChannelRef converts public links, private post links, usernames, and detects invite links', () => {
  assert.deepEqual(normalizeTelegramChannelRef('-1001987654321'), {
    kind: 'chat_id',
    chatId: '-1001987654321',
  });
  assert.deepEqual(normalizeTelegramChannelRef('@flashcloud_store'), {
    kind: 'chat_id',
    chatId: '@flashcloud_store',
  });
  assert.deepEqual(normalizeTelegramChannelRef('https://t.me/flashcloud_store'), {
    kind: 'chat_id',
    chatId: '@flashcloud_store',
  });
  assert.deepEqual(normalizeTelegramChannelRef('t.me/s/flashcloud_store/42'), {
    kind: 'chat_id',
    chatId: '@flashcloud_store',
  });
  assert.deepEqual(normalizeTelegramChannelRef('https://t.me/c/2145678901/19'), {
    kind: 'chat_id',
    chatId: '-1002145678901',
  });
  assert.deepEqual(normalizeTelegramChannelRef('2145678901'), {
    kind: 'chat_id',
    chatId: '-1002145678901',
  });
  assert.deepEqual(normalizeTelegramChannelRef('https://t.me/+AbCdEf12345'), {
    kind: 'invite_link',
  });
  assert.deepEqual(normalizeTelegramChannelRef('https://t.me/joinchat/AbCdEf12345'), {
    kind: 'invite_link',
  });
  assert.deepEqual(normalizeTelegramChannelRef('   '), {
    kind: 'invalid',
  });
});

test('encodeTelegramStorageKey and parseTelegramStorageKey round-trip valid Telegram references', () => {
  const key = encodeTelegramStorageKey(4821, 'BQACAgUAAxkBAAIBF2d1abc_XYZ-99');
  assert.equal(key, 'tg--4821--BQACAgUAAxkBAAIBF2d1abc_XYZ-99');
  assert.match(key, /^[a-zA-Z0-9_.-]{1,200}$/);

  assert.deepEqual(parseTelegramStorageKey(key), {
    messageId: 4821,
    fileId: 'BQACAgUAAxkBAAIBF2d1abc_XYZ-99',
  });

  // Regular disk storage keys should return null
  assert.equal(parseTelegramStorageKey('176399123-abcd-efgh.png'), null);
  assert.equal(parseTelegramStorageKey('tg--0--BQACAgUAAxk'), null);
  assert.equal(parseTelegramStorageKey('tg--123--../etc/passwd'), null);
});

test('sanitizeTelegramFilePath blocks traversal and protocol injection', () => {
  assert.equal(sanitizeTelegramFilePath('documents/file_42.png'), 'documents/file_42.png');
  assert.equal(sanitizeTelegramFilePath('../secret.txt'), null);
  assert.equal(sanitizeTelegramFilePath('/etc/passwd'), null);
  assert.equal(sanitizeTelegramFilePath('https://evil.example/a.png'), null);
  assert.equal(sanitizeTelegramFilePath(''), null);
});

test('sanitizeContentTypeForInline blocks active HTML/SVG inline execution', () => {
  assert.deepEqual(sanitizeContentTypeForInline('image/png'), {
    contentType: 'image/png',
    forceAttachment: false,
  });
  assert.deepEqual(sanitizeContentTypeForInline('text/html; charset=utf-8'), {
    contentType: 'application/octet-stream',
    forceAttachment: true,
  });
  assert.deepEqual(sanitizeContentTypeForInline('image/svg+xml'), {
    contentType: 'application/octet-stream',
    forceAttachment: true,
  });
});

test('formatTelegramCaption includes uploader username, email, phone, date, time and strips control characters', () => {
  const captionWithUser = formatTelegramCaption('user_123', 'photo\r\nname.png', {
    username: 'Hunter\nFlash',
    email: 'mail.hunterflash@gmail.com',
    phone: '+880 1711-223344',
    dateLabel: '26-11-2026',
    timeLabel: '5:40:23 PM',
  });
  assert.equal(
    captionWithUser,
    'Flash Cloud\nFile: photo name.png\nUsername: Hunter Flash\nEmail: mail.hunterflash@gmail.com\nPhone: +880 1711-223344\nDate: 26-11-2026\nTime: 5:40:23 PM'
  );

  const partialCaption = formatTelegramCaption('user_123', 'doc.pdf', {
    username: 'Hunter',
    email: '',
    phone: '',
  });
  assert.match(
    partialCaption,
    /^Flash Cloud\nFile: doc\.pdf\nUsername: Hunter\nEmail: N\/A\nPhone: N\/A\nDate: \d{2}-\d{2}-\d{4}\nTime: \d{1,2}:\d{2}:\d{2} (AM|PM)$/
  );

  const legacyCaption = formatTelegramCaption('user_123', 'photo\r\nname.png');
  assert.equal(legacyCaption, 'Flash Cloud\nFile: photo name.png\nOwner: user_123');
});

test('Telegram cache keys stay strictly confined and LRU pruning enforces maxBytes', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'flash-tg-cache-'));
  try {
    const fileId1 = 'BQACAgUAAxkBAAIBF2d1abc_XYZ-01';
    const fileId2 = 'BQACAgUAAxkBAAIBF2d1abc_XYZ-02';
    const fileId3 = 'BQACAgUAAxkBAAIBF2d1abc_XYZ-03';

    assert.match(getTelegramCacheKey(fileId1), /^[a-f0-9]{64}$/);
    assert.equal(resolveTelegramCachePath('../bad', tmpRoot), null);
    const p1 = resolveTelegramCachePath(fileId1, tmpRoot);
    assert.ok(p1 && p1.startsWith(tmpRoot + path.sep));

    const src1 = path.join(tmpRoot, 'src1.bin');
    const src2 = path.join(tmpRoot, 'src2.bin');
    const src3 = path.join(tmpRoot, 'src3.bin');
    fs.writeFileSync(src1, Buffer.alloc(1024, 1));
    fs.writeFileSync(src2, Buffer.alloc(1024, 2));
    fs.writeFileSync(src3, Buffer.alloc(1024, 3));

    assert.equal(await seedTelegramCacheFromFile(fileId1, src1, tmpRoot), true);
    assert.equal(await seedTelegramCacheFromFile(fileId2, src2, tmpRoot), true);
    assert.equal(await seedTelegramCacheFromFile(fileId3, src3, tmpRoot), true);

    const p2 = resolveTelegramCachePath(fileId2, tmpRoot)!;
    const p3 = resolveTelegramCachePath(fileId3, tmpRoot)!;
    // Set distinct mtimes: fileId1 oldest, fileId3 newest
    const now = Date.now() / 1000;
    fs.utimesSync(p1!, now - 30, now - 30);
    fs.utimesSync(p2, now - 20, now - 20);
    fs.utimesSync(p3, now - 10, now - 10);

    await pruneTelegramCache(tmpRoot, 2048);
    assert.equal(fs.existsSync(p1!), false);
    assert.equal(fs.existsSync(p2), true);
    assert.equal(fs.existsSync(p3), true);

    await evictTelegramCacheEntry(fileId2, tmpRoot);
    assert.equal(fs.existsSync(p2), false);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('isMatchingEtagHeader matches exact, weak, and comma-separated ETags', () => {
  const tag = '"tg-BQACAgUAAxkBAAIBF2d1abc"';
  assert.equal(isMatchingEtagHeader(tag, tag), true);
  assert.equal(isMatchingEtagHeader(`W/${tag}`, tag), true);
  assert.equal(isMatchingEtagHeader(`"other", ${tag}`, tag), true);
  assert.equal(isMatchingEtagHeader('"different"', tag), false);
  assert.equal(isMatchingEtagHeader(undefined, tag), false);
});

test('encodeTelegramManifestKey and parseTelegramManifestKey round-trip valid tgm-- references', () => {
  const key = encodeTelegramManifestKey(9182, 'BQACAgUAAxkBAAIBF2d1manifest_XYZ-99');
  assert.equal(key, 'tgm--9182--BQACAgUAAxkBAAIBF2d1manifest_XYZ-99');
  assert.match(key, /^[a-zA-Z0-9_.-]{1,200}$/);
  assert.equal(isAnyTelegramStorageKey(key), true);
  assert.equal(parseTelegramStorageKey(key), null);
  assert.deepEqual(parseTelegramManifestKey(key), {
    messageId: 9182,
    fileId: 'BQACAgUAAxkBAAIBF2d1manifest_XYZ-99',
  });
  assert.equal(isAnyTelegramStorageKey('plain_local.mp4'), false);
});

test('parseByteRangeHeader handles full, open-ended, bounded, suffix, and unsatisfiable byte ranges', () => {
  assert.deepEqual(parseByteRangeHeader(undefined, 1000), {
    start: 0,
    end: 999,
    isPartial: false,
  });
  assert.deepEqual(parseByteRangeHeader('bytes=100-199', 1000), {
    start: 100,
    end: 199,
    isPartial: true,
  });
  assert.deepEqual(parseByteRangeHeader('bytes=500-', 1000), {
    start: 500,
    end: 999,
    isPartial: true,
  });
  assert.deepEqual(parseByteRangeHeader('bytes=800-9999', 1000), {
    start: 800,
    end: 999,
    isPartial: true,
  });
  assert.deepEqual(parseByteRangeHeader('bytes=-250', 1000), {
    start: 750,
    end: 999,
    isPartial: true,
  });
  assert.equal(parseByteRangeHeader('bytes=1000-', 1000), 'unsatisfiable');
  assert.equal(parseByteRangeHeader('bytes=500-400', 1000), 'unsatisfiable');
  assert.equal(parseByteRangeHeader('bytes=-0', 1000), 'unsatisfiable');
  assert.equal(parseByteRangeHeader('bytes=-', 1000), 'unsatisfiable');
});

test('Express chunk ceiling aligns safely with Telegram 20 MB getFile download ceiling', () => {
  assert.equal(TELEGRAM_DIRECT_PART_MAX_BYTES, TELEGRAM_GET_FILE_MAX_BYTES);
  const caps = getExpressUploadCapabilities();
  assert.deepEqual(caps, {
    runtime: 'express',
    maxDirectPartBytes: 20 * 1000 * 1000,
    recommendedLargeChunkBytes: 20 * 1000 * 1000,
    largeChunkThresholdBytes: 20 * 1000 * 1000,
  });
  assert.ok(caps.maxDirectPartBytes <= TELEGRAM_GET_FILE_MAX_BYTES);
});
