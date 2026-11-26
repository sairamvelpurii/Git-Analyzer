import crypto from 'node:crypto';
import { config } from '../config/config.js';

const ALGORITHM = 'aes-256-gcm';
const KEY_VERSION = 'v1';

/**
 * Parses and validates the 32-byte (64-hex-char) encryption key.
 */
function parseKey(hexKey = config.tokenEncryptionKey) {
  if (!hexKey || !/^[0-9a-f]{64}$/i.test(hexKey)) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).');
  }
  return Buffer.from(hexKey, 'hex');
}

/**
 * Encrypts sensitive GitHub tokens before saving them to MongoDB.
 *
 * Output format: `v1:<iv_hex>:<authTag_hex>:<ciphertext_hex>`
 * AES-256-GCM provides both confidentiality AND tamper detection via `authTag`.
 */
export function encryptToken(plaintext, hexKey) {
  if (!plaintext || typeof plaintext !== 'string') {
    throw new Error('Token plaintext must be a non-empty string.');
  }

  const key = parseKey(hexKey);
  const iv = crypto.randomBytes(12); // Recommended 96-bit IV length for GCM
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${KEY_VERSION}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a token previously encrypted with `encryptToken()`.
 * Throws an Error if the ciphertext or authTag was tampered with.
 */
export function decryptToken(encryptedValue, hexKey) {
  if (!encryptedValue || typeof encryptedValue !== 'string') {
    throw new Error('Encrypted token must be a non-empty string.');
  }

  const parts = encryptedValue.split(':');
  if (parts.length !== 4 || parts[0] !== KEY_VERSION) {
    throw new Error('Invalid encrypted token format.');
  }

  const [, ivHex, authTagHex, ciphertextHex] = parts;
  const key = parseKey(hexKey);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, 'hex')),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}
