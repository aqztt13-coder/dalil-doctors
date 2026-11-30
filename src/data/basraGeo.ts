import { normalizeArabic } from '../utils/arabic';
import type { CustomCoordinateOverride, LocationQuality } from '../types/directory';

export interface BasraArea {
  id: string;
  nameAr: string;
  districtAr: string;
  /** Verified representative geographic center [lat, lng] in Basra Governorate */
  center: [number, number];
  aliases: string[];
}

export interface BasraLandmark {
  id: string;
  nameAr: string;
  areaId: string;
  /** Verified geographic latitude */
  lat: number;
  /** Verified geographic longitude */
  lng: number;
  aliases: string[];
}

/**
 * Local Basra Governorate & Basra City neighborhood/district gazetteer.
 * Used strictly for address-to-neighborhood matching and verified representative centers.
 * Contains NO artificial polygons, NO simulated roads, and NO fabricated coordinate offsets.
 */
export const BASRA_AREAS: BasraArea[] = [
  {
    id: 'breiha',
    nameAr: 'بريهة',
    districtAr: 'مركز البصرة',
    center: [30.5065, 47.8268],
    aliases: [
      'بريهة',
      'بريهه',
      'بيهة',
      'بيهه',
      'يري هة',
      'جسر المحاكم',
      'شارع السعدي',
      'شلرع السعدي',
      'مستشفى السعدي',
      'در بريهة',
      'مجمع السعدي',
      'حسينية اولاد عامر',
      'الحسينية العامرية',
      'بري قرب جسر',
    ],
  },
  {
    id: 'ashar',
    nameAr: 'العشار',
    districtAr: 'مركز البصرة',
    center: [30.5142, 47.8392],
    aliases: [
      'العشار',
      'عشار',
      'شارع عبدالله بن علي',
      'شارع عبد الله بن علي',
      'شارع الكويت',
      'شارع الوطن',
      'سوق حنا الشيخ',
      'عمارة النقيب',
      'عمارة الفيحاء',
      'كنيسة العذراء',
      'شرطة العزيزية',
      'الاعدادية المركزية',
      'سوق الذهب',
    ],
  },
  {
    id: 'abbasiya',
    nameAr: 'العباسية',
    districtAr: 'مركز البصرة',
    center: [30.5022, 47.8182],
    aliases: [
      'العباسية',
      'العباسيه',
      'العباسبة',
      'جامع سيد حامد',
      'شارع سيد حامد',
      'شقق الضاحية',
      'نادي الاطباء',
      'جامع الكويتي',
      'جامع الكويبي',
    ],
  },
  {
    id: 'jazair',
    nameAr: 'الجزائر',
    districtAr: 'مركز البصرة',
    center: [30.5092, 47.8124],
    aliases: [
      'الجزائر',
      'شارع الجزائر',
      'تقاطع الجزائر',
      'تثاطع الجزائر',
      'مستشفى الموسوي',
      'ابن غزوان',
      'حي عمان',
      'شنشل مول',
      'ماكسي مول',
      'الخليلية',
      'شارع الانتصار',
      'شارع الوفود',
      'الساعي',
      'الجسر الاحمر',
    ],
  },
  {
    id: 'tuwaisa',
    nameAr: 'الطويسة',
    districtAr: 'مركز البصرة',
    center: [30.4992, 47.8085],
    aliases: [
      'الطويسة',
      'الطويسه',
      'اللجنة الاولمبية',
      'مركز الرباط',
      'شارع الرباط',
      'طويسة مول',
      'فلكة العروسة',
    ],
  },
  {
    id: 'bradhiya',
    nameAr: 'البراضعية',
    districtAr: 'مركز البصرة',
    center: [30.4925, 47.8398],
    aliases: [
      'البراضعية',
      'براضعية',
      'الي اضعية',
      'الي اضعيه',
      'المركز الاستشاري',
      'مستشفى التعليمي',
      'مستشفى الصدر التعليمي',
      'المستشفى التعليمي',
      'كلية طب الاسنان',
      'القنصلية الروسية',
      'السفارة الروسية',
    ],
  },
  {
    id: 'manawi',
    nameAr: 'مناوي باشا',
    districtAr: 'مركز البصرة',
    center: [30.5008, 47.8482],
    aliases: [
      'مناوي باشا',
      'مناوي مباشا',
      'المناوي',
      'غرفة التجارة',
      'غرفة تجارة البصرة',
      'الجسر الايطالي',
      'شارع الاستقلال',
      'فندق الشيراتون',
      'مستشفى السبطين',
      'كوت الحجاج',
    ],
  },
  {
    id: 'junaina',
    nameAr: 'الجنينة',
    districtAr: 'مركز البصرة',
    center: [30.5315, 47.8195],
    aliases: [
      'الجنينة',
      'الجنينه',
      'شارع البهو',
      'جامع الكرناوي',
      'جامع القرناوي',
      'شارع التجاري',
      'سوق الجنينة',
      'شارع المصلحة',
    ],
  },
  {
    id: 'jubaila',
    nameAr: 'الجبيلة',
    districtAr: 'مركز البصرة',
    center: [30.5418, 47.8065],
    aliases: [
      'الجبيلة',
      'الجبيله',
      'تايم سكوير',
      'تايمز سكوير',
      'شارع السايلو',
      'مستشفى الشفاء',
      'المفتية',
    ],
  },
  {
    id: 'maaqal',
    nameAr: 'المعقل',
    districtAr: 'مركز البصرة',
    center: [30.5565, 47.7895],
    aliases: [
      'المعقل',
      'خمسين حوش',
      'مستشفى الموانئ',
      'مستشفى المواتىئ',
      'جامعة المعقل',
      'محطة القطار',
      'شارع الساعة',
      'الهندية',
    ],
  },
  {
    id: 'jumhuriya',
    nameAr: 'الجمهورية',
    districtAr: 'مركز البصرة',
    center: [30.5205, 47.8015],
    aliases: [
      'الجمهورية',
      'الجمهوريه',
      'شارع المكاتب',
      'شارع الاطفاء',
      'دور الضباط',
      'حي الرافدين',
      'معهد النفط',
    ],
  },
  {
    id: 'mishraq',
    nameAr: 'المشراق الجديد',
    districtAr: 'مركز البصرة',
    center: [30.5255, 47.8322],
    aliases: ['المشراق', 'المسرراق', 'مستشفى المواساة', 'مستشفى الواساة', 'المدائبي'],
  },
  {
    id: 'old-basra',
    nameAr: 'البصرة القديمة',
    districtAr: 'مركز البصرة',
    center: [30.5098, 47.7955],
    aliases: [
      'البصرة القديمة',
      'البصره القديمة',
      'جامع الكواز',
      'جامع كواز',
      'شارع بشار',
      'سوق العقيل',
      'تقاطع بشار',
      'مستشفى الجمهوري',
    ],
  },
  {
    id: 'jamiaat',
    nameAr: 'الجمعيات / حي الخليج',
    districtAr: 'مركز البصرة',
    center: [30.5175, 47.7845],
    aliases: [
      'الجمعيات',
      'حي الخليج',
      'ابن البيطار',
      'شارع التربية',
      'شارع اليبية',
      'ساحة الصلاة',
      'شارع الرعاية',
    ],
  },
  {
    id: 'kafaat',
    nameAr: 'حي الكفاءات / كازينو لبنان',
    districtAr: 'مركز البصرة',
    center: [30.5108, 47.7772],
    aliases: [
      'حي الكفاءات',
      'حي الكفائات',
      'كازينو لبنان',
      'مستشفى المودة',
      'شركة نفط البصرة',
      'صبخة العرب',
      'حي المدراء',
    ],
  },
  {
    id: 'mutaiha',
    nameAr: 'المطيحة',
    districtAr: 'مركز البصرة',
    center: [30.4835, 47.8265],
    aliases: [
      'المطيحة',
      'المطيحه',
      'الفراهيدي',
      'حي الزيتون',
      'الاربع شوارع',
      'الأربع شوارع',
      'الارب ع شوارع',
      'مستشفى الثقلين',
      'حي الاساتذة',
      'حي الأساتذة',
      'دور الصحة',
    ],
  },
  {
    id: 'hakimiya',
    nameAr: 'الحكيمية / التحسينية',
    districtAr: 'مركز البصرة',
    center: [30.4915, 47.8075],
    aliases: [
      'الحكيمية',
      'التحسينية',
      'نظران',
      'التميمية',
      'الاصمعي',
      'الأصمعي',
      'محطة دينار',
      'قاعة بابل',
    ],
  },
  {
    id: 'hayaniya',
    nameAr: 'الحيانية / حي الحسين',
    districtAr: 'مركز البصرة',
    center: [30.5172, 47.7632],
    aliases: [
      'الحيانية',
      'الحيانيه',
      'حي الحسين',
      'شارع القسم',
      'شارع السيد',
      'تقاطع التاميم',
      'شارع التاميم',
      'الطاك',
      'موسى الكاظم',
      'موس الكاظم',
      'حي الاصدقاء',
      'حي الأصدقاء',
      'حي الاصرقاء',
    ],
  },
  {
    id: 'qibla',
    nameAr: 'القبلة',
    districtAr: 'مركز البصرة',
    center: [30.4895, 47.7812],
    aliases: [
      'القبلة',
      'القبله',
      'شارع المعارض',
      'سوق المسطر',
      'حي المهندسين',
      'حي الجامعة',
      'مستشفى الطفل',
      'مدارس ايشق',
      'حي القائم',
      'حي بغداد',
      'فلكة القبلة',
      'الامن الداخلي',
      'دور الشرطة',
      'دور السررطة',
    ],
  },
  {
    id: 'khamsa-meel',
    nameAr: 'خمسة ميل / الأبلة',
    districtAr: 'مركز البصرة',
    center: [30.5435, 47.7665],
    aliases: [
      'خمسة ميل',
      'خمية ميل',
      'الابلة',
      'الابله',
      'كراج العشار',
      'حسينية المياح',
      'شارع الامام علي',
      'دور النفط',
      'الاندلس',
      'الكندي',
    ],
  },
  {
    id: 'khadraa',
    nameAr: 'حي الخضراء / حي الزهراء',
    districtAr: 'مركز البصرة',
    center: [30.5055, 47.7665],
    aliases: [
      'حي الخضراء',
      'حي الخصرىاء',
      'مستشفى النفط',
      'حي الزهراء',
      'السوق الاصفر',
      'الموفقية',
    ],
  },
  {
    id: 'qudah-sport',
    nameAr: 'حي القضاة / المدينة الرياضية',
    districtAr: 'مركز البصرة',
    center: [30.4535, 47.7785],
    aliases: [
      'حي القضاة',
      'المدينة الرياضية',
      'النبأ العظيم',
      'النبا العظيم',
      'مدينة الامل',
      'مجمع الامل',
      'حي الياسمين',
    ],
  },
  {
    id: 'yasin-khuraibt',
    nameAr: 'ياسين خريبط',
    districtAr: 'مركز البصرة',
    center: [30.5315, 47.7525],
    aliases: ['ياسين خريبط', 'شارع السناتر', 'جسر العسكري', 'شارع العسكري'],
  },
  {
    id: 'tanuma',
    nameAr: 'التنومة (شط العرب)',
    districtAr: 'قضاء شط العرب',
    center: [30.5198, 47.8685],
    aliases: [
      'التنومة',
      'تنومة',
      'التومة',
      'شط العرب',
      'الصالحية',
      'الاكوات',
      'الكباسي',
      'الفيحاء',
      'الجزيرة',
      'جسر خالد',
      'الفيروزية',
      'العتبة',
      'نهر حسن',
      'النشوة',
      'اليوبة',
    ],
  },
  {
    id: 'abu-alkhasib',
    nameAr: 'أبو الخصيب',
    districtAr: 'قضاء أبو الخصيب',
    center: [30.4435, 47.9685],
    aliases: [
      'ابو الخصيب',
      'أبو الخصيب',
      'اتي الخصيب',
      'حمدان',
      'يوسفان',
      'العميرية',
      'جيكور',
      'السبيليات',
      'العوجة',
      'مهيجران',
      'عويسيان',
      'جلاب',
      'السراجي',
      'السراح ي',
      'الرومية',
      'اللباني',
      'اللباتي',
    ],
  },
  {
    id: 'zubair',
    nameAr: 'الزبير',
    districtAr: 'قضاء الزبير',
    center: [30.3915, 47.7025],
    aliases: [
      'الزبير',
      'الرشيدية',
      'ديم خزام',
      'حي المعلمين',
      'محلة الشمال',
      'حي الخطوة',
      'الجاهزة',
      'سوق سوادي',
      'حي الصحفيين',
      'دار الشفاء',
      'نيسان 9',
      'حي السجاد',
      'الباطن',
    ],
  },
  {
    id: 'karmat-ali',
    nameAr: 'كرمة علي',
    districtAr: 'قضاء الهارثة / كرمة علي',
    center: [30.5965, 47.7425],
    aliases: [
      'كرمة علي',
      'الكرمة',
      'النجيبية',
      'ابو صخير',
      'أبو صخير',
      'العالية',
      'البهادرية',
      'العسافية',
      'الحلاف',
      'الفنجانية',
    ],
  },
  {
    id: 'hartha',
    nameAr: 'الهارثة',
    districtAr: 'قضاء الهارثة',
    center: [30.6785, 47.7445],
    aliases: ['الهارثة', 'الهارثه', 'الطاقة'],
  },
  {
    id: 'dair',
    nameAr: 'الدير',
    districtAr: 'ناحية الدير',
    center: [30.8085, 47.5715],
    aliases: ['الدير', 'مركز الدير', 'سما الدير', 'شمس الدير'],
  },
  {
    id: 'qurna',
    nameAr: 'القرنة',
    districtAr: 'قضاء القرنة',
    center: [31.0155, 47.4335],
    aliases: ['القرنة', 'القرنه', 'شارع الفردوس', 'فلكة الدلة', 'السررش', 'الصادق'],
  },
  {
    id: 'mdaina',
    nameAr: 'قضاء المدينة',
    districtAr: 'قضاء المدينة',
    center: [30.9585, 47.2745],
    aliases: ['قضاء المدينة', 'المدينة -', '-المدينة', 'المدينة', 'مستشفى المدينة'],
  },
  {
    id: 'khor-alzubair',
    nameAr: 'خور الزبير',
    districtAr: 'قضاء الزبير',
    center: [30.1945, 47.8825],
    aliases: ['خورالزبير', 'خور الزبير'],
  },
  {
    id: 'safwan',
    nameAr: 'سفوان',
    districtAr: 'قضاء الزبير / سفوان',
    center: [30.1115, 47.7165],
    aliases: ['سفوان'],
  },
  {
    id: 'umm-qasr',
    nameAr: 'أم قصر',
    districtAr: 'قضاء الزبير / أم قصر',
    center: [30.0365, 47.9255],
    aliases: ['ام قصر', 'أم قصر'],
  },
  {
    id: 'faw',
    nameAr: 'الفاو',
    districtAr: 'قضاء الفاو',
    center: [29.9745, 48.4735],
    aliases: ['الفاو', 'سوق الفاو'],
  },
];

/**
 * Verified major medical hospital/landmark coordinates in Basra Governorate.
 * Only used as `exact` when a record's primary facility or address is specifically located inside that hospital.
 */
export const BASRA_LANDMARKS: BasraLandmark[] = [
  {
    id: 'lm_musawi',
    nameAr: 'مستشفى الموسوي الأهلي',
    areaId: 'jazair',
    lat: 30.5082,
    lng: 47.8148,
    aliases: ['مستشفى الموسوي', 'استشارية الموسوي'],
  },
  {
    id: 'lm_mowasat',
    nameAr: 'مستشفى المواساة الأهلي',
    areaId: 'mishraq',
    lat: 30.5248,
    lng: 47.8312,
    aliases: ['مستشفى المواساة', 'مستشفى الواساة', 'م المواساة'],
  },
  {
    id: 'lm_saadi',
    nameAr: 'مستشفى السعدي الأهلي',
    areaId: 'breiha',
    lat: 30.5048,
    lng: 47.8286,
    aliases: ['مستشفى السعدي', 'عيادات السعدي'],
  },
  {
    id: 'lm_noor',
    nameAr: 'مستشفى النور الأهلي',
    areaId: 'breiha',
    lat: 30.5036,
    lng: 47.8321,
    aliases: ['مستشفى النور الاهلي', 'م النور الاهلي'],
  },
  {
    id: 'lm_mawadda',
    nameAr: 'مستشفى المودة الجراحي',
    areaId: 'kafaat',
    lat: 30.5112,
    lng: 47.7788,
    aliases: ['مستشفى المودة'],
  },
  {
    id: 'lm_kawthar',
    nameAr: 'مستشفى الكوثر التعليمي',
    areaId: 'jazair',
    lat: 30.5096,
    lng: 47.8104,
    aliases: ['مستشفى الكوثر'],
  },
  {
    id: 'lm_hayat',
    nameAr: 'مستشفى الحياة الأهلي',
    areaId: 'jazair',
    lat: 30.5116,
    lng: 47.8086,
    aliases: ['مستشفى الحياة الاهلي'],
  },
  {
    id: 'lm_farahidi',
    nameAr: 'مستشفى الفراهيدي الاستثماري',
    areaId: 'mutaiha',
    lat: 30.4818,
    lng: 47.8256,
    aliases: ['مستشفى الفراهيدي', 'عيادات الفراهيدي'],
  },
  {
    id: 'lm_thaqalayn',
    nameAr: 'مستشفى الثقلين التخصصي للأورام',
    areaId: 'mutaiha',
    lat: 30.4862,
    lng: 47.8214,
    aliases: ['مستشفى الثقلين'],
  },
  {
    id: 'lm_sibtayn',
    nameAr: 'مستشفى السبطين التخصصي',
    areaId: 'manawi',
    lat: 30.5021,
    lng: 47.8495,
    aliases: ['مستشفى السبطين'],
  },
  {
    id: 'lm_ibn_albitar',
    nameAr: 'مستشفى ابن البيطار الأهلي',
    areaId: 'jamiaat',
    lat: 30.5168,
    lng: 47.7832,
    aliases: ['مستشفى ابن البيطار', 'م ابن البيطار'],
  },
  {
    id: 'lm_dar_alshifa',
    nameAr: 'مستشفى دار الشفاء الاستثماري',
    areaId: 'zubair',
    lat: 30.3992,
    lng: 47.7042,
    aliases: ['مستشفى دار الشفاء', 'مجمع دار الشفاء'],
  },
  {
    id: 'lm_naba_azim',
    nameAr: 'مستشفى النبأ العظيم التخصصي',
    areaId: 'qudah-sport',
    lat: 30.4556,
    lng: 47.7798,
    aliases: ['مستشفى النبا العظيم', 'مستشفى النبأ العظيم'],
  },
  {
    id: 'lm_amirat',
    nameAr: 'مستشفى الأميرات التخصصي',
    areaId: 'manawi',
    lat: 30.5046,
    lng: 47.8458,
    aliases: ['مستشفى الاميرات', 'مركز الاميرات'],
  },
  {
    id: 'lm_sadr_teaching',
    nameAr: 'المركز الاستشاري / مستشفى الصدر التعليمي',
    areaId: 'bradhiya',
    lat: 30.4918,
    lng: 47.8422,
    aliases: ['المركز الاستشاري الطبي', 'مستشفى الصدر التعليمي'],
  },
];

// Pre-normalized aliases for fast matching
const PREPARED_LANDMARKS = BASRA_LANDMARKS.map((lm) => ({
  lm,
  normAliases: lm.aliases.map((a) => normalizeArabic(a)),
}));

const PREPARED_AREAS = BASRA_AREAS.map((area) => ({
  area,
  // Sort longest aliases first to avoid false short-token collisions
  normAliases: area.aliases
    .map((a) => normalizeArabic(a))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length),
}));

const AREA_BY_ID = new Map(BASRA_AREAS.map((a) => [a.id, a]));

const NON_LOCATION_PHRASES = [
  'لاتوجد عياده',
  'لا توجد عياده',
  'عياده متنقله',
  'زيارات منزليه',
  'توفير الخدمات الطبيه داخل المنزل',
  'تقديم خدمات طبيه في المنزل',
];

export interface LocalGeoMatch {
  areaId: string | null;
  areaNameAr: string | null;
  lat: number | null;
  lng: number | null;
  locationQuality: LocationQuality;
  locationNoteAr: string;
  landmarkName?: string;
}

/**
 * Resolves a record's geographic position strictly offline with ZERO fabricated offsets:
 * 1. Verified custom coordinate override (from local Settings) -> `exact`
 * 2. Verified Basra hospital/medical landmark matching -> exact landmark coordinates (`exact`)
 * 3. Reliable Basra neighborhood matching from CSV address text -> exact neighborhood representative center (`approximate`)
 * 4. Honest `unavailable` fallback when address is missing, generic ("البصرة" alone), or mobile-only.
 */
export function resolveBasraLocation(
  _recordId: string,
  name: string,
  address: string,
  override?: CustomCoordinateOverride
): LocalGeoMatch {
  if (override && Number.isFinite(override.lat) && Number.isFinite(override.lng)) {
    return {
      areaId: null,
      areaNameAr: override.areaNameAr || 'موقع موثّق محلياً',
      lat: override.lat,
      lng: override.lng,
      locationQuality: 'exact',
      locationNoteAr: override.verifiedLabel || 'إحداثيات موثّقة محلياً',
    };
  }

  const normAddr = normalizeArabic(address);
  const normName = normalizeArabic(name);

  if (!normAddr || normAddr.length < 3) {
    return {
      areaId: null,
      areaNameAr: null,
      lat: null,
      lng: null,
      locationQuality: 'unavailable',
      locationNoteAr: 'العنوان غير متوفر في السجل لتحديد الموقع على الخريطة',
    };
  }

  if (NON_LOCATION_PHRASES.some((phrase) => normAddr.includes(phrase))) {
    return {
      areaId: null,
      areaNameAr: null,
      lat: null,
      lng: null,
      locationQuality: 'unavailable',
      locationNoteAr: 'لا توجد عيادة ثابتة أو الخدمة متنقلة وفق السجل الأصلي',
    };
  }

  if (normAddr === 'البصره' || normAddr === 'بصره' || normAddr === 'بر') {
    return {
      areaId: null,
      areaNameAr: null,
      lat: null,
      lng: null,
      locationQuality: 'unavailable',
      locationNoteAr: 'السجل يذكر البصرة فقط دون تحديد منطقة أو حي محدد',
    };
  }

  // 1. Check verified Basra major hospital landmarks when the record is directly AT/IN that hospital
  const combinedForLandmark = `${normName} ${normAddr}`;
  for (const { lm, normAliases } of PREPARED_LANDMARKS) {
    const matchedAlias = normAliases.find((al) => normAddr.includes(al) || normName.includes(al));
    if (matchedAlias) {
      const idx = normAddr.indexOf(matchedAlias);
      const prefix = idx > 0 ? normAddr.slice(Math.max(0, idx - 12), idx) : '';
      const isNearbyOnly = /(قرب|خلف|مقابل|مجاور|امام|بعد|قبل)\s*$/.test(prefix);
      const area = AREA_BY_ID.get(lm.areaId);
      if (!isNearbyOnly && combinedForLandmark.includes(matchedAlias)) {
        return {
          areaId: lm.areaId,
          areaNameAr: area?.nameAr ?? null,
          lat: lm.lat,
          lng: lm.lng,
          locationQuality: 'exact',
          locationNoteAr: `موقع معلم طبي معروف (${lm.nameAr})`,
          landmarkName: lm.nameAr,
        };
      }
    }
  }

  // 2. Match reliable Basra neighborhood/district from address text (verified representative center, no random offset)
  for (const { area, normAliases } of PREPARED_AREAS) {
    if (area.id === 'mdaina' && normAddr.includes('المدينه الرياضيه')) continue;
    if (area.id === 'mdaina' && normAddr.includes('مدينه الامل')) continue;
    if (area.id === 'mdaina' && normAddr.includes('مدينه الطب')) continue;

    if (normAliases.some((al) => normAddr.includes(al))) {
      return {
        areaId: area.id,
        areaNameAr: area.nameAr,
        lat: area.center[0],
        lng: area.center[1],
        locationQuality: 'approximate',
        locationNoteAr: `موقع تقريبي على مستوى منطقة ${area.nameAr} (${area.districtAr})`,
      };
    }
  }

  return {
    areaId: null,
    areaNameAr: null,
    lat: null,
    lng: null,
    locationQuality: 'unavailable',
    locationNoteAr: 'لم يتم التعرف على منطقة محددة بدقة كافية من نص العنوان',
  };
}
