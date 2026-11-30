import React, { useMemo, useState } from 'react';
import { Phone, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type {
  AppSettings,
  DirectoryStats,
  EnrichedRecord,
  MainCategoryId,
  RecentSearchItem,
  SearchFilters,
  SortMode,
} from '../types/directory';
import { getOrderedVisibleCategories } from '../utils/classifier';
import {
  buildAreaSummaries,
  buildSpecialtyGroups,
  DEFAULT_FILTERS,
  filterAndSortRecords,
} from '../utils/search';
import { formatArabicNumber } from '../utils/arabic';
import { SearchBar } from '../components/SearchBar';
import { RecordCard } from '../components/RecordCard';

interface DirectoryViewProps {
  records: EnrichedRecord[];
  stats: DirectoryStats;
  settings: AppSettings;
  filters: SearchFilters;
  onFiltersChange: (next: SearchFilters) => void;
  onCommitSearch: (query: string) => void;
  favoriteIds: Set<string>;
  onSelectRecord: (recordId: string) => void;
  onToggleFavorite: (recordId: string) => void;
  onOpenWhatsApp: (record: EnrichedRecord, phone: string) => void;
  recentSearches: RecentSearchItem[];
  onClearRecentSearches: () => void;
}

const PAGE_SIZE = 24;

export const DirectoryView: React.FC<DirectoryViewProps> = ({
  records,
  stats,
  settings,
  filters,
  onFiltersChange,
  onCommitSearch,
  favoriteIds,
  onSelectRecord,
  onToggleFavorite,
  onOpenWhatsApp,
  recentSearches,
  onClearRecentSearches,
}) => {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const supportedCategories = useMemo(
    () =>
      getOrderedVisibleCategories(
        stats,
        settings.categories.categoryOrder,
        settings.categories.hiddenCategoryIds
      ),
    [stats, settings.categories.categoryOrder, settings.categories.hiddenCategoryIds]
  );

  const specialtyGroups = useMemo(() => buildSpecialtyGroups(records), [records]);
  const areaSummaries = useMemo(() => buildAreaSummaries(records), [records]);

  const filteredRecords = useMemo(
    () => filterAndSortRecords(records, filters),
    [records, filters]
  );

  React.useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [
    filters.query,
    filters.category,
    filters.specialty,
    filters.areaId,
    filters.entityType,
    filters.onlyWithPhone,
    filters.sortBy,
  ]);

  const hasActiveFilters =
    filters.query.trim() !== '' ||
    filters.category !== 'all' ||
    filters.specialty !== 'all' ||
    filters.areaId !== 'all' ||
    filters.entityType !== 'all' ||
    filters.onlyWithPhone ||
    filters.sortBy !== 'relevance';

  const visibleSlice = filteredRecords.slice(0, visibleCount);
  const isListLayout = settings.appearance.cardLayout === 'list';

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#102A43] dark:text-white">
            الدليل الطبي الشامل
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            بحث فوري محلي في جميع الأطباء والعيادات والصيدليات والمستشفيات والمختبرات
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-[#102A43] dark:text-white tabular-nums">
            {formatArabicNumber(filteredRecords.length)}
          </span>
          <span className="text-sm text-slate-500 dark:text-slate-400">نتيجة مطابقة</span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => onFiltersChange(DEFAULT_FILTERS)}
              className="mr-2 inline-flex items-center gap-1.5 rounded-lg border border-[#E9EFF4] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-[#102A43] dark:text-slate-100 hover:border-[#0D9488] hover:text-[#0D9488] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>مسح الفلاتر</span>
            </button>
          )}
        </div>
      </div>

      {/* Search Bar */}
      <SearchBar
        value={filters.query}
        onChange={(q) => onFiltersChange({ ...filters, query: q })}
        onSubmitQuery={(q) => {
          onFiltersChange({ ...filters, query: q });
          onCommitSearch(q);
        }}
        onSelectRecord={onSelectRecord}
        onSelectSpecialty={(spec) =>
          onFiltersChange({ ...filters, query: '', specialty: spec })
        }
        onSelectArea={(areaId) =>
          onFiltersChange({ ...filters, query: '', areaId })
        }
        records={records}
        recentSearches={recentSearches}
        onClearRecentSearches={onClearRecentSearches}
        size="compact"
      />

      {/* Category Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => onFiltersChange({ ...filters, category: 'all' })}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            filters.category === 'all'
              ? 'bg-[#102A43] dark:bg-[#0D9488] text-white'
              : 'bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-[#0D9488]'
          }`}
        >
          الكل ({formatArabicNumber(stats.totalRecords)})
        </button>
        {supportedCategories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() =>
              onFiltersChange({ ...filters, category: cat.id as MainCategoryId })
            }
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              filters.category === cat.id
                ? 'bg-[#0D9488] text-white'
                : 'bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-[#0D9488]'
            }`}
          >
            {cat.labelAr} ({formatArabicNumber(stats.categoryCounts[cat.id])})
          </button>
        ))}
      </div>

      {/* Mobile Filter Toggle */}
      <div className="sm:hidden">
        <button
          type="button"
          onClick={() => setShowMobileFilters((v) => !v)}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 py-2.5 text-sm font-semibold text-[#102A43] dark:text-white"
        >
          <SlidersHorizontal className="w-4 h-4 text-[#0D9488]" />
          <span>{showMobileFilters ? 'إخفاء الفلاتر المتقدمة' : 'الفلاتر المتقدمة والترتيب'}</span>
        </button>
      </div>

      {/* Advanced Filters Row */}
      <div
        className={`${
          showMobileFilters ? 'grid' : 'hidden sm:grid'
        } grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-4`}
      >
        <div>
          <label
            htmlFor="filter-specialty"
            className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
          >
            الاختصاص
          </label>
          <select
            id="filter-specialty"
            value={filters.specialty}
            onChange={(e) => onFiltersChange({ ...filters, specialty: e.target.value })}
            className="w-full rounded-xl border border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 px-3 py-2 text-sm text-[#102A43] dark:text-slate-100 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="all">جميع الاختصاصات ({specialtyGroups.length})</option>
            {specialtyGroups.map((sg) => (
              <option key={sg.normalizedSpecialty} value={sg.normalizedSpecialty}>
                {sg.normalizedSpecialty} ({sg.count})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-area"
            className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
          >
            المنطقة / القضاء
          </label>
          <select
            id="filter-area"
            value={filters.areaId}
            onChange={(e) => onFiltersChange({ ...filters, areaId: e.target.value })}
            className="w-full rounded-xl border border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 px-3 py-2 text-sm text-[#102A43] dark:text-slate-100 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="all">جميع مناطق البصرة</option>
            {areaSummaries.map((a) => (
              <option key={a.areaId} value={a.areaId}>
                {a.nameAr} — {a.districtAr} ({a.count})
              </option>
            ))}
            <option value="unavailable">
              سجلات بدون منطقة محددة ({stats.unavailableLocationsCount})
            </option>
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-sort"
            className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
          >
            الترتيب
          </label>
          <select
            id="filter-sort"
            value={filters.sortBy}
            onChange={(e) =>
              onFiltersChange({ ...filters, sortBy: e.target.value as SortMode })
            }
            className="w-full rounded-xl border border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 px-3 py-2 text-sm text-[#102A43] dark:text-slate-100 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="relevance">الترتيب الافتراضي / الأكثر صلة</option>
            <option value="name-asc">الاسم أبجدياً (أ - ي)</option>
            <option value="name-desc">الاسم عكسياً (ي - أ)</option>
            <option value="category">حسب القسم الطبي</option>
          </select>
        </div>

        <div className="flex flex-col justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            تصفية إضافية
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onFiltersChange({ ...filters, onlyWithPhone: !filters.onlyWithPhone })
              }
              aria-pressed={filters.onlyWithPhone}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                filters.onlyWithPhone
                  ? 'border-[#0D9488] bg-[#0D9488]/12 text-[#0F766E] dark:text-[#5EEAD4]'
                  : 'border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              <Phone className="w-3.5 h-3.5" />
              <span>بها رقم هاتف</span>
            </button>

            <select
              aria-label="نوع السجل"
              value={filters.entityType}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  entityType: e.target.value as SearchFilters['entityType'],
                })
              }
              className="rounded-xl border border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 px-2.5 py-2 text-xs font-semibold text-[#102A43] dark:text-slate-100 focus:border-[#0D9488] focus:outline-none"
            >
              <option value="all">الكل</option>
              <option value="doctor">أطباء</option>
              <option value="facility">مؤسسات</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results List */}
      {filteredRecords.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-10 text-center">
          <p className="text-base font-bold text-[#102A43] dark:text-white">
            لا توجد نتائج مطابقة لبحثك
          </p>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            جرّب تعديل كلمات البحث أو إزالة بعض الفلاتر لعرض سجلات أكثر من دليل البصرة.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => onFiltersChange(DEFAULT_FILTERS)}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة ضبط الفلاتر</span>
            </button>
          )}
        </div>
      ) : (
        <>
          <div
            className={
              isListLayout
                ? 'grid grid-cols-1 gap-3'
                : 'grid grid-cols-1 lg:grid-cols-2 gap-3.5'
            }
          >
            {visibleSlice.map((rec) => (
              <RecordCard
                key={rec.id}
                record={rec}
                isFavorite={favoriteIds.has(rec.id)}
                density={settings.appearance.density}
                specialtyDisplayMode={settings.categories.specialtyDisplayMode}
                onSelect={onSelectRecord}
                onToggleFavorite={onToggleFavorite}
                onOpenWhatsApp={onOpenWhatsApp}
              />
            ))}
          </div>

          {visibleCount < filteredRecords.length && (
            <div className="flex flex-col items-center gap-2 pt-3">
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                عرض {formatArabicNumber(visibleSlice.length)} من أصل{' '}
                {formatArabicNumber(filteredRecords.length)} سجل
              </p>
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="rounded-xl bg-white dark:bg-slate-900 border border-[#102A43] dark:border-[#0D9488] px-6 py-2.5 text-sm font-bold text-[#102A43] dark:text-[#5EEAD4] hover:bg-[#102A43] hover:text-white dark:hover:bg-[#0D9488] dark:hover:text-white transition-colors"
              >
                عرض المزيد من النتائج
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
