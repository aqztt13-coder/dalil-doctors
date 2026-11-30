import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { DatasetBundle, RecordOverride } from '../types/directory';
import {
  buildWhatsAppBookingMessage,
  buildWhatsAppBookingUrl,
  extractValidWhatsAppNumbers,
  normalizeIraqiMobileForWhatsApp,
} from './whatsapp';
import {
  assertManagerAuthorized,
  clearManagerSession,
  createManagerAuthRecord,
  startManagerSession,
  UnauthorizedManagerActionError,
  verifyManagerPassword,
} from './managerAuth';
import { buildEnrichedRecords } from './classifier';
import {
  parseAndValidateCsvUpdate,
  resolveCsvUpdateOverrides,
  validateBackupPayload,
} from './csvManager';
import { buildSearchSuggestions, DEFAULT_FILTERS, filterAndSortRecords } from './search';
import { buildGoogleMapsLocationLink } from './googleMaps';

const bundledPath = path.resolve('src/data/bundledDataset.json');
const bundled = JSON.parse(fs.readFileSync(bundledPath, 'utf8')) as DatasetBundle;

test('WhatsApp Iraqi mobile validator normalizes valid local, Arabic-Indic, +964, and 00964 mobile numbers', () => {
  assert.equal(normalizeIraqiMobileForWhatsApp('07709054449')?.international, '9647709054449');
  assert.equal(normalizeIraqiMobileForWhatsApp('٠٧٧٣ ٠٤١ ٢٥٢٥')?.international, '9647730412525');
  assert.equal(normalizeIraqiMobileForWhatsApp('+964 780-123-4567')?.international, '9647801234567');
  assert.equal(normalizeIraqiMobileForWhatsApp('009647715004466')?.international, '9647715004466');
  assert.equal(normalizeIraqiMobileForWhatsApp('+964 (0770) 123 4567')?.international, '9647701234567');
  assert.equal(normalizeIraqiMobileForWhatsApp('9647501234567')?.international, '9647501234567');
});

test('WhatsApp Iraqi mobile validator strictly rejects landlines, shortcodes, incomplete numbers, and text', () => {
  assert.equal(normalizeIraqiMobileForWhatsApp('040123456'), null);
  assert.equal(normalizeIraqiMobileForWhatsApp('6631'), null);
  assert.equal(normalizeIraqiMobileForWhatsApp('7027'), null);
  assert.equal(normalizeIraqiMobileForWhatsApp('788817177'), null); // 9 digits, missing digits — never guess
  assert.equal(normalizeIraqiMobileForWhatsApp('077012345'), null); // incomplete
  assert.equal(normalizeIraqiMobileForWhatsApp('الحجز حضوري'), null);
  assert.equal(normalizeIraqiMobileForWhatsApp(''), null);

  // Multiple numbers in same record filter out invalid/shortcode numbers and keep valid mobiles
  const multi = extractValidWhatsAppNumbers(['6631', '07837314105', '07709054449', '+9647709054449']);
  assert.deepEqual(
    multi.map((p) => p.international),
    ['9647837314105', '9647709054449']
  );
});

test('WhatsApp booking message uses exact requested Arabic wording asking about appointment queue number', () => {
  const msg = buildWhatsAppBookingMessage('علي محمد');
  assert.equal(msg, 'السلام عليكم اريد حجز بإسم (علي محمد) ويا رقم واصل حالياً؟');

  const built = buildWhatsAppBookingUrl('07730412525', '  علي محمد  ');
  assert.ok(built);
  assert.equal(built.phone.international, '9647730412525');
  assert.equal(built.message, 'السلام عليكم اريد حجز بإسم (علي محمد) ويا رقم واصل حالياً؟');
  assert.equal(
    built.url,
    `https://wa.me/9647730412525?text=${encodeURIComponent(
      'السلام عليكم اريد حجز بإسم (علي محمد) ويا رقم واصل حالياً؟'
    )}`
  );

  // Rejects empty patient name or invalid phone
  assert.equal(buildWhatsAppBookingUrl('07730412525', '   '), null);
  assert.equal(buildWhatsAppBookingUrl('6631', 'علي محمد'), null);
});

test('Manager PBKDF2 authentication hashes with unique random salts and enforces session guards', async () => {
  clearManagerSession();
  const auth1 = await createManagerAuthRecord('BasraSecure#2026', 'مدير البصرة');
  const auth2 = await createManagerAuthRecord('BasraSecure#2026', 'مدير البصرة');

  assert.notEqual(auth1.salt, auth2.salt, 'Each password hash must use an individual random salt');
  assert.notEqual(auth1.passwordHash, auth2.passwordHash);
  assert.equal(auth1.passwordHash.includes('BasraSecure'), false);

  assert.equal(await verifyManagerPassword('BasraSecure#2026', auth1), true);
  assert.equal(await verifyManagerPassword('WrongPassword123', auth1), false);

  // Unauthorized access must throw
  assert.throws(() => assertManagerAuthorized(null), UnauthorizedManagerActionError);
  assert.throws(() => assertManagerAuthorized('fake-token'), UnauthorizedManagerActionError);

  // Active session authorizes cleanly and locks after logout or expiry
  const session = startManagerSession(auth1, 60_000);
  const authorized = assertManagerAuthorized(session.token);
  assert.equal(authorized.managerName, 'مدير البصرة');

  clearManagerSession();
  assert.throws(() => assertManagerAuthorized(session.token), UnauthorizedManagerActionError);
});

test('Record overrides dynamically merge without mutating original CSV records and immediately update search & classification', () => {
  const target = bundled.records[0];
  const origName = target.raw['اسم الطبيب'];
  const origPhone = target.raw['رقم الهاتف\n'];

  const overrides: Record<string, RecordOverride> = {
    [target.id]: {
      recordId: target.id,
      fields: {
        'اسم الطبيب': 'دكتورة افتخار المعدلة اختبارياً',
        'رقم الهاتف\n': '07701112233\n07809998877',
      },
      updatedAt: new Date().toISOString(),
      managerId: 'manager-1',
      managerName: 'مدير الدليل',
    },
  };

  const { records } = buildEnrichedRecords(bundled.records.slice(0, 10), bundled.headers, {}, overrides);
  const updated = records[0];

  // Effective values updated
  assert.equal(updated.name, 'دكتورة افتخار المعدلة اختبارياً');
  assert.deepEqual(updated.metadata.extractedPhones, ['07701112233', '07809998877']);
  assert.equal(updated.hasManagerOverride, true);

  // Original CSV record completely untouched
  assert.equal(target.raw['اسم الطبيب'], origName);
  assert.equal(target.raw['رقم الهاتف\n'], origPhone);
  assert.equal(updated.originalRaw['اسم الطبيب'], origName);

  // Search immediately finds updated values
  const foundByNewName = filterAndSortRecords(records, { ...DEFAULT_FILTERS, query: 'المعدلة اختباريا' });
  assert.equal(foundByNewName.length, 1);
  assert.equal(foundByNewName[0].id, target.id);

  const foundByNewPhone = filterAndSortRecords(records, { ...DEFAULT_FILTERS, query: '07809998877' });
  assert.equal(foundByNewPhone.length, 1);
  assert.equal(foundByNewPhone[0].id, target.id);
});

test('CSV update detects field conflicts against local manager overrides and resolves per manager choice', () => {
  const firstTwo = bundled.records.slice(0, 2);
  const rec0 = firstTwo[0];

  const existingOverrides: Record<string, RecordOverride> = {
    [rec0.id]: {
      recordId: rec0.id,
      fields: {
        'رقم الهاتف\n': '07701112222',
        'الملاحظات': 'تعديل محلي محفوظ',
      },
      updatedAt: '2026-11-28T00:00:00.000Z',
      managerId: 'manager-1',
      managerName: 'المدير',
    },
  };

  // Incoming CSV modifies rec0 phone to a DIFFERENT value (conflict!) while leaving notes unchanged (no conflict!)
  const incomingCsv =
    'اسم الطبيب,الاختصاص,"رقم الهاتف\n",العنوان,الملاحظات\r\n' +
    `${rec0.raw['اسم الطبيب']},${rec0.raw['الاختصاص']},07799998888,"${rec0.raw['العنوان']}","${rec0.raw['الملاحظات']}"\r\n` +
    `${firstTwo[1].raw['اسم الطبيب']},${firstTwo[1].raw['الاختصاص']},${firstTwo[1].raw['رقم الهاتف\n']},"${firstTwo[1].raw['العنوان']}","${firstTwo[1].raw['الملاحظات']}"\r\n`;

  const diff = parseAndValidateCsvUpdate(
    incomingCsv,
    'updated.csv',
    firstTwo,
    bundled.headers,
    existingOverrides
  );

  assert.equal(diff.valid, true);
  assert.equal(diff.conflicts.length, 1);
  assert.equal(diff.conflicts[0].recordId, rec0.id);
  assert.equal(diff.conflicts[0].header, 'رقم الهاتف\n');
  assert.equal(diff.conflicts[0].localOverrideValue, '07701112222');
  assert.equal(diff.conflicts[0].incomingCsvValue, '07799998888');

  // Case A: Keep local manager edit
  const keepLocal = resolveCsvUpdateOverrides(
    diff.incomingBundle!,
    existingOverrides,
    diff.conflicts,
    { [diff.conflicts[0].id]: 'keep-local' },
    'manager-1',
    'المدير'
  );
  assert.equal(keepLocal.nextOverrides[rec0.id].fields['رقم الهاتف\n'], '07701112222');
  assert.equal(keepLocal.nextOverrides[rec0.id].fields['الملاحظات'], 'تعديل محلي محفوظ');

  // Case B: Accept incoming CSV phone while preserving non-conflicting notes override
  const acceptCsv = resolveCsvUpdateOverrides(
    diff.incomingBundle!,
    existingOverrides,
    diff.conflicts,
    { [diff.conflicts[0].id]: 'accept-csv' },
    'manager-1',
    'المدير'
  );
  assert.equal(acceptCsv.nextOverrides[rec0.id].fields['رقم الهاتف\n'], undefined);
  assert.equal(acceptCsv.nextOverrides[rec0.id].fields['الملاحظات'], 'تعديل محلي محفوظ');
  assert.equal(acceptCsv.resolutionHistory.length, 1);
});

test('Backup payload validation preserves recordOverrides and editHistory cleanly', () => {
  const sampleBackup = JSON.stringify({
    schemaVersion: 2,
    exportedAt: '2026-11-28T00:00:00.000Z',
    appName: 'دليل عيادات البصرة',
    datasetMeta: {
      version: '1.0.0',
      checksum: 'abc',
      sourceFileName: 'test.csv',
      headers: bundled.headers,
      totalRecords: 1,
    },
    rawRecords: [bundled.records[0]],
    favorites: [{ id: bundled.records[0].id, addedAt: 1 }],
    recentlyViewed: [],
    recentSearches: [],
    settings: { fontScale: 'normal', customGeoOverrides: {} },
    recordOverrides: [
      {
        recordId: bundled.records[0].id,
        fields: { 'الملاحظات': 'ملاحظة معدلة' },
        updatedAt: '2026-11-28T00:00:00.000Z',
        managerId: 'manager-1',
        managerName: 'المدير',
      },
    ],
    editHistory: [
      {
        id: 'hist_1',
        recordId: bundled.records[0].id,
        recordNameSnapshot: bundled.records[0].raw['اسم الطبيب'],
        previousValues: { 'الملاحظات': '' },
        newValues: { 'الملاحظات': 'ملاحظة معدلة' },
        editedAt: '2026-11-28T00:00:00.000Z',
        managerId: 'manager-1',
        managerName: 'المدير',
        actionType: 'edit',
      },
    ],
  });

  const validated = validateBackupPayload(sampleBackup);
  assert.equal(validated.valid, true);
  assert.equal(validated.payload?.recordOverrides?.length, 1);
  assert.equal(validated.payload?.editHistory?.length, 1);
});

test('Google Maps link builder uses exact coordinates when available, falls back to clinic address, and never fabricates unavailable locations', () => {
  // 1. Exact coordinates take direct priority
  const exactLink = buildGoogleMapsLocationLink({
    address: 'الجزائر - عيادات مستشفى الموسوي الأهلي',
    metadata: {
      id: 'r1',
      mainCategory: 'doctors',
      entityType: 'doctor',
      normalizedSpecialty: 'الباطنية',
      originalSpecialty: 'الباطنية',
      extractedPhones: [],
      hasValidPhone: false,
      areaId: 'jazair',
      areaNameAr: 'الجزائر',
      locationQuality: 'exact',
      locationNoteAr: '',
      lat: 30.5092,
      lng: 47.8124,
    },
  });
  assert.ok(exactLink);
  assert.equal(exactLink.mode, 'coordinates');
  assert.equal(
    exactLink.url,
    'https://www.google.com/maps/search/?api=1&query=30.509200%2C47.812400'
  );

  // 2. Clinic address without exact coordinates generates Basra, Iraq search link
  const addressLink = buildGoogleMapsLocationLink({
    address: '- الزبير الرشيدية - قرب صيدلية سما الزبير',
    metadata: {
      id: 'r2',
      mainCategory: 'doctors',
      entityType: 'doctor',
      normalizedSpecialty: 'الباطنية',
      originalSpecialty: 'الباطنية',
      extractedPhones: [],
      hasValidPhone: false,
      areaId: 'zubair',
      areaNameAr: 'الزبير',
      locationQuality: 'approximate',
      locationNoteAr: '',
      lat: 30.3892,
      lng: 47.7018,
    },
  });
  assert.ok(addressLink);
  assert.equal(addressLink.mode, 'address');
  assert.ok(addressLink.url.startsWith('https://www.google.com/maps/search/?api=1&query='));
  assert.ok(decodeURIComponent(addressLink.url).includes('الزبير الرشيدية'));
  assert.ok(decodeURIComponent(addressLink.url).includes('البصرة'));

  // 3. Unavailable location ("لاتوجد عيادة حاليا" or bare city name) returns null
  const noClinicLink = buildGoogleMapsLocationLink({
    address: 'لاتوجد عيادة حاليا',
    metadata: {
      id: 'r3',
      mainCategory: 'doctors',
      entityType: 'doctor',
      normalizedSpecialty: 'الباطنية',
      originalSpecialty: 'الباطنية',
      extractedPhones: [],
      hasValidPhone: false,
      areaId: null,
      areaNameAr: null,
      locationQuality: 'unavailable',
      locationNoteAr: '',
      lat: null,
      lng: null,
    },
  });
  assert.equal(noClinicLink, null);

  const genericCityOnly = buildGoogleMapsLocationLink({
    address: 'البصرة',
    metadata: {
      id: 'r4',
      mainCategory: 'pharmacies',
      entityType: 'facility',
      normalizedSpecialty: 'الصيدليات',
      originalSpecialty: 'الصيدليات',
      extractedPhones: [],
      hasValidPhone: false,
      areaId: null,
      areaNameAr: null,
      locationQuality: 'unavailable',
      locationNoteAr: '',
      lat: null,
      lng: null,
    },
  });
  assert.equal(genericCityOnly, null);
});

test('Doctor autocomplete prioritizes partial Arabic name matches, handles prefixes, and disambiguates identical doctor names by unique ID and clinic location', () => {
  const { records } = buildEnrichedRecords(bundled.records, bundled.headers);

  // Partial doctor name with optional title prefix ("د. فراس فالح")
  const suggestions = buildSearchSuggestions(records, 'د. فراس فالح');
  const firasMatches = suggestions.filter(
    (s) => s.type === 'record' && s.label.includes('فراس فالح الحمداني')
  );
  assert.equal(firasMatches.length, 2, 'Should list both doctors sharing the name فراس فالح الحمداني');
  assert.ok(firasMatches[0].recordId && firasMatches[1].recordId);
  assert.notEqual(
    firasMatches[0].recordId,
    firasMatches[1].recordId,
    'Identical doctor names must carry distinct unique record IDs'
  );
  assert.notEqual(
    firasMatches[0].sublabel,
    firasMatches[1].sublabel,
    'Identical doctor names must display distinct clinic locations to distinguish them'
  );
  // Doctor matches should appear at the very top when searching a doctor name
  assert.equal(suggestions[0].type, 'record');

  // Compound Arabic name space resilience ("عبدالله" vs "عبد الله")
  const spaceA = buildSearchSuggestions(records, 'عبدالله');
  const spaceB = buildSearchSuggestions(records, 'عبد الله');
  assert.ok(spaceA.some((s) => s.type === 'record'), 'Should match عبدالله');
  assert.ok(spaceB.some((s) => s.type === 'record'), 'Should match عبد الله');
});
