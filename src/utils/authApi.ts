import type {
  AdminActivityEntry,
  AppSettings,
  AuthUserInfo,
  DatasetBundle,
  DatasetImportHistoryEntry,
  DirectoryBackupPayload,
  ManagerSessionInfo,
  RawDirectoryRecord,
  RecordEditHistoryEntry,
  RecordOverride,
  StoredBackupSnapshot,
} from '../types/directory';
import type { StoredDatasetMeta } from '../db/indexedDb';

// Active session token kept strictly in JS memory as Bearer transport alongside HttpOnly cookie
// (NEVER stored in localStorage or sessionStorage)
let inMemoryBearerToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryBearerToken;
}

export class ApiHttpError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
  } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    headers['X-Requested-With'] = 'XMLHttpRequest';
  }
  if (inMemoryBearerToken) {
    headers.Authorization = `Bearer ${inMemoryBearerToken}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiHttpError(
      0,
      'تعذر الاتصال بالخادم. تصفح الدليل يعمل دون إنترنت، بينما تتطلب عمليات الدخول والإدارة اتصالاً نشطاً بالخادم.'
    );
  }

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }

  if (!response.ok) {
    const errMsg =
      typeof parsed.error === 'string' && parsed.error
        ? parsed.error
        : response.status === 403
          ? 'غير مصرح لك بالوصول إلى صلاحيات الإدارة.'
          : response.status === 401
            ? 'يرجى تسجيل الدخول أولاً.'
            : 'حدث خطأ أثناء التواصل مع الخادم.';
    throw new ApiHttpError(
      response.status,
      errMsg,
      typeof parsed.code === 'string' ? parsed.code : undefined
    );
  }

  return parsed as T;
}

export interface PublicBootstrapResponse {
  meta: StoredDatasetMeta;
  rawRecords: RawDirectoryRecord[];
  recordOverrides: Record<string, RecordOverride>;
  settings: AppSettings;
}

export interface AuthMeResponse {
  authenticated: boolean;
  user: AuthUserInfo | null;
  session: ManagerSessionInfo | null;
}

export interface AuthLoginResponse {
  authenticated: boolean;
  token: string;
  user: AuthUserInfo;
  session: ManagerSessionInfo;
}

export interface AdminStateResponse {
  meta: StoredDatasetMeta;
  rawRecords: RawDirectoryRecord[];
  recordOverrides: Record<string, RecordOverride>;
  editHistory: RecordEditHistoryEntry[];
  settings: AppSettings;
  backups: StoredBackupSnapshot[];
  importHistory: DatasetImportHistoryEntry[];
  adminActivity: AdminActivityEntry[];
  usersSummary?: { totalUsers: number; adminUsers: number };
}

export async function fetchPublicBootstrapApi(): Promise<PublicBootstrapResponse> {
  return apiRequest<PublicBootstrapResponse>('/api/directory/bootstrap');
}

export async function fetchAuthMeApi(): Promise<AuthMeResponse> {
  return apiRequest<AuthMeResponse>('/api/auth/me');
}

export async function loginAccountApi(input: {
  email: string;
  password: string;
}): Promise<AuthLoginResponse> {
  const res = await apiRequest<AuthLoginResponse>('/api/auth/login', {
    method: 'POST',
    body: input,
  });
  setInMemoryAuthToken(res.token);
  return res;
}

export async function logoutAccountApi(): Promise<void> {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' });
  } finally {
    setInMemoryAuthToken(null);
  }
}

export async function fetchAdminStateApi(): Promise<AdminStateResponse> {
  return apiRequest<AdminStateResponse>('/api/admin/state');
}

export async function saveRecordOverrideApi(input: {
  recordId: string;
  proposedValues: Record<string, string>;
  actionType: 'edit' | 'restore';
  restoredFromHistoryId?: string;
}): Promise<{
  recordOverrides: Record<string, RecordOverride>;
  editHistory: RecordEditHistoryEntry[];
  adminActivity: AdminActivityEntry[];
}> {
  return apiRequest(`/api/admin/records/${encodeURIComponent(input.recordId)}/override`, {
    method: 'PUT',
    body: {
      proposedValues: input.proposedValues,
      actionType: input.actionType,
      restoredFromHistoryId: input.restoredFromHistoryId,
    },
  });
}

export async function saveSettingsApi(
  settings: AppSettings,
  summaryAr: string
): Promise<{ settings: AppSettings; adminActivity: AdminActivityEntry[] }> {
  return apiRequest('/api/admin/settings', {
    method: 'PUT',
    body: { settings, summaryAr },
  });
}

export async function applyCsvUpdateApi(input: {
  bundle: DatasetBundle;
  nextOverrides: Record<string, RecordOverride>;
  resolutionHistory: RecordEditHistoryEntry[];
  importStats: {
    addedCount: number;
    modifiedCount: number;
    removedCount: number;
    invalidRowCount: number;
    duplicateGroupCount: number;
  };
}): Promise<{
  meta: StoredDatasetMeta;
  rawRecords: RawDirectoryRecord[];
  recordOverrides: Record<string, RecordOverride>;
  editHistory: RecordEditHistoryEntry[];
  backups: StoredBackupSnapshot[];
  importHistory: DatasetImportHistoryEntry[];
  adminActivity: AdminActivityEntry[];
}> {
  return apiRequest('/api/admin/dataset/import', {
    method: 'POST',
    body: input,
  });
}

export async function resetBundledDatasetApi(): Promise<{
  meta: StoredDatasetMeta;
  rawRecords: RawDirectoryRecord[];
  recordOverrides: Record<string, RecordOverride>;
  editHistory: RecordEditHistoryEntry[];
  backups: StoredBackupSnapshot[];
  importHistory: DatasetImportHistoryEntry[];
  adminActivity: AdminActivityEntry[];
}> {
  return apiRequest('/api/admin/dataset/reset', {
    method: 'POST',
  });
}

export async function createManualBackupApi(label?: string): Promise<{
  snapshot: StoredBackupSnapshot;
  backups: StoredBackupSnapshot[];
  adminActivity: AdminActivityEntry[];
}> {
  return apiRequest('/api/admin/backups', {
    method: 'POST',
    body: { label },
  });
}

export async function exportBackupApi(): Promise<DirectoryBackupPayload> {
  return apiRequest('/api/admin/backups/export');
}

export async function restoreBackupSnapshotApi(
  backupId: string,
  isDatasetRollback: boolean
): Promise<AdminStateResponse> {
  return apiRequest(`/api/admin/backups/${encodeURIComponent(backupId)}/restore`, {
    method: 'POST',
    body: { isDatasetRollback },
  });
}

export async function restoreExternalBackupApi(
  payload: DirectoryBackupPayload
): Promise<AdminStateResponse> {
  return apiRequest('/api/admin/backups/restore-external', {
    method: 'POST',
    body: { payload },
  });
}

export async function deleteBackupSnapshotApi(backupId: string): Promise<{
  backups: StoredBackupSnapshot[];
  adminActivity: AdminActivityEntry[];
}> {
  return apiRequest(`/api/admin/backups/${encodeURIComponent(backupId)}`, {
    method: 'DELETE',
  });
}

export async function updateAdminProfileApi(managerName: string): Promise<{
  token: string;
  managerName: string;
  user: AuthUserInfo;
  session: ManagerSessionInfo;
  adminActivity: AdminActivityEntry[];
}> {
  const res = await apiRequest<{
    token: string;
    managerName: string;
    user: AuthUserInfo;
    session: ManagerSessionInfo;
    adminActivity: AdminActivityEntry[];
  }>('/api/admin/security/profile', {
    method: 'PUT',
    body: { managerName },
  });
  setInMemoryAuthToken(res.token);
  return res;
}

export async function changeAdminPasswordApi(input: {
  currentPassword: string;
  newPassword: string;
  managerName?: string;
}): Promise<{
  token: string;
  user: AuthUserInfo;
  session: ManagerSessionInfo;
  adminActivity: AdminActivityEntry[];
}> {
  const res = await apiRequest<{
    token: string;
    user: AuthUserInfo;
    session: ManagerSessionInfo;
    adminActivity: AdminActivityEntry[];
  }>('/api/admin/security/change-password', {
    method: 'POST',
    body: input,
  });
  setInMemoryAuthToken(res.token);
  return res;
}
