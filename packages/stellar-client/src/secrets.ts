// Users' testnet secret keys, encrypted at rest with a key from the environment
// (SPEC.md, "Seguridad"). AES-256-GCM: 12-byte random IV, 16-byte tag, then the ciphertext.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = 1;

/** Parses the encryption key: 32 bytes in base64 (e.g. `openssl rand -base64 32`). */
export function parseEncryptionKey(base64: string | undefined): Buffer {
  if (!base64) throw new Error('DEMO_KEY_ENCRYPTION_KEY is not set');
  const key = Buffer.from(base64, 'base64');
  if (key.length !== 32) throw new Error('DEMO_KEY_ENCRYPTION_KEY must be 32 bytes in base64');
  return key;
}

/** version (1 byte) | iv | tag | ciphertext */
export function encryptSecret(secret: string, key: Buffer): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
}

export function decryptSecret(blob: Uint8Array, key: Buffer): string {
  const data = Buffer.from(blob);
  if (data[0] !== VERSION || data.length <= 1 + IV_BYTES + TAG_BYTES) throw new Error('Unknown encrypted secret format');
  const iv = data.subarray(1, 1 + IV_BYTES);
  const tag = data.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data.subarray(1 + IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
}
