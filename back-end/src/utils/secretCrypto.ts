import crypto from "crypto";
import { env } from "@/config/env";

const PREFIX = "enc:v1:";

function getMasterKey(): Buffer {
  const rawKey = String(process.env.CONFIG_ENCRYPTION_KEY || env.JWT_SECRET || "").trim();
  if (!rawKey) {
    throw new Error("Master key enkripsi konfigurasi tidak tersedia.");
  }
  return crypto.createHash("sha256").update(rawKey, "utf8").digest();
}

export function isEncryptedSecret(value: string): boolean {
  return String(value || "").startsWith(PREFIX);
}

/**
 * Mengenkripsi secret konfigurasi menggunakan AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  const text = String(plaintext ?? "");
  if (!text) return "";
  if (isEncryptedSecret(text)) return text;

  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

/**
 * Mendekripsi secret yang tersimpan dengan format enc:v1:<iv>:<tag>:<ciphertext>.
 * Nilai plaintext lama (tanpa prefix enc:v1:) dikembalikan apa adanya untuk kompatibilitas mundur.
 */
export function decryptSecret(stored: string): string {
  const raw = String(stored ?? "");
  if (!raw) return "";
  if (!isEncryptedSecret(raw)) return raw;

  const parts = raw.slice(PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Format secret terenkripsi tidak valid.");
  }

  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const data = Buffer.from(dataB64, "base64url");

  const key = getMasterKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString("utf8");
}
