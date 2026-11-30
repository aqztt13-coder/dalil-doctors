import { normalizeDigits } from './arabic';

export interface ValidWhatsAppPhone {
  /** Original dialable display string as extracted from the record */
  original: string;
  /** International digits without leading + (strictly 9647[3-9]XXXXXXXX, 13 digits) */
  international: string;
  /** Clean local Iraqi display form (07XX XXX XXXX) */
  displayLocal: string;
}

/**
 * Validates and converts an Iraqi mobile phone number into international WhatsApp format (`9647XXXXXXXXX`).
 *
 * Rules:
 * - Normalizes Arabic-Indic and Persian digits to Western digits.
 * - Removes spaces, dashes, parentheses, dots, and formatting characters.
 * - Accepts ONLY valid complete Iraqi mobile numbers (prefixes 073–079, 10 subscriber digits after 0 or 964):
 *   - 07[3-9]XXXXXXXX (11 digits)
 *   - +9647[3-9]XXXXXXXX / 9647[3-9]XXXXXXXX (13 digits)
 *   - 009647[3-9]XXXXXXXX (15 digits)
 *   - +96407[3-9]XXXXXXXX / 0096407[3-9]XXXXXXXX (common Iraqi typo with extra 0 after country code)
 * - Strictly rejects landlines (e.g. 040...), 4-digit hospital shortcodes (e.g. 6631),
 *   incomplete numbers (e.g. 9-digit 788817177), or non-Iraqi/invalid formats.
 * - Never invents or guesses missing digits.
 */
export function normalizeIraqiMobileForWhatsApp(rawPhone: string): ValidWhatsAppPhone | null {
  if (!rawPhone) return null;

  // Normalize Arabic-Indic/Persian numerals and remove formatting punctuation & bidi marks
  const western = normalizeDigits(rawPhone).replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '');
  const stripped = western.replace(/[\s\-().\/_]/g, '');

  if (!stripped) return null;

  // Must contain only optional leading + and digits
  if (!/^\+?\d+$/.test(stripped)) return null;

  let subscriber10 = '';

  // Case 1: +96407XXXXXXXX or 0096407XXXXXXXX (redundant 0 after country code)
  const redundantZeroMatch = stripped.match(/^(?:\+964|00964|964)0(7[3-9]\d{8})$/);
  if (redundantZeroMatch) {
    subscriber10 = redundantZeroMatch[1];
  }

  // Case 2: +9647XXXXXXXX or 009647XXXXXXXX or 9647XXXXXXXX
  if (!subscriber10) {
    const intlMatch = stripped.match(/^(?:\+964|00964|964)(7[3-9]\d{8})$/);
    if (intlMatch) {
      subscriber10 = intlMatch[1];
    }
  }

  // Case 3: Local Iraqi 07XXXXXXXX (11 digits)
  if (!subscriber10) {
    const localMatch = stripped.match(/^0(7[3-9]\d{8})$/);
    if (localMatch) {
      subscriber10 = localMatch[1];
    }
  }

  // Reject anything else (landlines, shortcodes, 9-digit incomplete numbers, missing leading 0, etc.)
  if (!subscriber10 || !/^7[3-9]\d{8}$/.test(subscriber10)) {
    return null;
  }

  const international = `964${subscriber10}`;
  const local11 = `0${subscriber10}`;
  const displayLocal = `${local11.slice(0, 4)} ${local11.slice(4, 7)} ${local11.slice(7)}`;

  return {
    original: rawPhone.trim(),
    international,
    displayLocal,
  };
}

/**
 * Extracts all unique valid Iraqi mobile numbers eligible for WhatsApp booking
 * from a record's extracted phone list.
 */
export function extractValidWhatsAppNumbers(phones: string[]): ValidWhatsAppPhone[] {
  const result: ValidWhatsAppPhone[] = [];
  const seenIntl = new Set<string>();

  for (const phone of phones) {
    const parsed = normalizeIraqiMobileForWhatsApp(phone);
    if (parsed && !seenIntl.has(parsed.international)) {
      seenIntl.add(parsed.international);
      result.push(parsed);
    }
  }

  return result;
}

/**
 * Generates the exact requested Arabic WhatsApp booking message.
 * Note: "رقم واصل" asks about the current appointment queue/sequence number reached by the clinic.
 */
export function buildWhatsAppBookingMessage(patientName: string): string {
  const cleanName = patientName.replace(/\s+/g, ' ').trim();
  return `السلام عليكم اريد حجز بإسم (${cleanName}) ويا رقم واصل حالياً؟`;
}

/**
 * Builds a validated `https://wa.me/{INTERNATIONAL}?text={ENCODED_MESSAGE}` URL.
 * Returns null if either the phone number or patient name is invalid.
 */
export function buildWhatsAppBookingUrl(
  rawPhone: string,
  patientName: string
): { url: string; message: string; phone: ValidWhatsAppPhone } | null {
  const cleanName = patientName.replace(/\s+/g, ' ').trim();
  if (!cleanName) return null;

  const phone = normalizeIraqiMobileForWhatsApp(rawPhone);
  if (!phone) return null;

  const message = buildWhatsAppBookingMessage(cleanName);
  const url = `https://wa.me/${phone.international}?text=${encodeURIComponent(message)}`;

  // Explicit URL safety check (strictly https://wa.me/9647...)
  if (!url.startsWith('https://wa.me/9647')) {
    return null;
  }

  return { url, message, phone };
}

/**
 * Builds a direct WhatsApp chat URL (`https://wa.me/9647XXXXXXXXX`) for a valid Iraqi mobile number.
 */
export function buildDirectWhatsAppChatUrl(
  rawPhone: string
): { url: string; displayPhone: string; phone: ValidWhatsAppPhone } | null {
  const phone = normalizeIraqiMobileForWhatsApp(rawPhone);
  if (!phone) return null;

  const url = `https://wa.me/${phone.international}`;
  if (!url.startsWith('https://wa.me/9647')) {
    return null;
  }

  const localDigits = `0${phone.international.slice(3)}`;
  return {
    url,
    displayPhone: localDigits,
    phone,
  };
}

/**
 * Validates and builds a direct Instagram profile URL (`https://www.instagram.com/{handle}/`).
 */
export function buildInstagramProfileUrl(
  rawHandle: string
): { url: string; handle: string } | null {
  if (!rawHandle) return null;

  const cleaned = rawHandle
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@+/, '')
    .replace(/\/.*$/, '')
    .trim();

  if (!/^[A-Za-z0-9._]{1,30}$/.test(cleaned)) {
    return null;
  }

  return {
    url: `https://www.instagram.com/${cleaned}/`,
    handle: cleaned,
  };
}

