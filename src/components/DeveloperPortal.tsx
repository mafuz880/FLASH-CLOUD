import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Clock,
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
  Lock,
  LogOut,
  Mail,
  Menu,
  Music,
  Palette,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  User as UserIcon,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatSelectedCount, LanguageToggle, localizeLockerPinError, useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../theme/ThemeContext';
import type {
  AdminConsoleTab,
  AdminUserFilter,
  AdminUserSort,
  AdminUserSummary,
  CloudFile,
  CloudFolder,
  FileCategory,
  NavSection,
  UserProfile,
} from '../types/cloud';
import {
  SCHEMA_LIMITS,
  USER_DELETED_MIGRATION_SQL,
  buildAdminActivityFeed,
  buildAdminUsersCsv,
  buildGalleryThumbnailUrl,
  buildRecentUploaders,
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
  type AppTheme,
} from '../utils/cloudLogic';
import type { LiveSupabaseHealthReport } from '../lib/supabase';
import {
  AdminVerifiedBadge,
  CornerUploadWave,
  FlashCloudLogoIcon,
  SidebarBottomWave,
  SidebarTopWave,
} from './BrandMark';
import { InspectUserWorkspace } from './InspectUserWorkspace';

type ConsoleTab = AdminConsoleTab;
type AuditScopeFilter = 'all' | 'drive' | 'locker' | 'trash' | 'image' | 'video' | 'document';
type ActivityFilter = 'all' | 'uploads' | 'users' | 'locker' | 'moderation';

export interface DeveloperPortalRouteState {
  tab: ConsoleTab;
  drawerUserId: string;
  inspectingUserId: string;
  inspectSection: NavSection;
  inspectFolderId: string;
  returnTab: ConsoleTab;
}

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
  routeState?: DeveloperPortalRouteState;
  onRouteChange?: (next: DeveloperPortalRouteState) => void;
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
      className={`${sizeClass} rounded-full overflow-hidden shrink-0 bg-[#DDD6FE] ring-2 ring-[#6D38E8]/35 text-[#4C1D95] ecube:bg-[#EAEAF2] ecube:ring-[#0C0C14]/25 ecube:text-[#0C0C14] font-bold flex items-center justify-center ${className}`}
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
  if (isAdminTrashFile(file)) return <Trash2 className={`${className} text-red-500 ecube:text-red-600`} aria-hidden="true" />;
  if (file.isLocked) return <Lock className={`${className} text-amber-500 ecube:text-amber-600`} aria-hidden="true" />;
  if (file.category === 'image') return <ImageIcon className={`${className} text-[#5423B8] ecube:text-[#0C0C14]`} aria-hidden="true" />;
  if (file.category === 'video') return <Film className={`${className} text-indigo-600 ecube:text-indigo-700`} aria-hidden="true" />;
  if (file.category === 'audio') return <Music className={`${className} text-emerald-600 ecube:text-emerald-700`} aria-hidden="true" />;
  if (file.category === 'document') return <FileText className={`${className} text-sky-600 ecube:text-sky-700`} aria-hidden="true" />;
  return <FileIcon className={`${className} text-slate-500 ecube:text-[#4A4A58]`} aria-hidden="true" />;
}

function FileThumbnailBox({ file }: { file: CloudFile }) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = !imgFailed ? getImageThumbSrc(file) : null;

  return (
    <div className="w-9 h-9 rounded-xl bg-[#F5F1FF] border border-[#E6DDFC] ecube:bg-[#F7F7FA] ecube:border-[#DCDCE6] flex items-center justify-center overflow-hidden shrink-0 p-0.5">
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full rounded-[7px] object-contain"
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
}: {
  driveBytes: number;
  lockerBytes: number;
  trashBytes: number;
  totalBytes: number;
  totalLabel: string;
  totalUsedCaption: string;
}) {
  const { isEcube } = useTheme();
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    if (totalBytes <= 0) return [];
    const items = [
      { id: 'drive', bytes: driveBytes, color: isEcube ? '#0C0C14' : '#5423B8' },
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
  }, [driveBytes, lockerBytes, trashBytes, totalBytes, circumference, isEcube]);

  return (
    <div className="relative w-40 h-40 shrink-0 mx-auto sm:mx-0">
      <svg viewBox="0 0 144 144" className="w-full h-full -rotate-90" aria-hidden="true">
        <circle
          cx="72"
          cy="72"
          r={radius}
          fill="none"
          stroke={isEcube ? '#DCDCE6' : '#EDE7FD'}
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
        <span className="text-[11px] font-medium text-slate-500 ecube:text-[#4A4A58]">
          {totalUsedCaption}
        </span>
        <span className="text-base font-bold font-mono tabular-nums text-[#1E1B4B] ecube:text-[#0C0C14] leading-tight mt-0.5">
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
  onClose,
  onSave,
}: {
  open: boolean;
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
          <span className="text-[11px] font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
            {label}
          </span>
          <span className="text-[11px] font-mono font-semibold text-[#5423B8] ecube:text-[#4A4A58] tabular-nums">
            {chars.length}/{maxLen}
          </span>
        </div>
        <div
          role="group"
          aria-label={label}
          data-testid={`admin-pin-field-${key}`}
          onClick={() => setActiveField(key)}
          className={`flex items-center gap-1.5 p-1.5 rounded-2xl border transition-colors cursor-pointer ${
            isFocused
              ? 'border-[#5423B8] bg-[#FAF8FF] ring-2 ring-[#5423B8]/15 ecube:border-[#0C0C14] ecube:bg-[#F7F7FA] ecube:ring-[#0C0C14]/15'
              : 'border-[#E6DDFC] bg-white hover:bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#F7F7FA]'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0 ml-1" aria-hidden="true" />
          <div className="flex-1 grid grid-cols-6 gap-1">
            {Array.from({ length: maxLen }).map((_, idx) => {
              const ch = chars[idx];
              const isCursor = isFocused && idx === chars.length;
              return (
                <div
                  key={idx}
                  className={`h-8 rounded-lg border flex items-center justify-center text-xs font-bold select-none ${
                    ch
                      ? 'border-[#C4B5FD] bg-white text-[#1E1B4B] ecube:border-[#0C0C14]/45 ecube:bg-white ecube:text-[#0C0C14]'
                      : isCursor
                      ? 'border-[#5423B8] bg-[#EDE7FD]/70 ecube:border-[#0C0C14] ecube:bg-[#EAEAF2] ecube:text-[#0C0C14]'
                      : 'border-[#EDE7FD] bg-white/80 text-slate-300 ecube:border-[#DCDCE6] ecube:bg-[#F3F3F7] ecube:text-[#8E8E9E]'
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
              className="p-1 rounded-lg text-slate-500 hover:text-[#5423B8] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14] cursor-pointer shrink-0"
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/45 ecube:bg-[#0C0C14]/45 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-admin-pin-title"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitPinRotation();
        }}
        className="w-full max-w-md rounded-3xl border border-[#DFD5FA] bg-white shadow-[0_24px_64px_rgba(84,35,184,0.22)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_24px_64px_rgba(12,12,20,0.18)] overflow-hidden flex flex-col max-h-[94vh]"
      >
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#5423B8] to-[#7C3AED] text-white ecube:bg-none ecube:bg-[#F7F7FA] ecube:border-b ecube:border-[#E2E2EC] ecube:text-[#0C0C14] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 text-white ecube:text-[#0C0C14] shrink-0" aria-hidden="true" />
            <h2
              id="change-admin-pin-title"
              className="text-sm font-bold text-white ecube:text-[#0C0C14] truncate"
            >
              {t.changeAdminPinTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={t.close}
            className="p-1.5 rounded-full text-white/85 hover:text-white hover:bg-white/15 ecube:text-[#0C0C14]/80 ecube:hover:text-[#0C0C14] ecube:hover:bg-[#EAEAF2] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto">
          <p className="text-xs text-slate-600 ecube:text-[#4A4A58] leading-relaxed">
            {t.changeAdminPinDesc}
          </p>

          {renderField('current', currentPin, t.currentAdminPinLabel, true)}
          {renderField('new', newPin, t.newAdminPinLabel)}
          {renderField('confirm', confirmNewPin, t.confirmNewAdminPinLabel)}

          {errorMsg && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:text-[#0C0C14]"
            >
              {errorMsg}
            </p>
          )}

          {/* Compact 6-char Keypad */}
          <div
            data-testid="admin-pin-keypad"
            className="rounded-2xl border border-[#E6DDFC] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-[#F3F3F7] p-2.5 space-y-1.5 select-none"
          >
            <div className="flex items-center justify-between px-1 pb-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#5423B8] ecube:text-[#0C0C14]">
                {t.keypadBrand}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleClearActive}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-[#5423B8] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.clearBtn}</span>
              </button>
            </div>

            {keypadMode === 'num' ? (
              <div className="grid grid-cols-5 gap-1.5">
                <div className="row-span-3 rounded-xl bg-[#5423B8] text-white ecube:bg-[#EAEAF2] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] flex flex-col justify-between py-0.5 px-0.5">
                  {PIN_SIDE_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      disabled={busy}
                      onClick={() => handleAppendChar(sym)}
                      className="flex-1 w-full rounded-lg text-xs font-bold hover:bg-white/20 ecube:hover:bg-[#DDDDE8] cursor-pointer"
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
                    className="h-9 rounded-xl border border-[#E6DDFC] bg-white text-sm font-bold text-[#1E1B4B] hover:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:border-[#0C0C14] cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAppendChar('%')}
                  className="h-9 rounded-xl border border-[#E6DDFC] bg-white text-xs font-bold text-[#312E81] hover:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:border-[#0C0C14] cursor-pointer"
                >
                  %
                </button>
                {PIN_NUM_ROWS[1].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={busy}
                    onClick={() => handleAppendChar(d)}
                    className="h-9 rounded-xl border border-[#E6DDFC] bg-white text-sm font-bold text-[#1E1B4B] hover:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:border-[#0C0C14] cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleAppendChar('@')}
                  className="h-9 rounded-xl border border-[#E6DDFC] bg-white text-xs font-bold text-[#312E81] hover:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:border-[#0C0C14] cursor-pointer"
                >
                  @
                </button>
                {PIN_NUM_ROWS[2].map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={busy}
                    onClick={() => handleAppendChar(d)}
                    className="h-9 rounded-xl border border-[#E6DDFC] bg-white text-sm font-bold text-[#1E1B4B] hover:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:border-[#0C0C14] cursor-pointer"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleBackspace}
                  aria-label="Backspace"
                  className="h-9 rounded-xl border border-[#E6DDFC] bg-white text-[#5423B8] flex items-center justify-center hover:bg-[#EFEAFF] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:bg-[#EAEAF2] cursor-pointer"
                >
                  <Delete className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setKeypadMode('abc')}
                  className="h-9 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-bold cursor-pointer"
                >
                  ABC
                </button>
                {['!', '0', '_', '.'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    disabled={busy}
                    onClick={() => handleAppendChar(k)}
                    className="h-9 rounded-xl border border-[#E6DDFC] bg-white text-sm font-bold text-[#1E1B4B] hover:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:border-[#0C0C14] cursor-pointer"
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
                        className="h-8 rounded-lg border border-[#E6DDFC] bg-white text-xs font-bold text-[#1E1B4B] hover:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:border-[#0C0C14] cursor-pointer"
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
                        className="h-8 rounded-lg border border-[#E6DDFC] bg-white text-xs font-bold text-[#1E1B4B] hover:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:border-[#0C0C14] cursor-pointer"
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
                    className={`col-span-2 h-8 rounded-lg text-[11px] font-bold cursor-pointer ${
                      shiftActive
                        ? 'bg-[#5423B8] text-white ecube:bg-[#EAEAF2] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14]'
                        : 'border border-[#E6DDFC] bg-white text-[#312E81] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14]'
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
                        className="h-8 rounded-lg border border-[#E6DDFC] bg-white text-xs font-bold text-[#1E1B4B] hover:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:border-[#0C0C14] cursor-pointer"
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
                    className="h-8 rounded-lg border border-[#E6DDFC] bg-white text-[#5423B8] flex items-center justify-center hover:bg-[#EFEAFF] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:bg-[#EAEAF2] cursor-pointer"
                  >
                    <Delete className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setKeypadMode('num')}
                    className="h-8 rounded-lg bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-[11px] font-bold cursor-pointer"
                  >
                    123
                  </button>
                  {['!', '@', '#', '.'].map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      disabled={busy}
                      onClick={() => handleAppendChar(sym)}
                      className="h-8 rounded-lg border border-[#E6DDFC] bg-white text-xs font-bold text-[#1E1B4B] hover:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:border-[#0C0C14] cursor-pointer"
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
              className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F7F4FF] text-xs font-semibold text-slate-700 ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#F7F7FA] ecube:text-[#0C0C14] cursor-pointer disabled:opacity-50"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              data-testid="save-admin-pin-btn"
              disabled={busy}
              className="px-5 py-2 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50 whitespace-nowrap"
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
  routeState,
  onRouteChange,
}: DeveloperPortalProps) {
  const { lang, setLang, t } = useLanguage();
  const { theme: activeTheme, isEcube, setTheme } = useTheme();
  const [internalTab, setInternalTab] = useState<ConsoleTab>('users');
  const [internalDrawerUserId, setInternalDrawerUserId] = useState('');
  const [internalInspectingUserId, setInternalInspectingUserId] = useState('');
  const [internalInspectSection, setInternalInspectSection] = useState<NavSection>('gallery');
  const [internalInspectFolderId, setInternalInspectFolderId] = useState('');
  const [internalReturnTab, setInternalReturnTab] = useState<ConsoleTab>('users');

  const activeTab = routeState?.tab ?? internalTab;
  const drawerUserId = routeState?.drawerUserId ?? internalDrawerUserId;
  const inspectingUserId = routeState?.inspectingUserId ?? internalInspectingUserId;
  const inspectSection = routeState?.inspectSection ?? internalInspectSection;
  const inspectFolderId = routeState?.inspectFolderId ?? internalInspectFolderId;
  const returnTab = routeState?.returnTab ?? internalReturnTab;

  const commitAdminRoute = useCallback(
    (patch: Partial<DeveloperPortalRouteState>) => {
      const next: DeveloperPortalRouteState = {
        tab: patch.tab ?? activeTab,
        drawerUserId: patch.drawerUserId ?? drawerUserId,
        inspectingUserId: patch.inspectingUserId ?? inspectingUserId,
        inspectSection: patch.inspectSection ?? inspectSection,
        inspectFolderId: patch.inspectFolderId ?? inspectFolderId,
        returnTab: patch.returnTab ?? returnTab,
      };
      if (!routeState) {
        setInternalTab(next.tab);
        setInternalDrawerUserId(next.drawerUserId);
        setInternalInspectingUserId(next.inspectingUserId);
        setInternalInspectSection(next.inspectSection);
        setInternalInspectFolderId(next.inspectFolderId);
        setInternalReturnTab(next.returnTab);
      }
      onRouteChange?.(next);
    },
    [
      activeTab,
      drawerUserId,
      inspectingUserId,
      inspectSection,
      inspectFolderId,
      returnTab,
      routeState,
      onRouteChange,
    ]
  );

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

  // Storage Analytics window & hover readout
  const [growthWindowDays, setGrowthWindowDays] = useState<7 | 14 | 30>(14);
  const [hoveredDayKey, setHoveredDayKey] = useState<string>('');

  // Live Activity filter
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');

  // All Files Audit & Cleanup
  const [auditSearch, setAuditSearch] = useState('');
  const [auditScope, setAuditScope] = useState<AuditScopeFilter>('all');
  const [trashSubFilter, setTrashSubFilter] = useState<'all' | 'purged'>('all');
  const [auditSelectionMode, setAuditSelectionMode] = useState(false);
  const [auditDownloadBusy, setAuditDownloadBusy] = useState(false);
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
          commitAdminRoute({ drawerUserId: '' });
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
    commitAdminRoute,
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

  const recentUploaders = useMemo(
    () => buildRecentUploaders(users, files, 4),
    [users, files]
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
    commitAdminRoute({ drawerUserId: uid });
    setMobileMenuOpen(false);
  };

  const handleInspectFullWorkspace = (uid: string) => {
    commitAdminRoute({
      drawerUserId: '',
      inspectingUserId: uid,
      inspectSection: 'gallery',
      inspectFolderId: '',
      returnTab: activeTab,
    });
    setMobileMenuOpen(false);
  };

  const handleSwitchConsoleTab = (tab: ConsoleTab) => {
    commitAdminRoute({
      tab,
      inspectingUserId: '',
      drawerUserId: '',
    });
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

  const clearAuditFileSelection = useCallback(() => {
    setAuditSelectionMode(false);
    setSelectedFileIds(new Set());
  }, []);

  const toggleFileRowSelection = (fileId: string) => {
    setAuditSelectionMode(true);
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  };

  const toggleAllAuditedFiles = () => {
    setAuditSelectionMode(true);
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

  const handleAuditBulkDownload = async () => {
    if (selectedAuditedFiles.length === 0 || auditDownloadBusy) return;
    setAuditDownloadBusy(true);
    try {
      for (let i = 0; i < selectedAuditedFiles.length; i += 1) {
        const file = selectedAuditedFiles[i];
        const url = getFileDownloadUrl(file);
        if (!url) continue;
        const link = document.createElement('a');
        link.href = url;
        link.download = file.name;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        if (i < selectedAuditedFiles.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
    } finally {
      setAuditDownloadBusy(false);
    }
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
    { id: 'image', label: lang === 'bn' ? 'ছবি ও ইমেজ' : 'Photos & Images', barClass: 'bg-violet-500 ecube:bg-[#0C0C14]' },
    { id: 'video', label: lang === 'bn' ? 'ভিডিও' : 'Videos', barClass: 'bg-indigo-500 ecube:bg-[#4A4A58]' },
    { id: 'document', label: lang === 'bn' ? 'ডকুমেন্ট' : 'Documents', barClass: 'bg-sky-500 ecube:bg-sky-600' },
    { id: 'audio', label: lang === 'bn' ? 'অডিও' : 'Audio', barClass: 'bg-emerald-500 ecube:bg-emerald-600' },
    { id: 'other', label: lang === 'bn' ? 'অন্যান্য ফাইল' : 'Archives & Other', barClass: 'bg-slate-400 ecube:bg-slate-400' },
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
          tone: 'text-emerald-600 ecube:text-emerald-700',
        };
      case 'sub_admin_promoted':
        return {
          label: t.adminEventSubAdminPromoted,
          icon: ShieldCheck,
          tone: 'text-sky-600 ecube:text-sky-700',
        };
      case 'user_banned':
        return {
          label: t.adminEventBanned,
          icon: Ban,
          tone: 'text-red-600 ecube:text-red-600',
        };
      case 'file_user_purged':
        return {
          label: t.adminEventUserPurged,
          icon: ShieldAlert,
          tone: 'text-red-600 ecube:text-red-600',
        };
      case 'file_trashed':
        return {
          label: t.adminEventTrashed,
          icon: Trash2,
          tone: 'text-amber-600 ecube:text-amber-700',
        };
      case 'locker_secured':
        return {
          label: t.adminEventLocker,
          icon: Lock,
          tone: 'text-[#5423B8] ecube:text-[#0C0C14]',
        };
      case 'file_uploaded':
      default:
        return {
          label: t.adminEventUploaded,
          icon: Sparkles,
          tone: 'text-[#5423B8] ecube:text-[#0C0C14]',
        };
    }
  };

  const actionConfirmModals = (
    <>
      {/* Ban / Unban Confirmation Modal (supports single & bulk targets) */}
      {banConfirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/45 ecube:bg-[#0C0C14]/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-ban-modal-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[#DFD5FA] bg-white shadow-[0_24px_60px_rgba(84,35,184,0.22)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_24px_60px_rgba(12,12,20,0.18)] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                  banConfirmTarget.nextBanned
                    ? 'bg-red-50 text-red-600 border border-red-200 ecube:bg-red-50 ecube:border-red-600/35 ecube:text-red-600'
                    : 'bg-emerald-50 text-emerald-600 border border-emerald-200 ecube:bg-emerald-50 ecube:border-emerald-600/35 ecube:text-emerald-700'
                }`}
              >
                <ShieldAlert className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <h3 id="admin-ban-modal-title" className="text-base font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                {banConfirmTarget.users.length === 1
                  ? `${banConfirmTarget.nextBanned ? t.adminBanBtn : t.adminUnbanBtn} @${
                      banConfirmTarget.users[0].username
                    }?`
                  : `${banConfirmTarget.nextBanned ? t.adminBulkBan : t.adminBulkUnban} (${
                      banConfirmTarget.users.length
                    })?`}
              </h3>
            </div>

            <p className="text-xs text-slate-600 ecube:text-[#4A4A58] leading-relaxed">
              {banConfirmTarget.users.length === 1
                ? banConfirmTarget.users[0].email
                : banConfirmTarget.users.map((u) => `@${u.username || u.email}`).join(', ')}
            </p>

            {banActionError && (
              <p
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:text-[#0C0C14]"
              >
                {banActionError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={banBusy}
                onClick={() => setBanConfirmTarget(null)}
                className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] text-xs font-semibold text-[#1E1B4B] hover:bg-[#EFEAFF] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:bg-[#F7F7FA] cursor-pointer disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-ban-action"
                disabled={banBusy}
                onClick={() => void handleConfirmBan()}
                className={`px-4 py-2 rounded-full text-xs font-semibold text-white cursor-pointer disabled:opacity-50 ${
                  banConfirmTarget.nextBanned
                    ? 'bg-red-600 hover:bg-red-500 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border ecube:border-red-600/35 ecube:text-[#0C0C14]'
                    : 'bg-emerald-600 hover:bg-emerald-500 ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:border ecube:border-emerald-600/35 ecube:text-[#0C0C14]'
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/45 ecube:bg-[#0C0C14]/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-delete-modal-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[#DFD5FA] bg-white shadow-[0_24px_60px_rgba(84,35,184,0.22)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_24px_60px_rgba(12,12,20,0.18)] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-red-50 border border-red-200 text-red-600 ecube:bg-red-50 ecube:border-red-600/35 ecube:text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <h3 id="admin-delete-modal-title" className="text-base font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                {deleteConfirmTarget.isTrashPurge
                  ? t.adminConfirmCleanTrashTitle
                  : t.adminConfirmDeleteFilesTitle}
              </h3>
            </div>

            <div className="text-xs text-slate-600 ecube:text-[#4A4A58] space-y-2 leading-relaxed">
              <p>
                {deleteConfirmTarget.isTrashPurge
                  ? t.adminConfirmCleanTrashDesc
                  : t.adminConfirmDeleteSingleDesc}
              </p>
              <p className="font-mono tabular-nums font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
                {pluralizeFiles(deleteConfirmTarget.files.length)} ·{' '}
                {formatFileSize(
                  deleteConfirmTarget.files.reduce((acc, f) => acc + (f.sizeBytes || 0), 0)
                )}
              </p>
            </div>

            {deleteActionError && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:text-[#0C0C14] space-y-2"
              >
                <p>{deleteActionError}</p>
                {isSchemaOrRlsErrorMessage(deleteActionError) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyMigrationSql()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-red-200 bg-white text-[11px] font-semibold text-red-700 ecube:border-red-600/35 ecube:bg-white ecube:text-[#0C0C14] cursor-pointer whitespace-nowrap"
                    >
                      {migrationSqlCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{migrationSqlCopied ? t.copied : t.copyMigrationSqlBtn}</span>
                    </button>
                    {onOpenSetupGuide && (
                      <button
                        type="button"
                        onClick={onOpenSetupGuide}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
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
                className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] text-xs font-semibold text-[#1E1B4B] hover:bg-[#EFEAFF] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:bg-[#F7F7FA] cursor-pointer disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-admin-delete-files"
                disabled={deleteBusy}
                onClick={() => void handleConfirmDeleteFiles()}
                className="px-4 py-2 rounded-full bg-red-600 hover:bg-red-500 text-xs font-semibold text-white ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border ecube:border-red-600/35 ecube:text-[#0C0C14] cursor-pointer disabled:opacity-50"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/45 ecube:bg-[#0C0C14]/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-restore-modal-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[#DFD5FA] bg-white shadow-[0_24px_60px_rgba(84,35,184,0.22)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_24px_60px_rgba(12,12,20,0.18)] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 ecube:bg-emerald-50 ecube:border-emerald-600/35 ecube:text-emerald-700 flex items-center justify-center shrink-0">
                <RotateCcw className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <h3 id="admin-restore-modal-title" className="text-base font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                {t.adminRestoreToUserBtn}
              </h3>
            </div>

            <div className="text-xs text-slate-600 ecube:text-[#4A4A58] space-y-2 leading-relaxed">
              <p className="truncate font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
                {restoreConfirmTarget.length === 1
                  ? restoreConfirmTarget[0].name
                  : pluralizeFiles(restoreConfirmTarget.length)}
              </p>
              <p className="font-mono tabular-nums font-semibold text-emerald-700 ecube:text-[#0C0C14]">
                {pluralizeFiles(restoreConfirmTarget.length)} ·{' '}
                {formatFileSize(
                  restoreConfirmTarget.reduce((acc, f) => acc + (f.sizeBytes || 0), 0)
                )}
              </p>
            </div>

            {restoreActionError && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:text-[#0C0C14] space-y-2"
              >
                <p>{restoreActionError}</p>
                {isSchemaOrRlsErrorMessage(restoreActionError) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyMigrationSql()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-red-200 bg-white text-[11px] font-semibold text-red-700 ecube:border-red-600/35 ecube:bg-white ecube:text-[#0C0C14] cursor-pointer whitespace-nowrap"
                    >
                      {migrationSqlCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{migrationSqlCopied ? t.copied : t.copyMigrationSqlBtn}</span>
                    </button>
                    {onOpenSetupGuide && (
                      <button
                        type="button"
                        onClick={onOpenSetupGuide}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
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
                className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] text-xs font-semibold text-[#1E1B4B] hover:bg-[#EFEAFF] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:bg-[#F7F7FA] cursor-pointer disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-admin-restore-files"
                disabled={restoreBusy}
                onClick={() => void handleConfirmRestoreFiles()}
                className="px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:border ecube:border-emerald-600/35 ecube:text-[#0C0C14] cursor-pointer disabled:opacity-50"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/45 ecube:bg-[#0C0C14]/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-subadmin-modal-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[#DFD5FA] bg-white shadow-[0_24px_60px_rgba(84,35,184,0.22)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_24px_60px_rgba(12,12,20,0.18)] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                  subAdminConfirmTarget.nextSubAdmin
                    ? 'bg-[#EDE7FD] text-[#5423B8] border border-[#DFD5FA] ecube:bg-[#EAEAF2] ecube:border-[#0C0C14]/25 ecube:text-[#0C0C14]'
                    : 'bg-amber-50 text-amber-600 border border-amber-200 ecube:bg-amber-50 ecube:border-amber-600/35 ecube:text-amber-700'
                }`}
              >
                {subAdminConfirmTarget.nextSubAdmin ? (
                  <UserCheck className="w-4.5 h-4.5" aria-hidden="true" />
                ) : (
                  <UserMinus className="w-4.5 h-4.5" aria-hidden="true" />
                )}
              </div>
              <h3 id="admin-subadmin-modal-title" className="text-base font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                {subAdminConfirmTarget.nextSubAdmin
                  ? t.confirmMakeSubAdminTitle
                  : t.confirmRevokeSubAdminTitle}{' '}
                @{subAdminConfirmTarget.user.username || 'user'}?
              </h3>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600 ecube:text-[#4A4A58] leading-relaxed">
              <p className="font-mono text-[#5423B8] ecube:text-[#0C0C14] truncate">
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
                className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:text-[#0C0C14] space-y-2"
              >
                <p>{subAdminActionError}</p>
                {isSchemaOrRlsErrorMessage(subAdminActionError) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyMigrationSql()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-red-200 bg-white text-[11px] font-semibold text-red-700 ecube:border-red-600/35 ecube:bg-white ecube:text-[#0C0C14] cursor-pointer whitespace-nowrap"
                    >
                      {migrationSqlCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{migrationSqlCopied ? t.copied : t.copyMigrationSqlBtn}</span>
                    </button>
                    {onOpenSetupGuide && (
                      <button
                        type="button"
                        onClick={onOpenSetupGuide}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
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
                className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] text-xs font-semibold text-[#1E1B4B] hover:bg-[#EFEAFF] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:bg-[#F7F7FA] cursor-pointer disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="confirm-subadmin-action"
                disabled={subAdminBusy}
                onClick={() => void handleConfirmSubAdmin()}
                className={`px-4 py-2 rounded-full text-xs font-semibold text-white cursor-pointer disabled:opacity-50 ${
                  subAdminConfirmTarget.nextSubAdmin
                    ? 'bg-gradient-to-r from-[#5B27C9] to-[#4C1D95] hover:from-[#4E1FB6] hover:to-[#3E1582] ecube:bg-none ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14]'
                    : 'bg-amber-600 hover:bg-amber-500 ecube:bg-amber-50 ecube:hover:bg-amber-100 ecube:border ecube:border-amber-600/35 ecube:text-[#0C0C14]'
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

  if (inspectingUserId && !inspectingSummary && loading) {
    return (
      <div className="min-h-screen w-full bg-white ecube:bg-[#F3F3F7] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-xs font-semibold text-[#5423B8] ecube:text-[#0C0C14]">
          <RefreshCw className="w-6 h-6 animate-spin" aria-hidden="true" />
          <span>{t.loadingApp}</span>
        </div>
      </div>
    );
  }

  if (inspectingSummary) {
    return (
      <>
        <InspectUserWorkspace
          user={inspectingSummary.user}
          folders={folders}
          files={files}
          activeSection={inspectSection}
          activeFolderId={inspectFolderId}
          onNavigate={(nextSection, nextFolderId) =>
            commitAdminRoute({
              inspectSection: nextSection,
              inspectFolderId: nextFolderId,
            })
          }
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
          onBulkRestoreFiles={
            onRestoreFiles
              ? (targetFiles) => {
                  setRestoreActionError(null);
                  setRestoreConfirmTarget(targetFiles);
                }
              : undefined
          }
          onBulkDeleteFiles={
            onDeleteFiles
              ? (targetFiles) => {
                  setDeleteActionError(null);
                  setDeleteConfirmTarget({ files: targetFiles, isTrashPurge: false });
                }
              : undefined
          }
          onExitInspect={() =>
            commitAdminRoute({
              inspectingUserId: '',
              inspectSection: 'gallery',
              inspectFolderId: '',
              tab: returnTab,
            })
          }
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

  const selfAccount = users.find((u) => u.email.toLowerCase() === adminEmail.toLowerCase());
  const selfName = selfAccount?.username || actorProfile.username || 'Admin';
  const selfPhotoUrl = adminPhotoUrl || selfAccount?.photoURL || '';
  const selfInitials = getInitials(selfName, adminEmail);

  const sidebarContent = (
    <aside
      aria-label="Admin Console Sidebar"
      className="w-[248px] md:w-[208px] lg:w-[248px] h-full flex flex-col justify-between bg-gradient-to-b from-[#F5F1FF] via-[#FAF8FF] to-[#F1EBFF] border-r border-[#EAE1FF] shadow-[4px_0_24px_rgba(84,35,184,0.06)] ecube:from-[#F2F2F7] ecube:via-[#F7F7FA] ecube:to-[#ECECF3] ecube:border-[#DCDCE6] ecube:shadow-[4px_0_24px_rgba(12,12,20,0.08)] relative overflow-hidden select-none"
    >
      {/* Top Section: Wavy Brand Header + Navigation + Active Inspection + Actions + Language */}
      <div className="flex-1 min-h-0 overflow-y-auto pb-2">
        <div className="relative h-[72px] lg:h-[76px] px-4 flex items-center justify-between text-white ecube:text-[#0C0C14]">
          <SidebarTopWave />
          <div className="relative z-10 flex items-center gap-2 lg:gap-2.5 min-w-0">
            <FlashCloudLogoIcon className="w-6 h-6 lg:w-7 lg:h-7 text-white ecube:text-[#0C0C14] shrink-0" />
            <div className="h-5 w-px bg-white/40 ecube:bg-[#0C0C14]/30 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[14px] lg:text-[15px] font-extrabold tracking-wide uppercase whitespace-nowrap truncate leading-tight">
                {t.brandName}
              </p>
              <p className="text-[10px] font-semibold text-white/80 ecube:text-[#0C0C14]/75 whitespace-nowrap truncate leading-tight">
                {t.adminConsoleSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close console menu"
            className="relative z-10 md:hidden p-2 rounded-full hover:bg-white/20 text-white ecube:text-[#0C0C14] ecube:hover:bg-[#0C0C14]/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="Developer portal navigation" className="mt-4 px-0 space-y-1">
          <p className="px-5 lg:px-6 pb-1 text-[10px] font-bold tracking-wider uppercase text-[#5423B8]/70 ecube:text-[#4A4A58]">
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
                aria-current={isCurrentTab ? 'page' : undefined}
                className={`relative w-full flex items-center justify-between gap-2.5 px-5 lg:px-6 py-2.5 text-left text-[13.5px] lg:text-[14px] transition-colors cursor-pointer whitespace-nowrap ${
                  isCurrentTab
                    ? 'bg-[#E9E2FF] text-[#1E1B4B] ecube:bg-[#E4E4EE] ecube:text-[#0C0C14] font-bold'
                    : 'text-[#312E81]/80 font-medium hover:bg-[#EFEAFF]/70 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:bg-[#EAEAF2] ecube:hover:text-[#0C0C14]'
                }`}
              >
                {isCurrentTab && (
                  <span
                    className="absolute left-0 top-1 bottom-1 w-1.5 rounded-r-full bg-[#5423B8] ecube:bg-[#0C0C14]"
                    aria-hidden="true"
                  />
                )}
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      isCurrentTab ? 'text-[#5423B8] ecube:text-[#0C0C14]' : 'text-[#4338CA]/75 ecube:text-[#4A4A58]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  className={`font-mono tabular-nums text-[10.5px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                    isCurrentTab
                      ? 'bg-[#5423B8] text-white ecube:bg-white ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14]'
                      : 'bg-[#EDE7FD] text-[#5423B8] ecube:bg-[#E4E4EE] ecube:text-[#0C0C14]'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Top 4 Recent Uploaders (matches user Sidebar RECENT section) */}
        <section
          aria-label={t.adminRecentUploadersLabel}
          data-testid="admin-sidebar-recent-uploaders"
          className="mt-3 pt-3 border-t border-[#E6DDFC]/90 ecube:border-[#DCDCE6]"
        >
          <div className="px-5 lg:px-6 mb-1.5 flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase text-[#5423B8]/70 ecube:text-[#4A4A58]">
            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{t.adminRecentUploadersLabel}</span>
          </div>

          {recentUploaders.length === 0 ? (
            <p className="px-5 lg:px-6 py-1 text-[11px] text-slate-400 ecube:text-[#4A4A58]">
              {t.adminNoRecentUploaders}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {recentUploaders.map((entry) => {
                const isSelectedUser = drawerUserId === entry.user.uid;
                const displayName = entry.user.username || entry.user.email || 'user';
                return (
                  <li key={entry.user.uid}>
                    <button
                      type="button"
                      data-testid={`admin-recent-uploader-${entry.user.uid}`}
                      title={`@${displayName} · ${entry.latestFile.name} (${formatShortDate(entry.latestUploadMs)})`}
                      onClick={() => {
                        commitAdminRoute({ drawerUserId: entry.user.uid });
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-5 lg:px-6 py-1.5 text-left text-[12px] transition-colors cursor-pointer min-w-0 ${
                        isSelectedUser
                          ? 'bg-[#E9E2FF]/80 text-[#5423B8] ecube:bg-[#E4E4EE] ecube:text-[#0C0C14] font-semibold'
                          : 'text-[#312E81]/85 font-medium hover:bg-[#EFEAFF]/75 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:bg-[#EAEAF2] ecube:hover:text-[#0C0C14]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <UserAvatar
                          photoURL={entry.user.photoURL}
                          username={entry.user.username}
                          email={entry.user.email}
                          size="xs"
                        />
                        <span className="flex items-center gap-1 min-w-0">
                          <span className="truncate">@{displayName}</span>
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
                        </span>
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-[#5423B8]/70 ecube:text-[#4A4A58] shrink-0">
                        {formatShortDate(entry.latestUploadMs)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {drawerSummary && (
          <div className="mx-4 lg:mx-5 mt-3 p-3 rounded-2xl border border-[#DFD5FA] bg-white/85 ecube:border-[#DCDCE6] ecube:bg-white shadow-2xs space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#5423B8]/75 ecube:text-[#4A4A58]">
              {t.adminActiveInspection}
            </p>
            <div className="flex items-center gap-2.5 min-w-0">
              <UserAvatar
                photoURL={drawerSummary.user.photoURL}
                username={drawerSummary.user.username}
                email={drawerSummary.user.email}
                size="xs"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <p className="text-[12.5px] font-bold text-[#1E1B4B] ecube:text-[#0C0C14] truncate">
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
                <p className="text-[11px] font-mono text-slate-500 ecube:text-[#4A4A58] truncate">
                  {drawerSummary.user.email}
                </p>
              </div>
            </div>
            <p className="text-[11px] font-mono tabular-nums font-semibold text-[#5423B8] ecube:text-[#0C0C14]">
              {drawerSummary.storageLabel} · {pluralizeFiles(drawerSummary.totalFiles)}
            </p>
          </div>
        )}

        {/* Admin Actions + Language Switcher (matches user Sidebar) */}
        <div className="px-4 lg:px-6 mt-4 pt-3 border-t border-[#E6DDFC]/90 ecube:border-[#DCDCE6] space-y-2">
          <button
            type="button"
            onClick={onExit}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-5 rounded-full bg-gradient-to-r from-[#5B27C9] to-[#4C1D95] hover:from-[#4E1FB6] hover:to-[#3E1582] ecube:bg-none ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] text-white ecube:text-[#0C0C14] text-[13.5px] font-semibold shadow-[0_6px_16px_rgba(84,35,184,0.28)] ecube:shadow-[0_4px_12px_rgba(12,12,20,0.08)] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t.adminReturnDrive}</span>
          </button>

          {isSuperAdmin && onUpdateAdminPin && (
            <button
              type="button"
              data-testid="open-change-admin-pin"
              onClick={() => {
                setMobileMenuOpen(false);
                setChangePinModalOpen(true);
              }}
              className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-full border border-[#DFD5FA] bg-white/90 hover:bg-[#EFEAFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-[12.5px] font-semibold shadow-xs active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.changeAdminPinBtn}</span>
            </button>
          )}

          <div className="pt-1" data-testid="admin-language-toggle">
            <LanguageToggle variant="sidebar" />
          </div>
        </div>

        {/* Themes Section (matches user Sidebar) */}
        <section
          aria-label={t.themesLabel}
          data-testid="admin-sidebar-themes-section"
          className="mt-3 pt-3 border-t border-[#E6DDFC]/90 ecube:border-[#DCDCE6] px-4 lg:px-6 pb-2"
        >
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase text-[#5423B8]/70 ecube:text-[#4A4A58] px-1">
            <Palette className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{t.themesLabel}</span>
          </div>

          <div className="space-y-1.5">
            {(
              [
                {
                  id: 'flade-purple' as AppTheme,
                  label: t.themeFladePurple,
                  swatchClass: 'from-[#5423B8] to-[#C4B5FD]',
                },
                {
                  id: 'ecube' as AppTheme,
                  label: t.themeEcube,
                  swatchClass: 'from-[#0C0C14] to-[#FFFFFF]',
                },
              ]
            ).map((themeItem) => {
              const isSelected = activeTheme === themeItem.id;
              return (
                <button
                  key={themeItem.id}
                  type="button"
                  data-testid={`admin-sidebar-theme-${themeItem.id}`}
                  aria-pressed={isSelected}
                  onClick={() => setTheme(themeItem.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border text-left text-[12px] transition-colors duration-150 cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5423B8] ecube:focus-visible:ring-[#0C0C14] ${
                    isSelected
                      ? 'border-[#5423B8]/45 bg-[#E9E2FF]/90 text-[#1E1B4B] ecube:border-[#0C0C14] ecube:bg-[#EAEAF2] ecube:text-[#0C0C14] font-bold shadow-2xs'
                      : 'border-[#E6DDFC] bg-white/80 hover:bg-[#EFEAFF] text-[#312E81]/85 ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#F7F7FA] ecube:text-[#0C0C14] font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-3.5 h-3.5 rounded-full bg-gradient-to-br ${themeItem.swatchClass} ring-1 ring-black/10 ecube:ring-[#0C0C14]/25 shrink-0`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{themeItem.label}</span>
                  </span>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#5423B8] text-white ecube:bg-white ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-[9.5px] font-semibold shrink-0">
                      <Check className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      <span>
                        {themeItem.id === 'flade-purple' ? t.themeDefaultBadge : t.themeActiveBadge}
                      </span>
                    </span>
                  )}
                </button>
              );
            })}

            {[
              { id: 'midnight-neon', label: t.themeUpcomingMidnight, swatchClass: 'from-[#0F172A] to-[#06B6D4]' },
              { id: 'ocean-breeze', label: t.themeUpcomingOcean, swatchClass: 'from-[#0284C7] to-[#67E8F9]' },
              { id: 'sunset-rose', label: t.themeUpcomingSunset, swatchClass: 'from-[#BE123C] to-[#FB7185]' },
            ].map((theme) => (
              <button
                key={theme.id}
                type="button"
                disabled
                aria-disabled="true"
                data-testid={`admin-sidebar-theme-upcoming-${theme.id}`}
                className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-[#EAE3FB] bg-white/45 ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] text-left text-[12px] font-medium text-slate-400 ecube:text-[#4A4A58] cursor-not-allowed whitespace-nowrap opacity-75"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-3.5 h-3.5 rounded-full bg-gradient-to-br ${theme.swatchClass} opacity-45 ring-1 ring-black/10 ecube:ring-[#0C0C14]/20 shrink-0`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{theme.label}</span>
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#EDE7FD]/80 text-[#6D5B97] ecube:bg-[#E4E4EE] ecube:text-[#4A4A58] text-[9.5px] font-semibold shrink-0">
                  <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                  <span>{t.themeSoonBadge}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Bottom Section: Exit Button + Large Avatar + Admin Identity + Bottom Wave */}
      <div className="relative z-10 px-4 pt-4 pb-6">
        <SidebarBottomWave />
        <div className="relative z-10">
          <div className="flex items-center justify-center gap-3 mb-3.5">
            <button
              type="button"
              onClick={onExit}
              aria-label={t.adminReturnDrive}
              title={t.adminReturnDrive}
              className="p-2 rounded-lg text-[#5423B8] hover:bg-[#E9E2FF] ecube:text-[#0C0C14] ecube:hover:bg-[#E4E4EE] transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-5 h-5" />
            </button>
            <div className="h-9 w-px bg-[#D9CEFA] ecube:bg-[#0C0C14]/25" aria-hidden="true" />
            <div className="w-16 h-16 rounded-full p-0.5 ring-2 ring-[#6D38E8] bg-white ecube:ring-[#0C0C14] ecube:bg-white overflow-hidden shrink-0">
              {selfPhotoUrl ? (
                <img
                  src={selfPhotoUrl}
                  alt={`${selfName} profile picture`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-full object-cover"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-[#DDD6FE] text-[#4C1D95] ecube:bg-[#EAEAF2] ecube:text-[#0C0C14] font-bold text-lg flex items-center justify-center">
                  {selfInitials}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5 text-[10.5px] text-[#1E1B4B] ecube:text-[#0C0C14]">
            <div className="flex items-center gap-2 pb-1.5 border-b border-[#DED5F8] ecube:border-[#DCDCE6]">
              <UserIcon className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
              <div className="flex items-center gap-1 min-w-0 flex-1">
                <span className="font-semibold truncate" title={selfName}>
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
            </div>
            <div className="flex items-center gap-2 pb-1.5 border-b border-[#DED5F8] ecube:border-[#DCDCE6]">
              <Mail className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
              <span className="truncate" title={adminEmail}>
                <span className="text-slate-500 ecube:text-[#4A4A58] mr-1">{t.emailShortLabel}</span>
                <span className="font-medium">{adminEmail}</span>
              </span>
            </div>
            <div className="flex items-center gap-2 pb-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
              <span className="truncate font-semibold text-[#5423B8] ecube:text-[#0C0C14]">
                {isSuperAdmin ? t.adminVerifiedBadge : t.subAdminVerifiedBadge}
              </span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );

  return (
    <div
      data-testid="developer-portal"
      className="min-h-screen w-full bg-white ecube:bg-[#F3F3F7] text-[#1E1B4B] ecube:text-[#0C0C14] flex relative"
    >
      {/* Desktop & Tablet Wavy Console Sidebar */}
      <div className="hidden md:block h-screen sticky top-0 shrink-0 z-20">
        {sidebarContent}
      </div>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-[#1E1B4B]/40 ecube:bg-[#0C0C14]/45 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 h-full max-w-[85vw]">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Console Column */}
      <div className="flex-1 min-w-0 flex flex-col bg-white ecube:bg-[#F3F3F7] relative">
        {/* User-Matched Header: Mobile Wavy Purple Strip + Floating Pill TopBar */}
        <header className="w-full sticky top-0 z-30 bg-white/90 ecube:bg-[#F3F3F7]/90 backdrop-blur-md">
          {/* Mobile Brand Header (< 768px) */}
          <div className="md:hidden relative h-[60px] px-3.5 flex items-center justify-between gap-2 text-white ecube:text-[#0C0C14] overflow-hidden select-none">
            <SidebarTopWave />
            <div className="relative z-10 flex items-center gap-2 min-w-0">
              <FlashCloudLogoIcon className="w-6 h-6 text-white ecube:text-[#0C0C14] shrink-0" />
              <div className="h-5 w-px bg-white/40 ecube:bg-[#0C0C14]/30 shrink-0" aria-hidden="true" />
              <span className="text-[14px] font-extrabold tracking-wide uppercase whitespace-nowrap truncate">
                {t.brandName}
              </span>
            </div>

            <div className="relative z-10 flex items-center gap-1.5 shrink-0">
              <LanguageToggle variant="onHeader" />
              <button
                type="button"
                data-testid="admin-mobile-menu"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open console navigation"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 ecube:bg-[#0C0C14]/10 ecube:hover:bg-[#0C0C14]/20 active:scale-95 flex items-center justify-center text-white ecube:text-[#0C0C14] shrink-0 transition-all cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Floating Navigation Pill + Command Trigger + Language Toggle + Exit CTA */}
          <div className="pt-2.5 md:pt-4 pb-2.5 px-2.5 sm:px-4 lg:px-6">
            <div className="max-w-[1440px] mx-auto flex items-center gap-2 sm:gap-2.5">
              <div className="flex-1 min-w-0 h-11 flex items-center justify-between gap-2 sm:gap-3 pl-3 sm:pl-4 pr-1.5 rounded-full bg-white border border-[#DFD5FA] shadow-[0_6px_24px_rgba(84,35,184,0.08)] ecube:bg-white ecube:border-[#DCDCE6] ecube:shadow-[0_6px_20px_rgba(12,12,20,0.08)]">
                {/* Left: Portal Icon + Crisp Breadcrumb */}
                <nav
                  aria-label="Developer portal breadcrumb"
                  className="flex items-center gap-1.5 sm:gap-2 min-w-0 text-[13px] sm:text-[15px]"
                >
                  <ShieldCheck
                    className="w-5 h-5 text-[#5423B8] fill-[#5423B8]/15 ecube:text-[#0C0C14] ecube:fill-[#0C0C14]/10 shrink-0"
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    onClick={() => handleSwitchConsoleTab('users')}
                    className={`font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      activeTab !== 'users'
                        ? 'text-[#5423B8]/80 hover:text-[#5423B8] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
                        : 'text-[#1E1B4B] ecube:text-[#0C0C14]'
                    }`}
                  >
                    {t.adminPortalTitle}
                  </button>
                  <ChevronRight className="w-4 h-4 text-[#5423B8]/60 ecube:text-[#4A4A58] shrink-0" aria-hidden="true" />
                  <span className="text-[#5423B8] ecube:text-[#0C0C14] font-semibold whitespace-nowrap truncate">
                    <span className="sm:hidden">{activeNavMeta.shortLabel}</span>
                    <span className="hidden sm:inline">{activeNavMeta.label}</span>
                  </span>
                </nav>

                {/* Right inside pill: Ctrl+K Command Palette Search Trigger */}
                <button
                  type="button"
                  data-testid="admin-command-trigger"
                  onClick={() => setCommandOpen(true)}
                  className="hidden sm:inline-flex items-center justify-between gap-3 h-8 px-3.5 rounded-full bg-[#F5F1FF] hover:bg-[#EFEAFF] border border-transparent hover:border-[#DFD5FA] text-xs text-[#1E1B4B]/75 ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:border-[#DCDCE6] ecube:hover:border-[#0C0C14]/40 ecube:text-[#0C0C14] transition-all cursor-pointer w-56 lg:w-72 shrink-0"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Search className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" aria-hidden="true" />
                    <span className="truncate">{t.adminCommandPlaceholder}</span>
                  </span>
                  <kbd className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[#DFD5FA] bg-white text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] shrink-0">
                    {t.adminCommandShortcut}
                  </kbd>
                </button>
              </div>

              {/* Desktop/Tablet Top-Corner Language Toggle */}
              <div className="hidden md:block shrink-0">
                <LanguageToggle variant="light" />
              </div>

              {/* Mobile Command Trigger */}
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label={t.adminCmdTitle}
                className="sm:hidden w-11 h-11 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F5F1FF] text-[#5423B8] shadow-[0_4px_14px_rgba(84,35,184,0.08)] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] flex items-center justify-center cursor-pointer shrink-0"
              >
                <Command className="w-4 h-4" />
              </button>

              {/* Exit Portal Purple Pill CTA */}
              <button
                type="button"
                data-testid="exit-developer-portal"
                onClick={onExit}
                className="h-11 px-3.5 sm:px-4 rounded-full bg-[#5423B8] hover:bg-[#43189C] active:scale-95 text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] shadow-[0_6px_18px_rgba(84,35,184,0.3)] ecube:shadow-[0_4px_12px_rgba(12,12,20,0.08)] flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t.adminExitPortal}</span>
                <span className="sm:hidden">{t.adminExitPortal}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6">
          {showSchemaUpgradeBanner && (
            <section
              data-testid="admin-schema-migration-banner"
              aria-label={t.adminSchemaBannerTitle}
              className="rounded-2xl border border-amber-300 bg-amber-50/90 ecube:border-amber-600/35 ecube:bg-amber-50 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 shadow-xs"
            >
              <div className="flex items-start gap-3 min-w-0">
                <Database
                  className="w-4 h-4 text-amber-700 ecube:text-amber-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-1">
                  <h2 className="text-xs sm:text-[13px] font-bold text-amber-950 ecube:text-[#0C0C14]">
                    {t.adminSchemaBannerTitle}
                  </h2>
                  <p className="text-xs text-amber-900 ecube:text-[#4A4A58] leading-relaxed">
                    {t.adminSchemaBannerDesc}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="admin-copy-migration-sql"
                  onClick={() => void handleCopyMigrationSql()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-amber-300 bg-white hover:bg-amber-100/70 text-amber-950 ecube:border-amber-600/35 ecube:bg-white ecube:hover:bg-amber-100/70 ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  {migrationSqlCopied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 ecube:text-emerald-700" />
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-700 hover:bg-amber-600 text-white ecube:bg-amber-100 ecube:hover:bg-amber-200 ecube:border ecube:border-amber-600/35 ecube:text-[#0C0C14] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-amber-300 bg-transparent hover:bg-amber-100/60 text-amber-950 ecube:border-amber-600/35 ecube:bg-white ecube:hover:bg-amber-100/60 ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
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
              className="rounded-2xl border border-emerald-200 bg-emerald-50/90 ecube:border-emerald-600/35 ecube:bg-emerald-50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-800 ecube:text-[#0C0C14]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 ecube:text-emerald-700 shrink-0" />
                <p className="leading-relaxed">{t.adminPinUpdatedMsg}</p>
              </div>
              <button
                type="button"
                onClick={() => setPinUpdatedBanner(false)}
                aria-label={t.close}
                className="p-1 rounded-full text-emerald-700 hover:bg-emerald-200/50 ecube:text-[#0C0C14] ecube:hover:bg-emerald-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50/90 ecube:border-red-600/35 ecube:bg-red-50 px-4 py-3 flex items-start justify-between gap-3 text-xs text-red-800 ecube:text-[#0C0C14]"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 text-red-600 ecube:text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-2 min-w-0">
                  <p className="leading-relaxed [overflow-wrap:anywhere]">{errorMsg}</p>
                  {isSchemaOrRlsErrorMessage(errorMsg) && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyMigrationSql()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-red-200 bg-white text-red-800 ecube:border-red-600/35 ecube:bg-white ecube:text-[#0C0C14] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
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
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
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
                className="p-1 rounded-full text-red-700 hover:bg-red-200/50 ecube:text-[#0C0C14] ecube:hover:bg-red-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Overview KPI Strip */}
          <section
            aria-label="Platform overview metrics"
            className="rounded-2xl border border-[#EAE1FF] bg-white shadow-[0_6px_24px_rgba(84,35,184,0.06)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_6px_20px_rgba(12,12,20,0.06)] overflow-hidden"
          >
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#EAE1FF] ecube:bg-[#DCDCE6]">
              <div className="bg-white ecube:bg-white p-4 sm:p-5">
                <p className="text-xs font-semibold text-[#5423B8]/75 ecube:text-[#4A4A58]">
                  {t.adminKpiTotalUsers}
                </p>
                <p
                  data-testid="admin-kpi-total-users"
                  className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#1E1B4B] ecube:text-[#0C0C14]"
                >
                  {loading ? '—' : platformMetrics.totalUsers}
                </p>
                <p className="mt-1 text-xs text-slate-500 ecube:text-[#4A4A58] tabular-nums">
                  {platformMetrics.activeCount} {t.adminActiveShort} · {platformMetrics.bannedCount} {t.adminBannedShort}
                </p>
              </div>

              <div className="bg-white ecube:bg-white p-4 sm:p-5">
                <p className="text-xs font-semibold text-[#5423B8]/75 ecube:text-[#4A4A58]">
                  {t.adminKpiPlatformStorage}
                </p>
                <p
                  data-testid="admin-kpi-total-storage"
                  className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#5423B8] ecube:text-[#0C0C14]"
                >
                  {loading ? '—' : platformMetrics.totalStorageLabel}
                </p>
                <p className="mt-1 text-xs text-slate-500 ecube:text-[#4A4A58] font-mono tabular-nums whitespace-nowrap">
                  {t.adminDriveLabel} {drivePct}% · {t.adminLockerLabel} {lockerPct}%
                </p>
              </div>

              <div className="bg-white ecube:bg-white p-4 sm:p-5">
                <p className="text-xs font-semibold text-[#5423B8]/75 ecube:text-[#4A4A58]">
                  {t.adminKpiStoredFiles}
                </p>
                <p
                  data-testid="admin-kpi-total-files"
                  className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#1E1B4B] ecube:text-[#0C0C14]"
                >
                  {loading ? '—' : platformMetrics.totalFiles}
                </p>
                <p className="mt-1 text-xs text-slate-500 ecube:text-[#4A4A58] tabular-nums">
                  {pluralizeFolders(platformMetrics.totalFolders)} · {platformMetrics.lockedCount} {t.adminLockedShort}
                </p>
              </div>

              <div className="bg-white ecube:bg-white p-4 sm:p-5">
                <p className="text-xs font-semibold text-[#5423B8]/75 ecube:text-[#4A4A58]">
                  {t.adminKpiSuspendedAccounts}
                </p>
                <p
                  data-testid="admin-kpi-banned-users"
                  className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                    platformMetrics.bannedCount > 0
                      ? 'text-red-600 ecube:text-red-600'
                      : 'text-[#1E1B4B] ecube:text-[#0C0C14]'
                  }`}
                >
                  {loading ? '—' : platformMetrics.bannedCount}
                </p>
                <p className="mt-1 text-xs text-slate-500 ecube:text-[#4A4A58]">
                  {t.adminKpiRealtimeEnforcement}
                </p>
              </div>
            </div>

            {/* Integrated Storage Allocation Bar */}
            <div className="border-t border-[#EAE1FF] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] px-4 sm:px-5 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-[#312E81] ecube:text-[#0C0C14]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#5423B8] ecube:bg-[#0C0C14]" aria-hidden="true" />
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
              <div className="h-2 w-full md:w-64 lg:w-80 rounded-full bg-[#EDE7FD] border border-[#DFD5FA] ecube:bg-[#E4E4EE] ecube:border-[#DCDCE6] overflow-hidden flex shrink-0">
                {storageBreakdown.totalBytes > 0 ? (
                  <>
                    {storageBreakdown.driveBytes > 0 && (
                      <div
                        className="h-full bg-[#5423B8] ecube:bg-[#0C0C14]"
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
                  <div className="h-full w-full bg-[#EDE7FD] ecube:bg-[#E4E4EE]" />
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
                  <h1 className="text-xl font-bold text-[#1E1B4B] ecube:text-[#0C0C14] tracking-tight">
                    {t.adminAnalyticsTitle}
                  </h1>
                  <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5">
                    {t.adminAnalyticsSubtitle}
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Growth window"
                  className="inline-flex items-center gap-1 p-1 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-white self-start sm:self-auto"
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
                      className={`px-3.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                        growthWindowDays === win.days
                          ? 'bg-[#5423B8] text-white ecube:bg-[#EAEAF2] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] shadow-xs'
                          : 'text-[#312E81]/75 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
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
                className="border border-[#EAE1FF] rounded-2xl bg-white shadow-[0_6px_24px_rgba(84,35,184,0.05)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_6px_20px_rgba(12,12,20,0.06)] p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                      {t.adminGrowthTitle}
                    </h2>
                    <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5">
                      {t.adminGrowthSubtitle}
                    </p>
                  </div>

                  {activeTrendPoint && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600 ecube:text-[#4A4A58]">
                      <span className="font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
                        {activeTrendPoint.label}
                      </span>
                      <span>
                        +{formatFileSize(activeTrendPoint.uploadedBytes)} ({pluralizeFiles(activeTrendPoint.uploadedCount)})
                      </span>
                      <span className="font-semibold text-[#5423B8] ecube:text-[#0C0C14]">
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
                          stroke={isEcube ? '#DCDCE6' : '#EDE7FD'}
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
                                  ? isEcube
                                    ? '#0C0C14'
                                    : '#5423B8'
                                  : isEcube
                                  ? '#8E8E9E'
                                  : '#A78BFA'
                                : isEcube
                                ? '#E4E4EE'
                                : '#EDE7FD'
                            }
                          />
                          {showLabel && (
                            <text
                              x={cx}
                              y={170}
                              textAnchor="middle"
                              fontSize="10"
                              fill={isEcube ? '#4A4A58' : '#6D5B97'}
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
                        stroke="#059669"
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
                <div className="lg:col-span-5 border border-[#EAE1FF] rounded-2xl bg-white shadow-[0_6px_24px_rgba(84,35,184,0.05)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_6px_20px_rgba(12,12,20,0.06)] p-5 flex flex-col justify-between gap-5">
                  <div>
                    <h2 className="text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                      {t.adminVaultDistribution}
                    </h2>
                    <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5">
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
                    />

                    <div className="w-full space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-2 text-[#1E1B4B] ecube:text-[#0C0C14] font-medium">
                          <span className="w-2.5 h-2.5 rounded-xs bg-[#5423B8] ecube:bg-[#0C0C14]" aria-hidden="true" />
                          <span>{t.adminDriveLabel}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 ecube:text-[#4A4A58]">
                          {formatFileSize(storageBreakdown.driveBytes)} ({drivePct}%)
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-2 text-[#1E1B4B] ecube:text-[#0C0C14] font-medium">
                          <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
                          <span>{t.adminLockerLabel}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 ecube:text-[#4A4A58]">
                          {formatFileSize(storageBreakdown.lockerBytes)} ({lockerPct}%)
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-2 text-[#1E1B4B] ecube:text-[#0C0C14] font-medium">
                          <span className="w-2.5 h-2.5 rounded-xs bg-red-500" aria-hidden="true" />
                          <span>{t.adminTrashLabel}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 ecube:text-[#4A4A58]">
                          {formatFileSize(storageBreakdown.trashBytes)} ({trashPct}%)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Storage by File Category */}
                <div className="lg:col-span-7 border border-[#EAE1FF] rounded-2xl bg-white shadow-[0_6px_24px_rgba(84,35,184,0.05)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_6px_20px_rgba(12,12,20,0.06)] overflow-hidden">
                  <div className="p-5 border-b border-[#EAE1FF] bg-[#FAF8FF] ecube:border-[#E2E2EC] ecube:bg-[#F7F7FA]">
                    <h2 className="text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                      {t.adminCategoryBreakdown}
                    </h2>
                    <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5">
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
                            <span className="font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
                              {cat.label}
                            </span>
                            <span className="font-mono tabular-nums text-slate-600 ecube:text-[#4A4A58]">
                              {pluralizeFiles(stats.count)} · {formatFileSize(stats.bytes)} ({share}%)
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[#F5F1FF] border border-[#E6DDFC] ecube:bg-[#E4E4EE] ecube:border-[#DCDCE6] overflow-hidden">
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
              <div className="border border-[#EAE1FF] rounded-2xl bg-white shadow-[0_6px_24px_rgba(84,35,184,0.05)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_6px_20px_rgba(12,12,20,0.06)] overflow-hidden">
                <div className="p-5 border-b border-[#EAE1FF] bg-[#FAF8FF] ecube:border-[#E2E2EC] ecube:bg-[#F7F7FA]">
                  <h2 className="text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                    {t.adminTopConsumers}
                  </h2>
                  <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5">
                    {t.adminTopConsumersSub}
                  </p>
                </div>
                {topConsumers.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500 ecube:text-[#4A4A58]">
                    {t.adminNoUsersTitle}
                  </div>
                ) : (
                  <div className="divide-y divide-[#F0E9FE] ecube:divide-[#E2E2EC]">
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
                          className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF8FF] ecube:hover:bg-[#F7F7FA] transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <span className="w-6 text-xs font-mono tabular-nums text-[#5423B8]/60 ecube:text-[#4A4A58] font-semibold shrink-0">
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
                                <span className="inline-flex items-center gap-1 min-w-0 text-xs font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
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
                                  <span className="ml-1.5 font-mono font-normal text-slate-500 ecube:text-[#4A4A58] hidden sm:inline truncate">
                                    {entry.user.email}
                                  </span>
                                </span>
                                <span className="text-xs font-mono tabular-nums font-bold text-[#5423B8] ecube:text-[#0C0C14] shrink-0">
                                  {entry.storageLabel}
                                </span>
                              </div>
                              <div className="mt-2 h-1.5 w-full rounded-full bg-[#EDE7FD] ecube:bg-[#E4E4EE] overflow-hidden">
                                <div
                                  className="h-full bg-[#5423B8] ecube:bg-[#0C0C14]"
                                  style={{ width: `${entry.totalBytes > 0 ? Math.max(2, pct) : 0}%` }}
                                />
                              </div>
                            </div>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-[#5423B8]/60 ecube:text-[#4A4A58] shrink-0" aria-hidden="true" />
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
                  <h1 className="text-xl font-bold text-[#1E1B4B] ecube:text-[#0C0C14] tracking-tight">
                    {t.adminActivityTitle}
                  </h1>
                  <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5">
                    {t.adminActivitySubtitle}
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label={t.adminActivityTitle}
                  className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-white self-start sm:self-auto"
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
                      className={`px-3.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                        activityFilter === tab.id
                          ? 'bg-[#5423B8] text-white ecube:bg-[#EAEAF2] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] shadow-xs'
                          : 'text-[#312E81]/75 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-[#EAE1FF] rounded-2xl bg-white shadow-[0_6px_24px_rgba(84,35,184,0.05)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_6px_20px_rgba(12,12,20,0.06)] overflow-hidden">
                {filteredActivity.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Activity className="w-7 h-7 text-[#5423B8]/50 ecube:text-[#4A4A58] mx-auto" />
                    <p className="text-xs text-slate-500 ecube:text-[#4A4A58]">
                      {t.adminActivityEmpty}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#F0E9FE] ecube:divide-[#E2E2EC]">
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
                          className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF8FF] ecube:hover:bg-[#F7F7FA] transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-[#F5F1FF] border border-[#E6DDFC] ecube:bg-[#F7F7FA] ecube:border-[#DCDCE6] flex items-center justify-center shrink-0">
                              <EventIcon className={`w-4 h-4 ${meta.tone}`} aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                <button
                                  type="button"
                                  onClick={() => handleOpenUserDrawer(event.actorUid)}
                                  className="inline-flex items-center gap-1 font-semibold text-[#1E1B4B] hover:text-[#5423B8] ecube:text-[#0C0C14] ecube:hover:text-[#0C0C14] cursor-pointer"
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
                                <span aria-hidden="true" className="text-slate-400 ecube:text-[#4A4A58]">·</span>
                                <span className={`font-semibold ${meta.tone}`}>{meta.label}</span>
                                {event.file && (
                                  <>
                                    <span aria-hidden="true" className="text-slate-400 ecube:text-[#4A4A58]">·</span>
                                    <button
                                      type="button"
                                      onClick={() => onPreviewFile(event.file!)}
                                      className="font-mono text-[#5423B8] ecube:text-[#0C0C14] hover:underline truncate max-w-[220px] sm:max-w-[320px] cursor-pointer"
                                    >
                                      {event.file.name}
                                    </button>
                                  </>
                                )}
                                {event.folderName && (
                                  <>
                                    <span aria-hidden="true" className="text-slate-400 ecube:text-[#4A4A58]">·</span>
                                    <span className="font-mono text-slate-700 ecube:text-[#4A4A58] truncate max-w-[200px]">
                                      {event.folderName}
                                    </span>
                                  </>
                                )}
                              </div>
                              <p className="text-[11px] font-mono tabular-nums text-slate-500 ecube:text-[#4A4A58] mt-0.5">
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
                            className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFEAFF] text-xs font-semibold text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] cursor-pointer whitespace-nowrap shrink-0"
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
                  <h1 className="text-xl font-bold text-[#1E1B4B] ecube:text-[#0C0C14] tracking-tight">
                    {t.adminAuditTitle}
                  </h1>
                  <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5">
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
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:text-[#0C0C14] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5 ecube:text-red-600" aria-hidden="true" />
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
              {(auditSelectionMode || selectedAuditedFiles.length > 0) &&
                auditedFiles.length > 0 && (
                  <div
                    data-testid="audit-bulk-action-bar"
                    className="rounded-2xl border border-[#DFD5FA] bg-[#F5F1FF] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_6px_18px_rgba(12,12,20,0.06)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span
                        data-testid="audit-bulk-selected-count"
                        className="text-xs font-bold text-[#1E1B4B] ecube:text-[#0C0C14] font-mono tabular-nums"
                      >
                        {formatSelectedCount(lang, selectedAuditedFiles.length)} ·{' '}
                        {formatFileSize(
                          selectedAuditedFiles.reduce((acc, f) => acc + (f.sizeBytes || 0), 0)
                        )}
                      </span>
                      <button
                        type="button"
                        data-testid="audit-bulk-select-all-btn"
                        onClick={toggleAllAuditedFiles}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#EFEAFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <CheckSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{allAuditedFilesSelected ? t.deselectAll : t.selectAll}</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="audit-bulk-download-btn"
                        disabled={selectedAuditedFiles.length === 0 || auditDownloadBusy}
                        onClick={() => void handleAuditBulkDownload()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.download}</span>
                      </button>
                      {onRestoreFiles && selectedRestorableFiles.length > 0 && (
                        <button
                          type="button"
                          data-testid="admin-bulk-restore-files"
                          disabled={auditDownloadBusy}
                          onClick={() => {
                            setRestoreActionError(null);
                            setRestoreConfirmTarget(selectedRestorableFiles);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:border ecube:border-emerald-600/35 ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5 ecube:text-emerald-700" aria-hidden="true" />
                          <span>
                            {t.adminRestoreSelectedBtn} ({selectedRestorableFiles.length})
                          </span>
                        </button>
                      )}
                      {onDeleteFiles && (
                        <button
                          type="button"
                          data-testid="admin-bulk-delete-files"
                          disabled={selectedAuditedFiles.length === 0 || auditDownloadBusy}
                          onClick={() => {
                            setDeleteActionError(null);
                            setDeleteConfirmTarget({
                              files: selectedAuditedFiles,
                              isTrashPurge: false,
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-600 hover:bg-red-500 text-white ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border ecube:border-red-600/35 ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5 ecube:text-red-600" aria-hidden="true" />
                          <span>{t.adminDeleteSelectedBtn}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="audit-bulk-cancel-btn"
                        onClick={clearAuditFileSelection}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#FAF8FF] text-xs font-semibold text-slate-600 ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#F7F7FA] ecube:text-[#0C0C14] cursor-pointer whitespace-nowrap"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.cancelSelection}</span>
                      </button>
                    </div>
                  </div>
                )}

              <div className="border border-[#EAE1FF] rounded-2xl bg-white shadow-[0_6px_24px_rgba(84,35,184,0.05)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_6px_20px_rgba(12,12,20,0.06)] overflow-hidden">
                <div className="p-4 sm:px-5 border-b border-[#EAE1FF] ecube:border-[#E2E2EC] flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="relative flex-1 sm:max-w-xs">
                      <Search
                        className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={auditSearch}
                        onChange={(e) => setAuditSearch(e.target.value)}
                        placeholder={t.adminAuditSearchPlaceholder}
                        aria-label="Search all platform files"
                        className="w-full pl-9 pr-4 py-2 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] focus:bg-white text-xs text-[#1E1B4B] placeholder:text-slate-400 focus:outline-none focus:border-[#5423B8] focus:ring-2 focus:ring-[#5423B8]/15 ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:focus:bg-white ecube:text-[#0C0C14] ecube:placeholder:text-[#4A4A58] ecube:focus:border-[#0C0C14] ecube:focus:ring-[#0C0C14]/15"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {auditedFiles.length > 0 && (
                        <button
                          type="button"
                          data-testid="audit-toggle-select-btn"
                          aria-pressed={auditSelectionMode}
                          onClick={() => {
                            if (auditSelectionMode) {
                              clearAuditFileSelection();
                            } else {
                              setAuditSelectionMode(true);
                            }
                          }}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            auditSelectionMode
                              ? 'bg-[#5423B8] border-[#5423B8] text-white ecube:bg-[#EAEAF2] ecube:border-[#0C0C14] ecube:text-[#0C0C14] shadow-xs'
                              : 'bg-white hover:bg-[#F5F1FF] border-[#DFD5FA] text-[#5423B8] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:border-[#DCDCE6] ecube:text-[#0C0C14]'
                          }`}
                        >
                          <CheckSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{auditSelectionMode ? t.cancelSelection : t.selectItems}</span>
                        </button>
                      )}

                      <select
                        aria-label="Filter files by scope or type"
                        value={auditScope}
                        onChange={(e) => setAuditScope(e.target.value as AuditScopeFilter)}
                        className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] text-xs font-semibold text-[#1E1B4B] focus:outline-none focus:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:text-[#0C0C14] ecube:focus:border-[#0C0C14] cursor-pointer"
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
                  </div>

                  {auditScope === 'trash' && (
                    <div
                      role="tablist"
                      aria-label={t.adminScopeTrash}
                      className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] self-start"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trashSubFilter === 'all'}
                        data-testid="admin-trash-sub-all"
                        onClick={() => setTrashSubFilter('all')}
                        className={`px-3.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap font-mono tabular-nums ${
                          trashSubFilter === 'all'
                            ? 'bg-[#5423B8] text-white ecube:bg-[#EAEAF2] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] shadow-xs'
                            : 'text-[#312E81]/75 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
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
                        className={`px-3.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap font-mono tabular-nums ${
                          trashSubFilter === 'purged'
                            ? 'bg-red-600 text-white ecube:bg-red-50 ecube:border ecube:border-red-600/35 ecube:text-[#0C0C14] shadow-xs'
                            : 'text-[#312E81]/75 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
                        }`}
                      >
                        {t.adminTrashSubUserPurged} ({trashSummary.userPurgedCount})
                      </button>
                    </div>
                  )}
                </div>

                {auditedFiles.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <Files className="w-8 h-8 text-[#5423B8]/40 ecube:text-[#4A4A58] mx-auto" />
                    <p className="text-sm font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
                      {files.length === 0 ? t.adminNoFilesAudit : t.adminNoFilesMatchAudit}
                    </p>
                    {(auditSearch || auditScope !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuditSearch('');
                          setAuditScope('all');
                        }}
                        className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFEAFF] text-xs font-semibold text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] cursor-pointer"
                      >
                        {t.adminResetFilters}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#EAE1FF] bg-[#FAF8FF] text-[11px] font-bold uppercase tracking-wider text-[#5423B8]/75 ecube:border-[#E2E2EC] ecube:bg-[#F7F7FA] ecube:text-[#4A4A58]">
                          <th className="py-3 pl-4 pr-2 w-10">
                            <input
                              type="checkbox"
                              checked={allAuditedFilesSelected}
                              onChange={toggleAllAuditedFiles}
                              aria-label={t.adminSelectAll}
                              className="w-4 h-4 rounded accent-[#5423B8] ecube:accent-[#0C0C14] cursor-pointer"
                            />
                          </th>
                          <th className="py-3 px-4">{t.adminColFile}</th>
                          <th className="py-3 px-4">{t.adminColOwner}</th>
                          <th className="py-3 px-4">{t.adminColLocation}</th>
                          <th className="py-3 px-4 text-right">{t.adminColSize}</th>
                          <th className="py-3 px-4 text-right">{t.adminColUpdated}</th>
                          <th className="py-3 px-4 text-right">{t.adminColActions}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0E9FE] ecube:divide-[#E2E2EC] text-xs">
                        {auditedFiles.map((file) => {
                          const owner = usersById.get(file.ownerId);
                          const downloadUrl = getFileDownloadUrl(file);
                          const isChecked = selectedFileIds.has(file.id);
                          return (
                            <tr
                              key={file.id}
                              data-testid={`audit-file-row-${file.id}`}
                              onClick={() => {
                                if (auditSelectionMode) {
                                  toggleFileRowSelection(file.id);
                                }
                              }}
                              className={`hover:bg-[#FAF8FF] ecube:hover:bg-[#F7F7FA] transition-colors ${
                                auditSelectionMode ? 'cursor-pointer' : ''
                              } ${isChecked ? 'bg-[#F5F1FF] ecube:bg-[#EAEAF2]' : ''}`}
                            >
                              <td
                                className="py-3 pl-4 pr-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleFileRowSelection(file.id)}
                                  aria-label={file.name}
                                  className={`w-4 h-4 rounded accent-[#5423B8] ecube:accent-[#0C0C14] cursor-pointer ${
                                    auditSelectionMode && !isChecked
                                      ? 'ring-2 ring-[#5423B8]/30 ecube:ring-[#0C0C14]/35'
                                      : ''
                                  }`}
                                />
                              </td>
                              <td className="py-3 px-4">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (auditSelectionMode) {
                                      toggleFileRowSelection(file.id);
                                      return;
                                    }
                                    onPreviewFile(file);
                                  }}
                                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                                >
                                  <FileThumbnailBox file={file} />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-[#1E1B4B] ecube:text-[#0C0C14] truncate max-w-[200px] sm:max-w-[280px]">
                                      {file.name}
                                    </p>
                                    <p className="text-[11px] font-mono text-slate-500 ecube:text-[#4A4A58] truncate max-w-[200px]">
                                      {file.category} · {file.mimeType || 'binary'}
                                    </p>
                                  </div>
                                </button>
                              </td>
                              <td
                                className="py-3 px-4"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {owner ? (
                                  <button
                                    type="button"
                                    data-testid={`audit-owner-link-${file.id}`}
                                    onClick={() => handleOpenUserDrawer(owner.uid)}
                                    className="inline-flex items-center gap-2.5 text-left hover:text-[#5423B8] ecube:hover:text-[#0C0C14] transition-colors cursor-pointer max-w-[220px]"
                                  >
                                    <UserAvatar
                                      photoURL={owner.photoURL}
                                      username={owner.username}
                                      email={owner.email}
                                      size="xs"
                                    />
                                    <div className="min-w-0">
                                      <span className="inline-flex items-center gap-1 min-w-0 max-w-full font-semibold text-[#5423B8] ecube:text-[#0C0C14]">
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
                                      <span className="text-[11px] font-mono text-slate-500 ecube:text-[#4A4A58] block truncate max-w-[170px]">
                                        {owner.email}
                                      </span>
                                    </div>
                                  </button>
                                ) : (
                                  <span className="font-mono text-slate-500 ecube:text-[#4A4A58]">{file.ownerId}</span>
                                )}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-700 ecube:text-[#0C0C14] whitespace-nowrap">
                                {isUserPurgedFile(file) ? (
                                  <div className="inline-flex flex-col items-start gap-1">
                                    <span
                                      data-testid={`audit-user-purged-${file.id}`}
                                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-red-200 bg-red-50 text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:text-[#0C0C14] text-[11px] font-semibold"
                                    >
                                      <ShieldAlert className="w-3 h-3 shrink-0 ecube:text-red-600" aria-hidden="true" />
                                      <span>{t.adminUserPurgedBadge}</span>
                                    </span>
                                  </div>
                                ) : isAdminTrashFile(file) ? (
                                  <span className="text-red-600 ecube:text-red-600 font-semibold">{t.adminTrashLabel}</span>
                                ) : file.isLocked ? (
                                  <span className="text-amber-600 ecube:text-amber-700 font-semibold">{t.adminLockerLabel}</span>
                                ) : (
                                  <span className="text-[#5423B8] ecube:text-[#0C0C14] font-semibold">{t.adminDriveLabel}</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#5423B8] ecube:text-[#0C0C14] whitespace-nowrap">
                                {formatFileSize(file.sizeBytes)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 ecube:text-[#4A4A58] whitespace-nowrap">
                                {formatShortDate(file.updatedAtMs)}
                              </td>
                              <td
                                className="py-3 px-4 text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onPreviewFile(file)}
                                    aria-label={`${t.preview} ${file.name}`}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFEAFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] font-semibold cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span className="hidden xl:inline">{t.preview}</span>
                                  </button>
                                  <a
                                    href={downloadUrl}
                                    download={file.name}
                                    aria-label={`${t.download} ${file.name}`}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFEAFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] font-semibold"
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
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 ecube:border-emerald-600/35 ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:text-[#0C0C14] font-semibold cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5 ecube:text-emerald-700" aria-hidden="true" />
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
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:text-red-600 font-semibold cursor-pointer"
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
                  <h1 className="text-xl font-bold text-[#1E1B4B] ecube:text-[#0C0C14] tracking-tight">
                    {t.adminUsersTitle}
                  </h1>
                  <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5">
                    {t.adminUsersSubtitle}
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="admin-export-csv"
                  disabled={filteredDirectory.length === 0}
                  onClick={() => handleExportCsv(filteredDirectory)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F5F1FF] text-xs font-semibold text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] shadow-2xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  {csvExported ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 ecube:text-emerald-700" aria-hidden="true" />
                      <span className="text-emerald-700 ecube:text-[#0C0C14]">{t.adminExportedCsv}</span>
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
                  className="rounded-2xl border border-[#DFD5FA] bg-[#F5F1FF] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_6px_18px_rgba(12,12,20,0.06)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <span className="text-xs font-semibold text-[#1E1B4B] ecube:text-[#0C0C14] font-mono tabular-nums">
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
                      className="px-3.5 py-1.5 rounded-full bg-red-600 hover:bg-red-500 text-white ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border ecube:border-red-600/35 ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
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
                      className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:border ecube:border-emerald-600/35 ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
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
                      className="px-3.5 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#FAF8FF] text-xs font-semibold text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] cursor-pointer whitespace-nowrap"
                    >
                      {t.adminBulkExport}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUserIds(new Set())}
                      className="px-3 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14] cursor-pointer whitespace-nowrap"
                    >
                      {t.adminClearSelection}
                    </button>
                  </div>
                </div>
              )}

              <div className="border border-[#EAE1FF] rounded-2xl bg-white shadow-[0_6px_24px_rgba(84,35,184,0.05)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_6px_20px_rgba(12,12,20,0.06)] overflow-hidden">
                {/* Directory Toolbar */}
                <div className="p-4 sm:px-5 border-b border-[#EAE1FF] ecube:border-[#E2E2EC] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div className="relative w-full lg:w-80">
                    <Search
                      className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.adminSearchUsersPlaceholder}
                      aria-label="Search registered users"
                      className="w-full pl-9 pr-4 py-2 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] focus:bg-white text-xs text-[#1E1B4B] placeholder:text-slate-400 focus:outline-none focus:border-[#5423B8] focus:ring-2 focus:ring-[#5423B8]/15 ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:focus:bg-white ecube:text-[#0C0C14] ecube:placeholder:text-[#4A4A58] ecube:focus:border-[#0C0C14] ecube:focus:ring-[#0C0C14]/15"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div
                      role="tablist"
                      aria-label="Filter users by account status"
                      className="inline-flex items-center gap-1 p-1 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA]"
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
                          className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            statusFilter === tab.id
                              ? 'bg-[#5423B8] text-white ecube:bg-[#EAEAF2] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] shadow-xs'
                              : 'text-[#312E81]/75 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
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
                      className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] text-xs font-semibold text-[#1E1B4B] focus:outline-none focus:border-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:text-[#0C0C14] ecube:focus:border-[#0C0C14] cursor-pointer"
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
                        className="h-12 rounded-2xl bg-[#FAF8FF] border border-[#EAE1FF] ecube:bg-[#F7F7FA] ecube:border-[#DCDCE6] animate-pulse"
                      />
                    ))}
                  </div>
                ) : filteredDirectory.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <Users className="w-8 h-8 text-[#5423B8]/40 ecube:text-[#4A4A58] mx-auto" />
                    <p className="text-sm font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
                      {users.length === 0 ? t.adminNoUsersTitle : t.adminNoUsersFilteredTitle}
                    </p>
                    <p className="text-xs text-slate-500 ecube:text-[#4A4A58]">
                      {users.length === 0 ? t.adminNoUsersDesc : t.adminNoUsersFilteredDesc}
                    </p>
                    {(searchQuery || statusFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setStatusFilter('all');
                        }}
                        className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFEAFF] text-xs font-semibold text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] cursor-pointer"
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
                          <tr className="border-b border-[#EAE1FF] bg-[#FAF8FF] text-[11px] font-bold uppercase tracking-wider text-[#5423B8]/75 ecube:border-[#E2E2EC] ecube:bg-[#F7F7FA] ecube:text-[#4A4A58]">
                            <th className="py-3 pl-4 pr-2 w-10">
                              <input
                                type="checkbox"
                                checked={allVisibleUsersSelected}
                                onChange={toggleAllVisibleUsers}
                                aria-label={t.adminSelectAll}
                                className="w-4 h-4 rounded accent-[#5423B8] ecube:accent-[#0C0C14] cursor-pointer"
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
                        <tbody className="divide-y divide-[#F0E9FE] ecube:divide-[#E2E2EC] text-xs">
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
                                className={`hover:bg-[#FAF8FF] ecube:hover:bg-[#F7F7FA] transition-colors cursor-pointer ${
                                  isChecked ? 'bg-[#F5F1FF] ecube:bg-[#EAEAF2]' : ''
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
                                    className="w-4 h-4 rounded accent-[#5423B8] ecube:accent-[#0C0C14] cursor-pointer"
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
                                        <span className="font-semibold text-[#1E1B4B] ecube:text-[#0C0C14] truncate max-w-[160px]">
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
                                          <span className="text-[11px] font-semibold text-sky-600 ecube:text-sky-700 whitespace-nowrap shrink-0">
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
                                        className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 hover:text-[#5423B8] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14] cursor-pointer"
                                      >
                                        <span className="truncate max-w-[130px]">{entry.user.uid}</span>
                                        {copiedUid === entry.user.uid ? (
                                          <span className="text-emerald-600 ecube:text-emerald-700 font-sans font-medium">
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
                                  <div className="font-mono text-[#1E1B4B] ecube:text-[#0C0C14] truncate max-w-[230px]">
                                    {entry.user.email}
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-slate-500 ecube:text-[#4A4A58]">
                                    {entry.user.phone || '—'}
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-right">
                                  <div className="font-mono tabular-nums text-[#1E1B4B] ecube:text-[#0C0C14] font-medium">
                                    {entry.totalFiles} / {entry.totalFolders}
                                  </div>
                                  {entry.lockedFiles + entry.lockedFolders > 0 && (
                                    <div className="text-[11px] font-mono tabular-nums text-amber-600 ecube:text-amber-700">
                                      {entry.lockedFiles + entry.lockedFolders} {t.adminLockedShort}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-right">
                                  <div className="inline-flex flex-col items-end gap-1.5 min-w-[110px]">
                                    <span className="font-mono tabular-nums font-bold text-[#5423B8] ecube:text-[#0C0C14]">
                                      {entry.storageLabel}
                                    </span>
                                    <div className="w-24 h-1.5 rounded-full bg-[#EDE7FD] ecube:bg-[#E4E4EE] overflow-hidden">
                                      <div
                                        className="h-full bg-[#5423B8] ecube:bg-[#0C0C14]"
                                        style={{
                                          width: `${entry.totalBytes > 0 ? Math.max(6, relativePct) : 0}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4">
                                  {isBanned ? (
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-red-600 ecube:text-red-600">
                                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>{t.adminFilterBanned}</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 ecube:text-emerald-700">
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
                                      className="px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFEAFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] font-semibold transition-colors cursor-pointer whitespace-nowrap"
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
                                        className={`px-3 py-1.5 rounded-full font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                          entry.user.isSubAdmin
                                            ? 'border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 ecube:border-amber-600/35 ecube:bg-amber-50 ecube:hover:bg-amber-100 ecube:text-[#0C0C14]'
                                            : 'border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 ecube:border-sky-600/35 ecube:bg-sky-50 ecube:hover:bg-sky-100 ecube:text-[#0C0C14]'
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
                                      className={`px-3 py-1.5 rounded-full font-semibold transition-colors whitespace-nowrap ${
                                        !canBan
                                          ? 'border border-[#EAE1FF] bg-[#FAF8FF] text-slate-400 ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:text-[#4A4A58] cursor-not-allowed'
                                          : isBanned
                                          ? 'border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 ecube:border-emerald-600/35 ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:text-[#0C0C14] cursor-pointer'
                                          : 'border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:text-[#0C0C14] cursor-pointer'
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
                    <div className="md:hidden divide-y divide-[#F0E9FE] ecube:divide-[#E2E2EC]">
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
                            className={`p-4 space-y-3 hover:bg-[#FAF8FF] ecube:hover:bg-[#F7F7FA] transition-colors cursor-pointer ${
                              isChecked ? 'bg-[#F5F1FF] ecube:bg-[#EAEAF2]' : ''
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
                                  className="mt-1 w-4 h-4 rounded accent-[#5423B8] ecube:accent-[#0C0C14] cursor-pointer shrink-0"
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
                                    <p className="text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14] truncate">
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
                                      <span className="text-[11px] font-semibold text-sky-600 ecube:text-sky-700 whitespace-nowrap shrink-0">
                                        · {isSelfAdmin ? t.superAdminRoleLabel : t.subAdminRoleLabel}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs font-mono text-slate-600 ecube:text-[#4A4A58] truncate">
                                    {entry.user.email}
                                  </p>
                                  <p className="text-xs font-mono tabular-nums text-slate-500 ecube:text-[#4A4A58] mt-0.5">
                                    {entry.user.phone || '—'}
                                  </p>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-sm font-mono tabular-nums font-bold text-[#5423B8] ecube:text-[#0C0C14]">
                                  {entry.storageLabel}
                                </p>
                                <p className="text-[11px] font-mono tabular-nums text-slate-500 ecube:text-[#4A4A58]">
                                  {pluralizeFiles(entry.totalFiles)} · {pluralizeFolders(entry.totalFolders)}
                                </p>
                              </div>
                            </div>

                            <div className="h-1.5 w-full rounded-full bg-[#EDE7FD] ecube:bg-[#E4E4EE] overflow-hidden">
                              <div
                                className="h-full bg-[#5423B8] ecube:bg-[#0C0C14]"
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
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 ecube:text-red-600">
                                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{t.adminFilterBanned}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 ecube:text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{t.adminFilterActive}</span>
                                </span>
                              )}

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleInspectFullWorkspace(entry.user.uid)}
                                  className="px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] text-xs font-semibold text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] cursor-pointer whitespace-nowrap"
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
                                    className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap ${
                                      entry.user.isSubAdmin
                                        ? 'border border-amber-200 bg-amber-50 text-amber-800 ecube:border-amber-600/35 ecube:bg-amber-50 ecube:text-[#0C0C14]'
                                        : 'border border-sky-200 bg-sky-50 text-sky-700 ecube:border-sky-600/35 ecube:bg-sky-50 ecube:text-[#0C0C14]'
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
                                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                                    !canBan
                                      ? 'border border-[#EAE1FF] bg-[#FAF8FF] text-slate-400 ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:text-[#4A4A58] cursor-not-allowed'
                                      : isBanned
                                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 ecube:border-emerald-600/35 ecube:bg-emerald-50 ecube:text-[#0C0C14] cursor-pointer'
                                      : 'border border-red-200 bg-red-50 text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:text-[#0C0C14] cursor-pointer'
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
            className="fixed inset-0 bg-[#1E1B4B]/35 ecube:bg-[#0C0C14]/45 backdrop-blur-xs"
            onClick={() => commitAdminRoute({ drawerUserId: '' })}
          />
          <aside className="relative z-10 w-full max-w-md h-full bg-white border-l border-[#EAE1FF] shadow-[-12px_0_40px_rgba(84,35,184,0.12)] ecube:bg-white ecube:border-[#DCDCE6] ecube:shadow-[-12px_0_40px_rgba(12,12,20,0.12)] flex flex-col">
            <div className="px-5 py-4 border-b border-[#EAE1FF] bg-[#FAF8FF] ecube:border-[#E2E2EC] ecube:bg-[#F7F7FA] flex items-center justify-between gap-3">
              <p className="text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">{t.adminDrawerTitle}</p>
              <button
                type="button"
                onClick={() => commitAdminRoute({ drawerUserId: '' })}
                aria-label={t.close}
                className="w-8 h-8 rounded-full border border-[#DFD5FA] bg-white flex items-center justify-center text-[#5423B8] hover:bg-[#F2ECFF] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:bg-[#EAEAF2] transition-colors cursor-pointer"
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
                      <h3 className="text-base font-bold text-[#1E1B4B] ecube:text-[#0C0C14] truncate">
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
                        <span className="text-[11px] font-semibold text-[#5423B8] ecube:text-[#4A4A58] whitespace-nowrap shrink-0">
                          ·{' '}
                          {isDeveloperAdminEmail(drawerSummary.user.email)
                            ? t.superAdminRoleLabel
                            : t.subAdminRoleLabel}
                        </span>
                      )}
                    </div>
                    {drawerSummary.user.isBanned ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 font-semibold text-red-700 ecube:bg-red-50 ecube:border-red-600/35 ecube:text-[#0C0C14] shrink-0">
                        <Ban className="w-3 h-3 ecube:text-red-600" aria-hidden="true" />
                        <span>{t.adminFilterBanned}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 font-semibold text-emerald-700 ecube:bg-emerald-50 ecube:border-emerald-600/35 ecube:text-[#0C0C14] shrink-0">
                        <CheckCircle2 className="w-3 h-3 ecube:text-emerald-700" aria-hidden="true" />
                        <span>{t.adminFilterActive}</span>
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[#6B5F93] ecube:text-[#4A4A58] truncate">
                    {drawerSummary.user.email}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#7C719E] ecube:text-[#4A4A58]">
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
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#5B27C9] to-[#4C1D95] hover:from-[#5423B8] hover:to-[#431886] ecube:bg-none ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] text-white ecube:text-[#0C0C14] font-semibold shadow-[0_6px_16px_rgba(84,35,184,0.22)] ecube:shadow-[0_4px_12px_rgba(12,12,20,0.08)] transition-all cursor-pointer whitespace-nowrap"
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
                    className={`px-3.5 py-2 rounded-full font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      drawerSummary.user.isSubAdmin
                        ? 'border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 ecube:border-amber-600/35 ecube:bg-amber-50 ecube:hover:bg-amber-100 ecube:text-[#0C0C14]'
                        : 'border border-[#DFD5FA] bg-[#F5F1FF] hover:bg-[#EAE1FF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14]'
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
                  className={`px-3.5 py-2 rounded-full font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap transition-colors ${
                    drawerSummary.user.isBanned
                      ? 'border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 ecube:border-emerald-600/35 ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:text-[#0C0C14]'
                      : 'border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:text-[#0C0C14]'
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
              <div className="pt-4 border-t border-[#EAE1FF] ecube:border-[#E2E2EC] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
                    {t.adminDrawerStorageSplit}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#5423B8] ecube:text-[#0C0C14]">
                    {drawerSummary.storageLabel}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 font-mono tabular-nums">
                  <div className="p-3 rounded-2xl bg-[#FAF8FF] border border-[#EAE1FF] ecube:bg-[#F7F7FA] ecube:border-[#DCDCE6]">
                    <p className="text-[10px] text-[#7C719E] ecube:text-[#4A4A58]">{t.adminDriveLabel}</p>
                    <p className="text-xs font-bold text-[#1E1B4B] ecube:text-[#0C0C14] mt-0.5">
                      {drawerFileCounts.drive}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#FAF8FF] border border-[#EAE1FF] ecube:bg-[#F7F7FA] ecube:border-[#DCDCE6]">
                    <p className="text-[10px] text-amber-600 ecube:text-amber-700">{t.adminLockerLabel}</p>
                    <p className="text-xs font-bold text-[#1E1B4B] ecube:text-[#0C0C14] mt-0.5">
                      {drawerFileCounts.locker}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-[#FAF8FF] border border-[#EAE1FF] ecube:bg-[#F7F7FA] ecube:border-[#DCDCE6]">
                    <p className="text-[10px] text-red-600 ecube:text-red-600">{t.adminTrashLabel}</p>
                    <p className="text-xs font-bold text-[#1E1B4B] ecube:text-[#0C0C14] mt-0.5">
                      {drawerFileCounts.trash}
                    </p>
                  </div>
                </div>
              </div>

              {/* Recent Files */}
              <div className="pt-4 border-t border-[#EAE1FF] ecube:border-[#E2E2EC] space-y-2.5">
                <p className="font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
                  {t.adminDrawerRecentFiles}
                </p>
                {drawerRecentFiles.length === 0 ? (
                  <p className="text-[#7C719E] ecube:text-[#4A4A58] py-4">{t.adminDrawerNoFiles}</p>
                ) : (
                  <div className="divide-y divide-[#F0E9FE] border border-[#EAE1FF] ecube:divide-[#E2E2EC] ecube:border-[#DCDCE6] rounded-2xl overflow-hidden bg-white ecube:bg-white">
                    {drawerRecentFiles.map((file) => (
                      <div
                        key={file.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 bg-white hover:bg-[#FAF8FF] ecube:bg-white ecube:hover:bg-[#F7F7FA] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onPreviewFile(file)}
                          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer flex-1"
                        >
                          <FileThumbnailBox file={file} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="font-semibold text-[#1E1B4B] ecube:text-[#0C0C14] truncate">
                                {file.name}
                              </p>
                              {isUserPurgedFile(file) && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border border-red-200 bg-red-50 text-red-700 ecube:border-red-600/35 ecube:bg-red-50 ecube:text-[#0C0C14] text-[9px] font-semibold shrink-0">
                                  {t.adminUserPurgedBadge}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-mono tabular-nums text-[#7C719E] ecube:text-[#4A4A58]">
                              {formatFileSize(file.sizeBytes)} · {formatShortDate(file.updatedAtMs)}
                            </p>
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPreviewFile(file)}
                            aria-label={t.preview}
                            className="p-1.5 rounded-full text-[#7C719E] hover:text-[#5423B8] hover:bg-[#F5F1FF] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14] ecube:hover:bg-[#EAEAF2] transition-colors cursor-pointer"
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
                              className="p-1.5 rounded-full text-[#7C719E] hover:text-emerald-700 hover:bg-emerald-50 ecube:text-[#4A4A58] ecube:hover:text-emerald-700 ecube:hover:bg-emerald-50 transition-colors cursor-pointer"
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
                              className="p-1.5 rounded-full text-[#7C719E] hover:text-red-600 hover:bg-red-50 ecube:text-[#4A4A58] ecube:hover:text-red-600 ecube:hover:bg-red-50 transition-colors cursor-pointer"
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
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-[#1E1B4B]/40 ecube:bg-[#0C0C14]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={t.adminCmdTitle}
          onClick={() => setCommandOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-[#DFD5FA] bg-white shadow-[0_24px_60px_rgba(84,35,184,0.22)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_24px_60px_rgba(12,12,20,0.18)] overflow-hidden"
          >
            <div className="px-4 py-3.5 border-b border-[#EAE1FF] bg-[#FAF8FF] ecube:border-[#E2E2EC] ecube:bg-[#F7F7FA] flex items-center gap-2.5">
              <Search className="w-4 h-4 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" aria-hidden="true" />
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
                className="flex-1 bg-transparent text-sm text-[#1E1B4B] placeholder:text-[#8E82B4] ecube:text-[#0C0C14] ecube:placeholder:text-[#4A4A58] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="font-mono text-[10px] px-2 py-0.5 rounded-full border border-[#DFD5FA] bg-white text-[#5423B8] hover:bg-[#F2ECFF] ecube:border-[#DCDCE6] ecube:bg-white ecube:text-[#0C0C14] ecube:hover:bg-[#EAEAF2] transition-colors cursor-pointer"
              >
                ESC
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-[#F0E9FE] ecube:divide-[#E2E2EC]">
              {commandEntries.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#7C719E] ecube:text-[#4A4A58]">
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
                        ? 'bg-[#E9E2FF] text-[#1E1B4B] ecube:bg-[#EAEAF2] ecube:text-[#0C0C14]'
                        : 'text-[#312E81] hover:bg-[#FAF8FF] ecube:text-[#4A4A58] ecube:hover:bg-[#F7F7FA] ecube:hover:text-[#0C0C14]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{entry.title}</p>
                      <p className="text-[11px] font-mono text-[#7C719E] ecube:text-[#4A4A58] truncate">
                        {entry.section} · {entry.subtitle}
                      </p>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" aria-hidden="true" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bottom-right subtle Flade Purple / Ecube wave accent */}
      <div className="w-44 h-28 fixed bottom-0 right-0 pointer-events-none z-0 opacity-75">
        <CornerUploadWave />
      </div>

      {actionConfirmModals}
    </div>
  );
}
