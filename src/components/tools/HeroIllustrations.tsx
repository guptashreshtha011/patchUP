import { CATEGORY_DUOTONE } from './ToolIconBadge';
import type { ToolCategoryId } from '../../types/tool';

interface HeroIllustrationProps {
  toolId: string;
  category: ToolCategoryId;
}

export function HeroIllustration({ toolId, category }: HeroIllustrationProps) {
  const palette = CATEGORY_DUOTONE[category];

  if (toolId === 'image-photo-editor') {
    return (
      <svg viewBox="0 0 360 132" className="h-full w-full" aria-hidden="true">
        <defs>
          <pattern id="he-dots" width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.2" fill="currentColor" opacity="0.14" />
          </pattern>
        </defs>
        <rect width="360" height="132" fill="url(#he-dots)" />
        {/* Sky frame canvas */}
        <g transform="translate(28 16)">
          <rect
            width="178"
            height="100"
            rx="14"
            fill="#818CF8"
            fillOpacity="0.22"
            stroke="#1E1E24"
            strokeWidth="2.5"
          />
          <rect x="10" y="10" width="158" height="80" rx="9" fill="#38BDF8" fillOpacity="0.32" />
          {/* Warm yellow sun */}
          <circle cx="136" cy="34" r="15" fill="#FDE047" stroke="#1E1E24" strokeWidth="2.2" />
          {/* Mountain peaks */}
          <path
            d="M 10 90 L 58 38 L 96 74 L 122 52 L 168 90 Z"
            fill="#6366F1"
            stroke="#1E1E24"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M 42 56 L 58 38 L 72 52 L 60 50 L 52 58 Z"
            fill="#FFFFFF"
            opacity="0.9"
          />
        </g>
        {/* 3 Adjustment slider bars */}
        <g transform="translate(228 28)">
          <rect x="0" y="6" width="102" height="8" rx="4" fill="#1E1E24" opacity="0.18" />
          <rect x="0" y="6" width="72" height="8" rx="4" fill="#FDE047" stroke="#1E1E24" strokeWidth="1.8" />
          <circle cx="72" cy="10" r="8" fill="#FFFFFF" stroke="#1E1E24" strokeWidth="2.2" />

          <rect x="0" y="34" width="102" height="8" rx="4" fill="#1E1E24" opacity="0.18" />
          <rect x="0" y="34" width="46" height="8" rx="4" fill="#818CF8" stroke="#1E1E24" strokeWidth="1.8" />
          <circle cx="46" cy="38" r="8" fill="#FFFFFF" stroke="#1E1E24" strokeWidth="2.2" />

          <rect x="0" y="62" width="102" height="8" rx="4" fill="#1E1E24" opacity="0.18" />
          <rect x="0" y="62" width="84" height="8" rx="4" fill="#34D399" stroke="#1E1E24" strokeWidth="1.8" />
          <circle cx="84" cy="66" r="8" fill="#FFFFFF" stroke="#1E1E24" strokeWidth="2.2" />
        </g>
      </svg>
    );
  }

  if (toolId === 'pdf-sign') {
    return (
      <svg viewBox="0 0 360 132" className="h-full w-full" aria-hidden="true">
        <defs>
          <pattern id="ps-stripes" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="12" stroke="currentColor" strokeWidth="2" opacity="0.08" />
          </pattern>
        </defs>
        <rect width="360" height="132" fill="url(#ps-stripes)" />
        {/* Tilted document sheet */}
        <g transform="translate(112 10) rotate(-4 68 56)">
          <rect x="4" y="5" width="136" height="106" rx="12" fill="#1E1E24" opacity="0.18" />
          <rect width="136" height="106" rx="12" fill="#FFFFFF" stroke="#1E1E24" strokeWidth="2.5" />
          <rect x="16" y="16" width="56" height="8" rx="4" fill="#FB7185" />
          <rect x="16" y="34" width="102" height="5" rx="2.5" fill="#CBD5E1" />
          <rect x="16" y="46" width="88" height="5" rx="2.5" fill="#CBD5E1" />
          <rect x="16" y="58" width="96" height="5" rx="2.5" fill="#CBD5E1" />
          {/* Signature line & amber flourish */}
          <line x1="16" y1="90" x2="96" y2="90" stroke="#94A3B8" strokeWidth="1.8" strokeDasharray="4 3" />
          <path
            d="M 18 86 C 28 68, 36 88, 46 76 C 54 66, 62 90, 74 78 C 82 72, 92 84, 102 79"
            fill="none"
            stroke="#F59E0B"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        {/* Green verified checkmark badge */}
        <g transform="translate(234 62)">
          <circle cx="18" cy="18" r="19" fill="#34D399" stroke="#1E1E24" strokeWidth="2.4" />
          <path
            d="M 10 18 L 16 24 L 27 12"
            fill="none"
            stroke="#052E16"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    );
  }

  if (toolId === 'pdf-organizer') {
    return (
      <svg viewBox="0 0 360 132" className="h-full w-full" aria-hidden="true">
        <rect width="360" height="132" fill={palette.primaryHex} fillOpacity="0.06" />
        {/* 3 overlapping mini page cards */}
        <g transform="translate(74 20)">
          <g transform="rotate(-10 26 42)">
            <rect width="58" height="80" rx="8" fill="#FFFFFF" stroke="#1E1E24" strokeWidth="2.2" />
            <rect x="8" y="10" width="22" height="10" rx="3" fill="#FBBF24" stroke="#1E1E24" strokeWidth="1.5" />
            <rect x="8" y="28" width="40" height="4" rx="2" fill="#CBD5E1" />
            <rect x="8" y="38" width="34" height="4" rx="2" fill="#CBD5E1" />
          </g>
          <g transform="translate(74 -4) rotate(4 28 42)">
            <rect width="60" height="82" rx="8" fill="#FFFFFF" stroke="#1E1E24" strokeWidth="2.2" />
            <rect x="8" y="10" width="22" height="10" rx="3" fill="#FB7185" stroke="#1E1E24" strokeWidth="1.5" />
            <rect x="8" y="28" width="42" height="4" rx="2" fill="#CBD5E1" />
            <rect x="8" y="38" width="36" height="4" rx="2" fill="#CBD5E1" />
            <rect x="8" y="48" width="28" height="4" rx="2" fill="#CBD5E1" />
          </g>
          <g transform="translate(152 8) rotate(12 26 42)">
            <rect width="58" height="80" rx="8" fill="#FFFFFF" stroke="#1E1E24" strokeWidth="2.2" />
            <rect x="8" y="10" width="22" height="10" rx="3" fill="#34D399" stroke="#1E1E24" strokeWidth="1.5" />
            <rect x="8" y="28" width="40" height="4" rx="2" fill="#CBD5E1" />
            <rect x="8" y="38" width="30" height="4" rx="2" fill="#CBD5E1" />
          </g>
          {/* Curved swap arrow */}
          <path
            d="M 48 6 C 78 -16, 124 -16, 154 6"
            fill="none"
            stroke="#F97316"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M 146 8 L 156 8 L 154 -2"
            fill="none"
            stroke="#F97316"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    );
  }

  if (toolId === 'sticker-studio') {
    return (
      <svg viewBox="0 0 360 132" className="h-full w-full" aria-hidden="true">
        <defs>
          <pattern id="ss-dots" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1.3" fill="currentColor" opacity="0.14" />
          </pattern>
        </defs>
        <rect width="360" height="132" fill="url(#ss-dots)" />
        {/* Tilted die-cut sticker badge */}
        <g transform="translate(120 18) rotate(-6 60 46)">
          {/* Shadow lift */}
          <rect x="8" y="10" width="118" height="84" rx="24" fill="#1E1E24" opacity="0.22" />
          {/* Thick white die-cut border */}
          <rect width="118" height="84" rx="24" fill="#FFFFFF" stroke="#1E1E24" strokeWidth="2.5" />
          {/* Inner graphic */}
          <rect x="10" y="10" width="98" height="64" rx="16" fill="#C084FC" stroke="#1E1E24" strokeWidth="2" />
          <text
            x="59"
            y="49"
            textAnchor="middle"
            fontSize="20"
            fontWeight="900"
            fill="#FFFFFF"
            fontFamily="system-ui, sans-serif"
          >
            CUT!
          </text>
        </g>
        {/* Sparkle star in yellow */}
        <g transform="translate(242 26)">
          <path
            d="M 16 0 Q 18 14 32 16 Q 18 18 16 32 Q 14 18 0 16 Q 14 14 16 0 Z"
            fill="#FDE047"
            stroke="#1E1E24"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </g>
        <circle cx="94" cy="40" r="8" fill="#2DD4BF" stroke="#1E1E24" strokeWidth="2" />
      </svg>
    );
  }

  if (toolId === 'nfc-studio') {
    return (
      <svg viewBox="0 0 360 132" className="h-full w-full" aria-hidden="true">
        <defs>
          <pattern id="nfc-dots" width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.2" fill="currentColor" opacity="0.14" />
          </pattern>
        </defs>
        <rect width="360" height="132" fill="url(#nfc-dots)" />
        {/* Tilted NFC Tag Card */}
        <g transform="translate(184 26) rotate(8 52 40)">
          <rect x="4" y="6" width="102" height="68" rx="12" fill="#1E1E24" opacity="0.2" />
          <rect width="102" height="68" rx="12" fill="#2DD4BF" stroke="#1E1E24" strokeWidth="2.4" />
          <rect x="12" y="12" width="32" height="8" rx="4" fill="#FFFFFF" opacity="0.85" />
          <circle cx="80" cy="46" r="10" fill="#FDE047" stroke="#1E1E24" strokeWidth="2" />
        </g>
        {/* Smartphone */}
        <g transform="translate(76 14) rotate(-6 34 50)">
          <rect x="4" y="5" width="66" height="104" rx="14" fill="#1E1E24" opacity="0.22" />
          <rect width="66" height="104" rx="14" fill="#18181B" stroke="#1E1E24" strokeWidth="2.5" />
          <rect x="6" y="10" width="54" height="84" rx="9" fill="#334155" />
          <rect x="20" y="14" width="26" height="4" rx="2" fill="#94A3B8" />
          <circle cx="33" cy="54" r="12" fill="#FBBF24" stroke="#1E1E24" strokeWidth="2" />
        </g>
        {/* Amber & Cyan NFC Wave Arcs */}
        <g fill="none" strokeLinecap="round" strokeWidth="3.5" transform="translate(148 64)">
          <path d="M 6 -12 A 14 14 0 0 1 6 12" stroke="#F59E0B" />
          <path d="M 15 -22 A 26 26 0 0 1 15 22" stroke="#22D3EE" />
          <path d="M 24 -32 A 38 38 0 0 1 24 32" stroke="#FBBF24" opacity="0.85" />
        </g>
      </svg>
    );
  }

  if (toolId === 'business-invoice-pdf') {
    return (
      <svg viewBox="0 0 360 132" className="h-full w-full" aria-hidden="true">
        <defs>
          <pattern id="inv-grid" width="16" height="16" patternUnits="userSpaceOnUse">
            <path d="M 16 0 L 0 0 0 16" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.08" />
          </pattern>
        </defs>
        <rect width="360" height="132" fill="url(#inv-grid)" />
        <g transform="translate(106 14)">
          <rect x="5" y="6" width="148" height="104" rx="12" fill="#1E1E24" opacity="0.16" />
          <rect width="148" height="104" rx="12" fill="#FFFFFF" stroke="#1E1E24" strokeWidth="2.4" />
          <rect x="0" y="0" width="148" height="26" rx="12" fill="#34D399" stroke="#1E1E24" strokeWidth="2.2" />
          <rect x="14" y="9" width="48" height="8" rx="4" fill="#064E3B" opacity="0.65" />
          <rect x="14" y="38" width="84" height="5" rx="2.5" fill="#CBD5E1" />
          <rect x="14" y="52" width="68" height="5" rx="2.5" fill="#CBD5E1" />
          <rect x="14" y="66" width="76" height="5" rx="2.5" fill="#CBD5E1" />
          <rect x="88" y="78" width="46" height="16" rx="8" fill="#38BDF8" stroke="#1E1E24" strokeWidth="1.8" />
          <text x="111" y="90" textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#0F172A">
            PAID
          </text>
        </g>
      </svg>
    );
  }

  // Cohesive duotone default preview for any other category hero
  return (
    <svg viewBox="0 0 360 132" className="h-full w-full" aria-hidden="true">
      <defs>
        <pattern id={`df-dots-${category}`} width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.2" fill="currentColor" opacity="0.14" />
        </pattern>
      </defs>
      <rect width="360" height="132" fill={`url(#df-dots-${category})`} />
      <g transform="translate(106 18)">
        <rect x="6" y="7" width="148" height="92" rx="18" fill="#1E1E24" opacity="0.16" />
        <rect width="148" height="92" rx="18" fill={palette.primaryDarkHex} fillOpacity="0.28" stroke="#1E1E24" strokeWidth="2.4" />
        <circle cx="52" cy="46" r="22" fill={palette.accentHex} stroke="#1E1E24" strokeWidth="2.2" />
        <rect x="86" y="28" width="44" height="10" rx="5" fill="#FFFFFF" stroke="#1E1E24" strokeWidth="1.8" />
        <rect x="86" y="46" width="32" height="8" rx="4" fill={palette.primaryDarkHex} stroke="#1E1E24" strokeWidth="1.8" />
        <rect x="86" y="62" width="38" height="8" rx="4" fill="#FFFFFF" opacity="0.85" />
      </g>
    </svg>
  );
}
