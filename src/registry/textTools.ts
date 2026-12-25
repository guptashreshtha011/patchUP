import type { CaseMode } from '../engines/textEngine';
import type { UtilityTool } from '../types/tool';

const TEXT_MIME = ['text/plain', 'text/*'];
const loadTextEngine = () => import('../engines/textEngine');

const CASE_PRESETS: Array<{ id: string; title: string; mode: CaseMode }> = [
  { id: 'case-upper', title: 'UPPERCASE Converter', mode: 'upper' },
  { id: 'case-lower', title: 'lowercase Converter', mode: 'lower' },
  { id: 'case-title', title: 'Title Case Converter', mode: 'title' },
  { id: 'case-sentence', title: 'Sentence case Converter', mode: 'sentence' },
  { id: 'case-camel', title: 'camelCase Converter', mode: 'camel' },
  { id: 'case-snake', title: 'snake_case Converter', mode: 'snake' },
  { id: 'case-kebab', title: 'kebab-case Converter', mode: 'kebab' },
];

export const textTools: UtilityTool[] = [
  {
    id: 'text-cleaner',
    title: 'Text Cleaner',
    description: 'Trim extra spaces, drop blanks, remove duplicates & sort lines in one tap.',
    category: 'text',
    icon: 'Sparkles',
    acceptedMimeTypes: TEXT_MIME,
    keywords: ['clean', 'trim', 'dedupe', 'sort', 'spaces', 'lines'],
    popular: true,
    outputType: 'text',
    actionLabel: 'Clean Text',
    inputs: [
      { id: 'text', type: 'textarea', label: 'Messy text', rows: 6, required: true },
      { id: 'trimLines', type: 'toggle', label: 'Trim extra spaces', defaultValue: true },
      { id: 'dropEmpty', type: 'toggle', label: 'Remove blank lines', defaultValue: true },
      { id: 'dedupe', type: 'toggle', label: 'Remove duplicate lines', defaultValue: true },
      { id: 'sortAsc', type: 'toggle', label: 'Sort lines A → Z', defaultValue: false },
    ],
    loadProcessor: () =>
      loadTextEngine().then((m) => async (ctx) =>
        m.cleanTextBlock(ctx.getString('text'), {
          trimLines: ctx.getBoolean('trimLines', true),
          dropEmpty: ctx.getBoolean('dropEmpty', true),
          dedupe: ctx.getBoolean('dedupe', true),
          sortAsc: ctx.getBoolean('sortAsc', false),
        })
      ),
  },
  {
    id: 'word-counter',
    title: 'Word & Character Counter',
    description: 'Count words, chars, sentences, lines, paragraphs & read time.',
    category: 'text',
    icon: 'AlignLeft',
    acceptedMimeTypes: TEXT_MIME,
    keywords: ['words', 'characters', 'lines', 'reading time', 'stats'],
    popular: true,
    outputType: 'text',
    actionLabel: 'Analyze Text',
    inputs: [
      { id: 'file', type: 'file', label: 'Optional text file', accept: 'text/plain,.txt' },
      { id: 'text', type: 'textarea', label: 'Text input', rows: 6, placeholder: 'Paste or type text here...' },
      { id: 'collapse', type: 'toggle', label: 'Collapse extra spaces', defaultValue: false },
    ],
    loadProcessor: () =>
      loadTextEngine().then((m) => async (ctx) => {
        const file = ctx.getFile('file');
        const raw = file ? await file.text() : ctx.getString('text');
        return m.analyzeText(raw, ctx.getBoolean('collapse', false));
      }),
  },
  ...CASE_PRESETS.map((preset): UtilityTool => ({
    id: preset.id,
    title: preset.title,
    description: `Convert text instantaneously into ${preset.mode} format offline.`,
    category: 'text',
    icon: 'CaseSensitive',
    acceptedMimeTypes: TEXT_MIME,
    keywords: ['case', preset.mode, 'convert', 'format'],
    outputType: 'text',
    actionLabel: `Convert to ${preset.mode}`,
    inputs: [{ id: 'text', type: 'textarea', label: 'Text input', rows: 5, required: true }],
    loadProcessor: () =>
      loadTextEngine().then((m) => async (ctx) => ({
        type: 'text',
        filename: `${preset.id}.txt`,
        text: m.convertTextCase(ctx.getString('text'), preset.mode),
      })),
  })),
  {
    id: 'remove-duplicate-lines',
    title: 'Remove Duplicate Lines',
    description: 'Deduplicate lists and copied notes with case/blank options.',
    category: 'text',
    icon: 'ListX',
    acceptedMimeTypes: TEXT_MIME,
    keywords: ['dedupe', 'unique', 'duplicate', 'lines', 'list'],
    outputType: 'text',
    actionLabel: 'Deduplicate',
    inputs: [
      { id: 'text', type: 'textarea', label: 'Lines input', rows: 6, required: true },
      { id: 'caseSensitive', type: 'toggle', label: 'Case sensitive', defaultValue: true },
      { id: 'dropEmpty', type: 'toggle', label: 'Drop empty lines', defaultValue: true },
    ],
    loadProcessor: () =>
      loadTextEngine().then((m) => async (ctx) =>
        m.removeDuplicateLines(ctx.getString('text'), {
          caseSensitive: ctx.getBoolean('caseSensitive', true),
          dropEmpty: ctx.getBoolean('dropEmpty', true),
        })
      ),
  },
  {
    id: 'sort-lines-asc',
    title: 'Sort Lines A → Z',
    description: 'Alphabetically sort any list or copied notes offline.',
    category: 'text',
    icon: 'ListOrdered',
    acceptedMimeTypes: TEXT_MIME,
    keywords: ['sort', 'alphabetical', 'order', 'lines'],
    outputType: 'text',
    actionLabel: 'Sort A → Z',
    inputs: [{ id: 'text', type: 'textarea', label: 'Lines input', rows: 6, required: true }],
    loadProcessor: () => loadTextEngine().then((m) => async (ctx) => m.sortLines(ctx.getString('text'), 'asc')),
  },
  {
    id: 'fancy-unicode-text',
    title: 'Fancy Bold / Italic Text',
    description: 'Convert plain text into bold, italic, or monospace Unicode for WhatsApp & IG.',
    category: 'text',
    icon: 'Sparkles',
    acceptedMimeTypes: TEXT_MIME,
    keywords: ['fancy', 'unicode', 'bold', 'italic', 'whatsapp', 'instagram', 'font'],
    outputType: 'text',
    actionLabel: 'Style Text',
    inputs: [
      { id: 'text', type: 'textarea', label: 'Plain text', rows: 4, placeholder: 'Type something catchy...', required: true },
      {
        id: 'style',
        type: 'select',
        label: 'Unicode style',
        defaultValue: 'bold',
        options: [
          { label: '𝐁𝐨𝐥𝐝', value: 'bold' },
          { label: '𝐼𝑡𝑎𝑙𝑖𝑐', value: 'italic' },
          { label: '𝑩𝒐𝒍𝒅 𝑰𝒕𝒂𝒍𝒊𝒄', value: 'boldItalic' },
          { label: '𝙼𝚘𝚗𝚘𝚜𝚙𝚊𝚌𝚎', value: 'monospace' },
        ],
      },
    ],
    loadProcessor: () =>
      loadTextEngine().then((m) => async (ctx) => {
        const s = ctx.getString('style', 'bold');
        const style = s === 'italic' || s === 'boldItalic' || s === 'monospace' ? s : 'bold';
        return m.generateFancyUnicodeText(ctx.getString('text'), style);
      }),
  },
  {
    id: 'extract-contacts',
    title: 'Extract Phones, Emails & Links',
    description: 'Pull phone numbers, email addresses & URLs out of messy forwarded messages.',
    category: 'text',
    icon: 'Phone',
    acceptedMimeTypes: TEXT_MIME,
    keywords: ['extract', 'phone', 'email', 'link', 'url', 'whatsapp', 'message', 'contacts'],
    outputType: 'text',
    actionLabel: 'Extract Details',
    inputs: [
      { id: 'text', type: 'textarea', label: 'Forwarded message / text', rows: 6, required: true },
    ],
    loadProcessor: () =>
      loadTextEngine().then((m) => async (ctx) => m.extractContactsFromMessage(ctx.getString('text'))),
  },
  {
    id: 'find-replace',
    title: 'Find & Replace',
    description: 'Bulk replace words or phrases across any block of text.',
    category: 'text',
    icon: 'Replace',
    acceptedMimeTypes: TEXT_MIME,
    keywords: ['find', 'replace', 'substitute'],
    outputType: 'text',
    actionLabel: 'Replace All',
    inputs: [
      { id: 'text', type: 'textarea', label: 'Source text', rows: 6, required: true },
      { id: 'find', type: 'text', label: 'Find', required: true },
      { id: 'replace', type: 'text', label: 'Replace with', defaultValue: '' },
      { id: 'caseSensitive', type: 'toggle', label: 'Case sensitive', defaultValue: false },
    ],
    loadProcessor: () =>
      loadTextEngine().then((m) => async (ctx) =>
        m.findAndReplace(ctx.getString('text'), ctx.getString('find'), ctx.getString('replace'), {
          caseSensitive: ctx.getBoolean('caseSensitive', false),
        })
      ),
  },
];
