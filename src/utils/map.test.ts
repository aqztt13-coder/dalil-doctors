import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PMTiles, TileType, type RangeResponse, type Source } from 'pmtiles';
import { resolveBasraLocation, BASRA_AREAS } from '../data/basraGeo';
import {
  buildDirectoryMapGeoJson,
  resolveLocalStyleUrls,
  validateLocalStyleJson,
} from './offlineMap';
import type { EnrichedRecord } from '../types/directory';

class LocalFilePMTilesSource implements Source {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  getKey(): string {
    return this.filePath;
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const fd = fs.openSync(this.filePath, 'r');
    try {
      const buf = Buffer.alloc(length);
      const bytesRead = fs.readSync(fd, buf, 0, length, offset);
      const slice = buf.subarray(0, bytesRead);
      return {
        data: slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength),
      };
    } finally {
      fs.closeSync(fd);
    }
  }
}

function makeMockRecord(
  id: string,
  name: string,
  address: string,
  mainCategory: EnrichedRecord['metadata']['mainCategory'] = 'doctors'
): EnrichedRecord {
  const geo = resolveBasraLocation(id, name, address);
  const raw = {
    الاسم: name,
    التخصص: 'طب عام',
    العنوان: address,
    'رقم الهاتف': '07701234567',
  };
  return {
    id,
    rowIndex: 1,
    raw,
    originalRaw: raw,
    hasManagerOverride: false,
    name,
    specialty: 'طب عام',
    phoneRaw: '07701234567',
    address,
    notes: '',
    searchBlob: `${name} ${address}`,
    normalizedName: name,
    phoneDigitsBlob: '07701234567',
    metadata: {
      id,
      mainCategory,
      normalizedSpecialty: 'طب عام',
      originalSpecialty: 'طب عام',
      entityType: mainCategory === 'doctors' ? 'doctor' : 'facility',
      extractedPhones: ['07701234567'],
      hasValidPhone: true,
      areaId: geo.areaId,
      areaNameAr: geo.areaNameAr,
      lat: geo.lat,
      lng: geo.lng,
      locationQuality: geo.locationQuality,
      locationNoteAr: geo.locationNoteAr,
      landmarkName: geo.landmarkName,
    },
  };
}

test('bundled public/maps/basra.pmtiles is a real OpenStreetMap MVT archive covering Basra', async () => {
  const pmtilesPath = path.resolve(process.cwd(), 'public/maps/basra.pmtiles');
  assert.equal(fs.existsSync(pmtilesPath), true, 'basra.pmtiles must exist in public/maps/');

  const stat = fs.statSync(pmtilesPath);
  assert.ok(stat.size > 1_000_000, `basra.pmtiles must contain real map data (got ${stat.size} bytes)`);

  const archive = new PMTiles(new LocalFilePMTilesSource(pmtilesPath));
  const header = await archive.getHeader();

  assert.equal(header.tileType, TileType.Mvt, 'Tile type must be MVT vector tiles');
  assert.ok(header.maxZoom >= 14, `Expected maxZoom >= 14, got ${header.maxZoom}`);
  assert.ok(header.minLon <= 47.0 && header.maxLon >= 48.2, 'Longitude bounds must cover Basra Governorate');
  assert.ok(header.minLat <= 30.0 && header.maxLat >= 31.0, 'Latitude bounds must cover Basra Governorate');

  // Basra City tiles at zoom 12 (2592, 1683) and zoom 14 (10368, 6732) must have real MVT vector bytes
  const z12Tile = await archive.getZxy(12, 2592, 1683);
  assert.ok(z12Tile && z12Tile.data.byteLength > 10_000, 'Basra City z12 vector tile must be rich & non-empty');

  const z14Tile = await archive.getZxy(14, 10368, 6732);
  assert.ok(z14Tile && z14Tile.data.byteLength > 2_000, 'Basra City z14 street-level tile must be non-empty');
});

test('bundled local MapLibre style, glyphs, sprites, RTL plugin, and OSM attribution exist with zero external URLs', () => {
  const mapsDir = path.resolve(process.cwd(), 'public/maps');
  const styleRaw = fs.readFileSync(path.join(mapsDir, 'basra-style.json'), 'utf8');
  const styleJson = JSON.parse(styleRaw);

  assert.equal(validateLocalStyleJson(styleJson), true, 'basra-style.json must be valid and have zero external URLs');
  assert.equal(/https?:\/\//i.test(styleRaw), false, 'basra-style.json must never contain remote http(s) URLs');

  const resolved = resolveLocalStyleUrls(styleJson, 'http://localhost:3000');
  assert.equal(resolved.sprite, 'http://localhost:3000/maps/sprites/light');
  assert.equal(resolved.glyphs, 'http://localhost:3000/maps/fonts/{fontstack}/{range}.pbf');

  const requiredFiles = [
    'rtl-text-plugin.js',
    'maplibre-gl-worker.mjs',
    'attribution.txt',
    'sprites/light.json',
    'sprites/light.png',
    'sprites/light@2x.json',
    'sprites/light@2x.png',
    'fonts/Noto Sans Regular/0-255.pbf',
    'fonts/Noto Sans Regular/1536-1791.pbf',
    'fonts/Noto Sans Regular/65024-65279.pbf',
    'fonts/Noto Sans Medium/1536-1791.pbf',
    'fonts/Noto Sans Medium/65024-65279.pbf',
  ];

  for (const rel of requiredFiles) {
    const full = path.join(mapsDir, rel);
    assert.equal(fs.existsSync(full), true, `Missing required local map asset: public/maps/${rel}`);
    assert.ok(fs.statSync(full).size > 0, `Empty local map asset: public/maps/${rel}`);
  }
});

test('resolveBasraLocation uses deterministic verified centers with ZERO random scatter', () => {
  const recA = resolveBasraLocation('rec_1', 'د. أحمد كريم', 'البصرة - العشار - شارع الكويت');
  const recB = resolveBasraLocation('rec_999', 'د. زينب علي', 'العشار قرب سوق حنا الشيخ');

  assert.equal(recA.locationQuality, 'approximate');
  assert.equal(recB.locationQuality, 'approximate');
  assert.equal(recA.areaId, 'ashar');
  assert.equal(recB.areaId, 'ashar');

  const ashar = BASRA_AREAS.find((a) => a.id === 'ashar')!;
  assert.equal(recA.lat, ashar.center[0]);
  assert.equal(recA.lng, ashar.center[1]);
  assert.equal(recB.lat, ashar.center[0]);
  assert.equal(recB.lng, ashar.center[1]);

  // Verified hospital landmark returns exact coordinates
  const hosp = resolveBasraLocation('rec_h1', 'مستشفى الموسوي الأهلي', 'الجزائر - مستشفى الموسوي');
  assert.equal(hosp.locationQuality, 'exact');
  assert.equal(hosp.landmarkName, 'مستشفى الموسوي الأهلي');

  // Missing or generic addresses honestly return unavailable
  const generic = resolveBasraLocation('rec_g1', 'د. سامي', 'البصرة');
  assert.equal(generic.locationQuality, 'unavailable');
  assert.equal(generic.lat, null);
  assert.equal(generic.lng, null);
});

test('buildDirectoryMapGeoJson separates exact vs approximate markers cleanly and excludes unavailable records', () => {
  const records: EnrichedRecord[] = [
    makeMockRecord('r1', 'مستشفى الموسوي الأهلي', 'الجزائر - مستشفى الموسوي', 'hospitals'),
    makeMockRecord('r2', 'د. علي حسن', 'البصرة - العشار - شارع الوطن', 'doctors'),
    makeMockRecord('r3', 'صيدلية النور', 'العشار - شارع الكويت', 'pharmacies'),
    makeMockRecord('r4', 'خدمة تمريض منزلي', 'لا توجد عيادة - زيارات منزلية', 'doctors'),
  ];

  const bundle = buildDirectoryMapGeoJson(records);
  assert.equal(bundle.exactGeoJson.features.length, 1);
  assert.equal(bundle.approxGeoJson.features.length, 1);

  const asharFeature = bundle.approxGeoJson.features[0];
  assert.equal(asharFeature.properties?.count, 2);
  assert.equal(asharFeature.properties?.areaId, 'ashar');
  assert.equal(bundle.groupsByKey.size, 2);
});
