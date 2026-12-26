import CryptoJS from 'crypto-js';
import type { ToolResult } from '../types/tool';

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{}';
const WORDS = [
  'amber', 'anchor', 'atlas', 'birch', 'breeze', 'canyon', 'cedar', 'cobalt',
  'comet', 'copper', 'coral', 'crisp', 'delta', 'ember', 'falcon', 'flint',
  'forest', 'frost', 'grove', 'harbor', 'horizon', 'ivory', 'jasper', 'lantern',
  'marble', 'meadow', 'mosaic', 'nexus', 'north', 'orbit', 'pebble', 'prism',
  'quartz', 'ridge', 'river', 'saffron', 'shadow', 'signal', 'silver', 'spruce',
  'summit', 'timber', 'topaz', 'valley', 'vector', 'velvet', 'willow', 'zenith',
];

function secureRandomInt(max: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}

export function generatePassword(options: {
  length: number;
  uppercase?: boolean;
  numbers?: boolean;
  symbols?: boolean;
}): ToolResult {
  const length = Math.min(128, Math.max(4, Math.round(options.length)));
  const pool =
    LOWER +
    (options.uppercase !== false ? UPPER : '') +
    (options.numbers !== false ? DIGITS : '') +
    (options.symbols !== false ? SYMBOLS : '');
  const value = Array.from({ length }, () => pool[secureRandomInt(pool.length)]).join('');
  const entropy = Math.round(length * Math.log2(pool.length));
  const rating =
    entropy >= 96 ? 'Very Strong' : entropy >= 64 ? 'Strong' : entropy >= 40 ? 'Moderate' : 'Weak';

  return {
    type: 'text',
    filename: 'password.txt',
    text: value,
    meta: [
      { label: 'Strength', value: rating },
      { label: 'Entropy', value: `${entropy} bits` },
      { label: 'Length', value: String(value.length) },
    ],
  };
}

export function generatePassphrase(wordCount: number, separator = '-', addNumber = true): ToolResult {
  const count = Math.min(12, Math.max(3, Math.round(wordCount)));
  const parts = Array.from({ length: count }, () => WORDS[secureRandomInt(WORDS.length)]);
  if (addNumber) parts.push(String(secureRandomInt(900) + 100));
  const value = parts.join(separator);
  const entropy = Math.round(count * Math.log2(WORDS.length) + (addNumber ? 9.8 : 0));

  return {
    type: 'text',
    filename: 'passphrase.txt',
    text: value,
    meta: [
      { label: 'Words', value: String(count) },
      { label: 'Entropy', value: `${entropy} bits` },
    ],
  };
}

export function generatePin(digits: number, count = 1): ToolResult {
  const len = Math.min(16, Math.max(4, Math.round(digits)));
  const n = Math.min(20, Math.max(1, Math.round(count)));
  const pins = Array.from({ length: n }, () =>
    Array.from({ length: len }, () => String(secureRandomInt(10))).join('')
  );
  return {
    type: 'text',
    filename: 'pins.txt',
    text: pins.join('\n'),
    meta: [
      { label: 'Digits', value: String(len) },
      { label: 'Count', value: String(n) },
    ],
  };
}

export function analyzePasswordStrength(password: string): ToolResult {
  if (!password) {
    throw new Error('Enter a password to analyze.');
  }
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);
  const poolSize =
    (hasLower ? 26 : 0) + (hasUpper ? 26 : 0) + (hasDigit ? 10 : 0) + (hasSymbol ? 32 : 0);
  const entropy = Math.round(password.length * Math.log2(Math.max(1, poolSize)));
  const rating =
    entropy >= 96 ? 'Very Strong' : entropy >= 64 ? 'Strong' : entropy >= 40 ? 'Moderate' : 'Weak';

  const tips: string[] = [];
  if (password.length < 12) tips.push('Use at least 12 characters.');
  if (!hasUpper) tips.push('Add uppercase letters.');
  if (!hasDigit) tips.push('Add numbers.');
  if (!hasSymbol) tips.push('Add symbols for extra entropy.');
  if (/(.)\1{2,}/.test(password)) tips.push('Avoid repeated character runs.');

  return {
    type: 'text',
    text: [
      `Rating: ${rating}`,
      `Length: ${password.length} characters`,
      `Estimated entropy: ${entropy} bits`,
      `Character sets: ${[hasLower && 'lower', hasUpper && 'upper', hasDigit && 'digits', hasSymbol && 'symbols'].filter(Boolean).join(', ')}`,
      tips.length ? `\nSuggestions:\n- ${tips.join('\n- ')}` : '\nLooks great!',
    ].join('\n'),
    meta: [
      { label: 'Rating', value: rating },
      { label: 'Entropy', value: `${entropy} bits` },
      { label: 'Length', value: String(password.length) },
    ],
  };
}

export function encryptAes256(plaintext: string, secretKey: string): ToolResult {
  if (!plaintext) throw new Error('Enter text to encrypt.');
  if (!secretKey) throw new Error('Enter a passphrase / encryption key.');
  const cipher = CryptoJS.AES.encrypt(plaintext, secretKey).toString();
  return {
    type: 'text',
    filename: 'encrypted.txt',
    text: cipher,
    meta: [
      { label: 'Protection', value: 'Password Locked' },
      { label: 'Chars', value: String(cipher.length) },
    ],
  };
}

export function decryptAes256(ciphertext: string, secretKey: string): ToolResult {
  if (!ciphertext.trim()) throw new Error('Enter encrypted text.');
  if (!secretKey) throw new Error('Enter the decryption key.');
  const bytes = CryptoJS.AES.decrypt(ciphertext.trim(), secretKey);
  const plain = bytes.toString(CryptoJS.enc.Utf8);
  if (!plain) {
    throw new Error('Couldn’t unlock this text. Check your password and try again.');
  }
  return {
    type: 'text',
    filename: 'decrypted.txt',
    text: plain,
    meta: [
      { label: 'Protection', value: 'Unlocked' },
      { label: 'Chars', value: String(plain.length) },
    ],
  };
}
