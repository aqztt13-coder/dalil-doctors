import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  History,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Navigation,
  Pencil,
  Phone,
  Share2,
} from 'lucide-react';
import type { EnrichedRecord } from '../types/directory';
import { CATEGORY_MAP } from '../utils/classifier';
import { formatPhoneDisplay } from '../utils/arabic';
import { normalizeIraqiMobileForWhatsApp } from '../utils/whatsapp';
import { buildGoogleMapsLocationLink } from '../utils/googleMaps';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { CategoryIcon } from '../components/BrandLogo';

interface RecordDetailViewProps {
  record: EnrichedRecord;
  allRecords: EnrichedRecord[];
  headers: string[];
  isFavorite: boolean;
  isManagerAuthenticated: boolean;
  recordHistoryCount: number;
  mapEnabled?: boolean;
  onBack: () => void;
  onToggleFavorite: (recordId: string) => void;
  onOpenWhatsApp: (record: EnrichedRecord, phone: string) => void;
  onEditRecord?: (recordId: string, tab?: 'edit' | 'history') => void;
  onOpenOnMap: (recordId: string) => void;
  onSelectRecord: (recordId: string) => void;
  onSelectSpecialty: (specialty: string) => void;
}

export const RecordDetailView: React.FC<RecordDetailViewProps> = ({
  record,
  allRecords,
  headers,
  isFavorite,
  isManagerAuthenticated,
  recordHistoryCount,
  mapEnabled = true,
  onBack,
  onToggleFavorite,
  onOpenWhatsApp,
  onEditRecord,
  onOpenOnMap,
  onSelectRecord,
  onSelectSpecialty,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [showRawCsv, setShowRawCsv] = useState(false);
  const isOnline = useOnlineStatus();

  const categoryDef = CATEGORY_MAP.get(record.metadata.mainCategory);
  const isDoctor = record.metadata.entityType === 'doctor';
  const googleMapsLink = useMemo(() => buildGoogleMapsLocationLink(record), [record]);

  // Related records strictly from actual directory records sharing the same specialty
  const relatedRecords = useMemo(() => {
    return allRecords
      .filter(
        (r) =>
          r.id !== record.id &&
          r.metadata.normalizedSpecialty === record.metadata.normalizedSpecialty
      )
      .sort((a, b) => {
        const sameAreaA = a.metadata.areaId && a.metadata.areaId === record.metadata.areaId ? 1 : 0;
        const sameAreaB = b.metadata.areaId && b.metadata.areaId === record.metadata.areaId ? 1 : 0;
        return sameAreaB - sameAreaA;
      })
      .slice(0, 4);
  }, [allRecords, record]);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    }
  };

  const handleShare = async () => {
    const shareLines = [
      record.name,
      record.specialty ? `الاختصاص: ${record.specialty}` : '',
      record.metadata.extractedPhones.length > 0
        ? `الهاتف: ${record.metadata.extractedPhones.join(' / ')}`
        : '',
      record.address ? `العنوان: ${record.address}` : '',
      record.notes ? `ملاحظات: ${record.notes}` : '',
      '— من تطبيق دليل عيادات البصرة',
    ].filter(Boolean);
    const shareText = shareLines.join('\n');

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${record.name} — دليل عيادات البصرة`,
          text: shareText,
        });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to copy
      }
    }
    await copyText(shareText, 'share');
    setShareStatus('تم نسخ بطاقة المعلومات للمشاركة');
    setTimeout(() => setShareStatus(null), 2500);
  };

  const facilityRoleLabel =
    record.metadata.mainCategory === 'pharmacies'
      ? 'صيدلية'
      : record.metadata.mainCategory === 'labs'
        ? 'مختبر تحليلات'
        : record.metadata.mainCategory === 'hospitals'
          ? 'مستشفى'
          : record.metadata.mainCategory === 'dental'
            ? isDoctor
              ? 'طبيب أسنان'
              : 'عيادة / مركز أسنان'
            : isDoctor
              ? 'ملف طبيب'
              : 'مؤسسة / مركز طبي';

  return (
    <div className="space-y-6 pb-10 max-w-4xl">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-4 py-2 text-sm font-semibold text-[#102A43] dark:text-white hover:border-[#0D9488] transition-colors"
        >
          <ArrowRight className="w-4 h-4" />
          <span>رجوع</span>
        </button>

        <div className="flex items-center flex-wrap gap-2">
          {isManagerAuthenticated && onEditRecord && (
            <>
              <button
                type="button"
                onClick={() => onEditRecord(record.id, 'edit')}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-4 py-2 text-sm font-bold text-white hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <Pencil className="w-4 h-4 text-[#5EEAD4] dark:text-white" />
                <span>تعديل البيانات</span>
              </button>
              {recordHistoryCount > 0 && (
                <button
                  type="button"
                  onClick={() => onEditRecord(record.id, 'history')}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-3.5 py-2 text-sm font-semibold text-[#102A43] dark:text-white hover:border-[#0D9488] transition-colors whitespace-nowrap"
                >
                  <History className="w-4 h-4 text-[#0D9488]" />
                  <span>السجل ({recordHistoryCount})</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={handleShare}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-4 py-2 text-sm font-semibold text-[#102A43] dark:text-white hover:border-[#0D9488] transition-colors"
          >
            <Share2 className="w-4 h-4 text-[#0D9488]" />
            <span>مشاركة</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(record.id)}
            aria-pressed={isFavorite}
            className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
              isFavorite
                ? 'border-[#C5A46D] bg-[#C5A46D]/12 text-[#102A43] dark:text-white'
                : 'border-[#E9EFF4] dark:border-slate-800 bg-white dark:bg-slate-900 text-[#102A43] dark:text-white hover:border-[#C5A46D]'
            }`}
          >
            <Bookmark
              className="w-4 h-4 text-[#C5A46D]"
              fill={isFavorite ? 'currentColor' : 'none'}
            />
            <span>{isFavorite ? 'في المفضلة' : 'حفظ بالمفضلة'}</span>
          </button>
        </div>
      </div>

      {shareStatus && (
        <div
          role="status"
          className="rounded-xl bg-[#0D9488]/10 border border-[#0D9488]/30 px-4 py-2.5 text-xs font-semibold text-[#0F766E] dark:text-[#5EEAD4]"
        >
          {shareStatus}
        </div>
      )}

      {/* Main Editorial Header Card */}
      <section className="rounded-3xl bg-[#102A43] text-white p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 border border-white/15 text-[#5EEAD4]">
            <CategoryIcon category={record.metadata.mainCategory} className="w-7 h-7" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 text-xs text-slate-300">
              <span className="font-semibold text-[#C5A46D]">{facilityRoleLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{categoryDef?.labelAr}</span>
              {record.metadata.areaNameAr && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{record.metadata.areaNameAr}</span>
                </>
              )}
            </div>

            <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold text-white leading-snug">
              {record.name}
            </h1>

            {record.specialty && (
              <p className="mt-2 text-sm sm:text-base text-slate-200 leading-relaxed">
                {record.specialty}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Contact & Location Two-Column Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Contact Card */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-[#102A43] dark:text-white">معلومات الاتصال</h2>

          {record.metadata.extractedPhones.length > 0 ? (
            <div className="space-y-2.5">
              {record.metadata.extractedPhones.map((phone, idx) => {
                const whatsappEligible = normalizeIraqiMobileForWhatsApp(phone);
                return (
                  <div
                    key={`${phone}_${idx}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-3"
                  >
                    <a
                      href={`tel:${phone}`}
                      dir="ltr"
                      className="inline-flex items-center gap-2 text-base font-bold text-[#102A43] dark:text-white tabular-nums hover:text-[#0D9488] transition-colors"
                    >
                      <Phone className="w-4 h-4 text-[#0D9488] shrink-0" />
                      <span>{formatPhoneDisplay(phone)}</span>
                    </a>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyText(phone, `phone_${idx}`)}
                        aria-label={`نسخ رقم الهاتف ${phone}`}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[#E9EFF4] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white"
                      >
                        {copiedKey === `phone_${idx}` ? (
                          <Check className="w-4 h-4 text-[#0D9488]" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <a
                        href={`tel:${phone}`}
                        aria-label={`اتصال بالرقم ${phone}`}
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-[#0D9488] px-3 py-2 text-xs font-bold text-white hover:bg-[#0F766E] transition-colors whitespace-nowrap"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>اتصال</span>
                      </a>
                      {whatsappEligible && (
                        <button
                          type="button"
                          onClick={() => onOpenWhatsApp(record, whatsappEligible.original)}
                          aria-label={`حجز واتساب على الرقم ${whatsappEligible.displayLocal}`}
                          className="min-h-[38px] inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-3 py-2 text-xs font-bold text-white hover:bg-[#15803D] transition-colors whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>واتساب</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {/[ء-ي]/.test(record.phoneRaw) && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  النص الأصلي لحقل الهاتف: {record.phoneRaw.replace(/\n+/g, ' — ')}
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-4 text-sm text-slate-600 dark:text-slate-300">
              {record.phoneRaw ? (
                <span>حالة الحجز / الهاتف في السجل: {record.phoneRaw.replace(/\n+/g, ' ')}</span>
              ) : (
                <span>لا يوجد رقم هاتف مسجل في البيانات الأصلية لهذا السجل.</span>
              )}
            </div>
          )}

          {record.notes && (
            <div className="pt-3 border-t border-[#E9EFF4] dark:border-slate-800">
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                الملاحظات الواردة في الدليل
              </h3>
              <p className="text-sm text-[#1E293B] dark:text-slate-200 leading-relaxed whitespace-pre-line">
                {record.notes}
              </p>
            </div>
          )}
        </section>

        {/* Location Card */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#102A43] dark:text-white">
                العنوان والموقع الجغرافي
              </h2>
              {record.address && (
                <button
                  type="button"
                  onClick={() => copyText(record.address, 'address')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D9488] dark:text-[#5EEAD4]"
                >
                  {copiedKey === 'address' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ العنوان</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="flex items-start gap-2.5 text-sm text-[#1E293B] dark:text-slate-200 leading-relaxed">
              <MapPin className="w-4 h-4 text-[#0D9488] shrink-0 mt-1" />
              <span>{record.address || 'لم يرد عنوان مفصّل في السجل الأصلي.'}</span>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E9EFF4] dark:border-slate-700 p-3.5 text-xs space-y-1">
              <div className="flex items-center gap-2 font-bold text-[#102A43] dark:text-white">
                {record.metadata.locationQuality === 'exact' ? (
                  <>
                    <Check className="w-4 h-4 text-[#0D9488] shrink-0" />
                    <span>دقة الموقع: معلم طبي محدد</span>
                  </>
                ) : record.metadata.locationQuality === 'approximate' ? (
                  <>
                    <AlertCircle className="w-4 h-4 text-[#A9864D] shrink-0" />
                    <span>دقة الموقع: تقريبي على مستوى المنطقة</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>دقة الموقع: غير متوفر على الخريطة</span>
                  </>
                )}
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {record.metadata.locationNoteAr}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {mapEnabled && record.metadata.lat !== null && record.metadata.lng !== null ? (
              <button
                type="button"
                onClick={() => onOpenOnMap(record.id)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-4 py-3 text-sm font-bold text-white hover:opacity-90 transition-opacity"
              >
                <MapIcon className="w-4 h-4 text-[#5EEAD4] dark:text-white shrink-0" />
                <span>عرض الموقع على خريطة البصرة المحلية</span>
              </button>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-4 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                {!mapEnabled
                  ? 'عرض الخريطة معطّل حالياً من إعدادات الإدارة.'
                  : 'لا يتم وضع دبوس على الخريطة المحلية للسجلات التي لا تحتوي على منطقة محددة تجنباً للتضليل.'}
              </div>
            )}

            {googleMapsLink ? (
              <div className="space-y-1">
                <a
                  href={googleMapsLink.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-google-maps-mode={googleMapsLink.mode}
                  aria-label="فتح الموقع في خرائط Google (Open Location in Google Maps)"
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#0D9488]/40 bg-[#0D9488]/8 dark:bg-[#0D9488]/15 px-4 py-2.5 text-sm font-bold text-[#0F766E] dark:text-[#5EEAD4] hover:bg-[#0D9488] hover:text-white dark:hover:bg-[#0D9488] dark:hover:text-white transition-colors"
                >
                  <Navigation className="w-4 h-4 shrink-0" />
                  <span>فتح الموقع في خرائط Google</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-75" />
                </a>
                {!isOnline && (
                  <p className="text-[11px] text-center text-amber-700 dark:text-amber-400">
                    يتطلب فتح خرائط Google اتصالاً بالإنترنت للتحميل الخارجي.
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E9EFF4] dark:border-slate-800 px-3.5 py-2.5 text-center text-xs text-slate-500 dark:text-slate-400">
                لا تتوفر إحداثيات أو عنوان عيادة صالح لفتحه في خرائط Google.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Original CSV Data Verification Accordion */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowRawCsv((v) => !v)}
          aria-expanded={showRawCsv}
          className="w-full flex items-center justify-between gap-3 px-5 py-4 text-right hover:bg-[#F8FAFC] dark:hover:bg-slate-800/70 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-[#0D9488]" />
            <span className="text-sm font-bold text-[#102A43] dark:text-white">
              بيانات السجل الأصلية كما وردت في قاعدة البيانات (صف #{record.rowIndex})
            </span>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 transition-transform ${
              showRawCsv ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showRawCsv && (
          <div className="border-t border-[#E9EFF4] dark:border-slate-800 px-5 py-4 bg-[#F8FAFC] dark:bg-slate-800/40 space-y-2.5 text-xs">
            {record.hasManagerOverride && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-[#0D9488]/30 px-3 py-2 text-[#0F766E] dark:text-[#5EEAD4] font-semibold">
                ملاحظة: يتم عرض القيم المحدّثة إدارياً في الصفحة، بينما تبقى البيانات الأصلية أدناه محفوظة دون تعديل.
              </div>
            )}
            {headers.map((header) => (
              <div
                key={header}
                className="grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 border-b border-[#E9EFF4] dark:border-slate-800 pb-2 last:border-b-0 last:pb-0"
              >
                <div className="font-bold text-[#102A43] dark:text-white">{header.trim()}</div>
                <div className="sm:col-span-2 text-slate-700 dark:text-slate-300 whitespace-pre-line break-words">
                  {record.originalRaw[header]?.trim() || '—'}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Related Records in the Same Specialty */}
      {relatedRecords.length > 0 && (
        <section aria-labelledby="related-heading" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="related-heading"
              className="text-base font-bold text-[#102A43] dark:text-white"
            >
              سجلات أخرى ضمن اختصاص {record.metadata.normalizedSpecialty}
            </h2>
            <button
              type="button"
              onClick={() => onSelectSpecialty(record.metadata.normalizedSpecialty)}
              className="text-xs font-semibold text-[#0D9488] dark:text-[#5EEAD4] hover:underline whitespace-nowrap"
            >
              عرض الكل
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {relatedRecords.map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => onSelectRecord(rel.id)}
                className="flex items-center justify-between gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-4 text-right hover:border-[#0D9488] transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                    {rel.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {rel.metadata.areaNameAr || rel.address || rel.specialty}
                  </div>
                </div>
                <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
