import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIdRemapForBundledUpgrade,
  parseAndValidateCsvUpdate,
  validateBackupPayload,
} from './csvManager';
import { DEFAULT_SETTINGS, mergeWithDefaultSettings } from './settingsDefaults';
import { buildDirectWhatsAppChatUrl, buildInstagramProfileUrl } from './whatsapp';
import {
  assertManagerAuthorized,
  clearManagerSession,
  configureManagerSessionTimeout,
  createManagerAuthRecord,
  getActiveManagerSessionInfo,
  getConfiguredManagerSessionTimeoutMs,
  startManagerSession,
  updateActiveManagerDisplayName,
} from './managerAuth';
import { buildEnrichedRecords, computeDirectoryStats, getOrderedVisibleCategories } from './classifier';
import type { RawDirectoryRecord, RecordOverride } from '../types/directory';

const ORIG_HEADERS = ['اسم الطبيب', 'الاختصاص', 'رقم الهاتف', 'العنوان', 'الملاحظات'];

function makeRecord(
  rowIndex: number,
  name: string,
  spec: string,
  phone: string,
  addr: string,
  notes = ''
): RawDirectoryRecord {
  return {
    id: `row-${rowIndex}`,
    rowIndex,
    raw: {
      'اسم الطبيب': name,
      'الاختصاص': spec,
      'رقم الهاتف': phone,
      'العنوان': addr,
      'الملاحظات': notes,
    },
  };
}

test('parseAndValidateCsvUpdate preserves original CSV headers/order, detects invalid rows, duplicates without merging, and empty stats', () => {
  const existingRecords: RawDirectoryRecord[] = [
    makeRecord(1, 'د. أحمد كريم', 'باطنية', '07701234567', 'البصرة - العشار', ''),
    makeRecord(2, 'د. سارة علي', 'أطفال', '07801112233', 'البصرة - الجزائر', 'صباحي'),
  ];

  const csvText = [
    ORIG_HEADERS.join(','),
    'د. أحمد كريم,باطنية,07701234567,البصرة - العشار,',
    'د. أحمد كريم,باطنية,07701234567,البصرة - العشار,', // duplicate without auto-merging
    ',جلدية,07719998877,البصرة - البراضعية,', // invalid row (missing name)
    'د. محمد حسن,عيون,07705556677,البصرة - المعقل,مسائي فقط', // newly added row
  ].join('\n');

  const result = parseAndValidateCsvUpdate(
    csvText,
    'updated_basra.csv',
    existingRecords,
    ORIG_HEADERS
  );
  assert.equal(result.valid, true);
  assert.ok(result.incomingBundle);

  // Strictly preserve headers & exact order
  assert.deepEqual(result.headers, ORIG_HEADERS);
  assert.equal(result.headersMatchExact, true);

  // All 4 rows preserved (no auto-merging of duplicates, no silent dropping)
  assert.equal(result.incomingBundle.records.length, 4);
  assert.equal(result.previewRows.length, 4);

  // Duplicate group detected
  assert.equal(result.duplicateGroups.length, 1);
  assert.equal(result.duplicateGroups[0].rowNumbers.length, 2);

  // Invalid row detected
  assert.equal(result.invalidRows.length, 1);
  assert.equal(result.invalidRows[0].rowNumber, 3);

  // Empty field statistics computed accurately
  const notesStat = result.emptyFieldStats.find((s) => s.header === 'الملاحظات');
  assert.ok(notesStat);
  assert.equal(notesStat.emptyCount, 3);

  // Diff vs existing dataset
  assert.equal(result.removed.length, 1); // د. سارة علي removed
  assert.ok(result.added.length >= 1);
});

test('parseAndValidateCsvUpdate flags header mismatch and manager override conflicts cleanly', () => {
  const existingRecords: RawDirectoryRecord[] = [
    makeRecord(1, 'د. علي حسين', 'قلبية', '07701234567', 'العشار', ''),
  ];

  const overrides: Record<string, RecordOverride> = {
    'row-1': {
      recordId: 'row-1',
      fields: { 'رقم الهاتف': '07709999999' },
      updatedAt: '2026-01-01T00:00:00.000Z',
      managerId: 'manager-1',
      managerName: 'المدير',
    },
  };

  // Same headers in swapped order should set headersMatchExact = false
  const swappedCsv = [
    ['الاختصاص', 'اسم الطبيب', 'رقم الهاتف', 'العنوان', 'الملاحظات'].join(','),
    'قلبية,د. علي حسين,07708888888,العشار,',
  ].join('\n');

  const res = parseAndValidateCsvUpdate(
    swappedCsv,
    'swapped.csv',
    existingRecords,
    ORIG_HEADERS,
    overrides
  );
  assert.equal(res.valid, true);
  assert.equal(res.headersMatchExact, false);
  assert.equal(res.conflicts.length, 1);
  assert.equal(res.conflicts[0].recordId, 'row-1');
  assert.equal(res.conflicts[0].header, 'رقم الهاتف');
  assert.equal(res.conflicts[0].localOverrideValue, '07709999999');
  assert.equal(res.conflicts[0].incomingCsvValue, '07708888888');
});

test('mergeWithDefaultSettings safely migrates legacy v1/v2 settings and rejects out-of-range values', () => {
  const legacyMerged = mergeWithDefaultSettings({
    fontScale: 'large',
    customGeoOverrides: {
      'row-1': { recordId: 'row-1', lat: 30.51, lng: 47.82, areaNameAr: 'العشار' },
    },
  });

  assert.equal(legacyMerged.fontScale, 'large');
  assert.equal(legacyMerged.appearance.fontScale, 'large');
  assert.equal(legacyMerged.appearance.theme, 'light');
  assert.equal(legacyMerged.general.appName, DEFAULT_SETTINGS.general.appName);
  assert.equal(legacyMerged.customGeoOverrides['row-1'].lat, 30.51);

  const sanitized = mergeWithDefaultSettings({
    map: {
      ...DEFAULT_SETTINGS.map,
      defaultZoom: 99,
    },
    security: {
      sessionTimeoutMinutes: 9999,
    },
  });
  assert.equal(sanitized.map.defaultZoom, DEFAULT_SETTINGS.map.defaultZoom);
  assert.equal(sanitized.security.sessionTimeoutMinutes, DEFAULT_SETTINGS.security.sessionTimeoutMinutes);
});

test('manager session enforces configurable auto-lock timeout, display name update, and strict token checks', async () => {
  configureManagerSessionTimeout(15);
  assert.equal(getConfiguredManagerSessionTimeoutMs(), 15 * 60 * 1000);

  // Reject missing or invalid token
  assert.throws(() => assertManagerAuthorized(undefined), /تسجيل الدخول/);
  assert.throws(() => assertManagerAuthorized('fake-token'), /تسجيل الدخول/);

  const authRecord = await createManagerAuthRecord('BasraAdmin#2026', 'مدير البصرة');
  const session = startManagerSession(authRecord);
  assert.equal(assertManagerAuthorized(session.token).managerName, 'مدير البصرة');

  updateActiveManagerDisplayName('إدارة الدليل الطبي');
  assert.equal(getActiveManagerSessionInfo()?.managerName, 'إدارة الدليل الطبي');

  clearManagerSession();
  assert.equal(getActiveManagerSessionInfo(), null);
  assert.throws(() => assertManagerAuthorized(session.token), /تسجيل الدخول/);

  // Restore default 20m timeout
  configureManagerSessionTimeout(20);
});

test('validateBackupPayload rejects malformed JSON, merges legacy settings, and never exposes managerAuth secrets', () => {
  const bad = validateBackupPayload('{ not valid json');
  assert.equal(bad.valid, false);

  const validPayload = JSON.stringify({
    schemaVersion: 3,
    exportedAt: '2026-11-28T00:00:00.000Z',
    appName: 'دليل عيادات البصرة',
    datasetMeta: {
      key: 'active',
      version: 'v2',
      checksum: 'abc123',
      sourceFileName: 'doctors_ai_studio.csv',
      importedAt: '2026-11-28T00:00:00.000Z',
      totalRecords: 1,
      headers: ORIG_HEADERS,
      sourceType: 'bundled',
    },
    rawRecords: [makeRecord(1, 'د. سليم', 'باطنية', '07701234567', 'العشار')],
    favorites: ['row-1'],
    recentlyViewed: [],
    recentSearches: [],
    settings: { fontScale: 'large' },
    recordOverrides: [],
    editHistory: [],
    // Malicious or accidental secret field in external JSON must never be included in validated backup payload
    managerAuth: { passwordHash: 'secret', salt: 'secret' },
  });

  const parsed = validateBackupPayload(validPayload);
  assert.equal(parsed.valid, true);
  assert.ok(parsed.payload);

  assert.equal(parsed.payload.rawRecords.length, 1);
  assert.equal(parsed.payload.settings.appearance.fontScale, 'large');
  assert.equal('managerAuth' in (parsed.payload as unknown as Record<string, unknown>), false);
});

test('getOrderedVisibleCategories honors custom ordering and visibility toggles', () => {
  const records = [
    makeRecord(1, 'د. أحمد', 'باطنية', '07701234567', 'العشار'),
    makeRecord(2, 'صيدلية النور', 'صيدلية', '07701234568', 'الجزائر'),
    makeRecord(3, 'مختبر الشفاء', 'مختبر تحليلات', '07701234569', 'البراضعية'),
  ];
  const { records: enriched } = buildEnrichedRecords(records, ORIG_HEADERS);
  const stats = computeDirectoryStats(enriched);

  const ordered = getOrderedVisibleCategories(
    stats,
    ['pharmacies', 'labs', 'doctors'],
    ['labs']
  );

  assert.equal(ordered[0].id, 'pharmacies');
  assert.equal(ordered.some((c) => c.id === 'labs'), false);
  assert.equal(ordered.some((c) => c.id === 'doctors'), true);
});

test('buildIdRemapForBundledUpgrade maps spelling-corrected records cleanly without breaking unchanged rows', () => {
  const prev = [
    { ...makeRecord(1, 'دكتور احمد الكنعاتي', 'باطنية', '07701234567', 'العشار'), id: 'rec_0001_oldhash' },
    { ...makeRecord(2, 'دكتورة سارة علي', 'أطفال', '07801112233', 'الجزائر'), id: 'rec_0002_samehash' },
  ];
  const next = [
    { ...makeRecord(1, 'دكتور احمد الكنعاني', 'باطنية', '07701234567', 'العشار'), id: 'rec_0001_newhash' },
    { ...makeRecord(2, 'دكتورة سارة علي', 'أطفال', '07801112233', 'الجزائر'), id: 'rec_0002_samehash' },
  ];

  const remap = buildIdRemapForBundledUpgrade(prev, ORIG_HEADERS, next, ORIG_HEADERS);
  assert.equal(remap.size, 1);
  assert.equal(remap.get('rec_0001_oldhash'), 'rec_0001_newhash');
  assert.equal(remap.has('rec_0002_samehash'), false);
});

test('About defaults and legacy migration include appreciation note and direct WhatsApp/Instagram contact links', () => {
  assert.equal(DEFAULT_SETTINGS.general.appreciationText, 'شكر خاص للمهندس علي عواد حسن .');
  assert.equal(DEFAULT_SETTINGS.general.contactWhatsApp, '07703476960');
  assert.equal(DEFAULT_SETTINGS.general.contactInstagram, 'e.ali980');
  assert.equal(DEFAULT_SETTINGS.general.contactAddress, 'محافظة البصرة، العراق.');

  // Legacy stored settings without new fields inherit defaults cleanly
  const migrated = mergeWithDefaultSettings({
    general: {
      ...DEFAULT_SETTINGS.general,
      aboutText:
        'دليل طبي محلي مستقل يهدف إلى تسهيل الوصول إلى الأطباء والمؤسسات الصحية في محافظة البصرة بأعلى درجات الدقة والموثوقية والعمل الكامل دون الحاجة للاتصال بالإنترنت.',
      contactAddress: 'محافظة البصرة، العراق',
      appreciationText: undefined as unknown as string,
      contactWhatsApp: undefined as unknown as string,
      contactInstagram: undefined as unknown as string,
    },
  });

  assert.equal(migrated.general.aboutText, DEFAULT_SETTINGS.general.aboutText);
  assert.equal(migrated.general.appreciationText, 'شكر خاص للمهندس علي عواد حسن .');
  assert.equal(migrated.general.contactWhatsApp, '07703476960');
  assert.equal(migrated.general.contactInstagram, 'e.ali980');
  assert.equal(migrated.general.contactAddress, 'محافظة البصرة، العراق.');

  // Direct WhatsApp & Instagram URL builders produce safe external links
  const wa = buildDirectWhatsAppChatUrl('07703476960');
  assert.ok(wa);
  assert.equal(wa.url, 'https://wa.me/9647703476960');
  assert.equal(wa.displayPhone, '07703476960');

  const ig = buildInstagramProfileUrl('e.ali980');
  assert.ok(ig);
  assert.equal(ig.url, 'https://www.instagram.com/e.ali980/');
  assert.equal(ig.handle, 'e.ali980');

  // Strip @ or URL prefix and reject unsafe values
  assert.equal(buildInstagramProfileUrl('@e.ali980')?.url, 'https://www.instagram.com/e.ali980/');
  assert.equal(buildInstagramProfileUrl('javascript:alert(1)'), null);
  assert.equal(buildDirectWhatsAppChatUrl('1234'), null);
});

