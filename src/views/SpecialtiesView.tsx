import React, { useMemo, useState } from 'react';
import { ArrowDownAZ, ArrowDownWideNarrow, ChevronLeft, Search, Stethoscope, X } from 'lucide-react';
import type { EnrichedRecord } from '../types/directory';
import { buildSpecialtyGroups } from '../utils/search';
import { formatArabicNumber, normalizeArabic } from '../utils/arabic';

interface SpecialtiesViewProps {
  records: EnrichedRecord[];
  onSelectSpecialty: (spec: string) => void;
}

type SpecialtySortOrder = 'count' | 'alpha';

export const SpecialtiesView: React.FC<SpecialtiesViewProps> = ({
  records,
  onSelectSpecialty,
}) => {
  const [filterText, setFilterText] = useState('');
  const [sortOrder, setSortOrder] = useState<SpecialtySortOrder>('count');

  const specialtyGroups = useMemo(() => buildSpecialtyGroups(records), [records]);
  const normFilter = normalizeArabic(filterText);

  const visibleSpecialties = useMemo(() => {
    const filtered = normFilter
      ? specialtyGroups.filter(
          (s) =>
            normalizeArabic(s.normalizedSpecialty).includes(normFilter) ||
            s.originalSpecialties.some((o) => normalizeArabic(o).includes(normFilter))
        )
      : specialtyGroups;

    if (sortOrder === 'alpha') {
      return [...filtered].sort((a, b) =>
        a.normalizedSpecialty.localeCompare(b.normalizedSpecialty, 'ar')
      );
    }
    return filtered;
  }, [specialtyGroups, normFilter, sortOrder]);

  return (
    <div className="space-y-5 pb-10">
      {/* Single-level Detailed Specialties Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#102A43] dark:text-white">
            الاختصاصات الطبية
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            تصفح جميع الاختصاصات التفصيلية المتوفرة في دليل البصرة واضغط على أي اختصاص لعرض الأطباء المرتبطين به مباشرة
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D9488] dark:text-[#5EEAD4] bg-[#0D9488]/10 border border-[#0D9488]/20 rounded-xl px-3 py-1.5 self-start sm:self-auto whitespace-nowrap">
          <Stethoscope className="w-3.5 h-3.5 shrink-0" />
          <span className="tabular-nums">{formatArabicNumber(specialtyGroups.length)} اختصاص تفصيلي</span>
        </div>
      </div>

      {/* Search + Logical Sort Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="ابحث في الاختصاصات التفصيلية..."
            aria-label="البحث في الاختصاصات التفصيلية"
            className="w-full min-h-[44px] rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 pr-10 pl-9 py-2 text-sm text-[#102A43] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#0D9488] focus:ring-2 focus:ring-[#0D9488]/15 focus:outline-none"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              aria-label="مسح البحث في الاختصاصات"
              className="absolute left-2 top-1/2 -translate-y-1/2 h-7 w-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-[#102A43] dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div
          className="inline-flex rounded-xl bg-[#E9EFF4]/80 dark:bg-slate-800 p-1 self-start sm:self-auto shrink-0"
          role="group"
          aria-label="ترتيب الاختصاصات"
        >
          <button
            type="button"
            onClick={() => setSortOrder('count')}
            aria-pressed={sortOrder === 'count'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              sortOrder === 'count'
                ? 'bg-white dark:bg-slate-900 text-[#102A43] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
            }`}
          >
            <ArrowDownWideNarrow className="w-3.5 h-3.5" />
            <span>الأكثر عدداً</span>
          </button>
          <button
            type="button"
            onClick={() => setSortOrder('alpha')}
            aria-pressed={sortOrder === 'alpha'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              sortOrder === 'alpha'
                ? 'bg-white dark:bg-slate-900 text-[#102A43] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
            }`}
          >
            <ArrowDownAZ className="w-3.5 h-3.5" />
            <span>أبجدياً (أ - ي)</span>
          </button>
        </div>
      </div>

      {/* Direct Single-Level Detailed Specialties Grid */}
      <section aria-label="الاختصاصات التفصيلية">
        {visibleSpecialties.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-8 text-center">
            <p className="text-sm font-bold text-[#102A43] dark:text-white">
              لا توجد اختصاصات مطابقة لـ «{filterText.trim()}»
            </p>
            <button
              type="button"
              onClick={() => setFilterText('')}
              className="mt-3 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-4 py-2 text-xs font-bold text-white"
            >
              عرض جميع الاختصاصات
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {visibleSpecialties.map((spec) => (
              <button
                key={spec.normalizedSpecialty}
                type="button"
                onClick={() => onSelectSpecialty(spec.normalizedSpecialty)}
                className="group min-h-[58px] flex items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-3.5 py-3 text-right hover:border-[#0D9488] hover:shadow-xs transition-all"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#102A43] dark:text-white leading-snug group-hover:text-[#0D9488] dark:group-hover:text-[#5EEAD4] transition-colors break-words">
                    {spec.normalizedSpecialty}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="inline-flex items-center justify-center min-w-[34px] rounded-lg bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-2 py-0.5 text-xs font-extrabold text-[#0D9488] dark:text-[#5EEAD4] tabular-nums">
                    {formatArabicNumber(spec.count)}
                  </span>
                  <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-[#0D9488] transition-colors" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
