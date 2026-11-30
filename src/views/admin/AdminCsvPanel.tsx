import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  FileSpreadsheet,
  History,
  RotateCcw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type {
  ConflictResolutionChoice,
  CsvOverrideConflict,
  DatasetBundle,
  DatasetDiffSummary,
  DatasetImportHistoryEntry,
  RawDirectoryRecord,
  RecordOverride,
  StoredBackupSnapshot,
} from '../../types/directory';
import type { StoredDatasetMeta } from '../../db/indexedDb';
import { parseAndValidateCsvUpdate } from '../../utils/csvManager';
import { formatArabicNumber } from '../../utils/arabic';

interface AdminCsvPanelProps {
  meta: StoredDatasetMeta;
  rawRecords: RawDirectoryRecord[];
  recordOverrides: Record<string, RecordOverride>;
  importHistory: DatasetImportHistoryEntry[];
  backups: StoredBackupSnapshot[];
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
  onRestoreBackupSnapshot: (snapshot: StoredBackupSnapshot, isDatasetRollback: boolean) => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

function formatDateAr(iso: string): string {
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

export const AdminCsvPanel: React.FC<AdminCsvPanelProps> = ({
  meta,
  rawRecords,
  recordOverrides,
  importHistory,
  backups,
  onApplyCsvUpdate,
  onResetToBundledDataset,
  onRestoreBackupSnapshot,
  onNotify,
}) => {
  const csvInputRef = useRef<HTMLInputElement>(null);

  const [pendingDiff, setPendingDiff] = useState<DatasetDiffSummary | null>(null);
  const [conflictChoices, setConflictChoices] = useState<Record<string, ConflictResolutionChoice>>(
    {}
  );
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [showInvalidDetails, setShowInvalidDetails] = useState(false);
  const [showDuplicateDetails, setShowDuplicateDetails] = useState(false);
  const [showPreviewTable, setShowPreviewTable] = useState(true);
  const [confirmResetBundled, setConfirmResetBundled] = useState(false);
  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Latest pre-import backup available for one-click previous dataset restore
  const latestPreImportBackup = useMemo(
    () => backups.find((b) => b.reason === 'pre-import') ?? null,
    [backups]
  );

  const backupsById = useMemo(
    () => new Map(backups.map((b) => [b.id, b])),
    [backups]
  );

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const diff = parseAndValidateCsvUpdate(
        text,
        file.name,
        rawRecords,
        meta.headers,
        recordOverrides
      );
      setPendingDiff(diff);
      setConfirmChecked(false);
      setShowInvalidDetails(diff.invalidRows.length > 0 && diff.invalidRows.length <= 10);
      setShowDuplicateDetails(false);
      setShowPreviewTable(true);

      const defaults: Record<string, ConflictResolutionChoice> = {};
      for (const c of diff.conflicts) {
        defaults[c.id] = 'keep-local';
      }
      setConflictChoices(defaults);
    } catch {
      onNotify('error', 'تعذر قراءة ملف CSV المختار. تأكد من صلاحية الملف وترميزه UTF-8.');
    } finally {
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  };

  const handleConfirmApplyCsv = async () => {
    if (!pendingDiff?.valid || !pendingDiff.incomingBundle || !confirmChecked) return;
    setBusy(true);
    try {
      await onApplyCsvUpdate(pendingDiff.incomingBundle, pendingDiff.conflicts, conflictChoices, {
        addedCount: pendingDiff.added.length,
        modifiedCount: pendingDiff.modified.length,
        removedCount: pendingDiff.removed.length,
        invalidRowCount: pendingDiff.invalidRows.length,
        duplicateGroupCount: pendingDiff.duplicateGroups.length,
      });
      const count = pendingDiff.totalIncoming;
      setPendingDiff(null);
      setConflictChoices({});
      setConfirmChecked(false);
      onNotify(
        'success',
        `تم تحديث قاعدة البيانات بنجاح (${formatArabicNumber(count)} سجل) مع حفظ نسخة احتياطية تلقائية للبيانات السابقة.`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'حدث خطأ أثناء تطبيق تحديث ملف CSV.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRollbackToSnapshot = async (snapshot: StoredBackupSnapshot) => {
    setBusy(true);
    try {
      await onRestoreBackupSnapshot(snapshot, true);
      setConfirmRollbackId(null);
      onNotify(
        'success',
        `تمت استعادة قاعدة البيانات السابقة بنجاح (${formatArabicNumber(snapshot.recordCount)} سجل).`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'تعذر استعادة قاعدة البيانات السابقة.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResetBundled = async () => {
    setBusy(true);
    try {
      await onResetToBundledDataset();
      setConfirmResetBundled(false);
      onNotify('success', 'تمت إعادة تحميل قاعدة بيانات التطبيق الأصلية المدمجة بنجاح.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'تعذر استعادة قاعدة البيانات المدمجة.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-extrabold text-[#102A43] dark:text-white">
          إدارة بيانات CSV وتحديث قاعدة البيانات
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          استبدال آمن لقاعدة البيانات مع الحفاظ الحرفي على أسماء الأعمدة وترتيبها والنص العربي وأرقام الهواتف، وإنشاء نسخة احتياطية تلقائية قبل كل تحديث.
        </p>
      </div>

      {/* Active Dataset Metadata */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[#0D9488]" />
            <div>
              <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
                قاعدة البيانات النشطة حالياً
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                آخر استيراد: {formatDateAr(meta.importedAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFileSelected}
              className="hidden"
              id="admin-csv-upload-input"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => csvInputRef.current?.click()}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F766E] transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>رفع ملف CSV جديد للفحص والاستبدال</span>
            </button>

            {meta.isCustomImport && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmResetBundled((v) => !v)}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#102A43] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>استعادة القاعدة المدمجة</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-3">
            <div className="text-slate-500 dark:text-slate-400">اسم الملف</div>
            <div className="font-bold text-[#102A43] dark:text-white mt-0.5 truncate" dir="ltr">
              {meta.sourceFileName}
            </div>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-3">
            <div className="text-slate-500 dark:text-slate-400">إجمالي السجلات</div>
            <div className="font-extrabold text-[#102A43] dark:text-white mt-0.5 tabular-nums">
              {formatArabicNumber(meta.totalRecords)}
            </div>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-3">
            <div className="text-slate-500 dark:text-slate-400">عدد الأعمدة الأصلية</div>
            <div className="font-extrabold text-[#102A43] dark:text-white mt-0.5 tabular-nums">
              {formatArabicNumber(meta.headers.length)} أعمدة
            </div>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-3">
            <div className="text-slate-500 dark:text-slate-400">البصمة (Checksum)</div>
            <div className="font-mono text-[#102A43] dark:text-white mt-0.5 truncate" dir="ltr">
              {meta.checksum || '—'}
            </div>
          </div>
        </div>

        {/* Exact Preserved Column Headers Order */}
        <div className="text-xs space-y-1.5">
          <div className="font-bold text-slate-600 dark:text-slate-300">
            الأعمدة الأصلية المحفوظة بترتيبها الحرفي:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {meta.headers.map((header, idx) => (
              <span
                key={`${header}_${idx}`}
                className="rounded-lg bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-[#102A43] dark:text-slate-200"
              >
                {idx + 1}. {header.trim()}
              </span>
            ))}
          </div>
        </div>

        {confirmResetBundled && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-amber-900 dark:text-amber-200">
              تأكيد استعادة قاعدة البيانات المدمجة مع التطبيق؟ سيتم حفظ نسخة احتياطية تلقائية من البيانات الحالية أولاً.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResetBundled()}
                className="min-h-[36px] rounded-lg bg-[#102A43] px-3.5 py-1.5 font-bold text-white whitespace-nowrap"
              >
                تأكيد الاستعادة
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetBundled(false)}
                className="min-h-[36px] rounded-lg bg-white dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3 py-1.5 font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}
      </section>

      {/* One-Click Restore Previous Dataset Banner */}
      {latestPreImportBackup && (
        <section className="rounded-2xl bg-[#102A43] text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-bold text-[#5EEAD4]">
              استعادة قاعدة البيانات السابقة بنقرة واحدة
            </div>
            <div className="text-sm font-bold">
              {latestPreImportBackup.label} ({formatArabicNumber(latestPreImportBackup.recordCount)}{' '}
              سجل)
            </div>
            <div className="text-[11px] text-slate-300">
              حُفظت تلقائياً بتاريخ {formatDateAr(latestPreImportBackup.createdAt)}
            </div>
          </div>

          {confirmRollbackId === latestPreImportBackup.id ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRollbackToSnapshot(latestPreImportBackup)}
                className="min-h-[40px] rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F766E] whitespace-nowrap"
              >
                تأكيد الاستعادة الآن
              </button>
              <button
                type="button"
                onClick={() => setConfirmRollbackId(null)}
                className="min-h-[40px] rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap"
              >
                إلغاء
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmRollbackId(latestPreImportBackup.id)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white text-[#102A43] px-4 py-2 text-xs font-extrabold hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4 text-[#0D9488]" />
              <span>استعادة القاعدة السابقة</span>
            </button>
          )}
        </section>
      )}

      {/* Pending CSV Inspection, Preview, Diff & Explicit Confirmation */}
      {pendingDiff && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-[#0D9488] p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-[#102A43] dark:text-white">
                تقرير فحص ومعاينة ملف CSV الجديد
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5" dir="ltr">
                {pendingDiff.incomingBundle?.sourceFileName || 'ملف مرفوع'}
              </p>
            </div>
            <span
              className={`text-xs font-bold ${
                pendingDiff.valid ? 'text-[#0D9488]' : 'text-red-600 dark:text-red-400'
              }`}
            >
              {pendingDiff.valid
                ? pendingDiff.headersMatchExact
                  ? '✓ بنية الأعمدة مطابقة تماماً للأصل'
                  : '✓ ملف صالح (يرجى مراجعة اختلاف الترويسة)'
                : '✗ الملف يحتوي على أخطاء تمنع الاستيراد'}
            </span>
          </div>

          {pendingDiff.errors.length > 0 && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 p-3.5 space-y-1 text-xs text-red-800 dark:text-red-200">
              {pendingDiff.errors.map((err, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{err}</span>
                </div>
              ))}
            </div>
          )}

          {pendingDiff.valid && (
            <>
              {/* Diff Summary Tiles */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center text-xs">
                <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 p-3">
                  <div className="text-slate-500 dark:text-slate-400">الإجمالي الجديد</div>
                  <div className="text-lg font-extrabold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                    {formatArabicNumber(pendingDiff.totalIncoming)}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3">
                  <div className="text-emerald-700 dark:text-emerald-300">سجلات مضافة</div>
                  <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                    +{formatArabicNumber(pendingDiff.added.length)}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3">
                  <div className="text-amber-700 dark:text-amber-300">سجلات محدّثة</div>
                  <div className="text-lg font-extrabold text-amber-700 dark:text-amber-300 tabular-nums mt-0.5">
                    {formatArabicNumber(pendingDiff.modified.length)}
                  </div>
                </div>
                <div className="rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-800 p-3">
                  <div className="text-red-700 dark:text-red-300">سجلات محذوفة</div>
                  <div className="text-lg font-extrabold text-red-700 dark:text-red-300 tabular-nums mt-0.5">
                    -{formatArabicNumber(pendingDiff.removed.length)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 p-3">
                  <div className="text-slate-500 dark:text-slate-400">صفوف بملاحظات</div>
                  <div className="text-lg font-extrabold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                    {formatArabicNumber(pendingDiff.invalidRows.length)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 p-3">
                  <div className="text-slate-500 dark:text-slate-400">مجموعات مكررة</div>
                  <div className="text-lg font-extrabold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                    {formatArabicNumber(pendingDiff.duplicateGroups.length)}
                  </div>
                </div>
              </div>

              {/* Warnings */}
              {pendingDiff.warnings.length > 0 && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3.5 space-y-1 text-xs text-amber-900 dark:text-amber-200">
                  {pendingDiff.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Empty Field Coverage per Column */}
              <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E9EFF4] dark:border-slate-700 p-3.5 space-y-2">
                <div className="text-xs font-bold text-[#102A43] dark:text-white">
                  ملخص الحقول الفارغة حسب الأعمدة الأصلية (تُحفظ الحقول الفارغة كما هي دون اختلاق بيانات)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[11px]">
                  {pendingDiff.emptyFieldStats.map((st) => (
                    <div
                      key={st.header}
                      className="rounded-lg bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-2.5 py-2"
                    >
                      <div className="font-bold text-[#102A43] dark:text-white truncate">
                        {st.header.trim()}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        ممتلئ: {formatArabicNumber(st.filledCount)} · فارغ:{' '}
                        {formatArabicNumber(st.emptyCount)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Invalid Rows Collapsible Report */}
              {pendingDiff.invalidRows.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowInvalidDetails((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 px-4 py-3 bg-amber-50/60 dark:bg-amber-950/30 text-xs font-bold text-amber-900 dark:text-amber-200"
                  >
                    <span>
                      عرض الصفوف غير المكتملة أو ذات ملاحظات التنسيق (
                      {formatArabicNumber(pendingDiff.invalidRows.length)})
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${showInvalidDetails ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {showInvalidDetails && (
                    <div className="divide-y divide-[#E9EFF4] dark:divide-slate-800 max-h-48 overflow-y-auto p-3 space-y-2 text-xs bg-white dark:bg-slate-900">
                      {pendingDiff.invalidRows.slice(0, 40).map((row, idx) => (
                        <div key={`${row.rowNumber}_${idx}`} className="pt-2 first:pt-0">
                          <span className="font-bold text-[#102A43] dark:text-white">
                            صف #{row.rowNumber}:
                          </span>{' '}
                          <span className="text-amber-800 dark:text-amber-300">{row.reasonAr}</span>
                          {row.rawPreview && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {row.rawPreview}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Duplicate Groups Collapsible Report */}
              {pendingDiff.duplicateGroups.length > 0 && (
                <div className="rounded-xl border border-[#E9EFF4] dark:border-slate-700 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowDuplicateDetails((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 px-4 py-3 bg-[#F8FAFC] dark:bg-slate-800/70 text-xs font-bold text-[#102A43] dark:text-white"
                  >
                    <span className="flex items-center gap-2">
                      <Copy className="w-3.5 h-3.5 text-[#0D9488]" />
                      <span>
                        تقرير السجلات المكررة بنفس الاسم والاختصاص (
                        {formatArabicNumber(pendingDiff.duplicateGroups.length)} مجموعة)
                      </span>
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${showDuplicateDetails ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {showDuplicateDetails && (
                    <div className="divide-y divide-[#E9EFF4] dark:divide-slate-800 max-h-52 overflow-y-auto p-3 text-xs bg-white dark:bg-slate-900">
                      {pendingDiff.duplicateGroups.slice(0, 40).map((grp) => (
                        <div
                          key={grp.key}
                          className="py-2 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#102A43] dark:text-white truncate">
                              {grp.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {grp.specialty || 'بدون اختصاص'} · صفوف: {grp.rowNumbers.join('، ')}
                            </div>
                          </div>
                          <span className="font-bold text-[#0D9488] tabular-nums shrink-0">
                            ×{formatArabicNumber(grp.count)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Preview Table of First 15 Rows */}
              <div className="rounded-xl border border-[#E9EFF4] dark:border-slate-700 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowPreviewTable((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 px-4 py-3 bg-[#F8FAFC] dark:bg-slate-800/70 text-xs font-bold text-[#102A43] dark:text-white"
                >
                  <span>
                    معاينة أول {formatArabicNumber(pendingDiff.previewRows.length)} سجل من الملف الجديد (بأعمدته الأصلية)
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${showPreviewTable ? 'rotate-180' : ''}`}
                  />
                </button>
                {showPreviewTable && (
                  <div className="overflow-x-auto max-h-72 bg-white dark:bg-slate-900">
                    <table className="w-full text-right text-xs border-collapse">
                      <thead className="bg-[#F8FAFC] dark:bg-slate-800 sticky top-0 border-b border-[#E9EFF4] dark:border-slate-700">
                        <tr>
                          <th className="px-3 py-2 font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            #
                          </th>
                          {pendingDiff.headers.map((h, i) => (
                            <th
                              key={`${h}_${i}`}
                              className="px-3 py-2 font-bold text-[#102A43] dark:text-white whitespace-nowrap"
                            >
                              {h.trim()}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E9EFF4] dark:divide-slate-800">
                        {pendingDiff.previewRows.map((rec) => (
                          <tr key={rec.id} className="hover:bg-[#F8FAFC]/60 dark:hover:bg-slate-800/40">
                            <td className="px-3 py-2 text-slate-400 tabular-nums">{rec.rowIndex}</td>
                            {pendingDiff.headers.map((h, i) => (
                              <td
                                key={`${rec.id}_${i}`}
                                className="px-3 py-2 text-[#1E293B] dark:text-slate-200 max-w-[220px] truncate"
                                title={rec.raw[h] || ''}
                              >
                                {rec.raw[h]?.trim() || '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Manager Override Conflicts Resolver */}
              {pendingDiff.conflicts.length > 0 && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-950/30 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      حسم تعارضات التعديلات الإدارية ({formatArabicNumber(pendingDiff.conflicts.length)})
                    </span>
                  </div>
                  <div className="space-y-2.5 max-h-60 overflow-y-auto">
                    {pendingDiff.conflicts.map((conflict) => {
                      const choice = conflictChoices[conflict.id] ?? 'keep-local';
                      return (
                        <div
                          key={conflict.id}
                          className="rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 p-3 space-y-2 text-xs"
                        >
                          <div className="font-bold text-[#102A43] dark:text-white">
                            {conflict.recordName} — حقل «{conflict.header.trim()}»
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                            <div className="rounded-lg bg-[#F8FAFC] dark:bg-slate-800 p-2">
                              <span className="font-bold text-[#0F766E] dark:text-[#5EEAD4]">
                                تعديل المدير الحالي:
                              </span>{' '}
                              {conflict.localOverrideValue || 'فارغ'}
                            </div>
                            <div className="rounded-lg bg-[#F8FAFC] dark:bg-slate-800 p-2">
                              <span className="font-bold text-[#102A43] dark:text-white">
                                قيمة CSV الجديدة:
                              </span>{' '}
                              {conflict.incomingCsvValue || 'فارغ'}
                            </div>
                          </div>
                          <div className="flex items-center flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setConflictChoices((prev) => ({
                                  ...prev,
                                  [conflict.id]: 'keep-local',
                                }))
                              }
                              className={`min-h-[32px] rounded-lg px-3 py-1 text-[11px] font-bold border ${
                                choice === 'keep-local'
                                  ? 'bg-[#0D9488] text-white border-[#0D9488]'
                                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-[#E9EFF4] dark:border-slate-700'
                              }`}
                            >
                              الاحتفاظ بتعديل المدير
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConflictChoices((prev) => ({
                                  ...prev,
                                  [conflict.id]: 'accept-csv',
                                }))
                              }
                              className={`min-h-[32px] rounded-lg px-3 py-1 text-[11px] font-bold border ${
                                choice === 'accept-csv'
                                  ? 'bg-[#102A43] text-white border-[#102A43]'
                                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-[#E9EFF4] dark:border-slate-700'
                              }`}
                            >
                              اعتماد قيمة CSV الجديدة
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Explicit Confirmation Checkbox & Apply */}
              <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-4 space-y-3">
                <label className="flex items-start gap-2.5 text-xs text-[#1E293B] dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmChecked}
                    onChange={(e) => setConfirmChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#0D9488] rounded"
                  />
                  <span className="leading-relaxed">
                    راجعت تقرير المعاينة والتغييرات، وأؤكد استبدال قاعدة البيانات النشطة بالملف الجديد. سيقوم التطبيق تلقائياً بإنشاء نسخة احتياطية قبل الاستبدال والحفاظ على المفضلة والإعدادات وسجل التعديلات.
                  </span>
                </label>

                <div className="flex items-center flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!confirmChecked || busy}
                    onClick={() => void handleConfirmApplyCsv()}
                    className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-45 whitespace-nowrap"
                  >
                    <Check className="w-4 h-4" />
                    <span>{busy ? 'جارٍ التحديث وإنشاء النسخة التلقائية...' : 'تأكيد استبدال قاعدة البيانات'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setPendingDiff(null);
                      setConfirmChecked(false);
                    }}
                    className="min-h-[42px] rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                  >
                    إلغاء العملية
                  </button>
                </div>
              </div>
            </>
          )}

          {!pendingDiff.valid && (
            <button
              type="button"
              onClick={() => setPendingDiff(null)}
              className="min-h-[40px] rounded-xl bg-[#102A43] px-4 py-2 text-xs font-bold text-white"
            >
              إغلاق التقرير
            </button>
          )}
        </section>
      )}

      {/* Import History */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#0D9488]" />
            <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
              سجل عمليات استيراد CSV
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {formatArabicNumber(importHistory.length)} عملية
          </span>
        </div>

        {importHistory.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            لم يتم تنفيذ عمليات استيراد مخصصة بعد. التطبيق يعمل حالياً بقاعدة البيانات المدمجة الأصلية.
          </p>
        ) : (
          <div className="divide-y divide-[#E9EFF4] dark:divide-slate-800">
            {importHistory.map((item) => {
              const linkedBackup = item.backupSnapshotId
                ? backupsById.get(item.backupSnapshotId) ?? null
                : null;
              return (
                <div
                  key={item.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#102A43] dark:text-white truncate">
                      {item.isBundledReset ? 'استعادة القاعدة المدمجة' : item.sourceFileName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {formatArabicNumber(item.totalRecords)} سجل · +{formatArabicNumber(item.addedCount)} مضاف ·{' '}
                      {formatArabicNumber(item.modifiedCount)} محدّث · -{formatArabicNumber(item.removedCount)} محذوف ·{' '}
                      {formatDateAr(item.importedAt)}
                    </div>
                  </div>

                  {linkedBackup && (
                    <div className="flex items-center gap-2 shrink-0">
                      {confirmRollbackId === `hist_${item.id}` ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRollbackToSnapshot(linkedBackup)}
                            className="min-h-[34px] rounded-lg bg-[#0D9488] px-3 py-1 font-bold text-white whitespace-nowrap"
                          >
                            تأكيد الاستعادة
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRollbackId(null)}
                            className="min-h-[34px] rounded-lg border border-[#E9EFF4] dark:border-slate-700 px-2.5 py-1 text-slate-600 dark:text-slate-300"
                          >
                            إلغاء
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRollbackId(`hist_${item.id}`)}
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3 py-1 font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#0D9488] whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-[#0D9488]" />
                          <span>استعادة ما قبل الاستيراد</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
