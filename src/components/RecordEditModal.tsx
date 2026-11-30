import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  History,
  Pencil,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type { EnrichedRecord, RecordEditHistoryEntry } from '../types/directory';
import { extractPhoneNumbers, normalizeArabic } from '../utils/arabic';
import { extractValidWhatsAppNumbers } from '../utils/whatsapp';

interface RecordEditModalProps {
  record: EnrichedRecord;
  headers: string[];
  history: RecordEditHistoryEntry[];
  initialTab?: 'edit' | 'history';
  onSave: (
    proposedValues: Record<string, string>,
    actionType?: 'edit' | 'restore',
    restoredFromHistoryId?: string
  ) => Promise<void>;
  onClose: () => void;
}

function isMultilineHeader(header: string): boolean {
  const norm = normalizeArabic(header);
  return (
    norm.includes('العنوان') ||
    norm.includes('الملاحظات') ||
    norm.includes('ملاحظ') ||
    norm.includes('رقم الهاتف') ||
    norm.includes('الهاتف')
  );
}

function isPhoneHeader(header: string): boolean {
  const norm = normalizeArabic(header);
  return norm.includes('رقم الهاتف') || norm.includes('الهاتف') || norm.includes('الموبايل');
}

function formatDateTimeAr(iso: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat('ar-IQ', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d);
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export const RecordEditModal: React.FC<RecordEditModalProps> = ({
  record,
  headers,
  history,
  initialTab = 'edit',
  onSave,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'edit' | 'history'>(initialTab);
  const [draftValues, setDraftValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const h of headers) {
      init[h] = record.raw[h] ?? '';
    }
    return init;
  });
  const [showConfirmSave, setShowConfirmSave] = useState(false);
  const [confirmRestoreEntry, setConfirmRestoreEntry] = useState<RecordEditHistoryEntry | null>(
    null
  );
  const [confirmResetOriginal, setConfirmResetOriginal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Sync draft when record updates (e.g. after a restore)
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const h of headers) {
      next[h] = record.raw[h] ?? '';
    }
    setDraftValues(next);
  }, [record.id, record.raw, headers]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const changedFields = useMemo(() => {
    const list: { header: string; prev: string; next: string }[] = [];
    for (const h of headers) {
      const prev = record.raw[h] ?? '';
      const next = draftValues[h] ?? '';
      if (next !== prev) {
        list.push({ header: h, prev, next });
      }
    }
    return list;
  }, [headers, record.raw, draftValues]);

  // Real-time phone field validation feedback without silently mutating manager text
  const phoneHeader = useMemo(() => headers.find((h) => isPhoneHeader(h)), [headers]);
  const phonePreview = useMemo(() => {
    if (!phoneHeader) return null;
    const rawVal = draftValues[phoneHeader] ?? '';
    const extracted = extractPhoneNumbers(rawVal);
    const whatsappValid = extractValidWhatsAppNumbers(extracted);
    const hasDigits = /\d|[٠-٩]/.test(rawVal);
    const hasSuspiciousShortMobile = rawVal
      .split(/[\n,،/]+/)
      .map((s) => s.trim())
      .some((part) => {
        const digits = part.replace(/[^\d٠-٩]/g, '');
        return digits.length > 4 && digits.length < 10;
      });
    return { extracted, whatsappValid, hasDigits, hasSuspiciousShortMobile };
  }, [phoneHeader, draftValues]);

  const handleConfirmSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onSave(draftValues, 'edit');
      setShowConfirmSave(false);
      setFeedback({
        type: 'success',
        message: 'تم حفظ التعديلات وتحديث الدليل والبحث والخريطة فوراً دون تعديل البيانات الأصلية.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'تعذر حفظ التعديلات.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRestoreEntry = async (entry: RecordEditHistoryEntry) => {
    setSaving(true);
    setFeedback(null);
    try {
      const restoredValues: Record<string, string> = { ...record.raw };
      for (const [header, prevVal] of Object.entries(entry.previousValues)) {
        if (headers.includes(header)) {
          restoredValues[header] = prevVal;
        }
      }
      await onSave(restoredValues, 'restore', entry.id);
      setConfirmRestoreEntry(null);
      setFeedback({
        type: 'success',
        message: 'تمت استعادة النسخة السابقة بنجاح وتسجيل العملية في سجل التعديلات.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'تعذر استعادة النسخة السابقة.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmResetOriginal = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onSave({ ...record.originalRaw }, 'restore');
      setConfirmResetOriginal(false);
      setFeedback({
        type: 'success',
        message: 'تمت استعادة القيم الأصلية كما وردت في ملف CSV بنجاح.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'تعذر استعادة البيانات الأصلية.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#102A43]/60 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-edit-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-3xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 shadow-2xl overflow-hidden">
        {/* Top Header */}
        <div className="bg-[#102A43] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#C5A46D]">وضع إدارة الدليل · صف #{record.rowIndex}</div>
            <h2 id="record-edit-modal-title" className="text-base sm:text-lg font-extrabold text-white mt-0.5 truncate">
              {record.name || 'تعديل السجل الطبي'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التعديل"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3 border-b border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#0F1E31] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('edit');
              setConfirmRestoreEntry(null);
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold border-b-2 transition-colors ${
              activeTab === 'edit'
                ? 'border-[#0D9488] text-[#102A43] dark:text-white'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#102A43] dark:hover:text-white'
            }`}
          >
            <Pencil className="w-4 h-4" />
            <span>تعديل البيانات</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('history');
              setShowConfirmSave(false);
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold border-b-2 transition-colors ${
              activeTab === 'history'
                ? 'border-[#0D9488] text-[#102A43] dark:text-white'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#102A43] dark:hover:text-white'
            }`}
          >
            <History className="w-4 h-4" />
            <span>سجل التعديلات ({history.length})</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {feedback && (
            <div
              role="status"
              className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-medium ${
                feedback.type === 'success'
                  ? 'bg-[#0D9488]/10 border-[#0D9488]/30 text-[#0F766E] dark:text-[#5EEAD4]'
                  : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {activeTab === 'edit' ? (
            <>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                تُحفظ التعديلات في طبقة التعديلات الإدارية المحلية (IndexedDB) بشكل منفصل عن ملف CSV الأصلي، مع الحفاظ التام على أسماء الأعمدة الأصلية.
              </p>

              <div className="space-y-4">
                {headers.map((header) => {
                  const cleanLabel = header.replace(/\s+/g, ' ').trim();
                  const multiline = isMultilineHeader(header);
                  const isPhone = isPhoneHeader(header);
                  const value = draftValues[header] ?? '';
                  const origValue = record.originalRaw[header] ?? '';
                  const differsFromOriginal = value !== origValue;

                  return (
                    <div key={header} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`edit-field-${header}`}
                          className="text-sm font-bold text-[#102A43] dark:text-white"
                        >
                          {cleanLabel}
                        </label>
                        {differsFromOriginal && (
                          <span className="text-[11px] font-semibold text-[#A9864D] dark:text-[#E5C98E]">
                            مختلف عن القيمة الأصلية
                          </span>
                        )}
                      </div>

                      {multiline ? (
                        <textarea
                          id={`edit-field-${header}`}
                          rows={isPhone ? 3 : 3}
                          value={value}
                          onChange={(e) => {
                            setDraftValues((prev) => ({ ...prev, [header]: e.target.value }));
                            setShowConfirmSave(false);
                          }}
                          dir={isPhone ? 'auto' : 'rtl'}
                          placeholder={`أدخل ${cleanLabel} (يمكن تركه فارغاً)`}
                          className="w-full rounded-xl bg-[#F8FAFC] dark:bg-[#0F1E31] border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-[#132238] focus:border-[#0D9488] leading-relaxed"
                        />
                      ) : (
                        <input
                          id={`edit-field-${header}`}
                          type="text"
                          value={value}
                          onChange={(e) => {
                            setDraftValues((prev) => ({ ...prev, [header]: e.target.value }));
                            setShowConfirmSave(false);
                          }}
                          placeholder={`أدخل ${cleanLabel}`}
                          className="w-full min-h-[44px] rounded-xl bg-[#F8FAFC] dark:bg-[#0F1E31] border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-[#132238] focus:border-[#0D9488]"
                        />
                      )}

                      {isPhone && phonePreview && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-1 pt-0.5">
                          <div>
                            يمكن كتابة أكثر من رقم (رقم في كل سطر). تم التعرف على{' '}
                            <strong className="text-[#102A43] dark:text-white tabular-nums">
                              {phonePreview.extracted.length}
                            </strong>{' '}
                            رقم قابل للاتصال و{' '}
                            <strong className="text-[#15803D] dark:text-emerald-300 tabular-nums">
                              {phonePreview.whatsappValid.length}
                            </strong>{' '}
                            رقم موبايل عراقي صالح لواتساب.
                          </div>
                          {phonePreview.hasSuspiciousShortMobile && (
                            <div className="text-amber-800 dark:text-amber-300 font-semibold">
                              ملاحظة تحقق: يوجد رقم غير مكتمل (أقل من 10 أرقام) — لن يتم تعديله تلقائياً ولن يُنشأ له زر واتساب إلا إذا كان رقم موبايل عراقي مكتمل.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Inline Confirmation Dialog Before Saving */}
              {showConfirmSave && changedFields.length > 0 && (
                <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-4 space-y-3">
                  <div className="text-sm font-bold text-[#102A43] dark:text-white">
                    تأكيد حفظ التعديلات ({changedFields.length} حقل)
                  </div>
                  <div className="space-y-2 text-xs">
                    {changedFields.map((cf) => (
                      <div
                        key={cf.header}
                        className="rounded-xl bg-white dark:bg-[#132238] border border-amber-200/70 dark:border-amber-800/60 p-2.5 space-y-1"
                      >
                        <div className="font-bold text-[#102A43] dark:text-white">{cf.header.trim()}</div>
                        <div className="text-slate-500 dark:text-slate-400 line-through whitespace-pre-line">
                          {cf.prev || '— (فارغ)'}
                        </div>
                        <div className="text-[#0F766E] dark:text-[#5EEAD4] font-semibold whitespace-pre-line">
                          {cf.next || '— (فارغ)'}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleConfirmSave}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#0D9488] px-5 py-2 text-sm font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      <span>{saving ? 'جارٍ الحفظ...' : 'تأكيد وحفظ التعديلات'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowConfirmSave(false)}
                      className="min-h-[42px] rounded-xl bg-white dark:bg-[#0F1E31] border border-[#E9EFF4] dark:border-slate-700 px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-300"
                    >
                      مراجعة
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* History & Version Restore Tab */
            <div className="space-y-4">
              {record.hasManagerOverride && (
                <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#0F1E31] border border-[#E9EFF4] dark:border-slate-700 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    هذا السجل يحتوي حالياً على تعديلات إدارية محفوظة فوق القيم الأصلية لملف CSV.
                  </div>
                  {confirmResetOriginal ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleConfirmResetOriginal}
                        className="min-h-[38px] rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-3.5 text-xs font-bold text-white"
                      >
                        تأكيد الاستعادة
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetOriginal(false)}
                        className="min-h-[38px] rounded-xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 px-3 text-xs font-semibold text-slate-600 dark:text-slate-300"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmResetOriginal(true)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-xs font-bold text-[#102A43] dark:text-white hover:border-[#0D9488] whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[#0D9488]" />
                      <span>استعادة القيم الأصلية من CSV</span>
                    </button>
                  )}
                </div>
              )}

              {history.length === 0 ? (
                <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#0F1E31] border border-[#E9EFF4] dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  لا توجد تعديلات مسجلة لهذا السجل حتى الآن.
                </div>
              ) : (
                <div className="space-y-3">
                  {history.map((entry) => {
                    const isConfirming = confirmRestoreEntry?.id === entry.id;
                    const actionLabel =
                      entry.actionType === 'restore'
                        ? 'استعادة نسخة سابقة'
                        : entry.actionType === 'csv-resolution'
                          ? 'حل تعارض CSV'
                          : 'تعديل إداري';

                    return (
                      <div
                        key={entry.id}
                        className="rounded-2xl bg-white dark:bg-[#0F1E31] border border-[#E9EFF4] dark:border-slate-700 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                            <Clock className="w-3.5 h-3.5 text-[#0D9488]" />
                            <span className="font-bold text-[#102A43] dark:text-white">{actionLabel}</span>
                            <span>·</span>
                            <span>{entry.managerName}</span>
                            <span>·</span>
                            <span>{formatDateTimeAr(entry.editedAt)}</span>
                          </div>

                          {isConfirming ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleConfirmRestoreEntry(entry)}
                                className="min-h-[34px] rounded-lg bg-[#0D9488] px-3 text-xs font-bold text-white"
                              >
                                تأكيد الاستعادة
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRestoreEntry(null)}
                                className="min-h-[34px] rounded-lg bg-[#F8FAFC] dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 px-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreEntry(entry)}
                              className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-[#F8FAFC] dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 px-3 text-xs font-bold text-[#102A43] dark:text-white hover:border-[#0D9488]"
                            >
                              <RotateCcw className="w-3 h-3 text-[#0D9488]" />
                              <span>استعادة القيم قبل هذا التعديل</span>
                            </button>
                          )}
                        </div>

                        <div className="space-y-2 text-xs">
                          {Object.keys(entry.newValues).map((header) => (
                            <div
                              key={header}
                              className="rounded-xl bg-[#F8FAFC] dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 p-2.5 space-y-1"
                            >
                              <div className="font-bold text-[#102A43] dark:text-white">{header.trim()}</div>
                              <div className="text-slate-500 dark:text-slate-400 whitespace-pre-line">
                                <span className="font-semibold">السابق: </span>
                                {entry.previousValues[header] || '— (فارغ)'}
                              </div>
                              <div className="text-[#0F766E] dark:text-[#5EEAD4] whitespace-pre-line">
                                <span className="font-semibold">الجديد: </span>
                                {entry.newValues[header] || '— (فارغ)'}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#0F1E31] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-[#102A43] dark:hover:text-white"
          >
            إغلاق
          </button>

          {activeTab === 'edit' && !showConfirmSave && (
            <button
              type="button"
              disabled={changedFields.length === 0 || saving}
              onClick={() => setShowConfirmSave(true)}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2 text-sm font-bold text-white hover:bg-[#1B3B5A] dark:hover:bg-[#0F766E] disabled:opacity-45 transition-colors"
            >
              <Save className="w-4 h-4 text-[#5EEAD4] dark:text-white" />
              <span>حفظ التعديلات</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
