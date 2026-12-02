import React, { useRef, useState } from 'react';
import {
  ArrowBigUp,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  Database,
  Delete,
  Download,
  Eye,
  EyeOff,
  File as FileIcon,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  ImageOff,
  KeyRound,
  LifeBuoy,
  Loader2,
  Lock,
  Mail,
  Music,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { CloudFile, CloudFolder } from '../types/cloud';
import { HELPLINE_EMAIL, sendHelplineEmailViaGmail } from '../services/gmailService';
import {
  MAX_BATCH_UPLOAD_FILES,
  MAX_UPLOAD_FILE_BYTES,
  SCHEMA_LIMITS,
  USER_DELETED_MIGRATION_SQL,
  buildGalleryThumbnailUrl,
  buildStorageUrl,
  clampPanOffset,
  computeBatchUploadProgress,
  computeFocalZoomState,
  computePullDismissVisuals,
  computeRotatedMediaFrame,
  computeTwoFingerAngleDeg,
  computeTwoFingerRotationStep,
  formatFileSize,
  formatShortDate,
  isSchemaOrRlsErrorMessage,
  mergeUploadQueueFiles,
  resolveCarouselPagerSlots,
  resolveTargetSlideDirection,
  shouldDismissVerticalSwipe,
  snapRotationToQuarterTurn,
  stepCarouselIndex,
  validateLockerPin,
  type MediaPanOffset,
} from '../utils/cloudLogic';
import {
  formatBatchCompletedCount,
  formatQueueOverflowWarning,
  formatQueueSummary,
  formatSelectedFilesSummary,
  localizeLockerPinError,
  useLanguage,
} from '../i18n/LanguageContext';

interface UploadModalProps {
  open: boolean;
  folders: CloudFolder[];
  defaultFolderId: string;
  isLockerMode?: boolean;
  initialFiles?: File[];
  onConsumeInitialFiles?: () => void;
  onClose: () => void;
  onUploadFiles: (
    files: File[],
    targetFolderId: string,
    onProgress: (fileIndex: number, percent: number) => void
  ) => Promise<void>;
  onCreateFolderInline: (name: string) => Promise<string>;
  onOpenSetupGuide?: () => void;
}

export function UploadModal({
  open,
  folders,
  defaultFolderId,
  isLockerMode = false,
  initialFiles,
  onConsumeInitialFiles,
  onClose,
  onUploadFiles,
  onCreateFolderInline,
  onOpenSetupGuide,
}: UploadModalProps) {
  const { lang, t } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const completedRef = useRef<Set<number>>(new Set());
  const selectedFilesRef = useRef<File[]>([]);
  const pendingProgressRef = useRef<Record<number, number>>({});
  const progressFlushTimerRef = useRef<number | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [targetFolderId, setTargetFolderId] = useState<string>(defaultFolderId);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progressMap, setProgressMap] = useState<Record<number, number>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [showInlineFolder, setShowInlineFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  selectedFilesRef.current = selectedFiles;

  const activeFolders = folders.filter(
    (f) => !f.isTrashed && Boolean(f.isLocked) === Boolean(isLockerMode)
  );

  const flushPendingProgress = () => {
    if (progressFlushTimerRef.current !== null) {
      window.clearTimeout(progressFlushTimerRef.current);
      progressFlushTimerRef.current = null;
    }
    const patch = pendingProgressRef.current;
    if (Object.keys(patch).length === 0) return;
    pendingProgressRef.current = {};
    setProgressMap((prev) => ({ ...prev, ...patch }));
  };

  const appendFilesToQueue = (incoming: File[]) => {
    if (incoming.length === 0) return;
    const merged = mergeUploadQueueFiles(selectedFilesRef.current, incoming);
    selectedFilesRef.current = merged.nextFiles;
    setSelectedFiles(merged.nextFiles);

    const issues: string[] = [];
    if (merged.oversizedFiles.length > 0) {
      const names = merged.oversizedFiles.map((f) => f.name).slice(0, 3).join(', ');
      const suffix = merged.oversizedFiles.length > 3 ? ` +${merged.oversizedFiles.length - 3}` : '';
      issues.push(
        lang === 'bn'
          ? `১০০ MB-এর বেশি হওয়ায় ${merged.oversizedFiles.length}টি ফাইল আপলোড করা যাবে না (${names}${suffix})।`
          : `Cannot upload ${merged.oversizedFiles.length} file${merged.oversizedFiles.length > 1 ? 's' : ''} over 100 MB (${names}${suffix}).`
      );
    }
    if (merged.overflowCount > 0 && Number.isFinite(MAX_BATCH_UPLOAD_FILES)) {
      issues.push(
        formatQueueOverflowWarning(lang, merged.overflowCount, MAX_BATCH_UPLOAD_FILES)
      );
    }
    setErrorMsg(issues.length > 0 ? issues.join(' ') : null);
  };

  React.useEffect(() => {
    if (!open) {
      if (progressFlushTimerRef.current !== null) {
        window.clearTimeout(progressFlushTimerRef.current);
        progressFlushTimerRef.current = null;
      }
      pendingProgressRef.current = {};
      selectedFilesRef.current = [];
      setSelectedFiles([]);
      setProgressMap({});
      setErrorMsg(null);
      setSqlCopied(false);
      completedRef.current.clear();
      return;
    }
    const currentFolders = folders.filter(
      (f) => !f.isTrashed && Boolean(f.isLocked) === Boolean(isLockerMode)
    );
    const validDefault =
      defaultFolderId && currentFolders.some((f) => f.id === defaultFolderId)
        ? defaultFolderId
        : isLockerMode
        ? ''
        : currentFolders[0]?.id || '';
    setTargetFolderId(validDefault);
    setShowInlineFolder(!isLockerMode && currentFolders.length === 0);
    setNewFolderName(!isLockerMode && currentFolders.length === 0 ? 'My Files' : '');
    setErrorMsg(null);
    setProgressMap({});
    completedRef.current.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultFolderId, isLockerMode]);

  React.useEffect(() => {
    if (!open || !initialFiles || initialFiles.length === 0 || uploading) return;
    appendFilesToQueue(initialFiles);
    onConsumeInitialFiles?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFiles]);

  React.useEffect(() => {
    if (!open || uploading) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, uploading, onClose]);

  React.useEffect(() => {
    if (!open || targetFolderId || isLockerMode) return;
    const currentFolders = folders.filter((f) => !f.isTrashed && !f.isLocked);
    if (currentFolders.length > 0) {
      const nextId =
        defaultFolderId && currentFolders.some((f) => f.id === defaultFolderId)
          ? defaultFolderId
          : currentFolders[0].id;
      setTargetFolderId(nextId);
      setShowInlineFolder(false);
    }
  }, [open, folders, defaultFolderId, targetFolderId, isLockerMode]);

  if (!open) return null;

  const batchSummary = computeBatchUploadProgress(selectedFiles, progressMap);

  const handleFilesAdded = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    appendFilesToQueue(Array.from(list));
  };

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    try {
      const createdId = await onCreateFolderInline(trimmed);
      setTargetFolderId(createdId);
      setNewFolderName('');
      setShowInlineFolder(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.couldNotCreateFolder);
    }
  };

  const handleStartUpload = async () => {
    if (selectedFiles.length === 0) {
      setErrorMsg(t.chooseOneFileError);
      return;
    }
    setUploading(true);
    setErrorMsg(null);
    completedRef.current.clear();
    pendingProgressRef.current = {};
    setProgressMap({});
    try {
      let destinationId = targetFolderId;
      if ((!destinationId && !isLockerMode) || showInlineFolder) {
        const folderTitle = newFolderName.trim() || 'My Files';
        destinationId = await onCreateFolderInline(folderTitle);
        setTargetFolderId(destinationId);
        setShowInlineFolder(false);
        setNewFolderName('');
      }
      await onUploadFiles(selectedFiles, destinationId, (idx, pct) => {
        if (pct >= 100) {
          completedRef.current.add(idx);
          pendingProgressRef.current[idx] = 100;
          flushPendingProgress();
          return;
        }
        pendingProgressRef.current[idx] = pct;
        if (progressFlushTimerRef.current === null) {
          progressFlushTimerRef.current = window.setTimeout(flushPendingProgress, 80);
        }
      });
      flushPendingProgress();
      selectedFilesRef.current = [];
      setSelectedFiles([]);
      setProgressMap({});
      completedRef.current.clear();
      onClose();
    } catch (err) {
      flushPendingProgress();
      // Remove files that already uploaded & saved so retrying only uploads remaining files.
      if (completedRef.current.size > 0) {
        const done = new Set(completedRef.current);
        const remaining = selectedFilesRef.current.filter((_, idx) => !done.has(idx));
        selectedFilesRef.current = remaining;
        setSelectedFiles(remaining);
        setProgressMap({});
        completedRef.current.clear();
      }
      setErrorMsg(err instanceof Error ? err.message : t.uploadFailed);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white border border-[#E5DCFA] shadow-[0_24px_64px_rgba(84,35,184,0.22)] overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#5423B8] to-[#6D38E8] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            {isLockerMode ? <Lock className="w-5 h-5" /> : <CloudUpload className="w-5 h-5" />}
            <h2 id="upload-modal-title" className="text-base font-bold">
              {isLockerMode ? t.uploadModalLockerTitle : t.uploadModalCloudTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => !uploading && onClose()}
            aria-label={t.close}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto">
          {/* Destination folder picker */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="upload-folder-select"
                className="text-xs font-semibold text-[#1E1B4B]"
              >
                {isLockerMode ? t.lockerDestinationLabel : t.destinationFolderLabel}
              </label>
              {(activeFolders.length > 0 || isLockerMode) && (
                <button
                  type="button"
                  onClick={() => setShowInlineFolder((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#5423B8] hover:underline cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>{showInlineFolder ? t.chooseExisting : t.newFolder}</span>
                </button>
              )}
            </div>

            {showInlineFolder || (!isLockerMode && activeFolders.length === 0) ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder={t.newFolderPlaceholder}
                  maxLength={100}
                  className="flex-1 px-3.5 py-2 rounded-xl border border-[#DFD5FA] bg-[#FAF8FF] text-sm text-[#1E1B4B] focus:outline-none focus:ring-2 focus:ring-[#5423B8]/30"
                />
                {(activeFolders.length > 0 || isLockerMode) && (
                  <button
                    type="button"
                    onClick={handleCreateFolder}
                    className="px-4 py-2 rounded-xl bg-[#5423B8] text-white text-xs font-semibold hover:bg-[#43189C] cursor-pointer"
                  >
                    {t.create}
                  </button>
                )}
              </div>
            ) : (
              <select
                id="upload-folder-select"
                value={targetFolderId}
                onChange={(e) => setTargetFolderId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#DFD5FA] bg-[#FAF8FF] text-sm text-[#1E1B4B] focus:outline-none focus:ring-2 focus:ring-[#5423B8]/30"
              >
                {isLockerMode && <option value="">{t.lockerVaultRoot}</option>}
                {activeFolders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Drag & Drop + File Input */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFilesAdded(e.dataTransfer.files);
            }}
            className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
              dragging
                ? 'border-[#5423B8] bg-[#F2ECFF]'
                : 'border-[#D9CEFA] bg-[#FAF8FF] hover:border-[#5423B8]/60'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              multiple
              onChange={(e) => {
                handleFilesAdded(e.target.files);
                e.target.value = '';
              }}
              className="sr-only"
              id="flash-cloud-file-input"
            />
            <CloudUpload className="w-10 h-10 text-[#5423B8] mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#1E1B4B]">
              {t.dropFilesPrompt}
            </p>
            <p className="text-xs text-slate-600 mt-1 mb-1">
              {t.maxBatchSubtitle}
            </p>
            <p className="text-[11px] font-semibold text-amber-700 mb-4">
              {t.maxUploadWarning}
            </p>
            <label
              htmlFor="flash-cloud-file-input"
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-semibold cursor-pointer shadow-sm transition-colors"
            >
              {t.chooseFilesBtn}
            </label>
          </div>

          {/* Queue Summary + Overall Batch Progress + Selected Files Queue */}
          {selectedFiles.length > 0 && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-[#DFD5FA] bg-[#FAF8FF] px-3.5 py-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    data-testid="upload-queue-summary"
                    className="text-xs font-bold text-[#1E1B4B] tabular-nums"
                  >
                    {formatQueueSummary(
                      lang,
                      selectedFiles.length,
                      formatFileSize(batchSummary.totalBytes)
                    )}
                  </span>

                  {!uploading ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => inputRef.current?.click()}
                        className="text-xs font-semibold text-[#5423B8] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        {t.addMoreFilesBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          selectedFilesRef.current = [];
                          setSelectedFiles([]);
                          setErrorMsg(null);
                        }}
                        className="text-xs font-semibold text-slate-500 hover:text-red-600 cursor-pointer whitespace-nowrap"
                      >
                        {t.clearQueueBtn}
                      </button>
                    </div>
                  ) : (
                    <span
                      data-testid="upload-batch-progress-label"
                      className="text-xs font-bold text-[#5423B8] tabular-nums"
                    >
                      {formatBatchCompletedCount(
                        lang,
                        batchSummary.completedFiles,
                        batchSummary.totalFiles
                      )}{' '}
                      · {batchSummary.overallPercent}%
                    </span>
                  )}
                </div>

                {uploading && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                      <span>{t.batchProgressLabel}</span>
                      <span className="tabular-nums">
                        {formatFileSize(batchSummary.uploadedBytes)} /{' '}
                        {formatFileSize(batchSummary.totalBytes)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#E5DCFA] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#5423B8] to-[#7C3AED] transition-all duration-150"
                        style={{ width: `${batchSummary.overallPercent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {(() => {
                const maxRenderedRows = 150;
                const indexed = selectedFiles.map((file, idx) => ({ file, idx }));
                const visibleRows =
                  indexed.length <= maxRenderedRows
                    ? indexed
                    : uploading
                    ? [
                        ...indexed.filter(({ idx }) => {
                          const p = progressMap[idx] ?? 0;
                          return p > 0 && p < 100;
                        }),
                        ...indexed.filter(({ idx }) => (progressMap[idx] ?? 0) === 0),
                        ...indexed.filter(({ idx }) => (progressMap[idx] ?? 0) >= 100),
                      ].slice(0, maxRenderedRows)
                    : indexed.slice(0, maxRenderedRows);
                const hiddenCount = Math.max(0, selectedFiles.length - visibleRows.length);

                return (
                  <ul className="max-h-52 overflow-y-auto space-y-2 pr-1">
                    {visibleRows.map(({ file, idx }) => {
                      const pct = progressMap[idx] ?? 0;
                      return (
                        <li
                          key={`${file.name}-${file.size}-${idx}`}
                          className="rounded-xl border border-[#EDE7FD] bg-[#FAF8FF] px-3 py-2 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#1E1B4B] leading-snug line-clamp-2 [overflow-wrap:anywhere]">
                              {file.name}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {formatFileSize(file.size)}
                              {uploading
                                ? pct >= 98 && pct < 100
                                  ? ` · ${t.finalizing}`
                                  : ` · ${pct}%`
                                : ''}
                            </p>
                            {uploading && (
                              <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#E5DCFA] overflow-hidden">
                                <div
                                  className="h-full bg-[#5423B8] transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            )}
                          </div>
                          {!uploading ? (
                            <button
                              type="button"
                              onClick={() => {
                                const next = selectedFiles.filter((_, i) => i !== idx);
                                selectedFilesRef.current = next;
                                setSelectedFiles(next);
                              }}
                              aria-label={`Remove ${file.name} from queue`}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          ) : pct >= 100 ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : null}
                        </li>
                      );
                    })}
                    {hiddenCount > 0 && (
                      <li className="rounded-xl border border-dashed border-[#DFD5FA] bg-[#FAF8FF] px-3 py-2 text-center text-[11px] font-semibold text-slate-600 tabular-nums">
                        {lang === 'bn'
                          ? `আরও ${hiddenCount}টি ফাইল কিউতে রয়েছে`
                          : `+ ${hiddenCount} more files queued`}
                      </li>
                    )}
                  </ul>
                );
              })()}
            </div>
          )}

        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-[#EFEAFF] bg-[#FAF8FF] shrink-0 space-y-3">
          {errorMsg && (
            <div
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 space-y-2"
              role="alert"
            >
              <p className="leading-relaxed [overflow-wrap:anywhere]">{errorMsg}</p>
              {isSchemaOrRlsErrorMessage(errorMsg) && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="upload-copy-migration-sql"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(USER_DELETED_MIGRATION_SQL);
                        setSqlCopied(true);
                        window.setTimeout(() => setSqlCopied(false), 1800);
                      } catch {
                        // Clipboard blocked in restricted iframe
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-100/60 text-red-800 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    {sqlCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{sqlCopied ? t.copied : t.copyMigrationSqlBtn}</span>
                  </button>
                  {onOpenSetupGuide && (
                    <button
                      type="button"
                      data-testid="upload-open-setup-guide-button"
                      onClick={onOpenSetupGuide}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>{t.setupGuideButton}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={uploading}
              onClick={onClose}
              className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-white text-xs font-semibold text-slate-700 hover:bg-[#F7F4FF] cursor-pointer disabled:opacity-50"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              disabled={uploading || selectedFiles.length === 0}
              onClick={handleStartUpload}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t.uploadingLabel}</span>
                </>
              ) : (
                <span>
                  {t.uploadButton} {selectedFiles.length > 0 ? `(${selectedFiles.length})` : ''}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface PreviewModalProps {
  file: CloudFile | null;
  files?: CloudFile[];
  readOnly?: boolean;
  onClose: () => void;
  onSelectFile?: (file: CloudFile) => void;
  onToggleFavorite: (file: CloudFile) => void;
  onMoveToTrash: (file: CloudFile) => void;
}

interface PreviewThumbnailTileProps {
  item: CloudFile;
  active: boolean;
  videoLabel: string;
  onSelect: (file: CloudFile) => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
}

function PreviewThumbnailTile({
  item,
  active,
  videoLabel,
  onSelect,
  buttonRef,
}: PreviewThumbnailTileProps) {
  const primaryThumbUrl = buildGalleryThumbnailUrl(item);
  const inlineUrl = buildStorageUrl(item, false);
  const [thumbSrc, setThumbSrc] = useState(primaryThumbUrl);
  const [thumbFailed, setThumbFailed] = useState(false);

  React.useEffect(() => {
    setThumbSrc(primaryThumbUrl);
    setThumbFailed(false);
  }, [item.id, primaryThumbUrl]);

  const handleThumbError = () => {
    if (thumbSrc !== inlineUrl && inlineUrl) {
      setThumbSrc(inlineUrl);
      return;
    }
    if (item.previewUrl && item.previewUrl.startsWith('/assets/') && thumbSrc !== item.previewUrl) {
      setThumbSrc(item.previewUrl);
      return;
    }
    setThumbFailed(true);
  };

  const ext = item.name.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE';

  return (
    <button
      ref={buttonRef}
      type="button"
      data-no-swipe="true"
      data-testid={`preview-thumb-${item.id}`}
      onClick={() => onSelect(item)}
      aria-label={item.name}
      aria-current={active ? 'true' : undefined}
      title={item.name}
      className={`relative w-11 h-11 sm:w-12 sm:h-12 shrink-0 rounded-[14px] overflow-hidden bg-black flex items-center justify-center transition-[transform,opacity,box-shadow] duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
        active
          ? 'scale-110 mx-1 ring-2 ring-white opacity-100 shadow-[0_4px_14px_rgba(255,255,255,0.22)]'
          : 'ring-1 ring-white/15 opacity-55 hover:opacity-90 hover:scale-105'
      }`}
    >
      {item.category === 'image' && !thumbFailed && thumbSrc ? (
        <img
          src={thumbSrc}
          alt={item.name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={handleThumbError}
          className="w-full h-full object-cover"
        />
      ) : item.category === 'video' ? (
        <div className="w-full h-full relative bg-black flex items-center justify-center">
          {item.previewUrl && item.previewUrl.startsWith('/assets/') && !thumbFailed ? (
            <img
              src={item.previewUrl}
              alt={item.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setThumbFailed(true)}
              className="w-full h-full object-cover opacity-85"
            />
          ) : (
            <video
              src={inlineUrl}
              muted
              playsInline
              preload="metadata"
              className="w-full h-full object-cover opacity-80"
            />
          )}
          <span
            aria-label={videoLabel}
            className="absolute inset-0 flex items-center justify-center bg-black/25"
          >
            <span className="w-5 h-5 rounded-full bg-black/65 border border-white/30 text-white flex items-center justify-center">
              <Play className="w-2.5 h-2.5 fill-white ml-0.5" />
            </span>
          </span>
        </div>
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-0.5 px-1 text-[#C4B5FD]">
          {item.category === 'audio' ? (
            <Music className="w-4 h-4 sm:w-5 sm:h-5" />
          ) : item.category === 'document' ? (
            <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
          ) : item.category === 'image' ? (
            <ImageOff className="w-4 h-4 sm:w-5 sm:h-5" />
          ) : (
            <FileIcon className="w-4 h-4 sm:w-5 sm:h-5" />
          )}
          <span className="text-[8px] font-mono font-bold tracking-wider text-white/75 truncate max-w-full">
            {ext}
          </span>
        </div>
      )}
    </button>
  );
}

const SLIDE_GAP_PX = 16;

interface PreviewSlideMediaProps {
  slotFile: CloudFile;
  slotRole: 'prev' | 'center' | 'next';
  isSettled: boolean;
  isPausedForSlide: boolean;
  zoomScale: number;
  panOffset: MediaPanOffset;
  isZoomGesturing: boolean;
  rotationDeg?: number;
  isRotateGesturing?: boolean;
  stageWidth?: number;
  stageHeight?: number;
  downloadUrl: string;
  isVideoControlBarTarget: (target: EventTarget | null, clientY: number) => boolean;
  onCenterImageZoomableChange?: (ready: boolean) => void;
}

function PreviewSlideMedia({
  slotFile,
  slotRole,
  isSettled,
  isPausedForSlide,
  zoomScale,
  panOffset,
  isZoomGesturing,
  rotationDeg = 0,
  isRotateGesturing = false,
  stageWidth = 375,
  stageHeight = 667,
  downloadUrl,
  isVideoControlBarTarget,
  onCenterImageZoomableChange,
}: PreviewSlideMediaProps) {
  const { t } = useLanguage();
  const inlineUrl = buildStorageUrl(slotFile, false);
  const staticAssetFallback =
    slotFile.previewUrl && slotFile.previewUrl.startsWith('/assets/') ? slotFile.previewUrl : '';
  const [useFallbackSrc, setUseFallbackSrc] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const wasPlayingBeforePauseRef = useRef(false);

  React.useEffect(() => {
    setUseFallbackSrc(false);
    setImgFailed(false);
    wasPlayingBeforePauseRef.current = false;
  }, [slotFile.id, inlineUrl]);

  const activeImgSrc = useFallbackSrc && staticAssetFallback ? staticAssetFallback : inlineUrl;
  const isZoomableImgReady =
    slotFile.category === 'image' && !imgFailed && Boolean(activeImgSrc);

  React.useEffect(() => {
    if (slotRole === 'center') {
      onCenterImageZoomableChange?.(isZoomableImgReady);
    }
  }, [slotRole, isZoomableImgReady, onCenterImageZoomableChange]);

  React.useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || slotRole !== 'center' || slotFile.category !== 'video') return;
    if (isPausedForSlide) {
      if (!videoEl.paused) {
        wasPlayingBeforePauseRef.current = true;
        videoEl.pause();
      }
    } else if (wasPlayingBeforePauseRef.current) {
      wasPlayingBeforePauseRef.current = false;
      void videoEl.play().catch(() => {});
    }
  }, [isPausedForSlide, slotRole, slotFile.category]);

  const isCenter = slotRole === 'center';
  const isZoomableSlot =
    isCenter && (isZoomableImgReady || slotFile.category === 'video');
  const activeRotation = isCenter ? rotationDeg : 0;
  const rotatedFrame = computeRotatedMediaFrame(stageWidth, stageHeight, activeRotation);

  return (
    <div
      data-stage-backdrop="true"
      style={{
        transform: isZoomableSlot
          ? `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomScale})`
          : undefined,
        transformOrigin: 'center center',
        transition: isZoomGesturing
          ? 'none'
          : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className={`w-full h-full flex items-center justify-center motion-reduce:transition-none ${
        !isCenter ? 'pointer-events-none' : ''
      } ${isZoomableSlot && zoomScale > 1.01 ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      <div
        data-stage-backdrop="true"
        style={{
          width: rotatedFrame.quarterTurn ? `${rotatedFrame.width}px` : '100%',
          height: rotatedFrame.quarterTurn ? `${rotatedFrame.height}px` : '100%',
          transform: activeRotation !== 0 ? `rotate(${activeRotation}deg)` : undefined,
          transformOrigin: 'center center',
          transition:
            isCenter && isRotateGesturing
              ? 'none'
              : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), width 220ms cubic-bezier(0.16, 1, 0.3, 1), height 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="shrink-0 flex items-center justify-center motion-reduce:transition-none"
      >
      {slotFile.category === 'image' ? (
        !imgFailed && activeImgSrc ? (
          <img
            key={slotFile.id}
            src={activeImgSrc}
            alt={slotFile.name}
            draggable={false}
            loading="eager"
            referrerPolicy="no-referrer"
            onError={() => {
              if (
                !useFallbackSrc &&
                staticAssetFallback &&
                staticAssetFallback !== inlineUrl
              ) {
                setUseFallbackSrc(true);
              } else {
                setImgFailed(true);
              }
            }}
            className="w-full h-full object-contain shadow-2xl"
          />
        ) : (
          <div className="bg-neutral-950 rounded-2xl p-6 sm:p-8 border border-white/15 text-center max-w-sm mx-4 text-white">
            <ImageOff className="w-11 h-11 text-[#A78BFA] mx-auto mb-3" />
            <p className="text-sm font-bold text-white mb-1 break-words">{slotFile.name}</p>
            <p className="text-xs text-white/65 mb-4">{t.previewUnavailableImg}</p>
            {isCenter && (
              <button
                type="button"
                onClick={() => {
                  setUseFallbackSrc(false);
                  setImgFailed(false);
                }}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#5423B8] text-white text-xs font-semibold hover:bg-[#6D38DE] cursor-pointer"
              >
                {t.retryPreview}
              </button>
            )}
          </div>
        )
      ) : slotFile.category === 'video' ? (
        isCenter ? (
          <video
            ref={videoRef}
            key={slotFile.id}
            src={inlineUrl}
            controls
            autoPlay
            playsInline
            onDoubleClick={(e) => {
              if (!isVideoControlBarTarget(e.target, e.clientY)) {
                e.preventDefault();
              }
            }}
            className={`w-full h-full object-contain bg-black shadow-2xl ${
              !isSettled ? 'pointer-events-none' : ''
            }`}
          />
        ) : (
          <div className="relative w-full h-full flex items-center justify-center bg-black pointer-events-none">
            {staticAssetFallback ? (
              <img
                key={`${slotFile.id}-poster`}
                src={staticAssetFallback}
                alt={slotFile.name}
                draggable={false}
                loading="eager"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain bg-black"
              />
            ) : (
              <video
                key={`${slotFile.id}-frame`}
                src={inlineUrl}
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-contain bg-black"
              />
            )}
            <span
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
            >
              <span className="w-14 h-14 rounded-full bg-black/55 backdrop-blur-sm border border-white/25 text-white flex items-center justify-center shadow-lg">
                <Play className="w-6 h-6 fill-white ml-0.5" />
              </span>
            </span>
          </div>
        )
      ) : slotFile.category === 'audio' ? (
        <div className="w-full max-w-md mx-4 bg-neutral-950 rounded-2xl p-6 border border-white/15 text-center space-y-4">
          <Music className="w-11 h-11 text-[#A78BFA] mx-auto" />
          <p className="text-sm font-semibold text-white [overflow-wrap:anywhere]">
            {slotFile.name}
          </p>
          {isCenter && <audio key={slotFile.id} src={inlineUrl} controls className="w-full" />}
        </div>
      ) : slotFile.mimeType === 'application/pdf' ? (
        <iframe
          key={slotFile.id}
          src={inlineUrl}
          title={slotFile.name}
          className={`w-full h-full border-0 bg-white ${
            !isCenter || !isSettled ? 'pointer-events-none' : ''
          }`}
        />
      ) : (
        <div className="bg-neutral-950 rounded-2xl p-6 sm:p-8 border border-white/15 text-center max-w-sm mx-4">
          <FileIcon className="w-11 h-11 text-[#A78BFA] mx-auto mb-3" />
          <p className="text-sm font-bold text-white mb-1 break-words">{slotFile.name}</p>
          <p className="text-xs text-white/65 mb-5">{t.previewUnavailableDoc}</p>
          {isCenter && (
            <a
              href={downloadUrl}
              download={slotFile.name}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#5423B8] text-white text-xs font-semibold hover:bg-[#6D38DE]"
            >
              <Download className="w-4 h-4" />
              <span>{t.downloadFileBtn}</span>
            </a>
          )}
        </div>
      )}
      </div>
    </div>
  );
}

export function PreviewModal({
  file,
  files,
  readOnly = false,
  onClose,
  onSelectFile,
  onToggleFavorite,
  onMoveToTrash,
}: PreviewModalProps) {
  const { t } = useLanguage();
  const inlineUrl = file ? buildStorageUrl(file, false) : '';
  const downloadUrl = file ? buildStorageUrl(file, true) : '';
  const [centerImgZoomable, setCenterImgZoomable] = useState(true);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isDismissingDown, setIsDismissingDown] = useState(false);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState<MediaPanOffset>({ x: 0, y: 0 });
  const [isZoomGesturing, setIsZoomGesturing] = useState(false);
  const [isRotateGesturing, setIsRotateGesturing] = useState(false);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 375, height: 667 }
  );
  const stageWidth = stageSize.width;
  const stageHeight = stageSize.height;
  const [animateTrack, setAnimateTrack] = useState(false);
  const [animateVertical, setAnimateVertical] = useState(false);
  const [slideTransition, setSlideTransition] = useState<{
    targetFile: CloudFile;
    direction: -1 | 1;
    stride: number;
    phase: 'arming' | 'sliding';
  } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const justDraggedRef = useRef(false);
  const lastEmptyTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastMediaTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  const verticalSpringTimerRef = useRef<number | null>(null);
  const slideTimerRef = useRef<number | null>(null);
  const slideSpringTimerRef = useRef<number | null>(null);
  const slideRafRef = useRef<number | null>(null);
  const slideTransitionRef = useRef(slideTransition);
  slideTransitionRef.current = slideTransition;
  const justSlidFileIdRef = useRef<string | null>(null);
  const prevFileIdRef = useRef<string | null>(null);
  const wasZoomedRef = useRef(false);
  const zoomScaleRef = useRef(1);
  const panOffsetRef = useRef<MediaPanOffset>({ x: 0, y: 0 });
  const rotationDegRef = useRef(0);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    lastDistance: number;
    lastMidX: number;
    lastMidY: number;
    lastAngleDeg: number;
    cumulativeTwistDeg: number;
    isRotationEngaged: boolean;
  } | null>(null);
  const committedStageAnimRef = useRef<{ id: string | null; cls: string }>({
    id: null,
    cls: 'preview-stage-enter',
  });
  const pointerGestureRef = useRef<
    | {
        mode: 'swipe';
        pointerId: number;
        startX: number;
        startY: number;
        startTime: number;
        lockedAxis: 'x' | 'y' | null;
        captured: boolean;
      }
    | {
        mode: 'pan';
        pointerId: number;
        startX: number;
        startY: number;
        originPanX: number;
        originPanY: number;
        moved: boolean;
        captured: boolean;
      }
    | null
  >(null);

  const carouselFiles = React.useMemo(() => {
    if (!file) return [];
    if (files && files.length > 0) {
      return files.some((item) => item.id === file.id) ? files : [file, ...files];
    }
    return [file];
  }, [file, files]);

  const activeIndex = file ? carouselFiles.findIndex((item) => item.id === file.id) : -1;
  const safeIndex = activeIndex >= 0 ? activeIndex : 0;
  const hasPrev = carouselFiles.length > 1 && safeIndex > 0;
  const hasNext = carouselFiles.length > 1 && safeIndex < carouselFiles.length - 1;

  const clearSlideTimers = React.useCallback(() => {
    if (slideTimerRef.current !== null) {
      window.clearTimeout(slideTimerRef.current);
      slideTimerRef.current = null;
    }
    if (slideSpringTimerRef.current !== null) {
      window.clearTimeout(slideSpringTimerRef.current);
      slideSpringTimerRef.current = null;
    }
    if (slideRafRef.current !== null) {
      window.cancelAnimationFrame(slideRafRef.current);
      slideRafRef.current = null;
    }
  }, []);

  const applyZoomState = React.useCallback((nextScale: number, nextPan: MediaPanOffset) => {
    zoomScaleRef.current = nextScale;
    panOffsetRef.current = nextPan;
    setZoomScale(nextScale);
    setPanOffset(nextPan);
  }, []);

  const updateRotationDeg = React.useCallback((nextDeg: number) => {
    rotationDegRef.current = nextDeg;
    setRotationDeg(nextDeg);
  }, []);

  const resetZoom = React.useCallback(() => {
    applyZoomState(1, { x: 0, y: 0 });
    setChromeHidden(false);
  }, [applyZoomState]);

  const requestClose = React.useCallback(() => {
    if (isClosing) return;
    clearSlideTimers();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      onClose();
      return;
    }
    setIsClosing(true);
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setIsClosing(false);
      onClose();
    }, 195);
  }, [isClosing, onClose, clearSlideTimers]);

  const finishSlideTransition = React.useCallback(() => {
    clearSlideTimers();
    const active = slideTransitionRef.current;
    if (!active) return;
    slideTransitionRef.current = null;
    justSlidFileIdRef.current = active.targetFile.id;
    setAnimateTrack(false);
    setSlideTransition(null);
    setDragOffsetX(0);
    setIsDragging(false);
    onSelectFile?.(active.targetFile);
  }, [clearSlideTimers, onSelectFile]);

  const startSlideTransition = React.useCallback(
    (targetFile: CloudFile, direction: -1 | 1, fromDragRelease: boolean) => {
      if (isClosing || !onSelectFile) return;
      clearSlideTimers();
      applyZoomState(1, { x: 0, y: 0 });
      updateRotationDeg(0);
      setIsRotateGesturing(false);
      setIsDragging(false);

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion) {
        justSlidFileIdRef.current = targetFile.id;
        slideTransitionRef.current = null;
        setAnimateTrack(false);
        setSlideTransition(null);
        setDragOffsetX(0);
        onSelectFile(targetFile);
        return;
      }

      const measuredWidth =
        stageRef.current?.getBoundingClientRect().width || stageWidth || 375;
      const stride = measuredWidth + SLIDE_GAP_PX;

      if (fromDragRelease) {
        const nextState = { targetFile, direction, stride, phase: 'sliding' as const };
        slideTransitionRef.current = nextState;
        setDragOffsetX(0);
        setAnimateTrack(true);
        setSlideTransition(nextState);
        slideTimerRef.current = window.setTimeout(finishSlideTransition, 240);
        return;
      }

      const armedState = { targetFile, direction, stride, phase: 'arming' as const };
      slideTransitionRef.current = armedState;
      setDragOffsetX(0);
      setAnimateTrack(false);
      setSlideTransition(armedState);

      slideRafRef.current = window.requestAnimationFrame(() => {
        slideRafRef.current = window.requestAnimationFrame(() => {
          slideRafRef.current = null;
          const slidingState = { targetFile, direction, stride, phase: 'sliding' as const };
          slideTransitionRef.current = slidingState;
          setAnimateTrack(true);
          setSlideTransition(slidingState);
          slideTimerRef.current = window.setTimeout(finishSlideTransition, 240);
        });
      });
    },
    [
      isClosing,
      onSelectFile,
      clearSlideTimers,
      applyZoomState,
      stageWidth,
      finishSlideTransition,
    ]
  );

  const goToOffset = React.useCallback(
    (delta: -1 | 1) => {
      if (isClosing || !onSelectFile || carouselFiles.length <= 1) return;
      const nextIdx = stepCarouselIndex(safeIndex, delta, carouselFiles.length);
      if (nextIdx >= 0 && nextIdx !== safeIndex && carouselFiles[nextIdx]) {
        startSlideTransition(carouselFiles[nextIdx], delta, false);
      }
    },
    [carouselFiles, isClosing, onSelectFile, safeIndex, startSlideTransition]
  );

  const triggerSlideToFile = React.useCallback(
    (targetItem: CloudFile) => {
      if (isClosing || !onSelectFile) return;
      const targetIdx = carouselFiles.findIndex((item) => item.id === targetItem.id);
      if (targetIdx < 0 || targetIdx === safeIndex) return;
      if (slideTransitionRef.current?.targetFile.id === targetItem.id) return;
      const dir = resolveTargetSlideDirection(safeIndex, targetIdx);
      if (!dir) return;
      startSlideTransition(targetItem, dir, false);
    },
    [isClosing, onSelectFile, carouselFiles, safeIndex, startSlideTransition]
  );

  React.useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
      }
      if (verticalSpringTimerRef.current !== null) {
        window.clearTimeout(verticalSpringTimerRef.current);
      }
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
      }
      clearSlideTimers();
    };
  }, [clearSlideTimers]);

  React.useEffect(() => {
    if (!file) {
      setChromeHidden(false);
      setIsDismissingDown(false);
      setDragOffsetY(0);
      setAnimateVertical(false);
      prevFileIdRef.current = null;
      justSlidFileIdRef.current = null;
    }
  }, [file]);

  React.useEffect(() => {
    if (!file) return;
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [file?.id]);

  React.useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (dismissTimerRef.current !== null) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    if (verticalSpringTimerRef.current !== null) {
      window.clearTimeout(verticalSpringTimerRef.current);
      verticalSpringTimerRef.current = null;
    }
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
    clearSlideTimers();
    slideTransitionRef.current = null;
    setSlideTransition(null);
    setAnimateTrack(false);
    setAnimateVertical(false);
    setIsClosing(false);
    setIsDismissingDown(false);
    setCenterImgZoomable(true);
    setDragOffsetX(0);
    setDragOffsetY(0);
    setIsDragging(false);
    setIsZoomGesturing(false);
    setIsRotateGesturing(false);
    updateRotationDeg(0);
    applyZoomState(1, { x: 0, y: 0 });
    pointerGestureRef.current = null;
    activePointersRef.current.clear();
    pinchRef.current = null;
    lastEmptyTapRef.current = null;
    lastMediaTapRef.current = null;
  }, [file?.id, inlineUrl, applyZoomState, updateRotationDeg, clearSlideTimers]);

  const entryStageAnimClass = !file
    ? 'preview-stage-enter'
    : committedStageAnimRef.current.id === file.id
      ? committedStageAnimRef.current.cls
      : justSlidFileIdRef.current === file.id
        ? ''
        : prevFileIdRef.current === null
          ? 'preview-stage-enter'
          : '';

  React.useEffect(() => {
    prevFileIdRef.current = file?.id ?? null;
    if (file?.id && justSlidFileIdRef.current === file.id) {
      justSlidFileIdRef.current = null;
    }
    committedStageAnimRef.current = {
      id: file?.id ?? null,
      cls: entryStageAnimClass,
    };
  }, [file?.id, entryStageAnimClass]);

  React.useEffect(() => {
    if (!file?.id) return;
    const activeThumb = thumbRefs.current[file.id];
    if (!activeThumb) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeThumb.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'center',
    });
  }, [file?.id, carouselFiles.length]);

  React.useEffect(() => {
    if (!file) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        requestClose();
        return;
      }
      const activeTag = document.activeElement?.tagName;
      if (
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        activeTag === 'VIDEO' ||
        activeTag === 'AUDIO'
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        if (hasPrev) {
          e.preventDefault();
          goToOffset(-1);
        }
      } else if (e.key === 'ArrowRight') {
        if (hasNext) {
          e.preventDefault();
          goToOffset(1);
        }
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        setIsRotateGesturing(false);
        updateRotationDeg(rotationDegRef.current + 90);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [file, requestClose, hasPrev, hasNext, goToOffset, updateRotationDeg]);

  const staticAssetFallback =
    file && file.previewUrl && file.previewUrl.startsWith('/assets/') ? file.previewUrl : '';
  const effectiveDownloadUrl = downloadUrl || staticAssetFallback;
  const isZoomableMedia = Boolean(
    file && ((file.category === 'image' && centerImgZoomable) || file.category === 'video')
  );
  const isZoomedIn = isZoomableMedia && zoomScale > 1.01;
  const shouldHideChrome = chromeHidden || isZoomedIn || dragOffsetY > 8 || isDismissingDown;

  React.useEffect(() => {
    if (wasZoomedRef.current && !isZoomedIn) {
      setChromeHidden(false);
    }
    wasZoomedRef.current = isZoomedIn;
  }, [isZoomedIn]);

  React.useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || !file || !isZoomableMedia) return;

    const handleWheel = (e: WheelEvent) => {
      if (isClosing) return;
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest('button, a, input, select, textarea, iframe, audio, [data-no-swipe="true"]')
      ) {
        return;
      }
      e.preventDefault();
      const rawDeltaY =
        e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 320 : e.deltaY;
      if (!rawDeltaY) return;
      const factor = Math.max(0.7, Math.min(1.4, Math.exp(-rawDeltaY * 0.0022)));
      const rect = stageEl.getBoundingClientRect();
      const next = computeFocalZoomState({
        currentScale: zoomScaleRef.current,
        currentPan: panOffsetRef.current,
        nextScale: zoomScaleRef.current * factor,
        focalPointFromCenter: {
          x: e.clientX - (rect.left + rect.width / 2),
          y: e.clientY - (rect.top + rect.height / 2),
        },
        viewportWidth: rect.width,
        viewportHeight: rect.height,
      });
      applyZoomState(next.scale, next.pan);
    };

    stageEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => stageEl.removeEventListener('wheel', handleWheel);
  }, [file, isZoomableMedia, isClosing, applyZoomState]);

  if (!file) return null;

  const stageAnimClass = isClosing ? 'preview-stage-exit' : entryStageAnimClass;

  const isVideoControlBarTarget = (target: EventTarget | null, clientY: number): boolean => {
    if (!(target instanceof Element)) return false;
    const videoEl = target.closest('video');
    if (!videoEl) return false;
    const rect = videoEl.getBoundingClientRect();
    // Preserve native HTML5 video scrubber & transport controls along the bottom edge
    return rect.bottom - clientY <= 72;
  };

  const shouldIgnoreSwipeTarget = (target: EventTarget | null, clientY: number): boolean => {
    if (!(target instanceof Element)) return false;
    if (
      target.closest(
        'button, a, input, select, textarea, iframe, audio, [data-no-swipe="true"]'
      )
    ) {
      return true;
    }
    return isVideoControlBarTarget(target, clientY);
  };

  const getFirstTwoPointers = (): [{ x: number; y: number }, { x: number; y: number }] | null => {
    if (activePointersRef.current.size < 2) return null;
    const iter = activePointersRef.current.values();
    const first = iter.next().value;
    const second = iter.next().value;
    if (!first || !second) return null;
    return [first, second];
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (slideTransitionRef.current || isClosing || isDismissingDown) return;
    if (shouldIgnoreSwipeTarget(e.target, e.clientY)) return;

    if (slideSpringTimerRef.current !== null) {
      window.clearTimeout(slideSpringTimerRef.current);
      slideSpringTimerRef.current = null;
      setAnimateTrack(false);
    }
    if (verticalSpringTimerRef.current !== null) {
      window.clearTimeout(verticalSpringTimerRef.current);
      verticalSpringTimerRef.current = null;
      setAnimateVertical(false);
    }

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (isZoomableMedia && activePointersRef.current.size === 2) {
      const pair = getFirstTwoPointers();
      if (pair) {
        pointerGestureRef.current = null;
        setIsDragging(false);
        setDragOffsetX(0);
        setDragOffsetY(0);
        const [p1, p2] = pair;
        pinchRef.current = {
          lastDistance: Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
          lastMidX: (p1.x + p2.x) / 2,
          lastMidY: (p1.y + p2.y) / 2,
          lastAngleDeg: computeTwoFingerAngleDeg(p1, p2),
          cumulativeTwistDeg: 0,
          isRotationEngaged: false,
        };
        justDraggedRef.current = true;
        setIsZoomGesturing(true);
        setIsRotateGesturing(false);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore capture failure
        }
      }
      return;
    }

    if (activePointersRef.current.size !== 1) return;

    justDraggedRef.current = false;
    if (isZoomableMedia && zoomScaleRef.current > 1.01) {
      pointerGestureRef.current = {
        mode: 'pan',
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originPanX: panOffsetRef.current.x,
        originPanY: panOffsetRef.current.y,
        moved: false,
        captured: false,
      };
      return;
    }

    pointerGestureRef.current = {
      mode: 'swipe',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      lockedAxis: null,
      captured: false,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinchRef.current && activePointersRef.current.size >= 2) {
      const pair = getFirstTwoPointers();
      if (!pair) return;
      const [p1, p2] = pair;
      const nextDistance = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const scaleRatio = nextDistance / pinchRef.current.lastDistance;
      const panDeltaX = midX - pinchRef.current.lastMidX;
      const panDeltaY = midY - pinchRef.current.lastMidY;

      const rect = stageRef.current?.getBoundingClientRect();
      const vw = rect?.width || 375;
      const vh = rect?.height || 500;
      const cx = rect ? rect.left + rect.width / 2 : midX;
      const cy = rect ? rect.top + rect.height / 2 : midY;

      const next = computeFocalZoomState({
        currentScale: zoomScaleRef.current,
        currentPan: {
          x: panOffsetRef.current.x + panDeltaX,
          y: panOffsetRef.current.y + panDeltaY,
        },
        nextScale: zoomScaleRef.current * scaleRatio,
        focalPointFromCenter: { x: midX - cx, y: midY - cy },
        viewportWidth: vw,
        viewportHeight: vh,
      });

      applyZoomState(next.scale, next.pan);

      const nextAngleDeg = computeTwoFingerAngleDeg(p1, p2);
      const rotStep = computeTwoFingerRotationStep({
        prevAngleDeg: pinchRef.current.lastAngleDeg,
        nextAngleDeg,
        cumulativeTwistDeg: pinchRef.current.cumulativeTwistDeg,
        isRotationEngaged: pinchRef.current.isRotationEngaged,
        currentRotationDeg: rotationDegRef.current,
      });
      if (rotStep.isRotationEngaged) {
        setIsRotateGesturing(true);
        updateRotationDeg(rotStep.nextRotationDeg);
      }

      pinchRef.current = {
        lastDistance: nextDistance,
        lastMidX: midX,
        lastMidY: midY,
        lastAngleDeg: rotStep.nextAngleDeg,
        cumulativeTwistDeg: rotStep.cumulativeTwistDeg,
        isRotationEngaged: rotStep.isRotationEngaged,
      };
      justDraggedRef.current = true;
      return;
    }

    const gesture = pointerGestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;

    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;

    if (gesture.mode === 'pan') {
      if (!gesture.moved) {
        if (Math.hypot(dx, dy) < 4) return;
        gesture.moved = true;
        justDraggedRef.current = true;
        setIsZoomGesturing(true);
        if (!gesture.captured) {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
            gesture.captured = true;
          } catch {
            // ignore capture failure
          }
        }
      }
      const rect = stageRef.current?.getBoundingClientRect();
      const clamped = clampPanOffset(
        gesture.originPanX + dx,
        gesture.originPanY + dy,
        zoomScaleRef.current,
        rect?.width || 375,
        rect?.height || 500
      );
      applyZoomState(zoomScaleRef.current, clamped);
      return;
    }

    if (!gesture.lockedAxis) {
      if (Math.hypot(dx, dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.15) {
        if (dy <= 0) {
          pointerGestureRef.current = null;
          return;
        }
        gesture.lockedAxis = 'y';
        setIsDragging(true);
        if (!gesture.captured) {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
            gesture.captured = true;
          } catch {
            // ignore capture failure
          }
        }
      } else {
        if (carouselFiles.length <= 1 || !onSelectFile) {
          pointerGestureRef.current = null;
          return;
        }
        gesture.lockedAxis = 'x';
        setIsDragging(true);
        if (!gesture.captured) {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
            gesture.captured = true;
          } catch {
            // ignore capture failure
          }
        }
      }
    }

    if (gesture.lockedAxis === 'y') {
      justDraggedRef.current = true;
      setDragOffsetY(Math.max(0, dy));
      return;
    }

    if (gesture.lockedAxis === 'x') {
      justDraggedRef.current = true;
      const pushingPastEdge = (dx > 0 && !hasPrev) || (dx < 0 && !hasNext);
      setDragOffsetX(pushingPastEdge ? dx * 0.28 : dx);
    }
  };

  const finishStagePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore release failure
    }

    if (pinchRef.current) {
      if (activePointersRef.current.size < 2) {
        const wasRotating = pinchRef.current.isRotationEngaged;
        pinchRef.current = null;
        setIsZoomGesturing(false);
        setIsRotateGesturing(false);
        if (wasRotating || rotationDegRef.current % 90 !== 0) {
          updateRotationDeg(snapRotationToQuarterTurn(rotationDegRef.current));
        }
        const remaining = activePointersRef.current.entries().next();
        if (!remaining.done && zoomScaleRef.current > 1.01) {
          const [remId, remPos] = remaining.value;
          pointerGestureRef.current = {
            mode: 'pan',
            pointerId: remId,
            startX: remPos.x,
            startY: remPos.y,
            originPanX: panOffsetRef.current.x,
            originPanY: panOffsetRef.current.y,
            moved: true,
            captured: false,
          };
        }
      }
      return;
    }

    const gesture = pointerGestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;

    if (gesture.mode === 'pan') {
      pointerGestureRef.current = null;
      setIsZoomGesturing(false);
      return;
    }

    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;
    const elapsedMs = Math.max(1, Date.now() - gesture.startTime);

    if (gesture.lockedAxis === 'y') {
      pointerGestureRef.current = null;
      setIsDragging(false);
      const pullDown = Math.max(0, dy);
      if (shouldDismissVerticalSwipe(pullDown, elapsedMs)) {
        const prefersReducedMotion =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (prefersReducedMotion) {
          setDragOffsetY(0);
          onClose();
          return;
        }
        clearSlideTimers();
        setIsDismissingDown(true);
        setAnimateVertical(true);
        setDragOffsetY(
          typeof window !== 'undefined' ? Math.max(280, Math.round(window.innerHeight * 0.48)) : 320
        );
        dismissTimerRef.current = window.setTimeout(() => {
          dismissTimerRef.current = null;
          setIsDismissingDown(false);
          setDragOffsetY(0);
          setAnimateVertical(false);
          onClose();
        }, 185);
      } else {
        setAnimateVertical(true);
        setDragOffsetY(0);
        verticalSpringTimerRef.current = window.setTimeout(() => {
          verticalSpringTimerRef.current = null;
          setAnimateVertical(false);
        }, 195);
      }
      return;
    }

    const velocity = Math.abs(dx) / elapsedMs;
    const passedSwipe =
      gesture.lockedAxis === 'x' &&
      (Math.abs(dx) >= 56 || (Math.abs(dx) >= 24 && velocity >= 0.45));

    pointerGestureRef.current = null;
    setIsDragging(false);

    if (passedSwipe) {
      if (dx < 0 && hasNext && carouselFiles[safeIndex + 1]) {
        startSlideTransition(carouselFiles[safeIndex + 1], 1, true);
        return;
      }
      if (dx > 0 && hasPrev && carouselFiles[safeIndex - 1]) {
        startSlideTransition(carouselFiles[safeIndex - 1], -1, true);
        return;
      }
    }

    if (gesture.lockedAxis === 'x') {
      setAnimateTrack(true);
      setDragOffsetX(0);
      slideSpringTimerRef.current = window.setTimeout(() => {
        slideSpringTimerRef.current = null;
        if (!slideTransitionRef.current) {
          setAnimateTrack(false);
        }
      }, 200);
    } else {
      setDragOffsetX(0);
    }
  };

  const pagerSlots = resolveCarouselPagerSlots(
    carouselFiles,
    safeIndex,
    slideTransition
      ? { targetFile: slideTransition.targetFile, direction: slideTransition.direction }
      : null
  );
  const trackOffsetPx =
    slideTransition && slideTransition.phase === 'sliding'
      ? -slideTransition.direction * slideTransition.stride
      : dragOffsetX;
  const pullVisuals = computePullDismissVisuals(dragOffsetY);
  const isSettled = !isDragging && !slideTransition && !isDismissingDown && dragOffsetY === 0;
  const isPausedForSlide =
    isDragging || Boolean(slideTransition) || dragOffsetY > 0 || isDismissingDown;

  return (
    <div
      data-testid="fullscreen-gallery-viewer"
      className={`fixed inset-0 z-50 overflow-hidden select-none ${
        isClosing
          ? 'preview-backdrop-exit pointer-events-none'
          : isDismissingDown
            ? 'pointer-events-none'
            : 'preview-backdrop-enter'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${file.name}`}
    >
      <div
        aria-hidden="true"
        style={{
          opacity: isDismissingDown ? 0 : pullVisuals.backdropOpacity,
          transition: animateVertical
            ? 'opacity 185ms cubic-bezier(0.16, 1, 0.3, 1)'
            : 'none',
        }}
        className="absolute inset-0 bg-black pointer-events-none motion-reduce:transition-none"
      />
      {/* Top Floating Pure Black Scrim Header */}
      <header
        aria-hidden={shouldHideChrome}
        className={`absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/95 via-black/65 to-transparent px-3 sm:px-6 pt-3 pb-6 sm:py-3.5 sm:pb-6 flex items-center justify-between gap-3 transition-all duration-200 ease-out motion-reduce:transition-none ${
          shouldHideChrome
            ? 'opacity-0 -translate-y-2 pointer-events-none'
            : 'opacity-100 translate-y-0'
        }`}
      >
        <div className="min-w-0 flex-1">
          <h2
            className="text-xs sm:text-sm font-semibold text-white leading-snug truncate"
            title={file.name}
          >
            {file.name}
          </h2>
          <p className="text-[11px] sm:text-xs text-white/65 tabular-nums mt-0.5 truncate">
            <span>
              {safeIndex + 1} / {carouselFiles.length}
            </span>
            <span aria-hidden="true"> · </span>
            <span>{formatFileSize(file.sizeBytes)}</span>
            <span className="hidden sm:inline" aria-hidden="true">
              {' · '}
            </span>
            <span className="hidden sm:inline">{formatShortDate(file.updatedAtMs)}</span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-testid="gallery-rotate-btn"
            onClick={() => {
              setIsRotateGesturing(false);
              updateRotationDeg(rotationDegRef.current + 90);
            }}
            aria-label={t.rotateFileAria}
            title={t.rotateFileAria}
            className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] px-2.5 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
              ((Math.round(rotationDeg) % 360) + 360) % 360 !== 0
                ? 'border-white bg-white text-black hover:bg-white/90'
                : 'border-white/20 bg-black/65 text-white hover:bg-white/15 hover:border-white/40'
            }`}
          >
            <RotateCw className="w-4 h-4" />
          </button>
          {!readOnly && !file.isLocked && (
            <button
              type="button"
              onClick={() => onToggleFavorite(file)}
              aria-label={file.isFavorite ? t.unfavourite : t.addToFavourite}
              className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] px-2.5 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                file.isFavorite
                  ? 'border-white bg-white text-black hover:bg-white/90'
                  : 'border-white/20 bg-black/65 text-white hover:bg-white/15 hover:border-white/40'
              }`}
            >
              <Star className={`w-4 h-4 ${file.isFavorite ? 'fill-black' : ''}`} />
            </button>
          )}
          <a
            href={effectiveDownloadUrl}
            download={file.name}
            aria-label={`${t.download} ${file.name}`}
            className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 rounded-full border border-white bg-white hover:bg-white/90 text-black text-xs font-semibold transition-colors shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{t.download}</span>
          </a>
          {!readOnly && !file.isTrashed && !file.isLocked && (
            <button
              type="button"
              onClick={() => {
                onMoveToTrash(file);
                requestClose();
              }}
              aria-label={`${t.delete} ${file.name}`}
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] px-2.5 rounded-full border border-white/20 bg-black/65 text-white hover:bg-white/15 hover:border-white/40 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={requestClose}
            aria-label={t.close}
            className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] px-2.5 rounded-full border border-white/20 bg-black/65 text-white hover:bg-white/15 hover:border-white/40 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Interactive Media Stage (Pinch/Wheel Zoom, Pan, Swipe, & Double-Tap Empty Space to Close) */}
      <div
        ref={stageRef}
        data-testid="gallery-swipe-stage"
        data-stage-backdrop="true"
        style={{ touchAction: 'none' }}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={finishStagePointer}
        onPointerCancel={finishStagePointer}
        onClick={(e) => {
          if (justDraggedRef.current) {
            justDraggedRef.current = false;
            lastEmptyTapRef.current = null;
            lastMediaTapRef.current = null;
            if (singleTapTimerRef.current !== null) {
              window.clearTimeout(singleTapTimerRef.current);
              singleTapTimerRef.current = null;
            }
            return;
          }
          if (isVideoControlBarTarget(e.target, e.clientY)) {
            lastEmptyTapRef.current = null;
            lastMediaTapRef.current = null;
            return;
          }
          const target = e.target;
          if (
            target instanceof Element &&
            target.closest('button, a, audio, input, select, textarea, [data-no-swipe="true"]')
          ) {
            return;
          }
          const now = Date.now();

          if (target instanceof HTMLElement && target.dataset.stageBackdrop === 'true') {
            lastMediaTapRef.current = null;
            if (singleTapTimerRef.current !== null) {
              window.clearTimeout(singleTapTimerRef.current);
              singleTapTimerRef.current = null;
            }
            const prev = lastEmptyTapRef.current;
            const isWithinDoubleTapWindow =
              Boolean(prev) &&
              now - prev!.time <= 350 &&
              Math.hypot(e.clientX - prev!.x, e.clientY - prev!.y) <= 44;

            if (e.detail >= 2 || isWithinDoubleTapWindow) {
              lastEmptyTapRef.current = null;
              requestClose();
              return;
            }
            lastEmptyTapRef.current = { time: now, x: e.clientX, y: e.clientY };
            return;
          }

          lastEmptyTapRef.current = null;
          if (
            isZoomableMedia &&
            target instanceof Element &&
            Boolean(target.closest('img, video'))
          ) {
            const prevMedia = lastMediaTapRef.current;
            const isMediaDoubleTap =
              Boolean(prevMedia) &&
              now - prevMedia!.time <= 350 &&
              Math.hypot(e.clientX - prevMedia!.x, e.clientY - prevMedia!.y) <= 44;

            if (e.detail >= 2 || isMediaDoubleTap) {
              if (singleTapTimerRef.current !== null) {
                window.clearTimeout(singleTapTimerRef.current);
                singleTapTimerRef.current = null;
              }
              lastMediaTapRef.current = null;
              if (zoomScaleRef.current > 1.01) {
                resetZoom();
              } else {
                const rect = stageRef.current?.getBoundingClientRect();
                const next = computeFocalZoomState({
                  currentScale: 1,
                  currentPan: { x: 0, y: 0 },
                  nextScale: 2,
                  focalPointFromCenter: rect
                    ? {
                        x: e.clientX - (rect.left + rect.width / 2),
                        y: e.clientY - (rect.top + rect.height / 2),
                      }
                    : { x: 0, y: 0 },
                  viewportWidth: rect?.width || 375,
                  viewportHeight: rect?.height || 500,
                });
                applyZoomState(next.scale, next.pan);
              }
              return;
            }
            lastMediaTapRef.current = { time: now, x: e.clientX, y: e.clientY };
            if (zoomScaleRef.current <= 1.01) {
              if (singleTapTimerRef.current !== null) {
                window.clearTimeout(singleTapTimerRef.current);
              }
              singleTapTimerRef.current = window.setTimeout(() => {
                singleTapTimerRef.current = null;
                setChromeHidden((prev) => !prev);
              }, 220);
            }
            return;
          }

          lastMediaTapRef.current = null;
          if (target instanceof Element && target !== e.currentTarget) {
            setChromeHidden((prev) => !prev);
          }
        }}
        className="absolute inset-0 flex items-center justify-center overflow-hidden p-0"
      >
        {isZoomedIn && (
          <button
            type="button"
            data-no-swipe="true"
            data-testid="gallery-zoom-reset"
            onClick={(e) => {
              e.stopPropagation();
              resetZoom();
            }}
            aria-label={t.resetZoomAria}
            className="absolute bottom-3 right-3 sm:bottom-4 sm:right-5 z-30 h-7 px-2.5 rounded-full bg-black/85 hover:bg-neutral-900 backdrop-blur-md border border-white/25 text-white text-[11px] font-semibold tabular-nums shadow-[0_6px_18px_rgba(0,0,0,0.65)] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{zoomScale.toFixed(1)}x</span>
            <RotateCcw className="w-3 h-3 shrink-0 opacity-85" />
            <span>{t.resetZoom}</span>
          </button>
        )}

        <div
          data-stage-backdrop="true"
          style={{
            transform: `translate3d(0, ${pullVisuals.pullY}px, 0) scale(${
              isDismissingDown ? 0.9 : pullVisuals.scale
            })`,
            opacity: isDismissingDown ? 0 : 1,
            transition: animateVertical
              ? 'transform 185ms cubic-bezier(0.16, 1, 0.3, 1), opacity 185ms ease-out'
              : 'none',
          }}
          className="relative w-full h-full motion-reduce:transition-none"
        >
          <div
            ref={trackRef}
            data-testid="gallery-pager-track"
            data-stage-backdrop="true"
            onTransitionEnd={(e) => {
              if (e.target !== trackRef.current || e.propertyName !== 'transform') return;
              if (slideTransitionRef.current?.phase === 'sliding') {
                finishSlideTransition();
              } else if (!slideTransitionRef.current && animateTrack) {
                if (slideSpringTimerRef.current !== null) {
                  window.clearTimeout(slideSpringTimerRef.current);
                  slideSpringTimerRef.current = null;
                }
                setAnimateTrack(false);
              }
            }}
            style={{
              transform: `translate3d(${trackOffsetPx}px, 0, 0)`,
              transition: animateTrack
                ? 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)'
                : 'none',
            }}
            className={`relative w-full h-full motion-reduce:transition-none ${stageAnimClass}`}
          >
            {pagerSlots.prevFile && (
              <div
                data-testid="gallery-slide-prev"
                data-stage-backdrop="true"
                style={{ right: `calc(100% + ${SLIDE_GAP_PX}px)` }}
                className="absolute top-0 bottom-0 w-full flex items-center justify-center overflow-hidden"
              >
                <PreviewSlideMedia
                  key={pagerSlots.prevFile.id}
                  slotFile={pagerSlots.prevFile}
                  slotRole="prev"
                  isSettled={isSettled}
                  isPausedForSlide={isPausedForSlide}
                  zoomScale={1}
                  panOffset={{ x: 0, y: 0 }}
                  isZoomGesturing={false}
                  downloadUrl={buildStorageUrl(pagerSlots.prevFile, true)}
                  isVideoControlBarTarget={isVideoControlBarTarget}
                />
              </div>
            )}

            {pagerSlots.centerFile && (
              <div
                data-testid="gallery-slide-center"
                data-stage-backdrop="true"
                className="absolute inset-0 w-full h-full flex items-center justify-center overflow-hidden"
              >
                <PreviewSlideMedia
                  key={pagerSlots.centerFile.id}
                  slotFile={pagerSlots.centerFile}
                  slotRole="center"
                  isSettled={isSettled}
                  isPausedForSlide={isPausedForSlide}
                  zoomScale={zoomScale}
                  panOffset={panOffset}
                  isZoomGesturing={isZoomGesturing}
                  rotationDeg={rotationDeg}
                  isRotateGesturing={isRotateGesturing}
                  stageWidth={stageWidth}
                  stageHeight={stageHeight}
                  downloadUrl={effectiveDownloadUrl}
                  isVideoControlBarTarget={isVideoControlBarTarget}
                  onCenterImageZoomableChange={setCenterImgZoomable}
                />
              </div>
            )}

            {pagerSlots.nextFile && (
              <div
                data-testid="gallery-slide-next"
                data-stage-backdrop="true"
                style={{ left: `calc(100% + ${SLIDE_GAP_PX}px)` }}
                className="absolute top-0 bottom-0 w-full flex items-center justify-center overflow-hidden"
              >
                <PreviewSlideMedia
                  key={pagerSlots.nextFile.id}
                  slotFile={pagerSlots.nextFile}
                  slotRole="next"
                  isSettled={isSettled}
                  isPausedForSlide={isPausedForSlide}
                  zoomScale={1}
                  panOffset={{ x: 0, y: 0 }}
                  isZoomGesturing={false}
                  downloadUrl={buildStorageUrl(pagerSlots.nextFile, true)}
                  isVideoControlBarTarget={isVideoControlBarTarget}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Floating Dark Glass Filmstrip Dock */}
      {carouselFiles.length > 0 && (
        <nav
          aria-label={t.mediaFilmstripLabel}
          aria-hidden={shouldHideChrome}
          data-testid="gallery-filmstrip"
          className={`absolute inset-x-0 bottom-0 z-20 px-3 sm:px-6 pt-1 pb-3 sm:pb-5 flex justify-center pointer-events-none transition-all duration-200 ease-out motion-reduce:transition-none ${
            shouldHideChrome ? 'opacity-0 translate-y-2' : 'opacity-100 translate-y-0'
          }`}
        >
          <div
            className={`w-fit max-w-[92vw] sm:max-w-3xl rounded-[26px] bg-black/90 backdrop-blur-md border border-white/15 shadow-[0_16px_40px_rgba(0,0,0,0.85)] px-2 py-1 flex items-center justify-center ${
              shouldHideChrome ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            <div
              style={{
                maskImage:
                  'linear-gradient(to right, transparent 0px, black 10px, black calc(100% - 10px), transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(to right, transparent 0px, black 10px, black calc(100% - 10px), transparent 100%)',
              }}
              className="w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <div className="w-fit mx-auto flex items-center gap-2 py-2 px-3">
                {carouselFiles.map((item) => (
                  <PreviewThumbnailTile
                    key={item.id}
                    item={item}
                    active={item.id === file.id}
                    videoLabel={t.videoLabel}
                    onSelect={(selectedItem) => triggerSlideToFile(selectedItem)}
                    buttonRef={(el) => {
                      thumbRefs.current[item.id] = el;
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </nav>
      )}
    </div>
  );
}

interface NamePromptModalProps {
  open: boolean;
  title: string;
  label: string;
  initialValue: string;
  submitLabel: string;
  maxLength?: number;
  onClose: () => void;
  onSubmit: (value: string) => Promise<void>;
}

export function NamePromptModal({
  open,
  title,
  label,
  initialValue,
  submitLabel,
  maxLength = 120,
  onClose,
  onSubmit,
}: NamePromptModalProps) {
  const { t } = useLanguage();
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setValue(initialValue);
      setErrorMsg(null);
    }
  }, [open, initialValue]);

  React.useEffect(() => {
    if (!open || busy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await onSubmit(trimmed);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save changes');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="name-prompt-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-3xl bg-white border border-[#E5DCFA] shadow-2xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 id="name-prompt-title" className="text-base font-bold text-[#1E1B4B]">
            {title}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 rounded-full hover:bg-[#F5F1FF] text-slate-500 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <label
            htmlFor="name-prompt-input"
            className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
          >
            {label}
          </label>
          <input
            id="name-prompt-input"
            type="text"
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={maxLength}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFD5FA] bg-[#FAF8FF] text-sm text-[#1E1B4B] focus:outline-none focus:ring-2 focus:ring-[#5423B8]/30"
          />
        </div>

        {errorMsg && (
          <p
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 leading-relaxed"
            role="alert"
          >
            {errorMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 rounded-full border border-[#DFD5FA] text-xs font-semibold text-slate-700 hover:bg-[#F7F4FF] cursor-pointer disabled:opacity-50"
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={busy || !value.trim()}
            className="px-5 py-2 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {busy ? t.saving : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  onOpenSetupGuide?: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  onClose,
  onConfirm,
  onOpenSetupGuide,
}: ConfirmModalProps) {
  const { lang, t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);

  React.useEffect(() => {
    if (open) {
      setErrorMsg(null);
      setSqlCopied(false);
    }
  }, [open, title]);

  React.useEffect(() => {
    if (!open || busy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-sm rounded-3xl bg-white border border-[#E5DCFA] shadow-2xl p-6 space-y-4">
        <h2 id="confirm-modal-title" className="text-base font-bold text-[#1E1B4B] [overflow-wrap:anywhere]">
          {title}
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed [overflow-wrap:anywhere]">{message}</p>
        {errorMsg && (
          <div
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 leading-relaxed space-y-2"
            role="alert"
          >
            <p className="[overflow-wrap:anywhere]">{errorMsg}</p>
            {isSchemaOrRlsErrorMessage(errorMsg) && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="confirm-copy-migration-sql"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(USER_DELETED_MIGRATION_SQL);
                      setSqlCopied(true);
                      window.setTimeout(() => setSqlCopied(false), 1800);
                    } catch {
                      // Clipboard blocked in restricted iframe
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-100/60 text-red-800 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  {sqlCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{sqlCopied ? t.copied : t.copyMigrationSqlBtn}</span>
                </button>
                {onOpenSetupGuide && (
                  <button
                    type="button"
                    data-testid="confirm-open-setup-guide-button"
                    onClick={() => {
                      onClose();
                      onOpenSetupGuide();
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>{t.setupGuideButton}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 rounded-full border border-[#DFD5FA] text-xs font-semibold text-slate-700 hover:bg-[#F7F4FF] cursor-pointer disabled:opacity-50"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErrorMsg(null);
              try {
                await onConfirm();
                onClose();
              } catch (err) {
                setErrorMsg(err instanceof Error ? err.message : 'Action failed');
              } finally {
                setBusy(false);
              }
            }}
            className="px-5 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {busy ? (lang === 'bn' ? 'মুছে ফেলা হচ্ছে...' : 'Deleting...') : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface TransferFolderModalProps {
  open: boolean;
  files: CloudFile[];
  folders: CloudFolder[];
  unlockFromLocker?: boolean;
  onClose: () => void;
  onTransfer: (files: CloudFile[], targetFolderId: string) => Promise<void>;
  onCreateFolderInline: (name: string) => Promise<string>;
}

export function TransferFolderModal({
  open,
  files,
  folders,
  unlockFromLocker = false,
  onClose,
  onTransfer,
  onCreateFolderInline,
}: TransferFolderModalProps) {
  const { lang, t } = useLanguage();
  const activeFolders = folders.filter((f) => !f.isTrashed && !f.isLocked);
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const singleFile = files.length === 1 ? files[0] : null;
  const allAlreadyInFolder = (folderId: string) =>
    files.length > 0 && files.every((f) => f.folderId === folderId);
  const filesKey = files.map((f) => f.id).join(',');

  React.useEffect(() => {
    if (!open || files.length === 0) return;
    const available = folders.filter(
      (f) => !f.isTrashed && !f.isLocked && (unlockFromLocker || !allAlreadyInFolder(f.id))
    );
    setSelectedFolderId(available[0]?.id || '');
    setShowNewFolder(available.length === 0);
    setNewFolderName('');
    setErrorMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, filesKey, unlockFromLocker]);

  React.useEffect(() => {
    if (!open || busy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open || files.length === 0) return null;

  const currentFolder = singleFile
    ? folders.find((f) => f.id === singleFile.folderId && !f.isTrashed)
    : null;

  const handleCreateAndSelect = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const createdId = await onCreateFolderInline(trimmed);
      setSelectedFolderId(createdId);
      setNewFolderName('');
      setShowNewFolder(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.couldNotCreateFolder);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      let targetId = selectedFolderId;
      if (showNewFolder && newFolderName.trim()) {
        targetId = await onCreateFolderInline(newFolderName.trim());
      }
      if (!targetId || (!unlockFromLocker && allAlreadyInFolder(targetId))) {
        setErrorMsg(
          unlockFromLocker ? t.errChooseUnlockedFolder : t.errChooseDiffFolder
        );
        setBusy(false);
        return;
      }
      await onTransfer(files, targetId);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.errCouldNotTransfer);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transfer-folder-title"
    >
      <form
        onSubmit={handleConfirmTransfer}
        className="w-full max-w-md rounded-3xl bg-white border border-[#E5DCFA] shadow-[0_24px_64px_rgba(84,35,184,0.22)] overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="px-5 py-4 bg-gradient-to-r from-[#5423B8] to-[#6D38E8] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <FolderInput className="w-5 h-5" />
            <h2 id="transfer-folder-title" className="text-base font-bold">
              {unlockFromLocker ? t.moveOutOfLockerTitle : t.transferToFolderTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={t.close}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="rounded-2xl border border-[#EDE7FD] bg-[#FAF8FF] px-3.5 py-2.5">
            <p className="text-xs font-bold text-[#1E1B4B] leading-snug line-clamp-2 [overflow-wrap:anywhere]">
              {singleFile
                ? singleFile.name
                : formatSelectedFilesSummary(lang, files.length)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {unlockFromLocker
                ? t.transferLockerSubtitle
                : singleFile
                ? `${t.currentFolderPrefix} ${currentFolder ? currentFolder.name : t.unassigned}`
                : t.bulkTransferSubtitle}
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#1E1B4B]">
                {t.chooseDestFolder}
              </span>
              <button
                type="button"
                onClick={() => setShowNewFolder((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#5423B8] hover:underline cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>{showNewFolder ? t.hideNewFolder : t.newFolder}</span>
              </button>
            </div>

            {showNewFolder && (
              <div className="flex items-center gap-2 mb-3">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder={t.newFolderPlaceholder}
                  maxLength={100}
                  className="flex-1 px-3.5 py-2 rounded-xl border border-[#DFD5FA] bg-[#FAF8FF] text-sm text-[#1E1B4B] focus:outline-none focus:ring-2 focus:ring-[#5423B8]/30"
                />
                <button
                  type="button"
                  disabled={busy || !newFolderName.trim()}
                  onClick={handleCreateAndSelect}
                  className="px-3.5 py-2 rounded-xl bg-[#5423B8] text-white text-xs font-semibold hover:bg-[#43189C] disabled:opacity-50 cursor-pointer"
                >
                  {t.create}
                </button>
              </div>
            )}

            <div
              className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5"
              role="radiogroup"
              aria-label={t.destinationFolderLabel}
            >
              {activeFolders.length === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">
                  {t.noUnlockedFolders}
                </p>
              ) : (
                activeFolders.map((folder) => {
                  const isCurrent = !unlockFromLocker && allAlreadyInFolder(folder.id);
                  const isSelected = selectedFolderId === folder.id;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      disabled={isCurrent || busy}
                      onClick={() => {
                        setSelectedFolderId(folder.id);
                        setShowNewFolder(false);
                        setErrorMsg(null);
                      }}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                        isCurrent
                          ? 'border-[#EFEAFF] bg-slate-50 text-slate-400 cursor-not-allowed'
                          : isSelected
                          ? 'border-[#5423B8] bg-[#F2ECFF] text-[#1E1B4B] cursor-pointer'
                          : 'border-[#EDE7FD] bg-white hover:bg-[#FAF8FF] text-[#1E1B4B] cursor-pointer'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Folder
                          className={`w-4 h-4 shrink-0 ${
                            isCurrent
                              ? 'text-slate-300'
                              : isSelected
                              ? 'text-[#5423B8] fill-[#5423B8]/15'
                              : 'text-[#5423B8]'
                          }`}
                        />
                        <span className="text-xs font-semibold truncate">{folder.name}</span>
                      </span>
                      {isCurrent ? (
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
                          {t.currentBadge}
                        </span>
                      ) : isSelected ? (
                        <CheckCircle2 className="w-4 h-4 text-[#5423B8] shrink-0" />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {errorMsg && (
            <p
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 leading-relaxed"
              role="alert"
            >
              {errorMsg}
            </p>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#EFEAFF] bg-[#FAF8FF] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-white text-xs font-semibold text-slate-700 hover:bg-[#F7F4FF] cursor-pointer"
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={
              busy ||
              ((!selectedFolderId || (!unlockFromLocker && allAlreadyInFolder(selectedFolderId))) &&
                !(showNewFolder && newFolderName.trim()))
            }
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {busy ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{unlockFromLocker ? t.movingBtn : t.transferringBtn}</span>
              </>
            ) : (
              <span>{unlockFromLocker ? t.moveOutBtn : t.transferBtn}</span>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

const LOCKER_NUM_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];
const LOCKER_SIDE_SYMBOLS = ['+', '-', '*', '/', '=', ':'];
const LOCKER_ALPHA_ROW_1 = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
const LOCKER_ALPHA_ROW_2 = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'];
const LOCKER_ALPHA_ROW_3 = ['z', 'x', 'c', 'v', 'b', 'n', 'm'];

interface LockerPinModalProps {
  open: boolean;
  mode: 'setup' | 'unlock';
  contextMessage?: string;
  onCheckDeveloperPin?: (pin: string) => boolean | Promise<boolean>;
  onClose: () => void;
  onSubmitPin: (pin: string) => Promise<boolean | void>;
}

export function LockerPinModal({
  open,
  mode,
  contextMessage,
  onCheckDeveloperPin,
  onClose,
  onSubmitPin,
}: LockerPinModalProps) {
  const { lang, t } = useLanguage();
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [activeField, setActiveField] = useState<'pin' | 'confirm'>('pin');
  const [keypadMode, setKeypadMode] = useState<'num' | 'abc'>('num');
  const [shiftActive, setShiftActive] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntilMs, setLockedUntilMs] = useState(0);
  const [cooldownRemainingSec, setCooldownRemainingSec] = useState(0);

  React.useEffect(() => {
    if (!open) {
      setPin('');
      setConfirmPin('');
      setActiveField('pin');
      setKeypadMode('num');
      setShiftActive(false);
      setShowPin(false);
      setErrorMsg(null);
      return;
    }
    setPin('');
    setConfirmPin('');
    setActiveField('pin');
    setKeypadMode('num');
    setShiftActive(false);
    setErrorMsg(null);
  }, [open, mode]);

  React.useEffect(() => {
    if (!lockedUntilMs) {
      setCooldownRemainingSec(0);
      return;
    }
    const update = () => {
      const remaining = Math.ceil((lockedUntilMs - Date.now()) / 1000);
      if (remaining <= 0) {
        setLockedUntilMs(0);
        setCooldownRemainingSec(0);
        setFailedAttempts(0);
      } else {
        setCooldownRemainingSec(remaining);
      }
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [lockedUntilMs]);

  const isCoolingDown = cooldownRemainingSec > 0;
  const maxLen = SCHEMA_LIMITS.LOCKER_PIN_LENGTH;

  const submitCurrentPin = React.useCallback(async () => {
    if (busy || isCoolingDown) return;

    const validationError = validateLockerPin(pin);
    if (validationError) {
      setErrorMsg(localizeLockerPinError(lang, validationError));
      return;
    }

    if (onCheckDeveloperPin) {
      setBusy(true);
      setErrorMsg(null);
      try {
        const isDevUnlock = await onCheckDeveloperPin(pin);
        if (isDevUnlock) {
          setFailedAttempts(0);
          setLockedUntilMs(0);
          setPin('');
          setConfirmPin('');
          setActiveField('pin');
          return;
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t.unableToVerifyPin);
        return;
      } finally {
        setBusy(false);
      }
    }

    if (mode === 'setup' && pin !== confirmPin) {
      setErrorMsg(t.pinMismatchError);
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    try {
      const ok = await onSubmitPin(pin);
      if (ok === false) {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          setLockedUntilMs(Date.now() + 30_000);
          setErrorMsg(t.tooManyAttemptsError);
        } else {
          setErrorMsg(t.incorrectPinError);
        }
        return;
      }
      setFailedAttempts(0);
      setLockedUntilMs(0);
      setPin('');
      setConfirmPin('');
      setActiveField('pin');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.unableToVerifyPin);
    } finally {
      setBusy(false);
    }
  }, [busy, confirmPin, failedAttempts, isCoolingDown, lang, mode, onCheckDeveloperPin, onSubmitPin, pin, t.incorrectPinError, t.pinMismatchError, t.tooManyAttemptsError, t.unableToVerifyPin]);

  const handleAppendChar = React.useCallback(
    (rawChar: string) => {
      if (busy || isCoolingDown) return;
      if (!rawChar || /\s/.test(rawChar)) return;
      setErrorMsg(null);

      if (mode === 'setup' && activeField === 'confirm') {
        setConfirmPin((prev) => (Array.from(prev).length < maxLen ? `${prev}${rawChar}` : prev));
        return;
      }

      setPin((prev) => {
        if (Array.from(prev).length >= maxLen) return prev;
        const next = `${prev}${rawChar}`;
        if (mode === 'setup' && Array.from(next).length === maxLen) {
          setActiveField('confirm');
        }
        return next;
      });
    },
    [activeField, busy, isCoolingDown, maxLen, mode]
  );

  const handleBackspace = React.useCallback(() => {
    if (busy || isCoolingDown) return;
    setErrorMsg(null);

    if (mode === 'setup' && activeField === 'confirm') {
      setConfirmPin((prev) => {
        const chars = Array.from(prev);
        if (chars.length === 0) {
          setActiveField('pin');
          return prev;
        }
        return chars.slice(0, -1).join('');
      });
      return;
    }

    setPin((prev) => Array.from(prev).slice(0, -1).join(''));
  }, [activeField, busy, isCoolingDown, mode]);

  const handleClearActive = React.useCallback(() => {
    if (busy || isCoolingDown) return;
    setErrorMsg(null);
    if (mode === 'setup' && activeField === 'confirm') {
      setConfirmPin('');
    } else {
      setPin('');
    }
  }, [activeField, busy, isCoolingDown, mode]);

  React.useEffect(() => {
    if (!open || busy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
          void submitCurrentPin();
        }
        return;
      }
      if (e.key.length === 1 && /^[a-zA-Z0-9!+\-*/=.:_%#@]$/.test(e.key)) {
        e.preventDefault();
        handleAppendChar(e.key);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose, handleBackspace, handleAppendChar, submitCurrentPin]);

  if (!open) return null;

  const charCount = Array.from(pin).length;
  const confirmCount = Array.from(confirmPin).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitCurrentPin();
  };

  const renderPinBoxes = (
    value: string,
    fieldKey: 'pin' | 'confirm',
    inputId: string,
    labelText: string,
    count: number
  ) => {
    const chars = Array.from(value);
    const isFocusedField = mode === 'unlock' || activeField === fieldKey;

    return (
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor={inputId} className="text-xs font-semibold text-[#1E1B4B]">
            {labelText}
          </label>
          <span className="text-[11px] font-semibold text-[#5423B8] tabular-nums">
            {count}/{maxLen}
          </span>
        </div>

        <div
          onClick={() => setActiveField(fieldKey)}
          role="group"
          aria-label={labelText}
          className={`relative flex items-center gap-1.5 sm:gap-2 p-2 rounded-2xl border transition-colors cursor-pointer ${
            isFocusedField
              ? 'border-[#5423B8] bg-[#FAF8FF] ring-2 ring-[#5423B8]/20'
              : 'border-[#DFD5FA] bg-white hover:bg-[#FAF8FF]'
          }`}
        >
          <KeyRound className="w-4 h-4 text-[#5423B8] shrink-0 ml-1" aria-hidden="true" />
          <div className="flex-1 grid grid-cols-6 gap-1.5">
            {Array.from({ length: maxLen }).map((_, idx) => {
              const ch = chars[idx];
              const isNextCursor = isFocusedField && idx === chars.length;
              return (
                <div
                  key={idx}
                  className={`h-9 rounded-lg border flex items-center justify-center text-sm font-bold select-none transition-all ${
                    ch
                      ? 'border-[#5423B8]/60 bg-white text-[#1E1B4B] shadow-xs'
                      : isNextCursor
                      ? 'border-[#5423B8] bg-[#F3EEFF]'
                      : 'border-[#E5DCFA] bg-white/70 text-slate-300'
                  }`}
                >
                  {ch ? (showPin ? ch : '•') : isNextCursor ? '_' : ''}
                </div>
              );
            })}
          </div>
          {/* Read-only input with inputMode=none prevents any mobile/3rd-party OS keyboard popup */}
          <input
            id={inputId}
            type={showPin ? 'text' : 'password'}
            readOnly
            inputMode="none"
            autoComplete="off"
            aria-label={labelText}
            value={value}
            tabIndex={-1}
            className="sr-only"
          />
          {fieldKey === 'pin' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowPin((v) => !v);
              }}
              aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
              className="p-1.5 rounded-lg text-slate-500 hover:text-[#5423B8] hover:bg-[#EDE7FD] cursor-pointer shrink-0"
            >
              {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/50 backdrop-blur-[2px] p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="locker-pin-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-3xl bg-white border border-[#E5DCFA] shadow-[0_24px_64px_rgba(84,35,184,0.24)] overflow-hidden flex flex-col max-h-[94vh]"
      >
        <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#5423B8] to-[#6D38E8] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            {mode === 'setup' ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
            <h2 id="locker-pin-modal-title" className="text-base font-bold">
              {mode === 'setup' ? t.createLockerPinTitle : t.unlockPrivateLockerTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={t.close}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
          <p className="text-xs text-slate-600 leading-relaxed">
            {contextMessage ||
              (mode === 'setup' ? t.setupPinDesc : t.unlockPinDesc)}
          </p>

          {renderPinBoxes(pin, 'pin', 'locker-pin-input', t.sixCharPinLabel, charCount)}

          {mode === 'setup' &&
            renderPinBoxes(
              confirmPin,
              'confirm',
              'locker-pin-confirm',
              t.confirmPinLabel,
              confirmCount
            )}

          {errorMsg && (
            <p
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 leading-relaxed"
              role="alert"
            >
              {isCoolingDown
                ? lang === 'bn'
                  ? `অনেকবার ভুল চেষ্টা হয়েছে। ${cooldownRemainingSec} সেকেন্ড পর আবার চেষ্টা করুন।`
                  : `Too many incorrect attempts. Try again in ${cooldownRemainingSec}s.`
                : errorMsg}
            </p>
          )}

          {/* Compact Built-in Website Keypad matching screenshot layout */}
          <div
            data-testid="locker-virtual-keyboard"
            className="rounded-2xl border border-[#DFD5FA] bg-[#ECE6FB] p-2 space-y-1.5 select-none"
          >
            <div className="flex items-center justify-between px-1 pb-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#5423B8] flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                <span>{t.keypadBrand}</span>
              </span>
              <button
                type="button"
                disabled={busy || isCoolingDown}
                onClick={handleClearActive}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 hover:text-[#5423B8] cursor-pointer disabled:opacity-40"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.clearBtn}</span>
              </button>
            </div>

            {keypadMode === 'num' ? (
              <div className="grid grid-cols-5 gap-1.5">
                {/* Col 1, Rows 1-3: compact side symbol strip matching reference layout */}
                <div className="row-span-3 rounded-xl bg-[#5423B8] text-white flex flex-col items-stretch justify-between py-1 px-0.5 shadow-xs">
                  {LOCKER_SIDE_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      data-key={sym}
                      disabled={busy || isCoolingDown}
                      onClick={() => handleAppendChar(sym)}
                      className="flex-1 w-full rounded-lg text-xs font-bold text-white/95 hover:bg-white/20 active:bg-white/30 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {sym}
                    </button>
                  ))}
                </div>

                {/* Row 1: 1, 2, 3, % */}
                {LOCKER_NUM_ROWS[0].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    data-key={digit}
                    disabled={busy || isCoolingDown}
                    onClick={() => handleAppendChar(digit)}
                    className="h-11 sm:h-12 rounded-xl bg-[#1E1B4B] hover:bg-[#2D286B] text-white text-lg font-bold shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  data-key="%"
                  disabled={busy || isCoolingDown}
                  onClick={() => handleAppendChar('%')}
                  className="h-11 sm:h-12 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white text-base font-bold shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                >
                  %
                </button>

                {/* Row 2: 4, 5, 6, 123/ABC quick badge or Clear */}
                {LOCKER_NUM_ROWS[1].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    data-key={digit}
                    disabled={busy || isCoolingDown}
                    onClick={() => handleAppendChar(digit)}
                    className="h-11 sm:h-12 rounded-xl bg-[#1E1B4B] hover:bg-[#2D286B] text-white text-lg font-bold shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  data-key="abc-shortcut"
                  disabled={busy || isCoolingDown}
                  onClick={() => setKeypadMode('abc')}
                  aria-label="Switch to ABC letters"
                  className="h-11 sm:h-12 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-extrabold tracking-wide shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                >
                  A-Z
                </button>

                {/* Row 3: 7, 8, 9, Backspace */}
                {LOCKER_NUM_ROWS[2].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    data-key={digit}
                    disabled={busy || isCoolingDown}
                    onClick={() => handleAppendChar(digit)}
                    className="h-11 sm:h-12 rounded-xl bg-[#1E1B4B] hover:bg-[#2D286B] text-white text-lg font-bold shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  data-key="backspace"
                  aria-label="Backspace"
                  disabled={busy || isCoolingDown}
                  onClick={handleBackspace}
                  className="h-11 sm:h-12 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white flex items-center justify-center shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                >
                  <Delete className="w-5 h-5" />
                </button>

                {/* Row 4: ABC | . | 0 | _ | Confirm */}
                <button
                  type="button"
                  data-key="mode-abc"
                  disabled={busy || isCoolingDown}
                  onClick={() => setKeypadMode('abc')}
                  className="h-11 sm:h-12 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-extrabold tracking-wider shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                >
                  ABC
                </button>
                <button
                  type="button"
                  data-key="."
                  disabled={busy || isCoolingDown}
                  onClick={() => handleAppendChar('.')}
                  className="h-11 sm:h-12 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white text-xl font-bold shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                >
                  .
                </button>
                <button
                  type="button"
                  data-key="0"
                  disabled={busy || isCoolingDown}
                  onClick={() => handleAppendChar('0')}
                  className="h-11 sm:h-12 rounded-xl bg-[#1E1B4B] hover:bg-[#2D286B] text-white text-lg font-bold shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                >
                  0
                </button>
                <button
                  type="button"
                  data-key="_"
                  disabled={busy || isCoolingDown}
                  onClick={() => handleAppendChar('_')}
                  className="h-11 sm:h-12 rounded-xl bg-[#1E1B4B] hover:bg-[#2D286B] text-white text-base font-bold shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                >
                  _
                </button>
                <button
                  type="button"
                  data-key="enter"
                  aria-label="Submit PIN"
                  disabled={busy || isCoolingDown}
                  onClick={() => void submitCurrentPin()}
                  className="h-11 sm:h-12 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white flex items-center justify-center shadow-xs active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                >
                  <Check className="w-5 h-5 stroke-[2.5]" />
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {/* ABC Row 1: Q - P */}
                <div className="grid grid-cols-10 gap-1">
                  {LOCKER_ALPHA_ROW_1.map((ch) => {
                    const display = shiftActive ? ch.toUpperCase() : ch;
                    return (
                      <button
                        key={ch}
                        type="button"
                        data-key={display}
                        disabled={busy || isCoolingDown}
                        onClick={() => handleAppendChar(display)}
                        className="h-10 rounded-xl bg-[#1E1B4B] hover:bg-[#2D286B] text-white text-xs sm:text-sm font-semibold active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                      >
                        {display}
                      </button>
                    );
                  })}
                </div>

                {/* ABC Row 2: A - L */}
                <div className="grid grid-cols-9 gap-1 px-2">
                  {LOCKER_ALPHA_ROW_2.map((ch) => {
                    const display = shiftActive ? ch.toUpperCase() : ch;
                    return (
                      <button
                        key={ch}
                        type="button"
                        data-key={display}
                        disabled={busy || isCoolingDown}
                        onClick={() => handleAppendChar(display)}
                        className="h-10 rounded-xl bg-[#1E1B4B] hover:bg-[#2D286B] text-white text-xs sm:text-sm font-semibold active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                      >
                        {display}
                      </button>
                    );
                  })}
                </div>

                {/* ABC Row 3: Shift + Z - M + Backspace */}
                <div className="grid grid-cols-10 gap-1">
                  <button
                    type="button"
                    data-key="shift"
                    aria-label="Toggle uppercase letters"
                    aria-pressed={shiftActive}
                    disabled={busy || isCoolingDown}
                    onClick={() => setShiftActive((v) => !v)}
                    className={`col-span-1 h-10 rounded-xl flex items-center justify-center active:scale-95 transition-all cursor-pointer disabled:opacity-40 ${
                      shiftActive
                        ? 'bg-[#3B0CA3] text-white ring-2 ring-[#5423B8]/40'
                        : 'bg-[#5423B8] hover:bg-[#43189C] text-white'
                    }`}
                  >
                    <ArrowBigUp className={`w-4 h-4 ${shiftActive ? 'fill-white' : ''}`} />
                  </button>

                  {LOCKER_ALPHA_ROW_3.map((ch) => {
                    const display = shiftActive ? ch.toUpperCase() : ch;
                    return (
                      <button
                        key={ch}
                        type="button"
                        data-key={display}
                        disabled={busy || isCoolingDown}
                        onClick={() => handleAppendChar(display)}
                        className="h-10 rounded-xl bg-[#1E1B4B] hover:bg-[#2D286B] text-white text-xs sm:text-sm font-semibold active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                      >
                        {display}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    data-key="backspace"
                    aria-label="Backspace"
                    disabled={busy || isCoolingDown}
                    onClick={handleBackspace}
                    className="col-span-2 h-10 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                  >
                    <Delete className="w-4 h-4" />
                  </button>
                </div>

                {/* ABC Bottom Row: 123 back + ! + @ + _ + Submit */}
                <div className="grid grid-cols-6 gap-1.5">
                  <button
                    type="button"
                    data-key="mode-123"
                    disabled={busy || isCoolingDown}
                    onClick={() => setKeypadMode('num')}
                    className="col-span-1 h-10 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-extrabold tracking-wider active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                  >
                    123
                  </button>
                  <button
                    type="button"
                    data-key="!"
                    disabled={busy || isCoolingDown}
                    onClick={() => handleAppendChar('!')}
                    className="col-span-1 h-10 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white text-sm font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                  >
                    !
                  </button>
                  <button
                    type="button"
                    data-key="@"
                    disabled={busy || isCoolingDown}
                    onClick={() => handleAppendChar('@')}
                    className="col-span-1 h-10 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white text-sm font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                  >
                    @
                  </button>
                  <button
                    type="button"
                    data-key="_"
                    disabled={busy || isCoolingDown}
                    onClick={() => handleAppendChar('_')}
                    className="col-span-2 h-10 rounded-xl bg-[#1E1B4B] hover:bg-[#2D286B] text-white text-sm font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                  >
                    _
                  </button>
                  <button
                    type="button"
                    data-key="enter"
                    aria-label="Submit PIN"
                    disabled={busy || isCoolingDown}
                    onClick={() => void submitCurrentPin()}
                    className="col-span-1 h-10 rounded-xl bg-[#5423B8] hover:bg-[#43189C] text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                  >
                    <Check className="w-5 h-5 stroke-[2.5]" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-[#EFEAFF] bg-[#FAF8FF] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-white text-xs font-semibold text-slate-700 hover:bg-[#F7F4FF] cursor-pointer disabled:opacity-50"
          >
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={busy || isCoolingDown}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {busy ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{mode === 'setup' ? t.saving : t.checkingBtn}</span>
              </>
            ) : (
              <span>{mode === 'setup' ? t.setPinAndOpenBtn : t.unlockVaultBtn}</span>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

interface HelplineModalProps {
  open: boolean;
  onClose: () => void;
  username?: string;
  userEmail?: string;
  userPhone?: string;
  onSendEmail?: (payload: {
    subject: string;
    message: string;
  }) => Promise<{ messageId: string; sentFrom: string }>;
}

export function HelplineModal({
  open,
  onClose,
  username,
  userEmail,
  userPhone,
  onSendEmail,
}: HelplineModalProps) {
  const { lang, t } = useLanguage();
  const [subject, setSubject] = useState('Flash Cloud Helpline Support');
  const [message, setMessage] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sentInfo, setSentInfo] = useState<{ messageId: string; sentFrom: string } | null>(null);

  React.useEffect(() => {
    if (!open) {
      setCopiedEmail(false);
      setConfirming(false);
      setSending(false);
      setSendError(null);
      setSentInfo(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) {
        if (confirming) {
          setConfirming(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, sending, confirming, onClose]);

  if (!open) return null;

  const canSendDirectly = Boolean(userEmail && userEmail.trim());
  const trimmedSubject = subject.trim() || 'Flash Cloud Helpline Support';
  const trimmedMessage = message.trim();

  const accountFooter =
    username || userEmail
      ? `\n\n---\nAccount: ${username || 'User'}${userEmail ? ` (${userEmail})` : ''}`
      : '';
  const finalBody = `${trimmedMessage || 'Hello Flash Cloud Support, I need help with:'}${accountFooter}`;
  const mailtoHref = `mailto:${HELPLINE_EMAIL}?subject=${encodeURIComponent(
    trimmedSubject
  )}&body=${encodeURIComponent(finalBody)}`;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(HELPLINE_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // Clipboard API may be blocked in restricted contexts; address remains selectable
    }
  };

  const handleRequestConfirm = () => {
    if (!trimmedMessage) {
      setSendError(t.writeMessageError);
      return;
    }
    setSendError(null);
    setConfirming(true);
  };

  const handleConfirmSend = async () => {
    if (!canSendDirectly || sending) return;
    setSending(true);
    setSendError(null);
    try {
      const result = onSendEmail
        ? await onSendEmail({ subject: trimmedSubject, message: trimmedMessage })
        : await sendHelplineEmailViaGmail({
            to: HELPLINE_EMAIL,
            fromEmail: userEmail!,
            fromName: username,
            phone: userPhone,
            subject: trimmedSubject,
            message: trimmedMessage,
          });
      setSentInfo(result);
      setConfirming(false);
      setMessage('');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : t.sendEmailError);
      setConfirming(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !sending) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B4B]/45 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="helpline-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl bg-white border border-[#E5DCFA] shadow-[0_24px_64px_rgba(84,35,184,0.22)] overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-4 bg-gradient-to-r from-[#5423B8] to-[#6D38E8] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <LifeBuoy className="w-5 h-5" />
            <h2 id="helpline-modal-title" className="text-base font-bold">
              {t.helplineTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            aria-label={t.close}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {sentInfo ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center space-y-2.5">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <h3 className="text-sm font-bold text-emerald-950">{t.emailSentTitle}</h3>
              <p className="text-xs text-emerald-800 leading-relaxed">
                {lang === 'bn' ? (
                  <>
                    আপনার বার্তা সরাসরি <span className="font-semibold">{sentInfo.sentFrom}</span> থেকে{' '}
                    <span className="font-semibold">{HELPLINE_EMAIL}</span>-এ পাঠানো হয়েছে।
                  </>
                ) : (
                  <>
                    Your helpline message was sent directly from{' '}
                    <span className="font-semibold">{sentInfo.sentFrom}</span> to{' '}
                    <span className="font-semibold">{HELPLINE_EMAIL}</span>.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => setSentInfo(null)}
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
              >
                {t.sendAnotherMessage}
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-[#DFD5FA] bg-[#FAF8FF] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#EDE7FD] text-[#5423B8] flex items-center justify-center shrink-0">
                      <Mail className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {t.helplineEmailToLabel}
                      </p>
                      <p className="text-sm font-bold text-[#5423B8] break-all select-all">
                        {HELPLINE_EMAIL}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyEmail()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F2ECFF] text-[#5423B8] text-xs font-semibold shrink-0 cursor-pointer transition-colors"
                  >
                    {copiedEmail ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">{t.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{t.copy}</span>
                      </>
                    )}
                  </button>
                </div>

                {canSendDirectly ? (
                  <div className="pt-2 border-t border-[#E9E0FC] flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 font-medium shrink-0">{t.fromGmailLabel}</span>
                    <span className="font-semibold text-[#1E1B4B] truncate" title={userEmail}>
                      {userEmail}
                    </span>
                  </div>
                ) : (
                  <p className="pt-2 border-t border-[#E9E0FC] text-[11px] text-slate-600 leading-relaxed">
                    {t.signInToSendDirect}
                  </p>
                )}
              </div>

              {confirming && canSendDirectly ? (
                <div
                  data-testid="helpline-confirm-box"
                  className="rounded-2xl border border-[#DFD5FA] bg-[#F7F4FF] p-4 space-y-3"
                >
                  <p className="text-xs font-bold text-[#1E1B4B]">
                    {t.confirmSendTitle}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {lang === 'bn' ? (
                      <>
                        <span className="font-semibold text-[#1E1B4B]">{userEmail}</span> থেকে{' '}
                        <span className="font-semibold text-[#5423B8]">{HELPLINE_EMAIL}</span>-এ পাঠাবেন?
                      </>
                    ) : (
                      <>
                        Send from <span className="font-semibold text-[#1E1B4B]">{userEmail}</span> to{' '}
                        <span className="font-semibold text-[#5423B8]">{HELPLINE_EMAIL}</span>?
                      </>
                    )}
                  </p>
                  <div className="rounded-xl bg-white border border-[#E5DCFA] p-3 space-y-1 text-xs">
                    <p className="font-semibold text-[#1E1B4B] truncate">
                      {t.subjectLabel}: {trimmedSubject}
                    </p>
                    <p className="text-slate-600 whitespace-pre-wrap break-words max-h-28 overflow-y-auto">
                      {trimmedMessage}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="helpline-subject"
                      className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                    >
                      {t.subjectLabel}
                    </label>
                    <input
                      id="helpline-subject"
                      type="text"
                      disabled={sending}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      maxLength={120}
                      placeholder={t.subjectPlaceholder}
                      className="w-full px-3.5 py-2 rounded-xl border border-[#DFD5FA] bg-[#FAF8FF] text-sm text-[#1E1B4B] focus:outline-none focus:ring-2 focus:ring-[#5423B8]/30 disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="helpline-message"
                      className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                    >
                      {t.yourMessageLabel}
                    </label>
                    <textarea
                      id="helpline-message"
                      rows={3}
                      disabled={sending}
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        if (sendError) setSendError(null);
                      }}
                      maxLength={1000}
                      placeholder={t.messagePlaceholder}
                      className="w-full px-3.5 py-2 rounded-xl border border-[#DFD5FA] bg-[#FAF8FF] text-sm text-[#1E1B4B] focus:outline-none focus:ring-2 focus:ring-[#5423B8]/30 resize-none disabled:opacity-60"
                    />
                  </div>
                </div>
              )}

              {sendError && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 leading-relaxed"
                >
                  {sendError}
                </p>
              )}
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#EFEAFF] bg-[#FAF8FF] flex items-center justify-end gap-2.5 shrink-0">
          {sentInfo ? (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-semibold cursor-pointer"
            >
              {t.done}
            </button>
          ) : confirming && canSendDirectly ? (
            <>
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirming(false)}
                className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-white text-xs font-semibold text-slate-700 hover:bg-[#F7F4FF] cursor-pointer disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                data-testid="helpline-confirm-send-button"
                disabled={sending}
                onClick={() => void handleConfirmSend()}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {sending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{t.sendingBtn}</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>{t.confirmAndSendBtn}</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full border border-[#DFD5FA] bg-white text-xs font-semibold text-slate-700 hover:bg-[#F7F4FF] cursor-pointer"
              >
                {t.close}
              </button>
              {canSendDirectly ? (
                <button
                  type="button"
                  data-testid="helpline-send-button"
                  onClick={handleRequestConfirm}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.sendEmailBtn}</span>
                </button>
              ) : (
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#5423B8] hover:bg-[#43189C] text-white text-xs font-semibold shadow-sm transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.openEmailAppBtn}</span>
                </a>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}




