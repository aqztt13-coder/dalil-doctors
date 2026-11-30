#!/usr/bin/env node
/**
 * Trusted server-side CLI tool to explicitly authorize or reset an administrator account.
 * Never exposed to the browser or public web routes.
 *
 * Usage:
 *   ADMIN_EMAIL="owner@example.com" ADMIN_PASSWORD="StrongPassword123" npm run admin:setup
 * or:
 *   npm run admin:setup -- --email owner@example.com --password StrongPassword123 --name "مدير الدليل"
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--email' && argv[i + 1]) args.email = argv[++i];
    else if (token === '--password' && argv[i + 1]) args.password = argv[++i];
    else if (token === '--name' && argv[i + 1]) args.name = argv[++i];
    else if (token === '--db' && argv[i + 1]) args.db = argv[++i];
  }
  return args;
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  const email = (cli.email || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = (cli.password || process.env.ADMIN_PASSWORD || '').trim();
  const name = (cli.name || process.env.ADMIN_NAME || 'مدير الدليل').trim().slice(0, 80);
  const dbPath = path.resolve(process.cwd(), cli.db || '.data/directory-server-db.json');

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Error: Provide a valid email via --email or ADMIN_EMAIL.');
    process.exit(1);
  }
  if (!password || password.length < 8) {
    console.error('Error: Provide a password of at least 8 characters via --password or ADMIN_PASSWORD.');
    process.exit(1);
  }

  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(password, salt, 64);
  const passwordHash = `scrypt:${salt.toString('hex')}:${derived.toString('hex')}`;

  const bundledPath = path.resolve(process.cwd(), 'src/data/bundledDataset.json');
  const bundled = JSON.parse(fs.readFileSync(bundledPath, 'utf8'));

  let db;
  if (fs.existsSync(dbPath)) {
    db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  } else {
    db = {
      schemaVersion: 1,
      users: [],
      meta: {
        key: 'active',
        version: bundled.version,
        checksum: bundled.checksum,
        importedAt: bundled.generatedAt,
        sourceFileName: bundled.sourceFileName,
        headers: bundled.headers,
        totalRecords: bundled.records.length,
        isCustomImport: false,
      },
      rawRecords: bundled.records,
      recordOverrides: {},
      editHistory: [],
      settings: null,
      backups: [],
      importHistory: [],
      adminActivity: [],
    };
  }

  db.users = Array.isArray(db.users) ? db.users : [];
  const now = new Date().toISOString();
  const existing = db.users.find((u) => u.email === email);
  if (existing) {
    existing.name = name;
    existing.role = 'admin';
    existing.passwordHash = passwordHash;
    existing.updatedAt = now;
  } else {
    db.users.push({
      id: `adm_${crypto.randomBytes(8).toString('hex')}`,
      email,
      name,
      role: 'admin',
      passwordHash,
      createdAt: now,
      updatedAt: now,
    });
  }

  fs.mkdirSync(path.dirname(dbPath), { recursive: true, mode: 0o700 });
  const tmpPath = `${dbPath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(db), { mode: 0o600, encoding: 'utf8' });
  fs.renameSync(tmpPath, dbPath);

  console.log(`Authorized administrator account configured for: ${email}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
