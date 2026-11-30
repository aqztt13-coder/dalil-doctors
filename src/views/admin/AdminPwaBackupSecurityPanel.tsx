import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  Clock,
  Download,
  HardDrive,
  Info,
  KeyRound,
  LogOut,
  Plus,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserCheck,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type {
  AppSettings,
  DirectoryBackupPayload,
  DirectoryStats,
  ManagerSessionInfo,
  StoredBackupSnapshot,
} from '../../types/directory';
import type { StoredDatasetMeta } from '../../db/indexedDb';
import { validateBackupPayload } from '../../utils/csvManager';
import { formatArabicNumber } from '../../utils/arabic';
import { APP_BUILD_LABEL, APP_VERSION } from '../../utils/settingsDefaults';
import { LOCAL_PMTILES_PATH, LOCAL_STYLE_PATH, LOCAL_WORKER_PATH } from '../../utils/offlineMap';

interface AdminPwaBackupSecurityPanelProps {
  mode: 'pwa' | 'backup' | 'security' | 'about';
  meta: StoredDatasetMeta;
  stats: DirectoryStats;
  settings: AppSettings;
  managerName: string | null;
  session: ManagerSessionInfo;
  backups: StoredBackupSnapshot[];
  onSaveSettings: (next: AppSettings, summaryAr: string) => Promise<void>;
  onCreateManualBackup: (label?: string) => Promise<void>;
  onDeleteBackupSnapshot: (backupId: string) => Promise<void>;
  onRestoreBackupSnapshot: (snapshot: StoredBackupSnapshot, isDatasetRollback: boolean) => Promise<void>;
  onExportBackup: () => Promise<DirectoryBackupPayload>;
  onRestoreExternalBackup: (payload: DirectoryBackupPayload) => Promise<void>;
  onUpdateManagerProfile: (newName: string) => Promise<void>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string,
    newManagerName?: string
  ) => Promise<void>;
  onLogoutManager: () => void;
  onNotify: (kind: 'success' | 'error', text: string) => void;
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

export const AdminPwaBackupSecurityPanel: React.FC<AdminPwaBackupSecurityPanelProps> = ({
  mode,
  meta,
  stats,
  settings,
  managerName,
  session,
  backups,
  onSaveSettings,
  onCreateManualBackup,
  onDeleteBackupSnapshot,
  onRestoreBackupSnapshot,
  onExportBackup,
  onRestoreExternalBackup,
  onUpdateManagerProfile,
  onChangePassword,
  onLogoutManager,
  onNotify,
}) => {
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  // PWA & Storage diagnostics
  const [isStandalone, setIsStandalone] = useState(false);
  const [swStatus, setSwStatus] = useState<string>('جارٍ الفحص...');
  const [cacheSummary, setCacheSummary] = useState<{ name: string; count: number }[]>([]);
  const [storageEst, setStorageEst] = useState<{ usage: number; quota: number } | null>(null);
  const [offlineChecks, setOfflineChecks] = useState<
    { label: string; ok: boolean; detail: string }[] | null
  >(null);
  const [runningOfflineTest, setRunningOfflineTest] = useState(false);

  // Backup state
  const [manualBackupLabel, setManualBackupLabel] = useState('');
  const [pendingExternalBackup, setPendingExternalBackup] =
    useState<DirectoryBackupPayload | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Security state
  const [profileNameInput, setProfileNameInput] = useState(
    managerName ?? session.managerName ?? 'مدير الدليل'
  );
  const [timeoutMinutes, setTimeoutMinutes] = useState(settings.security.sessionTimeoutMinutes);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  useEffect(() => {
    setProfileNameInput(managerName ?? session.managerName ?? 'مدير الدليل');
    setTimeoutMinutes(settings.security.sessionTimeoutMinutes);
  }, [managerName, session.managerName, settings.security.sessionTimeoutMinutes]);

  useEffect(() => {
    if (mode !== 'pwa' && mode !== 'about') return;
    let cancelled = false;

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          if (cancelled) return;
          if (regs.length === 0) {
            setSwStatus('غير مسجل حالياً (وضع التطوير أو لم يُفعّل بعد)');
          } else {
            const active = regs.some((r) => Boolean(r.active));
            setSwStatus(
              active
                ? `نشط ومفعل (${regs.length} مسجل)`
                : 'قيد التثبيت / الانتظار'
            );
          }
        })
        .catch(() => {
          if (!cancelled) setSwStatus('غير متاح');
        });
    } else {
      setSwStatus('غير مدعوم في هذا المتصفح');
    }

    if ('caches' in window) {
      void caches
        .keys()
        .then(async (names) => {
          const items: { name: string; count: number }[] = [];
          for (const name of names) {
            try {
              const cache = await caches.open(name);
              const keys = await cache.keys();
              items.push({ name, count: keys.length });
            } catch {
              items.push({ name, count: 0 });
            }
          }
          if (!cancelled) setCacheSummary(items);
        })
        .catch(() => {});
    }

    if (navigator.storage?.estimate) {
      void navigator.storage
        .estimate()
        .then((est) => {
          if (!cancelled) {
            setStorageEst({ usage: est.usage ?? 0, quota: est.quota ?? 0 });
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [mode]);

  const runOfflineReadinessCheck = async () => {
    setRunningOfflineTest(true);
    try {
      const results: { label: string; ok: boolean; detail: string }[] = [
        {
          label: 'قاعدة بيانات IndexedDB المحلية',
          ok: stats.totalRecords > 0,
          detail: `${formatArabicNumber(stats.totalRecords)} سجل مخزن محلياً`,
        },
        {
          label: 'دعم Service Worker في المتصفح',
          ok: 'serviceWorker' in navigator,
          detail: swStatus,
        },
        {
          label: 'دعم Cache Storage',
          ok: 'caches' in window,
          detail: `${formatArabicNumber(cacheSummary.length)} مخزن ذاكرة مؤقتة`,
        },
      ];

      for (const asset of [
        { label: 'ملف خريطة البصرة (basra.pmtiles)', url: LOCAL_PMTILES_PATH, method: 'HEAD' },
        { label: 'ملف نمط الخريطة (style.json)', url: LOCAL_STYLE_PATH },
        { label: 'ملف محرك الخريطة (Worker)', url: LOCAL_WORKER_PATH, method: 'HEAD' },
      ]) {
        try {
          const res = await fetch(asset.url, { method: asset.method ?? 'GET' });
          results.push({
            label: asset.label,
            ok: res.ok,
            detail: res.ok ? 'متاح محلياً' : `HTTP ${res.status}`,
          });
        } catch {
          results.push({ label: asset.label, ok: false, detail: 'غير متاح' });
        }
      }

      setOfflineChecks(results);
    } finally {
      setRunningOfflineTest(false);
    }
  };

  const downloadPayloadAsJson = (payload: DirectoryBackupPayload, filenameSuffix: string) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `basra-medical-directory-backup-${filenameSuffix}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onCreateManualBackup(manualBackupLabel.trim() || undefined);
      setManualBackupLabel('');
      onNotify('success', 'تم إنشاء وحفظ النسخة الاحتياطية المحلية بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر إنشاء النسخة الاحتياطية.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCurrentBackup = async () => {
    setBusy(true);
    try {
      const payload = await onExportBackup();
      const stamp = new Date().toISOString().slice(0, 10);
      downloadPayloadAsJson(payload, stamp);
      onNotify('success', 'تم تنزيل ملف النسخة الاحتياطية الكاملة (بدون أي كلمات مرور أو أسرار).');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تصدير النسخة الاحتياطية.');
    } finally {
      setBusy(false);
    }
  };

  const handleExternalBackupSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const validation = validateBackupPayload(text);
      if (!validation.valid || !validation.payload) {
        onNotify('error', validation.error ?? 'ملف النسخة الاحتياطية غير صالح.');
        return;
      }
      setPendingExternalBackup(validation.payload);
    } catch {
      onNotify('error', 'تعذر قراءة ملف النسخة الاحتياطية.');
    } finally {
      if (backupFileInputRef.current) backupFileInputRef.current.value = '';
    }
  };

  const handleConfirmExternalRestore = async () => {
    if (!pendingExternalBackup) return;
    setBusy(true);
    try {
      await onRestoreExternalBackup(pendingExternalBackup);
      const count = pendingExternalBackup.rawRecords.length;
      setPendingExternalBackup(null);
      onNotify('success', `تمت استعادة النسخة الاحتياطية بنجاح (${formatArabicNumber(count)} سجل).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر استعادة النسخة الاحتياطية.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfileAndTimeout = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const trimmedName = profileNameInput.trim();
      if (trimmedName && trimmedName !== (managerName ?? session.managerName)) {
        await onUpdateManagerProfile(trimmedName);
      }
      if (timeoutMinutes !== settings.security.sessionTimeoutMinutes) {
        await onSaveSettings(
          {
            ...settings,
            security: { sessionTimeoutMinutes: timeoutMinutes },
          },
          `تعديل مهلة القفل التلقائي للجلسة إلى ${timeoutMinutes} دقيقة`
        );
      }
      onNotify('success', 'تم حفظ إعدادات ملف المدير والأمان بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تحديث إعدادات الأمان.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      onNotify('error', 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      onNotify('error', 'تأكيد كلمة المرور الجديدة غير متطابق.');
      return;
    }
    setBusy(true);
    try {
      await onChangePassword(currentPassword, newPassword, profileNameInput.trim() || undefined);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      onNotify('success', 'تم تحديث كلمة مرور المدير بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تغيير كلمة المرور.');
    } finally {
      setBusy(false);
    }
  };

  // Section F: PWA & Offline Settings
  if (mode === 'pwa') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-lg font-extrabold text-[#102A43] dark:text-white flex items-center gap-2">
            <WifiOff className="w-5 h-5 text-[#0D9488]" />
            <span>تطبيق الويب التقدمي والعمل دون إنترنت (PWA)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            حالة التثبيت، عامل الخدمة (Service Worker)، مخازن الذاكرة المؤقتة، وجاهزية البيانات المحلية.
          </p>
        </div>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-3.5">
              <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[#0D9488]" />
                <span>حالة التثبيت (PWA)</span>
              </div>
              <div className="font-bold text-[#102A43] dark:text-white mt-1">
                {isStandalone ? 'مثبت كتطبيق مستقل (Standalone)' : 'يعمل عبر المتصفح'}
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-3.5">
              <div className="text-slate-500 dark:text-slate-400">حالة Service Worker</div>
              <div className="font-bold text-[#102A43] dark:text-white mt-1">{swStatus}</div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-3.5">
              <div className="text-slate-500 dark:text-slate-400">حالة الاتصال الحالية</div>
              <div className="font-bold text-[#102A43] dark:text-white mt-1">
                {typeof navigator !== 'undefined' && navigator.onLine
                  ? 'متصل بالشبكة (يعمل محلياً أيضاً)'
                  : 'وضع عدم الاتصال (Offline Mode)'}
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-3.5">
              <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-[#0D9488]" />
                <span>مساحة التخزين المستخدمة</span>
              </div>
              <div className="font-bold text-[#102A43] dark:text-white mt-1 tabular-nums" dir="ltr">
                {storageEst
                  ? `${formatBytes(storageEst.usage)} / ${formatBytes(storageEst.quota)}`
                  : 'متاح محلياً'}
              </div>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-3 pt-1">
            <button
              type="button"
              disabled={runningOfflineTest}
              onClick={() => void runOfflineReadinessCheck()}
              className="min-h-[40px] rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-4 py-2 text-xs font-bold text-white whitespace-nowrap"
            >
              {runningOfflineTest ? 'جارٍ الفحص...' : 'فحص جاهزية العمل دون إنترنت'}
            </button>
          </div>

          {offlineChecks && (
            <div className="space-y-1.5 text-xs pt-2 border-t border-[#E9EFF4] dark:border-slate-800">
              {offlineChecks.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E9EFF4] dark:border-slate-700 px-3 py-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-[#0D9488] shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                    )}
                    <span className="font-semibold text-[#102A43] dark:text-white truncate">
                      {item.label}
                    </span>
                  </div>
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">{item.detail}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Cache Storage Inspection */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
            مخازن الذاكرة المؤقتة (Cache Storage)
          </h3>
          {cacheSummary.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              لا توجد مخازن Cache Storage مسجلة حالياً (تُنشأ تلقائياً في نسخة الإنتاج وعند فتح خريطة البصرة).
            </p>
          ) : (
            <div className="divide-y divide-[#E9EFF4] dark:divide-slate-800 text-xs">
              {cacheSummary.map((c) => (
                <div key={c.name} className="py-2 flex items-center justify-between gap-2">
                  <span className="font-mono text-[#102A43] dark:text-slate-200 truncate" dir="ltr">
                    {c.name}
                  </span>
                  <span className="font-bold text-[#0D9488] tabular-nums shrink-0">
                    {formatArabicNumber(c.count)} ملف مخزن
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Section G: Backup & Restore
  if (mode === 'backup') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-lg font-extrabold text-[#102A43] dark:text-white flex items-center gap-2">
            <Archive className="w-5 h-5 text-[#C5A46D]" />
            <span>النسخ الاحتياطي والاستعادة</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            إنشاء نسخ احتياطية محلية، تنزيلها بصيغة JSON، أو استعادة نسخة محفوظة. لا تتضمن النسخ الاحتياطية أي كلمات مرور أو بيانات مصادقة حفاظاً على الأمان.
          </p>
        </div>

        {/* Create Manual Backup & Export / Upload */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4">
          <form onSubmit={handleCreateManual} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={manualBackupLabel}
              onChange={(e) => setManualBackupLabel(e.target.value)}
              placeholder="اسم اختياري للنسخة (مثلاً: نسخة قبل تحديث شهر تشرين الثاني)..."
              className="flex-1 min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>إنشاء نسخة محلية الآن</span>
            </button>
          </form>

          <div className="flex items-center flex-wrap gap-2 pt-2 border-t border-[#E9EFF4] dark:border-slate-800">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDownloadCurrentBackup()}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-4 py-2 text-xs font-bold text-[#102A43] dark:text-white hover:border-[#0D9488] whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[#0D9488]" />
              <span>تنزيل نسخة احتياطية كاملة (JSON)</span>
            </button>

            <input
              ref={backupFileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleExternalBackupSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => backupFileInputRef.current?.click()}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-4 py-2 text-xs font-bold text-[#102A43] dark:text-white hover:border-[#0D9488] whitespace-nowrap"
            >
              <Upload className="w-4 h-4 text-[#C5A46D]" />
              <span>رفع واستعادة ملف JSON</span>
            </button>
          </div>

          {pendingExternalBackup && (
            <div className="rounded-xl border border-[#0D9488] bg-[#0D9488]/10 p-4 space-y-3 text-xs">
              <div className="font-bold text-[#102A43] dark:text-white">
                تأكيد استعادة ملف النسخة الاحتياطية الخارجي
              </div>
              <div className="text-slate-700 dark:text-slate-200">
                يحتوي الملف على{' '}
                <strong className="tabular-nums">
                  {formatArabicNumber(pendingExternalBackup.rawRecords.length)}
                </strong>{' '}
                سجل طبي، و
                <strong className="tabular-nums">
                  {formatArabicNumber(pendingExternalBackup.recordOverrides?.length ?? 0)}
                </strong>{' '}
                تعديل إداري، وتاريخ التصدير: {formatDateAr(pendingExternalBackup.exportedAt)}. سيتم حفظ نسخة أمان قبل الاستعادة.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmExternalRestore()}
                  className="min-h-[38px] rounded-xl bg-[#0D9488] px-4 py-1.5 font-bold text-white"
                >
                  تأكيد الاستعادة
                </button>
                <button
                  type="button"
                  onClick={() => setPendingExternalBackup(null)}
                  className="min-h-[38px] rounded-xl bg-white dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-4 py-1.5 font-semibold text-slate-600 dark:text-slate-300"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Local Backup History */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
              سجل النسخ الاحتياطية المحفوظة محلياً
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {formatArabicNumber(backups.length)} نسخة
            </span>
          </div>

          {backups.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
              لا توجد نسخ محفوظة محلياً حتى الآن. اضغط «إنشاء نسخة محلية الآن» لحفظ نسخة فورية.
            </p>
          ) : (
            <div className="divide-y divide-[#E9EFF4] dark:divide-slate-800">
              {backups.map((bkp) => {
                const reasonLabel =
                  bkp.reason === 'manual'
                    ? 'يدوية'
                    : bkp.reason === 'pre-import'
                      ? 'تلقائية قبل CSV'
                      : 'نسخة أمان قبل استعادة';
                return (
                  <div
                    key={bkp.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#102A43] dark:text-white truncate">
                        {bkp.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {reasonLabel} · {formatArabicNumber(bkp.recordCount)} سجل ·{' '}
                        <span dir="ltr">{formatBytes(bkp.sizeBytes)}</span> ·{' '}
                        {formatDateAr(bkp.createdAt)}
                      </div>
                    </div>

                    <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          downloadPayloadAsJson(
                            bkp.payload,
                            bkp.createdAt.slice(0, 10)
                          )
                        }
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-2.5 py-1 font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#0D9488]"
                      >
                        <Download className="w-3.5 h-3.5 text-[#0D9488]" />
                        <span>تنزيل</span>
                      </button>

                      {confirmRestoreId === bkp.id ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await onRestoreBackupSnapshot(bkp, false);
                                setConfirmRestoreId(null);
                                onNotify('success', `تمت استعادة النسخة «${bkp.label}» بنجاح.`);
                              } catch (err) {
                                onNotify(
                                  'error',
                                  err instanceof Error ? err.message : 'تعذر استعادة النسخة.'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="min-h-[34px] rounded-lg bg-[#0D9488] px-3 py-1 font-bold text-white"
                          >
                            تأكيد
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreId(null)}
                            className="min-h-[34px] rounded-lg border border-[#E9EFF4] dark:border-slate-700 px-2.5 py-1 text-slate-500"
                          >
                            إلغاء
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            setConfirmRestoreId(bkp.id);
                          }}
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-2.5 py-1 font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#0D9488]"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-[#C5A46D]" />
                          <span>استعادة</span>
                        </button>
                      )}

                      {confirmDeleteId === bkp.id ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await onDeleteBackupSnapshot(bkp.id);
                                setConfirmDeleteId(null);
                                onNotify('success', 'تم حذف النسخة الاحتياطية بنجاح.');
                              } catch (err) {
                                onNotify(
                                  'error',
                                  err instanceof Error ? err.message : 'تعذر حذف النسخة.'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="min-h-[34px] rounded-lg bg-red-600 px-2.5 py-1 font-bold text-white"
                          >
                            حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[34px] rounded-lg border border-[#E9EFF4] dark:border-slate-700 px-2 py-1 text-slate-500"
                          >
                            إلغاء
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          aria-label={`حذف النسخة ${bkp.label}`}
                          onClick={() => {
                            setConfirmRestoreId(null);
                            setConfirmDeleteId(bkp.id);
                          }}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#E9EFF4] dark:border-slate-700 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Section H: Manager Account & Security
  if (mode === 'security') {
    const remainingMins = Math.max(1, Math.ceil((session.expiresAt - Date.now()) / 60000));

    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-lg font-extrabold text-[#102A43] dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#0D9488]" />
            <span>حساب المدير والأمان</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            إدارة بيانات حساب المدير، تغيير كلمة المرور، مهلة القفل التلقائي للجلسة، وإنهاء الجلسة النشطة.
          </p>
        </div>

        {/* Active Session Card */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0D9488]">
              <Clock className="w-4 h-4" />
              <span>جلسة إدارة نشطة</span>
            </div>
            <div className="text-sm font-extrabold text-[#102A43] dark:text-white">
              {session.managerName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              بدء الجلسة: {formatDateAr(new Date(session.loggedInAt).toISOString())} · المتبقي حتى القفل التلقائي: نحو {formatArabicNumber(remainingMins)} دقيقة
            </div>
          </div>
          <button
            type="button"
            onClick={onLogoutManager}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج الآن</span>
          </button>
        </section>

        {/* Profile & Auto-Lock Timeout */}
        <form
          onSubmit={handleSaveProfileAndTimeout}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#102A43] dark:text-white">
            <UserCheck className="w-4 h-4 text-[#0D9488]" />
            <span>ملف المدير ومهلة القفل التلقائي</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="sec-manager-name"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                اسم المدير (يظهر في سجل التدقيق)
              </label>
              <input
                id="sec-manager-name"
                type="text"
                value={profileNameInput}
                onChange={(e) => setProfileNameInput(e.target.value)}
                required
                className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sec-timeout"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                قفل الجلسة تلقائياً بعد فترة عدم نشاط
              </label>
              <select
                id="sec-timeout"
                value={timeoutMinutes}
                onChange={(e) => setTimeoutMinutes(Number(e.target.value))}
                className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3 text-sm text-[#1E293B] dark:text-slate-100"
              >
                <option value={5}>5 دقائق</option>
                <option value={15}>15 دقيقة</option>
                <option value={20}>20 دقيقة (الافتراضي)</option>
                <option value={30}>30 دقيقة</option>
                <option value={60}>60 دقيقة</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-4 py-2 text-xs font-bold text-white"
          >
            <Check className="w-4 h-4" />
            <span>حفظ إعدادات الحساب والأمان</span>
          </button>
        </form>

        {/* Change Password */}
        <form
          onSubmit={handleSubmitPasswordChange}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#102A43] dark:text-white">
            <KeyRound className="w-4 h-4 text-[#0D9488]" />
            <span>تغيير كلمة مرور المدير</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="كلمة المرور الحالية"
              autoComplete="current-password"
              required
              className="min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100"
            />
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="كلمة المرور الجديدة (8+ أحرف)"
              autoComplete="new-password"
              required
              minLength={8}
              className="min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100"
            />
            <input
              type="password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="تأكيد كلمة المرور الجديدة"
              autoComplete="new-password"
              required
              minLength={8}
              className="min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="min-h-[40px] rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-4 py-2 text-xs font-bold text-white"
          >
            تحديث كلمة المرور
          </button>

        </form>
      </div>
    );
  }

  // Section I: Application Information
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-extrabold text-[#102A43] dark:text-white flex items-center gap-2">
          <Info className="w-5 h-5 text-[#0D9488]" />
          <span>معلومات التطبيق والنظام</span>
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          تفاصيل الإصدار الحالي، بنية العمل دون إنترنت، وحالة قاعدة البيانات والتخزين المحلي.
        </p>
      </div>

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5">
        <dl className="divide-y divide-[#E9EFF4] dark:divide-slate-800 text-xs">
          {[
            { label: 'اسم التطبيق', value: settings.general.appName },
            { label: 'العنوان الفرعي', value: settings.general.appSubtitle },
            { label: 'إصدار التطبيق', value: APP_VERSION, ltr: true },
            { label: 'بنية التشغيل', value: APP_BUILD_LABEL, ltr: true },
            { label: 'إصدار قاعدة البيانات', value: meta.version, ltr: true },
            { label: 'مصدر CSV النشط', value: meta.sourceFileName, ltr: true },
            { label: 'تاريخ آخر تحديث للبيانات', value: formatDateAr(meta.importedAt) },
            {
              label: 'إجمالي السجلات النشطة',
              value: `${formatArabicNumber(stats.totalRecords)} سجل (${formatArabicNumber(stats.specialtiesCount)} اختصاص)`,
            },
            {
              label: 'وضع التشغيل (PWA)',
              value: isStandalone ? 'تطبيق مثبت (Standalone)' : 'متصفح الويب',
            },
            {
              label: 'استخدام التخزين المحلي',
              value: storageEst
                ? `${formatBytes(storageEst.usage)} من ${formatBytes(storageEst.quota)}`
                : 'IndexedDB نشط محلياً',
              ltr: Boolean(storageEst),
            },
          ].map((row) => (
            <div key={row.label} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <dt className="font-semibold text-slate-500 dark:text-slate-400">{row.label}</dt>
              <dd
                className="font-bold text-[#102A43] dark:text-white"
                dir={row.ltr ? 'ltr' : 'rtl'}
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
};
