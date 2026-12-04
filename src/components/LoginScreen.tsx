import React, { useEffect, useRef, useState } from 'react';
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
  LifeBuoy,
  Copy,
  Check,
  Database,
  RotateCcw,
} from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { FlashCloudLogoIcon } from './BrandMark';
import { LanguageToggle, localizeValidationError, useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../theme/ThemeContext';
import { getSupabaseConfigStatus } from '../lib/supabase';
import {
  resolveCanonicalOAuthRedirect,
  validateLoginProfile,
  type FormattedSupabaseAuthError,
} from '../utils/cloudLogic';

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

type OrbitNodeKey = 'folders' | 'gallery' | 'locker';

const ORBIT_ORDER: OrbitNodeKey[] = ['folders', 'gallery', 'locker'];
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
  const { lang, t } = useLanguage();
  const { theme: activeTheme, isEcube, setTheme } = useTheme();
  const isSupabaseActive = supabaseStatus?.configured ?? supabaseConfigured;
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [focusedField, setFocusedField] = useState<'username' | 'phone' | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; phone?: string }>({});
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const [activeOrbit, setActiveOrbit] = useState<OrbitNodeKey>('folders');
  const orbitPauseUntilRef = useRef<number>(0);
  const shouldReduceMotion = useReducedMotion();
  const supabaseCfg = getSupabaseConfigStatus();
  const previewOAuthInfo =
    typeof window !== 'undefined'
      ? resolveCanonicalOAuthRedirect(window.location.origin, {
          publicSiteUrl: supabaseCfg.publicSiteUrl,
          vercelEnv: supabaseCfg.vercelEnv,
        })
      : { redirectTo: undefined, canonicalOrigin: '', isPreviewOrigin: false };

  useEffect(() => {
    if (shouldReduceMotion) return;
    const timer = window.setInterval(() => {
      if (Date.now() < orbitPauseUntilRef.current) return;
      setActiveOrbit((prev) => {
        const idx = ORBIT_ORDER.indexOf(prev);
        return ORBIT_ORDER[(idx + 1) % ORBIT_ORDER.length];
      });
    }, 3600);
    return () => window.clearInterval(timer);
  }, [shouldReduceMotion]);

  const selectOrbit = (next: OrbitNodeKey, pauseMs = 7500) => {
    setActiveOrbit(next);
    orbitPauseUntilRef.current = Date.now() + pauseMs;
  };

  const displayedUsernameError = localizeValidationError(lang, fieldErrors.username);
  const displayedPhoneError = localizeValidationError(lang, fieldErrors.phone);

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

  const renderThemePill = (compact = false) => (
    <div
      role="group"
      aria-label={t.themesLabel}
      className="inline-flex items-center gap-0.5 p-0.5 rounded-full border border-[#DFD5FA] bg-white/90 ecube:border-[#DCDCE6] ecube:bg-white shadow-xs"
    >
      <button
        type="button"
        data-testid={compact ? 'mobile-login-theme-flade-purple' : 'login-theme-flade-purple'}
        aria-pressed={activeTheme === 'flade-purple'}
        onClick={() => setTheme('flade-purple')}
        className={`inline-flex items-center gap-1.5 rounded-full font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1 text-[11px]'
        } ${
          activeTheme === 'flade-purple'
            ? 'bg-[#5423B8] text-white shadow-xs'
            : 'text-[#1E1B4B]/75 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
        }`}
      >
        <span
          className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#5423B8] to-[#C4B5FD] border border-white/40 ecube:border-[#0C0C14]/20 shrink-0"
          aria-hidden="true"
        />
        <span>{t.themeFladePurple}</span>
      </button>
      <button
        type="button"
        data-testid={compact ? 'mobile-login-theme-ecube' : 'login-theme-ecube'}
        aria-pressed={activeTheme === 'ecube'}
        onClick={() => setTheme('ecube')}
        className={`inline-flex items-center gap-1.5 rounded-full font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1 text-[11px]'
        } ${
          activeTheme === 'ecube'
            ? 'bg-[#EAEAF2] text-[#0C0C14] border border-[#0C0C14]/35 shadow-xs'
            : 'text-[#1E1B4B]/75 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
        }`}
      >
        <span
          className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#F4F4F8] to-[#0C0C14] border border-[#0C0C14]/35 shrink-0"
          aria-hidden="true"
        />
        <span>{t.themeEcube}</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-screen w-full bg-[#F6F2FF] ecube:bg-[#F3F3F7] text-[#1E1B4B] ecube:text-[#0C0C14] grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] overflow-x-hidden">
      {/* Left Brand Showcase Column (Desktop 1024px+) */}
      <section
        aria-label="Flash Cloud showcase"
        className="hidden lg:flex relative flex-col justify-between bg-gradient-to-br from-[#3D168E] via-[#5423B8] to-[#7442F6] ecube:bg-none ecube:bg-[#EAEAF2] ecube:border-r ecube:border-[#DCDCE6] text-white ecube:text-[#0C0C14] px-10 xl:px-14 py-9 overflow-hidden select-none"
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.12] ecube:opacity-[0.07]"
          style={{
            backgroundImage: isEcube
              ? 'radial-gradient(circle at 1px 1px, rgba(12,12,20,0.65) 1px, transparent 0)'
              : 'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.65) 1px, transparent 0)',
            backgroundSize: '28px 28px',
          }}
          aria-hidden="true"
        />
        <motion.div
          className="pointer-events-none absolute -top-28 -right-24 w-[28rem] h-[28rem] rounded-full bg-white/10 ecube:bg-white/60 blur-3xl"
          animate={
            shouldReduceMotion
              ? undefined
              : { scale: [1, 1.08, 1], opacity: [0.35, 0.55, 0.35] }
          }
          transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
          aria-hidden="true"
        />
        <motion.div
          className="pointer-events-none absolute -bottom-32 -left-24 w-[26rem] h-[26rem] rounded-full bg-[#2B0C6B]/60 ecube:bg-[#0C0C14]/[0.04] blur-3xl"
          animate={
            shouldReduceMotion
              ? undefined
              : { scale: [1, 1.1, 1], opacity: [0.45, 0.7, 0.45] }
          }
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
          aria-hidden="true"
        />

        {/* Top Brand Wordmark */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
          className="relative z-10 flex items-center gap-3.5"
        >
          <FlashCloudLogoIcon className="w-9 h-9 text-white ecube:text-[#0C0C14] shrink-0" />
          <div className="h-6 w-px bg-white/30 ecube:bg-[#0C0C14]/25" aria-hidden="true" />
          <span className="text-lg font-extrabold tracking-wide uppercase whitespace-nowrap ecube:text-[#0C0C14]">
            {t.brandName}
          </span>
        </motion.div>

        {/* Hero Headline, Value Subheadline & 3-Layer Vault Preview Stage */}
        <div className="relative z-10 my-auto py-6 max-w-xl">
          <motion.h1
            initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08, ease: EASE_OUT_EXPO }}
            className="text-3xl xl:text-[40px] font-extrabold leading-[1.16] tracking-tight text-white ecube:text-[#0C0C14] [text-wrap:balance]"
          >
            {t.loginHeroHeadline}
          </motion.h1>
          <motion.p
            initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.14, ease: EASE_OUT_EXPO }}
            className="mt-3.5 text-sm xl:text-[15px] text-purple-100/90 ecube:text-[#4A4A58] leading-relaxed max-w-lg"
          >
            {t.loginHeroSubheadline}
          </motion.p>

          {/* Interactive Vault Orbital Controls & Stage */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.18, ease: EASE_OUT_EXPO }}
            className="mt-7"
          >
            {/* Interactive 3-Node Orbital Selector */}
            <div
              role="tablist"
              aria-label="Vault preview showcase"
              data-testid="desktop-orbit-tabs"
              className="inline-flex items-center gap-1 p-1 rounded-full bg-white/12 border border-white/20 ecube:bg-white/75 ecube:border-[#DCDCE6] backdrop-blur-sm"
            >
              {(
                [
                  { id: 'folders', label: t.orbitFoldersTab, Icon: Folder },
                  { id: 'gallery', label: t.orbitGalleryTab, Icon: ImageIcon },
                  { id: 'locker', label: t.orbitLockerTab, Icon: Lock },
                ] as const
              ).map(({ id, label, Icon }) => {
                const isSelected = activeOrbit === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => selectOrbit(id)}
                    onMouseEnter={() => selectOrbit(id)}
                    className={`relative flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'text-[#43189C] ecube:text-[#0C0C14]'
                        : 'text-purple-100 hover:text-white ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="desktop-orbit-pill"
                        transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                        className="absolute inset-0 rounded-full bg-white ecube:bg-[#EAEAF2] ecube:ring-1 ecube:ring-[#0C0C14]/30 shadow-sm"
                        aria-hidden="true"
                      />
                    )}
                    <Icon className="w-3.5 h-3.5 relative z-10 shrink-0" />
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* 3-Position Interactive Orbital Flow Stage */}
            <div className="mt-5 relative h-[238px] w-full max-w-[520px]">
              {/* Dual Opposing Orbital Rings (GPU Transform Only) */}
              <motion.svg
                viewBox="0 0 420 220"
                fill="none"
                className="absolute inset-0 w-full h-full pointer-events-none opacity-45"
                animate={shouldReduceMotion ? undefined : { rotate: 360 }}
                transition={{ duration: 42, repeat: Infinity, ease: 'linear' }}
                aria-hidden="true"
              >
                <ellipse
                  cx="210"
                  cy="110"
                  rx="168"
                  ry="84"
                  stroke={isEcube ? 'rgba(12,12,20,0.22)' : 'rgba(255,255,255,0.45)'}
                  strokeWidth="1.2"
                  strokeDasharray="6 8"
                />
              </motion.svg>
              <motion.svg
                viewBox="0 0 420 220"
                fill="none"
                className="absolute inset-0 w-full h-full pointer-events-none opacity-30"
                animate={shouldReduceMotion ? undefined : { rotate: -360 }}
                transition={{ duration: 58, repeat: Infinity, ease: 'linear' }}
                aria-hidden="true"
              >
                <circle
                  cx="210"
                  cy="110"
                  r="96"
                  stroke={isEcube ? 'rgba(12,12,20,0.16)' : 'rgba(233,213,255,0.5)'}
                  strokeWidth="1"
                  strokeDasharray="3 7"
                />
              </motion.svg>

              {ORBIT_ORDER.map((nodeKey) => {
                const activeIdx = ORBIT_ORDER.indexOf(activeOrbit);
                const nodeIdx = ORBIT_ORDER.indexOf(nodeKey);
                const slot = (nodeIdx - activeIdx + ORBIT_ORDER.length) % ORBIT_ORDER.length;
                const isFront = slot === 0;

                const orbitPose =
                  slot === 0
                    ? { x: 112, y: 12, scale: 1, rotate: 0, opacity: 1, zIndex: 30 }
                    : slot === 1
                    ? { x: 288, y: 46, scale: 0.82, rotate: 5, opacity: 0.88, zIndex: 20 }
                    : { x: 0, y: 40, scale: 0.82, rotate: -5, opacity: 0.88, zIndex: 20 };

                return (
                  <motion.button
                    key={nodeKey}
                    type="button"
                    onClick={() => selectOrbit(nodeKey)}
                    aria-label={
                      nodeKey === 'folders'
                        ? t.loginStageMyFolders
                        : nodeKey === 'gallery'
                        ? t.loginStageGallery
                        : t.loginStageCloudUpload
                    }
                    initial={false}
                    animate={orbitPose}
                    whileHover={
                      shouldReduceMotion
                        ? undefined
                        : isFront
                        ? { y: 8 }
                        : { scale: 0.87, opacity: 1 }
                    }
                    transition={{ duration: 0.62, ease: EASE_OUT_EXPO }}
                    style={{ zIndex: orbitPose.zIndex }}
                    className={`absolute top-0 left-0 text-left w-[256px] rounded-2xl p-5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white ecube:focus-visible:ring-[#0C0C14] ${
                      isFront
                        ? 'bg-white text-[#1E1B4B] ecube:text-[#0C0C14] shadow-[0_26px_56px_rgba(17,4,52,0.38)] ecube:shadow-[0_22px_48px_rgba(12,12,20,0.14)] border border-white ecube:border-[#0C0C14]/20'
                        : 'bg-[#2B0E6E]/80 ecube:bg-[#F7F7FA]/95 text-white ecube:text-[#0C0C14] backdrop-blur-md border border-white/25 ecube:border-[#DCDCE6] shadow-[0_16px_36px_rgba(17,4,52,0.28)] ecube:shadow-[0_14px_32px_rgba(12,12,20,0.08)]'
                    }`}
                  >
                    {nodeKey === 'folders' && (
                      <>
                        <div className="flex items-center justify-between">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                              isFront
                                ? 'bg-[#F4EFFE] text-[#5423B8] ecube:bg-[#0C0C14]/10 ecube:text-[#0C0C14]'
                                : 'bg-white/15 text-white ecube:bg-[#E4E4EE] ecube:text-[#0C0C14]'
                            }`}
                          >
                            <Folder
                              className={`w-5 h-5 ${
                                isFront
                                  ? 'fill-[#6D38E8] text-[#5423B8] ecube:fill-[#0C0C14] ecube:text-[#0C0C14]'
                                  : 'text-white ecube:text-[#0C0C14]'
                              }`}
                            />
                          </div>
                          <span
                            className={`text-[11px] font-mono font-semibold tabular-nums ${
                              isFront ? 'text-[#5423B8] ecube:text-[#0C0C14]' : 'text-purple-200 ecube:text-[#4A4A58]'
                            }`}
                          >
                            SYNCED
                          </span>
                        </div>
                        <div className="mt-3.5">
                          <div className="text-sm font-bold">{t.loginStageMyFolders}</div>
                          <div
                            className={`mt-1 text-xs tabular-nums ${
                              isFront ? 'text-slate-500 ecube:text-[#4A4A58]' : 'text-purple-200/80 ecube:text-[#4A4A58]'
                            }`}
                          >
                            {t.loginStageSampleItems}
                          </div>
                        </div>
                        <div
                          className={`mt-3.5 h-1.5 w-full rounded-full overflow-hidden ${
                            isFront ? 'bg-[#EFE9FE] ecube:bg-[#0C0C14]/15' : 'bg-white/15 ecube:bg-[#0C0C14]/12'
                          }`}
                        >
                          <motion.div
                            className={`h-full rounded-full ${
                              isFront
                                ? 'bg-gradient-to-r from-[#5423B8] to-[#7C4DFF] ecube:bg-none ecube:bg-[#0C0C14]'
                                : 'bg-white/75 ecube:bg-[#0C0C14]/55'
                            }`}
                            initial={{ scaleX: 0.25, originX: 0 }}
                            animate={
                              shouldReduceMotion
                                ? { scaleX: 0.85 }
                                : isFront
                                ? { scaleX: [0.22, 0.92, 0.7, 0.92] }
                                : { scaleX: 0.55 }
                            }
                            transition={{
                              duration: isFront ? 2.6 : 0.4,
                              repeat: isFront && !shouldReduceMotion ? Infinity : 0,
                              ease: 'easeInOut',
                            }}
                          />
                        </div>
                        <div
                          className={`mt-3 pt-2.5 border-t flex items-center justify-between text-[11px] ${
                            isFront
                              ? 'border-slate-100 text-slate-500 ecube:border-[#E6E6EE] ecube:text-[#4A4A58]'
                              : 'border-white/15 text-purple-200/80 ecube:border-[#E6E6EE] ecube:text-[#4A4A58]'
                          }`}
                        >
                          <span>{t.loginStageSubfoldersHint}</span>
                          <ShieldCheck
                            className={`w-3.5 h-3.5 ${
                              isFront ? 'text-[#5423B8] ecube:text-[#0C0C14]' : 'text-purple-200 ecube:text-[#0C0C14]'
                            }`}
                          />
                        </div>
                      </>
                    )}

                    {nodeKey === 'gallery' && (
                      <>
                        <div className="flex items-center justify-between">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                              isFront
                                ? 'bg-[#F4EFFE] text-[#5423B8] ecube:bg-[#0C0C14]/10 ecube:text-[#0C0C14]'
                                : 'bg-white/15 text-white ecube:bg-[#E4E4EE] ecube:text-[#0C0C14]'
                            }`}
                          >
                            <ImageIcon className="w-5 h-5" />
                          </div>
                          <span
                            className={`text-[11px] font-mono font-semibold ${
                              isFront ? 'text-[#5423B8] ecube:text-[#0C0C14]' : 'text-purple-200 ecube:text-[#4A4A58]'
                            }`}
                          >
                            HD
                          </span>
                        </div>
                        <div className="mt-3.5">
                          <div className="text-sm font-bold">{t.loginStageGallery}</div>
                          <div
                            className={`mt-1 text-xs ${
                              isFront ? 'text-slate-500 ecube:text-[#4A4A58]' : 'text-purple-200/80 ecube:text-[#4A4A58]'
                            }`}
                          >
                            {t.loginStagePhotosVideos}
                          </div>
                        </div>
                        <div className="mt-3.5 grid grid-cols-3 gap-1.5">
                          {[0, 1, 2].map((tile) => (
                            <motion.div
                              key={tile}
                              animate={
                                shouldReduceMotion || !isFront
                                  ? { scale: 1, opacity: 1 }
                                  : { scale: [0.94, 1.03, 1], opacity: [0.75, 1, 0.85] }
                              }
                              transition={{
                                duration: 2.2,
                                delay: tile * 0.22,
                                repeat: isFront && !shouldReduceMotion ? Infinity : 0,
                                ease: 'easeInOut',
                              }}
                              className={`h-12 rounded-lg border ${
                                isFront
                                  ? tile === 0
                                    ? 'bg-gradient-to-br from-[#6D38E8] to-[#9B72FF] border-[#DFD5FA] ecube:from-[#0C0C14] ecube:to-[#2E2E42] ecube:border-[#0C0C14]/20'
                                    : tile === 1
                                    ? 'bg-gradient-to-br from-[#8B5CF6] to-[#C4B5FD] border-[#DFD5FA] ecube:from-[#26263A] ecube:to-[#52526B] ecube:border-[#0C0C14]/20'
                                    : 'bg-gradient-to-br from-[#5423B8] to-[#7C4DFF] border-[#DFD5FA] ecube:from-[#161624] ecube:to-[#3A3A50] ecube:border-[#0C0C14]/20'
                                  : 'bg-white/20 border-white/15 ecube:bg-[#E4E4EE] ecube:border-[#DCDCE6]'
                              }`}
                            />
                          ))}
                        </div>
                      </>
                    )}

                    {nodeKey === 'locker' && (
                      <>
                        <div className="flex items-center justify-between">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                              isFront
                                ? 'bg-[#F4EFFE] text-[#5423B8] ecube:bg-[#0C0C14]/10 ecube:text-[#0C0C14]'
                                : 'bg-white/15 text-white ecube:bg-[#E4E4EE] ecube:text-[#0C0C14]'
                            }`}
                          >
                            <Lock className="w-5 h-5" />
                          </div>
                          <span
                            className={`text-[10px] font-mono font-semibold tracking-wider ${
                              isFront ? 'text-[#5423B8] ecube:text-[#0C0C14]' : 'text-purple-200 ecube:text-[#4A4A58]'
                            }`}
                          >
                            {t.loginStagePinLabel}
                          </span>
                        </div>
                        <div className="mt-3.5">
                          <div className="text-sm font-bold">{t.loginStageCloudUpload}</div>
                          <div
                            className={`mt-1 text-xs ${
                              isFront ? 'text-slate-500 ecube:text-[#4A4A58]' : 'text-purple-200/80 ecube:text-[#4A4A58]'
                            }`}
                          >
                            {t.loginStagePrivateVault}
                          </div>
                        </div>
                        <div className="mt-4 flex items-center gap-2">
                          {[0, 1, 2, 3, 4, 5].map((dot) => (
                            <motion.span
                              key={dot}
                              animate={
                                shouldReduceMotion || !isFront
                                  ? { scale: 1, opacity: 1 }
                                  : { scale: [1, 1.38, 1], opacity: [0.45, 1, 0.45] }
                              }
                              transition={{
                                duration: 1.8,
                                delay: dot * 0.14,
                                repeat: isFront && !shouldReduceMotion ? Infinity : 0,
                                ease: 'easeInOut',
                              }}
                              className={`w-2.5 h-2.5 rounded-full ${
                                isFront ? 'bg-[#5423B8] ecube:bg-[#0C0C14]' : 'bg-white/75 ecube:bg-[#0C0C14]/55'
                              }`}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </motion.button>
                );
              })}
            </div>
          </motion.div>
        </div>

        {/* Bottom 3 Numbered Trust & Capability Highlights */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.26, ease: EASE_OUT_EXPO }}
          className="relative z-10 pt-5 border-t border-white/20 ecube:border-[#0C0C14]/15 grid grid-cols-3 gap-5"
        >
          <div className="pr-3">
            <h2 className="text-xs font-bold text-white ecube:text-[#0C0C14] tracking-tight">{t.highlight1Title}</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-purple-100/85 ecube:text-[#4A4A58]">
              {t.highlight1Desc}
            </p>
          </div>
          <div className="border-l border-white/20 ecube:border-[#0C0C14]/15 pl-4 pr-2">
            <h2 className="text-xs font-bold text-white ecube:text-[#0C0C14] tracking-tight">{t.highlight2Title}</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-purple-100/85 ecube:text-[#4A4A58]">
              {t.highlight2Desc}
            </p>
          </div>
          <div className="border-l border-white/20 ecube:border-[#0C0C14]/15 pl-4">
            <h2 className="text-xs font-bold text-white ecube:text-[#0C0C14] tracking-tight">{t.highlight3Title}</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-purple-100/85 ecube:text-[#4A4A58]">
              {t.highlight3Desc}
            </p>
          </div>
        </motion.div>

        <svg
          viewBox="0 0 600 72"
          fill="none"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 left-0 w-full h-14 opacity-15 ecube:opacity-35"
          aria-hidden="true"
        >
          <path
            d="M0 44C120 12 240 62 375 34C480 12 545 36 600 24V72H0V44Z"
            fill="#FFFFFF"
          />
        </svg>
      </section>

      {/* Right Interactive Sign-In Column */}
      <main className="relative flex flex-col justify-between min-h-screen bg-[#F6F2FF] ecube:bg-[#F3F3F7]">
        {/* Unified Purple Hero Header + Smooth Feature Strip for Mobile / Tablet (< 1024px) */}
        <header
          data-testid="mobile-orbital-showcase"
          className="lg:hidden bg-gradient-to-br from-[#3D168E] via-[#5423B8] to-[#7442F6] ecube:bg-none ecube:bg-[#EAEAF2] ecube:border-b ecube:border-[#DCDCE6] text-white ecube:text-[#0C0C14] rounded-b-[28px] sm:rounded-b-[32px] px-4 sm:px-8 pt-4 pb-6 shadow-[0_12px_30px_rgba(61,22,142,0.16)] ecube:shadow-[0_12px_30px_rgba(12,12,20,0.08)] shrink-0"
        >
          <div className="max-w-[520px] mx-auto">
            {/* Top Brand Row */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2.5 shrink-0">
                <FlashCloudLogoIcon className="w-7 h-7 text-white ecube:text-[#0C0C14] shrink-0" />
                <div className="h-5 w-px bg-white/35 ecube:bg-[#0C0C14]/25 shrink-0" aria-hidden="true" />
                <span className="text-base font-extrabold tracking-wide uppercase whitespace-nowrap ecube:text-[#0C0C14]">
                  {t.brandName}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {renderThemePill(true)}
                <LanguageToggle variant={isEcube ? 'light' : 'onPurple'} />
              </div>
            </div>

            {/* Clean Headline */}
            <h1 className="mt-4 text-lg sm:text-xl font-extrabold tracking-tight leading-snug text-white ecube:text-[#0C0C14] [text-wrap:balance]">
              {t.loginHeroHeadline}
            </h1>

            {/* Segmented Feature Tabs */}
            <div
              role="tablist"
              aria-label="Vault features"
              className="mt-3.5 grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/10 border border-white/15 ecube:bg-white/75 ecube:border-[#DCDCE6]"
            >
              {(
                [
                  { id: 'folders', label: t.orbitFoldersTab, Icon: Folder },
                  { id: 'gallery', label: t.orbitGalleryTab, Icon: ImageIcon },
                  { id: 'locker', label: t.orbitLockerTab, Icon: Lock },
                ] as const
              ).map(({ id, label, Icon }) => {
                const isSelected = activeOrbit === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => selectOrbit(id)}
                    className={`relative min-h-[38px] px-2 py-1.5 rounded-lg flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'text-[#43189C] ecube:text-[#0C0C14]'
                        : 'text-purple-100 hover:text-white ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="mobile-orbit-indicator"
                        transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                        className="absolute inset-0 rounded-lg bg-white ecube:bg-[#EAEAF2] ecube:ring-1 ecube:ring-[#0C0C14]/30 shadow-sm"
                        aria-hidden="true"
                      />
                    )}
                    <Icon className="w-3.5 h-3.5 relative z-10 shrink-0" />
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Calm Translucent Feature Strip (Subtle Slide-Fade Only, Zero Jitter) */}
            <div className="mt-2.5 overflow-hidden rounded-2xl bg-white/12 ecube:bg-white border border-white/20 ecube:border-[#DCDCE6] backdrop-blur-sm px-3.5 py-3 min-h-[68px] flex items-center">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`mobile-${activeOrbit}-${lang}`}
                  initial={shouldReduceMotion ? false : { opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={shouldReduceMotion ? undefined : { opacity: 0, x: -14 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="w-full"
                >
                  {activeOrbit === 'folders' && (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-white/18 ecube:bg-[#EAEAF2] text-white ecube:text-[#0C0C14] flex items-center justify-center shrink-0">
                          <Folder className="w-4 h-4 fill-white/85 text-white ecube:fill-[#0C0C14] ecube:text-[#0C0C14]" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-white ecube:text-[#0C0C14] truncate">
                            {t.loginStageMyFolders}
                          </div>
                          <div className="text-[11px] text-purple-100/85 ecube:text-[#4A4A58] truncate tabular-nums">
                            {t.loginStageSampleItems}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono font-semibold text-purple-100 ecube:text-[#0C0C14] tracking-wider shrink-0">
                        SYNCED
                      </span>
                    </div>
                  )}

                  {activeOrbit === 'gallery' && (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-white/18 ecube:bg-[#EAEAF2] text-white ecube:text-[#0C0C14] flex items-center justify-center shrink-0">
                          <ImageIcon className="w-4 h-4 text-white ecube:text-[#0C0C14]" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-white ecube:text-[#0C0C14] truncate">
                            {t.loginStageGallery}
                          </div>
                          <div className="text-[11px] text-purple-100/85 ecube:text-[#4A4A58] truncate">
                            {t.loginStagePhotosVideos} · HD
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                        <span className="w-6 h-7 rounded-md bg-white/30 border border-white/35 ecube:bg-[#0C0C14]/85 ecube:border-[#0C0C14]" />
                        <span className="w-6 h-7 rounded-md bg-white/22 border border-white/30 ecube:bg-[#4A4A58]/70 ecube:border-[#0C0C14]/40" />
                        <span className="w-6 h-7 rounded-md bg-white/15 border border-white/25 ecube:bg-[#DCDCE6] ecube:border-[#0C0C14]/25" />
                      </div>
                    </div>
                  )}

                  {activeOrbit === 'locker' && (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-white/18 ecube:bg-[#EAEAF2] text-white ecube:text-[#0C0C14] flex items-center justify-center shrink-0">
                          <Lock className="w-4 h-4 text-white ecube:text-[#0C0C14]" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-white ecube:text-[#0C0C14] truncate">
                            {t.loginStageCloudUpload}
                          </div>
                          <div className="text-[11px] text-purple-100/85 ecube:text-[#4A4A58] truncate">
                            {t.loginStagePrivateVault}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                        {[0, 1, 2, 3, 4, 5].map((dot) => (
                          <span key={dot} className="w-2 h-2 rounded-full bg-white/85 ecube:bg-[#0C0C14]" />
                        ))}
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Desktop Top-Right Theme & Language Switchers */}
        <div className="hidden lg:flex items-center justify-end gap-2.5 px-8 pt-6">
          {renderThemePill(false)}
          <LanguageToggle variant="light" />
        </div>

        {/* Centered Elevated Login Card */}
        <div className="flex-1 flex flex-col items-center justify-center px-4 py-6 sm:px-8 sm:py-8 lg:px-10 xl:px-14">
          <motion.div
            initial={shouldReduceMotion ? false : 'hidden'}
            animate="visible"
            variants={{
              hidden: { opacity: 0, y: 12 },
              visible: {
                opacity: 1,
                y: 0,
                transition: {
                  duration: 0.36,
                  ease: EASE_OUT_EXPO,
                  staggerChildren: 0.04,
                },
              },
            }}
            className="w-full max-w-[448px] bg-white ecube:bg-white rounded-3xl border border-[#E5DCFA] ecube:border-[#DCDCE6] p-6 sm:p-8 lg:p-9 shadow-[0_20px_54px_rgba(84,35,184,0.09)] ecube:shadow-[0_20px_54px_rgba(12,12,20,0.09)]"
          >
            {/* Segmented Switcher: Log In vs Create Account */}
            <motion.div
              variants={{
                hidden: { opacity: 0, y: 10 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT_EXPO } },
              }}
              role="tablist"
              aria-label="Account access mode"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3EEFE] ecube:bg-[#E7E7EF] border border-[#E5DCFA] ecube:border-[#D2D2DE]"
            >
              {(
                [
                  { id: 'login', label: t.loginTab },
                  { id: 'signup', label: t.signupTab },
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
                        ? 'text-[#5423B8] ecube:text-[#0C0C14]'
                        : 'text-slate-600 hover:text-[#1E1B4B] ecube:text-[#4A4A58] ecube:hover:text-[#0C0C14]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="auth-mode-indicator"
                        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                        className="absolute inset-0 rounded-lg bg-white ecube:ring-1 ecube:ring-[#0C0C14]/30 shadow-[0_2px_8px_rgba(84,35,184,0.1)]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </motion.div>

            {/* Heading & Clear Reassuring Subtitle */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${authMode}-${lang}`}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className="mt-6"
              >
                <h2 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#1E1B4B] ecube:text-[#0C0C14] [text-wrap:balance]">
                  {authMode === 'login' ? t.welcomeBack : t.createAccountTitle}
                </h2>
                <p className="mt-1.5 text-xs sm:text-[13px] text-slate-600 ecube:text-[#4A4A58] leading-relaxed">
                  {authMode === 'login' ? t.welcomeBackSub : t.createAccountSub}
                </p>
              </motion.div>
            </AnimatePresence>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
              {/* Signup Fields Only When Creating New Account */}
              <AnimatePresence mode="wait" initial={false}>
                {authMode === 'signup' && (
                  <motion.div
                    key="signup-panel"
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="space-y-4"
                  >
                    {/* Username Field */}
                    <div>
                      <label
                        htmlFor="login-username"
                        className="block text-xs font-semibold text-[#1E1B4B] ecube:text-[#0C0C14] mb-1.5"
                      >
                        {t.usernameLabel}
                      </label>
                      <div
                        className={`relative rounded-xl transition-shadow duration-150 ${
                          focusedField === 'username'
                            ? isEcube
                              ? 'shadow-[0_0_0_3px_rgba(12,12,20,0.10)]'
                              : 'shadow-[0_0_0_3px_rgba(84,35,184,0.14)]'
                            : ''
                        }`}
                      >
                        <UserIcon
                          className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors duration-150 ${
                            focusedField === 'username'
                              ? 'text-[#5423B8] ecube:text-[#0C0C14]'
                              : 'text-[#7C4DFF] ecube:text-[#4A4A58]'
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
                          placeholder={t.usernamePlaceholder}
                          maxLength={60}
                          autoComplete="username"
                          className={`w-full pl-10 pr-4 py-2.5 rounded-xl border bg-[#FAF8FF] ecube:bg-[#F7F7FA] text-sm text-[#1E1B4B] ecube:text-[#0C0C14] placeholder:text-slate-400 ecube:placeholder:text-[#4A4A58]/70 focus:outline-none focus:bg-white ecube:focus:bg-white transition-colors duration-150 ${
                            displayedUsernameError
                              ? 'border-red-400 focus:border-red-500'
                              : 'border-[#DFD5FA] focus:border-[#5423B8] ecube:border-[#DCDCE6] ecube:focus:border-[#0C0C14]'
                          }`}
                        />
                      </div>
                      <AnimatePresence initial={false}>
                        {displayedUsernameError ? (
                          <motion.p
                            initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                            className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600 ecube:text-[#0C0C14]"
                            role="alert"
                          >
                            <AlertCircle className="w-3.5 h-3.5 ecube:text-red-600 shrink-0" />
                            <span>{displayedUsernameError}</span>
                          </motion.p>
                        ) : (
                          <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 ecube:text-[#4A4A58]">
                            <Lock className="w-3 h-3 text-[#5423B8] ecube:text-[#0C0C14] shrink-0" />
                            <span>{t.usernameClaimGuarantee}</span>
                          </p>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Phone Number Field */}
                    <div>
                      <label
                        htmlFor="login-phone"
                        className="block text-xs font-semibold text-[#1E1B4B] ecube:text-[#0C0C14] mb-1.5"
                      >
                        {t.phoneLabel}
                      </label>
                      <div
                        className={`relative rounded-xl transition-shadow duration-150 ${
                          focusedField === 'phone'
                            ? isEcube
                              ? 'shadow-[0_0_0_3px_rgba(12,12,20,0.10)]'
                              : 'shadow-[0_0_0_3px_rgba(84,35,184,0.14)]'
                            : ''
                        }`}
                      >
                        <Phone
                          className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors duration-150 ${
                            focusedField === 'phone'
                              ? 'text-[#5423B8] ecube:text-[#0C0C14]'
                              : 'text-[#7C4DFF] ecube:text-[#4A4A58]'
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
                          placeholder={t.phonePlaceholder}
                          maxLength={30}
                          autoComplete="tel"
                          className={`w-full pl-10 pr-4 py-2.5 rounded-xl border bg-[#FAF8FF] ecube:bg-[#F7F7FA] text-sm text-[#1E1B4B] ecube:text-[#0C0C14] placeholder:text-slate-400 ecube:placeholder:text-[#4A4A58]/70 focus:outline-none focus:bg-white ecube:focus:bg-white transition-colors duration-150 tabular-nums ${
                            displayedPhoneError
                              ? 'border-red-400 focus:border-red-500'
                              : 'border-[#DFD5FA] focus:border-[#5423B8] ecube:border-[#DCDCE6] ecube:focus:border-[#0C0C14]'
                          }`}
                        />
                      </div>
                      <AnimatePresence initial={false}>
                        {displayedPhoneError && (
                          <motion.p
                            initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                            className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600 ecube:text-[#0C0C14]"
                            role="alert"
                          >
                            <AlertCircle className="w-3.5 h-3.5 ecube:text-red-600 shrink-0" />
                            <span>{displayedPhoneError}</span>
                          </motion.p>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Conditional Supabase Connection Alert (Shown only when keys or SQL missing) */}
              {(!isSupabaseActive || schemaMissing) && (
                <div
                  data-testid="supabase-setup-banner"
                  className="rounded-xl bg-[#FAF8FF] border border-[#DFD5FA] text-[#1E1B4B] ecube:bg-[#F7F7FA] ecube:border-[#DCDCE6] ecube:text-[#0C0C14] px-3.5 py-3 text-xs space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <Database className="w-4 h-4 text-[#5423B8] ecube:text-[#0C0C14] shrink-0 mt-0.5" />
                    <span className="font-semibold leading-relaxed">
                      {!isSupabaseActive ? t.setupKeysMissingShort : t.setupSqlMissingShort}
                    </span>
                  </div>
                  {onOpenSetupGuide && (
                    <div className="ml-6">
                      <button
                        type="button"
                        data-testid="open-setup-guide-banner-button"
                        onClick={onOpenSetupGuide}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border-[1.5px] ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <Database className="w-3.5 h-3.5" />
                        <span>{t.setupGuideButton}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Vercel Preview Origin Notice */}
              {previewOAuthInfo.isPreviewOrigin && (
                <div
                  data-testid="vercel-preview-oauth-banner"
                  className="rounded-xl bg-amber-50 border border-amber-200 text-amber-950 ecube:bg-amber-50 ecube:border-amber-600/35 ecube:text-[#0C0C14] px-3.5 py-2.5 text-xs space-y-2"
                >
                  <p className="leading-relaxed">{t.previewOauthNotice}</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <a
                      href={previewOAuthInfo.canonicalOrigin}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-900 hover:bg-amber-950 text-white ecube:bg-amber-100 ecube:hover:bg-amber-200 ecube:border ecube:border-amber-700/35 ecube:text-[#0C0C14] text-[11px] font-semibold transition-colors whitespace-nowrap"
                    >
                      <span>{t.openMainSiteBtn}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </a>
                    {onOpenSetupGuide && (
                      <button
                        type="button"
                        onClick={onOpenSetupGuide}
                        className="text-[11px] font-semibold text-[#5423B8] ecube:text-[#0C0C14] hover:underline cursor-pointer"
                      >
                        {t.vercelRedirectHelpBtn}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Auth Error Banner */}
              <AnimatePresence initial={false}>
                {authError && (
                  <motion.div
                    initial={shouldReduceMotion ? false : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="rounded-xl bg-red-50 border border-red-200 text-red-700 ecube:bg-red-50 ecube:border-red-600/35 ecube:text-[#0C0C14] px-3.5 py-3 text-xs font-medium space-y-2"
                    role="alert"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{authError}</span>
                    </div>
                    {authErrorDetail?.setupHint && (
                      <div className="ml-6 pt-2 border-t border-red-200/80 ecube:border-red-600/20 space-y-2 text-[11px] text-red-900/90 ecube:text-[#4A4A58]">
                        <p className="leading-relaxed">{authErrorDetail.setupHint}</p>
                        {onOpenSetupGuide &&
                          (authErrorDetail.code === 'supabase/rls-policy-error' ||
                            authErrorDetail.code === 'supabase/schema-missing' ||
                            authErrorDetail.code === 'supabase/missing-config') && (
                            <button
                              type="button"
                              data-testid="error-open-setup-guide-button"
                              onClick={onOpenSetupGuide}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border-[1.5px] ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                            >
                              <Database className="w-3.5 h-3.5" />
                              <span>{t.setupGuideButton}</span>
                            </button>
                          )}
                        {authErrorDetail.currentOrigin && (
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-mono tabular-nums text-[#1E1B4B] ecube:text-[#0C0C14] font-semibold">
                              {authErrorDetail.currentOrigin}
                            </span>
                            <button
                              type="button"
                              data-testid="copy-redirect-origin-button"
                              onClick={() => void handleCopyCurrentOrigin()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-red-200 text-[#5423B8] hover:bg-[#F7F4FF] ecube:bg-white ecube:border-red-600/35 ecube:text-[#0C0C14] ecube:hover:bg-red-100/60 font-semibold cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0"
                            >
                              {copiedOrigin ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  <span>{t.copied}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>{t.copyUrlButton}</span>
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
                        className="ml-6 text-xs font-semibold text-[#5423B8] ecube:text-[#0C0C14] hover:underline cursor-pointer"
                      >
                        {t.switchToCreateAccountArrow}
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Embedded Preview Iframe Fallback -> New-Tab Gmail OAuth */}
              {externalOAuthUrl && (
                <div
                  data-testid="iframe-oauth-banner"
                  className="rounded-xl bg-[#FAF8FF] border border-[#DFD5FA] text-[#1E1B4B] ecube:bg-[#F7F7FA] ecube:border-[#DCDCE6] ecube:text-[#0C0C14] px-3.5 py-3 text-xs space-y-2.5"
                >
                  <p className="leading-relaxed">{t.iframeNotice}</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <a
                      href={externalOAuthUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5423B8] hover:bg-[#44199C] text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border-[1.5px] ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <span>{t.openGmailNewTab}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href="?autostart=1"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DFD5FA] bg-white hover:bg-[#EFE9FE] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-white ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <span>{t.previewWorkspaceDemo}</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Primary Gmail CTA */}
              <div className="pt-1">
                <motion.button
                  type="submit"
                  disabled={isSigningIn}
                  whileHover={shouldReduceMotion || isSigningIn ? undefined : { y: -1.5 }}
                  whileTap={shouldReduceMotion || isSigningIn ? undefined : { scale: 0.985 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className="group relative w-full flex items-center justify-between py-3.5 px-5 rounded-full bg-[#5423B8] hover:bg-[#44199C] disabled:opacity-60 text-white ecube:bg-[#EAEAF2] ecube:hover:bg-[#DDDDE8] ecube:border-[1.5px] ecube:border-[#0C0C14] ecube:text-[#0C0C14] text-sm font-semibold shadow-[0_12px_28px_rgba(84,35,184,0.24)] ecube:shadow-[0_6px_18px_rgba(12,12,20,0.08)] transition-colors duration-150 cursor-pointer overflow-hidden whitespace-nowrap"
                >
                  <span
                    className="flash-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/20 ecube:via-[#0C0C14]/10 to-transparent -translate-x-full"
                    aria-hidden="true"
                  />

                  <span className="relative z-10 flex items-center gap-3">
                    {isSigningIn ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>
                          {authMode === 'login' ? t.signingInGmail : t.creatingAccountGmail}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="w-6 h-6 rounded-full bg-white ecube:bg-white ecube:border ecube:border-[#DCDCE6] flex items-center justify-center shrink-0 shadow-sm">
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
                          {authMode === 'login' ? t.signInWithGmail : t.createAccountWithGmail}
                        </span>
                      </>
                    )}
                  </span>

                  {!isSigningIn && (
                    <ArrowUpRight className="relative z-10 w-4 h-4 text-purple-200 ecube:text-[#0C0C14] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0" />
                  )}
                </motion.button>
              </div>

              {/* Clean Text Switch Prompt */}
              <div className="text-center text-xs text-slate-500 ecube:text-[#4A4A58] pt-0.5">
                {authMode === 'login' ? (
                  <>
                    {t.newHerePrompt}{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="font-semibold text-[#5423B8] ecube:text-[#0C0C14] hover:underline cursor-pointer"
                    >
                      {t.createAccountLink}
                    </button>
                  </>
                ) : (
                  <>
                    {t.alreadyHaveAccountPrompt}{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold text-[#5423B8] ecube:text-[#0C0C14] hover:underline cursor-pointer"
                    >
                      {t.loginLink}
                    </button>
                  </>
                )}
              </div>
            </form>

            {/* Clear Trust & Safety Assurances Inside Card (Staggered Reveal) */}
            <motion.div
              variants={{
                hidden: { opacity: 0 },
                visible: {
                  opacity: 1,
                  transition: { staggerChildren: 0.06, delayChildren: 0.08 },
                },
              }}
              className="mt-6 pt-5 border-t border-slate-100 ecube:border-[#E6E6EE] space-y-2.5 text-xs text-slate-600 ecube:text-[#4A4A58]"
            >
              {[
                { Icon: ShieldCheck, text: t.trustRow1Title },
                { Icon: Lock, text: t.trustRow2Title },
                { Icon: RotateCcw, text: t.trustRow3Title },
              ].map(({ Icon, text }, idx) => (
                <motion.div
                  key={idx}
                  variants={{
                    hidden: { opacity: 0, x: -6 },
                    visible: {
                      opacity: 1,
                      x: 0,
                      transition: { duration: 0.28, ease: EASE_OUT_EXPO },
                    },
                  }}
                  className="flex items-start gap-2.5"
                >
                  <Icon className="w-4 h-4 text-[#5423B8] ecube:text-[#0C0C14] shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{text}</span>
                </motion.div>
              ))}
            </motion.div>

            {/* Minimal Footer Privacy, Redirect Helper & Helpline */}
            <motion.div
              variants={{
                hidden: { opacity: 0, y: 6 },
                visible: { opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT_EXPO } },
              }}
              className="mt-5 pt-4 border-t border-slate-100 ecube:border-[#E6E6EE] flex items-center justify-between gap-2.5 flex-wrap text-xs text-slate-500 ecube:text-[#4A4A58]"
            >
              <div className="min-w-0 flex flex-col gap-1">
                <span className="font-medium">{t.privateVaultSynced}</span>
                {onOpenSetupGuide && (
                  <button
                    type="button"
                    data-testid="login-redirect-fix-button"
                    onClick={onOpenSetupGuide}
                    className="self-start text-[11px] font-semibold text-[#5423B8] ecube:text-[#0C0C14] hover:underline cursor-pointer"
                  >
                    {t.vercelRedirectHelpBtn}
                  </button>
                )}
              </div>
              {onOpenHelpline && (
                <motion.button
                  type="button"
                  data-testid="login-helpline-button"
                  onClick={onOpenHelpline}
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                  title="Helpline · mail.flashcloud@gmail.com"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DFD5FA] bg-[#FAF8FF] hover:bg-[#EFEAFF] text-[#5423B8] ecube:border-[#DCDCE6] ecube:bg-[#F7F7FA] ecube:hover:bg-[#EAEAF2] ecube:text-[#0C0C14] text-xs font-semibold cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                >
                  <LifeBuoy className="w-3.5 h-3.5" />
                  <span>{t.helpline}</span>
                </motion.button>
              )}
            </motion.div>
          </motion.div>

          {/* Compact 3-Highlight Strip on Mobile / Tablet (< 1024px) */}
          <div className="lg:hidden mt-6 w-full max-w-[448px] grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#E5DCFA] ecube:border-[#DCDCE6]">
            <div>
              <h3 className="text-xs font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">{t.highlight1Title}</h3>
              <p className="mt-0.5 text-[11px] text-slate-600 ecube:text-[#4A4A58] leading-relaxed">
                {t.highlight1Desc}
              </p>
            </div>
            <div>
              <h3 className="text-xs font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">{t.highlight2Title}</h3>
              <p className="mt-0.5 text-[11px] text-slate-600 ecube:text-[#4A4A58] leading-relaxed">
                {t.highlight2Desc}
              </p>
            </div>
            <div>
              <h3 className="text-xs font-bold text-[#1E1B4B] ecube:text-[#0C0C14]">{t.highlight3Title}</h3>
              <p className="mt-0.5 text-[11px] text-slate-600 ecube:text-[#4A4A58] leading-relaxed">
                {t.highlight3Desc}
              </p>
            </div>
          </div>
        </div>

        {/* Keep bottom spacing balanced on desktop */}
        <div className="hidden lg:block h-4" aria-hidden="true" />
      </main>
    </div>
  );
}
