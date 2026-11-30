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
import {
  type LiveSupabaseHealthReport,
  runLiveSupabaseHealthCheck,
} from '../lib/supabase';
import {
  buildSupabaseDashboardLinks,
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
  const exactOriginUrl = currentOrigin ? `${currentOrigin}/` : '';
  const redirectWildcard = currentOrigin ? `${currentOrigin}/**` : '';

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supabase-setup-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-[#DFD5FA] shadow-[0_24px_64px_rgba(30,27,75,0.22)] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5DCFA] flex items-center justify-between gap-4 bg-[#FAF8FF]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EFE9FE] text-[#5423B8] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="supabase-setup-modal-title"
                className="text-base font-bold text-[#1E1B4B] truncate"
              >
                Supabase Setup & Live Check
              </h2>
              <p className="text-xs text-slate-500 truncate">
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
            className="w-8 h-8 rounded-lg border border-transparent hover:border-[#DFD5FA] hover:bg-white text-slate-500 hover:text-[#1E1B4B] flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6 text-sm text-[#1E1B4B]">
          {/* Step 1: Live Connection & Table Verification */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-[#1E1B4B]">
                  01. Live Connection & Database Check
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Verifies environment keys and whether all four required tables exist in Supabase.
                </p>
              </div>
              <button
                type="button"
                data-testid="run-live-supabase-check"
                onClick={() => void handleRunCheck()}
                disabled={checking}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5423B8] hover:bg-[#44199C] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                {checking ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{checking ? 'Checking...' : 'Check Live Setup'}</span>
              </button>
            </div>

            <div className="rounded-xl border border-[#E5DCFA] divide-y divide-[#EFE9FE] bg-white">
              <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-[#1E1B4B]">
                  Vercel / Environment Keys (URL & Public Key)
                </span>
                {activeConfig.configured ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Connected</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 whitespace-nowrap">
                    <AlertCircle className="w-3.5 h-3.5" />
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
                  <span className="font-mono text-[#1E1B4B] tabular-nums">public.{row.table}</span>
                  {checking ? (
                    <span className="text-slate-400">Checking...</span>
                  ) : row.status === 'ready' ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Table Ready</span>
                    </span>
                  ) : row.status === 'missing' ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-red-700 whitespace-nowrap">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>SQL Setup Needed</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 whitespace-nowrap">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>Awaiting Keys / Network</span>
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Step 2: 1-Click Copy SQL & Direct Open Link */}
          <section className="pt-4 border-t border-[#E5DCFA] space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-[#1E1B4B]">
                  02. Run SQL Schema in Supabase Dashboard
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Click <strong>Copy SQL</strong> below, open the Supabase SQL Editor, paste it, and
                  click <strong>Run</strong> (bottom-right). Then click <strong>Check Live Setup</strong> above.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="copy-supabase-sql-button"
                  onClick={() => void copyValue('sql', schemaSql)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFE9FE] text-[#5423B8] text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E1B4B] hover:bg-[#2F2A6B] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Open SQL Editor</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <pre className="p-3.5 rounded-xl bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed max-h-48 overflow-auto border border-slate-800 select-all">
              <code>{schemaSql}</code>
            </pre>
          </section>

          {/* Step 3: Google OAuth & Redirect Configuration */}
          <section className="pt-4 border-t border-[#E5DCFA] space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-[#1E1B4B]">
                  03. Google Provider & Site Redirect URLs
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Paste these exact URLs into Google Cloud OAuth and Supabase Authentication settings.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={links.authProvidersUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DFD5FA] bg-white hover:bg-[#FAF8FF] text-[#5423B8] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Google Provider</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={links.urlConfigUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DFD5FA] bg-white hover:bg-[#FAF8FF] text-[#5423B8] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <span>URL Config</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5DCFA] divide-y divide-[#EFE9FE] bg-[#FAF8FF]">
              {links.googleCallbackUrl && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Google Cloud Authorized Redirect URI
                    </div>
                    <div className="font-mono text-[#1E1B4B] truncate mt-0.5">
                      {links.googleCallbackUrl}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue('callback', links.googleCallbackUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#DFD5FA] text-[#5423B8] text-xs font-semibold cursor-pointer hover:bg-[#EFE9FE] whitespace-nowrap shrink-0"
                  >
                    {copiedId === 'callback' ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {currentOrigin && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Supabase Site URL (Replace old Vercel URL with your custom domain)
                    </div>
                    <div className="font-mono text-[#1E1B4B] truncate mt-0.5">
                      {currentOrigin}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue('site-url', currentOrigin)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#DFD5FA] text-[#5423B8] text-xs font-semibold cursor-pointer hover:bg-[#EFE9FE] whitespace-nowrap shrink-0"
                  >
                    {copiedId === 'site-url' ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {redirectWildcard && (
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap text-xs">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Supabase Redirect URLs (Add wildcard + trailing-slash URL)
                    </div>
                    <div className="font-mono text-[#1E1B4B] truncate mt-0.5">
                      {redirectWildcard} · {exactOriginUrl}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue('redirect', redirectWildcard)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#DFD5FA] text-[#5423B8] text-xs font-semibold cursor-pointer hover:bg-[#EFE9FE] whitespace-nowrap shrink-0"
                  >
                    {copiedId === 'redirect' ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 leading-relaxed">
              If Gmail login sends users to a Vercel login page, update <strong>Site URL</strong> in
              Supabase URL Configuration to <strong>{currentOrigin || 'your custom domain'}</strong>{' '}
              and add <strong>{redirectWildcard || 'https://your-domain/**'}</strong> to{' '}
              <strong>Redirect URLs</strong>.
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E5DCFA] bg-[#FAF8FF] flex items-center justify-between gap-3 flex-wrap text-xs">
          <div className="flex items-center gap-2 text-slate-500">
            <ShieldCheck className="w-4 h-4 text-[#5423B8] shrink-0" />
            <span>
              {health?.allTablesReady
                ? 'Database tables verified and ready for Gmail Sign-In.'
                : 'Run the SQL script once, then test Sign-In with Gmail.'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
