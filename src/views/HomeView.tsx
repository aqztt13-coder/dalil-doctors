import React from 'react';
import {
  ArrowLeft,
  Award,
  Bookmark,
  ChevronLeft,
  Clock,
  Compass,
  FolderTree,
  ListFilter,
  Map as MapIcon,
  MapPin,
} from 'lucide-react';
import type {
  AppSettings,
  DirectoryStats,
  EnrichedRecord,
  MainCategoryId,
  NavTab,
  RecentSearchItem,
} from '../types/directory';
import { getOrderedVisibleCategories } from '../utils/classifier';
import { formatArabicNumber } from '../utils/arabic';
import { BrandLogo, CategoryIcon } from '../components/BrandLogo';
import { SearchBar } from '../components/SearchBar';
import { buildAreaSummaries } from '../utils/search';

interface HomeViewProps {
  records: EnrichedRecord[];
  stats: DirectoryStats;
  settings: AppSettings;
  recentSearches: RecentSearchItem[];
  recentlyViewedRecords: EnrichedRecord[];
  favoritesCount: number;
  searchDraft: string;
  onSearchDraftChange: (v: string) => void;
  onSearchSubmit: (q: string) => void;
  onSelectCategory: (cat: MainCategoryId) => void;
  onSelectSpecialty: (spec: string) => void;
  onSelectArea: (areaId: string) => void;
  onSelectRecord: (recordId: string) => void;
  onNavigate: (tab: NavTab) => void;
  onClearRecentSearches: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  records,
  stats,
  settings,
  recentSearches,
  recentlyViewedRecords,
  favoritesCount,
  searchDraft,
  onSearchDraftChange,
  onSearchSubmit,
  onSelectCategory,
  onSelectSpecialty,
  onSelectArea,
  onSelectRecord,
  onNavigate,
  onClearRecentSearches,
}) => {
  const supportedCategories = React.useMemo(
    () =>
      getOrderedVisibleCategories(
        stats,
        settings.categories.categoryOrder,
        settings.categories.hiddenCategoryIds
      ),
    [stats, settings.categories.categoryOrder, settings.categories.hiddenCategoryIds]
  );

  const allAreas = React.useMemo(() => buildAreaSummaries(records), [records]);
  const topAreas = React.useMemo(() => allAreas.slice(0, 8), [allAreas]);
  const { general, appearance, map: mapSettings } = settings;

  return (
    <div className="space-y-8 pb-8">
      {/* Hero & Search Section */}
      <section
        className="rounded-3xl text-white p-5 sm:p-8 lg:p-10 relative"
        style={{ backgroundColor: 'var(--brand-primary, #102A43)' }}
      >
        {/* Decorative backdrop contained separately so SearchBar autocomplete dropdown is never clipped */}
        <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden" aria-hidden="true">
          <div
            className="absolute -top-24 -left-24 h-72 w-72 rounded-full opacity-15"
            style={{
              background: 'radial-gradient(circle, var(--brand-accent, #0D9488) 0%, transparent 70%)',
            }}
          />
          <div
            className="absolute -bottom-24 -right-16 h-64 w-64 rounded-full opacity-15"
            style={{
              background: 'radial-gradient(circle, var(--brand-gold, #C5A46D) 0%, transparent 70%)',
            }}
          />
        </div>

        <div className="relative z-10 flex flex-col gap-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              {general.showBrandLogo && (
                <BrandLogo
                  size={54}
                  variant={general.logoVariant}
                  className="shrink-0 shadow-md rounded-2xl"
                />
              )}
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  {general.appName}
                </h1>
                <p className="mt-1 text-sm sm:text-base text-slate-200/90">
                  {general.appDescription || 'دليلك للوصول إلى الخدمات الطبية في البصرة'}
                </p>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('favorites')}
                aria-label="المفضلة"
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
              >
                <Bookmark className="w-4 h-4 text-[#C5A46D]" />
                <span className="hidden sm:inline">المفضلة</span>
                {favoritesCount > 0 && (
                  <span className="tabular-nums text-[#C5A46D]">({favoritesCount})</span>
                )}
              </button>
            </div>
          </div>

          <div className="max-w-3xl">
            <SearchBar
              value={searchDraft}
              onChange={onSearchDraftChange}
              onSubmitQuery={onSearchSubmit}
              onSelectRecord={onSelectRecord}
              onSelectSpecialty={onSelectSpecialty}
              onSelectArea={onSelectArea}
              records={records}
              recentSearches={recentSearches}
              onClearRecentSearches={onClearRecentSearches}
              size="hero"
            />
          </div>

          {/* Real Computed Directory Statistics */}
          {appearance.showQuickStatsOnHome && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2">
              <div className="rounded-2xl bg-white/8 border border-white/10 px-4 py-3">
                <div className="text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                  {formatArabicNumber(stats.totalRecords)}
                </div>
                <div className="text-xs text-slate-300 mt-0.5">إجمالي السجلات</div>
              </div>
              <div className="rounded-2xl bg-white/8 border border-white/10 px-4 py-3">
                <div className="text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                  {formatArabicNumber(stats.doctorsCount)}
                </div>
                <div className="text-xs text-slate-300 mt-0.5">الأطباء</div>
              </div>
              <div className="rounded-2xl bg-white/8 border border-white/10 px-4 py-3">
                <div className="text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                  {formatArabicNumber(stats.facilitiesCount)}
                </div>
                <div className="text-xs text-slate-300 mt-0.5">المؤسسات والمراكز</div>
              </div>
              <div className="rounded-2xl bg-white/8 border border-white/10 px-4 py-3">
                <div className="text-xl sm:text-2xl font-extrabold text-[#C5A46D] tabular-nums">
                  {formatArabicNumber(stats.specialtiesCount)}
                </div>
                <div className="text-xs text-slate-300 mt-0.5">الاختصاصات المسجلة</div>
              </div>
              <div className="rounded-2xl bg-white/8 border border-white/10 px-4 py-3 col-span-2 sm:col-span-1">
                <div className="text-xl sm:text-2xl font-extrabold text-[#5EEAD4] tabular-nums">
                  {formatArabicNumber(stats.totalPhoneNumbersCount)}
                </div>
                <div className="text-xs text-slate-300 mt-0.5">أرقام هواتف متاحة</div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Quick Access Strip */}
      <section aria-label="الوصول السريع">
        <div
          className={`grid grid-cols-2 sm:grid-cols-3 ${
            mapSettings.enabled ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
          } gap-3`}
        >
          <button
            type="button"
            onClick={() => onNavigate('directory')}
            className="flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-4 text-right hover:border-[#0D9488] transition-colors"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#102A43]/6 dark:bg-slate-800 text-[#102A43] dark:text-[#5EEAD4]">
              <ListFilter className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                كافة السجلات
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatArabicNumber(stats.totalRecords)} سجل
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('specialties')}
            className="flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-4 text-right hover:border-[#0D9488] transition-colors"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0D9488]/10 text-[#0D9488]">
              <FolderTree className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                الاختصاصات
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatArabicNumber(stats.specialtiesCount)} اختصاص
              </div>
            </div>
          </button>

          {mapSettings.enabled && (
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-4 text-right hover:border-[#0D9488] transition-colors"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0D9488]/10 text-[#0D9488]">
                <MapIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                  خريطة البصرة
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">تعمل بدون إنترنت</div>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const el = document.getElementById('areas-heading');
              if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              } else {
                onNavigate('directory');
              }
            }}
            className="flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-4 text-right hover:border-[#0D9488] transition-colors"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C5A46D]/15 text-[#A9864D] dark:text-[#C5A46D]">
              <Compass className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                مناطق البصرة
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatArabicNumber(allAreas.length)} منطقة
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('favorites')}
            className="flex items-center gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-4 text-right hover:border-[#0D9488] transition-colors col-span-2 sm:col-span-1"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C5A46D]/15 text-[#A9864D] dark:text-[#C5A46D]">
              <Bookmark className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                المفضلة
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatArabicNumber(favoritesCount)} محفوظ
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Medical Categories */}
      <section aria-labelledby="categories-heading">
        <div className="flex items-end justify-between gap-4 mb-4">
          <div>
            <h2
              id="categories-heading"
              className="text-xl font-bold text-[#102A43] dark:text-white"
            >
              الأقسام الطبية في الدليل
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              تصنيف تلقائي محلي للسجلات الفعلية المتوفرة في قاعدة بيانات البصرة
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('directory')}
            className="inline-flex items-center gap-1 text-sm font-semibold text-[#0D9488] dark:text-[#5EEAD4] hover:underline whitespace-nowrap shrink-0"
          >
            <span>عرض الدليل الكامل</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {supportedCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.id)}
              className="group flex items-start gap-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-4 text-right hover:border-[#0D9488]/60 transition-colors"
            >
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 group-hover:scale-105 transition-transform"
                style={{ color: cat.color }}
              >
                <CategoryIcon category={cat.id} className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                    {cat.labelAr}
                  </span>
                  <span className="text-xs font-bold text-[#0D9488] dark:text-[#5EEAD4] tabular-nums shrink-0">
                    {formatArabicNumber(stats.categoryCounts[cat.id])}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                  {cat.descriptionAr}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Top Basra Areas */}
      <section aria-labelledby="areas-heading">
        <div className="flex items-end justify-between gap-4 mb-4">
          <div>
            <h2 id="areas-heading" className="text-xl font-bold text-[#102A43] dark:text-white">
              أبرز المناطق الطبية في البصرة
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              تصفح العيادات والأطباء حسب المنطقة أو استعرض توزيعها على الخريطة المحلية
            </p>
          </div>
          {mapSettings.enabled && (
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="inline-flex items-center gap-1 text-sm font-semibold text-[#0D9488] dark:text-[#5EEAD4] hover:underline whitespace-nowrap shrink-0"
            >
              <span>فتح الخريطة</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {topAreas.map((area) => (
            <button
              key={area.areaId}
              type="button"
              onClick={() => onSelectArea(area.areaId)}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-4 py-3.5 text-right hover:border-[#0D9488] transition-colors flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                  {area.nameAr}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {area.districtAr}
                </div>
              </div>
              <div className="text-sm font-bold text-[#0D9488] dark:text-[#5EEAD4] tabular-nums shrink-0">
                {formatArabicNumber(area.count)}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recently Viewed Strip */}
      {recentlyViewedRecords.length > 0 && (
        <section aria-labelledby="recent-heading">
          <div className="flex items-center justify-between gap-4 mb-3">
            <h2
              id="recent-heading"
              className="text-lg font-bold text-[#102A43] dark:text-white flex items-center gap-2"
            >
              <Clock className="w-4 h-4 text-[#0D9488]" />
              <span>شوهد مؤخراً</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('favorites')}
              className="text-xs font-semibold text-[#0D9488] dark:text-[#5EEAD4] hover:underline"
            >
              عرض السجل الكامل
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentlyViewedRecords.slice(0, 3).map((rec) => (
              <button
                key={rec.id}
                type="button"
                onClick={() => onSelectRecord(rec.id)}
                className="flex items-center justify-between gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-4 py-3.5 text-right hover:border-[#0D9488] transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                    {rec.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {rec.specialty}
                    {rec.metadata.areaNameAr ? ` · ${rec.metadata.areaNameAr}` : ''}
                  </div>
                </div>
                <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* About Basra Medical Directory Section */}
      {(general.aboutText || general.appreciationText || general.contactAddress) && (
        <section
          aria-labelledby="about-directory-heading"
          className="relative overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 shadow-xs"
        >
          {/* Subtle brand top accent line */}
          <div
            aria-hidden="true"
            className="h-1 w-full bg-gradient-to-l from-[#102A43] via-[#0D9488] to-[#C5A46D]"
          />

          <div className="p-5 sm:p-6 space-y-4">
            {/* Title & Identity Row */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {general.showBrandLogo && (
                  <BrandLogo
                    size={40}
                    variant={general.logoVariant}
                    className="shrink-0 rounded-xl shadow-xs"
                  />
                )}
                <div className="min-w-0">
                  <h2
                    id="about-directory-heading"
                    className="text-base sm:text-lg font-extrabold text-[#102A43] dark:text-white leading-snug"
                  >
                    عن {general.appName}
                  </h2>
                  {general.contactAddress && (
                    <div className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <MapPin className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
                      <span>{general.contactAddress}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Main About Description */}
            {general.aboutText && (
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-7">
                {general.aboutText}
              </p>
            )}

            {/* Special Appreciation Block */}
            {general.appreciationText && (
              <div className="rounded-xl border border-[#C5A46D]/35 border-r-[3px] border-r-[#C5A46D] bg-[#C5A46D]/[0.07] dark:bg-[#C5A46D]/10 px-4 py-3 flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#C5A46D]/20 text-[#9A7A42] dark:text-[#E2C996] shrink-0">
                  <Award className="w-4 h-4" />
                </div>
                <p className="text-sm font-bold text-[#102A43] dark:text-slate-100 leading-relaxed">
                  {general.appreciationText}
                </p>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
