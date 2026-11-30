import type { ManagerAuthRecord, ManagerSessionInfo } from '../types/directory';

export const PBKDF2_ITERATIONS = 150_000;
export const SESSION_INACTIVITY_TIMEOUT_MS = 20 * 60 * 1000; // Default 20 minutes
export const MIN_MANAGER_PASSWORD_LENGTH = 8;

export class UnauthorizedManagerActionError extends Error {
  constructor(message = 'يجب تسجيل الدخول كمدير مصرح لتنفيذ هذا الإجراء.') {
    super(message);
    this.name = 'UnauthorizedManagerActionError';
  }
}

interface InternalActiveSession {
  token: string;
  managerId: string;
  managerName: string;
  loggedInAt: number;
  lastActivityAt: number;
  expiresAt: number;
}

// Active manager session lives strictly in memory (never in localStorage/sessionStorage)
let activeSession: InternalActiveSession | null = null;
let configuredTimeoutMs = SESSION_INACTIVITY_TIMEOUT_MS;

export function configureManagerSessionTimeout(minutes: number): void {
  const clamped = Math.min(120, Math.max(5, Math.round(minutes || 20)));
  configuredTimeoutMs = clamped * 60 * 1000;
  if (activeSession) {
    activeSession.expiresAt = Date.now() + configuredTimeoutMs;
  }
}

export function getConfiguredManagerSessionTimeoutMs(): number {
  return configuredTimeoutMs;
}

function getSubtleCrypto(): SubtleCrypto {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error('Web Crypto API غير متوفرة في هذه البيئة لتشفير كلمة المرور.');
  }
  return cryptoObj.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEquals(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function validateManagerPasswordStrength(password: string): {
  valid: boolean;
  error?: string;
} {
  if (!password || password.length < MIN_MANAGER_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `يجب أن تتكون كلمة المرور من ${MIN_MANAGER_PASSWORD_LENGTH} أحرف على الأقل.`,
    };
  }
  if (!/\S/.test(password) || password.trim().length < MIN_MANAGER_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: 'لا يمكن أن تتكون كلمة المرور من مسافات فقط.',
    };
  }
  return { valid: true };
}

/**
 * Derives a salted PBKDF2-SHA256 hash using Web Crypto API.
 * Never stores or returns the plaintext password.
 */
export async function createManagerAuthRecord(
  password: string,
  managerName: string,
  existingCreatedAt?: string
): Promise<ManagerAuthRecord> {
  const strength = validateManagerPasswordStrength(password);
  if (!strength.valid) {
    throw new Error(strength.error || 'كلمة المرور غير صالحة.');
  }

  const subtle = getSubtleCrypto();
  const saltBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(saltBytes);

  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  const nowIso = new Date().toISOString();
  const cleanName = managerName.trim() || 'مدير الدليل';

  return {
    key: 'primary-manager',
    managerId: 'manager-1',
    managerName: cleanName,
    passwordHash: bytesToBase64(new Uint8Array(derivedBits)),
    salt: bytesToBase64(saltBytes),
    iterations: PBKDF2_ITERATIONS,
    algorithm: 'PBKDF2-SHA256',
    createdAt: existingCreatedAt ?? nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Verifies a password against a stored ManagerAuthRecord using constant-time byte comparison.
 */
export async function verifyManagerPassword(
  password: string,
  record: ManagerAuthRecord
): Promise<boolean> {
  if (!password || !record?.passwordHash || !record?.salt) return false;

  try {
    const subtle = getSubtleCrypto();
    const saltBytes = base64ToBytes(record.salt);
    const expectedBytes = base64ToBytes(record.passwordHash);

    const encoder = new TextEncoder();
    const keyMaterial = await subtle.importKey(
      'raw',
      encoder.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );

    const derivedBits = await subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBytes as BufferSource,
        iterations: record.iterations || PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      expectedBytes.length * 8
    );

    return constantTimeEquals(new Uint8Array(derivedBits), expectedBytes);
  } catch {
    return false;
  }
}

function generateSessionToken(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

/**
 * Opens an authenticated in-memory manager session after password verification.
 */
export function startManagerSession(
  record: ManagerAuthRecord,
  timeoutMs = configuredTimeoutMs
): { token: string; info: ManagerSessionInfo } {
  const now = Date.now();
  const token = generateSessionToken();
  activeSession = {
    token,
    managerId: record.managerId,
    managerName: record.managerName,
    loggedInAt: now,
    lastActivityAt: now,
    expiresAt: now + timeoutMs,
  };

  return {
    token,
    info: {
      authenticated: true,
      managerId: activeSession.managerId,
      managerName: activeSession.managerName,
      loggedInAt: activeSession.loggedInAt,
      expiresAt: activeSession.expiresAt,
    },
  };
}

export function updateActiveManagerDisplayName(newName: string): ManagerSessionInfo | null {
  if (!activeSession) return null;
  activeSession.managerName = newName.trim() || activeSession.managerName;
  return {
    authenticated: true,
    managerId: activeSession.managerId,
    managerName: activeSession.managerName,
    loggedInAt: activeSession.loggedInAt,
    expiresAt: activeSession.expiresAt,
  };
}

export function touchManagerSession(
  token: string | null | undefined,
  timeoutMs = configuredTimeoutMs
): ManagerSessionInfo | null {
  if (!activeSession || !token || activeSession.token !== token) {
    return null;
  }
  const now = Date.now();
  if (now >= activeSession.expiresAt) {
    activeSession = null;
    return null;
  }
  activeSession.lastActivityAt = now;
  activeSession.expiresAt = now + timeoutMs;
  return {
    authenticated: true,
    managerId: activeSession.managerId,
    managerName: activeSession.managerName,
    loggedInAt: activeSession.loggedInAt,
    expiresAt: activeSession.expiresAt,
  };
}

export function clearManagerSession(): void {
  activeSession = null;
}

export function getActiveManagerSessionInfo(): ManagerSessionInfo | null {
  if (!activeSession) return null;
  if (Date.now() >= activeSession.expiresAt) {
    activeSession = null;
    return null;
  }
  return {
    authenticated: true,
    managerId: activeSession.managerId,
    managerName: activeSession.managerName,
    loggedInAt: activeSession.loggedInAt,
    expiresAt: activeSession.expiresAt,
  };
}

/**
 * Data-layer permission guard enforced inside IndexedDB mutation functions.
 * Prevents unauthorized visitors or expired sessions from mutating records or settings.
 */
export function assertManagerAuthorized(
  sessionToken: string | null | undefined
): { managerId: string; managerName: string } {
  if (!activeSession || !sessionToken || activeSession.token !== sessionToken) {
    throw new UnauthorizedManagerActionError();
  }
  if (Date.now() >= activeSession.expiresAt) {
    activeSession = null;
    throw new UnauthorizedManagerActionError(
      'انتهت جلسة الإدارة تلقائياً بسبب عدم النشاط. يرجى تسجيل الدخول مجدداً.'
    );
  }
  // Refresh activity window on valid authorized call
  activeSession.lastActivityAt = Date.now();
  activeSession.expiresAt = activeSession.lastActivityAt + configuredTimeoutMs;

  return {
    managerId: activeSession.managerId,
    managerName: activeSession.managerName,
  };
}
