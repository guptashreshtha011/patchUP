import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { CapacitorNfc, type NdefRecord } from '@capgo/capacitor-nfc';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BadgeCheck,
  Camera,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  Delete,
  Download,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  HeartPulse,
  IdCard,
  KeyRound,
  Landmark,
  LayoutGrid,
  Lock,
  Nfc,
  Pencil,
  Plus,
  Receipt,
  Share2,
  Shield,
  ShieldCheck,
  Ticket,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  changeVaultPin,
  createVault,
  deleteEncryptedAttachment,
  getExpiryStatus,
  getVaultStatus,
  loadVaultRecords,
  maskSecretValue,
  readDecryptedAttachment,
  saveEncryptedAttachment,
  saveVaultRecords,
  unlockVault,
  type VaultAttachmentMeta,
  type VaultCategoryId,
  type VaultDocumentRecord,
  type VaultSession,
} from '../engines/vaultEngine';
import { OutputPreviewModal } from '../components/OutputPreviewModal';
import { Oct8Mark } from '../components/Oct8Mark';
import { WalletCardFace, WalletCardMini } from '../components/vault/VaultCardArtwork';
import {
  buildTextRecord,
  buildUriRecord,
  decodeNdefRecord,
  formatTagUid,
} from '../utils/ndefUtils';
import {
  formatMaskedIdentifier,
  MORE_ADD_PRESETS,
  resolveWalletGroup,
  sortQuickAccessRecords,
  WALLET_GROUPS,
  type WalletGroupId,
} from '../components/vault/walletStyle';
import { pushBackHandler } from '../lib/backButtonStack';
import { copyTextToClipboard, saveOutputFile, shareToolOutput } from '../lib/native';
import { friendlyError } from '../utils/friendlyError';
import type { ToolResult } from '../types/tool';

interface VaultViewProps {
  onSendFileToTools: (file: File) => void;
}

type WalletTab = 'quick' | 'all';

const AUTO_LOCK_MS = 3 * 60 * 1000;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getGroupIcon(groupId: WalletGroupId) {
  switch (groupId) {
    case 'cards':
      return CreditCard;
    case 'upi':
      return Landmark;
    case 'ids':
      return IdCard;
    case 'tickets':
      return Ticket;
    case 'bills':
      return Receipt;
    case 'notes':
      return KeyRound;
  }
}

function getMorePresetIcon(id: string) {
  switch (id) {
    case 'insurance':
      return Shield;
    case 'education':
      return GraduationCap;
    case 'medical':
      return HeartPulse;
    default:
      return BadgeCheck;
  }
}

function PinPad({
  pinLength,
  value,
  busy,
  onChange,
  onSubmit,
}: {
  pinLength: 4 | 6;
  value: string;
  busy: boolean;
  onChange: (next: string) => void;
  onSubmit: (pin: string) => void;
}) {
  const handleDigit = (digit: string) => {
    if (busy || value.length >= pinLength) return;
    const next = value + digit;
    onChange(next);
    if (next.length === pinLength) {
      window.setTimeout(() => onSubmit(next), 90);
    }
  };

  const handleBackspace = () => {
    if (busy || value.length === 0) return;
    onChange(value.slice(0, -1));
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-center gap-3.5 py-2">
        {Array.from({ length: pinLength }).map((_, i) => {
          const filled = i < value.length;
          return (
            <span
              key={i}
              className={`h-4 w-4 rounded-full border-2 border-[var(--wb-border)] transition-transform ${
                filled
                  ? 'scale-110 bg-orange-500 shadow-[1.5px_1.5px_0px_var(--wb-shadow)]'
                  : 'bg-[var(--wb-surface-alt)]'
              }`}
            />
          );
        })}
      </div>

      <div className="mx-auto grid max-w-[268px] grid-cols-3 gap-2.5">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={busy}
            onClick={() => handleDigit(digit)}
            className="wb-card-sm wb-press flex h-14 items-center justify-center rounded-2xl text-xl font-black tabular-nums wb-ink disabled:opacity-50"
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          disabled={busy || value.length === 0}
          onClick={() => onChange('')}
          className="wb-surface-alt wb-press flex h-14 items-center justify-center rounded-2xl border-[1.5px] border-[var(--wb-border)] text-xs font-extrabold wb-muted disabled:opacity-40"
        >
          Clear
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => handleDigit('0')}
          className="wb-card-sm wb-press flex h-14 items-center justify-center rounded-2xl text-xl font-black tabular-nums wb-ink disabled:opacity-50"
        >
          0
        </button>
        <button
          type="button"
          disabled={busy || value.length === 0}
          onClick={handleBackspace}
          aria-label="Backspace"
          className="wb-surface-alt wb-press flex h-14 items-center justify-center rounded-2xl border-[1.5px] border-[var(--wb-border)] wb-ink disabled:opacity-40"
        >
          <Delete className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

export default function VaultView({ onSendFileToTools }: VaultViewProps) {
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [pinLength, setPinLength] = useState<4 | 6>(4);
  const [session, setSession] = useState<VaultSession | null>(null);
  const [records, setRecords] = useState<VaultDocumentRecord[]>([]);

  // Auth / Setup UI state
  const [pinInput, setPinInput] = useState('');
  const [setupStage, setSetupStage] = useState<'create' | 'confirm'>('create');
  const [firstPin, setFirstPin] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Samsung Wallet navigation state
  const [walletTab, setWalletTab] = useState<WalletTab>('quick');
  const [activeGroup, setActiveGroup] = useState<WalletGroupId | null>(null);
  const [carouselDocId, setCarouselDocId] = useState<string | null>(null);
  const [showQuickEditModal, setShowQuickEditModal] = useState(false);

  // Revealed state keyed by record id (keeps quick toggle inside deck/carousel/detail)
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Modals & Preview
  const [selectedDoc, setSelectedDoc] = useState<VaultDocumentRecord | null>(null);
  const [revealedPin, setRevealedPin] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [showPinModal, setShowPinModal] = useState(false);
  const [previewResult, setPreviewResult] = useState<{ title: string; result: ToolResult } | null>(null);

  // Decrypted preview attachments cache for selectedDoc
  const [previewMap, setPreviewMap] = useState<Record<string, { file: File; url: string }>>({});
  const previewUrlsRef = useRef<string[]>([]);

  // Add / Edit Document Form
  const [formGroup, setFormGroup] = useState<WalletGroupId>('ids');
  const [formCategory, setFormCategory] = useState<VaultCategoryId>('identity');
  const [formSubType, setFormSubType] = useState('Aadhaar / National ID');
  const [formTitle, setFormTitle] = useState('');
  const [formNumber, setFormNumber] = useState('');
  const [formPinOrCode, setFormPinOrCode] = useState('');
  const [formExpiry, setFormExpiry] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formPinned, setFormPinned] = useState(true);
  const [formFromNfc, setFormFromNfc] = useState(false);
  const [formExistingAttachments, setFormExistingAttachments] = useState<VaultAttachmentMeta[]>([]);
  const [formFiles, setFormFiles] = useState<Array<{ file: File; label: 'Front' | 'Back' | 'Document' }>>([]);
  const [savingDoc, setSavingDoc] = useState(false);
  const [addModalError, setAddModalError] = useState<string | null>(null);

  // NFC Scan / Write modal state
  const [nfcModalMode, setNfcModalMode] = useState<'read' | 'write' | null>(null);
  const [nfcShowSettingsBtn, setNfcShowSettingsBtn] = useState(false);
  const nfcListenerRef = useRef<PluginListenerHandle | null>(null);
  const pendingNfcWriteRef = useRef<NdefRecord[]>([]);

  // Change PIN modal state
  const [newPinLength, setNewPinLength] = useState<4 | 6>(4);
  const [newPinValue, setNewPinValue] = useState('');
  const [confirmNewPinValue, setConfirmNewPinValue] = useState('');
  const [showNewPin, setShowNewPin] = useState(false);
  const [pinModalError, setPinModalError] = useState<string | null>(null);
  const [changePinBusy, setChangePinBusy] = useState(false);

  // Toast feedback
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const cameraRef = useRef<HTMLInputElement>(null);
  const filePickRef = useRef<HTMLInputElement>(null);
  const pendingAttachLabelRef = useRef<'Front' | 'Back' | 'Document'>('Document');
  const inactivityTimerRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; pointerId: number; moved: boolean } | null>(null);
  const suppressCardClickRef = useRef(false);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [isDraggingCard, setIsDraggingCard] = useState(false);

  const showToast = useCallback((kind: 'success' | 'error', msg: string) => {
    if (kind === 'error') {
      setVaultError(msg);
      window.setTimeout(() => setVaultError((cur) => (cur === msg ? null : cur)), 4500);
    } else {
      setStatusMessage(msg);
      window.setTimeout(() => setStatusMessage((cur) => (cur === msg ? null : cur)), 3200);
    }
  }, []);

  const stopVaultNfc = useCallback(async () => {
    try {
      if (nfcListenerRef.current) {
        await nfcListenerRef.current.remove();
        nfcListenerRef.current = null;
      }
      if (Capacitor.isNativePlatform()) {
        await CapacitorNfc.stopScanning().catch(() => {});
      }
    } finally {
      setNfcModalMode(null);
    }
  }, []);

  useEffect(() => {
    return () => {
      void stopVaultNfc();
    };
  }, [stopVaultNfc]);

  // Register modals & subviews on global Android Back button stack
  useEffect(() => {
    if (!nfcModalMode) return;
    return pushBackHandler(() => {
      void stopVaultNfc();
      return true;
    });
  }, [nfcModalMode, stopVaultNfc]);

  useEffect(() => {
    if (!selectedDoc) return;
    return pushBackHandler(() => {
      setSelectedDoc(null);
      return true;
    });
  }, [selectedDoc]);

  useEffect(() => {
    if (!showQuickEditModal) return;
    return pushBackHandler(() => {
      setShowQuickEditModal(false);
      return true;
    });
  }, [showQuickEditModal]);

  useEffect(() => {
    if (!showAddModal) return;
    return pushBackHandler(() => {
      if (!savingDoc) setShowAddModal(false);
      return true;
    });
  }, [showAddModal, savingDoc]);

  useEffect(() => {
    if (!showPinModal) return;
    return pushBackHandler(() => {
      if (!changePinBusy) setShowPinModal(false);
      return true;
    });
  }, [showPinModal, changePinBusy]);

  useEffect(() => {
    if (!carouselDocId) return;
    return pushBackHandler(() => {
      setCarouselDocId(null);
      return true;
    });
  }, [carouselDocId]);

  useEffect(() => {
    if (!activeGroup) return;
    return pushBackHandler(() => {
      setActiveGroup(null);
      return true;
    });
  }, [activeGroup]);

  const clearPreviewUrls = useCallback(() => {
    for (const url of previewUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    previewUrlsRef.current = [];
    setPreviewMap({});
  }, []);

  const lockVault = useCallback(() => {
    clearPreviewUrls();
    setPreviewResult(null);
    setSession(null);
    setRecords([]);
    setSelectedDoc(null);
    setCarouselDocId(null);
    setActiveGroup(null);
    setShowQuickEditModal(false);
    setShowAddModal(false);
    setShowPinModal(false);
    setPinInput('');
    setAuthError(null);
    setRevealedIds({});
    setRevealedPin(false);
    setConfirmDelete(false);
    setPinModalError(null);
    setAddModalError(null);
    setVaultError(null);
    void getVaultStatus().then((status) => {
      setInitialized(status.initialized);
      setPinLength(status.pinLength);
    });
  }, [clearPreviewUrls]);

  // Load vault initialization status on mount
  useEffect(() => {
    let active = true;
    void getVaultStatus().then((status) => {
      if (!active) return;
      setInitialized(status.initialized);
      setPinLength(status.pinLength);
    });
    return () => {
      active = false;
      clearPreviewUrls();
    };
  }, [clearPreviewUrls]);

  // Auto-lock on backgrounding or inactivity
  useEffect(() => {
    if (!session) return;

    const resetTimer = () => {
      if (inactivityTimerRef.current !== null) {
        window.clearTimeout(inactivityTimerRef.current);
      }
      inactivityTimerRef.current = window.setTimeout(lockVault, AUTO_LOCK_MS);
    };

    const onVisibility = () => {
      if (document.hidden) lockVault();
    };

    resetTimer();
    window.addEventListener('pointerdown', resetTimer);
    window.addEventListener('keydown', resetTimer);
    document.addEventListener('visibilitychange', onVisibility);

    let removeCapListener: (() => void) | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) lockVault();
      }).then((h) => {
        removeCapListener = () => void h.remove();
      });
    }

    return () => {
      if (inactivityTimerRef.current !== null) window.clearTimeout(inactivityTimerRef.current);
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      removeCapListener?.();
    };
  }, [session, lockVault]);

  // Decrypt attachments when opening a document detail sheet
  useEffect(() => {
    clearPreviewUrls();
    setRevealedPin(false);
    setConfirmDelete(false);

    if (!session || !selectedDoc || selectedDoc.attachments.length === 0) return;
    let cancelled = false;

    void (async () => {
      const next: Record<string, { file: File; url: string }> = {};
      for (const att of selectedDoc.attachments) {
        try {
          const decryptedFile = await readDecryptedAttachment(session, att);
          const url = URL.createObjectURL(decryptedFile);
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          previewUrlsRef.current.push(url);
          next[att.id] = { file: decryptedFile, url };
        } catch {
          // Skip corrupted attachment cleanly
        }
      }
      if (!cancelled) setPreviewMap(next);
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedDoc, session, clearPreviewUrls]);

  const quickAccessCards = useMemo(() => sortQuickAccessRecords(records), [records]);
  const activeQuickIndex = useMemo(
    () => (carouselDocId ? quickAccessCards.findIndex((c) => c.id === carouselDocId) : -1),
    [carouselDocId, quickAccessCards]
  );

  // Reset drag state whenever focused card changes or collapses
  useEffect(() => {
    setDragOffset({ dx: 0, dy: 0 });
    setIsDraggingCard(false);
    dragStartRef.current = null;
  }, [carouselDocId]);

  // Lock body scroll while any Vault modal is open
  const anyVaultModalOpen =
    showQuickEditModal || Boolean(selectedDoc) || showAddModal || showPinModal || Boolean(nfcModalMode);
  useEffect(() => {
    if (!anyVaultModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [anyVaultModalOpen]);

  // Group counts for All Grid
  const groupCounts = useMemo(() => {
    const counts: Record<WalletGroupId, number> = {
      cards: 0,
      upi: 0,
      ids: 0,
      tickets: 0,
      bills: 0,
      notes: 0,
    };
    for (const r of records) {
      counts[resolveWalletGroup(r)] += 1;
    }
    return counts;
  }, [records]);

  const activeGroupRecords = useMemo(() => {
    if (!activeGroup) return [];
    return records.filter((r) => resolveWalletGroup(r) === activeGroup);
  }, [records, activeGroup]);

  const handlePinSubmit = async (entered: string) => {
    setAuthError(null);
    if (!initialized) {
      if (setupStage === 'create') {
        setFirstPin(entered);
        setPinInput('');
        setSetupStage('confirm');
        return;
      }
      if (entered !== firstPin) {
        setAuthError('PINs did not match. Start over.');
        setPinInput('');
        setFirstPin('');
        setSetupStage('create');
        return;
      }
      setAuthBusy(true);
      try {
        const nextSession = await createVault(entered, pinLength);
        setInitialized(true);
        setSession(nextSession);
        setRecords([]);
        setPinInput('');
      } catch (err) {
        setAuthError(friendlyError(err, 'Couldn’t create your vault. Please try again.'));
        setPinInput('');
      } finally {
        setAuthBusy(false);
      }
      return;
    }

    setAuthBusy(true);
    try {
      const nextSession = await unlockVault(entered);
      const list = await loadVaultRecords(nextSession);
      setSession(nextSession);
      setRecords(list);
      setPinInput('');
    } catch (err) {
      setAuthError(friendlyError(err, 'Incorrect PIN. Please try again.'));
      setPinInput('');
    } finally {
      setAuthBusy(false);
    }
  };

  const openAddModal = (preset?: { groupId: WalletGroupId; category?: VaultCategoryId; subType?: string }) => {
    const groupMeta = WALLET_GROUPS.find((g) => g.id === (preset?.groupId ?? activeGroup ?? 'ids')) ?? WALLET_GROUPS[2];
    setEditingDocId(null);
    setFormGroup(groupMeta.id);
    setFormCategory(preset?.category ?? groupMeta.defaultCategory);
    setFormSubType(preset?.subType ?? groupMeta.defaultSubType);
    setFormTitle('');
    setFormNumber('');
    setFormPinOrCode('');
    setFormExpiry('');
    setFormNotes('');
    setFormPinned(true);
    setFormFromNfc(false);
    setNfcShowSettingsBtn(false);
    setFormExistingAttachments([]);
    setFormFiles([]);
    setAddModalError(null);
    setShowAddModal(true);
  };

  const openEditModal = (doc: VaultDocumentRecord) => {
    const grp = resolveWalletGroup(doc);
    setSelectedDoc(null);
    setEditingDocId(doc.id);
    setFormGroup(grp);
    setFormCategory(doc.category);
    setFormSubType(doc.subType);
    setFormTitle(doc.title);
    setFormNumber(doc.numberValue ?? '');
    setFormPinOrCode(doc.pinOrCode ?? '');
    setFormExpiry(doc.expiryDate ?? '');
    setFormNotes(doc.notes ?? '');
    setFormPinned(doc.pinnedQuickAccess !== false);
    setFormFromNfc(Boolean(doc.fromNfc));
    setNfcShowSettingsBtn(false);
    setFormExistingAttachments([...doc.attachments]);
    setFormFiles([]);
    setAddModalError(null);
    setShowAddModal(true);
  };

  const handleSaveDocument = async () => {
    if (!session || !formTitle.trim()) return;
    setSavingDoc(true);
    setAddModalError(null);
    setVaultError(null);
    try {
      const uploadedAttachments: VaultAttachmentMeta[] = [];
      for (const entry of formFiles) {
        const meta = await saveEncryptedAttachment(session, entry.file, entry.label);
        uploadedAttachments.push(meta);
      }

      const now = Date.now();
      let updated: VaultDocumentRecord[];

      if (editingDocId) {
        updated = records.map((r) =>
          r.id === editingDocId
            ? {
                ...r,
                title: formTitle.trim(),
                category: formCategory,
                subType: formSubType,
                numberValue: formNumber.trim() || undefined,
                pinOrCode: formPinOrCode.trim() || undefined,
                expiryDate: formExpiry || undefined,
                notes: formNotes.trim() || undefined,
                pinnedQuickAccess: formPinned,
                fromNfc: formFromNfc || undefined,
                attachments: [...formExistingAttachments, ...uploadedAttachments],
                updatedAt: now,
              }
            : r
        );
      } else {
        const newRecord: VaultDocumentRecord = {
          id: `doc-${now}-${Math.random().toString(36).slice(2, 7)}`,
          title: formTitle.trim(),
          category: formCategory,
          subType: formSubType,
          numberValue: formNumber.trim() || undefined,
          pinOrCode: formPinOrCode.trim() || undefined,
          expiryDate: formExpiry || undefined,
          notes: formNotes.trim() || undefined,
          pinnedQuickAccess: formPinned,
          fromNfc: formFromNfc || undefined,
          quickAccessOrder: records.length,
          attachments: uploadedAttachments,
          createdAt: now,
          updatedAt: now,
        };
        updated = [newRecord, ...records];
      }

      await saveVaultRecords(session, updated);
      setRecords(updated);
      setShowAddModal(false);
      setEditingDocId(null);
      showToast('success', editingDocId ? 'Card updated.' : 'Saved in wallet.');
    } catch (err) {
      const msg = friendlyError(err, 'Couldn’t save this item. Try again.');
      setAddModalError(msg);
      showToast('error', msg);
    } finally {
      setSavingDoc(false);
    }
  };

  const handleDeleteDocument = async (doc: VaultDocumentRecord) => {
    if (!session) return;
    try {
      const updated = records.filter((r) => r.id !== doc.id);
      await saveVaultRecords(session, updated);
      for (const att of doc.attachments) {
        await deleteEncryptedAttachment(att.id);
      }
      setRecords(updated);
      setSelectedDoc(null);
      if (carouselDocId === doc.id) {
        setCarouselDocId(null);
      }
      showToast('success', 'Item removed from vault.');
    } catch (err) {
      showToast('error', friendlyError(err, 'Couldn’t delete this item.'));
    }
  };

  const handleToggleQuickPin = async (docId: string) => {
    if (!session) return;
    try {
      const updated = records.map((r) =>
        r.id === docId ? { ...r, pinnedQuickAccess: r.pinnedQuickAccess === false } : r
      );
      await saveVaultRecords(session, updated);
      setRecords(updated);
    } catch (err) {
      showToast('error', friendlyError(err, 'Couldn’t update Quick Access.'));
    }
  };

  const handleMoveQuickCard = async (docId: string, dir: -1 | 1) => {
    if (!session) return;
    const pinned = sortQuickAccessRecords(records);
    const idx = pinned.findIndex((r) => r.id === docId);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= pinned.length) return;

    const reordered = [...pinned];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    const orderMap = new Map(reordered.map((r, i) => [r.id, i]));
    const updated = records.map((r) =>
      orderMap.has(r.id) ? { ...r, quickAccessOrder: orderMap.get(r.id) } : r
    );
    try {
      await saveVaultRecords(session, updated);
      setRecords(updated);
    } catch (err) {
      showToast('error', friendlyError(err, 'Couldn’t reorder cards right now.'));
    }
  };

  const handleCopy = async (value: string, key: string) => {
    try {
      await copyTextToClipboard(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1600);
    } catch (err) {
      showToast('error', friendlyError(err, 'Unable to copy to clipboard.'));
    }
  };

  const handleSaveAttachment = async (name: string, mimeType: string, file: File) => {
    try {
      const saved = await saveOutputFile({ name, mimeType, data: file });
      showToast('success', `Saved to ${saved.location}`);
    } catch (err) {
      showToast('error', friendlyError(err, 'Couldn’t save this file. Check phone storage and try again.'));
    }
  };

  const handleShareAttachment = async (title: string, name: string, mimeType: string, file: File) => {
    try {
      await shareToolOutput({ title, file: { name, mimeType, data: file } });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      showToast('error', friendlyError(err, 'Couldn’t share this file right now.'));
    }
  };

  const checkVaultNfcReady = useCallback(async (): Promise<boolean> => {
    setNfcShowSettingsBtn(false);
    if (!Capacitor.isNativePlatform()) {
      const msg = 'NFC scanning works on an NFC-enabled Android phone.';
      setAddModalError(msg);
      showToast('error', msg);
      return false;
    }
    try {
      const sup = await CapacitorNfc.isSupported();
      if (!sup.supported) {
        const msg = "Your phone doesn't support NFC, so you can't scan NFC tags here.";
        setAddModalError(msg);
        showToast('error', msg);
        return false;
      }
      const statusRes = await CapacitorNfc.getStatus();
      if (statusRes.status !== 'NFC_OK') {
        const msg = 'NFC is turned off on your phone. Turn it on in Settings to scan a card or tag.';
        setNfcShowSettingsBtn(true);
        setAddModalError(msg);
        showToast('error', msg);
        return false;
      }
      return true;
    } catch (err) {
      const msg = friendlyError(err, "Couldn't check NFC right now. Try again.");
      setAddModalError(msg);
      showToast('error', msg);
      return false;
    }
  }, [showToast]);

  const handleStartNfcScanToAdd = async () => {
    setAddModalError(null);
    const ready = await checkVaultNfcReady();
    if (!ready) return;

    await stopVaultNfc();
    setNfcModalMode('read');

    try {
      nfcListenerRef.current = await CapacitorNfc.addListener('nfcEvent', async (event) => {
        const tag = event.tag;
        const uid = formatTagUid(tag.id);
        const rawRecords = tag.ndefMessage ?? [];

        if (rawRecords.length > 0) {
          const decoded = rawRecords.map(decodeNdefRecord);
          const primary = decoded[0]?.parsed;
          const rawCombinedText = decoded.map((d) => d.text).filter(Boolean).join('\n');

          let nextTitle = 'NFC Tag';
          let nextGroup: WalletGroupId = 'notes';
          let nextCat: VaultCategoryId = 'other';
          let nextSub = 'Pass / Tag';
          let nextNumber = '';
          let nextPin = '';
          let nextExpiry = '';
          const unmappedNotes: string[] = [];

          // Helper to normalize MM/YY, MM/YYYY, or YYYY-MM-DD into <input type="date"> YYYY-MM-DD
          const normalizeExpiryDate = (raw: string): string => {
            const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
            if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
            const mmYyyy = /^(\d{1,2})[\/\-](\d{2,4})$/.exec(raw.trim());
            if (mmYyyy) {
              const mm = mmYyyy[1].padStart(2, '0');
              const yr = mmYyyy[2].length === 2 ? `20${mmYyyy[2]}` : mmYyyy[2];
              if (Number(mm) >= 1 && Number(mm) <= 12) return `${yr}-${mm}-01`;
            }
            return '';
          };

          if (primary?.type === 'upi') {
            nextGroup = 'upi';
            nextCat = 'other';
            nextSub = 'UPI ID';
            const payee = primary.fields.find((f) => f.label === 'Payee Name')?.value;
            const upiId = primary.fields.find((f) => f.label === 'UPI ID')?.value;
            nextTitle = payee || 'UPI NFC Tag';
            nextNumber = upiId || primary.rawValue;
            primary.fields.forEach((f) => {
              if (f.label !== 'Payee Name' && f.label !== 'UPI ID') {
                unmappedNotes.push(`${f.label}: ${f.value}`);
              }
            });
          } else if (primary?.type === 'vcard') {
            nextGroup = 'ids';
            nextCat = 'identity';
            nextSub = 'Contact Card';
            const name = primary.fields.find((f) => f.label === 'Name')?.value;
            const phone = primary.fields.find((f) => f.label === 'Phone')?.value;
            const email = primary.fields.find((f) => f.label === 'Email')?.value;
            nextTitle = name || 'Digital Business Card';
            nextNumber = phone || email || uid;
            primary.fields.forEach((f) => {
              if (f.label !== 'Name' && f.label !== 'Phone') {
                unmappedNotes.push(`${f.label}: ${f.value}`);
              }
            });
          } else if (primary?.type === 'wifi') {
            nextGroup = 'notes';
            nextCat = 'other';
            nextSub = 'Wi-Fi Pass';
            const ssid = primary.fields.find((f) => f.label === 'Network (SSID)')?.value;
            const pass = primary.fields.find((f) => f.label === 'Password')?.value;
            nextTitle = ssid ? `Wi-Fi: ${ssid}` : 'Wi-Fi NFC Tag';
            nextNumber = ssid || uid;
            nextPin = pass || '';
            const sec = primary.fields.find((f) => f.label === 'Security')?.value;
            if (sec) unmappedNotes.push(`Security: ${sec}`);
          } else if (primary?.type === 'url') {
            nextGroup = 'notes';
            nextCat = 'other';
            nextSub = 'Link / Tag';
            nextTitle = primary.title || 'NFC Link';
            nextNumber = primary.rawValue;
          } else {
            // Structured key/value text or plain text (extract Card Number, Expiry, Holder/Title, PIN)
            nextTitle = primary?.title && primary.title !== 'Plain Text' ? primary.title : 'NFC Tag';
            const lines = rawCombinedText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            for (const line of lines) {
              const kv = /^([^:]{2,24}):\s*(.+)$/.exec(line);
              if (kv) {
                const k = kv[1].toLowerCase();
                const v = kv[2].trim();
                if (/name|holder|title|label|issuer|bank|company/.test(k) && nextTitle === 'NFC Tag') {
                  nextTitle = v;
                } else if (/card|number|id|upi|account|code/.test(k) && !nextNumber) {
                  nextNumber = v;
                } else if (/expir|valid/.test(k) && !nextExpiry) {
                  const norm = normalizeExpiryDate(v);
                  if (norm) nextExpiry = norm;
                  else unmappedNotes.push(line);
                } else if (/pin|cvv|pass/.test(k) && !nextPin) {
                  nextPin = v;
                } else {
                  unmappedNotes.push(line);
                }
              } else {
                const cardMatch = /\b(?:\d[ -]*?){12,19}\b/.exec(line);
                const expMatch = /\b(0?[1-9]|1[0-2])[\/\-](\d{2}|\d{4})\b/.exec(line);
                if (cardMatch && !nextNumber) {
                  nextNumber = cardMatch[0].replace(/\s+/g, ' ').trim();
                  nextGroup = 'cards';
                  nextCat = 'cards';
                  nextSub = 'Credit Card';
                } else if (expMatch && !nextExpiry) {
                  nextExpiry = normalizeExpiryDate(expMatch[0]);
                } else {
                  unmappedNotes.push(line);
                }
              }
            }
            if (!nextNumber) nextNumber = rawCombinedText || uid;
          }

          setFormGroup(nextGroup);
          setFormCategory(nextCat);
          setFormSubType(nextSub);
          setFormTitle(nextTitle);
          setFormNumber(nextNumber);
          setFormPinOrCode(nextPin);
          setFormExpiry(nextExpiry);
          setFormNotes(unmappedNotes.join('\n'));
          setFormFromNfc(true);
          showToast('success', 'NFC tag read! Review and save below.');
        } else {
          // Contactless payment / transit / non-NDEF card
          const cleanUid = uid !== 'Unknown UID' ? uid.replace(/:/g, '') : '';
          const shortUid = cleanUid ? cleanUid.slice(-4) : '';
          setFormGroup('cards');
          setFormCategory('cards');
          setFormSubType('Credit Card');
          setFormTitle(shortUid ? `Contactless Card (UID •••• ${shortUid})` : 'Contactless Card');
          setFormNumber(uid !== 'Unknown UID' ? `NFC-UID-${uid}` : '');
          setFormPinOrCode('');
          setFormExpiry('');
          setFormNotes(
            "For security, contactless bank cards don't share full card numbers, expiry, or CVV over NFC. Update the details above if needed."
          );
          setFormFromNfc(true);
          showToast('success', 'Card detected! Update the details above if needed.');
        }

        await stopVaultNfc();
      });

      await CapacitorNfc.startScanning();
    } catch (err) {
      await stopVaultNfc();
      const msg = friendlyError(err, "Couldn't start NFC scanning. Try again.");
      setAddModalError(msg);
      showToast('error', msg);
    }
  };

  const handleStartNfcWrite = async (doc: VaultDocumentRecord) => {
    const ready = await checkVaultNfcReady();
    if (!ready) return;

    const payload = (doc.numberValue || doc.notes || doc.title).trim();
    const isUri = /^(https?:\/\/|upi:\/\/|tel:|mailto:)/i.test(payload);
    pendingNfcWriteRef.current = [
      isUri ? buildUriRecord(payload) : buildTextRecord(`${doc.title}: ${payload}`),
    ];

    await stopVaultNfc();
    setNfcModalMode('write');

    try {
      nfcListenerRef.current = await CapacitorNfc.addListener('nfcEvent', async () => {
        try {
          await CapacitorNfc.write({
            records: pendingNfcWriteRef.current,
            allowFormat: true,
          });
          showToast('success', 'Written to NFC tag!');
        } catch (err) {
          showToast('error', friendlyError(err, "Couldn't write to this NFC tag. Make sure it isn't locked."));
        } finally {
          await stopVaultNfc();
        }
      });
      await CapacitorNfc.startScanning();
    } catch (err) {
      await stopVaultNfc();
      showToast('error', friendlyError(err, "Couldn't start NFC writing. Try again."));
    }
  };

  const handleChangePin = async () => {
    if (!session) return;
    const cleanNew = newPinValue.trim();
    const cleanConfirm = confirmNewPinValue.trim();

    if (cleanNew.length !== newPinLength || !/^\d+$/.test(cleanNew)) {
      setPinModalError(`Enter a valid ${newPinLength}-digit PIN (numbers only).`);
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setPinModalError('New PIN and confirmation do not match.');
      return;
    }

    setChangePinBusy(true);
    setPinModalError(null);
    setVaultError(null);
    try {
      const { session: nextSession, records: verifiedRecords } = await changeVaultPin(
        session,
        cleanNew,
        newPinLength
      );
      setSession(nextSession);
      setPinLength(nextSession.pinLength);
      setRecords(verifiedRecords);
      setShowPinModal(false);
      setNewPinValue('');
      setConfirmNewPinValue('');
      setShowNewPin(false);
      showToast('success', 'PIN updated successfully');
    } catch (err) {
      const msg = friendlyError(err, 'Couldn’t update your PIN. Your old PIN still works.');
      setPinModalError(msg);
      showToast('error', msg);
    } finally {
      setChangePinBusy(false);
    }
  };

  const toggleRevealId = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activeGroupMeta = WALLET_GROUPS.find((g) => g.id === formGroup) ?? WALLET_GROUPS[2];

  if (initialized === null) {
    return (
      <div className="wb-card rounded-3xl p-10 text-center text-sm font-bold wb-muted">
        Checking local encrypted vault...
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Locked / First-time Setup Screen
  // ---------------------------------------------------------------------------
  if (!session) {
    return (
      <div className="animate-view-enter mx-auto max-w-sm space-y-5 pt-2">
        <div className="wb-card rounded-3xl p-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 -rotate-3 items-center justify-center rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-orange-400 text-zinc-950 shadow-[3px_3px_0px_var(--wb-shadow)]">
            <Lock className="h-6 w-6" strokeWidth={2.4} />
          </div>

          <h1 className="text-xl font-black tracking-tight wb-ink">
            {initialized
              ? 'Saved Docs Vault'
              : setupStage === 'create'
                ? 'Create Vault PIN'
                : 'Confirm Your PIN'}
          </h1>

          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[var(--wb-border)] bg-emerald-100 px-3 py-1 text-[10.5px] font-bold text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2.3} />
            Private &amp; stored only on this phone
          </div>

          {!initialized && setupStage === 'create' && (
            <div className="mt-4 inline-flex rounded-full border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)] p-1">
              <button
                type="button"
                onClick={() => {
                  setPinLength(4);
                  setPinInput('');
                }}
                className={`min-h-[34px] rounded-full px-3.5 text-xs font-bold ${
                  pinLength === 4 ? 'bg-orange-500 text-white' : 'wb-muted'
                }`}
              >
                4-digit
              </button>
              <button
                type="button"
                onClick={() => {
                  setPinLength(6);
                  setPinInput('');
                }}
                className={`min-h-[34px] rounded-full px-3.5 text-xs font-bold ${
                  pinLength === 6 ? 'bg-orange-500 text-white' : 'wb-muted'
                }`}
              >
                6-digit
              </button>
            </div>
          )}

          {authError && (
            <div className="mt-4 rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">
              {authError}
            </div>
          )}

          <div className="mt-4">
            <PinPad
              pinLength={pinLength}
              value={pinInput}
              busy={authBusy}
              onChange={setPinInput}
              onSubmit={(pin) => void handlePinSubmit(pin)}
            />
          </div>

          <p className="mt-5 text-[11px] font-medium leading-relaxed wb-muted">
            Stays private on your phone. No cloud backup — if you forget your PIN, saved items
            cannot be recovered.
          </p>
        </div>

        <div className="text-center">
          <Oct8Mark size="sm" showPrefix />
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Unlocked Samsung Wallet-Style Vault
  // ---------------------------------------------------------------------------
  const isShowingSubBack = carouselDocId !== null || activeGroup !== null;
  const headerTitle = carouselDocId
    ? 'Card View'
    : activeGroup
      ? WALLET_GROUPS.find((g) => g.id === activeGroup)?.label ?? 'Category'
      : 'Wallet Vault';

  return (
    <>
    <div className="animate-view-enter space-y-4 pb-36">
      {/* Hidden file pickers */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) {
            setFormFiles((prev) => [...prev, { file: picked, label: pendingAttachLabelRef.current }]);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={filePickRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) {
            setFormFiles((prev) => [...prev, { file: picked, label: pendingAttachLabelRef.current }]);
          }
          e.target.value = '';
        }}
      />

      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex min-w-0 items-center gap-2.5">
          {isShowingSubBack && (
            <button
              type="button"
              onClick={() => {
                if (carouselDocId) setCarouselDocId(null);
                else setActiveGroup(null);
              }}
              aria-label="Back"
              className="wb-card-sm wb-press flex h-10 w-10 shrink-0 items-center justify-center rounded-xl wb-ink"
            >
              <ArrowLeft className="h-4.5 w-4.5" strokeWidth={2.4} />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-black tracking-tight wb-ink">{headerTitle}</h1>
            <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              Locked on device · {records.length} {records.length === 1 ? 'item' : 'items'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {activeGroup && (
            <button
              type="button"
              onClick={() => openAddModal({ groupId: activeGroup })}
              aria-label="Add to category"
              className="wb-btn-accent wb-press flex h-10 w-10 items-center justify-center rounded-xl"
            >
              <Plus className="h-4.5 w-4.5" strokeWidth={2.6} />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setNewPinLength(session.pinLength);
              setNewPinValue('');
              setConfirmNewPinValue('');
              setShowNewPin(false);
              setPinModalError(null);
              setShowPinModal(true);
            }}
            aria-label="Change Vault PIN"
            className="wb-card-sm wb-press flex h-10 w-10 items-center justify-center rounded-xl wb-ink"
          >
            <KeyRound className="h-4 w-4" strokeWidth={2.2} />
          </button>
          <button
            type="button"
            onClick={lockVault}
            aria-label="Lock Vault"
            className="wb-btn-dark wb-press flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold"
          >
            <Lock className="h-3.5 w-3.5" strokeWidth={2.3} />
            <span className="hidden sm:inline">Lock</span>
          </button>
        </div>
      </div>

      {/* Feedback banners */}
      {statusMessage && (
        <div className="rounded-xl border-[1.5px] border-[var(--wb-border)] bg-emerald-200 px-3.5 py-2 text-xs font-bold text-emerald-950">
          {statusMessage}
        </div>
      )}
      {vaultError && (
        <div
          role="alert"
          className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3.5 py-2 text-xs font-bold text-rose-900 dark:bg-rose-500/20 dark:text-rose-200"
        >
          {vaultError}
        </div>
      )}

      {/* ================================================================== */}
      {/* VIEW A: Category Detail List View (Top Pill Tabs + Mini Thumbnails) */}
      {/* ================================================================== */}
      {activeGroup ? (
        <div className="space-y-4">
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
            {WALLET_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveGroup(g.id)}
                className={`wb-press min-h-[38px] shrink-0 rounded-full border-[1.5px] border-[var(--wb-border)] px-3.5 text-xs font-bold tabular-nums ${
                  activeGroup === g.id
                    ? 'bg-orange-500 text-white shadow-[2px_2px_0px_var(--wb-shadow)]'
                    : 'wb-surface wb-ink'
                }`}
              >
                {g.shortLabel} ({groupCounts[g.id]})
              </button>
            ))}
          </div>

          {activeGroupRecords.length > 0 ? (
            <div className="space-y-2.5" style={{ touchAction: 'pan-y' }}>
              {activeGroupRecords.map((doc) => {
                const expiryState = getExpiryStatus(doc.expiryDate);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDoc(doc)}
                    className="wb-card-sm wb-press flex w-full items-center gap-3 rounded-2xl p-3 text-left"
                  >
                    <WalletCardMini record={doc} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[14px] font-extrabold wb-ink">
                          {doc.title}
                        </span>
                        {expiryState === 'expired' && (
                          <span className="rounded-md bg-rose-200 px-1.5 py-0.5 text-[9px] font-black text-rose-950">
                            Expired
                          </span>
                        )}
                        {expiryState === 'soon' && (
                          <span className="rounded-md bg-amber-300 px-1.5 py-0.5 text-[9px] font-black text-zinc-950">
                            Soon
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11.5px] wb-muted">
                        {formatMaskedIdentifier(doc)}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 wb-muted" />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="wb-card wb-stripes rounded-3xl px-6 py-10 text-center">
              <p className="text-sm font-black wb-ink">No items in this category yet</p>
              <button
                type="button"
                onClick={() => openAddModal({ groupId: activeGroup })}
                className="wb-btn-accent wb-press mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-black"
              >
                <Plus className="h-4 w-4" /> Add First Item
              </button>
            </div>
          )}
        </div>
      ) : walletTab === 'quick' ? (
        /* ================================================================== */
        /* VIEW C: Quick Access Stacked Card Deck (Samsung Wallet Style)       */
        /* ================================================================== */
        <div className="space-y-4">
          {quickAccessCards.length > 0 ? (
            <>
              {activeQuickIndex >= 0 && (
                <div
                  aria-hidden="true"
                  onClick={() => setCarouselDocId(null)}
                  className="fixed inset-0 z-20 bg-black/40 backdrop-blur-[2px] transition-opacity duration-300"
                />
              )}

              <div
                className="relative z-30 mx-auto w-full max-w-md"
                style={{
                  perspective: '1200px',
                  height:
                    activeQuickIndex >= 0
                      ? `${quickAccessCards.length > 1 ? 375 : 295}px`
                      : `${215 + Math.max(0, quickAccessCards.length - 1) * 54}px`,
                  transition: 'height 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                {quickAccessCards.map((doc, idx) => {
                  const revealed = Boolean(revealedIds[doc.id]);
                  const isFocusedState = activeQuickIndex >= 0;
                  const isActive = idx === activeQuickIndex;
                  const isSingleCard = quickAccessCards.length === 1;

                  let cardTransform: string;
                  let cardOpacity = 1;
                  let cardZIndex = idx + 1;

                  if (!isFocusedState) {
                    const stackScale = isSingleCard
                      ? 1
                      : 1 - (quickAccessCards.length - 1 - idx) * 0.035;
                    cardTransform = `translate3d(0, ${idx * 54}px, 0) scale(${stackScale}) rotateX(0deg)`;
                    cardZIndex = idx + 1;
                  } else if (isActive) {
                    cardZIndex = quickAccessCards.length + 20;
                    if (isDraggingCard) {
                      cardTransform = `translate3d(${dragOffset.dx}px, ${Math.max(
                        -28,
                        dragOffset.dy
                      )}px, 0) scale(1) rotateZ(${dragOffset.dx * 0.025}deg)`;
                    } else {
                      cardTransform = 'translate3d(0, 0, 0) scale(1) rotateX(0deg)';
                    }
                  } else {
                    const nonActiveRank = idx < activeQuickIndex ? idx : idx - 1;
                    cardZIndex = nonActiveRank + 1;
                    cardTransform = `translate3d(0, ${285 + nonActiveRank * 18}px, 0) scale(0.92)`;
                    cardOpacity = 0.35;
                  }

                  const cardTransition =
                    isActive && isDraggingCard
                      ? 'none'
                      : 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease, filter 300ms ease';

                  return (
                    <div
                      key={doc.id}
                      onPointerDown={
                        isActive
                          ? (e) => {
                              if ((e.target as HTMLElement).closest('button')) return;
                              dragStartRef.current = {
                                x: e.clientX,
                                y: e.clientY,
                                pointerId: e.pointerId,
                                moved: false,
                              };
                              e.currentTarget.setPointerCapture(e.pointerId);
                            }
                          : undefined
                      }
                      onPointerMove={
                        isActive
                          ? (e) => {
                              const start = dragStartRef.current;
                              if (!start || start.pointerId !== e.pointerId) return;
                              const dx = e.clientX - start.x;
                              const dy = e.clientY - start.y;
                              if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
                                start.moved = true;
                                setIsDraggingCard(true);
                              }
                              if (start.moved) {
                                setDragOffset({ dx, dy });
                              }
                            }
                          : undefined
                      }
                      onPointerUp={
                        isActive
                          ? (e) => {
                              const start = dragStartRef.current;
                              if (!start || start.pointerId !== e.pointerId) return;
                              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                e.currentTarget.releasePointerCapture(e.pointerId);
                              }
                              const dx = e.clientX - start.x;
                              const dy = e.clientY - start.y;
                              const wasMoved = start.moved;
                              dragStartRef.current = null;
                              setIsDraggingCard(false);
                              setDragOffset({ dx: 0, dy: 0 });

                              if (wasMoved) {
                                suppressCardClickRef.current = true;
                                window.setTimeout(() => {
                                  suppressCardClickRef.current = false;
                                }, 80);

                                if (dy > 60 && Math.abs(dy) > Math.abs(dx)) {
                                  setCarouselDocId(null);
                                } else if (dx < -50 && activeQuickIndex < quickAccessCards.length - 1) {
                                  setCarouselDocId(quickAccessCards[activeQuickIndex + 1].id);
                                } else if (dx > 50 && activeQuickIndex > 0) {
                                  setCarouselDocId(quickAccessCards[activeQuickIndex - 1].id);
                                }
                              }
                            }
                          : undefined
                      }
                      onPointerCancel={
                        isActive
                          ? () => {
                              dragStartRef.current = null;
                              setIsDraggingCard(false);
                              setDragOffset({ dx: 0, dy: 0 });
                            }
                          : undefined
                      }
                      style={{
                        transform: cardTransform,
                        opacity: cardOpacity,
                        zIndex: cardZIndex,
                        willChange: 'transform',
                        transition: cardTransition,
                        touchAction: isActive ? 'none' : 'auto',
                        boxShadow: '0 -6px 18px rgba(0, 0, 0, 0.18)',
                      }}
                      className={`absolute inset-x-0 top-0 rounded-[20px] ${
                        isSingleCard && !isFocusedState ? 'active:scale-[0.985]' : ''
                      }`}
                    >
                      <WalletCardFace
                        record={doc}
                        revealed={revealed}
                        copied={copiedKey === doc.id}
                        onToggleReveal={() => toggleRevealId(doc.id)}
                        onCopy={
                          doc.numberValue
                            ? () => void handleCopy(doc.numberValue!, doc.id)
                            : undefined
                        }
                        onClick={() => {
                          if (suppressCardClickRef.current) return;
                          if (isActive) {
                            setSelectedDoc(doc);
                          } else {
                            setCarouselDocId(doc.id);
                          }
                        }}
                      />
                    </div>
                  );
                })}

                {/* Floating Action Bar under the Lifted Card (fades in 120ms after card lands) */}
                {activeQuickIndex >= 0 && quickAccessCards[activeQuickIndex] && (
                  <div
                    style={{
                      top: '226px',
                      zIndex: quickAccessCards.length + 25,
                      transition:
                        'opacity 260ms ease 120ms, transform 320ms cubic-bezier(0.22, 1, 0.36, 1) 120ms',
                    }}
                    className="absolute inset-x-0 flex items-center justify-center gap-2 px-1"
                  >
                    {(() => {
                      const activeDoc = quickAccessCards[activeQuickIndex];
                      const activeRevealed = Boolean(revealedIds[activeDoc.id]);
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() => toggleRevealId(activeDoc.id)}
                            className="wb-card-sm wb-press flex h-10 flex-1 items-center justify-center gap-1 rounded-full text-[11px] font-extrabold wb-ink"
                          >
                            {activeRevealed ? (
                              <EyeOff className="h-3.5 w-3.5 text-orange-500" />
                            ) : (
                              <Eye className="h-3.5 w-3.5 text-orange-500" />
                            )}
                            <span>{activeRevealed ? 'Hide' : 'Reveal'}</span>
                          </button>
                          {activeDoc.numberValue && (
                            <button
                              type="button"
                              onClick={() => void handleCopy(activeDoc.numberValue!, activeDoc.id)}
                              className="wb-card-sm wb-press flex h-10 flex-1 items-center justify-center gap-1 rounded-full text-[11px] font-extrabold wb-ink"
                            >
                              {copiedKey === activeDoc.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-3.5 w-3.5 text-emerald-500" />
                              )}
                              <span>{copiedKey === activeDoc.id ? 'Copied' : 'Copy'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(activeDoc)}
                            className="wb-card-sm wb-press flex h-10 flex-1 items-center justify-center gap-1 rounded-full text-[11px] font-extrabold wb-ink"
                          >
                            <Pencil className="h-3.5 w-3.5 text-blue-500" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedDoc(activeDoc)}
                            aria-label="Delete card"
                            className="wb-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-[1.5px] border-rose-500 bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>

              {activeQuickIndex >= 0 ? (
                <p className="relative z-30 text-center text-[11px] font-bold text-white/90">
                  Swipe down to drop · Swipe left/right to switch · Tap card for files
                </p>
              ) : (
                <div className="flex items-center justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setShowQuickEditModal(true)}
                    className="wb-press inline-flex items-center gap-1 rounded-full border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)] px-4 py-2 text-xs font-extrabold wb-ink"
                  >
                    Edit Quick access
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="wb-card wb-stripes rounded-3xl p-6 text-center sm:p-8">
              <div className="mx-auto mb-3 flex h-12 w-12 -rotate-3 items-center justify-center rounded-2xl border-[1.5px] border-[var(--wb-border)] bg-orange-400 text-zinc-950 shadow-[3px_3px_0px_var(--wb-shadow)]">
                <CreditCard className="h-5 w-5" />
              </div>
              <h2 className="text-base font-black wb-ink">Your wallet is empty</h2>
              <p className="mx-auto mt-1 max-w-xs text-xs font-medium wb-muted">
                Add Aadhaar, PAN, Driving License, Credit/Debit cards, UPI IDs, tickets, or notes.
                Everything stays private on this phone.
              </p>
              <button
                type="button"
                onClick={() => openAddModal({ groupId: 'ids' })}
                className="wb-btn-accent wb-press mt-4 inline-flex h-11 items-center gap-1.5 rounded-2xl px-5 text-xs font-black"
              >
                <Plus className="h-4 w-4" strokeWidth={2.6} />
                Add Your First Card
              </button>
            </div>
          )}
        </div>
      ) : (
        /* ================================================================== */
        /* VIEW D: All View (3-Column Category Icon Grid + More to Add)       */
        /* ================================================================== */
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-3">
            {WALLET_GROUPS.map((g) => {
              const Icon = getGroupIcon(g.id);
              const count = groupCounts[g.id];
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveGroup(g.id)}
                  className="wb-card-sm wb-press relative flex flex-col items-center justify-center gap-2 rounded-2xl px-2 py-5 text-center"
                >
                  {count > 0 && (
                    <span className="absolute right-2 top-2 inline-flex min-w-[20px] items-center justify-center rounded-full border border-[var(--wb-border)] bg-orange-500 px-1.5 py-0.5 text-[10px] font-black tabular-nums text-white">
                      {count}
                    </span>
                  )}
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-sm ${g.accentBg}`}
                  >
                    <Icon className="h-5.5 w-5.5" strokeWidth={2.1} />
                  </div>
                  <span className="text-[11px] font-extrabold leading-tight wb-ink">
                    {g.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-3 border-t-2 border-dashed border-[var(--wb-border)]/40 pt-5">
            <h2 className="text-xs font-black uppercase tracking-wider wb-muted">
              More you can add
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {MORE_ADD_PRESETS.map((p) => {
                const Icon = getMorePresetIcon(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      openAddModal({
                        groupId: p.groupId,
                        category: p.category,
                        subType: p.subType,
                      })
                    }
                    className="wb-surface-alt wb-press flex items-center gap-2.5 rounded-2xl border-[1.5px] border-[var(--wb-border)] px-3 py-3 text-left"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--wb-surface)] wb-ink">
                      <Icon className="h-4 w-4 text-orange-500" />
                    </div>
                    <span className="text-xs font-extrabold wb-ink">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Close transformed scroll container BEFORE modals so fixed inset-0 covers full viewport */}
      </div>

      {/* Edit Quick Access Modal (Pin/Unpin & Reorder Deck)                  */}
      {/* ================================================================== */}
      {showQuickEditModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center"
        >
          <div className="animate-modal-sheet wb-card flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl">
            <div className="flex shrink-0 items-center justify-between border-b-[1.5px] border-[var(--wb-border)] px-5 py-3.5">
              <h2 className="text-base font-black wb-ink">Edit Quick access</h2>
              <button
                type="button"
                onClick={() => setShowQuickEditModal(false)}
                className="wb-card-sm flex h-9 w-9 items-center justify-center rounded-xl wb-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div
              className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-5"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              <p className="text-[11.5px] font-medium wb-muted">
                Choose which cards appear in your stacked deck and adjust their order.
              </p>
              <div className="space-y-2">
              {records.map((doc) => {
                const pinned = doc.pinnedQuickAccess !== false;
                return (
                  <div
                    key={doc.id}
                    className="wb-surface-alt flex items-center gap-2.5 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-2.5"
                  >
                    <WalletCardMini record={doc} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-extrabold wb-ink">{doc.title}</div>
                      <div className="truncate text-[10.5px] wb-muted">{doc.subType}</div>
                    </div>
                    {pinned && (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => void handleMoveQuickCard(doc.id, -1)}
                          aria-label="Move up"
                          className="wb-card-sm flex h-8 w-8 items-center justify-center rounded-lg wb-ink"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleMoveQuickCard(doc.id, 1)}
                          aria-label="Move down"
                          className="wb-card-sm flex h-8 w-8 items-center justify-center rounded-lg wb-ink"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleQuickPin(doc.id)}
                      className={`rounded-xl border-[1.5px] border-[var(--wb-border)] px-2.5 py-1.5 text-[10.5px] font-black ${
                        pinned ? 'bg-orange-500 text-white' : 'wb-surface wb-muted'
                      }`}
                    >
                      {pinned ? 'Pinned' : 'Pin'}
                    </button>
                  </div>
                );
              })}
            </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* Document Detail Modal (Full Card + Attachments + Edit + Delete)     */}
      {/* ================================================================== */}
      {selectedDoc && (
        <div
          role="dialog"
          aria-modal="true"
          className="animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center"
        >
          <div className="animate-modal-sheet wb-card flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl">
            <div className="flex shrink-0 items-start justify-between gap-2 border-b-[1.5px] border-[var(--wb-border)] px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-black wb-ink">{selectedDoc.title}</h2>
                <p className="text-xs font-bold wb-muted">
                  {selectedDoc.subType}
                  {selectedDoc.expiryDate ? ` · Expires ${selectedDoc.expiryDate}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDoc(null)}
                className="wb-card-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-xl wb-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div
              className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >

            <WalletCardFace
              record={selectedDoc}
              revealed={Boolean(revealedIds[selectedDoc.id])}
              copied={copiedKey === `${selectedDoc.id}-card`}
              onToggleReveal={() => toggleRevealId(selectedDoc.id)}
              onCopy={
                selectedDoc.numberValue
                  ? () => void handleCopy(selectedDoc.numberValue!, `${selectedDoc.id}-card`)
                  : undefined
              }
            />

            {selectedDoc.numberValue && (
              <div className="wb-surface-alt flex items-center justify-between gap-2 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3">
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase wb-muted">
                    Identifier / Number
                  </span>
                  <span className="break-all font-mono text-sm font-bold wb-ink">
                    {revealedIds[selectedDoc.id]
                      ? selectedDoc.numberValue
                      : maskSecretValue(selectedDoc.numberValue)}
                  </span>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleRevealId(selectedDoc.id)}
                    className="wb-card-sm flex h-9 w-9 items-center justify-center rounded-lg wb-ink"
                  >
                    {revealedIds[selectedDoc.id] ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(selectedDoc.numberValue!, `${selectedDoc.id}-num`)
                    }
                    className="wb-card-sm flex h-9 w-9 items-center justify-center rounded-lg wb-ink"
                  >
                    {copiedKey === `${selectedDoc.id}-num` ? (
                      <Check className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {selectedDoc.pinOrCode && (
              <div className="wb-surface-alt flex items-center justify-between gap-2 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3">
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase wb-muted">
                    CVV / PIN / Password
                  </span>
                  <span className="break-all font-mono text-sm font-bold wb-ink">
                    {revealedPin
                      ? selectedDoc.pinOrCode
                      : '•'.repeat(Math.min(12, selectedDoc.pinOrCode.length))}
                  </span>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRevealedPin((r) => !r)}
                    className="wb-card-sm flex h-9 w-9 items-center justify-center rounded-lg wb-ink"
                  >
                    {revealedPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(selectedDoc.pinOrCode!, `${selectedDoc.id}-pin`)
                    }
                    className="wb-card-sm flex h-9 w-9 items-center justify-center rounded-lg wb-ink"
                  >
                    {copiedKey === `${selectedDoc.id}-pin` ? (
                      <Check className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {selectedDoc.notes && (
              <div className="wb-surface-alt whitespace-pre-wrap rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3 text-xs font-medium wb-ink">
                {selectedDoc.notes}
              </div>
            )}

            {/* Decrypted Attachments */}
            {selectedDoc.attachments.map((att) => {
              const decrypted = previewMap[att.id];
              return (
                <div
                  key={att.id}
                  className="wb-surface-alt space-y-2 rounded-2xl border-[1.5px] border-[var(--wb-border)] p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold wb-ink">
                    <span className="flex items-center gap-1.5 truncate">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-orange-500" />
                      {att.label}: {att.name}
                    </span>
                    <span className="shrink-0 tabular-nums wb-muted">{formatBytes(att.size)}</span>
                  </div>
                  {decrypted && att.mimeType.startsWith('image/') && (
                    <img
                      src={decrypted.url}
                      alt={att.name}
                      onClick={() =>
                        setPreviewResult({
                          title: att.name,
                          result: {
                            type: 'preview',
                            file: {
                              name: att.name,
                              mimeType: att.mimeType,
                              data: decrypted.file,
                              previewUrl: decrypted.url,
                            },
                          },
                        })
                      }
                      className="max-h-52 w-full cursor-pointer rounded-xl border border-[var(--wb-border)] object-contain bg-white"
                    />
                  )}
                  {decrypted && (
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewResult({
                            title: att.name,
                            result: {
                              type: 'preview',
                              file: {
                                name: att.name,
                                mimeType: att.mimeType,
                                data: decrypted.file,
                                previewUrl: decrypted.url,
                              },
                            },
                          })
                        }
                        className="wb-btn-dark wb-press flex h-9 items-center justify-center gap-1 rounded-xl text-[11px] font-bold"
                      >
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveAttachment(att.name, att.mimeType, decrypted.file)}
                        className="wb-btn-accent wb-press flex h-9 items-center justify-center gap-1 rounded-xl text-[11px] font-bold"
                      >
                        <Download className="h-3.5 w-3.5" /> Save
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleShareAttachment(selectedDoc.title, att.name, att.mimeType, decrypted.file)
                        }
                        className="wb-card-sm wb-press flex h-9 items-center justify-center gap-1 rounded-xl text-[11px] font-bold wb-ink"
                      >
                        <Share2 className="h-3.5 w-3.5" /> Share
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendFileToTools(decrypted.file)}
                        className="wb-card-sm wb-press flex h-9 items-center justify-center gap-1 rounded-xl text-[11px] font-bold wb-ink"
                      >
                        <Wrench className="h-3.5 w-3.5" /> Tool
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {addModalError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-900 dark:bg-rose-500/20 dark:text-rose-200"
              >
                <span className="min-w-0 flex-1">{addModalError}</span>
                {nfcShowSettingsBtn && (
                  <button
                    type="button"
                    onClick={() => void CapacitorNfc.showSettings()}
                    className="wb-btn-accent shrink-0 rounded-full px-3 py-1 text-[10.5px] font-black"
                  >
                    Open NFC Settings
                  </button>
                )}
              </div>
            )}

            {/* Edit / Write NFC / Delete Actions */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => openEditModal(selectedDoc)}
                className="wb-card-sm wb-press flex h-11 min-w-[100px] flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink"
              >
                <Pencil className="h-4 w-4 text-blue-600" /> Edit Card
              </button>
              {selectedDoc.category !== 'cards' && (selectedDoc.numberValue || selectedDoc.notes) && (
                <button
                  type="button"
                  onClick={() => void handleStartNfcWrite(selectedDoc)}
                  className="wb-card-sm wb-press flex h-11 min-w-[120px] flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink"
                >
                  <Nfc className="h-4 w-4 text-orange-500" /> Write NFC
                </button>
              )}
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="wb-press flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-rose-500 bg-rose-100 text-xs font-extrabold text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleDeleteDocument(selectedDoc)}
                  className="wb-press flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-rose-700 bg-rose-600 text-xs font-black text-white"
                >
                  Confirm Delete
                </button>
              )}
            </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* Add / Edit Document Modal                                           */}
      {/* ================================================================== */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center"
        >
          <div className="animate-modal-sheet wb-card flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl">
            <div className="flex shrink-0 items-center justify-between border-b-[1.5px] border-[var(--wb-border)] px-5 py-3.5">
              <h2 className="text-base font-black wb-ink">
                {editingDocId ? 'Edit Saved Card' : 'Add to Wallet Vault'}
              </h2>
              <button
                type="button"
                disabled={savingDoc}
                onClick={() => setShowAddModal(false)}
                className="wb-card-sm flex h-9 w-9 items-center justify-center rounded-xl wb-ink disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-5"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px] font-bold wb-ink">
                  <span>Section</span>
                  <select
                    value={formGroup}
                    onChange={(e) => {
                      const nextGrp = e.target.value as WalletGroupId;
                      const meta = WALLET_GROUPS.find((g) => g.id === nextGrp) ?? WALLET_GROUPS[2];
                      setFormGroup(nextGrp);
                      setFormCategory(meta.defaultCategory);
                      setFormSubType(meta.defaultSubType);
                    }}
                    className="wb-surface-alt h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
                  >
                    {WALLET_GROUPS.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-[11px] font-bold wb-ink">
                  <span>Type</span>
                  <select
                    value={formSubType}
                    onChange={(e) => setFormSubType(e.target.value)}
                    className="wb-surface-alt h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-2 text-xs font-bold wb-ink"
                  >
                    {activeGroupMeta.subTypeOptions.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                    {!activeGroupMeta.subTypeOptions.includes(formSubType) && (
                      <option value={formSubType}>{formSubType}</option>
                    )}
                  </select>
                </label>
              </div>

              <label className="block space-y-1 text-[11px] font-bold wb-ink">
                <span>Title *</span>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. HDFC Visa, Aadhaar, Google Login"
                  className="wb-surface-alt h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px] font-bold wb-ink">
                  <span>Number / ID / UPI</span>
                  <input
                    type="text"
                    value={formNumber}
                    onChange={(e) => setFormNumber(e.target.value)}
                    placeholder="Stored privately"
                    className="wb-surface-alt h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink"
                  />
                </label>
                <label className="space-y-1 text-[11px] font-bold wb-ink">
                  <span>CVV / PIN / Password</span>
                  <input
                    type="password"
                    value={formPinOrCode}
                    onChange={(e) => setFormPinOrCode(e.target.value)}
                    placeholder="Optional"
                    className="wb-surface-alt h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 font-mono text-xs font-bold wb-ink"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-[11px] font-bold wb-ink">
                <span>Expiry Date (optional)</span>
                <input
                  type="date"
                  value={formExpiry}
                  onChange={(e) => setFormExpiry(e.target.value)}
                  className="wb-surface-alt h-10 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-xs font-bold wb-ink"
                />
              </label>

              <label className="block space-y-1 text-[11px] font-bold wb-ink">
                <span>Notes (optional)</span>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Extra details, IFSC, recovery info..."
                  className="wb-surface-alt w-full rounded-xl border-[1.5px] border-[var(--wb-border)] p-2.5 text-xs font-medium wb-ink"
                />
              </label>

              <label className="wb-surface-alt flex cursor-pointer items-center justify-between rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 py-2.5 text-xs font-bold wb-ink">
                <span>Pin to Quick access deck</span>
                <input
                  type="checkbox"
                  checked={formPinned}
                  onChange={(e) => setFormPinned(e.target.checked)}
                  className="h-4 w-4 accent-orange-500"
                />
              </label>

              {/* Attachments */}
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      pendingAttachLabelRef.current = 'Front';
                      cameraRef.current?.click();
                    }}
                    className="wb-card-sm wb-press flex h-10 items-center justify-center gap-1.5 rounded-xl bg-amber-100 text-xs font-bold text-zinc-950"
                  >
                    <Camera className="h-3.5 w-3.5" /> Scan Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      pendingAttachLabelRef.current = 'Document';
                      filePickRef.current?.click();
                    }}
                    className="wb-card-sm wb-press flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold wb-ink"
                  >
                    <Upload className="h-3.5 w-3.5 text-orange-500" /> Attach PDF / Img
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleStartNfcScanToAdd()}
                  className="wb-card-sm wb-press flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink"
                >
                  <Nfc className="h-4 w-4 text-orange-500" /> Scan NFC Card / Tag
                </button>

                {formExistingAttachments.map((att) => (
                  <div
                    key={att.id}
                    className="wb-surface-alt flex items-center justify-between gap-2 rounded-xl border border-[var(--wb-border)] px-3 py-1.5 text-[11px] font-bold wb-ink"
                  >
                    <span className="truncate">{att.label}: {att.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFormExistingAttachments((prev) => prev.filter((x) => x.id !== att.id))
                      }
                      className="text-rose-500"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}

                {formFiles.map((entry, idx) => (
                  <div
                    key={`${entry.file.name}-${idx}`}
                    className="wb-surface-alt flex items-center justify-between gap-2 rounded-xl border border-[var(--wb-border)] px-3 py-1.5 text-[11px] font-bold wb-ink"
                  >
                    <span className="truncate">New {entry.label}: {entry.file.name}</span>
                    <button
                      type="button"
                      onClick={() => setFormFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-500"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {addModalError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-900 dark:bg-rose-500/20 dark:text-rose-200"
                >
                  <span className="min-w-0 flex-1">{addModalError}</span>
                  {nfcShowSettingsBtn && (
                    <button
                      type="button"
                      onClick={() => void CapacitorNfc.showSettings()}
                      className="wb-btn-accent shrink-0 rounded-full px-3 py-1 text-[10.5px] font-black"
                    >
                      Open NFC Settings
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={!formTitle.trim() || savingDoc}
                onClick={() => void handleSaveDocument()}
                className="wb-btn-accent wb-press flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-black disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                {savingDoc
                  ? 'Saving...'
                  : editingDocId
                    ? 'Save Changes'
                    : 'Save Locally'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* NFC Tap-to-Add / Write Prompt Modal                                */}
      {/* ================================================================== */}
      {nfcModalMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="NFC Scanner"
          className="animate-modal-fade fixed inset-0 z-[60] flex items-end justify-center bg-black/65 p-4 backdrop-blur-sm sm:items-center"
        >
          <div className="animate-modal-sheet wb-card w-full max-w-xs space-y-4 rounded-3xl p-6 text-center">
            <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border-[2px] border-[var(--wb-border)] bg-amber-300 text-zinc-950 shadow-[3px_3px_0px_var(--wb-shadow)]">
              <span className="absolute inset-0 animate-ping rounded-2xl bg-orange-400/35" />
              <Nfc className="relative h-7 w-7" strokeWidth={2.3} />
            </div>
            <div>
              <h3 className="text-base font-black wb-ink">
                {nfcModalMode === 'write' ? 'Ready to Write NFC Tag' : 'Ready to Scan NFC'}
              </h3>
              <p className="mt-1 text-xs font-medium leading-relaxed wb-muted">
                {nfcModalMode === 'write'
                  ? 'Hold a blank NFC sticker or card against the back of your phone…'
                  : 'Hold your card, tag, or keychain against the back of your phone…'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void stopVaultNfc()}
              className="wb-card-sm wb-press h-11 w-full rounded-xl text-xs font-extrabold wb-ink"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* Change PIN Modal (with Confirm + Eye Toggle + Atomic Verification)  */}
      {/* ================================================================== */}
      {showPinModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
        >
          <div className="animate-modal-sheet wb-card flex max-h-[85dvh] w-full max-w-xs flex-col overflow-hidden rounded-3xl">
            <div className="flex shrink-0 items-center justify-between border-b-[1.5px] border-[var(--wb-border)] px-5 py-3.5">
              <h2 className="text-base font-black wb-ink">Change Vault PIN</h2>
              <button
                type="button"
                disabled={changePinBusy}
                onClick={() => setShowPinModal(false)}
                className="wb-card-sm flex h-8 w-8 items-center justify-center rounded-xl wb-ink disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div
              className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain p-5"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >

            <div className="inline-flex w-full rounded-full border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)] p-1">
              <button
                type="button"
                disabled={changePinBusy}
                onClick={() => {
                  setNewPinLength(4);
                  setNewPinValue('');
                  setConfirmNewPinValue('');
                  setPinModalError(null);
                }}
                className={`flex-1 rounded-full py-1.5 text-xs font-bold ${
                  newPinLength === 4 ? 'bg-orange-500 text-white' : 'wb-muted'
                }`}
              >
                4-digit
              </button>
              <button
                type="button"
                disabled={changePinBusy}
                onClick={() => {
                  setNewPinLength(6);
                  setNewPinValue('');
                  setConfirmNewPinValue('');
                  setPinModalError(null);
                }}
                className={`flex-1 rounded-full py-1.5 text-xs font-bold ${
                  newPinLength === 6 ? 'bg-orange-500 text-white' : 'wb-muted'
                }`}
              >
                6-digit
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="relative">
                <input
                  type={showNewPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={newPinLength}
                  value={newPinValue}
                  onChange={(e) => {
                    setNewPinValue(e.target.value.replace(/\D/g, '').slice(0, newPinLength));
                    setPinModalError(null);
                  }}
                  placeholder={`New ${newPinLength}-digit PIN`}
                  className="wb-surface-alt h-12 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] pl-3 pr-10 text-center font-mono text-lg tracking-widest wb-ink"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPin((v) => !v)}
                  aria-label={showNewPin ? 'Hide PIN' : 'Show PIN'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 wb-muted hover:wb-ink"
                >
                  {showNewPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              <input
                type={showNewPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={newPinLength}
                value={confirmNewPinValue}
                onChange={(e) => {
                  setConfirmNewPinValue(e.target.value.replace(/\D/g, '').slice(0, newPinLength));
                  setPinModalError(null);
                }}
                placeholder={`Confirm ${newPinLength}-digit PIN`}
                className="wb-surface-alt h-12 w-full rounded-xl border-[1.5px] border-[var(--wb-border)] px-3 text-center font-mono text-lg tracking-widest wb-ink"
              />
            </div>

            {pinModalError && (
              <div
                role="alert"
                className="rounded-xl border-[1.5px] border-rose-500 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-900 dark:bg-rose-500/20 dark:text-rose-200"
              >
                {pinModalError}
              </div>
            )}

            <button
              type="button"
              disabled={
                newPinValue.length !== newPinLength ||
                confirmNewPinValue.length !== newPinLength ||
                changePinBusy
              }
              onClick={() => void handleChangePin()}
              className="wb-btn-accent wb-press flex h-11 w-full items-center justify-center rounded-xl text-xs font-black disabled:opacity-50"
            >
              {changePinBusy ? 'Updating PIN...' : 'Update PIN'}
            </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-screen Attachment Preview Modal */}
      <OutputPreviewModal
        open={Boolean(previewResult)}
        title={previewResult?.title ?? 'Attachment'}
        result={previewResult?.result ?? null}
        onClose={() => setPreviewResult(null)}
        onSave={
          previewResult?.result.file
            ? () => {
                const f = previewResult.result.file!;
                const asFile = new File([f.data], f.name, { type: f.mimeType });
                void handleSaveAttachment(f.name, f.mimeType, asFile);
              }
            : undefined
        }
        onShare={
          previewResult?.result.file
            ? () => {
                const f = previewResult.result.file!;
                const asFile = new File([f.data], f.name, { type: f.mimeType });
                void handleShareAttachment(previewResult.title, f.name, f.mimeType, asFile);
              }
            : undefined
        }
      />

    {/* Bottom Floating Pill Switcher (Quick Access <-> All) + Floating + anchored to viewport */}
    {!carouselDocId && !activeGroup && (
      <div
        style={{
          bottom: 'calc(var(--bottom-nav-height, 68px) + env(safe-area-inset-bottom, 0px) + 16px)',
        }}
        className="pointer-events-none fixed inset-x-0 z-30 px-4"
      >
        <div className="mx-auto flex max-w-3xl items-center justify-center gap-3">
          <div className="pointer-events-auto inline-flex items-center rounded-full border-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)]/95 p-1 shadow-[3px_3px_0px_var(--wb-shadow)] backdrop-blur-md">
            <button
              type="button"
              onClick={() => setWalletTab('quick')}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-4 text-xs font-extrabold transition ${
                walletTab === 'quick'
                  ? 'bg-zinc-900 text-white dark:bg-orange-500 dark:text-white'
                  : 'wb-muted'
              }`}
            >
              <CreditCard className="h-4 w-4" />
              Quick access
            </button>
            <button
              type="button"
              onClick={() => setWalletTab('all')}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-4 text-xs font-extrabold transition ${
                walletTab === 'all'
                  ? 'bg-zinc-900 text-white dark:bg-orange-500 dark:text-white'
                  : 'wb-muted'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
              All
            </button>
          </div>

          <button
            type="button"
            onClick={() => openAddModal()}
            aria-label="Add card or document"
            className="pointer-events-auto wb-btn-accent wb-press flex h-12 w-12 shrink-0 items-center justify-center rounded-full shadow-[3px_3px_0px_var(--wb-shadow)]"
          >
            <Plus className="h-5 w-5" strokeWidth={2.7} />
          </button>
        </div>
      </div>
    )}
    </>
  );
}
