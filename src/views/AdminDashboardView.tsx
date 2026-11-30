import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Check,
  Database,
  FileSpreadsheet,
  FolderTree,
  Info,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Palette,
  Pencil,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AdminActivityEntry,
  AdminSectionId,
  AppSettings,
  AuthUserInfo,
  ConflictResolutionChoice,
  CsvOverrideConflict,
  DatasetBundle,
  DatasetImportHistoryEntry,
  DirectoryBackupPayload,
  DirectoryStats,
  EnrichedRecord,
  ManagerSessionInfo,
  RawDirectoryRecord,
  RecordEditHistoryEntry,
  RecordOverride,
  StoredBackupSnapshot,
} from '../types/directory';
import type { StoredDatasetMeta } from '../db/indexedDb';
import { normalizeArabic } from '../utils/arabic';
import { AdminOverviewPanel } from './admin/AdminOverviewPanel';
import { AdminRecordsPanel } from './admin/AdminRecordsPanel';
import { AdminCsvPanel } from './admin/AdminCsvPanel';
import { AdminGeneralAndAppearancePanel } from './admin/AdminGeneralAndAppearancePanel';
import { AdminCategoriesAndMapPanel } from './admin/AdminCategoriesAndMapPanel';
import { AdminPwaBackupSecurityPanel } from './admin/AdminPwaBackupSecurityPanel';

interface AdminDashboardViewProps {
  currentUser: AuthUserInfo | null;
  session: ManagerSessionInfo | null;
  meta: StoredDatasetMeta;
  rawRecords: RawDirectoryRecord[];
  records: EnrichedRecord[];
  stats: DirectoryStats;
  settings: AppSettings;
  recordOverrides: Record<string, RecordOverride>;
  editHistory: RecordEditHistoryEntry[];
  backups: StoredBackupSnapshot[];
  importHistory: DatasetImportHistoryEntry[];
  adminActivity: AdminActivityEntry[];
  onLogin: (email: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onReturnHome: () => void;
  onUpdateManagerProfile: (newName: string) => Promise<void>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string,
    newManagerName?: string
  ) => Promise<void>;
  onSaveSettings: (next: AppSettings, summaryAr: string) => Promise<void>;
  onApplyCsvUpdate: (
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
  ) => Promise<void>;
  onResetToBundledDataset: () => Promise<void>;
  onCreateManualBackup: (label?: string) => Promise<void>;
  onDeleteBackupSnapshot: (backupId: string) => Promise<void>;
  onRestoreBackupSnapshot: (
    snapshot: StoredBackupSnapshot,
    isDatasetRollback: boolean
  ) => Promise<void>;
  onExportBackup: () => Promise<DirectoryBackupPayload>;
  onRestoreExternalBackup: (payload: DirectoryBackupPayload) => Promise<void>;
  onSelectRecord: (recordId: string) => void;
  onEditRecord: (recordId: string, tab?: 'edit' | 'history') => void;
}

interface AdminNavItem {
  id: AdminSectionId;
  labelAr: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_SECTIONS: AdminNavItem[] = [
  {
    id: 'overview',
    labelAr: 'نظرة عامة',
    keywords: 'احصائيات ملخص لوحة التحكم السجلات التخزين',
    icon: LayoutDashboard,
  },
  {
    id: 'records',
    labelAr: 'إدارة السجلات والتعديلات',
    keywords: 'تعديل طبيب عيادة صيدلية مختبر مستشفى سجل التدقيق',
    icon: Pencil,
  },
  {
    id: 'csv',
    labelAr: 'بيانات CSV والدليل',
    keywords: 'استيراد استبدال ملف csv مقارنة مكرر استعادة سابقة',
    icon: FileSpreadsheet,
  },
  {
    id: 'general',
    labelAr: 'الإعدادات العامة',
    keywords: 'اسم التطبيق شعار وصف تواصل نبذة لغة rtl',
    icon: Sliders,
  },
  {
    id: 'categories',
    labelAr: 'الأقسام والاختصاصات',
    keywords: 'ترتيب اخفاء اختصاص تصنيف بحث',
    icon: FolderTree,
  },
  {
    id: 'map',
    labelAr: 'إعدادات الخريطة',
    keywords: 'خريطة البصرة pmtiles geojson احداثيات تكبير مركز',
    icon: MapIcon,
  },
  {
    id: 'appearance',
    labelAr: 'المظهر والعرض',
    keywords: 'وضع داكن فاتح الوان خط حجم كثافة بطاقات شبكة قائمة',
    icon: Palette,
  },
  {
    id: 'pwa',
    labelAr: 'تطبيق الويب والعمل دون إنترنت',
    keywords: 'pwa تثبيت اوفلاين service worker cache storage',
    icon: WifiOff,
  },
  {
    id: 'backup',
    labelAr: 'النسخ الاحتياطي والاستعادة',
    keywords: 'نسخة احتياطية json استعادة تصدير حذف',
    icon: Archive,
  },
  {
    id: 'security',
    labelAr: 'حساب المدير والأمان',
    keywords: 'كلمة المرور تسجيل خروج جلسة قفل تلقائي امان',
    icon: KeyRound,
  },
  {
    id: 'about',
    labelAr: 'معلومات التطبيق',
    keywords: 'اصدار نسخة النظام معلومات',
    icon: Info,
  },
];

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentUser,
  session,
  meta,
  rawRecords,
  records,
  stats,
  settings,
  recordOverrides,
  editHistory,
  backups,
  importHistory,
  adminActivity,
  onLogin,
  onLogout,
  onReturnHome,
  onUpdateManagerProfile,
  onChangePassword,
  onSaveSettings,
  onApplyCsvUpdate,
  onResetToBundledDataset,
  onCreateManualBackup,
  onDeleteBackupSnapshot,
  onRestoreBackupSnapshot,
  onExportBackup,
  onRestoreExternalBackup,
  onSelectRecord,
  onEditRecord,
}) => {
  // Owner-only sign-in state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Authenticated Admin Dashboard state
  const [activeSection, setActiveSection] = useState<AdminSectionId>('overview');
  const [sectionSearch, setSectionSearch] = useState('');
  const [notification, setNotification] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleNotify = (kind: 'success' | 'error', text: string) => {
    setNotification({ kind, text });
  };

  const filteredSections = useMemo(() => {
    const q = normalizeArabic(sectionSearch);
    if (!q) return ADMIN_SECTIONS;
    return ADMIN_SECTIONS.filter(
      (s) => normalizeArabic(s.labelAr).includes(q) || normalizeArabic(s.keywords).includes(q)
    );
  }, [sectionSearch]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!loginEmail.trim() || !loginPassword) {
      setAuthError('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setAuthLoading(true);
    try {
      await onLogin(loginEmail.trim(), loginPassword);
      setLoginPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setAuthLoading(false);
    }
  };

  // STRICT AUTHORIZATION GATE 1: Non-admin authenticated state sees explicit Access Denied
  if (currentUser && currentUser.role !== 'admin') {
    return (
      <div className="max-w-lg mx-auto py-10 space-y-6">
        <section
          role="alert"
          className="rounded-3xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 p-6 sm:p-8 shadow-xs text-center space-y-5"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400">
            <ShieldAlert className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-extrabold text-[#102A43] dark:text-white">
              غير مصرح بالوصول
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              الوصول إلى هذه الصفحة مقصور على مالك الموقع فقط.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onReturnHome}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة إلى الرئيسية</span>
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-white dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-5 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:border-red-300 hover:text-red-600"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  // STRICT AUTHORIZATION GATE 2: Owner-only sign-in form (no public registration, no setup/recovery hints)
  if (!currentUser || !session?.authenticated || currentUser.role !== 'admin') {
    return (
      <div className="max-w-md mx-auto py-10 space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#102A43] text-[#5EEAD4] shadow-sm">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#102A43] dark:text-white">إدارة التطبيق</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            تسجيل الدخول مخصص لمالك الموقع فقط.
          </p>
        </div>

        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-6 sm:p-7 shadow-xs space-y-5">
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-login-email"
                className="block text-sm font-bold text-[#102A43] dark:text-white"
              >
                البريد الإلكتروني
              </label>
              <input
                id="admin-login-email"
                type="email"
                dir="ltr"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                autoComplete="email"
                required
                placeholder="name@example.com"
                className="w-full min-h-[44px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="admin-login-pass"
                className="block text-sm font-bold text-[#102A43] dark:text-white"
              >
                كلمة المرور
              </label>
              <input
                id="admin-login-pass"
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                autoComplete="current-password"
                required
                placeholder="أدخل كلمة المرور"
                className="w-full min-h-[44px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
              />
            </div>

            {authError && (
              <p
                role="alert"
                className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300"
              >
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4 text-[#5EEAD4] dark:text-white" />
              <span>{authLoading ? 'جارٍ التحقق...' : 'تسجيل الدخول'}</span>
            </button>
          </form>

          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={onReturnHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#0D9488]"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة إلى الرئيسية</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10">
      {/* Top Admin Header Bar */}
      <header className="rounded-3xl bg-[#102A43] text-white p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-[#5EEAD4] font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>لوحة الإدارة المركزية · {session.managerName}</span>
          </div>
          <h1 className="text-2xl font-extrabold">إدارة التطبيق</h1>
          <p className="text-xs text-slate-300">
            تحكم مركزي كامل ببيانات CSV، السجلات، الأقسام، الخريطة، المظهر، النسخ الاحتياطي، والأمان.
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveSection('csv')}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0F766E] whitespace-nowrap"
          >
            <Database className="w-4 h-4" />
            <span>تحديث CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-3.5 py-2 text-xs font-bold text-white whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </header>

      {/* Global Admin Notification Banner */}
      {notification && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 ${
            notification.kind === 'success'
              ? 'bg-[#0D9488]/10 border-[#0D9488]/30 text-[#0F766E] dark:text-[#5EEAD4]'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
          }`}
        >
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{notification.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotification(null)}
            aria-label="إغلاق الإشعار"
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mobile Compact Section Picker + Search */}
      <div className="xl:hidden rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-3 space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={sectionSearch}
            onChange={(e) => setSectionSearch(e.target.value)}
            placeholder="ابحث داخل أقسام الإدارة..."
            className="w-full min-h-[40px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 pr-9 pl-3 text-xs text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {filteredSections.map((sec) => {
            const Icon = sec.icon;
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-transparent'
                    : 'bg-[#F8FAFC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-[#E9EFF4] dark:border-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{sec.labelAr}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Two-Column Admin Shell (RTL Sidebar + Active Panel) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <aside className="hidden xl:block xl:col-span-3 sticky top-5 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-3 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={sectionSearch}
              onChange={(e) => setSectionSearch(e.target.value)}
              placeholder="بحث في الإعدادات..."
              aria-label="البحث في أقسام إدارة التطبيق"
              className="w-full min-h-[38px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 pr-9 pl-3 text-xs text-[#1E293B] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0D9488]"
            />
          </div>

          <nav className="space-y-1" aria-label="أقسام إدارة التطبيق">
            {filteredSections.map((sec) => {
              const Icon = sec.icon;
              const active = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full min-h-[40px] flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-right transition-colors ${
                    active
                      ? 'bg-[#102A43] dark:bg-[#0D9488] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 hover:text-[#102A43] dark:hover:text-white'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#5EEAD4] dark:text-white' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{sec.labelAr}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="xl:col-span-9 min-w-0">
          {activeSection === 'overview' && (
            <AdminOverviewPanel
              meta={meta}
              stats={stats}
              recordOverrides={recordOverrides}
              backups={backups}
              adminActivity={adminActivity}
              onNavigateSection={setActiveSection}
            />
          )}

          {activeSection === 'records' && (
            <AdminRecordsPanel
              records={records}
              recordOverrides={recordOverrides}
              editHistory={editHistory}
              onSelectRecord={onSelectRecord}
              onEditRecord={onEditRecord}
            />
          )}

          {activeSection === 'csv' && (
            <AdminCsvPanel
              meta={meta}
              rawRecords={rawRecords}
              recordOverrides={recordOverrides}
              importHistory={importHistory}
              backups={backups}
              onApplyCsvUpdate={onApplyCsvUpdate}
              onResetToBundledDataset={onResetToBundledDataset}
              onRestoreBackupSnapshot={onRestoreBackupSnapshot}
              onNotify={handleNotify}
            />
          )}

          {(activeSection === 'general' || activeSection === 'appearance') && (
            <AdminGeneralAndAppearancePanel
              mode={activeSection}
              settings={settings}
              onSaveSettings={onSaveSettings}
              onNotify={handleNotify}
            />
          )}

          {(activeSection === 'categories' || activeSection === 'map') && (
            <AdminCategoriesAndMapPanel
              mode={activeSection}
              settings={settings}
              stats={stats}
              enrichedRecords={records}
              onSaveSettings={onSaveSettings}
              onNotify={handleNotify}
            />
          )}

          {(activeSection === 'pwa' ||
            activeSection === 'backup' ||
            activeSection === 'security' ||
            activeSection === 'about') && (
            <AdminPwaBackupSecurityPanel
              mode={activeSection}
              meta={meta}
              stats={stats}
              settings={settings}
              managerName={currentUser.name}
              session={session}
              backups={backups}
              onSaveSettings={onSaveSettings}
              onCreateManualBackup={onCreateManualBackup}
              onDeleteBackupSnapshot={onDeleteBackupSnapshot}
              onRestoreBackupSnapshot={onRestoreBackupSnapshot}
              onExportBackup={onExportBackup}
              onRestoreExternalBackup={onRestoreExternalBackup}
              onUpdateManagerProfile={onUpdateManagerProfile}
              onChangePassword={onChangePassword}
              onLogoutManager={() => void onLogout()}
              onNotify={handleNotify}
            />
          )}
        </div>
      </div>
    </div>
  );
};
