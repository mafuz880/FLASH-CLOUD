import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckSquare,
  CloudUpload,
  Download,
  FolderInput,
  FolderPlus,
  Image as ImageIcon,
  Lock,
  Music,
  RotateCcw,
  Star,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { BannedAccountScreen } from './components/BannedAccountScreen';
import { CloudUploadMark, CornerUploadWave } from './components/BrandMark';
import { DeveloperPortal, type DeveloperPortalRouteState } from './components/DeveloperPortal';
import { FileCard } from './components/FileCard';
import { FilterDropdown } from './components/FilterDropdown';
import { FolderCard } from './components/FolderCard';
import { LoginScreen } from './components/LoginScreen';
import { SupabaseSetupModal } from './components/SupabaseSetupModal';
import {
  ConfirmModal,
  HelplineModal,
  LockerPinModal,
  NamePromptModal,
  PreviewModal,
  TransferFolderModal,
  UploadModal,
} from './components/Modals';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { useInlineAudioPlayer } from './hooks/useInlineAudioPlayer';
import { useSwipeDrawer } from './hooks/useSwipeDrawer';
import {
  formatBulkDeleteTitle,
  formatBulkLockerContext,
  formatDeleteTitle,
  formatLockerActionContext,
  formatSearchResultsLabel,
  formatSelectedCount,
  localizeUploadNotice,
  useLanguage,
} from './i18n/LanguageContext';
import {
  type LiveSupabaseHealthReport,
  ensureSupabaseConfigured,
  getSupabaseClient,
  getSupabaseConfigStatus,
  isSupabaseReady,
  resolveLiveSupabaseSession,
  runLiveSupabaseHealthCheck,
  setCachedGmailAccessToken,
  startGoogleOAuthLogin,
} from './lib/supabase';
import {
  AccountNotFoundError,
  UsernameTakenError,
  adminBatchSetBanStatusInCloud,
  adminDeleteFilesInCloud,
  adminRestoreFilesInCloud,
  createFolderInCloud,
  fetchAdminSecurityConfig,
  moveFileToFolderInCloud,
  permanentlyDeleteFileFromCloud,
  permanentlyDeleteFolderFromCloud,
  renameItemInCloud,
  saveAdminUnlockPinInCloud,
  saveLockerPinInCloud,
  saveUploadedFileMetadata,
  setFileLockerStateInCloud,
  setFolderLockerStateInCloud,
  setTrashStateInCloud,
  setUserBanStatusInCloud,
  setUserSubAdminStatusInCloud,
  subscribeAdminSecurityConfig,
  subscribeAllFilesForAdmin,
  subscribeAllFoldersForAdmin,
  subscribeAllUsersForAdmin,
  subscribeFiles,
  subscribeFolders,
  subscribeUserProfile,
  syncFilesUserDeletedColumnSupport,
  toggleFavoriteInCloud,
  uploadBinaryFile,
  upsertUserProfile,
} from './services/cloudService';
import type {
  AdminSecurityConfig,
  CloudFile,
  CloudFolder,
  FileSortOrder,
  GalleryMediaFilter,
  NavSection,
  UserProfile,
} from './types/cloud';
import {
  SCHEMA_LIMITS,
  TELEGRAM_DIRECT_PART_BYTES,
  applyAdminRestoreToFilesState,
  applyUserPurgeToFilesState,
  buildBulkDeletePlan,
  buildPersistentSessionSnapshot,
  buildStorageUrl,
  canBanTargetUser,
  canManageSubAdminRole,
  categorizeFile,
  collectFolderSubtree,
  computeFolderStats,
  filterAndSearchItems,
  formatSupabaseAuthError,
  generateLockerSalt,
  hasPendingOAuthCallbackInUrl,
  hashLockerPin,
  isAdminUser,
  isDeveloperAdminEmail,
  isExplicitInvalidSessionError,
  isOAuthCallbackHash,
  isSuperAdminEmail,
  parseAppHashRoute,
  parseAppRouteSnapshot,
  parsePendingOAuthDraft,
  parsePersistentSessionSnapshot,
  pruneSelectedIds,
  recordRecentItem,
  resolvePreviewCarouselFiles,
  resolveRecentItems,
  sanitizeId,
  serializeAppHashRoute,
  serializeAppRouteSnapshot,
  serializePendingOAuthDraft,
  toggleIdInSet,
  validateLockerPin,
  verifyAdminPortalPinUnlock,
  verifyLockerPin,
  type FormattedSupabaseAuthError,
  type ParsedAppRoute,
  type PendingOAuthDraft,
  type PersistentSessionSnapshot,
  type RecentItemRef,
} from './utils/cloudLogic';

const SANDBOX_STORAGE_KEY = 'flash_cloud_sandbox_v1';
const SANDBOX_ADMIN_STORAGE_KEY = 'flash_cloud_sandbox_admin_v1';
const SANDBOX_ADMIN_PIN_KEY = 'flash_cloud_sandbox_admin_pin_v1';
const RECENT_STORAGE_PREFIX = 'flash_cloud_recent_v1_';
const OAUTH_PENDING_DRAFT_KEY = 'flash_cloud_pending_oauth_v1';
const PERSISTENT_SESSION_KEY = 'flash_cloud_session_snapshot_v1';
const WORKSPACE_CACHE_PREFIX = 'flash_cloud_workspace_v1_';
const ROUTE_STORAGE_PREFIX = 'flash_cloud_route_v1_';

const DEFAULT_ADMIN_ROUTE_STATE: DeveloperPortalRouteState = {
  tab: 'users',
  drawerUserId: '',
  inspectingUserId: '',
  inspectSection: 'gallery',
  inspectFolderId: '',
  returnTab: 'users',
};

function readStoredAppRoute(uid: string | null): ParsedAppRoute | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    return parseAppRouteSnapshot(
      window.localStorage.getItem(`${ROUTE_STORAGE_PREFIX}${sanitizeId(uid)}`)
    );
  } catch {
    return null;
  }
}

function saveStoredAppRoute(uid: string | null, route: ParsedAppRoute): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(
      `${ROUTE_STORAGE_PREFIX}${sanitizeId(uid)}`,
      serializeAppRouteSnapshot(route)
    );
  } catch {
    // Ignore storage quota restrictions
  }
}

function clearStoredAppRoute(uid: string | null): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(`${ROUTE_STORAGE_PREFIX}${sanitizeId(uid)}`);
  } catch {
    // Ignore storage restrictions
  }
}

function resolveBootRoute(
  autostart: boolean,
  snapshotUid: string | undefined,
  pendingOAuth: boolean
): ParsedAppRoute {
  if (typeof window === 'undefined') {
    return { kind: 'user', section: 'gallery', folderId: '' };
  }
  if (pendingOAuth || hasPendingOAuthCallbackInUrl(window.location.search, window.location.hash)) {
    return { kind: 'user', section: 'gallery', folderId: '' };
  }
  const fromHash = parseAppHashRoute(window.location.hash);
  if (fromHash) return fromHash;
  const uid = autostart ? 'sandbox_user_1' : snapshotUid || '';
  const stored = readStoredAppRoute(uid);
  return stored || { kind: 'user', section: 'gallery', folderId: '' };
}

function isAutostartMode(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

function savePendingOAuthDraftStorage(draft: {
  mode: 'login' | 'signup';
  username: string;
  phone: string;
}): void {
  if (typeof window === 'undefined') return;
  const serialized = serializePendingOAuthDraft(draft);
  try {
    window.sessionStorage.setItem(OAUTH_PENDING_DRAFT_KEY, serialized);
  } catch {
    // Ignore sessionStorage restrictions
  }
  try {
    window.localStorage.setItem(OAUTH_PENDING_DRAFT_KEY, serialized);
  } catch {
    // Ignore localStorage restrictions
  }
}

function readPendingOAuthDraftStorage(): PendingOAuthDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const sessionRaw = window.sessionStorage.getItem(OAUTH_PENDING_DRAFT_KEY);
    const parsedSession = parsePendingOAuthDraft(sessionRaw);
    if (parsedSession) return parsedSession;
  } catch {
    // Ignore sessionStorage errors
  }
  try {
    const localRaw = window.localStorage.getItem(OAUTH_PENDING_DRAFT_KEY);
    const parsedLocal = parsePendingOAuthDraft(localRaw);
    if (parsedLocal) return parsedLocal;
  } catch {
    // Ignore localStorage errors
  }
  return null;
}

function clearPendingOAuthDraftStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(OAUTH_PENDING_DRAFT_KEY);
  } catch {
    // Ignore
  }
  try {
    window.localStorage.removeItem(OAUTH_PENDING_DRAFT_KEY);
  } catch {
    // Ignore
  }
}

function readBootSessionState(): {
  snapshot: PersistentSessionSnapshot | null;
  expired: boolean;
  pendingOAuth: boolean;
} {
  if (typeof window === 'undefined' || isAutostartMode()) {
    return { snapshot: null, expired: false, pendingOAuth: false };
  }
  const pendingOAuth = hasPendingOAuthCallbackInUrl(window.location.search, window.location.hash);
  try {
    const raw = window.localStorage.getItem(PERSISTENT_SESSION_KEY);
    const parsed = parsePersistentSessionSnapshot(raw);
    if (parsed.expired) {
      window.localStorage.removeItem(PERSISTENT_SESSION_KEY);
    }
    return {
      snapshot: parsed.snapshot,
      expired: parsed.expired,
      pendingOAuth,
    };
  } catch {
    return { snapshot: null, expired: false, pendingOAuth };
  }
}

function readCachedWorkspace(uid: string | null): {
  folders: CloudFolder[];
  files: CloudFile[];
} {
  if (typeof window === 'undefined' || !uid) {
    return { folders: [], files: [] };
  }
  try {
    const raw = window.localStorage.getItem(`${WORKSPACE_CACHE_PREFIX}${sanitizeId(uid)}`);
    if (!raw) return { folders: [], files: [] };
    const parsed = JSON.parse(raw) as {
      folders?: CloudFolder[];
      files?: CloudFile[];
    };
    return {
      folders: Array.isArray(parsed.folders)
        ? parsed.folders.filter((f) => f && !f.isLocked)
        : [],
      files: Array.isArray(parsed.files)
        ? parsed.files.filter((f) => f && !f.isLocked)
        : [],
    };
  } catch {
    return { folders: [], files: [] };
  }
}

function savePersistentSessionSnapshot(
  nextProfile: UserProfile,
  nextAuthMeta: { email: string; emailVerified: boolean; photoUrl: string },
  resetSignedInWindow = false
): void {
  if (typeof window === 'undefined') return;
  try {
    let existingSignedInAtMs: number | undefined;
    let existingHasLockerPin = false;
    const existing = parsePersistentSessionSnapshot(
      window.localStorage.getItem(PERSISTENT_SESSION_KEY)
    );
    if (existing.snapshot && existing.snapshot.uid === nextProfile.uid) {
      if (!resetSignedInWindow) {
        existingSignedInAtMs = existing.snapshot.signedInAtMs;
      }
      existingHasLockerPin = Boolean(existing.snapshot.profile.hasLockerPin);
    }
    const snapshot = buildPersistentSessionSnapshot(
      nextProfile,
      nextAuthMeta,
      Date.now(),
      existingSignedInAtMs
    );
    if (!snapshot.profile.hasLockerPin && existingHasLockerPin) {
      snapshot.profile.hasLockerPin = true;
    }
    window.localStorage.setItem(PERSISTENT_SESSION_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}

function clearPersistentSessionStorage(uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PERSISTENT_SESSION_KEY);
    if (uid) {
      window.localStorage.removeItem(`${WORKSPACE_CACHE_PREFIX}${sanitizeId(uid)}`);
      window.localStorage.removeItem(`${ROUTE_STORAGE_PREFIX}${sanitizeId(uid)}`);
    }
  } catch {
    // Ignore storage restrictions
  }
}

function createSandboxSeed(): {
  profile: UserProfile;
  folders: CloudFolder[];
  files: CloudFile[];
} {
  const now = Date.now();
  return {
    profile: {
      uid: 'sandbox_user_1',
      username: 'Hunter Flash',
      email: 'mail.hunterflash@gmail.com',
      phone: '+880 1711-223344',
      photoURL: '',
    },
    folders: [
      {
        id: 'fld_design_assets',
        ownerId: 'sandbox_user_1',
        name: 'Design Assets',
        parentId: '',
        isFavorite: false,
        isTrashed: false,
        trashedAt: '',
        createdAtMs: now - 86400000 * 3,
        updatedAtMs: now - 86400000,
      },
      {
        id: 'fld_camera_roll',
        ownerId: 'sandbox_user_1',
        name: 'Camera Roll',
        parentId: '',
        isFavorite: true,
        isTrashed: false,
        trashedAt: '',
        createdAtMs: now - 86400000 * 2,
        updatedAtMs: now - 3600000 * 5,
      },
      {
        id: 'fld_project_docs',
        ownerId: 'sandbox_user_1',
        name: 'Project Docs',
        parentId: '',
        isFavorite: false,
        isTrashed: false,
        trashedAt: '',
        createdAtMs: now - 86400000,
        updatedAtMs: now - 3600000 * 2,
      },
    ],
    files: [
      {
        id: 'fil_sample_banner',
        ownerId: 'sandbox_user_1',
        name: 'flash-cloud-overview.png',
        folderId: 'fld_design_assets',
        mimeType: 'image/png',
        category: 'image',
        sizeBytes: 342180,
        storageKey: 'sample-banner.png',
        previewUrl: '/assets/aistudio/Picsart_26-11-25_00-21-33-969_703345aa.png',
        isFavorite: true,
        isTrashed: false,
        trashedAt: '',
        createdAtMs: now - 7200000,
        updatedAtMs: now - 7200000,
      },
    ],
  };
}

function createSandboxAdminSeed(): {
  users: UserProfile[];
  folders: CloudFolder[];
  files: CloudFile[];
} {
  const now = Date.now();
  return {
    users: [
      {
        uid: 'sandbox_user_arafat',
        username: 'arafat_cloud',
        email: 'arafat.hossain@gmail.com',
        phone: '+880 1819-445566',
        photoURL: '',
        isBanned: false,
        bannedAt: '',
        createdAtMs: now - 86400000 * 14,
        updatedAtMs: now - 3600000 * 2,
      },
      {
        uid: 'sandbox_user_nadia',
        username: 'nadia_studio',
        email: 'nadia.rahman@gmail.com',
        phone: '+880 1912-887766',
        photoURL: '',
        isBanned: false,
        bannedAt: '',
        createdAtMs: now - 86400000 * 9,
        updatedAtMs: now - 3600000 * 6,
      },
      {
        uid: 'sandbox_user_rafi',
        username: 'rafi_archive',
        email: 'rafi.ahmed@gmail.com',
        phone: '+880 1611-332211',
        photoURL: '',
        isBanned: true,
        bannedAt: new Date(now - 86400000).toISOString(),
        createdAtMs: now - 86400000 * 21,
        updatedAtMs: now - 86400000,
      },
    ],
    folders: [
      {
        id: 'fld_arafat_work',
        ownerId: 'sandbox_user_arafat',
        name: 'Client Deliverables',
        parentId: '',
        isFavorite: true,
        isTrashed: false,
        trashedAt: '',
        isLocked: false,
        createdAtMs: now - 86400000 * 10,
        updatedAtMs: now - 3600000 * 3,
      },
      {
        id: 'fld_arafat_vault',
        ownerId: 'sandbox_user_arafat',
        name: 'Private Vault Docs',
        parentId: '',
        isFavorite: false,
        isTrashed: false,
        trashedAt: '',
        isLocked: true,
        createdAtMs: now - 86400000 * 5,
        updatedAtMs: now - 3600000 * 4,
      },
      {
        id: 'fld_nadia_raw',
        ownerId: 'sandbox_user_nadia',
        name: '4K Raw Footage',
        parentId: '',
        isFavorite: false,
        isTrashed: false,
        trashedAt: '',
        isLocked: false,
        createdAtMs: now - 86400000 * 4,
        updatedAtMs: now - 3600000 * 8,
      },
    ],
    files: [
      {
        id: 'fil_arafat_deck',
        ownerId: 'sandbox_user_arafat',
        name: 'q4-launch-banner.png',
        folderId: 'fld_arafat_work',
        mimeType: 'image/png',
        category: 'image',
        sizeBytes: 42 * 1024 * 1024,
        storageKey: 'sample-banner.png',
        previewUrl: '/assets/aistudio/Picsart_26-11-25_00-21-33-969_703345aa.png',
        isFavorite: true,
        isTrashed: false,
        trashedAt: '',
        isLocked: false,
        createdAtMs: now - 3600000 * 3,
        updatedAtMs: now - 3600000 * 3,
      },
      {
        id: 'fil_arafat_secret',
        ownerId: 'sandbox_user_arafat',
        name: 'passport-backup.png',
        folderId: 'fld_arafat_vault',
        mimeType: 'image/png',
        category: 'image',
        sizeBytes: 18 * 1024 * 1024,
        storageKey: 'sample-banner.png',
        previewUrl: '/assets/aistudio/Picsart_26-11-25_00-21-33-969_703345aa.png',
        isFavorite: false,
        isTrashed: false,
        trashedAt: '',
        isLocked: true,
        createdAtMs: now - 3600000 * 4,
        updatedAtMs: now - 3600000 * 4,
      },
      {
        id: 'fil_nadia_reel',
        ownerId: 'sandbox_user_nadia',
        name: 'studio-master-archive.mp4',
        folderId: 'fld_nadia_raw',
        mimeType: 'video/mp4',
        category: 'video',
        sizeBytes: Math.round(2.45 * 1024 * 1024 * 1024),
        storageKey: 'studio-master-archive.mp4',
        isFavorite: false,
        isTrashed: false,
        trashedAt: '',
        isLocked: false,
        createdAtMs: now - 3600000 * 7,
        updatedAtMs: now - 3600000 * 7,
      },
      {
        id: 'fil_rafi_backup',
        ownerId: 'sandbox_user_rafi',
        name: 'legacy-dataset-backup.zip',
        folderId: '',
        mimeType: 'application/zip',
        category: 'other',
        sizeBytes: 512 * 1024 * 1024,
        storageKey: 'legacy-dataset-backup.zip',
        isFavorite: false,
        isTrashed: false,
        trashedAt: '',
        isLocked: false,
        createdAtMs: now - 86400000 * 2,
        updatedAtMs: now - 86400000 * 2,
      },
    ],
  };
}

export default function App() {
  const { lang, t } = useLanguage();
  const [autostartActive, setAutostartActive] = useState<boolean>(() => isAutostartMode());
  const [bootState] = useState(() => readBootSessionState());
  const [authReady, setAuthReady] = useState<boolean>(() => {
    if (isAutostartMode()) return true;
    if (bootState.snapshot) return true;
    return !bootState.pendingOAuth;
  });
  const [authUid, setAuthUid] = useState<string | null>(() =>
    isAutostartMode() ? null : bootState.snapshot?.uid ?? null
  );
  const [authMeta, setAuthMeta] = useState<{
    email: string;
    emailVerified: boolean;
    photoUrl: string;
  }>(() =>
    !isAutostartMode() && bootState.snapshot
      ? bootState.snapshot.authMeta
      : { email: '', emailVerified: false, photoUrl: '' }
  );
  const [profile, setProfile] = useState<UserProfile | null>(() => {
    if (isAutostartMode()) {
      try {
        const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
        if (raw) {
          return (JSON.parse(raw) as { profile: UserProfile }).profile;
        }
      } catch {
        // fall through
      }
      return createSandboxSeed().profile;
    }
    if (bootState.snapshot) {
      return {
        ...bootState.snapshot.profile,
        lockerPinHash: '',
        lockerPinSalt: '',
      };
    }
    return null;
  });

  const [folders, setFolders] = useState<CloudFolder[]>(() => {
    if (isAutostartMode()) {
      try {
        const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
        if (raw) {
          return (JSON.parse(raw) as { folders: CloudFolder[] }).folders;
        }
      } catch {
        // fall through
      }
      return createSandboxSeed().folders;
    }
    return bootState.snapshot ? readCachedWorkspace(bootState.snapshot.uid).folders : [];
  });

  const [files, setFiles] = useState<CloudFile[]>(() => {
    if (isAutostartMode()) {
      try {
        const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
        if (raw) {
          return (JSON.parse(raw) as { files: CloudFile[] }).files;
        }
      } catch {
        // fall through
      }
      return createSandboxSeed().files;
    }
    return bootState.snapshot ? readCachedWorkspace(bootState.snapshot.uid).files : [];
  });

  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorDetail, setAuthErrorDetail] = useState<FormattedSupabaseAuthError | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [bootRoute] = useState<ParsedAppRoute>(() =>
    resolveBootRoute(isAutostartMode(), bootState.snapshot?.uid, bootState.pendingOAuth)
  );
  const [cloudFoldersSynced, setCloudFoldersSynced] = useState<boolean>(() => isAutostartMode());
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Navigation & filtering state (initialized from URL hash / saved route)
  const [activeSection, setActiveSection] = useState<NavSection>(() =>
    bootRoute.kind === 'user' ? bootRoute.section : 'gallery'
  );
  const [activeFolderId, setActiveFolderId] = useState<string>(() =>
    bootRoute.kind === 'user' ? bootRoute.folderId : ''
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [galleryFilter, setGalleryFilter] = useState<GalleryMediaFilter>('all');
  const [sortOrder, setSortOrder] = useState<FileSortOrder>('newest');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [recentRefs, setRecentRefs] = useState<RecentItemRef[]>([]);

  // Modal & Private Locker states (always locked after browser reload)
  const [lockerUnlocked, setLockerUnlocked] = useState(false);
  const [lockerPinModalOpen, setLockerPinModalOpen] = useState<boolean>(
    () => bootRoute.kind === 'user' && bootRoute.section === 'locker'
  );
  const [developerPortalOpen, setDeveloperPortalOpen] = useState<boolean>(
    () => bootRoute.kind === 'admin' || bootRoute.kind === 'admin_inspect'
  );
  const [developerPortalUnlocked, setDeveloperPortalUnlocked] = useState(false);
  const [adminPinGateModalOpen, setAdminPinGateModalOpen] = useState<boolean>(
    () => bootRoute.kind === 'admin' || bootRoute.kind === 'admin_inspect'
  );
  const [adminRouteState, setAdminRouteState] = useState<DeveloperPortalRouteState>(() => {
    if (bootRoute.kind === 'admin') {
      return {
        ...DEFAULT_ADMIN_ROUTE_STATE,
        tab: bootRoute.tab,
        drawerUserId: bootRoute.drawerUserId,
      };
    }
    if (bootRoute.kind === 'admin_inspect') {
      return {
        tab: bootRoute.returnTab,
        drawerUserId: '',
        inspectingUserId: bootRoute.targetUid,
        inspectSection: bootRoute.section,
        inspectFolderId: bootRoute.folderId,
        returnTab: bootRoute.returnTab,
      };
    }
    return DEFAULT_ADMIN_ROUTE_STATE;
  });
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>(() => {
    if (!isAutostartMode()) return [];
    try {
      const raw = localStorage.getItem(SANDBOX_ADMIN_STORAGE_KEY);
      if (raw) {
        return (JSON.parse(raw) as { users: UserProfile[] }).users;
      }
    } catch {
      // fall through
    }
    return createSandboxAdminSeed().users;
  });
  const [adminFolders, setAdminFolders] = useState<CloudFolder[]>(() => {
    if (!isAutostartMode()) return [];
    try {
      const raw = localStorage.getItem(SANDBOX_ADMIN_STORAGE_KEY);
      if (raw) {
        return (JSON.parse(raw) as { folders: CloudFolder[] }).folders;
      }
    } catch {
      // fall through
    }
    return createSandboxAdminSeed().folders;
  });
  const [adminFiles, setAdminFiles] = useState<CloudFile[]>(() => {
    if (!isAutostartMode()) return [];
    try {
      const raw = localStorage.getItem(SANDBOX_ADMIN_STORAGE_KEY);
      if (raw) {
        return (JSON.parse(raw) as { files: CloudFile[] }).files;
      }
    } catch {
      // fall through
    }
    return createSandboxAdminSeed().files;
  });
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminSecurityConfig, setAdminSecurityConfig] = useState<AdminSecurityConfig | null>(() => {
    if (!isAutostartMode()) return null;
    try {
      const raw = localStorage.getItem(SANDBOX_ADMIN_PIN_KEY);
      if (raw) {
        return JSON.parse(raw) as AdminSecurityConfig;
      }
    } catch {
      // fall through
    }
    return null;
  });
  const [pendingLockerMove, setPendingLockerMove] = useState<{
    action: 'lock' | 'unlock';
    folders: CloudFolder[];
    files: CloudFile[];
  } | null>(null);
  const [unlockTransferFiles, setUnlockTransferFiles] = useState<CloudFile[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [queuedDropFiles, setQueuedDropFiles] = useState<File[]>([]);
  const [pageDragActive, setPageDragActive] = useState(false);
  const [helplineOpen, setHelplineOpen] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<CloudFile | null>(null);
  const { audioPlayback, toggleFilePlayback, stopAudioPlayback } = useInlineAudioPlayer();

  useEffect(() => {
    if (previewFile) {
      stopAudioPlayback();
    }
  }, [previewFile, stopAudioPlayback]);
  const [renameTarget, setRenameTarget] = useState<{
    kind: 'folder' | 'file';
    id: string;
    name: string;
  } | null>(null);
  const [transferTargets, setTransferTargets] = useState<CloudFile[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(() => new Set());
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(() => new Set());
  const [bulkActionBusy, setBulkActionBusy] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const [supabaseStatus, setSupabaseStatus] = useState(() => getSupabaseConfigStatus());
  const [supabaseHealth, setSupabaseHealth] = useState<LiveSupabaseHealthReport | null>(null);
  const [setupGuideOpen, setSetupGuideOpen] = useState(false);
  const [externalOAuthUrl, setExternalOAuthUrl] = useState<string | null>(null);

  const applySupabaseHealthReport = useCallback((report: LiveSupabaseHealthReport) => {
    setSupabaseHealth(report);
    setSupabaseStatus(report.config);
    syncFilesUserDeletedColumnSupport(
      report.userDeletedColumnStatus === 'ready'
        ? true
        : report.userDeletedColumnStatus === 'missing'
        ? false
        : null
    );
  }, []);

  const recheckSupabaseHealth = useCallback(async () => {
    const report = await runLiveSupabaseHealthCheck();
    applySupabaseHealthReport(report);
    return report;
  }, [applySupabaseHealthReport]);

  // Keep pending login inputs across OAuth redirect
  const pendingCredentialsRef = useRef<{
    mode: 'login' | 'signup';
    username: string;
    phone: string;
  } | null>(null);
  const handledAuthUserRef = useRef<string | null>(null);
  const profileRef = useRef<UserProfile | null>(profile);
  profileRef.current = profile;
  const authUidRef = useRef<string | null>(authUid);
  authUidRef.current = authUid;
  const authMetaRef = useRef(authMeta);
  authMetaRef.current = authMeta;
  const sessionExpiredOnBootRef = useRef<boolean>(bootState.expired);
  const lastEmptyTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const pageDragDepthRef = useRef(0);

  // Persist sandbox state if autostart mode is active
  useEffect(() => {
    if (!autostartActive || !profile) return;
    try {
      localStorage.setItem(
        SANDBOX_STORAGE_KEY,
        JSON.stringify({ profile, folders, files })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [autostartActive, profile, folders, files]);

  // Persist sandbox admin directory changes if autostart mode is active
  useEffect(() => {
    if (!autostartActive) return;
    try {
      localStorage.setItem(
        SANDBOX_ADMIN_STORAGE_KEY,
        JSON.stringify({ users: adminUsers, folders: adminFolders, files: adminFiles })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [autostartActive, adminUsers, adminFolders, adminFiles]);

  // Persist custom Admin Unlock PIN hash/salt in demo sandbox mode
  useEffect(() => {
    if (!autostartActive) return;
    try {
      if (adminSecurityConfig) {
        localStorage.setItem(SANDBOX_ADMIN_PIN_KEY, JSON.stringify(adminSecurityConfig));
      } else {
        localStorage.removeItem(SANDBOX_ADMIN_PIN_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [autostartActive, adminSecurityConfig]);

  // Listen to Supabase Authentication state & handle OAuth callback
  useEffect(() => {
    if (autostartActive) return;

    // Surface OAuth errors returned in URL query params (if any)
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const oauthErrDesc = searchParams.get('error_description') || searchParams.get('error');
      if (oauthErrDesc) {
        const formatted = formatSupabaseAuthError(oauthErrDesc, {
          origin: window.location.origin,
        });
        setAuthError(formatted.message);
        setAuthErrorDetail(formatted);
        searchParams.delete('error');
        searchParams.delete('error_code');
        searchParams.delete('error_description');
        const cleanedQuery = searchParams.toString();
        const cleanedUrl = `${window.location.pathname}${cleanedQuery ? `?${cleanedQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanedUrl);
      }
    }

    let cancelled = false;
    let unsubscribeAuth: (() => void) | null = null;
    let oauthCallbackTimer: number | null = null;

    const clearToLogin = () => {
      if (cancelled) return;
      handledAuthUserRef.current = null;
      setCachedGmailAccessToken(null);
      clearPersistentSessionStorage(authUidRef.current);
      setAuthUid(null);
      setAuthMeta({ email: '', emailVerified: false, photoUrl: '' });
      setProfile(null);
      setFolders([]);
      setFiles([]);
      setLockerUnlocked(false);
      setLockerPinModalOpen(false);
      setDeveloperPortalOpen(false);
      setDeveloperPortalUnlocked(false);
      setAdminPinGateModalOpen(false);
      setAdminRouteState(DEFAULT_ADMIN_ROUTE_STATE);
      setCloudFoldersSynced(false);
      setAdminUsers([]);
      setAdminFolders([]);
      setAdminFiles([]);
      setAdminSecurityConfig(null);
      setPendingLockerMove(null);
      setActiveFolderId('');
      setActiveSection('gallery');
      setGalleryFilter('all');
      setSearchQuery('');
      setIsSigningIn(false);
      setAuthReady(true);
    };

    const bootAuth = async () => {
      let client = getSupabaseClient();
      if (!client) {
        const resolved = await ensureSupabaseConfigured();
        if (cancelled) return;
        setSupabaseStatus(resolved);
        client = getSupabaseClient();
      }

      if (!client) {
        setAuthReady(true);
        return;
      }

      if (sessionExpiredOnBootRef.current) {
        sessionExpiredOnBootRef.current = false;
        await client.auth.signOut().catch(() => {});
        clearToLogin();
        return;
      }

      void runLiveSupabaseHealthCheck().then((report) => {
        if (!cancelled) {
          applySupabaseHealthReport(report);
        }
      });

      const peekPendingDraft = (): {
        mode: 'login' | 'signup';
        username: string;
        phone: string;
      } | null => {
        if (pendingCredentialsRef.current) {
          return pendingCredentialsRef.current;
        }
        const storedDraft = readPendingOAuthDraftStorage();
        if (!storedDraft) return null;
        return {
          mode: storedDraft.mode,
          username: storedDraft.username,
          phone: storedDraft.phone,
        };
      };

      const clearPendingDraft = () => {
        pendingCredentialsRef.current = null;
        clearPendingOAuthDraftStorage();
      };

      const runSyncSession = async (
        session: Awaited<ReturnType<typeof client.auth.getSession>>['data']['session'],
        event: string
      ) => {
        if (cancelled) return;
        const user = session?.user ?? null;
        if (!user) {
          if (event === 'SIGNED_OUT') {
            clearPendingDraft();
            clearToLogin();
            return;
          }
          const hasPendingOAuth =
            typeof window !== 'undefined' &&
            hasPendingOAuthCallbackInUrl(window.location.search, window.location.hash);
          if (hasPendingOAuth) {
            return;
          }
          // If a valid <30-day cached snapshot is already open, keep the workspace available while offline.
          if (profileRef.current) {
            setIsSigningIn(false);
            setAuthReady(true);
            return;
          }
          clearToLogin();
          return;
        }

        if (oauthCallbackTimer !== null) {
          window.clearTimeout(oauthCallbackTimer);
          oauthCallbackTimer = null;
        }

        if (session?.provider_token) {
          setCachedGmailAccessToken(session.provider_token);
        }

        const pending = peekPendingDraft();
        const isFreshInteractiveLogin = Boolean(pending) || event === 'SIGNED_IN';

        if (!isFreshInteractiveLogin && typeof window !== 'undefined') {
          const stored = parsePersistentSessionSnapshot(
            window.localStorage.getItem(PERSISTENT_SESSION_KEY)
          );
          if (stored.expired) {
            clearPendingDraft();
            await client.auth.signOut().catch(() => {});
            clearToLogin();
            return;
          }
        }

        if (!pending && handledAuthUserRef.current === user.id) {
          setIsSigningIn(false);
          setAuthReady(true);
          return;
        }

        const metaObj = (user.user_metadata || {}) as Record<string, unknown>;
        const verified = Boolean(
          user.email_confirmed_at ||
            metaObj.email_verified === true ||
            user.app_metadata?.provider === 'google'
        );
        const photoUrl =
          (typeof metaObj.avatar_url === 'string' && metaObj.avatar_url) ||
          (typeof metaObj.picture === 'string' && metaObj.picture) ||
          '';

        if (
          typeof window !== 'undefined' &&
          hasPendingOAuthCallbackInUrl(window.location.search, window.location.hash)
        ) {
          const cleanSearchParams = new URLSearchParams(window.location.search);
          cleanSearchParams.delete('code');
          cleanSearchParams.delete('state');
          const nextQuery = cleanSearchParams.toString();
          const cleanedPath = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`;
          window.history.replaceState({}, '', cleanedPath);
        }

        try {
          const hydrated = await upsertUserProfile(
            user,
            pending?.username ?? '',
            pending?.phone ?? '',
            pending?.mode ?? 'session'
          );
          if (cancelled) return;
          clearPendingDraft();
          handledAuthUserRef.current = user.id;
          const nextAuthMeta = {
            email: user.email || hydrated.email || '',
            emailVerified: verified,
            photoUrl,
          };
          savePersistentSessionSnapshot(hydrated, nextAuthMeta, isFreshInteractiveLogin);
          if (isFreshInteractiveLogin) {
            setDeveloperPortalOpen(false);
            setDeveloperPortalUnlocked(false);
            setAdminPinGateModalOpen(false);
            setAdminRouteState(DEFAULT_ADMIN_ROUTE_STATE);
            setLockerUnlocked(false);
            setLockerPinModalOpen(false);
            setActiveFolderId('');
            setActiveSection('gallery');
            setGalleryFilter('all');
            setSearchQuery('');
          } else if (typeof window !== 'undefined' && !parseAppHashRoute(window.location.hash)) {
            const restored = readStoredAppRoute(user.id);
            if (restored) {
              if (restored.kind === 'admin' && isAdminUser(hydrated)) {
                setDeveloperPortalOpen(true);
                setDeveloperPortalUnlocked(false);
                setAdminPinGateModalOpen(true);
                setAdminRouteState({
                  ...DEFAULT_ADMIN_ROUTE_STATE,
                  tab: restored.tab,
                  drawerUserId: restored.drawerUserId,
                });
              } else if (restored.kind === 'admin_inspect' && isAdminUser(hydrated)) {
                setDeveloperPortalOpen(true);
                setDeveloperPortalUnlocked(false);
                setAdminPinGateModalOpen(true);
                setAdminRouteState({
                  tab: restored.returnTab,
                  drawerUserId: '',
                  inspectingUserId: restored.targetUid,
                  inspectSection: restored.section,
                  inspectFolderId: restored.folderId,
                  returnTab: restored.returnTab,
                });
              } else if (restored.kind === 'user') {
                setActiveSection(restored.section);
                setActiveFolderId(restored.folderId);
                if (restored.section === 'locker') {
                  setLockerPinModalOpen(true);
                }
              }
            }
          }
          setAuthMeta(nextAuthMeta);
          setAuthUid(user.id);
          setProfile(hydrated);
        } catch (err) {
          if (cancelled) return;
          clearPendingDraft();
          if (err instanceof AccountNotFoundError && !pending) {
            await client.auth.signOut().catch(() => {});
            clearToLogin();
          } else if (err instanceof UsernameTakenError || err instanceof AccountNotFoundError) {
            setAuthError(err.message);
            setAuthErrorDetail(null);
            await client.auth.signOut().catch(() => {});
            clearToLogin();
          } else if (isExplicitInvalidSessionError(err)) {
            await client.auth.signOut().catch(() => {});
            clearToLogin();
          } else if (profileRef.current?.uid === user.id) {
            // Preserve active 30-day cached session when profile hydration hits a transient network error.
            console.warn('Background profile refresh deferred; keeping active session:', err);
          } else {
            handledAuthUserRef.current = null;
            console.error('Failed to hydrate user profile:', err);
            const formatted = formatSupabaseAuthError(err, {
              origin: typeof window !== 'undefined' ? window.location.origin : '',
              hasUrl: getSupabaseConfigStatus().hasUrl,
              hasKey: getSupabaseConfigStatus().hasKey,
            });
            setAuthError(formatted.message);
            setAuthErrorDetail(formatted);
            setAuthUid(null);
            setProfile(null);
          }
        } finally {
          if (!cancelled) {
            setIsSigningIn(false);
            setAuthReady(true);
          }
        }
      };

      // Serialize all auth state transitions through a single-flight queue so
      // INITIAL_SESSION and SIGNED_IN never race or trigger a concurrent signOut mid-signup.
      let syncQueue: Promise<void> = Promise.resolve();
      let receivedAuthSessionEvent = false;
      const syncSession = (
        session: Awaited<ReturnType<typeof client.auth.getSession>>['data']['session'],
        event: string
      ): Promise<void> => {
        if (session?.user) {
          receivedAuthSessionEvent = true;
        }
        syncQueue = syncQueue
          .catch(() => {})
          .then(() => runSyncSession(session, event));
        return syncQueue;
      };

      const { data: authListener } = client.auth.onAuthStateChange((event, session) => {
        void syncSession(session, event);
      });
      unsubscribeAuth = () => {
        authListener.subscription.unsubscribe();
      };

      const live = await resolveLiveSupabaseSession(client);
      if (cancelled) return;

      if (live.session) {
        if (!receivedAuthSessionEvent) {
          await syncSession(live.session, 'INITIAL_SESSION');
        }
        return;
      }

      if (live.invalidRefreshToken) {
        clearPendingDraft();
        await client.auth.signOut().catch(() => {});
        clearToLogin();
        return;
      }

      const pendingOAuth =
        typeof window !== 'undefined' &&
        hasPendingOAuthCallbackInUrl(window.location.search, window.location.hash);

      if (pendingOAuth) {
        oauthCallbackTimer = window.setTimeout(() => {
          if (!cancelled) {
            setAuthReady(true);
          }
        }, 6000);
        return;
      }

      if (profileRef.current && typeof navigator !== 'undefined' && navigator.onLine === false) {
        setAuthReady(true);
        return;
      }

      clearToLogin();
    };

    void bootAuth();

    return () => {
      cancelled = true;
      if (oauthCallbackTimer !== null) {
        window.clearTimeout(oauthCallbackTimer);
      }
      unsubscribeAuth?.();
    };
  }, [autostartActive]);

  // Keep 30-day session snapshot synced with profile updates and cache unlocked workspace items for instant reloads
  useEffect(() => {
    if (autostartActive || !authUid || !profile || profile.uid !== authUid) return;
    savePersistentSessionSnapshot(profile, authMetaRef.current, false);
  }, [autostartActive, authUid, profile]);

  useEffect(() => {
    if (autostartActive || !authUid || !profile || dataLoading || dataError) return;
    try {
      const safeFolders = folders.filter((f) => !f.isLocked);
      const safeFiles = files.filter((f) => !f.isLocked);
      window.localStorage.setItem(
        `${WORKSPACE_CACHE_PREFIX}${sanitizeId(authUid)}`,
        JSON.stringify({ folders: safeFolders, files: safeFiles })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [autostartActive, authUid, profile, folders, files, dataLoading, dataError]);

  // Enforce 30-day session expiry when returning to an already-open tab
  useEffect(() => {
    if (autostartActive || !authUid) return;
    const checkExpiry = async () => {
      const parsed = parsePersistentSessionSnapshot(
        window.localStorage.getItem(PERSISTENT_SESSION_KEY)
      );
      if (parsed.expired) {
        clearPersistentSessionStorage(authUid);
        const client = getSupabaseClient();
        if (client) {
          await client.auth.signOut().catch(() => {});
        }
        handledAuthUserRef.current = null;
        setAuthUid(null);
        setProfile(null);
        setFolders([]);
        setFiles([]);
      }
    };
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkExpiry();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [autostartActive, authUid]);

  // Subscribe to Supabase PostgreSQL tables once authenticated
  useEffect(() => {
    if (autostartActive || !authUid) return;

    setDataLoading(true);
    setDataError(null);
    setCloudFoldersSynced(false);
    let foldersLoaded = false;
    let filesLoaded = false;

    const checkLoaded = () => {
      if (foldersLoaded && filesLoaded) {
        setDataLoading(false);
      }
    };

    const handleSyncError = () => {
      setDataLoading(false);
      setDataError(
        'Could not load your latest cloud files from Supabase. Verify your tables and RLS policies are applied.'
      );
    };

    const unsubProfile = subscribeUserProfile(
      authUid,
      (nextProfile) => {
        if (nextProfile) {
          setProfile(nextProfile);
        }
      },
      handleSyncError
    );

    const unsubFolders = subscribeFolders(
      authUid,
      (nextFolders) => {
        setFolders(nextFolders);
        setCloudFoldersSynced(true);
        foldersLoaded = true;
        checkLoaded();
      },
      () => {
        setCloudFoldersSynced(true);
        foldersLoaded = true;
        handleSyncError();
      }
    );

    const unsubFiles = subscribeFiles(
      authUid,
      (nextFiles) => {
        setFiles(nextFiles);
        filesLoaded = true;
        checkLoaded();
      },
      () => {
        filesLoaded = true;
        handleSyncError();
      }
    );

    return () => {
      unsubProfile();
      unsubFolders();
      unsubFiles();
    };
  }, [autostartActive, authUid]);

  // Redirect unauthorized non-admins away if URL targeted #/admin
  useEffect(() => {
    if (profile && developerPortalOpen && !isAdminUser(profile)) {
      setDeveloperPortalOpen(false);
      setDeveloperPortalUnlocked(false);
      setAdminPinGateModalOpen(false);
      setAdminRouteState(DEFAULT_ADMIN_ROUTE_STATE);
      setPreviewFile(null);
    }
  }, [profile, developerPortalOpen]);

  // Keep custom Admin Login PIN hash/salt synchronized for Super Admin & active Sub-Admins
  useEffect(() => {
    if (autostartActive || !authUid || !isAdminUser(profile)) {
      if (!autostartActive) {
        setAdminSecurityConfig(null);
      }
      if (developerPortalOpen && profile && !isAdminUser(profile)) {
        setDeveloperPortalOpen(false);
        setDeveloperPortalUnlocked(false);
        setAdminPinGateModalOpen(false);
        setPreviewFile(null);
      }
      return;
    }

    const unsubSecurity = subscribeAdminSecurityConfig(
      (nextConfig) => {
        setAdminSecurityConfig(nextConfig);
      },
      () => {
        // Ignore if admin_settings migration hasn't been run yet; defaults safely to preset PIN
      }
    );

    return () => {
      unsubSecurity();
    };
  }, [autostartActive, authUid, profile, developerPortalOpen]);

  // Subscribe to all users, folders, and files ONLY after Admin PIN unlock
  useEffect(() => {
    if (!developerPortalOpen || !developerPortalUnlocked || autostartActive || !authUid) return;
    if (!isAdminUser(profile)) {
      setDeveloperPortalOpen(false);
      setDeveloperPortalUnlocked(false);
      return;
    }

    setAdminLoading(true);
    setAdminError(null);
    let usersLoaded = false;
    let foldersLoaded = false;
    let filesLoaded = false;

    const checkDone = () => {
      if (usersLoaded && foldersLoaded && filesLoaded) {
        setAdminLoading(false);
      }
    };

    const handleAdminErr = () => {
      setAdminLoading(false);
      setAdminError(
        'Could not load platform records from Supabase. Verify you are signed in with an authorized Admin account and supabase/schema.sql RLS policies are active.'
      );
    };

    const unsubUsers = subscribeAllUsersForAdmin(
      (list) => {
        setAdminUsers(list);
        usersLoaded = true;
        checkDone();
      },
      () => {
        usersLoaded = true;
        handleAdminErr();
      }
    );

    const unsubFolders = subscribeAllFoldersForAdmin(
      (list) => {
        setAdminFolders(list);
        foldersLoaded = true;
        checkDone();
      },
      () => {
        foldersLoaded = true;
        handleAdminErr();
      }
    );

    const unsubFiles = subscribeAllFilesForAdmin(
      (list) => {
        setAdminFiles(list);
        filesLoaded = true;
        checkDone();
      },
      () => {
        filesLoaded = true;
        handleAdminErr();
      }
    );

    return () => {
      unsubUsers();
      unsubFolders();
      unsubFiles();
    };
  }, [developerPortalOpen, autostartActive, authUid, profile]);

  const handleGoogleLogin = async (
    mode: 'login' | 'signup',
    username: string,
    phone: string
  ) => {
    setAuthError(null);
    setAuthErrorDetail(null);
    setExternalOAuthUrl(null);

    if (!isSupabaseReady()) {
      const latestStatus = await ensureSupabaseConfigured();
      setSupabaseStatus(latestStatus);
      if (!latestStatus.configured) {
        const missingErr = formatSupabaseAuthError(
          'Supabase keys missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
          {
            hasUrl: latestStatus.hasUrl,
            hasKey: latestStatus.hasKey,
          }
        );
        setAuthError(missingErr.message);
        setAuthErrorDetail(missingErr);
        return;
      }
    }

    setIsSigningIn(true);
    pendingCredentialsRef.current = { mode, username, phone };
    savePendingOAuthDraftStorage({ mode, username, phone });

    try {
      const oauthRes = await startGoogleOAuthLogin();
      if (oauthRes.externalOAuthUrl) {
        setExternalOAuthUrl(oauthRes.externalOAuthUrl);
        setIsSigningIn(false);
      }
    } catch (error) {
      pendingCredentialsRef.current = null;
      clearPendingOAuthDraftStorage();
      const latestStatus = getSupabaseConfigStatus();
      const formatted = formatSupabaseAuthError(error, {
        origin: typeof window !== 'undefined' ? window.location.origin : '',
        hasUrl: latestStatus.hasUrl,
        hasKey: latestStatus.hasKey,
      });
      setAuthError(formatted.message);
      setAuthErrorDetail(formatted);
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setCachedGmailAccessToken(null);
    handledAuthUserRef.current = null;
    stopAudioPlayback();
    setLockerUnlocked(false);
    setLockerPinModalOpen(false);
    setDeveloperPortalOpen(false);
    setDeveloperPortalUnlocked(false);
    setAdminPinGateModalOpen(false);
    setAdminRouteState(DEFAULT_ADMIN_ROUTE_STATE);
    setCloudFoldersSynced(false);
    setPendingLockerMove(null);
    setUnlockTransferFiles([]);
    setTransferTargets([]);
    setSelectionMode(false);
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
    setUploadOpen(false);
    setQueuedDropFiles([]);
    setPageDragActive(false);
    pageDragDepthRef.current = 0;
    clearStoredAppRoute(profile?.uid || authUid || 'sandbox_user_1');
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    if (autostartActive) {
      setAutostartActive(false);
      setProfile(null);
      setFolders([]);
      setFiles([]);
      setActiveFolderId('');
      setActiveSection('gallery');
      setGalleryFilter('all');
      setSearchQuery('');
      setAuthReady(true);
      return;
    }
    clearPersistentSessionStorage(authUid);
    setAuthUid(null);
    setAuthMeta({ email: '', emailVerified: false, photoUrl: '' });
    setProfile(null);
    setFolders([]);
    setFiles([]);
    setActiveFolderId('');
    setActiveSection('gallery');
    setGalleryFilter('all');
    setSearchQuery('');
    try {
      const client = getSupabaseClient();
      if (client) {
        await client.auth.signOut();
      }
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  // Actions (works identically in Supabase mode or ?autostart=1 test mode)
  const currentUid = profile?.uid || '';
  const hasLockerPin = Boolean(
    (profile?.lockerPinHash && profile?.lockerPinSalt) ||
      (!autostartActive && bootState.snapshot?.uid === currentUid && bootState.snapshot?.profile.hasLockerPin)
  );

  const handleCreateFolder = async (name: string, forceUnlocked = false): Promise<string> => {
    const isLockerTarget = !forceUnlocked && activeSection === 'locker' && lockerUnlocked;
    const parentId =
      forceUnlocked || (activeSection !== 'files' && activeSection !== 'locker')
        ? ''
        : activeFolderId;

    if (autostartActive) {
      const now = Date.now();
      const newFolder: CloudFolder = {
        id: sanitizeId(`fld_${now}_${Math.random().toString(36).slice(2, 7)}`),
        ownerId: currentUid,
        name: name.trim(),
        parentId,
        isFavorite: false,
        isTrashed: false,
        trashedAt: '',
        isLocked: isLockerTarget,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setFolders((prev) => [...prev, newFolder]);
      return newFolder.id;
    }
    return createFolderInCloud(currentUid, name, parentId, isLockerTarget);
  };

  const handleUploadFiles = async (
    selected: File[],
    targetFolderId: string,
    onProgress: (fileIndex: number, percent: number) => void
  ) => {
    let lastWarning: string | null = null;
    const isLockerTarget = activeSection === 'locker' && lockerUnlocked;

    const now = new Date();
    const dateLabel = `${String(now.getDate()).padStart(2, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}`;
    const hours24 = now.getHours();
    const hours12 = hours24 % 12 || 12;
    const mins = String(now.getMinutes()).padStart(2, '0');
    const secs = String(now.getSeconds()).padStart(2, '0');
    const ampm = hours24 >= 12 ? 'PM' : 'AM';
    const timeLabel = `${hours12}:${mins}:${secs} ${ampm}`;

    const uploaderMeta = {
      username: profile?.username || '',
      email: profile?.email || authMeta.email || '',
      phone: profile?.phone || '',
      dateLabel,
      timeLabel,
    };

    const processSingleUpload = async (file: File, index: number) => {
      const uploaded = await uploadBinaryFile(
        currentUid,
        file,
        (pct) => {
          onProgress(index, pct);
        },
        uploaderMeta
      );

      if (uploaded.warning) {
        lastWarning = uploaded.warning;
      }

      if (autostartActive) {
        const now = Date.now();
        const item: CloudFile = {
          id: sanitizeId(`fil_${now}_${index}_${Math.random().toString(36).slice(2, 7)}`),
          ownerId: currentUid,
          name: file.name,
          folderId: targetFolderId,
          mimeType: uploaded.mimeType,
          category: categorizeFile(uploaded.mimeType, file.name),
          sizeBytes: uploaded.sizeBytes,
          storageKey: uploaded.storageKey,
          isFavorite: false,
          isTrashed: false,
          trashedAt: '',
          isLocked: isLockerTarget,
          createdAtMs: now,
          updatedAtMs: now,
        };
        setFiles((prev) => [item, ...prev]);
      } else {
        await saveUploadedFileMetadata(currentUid, file, targetFolderId, uploaded, isLockerTarget);
      }
      onProgress(index, 100);
    };

    const indexed = selected.map((file, index) => ({ file, index }));
    const smallFiles = indexed.filter((entry) => entry.file.size <= TELEGRAM_DIRECT_PART_BYTES);
    const largeFiles = indexed.filter((entry) => entry.file.size > TELEGRAM_DIRECT_PART_BYTES);
    const failures: Array<{ index: number; name: string; message: string }> = [];

    const runIsolatedUpload = async (file: File, index: number) => {
      try {
        await processSingleUpload(file, index);
      } catch (err) {
        failures.push({
          index,
          name: file.name,
          message: err instanceof Error ? err.message : 'Upload failed',
        });
      }
    };

    // Upload multiple small single-part files concurrently (up to 3 workers) for faster multi-file drops.
    if (smallFiles.length > 0) {
      let cursor = 0;
      const workerCount = Math.min(3, smallFiles.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (cursor < smallFiles.length) {
            const current = smallFiles[cursor];
            cursor += 1;
            await runIsolatedUpload(current.file, current.index);
          }
        })
      );
    }

    // Multi-part chunked files (> 4 MB up to 100 MB) run 3–4 parallel chunk workers internally per file.
    for (const entry of largeFiles) {
      await runIsolatedUpload(entry.file, entry.index);
    }

    setUploadNotice(lastWarning);

    if (failures.length > 0) {
      const first = failures[0];
      if (failures.length === selected.length && failures.length === 1) {
        throw new Error(first.message);
      }
      throw new Error(
        lang === 'bn'
          ? `${failures.length}টি ফাইল আপলোড হয়নি (${first.name}: ${first.message})। সম্পন্ন ফাইলগুলো সেভ হয়েছে — বাকিগুলো আবার আপলোড করুন।`
          : `${failures.length} of ${selected.length} files failed (${first.name}: ${first.message}). Completed files are saved — retry the remaining files below.`
      );
    }
  };

  const handleToggleFavorite = async (kind: 'folder' | 'file', id: string, current: boolean) => {
    const next = !current;
    if (autostartActive) {
      const now = Date.now();
      if (kind === 'folder') {
        setFolders((prev) =>
          prev.map((f) => (f.id === id ? { ...f, isFavorite: next, updatedAtMs: now } : f))
        );
      } else {
        setFiles((prev) =>
          prev.map((f) => (f.id === id ? { ...f, isFavorite: next, updatedAtMs: now } : f))
        );
      }
      if (previewFile && previewFile.id === id) {
        setPreviewFile((prev) => (prev ? { ...prev, isFavorite: next } : null));
      }
      return;
    }
    await toggleFavoriteInCloud(kind, id, next);
    if (previewFile && previewFile.id === id) {
      setPreviewFile((prev) => (prev ? { ...prev, isFavorite: next } : null));
    }
  };

  const handleRename = async (kind: 'folder' | 'file', id: string, nextName: string) => {
    if (autostartActive) {
      const now = Date.now();
      if (kind === 'folder') {
        setFolders((prev) =>
          prev.map((f) => (f.id === id ? { ...f, name: nextName, updatedAtMs: now } : f))
        );
      } else {
        setFiles((prev) =>
          prev.map((f) => (f.id === id ? { ...f, name: nextName, updatedAtMs: now } : f))
        );
      }
      return;
    }
    await renameItemInCloud(kind, id, nextName);
  };

  const handleTransferFile = async (file: CloudFile, targetFolderId: string) => {
    if (autostartActive) {
      const now = Date.now();
      setFiles((prev) =>
        prev.map((f) =>
          f.id === file.id ? { ...f, folderId: targetFolderId, updatedAtMs: now } : f
        )
      );
      if (previewFile && previewFile.id === file.id) {
        setPreviewFile((prev) => (prev ? { ...prev, folderId: targetFolderId } : null));
      }
      return;
    }
    await moveFileToFolderInCloud(file.id, targetFolderId);
    if (previewFile && previewFile.id === file.id) {
      setPreviewFile((prev) => (prev ? { ...prev, folderId: targetFolderId } : null));
    }
  };

  const handleSetTrash = async (kind: 'folder' | 'file', id: string, isTrashed: boolean) => {
    if (autostartActive) {
      const now = Date.now();
      const trashedAt = isTrashed ? new Date().toISOString() : '';
      if (kind === 'folder') {
        setFolders((prev) =>
          prev.map((f) =>
            f.id === id ? { ...f, isTrashed, trashedAt, updatedAtMs: now } : f
          )
        );
      } else {
        setFiles((prev) =>
          prev.map((f) =>
            f.id === id ? { ...f, isTrashed, trashedAt, updatedAtMs: now } : f
          )
        );
      }
      return;
    }
    await setTrashStateInCloud(kind, id, isTrashed);
  };

  const handleDeleteForever = async (kind: 'folder' | 'file', item: CloudFolder | CloudFile) => {
    if (kind === 'file') {
      const fileItem = item as CloudFile;
      if (previewFile?.id === fileItem.id) {
        setPreviewFile(null);
      }
      if (autostartActive) {
        setFiles((prev) => applyUserPurgeToFilesState(prev, new Set([fileItem.id])));
        return;
      }
      await permanentlyDeleteFileFromCloud(fileItem);
    } else {
      const folderItem = item as CloudFolder;
      const subtree = collectFolderSubtree(folderItem.id, folders, files);
      const subtreeFolderSet = new Set(subtree.folderIds);
      const subtreeFileIds = new Set(subtree.files.map((f) => f.id));
      if (previewFile && subtreeFileIds.has(previewFile.id)) {
        setPreviewFile(null);
      }
      if (activeFolderId && subtreeFolderSet.has(activeFolderId)) {
        setActiveFolderId('');
      }
      if (autostartActive) {
        setFolders((prev) => prev.filter((f) => !subtreeFolderSet.has(f.id)));
        setFiles((prev) =>
          applyUserPurgeToFilesState(prev, subtreeFileIds, {
            unlinkFolderIds: subtreeFolderSet,
          })
        );
        return;
      }
      await permanentlyDeleteFolderFromCloud(folderItem, subtree.files, subtree.folderIds);
    }
  };

  const handleEmptyTrash = async () => {
    const trashedFolders = folders.filter((f) => f.isTrashed && !f.isLocked);
    const coveredFileIds = new Set<string>();
    const coveredFolderIds = new Set<string>();

    for (const folderItem of trashedFolders) {
      if (coveredFolderIds.has(folderItem.id)) continue;
      const subtree = collectFolderSubtree(folderItem.id, folders, files);
      subtree.folderIds.forEach((id) => coveredFolderIds.add(id));
      subtree.files.forEach((f) => coveredFileIds.add(f.id));
      await handleDeleteForever('folder', folderItem);
    }

    const standaloneTrashedFiles = files.filter(
      (f) => f.isTrashed && !f.isLocked && !f.userDeleted && !coveredFileIds.has(f.id)
    );
    for (const fileItem of standaloneTrashedFiles) {
      await handleDeleteForever('file', fileItem);
    }
  };

  const applyFolderLockerState = async (folder: CloudFolder, nextLocked: boolean) => {
    const subtree = collectFolderSubtree(folder.id, folders, files);
    const subtreeFolderSet = new Set(subtree.folderIds);
    const parentFolder = folder.parentId ? folders.find((f) => f.id === folder.parentId) : null;
    const parentMatchesTarget =
      Boolean(parentFolder && !parentFolder.isTrashed && Boolean(parentFolder.isLocked) === nextLocked);
    const newRootParentId = parentMatchesTarget ? folder.parentId : '';

    if (previewFile && subtree.files.some((f) => f.id === previewFile.id) && nextLocked) {
      setPreviewFile(null);
    }
    if (activeFolderId && subtreeFolderSet.has(activeFolderId)) {
      setActiveFolderId('');
    }

    if (autostartActive) {
      const now = Date.now();
      setFolders((prev) =>
        prev.map((f) => {
          if (!subtreeFolderSet.has(f.id)) return f;
          if (f.id === folder.id) {
            return { ...f, isLocked: nextLocked, parentId: newRootParentId, updatedAtMs: now };
          }
          return { ...f, isLocked: nextLocked, updatedAtMs: now };
        })
      );
      setFiles((prev) =>
        prev.map((file) =>
          subtreeFolderSet.has(file.folderId)
            ? { ...file, isLocked: nextLocked, updatedAtMs: now }
            : file
        )
      );
      return;
    }

    await setFolderLockerStateInCloud(
      folder.id,
      subtree.folderIds,
      subtree.files.map((f) => f.id),
      nextLocked,
      newRootParentId
    );
  };

  const applyFileLockerState = async (
    file: CloudFile,
    nextLocked: boolean,
    targetFolderId?: string
  ) => {
    if (nextLocked && previewFile?.id === file.id) {
      setPreviewFile(null);
    }
    if (autostartActive) {
      const now = Date.now();
      setFiles((prev) =>
        prev.map((f) =>
          f.id === file.id
            ? {
                ...f,
                isLocked: nextLocked,
                folderId: typeof targetFolderId === 'string' ? targetFolderId : f.folderId,
                updatedAtMs: now,
              }
            : f
        )
      );
      if (previewFile && previewFile.id === file.id) {
        setPreviewFile((prev) =>
          prev
            ? {
                ...prev,
                isLocked: nextLocked,
                folderId: typeof targetFolderId === 'string' ? targetFolderId : prev.folderId,
              }
            : null
        );
      }
      return;
    }

    await setFileLockerStateInCloud(file.id, nextLocked, targetFolderId);
  };

  const clearSelection = () => {
    lastEmptyTapRef.current = null;
    setSelectionMode(false);
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
  };

  const handleRequestTransferLocker = async (
    kind: 'folder' | 'file',
    item: CloudFolder | CloudFile
  ) => {
    const action: 'lock' | 'unlock' = item.isLocked ? 'unlock' : 'lock';
    setPendingLockerMove({
      action,
      folders: kind === 'folder' ? [item as CloudFolder] : [],
      files: kind === 'file' ? [item as CloudFile] : [],
    });
    setLockerPinModalOpen(true);
  };

  const handleSelectSection = (sec: NavSection) => {
    if (sec === 'locker' && !lockerUnlocked) {
      setPendingLockerMove(null);
      setLockerPinModalOpen(true);
      return;
    }
    setActiveSection(sec);
    setActiveFolderId('');
  };

  const handleLockVault = () => {
    stopAudioPlayback();
    setLockerUnlocked(false);
    clearSelection();
    if (previewFile?.isLocked) {
      setPreviewFile(null);
    }
    if (activeSection === 'locker') {
      setActiveSection('files');
      setActiveFolderId('');
      setSearchQuery('');
      setQueuedDropFiles([]);
      setPageDragActive(false);
      pageDragDepthRef.current = 0;
    }
  };

  const executePendingLockerMove = async (move: {
    action: 'lock' | 'unlock';
    folders: CloudFolder[];
    files: CloudFile[];
  }) => {
    if (move.action === 'lock') {
      for (const folder of move.folders) {
        await applyFolderLockerState(folder, true);
      }
      for (const file of move.files) {
        await applyFileLockerState(file, true);
      }
      clearSelection();
      return;
    }

    for (const folder of move.folders) {
      await applyFolderLockerState(folder, false);
    }
    clearSelection();
    if (move.files.length > 0) {
      setUnlockTransferFiles(move.files);
    }
  };

  const handleTryDeveloperPin = async (pin: string): Promise<boolean> => {
    const actorProfile: UserProfile | null =
      profile ||
      (authMeta.email
        ? {
            uid: authUid || '',
            username: '',
            email: authMeta.email,
            phone: '',
            photoURL: authMeta.photoUrl || '',
            isBanned: false,
            isSubAdmin: false,
          }
        : null);
    const emailVerified = autostartActive ? true : authMeta.emailVerified;
    let activeConfig = adminSecurityConfig;
    if (!autostartActive && activeConfig === null && isAdminUser(actorProfile)) {
      try {
        activeConfig = await fetchAdminSecurityConfig();
        if (activeConfig) {
          setAdminSecurityConfig(activeConfig);
        }
      } catch {
        activeConfig = null;
      }
    }
    const unlocked = await verifyAdminPortalPinUnlock(pin, {
      email: actorProfile?.email,
      isSubAdmin: actorProfile?.isSubAdmin,
      isBanned: actorProfile?.isBanned,
      emailVerified,
      customPinHash: activeConfig?.unlockPinHash,
      customPinSalt: activeConfig?.unlockPinSalt,
    });
    if (!unlocked) {
      return false;
    }
    setPendingLockerMove(null);
    setLockerPinModalOpen(false);
    setAdminPinGateModalOpen(false);
    setDeveloperPortalOpen(true);
    setDeveloperPortalUnlocked(true);
    return true;
  };

  const handleToggleBanUser = async (targetUser: UserProfile, nextBanned: boolean) => {
    if (!canBanTargetUser(profile, targetUser)) {
      throw new Error('You do not have permission to ban or unban this account.');
    }
    if (autostartActive) {
      const bannedAt = nextBanned ? new Date().toISOString() : '';
      setAdminUsers((prev) =>
        prev.map((u) =>
          u.uid === targetUser.uid ? { ...u, isBanned: nextBanned, bannedAt } : u
        )
      );
      if (profile && profile.uid === targetUser.uid) {
        setProfile((prev) => (prev ? { ...prev, isBanned: nextBanned, bannedAt } : prev));
      }
      return;
    }
    await setUserBanStatusInCloud(targetUser.uid, nextBanned);
  };

  const handleBulkToggleBanUsers = async (
    targetUsers: UserProfile[],
    nextBanned: boolean
  ) => {
    const safeTargets = targetUsers.filter((u) => canBanTargetUser(profile, u));
    if (safeTargets.length === 0) return;

    if (autostartActive) {
      const targetSet = new Set(safeTargets.map((u) => u.uid));
      const bannedAt = nextBanned ? new Date().toISOString() : '';
      setAdminUsers((prev) =>
        prev.map((u) =>
          targetSet.has(u.uid) ? { ...u, isBanned: nextBanned, bannedAt } : u
        )
      );
      if (profile && targetSet.has(profile.uid)) {
        setProfile((prev) => (prev ? { ...prev, isBanned: nextBanned, bannedAt } : prev));
      }
      return;
    }

    await adminBatchSetBanStatusInCloud(
      safeTargets.map((u) => u.uid),
      nextBanned
    );
  };

  const handleToggleSubAdminUser = async (targetUser: UserProfile, nextSubAdmin: boolean) => {
    if (!canManageSubAdminRole(profile, targetUser)) {
      throw new Error('Only the Super Admin can assign or revoke Sub-Admin access.');
    }
    if (autostartActive) {
      const subAdminGrantedAt = nextSubAdmin ? new Date().toISOString() : '';
      setAdminUsers((prev) =>
        prev.map((u) =>
          u.uid === targetUser.uid
            ? { ...u, isSubAdmin: nextSubAdmin, subAdminGrantedAt }
            : u
        )
      );
      if (profile && profile.uid === targetUser.uid) {
        setProfile((prev) =>
          prev ? { ...prev, isSubAdmin: nextSubAdmin, subAdminGrantedAt } : prev
        );
      }
      return;
    }
    await setUserSubAdminStatusInCloud(targetUser.uid, nextSubAdmin);
  };

  const handleUpdateAdminUnlockPin = async (currentPin: string, newPin: string) => {
    if (!isSuperAdminEmail(profile?.email)) {
      throw new Error('Only the Super Admin can update the Admin Login PIN.');
    }
    const emailVerified = autostartActive ? true : authMeta.emailVerified;
    let activeConfig = adminSecurityConfig;
    if (!autostartActive && activeConfig === null) {
      try {
        activeConfig = await fetchAdminSecurityConfig();
        if (activeConfig) {
          setAdminSecurityConfig(activeConfig);
        }
      } catch {
        activeConfig = null;
      }
    }
    const currentOk = await verifyAdminPortalPinUnlock(currentPin, {
      email: profile?.email,
      isSubAdmin: profile?.isSubAdmin,
      isBanned: profile?.isBanned,
      emailVerified,
      customPinHash: activeConfig?.unlockPinHash,
      customPinSalt: activeConfig?.unlockPinSalt,
    });
    if (!currentOk) {
      throw new Error(t.currentAdminPinWrongError);
    }
    const pinError = validateLockerPin(newPin);
    if (pinError) {
      throw new Error(pinError);
    }
    const salt = generateLockerSalt();
    const hash = await hashLockerPin(newPin, salt);
    const nextConfig: AdminSecurityConfig = {
      unlockPinHash: hash,
      unlockPinSalt: salt,
      updatedAtMs: Date.now(),
    };
    if (autostartActive) {
      setAdminSecurityConfig(nextConfig);
      return;
    }
    await saveAdminUnlockPinInCloud(hash, salt);
    setAdminSecurityConfig(nextConfig);
  };

  const handleAdminDeleteFiles = async (targetFiles: CloudFile[]) => {
    if (targetFiles.length === 0) return;
    if (autostartActive) {
      const idSet = new Set(targetFiles.map((f) => f.id));
      setAdminFiles((prev) => prev.filter((f) => !idSet.has(f.id)));
      setFiles((prev) => prev.filter((f) => !idSet.has(f.id)));
      if (previewFile && idSet.has(previewFile.id)) {
        setPreviewFile(null);
      }
      return;
    }

    await adminDeleteFilesInCloud(targetFiles);
    const idSet = new Set(targetFiles.map((f) => f.id));
    if (previewFile && idSet.has(previewFile.id)) {
      setPreviewFile(null);
    }
  };

  const handleAdminRestoreFiles = async (targetFiles: CloudFile[]) => {
    if (targetFiles.length === 0) return;
    if (autostartActive) {
      const now = Date.now();
      const idSet = new Set(targetFiles.map((f) => f.id));
      const allActiveFolders = [...folders, ...adminFolders].filter((f) => !f.isTrashed);
      const activeFolderById = new Map(allActiveFolders.map((f) => [f.id, f]));
      const fallbackFolderIdByOwner = new Map<string, string>();
      const createdUserFolders: CloudFolder[] = [];
      const createdAdminFolders: CloudFolder[] = [];

      for (const fld of allActiveFolders) {
        if (!fld.isLocked && !fld.parentId && fld.name.trim().toLowerCase() === 'restored files') {
          fallbackFolderIdByOwner.set(fld.ownerId, fld.id);
        }
      }

      for (const file of targetFiles) {
        const existingFolder = file.folderId ? activeFolderById.get(file.folderId) : undefined;
        const keepOriginal = Boolean(
          existingFolder &&
            existingFolder.ownerId === file.ownerId &&
            Boolean(existingFolder.isLocked) === Boolean(file.isLocked)
        );
        if (
          !keepOriginal &&
          !file.isLocked &&
          file.category !== 'image' &&
          file.category !== 'video' &&
          file.ownerId &&
          !fallbackFolderIdByOwner.has(file.ownerId)
        ) {
          const newFolder: CloudFolder = {
            id: sanitizeId(`fld_restored_${now}_${Math.random().toString(36).slice(2, 6)}`),
            ownerId: file.ownerId,
            name: 'Restored Files',
            parentId: '',
            isFavorite: false,
            isTrashed: false,
            trashedAt: '',
            isLocked: false,
            createdAtMs: now,
            updatedAtMs: now,
          };
          fallbackFolderIdByOwner.set(file.ownerId, newFolder.id);
          if (file.ownerId === currentUid) {
            createdUserFolders.push(newFolder);
          } else {
            createdAdminFolders.push(newFolder);
          }
        }
      }

      const nextFolders = [...allActiveFolders, ...createdUserFolders, ...createdAdminFolders];
      if (createdUserFolders.length > 0) {
        setFolders((prev) => [...createdUserFolders, ...prev]);
      }
      if (createdAdminFolders.length > 0) {
        setAdminFolders((prev) => [...createdAdminFolders, ...prev]);
      }
      setFiles((prev) =>
        applyAdminRestoreToFilesState(prev, idSet, nextFolders, now, fallbackFolderIdByOwner)
      );
      setAdminFiles((prev) =>
        applyAdminRestoreToFilesState(prev, idSet, nextFolders, now, fallbackFolderIdByOwner)
      );
      return;
    }

    await adminRestoreFilesInCloud(targetFiles, adminFolders);
  };

  const handleLockerPinSubmit = async (pin: string): Promise<boolean> => {
    if (await handleTryDeveloperPin(pin)) {
      return true;
    }

    if (!hasLockerPin) {
      const salt = generateLockerSalt();
      const hash = await hashLockerPin(pin, salt);
      if (autostartActive) {
        setProfile((prev) => (prev ? { ...prev, lockerPinHash: hash, lockerPinSalt: salt } : prev));
      } else {
        await saveLockerPinInCloud(currentUid, hash, salt);
        setProfile((prev) => (prev ? { ...prev, lockerPinHash: hash, lockerPinSalt: salt } : prev));
      }
      setLockerUnlocked(true);
      if (pendingLockerMove) {
        await executePendingLockerMove(pendingLockerMove);
        setPendingLockerMove(null);
      } else {
        setActiveSection('locker');
        setActiveFolderId((prev) => {
          if (activeSection !== 'locker' || !prev) return '';
          const match = folders.find((f) => f.id === prev && f.isLocked && !f.isTrashed);
          return match ? prev : '';
        });
      }
      setLockerPinModalOpen(false);
      return true;
    }

    if (!profile?.lockerPinHash || !profile?.lockerPinSalt) {
      throw new Error(t.unableToVerifyPin);
    }
    const ok = await verifyLockerPin(
      pin,
      profile.lockerPinSalt,
      profile.lockerPinHash
    );
    if (!ok) {
      return false;
    }
    if (pendingLockerMove) {
      await executePendingLockerMove(pendingLockerMove);
      setPendingLockerMove(null);
      setLockerPinModalOpen(false);
      return true;
    }
    setLockerUnlocked(true);
    setActiveSection('locker');
    setActiveFolderId((prev) => {
      if (activeSection !== 'locker' || !prev) return '';
      const match = folders.find((f) => f.id === prev && f.isLocked && !f.isTrashed);
      return match ? prev : '';
    });
    setLockerPinModalOpen(false);
    return true;
  };

  const activeFolder = useMemo(
    () => folders.find((f) => f.id === activeFolderId) || null,
    [folders, activeFolderId]
  );

  // If the currently opened folder becomes inaccessible in the current section, exit cleanly to root
  // (after cloud folder sync finishes, and never drop a deep-linked Locker folder before PIN unlock).
  useEffect(() => {
    if (!cloudFoldersSynced || dataLoading || !activeFolderId) return;
    if (activeSection === 'locker' && !lockerUnlocked) return;
    if (
      !activeFolder ||
      activeFolder.isTrashed ||
      (activeSection === 'files' && activeFolder.isLocked) ||
      (activeSection === 'locker' && !activeFolder.isLocked)
    ) {
      setActiveFolderId('');
    }
  }, [cloudFoldersSynced, dataLoading, activeFolderId, activeFolder, activeSection, lockerUnlocked]);

  // Synchronize User / Locker / Admin / Inspect state <-> URL hash + per-user route storage
  const currentAppRoute = useMemo<ParsedAppRoute>(() => {
    if (developerPortalOpen && isAdminUser(profile)) {
      if (adminRouteState.inspectingUserId) {
        return {
          kind: 'admin_inspect',
          targetUid: adminRouteState.inspectingUserId,
          section: adminRouteState.inspectSection,
          folderId: adminRouteState.inspectFolderId,
          returnTab: adminRouteState.returnTab,
        };
      }
      return {
        kind: 'admin',
        tab: adminRouteState.tab,
        drawerUserId: adminRouteState.drawerUserId,
      };
    }
    return {
      kind: 'user',
      section: activeSection,
      folderId:
        activeSection === 'files' || activeSection === 'locker' ? activeFolderId : '',
    };
  }, [
    developerPortalOpen,
    profile,
    adminRouteState,
    activeSection,
    activeFolderId,
  ]);

  const currentRouteRef = useRef<ParsedAppRoute>(currentAppRoute);
  currentRouteRef.current = currentAppRoute;
  const applyingHashChangeRef = useRef(false);
  const initialRouteSyncedRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !authReady || !profile) return;
    if (profile.isBanned && !isDeveloperAdminEmail(profile.email)) return;
    if (hasPendingOAuthCallbackInUrl(window.location.search, window.location.hash)) return;

    const targetHash = serializeAppHashRoute(currentAppRoute);
    saveStoredAppRoute(profile.uid, currentAppRoute);

    if (applyingHashChangeRef.current) {
      applyingHashChangeRef.current = false;
      initialRouteSyncedRef.current = true;
      return;
    }

    if (window.location.hash !== targetHash) {
      if (!initialRouteSyncedRef.current) {
        window.history.replaceState(null, '', targetHash);
      } else {
        window.history.pushState(null, '', targetHash);
      }
    }
    initialRouteSyncedRef.current = true;
  }, [authReady, profile, currentAppRoute]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleHashOrPop = () => {
      if (!authReady || !profile) return;
      if (isOAuthCallbackHash(window.location.hash)) return;
      const parsed = parseAppHashRoute(window.location.hash);
      if (!parsed) return;
      const nextSerialized = serializeAppHashRoute(parsed);
      const currSerialized = serializeAppHashRoute(currentRouteRef.current);
      if (nextSerialized === currSerialized) return;

      currentRouteRef.current = parsed;
      applyingHashChangeRef.current = true;
      if (parsed.kind === 'user') {
        setDeveloperPortalOpen(false);
        setAdminPinGateModalOpen(false);
        setActiveSection(parsed.section);
        setActiveFolderId(parsed.folderId);
        if (parsed.section === 'locker' && !lockerUnlocked) {
          setLockerPinModalOpen(true);
        }
        return;
      }

      if (!isAdminUser(profile)) {
        applyingHashChangeRef.current = false;
        window.history.replaceState(null, '', '#/gallery');
        setDeveloperPortalOpen(false);
        setDeveloperPortalUnlocked(false);
        setAdminPinGateModalOpen(false);
        setActiveSection('gallery');
        setActiveFolderId('');
        return;
      }

      setDeveloperPortalOpen(true);
      if (parsed.kind === 'admin') {
        setAdminRouteState({
          ...DEFAULT_ADMIN_ROUTE_STATE,
          tab: parsed.tab,
          drawerUserId: parsed.drawerUserId,
        });
      } else {
        setAdminRouteState({
          tab: parsed.returnTab,
          drawerUserId: '',
          inspectingUserId: parsed.targetUid,
          inspectSection: parsed.section,
          inspectFolderId: parsed.folderId,
          returnTab: parsed.returnTab,
        });
      }
      if (!developerPortalUnlocked) {
        setAdminPinGateModalOpen(true);
      }
    };

    window.addEventListener('hashchange', handleHashOrPop);
    window.addEventListener('popstate', handleHashOrPop);
    return () => {
      window.removeEventListener('hashchange', handleHashOrPop);
      window.removeEventListener('popstate', handleHashOrPop);
    };
  }, [authReady, profile, lockerUnlocked, developerPortalUnlocked]);

  // Keep PreviewModal synchronized with latest file state (rename, favorite, transfer, delete, lock).
  useEffect(() => {
    if (!previewFile) return;
    if (developerPortalOpen) {
      const sourcePool = autostartActive ? [...files, ...adminFiles] : adminFiles;
      const latestAdmin = sourcePool.find((f) => f.id === previewFile.id);
      if (
        latestAdmin &&
        (latestAdmin.name !== previewFile.name ||
          latestAdmin.isTrashed !== previewFile.isTrashed ||
          Boolean(latestAdmin.userDeleted) !== Boolean(previewFile.userDeleted))
      ) {
        setPreviewFile(latestAdmin);
      }
      return;
    }
    const latest = files.find((f) => f.id === previewFile.id);
    if (!latest || latest.userDeleted || (latest.isLocked && !lockerUnlocked)) {
      setPreviewFile(null);
      return;
    }
    if (
      latest.name !== previewFile.name ||
      latest.isFavorite !== previewFile.isFavorite ||
      latest.folderId !== previewFile.folderId ||
      latest.isTrashed !== previewFile.isTrashed ||
      Boolean(latest.isLocked) !== Boolean(previewFile.isLocked)
    ) {
      setPreviewFile(latest);
    }
  }, [files, adminFiles, previewFile, lockerUnlocked, developerPortalOpen, autostartActive]);

  const recentItems = useMemo(
    () => resolveRecentItems(recentRefs, folders, files, 4),
    [recentRefs, folders, files]
  );

  // Load persisted recent opened items per signed-in user
  const activeUid = profile?.uid || '';
  useEffect(() => {
    if (!activeUid) {
      setRecentRefs([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`${RECENT_STORAGE_PREFIX}${sanitizeId(activeUid)}`);
      if (!raw) {
        setRecentRefs([]);
        return;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setRecentRefs(
          parsed.filter(
            (x): x is RecentItemRef =>
              Boolean(
                x &&
                  (x.kind === 'folder' || x.kind === 'file') &&
                  typeof x.id === 'string' &&
                  typeof x.openedAtMs === 'number'
              )
          )
        );
      } else {
        setRecentRefs([]);
      }
    } catch {
      setRecentRefs([]);
    }
  }, [activeUid]);

  const recordOpenedItem = (kind: 'folder' | 'file', id: string) => {
    setRecentRefs((prev) => {
      const next = recordRecentItem(prev, kind, id, 12);
      if (activeUid) {
        try {
          localStorage.setItem(
            `${RECENT_STORAGE_PREFIX}${sanitizeId(activeUid)}`,
            JSON.stringify(next)
          );
        } catch {
          // ignore storage quota errors
        }
      }
      return next;
    });
  };

  const handleOpenFolder = (folder: CloudFolder) => {
    if (folder.isLocked) {
      if (!lockerUnlocked) {
        setLockerPinModalOpen(true);
        return;
      }
      setActiveSection('locker');
      setActiveFolderId(folder.id);
      setSearchQuery('');
      return;
    }
    setActiveSection('files');
    setActiveFolderId(folder.id);
    setSearchQuery('');
    recordOpenedItem('folder', folder.id);
  };

  const handleOpenFilePreview = (file: CloudFile) => {
    if (file.isLocked && !lockerUnlocked) {
      setLockerPinModalOpen(true);
      return;
    }
    setPreviewFile(file);
    if (!file.isLocked) {
      recordOpenedItem('file', file.id);
    }
  };

  const visibleItems = useMemo(
    () =>
      filterAndSearchItems({
        section: activeSection,
        activeFolderId,
        searchQuery,
        galleryFilter,
        sortBy: sortOrder,
        lockerUnlocked,
        folders,
        files,
      }),
    [
      activeSection,
      activeFolderId,
      searchQuery,
      galleryFilter,
      sortOrder,
      lockerUnlocked,
      folders,
      files,
    ]
  );

  const previewCarouselFiles = useMemo(
    () =>
      resolvePreviewCarouselFiles(
        previewFile,
        visibleItems.files,
        files,
        lockerUnlocked
      ),
    [previewFile, visibleItems.files, files, lockerUnlocked]
  );

  // Clear multi-select whenever navigating between sections, folders, or search queries
  useEffect(() => {
    clearSelection();
  }, [activeSection, activeFolderId, searchQuery, galleryFilter]);

  // Prune selected IDs that are no longer visible in the active grid
  useEffect(() => {
    setSelectedFolderIds((prev) => {
      const next = pruneSelectedIds(prev, visibleItems.folders);
      return next.size === prev.size ? prev : next;
    });
    setSelectedFileIds((prev) => {
      const next = pruneSelectedIds(prev, visibleItems.files);
      return next.size === prev.size ? prev : next;
    });
  }, [visibleItems.folders, visibleItems.files]);

  // Escape exits selection mode when no modal is open
  useEffect(() => {
    if (!selectionMode) return;
    const anyModalOpen =
      uploadOpen ||
      helplineOpen ||
      Boolean(previewFile) ||
      newFolderOpen ||
      Boolean(renameTarget) ||
      transferTargets.length > 0 ||
      unlockTransferFiles.length > 0 ||
      lockerPinModalOpen ||
      Boolean(confirmState);
    if (anyModalOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearSelection();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [
    selectionMode,
    uploadOpen,
    helplineOpen,
    previewFile,
    newFolderOpen,
    renameTarget,
    transferTargets.length,
    unlockTransferFiles.length,
    lockerPinModalOpen,
    confirmState,
  ]);

  const canAcceptPageFileDrop =
    Boolean(profile) &&
    !(profile?.isBanned && !isDeveloperAdminEmail(profile.email)) &&
    !developerPortalOpen &&
    !(activeSection === 'locker' && !lockerUnlocked) &&
    !uploadOpen &&
    !helplineOpen &&
    !previewFile &&
    !newFolderOpen &&
    !renameTarget &&
    transferTargets.length === 0 &&
    unlockTransferFiles.length === 0 &&
    !lockerPinModalOpen &&
    !confirmState;

  useEffect(() => {
    if (!canAcceptPageFileDrop && pageDragActive) {
      pageDragDepthRef.current = 0;
      setPageDragActive(false);
    }
  }, [canAcceptPageFileDrop, pageDragActive]);

  useEffect(() => {
    const resetDragState = () => {
      pageDragDepthRef.current = 0;
      setPageDragActive(false);
    };
    window.addEventListener('blur', resetDragState);
    window.addEventListener('dragend', resetDragState);
    return () => {
      window.removeEventListener('blur', resetDragState);
      window.removeEventListener('dragend', resetDragState);
    };
  }, []);

  const openMobileSidebar = useCallback(() => setMobileSidebarOpen(true), []);
  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);

  const swipeDrawerEnabled =
    Boolean(profile) &&
    !(profile?.isBanned && !isDeveloperAdminEmail(profile.email)) &&
    !developerPortalOpen &&
    !pageDragActive &&
    !uploadOpen &&
    !helplineOpen &&
    !previewFile &&
    !newFolderOpen &&
    !renameTarget &&
    transferTargets.length === 0 &&
    unlockTransferFiles.length === 0 &&
    !lockerPinModalOpen &&
    !confirmState &&
    !setupGuideOpen;

  const { swipeState: mobileSwipeState, touchHandlers: mobileSwipeHandlers } = useSwipeDrawer({
    isOpen: mobileSidebarOpen,
    enabled: swipeDrawerEnabled,
    onOpen: openMobileSidebar,
    onClose: closeMobileSidebar,
  });

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F3FF] ecube:bg-[#F3F3F7]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-[#DDD6FE] border-t-[#5423B8] ecube:border-[#DCDCE6] ecube:border-t-[#0C0C14] animate-spin" />
          <p className="text-sm font-semibold text-[#5423B8] ecube:text-[#0C0C14]">{t.loadingApp}</p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <>
        <LoginScreen
          onGoogleLogin={handleGoogleLogin}
          authError={authError}
          authErrorDetail={authErrorDetail}
          externalOAuthUrl={externalOAuthUrl}
          supabaseConfigured={supabaseStatus.configured}
          supabaseStatus={supabaseStatus}
          schemaMissing={Boolean(
            supabaseHealth && supabaseHealth.config.configured && !supabaseHealth.allTablesReady
          )}
          onClearAuthError={() => {
            setAuthError(null);
            setAuthErrorDetail(null);
            setExternalOAuthUrl(null);
          }}
          isSigningIn={isSigningIn}
          onOpenHelpline={() => setHelplineOpen(true)}
          onOpenSetupGuide={() => setSetupGuideOpen(true)}
        />
        <SupabaseSetupModal
          open={setupGuideOpen}
          onClose={() => setSetupGuideOpen(false)}
          supabaseStatus={supabaseStatus}
          initialHealthReport={supabaseHealth}
          onHealthUpdate={applySupabaseHealthReport}
        />
        <HelplineModal
          open={helplineOpen}
          onClose={() => setHelplineOpen(false)}
        />
      </>
    );
  }

  if (profile.isBanned && !isDeveloperAdminEmail(profile.email)) {
    return (
      <>
        <BannedAccountScreen
          profile={profile}
          onOpenHelpline={() => setHelplineOpen(true)}
          onSignOut={() => void handleSignOut()}
        />
        <HelplineModal
          open={helplineOpen}
          onClose={() => setHelplineOpen(false)}
          username={profile.username}
          userEmail={profile.email}
          userPhone={profile.phone}
        />
      </>
    );
  }

  if (developerPortalOpen && isAdminUser(profile)) {
    if (!developerPortalUnlocked) {
      return (
        <div
          data-testid="admin-pin-lock-gate"
          className="min-h-screen w-full bg-gradient-to-br from-[#F5F1FF] via-[#FFFFFF] to-[#F1EBFF] ecube:bg-none ecube:bg-[#F3F3F7] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-[#DFD5FA] ecube:border-[#DCDCE6] bg-white ecube:bg-white shadow-[0_24px_60px_rgba(84,35,184,0.14)] ecube:shadow-[0_24px_60px_rgba(12,12,20,0.10)] p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-[#EDE7FD] text-[#5423B8] ecube:bg-[#EAEAF2] ecube:text-[#0C0C14] flex items-center justify-center mx-auto">
              <Lock className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                {t.adminPortalLockedTitle}
              </h1>
              <p className="text-xs text-[#6B5F93] ecube:text-[#4A4A58] leading-relaxed">
                {t.adminPortalLockedDesc}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                data-testid="admin-pin-gate-unlock-btn"
                onClick={() => setAdminPinGateModalOpen(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#5B27C9] to-[#4C1D95] hover:from-[#4E1FB6] hover:to-[#3E1582] text-white ecube:bg-none ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold shadow-[0_6px_16px_rgba(84,35,184,0.28)] ecube:shadow-none cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{t.unlockAdminPortalBtn}</span>
              </button>
              <button
                type="button"
                data-testid="admin-pin-gate-exit-btn"
                onClick={() => {
                  setAdminPinGateModalOpen(false);
                  setDeveloperPortalOpen(false);
                  setDeveloperPortalUnlocked(false);
                  setAdminRouteState(DEFAULT_ADMIN_ROUTE_STATE);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFEAFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t.adminReturnDrive}</span>
              </button>
            </div>
          </div>

          <LockerPinModal
            open={adminPinGateModalOpen}
            mode="unlock"
            title={t.adminPortalLockedTitle}
            contextMessage={t.adminPortalLockedDesc}
            onCheckDeveloperPin={handleTryDeveloperPin}
            onClose={() => setAdminPinGateModalOpen(false)}
            onSubmitPin={async (pin) => handleTryDeveloperPin(pin)}
          />
        </div>
      );
    }

    const portalUsers = autostartActive
      ? [
          profile,
          ...adminUsers.filter((u) => u.uid !== profile.uid),
        ]
      : adminUsers;
    const portalFolders = autostartActive ? [...folders, ...adminFolders] : adminFolders;
    const portalFiles = autostartActive ? [...files, ...adminFiles] : adminFiles;

    const portalPreviewFiles = previewFile
      ? resolvePreviewCarouselFiles(
          previewFile,
          portalFiles.filter(
            (f) =>
              f.ownerId === previewFile.ownerId &&
              Boolean(f.isTrashed || f.userDeleted) === Boolean(previewFile.isTrashed || previewFile.userDeleted) &&
              Boolean(f.isLocked) === Boolean(previewFile.isLocked) &&
              f.folderId === previewFile.folderId
          ),
          portalFiles,
          true,
          true
        )
      : [];

    return (
      <>
        <DeveloperPortal
          adminEmail={profile.email}
          adminPhotoUrl={profile.photoURL || authMeta.photoUrl || ''}
          currentAdminUser={profile}
          users={portalUsers}
          folders={portalFolders}
          files={portalFiles}
          loading={autostartActive ? false : adminLoading}
          errorMsg={adminError}
          onDismissError={() => setAdminError(null)}
          onToggleBanUser={handleToggleBanUser}
          onBulkToggleBanUsers={handleBulkToggleBanUsers}
          onToggleSubAdmin={handleToggleSubAdminUser}
          onUpdateAdminPin={handleUpdateAdminUnlockPin}
          onDeleteFiles={handleAdminDeleteFiles}
          onRestoreFiles={handleAdminRestoreFiles}
          onPreviewFile={(file) => setPreviewFile(file)}
          isLiveDatabase={!autostartActive}
          supabaseHealth={supabaseHealth}
          onRecheckDatabaseSchema={recheckSupabaseHealth}
          onOpenSetupGuide={() => setSetupGuideOpen(true)}
          routeState={adminRouteState}
          onRouteChange={setAdminRouteState}
          onExit={() => {
            setPreviewFile(null);
            setDeveloperPortalOpen(false);
            setDeveloperPortalUnlocked(false);
            setAdminPinGateModalOpen(false);
            setAdminRouteState(DEFAULT_ADMIN_ROUTE_STATE);
          }}
        />
        <PreviewModal
          file={previewFile}
          files={portalPreviewFiles}
          readOnly
          onClose={() => setPreviewFile(null)}
          onSelectFile={(nextFile) => setPreviewFile(nextFile)}
          onToggleFavorite={() => {}}
          onMoveToTrash={() => {}}
        />
        <SupabaseSetupModal
          open={setupGuideOpen}
          onClose={() => setSetupGuideOpen(false)}
          supabaseStatus={supabaseStatus}
          initialHealthReport={supabaseHealth}
          onHealthUpdate={applySupabaseHealthReport}
        />
      </>
    );
  }

  const totalTrashCount =
    folders.filter((f) => f.isTrashed && !f.isLocked).length +
    files.filter((f) => f.isTrashed && !f.isLocked && !f.userDeleted).length;

  const selectedFoldersList = visibleItems.folders.filter((f) => selectedFolderIds.has(f.id));
  const selectedFilesList = visibleItems.files.filter((f) => selectedFileIds.has(f.id));
  const totalVisibleCount = visibleItems.folders.length + visibleItems.files.length;
  const totalSelectedCount = selectedFoldersList.length + selectedFilesList.length;
  const allVisibleSelected = totalVisibleCount > 0 && totalSelectedCount === totalVisibleCount;
  const canSelectItems =
    !dataLoading && !(activeSection === 'locker' && !lockerUnlocked) && totalVisibleCount > 0;
  const showBulkBar = (selectionMode || totalSelectedCount > 0) && canSelectItems;

  const handleToggleSelectFolder = (folder: CloudFolder) => {
    setSelectionMode(true);
    setSelectedFolderIds((prev) => toggleIdInSet(prev, folder.id));
  };

  const handleToggleSelectFile = (file: CloudFile) => {
    setSelectionMode(true);
    setSelectedFileIds((prev) => toggleIdInSet(prev, file.id));
  };

  const handleToggleSelectAll = () => {
    setSelectionMode(true);
    if (allVisibleSelected) {
      setSelectedFolderIds(new Set());
      setSelectedFileIds(new Set());
    } else {
      setSelectedFolderIds(new Set(visibleItems.folders.map((f) => f.id)));
      setSelectedFileIds(new Set(visibleItems.files.map((f) => f.id)));
    }
  };

  const handleBulkDownload = async () => {
    if (selectedFilesList.length === 0 || bulkActionBusy) return;
    setBulkActionBusy(true);
    try {
      for (let i = 0; i < selectedFilesList.length; i += 1) {
        const file = selectedFilesList[i];
        const url = buildStorageUrl(file, true);
        if (!url) continue;
        const link = document.createElement('a');
        link.href = url;
        link.download = file.name;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        if (i < selectedFilesList.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
    } finally {
      setBulkActionBusy(false);
    }
  };

  const bulkFavEligibleFolders = selectedFoldersList.filter((f) => !f.isLocked);
  const bulkFavEligibleFiles = selectedFilesList.filter((f) => !f.isLocked);
  const bulkFavoriteShouldAdd =
    [...bulkFavEligibleFolders, ...bulkFavEligibleFiles].some((item) => !item.isFavorite);

  const handleBulkToggleFavorite = async () => {
    const eligibleCount = bulkFavEligibleFolders.length + bulkFavEligibleFiles.length;
    if (eligibleCount === 0 || bulkActionBusy) return;
    setBulkActionBusy(true);
    try {
      for (const fld of bulkFavEligibleFolders) {
        if (fld.isFavorite !== bulkFavoriteShouldAdd) {
          await handleToggleFavorite('folder', fld.id, fld.isFavorite);
        }
      }
      for (const fil of bulkFavEligibleFiles) {
        if (fil.isFavorite !== bulkFavoriteShouldAdd) {
          await handleToggleFavorite('file', fil.id, fil.isFavorite);
        }
      }
    } finally {
      setBulkActionBusy(false);
    }
  };

  const handleBulkRestore = async () => {
    if (totalSelectedCount === 0 || bulkActionBusy) return;
    setBulkActionBusy(true);
    try {
      for (const fld of selectedFoldersList) {
        await handleSetTrash('folder', fld.id, false);
      }
      for (const fil of selectedFilesList) {
        await handleSetTrash('file', fil.id, false);
      }
      clearSelection();
    } finally {
      setBulkActionBusy(false);
    }
  };

  const executeBulkMoveToTrash = async () => {
    if (totalSelectedCount === 0) return;
    setBulkActionBusy(true);
    try {
      for (const fld of selectedFoldersList) {
        await handleSetTrash('folder', fld.id, true);
      }
      for (const fil of selectedFilesList) {
        await handleSetTrash('file', fil.id, true);
      }
      clearSelection();
    } finally {
      setBulkActionBusy(false);
    }
  };

  const executeBulkDeleteForever = async () => {
    if (totalSelectedCount === 0) return;
    setBulkActionBusy(true);
    try {
      const plan = buildBulkDeletePlan(
        selectedFoldersList,
        selectedFilesList,
        folders,
        files
      );
      for (const entry of plan.foldersToDelete) {
        await handleDeleteForever('folder', entry.folder);
      }
      for (const fileItem of plan.standaloneFilesToDelete) {
        await handleDeleteForever('file', fileItem);
      }
      clearSelection();
    } finally {
      setBulkActionBusy(false);
    }
  };

  const handleBulkRequestTransferLocker = (action: 'lock' | 'unlock') => {
    if (totalSelectedCount === 0) return;
    setPendingLockerMove({
      action,
      folders: selectedFoldersList,
      files: selectedFilesList,
    });
    setLockerPinModalOpen(true);
  };

  const isEmptyWorkspaceTarget = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    if (!el) return false;
    return !el.closest(
      'article, button, a, input, textarea, select, [role="menu"], [role="dialog"], [role="tablist"], [data-testid="bulk-action-bar"]'
    );
  };

  const handleEmptySpaceDoubleClick = (e: React.MouseEvent<HTMLElement>) => {
    if (!selectionMode && totalSelectedCount === 0) return;
    if (!isEmptyWorkspaceTarget(e.target)) return;
    clearSelection();
  };

  const handleEmptySpacePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse') return;
    if (!selectionMode && totalSelectedCount === 0) return;
    if (!isEmptyWorkspaceTarget(e.target)) {
      lastEmptyTapRef.current = null;
      return;
    }
    const now = Date.now();
    const prev = lastEmptyTapRef.current;
    if (
      prev &&
      now - prev.time <= 380 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 40
    ) {
      clearSelection();
      return;
    }
    lastEmptyTapRef.current = { time: now, x: e.clientX, y: e.clientY };
  };

  const isExternalFileDrag = (e: React.DragEvent<HTMLElement>): boolean =>
    Boolean(e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files'));

  const handlePageDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!canAcceptPageFileDrop || !isExternalFileDrag(e)) return;
    e.preventDefault();
    pageDragDepthRef.current += 1;
    setPageDragActive(true);
  };

  const handlePageDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!canAcceptPageFileDrop || !isExternalFileDrag(e)) return;
    e.preventDefault();
    if (!pageDragActive) {
      setPageDragActive(true);
    }
  };

  const handlePageDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!canAcceptPageFileDrop) return;
    e.preventDefault();
    pageDragDepthRef.current = Math.max(0, pageDragDepthRef.current - 1);
    if (pageDragDepthRef.current === 0) {
      setPageDragActive(false);
    }
  };

  const handlePageDrop = (e: React.DragEvent<HTMLElement>) => {
    pageDragDepthRef.current = 0;
    setPageDragActive(false);
    if (!canAcceptPageFileDrop || !isExternalFileDrag(e)) return;
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length === 0) return;
    setQueuedDropFiles(dropped);
    setUploadOpen(true);
  };

  return (
    <div
      {...mobileSwipeHandlers}
      onDragEnter={handlePageDragEnter}
      onDragOver={handlePageDragOver}
      onDragLeave={handlePageDragLeave}
      onDrop={handlePageDrop}
      className="min-h-screen w-full bg-white ecube:bg-[#F3F3F7] text-[#1E1B4B] ecube:text-[#0C0C14] flex relative"
    >
      {pageDragActive && (
        <div
          data-testid="page-drop-overlay"
          className="fixed inset-0 z-40 pointer-events-none bg-[#5423B8]/12 ecube:bg-[#0C0C14]/30 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full rounded-3xl border-2 border-dashed border-[#5423B8] ecube:border-[#0C0C14] bg-white/95 ecube:bg-white px-6 py-8 text-center shadow-[0_24px_64px_rgba(84,35,184,0.22)] ecube:shadow-[0_24px_64px_rgba(12,12,20,0.16)]">
            <div className="w-14 h-14 rounded-2xl bg-[#EDE7FD] text-[#5423B8] ecube:bg-[#EAEAF2] ecube:text-[#0C0C14] flex items-center justify-center mx-auto mb-3">
              <CloudUpload className="w-7 h-7" />
            </div>
            <h2 className="text-base font-bold text-[#1E1B4B] ecube:text-[#0C0C14] mb-1">
              {t.pageDropTitle}
            </h2>
            <p className="text-xs text-slate-600 ecube:text-[#4A4A58] leading-relaxed">
              {activeSection === 'locker' && lockerUnlocked
                ? t.pageDropSubtitleLocker
                : t.pageDropSubtitleCloud}
            </p>
          </div>
        </div>
      )}
      {/* Left Navigation Sidebar */}
      <Sidebar
        activeSection={activeSection}
        activeFolderId={activeFolderId}
        activePreviewFileId={previewFile?.id ?? null}
        lockerUnlocked={lockerUnlocked}
        recentItems={recentItems}
        onSelectSection={handleSelectSection}
        onOpenRecentFolder={handleOpenFolder}
        onOpenRecentFile={handleOpenFilePreview}
        onOpenUpload={() => setUploadOpen(true)}
        onOpenHelpline={() => setHelplineOpen(true)}
        onSignOut={handleSignOut}
        profile={profile}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={closeMobileSidebar}
        swipeState={mobileSwipeState}
      />

      {/* Right Main Viewport */}
      <div className="flex-1 min-w-0 min-h-screen flex flex-col relative bg-white ecube:bg-[#F3F3F7]">
        <TopBar
          activeSection={activeSection}
          activeFolder={activeFolder}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          sortOrder={sortOrder}
          onSortChange={setSortOrder}
          onOpenUpload={() => setUploadOpen(true)}
          onOpenHelpline={() => setHelplineOpen(true)}
          onOpenNewFolder={() => setNewFolderOpen(true)}
          onSelectRootFiles={() => setActiveFolderId('')}
          onSelectSection={handleSelectSection}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        />

        {/* Contextual Toolbar Row */}
        <div
          onDoubleClick={handleEmptySpaceDoubleClick}
          onPointerUp={handleEmptySpacePointerUp}
          className="px-2.5 sm:px-4 lg:px-6 pb-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3"
        >
          <div className="flex items-center gap-2.5 flex-wrap">
            {(activeSection === 'files' || activeSection === 'locker') &&
              activeFolder &&
              !searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    const parent = activeFolder.parentId
                      ? folders.find((f) => f.id === activeFolder.parentId)
                      : null;
                    if (parent && Boolean(parent.isLocked) === Boolean(activeFolder.isLocked)) {
                      setActiveFolderId(parent.id);
                    } else {
                      setActiveFolderId('');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F5F1FF] hover:bg-[#EAE1FF] text-[#5423B8] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:border ecube:border-[#DCDCE6] ecube:text-[#0C0C14] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t.back}</span>
                </button>
              )}

            {(activeSection === 'files' || (activeSection === 'locker' && lockerUnlocked)) &&
              !searchQuery && (
                <button
                  type="button"
                  onClick={() => setNewFolderOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F5F1FF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>{t.newFolder}</span>
                </button>
              )}

            {activeSection === 'locker' && lockerUnlocked && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 ecube:bg-emerald-50 ecube:border-emerald-600/30 ecube:text-[#0C0C14] text-[11px] font-semibold">
                <Lock className="w-3 h-3 ecube:text-emerald-700" />
                <span>{t.privateVaultUnlocked}</span>
              </span>
            )}

            {activeSection === 'gallery' && (
              <div
                className="inline-flex items-center gap-1 p-1 rounded-full bg-[#F5F1FF] border border-[#E5DCFA] ecube:bg-[#EAEAF2] ecube:border-[#DCDCE6] max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                role="tablist"
                aria-label="Gallery media filter"
              >
                {(
                  [
                    { id: 'all', label: t.allMedia },
                    { id: 'image', label: t.photos },
                    { id: 'video', label: t.videos },
                    { id: 'audio', label: t.audioTabLabel },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    data-testid={`gallery-filter-${tab.id}`}
                    aria-selected={galleryFilter === tab.id}
                    onClick={() => setGalleryFilter(tab.id)}
                    className={`px-3 sm:px-3.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      galleryFilter === tab.id
                        ? 'bg-[#5423B8] text-white ecube:bg-white ecube:text-[#0C0C14] ecube:ring-1 ecube:ring-[#0C0C14]/15 shadow-sm'
                        : 'text-[#4338CA] hover:bg-white/70 ecube:text-[#4A4A58] ecube:hover:bg-white/70 ecube:hover:text-[#0C0C14]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {activeSection === 'audio' && (
              <p className="inline-flex items-center gap-1.5 text-xs text-[#5423B8] ecube:text-[#0C0C14] font-semibold">
                <Music className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.audioSectionHint}</span>
              </p>
            )}

            {activeSection === 'trash' && (
              <p className="text-xs text-slate-500 ecube:text-[#4A4A58] font-medium">
                {t.trashInfoBar}
              </p>
            )}

            {searchQuery.trim() && (
              <p className="text-xs text-[#5423B8] ecube:text-[#0C0C14] font-semibold">
                {formatSearchResultsLabel(lang, searchQuery.trim())}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {canSelectItems && (
              <button
                type="button"
                data-testid="toggle-select-mode-button"
                onClick={() => {
                  if (selectionMode) {
                    clearSelection();
                  } else {
                    setSelectionMode(true);
                  }
                }}
                aria-pressed={selectionMode}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectionMode
                    ? 'bg-[#5423B8] border-[#5423B8] text-white ecube:bg-[#EAEAF2] ecube:border-[#0C0C14] ecube:text-[#0C0C14] shadow-xs'
                    : 'bg-white hover:bg-[#F5F1FF] border-[#DFD5FA] text-[#5423B8] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:border-[#DCDCE6] ecube:text-[#0C0C14]'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                <span>{selectionMode ? t.cancelSelection : t.selectItems}</span>
              </button>
            )}
            {activeSection === 'locker' && lockerUnlocked && (
              <button
                type="button"
                data-testid="lock-vault-button"
                onClick={handleLockVault}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#F5F1FF] hover:bg-[#EAE1FF] border border-[#DFD5FA] text-[#5423B8] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:border-[#DCDCE6] ecube:text-[#0C0C14] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{t.lockVault}</span>
              </button>
            )}
            {activeSection === 'trash' && totalTrashCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setConfirmState({
                    title: t.emptyTrashConfirmTitle,
                    message: t.emptyTrashConfirmMsg,
                    confirmLabel: t.emptyTrash,
                    onConfirm: handleEmptyTrash,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border-red-600/30 ecube:text-[#0C0C14] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 ecube:text-red-600" />
                <span>{t.emptyTrash}</span>
              </button>
            )}
            <div className="hidden lg:block">
              <FilterDropdown value={sortOrder} onChange={setSortOrder} />
            </div>
          </div>
        </div>

        {/* Multi-Select Bulk Action Bar */}
        {showBulkBar && (
          <div
            data-testid="bulk-action-bar"
            className="mx-2.5 sm:mx-4 lg:mx-6 mb-3 rounded-2xl border border-[#DFD5FA] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-white px-3 sm:px-4 py-2.5 shadow-[0_8px_24px_rgba(84,35,184,0.08)] ecube:shadow-[0_8px_24px_rgba(12,12,20,0.08)] flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
              <span
                data-testid="bulk-selected-count"
                className="text-xs sm:text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14] tabular-nums"
              >
                {formatSelectedCount(lang, totalSelectedCount)}
              </span>
              <button
                type="button"
                data-testid="bulk-select-all-btn"
                onClick={handleToggleSelectAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F2ECFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                <span>{allVisibleSelected ? t.deselectAll : t.selectAll}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              {activeSection === 'trash' ? (
                <>
                  <button
                    type="button"
                    disabled={totalSelectedCount === 0 || bulkActionBusy}
                    onClick={() => void handleBulkRestore()}
                    data-testid="bulk-recover-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:border-emerald-600/35 ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0 ecube:text-emerald-700" />
                    <span>{t.recover}</span>
                  </button>
                  <button
                    type="button"
                    disabled={totalSelectedCount === 0 || bulkActionBusy}
                    onClick={() =>
                      setConfirmState({
                        title: formatBulkDeleteTitle(lang, totalSelectedCount, true),
                        message: t.bulkPermDeleteConfirmMsg,
                        confirmLabel: t.deleteForever,
                        onConfirm: executeBulkDeleteForever,
                      })
                    }
                    data-testid="bulk-permanent-delete-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border-red-600/35 ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0 ecube:text-red-600" />
                    <span>{t.permanentDelete}</span>
                  </button>
                </>
              ) : activeSection === 'locker' ? (
                <>
                  {selectedFilesList.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkActionBusy}
                      onClick={() => void handleBulkDownload()}
                      data-testid="bulk-download-btn"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.download}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={totalSelectedCount === 0 || bulkActionBusy}
                    onClick={() => handleBulkRequestTransferLocker('unlock')}
                    data-testid="bulk-unlock-locker-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F2ECFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    <Unlock className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.moveOutOfLocker}</span>
                  </button>
                  <button
                    type="button"
                    disabled={totalSelectedCount === 0 || bulkActionBusy}
                    onClick={() =>
                      setConfirmState({
                        title: formatBulkDeleteTitle(lang, totalSelectedCount, true),
                        message: t.bulkPermDeleteConfirmMsg,
                        confirmLabel: t.deleteForever,
                        onConfirm: executeBulkDeleteForever,
                      })
                    }
                    data-testid="bulk-permanent-delete-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border-red-600/35 ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0 ecube:text-red-600" />
                    <span>{t.permanentDelete}</span>
                  </button>
                </>
              ) : (
                <>
                  {selectedFilesList.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkActionBusy}
                      onClick={() => void handleBulkDownload()}
                      data-testid="bulk-download-btn"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.download}</span>
                    </button>
                  )}
                  {selectedFilesList.length > 0 && selectedFoldersList.length === 0 && (
                    <button
                      type="button"
                      disabled={bulkActionBusy}
                      onClick={() => setTransferTargets(selectedFilesList)}
                      data-testid="bulk-transfer-btn"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F2ECFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      <FolderInput className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.moveSelectedFolder}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={totalSelectedCount === 0 || bulkActionBusy}
                    onClick={() => void handleBulkToggleFavorite()}
                    data-testid="bulk-favorite-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-amber-50 text-[#1E1B4B] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    <Star
                      className={`w-3.5 h-3.5 shrink-0 text-amber-500 ${
                        bulkFavoriteShouldAdd ? '' : 'fill-amber-400'
                      }`}
                    />
                    <span>{bulkFavoriteShouldAdd ? t.addToFavourite : t.unfavourite}</span>
                  </button>
                  <button
                    type="button"
                    disabled={totalSelectedCount === 0 || bulkActionBusy}
                    onClick={() => handleBulkRequestTransferLocker('lock')}
                    data-testid="bulk-lock-locker-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F2ECFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.moveToLocker}</span>
                  </button>
                  <button
                    type="button"
                    disabled={totalSelectedCount === 0 || bulkActionBusy}
                    onClick={() =>
                      setConfirmState({
                        title: formatBulkDeleteTitle(lang, totalSelectedCount, false),
                        message: t.bulkTrashConfirmMsg,
                        confirmLabel: t.delete,
                        onConfirm: executeBulkMoveToTrash,
                      })
                    }
                    data-testid="bulk-trash-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border-red-600/35 ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0 ecube:text-red-600" />
                    <span>{t.delete}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={clearSelection}
                aria-label={t.cancelSelection}
                data-testid="bulk-cancel-btn"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[#E5DCFA] bg-white hover:bg-slate-50 text-slate-600 ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.cancelSelection}</span>
              </button>
            </div>
          </div>
        )}

        {/* Main Content Grid */}
        <main
          data-testid="main-workspace"
          onDoubleClick={handleEmptySpaceDoubleClick}
          onPointerUp={handleEmptySpacePointerUp}
          className="flex-1 px-2.5 sm:px-4 lg:px-6 pb-28 sm:pb-32"
          onContextMenu={(e) => {
            if (
              (activeSection !== 'files' &&
                activeSection !== 'gallery' &&
                activeSection !== 'audio' &&
                !(activeSection === 'locker' && lockerUnlocked)) ||
              searchQuery.trim() ||
              dataLoading ||
              uploadOpen ||
              helplineOpen ||
              Boolean(previewFile) ||
              newFolderOpen ||
              Boolean(renameTarget) ||
              transferTargets.length > 0 ||
              unlockTransferFiles.length > 0 ||
              lockerPinModalOpen ||
              Boolean(confirmState)
            ) {
              return;
            }
            const target = e.target as HTMLElement | null;
            if (
              target?.closest(
                'article, button, a, input, textarea, select, [role="menu"], [role="dialog"]'
              )
            ) {
              return;
            }
            e.preventDefault();
            if (activeSection === 'files' || activeSection === 'locker') {
              setNewFolderOpen(true);
            } else if (activeSection === 'gallery' || activeSection === 'audio') {
              setUploadOpen(true);
            }
          }}
        >
          {dataError && (
            <div
              role="alert"
              className="mb-3 rounded-2xl border border-red-200 bg-red-50/90 text-red-900 ecube:border-red-600/30 ecube:bg-red-50 ecube:text-[#0C0C14] px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-600 ecube:text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-1.5 min-w-0">
                  <p className="leading-relaxed [overflow-wrap:anywhere]">{dataError}</p>
                  {/row-level security|sql|rls/i.test(dataError) && (
                    <button
                      type="button"
                      onClick={() => setSetupGuideOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <span>{t.setupGuideButton}</span>
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDataError(null)}
                aria-label="Dismiss sync error"
                className="p-1 rounded-full text-red-700 hover:bg-red-100 ecube:text-[#0C0C14] ecube:hover:bg-red-100 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {uploadNotice && (
            <div
              role="status"
              className="mb-3 rounded-2xl border border-amber-200 bg-amber-50/90 text-amber-900 ecube:border-amber-600/30 ecube:bg-amber-50 ecube:text-[#0C0C14] px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-amber-600 ecube:text-amber-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed [overflow-wrap:anywhere]">
                  {localizeUploadNotice(lang, uploadNotice)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadNotice(null)}
                aria-label="Dismiss upload notice"
                className="p-1 rounded-full text-amber-700 hover:bg-amber-100 ecube:text-[#0C0C14] ecube:hover:bg-amber-100 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {activeSection === 'locker' && !lockerUnlocked ? (
            <div className="mt-10 max-w-md mx-auto rounded-3xl border border-[#EFEAFF] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-white p-8 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[#EDE7FD] text-[#5423B8] ecube:bg-[#EAEAF2] ecube:text-[#0C0C14] flex items-center justify-center mx-auto mb-4">
                <Lock className="w-7 h-7" />
              </div>
              <h2 className="text-base font-bold text-[#1E1B4B] ecube:text-[#0C0C14] mb-1.5">
                {t.lockedTitle}
              </h2>
              <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mb-5 leading-relaxed">
                {t.lockedDesc}
              </p>
              <button
                type="button"
                onClick={() => setLockerPinModalOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold shadow-sm ecube:shadow-none cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{hasLockerPin ? t.unlockLockerBtn : t.createLockerPinBtn}</span>
              </button>
            </div>
          ) : dataLoading ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3 lg:gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-36 sm:h-48 lg:h-52 rounded-2xl bg-[#F7F4FF] border border-[#EDE7FD] ecube:bg-[#EAEAF2] ecube:border-[#DCDCE6] animate-pulse"
                />
              ))}
            </div>
          ) : visibleItems.folders.length === 0 && visibleItems.files.length === 0 ? (
            <div className="mt-10 max-w-md mx-auto rounded-3xl border border-[#EFEAFF] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-white p-8 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[#EDE7FD] text-[#5423B8] ecube:bg-[#EAEAF2] ecube:text-[#0C0C14] flex items-center justify-center mx-auto mb-4">
                {activeSection === 'audio' ||
                (activeSection === 'gallery' && galleryFilter === 'audio') ? (
                  <Music className="w-7 h-7" />
                ) : activeSection === 'gallery' ? (
                  <ImageIcon className="w-7 h-7" />
                ) : activeSection === 'trash' ? (
                  <Trash2 className="w-7 h-7" />
                ) : activeSection === 'favourite' ? (
                  <Star className="w-7 h-7" />
                ) : activeSection === 'locker' ? (
                  <Lock className="w-7 h-7" />
                ) : (
                  <Upload className="w-7 h-7" />
                )}
              </div>
              <h2 className="text-base font-bold text-[#1E1B4B] ecube:text-[#0C0C14] mb-1.5">
                {searchQuery.trim()
                  ? t.emptySearchTitle
                  : activeSection === 'audio' ||
                    (activeSection === 'gallery' && galleryFilter === 'audio')
                  ? t.emptyAudioTitle
                  : activeSection === 'gallery'
                  ? t.emptyGalleryTitle
                  : activeSection === 'trash'
                  ? t.emptyTrashTitle
                  : activeSection === 'favourite'
                  ? t.emptyFavTitle
                  : activeSection === 'locker'
                  ? activeFolderId
                    ? t.emptyLockerFolderTitle
                    : t.emptyLockerRootTitle
                  : activeFolderId
                  ? t.emptyFolderTitle
                  : t.emptyRootTitle}
              </h2>
              <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mb-5 leading-relaxed">
                {searchQuery.trim()
                  ? t.emptySearchDesc
                  : activeSection === 'audio' ||
                    (activeSection === 'gallery' && galleryFilter === 'audio')
                  ? t.emptyAudioDesc
                  : activeSection === 'gallery'
                  ? t.emptyGalleryDesc
                  : activeSection === 'trash'
                  ? t.emptyTrashDesc
                  : activeSection === 'favourite'
                  ? t.emptyFavDesc
                  : activeSection === 'locker'
                  ? t.emptyLockerDesc
                  : activeFolderId
                  ? t.emptyFolderDesc
                  : t.emptyRootDesc}
              </p>
              {!searchQuery.trim() && activeSection !== 'trash' && activeSection !== 'favourite' && (
                <div className="flex items-center justify-center gap-2.5 flex-wrap">
                  {(activeSection === 'files' || activeSection === 'locker') && !activeFolderId && (
                    <button
                      type="button"
                      onClick={() => setNewFolderOpen(true)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F5F1FF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>{t.createFolderBtn}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold shadow-sm ecube:shadow-none cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t.uploadFilesBtn}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3 lg:gap-4">
              {visibleItems.folders.map((folder) => {
                const stats = computeFolderStats(folder, files, folders);
                return (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    totalItems={stats.totalItems}
                    lastUpdatedLabel={stats.lastUpdatedLabel}
                    isTrashView={activeSection === 'trash'}
                    selectable
                    selectionMode={selectionMode}
                    selected={selectedFolderIds.has(folder.id)}
                    onToggleSelect={handleToggleSelectFolder}
                    onOpen={handleOpenFolder}
                    onRename={(fld) =>
                      setRenameTarget({ kind: 'folder', id: fld.id, name: fld.name })
                    }
                    onTransferLocker={(fld) => void handleRequestTransferLocker('folder', fld)}
                    onToggleFavorite={(fld) =>
                      void handleToggleFavorite('folder', fld.id, fld.isFavorite)
                    }
                    onMoveToTrash={(fld) =>
                      setConfirmState({
                        title: formatDeleteTitle(lang, fld.name, false),
                        message: t.moveFolderTrashMsg,
                        confirmLabel: t.delete,
                        onConfirm: () => handleSetTrash('folder', fld.id, true),
                      })
                    }
                    onRestore={(fld) => void handleSetTrash('folder', fld.id, false)}
                    onDeleteForever={(fld) =>
                      setConfirmState({
                        title: formatDeleteTitle(lang, fld.name, true),
                        message: t.permDeleteFolderMsg,
                        confirmLabel: t.deleteForever,
                        onConfirm: () => handleDeleteForever('folder', fld),
                      })
                    }
                  />
                );
              })}

              {visibleItems.files.map((file, idx) => (
                <FileCard
                  key={file.id}
                  file={file}
                  priorityLoad={idx < 8}
                  isTrashView={activeSection === 'trash'}
                  selectable
                  selectionMode={selectionMode}
                  selected={selectedFileIds.has(file.id)}
                  audioPlayback={audioPlayback}
                  onToggleAudioPlay={toggleFilePlayback}
                  onToggleSelect={handleToggleSelectFile}
                  onPreview={handleOpenFilePreview}
                  onRename={(f) =>
                    setRenameTarget({ kind: 'file', id: f.id, name: f.name })
                  }
                  onTransferFolder={(f) => setTransferTargets([f])}
                  onTransferLocker={(f) => void handleRequestTransferLocker('file', f)}
                  onToggleFavorite={(f) =>
                    void handleToggleFavorite('file', f.id, f.isFavorite)
                  }
                  onMoveToTrash={(f) =>
                    setConfirmState({
                      title: formatDeleteTitle(lang, f.name, false),
                      message: t.moveFileTrashMsg,
                      confirmLabel: t.delete,
                      onConfirm: () => handleSetTrash('file', f.id, true),
                    })
                  }
                  onRestore={(f) => void handleSetTrash('file', f.id, false)}
                  onDeleteForever={(f) =>
                    setConfirmState({
                      title: formatDeleteTitle(lang, f.name, true),
                      message: t.permDeleteFileMsg,
                      confirmLabel: t.deleteForever,
                      onConfirm: () => handleDeleteForever('file', f),
                    })
                  }
                />
              ))}
            </div>
          )}
        </main>

        {/* Bottom-Right Wavy Corner with Cloud Upload Icon matching screenshot */}
        <div className="fixed bottom-0 right-0 w-36 h-24 sm:w-48 sm:h-28 lg:w-52 lg:h-32 pointer-events-none z-20">
          <CornerUploadWave />
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            aria-label={t.uploadButton}
            title={t.uploadToCloudTitle}
            className="pointer-events-auto absolute bottom-2.5 right-3 sm:bottom-3.5 sm:right-4 lg:bottom-4 lg:right-5 w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-[#3B0CA3] hover:text-[#5423B8] ecube:text-[#0C0C14] ecube:hover:text-[#0C0C14]/75 hover:scale-110 active:scale-95 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5423B8] ecube:focus-visible:ring-[#0C0C14]"
          >
            <CloudUploadMark className="w-9 h-9 sm:w-10 sm:h-10 lg:w-11 lg:h-11" />
          </button>
        </div>
      </div>

      {/* Modals */}
      <UploadModal
        open={uploadOpen}
        folders={folders}
        existingFiles={files}
        isLockerMode={activeSection === 'locker' && lockerUnlocked}
        defaultFolderId={
          activeSection === 'files' || (activeSection === 'locker' && lockerUnlocked)
            ? activeFolderId
            : ''
        }
        initialFiles={queuedDropFiles}
        onConsumeInitialFiles={() => setQueuedDropFiles([])}
        onClose={() => {
          setUploadOpen(false);
          setQueuedDropFiles([]);
        }}
        onUploadFiles={handleUploadFiles}
        onCreateFolderInline={(name) => handleCreateFolder(name, false)}
        onOpenSetupGuide={() => setSetupGuideOpen(true)}
      />

      <PreviewModal
        file={previewFile}
        files={previewCarouselFiles}
        onClose={() => setPreviewFile(null)}
        onSelectFile={handleOpenFilePreview}
        onToggleFavorite={(f) => void handleToggleFavorite('file', f.id, f.isFavorite)}
        onMoveToTrash={(f) =>
          setConfirmState({
            title: formatDeleteTitle(lang, f.name, false),
            message: t.moveFileTrashMsg,
            confirmLabel: t.delete,
            onConfirm: () => handleSetTrash('file', f.id, true),
          })
        }
      />

      <NamePromptModal
        open={newFolderOpen}
        title={
          activeSection === 'locker' && lockerUnlocked
            ? t.newLockedFolderTitle
            : t.newFolderTitle
        }
        label={t.folderNameLabel}
        initialValue=""
        submitLabel={t.createFolderSubmit}
        maxLength={SCHEMA_LIMITS.FOLDER_NAME_MAX}
        onClose={() => setNewFolderOpen(false)}
        onSubmit={async (name) => {
          await handleCreateFolder(name);
        }}
      />

      <NamePromptModal
        open={Boolean(renameTarget)}
        title={renameTarget?.kind === 'folder' ? t.renameFolderTitle : t.renameFileTitle}
        label={t.newNameLabel}
        initialValue={renameTarget?.name || ''}
        submitLabel={t.saveNameSubmit}
        maxLength={
          renameTarget?.kind === 'folder'
            ? SCHEMA_LIMITS.FOLDER_NAME_MAX
            : SCHEMA_LIMITS.FILE_NAME_MAX
        }
        onClose={() => setRenameTarget(null)}
        onSubmit={async (nextName) => {
          if (!renameTarget) return;
          await handleRename(renameTarget.kind, renameTarget.id, nextName);
        }}
      />

      <TransferFolderModal
        open={transferTargets.length > 0 || unlockTransferFiles.length > 0}
        files={unlockTransferFiles.length > 0 ? unlockTransferFiles : transferTargets}
        folders={folders}
        unlockFromLocker={unlockTransferFiles.length > 0}
        onClose={() => {
          setTransferTargets([]);
          setUnlockTransferFiles([]);
        }}
        onTransfer={async (movedFiles, targetFolderId) => {
          if (unlockTransferFiles.length > 0) {
            for (const f of movedFiles) {
              await applyFileLockerState(f, false, targetFolderId);
            }
          } else {
            for (const f of movedFiles) {
              await handleTransferFile(f, targetFolderId);
            }
            clearSelection();
          }
        }}
        onCreateFolderInline={(name) => handleCreateFolder(name, true)}
      />

      <LockerPinModal
        open={lockerPinModalOpen}
        mode={hasLockerPin ? 'unlock' : 'setup'}
        contextMessage={
          pendingLockerMove
            ? (() => {
                const count =
                  pendingLockerMove.folders.length + pendingLockerMove.files.length;
                if (count === 1) {
                  const singleName =
                    pendingLockerMove.folders[0]?.name ||
                    pendingLockerMove.files[0]?.name ||
                    '';
                  return formatLockerActionContext(
                    lang,
                    hasLockerPin,
                    pendingLockerMove.action,
                    singleName
                  );
                }
                return formatBulkLockerContext(
                  lang,
                  hasLockerPin,
                  pendingLockerMove.action,
                  count
                );
              })()
            : undefined
        }
        onCheckDeveloperPin={handleTryDeveloperPin}
        onClose={() => {
          setLockerPinModalOpen(false);
          setPendingLockerMove(null);
        }}
        onSubmitPin={handleLockerPinSubmit}
      />

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || t.delete}
        onClose={() => setConfirmState(null)}
        onOpenSetupGuide={() => setSetupGuideOpen(true)}
        onConfirm={async () => {
          if (confirmState) {
            await confirmState.onConfirm();
          }
        }}
      />

      <HelplineModal
        open={helplineOpen}
        onClose={() => setHelplineOpen(false)}
        username={profile.username}
        userEmail={profile.email}
        userPhone={profile.phone}
      />

      <SupabaseSetupModal
        open={setupGuideOpen}
        onClose={() => setSetupGuideOpen(false)}
        supabaseStatus={supabaseStatus}
        initialHealthReport={supabaseHealth}
        onHealthUpdate={applySupabaseHealthReport}
      />
    </div>
  );
}
