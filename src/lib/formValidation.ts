const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PHONE_DIGITS = 10;

export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

/** Returns a user-facing error message, or null if valid. */
export function getEmailValidationError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!isValidEmail(trimmed)) {
    return 'Enter a valid email address (e.g. name@example.com).';
  }
  return null;
}

export function isValidPhoneNumber(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (!/^\d+$/.test(trimmed)) return false;
  return trimmed.length === PHONE_DIGITS;
}

/** Returns a user-facing error message, or null if valid. */
export function getPhoneValidationError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) {
    return 'Phone number must contain only digits (no letters or special characters).';
  }
  if (trimmed.length !== PHONE_DIGITS) {
    return `Phone number must be exactly ${PHONE_DIGITS} digits.`;
  }
  return null;
}

/** Restrict phone inputs to numeric characters while typing. */
export function sanitizePhoneInput(value: string): string {
  return value.replace(/\D/g, '').slice(0, PHONE_DIGITS);
}
