import { useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Check,
  Copy,
  ExternalLink,
  Globe,
  IndianRupee,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Share2,
  User,
  Wifi,
} from 'lucide-react';
import { copyTextToClipboard, shareToolOutput } from '../lib/native';
import { friendlyError } from '../utils/friendlyError';
import type { ParsedQrType, ParsedScanResult } from '../utils/qrParser';

interface QrScanResultCardProps {
  parsed: ParsedScanResult;
  onScanAgain: () => void;
  onNotify?: (kind: 'success' | 'error' | 'info', msg: string) => void;
}

const TYPE_STYLE: Record<ParsedQrType, { badge: string; Icon: typeof Globe }> = {
  upi: {
    badge: 'bg-emerald-300 text-emerald-950 border-emerald-900 dark:bg-emerald-500/30 dark:text-emerald-200 dark:border-emerald-300',
    Icon: IndianRupee,
  },
  url: {
    badge: 'bg-sky-200 text-sky-950 border-sky-900 dark:bg-sky-500/30 dark:text-sky-200 dark:border-sky-300',
    Icon: Globe,
  },
  wifi: {
    badge: 'bg-violet-200 text-violet-950 border-violet-900 dark:bg-violet-500/30 dark:text-violet-200 dark:border-violet-300',
    Icon: Wifi,
  },
  vcard: {
    badge: 'bg-amber-200 text-amber-950 border-amber-900 dark:bg-amber-500/30 dark:text-amber-200 dark:border-amber-300',
    Icon: User,
  },
  email: {
    badge: 'bg-rose-200 text-rose-950 border-rose-900 dark:bg-rose-500/30 dark:text-rose-200 dark:border-rose-300',
    Icon: Mail,
  },
  phone: {
    badge: 'bg-teal-200 text-teal-950 border-teal-900 dark:bg-teal-500/30 dark:text-teal-200 dark:border-teal-300',
    Icon: Phone,
  },
  sms: {
    badge: 'bg-indigo-200 text-indigo-950 border-indigo-900 dark:bg-indigo-500/30 dark:text-indigo-200 dark:border-indigo-300',
    Icon: MessageSquare,
  },
  geo: {
    badge: 'bg-orange-200 text-orange-950 border-orange-900 dark:bg-orange-500/30 dark:text-orange-200 dark:border-orange-300',
    Icon: MapPin,
  },
  barcode: {
    badge: 'bg-amber-300 text-zinc-950 border-zinc-900 dark:bg-amber-500/30 dark:text-amber-200 dark:border-amber-300',
    Icon: Barcode,
  },
  text: {
    badge: 'bg-stone-200 text-stone-900 border-stone-800 dark:bg-zinc-600/45 dark:text-zinc-100 dark:border-zinc-400',
    Icon: Copy,
  },
};

export function QrScanResultCard({ parsed, onScanAgain, onNotify }: QrScanResultCardProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const style = TYPE_STYLE[parsed.type];
  const Icon = style.Icon;

  const handleCopy = async (value: string, key: string) => {
    try {
      await copyTextToClipboard(value);
      setCopiedId(key);
      onNotify?.('success', 'Copied to clipboard');
      window.setTimeout(() => setCopiedId((cur) => (cur === key ? null : cur)), 1600);
    } catch (err) {
      onNotify?.('error', friendlyError(err, 'Couldn’t copy that. Try again.'));
    }
  };

  const handleShare = async () => {
    try {
      await shareToolOutput({ title: parsed.title, text: parsed.rawValue });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      onNotify?.('error', friendlyError(err, 'Couldn’t open the share menu.'));
    }
  };

  return (
    <div className="wb-card space-y-3.5 rounded-3xl p-4 sm:p-5">
      {/* Header badge & format */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wide shadow-[1.5px_1.5px_0px_var(--wb-shadow)] ${style.badge}`}
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={2.5} />
          {parsed.badgeLabel}
        </span>
        <span className="rounded-lg border border-[var(--wb-border)] bg-[var(--wb-surface-alt)] px-2 py-0.5 text-[10px] font-bold wb-muted">
          {parsed.formatLabel}
        </span>
      </div>

      <h3 className="break-words text-lg font-black tracking-tight wb-ink">{parsed.title}</h3>

      {/* Clear Payment Safety Warning for UPI QRs */}
      {parsed.warning && (
        <div className="flex items-start gap-2 rounded-2xl border-[1.5px] border-amber-600 bg-amber-100 px-3 py-2 text-[11.5px] font-bold text-amber-950 dark:bg-amber-500/20 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
          <span>{parsed.warning}</span>
        </div>
      )}

      {/* Structured Parsed Fields */}
      <div className="space-y-2">
        {parsed.fields.map((field) => (
          <div
            key={field.label}
            className="wb-surface-alt flex items-center justify-between gap-2 rounded-2xl border-[1.5px] border-[var(--wb-border)] px-3 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-wide wb-muted">
                {field.label}
              </div>
              <div
                className={`mt-0.5 break-all text-[13px] font-bold wb-ink ${
                  field.monospace ? 'font-mono' : ''
                }`}
              >
                {field.value}
              </div>
            </div>
            {field.copyable && (
              <button
                type="button"
                aria-label={`Copy ${field.label}`}
                onClick={() => void handleCopy(field.value, field.label)}
                className="wb-card-sm wb-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"
              >
                {copiedId === field.label ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Primary Action Buttons */}
      <div className="grid grid-cols-2 gap-2 pt-1">
        {parsed.copyTarget && (
          <button
            type="button"
            onClick={() => void handleCopy(parsed.copyTarget!.value, '__main')}
            className="wb-btn-dark wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold"
          >
            {copiedId === '__main' ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            {parsed.copyTarget.label}
          </button>
        )}
        {parsed.primaryAction ? (
          <a
            href={parsed.primaryAction.href}
            target={parsed.primaryAction.external ? '_blank' : undefined}
            rel={parsed.primaryAction.external ? 'noopener noreferrer' : undefined}
            className="wb-btn-accent wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-black"
          >
            <ExternalLink className="h-4 w-4" />
            {parsed.primaryAction.label}
          </a>
        ) : (
          <button
            type="button"
            onClick={() => void handleShare()}
            className="wb-btn-accent wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-black"
          >
            <Share2 className="h-4 w-4" />
            Share
          </button>
        )}
      </div>

      <div className="flex gap-2">
        {parsed.primaryAction && (
          <button
            type="button"
            onClick={() => void handleShare()}
            className="wb-card-sm wb-press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold wb-ink"
          >
            <Share2 className="h-3.5 w-3.5 text-blue-500" />
            Share Raw
          </button>
        )}
        <button
          type="button"
          onClick={onScanAgain}
          className="wb-card-sm wb-press flex h-10 flex-1 items-center justify-center rounded-xl text-xs font-bold wb-ink"
        >
          Scan Another
        </button>
      </div>
    </div>
  );
}
