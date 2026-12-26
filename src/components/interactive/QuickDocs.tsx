import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clipboard } from '@capacitor/clipboard';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  CalendarClock,
  Check,
  CheckSquare,
  Code2,
  Copy,
  Eye,
  FileDown,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Palette,
  Quote,
  Redo2,
  Search,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
} from 'lucide-react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { pushBackHandler } from '../../lib/backButtonStack';
import { resolveFileMimeType } from '../../lib/shareIntentHandler';
import { friendlyError } from '../../utils/friendlyError';
import type { CustomToolProps } from '../../types/tool';
import { OfficeDraftsScreen, type TemplateOption } from './OfficeDraftsScreen';

const DOCS_FILES_KEY = 'patchup_docs_files_v1';
const LEGACY_DOCS_KEY = 'patchup_docs_draft_v1';

interface DocRecord {
  id: string;
  title: string;
  html: string;
  updatedAt: number;
}

const DOC_TEMPLATES: Array<TemplateOption & { title: string; html: string }> = [
  {
    id: 'blank',
    label: 'Blank Doc',
    description: 'Start fresh with a clean page.',
    title: 'Untitled Document',
    html: '<p></p>',
  },
  {
    id: 'meeting',
    label: 'Meeting Notes',
    description: 'Agenda, attendees & action items.',
    title: 'Meeting Notes',
    html:
      '<h1>Meeting Notes</h1><p><strong>Date:</strong> Today &nbsp;|&nbsp; <strong>Attendees:</strong> Team</p><h2>Agenda</h2><ul><li>Key updates</li><li>Open questions</li></ul><h2>Action Items</h2><ol><li>Owner — Next step</li></ol>',
  },
  {
    id: 'letter',
    label: 'Formal Letter',
    description: 'Clean letter with date & sign-off.',
    title: 'Formal Letter',
    html:
      '<p>Date: Today</p><p><strong>To,</strong><br/>Recipient Name<br/>Address</p><p><strong>Subject:</strong> Brief subject</p><p>Dear Recipient,</p><p>Write your message clearly here.</p><p>Sincerely,<br/>Your Name</p>',
  },
  {
    id: 'brief',
    label: 'Project Brief',
    description: 'Goal, scope, timeline & milestones.',
    title: 'Project Brief',
    html:
      '<h1>Project Brief</h1><h2>Goal</h2><p>Describe what you are building and why it matters.</p><h2>Timeline</h2><table><tbody><tr><th>Phase</th><th>Target</th></tr><tr><td>Kickoff</td><td>Week 1</td></tr><tr><td>Launch</td><td>Week 3</td></tr></tbody></table>',
  },
  {
    id: 'todo',
    label: 'To-Do Checklist',
    description: 'Interactive tap-to-tick checklist.',
    title: 'To-Do Checklist',
    html:
      '<h1>To-Do List</h1><p><label class="qd-check"><input type="checkbox" /> <span>First task</span></label></p><p><label class="qd-check"><input type="checkbox" /> <span>Second task</span></label></p><p><label class="qd-check"><input type="checkbox" /> <span>Third task</span></label></p>',
  },
];

const TEXT_COLORS = ['#18181b', '#e11d48', '#2563eb', '#059669', '#d97706', '#7c3aed'];
const HIGHLIGHT_COLORS = ['transparent', '#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#fed7aa'];

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/\u20B9/g, 'Rs.')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inUl = false;
  let inOl = false;
  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      closeLists();
      continue;
    }
    if (line.startsWith('### ')) {
      closeLists();
      out.push(`<h3>${escapeHtml(line.slice(4))}</h3>`);
    } else if (line.startsWith('## ')) {
      closeLists();
      out.push(`<h2>${escapeHtml(line.slice(3))}</h2>`);
    } else if (line.startsWith('# ')) {
      closeLists();
      out.push(`<h1>${escapeHtml(line.slice(2))}</h1>`);
    } else if (line.startsWith('> ')) {
      closeLists();
      out.push(`<blockquote>${escapeHtml(line.slice(2))}</blockquote>`);
    } else if (/^[-*]\s+/.test(line)) {
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul>');
        inUl = true;
      }
      out.push(`<li>${escapeHtml(line.replace(/^[-*]\s+/, ''))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol>');
        inOl = true;
      }
      out.push(`<li>${escapeHtml(line.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      closeLists();
      const formatted = escapeHtml(line)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/`(.+?)`/g, '<code>$1</code>');
      out.push(`<p>${formatted}</p>`);
    }
  }
  closeLists();
  return out.join('') || '<p></p>';
}

function htmlToPlainText(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html;
  return (div.innerText || div.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

function htmlToMarkdown(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html;
  const lines: string[] = [];

  const walk = (node: ChildNode): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(walk).join('');

    if (tag === 'h1') {
      lines.push(`# ${inner.trim()}`, '');
      return '';
    }
    if (tag === 'h2') {
      lines.push(`## ${inner.trim()}`, '');
      return '';
    }
    if (tag === 'h3') {
      lines.push(`### ${inner.trim()}`, '');
      return '';
    }
    if (tag === 'blockquote') {
      lines.push(`> ${inner.trim()}`, '');
      return '';
    }
    if (tag === 'hr') {
      lines.push('---', '');
      return '';
    }
    if (tag === 'p' || tag === 'div') {
      if (inner.trim()) lines.push(inner.trim(), '');
      return '';
    }
    if (tag === 'ul') {
      Array.from(el.children).forEach((li) => lines.push(`- ${(li.textContent || '').trim()}`));
      lines.push('');
      return '';
    }
    if (tag === 'ol') {
      Array.from(el.children).forEach((li, i) =>
        lines.push(`${i + 1}. ${(li.textContent || '').trim()}`)
      );
      lines.push('');
      return '';
    }
    if (tag === 'strong' || tag === 'b') return `**${inner}**`;
    if (tag === 'em' || tag === 'i') return `*${inner}*`;
    if (tag === 'code') return `\`${inner}\``;
    if (tag === 'br') return '\n';
    return inner;
  };

  Array.from(div.childNodes).forEach((n) => {
    const res = walk(n);
    if (res && res.trim()) lines.push(res.trim(), '');
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function loadDocsLibrary(): DocRecord[] {
  try {
    const raw = localStorage.getItem(DOCS_FILES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DocRecord[];
      if (Array.isArray(parsed)) return parsed;
    }
    // Migrate legacy single-draft key if present
    const legacyRaw = localStorage.getItem(LEGACY_DOCS_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as { drafts?: DocRecord[] };
      if (Array.isArray(legacy?.drafts) && legacy.drafts.length > 0) {
        localStorage.setItem(DOCS_FILES_KEY, JSON.stringify(legacy.drafts));
        return legacy.drafts;
      }
    }
  } catch {
    // ignore corrupt local state
  }
  return [];
}

function saveDocsLibrary(list: DocRecord[]): string | null {
  try {
    localStorage.setItem(DOCS_FILES_KEY, JSON.stringify(list.slice(0, 20)));
    return null;
  } catch (err) {
    return friendlyError(
      err,
      'Your phone storage for drafts is full. Delete an old draft or remove a large image.'
    );
  }
}

function toSafeFileName(raw: string, fallback: string): string {
  return raw.replace(/[^\w\-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || fallback;
}

async function resizeImageToDataUrl(file: File, maxDim = 900): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Image load failed'));
      i.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function QuickDocs({ initialFiles, onResult }: CustomToolProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const autoLoadedKeyRef = useRef<string | null>(null);

  const [docs, setDocs] = useState<DocRecord[]>(() => loadDocsLibrary());
  const [activeDocId, setActiveDocId] = useState<string | null>(null);

  const [title, setTitle] = useState('Untitled Document');
  const [html, setHtml] = useState('<p></p>');
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  // UI toggles
  const [pagePreview, setPagePreview] = useState(false);
  const [showFind, setShowFind] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [showColorMenu, setShowColorMenu] = useState<'text' | 'highlight' | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openDocument = useCallback((doc: DocRecord) => {
    setActiveDocId(doc.id);
    setTitle(doc.title);
    setHtml(doc.html || '<p></p>');
    setError(null);
    setShowFind(false);
    setShowColorMenu(null);
  }, []);

  // Sync contentEditable DOM when switching activeDocId
  useEffect(() => {
    if (activeDocId && editorRef.current && editorRef.current.innerHTML !== html) {
      editorRef.current.innerHTML = html;
    }
  }, [activeDocId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-save active document
  useEffect(() => {
    if (!activeDocId) return;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      setDocs((prev) => {
        const next = prev.map((d) =>
          d.id === activeDocId
            ? { ...d, title: title.trim() || 'Untitled Document', html, updatedAt: Date.now() }
            : d
        );
        const errMsg = saveDocsLibrary(next);
        if (errMsg) setError(errMsg);
        return next;
      });
      setSaveState('saved');
    }, 350);
    return () => window.clearTimeout(timer);
  }, [activeDocId, title, html]);

  // Android hardware Back button stack
  useEffect(() => {
    if (!activeDocId && !showFind && !showColorMenu) return;
    return pushBackHandler(() => {
      if (showColorMenu) {
        setShowColorMenu(null);
        return true;
      }
      if (showFind) {
        setShowFind(false);
        return true;
      }
      if (pagePreview) {
        setPagePreview(false);
        return true;
      }
      if (activeDocId) {
        setActiveDocId(null);
        return true;
      }
      return false;
    });
  }, [activeDocId, showFind, showColorMenu, pagePreview]);

  const createNewDoc = useCallback((nextTitle: string, nextHtml: string) => {
    const record: DocRecord = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: nextTitle,
      html: nextHtml || '<p></p>',
      updatedAt: Date.now(),
    };
    setDocs((prev) => {
      const next = [record, ...prev].slice(0, 20);
      saveDocsLibrary(next);
      return next;
    });
    openDocument(record);
  }, [openDocument]);

  const importDocFile = useCallback(
    async (file: File) => {
      setBusy(true);
      setError(null);
      try {
        const lower = file.name.toLowerCase();
        const baseTitle = file.name.replace(/\.[^.]+$/, '') || 'Imported Document';
        if (lower.endsWith('.docx')) {
          const mammoth = await import('mammoth');
          const buf = await file.arrayBuffer();
          const res = await mammoth.convertToHtml({ arrayBuffer: buf });
          createNewDoc(baseTitle, res.value || '<p></p>');
        } else if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
          const text = await file.text();
          createNewDoc(baseTitle, markdownToHtml(text));
        } else if (
          lower.endsWith('.txt') ||
          resolveFileMimeType(file.name, file.type).startsWith('text/')
        ) {
          const text = await file.text();
          const paras = text
            .replace(/\r\n/g, '\n')
            .split('\n')
            .map((l) => `<p>${escapeHtml(l) || '<br/>'}</p>`)
            .join('');
          createNewDoc(baseTitle, paras || '<p></p>');
        } else {
          setError("Couldn't open this file. Try a different .docx, .md, or .txt file.");
        }
      } catch {
        setError("Couldn't open this file. Try a different .docx, .md, or .txt file.");
      } finally {
        setBusy(false);
      }
    },
    [createNewDoc]
  );

  useEffect(() => {
    const first = initialFiles?.[0];
    if (!first) return;
    const key = `${first.name}:${first.size}:${first.lastModified}`;
    if (autoLoadedKeyRef.current === key) return;
    autoLoadedKeyRef.current = key;
    void importDocFile(first);
  }, [initialFiles, importDocFile]);

  const syncFromEditor = () => {
    if (editorRef.current) setHtml(editorRef.current.innerHTML);
  };

  const exec = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    syncFromEditor();
  };

  const insertHtmlAtCursor = (snippet: string) => {
    editorRef.current?.focus();
    document.execCommand('insertHTML', false, snippet);
    syncFromEditor();
  };

  const handleInsertTable = () => {
    insertHtmlAtCursor(
      '<table style="width:100%;border-collapse:collapse;margin:8px 0;"><tbody><tr><th style="border:1px solid #999;padding:6px;">Header 1</th><th style="border:1px solid #999;padding:6px;">Header 2</th></tr><tr><td style="border:1px solid #999;padding:6px;">Cell 1</td><td style="border:1px solid #999;padding:6px;">Cell 2</td></tr></tbody></table><p></p>'
    );
  };

  const handleInsertCheckbox = () => {
    insertHtmlAtCursor(
      '<p><label class="qd-check"><input type="checkbox" /> <span>Task item</span></label></p>'
    );
  };

  const handleInsertImage = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      insertHtmlAtCursor(
        `<p><img src="${dataUrl}" alt="Inserted image" style="max-width:100%;border-radius:10px;margin:6px 0;" /></p>`
      );
    } catch {
      setError("Couldn't add that image. Try a smaller photo.");
    }
  };

  const handleFindReplaceAll = () => {
    if (!findText) return;
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'g');
    const nextHtml = html.replace(regex, escapeHtml(replaceText));
    setHtml(nextHtml);
    if (editorRef.current) editorRef.current.innerHTML = nextHtml;
  };

  const plainText = useMemo(() => htmlToPlainText(html), [html]);
  const wordCount = useMemo(() => {
    const trimmed = plainText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [plainText]);
  const charCount = plainText.length;
  const readingMins = Math.max(1, Math.ceil(wordCount / 200));

  const buildPdfForDoc = useCallback(
    async (targetTitle: string, targetHtml: string) => {
      const doc = await PDFDocument.create();
      const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
      const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
      const pageW = 595;
      const pageH = 842;
      const margin = 48;
      const maxWidth = pageW - margin * 2;
      let page = doc.addPage([pageW, pageH]);
      let y = pageH - margin;

      const ensureSpace = (needed: number) => {
        if (y - needed < margin) {
          page = doc.addPage([pageW, pageH]);
          y = pageH - margin;
        }
      };

      const drawWrapped = (
        rawText: string,
        size: number,
        bold: boolean,
        align: 'left' | 'center' | 'right' | 'justify' = 'left',
        gapAfter = 7,
        indent = 0
      ) => {
        const text = sanitizeWinAnsi(rawText).trim();
        if (!text) {
          y -= size * 0.6;
          return;
        }
        const font = bold ? fontBold : fontRegular;
        const availW = maxWidth - indent;
        const words = text.split(/\s+/);
        const lines: string[] = [];
        let cur = '';
        for (const w of words) {
          const test = cur ? `${cur} ${w}` : w;
          if (font.widthOfTextAtSize(test, size) > availW && cur) {
            lines.push(cur);
            cur = w;
          } else {
            cur = test;
          }
        }
        if (cur) lines.push(cur);

        const lineHeight = size * 1.42;
        for (const line of lines) {
          ensureSpace(lineHeight);
          const lineW = font.widthOfTextAtSize(line, size);
          const x =
            align === 'center'
              ? Math.max(margin, (pageW - lineW) / 2)
              : align === 'right'
                ? Math.max(margin, pageW - margin - lineW)
                : margin + indent;
          page.drawText(line, { x, y: y - size, size, font, color: rgb(0.1, 0.1, 0.12) });
          y -= lineHeight;
        }
        y -= gapAfter;
      };

      drawWrapped(targetTitle || 'Untitled Document', 18, true, 'left', 12);

      const container = document.createElement('div');
      container.innerHTML = targetHtml;
      for (const node of Array.from(container.childNodes)) {
        if (node.nodeType === Node.TEXT_NODE) {
          if (node.textContent?.trim()) drawWrapped(node.textContent, 11.5, false);
          continue;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();
        const align = (el.style.textAlign || 'left') as 'left' | 'center' | 'right' | 'justify';

        if (tag === 'h1') {
          drawWrapped(el.innerText || '', 16, true, align, 9);
        } else if (tag === 'h2') {
          drawWrapped(el.innerText || '', 13.5, true, align, 7);
        } else if (tag === 'h3') {
          drawWrapped(el.innerText || '', 12, true, align, 6);
        } else if (tag === 'blockquote') {
          drawWrapped(el.innerText || '', 11, false, 'left', 8, 16);
        } else if (tag === 'hr') {
          ensureSpace(14);
          page.drawLine({
            start: { x: margin, y: y - 4 },
            end: { x: pageW - margin, y: y - 4 },
            thickness: 0.8,
            color: rgb(0.7, 0.7, 0.74),
          });
          y -= 14;
        } else if (tag === 'ul') {
          Array.from(el.children).forEach((li) =>
            drawWrapped(`* ${li.textContent || ''}`, 11.5, false, 'left', 4, 8)
          );
          y -= 5;
        } else if (tag === 'ol') {
          Array.from(el.children).forEach((li, i) =>
            drawWrapped(`${i + 1}. ${li.textContent || ''}`, 11.5, false, 'left', 4, 8)
          );
          y -= 5;
        } else if (tag === 'table') {
          const rows = Array.from(el.querySelectorAll('tr'));
          for (const tr of rows) {
            const cells = Array.from(tr.children);
            const colW = maxWidth / Math.max(1, cells.length);
            ensureSpace(22);
            cells.forEach((cell, ci) => {
              const x = margin + ci * colW;
              page.drawRectangle({
                x,
                y: y - 20,
                width: colW,
                height: 20,
                borderColor: rgb(0.75, 0.75, 0.78),
                borderWidth: 0.6,
              });
              const txt = sanitizeWinAnsi(cell.textContent || '').slice(0, 32);
              if (txt) {
                page.drawText(txt, {
                  x: x + 4,
                  y: y - 14,
                  size: 9.5,
                  font: cell.tagName.toLowerCase() === 'th' ? fontBold : fontRegular,
                  color: rgb(0.12, 0.12, 0.15),
                });
              }
            });
            y -= 20;
          }
          y -= 8;
        } else {
          // Check for embedded images inside paragraph
          const imgs = Array.from(el.querySelectorAll('img'));
          for (const imgEl of imgs) {
            const src = imgEl.getAttribute('src') || '';
            if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/png')) {
              try {
                const resp = await fetch(src);
                const bytes = new Uint8Array(await resp.arrayBuffer());
                const embedded = src.startsWith('data:image/png')
                  ? await doc.embedPng(bytes)
                  : await doc.embedJpg(bytes);
                const scale = Math.min(1, maxWidth / embedded.width, 220 / embedded.height);
                const dw = embedded.width * scale;
                const dh = embedded.height * scale;
                ensureSpace(dh + 10);
                page.drawImage(embedded, { x: margin, y: y - dh, width: dw, height: dh });
                y -= dh + 10;
              } catch {
                // Skip unreadable image
              }
            }
          }
          const txt = el.innerText || '';
          if (txt.trim()) drawWrapped(txt, 11.5, false, align, 7);
        }
      }

      const bytes = await doc.save();
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], { type: 'application/pdf' });
      const safeName = toSafeFileName(targetTitle, 'document');
      return {
        type: 'preview' as const,
        file: {
          name: `${safeName}.pdf`,
          mimeType: 'application/pdf',
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Words', value: String(htmlToPlainText(targetHtml).split(/\s+/).filter(Boolean).length) },
          { label: 'Format', value: 'A4 PDF' },
        ],
      };
    },
    []
  );

  const handleExportPdf = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await buildPdfForDoc(title, html);
      onResult?.(res);
    } catch {
      setError("Couldn't create the PDF. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleExportDocx = async () => {
    setBusy(true);
    setError(null);
    try {
      const { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } = await import(
        'docx'
      );
      const container = document.createElement('div');
      container.innerHTML = html;

      const buildRuns = (el: HTMLElement) => {
        const runs: InstanceType<typeof TextRun>[] = [];
        const walkInline = (
          node: ChildNode,
          styles: { bold?: boolean; italics?: boolean; underline?: boolean; strike?: boolean }
        ) => {
          if (node.nodeType === Node.TEXT_NODE) {
            if (node.textContent) {
              runs.push(
                new TextRun({
                  text: node.textContent,
                  bold: styles.bold,
                  italics: styles.italics,
                  underline: styles.underline ? {} : undefined,
                  strike: styles.strike,
                })
              );
            }
            return;
          }
          if (node.nodeType !== Node.ELEMENT_NODE) return;
          const child = node as HTMLElement;
          const tag = child.tagName.toLowerCase();
          if (tag === 'br') {
            runs.push(new TextRun({ break: 1 }));
            return;
          }
          const next = {
            bold: styles.bold || tag === 'strong' || tag === 'b',
            italics: styles.italics || tag === 'em' || tag === 'i',
            underline: styles.underline || tag === 'u',
            strike: styles.strike || tag === 's' || tag === 'strike' || tag === 'del',
          };
          Array.from(child.childNodes).forEach((c) => walkInline(c, next));
        };
        Array.from(el.childNodes).forEach((c) => walkInline(c, {}));
        return runs.length > 0 ? runs : [new TextRun('')];
      };

      const paragraphs: InstanceType<typeof Paragraph>[] = [
        new Paragraph({ text: title || 'Untitled Document', heading: HeadingLevel.TITLE }),
      ];

      Array.from(container.childNodes).forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE) {
          if (node.textContent?.trim()) {
            paragraphs.push(new Paragraph({ children: [new TextRun(node.textContent)] }));
          }
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();
        const alignVal =
          el.style.textAlign === 'center'
            ? AlignmentType.CENTER
            : el.style.textAlign === 'right'
              ? AlignmentType.RIGHT
              : el.style.textAlign === 'justify'
                ? AlignmentType.JUSTIFIED
                : AlignmentType.LEFT;

        if (tag === 'h1') {
          paragraphs.push(
            new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: alignVal, children: buildRuns(el) })
          );
        } else if (tag === 'h2') {
          paragraphs.push(
            new Paragraph({ heading: HeadingLevel.HEADING_2, alignment: alignVal, children: buildRuns(el) })
          );
        } else if (tag === 'h3') {
          paragraphs.push(
            new Paragraph({ heading: HeadingLevel.HEADING_3, alignment: alignVal, children: buildRuns(el) })
          );
        } else if (tag === 'ul') {
          Array.from(el.children).forEach((li) =>
            paragraphs.push(new Paragraph({ bullet: { level: 0 }, children: buildRuns(li as HTMLElement) }))
          );
        } else if (tag === 'ol') {
          Array.from(el.children).forEach((li, i) =>
            paragraphs.push(
              new Paragraph({ children: [new TextRun(`${i + 1}. `), ...buildRuns(li as HTMLElement)] })
            )
          );
        } else {
          paragraphs.push(new Paragraph({ alignment: alignVal, children: buildRuns(el) }));
        }
      });

      const doc = new Document({ sections: [{ children: paragraphs }] });
      const blob = await Packer.toBlob(doc);
      const safeName = toSafeFileName(title, 'document');
      onResult?.({
        type: 'file',
        file: {
          name: `${safeName}.docx`,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          data: blob,
        },
        meta: [
          { label: 'Words', value: String(wordCount) },
          { label: 'Format', value: 'Word (.docx)' },
        ],
      });
    } catch {
      setError("Couldn't create the Word file. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleExportText = (ext: 'txt' | 'md') => {
    const content = ext === 'md' ? `# ${title}\n\n${htmlToMarkdown(html)}` : `${title}\n\n${plainText}`;
    const blob = new Blob([content], { type: ext === 'md' ? 'text/markdown' : 'text/plain' });
    const safeName = (title || 'document').replace(/[^\w\-]+/g, '-').toLowerCase();
    onResult?.({
      type: 'file',
      file: { name: `${safeName}.${ext}`, mimeType: ext === 'md' ? 'text/markdown' : 'text/plain', data: blob },
      meta: [
        { label: 'Words', value: String(wordCount) },
        { label: 'Format', value: ext === 'md' ? 'Markdown (.md)' : 'Plain Text (.txt)' },
      ],
    });
  };

  const handleCopyText = async () => {
    try {
      await Clipboard.write({ string: plainText });
    } catch {
      await navigator.clipboard?.writeText(plainText).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  // Screen 1: Local Files / Drafts Manager
  if (!activeDocId) {
    return (
      <OfficeDraftsScreen
        toolLabel="Doc"
        accentIcon="doc"
        accept=".txt,.md,.markdown,.docx,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        templates={DOC_TEMPLATES}
        drafts={docs.map((d) => {
          const words = htmlToPlainText(d.html).split(/\s+/).filter(Boolean).length;
          return {
            id: d.id,
            title: d.title,
            updatedAt: d.updatedAt,
            summary: `${words} ${words === 1 ? 'word' : 'words'}`,
          };
        })}
        onCreateBlank={() => createNewDoc('Untitled Document', '<p></p>')}
        onSelectTemplate={(tplId) => {
          const tpl = DOC_TEMPLATES.find((t) => t.id === tplId) ?? DOC_TEMPLATES[0];
          createNewDoc(tpl.title, tpl.html);
        }}
        onImportFile={(f) => void importDocFile(f)}
        onOpenDraft={(id) => {
          const found = docs.find((d) => d.id === id);
          if (found) openDocument(found);
        }}
        onRenameDraft={(id, newTitle) => {
          setDocs((prev) => {
            const next = prev.map((d) => (d.id === id ? { ...d, title: newTitle, updatedAt: Date.now() } : d));
            saveDocsLibrary(next);
            return next;
          });
        }}
        onDuplicateDraft={(id) => {
          const src = docs.find((d) => d.id === id);
          if (src) createNewDoc(`${src.title} (Copy)`, src.html);
        }}
        onShareDraft={(id) => {
          const src = docs.find((d) => d.id === id);
          if (!src) return;
          void buildPdfForDoc(src.title, src.html).then((res) => onResult?.(res));
        }}
        onDeleteDraft={(id) => {
          setDocs((prev) => {
            const next = prev.filter((d) => d.id !== id);
            saveDocsLibrary(next);
            return next;
          });
        }}
        busy={busy}
        error={error}
      />
    );
  }

  // Screen 2: Mobile Rich Text Editor
  return (
    <div className="space-y-3 pb-safe pb-6">
      {/* Top Bar: Back to Files, Save Status, Preview Toggle, Find */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setActiveDocId(null)}
          className="wb-card-sm wb-press inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold wb-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Files
        </button>

        <span className="text-[11px] font-bold wb-muted">
          {saveState === 'saving' ? 'Saving…' : 'Saved'}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPagePreview((v) => !v)}
            className={`wb-card-sm wb-press inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-[11px] font-extrabold ${
              pagePreview ? 'bg-orange-500 text-white' : 'wb-ink'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            {pagePreview ? 'Edit' : 'A4 View'}
          </button>
          <button
            type="button"
            onClick={() => setShowFind((v) => !v)}
            aria-label="Find and replace"
            className={`wb-card-sm wb-press flex h-9 w-9 items-center justify-center rounded-xl ${
              showFind ? 'bg-orange-500 text-white' : 'wb-ink'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Find & Replace Drawer */}
      {showFind && (
        <div className="wb-card-sm space-y-2 rounded-2xl p-3">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={findText}
              onChange={(e) => setFindText(e.target.value)}
              placeholder="Find text..."
              className="wb-surface-alt h-9 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2.5 text-xs font-bold wb-ink outline-none"
            />
            <input
              type="text"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              placeholder="Replace with..."
              className="wb-surface-alt h-9 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2.5 text-xs font-bold wb-ink outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowFind(false)}
              className="wb-surface-alt rounded-xl border border-[var(--wb-border)] px-3 py-1.5 text-[11px] font-bold wb-muted"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!findText}
              onClick={handleFindReplaceAll}
              className="wb-btn-accent rounded-xl px-3 py-1.5 text-[11px] font-black disabled:opacity-40"
            >
              Replace All
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border-[1.5px] border-rose-500 bg-rose-100 px-3.5 py-2.5 text-xs font-bold text-rose-900 dark:bg-rose-500/20 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Document Card */}
      <div className="wb-card overflow-hidden rounded-3xl">
        <div className="border-b-[1.5px] border-[var(--wb-border)] px-4 py-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Document title..."
            className="w-full bg-transparent text-base font-black outline-none wb-ink placeholder:wb-muted"
          />
        </div>

        {/* Scrollable Pinned Formatting Toolbar */}
        {!pagePreview && (
          <div className="no-scrollbar wb-surface-alt flex items-center gap-1 overflow-x-auto border-b-[1.5px] border-[var(--wb-border)] px-2.5 py-2">
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('undo')} aria-label="Undo" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Undo2 className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('redo')} aria-label="Redo" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Redo2 className="h-4 w-4" /></button>

            <span className="mx-1 h-5 w-[1.5px] shrink-0 bg-[var(--wb-border)] opacity-30" />

            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('formatBlock', '<p>')} className="wb-card-sm flex h-9 shrink-0 items-center rounded-xl px-2 text-[11px] font-extrabold wb-ink">Normal</button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('formatBlock', '<h1>')} aria-label="Heading 1" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Heading1 className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('formatBlock', '<h2>')} aria-label="Heading 2" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Heading2 className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('formatBlock', '<h3>')} aria-label="Heading 3" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Heading3 className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('formatBlock', '<blockquote>')} aria-label="Quote" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Quote className="h-4 w-4" /></button>

            <span className="mx-1 h-5 w-[1.5px] shrink-0 bg-[var(--wb-border)] opacity-30" />

            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('bold')} aria-label="Bold" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Bold className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('italic')} aria-label="Italic" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Italic className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('underline')} aria-label="Underline" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Underline className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('strikeThrough')} aria-label="Strikethrough" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Strikethrough className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertHtmlAtCursor('<code>code</code>')} aria-label="Inline code" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Code2 className="h-4 w-4" /></button>

            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setShowColorMenu((m) => (m === 'text' ? null : 'text'))} aria-label="Text color" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Palette className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setShowColorMenu((m) => (m === 'highlight' ? null : 'highlight'))} aria-label="Highlight color" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Highlighter className="h-4 w-4" /></button>

            <span className="mx-1 h-5 w-[1.5px] shrink-0 bg-[var(--wb-border)] opacity-30" />

            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyLeft')} aria-label="Align left" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><AlignLeft className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyCenter')} aria-label="Align center" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><AlignCenter className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyRight')} aria-label="Align right" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><AlignRight className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyFull')} aria-label="Justify" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><AlignJustify className="h-4 w-4" /></button>

            <span className="mx-1 h-5 w-[1.5px] shrink-0 bg-[var(--wb-border)] opacity-30" />

            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertUnorderedList')} aria-label="Bullet list" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><List className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertOrderedList')} aria-label="Numbered list" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><ListOrdered className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleInsertCheckbox} aria-label="Checklist item" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><CheckSquare className="h-4 w-4" /></button>

            <span className="mx-1 h-5 w-[1.5px] shrink-0 bg-[var(--wb-border)] opacity-30" />

            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertHorizontalRule')} aria-label="Divider" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Minus className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleInsertTable} aria-label="Insert table" className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"><Table2 className="h-4 w-4" /></button>
            <label className="wb-card-sm flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl wb-ink" aria-label="Insert image">
              <ImagePlus className="h-4 w-4" />
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void handleInsertImage(e.target.files?.[0] ?? null); e.target.value = ''; }} />
            </label>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertHtmlAtCursor(`<span>${new Date().toLocaleString()}</span>`)}
              aria-label="Insert date and time"
              className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"
            >
              <CalendarClock className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Color Swatches Row */}
        {showColorMenu && !pagePreview && (
          <div className="wb-surface-alt flex items-center gap-2 border-b-[1.5px] border-[var(--wb-border)] px-3 py-2">
            <span className="text-[11px] font-bold wb-muted">
              {showColorMenu === 'text' ? 'Text:' : 'Highlight:'}
            </span>
            {(showColorMenu === 'text' ? TEXT_COLORS : HIGHLIGHT_COLORS).map((clr) => (
              <button
                key={clr}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  exec(showColorMenu === 'text' ? 'foreColor' : 'hiliteColor', clr);
                  setShowColorMenu(null);
                }}
                style={{ backgroundColor: clr === 'transparent' ? '#ffffff' : clr }}
                className="h-6 w-6 rounded-full border-[1.5px] border-[var(--wb-border)]"
                aria-label={`Color ${clr}`}
              />
            ))}
          </div>
        )}

        {/* Writing Area or A4 Page Preview */}
        {pagePreview ? (
          <div className="bg-zinc-200 p-4 dark:bg-zinc-900">
            <div className="mx-auto min-h-[340px] max-w-[595px] rounded-xl border border-zinc-300 bg-white p-6 text-zinc-900 shadow-md">
              <h1 className="mb-3 text-xl font-black">{title}</h1>
              <div
                dangerouslySetInnerHTML={{ __html: html }}
                className="text-[13px] leading-relaxed [&_blockquote]:border-l-4 [&_blockquote]:border-zinc-300 [&_blockquote]:pl-3 [&_h1]:mb-2 [&_h1]:text-lg [&_h1]:font-black [&_h2]:mb-1.5 [&_h2]:text-base [&_h2]:font-extrabold [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2 [&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-zinc-300 [&_td]:p-1.5 [&_th]:border [&_th]:border-zinc-300 [&_th]:bg-zinc-100 [&_th]:p-1.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
              />
            </div>
          </div>
        ) : (
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={syncFromEditor}
            className="min-h-[260px] max-h-[48dvh] overflow-y-auto p-4 text-[14.5px] leading-relaxed outline-none wb-ink [&_blockquote]:border-l-4 [&_blockquote]:border-orange-400 [&_blockquote]:pl-3 [&_blockquote]:italic [&_code]:rounded [&_code]:bg-[var(--wb-surface-alt)] [&_code]:px-1 [&_code]:font-mono [&_code]:text-xs [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-black [&_h2]:mb-1.5 [&_h2]:text-base [&_h2]:font-extrabold [&_h3]:mb-1 [&_h3]:text-sm [&_h3]:font-extrabold [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
          />
        )}

        {/* Live Word / Character / Reading Time Strip */}
        <div className="wb-surface-alt flex items-center justify-between border-t-[1.5px] border-[var(--wb-border)] px-4 py-2 text-[11px] font-bold wb-muted">
          <span className="tabular-nums">
            {wordCount} words · {charCount} chars · ~{readingMins} min read
          </span>
          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="inline-flex items-center gap-1 font-extrabold wb-ink"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy
              </>
            )}
          </button>
        </div>
      </div>

      {/* Export Bar */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExportPdf()}
          className="wb-btn-accent wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-black disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
          Save as PDF
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExportDocx()}
          className="wb-btn-dark wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold disabled:opacity-50"
        >
          <FileText className="h-4 w-4" /> Export .docx
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => handleExportText('md')}
          className="wb-card-sm wb-press flex h-11 items-center justify-center rounded-xl text-xs font-extrabold wb-ink disabled:opacity-50"
        >
          Export .md
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => handleExportText('txt')}
          className="wb-card-sm wb-press flex h-11 items-center justify-center rounded-xl text-xs font-extrabold wb-ink disabled:opacity-50"
        >
          Export .txt
        </button>
      </div>
    </div>
  );
}
