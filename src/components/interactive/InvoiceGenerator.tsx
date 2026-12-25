import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  CopyPlus,
  Download,
  Eye,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  amountToWords,
  calculateInvoiceTotals,
  generateRichInvoicePdf,
  uiCurrencySymbol,
  type InvoiceCurrency,
  type InvoiceLineItem,
  type InvoicePayload,
  type InvoiceSellerInfo,
  type InvoiceStatus,
  type InvoiceTemplate,
  type TaxMode,
} from '../../engines/invoicePdfEngine';
import { saveOutputFile, shareToolOutput } from '../../lib/native';
import type { CustomToolProps, ToolResult } from '../../types/tool';
import { friendlyError } from '../../utils/friendlyError';
import { OutputPreviewModal } from '../OutputPreviewModal';

const SELLER_STORAGE_KEY = 'patchup_invoice_seller_v1';
const LAST_NUM_KEY = 'patchup_invoice_last_num_v1';

const DEFAULT_SELLER: InvoiceSellerInfo = {
  businessName: 'My Studio',
  address: '',
  phone: '',
  email: '',
  gstin: '',
  bankAccountName: '',
  bankAccountNumber: '',
  bankIfsc: '',
  bankName: '',
  upiId: '',
  defaultNotes: 'Thank you for your business!',
};

function loadSavedSeller(): InvoiceSellerInfo {
  try {
    const raw = localStorage.getItem(SELLER_STORAGE_KEY);
    return raw ? { ...DEFAULT_SELLER, ...(JSON.parse(raw) as Partial<InvoiceSellerInfo>) } : DEFAULT_SELLER;
  } catch {
    return DEFAULT_SELLER;
  }
}

function nextInvoiceNumber(): string {
  try {
    const last = Number(localStorage.getItem(LAST_NUM_KEY) || '0') + 1;
    return `INV-${String(last).padStart(3, '0')}`;
  } catch {
    return 'INV-001';
  }
}

function Section({
  title,
  badge,
  open,
  onToggle,
  children,
}: {
  title: string;
  badge?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="wb-surface-alt overflow-hidden rounded-2xl border-[1.5px] border-[var(--wb-border)]">
      <button
        type="button"
        onClick={onToggle}
        className="flex min-h-[48px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-black uppercase tracking-wider wb-ink">{title}</span>
          {badge && (
            <span className="rounded-full border border-[var(--wb-border)] bg-[var(--wb-surface)] px-2 py-0.5 text-[10px] font-bold wb-muted">
              {badge}
            </span>
          )}
        </div>
        <ChevronDown
          className={`h-4 w-4 wb-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && <div className="space-y-3 border-t border-[var(--wb-border)] p-4">{children}</div>}
    </div>
  );
}

export default function InvoiceGenerator({ onResult }: CustomToolProps) {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const sigInputRef = useRef<HTMLInputElement>(null);

  // Collapsible sections
  const [openSection, setOpenSection] = useState<'seller' | 'client' | 'meta' | 'items' | 'totals' | 'payment'>('items');

  const [seller, setSeller] = useState<InvoiceSellerInfo>(loadSavedSeller);
  const [clientName, setClientName] = useState('Acme Co.');
  const [clientCompany, setClientCompany] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [clientContact, setClientContact] = useState('');
  const [clientGstin, setClientGstin] = useState('');

  const [template, setTemplate] = useState<InvoiceTemplate>('modern');
  const [accentHex, setAccentHex] = useState('#f97316');
  const [invoiceNumber, setInvoiceNumber] = useState(nextInvoiceNumber);
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [paymentTerms, setPaymentTerms] = useState('Net 7');
  const [currency, setCurrency] = useState<InvoiceCurrency>('INR');
  const [status, setStatus] = useState<InvoiceStatus>('Unpaid');

  const [items, setItems] = useState<InvoiceLineItem[]>([
    { id: 'it-1', name: 'Design & Setup', description: '', qty: 1, unitPrice: 1500, discountPercent: 0 },
  ]);

  const [overallDiscountValue, setOverallDiscountValue] = useState(0);
  const [overallDiscountType, setOverallDiscountType] = useState<'percent' | 'flat'>('percent');
  const [taxMode, setTaxMode] = useState<TaxMode>('cgst_sgst');
  const [taxPercent, setTaxPercent] = useState(18);
  const [shippingFee, setShippingFee] = useState(0);
  const [amountPaid, setAmountPaid] = useState(0);
  const [includeAmountInWords, setIncludeAmountInWords] = useState(true);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | undefined>(undefined);
  const [notes, setNotes] = useState(() => loadSavedSeller().defaultNotes || 'Thank you for your business!');

  // Preview Modal state (fixes the scroll-up bug!)
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewResult, setPreviewResult] = useState<ToolResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Persist Seller profile automatically
  useEffect(() => {
    try {
      localStorage.setItem(SELLER_STORAGE_KEY, JSON.stringify(seller));
    } catch {
      // ignore
    }
  }, [seller]);

  const totals = useMemo(
    () =>
      calculateInvoiceTotals({
        items,
        overallDiscountValue,
        overallDiscountType,
        taxMode,
        taxPercent,
        shippingFee,
        amountPaid,
      }),
    [items, overallDiscountValue, overallDiscountType, taxMode, taxPercent, shippingFee, amountPaid]
  );

  const sym = uiCurrencySymbol(currency);

  const updateSeller = (patch: Partial<InvoiceSellerInfo>) => {
    setSeller((prev) => ({ ...prev, ...patch }));
  };

  const handleImagePick = (file: File | null, target: 'logo' | 'signature') => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      if (target === 'logo') updateSeller({ logoDataUrl: reader.result });
      else setSignatureDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `it-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: '',
        description: '',
        qty: 1,
        unitPrice: 0,
        discountPercent: 0,
      },
    ]);
  };

  const updateItem = (id: string, patch: Partial<InvoiceLineItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const duplicateItem = (id: string) => {
    setItems((prev) => {
      const idx = prev.findIndex((it) => it.id === id);
      if (idx === -1) return prev;
      const copy = [...prev];
      copy.splice(idx + 1, 0, { ...prev[idx], id: `it-${Date.now()}` });
      return copy;
    });
  };

  const deleteItem = (id: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.id !== id) : prev));
  };

  const buildPayload = (): InvoicePayload => ({
    template,
    accentHex,
    invoiceNumber,
    issueDate,
    dueDate,
    paymentTerms,
    currency,
    status,
    seller,
    client: {
      name: clientName,
      company: clientCompany,
      address: clientAddress,
      contact: clientContact,
      gstin: clientGstin,
    },
    items,
    overallDiscountValue,
    overallDiscountType,
    taxMode,
    taxPercent,
    shippingFee,
    amountPaid,
    includeAmountInWords,
    signatureDataUrl,
    notes,
  });

  const handleGenerate = async (openModalPreview: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const result = await generateRichInvoicePdf(buildPayload());
      try {
        const numMatch = invoiceNumber.match(/\d+/);
        if (numMatch) localStorage.setItem(LAST_NUM_KEY, numMatch[0]);
      } catch {
        // ignore
      }
      if (openModalPreview) {
        setPreviewResult(result);
        setPreviewOpen(true);
      } else {
        onResult?.(result);
      }
    } catch (err) {
      setError(friendlyError(err, 'Couldn’t create the invoice PDF. Check your items and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <input
        ref={logoInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          handleImagePick(e.target.files?.[0] ?? null, 'logo');
          e.target.value = '';
        }}
      />
      <input
        ref={sigInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          handleImagePick(e.target.files?.[0] ?? null, 'signature');
          e.target.value = '';
        }}
      />

      {/* Live Balance Summary Strip */}
      <div className="wb-card flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div>
          <div className="text-[11px] font-bold wb-muted">
            #{invoiceNumber || 'INV-001'} · {items.length} {items.length === 1 ? 'item' : 'items'}
          </div>
          <div className="text-xl font-black tabular-nums text-orange-500">
            {sym}
            {totals.balanceDue.toFixed(2)}
          </div>
        </div>
        <span className="rounded-full border-[1.5px] border-[var(--wb-border)] bg-amber-200 px-3 py-1 text-[11px] font-black text-zinc-950">
          {status}
        </span>
      </div>

      {/* 1. Your Business */}
      <Section
        title="Your Business"
        badge={seller.businessName || 'Setup'}
        open={openSection === 'seller'}
        onToggle={() => setOpenSection(openSection === 'seller' ? 'items' : 'seller')}
      >
        <div className="flex items-center gap-2">
          <input
            value={seller.businessName}
            onChange={(e) => updateSeller({ businessName: e.target.value })}
            placeholder="Business / Freelancer name"
            className="wb-surface h-10 flex-1 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
          />
          <button
            type="button"
            onClick={() => logoInputRef.current?.click()}
            className="wb-card-sm wb-press inline-flex h-10 items-center gap-1 rounded-xl px-3 text-xs font-bold wb-ink"
          >
            <Upload className="h-3.5 w-3.5 text-orange-500" />
            {seller.logoDataUrl ? 'Logo ✓' : 'Logo'}
          </button>
        </div>
        <input
          value={seller.address ?? ''}
          onChange={(e) => updateSeller({ address: e.target.value })}
          placeholder="Business address"
          className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-medium wb-ink"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            value={seller.phone ?? ''}
            onChange={(e) => updateSeller({ phone: e.target.value })}
            placeholder="Phone"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-medium wb-ink"
          />
          <input
            value={seller.email ?? ''}
            onChange={(e) => updateSeller({ email: e.target.value })}
            placeholder="Email"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-medium wb-ink"
          />
        </div>
        <input
          value={seller.gstin ?? ''}
          onChange={(e) => updateSeller({ gstin: e.target.value })}
          placeholder="GSTIN / Tax ID (optional)"
          className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink"
        />
      </Section>

      {/* 2. Client Details */}
      <Section
        title="Client / Buyer"
        badge={clientName || 'Client'}
        open={openSection === 'client'}
        onToggle={() => setOpenSection(openSection === 'client' ? 'items' : 'client')}
      >
        <div className="grid grid-cols-2 gap-2">
          <input
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="Client name"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
          />
          <input
            value={clientCompany}
            onChange={(e) => setClientCompany(e.target.value)}
            placeholder="Company (optional)"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-medium wb-ink"
          />
        </div>
        <input
          value={clientAddress}
          onChange={(e) => setClientAddress(e.target.value)}
          placeholder="Billing address"
          className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-medium wb-ink"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            value={clientContact}
            onChange={(e) => setClientContact(e.target.value)}
            placeholder="Phone or Email"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-medium wb-ink"
          />
          <input
            value={clientGstin}
            onChange={(e) => setClientGstin(e.target.value)}
            placeholder="Client GSTIN (optional)"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink"
          />
        </div>
      </Section>

      {/* 3. Invoice Info & Style */}
      <Section
        title="Invoice Info & Style"
        badge={template}
        open={openSection === 'meta'}
        onToggle={() => setOpenSection(openSection === 'meta' ? 'items' : 'meta')}
      >
        <div className="grid grid-cols-2 gap-2">
          <input
            value={invoiceNumber}
            onChange={(e) => setInvoiceNumber(e.target.value)}
            placeholder="INV-001"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink"
          />
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as InvoiceCurrency)}
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
          >
            <option value="INR">₹ INR</option>
            <option value="USD">$ USD</option>
            <option value="EUR">€ EUR</option>
            <option value="GBP">£ GBP</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-[10.5px] font-bold wb-muted">
            <span>Issue Date</span>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
            />
          </label>
          <label className="space-y-1 text-[10.5px] font-bold wb-muted">
            <span>Due Date</span>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={paymentTerms}
            onChange={(e) => setPaymentTerms(e.target.value)}
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
          >
            <option value="Due on Receipt">Due on Receipt</option>
            <option value="Net 7">Net 7</option>
            <option value="Net 15">Net 15</option>
            <option value="Net 30">Net 30</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
          >
            <option value="Unpaid">Unpaid</option>
            <option value="Paid">Paid</option>
            <option value="Draft">Draft</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <div className="grid flex-1 grid-cols-3 gap-1.5">
            {(['classic', 'modern', 'minimal'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTemplate(t)}
                className={`h-9 rounded-xl border-[1.5px] border-[var(--wb-border)] text-xs font-bold capitalize ${
                  template === t ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <input
            type="color"
            value={accentHex}
            onChange={(e) => setAccentHex(e.target.value)}
            title="Accent color"
            className="h-9 w-10 rounded-xl border-[1.5px] border-[var(--wb-border)] bg-transparent"
          />
        </div>
      </Section>

      {/* 4. Line Items */}
      <Section
        title="Line Items"
        badge={`${items.length}`}
        open={openSection === 'items'}
        onToggle={() => setOpenSection(openSection === 'items' ? 'totals' : 'items')}
      >
        <div className="space-y-2.5">
          {items.map((item, idx) => {
            const lineTotal =
              Math.max(0, item.qty) *
              Math.max(0, item.unitPrice) *
              (1 - Math.max(0, Math.min(100, item.discountPercent)) / 100);
            return (
              <div
                key={item.id}
                className="wb-surface space-y-2 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-black wb-muted">ITEM #{idx + 1}</span>
                  <div className="flex items-center gap-1">
                    <span className="mr-1 font-mono text-xs font-black text-orange-500">
                      {sym}
                      {lineTotal.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => duplicateItem(item.id)}
                      aria-label="Duplicate item"
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--wb-border)] wb-surface-alt wb-ink"
                    >
                      <CopyPlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteItem(item.id)}
                      aria-label="Delete item"
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--wb-border)] bg-rose-100 text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  value={item.name}
                  onChange={(e) => updateItem(item.id, { name: e.target.value })}
                  placeholder="Item or service name"
                  className="wb-surface-alt h-9 w-full rounded-xl border border-[var(--wb-border)] px-2.5 text-xs font-bold wb-ink"
                />
                <input
                  value={item.description ?? ''}
                  onChange={(e) => updateItem(item.id, { description: e.target.value })}
                  placeholder="Details or HSN/SAC code (optional)"
                  className="wb-surface-alt h-8 w-full rounded-xl border border-[var(--wb-border)] px-2.5 text-[11px] font-medium wb-ink"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <label className="space-y-0.5 text-[10px] font-bold wb-muted">
                    <span>Qty</span>
                    <input
                      type="number"
                      min={0}
                      value={item.qty}
                      onChange={(e) => updateItem(item.id, { qty: Number(e.target.value) || 0 })}
                      className="wb-surface-alt h-9 w-full rounded-xl border border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
                    />
                  </label>
                  <label className="space-y-0.5 text-[10px] font-bold wb-muted">
                    <span>Unit Price</span>
                    <input
                      type="number"
                      min={0}
                      value={item.unitPrice}
                      onChange={(e) => updateItem(item.id, { unitPrice: Number(e.target.value) || 0 })}
                      className="wb-surface-alt h-9 w-full rounded-xl border border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
                    />
                  </label>
                  <label className="space-y-0.5 text-[10px] font-bold wb-muted">
                    <span>Disc %</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={item.discountPercent}
                      onChange={(e) =>
                        updateItem(item.id, { discountPercent: Number(e.target.value) || 0 })
                      }
                      className="wb-surface-alt h-9 w-full rounded-xl border border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
                    />
                  </label>
                </div>
              </div>
            );
          })}
          <button
            type="button"
            onClick={addItem}
            className="wb-card-sm wb-press flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-black wb-ink"
          >
            <Plus className="h-4 w-4 text-orange-500" /> Add Line Item
          </button>
        </div>
      </Section>

      {/* 5. Totals, Discounts & Tax / GST */}
      <Section
        title="Tax, Discount & Totals"
        badge={`${sym}${totals.balanceDue.toFixed(0)}`}
        open={openSection === 'totals'}
        onToggle={() => setOpenSection(openSection === 'totals' ? 'payment' : 'totals')}
      >
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-[10.5px] font-bold wb-muted">
            <span>Tax / GST Mode</span>
            <select
              value={taxMode}
              onChange={(e) => setTaxMode(e.target.value as TaxMode)}
              className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
            >
              <option value="cgst_sgst">CGST + SGST</option>
              <option value="igst">IGST</option>
              <option value="single">Single Tax %</option>
            </select>
          </label>
          <label className="space-y-1 text-[10.5px] font-bold wb-muted">
            <span>Tax Rate (%)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={taxPercent}
              onChange={(e) => setTaxPercent(Number(e.target.value) || 0)}
              className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-[10.5px] font-bold wb-muted">
            <span>Overall Discount</span>
            <div className="flex gap-1">
              <input
                type="number"
                min={0}
                value={overallDiscountValue}
                onChange={(e) => setOverallDiscountValue(Number(e.target.value) || 0)}
                className="wb-surface h-10 flex-1 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2.5 text-xs font-bold wb-ink"
              />
              <button
                type="button"
                onClick={() => setOverallDiscountType((t) => (t === 'percent' ? 'flat' : 'percent'))}
                className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-2.5 text-xs font-black wb-ink"
              >
                {overallDiscountType === 'percent' ? '%' : sym}
              </button>
            </div>
          </label>
          <label className="space-y-1 text-[10.5px] font-bold wb-muted">
            <span>Shipping / Extra Fee</span>
            <input
              type="number"
              min={0}
              value={shippingFee}
              onChange={(e) => setShippingFee(Number(e.target.value) || 0)}
              className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
            />
          </label>
        </div>
        <label className="block space-y-1 text-[10.5px] font-bold wb-muted">
          <span>Amount Paid / Advance</span>
          <input
            type="number"
            min={0}
            value={amountPaid}
            onChange={(e) => setAmountPaid(Number(e.target.value) || 0)}
            className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between text-xs font-bold wb-ink">
          <span>Show amount in words ({amountToWords(totals.balanceDue, currency)})</span>
          <input
            type="checkbox"
            checked={includeAmountInWords}
            onChange={(e) => setIncludeAmountInWords(e.target.checked)}
            className="h-4 w-4 accent-orange-500"
          />
        </label>
      </Section>

      {/* 6. Payment, UPI QR, Signature & Notes */}
      <Section
        title="Payment, UPI QR & Notes"
        badge={seller.upiId ? 'UPI QR' : undefined}
        open={openSection === 'payment'}
        onToggle={() => setOpenSection(openSection === 'payment' ? 'items' : 'payment')}
      >
        <input
          value={seller.upiId ?? ''}
          onChange={(e) => updateSeller({ upiId: e.target.value })}
          placeholder="UPI ID for auto QR (e.g. name@okaxis)"
          className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            value={seller.bankName ?? ''}
            onChange={(e) => updateSeller({ bankName: e.target.value })}
            placeholder="Bank name"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-medium wb-ink"
          />
          <input
            value={seller.bankAccountName ?? ''}
            onChange={(e) => updateSeller({ bankAccountName: e.target.value })}
            placeholder="Account holder"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-medium wb-ink"
          />
          <input
            value={seller.bankAccountNumber ?? ''}
            onChange={(e) => updateSeller({ bankAccountNumber: e.target.value })}
            placeholder="Account number"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-medium wb-ink"
          />
          <input
            value={seller.bankIfsc ?? ''}
            onChange={(e) => updateSeller({ bankIfsc: e.target.value })}
            placeholder="IFSC / Routing code"
            className="wb-surface h-10 rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-medium wb-ink"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => sigInputRef.current?.click()}
            className="wb-card-sm wb-press inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold wb-ink"
          >
            <Upload className="h-3.5 w-3.5 text-orange-500" />
            {signatureDataUrl ? 'Change Signature Image' : 'Attach Signature Image'}
          </button>
          {signatureDataUrl && (
            <button
              type="button"
              onClick={() => setSignatureDataUrl(undefined)}
              className="wb-card-sm h-10 rounded-xl px-3 text-xs font-bold text-rose-600"
            >
              Clear
            </button>
          )}
        </div>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            updateSeller({ defaultNotes: e.target.value });
          }}
          placeholder="Notes, payment terms, warranty..."
          className="wb-surface w-full rounded-xl border-[1.5px] border-[var(--wb-border)] p-3 text-xs font-medium wb-ink"
        />
      </Section>

      {error && (
        <div className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-900 dark:bg-rose-500/20 dark:text-rose-200">
          {error}
        </div>
      )}

      {toast && (
        <div className="rounded-xl border-[1.5px] border-emerald-600 bg-emerald-100 px-3 py-2 text-xs font-bold text-emerald-950">
          {toast}
        </div>
      )}

      {/* Action Buttons: Immediate Full-Screen Preview OR Export Card */}
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGenerate(true)}
          className="wb-btn-dark wb-press flex h-12 items-center justify-center gap-2 rounded-2xl text-xs font-extrabold disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
          Preview Invoice
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGenerate(false)}
          className="wb-btn-accent wb-press flex h-12 items-center justify-center gap-2 rounded-2xl text-xs font-black disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          Generate PDF
        </button>
      </div>

      {/* Full-Screen Modal Preview (fixes scroll-to-top bug completely!) */}
      <OutputPreviewModal
        open={previewOpen}
        title={`Invoice #${invoiceNumber || 'INV-001'}`}
        result={previewResult}
        onClose={() => setPreviewOpen(false)}
        onSave={
          previewResult?.file
            ? () => {
                void saveOutputFile(previewResult.file!)
                  .then((saved) => {
                    setToast(`Saved to ${saved.location}`);
                    window.setTimeout(() => setToast(null), 3200);
                  })
                  .catch((err) => setError(friendlyError(err, 'Couldn’t save invoice PDF.')));
              }
            : undefined
        }
        onShare={
          previewResult?.file
            ? () => {
                void shareToolOutput({ title: previewResult.file!.name, file: previewResult.file }).catch(
                  (err) => {
                    if (err instanceof Error && err.name === 'AbortError') return;
                    setError(friendlyError(err, 'Couldn’t share invoice PDF.'));
                  }
                );
              }
            : undefined
        }
      />
    </div>
  );
}
