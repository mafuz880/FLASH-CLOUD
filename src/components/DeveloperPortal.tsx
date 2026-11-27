import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  Eye,
  File as FileIcon,
  FileText,
  Files,
  Film,
  Image as ImageIcon,
  Lock,
  LogOut,
  Menu,
  Music,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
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
  buildAdminUsersCsv,
  buildGalleryThumbnailUrl,
  buildStorageUrl,
  computeAdminUserSummaries,
  computePlatformStorageBreakdown,
  filterAdminDirectory,
  formatFileSize,
  formatShortDate,
  isDeveloperAdminEmail,
} from '../utils/cloudLogic';
import { FlashCloudLogoIcon } from './BrandMark';
import { InspectUserWorkspace } from './InspectUserWorkspace';

type ConsoleTab = 'users' | 'analytics' | 'files';
type AuditScopeFilter = 'all' | 'drive' | 'locker' | 'trash' | 'image' | 'video' | 'document';

interface DeveloperPortalProps {
  adminEmail: string;
  adminPhotoUrl?: string;
  users: UserProfile[];
  folders: CloudFolder[];
  files: CloudFile[];
  loading: boolean;
  errorMsg: string | null;
  onDismissError: () => void;
  onToggleBanUser: (targetUser: UserProfile, nextBanned: boolean) => Promise<void>;
  onPreviewFile: (file: CloudFile) => void;
  onExit: () => void;
}

const CATEGORY_META: Array<{
  id: FileCategory;
  label: string;
  barClass: string;
  iconColor: string;
}> = [
  { id: 'image', label: 'Photos & Images', barClass: 'bg-[#8B5CF6]', iconColor: 'text-violet-400' },
  { id: 'video', label: 'Videos', barClass: 'bg-indigo-400', iconColor: 'text-indigo-400' },
  { id: 'document', label: 'Documents', barClass: 'bg-sky-400', iconColor: 'text-sky-400' },
  { id: 'audio', label: 'Audio', barClass: 'bg-emerald-400', iconColor: 'text-emerald-400' },
  { id: 'other', label: 'Archives & Other', barClass: 'bg-slate-400', iconColor: 'text-slate-400' },
];

function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : plural || `${singular}s`}`;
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
  lg: 'w-11 h-11 text-sm',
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
      className={`${sizeClass} rounded-full overflow-hidden bg-gradient-to-br from-[#7C3AED]/25 to-[#4F46E5]/15 border border-[#7C3AED]/40 text-violet-200 font-bold flex items-center justify-center shrink-0 ${className}`}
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
  if (file.isLocked) return <Lock className={`${className} text-amber-400`} aria-hidden="true" />;
  if (file.isTrashed) return <Trash2 className={`${className} text-red-400`} aria-hidden="true" />;
  if (file.category === 'image') return <ImageIcon className={`${className} text-violet-400`} aria-hidden="true" />;
  if (file.category === 'video') return <Film className={`${className} text-indigo-400`} aria-hidden="true" />;
  if (file.category === 'audio') return <Music className={`${className} text-emerald-400`} aria-hidden="true" />;
  if (file.category === 'document') return <FileText className={`${className} text-sky-400`} aria-hidden="true" />;
  return <FileIcon className={`${className} text-slate-400`} aria-hidden="true" />;
}

function FileThumbnailBox({
  file,
  size = 'sm',
}: {
  file: CloudFile;
  size?: 'sm' | 'card';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = !imgFailed ? getImageThumbSrc(file) : null;

  if (size === 'card') {
    return (
      <div className="relative aspect-[16/10] w-full bg-[#0C0F16] border-b border-[#1D2433] flex items-center justify-center overflow-hidden p-2">
        {src ? (
          <img
            src={src}
            alt={file.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="max-w-full max-h-full rounded-md object-contain"
          />
        ) : (
          <CategoryGlyph file={file} className="w-7 h-7" />
        )}
      </div>
    );
  }

  return (
    <div className="w-9 h-9 rounded-lg bg-[#161B26] border border-[#242D3F] flex items-center justify-center overflow-hidden shrink-0 p-0.5">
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
}: {
  driveBytes: number;
  lockerBytes: number;
  trashBytes: number;
  totalBytes: number;
  totalLabel: string;
}) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    if (totalBytes <= 0) return [];
    const items = [
      { id: 'drive', label: 'Standard Drive', bytes: driveBytes, color: '#8B5CF6' },
      { id: 'locker', label: 'Private Locker', bytes: lockerBytes, color: '#F59E0B' },
      { id: 'trash', label: 'Trash', bytes: trashBytes, color: '#EF4444' },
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
          stroke="#19202E"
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
        <span className="text-[11px] font-medium text-slate-400">Total Used</span>
        <span className="text-base font-bold font-mono tabular-nums text-white leading-tight mt-0.5">
          {totalLabel}
        </span>
      </div>
    </div>
  );
}

export function DeveloperPortal({
  adminEmail,
  adminPhotoUrl = '',
  users,
  folders,
  files,
  loading,
  errorMsg,
  onDismissError,
  onToggleBanUser,
  onPreviewFile,
  onExit,
}: DeveloperPortalProps) {
  const [activeTab, setActiveTab] = useState<ConsoleTab>('users');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AdminUserFilter>('all');
  const [sortBy, setSortBy] = useState<AdminUserSort>('storage_desc');
  const [csvExported, setCsvExported] = useState(false);
  const [copiedUid, setCopiedUid] = useState<string>('');

  const [selectedUserId, setSelectedUserId] = useState<string>('');

  const [auditSearch, setAuditSearch] = useState('');
  const [auditScope, setAuditScope] = useState<AuditScopeFilter>('all');

  const [banConfirmTarget, setBanConfirmTarget] = useState<{
    user: UserProfile;
    nextBanned: boolean;
  } | null>(null);
  const [banBusy, setBanBusy] = useState(false);
  const [banActionError, setBanActionError] = useState<string | null>(null);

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

  const inspectedSummary: AdminUserSummary | null = useMemo(
    () => userSummaries.find((s) => s.user.uid === selectedUserId) || null,
    [userSummaries, selectedUserId]
  );

  const topConsumers = useMemo(
    () => [...userSummaries].sort((a, b) => b.totalBytes - a.totalBytes).slice(0, 8),
    [userSummaries]
  );

  const auditedFiles = useMemo(() => {
    const needle = auditSearch.trim().toLowerCase();
    return files
      .filter((file) => {
        if (auditScope === 'drive' && (file.isLocked || file.isTrashed)) return false;
        if (auditScope === 'locker' && (!file.isLocked || file.isTrashed)) return false;
        if (auditScope === 'trash' && !file.isTrashed) return false;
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
  }, [files, auditSearch, auditScope, usersById]);

  const handleSelectUser = (uid: string) => {
    setSelectedUserId(uid);
    setActiveTab('users');
    setMobileMenuOpen(false);
  };

  const handleSwitchConsoleTab = (tab: ConsoleTab) => {
    setActiveTab(tab);
    setSelectedUserId('');
    setMobileMenuOpen(false);
  };

  const handleCopyUid = async (uid: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(uid);
      }
    } catch {
      // Fallback safely ignored in restricted contexts
    }
    setCopiedUid(uid);
    window.setTimeout(() => {
      setCopiedUid((curr) => (curr === uid ? '' : curr));
    }, 1800);
  };

  const handleExportCsv = () => {
    const csv = buildAdminUsersCsv(filteredDirectory);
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
    if (!banConfirmTarget) return;
    setBanBusy(true);
    setBanActionError(null);
    try {
      await onToggleBanUser(banConfirmTarget.user, banConfirmTarget.nextBanned);
      setBanConfirmTarget(null);
    } catch (err) {
      setBanActionError(err instanceof Error ? err.message : 'Failed to update account status.');
    } finally {
      setBanBusy(false);
    }
  };

  const drivePct =
    storageBreakdown.totalBytes > 0
      ? Math.round((storageBreakdown.driveBytes / storageBreakdown.totalBytes) * 100)
      : 0;
  const lockerPct =
    storageBreakdown.totalBytes > 0
      ? Math.round((storageBreakdown.lockerBytes / storageBreakdown.totalBytes) * 100)
      : 0;
  const trashPct =
    storageBreakdown.totalBytes > 0
      ? Math.max(0, 100 - drivePct - lockerPct)
      : 0;

  const navItems: Array<{
    id: ConsoleTab;
    label: string;
    shortLabel: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'users', label: 'Users & Directory', shortLabel: 'Users', count: platformMetrics.totalUsers, icon: Users },
    { id: 'analytics', label: 'Storage Analytics', shortLabel: 'Analytics', count: platformMetrics.totalFolders, icon: BarChart3 },
    { id: 'files', label: 'All Files Audit', shortLabel: 'Audit', count: platformMetrics.totalFiles, icon: Files },
  ];

  const activeNavMeta = navItems.find((item) => item.id === activeTab) || navItems[0];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0C0F16] text-slate-100">
      {/* Console Brand */}
      <div className="h-14 px-5 border-b border-[#1B2230] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#7C3AED]/15 border border-[#7C3AED]/40 text-[#A78BFA] flex items-center justify-center shrink-0">
            <FlashCloudLogoIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-white tracking-tight truncate leading-tight">
              Flash Cloud
            </p>
            <p className="text-[11px] font-medium text-slate-400 truncate leading-tight">
              Developer Console
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close console menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#161B26] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav aria-label="Developer portal navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <p className="px-3 pb-1.5 text-[11px] font-medium text-slate-500">
          Workspace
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
                  ? 'bg-[#171D2B] text-white'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-[#121621]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isCurrentTab ? 'text-violet-400' : 'text-slate-500'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  isCurrentTab ? 'text-violet-300' : 'text-slate-500'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}

        {inspectedSummary && (
          <div className="pt-5 mt-5 border-t border-[#1B2230] px-3 space-y-2">
            <p className="text-[11px] font-medium text-slate-500">Active Inspection</p>
            <div className="flex items-center gap-2.5 min-w-0">
              <UserAvatar
                photoURL={inspectedSummary.user.photoURL}
                username={inspectedSummary.user.username}
                email={inspectedSummary.user.email}
                size="xs"
              />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-white truncate">
                  @{inspectedSummary.user.username}
                </p>
                <p className="text-[11px] font-mono text-slate-400 truncate">
                  {inspectedSummary.user.email}
                </p>
              </div>
            </div>
            <p className="text-[11px] font-mono tabular-nums text-violet-300">
              {inspectedSummary.storageLabel} · {pluralize(inspectedSummary.totalFiles, 'file')}
            </p>
          </div>
        )}
      </nav>

      {/* Admin Identity Footer */}
      <div className="p-4 border-t border-[#1B2230] space-y-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <UserAvatar
            photoURL={
              adminPhotoUrl ||
              users.find((u) => isDeveloperAdminEmail(u.email))?.photoURL ||
              ''
            }
            username={
              users.find((u) => isDeveloperAdminEmail(u.email))?.username || 'Admin'
            }
            email={adminEmail}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300">
              <ShieldCheck className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
              <span>Verified Admin</span>
            </p>
            <p className="text-[11px] font-mono text-slate-400 truncate">{adminEmail}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#232B3D] bg-[#121620] hover:bg-[#191F2E] text-xs font-medium text-slate-200 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Return to Drive</span>
        </button>
      </div>
    </div>
  );

  if (inspectedSummary) {
    return (
      <InspectUserWorkspace
        user={inspectedSummary.user}
        folders={folders}
        files={files}
        onPreviewFile={onPreviewFile}
        onExitInspect={() => setSelectedUserId('')}
      />
    );
  }

  return (
    <div
      data-testid="developer-portal"
      className="min-h-screen w-full bg-[#090B10] text-slate-100 flex"
    >
      {/* Desktop Console Sidebar (248px) */}
      <aside className="hidden lg:block w-[248px] shrink-0 border-r border-[#1B2230] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-[264px] max-w-[85vw] h-full border-r border-[#1B2230] z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Console Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 h-14 border-b border-[#1B2230] bg-[#090B10]/90 backdrop-blur-md">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-4">
            {/* Left: Menu trigger + Crisp Breadcrumb */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                data-testid="admin-mobile-menu"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open console navigation"
                className="lg:hidden p-1.5 rounded-lg border border-[#232B3D] bg-[#10141D] text-slate-200 hover:bg-[#181E2C] cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>

              <nav aria-label="Developer portal breadcrumb" className="flex items-center gap-1.5 text-[13px] min-w-0">
                <button
                  type="button"
                  onClick={() => handleSwitchConsoleTab('users')}
                  className={`font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    activeTab !== 'users'
                      ? 'text-slate-400 hover:text-white'
                      : 'text-white'
                  }`}
                >
                  Developer Portal
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
                <span className="text-slate-200 font-medium whitespace-nowrap shrink-0">
                  <span className="sm:hidden">{activeNavMeta.shortLabel}</span>
                  <span className="hidden sm:inline">{activeNavMeta.label}</span>
                </span>
              </nav>
            </div>

            {/* Right: Single Primary Action */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                data-testid="exit-developer-portal"
                onClick={onExit}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Exit Portal</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/35 bg-red-950/35 px-4 py-3 flex items-start justify-between gap-3 text-xs text-red-200"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed [overflow-wrap:anywhere]">{errorMsg}</p>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error"
                className="p-1 rounded-md text-red-300 hover:bg-red-500/20 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Overview KPI Panel (shown on Platform Overview views only; hidden inside single-user inspector) */}
          {!inspectedSummary && (
            <section
              aria-label="Platform overview metrics"
              className="rounded-xl border border-[#1D2433] bg-[#0F131C] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] overflow-hidden"
            >
              {/* Crisp 1px gap-grid ensures symmetric borders on mobile 2x2 and desktop 4x1 */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#1D2433]">
                <div className="bg-[#0F131C] p-4 sm:p-5">
                  <p className="text-xs font-medium text-slate-400">Total Users</p>
                  <p
                    data-testid="admin-kpi-total-users"
                    className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-white"
                  >
                    {loading ? '—' : platformMetrics.totalUsers}
                  </p>
                  <p className="mt-1 text-xs text-slate-400 tabular-nums">
                    {platformMetrics.activeCount} active · {platformMetrics.bannedCount} banned
                  </p>
                </div>

                <div className="bg-[#0F131C] p-4 sm:p-5">
                  <p className="text-xs font-medium text-slate-400">Platform Storage</p>
                  <p
                    data-testid="admin-kpi-total-storage"
                    className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-violet-300"
                  >
                    {loading ? '—' : platformMetrics.totalStorageLabel}
                  </p>
                  <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
                    Drive {drivePct}% · Locker {lockerPct}%
                  </p>
                </div>

                <div className="bg-[#0F131C] p-4 sm:p-5">
                  <p className="text-xs font-medium text-slate-400">Stored Files</p>
                  <p
                    data-testid="admin-kpi-total-files"
                    className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-white"
                  >
                    {loading ? '—' : platformMetrics.totalFiles}
                  </p>
                  <p className="mt-1 text-xs text-slate-400 tabular-nums">
                    {pluralize(platformMetrics.totalFolders, 'folder')} · {platformMetrics.lockedCount} locked
                  </p>
                </div>

                <div className="bg-[#0F131C] p-4 sm:p-5">
                  <p className="text-xs font-medium text-slate-400">Suspended Accounts</p>
                  <p
                    data-testid="admin-kpi-banned-users"
                    className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                      platformMetrics.bannedCount > 0 ? 'text-red-400' : 'text-white'
                    }`}
                  >
                    {loading ? '—' : platformMetrics.bannedCount}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Real-time enforcement
                  </p>
                </div>
              </div>

              {/* Integrated Storage Allocation Bar */}
              <div className="border-t border-[#1D2433] bg-[#0C0F16] px-4 sm:px-5 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-[#8B5CF6]" aria-hidden="true" />
                    <span>Drive {formatFileSize(storageBreakdown.driveBytes)} ({drivePct}%)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-amber-500" aria-hidden="true" />
                    <span>Locker {formatFileSize(storageBreakdown.lockerBytes)} ({lockerPct}%)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-red-500" aria-hidden="true" />
                    <span>Trash {formatFileSize(storageBreakdown.trashBytes)} ({trashPct}%)</span>
                  </span>
                </div>
                <div className="h-1.5 w-full md:w-64 lg:w-80 rounded-full bg-[#090B10] border border-[#1D2433] overflow-hidden flex shrink-0">
                  {storageBreakdown.totalBytes > 0 ? (
                    <>
                      {storageBreakdown.driveBytes > 0 && (
                        <div
                          className="h-full bg-[#8B5CF6]"
                          style={{
                            width: `${Math.max(
                              2,
                              (storageBreakdown.driveBytes / storageBreakdown.totalBytes) * 100
                            )}%`,
                          }}
                        />
                      )}
                      {storageBreakdown.lockerBytes > 0 && (
                        <div
                          className="h-full bg-amber-500"
                          style={{
                            width: `${Math.max(
                              2,
                              (storageBreakdown.lockerBytes / storageBreakdown.totalBytes) * 100
                            )}%`,
                          }}
                        />
                      )}
                      {storageBreakdown.trashBytes > 0 && (
                        <div
                          className="h-full bg-red-500"
                          style={{
                            width: `${Math.max(
                              2,
                              (storageBreakdown.trashBytes / storageBreakdown.totalBytes) * 100
                            )}%`,
                          }}
                        />
                      )}
                    </>
                  ) : (
                    <div className="h-full w-full bg-[#192030]" />
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Main Analytics / Audit / Users Directory Switch */}
          {activeTab === 'analytics' ? (
            /* Storage Analytics View */
            <section data-testid="admin-storage-analytics" className="space-y-6">
              <div>
                <h1 className="text-xl font-bold text-white tracking-tight">Storage Analytics</h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Real-time capacity breakdown across storage vaults, media types, and top consumers.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Vault Share Donut Panel */}
                <div className="lg:col-span-5 border border-[#1D2433] rounded-xl bg-[#0F131C] p-5 flex flex-col justify-between gap-5">
                  <div>
                    <h2 className="text-sm font-semibold text-white">Vault Distribution</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Standard Drive vs Private Locker & Trash
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-6">
                    <StorageDonutChart
                      driveBytes={storageBreakdown.driveBytes}
                      lockerBytes={storageBreakdown.lockerBytes}
                      trashBytes={storageBreakdown.trashBytes}
                      totalBytes={storageBreakdown.totalBytes}
                      totalLabel={platformMetrics.totalStorageLabel}
                    />

                    <div className="w-full space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-2 text-slate-200">
                          <span className="w-2.5 h-2.5 rounded-xs bg-[#8B5CF6]" aria-hidden="true" />
                          <span>Standard Drive</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {formatFileSize(storageBreakdown.driveBytes)} ({drivePct}%)
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-2 text-slate-200">
                          <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
                          <span>Private Locker</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {formatFileSize(storageBreakdown.lockerBytes)} ({lockerPct}%)
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-2 text-slate-200">
                          <span className="w-2.5 h-2.5 rounded-xs bg-red-500" aria-hidden="true" />
                          <span>Trash</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {formatFileSize(storageBreakdown.trashBytes)} ({trashPct}%)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Storage by File Category */}
                <div className="lg:col-span-7 border border-[#1D2433] rounded-xl bg-[#0F131C] overflow-hidden">
                  <div className="p-5 border-b border-[#1D2433]">
                    <h2 className="text-sm font-semibold text-white">Storage by File Category</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Distribution across all Drive, Locker, and Trash uploads
                    </p>
                  </div>
                  <div className="p-5 space-y-4">
                    {CATEGORY_META.map((cat) => {
                      const stats = storageBreakdown.byCategory[cat.id];
                      const share =
                        storageBreakdown.totalBytes > 0
                          ? Math.round((stats.bytes / storageBreakdown.totalBytes) * 100)
                          : 0;
                      return (
                        <div key={cat.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-200">{cat.label}</span>
                            <span className="font-mono tabular-nums text-slate-300">
                              {pluralize(stats.count, 'file')} · {formatFileSize(stats.bytes)} ({share}%)
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[#090B10] border border-[#1D2433] overflow-hidden">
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
              <div className="border border-[#1D2433] rounded-xl bg-[#0F131C] overflow-hidden">
                <div className="p-5 border-b border-[#1D2433]">
                  <h2 className="text-sm font-semibold text-white">Top Storage Consumers</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Select any consumer row to inspect their Drive and Private Locker items
                  </p>
                </div>
                {topConsumers.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-400">
                    No user accounts registered yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[#1D2433]">
                    {topConsumers.map((entry, index) => {
                      const pct =
                        maxUserBytes > 0
                          ? Math.round((entry.totalBytes / maxUserBytes) * 100)
                          : 0;
                      return (
                        <button
                          key={entry.user.uid}
                          type="button"
                          onClick={() => handleSelectUser(entry.user.uid)}
                          className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <span className="w-6 text-xs font-mono tabular-nums text-slate-500 shrink-0">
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
                                <span className="text-xs font-semibold text-white truncate">
                                  @{entry.user.username || 'unnamed'}
                                  <span className="ml-2 font-mono font-normal text-slate-400 hidden sm:inline">
                                    {entry.user.email}
                                  </span>
                                </span>
                                <span className="text-xs font-mono tabular-nums font-semibold text-violet-300 shrink-0">
                                  {entry.storageLabel}
                                </span>
                              </div>
                              <div className="mt-2 h-1.5 w-full rounded-full bg-[#090B10] overflow-hidden">
                                <div
                                  className="h-full bg-[#8B5CF6]"
                                  style={{ width: `${entry.totalBytes > 0 ? Math.max(2, pct) : 0}%` }}
                                />
                              </div>
                            </div>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          ) : activeTab === 'files' ? (
            /* Platform-Wide All Files Audit View */
            <section data-testid="admin-all-files-audit" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-white tracking-tight">All Files Audit</h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Platform-wide file inventory across Standard Drive, Private Locker, and Trash.
                  </p>
                </div>
              </div>

              <div className="border border-[#1D2433] rounded-xl bg-[#0F131C] overflow-hidden">
                <div className="p-4 sm:px-5 border-b border-[#1D2433] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="relative flex-1 sm:max-w-xs">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Search file name, owner, email..."
                      aria-label="Search all platform files"
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#232B3D] bg-[#090B10] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  <select
                    aria-label="Filter files by scope or type"
                    value={auditScope}
                    onChange={(e) => setAuditScope(e.target.value as AuditScopeFilter)}
                    className="px-3 py-2 rounded-lg border border-[#232B3D] bg-[#090B10] text-xs font-medium text-slate-200 focus:outline-none focus:border-violet-500 cursor-pointer"
                  >
                    <option value="all">Scope: All Files</option>
                    <option value="drive">Standard Drive</option>
                    <option value="locker">Private Locker</option>
                    <option value="trash">Trash</option>
                    <option value="image">Photos Only</option>
                    <option value="video">Videos Only</option>
                    <option value="document">Documents Only</option>
                  </select>
                </div>

                {auditedFiles.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <Files className="w-8 h-8 text-slate-500 mx-auto" />
                    <p className="text-sm font-semibold text-slate-200">
                      {files.length === 0 ? 'No files uploaded platform-wide yet' : 'No files match this filter'}
                    </p>
                    {(auditSearch || auditScope !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuditSearch('');
                          setAuditScope('all');
                        }}
                        className="px-4 py-2 rounded-lg border border-[#232B3D] bg-[#151A26] hover:bg-[#1C2333] text-xs font-semibold text-slate-200 cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#1D2433] bg-[#0C0F16] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <th className="py-3 px-4">File</th>
                          <th className="py-3 px-4">Owner</th>
                          <th className="py-3 px-4">Location</th>
                          <th className="py-3 px-4 text-right">Size</th>
                          <th className="py-3 px-4 text-right">Updated</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1D2433] text-xs">
                        {auditedFiles.map((file) => {
                          const owner = usersById.get(file.ownerId);
                          const downloadUrl = getFileDownloadUrl(file);
                          return (
                            <tr
                              key={file.id}
                              data-testid={`audit-file-row-${file.id}`}
                              className="hover:bg-white/[0.03] transition-colors"
                            >
                              <td className="py-3 px-4">
                                <button
                                  type="button"
                                  onClick={() => onPreviewFile(file)}
                                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                                >
                                  <FileThumbnailBox file={file} size="sm" />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-white truncate max-w-[220px] sm:max-w-[300px]">
                                      {file.name}
                                    </p>
                                    <p className="text-[11px] font-mono text-slate-400 truncate max-w-[220px]">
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
                                    onClick={() => handleSelectUser(owner.uid)}
                                    className="inline-flex items-center gap-2.5 text-left hover:text-violet-300 transition-colors cursor-pointer max-w-[230px]"
                                  >
                                    <UserAvatar
                                      photoURL={owner.photoURL}
                                      username={owner.username}
                                      email={owner.email}
                                      size="xs"
                                    />
                                    <div className="min-w-0">
                                      <span className="font-semibold text-violet-300 block truncate">
                                        @{owner.username || 'unnamed'}
                                      </span>
                                      <span className="text-[11px] font-mono text-slate-400 block truncate max-w-[180px]">
                                        {owner.email}
                                      </span>
                                    </div>
                                  </button>
                                ) : (
                                  <span className="font-mono text-slate-400">{file.ownerId}</span>
                                )}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">
                                {file.isTrashed ? (
                                  <span className="text-red-400">Trash</span>
                                ) : file.isLocked ? (
                                  <span className="text-amber-400">Private Locker</span>
                                ) : (
                                  <span>Standard Drive</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-violet-300 whitespace-nowrap">
                                {formatFileSize(file.sizeBytes)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                                {formatShortDate(file.updatedAtMs)}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onPreviewFile(file)}
                                    aria-label={`Preview ${file.name}`}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#232B3D] bg-[#141925] hover:bg-[#1C2333] text-slate-200 font-medium cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span className="hidden sm:inline">Preview</span>
                                  </button>
                                  <a
                                    href={downloadUrl}
                                    download={file.name}
                                    aria-label={`Download ${file.name}`}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#232B3D] bg-[#141925] hover:bg-[#1C2333] text-slate-200 font-medium"
                                  >
                                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span className="hidden sm:inline">Download</span>
                                  </a>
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
            /* Default View: Registered Users Directory */
            <section className="space-y-4">
              {/* Crisp Page Title Row + Primary Utility CTA */}
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-white tracking-tight">Registered Users</h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Inspect Drive folders, Private Locker items, or manage account access across all users.
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="admin-export-csv"
                  disabled={filteredDirectory.length === 0}
                  onClick={handleExportCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#232B3D] bg-[#121620] hover:bg-[#191F2E] text-xs font-semibold text-slate-200 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  {csvExported ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      <span className="text-emerald-300">Exported CSV</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Export CSV</span>
                    </>
                  )}
                </button>
              </div>

              <div className="border border-[#1D2433] rounded-xl bg-[#0F131C] overflow-hidden">
                {/* Single-line Desktop Toolbar */}
                <div className="p-4 sm:px-5 border-b border-[#1D2433] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div className="relative w-full lg:w-80">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search username, email, phone..."
                      aria-label="Search registered users"
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#232B3D] bg-[#090B10] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div
                      role="tablist"
                      aria-label="Filter users by account status"
                      className="inline-flex items-center gap-1 p-1 rounded-lg border border-[#232B3D] bg-[#090B10]"
                    >
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'active', label: 'Active' },
                          { id: 'banned', label: 'Banned' },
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
                              : 'text-slate-400 hover:text-slate-100'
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
                      className="px-3 py-2 rounded-lg border border-[#232B3D] bg-[#090B10] text-xs font-medium text-slate-200 focus:outline-none focus:border-violet-500 cursor-pointer"
                    >
                      <option value="storage_desc">Sort: Most Storage</option>
                      <option value="newest">Sort: Newest Account</option>
                      <option value="username_asc">Sort: Username A-Z</option>
                    </select>
                  </div>
                </div>

                {loading ? (
                  <div className="p-4 sm:p-5 space-y-2.5">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="h-12 rounded-lg bg-[#161B26] border border-[#1D2433] animate-pulse"
                      />
                    ))}
                  </div>
                ) : filteredDirectory.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <Users className="w-8 h-8 text-slate-500 mx-auto" />
                    <p className="text-sm font-semibold text-slate-200">
                      {users.length === 0 ? 'No registered users found yet' : 'No users match this filter'}
                    </p>
                    <p className="text-xs text-slate-400">
                      {users.length === 0
                        ? 'Accounts created with Google Sign-In will appear here.'
                        : 'Clear search or switch status filter to view all accounts.'}
                    </p>
                    {(searchQuery || statusFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setStatusFilter('all');
                        }}
                        className="px-4 py-2 rounded-lg border border-[#232B3D] bg-[#151A26] hover:bg-[#1C2333] text-xs font-semibold text-slate-200 cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Desktop High-Density Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#1D2433] bg-[#0C0F16] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                            <th className="py-3 px-4">Account</th>
                            <th className="py-3 px-4">Contact</th>
                            <th className="py-3 px-4 text-right">Files / Folders</th>
                            <th className="py-3 px-4 text-right">Storage Used</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1D2433] text-xs">
                          {filteredDirectory.map((entry) => {
                            const isSelfAdmin = isDeveloperAdminEmail(entry.user.email);
                            const isBanned = Boolean(entry.user.isBanned);
                            const relativePct =
                              maxUserBytes > 0
                                ? Math.round((entry.totalBytes / maxUserBytes) * 100)
                                : 0;
                            return (
                              <tr
                                key={entry.user.uid}
                                data-testid={`admin-user-row-${entry.user.uid}`}
                                onClick={() => handleSelectUser(entry.user.uid)}
                                className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                              >
                                <td className="py-3.5 px-4">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <UserAvatar
                                      photoURL={entry.user.photoURL}
                                      username={entry.user.username}
                                      email={entry.user.email}
                                      size="sm"
                                    />
                                    <div className="min-w-0">
                                      <div className="font-semibold text-white truncate max-w-[180px]">
                                        {entry.user.username || 'Unnamed User'}
                                      </div>
                                      <button
                                        type="button"
                                        data-testid={`copy-uid-${entry.user.uid}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleCopyUid(entry.user.uid);
                                        }}
                                        title="Copy UID"
                                        className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 hover:text-violet-300 cursor-pointer"
                                      >
                                        <span className="truncate max-w-[130px]">{entry.user.uid}</span>
                                        {copiedUid === entry.user.uid ? (
                                          <span className="text-emerald-400 font-sans font-medium">Copied</span>
                                        ) : (
                                          <Copy className="w-3 h-3" aria-hidden="true" />
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="font-mono text-slate-200 truncate max-w-[230px]">
                                    {entry.user.email}
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                                    {entry.user.phone || '—'}
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-right">
                                  <div className="font-mono tabular-nums text-slate-200">
                                    {entry.totalFiles} / {entry.totalFolders}
                                  </div>
                                  {entry.lockedFiles + entry.lockedFolders > 0 && (
                                    <div className="text-[11px] font-mono tabular-nums text-amber-400">
                                      {entry.lockedFiles + entry.lockedFolders} locked
                                    </div>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-right">
                                  <div className="inline-flex flex-col items-end gap-1.5 min-w-[110px]">
                                    <span className="font-mono tabular-nums font-semibold text-violet-300">
                                      {entry.storageLabel}
                                    </span>
                                    <div className="w-24 h-1 rounded-full bg-[#090B10] overflow-hidden">
                                      <div
                                        className="h-full bg-[#8B5CF6]"
                                        style={{
                                          width: `${
                                            entry.totalBytes > 0 ? Math.max(6, relativePct) : 0
                                          }%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4">
                                  {isBanned ? (
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-red-400">
                                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Banned</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Active</span>
                                    </span>
                                  )}
                                </td>
                                <td
                                  className="py-3.5 px-4 text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      data-testid={`admin-inspect-user-${entry.user.uid}`}
                                      onClick={() => handleSelectUser(entry.user.uid)}
                                      className="px-3 py-1.5 rounded-lg border border-[#232B3D] bg-[#141925] hover:bg-[#1C2333] text-slate-100 font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      Inspect
                                    </button>
                                    <button
                                      type="button"
                                      data-testid={`admin-ban-toggle-${entry.user.uid}`}
                                      disabled={isSelfAdmin}
                                      title={
                                        isSelfAdmin
                                          ? 'Developer admin account cannot be banned'
                                          : isBanned
                                          ? 'Restore account access'
                                          : 'Ban this user account'
                                      }
                                      onClick={() => {
                                        setBanActionError(null);
                                        setBanConfirmTarget({
                                          user: entry.user,
                                          nextBanned: !isBanned,
                                        });
                                      }}
                                      className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                                        isSelfAdmin
                                          ? 'border border-[#1D2433] bg-[#0B0E14] text-slate-500 cursor-not-allowed'
                                          : isBanned
                                          ? 'border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 cursor-pointer'
                                          : 'border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-300 cursor-pointer'
                                      }`}
                                    >
                                      {isSelfAdmin ? 'Admin' : isBanned ? 'Unban' : 'Ban'}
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
                    <div className="md:hidden divide-y divide-[#1D2433]">
                      {filteredDirectory.map((entry) => {
                        const isSelfAdmin = isDeveloperAdminEmail(entry.user.email);
                        const isBanned = Boolean(entry.user.isBanned);
                        const relativePct =
                          maxUserBytes > 0
                            ? Math.round((entry.totalBytes / maxUserBytes) * 100)
                            : 0;
                        return (
                          <div
                            key={entry.user.uid}
                            data-testid={`admin-user-card-${entry.user.uid}`}
                            onClick={() => handleSelectUser(entry.user.uid)}
                            className="p-4 space-y-3 hover:bg-white/[0.03] transition-colors cursor-pointer"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <UserAvatar
                                  photoURL={entry.user.photoURL}
                                  username={entry.user.username}
                                  email={entry.user.email}
                                  size="sm"
                                  className="mt-0.5"
                                />
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-white truncate">
                                    {entry.user.username || 'Unnamed User'}
                                  </p>
                                  <p className="text-xs font-mono text-slate-300 truncate">
                                    {entry.user.email}
                                  </p>
                                  <p className="text-xs font-mono tabular-nums text-slate-400 mt-0.5">
                                    {entry.user.phone || 'No phone'}
                                  </p>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-sm font-mono tabular-nums font-bold text-violet-300">
                                  {entry.storageLabel}
                                </p>
                                <p className="text-[11px] font-mono tabular-nums text-slate-400">
                                  {pluralize(entry.totalFiles, 'file')} · {pluralize(entry.totalFolders, 'folder')}
                                </p>
                              </div>
                            </div>

                            <div className="h-1 w-full rounded-full bg-[#090B10] overflow-hidden">
                              <div
                                className="h-full bg-[#8B5CF6]"
                                style={{
                                  width: `${entry.totalBytes > 0 ? Math.max(5, relativePct) : 0}%`,
                                }}
                              />
                            </div>

                            <div
                              className="flex items-center justify-between gap-2 pt-0.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isBanned ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-400">
                                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Banned</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Active</span>
                                </span>
                              )}

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleSelectUser(entry.user.uid)}
                                  className="px-3 py-1.5 rounded-lg border border-[#232B3D] bg-[#141925] text-xs font-semibold text-slate-100 cursor-pointer"
                                >
                                  Inspect Data
                                </button>
                                <button
                                  type="button"
                                  disabled={isSelfAdmin}
                                  onClick={() => {
                                    setBanActionError(null);
                                    setBanConfirmTarget({
                                      user: entry.user,
                                      nextBanned: !isBanned,
                                    });
                                  }}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                                    isSelfAdmin
                                      ? 'border border-[#1D2433] bg-[#0B0E14] text-slate-500 cursor-not-allowed'
                                      : isBanned
                                      ? 'border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 cursor-pointer'
                                      : 'border border-red-500/35 bg-red-500/10 text-red-300 cursor-pointer'
                                  }`}
                                >
                                  {isSelfAdmin ? 'Admin' : isBanned ? 'Unban' : 'Ban'}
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

      {/* Ban / Unban Confirmation Modal */}
      {banConfirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-ban-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#232B3D] bg-[#0F131C] p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <ShieldAlert
                className={`w-5 h-5 ${
                  banConfirmTarget.nextBanned ? 'text-red-400' : 'text-emerald-400'
                }`}
                aria-hidden="true"
              />
              <h3 id="admin-ban-modal-title" className="text-base font-bold text-white">
                {banConfirmTarget.nextBanned
                  ? `Ban @${banConfirmTarget.user.username}?`
                  : `Unban @${banConfirmTarget.user.username}?`}
              </h3>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {banConfirmTarget.nextBanned
                ? `Suspending ${banConfirmTarget.user.email} immediately locks their Drive workspace and displays an Account Suspended notice with Helpline access.`
                : `Unbanning ${banConfirmTarget.user.email} immediately restores their full Flash Cloud access.`}
            </p>

            {banActionError && (
              <p
                role="alert"
                className="rounded-lg border border-red-500/35 bg-red-950/50 px-3 py-2 text-xs text-red-200"
              >
                {banActionError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={banBusy}
                onClick={() => setBanConfirmTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#232B3D] bg-[#151A26] text-xs font-semibold text-slate-200 hover:bg-[#1C2333] cursor-pointer disabled:opacity-50"
              >
                Cancel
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
                  ? 'Updating...'
                  : banConfirmTarget.nextBanned
                  ? 'Confirm Ban'
                  : 'Confirm Unban'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
