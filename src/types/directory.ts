import type { FeatureCollection } from 'geojson';

export type MainCategoryId =
  | 'doctors'
  | 'dental'
  | 'pharmacies'
  | 'labs'
  | 'hospitals'
  | 'clinics'
  | 'centers'
  | 'radiology'
  | 'physiotherapy'
  | 'equipment'
  | 'other'
  | 'unclassified';

export type EntityType = 'doctor' | 'facility';

export type LocationQuality = 'exact' | 'approximate' | 'unavailable';

/**
 * Authoritative untouched CSV row.
 * Original column names and original string values are never mutated.
 */
export interface RawDirectoryRecord {
  id: string;
  rowIndex: number;
  raw: Record<string, string>;
}

export interface DatasetBundle {
  version: string;
  checksum: string;
  generatedAt: string;
  sourceFileName: string;
  headers: string[];
  totalRecords: number;
  records: RawDirectoryRecord[];
}

/**
 * Derived local classification & geographic metadata stored separately from raw CSV data.
 */
export interface RecordMetadata {
  id: string;
  mainCategory: MainCategoryId;
  normalizedSpecialty: string;
  originalSpecialty: string;
  entityType: EntityType;
  extractedPhones: string[];
  hasValidPhone: boolean;
  areaId: string | null;
  areaNameAr: string | null;
  lat: number | null;
  lng: number | null;
  locationQuality: LocationQuality;
  locationNoteAr: string;
  landmarkName?: string;
}

export interface RecordOverride {
  recordId: string;
  /** Only modified original fields, strictly keyed by original CSV column headers */
  fields: Record<string, string>;
  updatedAt: string;
  managerId: string;
  managerName: string;
}

export interface RecordEditHistoryEntry {
  id: string;
  recordId: string;
  recordNameSnapshot: string;
  /** Previous values for changed original CSV headers */
  previousValues: Record<string, string>;
  /** New values for changed original CSV headers */
  newValues: Record<string, string>;
  editedAt: string;
  managerId: string;
  managerName: string;
  actionType: 'edit' | 'restore' | 'csv-resolution';
  restoredFromHistoryId?: string;
}

export interface ManagerAuthRecord {
  key: 'primary-manager';
  managerId: string;
  managerName: string;
  passwordHash: string;
  salt: string;
  iterations: number;
  algorithm: 'PBKDF2-SHA256';
  createdAt: string;
  updatedAt: string;
}

export type UserRole = 'user' | 'admin';

export interface AuthUserInfo {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface ManagerSessionInfo {
  authenticated: boolean;
  managerId: string;
  managerName: string;
  email?: string;
  role?: UserRole;
  loggedInAt: number;
  expiresAt: number;
}

export interface EnrichedRecord {
  id: string;
  rowIndex: number;
  /** Effective raw record combining original CSV values with any active manager overrides */
  raw: Record<string, string>;
  /** Untouched original CSV values preserved for verification and comparison */
  originalRaw: Record<string, string>;
  hasManagerOverride: boolean;
  overrideUpdatedAt?: string;
  // Read-only resolved fields from effective original CSV columns
  name: string;
  specialty: string;
  phoneRaw: string;
  address: string;
  notes: string;
  metadata: RecordMetadata;
  // Pre-normalized text blob for ultra-fast local search
  searchBlob: string;
  normalizedName: string;
  phoneDigitsBlob: string;
}

export interface CategoryDefinition {
  id: MainCategoryId;
  labelAr: string;
  shortLabelAr: string;
  descriptionAr: string;
  color: string;
  markerColor: string;
}

export interface DirectoryStats {
  totalRecords: number;
  doctorsCount: number;
  facilitiesCount: number;
  specialtiesCount: number;
  recordsWithPhoneCount: number;
  totalPhoneNumbersCount: number;
  mappedRecordsCount: number;
  exactLocationsCount: number;
  approximateLocationsCount: number;
  unavailableLocationsCount: number;
  categoryCounts: Record<MainCategoryId, number>;
}

export type SortMode = 'relevance' | 'name-asc' | 'name-desc' | 'category';

export interface SearchFilters {
  query: string;
  category: MainCategoryId | 'all';
  specialty: string;
  areaId: string;
  entityType: 'all' | EntityType;
  onlyWithPhone: boolean;
  sortBy: SortMode;
}

export interface FavoriteItem {
  id: string;
  addedAt: number;
}

export interface RecentViewItem {
  id: string;
  viewedAt: number;
}

export interface RecentSearchItem {
  query: string;
  searchedAt: number;
}

export interface CustomCoordinateOverride {
  recordId: string;
  lat: number;
  lng: number;
  areaNameAr?: string;
  verifiedLabel?: string;
}

export type LogoVariant = 'default' | 'minimal' | 'monogram';
export type ThemePreference = 'light' | 'dark' | 'system';
export type ColorPreset = 'navy-teal' | 'emerald-slate' | 'royal-gold';
export type FontScaleOption = 'small' | 'normal' | 'large';
export type DisplayDensity = 'comfortable' | 'compact';
export type CardLayoutMode = 'grid' | 'list';
export type SpecialtyDisplayMode = 'normalized' | 'original' | 'both';

export interface GeneralAppSettings {
  appName: string;
  appSubtitle: string;
  appDescription: string;
  logoVariant: LogoVariant;
  showBrandLogo: boolean;
  language: 'ar';
  rtl: true;
  contactPhone: string;
  contactWhatsApp: string;
  contactInstagram: string;
  contactEmail: string;
  contactAddress: string;
  aboutText: string;
  appreciationText: string;
}

export interface CategoryManagementSettings {
  hiddenCategoryIds: MainCategoryId[];
  categoryOrder: MainCategoryId[];
  specialtyDisplayMode: SpecialtyDisplayMode;
  includeNotesInSearch: boolean;
  includeOriginalSpecialtyInSearch: boolean;
}

export interface MapManagementSettings {
  enabled: boolean;
  defaultCenterKey: string;
  defaultZoom: number;
  defaultCategories: MainCategoryId[];
  showExactMarkers: boolean;
  showApproximateMarkers: boolean;
  showAreaLabels: boolean;
}

export interface AppearanceSettings {
  theme: ThemePreference;
  colorPreset: ColorPreset;
  fontScale: FontScaleOption;
  density: DisplayDensity;
  cardLayout: CardLayoutMode;
  showNavCounts: boolean;
  showQuickStatsOnHome: boolean;
}

export interface SecuritySettings {
  sessionTimeoutMinutes: number;
}

export interface AppSettings {
  /** Legacy top-level mirror kept synced with appearance.fontScale for v1/v2 compatibility */
  fontScale: FontScaleOption;
  customGeoOverrides: Record<string, CustomCoordinateOverride>;
  customGeoJsonFeatures?: FeatureCollection | null;
  general: GeneralAppSettings;
  categories: CategoryManagementSettings;
  map: MapManagementSettings;
  appearance: AppearanceSettings;
  security: SecuritySettings;
}

export type ConflictResolutionChoice = 'keep-local' | 'accept-csv';

export interface CsvOverrideConflict {
  id: string;
  recordId: string;
  recordName: string;
  header: string;
  originalValue: string;
  localOverrideValue: string;
  incomingCsvValue: string;
}

export interface InvalidCsvRow {
  rowNumber: number;
  reasonAr: string;
  rawPreview: string;
}

export interface DuplicateCsvGroup {
  key: string;
  name: string;
  specialty: string;
  count: number;
  rowNumbers: number[];
}

export interface EmptyFieldStat {
  header: string;
  emptyCount: number;
  filledCount: number;
}

export interface DatasetDiffSummary {
  valid: boolean;
  errors: string[];
  warnings: string[];
  headers: string[];
  headersMatchExact: boolean;
  totalIncoming: number;
  added: RawDirectoryRecord[];
  modified: { previous: RawDirectoryRecord; incoming: RawDirectoryRecord }[];
  removed: RawDirectoryRecord[];
  unchangedCount: number;
  conflicts: CsvOverrideConflict[];
  preservedOverrideRecordIds: string[];
  invalidRows: InvalidCsvRow[];
  duplicateGroups: DuplicateCsvGroup[];
  emptyFieldStats: EmptyFieldStat[];
  previewRows: RawDirectoryRecord[];
  incomingBundle: DatasetBundle | null;
}

export interface DatasetImportHistoryEntry {
  id: string;
  importedAt: string;
  sourceFileName: string;
  checksum: string;
  totalRecords: number;
  addedCount: number;
  modifiedCount: number;
  removedCount: number;
  invalidRowCount: number;
  duplicateGroupCount: number;
  backupSnapshotId?: string;
  managerName: string;
  isBundledReset?: boolean;
}

export interface DirectoryBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  appName: string;
  datasetMeta: {
    version: string;
    checksum: string;
    sourceFileName: string;
    headers: string[];
    totalRecords: number;
  };
  rawRecords: RawDirectoryRecord[];
  favorites: FavoriteItem[];
  recentlyViewed: RecentViewItem[];
  recentSearches: RecentSearchItem[];
  settings: AppSettings;
  /** Optional for backward compatibility with schemaVersion 1 backups */
  recordOverrides?: RecordOverride[];
  editHistory?: RecordEditHistoryEntry[];
}

export interface StoredBackupSnapshot {
  id: string;
  label: string;
  reason: 'manual' | 'pre-import' | 'pre-restore';
  createdAt: string;
  sizeBytes: number;
  recordCount: number;
  datasetVersion: string;
  sourceFileName: string;
  payload: DirectoryBackupPayload;
}

export type AdminActivityType =
  | 'settings'
  | 'csv-import'
  | 'csv-rollback'
  | 'record-edit'
  | 'backup-create'
  | 'backup-restore'
  | 'backup-delete'
  | 'security';

export interface AdminActivityEntry {
  id: string;
  timestamp: string;
  actionType: AdminActivityType;
  summaryAr: string;
  managerName: string;
}

export type AdminSectionId =
  | 'overview'
  | 'records'
  | 'general'
  | 'csv'
  | 'categories'
  | 'map'
  | 'appearance'
  | 'pwa'
  | 'backup'
  | 'security'
  | 'about';

export type NavTab =
  | 'home'
  | 'directory'
  | 'specialties'
  | 'map'
  | 'favorites'
  | 'admin';
