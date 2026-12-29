import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const IV_LENGTH = 12;

function encryptionKey(): Buffer {
  const raw = process.env["ENCRYPTION_KEY"] ?? "pulsewatch-dev-encryption-key-32b";
  if (process.env["NODE_ENV"] === "production" && (!process.env["ENCRYPTION_KEY"] || raw === "pulsewatch-dev-encryption-key-32b")) {
    throw new Error("ENCRYPTION_KEY must be set to a unique value in production");
  }
  return createHash("sha256").update(raw).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

export function decryptSecret(payload: string): string {
  try {
    const buffer = Buffer.from(payload, "base64");
    if (buffer.length < IV_LENGTH + 16 + 1) {
      throw new Error("SECRET_DECRYPT_FAILED");
    }
    const iv = buffer.subarray(0, IV_LENGTH);
    const tag = buffer.subarray(IV_LENGTH, IV_LENGTH + 16);
    const encrypted = buffer.subarray(IV_LENGTH + 16);
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("SECRET_DECRYPT_FAILED");
  }
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function randomToken(): string {
  return randomBytes(32).toString("hex");
}
