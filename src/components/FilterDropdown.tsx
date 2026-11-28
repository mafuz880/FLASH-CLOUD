import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  ChevronDown,
  Clock,
  History,
  SlidersHorizontal,
} from 'lucide-react';
import type { FileSortOrder } from '../types/cloud';
import { useLanguage } from '../i18n/LanguageContext';

interface FilterDropdownProps {
  value: FileSortOrder;
  onChange: (next: FileSortOrder) => void;
}

export function FilterDropdown({ value, onChange }: FilterDropdownProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [alignLeft, setAlignLeft] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const filterOptions: {
    id: FileSortOrder;
    label: string;
    shortLabel: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'newest',
      label: t.sortNewest,
      shortLabel: t.sortNewestShort,
      hint: t.sortNewestHint,
      icon: Clock,
    },
    {
      id: 'oldest',
      label: t.sortOldest,
      shortLabel: t.sortOldestShort,
      hint: t.sortOldestHint,
      icon: History,
    },
    {
      id: 'largest',
      label: t.sortLargest,
      shortLabel: t.sortLargestShort,
      hint: t.sortLargestHint,
      icon: ArrowDownWideNarrow,
    },
    {
      id: 'smallest',
      label: t.sortSmallest,
      shortLabel: t.sortSmallestShort,
      hint: t.sortSmallestHint,
      icon: ArrowUpNarrowWide,
    },
  ];

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleKey);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const activeOption = filterOptions.find((opt) => opt.id === value) || filterOptions[0];

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          if (!open && containerRef.current) {
            const rect = containerRef.current.getBoundingClientRect();
            setAlignLeft(rect.right < 230);
          }
          setOpen((prev) => !prev);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t.filterPrefix} ${activeOption.label}`}
        className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#F5F1FF] text-[#5423B8] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-[0_2px_10px_rgba(84,35,184,0.05)]"
      >
        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
        <span className="text-slate-500 font-medium hidden sm:inline">{t.filterPrefix}</span>
        <span>{activeOption.shortLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={t.sortHeader}
          className={`absolute ${
            alignLeft ? 'left-0' : 'right-0'
          } top-full mt-1.5 w-56 rounded-2xl bg-white border border-[#E5DCFA] shadow-[0_14px_36px_rgba(84,35,184,0.18)] py-1.5 z-40`}
        >
          <div className="px-3.5 py-1.5 border-b border-[#F2EDFF]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.sortHeader}
            </p>
          </div>
          {filterOptions.map((option) => {
            const Icon = option.icon;
            const selected = option.id === value;
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onChange(option.id);
                  setOpen(false);
                }}
                className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#F5F1FF] text-[#5423B8]'
                    : 'text-[#1E1B4B] hover:bg-[#FAF8FF]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      selected ? 'text-[#5423B8]' : 'text-slate-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <p
                      className={`text-xs truncate ${
                        selected ? 'font-bold text-[#5423B8]' : 'font-medium text-[#1E1B4B]'
                      }`}
                    >
                      {option.label}
                    </p>
                    <p className="text-[10px] text-slate-400 truncate">{option.hint}</p>
                  </div>
                </div>
                {selected && <Check className="w-3.5 h-3.5 text-[#5423B8] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
