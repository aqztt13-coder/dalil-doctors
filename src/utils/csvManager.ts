import Papa from 'papaparse';
import type {
  ConflictResolutionChoice,
  CsvOverrideConflict,
  DatasetBundle,
  DatasetDiffSummary,
  DirectoryBackupPayload,
  DuplicateCsvGroup,
  EmptyFieldStat,
  InvalidCsvRow,
  RawDirectoryRecord,
  RecordEditHistoryEntry,
  RecordOverride,
} from '../types/directory';
import { normalizeArabic, readRawFields, resolveColumnKeys } from './arabic';
import { mergeWithDefaultSettings } from './settingsDefaults';

function quickChecksum(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 16);
}

/**
 * Parses and validates an incoming local CSV file without mutating headers, column order,
 * original Arabic UTF-8 strings, original phone formatting, or empty fields.
 * Computes:
 * - Invalid row diagnostics
 * - Duplicate record groups (reported transparently without auto-deleting rows)
 * - Per-column empty field stats
 * - Explicit diff (added / modified / removed / unchanged)
 * - Field-level conflicts with local manager overrides
 */
export function parseAndValidateCsvUpdate(
  csvTextRaw: string,
  fileName: string,
  existingRecords: RawDirectoryRecord[],
  existingHeaders: string[],
  existingOverrides: Record<string, RecordOverride> = {}
): DatasetDiffSummary {
  const errors: string[] = [];
  const warnings: string[] = [];

  const emptySummary = (
    errs: string[],
    warns: string[],
    headers: string[] = []
  ): DatasetDiffSummary => ({
    valid: false,
    errors: errs,
    warnings: warns,
    headers,
    headersMatchExact: false,
    totalIncoming: 0,
    added: [],
    modified: [],
    removed: [],
    unchangedCount: 0,
    conflicts: [],
    preservedOverrideRecordIds: [],
    invalidRows: [],
    duplicateGroups: [],
    emptyFieldStats: [],
    previewRows: [],
    incomingBundle: null,
  });

  if (!csvTextRaw || !csvTextRaw.trim()) {
    return emptySummary(['ملف CSV فارغ ولا يحتوي على أي بيانات.'], warnings);
  }

  let csvText = csvTextRaw;
  if (csvText.charCodeAt(0) === 0xfeff) {
    csvText = csvText.slice(1);
  }

  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
    dynamicTyping: false,
  });

  const headers = parsed.meta.fields ?? [];
  if (headers.length < 2) {
    errors.push('تعذر قراءة أعمدة ملف CSV بشكل صحيح. تأكد من أن الملف بترميز UTF-8 وبصيغة CSV قياسية.');
  }

  if (parsed.data.length === 0) {
    errors.push('لم يتم العثور على أي سجلات صالحة داخل ملف CSV.');
  }

  const headersMatchExact =
    headers.length === existingHeaders.length &&
    headers.every((h, idx) => h === existingHeaders[idx]);

  if (existingHeaders.length > 0 && headers.length >= 2 && !headersMatchExact) {
    warnings.push(
      'تنبيه: تختلف أسماء الأعمدة أو ترتيبها في الملف المرفوع عن القاعدة الحالية. سيحتفظ التطبيق بأسماء الأعمدة الأصلية للملف المرفوع دون إعادة تسميتها.'
    );
  }

  const invalidRows: InvalidCsvRow[] = [];
  const parseErrorRowNumbers = new Set<number>();

  for (const pErr of parsed.errors) {
    const rowNum = typeof pErr.row === 'number' ? pErr.row + 1 : 0;
    if (rowNum > 0) parseErrorRowNumbers.add(rowNum);
    invalidRows.push({
      rowNumber: rowNum,
      reasonAr:
        pErr.code === 'TooManyFields'
          ? 'عدد الحقول في هذا الصف أكبر من عدد الأعمدة في الترويسة'
          : pErr.code === 'TooFewFields'
            ? 'عدد الحقول في هذا الصف أقل من عدد الأعمدة في الترويسة'
            : `خطأ تنسيق CSV: ${pErr.message}`,
      rawPreview: rowNum > 0 && parsed.data[rowNum - 1]
        ? Object.values(parsed.data[rowNum - 1]).filter(Boolean).slice(0, 3).join(' · ')
        : '',
    });
  }

  if (errors.length > 0) {
    return emptySummary(errors, warnings, headers);
  }

  const checksum = quickChecksum(csvText);
  const incomingKeys = resolveColumnKeys(headers);

  const emptyCountByHeader = new Map<string, number>();
  for (const h of headers) emptyCountByHeader.set(h, 0);

  const incomingRecords: RawDirectoryRecord[] = parsed.data.map((row, idx) => {
    const raw: Record<string, string> = {};
    for (const h of headers) {
      const v = row[h];
      const strVal = typeof v === 'string' ? v : v == null ? '' : String(v);
      raw[h] = strVal;
      if (!strVal.trim()) {
        emptyCountByHeader.set(h, (emptyCountByHeader.get(h) ?? 0) + 1);
      }
    }
    const sig = `${idx}|${headers.map((h) => raw[h]).join('|')}`;
    const shortHash = quickChecksum(sig).slice(0, 8);
    const rec: RawDirectoryRecord = {
      id: `rec_${String(idx + 1).padStart(4, '0')}_${shortHash}`,
      rowIndex: idx + 1,
      raw,
    };

    const fields = readRawFields(rec, incomingKeys);
    if (!fields.name.trim() && !parseErrorRowNumbers.has(idx + 1)) {
      invalidRows.push({
        rowNumber: idx + 1,
        reasonAr: fields.specialty.trim()
          ? 'الصف لا يحتوي على اسم طبيب أو مؤسسة في العمود الأول'
          : 'صف شبه فارغ لا يحتوي على اسم أو اختصاص',
        rawPreview: [fields.name, fields.specialty, fields.phoneRaw, fields.address]
          .filter(Boolean)
          .slice(0, 2)
          .join(' · '),
      });
    }

    return rec;
  });

  // Detect duplicate records transparently (without removing or merging any rows)
  const dupBuckets = new Map<string, { name: string; specialty: string; rowNumbers: number[] }>();
  for (const rec of incomingRecords) {
    const f = readRawFields(rec, incomingKeys);
    const normName = normalizeArabic(f.name);
    const normSpec = normalizeArabic(f.specialty);
    if (!normName) continue;
    const dupKey = `${normName}||${normSpec}`;
    const bucket = dupBuckets.get(dupKey);
    if (bucket) {
      bucket.rowNumbers.push(rec.rowIndex);
    } else {
      dupBuckets.set(dupKey, {
        name: f.name,
        specialty: f.specialty,
        rowNumbers: [rec.rowIndex],
      });
    }
  }

  const duplicateGroups: DuplicateCsvGroup[] = [];
  for (const [key, b] of dupBuckets.entries()) {
    if (b.rowNumbers.length > 1) {
      duplicateGroups.push({
        key,
        name: b.name,
        specialty: b.specialty,
        count: b.rowNumbers.length,
        rowNumbers: b.rowNumbers,
      });
    }
  }
  duplicateGroups.sort((a, b) => b.count - a.count);

  if (invalidRows.length > 0) {
    warnings.push(
      `تم رصد ${invalidRows.length} صفاً بملاحظات تنسيق أو اسم فارغ (موضحة في تقرير الفحص أدناه).`
    );
  }

  if (duplicateGroups.length > 0) {
    warnings.push(
      `تم رصد ${duplicateGroups.length} مجموعة سجلات مكررة بنفس الاسم والاختصاص — سيحتفظ التطبيق بجميع الصفوف كما وردت في CSV دون دمجها تلقائياً.`
    );
  }

  const emptyFieldStats: EmptyFieldStat[] = headers.map((header) => {
    const emptyCount = emptyCountByHeader.get(header) ?? 0;
    return {
      header,
      emptyCount,
      filledCount: incomingRecords.length - emptyCount,
    };
  });

  // Compute diff using original (name + specialty + occurrence index) so duplicates are never silently merged
  const existingKeys = resolveColumnKeys(existingHeaders);

  const makeKeyedList = (recs: RawDirectoryRecord[], keys: ReturnType<typeof resolveColumnKeys>) => {
    const occ = new Map<string, number>();
    const map = new Map<string, { rec: RawDirectoryRecord; fingerprint: string; name: string }>();
    for (const r of recs) {
      const f = readRawFields(r, keys);
      const base = `${f.name}||${f.specialty}`;
      const n = (occ.get(base) ?? 0) + 1;
      occ.set(base, n);
      const key = `${base}#${n}`;
      const fingerprint = `${f.name}|${f.specialty}|${f.phoneRaw}|${f.address}|${f.notes}`;
      map.set(key, { rec: r, fingerprint, name: f.name });
    }
    return map;
  };

  const prevMap = makeKeyedList(existingRecords, existingKeys);
  const nextMap = makeKeyedList(incomingRecords, incomingKeys);

  const added: RawDirectoryRecord[] = [];
  const modified: { previous: RawDirectoryRecord; incoming: RawDirectoryRecord }[] = [];
  const removed: RawDirectoryRecord[] = [];
  const conflicts: CsvOverrideConflict[] = [];
  const preservedOverrideRecordIds: string[] = [];
  let unchangedCount = 0;

  for (const [k, nextItem] of nextMap.entries()) {
    const prevItem = prevMap.get(k);
    if (!prevItem) {
      added.push(nextItem.rec);
    } else {
      // Preserve previous stable record ID so user favorites and manager overrides remain linked
      nextItem.rec.id = prevItem.rec.id;

      if (prevItem.fingerprint !== nextItem.fingerprint) {
        modified.push({ previous: prevItem.rec, incoming: nextItem.rec });
      } else {
        unchangedCount++;
      }

      // Check for active local manager overrides on this record
      const localOverride = existingOverrides[prevItem.rec.id];
      if (localOverride && Object.keys(localOverride.fields).length > 0) {
        preservedOverrideRecordIds.push(prevItem.rec.id);

        for (const [header, localVal] of Object.entries(localOverride.fields)) {
          const prevOrigVal = prevItem.rec.raw[header] ?? '';
          const incomingVal = nextItem.rec.raw[header] ?? '';

          // Conflict occurs when incoming CSV also changed this field to a value different from both
          // the previous CSV value and the manager's local edit
          if (incomingVal !== prevOrigVal && incomingVal !== localVal) {
            conflicts.push({
              id: `${prevItem.rec.id}::${header}`,
              recordId: prevItem.rec.id,
              recordName: localOverride.fields[existingKeys.nameKey] || prevItem.name || prevItem.rec.id,
              header,
              originalValue: prevOrigVal,
              localOverrideValue: localVal,
              incomingCsvValue: incomingVal,
            });
          }
        }
      }
    }
  }

  for (const [k, prevItem] of prevMap.entries()) {
    if (!nextMap.has(k)) {
      removed.push(prevItem.rec);
      if (existingOverrides[prevItem.rec.id]) {
        warnings.push(
          `السجل «${prevItem.name}» عليه تعديلات إدارية محلية ولكنه غير موجود في ملف CSV الجديد.`
        );
      }
    }
  }

  if (removed.length > 0) {
    warnings.push(
      `الملف الجديد لا يحتوي على ${removed.length} سجل موجود حالياً. لن يتم استبدال القاعدة إلا بعد تأكيدك الصريح، مع حفظ نسخة احتياطية تلقائية قبل التطبيق.`
    );
  }

  if (conflicts.length > 0) {
    warnings.push(
      `تم رصد ${conflicts.length} تعارض بين تعديلات الإدارة المحلية وقيم ملف CSV الجديد. اختر لكل تعارض الاحتفاظ بالتعديل المحلي أو اعتماد قيمة الملف الجديد.`
    );
  }

  const incomingBundle: DatasetBundle = {
    version: `custom-${checksum}`,
    checksum,
    generatedAt: new Date().toISOString(),
    sourceFileName: fileName,
    headers,
    totalRecords: incomingRecords.length,
    records: incomingRecords,
  };

  return {
    valid: true,
    errors,
    warnings,
    headers,
    headersMatchExact,
    totalIncoming: incomingRecords.length,
    added,
    modified,
    removed,
    unchangedCount,
    conflicts,
    preservedOverrideRecordIds,
    invalidRows,
    duplicateGroups,
    emptyFieldStats,
    previewRows: incomingRecords.slice(0, 15),
    incomingBundle,
  };
}

/**
 * Computes the updated RecordOverride map & audit entries when confirming a CSV update
 * with explicit manager conflict choices (defaulting safely to `'keep-local'`).
 */
export function resolveCsvUpdateOverrides(
  incomingBundle: DatasetBundle,
  existingOverrides: Record<string, RecordOverride>,
  conflicts: CsvOverrideConflict[],
  choices: Record<string, ConflictResolutionChoice>,
  managerId: string,
  managerName: string
): {
  nextOverrides: Record<string, RecordOverride>;
  resolutionHistory: RecordEditHistoryEntry[];
} {
  const incomingById = new Map(incomingBundle.records.map((r) => [r.id, r]));
  const nextOverrides: Record<string, RecordOverride> = {};
  const resolutionHistory: RecordEditHistoryEntry[] = [];
  const nowIso = new Date().toISOString();

  // First carry forward all existing manager overrides whose records still exist in the incoming CSV
  for (const [recId, override] of Object.entries(existingOverrides)) {
    const incomingRec = incomingById.get(recId);
    if (!incomingRec) continue;

    const keptFields: Record<string, string> = {};
    for (const [header, val] of Object.entries(override.fields)) {
      if (Object.prototype.hasOwnProperty.call(incomingRec.raw, header) && incomingRec.raw[header] !== val) {
        keptFields[header] = val;
      }
    }

    if (Object.keys(keptFields).length > 0) {
      nextOverrides[recId] = {
        ...override,
        fields: keptFields,
      };
    }
  }

  // Apply explicit conflict resolutions
  for (const conflict of conflicts) {
    const choice: ConflictResolutionChoice = choices[conflict.id] ?? 'keep-local';
    if (choice === 'accept-csv') {
      const existing = nextOverrides[conflict.recordId];
      if (existing && Object.prototype.hasOwnProperty.call(existing.fields, conflict.header)) {
        const updatedFields = { ...existing.fields };
        delete updatedFields[conflict.header];
        if (Object.keys(updatedFields).length === 0) {
          delete nextOverrides[conflict.recordId];
        } else {
          nextOverrides[conflict.recordId] = {
            ...existing,
            fields: updatedFields,
            updatedAt: nowIso,
            managerId,
            managerName,
          };
        }

        resolutionHistory.push({
          id: `hist_csv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          recordId: conflict.recordId,
          recordNameSnapshot: conflict.recordName,
          previousValues: { [conflict.header]: conflict.localOverrideValue },
          newValues: { [conflict.header]: conflict.incomingCsvValue },
          editedAt: nowIso,
          managerId,
          managerName,
          actionType: 'csv-resolution',
        });
      }
    }
  }

  return { nextOverrides, resolutionHistory };
}

/**
 * Validates an uploaded JSON backup payload before restoring to IndexedDB.
 * Explicitly excludes any authentication secrets/passwords from restored payloads
 * and merges legacy settings safely with defaults.
 */
export function validateBackupPayload(rawJson: string): {
  valid: boolean;
  error?: string;
  payload?: DirectoryBackupPayload;
} {
  try {
    const parsed = JSON.parse(rawJson) as Partial<DirectoryBackupPayload> & Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, error: 'صيغة ملف النسخة الاحتياطية غير صالحة.' };
    }
    if (typeof parsed.schemaVersion !== 'number' || !parsed.datasetMeta || !Array.isArray(parsed.rawRecords)) {
      return { valid: false, error: 'ملف النسخة الاحتياطية ناقص أو لا يعود لتطبيق دليل عيادات البصرة.' };
    }
    if (parsed.rawRecords.length === 0 || !Array.isArray(parsed.datasetMeta.headers)) {
      return { valid: false, error: 'لا توجد سجلات صالحة للاستعادة في هذا الملف.' };
    }

    const sanitizedOverrides: RecordOverride[] = Array.isArray(parsed.recordOverrides)
      ? parsed.recordOverrides.filter(
          (ov): ov is RecordOverride =>
            Boolean(ov) &&
            typeof ov.recordId === 'string' &&
            Boolean(ov.fields) &&
            typeof ov.fields === 'object'
        )
      : [];

    const sanitizedHistory: RecordEditHistoryEntry[] = Array.isArray(parsed.editHistory)
      ? parsed.editHistory.filter(
          (h): h is RecordEditHistoryEntry =>
            Boolean(h) &&
            typeof h.id === 'string' &&
            typeof h.recordId === 'string' &&
            Boolean(h.previousValues) &&
            Boolean(h.newValues)
        )
      : [];

    return {
      valid: true,
      payload: {
        schemaVersion: parsed.schemaVersion,
        exportedAt: parsed.exportedAt ?? new Date().toISOString(),
        appName: parsed.appName ?? 'دليل عيادات البصرة',
        datasetMeta: parsed.datasetMeta,
        rawRecords: parsed.rawRecords,
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
        recentlyViewed: Array.isArray(parsed.recentlyViewed) ? parsed.recentlyViewed : [],
        recentSearches: Array.isArray(parsed.recentSearches) ? parsed.recentSearches : [],
        settings: mergeWithDefaultSettings(parsed.settings),
        recordOverrides: sanitizedOverrides,
        editHistory: sanitizedHistory,
      },
    };
  } catch {
    return { valid: false, error: 'تعذر قراءة ملف JSON. تأكد من أن الملف غير تالف.' };
  }
}

/**
 * Computes a deterministic oldId -> newId map when upgrading the bundled dataset
 * (e.g., spelling corrections in Arabic names/addresses) so existing user favorites,
 * recently viewed items, manager overrides, and custom map pins stay linked to their records.
 */
export function buildIdRemapForBundledUpgrade(
  previousRecords: RawDirectoryRecord[],
  previousHeaders: string[],
  nextRecords: RawDirectoryRecord[],
  nextHeaders: string[]
): Map<string, string> {
  const remap = new Map<string, string>();
  if (previousRecords.length === 0 || nextRecords.length === 0) return remap;

  const prevKeys = resolveColumnKeys(previousHeaders);
  const nextKeys = resolveColumnKeys(nextHeaders);
  const nextById = new Set(nextRecords.map((r) => r.id));
  const nextByRow = new Map<number, RawDirectoryRecord>(nextRecords.map((r) => [r.rowIndex, r]));

  for (const prev of previousRecords) {
    if (nextById.has(prev.id)) continue;
    const candidate = nextByRow.get(prev.rowIndex);
    if (!candidate) continue;

    const pf = readRawFields(prev, prevKeys);
    const nf = readRawFields(candidate, nextKeys);

    // Match when row index aligns and core invariant fields (specialty & phone) match
    if (pf.specialty === nf.specialty && pf.phoneRaw === nf.phoneRaw) {
      remap.set(prev.id, candidate.id);
    }
  }

  return remap;
}
