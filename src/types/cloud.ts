export type NavSection = 'gallery' | 'audio' | 'files' | 'trash' | 'favourite' | 'locker';

export type AdminConsoleTab = 'users' | 'analytics' | 'activity' | 'files';

export type FileCategory = 'image' | 'video' | 'audio' | 'document' | 'other';

export type GalleryMediaFilter = 'all' | 'image' | 'video' | 'audio';

export type FileSortOrder = 'newest' | 'oldest' | 'largest' | 'smallest';

export type AdminUserFilter = 'all' | 'active' | 'admins' | 'banned';

export type AdminUserSort = 'storage_desc' | 'newest' | 'username_asc';

export type AdminScopeFilter = 'all' | 'drive' | 'locker' | 'trash';

export interface UserProfile {
  uid: string;
  username: string;
  usernameKey?: string;
  email: string;
  phone: string;
  photoURL: string;
  lockerPinHash?: string;
  lockerPinSalt?: string;
  isBanned?: boolean;
  bannedAt?: string;
  isSubAdmin?: boolean;
  subAdminGrantedAt?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminSecurityConfig {
  unlockPinHash: string;
  unlockPinSalt: string;
  updatedAtMs?: number;
}

export interface AdminUserSummary {
  user: UserProfile;
  totalBytes: number;
  standardBytes: number;
  lockerBytes: number;
  trashBytes: number;
  totalFiles: number;
  totalFolders: number;
  lockedFiles: number;
  lockedFolders: number;
  trashedCount: number;
  storageLabel: string;
}

export interface CloudFolder {
  id: string;
  ownerId: string;
  name: string;
  parentId: string;
  isFavorite: boolean;
  isTrashed: boolean;
  trashedAt: string;
  isLocked?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CloudFile {
  id: string;
  ownerId: string;
  name: string;
  folderId: string;
  mimeType: string;
  category: FileCategory;
  sizeBytes: number;
  storageKey: string;
  /** Optional inline preview URL for bundled/sandbox sample assets or external URLs */
  previewUrl?: string;
  /** Ephemeral client-side signed URL resolved from private cloud storage */
  signedUrl?: string;
  isFavorite: boolean;
  isTrashed: boolean;
  trashedAt: string;
  userDeleted?: boolean;
  userDeletedAt?: string;
  isLocked?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}
