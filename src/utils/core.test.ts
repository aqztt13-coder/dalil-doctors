import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { DatasetBundle } from '../types/directory';
import { normalizeArabic, extractPhoneNumbers, resolveColumnKeys } from './arabic';
import { buildEnrichedRecords, classifyRecord, computeDirectoryStats } from './classifier';
import { filterAndSortRecords, DEFAULT_FILTERS, buildSearchSuggestions } from './search';
import { resolveBasraLocation } from '../data/basraGeo';
import { parseAndValidateCsvUpdate, validateBackupPayload } from './csvManager';

const bundledPath = path.resolve('src/data/bundledDataset.json');
const bundled = JSON.parse(fs.readFileSync(bundledPath, 'utf8')) as DatasetBundle;

test('bundled dataset preserves all 2345 records, exact original CSV column headers, and corrected Arabic text', () => {
  assert.equal(bundled.totalRecords, 2345);
  assert.equal(bundled.records.length, 2345);
  assert.equal(bundled.sourceFileName, 'الدليل_المصحح.csv');
  assert.ok(bundled.version.startsWith('2.0.0-'), `Expected 2.0.0- version, got ${bundled.version}`);
  assert.deepEqual(bundled.headers, ['اسم الطبيب', 'الاختصاص', 'رقم الهاتف\n', 'العنوان', 'الملاحظات']);
  const keys = resolveColumnKeys(bundled.headers);
  assert.equal(keys.nameKey, 'اسم الطبيب');
  assert.equal(keys.phoneKey, 'رقم الهاتف\n');

  // Verify representative Arabic corrections from الدليل_المصحح.csv are live in the bundled dataset
  const names = bundled.records.map((r) => r.raw['اسم الطبيب']);
  const addresses = bundled.records.map((r) => r.raw['العنوان']);
  assert.ok(names.includes('دكتورة سجى العلي'), 'Expected corrected doctor name دكتورة سجى العلي');
  assert.ok(names.includes('دكتور فراس فالح الحمداني'), 'Expected corrected doctor name دكتور فراس فالح الحمداني');
  assert.ok(addresses.some((a) => a.includes('مجمع الامل السكني')), 'Expected corrected address مجمع الامل السكني');
  assert.ok(addresses.some((a) => a.includes('تقاطع المشراق')), 'Expected corrected address تقاطع المشراق');

  // Verify empty fields are preserved without inventing missing data
  const emptyPhones = bundled.records.filter((r) => !r.raw['رقم الهاتف\n'].trim()).length;
  const emptyAddresses = bundled.records.filter((r) => !r.raw['العنوان'].trim()).length;
  const emptyNotes = bundled.records.filter((r) => !r.raw['الملاحظات'].trim()).length;
  assert.equal(emptyPhones, 96);
  assert.equal(emptyAddresses, 15);
  assert.equal(emptyNotes, 1381);
});

test('Arabic normalization unifies common Arabic letter variants and digits', () => {
  assert.equal(normalizeArabic('أبو الخصيب'), normalizeArabic('ابو الخصيب'));
  assert.equal(normalizeArabic('الباطنية والقلبية'), normalizeArabic('الباطنيه والقلبيه'));
  assert.equal(normalizeArabic('مستشفى الموسوي'), normalizeArabic('مستشفي الموسوي'));
  assert.equal(normalizeArabic('٠٧٧٠٩٠٥٤٤٤٩'), '07709054449');
});

test('multi-line phone extraction parses Iraqi numbers and safely handles non-numeric notes', () => {
  assert.deepEqual(extractPhoneNumbers('07709054449\n07739884449'), ['07709054449', '07739884449']);
  assert.deepEqual(extractPhoneNumbers('الحجز\nحضوري'), []);
  assert.deepEqual(extractPhoneNumbers('للحجز\n6631\n07837314105'), ['6631', '07837314105']);
  assert.deepEqual(extractPhoneNumbers('788817177'), ['788817177']);
});

test('rule-based classifier assigns accurate hierarchical categories without mutating raw records', () => {
  const { records } = buildEnrichedRecords(bundled.records, bundled.headers);
  const stats = computeDirectoryStats(records);

  assert.equal(stats.totalRecords, 2345);
  assert.ok(stats.doctorsCount > 1000, 'Should classify over 1000 doctors');
  assert.ok(stats.facilitiesCount > 400, 'Should classify over 400 medical facilities');
  assert.equal(stats.categoryCounts.pharmacies, 75);
  assert.ok(stats.categoryCounts.labs >= 100);
  assert.ok(stats.categoryCounts.hospitals >= 15);
  assert.ok(stats.categoryCounts.dental >= 500);
  assert.ok(stats.categoryCounts.radiology >= 100);
  assert.equal(stats.specialtiesCount, 71);

  // Uncertain record must fall back to unclassified rather than inventing a specialty
  const uncertain = classifyRecord('اسم غير واضح', '', '');
  assert.equal(uncertain.mainCategory, 'unclassified');
});

test('Basra local geocoder distinguishes exact hospital landmarks, approximate neighborhoods, and unavailable locations', () => {
  const exact = resolveBasraLocation('id1', 'مستشفى الموسوي الأهلي', 'الجزائر - عيادات مستشفى الموسوي الأهلي');
  assert.equal(exact.locationQuality, 'exact');
  assert.ok(exact.lat !== null && exact.lng !== null);

  const approx = resolveBasraLocation('id2', 'دكتور فلان', '- الزبير الرشيدية - قرب صيدلية سما الزبير');
  assert.equal(approx.locationQuality, 'approximate');
  assert.equal(approx.areaId, 'zubair');

  const noClinic = resolveBasraLocation('id3', 'دكتور فلان', 'لاتوجد عيادة حاليا');
  assert.equal(noClinic.locationQuality, 'unavailable');
  assert.equal(noClinic.lat, null);

  const genericBasra = resolveBasraLocation('id4', 'صيدلية', 'البصرة');
  assert.equal(genericBasra.locationQuality, 'unavailable');
  assert.equal(genericBasra.lat, null);
});

test('search and filters work quickly across all 2345 records including phone and Arabic variant queries', () => {
  const { records } = buildEnrichedRecords(bundled.records, bundled.headers);

  const t0 = performance.now();
  const resHeart = filterAndSortRecords(records, { ...DEFAULT_FILTERS, query: 'القلبيه' });
  const elapsed = performance.now() - t0;
  assert.ok(resHeart.length > 100, 'Should find cardiology/internal medicine records');
  assert.ok(elapsed < 100, `Search should be fast, took ${elapsed}ms`);

  const resPhone = filterAndSortRecords(records, { ...DEFAULT_FILTERS, query: '07730412525' });
  assert.equal(resPhone.length, 1);
  assert.ok(resPhone[0].name.includes('افتخار'));

  const resCombined = filterAndSortRecords(records, {
    ...DEFAULT_FILTERS,
    category: 'pharmacies',
    areaId: 'breiha',
  });
  assert.ok(resCombined.length > 5);
  assert.ok(resCombined.every((r) => r.metadata.mainCategory === 'pharmacies' && r.metadata.areaId === 'breiha'));

  const suggestions = buildSearchSuggestions(records, 'الزبير');
  assert.ok(suggestions.length > 0);
});

test('CSV import validator computes added/modified/removed diff and rejects malformed backup JSON', () => {
  const sampleCsv =
    'اسم الطبيب,الاختصاص,"رقم الهاتف\n",العنوان,الملاحظات\r\n' +
    'دكتورة افتخار إبراهيم يوسف,الباطنية والصدرية والقلبية,07730412525,- الزبير الرشيدية - قرب صيدلية سما الزبير - مجمع سما الزبير الطبي,الجمعة عطلة العيادة .. تداوم في مستشفى الزبير العام\r\n' +
    'دكتور تجريبي جديد,القلبية,07700000000,العشار - قرب سوق الذهب,ملاحظة\r\n';

  const diff = parseAndValidateCsvUpdate(sampleCsv, 'update.csv', bundled.records.slice(0, 3), bundled.headers);
  assert.equal(diff.valid, true);
  assert.equal(diff.unchangedCount, 1);
  assert.equal(diff.added.length, 1);
  assert.equal(diff.removed.length, 2);

  const badBackup = validateBackupPayload('{invalid json');
  assert.equal(badBackup.valid, false);
});
