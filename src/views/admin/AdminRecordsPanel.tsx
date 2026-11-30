import React, { useMemo, useState } from 'react';
import { History, Pencil, Search } from 'lucide-react';
import type {
  EnrichedRecord,
  RecordEditHistoryEntry,
  RecordOverride,
} from '../../types/directory';
import { CATEGORY_MAP } from '../../utils/classifier';
import { formatArabicNumber, normalizeArabic } from '../../utils/arabic';

interface AdminRecordsPanelProps {
  records: EnrichedRecord[];
  recordOverrides: Record<string, RecordOverride>;
  editHistory: RecordEditHistoryEntry[];
  onSelectRecord: (recordId: string) => void;
  onEditRecord: (recordId: string, tab?: 'edit' | 'history') => void;
}

function formatDateTimeAr(iso: string): string {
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

export const AdminRecordsPanel: React.FC<AdminRecordsPanelProps> = ({
  records,
  recordOverrides,
  editHistory,
  onSelectRecord,
  onEditRecord,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<'search' | 'modified' | 'history'>('search');

  const modifiedRecords = useMemo(
    () =>
      records
        .filter((r) => Boolean(recordOverrides[r.id]))
        .sort((a, b) => (b.overrideUpdatedAt ?? '').localeCompare(a.overrideUpdatedAt ?? '')),
    [records, recordOverrides]
  );

  const searchResults = useMemo(() => {
    const q = normalizeArabic(searchQuery);
    const digits = searchQuery.replace(/\D/g, '');
    if (!q && digits.length < 3) return records.slice(0, 25);
    return records
      .filter(
        (r) =>
          (q && r.searchBlob.includes(q)) ||
          (digits.length >= 3 && r.phoneDigitsBlob.includes(digits))
      )
      .slice(0, 40);
  }, [records, searchQuery]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#102A43] dark:text-white">
            إدارة السجلات وسجل التعديلات
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            تُحفظ التعديلات في طبقة إدارية مستقلة دون المساس ببنية أعمدة ملف CSV الأصلية.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-1 self-start">
          {[
            { id: 'search' as const, label: 'البحث والتعديل' },
            {
              id: 'modified' as const,
              label: `المعدّلة (${formatArabicNumber(modifiedRecords.length)})`,
            },
            {
              id: 'history' as const,
              label: `سجل التدقيق (${formatArabicNumber(editHistory.length)})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                activeSubTab === tab.id
                  ? 'bg-[#102A43] text-white dark:bg-[#0D9488]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeSubTab === 'search' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالاسم، الاختصاص، الهاتف، أو المنطقة للوصول الفوري..."
              aria-label="البحث عن سجل لتعديله"
              className="w-full min-h-[44px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 pr-10 pl-4 text-sm text-[#1E293B] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0D9488]"
            />
          </div>

          <div className="divide-y divide-[#E9EFF4] dark:divide-slate-800 max-h-[520px] overflow-y-auto">
            {searchResults.map((rec) => {
              const cat = CATEGORY_MAP.get(rec.metadata.mainCategory);
              return (
                <div
                  key={rec.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectRecord(rec.id)}
                        className="text-sm font-bold text-[#102A43] dark:text-white hover:text-[#0D9488] text-right"
                      >
                        {rec.name}
                      </button>
                      {rec.hasManagerOverride && (
                        <span className="text-[11px] font-bold text-[#0D9488]">· معدّل إدارياً</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {cat?.shortLabelAr}
                      {rec.specialty ? ` · ${rec.specialty}` : ''}
                      {rec.metadata.areaNameAr ? ` · ${rec.metadata.areaNameAr}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditRecord(rec.id, 'edit')}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[#102A43] dark:bg-[#0D9488] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditRecord(rec.id, 'history')}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#0D9488] whitespace-nowrap"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>السجل</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {activeSubTab === 'modified' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          {modifiedRecords.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
              لا توجد سجلات معدّلة إدارياً حالياً.
            </p>
          ) : (
            <div className="divide-y divide-[#E9EFF4] dark:divide-slate-800">
              {modifiedRecords.map((rec) => {
                const ov = recordOverrides[rec.id];
                const changedFields = ov ? Object.keys(ov.fields) : [];
                return (
                  <div
                    key={rec.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectRecord(rec.id)}
                        className="text-sm font-bold text-[#102A43] dark:text-white hover:text-[#0D9488] text-right"
                      >
                        {rec.name}
                      </button>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        الحقول المعدّلة: {changedFields.map((f) => f.trim()).join('، ')}
                        {ov?.updatedAt ? ` · ${formatDateTimeAr(ov.updatedAt)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditRecord(rec.id, 'edit')}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[#102A43] dark:bg-[#0D9488] px-3 py-1.5 text-xs font-bold text-white whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditRecord(rec.id, 'history')}
                        className="min-h-[36px] inline-flex items-center gap-1 rounded-lg bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>مقارنة / استعادة</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeSubTab === 'history' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          {editHistory.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
              لم تُسجل أي تعديلات على السجلات بعد.
            </p>
          ) : (
            <div className="space-y-3 max-h-[540px] overflow-y-auto">
              {editHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-[#102A43] dark:text-white">
                      {entry.recordNameSnapshot}
                      <span className="mr-2 text-[#0D9488] font-semibold">
                        (
                        {entry.actionType === 'restore'
                          ? 'استعادة'
                          : entry.actionType === 'csv-resolution'
                            ? 'حسم تعارض CSV'
                            : 'تعديل إداري'}
                        )
                      </span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {entry.managerName} · {formatDateTimeAr(entry.editedAt)}
                    </div>
                  </div>
                  <div className="space-y-1">
                    {Object.keys(entry.newValues).map((field) => (
                      <div key={field} className="text-[11px] text-slate-600 dark:text-slate-300">
                        <span className="font-bold text-[#102A43] dark:text-white">
                          {field.trim()}:
                        </span>{' '}
                        <span className="line-through text-red-600 dark:text-red-400">
                          {entry.previousValues[field]?.trim() || 'فارغ'}
                        </span>{' '}
                        →{' '}
                        <span className="font-semibold text-[#0F766E] dark:text-[#5EEAD4]">
                          {entry.newValues[field]?.trim() || 'فارغ'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
