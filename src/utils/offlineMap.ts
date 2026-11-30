import { PMTiles, TileType, type RangeResponse, type Source } from 'pmtiles';
import type { StyleSpecification } from 'maplibre-gl';
import type { Feature, FeatureCollection, Point } from 'geojson';
import type { EnrichedRecord, MainCategoryId } from '../types/directory';
import { BASRA_AREAS } from '../data/basraGeo';
import { CATEGORY_MAP } from './classifier';

export const OFFLINE_MAP_CACHE_NAME = 'basra-offline-map-v1';
export const LOCAL_PMTILES_PATH = '/maps/basra.pmtiles';
export const LOCAL_STYLE_PATH = '/maps/basra-style.json';
export const LOCAL_RTL_PLUGIN_PATH = '/maps/rtl-text-plugin.js';
export const LOCAL_WORKER_PATH = '/maps/maplibre-gl-worker.mjs';

const AREA_BY_ID = new Map(BASRA_AREAS.map((a) => [a.id, a]));

/**
 * Offline-capable PMTiles byte-range Source.
 * - Uses standard same-origin HTTP Range requests (`206 Partial Content`) when online.
 * - Automatically reads from browser Cache Storage (Workbox precache or local map cache)
 *   and slices bytes cleanly in memory when offline (zero network requests).
 * - Never makes any cross-origin request.
 */
export class OfflineCapablePMTilesSource implements Source {
  private readonly url: string;
  private cachedBuffer: ArrayBuffer | null = null;
  private bufferLoadPromise: Promise<ArrayBuffer | null> | null = null;
  private warmStarted = false;

  constructor(url: string) {
    this.url = url;
  }

  getKey(): string {
    return this.url;
  }

  private async tryLoadFromCacheStorage(): Promise<ArrayBuffer | null> {
    if (this.cachedBuffer) return this.cachedBuffer;
    if (this.bufferLoadPromise) return this.bufferLoadPromise;

    this.bufferLoadPromise = (async () => {
      if (typeof caches === 'undefined') return null;
      try {
        const matched = await caches.match(this.url, { ignoreSearch: true });
        if (matched && matched.ok) {
          const buf = await matched.arrayBuffer();
          if (buf.byteLength > 1024) {
            this.cachedBuffer = buf;
            return buf;
          }
        }
      } catch {
        // Ignore cache read failures and fall through to Range fetch
      }
      return null;
    })();

    const result = await this.bufferLoadPromise;
    if (!result) {
      this.bufferLoadPromise = null;
    }
    return result;
  }

  /**
   * Background warm-up that caches the local PMTiles archive, style, sprites,
   * and RTL plugin into Cache Storage for guaranteed offline panning & zooming
   * even before a Service Worker finishes installing.
   */
  public warmOfflineCache(): void {
    if (this.warmStarted || typeof caches === 'undefined' || typeof fetch === 'undefined') return;
    this.warmStarted = true;

    void (async () => {
      try {
        const cache = await caches.open(OFFLINE_MAP_CACHE_NAME);
        const coreAssets = [
          this.url,
          LOCAL_STYLE_PATH,
          LOCAL_RTL_PLUGIN_PATH,
          LOCAL_WORKER_PATH,
          '/maps/attribution.txt',
          '/maps/sprites/light.json',
          '/maps/sprites/light.png',
          '/maps/sprites/light@2x.json',
          '/maps/sprites/light@2x.png',
          '/maps/fonts/Noto%20Sans%20Regular/0-255.pbf',
          '/maps/fonts/Noto%20Sans%20Regular/1536-1791.pbf',
          '/maps/fonts/Noto%20Sans%20Regular/64256-64511.pbf',
          '/maps/fonts/Noto%20Sans%20Regular/64512-64767.pbf',
          '/maps/fonts/Noto%20Sans%20Regular/64768-65023.pbf',
          '/maps/fonts/Noto%20Sans%20Regular/65024-65279.pbf',
          '/maps/fonts/Noto%20Sans%20Medium/0-255.pbf',
          '/maps/fonts/Noto%20Sans%20Medium/1536-1791.pbf',
          '/maps/fonts/Noto%20Sans%20Medium/64256-64511.pbf',
          '/maps/fonts/Noto%20Sans%20Medium/64512-64767.pbf',
          '/maps/fonts/Noto%20Sans%20Medium/64768-65023.pbf',
          '/maps/fonts/Noto%20Sans%20Medium/65024-65279.pbf',
          '/maps/fonts/Noto%20Sans%20Italic/0-255.pbf',
          '/maps/fonts/Noto%20Sans%20Italic/1536-1791.pbf',
          '/maps/fonts/Noto%20Sans%20Italic/65024-65279.pbf',
        ];
        await Promise.all(
          coreAssets.map(async (assetUrl) => {
            const existing = await caches.match(assetUrl, { ignoreSearch: true });
            if (existing) return;
            const res = await fetch(assetUrl, { cache: 'default' });
            if (res.ok && res.status === 200) {
              await cache.put(assetUrl, res.clone());
            }
          })
        );
      } catch {
        // Offline or storage quota constrained; silently ignore warm-up failure
      }
    })();
  }

  async getBytes(offset: number, length: number, signal?: AbortSignal): Promise<RangeResponse> {
    // 1. Fast path: already loaded in memory from local Cache Storage
    if (this.cachedBuffer) {
      return {
        data: this.cachedBuffer.slice(offset, offset + length),
      };
    }

    // 2. Check Cache Storage first when offline or if already cached locally
    const cached = await this.tryLoadFromCacheStorage();
    if (cached) {
      return {
        data: cached.slice(offset, offset + length),
      };
    }

    // 3. Same-origin HTTP Range request (206 Partial Content)
    const end = offset + length - 1;
    const response = await fetch(this.url, {
      headers: {
        Range: `bytes=${offset}-${end}`,
      },
      signal,
    });

    if (response.status === 206) {
      const data = await response.arrayBuffer();
      return {
        data,
        etag: response.headers.get('ETag') ?? undefined,
        cacheControl: response.headers.get('Cache-Control') ?? undefined,
        expires: response.headers.get('Expires') ?? undefined,
      };
    }

    if (response.status === 200) {
      const fullBuf = await response.arrayBuffer();
      this.cachedBuffer = fullBuf;
      return {
        data: fullBuf.slice(offset, offset + length),
        etag: response.headers.get('ETag') ?? undefined,
      };
    }

    throw new Error(`HTTP ${response.status} while reading local PMTiles archive`);
  }
}

export interface LocalMapLoadResult {
  ok: true;
  style: StyleSpecification;
  pmtilesArchive: PMTiles;
  warmOfflineCache: () => void;
  bounds: { minLon: number; minLat: number; maxLon: number; maxLat: number };
  minZoom: number;
  maxZoom: number;
}

export interface LocalMapLoadError {
  ok: false;
  reasonAr: string;
}

/**
 * Validates that a MapLibre style JSON contains strictly local same-origin asset references
 * (no external tile servers, CDNs, remote sprites, or remote fonts).
 */
export function validateLocalStyleJson(style: unknown): style is StyleSpecification {
  if (!style || typeof style !== 'object') return false;
  const s = style as Record<string, unknown>;
  if (s.version !== 8 || !Array.isArray(s.layers) || s.layers.length === 0) return false;
  const serialized = JSON.stringify(s);
  if (/https?:\/\//i.test(serialized)) return false;
  return true;
}

/**
 * Resolves relative `/maps/...` paths in a local style object against `origin`
 * so MapLibre GL JS workers can fetch glyphs, sprites, and PMTiles locally.
 */
export function resolveLocalStyleUrls(
  style: StyleSpecification,
  origin: string
): StyleSpecification {
  const cleanOrigin = origin.replace(/\/$/, '');
  const clone = structuredClone(style) as StyleSpecification & {
    sprite?: string;
    glyphs?: string;
  };

  if (typeof clone.sprite === 'string' && clone.sprite.startsWith('/')) {
    clone.sprite = `${cleanOrigin}${clone.sprite}`;
  }
  if (typeof clone.glyphs === 'string' && clone.glyphs.startsWith('/')) {
    clone.glyphs = `${cleanOrigin}${clone.glyphs}`;
  }
  if (clone.sources) {
    for (const src of Object.values(clone.sources)) {
      if (src && 'url' in src && typeof src.url === 'string') {
        if (src.url.startsWith('pmtiles:///')) {
          const relPath = src.url.slice('pmtiles://'.length);
          src.url = `pmtiles://${cleanOrigin}${relPath}`;
        } else if (src.url.startsWith('/')) {
          src.url = `${cleanOrigin}${src.url}`;
        }
      }
    }
  }
  return clone;
}

/**
 * Loads and verifies both the local Basra PMTiles vector archive and the local MapLibre style.
 * Fails honestly if real geographic data is missing or corrupt — never fabricates fallback geometry.
 */
export async function loadAndVerifyLocalBasraMap(
  origin: string
): Promise<LocalMapLoadResult | LocalMapLoadError> {
  try {
    const cleanOrigin = origin.replace(/\/$/, '');
    const pmtilesUrl = `${cleanOrigin}${LOCAL_PMTILES_PATH}`;
    const styleUrl = `${cleanOrigin}${LOCAL_STYLE_PATH}`;

    // 1. Load style JSON (try Cache Storage fallback if offline)
    let styleRes: Response | undefined;
    try {
      styleRes = await fetch(styleUrl);
    } catch {
      if (typeof caches !== 'undefined') {
        styleRes = (await caches.match(LOCAL_STYLE_PATH, { ignoreSearch: true })) ?? undefined;
      }
    }

    if (!styleRes || !styleRes.ok) {
      return {
        ok: false,
        reasonAr: 'ملف نمط الخريطة المحلي غير متوفر حالياً. يبقى الدليل الطبي والبحث متاحين بالكامل.',
      };
    }

    const rawStyle = (await styleRes.json()) as unknown;
    if (!validateLocalStyleJson(rawStyle)) {
      return {
        ok: false,
        reasonAr: 'تعذر التحقق من سلامة ملف نمط الخريطة المحلي.',
      };
    }

    // 2. Initialize and verify real PMTiles geographic header for Basra
    const source = new OfflineCapablePMTilesSource(pmtilesUrl);
    const archive = new PMTiles(source);
    const header = await archive.getHeader();

    const coversBasra =
      header.tileType === TileType.Mvt &&
      header.maxZoom >= 12 &&
      header.minLon <= 47.6 &&
      header.maxLon >= 48.0 &&
      header.minLat <= 30.3 &&
      header.maxLat >= 30.7;

    if (!coversBasra) {
      return {
        ok: false,
        reasonAr: 'ملف الخريطة الجغرافية لمحافظة البصرة غير مكتمل أو لا يحتوي على بيانات البصرة.',
      };
    }

    return {
      ok: true,
      style: resolveLocalStyleUrls(rawStyle, cleanOrigin),
      pmtilesArchive: archive,
      warmOfflineCache: () => source.warmOfflineCache(),
      bounds: {
        minLon: header.minLon,
        minLat: header.minLat,
        maxLon: header.maxLon,
        maxLat: header.maxLat,
      },
      minZoom: header.minZoom,
      maxZoom: header.maxZoom,
    };
  } catch {
    return {
      ok: false,
      reasonAr:
        'تعذر تحميل بيانات الخريطة الجغرافية المحلية لمحافظة البصرة. يمكنك الاستمرار في تصفح الدليل الطبي والبحث والاتصال بشكل طبيعي.',
    };
  }
}

export interface MapLocationGroup {
  groupKey: string;
  locationQuality: 'exact' | 'approximate';
  lat: number;
  lng: number;
  titleAr: string;
  subtitleAr: string;
  areaId: string | null;
  primaryCategory: MainCategoryId;
  markerColor: string;
  records: EnrichedRecord[];
}

export interface DirectoryMapGeoJsonBundle {
  exactGeoJson: FeatureCollection<Point>;
  approxGeoJson: FeatureCollection<Point>;
  groupsByKey: Map<string, MapLocationGroup>;
}

/**
 * Converts directory records into two geographically honest GeoJSON Point collections:
 * 1. `exactGeoJson`: Verified landmark / custom coordinates grouped strictly at their real coordinate.
 * 2. `approxGeoJson`: Neighborhood-level approximate records grouped at the verified neighborhood center.
 * Records with `locationQuality === 'unavailable'` are excluded (never fabricated).
 */
export function buildDirectoryMapGeoJson(records: EnrichedRecord[]): DirectoryMapGeoJsonBundle {
  const exactBuckets = new Map<string, EnrichedRecord[]>();
  const approxBuckets = new Map<string, EnrichedRecord[]>();

  for (const rec of records) {
    const { lat, lng, locationQuality, areaId } = rec.metadata;
    if (locationQuality === 'unavailable' || typeof lat !== 'number' || typeof lng !== 'number') {
      continue;
    }

    if (locationQuality === 'exact') {
      const key = `exact:${lat.toFixed(5)},${lng.toFixed(5)}`;
      const list = exactBuckets.get(key) ?? [];
      list.push(rec);
      exactBuckets.set(key, list);
    } else {
      const key = `approx:${areaId ?? `${lat.toFixed(4)},${lng.toFixed(4)}`}`;
      const list = approxBuckets.get(key) ?? [];
      list.push(rec);
      approxBuckets.set(key, list);
    }
  }

  const groupsByKey = new Map<string, MapLocationGroup>();
  const exactFeatures: Feature<Point>[] = [];
  const approxFeatures: Feature<Point>[] = [];

  for (const [groupKey, groupRecs] of exactBuckets.entries()) {
    const first = groupRecs[0];
    const lat = first.metadata.lat!;
    const lng = first.metadata.lng!;
    const landmarkName = first.metadata.landmarkName;

    // Pick dominant category (prefer hospital if a hospital record exists at this landmark)
    const hospitalRec = groupRecs.find((r) => r.metadata.mainCategory === 'hospitals');
    const primaryRec = hospitalRec ?? first;
    const primaryCategory = primaryRec.metadata.mainCategory;
    const markerColor = CATEGORY_MAP.get(primaryCategory)?.markerColor ?? '#0D9488';

    const titleAr =
      groupRecs.length === 1
        ? first.name
        : landmarkName || first.metadata.areaNameAr || first.name;
    const subtitleAr =
      groupRecs.length === 1
        ? first.specialty
        : `موقع معلم طبي موثّق · ${groupRecs.length} سجل طبي`;

    groupsByKey.set(groupKey, {
      groupKey,
      locationQuality: 'exact',
      lat,
      lng,
      titleAr,
      subtitleAr,
      areaId: first.metadata.areaId,
      primaryCategory,
      markerColor,
      records: groupRecs,
    });

    exactFeatures.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [lng, lat],
      },
      properties: {
        groupKey,
        locationQuality: 'exact',
        count: groupRecs.length,
        primaryCategory,
        markerColor,
        iconId: `cat-${primaryCategory}`,
        titleAr,
        primaryRecordId: primaryRec.id,
      },
    });
  }

  for (const [groupKey, groupRecs] of approxBuckets.entries()) {
    const first = groupRecs[0];
    const areaId = first.metadata.areaId;
    const area = areaId ? AREA_BY_ID.get(areaId) : undefined;
    const lat = area ? area.center[0] : first.metadata.lat!;
    const lng = area ? area.center[1] : first.metadata.lng!;

    // Compute dominant category color when filtered or in neighborhood
    const catCounts = new Map<MainCategoryId, number>();
    for (const r of groupRecs) {
      catCounts.set(r.metadata.mainCategory, (catCounts.get(r.metadata.mainCategory) ?? 0) + 1);
    }
    let primaryCategory: MainCategoryId = first.metadata.mainCategory;
    let bestCount = -1;
    for (const [c, cnt] of catCounts.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        primaryCategory = c;
      }
    }
    const markerColor = CATEGORY_MAP.get(primaryCategory)?.markerColor ?? '#0D9488';
    const areaNameAr = area?.nameAr ?? first.metadata.areaNameAr ?? 'منطقة في البصرة';
    const districtAr = area?.districtAr ?? 'محافظة البصرة';

    groupsByKey.set(groupKey, {
      groupKey,
      locationQuality: 'approximate',
      lat,
      lng,
      titleAr: areaNameAr,
      subtitleAr: `موقع تقريبي على مستوى الحي · ${districtAr}`,
      areaId,
      primaryCategory,
      markerColor,
      records: groupRecs,
    });

    approxFeatures.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [lng, lat],
      },
      properties: {
        groupKey,
        locationQuality: 'approximate',
        areaId: areaId ?? '',
        areaNameAr,
        count: groupRecs.length,
        primaryCategory,
        markerColor,
        labelText: `${areaNameAr} (${groupRecs.length})`,
      },
    });
  }

  return {
    exactGeoJson: { type: 'FeatureCollection', features: exactFeatures },
    approxGeoJson: { type: 'FeatureCollection', features: approxFeatures },
    groupsByKey,
  };
}

/**
 * Draws a crisp, locally rendered high-DPI medical category marker icon on an HTML Canvas
 * for MapLibre GL JS `map.addImage(...)` with zero external image requests.
 */
export function createCategoryMarkerImage(
  color: string,
  symbolKind: MainCategoryId
): { width: number; height: number; data: Uint8Array } | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;

  // Soft outer shadow
  ctx.beginPath();
  ctx.arc(cx, cy + 2, 23, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(16, 42, 67, 0.22)';
  ctx.fill();

  // Outer crisp white + navy halo
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, 19, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#102A43';
  ctx.stroke();

  // Clean vector white medical glyph per category
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (symbolKind === 'hospitals' || symbolKind === 'centers') {
    // Medical Cross
    ctx.fillRect(cx - 3.2, cy - 9.5, 6.4, 19);
    ctx.fillRect(cx - 9.5, cy - 3.2, 19, 6.4);
  } else if (symbolKind === 'pharmacies') {
    // Capsule pill
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 4);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-9, -4.8, 18, 9.6, 4.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-9, -4.8, 9, 9.6, [4.8, 0, 0, 4.8]);
    ctx.fill();
    ctx.restore();
  } else if (symbolKind === 'labs') {
    // Flask triangle
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 3.5, cy - 9);
    ctx.lineTo(cx + 3.5, cy - 9);
    ctx.moveTo(cx - 2.5, cy - 9);
    ctx.lineTo(cx - 2.5, cy - 3);
    ctx.lineTo(cx - 8.5, cy + 7.5);
    ctx.lineTo(cx + 8.5, cy + 7.5);
    ctx.lineTo(cx + 2.5, cy - 3);
    ctx.lineTo(cx + 2.5, cy - 9);
    ctx.stroke();
  } else if (symbolKind === 'dental') {
    // Tooth silhouette
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - 6.5, cy - 6.5);
    ctx.quadraticCurveTo(cx, cy - 10, cx + 6.5, cy - 6.5);
    ctx.quadraticCurveTo(cx + 8, cy, cx + 4.5, cy + 8);
    ctx.lineTo(cx + 1.5, cy + 3);
    ctx.lineTo(cx - 1.5, cy + 3);
    ctx.lineTo(cx - 4.5, cy + 8);
    ctx.quadraticCurveTo(cx - 8, cy, cx - 6.5, cy - 6.5);
    ctx.stroke();
  } else if (symbolKind === 'radiology') {
    // Scan rings
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Stethoscope / Doctor dot + ring
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy - 4, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy + 9, 8.5, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }

  const imgData = ctx.getImageData(0, 0, size, size);
  return {
    width: size,
    height: size,
    data: new Uint8Array(imgData.data.buffer),
  };
}
