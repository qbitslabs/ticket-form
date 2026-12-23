/**
 * Normalizes a WhatsApp phone number to digits only with country code.
 * Defaults to India (+91) when a 10-digit local number (or 11-digit with leading 0) is provided.
 */
export function normalizeWhatsAppNumber(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');

  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (digits.length === 10) {
    return `91${digits}`;
  }

  if (digits.length >= 8 && digits.length <= 15) {
    return digits;
  }

  return null;
}
