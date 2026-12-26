import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

export type VaultCategoryId =
  | 'identity'
  | 'academic'
  | 'work'
  | 'cards'
  | 'gift'
  | 'other';

export interface VaultCategoryPreset {
  id: VaultCategoryId;
  label: string;
  subTypes: string[];
  badgeClass: string;
  numberLabel: string;
  pinLabel?: string;
}

export const VAULT_CATEGORIES: VaultCategoryPreset[] = [
  {
    id: 'identity',
    label: 'IDs',
    subTypes: ['Passport', 'Voter ID', 'Driving License', 'National ID / Aadhaar', 'PAN Card'],
    badgeClass: 'bg-rose-100 text-rose-800 border-[#1E1E24] dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-400/40',
    numberLabel: 'ID / Document Number',
  },
  {
    id: 'academic',
    label: 'Academic',
    subTypes: ['Marksheet', 'Degree Certificate', 'Transcript', 'School ID'],
    badgeClass: 'bg-amber-100 text-amber-900 border-[#1E1E24] dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-400/40',
    numberLabel: 'Roll / Certificate No.',
  },
  {
    id: 'work',
    label: 'Work',
    subTypes: ['Employee ID', 'Offer Letter', 'Access Badge', 'Payslip'],
    badgeClass: 'bg-sky-100 text-sky-800 border-[#1E1E24] dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-400/40',
    numberLabel: 'Employee / Ref ID',
  },
  {
    id: 'cards',
    label: 'Cards',
    subTypes: ['Credit Card', 'Debit Card', 'Transit Card', 'Membership Card'],
    badgeClass: 'bg-emerald-100 text-emerald-800 border-[#1E1E24] dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-400/40',
    numberLabel: 'Card Number',
    pinLabel: 'CVV / PIN (optional)',
  },
  {
    id: 'gift',
    label: 'Gift Cards',
    subTypes: ['Store Gift Card', 'E-Voucher', 'Loyalty Points', 'Coupon Code'],
    badgeClass: 'bg-violet-100 text-violet-800 border-[#1E1E24] dark:bg-violet-500/20 dark:text-violet-200 dark:border-violet-400/40',
    numberLabel: 'Gift Card Code',
    pinLabel: 'Card PIN (optional)',
  },
  {
    id: 'other',
    label: 'Other',
    subTypes: ['Insurance', 'Receipt', 'Warranty', 'Vehicle RC', 'Custom Document'],
    badgeClass: 'bg-stone-200 text-stone-800 border-[#1E1E24] dark:bg-stone-500/25 dark:text-stone-200 dark:border-stone-400/40',
    numberLabel: 'Policy / Ref Number',
  },
];

export interface VaultAttachmentMeta {
  id: string;
  label: 'Front' | 'Back' | 'Document';
  name: string;
  mimeType: string;
  size: number;
}

export interface VaultDocumentRecord {
  id: string;
  title: string;
  category: VaultCategoryId;
  subType: string;
  numberValue?: string;
  pinOrCode?: string;
  expiryDate?: string; // YYYY-MM-DD
  notes?: string;
  /** Optional Samsung Wallet UI flag: pin/unpin card in Quick Access deck */
  pinnedQuickAccess?: boolean;
  /** Optional explicit order in Quick Access deck (lower appears first) */
  quickAccessOrder?: number;
  /** True when card metadata was scanned via NFC */
  fromNfc?: boolean;
  attachments: VaultAttachmentMeta[];
  createdAt: number;
  updatedAt: number;
}

interface VaultManifest {
  version: 1;
  pinLength: 4 | 6;
  saltB64: string;
  checkIvB64: string;
  checkCipherB64: string;
}

export interface VaultSession {
  key: CryptoKey;
  pinLength: 4 | 6;
  manifest: VaultManifest;
}

const VAULT_DIR = 'patchup-vault';
const MANIFEST_FILE = `${VAULT_DIR}/vault-meta.json`;
const INDEX_FILE = `${VAULT_DIR}/vault-index.enc`;
const VERIFY_TOKEN = 'PATCHUP_VAULT_OK_V1';
const PBKDF2_ITERATIONS = 150_000;

const IDB_NAME = 'patchup-vault-db';
const IDB_STORE = 'files';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

// ---------------------------------------------------------------------------
// Storage adapter: Capacitor Filesystem Directory.Data on Android, IndexedDB on Web
// ---------------------------------------------------------------------------

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Unable to open local vault database.'));
  });
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openVaultDb();
  try {
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error ?? new Error('Vault read failed.'));
    });
  } finally {
    db.close();
  }
}

async function idbSet(key: string, value: string): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Vault write failed.'));
    });
  } finally {
    db.close();
  }
}

async function idbDelete(key: string): Promise<void> {
  const db = await openVaultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Vault delete failed.'));
    });
  } finally {
    db.close();
  }
}

async function writeRawText(path: string, data: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Filesystem.writeFile({
      path,
      data,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    return;
  }
  await idbSet(path, data);
}

async function readRawText(path: string): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await Filesystem.readFile({
        path,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
      });
      return typeof res.data === 'string' ? res.data : null;
    } catch {
      return null;
    }
  }
  return idbGet(path);
}

async function deleteRawFile(path: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Filesystem.deleteFile({ path, directory: Directory.Data });
    } catch {
      // File may already be absent
    }
    return;
  }
  await idbDelete(path);
}

function blobPath(attachmentId: string): string {
  return `${VAULT_DIR}/vault-blob-${attachmentId}.enc`;
}

// ---------------------------------------------------------------------------
// Web Crypto API: PBKDF2 -> AES-256-GCM (zero plain-text persistence)
// ---------------------------------------------------------------------------

async function deriveVaultKey(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  if (!crypto?.subtle) {
    throw new Error('Secure Web Crypto API is unavailable in this environment.');
  }
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptBytes(
  key: CryptoKey,
  plaintext: Uint8Array
): Promise<{ ivB64: string; cipherB64: string }> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    toArrayBuffer(plaintext)
  );
  return {
    ivB64: bytesToBase64(iv),
    cipherB64: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

async function decryptBytes(
  key: CryptoKey,
  ivB64: string,
  cipherB64: string
): Promise<Uint8Array<ArrayBuffer>> {
  const iv = base64ToBytes(ivB64);
  const cipher = base64ToBytes(cipherB64);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    toArrayBuffer(cipher)
  );
  return new Uint8Array(plainBuffer);
}

// ---------------------------------------------------------------------------
// Public Vault API
// ---------------------------------------------------------------------------

export async function getVaultStatus(): Promise<{ initialized: boolean; pinLength: 4 | 6 }> {
  const raw = await readRawText(MANIFEST_FILE);
  if (!raw) return { initialized: false, pinLength: 4 };
  try {
    const manifest = JSON.parse(raw) as VaultManifest;
    return {
      initialized: true,
      pinLength: manifest.pinLength === 6 ? 6 : 4,
    };
  } catch {
    return { initialized: false, pinLength: 4 };
  }
}

export async function createVault(pin: string, pinLength: 4 | 6): Promise<VaultSession> {
  const cleanPin = pin.trim();
  if (cleanPin.length !== pinLength || !/^\d+$/.test(cleanPin)) {
    throw new Error(`PIN must be exactly ${pinLength} digits.`);
  }
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await deriveVaultKey(cleanPin, salt);

  const checkPayload = await encryptBytes(key, new TextEncoder().encode(VERIFY_TOKEN));
  const manifest: VaultManifest = {
    version: 1,
    pinLength,
    saltB64: bytesToBase64(salt),
    checkIvB64: checkPayload.ivB64,
    checkCipherB64: checkPayload.cipherB64,
  };

  const session: VaultSession = { key, pinLength, manifest };
  await saveVaultRecords(session, []);
  await writeRawText(MANIFEST_FILE, JSON.stringify(manifest));

  // Verify persisted manifest reads back cleanly
  const check = await readRawText(MANIFEST_FILE);
  if (!check) {
    throw new Error('Failed to persist vault metadata to device storage.');
  }
  return session;
}

export async function unlockVault(pin: string): Promise<VaultSession> {
  const cleanPin = pin.trim();
  const raw = await readRawText(MANIFEST_FILE);
  if (!raw) {
    throw new Error('Vault has not been set up yet.');
  }
  let manifest: VaultManifest;
  try {
    manifest = JSON.parse(raw) as VaultManifest;
  } catch {
    throw new Error('Stored vault metadata is unreadable.');
  }

  const savedPinLength: 4 | 6 = manifest.pinLength === 6 ? 6 : 4;
  if (cleanPin.length !== savedPinLength || !/^\d+$/.test(cleanPin)) {
    throw new Error(`Enter your ${savedPinLength}-digit PIN.`);
  }

  const salt = base64ToBytes(manifest.saltB64);
  const key = await deriveVaultKey(cleanPin, salt);

  try {
    const plainBytes = await decryptBytes(key, manifest.checkIvB64, manifest.checkCipherB64);
    const decoded = new TextDecoder().decode(plainBytes);
    if (decoded !== VERIFY_TOKEN) {
      throw new Error('Incorrect PIN.');
    }
  } catch {
    throw new Error('Incorrect PIN. Please try again.');
  }

  return {
    key,
    pinLength: savedPinLength,
    manifest,
  };
}

export async function loadVaultRecords(session: VaultSession): Promise<VaultDocumentRecord[]> {
  const raw = await readRawText(INDEX_FILE);
  if (!raw) return [];
  const envelope = JSON.parse(raw) as { ivB64: string; cipherB64: string };
  const plainBytes = await decryptBytes(session.key, envelope.ivB64, envelope.cipherB64);
  const parsed = JSON.parse(new TextDecoder().decode(plainBytes)) as VaultDocumentRecord[];
  return Array.isArray(parsed) ? parsed : [];
}

export async function saveVaultRecords(
  session: VaultSession,
  records: VaultDocumentRecord[]
): Promise<void> {
  const encoded = new TextEncoder().encode(JSON.stringify(records));
  const envelope = await encryptBytes(session.key, encoded);
  await writeRawText(INDEX_FILE, JSON.stringify(envelope));
}

export async function saveEncryptedAttachment(
  session: VaultSession,
  file: File,
  label: 'Front' | 'Back' | 'Document'
): Promise<VaultAttachmentMeta> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const envelope = await encryptBytes(session.key, bytes);
  await writeRawText(blobPath(id), JSON.stringify(envelope));

  return {
    id,
    label,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
  };
}

export async function readDecryptedAttachment(
  session: VaultSession,
  meta: VaultAttachmentMeta
): Promise<File> {
  const raw = await readRawText(blobPath(meta.id));
  if (!raw) {
    throw new Error('Encrypted attachment file is missing.');
  }
  const envelope = JSON.parse(raw) as { ivB64: string; cipherB64: string };
  const plainBytes = await decryptBytes(session.key, envelope.ivB64, envelope.cipherB64);
  return new File([plainBytes], meta.name, { type: meta.mimeType });
}

export async function deleteEncryptedAttachment(attachmentId: string): Promise<void> {
  await deleteRawFile(blobPath(attachmentId));
}

export async function changeVaultPin(
  session: VaultSession,
  newPin: string,
  newPinLength: 4 | 6
): Promise<{ session: VaultSession; records: VaultDocumentRecord[] }> {
  const cleanPin = newPin.trim();
  if (cleanPin.length !== newPinLength || !/^\d+$/.test(cleanPin)) {
    throw new Error(`New PIN must be exactly ${newPinLength} digits.`);
  }

  const records = await loadVaultRecords(session);
  const newSalt = new Uint8Array(16);
  crypto.getRandomValues(newSalt);
  const newKey = await deriveVaultKey(cleanPin, newSalt);

  // Stage all re-encrypted attachment payloads BEFORE mutating any persisted file
  // so a single bad/missing blob or crypto error never leaves the vault half-migrated.
  const stagedBlobs: Array<{ path: string; newData: string; oldData: string }> = [];
  for (const record of records) {
    for (const att of record.attachments) {
      const path = blobPath(att.id);
      const raw = await readRawText(path);
      if (!raw) continue;
      const oldEnv = JSON.parse(raw) as { ivB64: string; cipherB64: string };
      const plainBytes = await decryptBytes(session.key, oldEnv.ivB64, oldEnv.cipherB64);
      const newEnv = await encryptBytes(newKey, plainBytes);
      stagedBlobs.push({ path, newData: JSON.stringify(newEnv), oldData: raw });
    }
  }

  // Backup old manifest & index in memory for rollback if any write fails
  const oldManifestRaw = await readRawText(MANIFEST_FILE);
  const oldIndexRaw = await readRawText(INDEX_FILE);

  const checkPayload = await encryptBytes(newKey, new TextEncoder().encode(VERIFY_TOKEN));
  const newManifest: VaultManifest = {
    version: 1,
    pinLength: newPinLength,
    saltB64: bytesToBase64(newSalt),
    checkIvB64: checkPayload.ivB64,
    checkCipherB64: checkPayload.cipherB64,
  };
  const nextSession: VaultSession = { key: newKey, pinLength: newPinLength, manifest: newManifest };

  const writtenBlobs: Array<{ path: string; oldData: string }> = [];
  try {
    for (const item of stagedBlobs) {
      await writeRawText(item.path, item.newData);
      writtenBlobs.push({ path: item.path, oldData: item.oldData });
    }

    await saveVaultRecords(nextSession, records);
    await writeRawText(MANIFEST_FILE, JSON.stringify(newManifest));

    // Read-back self-verification: guarantee the new PIN unlocks the persisted vault
    const verifiedSession = await unlockVault(cleanPin);
    const verifiedRecords = await loadVaultRecords(verifiedSession);
    return { session: verifiedSession, records: verifiedRecords };
  } catch (err) {
    // Best-effort atomic rollback so the old PIN still opens everything cleanly
    for (const item of writtenBlobs) {
      await writeRawText(item.path, item.oldData).catch(() => {});
    }
    if (oldIndexRaw !== null) {
      await writeRawText(INDEX_FILE, oldIndexRaw).catch(() => {});
    }
    if (oldManifestRaw !== null) {
      await writeRawText(MANIFEST_FILE, oldManifestRaw).catch(() => {});
    }
    throw new Error(
      err instanceof Error ? `Could not update PIN: ${err.message}` : 'Could not update PIN.'
    );
  }
}

export function maskSecretValue(value: string): string {
  const clean = value.trim();
  if (!clean) return '';
  if (clean.length <= 4) return '•'.repeat(clean.length);
  const visible = clean.slice(-4);
  return `${'•'.repeat(Math.min(12, clean.length - 4))} ${visible}`;
}

export function getExpiryStatus(expiryDate?: string): 'expired' | 'soon' | 'ok' | null {
  if (!expiryDate) return null;
  const target = new Date(expiryDate);
  if (Number.isNaN(target.getTime())) return null;
  const diffDays = (target.getTime() - Date.now()) / 86400000;
  if (diffDays < 0) return 'expired';
  if (diffDays <= 60) return 'soon';
  return 'ok';
}
