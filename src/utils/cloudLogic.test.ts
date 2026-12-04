import assert from 'node:assert/strict';
import test from 'node:test';
import type { CloudFile, CloudFolder, UserProfile } from '../types/cloud';
import {
  DEFAULT_SERVERLESS_UPLOAD_CAPABILITIES,
  EXPRESS_UPLOAD_CAPABILITIES,
  MAX_UPLOAD_FILE_BYTES,
  TELEGRAM_DIRECT_PART_BYTES,
  TELEGRAM_LARGE_PART_BYTES,
  UPLOAD_CHUNK_SIZE_BYTES,
  MOBILE_SWIPE_DRAWER_WIDTH_PX,
  USER_DELETED_MIGRATION_SQL,
  applyAdminRestoreToFilesState,
  applyUserPurgeToFilesState,
  buildAdminActivityFeed,
  buildGalleryThumbnailUrl,
  buildStorageUrl,
  buildTrashCleanupSummary,
  canBanTargetUser,
  canClaimUsername,
  canManageSubAdminRole,
  categorizeFile,
  clampPanOffset,
  clampZoomScale,
  classifySupabaseTableProbe,
  collectFolderSubtree,
  computeAdminUserSummaries,
  computeFocalZoomState,
  computeFolderStats,
  computePullDismissVisuals,
  computeRotatedMediaFrame,
  computeStorageGrowthSeries,
  computeSwipeDrawerAxisLock,
  computeSwipeDrawerOffsetPx,
  computeSwipeDrawerProgress,
  computeTwoFingerAngleDeg,
  computeTwoFingerRotationStep,
  computeUploadChunks,
  filterAdminBulkBanTargets,
  filterAdminDirectory,
  filterAdminUserItems,
  filterAndSearchItems,
  formatFileSize,
  formatItemCount,
  formatShortDate,
  generateLockerSalt,
  hashLockerPin,
  hashUsernameKey,
  isActiveSubAdmin,
  isAdminUser,
  isFlashCloudVercelPreviewOrigin,
  isMissingAdminSchemaError,
  isMissingUserDeletedSchemaError,
  isSchemaOrRlsErrorMessage,
  isSuperAdminEmail,
  normalizeAngleDeltaDeg,
  normalizeTelegramUploadCapabilities,
  normalizeUsername,
  parsePendingOAuthDraft,
  parseUploadServerResponse,
  resolveCanonicalOAuthRedirect,
  resolveCarouselPagerSlots,
  resolvePreviewCarouselFiles,
  resolveRecentItems,
  resolveTargetSlideDirection,
  resolveTelegramUploadPlan,
  sanitizeId,
  serializePendingOAuthDraft,
  shouldDismissVerticalSwipe,
  shouldIgnoreSwipeStartTarget,
  shouldOpenSwipeDrawerOnRelease,
  snapRotationToQuarterTurn,
  validateLoginProfile,
  verifyAdminPortalPinUnlock,
} from './cloudLogic';

test('categorizeFile classifies images, videos, audio, documents, and other', () => {
  assert.equal(categorizeFile('image/png', 'photo.png'), 'image');
  assert.equal(categorizeFile('video/mp4', 'clip.mp4'), 'video');
  assert.equal(categorizeFile('audio/mpeg', 'track.mp3'), 'audio');
  assert.equal(categorizeFile('application/pdf', 'invoice.pdf'), 'document');
  assert.equal(categorizeFile('application/octet-stream', 'backup.zip'), 'other');
  // Fallback via extension
  assert.equal(categorizeFile('', 'vacation.WEBP'), 'image');
  assert.equal(categorizeFile('', 'mobile.jfif'), 'image');
  assert.equal(categorizeFile('', 'iphone.heic'), 'image');
  assert.equal(categorizeFile('', 'vlog.mov'), 'video');
});

test('formatFileSize and formatItemCount format cleanly', () => {
  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(1536), '1.50 KB');
  assert.equal(formatFileSize(10 * 1024 * 1024), '10.0 MB');
  assert.equal(formatItemCount(0), '00');
  assert.equal(formatItemCount(7), '07');
  assert.equal(formatItemCount(24), '24');
});

test('formatShortDate renders DD-MM-YYYY or fallback', () => {
  assert.equal(formatShortDate(0), '00-00-0000');
  const d = new Date(2026, 10, 5).getTime(); // Nov 5, 2026
  assert.equal(formatShortDate(d), '05-11-2026');
});

test('validateLoginProfile enforces non-empty username and valid phone', () => {
  const empty = validateLoginProfile('', '');
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.username);
  assert.ok(empty.errors.phone);

  const badPhone = validateLoginProfile('hunter', 'abc');
  assert.equal(badPhone.valid, false);
  assert.equal(badPhone.errors.username, undefined);
  assert.ok(badPhone.errors.phone);

  const ok = validateLoginProfile('Hunter Flash', '+880 1711-000111');
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.errors, {});
});

test('sanitizeId preserves safe alphanumeric/underscore/hyphen IDs', () => {
  assert.equal(sanitizeId('fold_123-abc'), 'fold_123-abc');
  assert.equal(sanitizeId('bad$id/here'), 'bad_id_here');
});

test('username normalization, hashing, and single-owner claim enforcement', async () => {
  assert.equal(normalizeUsername('  Hunter Flash '), 'hunter flash');
  const k1 = await hashUsernameKey('Hunter Flash');
  const k2 = await hashUsernameKey('  hunter flash  ');
  const k3 = await hashUsernameKey('Different User');
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.match(k1, /^uname_[a-f0-9]{40}$/);

  const registry: Record<string, string> = { [k1]: 'uid_account_1' };
  assert.equal(canClaimUsername(registry, k1, 'uid_account_1'), true);
  assert.equal(canClaimUsername(registry, k1, 'uid_account_2'), false);
  assert.equal(canClaimUsername(registry, k3, 'uid_account_2'), true);
});

const sampleFolders: CloudFolder[] = [
  {
    id: 'f1',
    ownerId: 'u1',
    name: 'Trip Photos',
    parentId: '',
    isFavorite: true,
    isTrashed: false,
    trashedAt: '',
    createdAtMs: 1000,
    updatedAtMs: 2000,
  },
  {
    id: 'f2',
    ownerId: 'u1',
    name: 'Old Archive',
    parentId: '',
    isFavorite: false,
    isTrashed: true,
    trashedAt: '2026-11-20T00:00:00Z',
    createdAtMs: 1500,
    updatedAtMs: 3000,
  },
];

const sampleFiles: CloudFile[] = [
  {
    id: 'img1',
    ownerId: 'u1',
    name: 'sunset.jpg',
    folderId: 'f1',
    mimeType: 'image/jpeg',
    category: 'image',
    sizeBytes: 204800,
    storageKey: 'sunset.jpg',
    isFavorite: true,
    isTrashed: false,
    trashedAt: '',
    createdAtMs: 4000,
    updatedAtMs: 4000,
  },
  {
    id: 'vid1',
    ownerId: 'u1',
    name: 'drone.mp4',
    folderId: '',
    mimeType: 'video/mp4',
    category: 'video',
    sizeBytes: 5120000,
    storageKey: 'drone.mp4',
    isFavorite: false,
    isTrashed: false,
    trashedAt: '',
    createdAtMs: 5000,
    updatedAtMs: 5000,
  },
  {
    id: 'doc1',
    ownerId: 'u1',
    name: 'receipt.pdf',
    folderId: '',
    mimeType: 'application/pdf',
    category: 'document',
    sizeBytes: 102400,
    storageKey: 'receipt.pdf',
    isFavorite: false,
    isTrashed: true,
    trashedAt: '2026-11-21T00:00:00Z',
    createdAtMs: 6000,
    updatedAtMs: 6000,
  },
];

test('computeFolderStats counts active child items and latest date', () => {
  const stats = computeFolderStats(sampleFolders[0], sampleFiles, sampleFolders);
  assert.equal(stats.totalItems, 1);
});

test('filterAndSearchItems separates gallery, files, trash, favourite, and search', () => {
  const gallery = filterAndSearchItems({
    section: 'gallery',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    folders: sampleFolders,
    files: sampleFiles,
  });
  assert.deepEqual(
    gallery.files.map((f) => f.id),
    ['vid1', 'img1']
  );

  const trash = filterAndSearchItems({
    section: 'trash',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    folders: sampleFolders,
    files: sampleFiles,
  });
  assert.deepEqual(
    trash.folders.map((f) => f.id),
    ['f2']
  );
  assert.deepEqual(
    trash.files.map((f) => f.id),
    ['doc1']
  );

  const fav = filterAndSearchItems({
    section: 'favourite',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    folders: sampleFolders,
    files: sampleFiles,
  });
  assert.deepEqual(
    fav.folders.map((f) => f.id),
    ['f1']
  );
  assert.deepEqual(
    fav.files.map((f) => f.id),
    ['img1']
  );

  const rootFilesView = filterAndSearchItems({
    section: 'files',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    folders: sampleFolders,
    files: sampleFiles,
  });
  assert.deepEqual(
    rootFilesView.folders.map((f) => f.id),
    ['f1']
  );
  assert.equal(rootFilesView.files.length, 0);

  const insideFolderView = filterAndSearchItems({
    section: 'files',
    activeFolderId: 'f1',
    searchQuery: '',
    galleryFilter: 'all',
    folders: sampleFolders,
    files: sampleFiles,
  });
  assert.deepEqual(
    insideFolderView.files.map((f) => f.id),
    ['img1']
  );

  const search = filterAndSearchItems({
    section: 'files',
    activeFolderId: '',
    searchQuery: 'sunset',
    galleryFilter: 'all',
    folders: sampleFolders,
    files: sampleFiles,
  });
  assert.equal(search.files.length, 1);
  assert.equal(search.files[0].id, 'img1');
});

test('buildStorageUrl formats inline and download URLs and preserves full-res downloads when previewUrl exists', () => {
  assert.equal(
    buildStorageUrl(sampleFiles[0], false),
    '/api/storage/u1/sunset.jpg'
  );
  assert.equal(
    buildStorageUrl(sampleFiles[0], true),
    '/api/storage/u1/sunset.jpg?download=1&name=sunset.jpg'
  );

  const uploadedWithPreview: CloudFile = {
    ...sampleFiles[0],
    storageKey: 'tg--12--BQACAgUAA',
    previewUrl: 'data:image/jpeg;base64,/9j/4AAQ',
  };
  assert.equal(
    buildStorageUrl(uploadedWithPreview, false),
    '/api/storage/u1/tg--12--BQACAgUAA?mime=image%2Fjpeg'
  );
  assert.equal(
    buildStorageUrl(uploadedWithPreview, true),
    '/api/storage/u1/tg--12--BQACAgUAA?download=1&name=sunset.jpg'
  );
  assert.equal(
    buildGalleryThumbnailUrl(uploadedWithPreview),
    '/api/storage/u1/tg--12--BQACAgUAA?mime=image%2Fjpeg'
  );

  const tgmManifestFile: CloudFile = {
    ...sampleFiles[0],
    mimeType: 'video/mp4',
    name: 'clip.mp4',
    storageKey: 'tgm--99--BQACAgUAA',
  };
  assert.equal(
    buildStorageUrl(tgmManifestFile, false),
    '/api/storage/u1/tgm--99--BQACAgUAA?mime=video%2Fmp4'
  );
  assert.equal(
    buildStorageUrl(tgmManifestFile, true),
    '/api/storage/u1/tgm--99--BQACAgUAA?download=1&name=clip.mp4'
  );
});

test('filterAndSearchItems sorts files by newest, oldest, largest, and smallest', () => {
  const newest = filterAndSearchItems({
    section: 'gallery',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    sortBy: 'newest',
    folders: sampleFolders,
    files: sampleFiles,
  });
  assert.deepEqual(
    newest.files.map((f) => f.id),
    ['vid1', 'img1']
  );

  const oldest = filterAndSearchItems({
    section: 'gallery',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    sortBy: 'oldest',
    folders: sampleFolders,
    files: sampleFiles,
  });
  assert.deepEqual(
    oldest.files.map((f) => f.id),
    ['img1', 'vid1']
  );

  const largest = filterAndSearchItems({
    section: 'gallery',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    sortBy: 'largest',
    folders: sampleFolders,
    files: sampleFiles,
  });
  assert.deepEqual(
    largest.files.map((f) => f.id),
    ['vid1', 'img1']
  );

  const smallest = filterAndSearchItems({
    section: 'gallery',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    sortBy: 'smallest',
    folders: sampleFolders,
    files: sampleFiles,
  });
  assert.deepEqual(
    smallest.files.map((f) => f.id),
    ['img1', 'vid1']
  );
});

test('parseUploadServerResponse parses valid JSON and classifies HTML/proxy failures', () => {
  const valid = parseUploadServerResponse(
    200,
    'application/json',
    JSON.stringify({
      storageKey: 'tg--12--BQACAgUAA',
      sizeBytes: 1024,
      mimeType: 'image/png',
      originalName: 'photo.png',
      storageProvider: 'telegram',
    })
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.storageKey, 'tg--12--BQACAgUAA');
    assert.equal(valid.data.storageProvider, 'telegram');
  }

  const warmup = parseUploadServerResponse(
    200,
    'text/html',
    '<!doctype html><html><head><title>Starting Server...</title></head></html>'
  );
  assert.equal(warmup.ok, false);
  if (!warmup.ok) {
    assert.equal(warmup.retryable, 'warmup');
  }

  const cookieCheck = parseUploadServerResponse(
    200,
    'text/html',
    '<!doctype html><html><head><title>Cookie check</title></head></html>'
  );
  assert.equal(cookieCheck.ok, false);
  if (!cookieCheck.ok) {
    assert.equal(cookieCheck.retryable, 'auth');
  }

  const spaHtml = parseUploadServerResponse(
    200,
    'text/html',
    '<!doctype html><html><head><title>Flash Cloud</title></head><body><div id="root"></div></body></html>'
  );
  assert.equal(spaHtml.ok, false);
  if (!spaHtml.ok) {
    assert.equal(spaHtml.retryable, 'spa_fallback');
  }

  const tooLarge = parseUploadServerResponse(413, 'text/html', '<html>413 Request Entity Too Large</html>');
  assert.equal(tooLarge.ok, false);
  if (!tooLarge.ok) {
    assert.equal(tooLarge.retryable, 'none');
    assert.match(tooLarge.message, /chunk limit/i);
  }
});

test('computeUploadChunks splits up to 100 MB files cleanly for 16 MB and 4 MB parts', () => {
  assert.equal(MAX_UPLOAD_FILE_BYTES, 100 * 1024 * 1024);
  assert.equal(UPLOAD_CHUNK_SIZE_BYTES, 16 * 1024 * 1024);
  assert.equal(TELEGRAM_DIRECT_PART_BYTES, 4 * 1000 * 1000);

  const chunks100Mb = computeUploadChunks(MAX_UPLOAD_FILE_BYTES, UPLOAD_CHUNK_SIZE_BYTES);
  assert.equal(chunks100Mb.length, 7);
  assert.deepEqual(chunks100Mb[0], { index: 0, start: 0, end: 16 * 1024 * 1024 });
  assert.deepEqual(chunks100Mb[6], {
    index: 6,
    start: 96 * 1024 * 1024,
    end: MAX_UPLOAD_FILE_BYTES,
  });

  const tgParts100Mb = computeUploadChunks(MAX_UPLOAD_FILE_BYTES, TELEGRAM_DIRECT_PART_BYTES);
  assert.equal(tgParts100Mb.length, 27);
  assert.equal(tgParts100Mb[26].end, MAX_UPLOAD_FILE_BYTES);

  const uneven = computeUploadChunks(40, 16);
  assert.deepEqual(uneven, [
    { index: 0, start: 0, end: 16 },
    { index: 1, start: 16, end: 32 },
    { index: 2, start: 32, end: 40 },
  ]);
});

test('resolveTelegramUploadPlan applies dynamic 4 MB / 20 MB hybrid chunking safely', () => {
  assert.deepEqual(resolveTelegramUploadPlan(2 * 1000 * 1000, EXPRESS_UPLOAD_CAPABILITIES), {
    mode: 'single',
    chunkSizeBytes: 2 * 1000 * 1000,
    concurrency: 1,
    chunkCount: 1,
  });

  // Between 4 MB and 20 MB uses 4 MB chunks even on Express
  assert.deepEqual(resolveTelegramUploadPlan(10 * 1000 * 1000, EXPRESS_UPLOAD_CAPABILITIES), {
    mode: 'chunk',
    chunkSizeBytes: TELEGRAM_DIRECT_PART_BYTES,
    concurrency: 3,
    chunkCount: 3,
  });
  assert.deepEqual(resolveTelegramUploadPlan(20 * 1000 * 1000, EXPRESS_UPLOAD_CAPABILITIES), {
    mode: 'chunk',
    chunkSizeBytes: TELEGRAM_DIRECT_PART_BYTES,
    concurrency: 4,
    chunkCount: 5,
  });

  // Above 20 MB on Express uses 20 MB chunks with up to 3 parallel workers
  assert.deepEqual(resolveTelegramUploadPlan(25 * 1000 * 1000, EXPRESS_UPLOAD_CAPABILITIES), {
    mode: 'chunk',
    chunkSizeBytes: TELEGRAM_LARGE_PART_BYTES,
    concurrency: 2,
    chunkCount: 2,
  });
  assert.deepEqual(resolveTelegramUploadPlan(MAX_UPLOAD_FILE_BYTES, EXPRESS_UPLOAD_CAPABILITIES), {
    mode: 'chunk',
    chunkSizeBytes: TELEGRAM_LARGE_PART_BYTES,
    concurrency: 3,
    chunkCount: 6,
  });

  // Above 20 MB on Vercel Serverless stays safely on 4 MB chunks
  assert.deepEqual(
    resolveTelegramUploadPlan(MAX_UPLOAD_FILE_BYTES, DEFAULT_SERVERLESS_UPLOAD_CAPABILITIES),
    {
      mode: 'chunk',
      chunkSizeBytes: TELEGRAM_DIRECT_PART_BYTES,
      concurrency: 4,
      chunkCount: 27,
    }
  );
  assert.deepEqual(resolveTelegramUploadPlan(MAX_UPLOAD_FILE_BYTES, null), {
    mode: 'chunk',
    chunkSizeBytes: TELEGRAM_DIRECT_PART_BYTES,
    concurrency: 4,
    chunkCount: 27,
  });

  // Capability sanitizer clamps excessive or malformed values
  assert.deepEqual(
    normalizeTelegramUploadCapabilities({
      runtime: 'express',
      maxDirectPartBytes: 999_999_999,
      recommendedLargeChunkBytes: 50_000_000,
    }),
    {
      runtime: 'express',
      maxDirectPartBytes: 20 * 1024 * 1024,
      recommendedLargeChunkBytes: 20 * 1024 * 1024,
      largeChunkThresholdBytes: 20 * 1000 * 1000,
    }
  );
  assert.deepEqual(normalizeTelegramUploadCapabilities('bad'), DEFAULT_SERVERLESS_UPLOAD_CAPABILITIES);
});

test('collectFolderSubtree gathers nested subfolders and descendant files cleanly', () => {
  const nestedFolders: CloudFolder[] = [
    ...sampleFolders,
    {
      id: 'sub1',
      ownerId: 'u1',
      name: 'Nested',
      parentId: 'f1',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      createdAtMs: 2500,
      updatedAtMs: 2500,
    },
    {
      id: 'sub2',
      ownerId: 'u1',
      name: 'Deep Nested',
      parentId: 'sub1',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      createdAtMs: 2600,
      updatedAtMs: 2600,
    },
  ];
  const nestedFiles: CloudFile[] = [
    ...sampleFiles,
    {
      ...sampleFiles[0],
      id: 'nested_file',
      folderId: 'sub2',
    },
  ];
  const subtree = collectFolderSubtree('f1', nestedFolders, nestedFiles);
  assert.deepEqual(subtree.folderIds, ['f1', 'sub1', 'sub2']);
  assert.deepEqual(
    subtree.files.map((f) => f.id),
    ['img1', 'nested_file']
  );
});

test('recordRecentItem deduplicates, moves latest to top, and resolveRecentItems caps at 4 active items', async () => {
  const { recordRecentItem, resolveRecentItems } = await import('./cloudLogic.ts');
  let refs = recordRecentItem([], 'file', 'img1', 12, 100);
  refs = recordRecentItem(refs, 'folder', 'f1', 12, 200);
  refs = recordRecentItem(refs, 'file', 'vid1', 12, 300);
  refs = recordRecentItem(refs, 'file', 'doc1', 12, 400); // trashed in sampleFiles -> skipped
  refs = recordRecentItem(refs, 'folder', 'f2', 12, 500); // trashed in sampleFolders -> skipped
  refs = recordRecentItem(refs, 'file', 'missing_id', 12, 600); // nonexistent -> skipped
  refs = recordRecentItem(refs, 'file', 'img1', 12, 700); // re-opened -> moves to top without duplicate

  assert.equal(refs[0]?.id, 'img1');
  assert.equal(refs.filter((r) => r.id === 'img1').length, 1);

  const extraFile1: CloudFile = {
    ...sampleFiles[0],
    id: 'extra_active_file_1',
    name: 'Extra Active 1.png',
    isTrashed: false,
  };
  const extraFile2: CloudFile = {
    ...sampleFiles[0],
    id: 'extra_active_file_2',
    name: 'Extra Active 2.png',
    isTrashed: false,
  };
  refs = recordRecentItem(refs, 'file', 'extra_active_file_1', 12, 800);
  refs = recordRecentItem(refs, 'file', 'extra_active_file_2', 12, 900);

  const resolved = resolveRecentItems(refs, sampleFolders, [...sampleFiles, extraFile1, extraFile2], 4);
  assert.equal(resolved.length, 4);
  assert.deepEqual(
    resolved.map((r) => `${r.kind}:${r.item.id}`),
    ['file:extra_active_file_2', 'file:extra_active_file_1', 'file:img1', 'file:vid1']
  );
});

test('validateLockerPin and PBKDF2 hash/verify enforce exact 6-character PIN without spaces', async () => {
  const { validateLockerPin, generateLockerSalt, hashLockerPin, verifyLockerPin } = await import(
    './cloudLogic.ts'
  );

  assert.ok(validateLockerPin('12345')); // too short
  assert.ok(validateLockerPin('1234567')); // too long
  assert.ok(validateLockerPin('ab 456')); // space disallowed
  assert.equal(validateLockerPin('secret'), null); // 6-char word valid
  assert.equal(validateLockerPin('908172'), null); // 6-digit PIN valid

  const salt = generateLockerSalt();
  assert.equal(salt.length, 32);
  const hash = await hashLockerPin('vault6', salt);
  assert.match(hash, /^pbkdf2\$[a-f0-9]{64}$/);
  assert.equal(await verifyLockerPin('vault6', salt, hash), true);
  assert.equal(await verifyLockerPin('wrong6', salt, hash), false);
});

test('Private Locker strictly isolates locked items from Files, Gallery, Favourite, Trash, Search, Stats, and Recent', async () => {
  const { resolveRecentItems, recordRecentItem } = await import('./cloudLogic.ts');

  const lockedFolder: CloudFolder = {
    id: 'locked_f1',
    ownerId: 'u1',
    name: 'Private Docs',
    parentId: '',
    isFavorite: true,
    isTrashed: false,
    trashedAt: '',
    isLocked: true,
    createdAtMs: 7000,
    updatedAtMs: 7000,
  };
  const lockedFileInLockedFolder: CloudFile = {
    ...sampleFiles[0],
    id: 'locked_img1',
    name: 'secret-photo.jpg',
    folderId: 'locked_f1',
    isLocked: true,
    isFavorite: true,
    createdAtMs: 8000,
    updatedAtMs: 8000,
  };
  const lockedFileInPublicFolder: CloudFile = {
    ...sampleFiles[0],
    id: 'locked_img2',
    name: 'secret-in-trip.jpg',
    folderId: 'f1',
    isLocked: true,
    createdAtMs: 9000,
    updatedAtMs: 9000,
  };

  const foldersWithLocker = [...sampleFolders, lockedFolder];
  const filesWithLocker = [...sampleFiles, lockedFileInLockedFolder, lockedFileInPublicFolder];

  // Unlocked folder stats must ignore locked child files
  const publicStats = computeFolderStats(sampleFolders[0], filesWithLocker, foldersWithLocker);
  assert.equal(publicStats.totalItems, 1);

  // Public sections never leak locked items even under global search or favourite
  for (const sec of ['files', 'gallery', 'favourite', 'trash'] as const) {
    const res = filterAndSearchItems({
      section: sec,
      activeFolderId: sec === 'files' ? 'f1' : '',
      searchQuery: '',
      galleryFilter: 'all',
      folders: foldersWithLocker,
      files: filesWithLocker,
    });
    assert.equal(res.folders.some((f) => f.isLocked), false);
    assert.equal(res.files.some((f) => f.isLocked), false);

    const searchRes = filterAndSearchItems({
      section: sec,
      activeFolderId: '',
      searchQuery: 'secret',
      galleryFilter: 'all',
      folders: foldersWithLocker,
      files: filesWithLocker,
    });
    assert.equal(searchRes.folders.length, 0);
    assert.equal(searchRes.files.length, 0);
  }

  // Recent list excludes locked items
  let refs = recordRecentItem([], 'folder', 'locked_f1', 12, 100);
  refs = recordRecentItem(refs, 'file', 'locked_img1', 12, 200);
  refs = recordRecentItem(refs, 'file', 'img1', 12, 300);
  const recent = resolveRecentItems(refs, foldersWithLocker, filesWithLocker, 4);
  assert.deepEqual(
    recent.map((r) => r.item.id),
    ['img1']
  );

  // Locker section returns nothing unless lockerUnlocked === true
  const sealedLocker = filterAndSearchItems({
    section: 'locker',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    lockerUnlocked: false,
    folders: foldersWithLocker,
    files: filesWithLocker,
  });
  assert.equal(sealedLocker.folders.length, 0);
  assert.equal(sealedLocker.files.length, 0);

  // When unlocked, Locker root displays locked folder AND locked file whose parent folder is unlocked
  const unlockedRoot = filterAndSearchItems({
    section: 'locker',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    lockerUnlocked: true,
    folders: foldersWithLocker,
    files: filesWithLocker,
  });
  assert.deepEqual(
    unlockedRoot.folders.map((f) => f.id),
    ['locked_f1']
  );
  assert.deepEqual(
    unlockedRoot.files.map((f) => f.id),
    ['locked_img2']
  );

  // Inside unlocked locked_f1 displays its locked children
  const insideLockedFolder = filterAndSearchItems({
    section: 'locker',
    activeFolderId: 'locked_f1',
    searchQuery: '',
    galleryFilter: 'all',
    lockerUnlocked: true,
    folders: foldersWithLocker,
    files: filesWithLocker,
  });
  assert.deepEqual(
    insideLockedFolder.files.map((f) => f.id),
    ['locked_img1']
  );
});

test('Developer Portal unlock PIN (Htfc!A) authorizes only verified developer email', async () => {
  const { isDeveloperPortalUnlockPin } = await import('./cloudLogic.ts');

  assert.equal(isDeveloperPortalUnlockPin('Htfc!A', 'mail.hunterflash@gmail.com', true), true);
  assert.equal(isDeveloperPortalUnlockPin('Htfc!A', 'Mail.HunterFlash@gmail.com', true), true);
  assert.equal(isDeveloperPortalUnlockPin('Htfc!A', 'mail.hunterflash@gmail.com', false), false);
  assert.equal(isDeveloperPortalUnlockPin('Htfc!A', 'otheruser@gmail.com', true), false);
  assert.equal(isDeveloperPortalUnlockPin('htfc!a', 'mail.hunterflash@gmail.com', true), false);
  assert.equal(isDeveloperPortalUnlockPin('123456', 'mail.hunterflash@gmail.com', true), false);
});

test('Developer Portal computes GB/TB storage, filters users, and exposes Locker + Drive folders', async () => {
  const { computeAdminUserSummaries, filterAdminDirectory, filterAdminUserItems } = await import(
    './cloudLogic.ts'
  );

  const users = [
    {
      uid: 'u1',
      username: 'alpha_user',
      email: 'alpha@gmail.com',
      phone: '+8801700000001',
      photoURL: '',
      isBanned: false,
      createdAtMs: 1000,
    },
    {
      uid: 'u2',
      username: 'beta_banned',
      email: 'beta@gmail.com',
      phone: '+8801700000002',
      photoURL: '',
      isBanned: true,
      bannedAt: '2026-11-26T00:00:00Z',
      createdAtMs: 2000,
    },
  ];

  const adminTestFolders: CloudFolder[] = [
    ...sampleFolders,
    {
      id: 'u1_locker_fld',
      ownerId: 'u1',
      name: 'Secret Vault',
      parentId: '',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: true,
      createdAtMs: 7000,
      updatedAtMs: 7000,
    },
  ];

  const twoTbBytes = 2 * 1024 * 1024 * 1024 * 1024;
  const adminTestFiles: CloudFile[] = [
    ...sampleFiles,
    {
      ...sampleFiles[0],
      id: 'u1_locker_file',
      folderId: 'u1_locker_fld',
      name: 'private-id.png',
      sizeBytes: 10 * 1024 * 1024,
      isLocked: true,
    },
    {
      ...sampleFiles[0],
      id: 'u2_tb_file',
      ownerId: 'u2',
      folderId: '',
      name: 'archive-2tb.tar',
      sizeBytes: twoTbBytes,
      isLocked: false,
    },
  ];

  const summaries = computeAdminUserSummaries(users, adminTestFolders, adminTestFiles);
  assert.equal(summaries.length, 2);

  const u1Summary = summaries.find((s) => s.user.uid === 'u1')!;
  assert.equal(u1Summary.lockedFiles, 1);
  assert.equal(u1Summary.lockedFolders, 1);
  assert.equal(u1Summary.totalFiles, 4);

  const u2Summary = summaries.find((s) => s.user.uid === 'u2')!;
  assert.equal(u2Summary.storageLabel, '2.00 TB');

  const onlyBanned = filterAdminDirectory(summaries, {
    searchQuery: '01700000002',
    statusFilter: 'banned',
    sortBy: 'storage_desc',
  });
  assert.deepEqual(
    onlyBanned.map((s) => s.user.uid),
    ['u2']
  );

  // Admin inspecting u1 with scope='all' sees Drive AND Locker root folders
  const u1AllRoot = filterAdminUserItems({
    ownerId: 'u1',
    scope: 'all',
    activeFolderId: '',
    searchQuery: '',
    folders: adminTestFolders,
    files: adminTestFiles,
  });
  assert.equal(u1AllRoot.folders.some((f) => f.id === 'u1_locker_fld'), true);
  assert.equal(u1AllRoot.folders.some((f) => f.id === 'f1'), true);

  // Descending into u1_locker_fld reveals locked file
  const insideLocker = filterAdminUserItems({
    ownerId: 'u1',
    scope: 'all',
    activeFolderId: 'u1_locker_fld',
    searchQuery: '',
    folders: adminTestFolders,
    files: adminTestFiles,
  });
  assert.deepEqual(
    insideLocker.files.map((f) => f.id),
    ['u1_locker_file']
  );
});

test('computePlatformStorageBreakdown and buildAdminUsersCsv aggregate Drive, Locker, Trash, and escape CSV cleanly', async () => {
  const {
    computePlatformStorageBreakdown,
    computeAdminUserSummaries,
    buildAdminUsersCsv,
  } = await import('./cloudLogic.ts');

  const mixedFiles: CloudFile[] = [
    ...sampleFiles,
    {
      ...sampleFiles[0],
      id: 'locked_doc',
      name: 'passport.pdf',
      category: 'document',
      sizeBytes: 512000,
      isLocked: true,
      isTrashed: false,
    },
  ];

  const breakdown = computePlatformStorageBreakdown(mixedFiles);
  assert.equal(breakdown.driveBytes, 204800 + 5120000);
  assert.equal(breakdown.lockerBytes, 512000);
  assert.equal(breakdown.trashBytes, 102400);
  assert.equal(breakdown.totalBytes, 204800 + 5120000 + 512000 + 102400);
  assert.equal(breakdown.byCategory.image.count, 1);
  assert.equal(breakdown.byCategory.video.count, 1);
  assert.equal(breakdown.byCategory.document.count, 2);

  const users = [
    {
      uid: 'u1',
      username: 'Hunter, "Pro"',
      email: 'u1@gmail.com',
      phone: '+8801700000000',
      photoURL: '',
      isBanned: false,
      createdAtMs: 1000,
    },
  ];
  const summaries = computeAdminUserSummaries(users, sampleFolders, mixedFiles);
  const csv = buildAdminUsersCsv(summaries);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('UID,Username,Email,Phone,Status'));
  assert.ok(lines[1].includes('"Hunter, ""Pro"""'));
  assert.ok(lines[1].includes('u1@gmail.com'));
  assert.ok(lines[1].includes(',Active,'));
});

test('resolveFirebaseClientConfig preserves default AI Studio config and applies clean VITE_FIREBASE_* overrides', async () => {
  const { resolveFirebaseClientConfig } = await import('./cloudLogic.ts');

  const base = {
    projectId: 'gen-lang-client-0312293048',
    appId: '1:125:web:abc',
    apiKey: 'AIzaBaseKey',
    authDomain: 'gen-lang-client-0312293048.firebaseapp.com',
    storageBucket: 'gen-lang-client-0312293048.firebasestorage.app',
    messagingSenderId: '125',
    firestoreDatabaseId: 'ai-studio-db',
  };

  // Blank overrides fall back to base config without breaking defaults
  const fallback = resolveFirebaseClientConfig(base, {
    VITE_FIREBASE_PROJECT_ID: '   ',
    VITE_FIREBASE_API_KEY: '',
  });
  assert.deepEqual(fallback, {
    ...base,
    measurementId: '',
  });

  // Switching projectId without explicit authDomain auto-derives <projectId>.firebaseapp.com
  const customProject = resolveFirebaseClientConfig(base, {
    VITE_FIREBASE_PROJECT_ID: 'my-vercel-flashcloud',
    VITE_FIREBASE_API_KEY: 'AIzaCustomKey',
    VITE_FIREBASE_APP_ID: '1:999:web:xyz',
    VITE_FIREBASE_DATABASE_ID: '(default)',
  });
  assert.equal(customProject.projectId, 'my-vercel-flashcloud');
  assert.equal(customProject.authDomain, 'my-vercel-flashcloud.firebaseapp.com');
  assert.equal(customProject.apiKey, 'AIzaCustomKey');
  assert.equal(customProject.appId, '1:999:web:xyz');
  assert.equal(customProject.firestoreDatabaseId, '(default)');

  // Explicit authDomain override wins
  const explicitDomain = resolveFirebaseClientConfig(base, {
    VITE_FIREBASE_PROJECT_ID: 'my-vercel-flashcloud',
    VITE_FIREBASE_AUTH_DOMAIN: 'auth.flashcloud.example.com',
  });
  assert.equal(explicitDomain.authDomain, 'auth.flashcloud.example.com');
});

test('formatGoogleAuthError translates unauthorized-domain and common auth failures clearly', async () => {
  const { formatGoogleAuthError } = await import('./cloudLogic.ts');

  const domainErr = formatGoogleAuthError(
    { code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' },
    { hostname: 'flashcloud-lake.vercel.app', projectId: 'gen-lang-client-0312293048' }
  );
  assert.equal(domainErr.code, 'auth/unauthorized-domain');
  assert.equal(domainErr.unauthorizedDomain, 'flashcloud-lake.vercel.app');
  assert.equal(domainErr.firebaseProjectId, 'gen-lang-client-0312293048');
  assert.match(domainErr.message, /flashcloud-lake\.vercel\.app/);

  const popupClosed = formatGoogleAuthError(
    new Error('Firebase: Error (auth/popup-closed-by-user).')
  );
  assert.equal(popupClosed.code, 'auth/popup-closed-by-user');
  assert.match(popupClosed.message, /closed/i);

  const popupBlocked = formatGoogleAuthError({ code: 'auth/popup-blocked' });
  assert.equal(popupBlocked.code, 'auth/popup-blocked');
  assert.match(popupBlocked.message, /blocked/i);
});

test('buildStorageUrl uses Supabase signedUrl when present and resolves Supabase env config cleanly', async () => {
  const { resolveSupabaseClientConfig, formatSupabaseAuthError } = await import('./cloudLogic.ts');

  const supabaseFile: CloudFile = {
    ...sampleFiles[0],
    storageKey: '1732752000_abc_sunset.jpg',
    signedUrl: 'https://xyz.supabase.co/storage/v1/object/sign/flashcloud-files/u1/sunset.jpg?token=tok123',
  };
  assert.equal(
    buildStorageUrl(supabaseFile, false),
    'https://xyz.supabase.co/storage/v1/object/sign/flashcloud-files/u1/sunset.jpg?token=tok123'
  );
  assert.equal(
    buildStorageUrl(supabaseFile, true),
    'https://xyz.supabase.co/storage/v1/object/sign/flashcloud-files/u1/sunset.jpg?token=tok123&download=sunset.jpg'
  );

  const missing = resolveSupabaseClientConfig({});
  assert.equal(missing.configured, false);
  assert.equal(missing.storageBucket, 'flashcloud-files');

  const valid = resolveSupabaseClientConfig({
    VITE_SUPABASE_URL: 'https://demo.supabase.co/',
    VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.demo',
  });
  assert.equal(valid.configured, true);
  assert.equal(valid.url, 'https://demo.supabase.co');

  const redirectErr = formatSupabaseAuthError(
    { message: 'Requested path is invalid or redirect URL not allowed' },
    { origin: 'https://flashcloud-lake.vercel.app' }
  );
  assert.equal(redirectErr.code, 'supabase/redirect-url-not-allowed');
  assert.equal(redirectErr.currentOrigin, 'https://flashcloud-lake.vercel.app/**');
  assert.ok(redirectErr.setupHint);

  // Handles Vercel Supabase integration aliases, quoted values, and publishable keys
  const vercelAlias = resolveSupabaseClientConfig({
    NEXT_PUBLIC_SUPABASE_URL: '"demo-project.supabase.co/"',
    VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY: "'sb_publishable_demo_key_123'",
  });
  assert.equal(vercelAlias.configured, true);
  assert.equal(vercelAlias.hasUrl, true);
  assert.equal(vercelAlias.hasKey, true);
  assert.equal(vercelAlias.url, 'https://demo-project.supabase.co');
  assert.equal(vercelAlias.anonKey, 'sb_publishable_demo_key_123');

  const unprefixed = resolveSupabaseClientConfig({
    SUPABASE_URL: 'https://abc123.supabase.co',
    SUPABASE_ANON_KEY: 'eyJ_anon_token',
    SUPABASE_STORAGE_BUCKET: 'custom-bucket',
  });
  assert.equal(unprefixed.configured, true);
  assert.equal(unprefixed.storageBucket, 'custom-bucket');

  const partialErr = formatSupabaseAuthError('Supabase keys missing.', {
    hasUrl: true,
    hasKey: false,
  });
  assert.equal(partialErr.code, 'supabase/missing-config');
  assert.match(partialErr.message, /Anon\/Publishable Key/i);
  assert.ok(partialErr.setupHint);

  const {
    extractSupabaseProjectRef,
    buildSupabaseDashboardLinks,
    classifySupabaseTableProbe,
  } = await import('./cloudLogic.ts');
  assert.equal(extractSupabaseProjectRef('https://ioxuyyynzrmbepoylcew.supabase.co'), 'ioxuyyynzrmbepoylcew');
  const links = buildSupabaseDashboardLinks('https://ioxuyyynzrmbepoylcew.supabase.co');
  assert.equal(links.sqlEditorUrl, 'https://supabase.com/dashboard/project/ioxuyyynzrmbepoylcew/sql/new');
  assert.equal(links.googleCallbackUrl, 'https://ioxuyyynzrmbepoylcew.supabase.co/auth/v1/callback');

  assert.equal(
    classifySupabaseTableProbe(404, '{"code":"PGRST205","message":"Could not find the table"}'),
    'missing'
  );
  assert.equal(classifySupabaseTableProbe(200, '[]'), 'ready');
  assert.equal(classifySupabaseTableProbe(401, '{"message":"JWT expired"}'), 'ready');
  assert.equal(classifySupabaseTableProbe(503, 'upstream error'), 'error');

  const schemaErr = formatSupabaseAuthError({
    message: "Could not find the table 'public.user_profiles' in the schema cache",
  });
  assert.equal(schemaErr.code, 'supabase/schema-missing');
  assert.ok(schemaErr.setupHint);

  const rlsErr = formatSupabaseAuthError({
    code: '42501',
    message: 'new row violates row-level security policy for table "user_profiles"',
  });
  assert.equal(rlsErr.code, 'supabase/rls-policy-error');
  assert.match(rlsErr.message, /Row-Level Security/i);
  assert.match(rlsErr.message, /user_profiles/);
  assert.ok(rlsErr.setupHint);

  const foldersRlsErr = formatSupabaseAuthError({
    code: '42501',
    message: 'new row violates row-level security policy for table "folders"',
  });
  assert.equal(foldersRlsErr.code, 'supabase/rls-policy-error');
  assert.match(foldersRlsErr.message, /Row-Level Security/i);
  assert.match(foldersRlsErr.message, /folders/);
});

test('toggleIdInSet, pruneSelectedIds, and buildBulkDeletePlan handle multi-select without duplicate deletions', async () => {
  const { toggleIdInSet, pruneSelectedIds, buildBulkDeletePlan } = await import('./cloudLogic.ts');

  const initial = new Set<string>(['a', 'b']);
  const added = toggleIdInSet(initial, 'c');
  assert.deepEqual([...added].sort(), ['a', 'b', 'c']);
  assert.deepEqual([...initial].sort(), ['a', 'b']);

  const removed = toggleIdInSet(added, 'b');
  assert.deepEqual([...removed].sort(), ['a', 'c']);

  const pruned = pruneSelectedIds(new Set(['f1', 'f2', 'stale']), [{ id: 'f2' }, { id: 'f3' }]);
  assert.deepEqual([...pruned], ['f2']);

  // Build delete plan where child subfolder and child file are also selected alongside parent folder
  const treeFolders: CloudFolder[] = [
    { ...sampleFolders[0], id: 'parent', parentId: '' },
    { ...sampleFolders[0], id: 'child', parentId: 'parent' },
    { ...sampleFolders[0], id: 'other', parentId: '' },
  ];
  const treeFiles: CloudFile[] = [
    { ...sampleFiles[0], id: 'file_in_child', folderId: 'child' },
    { ...sampleFiles[0], id: 'standalone_file', folderId: '' },
  ];

  const plan = buildBulkDeletePlan(
    [treeFolders[0], treeFolders[1]],
    treeFiles,
    treeFolders,
    treeFiles
  );
  assert.deepEqual(
    plan.foldersToDelete.map((entry) => entry.folder.id),
    ['parent']
  );
  assert.deepEqual(
    plan.foldersToDelete[0].subtreeFolderIds.sort(),
    ['child', 'parent']
  );
  assert.deepEqual(
    plan.standaloneFilesToDelete.map((f) => f.id),
    ['standalone_file']
  );
});

test('mergeUploadQueueFiles allows unlimited batch count and unlimited total size while enforcing 100 MB per-file limit', async () => {
  const {
    MAX_BATCH_UPLOAD_FILES,
    MAX_UPLOAD_FILE_BYTES,
    mergeUploadQueueFiles,
    computeBatchUploadProgress,
  } = await import('./cloudLogic.ts');

  assert.equal(MAX_BATCH_UPLOAD_FILES, Number.POSITIVE_INFINITY);

  const makeMockFile = (name: string, size: number, lastModified = 1000) =>
    ({ name, size, lastModified } as unknown as File);

  const initial = [makeMockFile('photo-1.jpg', 50 * 1024 * 1024, 1)];
  const incoming = [
    makeMockFile('photo-1.jpg', 50 * 1024 * 1024, 1), // duplicate
    makeMockFile('too-big.iso', MAX_UPLOAD_FILE_BYTES + 1, 2), // > 100 MB skipped
    ...Array.from({ length: 260 }, (_, idx) =>
      makeMockFile(`batch-${idx}.bin`, 20 * 1024 * 1024, idx + 10)
    ),
  ];

  const merged = mergeUploadQueueFiles(initial, incoming);
  assert.equal(merged.nextFiles.length, 261);
  assert.equal(merged.addedCount, 260);
  assert.equal(merged.skippedDuplicateCount, 1);
  assert.equal(merged.oversizedFiles.length, 1);
  assert.equal(merged.overflowCount, 0);

  // Combined batch exceeds 5 GiB even though each individual file is <= 100 MB
  const progress = computeBatchUploadProgress(merged.nextFiles, { 0: 100, 1: 50 });
  assert.equal(progress.totalFiles, 261);
  assert.equal(progress.completedFiles, 1);
  assert.ok(progress.totalBytes > 5 * 1024 * 1024 * 1024);
  assert.equal(progress.uploadedBytes, 60 * 1024 * 1024);

  // Explicit finite override remains respected if passed
  const capped = mergeUploadQueueFiles([], incoming.slice(2, 10), 3);
  assert.equal(capped.nextFiles.length, 3);
  assert.equal(capped.overflowCount, 5);
});

test('30-day persistent session snapshots strip PIN secrets, expire after 30 days, and classify invalid tokens vs network errors', async () => {
  const {
    PERSISTENT_SESSION_TTL_MS,
    buildPersistentSessionSnapshot,
    parsePersistentSessionSnapshot,
    isExplicitInvalidSessionError,
    hasPendingOAuthCallbackInUrl,
  } = await import('./cloudLogic.ts');

  assert.equal(PERSISTENT_SESSION_TTL_MS, 30 * 24 * 60 * 60 * 1000);

  const loginTime = 1_700_000_000_000;
  const snapshot = buildPersistentSessionSnapshot(
    {
      uid: 'user_abc',
      username: 'Hunter',
      email: 'hunter@gmail.com',
      phone: '+8801711',
      photoURL: 'https://example.com/p.jpg',
      lockerPinHash: 'secret_hash_should_not_persist',
      lockerPinSalt: 'secret_salt_should_not_persist',
    },
    { email: 'hunter@gmail.com', emailVerified: true, photoUrl: 'https://example.com/p.jpg' },
    loginTime
  );

  const serialized = JSON.stringify(snapshot);
  assert.equal(serialized.includes('secret_hash_should_not_persist'), false);
  assert.equal(serialized.includes('secret_salt_should_not_persist'), false);

  // Within 29 days -> valid
  const day29 = parsePersistentSessionSnapshot(serialized, loginTime + 29 * 24 * 60 * 60 * 1000);
  assert.equal(day29.expired, false);
  assert.equal(day29.snapshot?.uid, 'user_abc');

  // Updating snapshot keeps original signedInAtMs so 30-day TTL counts from sign-in
  const refreshed = buildPersistentSessionSnapshot(
    snapshot.profile,
    snapshot.authMeta,
    loginTime + 10 * 24 * 60 * 60 * 1000,
    day29.snapshot?.signedInAtMs
  );
  assert.equal(refreshed.signedInAtMs, loginTime);
  assert.equal(refreshed.expiresAtMs, loginTime + PERSISTENT_SESSION_TTL_MS);

  // At 30 days -> expired cleanly
  const day30 = parsePersistentSessionSnapshot(serialized, loginTime + PERSISTENT_SESSION_TTL_MS);
  assert.equal(day30.expired, true);
  assert.equal(day30.snapshot, null);

  // Network hiccups must NOT trigger forced sign-out; revoked refresh tokens DO
  assert.equal(isExplicitInvalidSessionError(new Error('Failed to fetch')), false);
  assert.equal(isExplicitInvalidSessionError(new Error('503 Service Unavailable')), false);
  assert.equal(isExplicitInvalidSessionError(new Error('invalid_grant: Invalid Refresh Token')), true);
  assert.equal(isExplicitInvalidSessionError({ code: 'refresh_token_not_found' }), true);

  assert.equal(hasPendingOAuthCallbackInUrl('?code=pkce_123', ''), true);
  assert.equal(hasPendingOAuthCallbackInUrl('?error=access_denied', ''), false);
  assert.equal(hasPendingOAuthCallbackInUrl('', '#access_token=abc'), true);
  assert.equal(hasPendingOAuthCallbackInUrl('', ''), false);
});

test('buildOAuthRedirectUrl normalizes valid custom http/https origins with trailing slash and rejects unsafe schemes', async () => {
  const { buildOAuthRedirectUrl, formatSupabaseAuthError } = await import('./cloudLogic.ts');

  assert.equal(
    buildOAuthRedirectUrl('https://cloud.mydomain.com'),
    'https://cloud.mydomain.com/'
  );
  assert.equal(
    buildOAuthRedirectUrl('https://cloud.mydomain.com/login?foo=1#bar'),
    'https://cloud.mydomain.com/'
  );
  assert.equal(buildOAuthRedirectUrl('http://localhost:3000'), 'http://localhost:3000/');
  assert.equal(buildOAuthRedirectUrl('javascript:alert(1)'), undefined);
  assert.equal(buildOAuthRedirectUrl(''), undefined);

  const pkceMismatch = formatSupabaseAuthError('both auth code and code verifier should be non-empty', {
    origin: 'https://cloud.mydomain.com',
  });
  assert.equal(pkceMismatch.code, 'supabase/redirect-url-not-allowed');
  assert.equal(pkceMismatch.currentOrigin, 'https://cloud.mydomain.com/**');
  assert.match(pkceMismatch.setupHint ?? '', /Site URL/i);
});

test('resolvePreviewCarouselFiles scopes Gallery, Locker, Trash, Favourite, Folder, and Recent fallback cleanly', async () => {
  const { resolvePreviewCarouselFiles, stepCarouselIndex } = await import('./cloudLogic.ts');

  const extraFolderFile: CloudFile = {
    ...sampleFiles[0],
    id: 'img2',
    name: 'sunrise.jpg',
    folderId: 'f1',
    isFavorite: false,
    isTrashed: false,
    createdAtMs: 4500,
    updatedAtMs: 4500,
  };
  const lockedFile: CloudFile = {
    ...sampleFiles[0],
    id: 'locked_secret',
    name: 'vault.jpg',
    folderId: 'locker_f1',
    isLocked: true,
    isFavorite: true,
    isTrashed: false,
    createdAtMs: 7000,
    updatedAtMs: 7000,
  };
  const allTestFiles = [...sampleFiles, extraFolderFile, lockedFile];

  // 1. Gallery context keeps Gallery photos/videos only
  const galleryVisible = filterAndSearchItems({
    section: 'gallery',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    folders: sampleFolders,
    files: allTestFiles,
  }).files;
  assert.deepEqual(
    resolvePreviewCarouselFiles(extraFolderFile, galleryVisible, allTestFiles, false).map((f) => f.id),
    ['vid1', 'img2', 'img1']
  );

  // 2. Folder context shows files inside that folder
  const folderVisible = filterAndSearchItems({
    section: 'files',
    activeFolderId: 'f1',
    searchQuery: '',
    galleryFilter: 'all',
    folders: sampleFolders,
    files: allTestFiles,
  }).files;
  assert.deepEqual(
    resolvePreviewCarouselFiles(sampleFiles[0], folderVisible, allTestFiles, false).map((f) => f.id),
    ['img2', 'img1']
  );

  // 3. Favourite context shows favourite non-locked files
  const favVisible = filterAndSearchItems({
    section: 'favourite',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    folders: sampleFolders,
    files: allTestFiles,
  }).files;
  assert.deepEqual(
    resolvePreviewCarouselFiles(sampleFiles[0], favVisible, allTestFiles, true).map((f) => f.id),
    ['img1']
  );

  // 4. Trash context shows trashed files
  const trashVisible = filterAndSearchItems({
    section: 'trash',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    folders: sampleFolders,
    files: allTestFiles,
  }).files;
  assert.deepEqual(
    resolvePreviewCarouselFiles(sampleFiles[2], trashVisible, allTestFiles, false).map((f) => f.id),
    ['doc1']
  );

  // 5. Recent-item fallback when active file is not in current visible context (e.g. viewing Files root)
  const fallbackFolderSiblings = resolvePreviewCarouselFiles(
    sampleFiles[0],
    [],
    allTestFiles,
    false
  );
  assert.deepEqual(
    fallbackFolderSiblings.map((f) => f.id),
    ['img2', 'img1']
  );

  // 6. Locked file never resolves when locker is sealed, and resolves when unlocked
  assert.deepEqual(resolvePreviewCarouselFiles(lockedFile, [lockedFile], allTestFiles, false), []);
  assert.deepEqual(
    resolvePreviewCarouselFiles(lockedFile, [lockedFile], allTestFiles, true).map((f) => f.id),
    ['locked_secret']
  );

  // 7. Carousel index stepping clamps cleanly at bounds
  assert.equal(stepCarouselIndex(0, -1, 3), 0);
  assert.equal(stepCarouselIndex(0, 1, 3), 1);
  assert.equal(stepCarouselIndex(2, 1, 3), 2);
  assert.equal(stepCarouselIndex(0, 1, 0), -1);
});

test('clampZoomScale, clampPanOffset, and computeFocalZoomState compute bounded focal zoom', () => {
  assert.equal(clampZoomScale(0.4), 1);
  assert.equal(clampZoomScale(6.5), 4);
  assert.equal(clampZoomScale(Number.NaN), 1);
  assert.equal(clampZoomScale(2.25), 2.25);

  assert.deepEqual(clampPanOffset(120, -80, 1, 800, 600), { x: 0, y: 0 });
  assert.deepEqual(clampPanOffset(600, -400, 2, 800, 600), { x: 400, y: -300 });

  // Double-tap 2x zoom centered 100px right of center shifts media -100px to keep point anchored
  const zoomed = computeFocalZoomState({
    currentScale: 1,
    currentPan: { x: 0, y: 0 },
    nextScale: 2,
    focalPointFromCenter: { x: 100, y: -50 },
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.equal(zoomed.scale, 2);
  assert.deepEqual(zoomed.pan, { x: -100, y: 50 });

  // Pinching/scrolling near 1x snaps cleanly back to 1x centered
  const reset = computeFocalZoomState({
    currentScale: 2,
    currentPan: { x: -100, y: 50 },
    nextScale: 1.01,
    focalPointFromCenter: { x: 0, y: 0 },
    viewportWidth: 800,
    viewportHeight: 600,
  });
  assert.equal(reset.scale, 1);
  assert.deepEqual(reset.pan, { x: 0, y: 0 });
});

test('resolveTargetSlideDirection and resolveCarouselPagerSlots resolve neighbors and multi-step dock jumps', () => {
  assert.equal(resolveTargetSlideDirection(1, 2), 1);
  assert.equal(resolveTargetSlideDirection(2, 0), -1);
  assert.equal(resolveTargetSlideDirection(1, 1), null);
  assert.equal(resolveTargetSlideDirection(-1, 2), null);

  const items: CloudFile[] = [
    { ...sampleFiles[0], id: 'p0', name: 'zero.jpg' },
    { ...sampleFiles[0], id: 'p1', name: 'one.jpg' },
    { ...sampleFiles[0], id: 'p2', name: 'two.jpg' },
    { ...sampleFiles[0], id: 'p3', name: 'three.jpg' },
  ];

  const startSlots = resolveCarouselPagerSlots(items, 0);
  assert.equal(startSlots.prevFile, null);
  assert.equal(startSlots.centerFile?.id, 'p0');
  assert.equal(startSlots.nextFile?.id, 'p1');

  const midSlots = resolveCarouselPagerSlots(items, 1);
  assert.equal(midSlots.prevFile?.id, 'p0');
  assert.equal(midSlots.centerFile?.id, 'p1');
  assert.equal(midSlots.nextFile?.id, 'p2');

  // Jumping from index 1 -> index 3 places p3 directly into nextFile slot for smooth forward slide
  const jumpForward = resolveCarouselPagerSlots(items, 1, {
    targetFile: items[3],
    direction: 1,
  });
  assert.equal(jumpForward.nextFile?.id, 'p3');
  assert.equal(jumpForward.centerFile?.id, 'p1');

  // Jumping backward from index 2 -> index 0 places p0 directly into prevFile slot
  const jumpBackward = resolveCarouselPagerSlots(items, 2, {
    targetFile: items[0],
    direction: -1,
  });
  assert.equal(jumpBackward.prevFile?.id, 'p0');
  assert.equal(jumpBackward.centerFile?.id, 'p2');
});

test('shouldDismissVerticalSwipe and computePullDismissVisuals evaluate downward pull-to-close thresholds', () => {
  // Upward swipe or tiny accidental jitter must not dismiss
  assert.equal(shouldDismissVerticalSwipe(-120, 100), false);
  assert.equal(shouldDismissVerticalSwipe(20, 200), false);
  assert.equal(shouldDismissVerticalSwipe(70, 500), false);

  // Deep pull or quick flick downward dismisses cleanly
  assert.equal(shouldDismissVerticalSwipe(110, 450), true);
  assert.equal(shouldDismissVerticalSwipe(55, 80), true);

  // Visual transform math stays centered at 0 and scales/dims smoothly when pulling down
  assert.deepEqual(computePullDismissVisuals(0), { pullY: 0, scale: 1, backdropOpacity: 1 });
  assert.deepEqual(computePullDismissVisuals(-40), { pullY: 0, scale: 1, backdropOpacity: 1 });
  const pulled = computePullDismissVisuals(210);
  assert.equal(pulled.pullY, 210);
  assert.ok(pulled.scale < 1 && pulled.scale >= 0.84);
  assert.ok(pulled.backdropOpacity < 1 && pulled.backdropOpacity >= 0.25);
});

test('computeRotatedMediaFrame swaps stage bounds on 90/270/450-deg turns to fit edge-to-edge without clipping', () => {
  assert.deepEqual(computeRotatedMediaFrame(1200, 800, 0), {
    width: 1200,
    height: 800,
    quarterTurn: false,
  });
  assert.deepEqual(computeRotatedMediaFrame(1200, 800, 90), {
    width: 800,
    height: 1200,
    quarterTurn: true,
  });
  assert.deepEqual(computeRotatedMediaFrame(1200, 800, 180), {
    width: 1200,
    height: 800,
    quarterTurn: false,
  });
  assert.deepEqual(computeRotatedMediaFrame(1200, 800, 270), {
    width: 800,
    height: 1200,
    quarterTurn: true,
  });
  assert.deepEqual(computeRotatedMediaFrame(390, 844, 450), {
    width: 844,
    height: 390,
    quarterTurn: true,
  });
});

test('two-finger touch rotation helpers handle wrap-around, deadzone, live twist, and 90-deg snap', () => {
  assert.equal(computeTwoFingerAngleDeg({ x: 0, y: 0 }, { x: 100, y: 0 }), 0);
  assert.equal(computeTwoFingerAngleDeg({ x: 0, y: 0 }, { x: 0, y: 100 }), 90);

  // Shortest-arc delta across the +175 -> -175 wrap boundary must be +10, not -350
  assert.equal(normalizeAngleDeltaDeg(-175 - 175), 10);
  assert.equal(normalizeAngleDeltaDeg(175 - -175), -10);

  // Small pinch jitter inside deadzone stays locked at current angle
  const jitter = computeTwoFingerRotationStep({
    prevAngleDeg: 0,
    nextAngleDeg: 4,
    cumulativeTwistDeg: 0,
    isRotationEngaged: false,
    currentRotationDeg: 90,
  });
  assert.equal(jitter.isRotationEngaged, false);
  assert.equal(jitter.nextRotationDeg, 90);

  // Crossing deadzone engages smoothly without a jump
  const engaged = computeTwoFingerRotationStep({
    prevAngleDeg: 4,
    nextAngleDeg: 10,
    cumulativeTwistDeg: jitter.cumulativeTwistDeg,
    isRotationEngaged: jitter.isRotationEngaged,
    currentRotationDeg: jitter.nextRotationDeg,
  });
  assert.equal(engaged.isRotationEngaged, true);
  assert.equal(engaged.nextRotationDeg, 94);

  // Subsequent twist tracks continuously across -180/+180
  const continued = computeTwoFingerRotationStep({
    prevAngleDeg: 175,
    nextAngleDeg: -175,
    cumulativeTwistDeg: 25,
    isRotationEngaged: true,
    currentRotationDeg: 132,
  });
  assert.equal(continued.nextRotationDeg, 142);

  // Finger lift snaps cleanly to nearest 90 degrees
  assert.equal(snapRotationToQuarterTurn(42), 0);
  assert.equal(snapRotationToQuarterTurn(52), 90);
  assert.equal(snapRotationToQuarterTurn(142), 180);
  assert.equal(snapRotationToQuarterTurn(-48), -90);
  assert.equal(snapRotationToQuarterTurn(-12), 0);
});

test('resolveCanonicalOAuthRedirect canonicalizes Vercel preview URLs to https://flash-cloud.vercel.app/ while preserving localhost and custom domains', () => {
  assert.equal(
    isFlashCloudVercelPreviewOrigin('https://flash-cloud-abc123-hunter.vercel.app'),
    true
  );
  assert.equal(isFlashCloudVercelPreviewOrigin('https://flash-cloud.vercel.app'), false);

  // Opening a Vercel preview deployment forces OAuth return to main production domain
  assert.deepEqual(
    resolveCanonicalOAuthRedirect('https://flash-cloud-9x8y7z-team.vercel.app'),
    {
      redirectTo: 'https://flash-cloud.vercel.app/',
      canonicalOrigin: 'https://flash-cloud.vercel.app',
      isPreviewOrigin: true,
    }
  );

  // VERCEL_ENV=preview + VERCEL_PROJECT_PRODUCTION_URL also canonicalizes arbitrary Vercel preview URLs
  assert.deepEqual(
    resolveCanonicalOAuthRedirect('https://flashcloud-git-feat-hunter.vercel.app', {
      publicSiteUrl: 'flash-cloud.vercel.app',
      vercelEnv: 'preview',
    }),
    {
      redirectTo: 'https://flash-cloud.vercel.app/',
      canonicalOrigin: 'https://flash-cloud.vercel.app',
      isPreviewOrigin: true,
    }
  );

  // Main production domain, custom domains, and localhost stay exact
  assert.deepEqual(resolveCanonicalOAuthRedirect('https://flash-cloud.vercel.app'), {
    redirectTo: 'https://flash-cloud.vercel.app/',
    canonicalOrigin: 'https://flash-cloud.vercel.app',
    isPreviewOrigin: false,
  });
  assert.deepEqual(resolveCanonicalOAuthRedirect('http://localhost:3000'), {
    redirectTo: 'http://localhost:3000/',
    canonicalOrigin: 'http://localhost:3000',
    isPreviewOrigin: false,
  });
});

test('serializePendingOAuthDraft and parsePendingOAuthDraft preserve signup draft within TTL and reject expired drafts', () => {
  const now = 1_700_000_000_000;
  const serialized = serializePendingOAuthDraft(
    { mode: 'signup', username: 'hunter_flash', phone: '+8801712345678' },
    now
  );
  assert.deepEqual(parsePendingOAuthDraft(serialized, now + 60_000), {
    mode: 'signup',
    username: 'hunter_flash',
    phone: '+8801712345678',
    savedAt: now,
  });
  assert.equal(parsePendingOAuthDraft(serialized, now + 11 * 60 * 1000), null);
  assert.equal(parsePendingOAuthDraft('{bad json', now), null);
  assert.equal(parsePendingOAuthDraft(null, now), null);
});

test('computeStorageGrowthSeries, buildAdminActivityFeed, buildTrashCleanupSummary, and filterAdminBulkBanTargets derive accurate console data', () => {
  const baseNow = Date.UTC(2026, 11, 2, 12, 0, 0);
  const dayMs = 24 * 60 * 60 * 1000;
  const users = [
    {
      uid: 'admin-1',
      username: 'hunteradmin',
      email: 'mail.hunterflash@gmail.com',
      phone: '',
      photoURL: '',
      isBanned: false,
      createdAtMs: baseNow - 20 * dayMs,
      updatedAtMs: baseNow - 20 * dayMs,
    },
    {
      uid: 'u-1',
      username: 'rahim',
      email: 'rahim@gmail.com',
      phone: '+8801711000000',
      photoURL: '',
      isBanned: false,
      createdAtMs: baseNow - 2 * dayMs,
      updatedAtMs: baseNow - 2 * dayMs,
    },
    {
      uid: 'u-2',
      username: 'karim',
      email: 'karim@gmail.com',
      phone: '',
      photoURL: '',
      isBanned: true,
      bannedAt: new Date(baseNow - 1 * dayMs).toISOString(),
      createdAtMs: baseNow - 10 * dayMs,
      updatedAtMs: baseNow - 1 * dayMs,
    },
  ];
  const folders = [
    {
      id: 'fld-1',
      ownerId: 'u-1',
      name: 'Secret Docs',
      parentId: '',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: true,
      createdAtMs: baseNow - 2 * dayMs,
      updatedAtMs: baseNow - 1 * dayMs,
    },
  ];
  const files: CloudFile[] = [
    {
      id: 'f-old',
      ownerId: 'u-1',
      name: 'baseline.jpg',
      folderId: '',
      mimeType: 'image/jpeg',
      category: 'image',
      sizeBytes: 1000,
      storageKey: 'tg--1',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: false,
      createdAtMs: baseNow - 15 * dayMs,
      updatedAtMs: baseNow - 15 * dayMs,
    },
    {
      id: 'f-recent',
      ownerId: 'u-1',
      name: 'vault-id.pdf',
      folderId: 'fld-1',
      mimeType: 'application/pdf',
      category: 'document',
      sizeBytes: 2500,
      storageKey: 'tg--2',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: true,
      createdAtMs: baseNow - 1 * dayMs,
      updatedAtMs: baseNow - 1 * dayMs,
    },
    {
      id: 'f-trash',
      ownerId: 'u-2',
      name: 'junk.mp4',
      folderId: '',
      mimeType: 'video/mp4',
      category: 'video',
      sizeBytes: 5000,
      storageKey: 'tg--3',
      isFavorite: false,
      isTrashed: true,
      trashedAt: new Date(baseNow).toISOString(),
      isLocked: false,
      createdAtMs: baseNow,
      updatedAtMs: baseNow,
    },
  ];

  const series = computeStorageGrowthSeries(files, users, 7, baseNow);
  assert.equal(series.length, 7);
  assert.equal(series[series.length - 1]?.uploadedCount, 1);
  assert.equal(series[series.length - 1]?.uploadedBytes, 5000);
  assert.equal(series[series.length - 1]?.cumulativeBytes, 8500);
  assert.equal(series[series.length - 3]?.newUsersCount, 1);

  const feed = buildAdminActivityFeed(users, folders, files, 20);
  assert.equal(feed[0]?.kind, 'file_trashed');
  assert.equal(feed.some((e) => e.kind === 'user_banned' && e.actorUid === 'u-2'), true);
  assert.equal(feed.some((e) => e.kind === 'locker_secured'), true);

  const trash = buildTrashCleanupSummary(files);
  assert.equal(trash.count, 1);
  assert.equal(trash.totalBytes, 5000);
  assert.equal(trash.affectedOwnerCount, 1);

  const selected = new Set(['admin-1', 'u-1', 'u-2']);
  const banTargets = filterAdminBulkBanTargets(users, selected, true);
  assert.deepEqual(
    banTargets.map((u) => u.uid),
    ['u-1']
  );
  const unbanTargets = filterAdminBulkBanTargets(users, selected, false);
  assert.deepEqual(
    unbanTargets.map((u) => u.uid),
    ['u-2']
  );
});

test('User-Purged Trash escalation hides files from all user views, exposes them in Admin Trash/Inspect, and Admin Restore returns them to active workspace', () => {
  const now = 1_750_000_000_000;
  const users = [
    {
      uid: 'u1',
      username: 'rahim',
      email: 'rahim@gmail.com',
      phone: '+8801711111111',
      photoURL: '',
      isBanned: false,
      createdAtMs: now - 50_000,
      updatedAtMs: now - 50_000,
    },
  ];
  const folders: CloudFolder[] = [
    {
      id: 'fld_trashed',
      ownerId: 'u1',
      name: 'Old Trip',
      parentId: '',
      isFavorite: false,
      isTrashed: true,
      trashedAt: new Date(now - 20_000).toISOString(),
      isLocked: false,
      createdAtMs: now - 40_000,
      updatedAtMs: now - 20_000,
    },
    {
      id: 'fld_active',
      ownerId: 'u1',
      name: 'Work Docs',
      parentId: '',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: false,
      createdAtMs: now - 40_000,
      updatedAtMs: now - 10_000,
    },
  ];
  const initialFiles: CloudFile[] = [
    {
      id: 'f_photo_trash',
      ownerId: 'u1',
      name: 'beach.jpg',
      folderId: '',
      mimeType: 'image/jpeg',
      category: 'image',
      sizeBytes: 4000,
      storageKey: 'tg--11',
      isFavorite: true,
      isTrashed: true,
      trashedAt: new Date(now - 10_000).toISOString(),
      isLocked: false,
      createdAtMs: now - 30_000,
      updatedAtMs: now - 10_000,
    },
    {
      id: 'f_nested_doc',
      ownerId: 'u1',
      name: 'ticket.pdf',
      folderId: 'fld_trashed',
      mimeType: 'application/pdf',
      category: 'document',
      sizeBytes: 8000,
      storageKey: 'tg--12',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: false,
      createdAtMs: now - 30_000,
      updatedAtMs: now - 20_000,
    },
    {
      id: 'f_active_doc',
      ownerId: 'u1',
      name: 'invoice.pdf',
      folderId: 'fld_active',
      mimeType: 'application/pdf',
      category: 'document',
      sizeBytes: 2000,
      storageKey: 'tg--13',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: false,
      createdAtMs: now - 25_000,
      updatedAtMs: now - 10_000,
    },
  ];

  // 1. User deletes single file forever + deletes trashed folder forever
  const afterSingle = applyUserPurgeToFilesState(initialFiles, new Set(['f_photo_trash']), {
    nowMs: now,
  });
  const afterFolderDelete = applyUserPurgeToFilesState(afterSingle, new Set(['f_nested_doc']), {
    unlinkFolderIds: new Set(['fld_trashed']),
    nowMs: now + 1000,
  });
  const remainingFolders = folders.filter((f) => f.id !== 'fld_trashed');

  const purgedPhoto = afterFolderDelete.find((f) => f.id === 'f_photo_trash')!;
  const purgedDoc = afterFolderDelete.find((f) => f.id === 'f_nested_doc')!;
  assert.equal(purgedPhoto.userDeleted, true);
  assert.equal(purgedPhoto.isTrashed, true);
  assert.equal(purgedPhoto.isFavorite, false);
  assert.equal(purgedDoc.userDeleted, true);
  assert.equal(purgedDoc.isTrashed, true);
  assert.equal(purgedDoc.folderId, '');

  // 2. Completely hidden from EVERY user view, search, recent, and preview carousel
  for (const section of ['files', 'gallery', 'favourite', 'locker', 'trash'] as const) {
    const res = filterAndSearchItems({
      section,
      activeFolderId: '',
      searchQuery: '',
      galleryFilter: 'all',
      sortBy: 'newest',
      lockerUnlocked: true,
      folders: remainingFolders,
      files: afterFolderDelete,
    });
    assert.equal(
      res.files.some((f) => f.id === 'f_photo_trash' || f.id === 'f_nested_doc'),
      false,
      `Purged files must be hidden in user section ${section}`
    );
  }
  const userSearchRes = filterAndSearchItems({
    section: 'files',
    activeFolderId: '',
    searchQuery: 'beach',
    galleryFilter: 'all',
    sortBy: 'newest',
    lockerUnlocked: true,
    folders: remainingFolders,
    files: afterFolderDelete,
  });
  assert.equal(userSearchRes.files.length, 0);

  const userRecents = resolveRecentItems(
    [
      { kind: 'file', id: 'f_photo_trash', openedAtMs: now },
      { kind: 'file', id: 'f_active_doc', openedAtMs: now - 1000 },
    ],
    remainingFolders,
    afterFolderDelete,
    4
  );
  assert.deepEqual(
    userRecents.map((r) => r.item.id),
    ['f_active_doc']
  );

  // User Preview carousel refuses userDeleted file; Admin Preview allows it
  assert.deepEqual(
    resolvePreviewCarouselFiles(purgedPhoto, afterFolderDelete, afterFolderDelete, true, false),
    []
  );
  assert.equal(
    resolvePreviewCarouselFiles(
      purgedPhoto,
      afterFolderDelete.filter((f) => f.isTrashed || f.userDeleted),
      afterFolderDelete,
      true,
      true
    ).length,
    2
  );
  assert.equal(
    resolvePreviewCarouselFiles(purgedPhoto, [], afterFolderDelete, true, true).length,
    2
  );

  // 3. Visible in Admin Trash summary, Admin Inspect Trash, and Admin Activity Feed
  const summary = buildTrashCleanupSummary(afterFolderDelete);
  assert.equal(summary.count, 2);
  assert.equal(summary.userPurgedCount, 2);
  assert.equal(summary.userPurgedBytes, 12000);

  const adminTrashInspect = filterAndSearchItems({
    section: 'trash',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    sortBy: 'newest',
    lockerUnlocked: true,
    includeUserDeleted: true,
    folders: remainingFolders,
    files: afterFolderDelete,
  });
  assert.deepEqual(
    adminTrashInspect.files.map((f) => f.id).sort(),
    ['f_nested_doc', 'f_photo_trash']
  );

  const adminUserTrash = filterAdminUserItems({
    ownerId: 'u1',
    scope: 'trash',
    activeFolderId: '',
    searchQuery: '',
    folders: remainingFolders,
    files: afterFolderDelete,
  });
  assert.equal(adminUserTrash.files.length, 2);

  const feed = buildAdminActivityFeed(users, remainingFolders, afterFolderDelete, 20);
  assert.equal(feed.some((e) => e.kind === 'file_user_purged' && e.file?.id === 'f_photo_trash'), true);
  assert.equal(feed.some((e) => e.kind === 'file_user_purged' && e.file?.id === 'f_nested_doc'), true);

  // 4. Admin restores both files back to user cleanly (orphaned non-media doc placed into Restored Files folder)
  const restoredFolderMap = new Map<string, string>([['u1', 'fld_restored']]);
  const foldersWithRestored: CloudFolder[] = [
    ...remainingFolders,
    {
      id: 'fld_restored',
      ownerId: 'u1',
      name: 'Restored Files',
      parentId: '',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: false,
      createdAtMs: now + 2000,
      updatedAtMs: now + 2000,
    },
  ];
  const afterRestore = applyAdminRestoreToFilesState(
    afterFolderDelete,
    new Set(['f_photo_trash', 'f_nested_doc']),
    foldersWithRestored,
    now + 2000,
    restoredFolderMap
  );
  const restoredPhoto = afterRestore.find((f) => f.id === 'f_photo_trash')!;
  const restoredDoc = afterRestore.find((f) => f.id === 'f_nested_doc')!;
  assert.equal(restoredPhoto.isTrashed, false);
  assert.equal(restoredPhoto.userDeleted, false);
  assert.equal(restoredPhoto.folderId, '');
  assert.equal(restoredDoc.isTrashed, false);
  assert.equal(restoredDoc.userDeleted, false);
  assert.equal(restoredDoc.folderId, 'fld_restored');

  // Visible to user again in Gallery & Restored Files folder!
  const restoredGallery = filterAndSearchItems({
    section: 'gallery',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    sortBy: 'newest',
    lockerUnlocked: false,
    folders: foldersWithRestored,
    files: afterRestore,
  });
  assert.deepEqual(
    restoredGallery.files.map((f) => f.id),
    ['f_photo_trash']
  );

  const restoredDocsFolderView = filterAndSearchItems({
    section: 'files',
    activeFolderId: 'fld_restored',
    searchQuery: '',
    galleryFilter: 'all',
    sortBy: 'newest',
    lockerUnlocked: false,
    folders: foldersWithRestored,
    files: afterRestore,
  });
  assert.deepEqual(
    restoredDocsFolderView.files.map((f) => f.id),
    ['f_nested_doc']
  );
});

test('mobile swipe drawer helpers lock axes, clamp live drag offsets, resolve release thresholds, and guard interactive targets', () => {
  // 1. Axis lock stays pending inside 14px slop
  assert.equal(computeSwipeDrawerAxisLock(10, 4, false), 'pending');
  assert.equal(computeSwipeDrawerAxisLock(-8, 10, true), 'pending');

  // Vertical scrolling locks strictly to vertical without triggering drawer
  assert.equal(computeSwipeDrawerAxisLock(6, 22, false), 'vertical');
  assert.equal(computeSwipeDrawerAxisLock(-5, -18, true), 'vertical');

  // Wrong-direction horizontal swipes ignore cleanly
  assert.equal(computeSwipeDrawerAxisLock(-28, 3, false), 'ignore');
  assert.equal(computeSwipeDrawerAxisLock(28, 3, true), 'ignore');

  // Valid horizontal open (left-to-right when closed) and close (right-to-left when open)
  assert.equal(computeSwipeDrawerAxisLock(24, 6, false), 'horizontal');
  assert.equal(computeSwipeDrawerAxisLock(-24, 6, true), 'horizontal');

  // 2. Offset & progress clamping across 0 .. 248px
  assert.equal(computeSwipeDrawerOffsetPx(-30, false), -MOBILE_SWIPE_DRAWER_WIDTH_PX);
  assert.equal(computeSwipeDrawerOffsetPx(100, false), -148);
  assert.equal(computeSwipeDrawerOffsetPx(400, false), 0);
  assert.equal(computeSwipeDrawerOffsetPx(50, true), 0);
  assert.equal(computeSwipeDrawerOffsetPx(-100, true), -100);
  assert.equal(computeSwipeDrawerOffsetPx(-400, true), -MOBILE_SWIPE_DRAWER_WIDTH_PX);

  assert.equal(computeSwipeDrawerProgress(-MOBILE_SWIPE_DRAWER_WIDTH_PX), 0);
  assert.equal(computeSwipeDrawerProgress(0), 1);
  assert.equal(computeSwipeDrawerProgress(-124), 0.5);

  // 3. Snap open/close threshold & flick velocity decisions
  // Slow drag from closed below 32% cancels back closed; >= 32% opens
  assert.equal(
    shouldOpenSwipeDrawerOnRelease({ isOpen: false, offsetPx: -200, velocityPxMs: 0.05 }),
    false
  );
  assert.equal(
    shouldOpenSwipeDrawerOnRelease({ isOpen: false, offsetPx: -150, velocityPxMs: 0.05 }),
    true
  );
  // Fast rightward flick opens even at small distance
  assert.equal(
    shouldOpenSwipeDrawerOnRelease({ isOpen: false, offsetPx: -220, velocityPxMs: 0.55 }),
    true
  );
  // Slow drag from open stays open above 68% or closes <= 68%
  assert.equal(
    shouldOpenSwipeDrawerOnRelease({ isOpen: true, offsetPx: -40, velocityPxMs: -0.05 }),
    true
  );
  assert.equal(
    shouldOpenSwipeDrawerOnRelease({ isOpen: true, offsetPx: -110, velocityPxMs: -0.05 }),
    false
  );
  // Fast leftward flick closes even at small leftward distance
  assert.equal(
    shouldOpenSwipeDrawerOnRelease({ isOpen: true, offsetPx: -25, velocityPxMs: -0.6 }),
    false
  );

  // 4. Interactive & scrollable target guards
  assert.equal(shouldIgnoreSwipeStartTarget({ tagName: 'INPUT' }), true);
  assert.equal(shouldIgnoreSwipeStartTarget({ tagName: 'textarea' }), true);
  assert.equal(shouldIgnoreSwipeStartTarget({ tagName: 'DIV', isEditable: true }), true);
  assert.equal(shouldIgnoreSwipeStartTarget({ tagName: 'DIV', inDialogOrMenu: true }), true);
  assert.equal(shouldIgnoreSwipeStartTarget({ tagName: 'DIV', inHorizontalScroll: true }), true);
  assert.equal(shouldIgnoreSwipeStartTarget({ tagName: 'BUTTON', optOutSwipe: true }), true);
  assert.equal(shouldIgnoreSwipeStartTarget({ tagName: 'ARTICLE' }), false);
  assert.equal(shouldIgnoreSwipeStartTarget({ tagName: 'MAIN' }), false);
});

test('Supabase files.user_deleted schema-cache error detectors and migration SQL classify outdated schemas cleanly', () => {
  // 1. Live column probe classifications
  assert.equal(classifySupabaseTableProbe(200, '[]'), 'ready');
  assert.equal(classifySupabaseTableProbe(401, '{"message":"JWT expired"}'), 'ready');
  assert.equal(
    classifySupabaseTableProbe(
      400,
      '{"code":"PGRST204","message":"Could not find the \'user_deleted\' column of \'files\' in the schema cache"}'
    ),
    'missing'
  );
  assert.equal(
    classifySupabaseTableProbe(
      400,
      '{"code":"42703","message":"column files.user_deleted does not exist"}'
    ),
    'missing'
  );
  assert.equal(classifySupabaseTableProbe(503, 'Service Unavailable'), 'error');

  // 2. Missing column error matcher for automatic upload/delete/restore fallback
  assert.equal(
    isMissingUserDeletedSchemaError({
      code: 'PGRST204',
      message: "Could not find the 'user_deleted' column of 'files' in the schema cache",
    }),
    true
  );
  assert.equal(
    isMissingUserDeletedSchemaError({
      code: '42703',
      message: 'column "user_deleted_at" of relation "files" does not exist',
    }),
    true
  );
  assert.equal(
    isMissingUserDeletedSchemaError(
      new Error("Could not find the 'user_deleted' column of 'files' in the schema cache")
    ),
    true
  );

  // Unrelated RLS, network, or other errors must NOT falsely trigger user_deleted fallback
  assert.equal(
    isMissingUserDeletedSchemaError({
      code: '42501',
      message: 'new row violates row-level security policy for table "files"',
    }),
    false
  );
  assert.equal(isMissingUserDeletedSchemaError(new Error('Failed to fetch')), false);
  assert.equal(isMissingUserDeletedSchemaError(null), false);

  // 3. UI error helper detector highlights SQL migration/setup actions appropriately
  assert.equal(
    isSchemaOrRlsErrorMessage("Could not find the 'user_deleted' column of 'files' in the schema cache"),
    true
  );
  assert.equal(
    isSchemaOrRlsErrorMessage('Your Supabase database tables or columns need a quick SQL update.'),
    true
  );
  assert.equal(
    isSchemaOrRlsErrorMessage('Supabase blocked the operation due to RLS policies'),
    true
  );
  assert.equal(isSchemaOrRlsErrorMessage('Network timeout'), false);

  // 4. Migration SQL contains idempotent alters, updated RLS, and schema cache reload
  assert.match(USER_DELETED_MIGRATION_SQL, /alter table public\.files add column if not exists user_deleted/i);
  assert.match(USER_DELETED_MIGRATION_SQL, /alter table public\.files add column if not exists user_deleted_at/i);
  assert.match(USER_DELETED_MIGRATION_SQL, /create policy "files_select"/i);
  assert.match(USER_DELETED_MIGRATION_SQL, /notify pgrst, 'reload schema';/i);
});

test('Sub-Admin RBAC, blue badge eligibility, rotated Admin PIN verification, and admin schema checks work end-to-end', async () => {
  const superAdmin: UserProfile = {
    uid: 'super_1',
    username: 'hunterflash',
    email: 'mail.hunterflash@gmail.com',
    phone: '+8801967527698',
    photoURL: '',
    isBanned: false,
    isSubAdmin: false,
    createdAtMs: 1000,
  };
  const subAdmin: UserProfile = {
    uid: 'sub_1',
    username: 'moderator_one',
    email: 'mod1@gmail.com',
    phone: '+8801700000010',
    photoURL: '',
    isBanned: false,
    isSubAdmin: true,
    subAdminGrantedAt: '2026-12-01T10:00:00Z',
    createdAtMs: 2000,
  };
  const bannedSubAdmin: UserProfile = {
    uid: 'sub_2',
    username: 'moderator_banned',
    email: 'mod2@gmail.com',
    phone: '+8801700000011',
    photoURL: '',
    isBanned: true,
    isSubAdmin: true,
    subAdminGrantedAt: '2026-12-01T08:00:00Z',
    bannedAt: '2026-12-02T09:00:00Z',
    createdAtMs: 2500,
  };
  const regularUser: UserProfile = {
    uid: 'user_1',
    username: 'regular_user',
    email: 'user1@gmail.com',
    phone: '+8801700000012',
    photoURL: '',
    isBanned: false,
    isSubAdmin: false,
    createdAtMs: 3000,
  };

  // 1. Role identification & verified badge eligibility
  assert.equal(isSuperAdminEmail('MAIL.HUNTERFLASH@GMAIL.COM'), true);
  assert.equal(isSuperAdminEmail('mod1@gmail.com'), false);
  assert.equal(isActiveSubAdmin(subAdmin), true);
  assert.equal(isActiveSubAdmin(bannedSubAdmin), false);
  assert.equal(isActiveSubAdmin(regularUser), false);
  assert.equal(isActiveSubAdmin(superAdmin), false);

  assert.equal(isAdminUser(superAdmin), true);
  assert.equal(isAdminUser(subAdmin), true);
  assert.equal(isAdminUser(bannedSubAdmin), false);
  assert.equal(isAdminUser(regularUser), false);

  // 2. Permission matrix: Sub-Admin management & Banning
  // Only Super Admin can grant/revoke Sub-Admin on non-super-admin accounts
  assert.equal(canManageSubAdminRole(superAdmin, regularUser), true);
  assert.equal(canManageSubAdminRole(superAdmin, subAdmin), true);
  assert.equal(canManageSubAdminRole(superAdmin, superAdmin), false);
  assert.equal(canManageSubAdminRole(subAdmin, regularUser), false);
  assert.equal(canManageSubAdminRole(regularUser, subAdmin), false);

  // Super Admin can ban ordinary users and Sub-Admins (never Super Admin)
  assert.equal(canBanTargetUser(superAdmin, regularUser), true);
  assert.equal(canBanTargetUser(superAdmin, subAdmin), true);
  assert.equal(canBanTargetUser(superAdmin, superAdmin), false);

  // Active Sub-Admin can ban ordinary users ONLY (cannot ban Super Admin or Sub-Admins)
  assert.equal(canBanTargetUser(subAdmin, regularUser), true);
  assert.equal(canBanTargetUser(subAdmin, superAdmin), false);
  assert.equal(canBanTargetUser(subAdmin, subAdmin), false);
  assert.equal(canBanTargetUser(subAdmin, bannedSubAdmin), false);
  assert.equal(canBanTargetUser(bannedSubAdmin, regularUser), false);

  const rawUsers = [superAdmin, subAdmin, bannedSubAdmin, regularUser];
  const dirSummaries = computeAdminUserSummaries(rawUsers, [], []);

  // Bulk ban filtering respects actor RBAC
  assert.deepEqual(
    filterAdminBulkBanTargets(rawUsers, new Set(['super_1', 'sub_1', 'user_1']), true, subAdmin).map(
      (u) => u.uid
    ),
    ['user_1']
  );
  assert.deepEqual(
    filterAdminBulkBanTargets(rawUsers, new Set(['super_1', 'sub_1', 'user_1']), true, superAdmin).map(
      (u) => u.uid
    ),
    ['sub_1', 'user_1']
  );

  // 3. Admins directory filter shows Super Admin + active/assigned Sub-Admins
  const adminsOnly = filterAdminDirectory(dirSummaries, {
    searchQuery: '',
    statusFilter: 'admins',
    sortBy: 'storage_desc',
  });
  assert.deepEqual(
    adminsOnly.map((s) => s.user.uid).sort(),
    ['sub_1', 'super_1']
  );

  // 4. Activity feed includes Sub-Admin promotion events
  const adminFeed = buildAdminActivityFeed(
    [superAdmin, subAdmin, regularUser],
    [],
    [],
    20
  );
  const subAdminEvent = adminFeed.find((e) => e.kind === 'sub_admin_promoted');
  assert.ok(subAdminEvent);
  assert.equal(subAdminEvent?.actorUid, 'sub_1');
  assert.equal(subAdminEvent?.actorUsername, 'moderator_one');

  // 5. Locker Admin Unlock PIN verification: preset default vs rotated PBKDF2 hash
  assert.equal(
    await verifyAdminPortalPinUnlock('Htfc!A', {
      email: superAdmin.email,
      isSubAdmin: superAdmin.isSubAdmin,
      isBanned: superAdmin.isBanned,
      emailVerified: true,
    }),
    true
  );
  assert.equal(
    await verifyAdminPortalPinUnlock('Htfc!A', {
      email: subAdmin.email,
      isSubAdmin: subAdmin.isSubAdmin,
      isBanned: subAdmin.isBanned,
      emailVerified: true,
    }),
    true
  );
  assert.equal(
    await verifyAdminPortalPinUnlock('Htfc!A', {
      email: bannedSubAdmin.email,
      isSubAdmin: bannedSubAdmin.isSubAdmin,
      isBanned: bannedSubAdmin.isBanned,
      emailVerified: true,
    }),
    false
  );
  assert.equal(
    await verifyAdminPortalPinUnlock('Htfc!A', {
      email: regularUser.email,
      isSubAdmin: regularUser.isSubAdmin,
      isBanned: regularUser.isBanned,
      emailVerified: true,
    }),
    false
  );
  assert.equal(
    await verifyAdminPortalPinUnlock('Htfc!A', {
      email: subAdmin.email,
      isSubAdmin: subAdmin.isSubAdmin,
      isBanned: subAdmin.isBanned,
      emailVerified: false,
    }),
    false
  );

  const rotatedSalt = generateLockerSalt();
  const rotatedHash = await hashLockerPin('Z9k!Q2', rotatedSalt);

  assert.equal(
    await verifyAdminPortalPinUnlock('Htfc!A', {
      email: superAdmin.email,
      isSubAdmin: superAdmin.isSubAdmin,
      isBanned: superAdmin.isBanned,
      emailVerified: true,
      customPinHash: rotatedHash,
      customPinSalt: rotatedSalt,
    }),
    false
  );
  assert.equal(
    await verifyAdminPortalPinUnlock('Z9k!Q2', {
      email: superAdmin.email,
      isSubAdmin: superAdmin.isSubAdmin,
      isBanned: superAdmin.isBanned,
      emailVerified: true,
      customPinHash: rotatedHash,
      customPinSalt: rotatedSalt,
    }),
    true
  );
  assert.equal(
    await verifyAdminPortalPinUnlock('Z9k!Q2', {
      email: subAdmin.email,
      isSubAdmin: subAdmin.isSubAdmin,
      isBanned: subAdmin.isBanned,
      emailVerified: true,
      customPinHash: rotatedHash,
      customPinSalt: rotatedSalt,
    }),
    true
  );
  assert.equal(
    await verifyAdminPortalPinUnlock('Z9k!Q2', {
      email: bannedSubAdmin.email,
      isSubAdmin: bannedSubAdmin.isSubAdmin,
      isBanned: bannedSubAdmin.isBanned,
      emailVerified: true,
      customPinHash: rotatedHash,
      customPinSalt: rotatedSalt,
    }),
    false
  );
  assert.equal(
    await verifyAdminPortalPinUnlock('Z9k!Q2', {
      email: regularUser.email,
      isSubAdmin: regularUser.isSubAdmin,
      isBanned: regularUser.isBanned,
      emailVerified: true,
      customPinHash: rotatedHash,
      customPinSalt: rotatedSalt,
    }),
    false
  );

  // 6. Extended admin schema detection & migration SQL
  assert.equal(
    isMissingAdminSchemaError({
      code: 'PGRST204',
      message: "Could not find the 'is_sub_admin' column of 'user_profiles' in the schema cache",
    }),
    true
  );
  assert.equal(
    isMissingAdminSchemaError({
      code: 'PGRST205',
      message: "Could not find the table 'public.admin_settings' in the schema cache",
    }),
    true
  );
  assert.equal(isMissingAdminSchemaError({ code: '42501', message: 'permission denied' }), false);

  assert.match(USER_DELETED_MIGRATION_SQL, /add column if not exists is_sub_admin/i);
  assert.match(USER_DELETED_MIGRATION_SQL, /create table if not exists public\.admin_settings/i);
  assert.match(USER_DELETED_MIGRATION_SQL, /create or replace function public\.is_super_admin/i);
  assert.match(USER_DELETED_MIGRATION_SQL, /create or replace function public\.is_developer_admin/i);
});

test('buildRecentUploaders returns top 4 distinct users ordered by latest file upload timestamp', async () => {
  const { buildRecentUploaders } = await import('./cloudLogic.ts');

  const mkUser = (uid: string, username: string): UserProfile => ({
    uid,
    username,
    email: `${username}@gmail.com`,
    phone: '',
    photoURL: '',
  });

  const testUsers: UserProfile[] = [
    mkUser('u1', 'alice'),
    mkUser('u2', 'bob'),
    mkUser('u3', 'charlie'),
    mkUser('u4', 'diana'),
    mkUser('u5', 'eve'),
    mkUser('u6', 'frank_no_uploads'),
  ];

  const baseFile: CloudFile = sampleFiles[0];
  const testFiles: CloudFile[] = [
    { ...baseFile, id: 'f_u1_old', ownerId: 'u1', createdAtMs: 1000, updatedAtMs: 1000 },
    { ...baseFile, id: 'f_u2', ownerId: 'u2', createdAtMs: 2500, updatedAtMs: 2500 },
    { ...baseFile, id: 'f_u3', ownerId: 'u3', createdAtMs: 4000, updatedAtMs: 4000 },
    { ...baseFile, id: 'f_u4', ownerId: 'u4', createdAtMs: 1500, updatedAtMs: 1500 },
    { ...baseFile, id: 'f_u1_new', ownerId: 'u1', createdAtMs: 5000, updatedAtMs: 5000 },
    { ...baseFile, id: 'f_u5', ownerId: 'u5', createdAtMs: 3200, updatedAtMs: 3200 },
    { ...baseFile, id: 'f_orphan', ownerId: 'unknown_uid', createdAtMs: 9999, updatedAtMs: 9999 },
  ];

  const top4 = buildRecentUploaders(testUsers, testFiles, 4);
  assert.deepEqual(
    top4.map((entry) => entry.user.uid),
    ['u1', 'u3', 'u5', 'u2']
  );
  assert.equal(top4[0].latestFile.id, 'f_u1_new');
  assert.equal(top4[0].latestUploadMs, 5000);
});

test('parseAppHashRoute, serializeAppHashRoute, and snapshot helpers preserve user, locker, admin, and inspect routes safely', async () => {
  const {
    parseAppHashRoute,
    serializeAppHashRoute,
    parseAppRouteSnapshot,
    serializeAppRouteSnapshot,
    isOAuthCallbackHash,
  } = await import('./cloudLogic.ts');

  // 1. Empty and OAuth token hashes are excluded
  assert.equal(parseAppHashRoute(''), null);
  assert.equal(parseAppHashRoute('#/'), null);
  assert.equal(isOAuthCallbackHash('#access_token=abc&expires_in=3600'), true);
  assert.equal(parseAppHashRoute('#access_token=abc&expires_in=3600'), null);

  // 2. User section + folder round-trip
  const folderRoute = { kind: 'user' as const, section: 'files' as const, folderId: 'fld_123' };
  const folderHash = serializeAppHashRoute(folderRoute);
  assert.equal(folderHash, '#/files?folder=fld_123');
  assert.deepEqual(parseAppHashRoute(folderHash), folderRoute);

  // Non-folder sections strip stray folder params
  assert.deepEqual(parseAppHashRoute('#/trash?folder=fld_123'), {
    kind: 'user',
    section: 'trash',
    folderId: '',
  });

  // Locker preserves deep folder param across reload
  assert.deepEqual(parseAppHashRoute('#/locker?folder=vault_9'), {
    kind: 'user',
    section: 'locker',
    folderId: 'vault_9',
  });

  // 3. Admin tabs & drawer round-trip
  const adminRoute = {
    kind: 'admin' as const,
    tab: 'analytics' as const,
    drawerUserId: 'usr_42',
  };
  const adminHash = serializeAppHashRoute(adminRoute);
  assert.equal(adminHash, '#/admin/analytics?drawer=usr_42');
  assert.deepEqual(parseAppHashRoute(adminHash), adminRoute);

  assert.deepEqual(parseAppHashRoute('#/admin'), {
    kind: 'admin',
    tab: 'users',
    drawerUserId: '',
  });

  // 4. Inspect Workspace sub-section, folder, and return tab round-trip
  const inspectRoute = {
    kind: 'admin_inspect' as const,
    targetUid: 'uid-99',
    section: 'locker' as const,
    folderId: 'secret_folder',
    returnTab: 'files' as const,
  };
  const inspectHash = serializeAppHashRoute(inspectRoute);
  assert.equal(inspectHash, '#/admin/inspect/uid-99/locker?folder=secret_folder&from=files');
  assert.deepEqual(parseAppHashRoute(inspectHash), inspectRoute);

  // 5. Unsafe characters stripped from IDs
  assert.deepEqual(parseAppHashRoute('#/files?folder=%3Cscript%3Efld_1'), {
    kind: 'user',
    section: 'files',
    folderId: 'scriptfld_1',
  });

  // 6. Snapshot persistence helper round-trip
  const snap = serializeAppRouteSnapshot(inspectRoute);
  assert.deepEqual(parseAppRouteSnapshot(snap), inspectRoute);
  assert.equal(parseAppRouteSnapshot('not-json'), null);
});

test('parseAppTheme validates supported themes and safely falls back to flade-purple', async () => {
  const { APP_THEME_STORAGE_KEY, parseAppTheme } = await import('./cloudLogic.ts');

  assert.equal(APP_THEME_STORAGE_KEY, 'flash_cloud_theme_v1');
  assert.equal(parseAppTheme('ecube'), 'ecube');
  assert.equal(parseAppTheme('  ECUBE  '), 'ecube');
  assert.equal(parseAppTheme('flade-purple'), 'flade-purple');
  assert.equal(parseAppTheme(null), 'flade-purple');
  assert.equal(parseAppTheme('midnight-neon'), 'flade-purple');
});

test('advanceUploadThroughputTracker and estimateUploadSpeedAndEta compute smooth EMA speed and countdowns', async () => {
  const { advanceUploadThroughputTracker, estimateUploadSpeedAndEta } = await import('./cloudLogic.ts');

  const t0 = 1_700_000_000_000;
  let tracker = advanceUploadThroughputTracker(null, 0, t0);

  // Warm-up before meaningful bytes move returns calculating state
  const warmup = estimateUploadSpeedAndEta({
    tracker,
    uploadedBytes: 0,
    totalBytes: 20 * 1024 * 1024,
    nowMs: t0 + 200,
  });
  assert.equal(warmup.isCalculating, true);
  assert.equal(warmup.etaSeconds, null);

  // 2 MB uploaded over 2 seconds -> ~1 MB/s throughput, 18 MB remaining -> ~18s left
  tracker = advanceUploadThroughputTracker(tracker, 2 * 1024 * 1024, t0 + 2000);
  const steady = estimateUploadSpeedAndEta({
    tracker,
    uploadedBytes: 2 * 1024 * 1024,
    totalBytes: 20 * 1024 * 1024,
    nowMs: t0 + 2000,
  });
  assert.equal(steady.isCalculating, false);
  assert.ok(steady.bytesPerSec !== null && steady.bytesPerSec > 900 * 1024);
  assert.ok(steady.etaSeconds !== null && steady.etaSeconds >= 17 && steady.etaSeconds <= 19);

  // One second heartbeat between progress updates decrements remaining time smoothly
  const nextTick = estimateUploadSpeedAndEta({
    tracker,
    uploadedBytes: 2 * 1024 * 1024,
    totalBytes: 20 * 1024 * 1024,
    nowMs: t0 + 3000,
  });
  assert.ok(nextTick.etaSeconds !== null && nextTick.etaSeconds <= (steady.etaSeconds ?? 99));

  // Finalizing state suppresses countdown cleanly
  const finalizing = estimateUploadSpeedAndEta({
    tracker,
    uploadedBytes: 19_800_000,
    totalBytes: 20 * 1024 * 1024,
    nowMs: t0 + 20000,
    isFinalizing: true,
  });
  assert.equal(finalizing.isFinalizing, true);
  assert.equal(finalizing.etaSeconds, null);
});

test('resolveBaselineUploadSpeed and estimatePreUploadTotalEta use recent upload speed or browser downlink cleanly', async () => {
  const {
    DEFAULT_BASELINE_UPLOAD_BYTES_PER_SEC,
    RECENT_UPLOAD_SPEED_TTL_MS,
    estimatePreUploadTotalEta,
    parseRecentUploadSpeedSnapshot,
    resolveBaselineUploadSpeed,
    serializeRecentUploadSpeedSnapshot,
  } = await import('./cloudLogic.ts');

  const now = 1_700_000_000_000;
  const serialized = serializeRecentUploadSpeedSnapshot(3 * 1024 * 1024, now);
  assert.ok(serialized);

  const parsed = parseRecentUploadSpeedSnapshot(serialized, now + 5000);
  assert.ok(parsed);
  assert.equal(parsed.bytesPerSec, 3 * 1024 * 1024);

  // Recent measured upload speed takes priority over downlink
  const recentResolved = resolveBaselineUploadSpeed({
    savedSnapshot: parsed,
    downlinkMbps: 100,
  });
  assert.equal(recentResolved.source, 'recent');
  assert.equal(recentResolved.bytesPerSec, 3 * 1024 * 1024);

  // Expired snapshot falls back to browser downlink (conservative 40% uplink estimate)
  assert.equal(
    parseRecentUploadSpeedSnapshot(serialized, now + RECENT_UPLOAD_SPEED_TTL_MS + 1000),
    null
  );
  const networkResolved = resolveBaselineUploadSpeed({
    savedSnapshot: null,
    downlinkMbps: 40, // 40 Mbps = 5 MB/s -> *0.4 = 2,000,000 B/s
  });
  assert.equal(networkResolved.source, 'network');
  assert.equal(networkResolved.bytesPerSec, 2_000_000);

  // Fallback default when neither recent nor downlink exists
  const defaultResolved = resolveBaselineUploadSpeed({
    savedSnapshot: null,
    downlinkMbps: null,
  });
  assert.equal(defaultResolved.source, 'default');
  assert.equal(defaultResolved.bytesPerSec, DEFAULT_BASELINE_UPLOAD_BYTES_PER_SEC);

  // Combined total time calculation
  const totalEta = estimatePreUploadTotalEta({
    totalBytes: 30 * 1024 * 1024,
    baselineBytesPerSec: 2 * 1024 * 1024,
  });
  assert.equal(totalEta, 15);
  assert.equal(estimatePreUploadTotalEta({ totalBytes: 0, baselineBytesPerSec: 1_000_000 }), null);
});

test('inspectQueueDuplicates matches active Drive/Locker files by normalized name+size, ignores Trash, and supports skip/acknowledge', async () => {
  const { inspectQueueDuplicates, filterOutDuplicateQueueFiles } = await import('./cloudLogic.ts');

  const existing = [
    {
      id: 'f_drive',
      ownerId: 'u1',
      name: 'Report.pdf',
      folderId: 'fld_1',
      mimeType: 'application/pdf',
      category: 'document' as const,
      sizeBytes: 2048,
      storageKey: 'tg--1',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: false,
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    {
      id: 'f_locker',
      ownerId: 'u1',
      name: 'Secret.png',
      folderId: '',
      mimeType: 'image/png',
      category: 'image' as const,
      sizeBytes: 4096,
      storageKey: 'tg--2',
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: true,
      createdAtMs: 2,
      updatedAtMs: 2,
    },
    {
      id: 'f_trashed',
      ownerId: 'u1',
      name: 'Old.zip',
      folderId: '',
      mimeType: 'application/zip',
      category: 'other' as const,
      sizeBytes: 8192,
      storageKey: 'tg--3',
      isFavorite: false,
      isTrashed: true,
      trashedAt: '2026-01-01',
      isLocked: false,
      createdAtMs: 3,
      updatedAtMs: 3,
    },
  ];

  const makeMockFile = (name: string, size: number) => ({ name, size } as unknown as File);
  const queued = [
    makeMockFile('  report.pdf ', 2048), // matches active Drive file (case/trim insensitive)
    makeMockFile('Secret.png', 4096), // matches active Locker file
    makeMockFile('Secret.png', 9999), // same name, different size -> NOT duplicate
    makeMockFile('Old.zip', 8192), // in Trash -> NOT duplicate
    makeMockFile('BrandNew.jpg', 1024),
  ];

  const first = inspectQueueDuplicates(queued, existing);
  assert.equal(first.matches.length, 2);
  assert.equal(first.unacknowledgedMatches.length, 2);
  assert.equal(first.matchByIndex[0]?.id, 'f_drive');
  assert.equal(first.matchByIndex[1]?.isLocked, true);
  assert.equal(first.matchByIndex[2], undefined);
  assert.equal(first.matchByIndex[3], undefined);

  // Acknowledging first duplicate keeps second unacknowledged if newly added
  const ack = new Set<string>([first.matches[0].signature]);
  const partialAck = inspectQueueDuplicates(queued, existing, ack);
  assert.equal(partialAck.matches.length, 2);
  assert.equal(partialAck.unacknowledgedMatches.length, 1);
  assert.equal(partialAck.unacknowledgedMatches[0].index, 1);

  // Filtering out duplicates removes only matched indices
  const remaining = filterOutDuplicateQueueFiles(queued, first.matchedIndices);
  assert.equal(remaining.length, 3);
  assert.deepEqual(
    remaining.map((f) => `${f.name}:${f.size}`),
    ['Secret.png:9999', 'Old.zip:8192', 'BrandNew.jpg:1024']
  );
});

test('resolveCanonicalMimeType and categorizeFile handle universal extensions and legacy generic MIMEs', async () => {
  const { resolveCanonicalMimeType, categorizeFile, buildStorageUrl } = await import('./cloudLogic.ts');

  assert.equal(resolveCanonicalMimeType('application/octet-stream', 'movie.mkv'), 'video/x-matroska');
  assert.equal(resolveCanonicalMimeType('', 'lossless.flac'), 'audio/flac');
  assert.equal(resolveCanonicalMimeType('', 'voice.opus'), 'audio/opus');
  assert.equal(resolveCanonicalMimeType('', 'podcast.m4a'), 'audio/mp4');
  assert.equal(resolveCanonicalMimeType('', 'modern.avif'), 'image/avif');
  assert.equal(resolveCanonicalMimeType('', 'photo.heic'), 'image/heic');
  assert.equal(resolveCanonicalMimeType('', 'config.yaml'), 'application/yaml');
  assert.equal(resolveCanonicalMimeType('', 'schema.sql'), 'application/sql');
  assert.equal(resolveCanonicalMimeType('', 'Dockerfile'), 'text/plain');
  // Windows browser CSV quirk
  assert.equal(resolveCanonicalMimeType('application/vnd.ms-excel', 'sales.csv'), 'text/csv');
  assert.equal(
    resolveCanonicalMimeType('', 'deck.pptx'),
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  );
  assert.equal(resolveCanonicalMimeType('', 'archive.rar'), 'application/vnd.rar');
  assert.equal(resolveCanonicalMimeType('', 'unknownblob'), 'application/octet-stream');

  // Category checks while keeping archives as 'other'
  assert.equal(categorizeFile('application/octet-stream', 'movie.mkv'), 'video');
  assert.equal(categorizeFile('application/octet-stream', 'track.flac'), 'audio');
  assert.equal(categorizeFile('application/octet-stream', 'app.tsx'), 'document');
  assert.equal(categorizeFile('application/octet-stream', 'notes.yaml'), 'document');
  assert.equal(categorizeFile('application/octet-stream', 'shot.avif'), 'image');
  assert.equal(categorizeFile('application/zip', 'bundle.zip'), 'other');

  // Legacy stored file with application/octet-stream gets resolved MIME query hint in inline storage URL
  const legacyMkvUrl = buildStorageUrl(
    {
      id: 'f_mkv',
      ownerId: 'user_1',
      folderId: '',
      storageKey: 'tg--msg123',
      name: 'episode.mkv',
      mimeType: 'application/octet-stream',
      category: 'other',
      sizeBytes: 1024,
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: false,
      createdAtMs: 1,
      updatedAtMs: 1,
    },
    false
  );
  assert.ok(legacyMkvUrl.includes(`mime=${encodeURIComponent('video/x-matroska')}`));

  const legacyPdfUrl = buildStorageUrl(
    {
      id: 'f_pdf',
      ownerId: 'user_1',
      folderId: '',
      storageKey: 'tg--msg124',
      name: 'manual.pdf',
      mimeType: 'application/octet-stream',
      category: 'other',
      sizeBytes: 2048,
      isFavorite: false,
      isTrashed: false,
      trashedAt: '',
      isLocked: false,
      createdAtMs: 2,
      updatedAtMs: 2,
    },
    false
  );
  assert.ok(legacyPdfUrl.includes(`mime=${encodeURIComponent('application/pdf')}`));
});

test('resolveFilePreviewKind and resolveFriendlyFileType classify media, vector, tables, code, archives, office, and binary files', async () => {
  const { resolveFilePreviewKind, resolveFriendlyFileType } = await import('./cloudLogic.ts');

  assert.equal(resolveFilePreviewKind('image/avif', 'hero.avif'), 'image');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'logo.svg'), 'svg');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'clip.mkv'), 'video');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'song.flac'), 'audio');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'book.pdf'), 'pdf');
  assert.equal(resolveFilePreviewKind('application/vnd.ms-excel', 'ledger.csv'), 'csv');
  assert.equal(resolveFilePreviewKind('text/plain', 'metrics.tsv'), 'csv');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'settings.json'), 'json');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'script.py'), 'text');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'backup.zip'), 'zip');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'report.docx'), 'office');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'budget.xlsx'), 'office');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'installer.apk'), 'binary');

  // .ts disambiguation: video/mp2t -> video, plain/unknown -> text (TypeScript)
  assert.equal(resolveFilePreviewKind('video/mp2t', 'stream.ts'), 'video');
  assert.equal(resolveFilePreviewKind('text/plain', 'index.ts'), 'text');
  assert.equal(resolveFilePreviewKind('application/octet-stream', 'index.ts'), 'text');

  assert.deepEqual(resolveFriendlyFileType('', 'report.docx'), { extLabel: 'DOCX', formatKey: 'word' });
  assert.deepEqual(resolveFriendlyFileType('', 'budget.xlsx'), { extLabel: 'XLSX', formatKey: 'excel' });
  assert.deepEqual(resolveFriendlyFileType('', 'slides.pptx'), { extLabel: 'PPTX', formatKey: 'powerpoint' });
  assert.deepEqual(resolveFriendlyFileType('', 'archive.rar'), { extLabel: 'RAR', formatKey: 'rar' });
  assert.deepEqual(resolveFriendlyFileType('', 'app.apk'), { extLabel: 'APK', formatKey: 'apk' });
  assert.deepEqual(resolveFriendlyFileType('', 'disk.iso'), { extLabel: 'ISO', formatKey: 'disk_image' });
});

test('parseDelimitedTablePreview handles quoted commas, escaped quotes, CRLF, TSV, and row caps', async () => {
  const { parseDelimitedTablePreview } = await import('./cloudLogic.ts');

  const csvSample =
    '\uFEFFName,Role,Note\r\n"Alice, Smith",Admin,"Says ""Hello""\nLoudly"\r\nBob,Viewer,Plain';
  const parsedCsv = parseDelimitedTablePreview(csvSample);
  assert.equal(parsedCsv.delimiter, ',');
  assert.deepEqual(parsedCsv.headers, ['Name', 'Role', 'Note']);
  assert.equal(parsedCsv.rows.length, 2);
  assert.deepEqual(parsedCsv.rows[0], ['Alice, Smith', 'Admin', 'Says "Hello"\nLoudly']);
  assert.deepEqual(parsedCsv.rows[1], ['Bob', 'Viewer', 'Plain']);
  assert.equal(parsedCsv.truncated, false);

  const tsvSample = 'ColA\tColB\n10\t20\n30\t40\n50\t60';
  const parsedTsv = parseDelimitedTablePreview(tsvSample, '\t', 2, 10);
  assert.equal(parsedTsv.delimiter, '\t');
  assert.deepEqual(parsedTsv.headers, ['ColA', 'ColB']);
  assert.equal(parsedTsv.rows.length, 2);
  assert.equal(parsedTsv.truncated, true);
});

test('decodeTextSliceSafely strips UTF-8 BOM, decodes UTF-16LE, and rejects binary NUL bytes', async () => {
  const { decodeTextSliceSafely } = await import('./cloudLogic.ts');

  const utf8WithBom = new Uint8Array([0xef, 0xbb, 0xbf, 0x48, 0x69]);
  assert.deepEqual(decodeTextSliceSafely(utf8WithBom), { text: 'Hi', isBinary: false });

  // UTF-16LE BOM + "OK" (0x4f, 0x00, 0x4b, 0x00)
  const utf16Le = new Uint8Array([0xff, 0xfe, 0x4f, 0x00, 0x4b, 0x00]);
  assert.deepEqual(decodeTextSliceSafely(utf16Le), { text: 'OK', isBinary: false });

  // Binary payload without UTF-16 BOM containing NUL byte
  const binaryBytes = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x00, 0x01]);
  assert.deepEqual(decodeTextSliceSafely(binaryBytes), { text: '', isBinary: true });
});

test('parseZipCentralDirectory and locateZipCentralDirectoryFromTail parse synthetic PKZIP buffers and ZIP64 flags', async () => {
  const { locateZipCentralDirectoryFromTail, parseZipCentralDirectory } = await import('./cloudLogic.ts');

  // Build minimal Central Directory with 2 entries ("docs/" directory + "docs/readme.txt" file) + EOCD
  const encoder = new TextEncoder();
  const makeCdHeader = (name: string, compressedSize: number, uncompressedSize: number, flags = 0) => {
    const nameBytes = encoder.encode(name);
    const buf = new Uint8Array(46 + nameBytes.length);
    const view = new DataView(buf.buffer);
    buf.set([0x50, 0x4b, 0x01, 0x02], 0); // PK\x01\x02
    view.setUint16(8, flags, true);
    view.setUint32(20, compressedSize, true);
    view.setUint32(24, uncompressedSize, true);
    view.setUint16(28, nameBytes.length, true);
    buf.set(nameBytes, 46);
    return buf;
  };

  const cd1 = makeCdHeader('docs/', 0, 0);
  const cd2 = makeCdHeader('docs/readme.txt', 120, 340, 0x01); // encrypted bit set
  const cdOffset = 64; // arbitrary prefix padding simulating local file headers
  const cdSize = cd1.length + cd2.length;

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocd.set([0x50, 0x4b, 0x05, 0x06], 0); // PK\x05\x06
  eocdView.setUint16(8, 2, true);
  eocdView.setUint16(10, 2, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, cdOffset, true);

  const syntheticZip = new Uint8Array(cdOffset + cdSize + eocd.length);
  syntheticZip.set(cd1, cdOffset);
  syntheticZip.set(cd2, cdOffset + cd1.length);
  syntheticZip.set(eocd, cdOffset + cdSize);

  const located = locateZipCentralDirectoryFromTail(syntheticZip);
  assert.equal(located.valid, true);
  assert.equal(located.totalEntries, 2);
  assert.equal(located.centralDirOffset, cdOffset);
  assert.equal(located.centralDirSize, cdSize);
  assert.equal(located.isZip64, false);

  const summary = parseZipCentralDirectory(syntheticZip);
  assert.equal(summary.valid, true);
  assert.equal(summary.totalEntries, 2);
  assert.equal(summary.hasEncryptedEntries, true);
  assert.equal(summary.entries[0]?.name, 'docs/');
  assert.equal(summary.entries[0]?.isDirectory, true);
  assert.equal(summary.entries[1]?.name, 'docs/readme.txt');
  assert.equal(summary.entries[1]?.uncompressedSize, 340);
  assert.equal(summary.entries[1]?.encrypted, true);

  // ZIP64 sentinel triggers isZip64 notice cleanly
  const zip64Eocd = new Uint8Array(eocd);
  new DataView(zip64Eocd.buffer).setUint16(10, 0xffff, true);
  const zip64Summary = parseZipCentralDirectory(zip64Eocd);
  assert.equal(zip64Summary.valid, false);
  assert.equal(zip64Summary.isZip64, true);
});

test('Audio section and Gallery Audio tab isolate audio files while keeping All Media strictly photos and videos', async () => {
  const {
    filterAndSearchItems,
    formatAudioElapsedSeconds,
    parseAppHashRoute,
    serializeAppHashRoute,
  } = await import('./cloudLogic.ts');

  const mkFile = (overrides: Partial<CloudFile> & { id: string; name: string; category: CloudFile['category'] }): CloudFile => ({
    ownerId: 'u1',
    folderId: 'fld_music',
    mimeType:
      overrides.category === 'audio'
        ? 'audio/mpeg'
        : overrides.category === 'image'
        ? 'image/png'
        : overrides.category === 'video'
        ? 'video/mp4'
        : 'application/pdf',
    sizeBytes: 1024,
    storageKey: `tg--${overrides.id}`,
    isFavorite: false,
    isTrashed: false,
    trashedAt: '',
    isLocked: false,
    createdAtMs: 1000,
    updatedAtMs: 1000,
    ...overrides,
  });

  const sampleFiles: CloudFile[] = [
    mkFile({ id: 'img_1', name: 'sunset.png', category: 'image', updatedAtMs: 100 }),
    mkFile({ id: 'vid_1', name: 'clip.mp4', category: 'video', updatedAtMs: 200 }),
    mkFile({ id: 'aud_1', name: 'track.mp3', category: 'audio', mimeType: 'audio/mpeg', updatedAtMs: 300 }),
    mkFile({ id: 'aud_2', name: 'studio.flac', category: 'audio', mimeType: 'audio/flac', folderId: '', updatedAtMs: 400 }),
    mkFile({ id: 'aud_trash', name: 'deleted.wav', category: 'audio', isTrashed: true, trashedAt: '2026-01-01' }),
    mkFile({ id: 'aud_lock', name: 'secret.m4a', category: 'audio', isLocked: true }),
    mkFile({ id: 'doc_1', name: 'notes.pdf', category: 'document' }),
  ];

  // Gallery 'all' excludes audio files
  const galleryAll = filterAndSearchItems({
    section: 'gallery',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    sortBy: 'newest',
    folders: [],
    files: sampleFiles,
  });
  assert.deepEqual(
    galleryAll.files.map((f) => f.id),
    ['vid_1', 'img_1']
  );

  // Gallery 'audio' tab shows ONLY active non-locked audio files
  const galleryAudio = filterAndSearchItems({
    section: 'gallery',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'audio',
    sortBy: 'newest',
    folders: [],
    files: sampleFiles,
  });
  assert.equal(galleryAudio.folders.length, 0);
  assert.deepEqual(
    galleryAudio.files.map((f) => f.id),
    ['aud_2', 'aud_1']
  );

  // Dedicated 'audio' section shows ONLY active non-locked audio files across all folders
  const audioSection = filterAndSearchItems({
    section: 'audio',
    activeFolderId: '',
    searchQuery: '',
    galleryFilter: 'all',
    sortBy: 'newest',
    folders: [],
    files: sampleFiles,
  });
  assert.equal(audioSection.folders.length, 0);
  assert.deepEqual(
    audioSection.files.map((f) => f.id),
    ['aud_2', 'aud_1']
  );

  // Search within 'audio' section filters only audio files
  const audioSearch = filterAndSearchItems({
    section: 'audio',
    activeFolderId: '',
    searchQuery: 'flac',
    galleryFilter: 'all',
    sortBy: 'newest',
    folders: [],
    files: sampleFiles,
  });
  assert.deepEqual(
    audioSearch.files.map((f) => f.id),
    ['aud_2']
  );

  // Hash routing round-trip for #/audio and admin inspect #/admin/inspect/u1/audio
  const parsedUserAudio = parseAppHashRoute('#/audio');
  assert.deepEqual(parsedUserAudio, { kind: 'user', section: 'audio', folderId: '' });
  assert.equal(serializeAppHashRoute(parsedUserAudio!), '#/audio');

  const parsedInspectAudio = parseAppHashRoute('#/admin/inspect/u1/audio');
  assert.deepEqual(parsedInspectAudio, {
    kind: 'admin_inspect',
    targetUid: 'u1',
    section: 'audio',
    folderId: '',
    returnTab: 'users',
  });
  assert.equal(serializeAppHashRoute(parsedInspectAudio!), '#/admin/inspect/u1/audio');

  // Elapsed timer formatting
  assert.equal(formatAudioElapsedSeconds(-5), '0:00');
  assert.equal(formatAudioElapsedSeconds(NaN), '0:00');
  assert.equal(formatAudioElapsedSeconds(9), '0:09');
  assert.equal(formatAudioElapsedSeconds(225), '3:45');
  assert.equal(formatAudioElapsedSeconds(3725), '1:02:05');
});


