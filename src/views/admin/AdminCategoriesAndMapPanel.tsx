import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { FeatureCollection } from 'geojson';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderTree,
  Layers,
  Map as MapIcon,
  MapPin,
  RotateCcw,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  AppSettings,
  CategoryManagementSettings,
  CustomCoordinateOverride,
  DirectoryStats,
  EnrichedRecord,
  MainCategoryId,
  MapManagementSettings,
  SpecialtyDisplayMode,
} from '../../types/directory';
import { CATEGORY_MAP } from '../../utils/classifier';
import { BASRA_AREAS } from '../../data/basraGeo';
import { formatArabicNumber, normalizeArabic } from '../../utils/arabic';
import { DEFAULT_SETTINGS } from '../../utils/settingsDefaults';
import {
  LOCAL_PMTILES_PATH,
  LOCAL_STYLE_PATH,
  LOCAL_WORKER_PATH,
} from '../../utils/offlineMap';

interface AdminCategoriesAndMapPanelProps {
  mode: 'categories' | 'map';
  settings: AppSettings;
  stats: DirectoryStats;
  enrichedRecords: EnrichedRecord[];
  onSaveSettings: (next: AppSettings, summaryAr: string) => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

export const AdminCategoriesAndMapPanel: React.FC<AdminCategoriesAndMapPanelProps> = ({
  mode,
  settings,
  stats,
  enrichedRecords,
  onSaveSettings,
  onNotify,
}) => {
  const geoJsonInputRef = useRef<HTMLInputElement>(null);

  const [catDraft, setCatDraft] = useState<CategoryManagementSettings>(settings.categories);
  const [mapDraft, setMapDraft] = useState<MapManagementSettings>(settings.map);
  const [saving, setSaving] = useState(false);

  // Coordinate override workbench (migrated cleanly from legacy SettingsView)
  const [geoSearch, setGeoSearch] = useState('');
  const [selectedGeoRecordId, setSelectedGeoRecordId] = useState('');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [geoLabelInput, setGeoLabelInput] = useState('');

  // Local map diagnostics
  const [mapDiag, setMapDiag] = useState<
    { label: string; ok: boolean; detail: string }[] | null
  >(null);
  const [checkingMap, setCheckingMap] = useState(false);

  useEffect(() => {
    setCatDraft(settings.categories);
    setMapDraft(settings.map);
  }, [settings]);

  const isCatDirty = JSON.stringify(catDraft) !== JSON.stringify(settings.categories);
  const isMapDirty = JSON.stringify(mapDraft) !== JSON.stringify(settings.map);

  const moveCategory = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= catDraft.categoryOrder.length) return;
    const next = [...catDraft.categoryOrder];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    setCatDraft((p) => ({ ...p, categoryOrder: next }));
  };

  const toggleCategoryHidden = (catId: MainCategoryId) => {
    setCatDraft((p) => {
      const exists = p.hiddenCategoryIds.includes(catId);
      const nextHidden = exists
        ? p.hiddenCategoryIds.filter((id) => id !== catId)
        : [...p.hiddenCategoryIds, catId];
      return { ...p, hiddenCategoryIds: nextHidden };
    });
  };

  const handleSaveCategories = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(
        { ...settings, categories: catDraft },
        'تحديث ترتيب وإعدادات الأقسام والاختصاصات الطبية'
      );
      onNotify('success', 'تم حفظ إعدادات الأقسام والاختصاصات بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ إعدادات الأقسام.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMapSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(
        { ...settings, map: mapDraft },
        'تحديث إعدادات خريطة البصرة المحلية'
      );
      onNotify('success', 'تم حفظ إعدادات الخريطة بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ إعدادات الخريطة.');
    } finally {
      setSaving(false);
    }
  };

  const runMapAssetsDiagnostic = async () => {
    setCheckingMap(true);
    try {
      const checks: { label: string; url: string; method?: string }[] = [
        { label: 'ملف خريطة البصرة المتجهي (basra.pmtiles)', url: LOCAL_PMTILES_PATH, method: 'HEAD' },
        { label: 'ملف نمط الخريطة المحلي (style.json)', url: LOCAL_STYLE_PATH },
        { label: 'محرك MapLibre المحلي (Worker)', url: LOCAL_WORKER_PATH, method: 'HEAD' },
      ];
      const results: { label: string; ok: boolean; detail: string }[] = [];
      for (const c of checks) {
        try {
          const res = await fetch(c.url, { method: c.method ?? 'GET' });
          const len = res.headers.get('content-length');
          const sizeStr = len ? `${(Number(len) / (1024 * 1024)).toFixed(2)} MB` : 'متوفر محلياً';
          results.push({
            label: c.label,
            ok: res.ok,
            detail: res.ok ? `جاهز (${sizeStr})` : `خطأ HTTP ${res.status}`,
          });
        } catch {
          results.push({ label: c.label, ok: false, detail: 'تعذر الوصول للملف' });
        }
      }
      setMapDiag(results);
    } finally {
      setCheckingMap(false);
    }
  };

  // Searchable records for exact coordinates override
  const geoSearchMatches = useMemo(() => {
    const q = normalizeArabic(geoSearch);
    if (q.length < 2) return [];
    return enrichedRecords.filter((r) => r.searchBlob.includes(q)).slice(0, 8);
  }, [geoSearch, enrichedRecords]);

  const handleSaveGeoOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number.parseFloat(latInput);
    const lng = Number.parseFloat(lngInput);
    if (!selectedGeoRecordId || Number.isNaN(lat) || Number.isNaN(lng)) {
      onNotify('error', 'يرجى اختيار سجل وإدخال إحداثيات صالحة داخل محافظة البصرة.');
      return;
    }
    if (lat < 29.8 || lat > 31.3 || lng < 46.5 || lng > 48.7) {
      onNotify('error', 'الإحداثيات المدخلة خارج النطاق الجغرافي لمحافظة البصرة.');
      return;
    }
    const override: CustomCoordinateOverride = {
      recordId: selectedGeoRecordId,
      lat,
      lng,
      verifiedLabel: geoLabelInput.trim() || undefined,
    };
    setSaving(true);
    try {
      await onSaveSettings(
        {
          ...settings,
          customGeoOverrides: {
            ...settings.customGeoOverrides,
            [selectedGeoRecordId]: override,
          },
        },
        'حفظ إحداثيات جغرافية موثّقة لسجل طبي'
      );
      setSelectedGeoRecordId('');
      setGeoSearch('');
      setLatInput('');
      setLngInput('');
      setGeoLabelInput('');
      onNotify('success', 'تم حفظ الإحداثيات الموثّقة وتحديث الخريطة المحلية فوراً.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الإحداثيات.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGeoOverride = async (recordId: string) => {
    const next = { ...settings.customGeoOverrides };
    delete next[recordId];
    setSaving(true);
    try {
      await onSaveSettings(
        { ...settings, customGeoOverrides: next },
        'إزالة إحداثيات مخصصة لسجل طبي'
      );
      onNotify('success', 'تمت إزالة الإحداثيات المخصصة.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حذف الإحداثيات.');
    } finally {
      setSaving(false);
    }
  };

  const handleGeoJsonImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FeatureCollection;
      if (!parsed || parsed.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
        onNotify('error', 'ملف GeoJSON غير صالح. يجب أن يكون بصيغة FeatureCollection.');
        return;
      }
      await onSaveSettings(
        { ...settings, customGeoJsonFeatures: parsed },
        `إضافة طبقة GeoJSON محلية (${parsed.features.length} عنصر)`
      );
      onNotify(
        'success',
        `تمت إضافة طبقة GeoJSON محلية (${formatArabicNumber(parsed.features.length)} عنصر) إلى الخريطة.`
      );
    } catch {
      onNotify('error', 'تعذر قراءة ملف GeoJSON.');
    } finally {
      if (geoJsonInputRef.current) geoJsonInputRef.current.value = '';
    }
  };

  if (mode === 'categories') {
    const topSpecialtiesPreview = useMemo(() => {
      const counts = new Map<string, { count: number; originals: Set<string> }>();
      for (const r of enrichedRecords) {
        const norm = r.metadata.normalizedSpecialty;
        const entry = counts.get(norm) ?? { count: 0, originals: new Set<string>() };
        entry.count++;
        if (r.specialty) entry.originals.add(r.specialty);
        counts.set(norm, entry);
      }
      return [...counts.entries()]
        .map(([norm, val]) => ({
          normalized: norm,
          count: val.count,
          originalsCount: val.originals.size,
          sampleOriginals: [...val.originals].slice(0, 3),
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 12);
    }, [enrichedRecords]);

    return (
      <form onSubmit={handleSaveCategories} className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-[#102A43] dark:text-white flex items-center gap-2">
              <FolderTree className="w-5 h-5 text-[#0D9488]" />
              <span>الأقسام الطبية والاختصاصات</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              التحكم في إظهار وترتيب الأقسام الرئيسية وطريقة عرض الاختصاصات وتضمين الحقول في البحث — دون تعديل قيم CSV الأصلية.
            </p>
          </div>
          {isCatDirty && (
            <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
              • توجد تغييرات غير محفوظة
            </span>
          )}
        </div>

        {/* Category Visibility & Order */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
              ترتيب وإظهار الأقسام الطبية
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              الأقسام المخفية لا تظهر في بطاقات الصفحة الرئيسية وقسم الاختصاصات
            </span>
          </div>

          <div className="divide-y divide-[#E9EFF4] dark:divide-slate-800">
            {catDraft.categoryOrder.map((catId, index) => {
              const def = CATEGORY_MAP.get(catId);
              if (!def) return null;
              const isHidden = catDraft.hiddenCategoryIds.includes(catId);
              const count = stats.categoryCounts[catId] ?? 0;

              return (
                <div
                  key={catId}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: def.color }}
                    />
                    <div className="min-w-0">
                      <div
                        className={`font-bold truncate ${
                          isHidden
                            ? 'text-slate-400 line-through'
                            : 'text-[#102A43] dark:text-white'
                        }`}
                      >
                        {def.labelAr}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatArabicNumber(count)} سجل
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveCategory(index, -1)}
                      aria-label={`تحريك ${def.labelAr} للأعلى`}
                      className="h-8 w-8 flex items-center justify-center rounded-lg border border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-35"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === catDraft.categoryOrder.length - 1}
                      onClick={() => moveCategory(index, 1)}
                      aria-label={`تحريك ${def.labelAr} للأسفل`}
                      className="h-8 w-8 flex items-center justify-center rounded-lg border border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-35"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleCategoryHidden(catId)}
                      className={`min-h-[32px] inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap ${
                        isHidden
                          ? 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500'
                          : 'border-[#0D9488]/30 bg-[#0D9488]/10 text-[#0F766E] dark:text-[#5EEAD4]'
                      }`}
                    >
                      {isHidden ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>مخفي</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>ظاهر</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Specialty Display & Search Options */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
            تفضيلات عرض الاختصاصات وتصنيف البحث
          </h3>

          <div className="space-y-2">
            <div className="text-xs font-bold text-[#102A43] dark:text-slate-200">
              طريقة عرض الاختصاص على البطاقات
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'normalized', label: 'الاختصاص الموحّد (موصى به)' },
                  { id: 'original', label: 'النص الأصلي من CSV' },
                  { id: 'both', label: 'عرض النص الأصلي والموحّد معاً' },
                ] as { id: SpecialtyDisplayMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCatDraft((p) => ({ ...p, specialtyDisplayMode: opt.id }))}
                  className={`min-h-[40px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                    catDraft.specialtyDisplayMode === opt.id
                      ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-transparent'
                      : 'bg-[#F8FAFC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-[#E9EFF4] dark:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-[#E9EFF4] dark:border-slate-800 space-y-2.5">
            <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
              <div>
                <div className="font-bold text-[#102A43] dark:text-white">
                  تضمين حقل الملاحظات في البحث الفوري
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  يساعد في العثور على الدوام المسائي أو العناوين الإضافية الواردة في الملاحظات.
                </div>
              </div>
              <input
                type="checkbox"
                checked={catDraft.includeNotesInSearch}
                onChange={(e) =>
                  setCatDraft((p) => ({ ...p, includeNotesInSearch: e.target.checked }))
                }
                className="h-4 w-4 accent-[#0D9488]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
              <div>
                <div className="font-bold text-[#102A43] dark:text-white">
                  مطابقة نص الاختصاص الأصلي بالإضافة إلى التصنيف الموحّد
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  يضمن ظهور السجلات عند البحث بالمسمى الأصلي الحرفي في قاعدة البيانات.
                </div>
              </div>
              <input
                type="checkbox"
                checked={catDraft.includeOriginalSpecialtyInSearch}
                onChange={(e) =>
                  setCatDraft((p) => ({
                    ...p,
                    includeOriginalSpecialtyInSearch: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-[#0D9488]"
              />
            </label>
          </div>
        </section>

        {/* Read-only Specialty Normalization Mapping Summary */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
            معاينة قواعد توحيد الاختصاصات الحالية (للقراءة فقط)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            تُطبَّق قواعد التوحيد محلياً لتحسين التصفية والبحث دون تعديل النص الأصلي المحفوظ في ملف CSV.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {topSpecialtiesPreview.map((sp) => (
              <div
                key={sp.normalized}
                className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E9EFF4] dark:border-slate-700 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#102A43] dark:text-white">{sp.normalized}</span>
                  <span className="font-bold text-[#0D9488] tabular-nums">
                    {formatArabicNumber(sp.count)} سجل
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                  الصيغ الأصلية ({sp.originalsCount}): {sp.sampleOriginals.join(' · ')}
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="flex items-center flex-wrap gap-2">
          <button
            type="submit"
            disabled={saving || !isCatDirty}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2 text-xs font-bold text-white disabled:opacity-45 whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            <span>{saving ? 'جارٍ الحفظ...' : 'حفظ إعدادات الأقسام'}</span>
          </button>
          <button
            type="button"
            disabled={!isCatDirty}
            onClick={() => setCatDraft(settings.categories)}
            className="min-h-[42px] rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-45 whitespace-nowrap"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={() => setCatDraft(DEFAULT_SETTINGS.categories)}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>استعادة الترتيب الافتراضي</span>
          </button>
        </div>
      </form>
    );
  }

  // Section D: Map Settings
  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveMapSettings} className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-[#102A43] dark:text-white flex items-center gap-2">
              <MapIcon className="w-5 h-5 text-[#0D9488]" />
              <span>إعدادات خريطة البصرة المحلية (MapLibre + PMTiles)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              تخصيص العرض الافتراضي للخريطة، طبقات العلامات، وفحص ملفات الخريطة المحلية دون المساس بدقة بيانات OpenStreetMap.
            </p>
          </div>
          {isMapDirty && (
            <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
              • توجد تغييرات غير محفوظة
            </span>
          )}
        </div>

        {/* Core Map Behavior */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4">
          <label className="flex items-center justify-between gap-3 text-xs cursor-pointer pb-3 border-b border-[#E9EFF4] dark:border-slate-800">
            <div>
              <div className="font-bold text-[#102A43] dark:text-white">
                تفعيل قسم خريطة البصرة للزوار
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                عند التعطيل، يتم إخفاء تبويب الخريطة من شريط التنقل مع بقاء جميع السجلات والبحث فعّالين.
              </div>
            </div>
            <input
              type="checkbox"
              checked={mapDraft.enabled}
              onChange={(e) => setMapDraft((p) => ({ ...p, enabled: e.target.checked }))}
              className="h-4 w-4 accent-[#0D9488]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="map-default-center"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                مركز الخريطة الافتراضي
              </label>
              <select
                id="map-default-center"
                value={mapDraft.defaultCenterKey}
                onChange={(e) => setMapDraft((p) => ({ ...p, defaultCenterKey: e.target.value }))}
                className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
              >
                <option value="basra-city">مركز مدينة البصرة (العشار والبراضعية والجزائر)</option>
                <option value="basra-gov">كامل محافظة البصرة</option>
                {BASRA_AREAS.slice(0, 15).map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.nameAr} — {area.districtAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="map-default-zoom"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                مستوى التكبير الابتدائي ({mapDraft.defaultZoom})
              </label>
              <input
                id="map-default-zoom"
                type="range"
                min={9.5}
                max={15.5}
                step={0.1}
                value={mapDraft.defaultZoom}
                onChange={(e) =>
                  setMapDraft((p) => ({ ...p, defaultZoom: Number.parseFloat(e.target.value) }))
                }
                className="w-full accent-[#0D9488] mt-2"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>المحافظة (9.5)</span>
                <span>المدينة (12.6)</span>
                <span>الأحياء (15.5)</span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E9EFF4] dark:border-slate-800 space-y-2.5 text-xs">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="font-bold text-[#102A43] dark:text-white">
                عرض علامات المعالم الطبية الموثّقة (Exact)
              </span>
              <input
                type="checkbox"
                checked={mapDraft.showExactMarkers}
                onChange={(e) => setMapDraft((p) => ({ ...p, showExactMarkers: e.target.checked }))}
                className="h-4 w-4 accent-[#0D9488]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="font-bold text-[#102A43] dark:text-white">
                عرض دوائر المواقع التقريبية على مستوى الحي (Approximate)
              </span>
              <input
                type="checkbox"
                checked={mapDraft.showApproximateMarkers}
                onChange={(e) =>
                  setMapDraft((p) => ({ ...p, showApproximateMarkers: e.target.checked }))
                }
                className="h-4 w-4 accent-[#0D9488]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="font-bold text-[#102A43] dark:text-white">
                إظهار تسميات الأحياء على العلامات التقريبية
              </span>
              <input
                type="checkbox"
                checked={mapDraft.showAreaLabels}
                onChange={(e) => setMapDraft((p) => ({ ...p, showAreaLabels: e.target.checked }))}
                className="h-4 w-4 accent-[#0D9488]"
              />
            </label>
          </div>

          <div className="flex items-center flex-wrap gap-2 pt-2">
            <button
              type="submit"
              disabled={saving || !isMapDirty}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2 text-xs font-bold text-white disabled:opacity-45 whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'جارٍ الحفظ...' : 'حفظ إعدادات الخريطة'}</span>
            </button>
            <button
              type="button"
              disabled={!isMapDirty}
              onClick={() => setMapDraft(settings.map)}
              className="min-h-[42px] rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-45 whitespace-nowrap"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={() => setMapDraft(DEFAULT_SETTINGS.map)}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>استعادة الافتراضي</span>
            </button>
          </div>
        </section>
      </form>

      {/* Local Geographic Data Availability Check */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
              فحص توفر بيانات الخريطة المحلية
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              التحقق من ملفات PMTiles والنمط ومحرك WebGL المخزّنة محلياً دون أي خوادم خارجية.
            </p>
          </div>
          <button
            type="button"
            disabled={checkingMap}
            onClick={() => void runMapAssetsDiagnostic()}
            className="min-h-[38px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-1.5 text-xs font-bold text-[#102A43] dark:text-white hover:border-[#0D9488] whitespace-nowrap"
          >
            {checkingMap ? 'جارٍ الفحص...' : 'فحص ملفات الخريطة الآن'}
          </button>
        </div>

        {mapDiag && (
          <div className="space-y-1.5 text-xs">
            {mapDiag.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 px-3 py-2"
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

      {/* Local GeoJSON Overlay + Verified Exact Coordinate Overrides (migrated from SettingsView) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#0D9488]" />
          <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
            طبقات GeoJSON المحلية وتوثيق إحداثيات السجلات
          </h3>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <input
            ref={geoJsonInputRef}
            type="file"
            accept=".geojson,.json,application/geo+json,application/json"
            onChange={handleGeoJsonImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => geoJsonInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-4 py-2 text-xs font-bold text-[#102A43] dark:text-white hover:border-[#0D9488] whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-[#0D9488]" />
            <span>استيراد طبقة GeoJSON محلية</span>
          </button>

          {settings.customGeoJsonFeatures && (
            <button
              type="button"
              onClick={() =>
                void onSaveSettings(
                  { ...settings, customGeoJsonFeatures: null },
                  'إزالة طبقة GeoJSON المحلية'
                )
              }
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3.5 py-2 text-xs font-bold text-red-700 dark:text-red-300 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                إزالة الطبقة ({formatArabicNumber(settings.customGeoJsonFeatures.features.length)})
              </span>
            </button>
          )}
        </div>

        {/* Exact coordinate form */}
        <form
          onSubmit={handleSaveGeoOverride}
          className="pt-4 border-t border-[#E9EFF4] dark:border-slate-800 space-y-3"
        >
          <div className="text-xs font-bold text-[#102A43] dark:text-white flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#0D9488]" />
            <span>إضافة إحداثيات جغرافية موثّقة لسجل محدد</span>
          </div>

          <input
            type="search"
            value={geoSearch}
            onChange={(e) => {
              setGeoSearch(e.target.value);
              setSelectedGeoRecordId('');
            }}
            placeholder="ابحث عن الطبيب أو المؤسسة..."
            className="w-full min-h-[40px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
          />

          {geoSearchMatches.length > 0 && !selectedGeoRecordId && (
            <div className="rounded-xl border border-[#E9EFF4] dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-[#E9EFF4] dark:divide-slate-800 max-h-44 overflow-y-auto">
              {geoSearchMatches.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedGeoRecordId(r.id);
                    setGeoSearch(r.name);
                    if (r.metadata.lat != null) setLatInput(String(r.metadata.lat));
                    if (r.metadata.lng != null) setLngInput(String(r.metadata.lng));
                  }}
                  className="w-full px-3 py-2 text-right text-xs hover:bg-[#F8FAFC] dark:hover:bg-slate-800"
                >
                  <div className="font-bold text-[#102A43] dark:text-white">{r.name}</div>
                  <div className="text-slate-500 dark:text-slate-400 truncate">
                    {r.address || r.specialty}
                  </div>
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              dir="ltr"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              placeholder="خط العرض (مثل 30.5085)"
              className="min-h-[40px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3 text-sm text-[#1E293B] dark:text-slate-100"
            />
            <input
              type="text"
              dir="ltr"
              value={lngInput}
              onChange={(e) => setLngInput(e.target.value)}
              placeholder="خط الطول (مثل 47.8261)"
              className="min-h-[40px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3 text-sm text-[#1E293B] dark:text-slate-100"
            />
            <input
              type="text"
              value={geoLabelInput}
              onChange={(e) => setGeoLabelInput(e.target.value)}
              placeholder="ملاحظة التوثيق (اختياري)"
              className="min-h-[40px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3 text-sm text-[#1E293B] dark:text-slate-100"
            />
          </div>

          <button
            type="submit"
            disabled={!selectedGeoRecordId || saving}
            className="min-h-[40px] rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-4 py-2 text-xs font-bold text-white disabled:opacity-45"
          >
            حفظ الإحداثيات الموثّقة
          </button>
        </form>

        {Object.keys(settings.customGeoOverrides).length > 0 && (
          <div className="pt-3 border-t border-[#E9EFF4] dark:border-slate-800 space-y-2 text-xs">
            <div className="font-bold text-[#102A43] dark:text-white">
              الإحداثيات الموثّقة المحفوظة ({Object.keys(settings.customGeoOverrides).length})
            </div>
            {Object.values(settings.customGeoOverrides).map((ov) => {
              const rec = enrichedRecords.find((r) => r.id === ov.recordId);
              return (
                <div
                  key={ov.recordId}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E9EFF4] dark:border-slate-700 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#102A43] dark:text-white truncate">
                      {rec?.name ?? ov.recordId}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                      {ov.lat.toFixed(5)}, {ov.lng.toFixed(5)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteGeoOverride(ov.recordId)}
                    aria-label="حذف الإحداثيات"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
