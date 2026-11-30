import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  AppSettings,
  DatasetBundle,
  DirectoryBackupPayload,
  RecordEditHistoryEntry,
  RecordOverride,
} from '../src/types/directory.ts';
import {
  constantTimeStringEqual,
  hashPasswordScrypt,
  isEnvAdminConfigured,
  LoginRateLimiter,
  normalizeEmail,
  parseCookieHeader,
  readAdminEnvConfig,
  sanitizeDisplayName,
  ServerSessionManager,
  SESSION_COOKIE_NAME,
  validatePasswordStrength,
  verifyEnvAdminLogin,
  verifyPasswordScrypt,
  type AdminEnvConfig,
  type PublicAuthUser,
  type ServerSessionRecord,
} from './auth.ts';
import { ServerDirectoryStore } from './adminStore.ts';

declare global {
  namespace Express {
    interface Request {
      authSession?: ServerSessionRecord;
      authRawToken?: string;
    }
  }
}

export interface CreateApiRouterOptions {
  store: ServerDirectoryStore;
  env?: NodeJS.ProcessEnv;
  sessionSecret?: string;
  /** Use signed self-contained sessions when the app runs across stateless Worker isolates. */
  statelessSessions?: boolean;
}

function getEnvAdminSessionVersion(cfg: AdminEnvConfig): string {
  return crypto
    .createHash('sha256')
    .update(`${cfg.adminEmail ?? ''}:${cfg.adminPasswordHash ?? cfg.adminPassword ?? ''}`)
    .digest('hex');
}

function isHttpsRequest(req: Request): boolean {
  const forwarded = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || forwarded.includes('https');
}

function setSessionCookie(req: Request, res: Response, token: string, maxAgeMs: number): void {
  const maxAgeSec = Math.max(60, Math.floor(maxAgeMs / 1000));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractRequestToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function toPublicUser(session: ServerSessionRecord): PublicAuthUser {
  return {
    id: session.userId,
    email: session.email,
    name: session.name,
    role: session.role,
  };
}

function toSessionPayload(session: ServerSessionRecord) {
  return {
    authenticated: true,
    managerId: session.userId,
    managerName: session.name,
    email: session.email,
    role: session.role,
    loggedInAt: session.loggedInAt,
    expiresAt: session.expiresAt,
  };
}

/**
 * Verifies CSRF protection for state-changing API requests (POST/PUT/PATCH/DELETE).
 * Requires either matching same-origin Origin header or an explicit X-Requested-With header.
 */
function verifyCsrfProtection(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }

  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();

  if (typeof origin === 'string' && origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        res.status(403).json({ error: 'تم رفض الطلب لأسباب أمنية (عدم تطابق المصدر).' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'مصدر الطلب غير صالح.' });
      return;
    }
  }

  // If authenticated via cookie without Authorization header, require X-Requested-With or same-origin Origin
  const hasBearer =
    typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ');
  const hasXrw = Boolean(req.headers['x-requested-with']);
  if (!hasBearer && !hasXrw && !origin) {
    res.status(403).json({ error: 'يتطلب هذا الإجراء ترويسة حماية الطلب (CSRF).' });
    return;
  }

  next();
}

function isValidDatasetBundle(input: unknown): input is DatasetBundle {
  if (!input || typeof input !== 'object') return false;
  const b = input as Partial<DatasetBundle>;
  if (!Array.isArray(b.headers) || b.headers.length === 0) return false;
  if (!Array.isArray(b.records) || b.records.length === 0) return false;
  if (typeof b.sourceFileName !== 'string' || !b.sourceFileName.trim()) return false;
  return b.records.every(
    (r) =>
      r &&
      typeof r.id === 'string' &&
      typeof r.rowIndex === 'number' &&
      r.raw &&
      typeof r.raw === 'object'
  );
}

function isValidBackupPayload(input: unknown): input is DirectoryBackupPayload {
  if (!input || typeof input !== 'object') return false;
  const p = input as Partial<DirectoryBackupPayload>;
  if (!p.datasetMeta || !Array.isArray(p.datasetMeta.headers) || p.datasetMeta.headers.length === 0) {
    return false;
  }
  if (!Array.isArray(p.rawRecords) || p.rawRecords.length === 0) return false;
  return true;
}

export function createApiApp(options: CreateApiRouterOptions): {
  app: express.Express;
  sessions: ServerSessionManager;
  store: ServerDirectoryStore;
} {
  const { store } = options;
  const envSource = options.env ?? process.env;
  const sessions = new ServerSessionManager(
    options.sessionSecret ?? envSource.SESSION_SECRET,
    options.statelessSessions === true
  );
  sessions.setTimeoutMinutes(store.getSettings().security.sessionTimeoutMinutes);

  const rateLimiter = new LoginRateLimiter(15 * 60 * 1000, 10);

  const getAdminEnv = (): AdminEnvConfig => readAdminEnvConfig(envSource);

  const resolveVerifiedSession = (req: Request): ServerSessionRecord | null => {
    const rawToken = extractRequestToken(req);
    const session = sessions.verify(rawToken);
    if (!session) return null;

    // Authoritatively re-verify the administrator identity and current credential version
    // on every request. This also invalidates signed Worker sessions after password changes.
    if (session.isEnvAdmin) {
      const cfg = getAdminEnv();
      const storedOwner = store.findUserByEmail(session.email);
      if (
        !isEnvAdminConfigured(cfg) ||
        cfg.adminEmail !== session.email ||
        (storedOwner?.role === 'admin') ||
        (session.sessionVersion && session.sessionVersion !== getEnvAdminSessionVersion(cfg))
      ) {
        sessions.revoke(rawToken);
        return null;
      }
      session.role = 'admin';
    } else {
      const storedUser = store.findUserById(session.userId);
      if (
        !storedUser ||
        (session.sessionVersion && session.sessionVersion !== storedUser.passwordHash)
      ) {
        sessions.revoke(rawToken);
        return null;
      }
      session.role = storedUser.role;
      session.name = storedUser.name;
    }

    req.authSession = session;
    req.authRawToken = rawToken ?? undefined;
    return session;
  };

  const requireAuthenticated = (req: Request, res: Response, next: NextFunction): void => {
    const session = resolveVerifiedSession(req);
    if (!session) {
      res.status(401).json({ error: 'يجب تسجيل الدخول أولاً.' });
      return;
    }
    next();
  };

  /**
   * Independent server-side Admin authorization guard.
   * Enforces valid session + server-verified `role === 'admin'` on EVERY admin endpoint.
   */
  const requireAdmin = (req: Request, res: Response, next: NextFunction): void => {
    const session = resolveVerifiedSession(req);
    if (!session) {
      res.status(401).json({ error: 'يجب تسجيل الدخول بحساب مدير مصرح لتنفيذ هذا الإجراء.' });
      return;
    }
    if (session.role !== 'admin') {
      res.status(403).json({
        error: 'غير مصرح لك بالوصول إلى لوحة الإدارة أو تنفيذ عمليات إدارية.',
        code: 'FORBIDDEN_ADMIN_ONLY',
      });
      return;
    }
    next();
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (never set X-Frame-Options so AI Studio preview iframe works cleanly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Block any attempt to access dotfiles or .data directory
  app.use((req, res, next) => {
    if (req.path.includes('/.data') || req.path.startsWith('/.env') || req.path.includes('/.git')) {
      res.status(404).end();
      return;
    }
    next();
  });

  // Native JSON body parser (replaces express.json / body-parser to avoid iconv-lite issues on Cloudflare Workers)
  app.use('/api', (req, res, next) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      next();
      return;
    }

    const MAX_BYTES = 20 * 1024 * 1024; // 20 MB
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer | string) => {
      if (aborted) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_BYTES) {
        aborted = true;
        res.status(413).json({ error: 'حجم البيانات المرسلة يتجاوز الحد المسموح (20 ميجابايت).' });
        req.resume();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (aborted) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        req.body = {};
        next();
        return;
      }
      try {
        req.body = JSON.parse(raw);
        next();
      } catch {
        res.status(400).json({ error: 'صيغة بيانات JSON غير صالحة.' });
      }
    });

    req.on('error', (err) => {
      if (!aborted) {
        aborted = true;
        next(err);
      }
    });
  });

  app.use('/api', verifyCsrfProtection);

  // Persist any queued server-store changes before sending API JSON responses.
  // This is a no-op for the normal local filesystem adapter and is required for KV durability.
  app.use('/api', (_req, res, next) => {
    const sendJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      void store.flushPersistence()
        .then(() => sendJson(body))
        .catch((error: unknown) => {
          console.error('Failed to persist directory state:', error);
          if (!res.headersSent) {
            res.status(503);
            res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify({ error: 'تعذر حفظ بيانات الدليل حالياً. يرجى المحاولة مرة أخرى.' }));
          }
        });
      return res;
    }) as Response['json'];
    next();
  });

  // -------------------------------------------------------------------------
  // Public Health & Directory Read-Only Sync
  // -------------------------------------------------------------------------

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/directory/bootstrap', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(store.getPublicBootstrap());
  });

  // -------------------------------------------------------------------------
  // Authentication Endpoints
  // -------------------------------------------------------------------------

  app.get('/api/auth/me', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const session = resolveVerifiedSession(req);

    if (!session || session.role !== 'admin') {
      res.json({
        authenticated: false,
        user: null,
        session: null,
      });
      return;
    }

    res.json({
      authenticated: true,
      user: toPublicUser(session),
      session: toSessionPayload(session),
    });
  });

  /**
   * Public account registration is permanently disabled.
   * Only the website owner can provision or configure the administrator account on the server.
   */
  app.post('/api/auth/register', (_req, res) => {
    res.status(403).json({ error: 'التسجيل غير متاح.' });
  });

  /**
   * Owner-only administrator login.
   * Accepts ONLY explicitly authorized website owner credentials configured on the server.
   * Non-admin accounts and unknown credentials receive the same generic 401 response.
   */
  app.post('/api/auth/login', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' });
      return;
    }

    const clientKey = `${req.ip || 'unknown'}:${email}`;
    if (rateLimiter.isBlocked(clientKey)) {
      res.status(429).json({
        error: 'تم تجاوز عدد محاولات تسجيل الدخول الفاشلة. يرجى المحاولة لاحقاً.',
      });
      return;
    }

    try {
      const cfg = getAdminEnv();

      // 1. Check explicitly configured owner credentials only until a stored admin
      // password has been established. After password rotation, the old environment
      // password must no longer remain a second way to sign in.
      if (cfg.adminEmail && constantTimeStringEqual(email, cfg.adminEmail)) {
        const storedSameEmail = store.findUserByEmail(email);
        const storedAdminMatch =
          storedSameEmail && storedSameEmail.role === 'admin'
            ? await verifyPasswordScrypt(password, storedSameEmail.passwordHash)
            : false;
        const envMatch =
          !storedSameEmail || storedSameEmail.role !== 'admin'
            ? await verifyEnvAdminLogin(email, password, cfg)
            : false;

        if (envMatch || storedAdminMatch) {
          rateLimiter.reset(clientKey);
          const displayName =
            (storedAdminMatch ? storedSameEmail?.name : undefined) ||
            sanitizeDisplayName(envSource.ADMIN_NAME, 'مدير الدليل');
          const usingStoredAdmin = Boolean(storedAdminMatch && storedSameEmail);
          const { token, session } = sessions.create(
            {
              id: usingStoredAdmin ? storedSameEmail!.id : 'env-admin',
              email,
              name: displayName,
              role: 'admin',
            },
            !usingStoredAdmin && envMatch,
            usingStoredAdmin ? storedSameEmail!.passwordHash : getEnvAdminSessionVersion(cfg)
          );
          setSessionCookie(req, res, token, sessions.getTimeoutMs());
          res.json({
            authenticated: true,
            token,
            user: toPublicUser(session),
            session: toSessionPayload(session),
          });
          return;
        }
      }

      // 2. Check server-provisioned administrator accounts ONLY (regular users cannot sign in to admin)
      const user = store.findUserByEmail(email);
      if (user && user.role === 'admin') {
        const ok = await verifyPasswordScrypt(password, user.passwordHash);
        if (ok) {
          rateLimiter.reset(clientKey);
          const { token, session } = sessions.create(user, false, user.passwordHash);
          setSessionCookie(req, res, token, sessions.getTimeoutMs());
          res.json({
            authenticated: true,
            token,
            user: toPublicUser(session),
            session: toSessionPayload(session),
          });
          return;
        }
      }

      rateLimiter.recordFailure(clientKey);
      res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
    } catch {
      res.status(500).json({ error: 'تعذر التحقق من بيانات الدخول حالياً.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const rawToken = extractRequestToken(req);
    sessions.revoke(rawToken);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Block any client-side attempt to tamper with account roles or profiles
  app.put('/api/auth/profile', requireAuthenticated, (_req, res) => {
    res.status(403).json({ error: 'غير مصرح.' });
  });

  // -------------------------------------------------------------------------
  // Strictly Protected Admin-Only Endpoints (`/api/admin/*`)
  // -------------------------------------------------------------------------

  app.use('/api/admin', requireAdmin);

  app.get('/api/admin/state', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ...store.getAdminState(),
      usersSummary: store.getUsersSummary(),
    });
  });

  app.put('/api/admin/records/:recordId/override', (req, res) => {
    const session = req.authSession!;
    const recordId = String(req.params.recordId || '').trim();
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    if (!recordId || !body.proposedValues || typeof body.proposedValues !== 'object') {
      res.status(400).json({ error: 'بيانات تعديل السجل غير مكتملة.' });
      return;
    }

    const actionType = body.actionType === 'restore' ? 'restore' : 'edit';
    const restoredFromHistoryId =
      typeof body.restoredFromHistoryId === 'string' ? body.restoredFromHistoryId : undefined;

    try {
      const result = store.saveRecordOverride({
        recordId,
        proposedValues: body.proposedValues as Record<string, string>,
        actionType,
        restoredFromHistoryId,
        managerId: session.userId,
        managerName: session.name,
      });
      res.json(result);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'تعذر حفظ تعديل السجل.',
      });
    }
  });

  app.put('/api/admin/settings', (req, res) => {
    const session = req.authSession!;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (!body.settings || typeof body.settings !== 'object') {
      res.status(400).json({ error: 'بيانات الإعدادات غير صالحة.' });
      return;
    }

    const summaryAr =
      typeof body.summaryAr === 'string' && body.summaryAr.trim()
        ? body.summaryAr.trim().slice(0, 200)
        : 'تحديث إعدادات التطبيق';

    const result = store.saveSettings(body.settings as AppSettings, summaryAr, session.name);
    sessions.setTimeoutMinutes(result.settings.security.sessionTimeoutMinutes);
    res.json(result);
  });

  app.post('/api/admin/dataset/import', (req, res) => {
    const session = req.authSession!;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (!isValidDatasetBundle(body.bundle)) {
      res.status(400).json({ error: 'صيغة ملف CSV المستورد غير صالحة.' });
      return;
    }

    const result = store.applyDatasetUpdate({
      bundle: body.bundle,
      isCustomImport: true,
      nextOverrides:
        body.nextOverrides && typeof body.nextOverrides === 'object'
          ? (body.nextOverrides as Record<string, RecordOverride>)
          : undefined,
      resolutionHistory: Array.isArray(body.resolutionHistory)
        ? (body.resolutionHistory as RecordEditHistoryEntry[])
        : undefined,
      importStats: body.importStats,
      managerName: session.name,
    });
    res.json(result);
  });

  app.post('/api/admin/dataset/reset', (req, res) => {
    const session = req.authSession!;
    const result = store.applyDatasetUpdate({
      bundle: store.getBundledDataset(),
      isCustomImport: false,
      managerName: session.name,
    });
    res.json(result);
  });

  app.post('/api/admin/backups', (req, res) => {
    const session = req.authSession!;
    const label = typeof req.body?.label === 'string' ? req.body.label : undefined;
    const result = store.createManualBackup(label, session.name);
    res.status(201).json(result);
  });

  app.get('/api/admin/backups/export', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(store.exportBackup());
  });

  app.post('/api/admin/backups/:backupId/restore', (req, res) => {
    const session = req.authSession!;
    const backupId = String(req.params.backupId || '').trim();
    const isDatasetRollback = Boolean(req.body?.isDatasetRollback);
    try {
      const result = store.restoreBackupById(backupId, isDatasetRollback, session.name);
      res.json(result);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'تعذر استعادة النسخة الاحتياطية.',
      });
    }
  });

  app.post('/api/admin/backups/restore-external', (req, res) => {
    const session = req.authSession!;
    const payload = req.body?.payload;
    if (!isValidBackupPayload(payload)) {
      res.status(400).json({ error: 'ملف النسخة الاحتياطية غير صالح أو ناقص.' });
      return;
    }

    // Explicitly strip any injected user/auth keys from external backup JSON
    const cleanPayload: DirectoryBackupPayload = {
      schemaVersion: Number(payload.schemaVersion) || 3,
      exportedAt: String(payload.exportedAt || new Date().toISOString()),
      appName: String(payload.appName || 'دليل عيادات البصرة'),
      datasetMeta: payload.datasetMeta,
      rawRecords: payload.rawRecords,
      favorites: [],
      recentlyViewed: [],
      recentSearches: [],
      settings: payload.settings,
      recordOverrides: Array.isArray(payload.recordOverrides) ? payload.recordOverrides : [],
      editHistory: Array.isArray(payload.editHistory) ? payload.editHistory : [],
    };

    const result = store.restoreBackupPayload(cleanPayload, session.name);
    res.json(result);
  });

  app.delete('/api/admin/backups/:backupId', (req, res) => {
    const session = req.authSession!;
    const backupId = String(req.params.backupId || '').trim();
    const result = store.deleteBackup(backupId, session.name);
    res.json(result);
  });

  app.put('/api/admin/security/profile', (req, res) => {
    const session = req.authSession!;
    const newName = sanitizeDisplayName(req.body?.managerName, '');
    if (!newName) {
      res.status(400).json({ error: 'يرجى إدخال اسم صالح للمدير.' });
      return;
    }

    let updatedSession: ServerSessionRecord;
    if (session.isEnvAdmin) {
      session.name = newName;
      updatedSession = session;
    } else {
      const updated = store.updateAdminUserProfile(session.userId, newName);
      if (!updated) {
        res.status(404).json({ error: 'تعذر العثور على حساب المدير.' });
        return;
      }
      sessions.updateUserDisplayName(session.userId, updated.name);
      session.name = updated.name;
      updatedSession = session;
    }

    // Stateless Worker sessions need a new signed token to carry the updated display name.
    const { token, session: nextSession } = sessions.create(
      {
        id: updatedSession.userId,
        email: updatedSession.email,
        name: newName,
        role: 'admin',
      },
      updatedSession.isEnvAdmin,
      updatedSession.sessionVersion
    );
    setSessionCookie(req, res, token, sessions.getTimeoutMs());
    res.json({
      token,
      managerName: newName,
      user: toPublicUser(nextSession),
      session: toSessionPayload(nextSession),
      adminActivity: store.getAdminState().adminActivity,
    });
  });

  app.post('/api/admin/security/change-password', async (req, res) => {
    const session = req.authSession!;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const newManagerName = sanitizeDisplayName(req.body?.managerName, session.name);

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      res.status(400).json({ error: strength.error });
      return;
    }

    if (session.isEnvAdmin) {
      const cfg = getAdminEnv();
      const verified = await verifyEnvAdminLogin(session.email, currentPassword, cfg);
      if (!verified) {
        res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
        return;
      }
      const newHash = await hashPasswordScrypt(newPassword);
      const persistedAdmin = store.upsertExplicitAdmin({
        id: `adm_${crypto.randomBytes(8).toString('hex')}`,
        email: session.email,
        name: newManagerName,
        passwordHash: newHash,
      });
      sessions.revoke(req.authRawToken);
      const { token, session: nextSession } = sessions.create(
        persistedAdmin,
        false,
        persistedAdmin.passwordHash
      );
      setSessionCookie(req, res, token, sessions.getTimeoutMs());
      res.json({
        token,
        user: toPublicUser(nextSession),
        session: toSessionPayload(nextSession),
        adminActivity: store.getAdminState().adminActivity,
      });
      return;
    }

    const storedUser = store.findUserById(session.userId);
    if (!storedUser || storedUser.role !== 'admin') {
      res.status(403).json({ error: 'غير مصرح.' });
      return;
    }
    const verified = await verifyPasswordScrypt(currentPassword, storedUser.passwordHash);
    if (!verified) {
      res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
      return;
    }

    const newHash = await hashPasswordScrypt(newPassword);
    const updated = store.updateAdminUserPassword(storedUser.id, newHash, newManagerName);
    if (!updated) {
      res.status(500).json({ error: 'تعذر تحديث كلمة المرور.' });
      return;
    }
    sessions.revokeAllForUser(storedUser.id);
    const { token, session: nextSession } = sessions.create(updated, false, updated.passwordHash);
    setSessionCookie(req, res, token, sessions.getTimeoutMs());
    res.json({
      token,
      user: toPublicUser(nextSession),
      session: toSessionPayload(nextSession),
      adminActivity: store.getAdminState().adminActivity,
    });
  });

  // Catch-all for unknown /api routes (always return JSON 404, never SPA HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'نقطة النهاية غير موجودة.' });
  });

  return { app, sessions, store };
}