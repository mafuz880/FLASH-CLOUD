import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Eye,
  File as FileIcon,
  FileText,
  FolderInput,
  ImageOff,
  Loader2,
  Lock,
  MoreVertical,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Star,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { CloudFile } from '../types/cloud';
import type { InlineAudioPlaybackState } from '../hooks/useInlineAudioPlayer';
import {
  buildGalleryThumbnailUrl,
  buildStorageUrl,
  formatAudioElapsedSeconds,
  formatFileSize,
  formatShortDate,
} from '../utils/cloudLogic';
import { useCardContextMenu } from '../hooks/useCardContextMenu';
import { useLanguage } from '../i18n/LanguageContext';

interface FileCardProps {
  file: CloudFile;
  isTrashView?: boolean;
  readOnly?: boolean;
  priorityLoad?: boolean;
  selectable?: boolean;
  selectionMode?: boolean;
  selected?: boolean;
  audioPlayback?: InlineAudioPlaybackState;
  onToggleAudioPlay?: (file: CloudFile) => void;
  onToggleSelect?: (file: CloudFile) => void;
  onPreview: (file: CloudFile) => void;
  onRename: (file: CloudFile) => void;
  onTransferFolder: (file: CloudFile) => void;
  onTransferLocker?: (file: CloudFile) => void;
  onToggleFavorite: (file: CloudFile) => void;
  onMoveToTrash: (file: CloudFile) => void;
  onRestore: (file: CloudFile) => void;
  onDeleteForever: (file: CloudFile) => void;
  onAdminRestore?: (file: CloudFile) => void;
  onAdminDeleteForever?: (file: CloudFile) => void;
}

export function FileCard({
  file,
  isTrashView = false,
  readOnly = false,
  priorityLoad = false,
  selectable = false,
  selectionMode = false,
  selected = false,
  audioPlayback,
  onToggleAudioPlay,
  onToggleSelect,
  onPreview,
  onRename,
  onTransferFolder,
  onTransferLocker,
  onToggleFavorite,
  onMoveToTrash,
  onRestore,
  onDeleteForever,
  onAdminRestore,
  onAdminDeleteForever,
}: FileCardProps) {
  const { t } = useLanguage();
  const isLocked = Boolean(file.isLocked);
  const primaryThumbUrl = buildGalleryThumbnailUrl(file);
  const inlineUrl = buildStorageUrl(file, false);
  const downloadUrl = buildStorageUrl(file, true);
  const [activeImgSrc, setActiveImgSrc] = useState(primaryThumbUrl);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [nearViewport, setNearViewport] = useState(priorityLoad);
  const {
    menuOpen,
    setMenuOpen,
    alignMenuLeft,
    menuRef,
    toggleMenu,
    cardInteractionProps,
  } = useCardContextMenu();
  const imgRef = useRef<HTMLImageElement>(null);
  const thumbRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setActiveImgSrc(primaryThumbUrl);
    setImgError(false);
    setImgLoaded(false);
  }, [file.id, primaryThumbUrl]);

  useEffect(() => {
    if (priorityLoad) {
      setNearViewport(true);
    }
  }, [priorityLoad]);

  useEffect(() => {
    if (nearViewport || file.category !== 'video') return;
    if (typeof IntersectionObserver === 'undefined') {
      setNearViewport(true);
      return;
    }
    const node = thumbRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [nearViewport, file.category]);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
    }
  }, [activeImgSrc]);

  const handleImageError = () => {
    if (activeImgSrc !== inlineUrl && inlineUrl) {
      setActiveImgSrc(inlineUrl);
      setImgLoaded(false);
      return;
    }
    if (file.previewUrl && file.previewUrl.startsWith('/assets/') && activeImgSrc !== file.previewUrl) {
      setActiveImgSrc(file.previewUrl);
      setImgLoaded(false);
      return;
    }
    setImgError(true);
    setImgLoaded(true);
  };

  const ext = file.name.split('.').pop()?.toUpperCase().slice(0, 5) || 'FILE';
  const isCardSelectionActive = Boolean(selectionMode && selectable);
  const isAudioCard = file.category === 'audio';
  const isThisAudioActive = isAudioCard && audioPlayback?.activeFileId === file.id;
  const isAudioPlaying = Boolean(isThisAudioActive && audioPlayback?.isPlaying);
  const isAudioBuffering = Boolean(isThisAudioActive && audioPlayback?.isBuffering);
  const isAudioError = Boolean(isThisAudioActive && audioPlayback?.hasError);
  const audioCurrentTimeSec = isThisAudioActive ? audioPlayback?.currentTimeSec || 0 : 0;
  const audioDurationSec = isThisAudioActive ? audioPlayback?.durationSec || 0 : 0;
  const audioProgressPct =
    audioDurationSec > 0
      ? Math.max(0, Math.min(100, (audioCurrentTimeSec / audioDurationSec) * 100))
      : 0;

  return (
    <article
      data-testid={`file-card-${file.id}`}
      {...cardInteractionProps}
      onClick={() => {
        if (isCardSelectionActive) {
          onToggleSelect?.(file);
          return;
        }
        onPreview(file);
      }}
      className={`relative rounded-xl sm:rounded-2xl transition-all p-1.5 sm:p-3 lg:p-3.5 flex flex-col group min-w-0 select-none border cursor-pointer ${
        selected
          ? 'bg-[#FAF8FF] border-[#5423B8] ring-2 ring-[#5423B8]/25 shadow-[0_10px_28px_rgba(84,35,184,0.16)] ecube:bg-[#F7F7FA] ecube:border-[#0C0C14] ecube:ring-[#0C0C14]/20 ecube:shadow-[0_10px_28px_rgba(12,12,20,0.12)]'
          : 'bg-white border-[#EFEAFF] shadow-[0_6px_22px_rgba(84,35,184,0.07)] hover:shadow-[0_10px_28px_rgba(84,35,184,0.14)] hover:border-[#D9CEFA] ecube:bg-white ecube:border-[#E2E2EC] ecube:shadow-[0_6px_22px_rgba(12,12,20,0.05)] ecube:hover:border-[#0C0C14]/45 ecube:hover:shadow-[0_10px_28px_rgba(12,12,20,0.10)]'
      }`}
    >
      {/* Top Action Strip: Star/Lock (pinned left) + Select Checkbox & Menu (right) */}
      <div className="flex items-center justify-between mb-1 sm:mb-2">
        {isLocked ? (
          <span
            className="p-1 sm:p-1.5 -m-0.5 rounded-full text-[#5423B8] bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:bg-[#EAEAF2]"
            title={t.storedInPrivateLocker}
          >
            <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </span>
        ) : readOnly ? (
          <span
            className={`p-1 sm:p-1.5 -m-0.5 rounded-full ${
              file.isFavorite ? 'text-amber-500' : 'text-slate-300 ecube:text-[#0C0C14]/25'
            }`}
            aria-hidden="true"
          >
            <Star className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${file.isFavorite ? 'fill-amber-400' : ''}`} />
          </span>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isCardSelectionActive) {
                onToggleSelect?.(file);
                return;
              }
              onToggleFavorite(file);
            }}
            aria-label={
              isCardSelectionActive
                ? selected
                  ? `Deselect ${file.name}`
                  : `Select ${file.name}`
                : file.isFavorite
                ? `Remove ${file.name} from favourite`
                : `Add ${file.name} to favourite`
            }
            className={`p-1 sm:p-1.5 -m-0.5 rounded-full transition-colors cursor-pointer ${
              file.isFavorite
                ? 'text-amber-500 hover:bg-amber-50 ecube:hover:bg-amber-100'
                : 'text-slate-300 hover:text-amber-400 hover:bg-[#F7F4FF] ecube:text-[#0C0C14]/25 ecube:hover:bg-[#F3F3F7]'
            }`}
          >
            <Star className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${file.isFavorite ? 'fill-amber-400' : ''}`} />
          </button>
        )}

        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          {selectable && (
            <button
              type="button"
              role="checkbox"
              aria-checked={selected}
              aria-label={selected ? `Deselect ${file.name}` : `Select ${file.name}`}
              data-testid={`file-select-${file.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect?.(file);
              }}
              className={`w-4.5 h-4.5 sm:w-5 sm:h-5 rounded-md border flex items-center justify-center transition-all cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5423B8] ecube:focus-visible:ring-[#0C0C14] ${
                selected
                  ? 'bg-[#5423B8] border-[#5423B8] text-white ecube:bg-[#E4E4EE] ecube:border-[#0C0C14] ecube:text-[#0C0C14] opacity-100 pointer-events-auto shadow-xs'
                  : selectionMode
                  ? 'bg-white border-[#C4B5FD] text-transparent hover:border-[#5423B8] ecube:bg-white ecube:border-[#0C0C14]/35 ecube:hover:border-[#0C0C14] opacity-100 pointer-events-auto'
                  : 'bg-white/95 border-[#D8CCF9] text-transparent hover:border-[#5423B8] ecube:bg-white ecube:border-[#0C0C14]/35 ecube:hover:border-[#0C0C14] opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto'
              }`}
            >
              <Check className="w-3 h-3 stroke-[2.75]" />
            </button>
          )}
          <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={toggleMenu}
            aria-label={`Options for file ${file.name}`}
            aria-expanded={menuOpen}
            className="p-1 sm:p-1.5 -m-0.5 rounded-full text-slate-600 hover:text-[#5423B8] hover:bg-[#F5F1FF] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] transition-colors cursor-pointer"
          >
            <MoreVertical className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className={`absolute ${alignMenuLeft ? 'left-0' : 'right-0'} top-full mt-1 w-44 sm:w-48 rounded-xl bg-white border border-[#E5DCFA] shadow-[0_12px_30px_rgba(84,35,184,0.18)] ecube:bg-white ecube:border-[#DCDCE6] ecube:shadow-[0_12px_30px_rgba(12,12,20,0.12)] py-1.5 z-30`}
            >
              {readOnly ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onPreview(file);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                    <span>{t.preview}</span>
                  </button>
                  <a
                    href={downloadUrl}
                    download={file.name}
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                    <span>{t.download}</span>
                  </a>
                  {isTrashView && onAdminRestore && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onAdminRestore(file);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-emerald-700 hover:bg-emerald-50 ecube:text-[#0C0C14] ecube:hover:bg-emerald-50 flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-emerald-600 ecube:text-emerald-700 shrink-0" />
                      <span>{t.adminRestoreToUserBtn}</span>
                    </button>
                  )}
                  {isTrashView && onAdminDeleteForever && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onAdminDeleteForever(file);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 ecube:text-[#0C0C14] ecube:hover:bg-red-50 flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-500 ecube:text-red-600 shrink-0" />
                      <span>{t.permanentDelete}</span>
                    </button>
                  )}
                </>
              ) : !isTrashView ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onPreview(file);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                    <span>{t.preview}</span>
                  </button>
                  <a
                    href={downloadUrl}
                    download={file.name}
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                    <span>{t.download}</span>
                  </a>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onRename(file);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                    <span>{t.rename}</span>
                  </button>
                  {!isLocked && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onTransferFolder(file);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <FolderInput className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                      <span>{t.transferFolder}</span>
                    </button>
                  )}
                  {onTransferLocker && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onTransferLocker(file);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      {isLocked ? (
                        <Unlock className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                      )}
                      <span>{isLocked ? t.moveOutOfLocker : t.moveToLocker}</span>
                    </button>
                  )}
                  {!isLocked && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onToggleFavorite(file);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Star className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>{file.isFavorite ? t.unfavourite : t.addToFavourite}</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-[#F2EDFF] ecube:border-[#EAEAF0]" />
                  {isLocked ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDeleteForever(file);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 ecube:text-[#0C0C14] ecube:hover:bg-red-50 flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-500 ecube:text-red-600 shrink-0" />
                      <span>{t.permanentDelete}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onMoveToTrash(file);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-slate-500 ecube:text-[#4A4A58] shrink-0" />
                      <span>{t.delete}</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onRestore(file);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14]" />
                    <span>{t.recover}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onDeleteForever(file);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-slate-500 ecube:text-[#4A4A58]" />
                    <span>{t.permanentDelete}</span>
                  </button>
                </>
              )}
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Visual Thumbnail / File Icon / Inline Audio Quick-Play Stage */}
      {isAudioCard ? (
        <div
          onClick={(e) => {
            e.stopPropagation();
            if (isCardSelectionActive) {
              onToggleSelect?.(file);
              return;
            }
            onPreview(file);
          }}
          className={`w-full aspect-[4/3] rounded-lg sm:rounded-xl overflow-hidden border flex flex-col items-center justify-center relative mb-2 sm:mb-3 cursor-pointer transition-colors ${
            isAudioPlaying
              ? 'bg-[#EFE8FF] border-[#7C4DFF]/55 ecube:bg-[#EAEAF2] ecube:border-[#0C0C14]/55'
              : 'bg-[#F6F3FF] border-[#EDE7FD] ecube:bg-[#F3F3F7] ecube:border-[#E2E2EC]'
          }`}
        >
          {/* Subtle top waveform silhouette */}
          <div
            className="flex items-end gap-1 h-4 sm:h-5 mb-1.5 sm:mb-2 pointer-events-none"
            aria-hidden="true"
          >
            {[0.45, 0.85, 0.6, 1, 0.55].map((scale, idx) => (
              <span
                key={idx}
                className={`w-1 rounded-full transition-opacity ${
                  isAudioPlaying
                    ? 'bg-[#5423B8] ecube:bg-[#0C0C14] animate-pulse motion-reduce:animate-none'
                    : 'bg-[#5423B8]/30 ecube:bg-[#0C0C14]/25'
                }`}
                style={{
                  height: `${Math.round(scale * 100)}%`,
                  animationDelay: `${idx * 90}ms`,
                }}
              />
            ))}
          </div>

          <button
            type="button"
            data-testid={`audio-play-toggle-${file.id}`}
            onClick={(e) => {
              e.stopPropagation();
              if (isCardSelectionActive) {
                onToggleSelect?.(file);
                return;
              }
              if (onToggleAudioPlay) {
                onToggleAudioPlay(file);
              } else {
                onPreview(file);
              }
            }}
            aria-label={
              isCardSelectionActive
                ? selected
                  ? `Deselect ${file.name}`
                  : `Select ${file.name}`
                : isAudioPlaying
                ? `${t.pauseAudioBtn} ${file.name}`
                : `${t.playAudioBtn} ${file.name}`
            }
            className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white ecube:bg-white ecube:hover:bg-[#E8E8F0] ecube:border-[1.5px] ecube:border-[#0C0C14] ecube:text-[#0C0C14] flex items-center justify-center shadow-[0_6px_16px_rgba(84,35,184,0.26)] ecube:shadow-[0_4px_12px_rgba(12,12,20,0.12)] active:scale-95 transition-all cursor-pointer"
          >
            {isAudioBuffering ? (
              <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin motion-reduce:animate-none" />
            ) : isAudioPlaying ? (
              <Pause className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
            ) : (
              <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current ml-0.5" />
            )}
          </button>

          <div className="mt-1.5 sm:mt-2 px-2 text-center max-w-full">
            {isAudioError ? (
              <span className="text-[9px] sm:text-[10px] font-semibold text-red-600 ecube:text-[#0C0C14] line-clamp-1">
                {t.audioInlineError}
              </span>
            ) : isThisAudioActive && (audioDurationSec > 0 || audioCurrentTimeSec > 0) ? (
              <span className="text-[9.5px] sm:text-[11px] font-bold tracking-tight text-[#5423B8] ecube:text-[#0C0C14] font-mono tabular-nums">
                {formatAudioElapsedSeconds(audioCurrentTimeSec)}
                {audioDurationSec > 0 ? ` / ${formatAudioElapsedSeconds(audioDurationSec)}` : ''}
              </span>
            ) : (
              <span className="text-[9.5px] sm:text-[11px] font-bold tracking-wider text-[#5423B8] ecube:text-[#0C0C14] font-mono">
                {isAudioBuffering ? t.loadingAudioLabel : ext}
              </span>
            )}
          </div>

          {isThisAudioActive && audioDurationSec > 0 && (
            <div
              className="absolute bottom-0 inset-x-0 h-1 bg-[#E5DCFA] ecube:bg-[#DCDCE6]"
              aria-hidden="true"
            >
              <div
                className="h-full bg-[#5423B8] ecube:bg-[#0C0C14] transition-[width] duration-150"
                style={{ width: `${audioProgressPct}%` }}
              />
            </div>
          )}
        </div>
      ) : (
        <button
          ref={thumbRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (isCardSelectionActive) {
              onToggleSelect?.(file);
              return;
            }
            onPreview(file);
          }}
          aria-label={
            isCardSelectionActive
              ? selected
                ? `Deselect ${file.name}`
                : `Select ${file.name}`
              : `Preview ${file.name}`
          }
          className="w-full aspect-[4/3] rounded-lg sm:rounded-xl overflow-hidden bg-[#F6F3FF] border border-[#EDE7FD] ecube:bg-[#F3F3F7] ecube:border-[#E2E2EC] flex items-center justify-center relative mb-2 sm:mb-3 cursor-pointer"
        >
          {file.category === 'image' && !imgError && activeImgSrc ? (
            <>
              {!imgLoaded && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-[#EFEAFF] ecube:bg-[#E4E4EE] animate-pulse"
                />
              )}
              <img
                ref={imgRef}
                src={activeImgSrc || undefined}
                alt={file.name}
                loading={priorityLoad ? 'eager' : 'lazy'}
                fetchPriority={priorityLoad ? 'high' : 'auto'}
                decoding="async"
                referrerPolicy="no-referrer"
                onLoad={() => setImgLoaded(true)}
                onError={handleImageError}
                className={`w-full h-full object-contain p-0.5 sm:p-1 group-hover:scale-[1.02] transition-all duration-150 ${
                  imgLoaded ? 'opacity-100' : 'opacity-0'
                }`}
              />
            </>
          ) : file.category === 'video' ? (
            <div className="w-full h-full relative bg-[#1E1B4B] ecube:bg-[#141420] flex items-center justify-center">
              {file.previewUrl && file.previewUrl.startsWith('/assets/') && !imgError ? (
                <img
                  src={file.previewUrl}
                  alt={file.name}
                  loading={priorityLoad ? 'eager' : 'lazy'}
                  onError={() => setImgError(true)}
                  className="w-full h-full object-contain opacity-90"
                />
              ) : nearViewport ? (
                <video
                  src={inlineUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-contain opacity-85"
                />
              ) : null}
              <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                <span className="w-8 h-8 sm:w-11 sm:h-11 rounded-full bg-white/90 text-[#5423B8] ecube:bg-white ecube:text-[#0C0C14] flex items-center justify-center shadow-md">
                  <Play className="w-3.5 h-3.5 sm:w-5 sm:h-5 fill-[#5423B8] ecube:fill-[#0C0C14] ml-0.5" />
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-1 text-[#5423B8] ecube:text-[#0C0C14] px-1.5 text-center">
              {file.category === 'document' ? (
                <FileText className="w-7 h-7 sm:w-10 sm:h-10" />
              ) : file.category === 'image' ? (
                <ImageOff className="w-7 h-7 sm:w-9 sm:h-9 text-[#7C5AC8] ecube:text-[#4A4A58]" />
              ) : (
                <FileIcon className="w-7 h-7 sm:w-10 sm:h-10" />
              )}
              <span className="text-[9.5px] sm:text-[11px] font-bold tracking-wider text-[#5423B8] ecube:text-[#0C0C14] font-mono">
                {ext}
              </span>
            </div>
          )}
        </button>
      )}

      {/* File Title + Unboxed Metadata */}
      <div className="mb-1.5 sm:mb-2.5 min-w-0">
        <h3
          className="text-[10px] sm:text-[12.5px] lg:text-[13.5px] font-bold text-[#1E1B4B] ecube:text-[#0C0C14] leading-[1.28] line-clamp-2 [overflow-wrap:anywhere]"
          title={file.name}
        >
          {file.name}
        </h3>
        <div className="mt-0.5 sm:mt-1 flex items-center gap-1 sm:gap-1.5 text-[8.5px] sm:text-[10.5px] text-slate-500 ecube:text-[#4A4A58] tabular-nums truncate">
          <span>{formatFileSize(file.sizeBytes)}</span>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span className="hidden sm:inline">{formatShortDate(file.updatedAtMs)}</span>
        </div>
        {isTrashView && file.userDeleted && (
          <div className="mt-1.5">
            <span
              data-testid={`user-purged-badge-${file.id}`}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-red-50 border border-red-200 text-red-700 ecube:bg-red-50 ecube:border-red-300 ecube:text-[#0C0C14] text-[9px] sm:text-[10px] font-semibold leading-tight"
            >
              <ShieldAlert className="w-2.5 h-2.5 ecube:text-red-600 shrink-0" aria-hidden="true" />
              <span className="truncate">{t.adminUserPurgedBadge}</span>
            </span>
          </div>
        )}
      </div>

      {/* Action Footer */}
      {!isTrashView || readOnly ? (
        readOnly && isTrashView && (onAdminRestore || onAdminDeleteForever) ? (
          <div className="mt-auto pt-1.5 sm:pt-2 border-t border-[#F4F0FF] ecube:border-[#EAEAF0] flex items-center gap-1">
            <a
              href={downloadUrl}
              download={file.name}
              onClick={(e) => {
                e.stopPropagation();
                if (isCardSelectionActive) {
                  e.preventDefault();
                  onToggleSelect?.(file);
                }
              }}
              aria-label={
                isCardSelectionActive
                  ? selected
                    ? `Deselect ${file.name}`
                    : `Select ${file.name}`
                  : `${t.download} ${file.name}`
              }
              title={t.download}
              className={`p-1.5 rounded-lg bg-[#F5F1FF] hover:bg-[#EAE1FF] text-[#5423B8] ecube:bg-[#F3F3F7] ecube:hover:bg-[#E4E4EE] ecube:text-[#0C0C14] ecube:hover:text-[#0C0C14] flex items-center justify-center shrink-0 transition-colors ${
                isCardSelectionActive ? 'opacity-65' : ''
              }`}
            >
              <Download className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </a>
            {onAdminRestore && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isCardSelectionActive) {
                    onToggleSelect?.(file);
                    return;
                  }
                  onAdminRestore(file);
                }}
                aria-label={
                  isCardSelectionActive
                    ? selected
                      ? `Deselect ${file.name}`
                      : `Select ${file.name}`
                    : `${t.adminRestoreToUserBtn} ${file.name}`
                }
                className={`flex-1 py-1 sm:py-1.5 px-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:border ecube:border-emerald-600/25 ecube:text-[#0C0C14] text-[9.5px] sm:text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer min-w-0 ${
                  isCardSelectionActive ? 'opacity-65' : ''
                }`}
              >
                <RotateCcw className="w-2.5 h-2.5 sm:w-3 sm:h-3 ecube:text-emerald-700 shrink-0" />
                <span className="truncate">{t.recover}</span>
              </button>
            )}
            {onAdminDeleteForever && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isCardSelectionActive) {
                    onToggleSelect?.(file);
                    return;
                  }
                  onAdminDeleteForever(file);
                }}
                aria-label={
                  isCardSelectionActive
                    ? selected
                      ? `Deselect ${file.name}`
                      : `Select ${file.name}`
                    : `${t.permanentDelete} ${file.name}`
                }
                title={t.permanentDelete}
                className={`p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border ecube:border-red-600/25 ecube:text-[#0C0C14] flex items-center justify-center shrink-0 cursor-pointer ${
                  isCardSelectionActive ? 'opacity-65' : ''
                }`}
              >
                <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 ecube:text-red-600" />
              </button>
            )}
          </div>
        ) : (
        <div className="mt-auto pt-1.5 sm:pt-2 border-t border-[#F4F0FF] ecube:border-[#EAEAF0] flex items-center">
          <a
            href={downloadUrl}
            download={file.name}
            onClick={(e) => {
              e.stopPropagation();
              if (isCardSelectionActive) {
                e.preventDefault();
                onToggleSelect?.(file);
              }
            }}
            aria-label={
              isCardSelectionActive
                ? selected
                  ? `Deselect ${file.name}`
                  : `Select ${file.name}`
                : `Download ${file.name}`
            }
            className={`w-full py-1 sm:py-1.5 px-1 sm:px-2 rounded-lg bg-[#F5F1FF] hover:bg-[#EAE1FF] text-[#5423B8] ecube:bg-[#F3F3F7] ecube:hover:bg-[#E4E4EE] ecube:text-[#0C0C14] ecube:hover:text-[#0C0C14] text-[9px] sm:text-[11px] font-semibold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap ${
              isCardSelectionActive ? 'opacity-65' : ''
            }`}
          >
            <Download className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span className="truncate">{t.download}</span>
          </a>
        </div>
        )
      ) : (
        <div className="mt-auto pt-1.5 sm:pt-2 border-t border-[#F4F0FF] ecube:border-[#EAEAF0] flex flex-col sm:flex-row items-stretch sm:items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isCardSelectionActive) {
                onToggleSelect?.(file);
                return;
              }
              onRestore(file);
            }}
            aria-label={
              isCardSelectionActive
                ? selected
                  ? `Deselect ${file.name}`
                  : `Select ${file.name}`
                : `${t.recover} ${file.name}`
            }
            className={`flex-1 py-1 sm:py-1.5 px-1.5 sm:px-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 ecube:bg-emerald-50 ecube:hover:bg-emerald-100 ecube:border ecube:border-emerald-600/25 ecube:text-[#0C0C14] text-[10px] sm:text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
              isCardSelectionActive ? 'opacity-65' : ''
            }`}
          >
            <RotateCcw className="w-2.5 h-2.5 sm:w-3 sm:h-3 ecube:text-emerald-700 shrink-0" />
            <span>{t.recover}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isCardSelectionActive) {
                onToggleSelect?.(file);
                return;
              }
              onDeleteForever(file);
            }}
            aria-label={
              isCardSelectionActive
                ? selected
                  ? `Deselect ${file.name}`
                  : `Select ${file.name}`
                : `${t.permanentDelete} ${file.name}`
            }
            className={`flex-1 py-1 sm:py-1.5 px-1.5 sm:px-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 ecube:bg-red-50 ecube:hover:bg-red-100 ecube:border ecube:border-red-600/25 ecube:text-[#0C0C14] text-[10px] sm:text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
              isCardSelectionActive ? 'opacity-65' : ''
            }`}
          >
            <Trash2 className="w-2.5 h-2.5 sm:w-3 sm:h-3 ecube:text-red-600 shrink-0" />
            <span>{t.delete}</span>
          </button>
        </div>
      )}
    </article>
  );
}
