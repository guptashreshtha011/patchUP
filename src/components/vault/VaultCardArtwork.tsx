import { Check, Copy, Eye, EyeOff, KeyRound, Nfc, Paperclip, ShieldCheck } from 'lucide-react';
import type { VaultDocumentRecord } from '../../engines/vaultEngine';
import { formatMaskedIdentifier, getWalletCardTheme } from './walletStyle';

interface WalletCardFaceProps {
  record: VaultDocumentRecord;
  revealed?: boolean;
  copied?: boolean;
  compact?: boolean;
  onToggleReveal?: () => void;
  onCopy?: () => void;
  onClick?: () => void;
}

export function WalletCardFace({
  record,
  revealed = false,
  copied = false,
  compact = false,
  onToggleReveal,
  onCopy,
  onClick,
}: WalletCardFaceProps) {
  const theme = getWalletCardTheme(record);
  const displayNumber = record.numberValue?.trim()
    ? revealed
      ? record.numberValue.trim()
      : formatMaskedIdentifier(record)
    : record.attachments.length > 0
      ? `${record.attachments.length} encrypted file${record.attachments.length === 1 ? '' : 's'}`
      : 'No number saved';

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      style={{ background: theme.gradientStyle }}
      className={`relative overflow-hidden rounded-[20px] border border-white/15 shadow-[0_14px_30px_rgba(0,0,0,0.28)] select-none ${
        compact ? 'h-[126px] px-4 py-3.5' : 'aspect-[1.586/1] p-5'
      } ${onClick ? 'cursor-pointer' : ''} ${theme.textClass}`}
    >
      {/* Subtle glossy diagonal sheen */}
      <div
        className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full opacity-20"
        style={{
          background: 'radial-gradient(circle, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0) 70%)',
        }}
      />

      {/* Minimal rainbow strip for UPI / Bank cards */}
      {theme.accentStrip && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1.5"
          style={{ background: theme.accentStrip }}
        />
      )}

      <div className="relative flex h-full flex-col justify-between">
        {/* Top Row: Category Badge + Type / Quick Copy */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-sm ${theme.badgeClass}`}
            >
              {theme.kind === 'note' ? (
                <KeyRound className="h-2.5 w-2.5" />
              ) : theme.kind === 'aadhaar' || theme.kind === 'pan' ? (
                <ShieldCheck className="h-2.5 w-2.5" />
              ) : null}
              {theme.label}
            </span>
            {record.fromNfc && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9.5px] font-black tracking-wide ${theme.badgeClass}`}
              >
                <Nfc className="h-2.5 w-2.5" />
                NFC
              </span>
            )}
            {record.attachments.length > 0 && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${theme.badgeClass}`}
              >
                <Paperclip className="h-2.5 w-2.5" />
                {record.attachments.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {theme.networkHint && (
              <span className="text-xs font-black tracking-widest opacity-90">
                {theme.networkHint}
              </span>
            )}
            {onCopy && record.numberValue && (
              <button
                type="button"
                aria-label="Copy identifier"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopy();
                }}
                className={`flex h-7 w-7 items-center justify-center rounded-full border transition active:scale-90 ${theme.badgeClass}`}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
        </div>

        {/* Middle: Metallic EMV Chip for payment cards */}
        {!compact && theme.kind === 'card' && (
          <div className="my-1 flex items-center gap-2">
            <div className="h-7 w-10 rounded-md border border-amber-200/40 bg-gradient-to-br from-amber-200 via-yellow-300 to-amber-500 opacity-90 shadow-inner" />
          </div>
        )}

        {/* Bottom Row: Title + Masked Number + Reveal Toggle */}
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className={`truncate font-black tracking-tight ${compact ? 'text-[15px]' : 'text-[18px]'}`}>
              {record.title}
            </div>
            <div
              className={`mt-0.5 truncate font-mono font-bold tracking-wider tabular-nums ${
                compact ? 'text-[12px]' : 'text-[13.5px]'
              } ${theme.subTextClass}`}
            >
              {displayNumber}
            </div>
          </div>

          {onToggleReveal && record.numberValue && (
            <button
              type="button"
              aria-label={revealed ? 'Hide identifier' : 'Reveal identifier'}
              onClick={(e) => {
                e.stopPropagation();
                onToggleReveal();
              }}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition active:scale-90 ${theme.badgeClass}`}
            >
              {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function WalletCardMini({ record }: { record: VaultDocumentRecord }) {
  const theme = getWalletCardTheme(record);
  return (
    <div
      style={{ background: theme.gradientStyle }}
      className="relative flex h-11 w-16 shrink-0 items-end overflow-hidden rounded-xl border border-black/15 p-1.5 shadow-sm"
    >
      {theme.accentStrip && (
        <div
          className="absolute inset-x-0 bottom-0 h-1"
          style={{ background: theme.accentStrip }}
        />
      )}
      <span className={`truncate text-[8px] font-black uppercase tracking-wide opacity-90 ${theme.textClass}`}>
        {theme.networkHint ?? theme.label.split(' ')[0]}
      </span>
    </div>
  );
}
