import type { EnrichedRecord } from '../types/directory';
import { normalizeArabic } from './arabic';

export type GoogleMapsLinkMode = 'coordinates' | 'address';

export interface GoogleMapsLocationLink {
  url: string;
  mode: GoogleMapsLinkMode;
  queryDisplay: string;
}

const NON_LOCATION_ADDRESS_PATTERNS = [
  'لاتوجد عياده',
  'لا توجد عياده',
  'لايوجد عياده',
  'لا يوجد عياده',
  'بدون عياده',
  'غير متوفر',
  'لا يوجد عنوان',
  'لاتوجد',
];

const GENERIC_CITY_ONLY = new Set(['البصره', 'بصره', 'محافظه البصره', 'العراق', 'البصره العراق']);

export function isValidCoordinatePair(lat: number | null, lng: number | null): boolean {
  if (lat === null || lng === null) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function isUsableClinicAddress(address: string): boolean {
  const trimmed = address.trim();
  if (trimmed.length < 3) return false;
  const norm = normalizeArabic(trimmed);
  if (!norm || norm.length < 3) return false;
  if (GENERIC_CITY_ONLY.has(norm)) return false;
  if (NON_LOCATION_ADDRESS_PATTERNS.some((p) => norm.includes(p))) return false;
  return true;
}

/**
 * Generates an official, API-key-free Google Maps URL for a doctor or medical facility.
 * - Uses direct Latitude/Longitude when verified exact coordinates exist on the record.
 * - Falls back to a clean Basra, Iraq clinic address search link when a usable address exists.
 * - Uses approximate neighborhood coordinates only if no usable address text exists.
 * - Returns null when no reliable location information is available (never invents locations).
 *
 * Uses the universal `https://www.google.com/maps/search/?api=1&query=...` endpoint, which
 * opens natively in the Google Maps app on Android/iOS when installed, or in the browser otherwise.
 */
export function buildGoogleMapsLocationLink(
  record: Pick<EnrichedRecord, 'address' | 'metadata'>
): GoogleMapsLocationLink | null {
  const { lat, lng, locationQuality } = record.metadata;
  const hasValidCoords = isValidCoordinatePair(lat, lng);

  // 1. Verified exact coordinates (landmark or manager-pinned coordinates)
  if (locationQuality === 'exact' && hasValidCoords) {
    const latStr = Number(lat).toFixed(6);
    const lngStr = Number(lng).toFixed(6);
    const coords = `${latStr},${lngStr}`;
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`,
      mode: 'coordinates',
      queryDisplay: coords,
    };
  }

  // 2. Meaningful clinic address text (more specific than a broad neighborhood center)
  if (isUsableClinicAddress(record.address)) {
    const cleanAddress = record.address
      .replace(/^[\s\-–—·,،]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const normAddr = normalizeArabic(cleanAddress);
    const hasBasra = normAddr.includes('بصره');
    const query = hasBasra ? `${cleanAddress}، العراق` : `${cleanAddress}، البصرة، العراق`;
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
      mode: 'address',
      queryDisplay: query,
    };
  }

  // 3. Valid coordinates even when address text is empty/minimal (e.g., neighborhood-level record)
  if (hasValidCoords) {
    const latStr = Number(lat).toFixed(6);
    const lngStr = Number(lng).toFixed(6);
    const coords = `${latStr},${lngStr}`;
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`,
      mode: 'coordinates',
      queryDisplay: coords,
    };
  }

  // 4. No reliable coordinates or address — never fabricate a location
  return null;
}
