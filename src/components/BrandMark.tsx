import React, { useId } from 'react';
import { useTheme } from '../theme/ThemeContext';

export function FlashCloudLogoIcon({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M11.5 26C7.35786 26 4 22.6421 4 18.5C4 14.7907 6.69334 11.7115 10.2289 11.1066C11.4408 6.99395 15.2422 4 19.75 4C25.2448 4 29.7 8.45517 29.7 13.95C29.7 14.1223 29.6956 14.2935 29.687 14.4637C32.7285 15.1613 35 17.8825 35 21.135C35 24.9264 31.9264 26 28.135 26H11.5Z"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path
        d="M21 10.5L15.5 18H20L18.5 24.5L24.5 16.5H19.8L21 10.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function CloudUploadMark({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M14 32H11.5C7.36 32 4 28.64 4 24.5C4 20.69 6.84 17.54 10.52 17.06C11.96 11.83 16.76 8 22.5 8C29.4 8 35 13.6 35 20.5C35 20.76 34.99 21.02 34.98 21.28C38.45 22.02 41 25.1 41 28.8C41 30.8 40.1 32 37.2 32H31"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24 35V20M24 20L18.5 25.5M24 20L29.5 25.5"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SidebarTopWave() {
  const gradId = useId().replace(/:/g, '');
  const { isEcube } = useTheme();
  return (
    <svg
      viewBox="0 0 240 86"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden="true"
    >
      {!isEcube && (
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="240" y2="80" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6D38E8" />
            <stop offset="55%" stopColor="#5B27C9" />
            <stop offset="100%" stopColor="#7C4DFF" />
          </linearGradient>
        </defs>
      )}
      <path
        d="M0 0H240V64C198 78 158 58 112 64C66 70 34 86 0 74V0Z"
        fill={isEcube ? '#E2E2EC' : `url(#${gradId})`}
      />
      <path
        d="M0 58C42 74 88 50 138 56C188 62 214 70 240 54V74C202 86 156 68 112 72C68 76 32 88 0 78V58Z"
        fill={isEcube ? '#C8C8D9' : '#A78BFA'}
        fillOpacity={isEcube ? '0.6' : '0.35'}
      />
    </svg>
  );
}

export function SidebarBottomWave() {
  const { isEcube } = useTheme();
  return (
    <svg
      viewBox="0 0 240 70"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      className="absolute bottom-0 left-0 w-full h-16 pointer-events-none"
      aria-hidden="true"
    >
      <path
        d="M0 44C45 24 85 52 135 46C185 40 212 18 240 28V70H0V44Z"
        fill={isEcube ? '#DCDCE8' : '#A78BFA'}
        fillOpacity={isEcube ? '0.55' : '0.28'}
      />
      <path
        d="M0 54C55 38 110 62 165 46C205 34 224 14 240 16V70H0V54Z"
        fill={isEcube ? '#CBCBDA' : '#7C3AED'}
        fillOpacity={isEcube ? '0.72' : '0.45'}
      />
    </svg>
  );
}

export function CornerUploadWave() {
  const { isEcube } = useTheme();
  return (
    <svg
      viewBox="0 0 260 170"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      className="w-full h-full pointer-events-none"
      aria-hidden="true"
    >
      <path
        d="M20 170C75 135 125 142 175 110C215 84 235 42 260 12V170H20Z"
        fill={isEcube ? '#DDDDE9' : '#DDD6FE'}
        fillOpacity={isEcube ? '0.75' : '0.55'}
      />
      <path
        d="M72 170C125 148 165 138 205 104C235 78 248 56 260 36V170H72Z"
        fill={isEcube ? '#CBCBDA' : '#C4B5FD'}
        fillOpacity={isEcube ? '0.92' : '0.65'}
      />
    </svg>
  );
}

export type VerifiedBadgeSize = 'xs' | 'sm' | 'md' | 'lg';

const VERIFIED_BADGE_INLINE_SIZE_CLASS: Record<VerifiedBadgeSize, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-[18px] h-[18px]',
  lg: 'w-5 h-5',
};

const VERIFIED_BADGE_OVERLAY_SIZE_CLASS: Record<VerifiedBadgeSize, string> = {
  xs: 'w-3.5 h-3.5 -bottom-0.5 -right-0.5',
  sm: 'w-4 h-4 -bottom-0.5 -right-0.5',
  md: 'w-5 h-5 -bottom-0.5 -right-0.5',
  lg: 'w-5 h-5 -bottom-0.5 -right-0.5',
};

export function AdminVerifiedBadge({
  size = 'sm',
  inline = true,
  ringClassName = 'ring-white',
  title = 'Verified Admin',
  className = '',
  testId,
}: {
  size?: VerifiedBadgeSize;
  inline?: boolean;
  ringClassName?: string;
  title?: string;
  className?: string;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      title={title}
      aria-label={title}
      className={
        inline
          ? `inline-flex items-center justify-center shrink-0 align-middle select-none pointer-events-none ${VERIFIED_BADGE_INLINE_SIZE_CLASS[size]} ${className}`
          : `absolute inline-flex items-center justify-center rounded-full ring-2 ${ringClassName} bg-white pointer-events-none select-none shadow-xs ${VERIFIED_BADGE_OVERLAY_SIZE_CLASS[size]} ${className}`
      }
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        aria-hidden="true"
      >
        <path
          d="M12 1.75L14.62 3.38L17.68 3.22L18.92 6.02L21.48 7.66L20.92 10.67L22.25 13.43L20.12 15.65L19.72 18.69L16.74 19.35L14.63 21.58L12 20.43L9.37 21.58L7.26 19.35L4.28 18.69L3.88 15.65L1.75 13.43L3.08 10.67L2.52 7.66L5.08 6.02L6.32 3.22L9.38 3.38L12 1.75Z"
          fill="#1D9BF0"
        />
        <path
          d="M8.6 12.25L10.85 14.5L15.6 9.75"
          stroke="#FFFFFF"
          strokeWidth="2.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
