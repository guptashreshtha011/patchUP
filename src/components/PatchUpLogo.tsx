import { useId } from 'react';

export interface PatchUpLogoProps {
  size?: number;
  variant?: 'full' | 'icon';
  theme?: 'dark' | 'light';
  className?: string;
  showBackground?: boolean;
}

export function PatchUpLogo({
  size = 40,
  variant = 'icon',
  theme = 'dark',
  className = '',
  showBackground = true,
}: PatchUpLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bgId = `pu-bg-${uid}`;
  const tapeId = `pu-tape-${uid}`;
  const metalId = `pu-metal-${uid}`;
  const wrenchId = `pu-wrench-${uid}`;
  const pMaskId = `pu-pmask-${uid}`;

  // Always use the dark-background UP emblem across light and dark app themes
  const bgStart = '#171923';
  const bgEnd = '#0b0d14';
  const rimStroke = 'rgba(255,255,255,0.12)';
  const pStart = '#a78bfa';
  const pEnd = '#6366f1';
  const grooveFill = '#11131d';
  const wordmarkColor = theme === 'dark' ? 'text-zinc-100' : 'text-zinc-900';
  const accentTextColor = theme === 'dark' ? 'text-amber-400' : 'text-amber-500';

  const proSvg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      role="img"
      aria-label="patchUP logo"
      className="patchup-logo-pro hidden shrink-0"
    >
      <rect x="6" y="6" width="116" height="116" rx="28" fill="#1A1A1A" />
      <text
        x="64"
        y="78"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="48"
        fontWeight="800"
        letterSpacing="-2"
      >
        UP
      </text>
    </svg>
  );

  const iconSvg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      role="img"
      aria-label="patchUP logo"
      className="patchup-logo-default shrink-0"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={bgStart} />
          <stop offset="100%" stopColor={bgEnd} />
        </linearGradient>
        <linearGradient id={tapeId} x1="18" y1="28" x2="62" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="50%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
        <linearGradient id={metalId} x1="14" y1="26" x2="34" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f4f4f5" />
          <stop offset="55%" stopColor="#d4d4d8" />
          <stop offset="100%" stopColor="#71717a" />
        </linearGradient>
        <linearGradient id={wrenchId} x1="70" y1="26" x2="108" y2="98" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={pStart} />
          <stop offset="100%" stopColor={pEnd} />
        </linearGradient>
        <mask id={pMaskId}>
          <rect width="128" height="128" fill="white" />
          {/* Open-end wrench jaw opening cutting cleanly into the bowl of P */}
          <path d="M 88 39 L 111 31 L 116 44 L 93 52 L 84 48 Z" fill="black" />
          <circle cx="88" cy="48" r="7.2" fill="black" />
          {/* Recessed handle slot */}
          <rect x="76.2" y="72" width="3.6" height="16" rx="1.8" fill="black" opacity="0.55" />
        </mask>
      </defs>

      {showBackground && (
        <>
          <rect x="2" y="2" width="124" height="124" rx="28" fill={`url(#${bgId})`} />
          <rect
            x="2.75"
            y="2.75"
            width="122.5"
            height="122.5"
            rx="27.25"
            stroke={rimStroke}
            strokeWidth="1.5"
          />
        </>
      )}

      {/* "U" = Curled Measuring Tape */}
      <path
        d="M 26 35 L 26 73 A 15 15 0 0 0 56 73 L 56 35"
        stroke={`url(#${tapeId})`}
        strokeWidth="12.5"
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
      <rect x="49.75" y="30" width="12.5" height="6" rx="2" fill="#f59e0b" />
      <path
        d="M 26 36 L 26 73 A 15 15 0 0 0 56 73 L 56 36"
        stroke="#fffbeb"
        strokeOpacity="0.28"
        strokeWidth="1.5"
        fill="none"
      />

      {/* Measuring tape tick marks */}
      <g stroke="#271e07" strokeWidth="1.6" strokeLinecap="round" opacity="0.72">
        <line x1="20.2" y1="43" x2="26" y2="43" />
        <line x1="20.2" y1="49" x2="24" y2="49" />
        <line x1="20.2" y1="55" x2="26.5" y2="55" />
        <line x1="20.2" y1="61" x2="24" y2="61" />
        <line x1="20.2" y1="67" x2="26" y2="67" />
        <line x1="20.2" y1="73" x2="24.5" y2="73" />
        <line x1="27" y1="86.5" x2="30.5" y2="82" />
        <line x1="34" y1="91.8" x2="35.5" y2="86.5" />
        <line x1="41" y1="93.5" x2="41" y2="87.2" />
        <line x1="48" y1="91.8" x2="46.5" y2="86.5" />
        <line x1="55" y1="86.5" x2="51.5" y2="82" />
        <line x1="56" y1="67" x2="61.8" y2="67" />
        <line x1="58" y1="61" x2="61.8" y2="61" />
        <line x1="55.5" y1="55" x2="61.8" y2="55" />
        <line x1="58" y1="49" x2="61.8" y2="49" />
        <line x1="56" y1="43" x2="61.8" y2="43" />
      </g>

      {/* Metallic tape hook at top-left tip */}
      <rect x="17" y="29" width="16.5" height="6.2" rx="1.8" fill={`url(#${metalId})`} />
      <rect x="17" y="29" width="4" height="10" rx="1.5" fill={`url(#${metalId})`} />
      <circle cx="26" cy="32.1" r="1.5" fill={grooveFill} />

      {/* "P" = Open-End Vertical Wrench */}
      <g mask={`url(#${pMaskId})`}>
        <rect x="71.5" y="47" width="13" height="49" rx="6.5" fill={`url(#${wrenchId})`} />
        <path
          d="M 71.5 47 C 71.5 34 78.5 27 90 27 C 102 27 110 35.5 110 47.5 C 110 59.5 101.5 68 89 68 L 71.5 68 Z"
          fill={`url(#${wrenchId})`}
        />
      </g>
    </svg>
  );

  if (variant === 'icon') {
    return (
      <span className={`inline-flex items-center ${className}`}>
        {iconSvg}
        {proSvg}
      </span>
    );
  }

  const fontSize = Math.max(18, Math.round(size * 0.42));

  return (
    <div className={`inline-flex items-center gap-3 ${className}`}>
      {iconSvg}
      {proSvg}
      <span
        style={{ fontSize: `${fontSize}px`, lineHeight: 1 }}
        className={`select-none tracking-tight ${wordmarkColor}`}
      >
        <span className="font-medium">patch</span>
        <span className={`font-extrabold ${accentTextColor}`}>UP</span>
      </span>
    </div>
  );
}
