import React, { useCallback, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Image as ImageIcon,
  Lock,
  Star,
  Trash2,
  Folder,
} from 'lucide-react';
import type {
  CloudFile,
  CloudFolder,
  FileSortOrder,
  GalleryMediaFilter,
  NavSection,
  UserProfile,
} from '../types/cloud';
import {
  computeFolderStats,
  filterAndSearchItems,
  resolveRecentItems,
  type RecentItemRef,
} from '../utils/cloudLogic';
import { useLanguage } from '../i18n/LanguageContext';
import { CornerUploadWave } from './BrandMark';
import { FileCard } from './FileCard';
import { FilterDropdown } from './FilterDropdown';
import { FolderCard } from './FolderCard';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { useSwipeDrawer } from '../hooks/useSwipeDrawer';

interface InspectUserWorkspaceProps {
  user: UserProfile;
  folders: CloudFolder[];
  files: CloudFile[];
  activeSection?: NavSection;
  activeFolderId?: string;
  onNavigate?: (section: NavSection, folderId: string) => void;
  onPreviewFile: (file: CloudFile) => void;
  onRestoreFile?: (file: CloudFile) => void;
  onDeleteFile?: (file: CloudFile) => void;
  onExitInspect: () => void;
}

const noop = () => {};

export function InspectUserWorkspace({
  user,
  folders,
  files,
  activeSection: controlledSection,
  activeFolderId: controlledFolderId,
  onNavigate,
  onPreviewFile,
  onRestoreFile,
  onDeleteFile,
  onExitInspect,
}: InspectUserWorkspaceProps) {
  const { t } = useLanguage();
  const [internalSection, setInternalSection] = useState<NavSection>('gallery');
  const [internalFolderId, setInternalFolderId] = useState<string>('');
  const activeSection = controlledSection ?? internalSection;
  const activeFolderId = controlledFolderId ?? internalFolderId;

  const commitNav = useCallback(
    (nextSection: NavSection, nextFolderId: string) => {
      if (controlledSection === undefined) setInternalSection(nextSection);
      if (controlledFolderId === undefined) setInternalFolderId(nextFolderId);
      onNavigate?.(nextSection, nextFolderId);
    },
    [controlledSection, controlledFolderId, onNavigate]
  );

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<FileSortOrder>('newest');
  const [galleryFilter, setGalleryFilter] = useState<GalleryMediaFilter>('all');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const openMobileSidebar = useCallback(() => setMobileSidebarOpen(true), []);
  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);

  const { swipeState: mobileSwipeState, touchHandlers: mobileSwipeHandlers } = useSwipeDrawer({
    isOpen: mobileSidebarOpen,
    enabled: true,
    onOpen: openMobileSidebar,
    onClose: closeMobileSidebar,
  });

  const userFolders = useMemo(
    () => folders.filter((f) => f.ownerId === user.uid),
    [folders, user.uid]
  );

  const userFiles = useMemo(
    () => files.filter((f) => f.ownerId === user.uid),
    [files, user.uid]
  );

  const recentItems = useMemo(() => {
    const refs: RecentItemRef[] = [
      ...userFolders
        .filter((f) => !f.isTrashed && !f.isLocked)
        .map((f) => ({
          kind: 'folder' as const,
          id: f.id,
          openedAtMs: f.updatedAtMs || f.createdAtMs || 0,
        })),
      ...userFiles
        .filter((f) => !f.isTrashed && !f.isLocked)
        .map((f) => ({
          kind: 'file' as const,
          id: f.id,
          openedAtMs: f.updatedAtMs || f.createdAtMs || 0,
        })),
    ].sort((a, b) => b.openedAtMs - a.openedAtMs);

    return resolveRecentItems(refs, userFolders, userFiles, 4);
  }, [userFolders, userFiles]);

  const activeFolder = useMemo(
    () => userFolders.find((f) => f.id === activeFolderId) || null,
    [userFolders, activeFolderId]
  );

  const visibleItems = useMemo(
    () =>
      filterAndSearchItems({
        section: activeSection,
        activeFolderId,
        searchQuery,
        galleryFilter,
        sortBy: sortOrder,
        lockerUnlocked: true,
        includeUserDeleted: activeSection === 'trash',
        folders: userFolders,
        files: userFiles,
      }),
    [activeSection, activeFolderId, searchQuery, galleryFilter, sortOrder, userFolders, userFiles]
  );

  const handleSelectSection = (section: NavSection) => {
    commitNav(section, '');
    setSearchQuery('');
  };

  const handleOpenFolder = (folder: CloudFolder) => {
    commitNav(folder.isLocked ? 'locker' : 'files', folder.id);
    setSearchQuery('');
  };

  return (
    <div
      data-testid="admin-user-inspector"
      {...mobileSwipeHandlers}
      className="min-h-screen w-full bg-white text-[#1E1B4B] flex"
    >
      {/* Left Navigation Sidebar matching Flash Cloud workspace */}
      <Sidebar
        activeSection={activeSection}
        activeFolderId={activeFolderId}
        activePreviewFileId={null}
        lockerUnlocked
        inspectMode
        recentItems={recentItems}
        onSelectSection={handleSelectSection}
        onOpenRecentFolder={handleOpenFolder}
        onOpenRecentFile={onPreviewFile}
        onOpenUpload={onExitInspect}
        onOpenHelpline={noop}
        onSignOut={onExitInspect}
        onExitInspect={onExitInspect}
        profile={user}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={closeMobileSidebar}
        swipeState={mobileSwipeState}
      />

      {/* Right Main Viewport */}
      <div className="flex-1 min-w-0 min-h-screen flex flex-col relative bg-white">
        <TopBar
          activeSection={activeSection}
          activeFolder={activeFolder}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          sortOrder={sortOrder}
          onSortChange={setSortOrder}
          onOpenUpload={onExitInspect}
          onOpenHelpline={noop}
          onOpenNewFolder={noop}
          onSelectRootFiles={() => commitNav(activeSection, '')}
          onSelectSection={handleSelectSection}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          inspectMode
          onExitInspect={onExitInspect}
        />

        {/* Contextual Toolbar Row */}
        <div className="px-2.5 sm:px-4 lg:px-6 pb-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            {(activeSection === 'files' || activeSection === 'locker') &&
              activeFolder &&
              !searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    const parent = activeFolder.parentId
                      ? userFolders.find((f) => f.id === activeFolder.parentId)
                      : null;
                    if (parent && Boolean(parent.isLocked) === Boolean(activeFolder.isLocked)) {
                      commitNav(activeSection, parent.id);
                    } else {
                      commitNav(activeSection, '');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F5F1FF] hover:bg-[#EAE1FF] text-[#5423B8] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t.back}</span>
                </button>
              )}

            {activeSection === 'locker' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                <Lock className="w-3 h-3" />
                <span>{t.adminInspectVaultUnlocked}</span>
              </span>
            )}

            {activeSection === 'gallery' && (
              <div
                className="inline-flex items-center gap-1 p-1 rounded-full bg-[#F5F1FF] border border-[#E5DCFA]"
                role="tablist"
                aria-label="Gallery media filter"
              >
                {(
                  [
                    { id: 'all', label: t.allMedia },
                    { id: 'image', label: t.photos },
                    { id: 'video', label: t.videos },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={galleryFilter === tab.id}
                    onClick={() => setGalleryFilter(tab.id)}
                    className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      galleryFilter === tab.id
                        ? 'bg-[#5423B8] text-white shadow-sm'
                        : 'text-[#4338CA] hover:bg-white/70'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {activeSection === 'trash' && (
              <div className="space-y-0.5">
                <p className="text-xs text-slate-600 font-medium">
                  {t.adminInspectTrashEmptyNotice} @{user.username || 'user'}.
                </p>
                <p className="text-[11px] text-red-600 font-medium">
                  {t.adminInspectUserPurgedNotice}
                </p>
              </div>
            )}

            {searchQuery.trim() && (
              <p className="text-xs text-[#5423B8] font-semibold">
                &ldquo;{searchQuery.trim()}&rdquo;
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <div className="hidden sm:block">
              <FilterDropdown value={sortOrder} onChange={setSortOrder} />
            </div>
          </div>
        </div>

        {/* Main Content Grid */}
        <main className="flex-1 px-2.5 sm:px-4 lg:px-6 pb-28 sm:pb-32">
          {visibleItems.folders.length === 0 && visibleItems.files.length === 0 ? (
            <div className="mt-10 max-w-md mx-auto rounded-3xl border border-[#EFEAFF] bg-[#FAF8FF] p-8 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[#EDE7FD] text-[#5423B8] flex items-center justify-center mx-auto mb-4">
                {activeSection === 'gallery' ? (
                  <ImageIcon className="w-7 h-7" />
                ) : activeSection === 'trash' ? (
                  <Trash2 className="w-7 h-7" />
                ) : activeSection === 'favourite' ? (
                  <Star className="w-7 h-7" />
                ) : activeSection === 'locker' ? (
                  <Lock className="w-7 h-7" />
                ) : (
                  <Folder className="w-7 h-7" />
                )}
              </div>
              <h2 className="text-base font-bold text-[#1E1B4B] mb-1.5">
                {searchQuery.trim()
                  ? t.emptySearchTitle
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
              <p className="text-xs text-slate-500 mb-5 leading-relaxed">
                {searchQuery.trim()
                  ? t.emptySearchDesc
                  : `@${user.username || 'user'}`}
              </p>
              <button
                type="button"
                data-testid="inspect-back-empty"
                onClick={onExitInspect}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t.adminBackToAdminBtn}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3 lg:gap-4">
              {visibleItems.folders.map((folder) => {
                const stats = computeFolderStats(folder, userFiles, userFolders);
                return (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    totalItems={stats.totalItems}
                    lastUpdatedLabel={stats.lastUpdatedLabel}
                    isTrashView={activeSection === 'trash'}
                    readOnly
                    onOpen={handleOpenFolder}
                    onRename={noop}
                    onToggleFavorite={noop}
                    onMoveToTrash={noop}
                    onRestore={noop}
                    onDeleteForever={noop}
                  />
                );
              })}

              {visibleItems.files.map((file, idx) => (
                <FileCard
                  key={file.id}
                  file={file}
                  priorityLoad={idx < 8}
                  isTrashView={activeSection === 'trash'}
                  readOnly
                  onPreview={onPreviewFile}
                  onRename={noop}
                  onTransferFolder={noop}
                  onToggleFavorite={noop}
                  onMoveToTrash={noop}
                  onRestore={noop}
                  onDeleteForever={noop}
                  onAdminRestore={activeSection === 'trash' ? onRestoreFile : undefined}
                  onAdminDeleteForever={activeSection === 'trash' ? onDeleteFile : undefined}
                />
              ))}
            </div>
          )}
        </main>

        {/* Bottom-Right Wavy Corner Back Button (replaces Upload button in Inspect Mode) */}
        <div className="fixed bottom-0 right-0 w-36 h-24 sm:w-48 sm:h-28 lg:w-52 lg:h-32 pointer-events-none z-20">
          <CornerUploadWave />
          <button
            type="button"
            data-testid="inspect-back-corner"
            onClick={onExitInspect}
            aria-label="Back from inspect"
            title="Back to Developer Portal"
            className="pointer-events-auto absolute bottom-2.5 right-3 sm:bottom-3.5 sm:right-4 lg:bottom-4 lg:right-5 w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-[#3B0CA3] hover:text-[#5423B8] hover:scale-110 active:scale-95 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5423B8]"
          >
            <ArrowLeft className="w-8 h-8 sm:w-9 sm:h-9 stroke-[2.5]" />
          </button>
        </div>
      </div>
    </div>
  );
}
