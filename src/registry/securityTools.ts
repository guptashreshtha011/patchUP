import type { UtilityTool } from '../types/tool';

const loadSecurityEngine = () => import('../engines/securityEngine');

export const securityTools: UtilityTool[] = [
  {
    id: 'password-generator',
    title: 'Strong Password Generator',
    description: 'Create strong, random passwords right on your phone.',
    category: 'security',
    icon: 'KeyRound',
    acceptedMimeTypes: [],
    keywords: ['password', 'random', 'crypto', 'strong', 'secret'],
    popular: true,
    outputType: 'text',
    actionLabel: 'Generate Password',
    inputs: [
      { id: 'length', type: 'slider', label: 'Length', min: 8, max: 64, defaultValue: 20, unit: ' ch' },
      { id: 'uppercase', type: 'toggle', label: 'Include uppercase', defaultValue: true },
      { id: 'numbers', type: 'toggle', label: 'Include numbers', defaultValue: true },
      { id: 'symbols', type: 'toggle', label: 'Include symbols', defaultValue: true },
    ],
    loadProcessor: () =>
      loadSecurityEngine().then((m) => async (ctx) =>
        m.generatePassword({
          length: ctx.getNumber('length', 20),
          uppercase: ctx.getBoolean('uppercase', true),
          numbers: ctx.getBoolean('numbers', true),
          symbols: ctx.getBoolean('symbols', true),
        })
      ),
  },
  {
    id: 'passphrase-generator',
    title: 'Memorable Passphrase Generator',
    description: 'Create easy-to-remember Diceware-style word passphrases offline.',
    category: 'security',
    icon: 'ShieldCheck',
    acceptedMimeTypes: [],
    keywords: ['passphrase', 'words', 'diceware', 'memorable'],
    outputType: 'text',
    actionLabel: 'Generate Passphrase',
    inputs: [
      { id: 'words', type: 'slider', label: 'Word count', min: 3, max: 10, defaultValue: 5 },
      { id: 'separator', type: 'select', label: 'Separator', defaultValue: '-', options: [{ label: 'Hyphen (-)', value: '-' }, { label: 'Dot (.)', value: '.' }, { label: 'Space ( )', value: ' ' }] },
      { id: 'addNumber', type: 'toggle', label: 'Append random number', defaultValue: true },
    ],
    loadProcessor: () =>
      loadSecurityEngine().then((m) => async (ctx) =>
        m.generatePassphrase(ctx.getNumber('words', 5), ctx.getString('separator', '-'), ctx.getBoolean('addNumber', true))
      ),
  },
  {
    id: 'pin-generator',
    title: 'Secure PIN Generator',
    description: 'Generate random numeric PIN codes for locks, vaults, or testing.',
    category: 'security',
    icon: 'Lock',
    acceptedMimeTypes: [],
    keywords: ['pin', 'code', 'digits', 'numeric'],
    outputType: 'text',
    actionLabel: 'Generate PINs',
    inputs: [
      { id: 'digits', type: 'slider', label: 'Digits', min: 4, max: 12, defaultValue: 6 },
      { id: 'count', type: 'slider', label: 'How many', min: 1, max: 10, defaultValue: 3 },
    ],
    loadProcessor: () =>
      loadSecurityEngine().then((m) => async (ctx) =>
        m.generatePin(ctx.getNumber('digits', 6), ctx.getNumber('count', 3))
      ),
  },
  {
    id: 'password-strength',
    title: 'Password Strength Analyzer',
    description: 'Estimate entropy bits and get offline strength tips without uploading.',
    category: 'security',
    icon: 'ShieldAlert',
    acceptedMimeTypes: [],
    keywords: ['strength', 'entropy', 'check', 'audit', 'password'],
    outputType: 'text',
    actionLabel: 'Analyze Strength',
    inputs: [{ id: 'password', type: 'text', label: 'Password to check', required: true }],
    loadProcessor: () =>
      loadSecurityEngine().then((m) => async (ctx) => m.analyzePasswordStrength(ctx.getString('password'))),
  },
  {
    id: 'aes-encrypt',
    title: 'Lock Text with Password',
    description: 'Scramble private notes with a password so only you can read them.',
    category: 'security',
    icon: 'Lock',
    acceptedMimeTypes: ['text/plain'],
    keywords: ['aes', 'encrypt', 'cipher', 'secret', 'privacy'],
    outputType: 'text',
    actionLabel: 'Encrypt Text',
    inputs: [
      { id: 'plaintext', type: 'textarea', label: 'Secret text', rows: 5, required: true },
      { id: 'key', type: 'text', label: 'Encryption passphrase', required: true },
    ],
    loadProcessor: () =>
      loadSecurityEngine().then((m) => async (ctx) =>
        m.encryptAes256(ctx.getString('plaintext'), ctx.getString('key'))
      ),
  },
  {
    id: 'aes-decrypt',
    title: 'Unlock Text with Password',
    description: 'Unlock a scrambled note using your password.',
    category: 'security',
    icon: 'Unlock',
    acceptedMimeTypes: ['text/plain'],
    keywords: ['aes', 'decrypt', 'unlock', 'cipher'],
    outputType: 'text',
    actionLabel: 'Decrypt Text',
    inputs: [
      { id: 'ciphertext', type: 'textarea', label: 'Encrypted text', monospace: true, rows: 5, required: true },
      { id: 'key', type: 'text', label: 'Decryption passphrase', required: true },
    ],
    loadProcessor: () =>
      loadSecurityEngine().then((m) => async (ctx) =>
        m.decryptAes256(ctx.getString('ciphertext'), ctx.getString('key'))
      ),
  },
];
