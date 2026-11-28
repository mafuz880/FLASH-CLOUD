import React, { useState } from 'react';
import {
  Phone,
  User as UserIcon,
  ShieldCheck,
  Loader2,
  AlertCircle,
  Folder,
  Image as ImageIcon,
  ArrowUpRight,
  Lock,
  CheckCircle2,
  LifeBuoy,
  Copy,
  Check,
  Database,
} from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { CloudUploadMark, FlashCloudLogoIcon } from './BrandMark';
import { validateLoginProfile, type FormattedSupabaseAuthError } from '../utils/cloudLogic';

interface LoginScreenProps {
  onGoogleLogin: (mode: 'login' | 'signup', username: string, phone: string) => Promise<void>;
  authError: string | null;
  authErrorDetail?: FormattedSupabaseAuthError | null;
  externalOAuthUrl?: string | null;
  supabaseConfigured?: boolean;
  supabaseStatus?: { configured: boolean; hasUrl: boolean; hasKey: boolean };
  schemaMissing?: boolean;
  onClearAuthError: () => void;
  isSigningIn: boolean;
  onOpenHelpline?: () => void;
  onOpenSetupGuide?: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function LoginScreen({
  onGoogleLogin,
  authError,
  authErrorDetail,
  externalOAuthUrl,
  supabaseConfigured = true,
  supabaseStatus,
  schemaMissing = false,
  onClearAuthError,
  isSigningIn,
  onOpenHelpline,
  onOpenSetupGuide,
}: LoginScreenProps) {
  const isSupabaseActive = supabaseStatus?.configured ?? supabaseConfigured;
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [focusedField, setFocusedField] = useState<'username' | 'phone' | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; phone?: string }>({});
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  const handleCopyCurrentOrigin = async () => {
    const origin =
      authErrorDetail?.currentOrigin ||
      (typeof window !== 'undefined' ? window.location.origin : '');
    if (!origin) return;
    try {
      await navigator.clipboard.writeText(origin);
      setCopiedOrigin(true);
      setTimeout(() => setCopiedOrigin(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const switchMode = (nextMode: 'login' | 'signup') => {
    if (nextMode === authMode) return;
    setAuthMode(nextMode);
    setFieldErrors({});
    onClearAuthError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authMode === 'login') {
      setFieldErrors({});
      await onGoogleLogin('login', '', '');
      return;
    }

    const result = validateLoginProfile(username, phone);
    if (!result.valid) {
      setFieldErrors(result.errors);
      return;
    }
    setFieldErrors({});
    await onGoogleLogin('signup', username.trim(), phone.trim());
  };

  return (
    <div className="min-h-screen w-full bg-white text-[#1E1B4B] grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] overflow-x-hidden">
      {/* Left Showcase Column (Desktop 1024px+) */}
      <section
        aria-label="Flash Cloud overview"
        className="hidden lg:flex relative flex-col justify-between bg-gradient-to-br from-[#3D168E] via-[#5423B8] to-[#7442F6] text-white px-12 xl:px-16 py-10 overflow-hidden select-none"
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.65) 1px, transparent 0)',
            backgroundSize: '28px 28px',
          }}
          aria-hidden="true"
        />
        <motion.div
          className="pointer-events-none absolute -top-28 -right-24 w-[28rem] h-[28rem] rounded-full bg-white/10 blur-3xl"
          animate={
            shouldReduceMotion
              ? undefined
              : { scale: [1, 1.08, 1], opacity: [0.35, 0.55, 0.35] }
          }
          transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
          aria-hidden="true"
        />
        <motion.div
          className="pointer-events-none absolute -bottom-32 -left-24 w-[26rem] h-[26rem] rounded-full bg-[#2B0C6B]/60 blur-3xl"
          animate={
            shouldReduceMotion
              ? undefined
              : { scale: [1, 1.1, 1], opacity: [0.45, 0.7, 0.45] }
          }
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
          aria-hidden="true"
        />

        {/* Top Brand Header */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
          className="relative z-10 flex items-center gap-3.5"
        >
          <FlashCloudLogoIcon className="w-9 h-9 text-white shrink-0" />
          <div className="h-6 w-px bg-white/30" aria-hidden="true" />
          <span className="text-lg font-extrabold tracking-wide uppercase whitespace-nowrap">
            FLASH CLOUD
          </span>
        </motion.div>

        {/* Center Editorial Headline + Animated Cloud Vault Stage */}
        <div className="relative z-10 my-auto py-8 max-w-xl">
          <motion.h1
            initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08, ease: EASE_OUT_EXPO }}
            className="text-3xl xl:text-[40px] font-extrabold leading-[1.14] tracking-tight text-white [text-wrap:balance]"
          >
            Your personal cloud vault, built around folders.
          </motion.h1>

          <motion.p
            initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.14, ease: EASE_OUT_EXPO }}
            className="mt-4 text-[15px] leading-relaxed text-purple-100/90 max-w-lg"
          >
            Store photos, videos, and documents inside structured folders with instant gallery
            previews, safe trash recovery, and one-account username protection.
          </motion.p>

          {/* Animated Vault Preview Stage */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.22, ease: EASE_OUT_EXPO }}
            className="mt-10 relative h-[260px] w-full max-w-[500px]"
            aria-hidden="true"
          >
            <motion.svg
              viewBox="0 0 360 240"
              fill="none"
              className="absolute inset-0 w-full h-full pointer-events-none opacity-35"
              animate={shouldReduceMotion ? undefined : { rotate: [0, 360] }}
              transition={{ duration: 48, repeat: Infinity, ease: 'linear' }}
            >
              <circle
                cx="180"
                cy="120"
                r="102"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="1"
                strokeDasharray="5 7"
              />
            </motion.svg>

            <motion.div
              animate={
                shouldReduceMotion
                  ? undefined
                  : { y: [0, -7, 0], rotate: [-2.5, -1.5, -2.5] }
              }
              transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute left-0 top-4 w-[210px] rounded-2xl bg-white/12 backdrop-blur-md border border-white/20 p-4 shadow-[0_18px_40px_rgba(24,7,68,0.28)]"
            >
              <div className="flex items-center justify-between text-purple-100">
                <span className="text-xs font-semibold tracking-tight">Gallery Stream</span>
                <ImageIcon className="w-4 h-4 text-purple-200" />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-1.5">
                <div className="h-11 rounded-lg bg-white/20" />
                <div className="h-11 rounded-lg bg-white/30" />
                <div className="h-11 rounded-lg bg-white/15" />
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[11px] text-purple-100/80 tabular-nums">
                <span>Photos & Videos</span>
                <span>HD</span>
              </div>
            </motion.div>

            <motion.div
              animate={shouldReduceMotion ? undefined : { y: [0, -10, 0] }}
              transition={{ duration: 4.8, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
              className="absolute left-28 top-12 z-20 w-[240px] rounded-2xl bg-white text-[#1E1B4B] p-5 shadow-[0_24px_54px_rgba(19,6,56,0.35)] border border-white/80"
            >
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-xl bg-[#F4EFFE] flex items-center justify-center text-[#5423B8]">
                  <Folder className="w-6 h-6 fill-[#6D38E8] text-[#5423B8]" />
                </div>
                <span className="text-[11px] font-mono font-medium text-[#5423B8] tabular-nums">
                  SYNCED
                </span>
              </div>
              <div className="mt-4">
                <div className="text-sm font-bold text-[#1E1B4B]">Design Assets</div>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                  <span>14 items</span>
                  <span aria-hidden="true">·</span>
                  <span>Updated today</span>
                </div>
              </div>
              <div className="mt-3.5 h-1.5 w-full rounded-full bg-[#EFE9FE] overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-[#5423B8] to-[#7C4DFF]"
                  initial={{ scaleX: 0.25, originX: 0 }}
                  animate={
                    shouldReduceMotion
                      ? { scaleX: 0.82 }
                      : { scaleX: [0.35, 0.85, 0.65, 0.85] }
                  }
                  transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                />
              </div>
            </motion.div>

            <motion.div
              animate={
                shouldReduceMotion
                  ? undefined
                  : { y: [0, 7, 0], rotate: [2, 1, 2] }
              }
              transition={{ duration: 6.2, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
              className="absolute right-0 bottom-3 z-30 w-[205px] rounded-2xl bg-[#270B63]/90 backdrop-blur-md border border-white/20 p-4 text-white shadow-[0_18px_40px_rgba(14,4,44,0.35)]"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <CloudUploadMark className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">Direct Cloud Upload</div>
                  <div className="text-[11px] text-purple-200/85 truncate flex items-center gap-1 mt-0.5">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>1-to-1 handle lock</span>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </div>

        {/* Bottom Unboxed Capability Strip */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.28, ease: EASE_OUT_EXPO }}
          className="relative z-10 pt-6 border-t border-white/15 grid grid-cols-3 gap-6 text-xs"
        >
          <div>
            <div className="font-semibold text-white">01. Folder-First Vault</div>
            <p className="mt-1 text-purple-100/75 leading-relaxed">
              Every uploaded file stays organized inside folders.
            </p>
          </div>
          <div>
            <div className="font-semibold text-white">02. Trash Recovery</div>
            <p className="mt-1 text-purple-100/75 leading-relaxed">
              Restore deleted files or permanently erase anytime.
            </p>
          </div>
          <div>
            <div className="font-semibold text-white">03. Unique Identity</div>
            <p className="mt-1 text-purple-100/75 leading-relaxed">
              Each username stays locked to a single account.
            </p>
          </div>
        </motion.div>

        <svg
          viewBox="0 0 600 72"
          fill="none"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 left-0 w-full h-14 opacity-25"
          aria-hidden="true"
        >
          <path
            d="M0 44C120 12 240 62 375 34C480 12 545 36 600 24V72H0V44Z"
            fill="#FFFFFF"
          />
        </svg>
      </section>

      {/* Right Interactive Sign-In Column */}
      <main className="relative flex flex-col justify-between min-h-screen bg-white md:bg-[#F7F4FF] lg:bg-white">
        {/* Compact Brand Bar for Mobile / Tablet (< 1024px) */}
        <div className="lg:hidden bg-gradient-to-r from-[#5423B8] via-[#6532D8] to-[#7C4DFF] px-5 sm:px-8 py-3.5 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <FlashCloudLogoIcon className="w-7 h-7 text-white shrink-0" />
            <div className="h-5 w-px bg-white/35 shrink-0" aria-hidden="true" />
            <span className="text-base font-extrabold tracking-wide uppercase whitespace-nowrap">
              FLASH CLOUD
            </span>
          </div>
          <span className="hidden sm:inline text-xs text-purple-100/90 whitespace-nowrap">
            Private Vault
          </span>
        </div>

        {/* Centered Auth Form Container */}
        <div className="flex-1 flex items-center justify-center px-5 py-8 sm:px-10 md:py-12 lg:px-14 xl:px-20">
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
            className="w-full max-w-[440px] md:bg-white md:rounded-3xl md:border md:border-[#E7DFFB] md:p-9 md:shadow-[0_20px_56px_rgba(84,35,184,0.1)] lg:max-w-[420px] lg:bg-transparent lg:rounded-none lg:border-0 lg:p-0 lg:shadow-none"
          >
            {/* Segmented Switcher: Log In (Existing Account) vs Create Account */}
            <div
              role="tablist"
              aria-label="Account access mode"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3EEFE] border border-[#E5DCFA]"
            >
              {(
                [
                  { id: 'login', label: 'Log In' },
                  { id: 'signup', label: 'Create Account' },
                ] as const
              ).map((tab) => {
                const isActive = authMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => switchMode(tab.id)}
                    className={`relative py-2.5 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'text-[#5423B8]'
                        : 'text-slate-600 hover:text-[#1E1B4B]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="auth-mode-indicator"
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="absolute inset-0 rounded-lg bg-white shadow-[0_2px_8px_rgba(84,35,184,0.1)]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Dynamic Heading based on Mode */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={authMode}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="mt-7"
              >
                <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#1E1B4B] [text-wrap:balance]">
                  {authMode === 'login' ? 'Welcome back' : 'Create your Flash Cloud'}
                </h2>
                <p className="mt-2 text-sm text-slate-500 leading-relaxed">
                  {authMode === 'login'
                    ? 'Sign in with the Gmail linked to your existing Flash Cloud account to restore your vault automatically.'
                    : 'Reserve a unique username and phone number, then link your Gmail account.'}
                </p>
              </motion.div>
            </AnimatePresence>

            <form onSubmit={handleSubmit} className="mt-7 space-y-5" noValidate>
              <AnimatePresence mode="wait" initial={false}>
                {authMode === 'login' ? (
                  <motion.div
                    key="login-panel"
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="space-y-3 py-2 border-y border-slate-100"
                  >
                    <div className="flex items-start gap-2.5 text-xs text-slate-600">
                      <CheckCircle2 className="w-4 h-4 text-[#5423B8] shrink-0 mt-0.5" />
                      <span>
                        No need to re-type your username or phone—your saved profile loads after
                        Gmail verification.
                      </span>
                    </div>
                    <div className="flex items-start gap-2.5 text-xs text-slate-600">
                      <CheckCircle2 className="w-4 h-4 text-[#5423B8] shrink-0 mt-0.5" />
                      <span>
                        All your folders, gallery photos, videos, favourites, and trash sync
                        instantly.
                      </span>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="signup-panel"
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="space-y-5"
                  >
                    {/* Username Field */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="login-username"
                          className="block text-xs font-semibold text-[#1E1B4B]"
                        >
                          Username
                        </label>
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                          {username.trim().length}/60
                        </span>
                      </div>
                      <div
                        className={`relative rounded-xl transition-shadow duration-200 ${
                          focusedField === 'username'
                            ? 'shadow-[0_0_0_3px_rgba(84,35,184,0.14)]'
                            : ''
                        }`}
                      >
                        <UserIcon
                          className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors duration-150 ${
                            focusedField === 'username' ? 'text-[#5423B8]' : 'text-[#7C4DFF]'
                          }`}
                        />
                        <input
                          id="login-username"
                          type="text"
                          value={username}
                          onFocus={() => setFocusedField('username')}
                          onBlur={() =>
                            setFocusedField((prev) => (prev === 'username' ? null : prev))
                          }
                          onChange={(e) => {
                            setUsername(e.target.value);
                            if (fieldErrors.username) {
                              setFieldErrors((prev) => ({ ...prev, username: undefined }));
                            }
                          }}
                          placeholder="Enter a unique display username"
                          maxLength={60}
                          autoComplete="username"
                          className={`w-full pl-10 pr-4 py-3 rounded-xl border bg-[#FAF8FF] text-sm text-[#1E1B4B] placeholder:text-slate-400 focus:outline-none focus:bg-white transition-colors duration-150 ${
                            fieldErrors.username
                              ? 'border-red-400 focus:border-red-500'
                              : 'border-[#DFD5FA] focus:border-[#5423B8]'
                          }`}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] text-slate-500">
                        Each username is reserved for one account only.
                      </p>
                      <AnimatePresence initial={false}>
                        {fieldErrors.username && (
                          <motion.p
                            initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                            className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600"
                            role="alert"
                          >
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{fieldErrors.username}</span>
                          </motion.p>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Phone Number Field */}
                    <div>
                      <label
                        htmlFor="login-phone"
                        className="block text-xs font-semibold text-[#1E1B4B] mb-1.5"
                      >
                        Phone Number
                      </label>
                      <div
                        className={`relative rounded-xl transition-shadow duration-200 ${
                          focusedField === 'phone' ? 'shadow-[0_0_0_3px_rgba(84,35,184,0.14)]' : ''
                        }`}
                      >
                        <Phone
                          className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors duration-150 ${
                            focusedField === 'phone' ? 'text-[#5423B8]' : 'text-[#7C4DFF]'
                          }`}
                        />
                        <input
                          id="login-phone"
                          type="tel"
                          value={phone}
                          onFocus={() => setFocusedField('phone')}
                          onBlur={() =>
                            setFocusedField((prev) => (prev === 'phone' ? null : prev))
                          }
                          onChange={(e) => {
                            setPhone(e.target.value);
                            if (fieldErrors.phone) {
                              setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                            }
                          }}
                          placeholder="+880 1711-000111"
                          maxLength={30}
                          autoComplete="tel"
                          className={`w-full pl-10 pr-4 py-3 rounded-xl border bg-[#FAF8FF] text-sm text-[#1E1B4B] placeholder:text-slate-400 focus:outline-none focus:bg-white transition-colors duration-150 tabular-nums ${
                            fieldErrors.phone
                              ? 'border-red-400 focus:border-red-500'
                              : 'border-[#DFD5FA] focus:border-[#5423B8]'
                          }`}
                        />
                      </div>
                      <AnimatePresence initial={false}>
                        {fieldErrors.phone && (
                          <motion.p
                            initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                            className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600"
                            role="alert"
                          >
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{fieldErrors.phone}</span>
                          </motion.p>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Supabase Connection & SQL Setup Checklist */}
              {(!isSupabaseActive || schemaMissing) && (
                <div
                  data-testid="supabase-setup-banner"
                  className="rounded-xl bg-[#FAF8FF] border border-[#DFD5FA] px-3.5 py-3 text-xs text-[#1E1B4B] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5">
                      <Database className="w-4 h-4 text-[#5423B8] shrink-0 mt-0.5" />
                      <span className="font-semibold leading-relaxed">
                        {!isSupabaseActive
                          ? 'Connect your Supabase project to activate Gmail Sign-In'
                          : 'Database SQL setup required before Gmail Sign-In'}
                      </span>
                    </div>
                  </div>
                  <div className="ml-6 pt-2 border-t border-[#E5DCFA] space-y-1.5 text-[11px] text-slate-600 leading-relaxed">
                    <p>
                      Live status:{' '}
                      <span className="font-semibold text-[#1E1B4B]">
                        URL {supabaseStatus?.hasUrl ? 'Ready' : 'Missing'}
                      </span>{' '}
                      ·{' '}
                      <span className="font-semibold text-[#1E1B4B]">
                        Public Key {supabaseStatus?.hasKey ? 'Ready' : 'Missing'}
                      </span>
                      {isSupabaseActive && schemaMissing && (
                        <>
                          {' '}
                          ·{' '}
                          <span className="font-semibold text-red-700">SQL Tables Needed</span>
                        </>
                      )}
                    </p>
                    <p>
                      {!isSupabaseActive
                        ? 'Ensure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are enabled for Production in Vercel, click Redeploy, and run the SQL schema.'
                        : 'Your Vercel keys are connected, but the Flash Cloud tables are not created in Supabase yet.'}
                    </p>
                    {onOpenSetupGuide && (
                      <div className="pt-1">
                        <button
                          type="button"
                          data-testid="open-setup-guide-banner-button"
                          onClick={onOpenSetupGuide}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Database className="w-3.5 h-3.5" />
                          <span>Open Setup Guide & Copy SQL</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Auth / Duplicate Username / Account Not Found Error Banner */}
              <AnimatePresence initial={false}>
                {authError && (
                  <motion.div
                    initial={shouldReduceMotion ? false : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-3 text-xs font-medium text-red-700 space-y-2"
                    role="alert"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{authError}</span>
                    </div>
                    {authErrorDetail?.setupHint && (
                      <div className="ml-6 pt-2 border-t border-red-200/80 space-y-2 text-[11px] text-red-900/90">
                        <p className="leading-relaxed">{authErrorDetail.setupHint}</p>
                        {authErrorDetail.currentOrigin && (
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-mono tabular-nums text-[#1E1B4B] font-semibold">
                              {authErrorDetail.currentOrigin}
                            </span>
                            <button
                              type="button"
                              data-testid="copy-redirect-origin-button"
                              onClick={() => void handleCopyCurrentOrigin()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-red-200 text-[#5423B8] hover:bg-[#F7F4FF] font-semibold cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0"
                            >
                              {copiedOrigin ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy URL</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {authMode === 'login' && authError.toLowerCase().includes('create account') && (
                      <button
                        type="button"
                        onClick={() => switchMode('signup')}
                        className="ml-6 text-xs font-semibold text-[#5423B8] hover:underline cursor-pointer"
                      >
                        Switch to Create Account →
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Embedded Preview Iframe Notice -> Direct New-Tab Google OAuth Link */}
              {externalOAuthUrl && (
                <div
                  data-testid="iframe-oauth-banner"
                  className="rounded-xl bg-[#FAF8FF] border border-[#DFD5FA] px-3.5 py-3 text-xs text-[#1E1B4B] space-y-2.5"
                >
                  <p className="leading-relaxed">
                    Google Sign-In cannot load inside an embedded preview frame. Open Google Login in a
                    full tab (or test directly on your deployed Vercel domain).
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <a
                      href={externalOAuthUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <span>Open Gmail Login in New Tab</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href="?autostart=1"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DFD5FA] bg-white hover:bg-[#EFE9FE] text-[#5423B8] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <span>Preview Workspace Demo</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Primary Submit CTA */}
              <div className="pt-1">
                <motion.button
                  type="submit"
                  disabled={isSigningIn}
                  whileHover={shouldReduceMotion || isSigningIn ? undefined : { y: -1.5 }}
                  whileTap={shouldReduceMotion || isSigningIn ? undefined : { scale: 0.985 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className="group relative w-full flex items-center justify-between py-3.5 px-5 rounded-full bg-[#5423B8] hover:bg-[#44199C] disabled:opacity-60 text-white text-sm font-semibold shadow-[0_12px_28px_rgba(84,35,184,0.28)] transition-colors duration-150 cursor-pointer overflow-hidden whitespace-nowrap"
                >
                  <span
                    className="flash-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full"
                    aria-hidden="true"
                  />

                  <span className="relative z-10 flex items-center gap-3">
                    {isSigningIn ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>
                          {authMode === 'login'
                            ? 'Logging in with Gmail...'
                            : 'Creating account with Gmail...'}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0 shadow-sm">
                          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" aria-hidden="true">
                            <path
                              fill="#4285F4"
                              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                            />
                            <path
                              fill="#34A853"
                              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                            />
                          </svg>
                        </span>
                        <span>
                          {authMode === 'login' ? 'Log in with Gmail' : 'Create Account with Gmail'}
                        </span>
                      </>
                    )}
                  </span>

                  {!isSigningIn && (
                    <ArrowUpRight className="relative z-10 w-4 h-4 text-purple-200 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0" />
                  )}
                </motion.button>
              </div>

              {/* Clean Text Switch Prompt */}
              <div className="text-center text-xs text-slate-500">
                {authMode === 'login' ? (
                  <>
                    New to Flash Cloud?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="font-semibold text-[#5423B8] hover:underline cursor-pointer"
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold text-[#5423B8] hover:underline cursor-pointer"
                    >
                      Log in to existing account
                    </button>
                  </>
                )}
              </div>
            </form>

            {/* Footer Privacy, Setup Check & Helpline */}
            <div className="mt-7 pt-5 border-t border-slate-100 flex items-center justify-between gap-2.5 flex-wrap text-xs text-slate-500">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-[#5423B8] shrink-0" />
                <span>Private vault synced with your Gmail</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onOpenSetupGuide && (
                  <button
                    type="button"
                    data-testid="login-setup-guide-button"
                    onClick={onOpenSetupGuide}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-white hover:bg-[#FAF8FF] text-[#5423B8] text-xs font-semibold cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>Setup Check</span>
                  </button>
                )}
                {onOpenHelpline && (
                  <button
                    type="button"
                    data-testid="login-helpline-button"
                    onClick={onOpenHelpline}
                    title="Helpline · mail.flashcloud@gmail.com"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFEAFF] text-[#5423B8] text-xs font-semibold cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                  >
                    <LifeBuoy className="w-3.5 h-3.5" />
                    <span>Helpline</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </main>
    </div>
  );
}
