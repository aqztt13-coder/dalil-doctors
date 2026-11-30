import React, { useEffect, useState } from 'react';
import {
  Check,
  LayoutGrid,
  List,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sliders,
  Sun,
} from 'lucide-react';
import type {
  AppSettings,
  AppearanceSettings,
  ColorPreset,
  DisplayDensity,
  FontScaleOption,
  GeneralAppSettings,
  LogoVariant,
  ThemePreference,
} from '../../types/directory';
import { DEFAULT_SETTINGS } from '../../utils/settingsDefaults';
import { BrandLogo } from '../../components/BrandLogo';

interface AdminGeneralAndAppearancePanelProps {
  mode: 'general' | 'appearance';
  settings: AppSettings;
  onSaveSettings: (next: AppSettings, summaryAr: string) => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

const COLOR_PRESETS: { id: ColorPreset; labelAr: string; primary: string; accent: string; gold: string }[] = [
  {
    id: 'navy-teal',
    labelAr: 'كحلي وفيروزي طبي (الافتراضي)',
    primary: '#102A43',
    accent: '#0D9488',
    gold: '#C5A46D',
  },
  {
    id: 'emerald-slate',
    labelAr: 'زمردي طبي داكن',
    primary: '#0F2922',
    accent: '#059669',
    gold: '#D4A559',
  },
  {
    id: 'royal-gold',
    labelAr: 'أزرق ملكي وذهبي',
    primary: '#172554',
    accent: '#B48A45',
    gold: '#D4B475',
  },
];

export const AdminGeneralAndAppearancePanel: React.FC<AdminGeneralAndAppearancePanelProps> = ({
  mode,
  settings,
  onSaveSettings,
  onNotify,
}) => {
  const [generalDraft, setGeneralDraft] = useState<GeneralAppSettings>(settings.general);
  const [appearanceDraft, setAppearanceDraft] = useState<AppearanceSettings>(settings.appearance);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setGeneralDraft(settings.general);
    setAppearanceDraft(settings.appearance);
  }, [settings]);

  const isGeneralDirty = JSON.stringify(generalDraft) !== JSON.stringify(settings.general);
  const isAppearanceDirty = JSON.stringify(appearanceDraft) !== JSON.stringify(settings.appearance);

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!generalDraft.appName.trim()) {
      onNotify('error', 'لا يمكن ترك اسم التطبيق فارغاً.');
      return;
    }
    setSaving(true);
    try {
      await onSaveSettings(
        { ...settings, general: generalDraft },
        'تحديث الإعدادات العامة وهوية التطبيق'
      );
      onNotify('success', 'تم حفظ الإعدادات العامة بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الإعدادات العامة.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAppearance = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(
        {
          ...settings,
          fontScale: appearanceDraft.fontScale,
          appearance: appearanceDraft,
        },
        `تحديث إعدادات المظهر (${appearanceDraft.theme === 'dark' ? 'الوضع الداكن' : appearanceDraft.theme === 'light' ? 'الوضع الفاتح' : 'تلقائي'})`
      );
      onNotify('success', 'تم حفظ وتطبيق إعدادات المظهر والعرض بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ إعدادات المظهر.');
    } finally {
      setSaving(false);
    }
  };

  if (mode === 'general') {
    return (
      <form onSubmit={handleSaveGeneral} className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-[#102A43] dark:text-white flex items-center gap-2">
              <Sliders className="w-5 h-5 text-[#0D9488]" />
              <span>الإعدادات العامة للتطبيق</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              إدارة اسم التطبيق والوصف وهوية الشعار ومعلومات التواصل والتعريف المعروضة للزوار.
            </p>
          </div>
          {isGeneralDirty && (
            <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
              • توجد تغييرات غير محفوظة
            </span>
          )}
        </div>

        {/* Identity & Branding */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
            الهوية والعلامة البصرية
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="gen-app-name"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                اسم التطبيق الرئيسي
              </label>
              <input
                id="gen-app-name"
                type="text"
                value={generalDraft.appName}
                onChange={(e) => setGeneralDraft((p) => ({ ...p, appName: e.target.value }))}
                required
                className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gen-app-subtitle"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                العنوان الفرعي
              </label>
              <input
                id="gen-app-subtitle"
                type="text"
                value={generalDraft.appSubtitle}
                onChange={(e) => setGeneralDraft((p) => ({ ...p, appSubtitle: e.target.value }))}
                className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="gen-app-desc"
              className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
            >
              وصف التطبيق في الواجهة الرئيسية
            </label>
            <textarea
              id="gen-app-desc"
              rows={2}
              value={generalDraft.appDescription}
              onChange={(e) => setGeneralDraft((p) => ({ ...p, appDescription: e.target.value }))}
              className="w-full rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-2.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
            />
          </div>

          {/* Logo Style & Visibility */}
          <div className="pt-2 border-t border-[#E9EFF4] dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[#102A43] dark:text-white">
                  عرض شعار التطبيق في الشريط الجانبي والواجهة
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  يمكن اختيار النمط البصري للشعار أو إخفاؤه من الشريط الجانبي.
                </div>
              </div>
              <input
                type="checkbox"
                checked={generalDraft.showBrandLogo}
                onChange={(e) =>
                  setGeneralDraft((p) => ({ ...p, showBrandLogo: e.target.checked }))
                }
                aria-label="عرض شعار التطبيق"
                className="h-4 w-4 accent-[#0D9488]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'default', label: 'الشعار الرسمي (الدبوس والرمز الطبي)' },
                  { id: 'minimal', label: 'شعار طبي مبسّط' },
                  { id: 'monogram', label: 'شعار بإطار ذهبي' },
                ] as { id: LogoVariant; label: string }[]
              ).map((v) => {
                const active = generalDraft.logoVariant === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setGeneralDraft((p) => ({ ...p, logoVariant: v.id }))}
                    className={`flex items-center gap-3 rounded-xl border p-3 text-right transition-colors ${
                      active
                        ? 'border-[#0D9488] bg-[#0D9488]/10'
                        : 'border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/60 hover:border-slate-300'
                    }`}
                  >
                    <BrandLogo size={36} variant={v.id} className="rounded-lg shrink-0" />
                    <span className="text-xs font-bold text-[#102A43] dark:text-white">
                      {v.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Language & RTL status */}
          <div className="pt-2 border-t border-[#E9EFF4] dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E9EFF4] dark:border-slate-700 p-3">
              <div className="text-slate-500 dark:text-slate-400">اللغة الافتراضية</div>
              <div className="font-bold text-[#102A43] dark:text-white mt-0.5">
                العربية (ar) — مفعّلة افتراضياً
              </div>
            </div>
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E9EFF4] dark:border-slate-700 p-3">
              <div className="text-slate-500 dark:text-slate-400">اتجاه الواجهة (RTL)</div>
              <div className="font-bold text-[#102A43] dark:text-white mt-0.5">
                من اليمين إلى اليسار (RTL) — مفعّل بالكامل
              </div>
            </div>
          </div>
        </section>

        {/* Contact & About Info */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">
            معلومات التواصل ونبذة عن الدليل
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="gen-contact-whatsapp"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                رقم واتساب للتواصل (التذييل)
              </label>
              <input
                id="gen-contact-whatsapp"
                type="text"
                dir="ltr"
                value={generalDraft.contactWhatsApp}
                onChange={(e) =>
                  setGeneralDraft((p) => ({ ...p, contactWhatsApp: e.target.value }))
                }
                placeholder="07703476960"
                className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gen-contact-instagram"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                حساب إنستغرام (التذييل)
              </label>
              <input
                id="gen-contact-instagram"
                type="text"
                dir="ltr"
                value={generalDraft.contactInstagram}
                onChange={(e) =>
                  setGeneralDraft((p) => ({ ...p, contactInstagram: e.target.value }))
                }
                placeholder="e.ali980"
                className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gen-contact-address"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                الموقع / المحافظة
              </label>
              <input
                id="gen-contact-address"
                type="text"
                value={generalDraft.contactAddress}
                onChange={(e) =>
                  setGeneralDraft((p) => ({ ...p, contactAddress: e.target.value }))
                }
                className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gen-contact-phone"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                هاتف التواصل الإداري (اختياري)
              </label>
              <input
                id="gen-contact-phone"
                type="text"
                dir="ltr"
                value={generalDraft.contactPhone}
                onChange={(e) => setGeneralDraft((p) => ({ ...p, contactPhone: e.target.value }))}
                placeholder="0770..."
                className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="gen-contact-email"
                className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
              >
                البريد الإلكتروني (اختياري)
              </label>
              <input
                id="gen-contact-email"
                type="email"
                dir="ltr"
                value={generalDraft.contactEmail}
                onChange={(e) => setGeneralDraft((p) => ({ ...p, contactEmail: e.target.value }))}
                placeholder="info@example.com"
                className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="gen-about-text"
              className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
            >
              نص التعريف بالدليل (نبذة عن التطبيق)
            </label>
            <textarea
              id="gen-about-text"
              rows={3}
              value={generalDraft.aboutText}
              onChange={(e) => setGeneralDraft((p) => ({ ...p, aboutText: e.target.value }))}
              className="w-full rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-2.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="gen-appreciation-text"
              className="block text-xs font-bold text-[#102A43] dark:text-slate-200"
            >
              فقرة الشكر والتقدير
            </label>
            <input
              id="gen-appreciation-text"
              type="text"
              value={generalDraft.appreciationText}
              onChange={(e) =>
                setGeneralDraft((p) => ({ ...p, appreciationText: e.target.value }))
              }
              className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-slate-800 border border-[#E9EFF4] dark:border-slate-700 px-3.5 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
            />
          </div>
        </section>

        {/* Save / Cancel / Reset Footer */}
        <div className="flex items-center flex-wrap gap-2">
          <button
            type="submit"
            disabled={saving || !isGeneralDirty}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-45 whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            <span>{saving ? 'جارٍ الحفظ...' : 'حفظ التغييرات'}</span>
          </button>
          <button
            type="button"
            disabled={!isGeneralDirty}
            onClick={() => setGeneralDraft(settings.general)}
            className="min-h-[42px] rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-45 whitespace-nowrap"
          >
            إلغاء التعديلات
          </button>
          <button
            type="button"
            onClick={() => setGeneralDraft(DEFAULT_SETTINGS.general)}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#0D9488] whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>استعادة الافتراضي</span>
          </button>
        </div>
      </form>
    );
  }

  // Appearance Settings (Section E)
  return (
    <form onSubmit={handleSaveAppearance} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-[#102A43] dark:text-white flex items-center gap-2">
            <Palette className="w-5 h-5 text-[#0D9488]" />
            <span>إعدادات المظهر والعرض</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            تُطبق تغييرات المظهر والوضع الداكن وحجم الخط ونمط البطاقات فوراً على كامل التطبيق وتُحفظ محلياً.
          </p>
        </div>
        {isAppearanceDirty && (
          <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
            • توجد تغييرات غير محفوظة
          </span>
        )}
      </div>

      {/* Theme Mode */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-4">
        <h3 className="text-sm font-extrabold text-[#102A43] dark:text-white">نمط الألوان (الثيم)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(
            [
              { id: 'light', label: 'الوضع الفاتح', desc: 'واجهة بيضاء طبية واضحة', icon: Sun },
              { id: 'dark', label: 'الوضع الداكن', desc: 'مريح للعين في الإضاءة المنخفضة', icon: Moon },
              { id: 'system', label: 'تلقائي حسب الجهاز', desc: 'يتبع إعدادات نظام التشغيل', icon: Monitor },
            ] as { id: ThemePreference; label: string; desc: string; icon: React.ComponentType<{ className?: string }> }[]
          ).map((opt) => {
            const Icon = opt.icon;
            const active = appearanceDraft.theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAppearanceDraft((p) => ({ ...p, theme: opt.id }))}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-right transition-colors ${
                  active
                    ? 'border-[#0D9488] bg-[#0D9488]/10'
                    : 'border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/60 hover:border-slate-300'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    active ? 'text-[#0D9488]' : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#102A43] dark:text-white">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {opt.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Color Presets */}
        <div className="pt-3 border-t border-[#E9EFF4] dark:border-slate-800 space-y-2.5">
          <div className="text-xs font-bold text-[#102A43] dark:text-white">
            لوحة الألوان الأساسية (Brand Accent)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {COLOR_PRESETS.map((preset) => {
              const active = appearanceDraft.colorPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setAppearanceDraft((p) => ({ ...p, colorPreset: preset.id }))}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-right transition-colors ${
                    active
                      ? 'border-[#0D9488] bg-[#0D9488]/10'
                      : 'border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/60'
                  }`}
                >
                  <span className="text-xs font-bold text-[#102A43] dark:text-white">
                    {preset.labelAr}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className="w-4 h-4 rounded-full border border-white/60"
                      style={{ backgroundColor: preset.primary }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-white/60"
                      style={{ backgroundColor: preset.accent }}
                    />
                    <span
                      className="w-4 h-4 rounded-full border border-white/60"
                      style={{ backgroundColor: preset.gold }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Typography, Density & Card Layout */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-800 p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Font Scale */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#102A43] dark:text-white">حجم الخط</div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'small', label: 'صغير' },
                  { id: 'normal', label: 'متوسط' },
                  { id: 'large', label: 'كبير' },
                ] as { id: FontScaleOption; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAppearanceDraft((p) => ({ ...p, fontScale: opt.id }))}
                  className={`min-h-[38px] flex-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                    appearanceDraft.fontScale === opt.id
                      ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-transparent'
                      : 'bg-[#F8FAFC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-[#E9EFF4] dark:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Display Density */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#102A43] dark:text-white">كثافة العرض</div>
            <div className="flex gap-1.5">
              {(
                [
                  { id: 'comfortable', label: 'مريح' },
                  { id: 'compact', label: 'مدمج' },
                ] as { id: DisplayDensity; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAppearanceDraft((p) => ({ ...p, density: opt.id }))}
                  className={`min-h-[38px] flex-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                    appearanceDraft.density === opt.id
                      ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-transparent'
                      : 'bg-[#F8FAFC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-[#E9EFF4] dark:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Card Layout */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#102A43] dark:text-white">تخطيط بطاقات الدليل</div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setAppearanceDraft((p) => ({ ...p, cardLayout: 'grid' }))}
                className={`min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                  appearanceDraft.cardLayout === 'grid'
                    ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-transparent'
                    : 'bg-[#F8FAFC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-[#E9EFF4] dark:border-slate-700'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>شبكة</span>
              </button>
              <button
                type="button"
                onClick={() => setAppearanceDraft((p) => ({ ...p, cardLayout: 'list' }))}
                className={`min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                  appearanceDraft.cardLayout === 'list'
                    ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-transparent'
                    : 'bg-[#F8FAFC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-[#E9EFF4] dark:border-slate-700'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>قائمة</span>
              </button>
            </div>
          </div>
        </div>

        {/* Navigation & Home Preferences */}
        <div className="pt-3 border-t border-[#E9EFF4] dark:border-slate-800 space-y-3">
          <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
            <div>
              <div className="font-bold text-[#102A43] dark:text-white">
                عرض عدادات السجلات في قائمة التنقل
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                إظهار عدد المفضلة وإجمالي السجلات في الشريط الجانبي.
              </div>
            </div>
            <input
              type="checkbox"
              checked={appearanceDraft.showNavCounts}
              onChange={(e) =>
                setAppearanceDraft((p) => ({ ...p, showNavCounts: e.target.checked }))
              }
              className="h-4 w-4 accent-[#0D9488]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
            <div>
              <div className="font-bold text-[#102A43] dark:text-white">
                عرض شريط الإحصائيات السريعة في الصفحة الرئيسية
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                يعرض عدد الأطباء والمؤسسات والاختصاصات والمواقع المتاحة على الخريطة.
              </div>
            </div>
            <input
              type="checkbox"
              checked={appearanceDraft.showQuickStatsOnHome}
              onChange={(e) =>
                setAppearanceDraft((p) => ({ ...p, showQuickStatsOnHome: e.target.checked }))
              }
              className="h-4 w-4 accent-[#0D9488]"
            />
          </label>
        </div>
      </section>

      <div className="flex items-center flex-wrap gap-2">
        <button
          type="submit"
          disabled={saving || !isAppearanceDirty}
          className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-45 whitespace-nowrap"
        >
          <Check className="w-4 h-4" />
          <span>{saving ? 'جارٍ التطبيق...' : 'حفظ وتطبيق المظهر'}</span>
        </button>
        <button
          type="button"
          disabled={!isAppearanceDirty}
          onClick={() => setAppearanceDraft(settings.appearance)}
          className="min-h-[42px] rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-45 whitespace-nowrap"
        >
          إلغاء التعديلات
        </button>
        <button
          type="button"
          onClick={() => setAppearanceDraft(DEFAULT_SETTINGS.appearance)}
          className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#0D9488] whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>استعادة المظهر الافتراضي</span>
        </button>
      </div>
    </form>
  );
};
