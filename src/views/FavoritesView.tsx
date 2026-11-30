import React, { useMemo, useState } from 'react';
import { Bookmark, Clock, Search, Trash2 } from 'lucide-react';
import type { AppSettings, EnrichedRecord } from '../types/directory';
import { formatArabicNumber, normalizeArabic } from '../utils/arabic';
import { RecordCard } from '../components/RecordCard';

interface FavoritesViewProps {
  favoriteRecords: EnrichedRecord[];
  recentlyViewedRecords: EnrichedRecord[];
  favoriteIds: Set<string>;
  settings: AppSettings;
  onSelectRecord: (recordId: string) => void;
  onToggleFavorite: (recordId: string) => void;
  onOpenWhatsApp: (record: EnrichedRecord, phone: string) => void;
  onClearRecentlyViewed: () => void;
  onBrowseDirectory: () => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({
  favoriteRecords,
  recentlyViewedRecords,
  favoriteIds,
  settings,
  onSelectRecord,
  onToggleFavorite,
  onOpenWhatsApp,
  onClearRecentlyViewed,
  onBrowseDirectory,
}) => {
  const [activeTab, setActiveTab] = useState<'favorites' | 'recent'>('favorites');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClearRecent, setConfirmClearRecent] = useState(false);

  const normQuery = normalizeArabic(searchQuery);
  const digitsQuery = searchQuery.replace(/\D/g, '');

  const filteredFavorites = useMemo(() => {
    if (!normQuery) return favoriteRecords;
    return favoriteRecords.filter(
      (r) =>
        r.searchBlob.includes(normQuery) ||
        (digitsQuery.length >= 3 && r.phoneDigitsBlob.includes(digitsQuery))
    );
  }, [favoriteRecords, normQuery, digitsQuery]);

  const filteredRecent = useMemo(() => {
    if (!normQuery) return recentlyViewedRecords;
    return recentlyViewedRecords.filter(
      (r) =>
        r.searchBlob.includes(normQuery) ||
        (digitsQuery.length >= 3 && r.phoneDigitsBlob.includes(digitsQuery))
    );
  }, [recentlyViewedRecords, normQuery, digitsQuery]);

  const displayed = activeTab === 'favorites' ? filteredFavorites : filteredRecent;
  const isListLayout = settings.appearance.cardLayout === 'list';

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#102A43] dark:text-white">
            المفضلة والمشاهدات الأخيرة
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            تُحفظ قائمتك محلياً على جهازك وتبقى متوفرة دائماً بدون اتصال بالإنترنت
          </p>
        </div>

        {/* Tab switcher */}
        <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-1 self-start">
          <button
            type="button"
            onClick={() => {
              setActiveTab('favorites');
              setConfirmClearRecent(false);
            }}
            className={`min-h-[38px] inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-bold transition-colors whitespace-nowrap ${
              activeTab === 'favorites'
                ? 'bg-[#102A43] dark:bg-[#0D9488] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
            }`}
          >
            <Bookmark className="w-4 h-4" />
            <span>المفضلة</span>
            <span className="tabular-nums opacity-85">
              ({formatArabicNumber(favoriteRecords.length)})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recent')}
            className={`min-h-[38px] inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-bold transition-colors whitespace-nowrap ${
              activeTab === 'recent'
                ? 'bg-[#102A43] dark:bg-[#0D9488] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>شوهد مؤخراً</span>
            <span className="tabular-nums opacity-85">
              ({formatArabicNumber(recentlyViewedRecords.length)})
            </span>
          </button>
        </div>
      </div>

      {/* Search & Recent Actions */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeTab === 'favorites'
                ? 'ابحث في قائمة المفضلة...'
                : 'ابحث في السجلات التي زرتها مؤخراً...'
            }
            aria-label="البحث في القائمة"
            className="w-full min-h-[44px] rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 pr-10 pl-4 text-sm text-[#1E293B] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0D9488]"
          />
        </div>

        {activeTab === 'recent' && recentlyViewedRecords.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClearRecent ? (
              <>
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  تأكيد مسح سجل المشاهدات؟
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearRecentlyViewed();
                    setConfirmClearRecent(false);
                  }}
                  className="min-h-[38px] rounded-xl bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 transition-colors"
                >
                  نعم، امسح
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearRecent(false)}
                  className="min-h-[38px] rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  إلغاء
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearRecent(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-4 h-4" />
                <span>مسح سجل المشاهدات</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Content */}
      {displayed.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F8FAFC] dark:bg-slate-800 text-[#0D9488] border border-[#E9EFF4] dark:border-slate-700">
            {activeTab === 'favorites' ? (
              <Bookmark className="w-6 h-6" />
            ) : (
              <Clock className="w-6 h-6" />
            )}
          </div>
          <h2 className="mt-4 text-base font-bold text-[#102A43] dark:text-white">
            {searchQuery
              ? 'لا توجد نتائج مطابقة لبحثك'
              : activeTab === 'favorites'
                ? 'قائمة المفضلة فارغة حالياً'
                : 'لم تقم بزيارة أي سجل بعد'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {searchQuery
              ? 'جرّب تعديل كلمة البحث أو مسحها لعرض كافة السجلات المحفوظة.'
              : activeTab === 'favorites'
                ? 'اضغط على أيقونة الحفظ بجانب أي طبيب أو صيدلية أو مستشفى للرجوع إليه بسرعة لاحقاً.'
                : 'ستظهر هنا آخر العيادات والأطباء الذين استعرضت تفاصيلهم لتسهيل الوصول إليهم.'}
          </p>
          <div className="mt-5">
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white"
              >
                مسح البحث
              </button>
            ) : (
              <button
                type="button"
                onClick={onBrowseDirectory}
                className="rounded-xl bg-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0F766E]"
              >
                تصفح الدليل الطبي
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className={isListLayout ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 md:grid-cols-2 gap-3.5'}>
          {displayed.map((record) => (
            <RecordCard
              key={record.id}
              record={record}
              isFavorite={favoriteIds.has(record.id)}
              density={settings.appearance.density}
              specialtyDisplayMode={settings.categories.specialtyDisplayMode}
              onSelect={onSelectRecord}
              onToggleFavorite={onToggleFavorite}
              onOpenWhatsApp={onOpenWhatsApp}
            />
          ))}
        </div>
      )}
    </div>
  );
};
