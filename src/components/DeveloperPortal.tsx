import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  Command,
  Copy,
  Database,
  Delete,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  File as FileIcon,
  FileText,
  Files,
  Film,
  Image as ImageIcon,
  KeyRound,
  Languages,
  Lock,
  LogOut,
  Menu,
  Moon,
  Music,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { localizeLockerPinError, useLanguage } from '../i18n/LanguageContext';
import type {
  AdminUserFilter,
  AdminUserSort,
  AdminUserSummary,
  CloudFile,
  CloudFolder,
  FileCategory,
  UserProfile,
} from '../types/cloud';
import {
  SCHEMA_LIMITS,
  USER_DELETED_MIGRATION_SQL,
  buildAdminActivityFeed,
  buildAdminUsersCsv,
  buildGalleryThumbnailUrl,
  buildStorageUrl,
  buildSupabaseDashboardLinks,
  buildTrashCleanupSummary,
  canBanTargetUser,
  canManageSubAdminRole,
  computeAdminUserSummaries,
  computePlatformStorageBreakdown,
  computeStorageGrowthSeries,
  filterAdminBulkBanTargets,
  filterAdminDirectory,
  formatFileSize,
  formatShortDate,
  isAdminTrashFile,
  isAdminUser,
  isDeveloperAdminEmail,
  isSchemaOrRlsErrorMessage,
  isUserPurgedFile,
  validateLockerPin,
  type AdminActivityKind,
} from '../utils/cloudLogic';
import type { LiveSupabaseHealthReport } from '../lib/supabase';
import { AdminVerifiedBadge, FlashCloudLogoIcon } from './BrandMark';
import { InspectUserWorkspace } from './InspectUserWorkspace';

type ConsoleTab = 'users' | 'analytics' | 'activity' | 'files';
type AuditScopeFilter = 'all' | 'drive' | 'locker' | 'trash' | 'image' | 'video' | 'document';
type ActivityFilter = 'all' | 'uploads' | 'users' | 'locker' | 'moderation';
type AdminTheme = 'dark' | 'light';

const ADMIN_THEME_STORAGE_KEY = 'flash_cloud_admin_theme_v1';

interface DeveloperPortalProps {
  adminEmail: string;
  adminPhotoUrl?: string;
  currentAdminUser?: UserProfile;
  users: UserProfile[];
  folders: CloudFolder[];
  files: CloudFile[];
  loading: boolean;
  errorMsg: string | null;
  onDismissError: () => void;
  onToggleBanUser: (targetUser: UserProfile, nextBanned: boolean) => Promise<void>;
  onBulkToggleBanUsers?: (targetUsers: UserProfile[], nextBanned: boolean) => Promise<void>;
  onToggleSubAdmin?: (targetUser: UserProfile, nextSubAdmin: boolean) => Promise<void>;
  onUpdateAdminPin?: (currentPin: string, newPin: string) => Promise<void>;
  onDeleteFiles?: (targetFiles: CloudFile[]) => Promise<void>;
  onRestoreFiles?: (targetFiles: CloudFile[]) => Promise<void>;
  onPreviewFile: (file: CloudFile) => void;
  onExit: () => void;
  isLiveDatabase?: boolean;
  supabaseHealth?: LiveSupabaseHealthReport | null;
  onRecheckDatabaseSchema?: () => Promise<LiveSupabaseHealthReport>;
  onOpenSetupGuide?: () => void;
}

function readStoredAdminTheme(): AdminTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    return window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function getInitials(name: string, email: string): string {
  const source = (name || email || 'U').trim();
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg';

const AVATAR_SIZE_CLASS: Record<AvatarSize, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-[11px]',
  md: 'w-9 h-9 text-xs',
  lg: 'w-12 h-12 text-sm',
};

function UserAvatar({
  photoURL,
  username,
  email,
  size = 'sm',
  className = '',
}: {
  photoURL?: string;
  username?: string;
  email?: string;
  size?: AvatarSize;
  className?: string;
}) {
  const cleanUrl = (photoURL || '').trim();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [cleanUrl]);

  const displayLabel = (username || email || 'User').trim();
  const sizeClass = AVATAR_SIZE_CLASS[size];

  return (
    <div
      className={`${sizeClass} rounded-full overflow-hidden shrink-0 bg-violet-100 dark:bg-[#7C3AED]/25 border border-violet-300 dark:border-[#7C3AED]/40 text-violet-800 dark:text-violet-200 font-bold flex items-center justify-center ${className}`}
    >
      {cleanUrl && !imgFailed ? (
        <img
          src={cleanUrl}
          alt={`${displayLabel} profile`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{getInitials(username || '', email || '')}</span>
      )}
    </div>
  );
}

function getFileDownloadUrl(file: CloudFile): string {
  if (file.previewUrl && file.previewUrl.startsWith('/assets/')) {
    return file.previewUrl;
  }
  return buildStorageUrl(file, true);
}

function getImageThumbSrc(file: CloudFile): string | null {
  if (file.category !== 'image') return null;
  if (file.previewUrl && (file.previewUrl.startsWith('/assets/') || file.previewUrl.startsWith('data:'))) {
    return file.previewUrl;
  }
  return buildGalleryThumbnailUrl(file);
}

function CategoryGlyph({
  file,
  className = 'w-4 h-4',
}: {
  file: CloudFile;
  className?: string;
}) {
  if (isAdminTrashFile(file)) return <Trash2 className={`${className} text-red-500 dark:text-red-400`} aria-hidden="true" />;
  if (file.isLocked) return <Lock className={`${className} text-amber-500 dark:text-amber-400`} aria-hidden="true" />;
  if (file.category === 'image') return <ImageIcon className={`${className} text-violet-600 dark:text-violet-400`} aria-hidden="true" />;
  if (file.category === 'video') return <Film className={`${className} text-indigo-600 dark:text-indigo-400`} aria-hidden="true" />;
  if (file.category === 'audio') return <Music className={`${className} text-emerald-600 dark:text-emerald-400`} aria-hidden="true" />;
  if (file.category === 'document') return <FileText className={`${className} text-sky-600 dark:text-sky-400`} aria-hidden="true" />;
  return <FileIcon className={`${className} text-slate-500 dark:text-slate-400`} aria-hidden="true" />;
}

function FileThumbnailBox({ file }: { file: CloudFile }) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = !imgFailed ? getImageThumbSrc(file) : null;

  return (
    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#161B26] border border-slate-200 dark:border-[#242D3F] flex items-center justify-center overflow-hidden shrink-0 p-0.5">
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full rounded-[5px] object-contain"
        />
      ) : (
        <CategoryGlyph file={file} className="w-4 h-4" />
      )}
    </div>
  );
}

function StorageDonutChart({
  driveBytes,
  lockerBytes,
  trashBytes,
  totalBytes,
  totalLabel,
  totalUsedCaption,
  theme,
}: {
  driveBytes: number;
  lockerBytes: number;
  trashBytes: number;
  totalBytes: number;
  totalLabel: string;
  totalUsedCaption: string;
  theme: AdminTheme;
}) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    if (totalBytes <= 0) return [];
    const items = [
      { id: 'drive', bytes: driveBytes, color: '#7C3AED' },
      { id: 'locker', bytes: lockerBytes, color: '#D97706' },
      { id: 'trash', bytes: trashBytes, color: '#DC2626' },
    ].filter((s) => s.bytes > 0);

    let offset = 0;
    return items.map((item) => {
      const length = (item.bytes / totalBytes) * circumference;
      const seg = {
        ...item,
        dashArray: `${Math.max(2, length - (items.length > 1 ? 3 : 0))} ${circumference}`,
        dashOffset: -offset,
      };
      offset += length;
      return seg;
    });
  }, [driveBytes, lockerBytes, trashBytes, totalBytes, circumference]);

  return (
    <div className="relative w-40 h-40 shrink-0 mx-auto sm:mx-0">
      <svg viewBox="0 0 144 144" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle
          cx="72"
          cy="72"
          r={radius}
          fill="none"
          stroke={theme === 'dark' ? '#19202E' : '#E2E8F0'}
          strokeWidth="12"
        />
        {segments.map((seg) => (
          <circle
            key={seg.id}
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            stroke={seg.color}
            strokeWidth="12"
            strokeLinecap="butt"
            strokeDasharray={seg.dashArray}
            strokeDashoffset={seg.dashOffset}
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {totalUsedCaption}
        </span>
        <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white leading-tight mt-0.5">
          {totalLabel}
        </span>
      </div>
    </div>
  );
}

const PIN_NUM_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];
const PIN_SIDE_SYMBOLS = ['+', '-', '*', '/', '=', ':'];
const PIN_ALPHA_ROW_1 = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
const PIN_ALPHA_ROW_2 = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'];
const PIN_ALPHA_ROW_3 = ['z', 'x', 'c', 'v', 'b', 'n', 'm'];

function ChangeAdminPinModal({
  open,
  theme,
  onClose,
  onSave,
}: {
  open: boolean;
  theme: AdminTheme;
  onClose: () => void;
  onSave: (currentPin: string, newPin: string) => Promise<void>;
}) {
  const { lang, t } = useLanguage();
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [activeField, setActiveField] = useState<'current' | 'new' | 'confirm'>('current');
  const [keypadMode, setKeypadMode] = useState<'num' | 'abc'>('num');
  const [shiftActive, setShiftActive] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const maxLen = SCHEMA_LIMITS.LOCKER_PIN_LENGTH;

  useEffect(() => {
    if (!open) {
      setCurrentPin('');
      setNewPin('');
      setConfirmNewPin('');
      setActiveField('current');
      setKeypadMode('num');
      setShiftActive(false);
      setShowPin(false);
      setErrorMsg(null);
      setBusy(false);
    }
  }, [open]);

  const handleAppendChar = useCallback(
    (rawChar: string) => {
      if (busy || !rawChar || /\s/.test(rawChar)) return;
      setErrorMsg(null);
      if (activeField === 'current') {
        setCurrentPin((prev) => {
          if (Array.from(prev).length >= maxLen) return prev;
          const next = `${prev}${rawChar}`;
          if (Array.from(next).length === maxLen) setActiveField('new');
          return next;
        });
        return;
      }
      if (activeField === 'new') {
        setNewPin((prev) => {
          if (Array.from(prev).length >= maxLen) return prev;
          const next = `${prev}${rawChar}`;
          if (Array.from(next).length === maxLen) setActiveField('confirm');
          return next;
        });
        return;
      }
      setConfirmNewPin((prev) =>
        Array.from(prev).length < maxLen ? `${prev}${rawChar}` : prev
      );
    },
    [activeField, busy, maxLen]
  );

  const handleBackspace = useCallback(() => {
    if (busy) return;
    setErrorMsg(null);
    if (activeField === 'confirm') {
      setConfirmNewPin((prev) => {
        const chars = Array.from(prev);
        if (chars.length === 0) {
          setActiveField('new');
          return prev;
        }
        return chars.slice(0, -1).join('');
      });
      return;
    }
    if (activeField === 'new') {
      setNewPin((prev) => {
        const chars = Array.from(prev);
        if (chars.length === 0) {
          setActiveField('current');
          return prev;
        }
        return chars.slice(0, -1).join('');
      });
      return;
    }
    setCurrentPin((prev) => Array.from(prev).slice(0, -1).join(''));
  }, [activeField, busy]);

  const handleClearActive = useCallback(() => {
    if (busy) return;
    setErrorMsg(null);
    if (activeField === 'current') setCurrentPin('');
    else if (activeField === 'new') setNewPin('');
    else setConfirmNewPin('');
  }, [activeField, busy]);

  const submitPinRotation = useCallback(async () => {
    if (busy) return;
    if (Array.from(currentPin).length !== maxLen) {
      setErrorMsg(t.currentAdminPinWrongError);
      setActiveField('current');
      return;
    }
    const newErr = validateLockerPin(newPin);
    if (newErr) {
      setErrorMsg(localizeLockerPinError(lang, newErr));
      setActiveField('new');
      return;
    }
    if (newPin !== confirmNewPin) {
      setErrorMsg(t.pinMismatchError);
      setActiveField('confirm');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    try {
      await onSave(currentPin, newPin);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.unableToVerifyPin);
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    confirmNewPin,
    currentPin,
    lang,
    maxLen,
    newPin,
    onClose,
    onSave,
    t.currentAdminPinWrongError,
    t.pinMismatchError,
    t.unableToVerifyPin,
  ]);

  useEffect(() => {
    if (!open || busy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
        return;
      }
      if (e.key === 'Enter') {
        const target = e.target as HTMLElement | null;
        if (target?.tagName !== 'BUTTON') {
          e.preventDefault();
          void submitPinRotation();
        }
        return;
      }
      if (e.key.length === 1 && /^[a-zA-Z0-9!+\-*/=.:_%#@]$/.test(e.key)) {
        e.preventDefault();
        handleAppendChar(e.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose, handleBackspace, handleAppendChar, submitPinRotation]);

  if (!open) return null;

  const renderField = (
    key: 'current' | 'new' | 'confirm',
    value: string,
    label: string,
    showEye = false
  ) => {
    const chars = Array.from(value);
    const isFocused = activeField === key;
    return (
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
            {label}
          </span>
          <span className="text-[11px] font-mono font-semibold text-violet-600 dark:text-violet-300 tabular-nums">
            {chars.length}/{maxLen}
          </span>
        </div>
        <div
          role="group"
          aria-label={label}
          data-testid={`admin-pin-field-${key}`}
          onClick={() => setActiveField(key)}
          className={`flex items-center gap-1.5 p-1.5 rounded-xl border transition-colors cursor-pointer ${
            isFocused
              ? 'border-[#7C3AED] bg-violet-50/70 dark:bg-[#17122B] ring-2 ring-[#7C3AED]/20'
              : 'border-slate-200 dark:border-[#232B3D] bg-slate-50 dark:bg-[#090B10]'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0 ml-1" aria-hidden="true" />
          <div className="flex-1 grid grid-cols-6 gap-1">
            {Array.from({ length: maxLen }).map((_, idx) => {
              const ch = chars[idx];
              const isCursor = isFocused && idx === chars.length;
              return (
                <div
                  key={idx}
                  className={`h-8 rounded-md border flex items-center justify-center text-xs font-bold select-none ${
                    ch
                      ? 'border-violet-400/70 bg-white dark:bg-[#141925] text-slate-900 dark:text-white'
                      : isCursor
                      ? 'border-violet-500 bg-violet-100/70 dark:bg-violet-500/15'
                      : 'border-slate-200 dark:border-[#1D2433] bg-white/60 dark:bg-[#0C0F16] text-slate-300 dark:text-slate-600'
                  }`}
                >
                  {ch ? (showPin ? ch : '•') : isCursor ? '_' : ''}
                </div>
              );
            })}
          </div>
          {showEye && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowPin((v) => !v);
              }}
              aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
              className="p-1 rounded-md text-slate-500 hover:text-violet-600 dark:hover:text-violet-300 cursor-pointer shrink-0"
            >
              {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="change-admin-pin-modal"
      className={`${theme === 'dark' ? 'dark ' : ''}fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-3 sm:p-4`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-admin-pin-title"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitPinRotation();
        }}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#0F131C] shadow-2xl overflow-hidden flex flex-col max-h-[94vh]"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1D2433] flex items-center justify-between gap-3 bg-slate-50 dark:bg-[#0C0F16]">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 text-[#7C3AED] shrink-0" aria-hidden="true" />
            <h2
              id="change-admin-pin-title"
              className="text-sm font-bold text-slate-900 dark:text-white truncate"
            >
              {t.changeAdminPinTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={t.close}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#191F2E] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {t.changeAdminPinDesc}
          </p>

          {renderField('current', currentPin, t.currentAdminPinLabel, true)}
          {renderField('new', newPin, t.newAdminPinLabel)}
          {renderField('confirm', confirmNewPin, t.confirmNewAdminPinLabel)}

          {errorMsg && (
            <p
              role="alert"
              className="rounded-lg border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-200"
            >
              {errorMsg}
            </p>
          )}

          {/* Compact 6-char Keypad */}
          <div
            data-testid="admin-pin-keypad"
            className="rounded-xl border border-slate-200 dark:border-[#232B3D] bg-slate-100/80 dark:bg-[#090B10] p-2 space-y-1.5 select-none"
          >
            <div className="flex items-center justify-between px-1 pb-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                {t.keypadBrand}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleClearActive}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-violet-600 dark:hover:text-violet-300 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.clearBtn}</span>
              </button>
            </div>

            {keypadMode === 'num' ? (
              <div className="grid grid-cols-5 gap-1.5">
                <div className="row-span-3 rounded-lg bg-[#5423B8] text-white flex flex-col justify-between py-0.5 px-0.5">
                  {PIN_SIDE_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      disabled={busy}
                      onClick={() => handleAppendChar(sym)}
                      className="flex-1 w-full rounded text-xs font-bold hover:bg-white/20 cursor-pointer"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
                {PIN_NUM_ROWS[0].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={busy}
                    onClick={() => handleAppendChar(d)}
                    className="h-9 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-sm font-bold text-slate-900 dark:text-white hover:border-violet-500 cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAppendChar('%')}
                  className="h-9 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  %
                </button>
                {PIN_NUM_ROWS[1].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={busy}
                    onClick={() => handleAppendChar(d)}
                    className="h-9 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-sm font-bold text-slate-900 dark:text-white hover:border-violet-500 cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAppendChar('@')}
                  className="h-9 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  @
                </button>
                {PIN_NUM_ROWS[2].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={busy}
                    onClick={() => handleAppendChar(d)}
                    className="h-9 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-sm font-bold text-slate-900 dark:text-white hover:border-violet-500 cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleBackspace}
                  aria-label="Backspace"
                  className="h-9 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <Delete className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setKeypadMode('abc')}
                  className="h-9 rounded-lg bg-[#5423B8] text-white text-xs font-bold cursor-pointer"
                >
                  ABC
                </button>
                {['!', '0', '_', '.'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    disabled={busy}
                    onClick={() => handleAppendChar(k)}
                    className="h-9 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-sm font-bold text-slate-900 dark:text-white cursor-pointer"
                  >
                    {k}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-1">
                <div className="grid grid-cols-10 gap-1">
                  {PIN_ALPHA_ROW_1.map((letter) => {
                    const ch = shiftActive ? letter.toUpperCase() : letter;
                    return (
                      <button
                        key={letter}
                        type="button"
                        disabled={busy}
                        onClick={() => handleAppendChar(ch)}
                        className="h-8 rounded border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                      >
                        {ch}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-9 gap-1 px-2">
                  {PIN_ALPHA_ROW_2.map((letter) => {
                    const ch = shiftActive ? letter.toUpperCase() : letter;
                    return (
                      <button
                        key={letter}
                        type="button"
                        disabled={busy}
                        onClick={() => handleAppendChar(ch)}
                        className="h-8 rounded border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                      >
                        {ch}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-10 gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShiftActive((v) => !v)}
                    className={`col-span-2 h-8 rounded text-[11px] font-bold cursor-pointer ${
                      shiftActive
                        ? 'bg-[#5423B8] text-white'
                        : 'border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    SHIFT
                  </button>
                  {PIN_ALPHA_ROW_3.map((letter) => {
                    const ch = shiftActive ? letter.toUpperCase() : letter;
                    return (
                      <button
                        key={letter}
                        type="button"
                        disabled={busy}
                        onClick={() => handleAppendChar(ch)}
                        className="h-8 rounded border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                      >
                        {ch}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleBackspace}
                    aria-label="Backspace"
                    className="h-8 rounded border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <Delete className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setKeypadMode('num')}
                    className="h-8 rounded bg-[#5423B8] text-white text-[11px] font-bold cursor-pointer"
                  >
                    123
                  </button>
                  {['!', '@', '#', '.'].map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      disabled={busy}
                      onClick={() => handleAppendChar(sym)}
                      className="h-8 rounded border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-100 dark:bg-[#151A26] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              data-testid="save-admin-pin-btn"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {busy ? t.saving : t.saveAdminPinBtn}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export function DeveloperPortal({
  adminEmail,
  adminPhotoUrl = '',
  currentAdminUser,
  users,
  folders,
  files,
  loading,
  errorMsg,
  onDismissError,
  onToggleBanUser,
  onBulkToggleBanUsers,
  onToggleSubAdmin,
  onUpdateAdminPin,
  onDeleteFiles,
  onRestoreFiles,
  onPreviewFile,
  onExit,
  isLiveDatabase = false,
  supabaseHealth = null,
  onRecheckDatabaseSchema,
  onOpenSetupGuide,
}: DeveloperPortalProps) {
  const { lang, setLang, t } = useLanguage();
  const [theme, setTheme] = useState<AdminTheme>(readStoredAdminTheme);
  const [activeTab, setActiveTab] = useState<ConsoleTab>('users');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [migrationSqlCopied, setMigrationSqlCopied] = useState(false);
  const [recheckingSchema, setRecheckingSchema] = useState(false);
  const autoCheckedSchemaRef = useRef(false);

  const isSuperAdmin = isDeveloperAdminEmail(adminEmail);
  const actorProfile = useMemo<UserProfile>(
    () =>
      currentAdminUser || {
        uid: 'current_admin',
        username: isSuperAdmin ? 'Admin' : 'Sub-Admin',
        email: adminEmail,
        phone: '',
        photoURL: adminPhotoUrl,
        isSubAdmin: !isSuperAdmin,
        isBanned: false,
      },
    [currentAdminUser, isSuperAdmin, adminEmail, adminPhotoUrl]
  );

  // Directory filters & multi-select
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AdminUserFilter>('all');
  const [sortBy, setSortBy] = useState<AdminUserSort>('storage_desc');
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(() => new Set());
  const [csvExported, setCsvExported] = useState(false);
  const [copiedUid, setCopiedUid] = useState('');

  // Quick User Drawer vs Full Workspace Inspector
  const [drawerUserId, setDrawerUserId] = useState('');
  const [inspectingUserId, setInspectingUserId] = useState('');

  // Storage Analytics window & hover readout
  const [growthWindowDays, setGrowthWindowDays] = useState<7 | 14 | 30>(14);
  const [hoveredDayKey, setHoveredDayKey] = useState<string>('');

  // Live Activity filter
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');

  // All Files Audit & Cleanup
  const [auditSearch, setAuditSearch] = useState('');
  const [auditScope, setAuditScope] = useState<AuditScopeFilter>('all');
  const [trashSubFilter, setTrashSubFilter] = useState<'all' | 'purged'>('all');
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(() => new Set());

  // Command Palette (Ctrl+K / Cmd+K)
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandCursor, setCommandCursor] = useState(0);
  const commandInputRef = useRef<HTMLInputElement>(null);

  // Confirm dialogs & PIN rotation modal
  const [banConfirmTarget, setBanConfirmTarget] = useState<{
    users: UserProfile[];
    nextBanned: boolean;
  } | null>(null);
  const [banBusy, setBanBusy] = useState(false);
  const [banActionError, setBanActionError] = useState<string | null>(null);

  const [subAdminConfirmTarget, setSubAdminConfirmTarget] = useState<{
    user: UserProfile;
    nextSubAdmin: boolean;
  } | null>(null);
  const [subAdminBusy, setSubAdminBusy] = useState(false);
  const [subAdminActionError, setSubAdminActionError] = useState<string | null>(null);

  const [changePinModalOpen, setChangePinModalOpen] = useState(false);
  const [pinUpdatedBanner, setPinUpdatedBanner] = useState(false);

  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{
    files: CloudFile[];
    isTrashPurge: boolean;
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteActionError, setDeleteActionError] = useState<string | null>(null);

  const [restoreConfirmTarget, setRestoreConfirmTarget] = useState<CloudFile[] | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreActionError, setRestoreActionError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(ADMIN_THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    if (!isLiveDatabase || !onRecheckDatabaseSchema || autoCheckedSchemaRef.current) return;
    if (
      !supabaseHealth ||
      supabaseHealth.userDeletedColumnStatus !== 'ready' ||
      supabaseHealth.subAdminColumnStatus !== 'ready' ||
      supabaseHealth.adminSettingsTableStatus !== 'ready'
    ) {
      autoCheckedSchemaRef.current = true;
      void onRecheckDatabaseSchema();
    }
  }, [isLiveDatabase, onRecheckDatabaseSchema, supabaseHealth]);

  const handleCopyMigrationSql = async () => {
    try {
      await navigator.clipboard.writeText(USER_DELETED_MIGRATION_SQL);
      setMigrationSqlCopied(true);
      window.setTimeout(() => setMigrationSqlCopied(false), 2000);
    } catch {
      // Clipboard blocked inside restricted iframe
    }
  };

  const handleRecheckSchema = async () => {
    if (!onRecheckDatabaseSchema || recheckingSchema) return;
    setRecheckingSchema(true);
    try {
      await onRecheckDatabaseSchema();
    } finally {
      setRecheckingSchema(false);
    }
  };

  const showSchemaUpgradeBanner =
    isLiveDatabase &&
    Boolean(supabaseHealth?.config.configured) &&
    (supabaseHealth?.userDeletedColumnStatus === 'missing' ||
      supabaseHealth?.subAdminColumnStatus === 'missing' ||
      supabaseHealth?.adminSettingsTableStatus === 'missing');
  const sqlEditorUrl = buildSupabaseDashboardLinks(
    supabaseHealth?.config.url || ''
  ).sqlEditorUrl;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (commandOpen) {
          setCommandOpen(false);
        } else if (subAdminConfirmTarget && !subAdminBusy) {
          setSubAdminConfirmTarget(null);
        } else if (banConfirmTarget && !banBusy) {
          setBanConfirmTarget(null);
        } else if (deleteConfirmTarget && !deleteBusy) {
          setDeleteConfirmTarget(null);
        } else if (restoreConfirmTarget && !restoreBusy) {
          setRestoreConfirmTarget(null);
        } else if (drawerUserId) {
          setDrawerUserId('');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    commandOpen,
    subAdminConfirmTarget,
    subAdminBusy,
    banConfirmTarget,
    banBusy,
    deleteConfirmTarget,
    deleteBusy,
    restoreConfirmTarget,
    restoreBusy,
    drawerUserId,
  ]);

  useEffect(() => {
    if (commandOpen) {
      setCommandQuery('');
      setCommandCursor(0);
      window.setTimeout(() => commandInputRef.current?.focus(), 20);
    }
  }, [commandOpen]);

  const userSummaries = useMemo(
    () => computeAdminUserSummaries(users, folders, files),
    [users, folders, files]
  );

  const usersById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) {
      map.set(u.uid, u);
    }
    return map;
  }, [users]);

  const storageBreakdown = useMemo(
    () => computePlatformStorageBreakdown(files),
    [files]
  );

  const growthSeries = useMemo(
    () => computeStorageGrowthSeries(files, users, growthWindowDays),
    [files, users, growthWindowDays]
  );

  const activityItems = useMemo(
    () => buildAdminActivityFeed(users, folders, files, 80),
    [users, folders, files]
  );

  const trashSummary = useMemo(() => buildTrashCleanupSummary(files), [files]);

  const maxUserBytes = useMemo(() => {
    let max = 0;
    for (const summary of userSummaries) {
      if (summary.totalBytes > max) max = summary.totalBytes;
    }
    return max;
  }, [userSummaries]);

  const platformMetrics = useMemo(() => {
    let totalBytes = 0;
    let bannedCount = 0;
    let activeCount = 0;
    let lockedCount = 0;
    for (const summary of userSummaries) {
      totalBytes += summary.totalBytes;
      lockedCount += summary.lockedFiles + summary.lockedFolders;
      if (summary.user.isBanned) {
        bannedCount += 1;
      } else {
        activeCount += 1;
      }
    }
    return {
      totalUsers: userSummaries.length,
      activeCount,
      bannedCount,
      lockedCount,
      totalFolders: folders.length,
      totalFiles: files.length,
      totalStorageLabel: formatFileSize(totalBytes),
    };
  }, [userSummaries, folders.length, files.length]);

  const filteredDirectory = useMemo(
    () =>
      filterAdminDirectory(userSummaries, {
        searchQuery,
        statusFilter,
        sortBy,
      }),
    [userSummaries, searchQuery, statusFilter, sortBy]
  );

  const drawerSummary: AdminUserSummary | null = useMemo(
    () => userSummaries.find((s) => s.user.uid === drawerUserId) || null,
    [userSummaries, drawerUserId]
  );

  const drawerRecentFiles = useMemo(() => {
    if (!drawerUserId) return [];
    return files
      .filter((f) => f.ownerId === drawerUserId)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, 8);
  }, [files, drawerUserId]);

  const drawerFileCounts = useMemo(() => {
    if (!drawerUserId) return { drive: 0, locker: 0, trash: 0 };
    let drive = 0;
    let locker = 0;
    let trash = 0;
    for (const f of files) {
      if (f.ownerId !== drawerUserId) continue;
      if (isAdminTrashFile(f)) trash += 1;
      else if (f.isLocked) locker += 1;
      else drive += 1;
    }
    return { drive, locker, trash };
  }, [files, drawerUserId]);

  const inspectingSummary: AdminUserSummary | null = useMemo(
    () => userSummaries.find((s) => s.user.uid === inspectingUserId) || null,
    [userSummaries, inspectingUserId]
  );

  const topConsumers = useMemo(
    () => [...userSummaries].sort((a, b) => b.totalBytes - a.totalBytes).slice(0, 8),
    [userSummaries]
  );

  const filteredActivity = useMemo(() => {
    return activityItems.filter((item) => {
      if (activityFilter === 'all') return true;
      if (activityFilter === 'uploads') return item.kind === 'file_uploaded';
      if (activityFilter === 'users') {
        return item.kind === 'user_joined' || item.kind === 'sub_admin_promoted';
      }
      if (activityFilter === 'locker') return item.kind === 'locker_secured';
      if (activityFilter === 'moderation') {
        return (
          item.kind === 'file_trashed' ||
          item.kind === 'file_user_purged' ||
          item.kind === 'user_banned' ||
          item.kind === 'sub_admin_promoted'
        );
      }
      return true;
    });
  }, [activityItems, activityFilter]);

  const auditedFiles = useMemo(() => {
    const needle = auditSearch.trim().toLowerCase();
    return files
      .filter((file) => {
        if (auditScope === 'drive' && (file.isLocked || isAdminTrashFile(file))) return false;
        if (auditScope === 'locker' && (!file.isLocked || isAdminTrashFile(file))) return false;
        if (auditScope === 'trash') {
          if (!isAdminTrashFile(file)) return false;
          if (trashSubFilter === 'purged' && !isUserPurgedFile(file)) return false;
        }
        if (
          (auditScope === 'image' || auditScope === 'video' || auditScope === 'document') &&
          file.category !== auditScope
        ) {
          return false;
        }
        if (!needle) return true;
        const owner = usersById.get(file.ownerId);
        return (
          file.name.toLowerCase().includes(needle) ||
          file.mimeType.toLowerCase().includes(needle) ||
          (owner?.username || '').toLowerCase().includes(needle) ||
          (owner?.email || '').toLowerCase().includes(needle) ||
          file.ownerId.toLowerCase().includes(needle)
        );
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [files, auditSearch, auditScope, trashSubFilter, usersById]);

  // Keep selections pruned to valid visible IDs
  useEffect(() => {
    const validUids = new Set(users.map((u) => u.uid));
    setSelectedUserIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validUids.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [users]);

  useEffect(() => {
    const validFileIds = new Set(files.map((f) => f.id));
    setSelectedFileIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validFileIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [files]);

  const bulkBanTargets = useMemo(
    () => filterAdminBulkBanTargets(users, selectedUserIds, true, actorProfile),
    [users, selectedUserIds, actorProfile]
  );
  const bulkUnbanTargets = useMemo(
    () => filterAdminBulkBanTargets(users, selectedUserIds, false, actorProfile),
    [users, selectedUserIds, actorProfile]
  );

  const selectedAuditedFiles = useMemo(
    () => auditedFiles.filter((f) => selectedFileIds.has(f.id)),
    [auditedFiles, selectedFileIds]
  );

  const selectedRestorableFiles = useMemo(
    () => selectedAuditedFiles.filter((f) => isAdminTrashFile(f)),
    [selectedAuditedFiles]
  );

  const handleOpenUserDrawer = (uid: string) => {
    setDrawerUserId(uid);
    setActiveTab('users');
    setMobileMenuOpen(false);
  };

  const handleInspectFullWorkspace = (uid: string) => {
    setDrawerUserId('');
    setInspectingUserId(uid);
    setActiveTab('users');
    setMobileMenuOpen(false);
  };

  const handleSwitchConsoleTab = (tab: ConsoleTab) => {
    setActiveTab(tab);
    setInspectingUserId('');
    setMobileMenuOpen(false);
  };

  const toggleUserRowSelection = (uid: string) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const toggleAllVisibleUsers = () => {
    const visibleIds = filteredDirectory.map((e) => e.user.uid);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedUserIds.has(id));
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const toggleFileRowSelection = (fileId: string) => {
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  };

  const toggleAllAuditedFiles = () => {
    const visibleIds = auditedFiles.map((f) => f.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedFileIds.has(id));
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const handleCopyText = async (key: string, text: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      }
    } catch {
      // Fallback ignored in restricted frames
    }
    setCopiedUid(key);
    window.setTimeout(() => {
      setCopiedUid((curr) => (curr === key ? '' : curr));
    }, 1800);
  };

  const handleExportCsv = (summariesToExport: AdminUserSummary[]) => {
    const csv = buildAdminUsersCsv(summariesToExport);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `flash-cloud-users-${dateStamp}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setCsvExported(true);
    window.setTimeout(() => setCsvExported(false), 2000);
  };

  const handleConfirmBan = async () => {
    if (!banConfirmTarget || banConfirmTarget.users.length === 0) return;
    setBanBusy(true);
    setBanActionError(null);
    try {
      if (banConfirmTarget.users.length === 1) {
        await onToggleBanUser(banConfirmTarget.users[0], banConfirmTarget.nextBanned);
      } else if (onBulkToggleBanUsers) {
        await onBulkToggleBanUsers(banConfirmTarget.users, banConfirmTarget.nextBanned);
      } else {
        for (const target of banConfirmTarget.users) {
          await onToggleBanUser(target, banConfirmTarget.nextBanned);
        }
      }
      setBanConfirmTarget(null);
      if (banConfirmTarget.users.length > 1) {
        setSelectedUserIds(new Set());
      }
    } catch (err) {
      setBanActionError(err instanceof Error ? err.message : 'Failed to update account status.');
    } finally {
      setBanBusy(false);
    }
  };

  const handleConfirmSubAdmin = async () => {
    if (!subAdminConfirmTarget || !onToggleSubAdmin) return;
    setSubAdminBusy(true);
    setSubAdminActionError(null);
    try {
      await onToggleSubAdmin(subAdminConfirmTarget.user, subAdminConfirmTarget.nextSubAdmin);
      setSubAdminConfirmTarget(null);
    } catch (err) {
      setSubAdminActionError(err instanceof Error ? err.message : 'Failed to update Sub-Admin role.');
    } finally {
      setSubAdminBusy(false);
    }
  };

  const handleConfirmDeleteFiles = async () => {
    if (!deleteConfirmTarget || deleteConfirmTarget.files.length === 0 || !onDeleteFiles) return;
    setDeleteBusy(true);
    setDeleteActionError(null);
    try {
      await onDeleteFiles(deleteConfirmTarget.files);
      const deletedSet = new Set(deleteConfirmTarget.files.map((f) => f.id));
      setSelectedFileIds((prev) => {
        const next = new Set(prev);
        for (const id of deletedSet) next.delete(id);
        return next;
      });
      setDeleteConfirmTarget(null);
    } catch (err) {
      setDeleteActionError(
        err instanceof Error ? err.message : 'Failed to delete files from storage.'
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleConfirmRestoreFiles = async () => {
    if (!restoreConfirmTarget || restoreConfirmTarget.length === 0 || !onRestoreFiles) return;
    setRestoreBusy(true);
    setRestoreActionError(null);
    try {
      await onRestoreFiles(restoreConfirmTarget);
      const restoredSet = new Set(restoreConfirmTarget.map((f) => f.id));
      setSelectedFileIds((prev) => {
        const next = new Set(prev);
        for (const id of restoredSet) next.delete(id);
        return next;
      });
      setRestoreConfirmTarget(null);
    } catch (err) {
      setRestoreActionError(
        err instanceof Error ? err.message : 'Failed to restore selected files.'
      );
    } finally {
      setRestoreBusy(false);
    }
  };

  // Command palette items
  interface PaletteEntry {
    id: string;
    section: string;
    title: string;
    subtitle: string;
    run: () => void;
  }

  const commandEntries = useMemo<PaletteEntry[]>(() => {
    const q = commandQuery.trim().toLowerCase();
    const list: PaletteEntry[] = [
      {
        id: 'act-theme',
        section: t.adminCmdSectionActions,
        title: t.adminCmdToggleTheme,
        subtitle: theme === 'dark' ? t.adminThemeLight : t.adminThemeDark,
        run: () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark')),
      },
      {
        id: 'act-lang',
        section: t.adminCmdSectionActions,
        title: t.adminCmdToggleLang,
        subtitle: lang === 'en' ? 'বাংলা' : 'English',
        run: () => setLang(lang === 'en' ? 'bn' : 'en'),
      },
      {
        id: 'act-export',
        section: t.adminCmdSectionActions,
        title: t.adminExportCsv,
        subtitle: `${filteredDirectory.length}`,
        run: () => handleExportCsv(filteredDirectory),
      },
    ];

    if (isSuperAdmin && onUpdateAdminPin) {
      list.push({
        id: 'act-admin-pin',
        section: t.adminCmdSectionActions,
        title: t.changeAdminPinBtn,
        subtitle: t.changeAdminPinTitle,
        run: () => setChangePinModalOpen(true),
      });
    }

    if (trashSummary.count > 0 && onDeleteFiles) {
      list.push({
        id: 'act-trash',
        section: t.adminCmdSectionActions,
        title: t.adminCmdCleanTrash,
        subtitle: `${trashSummary.count} · ${trashSummary.totalSizeLabel}`,
        run: () => {
          setDeleteActionError(null);
          setDeleteConfirmTarget({ files: trashSummary.trashedFiles, isTrashPurge: true });
        },
      });
    }

    const navEntries: Array<{ id: ConsoleTab; label: string; count: number }> = [
      { id: 'users', label: t.adminNavUsers, count: platformMetrics.totalUsers },
      { id: 'analytics', label: t.adminNavAnalytics, count: platformMetrics.totalFolders },
      { id: 'activity', label: t.adminNavActivity, count: activityItems.length },
      { id: 'files', label: t.adminNavFiles, count: platformMetrics.totalFiles },
    ];
    for (const nav of navEntries) {
      list.push({
        id: `nav-${nav.id}`,
        section: t.adminCmdSectionNav,
        title: nav.label,
        subtitle: `${nav.count}`,
        run: () => handleSwitchConsoleTab(nav.id),
      });
    }

    for (const entry of userSummaries) {
      list.push({
        id: `usr-${entry.user.uid}`,
        section: t.adminCmdSectionUsers,
        title: `@${entry.user.username || 'user'}`,
        subtitle: `${entry.user.email} · ${entry.storageLabel}`,
        run: () => handleOpenUserDrawer(entry.user.uid),
      });
    }

    for (const file of files.slice(0, 60)) {
      const owner = usersById.get(file.ownerId);
      list.push({
        id: `file-${file.id}`,
        section: t.adminCmdSectionFiles,
        title: file.name,
        subtitle: `${owner ? `@${owner.username}` : file.ownerId} · ${formatFileSize(file.sizeBytes)}`,
        run: () => onPreviewFile(file),
      });
    }

    if (!q) return list.slice(0, 14);
    return list
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.section.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [
    commandQuery,
    t,
    theme,
    lang,
    setLang,
    filteredDirectory,
    isSuperAdmin,
    onUpdateAdminPin,
    trashSummary,
    onDeleteFiles,
    platformMetrics.totalUsers,
    platformMetrics.totalFolders,
    platformMetrics.totalFiles,
    activityItems.length,
    userSummaries,
    files,
    usersById,
    onPreviewFile,
  ]);

  useEffect(() => {
    setCommandCursor((curr) => Math.min(curr, Math.max(0, commandEntries.length - 1)));
  }, [commandEntries.length]);

  const drivePct =
    storageBreakdown.totalBytes > 0
      ? Math.round((storageBreakdown.driveBytes / storageBreakdown.totalBytes) * 100)
      : 0;
  const lockerPct =
    storageBreakdown.totalBytes > 0
      ? Math.round((storageBreakdown.lockerBytes / storageBreakdown.totalBytes) * 100)
      : 0;
  const trashPct =
    storageBreakdown.totalBytes > 0 ? Math.max(0, 100 - drivePct - lockerPct) : 0;

  const categoryRows: Array<{ id: FileCategory; label: string; barClass: string }> = [
    { id: 'image', label: lang === 'bn' ? 'ছবি ও ইমেজ' : 'Photos & Images', barClass: 'bg-violet-500' },
    { id: 'video', label: lang === 'bn' ? 'ভিডিও' : 'Videos', barClass: 'bg-indigo-500' },
    { id: 'document', label: lang === 'bn' ? 'ডকুমেন্ট' : 'Documents', barClass: 'bg-sky-500' },
    { id: 'audio', label: lang === 'bn' ? 'অডিও' : 'Audio', barClass: 'bg-emerald-500' },
    { id: 'other', label: lang === 'bn' ? 'অন্যান্য ফাইল' : 'Archives & Other', barClass: 'bg-slate-400' },
  ];

  const navItems: Array<{
    id: ConsoleTab;
    label: string;
    shortLabel: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'users',
      label: t.adminNavUsers,
      shortLabel: t.adminNavUsersShort,
      count: platformMetrics.totalUsers,
      icon: Users,
    },
    {
      id: 'analytics',
      label: t.adminNavAnalytics,
      shortLabel: t.adminNavAnalyticsShort,
      count: platformMetrics.totalFolders,
      icon: BarChart3,
    },
    {
      id: 'activity',
      label: t.adminNavActivity,
      shortLabel: t.adminNavActivityShort,
      count: activityItems.length,
      icon: Activity,
    },
    {
      id: 'files',
      label: t.adminNavFiles,
      shortLabel: t.adminNavFilesShort,
      count: platformMetrics.totalFiles,
      icon: Files,
    },
  ];

  const activeNavMeta = navItems.find((item) => item.id === activeTab) || navItems[0];

  const maxDailyBytes = useMemo(
    () => Math.max(1, ...growthSeries.map((p) => p.uploadedBytes)),
    [growthSeries]
  );
  const maxCumulativeBytes = useMemo(
    () => Math.max(1, ...growthSeries.map((p) => p.cumulativeBytes)),
    [growthSeries]
  );
  const activeTrendPoint = useMemo(() => {
    if (!growthSeries.length) return null;
    return growthSeries.find((p) => p.dateKey === hoveredDayKey) || growthSeries[growthSeries.length - 1];
  }, [growthSeries, hoveredDayKey]);

  const cumulativeLinePath = useMemo(() => {
    if (growthSeries.length === 0) return '';
    const w = 640;
    const h = 160;
    const padX = 16;
    const padY = 16;
    const usableW = w - padX * 2;
    const usableH = h - padY * 2;
    return growthSeries
      .map((pt, idx) => {
        const x =
          growthSeries.length === 1
            ? padX + usableW / 2
            : padX + (idx / (growthSeries.length - 1)) * usableW;
        const y = padY + usableH - (pt.cumulativeBytes / maxCumulativeBytes) * usableH;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [growthSeries, maxCumulativeBytes]);

  const pluralizeFiles = (count: number) =>
    lang === 'bn' ? `${count}টি ফাইল` : `${count} ${count === 1 ? 'file' : 'files'}`;

  const pluralizeFolders = (count: number) =>
    lang === 'bn' ? `${count}টি ফোল্ডার` : `${count} ${count === 1 ? 'folder' : 'folders'}`;

  const activityMeta = (kind: AdminActivityKind) => {
    switch (kind) {
      case 'user_joined':
        return {
          label: t.adminEventJoined,
          icon: UserPlus,
          tone: 'text-emerald-600 dark:text-emerald-400',
        };
      case 'sub_admin_promoted':
        return {
          label: t.adminEventSubAdminPromoted,
          icon: ShieldCheck,
          tone: 'text-sky-600 dark:text-sky-400',
        };
      case 'user_banned':
        return {
          label: t.adminEventBanned,
          icon: Ban,
          tone: 'text-red-600 dark:text-red-400',
        };
      case 'file_user_purged':
        return {
          label: t.adminEventUserPurged,
          icon: ShieldAlert,
          tone: 'text-red-600 dark:text-red-400',
        };
      case 'file_trashed':
        return {
          label: t.adminEventTrashed,
          icon: Trash2,
          tone: 'text-amber-600 dark:text-amber-400',
        };
      case 'locker_secured':
        return {
          label: t.adminEventLocker,
          icon: Lock,
          tone: 'text-violet-600 dark:text-violet-400',
        };
      case 'file_uploaded':
      default:
        return {
          label: t.adminEventUploaded,
          icon: Sparkles,
          tone: 'text-sky-600 dark:text-sky-400',
        };
    }
  };

  const actionConfirmModals = (
    <>
      {/* Ban / Unban Confirmation Modal (supports single & bulk targets) */}
      {banConfirmTarget && (
        <div
          className={`${theme === 'dark' ? 'dark ' : ''}fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-ban-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#0F131C] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <ShieldAlert
                className={`w-5 h-5 ${
                  banConfirmTarget.nextBanned
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
                aria-hidden="true"
              />
              <h3 id="admin-ban-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                {banConfirmTarget.users.length === 1
                  ? `${banConfirmTarget.nextBanned ? t.adminBanBtn : t.adminUnbanBtn} @${
                      banConfirmTarget.users[0].username
                    }?`
                  : `${banConfirmTarget.nextBanned ? t.adminBulkBan : t.adminBulkUnban} (${
                      banConfirmTarget.users.length
                    })?`}
              </h3>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {banConfirmTarget.users.length === 1
                ? banConfirmTarget.users[0].email
                : banConfirmTarget.users.map((u) => `@${u.username || u.email}`).join(', ')}
            </p>

            {banActionError && (
              <p
                role="alert"
                className="rounded-lg border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-200"
              >
                {banActionError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={banBusy}
                onClick={() => setBanConfirmTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-100 dark:bg-[#151A26] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#1C2333] cursor-pointer disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-ban-action"
                disabled={banBusy}
                onClick={() => void handleConfirmBan()}
                className={`px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50 ${
                  banConfirmTarget.nextBanned
                    ? 'bg-red-600 hover:bg-red-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {banBusy
                  ? t.adminBulkUpdating
                  : banConfirmTarget.nextBanned
                  ? t.adminBanBtn
                  : t.adminUnbanBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent File Delete / Platform Trash Purge Confirmation Modal */}
      {deleteConfirmTarget && (
        <div
          className={`${theme === 'dark' ? 'dark ' : ''}fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-delete-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#0F131C] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Trash2 className="w-5 h-5 text-red-600 dark:text-red-400" aria-hidden="true" />
              <h3 id="admin-delete-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                {deleteConfirmTarget.isTrashPurge
                  ? t.adminConfirmCleanTrashTitle
                  : t.adminConfirmDeleteFilesTitle}
              </h3>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
              <p>
                {deleteConfirmTarget.isTrashPurge
                  ? t.adminConfirmCleanTrashDesc
                  : t.adminConfirmDeleteSingleDesc}
              </p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {pluralizeFiles(deleteConfirmTarget.files.length)} ·{' '}
                {formatFileSize(
                  deleteConfirmTarget.files.reduce((acc, f) => acc + (f.sizeBytes || 0), 0)
                )}
              </p>
            </div>

            {deleteActionError && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-200 space-y-2"
              >
                <p>{deleteActionError}</p>
                {isSchemaOrRlsErrorMessage(deleteActionError) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyMigrationSql()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-300 dark:border-red-500/40 bg-white dark:bg-[#151A26] text-[11px] font-semibold text-red-800 dark:text-red-200 cursor-pointer whitespace-nowrap"
                    >
                      {migrationSqlCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{migrationSqlCopied ? t.copied : t.copyMigrationSqlBtn}</span>
                    </button>
                    {onOpenSetupGuide && (
                      <button
                        type="button"
                        onClick={onOpenSetupGuide}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-700 hover:bg-violet-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Database className="w-3 h-3" />
                        <span>{t.setupGuideButton}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setDeleteConfirmTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-100 dark:bg-[#151A26] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#1C2333] cursor-pointer disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-admin-delete-files"
                disabled={deleteBusy}
                onClick={() => void handleConfirmDeleteFiles()}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {deleteBusy ? t.adminDeletingFiles : t.adminConfirmDeleteBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Files to User Confirmation Modal */}
      {restoreConfirmTarget && (
        <div
          className={`${theme === 'dark' ? 'dark ' : ''}fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-restore-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#0F131C] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <RotateCcw className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <h3 id="admin-restore-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                {t.adminRestoreToUserBtn}
              </h3>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
              <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                {restoreConfirmTarget.length === 1
                  ? restoreConfirmTarget[0].name
                  : pluralizeFiles(restoreConfirmTarget.length)}
              </p>
              <p className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-300">
                {pluralizeFiles(restoreConfirmTarget.length)} ·{' '}
                {formatFileSize(
                  restoreConfirmTarget.reduce((acc, f) => acc + (f.sizeBytes || 0), 0)
                )}
              </p>
            </div>

            {restoreActionError && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-200 space-y-2"
              >
                <p>{restoreActionError}</p>
                {isSchemaOrRlsErrorMessage(restoreActionError) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyMigrationSql()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-300 dark:border-red-500/40 bg-white dark:bg-[#151A26] text-[11px] font-semibold text-red-800 dark:text-red-200 cursor-pointer whitespace-nowrap"
                    >
                      {migrationSqlCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{migrationSqlCopied ? t.copied : t.copyMigrationSqlBtn}</span>
                    </button>
                    {onOpenSetupGuide && (
                      <button
                        type="button"
                        onClick={onOpenSetupGuide}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-700 hover:bg-violet-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Database className="w-3 h-3" />
                        <span>{t.setupGuideButton}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={restoreBusy}
                onClick={() => setRestoreConfirmTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-100 dark:bg-[#151A26] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#1C2333] cursor-pointer disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-admin-restore-files"
                disabled={restoreBusy}
                onClick={() => void handleConfirmRestoreFiles()}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {restoreBusy ? t.adminRestoringFiles : t.adminRestoreToUserBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Admin Grant / Revoke Confirmation Modal */}
      {subAdminConfirmTarget && (
        <div
          className={`${theme === 'dark' ? 'dark ' : ''}fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-subadmin-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#0F131C] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              {subAdminConfirmTarget.nextSubAdmin ? (
                <UserCheck className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              ) : (
                <UserMinus className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              )}
              <h3 id="admin-subadmin-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                {subAdminConfirmTarget.nextSubAdmin
                  ? t.confirmMakeSubAdminTitle
                  : t.confirmRevokeSubAdminTitle}{' '}
                @{subAdminConfirmTarget.user.username || 'user'}?
              </h3>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p className="font-mono text-slate-700 dark:text-slate-200 truncate">
                {subAdminConfirmTarget.user.email}
              </p>
              <p>
                {subAdminConfirmTarget.nextSubAdmin
                  ? t.confirmMakeSubAdminDesc
                  : t.confirmRevokeSubAdminDesc}
              </p>
            </div>

            {subAdminActionError && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-200 space-y-2"
              >
                <p>{subAdminActionError}</p>
                {isSchemaOrRlsErrorMessage(subAdminActionError) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyMigrationSql()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-300 dark:border-red-500/40 bg-white dark:bg-[#151A26] text-[11px] font-semibold text-red-800 dark:text-red-200 cursor-pointer whitespace-nowrap"
                    >
                      {migrationSqlCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{migrationSqlCopied ? t.copied : t.copyMigrationSqlBtn}</span>
                    </button>
                    {onOpenSetupGuide && (
                      <button
                        type="button"
                        onClick={onOpenSetupGuide}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-700 hover:bg-violet-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Database className="w-3 h-3" />
                        <span>{t.setupGuideButton}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={subAdminBusy}
                onClick={() => setSubAdminConfirmTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-100 dark:bg-[#151A26] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#1C2333] cursor-pointer disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-subadmin-action"
                disabled={subAdminBusy}
                onClick={() => void handleConfirmSubAdmin()}
                className={`px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50 ${
                  subAdminConfirmTarget.nextSubAdmin
                    ? 'bg-sky-600 hover:bg-sky-500'
                    : 'bg-amber-600 hover:bg-amber-500'
                }`}
              >
                {subAdminBusy
                  ? t.subAdminApplying
                  : subAdminConfirmTarget.nextSubAdmin
                  ? t.makeSubAdminBtn
                  : t.revokeSubAdminBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {isSuperAdmin && onUpdateAdminPin && (
        <ChangeAdminPinModal
          open={changePinModalOpen}
          theme={theme}
          onClose={() => setChangePinModalOpen(false)}
          onSave={async (currentPin, newPin) => {
            await onUpdateAdminPin(currentPin, newPin);
            setPinUpdatedBanner(true);
            window.setTimeout(() => setPinUpdatedBanner(false), 6000);
          }}
        />
      )}
    </>
  );

  if (inspectingSummary) {
    return (
      <>
        <InspectUserWorkspace
          user={inspectingSummary.user}
          folders={folders}
          files={files}
          onPreviewFile={onPreviewFile}
          onRestoreFile={
            onRestoreFiles
              ? (file) => {
                  setRestoreActionError(null);
                  setRestoreConfirmTarget([file]);
                }
              : undefined
          }
          onDeleteFile={
            onDeleteFiles
              ? (file) => {
                  setDeleteActionError(null);
                  setDeleteConfirmTarget({ files: [file], isTrashPurge: false });
                }
              : undefined
          }
          onExitInspect={() => setInspectingUserId('')}
        />
        {actionConfirmModals}
      </>
    );
  }

  const allVisibleUsersSelected =
    filteredDirectory.length > 0 &&
    filteredDirectory.every((entry) => selectedUserIds.has(entry.user.uid));

  const allAuditedFilesSelected =
    auditedFiles.length > 0 && auditedFiles.every((f) => selectedFileIds.has(f.id));

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0C0F16] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Console Brand */}
      <div className="h-14 px-5 border-b border-slate-200 dark:border-[#1B2230] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-[#7C3AED]/15 border border-violet-300 dark:border-[#7C3AED]/40 text-violet-700 dark:text-[#A78BFA] flex items-center justify-center shrink-0">
            <FlashCloudLogoIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-slate-900 dark:text-white tracking-tight truncate leading-tight">
              Flash Cloud
            </p>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate leading-tight">
              {t.adminConsoleSubtitle}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close console menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#161B26] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav aria-label="Developer portal navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <p className="px-3 pb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-500">
          {t.adminWorkspaceSection}
        </p>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isCurrentTab = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`admin-nav-${item.id}`}
              onClick={() => handleSwitchConsoleTab(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                isCurrentTab
                  ? 'bg-violet-50 dark:bg-[#171D2B] text-violet-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#121621]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isCurrentTab ? 'text-violet-600 dark:text-violet-400' : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  isCurrentTab ? 'text-violet-700 dark:text-violet-300' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}

        {/* Theme & Language Preferences */}
        <div className="pt-5 mt-5 border-t border-slate-200 dark:border-[#1B2230] px-1 space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
              <Languages className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.languageLabel}</span>
            </span>
            <div
              role="group"
              aria-label={t.languageLabel}
              data-testid="admin-language-toggle"
              className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-100 dark:bg-[#090B10]"
            >
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  lang === 'en'
                    ? 'bg-white dark:bg-[#1A2130] text-violet-700 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('bn')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  lang === 'bn'
                    ? 'bg-white dark:bg-[#1A2130] text-violet-700 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>

          <div className="px-2">
            <button
              type="button"
              data-testid="admin-theme-toggle"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-50 dark:bg-[#121620] hover:bg-slate-100 dark:hover:bg-[#191F2E] text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                {theme === 'dark' ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-violet-600" aria-hidden="true" />
                )}
                <span>{theme === 'dark' ? t.adminThemeLight : t.adminThemeDark}</span>
              </span>
              <span className="font-mono text-[10px] text-slate-400 uppercase">{theme}</span>
            </button>
          </div>
        </div>

        {drawerSummary && (
          <div className="pt-4 mt-4 border-t border-slate-200 dark:border-[#1B2230] px-3 space-y-2">
            <p className="text-[11px] font-medium text-slate-500">{t.adminActiveInspection}</p>
            <div className="flex items-center gap-2.5 min-w-0">
              <UserAvatar
                photoURL={drawerSummary.user.photoURL}
                username={drawerSummary.user.username}
                email={drawerSummary.user.email}
                size="xs"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                    @{drawerSummary.user.username}
                  </p>
                  {isAdminUser(drawerSummary.user) && (
                    <AdminVerifiedBadge
                      size="xs"
                      title={
                        isDeveloperAdminEmail(drawerSummary.user.email)
                          ? t.adminVerifiedBadge
                          : t.subAdminVerifiedBadge
                      }
                    />
                  )}
                </div>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {drawerSummary.user.email}
                </p>
              </div>
            </div>
            <p className="text-[11px] font-mono tabular-nums text-violet-700 dark:text-violet-300">
              {drawerSummary.storageLabel} · {pluralizeFiles(drawerSummary.totalFiles)}
            </p>
          </div>
        )}
      </nav>

      {/* Admin Identity Footer */}
      <div className="p-4 border-t border-slate-200 dark:border-[#1B2230] space-y-2.5 shrink-0">
        {(() => {
          const selfAccount = users.find((u) => u.email.toLowerCase() === adminEmail.toLowerCase());
          const selfName = selfAccount?.username || actorProfile.username || 'Admin';
          return (
            <div className="flex items-center gap-2.5">
              <UserAvatar
                photoURL={adminPhotoUrl || selfAccount?.photoURL || ''}
                username={selfName}
                email={adminEmail}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {selfName}
                  </span>
                  {isAdminUser(actorProfile) && (
                    <AdminVerifiedBadge
                      size="xs"
                      title={isSuperAdmin ? t.adminVerifiedBadge : t.subAdminVerifiedBadge}
                      testId="admin-footer-verified-badge"
                    />
                  )}
                </div>
                <p className="text-[10.5px] font-semibold text-sky-600 dark:text-sky-400 truncate">
                  {isSuperAdmin ? t.adminVerifiedBadge : t.subAdminVerifiedBadge}
                </p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">{adminEmail}</p>
              </div>
            </div>
          );
        })()}

        {isSuperAdmin && onUpdateAdminPin && (
          <button
            type="button"
            data-testid="open-change-admin-pin"
            onClick={() => {
              setMobileMenuOpen(false);
              setChangePinModalOpen(true);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-violet-200 dark:border-violet-500/35 bg-violet-50 dark:bg-violet-500/10 hover:bg-violet-100 dark:hover:bg-violet-500/20 text-xs font-semibold text-violet-700 dark:text-violet-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t.changeAdminPinBtn}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onExit}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-50 dark:bg-[#121620] hover:bg-slate-100 dark:hover:bg-[#191F2E] text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t.adminReturnDrive}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      data-testid="developer-portal"
      className={`${
        theme === 'dark' ? 'dark' : ''
      } min-h-screen w-full bg-slate-50 dark:bg-[#090B10] text-slate-900 dark:text-slate-100 flex transition-colors`}
    >
      {/* Desktop Console Sidebar (248px) */}
      <aside className="hidden lg:block w-[248px] shrink-0 border-r border-slate-200 dark:border-[#1B2230] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[264px] max-w-[85vw] h-full border-r border-slate-200 dark:border-[#1B2230] z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Console Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-[#1B2230] bg-white/90 dark:bg-[#090B10]/90 backdrop-blur-md">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-4">
            {/* Zone 1: Menu trigger + Crisp Breadcrumb */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                data-testid="admin-mobile-menu"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open console navigation"
                className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#10141D] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#181E2C] cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>

              <nav aria-label="Developer portal breadcrumb" className="flex items-center gap-1.5 text-[13px] min-w-0">
                <button
                  type="button"
                  onClick={() => handleSwitchConsoleTab('users')}
                  className={`font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    activeTab !== 'users'
                      ? 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {t.adminPortalTitle}
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-600 shrink-0" aria-hidden="true" />
                <span className="text-slate-700 dark:text-slate-200 font-medium whitespace-nowrap shrink-0">
                  <span className="sm:hidden">{activeNavMeta.shortLabel}</span>
                  <span className="hidden sm:inline">{activeNavMeta.label}</span>
                </span>
              </nav>
            </div>

            {/* Zone 2: Ctrl+K Command Palette Trigger */}
            <button
              type="button"
              data-testid="admin-command-trigger"
              onClick={() => setCommandOpen(true)}
              className="hidden sm:inline-flex items-center justify-between gap-4 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-100/80 dark:bg-[#10141D] hover:bg-slate-100 dark:hover:bg-[#161C28] text-xs text-slate-500 dark:text-slate-400 transition-colors cursor-pointer min-w-[210px] max-w-xs"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t.adminCommandPlaceholder}</span>
              </span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-slate-300 dark:border-[#2B3448] bg-white dark:bg-[#090B10] text-slate-500 dark:text-slate-400 shrink-0">
                {t.adminCommandShortcut}
              </kbd>
            </button>

            {/* Zone 3: Compact Mobile Search + Exit CTA */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label={t.adminCmdTitle}
                className="sm:hidden p-1.5 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#10141D] text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
              >
                <Command className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="exit-developer-portal"
                onClick={onExit}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.adminExitPortal}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {showSchemaUpgradeBanner && (
            <section
              data-testid="admin-schema-migration-banner"
              aria-label={t.adminSchemaBannerTitle}
              className="rounded-xl border border-amber-300 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5"
            >
              <div className="flex items-start gap-3 min-w-0">
                <Database
                  className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-1">
                  <h2 className="text-xs sm:text-[13px] font-bold text-amber-950 dark:text-amber-100">
                    {t.adminSchemaBannerTitle}
                  </h2>
                  <p className="text-xs text-amber-900 dark:text-amber-200/90 leading-relaxed">
                    {t.adminSchemaBannerDesc}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="admin-copy-migration-sql"
                  onClick={() => void handleCopyMigrationSql()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-[#131823] hover:bg-amber-100/70 dark:hover:bg-[#1A2130] text-amber-950 dark:text-amber-100 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  {migrationSqlCopied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{migrationSqlCopied ? t.copied : t.copyMigrationSqlBtn}</span>
                </button>
                <a
                  href={sqlEditorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="admin-open-sql-editor"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{t.openSqlEditorBtn}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                {onRecheckDatabaseSchema && (
                  <button
                    type="button"
                    data-testid="admin-recheck-schema"
                    disabled={recheckingSchema}
                    onClick={() => void handleRecheckSchema()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-transparent hover:bg-amber-100/60 dark:hover:bg-amber-500/15 text-amber-950 dark:text-amber-100 text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${recheckingSchema ? 'animate-spin' : ''}`} />
                    <span>{recheckingSchema ? t.checkingSchemaBtn : t.recheckSchemaBtn}</span>
                  </button>
                )}
              </div>
            </section>
          )}

          {pinUpdatedBanner && (
            <div
              role="status"
              data-testid="admin-pin-updated-banner"
              className="rounded-xl border border-emerald-300 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-200"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <p className="leading-relaxed">{t.adminPinUpdatedMsg}</p>
              </div>
              <button
                type="button"
                onClick={() => setPinUpdatedBanner(false)}
                aria-label={t.close}
                className="p-1 rounded-md text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200/50 dark:hover:bg-emerald-500/20 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-950/35 px-4 py-3 flex items-start justify-between gap-3 text-xs text-red-800 dark:text-red-200"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div className="space-y-2 min-w-0">
                  <p className="leading-relaxed [overflow-wrap:anywhere]">{errorMsg}</p>
                  {isSchemaOrRlsErrorMessage(errorMsg) && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyMigrationSql()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-red-300 dark:border-red-500/40 bg-white dark:bg-[#131823] text-red-800 dark:text-red-100 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {migrationSqlCopied ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{migrationSqlCopied ? t.copied : t.copyMigrationSqlBtn}</span>
                      </button>
                      {onOpenSetupGuide && (
                        <button
                          type="button"
                          onClick={onOpenSetupGuide}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-violet-700 hover:bg-violet-600 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <Database className="w-3 h-3" />
                          <span>{t.setupGuideButton}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error"
                className="p-1 rounded-md text-red-700 dark:text-red-300 hover:bg-red-200/50 dark:hover:bg-red-500/20 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Overview KPI Strip */}
          <section
            aria-label="Platform overview metrics"
            className="rounded-xl border border-slate-200 dark:border-[#1D2433] bg-white dark:bg-[#0F131C] overflow-hidden"
          >
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#1D2433]">
              <div className="bg-white dark:bg-[#0F131C] p-4 sm:p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.adminKpiTotalUsers}
                </p>
                <p
                  data-testid="admin-kpi-total-users"
                  className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white"
                >
                  {loading ? '—' : platformMetrics.totalUsers}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {platformMetrics.activeCount} {t.adminActiveShort} · {platformMetrics.bannedCount} {t.adminBannedShort}
                </p>
              </div>

              <div className="bg-white dark:bg-[#0F131C] p-4 sm:p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.adminKpiPlatformStorage}
                </p>
                <p
                  data-testid="admin-kpi-total-storage"
                  className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-violet-700 dark:text-violet-300"
                >
                  {loading ? '—' : platformMetrics.totalStorageLabel}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                  {t.adminDriveLabel} {drivePct}% · {t.adminLockerLabel} {lockerPct}%
                </p>
              </div>

              <div className="bg-white dark:bg-[#0F131C] p-4 sm:p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.adminKpiStoredFiles}
                </p>
                <p
                  data-testid="admin-kpi-total-files"
                  className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white"
                >
                  {loading ? '—' : platformMetrics.totalFiles}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {pluralizeFolders(platformMetrics.totalFolders)} · {platformMetrics.lockedCount} {t.adminLockedShort}
                </p>
              </div>

              <div className="bg-white dark:bg-[#0F131C] p-4 sm:p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.adminKpiSuspendedAccounts}
                </p>
                <p
                  data-testid="admin-kpi-banned-users"
                  className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                    platformMetrics.bannedCount > 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {loading ? '—' : platformMetrics.bannedCount}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t.adminKpiRealtimeEnforcement}
                </p>
              </div>
            </div>

            {/* Integrated Storage Allocation Bar */}
            <div className="border-t border-slate-200 dark:border-[#1D2433] bg-slate-50 dark:bg-[#0C0F16] px-4 sm:px-5 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#7C3AED]" aria-hidden="true" />
                  <span>{t.adminDriveLabel} {formatFileSize(storageBreakdown.driveBytes)} ({drivePct}%)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-amber-500" aria-hidden="true" />
                  <span>{t.adminLockerLabel} {formatFileSize(storageBreakdown.lockerBytes)} ({lockerPct}%)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-red-500" aria-hidden="true" />
                  <span>{t.adminTrashLabel} {formatFileSize(storageBreakdown.trashBytes)} ({trashPct}%)</span>
                </span>
              </div>
              <div className="h-1.5 w-full md:w-64 lg:w-80 rounded-full bg-slate-200 dark:bg-[#090B10] border border-slate-200 dark:border-[#1D2433] overflow-hidden flex shrink-0">
                {storageBreakdown.totalBytes > 0 ? (
                  <>
                    {storageBreakdown.driveBytes > 0 && (
                      <div
                        className="h-full bg-[#7C3AED]"
                        style={{
                          width: `${Math.max(2, (storageBreakdown.driveBytes / storageBreakdown.totalBytes) * 100)}%`,
                        }}
                      />
                    )}
                    {storageBreakdown.lockerBytes > 0 && (
                      <div
                        className="h-full bg-amber-500"
                        style={{
                          width: `${Math.max(2, (storageBreakdown.lockerBytes / storageBreakdown.totalBytes) * 100)}%`,
                        }}
                      />
                    )}
                    {storageBreakdown.trashBytes > 0 && (
                      <div
                        className="h-full bg-red-500"
                        style={{
                          width: `${Math.max(2, (storageBreakdown.trashBytes / storageBreakdown.totalBytes) * 100)}%`,
                        }}
                      />
                    )}
                  </>
                ) : (
                  <div className="h-full w-full bg-slate-200 dark:bg-[#192030]" />
                )}
              </div>
            </div>
          </section>

          {/* Active Tab Content */}
          {activeTab === 'analytics' ? (
            /* Tab 2: Storage Analytics & Trends */
            <section data-testid="admin-storage-analytics" className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                    {t.adminAnalyticsTitle}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.adminAnalyticsSubtitle}
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Growth window"
                  className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#0F131C] self-start sm:self-auto"
                >
                  {(
                    [
                      { days: 7 as const, label: t.adminWindow7d },
                      { days: 14 as const, label: t.adminWindow14d },
                      { days: 30 as const, label: t.adminWindow30d },
                    ]
                  ).map((win) => (
                    <button
                      key={win.days}
                      type="button"
                      role="tab"
                      aria-selected={growthWindowDays === win.days}
                      onClick={() => setGrowthWindowDays(win.days)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                        growthWindowDays === win.days
                          ? 'bg-[#7C3AED] text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {win.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Daily Storage Growth Chart */}
              <div
                data-testid="admin-growth-chart"
                className="border border-slate-200 dark:border-[#1D2433] rounded-xl bg-white dark:bg-[#0F131C] p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t.adminGrowthTitle}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.adminGrowthSubtitle}
                    </p>
                  </div>

                  {activeTrendPoint && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {activeTrendPoint.label}
                      </span>
                      <span>
                        +{formatFileSize(activeTrendPoint.uploadedBytes)} ({pluralizeFiles(activeTrendPoint.uploadedCount)})
                      </span>
                      <span className="text-violet-700 dark:text-violet-300">
                        {t.adminTotalUsedLabel}: {formatFileSize(activeTrendPoint.cumulativeBytes)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox="0 0 640 184"
                    className="w-full min-w-[460px] h-44 select-none"
                    role="img"
                    aria-label={t.adminGrowthTitle}
                  >
                    {[0.25, 0.5, 0.75, 1].map((line) => {
                      const y = 16 + (1 - line) * 128;
                      return (
                        <line
                          key={line}
                          x1="16"
                          y1={y}
                          x2="624"
                          y2={y}
                          stroke={theme === 'dark' ? '#1D2433' : '#E2E8F0'}
                          strokeDasharray="3 3"
                          strokeWidth="1"
                        />
                      );
                    })}

                    {growthSeries.map((pt, idx) => {
                      const slotW = (640 - 32) / Math.max(1, growthSeries.length);
                      const barW = Math.max(5, Math.min(26, slotW * 0.56));
                      const cx = 16 + slotW * idx + slotW / 2;
                      const barH = pt.uploadedBytes > 0 ? Math.max(6, (pt.uploadedBytes / maxDailyBytes) * 120) : 3;
                      const isActive = activeTrendPoint?.dateKey === pt.dateKey;
                      const showLabel =
                        growthSeries.length <= 14 ||
                        idx === 0 ||
                        idx === growthSeries.length - 1 ||
                        idx % 5 === 0;
                      return (
                        <g
                          key={pt.dateKey}
                          onMouseEnter={() => setHoveredDayKey(pt.dateKey)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={cx - slotW / 2}
                            y={12}
                            width={slotW}
                            height={146}
                            fill="transparent"
                          />
                          <rect
                            x={cx - barW / 2}
                            y={144 - barH}
                            width={barW}
                            height={barH}
                            rx="3"
                            fill={
                              pt.uploadedBytes > 0
                                ? isActive
                                  ? '#7C3AED'
                                  : theme === 'dark'
                                  ? '#6D28D9'
                                  : '#A78BFA'
                                : theme === 'dark'
                                ? '#1B2230'
                                : '#E2E8F0'
                            }
                          />
                          {showLabel && (
                            <text
                              x={cx}
                              y={170}
                              textAnchor="middle"
                              fontSize="10"
                              fill={theme === 'dark' ? '#94A3B8' : '#64748B'}
                              className="font-mono"
                            >
                              {pt.label}
                            </text>
                          )}
                        </g>
                      );
                    })}

                    {cumulativeLinePath && (
                      <path
                        d={cumulativeLinePath}
                        fill="none"
                        stroke={theme === 'dark' ? '#34D399' : '#059669'}
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                  </svg>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Vault Share Donut Panel */}
                <div className="lg:col-span-5 border border-slate-200 dark:border-[#1D2433] rounded-xl bg-white dark:bg-[#0F131C] p-5 flex flex-col justify-between gap-5">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t.adminVaultDistribution}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.adminVaultDistributionSub}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-6">
                    <StorageDonutChart
                      driveBytes={storageBreakdown.driveBytes}
                      lockerBytes={storageBreakdown.lockerBytes}
                      trashBytes={storageBreakdown.trashBytes}
                      totalBytes={storageBreakdown.totalBytes}
                      totalLabel={platformMetrics.totalStorageLabel}
                      totalUsedCaption={t.adminTotalUsedLabel}
                      theme={theme}
                    />

                    <div className="w-full space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200">
                          <span className="w-2.5 h-2.5 rounded-xs bg-[#7C3AED]" aria-hidden="true" />
                          <span>{t.adminDriveLabel}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatFileSize(storageBreakdown.driveBytes)} ({drivePct}%)
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200">
                          <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
                          <span>{t.adminLockerLabel}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatFileSize(storageBreakdown.lockerBytes)} ({lockerPct}%)
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200">
                          <span className="w-2.5 h-2.5 rounded-xs bg-red-500" aria-hidden="true" />
                          <span>{t.adminTrashLabel}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatFileSize(storageBreakdown.trashBytes)} ({trashPct}%)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Storage by File Category */}
                <div className="lg:col-span-7 border border-slate-200 dark:border-[#1D2433] rounded-xl bg-white dark:bg-[#0F131C] overflow-hidden">
                  <div className="p-5 border-b border-slate-200 dark:border-[#1D2433]">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t.adminCategoryBreakdown}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.adminCategoryBreakdownSub}
                    </p>
                  </div>
                  <div className="p-5 space-y-4">
                    {categoryRows.map((cat) => {
                      const stats = storageBreakdown.byCategory[cat.id];
                      const share =
                        storageBreakdown.totalBytes > 0
                          ? Math.round((stats.bytes / storageBreakdown.totalBytes) * 100)
                          : 0;
                      return (
                        <div key={cat.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                              {cat.label}
                            </span>
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {pluralizeFiles(stats.count)} · {formatFileSize(stats.bytes)} ({share}%)
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#090B10] border border-slate-200 dark:border-[#1D2433] overflow-hidden">
                            <div
                              className={`h-full ${cat.barClass} transition-all`}
                              style={{ width: `${stats.bytes > 0 ? Math.max(2, share) : 0}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Top Storage Consumers */}
              <div className="border border-slate-200 dark:border-[#1D2433] rounded-xl bg-white dark:bg-[#0F131C] overflow-hidden">
                <div className="p-5 border-b border-slate-200 dark:border-[#1D2433]">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t.adminTopConsumers}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.adminTopConsumersSub}
                  </p>
                </div>
                {topConsumers.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    {t.adminNoUsersTitle}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#1D2433]">
                    {topConsumers.map((entry, index) => {
                      const pct =
                        maxUserBytes > 0
                          ? Math.round((entry.totalBytes / maxUserBytes) * 100)
                          : 0;
                      return (
                        <button
                          key={entry.user.uid}
                          type="button"
                          onClick={() => handleOpenUserDrawer(entry.user.uid)}
                          className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <span className="w-6 text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                              #{index + 1}
                            </span>
                            <UserAvatar
                              photoURL={entry.user.photoURL}
                              username={entry.user.username}
                              email={entry.user.email}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-3">
                                <span className="inline-flex items-center gap-1 min-w-0 text-xs font-semibold text-slate-900 dark:text-white">
                                  <span className="truncate">@{entry.user.username || 'unnamed'}</span>
                                  {isAdminUser(entry.user) && (
                                    <AdminVerifiedBadge
                                      size="xs"
                                      title={
                                        isDeveloperAdminEmail(entry.user.email)
                                          ? t.adminVerifiedBadge
                                          : t.subAdminVerifiedBadge
                                      }
                                    />
                                  )}
                                  <span className="ml-1.5 font-mono font-normal text-slate-500 dark:text-slate-400 hidden sm:inline truncate">
                                    {entry.user.email}
                                  </span>
                                </span>
                                <span className="text-xs font-mono tabular-nums font-semibold text-violet-700 dark:text-violet-300 shrink-0">
                                  {entry.storageLabel}
                                </span>
                              </div>
                              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#090B10] overflow-hidden">
                                <div
                                  className="h-full bg-[#7C3AED]"
                                  style={{ width: `${entry.totalBytes > 0 ? Math.max(2, pct) : 0}%` }}
                                />
                              </div>
                            </div>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          ) : activeTab === 'activity' ? (
            /* Tab 3: Live Platform Activity Feed */
            <section data-testid="admin-activity-feed" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                    {t.adminActivityTitle}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.adminActivitySubtitle}
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label={t.adminActivityTitle}
                  className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#0F131C] self-start sm:self-auto"
                >
                  {(
                    [
                      { id: 'all' as const, label: t.adminActivityFilterAll },
                      { id: 'uploads' as const, label: t.adminActivityFilterUploads },
                      { id: 'users' as const, label: t.adminActivityFilterUsers },
                      { id: 'locker' as const, label: t.adminActivityFilterLocker },
                      { id: 'moderation' as const, label: t.adminActivityFilterModeration },
                    ]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activityFilter === tab.id}
                      onClick={() => setActivityFilter(tab.id)}
                      className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        activityFilter === tab.id
                          ? 'bg-[#7C3AED] text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-slate-200 dark:border-[#1D2433] rounded-xl bg-white dark:bg-[#0F131C] overflow-hidden">
                {filteredActivity.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Activity className="w-7 h-7 text-slate-400 mx-auto" />
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.adminActivityEmpty}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#1D2433]">
                    {filteredActivity.map((event) => {
                      const meta = activityMeta(event.kind);
                      const EventIcon = meta.icon;
                      const actorUser = usersById.get(event.actorUid);
                      const actorVerified = isAdminUser(
                        actorUser || { email: event.actorEmail, isSubAdmin: false, isBanned: false }
                      );
                      return (
                        <div
                          key={event.id}
                          className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#141925] border border-slate-200 dark:border-[#232B3D] flex items-center justify-center shrink-0">
                              <EventIcon className={`w-4 h-4 ${meta.tone}`} aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                <button
                                  type="button"
                                  onClick={() => handleOpenUserDrawer(event.actorUid)}
                                  className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
                                >
                                  <span>@{event.actorUsername}</span>
                                  {actorVerified && (
                                    <AdminVerifiedBadge
                                      size="xs"
                                      title={
                                        isDeveloperAdminEmail(event.actorEmail)
                                          ? t.adminVerifiedBadge
                                          : t.subAdminVerifiedBadge
                                      }
                                    />
                                  )}
                                </button>
                                <span aria-hidden="true" className="text-slate-400">·</span>
                                <span className={`font-medium ${meta.tone}`}>{meta.label}</span>
                                {event.file && (
                                  <>
                                    <span aria-hidden="true" className="text-slate-400">·</span>
                                    <button
                                      type="button"
                                      onClick={() => onPreviewFile(event.file!)}
                                      className="font-mono text-violet-700 dark:text-violet-300 hover:underline truncate max-w-[220px] sm:max-w-[320px] cursor-pointer"
                                    >
                                      {event.file.name}
                                    </button>
                                  </>
                                )}
                                {event.folderName && (
                                  <>
                                    <span aria-hidden="true" className="text-slate-400">·</span>
                                    <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                                      {event.folderName}
                                    </span>
                                  </>
                                )}
                              </div>
                              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                                {event.actorEmail}
                                {typeof event.sizeBytes === 'number' && event.sizeBytes > 0
                                  ? ` · ${formatFileSize(event.sizeBytes)}`
                                  : ''}
                                {' · '}
                                {formatShortDate(event.timestampMs)}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleOpenUserDrawer(event.actorUid)}
                            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] hover:bg-slate-100 dark:hover:bg-[#1C2333] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <span>{t.adminInspectBtn}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          ) : activeTab === 'files' ? (
            /* Tab 4: Platform-Wide All Files Audit & Cleanup */
            <section data-testid="admin-all-files-audit" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                    {t.adminAuditTitle}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.adminAuditSubtitle}
                  </p>
                </div>

                {onDeleteFiles && (
                  <button
                    type="button"
                    data-testid="admin-clean-trash-btn"
                    disabled={trashSummary.count === 0}
                    onClick={() => {
                      setDeleteActionError(null);
                      setDeleteConfirmTarget({
                        files: trashSummary.trashedFiles,
                        isTrashPurge: true,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-xs font-semibold text-red-700 dark:text-red-300 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {t.adminCleanTrashBtn}
                      {trashSummary.count > 0
                        ? ` (${trashSummary.count} · ${trashSummary.totalSizeLabel})`
                        : ''}
                    </span>
                  </button>
                )}
              </div>

              {/* Bulk File Actions Bar */}
              {(onDeleteFiles || onRestoreFiles) && selectedAuditedFiles.length > 0 && (
                <div className="rounded-xl border border-violet-300 dark:border-violet-500/40 bg-violet-50 dark:bg-[#17122B] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-violet-950 dark:text-violet-100 font-mono tabular-nums">
                    {pluralizeFiles(selectedAuditedFiles.length)} ·{' '}
                    {formatFileSize(
                      selectedAuditedFiles.reduce((acc, f) => acc + (f.sizeBytes || 0), 0)
                    )}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {onRestoreFiles && selectedRestorableFiles.length > 0 && (
                      <button
                        type="button"
                        data-testid="admin-bulk-restore-files"
                        onClick={() => {
                          setRestoreActionError(null);
                          setRestoreConfirmTarget(selectedRestorableFiles);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {t.adminRestoreSelectedBtn} ({selectedRestorableFiles.length})
                        </span>
                      </button>
                    )}
                    {onDeleteFiles && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteActionError(null);
                          setDeleteConfirmTarget({
                            files: selectedAuditedFiles,
                            isTrashPurge: false,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.adminDeleteSelectedBtn}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedFileIds(new Set())}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#2C354A] bg-white dark:bg-[#10141D] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      {t.adminClearSelection}
                    </button>
                  </div>
                </div>
              )}

              <div className="border border-slate-200 dark:border-[#1D2433] rounded-xl bg-white dark:bg-[#0F131C] overflow-hidden">
                <div className="p-4 sm:px-5 border-b border-slate-200 dark:border-[#1D2433] flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="relative flex-1 sm:max-w-xs">
                      <Search
                        className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={auditSearch}
                        onChange={(e) => setAuditSearch(e.target.value)}
                        placeholder={t.adminAuditSearchPlaceholder}
                        aria-label="Search all platform files"
                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-50 dark:bg-[#090B10] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                      />
                    </div>

                    <select
                      aria-label="Filter files by scope or type"
                      value={auditScope}
                      onChange={(e) => setAuditScope(e.target.value as AuditScopeFilter)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-50 dark:bg-[#090B10] text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:border-violet-500 cursor-pointer"
                    >
                      <option value="all">{t.adminScopeAll}</option>
                      <option value="drive">{t.adminScopeDrive}</option>
                      <option value="locker">{t.adminScopeLocker}</option>
                      <option value="trash">
                        {t.adminScopeTrash}
                        {trashSummary.count > 0 ? ` (${trashSummary.count})` : ''}
                      </option>
                      <option value="image">{t.adminScopePhotos}</option>
                      <option value="video">{t.adminScopeVideos}</option>
                      <option value="document">{t.adminScopeDocuments}</option>
                    </select>
                  </div>

                  {auditScope === 'trash' && (
                    <div
                      role="tablist"
                      aria-label={t.adminScopeTrash}
                      className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-50 dark:bg-[#090B10] self-start"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trashSubFilter === 'all'}
                        data-testid="admin-trash-sub-all"
                        onClick={() => setTrashSubFilter('all')}
                        className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap font-mono tabular-nums ${
                          trashSubFilter === 'all'
                            ? 'bg-[#7C3AED] text-white'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {t.adminTrashSubAll} ({trashSummary.count})
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trashSubFilter === 'purged'}
                        data-testid="admin-trash-sub-purged"
                        onClick={() => setTrashSubFilter('purged')}
                        className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap font-mono tabular-nums ${
                          trashSubFilter === 'purged'
                            ? 'bg-red-600 text-white'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {t.adminTrashSubUserPurged} ({trashSummary.userPurgedCount})
                      </button>
                    </div>
                  )}
                </div>

                {auditedFiles.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <Files className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      {files.length === 0 ? t.adminNoFilesAudit : t.adminNoFilesMatchAudit}
                    </p>
                    {(auditSearch || auditScope !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuditSearch('');
                          setAuditScope('all');
                        }}
                        className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-100 dark:bg-[#151A26] hover:bg-slate-200 dark:hover:bg-[#1C2333] text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                      >
                        {t.adminResetFilters}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-[#1D2433] bg-slate-50 dark:bg-[#0C0F16] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          {onDeleteFiles && (
                            <th className="py-3 pl-4 pr-2 w-10">
                              <input
                                type="checkbox"
                                checked={allAuditedFilesSelected}
                                onChange={toggleAllAuditedFiles}
                                aria-label={t.adminSelectAll}
                                className="w-4 h-4 rounded accent-[#7C3AED] cursor-pointer"
                              />
                            </th>
                          )}
                          <th className="py-3 px-4">{t.adminColFile}</th>
                          <th className="py-3 px-4">{t.adminColOwner}</th>
                          <th className="py-3 px-4">{t.adminColLocation}</th>
                          <th className="py-3 px-4 text-right">{t.adminColSize}</th>
                          <th className="py-3 px-4 text-right">{t.adminColUpdated}</th>
                          <th className="py-3 px-4 text-right">{t.adminColActions}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#1D2433] text-xs">
                        {auditedFiles.map((file) => {
                          const owner = usersById.get(file.ownerId);
                          const downloadUrl = getFileDownloadUrl(file);
                          const isChecked = selectedFileIds.has(file.id);
                          return (
                            <tr
                              key={file.id}
                              data-testid={`audit-file-row-${file.id}`}
                              className={`hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors ${
                                isChecked ? 'bg-violet-50/70 dark:bg-[#7C3AED]/10' : ''
                              }`}
                            >
                              {onDeleteFiles && (
                                <td className="py-3 pl-4 pr-2">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => toggleFileRowSelection(file.id)}
                                    aria-label={file.name}
                                    className="w-4 h-4 rounded accent-[#7C3AED] cursor-pointer"
                                  />
                                </td>
                              )}
                              <td className="py-3 px-4">
                                <button
                                  type="button"
                                  onClick={() => onPreviewFile(file)}
                                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                                >
                                  <FileThumbnailBox file={file} />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[200px] sm:max-w-[280px]">
                                      {file.name}
                                    </p>
                                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                                      {file.category} · {file.mimeType || 'binary'}
                                    </p>
                                  </div>
                                </button>
                              </td>
                              <td className="py-3 px-4">
                                {owner ? (
                                  <button
                                    type="button"
                                    data-testid={`audit-owner-link-${file.id}`}
                                    onClick={() => handleOpenUserDrawer(owner.uid)}
                                    className="inline-flex items-center gap-2.5 text-left hover:text-violet-700 dark:hover:text-violet-300 transition-colors cursor-pointer max-w-[220px]"
                                  >
                                    <UserAvatar
                                      photoURL={owner.photoURL}
                                      username={owner.username}
                                      email={owner.email}
                                      size="xs"
                                    />
                                    <div className="min-w-0">
                                      <span className="inline-flex items-center gap-1 min-w-0 max-w-full font-semibold text-violet-700 dark:text-violet-300">
                                        <span className="truncate">@{owner.username || 'unnamed'}</span>
                                        {isAdminUser(owner) && (
                                          <AdminVerifiedBadge
                                            size="xs"
                                            title={
                                              isDeveloperAdminEmail(owner.email)
                                                ? t.adminVerifiedBadge
                                                : t.subAdminVerifiedBadge
                                            }
                                          />
                                        )}
                                      </span>
                                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block truncate max-w-[170px]">
                                        {owner.email}
                                      </span>
                                    </div>
                                  </button>
                                ) : (
                                  <span className="font-mono text-slate-500 dark:text-slate-400">{file.ownerId}</span>
                                )}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {isUserPurgedFile(file) ? (
                                  <div className="inline-flex flex-col items-start gap-1">
                                    <span
                                      data-testid={`audit-user-purged-${file.id}`}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 text-[11px] font-semibold"
                                    >
                                      <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      <span>{t.adminUserPurgedBadge}</span>
                                    </span>
                                  </div>
                                ) : isAdminTrashFile(file) ? (
                                  <span className="text-red-600 dark:text-red-400">{t.adminTrashLabel}</span>
                                ) : file.isLocked ? (
                                  <span className="text-amber-600 dark:text-amber-400">{t.adminLockerLabel}</span>
                                ) : (
                                  <span>{t.adminDriveLabel}</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-violet-700 dark:text-violet-300 whitespace-nowrap">
                                {formatFileSize(file.sizeBytes)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {formatShortDate(file.updatedAtMs)}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onPreviewFile(file)}
                                    aria-label={`${t.preview} ${file.name}`}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] hover:bg-slate-100 dark:hover:bg-[#1C2333] text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span className="hidden xl:inline">{t.preview}</span>
                                  </button>
                                  <a
                                    href={downloadUrl}
                                    download={file.name}
                                    aria-label={`${t.download} ${file.name}`}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] hover:bg-slate-100 dark:hover:bg-[#1C2333] text-slate-700 dark:text-slate-200 font-medium"
                                  >
                                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span className="hidden xl:inline">{t.download}</span>
                                  </a>
                                  {onRestoreFiles && isAdminTrashFile(file) && (
                                    <button
                                      type="button"
                                      data-testid={`audit-restore-file-${file.id}`}
                                      onClick={() => {
                                        setRestoreActionError(null);
                                        setRestoreConfirmTarget([file]);
                                      }}
                                      aria-label={`${t.adminRestoreToUserBtn} ${file.name}`}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-medium cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span className="hidden xl:inline">{t.adminRestoreToUserBtn}</span>
                                    </button>
                                  )}
                                  {onDeleteFiles && (
                                    <button
                                      type="button"
                                      data-testid={`audit-delete-file-${file.id}`}
                                      onClick={() => {
                                        setDeleteActionError(null);
                                        setDeleteConfirmTarget({
                                          files: [file],
                                          isTrashPurge: false,
                                        });
                                      }}
                                      aria-label={`${t.deleteForever} ${file.name}`}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-red-700 dark:text-red-300 font-medium cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          ) : (
            /* Tab 1 (Default): Registered Users Directory + Bulk Actions + Quick Drawer */
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                    {t.adminUsersTitle}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.adminUsersSubtitle}
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="admin-export-csv"
                  disabled={filteredDirectory.length === 0}
                  onClick={() => handleExportCsv(filteredDirectory)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#121620] hover:bg-slate-100 dark:hover:bg-[#191F2E] text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  {csvExported ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <span className="text-emerald-700 dark:text-emerald-300">{t.adminExportedCsv}</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.adminExportCsv}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Bulk User Action Bar */}
              {selectedUserIds.size > 0 && (
                <div
                  data-testid="admin-bulk-bar"
                  className="rounded-xl border border-violet-300 dark:border-violet-500/40 bg-violet-50 dark:bg-[#17122B] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <span className="text-xs font-semibold text-violet-950 dark:text-violet-100 font-mono tabular-nums">
                    {selectedUserIds.size} {lang === 'bn' ? 'টি অ্যাকাউন্ট বাছাই করা' : 'selected'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkBanTargets.length === 0}
                      onClick={() => {
                        setBanActionError(null);
                        setBanConfirmTarget({ users: bulkBanTargets, nextBanned: true });
                      }}
                      className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-500/35 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      {t.adminBulkBan} ({bulkBanTargets.length})
                    </button>
                    <button
                      type="button"
                      disabled={bulkUnbanTargets.length === 0}
                      onClick={() => {
                        setBanActionError(null);
                        setBanConfirmTarget({ users: bulkUnbanTargets, nextBanned: false });
                      }}
                      className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-500/35 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      {t.adminBulkUnban} ({bulkUnbanTargets.length})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleExportCsv(
                          userSummaries.filter((s) => selectedUserIds.has(s.user.uid))
                        )
                      }
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#2C354A] bg-white dark:bg-[#10141D] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      {t.adminBulkExport}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUserIds(new Set())}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      {t.adminClearSelection}
                    </button>
                  </div>
                </div>
              )}

              <div className="border border-slate-200 dark:border-[#1D2433] rounded-xl bg-white dark:bg-[#0F131C] overflow-hidden">
                {/* Directory Toolbar */}
                <div className="p-4 sm:px-5 border-b border-slate-200 dark:border-[#1D2433] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div className="relative w-full lg:w-80">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.adminSearchUsersPlaceholder}
                      aria-label="Search registered users"
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-50 dark:bg-[#090B10] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div
                      role="tablist"
                      aria-label="Filter users by account status"
                      className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-50 dark:bg-[#090B10]"
                    >
                      {(
                        [
                          { id: 'all', label: t.adminFilterAll },
                          { id: 'active', label: t.adminFilterActive },
                          { id: 'admins', label: t.adminFilterAdmins },
                          { id: 'banned', label: t.adminFilterBanned },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={statusFilter === tab.id}
                          onClick={() => setStatusFilter(tab.id)}
                          className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            statusFilter === tab.id
                              ? 'bg-[#7C3AED] text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <select
                      aria-label="Sort users"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as AdminUserSort)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-50 dark:bg-[#090B10] text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:border-violet-500 cursor-pointer"
                    >
                      <option value="storage_desc">{t.adminSortMostStorage}</option>
                      <option value="newest">{t.adminSortNewestAccount}</option>
                      <option value="username_asc">{t.adminSortUsernameAz}</option>
                    </select>
                  </div>
                </div>

                {loading ? (
                  <div className="p-4 sm:p-5 space-y-2.5">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="h-12 rounded-lg bg-slate-100 dark:bg-[#161B26] border border-slate-200 dark:border-[#1D2433] animate-pulse"
                      />
                    ))}
                  </div>
                ) : filteredDirectory.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <Users className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      {users.length === 0 ? t.adminNoUsersTitle : t.adminNoUsersFilteredTitle}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {users.length === 0 ? t.adminNoUsersDesc : t.adminNoUsersFilteredDesc}
                    </p>
                    {(searchQuery || statusFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setStatusFilter('all');
                        }}
                        className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-slate-100 dark:bg-[#151A26] hover:bg-slate-200 dark:hover:bg-[#1C2333] text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                      >
                        {t.adminResetFilters}
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Desktop High-Density Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-[#1D2433] bg-slate-50 dark:bg-[#0C0F16] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                            <th className="py-3 pl-4 pr-2 w-10">
                              <input
                                type="checkbox"
                                checked={allVisibleUsersSelected}
                                onChange={toggleAllVisibleUsers}
                                aria-label={t.adminSelectAll}
                                className="w-4 h-4 rounded accent-[#7C3AED] cursor-pointer"
                              />
                            </th>
                            <th className="py-3 px-4">{t.adminColAccount}</th>
                            <th className="py-3 px-4">{t.adminColContact}</th>
                            <th className="py-3 px-4 text-right">{t.adminColFilesFolders}</th>
                            <th className="py-3 px-4 text-right">{t.adminColStorageUsed}</th>
                            <th className="py-3 px-4">{t.adminColStatus}</th>
                            <th className="py-3 px-4 text-right">{t.adminColActions}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-[#1D2433] text-xs">
                          {filteredDirectory.map((entry) => {
                            const isSelfAdmin = isDeveloperAdminEmail(entry.user.email);
                            const isVerifiedAdmin = isAdminUser(entry.user);
                            const isBanned = Boolean(entry.user.isBanned);
                            const canBan = canBanTargetUser(actorProfile, entry.user);
                            const canToggleSubAdmin =
                              Boolean(onToggleSubAdmin) &&
                              canManageSubAdminRole(actorProfile, entry.user);
                            const isChecked = selectedUserIds.has(entry.user.uid);
                            const relativePct =
                              maxUserBytes > 0
                                ? Math.round((entry.totalBytes / maxUserBytes) * 100)
                                : 0;
                            return (
                              <tr
                                key={entry.user.uid}
                                data-testid={`admin-user-row-${entry.user.uid}`}
                                onClick={() => handleOpenUserDrawer(entry.user.uid)}
                                className={`hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer ${
                                  isChecked ? 'bg-violet-50/70 dark:bg-[#7C3AED]/10' : ''
                                }`}
                              >
                                <td
                                  className="py-3.5 pl-4 pr-2"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => toggleUserRowSelection(entry.user.uid)}
                                    aria-label={entry.user.username || entry.user.email}
                                    className="w-4 h-4 rounded accent-[#7C3AED] cursor-pointer"
                                  />
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <UserAvatar
                                      photoURL={entry.user.photoURL}
                                      username={entry.user.username}
                                      email={entry.user.email}
                                      size="sm"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="font-semibold text-slate-900 dark:text-white truncate max-w-[160px]">
                                          {entry.user.username || 'Unnamed User'}
                                        </span>
                                        {isVerifiedAdmin && (
                                          <AdminVerifiedBadge
                                            size="xs"
                                            title={isSelfAdmin ? t.adminVerifiedBadge : t.subAdminVerifiedBadge}
                                            testId={`user-verified-badge-${entry.user.uid}`}
                                          />
                                        )}
                                        {isVerifiedAdmin && (
                                          <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 whitespace-nowrap shrink-0">
                                            · {isSelfAdmin ? t.superAdminRoleLabel : t.subAdminRoleLabel}
                                          </span>
                                        )}
                                      </div>
                                      <button
                                        type="button"
                                        data-testid={`copy-uid-${entry.user.uid}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleCopyText(entry.user.uid, entry.user.uid);
                                        }}
                                        title={t.copy}
                                        className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
                                      >
                                        <span className="truncate max-w-[130px]">{entry.user.uid}</span>
                                        {copiedUid === entry.user.uid ? (
                                          <span className="text-emerald-600 dark:text-emerald-400 font-sans font-medium">
                                            {t.copied}
                                          </span>
                                        ) : (
                                          <Copy className="w-3 h-3" aria-hidden="true" />
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="font-mono text-slate-800 dark:text-slate-200 truncate max-w-[230px]">
                                    {entry.user.email}
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                    {entry.user.phone || '—'}
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-right">
                                  <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                    {entry.totalFiles} / {entry.totalFolders}
                                  </div>
                                  {entry.lockedFiles + entry.lockedFolders > 0 && (
                                    <div className="text-[11px] font-mono tabular-nums text-amber-600 dark:text-amber-400">
                                      {entry.lockedFiles + entry.lockedFolders} {t.adminLockedShort}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-right">
                                  <div className="inline-flex flex-col items-end gap-1.5 min-w-[110px]">
                                    <span className="font-mono tabular-nums font-semibold text-violet-700 dark:text-violet-300">
                                      {entry.storageLabel}
                                    </span>
                                    <div className="w-24 h-1 rounded-full bg-slate-200 dark:bg-[#090B10] overflow-hidden">
                                      <div
                                        className="h-full bg-[#7C3AED]"
                                        style={{
                                          width: `${entry.totalBytes > 0 ? Math.max(6, relativePct) : 0}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4">
                                  {isBanned ? (
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-red-600 dark:text-red-400">
                                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>{t.adminFilterBanned}</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>{t.adminFilterActive}</span>
                                    </span>
                                  )}
                                </td>
                                <td
                                  className="py-3.5 px-4 text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      data-testid={`admin-inspect-user-${entry.user.uid}`}
                                      onClick={() => handleInspectFullWorkspace(entry.user.uid)}
                                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] hover:bg-slate-100 dark:hover:bg-[#1C2333] text-slate-800 dark:text-slate-100 font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      {t.adminInspectBtn}
                                    </button>
                                    {canToggleSubAdmin && (
                                      <button
                                        type="button"
                                        data-testid={`admin-subadmin-toggle-${entry.user.uid}`}
                                        onClick={() => {
                                          setSubAdminActionError(null);
                                          setSubAdminConfirmTarget({
                                            user: entry.user,
                                            nextSubAdmin: !entry.user.isSubAdmin,
                                          });
                                        }}
                                        className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                          entry.user.isSubAdmin
                                            ? 'border border-amber-300 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                                            : 'border border-sky-300 dark:border-sky-500/35 bg-sky-50 dark:bg-sky-500/10 hover:bg-sky-100 dark:hover:bg-sky-500/20 text-sky-700 dark:text-sky-300'
                                        }`}
                                      >
                                        {entry.user.isSubAdmin
                                          ? t.revokeSubAdminBtn
                                          : t.makeSubAdminBtn}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      data-testid={`admin-ban-toggle-${entry.user.uid}`}
                                      disabled={!canBan}
                                      onClick={() => {
                                        setBanActionError(null);
                                        setBanConfirmTarget({
                                          users: [entry.user],
                                          nextBanned: !isBanned,
                                        });
                                      }}
                                      className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                                        !canBan
                                          ? 'border border-slate-200 dark:border-[#1D2433] bg-slate-100 dark:bg-[#0B0E14] text-slate-400 dark:text-slate-500 cursor-not-allowed'
                                          : isBanned
                                          ? 'border border-emerald-300 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 cursor-pointer'
                                          : 'border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-red-700 dark:text-red-300 cursor-pointer'
                                      }`}
                                    >
                                      {!canBan
                                        ? isSelfAdmin
                                          ? t.adminSelfBadge
                                          : t.subAdminRoleLabel
                                        : isBanned
                                        ? t.adminUnbanBtn
                                        : t.adminBanBtn}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Compact Rows */}
                    <div className="md:hidden divide-y divide-slate-200 dark:divide-[#1D2433]">
                      {filteredDirectory.map((entry) => {
                        const isSelfAdmin = isDeveloperAdminEmail(entry.user.email);
                        const isVerifiedAdmin = isAdminUser(entry.user);
                        const isBanned = Boolean(entry.user.isBanned);
                        const canBan = canBanTargetUser(actorProfile, entry.user);
                        const canToggleSubAdmin =
                          Boolean(onToggleSubAdmin) &&
                          canManageSubAdminRole(actorProfile, entry.user);
                        const isChecked = selectedUserIds.has(entry.user.uid);
                        const relativePct =
                          maxUserBytes > 0
                            ? Math.round((entry.totalBytes / maxUserBytes) * 100)
                            : 0;
                        return (
                          <div
                            key={entry.user.uid}
                            data-testid={`admin-user-card-${entry.user.uid}`}
                            onClick={() => handleOpenUserDrawer(entry.user.uid)}
                            className={`p-4 space-y-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer ${
                              isChecked ? 'bg-violet-50/70 dark:bg-[#7C3AED]/10' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={() => toggleUserRowSelection(entry.user.uid)}
                                  aria-label={entry.user.username || entry.user.email}
                                  className="mt-1 w-4 h-4 rounded accent-[#7C3AED] cursor-pointer shrink-0"
                                />
                                <UserAvatar
                                  photoURL={entry.user.photoURL}
                                  username={entry.user.username}
                                  email={entry.user.email}
                                  size="sm"
                                  className="mt-0.5"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                      {entry.user.username || 'Unnamed User'}
                                    </p>
                                    {isVerifiedAdmin && (
                                      <AdminVerifiedBadge
                                        size="xs"
                                        title={isSelfAdmin ? t.adminVerifiedBadge : t.subAdminVerifiedBadge}
                                        testId={`mobile-user-verified-badge-${entry.user.uid}`}
                                      />
                                    )}
                                    {isVerifiedAdmin && (
                                      <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 whitespace-nowrap shrink-0">
                                        · {isSelfAdmin ? t.superAdminRoleLabel : t.subAdminRoleLabel}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate">
                                    {entry.user.email}
                                  </p>
                                  <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                                    {entry.user.phone || '—'}
                                  </p>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-sm font-mono tabular-nums font-bold text-violet-700 dark:text-violet-300">
                                  {entry.storageLabel}
                                </p>
                                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {pluralizeFiles(entry.totalFiles)} · {pluralizeFolders(entry.totalFolders)}
                                </p>
                              </div>
                            </div>

                            <div className="h-1 w-full rounded-full bg-slate-200 dark:bg-[#090B10] overflow-hidden">
                              <div
                                className="h-full bg-[#7C3AED]"
                                style={{
                                  width: `${entry.totalBytes > 0 ? Math.max(5, relativePct) : 0}%`,
                                }}
                              />
                            </div>

                            <div
                              className="flex flex-wrap items-center justify-between gap-2 pt-0.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isBanned ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{t.adminFilterBanned}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{t.adminFilterActive}</span>
                                </span>
                              )}

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleInspectFullWorkspace(entry.user.uid)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#141925] text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap"
                                >
                                  {t.adminInspectDataBtn}
                                </button>
                                {canToggleSubAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSubAdminActionError(null);
                                      setSubAdminConfirmTarget({
                                        user: entry.user,
                                        nextSubAdmin: !entry.user.isSubAdmin,
                                      });
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                                      entry.user.isSubAdmin
                                        ? 'border border-amber-300 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300'
                                        : 'border border-sky-300 dark:border-sky-500/35 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300'
                                    }`}
                                  >
                                    {entry.user.isSubAdmin
                                      ? t.revokeSubAdminBtn
                                      : t.makeSubAdminBtn}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={!canBan}
                                  onClick={() => {
                                    setBanActionError(null);
                                    setBanConfirmTarget({
                                      users: [entry.user],
                                      nextBanned: !isBanned,
                                    });
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                                    !canBan
                                      ? 'border border-slate-200 dark:border-[#1D2433] bg-slate-100 dark:bg-[#0B0E14] text-slate-400 dark:text-slate-500 cursor-not-allowed'
                                      : isBanned
                                      ? 'border border-emerald-300 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 cursor-pointer'
                                      : 'border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 cursor-pointer'
                                  }`}
                                >
                                  {!canBan
                                    ? isSelfAdmin
                                      ? t.adminSelfBadge
                                      : t.subAdminRoleLabel
                                    : isBanned
                                    ? t.adminUnbanBtn
                                    : t.adminBanBtn}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Quick User Slide-Over Drawer */}
      {drawerSummary && (
        <div
          className="fixed inset-0 z-40 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={t.adminDrawerTitle}
          data-testid="admin-user-drawer"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setDrawerUserId('')}
          />
          <aside className="relative z-10 w-full max-w-md h-full bg-white dark:bg-[#0F131C] border-l border-slate-200 dark:border-[#1D2433] shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1D2433] flex items-center justify-between gap-3">
              <p className="text-sm font-bold text-slate-900 dark:text-white">{t.adminDrawerTitle}</p>
              <button
                type="button"
                onClick={() => setDrawerUserId('')}
                aria-label={t.close}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#191F2E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {/* Profile Header */}
              <div className="flex items-start gap-3.5">
                <UserAvatar
                  photoURL={drawerSummary.user.photoURL}
                  username={drawerSummary.user.username}
                  email={drawerSummary.user.email}
                  size="lg"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                        @{drawerSummary.user.username || 'user'}
                      </h3>
                      {isAdminUser(drawerSummary.user) && (
                        <AdminVerifiedBadge
                          size="sm"
                          title={
                            isDeveloperAdminEmail(drawerSummary.user.email)
                              ? t.adminVerifiedBadge
                              : t.subAdminVerifiedBadge
                          }
                          testId="drawer-admin-verified-badge"
                        />
                      )}
                      {isAdminUser(drawerSummary.user) && (
                        <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 whitespace-nowrap shrink-0">
                          ·{' '}
                          {isDeveloperAdminEmail(drawerSummary.user.email)
                            ? t.superAdminRoleLabel
                            : t.subAdminRoleLabel}
                        </span>
                      )}
                    </div>
                    {drawerSummary.user.isBanned ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400 shrink-0">
                        <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.adminFilterBanned}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.adminFilterActive}</span>
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-slate-600 dark:text-slate-300 truncate">
                    {drawerSummary.user.email}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {drawerSummary.user.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" aria-hidden="true" />
                        <span>{drawerSummary.user.phone}</span>
                      </span>
                    )}
                    <span>
                      {t.adminDrawerJoinedOn}{' '}
                      {formatShortDate(
                        drawerSummary.user.createdAtMs ||
                          drawerSummary.user.updatedAtMs ||
                          Date.now()
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleInspectFullWorkspace(drawerSummary.user.uid)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-semibold cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.adminDrawerOpenWorkspace}</span>
                </button>
                {onToggleSubAdmin && canManageSubAdminRole(actorProfile, drawerSummary.user) && (
                  <button
                    type="button"
                    data-testid="drawer-subadmin-toggle"
                    onClick={() => {
                      setSubAdminActionError(null);
                      setSubAdminConfirmTarget({
                        user: drawerSummary.user,
                        nextSubAdmin: !drawerSummary.user.isSubAdmin,
                      });
                    }}
                    className={`px-3 py-2 rounded-lg font-semibold cursor-pointer whitespace-nowrap ${
                      drawerSummary.user.isSubAdmin
                        ? 'border border-amber-300 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300'
                        : 'border border-sky-300 dark:border-sky-500/35 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    {drawerSummary.user.isSubAdmin
                      ? t.revokeSubAdminBtn
                      : t.makeSubAdminBtn}
                  </button>
                )}
                <button
                  type="button"
                  disabled={!canBanTargetUser(actorProfile, drawerSummary.user)}
                  onClick={() => {
                    setBanActionError(null);
                    setBanConfirmTarget({
                      users: [drawerSummary.user],
                      nextBanned: !drawerSummary.user.isBanned,
                    });
                  }}
                  className={`px-3.5 py-2 rounded-lg font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap ${
                    drawerSummary.user.isBanned
                      ? 'border border-emerald-300 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300'
                  }`}
                >
                  {!canBanTargetUser(actorProfile, drawerSummary.user)
                    ? isDeveloperAdminEmail(drawerSummary.user.email)
                      ? t.adminSelfBadge
                      : t.subAdminRoleLabel
                    : drawerSummary.user.isBanned
                    ? t.adminUnbanBtn
                    : t.adminBanBtn}
                </button>
              </div>

              {/* Storage Breakdown */}
              <div className="pt-4 border-t border-slate-200 dark:border-[#1D2433] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {t.adminDrawerStorageSplit}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-violet-700 dark:text-violet-300">
                    {drawerSummary.storageLabel}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#090B10] border border-slate-200 dark:border-[#1D2433]">
                    <p className="text-[10px] text-slate-500">{t.adminDriveLabel}</p>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                      {drawerFileCounts.drive}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#090B10] border border-slate-200 dark:border-[#1D2433]">
                    <p className="text-[10px] text-amber-600 dark:text-amber-400">{t.adminLockerLabel}</p>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                      {drawerFileCounts.locker}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#090B10] border border-slate-200 dark:border-[#1D2433]">
                    <p className="text-[10px] text-red-600 dark:text-red-400">{t.adminTrashLabel}</p>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                      {drawerFileCounts.trash}
                    </p>
                  </div>
                </div>
              </div>

              {/* Recent Files */}
              <div className="pt-4 border-t border-slate-200 dark:border-[#1D2433] space-y-2.5">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {t.adminDrawerRecentFiles}
                </p>
                {drawerRecentFiles.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400 py-4">{t.adminDrawerNoFiles}</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-[#1D2433] border border-slate-200 dark:border-[#1D2433] rounded-xl overflow-hidden">
                    {drawerRecentFiles.map((file) => (
                      <div
                        key={file.id}
                        className="px-3 py-2.5 flex items-center justify-between gap-2.5 bg-white dark:bg-[#0C0F16]"
                      >
                        <button
                          type="button"
                          onClick={() => onPreviewFile(file)}
                          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer flex-1"
                        >
                          <FileThumbnailBox file={file} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="font-medium text-slate-900 dark:text-white truncate">
                                {file.name}
                              </p>
                              {isUserPurgedFile(file) && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 text-[9px] font-semibold shrink-0">
                                  {t.adminUserPurgedBadge}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {formatFileSize(file.sizeBytes)} · {formatShortDate(file.updatedAtMs)}
                            </p>
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPreviewFile(file)}
                            aria-label={t.preview}
                            className="p-1.5 rounded-md text-slate-500 hover:text-violet-700 dark:hover:text-violet-300 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {onRestoreFiles && isAdminTrashFile(file) && (
                            <button
                              type="button"
                              onClick={() => {
                                setRestoreActionError(null);
                                setRestoreConfirmTarget([file]);
                              }}
                              aria-label={t.adminRestoreToUserBtn}
                              title={t.adminRestoreToUserBtn}
                              className="p-1.5 rounded-md text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteFiles && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteActionError(null);
                                setDeleteConfirmTarget({ files: [file], isTrashPurge: false });
                              }}
                              aria-label={t.deleteForever}
                              className="p-1.5 rounded-md text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Ctrl+K Command Palette */}
      {commandOpen && (
        <div
          data-testid="admin-command-palette"
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={t.adminCmdTitle}
          onClick={() => setCommandOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-[#232B3D] bg-white dark:bg-[#0F131C] shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1D2433] flex items-center gap-2.5">
              <Search className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <input
                ref={commandInputRef}
                type="text"
                value={commandQuery}
                onChange={(e) => {
                  setCommandQuery(e.target.value);
                  setCommandCursor(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setCommandCursor((curr) =>
                      commandEntries.length ? (curr + 1) % commandEntries.length : 0
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setCommandCursor((curr) =>
                      commandEntries.length
                        ? (curr - 1 + commandEntries.length) % commandEntries.length
                        : 0
                    );
                  } else if (e.key === 'Enter' && commandEntries[commandCursor]) {
                    e.preventDefault();
                    commandEntries[commandCursor].run();
                    setCommandOpen(false);
                  }
                }}
                placeholder={t.adminCommandPlaceholder}
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-[#2B3448] text-slate-500 cursor-pointer"
              >
                ESC
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-[#19202E]">
              {commandEntries.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t.adminCmdEmpty}
                </div>
              ) : (
                commandEntries.map((entry, idx) => (
                  <button
                    key={entry.id}
                    type="button"
                    onMouseEnter={() => setCommandCursor(idx)}
                    onClick={() => {
                      entry.run();
                      setCommandOpen(false);
                    }}
                    className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left text-xs transition-colors cursor-pointer ${
                      idx === commandCursor
                        ? 'bg-violet-50 dark:bg-[#171D2B] text-violet-950 dark:text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{entry.title}</p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {entry.section} · {entry.subtitle}
                      </p>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {actionConfirmModals}
    </div>
  );
}
