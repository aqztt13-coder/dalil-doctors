import React, { useState } from 'react';
import { Download, Smartphone, Wifi, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { BrandLogo } from './BrandLogo';

interface PWAInstallButtonProps {
  variant?: 'toolbar' | 'toolbar-compact' | 'sidebar' | 'banner' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'toolbar' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <div className="rounded-xl border border-[#0D9488]/30 bg-[#0D9488]/5 px-4 py-3 text-sm text-[#102A43] dark:text-slate-100">
          التطبيق مثبّت حالياً ويعمل كتطبيق مستقل (Standalone PWA) دون الحاجة للاتصال بالإنترنت.
        </div>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const isCompactToolbar = variant === 'toolbar-compact';
  const isToolbar = variant === 'toolbar';

  const buttonClasses = isCompactToolbar
    ? 'h-9 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] px-2.5 text-[11px] font-bold text-white hover:bg-[#0F766E] transition-colors whitespace-nowrap shrink-0 shadow-xs'
    : isToolbar
      ? 'h-9 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-3.5 text-xs font-bold text-white hover:bg-[#0F766E] transition-colors whitespace-nowrap shrink-0 shadow-xs'
      : variant === 'sidebar'
        ? 'w-full flex items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F766E] transition-colors whitespace-nowrap shrink-0'
        : variant === 'settings'
          ? 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#102A43] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1B3B5A] transition-colors whitespace-nowrap shrink-0'
          : 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F766E] transition-colors whitespace-nowrap shrink-0';

  const label = isCompactToolbar
    ? 'تثبيت'
    : isInstallable
      ? 'تثبيت التطبيق'
      : 'تثبيت للاستخدام بدون إنترنت';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label={isInstallable ? 'تثبيت التطبيق على جهازك' : 'تثبيت التطبيق للاستخدام بدون إنترنت'}
        title={isInstallable ? 'تثبيت التطبيق على جهازك' : 'تثبيت للاستخدام بدون إنترنت'}
        className={buttonClasses}
      >
        {isIOS ? (
          <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#102A43]/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 shadow-xl border border-[#E9EFF4] dark:border-slate-800">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <BrandLogo size={44} />
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="text-base font-bold text-[#102A43] dark:text-white"
                  >
                    تثبيت دليل عيادات البصرة
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    يعمل بالكامل بدون اتصال بالإنترنت بعد التثبيت
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق نافذة التثبيت"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 hover:text-[#102A43] dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm text-[#1E293B] dark:text-slate-200 leading-relaxed">
              {isIOS ? (
                <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 p-4 border border-[#E9EFF4] dark:border-slate-700">
                  <p className="font-semibold text-[#102A43] dark:text-white mb-2">
                    على أجهزة iPhone و iPad (متصفح Safari):
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-300 text-xs">
                    <li>اضغط على زر المشاركة (Share) في شريط المتصفح السفلي.</li>
                    <li>مرّر للأسفل واختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).</li>
                    <li>اضغط «إضافة» ليظهر التطبيق بجانب تطبيقاتك ويعمل بدون إنترنت.</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 p-4 border border-[#E9EFF4] dark:border-slate-700">
                    <p className="font-semibold text-[#102A43] dark:text-white mb-1.5">
                      على Android و Windows (Chrome / Edge):
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 text-xs leading-relaxed">
                      افتح قائمة المتصفح (⋮) واختر «تثبيت التطبيق» (Install App) أو اضغط أيقونة التثبيت في شريط العنوان.
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/70 p-4 border border-[#E9EFF4] dark:border-slate-700">
                    <p className="font-semibold text-[#102A43] dark:text-white mb-1.5">
                      على أجهزة iOS (Safari):
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 text-xs leading-relaxed">
                      اضغط زر المشاركة ثم اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 transition-colors"
              >
                فهمت
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface ConnectionStatusBadgeProps {
  compact?: boolean;
}

export const ConnectionStatusBadge: React.FC<ConnectionStatusBadgeProps> = ({ compact = false }) => {
  const isOnline = useOnlineStatus();

  return (
    <div
      role="status"
      aria-live="polite"
      data-connection-status={isOnline ? 'online' : 'offline'}
      title={
        isOnline
          ? 'متصل بالإنترنت (Online)'
          : 'غير متصل بالإنترنت — التطبيق يعمل محلياً بالكامل (Offline)'
      }
      className={`inline-flex items-center gap-1.5 rounded-xl border font-semibold whitespace-nowrap shrink-0 select-none transition-colors ${
        compact ? 'h-9 px-2 text-[11px]' : 'h-9 px-3 text-xs'
      } ${
        isOnline
          ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300'
          : 'bg-amber-50/95 dark:bg-amber-950/40 border-amber-200/90 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
      }`}
    >
      {isOnline ? (
        <Wifi className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      ) : (
        <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      )}
      <span>{isOnline ? 'متصل' : 'غير متصل'}</span>
    </div>
  );
};
