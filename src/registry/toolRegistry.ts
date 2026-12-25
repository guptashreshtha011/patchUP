import type { ToolCategoryId, ToolCategoryMeta, UtilityTool } from '../types/tool';
import { archiveTools } from './archiveTools';
import { businessTools } from './businessTools';
import { calculatorTools } from './calculatorTools';
import { drawingTools } from './drawingTools';
import { imageTools } from './imageTools';
import { mediaTools } from './mediaTools';
import { pdfTools } from './pdfTools';
import { securityTools } from './securityTools';
import { socialTools } from './socialTools';
import { textTools } from './textTools';

export const TOOL_CATEGORIES: ToolCategoryMeta[] = [
  {
    id: 'pdf',
    label: 'PDF',
    description: 'Merge, sign, split & organize',
    icon: 'FileText',
    badgeClass: 'bg-rose-100 text-rose-800 border-[#1E1E24] dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-400/40',
    iconBgClass: 'bg-rose-100 text-rose-700 border-[1.5px] border-[#1E1E24] dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-400/40',
  },
  {
    id: 'image',
    label: 'Image',
    description: 'BG remover, compress & filters',
    icon: 'Image',
    badgeClass: 'bg-sky-100 text-sky-800 border-[#1E1E24] dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-400/40',
    iconBgClass: 'bg-sky-100 text-sky-700 border-[1.5px] border-[#1E1E24] dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-400/40',
  },
  {
    id: 'social',
    label: 'Social',
    description: 'Resize posts, captions & limits',
    icon: 'Share2',
    badgeClass: 'bg-pink-100 text-pink-800 border-[#1E1E24] dark:bg-pink-500/20 dark:text-pink-200 dark:border-pink-400/40',
    iconBgClass: 'bg-pink-100 text-pink-700 border-[1.5px] border-[#1E1E24] dark:bg-pink-500/20 dark:text-pink-300 dark:border-pink-400/40',
  },
  {
    id: 'media',
    label: 'Media',
    description: 'Audio trim, waveform & frames',
    icon: 'Music',
    badgeClass: 'bg-orange-100 text-orange-800 border-[#1E1E24] dark:bg-orange-500/20 dark:text-orange-200 dark:border-orange-400/40',
    iconBgClass: 'bg-orange-100 text-orange-700 border-[1.5px] border-[#1E1E24] dark:bg-orange-500/20 dark:text-orange-300 dark:border-orange-400/40',
  },
  {
    id: 'archive',
    label: 'Files',
    description: 'ZIP create, extract & batch',
    icon: 'FolderArchive',
    badgeClass: 'bg-stone-200 text-stone-800 border-[#1E1E24] dark:bg-stone-500/25 dark:text-stone-200 dark:border-stone-400/40',
    iconBgClass: 'bg-stone-200 text-stone-700 border-[1.5px] border-[#1E1E24] dark:bg-stone-500/25 dark:text-stone-200 dark:border-stone-400/40',
  },
  {
    id: 'business',
    label: 'Business',
    description: 'Invoices, receipts & margins',
    icon: 'Briefcase',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-[#1E1E24] dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-400/40',
    iconBgClass: 'bg-emerald-100 text-emerald-700 border-[1.5px] border-[#1E1E24] dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-400/40',
  },
  {
    id: 'calculators',
    label: 'Utilities',
    description: 'QR codes, units & calculators',
    icon: 'QrCode',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-[#1E1E24] dark:bg-indigo-500/20 dark:text-indigo-200 dark:border-indigo-400/40',
    iconBgClass: 'bg-indigo-100 text-indigo-700 border-[1.5px] border-[#1E1E24] dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-400/40',
  },
  {
    id: 'text',
    label: 'Text',
    description: 'Cleaner, counters, cases & find',
    icon: 'Type',
    badgeClass: 'bg-amber-100 text-amber-900 border-[#1E1E24] dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-400/40',
    iconBgClass: 'bg-amber-100 text-amber-800 border-[1.5px] border-[#1E1E24] dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-400/40',
  },
  {
    id: 'drawing',
    label: 'Drawing',
    description: 'Sketchpad, signatures & canvas',
    icon: 'Brush',
    badgeClass: 'bg-violet-100 text-violet-800 border-[#1E1E24] dark:bg-violet-500/20 dark:text-violet-200 dark:border-violet-400/40',
    iconBgClass: 'bg-violet-100 text-violet-700 border-[1.5px] border-[#1E1E24] dark:bg-violet-500/20 dark:text-violet-300 dark:border-violet-400/40',
  },
  {
    id: 'security',
    label: 'Security',
    description: 'Passwords, PINs & locked notes',
    icon: 'ShieldCheck',
    badgeClass: 'bg-blue-100 text-blue-800 border-[#1E1E24] dark:bg-blue-500/20 dark:text-blue-200 dark:border-blue-400/40',
    iconBgClass: 'bg-blue-100 text-blue-700 border-[1.5px] border-[#1E1E24] dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-400/40',
  },
];

export const CATEGORY_MAP: Record<ToolCategoryId, ToolCategoryMeta> = TOOL_CATEGORIES.reduce(
  (acc, category) => {
    acc[category.id] = category;
    return acc;
  },
  {} as Record<ToolCategoryId, ToolCategoryMeta>
);

export const TOOL_REGISTRY: UtilityTool[] = [
  ...pdfTools,
  ...imageTools,
  ...socialTools,
  ...mediaTools,
  ...archiveTools,
  ...businessTools,
  ...calculatorTools,
  ...textTools,
  ...drawingTools,
  ...securityTools,
];

export const TOOL_MAP: Map<string, UtilityTool> = new Map(
  TOOL_REGISTRY.map((tool) => [tool.id, tool])
);

export function getToolsByCategory(category: ToolCategoryId | 'all'): UtilityTool[] {
  if (category === 'all') return TOOL_REGISTRY;
  return TOOL_REGISTRY.filter((tool) => tool.category === category);
}

function fuzzyScore(haystack: string, needle: string): number {
  if (!needle) return 1;
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();

  if (h === n) return 100;
  if (h.startsWith(n)) return 85;
  const idx = h.indexOf(n);
  if (idx !== -1) return 70 - Math.min(idx, 20);

  let hIdx = 0;
  let nIdx = 0;
  let consecutive = 0;
  let bonus = 0;

  while (hIdx < h.length && nIdx < n.length) {
    if (h[hIdx] === n[nIdx]) {
      consecutive += 1;
      bonus += consecutive * 2;
      nIdx += 1;
    } else {
      consecutive = 0;
    }
    hIdx += 1;
  }

  return nIdx === n.length ? Math.min(55, 15 + bonus) : 0;
}

export function searchTools(query: string, category: ToolCategoryId | 'all' = 'all'): UtilityTool[] {
  const trimmed = query.trim().toLowerCase();
  const pool = getToolsByCategory(category);
  if (!trimmed) return pool;

  const tokens = trimmed.split(/\s+/).filter(Boolean);

  return pool
    .map((tool) => {
      const titleScore = fuzzyScore(tool.title, trimmed) * 2;
      const categoryScore = fuzzyScore(tool.category, trimmed) * 1.4;
      const descScore = fuzzyScore(tool.description, trimmed);
      const keywordScore = Math.max(0, ...(tool.keywords ?? []).map((kw) => fuzzyScore(kw, trimmed)));
      const combined = `${tool.title} ${tool.description} ${tool.category} ${(tool.keywords ?? []).join(' ')}`;

      const tokenHits = tokens.reduce(
        (sum, token) => sum + (fuzzyScore(combined, token) > 0 ? 1 : 0),
        0
      );
      const allTokensBonus = tokens.length > 1 && tokenHits === tokens.length ? 40 : 0;

      const score = Math.max(titleScore, categoryScore, descScore, keywordScore) + allTokensBonus;
      return { tool, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.tool);
}

/**
 * Finds tools that accept a given MIME type (exact matches, wildcard subtypes, and catch-all patterns).
 */
export function getCompatibleTools(mimeType: string): UtilityTool[] {
  const normalized = mimeType.trim().toLowerCase();
  if (!normalized) return [];

  const [incomingType] = normalized.split('/');

  return TOOL_REGISTRY.filter((tool) =>
    tool.acceptedMimeTypes.some((patternRaw) => {
      const pattern = patternRaw.trim().toLowerCase();
      if (!pattern) return false;
      if (pattern === '*/*' || pattern === normalized) return true;
      if (pattern.endsWith('/*')) {
        const patternType = pattern.slice(0, -2);
        return patternType === incomingType;
      }
      return false;
    })
  );
}
