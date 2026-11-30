import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { ServerDirectoryStore } from './adminStore.ts';
import { createApiApp } from './app.ts';
import { hashPasswordScrypt, SESSION_COOKIE_NAME, type ServerSessionManager } from './auth.ts';

interface StartedServer {
  baseUrl: string;
  close: () => Promise<void>;
  store: ServerDirectoryStore;
  sessions: ServerSessionManager;
}

async function startTestServer(
  dbFilePath: string,
  env: NodeJS.ProcessEnv = {}
): Promise<StartedServer> {
  const store = new ServerDirectoryStore(dbFilePath);
  const { app, sessions } = createApiApp({
    store,
    env,
    sessionSecret: 'test-session-secret-only-for-unit-tests-123456',
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    store,
    sessions,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') || '';
  const match = setCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=[^;]+`));
  return match ? match[0] : '';
}

test('Owner-Only Security: Public registration & bootstrap are disabled, /api/auth/me leaks zero setup metadata, and non-admin users are blocked everywhere', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'basra-owner-sec-1-'));
  const dbPath = path.join(tmpDir, 'db.json');

  let srv = await startTestServer(dbPath, {});
  try {
    // 1. Public bootstrap never exposes user accounts, password hashes, backups, or admin logs
    const bootstrapRes = await fetch(`${srv.baseUrl}/api/directory/bootstrap`);
    assert.equal(bootstrapRes.status, 200);
    const bootstrapJson = (await bootstrapRes.json()) as Record<string, unknown>;
    assert.equal(typeof bootstrapJson.meta, 'object');
    assert.ok(Array.isArray(bootstrapJson.rawRecords) && bootstrapJson.rawRecords.length > 0);
    assert.equal('users' in bootstrapJson, false);
    assert.equal('backups' in bootstrapJson, false);
    assert.equal('adminActivity' in bootstrapJson, false);

    // 2. GET /api/auth/me returns ONLY authenticated/user/session — ZERO setup or config disclosure
    const meRes = await fetch(`${srv.baseUrl}/api/auth/me`);
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as Record<string, unknown>;
    assert.equal(meJson.authenticated, false);
    assert.equal(meJson.user, null);
    assert.equal(meJson.session, null);
    assert.equal('adminConfigured' in meJson, false);
    assert.equal('bootstrapEnabled' in meJson, false);

    // 3. Public registration endpoint is permanently disabled (403) even with tampered admin payload
    const registerRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        name: 'Unauthorized Visitor',
        email: 'visitor@example.com',
        password: 'VisitorPassword123!',
        role: 'admin',
        isAdmin: true,
        permissions: ['*'],
      }),
    });
    assert.equal(registerRes.status, 403);
    assert.equal(srv.store.findUserByEmail('visitor@example.com'), null);

    // 4. Web admin-bootstrap endpoint is completely removed (404)
    const bootstrapAttempt = await fetch(`${srv.baseUrl}/api/auth/admin-bootstrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        setupToken: 'anything',
        email: 'hacker@example.com',
        password: 'HackerPassword123!',
      }),
    });
    assert.equal(bootstrapAttempt.status, 404);

    // 5. Unauthenticated access to /api/admin/* MUST return 401
    const unauthState = await fetch(`${srv.baseUrl}/api/admin/state`);
    assert.equal(unauthState.status, 401);

    const unauthSettings = await fetch(`${srv.baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ settings: {} }),
    });
    assert.equal(unauthSettings.status, 401);

    // 6. Defense-in-depth: even if a regular `user` record exists in DB, login is rejected (401)
    //    AND even a direct non-admin session is rejected by EVERY /api/admin/* route (403)
    const regPassHash = await hashPasswordScrypt('RegularUserPass#2026');
    const regUser = srv.store.createRegularUser({
      id: 'usr_existing_regular',
      email: 'regular@example.com',
      name: 'Regular User',
      passwordHash: regPassHash,
    });
    assert.equal(regUser.role, 'user');

    const regLoginRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        email: 'regular@example.com',
        password: 'RegularUserPass#2026',
      }),
    });
    assert.equal(regLoginRes.status, 401);

    // Simulate a non-admin session directly and verify requireAdmin + /api/auth/me block it
    const { token: nonAdminToken } = srv.sessions.create(regUser, false);
    const nonAdminMe = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${nonAdminToken}` },
    });
    assert.equal(nonAdminMe.status, 200);
    const nonAdminMeJson = (await nonAdminMe.json()) as { authenticated: boolean; user: unknown };
    assert.equal(nonAdminMeJson.authenticated, false);
    assert.equal(nonAdminMeJson.user, null);

    const firstRecordId = (bootstrapJson.rawRecords as Array<{ id: string }>)[0].id;
    const nonAdminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${nonAdminToken}`,
      'X-Requested-With': 'XMLHttpRequest',
    };

    assert.equal(
      (await fetch(`${srv.baseUrl}/api/admin/state`, { headers: nonAdminHeaders })).status,
      403
    );
    assert.equal(
      (
        await fetch(
          `${srv.baseUrl}/api/admin/records/${encodeURIComponent(firstRecordId)}/override`,
          {
            method: 'PUT',
            headers: nonAdminHeaders,
            body: JSON.stringify({ proposedValues: { الاسم: 'مرفوض' }, actionType: 'edit' }),
          }
        )
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/settings`, {
          method: 'PUT',
          headers: nonAdminHeaders,
          body: JSON.stringify({ settings: bootstrapJson.settings }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/backups`, {
          method: 'POST',
          headers: nonAdminHeaders,
          body: JSON.stringify({ label: 'blocked' }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/auth/profile`, {
          method: 'PUT',
          headers: nonAdminHeaders,
          body: JSON.stringify({ role: 'admin', isAdmin: true }),
        })
      ).status,
      403
    );

    // 7. Persistence across restart: regular user still cannot log in after restart
    await srv.close();
    srv = await startTestServer(dbPath, {});
    const postRestartRegLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        email: 'regular@example.com',
        password: 'RegularUserPass#2026',
      }),
    });
    assert.equal(postRestartRegLogin.status, 401);
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Owner-Only Security: Website owner configured on server can sign in, manage records/settings/CSV/backups, rotate password, and persist across restart', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'basra-owner-sec-2-'));
  const dbPath = path.join(tmpDir, 'db.json');

  const ownerEmail = 'owner@basra-health.local';
  const initialOwnerPassword = 'OwnerInitialPassword#2026';
  const rotatedOwnerPassword = 'OwnerRotatedPassword#2026';

  const envConfig: NodeJS.ProcessEnv = {
    ADMIN_EMAIL: ownerEmail,
    ADMIN_PASSWORD: initialOwnerPassword,
    ADMIN_NAME: 'مالك دليل البصرة',
  };

  let srv = await startTestServer(dbPath, envConfig);
  try {
    // 1. Wrong owner password -> generic 401
    const wrongPass = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email: ownerEmail, password: 'WrongPassword123!' }),
    });
    assert.equal(wrongPass.status, 401);

    // 2. Website owner signs in -> 200 with role=admin + HttpOnly cookie
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email: ownerEmail, password: initialOwnerPassword }),
    });
    assert.equal(loginRes.status, 200);
    const ownerCookie = extractSessionCookie(loginRes);
    assert.ok(ownerCookie.startsWith(`${SESSION_COOKIE_NAME}=`));
    const loginJson = (await loginRes.json()) as {
      authenticated: boolean;
      user: { role: string };
    };
    assert.equal(loginJson.authenticated, true);
    assert.equal(loginJson.user.role, 'admin');

    // 3. CSRF protection blocks cookie-authenticated POST/PUT without Origin or X-Requested-With
    const csrfBlocked = await fetch(`${srv.baseUrl}/api/admin/backups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: ownerCookie,
      },
      body: JSON.stringify({ label: 'csrf-attempt' }),
    });
    assert.equal(csrfBlocked.status, 403);

    const ownerHeaders = {
      'Content-Type': 'application/json',
      Cookie: ownerCookie,
      'X-Requested-With': 'XMLHttpRequest',
    };

    // 4. Owner reads /api/admin/state
    const stateRes = await fetch(`${srv.baseUrl}/api/admin/state`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(stateRes.status, 200);
    const adminState = (await stateRes.json()) as {
      rawRecords: Array<{ id: string; raw: Record<string, string> }>;
      settings: Record<string, unknown>;
    };
    const targetRecord = adminState.rawRecords[0];
    const firstKey = Object.keys(targetRecord.raw)[0];

    // 5. Owner edits a doctor record
    const editedValue = `${targetRecord.raw[firstKey] || 'دكتور'} (تحديث المالك)`;
    const editRes = await fetch(
      `${srv.baseUrl}/api/admin/records/${encodeURIComponent(targetRecord.id)}/override`,
      {
        method: 'PUT',
        headers: ownerHeaders,
        body: JSON.stringify({
          proposedValues: { ...targetRecord.raw, [firstKey]: editedValue },
          actionType: 'edit',
        }),
      }
    );
    assert.equal(editRes.status, 200);
    const editJson = (await editRes.json()) as {
      recordOverrides: Record<string, { fields: Record<string, string> }>;
    };
    assert.equal(editJson.recordOverrides[targetRecord.id].fields[firstKey], editedValue);

    // 6. Owner updates settings
    const nextSettings = {
      ...adminState.settings,
      general: {
        ...(adminState.settings.general as Record<string, unknown>),
        appName: 'دليل عيادات البصرة — المالك',
      },
    };
    const settingsRes = await fetch(`${srv.baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: ownerHeaders,
      body: JSON.stringify({ settings: nextSettings, summaryAr: 'تحديث من المالك' }),
    });
    assert.equal(settingsRes.status, 200);

    // 7. Owner creates & exports backup, imports CSV, and restores backup
    const backupCreateRes = await fetch(`${srv.baseUrl}/api/admin/backups`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ label: 'نسخة المالك' }),
    });
    assert.equal(backupCreateRes.status, 201);
    const backupCreateJson = (await backupCreateRes.json()) as { snapshot: { id: string } };

    const exportRes = await fetch(`${srv.baseUrl}/api/admin/backups/export`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(exportRes.status, 200);

    const importRes = await fetch(`${srv.baseUrl}/api/admin/dataset/import`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        bundle: {
          headers: ['الاسم', 'الاختصاص', 'الهاتف'],
          records: [
            {
              id: 'csv-row-1',
              rowIndex: 1,
              raw: { الاسم: 'د. أحمد البصري', الاختصاص: 'باطنية', الهاتف: '07701234567' },
            },
          ],
          sourceFileName: 'owner-update.csv',
          importedAt: new Date().toISOString(),
          versionHash: 'owner-v1',
        },
        importStats: { added: 1, updated: 0, unchanged: 0, archived: 0, preservedEdits: 0 },
      }),
    });
    assert.equal(importRes.status, 200);

    const restoreRes = await fetch(
      `${srv.baseUrl}/api/admin/backups/${encodeURIComponent(backupCreateJson.snapshot.id)}/restore`,
      {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ isDatasetRollback: true }),
      }
    );
    assert.equal(restoreRes.status, 200);

    // 8. Owner rotates password -> persisted to server store
    const changePwRes = await fetch(`${srv.baseUrl}/api/admin/security/change-password`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        currentPassword: initialOwnerPassword,
        newPassword: rotatedOwnerPassword,
        managerName: 'مالك الموقع',
      }),
    });
    assert.equal(changePwRes.status, 200);

    // 9. Restart server without env password -> persisted owner credentials & edits remain active
    await srv.close();
    srv = await startTestServer(dbPath, {});

    const persistedBootstrap = (await (
      await fetch(`${srv.baseUrl}/api/directory/bootstrap`)
    ).json()) as {
      recordOverrides: Record<string, { fields: Record<string, string> }>;
      settings: { general: { appName: string } };
    };
    assert.equal(persistedBootstrap.recordOverrides[targetRecord.id].fields[firstKey], editedValue);
    assert.equal(persistedBootstrap.settings.general.appName, 'دليل عيادات البصرة — المالك');

    const postRestartLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email: ownerEmail, password: rotatedOwnerPassword }),
    });
    assert.equal(postRestartLogin.status, 200);
    const postRestartJson = (await postRestartLogin.json()) as {
      user: { role: string };
      token: string;
    };
    assert.equal(postRestartJson.user.role, 'admin');

    const postRestartAdminState = await fetch(`${srv.baseUrl}/api/admin/state`, {
      headers: { Authorization: `Bearer ${postRestartJson.token}` },
    });
    assert.equal(postRestartAdminState.status, 200);
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Owner-Only Security: ADMIN_PASSWORD_HASH (scrypt) authorizes owner login without plaintext password', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'basra-owner-sec-3-'));
  const dbPath = path.join(tmpDir, 'db.json');

  const ownerEmail = 'hashed-owner@basra-health.local';
  const secretPass = 'HashedOwnerSecret#2026';
  const hash = await hashPasswordScrypt(secretPass);
  assert.ok(hash.startsWith('scrypt:'));

  const srv = await startTestServer(dbPath, {
    ADMIN_EMAIL: ownerEmail,
    ADMIN_PASSWORD_HASH: hash,
  });
  try {
    const okLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email: ownerEmail, password: secretPass }),
    });
    assert.equal(okLogin.status, 200);
    const body = (await okLogin.json()) as { user: { role: string }; token: string };
    assert.equal(body.user.role, 'admin');
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/admin/state`, {
          headers: { Authorization: `Bearer ${body.token}` },
        })
      ).status,
      200
    );
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
