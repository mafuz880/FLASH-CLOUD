import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  LifeBuoy,
  Lock,
  Menu,
  Music,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { CloudFolder, FileSortOrder, NavSection } from '../types/cloud';
import { FlashCloudLogoIcon, SidebarTopWave } from './BrandMark';
import { FilterDropdown } from './FilterDropdown';
import { LanguageToggle, useLanguage } from '../i18n/LanguageContext';

interface TopBarProps {
  activeSection: NavSection;
  activeFolder: CloudFolder | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  sortOrder: FileSortOrder;
  onSortChange: (next: FileSortOrder) => void;
  onOpenUpload: () => void;
  onOpenHelpline: () => void;
  onOpenNewFolder: () => void;
  onSelectRootFiles: () => void;
  onSelectSection: (section: NavSection) => void;
  onOpenMobileSidebar: () => void;
  inspectMode?: boolean;
  onExitInspect?: () => void;
}

function useIsCompactTopBar(): boolean {
  const [isCompact, setIsCompact] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const update = () => setIsCompact(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return isCompact;
}

export function TopBar({
  activeSection,
  activeFolder,
  searchQuery,
  onSearchChange,
  sortOrder,
  onSortChange,
  onOpenUpload,
  onOpenHelpline,
  onOpenNewFolder,
  onSelectRootFiles,
  onSelectSection,
  onOpenMobileSidebar,
  inspectMode = false,
  onExitInspect,
}: TopBarProps) {
  const { t } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const isCompactTopBar = useIsCompactTopBar();

  const sectionMeta: Record<
    NavSection,
    { label: string; icon: React.ComponentType<{ className?: string }> }
  > = {
    gallery: { label: t.navGallery, icon: ImageIcon },
    audio: { label: t.navAudio, icon: Music },
    files: { label: t.navFiles, icon: Folder },
    trash: { label: t.navTrash, icon: Trash2 },
    favourite: { label: t.navFavourite, icon: Star },
    locker: { label: t.navLocker, icon: Lock },
  };

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const meta = sectionMeta[activeSection];
  const SectionIcon = meta.icon;

  const searchInputControl = (
    <div className="relative flex-1 min-w-0 lg:flex-none lg:w-64 xl:w-72 shrink">
      <Search
        className="w-4 h-4 text-[#5423B8] ecube:text-[#0C0C14]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      />
      <input
        type="search"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={t.searchPlaceholder}
        aria-label={t.searchPlaceholder}
        className="w-full h-10 lg:h-8 pl-9 pr-8 rounded-full bg-[#F5F1FF] hover:bg-[#EFEAFF] focus:bg-white border border-transparent focus:border-[#7C4DFF]/50 text-[13px] text-[#1E1B4B] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#5423B8]/20 ecube:bg-[#F3F3F7] ecube:hover:bg-[#EAEAF2] ecube:focus:bg-white ecube:border-[#DCDCE6] ecube:focus:border-[#0C0C14] ecube:text-[#0C0C14] ecube:placeholder:text-[#4A4A58]/75 ecube:focus:ring-[#0C0C14]/15 transition-all [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
      />
      {searchQuery && (
        <button
          type="button"
          onClick={() => onSearchChange('')}
          aria-label={t.clearSearch}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#5423B8] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );

  return (
    <header className="w-full">
      {/* Mobile Brand Header (< 768px) with EN / বাংলা Toggle */}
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
            onClick={onOpenMobileSidebar}
            aria-label={t.openMenu}
            className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 ecube:bg-[#0C0C14]/10 ecube:hover:bg-[#0C0C14]/20 active:scale-95 flex items-center justify-center text-white ecube:text-[#0C0C14] shrink-0 transition-all cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Navigation Pill + Search + Language Toggle + Quick Add */}
      <div className="pt-2.5 md:pt-4 pb-2.5 px-2.5 sm:px-4 lg:px-6 space-y-2.5 lg:space-y-0">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="flex-1 min-w-0 h-11 flex items-center justify-between gap-2 sm:gap-3 pl-2.5 sm:pl-3.5 pr-3 lg:pr-1.5 rounded-full bg-white border border-[#DFD5FA] shadow-[0_6px_24px_rgba(84,35,184,0.08)] ecube:bg-white ecube:border-[#DCDCE6] ecube:shadow-[0_6px_24px_rgba(12,12,20,0.06)]">
            {/* Left: Section icon + title + chevron dropdown */}
            <div className="relative flex items-center gap-2 min-w-0 flex-1" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 sm:gap-2.5 py-1 px-1 rounded-full hover:bg-[#F5F1FF] ecube:hover:bg-[#F3F3F7] transition-colors cursor-pointer min-w-0 max-w-full"
              >
                <SectionIcon className="w-5 h-5 sm:w-6 sm:h-6 text-[#5423B8] fill-[#5423B8]/15 ecube:text-[#0C0C14] ecube:fill-[#0C0C14]/12 shrink-0" />
                <span className="text-[15px] sm:text-[17px] font-bold text-[#1E1B4B] ecube:text-[#0C0C14] truncate whitespace-nowrap">
                  {meta.label}
                </span>
                {(activeSection === 'files' || activeSection === 'locker') && activeFolder && (
                  <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#5423B8] ecube:text-[#4A4A58] truncate max-w-[130px] sm:max-w-[160px] lg:max-w-[190px]">
                    <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className="truncate">{activeFolder.name}</span>
                  </span>
                )}
                <ChevronDown className="w-4 h-4 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 top-full mt-2 w-60 rounded-2xl bg-white border border-[#E5DCFA] shadow-[0_14px_36px_rgba(84,35,184,0.16)] ecube:bg-white ecube:border-[#DCDCE6] ecube:shadow-[0_14px_36px_rgba(12,12,20,0.12)] py-2 z-40"
                >
                  {(activeSection === 'files' || activeSection === 'locker') && activeFolder && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSelectRootFiles();
                        setMenuOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm font-semibold text-[#5423B8] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Folder className="w-4 h-4 shrink-0" />
                      <span>
                        {activeSection === 'locker' ? t.backToLockerRoot : t.backToAllFiles}
                      </span>
                    </button>
                  )}
                  {!inspectMode && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onOpenNewFolder();
                          setMenuOpen(false);
                        }}
                        className="w-full px-4 py-2.5 text-left text-sm font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2.5 cursor-pointer"
                      >
                        <FolderPlus className="w-4 h-4 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                        <span>{t.createNewFolder}</span>
                      </button>
                      <div className="my-1.5 border-t border-[#EFEAFF] ecube:border-[#EAEAF0]" />
                    </>
                  )}
                  {(['gallery', 'audio', 'files', 'favourite', 'locker', 'trash'] as NavSection[]).map((sec) => {
                    const SIcon = sectionMeta[sec].icon;
                    const isSecActive = activeSection === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onSelectSection(sec);
                          setMenuOpen(false);
                        }}
                        className={`w-full px-4 py-2.5 text-left text-sm flex items-center gap-2.5 cursor-pointer ${
                          isSecActive
                            ? 'bg-[#F5F1FF] text-[#5423B8] ecube:bg-[#EAEAF2] ecube:text-[#0C0C14] font-semibold'
                            : 'text-slate-700 hover:bg-[#F8F5FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7]'
                        }`}
                      >
                        <SIcon
                          className={`w-4 h-4 shrink-0 ${
                            isSecActive
                              ? 'text-[#5423B8] ecube:text-[#0C0C14]'
                              : 'text-[#5423B8] ecube:text-[#0C0C14]/75'
                          }`}
                        />
                        <span>{sectionMeta[sec].label}</span>
                      </button>
                    );
                  })}
                  {!inspectMode && (
                    <>
                      <div className="my-1.5 border-t border-[#EFEAFF] ecube:border-[#EAEAF0]" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onOpenHelpline();
                          setMenuOpen(false);
                        }}
                        className="w-full px-4 py-2.5 text-left text-sm font-medium text-[#5423B8] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2.5 cursor-pointer"
                      >
                        <LifeBuoy className="w-4 h-4 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                        <span>{t.helpline}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {!isCompactTopBar && searchInputControl}
          </div>

          {/* Desktop/Tablet Top-Corner Language Toggle */}
          <div className="hidden md:block shrink-0">
            <LanguageToggle variant="light" />
          </div>

          {!inspectMode && (
            <button
              type="button"
              data-testid="topbar-helpline-button"
              onClick={onOpenHelpline}
              aria-label={t.helpline}
              title={`${t.helpline} · mail.flashcloud@gmail.com`}
              className="h-11 px-3 sm:px-4 rounded-full bg-white hover:bg-[#F5F1FF] active:scale-95 text-[#5423B8] border border-[#DFD5FA] shadow-[0_4px_14px_rgba(84,35,184,0.08)] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] ecube:border-[#DCDCE6] ecube:shadow-[0_4px_14px_rgba(12,12,20,0.06)] flex items-center justify-center gap-1.5 shrink-0 transition-all cursor-pointer text-xs font-semibold whitespace-nowrap"
            >
              <LifeBuoy className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{t.helpline}</span>
            </button>
          )}

          {inspectMode ? (
            <button
              type="button"
              data-testid="inspect-back-topbar"
              onClick={() => onExitInspect?.()}
              aria-label={t.backToDevPortal}
              title={t.backToDevPortal}
              className="w-11 h-11 rounded-full bg-[#5423B8] hover:bg-[#43189C] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:border-[1.5px] ecube:border-[#0C0C14] active:scale-95 text-white ecube:text-[#0C0C14] shadow-[0_6px_18px_rgba(84,35,184,0.3)] ecube:shadow-[0_4px_14px_rgba(12,12,20,0.12)] flex items-center justify-center shrink-0 transition-all cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenUpload}
              aria-label={t.addFilesAria}
              title={t.uploadToCloudTitle}
              className="w-11 h-11 rounded-full bg-[#5423B8] hover:bg-[#43189C] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:border-[1.5px] ecube:border-[#0C0C14] active:scale-95 text-white ecube:text-[#0C0C14] shadow-[0_6px_18px_rgba(84,35,184,0.3)] ecube:shadow-[0_4px_14px_rgba(12,12,20,0.12)] flex items-center justify-center shrink-0 transition-all cursor-pointer"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
            </button>
          )}
        </div>

        {isCompactTopBar && (
          <div className="flex items-center gap-2">
            {searchInputControl}
            <div className="shrink-0">
              <FilterDropdown value={sortOrder} onChange={onSortChange} />
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
