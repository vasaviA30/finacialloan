import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Session signing key (per-process ephemeral fallback when env var is unset)
const SESSION_SIGNING_KEY = process.env['SESSION_SECRET']?.trim()
  ? crypto.createHash('sha256').update(process.env['SESSION_SECRET']).digest()
  : crypto.randomBytes(32);

// AES-256-GCM key for encrypting uploaded files in the local vault and prior to IPFS pinning
const RAW_ENC_KEY = process.env['DOCUMENT_ENCRYPTION_KEY']?.trim() ?? '';
export const hasPersistentEncryptionKey = /^[0-9a-fA-F]{64}$/.test(RAW_ENC_KEY);
const DOCUMENT_ENC_KEY = hasPersistentEncryptionKey
  ? Buffer.from(RAW_ENC_KEY, 'hex')
  : crypto.randomBytes(32);

export const VAULT_DIR = path.resolve(process.cwd(), 'data', 'vault');

export function ensureVaultDir(): void {
  fs.mkdirSync(VAULT_DIR, { recursive: true });
}

export function resolveVaultPath(storedFilename: string): string {
  ensureVaultDir();
  const safeBase = path.basename(storedFilename);
  const resolved = path.resolve(VAULT_DIR, safeBase);
  if (!resolved.startsWith(VAULT_DIR + path.sep)) {
    throw new Error('Invalid vault file path');
  }
  return resolved;
}

export function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored || !stored.startsWith('scrypt:')) return false;
  const parts = stored.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(code: string, salt: string): string {
  return crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(`${salt}:${code}`).digest('hex');
}

export function verifyOtpHash(code: string, salt: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const actual = Buffer.from(hashOtp(code, salt), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function mintSessionToken(userId: string): { rawToken: string; tokenHash: string; expiresAt: Date } {
  const nonce = crypto.randomBytes(24).toString('base64url');
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 3; // 3 days
  const payload = `${userId}.${exp}.${nonce}`;
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  const rawToken = `tl_${payload}.${sig}`;
  return {
    rawToken,
    tokenHash: sha256Hex(rawToken),
    expiresAt: new Date(exp),
  };
}

export function verifySessionTokenSignature(rawToken: string): { userId: string; exp: number } | null {
  if (!rawToken.startsWith('tl_')) return null;
  const body = rawToken.slice(3);
  const lastDot = body.lastIndexOf('.');
  if (lastDot <= 0) return null;
  const payload = body.slice(0, lastDot);
  const sig = body.slice(lastDot + 1);
  const expected = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  const parts = payload.split('.');
  if (parts.length !== 3) return null;
  const [userId, expStr] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return null;
  return { userId, exp };
}

export function encryptBuffer(plaintext: Buffer): { ciphertext: Buffer; ivHex: string; authTagHex: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', DOCUMENT_ENC_KEY, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext,
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
  };
}

export function decryptBuffer(ciphertext: Buffer, ivHex: string, authTagHex: string): Buffer {
  const decipher = crypto.createDecipheriv('aes-256-gcm', DOCUMENT_ENC_KEY, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function signLedgerCommitment(material: string): string {
  return crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(material).digest('hex');
}

export function verifyLedgerSignature(material: string, signatureHex: string): boolean {
  const actual = Buffer.from(signLedgerCommitment(material), 'hex');
  const expected = Buffer.from(signatureHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function validateFileMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  return false;
}

export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  const visible = user.slice(0, Math.min(2, user.length));
  return `${visible}***@${domain}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '***';
  return `******${digits.slice(-4)}`;
}
