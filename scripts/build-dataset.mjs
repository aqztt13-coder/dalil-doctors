import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Papa from 'papaparse';

const CSV_PATH = path.resolve('public/assets/aistudio/_________________88d57f29.csv');
const SOURCE_DISPLAY_NAME = 'الدليل_المصحح.csv';
const OUT_PATH = path.resolve('src/data/bundledDataset.json');

if (!fs.existsSync(CSV_PATH)) {
  console.error('Source CSV not found:', CSV_PATH);
  process.exit(1);
}

const rawBuffer = fs.readFileSync(CSV_PATH);
const checksum = crypto.createHash('sha256').update(rawBuffer).digest('hex').slice(0, 16);

let csvText = rawBuffer.toString('utf8');
if (csvText.charCodeAt(0) === 0xFEFF) {
  csvText = csvText.slice(1);
}

const parsed = Papa.parse(csvText, {
  header: true,
  skipEmptyLines: 'greedy',
  dynamicTyping: false,
});

if (parsed.errors.length > 0) {
  console.warn('CSV parse warnings:', parsed.errors.slice(0, 5));
}

const headers = parsed.meta.fields || [];
const records = parsed.data.map((row, idx) => {
  // Preserve exact original column names and exact original string values
  const preservedRaw = {};
  for (const h of headers) {
    const val = row[h];
    preservedRaw[h] = typeof val === 'string' ? val : val == null ? '' : String(val);
  }
  // Stable deterministic ID based on row index + core content hash
  const rowSignature = `${idx}|${headers.map((h) => preservedRaw[h]).join('|')}`;
  const shortHash = crypto.createHash('sha1').update(rowSignature).digest('hex').slice(0, 8);
  return {
    id: `rec_${String(idx + 1).padStart(4, '0')}_${shortHash}`,
    rowIndex: idx + 1,
    raw: preservedRaw,
  };
});

const bundle = {
  version: `2.0.0-${checksum}`,
  checksum,
  generatedAt: new Date().toISOString(),
  sourceFileName: SOURCE_DISPLAY_NAME,
  headers,
  totalRecords: records.length,
  records,
};

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(bundle), 'utf8');
console.log(`Built bundledDataset.json: ${records.length} records, ${headers.length} columns, checksum=${checksum}`);
