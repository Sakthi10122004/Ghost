import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import logging from '@tryghost/logging';
import config from '../../shared/config';

/**
 * Encrypts secret settings at rest (AES-256-GCM), so a database dump alone does not reveal them.
 *
 * The key never lives in the database. It comes from, in order:
 *   1. config `secrets:encryptionKey` (env `secrets__encryptionKey`) — recommended for production
 *   2. a key file generated on first use at `content/data/.settings-encryption-key`
 *
 * Losing the key means encrypted values can't be read back; they then have to be re-entered in Admin.
 */

// Settings whose values are encrypted before they are written to the database
export const ENCRYPTED_SETTING_KEYS = ['mail_smtp_pass'];

const PREFIX = 'enc:v1:';
const KEY_FILE = '.settings-encryption-key';

let cachedKey: Buffer | undefined;

function loadKey(): Buffer {
  if (cachedKey) {
    return cachedKey;
  }

  let secret = config.get('secrets:encryptionKey') as string | undefined;

  if (!secret) {
    const keyPath = path.join(config.getContentPath('data'), KEY_FILE);
    if (fs.existsSync(keyPath)) {
      secret = fs.readFileSync(keyPath, 'utf8').trim();
    } else {
      secret = crypto.randomBytes(32).toString('hex');
      fs.mkdirSync(path.dirname(keyPath), { recursive: true });
      try {
        // 'wx': never overwrite a key another process created first
        fs.writeFileSync(keyPath, secret + '\n', { mode: 0o600, flag: 'wx' });
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') {
          throw err;
        }
        secret = fs.readFileSync(keyPath, 'utf8').trim();
      }
      logging.info(`Generated settings encryption key at ${keyPath}`);
    }
  }

  // Any length of secret works: hash it down to the 32 bytes AES-256 needs
  cachedKey = crypto.createHash('sha256').update(secret).digest();
  return cachedKey;
}

export function isEncrypted(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encryptValue(value: string): string {
  if (!value || isEncrypted(value)) {
    return value;
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', loadKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return PREFIX + Buffer.concat([iv, tag, ciphertext]).toString('base64');
}

/** Returns plaintext. Values saved before encryption existed pass through unchanged. */
export function decryptValue(value: string): string {
  if (!isEncrypted(value)) {
    return value;
  }

  try {
    const raw = Buffer.from(value.slice(PREFIX.length), 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', loadKey(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch (err) {
    logging.error(
      'Could not decrypt a stored setting: the encryption key has changed or is missing. Re-enter the value in Admin.',
      err,
    );
    return '';
  }
}

// For tests
export function _resetKey(): void {
  cachedKey = undefined;
}
