import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  FolderTree,
  Home,
  ListFilter,
  Map as MapIcon,
  ShieldCheck,
} from 'lucide-react';
import bundledDatasetJson from './data/bundledDataset.json';
import type {
  AdminActivityEntry,
  AppSettings,
  AuthUserInfo,
  ConflictResolutionChoice,
  CsvOverrideConflict,
  DatasetBundle,
  DatasetImportHistoryEntry,
  DirectoryBackupPayload,
  EnrichedRecord,
  FavoriteItem,
  MainCategoryId,
  ManagerSessionInfo,
  NavTab,
  RawDirectoryRecord,
  RecentSearchItem,
  RecentViewItem,
  RecordEditHistoryEntry,
  RecordOverride,
  SearchFilters,
  StoredBackupSnapshot,
} from './types/directory';
import {
  clearRecentlyViewedInDb,
  clearRecentSearchesInDb,
  DEFAULT_SETTINGS,
  initializeDirectoryDatabase,
  recordRecentViewInDb,
  saveRecentSearchInDb,
  syncServerSnapshotToLocalDb,
  toggleFavoriteInDb,
  type StoredDatasetMeta,
} from './db/indexedDb';
import {
  applyCsvUpdateApi,
  changeAdminPasswordApi,
  createManualBackupApi,
  deleteBackupSnapshotApi,
  exportBackupApi,
  fetchAdminStateApi,
  fetchAuthMeApi,
  fetchPublicBootstrapApi,
  loginAccountApi,
  logoutAccountApi,
  resetBundledDatasetApi,
  restoreBackupSnapshotApi,
  restoreExternalBackupApi,
  saveRecordOverrideApi,
  saveSettingsApi,
  updateAdminProfileApi,
} from './utils/authApi';
import { buildEnrichedRecords, computeDirectoryStats } from './utils/classifier';
import { resolveCsvUpdateOverrides } from './utils/csvManager';
import { DEFAULT_FILTERS } from './utils/search';
import { formatArabicNumber } from './utils/arabic';
import { BrandLogo } from './components/BrandLogo';
import { AppFooter } from './components/AppFooter';
import { ConnectionStatusBadge, PWAInstallButton } from './components/PWAInstallButton';
import { WhatsAppBookingModal } from './components/WhatsAppBookingModal';
import { RecordEditModal } from './components/RecordEditModal';
import { HomeView } from './views/HomeView';
import { DirectoryView } from './views/DirectoryView';
import { SpecialtiesView } from './views/SpecialtiesView';
import { RecordDetailView } from './views/RecordDetailView';
import { BasraMapView } from './views/BasraMapView';
import { FavoritesView } from './views/FavoritesView';
import { AdminDashboardView } from './views/AdminDashboardView';

const BUNDLED_DATASET = bundledDatasetJson as unknown as DatasetBundle;

interface HistoryRouteState {
  tab: NavTab;
  selectedRecordId: string | null;
  focusedMapRecordId: string | null;
}

const VISITOR_NAV_ITEMS: {
  id: NavTab;
  labelAr: string;
  shortAr: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'home', labelAr: 'الرئيسية', shortAr: 'الرئيسية', icon: Home },
  { id: 'directory', labelAr: 'الدليل الطبي', shortAr: 'الدليل', icon: ListFilter },
  { id: 'specialties', labelAr: 'الاختصاصات', shortAr: 'الاختصاصات', icon: FolderTree },
  { id: 'map', labelAr: 'خريطة البصرة', shortAr: 'الخريطة', icon: MapIcon },
  { id: 'favorites', labelAr: 'المفضلة', shortAr: 'المفضلة', icon: Bookmark },
];

export default function App() {
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const [meta, setMeta] = useState<StoredDatasetMeta | null>(null);
  const [rawRecords, setRawRecords] = useState<RawDirectoryRecord[]>([]);
  const [recordOverrides, setRecordOverrides] = useState<Record<string, RecordOverride>>({});
  const [editHistory, setEditHistory] = useState<RecordEditHistoryEntry[]>([]);
  const [backups, setBackups] = useState<StoredBackupSnapshot[]>([]);
  const [importHistory, setImportHistory] = useState<DatasetImportHistoryEntry[]>([]);
  const [adminActivity, setAdminActivity] = useState<AdminActivityEntry[]>([]);

  const [currentUser, setCurrentUser] = useState<AuthUserInfo | null>(null);
  const [managerSessionInfo, setManagerSessionInfo] = useState<ManagerSessionInfo | null>(null);

  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<RecentViewItem[]>([]);
  const [recentSearches, setRecentSearches] = useState<RecentSearchItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname.replace(/\/+$/, '');
      const qTab = new URLSearchParams(window.location.search).get('tab');
      if (p === '/admin' || qTab === 'admin') return 'admin';
    }
    return 'home';
  });
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [focusedMapRecordId, setFocusedMapRecordId] = useState<string | null>(null);
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [homeSearchDraft, setHomeSearchDraft] = useState('');

  const [whatsappTarget, setWhatsappTarget] = useState<{
    recordId: string;
    phone: string;
  } | null>(null);
  const [editingState, setEditingState] = useState<{
    recordId: string;
    tab: 'edit' | 'history';
  } | null>(null);

  // Sync theme, color preset, and document title globally whenever settings change
  useEffect(() => {
    const root = document.documentElement;
    const applyTheme = () => {
      const pref = settings.appearance.theme;
      const isDark =
        pref === 'dark' ||
        (pref === 'system' &&
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.classList.toggle('dark', isDark);
    };
    applyTheme();
    root.dataset.colorPreset = settings.appearance.colorPreset;
    root.dataset.density = settings.appearance.density;
    if (settings.general.appName) {
      document.title = `${settings.general.appName} — ${settings.general.appSubtitle || 'Basra Medical Directory'}`;
    }

    if (settings.appearance.theme === 'system' && typeof window !== 'undefined') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => applyTheme();
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
  }, [settings]);

  // Redirect away from map tab if manager disables map visibility
  useEffect(() => {
    if (!settings.map.enabled && activeTab === 'map') {
      setActiveTab('home');
    }
  }, [settings.map.enabled, activeTab]);

  const mirrorPublishedDirectoryOffline = useCallback(
    async (
      nextMeta: StoredDatasetMeta,
      nextRaw: RawDirectoryRecord[],
      nextOverrides: Record<string, RecordOverride>,
      nextSettings: AppSettings
    ) => {
      try {
        const { metadataList } = buildEnrichedRecords(
          nextRaw,
          nextMeta.headers,
          nextSettings.customGeoOverrides,
          nextOverrides,
          {
            includeNotesInSearch: nextSettings.categories.includeNotesInSearch,
            includeOriginalSpecialtyInSearch:
              nextSettings.categories.includeOriginalSpecialtyInSearch,
          }
        );
        await syncServerSnapshotToLocalDb({
          meta: nextMeta,
          rawRecords: nextRaw,
          recordOverrides: nextOverrides,
          settings: nextSettings,
          metadataList,
        });
      } catch {
        // Non-fatal: server remains authoritative
      }
    },
    []
  );

  const loadAuthorizedAdminState = useCallback(async () => {
    const adminData = await fetchAdminStateApi();
    setMeta(adminData.meta);
    setRawRecords(adminData.rawRecords);
    setRecordOverrides(adminData.recordOverrides);
    setEditHistory(adminData.editHistory);
    setSettings(adminData.settings);
    setBackups(adminData.backups);
    setImportHistory(adminData.importHistory);
    setAdminActivity(adminData.adminActivity);
    void mirrorPublishedDirectoryOffline(
      adminData.meta,
      adminData.rawRecords,
      adminData.recordOverrides,
      adminData.settings
    );
  }, [mirrorPublishedDirectoryOffline]);

  // Hydrate offline IndexedDB first for instant offline boot, then sync public snapshot & server session
  const hydrateDatabase = useCallback(async () => {
    setLoading(true);
    setInitError(null);
    try {
      const state = await initializeDirectoryDatabase(
        BUNDLED_DATASET,
        (records, headers, currentSettings, overrides) =>
          buildEnrichedRecords(records, headers, currentSettings.customGeoOverrides, overrides, {
            includeNotesInSearch: currentSettings.categories.includeNotesInSearch,
            includeOriginalSpecialtyInSearch:
              currentSettings.categories.includeOriginalSpecialtyInSearch,
          }).metadataList
      );
      setMeta(state.meta);
      setRawRecords(state.rawRecords);
      setRecordOverrides(state.recordOverrides);
      setFavorites(state.favorites);
      setRecentlyViewed(state.recentlyViewed);
      setRecentSearches(state.recentSearches);
      setSettings(state.settings);

      const params = new URLSearchParams(window.location.search);
      const deepRecord = params.get('record');
      if (deepRecord && state.rawRecords.some((r) => r.id === deepRecord)) {
        setSelectedRecordId(deepRecord);
      }

      // Sync latest server-authoritative directory snapshot and verify server session (when online)
      const [bootstrapResult, authResult] = await Promise.allSettled([
        fetchPublicBootstrapApi(),
        fetchAuthMeApi(),
      ]);

      if (bootstrapResult.status === 'fulfilled') {
        const pub = bootstrapResult.value;
        setMeta(pub.meta);
        setRawRecords(pub.rawRecords);
        setRecordOverrides(pub.recordOverrides);
        setSettings(pub.settings);
        void mirrorPublishedDirectoryOffline(
          pub.meta,
          pub.rawRecords,
          pub.recordOverrides,
          pub.settings
        );
      }

      if (authResult.status === 'fulfilled') {
        const auth = authResult.value;
        setCurrentUser(auth.user);
        setManagerSessionInfo(auth.user?.role === 'admin' ? auth.session : null);

        if (auth.authenticated && auth.user?.role === 'admin') {
          try {
            await loadAuthorizedAdminState();
          } catch {
            setCurrentUser(null);
            setManagerSessionInfo(null);
          }
        }
      }
    } catch (err) {
      console.error('Failed to initialize offline directory database:', err);
      setInitError(
        'تعذر تهيئة قاعدة البيانات المحلية (IndexedDB). يرجى التأكد من أن المتصفح يسمح بالتخزين المحلي ثم إعادة المحاولة.'
      );
    } finally {
      setLoading(false);
    }
  }, [loadAuthorizedAdminState, mirrorPublishedDirectoryOffline]);

  useEffect(() => {
    void hydrateDatabase();
  }, [hydrateDatabase]);

  // Browser Back/Forward support
  useEffect(() => {
    const initialState: HistoryRouteState = {
      tab: activeTab,
      selectedRecordId,
      focusedMapRecordId,
    };
    window.history.replaceState(initialState, '');

    const onPopState = (event: PopStateEvent) => {
      const state = event.state as HistoryRouteState | null;
      if (state) {
        setActiveTab(state.tab ?? 'home');
        setSelectedRecordId(state.selectedRecordId ?? null);
        setFocusedMapRecordId(state.focusedMapRecordId ?? null);
      } else {
        const p = window.location.pathname.replace(/\/+$/, '');
        setActiveTab(p === '/admin' ? 'admin' : 'home');
        setSelectedRecordId(null);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushRoute = useCallback(
    (nextTab: NavTab, nextRecordId: string | null, nextMapFocusId: string | null = null) => {
      setActiveTab(nextTab);
      setSelectedRecordId(nextRecordId);
      setFocusedMapRecordId(nextMapFocusId);
      const routeState: HistoryRouteState = {
        tab: nextTab,
        selectedRecordId: nextRecordId,
        focusedMapRecordId: nextMapFocusId,
      };
      const nextUrl = nextTab === 'admin' ? '/admin' : '/';
      window.history.pushState(routeState, '', nextUrl);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    []
  );

  // Derived enriched records & live computed statistics (raw CSV + separate manager overrides)
  const enrichedRecords = useMemo(() => {
    if (!meta || rawRecords.length === 0) return [];
    return buildEnrichedRecords(
      rawRecords,
      meta.headers,
      settings.customGeoOverrides,
      recordOverrides,
      {
        includeNotesInSearch: settings.categories.includeNotesInSearch,
        includeOriginalSpecialtyInSearch: settings.categories.includeOriginalSpecialtyInSearch,
      }
    ).records;
  }, [
    rawRecords,
    meta,
    settings.customGeoOverrides,
    settings.categories.includeNotesInSearch,
    settings.categories.includeOriginalSpecialtyInSearch,
    recordOverrides,
  ]);

  const recordMap = useMemo(
    () => new Map(enrichedRecords.map((r) => [r.id, r])),
    [enrichedRecords]
  );

  const rawRecordMap = useMemo(
    () => new Map(rawRecords.map((r) => [r.id, r])),
    [rawRecords]
  );

  const stats = useMemo(() => computeDirectoryStats(enrichedRecords), [enrichedRecords]);
  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.id)), [favorites]);

  const favoriteRecords = useMemo(
    () =>
      favorites
        .map((f) => recordMap.get(f.id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r)),
    [favorites, recordMap]
  );

  const recentlyViewedRecords = useMemo(
    () =>
      recentlyViewed
        .map((v) => recordMap.get(v.id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r)),
    [recentlyViewed, recordMap]
  );

  const selectedRecord = selectedRecordId ? recordMap.get(selectedRecordId) ?? null : null;
  const isManagerAuthenticated = Boolean(
    currentUser?.role === 'admin' && managerSessionInfo?.authenticated
  );

  const selectedRecordHistoryCount = useMemo(() => {
    if (!selectedRecord) return 0;
    return editHistory.filter((h) => h.recordId === selectedRecord.id).length;
  }, [selectedRecord, editHistory]);

  const editingRecord = editingState ? recordMap.get(editingState.recordId) ?? null : null;
  const editingRecordHistory = useMemo(() => {
    if (!editingState) return [];
    return editHistory.filter((h) => h.recordId === editingState.recordId);
  }, [editingState, editHistory]);

  const whatsappRecord = whatsappTarget ? recordMap.get(whatsappTarget.recordId) ?? null : null;

  // Navigation & Visitor Handlers
  const handleNavigate = useCallback(
    (tab: NavTab) => {
      pushRoute(tab, null, tab === 'map' ? focusedMapRecordId : null);
    },
    [pushRoute, focusedMapRecordId]
  );

  const handleSelectRecord = useCallback(
    (recordId: string) => {
      pushRoute(activeTab, recordId, focusedMapRecordId);
      void recordRecentViewInDb(recordId).then(setRecentlyViewed);
    },
    [activeTab, focusedMapRecordId, pushRoute]
  );

  const handleCloseRecordDetail = useCallback(() => {
    setSelectedRecordId(null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenOnMap = useCallback(
    (recordId: string) => {
      if (!settings.map.enabled) return;
      pushRoute('map', null, recordId);
    },
    [pushRoute, settings.map.enabled]
  );

  const handleToggleFavorite = useCallback((recordId: string) => {
    void toggleFavoriteInDb(recordId).then(setFavorites);
  }, []);

  const handleCommitSearch = useCallback((query: string) => {
    if (query.trim().length >= 2) {
      void saveRecentSearchInDb(query).then(setRecentSearches);
    }
  }, []);

  const handleHomeSearchSubmit = useCallback(
    (query: string) => {
      setHomeSearchDraft(query);
      setFilters({ ...DEFAULT_FILTERS, query });
      handleCommitSearch(query);
      pushRoute('directory', null, null);
    },
    [handleCommitSearch, pushRoute]
  );

  const handleSelectCategory = useCallback(
    (category: MainCategoryId) => {
      setFilters({ ...DEFAULT_FILTERS, category });
      pushRoute('directory', null, null);
    },
    [pushRoute]
  );

  const handleSelectSpecialty = useCallback(
    (specialty: string) => {
      setFilters({ ...DEFAULT_FILTERS, specialty });
      pushRoute('directory', null, null);
    },
    [pushRoute]
  );

  const handleSelectArea = useCallback(
    (areaId: string) => {
      setFilters({ ...DEFAULT_FILTERS, areaId });
      pushRoute('directory', null, null);
    },
    [pushRoute]
  );

  const handleClearRecentSearches = useCallback(() => {
    void clearRecentSearchesInDb().then(() => setRecentSearches([]));
  }, []);

  const handleClearRecentlyViewed = useCallback(() => {
    void clearRecentlyViewedInDb().then(() => setRecentlyViewed([]));
  }, []);

  const handleOpenWhatsApp = useCallback((record: EnrichedRecord, phone: string) => {
    setWhatsappTarget({ recordId: record.id, phone });
  }, []);

  // Server-Enforced Auth & Protected Admin Handlers
  const handleOpenEditRecord = useCallback(
    (recordId: string, tab: 'edit' | 'history' = 'edit') => {
      if (!isManagerAuthenticated) return;
      setEditingState({ recordId, tab });
    },
    [isManagerAuthenticated]
  );

  const handleLogin = useCallback(
    async (email: string, password: string) => {
      const res = await loginAccountApi({ email, password });
      setCurrentUser(res.user);
      if (res.user.role === 'admin') {
        setManagerSessionInfo(res.session);
        await loadAuthorizedAdminState();
      } else {
        setManagerSessionInfo(null);
        setEditHistory([]);
        setBackups([]);
        setImportHistory([]);
        setAdminActivity([]);
      }
    },
    [loadAuthorizedAdminState]
  );

  const handleLogout = useCallback(async () => {
    await logoutAccountApi();
    setCurrentUser(null);
    setManagerSessionInfo(null);
    setEditingState(null);
    setEditHistory([]);
    setBackups([]);
    setImportHistory([]);
    setAdminActivity([]);
  }, []);

  const handleUpdateManagerProfile = useCallback(async (newDisplayName: string) => {
    const res = await updateAdminProfileApi(newDisplayName);
    setCurrentUser(res.user);
    setManagerSessionInfo(res.session);
    setAdminActivity(res.adminActivity);
  }, []);

  const handleChangePassword = useCallback(
    async (currentPassword: string, newPassword: string, newManagerName?: string) => {
      const res = await changeAdminPasswordApi({
        currentPassword,
        newPassword,
        managerName: newManagerName,
      });
      setCurrentUser(res.user);
      setManagerSessionInfo(res.session);
      setAdminActivity(res.adminActivity);
    },
    []
  );

  const handleSaveRecordOverride = useCallback(
    async (
      recordId: string,
      proposedValues: Record<string, string>,
      actionType: 'edit' | 'restore' = 'edit',
      restoredFromHistoryId?: string
    ) => {
      if (!meta) return;
      const result = await saveRecordOverrideApi({
        recordId,
        proposedValues,
        actionType,
        restoredFromHistoryId,
      });
      setRecordOverrides(result.recordOverrides);
      setEditHistory(result.editHistory);
      setAdminActivity(result.adminActivity);
      void mirrorPublishedDirectoryOffline(meta, rawRecords, result.recordOverrides, settings);
    },
    [meta, rawRecords, settings, mirrorPublishedDirectoryOffline]
  );

  const handleSaveSettings = useCallback(
    async (next: AppSettings, summaryAr: string) => {
      const saved = await saveSettingsApi(next, summaryAr);
      setSettings(saved.settings);
      setAdminActivity(saved.adminActivity);
      if (meta) {
        void mirrorPublishedDirectoryOffline(meta, rawRecords, recordOverrides, saved.settings);
      }
    },
    [meta, rawRecords, recordOverrides, mirrorPublishedDirectoryOffline]
  );

  const handleApplyCsvUpdate = useCallback(
    async (
      bundle: DatasetBundle,
      conflicts: CsvOverrideConflict[],
      choices: Record<string, ConflictResolutionChoice>,
      importStats: {
        addedCount: number;
        modifiedCount: number;
        removedCount: number;
        invalidRowCount: number;
        duplicateGroupCount: number;
      }
    ) => {
      const { nextOverrides, resolutionHistory } = resolveCsvUpdateOverrides(
        bundle,
        recordOverrides,
        conflicts,
        choices,
        currentUser?.id ?? 'admin',
        currentUser?.name ?? 'مدير الدليل'
      );
      const result = await applyCsvUpdateApi({
        bundle,
        nextOverrides,
        resolutionHistory,
        importStats,
      });
      setMeta(result.meta);
      setRawRecords(result.rawRecords);
      setRecordOverrides(result.recordOverrides);
      setEditHistory(result.editHistory);
      setBackups(result.backups);
      setImportHistory(result.importHistory);
      setAdminActivity(result.adminActivity);
      setFilters(DEFAULT_FILTERS);
      void mirrorPublishedDirectoryOffline(
        result.meta,
        result.rawRecords,
        result.recordOverrides,
        settings
      );
    },
    [recordOverrides, currentUser, settings, mirrorPublishedDirectoryOffline]
  );

  const handleResetToBundledDataset = useCallback(async () => {
    const result = await resetBundledDatasetApi();
    setMeta(result.meta);
    setRawRecords(result.rawRecords);
    setRecordOverrides(result.recordOverrides);
    setEditHistory(result.editHistory);
    setBackups(result.backups);
    setImportHistory(result.importHistory);
    setAdminActivity(result.adminActivity);
    setFilters(DEFAULT_FILTERS);
    void mirrorPublishedDirectoryOffline(
      result.meta,
      result.rawRecords,
      result.recordOverrides,
      settings
    );
  }, [settings, mirrorPublishedDirectoryOffline]);

  const handleCreateManualBackup = useCallback(async (label?: string) => {
    const res = await createManualBackupApi(label);
    setBackups(res.backups);
    setAdminActivity(res.adminActivity);
  }, []);

  const handleDeleteBackupSnapshot = useCallback(async (backupId: string) => {
    const res = await deleteBackupSnapshotApi(backupId);
    setBackups(res.backups);
    setAdminActivity(res.adminActivity);
  }, []);

  const handleRestoreBackupSnapshot = useCallback(
    async (snapshot: StoredBackupSnapshot, isDatasetRollback: boolean) => {
      const hydrated = await restoreBackupSnapshotApi(snapshot.id, isDatasetRollback);
      setMeta(hydrated.meta);
      setRawRecords(hydrated.rawRecords);
      setRecordOverrides(hydrated.recordOverrides);
      setEditHistory(hydrated.editHistory);
      setSettings(hydrated.settings);
      setBackups(hydrated.backups);
      setImportHistory(hydrated.importHistory);
      setAdminActivity(hydrated.adminActivity);
      setFilters(DEFAULT_FILTERS);
      void mirrorPublishedDirectoryOffline(
        hydrated.meta,
        hydrated.rawRecords,
        hydrated.recordOverrides,
        hydrated.settings
      );
    },
    [mirrorPublishedDirectoryOffline]
  );

  const handleRestoreExternalBackup = useCallback(
    async (payload: DirectoryBackupPayload) => {
      const hydrated = await restoreExternalBackupApi(payload);
      setMeta(hydrated.meta);
      setRawRecords(hydrated.rawRecords);
      setRecordOverrides(hydrated.recordOverrides);
      setEditHistory(hydrated.editHistory);
      setSettings(hydrated.settings);
      setBackups(hydrated.backups);
      setImportHistory(hydrated.importHistory);
      setAdminActivity(hydrated.adminActivity);
      setFilters(DEFAULT_FILTERS);
      void mirrorPublishedDirectoryOffline(
        hydrated.meta,
        hydrated.rawRecords,
        hydrated.recordOverrides,
        hydrated.settings
      );
    },
    [mirrorPublishedDirectoryOffline]
  );

  const handleExportBackup = useCallback(() => exportBackupApi(), []);

  // Branded Loading Screen
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1522] flex flex-col items-center justify-center p-6 text-center">
        <BrandLogo size={76} className="shadow-lg rounded-3xl" />
        <h1 className="mt-5 text-2xl font-extrabold text-[#102A43] dark:text-white">
          دليل عيادات البصرة
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          جارٍ تجهيز قاعدة البيانات الطبية المحلية للعمل بدون إنترنت...
        </p>
        <div className="mt-6 h-1.5 w-48 overflow-hidden rounded-full bg-[#E9EFF4] dark:bg-slate-800">
          <div className="h-full w-1/2 rounded-full bg-[#0D9488] animate-pulse" />
        </div>
      </div>
    );
  }

  // Initialization Error Recovery Screen
  if (initError || !meta) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1522] flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-6 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-[#102A43] dark:text-white">
            تعذر تحميل قاعدة البيانات المحلية
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {initError}
          </p>
          <button
            type="button"
            onClick={() => void hydrateDatabase()}
            className="mt-5 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2.5 text-sm font-bold text-white"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  // Clean visitor navigation (NO Settings tab exposed to visitors; Map hidden if disabled by manager)
  const visibleVisitorNav = VISITOR_NAV_ITEMS.filter(
    (item) => item.id !== 'map' || settings.map.enabled
  );

  const fontScaleClass =
    settings.appearance.fontScale === 'large'
      ? 'text-[17px]'
      : settings.appearance.fontScale === 'small'
        ? 'text-[14px]'
        : '';

  return (
    <div
      className={`min-h-screen bg-[#F8FAFC] dark:bg-[#0B1522] text-[#1E293B] dark:text-slate-100 flex flex-col lg:flex-row ${fontScaleClass}`}
    >
      {/* Desktop RTL Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white dark:bg-slate-900 border-l border-[#E9EFF4] dark:border-slate-800">
        <div className="p-5 border-b border-[#E9EFF4] dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="flex items-center gap-3 text-right w-full group"
          >
            {settings.general.showBrandLogo && (
              <BrandLogo
                size={42}
                variant={settings.general.logoVariant}
                className="shrink-0 rounded-xl shadow-xs"
              />
            )}
            <div className="min-w-0">
              <div className="text-base font-extrabold text-[#102A43] dark:text-white truncate group-hover:text-[#0D9488] transition-colors">
                {settings.general.appName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {settings.general.appSubtitle}
              </div>
            </div>
          </button>
        </div>

        {/* Visitor Navigation */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="التنقل الرئيسي">
          {visibleVisitorNav.map((item) => {
            const Icon = item.icon;
            const isActive = !selectedRecord && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold transition-colors ${
                  isActive
                    ? 'bg-[#102A43] dark:bg-[#0D9488] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 hover:text-[#102A43] dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4.5 h-4.5 shrink-0 ${
                      isActive ? 'text-[#5EEAD4] dark:text-white' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.labelAr}</span>
                </span>
                {settings.appearance.showNavCounts &&
                  item.id === 'favorites' &&
                  favorites.length > 0 && (
                    <span
                      className={`text-xs tabular-nums ${
                        isActive ? 'text-[#C5A46D] dark:text-white' : 'text-slate-400'
                      }`}
                    >
                      {formatArabicNumber(favorites.length)}
                    </span>
                  )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Local Record Count (Install button relocated to Top Toolbar) */}
        {settings.appearance.showNavCounts && (
          <div className="p-4 border-t border-[#E9EFF4] dark:border-slate-800">
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
              <div className="font-bold text-[#102A43] dark:text-white tabular-nums">
                {formatArabicNumber(stats.totalRecords)} سجل طبي محلي
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                قاعدة بيانات محلية تعمل دون اتصال
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Compact Header (56px) — Brand + Install + Online/Offline Status + Admin Button */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-[#E9EFF4] dark:border-slate-800 px-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => handleNavigate('home')}
          className="flex items-center gap-2 min-w-0 text-right"
        >
          {settings.general.showBrandLogo && (
            <BrandLogo
              size={30}
              variant={settings.general.logoVariant}
              className="shrink-0 rounded-lg"
            />
          )}
          <span className="text-sm font-extrabold text-[#102A43] dark:text-white truncate">
            {settings.general.appName}
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton variant="toolbar-compact" />
          <ConnectionStatusBadge compact />
          <button
            type="button"
            onClick={() => handleNavigate('admin')}
            aria-label="إدارة التطبيق"
            aria-current={!selectedRecord && activeTab === 'admin' ? 'page' : undefined}
            className={`h-9 w-9 flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
              !selectedRecord && activeTab === 'admin'
                ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-transparent'
                : isManagerAuthenticated
                  ? 'bg-[#0D9488]/15 text-[#0D9488] dark:text-[#5EEAD4] border-[#0D9488]/30'
                  : 'text-slate-600 dark:text-slate-300 border-[#E9EFF4] dark:border-slate-800 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="w-4.5 h-4.5" />
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 pt-4 lg:pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-8">
        <div className="mx-auto max-w-6xl">
          {/* Desktop Top Utility Bar — Install App + Online/Offline Status + Admin Button */}
          <div className="hidden lg:flex items-center justify-end gap-2.5 mb-4">
            <PWAInstallButton variant="toolbar" />
            <ConnectionStatusBadge />
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              aria-current={!selectedRecord && activeTab === 'admin' ? 'page' : undefined}
              className={`h-9 inline-flex items-center gap-2 rounded-xl px-3.5 text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                !selectedRecord && activeTab === 'admin'
                  ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-transparent shadow-xs'
                  : isManagerAuthenticated
                    ? 'bg-[#0D9488]/10 text-[#0F766E] dark:text-[#5EEAD4] border-[#0D9488]/30 hover:bg-[#0D9488]/15'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-[#E9EFF4] dark:border-slate-800 hover:text-[#102A43] dark:hover:text-white hover:border-slate-300'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>إدارة التطبيق</span>
              {isManagerAuthenticated && (
                <span className="rounded-md bg-[#0D9488]/20 px-1.5 py-0.5 text-[10px]">مدير</span>
              )}
            </button>
          </div>
          {selectedRecord ? (
            <RecordDetailView
              record={selectedRecord}
              allRecords={enrichedRecords}
              headers={meta.headers}
              isFavorite={favoriteIds.has(selectedRecord.id)}
              isManagerAuthenticated={isManagerAuthenticated}
              recordHistoryCount={selectedRecordHistoryCount}
              mapEnabled={settings.map.enabled}
              onBack={handleCloseRecordDetail}
              onToggleFavorite={handleToggleFavorite}
              onOpenOnMap={handleOpenOnMap}
              onSelectRecord={handleSelectRecord}
              onSelectSpecialty={handleSelectSpecialty}
              onOpenWhatsApp={handleOpenWhatsApp}
              onEditRecord={handleOpenEditRecord}
            />
          ) : activeTab === 'home' ? (
            <HomeView
              records={enrichedRecords}
              stats={stats}
              settings={settings}
              recentSearches={recentSearches}
              recentlyViewedRecords={recentlyViewedRecords}
              favoritesCount={favorites.length}
              searchDraft={homeSearchDraft}
              onSearchDraftChange={setHomeSearchDraft}
              onSearchSubmit={handleHomeSearchSubmit}
              onSelectCategory={handleSelectCategory}
              onSelectSpecialty={handleSelectSpecialty}
              onSelectArea={handleSelectArea}
              onSelectRecord={handleSelectRecord}
              onNavigate={handleNavigate}
              onClearRecentSearches={handleClearRecentSearches}
            />
          ) : activeTab === 'directory' ? (
            <DirectoryView
              records={enrichedRecords}
              stats={stats}
              settings={settings}
              filters={filters}
              onFiltersChange={setFilters}
              onCommitSearch={handleCommitSearch}
              favoriteIds={favoriteIds}
              onSelectRecord={handleSelectRecord}
              onToggleFavorite={handleToggleFavorite}
              onOpenWhatsApp={handleOpenWhatsApp}
              recentSearches={recentSearches}
              onClearRecentSearches={handleClearRecentSearches}
            />
          ) : activeTab === 'specialties' ? (
            <SpecialtiesView
              records={enrichedRecords}
              onSelectSpecialty={handleSelectSpecialty}
            />
          ) : activeTab === 'map' && settings.map.enabled ? (
            <BasraMapView
              records={enrichedRecords}
              stats={stats}
              focusedRecordId={focusedMapRecordId}
              customGeoJsonFeatures={settings.customGeoJsonFeatures}
              mapSettings={settings.map}
              onClearFocusedRecord={() => setFocusedMapRecordId(null)}
              onSelectRecord={handleSelectRecord}
              onOpenWhatsApp={handleOpenWhatsApp}
              onOpenDirectory={() => handleNavigate('directory')}
            />
          ) : activeTab === 'favorites' ? (
            <FavoritesView
              favoriteRecords={favoriteRecords}
              recentlyViewedRecords={recentlyViewedRecords}
              favoriteIds={favoriteIds}
              settings={settings}
              onSelectRecord={handleSelectRecord}
              onToggleFavorite={handleToggleFavorite}
              onOpenWhatsApp={handleOpenWhatsApp}
              onClearRecentlyViewed={handleClearRecentlyViewed}
              onBrowseDirectory={() => handleNavigate('directory')}
            />
          ) : (
            <AdminDashboardView
              currentUser={currentUser}
              session={managerSessionInfo}
              meta={meta}
              rawRecords={rawRecords}
              records={enrichedRecords}
              stats={stats}
              settings={settings}
              recordOverrides={recordOverrides}
              editHistory={editHistory}
              backups={backups}
              importHistory={importHistory}
              adminActivity={adminActivity}
              onLogin={handleLogin}
              onLogout={handleLogout}
              onReturnHome={() => handleNavigate('home')}
              onUpdateManagerProfile={handleUpdateManagerProfile}
              onChangePassword={handleChangePassword}
              onSaveSettings={handleSaveSettings}
              onApplyCsvUpdate={handleApplyCsvUpdate}
              onResetToBundledDataset={handleResetToBundledDataset}
              onCreateManualBackup={handleCreateManualBackup}
              onDeleteBackupSnapshot={handleDeleteBackupSnapshot}
              onRestoreBackupSnapshot={handleRestoreBackupSnapshot}
              onExportBackup={handleExportBackup}
              onRestoreExternalBackup={handleRestoreExternalBackup}
              onSelectRecord={handleSelectRecord}
              onEditRecord={handleOpenEditRecord}
            />
          )}

          {/* Persistent Global Footer across all views */}
          <AppFooter settings={settings} />
        </div>
      </main>

      {/* Mobile Compact Bottom Navigation (64px + safe-area) — Clean visitor-only items */}
      <nav
        aria-label="التنقل السفلي"
        className={`lg:hidden fixed bottom-0 inset-x-0 z-30 min-h-[64px] pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-t border-[#E9EFF4] dark:border-slate-800 px-1 grid items-center ${
          visibleVisitorNav.length === 4 ? 'grid-cols-4' : 'grid-cols-5'
        }`}
      >
        {visibleVisitorNav.map((item) => {
          const Icon = item.icon;
          const isActive = !selectedRecord && activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
                isActive
                  ? 'text-[#0D9488] dark:text-[#5EEAD4] font-bold'
                  : 'text-slate-500 dark:text-slate-400 font-medium'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {item.id === 'favorites' && favorites.length > 0 && (
                  <span className="absolute -top-1.5 -left-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C5A46D] text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {favorites.length > 99 ? '99+' : favorites.length}
                  </span>
                )}
              </div>
              <span className="text-[11px] leading-tight whitespace-nowrap">{item.shortAr}</span>
            </button>
          );
        })}
      </nav>

      {/* Direct WhatsApp Booking Modal */}
      {whatsappTarget && whatsappRecord && (
        <WhatsAppBookingModal
          record={whatsappRecord}
          initialPhone={whatsappTarget.phone}
          onClose={() => setWhatsappTarget(null)}
        />
      )}

      {/* Manager-Only Record Editing & Audit History Modal */}
      {isManagerAuthenticated && editingState && editingRecord && (
        <RecordEditModal
          record={editingRecord}
          headers={meta.headers}
          history={editingRecordHistory}
          initialTab={editingState.tab}
          onSave={(proposedValues, actionType, restoredFromHistoryId) =>
            handleSaveRecordOverride(
              editingRecord.id,
              proposedValues,
              actionType,
              restoredFromHistoryId
            )
          }
          onClose={() => setEditingState(null)}
        />
      )}
    </div>
  );
}
