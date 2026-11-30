import React, { useEffect, useState } from 'react';
import {
  Activity,
  Archive,
  Building2,
  Database,
  FileSpreadsheet,
  FlaskConical,
  HardDrive,
  Hospital,
  Palette,
  Pencil,
  Pill,
  ShieldCheck,
  Stethoscope,
  Upload,
} from 'lucide-react';
import type {
  AdminActivityEntry,
  AdminSectionId,
  DirectoryStats,
  RecordOverride,
  StoredBackupSnapshot,
} from '../../types/directory';
import type { StoredDatasetMeta } from '../../db/indexedDb';
import { formatArabicNumber } from '../../utils/arabic';

interface AdminOverviewPanelProps {
  meta: StoredDatasetMeta;
  stats: DirectoryStats;
  recordOverrides: Record<string, RecordOverride>;
  backups: StoredBackupSnapshot[];
  adminActivity: AdminActivityEntry[];
  onNavigateSection: (section: AdminSectionId) => void;
}

function formatDateAr(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('ar-IQ', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminOverviewPanel: React.FC<AdminOverviewPanelProps> = ({
  meta,
  stats,
  recordOverrides,
  backups,
  adminActivity,
  onNavigateSection,
}) => {
  const [storageInfo, setStorageInfo] = useState<{
    usage: number;
    quota: number;
    supported: boolean;
  }>({ usage: 0, quota: 0, supported: false });

  useEffect(() => {
    let cancelled = false;
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      void navigator.storage
        .estimate()
        .then((est) => {
          if (!cancelled) {
            setStorageInfo({
              usage: est.usage ?? 0,
              quota: est.quota ?? 0,
              supported: true,
            });
          }
        })
        .catch(() => {
          // Ignore browsers restricting storage estimate
        });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const clinicsAndDentalCount =
    (stats.categoryCounts.clinics ?? 0) + (stats.categoryCounts.dental ?? 0);
  const hospitalsCount = stats.categoryCounts.hospitals ?? 0;
  const pharmaciesCount = stats.categoryCounts.pharmacies ?? 0;
  const labsCount = stats.categoryCounts.labs ?? 0;
  const otherFacilitiesCount =
    (stats.categoryCounts.centers ?? 0) +
    (stats.categoryCounts.radiology ?? 0) +
    (stats.categoryCounts.physiotherapy ?? 0) +
    (stats.categoryCounts.equipment ?? 0) +
    (stats.categoryCounts.other ?? 0) +
    (stats.categoryCounts.unclassified ?? 0);

  const lastBackup = backups[0] ?? null;
  const overridesCount = Object.keys(recordOverrides).length;

  const statTiles = [
    {
      label: 'إجمالي السجلات',
      value: stats.totalRecords,
      sub: `${formatArabicNumber(stats.specialtiesCount)} اختصاص طبي`,
      icon: Database,
      accent: 'text-[#102A43] dark:text-white',
    },
    {
      label: 'الأطباء',
      value: stats.doctorsCount,
      sub: 'ملفات أطباء واختصاصيين',
      icon: Stethoscope,
      accent: 'text-[#0D9488] dark:text-[#5EEAD4]',
    },
    {
      label: 'العيادات وطب الأسنان',
      value: clinicsAndDentalCount,
      sub: 'عيادات طبية وأسنان',
      icon: Building2,
      accent: 'text-[#0D9488] dark:text-[#5EEAD4]',
    },
    {
      label: 'المستشفيات',
      value: hospitalsCount,
      sub: 'حكومية وأهلية',
      icon: Hospital,
      accent: 'text-[#B45309] dark:text-amber-400',
    },
    {
      label: 'الصيدليات',
      value: pharmaciesCount,
      sub: 'صيدليات مسجلة',
      icon: Pill,
      accent: 'text-[#059669] dark:text-emerald-400',
    },
    {
      label: 'المختبرات',
      value: labsCount,
      sub: 'مختبرات تحليلات مرضية',
      icon: FlaskConical,
      accent: 'text-[#4F46E5] dark:text-indigo-400',
    },
    {
      label: 'مرافق صحية أخرى',
      value: otherFacilitiesCount,
      sub: 'مراكز، أشعة، علاج طبيعي ومستلزمات',
      icon: Activity,
      accent: 'text-slate-700 dark:text-slate-300',
    },
  ];

  const storagePercent =
    storageInfo.supported && storageInfo.quota > 0
      ? Math.min(100, (storageInfo.usage / storageInfo.quota) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Real Computed Directory Statistics Grid */}
      <section aria-labelledby="overview-stats-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="overview-stats-heading"
            className="text-base font-extrabold text-[#102A43] dark:text-white"
          >
            إحصائيات قاعدة البيانات الحية
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            تُحتسب تلقائياً من السجلات النشطة
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          {statTiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <div
                key={tile.label}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-4 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {tile.label}
                  </span>
                  <Icon className={`w-4 h-4 shrink-0 ${tile.accent}`} />
                </div>
                <div>
                  <div className={`text-2xl font-extrabold tabular-nums ${tile.accent}`}>
                    {formatArabicNumber(tile.value)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {tile.sub}
                  </div>
                </div>
              </div>
            );
          })}

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                سجلات معدّلة إدارياً
              </span>
              <Pencil className="w-4 h-4 text-[#C5A46D] shrink-0" />
            </div>
            <div>
              <div className="text-2xl font-extrabold text-[#102A43] dark:text-white tabular-nums">
                {formatArabicNumber(overridesCount)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                محفوظة في طبقة مستقلة عن CSV
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dataset, Backup & Storage Health Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Dataset Version & Import Date */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#0D9488]" />
              <h3 className="text-sm font-bold text-[#102A43] dark:text-white">
                إصدار قاعدة البيانات
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('csv')}
              className="text-xs font-bold text-[#0D9488] hover:underline whitespace-nowrap"
            >
              تحديث CSV
            </button>
          </div>
          <dl className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">المصدر الحالي</dt>
              <dd className="font-semibold text-[#102A43] dark:text-slate-200 truncate max-w-[180px]" dir="ltr">
                {meta.sourceFileName}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">رقم الإصدار</dt>
              <dd className="font-mono text-[#102A43] dark:text-slate-200" dir="ltr">
                {meta.version}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">تاريخ الاستيراد</dt>
              <dd className="font-semibold text-[#102A43] dark:text-slate-200">
                {formatDateAr(meta.importedAt)}
              </dd>
            </div>
          </dl>
        </div>

        {/* Last Backup Date */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-[#C5A46D]" />
              <h3 className="text-sm font-bold text-[#102A43] dark:text-white">
                حالة النسخ الاحتياطي
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('backup')}
              className="text-xs font-bold text-[#0D9488] hover:underline whitespace-nowrap"
            >
              إدارة النسخ
            </button>
          </div>
          {lastBackup ? (
            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">آخر نسخة محفوظة</dt>
                <dd className="font-semibold text-[#102A43] dark:text-slate-200">
                  {formatDateAr(lastBackup.createdAt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">عدد النسخ المحلية</dt>
                <dd className="font-semibold text-[#102A43] dark:text-slate-200 tabular-nums">
                  {formatArabicNumber(backups.length)} نسخة
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">حجم آخر نسخة</dt>
                <dd className="font-mono text-[#102A43] dark:text-slate-200" dir="ltr">
                  {formatBytes(lastBackup.sizeBytes)}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              لا توجد نسخ احتياطية محلية محفوظة بعد. يُنصح بإنشاء نسخة احتياطية قبل إجراء أي تعديلات كبرى.
            </p>
          )}
        </div>

        {/* Browser Storage Usage */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[#0D9488]" />
              <h3 className="text-sm font-bold text-[#102A43] dark:text-white">
                التخزين المحلي (Offline)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('pwa')}
              className="text-xs font-bold text-[#0D9488] hover:underline whitespace-nowrap"
            >
              التفاصيل
            </button>
          </div>
          {storageInfo.supported ? (
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">المساحة المستخدمة</span>
                <span className="font-bold text-[#102A43] dark:text-slate-200 tabular-nums" dir="ltr">
                  {formatBytes(storageInfo.usage)} / {formatBytes(storageInfo.quota)}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#E9EFF4] dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#0D9488]"
                  style={{ width: `${Math.max(2, storagePercent)}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                يشمل قاعدة IndexedDB وذاكرة الخريطة الجغرافية المحلية (PMTiles).
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              قاعدة IndexedDB نشطة محلياً. المتصفح الحالي لا يوفر واجهة تقدير المساحة المتاحة.
            </p>
          )}
        </div>
      </div>

      {/* Quick Actions + Recent Admin Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
            إجراءات إدارية سريعة
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
            {[
              {
                id: 'csv' as AdminSectionId,
                label: 'استيراد واستبدال ملف CSV',
                desc: 'فحص، معاينة، نسخة تلقائية، واستعادة سابقة',
                icon: Upload,
              },
              {
                id: 'records' as AdminSectionId,
                label: 'تعديل سجلات الأطباء والمنشآت',
                desc: 'بحث سريع، تعديل فوري، وسجل تدقيق',
                icon: Pencil,
              },
              {
                id: 'appearance' as AdminSectionId,
                label: 'المظهر والوضع الداكن',
                desc: 'الألوان، حجم الخط، وكثافة البطاقات',
                icon: Palette,
              },
              {
                id: 'security' as AdminSectionId,
                label: 'أمان حساب المدير',
                desc: 'كلمة المرور ومهلة القفل التلقائي',
                icon: ShieldCheck,
              },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => onNavigateSection(action.id)}
                  className="flex items-center gap-3 rounded-xl border border-[#E9EFF4] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-800/60 px-3.5 py-3 text-right hover:border-[#0D9488] transition-colors"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 text-[#0D9488]">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#102A43] dark:text-white">
                      {action.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {action.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
              أحدث الأنشطة الإدارية
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {formatArabicNumber(adminActivity.length)} نشاط مسجل
            </span>
          </div>

          {adminActivity.length === 0 ? (
            <p className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E9EFF4] dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400">
              لم يتم تسجيل أي أنشطة إدارية بعد. ستظهر هنا عمليات تحديث CSV وتعديل الإعدادات والنسخ الاحتياطي تلقائياً.
            </p>
          ) : (
            <div className="divide-y divide-[#E9EFF4] dark:divide-slate-800 max-h-[300px] overflow-y-auto">
              {adminActivity.slice(0, 12).map((act) => (
                <div
                  key={act.id}
                  className="py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#102A43] dark:text-slate-100">
                      {act.summaryAr}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      بواسطة: {act.managerName}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
                    {formatDateAr(act.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
