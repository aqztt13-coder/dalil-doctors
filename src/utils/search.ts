import type { EnrichedRecord, MainCategoryId, SearchFilters } from '../types/directory';
import { normalizeArabic, normalizeDigits } from './arabic';
import { BASRA_AREAS } from '../data/basraGeo';
import { CATEGORY_MAP } from './classifier';

export interface SearchSuggestion {
  type: 'record' | 'specialty' | 'area';
  label: string;
  sublabel: string;
  recordId?: string;
  specialty?: string;
  areaId?: string;
  areaName?: string;
  addressSnippet?: string;
  categoryLabel?: string;
}

export const DEFAULT_FILTERS: SearchFilters = {
  query: '',
  category: 'all',
  specialty: 'all',
  areaId: 'all',
  entityType: 'all',
  onlyWithPhone: false,
  sortBy: 'relevance',
};

const HONORIFIC_TOKENS = new Set(['د', 'دكتور', 'دكتوره', 'الدكتور', 'الدكتوره', 'استاذ', 'ا']);

/**
 * Produces normalized query tokens with resilient Arabic compound-name handling
 * (e.g., "عبد الله" <-> "عبدالله", "ابو الخصيب" <-> "ابوالخصيب", and optional "د." / "دكتور" prefixes)
 * without ever mutating original stored names.
 */
function buildFlexibleArabicTokens(normQ: string): {
  coreTokens: string[];
  compactQ: string;
} {
  const rawTokens = normQ.split(' ').filter(Boolean);
  const nonHonorific = rawTokens.filter((t) => !HONORIFIC_TOKENS.has(t));
  // If user typed only a title prefix (e.g., "دكتور"), keep it; otherwise drop title tokens
  // so typing "د. فراس" matches "دكتور فراس" and "دكتوره فراس" seamlessly.
  const coreTokens = nonHonorific.length > 0 ? nonHonorific : rawTokens;
  const compactQ = coreTokens.join('');
  return { coreTokens, compactQ };
}

function matchesFlexibleTokens(
  targetBlob: string,
  targetCompact: string,
  coreTokens: string[],
  compactQ: string
): boolean {
  if (coreTokens.length === 0) return true;
  let allMatch = true;
  for (const t of coreTokens) {
    if (!targetBlob.includes(t)) {
      allMatch = false;
      break;
    }
  }
  if (allMatch) return true;
  // Handle space variations in Arabic compound names such as "عبد الله" vs "عبدالله"
  if (compactQ.length >= 3 && targetCompact.includes(compactQ)) {
    return true;
  }
  return false;
}

/**
 * Fast local search and filter across thousands of records.
 * Uses pre-normalized Arabic search blobs and digit-normalized phone blobs.
 */
export function filterAndSortRecords(
  records: EnrichedRecord[],
  filters: SearchFilters
): EnrichedRecord[] {
  const rawQ = filters.query.trim();
  const normQ = normalizeArabic(rawQ);
  const { coreTokens, compactQ } = buildFlexibleArabicTokens(normQ);
  const digitQ = normalizeDigits(rawQ).replace(/[^\d]/g, '');
  const isPhoneSearch = digitQ.length >= 4 && digitQ.length >= rawQ.replace(/\s/g, '').length * 0.6;

  const matched: { rec: EnrichedRecord; score: number }[] = [];

  for (const rec of records) {
    if (filters.category !== 'all' && rec.metadata.mainCategory !== filters.category) {
      continue;
    }
    if (filters.entityType !== 'all' && rec.metadata.entityType !== filters.entityType) {
      continue;
    }
    if (filters.specialty !== 'all') {
      if (
        rec.metadata.normalizedSpecialty !== filters.specialty &&
        rec.specialty !== filters.specialty
      ) {
        continue;
      }
    }
    if (filters.areaId !== 'all') {
      if (filters.areaId === 'unavailable') {
        if (rec.metadata.locationQuality !== 'unavailable') continue;
      } else if (rec.metadata.areaId !== filters.areaId) {
        continue;
      }
    }
    if (filters.onlyWithPhone && !rec.metadata.hasValidPhone) {
      continue;
    }

    let score = 0;
    if (coreTokens.length > 0 || isPhoneSearch) {
      if (isPhoneSearch) {
        if (!rec.phoneDigitsBlob.includes(digitQ)) {
          continue;
        }
        score += 100;
      } else {
        const compactBlob = rec.searchBlob.replace(/\s+/g, '');
        if (!matchesFlexibleTokens(rec.searchBlob, compactBlob, coreTokens, compactQ)) {
          continue;
        }

        const compactName = rec.normalizedName.replace(/\s+/g, '');
        const coreJoined = coreTokens.join(' ');
        const nameAllMatch = matchesFlexibleTokens(
          rec.normalizedName,
          compactName,
          coreTokens,
          compactQ
        );

        // Weighted relevance scoring (purely deterministic)
        if (rec.normalizedName === normQ || rec.normalizedName === coreJoined) score += 140;
        else if (
          rec.normalizedName.startsWith(normQ) ||
          rec.normalizedName.startsWith(coreJoined)
        )
          score += 110;
        else if (
          rec.normalizedName.includes(normQ) ||
          rec.normalizedName.includes(coreJoined)
        )
          score += 85;
        else if (nameAllMatch) score += 70;

        if (normalizeArabic(rec.specialty).includes(normQ)) score += 45;
        if (normalizeArabic(rec.metadata.normalizedSpecialty).includes(normQ)) score += 35;
        if (rec.metadata.areaNameAr && normalizeArabic(rec.metadata.areaNameAr).includes(normQ)) {
          score += 30;
        }
        if (normalizeArabic(rec.address).includes(normQ)) score += 20;
        if (rec.metadata.hasValidPhone) score += 2;
      }
    }

    matched.push({ rec, score });
  }

  switch (filters.sortBy) {
    case 'name-asc':
      matched.sort((a, b) => a.rec.name.localeCompare(b.rec.name, 'ar'));
      break;
    case 'name-desc':
      matched.sort((a, b) => b.rec.name.localeCompare(a.rec.name, 'ar'));
      break;
    case 'category':
      matched.sort((a, b) => {
        const catA = CATEGORY_MAP.get(a.rec.metadata.mainCategory)?.labelAr ?? '';
        const catB = CATEGORY_MAP.get(b.rec.metadata.mainCategory)?.labelAr ?? '';
        const cmp = catA.localeCompare(catB, 'ar');
        return cmp !== 0 ? cmp : a.rec.name.localeCompare(b.rec.name, 'ar');
      });
      break;
    case 'relevance':
    default:
      if (coreTokens.length > 0 || isPhoneSearch) {
        matched.sort((a, b) => b.score - a.score || a.rec.rowIndex - b.rec.rowIndex);
      } else {
        matched.sort((a, b) => a.rec.rowIndex - b.rec.rowIndex);
      }
      break;
  }

  return matched.map((m) => m.rec);
}

function buildCompactAddressSnippet(address: string, areaNameAr: string | null): string {
  const clean = address.replace(/^[\s\-–—·,،]+/, '').replace(/\s+/g, ' ').trim();
  if (!clean) return areaNameAr ?? '';
  if (clean.length <= 68) return clean;
  return `${clean.slice(0, 66).trim()}…`;
}

/**
 * Generates instant categorized autocomplete suggestions while typing.
 * Prioritizes direct doctor/facility name matches (each bound to its unique recordId
 * with specialty & clinic location disambiguation), while keeping matching specialties & areas accessible.
 */
export function buildSearchSuggestions(
  records: EnrichedRecord[],
  query: string,
  maxItems = 10
): SearchSuggestion[] {
  const normQ = normalizeArabic(query);
  if (normQ.length < 2) return [];

  const { coreTokens, compactQ } = buildFlexibleArabicTokens(normQ);

  // 1. Direct matching doctors / facilities (prioritize name matches first)
  const allRecordMatches = filterAndSortRecords(records, {
    ...DEFAULT_FILTERS,
    query,
  });

  const nameMatchedRecords = allRecordMatches.filter((rec) => {
    const compactName = rec.normalizedName.replace(/\s+/g, '');
    return matchesFlexibleTokens(rec.normalizedName, compactName, coreTokens, compactQ);
  });

  // 2. Matching areas (up to 2)
  const areaSuggestions: SearchSuggestion[] = [];
  for (const area of BASRA_AREAS) {
    if (
      normalizeArabic(area.nameAr).includes(normQ) ||
      area.aliases.some((a) => normalizeArabic(a).includes(normQ))
    ) {
      const count = records.filter((r) => r.metadata.areaId === area.id).length;
      if (count > 0) {
        areaSuggestions.push({
          type: 'area',
          label: area.nameAr,
          sublabel: `${area.districtAr} · ${count} سجل`,
          areaId: area.id,
        });
        if (areaSuggestions.length >= 2) break;
      }
    }
  }

  // 3. Matching specialties (up to 2)
  const specCounts = new Map<string, number>();
  for (const r of records) {
    const s = r.metadata.normalizedSpecialty;
    if (normalizeArabic(s).includes(normQ) || normalizeArabic(r.specialty).includes(normQ)) {
      specCounts.set(s, (specCounts.get(s) ?? 0) + 1);
    }
  }
  const specSuggestions: SearchSuggestion[] = [...specCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([spec, count]) => ({
      type: 'specialty' as const,
      label: spec,
      sublabel: `اختصاص طبي · ${count} سجل`,
      specialty: spec,
    }));

  // Count duplicate names within top record candidates so identical names always show extra clinic context
  const recordPool = nameMatchedRecords.length > 0 ? nameMatchedRecords : allRecordMatches;
  const maxRecords = Math.max(
    4,
    maxItems - Math.min(specSuggestions.length, 2) - Math.min(areaSuggestions.length, 1)
  );
  const topRecords = recordPool.slice(0, maxRecords);

  const nameFreq = new Map<string, number>();
  for (const rec of topRecords) {
    nameFreq.set(rec.normalizedName, (nameFreq.get(rec.normalizedName) ?? 0) + 1);
  }

  const recordSuggestions: SearchSuggestion[] = topRecords.map((rec) => {
    const isDuplicateName = (nameFreq.get(rec.normalizedName) ?? 0) > 1;
    const addressSnippet = buildCompactAddressSnippet(rec.address, rec.metadata.areaNameAr);
    const subParts: string[] = [];
    if (rec.specialty) subParts.push(rec.specialty);
    const snippetHasArea =
      Boolean(rec.metadata.areaNameAr) &&
      normalizeArabic(addressSnippet).startsWith(normalizeArabic(rec.metadata.areaNameAr!));
    if (isDuplicateName && addressSnippet) {
      if (rec.metadata.areaNameAr && !snippetHasArea) {
        subParts.push(rec.metadata.areaNameAr);
      }
      subParts.push(addressSnippet);
    } else if (rec.metadata.areaNameAr) {
      subParts.push(rec.metadata.areaNameAr);
    } else if (addressSnippet) {
      subParts.push(addressSnippet);
    }
    return {
      type: 'record',
      label: rec.name,
      sublabel: subParts.filter(Boolean).join(' · '),
      recordId: rec.id,
      specialty: rec.specialty || rec.metadata.normalizedSpecialty,
      areaName: rec.metadata.areaNameAr ?? undefined,
      addressSnippet: addressSnippet || undefined,
      categoryLabel: CATEGORY_MAP.get(rec.metadata.mainCategory)?.labelAr,
    };
  });

  // If the query directly matches doctor/facility names, show doctors FIRST so tapping a doctor is effortless
  const combined =
    nameMatchedRecords.length > 0
      ? [...recordSuggestions, ...specSuggestions, ...areaSuggestions]
      : [...specSuggestions, ...areaSuggestions, ...recordSuggestions];

  return combined.slice(0, maxItems);
}

export interface SpecialtyGroupSummary {
  normalizedSpecialty: string;
  mainCategory: MainCategoryId;
  count: number;
  originalSpecialties: string[];
}

export function buildSpecialtyGroups(records: EnrichedRecord[]): SpecialtyGroupSummary[] {
  const map = new Map<
    string,
    {
      count: number;
      catCounts: Map<MainCategoryId, number>;
      originals: Set<string>;
    }
  >();

  for (const r of records) {
    const key = r.metadata.normalizedSpecialty;
    let entry = map.get(key);
    if (!entry) {
      entry = { count: 0, catCounts: new Map(), originals: new Set() };
      map.set(key, entry);
    }
    entry.count++;
    entry.catCounts.set(
      r.metadata.mainCategory,
      (entry.catCounts.get(r.metadata.mainCategory) ?? 0) + 1
    );
    if (r.specialty) entry.originals.add(r.specialty);
  }

  const result: SpecialtyGroupSummary[] = [];
  for (const [normalizedSpecialty, entry] of map.entries()) {
    let dominantCat: MainCategoryId = 'other';
    let bestCount = -1;
    for (const [cat, cnt] of entry.catCounts.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        dominantCat = cat;
      }
    }
    result.push({
      normalizedSpecialty,
      mainCategory: dominantCat,
      count: entry.count,
      originalSpecialties: [...entry.originals],
    });
  }

  return result.sort((a, b) => b.count - a.count);
}

export interface AreaSummary {
  areaId: string;
  nameAr: string;
  districtAr: string;
  count: number;
}

export function buildAreaSummaries(records: EnrichedRecord[]): AreaSummary[] {
  const counts = new Map<string, number>();
  for (const r of records) {
    if (r.metadata.areaId) {
      counts.set(r.metadata.areaId, (counts.get(r.metadata.areaId) ?? 0) + 1);
    }
  }
  return BASRA_AREAS.map((a) => ({
    areaId: a.id,
    nameAr: a.nameAr,
    districtAr: a.districtAr,
    count: counts.get(a.id) ?? 0,
  }))
    .filter((a) => a.count > 0)
    .sort((a, b) => b.count - a.count);
}
