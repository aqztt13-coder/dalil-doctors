import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminActivityEntry,
  AdminActivityType,
  AppSettings,
  DatasetBundle,
  DatasetImportHistoryEntry,
  DirectoryBackupPayload,
  RawDirectoryRecord,
  RecordEditHistoryEntry,
  RecordOverride,
  StoredBackupSnapshot,
} from '../src/types/directory.ts';
import { DEFAULT_SETTINGS, mergeWithDefaultSettings } from '../src/utils/settingsDefaults.ts';
import type { ServerUserRecord } from './auth.ts';

export interface ServerStoredDatasetMeta {
  key: 'active';
  version: string;
  checksum: string;
  importedAt: string;
  sourceFileName: string;
  headers: string[];
  totalRecords: number;
  isCustomImport: boolean;
}

export interface PersistedServerDatabase {
  schemaVersion: number;
  users: ServerUserRecord[];
  meta: ServerStoredDatasetMeta;
  rawRecords: RawDirectoryRecord[];
  recordOverrides: Record<string, RecordOverride>;
  editHistory: RecordEditHistoryEntry[];
  settings: AppSettings;
  backups: StoredBackupSnapshot[];
  importHistory: DatasetImportHistoryEntry[];
  adminActivity: AdminActivityEntry[];
}


export interface ServerDirectoryStoreOptions {
  /** Existing database state loaded from durable storage (for example Cloudflare KV). */
  initialState?: Partial<PersistedServerDatabase> | null;
  /** Durable persistence adapter. When supplied, no local filesystem writes are performed. */
  persist?: (state: PersistedServerDatabase) => Promise<void>;
}

const MAX_BACKUPS = 15;
const MAX_ACTIVITY = 80;

export function loadBundledDatasetFromDisk(
  bundledPath = path.resolve(process.cwd(), 'src/data/bundledDataset.json')
): DatasetBundle {
  const content = fs.readFileSync(bundledPath, 'utf8');
  return JSON.parse(content) as DatasetBundle;
}

function createInitialDbState(bundled: DatasetBundle): PersistedServerDatabase {
  return {
    schemaVersion: 1,
    users: [],
    meta: {
      key: 'active',
      version: bundled.version,
      checksum: bundled.checksum,
      importedAt: bundled.generatedAt,
      sourceFileName: bundled.sourceFileName,
      headers: bundled.headers,
      totalRecords: bundled.records.length,
      isCustomImport: false,
    },
    rawRecords: bundled.records,
    recordOverrides: {},
    editHistory: [],
    settings: structuredClone(DEFAULT_SETTINGS),
    backups: [],
    importHistory: [],
    adminActivity: [],
  };
}

export class ServerDirectoryStore {
  private readonly filePath: string;
  private readonly bundled: DatasetBundle;
  private readonly persistenceAdapter?: (state: PersistedServerDatabase) => Promise<void>;
  private state: PersistedServerDatabase;
  private pendingPersistence: Promise<void> = Promise.resolve();
  private persistenceError: unknown = null;

  constructor(
    filePath = path.resolve(process.cwd(), '.data/directory-server-db.json'),
    bundled?: DatasetBundle,
    options: ServerDirectoryStoreOptions = {}
  ) {
    this.filePath = filePath;
    this.bundled = bundled ?? loadBundledDatasetFromDisk();
    this.persistenceAdapter = options.persist;

    if (options.initialState && Array.isArray(options.initialState.rawRecords) && options.initialState.meta) {
      this.state = this.normalizeState(options.initialState);
    } else if (this.persistenceAdapter) {
      // Cloudflare Workers have an ephemeral virtual filesystem. Initialize the state in memory
      // and persist it through the supplied durable adapter instead of writing to disk.
      this.state = createInitialDbState(this.bundled);
      this.persist();
    } else {
      this.state = this.loadOrInitialize();
    }
  }

  private normalizeState(parsed: Partial<PersistedServerDatabase>): PersistedServerDatabase {
    return {
      schemaVersion: 1,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      meta: parsed.meta as ServerStoredDatasetMeta,
      rawRecords: Array.isArray(parsed.rawRecords) ? parsed.rawRecords : [],
      recordOverrides:
        parsed.recordOverrides && typeof parsed.recordOverrides === 'object'
          ? parsed.recordOverrides
          : {},
      editHistory: Array.isArray(parsed.editHistory) ? parsed.editHistory : [],
      settings: mergeWithDefaultSettings(parsed.settings),
      backups: Array.isArray(parsed.backups) ? parsed.backups : [],
      importHistory: Array.isArray(parsed.importHistory) ? parsed.importHistory : [],
      adminActivity: Array.isArray(parsed.adminActivity) ? parsed.adminActivity : [],
    };
  }

  private loadOrInitialize(): PersistedServerDatabase {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedServerDatabase>;
        if (parsed && Array.isArray(parsed.rawRecords) && parsed.meta) {
          return this.normalizeState(parsed);
        }
      }
    } catch (err) {
      console.error('Failed to read server store, re-initializing with bundled dataset:', err);
    }

    const initial = createInitialDbState(this.bundled);
    this.state = initial;
    this.persist();
    return initial;
  }

  private persist(): void {
    if (this.persistenceAdapter) {
      const snapshot = JSON.parse(JSON.stringify(this.state)) as PersistedServerDatabase;
      this.pendingPersistence = this.pendingPersistence
        .then(() => this.persistenceAdapter!(snapshot))
        .then(() => {
          this.persistenceError = null;
        })
        .catch((error: unknown) => {
          this.persistenceError = error;
        });
      return;
    }

    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmpPath = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state), { mode: 0o600, encoding: 'utf8' });
    fs.renameSync(tmpPath, this.filePath);
  }

  /** Wait until any queued durable writes have completed. */
  async flushPersistence(): Promise<void> {
    await this.pendingPersistence;
    if (this.persistenceError) {
      const error = this.persistenceError;
      this.persistenceError = null;
      throw error instanceof Error ? error : new Error('تعذر حفظ قاعدة بيانات الدليل.');
    }
  }

  getBundledDataset(): DatasetBundle {
    return this.bundled;
  }

  // --- Users & Authorization Queries ---

  findUserByEmail(email: string): ServerUserRecord | null {
    return this.state.users.find((u) => u.email === email) ?? null;
  }

  findUserById(id: string): ServerUserRecord | null {
    return this.state.users.find((u) => u.id === id) ?? null;
  }

  hasStoredAdmin(): boolean {
    return this.state.users.some((u) => u.role === 'admin');
  }

  getUsersSummary(): { totalUsers: number; adminUsers: number } {
    const adminUsers = this.state.users.filter((u) => u.role === 'admin').length;
    return {
      totalUsers: this.state.users.length,
      adminUsers,
    };
  }

  /**
   * Registers a regular user account. Role is ALWAYS hardcoded to `'user'`.
   */
  createRegularUser(input: {
    id: string;
    email: string;
    name: string;
    passwordHash: string;
  }): ServerUserRecord {
    const now = new Date().toISOString();
    const record: ServerUserRecord = {
      id: input.id,
      email: input.email,
      name: input.name,
      role: 'user',
      passwordHash: input.passwordHash,
      createdAt: now,
      updatedAt: now,
    };
    this.state.users.push(record);
    this.persist();
    return record;
  }

  /**
   * Explicitly provisions or updates a server-side administrator record.
   * Callable ONLY from trusted server CLI or strictly verified ADMIN_SETUP_TOKEN bootstrap.
   */
  upsertExplicitAdmin(input: {
    id: string;
    email: string;
    name: string;
    passwordHash: string;
  }): ServerUserRecord {
    const now = new Date().toISOString();
    const existing = this.state.users.find((u) => u.email === input.email);
    if (existing) {
      existing.name = input.name;
      existing.role = 'admin';
      existing.passwordHash = input.passwordHash;
      existing.updatedAt = now;
      this.persist();
      return existing;
    }

    const record: ServerUserRecord = {
      id: input.id,
      email: input.email,
      name: input.name,
      role: 'admin',
      passwordHash: input.passwordHash,
      createdAt: now,
      updatedAt: now,
    };
    this.state.users.push(record);
    this.appendActivityInternal('security', `تهيئة حساب المدير المصرح (${record.name})`, record.name);
    this.persist();
    return record;
  }

  updateAdminUserProfile(userId: string, newName: string): ServerUserRecord | null {
    const user = this.state.users.find((u) => u.id === userId && u.role === 'admin');
    if (!user) return null;
    user.name = newName;
    user.updatedAt = new Date().toISOString();
    this.appendActivityInternal('security', `تعديل اسم ملف المدير إلى «${newName}»`, newName);
    this.persist();
    return user;
  }

  updateAdminUserPassword(
    userId: string,
    newPasswordHash: string,
    newName?: string
  ): ServerUserRecord | null {
    const user = this.state.users.find((u) => u.id === userId && u.role === 'admin');
    if (!user) return null;
    user.passwordHash = newPasswordHash;
    if (newName) user.name = newName;
    user.updatedAt = new Date().toISOString();
    this.appendActivityInternal('security', 'تحديث كلمة مرور المدير بنجاح', user.name);
    this.persist();
    return user;
  }

  // --- Public Read-Only Directory Snapshot ---

  getPublicBootstrap() {
    return {
      meta: this.state.meta,
      rawRecords: this.state.rawRecords,
      recordOverrides: this.state.recordOverrides,
      settings: this.state.settings,
    };
  }

  // --- Admin-Only State & Mutations ---

  getAdminState() {
    return {
      meta: this.state.meta,
      rawRecords: this.state.rawRecords,
      recordOverrides: this.state.recordOverrides,
      editHistory: this.state.editHistory,
      settings: this.state.settings,
      backups: this.state.backups,
      importHistory: this.state.importHistory,
      adminActivity: this.state.adminActivity,
    };
  }

  getSettings(): AppSettings {
    return this.state.settings;
  }

  private appendActivityInternal(
    actionType: AdminActivityType,
    summaryAr: string,
    managerName: string
  ): void {
    const entry: AdminActivityEntry = {
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      actionType,
      summaryAr,
      managerName,
    };
    this.state.adminActivity = [entry, ...this.state.adminActivity].slice(0, MAX_ACTIVITY);
  }

  private buildBackupPayloadInternal(): DirectoryBackupPayload {
    // Strictly excludes users, passwordHashes, and session data
    return {
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      appName: this.state.settings.general.appName || 'دليل عيادات البصرة — Basra Medical Directory',
      datasetMeta: {
        version: this.state.meta.version,
        checksum: this.state.meta.checksum,
        sourceFileName: this.state.meta.sourceFileName,
        headers: this.state.meta.headers,
        totalRecords: this.state.rawRecords.length,
      },
      rawRecords: this.state.rawRecords,
      favorites: [],
      recentlyViewed: [],
      recentSearches: [],
      settings: this.state.settings,
      recordOverrides: Object.values(this.state.recordOverrides),
      editHistory: this.state.editHistory,
    };
  }

  private createBackupSnapshotInternal(
    label: string,
    reason: 'manual' | 'pre-import' | 'pre-restore'
  ): StoredBackupSnapshot {
    const payload = this.buildBackupPayloadInternal();
    const sizeBytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
    const snapshot: StoredBackupSnapshot = {
      id: `bkp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      label,
      reason,
      createdAt: new Date().toISOString(),
      sizeBytes,
      recordCount: payload.rawRecords.length,
      datasetVersion: payload.datasetMeta.version,
      sourceFileName: payload.datasetMeta.sourceFileName,
      payload,
    };
    this.state.backups = [snapshot, ...this.state.backups].slice(0, MAX_BACKUPS);
    return snapshot;
  }

  saveSettings(next: AppSettings, summaryAr: string, managerName: string) {
    const sanitized = mergeWithDefaultSettings(next);
    this.state.settings = sanitized;
    this.appendActivityInternal('settings', summaryAr || 'تحديث إعدادات التطبيق', managerName);
    this.persist();
    return {
      settings: this.state.settings,
      adminActivity: this.state.adminActivity,
    };
  }

  saveRecordOverride(params: {
    recordId: string;
    proposedValues: Record<string, string>;
    actionType: 'edit' | 'restore';
    restoredFromHistoryId?: string;
    managerId: string;
    managerName: string;
  }) {
    const rawRec = this.state.rawRecords.find((r) => r.id === params.recordId);
    if (!rawRec) {
      throw new Error('تعذر العثور على السجل المطلوب تعديله.');
    }

    const existingOverride = this.state.recordOverrides[params.recordId];
    const currentEffectiveRaw: Record<string, string> = {
      ...rawRec.raw,
      ...(existingOverride?.fields ?? {}),
    };

    const headers = this.state.meta.headers;
    const previousValues: Record<string, string> = {};
    const newValues: Record<string, string> = {};
    const nextOverrideFields: Record<string, string> = {};

    for (const h of headers) {
      const origVal = rawRec.raw[h] ?? '';
      const currVal = currentEffectiveRaw[h] ?? '';
      const nextVal = Object.prototype.hasOwnProperty.call(params.proposedValues, h)
        ? String(params.proposedValues[h] ?? '')
        : currVal;

      if (nextVal !== currVal) {
        previousValues[h] = currVal;
        newValues[h] = nextVal;
      }
      if (nextVal !== origVal) {
        nextOverrideFields[h] = nextVal;
      }
    }

    if (Object.keys(newValues).length === 0) {
      return {
        recordOverrides: this.state.recordOverrides,
        editHistory: this.state.editHistory,
        adminActivity: this.state.adminActivity,
      };
    }

    const nowIso = new Date().toISOString();
    if (Object.keys(nextOverrideFields).length === 0) {
      delete this.state.recordOverrides[params.recordId];
    } else {
      this.state.recordOverrides[params.recordId] = {
        recordId: params.recordId,
        fields: nextOverrideFields,
        updatedAt: nowIso,
        managerId: params.managerId,
        managerName: params.managerName,
      };
    }

    const nameHeader = headers[0] ?? 'اسم الطبيب';
    const recordNameSnapshot =
      (params.proposedValues[nameHeader] ?? currentEffectiveRaw[nameHeader] ?? rawRec.id).trim() ||
      rawRec.id;

    const historyEntry: RecordEditHistoryEntry = {
      id: `edit_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      recordId: params.recordId,
      recordNameSnapshot,
      previousValues,
      newValues,
      editedAt: nowIso,
      managerId: params.managerId,
      managerName: params.managerName,
      actionType: params.actionType,
      restoredFromHistoryId: params.restoredFromHistoryId,
    };

    this.state.editHistory = [historyEntry, ...this.state.editHistory];
    this.appendActivityInternal(
      'record-edit',
      params.actionType === 'restore'
        ? `استعادة نسخة سابقة للسجل «${recordNameSnapshot}»`
        : `تعديل السجل «${recordNameSnapshot}» (${Object.keys(newValues).length} حقل)`,
      params.managerName
    );
    this.persist();

    return {
      recordOverrides: this.state.recordOverrides,
      editHistory: this.state.editHistory,
      adminActivity: this.state.adminActivity,
    };
  }

  applyDatasetUpdate(params: {
    bundle: DatasetBundle;
    isCustomImport: boolean;
    nextOverrides?: Record<string, RecordOverride>;
    resolutionHistory?: RecordEditHistoryEntry[];
    importStats?: {
      addedCount: number;
      modifiedCount: number;
      removedCount: number;
      invalidRowCount: number;
      duplicateGroupCount: number;
    };
    managerName: string;
  }) {
    const snapshot = this.createBackupSnapshotInternal(
      params.isCustomImport
        ? `نسخة تلقائية قبل استيراد ${params.bundle.sourceFileName}`
        : 'نسخة تلقائية قبل إعادة قاعدة البيانات الأصلية',
      'pre-import'
    );

    const nowIso = new Date().toISOString();
    this.state.meta = {
      key: 'active',
      version: params.bundle.version,
      checksum: params.bundle.checksum,
      importedAt: nowIso,
      sourceFileName: params.bundle.sourceFileName,
      headers: params.bundle.headers,
      totalRecords: params.bundle.records.length,
      isCustomImport: params.isCustomImport,
    };
    this.state.rawRecords = params.bundle.records;

    if (params.nextOverrides) {
      this.state.recordOverrides = params.nextOverrides;
    }
    if (params.resolutionHistory && params.resolutionHistory.length > 0) {
      this.state.editHistory = [...params.resolutionHistory, ...this.state.editHistory];
    }

    const importEntry: DatasetImportHistoryEntry = {
      id: `imp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      importedAt: nowIso,
      sourceFileName: params.bundle.sourceFileName,
      checksum: params.bundle.checksum,
      totalRecords: params.bundle.records.length,
      addedCount: params.importStats?.addedCount ?? 0,
      modifiedCount: params.importStats?.modifiedCount ?? 0,
      removedCount: params.importStats?.removedCount ?? 0,
      invalidRowCount: params.importStats?.invalidRowCount ?? 0,
      duplicateGroupCount: params.importStats?.duplicateGroupCount ?? 0,
      backupSnapshotId: snapshot.id,
      managerName: params.managerName,
      isBundledReset: !params.isCustomImport,
    };
    this.state.importHistory = [importEntry, ...this.state.importHistory];
    this.appendActivityInternal(
      'csv-import',
      params.isCustomImport
        ? `تحديث قاعدة البيانات من «${params.bundle.sourceFileName}» (${params.bundle.records.length} سجل)`
        : 'إعادة قاعدة البيانات الطبية المدمجة الأصلية',
      params.managerName
    );
    this.persist();

    return {
      meta: this.state.meta,
      rawRecords: this.state.rawRecords,
      recordOverrides: this.state.recordOverrides,
      editHistory: this.state.editHistory,
      backups: this.state.backups,
      importHistory: this.state.importHistory,
      adminActivity: this.state.adminActivity,
    };
  }

  createManualBackup(label: string | undefined, managerName: string) {
    const cleanLabel =
      label?.trim() || `نسخة يدوية (${new Date().toLocaleDateString('ar-IQ')})`;
    const snapshot = this.createBackupSnapshotInternal(cleanLabel, 'manual');
    this.appendActivityInternal(
      'backup-create',
      `إنشاء نسخة احتياطية محلية: «${cleanLabel}»`,
      managerName
    );
    this.persist();
    return {
      snapshot,
      backups: this.state.backups,
      adminActivity: this.state.adminActivity,
    };
  }

  exportBackup(): DirectoryBackupPayload {
    return this.buildBackupPayloadInternal();
  }

  deleteBackup(backupId: string, managerName: string) {
    this.state.backups = this.state.backups.filter((b) => b.id !== backupId);
    this.appendActivityInternal('backup-delete', 'حذف نسخة احتياطية من السجل', managerName);
    this.persist();
    return {
      backups: this.state.backups,
      adminActivity: this.state.adminActivity,
    };
  }

  restoreBackupPayload(
    payload: DirectoryBackupPayload,
    managerName: string,
    options?: { isDatasetRollback?: boolean; restoreLabel?: string }
  ) {
    this.createBackupSnapshotInternal(
      options?.isDatasetRollback
        ? 'نسخة أمان قبل التراجع عن تحديث CSV'
        : 'نسخة أمان تلقائية قبل الاستعادة',
      'pre-restore'
    );

    const nowIso = new Date().toISOString();
    this.state.meta = {
      key: 'active',
      version: payload.datasetMeta.version || 'restored',
      checksum: payload.datasetMeta.checksum || `restored-${Date.now()}`,
      importedAt: nowIso,
      sourceFileName: payload.datasetMeta.sourceFileName || 'backup.json',
      headers: payload.datasetMeta.headers,
      totalRecords: payload.rawRecords.length,
      isCustomImport: true,
    };
    this.state.rawRecords = payload.rawRecords;

    const overridesMap: Record<string, RecordOverride> = {};
    for (const ov of payload.recordOverrides ?? []) {
      overridesMap[ov.recordId] = ov;
    }
    this.state.recordOverrides = overridesMap;
    this.state.editHistory = payload.editHistory ?? [];
    this.state.settings = mergeWithDefaultSettings(payload.settings);

    this.appendActivityInternal(
      options?.isDatasetRollback ? 'csv-rollback' : 'backup-restore',
      options?.restoreLabel || `استعادة نسخة احتياطية (${payload.rawRecords.length} سجل)`,
      managerName
    );
    this.persist();

    return this.getAdminState();
  }

  restoreBackupById(backupId: string, isDatasetRollback: boolean, managerName: string) {
    const target = this.state.backups.find((b) => b.id === backupId);
    if (!target) {
      throw new Error('لم يتم العثور على النسخة الاحتياطية المطلوبة.');
    }
    return this.restoreBackupPayload(target.payload, managerName, {
      isDatasetRollback,
      restoreLabel: isDatasetRollback
        ? `استعادة قاعدة البيانات السابقة (${target.recordCount} سجل)`
        : `استعادة النسخة الاحتياطية «${target.label}»`,
    });
  }
}
