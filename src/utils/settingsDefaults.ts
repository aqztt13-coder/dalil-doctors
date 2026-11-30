import type {
  AppSettings,
  ColorPreset,
  DisplayDensity,
  FontScaleOption,
  LogoVariant,
  MainCategoryId,
  SpecialtyDisplayMode,
  ThemePreference,
} from '../types/directory';

export const APP_VERSION = '2.0.0';
export const APP_BUILD_LABEL = 'PWA Offline · MapLibre + PMTiles';

export const ALL_CATEGORY_IDS: MainCategoryId[] = [
  'doctors',
  'dental',
  'pharmacies',
  'labs',
  'hospitals',
  'clinics',
  'centers',
  'radiology',
  'physiotherapy',
  'equipment',
  'other',
  'unclassified',
];

export const DEFAULT_SETTINGS: AppSettings = {
  fontScale: 'normal',
  customGeoOverrides: {},
  customGeoJsonFeatures: null,
  general: {
    appName: 'دليل عيادات البصرة',
    appSubtitle: 'Basra Medical Directory',
    appDescription:
      'الدليل الطبي الشامل للعيادات والأطباء والمستشفيات والصيدليات والمختبرات في محافظة البصرة — يعمل بالكامل دون إنترنت.',
    logoVariant: 'default',
    showBrandLogo: true,
    language: 'ar',
    rtl: true,
    contactPhone: '',
    contactWhatsApp: '07703476960',
    contactInstagram: 'e.ali980',
    contactEmail: '',
    contactAddress: 'محافظة البصرة، العراق.',
    aboutText:
      'دليل طبي محلي مستقل يهدف إلى تسهيل الوصول إلى الأطباء والمؤسسات الصحية في محافظة البصرة بأعلى درجات الدقة والموثوقية، والعمل الكامل دون الحاجة للاتصال بالإنترنت.',
    appreciationText: 'شكر خاص للمهندس علي عواد حسن .',
  },
  categories: {
    hiddenCategoryIds: [],
    categoryOrder: [...ALL_CATEGORY_IDS],
    specialtyDisplayMode: 'normalized',
    includeNotesInSearch: true,
    includeOriginalSpecialtyInSearch: true,
  },
  map: {
    enabled: true,
    defaultCenterKey: 'basra-city',
    defaultZoom: 12.6,
    defaultCategories: [],
    showExactMarkers: true,
    showApproximateMarkers: true,
    showAreaLabels: true,
  },
  appearance: {
    theme: 'light',
    colorPreset: 'navy-teal',
    fontScale: 'normal',
    density: 'comfortable',
    cardLayout: 'grid',
    showNavCounts: true,
    showQuickStatsOnHome: true,
  },
  security: {
    sessionTimeoutMinutes: 20,
  },
};

const VALID_THEMES = new Set<ThemePreference>(['light', 'dark', 'system']);
const VALID_PRESETS = new Set<ColorPreset>(['navy-teal', 'emerald-slate', 'royal-gold']);
const VALID_FONT_SCALES = new Set<FontScaleOption>(['small', 'normal', 'large']);
const VALID_DENSITIES = new Set<DisplayDensity>(['comfortable', 'compact']);
const VALID_LOGO_VARIANTS = new Set<LogoVariant>(['default', 'minimal', 'monogram']);
const VALID_SPEC_MODES = new Set<SpecialtyDisplayMode>(['normalized', 'original', 'both']);
const VALID_CATEGORY_SET = new Set<MainCategoryId>(ALL_CATEGORY_IDS);

const LEGACY_DEFAULT_ABOUT_TEXT =
  'دليل طبي محلي مستقل يهدف إلى تسهيل الوصول إلى الأطباء والمؤسسات الصحية في محافظة البصرة بأعلى درجات الدقة والموثوقية والعمل الكامل دون الحاجة للاتصال بالإنترنت.';
const LEGACY_DEFAULT_ADDRESS = 'محافظة البصرة، العراق';

function sanitizeText(val: unknown, fallback: string, maxLen = 500): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

/**
 * Safely merges partial or legacy (v1/v2) stored settings with DEFAULT_SETTINGS,
 * preserving customGeoOverrides, customGeoJsonFeatures, and fontScale cleanly.
 */
export function mergeWithDefaultSettings(partial?: Partial<AppSettings> | null): AppSettings {
  if (!partial || typeof partial !== 'object') {
    return structuredClone(DEFAULT_SETTINGS);
  }

  const rawFontScale = partial.appearance?.fontScale ?? partial.fontScale ?? DEFAULT_SETTINGS.fontScale;
  const fontScale: FontScaleOption = VALID_FONT_SCALES.has(rawFontScale as FontScaleOption)
    ? (rawFontScale as FontScaleOption)
    : 'normal';

  const rawOrder = Array.isArray(partial.categories?.categoryOrder)
    ? partial.categories.categoryOrder.filter((id): id is MainCategoryId =>
        VALID_CATEGORY_SET.has(id as MainCategoryId)
      )
    : [];
  const mergedOrder: MainCategoryId[] = [
    ...new Set([...rawOrder, ...ALL_CATEGORY_IDS]),
  ];

  const hiddenCategoryIds = Array.isArray(partial.categories?.hiddenCategoryIds)
    ? [
        ...new Set(
          partial.categories.hiddenCategoryIds.filter((id): id is MainCategoryId =>
            VALID_CATEGORY_SET.has(id as MainCategoryId)
          )
        ),
      ]
    : [];

  const defaultCategories = Array.isArray(partial.map?.defaultCategories)
    ? [
        ...new Set(
          partial.map.defaultCategories.filter((id): id is MainCategoryId =>
            VALID_CATEGORY_SET.has(id as MainCategoryId)
          )
        ),
      ]
    : [];

  const rawTimeout = Number(partial.security?.sessionTimeoutMinutes);
  const sessionTimeoutMinutes =
    Number.isFinite(rawTimeout) && rawTimeout >= 5 && rawTimeout <= 120
      ? Math.round(rawTimeout)
      : DEFAULT_SETTINGS.security.sessionTimeoutMinutes;

  const rawZoom = Number(partial.map?.defaultZoom);
  const defaultZoom =
    Number.isFinite(rawZoom) && rawZoom >= 8.5 && rawZoom <= 16.5
      ? Number(rawZoom.toFixed(1))
      : DEFAULT_SETTINGS.map.defaultZoom;

  const theme = VALID_THEMES.has(partial.appearance?.theme as ThemePreference)
    ? (partial.appearance!.theme as ThemePreference)
    : DEFAULT_SETTINGS.appearance.theme;

  const colorPreset = VALID_PRESETS.has(partial.appearance?.colorPreset as ColorPreset)
    ? (partial.appearance!.colorPreset as ColorPreset)
    : DEFAULT_SETTINGS.appearance.colorPreset;

  const density = VALID_DENSITIES.has(partial.appearance?.density as DisplayDensity)
    ? (partial.appearance!.density as DisplayDensity)
    : DEFAULT_SETTINGS.appearance.density;

  const cardLayout =
    partial.appearance?.cardLayout === 'list' || partial.appearance?.cardLayout === 'grid'
      ? partial.appearance.cardLayout
      : DEFAULT_SETTINGS.appearance.cardLayout;

  const logoVariant = VALID_LOGO_VARIANTS.has(partial.general?.logoVariant as LogoVariant)
    ? (partial.general!.logoVariant as LogoVariant)
    : DEFAULT_SETTINGS.general.logoVariant;

  const specialtyDisplayMode = VALID_SPEC_MODES.has(
    partial.categories?.specialtyDisplayMode as SpecialtyDisplayMode
  )
    ? (partial.categories!.specialtyDisplayMode as SpecialtyDisplayMode)
    : DEFAULT_SETTINGS.categories.specialtyDisplayMode;

  return {
    fontScale,
    customGeoOverrides:
      partial.customGeoOverrides && typeof partial.customGeoOverrides === 'object'
        ? { ...partial.customGeoOverrides }
        : {},
    customGeoJsonFeatures: partial.customGeoJsonFeatures ?? null,
    general: {
      appName: sanitizeText(partial.general?.appName, DEFAULT_SETTINGS.general.appName, 80) ||
        DEFAULT_SETTINGS.general.appName,
      appSubtitle: sanitizeText(partial.general?.appSubtitle, DEFAULT_SETTINGS.general.appSubtitle, 100),
      appDescription: sanitizeText(
        partial.general?.appDescription,
        DEFAULT_SETTINGS.general.appDescription,
        300
      ),
      logoVariant,
      showBrandLogo:
        typeof partial.general?.showBrandLogo === 'boolean'
          ? partial.general.showBrandLogo
          : DEFAULT_SETTINGS.general.showBrandLogo,
      language: 'ar',
      rtl: true,
      contactPhone: sanitizeText(partial.general?.contactPhone, '', 40),
      contactWhatsApp:
        partial.general?.contactWhatsApp === undefined
          ? DEFAULT_SETTINGS.general.contactWhatsApp
          : sanitizeText(partial.general.contactWhatsApp, '', 40),
      contactInstagram:
        partial.general?.contactInstagram === undefined
          ? DEFAULT_SETTINGS.general.contactInstagram
          : sanitizeText(partial.general.contactInstagram, '', 60),
      contactEmail: sanitizeText(partial.general?.contactEmail, '', 120),
      contactAddress: (() => {
        const rawAddr = sanitizeText(
          partial.general?.contactAddress,
          DEFAULT_SETTINGS.general.contactAddress,
          200
        );
        return rawAddr === LEGACY_DEFAULT_ADDRESS
          ? DEFAULT_SETTINGS.general.contactAddress
          : rawAddr;
      })(),
      aboutText: (() => {
        const rawAbout = sanitizeText(
          partial.general?.aboutText,
          DEFAULT_SETTINGS.general.aboutText,
          600
        );
        return rawAbout === LEGACY_DEFAULT_ABOUT_TEXT
          ? DEFAULT_SETTINGS.general.aboutText
          : rawAbout;
      })(),
      appreciationText:
        partial.general?.appreciationText === undefined
          ? DEFAULT_SETTINGS.general.appreciationText
          : sanitizeText(partial.general.appreciationText, '', 300),
    },
    categories: {
      hiddenCategoryIds,
      categoryOrder: mergedOrder,
      specialtyDisplayMode,
      includeNotesInSearch:
        typeof partial.categories?.includeNotesInSearch === 'boolean'
          ? partial.categories.includeNotesInSearch
          : DEFAULT_SETTINGS.categories.includeNotesInSearch,
      includeOriginalSpecialtyInSearch:
        typeof partial.categories?.includeOriginalSpecialtyInSearch === 'boolean'
          ? partial.categories.includeOriginalSpecialtyInSearch
          : DEFAULT_SETTINGS.categories.includeOriginalSpecialtyInSearch,
    },
    map: {
      enabled:
        typeof partial.map?.enabled === 'boolean'
          ? partial.map.enabled
          : DEFAULT_SETTINGS.map.enabled,
      defaultCenterKey:
        typeof partial.map?.defaultCenterKey === 'string' && partial.map.defaultCenterKey.trim()
          ? partial.map.defaultCenterKey.trim()
          : DEFAULT_SETTINGS.map.defaultCenterKey,
      defaultZoom,
      defaultCategories,
      showExactMarkers:
        typeof partial.map?.showExactMarkers === 'boolean'
          ? partial.map.showExactMarkers
          : DEFAULT_SETTINGS.map.showExactMarkers,
      showApproximateMarkers:
        typeof partial.map?.showApproximateMarkers === 'boolean'
          ? partial.map.showApproximateMarkers
          : DEFAULT_SETTINGS.map.showApproximateMarkers,
      showAreaLabels:
        typeof partial.map?.showAreaLabels === 'boolean'
          ? partial.map.showAreaLabels
          : DEFAULT_SETTINGS.map.showAreaLabels,
    },
    appearance: {
      theme,
      colorPreset,
      fontScale,
      density,
      cardLayout,
      showNavCounts:
        typeof partial.appearance?.showNavCounts === 'boolean'
          ? partial.appearance.showNavCounts
          : DEFAULT_SETTINGS.appearance.showNavCounts,
      showQuickStatsOnHome:
        typeof partial.appearance?.showQuickStatsOnHome === 'boolean'
          ? partial.appearance.showQuickStatsOnHome
          : DEFAULT_SETTINGS.appearance.showQuickStatsOnHome,
    },
    security: {
      sessionTimeoutMinutes,
    },
  };
}
