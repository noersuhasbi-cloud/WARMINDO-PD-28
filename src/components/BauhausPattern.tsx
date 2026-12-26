import { useId } from 'react';

interface BauhausPatternProps {
  /** Opacity class controlling visibility (6%-10% for main canvas, 15%-22% for headers) */
  opacityClass?: string;
  className?: string;
}

/**
 * Bauhaus / Swiss geometric repeating SVG tile:
 * quarter circles, semicircles, and full circles styled in the Warkop PD 28
 * Warmindo yellow-to-maroon gradient palette.
 */
export function BauhausPatternSvg({
  opacityClass = 'opacity-[0.08]',
  className = '',
}: BauhausPatternProps) {
  const uid = useId().replace(/:/g, '');
  const patId = `warmindo-bauhaus-${uid}`;
  const gradGoldId = `warmindo-gold-${uid}`;
  const gradRedId = `warmindo-red-${uid}`;
  const gradWarmId = `warmindo-warm-${uid}`;

  return (
    <svg
      aria-hidden="true"
      className={`pointer-events-none select-none ${opacityClass} ${className}`}
      width="100%"
      height="100%"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={gradGoldId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F6D463" />
          <stop offset="100%" stopColor="#EFC24B" />
        </linearGradient>
        <linearGradient id={gradRedId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#C61D2C" />
          <stop offset="100%" stopColor="#89212A" />
        </linearGradient>
        <linearGradient id={gradWarmId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F6D463" />
          <stop offset="52%" stopColor="#C61D2C" />
          <stop offset="100%" stopColor="#6B1A22" />
        </linearGradient>
        <pattern
          id={patId}
          width="160"
          height="160"
          patternUnits="userSpaceOnUse"
        >
          {/* Quarter circle — top-left */}
          <path d="M0,0 L80,0 A80,80 0 0,1 0,80 Z" fill={`url(#${gradGoldId})`} />
          {/* Full circle — top-right */}
          <circle cx="120" cy="40" r="28" fill={`url(#${gradRedId})`} />
          <circle cx="120" cy="40" r="10" fill="#2B0C10" />
          {/* Semicircle — bottom-left */}
          <path d="M0,160 A40,40 0 0,1 80,160 Z" fill={`url(#${gradWarmId})`} />
          {/* Quarter circle — bottom-left corner accent */}
          <path d="M80,80 L80,160 A80,80 0 0,1 0,80 Z" fill="#EFC24B" opacity="0.45" />
          {/* Quarter circle — bottom-right */}
          <path d="M160,80 L160,160 L80,160 A80,80 0 0,1 160,80 Z" fill={`url(#${gradRedId})`} opacity="0.85" />
          {/* Small geometric dot accent */}
          <circle cx="80" cy="80" r="9" fill="#6B1A22" />
          <circle cx="38" cy="116" r="12" fill="#2B0C10" opacity="0.55" />
          <circle cx="146" cy="14" r="7" fill="#EFC24B" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patId})`} />
    </svg>
  );
}

/** Fixed subtle backdrop over Warm White (#FFFDF9) for the main app shell */
export function BauhausBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-cream print:hidden"
    >
      <BauhausPatternSvg opacityClass="opacity-[0.075]" className="w-full h-full" />
    </div>
  );
}
