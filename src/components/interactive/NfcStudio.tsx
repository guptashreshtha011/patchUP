import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CapacitorNfc, type NdefRecord, type NfcStatus, type NfcTag } from '@capgo/capacitor-nfc';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import {
  AlertTriangle,
  Copy,
  Eraser,
  Lock,
  QrCode,
  Radio,
  RefreshCw,
  Settings,
  Share2,
  ShieldCheck,
  Smartphone,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { pushBackHandler } from '../../lib/backButtonStack';
import { copyTextToClipboard, shareToolOutput } from '../../lib/native';
import { friendlyError } from '../../utils/friendlyError';
import type { CustomToolProps } from '../../types/tool';
import {
  buildMimeRecord,
  buildTextRecord,
  buildUriRecord,
  decodeNdefRecord,
  estimateNdefBytes,
  formatTagUid,
  getNtagFitLabel,
  type DecodedNdefRecord,
} from '../../utils/ndefUtils';
import { QrScanResultCard } from '../QrScanResultCard';

type StudioTab = 'read' | 'write' | 'share';
type PayloadKind = 'vcard' | 'url' | 'upi' | 'wifi' | 'text' | 'phone' | 'sms' | 'email' | 'geo';

const PROFILE_STORAGE_KEY = 'patchup_nfc_profile_v1';

interface SavedProfile {
  name: string;
  phone: string;
  email: string;
  org: string;
  url: string;
}

const DEFAULT_PROFILE: SavedProfile = {
  name: '',
  phone: '',
  email: '',
  org: '',
  url: '',
};

function buildVCardString(p: SavedProfile): string {
  const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
  if (p.name.trim()) lines.push(`FN:${p.name.trim()}`);
  if (p.org.trim()) lines.push(`ORG:${p.org.trim()}`);
  if (p.phone.trim()) lines.push(`TEL:${p.phone.trim()}`);
  if (p.email.trim()) lines.push(`EMAIL:${p.email.trim()}`);
  if (p.url.trim()) lines.push(`URL:${p.url.trim()}`);
  lines.push('END:VCARD');
  return lines.join('\n');
}

function loadSavedProfile(): SavedProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    return raw ? { ...DEFAULT_PROFILE, ...(JSON.parse(raw) as Partial<SavedProfile>) } : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

export default function NfcStudio({ onResult }: CustomToolProps) {
  const listenerRef = useRef<PluginListenerHandle | null>(null);
  const modeActionRef = useRef<'read' | 'write' | 'erase' | 'lock' | null>(null);
  const pendingWriteRecordsRef = useRef<NdefRecord[]>([]);

  const [tab, setTab] = useState<StudioTab>('read');
  const [nfcSupported, setNfcSupported] = useState<boolean | null>(null);
  const [nfcStatus, setNfcStatus] = useState<NfcStatus | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanBanner, setScanBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error' | 'info'; msg: string } | null>(null);

  // Read / Inspect state
  const [lastTag, setLastTag] = useState<NfcTag | null>(null);
  const [decodedRecords, setDecodedRecords] = useState<DecodedNdefRecord[]>([]);
  const [clonedRecords, setClonedRecords] = useState<NdefRecord[] | null>(null);

  // Create & Write state
  const [payloadKind, setPayloadKind] = useState<PayloadKind>('vcard');
  const [vcName, setVcName] = useState('');
  const [vcPhone, setVcPhone] = useState('');
  const [vcEmail, setVcEmail] = useState('');
  const [vcOrg, setVcOrg] = useState('');
  const [vcUrl, setVcUrl] = useState('');
  const [urlVal, setUrlVal] = useState('https://');
  const [upiPa, setUpiPa] = useState('');
  const [upiPn, setUpiPn] = useState('');
  const [upiAm, setUpiAm] = useState('');
  const [upiTn, setUpiTn] = useState('');
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiSec, setWifiSec] = useState<'WPA' | 'WPA2' | 'Open'>('WPA2');
  const [plainText, setPlainText] = useState('');
  const [phoneVal, setPhoneVal] = useState('');
  const [smsBody, setSmsBody] = useState('');
  const [emailTo, setEmailTo] = useState('');
  const [emailSubj, setEmailSubj] = useState('');
  const [geoLat, setGeoLat] = useState('');
  const [geoLng, setGeoLng] = useState('');

  // Permanent Read-Only confirmation modal
  const [showLockConfirm, setShowLockConfirm] = useState(false);

  // Share My Details profile state + inline QR fallback
  const [profile, setProfile] = useState<SavedProfile>(loadSavedProfile);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const showToast = useCallback((kind: 'success' | 'error' | 'info', msg: string) => {
    setToast({ kind, msg });
    window.setTimeout(() => setToast((cur) => (cur?.msg === msg ? null : cur)), kind === 'error' ? 4500 : 3200);
  }, []);

  const checkHardware = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) {
      setNfcSupported(false);
      setNfcStatus('NO_NFC');
      return;
    }
    try {
      const sup = await CapacitorNfc.isSupported();
      setNfcSupported(sup.supported);
      if (!sup.supported) {
        setNfcStatus('NO_NFC');
        return;
      }
      const st = await CapacitorNfc.getStatus();
      setNfcStatus(st.status);
    } catch {
      setNfcSupported(false);
      setNfcStatus('NO_NFC');
    }
  }, []);

  useEffect(() => {
    void checkHardware();
  }, [checkHardware]);

  const stopNfcSession = useCallback(async () => {
    modeActionRef.current = null;
    try {
      if (listenerRef.current) {
        await listenerRef.current.remove();
        listenerRef.current = null;
      }
      if (Capacitor.isNativePlatform()) {
        await CapacitorNfc.stopScanning().catch(() => {});
      }
    } finally {
      setScanning(false);
      setScanBanner(null);
    }
  }, []);

  useEffect(() => {
    return () => {
      void stopNfcSession();
    };
  }, [stopNfcSession]);

  // Register active scanning & lock modal on global Android Back button stack
  useEffect(() => {
    if (!scanning && !showLockConfirm) return;
    return pushBackHandler(() => {
      if (showLockConfirm) {
        setShowLockConfirm(false);
        return true;
      }
      if (scanning) {
        void stopNfcSession();
        return true;
      }
      return false;
    });
  }, [scanning, showLockConfirm, stopNfcSession]);

  // Build NDEF records from current Write form (or cloned records)
  const writeRecords = useMemo<NdefRecord[]>(() => {
    if (clonedRecords && clonedRecords.length > 0) return clonedRecords;
    switch (payloadKind) {
      case 'vcard':
        if (!vcName.trim() && !vcPhone.trim() && !vcEmail.trim()) return [];
        return [buildMimeRecord('text/vcard', buildVCardString({ name: vcName, phone: vcPhone, email: vcEmail, org: vcOrg, url: vcUrl }))];
      case 'url':
        if (!urlVal.trim() || urlVal.trim() === 'https://') return [];
        return [buildUriRecord(urlVal.trim())];
      case 'upi': {
        if (!upiPa.trim()) return [];
        const u = new URL('upi://pay');
        u.searchParams.set('pa', upiPa.trim());
        if (upiPn.trim()) u.searchParams.set('pn', upiPn.trim());
        if (upiAm.trim()) u.searchParams.set('am', upiAm.trim());
        u.searchParams.set('cu', 'INR');
        if (upiTn.trim()) u.searchParams.set('tn', upiTn.trim());
        return [buildUriRecord(u.toString())];
      }
      case 'wifi': {
        if (!wifiSsid.trim()) return [];
        const t = wifiSec === 'Open' ? 'nopass' : 'WPA';
        const payload = `WIFI:T:${t};S:${wifiSsid.trim()};P:${wifiPass};;`;
        return [buildTextRecord(payload)];
      }
      case 'text':
        if (!plainText.trim()) return [];
        return [buildTextRecord(plainText.trim())];
      case 'phone':
        if (!phoneVal.trim()) return [];
        return [buildUriRecord(`tel:${phoneVal.trim().replace(/\s+/g, '')}`)];
      case 'sms':
        if (!phoneVal.trim()) return [];
        return [buildUriRecord(`smsto:${phoneVal.trim().replace(/\s+/g, '')}:${smsBody}`)];
      case 'email': {
        if (!emailTo.trim()) return [];
        const qs = emailSubj.trim() ? `?subject=${encodeURIComponent(emailSubj.trim())}` : '';
        return [buildUriRecord(`mailto:${emailTo.trim()}${qs}`)];
      }
      case 'geo':
        if (!geoLat.trim() || !geoLng.trim()) return [];
        return [buildUriRecord(`geo:${geoLat.trim()},${geoLng.trim()}`)];
    }
  }, [
    clonedRecords,
    payloadKind,
    vcName,
    vcPhone,
    vcEmail,
    vcOrg,
    vcUrl,
    urlVal,
    upiPa,
    upiPn,
    upiAm,
    upiTn,
    wifiSsid,
    wifiPass,
    wifiSec,
    plainText,
    phoneVal,
    smsBody,
    emailTo,
    emailSubj,
    geoLat,
    geoLng,
  ]);

  const estimatedBytes = useMemo(() => estimateNdefBytes(writeRecords), [writeRecords]);
  const ntagFit = useMemo(() => getNtagFitLabel(estimatedBytes), [estimatedBytes]);

  const startTagAction = useCallback(
    async (action: 'read' | 'write' | 'erase' | 'lock', recordsToWrite?: NdefRecord[]) => {
      if (!Capacitor.isNativePlatform()) {
        showToast('info', 'NFC tag scanning requires an NFC-enabled Android device.');
        return;
      }
      await stopNfcSession();

      if (action === 'write' && (!recordsToWrite || recordsToWrite.length === 0)) {
        showToast('error', 'Fill in your details before writing to a tag.');
        return;
      }

      pendingWriteRecordsRef.current = recordsToWrite ?? [];
      modeActionRef.current = action;

      try {
        const st = await CapacitorNfc.getStatus();
        setNfcStatus(st.status);
        if (st.status === 'NFC_DISABLED') {
          showToast('error', 'NFC is turned OFF. Tap "Open NFC Settings" first.');
          return;
        }
        if (st.status === 'NO_NFC') {
          setNfcSupported(false);
          return;
        }

        listenerRef.current = await CapacitorNfc.addListener('nfcEvent', async (event) => {
          const currentAction = modeActionRef.current;
          const tag = event.tag;

          try {
            if (currentAction === 'read') {
              setLastTag(tag);
              const decoded = (tag.ndefMessage ?? []).map(decodeNdefRecord);
              setDecodedRecords(decoded);
              showToast('success', 'NFC tag read successfully!');
              await stopNfcSession();
            } else if (currentAction === 'write') {
              await CapacitorNfc.write({
                records: pendingWriteRecordsRef.current,
                allowFormat: true,
              });
              showToast('success', 'Written to NFC tag!');
              await stopNfcSession();
            } else if (currentAction === 'erase') {
              await CapacitorNfc.erase();
              showToast('success', 'NFC tag erased / formatted.');
              await stopNfcSession();
            } else if (currentAction === 'lock') {
              await CapacitorNfc.makeReadOnly();
              showToast('success', 'NFC tag locked permanently as Read-Only.');
              await stopNfcSession();
            }
          } catch (err) {
            showToast('error', friendlyError(err, 'Couldn’t finish reading or writing that tag. Try tapping again.'));
            await stopNfcSession();
          }
        });

        await CapacitorNfc.startScanning();
        setScanning(true);
        setScanBanner(
          action === 'read'
            ? 'Hold the back of your phone near an NFC tag…'
            : action === 'write'
              ? 'Hold near a writable NFC tag to write…'
              : action === 'erase'
                ? 'Hold near an NFC tag to erase it…'
                : 'Hold near an NFC tag to lock permanently…'
        );
      } catch (err) {
        await stopNfcSession();
        showToast('error', friendlyError(err, 'Couldn’t start NFC scanning. Make sure NFC is turned on.'));
      }
    },
    [showToast, stopNfcSession]
  );

  const handleSaveToVaultNote = async () => {
    if (!lastTag) return;
    const summary = [
      `NFC Tag UID: ${formatTagUid(lastTag.id)}`,
      lastTag.type ? `Type: ${lastTag.type}` : '',
      lastTag.maxSize ? `Capacity: ${lastTag.maxSize} bytes` : '',
      ...decodedRecords.map((r, i) => `Record ${i + 1} (${r.rawType}): ${r.text}`),
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await copyTextToClipboard(summary);
      onResult?.({
        type: 'text',
        filename: `nfc-${formatTagUid(lastTag.id).replace(/:/g, '')}.txt`,
        text: summary,
        meta: [{ label: 'UID', value: formatTagUid(lastTag.id) }],
      });
      showToast('success', 'Tag details copied & ready to save in Vault.');
    } catch (err) {
      showToast('error', friendlyError(err, 'Couldn’t copy tag details.'));
    }
  };

  const handleSaveProfile = (patch: Partial<SavedProfile>) => {
    setProfile((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleShowProfileQr = async () => {
    const vcard = buildVCardString(profile);
    if (!profile.name.trim() && !profile.phone.trim() && !profile.email.trim()) {
      showToast('error', 'Enter at least your name, phone, or email first.');
      return;
    }
    try {
      const QRCode = (await import('qrcode')).default;
      const dataUrl = await QRCode.toDataURL(vcard, {
        width: 512,
        margin: 2,
        color: { dark: '#18181b', light: '#ffffff' },
      });
      setQrDataUrl(dataUrl);
    } catch (err) {
      showToast('error', friendlyError(err, 'Couldn’t create the QR code.'));
    }
  };

  const handleShareProfile = async () => {
    const text = [profile.name, profile.org, profile.phone, profile.email, profile.url]
      .filter((s) => s.trim())
      .join('\n');
    if (!text) {
      showToast('error', 'Fill in your profile details first.');
      return;
    }
    try {
      await shareToolOutput({ title: profile.name || 'My Contact Card', text });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      showToast('error', friendlyError(err, 'Couldn’t open the share menu.'));
    }
  };

  const usedBytes = lastTag?.ndefMessage ? estimateNdefBytes(lastTag.ndefMessage) : 0;

  return (
    <div className="space-y-4">
      {/* Hardware Unavailable / NFC Disabled Banner */}
      {nfcSupported === false && (
        <div className="wb-card flex items-start gap-3 rounded-2xl bg-amber-100 p-4 dark:bg-amber-500/15">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[var(--wb-border)] bg-amber-300 text-zinc-950">
            <QrCode className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-black wb-ink">NFC hardware not detected</h3>
            <p className="mt-0.5 text-xs font-medium leading-snug wb-muted">
              This device doesn&apos;t expose an NFC adapter (or you&apos;re in a desktop browser).
              You can still build your digital card in <strong>Share My Details</strong> and share
              it instantly as a <strong>QR Code</strong>!
            </p>
          </div>
        </div>
      )}

      {nfcSupported && nfcStatus === 'NFC_DISABLED' && (
        <div className="wb-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-100 p-4 dark:bg-amber-500/15">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-black wb-ink">NFC is turned OFF</h3>
            <p className="text-xs font-medium wb-muted">
              Enable NFC in Android Settings to read or write tags.
            </p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => void CapacitorNfc.showSettings()}
              className="wb-btn-accent wb-press inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-black"
            >
              <Settings className="h-3.5 w-3.5" /> Open NFC Settings
            </button>
            <button
              type="button"
              onClick={() => void checkHardware()}
              aria-label="Re-check NFC status"
              className="wb-card-sm wb-press flex h-10 w-10 items-center justify-center rounded-xl wb-ink"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 3-Tab Switcher */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)] p-1 shadow-[2px_2px_0px_var(--wb-shadow)]">
        {(
          [
            { id: 'read', label: 'Read', icon: Radio },
            { id: 'write', label: 'Write Tag', icon: Wifi },
            { id: 'share', label: 'My Card', icon: User },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              if (scanning) void stopNfcSession();
            }}
            className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold transition ${
              tab === id
                ? 'bg-orange-500 text-white shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
                : 'wb-muted'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {toast && (
        <div
          role="status"
          className={`rounded-2xl border-[1.5px] px-3.5 py-2.5 text-xs font-bold shadow-[2px_2px_0px_var(--wb-shadow)] ${
            toast.kind === 'error'
              ? 'border-rose-500 bg-rose-100 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200'
              : toast.kind === 'success'
                ? 'border-emerald-600 bg-emerald-100 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-200'
                : 'border-[var(--wb-border)] wb-surface wb-ink'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Active Pulsing NFC Ripple Card */}
      {scanning && (
        <div className="wb-card flex flex-col items-center gap-3 rounded-3xl px-5 py-8 text-center">
          <div className="relative flex h-20 w-20 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-orange-400/35" />
            <span className="absolute inset-2 animate-pulse rounded-full bg-amber-300/45" />
            <div className="relative flex h-14 w-14 items-center justify-center rounded-full border-2 border-[var(--wb-border)] bg-orange-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]">
              <Radio className="h-6 w-6" />
            </div>
          </div>
          <p className="text-sm font-black wb-ink">{scanBanner ?? 'Ready to tap NFC tag…'}</p>
          <button
            type="button"
            onClick={() => void stopNfcSession()}
            className="wb-btn-dark wb-press h-10 rounded-xl px-5 text-xs font-extrabold"
          >
            Cancel
          </button>
        </div>
      )}

      {/* -------------------- TAB 1: READ & INSPECT -------------------- */}
      {tab === 'read' && (
        <div className="space-y-4">
          {!scanning && (
            <button
              type="button"
              onClick={() => void startTagAction('read')}
              className="wb-btn-accent wb-press flex h-13 w-full items-center justify-center gap-2 rounded-2xl text-sm font-black"
            >
              <Radio className="h-5 w-5" />
              Start Scanning NFC Tag
            </button>
          )}

          {lastTag && (
            <div className="space-y-3">
              {/* Tag Hardware Metadata */}
              <div className="wb-card space-y-2.5 rounded-3xl p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--wb-border)] bg-emerald-200 px-2.5 py-0.5 text-[10.5px] font-black text-emerald-950">
                    <ShieldCheck className="h-3 w-3" /> Tag Detected
                  </span>
                  <span className="text-[11px] font-bold tabular-nums wb-muted">
                    {lastTag.isWritable ? 'Writable' : 'Read-Only'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="wb-surface-alt rounded-xl border border-[var(--wb-border)] p-2.5">
                    <div className="text-[9.5px] font-bold uppercase wb-muted">Tag ID (UID)</div>
                    <div className="mt-0.5 break-all font-mono text-xs font-bold wb-ink">
                      {formatTagUid(lastTag.id)}
                    </div>
                  </div>
                  <div className="wb-surface-alt rounded-xl border border-[var(--wb-border)] p-2.5">
                    <div className="text-[9.5px] font-bold uppercase wb-muted">Capacity</div>
                    <div className="mt-0.5 font-mono text-xs font-bold tabular-nums wb-ink">
                      {lastTag.maxSize ? `${usedBytes} / ${lastTag.maxSize} B` : `${usedBytes} B`}
                    </div>
                  </div>
                </div>

                {(lastTag.type || (lastTag.techTypes && lastTag.techTypes.length > 0)) && (
                  <div className="wb-surface-alt rounded-xl border border-[var(--wb-border)] p-2.5">
                    <div className="text-[9.5px] font-bold uppercase wb-muted">Type / Tech</div>
                    <div className="mt-0.5 text-xs font-bold wb-ink">
                      {lastTag.type || 'NFC Tag'}
                      {lastTag.techTypes?.length
                        ? ` · ${lastTag.techTypes.map((t) => t.split('.').pop()).join(', ')}`
                        : ''}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSaveToVaultNote()}
                    className="wb-card-sm wb-press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold wb-ink"
                  >
                    <Copy className="h-3.5 w-3.5 text-orange-500" /> Save / Copy Info
                  </button>
                  {lastTag.ndefMessage && lastTag.ndefMessage.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setClonedRecords(lastTag.ndefMessage ?? null);
                        setTab('write');
                        showToast('info', 'Cloned records loaded — tap Write to Tag.');
                      }}
                      className="wb-btn-dark wb-press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold"
                    >
                      Clone / Re-write
                    </button>
                  )}
                </div>
              </div>

              {/* Parsed NDEF Records */}
              {decodedRecords.length > 0 ? (
                decodedRecords.map((rec, idx) => (
                  <QrScanResultCard
                    key={`${rec.rawType}-${idx}`}
                    parsed={rec.parsed}
                    onScanAgain={() => void startTagAction('read')}
                    onNotify={showToast}
                  />
                ))
              ) : (
                <div className="wb-surface-alt rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4 text-center text-xs font-bold wb-muted">
                  This tag is blank. Switch to Write Tag to add your details.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* -------------------- TAB 2: CREATE & WRITE TAG -------------------- */}
      {tab === 'write' && (
        <div className="space-y-4">
          {clonedRecords && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border-[1.5px] border-blue-500 bg-blue-100 px-3.5 py-2.5 text-xs font-bold text-blue-950 dark:bg-blue-500/20 dark:text-blue-200">
              <span>Copied tag details ready ({clonedRecords.length} {clonedRecords.length === 1 ? 'item' : 'items'}).</span>
              <button
                type="button"
                onClick={() => setClonedRecords(null)}
                className="underline"
              >
                Clear
              </button>
            </div>
          )}

          {!clonedRecords && (
            <>
              {/* Payload Kind Selector */}
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
                {(
                  [
                    { id: 'vcard', label: 'Contact' },
                    { id: 'url', label: 'URL / Link' },
                    { id: 'upi', label: 'UPI Pay' },
                    { id: 'wifi', label: 'Wi-Fi' },
                    { id: 'text', label: 'Text' },
                    { id: 'phone', label: 'Phone' },
                    { id: 'sms', label: 'SMS' },
                    { id: 'email', label: 'Email' },
                    { id: 'geo', label: 'Geo' },
                  ] as const
                ).map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setPayloadKind(k.id)}
                    className={`wb-press min-h-[36px] shrink-0 rounded-full border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold ${
                      payloadKind === k.id ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>

              {/* Payload Form */}
              <div className="wb-surface-alt space-y-2.5 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
                {payloadKind === 'vcard' && (
                  <>
                    <input value={vcName} onChange={(e) => setVcName(e.target.value)} placeholder="Full name" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                    <input value={vcPhone} onChange={(e) => setVcPhone(e.target.value)} placeholder="Phone number" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                    <input value={vcEmail} onChange={(e) => setVcEmail(e.target.value)} placeholder="Email address" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                    <input value={vcOrg} onChange={(e) => setVcOrg(e.target.value)} placeholder="Company / Role" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                    <input value={vcUrl} onChange={(e) => setVcUrl(e.target.value)} placeholder="Website / LinkedIn / GitHub" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                  </>
                )}

                {payloadKind === 'url' && (
                  <input value={urlVal} onChange={(e) => setUrlVal(e.target.value)} placeholder="https://example.com" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink" />
                )}

                {payloadKind === 'upi' && (
                  <>
                    <input value={upiPa} onChange={(e) => setUpiPa(e.target.value)} placeholder="UPI ID (e.g. name@okaxis)" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink" />
                    <input value={upiPn} onChange={(e) => setUpiPn(e.target.value)} placeholder="Payee name" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                    <div className="grid grid-cols-2 gap-2">
                      <input value={upiAm} onChange={(e) => setUpiAm(e.target.value)} placeholder="Amount (optional)" inputMode="decimal" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                      <input value={upiTn} onChange={(e) => setUpiTn(e.target.value)} placeholder="Note (optional)" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                    </div>
                  </>
                )}

                {payloadKind === 'wifi' && (
                  <>
                    <input value={wifiSsid} onChange={(e) => setWifiSsid(e.target.value)} placeholder="Wi-Fi network name (SSID)" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                    <input value={wifiPass} onChange={(e) => setWifiPass(e.target.value)} placeholder="Password (blank if Open)" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink" />
                    <select value={wifiSec} onChange={(e) => setWifiSec(e.target.value as typeof wifiSec)} className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink">
                      <option value="WPA2">WPA2 / WPA3</option>
                      <option value="WPA">WPA</option>
                      <option value="Open">Open (no password)</option>
                    </select>
                  </>
                )}

                {payloadKind === 'text' && (
                  <textarea rows={3} value={plainText} onChange={(e) => setPlainText(e.target.value)} placeholder="Enter custom note or text..." className="wb-surface w-full rounded-xl border-[1.5px] border-[var(--wb-border)] p-3 text-xs font-medium wb-ink" />
                )}

                {(payloadKind === 'phone' || payloadKind === 'sms') && (
                  <>
                    <input value={phoneVal} onChange={(e) => setPhoneVal(e.target.value)} placeholder="+91 98765 43210" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink" />
                    {payloadKind === 'sms' && (
                      <textarea rows={2} value={smsBody} onChange={(e) => setSmsBody(e.target.value)} placeholder="SMS message text..." className="wb-surface w-full rounded-xl border-[1.5px] border-[var(--wb-border)] p-3 text-xs font-medium wb-ink" />
                    )}
                  </>
                )}

                {payloadKind === 'email' && (
                  <>
                    <input value={emailTo} onChange={(e) => setEmailTo(e.target.value)} placeholder="recipient@example.com" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                    <input value={emailSubj} onChange={(e) => setEmailSubj(e.target.value)} placeholder="Subject (optional)" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
                  </>
                )}

                {payloadKind === 'geo' && (
                  <div className="grid grid-cols-2 gap-2">
                    <input value={geoLat} onChange={(e) => setGeoLat(e.target.value)} placeholder="Latitude (e.g. 12.9716)" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink" />
                    <input value={geoLng} onChange={(e) => setGeoLng(e.target.value)} placeholder="Longitude (e.g. 77.5946)" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink" />
                  </div>
                )}
              </div>
            </>
          )}

          {/* Live Byte-Size Estimator for NTAG213/215/216 */}
          <div className="wb-card-sm flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5">
            <span className="text-xs font-bold wb-ink tabular-nums">
              Tag size: <span className="text-orange-500">{estimatedBytes} bytes</span>
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${
                ntagFit.ok213
                  ? 'border-emerald-700 bg-emerald-200 text-emerald-950'
                  : ntagFit.ok216
                    ? 'border-amber-700 bg-amber-200 text-amber-950'
                    : 'border-rose-700 bg-rose-200 text-rose-950'
              }`}
            >
              {ntagFit.label}
            </span>
          </div>

          <button
            type="button"
            disabled={writeRecords.length === 0 || scanning}
            onClick={() => void startTagAction('write', writeRecords)}
            className="wb-btn-accent wb-press flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-black disabled:opacity-50"
          >
            <Radio className="h-4.5 w-4.5" /> Write to NFC Tag
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={scanning}
              onClick={() => void startTagAction('erase')}
              className="wb-card-sm wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink disabled:opacity-50"
            >
              <Eraser className="h-4 w-4 text-amber-600" /> Erase / Format
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => setShowLockConfirm(true)}
              className="wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-rose-500 bg-rose-100 text-xs font-extrabold text-rose-800 dark:bg-rose-500/20 dark:text-rose-200 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" /> Make Read-Only
            </button>
          </div>
        </div>
      )}

      {/* -------------------- TAB 3: SHARE MY DETAILS -------------------- */}
      {tab === 'share' && (
        <div className="space-y-4">
          <div className="wb-surface-alt space-y-2.5 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-4">
            <h3 className="text-xs font-black uppercase tracking-wider wb-ink">
              My Digital Profile Card
            </h3>
            <input value={profile.name} onChange={(e) => handleSaveProfile({ name: e.target.value })} placeholder="Your full name" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
            <input value={profile.org} onChange={(e) => handleSaveProfile({ org: e.target.value })} placeholder="Role / Company" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
            <input value={profile.phone} onChange={(e) => handleSaveProfile({ phone: e.target.value })} placeholder="Phone number" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
            <input value={profile.email} onChange={(e) => handleSaveProfile({ email: e.target.value })} placeholder="Email" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
            <input value={profile.url} onChange={(e) => handleSaveProfile({ url: e.target.value })} placeholder="Website / LinkedIn / GitHub" className="wb-surface h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink" />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                const vcard = buildVCardString(profile);
                if (!profile.name.trim() && !profile.phone.trim()) {
                  showToast('error', 'Enter your name or phone first.');
                  return;
                }
                void startTagAction('write', [buildMimeRecord('text/vcard', vcard)]);
              }}
              className="wb-btn-accent wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-black"
            >
              <Radio className="h-4 w-4" /> Write to Tag
            </button>
            <button
              type="button"
              onClick={() => void handleShowProfileQr()}
              className="wb-btn-dark wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold"
            >
              <QrCode className="h-4 w-4" /> Show as QR
            </button>
            <button
              type="button"
              onClick={() => void handleShareProfile()}
              className="wb-card-sm wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink"
            >
              <Share2 className="h-4 w-4 text-blue-500" /> Share Sheet
            </button>
          </div>

          {qrDataUrl && (
            <div className="wb-card flex flex-col items-center gap-2 rounded-3xl p-5">
              <img src={qrDataUrl} alt="Contact QR code" className="h-52 w-52 rounded-2xl border border-[var(--wb-border)] bg-white p-2" />
              <p className="text-[11px] font-bold wb-muted">Scan from any iPhone or Android camera</p>
            </div>
          )}

          <div className="flex items-start gap-2.5 rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)] p-3 text-[11.5px] font-medium wb-muted">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
            <span>
              Android 10+ no longer supports phone-to-phone NFC Beam. Share by writing your
              card to an NFC sticker or keychain, or show the QR code above.
            </span>
          </div>
        </div>
      )}

      {/* Permanent Read-Only Lock Confirmation Modal */}
      {showLockConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="animate-modal-fade fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
        >
          <div className="animate-modal-sheet wb-card w-full max-w-xs space-y-3.5 rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
                <h3 className="text-base font-black wb-ink">Permanent Lock</h3>
              </div>
              <button type="button" onClick={() => setShowLockConfirm(false)} className="wb-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs font-medium leading-relaxed wb-muted">
              Making an NFC tag <strong>Read-Only is permanent and irreversible</strong>. You will
              never be able to erase or rewrite this tag again.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowLockConfirm(false)}
                className="wb-card-sm wb-press h-10 flex-1 rounded-xl text-xs font-bold wb-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLockConfirm(false);
                  void startTagAction('lock');
                }}
                className="wb-press h-10 flex-1 rounded-xl border-[1.5px] border-rose-700 bg-rose-600 text-xs font-black text-white"
              >
                Lock Forever
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
