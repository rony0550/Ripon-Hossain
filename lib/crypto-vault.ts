import crypto from 'crypto';

export interface EncryptedField {
  ciphertext: string;
  iv: string;
  authTag: string;
}

function getVaultKey(): Buffer {
  const rawSecret =
    process.env.VAULT_ENCRYPTION_KEY || process.env.GEMINI_API_KEY;
  if (!rawSecret || rawSecret.trim().length === 0) {
    throw new Error(
      'Server encryption key is unavailable. Set VAULT_ENCRYPTION_KEY in your server environment.'
    );
  }
  return crypto
    .createHash('sha256')
    .update(`waflow-vault-v1:${rawSecret}`)
    .digest();
}

export function encryptSecret(plaintext: string): EncryptedField {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decryptSecret(field: EncryptedField): string {
  const key = getVaultKey();
  const iv = Buffer.from(field.iv, 'base64');
  const authTag = Buffer.from(field.authTag, 'base64');
  const ciphertext = Buffer.from(field.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4) return '••••';
  return `••••${trimmed.slice(-4)}`;
}
