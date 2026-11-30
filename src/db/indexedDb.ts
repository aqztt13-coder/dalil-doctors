import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AdminActivityEntry,
  AdminActivityType,
  AppSettings,
  DatasetBundle,
  DatasetImportHistoryEntry,
  DirectoryBackupPayload,
  FavoriteItem,
  ManagerAuthRecord,
  ManagerSessionInfo,
  RawDirectoryRecord,
  RecentSearchItem,
  RecentViewItem,
  RecordEditHistoryEntry,
  RecordMetadata,
  RecordOverride,
  StoredBackupSnapshot,
} from '../types/directory';
import {
  assertManagerAuthorized,
  configureManagerSessionTimeout,
} from '../utils/managerAuth';
import { DEFAULT_SETTINGS, mergeWithDefaultSettings } from '../utils/settingsDefaults';
import { buildIdRemapForBundledUpgrade } from '../utils/csvManager';

export { DEFAULT_SETTINGS };

const DB_NAME = 'basra-medical-directory-db';
const DB_VERSION = 3;
const MAX_LOCAL_BACKUPS = 15;
const MAX_ADMIN_ACTIVITIES = 80;

export interface StoredDatasetMeta {
  key: 'active';
  version: string;
  checksum: string;
  importedAt: string;
  sourceFileName: string;
  headers: string[];
  totalRecords: number;
  isCustomImport: boolean;
}

interface BasraDirectorySchema extends DBSchema {
  meta: {
    key: string;
    value: StoredDatasetMeta;
  };
  rawRecords: {
    key: string;
    value: RawDirectoryRecord;
    indexes: { 'by-row': number };
  };
  recordMetadata: {
    key: string;
    value: RecordMetadata;
    indexes: {
      'by-category': string;
      'by-area': string;
      'by-specialty': string;
    };
  };
  favorites: {
    key: string;
    value: FavoriteItem;
    indexes: { 'by-added': number };
  };
  recentlyViewed: {
    key: string;
    value: RecentViewItem;
    indexes: { 'by-viewed': number };
  };
  recentSearches: {
    key: string;
    value: RecentSearchItem;
    indexes: { 'by-searched': number };
  };
  settings: {
    key: string;
    value: { key: 'app'; data: AppSettings };
  };
  /** Separate store for manager edits keyed by stable record ID — never overwrites rawRecords */
  recordOverrides: {
    key: string;
    value: RecordOverride;
    indexes: { 'by-updated': string };
  };
  /** Local audit log of all manager modifications and restorations */
  editHistory: {
    key: string;
    value: RecordEditHistoryEntry;
    indexes: {
      'by-record': string;
      'by-edited': string;
    };
  };
  /** Salted PBKDF2-SHA256 manager authentication credential (never exported in backups) */
  managerAuth: {
    key: string;
    value: ManagerAuthRecord;
  };
  /** v3: Local backup snapshots (manual, pre-import, pre-restore) — never contain managerAuth */
  backups: {
    key: string;
    value: StoredBackupSnapshot;
    indexes: { 'by-created': string };
  };
  /** v3: CSV dataset import history for auditing and 1-click previous-dataset rollback */
  importHistory: {
    key: string;
    value: DatasetImportHistoryEntry;
    indexes: { 'by-imported': string };
  };
  /** v3: Recent administrative activity log shown on the Manager Overview */
  adminActivity: {
    key: string;
    value: AdminActivityEntry;
    indexes: { 'by-timestamp': string };
  };
}

let dbPromise: Promise<IDBPDatabase<BasraDirectorySchema>> | null = null;

function getDb(): Promise<IDBPDatabase<BasraDirectorySchema>> {
  if (!dbPromise) {
    dbPromise = openDB<BasraDirectorySchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // v1 stores (preserved without deleting existing data on upgrade)
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('rawRecords')) {
          const store = db.createObjectStore('rawRecords', { keyPath: 'id' });
          store.createIndex('by-row', 'rowIndex');
        }
        if (!db.objectStoreNames.contains('recordMetadata')) {
          const store = db.createObjectStore('recordMetadata', { keyPath: 'id' });
          store.createIndex('by-category', 'mainCategory');
          store.createIndex('by-area', 'areaId');
          store.createIndex('by-specialty', 'normalizedSpecialty');
        }
        if (!db.objectStoreNames.contains('favorites')) {
          const store = db.createObjectStore('favorites', { keyPath: 'id' });
          store.createIndex('by-added', 'addedAt');
        }
        if (!db.objectStoreNames.contains('recentlyViewed')) {
          const store = db.createObjectStore('recentlyViewed', { keyPath: 'id' });
          store.createIndex('by-viewed', 'viewedAt');
        }
        if (!db.objectStoreNames.contains('recentSearches')) {
          const store = db.createObjectStore('recentSearches', { keyPath: 'query' });
          store.createIndex('by-searched', 'searchedAt');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }

        // v2 stores (safe additive migration)
        if (!db.objectStoreNames.contains('recordOverrides')) {
          const store = db.createObjectStore('recordOverrides', { keyPath: 'recordId' });
          store.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('editHistory')) {
          const store = db.createObjectStore('editHistory', { keyPath: 'id' });
          store.createIndex('by-record', 'recordId');
          store.createIndex('by-edited', 'editedAt');
        }
        if (!db.objectStoreNames.contains('managerAuth')) {
          db.createObjectStore('managerAuth', { keyPath: 'key' });
        }

        // v3 stores (safe additive migration for backups, import history, and admin activity)
        if (!db.objectStoreNames.contains('backups')) {
          const store = db.createObjectStore('backups', { keyPath: 'id' });
          store.createIndex('by-created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('importHistory')) {
          const store = db.createObjectStore('importHistory', { keyPath: 'id' });
          store.createIndex('by-imported', 'importedAt');
        }
        if (!db.objectStoreNames.contains('adminActivity')) {
          const store = db.createObjectStore('adminActivity', { keyPath: 'id' });
          store.createIndex('by-timestamp', 'timestamp');
        }
      },
    });
  }
  return dbPromise;
}

export interface HydratedDbState {
  meta: StoredDatasetMeta;
  rawRecords: RawDirectoryRecord[];
  recordOverrides: Record<string, RecordOverride>;
  editHistory: RecordEditHistoryEntry[];
  hasManagerAccount: boolean;
  managerName: string | null;
  favorites: FavoriteItem[];
  recentlyViewed: RecentViewItem[];
  recentSearches: RecentSearchItem[];
  settings: AppSettings;
  backups: StoredBackupSnapshot[];
  importHistory: DatasetImportHistoryEntry[];
  adminActivity: AdminActivityEntry[];
  didImportOnLaunch: boolean;
}

async function buildCurrentBackupPayloadInternal(
  db: IDBPDatabase<BasraDirectorySchema>
): Promise<DirectoryBackupPayload> {
  const [
    meta,
    rawRecords,
    recordOverrides,
    editHistory,
    favorites,
    recentlyViewed,
    recentSearches,
    settingsRow,
  ] = await Promise.all([
    db.get('meta', 'active'),
    db.getAllFromIndex('rawRecords', 'by-row'),
    db.getAll('recordOverrides'),
    db.getAllFromIndex('editHistory', 'by-edited'),
    db.getAllFromIndex('favorites', 'by-added'),
    db.getAllFromIndex('recentlyViewed', 'by-viewed'),
    db.getAllFromIndex('recentSearches', 'by-searched'),
    db.get('settings', 'app'),
  ]);

  const mergedSettings = mergeWithDefaultSettings(settingsRow?.data);

  // Strictly excludes managerAuth (no hashes, salts, or credentials ever exported)
  return {
    schemaVersion: 3,
    exportedAt: new Date().toISOString(),
    appName: mergedSettings.general.appName || 'دليل عيادات البصرة — Basra Medical Directory',
    datasetMeta: {
      version: meta?.version ?? '1.0.0',
      checksum: meta?.checksum ?? '',
      sourceFileName: meta?.sourceFileName ?? 'directory.csv',
      headers: meta?.headers ?? [],
      totalRecords: rawRecords.length,
    },
    rawRecords,
    favorites: favorites.reverse(),
    recentlyViewed: recentlyViewed.reverse(),
    recentSearches: recentSearches.reverse(),
    settings: mergedSettings,
    recordOverrides,
    editHistory: editHistory.reverse(),
  };
}

async function saveBackupSnapshotInternal(
  db: IDBPDatabase<BasraDirectorySchema>,
  label: string,
  reason: 'manual' | 'pre-import' | 'pre-restore'
): Promise<{ snapshot: StoredBackupSnapshot; allBackups: StoredBackupSnapshot[] }> {
  const payload = await buildCurrentBackupPayloadInternal(db);
  const serialized = JSON.stringify(payload);
  const sizeBytes = new TextEncoder().encode(serialized).byteLength;
  const nowIso = new Date().toISOString();

  const snapshot: StoredBackupSnapshot = {
    id: `bkp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    label,
    reason,
    createdAt: nowIso,
    sizeBytes,
    recordCount: payload.rawRecords.length,
    datasetVersion: payload.datasetMeta.version,
    sourceFileName: payload.datasetMeta.sourceFileName,
    payload,
  };

  await db.put('backups', snapshot);

  const all = (await db.getAllFromIndex('backups', 'by-created')).reverse();
  if (all.length > MAX_LOCAL_BACKUPS) {
    const tx = db.transaction('backups', 'readwrite');
    for (const old of all.slice(MAX_LOCAL_BACKUPS)) {
      tx.store.delete(old.id);
    }
    await tx.done;
    return { snapshot, allBackups: all.slice(0, MAX_LOCAL_BACKUPS) };
  }

  return { snapshot, allBackups: all };
}

async function appendAdminActivityInternal(
  db: IDBPDatabase<BasraDirectorySchema>,
  actionType: AdminActivityType,
  summaryAr: string,
  managerName: string
): Promise<AdminActivityEntry[]> {
  const entry: AdminActivityEntry = {
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    actionType,
    summaryAr,
    managerName,
  };
  await db.put('adminActivity', entry);
  const all = (await db.getAllFromIndex('adminActivity', 'by-timestamp')).reverse();
  if (all.length > MAX_ADMIN_ACTIVITIES) {
    const tx = db.transaction('adminActivity', 'readwrite');
    for (const old of all.slice(MAX_ADMIN_ACTIVITIES)) {
      tx.store.delete(old.id);
    }
    await tx.done;
    return all.slice(0, MAX_ADMIN_ACTIVITIES);
  }
  return all;
}

/**
 * Loads the directory from IndexedDB.
 * On first launch (or when bundled dataset checksum changes and user has not imported a custom CSV),
 * imports the locally bundled JSON dataset atomically into IndexedDB while preserving any overrides.
 */
export async function initializeDirectoryDatabase(
  bundled: DatasetBundle,
  computeMetadata: (
    records: RawDirectoryRecord[],
    headers: string[],
    settings: AppSettings,
    recordOverrides: Record<string, RecordOverride>
  ) => RecordMetadata[]
): Promise<HydratedDbState> {
  const db = await getDb();
  const [existingMeta, storedSettingsRow, existingOverridesList, managerAuthRow] = await Promise.all([
    db.get('meta', 'active'),
    db.get('settings', 'app'),
    db.getAll('recordOverrides'),
    db.get('managerAuth', 'primary-manager'),
  ]);

  let storedSettings = mergeWithDefaultSettings(storedSettingsRow?.data);
  configureManagerSessionTimeout(storedSettings.security.sessionTimeoutMinutes);

  const recordOverridesMap: Record<string, RecordOverride> = {};
  for (const ov of existingOverridesList) {
    recordOverridesMap[ov.recordId] = ov;
  }

  let didImportOnLaunch = false;
  let activeMeta = existingMeta;

  const needsSeed =
    !existingMeta ||
    (!existingMeta.isCustomImport && existingMeta.checksum !== bundled.checksum);

  if (needsSeed) {
    // If upgrading an existing bundled dataset, preserve user favorites, recent views,
    // manager overrides, and custom geo pins by remapping row-aligned IDs cleanly.
    let idRemap = new Map<string, string>();
    if (existingMeta) {
      const prevRaw = await db.getAllFromIndex('rawRecords', 'by-row');
      idRemap = buildIdRemapForBundledUpgrade(
        prevRaw,
        existingMeta.headers,
        bundled.records,
        bundled.headers
      );
    }

    if (idRemap.size > 0) {
      // Remap overrides map in memory before recomputing metadata
      for (const [oldId, newId] of idRemap.entries()) {
        if (recordOverridesMap[oldId]) {
          const moved: RecordOverride = {
            ...recordOverridesMap[oldId],
            recordId: newId,
          };
          delete recordOverridesMap[oldId];
          recordOverridesMap[newId] = moved;
        }
      }
      // Remap customGeoOverrides in settings if any referenced old IDs
      let geoChanged = false;
      const nextGeo = { ...storedSettings.customGeoOverrides };
      for (const [oldId, newId] of idRemap.entries()) {
        if (nextGeo[oldId]) {
          nextGeo[newId] = { ...nextGeo[oldId], recordId: newId };
          delete nextGeo[oldId];
          geoChanged = true;
        }
      }
      if (geoChanged) {
        storedSettings = { ...storedSettings, customGeoOverrides: nextGeo };
      }
    }

    const metadataList = computeMetadata(
      bundled.records,
      bundled.headers,
      storedSettings,
      recordOverridesMap
    );
    activeMeta = {
      key: 'active',
      version: bundled.version,
      checksum: bundled.checksum,
      importedAt: new Date().toISOString(),
      sourceFileName: bundled.sourceFileName,
      headers: bundled.headers,
      totalRecords: bundled.records.length,
      isCustomImport: false,
    };

    const [existingFavs, existingViews] =
      idRemap.size > 0
        ? await Promise.all([db.getAll('favorites'), db.getAll('recentlyViewed')])
        : [[], []];

    const tx = db.transaction(
      [
        'meta',
        'rawRecords',
        'recordMetadata',
        'recordOverrides',
        'favorites',
        'recentlyViewed',
        'settings',
      ],
      'readwrite'
    );
    await tx.objectStore('rawRecords').clear();
    await tx.objectStore('recordMetadata').clear();
    for (const r of bundled.records) {
      tx.objectStore('rawRecords').put(r);
    }
    for (const m of metadataList) {
      tx.objectStore('recordMetadata').put(m);
    }
    if (idRemap.size > 0) {
      await tx.objectStore('recordOverrides').clear();
      for (const ov of Object.values(recordOverridesMap)) {
        tx.objectStore('recordOverrides').put(ov);
      }
      await tx.objectStore('favorites').clear();
      for (const f of existingFavs) {
        const mappedId = idRemap.get(f.id) ?? f.id;
        tx.objectStore('favorites').put({ ...f, id: mappedId });
      }
      await tx.objectStore('recentlyViewed').clear();
      for (const v of existingViews) {
        const mappedId = idRemap.get(v.id) ?? v.id;
        tx.objectStore('recentlyViewed').put({ ...v, id: mappedId });
      }
      tx.objectStore('settings').put({ key: 'app', data: storedSettings });
    }
    await tx.objectStore('meta').put(activeMeta);
    await tx.done;
    didImportOnLaunch = true;
  }

  const [
    rawRecords,
    favorites,
    recentlyViewed,
    recentSearches,
    editHistory,
    backups,
    importHistory,
    adminActivity,
  ] = await Promise.all([
    db.getAllFromIndex('rawRecords', 'by-row'),
    db.getAllFromIndex('favorites', 'by-added'),
    db.getAllFromIndex('recentlyViewed', 'by-viewed'),
    db.getAllFromIndex('recentSearches', 'by-searched'),
    db.getAllFromIndex('editHistory', 'by-edited'),
    db.getAllFromIndex('backups', 'by-created'),
    db.getAllFromIndex('importHistory', 'by-imported'),
    db.getAllFromIndex('adminActivity', 'by-timestamp'),
  ]);

  return {
    meta: activeMeta!,
    rawRecords,
    recordOverrides: recordOverridesMap,
    editHistory: editHistory.reverse(),
    hasManagerAccount: Boolean(managerAuthRow),
    managerName: managerAuthRow?.managerName ?? null,
    favorites: favorites.reverse(),
    recentlyViewed: recentlyViewed.reverse(),
    recentSearches: recentSearches.reverse(),
    settings: storedSettings,
    backups: backups.reverse(),
    importHistory: importHistory.reverse(),
    adminActivity: adminActivity.reverse(),
    didImportOnLaunch,
  };
}

// ---------------------------------------------------------------------------
// Offline PWA Cache Sync from Server-Authoritative Directory Snapshot
// (Admin authentication and authorization are enforced exclusively on the server)
// ---------------------------------------------------------------------------

export async function syncServerSnapshotToLocalDb(params: {
  meta: StoredDatasetMeta;
  rawRecords: RawDirectoryRecord[];
  recordOverrides: Record<string, RecordOverride>;
  settings: AppSettings;
  metadataList?: RecordMetadata[];
}): Promise<void> {
  const db = await getDb();
  const mergedSettings = mergeWithDefaultSettings(params.settings);
  const storeNames: (
    | 'meta'
    | 'rawRecords'
    | 'recordOverrides'
    | 'settings'
    | 'recordMetadata'
  )[] = params.metadataList
    ? ['meta', 'rawRecords', 'recordOverrides', 'settings', 'recordMetadata']
    : ['meta', 'rawRecords', 'recordOverrides', 'settings'];

  const tx = db.transaction(storeNames, 'readwrite');
  await tx.objectStore('rawRecords').clear();
  for (const r of params.rawRecords) {
    tx.objectStore('rawRecords').put(r);
  }
  await tx.objectStore('recordOverrides').clear();
  for (const ov of Object.values(params.recordOverrides)) {
    tx.objectStore('recordOverrides').put(ov);
  }
  if (params.metadataList) {
    await tx.objectStore('recordMetadata').clear();
    for (const m of params.metadataList) {
      tx.objectStore('recordMetadata').put(m);
    }
  }
  tx.objectStore('meta').put(params.meta);
  tx.objectStore('settings').put({ key: 'app', data: mergedSettings });
  await tx.done;
}

// ---------------------------------------------------------------------------
// Protected Manager Settings & Metadata Persistence
// ---------------------------------------------------------------------------

export async function saveSettingsInDb(
  sessionToken: string | null,
  settings: AppSettings,
  summaryAr = 'تحديث إعدادات التطبيق'
): Promise<{
  settings: AppSettings;
  adminActivity: AdminActivityEntry[];
}> {
  const { managerName } = assertManagerAuthorized(sessionToken);
  const sanitized = mergeWithDefaultSettings(settings);
  configureManagerSessionTimeout(sanitized.security.sessionTimeoutMinutes);
  const db = await getDb();
  await db.put('settings', { key: 'app', data: sanitized });
  const adminActivity = await appendAdminActivityInternal(db, 'settings', summaryAr, managerName);
  return { settings: sanitized, adminActivity };
}

export async function saveMetadataOnly(
  sessionToken: string | null,
  metadataList: RecordMetadata[]
): Promise<void> {
  assertManagerAuthorized(sessionToken);
  const db = await getDb();
  const tx = db.transaction('recordMetadata', 'readwrite');
  await tx.store.clear();
  for (const m of metadataList) {
    tx.store.put(m);
  }
  await tx.done;
}

// ---------------------------------------------------------------------------
// Protected Manager Record Overrides & Edit Audit History
// ---------------------------------------------------------------------------

export async function saveRecordOverrideInDb(
  sessionToken: string | null,
  params: {
    recordId: string;
    originalRaw: Record<string, string>;
    currentEffectiveRaw: Record<string, string>;
    proposedValues: Record<string, string>;
    headers: string[];
    recordNameSnapshot: string;
    updatedMetadata: RecordMetadata;
    actionType?: 'edit' | 'restore';
    restoredFromHistoryId?: string;
  }
): Promise<{
  recordOverrides: Record<string, RecordOverride>;
  editHistory: RecordEditHistoryEntry[];
  adminActivity: AdminActivityEntry[];
  didChange: boolean;
}> {
  const { managerId, managerName } = assertManagerAuthorized(sessionToken);
  const db = await getDb();

  // Compute exact diff strictly across original CSV headers (never adding or removing columns)
  const previousValues: Record<string, string> = {};
  const newValues: Record<string, string> = {};
  const overrideFields: Record<string, string> = {};

  for (const header of params.headers) {
    const origVal = params.originalRaw[header] ?? '';
    const prevVal = params.currentEffectiveRaw[header] ?? '';
    const nextVal = Object.prototype.hasOwnProperty.call(params.proposedValues, header)
      ? params.proposedValues[header]
      : prevVal;

    if (nextVal !== prevVal) {
      previousValues[header] = prevVal;
      newValues[header] = nextVal;
    }

    if (nextVal !== origVal) {
      overrideFields[header] = nextVal;
    }
  }

  if (Object.keys(newValues).length === 0) {
    const [allOverrides, allHistory, allActivity] = await Promise.all([
      db.getAll('recordOverrides'),
      db.getAllFromIndex('editHistory', 'by-edited'),
      db.getAllFromIndex('adminActivity', 'by-timestamp'),
    ]);
    return {
      recordOverrides: Object.fromEntries(allOverrides.map((o) => [o.recordId, o])),
      editHistory: allHistory.reverse(),
      adminActivity: allActivity.reverse(),
      didChange: false,
    };
  }

  const nowIso = new Date().toISOString();
  const historyEntry: RecordEditHistoryEntry = {
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    recordId: params.recordId,
    recordNameSnapshot: params.recordNameSnapshot,
    previousValues,
    newValues,
    editedAt: nowIso,
    managerId,
    managerName,
    actionType: params.actionType ?? 'edit',
    restoredFromHistoryId: params.restoredFromHistoryId,
  };

  const tx = db.transaction(['recordOverrides', 'editHistory', 'recordMetadata'], 'readwrite');
  if (Object.keys(overrideFields).length === 0) {
    await tx.objectStore('recordOverrides').delete(params.recordId);
  } else {
    const overrideObj: RecordOverride = {
      recordId: params.recordId,
      fields: overrideFields,
      updatedAt: nowIso,
      managerId,
      managerName,
    };
    await tx.objectStore('recordOverrides').put(overrideObj);
  }
  await tx.objectStore('editHistory').put(historyEntry);
  await tx.objectStore('recordMetadata').put(params.updatedMetadata);
  await tx.done;

  const summary =
    params.actionType === 'restore'
      ? `استعادة سجل «${params.recordNameSnapshot}»`
      : `تعديل بيانات «${params.recordNameSnapshot}» (${Object.keys(newValues).length} حقل)`;
  const adminActivity = await appendAdminActivityInternal(db, 'record-edit', summary, managerName);

  const [allOverrides, allHistory] = await Promise.all([
    db.getAll('recordOverrides'),
    db.getAllFromIndex('editHistory', 'by-edited'),
  ]);

  return {
    recordOverrides: Object.fromEntries(allOverrides.map((o) => [o.recordId, o])),
    editHistory: allHistory.reverse(),
    adminActivity,
    didChange: true,
  };
}

// ---------------------------------------------------------------------------
// Protected Dataset Updates with Automatic Pre-Import Backup & History
// ---------------------------------------------------------------------------

export async function saveDatasetUpdate(
  sessionToken: string | null,
  bundle: DatasetBundle,
  metadataList: RecordMetadata[],
  isCustomImport: boolean,
  nextOverrides?: Record<string, RecordOverride>,
  resolutionHistory: RecordEditHistoryEntry[] = [],
  importStats?: {
    addedCount: number;
    modifiedCount: number;
    removedCount: number;
    invalidRowCount: number;
    duplicateGroupCount: number;
  }
): Promise<{
  meta: StoredDatasetMeta;
  recordOverrides: Record<string, RecordOverride>;
  editHistory: RecordEditHistoryEntry[];
  backups: StoredBackupSnapshot[];
  importHistory: DatasetImportHistoryEntry[];
  adminActivity: AdminActivityEntry[];
  preImportBackupId: string;
}> {
  const { managerName } = assertManagerAuthorized(sessionToken);
  const db = await getDb();

  // 1. Always create an automatic pre-import backup snapshot BEFORE replacing the dataset
  const backupLabel = isCustomImport
    ? `نسخة تلقائية قبل استيراد ${bundle.sourceFileName}`
    : 'نسخة تلقائية قبل إعادة قاعدة البيانات الأصلية';
  const { snapshot: preBackup, allBackups } = await saveBackupSnapshotInternal(
    db,
    backupLabel,
    'pre-import'
  );

  const nowIso = new Date().toISOString();
  const meta: StoredDatasetMeta = {
    key: 'active',
    version: bundle.version,
    checksum: bundle.checksum,
    importedAt: nowIso,
    sourceFileName: bundle.sourceFileName,
    headers: bundle.headers,
    totalRecords: bundle.records.length,
    isCustomImport,
  };

  const importEntry: DatasetImportHistoryEntry = {
    id: `imp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    importedAt: nowIso,
    sourceFileName: bundle.sourceFileName,
    checksum: bundle.checksum,
    totalRecords: bundle.records.length,
    addedCount: importStats?.addedCount ?? 0,
    modifiedCount: importStats?.modifiedCount ?? 0,
    removedCount: importStats?.removedCount ?? 0,
    invalidRowCount: importStats?.invalidRowCount ?? 0,
    duplicateGroupCount: importStats?.duplicateGroupCount ?? 0,
    backupSnapshotId: preBackup.id,
    managerName,
    isBundledReset: !isCustomImport,
  };

  const tx = db.transaction(
    ['meta', 'rawRecords', 'recordMetadata', 'recordOverrides', 'editHistory', 'importHistory'],
    'readwrite'
  );
  await tx.objectStore('rawRecords').clear();
  await tx.objectStore('recordMetadata').clear();
  for (const r of bundle.records) {
    tx.objectStore('rawRecords').put(r);
  }
  for (const m of metadataList) {
    tx.objectStore('recordMetadata').put(m);
  }
  if (nextOverrides) {
    await tx.objectStore('recordOverrides').clear();
    for (const ov of Object.values(nextOverrides)) {
      tx.objectStore('recordOverrides').put(ov);
    }
  }
  for (const h of resolutionHistory) {
    tx.objectStore('editHistory').put(h);
  }
  await tx.objectStore('meta').put(meta);
  await tx.objectStore('importHistory').put(importEntry);
  await tx.done;

  const activitySummary = isCustomImport
    ? `تحديث قاعدة بيانات CSV من «${bundle.sourceFileName}» (${bundle.records.length} سجل)`
    : `استعادة قاعدة بيانات التطبيق المدمجة (${bundle.records.length} سجل)`;
  const adminActivity = await appendAdminActivityInternal(
    db,
    'csv-import',
    activitySummary,
    managerName
  );

  const [allOverrides, allHistory, allImports] = await Promise.all([
    db.getAll('recordOverrides'),
    db.getAllFromIndex('editHistory', 'by-edited'),
    db.getAllFromIndex('importHistory', 'by-imported'),
  ]);

  return {
    meta,
    recordOverrides: Object.fromEntries(allOverrides.map((o) => [o.recordId, o])),
    editHistory: allHistory.reverse(),
    backups: allBackups,
    importHistory: allImports.reverse(),
    adminActivity,
    preImportBackupId: preBackup.id,
  };
}

// ---------------------------------------------------------------------------
// Visitor-Safe Local Persistence (Favorites, Recent Views, Recent Searches)
// ---------------------------------------------------------------------------

export async function toggleFavoriteInDb(recordId: string): Promise<FavoriteItem[]> {
  const db = await getDb();
  const existing = await db.get('favorites', recordId);
  if (existing) {
    await db.delete('favorites', recordId);
  } else {
    await db.put('favorites', { id: recordId, addedAt: Date.now() });
  }
  const all = await db.getAllFromIndex('favorites', 'by-added');
  return all.reverse();
}

export async function recordRecentViewInDb(
  recordId: string,
  maxItems = 40
): Promise<RecentViewItem[]> {
  const db = await getDb();
  await db.put('recentlyViewed', { id: recordId, viewedAt: Date.now() });
  const all = (await db.getAllFromIndex('recentlyViewed', 'by-viewed')).reverse();
  if (all.length > maxItems) {
    const toRemove = all.slice(maxItems);
    const tx = db.transaction('recentlyViewed', 'readwrite');
    for (const item of toRemove) {
      tx.store.delete(item.id);
    }
    await tx.done;
    return all.slice(0, maxItems);
  }
  return all;
}

export async function clearRecentlyViewedInDb(): Promise<void> {
  const db = await getDb();
  await db.clear('recentlyViewed');
}

export async function saveRecentSearchInDb(
  query: string,
  maxItems = 10
): Promise<RecentSearchItem[]> {
  const clean = query.trim();
  if (clean.length < 2) {
    const db = await getDb();
    return (await db.getAllFromIndex('recentSearches', 'by-searched')).reverse();
  }
  const db = await getDb();
  await db.put('recentSearches', { query: clean, searchedAt: Date.now() });
  const all = (await db.getAllFromIndex('recentSearches', 'by-searched')).reverse();
  if (all.length > maxItems) {
    const tx = db.transaction('recentSearches', 'readwrite');
    for (const item of all.slice(maxItems)) {
      tx.store.delete(item.query);
    }
    await tx.done;
    return all.slice(0, maxItems);
  }
  return all;
}

export async function clearRecentSearchesInDb(): Promise<void> {
  const db = await getDb();
  await db.clear('recentSearches');
}

// ---------------------------------------------------------------------------
// Protected Backup Snapshots, Export & Restore (Strictly excludes managerAuth!)
// ---------------------------------------------------------------------------

export async function exportFullBackupFromDb(
  sessionToken: string | null
): Promise<DirectoryBackupPayload> {
  assertManagerAuthorized(sessionToken);
  const db = await getDb();
  return buildCurrentBackupPayloadInternal(db);
}

export async function createManualBackupInDb(
  sessionToken: string | null,
  label?: string
): Promise<{
  snapshot: StoredBackupSnapshot;
  backups: StoredBackupSnapshot[];
  adminActivity: AdminActivityEntry[];
}> {
  const { managerName } = assertManagerAuthorized(sessionToken);
  const db = await getDb();
  const cleanLabel =
    label?.trim() ||
    `نسخة احتياطية يدوية (${new Date().toLocaleDateString('ar-IQ')})`;
  const { snapshot, allBackups } = await saveBackupSnapshotInternal(db, cleanLabel, 'manual');
  const adminActivity = await appendAdminActivityInternal(
    db,
    'backup-create',
    `إنشاء نسخة احتياطية محلية: «${cleanLabel}»`,
    managerName
  );
  return { snapshot, backups: allBackups, adminActivity };
}

export async function deleteBackupSnapshotInDb(
  sessionToken: string | null,
  backupId: string
): Promise<{
  backups: StoredBackupSnapshot[];
  adminActivity: AdminActivityEntry[];
}> {
  const { managerName } = assertManagerAuthorized(sessionToken);
  const db = await getDb();
  const target = await db.get('backups', backupId);
  await db.delete('backups', backupId);
  const backups = (await db.getAllFromIndex('backups', 'by-created')).reverse();
  const adminActivity = await appendAdminActivityInternal(
    db,
    'backup-delete',
    `حذف النسخة الاحتياطية «${target?.label ?? backupId}»`,
    managerName
  );
  return { backups, adminActivity };
}

export async function restoreFullBackupToDb(
  sessionToken: string | null,
  payload: DirectoryBackupPayload,
  metadataList: RecordMetadata[],
  options?: { isDatasetRollback?: boolean; restoreLabel?: string }
): Promise<HydratedDbState> {
  const { managerName } = assertManagerAuthorized(sessionToken);
  const db = await getDb();

  // Create a safety snapshot before overwriting current state (unless rolling back a snapshot directly, still keep safety copy!)
  await saveBackupSnapshotInternal(
    db,
    options?.isDatasetRollback
      ? 'نسخة أمان قبل التراجع عن تحديث CSV'
      : 'نسخة أمان قبل استعادة نسخة احتياطية',
    'pre-restore'
  );

  const managerAuthRow = await db.get('managerAuth', 'primary-manager');
  const mergedSettings = mergeWithDefaultSettings(payload.settings);
  configureManagerSessionTimeout(mergedSettings.security.sessionTimeoutMinutes);

  const meta: StoredDatasetMeta = {
    key: 'active',
    version: payload.datasetMeta.version,
    checksum: payload.datasetMeta.checksum,
    importedAt: new Date().toISOString(),
    sourceFileName: payload.datasetMeta.sourceFileName,
    headers: payload.datasetMeta.headers,
    totalRecords: payload.rawRecords.length,
    isCustomImport: payload.datasetMeta.version.startsWith('custom-'),
  };

  const incomingOverrides = payload.recordOverrides ?? [];
  const incomingHistory = payload.editHistory ?? [];

  const tx = db.transaction(
    [
      'meta',
      'rawRecords',
      'recordMetadata',
      'recordOverrides',
      'editHistory',
      'favorites',
      'recentlyViewed',
      'recentSearches',
      'settings',
    ],
    'readwrite'
  );

  await Promise.all([
    tx.objectStore('rawRecords').clear(),
    tx.objectStore('recordMetadata').clear(),
    tx.objectStore('recordOverrides').clear(),
    tx.objectStore('editHistory').clear(),
    tx.objectStore('favorites').clear(),
    tx.objectStore('recentlyViewed').clear(),
    tx.objectStore('recentSearches').clear(),
  ]);

  for (const r of payload.rawRecords) tx.objectStore('rawRecords').put(r);
  for (const m of metadataList) tx.objectStore('recordMetadata').put(m);
  for (const ov of incomingOverrides) tx.objectStore('recordOverrides').put(ov);
  for (const h of incomingHistory) tx.objectStore('editHistory').put(h);
  for (const f of payload.favorites) tx.objectStore('favorites').put(f);
  for (const v of payload.recentlyViewed) tx.objectStore('recentlyViewed').put(v);
  for (const s of payload.recentSearches) tx.objectStore('recentSearches').put(s);
  tx.objectStore('meta').put(meta);
  tx.objectStore('settings').put({ key: 'app', data: mergedSettings });
  await tx.done;

  const adminActivity = await appendAdminActivityInternal(
    db,
    options?.isDatasetRollback ? 'csv-rollback' : 'backup-restore',
    options?.restoreLabel ||
      (options?.isDatasetRollback
        ? `استعادة قاعدة البيانات السابقة (${payload.rawRecords.length} سجل)`
        : `استعادة نسخة احتياطية (${payload.rawRecords.length} سجل)`),
    managerName
  );

  const [backups, importHistory] = await Promise.all([
    db.getAllFromIndex('backups', 'by-created'),
    db.getAllFromIndex('importHistory', 'by-imported'),
  ]);

  const overridesMap: Record<string, RecordOverride> = {};
  for (const ov of incomingOverrides) {
    overridesMap[ov.recordId] = ov;
  }

  return {
    meta,
    rawRecords: payload.rawRecords,
    recordOverrides: overridesMap,
    editHistory: incomingHistory,
    hasManagerAccount: Boolean(managerAuthRow),
    managerName: managerAuthRow?.managerName ?? null,
    favorites: payload.favorites,
    recentlyViewed: payload.recentlyViewed,
    recentSearches: payload.recentSearches,
    settings: mergedSettings,
    backups: backups.reverse(),
    importHistory: importHistory.reverse(),
    adminActivity,
    didImportOnLaunch: false,
  };
}
