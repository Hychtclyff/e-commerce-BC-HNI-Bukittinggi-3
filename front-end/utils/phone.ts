export const INDONESIAN_PHONE_REGEX = /^(\+62|62|0)8[1-9][0-9]{7,10}$/;

/**
 * Validasi nomor HP/WhatsApp standar Indonesia:
 * 08xx (10-13 digit), 628xx (11-14 digit), atau +628xx.
 */
export function isValidIndonesianPhone(value: string): boolean {
  const cleaned = String(value || "").replace(/[\s()-]/g, "").trim();
  return INDONESIAN_PHONE_REGEX.test(cleaned);
}

/**
 * Membatasi input nomor HP agar berhenti di batas digit standar Indonesia
 * (maks 13 digit untuk 08xx, 14 digit untuk 628xx, 15 karakter untuk +628xx).
 */
export function clampIndonesianPhoneInput(value: string): string {
  const raw = String(value || "").trim();
  const hasPlus = raw.startsWith("+");
  const digits = raw.replace(/\D/g, "");

  if (hasPlus) {
    const maxDigits = digits.startsWith("62") ? 14 : 13;
    return `+${digits.slice(0, maxDigits)}`;
  }

  const maxDigits = digits.startsWith("62") ? 14 : 13;
  return digits.slice(0, maxDigits);
}
