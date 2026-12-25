import type { VaultCategoryId, VaultDocumentRecord } from '../../engines/vaultEngine';

export type WalletGroupId = 'cards' | 'upi' | 'ids' | 'tickets' | 'bills' | 'notes';

export interface WalletGroupMeta {
  id: WalletGroupId;
  label: string;
  shortLabel: string;
  defaultCategory: VaultCategoryId;
  defaultSubType: string;
  subTypeOptions: string[];
  accentBg: string;
}

export const WALLET_GROUPS: WalletGroupMeta[] = [
  {
    id: 'cards',
    label: 'Credit / Debit Cards',
    shortLabel: 'Cards',
    defaultCategory: 'cards',
    defaultSubType: 'Credit Card',
    subTypeOptions: ['Credit Card', 'Debit Card', 'Transit Card', 'Membership Card'],
    accentBg: 'from-zinc-800 via-slate-900 to-zinc-950',
  },
  {
    id: 'upi',
    label: 'UPI Accounts',
    shortLabel: 'UPI',
    defaultCategory: 'cards',
    defaultSubType: 'UPI Account',
    subTypeOptions: ['UPI Account', 'Bank Account', 'Net Banking', 'Wallet ID'],
    accentBg: 'from-indigo-600 via-sky-500 to-violet-600',
  },
  {
    id: 'ids',
    label: 'IDs & Documents',
    shortLabel: 'IDs & Docs',
    defaultCategory: 'identity',
    defaultSubType: 'Aadhaar / National ID',
    subTypeOptions: [
      'Aadhaar / National ID',
      'PAN Card',
      'Driving License',
      'Vehicle RC',
      'Passport',
      'Voter ID',
      'Employee ID',
      'Marksheet',
      'Degree Certificate',
    ],
    accentBg: 'from-amber-500 via-orange-500 to-emerald-600',
  },
  {
    id: 'tickets',
    label: 'Travel Tickets',
    shortLabel: 'Tickets',
    defaultCategory: 'other',
    defaultSubType: 'Travel Ticket',
    subTypeOptions: ['Travel Ticket', 'Flight Boarding Pass', 'Train Ticket', 'Hotel Booking', 'Event Pass'],
    accentBg: 'from-sky-500 to-blue-700',
  },
  {
    id: 'bills',
    label: 'Bills & Receipts',
    shortLabel: 'Bills',
    defaultCategory: 'other',
    defaultSubType: 'Bill / Receipt',
    subTypeOptions: ['Bill / Receipt', 'Warranty', 'Store Gift Card', 'E-Voucher', 'Insurance'],
    accentBg: 'from-emerald-500 to-teal-700',
  },
  {
    id: 'notes',
    label: 'Notes & Passwords',
    shortLabel: 'Notes',
    defaultCategory: 'other',
    defaultSubType: 'Password / Login',
    subTypeOptions: ['Password / Login', 'Secure Note', 'API / License Key', 'Recovery Codes', 'Wi-Fi Password'],
    accentBg: 'from-slate-700 via-slate-800 to-zinc-950',
  },
];

export const MORE_ADD_PRESETS: Array<{
  id: string;
  label: string;
  groupId: WalletGroupId;
  category: VaultCategoryId;
  subType: string;
}> = [
  { id: 'insurance', label: 'Insurance', groupId: 'bills', category: 'other', subType: 'Insurance' },
  { id: 'education', label: 'Education', groupId: 'ids', category: 'academic', subType: 'Marksheet' },
  { id: 'medical', label: 'Medical', groupId: 'ids', category: 'other', subType: 'Medical Record' },
  { id: 'licenses', label: 'Licenses', groupId: 'notes', category: 'work', subType: 'API / License Key' },
];

export function resolveWalletGroup(record: VaultDocumentRecord): WalletGroupId {
  const hay = `${record.subType} ${record.title}`.toLowerCase();
  if (hay.includes('upi') || hay.includes('bank account') || hay.includes('net banking') || hay.includes('ifsc')) {
    return 'upi';
  }
  if (
    hay.includes('ticket') ||
    hay.includes('boarding') ||
    hay.includes('flight') ||
    hay.includes('train') ||
    hay.includes('hotel') ||
    hay.includes('event pass')
  ) {
    return 'tickets';
  }
  if (
    hay.includes('password') ||
    hay.includes('login') ||
    hay.includes('secure note') ||
    hay.includes('recovery') ||
    hay.includes('license key') ||
    hay.includes('wi-fi') ||
    hay.includes('wifi')
  ) {
    return 'notes';
  }
  if (
    hay.includes('receipt') ||
    hay.includes('bill') ||
    hay.includes('warranty') ||
    hay.includes('insurance') ||
    hay.includes('gift card') ||
    hay.includes('voucher') ||
    hay.includes('coupon') ||
    record.category === 'gift'
  ) {
    return 'bills';
  }
  if (record.category === 'cards') {
    return 'cards';
  }
  if (record.category === 'identity' || record.category === 'academic' || record.category === 'work') {
    return 'ids';
  }
  return 'notes';
}

export interface WalletCardTheme {
  label: string;
  gradientStyle: string;
  accentStrip?: string;
  textClass: string;
  subTextClass: string;
  badgeClass: string;
  kind: 'aadhaar' | 'pan' | 'dl' | 'card' | 'upi' | 'note' | 'ticket' | 'bill';
  networkHint?: string;
}

export function getWalletCardTheme(record: VaultDocumentRecord): WalletCardTheme {
  const hay = `${record.subType} ${record.title}`.toLowerCase();

  if (hay.includes('aadhaar') || hay.includes('national id') || hay.includes('uidai')) {
    return {
      label: 'Aadhaar ID',
      gradientStyle:
        'linear-gradient(135deg, #f59e0b 0%, #fb923c 24%, #f8fafc 52%, #10b981 82%, #0f766e 100%)',
      textClass: 'text-zinc-950',
      subTextClass: 'text-zinc-800/80',
      badgeClass: 'bg-zinc-950/12 text-zinc-950 border-zinc-950/15',
      kind: 'aadhaar',
    };
  }

  if (hay.includes('pan card') || hay === 'pan' || /\bpan\b/.test(hay)) {
    return {
      label: 'PAN Card',
      gradientStyle: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 52%, #0d9488 100%)',
      textClass: 'text-white',
      subTextClass: 'text-sky-100/80',
      badgeClass: 'bg-white/15 text-white border-white/20',
      kind: 'pan',
    };
  }

  if (
    hay.includes('driving') ||
    hay.includes('license') ||
    hay.includes('vehicle') ||
    hay.includes(' rc') ||
    /\brc\b/.test(hay)
  ) {
    return {
      label: hay.includes('vehicle') || /\brc\b/.test(hay) ? 'Vehicle RC' : 'Driving License',
      gradientStyle: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 55%, #a78bfa 100%)',
      textClass: 'text-white',
      subTextClass: 'text-violet-100/85',
      badgeClass: 'bg-white/15 text-white border-white/20',
      kind: 'dl',
    };
  }

  if (hay.includes('upi') || hay.includes('bank account') || hay.includes('net banking')) {
    return {
      label: 'UPI / Bank',
      gradientStyle: 'linear-gradient(135deg, #ffffff 0%, #eef2ff 60%, #e0e7ff 100%)',
      accentStrip: 'linear-gradient(90deg, #f97316, #eab308, #10b981, #3b82f6, #8b5cf6)',
      textClass: 'text-zinc-950',
      subTextClass: 'text-indigo-900/70',
      badgeClass: 'bg-indigo-600/12 text-indigo-900 border-indigo-600/20',
      kind: 'upi',
    };
  }

  if (record.category === 'cards' || hay.includes('credit') || hay.includes('debit')) {
    const isVisa = hay.includes('visa');
    const isMaster = hay.includes('master');
    const isRupay = hay.includes('rupay');
    const isAmex = hay.includes('amex');
    return {
      label: record.subType || 'Card',
      gradientStyle: isVisa
        ? 'linear-gradient(135deg, #111827 0%, #1e3a8a 60%, #0f172a 100%)'
        : isMaster
          ? 'linear-gradient(135deg, #18181b 0%, #27272a 55%, #3f3f46 100%)'
          : 'linear-gradient(135deg, #09090b 0%, #1f2937 52%, #111827 100%)',
      textClass: 'text-white',
      subTextClass: 'text-zinc-300',
      badgeClass: 'bg-white/12 text-zinc-100 border-white/15',
      kind: 'card',
      networkHint: isVisa ? 'VISA' : isMaster ? 'MC' : isRupay ? 'RuPay' : isAmex ? 'AMEX' : undefined,
    };
  }

  if (
    hay.includes('ticket') ||
    hay.includes('boarding') ||
    hay.includes('flight') ||
    hay.includes('train') ||
    hay.includes('hotel')
  ) {
    return {
      label: record.subType || 'Ticket',
      gradientStyle: 'linear-gradient(135deg, #0369a1 0%, #0284c7 52%, #38bdf8 100%)',
      textClass: 'text-white',
      subTextClass: 'text-sky-100/85',
      badgeClass: 'bg-white/15 text-white border-white/20',
      kind: 'ticket',
    };
  }

  if (
    hay.includes('bill') ||
    hay.includes('receipt') ||
    hay.includes('warranty') ||
    hay.includes('insurance') ||
    record.category === 'gift'
  ) {
    return {
      label: record.subType || 'Receipt',
      gradientStyle: 'linear-gradient(135deg, #064e3b 0%, #047857 55%, #10b981 100%)',
      textClass: 'text-white',
      subTextClass: 'text-emerald-100/85',
      badgeClass: 'bg-white/15 text-white border-white/20',
      kind: 'bill',
    };
  }

  return {
    label: record.subType || 'Secure Note',
    gradientStyle: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #334155 100%)',
    textClass: 'text-white',
    subTextClass: 'text-slate-300',
    badgeClass: 'bg-white/12 text-slate-100 border-white/15',
    kind: 'note',
  };
}

export function formatMaskedIdentifier(record: VaultDocumentRecord): string {
  const raw = record.numberValue?.trim();
  if (!raw) {
    if (record.attachments.length > 0) {
      return `${record.attachments.length} encrypted file${record.attachments.length === 1 ? '' : 's'}`;
    }
    return record.subType || 'Saved item';
  }
  if (raw.includes('@')) {
    return `UPI ID: ${raw}`;
  }
  const clean = raw.replace(/\s+/g, '');
  if (clean.length <= 4) return `•••• ${clean}`;
  return `•••• ${clean.slice(-4)}`;
}

export function sortQuickAccessRecords(records: VaultDocumentRecord[]): VaultDocumentRecord[] {
  return records
    .filter((r) => r.pinnedQuickAccess !== false)
    .sort((a, b) => {
      const oa = a.quickAccessOrder ?? Number.MAX_SAFE_INTEGER;
      const ob = b.quickAccessOrder ?? Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return b.updatedAt - a.updatedAt;
    });
}
