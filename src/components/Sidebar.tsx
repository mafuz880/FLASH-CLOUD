import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  File as FileIcon,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  LifeBuoy,
  Lock,
  LogOut,
  Mail,
  Music,
  Palette,
  Phone,
  Star,
  Trash2,
  Unlock,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { CloudFile, CloudFolder, NavSection, UserProfile } from '../types/cloud';
import { isAdminUser, isDeveloperAdminEmail, type AppTheme, type ResolvedRecentItem } from '../utils/cloudLogic';
import { AdminVerifiedBadge, FlashCloudLogoIcon, SidebarBottomWave, SidebarTopWave } from './BrandMark';
import { LanguageToggle, useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../theme/ThemeContext';
import type { SwipeDrawerVisualState } from '../hooks/useSwipeDrawer';

interface SidebarProps {
  activeSection: NavSection;
  activeFolderId?: string;
  activePreviewFileId?: string | null;
  lockerUnlocked?: boolean;
  inspectMode?: boolean;
  recentItems: ResolvedRecentItem[];
  onSelectSection: (section: NavSection) => void;
  onOpenRecentFolder: (folder: CloudFolder) => void;
  onOpenRecentFile: (file: CloudFile) => void;
  onOpenUpload: () => void;
  onOpenHelpline: () => void;
  onSignOut: () => void;
  onExitInspect?: () => void;
  profile: UserProfile;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  swipeState?: SwipeDrawerVisualState;
}

export function Sidebar({
  activeSection,
  activeFolderId = '',
  activePreviewFileId = null,
  lockerUnlocked = false,
  inspectMode = false,
  recentItems,
  onSelectSection,
  onOpenRecentFolder,
  onOpenRecentFile,
  onOpenUpload,
  onOpenHelpline,
  onSignOut,
  onExitInspect,
  profile,
  mobileOpen,
  onCloseMobile,
  swipeState,
}: SidebarProps) {
  const { t } = useLanguage();
  const { theme: activeTheme, setTheme } = useTheme();
  const [avatarFailed, setAvatarFailed] = useState(false);
  const isDragging = Boolean(swipeState?.isDragging);
  const wantsMounted = mobileOpen || isDragging;
  const [rendered, setRendered] = useState(wantsMounted);
  const [animateIn, setAnimateIn] = useState(wantsMounted);

  const selectableThemes: {
    id: AppTheme;
    label: string;
    swatchClass: string;
  }[] = [
    {
      id: 'flade-purple',
      label: t.themeFladePurple,
      swatchClass: 'from-[#5423B8] to-[#C4B5FD]',
    },
    {
      id: 'ecube',
      label: t.themeEcube,
      swatchClass: 'from-[#F4F4F8] to-[#0C0C14]',
    },
  ];

  const upcomingThemes: {
    id: string;
    label: string;
    swatchClass: string;
  }[] = [
    {
      id: 'midnight-neon',
      label: t.themeUpcomingMidnight,
      swatchClass: 'from-[#0F172A] to-[#06B6D4]',
    },
    {
      id: 'ocean-breeze',
      label: t.themeUpcomingOcean,
      swatchClass: 'from-[#0284C7] to-[#67E8F9]',
    },
    {
      id: 'sunset-rose',
      label: t.themeUpcomingSunset,
      swatchClass: 'from-[#BE123C] to-[#FB7185]',
    },
  ];

  const navItems: {
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'gallery', label: t.navGallery, icon: ImageIcon },
    { id: 'audio', label: t.navAudio, icon: Music },
    { id: 'files', label: t.navFiles, icon: Folder },
    { id: 'trash', label: t.navTrash, icon: Trash2 },
    { id: 'favourite', label: t.navFavourite, icon: Star },
  ];

  useEffect(() => {
    setAvatarFailed(false);
  }, [profile.photoURL]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  useEffect(() => {
    if (wantsMounted) {
      if (!rendered) {
        setRendered(true);
        setAnimateIn(isDragging);
      } else if (isDragging || mobileOpen) {
        setAnimateIn(true);
      }
      return;
    }

    setAnimateIn(false);
    if (!rendered) return;
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [wantsMounted, isDragging, mobileOpen, rendered]);

  useEffect(() => {
    if (!rendered || !wantsMounted || isDragging || animateIn) return;
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setAnimateIn(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [rendered, wantsMounted, isDragging, animateIn]);

  const initials = (profile.username || profile.email || 'U')
    .trim()
    .slice(0, 2)
    .toUpperCase();

  const sidebarContent = (
    <aside
      aria-label="Primary Sidebar"
      className="w-[248px] md:w-[208px] lg:w-[248px] h-full flex flex-col justify-between bg-gradient-to-b from-[#F5F1FF] via-[#FAF8FF] to-[#F1EBFF] ecube:bg-gradient-to-b ecube:from-[#F2F2F7] ecube:via-[#F7F7FA] ecube:to-[#ECECF3] border-r border-[#EAE1FF] ecube:border-[#DCDCE6] shadow-[4px_0_24px_rgba(84,35,184,0.06)] ecube:shadow-[4px_0_24px_rgba(12,12,20,0.06)] relative overflow-hidden select-none"
    >
      {/* Top Section: Wavy Brand Header + Navigation + Recent Opened + Locker + Actions */}
      <div className="flex-1 min-h-0 overflow-y-auto pb-2">
        <div className="relative h-[72px] lg:h-[76px] px-4 flex items-center justify-between text-white ecube:text-[#0C0C14]">
          <SidebarTopWave />
          <div className="relative z-10 flex items-center gap-2 lg:gap-2.5">
            <FlashCloudLogoIcon className="w-6 h-6 lg:w-7 lg:h-7 text-white ecube:text-[#0C0C14] shrink-0" />
            <div className="h-5 w-px bg-white/40 ecube:bg-[#0C0C14]/30" aria-hidden="true" />
            <span className="text-[14px] lg:text-[15px] font-extrabold tracking-wide uppercase whitespace-nowrap">
              {t.brandName}
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={t.closeMenu}
            className="relative z-10 md:hidden p-2 rounded-full hover:bg-white/20 ecube:hover:bg-[#0C0C14]/10 text-white ecube:text-[#0C0C14] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="mt-4 px-0 space-y-1" aria-label="Cloud sections">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`relative w-full flex items-center gap-3 lg:gap-3.5 px-5 lg:px-6 py-2.5 text-left text-[13.5px] lg:text-[14px] transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#E9E2FF] text-[#1E1B4B] ecube:bg-[#E2E2EC] ecube:text-[#0C0C14] font-bold'
                    : 'text-[#312E81]/80 font-medium hover:bg-[#EFEAFF]/70 hover:text-[#1E1B4B] ecube:text-[#0C0C14]/75 ecube:hover:bg-[#EAEAF2] ecube:hover:text-[#0C0C14]'
                }`}
              >
                {isActive && (
                  <span
                    className="absolute left-0 top-1 bottom-1 w-1.5 rounded-r-full bg-[#5423B8] ecube:bg-[#0C0C14]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isActive
                      ? 'text-[#5423B8] fill-[#5423B8]/15 ecube:text-[#0C0C14] ecube:fill-[#0C0C14]/15'
                      : 'text-[#4338CA]/75 ecube:text-[#0C0C14]/65'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Recently Opened (between Favourite & Locker, max 4 items) */}
        <section
          aria-label={t.recentLabel}
          className="mt-3 pt-3 border-t border-[#E6DDFC]/90 ecube:border-[#DCDCE6]"
        >
          <div className="px-5 lg:px-6 mb-1.5 flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase text-[#5423B8]/70 ecube:text-[#4A4A58]">
            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{t.recentLabel}</span>
          </div>

          {recentItems.length === 0 ? (
            <p className="px-5 lg:px-6 py-1 text-[11px] text-slate-400 ecube:text-[#4A4A58]/75">
              {t.noRecentItems}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {recentItems.slice(0, 4).map((entry) => {
                const isFolder = entry.kind === 'folder';
                const isItemActive = isFolder
                  ? activeSection === 'files' && activeFolderId === entry.item.id
                  : activePreviewFileId === entry.item.id;

                let RecentIcon = Folder;
                if (!isFolder) {
                  const cat = entry.item.category;
                  RecentIcon =
                    cat === 'image'
                      ? ImageIcon
                      : cat === 'video'
                      ? Film
                      : cat === 'audio'
                      ? Music
                      : cat === 'document'
                      ? FileText
                      : FileIcon;
                }

                return (
                  <li key={`${entry.kind}-${entry.item.id}`}>
                    <button
                      type="button"
                      title={entry.item.name}
                      onClick={() => {
                        if (entry.kind === 'folder') {
                          onOpenRecentFolder(entry.item);
                        } else {
                          onOpenRecentFile(entry.item);
                        }
                        onCloseMobile();
                      }}
                      className={`w-full flex items-center gap-2.5 px-5 lg:px-6 py-1.5 text-left text-[12px] transition-colors cursor-pointer min-w-0 ${
                        isItemActive
                          ? 'bg-[#E9E2FF]/80 text-[#5423B8] ecube:bg-[#E2E2EC] ecube:text-[#0C0C14] font-semibold'
                          : 'text-[#312E81]/85 font-medium hover:bg-[#EFEAFF]/75 hover:text-[#1E1B4B] ecube:text-[#0C0C14]/80 ecube:hover:bg-[#EAEAF2] ecube:hover:text-[#0C0C14]'
                      }`}
                    >
                      <RecentIcon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isFolder
                            ? 'text-[#5423B8] fill-[#5423B8]/15 ecube:text-[#0C0C14] ecube:fill-[#0C0C14]/15'
                            : 'text-[#6D38E8] ecube:text-[#0C0C14]/75'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{entry.item.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Private Locker Button */}
        <div className="mt-3 pt-2.5 border-t border-[#E6DDFC]/90 ecube:border-[#DCDCE6]">
          <button
            type="button"
            data-testid="sidebar-locker-button"
            onClick={() => {
              onSelectSection('locker');
              onCloseMobile();
            }}
            aria-current={activeSection === 'locker' ? 'page' : undefined}
            className={`relative w-full flex items-center justify-between gap-2 px-5 lg:px-6 py-2.5 text-left text-[13.5px] lg:text-[14px] transition-colors cursor-pointer whitespace-nowrap ${
              activeSection === 'locker'
                ? 'bg-[#E9E2FF] text-[#1E1B4B] ecube:bg-[#E2E2EC] ecube:text-[#0C0C14] font-bold'
                : 'text-[#312E81]/80 font-medium hover:bg-[#EFEAFF]/70 hover:text-[#1E1B4B] ecube:text-[#0C0C14]/75 ecube:hover:bg-[#EAEAF2] ecube:hover:text-[#0C0C14]'
            }`}
          >
            {activeSection === 'locker' && (
              <span
                className="absolute left-0 top-1 bottom-1 w-1.5 rounded-r-full bg-[#5423B8] ecube:bg-[#0C0C14]"
                aria-hidden="true"
              />
            )}
            <span className="flex items-center gap-3 lg:gap-3.5 min-w-0">
              {lockerUnlocked ? (
                <Unlock
                  className={`w-[18px] h-[18px] shrink-0 ${
                    activeSection === 'locker'
                      ? 'text-[#5423B8] ecube:text-[#0C0C14]'
                      : 'text-[#4338CA]/75 ecube:text-[#0C0C14]/65'
                  }`}
                />
              ) : (
                <Lock
                  className={`w-[18px] h-[18px] shrink-0 ${
                    activeSection === 'locker'
                      ? 'text-[#5423B8] fill-[#5423B8]/15 ecube:text-[#0C0C14] ecube:fill-[#0C0C14]/15'
                      : 'text-[#4338CA]/75 ecube:text-[#0C0C14]/65'
                  }`}
                />
              )}
              <span>{t.navLocker}</span>
            </span>
            <span
              className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full ${
                lockerUnlocked || inspectMode
                  ? 'bg-emerald-100 text-emerald-700 ecube:bg-emerald-100 ecube:text-[#0C0C14] ecube:border ecube:border-emerald-600/35'
                  : 'bg-[#EDE7FD] text-[#5423B8] ecube:bg-white ecube:text-[#0C0C14] ecube:border ecube:border-[#0C0C14]/25'
              }`}
            >
              {lockerUnlocked || inspectMode ? t.lockerOpenBadge : t.lockerPinBadge}
            </span>
          </button>
        </div>

        <div className="px-4 lg:px-6 mt-3 space-y-2">
          {inspectMode ? (
            <button
              type="button"
              data-testid="inspect-back-sidebar"
              onClick={() => {
                onExitInspect?.();
                onCloseMobile();
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-5 rounded-full bg-gradient-to-r from-[#5B27C9] to-[#4C1D95] hover:from-[#4E1FB6] hover:to-[#3E1582] ecube:bg-none ecube:bg-white ecube:hover:bg-[#E8E8F0] ecube:border-[1.5px] ecube:border-[#0C0C14] text-white ecube:text-[#0C0C14] text-[14px] font-semibold shadow-[0_6px_16px_rgba(84,35,184,0.28)] ecube:shadow-[0_4px_12px_rgba(12,12,20,0.10)] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>{t.backToAdmin}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  onOpenUpload();
                  onCloseMobile();
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-5 rounded-full bg-gradient-to-r from-[#5B27C9] to-[#4C1D95] hover:from-[#4E1FB6] hover:to-[#3E1582] ecube:bg-none ecube:bg-white ecube:hover:bg-[#E8E8F0] ecube:border-[1.5px] ecube:border-[#0C0C14] text-white ecube:text-[#0C0C14] text-[14px] font-semibold shadow-[0_6px_16px_rgba(84,35,184,0.28)] ecube:shadow-[0_4px_12px_rgba(12,12,20,0.10)] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>{t.uploadButton}</span>
              </button>

              <button
                type="button"
                data-testid="sidebar-helpline-button"
                onClick={() => {
                  onOpenHelpline();
                  onCloseMobile();
                }}
                title={`${t.helpline} · mail.flashcloud@gmail.com`}
                className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-full border border-[#DFD5FA] bg-white/90 hover:bg-[#EFEAFF] text-[#5423B8] ecube:border-[#CFCFE0] ecube:bg-white/90 ecube:hover:bg-[#E8E8F0] ecube:text-[#0C0C14] text-[13px] font-semibold shadow-xs active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
              >
                <LifeBuoy className="w-4 h-4 shrink-0" />
                <span>{t.helpline}</span>
              </button>
            </>
          )}

          {/* Sidebar Language Switcher */}
          <div className="pt-1">
            <LanguageToggle variant="sidebar" />
          </div>
        </div>

        {/* Themes Section */}
        <section
          aria-label={t.themesLabel}
          data-testid="sidebar-themes-section"
          className="mt-3 pt-3 border-t border-[#E6DDFC]/90 ecube:border-[#DCDCE6] px-4 lg:px-6 pb-2"
        >
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase text-[#5423B8]/70 ecube:text-[#4A4A58] px-1">
            <Palette className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{t.themesLabel}</span>
          </div>

          <div className="space-y-1.5">
            {selectableThemes.map((theme) => {
              const isSelected = activeTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  data-testid={`sidebar-theme-${theme.id}`}
                  aria-pressed={isSelected}
                  onClick={() => setTheme(theme.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border text-left text-[12px] transition-colors duration-150 cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5423B8] ecube:focus-visible:ring-[#0C0C14] ${
                    isSelected
                      ? 'border-[#5423B8]/45 bg-[#E9E2FF]/90 text-[#1E1B4B] ecube:border-[#0C0C14] ecube:bg-white ecube:text-[#0C0C14] font-bold shadow-2xs'
                      : 'border-[#E6DDFC] bg-white/80 hover:bg-[#EFEAFF] text-[#312E81]/85 ecube:border-[#DCDCE6] ecube:bg-white/75 ecube:hover:bg-[#E8E8F0] ecube:text-[#0C0C14] font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-3.5 h-3.5 rounded-full bg-gradient-to-br ${theme.swatchClass} ring-1 ring-black/10 ecube:ring-[#0C0C14]/30 shrink-0`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{theme.label}</span>
                  </span>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#5423B8] text-white ecube:bg-[#E7E7EF] ecube:border ecube:border-[#0C0C14]/30 ecube:text-[#0C0C14] text-[9.5px] font-semibold shrink-0">
                      <Check
                        className="w-2.5 h-2.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {theme.id === 'flade-purple' ? t.themeDefaultBadge : t.themeActiveBadge}
                      </span>
                    </span>
                  )}
                </button>
              );
            })}

            {upcomingThemes.map((theme) => (
              <button
                key={theme.id}
                type="button"
                disabled
                aria-disabled="true"
                data-testid={`sidebar-theme-upcoming-${theme.id}`}
                className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-[#EAE3FB] bg-white/45 ecube:border-[#DCDCE6] ecube:bg-white/45 text-left text-[12px] font-medium text-slate-400 ecube:text-[#0C0C14]/50 cursor-not-allowed whitespace-nowrap opacity-75"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-3.5 h-3.5 rounded-full bg-gradient-to-br ${theme.swatchClass} opacity-45 ring-1 ring-black/10 ecube:ring-[#0C0C14]/20 shrink-0`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{theme.label}</span>
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#EDE7FD]/80 text-[#6D5B97] ecube:bg-[#E7E7EF] ecube:text-[#0C0C14]/70 text-[9.5px] font-semibold shrink-0">
                  <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                  <span>{t.themeSoonBadge}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Bottom Section: Exit Button + Profile Avatar + Username / Mail / Phone + Bottom Wave */}
      <div className="relative z-10 px-4 pt-4 pb-6">
        <SidebarBottomWave />
        <div className="relative z-10">
          <div className="flex items-center justify-center gap-3 mb-3.5">
            <button
              type="button"
              onClick={inspectMode ? () => onExitInspect?.() : onSignOut}
              aria-label={inspectMode ? t.backToDevPortal : t.signOut}
              title={inspectMode ? t.backToDevPortal : t.signOut}
              className="p-2 rounded-lg text-[#5423B8] hover:bg-[#E9E2FF] ecube:text-[#0C0C14] ecube:hover:bg-[#DFDFEA] transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-5 h-5" />
            </button>
            <div className="h-9 w-px bg-[#D9CEFA] ecube:bg-[#CFCFE0]" aria-hidden="true" />
            <div className="w-16 h-16 rounded-full p-0.5 ring-2 ring-[#6D38E8] bg-white ecube:ring-[#0C0C14] ecube:bg-white overflow-hidden shrink-0">
              {profile.photoURL && !avatarFailed ? (
                <img
                  src={profile.photoURL}
                  alt={`${profile.username} profile picture`}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full rounded-full object-cover"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-[#DDD6FE] text-[#4C1D95] ecube:bg-[#E7E7EF] ecube:text-[#0C0C14] font-bold text-lg flex items-center justify-center">
                  {initials}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5 text-[10.5px] text-[#1E1B4B] ecube:text-[#0C0C14]">
            <div className="flex items-center gap-2 pb-1.5 border-b border-[#DED5F8] ecube:border-[#D4D4E2]">
              <UserIcon className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
              <div className="flex items-center gap-1 min-w-0 flex-1">
                <span className="font-semibold truncate" title={profile.username}>
                  {profile.username || t.usernameLabel}
                </span>
                {isAdminUser(profile) && (
                  <AdminVerifiedBadge
                    size="xs"
                    title={
                      isDeveloperAdminEmail(profile.email)
                        ? t.adminVerifiedBadge
                        : t.subAdminVerifiedBadge
                    }
                    testId="sidebar-admin-verified-badge"
                  />
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 pb-1.5 border-b border-[#DED5F8] ecube:border-[#D4D4E2]">
              <Mail className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
              <span className="truncate" title={profile.email}>
                <span className="text-slate-500 ecube:text-[#4A4A58] mr-1">{t.emailShortLabel}</span>
                <span className="font-medium">{profile.email}</span>
              </span>
            </div>
            <div className="flex items-center gap-2 pb-1">
              <Phone className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
              <span className="truncate tabular-nums" title={profile.phone}>
                <span className="text-slate-500 ecube:text-[#4A4A58] mr-1">{t.phoneShortLabel}</span>
                <span className="font-medium">{profile.phone || t.notProvided}</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );

  const drawerTransform =
    isDragging && swipeState?.offsetPx !== null && swipeState?.offsetPx !== undefined
      ? `translate3d(${swipeState.offsetPx}px, 0, 0)`
      : wantsMounted && animateIn
      ? 'translate3d(0, 0, 0)'
      : 'translate3d(-100%, 0, 0)';

  const backdropOpacity =
    isDragging && swipeState?.backdropOpacity !== null && swipeState?.backdropOpacity !== undefined
      ? swipeState.backdropOpacity
      : wantsMounted && animateIn
      ? 1
      : 0;

  return (
    <>
      <div className="hidden md:block h-screen sticky top-0 shrink-0">
        {sidebarContent}
      </div>

      {rendered && (
        <div
          className={`fixed inset-0 z-50 md:hidden flex ${
            wantsMounted ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div
            data-testid="mobile-sidebar-backdrop"
            className="fixed inset-0 bg-[#1E1B4B]/40 ecube:bg-[#0C0C14]/35 backdrop-blur-[1px] touch-pan-y motion-reduce:transition-none"
            style={{
              opacity: backdropOpacity,
              transition: isDragging ? 'none' : 'opacity 200ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div
            data-testid="mobile-sidebar-drawer"
            className="relative z-10 h-full max-w-[85vw] will-change-transform motion-reduce:transition-none"
            style={{
              transform: drawerTransform,
              transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
