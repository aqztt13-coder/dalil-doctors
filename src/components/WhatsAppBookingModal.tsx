import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Phone,
  WifiOff,
  X,
} from 'lucide-react';
import type { EnrichedRecord } from '../types/directory';
import {
  buildWhatsAppBookingMessage,
  buildWhatsAppBookingUrl,
  extractValidWhatsAppNumbers,
  normalizeIraqiMobileForWhatsApp,
  type ValidWhatsAppPhone,
} from '../utils/whatsapp';
import { useOnlineStatus } from '../hooks/usePWAInstall';

interface WhatsAppBookingModalProps {
  record: EnrichedRecord;
  initialPhone: string;
  onClose: () => void;
}

export const WhatsAppBookingModal: React.FC<WhatsAppBookingModalProps> = ({
  record,
  initialPhone,
  onClose,
}) => {
  const isOnline = useOnlineStatus();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const validPhones: ValidWhatsAppPhone[] = useMemo(() => {
    const list = extractValidWhatsAppNumbers(record.metadata.extractedPhones);
    const parsedInitial = normalizeIraqiMobileForWhatsApp(initialPhone);
    if (parsedInitial && !list.some((p) => p.international === parsedInitial.international)) {
      return [parsedInitial, ...list];
    }
    return list;
  }, [record.metadata.extractedPhones, initialPhone]);

  const defaultSelectedIntl = useMemo(() => {
    const parsedInitial = normalizeIraqiMobileForWhatsApp(initialPhone);
    if (parsedInitial) return parsedInitial.international;
    return validPhones[0]?.international ?? '';
  }, [initialPhone, validPhones]);

  const [selectedIntl, setSelectedIntl] = useState<string>(defaultSelectedIntl);
  const [patientName, setPatientName] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [launchNotice, setLaunchNotice] = useState(false);

  const selectedPhone = useMemo(
    () => validPhones.find((p) => p.international === selectedIntl) ?? validPhones[0] ?? null,
    [validPhones, selectedIntl]
  );

  useEffect(() => {
    setSelectedIntl(defaultSelectedIntl);
  }, [defaultSelectedIntl]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const trimmedName = patientName.replace(/\s+/g, ' ').trim();
  const previewMessage = trimmedName
    ? buildWhatsAppBookingMessage(trimmedName)
    : buildWhatsAppBookingMessage('اسم المراجع');

  const bookingPayload = useMemo(() => {
    if (!selectedPhone || !trimmedName) return null;
    return buildWhatsAppBookingUrl(selectedPhone.international, trimmedName);
  }, [selectedPhone, trimmedName]);

  const copyToClipboard = async (text: string, target: 'message' | 'phone') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (target === 'message') {
      setCopiedMessage(true);
      window.setTimeout(() => setCopiedMessage(false), 2500);
    } else {
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2500);
    }
  };

  const handleDisabledSubmitClick = () => {
    if (!trimmedName) {
      setValidationError('يرجى إدخال اسم المراجع أولاً لإنشاء رسالة الحجز.');
      inputRef.current?.focus();
    }
  };

  if (!selectedPhone) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#102A43]/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="whatsapp-booking-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-[#102A43] text-white px-5 py-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#16A34A] text-white shadow-xs">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="whatsapp-booking-title" className="text-base font-extrabold text-white truncate">
                الحجز عبر واتساب
              </h2>
              <p className="text-xs text-slate-300 truncate mt-0.5">{record.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الحجز عبر واتساب"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4">
          {/* Provider WhatsApp Destination Display */}
          <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#0F1E31] border border-[#E9EFF4] dark:border-slate-700 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-500 dark:text-slate-400">رقم العيادة / المزود المستلم للرسالة</span>
              <button
                type="button"
                onClick={() => copyToClipboard(selectedPhone.original, 'phone')}
                className="inline-flex items-center gap-1 font-semibold text-[#0D9488] dark:text-[#5EEAD4] hover:text-[#0F766E]"
              >
                {copiedPhone ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ الرقم</span>
                  </>
                )}
              </button>
            </div>

            {validPhones.length > 1 ? (
              <div className="flex flex-wrap gap-2">
                {validPhones.map((p) => {
                  const active = p.international === selectedPhone.international;
                  return (
                    <button
                      key={p.international}
                      type="button"
                      onClick={() => setSelectedIntl(p.international)}
                      dir="ltr"
                      className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-bold tabular-nums transition-colors ${
                        active
                          ? 'bg-[#16A34A] text-white border-[#16A34A]'
                          : 'bg-white dark:bg-[#132238] text-[#102A43] dark:text-slate-100 border-[#E9EFF4] dark:border-slate-700 hover:border-[#16A34A]'
                      }`}
                    >
                      {p.displayLocal}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="text-base font-extrabold text-[#102A43] dark:text-white tabular-nums" dir="ltr">
                  {selectedPhone.displayLocal}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums" dir="ltr">
                  +{selectedPhone.international}
                </span>
              </div>
            )}
          </div>

          {/* Offline Notice */}
          {!isOnline && (
            <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
              <p className="leading-relaxed">
                أنت حالياً بدون اتصال بالإنترنت. يمكنك تجهيز رسالة الحجز ونسخها الآن، لكن فتح واتساب وإرسال الرسالة يتطلبان اتصالاً بالإنترنت.
              </p>
            </div>
          )}

          {/* Single Required Field: اسم المراجع */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!trimmedName) {
                setValidationError('يرجى إدخال اسم المراجع أولاً لإنشاء رسالة الحجز.');
              }
            }}
            className="space-y-2"
          >
            <label
              htmlFor="whatsapp-patient-name"
              className="block text-sm font-bold text-[#102A43] dark:text-white"
            >
              اسم المراجع <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <input
              ref={inputRef}
              id="whatsapp-patient-name"
              name="patientName"
              type="text"
              required
              autoComplete="name"
              value={patientName}
              onChange={(e) => {
                setPatientName(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="أدخل اسم الشخص الذي يرغب بالحجز"
              className="w-full min-h-[46px] rounded-xl bg-white dark:bg-[#0F1E31] border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm text-[#1E293B] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#16A34A] focus:ring-2 focus:ring-[#16A34A]/20"
            />
            {validationError && (
              <p role="alert" className="flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{validationError}</span>
              </p>
            )}
          </form>

          {/* Exact Generated Message Preview */}
          <div className="rounded-2xl bg-[#F0FDF4] dark:bg-emerald-950/30 border border-[#BBF7D0] dark:border-emerald-800/60 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#166534] dark:text-emerald-300">معاينة رسالة الحجز قبل الإرسال</span>
              <button
                type="button"
                disabled={!trimmedName}
                onClick={() => bookingPayload && copyToClipboard(bookingPayload.message, 'message')}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#15803D] dark:text-emerald-300 hover:text-[#166534] disabled:opacity-40 transition-colors"
              >
                {copiedMessage ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>تم نسخ الرسالة</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ الرسالة</span>
                  </>
                )}
              </button>
            </div>
            <p
              data-testid="whatsapp-message-preview"
              className={`text-sm leading-relaxed font-semibold ${
                trimmedName ? 'text-[#102A43] dark:text-white' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {previewMessage}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              تُفتح الرسالة جاهزة داخل تطبيق واتساب لتراجعها وترسلها بنفسك. لا يرسل التطبيق أي رسالة تلقائياً.
            </p>
          </div>

          {/* Launch / Fallback Notification */}
          {launchNotice && (
            <div
              role="status"
              className="rounded-xl bg-[#F8FAFC] dark:bg-[#0F1E31] border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
            >
              في حال لم يفتح تطبيق واتساب تلقائياً أو لم يكن الرقم مسجلاً في واتساب، يمكنك{' '}
              <strong className="text-[#102A43] dark:text-white">نسخ رسالة الحجز</strong> أعلاه أو{' '}
              <strong className="text-[#102A43] dark:text-white">الاتصال الهاتفي المباشر</strong> بالعيادة على الرقم{' '}
              <span className="font-bold tabular-nums" dir="ltr">
                {selectedPhone.displayLocal}
              </span>
              .
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
            {bookingPayload ? (
              <a
                href={bookingPayload.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setLaunchNotice(true)}
                className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#15803D] transition-colors shadow-xs"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>فتح واتساب وإرسال الحجز</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-85" />
              </a>
            ) : (
              <button
                type="button"
                onClick={handleDisabledSubmitClick}
                className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#16A34A]/60 px-5 py-2.5 text-sm font-bold text-white hover:bg-[#16A34A]/75 transition-colors"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>فتح واتساب وإرسال الحجز</span>
              </button>
            )}

            <a
              href={`tel:${selectedPhone.original}`}
              className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-[#0F1E31] border border-[#E9EFF4] dark:border-slate-700 px-4 py-2.5 text-sm font-bold text-[#102A43] dark:text-slate-100 hover:border-[#0D9488] hover:text-[#0D9488] transition-colors whitespace-nowrap"
            >
              <Phone className="w-4 h-4 text-[#0D9488]" />
              <span>اتصال بديل</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
