import { getToolIcon } from '../../lib/toolIcons';
import type { ToolCategoryId, ToolIconName } from '../../types/tool';

export interface DuotonePalette {
  primaryHex: string;
  primaryDarkHex: string;
  accentHex: string;
  bgLight: string;
  bgDark: string;
  borderLight: string;
  borderDark: string;
}

export const CATEGORY_DUOTONE: Record<ToolCategoryId, DuotonePalette> = {
  pdf: {
    primaryHex: '#E11D48',
    primaryDarkHex: '#FB7185',
    accentHex: '#FBBF24',
    bgLight: 'rgba(225, 29, 72, 0.10)',
    bgDark: 'rgba(251, 113, 133, 0.14)',
    borderLight: 'rgba(225, 29, 72, 0.30)',
    borderDark: 'rgba(251, 113, 133, 0.32)',
  },
  image: {
    primaryHex: '#4F46E5',
    primaryDarkHex: '#818CF8',
    accentHex: '#FDE047',
    bgLight: 'rgba(79, 70, 229, 0.10)',
    bgDark: 'rgba(129, 140, 248, 0.15)',
    borderLight: 'rgba(79, 70, 229, 0.28)',
    borderDark: 'rgba(129, 140, 248, 0.34)',
  },
  social: {
    primaryHex: '#9333EA',
    primaryDarkHex: '#C084FC',
    accentHex: '#2DD4BF',
    bgLight: 'rgba(147, 51, 234, 0.10)',
    bgDark: 'rgba(192, 132, 252, 0.15)',
    borderLight: 'rgba(147, 51, 234, 0.28)',
    borderDark: 'rgba(192, 132, 252, 0.34)',
  },
  media: {
    primaryHex: '#7C3AED',
    primaryDarkHex: '#C084FC',
    accentHex: '#2DD4BF',
    bgLight: 'rgba(124, 58, 237, 0.10)',
    bgDark: 'rgba(192, 132, 252, 0.15)',
    borderLight: 'rgba(124, 58, 237, 0.28)',
    borderDark: 'rgba(192, 132, 252, 0.34)',
  },
  business: {
    primaryHex: '#059669',
    primaryDarkHex: '#34D399',
    accentHex: '#38BDF8',
    bgLight: 'rgba(5, 150, 105, 0.10)',
    bgDark: 'rgba(52, 211, 153, 0.14)',
    borderLight: 'rgba(5, 150, 105, 0.28)',
    borderDark: 'rgba(52, 211, 153, 0.32)',
  },
  calculators: {
    primaryHex: '#059669',
    primaryDarkHex: '#34D399',
    accentHex: '#38BDF8',
    bgLight: 'rgba(5, 150, 105, 0.10)',
    bgDark: 'rgba(52, 211, 153, 0.14)',
    borderLight: 'rgba(5, 150, 105, 0.28)',
    borderDark: 'rgba(52, 211, 153, 0.32)',
  },
  archive: {
    primaryHex: '#0D9488',
    primaryDarkHex: '#2DD4BF',
    accentHex: '#38BDF8',
    bgLight: 'rgba(13, 148, 136, 0.10)',
    bgDark: 'rgba(45, 212, 191, 0.14)',
    borderLight: 'rgba(13, 148, 136, 0.28)',
    borderDark: 'rgba(45, 212, 191, 0.32)',
  },
  security: {
    primaryHex: '#EA580C',
    primaryDarkHex: '#FB923C',
    accentHex: '#4ADE80',
    bgLight: 'rgba(234, 88, 12, 0.10)',
    bgDark: 'rgba(251, 146, 60, 0.15)',
    borderLight: 'rgba(234, 88, 12, 0.30)',
    borderDark: 'rgba(251, 146, 60, 0.34)',
  },
  text: {
    primaryHex: '#D97706',
    primaryDarkHex: '#FBBF24',
    accentHex: '#4ADE80',
    bgLight: 'rgba(217, 119, 6, 0.11)',
    bgDark: 'rgba(251, 191, 36, 0.15)',
    borderLight: 'rgba(217, 119, 6, 0.30)',
    borderDark: 'rgba(251, 191, 36, 0.34)',
  },
  drawing: {
    primaryHex: '#C026D3',
    primaryDarkHex: '#E879F9',
    accentHex: '#FDE047',
    bgLight: 'rgba(192, 38, 211, 0.10)',
    bgDark: 'rgba(232, 121, 249, 0.15)',
    borderLight: 'rgba(192, 38, 211, 0.28)',
    borderDark: 'rgba(232, 121, 249, 0.34)',
  },
};

interface ToolIconBadgeProps {
  icon: ToolIconName;
  category: ToolCategoryId;
  size?: 'sm' | 'md' | 'lg';
}

export function ToolIconBadge({ icon, category, size = 'md' }: ToolIconBadgeProps) {
  const Icon = getToolIcon(icon);
  const p = CATEGORY_DUOTONE[category];

  const boxClass =
    size === 'sm'
      ? 'h-9 w-9 rounded-xl'
      : size === 'lg'
        ? 'h-12 w-12 rounded-2xl'
        : 'h-10 w-10 rounded-xl';
  const iconClass =
    size === 'sm' ? 'h-4.5 w-4.5' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';

  return (
    <div
      style={
        {
          '--dt-primary': p.primaryHex,
          '--dt-primary-dark': p.primaryDarkHex,
          '--dt-accent': p.accentHex,
          '--dt-bg': p.bgLight,
          '--dt-bg-dark': p.bgDark,
          '--dt-border': p.borderLight,
          '--dt-border-dark': p.borderDark,
        } as React.CSSProperties
      }
      className={`wb-tool-icon-badge relative flex shrink-0 items-center justify-center border-[1.5px] bg-[var(--dt-bg)] border-[var(--dt-border)] text-[var(--dt-primary)] dark:bg-[var(--dt-bg-dark)] dark:border-[var(--dt-border-dark)] dark:text-[var(--dt-primary-dark)] ${boxClass}`}
    >
      {/* Secondary duotone inner highlight shape */}
      <span
        aria-hidden="true"
        style={{ backgroundColor: p.accentHex }}
        className="wb-tool-icon-highlight pointer-events-none absolute bottom-1.5 left-1.5 h-3.5 w-3.5 rounded-md opacity-35"
      />
      {/* Crisp accent corner pop dot */}
      <span
        aria-hidden="true"
        style={{ backgroundColor: p.accentHex }}
        className="wb-tool-icon-dot pointer-events-none absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-[1.5px] border-[var(--wb-border)]"
      />
      <Icon className={`relative z-10 ${iconClass}`} strokeWidth={2.2} />
    </div>
  );
}
