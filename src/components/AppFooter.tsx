import React from 'react';
import { Mail, MapPin, Phone } from 'lucide-react';
import type { AppSettings } from '../types/directory';
import { buildDirectWhatsAppChatUrl, buildInstagramProfileUrl } from '../utils/whatsapp';

interface AppFooterProps {
  settings: AppSettings;
}

export const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M12.04 2C6.54 2 2.08 6.46 2.08 11.96c0 1.75.46 3.47 1.33 4.98L2 22l5.2-1.36a9.92 9.92 0 0 0 4.84 1.24h.01c5.5 0 9.96-4.46 9.96-9.96C22.01 6.46 17.54 2 12.04 2Z"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M16.58 14.43c-.25-.13-1.49-.74-1.72-.82-.23-.08-.4-.13-.57.12-.17.25-.65.82-.8.99-.15.17-.3.19-.55.06-.25-.12-1.07-.39-2.04-1.26-.75-.67-1.26-1.5-1.41-1.75-.15-.25-.02-.39.11-.51.11-.11.25-.3.38-.44.13-.15.17-.25.25-.42.08-.17.04-.32-.02-.44-.06-.13-.57-1.37-.78-1.88-.2-.49-.42-.43-.57-.44h-.49c-.17 0-.44.06-.67.32-.23.25-.88.86-.88 2.1s.9 2.43 1.03 2.6c.13.17 1.77 2.71 4.29 3.8.6.26 1.07.41 1.43.53.6.19 1.15.16 1.58.1.48-.07 1.49-.61 1.7-1.2.21-.59.21-1.1.15-1.2-.06-.1-.23-.17-.49-.29Z"
      fill="currentColor"
    />
  </svg>
);

export const InstagramIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <rect
      x="3"
      y="3"
      width="18"
      height="18"
      rx="5"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <circle cx="12" cy="12" r="4.1" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="17.3" cy="6.7" r="1.15" fill="currentColor" />
  </svg>
);

export const AppFooter: React.FC<AppFooterProps> = ({ settings }) => {
  const { general } = settings;
  const whatsappLink = buildDirectWhatsAppChatUrl(general.contactWhatsApp);
  const instagramLink = buildInstagramProfileUrl(general.contactInstagram);

  return (
    <footer
      aria-label="تذييل التطبيق ومعلومات التواصل"
      className="mt-10 border-t border-[#E9EFF4] dark:border-slate-800/90 pt-5 pb-2"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Identity & Location */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="font-extrabold text-[#102A43] dark:text-white">
            {general.appName}
          </span>
          {general.contactAddress && (
            <>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <MapPin className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
                <span>{general.contactAddress}</span>
              </span>
            </>
          )}
        </div>

        {/* Direct Contact Links */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 ml-1">
            تواصل معنا:
          </span>

          {whatsappLink && (
            <a
              href={whatsappLink.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`التواصل عبر واتساب ${whatsappLink.displayPhone}`}
              className="min-h-[36px] inline-flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-3 py-1.5 text-xs font-bold text-[#102A43] dark:text-slate-100 hover:border-emerald-500/60 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 shrink-0">
                <WhatsAppIcon className="w-3.5 h-3.5" />
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                واتساب
              </span>
              <span dir="ltr" className="tabular-nums font-bold tracking-tight">
                {whatsappLink.displayPhone}
              </span>
            </a>
          )}

          {instagramLink && (
            <a
              href={instagramLink.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`حساب إنستغرام ${instagramLink.handle}`}
              className="min-h-[36px] inline-flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-3 py-1.5 text-xs font-bold text-[#102A43] dark:text-slate-100 hover:border-pink-500/50 hover:text-pink-700 dark:hover:text-pink-400 transition-colors"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-pink-50 dark:bg-pink-950/50 text-pink-600 dark:text-pink-400 shrink-0">
                <InstagramIcon className="w-3.5 h-3.5" />
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                إنستغرام
              </span>
              <span dir="ltr" className="font-bold tracking-tight">
                @{instagramLink.handle}
              </span>
            </a>
          )}

          {general.contactPhone && (
            <a
              href={`tel:${general.contactPhone}`}
              dir="ltr"
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#0D9488] hover:text-[#0D9488] transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
              <span>{general.contactPhone}</span>
            </a>
          )}

          {general.contactEmail && (
            <a
              href={`mailto:${general.contactEmail}`}
              dir="ltr"
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#0D9488] hover:text-[#0D9488] transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
              <span>{general.contactEmail}</span>
            </a>
          )}
        </div>
      </div>
    </footer>
  );
};
