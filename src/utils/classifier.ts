import type {
  CategoryDefinition,
  CustomCoordinateOverride,
  DirectoryStats,
  EnrichedRecord,
  EntityType,
  MainCategoryId,
  RawDirectoryRecord,
  RecordMetadata,
  RecordOverride,
} from '../types/directory';
import {
  extractPhoneNumbers,
  normalizeArabic,
  readRawFields,
  resolveColumnKeys,
  type ResolvedColumnKeys,
} from './arabic';
import { resolveBasraLocation } from '../data/basraGeo';

export const CATEGORY_DEFINITIONS: CategoryDefinition[] = [
  {
    id: 'doctors',
    labelAr: 'الأطباء',
    shortLabelAr: 'الأطباء',
    descriptionAr: 'أطباء الاختصاص والاستشاريون والممارسون في كافة الفروع الطبية',
    color: '#102A43',
    markerColor: '#102A43',
  },
  {
    id: 'dental',
    labelAr: 'عيادات الأسنان',
    shortLabelAr: 'الأسنان',
    descriptionAr: 'أطباء وعيادات ومراكز طب وتجميل وزراعة وتقويم الأسنان',
    color: '#0D9488',
    markerColor: '#0D9488',
  },
  {
    id: 'pharmacies',
    labelAr: 'الصيدليات',
    shortLabelAr: 'الصيدليات',
    descriptionAr: 'الصيدليات الأهلية والنموذجية وصيدليات المجمعات في البصرة',
    color: '#15803D',
    markerColor: '#15803D',
  },
  {
    id: 'labs',
    labelAr: 'المختبرات',
    shortLabelAr: 'المختبرات',
    descriptionAr: 'مختبرات التحليلات المرضية والنسيجية ومختبرات الأسنان',
    color: '#7C3AED',
    markerColor: '#7C3AED',
  },
  {
    id: 'hospitals',
    labelAr: 'المستشفيات',
    shortLabelAr: 'المستشفيات',
    descriptionAr: 'المستشفيات الأهلية والاستثمارية والتخصصية في البصرة',
    color: '#B91C1C',
    markerColor: '#DC2626',
  },
  {
    id: 'radiology',
    labelAr: 'الأشعة والسونار',
    shortLabelAr: 'الأشعة',
    descriptionAr: 'أطباء ومراكز السونار والأشعة والمفراس والرنين والطب النووي',
    color: '#0369A1',
    markerColor: '#0284C7',
  },
  {
    id: 'centers',
    labelAr: 'المراكز الطبية',
    shortLabelAr: 'المراكز',
    descriptionAr: 'المجمعات والمراكز الطبية الخيرية والتخصصية ومراكز العقم والتوحد',
    color: '#B45309',
    markerColor: '#C5A46D',
  },
  {
    id: 'physiotherapy',
    labelAr: 'العلاج الطبيعي',
    shortLabelAr: 'علاج طبيعي',
    descriptionAr: 'عيادات ومراكز العلاج الطبيعي والتأهيل الطبي والطب الرياضي',
    color: '#0F766E',
    markerColor: '#14B8A6',
  },
  {
    id: 'clinics',
    labelAr: 'العيادات التخصصية',
    shortLabelAr: 'العيادات',
    descriptionAr: 'العيادات التخصصية والتجميلية والليزر وفحص هشاشة العظام',
    color: '#4338CA',
    markerColor: '#4F46E5',
  },
  {
    id: 'equipment',
    labelAr: 'التجهيزات الطبية',
    shortLabelAr: 'التجهيزات',
    descriptionAr: 'مكاتب التجهيزات الطبية والمختبرية وعوينات البصر والأطراف الصناعية',
    color: '#475569',
    markerColor: '#64748B',
  },
  {
    id: 'other',
    labelAr: 'خدمات صحية أخرى',
    shortLabelAr: 'خدمات أخرى',
    descriptionAr: 'التمريض المنزلي والمضمدون والخدمات الصحية المساندة',
    color: '#6D28D9',
    markerColor: '#8B5CF6',
  },
  {
    id: 'unclassified',
    labelAr: 'غير مصنف',
    shortLabelAr: 'غير مصنف',
    descriptionAr: 'سجلات لم تتوفر بيانات كافية لتصنيفها تلقائياً',
    color: '#64748B',
    markerColor: '#94A3B8',
  },
];

export const CATEGORY_MAP = new Map<MainCategoryId, CategoryDefinition>(
  CATEGORY_DEFINITIONS.map((c) => [c.id, c])
);

/**
 * Local deterministic specialty normalization rules.
 * Always preserves originalSpecialty separately; groups spelling/gender variants cleanly.
 */
interface SpecialtyRule {
  label: string;
  patterns: string[];
}

const SPECIALTY_RULES: SpecialtyRule[] = [
  { label: 'طب وتجميل الأسنان', patterns: ['طب وتجميل الاسنان', 'اسنان الاطفال', 'زراعه الاسنان', 'تقويم الاسنان', 'الوجه والفكين'] },
  { label: 'النسائية والتوليد والعقم', patterns: ['النسائيه والتوليد', 'العقم واطفال الانابيب'] },
  { label: 'الباطنية والصدرية والقلبية', patterns: ['الباطنيه والصدريه والقلبيه'] },
  { label: 'القلبية وجراحة القلب والأوعية', patterns: ['القلبيه', 'تشوهات القلب', 'ايكو القلب', 'جراحه القلب', 'قسطره الشرايين'] },
  { label: 'الباطنية — السكري والغدد الصماء', patterns: ['السكري والغدد الصماء'] },
  { label: 'الباطنية — الأورام والغدد والدم', patterns: ['الاورام والغدد', 'امراض الدم', 'الطب النووي'] },
  { label: 'الباطنية — الجهاز الهضمي', patterns: ['الجهاز الهضمي'] },
  { label: 'الباطنية — الجهاز التنفسي والصدرية', patterns: ['الجهاز التنفسي والصدريه'] },
  { label: 'الباطنية — أمراض الكلى', patterns: ['امراض الكلي'] },
  { label: 'الجراحة العامة', patterns: ['الجراحه العامه', 'جراحه عامه'] },
  { label: 'طب الأطفال وحديثي الولادة', patterns: ['طب الاطفال وحديثي الولاده'] },
  { label: 'جراحة الأطفال وحديثي الولادة', patterns: ['جراحه الاطفال'] },
  { label: 'جراحة الكسور والمفاصل', patterns: ['جراحه الكسور والمفاصل'] },
  { label: 'المفاصل والروماتيزم', patterns: ['المفاصل', 'هشاشه العظام'] },
  { label: 'الجلدية والتناسلية', patterns: ['الجلديه والتناسليه'] },
  { label: 'الأنف والأذن والحنجرة', patterns: ['الانف والاذن والحنجره', 'السمع والنطق والتوازن'] },
  { label: 'طب وجراحة العيون', patterns: ['طب وجراحه العيون'] },
  { label: 'جراحة المجاري البولية والكلى', patterns: ['جراحه المجاري البوليه'] },
  { label: 'جراحة وطب الجملة العصبية', patterns: ['جراحه الجمله العصبيه', 'طب الجمله العصبيه', 'الفسلجه العصبيه'] },
  { label: 'الطب النفسي', patterns: ['النفسيه'] },
  { label: 'الجراحة التجميلية والتقويمية', patterns: ['الجراحه التجميليه'] },
  { label: 'طب الألم والتخدير والعناية المركزة', patterns: ['طب الالم والتخدير'] },
  { label: 'طب الأسرة وطب المجتمع', patterns: ['طب الاسره', 'طب المجتمع وطب عام'] },
  { label: 'التغذية العلاجية', patterns: ['التغذيه'] },
  { label: 'الأشعة والسونار والمفراس والرنين', patterns: ['السونار والاشعه', 'الاشعه والسونار', 'الرنين فقط', 'الاشعه الخاصه بالاسنان'] },
  { label: 'الصيدليات', patterns: ['الصيدليات'] },
  { label: 'المختبرات الطبية', patterns: ['المختبرات', 'مختبرات الاسنان'] },
  { label: 'المستشفيات الأهلية والتخصصية', patterns: ['المستشفيات الاهليه', 'مستشفى الثقلين', 'مستشفي الثقلين'] },
  { label: 'العلاج الطبيعي والتأهيل والطب الرياضي', patterns: ['العلاج الطبيعي', 'الطب الرياضي والعلاج التكميلي'] },
  { label: 'المجمعات والمراكز الطبية الخيرية', patterns: ['المجمعات الطبيه الخيريه', 'سبع سنابل'] },
  { label: 'مراكز التوحد والنطق وتنمية القدرات', patterns: ['التوحد والنطق'] },
  { label: 'عيادات التجميل والليزر وزراعة الشعر', patterns: ['التجميل واللينر', 'زراعه الشعر', 'الرشاقه والتجميل'] },
  { label: 'البصريات وفحص البصر', patterns: ['عوينات فحص البصر'] },
  { label: 'التجهيزات والمستلزمات الطبية والأطراف', patterns: ['التجهيزات الطبيه', 'تجهيزات مستلزمات', 'مستلزمات الكسور', 'الاطراف والمساند'] },
  { label: 'التمريض والمضمدون والرعاية المنزلية', patterns: ['المضمدين والممرضين'] },
];

function isDoctorName(normName: string): boolean {
  return (
    normName.startsWith('دكتور ') ||
    normName.startsWith('دكتوره ') ||
    normName.startsWith('د ') ||
    normName.startsWith('المختصه ') ||
    normName.startsWith('المعالج ')
  );
}

function isHospitalName(normName: string): boolean {
  return normName.startsWith('مستشفي ') || normName.startsWith('مستشفيات ');
}

/**
 * Classifies a single record locally using Arabic rule-based analysis of
 * record name, original specialty, and notes without mutating raw data.
 */
export function classifyRecord(
  name: string,
  originalSpecialty: string,
  notes: string
): {
  mainCategory: MainCategoryId;
  normalizedSpecialty: string;
  entityType: EntityType;
} {
  const normName = normalizeArabic(name);
  const normSpec = normalizeArabic(originalSpecialty);
  const normNotes = normalizeArabic(notes);

  if (!normName && !normSpec) {
    return {
      mainCategory: 'unclassified',
      normalizedSpecialty: 'غير مصنف',
      entityType: 'facility',
    };
  }

  // Determine normalized Level-2 specialty
  let normalizedSpecialty = originalSpecialty.trim() || 'غير مصنف';
  let matchedRule = false;
  for (const rule of SPECIALTY_RULES) {
    if (rule.patterns.some((p) => normSpec.includes(p))) {
      normalizedSpecialty = rule.label;
      matchedRule = true;
      break;
    }
  }

  // Determine entity type (doctor vs medical facility)
  const facilityPrefixes = [
    'مستشفي',
    'مركز',
    'مجمع',
    'عياده',
    'عيادات',
    'مختبر',
    'مختبرات',
    'صيدليه',
    'تجهيزات',
    'مكتب',
    'عوينات',
    'ورشه',
    'اكاديميه',
    'معهد',
    'فرع ',
    'شركه ',
    'مجموعه ',
    'قسم ',
    'المركز ',
    'العياده ',
  ];
  const startsAsFacility = facilityPrefixes.some((pf) => normName.startsWith(pf));
  const doctorByName = isDoctorName(normName);

  // Determine Level-1 Main Category
  let mainCategory: MainCategoryId = 'unclassified';
  let entityType: EntityType = doctorByName ? 'doctor' : 'facility';

  // 1. Pharmacies
  if (normSpec.includes('الصيدليات') || normName.startsWith('صيدليه ')) {
    mainCategory = 'pharmacies';
    entityType = 'facility';
  }
  // 2. Hospitals
  else if (
    normSpec.includes('المستشفيات') ||
    normSpec.includes('مستشفي الثقلين') ||
    isHospitalName(normName)
  ) {
    mainCategory = 'hospitals';
    entityType = 'facility';
  }
  // 3. Medical Laboratories
  else if (
    normSpec === 'المختبرات' ||
    normSpec.includes('مختبرات الاسنان') ||
    normName.startsWith('مختبر ') ||
    normName.startsWith('مختبرات ')
  ) {
    mainCategory = 'labs';
    entityType = 'facility';
  }
  // 4. Radiology, Ultrasound, MRI, CT, Nuclear Medicine
  else if (
    normSpec.includes('السونار') ||
    normSpec.includes('الاشعه') ||
    normSpec.includes('الرنين') ||
    normSpec.includes('المفراس') ||
    normSpec.includes('الطب النووي') ||
    normSpec.includes('البوزيتروني')
  ) {
    mainCategory = 'radiology';
    entityType = doctorByName ? 'doctor' : 'facility';
  }
  // 5. Physiotherapy & Rehabilitation
  else if (
    normSpec.includes('العلاج الطبيعي') ||
    normSpec.includes('الطب الرياضي') ||
    normSpec.includes('التاهيل الطبي')
  ) {
    mainCategory = 'physiotherapy';
    entityType = normName.startsWith('المعالج ') || doctorByName ? 'doctor' : 'facility';
  }
  // 6. Dental Services (both dentists & dental clinics/centers)
  else if (
    normSpec.includes('الاسنان') ||
    normSpec.includes('الوجه والفكين')
  ) {
    if (normSpec.includes('تجهيزات مستلزمات')) {
      mainCategory = 'equipment';
      entityType = 'facility';
    } else {
      mainCategory = 'dental';
      entityType = doctorByName ? 'doctor' : 'facility';
    }
  }
  // 7. Medical Equipment, Optical Shops, Prosthetics
  else if (
    normSpec.includes('التجهيزات الطبيه') ||
    normSpec.includes('تجهيزات مستلزمات') ||
    normSpec.includes('مستلزمات الكسور') ||
    normSpec.includes('الاطراف والمساند') ||
    normSpec.includes('عوينات فحص البصر')
  ) {
    mainCategory = 'equipment';
    entityType = 'facility';
  }
  // 8. Medical Centers & Charitable Complexes & Autism/Fertility Centers
  else if (
    normSpec.includes('المجمعات الطبيه') ||
    normSpec.includes('سبع سنابل') ||
    normSpec.includes('مراكز العقم') ||
    normSpec.includes('التوحد والنطق') ||
    (startsAsFacility && (normName.startsWith('مركز ') || normName.startsWith('مجمع ') || normName.startsWith('المركز ')))
  ) {
    mainCategory = 'centers';
    entityType = 'facility';
  }
  // 9. Specialized / Cosmetic / Laser / Bone Density Clinics
  else if (
    normSpec.includes('التجميل واللينر') ||
    normSpec.includes('زراعه الشعر') ||
    normSpec.includes('الرشاقه والتجميل') ||
    normSpec.includes('هشاشه العظام') ||
    (startsAsFacility && (normName.startsWith('عياده ') || normName.startsWith('عيادات ')))
  ) {
    mainCategory = 'clinics';
    entityType = 'facility';
  }
  // 10. Nursing & Home Healthcare
  else if (normSpec.includes('المضمدين والممرضين')) {
    mainCategory = 'other';
    entityType = 'facility';
  }
  // 11. Doctors (all clinical & surgical physician specialties)
  else if (doctorByName || matchedRule) {
    mainCategory = 'doctors';
    entityType = startsAsFacility ? 'facility' : 'doctor';
  }
  // 12. Secondary hints from notes without forcing uncertain medical specialties
  else if (normNotes.includes('مستشفي') || normNotes.includes('مركز طبي')) {
    mainCategory = 'centers';
    entityType = 'facility';
  } else {
    mainCategory = 'unclassified';
    normalizedSpecialty = originalSpecialty.trim() || 'غير مصنف';
    entityType = 'facility';
  }

  return {
    mainCategory,
    normalizedSpecialty,
    entityType,
  };
}

export function combineRawWithOverride(
  originalRaw: Record<string, string>,
  override?: RecordOverride
): { effectiveRaw: Record<string, string>; hasManagerOverride: boolean } {
  if (!override || !override.fields || Object.keys(override.fields).length === 0) {
    return { effectiveRaw: originalRaw, hasManagerOverride: false };
  }
  const effectiveRaw: Record<string, string> = { ...originalRaw };
  let changed = false;
  for (const [header, val] of Object.entries(override.fields)) {
    if (Object.prototype.hasOwnProperty.call(originalRaw, header)) {
      if (effectiveRaw[header] !== val) {
        effectiveRaw[header] = val;
        changed = true;
      }
    }
  }
  return { effectiveRaw, hasManagerOverride: changed };
}

export function buildEnrichedRecords(
  rawRecords: RawDirectoryRecord[],
  headers: string[],
  customGeoOverrides: Record<string, CustomCoordinateOverride> = {},
  recordOverrides: Record<string, RecordOverride> = {},
  searchOptions?: {
    includeNotesInSearch?: boolean;
    includeOriginalSpecialtyInSearch?: boolean;
  }
): {
  records: EnrichedRecord[];
  metadataList: RecordMetadata[];
  columnKeys: ResolvedColumnKeys;
} {
  const columnKeys = resolveColumnKeys(headers);
  const includeNotes = searchOptions?.includeNotesInSearch ?? true;
  const includeOriginalSpec = searchOptions?.includeOriginalSpecialtyInSearch ?? true;
  const records: EnrichedRecord[] = [];
  const metadataList: RecordMetadata[] = [];

  for (const rawRec of rawRecords) {
    const override = recordOverrides[rawRec.id];
    const { effectiveRaw, hasManagerOverride } = combineRawWithOverride(rawRec.raw, override);
    const effectiveRecord: RawDirectoryRecord = hasManagerOverride
      ? { id: rawRec.id, rowIndex: rawRec.rowIndex, raw: effectiveRaw }
      : rawRec;

    const fields = readRawFields(effectiveRecord, columnKeys);
    const extractedPhones = extractPhoneNumbers(fields.phoneRaw);
    const classification = classifyRecord(fields.name, fields.specialty, fields.notes);
    const geo = resolveBasraLocation(
      rawRec.id,
      fields.name,
      fields.address,
      customGeoOverrides[rawRec.id]
    );

    const metadata: RecordMetadata = {
      id: rawRec.id,
      mainCategory: classification.mainCategory,
      normalizedSpecialty: classification.normalizedSpecialty,
      originalSpecialty: fields.specialty,
      entityType: classification.entityType,
      extractedPhones,
      hasValidPhone: extractedPhones.length > 0,
      areaId: geo.areaId,
      areaNameAr: geo.areaNameAr,
      lat: geo.lat,
      lng: geo.lng,
      locationQuality: geo.locationQuality,
      locationNoteAr: geo.locationNoteAr,
      landmarkName: geo.landmarkName,
    };

    const catLabel = CATEGORY_MAP.get(metadata.mainCategory)?.labelAr ?? '';
    const normalizedName = normalizeArabic(fields.name);
    const searchBlob = normalizeArabic(
      [
        fields.name,
        includeOriginalSpec ? fields.specialty : '',
        metadata.normalizedSpecialty,
        catLabel,
        fields.address,
        metadata.areaNameAr ?? '',
        includeNotes ? fields.notes : '',
        fields.phoneRaw,
      ].join(' ')
    );

    const phoneDigitsBlob = extractedPhones.join(' ') + ' ' + fields.phoneRaw.replace(/[^\d]/g, '');

    metadataList.push(metadata);
    records.push({
      id: rawRec.id,
      rowIndex: rawRec.rowIndex,
      raw: effectiveRaw,
      originalRaw: rawRec.raw,
      hasManagerOverride,
      overrideUpdatedAt: hasManagerOverride ? override?.updatedAt : undefined,
      ...fields,
      metadata,
      searchBlob,
      normalizedName,
      phoneDigitsBlob,
    });
  }

  return { records, metadataList, columnKeys };
}

export function getOrderedVisibleCategories(
  stats: DirectoryStats,
  categoryOrder?: MainCategoryId[],
  hiddenCategoryIds?: MainCategoryId[]
): CategoryDefinition[] {
  const hiddenSet = new Set(hiddenCategoryIds ?? []);
  const order =
    categoryOrder && categoryOrder.length > 0
      ? categoryOrder
      : CATEGORY_DEFINITIONS.map((c) => c.id);

  const seen = new Set<MainCategoryId>();
  const ordered: CategoryDefinition[] = [];
  for (const id of order) {
    if (seen.has(id) || hiddenSet.has(id)) continue;
    seen.add(id);
    const def = CATEGORY_MAP.get(id);
    if (def && stats.categoryCounts[def.id] > 0) {
      ordered.push(def);
    }
  }
  for (const def of CATEGORY_DEFINITIONS) {
    if (!seen.has(def.id) && !hiddenSet.has(def.id) && stats.categoryCounts[def.id] > 0) {
      ordered.push(def);
    }
  }
  return ordered;
}

export function computeDirectoryStats(records: EnrichedRecord[]): DirectoryStats {
  const categoryCounts: Record<MainCategoryId, number> = {
    doctors: 0,
    dental: 0,
    pharmacies: 0,
    labs: 0,
    hospitals: 0,
    clinics: 0,
    centers: 0,
    radiology: 0,
    physiotherapy: 0,
    equipment: 0,
    other: 0,
    unclassified: 0,
  };

  let doctorsCount = 0;
  let facilitiesCount = 0;
  let recordsWithPhoneCount = 0;
  let totalPhoneNumbersCount = 0;
  let exactLocationsCount = 0;
  let approximateLocationsCount = 0;
  let unavailableLocationsCount = 0;
  const specialtySet = new Set<string>();

  for (const r of records) {
    categoryCounts[r.metadata.mainCategory]++;
    if (r.metadata.entityType === 'doctor') doctorsCount++;
    else facilitiesCount++;

    if (r.specialty) specialtySet.add(r.specialty);
    if (r.metadata.hasValidPhone) {
      recordsWithPhoneCount++;
      totalPhoneNumbersCount += r.metadata.extractedPhones.length;
    }

    if (r.metadata.locationQuality === 'exact') exactLocationsCount++;
    else if (r.metadata.locationQuality === 'approximate') approximateLocationsCount++;
    else unavailableLocationsCount++;
  }

  return {
    totalRecords: records.length,
    doctorsCount,
    facilitiesCount,
    specialtiesCount: specialtySet.size,
    recordsWithPhoneCount,
    totalPhoneNumbersCount,
    mappedRecordsCount: exactLocationsCount + approximateLocationsCount,
    exactLocationsCount,
    approximateLocationsCount,
    unavailableLocationsCount,
    categoryCounts,
  };
}
