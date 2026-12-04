import React from 'react';
import { Ban, LifeBuoy, LogOut, Mail } from 'lucide-react';
import { FlashCloudLogoIcon } from './BrandMark';
import { LanguageToggle, useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../theme/ThemeContext';
import { HELPLINE_EMAIL } from '../services/gmailService';
import type { UserProfile } from '../types/cloud';
import { formatShortDate } from '../utils/cloudLogic';

interface BannedAccountScreenProps {
  profile: UserProfile;
  onOpenHelpline: () => void;
  onSignOut: () => void;
}

export function BannedAccountScreen({
  profile,
  onOpenHelpline,
  onSignOut,
}: BannedAccountScreenProps) {
  const { t } = useLanguage();
  const { isEcube } = useTheme();
  const bannedDateMs = profile.bannedAt ? Date.parse(profile.bannedAt) : 0;

  return (
    <div className="min-h-screen w-full bg-[#0B0E14] ecube:bg-[#F3F3F7] text-slate-100 ecube:text-[#0C0C14] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#232B3B] ecube:border-[#DCDCE6] bg-[#131822] ecube:bg-white ecube:shadow-[0_20px_54px_rgba(12,12,20,0.08)] p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FlashCloudLogoIcon className="w-8 h-8 text-white ecube:text-[#0C0C14]" />
            <span className="text-base font-bold text-white ecube:text-[#0C0C14] tracking-tight">
              Flash Cloud
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <LanguageToggle variant={isEcube ? 'light' : 'onPurple'} />
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-400 ecube:px-2.5 ecube:py-1 ecube:rounded-full ecube:bg-red-50 ecube:border ecube:border-red-600/30 ecube:text-[#0C0C14]">
              <Ban className="w-3.5 h-3.5 ecube:text-red-600" aria-hidden="true" />
              <span>{t.suspendedBadge}</span>
            </span>
          </div>
        </div>

        <div className="space-y-2 border-t border-[#232B3B] ecube:border-[#E6E6EE] pt-5">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/25 ecube:bg-red-50 ecube:border-red-600/30 flex items-center justify-center text-red-400 ecube:text-red-600 mb-3">
            <Ban className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-white ecube:text-[#0C0C14] tracking-tight">
            {t.accountSuspendedTitle}
          </h1>
          <p className="text-sm text-slate-300 ecube:text-[#4A4A58] leading-relaxed">
            {t.accountSuspendedDesc}
          </p>
        </div>

        <dl className="rounded-xl border border-[#232B3B] ecube:border-[#DCDCE6] bg-[#0F141D] ecube:bg-[#F7F7FA] divide-y divide-[#232B3B] ecube:divide-[#E6E6EE] text-xs">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <dt className="text-slate-400 ecube:text-[#4A4A58]">{t.usernameLabel}</dt>
            <dd className="font-semibold text-slate-100 ecube:text-[#0C0C14] truncate">
              {profile.username}
            </dd>
          </div>
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <dt className="text-slate-400 ecube:text-[#4A4A58]">Email</dt>
            <dd className="font-mono text-slate-200 ecube:text-[#0C0C14] truncate">
              {profile.email}
            </dd>
          </div>
          {bannedDateMs > 0 && (
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <dt className="text-slate-400 ecube:text-[#4A4A58]">{t.suspendedOnLabel}</dt>
              <dd className="font-mono tabular-nums text-slate-300 ecube:text-[#0C0C14]">
                {formatShortDate(bannedDateMs)}
              </dd>
            </div>
          )}
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
            <dt className="text-slate-400 ecube:text-[#4A4A58]">{t.supportMailLabel}</dt>
            <dd className="font-mono text-violet-300 ecube:text-[#0C0C14] truncate">
              {HELPLINE_EMAIL}
            </dd>
          </div>
        </dl>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            data-testid="banned-helpline-button"
            onClick={onOpenHelpline}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border-[1.5px] ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <LifeBuoy className="w-4 h-4" aria-hidden="true" />
            <span>{t.contactHelplineBtn}</span>
          </button>
          <button
            type="button"
            data-testid="banned-signout-button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#2C3548] bg-[#181F2C] hover:bg-[#1F2737] text-slate-200 ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>{t.signOut}</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-400 ecube:text-[#4A4A58] flex items-center gap-1.5">
          <Mail
            className="w-3.5 h-3.5 text-slate-500 ecube:text-[#4A4A58] shrink-0"
            aria-hidden="true"
          />
          <span>
            {t.appealNotePrefix} {HELPLINE_EMAIL}.
          </span>
        </p>
      </div>
    </div>
  );
}
