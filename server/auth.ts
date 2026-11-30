import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

export type ServerUserRole = 'user' | 'admin';

export interface ServerUserRecord {
  id: string;
  email: string;
  name: string;
  role: ServerUserRole;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicAuthUser {
  id: string;
  email: string;
  name: string;
  role: ServerUserRole;
}

export interface ServerSessionRecord {
  sessionId: string;
  userId: string;
  email: string;
  name: string;
  role: ServerUserRole;
  isEnvAdmin: boolean;
  loggedInAt: number;
  lastActivityAt: number;
  expiresAt: number;
  /** Credential fingerprint used to invalidate stateless Cloudflare sessions after password changes. */
  sessionVersion?: string;
}

export interface AdminEnvConfig {
  adminEmail: string | null;
  adminPassword: string | null;
  adminPasswordHash: string | null;
}

export const MIN_PASSWORD_LENGTH = 8;
export const SESSION_COOKIE_NAME = 'basra_dir_sid';

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 160) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeDisplayName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 80);
  return cleaned || fallback;
}

export function validatePasswordStrength(password: unknown): {
  valid: boolean;
  error?: string;
} {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `يجب أن تتكون كلمة المرور من ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`,
    };
  }
  if (password.length > 128) {
    return {
      valid: false,
      error: 'كلمة المرور طويلة جداً.',
    };
  }
  if (!/\S/.test(password) || password.trim().length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: 'لا يمكن أن تتكون كلمة المرور من مسافات فقط.',
    };
  }
  return { valid: true };
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  const maxLen = Math.max(bufA.length, bufB.length, 1);
  const paddedA = Buffer.alloc(maxLen);
  const paddedB = Buffer.alloc(maxLen);
  bufA.copy(paddedA);
  bufB.copy(paddedB);
  return crypto.timingSafeEqual(paddedA, paddedB) && bufA.length === bufB.length;
}

/**
 * Hashes a password with Node's crypto.scrypt and a 16-byte random salt.
 * Output format: scrypt:<saltHex>:<derivedHex>
 */
export async function hashPasswordScrypt(password: string): Promise<string> {
  const check = validatePasswordStrength(password);
  if (!check.valid) {
    throw new Error(check.error || 'كلمة المرور غير صالحة.');
  }
  const salt = crypto.randomBytes(16);
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `scrypt:${salt.toString('hex')}:${derived.toString('hex')}`;
}

/**
 * Verifies a plaintext password against a stored `scrypt:<saltHex>:<derivedHex>` hash
 * using constant-time comparison.
 */
export async function verifyPasswordScrypt(
  password: string,
  storedHash: string
): Promise<boolean> {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) return false;
  try {
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    if (salt.length < 8 || expected.length !== 64) return false;
    const derived = (await scryptAsync(password, salt, 64)) as Buffer;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function readAdminEnvConfig(env: NodeJS.ProcessEnv = process.env): AdminEnvConfig {
  const adminEmail = normalizeEmail(env.ADMIN_EMAIL);
  const rawPass = typeof env.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD.trim() : '';
  const rawHash = typeof env.ADMIN_PASSWORD_HASH === 'string' ? env.ADMIN_PASSWORD_HASH.trim() : '';

  return {
    adminEmail,
    adminPassword: rawPass.length >= MIN_PASSWORD_LENGTH ? rawPass : null,
    adminPasswordHash: rawHash.startsWith('scrypt:') ? rawHash : null,
  };
}

export function isEnvAdminConfigured(cfg: AdminEnvConfig): boolean {
  return Boolean(cfg.adminEmail && (cfg.adminPassword || cfg.adminPasswordHash));
}

export async function verifyEnvAdminLogin(
  email: string,
  password: string,
  cfg: AdminEnvConfig
): Promise<boolean> {
  if (!isEnvAdminConfigured(cfg) || !cfg.adminEmail) return false;
  if (!constantTimeStringEqual(email, cfg.adminEmail)) return false;

  if (cfg.adminPasswordHash) {
    return verifyPasswordScrypt(password, cfg.adminPasswordHash);
  }
  if (cfg.adminPassword) {
    return constantTimeStringEqual(password, cfg.adminPassword);
  }
  return false;
}

export class ServerSessionManager {
  private readonly signingKey: Buffer;
  private readonly sessions = new Map<string, ServerSessionRecord>();
  private readonly stateless: boolean;
  private timeoutMs = 20 * 60 * 1000;

  constructor(secretFromEnv?: string, stateless = false) {
    this.stateless = stateless;
    if (secretFromEnv && secretFromEnv.trim().length >= 16) {
      this.signingKey = crypto.createHash('sha256').update(secretFromEnv.trim()).digest();
    } else {
      // Local-development fallback only. Cloudflare deployment supplies a stable secret.
      this.signingKey = crypto.randomBytes(32);
    }
  }

  setTimeoutMinutes(minutes: number): void {
    const clamped = Math.min(120, Math.max(5, Math.round(minutes || 20)));
    this.timeoutMs = clamped * 60 * 1000;
  }

  getTimeoutMs(): number {
    return this.timeoutMs;
  }

  private sign(sessionId: string): string {
    return crypto.createHmac('sha256', this.signingKey).update(sessionId).digest('hex');
  }

  create(
    user: { id: string; email: string; name: string; role: ServerUserRole },
    isEnvAdmin = false,
    sessionVersion?: string
  ): { token: string; session: ServerSessionRecord } {
    const now = Date.now();
    const sessionId = crypto.randomBytes(24).toString('base64url');
    const session: ServerSessionRecord = {
      sessionId,
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isEnvAdmin,
      loggedInAt: now,
      lastActivityAt: now,
      expiresAt: now + this.timeoutMs,
      ...(sessionVersion ? { sessionVersion } : {}),
    };

    if (this.stateless) {
      // Signed self-contained token works across Cloudflare Worker isolates without shared memory.
      const payload = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
      return { token: `${payload}.${this.sign(payload)}`, session };
    }

    this.sessions.set(sessionId, session);
    const token = `${sessionId}.${this.sign(sessionId)}`;
    return { token, session };
  }

  verify(rawToken: string | null | undefined): ServerSessionRecord | null {
    if (!rawToken || typeof rawToken !== 'string') return null;

    if (this.stateless) {
      const dotIdx = rawToken.indexOf('.');
      if (dotIdx <= 0) return null;
      const payload = rawToken.slice(0, dotIdx);
      const providedSig = rawToken.slice(dotIdx + 1);
      if (!payload || !providedSig || !constantTimeStringEqual(providedSig, this.sign(payload))) {
        return null;
      }
      try {
        const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as ServerSessionRecord;
        if (
          !session ||
          typeof session.sessionId !== 'string' ||
          typeof session.userId !== 'string' ||
          typeof session.email !== 'string' ||
          !['user', 'admin'].includes(session.role) ||
          typeof session.expiresAt !== 'number' ||
          Date.now() >= session.expiresAt
        ) {
          return null;
        }
        return session;
      } catch {
        return null;
      }
    }

    const dotIdx = rawToken.indexOf('.');
    if (dotIdx <= 0) return null;
    const sessionId = rawToken.slice(0, dotIdx);
    const providedSig = rawToken.slice(dotIdx + 1);
    if (!sessionId || !providedSig) return null;

    const expectedSig = this.sign(sessionId);
    if (!constantTimeStringEqual(providedSig, expectedSig)) {
      return null;
    }

    const session = this.sessions.get(sessionId);
    if (!session) return null;

    const now = Date.now();
    if (now >= session.expiresAt) {
      this.sessions.delete(sessionId);
      return null;
    }

    session.lastActivityAt = now;
    session.expiresAt = now + this.timeoutMs;
    return session;
  }

  updateUserDisplayName(userId: string, newName: string): void {
    if (this.stateless) return;
    for (const s of this.sessions.values()) {
      if (s.userId === userId) {
        s.name = newName;
      }
    }
  }

  revoke(rawToken: string | null | undefined): void {
    if (this.stateless || !rawToken || typeof rawToken !== 'string') return;
    const dotIdx = rawToken.indexOf('.');
    if (dotIdx <= 0) return;
    const sessionId = rawToken.slice(0, dotIdx);
    this.sessions.delete(sessionId);
  }

  revokeAllForUser(userId: string): void {
    if (this.stateless) return;
    for (const [id, s] of this.sessions.entries()) {
      if (s.userId === userId) {
        this.sessions.delete(id);
      }
    }
  }
}

export class LoginRateLimiter {
  private readonly attempts = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxFailures: number;

  constructor(windowMs = 15 * 60 * 1000, maxFailures = 10) {
    this.windowMs = windowMs;
    this.maxFailures = maxFailures;
  }

  isBlocked(key: string): boolean {
    const now = Date.now();
    const list = (this.attempts.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length === 0) {
      this.attempts.delete(key);
      return false;
    }
    this.attempts.set(key, list);
    return list.length >= this.maxFailures;
  }

  recordFailure(key: string): void {
    const now = Date.now();
    const list = (this.attempts.get(key) ?? []).filter((t) => now - t < this.windowMs);
    list.push(now);
    this.attempts.set(key, list);
  }

  reset(key: string): void {
    this.attempts.delete(key);
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) {
      try {
        result[k] = decodeURIComponent(v);
      } catch {
        result[k] = v;
      }
    }
  }
  return result;
}
