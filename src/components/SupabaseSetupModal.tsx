import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import schemaSql from '../../supabase/schema.sql?raw';
import { useLanguage } from '../i18n/LanguageContext';
import {
  type LiveSupabaseHealthReport,
  runLiveSupabaseHealthCheck,
} from '../lib/supabase';
import {
  USER_DELETED_MIGRATION_SQL,
  buildSupabaseDashboardLinks,
  resolveCanonicalOAuthRedirect,
  type SupabaseClientConfigShape,
} from '../utils/cloudLogic';

interface SupabaseSetupModalProps {
  open: boolean;
  onClose: () => void;
  supabaseStatus: SupabaseClientConfigShape;
  initialHealthReport?: LiveSupabaseHealthReport | null;
  onHealthUpdate?: (report: LiveSupabaseHealthReport) => void;
}

export function SupabaseSetupModal({
  open,
  onClose,
  supabaseStatus,
  initialHealthReport,
  onHealthUpdate,
}: SupabaseSetupModalProps) {
  const { t } = useLanguage();
  const [health, setHealth] = useState<LiveSupabaseHealthReport | null>(
    initialHealthReport ?? null
  );
  const [checking, setChecking] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (initialHealthReport) {
      setHealth(initialHealthReport);
    }
  }, [initialHealthReport]);

  const handleRunCheck = async () => {
    setChecking(true);
    try {
      const next = await runLiveSupabaseHealthCheck();
      setHealth(next);
      onHealthUpdate?.(next);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void handleRunCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const activeConfig = health?.config ?? supabaseStatus;
  const links = buildSupabaseDashboardLinks(activeConfig.url);
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const oauthResolution = resolveCanonicalOAuthRedirect(currentOrigin, {
    publicSiteUrl: activeConfig.publicSiteUrl,
    vercelEnv: activeConfig.vercelEnv,
  });
  const canonicalOrigin = oauthResolution.canonicalOrigin || currentOrigin;
  const exactOriginUrl = canonicalOrigin ? `${canonicalOrigin}/` : '';
  const redirectWildcard = canonicalOrigin ? `${canonicalOrigin}/**` : '';

  const copyValue = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 ecube:bg-[#0C0C14]/35 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supabase-setup-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white ecube:bg-white border border-[#DFD5FA] ecube:border-[#DCDCE6] shadow-[0_24px_64px_rgba(30,27,75,0.22)] ecube:shadow-[0_24px_64px_rgba(12,12,20,0.16)] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5DCFA] ecube:border-[#DCDCE6] flex items-center justify-between gap-4 bg-[#FAF8FF] ecube:bg-[#F7F7FA]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EFE9FE] text-[#5423B8] ecube:bg-[#EAEAF2] ecube:text-[#0C0C14] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="supabase-setup-modal-title"
                className="text-base font-bold text-[#1E1B4B] ecube:text-[#0C0C14] truncate"
              >
                {t.setupModalTitle}
              </h2>
              <p className="text-xs text-slate-500 ecube:text-[#4A4A58] truncate">
                {links.projectRef
                  ? `Connected project: ${links.projectRef}`
                  : 'Copy SQL schema and verify live database readiness'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup assistant"
            className="w-8 h-8 rounded-lg border border-transparent hover:border-[#DFD5FA] hover:bg-white text-slate-500 hover:text-[#1E1B4B] ecube:hover:border-[#DCDCE6] ecube:hover:bg-[#EAEAF2] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14] flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6 text-sm text-[#1E1B4B] ecube:text-[#0C0C14]">
          {/* Step 1: Live Connection & Table Verification */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                  01. Live Connection & Database Check
                </h3>
                <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5">
                  Verifies environment keys and whether all four required tables exist in Supabase.
                </p>
              </div>
              <button
                type="button"
                data-testid="run-live-supabase-check"
                onClick={() => void handleRunCheck()}
                disabled={checking}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border-[1.5px] ecube:border-[#0C0C14] ecube:text-[#0C0C14] disabled:opacity-60 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                {checking ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{checking ? 'Checking...' : 'Check Live Setup'}</span>
              </button>
            </div>

            <div className="rounded-xl border border-[#E5DCFA] divide-y divide-[#EFE9FE] bg-white ecube:border-[#DCDCE6] ecube:divide-[#E6E6EE] ecube:bg-[#F7F7FA]">
              <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-[#1E1B4B] ecube:text-[#0C0C14]">
                  Vercel / Environment Keys (URL & Public Key)
                </span>
                {activeConfig.configured ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 ecube:text-[#0C0C14] whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5 ecube:text-emerald-600" />
                    <span>Connected</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 ecube:text-[#0C0C14] whitespace-nowrap">
                    <AlertCircle className="w-3.5 h-3.5 ecube:text-amber-600" />
                    <span>
                      {!activeConfig.hasUrl && !activeConfig.hasKey
                        ? 'Missing Keys'
                        : !activeConfig.hasUrl
                        ? 'Missing URL'
                        : 'Missing Public Key'}
                    </span>
                  </span>
                )}
              </div>

              {health?.tables.map((row) => (
                <div
                  key={row.table}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <span className="font-mono text-[#1E1B4B] ecube:text-[#0C0C14] tabular-nums">public.{row.table}</span>
                  {checking ? (
                    <span className="text-slate-400 ecube:text-[#4A4A58]">Checking...</span>
                  ) : row.status === 'ready' ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 ecube:text-[#0C0C14] whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5 ecube:text-emerald-600" />
                      <span>Table Ready</span>
                    </span>
                  ) : row.status === 'missing' ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-red-700 ecube:text-[#0C0C14] whitespace-nowrap">
                      <AlertCircle className="w-3.5 h-3.5 ecube:text-red-600" />
                      <span>SQL Setup Needed</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 ecube:text-[#0C0C14] whitespace-nowrap">
                      <AlertCircle className="w-3.5 h-3.5 ecube:text-amber-600" />
                      <span>Awaiting Keys / Network</span>
                    </span>
                  )}
                </div>
              ))}

              {health && (
                <>
                  <div
                    data-testid="setup-user-deleted-column-row"
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="font-mono text-[#1E1B4B] ecube:text-[#0C0C14]">public.files (user_deleted column)</span>
                    {checking ? (
                      <span className="text-slate-400 ecube:text-[#4A4A58]">Checking...</span>
                    ) : health.userDeletedColumnStatus === 'ready' ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 ecube:text-[#0C0C14] whitespace-nowrap">
                        <CheckCircle2 className="w-3.5 h-3.5 ecube:text-emerald-600" />
                        <span>Column Ready</span>
                      </span>
                    ) : health.userDeletedColumnStatus === 'missing' ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 ecube:text-[#0C0C14] whitespace-nowrap">
                        <AlertCircle className="w-3.5 h-3.5 ecube:text-amber-600" />
                        <span>Update SQL Needed</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 ecube:text-[#0C0C14] whitespace-nowrap">
                        <AlertCircle className="w-3.5 h-3.5 ecube:text-amber-600" />
                        <span>Awaiting Keys / Network</span>
                      </span>
                    )}
                  </div>

                  <div
                    data-testid="setup-sub-admin-column-row"
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="font-mono text-[#1E1B4B] ecube:text-[#0C0C14]">
                      public.user_profiles (is_sub_admin column)
                    </span>
                    {checking ? (
                      <span className="text-slate-400 ecube:text-[#4A4A58]">Checking...</span>
                    ) : health.subAdminColumnStatus === 'ready' ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 ecube:text-[#0C0C14] whitespace-nowrap">
                        <CheckCircle2 className="w-3.5 h-3.5 ecube:text-emerald-600" />
                        <span>Column Ready</span>
                      </span>
                    ) : health.subAdminColumnStatus === 'missing' ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 ecube:text-[#0C0C14] whitespace-nowrap">
                        <AlertCircle className="w-3.5 h-3.5 ecube:text-amber-600" />
                        <span>Update SQL Needed</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 ecube:text-[#0C0C14] whitespace-nowrap">
                        <AlertCircle className="w-3.5 h-3.5 ecube:text-amber-600" />
                        <span>Awaiting Keys / Network</span>
                      </span>
                    )}
                  </div>

                  <div
                    data-testid="setup-admin-settings-table-row"
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="font-mono text-[#1E1B4B] ecube:text-[#0C0C14]">public.admin_settings</span>
                    {checking ? (
                      <span className="text-slate-400 ecube:text-[#4A4A58]">Checking...</span>
                    ) : health.adminSettingsTableStatus === 'ready' ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 ecube:text-[#0C0C14] whitespace-nowrap">
                        <CheckCircle2 className="w-3.5 h-3.5 ecube:text-emerald-600" />
                        <span>Table Ready</span>
                      </span>
                    ) : health.adminSettingsTableStatus === 'missing' ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 ecube:text-[#0C0C14] whitespace-nowrap">
                        <AlertCircle className="w-3.5 h-3.5 ecube:text-amber-600" />
                        <span>Update SQL Needed</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 ecube:text-[#0C0C14] whitespace-nowrap">
                        <AlertCircle className="w-3.5 h-3.5 ecube:text-amber-600" />
                        <span>Awaiting Keys / Network</span>
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Step 2: 1-Click Copy SQL & Direct Open Link */}
          <section className="pt-4 border-t border-[#E5DCFA] ecube:border-[#DCDCE6] space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">
                  02. Run SQL Schema in Supabase Dashboard
                </h3>
                <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5 leading-relaxed">
                  Click <strong>Copy SQL</strong> below, open the Supabase SQL Editor, paste it, and
                  click <strong>Run</strong> (bottom-right). Then click <strong>Check Live Setup</strong> above.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="copy-migration-sql-button"
                  onClick={() => void copyValue('migration-sql', USER_DELETED_MIGRATION_SQL)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 ecube:border-amber-600/35 ecube:bg-amber-50 ecube:hover:bg-amber-100 ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                >
                  {copiedId === 'migration-sql' ? (
                    <>
                      <Check className="w-3.5 h-3.5 ecube:text-emerald-600" />
                      <span>{t.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 ecube:text-amber-700" />
                      <span>{t.copyMigrationSqlBtn}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="copy-supabase-sql-button"
                  onClick={() => void copyValue('sql', schemaSql)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFE9FE] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                >
                  {copiedId === 'sql' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copied SQL</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy SQL</span>
                    </>
                  )}
                </button>
                <a
                  href={links.sqlEditorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E1B4B] hover:bg-[#2F2A6B] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border-[1.5px] ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Open SQL Editor</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <pre className="p-3.5 rounded-xl bg-slate-950 ecube:bg-[#F7F7FA] text-slate-100 ecube:text-[#0C0C14] font-mono text-[11px] leading-relaxed max-h-48 overflow-auto border border-slate-800 ecube:border-[#DCDCE6] select-all">
              <code>{schemaSql}</code>
            </pre>
          </section>

          {/* Step 3: Google OAuth & Bilingual Vercel Redirect Diagnostic */}
          <section className="pt-4 border-t border-[#E5DCFA] ecube:border-[#DCDCE6] space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">{t.setupStep3Title}</h3>
                <p className="text-xs text-slate-500 ecube:text-[#4A4A58] mt-0.5 leading-relaxed">
                  {t.setupStep3Subtitle}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={links.authProvidersUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DFD5FA] bg-white hover:bg-[#FAF8FF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <span>{t.setupOpenGoogleProviderBtn}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={links.urlConfigUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="open-supabase-url-config"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border-[1.5px] ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <span>{t.setupOpenUrlConfigBtn}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5DCFA] divide-y divide-[#EFE9FE] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:divide-[#E6E6EE] ecube:bg-[#F7F7FA]">
              {currentOrigin && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500 ecube:text-[#4A4A58]">
                      {t.setupCurrentOriginLabel}
                    </div>
                    <div className="font-mono text-[#1E1B4B] ecube:text-[#0C0C14] truncate mt-0.5">
                      {currentOrigin}
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold whitespace-nowrap ${
                      oauthResolution.isPreviewOrigin
                        ? 'text-amber-700 ecube:text-[#0C0C14] ecube:px-2 ecube:py-0.5 ecube:rounded-full ecube:bg-amber-50 ecube:border ecube:border-amber-600/30'
                        : 'text-emerald-700 ecube:text-[#0C0C14] ecube:px-2 ecube:py-0.5 ecube:rounded-full ecube:bg-emerald-50 ecube:border ecube:border-emerald-600/30'
                    }`}
                  >
                    {oauthResolution.isPreviewOrigin ? t.setupPreviewBadge : t.setupProdBadge}
                  </span>
                </div>
              )}

              {oauthResolution.redirectTo && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500 ecube:text-[#4A4A58]">
                      {t.setupOAuthTargetLabel}
                    </div>
                    <div
                      data-testid="oauth-active-return-url"
                      className="font-mono text-[#5423B8] ecube:text-[#0C0C14] font-semibold truncate mt-0.5"
                    >
                      {oauthResolution.redirectTo}
                    </div>
                  </div>
                </div>
              )}

              {links.googleCallbackUrl && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500 ecube:text-[#4A4A58]">
                      Google Cloud Authorized Redirect URI
                    </div>
                    <div className="font-mono text-[#1E1B4B] ecube:text-[#0C0C14] truncate mt-0.5">
                      {links.googleCallbackUrl}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue('callback', links.googleCallbackUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#DFD5FA] text-[#5423B8] hover:bg-[#EFE9FE] ecube:bg-white ecube:border-[#DCDCE6] ecube:text-[#0C0C14] ecube:hover:bg-[#EAEAF2] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedId === 'callback' ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>{t.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{t.copy}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {canonicalOrigin && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500 ecube:text-[#4A4A58]">
                      {t.setupSiteUrlLabel}
                    </div>
                    <div
                      data-testid="canonical-site-url-value"
                      className="font-mono text-[#1E1B4B] ecube:text-[#0C0C14] truncate mt-0.5"
                    >
                      {canonicalOrigin}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue('site-url', canonicalOrigin)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#DFD5FA] text-[#5423B8] hover:bg-[#EFE9FE] ecube:bg-white ecube:border-[#DCDCE6] ecube:text-[#0C0C14] ecube:hover:bg-[#EAEAF2] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedId === 'site-url' ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>{t.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{t.copy}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {redirectWildcard && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500 ecube:text-[#4A4A58]">
                      {t.setupRedirectWildcardLabel}
                    </div>
                    <div className="font-mono text-[#1E1B4B] ecube:text-[#0C0C14] truncate mt-0.5">
                      {redirectWildcard}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue('redirect-wildcard', redirectWildcard)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#DFD5FA] text-[#5423B8] hover:bg-[#EFE9FE] ecube:bg-white ecube:border-[#DCDCE6] ecube:text-[#0C0C14] ecube:hover:bg-[#EAEAF2] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedId === 'redirect-wildcard' ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>{t.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{t.copy}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {exactOriginUrl && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500 ecube:text-[#4A4A58]">
                      {t.setupRedirectExactLabel}
                    </div>
                    <div className="font-mono text-[#1E1B4B] ecube:text-[#0C0C14] truncate mt-0.5">
                      {exactOriginUrl}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue('redirect-exact', exactOriginUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#DFD5FA] text-[#5423B8] hover:bg-[#EFE9FE] ecube:bg-white ecube:border-[#DCDCE6] ecube:text-[#0C0C14] ecube:hover:bg-[#EAEAF2] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedId === 'redirect-exact' ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>{t.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{t.copy}</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            <div className="text-[11px] text-amber-950 bg-amber-50 border border-amber-200 ecube:text-[#0C0C14] ecube:bg-amber-50 ecube:border-amber-600/30 rounded-xl px-3.5 py-3 space-y-1.5 leading-relaxed">
              <p className="font-bold">{t.setupVercelFixTitle}</p>
              <p className="text-amber-900 ecube:text-[#4A4A58]">{t.setupVercelFixDesc}</p>
              <ol className="list-decimal list-inside space-y-1 pt-1 text-amber-950 ecube:text-[#0C0C14] font-medium">
                <li>{t.setupVercelStep1}</li>
                <li>{t.setupVercelStep2}</li>
                <li>{t.setupVercelStep3}</li>
              </ol>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E5DCFA] bg-[#FAF8FF] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] flex items-center justify-between gap-3 flex-wrap text-xs">
          <div className="flex items-center gap-2 text-slate-500 ecube:text-[#4A4A58]">
            <ShieldCheck className="w-4 h-4 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
            <span>
              {health?.schemaUpToDate
                ? 'Database tables & columns verified and ready.'
                : health?.allTablesReady
                ? 'Core tables exist — run Update SQL to enable Admin Trash, Sub-Admin & PIN updates.'
                : 'Run the SQL script once, then test Sign-In with Gmail.'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border-[1.5px] ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
