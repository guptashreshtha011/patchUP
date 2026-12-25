import type { ToolResult } from '../types/tool';

const LOREM_WORDS = [
  'lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing', 'elit',
  'sed', 'do', 'eiusmod', 'tempor', 'incididunt', 'ut', 'labore', 'et', 'dolore',
  'magna', 'aliqua', 'enim', 'ad', 'minim', 'veniam', 'quis', 'nostrud',
  'exercitation', 'ullamco', 'laboris', 'nisi', 'aliquip', 'ex', 'ea', 'commodo',
  'consequat', 'duis', 'aute', 'irure', 'in', 'reprehenderit', 'voluptate',
  'velit', 'esse', 'cillum', 'fugiat', 'nulla', 'pariatur', 'excepteur', 'sint',
  'occaecat', 'cupidatat', 'non', 'proident', 'sunt', 'culpa', 'qui', 'officia',
  'deserunt', 'mollit', 'anim', 'id', 'est', 'laborum',
];

export type CaseMode =
  | 'upper'
  | 'lower'
  | 'title'
  | 'sentence'
  | 'camel'
  | 'pascal'
  | 'snake'
  | 'kebab'
  | 'constant'
  | 'toggle';

function splitWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function convertTextCase(text: string, mode: CaseMode): string {
  switch (mode) {
    case 'upper':
      return text.toUpperCase();
    case 'lower':
      return text.toLowerCase();
    case 'title':
      return text
        .toLowerCase()
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
    case 'sentence':
      return text
        .toLowerCase()
        .replace(/(^\s*\w|[.!?]\s+\w)/g, (ch) => ch.toUpperCase());
    case 'camel': {
      const words = splitWords(text);
      return words
        .map((w, i) =>
          i === 0
            ? w.toLowerCase()
            : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
        )
        .join('');
    }
    case 'pascal':
      return splitWords(text)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join('');
    case 'snake':
      return splitWords(text).map((w) => w.toLowerCase()).join('_');
    case 'kebab':
      return splitWords(text).map((w) => w.toLowerCase()).join('-');
    case 'constant':
      return splitWords(text).map((w) => w.toUpperCase()).join('_');
    case 'toggle':
      return Array.from(text, (ch) =>
        ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()
      ).join('');
  }
}

export function analyzeText(rawText: string, collapseSpaces = false): ToolResult {
  const text = collapseSpaces ? rawText.replace(/\s+/g, ' ').trim() : rawText;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const chars = text.length;
  const charsNoSpaces = text.replace(/\s/g, '').length;
  const lines = rawText ? rawText.split(/\r\n|\r|\n/).length : 0;
  const paragraphs = rawText.trim()
    ? rawText.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length
    : 0;
  const sentences = text.trim()
    ? text.split(/[.!?]+/).filter((s) => s.trim().length > 0).length
    : 0;
  const readMins = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;
  const speakMins = words > 0 ? Math.max(1, Math.ceil(words / 130)) : 0;

  return {
    type: 'text',
    filename: 'text-stats.txt',
    text: [
      `Words: ${words}`,
      `Characters: ${chars}`,
      `Characters (no spaces): ${charsNoSpaces}`,
      `Lines: ${lines}`,
      `Paragraphs: ${paragraphs}`,
      `Sentences: ${sentences}`,
      `Reading time (~200 wpm): ${readMins} min`,
      `Speaking time (~130 wpm): ${speakMins} min`,
    ].join('\n'),
    meta: [
      { label: 'Words', value: String(words) },
      { label: 'Chars', value: String(chars) },
      { label: 'Lines', value: String(lines) },
      { label: 'Read', value: `${readMins}m` },
    ],
  };
}

export function removeDuplicateLines(
  text: string,
  options?: { caseSensitive?: boolean; trim?: boolean; dropEmpty?: boolean }
): ToolResult {
  const caseSensitive = options?.caseSensitive ?? true;
  const trim = options?.trim ?? true;
  const dropEmpty = options?.dropEmpty ?? false;
  const lines = text.split(/\r\n|\r|\n/);
  const seen = new Set<string>();
  const kept: string[] = [];

  for (const line of lines) {
    const candidate = trim ? line.trim() : line;
    if (dropEmpty && candidate === '') continue;
    const key = caseSensitive ? candidate : candidate.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      kept.push(trim ? candidate : line);
    }
  }

  return {
    type: 'text',
    filename: 'deduplicated.txt',
    text: kept.join('\n'),
    meta: [
      { label: 'Original', value: String(lines.length) },
      { label: 'Unique', value: String(kept.length) },
      { label: 'Removed', value: String(lines.length - kept.length) },
    ],
  };
}

export function sortLines(
  text: string,
  mode: 'asc' | 'desc' | 'reverse' | 'length' | 'shuffle' | 'numeric'
): ToolResult {
  const lines = text.split(/\r\n|\r|\n/);
  let output: string[];

  switch (mode) {
    case 'asc':
      output = [...lines].sort((a, b) => a.localeCompare(b));
      break;
    case 'desc':
      output = [...lines].sort((a, b) => b.localeCompare(a));
      break;
    case 'reverse':
      output = [...lines].reverse();
      break;
    case 'length':
      output = [...lines].sort((a, b) => a.length - b.length);
      break;
    case 'numeric':
      output = [...lines].sort((a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0));
      break;
    case 'shuffle': {
      output = [...lines];
      for (let i = output.length - 1; i > 0; i--) {
        const rand = new Uint32Array(1);
        crypto.getRandomValues(rand);
        const j = rand[0] % (i + 1);
        [output[i], output[j]] = [output[j], output[i]];
      }
      break;
    }
  }

  return {
    type: 'text',
    filename: 'sorted-lines.txt',
    text: output.join('\n'),
    meta: [{ label: 'Lines', value: String(output.length) }],
  };
}

export function findAndReplace(
  text: string,
  find: string,
  replace: string,
  options?: { caseSensitive?: boolean; useRegex?: boolean }
): ToolResult {
  if (!find) {
    return { type: 'text', text, meta: [{ label: 'Replacements', value: '0' }] };
  }
  const flags = options?.caseSensitive ? 'g' : 'gi';
  const pattern = options?.useRegex
    ? new RegExp(find, flags)
    : new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);

  let count = 0;
  const output = text.replace(pattern, () => {
    count += 1;
    return replace;
  });

  return {
    type: 'text',
    filename: 'replaced.txt',
    text: output,
    meta: [{ label: 'Replacements', value: String(count) }],
  };
}

export function generateLoremIpsum(paragraphs: number, wordsPerParagraph = 45): ToolResult {
  const count = Math.min(20, Math.max(1, Math.round(paragraphs)));
  const wpp = Math.min(200, Math.max(10, Math.round(wordsPerParagraph)));
  const output: string[] = [];

  for (let p = 0; p < count; p++) {
    const words: string[] = [];
    for (let w = 0; w < wpp; w++) {
      words.push(LOREM_WORDS[(p * 17 + w * 7 + (p === 0 && w < 5 ? w : 0)) % LOREM_WORDS.length]);
    }
    const sentence = words.join(' ');
    output.push(sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.');
  }

  return {
    type: 'text',
    filename: 'lorem-ipsum.txt',
    text: output.join('\n\n'),
    meta: [
      { label: 'Paragraphs', value: String(count) },
      { label: 'Words', value: String(count * wpp) },
    ],
  };
}

export function generateSlug(text: string, separator = '-', lowercase = true): string {
  const normalized = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s_-]+/g, '')
    .trim()
    .replace(/[\s_-]+/g, separator);
  return lowercase ? normalized.toLowerCase() : normalized;
}

export function extractEmails(text: string): ToolResult {
  const matches = Array.from(
    new Set(text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [])
  );
  return {
    type: 'text',
    filename: 'emails.txt',
    text: matches.length > 0 ? matches.join('\n') : 'No email addresses found.',
    meta: [{ label: 'Unique emails', value: String(matches.length) }],
  };
}

export function extractUrls(text: string): ToolResult {
  const matches = Array.from(
    new Set(text.match(/https?:\/\/[^\s"'<>]+/g) ?? [])
  );
  return {
    type: 'text',
    filename: 'urls.txt',
    text: matches.length > 0 ? matches.join('\n') : 'No URLs found.',
    meta: [{ label: 'Unique URLs', value: String(matches.length) }],
  };
}

export function renderMarkdownToSafeHtml(markdown: string): ToolResult {
  const escapeHtml = (input: string) =>
    input
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const lines = markdown.split(/\r\n|\r|\n/);
  const htmlParts: string[] = [];
  let inCode = false;
  let inList = false;

  const formatInline = (line: string) =>
    escapeHtml(line)
      .replace(/`([^`]+)`/g, '<code class="rounded bg-zinc-800 px-1 py-0.5 font-mono text-violet-300">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-zinc-50">$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em class="italic">$1</em>')
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noreferrer" class="text-violet-400 underline">$1</a>'
      );

  for (const rawLine of lines) {
    if (rawLine.startsWith('```')) {
      if (inList) {
        htmlParts.push('</ul>');
        inList = false;
      }
      htmlParts.push(
        inCode
          ? '</code></pre>'
          : '<pre class="my-2 overflow-x-auto rounded-xl bg-zinc-900 p-3 font-mono text-xs text-zinc-100"><code>'
      );
      inCode = !inCode;
      continue;
    }

    if (inCode) {
      htmlParts.push(escapeHtml(rawLine) + '\n');
      continue;
    }

    const heading = rawLine.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      if (inList) {
        htmlParts.push('</ul>');
        inList = false;
      }
      const level = heading[1].length;
      const cls =
        level === 1
          ? 'text-lg font-bold text-zinc-50 mt-3 mb-1'
          : level === 2
            ? 'text-base font-semibold text-zinc-100 mt-2.5 mb-1'
            : 'text-sm font-semibold text-zinc-200 mt-2 mb-0.5';
      htmlParts.push(`<h${level} class="${cls}">${formatInline(heading[2])}</h${level}>`);
      continue;
    }

    const listItem = rawLine.match(/^[-*]\s+(.*)$/);
    if (listItem) {
      if (!inList) {
        htmlParts.push('<ul class="my-1.5 list-disc space-y-1 pl-5 text-zinc-200">');
        inList = true;
      }
      htmlParts.push(`<li>${formatInline(listItem[1])}</li>`);
      continue;
    }

    if (inList) {
      htmlParts.push('</ul>');
      inList = false;
    }

    if (rawLine.startsWith('> ')) {
      htmlParts.push(
        `<blockquote class="my-1.5 border-l-2 border-violet-500 pl-3 text-zinc-300 italic">${formatInline(rawLine.slice(2))}</blockquote>`
      );
    } else if (/^---+$/.test(rawLine.trim())) {
      htmlParts.push('<hr class="my-3 border-zinc-800" />');
    } else if (rawLine.trim() === '') {
      htmlParts.push('<div class="h-2"></div>');
    } else {
      htmlParts.push(`<p class="text-sm leading-relaxed text-zinc-200">${formatInline(rawLine)}</p>`);
    }
  }

  if (inList) htmlParts.push('</ul>');
  if (inCode) htmlParts.push('</code></pre>');

  return {
    type: 'preview',
    html: htmlParts.join('\n'),
    text: markdown,
    filename: 'preview.html',
    meta: [{ label: 'Lines', value: String(lines.length) }],
  };
}

export function cleanTextBlock(
  rawText: string,
  options: {
    trimLines?: boolean;
    dropEmpty?: boolean;
    dedupe?: boolean;
    sortAsc?: boolean;
  }
): ToolResult {
  let lines = rawText.split(/\r\n|\r|\n/);
  const originalCount = lines.length;

  if (options.trimLines !== false) {
    lines = lines.map((line) => line.replace(/[ \t]+/g, ' ').trim());
  }
  if (options.dropEmpty !== false) {
    lines = lines.filter((line) => line.length > 0);
  }
  if (options.dedupe) {
    lines = Array.from(new Set(lines));
  }
  if (options.sortAsc) {
    lines = [...lines].sort((a, b) => a.localeCompare(b));
  }

  return {
    type: 'text',
    filename: 'cleaned-text.txt',
    text: lines.join('\n'),
    meta: [
      { label: 'Before', value: `${originalCount} ln` },
      { label: 'After', value: `${lines.length} ln` },
      { label: 'Removed', value: String(Math.max(0, originalCount - lines.length)) },
    ],
  };
}

function mapUnicodeStyle(text: string, mode: 'bold' | 'italic' | 'boldItalic' | 'monospace'): string {
  const ranges: Record<typeof mode, { upper: number; lower: number; digit?: number }> = {
    bold: { upper: 0x1d400, lower: 0x1d41a, digit: 0x1d7ce },
    italic: { upper: 0x1d434, lower: 0x1d44e },
    boldItalic: { upper: 0x1d468, lower: 0x1d482 },
    monospace: { upper: 0x1d670, lower: 0x1d68a, digit: 0x1d7f6 },
  };
  const r = ranges[mode];
  return Array.from(text)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (code >= 65 && code <= 90) return String.fromCodePoint(r.upper + (code - 65));
      if (code >= 97 && code <= 122) {
        if (mode === 'italic' && ch === 'h') return 'ℎ';
        return String.fromCodePoint(r.lower + (code - 97));
      }
      if (r.digit !== undefined && code >= 48 && code <= 57) {
        return String.fromCodePoint(r.digit + (code - 48));
      }
      return ch;
    })
    .join('');
}

export function generateFancyUnicodeText(
  text: string,
  style: 'bold' | 'italic' | 'boldItalic' | 'monospace'
): ToolResult {
  const styled = mapUnicodeStyle(text, style);
  return {
    type: 'text',
    filename: 'fancy-text.txt',
    text: styled,
    meta: [{ label: 'Style', value: style }],
  };
}

export function extractContactsFromMessage(text: string): ToolResult {
  const emails = Array.from(
    new Set(text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [])
  );
  const phones = Array.from(
    new Set((text.match(/(?:\+?\d[\d\s\-()]{7,}\d)/g) ?? []).map((p) => p.trim()))
  );
  const links = Array.from(new Set(text.match(/https?:\/\/[^\s"'<>]+/g) ?? []));

  const sections: string[] = [];
  if (phones.length) sections.push(`PHONE NUMBERS (${phones.length}):\n${phones.join('\n')}`);
  if (emails.length) sections.push(`EMAILS (${emails.length}):\n${emails.join('\n')}`);
  if (links.length) sections.push(`LINKS (${links.length}):\n${links.join('\n')}`);

  return {
    type: 'text',
    filename: 'extracted-contacts.txt',
    text: sections.length ? sections.join('\n\n') : 'No phone numbers, emails, or links found.',
    meta: [
      { label: 'Phones', value: String(phones.length) },
      { label: 'Emails', value: String(emails.length) },
      { label: 'Links', value: String(links.length) },
    ],
  };
}
