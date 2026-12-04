import type {
  AdminConsoleTab,
  AdminScopeFilter,
  AdminUserFilter,
  AdminUserSort,
  AdminUserSummary,
  CloudFile,
  CloudFolder,
  FileCategory,
  FileSortOrder,
  GalleryMediaFilter,
  NavSection,
  UserProfile,
} from '../types/cloud';

export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  USERNAME_MAX: 60,
  EMAIL_MAX: 120,
  PHONE_MAX: 30,
  PHOTO_URL_MAX: 500,
  FOLDER_NAME_MAX: 100,
  FILE_NAME_MAX: 160,
  MIME_MAX: 120,
  STORAGE_KEY_MAX: 300,
  PREVIEW_URL_MAX: 240_000,
  TRASHED_AT_MAX: 40,
  USER_DELETED_AT_MAX: 40,
  BANNED_AT_MAX: 40,
  LOCKER_PIN_LENGTH: 6,
  LOCKER_PIN_HASH_MAX: 128,
  LOCKER_PIN_SALT_MAX: 64,
} as const;

export const DEVELOPER_ADMIN_EMAIL = 'mail.hunterflash@gmail.com';
export const DEVELOPER_PORTAL_PIN = 'Htfc!A';

export const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, SCHEMA_LIMITS.ID_MAX);
  return cleaned || `id_${Date.now()}`;
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export async function hashUsernameKey(username: string): Promise<string> {
  const normalized = normalizeUsername(username);
  const bytes = new TextEncoder().encode(normalized);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `uname_${hex.slice(0, 40)}`;
}

export function canClaimUsername(
  registry: Record<string, string>,
  usernameKey: string,
  uid: string
): boolean {
  const existingOwner = registry[usernameKey];
  return !existingOwner || existingOwner === uid;
}

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

const GENERIC_MIME_TYPES = new Set([
  '',
  'application/octet-stream',
  'binary/octet-stream',
  'application/download',
  'application/force-download',
  'application/x-download',
  'application/unknown',
]);

const EXTENSION_MIME_MAP: Record<string, string> = {
  // Images
  png: 'image/png',
  apng: 'image/apng',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  pjpeg: 'image/jpeg',
  pjp: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  dib: 'image/bmp',
  ico: 'image/x-icon',
  cur: 'image/x-icon',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  svg: 'image/svg+xml',
  svgz: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  raw: 'image/x-raw',
  dng: 'image/x-adobe-dng',
  cr2: 'image/x-canon-cr2',
  nef: 'image/x-nikon-nef',
  arw: 'image/x-sony-arw',

  // Video
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  qt: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  '3gp': 'video/3gpp',
  '3g2': 'video/3gpp2',
  ogv: 'video/ogg',
  ts: 'video/mp2t',
  mts: 'video/mp2t',
  m2ts: 'video/mp2t',
  flv: 'video/x-flv',
  wmv: 'video/x-ms-wmv',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
  mpe: 'video/mpeg',
  vob: 'video/dvd',
  asf: 'video/x-ms-asf',

  // Audio
  mp3: 'audio/mpeg',
  mpga: 'audio/mpeg',
  wav: 'audio/wav',
  wave: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  spx: 'audio/ogg',
  opus: 'audio/opus',
  flac: 'audio/flac',
  aac: 'audio/aac',
  m4a: 'audio/mp4',
  m4b: 'audio/mp4',
  m4p: 'audio/mp4',
  weba: 'audio/webm',
  wma: 'audio/x-ms-wma',
  amr: 'audio/amr',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
  aifc: 'audio/aiff',
  mid: 'audio/midi',
  midi: 'audio/midi',
  caf: 'audio/x-caf',

  // Documents & Office
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  dotx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.template',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  xlsb: 'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ppsx: 'application/vnd.openxmlformats-officedocument.presentationml.slideshow',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf',
  epub: 'application/epub+zip',

  // Data, Text, Config & Code
  txt: 'text/plain',
  log: 'text/plain',
  ini: 'text/plain',
  conf: 'text/plain',
  cfg: 'text/plain',
  env: 'text/plain',
  gitignore: 'text/plain',
  editorconfig: 'text/plain',
  properties: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  mdx: 'text/markdown',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  vtt: 'text/vtt',
  srt: 'application/x-subrip',
  json: 'application/json',
  jsonl: 'application/json',
  geojson: 'application/geo+json',
  xml: 'application/xml',
  xsd: 'application/xml',
  xsl: 'application/xml',
  plist: 'application/xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  toml: 'application/toml',
  sql: 'application/sql',
  html: 'text/html',
  htm: 'text/html',
  xhtml: 'application/xhtml+xml',
  css: 'text/css',
  scss: 'text/css',
  sass: 'text/css',
  less: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  cjs: 'text/javascript',
  jsx: 'text/javascript',
  tsx: 'text/plain',
  py: 'text/plain',
  pyw: 'text/plain',
  java: 'text/plain',
  c: 'text/plain',
  cc: 'text/plain',
  cpp: 'text/plain',
  h: 'text/plain',
  hpp: 'text/plain',
  cs: 'text/plain',
  go: 'text/plain',
  rs: 'text/plain',
  php: 'text/plain',
  rb: 'text/plain',
  swift: 'text/plain',
  kt: 'text/plain',
  kts: 'text/plain',
  dart: 'text/plain',
  sh: 'text/plain',
  bash: 'text/plain',
  zsh: 'text/plain',
  bat: 'text/plain',
  ps1: 'text/plain',
  lua: 'text/plain',
  r: 'text/plain',
  pl: 'text/plain',
  vue: 'text/plain',
  svelte: 'text/plain',
  graphql: 'text/plain',
  gql: 'text/plain',

  // Archives & Packages
  zip: 'application/zip',
  cbz: 'application/vnd.comicbook+zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  tgz: 'application/gzip',
  bz2: 'application/x-bzip2',
  xz: 'application/x-xz',
  apk: 'application/vnd.android.package-archive',
  jar: 'application/java-archive',
  iso: 'application/x-iso9660-image',
  dmg: 'application/x-apple-diskimage',
  exe: 'application/vnd.microsoft.portable-executable',
  msi: 'application/vnd.microsoft.portable-executable',
  deb: 'application/vnd.debian.binary-package',
  rpm: 'application/x-rpm',
};

const IMAGE_EXTENSIONS = new Set([
  'png', 'apng', 'jpg', 'jpeg', 'jfif', 'pjpeg', 'pjp', 'gif', 'webp',
  'svg', 'svgz', 'bmp', 'dib', 'avif', 'ico', 'cur', 'tif', 'tiff',
  'heic', 'heif', 'raw', 'dng', 'cr2', 'nef', 'arw',
]);

const VIDEO_EXTENSIONS = new Set([
  'mp4', 'm4v', 'webm', 'mov', 'qt', 'mkv', 'avi', '3gp', '3g2',
  'ogv', 'ts', 'mts', 'm2ts', 'flv', 'wmv', 'mpg', 'mpeg', 'mpe', 'vob', 'asf',
]);

const AUDIO_EXTENSIONS = new Set([
  'mp3', 'mpga', 'wav', 'wave', 'ogg', 'oga', 'spx', 'opus', 'flac',
  'aac', 'm4a', 'm4b', 'm4p', 'weba', 'wma', 'amr', 'aif', 'aiff',
  'aifc', 'mid', 'midi', 'caf',
]);

const TEXT_CODE_EXTENSIONS = new Set([
  'txt', 'log', 'ini', 'conf', 'cfg', 'env', 'gitignore', 'editorconfig', 'properties',
  'md', 'markdown', 'mdx', 'vtt', 'srt', 'jsonl', 'xml', 'xsd', 'xsl', 'plist',
  'yaml', 'yml', 'toml', 'sql', 'html', 'htm', 'xhtml', 'css', 'scss', 'sass', 'less',
  'js', 'mjs', 'cjs', 'jsx', 'tsx', 'py', 'pyw', 'java', 'c', 'cc', 'cpp', 'h', 'hpp',
  'cs', 'go', 'rs', 'php', 'rb', 'swift', 'kt', 'kts', 'dart', 'sh', 'bash', 'zsh',
  'bat', 'ps1', 'lua', 'r', 'pl', 'vue', 'svelte', 'graphql', 'gql',
]);

const OFFICE_DOCUMENT_EXTENSIONS = new Set([
  'doc', 'docx', 'dotx', 'xls', 'xlsx', 'xlsm', 'xlsb', 'ppt', 'pptx', 'ppsx',
  'odt', 'ods', 'odp', 'rtf', 'epub', 'pages', 'numbers', 'key',
]);

const DOCUMENT_EXTENSIONS = new Set([
  'pdf',
  'csv',
  'tsv',
  'json',
  'geojson',
  ...TEXT_CODE_EXTENSIONS,
  ...OFFICE_DOCUMENT_EXTENSIONS,
]);

export function extractFileExtension(filename: string): string {
  const cleaned = (filename || '').trim().split(/[\\/]/).pop() || '';
  if (!cleaned) return '';
  const dotIdx = cleaned.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === cleaned.length - 1) {
    const lowerWhole = cleaned.toLowerCase();
    if (lowerWhole === 'dockerfile' || lowerWhole === 'makefile') {
      return lowerWhole;
    }
    return '';
  }
  return cleaned.slice(dotIdx + 1).toLowerCase();
}

export function resolveCanonicalMimeType(mimeType: string | undefined, filename: string): string {
  const raw = (mimeType || '').split(';')[0].trim().toLowerCase();
  const ext = extractFileExtension(filename);

  // Windows browsers frequently mislabel CSV files as application/vnd.ms-excel
  if (ext === 'csv' && (GENERIC_MIME_TYPES.has(raw) || raw === 'application/vnd.ms-excel')) {
    return 'text/csv';
  }
  if (ext === 'tsv' && GENERIC_MIME_TYPES.has(raw)) {
    return 'text/tab-separated-values';
  }

  if (raw && !GENERIC_MIME_TYPES.has(raw)) {
    return clampString(raw, SCHEMA_LIMITS.MIME_MAX);
  }

  if (ext && EXTENSION_MIME_MAP[ext]) {
    return clampString(EXTENSION_MIME_MAP[ext], SCHEMA_LIMITS.MIME_MAX);
  }

  if (ext === 'dockerfile' || ext === 'makefile') {
    return 'text/plain';
  }

  return raw || 'application/octet-stream';
}

export function categorizeFile(mimeType: string, filename: string): FileCategory {
  const mime = resolveCanonicalMimeType(mimeType, filename).toLowerCase();
  const ext = extractFileExtension(filename);

  if (mime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || VIDEO_EXTENSIONS.has(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || AUDIO_EXTENSIONS.has(ext)) {
    return 'audio';
  }
  if (
    mime.includes('pdf') ||
    mime.includes('word') ||
    mime.includes('document') ||
    mime.includes('spreadsheet') ||
    mime.includes('presentation') ||
    mime.includes('ms-excel') ||
    mime.includes('ms-powerpoint') ||
    mime.includes('epub') ||
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/geo+json' ||
    mime === 'application/xml' ||
    mime === 'application/yaml' ||
    mime === 'application/toml' ||
    mime === 'application/sql' ||
    mime === 'application/rtf' ||
    mime === 'application/javascript' ||
    mime === 'application/xhtml+xml' ||
    mime === 'application/x-subrip' ||
    DOCUMENT_EXTENSIONS.has(ext)
  ) {
    return 'document';
  }
  return 'other';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return idx === 0 ? `${Math.round(value)} B` : `${value.toFixed(value >= 10 ? 1 : 2)} ${units[idx]}`;
}

export function formatShortDate(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) {
    return '00-00-0000';
  }
  const d = new Date(timestampMs);
  if (Number.isNaN(d.getTime())) {
    return '00-00-0000';
  }
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear());
  return `${day}-${month}-${year}`;
}

export function formatItemCount(count: number): string {
  const safe = Math.max(0, Math.floor(count));
  return String(safe).padStart(2, '0');
}

export interface LoginProfileValidation {
  valid: boolean;
  errors: {
    username?: string;
    phone?: string;
  };
}

export function validateLoginProfile(username: string, phone: string): LoginProfileValidation {
  const errors: LoginProfileValidation['errors'] = {};
  const trimmedUser = username.trim();
  const trimmedPhone = phone.trim();

  if (!trimmedUser) {
    errors.username = 'Please enter a username';
  } else if (trimmedUser.length > SCHEMA_LIMITS.USERNAME_MAX) {
    errors.username = `Username must be ${SCHEMA_LIMITS.USERNAME_MAX} characters or less`;
  }

  if (!trimmedPhone) {
    errors.phone = 'Please enter a phone number';
  } else if (!/^[+\d\s()-]{6,30}$/.test(trimmedPhone)) {
    errors.phone = 'Enter a valid phone number (6-30 digits)';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface FolderStats {
  totalItems: number;
  lastUpdatedLabel: string;
}

export function computeFolderStats(
  folder: CloudFolder,
  allFiles: CloudFile[],
  allFolders: CloudFolder[]
): FolderStats {
  const targetLocked = Boolean(folder.isLocked);
  const childFiles = allFiles.filter(
    (f) =>
      !f.isTrashed &&
      !f.userDeleted &&
      Boolean(f.isLocked) === targetLocked &&
      f.folderId === folder.id
  );
  const childFolders = allFolders.filter(
    (f) => !f.isTrashed && Boolean(f.isLocked) === targetLocked && f.parentId === folder.id
  );
  const totalItems = childFiles.length + childFolders.length;

  let latest = folder.updatedAtMs || folder.createdAtMs || 0;
  for (const f of childFiles) {
    if (f.updatedAtMs > latest) latest = f.updatedAtMs;
  }
  for (const sf of childFolders) {
    if (sf.updatedAtMs > latest) latest = sf.updatedAtMs;
  }

  return {
    totalItems,
    lastUpdatedLabel: formatShortDate(latest),
  };
}

export function collectFolderSubtree(
  rootFolderId: string,
  allFolders: CloudFolder[],
  allFiles: CloudFile[]
): { folderIds: string[]; files: CloudFile[] } {
  const folderIdSet = new Set<string>([rootFolderId]);
  let added = true;
  while (added) {
    added = false;
    for (const folder of allFolders) {
      if (!folderIdSet.has(folder.id) && folder.parentId && folderIdSet.has(folder.parentId)) {
        folderIdSet.add(folder.id);
        added = true;
      }
    }
  }
  const descendantFiles = allFiles.filter((file) => folderIdSet.has(file.folderId));
  return {
    folderIds: Array.from(folderIdSet),
    files: descendantFiles,
  };
}

export interface FilterParams {
  section: NavSection;
  activeFolderId: string;
  searchQuery: string;
  galleryFilter: GalleryMediaFilter;
  sortBy?: FileSortOrder;
  lockerUnlocked?: boolean;
  includeUserDeleted?: boolean;
  folders: CloudFolder[];
  files: CloudFile[];
}

export interface FilteredResult {
  folders: CloudFolder[];
  files: CloudFile[];
}

export function sortFilesList(files: CloudFile[], sortBy: FileSortOrder = 'newest'): CloudFile[] {
  return [...files].sort((a, b) => {
    switch (sortBy) {
      case 'oldest':
        return a.createdAtMs - b.createdAtMs || b.sizeBytes - a.sizeBytes;
      case 'largest':
        return b.sizeBytes - a.sizeBytes || b.createdAtMs - a.createdAtMs;
      case 'smallest':
        return a.sizeBytes - b.sizeBytes || b.createdAtMs - a.createdAtMs;
      case 'newest':
      default:
        return b.createdAtMs - a.createdAtMs || b.updatedAtMs - a.updatedAtMs;
    }
  });
}

export function sortFoldersList(
  folders: CloudFolder[],
  allFiles: CloudFile[],
  sortBy: FileSortOrder = 'newest',
  lockedOnly = false
): CloudFolder[] {
  const folderSizeMap = new Map<string, number>();
  if (sortBy === 'largest' || sortBy === 'smallest') {
    for (const file of allFiles) {
      if (!file.isTrashed && !file.userDeleted && Boolean(file.isLocked) === lockedOnly && file.folderId) {
        folderSizeMap.set(
          file.folderId,
          (folderSizeMap.get(file.folderId) || 0) + Math.max(0, file.sizeBytes || 0)
        );
      }
    }
  }

  return [...folders].sort((a, b) => {
    switch (sortBy) {
      case 'oldest':
        return a.createdAtMs - b.createdAtMs;
      case 'largest': {
        const diff = (folderSizeMap.get(b.id) || 0) - (folderSizeMap.get(a.id) || 0);
        return diff !== 0 ? diff : b.createdAtMs - a.createdAtMs;
      }
      case 'smallest': {
        const diff = (folderSizeMap.get(a.id) || 0) - (folderSizeMap.get(b.id) || 0);
        return diff !== 0 ? diff : b.createdAtMs - a.createdAtMs;
      }
      case 'newest':
      default:
        return b.createdAtMs - a.createdAtMs || b.updatedAtMs - a.updatedAtMs;
    }
  });
}

export function filterAndSearchItems(params: FilterParams): FilteredResult {
  const {
    section,
    activeFolderId,
    searchQuery,
    galleryFilter,
    sortBy = 'newest',
    lockerUnlocked = false,
    includeUserDeleted = false,
    folders,
    files: rawFiles,
  } = params;
  const files = includeUserDeleted ? rawFiles : rawFiles.filter((f) => !f.userDeleted);
  const query = searchQuery.trim().toLowerCase();

  // Private Vault (Locker): NEVER expose items unless the PIN lock has been verified in memory
  if (section === 'locker') {
    if (!lockerUnlocked) {
      return { folders: [], files: [] };
    }

    const lockedFolders = folders.filter((f) => !f.isTrashed && Boolean(f.isLocked));
    const lockedFiles = files.filter((f) => !f.isTrashed && Boolean(f.isLocked));
    const lockedFolderIds = new Set(lockedFolders.map((f) => f.id));

    if (query.length > 0) {
      return {
        folders: sortFoldersList(
          lockedFolders.filter((f) => f.name.toLowerCase().includes(query)),
          files,
          sortBy,
          true
        ),
        files: sortFilesList(
          lockedFiles.filter(
            (f) => f.name.toLowerCase().includes(query) || f.category.toLowerCase().includes(query)
          ),
          sortBy
        ),
      };
    }

    if (activeFolderId === '') {
      return {
        folders: sortFoldersList(
          lockedFolders.filter((f) => !f.parentId || !lockedFolderIds.has(f.parentId)),
          files,
          sortBy,
          true
        ),
        files: sortFilesList(
          lockedFiles.filter((f) => !f.folderId || !lockedFolderIds.has(f.folderId)),
          sortBy
        ),
      };
    }

    return {
      folders: sortFoldersList(
        lockedFolders.filter((f) => f.parentId === activeFolderId),
        files,
        sortBy,
        true
      ),
      files: sortFilesList(
        lockedFiles.filter((f) => f.folderId === activeFolderId),
        sortBy
      ),
    };
  }

  // All non-locker sections strictly exclude locked items so private vault files never leak
  if (query.length > 0) {
    if (section === 'trash') {
      return {
        folders: sortFoldersList(
          folders.filter((f) => f.isTrashed && !f.isLocked && f.name.toLowerCase().includes(query)),
          files,
          sortBy
        ),
        files: sortFilesList(
          files.filter(
            (f) =>
              (f.isTrashed || (includeUserDeleted && Boolean(f.userDeleted))) &&
              (!f.isLocked || (includeUserDeleted && Boolean(f.userDeleted))) &&
              (f.name.toLowerCase().includes(query) || f.category.toLowerCase().includes(query))
          ),
          sortBy
        ),
      };
    }

    if (section === 'audio') {
      return {
        folders: [],
        files: sortFilesList(
          files.filter(
            (f) =>
              !f.isTrashed &&
              !f.isLocked &&
              f.category === 'audio' &&
              (f.name.toLowerCase().includes(query) ||
                f.mimeType.toLowerCase().includes(query) ||
                f.category.toLowerCase().includes(query))
          ),
          sortBy
        ),
      };
    }

    if (section === 'gallery') {
      return {
        folders: [],
        files: sortFilesList(
          files.filter(
            (f) =>
              !f.isTrashed &&
              !f.isLocked &&
              (galleryFilter === 'audio'
                ? f.category === 'audio'
                : galleryFilter === 'all'
                ? f.category === 'image' || f.category === 'video'
                : f.category === galleryFilter) &&
              (f.name.toLowerCase().includes(query) || f.mimeType.toLowerCase().includes(query))
          ),
          sortBy
        ),
      };
    }

    if (section === 'favourite') {
      return {
        folders: sortFoldersList(
          folders.filter(
            (f) => !f.isTrashed && !f.isLocked && f.isFavorite && f.name.toLowerCase().includes(query)
          ),
          files,
          sortBy
        ),
        files: sortFilesList(
          files.filter(
            (f) =>
              !f.isTrashed &&
              !f.isLocked &&
              f.isFavorite &&
              (f.name.toLowerCase().includes(query) || f.category.toLowerCase().includes(query))
          ),
          sortBy
        ),
      };
    }

    // In 'files', global search finds matching non-locked folders & files anywhere in active storage
    return {
      folders: sortFoldersList(
        folders.filter((f) => !f.isTrashed && !f.isLocked && f.name.toLowerCase().includes(query)),
        files,
        sortBy
      ),
      files: sortFilesList(
        files.filter(
          (f) =>
            !f.isTrashed &&
            !f.isLocked &&
            (f.name.toLowerCase().includes(query) || f.category.toLowerCase().includes(query))
        ),
        sortBy
      ),
    };
  }

  switch (section) {
    case 'audio':
      return {
        folders: [],
        files: sortFilesList(
          files.filter((f) => !f.isTrashed && !f.isLocked && f.category === 'audio'),
          sortBy
        ),
      };

    case 'gallery':
      return {
        folders: [],
        files: sortFilesList(
          files.filter(
            (f) =>
              !f.isTrashed &&
              !f.isLocked &&
              (galleryFilter === 'audio'
                ? f.category === 'audio'
                : galleryFilter === 'all'
                ? f.category === 'image' || f.category === 'video'
                : f.category === galleryFilter)
          ),
          sortBy
        ),
      };

    case 'trash':
      return {
        folders: sortFoldersList(
          folders.filter((f) => f.isTrashed && !f.isLocked),
          files,
          sortBy
        ),
        files: sortFilesList(
          files.filter(
            (f) =>
              (f.isTrashed || (includeUserDeleted && Boolean(f.userDeleted))) &&
              (!f.isLocked || (includeUserDeleted && Boolean(f.userDeleted)))
          ),
          sortBy
        ),
      };

    case 'favourite':
      return {
        folders: sortFoldersList(
          folders.filter((f) => !f.isTrashed && !f.isLocked && f.isFavorite),
          files,
          sortBy
        ),
        files: sortFilesList(
          files.filter((f) => !f.isTrashed && !f.isLocked && f.isFavorite),
          sortBy
        ),
      };

    case 'files':
    default:
      return {
        folders: sortFoldersList(
          folders.filter((f) => !f.isTrashed && !f.isLocked && f.parentId === activeFolderId),
          files,
          sortBy
        ),
        files:
          activeFolderId === ''
            ? []
            : sortFilesList(
                files.filter((f) => !f.isTrashed && !f.isLocked && f.folderId === activeFolderId),
                sortBy
              ),
      };
  }
}

export function buildStorageUrl(file: CloudFile, download = false): string {
  if (file.previewUrl && (!file.storageKey || file.previewUrl.startsWith('/assets/'))) {
    return file.previewUrl;
  }
  if (file.signedUrl) {
    if (!download) {
      return file.signedUrl;
    }
    const sep = file.signedUrl.includes('?') ? '&' : '?';
    return `${file.signedUrl}${sep}download=${encodeURIComponent(file.name)}`;
  }
  const base = `/api/storage/${encodeURIComponent(file.ownerId)}/${encodeURIComponent(file.storageKey)}`;
  if (!download) {
    const resolvedMime = resolveCanonicalMimeType(file.mimeType, file.name);
    if (
      file.storageKey &&
      (file.storageKey.startsWith('tg--') ||
        file.storageKey.startsWith('tgm--') ||
        !file.storageKey.includes('.')) &&
      resolvedMime &&
      resolvedMime !== 'application/octet-stream'
    ) {
      return `${base}?mime=${encodeURIComponent(resolvedMime)}`;
    }
    return base;
  }
  return `${base}?download=1&name=${encodeURIComponent(file.name)}`;
}

export function buildGalleryThumbnailUrl(file: CloudFile): string {
  if (file.previewUrl && (!file.storageKey || file.previewUrl.startsWith('/assets/'))) {
    return file.previewUrl;
  }
  return buildStorageUrl(file, false);
}

export const MAX_UPLOAD_FILE_BYTES = 100 * 1024 * 1024; // 100 MB per single file (Telegram chunked storage)
export const MAX_BATCH_UPLOAD_FILES = Number.POSITIVE_INFINITY; // Unlimited files and unlimited combined size per batch
export const UPLOAD_CHUNK_SIZE_BYTES = 16 * 1024 * 1024; // 16 MB per chunk (disk session fallback)
export const TELEGRAM_DIRECT_PART_BYTES = 4 * 1000 * 1000; // 4 MB decimal per serverless chunk (safely under 4.5 MB Vercel cap)
export const TELEGRAM_LARGE_PART_BYTES = 20 * 1000 * 1000; // 20 MB decimal per Node chunk (safely under 20 MiB Telegram getFile cap)
export const TELEGRAM_LARGE_CHUNK_THRESHOLD_BYTES = 20 * 1000 * 1000; // Switch to 20 MB chunks above 20 MB when Node server allows

export interface TelegramUploadCapabilities {
  runtime: 'express' | 'vercel';
  maxDirectPartBytes: number;
  recommendedLargeChunkBytes: number;
  largeChunkThresholdBytes: number;
}

export const DEFAULT_SERVERLESS_UPLOAD_CAPABILITIES: TelegramUploadCapabilities = {
  runtime: 'vercel',
  maxDirectPartBytes: TELEGRAM_DIRECT_PART_BYTES,
  recommendedLargeChunkBytes: TELEGRAM_DIRECT_PART_BYTES,
  largeChunkThresholdBytes: TELEGRAM_LARGE_CHUNK_THRESHOLD_BYTES,
};

export const EXPRESS_UPLOAD_CAPABILITIES: TelegramUploadCapabilities = {
  runtime: 'express',
  maxDirectPartBytes: TELEGRAM_LARGE_PART_BYTES,
  recommendedLargeChunkBytes: TELEGRAM_LARGE_PART_BYTES,
  largeChunkThresholdBytes: TELEGRAM_LARGE_CHUNK_THRESHOLD_BYTES,
};

export function normalizeTelegramUploadCapabilities(raw: unknown): TelegramUploadCapabilities {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_SERVERLESS_UPLOAD_CAPABILITIES;
  }
  const rec = raw as Record<string, unknown>;
  const runtime = rec.runtime === 'express' ? 'express' : 'vercel';
  const rawMax = Number(rec.maxDirectPartBytes);
  const maxDirectPartBytes =
    Number.isFinite(rawMax) && rawMax >= TELEGRAM_DIRECT_PART_BYTES
      ? Math.min(20 * 1024 * 1024, Math.floor(rawMax))
      : TELEGRAM_DIRECT_PART_BYTES;

  const rawLarge = Number(rec.recommendedLargeChunkBytes);
  const recommendedLargeChunkBytes =
    Number.isFinite(rawLarge) && rawLarge >= TELEGRAM_DIRECT_PART_BYTES
      ? Math.min(maxDirectPartBytes, Math.floor(rawLarge))
      : maxDirectPartBytes >= TELEGRAM_LARGE_PART_BYTES
      ? TELEGRAM_LARGE_PART_BYTES
      : TELEGRAM_DIRECT_PART_BYTES;

  const rawThreshold = Number(rec.largeChunkThresholdBytes);
  const largeChunkThresholdBytes =
    Number.isFinite(rawThreshold) && rawThreshold >= TELEGRAM_DIRECT_PART_BYTES
      ? Math.floor(rawThreshold)
      : TELEGRAM_LARGE_CHUNK_THRESHOLD_BYTES;

  return {
    runtime,
    maxDirectPartBytes,
    recommendedLargeChunkBytes,
    largeChunkThresholdBytes,
  };
}

export interface ResolvedUploadPlan {
  mode: 'single' | 'chunk';
  chunkSizeBytes: number;
  concurrency: number;
  chunkCount: number;
}

export function resolveTelegramUploadPlan(
  fileSizeBytes: number,
  caps?: Partial<TelegramUploadCapabilities> | null
): ResolvedUploadPlan {
  const safeSize = Number.isFinite(fileSizeBytes) && fileSizeBytes > 0 ? fileSizeBytes : 1;
  if (safeSize <= TELEGRAM_DIRECT_PART_BYTES) {
    return {
      mode: 'single',
      chunkSizeBytes: safeSize,
      concurrency: 1,
      chunkCount: 1,
    };
  }

  const normalizedCaps = normalizeTelegramUploadCapabilities(caps);
  const canUseLargeChunks =
    safeSize > normalizedCaps.largeChunkThresholdBytes &&
    normalizedCaps.maxDirectPartBytes >= TELEGRAM_LARGE_PART_BYTES &&
    normalizedCaps.recommendedLargeChunkBytes > TELEGRAM_DIRECT_PART_BYTES;

  const chunkSizeBytes = canUseLargeChunks
    ? normalizedCaps.recommendedLargeChunkBytes
    : TELEGRAM_DIRECT_PART_BYTES;
  const chunkCount = Math.ceil(safeSize / chunkSizeBytes);
  const concurrency = canUseLargeChunks ? Math.min(3, chunkCount) : Math.min(4, chunkCount);

  return {
    mode: 'chunk',
    chunkSizeBytes,
    concurrency,
    chunkCount,
  };
}

export interface UploadChunkRange {
  index: number;
  start: number;
  end: number;
}

export function computeUploadChunks(
  totalSize: number,
  chunkSizeBytes = UPLOAD_CHUNK_SIZE_BYTES
): UploadChunkRange[] {
  if (!Number.isFinite(totalSize) || totalSize <= 0 || chunkSizeBytes <= 0) {
    return [];
  }
  const chunks: UploadChunkRange[] = [];
  let index = 0;
  for (let start = 0; start < totalSize; start += chunkSizeBytes) {
    const end = Math.min(totalSize, start + chunkSizeBytes);
    chunks.push({ index, start, end });
    index += 1;
  }
  return chunks;
}

export interface UploadServerPayload {
  storageKey: string;
  sizeBytes: number;
  mimeType: string;
  originalName: string;
  storageProvider?: 'telegram' | 'local';
  telegramMessageId?: number;
  warning?: string;
}

export type UploadResponseRetryHint = 'none' | 'warmup' | 'auth' | 'spa_fallback';

export type ParsedUploadServerResponse =
  | { ok: true; data: UploadServerPayload }
  | { ok: false; retryable: UploadResponseRetryHint; message: string };

export type ParsedJsonApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; retryable: UploadResponseRetryHint; message: string };

function classifyNonJsonHtmlResponse(responseText: string): {
  retryable: UploadResponseRetryHint;
  message: string;
} {
  const sample = (responseText || '').slice(0, 2500).toLowerCase();

  if (sample.includes('<title>starting server') || sample.includes('warmup')) {
    return {
      retryable: 'warmup',
      message: 'Upload server is waking up. Please try again in a moment.',
    };
  }

  if (
    sample.includes('<title>cookie check') ||
    sample.includes('applet-auth-bridge') ||
    sample.includes('__aistudio_auth_token')
  ) {
    return {
      retryable: 'auth',
      message: 'Preview session expired. Please refresh the page and try uploading again.',
    };
  }

  if (
    sample.includes('<!doctype html') ||
    sample.includes('<html') ||
    sample.includes('<div id="root"') ||
    sample.includes('<title>flash cloud</title>')
  ) {
    return {
      retryable: 'spa_fallback',
      message:
        'Upload request hit the web page instead of the upload API. Refresh the page and try again.',
    };
  }

  return {
    retryable: 'none',
    message: 'Upload server returned an unexpected response. Please refresh the page and try again.',
  };
}

export function parseJsonApiResponse<T>(
  status: number,
  contentType: string,
  responseText: string,
  validator?: (obj: unknown) => obj is T
): ParsedJsonApiResult<T> {
  const trimmed = (responseText || '').trim();
  const normalizedCt = (contentType || '').toLowerCase();

  if (status >= 200 && status < 300) {
    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (
          parsed &&
          typeof parsed === 'object' &&
          'error' in parsed &&
          typeof (parsed as { error?: unknown }).error === 'string'
        ) {
          return {
            ok: false,
            retryable: 'none',
            message: (parsed as { error: string }).error,
          };
        }
        if (!validator || validator(parsed)) {
          return { ok: true, data: parsed as T };
        }
      } catch {
        // Non-JSON 2xx response; classify below
      }
    }

    if (normalizedCt.includes('text/html') || trimmed.startsWith('<')) {
      return {
        ok: false,
        ...classifyNonJsonHtmlResponse(trimmed),
      };
    }

    return {
      ok: false,
      retryable: trimmed ? 'none' : 'warmup',
      message: trimmed
        ? 'Upload server returned an unexpected response. Please refresh the page and try again.'
        : 'Upload server returned an empty response. Please try again.',
    };
  }

  if (trimmed) {
    try {
      const errObj = JSON.parse(trimmed) as { error?: unknown } | null;
      if (errObj && typeof errObj === 'object' && typeof errObj.error === 'string' && errObj.error) {
        return {
          ok: false,
          retryable: 'none',
          message: errObj.error,
        };
      }
    } catch {
      // Non-JSON error body
    }
  }

  if (status === 413) {
    return {
      ok: false,
      retryable: 'none',
      message: 'Upload request exceeded proxy chunk limit. Please try again.',
    };
  }

  if (status === 405) {
    return {
      ok: false,
      retryable: 'auth',
      message: 'Upload request was redirected. Please refresh the page and try again.',
    };
  }

  if (status === 502 || status === 503 || status === 504) {
    return {
      ok: false,
      retryable: 'warmup',
      message: `Upload server is temporarily unavailable (${status}). Please try again.`,
    };
  }

  return {
    ok: false,
    retryable: 'none',
    message: `Upload failed (${status})`,
  };
}

export function parseUploadServerResponse(
  status: number,
  contentType: string,
  responseText: string
): ParsedUploadServerResponse {
  const res = parseJsonApiResponse<Partial<UploadServerPayload>>(
    status,
    contentType,
    responseText,
    (obj): obj is Partial<UploadServerPayload> =>
      Boolean(
        obj &&
          typeof obj === 'object' &&
          typeof (obj as Partial<UploadServerPayload>).storageKey === 'string' &&
          (obj as Partial<UploadServerPayload>).storageKey!.trim().length > 0
      )
  );

  if (!res.ok) {
    return res;
  }

  const parsed = res.data;
  return {
    ok: true,
    data: {
      storageKey: parsed.storageKey!,
      sizeBytes: Number(parsed.sizeBytes) || 0,
      mimeType:
        typeof parsed.mimeType === 'string' && parsed.mimeType
          ? parsed.mimeType
          : 'application/octet-stream',
      originalName: typeof parsed.originalName === 'string' ? parsed.originalName : 'file',
      storageProvider:
        parsed.storageProvider === 'telegram' || parsed.storageProvider === 'local'
          ? parsed.storageProvider
          : undefined,
      telegramMessageId:
        typeof parsed.telegramMessageId === 'number' ? parsed.telegramMessageId : undefined,
      warning: typeof parsed.warning === 'string' ? parsed.warning : undefined,
    },
  };
}

export interface RecentItemRef {
  kind: 'folder' | 'file';
  id: string;
  openedAtMs: number;
}

export type ResolvedRecentItem =
  | { kind: 'folder'; item: CloudFolder }
  | { kind: 'file'; item: CloudFile };

export function recordRecentItem(
  list: RecentItemRef[],
  kind: 'folder' | 'file',
  id: string,
  maxStored = 12,
  nowMs = Date.now()
): RecentItemRef[] {
  const cleanId = id.trim();
  if (!cleanId) return list;
  const filtered = list.filter((entry) => !(entry.kind === kind && entry.id === cleanId));
  return [{ kind, id: cleanId, openedAtMs: nowMs }, ...filtered].slice(0, Math.max(1, maxStored));
}

export function resolveRecentItems(
  refs: RecentItemRef[],
  folders: CloudFolder[],
  files: CloudFile[],
  maxDisplay = 4
): ResolvedRecentItem[] {
  const folderMap = new Map<string, CloudFolder>();
  for (const folder of folders) {
    if (!folder.isTrashed && !folder.isLocked) {
      folderMap.set(folder.id, folder);
    }
  }
  const fileMap = new Map<string, CloudFile>();
  for (const file of files) {
    if (!file.isTrashed && !file.userDeleted && !file.isLocked) {
      fileMap.set(file.id, file);
    }
  }

  const resolved: ResolvedRecentItem[] = [];
  const seen = new Set<string>();

  for (const ref of refs) {
    if (resolved.length >= maxDisplay) break;
    const dedupeKey = `${ref.kind}:${ref.id}`;
    if (seen.has(dedupeKey)) continue;

    if (ref.kind === 'folder') {
      const folder = folderMap.get(ref.id);
      if (folder) {
        seen.add(dedupeKey);
        resolved.push({ kind: 'folder', item: folder });
      }
    } else {
      const file = fileMap.get(ref.id);
      if (file) {
        seen.add(dedupeKey);
        resolved.push({ kind: 'file', item: file });
      }
    }
  }

  return resolved;
}

export function validateLockerPin(pin: string): string | null {
  if (!pin || /\s/.test(pin)) {
    return 'Locker PIN must be 6 characters with no spaces.';
  }
  if (Array.from(pin).length !== SCHEMA_LIMITS.LOCKER_PIN_LENGTH) {
    return `Locker PIN must be exactly ${SCHEMA_LIMITS.LOCKER_PIN_LENGTH} characters.`;
  }
  return null;
}

export function generateLockerSalt(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashLockerPin(pin: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const hex = Array.from(new Uint8Array(derived))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `pbkdf2$${hex}`;
}

export async function verifyLockerPin(
  pin: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!pin || !salt || !expectedHash) return false;
  const computed = await hashLockerPin(pin, salt);
  if (computed.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i += 1) {
    diff |= computed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function isDeveloperAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === DEVELOPER_ADMIN_EMAIL;
}

export function isSuperAdminEmail(email?: string | null): boolean {
  return isDeveloperAdminEmail(email);
}

export function isActiveSubAdmin(
  user?: Pick<UserProfile, 'email' | 'isSubAdmin' | 'isBanned'> | null
): boolean {
  if (!user) return false;
  return (
    Boolean(user.isSubAdmin) &&
    !Boolean(user.isBanned) &&
    !isDeveloperAdminEmail(user.email)
  );
}

export function isAdminUser(
  user?: Pick<UserProfile, 'email' | 'isSubAdmin' | 'isBanned'> | null
): boolean {
  if (!user) return false;
  return isDeveloperAdminEmail(user.email) || isActiveSubAdmin(user);
}

export function canBanTargetUser(
  actor?: Pick<UserProfile, 'email' | 'isSubAdmin' | 'isBanned'> | null,
  target?: Pick<UserProfile, 'email' | 'isSubAdmin' | 'isBanned'> | null
): boolean {
  if (!actor || !target) return false;
  if (!isAdminUser(actor)) return false;
  if (isDeveloperAdminEmail(target.email)) return false;
  if (isDeveloperAdminEmail(actor.email)) return true;
  // Sub-admins can only ban/unban ordinary non-admin accounts
  return !Boolean(target.isSubAdmin);
}

export function canManageSubAdminRole(
  actor?: Pick<UserProfile, 'email' | 'isSubAdmin' | 'isBanned'> | null,
  target?: Pick<UserProfile, 'email'> | null
): boolean {
  if (!actor || !target) return false;
  return isDeveloperAdminEmail(actor.email) && !isDeveloperAdminEmail(target.email);
}

export function isDeveloperPortalUnlockPin(
  pin: string,
  email?: string | null,
  emailVerified = true
): boolean {
  return (
    pin === DEVELOPER_PORTAL_PIN &&
    Boolean(emailVerified) &&
    isDeveloperAdminEmail(email)
  );
}

export async function verifyAdminPortalPinUnlock(
  pin: string,
  options: {
    email?: string | null;
    isSubAdmin?: boolean;
    isBanned?: boolean;
    emailVerified?: boolean;
    customPinHash?: string;
    customPinSalt?: string;
  }
): Promise<boolean> {
  if (!options.emailVerified) return false;
  const eligible =
    isDeveloperAdminEmail(options.email) ||
    (Boolean(options.isSubAdmin) && !Boolean(options.isBanned));
  if (!eligible) return false;
  if (validateLockerPin(pin) !== null) return false;

  const customHash = (options.customPinHash || '').trim();
  const customSalt = (options.customPinSalt || '').trim();
  if (customHash && customSalt) {
    return verifyLockerPin(pin, customSalt, customHash);
  }
  return pin === DEVELOPER_PORTAL_PIN;
}

export function computeAdminUserSummaries(
  users: UserProfile[],
  folders: CloudFolder[],
  files: CloudFile[]
): AdminUserSummary[] {
  const folderMap = new Map<string, CloudFolder[]>();
  for (const folder of folders) {
    const list = folderMap.get(folder.ownerId);
    if (list) {
      list.push(folder);
    } else {
      folderMap.set(folder.ownerId, [folder]);
    }
  }

  const fileMap = new Map<string, CloudFile[]>();
  for (const file of files) {
    const list = fileMap.get(file.ownerId);
    if (list) {
      list.push(file);
    } else {
      fileMap.set(file.ownerId, [file]);
    }
  }

  return users.map((user) => {
    const userFolders = folderMap.get(user.uid) ?? [];
    const userFiles = fileMap.get(user.uid) ?? [];

    let totalBytes = 0;
    let standardBytes = 0;
    let lockerBytes = 0;
    let trashBytes = 0;
    let lockedFiles = 0;
    let trashedCount = 0;

    for (const file of userFiles) {
      const bytes = Number.isFinite(file.sizeBytes) && file.sizeBytes > 0 ? file.sizeBytes : 0;
      totalBytes += bytes;
      if (file.isTrashed || file.userDeleted) {
        trashBytes += bytes;
        trashedCount += 1;
      } else if (file.isLocked) {
        lockerBytes += bytes;
        lockedFiles += 1;
      } else {
        standardBytes += bytes;
      }
    }

    let lockedFolders = 0;
    for (const folder of userFolders) {
      if (folder.isTrashed) {
        trashedCount += 1;
      } else if (folder.isLocked) {
        lockedFolders += 1;
      }
    }

    return {
      user,
      totalBytes,
      standardBytes,
      lockerBytes,
      trashBytes,
      totalFiles: userFiles.length,
      totalFolders: userFolders.length,
      lockedFiles,
      lockedFolders,
      trashedCount,
      storageLabel: formatFileSize(totalBytes),
    };
  });
}

export function filterAdminDirectory(
  summaries: AdminUserSummary[],
  options: {
    searchQuery: string;
    statusFilter: AdminUserFilter;
    sortBy: AdminUserSort;
  }
): AdminUserSummary[] {
  const needle = options.searchQuery.trim().toLowerCase();

  const filtered = summaries.filter((entry) => {
    const isBanned = Boolean(entry.user.isBanned);
    if (options.statusFilter === 'active' && isBanned) return false;
    if (options.statusFilter === 'banned' && !isBanned) return false;
    if (options.statusFilter === 'admins' && !isAdminUser(entry.user)) return false;

    if (!needle) return true;
    const haystack = [
      entry.user.username,
      entry.user.email,
      entry.user.phone,
      entry.user.uid,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  });

  return [...filtered].sort((a, b) => {
    if (options.sortBy === 'username_asc') {
      return a.user.username.localeCompare(b.user.username);
    }
    if (options.sortBy === 'newest') {
      return (b.user.createdAtMs || 0) - (a.user.createdAtMs || 0);
    }
    if (b.totalBytes !== a.totalBytes) {
      return b.totalBytes - a.totalBytes;
    }
    return a.user.username.localeCompare(b.user.username);
  });
}

export function filterAdminUserItems(options: {
  ownerId: string;
  scope: AdminScopeFilter;
  activeFolderId: string;
  searchQuery: string;
  folders: CloudFolder[];
  files: CloudFile[];
}): { folders: CloudFolder[]; files: CloudFile[] } {
  const userFolders = options.folders.filter((f) => f.ownerId === options.ownerId);
  const userFiles = options.files.filter((f) => f.ownerId === options.ownerId);
  const needle = options.searchQuery.trim().toLowerCase();

  const matchesScopeFolder = (folder: CloudFolder): boolean => {
    if (options.scope === 'trash') return Boolean(folder.isTrashed);
    if (folder.isTrashed) return false;
    if (options.scope === 'drive') return !folder.isLocked;
    if (options.scope === 'locker') return Boolean(folder.isLocked);
    return true;
  };

  const matchesScopeFile = (file: CloudFile): boolean => {
    if (options.scope === 'trash') return Boolean(file.isTrashed || file.userDeleted);
    if (file.isTrashed || file.userDeleted) return false;
    if (options.scope === 'drive') return !file.isLocked;
    if (options.scope === 'locker') return Boolean(file.isLocked);
    return true;
  };

  const scopedFolders = userFolders.filter(matchesScopeFolder);
  const scopedFiles = userFiles.filter(matchesScopeFile);

  if (needle) {
    return {
      folders: scopedFolders
        .filter((f) => f.name.toLowerCase().includes(needle))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
      files: scopedFiles
        .filter((f) => f.name.toLowerCase().includes(needle))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    };
  }

  const scopedFolderIds = new Set(scopedFolders.map((f) => f.id));

  if (options.activeFolderId) {
    return {
      folders: scopedFolders
        .filter((f) => f.parentId === options.activeFolderId)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
      files: scopedFiles
        .filter((f) => f.folderId === options.activeFolderId)
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    };
  }

  return {
    folders: scopedFolders
      .filter((f) => !f.parentId || !scopedFolderIds.has(f.parentId))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    files: scopedFiles
      .filter((f) => !f.folderId || !scopedFolderIds.has(f.folderId))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs),
  };
}

export interface PlatformStorageBreakdown {
  totalBytes: number;
  driveBytes: number;
  lockerBytes: number;
  trashBytes: number;
  byCategory: Record<FileCategory, { count: number; bytes: number }>;
}

export function computePlatformStorageBreakdown(files: CloudFile[]): PlatformStorageBreakdown {
  const byCategory: PlatformStorageBreakdown['byCategory'] = {
    image: { count: 0, bytes: 0 },
    video: { count: 0, bytes: 0 },
    audio: { count: 0, bytes: 0 },
    document: { count: 0, bytes: 0 },
    other: { count: 0, bytes: 0 },
  };

  let totalBytes = 0;
  let driveBytes = 0;
  let lockerBytes = 0;
  let trashBytes = 0;

  for (const file of files) {
    const bytes = Number.isFinite(file.sizeBytes) && file.sizeBytes > 0 ? file.sizeBytes : 0;
    totalBytes += bytes;
    if (file.isTrashed || file.userDeleted) {
      trashBytes += bytes;
    } else if (file.isLocked) {
      lockerBytes += bytes;
    } else {
      driveBytes += bytes;
    }
    const cat = byCategory[file.category] ? file.category : 'other';
    byCategory[cat].count += 1;
    byCategory[cat].bytes += bytes;
  }

  return {
    totalBytes,
    driveBytes,
    lockerBytes,
    trashBytes,
    byCategory,
  };
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildAdminUsersCsv(summaries: AdminUserSummary[]): string {
  const header = [
    'UID',
    'Username',
    'Email',
    'Phone',
    'Status',
    'Files',
    'Folders',
    'Locked Items',
    'Storage Used',
    'Storage Bytes',
  ];
  const rows = summaries.map((entry) => [
    entry.user.uid,
    entry.user.username,
    entry.user.email,
    entry.user.phone || '',
    entry.user.isBanned ? 'Banned' : 'Active',
    entry.totalFiles,
    entry.totalFolders,
    entry.lockedFiles + entry.lockedFolders,
    entry.storageLabel,
    entry.totalBytes,
  ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export interface FirebaseClientConfigShape {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
  oAuthClientId?: string;
  recaptchaSiteKey?: string;
  firestoreDatabaseId?: string;
}

export interface FirebaseClientEnvOverrides {
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_STORAGE_BUCKET?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
  VITE_FIREBASE_MEASUREMENT_ID?: string;
  VITE_FIREBASE_DATABASE_ID?: string;
}

function pickEnvString(override: string | undefined, fallback: string | undefined): string {
  const trimmed = typeof override === 'string' ? override.trim() : '';
  return trimmed || fallback || '';
}

export function resolveFirebaseClientConfig(
  baseConfig: FirebaseClientConfigShape,
  env: FirebaseClientEnvOverrides = {}
): FirebaseClientConfigShape {
  const projectId = pickEnvString(env.VITE_FIREBASE_PROJECT_ID, baseConfig.projectId);
  const explicitAuthDomain =
    typeof env.VITE_FIREBASE_AUTH_DOMAIN === 'string'
      ? env.VITE_FIREBASE_AUTH_DOMAIN.trim()
      : '';
  const hasCustomProject =
    Boolean(env.VITE_FIREBASE_PROJECT_ID?.trim()) &&
    env.VITE_FIREBASE_PROJECT_ID!.trim() !== baseConfig.projectId;

  return {
    ...baseConfig,
    apiKey: pickEnvString(env.VITE_FIREBASE_API_KEY, baseConfig.apiKey),
    authDomain:
      explicitAuthDomain ||
      (hasCustomProject ? `${projectId}.firebaseapp.com` : baseConfig.authDomain),
    projectId,
    storageBucket: pickEnvString(env.VITE_FIREBASE_STORAGE_BUCKET, baseConfig.storageBucket),
    messagingSenderId: pickEnvString(
      env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      baseConfig.messagingSenderId
    ),
    appId: pickEnvString(env.VITE_FIREBASE_APP_ID, baseConfig.appId),
    measurementId: pickEnvString(env.VITE_FIREBASE_MEASUREMENT_ID, baseConfig.measurementId),
    firestoreDatabaseId: pickEnvString(
      env.VITE_FIREBASE_DATABASE_ID,
      baseConfig.firestoreDatabaseId
    ),
  };
}

export interface FormattedGoogleAuthError {
  code: string;
  message: string;
  unauthorizedDomain?: string;
  firebaseProjectId?: string;
}

function extractFirebaseAuthCode(error: unknown): string {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code.trim();
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i) || msg.match(/\b(auth\/[a-z0-9-]+)\b/i);
  return match ? match[1].toLowerCase() : '';
}

export function formatGoogleAuthError(
  error: unknown,
  context: { hostname?: string; projectId?: string } = {}
): FormattedGoogleAuthError {
  const code = extractFirebaseAuthCode(error);
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const hostname = (context.hostname || '').trim();
  const projectId = (context.projectId || '').trim();

  if (code === 'auth/unauthorized-domain' || rawMessage.includes('auth/unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      message: hostname
        ? `Domain "${hostname}" is not authorized for Gmail Sign-In in Firebase.`
        : 'This domain is not authorized for Gmail Sign-In in Firebase.',
      unauthorizedDomain: hostname || undefined,
      firebaseProjectId: projectId || undefined,
    };
  }

  if (code === 'auth/popup-closed-by-user' || rawMessage.includes('popup-closed-by-user')) {
    return {
      code: 'auth/popup-closed-by-user',
      message: 'Sign-in window was closed. Please try again.',
    };
  }

  if (code === 'auth/popup-blocked' || rawMessage.includes('popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      message:
        'Sign-in popup was blocked by your browser. Allow popups for this site and try again.',
    };
  }

  if (
    code === 'auth/cancelled-popup-request' ||
    rawMessage.includes('cancelled-popup-request')
  ) {
    return {
      code: 'auth/cancelled-popup-request',
      message: 'Sign-in request was interrupted. Click Log in with Gmail again.',
    };
  }

  if (
    code === 'auth/operation-not-allowed' ||
    rawMessage.includes('operation-not-allowed')
  ) {
    return {
      code: 'auth/operation-not-allowed',
      message:
        'Google Sign-In is disabled in Firebase Authentication for this project. Enable Google provider in Firebase Console.',
    };
  }

  if (
    code === 'auth/network-request-failed' ||
    rawMessage.includes('network-request-failed')
  ) {
    return {
      code: 'auth/network-request-failed',
      message: 'Network error while connecting to Google Sign-In. Please check your connection.',
    };
  }

  return {
    code: code || 'auth/unknown',
    message: rawMessage || 'Google Sign-In failed.',
  };
}

export const DEFAULT_CANONICAL_APP_ORIGIN = 'https://flash-cloud.vercel.app';

export interface SupabaseClientConfigShape {
  url: string;
  anonKey: string;
  storageBucket: string;
  publicSiteUrl?: string;
  vercelEnv?: string;
  hasUrl: boolean;
  hasKey: boolean;
  configured: boolean;
}

export interface SupabaseClientEnvOverrides {
  url?: string;
  anonKey?: string;
  storageBucket?: string;
  publicSiteUrl?: string;
  vercelEnv?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY?: string;
  VITE_SUPABASE_STORAGE_BUCKET?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY?: string;
  NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET?: string;
  PUBLIC_SUPABASE_URL?: string;
  PUBLIC_SUPABASE_ANON_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_STORAGE_BUCKET?: string;
  VITE_PUBLIC_SITE_URL?: string;
  VITE_SITE_URL?: string;
  VITE_PUBLIC_APP_URL?: string;
  PUBLIC_SITE_URL?: string;
  PUBLIC_APP_URL?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  VERCEL_ENV?: string;
}

export function cleanEnvValue(raw?: unknown): string {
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

function normalizeSupabaseUrl(raw?: unknown): string {
  let cleaned = cleanEnvValue(raw).replace(/\/+$/, '');
  if (!cleaned) return '';
  if (!/^https?:\/\//i.test(cleaned) && /^[a-z0-9-]+\.supabase\.[a-z]{2,}$/i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }
  return cleaned;
}

function pickFirstEnvValue(candidates: unknown[]): string {
  for (const candidate of candidates) {
    const cleaned = cleanEnvValue(candidate);
    if (cleaned) return cleaned;
  }
  return '';
}

export function resolveSupabaseClientConfig(
  env: SupabaseClientEnvOverrides = {}
): SupabaseClientConfigShape {
  const rawUrl = pickFirstEnvValue([
    env.VITE_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.PUBLIC_SUPABASE_URL,
    env.SUPABASE_URL,
    env.url,
  ]);
  const url = normalizeSupabaseUrl(rawUrl);
  const anonKey = pickFirstEnvValue([
    env.VITE_SUPABASE_ANON_KEY,
    env.VITE_SUPABASE_PUBLISHABLE_KEY,
    env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
    env.PUBLIC_SUPABASE_ANON_KEY,
    env.SUPABASE_ANON_KEY,
    env.SUPABASE_PUBLISHABLE_KEY,
    env.anonKey,
  ]);
  const storageBucket =
    pickFirstEnvValue([
      env.VITE_SUPABASE_STORAGE_BUCKET,
      env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET,
      env.SUPABASE_STORAGE_BUCKET,
      env.storageBucket,
    ]) || 'flashcloud-files';

  const rawPublicSiteUrl = pickFirstEnvValue([
    env.VITE_PUBLIC_SITE_URL,
    env.VITE_SITE_URL,
    env.VITE_PUBLIC_APP_URL,
    env.PUBLIC_SITE_URL,
    env.PUBLIC_APP_URL,
    env.NEXT_PUBLIC_SITE_URL,
    env.publicSiteUrl,
    env.VERCEL_PROJECT_PRODUCTION_URL,
  ]);
  const publicSiteUrl = normalizeOriginInput(rawPublicSiteUrl);
  const vercelEnv = pickFirstEnvValue([env.vercelEnv, env.VERCEL_ENV]).toLowerCase();

  const hasUrl = /^https?:\/\/[^/\s]+/i.test(url);
  const hasKey = anonKey.length > 0;

  return {
    url: hasUrl ? url : '',
    anonKey,
    storageBucket,
    ...(publicSiteUrl ? { publicSiteUrl } : {}),
    ...(vercelEnv ? { vercelEnv } : {}),
    hasUrl,
    hasKey,
    configured: Boolean(hasUrl && hasKey),
  };
}

export function buildMissingSupabaseMessage(status?: {
  hasUrl?: boolean;
  hasKey?: boolean;
}): string {
  const hasUrl = Boolean(status?.hasUrl);
  const hasKey = Boolean(status?.hasKey);

  if (!hasUrl && !hasKey) {
    return 'Supabase URL and Anon/Publishable Key are missing in this live build. If you already added them in Vercel, trigger a fresh Redeploy for Production.';
  }
  if (!hasUrl) {
    return 'Supabase Project URL (VITE_SUPABASE_URL) is missing or invalid in this live build.';
  }
  if (!hasKey) {
    return 'Supabase Anon/Publishable Key (VITE_SUPABASE_ANON_KEY) is missing in this live build.';
  }
  return 'Supabase is ready.';
}

export function extractSupabaseProjectRef(supabaseUrl: string): string {
  const cleaned = cleanEnvValue(supabaseUrl);
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.[a-z]{2,}$/i);
    return match ? match[1] : '';
  } catch {
    return '';
  }
}

export interface SupabaseDashboardLinks {
  projectRef: string;
  sqlEditorUrl: string;
  authProvidersUrl: string;
  urlConfigUrl: string;
  googleCallbackUrl: string;
}

export function buildSupabaseDashboardLinks(supabaseUrl: string): SupabaseDashboardLinks {
  const projectRef = extractSupabaseProjectRef(supabaseUrl);
  const baseDashboard = projectRef
    ? `https://supabase.com/dashboard/project/${projectRef}`
    : 'https://supabase.com/dashboard';

  return {
    projectRef,
    sqlEditorUrl: projectRef ? `${baseDashboard}/sql/new` : baseDashboard,
    authProvidersUrl: projectRef ? `${baseDashboard}/auth/providers` : baseDashboard,
    urlConfigUrl: projectRef ? `${baseDashboard}/auth/url-configuration` : baseDashboard,
    googleCallbackUrl: projectRef ? `https://${projectRef}.supabase.co/auth/v1/callback` : '',
  };
}

export type SupabaseTableProbeStatus = 'ready' | 'missing' | 'error';

export function classifySupabaseTableProbe(
  status: number,
  bodyText = ''
): SupabaseTableProbeStatus {
  const lower = (bodyText || '').toLowerCase();
  const isMissingSchemaText =
    lower.includes('pgrst205') ||
    lower.includes('pgrst204') ||
    lower.includes('42p01') ||
    lower.includes('42703') ||
    lower.includes('could not find the table') ||
    lower.includes('could not find the') ||
    lower.includes('schema cache') ||
    lower.includes('does not exist');

  if (status === 404 || isMissingSchemaText) {
    return 'missing';
  }
  if ((status >= 200 && status < 300) || status === 401 || status === 403 || status === 406) {
    return 'ready';
  }
  return 'error';
}

export interface FormattedSupabaseAuthError {
  code: string;
  message: string;
  setupHint?: string;
  currentOrigin?: string;
}

export function formatSupabaseAuthError(
  error: unknown,
  context: { origin?: string; hasUrl?: boolean; hasKey?: boolean } = {}
): FormattedSupabaseAuthError {
  const rawMessage =
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message || '')
      : String(error ?? '');
  const rawCode =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const lower = rawMessage.toLowerCase();
  const origin = (context.origin || '').trim();

  if (lower.includes('supabase keys missing') || lower.includes('not configured yet')) {
    return {
      code: 'supabase/missing-config',
      message: buildMissingSupabaseMessage({ hasUrl: context.hasUrl, hasKey: context.hasKey }),
      setupHint:
        'In Vercel Project Settings -> Environment Variables, make sure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are checked for Production, then click Redeploy on the latest deployment.',
    };
  }

  if (
    rawCode === '42703' ||
    lower.includes('pgrst205') ||
    lower.includes('pgrst204') ||
    lower.includes('could not find the table') ||
    lower.includes('does not exist') ||
    lower.includes('schema cache')
  ) {
    return {
      code: 'supabase/schema-missing',
      message: 'Your Supabase database tables or columns need a quick SQL update.',
      setupHint:
        'Open the Setup Guide & Live Check below, copy the SQL script, and click Run inside your Supabase SQL Editor.',
    };
  }

  if (
    rawCode === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('violates row-level security policy') ||
    lower.includes('permission denied for table')
  ) {
    const tableMatch = rawMessage.match(/table\s+"?([a-z_]+)"?/i);
    const tableName = tableMatch?.[1] || 'database';
    return {
      code: 'supabase/rls-policy-error',
      message: `Supabase blocked the operation due to missing or outdated Row-Level Security (RLS) policies on "${tableName}".`,
      setupHint:
        'Open Setup Guide & Live Check, click Copy SQL, paste it into your Supabase SQL Editor, and click Run to apply all table and RLS policies.',
    };
  }

  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return {
      code: 'supabase/google-provider-disabled',
      message: 'Google Sign-In is not enabled in your Supabase project yet.',
      setupHint:
        'Open Supabase Dashboard -> Authentication -> Providers -> Google and add your Google OAuth Client ID and Secret.',
      currentOrigin: origin || undefined,
    };
  }

  if (
    lower.includes('pkce') ||
    lower.includes('code verifier') ||
    lower.includes('both auth code') ||
    lower.includes('bad_oauth_state') ||
    (lower.includes('redirect') && (lower.includes('not allowed') || lower.includes('invalid')))
  ) {
    const resolvedOrigin = origin
      ? resolveCanonicalOAuthRedirect(origin).canonicalOrigin
      : '';
    const exactOrigin = resolvedOrigin ? `${resolvedOrigin}/` : '';
    const wildcardOrigin = resolvedOrigin ? `${resolvedOrigin}/**` : '';
    return {
      code: 'supabase/redirect-url-not-allowed',
      message: resolvedOrigin
        ? `Google Sign-In redirect for "${resolvedOrigin}" is not allowlisted in Supabase yet (which sends users back to Vercel's login page on other devices).`
        : 'This domain is not in your Supabase Redirect URLs allowlist.',
      setupHint: resolvedOrigin
        ? `Open Supabase Dashboard -> Authentication -> URL Configuration: set Site URL to "${resolvedOrigin}" and add "${wildcardOrigin}" and "${exactOrigin}" under Redirect URLs.`
        : 'Open Supabase Dashboard -> Authentication -> URL Configuration and update Site URL and Redirect URLs to match this domain.',
      currentOrigin: wildcardOrigin || resolvedOrigin || undefined,
    };
  }

  if (lower.includes('access_denied') || lower.includes('user_cancelled')) {
    return {
      code: 'supabase/oauth-cancelled',
      message: 'Google Sign-In was cancelled. Please try again.',
    };
  }

  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return {
      code: 'supabase/network-error',
      message: 'Could not reach Supabase Auth. Check your VITE_SUPABASE_URL and internet connection.',
    };
  }

  return {
    code: 'supabase/auth-error',
    message: rawMessage || 'Google Sign-In with Supabase failed.',
  };
}

export function toggleIdInSet(current: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(current);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

export function pruneSelectedIds<T extends { id: string }>(
  selectedIds: ReadonlySet<string>,
  visibleItems: readonly T[]
): Set<string> {
  if (selectedIds.size === 0) return new Set();
  const visibleSet = new Set(visibleItems.map((item) => item.id));
  const next = new Set<string>();
  for (const id of selectedIds) {
    if (visibleSet.has(id)) {
      next.add(id);
    }
  }
  return next;
}

export function buildBulkDeletePlan(
  selectedFolders: readonly CloudFolder[],
  selectedFiles: readonly CloudFile[],
  allFolders: readonly CloudFolder[],
  allFiles: readonly CloudFile[]
): {
  foldersToDelete: Array<{
    folder: CloudFolder;
    subtreeFiles: CloudFile[];
    subtreeFolderIds: string[];
  }>;
  standaloneFilesToDelete: CloudFile[];
} {
  const coveredFolderIds = new Set<string>();
  const coveredFileIds = new Set<string>();
  const foldersToDelete: Array<{
    folder: CloudFolder;
    subtreeFiles: CloudFile[];
    subtreeFolderIds: string[];
  }> = [];

  for (const folder of selectedFolders) {
    if (coveredFolderIds.has(folder.id)) continue;
    const subtree = collectFolderSubtree(folder.id, [...allFolders], [...allFiles]);
    for (const id of subtree.folderIds) coveredFolderIds.add(id);
    for (const f of subtree.files) coveredFileIds.add(f.id);
    foldersToDelete.push({
      folder,
      subtreeFiles: subtree.files,
      subtreeFolderIds: subtree.folderIds,
    });
  }

  const standaloneFilesToDelete = selectedFiles.filter((file) => !coveredFileIds.has(file.id));
  return { foldersToDelete, standaloneFilesToDelete };
}

export interface MergeUploadQueueResult {
  nextFiles: File[];
  addedCount: number;
  oversizedFiles: File[];
  skippedDuplicateCount: number;
  overflowCount: number;
}

export function mergeUploadQueueFiles(
  existing: readonly File[],
  incoming: readonly File[],
  maxFiles = MAX_BATCH_UPLOAD_FILES,
  maxFileBytes = MAX_UPLOAD_FILE_BYTES
): MergeUploadQueueResult {
  const nextFiles = [...existing];
  const seenKeys = new Set(
    existing.map((f) => `${f.name}::${f.size}::${f.lastModified}`)
  );
  const oversizedFiles: File[] = [];
  let addedCount = 0;
  let skippedDuplicateCount = 0;
  let overflowCount = 0;

  for (const file of incoming) {
    if (file.size > maxFileBytes) {
      oversizedFiles.push(file);
      continue;
    }
    const key = `${file.name}::${file.size}::${file.lastModified}`;
    if (seenKeys.has(key)) {
      skippedDuplicateCount += 1;
      continue;
    }
    if (Number.isFinite(maxFiles) && nextFiles.length >= maxFiles) {
      overflowCount += 1;
      continue;
    }
    seenKeys.add(key);
    nextFiles.push(file);
    addedCount += 1;
  }

  return {
    nextFiles,
    addedCount,
    oversizedFiles,
    skippedDuplicateCount,
    overflowCount,
  };
}

export interface BatchUploadProgressSummary {
  totalFiles: number;
  completedFiles: number;
  totalBytes: number;
  uploadedBytes: number;
  overallPercent: number;
}

export function computeBatchUploadProgress(
  files: readonly Pick<File, 'size'>[],
  progressMap: Readonly<Record<number, number>>
): BatchUploadProgressSummary {
  const totalFiles = files.length;
  if (totalFiles === 0) {
    return {
      totalFiles: 0,
      completedFiles: 0,
      totalBytes: 0,
      uploadedBytes: 0,
      overallPercent: 0,
    };
  }

  let completedFiles = 0;
  let totalBytes = 0;
  let uploadedBytes = 0;
  let pctSum = 0;

  for (let i = 0; i < totalFiles; i += 1) {
    const size = Math.max(0, Number(files[i].size) || 0);
    const rawPct = progressMap[i] ?? 0;
    const pct = Number.isFinite(rawPct) ? Math.min(100, Math.max(0, rawPct)) : 0;
    if (pct >= 100) {
      completedFiles += 1;
    }
    totalBytes += size;
    uploadedBytes += size * (pct / 100);
    pctSum += pct;
  }

  const overallPercent =
    totalBytes > 0
      ? Math.min(100, Math.max(0, Math.round((uploadedBytes / totalBytes) * 100)))
      : Math.min(100, Math.max(0, Math.round(pctSum / totalFiles)));

  return {
    totalFiles,
    completedFiles,
    totalBytes: totalBytes,
    uploadedBytes: Math.round(uploadedBytes),
    overallPercent,
  };
}

export interface UploadThroughputTracker {
  startedAtMs: number;
  lastSampleMs: number;
  lastBytes: number;
  emaBytesPerSec: number;
}

export interface UploadSpeedAndEta {
  bytesPerSec: number | null;
  etaSeconds: number | null;
  isCalculating: boolean;
  isFinalizing: boolean;
}

export function advanceUploadThroughputTracker(
  tracker: UploadThroughputTracker | null,
  uploadedBytes: number,
  nowMs: number
): UploadThroughputTracker {
  const safeBytes = Math.max(0, Number.isFinite(uploadedBytes) ? uploadedBytes : 0);
  if (!tracker) {
    return {
      startedAtMs: nowMs,
      lastSampleMs: nowMs,
      lastBytes: safeBytes,
      emaBytesPerSec: 0,
    };
  }
  if (safeBytes <= tracker.lastBytes) {
    return tracker;
  }

  const deltaBytes = safeBytes - tracker.lastBytes;
  const dtSec = Math.max(0.15, (nowMs - tracker.lastSampleMs) / 1000);
  const elapsedSec = Math.max(0.35, (nowMs - tracker.startedAtMs) / 1000);
  const instantBps = deltaBytes / dtSec;
  const overallAvgBps = safeBytes / elapsedSec;

  const nextEma =
    tracker.emaBytesPerSec <= 0
      ? Math.min(instantBps, overallAvgBps * 2.5)
      : tracker.emaBytesPerSec * 0.65 + instantBps * 0.35;

  return {
    startedAtMs: tracker.startedAtMs,
    lastSampleMs: nowMs,
    lastBytes: safeBytes,
    emaBytesPerSec: Number.isFinite(nextEma) && nextEma > 0 ? nextEma : tracker.emaBytesPerSec,
  };
}

export function estimateUploadSpeedAndEta(params: {
  tracker: UploadThroughputTracker | null;
  uploadedBytes: number;
  totalBytes: number;
  nowMs: number;
  isFinalizing?: boolean;
}): UploadSpeedAndEta {
  const { tracker, uploadedBytes, totalBytes, nowMs, isFinalizing = false } = params;
  const safeTotal = Math.max(0, Number.isFinite(totalBytes) ? totalBytes : 0);
  const safeUploaded = Math.min(
    safeTotal,
    Math.max(0, Number.isFinite(uploadedBytes) ? uploadedBytes : 0)
  );

  if (isFinalizing) {
    return {
      bytesPerSec: tracker && tracker.emaBytesPerSec > 0 ? tracker.emaBytesPerSec : null,
      etaSeconds: null,
      isCalculating: false,
      isFinalizing: true,
    };
  }

  if (safeTotal <= 0 || safeUploaded >= safeTotal) {
    return {
      bytesPerSec: tracker && tracker.emaBytesPerSec > 0 ? tracker.emaBytesPerSec : null,
      etaSeconds: 0,
      isCalculating: false,
      isFinalizing: false,
    };
  }

  if (!tracker || safeUploaded <= 0) {
    return {
      bytesPerSec: null,
      etaSeconds: null,
      isCalculating: true,
      isFinalizing: false,
    };
  }

  const elapsedSec = Math.max(0, (nowMs - tracker.startedAtMs) / 1000);
  if (elapsedSec < 0.6 && safeUploaded < safeTotal * 0.05 && tracker.emaBytesPerSec <= 0) {
    return {
      bytesPerSec: null,
      etaSeconds: null,
      isCalculating: true,
      isFinalizing: false,
    };
  }

  const avgBps = safeUploaded / Math.max(0.25, elapsedSec);
  const staleSec = Math.max(0, (nowMs - tracker.lastSampleMs) / 1000);
  let effectiveBps = tracker.emaBytesPerSec > 0 ? tracker.emaBytesPerSec : avgBps;

  // Gently blend down toward cumulative average if no new chunk/XHR ticks arrived recently
  if (staleSec > 3 && avgBps < effectiveBps) {
    effectiveBps = effectiveBps * 0.5 + avgBps * 0.5;
  }

  if (!Number.isFinite(effectiveBps) || effectiveBps < 64) {
    return {
      bytesPerSec: null,
      etaSeconds: null,
      isCalculating: true,
      isFinalizing: false,
    };
  }

  const remainingBytes = Math.max(0, safeTotal - safeUploaded);
  const rawEta = remainingBytes / effectiveBps;
  const adjustedEta = staleSec <= rawEta ? rawEta - staleSec * 0.85 : Math.max(1, remainingBytes / Math.max(64, avgBps));

  if (!Number.isFinite(adjustedEta) || adjustedEta > 99 * 3600) {
    return {
      bytesPerSec: effectiveBps,
      etaSeconds: null,
      isCalculating: true,
      isFinalizing: false,
    };
  }

  return {
    bytesPerSec: effectiveBps,
    etaSeconds: Math.max(1, Math.ceil(adjustedEta)),
    isCalculating: false,
    isFinalizing: false,
  };
}

export const RECENT_UPLOAD_SPEED_STORAGE_KEY = 'flash_cloud_recent_upload_speed_v1';
export const RECENT_UPLOAD_SPEED_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DEFAULT_BASELINE_UPLOAD_BYTES_PER_SEC = Math.round(1.5 * 1024 * 1024);
export const MIN_BASELINE_UPLOAD_BYTES_PER_SEC = 64 * 1024;
export const MAX_BASELINE_UPLOAD_BYTES_PER_SEC = 100 * 1024 * 1024;

export interface RecentUploadSpeedSnapshot {
  version: 1;
  bytesPerSec: number;
  recordedAtMs: number;
}

export type BaselineUploadSpeedSource = 'recent' | 'network' | 'default';

export interface BaselineUploadSpeedResult {
  bytesPerSec: number;
  source: BaselineUploadSpeedSource;
}

function clampBaselineUploadSpeed(bytesPerSec: number): number {
  return Math.min(
    MAX_BASELINE_UPLOAD_BYTES_PER_SEC,
    Math.max(MIN_BASELINE_UPLOAD_BYTES_PER_SEC, Math.round(bytesPerSec))
  );
}

export function serializeRecentUploadSpeedSnapshot(
  bytesPerSec: number,
  nowMs = Date.now()
): string | null {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return null;
  const payload: RecentUploadSpeedSnapshot = {
    version: 1,
    bytesPerSec: clampBaselineUploadSpeed(bytesPerSec),
    recordedAtMs: Math.max(0, Math.round(nowMs)),
  };
  return JSON.stringify(payload);
}

export function parseRecentUploadSpeedSnapshot(
  raw: string | null | undefined,
  nowMs = Date.now()
): RecentUploadSpeedSnapshot | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RecentUploadSpeedSnapshot>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.bytesPerSec !== 'number' ||
      !Number.isFinite(parsed.bytesPerSec) ||
      parsed.bytesPerSec <= 0 ||
      typeof parsed.recordedAtMs !== 'number' ||
      !Number.isFinite(parsed.recordedAtMs) ||
      parsed.recordedAtMs <= 0
    ) {
      return null;
    }
    const ageMs = nowMs - parsed.recordedAtMs;
    if (ageMs < -60_000 || ageMs > RECENT_UPLOAD_SPEED_TTL_MS) {
      return null;
    }
    return {
      version: 1,
      bytesPerSec: clampBaselineUploadSpeed(parsed.bytesPerSec),
      recordedAtMs: parsed.recordedAtMs,
    };
  } catch {
    return null;
  }
}

export function resolveBaselineUploadSpeed(params: {
  savedSnapshot: RecentUploadSpeedSnapshot | null;
  downlinkMbps?: number | null;
}): BaselineUploadSpeedResult {
  const { savedSnapshot, downlinkMbps } = params;
  if (savedSnapshot && Number.isFinite(savedSnapshot.bytesPerSec) && savedSnapshot.bytesPerSec > 0) {
    return {
      bytesPerSec: clampBaselineUploadSpeed(savedSnapshot.bytesPerSec),
      source: 'recent',
    };
  }

  if (typeof downlinkMbps === 'number' && Number.isFinite(downlinkMbps) && downlinkMbps > 0) {
    // Residential / mobile upload throughput is typically ~35-40% of reported downlink Mbps
    const conservativeUploadBps = ((downlinkMbps * 1_000_000) / 8) * 0.4;
    return {
      bytesPerSec: Math.min(25 * 1024 * 1024, Math.max(128 * 1024, Math.round(conservativeUploadBps))),
      source: 'network',
    };
  }

  return {
    bytesPerSec: DEFAULT_BASELINE_UPLOAD_BYTES_PER_SEC,
    source: 'default',
  };
}

export function estimatePreUploadTotalEta(params: {
  totalBytes: number;
  baselineBytesPerSec: number;
}): number | null {
  const { totalBytes, baselineBytesPerSec } = params;
  if (
    !Number.isFinite(totalBytes) ||
    totalBytes <= 0 ||
    !Number.isFinite(baselineBytesPerSec) ||
    baselineBytesPerSec <= 0
  ) {
    return null;
  }
  const seconds = totalBytes / baselineBytesPerSec;
  if (!Number.isFinite(seconds) || seconds > 99 * 3600) {
    return null;
  }
  return Math.max(1, Math.ceil(seconds));
}

export interface DuplicateUploadMatch {
  index: number;
  file: File;
  signature: string;
  existingFile: CloudFile;
}

export interface DuplicateUploadInspection {
  matches: DuplicateUploadMatch[];
  unacknowledgedMatches: DuplicateUploadMatch[];
  matchedIndices: Set<number>;
  unacknowledgedIndices: Set<number>;
  matchByIndex: Record<number, CloudFile>;
}

export function buildExistingFileSignature(name: string, sizeBytes: number): string {
  const normalizedName = String(name || '').trim().toLowerCase();
  const normalizedSize = Math.max(0, Math.round(Number(sizeBytes) || 0));
  return `${normalizedName}::${normalizedSize}`;
}

export function inspectQueueDuplicates(
  queuedFiles: readonly File[],
  existingFiles: readonly CloudFile[],
  acknowledgedSignatures?: ReadonlySet<string>
): DuplicateUploadInspection {
  const existingBySignature = new Map<string, CloudFile>();
  for (const item of existingFiles) {
    if (item.isTrashed || item.userDeleted) continue;
    const sig = buildExistingFileSignature(item.name, item.sizeBytes);
    if (!existingBySignature.has(sig)) {
      existingBySignature.set(sig, item);
    }
  }

  const matches: DuplicateUploadMatch[] = [];
  const unacknowledgedMatches: DuplicateUploadMatch[] = [];
  const matchedIndices = new Set<number>();
  const unacknowledgedIndices = new Set<number>();
  const matchByIndex: Record<number, CloudFile> = {};

  for (let i = 0; i < queuedFiles.length; i += 1) {
    const file = queuedFiles[i];
    const sig = buildExistingFileSignature(file.name, file.size);
    const existingFile = existingBySignature.get(sig);
    if (!existingFile) continue;

    const match: DuplicateUploadMatch = {
      index: i,
      file,
      signature: sig,
      existingFile,
    };
    matches.push(match);
    matchedIndices.add(i);
    matchByIndex[i] = existingFile;

    if (!acknowledgedSignatures || !acknowledgedSignatures.has(sig)) {
      unacknowledgedMatches.push(match);
      unacknowledgedIndices.add(i);
    }
  }

  return {
    matches,
    unacknowledgedMatches,
    matchedIndices,
    unacknowledgedIndices,
    matchByIndex,
  };
}

export function filterOutDuplicateQueueFiles(
  queuedFiles: readonly File[],
  matchedIndices: ReadonlySet<number>
): File[] {
  if (matchedIndices.size === 0) return [...queuedFiles];
  return queuedFiles.filter((_, idx) => !matchedIndices.has(idx));
}

export const PERSISTENT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days automatic sign-in

export interface PersistentSessionSnapshot {
  version: 1;
  uid: string;
  profile: {
    uid: string;
    username: string;
    usernameKey?: string;
    email: string;
    phone: string;
    photoURL: string;
    isBanned?: boolean;
    bannedAt?: string;
    createdAtMs?: number;
    updatedAtMs?: number;
    hasLockerPin?: boolean;
  };
  authMeta: {
    email: string;
    emailVerified: boolean;
    photoUrl: string;
  };
  signedInAtMs: number;
  expiresAtMs: number;
}

export function buildPersistentSessionSnapshot(
  profile: UserProfile,
  authMeta: { email: string; emailVerified: boolean; photoUrl: string },
  nowMs = Date.now(),
  existingSignedInAtMs?: number
): PersistentSessionSnapshot {
  const validExisting =
    typeof existingSignedInAtMs === 'number' &&
    Number.isFinite(existingSignedInAtMs) &&
    existingSignedInAtMs > 0 &&
    existingSignedInAtMs <= nowMs &&
    nowMs - existingSignedInAtMs < PERSISTENT_SESSION_TTL_MS;

  const signedInAtMs = validExisting ? existingSignedInAtMs : nowMs;
  // Never persist Private Locker PIN hashes/salts or OAuth tokens in custom client caches.
  return {
    version: 1,
    uid: profile.uid,
    profile: {
      uid: profile.uid,
      username: profile.username,
      usernameKey: profile.usernameKey,
      email: profile.email,
      phone: profile.phone,
      photoURL: profile.photoURL || authMeta.photoUrl || '',
      isBanned: Boolean(profile.isBanned),
      bannedAt: profile.bannedAt || '',
      createdAtMs: profile.createdAtMs,
      updatedAtMs: profile.updatedAtMs,
      hasLockerPin: Boolean(profile.lockerPinHash && profile.lockerPinSalt),
    },
    authMeta: {
      email: authMeta.email || profile.email || '',
      emailVerified: Boolean(authMeta.emailVerified),
      photoUrl: authMeta.photoUrl || profile.photoURL || '',
    },
    signedInAtMs,
    expiresAtMs: signedInAtMs + PERSISTENT_SESSION_TTL_MS,
  };
}

export function parsePersistentSessionSnapshot(
  raw: string | null | undefined,
  nowMs = Date.now()
): { snapshot: PersistentSessionSnapshot | null; expired: boolean } {
  if (!raw || typeof raw !== 'string') {
    return { snapshot: null, expired: false };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<PersistentSessionSnapshot>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.uid !== 'string' ||
      !parsed.uid.trim() ||
      !parsed.profile ||
      parsed.profile.uid !== parsed.uid ||
      typeof parsed.signedInAtMs !== 'number' ||
      !Number.isFinite(parsed.signedInAtMs) ||
      typeof parsed.expiresAtMs !== 'number' ||
      !Number.isFinite(parsed.expiresAtMs)
    ) {
      return { snapshot: null, expired: false };
    }

    if (nowMs >= parsed.expiresAtMs) {
      return { snapshot: null, expired: true };
    }

    return {
      snapshot: {
        version: 1,
        uid: parsed.uid,
        profile: {
          uid: parsed.profile.uid,
          username: String(parsed.profile.username || ''),
          usernameKey:
            typeof parsed.profile.usernameKey === 'string'
              ? parsed.profile.usernameKey
              : undefined,
          email: String(parsed.profile.email || ''),
          phone: String(parsed.profile.phone || ''),
          photoURL: String(parsed.profile.photoURL || ''),
          isBanned: Boolean(parsed.profile.isBanned),
          bannedAt: typeof parsed.profile.bannedAt === 'string' ? parsed.profile.bannedAt : '',
          createdAtMs:
            typeof parsed.profile.createdAtMs === 'number' ? parsed.profile.createdAtMs : undefined,
          updatedAtMs:
            typeof parsed.profile.updatedAtMs === 'number' ? parsed.profile.updatedAtMs : undefined,
          hasLockerPin: Boolean(parsed.profile.hasLockerPin),
        },
        authMeta: {
          email: String(parsed.authMeta?.email || parsed.profile.email || ''),
          emailVerified: Boolean(parsed.authMeta?.emailVerified),
          photoUrl: String(parsed.authMeta?.photoUrl || parsed.profile.photoURL || ''),
        },
        signedInAtMs: parsed.signedInAtMs,
        expiresAtMs: parsed.expiresAtMs,
      },
      expired: false,
    };
  } catch {
    return { snapshot: null, expired: false };
  }
}

export function isExplicitInvalidSessionError(error: unknown): boolean {
  if (!error) return false;
  const name =
    error instanceof Error ? error.name : String((error as { name?: unknown }).name || '');
  if (name === 'AccountNotFoundError' || name === 'UsernameTakenError') {
    return true;
  }
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message || '')
      : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const combined = `${code} ${message}`.toLowerCase();

  return (
    combined.includes('invalid_grant') ||
    combined.includes('refresh_token_not_found') ||
    combined.includes('invalid refresh token') ||
    combined.includes('refresh token not found') ||
    combined.includes('session_not_found') ||
    combined.includes('user_not_found') ||
    combined.includes('user from sub claim in jwt does not exist')
  );
}

export function hasPendingOAuthCallbackInUrl(search: string, hash: string): boolean {
  const cleanSearch = search.startsWith('?') ? search.slice(1) : search;
  const searchParams = new URLSearchParams(cleanSearch);
  if (searchParams.has('error') || searchParams.has('error_description')) {
    return false;
  }
  if (searchParams.has('code')) {
    return true;
  }
  const cleanHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const hashParams = new URLSearchParams(cleanHash);
  if (hashParams.has('error') || hashParams.has('error_description')) {
    return false;
  }
  return hashParams.has('access_token') || hashParams.has('refresh_token');
}

function normalizeOriginInput(rawInput?: string | null): string {
  const cleaned = cleanEnvValue(rawInput).replace(/\/+$/, '');
  if (!cleaned) return '';
  const withScheme =
    /^https?:\/\//i.test(cleaned)
      ? cleaned
      : /^[a-z0-9.-]+(?::\d+)?(?:\/.*)?$/i.test(cleaned)
        ? `https://${cleaned}`
        : '';
  if (!withScheme) return '';
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function isFlashCloudVercelPreviewOrigin(originInput?: string | null): boolean {
  const normalized = normalizeOriginInput(originInput);
  if (!normalized) return false;
  try {
    const host = new URL(normalized).hostname.toLowerCase();
    return host !== 'flash-cloud.vercel.app' && /^flash-cloud-[a-z0-9-]+\.vercel\.app$/.test(host);
  } catch {
    return false;
  }
}

export function buildOAuthRedirectUrl(originInput?: string | null): string | undefined {
  const raw = typeof originInput === 'string' ? originInput.trim() : '';
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    return `${parsed.origin}/`;
  } catch {
    return undefined;
  }
}

export function resolveCanonicalOAuthRedirect(
  currentOriginInput?: string | null,
  options: { publicSiteUrl?: string | null; vercelEnv?: string | null } = {}
): {
  redirectTo: string | undefined;
  canonicalOrigin: string;
  isPreviewOrigin: boolean;
} {
  const normalizedCurrent = normalizeOriginInput(currentOriginInput);
  const configuredOrigin = normalizeOriginInput(options.publicSiteUrl);
  const isVercelHost = Boolean(
    normalizedCurrent &&
      (() => {
        try {
          return new URL(normalizedCurrent).hostname.toLowerCase().endsWith('.vercel.app');
        } catch {
          return false;
        }
      })()
  );
  const isPreviewEnv =
    String(options.vercelEnv || '')
      .trim()
      .toLowerCase() === 'preview' && isVercelHost;
  const isPreviewOrigin =
    isFlashCloudVercelPreviewOrigin(normalizedCurrent) || isPreviewEnv;

  if (isPreviewOrigin) {
    const canonicalOrigin = configuredOrigin || DEFAULT_CANONICAL_APP_ORIGIN;
    return {
      redirectTo: `${canonicalOrigin}/`,
      canonicalOrigin,
      isPreviewOrigin: true,
    };
  }

  const canonicalOrigin = normalizedCurrent || configuredOrigin || DEFAULT_CANONICAL_APP_ORIGIN;
  return {
    redirectTo: normalizedCurrent
      ? `${normalizedCurrent}/`
      : configuredOrigin
        ? `${configuredOrigin}/`
        : undefined,
    canonicalOrigin,
    isPreviewOrigin: false,
  };
}

export function resolvePreviewCarouselFiles(
  activeFile: CloudFile | null,
  contextFiles: readonly CloudFile[],
  allFiles: readonly CloudFile[],
  lockerUnlocked = false,
  includeUserDeleted = false
): CloudFile[] {
  if (!activeFile) {
    return [];
  }

  if (activeFile.userDeleted && !includeUserDeleted) {
    return [];
  }

  if (activeFile.isLocked && !lockerUnlocked) {
    return [];
  }

  if (contextFiles.some((f) => f.id === activeFile.id)) {
    return contextFiles.filter(
      (f) => (!f.isLocked || lockerUnlocked) && (!f.userDeleted || includeUserDeleted)
    );
  }

  const siblings = sortFilesList(
    allFiles.filter(
      (f) =>
        f.ownerId === activeFile.ownerId &&
        Boolean(f.isTrashed) === Boolean(activeFile.isTrashed) &&
        Boolean(f.userDeleted) === Boolean(activeFile.userDeleted) &&
        Boolean(f.isLocked) === Boolean(activeFile.isLocked) &&
        (!f.isLocked || lockerUnlocked) &&
        (!f.userDeleted || includeUserDeleted) &&
        f.folderId === activeFile.folderId
    ),
    'newest'
  );

  if (siblings.some((f) => f.id === activeFile.id)) {
    return siblings;
  }

  return [activeFile];
}

export function stepCarouselIndex(currentIndex: number, delta: -1 | 1, total: number): number {
  if (!Number.isFinite(total) || total <= 0) {
    return -1;
  }
  const safeTotal = Math.floor(total);
  const safeCurrent =
    Number.isFinite(currentIndex) && currentIndex >= 0 ? Math.floor(currentIndex) : 0;
  return Math.max(0, Math.min(safeTotal - 1, safeCurrent + delta));
}

export interface CarouselPagerSlots {
  prevFile: CloudFile | null;
  centerFile: CloudFile | null;
  nextFile: CloudFile | null;
}

export function resolveTargetSlideDirection(
  currentIndex: number,
  targetIndex: number
): -1 | 1 | null {
  if (!Number.isFinite(currentIndex) || !Number.isFinite(targetIndex)) {
    return null;
  }
  if (currentIndex < 0 || targetIndex < 0 || currentIndex === targetIndex) {
    return null;
  }
  return targetIndex > currentIndex ? 1 : -1;
}

export function resolveCarouselPagerSlots(
  carouselFiles: readonly CloudFile[],
  activeIndex: number,
  pendingTransition?: { targetFile: CloudFile; direction: -1 | 1 } | null
): CarouselPagerSlots {
  if (!carouselFiles.length || activeIndex < 0 || activeIndex >= carouselFiles.length) {
    return { prevFile: null, centerFile: null, nextFile: null };
  }
  const centerFile = carouselFiles[activeIndex] ?? null;
  let prevFile = activeIndex > 0 ? carouselFiles[activeIndex - 1] ?? null : null;
  let nextFile =
    activeIndex < carouselFiles.length - 1 ? carouselFiles[activeIndex + 1] ?? null : null;

  if (pendingTransition) {
    if (pendingTransition.direction === -1) {
      prevFile = pendingTransition.targetFile;
    } else if (pendingTransition.direction === 1) {
      nextFile = pendingTransition.targetFile;
    }
  }

  return { prevFile, centerFile, nextFile };
}

export function shouldDismissVerticalSwipe(dy: number, elapsedMs: number): boolean {
  if (!Number.isFinite(dy) || dy <= 0) {
    return false;
  }
  const safeMs = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 1;
  const velocityY = dy / safeMs;
  return dy >= 96 || (dy >= 42 && velocityY >= 0.45);
}

export function computePullDismissVisuals(dragOffsetY: number): {
  pullY: number;
  scale: number;
  backdropOpacity: number;
} {
  const pullY = Number.isFinite(dragOffsetY) && dragOffsetY > 0 ? dragOffsetY : 0;
  if (pullY === 0) {
    return { pullY: 0, scale: 1, backdropOpacity: 1 };
  }
  return {
    pullY,
    scale: Math.max(0.84, 1 - pullY / 1100),
    backdropOpacity: Math.max(0.25, 1 - pullY / 420),
  };
}

export function isQuarterTurnRotation(rotationDeg: number): boolean {
  if (!Number.isFinite(rotationDeg)) return false;
  const normalized = ((Math.round(rotationDeg) % 180) + 180) % 180;
  return normalized === 90;
}

export function computeRotatedMediaFrame(
  stageWidth: number,
  stageHeight: number,
  rotationDeg: number
): { width: number; height: number; quarterTurn: boolean } {
  const safeW = Number.isFinite(stageWidth) && stageWidth > 0 ? stageWidth : 375;
  const safeH = Number.isFinite(stageHeight) && stageHeight > 0 ? stageHeight : 667;
  const quarterTurn = isQuarterTurnRotation(rotationDeg);
  return quarterTurn
    ? { width: safeH, height: safeW, quarterTurn: true }
    : { width: safeW, height: safeH, quarterTurn: false };
}

export interface MediaPanOffset {
  x: number;
  y: number;
}

export interface FocalZoomParams {
  currentScale: number;
  currentPan: MediaPanOffset;
  nextScale: number;
  focalPointFromCenter: MediaPanOffset;
  viewportWidth: number;
  viewportHeight: number;
  minScale?: number;
  maxScale?: number;
}

export function clampZoomScale(scale: number, min = 1, max = 4): number {
  if (!Number.isFinite(scale)) {
    return min;
  }
  return Math.max(min, Math.min(max, scale));
}

export function clampPanOffset(
  panX: number,
  panY: number,
  scale: number,
  viewportWidth: number,
  viewportHeight: number
): MediaPanOffset {
  if (
    !Number.isFinite(scale) ||
    scale <= 1.01 ||
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0
  ) {
    return { x: 0, y: 0 };
  }
  const maxOffsetX = ((scale - 1) * viewportWidth) / 2;
  const maxOffsetY = ((scale - 1) * viewportHeight) / 2;
  const safeX = Number.isFinite(panX) ? Math.max(-maxOffsetX, Math.min(maxOffsetX, panX)) : 0;
  const safeY = Number.isFinite(panY) ? Math.max(-maxOffsetY, Math.min(maxOffsetY, panY)) : 0;
  return { x: safeX, y: safeY };
}

export function computeFocalZoomState({
  currentScale,
  currentPan,
  nextScale,
  focalPointFromCenter,
  viewportWidth,
  viewportHeight,
  minScale = 1,
  maxScale = 4,
}: FocalZoomParams): { scale: number; pan: MediaPanOffset } {
  const safeCurrentScale = clampZoomScale(currentScale, minScale, maxScale);
  const clampedNext = clampZoomScale(nextScale, minScale, maxScale);

  if (clampedNext <= minScale + 0.02) {
    return { scale: minScale, pan: { x: 0, y: 0 } };
  }

  const ratio = clampedNext / safeCurrentScale;
  const fx = Number.isFinite(focalPointFromCenter.x) ? focalPointFromCenter.x : 0;
  const fy = Number.isFinite(focalPointFromCenter.y) ? focalPointFromCenter.y : 0;
  const px = Number.isFinite(currentPan.x) ? currentPan.x : 0;
  const py = Number.isFinite(currentPan.y) ? currentPan.y : 0;

  const nextPanX = fx - ratio * (fx - px);
  const nextPanY = fy - ratio * (fy - py);

  return {
    scale: clampedNext,
    pan: clampPanOffset(nextPanX, nextPanY, clampedNext, viewportWidth, viewportHeight),
  };
}

export interface TwoFingerPoint {
  x: number;
  y: number;
}

export function computeTwoFingerAngleDeg(p1: TwoFingerPoint, p2: TwoFingerPoint): number {
  if (
    !Number.isFinite(p1.x) ||
    !Number.isFinite(p1.y) ||
    !Number.isFinite(p2.x) ||
    !Number.isFinite(p2.y)
  ) {
    return 0;
  }
  return (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
}

export function normalizeAngleDeltaDeg(deltaDeg: number): number {
  if (!Number.isFinite(deltaDeg)) {
    return 0;
  }
  const wrapped = (((deltaDeg + 180) % 360) + 360) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

export function snapRotationToQuarterTurn(rotationDeg: number): number {
  if (!Number.isFinite(rotationDeg)) {
    return 0;
  }
  const snapped = Math.round(rotationDeg / 90) * 90;
  return snapped === 0 ? 0 : snapped;
}

export interface TwoFingerRotationStepParams {
  prevAngleDeg: number;
  nextAngleDeg: number;
  cumulativeTwistDeg: number;
  isRotationEngaged: boolean;
  currentRotationDeg: number;
  deadzoneDeg?: number;
}

export interface TwoFingerRotationStepResult {
  nextAngleDeg: number;
  cumulativeTwistDeg: number;
  isRotationEngaged: boolean;
  nextRotationDeg: number;
}

export function computeTwoFingerRotationStep({
  prevAngleDeg,
  nextAngleDeg,
  cumulativeTwistDeg,
  isRotationEngaged,
  currentRotationDeg,
  deadzoneDeg = 6,
}: TwoFingerRotationStepParams): TwoFingerRotationStepResult {
  const safeCurrent = Number.isFinite(currentRotationDeg) ? currentRotationDeg : 0;
  const safePrevAngle = Number.isFinite(prevAngleDeg) ? prevAngleDeg : 0;
  const safeNextAngle = Number.isFinite(nextAngleDeg) ? nextAngleDeg : safePrevAngle;
  const safeCumulative = Number.isFinite(cumulativeTwistDeg) ? cumulativeTwistDeg : 0;
  const safeDeadzone = Number.isFinite(deadzoneDeg) && deadzoneDeg >= 0 ? deadzoneDeg : 6;

  const rawDelta = normalizeAngleDeltaDeg(safeNextAngle - safePrevAngle);
  const nextCumulative = safeCumulative + rawDelta;

  if (isRotationEngaged) {
    return {
      nextAngleDeg: safeNextAngle,
      cumulativeTwistDeg: nextCumulative,
      isRotationEngaged: true,
      nextRotationDeg: safeCurrent + rawDelta,
    };
  }

  if (Math.abs(nextCumulative) >= safeDeadzone) {
    const initialOverflow = nextCumulative - Math.sign(nextCumulative) * safeDeadzone;
    return {
      nextAngleDeg: safeNextAngle,
      cumulativeTwistDeg: nextCumulative,
      isRotationEngaged: true,
      nextRotationDeg: safeCurrent + initialOverflow,
    };
  }

  return {
    nextAngleDeg: safeNextAngle,
    cumulativeTwistDeg: nextCumulative,
    isRotationEngaged: false,
    nextRotationDeg: safeCurrent,
  };
}

export interface PendingOAuthDraft {
  mode: 'login' | 'signup';
  username: string;
  phone: string;
  savedAt: number;
}

export const PENDING_OAUTH_DRAFT_TTL_MS = 10 * 60 * 1000;

export function serializePendingOAuthDraft(
  draft: { mode: 'login' | 'signup'; username: string; phone: string },
  nowMs = Date.now()
): string {
  return JSON.stringify({
    mode: draft.mode === 'signup' ? 'signup' : 'login',
    username: typeof draft.username === 'string' ? draft.username : '',
    phone: typeof draft.phone === 'string' ? draft.phone : '',
    savedAt: Number.isFinite(nowMs) ? nowMs : Date.now(),
  });
}

export function parsePendingOAuthDraft(
  raw: string | null | undefined,
  nowMs = Date.now()
): PendingOAuthDraft | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<{
      mode: unknown;
      username: unknown;
      phone: unknown;
      savedAt: unknown;
    }>;
    const savedAt = typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt)
      ? parsed.savedAt
      : 0;
    if (savedAt > 0 && nowMs - savedAt > PENDING_OAUTH_DRAFT_TTL_MS) {
      return null;
    }
    return {
      mode: parsed.mode === 'signup' ? 'signup' : 'login',
      username: typeof parsed.username === 'string' ? parsed.username : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      savedAt,
    };
  } catch {
    return null;
  }
}

export interface StorageGrowthPoint {
  dateKey: string;
  label: string;
  uploadedBytes: number;
  uploadedCount: number;
  newUsersCount: number;
  cumulativeBytes: number;
}

function toUtcDateKey(timestampMs: number): string {
  const d = new Date(timestampMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeStorageGrowthSeries(
  files: readonly CloudFile[],
  users: readonly UserProfile[],
  days = 14,
  nowMs = Date.now()
): StorageGrowthPoint[] {
  const safeDays = Math.max(1, Math.min(90, Math.floor(days)));
  const endDate = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  const endUtcMidnight = Date.UTC(
    endDate.getUTCFullYear(),
    endDate.getUTCMonth(),
    endDate.getUTCDate()
  );
  const dayMs = 24 * 60 * 60 * 1000;
  const startUtcMidnight = endUtcMidnight - (safeDays - 1) * dayMs;

  const bucketMap = new Map<string, StorageGrowthPoint>();
  const orderedKeys: string[] = [];
  for (let i = 0; i < safeDays; i += 1) {
    const ts = startUtcMidnight + i * dayMs;
    const d = new Date(ts);
    const key = toUtcDateKey(ts);
    const label = `${String(d.getUTCDate()).padStart(2, '0')}/${String(
      d.getUTCMonth() + 1
    ).padStart(2, '0')}`;
    orderedKeys.push(key);
    bucketMap.set(key, {
      dateKey: key,
      label,
      uploadedBytes: 0,
      uploadedCount: 0,
      newUsersCount: 0,
      cumulativeBytes: 0,
    });
  }

  let baselineBytes = 0;
  for (const file of files) {
    const size = Math.max(0, Number(file.sizeBytes) || 0);
    const createdMs = Number(file.createdAtMs) || Number(file.updatedAtMs) || 0;
    if (createdMs <= 0 || createdMs < startUtcMidnight) {
      baselineBytes += size;
      continue;
    }
    if (createdMs >= endUtcMidnight + dayMs) {
      continue;
    }
    const key = toUtcDateKey(createdMs);
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.uploadedBytes += size;
      bucket.uploadedCount += 1;
    }
  }

  for (const user of users) {
    const createdMs = Number(user.createdAtMs) || 0;
    if (createdMs >= startUtcMidnight && createdMs < endUtcMidnight + dayMs) {
      const key = toUtcDateKey(createdMs);
      const bucket = bucketMap.get(key);
      if (bucket) {
        bucket.newUsersCount += 1;
      }
    }
  }

  let running = baselineBytes;
  return orderedKeys.map((key) => {
    const bucket = bucketMap.get(key)!;
    running += bucket.uploadedBytes;
    return {
      ...bucket,
      cumulativeBytes: running,
    };
  });
}

export type AdminActivityKind =
  | 'user_joined'
  | 'user_banned'
  | 'sub_admin_promoted'
  | 'file_uploaded'
  | 'file_trashed'
  | 'file_user_purged'
  | 'locker_secured';

export interface AdminActivityItem {
  id: string;
  kind: AdminActivityKind;
  timestampMs: number;
  actorUid: string;
  actorUsername: string;
  actorEmail: string;
  actorPhotoUrl: string;
  file?: CloudFile;
  folderName?: string;
  sizeBytes?: number;
}

export function isUserPurgedFile(file: Pick<CloudFile, 'userDeleted'>): boolean {
  return Boolean(file.userDeleted);
}

export function isAdminTrashFile(file: Pick<CloudFile, 'isTrashed' | 'userDeleted'>): boolean {
  return Boolean(file.isTrashed || file.userDeleted);
}

export function buildAdminActivityFeed(
  users: readonly UserProfile[],
  folders: readonly CloudFolder[],
  files: readonly CloudFile[],
  limit = 60
): AdminActivityItem[] {
  const userMap = new Map<string, UserProfile>();
  for (const u of users) {
    userMap.set(u.uid, u);
  }

  const events: AdminActivityItem[] = [];

  for (const u of users) {
    const userCreatedMs = Number(u.createdAtMs) || 0;
    const userUpdatedMs = Number(u.updatedAtMs) || 0;
    if (userCreatedMs > 0) {
      events.push({
        id: `join_${u.uid}`,
        kind: 'user_joined',
        timestampMs: userCreatedMs,
        actorUid: u.uid,
        actorUsername: u.username || 'user',
        actorEmail: u.email,
        actorPhotoUrl: u.photoURL || '',
      });
    }
    if (u.isSubAdmin && !u.isBanned && !isDeveloperAdminEmail(u.email)) {
      const parsedGrantedTs = u.subAdminGrantedAt ? Date.parse(u.subAdminGrantedAt) : 0;
      const safeGrantedTs =
        Number.isFinite(parsedGrantedTs) && parsedGrantedTs > 0
          ? parsedGrantedTs
          : userUpdatedMs || userCreatedMs;
      if (safeGrantedTs > 0) {
        events.push({
          id: `subadmin_${u.uid}_${safeGrantedTs}`,
          kind: 'sub_admin_promoted',
          timestampMs: safeGrantedTs,
          actorUid: u.uid,
          actorUsername: u.username || 'user',
          actorEmail: u.email,
          actorPhotoUrl: u.photoURL || '',
        });
      }
    }
    if (u.isBanned) {
      const parsedBannedTs = u.bannedAt ? Date.parse(u.bannedAt) : 0;
      const safeTs =
        Number.isFinite(parsedBannedTs) && parsedBannedTs > 0
          ? parsedBannedTs
          : userUpdatedMs || userCreatedMs;
      if (safeTs > 0) {
        events.push({
          id: `ban_${u.uid}_${safeTs}`,
          kind: 'user_banned',
          timestampMs: safeTs,
          actorUid: u.uid,
          actorUsername: u.username || 'user',
          actorEmail: u.email,
          actorPhotoUrl: u.photoURL || '',
        });
      }
    }
  }

  for (const file of files) {
    const owner = userMap.get(file.ownerId);
    const actorUsername = owner?.username || 'user';
    const actorEmail = owner?.email || file.ownerId;
    const actorPhotoUrl = owner?.photoURL || '';

    const uploadTs = file.createdAtMs || file.updatedAtMs || 0;
    if (uploadTs > 0) {
      events.push({
        id: `upload_${file.id}`,
        kind: file.isLocked && !file.isTrashed && !file.userDeleted ? 'locker_secured' : 'file_uploaded',
        timestampMs: uploadTs,
        actorUid: file.ownerId,
        actorUsername,
        actorEmail,
        actorPhotoUrl,
        file,
        sizeBytes: file.sizeBytes,
      });
    }

    if (file.isTrashed) {
      const trashedTs = file.trashedAt ? Date.parse(file.trashedAt) : file.updatedAtMs;
      const safeTs = Number.isFinite(trashedTs) && trashedTs > 0 ? trashedTs : file.updatedAtMs;
      if (safeTs > 0) {
        events.push({
          id: `trash_file_${file.id}`,
          kind: 'file_trashed',
          timestampMs: safeTs,
          actorUid: file.ownerId,
          actorUsername,
          actorEmail,
          actorPhotoUrl,
          file,
          sizeBytes: file.sizeBytes,
        });
      }
    }

    if (file.userDeleted) {
      const purgedTs = file.userDeletedAt
        ? Date.parse(file.userDeletedAt)
        : file.trashedAt
        ? Date.parse(file.trashedAt)
        : file.updatedAtMs;
      const safePurgedTs =
        Number.isFinite(purgedTs) && purgedTs > 0 ? purgedTs : file.updatedAtMs;
      if (safePurgedTs > 0) {
        events.push({
          id: `purge_file_${file.id}`,
          kind: 'file_user_purged',
          timestampMs: safePurgedTs,
          actorUid: file.ownerId,
          actorUsername,
          actorEmail,
          actorPhotoUrl,
          file,
          sizeBytes: file.sizeBytes,
        });
      }
    }
  }

  for (const folder of folders) {
    if (folder.isLocked && !folder.isTrashed && folder.updatedAtMs > 0) {
      const owner = userMap.get(folder.ownerId);
      events.push({
        id: `locker_folder_${folder.id}`,
        kind: 'locker_secured',
        timestampMs: folder.updatedAtMs,
        actorUid: folder.ownerId,
        actorUsername: owner?.username || 'user',
        actorEmail: owner?.email || folder.ownerId,
        actorPhotoUrl: owner?.photoURL || '',
        folderName: folder.name,
      });
    }
  }

  const kindTieWeight: Record<AdminActivityKind, number> = {
    file_user_purged: 7,
    file_trashed: 6,
    sub_admin_promoted: 5,
    user_banned: 4,
    locker_secured: 3,
    file_uploaded: 2,
    user_joined: 1,
  };
  events.sort(
    (a, b) =>
      b.timestampMs - a.timestampMs || kindTieWeight[b.kind] - kindTieWeight[a.kind]
  );
  return events.slice(0, Math.max(1, limit));
}

export interface RecentUploaderEntry {
  user: UserProfile;
  latestFile: CloudFile;
  latestUploadMs: number;
}

export function buildRecentUploaders(
  users: readonly UserProfile[],
  files: readonly CloudFile[],
  limit = 4
): RecentUploaderEntry[] {
  const userMap = new Map<string, UserProfile>();
  for (const u of users) {
    if (u.uid) userMap.set(u.uid, u);
  }

  const latestByUid = new Map<string, RecentUploaderEntry>();
  for (const file of files) {
    if (!file.ownerId) continue;
    const owner = userMap.get(file.ownerId);
    if (!owner) continue;
    const uploadMs = Number(file.createdAtMs) || Number(file.updatedAtMs) || 0;
    if (uploadMs <= 0) continue;

    const existing = latestByUid.get(owner.uid);
    if (!existing || uploadMs > existing.latestUploadMs) {
      latestByUid.set(owner.uid, {
        user: owner,
        latestFile: file,
        latestUploadMs: uploadMs,
      });
    }
  }

  return Array.from(latestByUid.values())
    .sort(
      (a, b) =>
        b.latestUploadMs - a.latestUploadMs ||
        (a.user.username || a.user.email).localeCompare(b.user.username || b.user.email)
    )
    .slice(0, Math.max(1, limit));
}

export interface TrashCleanupSummary {
  trashedFiles: CloudFile[];
  count: number;
  totalBytes: number;
  totalSizeLabel: string;
  affectedOwnerCount: number;
  userPurgedCount: number;
  userPurgedBytes: number;
}

export function buildTrashCleanupSummary(files: readonly CloudFile[]): TrashCleanupSummary {
  const trashedFiles = files.filter((f) => isAdminTrashFile(f));
  let totalBytes = 0;
  let userPurgedCount = 0;
  let userPurgedBytes = 0;
  const owners = new Set<string>();
  for (const f of trashedFiles) {
    const size = Math.max(0, Number(f.sizeBytes) || 0);
    totalBytes += size;
    if (f.ownerId) owners.add(f.ownerId);
    if (f.userDeleted) {
      userPurgedCount += 1;
      userPurgedBytes += size;
    }
  }
  return {
    trashedFiles,
    count: trashedFiles.length,
    totalBytes,
    totalSizeLabel: formatFileSize(totalBytes),
    affectedOwnerCount: owners.size,
    userPurgedCount,
    userPurgedBytes,
  };
}

export function filterAdminBulkBanTargets(
  users: readonly UserProfile[],
  selectedUids: ReadonlySet<string>,
  nextBanned: boolean,
  actor?: Pick<UserProfile, 'email' | 'isSubAdmin' | 'isBanned'> | null
): UserProfile[] {
  return users.filter((u) => {
    if (!selectedUids.has(u.uid)) return false;
    if (Boolean(u.isBanned) === Boolean(nextBanned)) return false;
    if (actor) {
      return canBanTargetUser(actor, u);
    }
    return !isDeveloperAdminEmail(u.email);
  });
}

export function applyUserPurgeToFilesState(
  files: readonly CloudFile[],
  targetFileIds: ReadonlySet<string>,
  options: { unlinkFolderIds?: ReadonlySet<string>; nowMs?: number } = {}
): CloudFile[] {
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const unlinkFolderIds = options.unlinkFolderIds;

  return files.map((file) => {
    const matchesTarget = targetFileIds.has(file.id);
    const inUnlinkedFolder = Boolean(unlinkFolderIds && file.folderId && unlinkFolderIds.has(file.folderId));
    if (!matchesTarget && !inUnlinkedFolder) {
      return file;
    }
    return {
      ...file,
      isFavorite: false,
      isTrashed: true,
      trashedAt: file.trashedAt || nowIso,
      userDeleted: true,
      userDeletedAt: nowIso,
      folderId: inUnlinkedFolder ? '' : file.folderId,
      updatedAtMs: nowMs,
    };
  });
}

export function applyAdminRestoreToFilesState(
  files: readonly CloudFile[],
  targetFileIds: ReadonlySet<string>,
  activeFolders: readonly CloudFolder[],
  nowMs = Date.now(),
  fallbackFolderIdByOwner?: ReadonlyMap<string, string>
): CloudFile[] {
  const activeFolderById = new Map<string, CloudFolder>();
  for (const folder of activeFolders) {
    if (!folder.isTrashed) {
      activeFolderById.set(folder.id, folder);
    }
  }

  return files.map((file) => {
    if (!targetFileIds.has(file.id)) {
      return file;
    }
    const existingFolder = file.folderId ? activeFolderById.get(file.folderId) : undefined;
    const folderValid = Boolean(
      existingFolder &&
        existingFolder.ownerId === file.ownerId &&
        Boolean(existingFolder.isLocked) === Boolean(file.isLocked)
    );
    const nextFolderId = folderValid
      ? file.folderId
      : !file.isLocked &&
          file.category !== 'image' &&
          file.category !== 'video' &&
          fallbackFolderIdByOwner?.get(file.ownerId)
        ? fallbackFolderIdByOwner.get(file.ownerId)!
        : '';

    return {
      ...file,
      isTrashed: false,
      trashedAt: '',
      userDeleted: false,
      userDeletedAt: '',
      folderId: nextFolderId,
      updatedAtMs: nowMs,
    };
  });
}

export const MOBILE_SWIPE_DRAWER_WIDTH_PX = 248;
export const MOBILE_SWIPE_LOCK_SLOP_PX = 14;
export const MOBILE_SWIPE_AXIS_RATIO = 1.25;
export const MOBILE_SWIPE_OPEN_RATIO = 0.32;
export const MOBILE_SWIPE_CLOSE_RATIO = 0.68;
export const MOBILE_SWIPE_VELOCITY_PX_MS = 0.35;

export type SwipeDrawerAxisLock = 'pending' | 'horizontal' | 'vertical' | 'ignore';

export function computeSwipeDrawerAxisLock(
  dx: number,
  dy: number,
  isOpen: boolean,
  slopPx = MOBILE_SWIPE_LOCK_SLOP_PX,
  ratio = MOBILE_SWIPE_AXIS_RATIO
): SwipeDrawerAxisLock {
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  if (absDx < slopPx && absDy < slopPx) {
    return 'pending';
  }
  if (absDx >= slopPx && absDx > absDy * ratio) {
    if (!isOpen && dx > 0) return 'horizontal';
    if (isOpen && dx < 0) return 'horizontal';
    return 'ignore';
  }
  if (absDy >= slopPx && absDy >= absDx) {
    return 'vertical';
  }
  return 'pending';
}

export function computeSwipeDrawerOffsetPx(
  dx: number,
  isOpen: boolean,
  drawerWidthPx = MOBILE_SWIPE_DRAWER_WIDTH_PX
): number {
  const width = Math.max(1, drawerWidthPx);
  const base = isOpen ? 0 : -width;
  return Math.max(-width, Math.min(0, base + dx));
}

export function computeSwipeDrawerProgress(
  offsetPx: number,
  drawerWidthPx = MOBILE_SWIPE_DRAWER_WIDTH_PX
): number {
  const width = Math.max(1, drawerWidthPx);
  return Math.max(0, Math.min(1, 1 + offsetPx / width));
}

export function shouldOpenSwipeDrawerOnRelease(options: {
  isOpen: boolean;
  offsetPx: number;
  velocityPxMs: number;
  drawerWidthPx?: number;
  openThresholdRatio?: number;
  closeThresholdRatio?: number;
  velocityThresholdPxMs?: number;
}): boolean {
  const width = Math.max(1, options.drawerWidthPx ?? MOBILE_SWIPE_DRAWER_WIDTH_PX);
  const openRatio = options.openThresholdRatio ?? MOBILE_SWIPE_OPEN_RATIO;
  const closeRatio = options.closeThresholdRatio ?? MOBILE_SWIPE_CLOSE_RATIO;
  const velThreshold = options.velocityThresholdPxMs ?? MOBILE_SWIPE_VELOCITY_PX_MS;

  if (options.velocityPxMs >= velThreshold) {
    return true;
  }
  if (options.velocityPxMs <= -velThreshold) {
    return false;
  }

  const progress = computeSwipeDrawerProgress(options.offsetPx, width);
  return options.isOpen ? progress > closeRatio : progress >= openRatio;
}

export function shouldIgnoreSwipeStartTarget(info: {
  tagName?: string;
  isEditable?: boolean;
  inDialogOrMenu?: boolean;
  inHorizontalScroll?: boolean;
  optOutSwipe?: boolean;
}): boolean {
  if (info.isEditable || info.inDialogOrMenu || info.inHorizontalScroll || info.optOutSwipe) {
    return true;
  }
  const tag = (info.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION';
}

export const USER_DELETED_MIGRATION_SQL = `-- Run once in Supabase SQL Editor to enable User-Purged Trash recovery, Sub-Admin roles & Admin PIN updates
alter table public.files add column if not exists user_deleted boolean not null default false;
alter table public.files add column if not exists user_deleted_at text not null default '';
create index if not exists idx_files_user_deleted on public.files(owner_id, user_deleted);

alter table public.user_profiles add column if not exists is_sub_admin boolean not null default false;
alter table public.user_profiles add column if not exists sub_admin_granted_at text not null default '';

create table if not exists public.admin_settings (
  id text primary key check (char_length(id) between 1 and 64),
  unlock_pin_hash text not null default '' check (char_length(unlock_pin_hash) <= 128),
  unlock_pin_salt text not null default '' check (char_length(unlock_pin_salt) <= 64),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'mail.hunterflash@gmail.com'
    and (
      coalesce((auth.jwt() -> 'user_metadata' ->> 'email_verified')::boolean, false)
      or coalesce((auth.jwt() -> 'app_metadata' ->> 'provider') = 'google', false)
      or exists (
        select 1
        from auth.users u
        where u.id = auth.uid()
          and u.email_confirmed_at is not null
          and lower(coalesce(u.email, '')) = 'mail.hunterflash@gmail.com'
      )
    );
$$;

create or replace function public.is_developer_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin()
    or exists (
      select 1
      from public.user_profiles p
      where p.uid = auth.uid()
        and p.is_sub_admin = true
        and coalesce(p.is_banned, false) = false
    );
$$;

create or replace function public.protect_user_profile_ban_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    if not public.is_super_admin() then
      new.is_banned := false;
      new.banned_at := '';
      new.is_sub_admin := false;
      new.sub_admin_granted_at := '';
    else
      new.is_banned := false;
      new.banned_at := '';
      new.is_sub_admin := coalesce(new.is_sub_admin, false);
      new.sub_admin_granted_at := coalesce(new.sub_admin_granted_at, '');
    end if;
    return new;
  end if;

  if TG_OP = 'UPDATE' then
    if not public.is_developer_admin() then
      if new.is_banned is distinct from old.is_banned
         or new.banned_at is distinct from old.banned_at
         or new.is_sub_admin is distinct from old.is_sub_admin
         or new.sub_admin_granted_at is distinct from old.sub_admin_granted_at then
        raise exception 'Only an administrator can modify account moderation or role status.';
      end if;
      return new;
    end if;

    if not public.is_super_admin() then
      if new.is_sub_admin is distinct from old.is_sub_admin
         or new.sub_admin_granted_at is distinct from old.sub_admin_granted_at then
        raise exception 'Only the Super Admin can assign or revoke Sub-Admin roles.';
      end if;
      if (new.is_banned is distinct from old.is_banned or new.banned_at is distinct from old.banned_at)
         and (coalesce(old.is_sub_admin, false) = true or lower(coalesce(old.email, '')) = 'mail.hunterflash@gmail.com') then
        raise exception 'Sub-Admins cannot ban or unban admin accounts.';
      end if;
    elsif lower(coalesce(old.email, '')) = 'mail.hunterflash@gmail.com' and coalesce(new.is_banned, false) = true then
      raise exception 'The Super Admin account cannot be banned.';
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop policy if exists "user_profiles_insert" on public.user_profiles;
create policy "user_profiles_insert" on public.user_profiles
for insert to authenticated
with check (
  auth.uid() = uid
  and coalesce(is_banned, false) = false
  and coalesce(banned_at, '') = ''
  and coalesce(is_sub_admin, false) = false
  and coalesce(sub_admin_granted_at, '') = ''
);

drop policy if exists "files_select" on public.files;
create policy "files_select" on public.files
for select to authenticated
using ((auth.uid() = owner_id and coalesce(user_deleted, false) = false) or public.is_developer_admin());

drop policy if exists "files_update" on public.files;
create policy "files_update" on public.files
for update to authenticated
using ((auth.uid() = owner_id and not public.is_caller_banned() and coalesce(user_deleted, false) = false) or public.is_developer_admin())
with check ((auth.uid() = owner_id and not public.is_caller_banned()) or public.is_developer_admin());

drop policy if exists "files_delete" on public.files;
create policy "files_delete" on public.files
for delete to authenticated
using (public.is_developer_admin());

alter table public.admin_settings enable row level security;
drop policy if exists "admin_settings_select" on public.admin_settings;
create policy "admin_settings_select" on public.admin_settings
for select to authenticated
using (public.is_developer_admin());

drop policy if exists "admin_settings_insert" on public.admin_settings;
create policy "admin_settings_insert" on public.admin_settings
for insert to authenticated
with check (public.is_super_admin());

drop policy if exists "admin_settings_update" on public.admin_settings;
create policy "admin_settings_update" on public.admin_settings
for update to authenticated
using (public.is_super_admin())
with check (public.is_super_admin());

do $$
begin
  grant select, insert, update on public.admin_settings to authenticated;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'admin_settings'
  ) then
    alter publication supabase_realtime add table public.admin_settings;
  end if;
exception
  when others then
    raise notice 'Admin settings grant/realtime notice: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';`;

export function isMissingUserDeletedSchemaError(error: unknown): boolean {
  if (!error) return false;
  let code = '';
  let combined = '';
  if (error instanceof Error) {
    combined = error.message;
  } else if (typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    code = String(obj.code || '');
    combined = [obj.message, obj.details, obj.hint]
      .filter((v) => typeof v === 'string' && v.trim())
      .join(' ');
  } else {
    combined = String(error);
  }
  const lower = combined.toLowerCase();
  const upperCode = code.toUpperCase();
  const mentionsUserDeleted = lower.includes('user_deleted');
  if (upperCode === 'PGRST204' && (mentionsUserDeleted || lower.includes("'files'"))) {
    return true;
  }
  if (upperCode === '42703' && mentionsUserDeleted) {
    return true;
  }
  return (
    mentionsUserDeleted &&
    (lower.includes('schema cache') ||
      lower.includes('could not find') ||
      lower.includes('does not exist') ||
      lower.includes('column') ||
      lower.includes('pgrst204'))
  );
}

export function isMissingAdminSchemaError(error: unknown): boolean {
  if (!error) return false;
  let code = '';
  let combined = '';
  if (error instanceof Error) {
    combined = error.message;
  } else if (typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    code = String(obj.code || '');
    combined = [obj.message, obj.details, obj.hint]
      .filter((v) => typeof v === 'string' && v.trim())
      .join(' ');
  } else {
    combined = String(error);
  }
  const lower = combined.toLowerCase();
  const upperCode = code.toUpperCase();
  const mentionsTarget =
    lower.includes('is_sub_admin') ||
    lower.includes('sub_admin_granted_at') ||
    lower.includes('admin_settings');
  if (!mentionsTarget) {
    return (
      (upperCode === 'PGRST205' && lower.includes('admin_settings')) ||
      (upperCode === '42P01' && lower.includes('admin_settings'))
    );
  }
  return (
    upperCode === 'PGRST204' ||
    upperCode === 'PGRST205' ||
    upperCode === '42703' ||
    upperCode === '42P01' ||
    lower.includes('schema cache') ||
    lower.includes('could not find') ||
    lower.includes('does not exist')
  );
}

export function isSchemaOrRlsErrorMessage(message?: string | null): boolean {
  if (!message) return false;
  return /row-level security|\bsql\b|rls|schema cache|schema|setup guide|user_deleted|is_sub_admin|admin_settings|database tables or columns/i.test(
    message
  );
}

export type ParsedAppRoute =
  | {
      kind: 'user';
      section: NavSection;
      folderId: string;
    }
  | {
      kind: 'admin';
      tab: AdminConsoleTab;
      drawerUserId: string;
    }
  | {
      kind: 'admin_inspect';
      targetUid: string;
      section: NavSection;
      folderId: string;
      returnTab: AdminConsoleTab;
    };

const VALID_NAV_SECTIONS: readonly NavSection[] = [
  'gallery',
  'audio',
  'files',
  'trash',
  'favourite',
  'locker',
];

const VALID_ADMIN_TABS: readonly AdminConsoleTab[] = [
  'users',
  'analytics',
  'activity',
  'files',
];

function sanitizeRouteParamId(raw: string | null | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, SCHEMA_LIMITS.ID_MAX);
}

function parseNavSectionToken(raw: string | null | undefined): NavSection | null {
  const normalized = (raw || '').trim().toLowerCase();
  return (VALID_NAV_SECTIONS as readonly string[]).includes(normalized)
    ? (normalized as NavSection)
    : null;
}

function parseAdminTabToken(raw: string | null | undefined): AdminConsoleTab | null {
  const normalized = (raw || '').trim().toLowerCase();
  return (VALID_ADMIN_TABS as readonly string[]).includes(normalized)
    ? (normalized as AdminConsoleTab)
    : null;
}

export function isOAuthCallbackHash(hash: string): boolean {
  const raw = (hash || '').trim();
  if (!raw) return false;
  return (
    raw.includes('access_token=') ||
    raw.includes('refresh_token=') ||
    raw.includes('provider_token=') ||
    raw.includes('error_description=')
  );
}

export function parseAppHashRoute(hash: string): ParsedAppRoute | null {
  const trimmed = (hash || '').trim();
  if (!trimmed || trimmed === '#' || trimmed === '#/') {
    return null;
  }
  if (isOAuthCallbackHash(trimmed)) {
    return null;
  }
  if (!trimmed.startsWith('#/')) {
    return null;
  }

  const withoutPrefix = trimmed.slice(2);
  const qIdx = withoutPrefix.indexOf('?');
  const pathPart = qIdx >= 0 ? withoutPrefix.slice(0, qIdx) : withoutPrefix;
  const queryPart = qIdx >= 0 ? withoutPrefix.slice(qIdx + 1) : '';
  const segments = pathPart
    .split('/')
    .map((s) => {
      try {
        return decodeURIComponent(s).trim();
      } catch {
        return s.trim();
      }
    })
    .filter(Boolean);

  if (segments.length === 0) {
    return null;
  }

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(queryPart);
  } catch {
    params = new URLSearchParams();
  }

  if (segments[0].toLowerCase() === 'admin') {
    if (segments[1]?.toLowerCase() === 'inspect') {
      const targetUid = sanitizeRouteParamId(segments[2]);
      if (!targetUid) {
        return { kind: 'admin', tab: 'users', drawerUserId: '' };
      }
      const section = parseNavSectionToken(segments[3]) || 'gallery';
      const folderId =
        section === 'files' || section === 'locker'
          ? sanitizeRouteParamId(params.get('folder'))
          : '';
      const returnTab = parseAdminTabToken(params.get('from')) || 'users';
      return {
        kind: 'admin_inspect',
        targetUid,
        section,
        folderId,
        returnTab,
      };
    }

    const tab = parseAdminTabToken(segments[1]) || 'users';
    const drawerUserId = sanitizeRouteParamId(params.get('drawer'));
    return {
      kind: 'admin',
      tab,
      drawerUserId,
    };
  }

  const section = parseNavSectionToken(segments[0]);
  if (!section) {
    return { kind: 'user', section: 'gallery', folderId: '' };
  }
  const folderId =
    section === 'files' || section === 'locker'
      ? sanitizeRouteParamId(params.get('folder'))
      : '';
  return {
    kind: 'user',
    section,
    folderId,
  };
}

export function serializeAppHashRoute(route: ParsedAppRoute): string {
  if (route.kind === 'admin_inspect') {
    const targetUid = sanitizeRouteParamId(route.targetUid);
    if (!targetUid) {
      return `#/admin/${route.returnTab || 'users'}`;
    }
    const section = parseNavSectionToken(route.section) || 'gallery';
    const params = new URLSearchParams();
    const folderId =
      section === 'files' || section === 'locker'
        ? sanitizeRouteParamId(route.folderId)
        : '';
    if (folderId) {
      params.set('folder', folderId);
    }
    if (route.returnTab && route.returnTab !== 'users') {
      params.set('from', route.returnTab);
    }
    const qs = params.toString();
    return `#/admin/inspect/${encodeURIComponent(targetUid)}/${section}${qs ? `?${qs}` : ''}`;
  }

  if (route.kind === 'admin') {
    const tab = parseAdminTabToken(route.tab) || 'users';
    const drawerUserId = sanitizeRouteParamId(route.drawerUserId);
    const qs = drawerUserId ? `?drawer=${encodeURIComponent(drawerUserId)}` : '';
    return `#/admin/${tab}${qs}`;
  }

  const section = parseNavSectionToken(route.section) || 'gallery';
  const folderId =
    section === 'files' || section === 'locker'
      ? sanitizeRouteParamId(route.folderId)
      : '';
  const qs = folderId ? `?folder=${encodeURIComponent(folderId)}` : '';
  return `#/${section}${qs}`;
}

export function serializeAppRouteSnapshot(route: ParsedAppRoute): string {
  return JSON.stringify({
    hash: serializeAppHashRoute(route),
    updatedAtMs: Date.now(),
  });
}

export function parseAppRouteSnapshot(raw: string | null): ParsedAppRoute | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { hash?: unknown };
    if (typeof parsed?.hash !== 'string') return null;
    return parseAppHashRoute(parsed.hash);
  } catch {
    return null;
  }
}

export type AppTheme = 'flade-purple' | 'ecube';

export const APP_THEME_STORAGE_KEY = 'flash_cloud_theme_v1';

export function parseAppTheme(raw: unknown): AppTheme {
  if (typeof raw !== 'string') return 'flade-purple';
  return raw.trim().toLowerCase() === 'ecube' ? 'ecube' : 'flade-purple';
}

export type FilePreviewKind =
  | 'image'
  | 'svg'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'csv'
  | 'json'
  | 'text'
  | 'zip'
  | 'office'
  | 'binary';

export function resolveFilePreviewKind(
  mimeType: string | undefined,
  filename: string,
  categoryHint?: FileCategory
): FilePreviewKind {
  const ext = extractFileExtension(filename);
  const rawMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  const resolvedMime = resolveCanonicalMimeType(mimeType, filename);

  if (ext === 'svg' || resolvedMime === 'image/svg+xml') {
    return 'svg';
  }
  if (ext === 'pdf' || resolvedMime === 'application/pdf') {
    return 'pdf';
  }
  if (
    ext === 'csv' ||
    ext === 'tsv' ||
    resolvedMime === 'text/csv' ||
    resolvedMime === 'text/tab-separated-values'
  ) {
    return 'csv';
  }
  if (
    ext === 'json' ||
    ext === 'geojson' ||
    resolvedMime === 'application/json' ||
    resolvedMime === 'application/geo+json'
  ) {
    return 'json';
  }
  if (
    ext === 'zip' ||
    ext === 'cbz' ||
    resolvedMime === 'application/zip' ||
    resolvedMime === 'application/x-zip-compressed' ||
    resolvedMime === 'application/vnd.comicbook+zip'
  ) {
    return 'zip';
  }
  if (
    OFFICE_DOCUMENT_EXTENSIONS.has(ext) ||
    resolvedMime.includes('word') ||
    resolvedMime.includes('spreadsheet') ||
    resolvedMime.includes('presentation') ||
    resolvedMime.includes('ms-excel') ||
    resolvedMime.includes('ms-powerpoint') ||
    resolvedMime.includes('opendocument') ||
    resolvedMime === 'application/epub+zip' ||
    resolvedMime === 'application/rtf'
  ) {
    return 'office';
  }
  if (ext === 'ts') {
    if (rawMime.startsWith('video/') || categoryHint === 'video') {
      return 'video';
    }
    return 'text';
  }
  if (
    TEXT_CODE_EXTENSIONS.has(ext) ||
    ext === 'dockerfile' ||
    ext === 'makefile' ||
    resolvedMime.startsWith('text/') ||
    resolvedMime === 'application/xml' ||
    resolvedMime === 'application/yaml' ||
    resolvedMime === 'application/toml' ||
    resolvedMime === 'application/sql' ||
    resolvedMime === 'application/javascript' ||
    resolvedMime === 'application/xhtml+xml' ||
    resolvedMime === 'application/x-subrip'
  ) {
    return 'text';
  }
  if (resolvedMime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext) || categoryHint === 'image') {
    return 'image';
  }
  if (resolvedMime.startsWith('video/') || VIDEO_EXTENSIONS.has(ext) || categoryHint === 'video') {
    return 'video';
  }
  if (resolvedMime.startsWith('audio/') || AUDIO_EXTENSIONS.has(ext) || categoryHint === 'audio') {
    return 'audio';
  }
  return 'binary';
}

export type FriendlyFileFormatKey =
  | 'word'
  | 'excel'
  | 'powerpoint'
  | 'odt'
  | 'ods'
  | 'odp'
  | 'rtf'
  | 'epub'
  | 'zip'
  | 'rar'
  | '7z'
  | 'archive'
  | 'apk'
  | 'executable'
  | 'disk_image'
  | 'pdf'
  | 'csv'
  | 'json'
  | 'text'
  | 'video'
  | 'audio'
  | 'image'
  | 'generic';

export function resolveFriendlyFileType(
  mimeType: string | undefined,
  filename: string
): { extLabel: string; formatKey: FriendlyFileFormatKey } {
  const ext = extractFileExtension(filename);
  const extLabel = (ext || 'FILE').toUpperCase().slice(0, 8);
  const kind = resolveFilePreviewKind(mimeType, filename);

  if (ext === 'doc' || ext === 'docx' || ext === 'dotx') {
    return { extLabel, formatKey: 'word' };
  }
  if (ext === 'xls' || ext === 'xlsx' || ext === 'xlsm' || ext === 'xlsb') {
    return { extLabel, formatKey: 'excel' };
  }
  if (ext === 'ppt' || ext === 'pptx' || ext === 'ppsx') {
    return { extLabel, formatKey: 'powerpoint' };
  }
  if (ext === 'odt' || ext === 'pages') {
    return { extLabel, formatKey: 'odt' };
  }
  if (ext === 'ods' || ext === 'numbers') {
    return { extLabel, formatKey: 'ods' };
  }
  if (ext === 'odp' || ext === 'key') {
    return { extLabel, formatKey: 'odp' };
  }
  if (ext === 'rtf') {
    return { extLabel, formatKey: 'rtf' };
  }
  if (ext === 'epub') {
    return { extLabel, formatKey: 'epub' };
  }
  if (ext === 'zip' || ext === 'cbz') {
    return { extLabel, formatKey: 'zip' };
  }
  if (ext === 'rar') {
    return { extLabel, formatKey: 'rar' };
  }
  if (ext === '7z') {
    return { extLabel, formatKey: '7z' };
  }
  if (['tar', 'gz', 'tgz', 'bz2', 'xz', 'jar'].includes(ext)) {
    return { extLabel, formatKey: 'archive' };
  }
  if (ext === 'apk') {
    return { extLabel, formatKey: 'apk' };
  }
  if (['exe', 'msi', 'deb', 'rpm'].includes(ext)) {
    return { extLabel, formatKey: 'executable' };
  }
  if (['iso', 'dmg', 'ipa'].includes(ext)) {
    return { extLabel, formatKey: 'disk_image' };
  }
  if (kind === 'pdf') return { extLabel, formatKey: 'pdf' };
  if (kind === 'csv') return { extLabel, formatKey: 'csv' };
  if (kind === 'json') return { extLabel, formatKey: 'json' };
  if (kind === 'text') return { extLabel, formatKey: 'text' };
  if (kind === 'video') return { extLabel, formatKey: 'video' };
  if (kind === 'audio') return { extLabel, formatKey: 'audio' };
  if (kind === 'image' || kind === 'svg') return { extLabel, formatKey: 'image' };
  return { extLabel, formatKey: 'generic' };
}

export interface DelimitedTablePreview {
  delimiter: ',' | '\t';
  headers: string[];
  rows: string[][];
  totalColumns: number;
  truncated: boolean;
}

export function parseDelimitedTablePreview(
  rawText: string,
  preferredDelimiter?: ',' | '\t',
  maxDataRows = 200,
  maxColumns = 40
): DelimitedTablePreview {
  const cleaned = (rawText || '').replace(/^\uFEFF/, '');
  const firstNewline = cleaned.search(/\r?\n|\r/);
  const firstLine = firstNewline >= 0 ? cleaned.slice(0, firstNewline) : cleaned;
  const delimiter: ',' | '\t' =
    preferredDelimiter ??
    ((firstLine.match(/\t/g)?.length || 0) > (firstLine.match(/,/g)?.length || 0) ? '\t' : ',');

  const parsedRows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  let truncated = false;
  const maxStoredRows = Math.max(2, maxDataRows + 1);

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"' && currentCell.length === 0) {
      inQuotes = true;
      continue;
    }
    if (ch === delimiter) {
      if (currentRow.length < maxColumns) {
        currentRow.push(currentCell);
      }
      currentCell = '';
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') {
        i += 1;
      }
      if (currentRow.length < maxColumns) {
        currentRow.push(currentCell);
      }
      currentCell = '';
      if (currentRow.some((cell) => cell !== '') || parsedRows.length > 0) {
        if (parsedRows.length >= maxStoredRows) {
          truncated = true;
          currentRow = [];
          break;
        }
        parsedRows.push(currentRow);
      }
      currentRow = [];
      continue;
    }
    currentCell += ch;
  }

  if (!truncated && (currentCell.length > 0 || currentRow.length > 0)) {
    if (currentRow.length < maxColumns) {
      currentRow.push(currentCell);
    }
    if (parsedRows.length >= maxStoredRows) {
      truncated = true;
    } else {
      parsedRows.push(currentRow);
    }
  }

  if (parsedRows.length === 0) {
    return { delimiter, headers: [], rows: [], totalColumns: 0, truncated: false };
  }

  const totalColumns = Math.min(
    maxColumns,
    parsedRows.reduce((max, row) => Math.max(max, row.length), 1)
  );

  const normalizeRow = (row: string[]) =>
    Array.from({ length: totalColumns }, (_, idx) => row[idx] ?? '');

  return {
    delimiter,
    headers: normalizeRow(parsedRows[0]),
    rows: parsedRows.slice(1).map(normalizeRow),
    totalColumns,
    truncated,
  };
}

export function hasBinaryControlBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength === 0) return false;
  // Allow UTF-16 BOM text files
  if (
    bytes.byteLength >= 2 &&
    ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))
  ) {
    return false;
  }
  const inspectLen = Math.min(bytes.byteLength, 4096);
  for (let i = 0; i < inspectLen; i += 1) {
    if (bytes[i] === 0) {
      return true;
    }
  }
  return false;
}

export function decodeTextSliceSafely(bytes: Uint8Array): { text: string; isBinary: boolean } {
  if (hasBinaryControlBytes(bytes)) {
    return { text: '', isBinary: true };
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      text: new TextDecoder('utf-16le', { fatal: false }).decode(bytes.subarray(2)),
      isBinary: false,
    };
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      text: new TextDecoder('utf-16be', { fatal: false }).decode(bytes.subarray(2)),
      isBinary: false,
    };
  }
  return {
    text: new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/^\uFEFF/, ''),
    isBinary: false,
  };
}

export interface ZipEntryPreview {
  name: string;
  isDirectory: boolean;
  uncompressedSize: number;
  compressedSize: number;
  encrypted: boolean;
}

export interface ZipDirectoryLocateResult {
  valid: boolean;
  totalEntries: number;
  centralDirOffset: number;
  centralDirSize: number;
  isZip64: boolean;
}

export interface ZipDirectorySummary {
  valid: boolean;
  totalEntries: number;
  entries: ZipEntryPreview[];
  truncated: boolean;
  hasEncryptedEntries: boolean;
  isZip64: boolean;
}

export function locateZipCentralDirectoryFromTail(
  tailBytes: Uint8Array
): ZipDirectoryLocateResult {
  if (tailBytes.byteLength < 22) {
    return {
      valid: false,
      totalEntries: 0,
      centralDirOffset: 0,
      centralDirSize: 0,
      isZip64: false,
    };
  }
  const view = new DataView(tailBytes.buffer, tailBytes.byteOffset, tailBytes.byteLength);
  const minScan = Math.max(0, tailBytes.byteLength - 65558);
  let eocdPos = -1;
  for (let i = tailBytes.byteLength - 22; i >= minScan; i -= 1) {
    if (
      tailBytes[i] === 0x50 &&
      tailBytes[i + 1] === 0x4b &&
      tailBytes[i + 2] === 0x05 &&
      tailBytes[i + 3] === 0x06
    ) {
      const commentLen = view.getUint16(i + 20, true);
      if (i + 22 + commentLen <= tailBytes.byteLength) {
        eocdPos = i;
        break;
      }
    }
  }
  if (eocdPos < 0) {
    return {
      valid: false,
      totalEntries: 0,
      centralDirOffset: 0,
      centralDirSize: 0,
      isZip64: false,
    };
  }

  const totalEntries = view.getUint16(eocdPos + 10, true);
  const centralDirSize = view.getUint32(eocdPos + 12, true);
  const centralDirOffset = view.getUint32(eocdPos + 16, true);
  const isZip64 =
    totalEntries === 0xffff || centralDirSize === 0xffffffff || centralDirOffset === 0xffffffff;

  return {
    valid: true,
    totalEntries,
    centralDirOffset,
    centralDirSize,
    isZip64,
  };
}

export function parseZipCentralDirectoryEntries(
  cdBytes: Uint8Array,
  expectedTotalEntries: number,
  maxEntries = 200
): ZipDirectorySummary {
  const view = new DataView(cdBytes.buffer, cdBytes.byteOffset, cdBytes.byteLength);
  const utf8Decoder = new TextDecoder('utf-8', { fatal: false });
  const entries: ZipEntryPreview[] = [];
  let hasEncryptedEntries = false;
  let pos = 0;

  while (pos + 46 <= cdBytes.byteLength) {
    if (
      cdBytes[pos] !== 0x50 ||
      cdBytes[pos + 1] !== 0x4b ||
      cdBytes[pos + 2] !== 0x01 ||
      cdBytes[pos + 3] !== 0x02
    ) {
      break;
    }

    const flags = view.getUint16(pos + 8, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const fileNameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const totalHeaderLen = 46 + fileNameLen + extraLen + commentLen;

    if (pos + totalHeaderLen > cdBytes.byteLength) {
      break;
    }

    const nameBytes = cdBytes.subarray(pos + 46, pos + 46 + fileNameLen);
    const name = utf8Decoder.decode(nameBytes);
    const encrypted = (flags & 0x01) !== 0;
    if (encrypted) hasEncryptedEntries = true;

    if (entries.length < maxEntries) {
      entries.push({
        name,
        isDirectory: name.endsWith('/'),
        uncompressedSize,
        compressedSize,
        encrypted,
      });
    } else {
      break;
    }

    pos += totalHeaderLen;
  }

  const totalEntries = Math.max(expectedTotalEntries, entries.length);
  return {
    valid: entries.length > 0 || expectedTotalEntries === 0,
    totalEntries,
    entries,
    truncated: totalEntries > entries.length,
    hasEncryptedEntries,
    isZip64: false,
  };
}

export function parseZipCentralDirectory(
  zipBytes: Uint8Array,
  maxEntries = 200
): ZipDirectorySummary {
  const located = locateZipCentralDirectoryFromTail(zipBytes);
  if (!located.valid) {
    return {
      valid: false,
      totalEntries: 0,
      entries: [],
      truncated: false,
      hasEncryptedEntries: false,
      isZip64: false,
    };
  }
  if (located.isZip64) {
    return {
      valid: false,
      totalEntries: located.totalEntries,
      entries: [],
      truncated: false,
      hasEncryptedEntries: false,
      isZip64: true,
    };
  }
  if (located.totalEntries === 0) {
    return {
      valid: true,
      totalEntries: 0,
      entries: [],
      truncated: false,
      hasEncryptedEntries: false,
      isZip64: false,
    };
  }
  const cdSlice = zipBytes.subarray(located.centralDirOffset);
  return parseZipCentralDirectoryEntries(cdSlice, located.totalEntries, maxEntries);
}

export function formatAudioElapsedSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const rounded = Math.floor(seconds);
  const hours = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}







