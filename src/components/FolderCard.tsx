import React from 'react';
import {
  Check,
  Clock,
  Edit3,
  FolderOpen,
  Layers,
  Lock,
  MoreVertical,
  RotateCcw,
  Star,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { CloudFolder } from '../types/cloud';
import { formatItemCount } from '../utils/cloudLogic';
import { useCardContextMenu } from '../hooks/useCardContextMenu';
import { useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../theme/ThemeContext';

interface FolderCardProps {
  folder: CloudFolder;
  totalItems: number;
  lastUpdatedLabel: string;
  isTrashView?: boolean;
  readOnly?: boolean;
  selectable?: boolean;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (folder: CloudFolder) => void;
  onOpen: (folder: CloudFolder) => void;
  onRename: (folder: CloudFolder) => void;
  onToggleFavorite: (folder: CloudFolder) => void;
  onTransferLocker?: (folder: CloudFolder) => void;
  onMoveToTrash: (folder: CloudFolder) => void;
  onRestore: (folder: CloudFolder) => void;
  onDeleteForever: (folder: CloudFolder) => void;
}

export function FolderCard({
  folder,
  totalItems,
  lastUpdatedLabel,
  isTrashView = false,
  readOnly = false,
  selectable = false,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  onOpen,
  onRename,
  onToggleFavorite,
  onTransferLocker,
  onMoveToTrash,
  onRestore,
  onDeleteForever,
}: FolderCardProps) {
  const { t } = useLanguage();
  const { isEcube } = useTheme();
  const {
    menuOpen,
    setMenuOpen,
    alignMenuLeft,
    menuRef,
    toggleMenu,
    cardInteractionProps,
  } = useCardContextMenu();
  const isLocked = Boolean(folder.isLocked);
  const isCardSelectionActive = Boolean(selectionMode && selectable && !readOnly);

  return (
    <article
      data-testid={`folder-card-${folder.id}`}
      {...cardInteractionProps}
      onClick={() => {
        if (isCardSelectionActive) {
          onToggleSelect?.(folder);
          return;
        }
        if (!isTrashView) {
          onOpen(folder);
        }
      }}
      className={`relative rounded-xl sm:rounded-2xl transition-all p-1.5 sm:p-3 lg:p-4 flex flex-col group min-w-0 select-none border ${
        isCardSelectionActive || !isTrashView ? 'cursor-pointer ' : ''
      }${
        selected
          ? 'bg-[#FAF8FF] border-[#5423B8] ring-2 ring-[#5423B8]/25 shadow-[0_10px_28px_rgba(84,35,184,0.16)] ecube:bg-[#F7F7FA] ecube:border-[#0C0C14] ecube:ring-[#0C0C14]/20 ecube:shadow-[0_10px_28px_rgba(12,12,20,0.12)]'
          : 'bg-white border-[#EFEAFF] shadow-[0_6px_22px_rgba(84,35,184,0.07)] hover:shadow-[0_10px_28px_rgba(84,35,184,0.14)] hover:border-[#D9CEFA] ecube:bg-white ecube:border-[#E2E2EC] ecube:shadow-[0_6px_22px_rgba(12,12,20,0.05)] ecube:hover:border-[#0C0C14]/45 ecube:hover:shadow-[0_10px_28px_rgba(12,12,20,0.10)]'
      }`}
    >
      {/* Top Action Strip: Star/Lock (pinned left) + Select Checkbox & Menu (right) */}
      <div className="flex items-center justify-between mb-0.5 sm:mb-1">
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
              folder.isFavorite ? 'text-amber-500' : 'text-slate-300 ecube:text-[#0C0C14]/25'
            }`}
            aria-hidden="true"
          >
            <Star className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${folder.isFavorite ? 'fill-amber-400' : ''}`} />
          </span>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isCardSelectionActive) {
                onToggleSelect?.(folder);
                return;
              }
              onToggleFavorite(folder);
            }}
            aria-label={
              isCardSelectionActive
                ? selected
                  ? `Deselect ${folder.name}`
                  : `Select ${folder.name}`
                : folder.isFavorite
                ? `Remove ${folder.name} from favourite`
                : `Add ${folder.name} to favourite`
            }
            className={`p-1 sm:p-1.5 -m-0.5 rounded-full transition-colors cursor-pointer ${
              folder.isFavorite
                ? 'text-amber-500 hover:bg-amber-50 ecube:hover:bg-amber-100'
                : 'text-slate-300 hover:text-amber-400 hover:bg-[#F7F4FF] ecube:text-[#0C0C14]/25 ecube:hover:bg-[#F3F3F7]'
            }`}
          >
            <Star className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${folder.isFavorite ? 'fill-amber-400' : ''}`} />
          </button>
        )}

        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          {selectable && !readOnly && (
            <button
              type="button"
              role="checkbox"
              aria-checked={selected}
              aria-label={selected ? `Deselect ${folder.name}` : `Select ${folder.name}`}
              data-testid={`folder-select-${folder.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect?.(folder);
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
          {(!readOnly || !isTrashView) && (
          <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={toggleMenu}
            aria-label={`Options for folder ${folder.name}`}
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
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpen(folder);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                  <span>{t.openFolder}</span>
                </button>
              ) : !isTrashView ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpen(folder);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                    <span>{t.openFolder}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onRename(folder);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                    <span>{t.rename}</span>
                  </button>
                  {onTransferLocker && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onTransferLocker(folder);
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
                        onToggleFavorite(folder);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#1E1B4B] hover:bg-[#F5F1FF] ecube:text-[#0C0C14] ecube:hover:bg-[#F3F3F7] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Star className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>{folder.isFavorite ? t.unfavourite : t.addToFavourite}</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-[#F2EDFF] ecube:border-[#EAEAF0]" />
                  {isLocked ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDeleteForever(folder);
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
                        onMoveToTrash(folder);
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
                      onRestore(folder);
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
                      onDeleteForever(folder);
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
        )}
        </div>
      </div>

      {/* Centered Solid Purple / Ecube Monochrome Obsidian Folder SVG */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (isCardSelectionActive) {
            onToggleSelect?.(folder);
            return;
          }
          if (!isTrashView) onOpen(folder);
        }}
        disabled={isTrashView && !isCardSelectionActive}
        className={`mx-auto my-1 sm:my-2 flex items-center justify-center focus:outline-none ${
          isTrashView && !isCardSelectionActive
            ? 'opacity-75 cursor-default'
            : 'cursor-pointer hover:scale-105 transition-transform'
        }`}
        aria-label={
          isCardSelectionActive
            ? selected
              ? `Deselect ${folder.name}`
              : `Select ${folder.name}`
            : `Open folder ${folder.name}`
        }
      >
        <svg viewBox="0 0 88 72" className="w-10 h-8 sm:w-16 sm:h-14 lg:w-20 lg:h-16" fill="none" aria-hidden="true">
          <path
            d="M6 14C6 9.58172 9.58172 6 14 6H31.5C34.25 6 36.8 7.42 38.25 9.75L41 14H74C78.4183 14 82 17.5817 82 22V58C82 62.4183 78.4183 66 74 66H14C9.58172 66 6 62.4183 6 58V14Z"
            fill={isEcube ? '#2B2B3B' : '#5423B8'}
          />
          <rect x="6" y="20" width="76" height="46" rx="7" fill={isEcube ? '#0C0C14' : '#5E2BCE'} />
          <path
            d="M6 21H82"
            stroke={isEcube ? '#FFFFFF' : '#8B5CF6'}
            strokeWidth="1.5"
            strokeOpacity={isEcube ? '0.24' : '0.4'}
          />
        </svg>
      </button>

      {/* Folder Title */}
      <h3
        className="text-[10px] sm:text-[12.5px] lg:text-[14px] font-bold text-[#1E1B4B] ecube:text-[#0C0C14] leading-[1.28] line-clamp-2 [overflow-wrap:anywhere] mb-1 sm:mb-2 px-0.5"
        title={folder.name}
      >
        {folder.name}
      </h3>

      {/* Metadata rows */}
      <div className="mt-auto space-y-1 sm:space-y-1.5">
        <div className="flex items-center justify-between gap-1 px-1 sm:px-2 py-0.5 sm:py-1 rounded-full bg-[#F5F1FF] ecube:bg-[#F3F3F7] text-[8px] sm:text-[9.5px] lg:text-[10px]">
          <span className="flex items-center gap-0.5 sm:gap-1 text-slate-600 ecube:text-[#4A4A58] font-medium whitespace-nowrap truncate">
            <Layers className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
            <span className="sm:hidden">{t.itemsShort}</span>
            <span className="hidden sm:inline">{t.totalItemsLabel}</span>
          </span>
          <span className="font-bold text-[#5423B8] ecube:text-[#0C0C14] tabular-nums shrink-0">
            {formatItemCount(totalItems)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-1 px-1 sm:px-2 py-0.5 sm:py-1 rounded-full bg-[#F5F1FF] ecube:bg-[#F3F3F7] text-[8px] sm:text-[9.5px] lg:text-[10px]">
          <span className="flex items-center gap-0.5 sm:gap-1 text-slate-600 ecube:text-[#4A4A58] font-medium whitespace-nowrap truncate">
            <Clock className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
            <span className="hidden sm:inline">{t.updatedLabel}</span>
          </span>
          <span className="font-semibold text-[#5423B8] ecube:text-[#0C0C14] tabular-nums shrink-0">
            {lastUpdatedLabel}
          </span>
        </div>
      </div>

      {/* Explicit quick recovery / permanent delete bar when in Trash */}
      {isTrashView && !readOnly && (
        <div className="mt-2 sm:mt-3 pt-2 border-t border-[#F2EDFF] ecube:border-[#EAEAF0] flex flex-col sm:flex-row items-stretch sm:items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isCardSelectionActive) {
                onToggleSelect?.(folder);
                return;
              }
              onRestore(folder);
            }}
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
                onToggleSelect?.(folder);
                return;
              }
              onDeleteForever(folder);
            }}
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
