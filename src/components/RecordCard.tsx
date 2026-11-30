import React from 'react';
import { Bookmark, ChevronLeft, MapPin, MessageCircle, Phone } from 'lucide-react';
import type {
  DisplayDensity,
  EnrichedRecord,
  SpecialtyDisplayMode,
} from '../types/directory';
import { CATEGORY_MAP } from '../utils/classifier';
import { formatPhoneDisplay } from '../utils/arabic';
import { extractValidWhatsAppNumbers } from '../utils/whatsapp';
import { CategoryIcon } from './BrandLogo';

interface RecordCardProps {
  record: EnrichedRecord;
  isFavorite: boolean;
  density?: DisplayDensity;
  specialtyDisplayMode?: SpecialtyDisplayMode;
  onSelect: (recordId: string) => void;
  onToggleFavorite: (recordId: string) => void;
  onOpenWhatsApp?: (record: EnrichedRecord, phone: string) => void;
}

export const RecordCard: React.FC<RecordCardProps> = React.memo(
  ({
    record,
    isFavorite,
    density = 'comfortable',
    specialtyDisplayMode = 'normalized',
    onSelect,
    onToggleFavorite,
    onOpenWhatsApp,
  }) => {
    const categoryDef = CATEGORY_MAP.get(record.metadata.mainCategory);
    const primaryPhone = record.metadata.extractedPhones[0];
    const primaryWhatsApp = extractValidWhatsAppNumbers(record.metadata.extractedPhones)[0];
    const compact = density === 'compact';

    const specialtyText =
      specialtyDisplayMode === 'original'
        ? record.specialty || record.metadata.normalizedSpecialty
        : specialtyDisplayMode === 'both' &&
            record.specialty &&
            record.specialty !== record.metadata.normalizedSpecialty
          ? `${record.metadata.normalizedSpecialty} — ${record.specialty}`
          : record.metadata.normalizedSpecialty || record.specialty;

    return (
      <article
        className={`group rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 transition-colors hover:border-[#0D9488]/50 ${
          compact ? 'p-3.5' : 'p-4 sm:p-5'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className={`mt-0.5 flex shrink-0 items-center justify-center rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 ${
                compact ? 'h-9 w-9' : 'h-11 w-11'
              }`}
              style={{ color: categoryDef?.color ?? '#102A43' }}
            >
              <CategoryIcon
                category={record.metadata.mainCategory}
                className={compact ? 'w-4 h-4' : 'w-5 h-5'}
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-[#0D9488] dark:text-[#5EEAD4]">
                  {categoryDef?.labelAr}
                </span>
                {record.metadata.areaNameAr && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{record.metadata.areaNameAr}</span>
                  </>
                )}
              </div>

              <h3
                className={`mt-0.5 font-bold text-[#102A43] dark:text-white leading-snug ${
                  compact ? 'text-sm' : 'text-base'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(record.id)}
                  className="text-right hover:text-[#0D9488] dark:hover:text-[#5EEAD4] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D9488] rounded"
                >
                  {record.name}
                </button>
              </h3>

              {specialtyText && (
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                  {specialtyText}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggleFavorite(record.id)}
            aria-label={
              isFavorite ? `إزالة ${record.name} من المفضلة` : `إضافة ${record.name} إلى المفضلة`
            }
            aria-pressed={isFavorite}
            className={`min-h-[42px] min-w-[42px] -mt-1 -ml-1 flex items-center justify-center rounded-xl transition-colors shrink-0 ${
              isFavorite
                ? 'text-[#C5A46D] bg-[#C5A46D]/12'
                : 'text-slate-400 hover:text-[#102A43] dark:hover:text-white hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
            }`}
          >
            <Bookmark className="w-5 h-5" fill={isFavorite ? 'currentColor' : 'none'} />
          </button>
        </div>

        <div
          className={`${
            compact ? 'mt-2.5 pt-2.5' : 'mt-3.5 pt-3.5'
          } border-t border-[#E9EFF4] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}
        >
          <div className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-400 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span className="line-clamp-2 leading-relaxed">
              {record.address || 'العنوان غير مذكور في السجل'}
            </span>
          </div>

          <div className="flex items-center flex-wrap gap-1.5 shrink-0">
            {primaryPhone && (
              <a
                href={`tel:${primaryPhone}`}
                aria-label={`اتصال بـ ${record.name} على الرقم ${primaryPhone}`}
                dir="ltr"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-[#102A43] dark:text-slate-100 tabular-nums hover:border-[#0D9488] hover:text-[#0D9488] transition-colors whitespace-nowrap shrink-0"
              >
                <Phone className="w-3.5 h-3.5 text-[#0D9488]" />
                <span>{formatPhoneDisplay(primaryPhone)}</span>
              </a>
            )}
            {primaryWhatsApp && onOpenWhatsApp && (
              <button
                type="button"
                onClick={() => onOpenWhatsApp(record, primaryWhatsApp.original)}
                aria-label={`حجز واتساب مع ${record.name}`}
                className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#15803D] transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>واتساب</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelect(record.id)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#102A43] dark:bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <span>التفاصيل</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </article>
    );
  }
);

RecordCard.displayName = 'RecordCard';
