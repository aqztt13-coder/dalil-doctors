import type { RawDirectoryRecord } from '../types/directory';

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export function normalizeDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

/**
 * Normalizes Arabic text for resilient offline search & rule-based matching:
 * - Unifies Alef forms (أ إ آ ٱ -> ا)
 * - Unifies Ta Marbuta (ة -> ه) and Alef Maksura (ى -> ي)
 * - Unifies Hamza carriers (ؤ -> و, ئ -> ي)
 * - Removes Arabic diacritics (tashkeel) & tatweel
 * - Converts Arabic-Indic numerals to Western digits
 * - Collapses punctuation & extra whitespace
 */
export function normalizeArabic(input: string): string {
  if (!input) return '';
  return normalizeDigits(input)
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Sanitizes CSV cell text for safe display without mutating original stored values.
 * Strips null bytes and HTML tag brackets if malformed/untrusted CSV is imported.
 */
export function sanitizeDisplayText(input: string): string {
  if (!input) return '';
  return input
    .replace(/\0/g, '')
    .replace(/<[^>]*>/g, '')
    .trim();
}

export interface ResolvedColumnKeys {
  nameKey: string;
  specialtyKey: string;
  phoneKey: string;
  addressKey: string;
  notesKey: string;
}

/**
 * Resolves standard Basra CSV columns dynamically even when original headers
 * contain embedded newlines (e.g. "رقم الهاتف\n") or trailing spaces,
 * without ever renaming the original CSV headers.
 */
export function resolveColumnKeys(headers: string[]): ResolvedColumnKeys {
  const findCol = (patterns: string[], fallbackIndex: number): string => {
    for (const h of headers) {
      const norm = normalizeArabic(h);
      if (patterns.some((p) => norm.includes(p))) {
        return h;
      }
    }
    return headers[fallbackIndex] ?? '';
  };

  return {
    nameKey: findCol(['اسم الطبيب', 'الاسم', 'الطبيب', 'المؤسسه'], 0),
    specialtyKey: findCol(['الاختصاص', 'التخصص', 'القسم'], 1),
    phoneKey: findCol(['رقم الهاتف', 'الهاتف', 'الموبايل', 'الجوال'], 2),
    addressKey: findCol(['العنوان', 'الموقع', 'المنطقه'], 3),
    notesKey: findCol(['الملاحظات', 'ملاحظات', 'ملاحظه'], 4),
  };
}

export function readRawFields(record: RawDirectoryRecord, keys: ResolvedColumnKeys) {
  return {
    name: sanitizeDisplayText(record.raw[keys.nameKey] ?? ''),
    specialty: sanitizeDisplayText(record.raw[keys.specialtyKey] ?? ''),
    phoneRaw: sanitizeDisplayText(record.raw[keys.phoneKey] ?? ''),
    address: sanitizeDisplayText(record.raw[keys.addressKey] ?? ''),
    notes: sanitizeDisplayText(record.raw[keys.notesKey] ?? ''),
  };
}

/**
 * Extracts all dialable phone numbers from a single raw phone field (which may contain
 * multiple newline-separated numbers, short hospital codes like 6631/7027, or text notes
 * such as "الحجز حضوري"). Never invents numbers.
 */
export function extractPhoneNumbers(phoneRaw: string): string[] {
  if (!phoneRaw) return [];
  const normalized = normalizeDigits(phoneRaw);
  const candidates: string[] = [];
  const seen = new Set<string>();

  // Match Iraqi mobile numbers (07x, +964 7x, 00964 7x, optional spaces/dashes/parens),
  // Basra landlines (040...), 9-11 digit local sequences, or explicit 4-digit hospital shortcodes
  const matches = normalized.match(
    /(?:\+|00)?964[\s\-().]*0?7\d[\s\-().\d]{7,12}|\(?0?7\d{2}\)?[\s\-().]*\d{3}[\s\-().]*\d{4}|\b040[\s\-]?\d{5,7}\b|\b\d{9,11}\b|\b\d{4}\b/g
  );
  if (!matches) return [];

  for (const m of matches) {
    const cleaned = m.replace(/[\s\-().]/g, '');
    if (cleaned.length >= 4 && !seen.has(cleaned)) {
      seen.add(cleaned);
      candidates.push(cleaned);
    }
  }
  return candidates;
}

/**
 * Formats an Iraqi phone number cleanly for display while keeping exact digits.
 */
export function formatPhoneDisplay(phone: string): string {
  const digits = normalizeDigits(phone).replace(/[^\d+]/g, '');
  if (/^07\d{9}$/.test(digits)) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  if (/^\+9647\d{9}$/.test(digits)) {
    return `+964 ${digits.slice(4, 7)} ${digits.slice(7, 10)} ${digits.slice(10)}`;
  }
  if (/^009647\d{9}$/.test(digits)) {
    return `00964 ${digits.slice(5, 8)} ${digits.slice(8, 11)} ${digits.slice(11)}`;
  }
  return digits;
}

export function formatArabicNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}
