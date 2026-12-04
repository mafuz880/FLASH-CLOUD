import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckSquare,
  Download,
  Image as ImageIcon,
  Lock,
  Music,
  RotateCcw,
  Star,
  Trash2,
  Folder,
  X,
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
  buildStorageUrl,
  computeFolderStats,
  filterAndSearchItems,
  formatFileSize,
  isAdminTrashFile,
  resolveRecentItems,
  toggleIdInSet,
  type RecentItemRef,
} from '../utils/cloudLogic';
import { formatSelectedCount, useLanguage } from '../i18n/LanguageContext';
import { CornerUploadWave } from './BrandMark';
import { FileCard } from './FileCard';
import { FilterDropdown } from './FilterDropdown';
import { FolderCard } from './FolderCard';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { useInlineAudioPlayer } from '../hooks/useInlineAudioPlayer';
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
  onBulkRestoreFiles?: (files: CloudFile[]) => void;
  onBulkDeleteFiles?: (files: CloudFile[]) => void;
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
  onBulkRestoreFiles,
  onBulkDeleteFiles,
  onExitInspect,
}: InspectUserWorkspaceProps) {
  const { lang, t } = useLanguage();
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
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(() => new Set());
  const [bulkDownloadBusy, setBulkDownloadBusy] = useState(false);
  const { audioPlayback, toggleFilePlayback, stopAudioPlayback } = useInlineAudioPlayer();

  useEffect(() => {
    stopAudioPlayback();
  }, [user.uid, stopAudioPlayback]);

  const handleInspectPreviewFile = useCallback(
    (file: CloudFile) => {
      stopAudioPlayback();
      onPreviewFile(file);
    },
    [stopAudioPlayback, onPreviewFile]
  );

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

  const clearSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedFileIds(new Set());
  }, []);

  useEffect(() => {
    clearSelection();
  }, [user.uid, activeSection, activeFolderId, searchQuery, galleryFilter, clearSelection]);

  useEffect(() => {
    const validIds = new Set(visibleItems.files.map((f) => f.id));
    setSelectedFileIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [visibleItems.files]);

  const selectedFilesList = useMemo(
    () => visibleItems.files.filter((f) => selectedFileIds.has(f.id)),
    [visibleItems.files, selectedFileIds]
  );

  const selectedRestorableFiles = useMemo(
    () => selectedFilesList.filter((f) => isAdminTrashFile(f)),
    [selectedFilesList]
  );

  const selectedTotalBytes = useMemo(
    () => selectedFilesList.reduce((acc, f) => acc + (f.sizeBytes || 0), 0),
    [selectedFilesList]
  );

  const canSelectFiles = visibleItems.files.length > 0;
  const allVisibleSelected =
    canSelectFiles && selectedFilesList.length === visibleItems.files.length;
  const showBulkBar = (selectionMode || selectedFilesList.length > 0) && canSelectFiles;

  const handleToggleSelectFile = useCallback((file: CloudFile) => {
    setSelectionMode(true);
    setSelectedFileIds((prev) => toggleIdInSet(prev, file.id));
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    setSelectionMode(true);
    setSelectedFileIds((prev) => {
      const allChosen =
        visibleItems.files.length > 0 &&
        visibleItems.files.every((f) => prev.has(f.id));
      if (allChosen) return new Set();
      return new Set(visibleItems.files.map((f) => f.id));
    });
  }, [visibleItems.files]);

  const handleBulkDownload = async () => {
    if (selectedFilesList.length === 0 || bulkDownloadBusy) return;
    setBulkDownloadBusy(true);
    try {
      for (let i = 0; i < selectedFilesList.length; i += 1) {
        const file = selectedFilesList[i];
        const url =
          file.previewUrl && file.previewUrl.startsWith('/assets/')
            ? file.previewUrl
            : buildStorageUrl(file, true);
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
      setBulkDownloadBusy(false);
    }
  };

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
      className="min-h-screen w-full bg-white ecube:bg-[#F3F3F7] text-[#1E1B4B] ecube:text-[#0C0C14] flex"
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
        onOpenRecentFile={handleInspectPreviewFile}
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
      <div className="flex-1 min-w-0 min-h-screen flex flex-col relative bg-white ecube:bg-[#F3F3F7]">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F5F1FF] hover:bg-[#EAE1FF] text-[#5423B8] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:border ecube:border-[#DCDCE6] ecube:text-[#0C0C14] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t.back}</span>
                </button>
              )}

            {activeSection === 'locker' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 ecube:bg-emerald-50 ecube:border-emerald-600/30 ecube:text-[#0C0C14] text-[11px] font-semibold">
                <Lock className="w-3 h-3 ecube:text-emerald-700" />
                <span>{t.adminInspectVaultUnlocked}</span>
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
              <div className="space-y-0.5">
                <p className="text-xs text-slate-600 ecube:text-[#4A4A58] font-medium">
                  {t.adminInspectTrashEmptyNotice} @{user.username || 'user'}.
                </p>
                <p className="text-[11px] text-red-600 ecube:text-[#0C0C14] font-semibold">
                  {t.adminInspectUserPurgedNotice}
                </p>
              </div>
            )}

            {searchQuery.trim() && (
              <p className="text-xs text-[#5423B8] ecube:text-[#0C0C14] font-semibold">
                &ldquo;{searchQuery.trim()}&rdquo;
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {canSelectFiles && (
              <button
                type="button"
                data-testid="inspect-toggle-select-btn"
                onClick={() => {
                  if (selectionMode) {
                    clearSelection();
                  } else {
                    setSelectionMode(true);
                  }
                }}
                aria-pressed={selectionMode}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectionMode
                    ? 'bg-[#5423B8] border-[#5423B8] text-white ecube:bg-[#EAEAF2] ecube:border-[#0C0C14] ecube:text-[#0C0C14] shadow-xs'
                    : 'bg-white hover:bg-[#F5F1FF] border-[#DFD5FA] text-[#5423B8] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:border-[#DCDCE6] ecube:text-[#0C0C14]'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{selectionMode ? t.cancelSelection : t.selectItems}</span>
              </button>
            )}
            <div className="hidden sm:block">
              <FilterDropdown value={sortOrder} onChange={setSortOrder} />
            </div>
          </div>
        </div>

        {/* Multi-Select Bulk Action Bar */}
        {showBulkBar && (
          <div
            data-testid="inspect-bulk-action-bar"
            className="mx-2.5 sm:mx-4 lg:mx-6 mb-3 rounded-2xl border border-[#DFD5FA] bg-[#FAF8FF] shadow-[0_8px_24px_rgba(84,35,184,0.08)] ecube:border-[#DCDCE6] ecube:bg-white ecube:shadow-[0_8px_24px_rgba(12,12,20,0.08)] px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
              <span
                data-testid="inspect-bulk-selected-count"
                className="text-xs sm:text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14] font-mono tabular-nums"
              >
                {formatSelectedCount(lang, selectedFilesList.length)} ·{' '}
                {formatFileSize(selectedTotalBytes)}
              </span>
              <button
                type="button"
                data-testid="inspect-bulk-select-all-btn"
                onClick={handleToggleSelectAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F2ECFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{allVisibleSelected ? t.deselectAll : t.selectAll}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <button
                type="button"
                disabled={selectedFilesList.length === 0 || bulkDownloadBusy}
                onClick={() => void handleBulkDownload()}
                data-testid="inspect-bulk-download-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.download}</span>
              </button>

              {onBulkRestoreFiles && selectedRestorableFiles.length > 0 && (
                <button
                  type="button"
                  disabled={bulkDownloadBusy}
                  onClick={() => onBulkRestoreFiles(selectedRestorableFiles)}
                  data-testid="inspect-bulk-restore-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:border ecube:border-emerald-600/35 ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0 ecube:text-emerald-700" aria-hidden="true" />
                  <span>
                    {t.adminRestoreSelectedBtn} ({selectedRestorableFiles.length})
                  </span>
                </button>
              )}

              {onBulkDeleteFiles && (
                <button
                  type="button"
                  disabled={selectedFilesList.length === 0 || bulkDownloadBusy}
                  onClick={() => onBulkDeleteFiles(selectedFilesList)}
                  data-testid="inspect-bulk-delete-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-500 text-white ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border ecube:border-red-600/35 ecube:text-[#0C0C14] text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0 ecube:text-red-600" aria-hidden="true" />
                  <span>{t.permanentDelete}</span>
                </button>
              )}

              <button
                type="button"
                onClick={clearSelection}
                aria-label={t.cancelSelection}
                data-testid="inspect-bulk-cancel-btn"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[#E5DCFA] bg-white hover:bg-slate-50 text-slate-600 ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t.cancelSelection}</span>
              </button>
            </div>
          </div>
        )}

        {/* Main Content Grid */}
        <main className="flex-1 px-2.5 sm:px-4 lg:px-6 pb-28 sm:pb-32">
          {visibleItems.folders.length === 0 && visibleItems.files.length === 0 ? (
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
                  <Folder className="w-7 h-7" />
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
                  : `@${user.username || 'user'}`}
              </p>
              <button
                type="button"
                data-testid="inspect-back-empty"
                onClick={onExitInspect}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold shadow-sm ecube:shadow-none cursor-pointer"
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
                  selectable
                  selectionMode={selectionMode}
                  selected={selectedFileIds.has(file.id)}
                  audioPlayback={audioPlayback}
                  onToggleAudioPlay={toggleFilePlayback}
                  onToggleSelect={handleToggleSelectFile}
                  onPreview={handleInspectPreviewFile}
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
            className="pointer-events-auto absolute bottom-2.5 right-3 sm:bottom-3.5 sm:right-4 lg:bottom-4 lg:right-5 w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-[#3B0CA3] hover:text-[#5423B8] ecube:text-[#0C0C14] ecube:hover:text-[#0C0C14] hover:scale-110 active:scale-95 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5423B8] ecube:focus-visible:ring-[#0C0C14]"
          >
            <ArrowLeft className="w-8 h-8 sm:w-9 sm:h-9 stroke-[2.5]" />
          </button>
        </div>
      </div>
    </div>
  );
}
