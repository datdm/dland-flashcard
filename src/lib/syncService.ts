import { StorageKeys } from './storage';
import { Vocabulary } from '@/types';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const AUTH_TOKEN_KEY = 'flashcash-auth-token';
const USER_KEY = 'flashcash-user';
const LAST_SYNC_KEY = 'flashcash-last-sync-at';
const DATA_OWNER_KEY = 'flashcash-data-owner';
const DEVICE_ID_KEY = 'learnd-device-id';

// Global device/admin cache keys that must NOT be synced as per-user data or wiped on account switch
const GLOBAL_CACHE_KEYS = new Set<string>([
  'dland_language_status_overrides',
  'dland_admin_hidden_curriculums',
  'dland_final_exam_overrides',
  DEVICE_ID_KEY,
]);

function isExcludedFromUserSync(key: string): boolean {
  return (
    key === AUTH_TOKEN_KEY ||
    key === USER_KEY ||
    key === LAST_SYNC_KEY ||
    key === DATA_OWNER_KEY ||
    key === DEVICE_ID_KEY ||
    key === StorageKeys.LESSONS ||
    GLOBAL_CACHE_KEYS.has(key) ||
    key.startsWith('dland_exam_progress_')
  );
}

export function getDataOwner(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(DATA_OWNER_KEY);
}

export function setDataOwner(userId: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(DATA_OWNER_KEY, userId);
}

export function clearDataOwner(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(DATA_OWNER_KEY);
}

// Debounce timer & dirty-key queue for auto-sync to avoid uploading unchanged data
let autoSyncTimeout: ReturnType<typeof setTimeout> | null = null;
let autoSyncInFlight = false;
let pendingDeltaWrites = 0;
const pendingDirtyKeys = new Set<string>();
let pendingFullDiffSync = false;

export function cancelPendingAutoSync(): void {
  if (autoSyncTimeout) {
    clearTimeout(autoSyncTimeout);
    autoSyncTimeout = null;
  }
  pendingDirtyKeys.clear();
  pendingFullDiffSync = false;
}

// ===== Server read cache & request de-duplication =====
// Many hooks (useProgress, useGrammarProgress, useKanjiProgress, useNotebooks, ...) are mounted
// by several components at once and each one used to hit the API on mount and on every
// `auth-state-changed` / `storage` event. Reads are now:
//   1. de-duplicated while in flight (N concurrent callers -> 1 request)
//   2. cached for SERVER_READ_TTL_MS
//   3. skipped entirely when localStorage is known to mirror the server (right after a full
//      download / successful upload) or when local has unsynced changes (pending auto-sync),
//      in which case callers fall back to local data (loaders return null).
const SERVER_READ_TTL_MS = 60 * 1000;
const serverReadCache = new Map<string, { at: number; value: unknown }>();
const serverReadInFlight = new Map<string, Promise<unknown>>();
let serverReadGeneration = 0;
let localInSyncUntil = 0;

/** Drop cached server reads (keeps the "local mirrors server" window). Use after delta writes. */
export function clearServerReadCache(): void {
  serverReadGeneration++;
  serverReadCache.clear();
  serverReadInFlight.clear();
}

/** Fully reset read cache state. Use on login / logout / account switch / restore. */
export function invalidateServerReadCache(): void {
  clearServerReadCache();
  localInSyncUntil = 0;
}

function markLocalInSyncWithServer(): void {
  clearServerReadCache();
  localInSyncUntil = Date.now() + SERVER_READ_TTL_MS;
}

function hasUnsyncedLocalChanges(): boolean {
  return (
    autoSyncTimeout !== null ||
    autoSyncInFlight ||
    pendingDirtyKeys.size > 0 ||
    pendingFullDiffSync ||
    pendingDeltaWrites > 0
  );
}

async function cachedServerRead<T>(path: string, parse: (json: any) => T): Promise<T | null> {
  const token = getAuthToken();
  if (!token) return null;

  // Local data is newer (pending upload) or identical (just synced) -> no need to ask the server
  if (hasUnsyncedLocalChanges() || Date.now() < localInSyncUntil) return null;

  const cached = serverReadCache.get(path);
  if (cached && Date.now() - cached.at < SERVER_READ_TTL_MS) {
    return cached.value as T;
  }

  const inFlight = serverReadInFlight.get(path);
  if (inFlight) return inFlight as Promise<T | null>;

  const generation = serverReadGeneration;
  let request: Promise<T | null> | null = null;
  request = (async () => {
    try {
      const response = await trackedFetch(`${API_URL}${path}`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Failed to load ${path}`);
      const json = await response.json();
      const value = parse(json);
      if (generation === serverReadGeneration && getAuthToken() === token) {
        serverReadCache.set(path, { at: Date.now(), value });
      }
      return value;
    } catch (error) {
      console.error(`Load ${path} error:`, error);
      return null;
    } finally {
      if (serverReadInFlight.get(path) === request) {
        serverReadInFlight.delete(path);
      }
    }
  })();

  serverReadInFlight.set(path, request);
  return request;
}

export function dispatchAllDataUpdatedEvents(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('notebooks-updated'));
  window.dispatchEvent(new CustomEvent('grammar-collections-updated'));
  window.dispatchEvent(new CustomEvent('practice-history-updated'));
  window.dispatchEvent(new CustomEvent('curriculum-updated'));
  window.dispatchEvent(new CustomEvent('curriculum-history-updated'));
  window.dispatchEvent(new CustomEvent('progress-updated'));
  window.dispatchEvent(new CustomEvent('settings-updated'));
  window.dispatchEvent(new CustomEvent('nav-menu-settings-changed'));
  window.dispatchEvent(new CustomEvent('language-changed'));
  window.dispatchEvent(new CustomEvent('exams-updated'));
  window.dispatchEvent(new CustomEvent('exam-results-updated'));
  window.dispatchEvent(new CustomEvent('exam-progress-updated'));
  window.dispatchEvent(new CustomEvent('mazii-history-updated'));
  window.dispatchEvent(new CustomEvent('storage'));
}

export interface User {
  id: string;
  username: string;
  displayName?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  createdAt: string;
  isAdmin?: boolean;
}

export interface UpdateProfilePayload {
  displayName?: string;
  email?: string;
  avatarUrl?: string | null;
  bio?: string;
}

export interface ActiveDeviceSession {
  id: string;
  sessionId: string;
  deviceId: string | null;
  deviceName: string;
  deviceType: string;
  browser: string;
  os: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent?: boolean;
}

export interface LoginDeviceWarningItem {
  sessionId: string;
  deviceName: string;
  deviceType: string;
  browser: string;
  os: string;
  lastActiveAt: string;
}

export interface LoginDeviceWarning {
  maxDevices: number;
  activeCount: number;
  oldestDevice: LoginDeviceWarningItem | null;
  activeDevices: LoginDeviceWarningItem[];
  message: string;
}

export interface LoginResult {
  success: boolean;
  error?: string;
  requiresDeviceConfirm?: boolean;
  deviceWarning?: LoginDeviceWarning;
}

interface AuthResponse {
  success: boolean;
  token: string;
  session?: ActiveDeviceSession;
  evictedPreviousDevice?: boolean;
  maxDevices?: number;
  user: User;
}

interface SyncStatusResponse {
  success: boolean;
  hasData: boolean;
  lastSyncAt: string | null;
}

interface DataResponse {
  success: boolean;
  data: Record<string, any>;
  timestamp: string;
}

// Global active request tracking for loading indicator
let activeRequestsCount = 0;
let loadingTimeout: any = null;
let maxLoadingSafetyTimer: any = null;

function startTrackingRequest() {
  if (typeof window === 'undefined') return;
  activeRequestsCount++;
  if (activeRequestsCount === 1) {
    if (loadingTimeout) clearTimeout(loadingTimeout);
    loadingTimeout = setTimeout(() => {
      window.dispatchEvent(new CustomEvent('sync-loading-start'));
    }, 100);

    // Safety fallback: Never keep global loading indicator active for > 4000ms
    if (maxLoadingSafetyTimer) clearTimeout(maxLoadingSafetyTimer);
    maxLoadingSafetyTimer = setTimeout(() => {
      activeRequestsCount = 0;
      if (loadingTimeout) {
        clearTimeout(loadingTimeout);
        loadingTimeout = null;
      }
      window.dispatchEvent(new CustomEvent('sync-loading-stop'));
    }, 4000);
  }
}

function stopTrackingRequest() {
  if (typeof window === 'undefined') return;
  activeRequestsCount = Math.max(0, activeRequestsCount - 1);
  if (activeRequestsCount === 0) {
    if (loadingTimeout) {
      clearTimeout(loadingTimeout);
      loadingTimeout = null;
    }
    if (maxLoadingSafetyTimer) {
      clearTimeout(maxLoadingSafetyTimer);
      maxLoadingSafetyTimer = null;
    }
    window.dispatchEvent(new CustomEvent('sync-loading-stop'));
  }
}

function triggerErrorNotification(message: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('sync-error', { detail: { message } }));
}

// Handle session expiration: clean up auth state and notify UI
export function handleSessionExpired(customMessage?: string) {
  if (typeof window === 'undefined') return;
  cancelPendingAutoSync();
  invalidateServerReadCache();
  const hadToken = !!localStorage.getItem(AUTH_TOKEN_KEY);
  localStorage.removeItem(AUTH_TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(LAST_SYNC_KEY);
  localStorage.removeItem(DATA_OWNER_KEY);

  if (hadToken) {
    clearLocalData({ keepLanguage: true });
    const msg = customMessage || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    window.dispatchEvent(new Event('auth-state-changed'));
    window.dispatchEvent(new CustomEvent('auth-session-expired', {
      detail: { message: msg }
    }));
    window.dispatchEvent(new CustomEvent('show-toast', {
      detail: {
        id: Date.now(),
        message: msg,
        type: 'error',
      }
    }));
  }
}

async function trackedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  startTrackingRequest();

  // 5-second fetch timeout to prevent hanging network calls
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  const fetchOptions: RequestInit = {
    ...init,
    signal: init?.signal || controller.signal,
  };

  try {
    const response = await fetch(input, fetchOptions);
    clearTimeout(timeoutId);
    if (!response.ok) {
      let errMsg = 'Có lỗi xảy ra khi kết nối server';
      let errCode = '';
      try {
        const data = await response.clone().json();
        errMsg = data.error || errMsg;
        errCode = data.code || '';
      } catch {}

      const reqUrl = typeof input === 'string' ? input : input.toString();
      const isCredentialCheck =
        reqUrl.includes('/api/auth/login') || reqUrl.includes('/api/auth/change-password');

      if (response.status === 401 && !isCredentialCheck) {
        if (errCode === 'SESSION_REVOKED') {
          handleSessionExpired(errMsg);
        } else {
          handleSessionExpired();
        }
      } else if (response.status === 403 && errCode === 'ACCOUNT_LOCKED') {
        handleSessionExpired(errMsg);
      } else if (!isCredentialCheck) {
        triggerErrorNotification(errMsg);
      }
    }
    return response;
  } catch (error: any) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      console.warn('API fetch timed out after 5s:', input);
    } else {
      triggerErrorNotification('Không thể kết nối tới máy chủ. Vui lòng kiểm tra mạng.');
    }
    throw error;
  } finally {
    stopTrackingRequest();
  }
}

// Get stored JWT token
export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(AUTH_TOKEN_KEY);
}

// Get stored user info
export function getUser(): User | null {
  if (typeof window === 'undefined') return null;
  const userStr = localStorage.getItem(USER_KEY);
  if (!userStr) return null;
  try {
    return JSON.parse(userStr);
  } catch {
    return null;
  }
}

// Check if user is authenticated
export function checkAuthStatus(): boolean {
  return !!getAuthToken();
}

// Persistent browser-scoped device identifier (kept across logouts)
function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return '';
  try {
    let deviceId = localStorage.getItem(DEVICE_ID_KEY);
    if (!deviceId) {
      deviceId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(DEVICE_ID_KEY, deviceId);
    }
    return deviceId;
  } catch {
    return '';
  }
}

export function collectDeviceInfo(): {
  deviceId: string;
  deviceName: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  browser: string;
  os: string;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      deviceId: '',
      deviceName: 'Trình duyệt Web',
      deviceType: 'desktop',
      browser: 'Unknown',
      os: 'Unknown',
    };
  }

  const ua = navigator.userAgent || '';
  let browser = 'Unknown';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/coc_coc_browser/i.test(ua)) browser = 'Cốc Cốc';
  else if (/Firefox\/|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Chrome\/|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let os = 'Unknown';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/iPhone/i.test(ua)) os = 'iOS (iPhone)';
  else if (/iPad/i.test(ua)) os = 'iPadOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let deviceType: 'desktop' | 'mobile' | 'tablet' = 'desktop';
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) {
    deviceType = 'tablet';
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) {
    deviceType = 'mobile';
  }

  const deviceName =
    browser !== 'Unknown' && os !== 'Unknown'
      ? `${browser} trên ${os}`
      : browser !== 'Unknown'
      ? browser
      : os !== 'Unknown'
      ? os
      : 'Trình duyệt Web';

  return {
    deviceId: getOrCreateDeviceId(),
    deviceName,
    deviceType,
    browser,
    os,
  };
}

// Register new user
export async function register(username: string, password: string): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await trackedFetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, deviceInfo: collectDeviceInfo() }),
    });

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Registration failed' };
    }

    const authData = data as AuthResponse;
    // Always start a newly registered account with a completely clean local state
    // so previous user's notebooks/progress never leak into the new user's account
    cancelPendingAutoSync();
    clearLocalData({ keepLanguage: true, silent: true });
    localStorage.setItem(AUTH_TOKEN_KEY, authData.token);
    localStorage.setItem(USER_KEY, JSON.stringify(authData.user));
    localStorage.setItem(DATA_OWNER_KEY, authData.user.id);
    localStorage.removeItem(LAST_SYNC_KEY);
    dispatchAllDataUpdatedEvents();

    return { success: true };
  } catch (error) {
    console.error('Register error:', error);
    return { success: false, error: 'Network error' };
  }
}

// Login user
export async function login(
  username: string,
  password: string,
  options?: { forceLogin?: boolean; evictSessionIds?: string[] }
): Promise<LoginResult> {
  try {
    const response = await trackedFetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        password,
        deviceInfo: collectDeviceInfo(),
        checkDeviceLimit: true,
        forceLogin: Boolean(options?.forceLogin),
        ...(Array.isArray(options?.evictSessionIds) && options.evictSessionIds.length > 0
          ? { evictSessionIds: options.evictSessionIds }
          : {}),
      }),
    });

    const data = await response.json();

    if (data?.requiresDeviceConfirm) {
      const maxDevices = Number(data.maxDevices) || 3;
      const activeDevices = Array.isArray(data.activeDevices) ? data.activeDevices : [];
      return {
        success: false,
        requiresDeviceConfirm: true,
        deviceWarning: {
          maxDevices,
          activeCount: Number(data.activeCount) || activeDevices.length || maxDevices,
          oldestDevice: data.oldestDevice || null,
          activeDevices,
          message:
            data.message ||
            `Tài khoản đã đăng nhập đủ ${maxDevices} thiết bị. Nếu tiếp tục đăng nhập, thiết bị cũ nhất sẽ tự động bị đăng xuất.`,
        },
      };
    }

    if (!response.ok) {
      return { success: false, error: data.error || 'Login failed' };
    }

    const authData = data as AuthResponse;
    // Clear any previous user's local data before binding the new session
    cancelPendingAutoSync();
    clearLocalData({ keepLanguage: true, silent: true });
    localStorage.setItem(AUTH_TOKEN_KEY, authData.token);
    localStorage.setItem(USER_KEY, JSON.stringify(authData.user));
    localStorage.setItem(DATA_OWNER_KEY, authData.user.id);
    localStorage.removeItem(LAST_SYNC_KEY);

    return { success: true };
  } catch (error) {
    console.error('Login error:', error);
    return { success: false, error: 'Network error' };
  }
}

// Fetch active device sessions for the currently authenticated user (max 3 devices)
export async function getActiveSessions(): Promise<{
  success: boolean;
  maxDevices: number;
  sessions: ActiveDeviceSession[];
  error?: string;
}> {
  const token = getAuthToken();
  if (!token) {
    return { success: false, maxDevices: 3, sessions: [], error: 'Not authenticated' };
  }

  try {
    const response = await trackedFetch(`${API_URL}/api/auth/sessions`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      return {
        success: false,
        maxDevices: 3,
        sessions: [],
        error: data.error || 'Không thể tải danh sách thiết bị.',
      };
    }
    return {
      success: true,
      maxDevices: Number(data.maxDevices) || 3,
      sessions: Array.isArray(data.sessions) ? data.sessions : [],
    };
  } catch (error) {
    console.error('Get active sessions error:', error);
    return { success: false, maxDevices: 3, sessions: [], error: 'Lỗi kết nối máy chủ.' };
  }
}

// Revoke a specific active device session for the currently authenticated user
export async function revokeDeviceSession(sessionId: string): Promise<{
  success: boolean;
  revokedCurrent?: boolean;
  error?: string;
}> {
  const token = getAuthToken();
  if (!token) return { success: false, error: 'Not authenticated' };

  try {
    const response = await trackedFetch(
      `${API_URL}/api/auth/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const data = await response.json();
    if (!response.ok || !data.success) {
      return { success: false, error: data.error || 'Không thể đăng xuất thiết bị.' };
    }
    return {
      success: true,
      revokedCurrent: !!data.revokedCurrent,
    };
  } catch (error) {
    console.error('Revoke session error:', error);
    return { success: false, error: 'Lỗi kết nối máy chủ.' };
  }
}

// Logout user
export function logout(): void {
  if (typeof window === 'undefined') return;
  const token = getAuthToken();
  if (token) {
    // Notify server to clear active single-device session (best-effort)
    fetch(`${API_URL}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      keepalive: true,
    }).catch(() => {});
  }
  cancelPendingAutoSync();
  localStorage.removeItem(AUTH_TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(LAST_SYNC_KEY);
  localStorage.removeItem(DATA_OWNER_KEY);
  // Clear user-specific local data so the next account on this browser never sees old user data
  clearLocalData({ keepLanguage: true });
}

// Validate token & session with backend on initial load
export async function validateSession(): Promise<{ valid: boolean; user?: User; reason?: string }> {
  const token = getAuthToken();
  if (!token) return { valid: false };

  try {
    const response = await fetch(`${API_URL}/api/auth/verify`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });

    if (response.ok) {
      const data = await response.json();
      if (data.user) {
        localStorage.setItem(USER_KEY, JSON.stringify(data.user));
        return { valid: true, user: data.user };
      }
    }

    let customMessage: string | undefined;
    try {
      const errData = await response.json();
      if (errData?.code === 'SESSION_REVOKED' || errData?.code === 'ACCOUNT_LOCKED') {
        customMessage = errData.error;
      }
    } catch {}

    // Invalid token, expired, locked, or logged in on another device -> clear local stale auth
    handleSessionExpired(customMessage);
    return { valid: false, reason: customMessage };
  } catch (error) {
    console.error('Validate session network error:', error);
    // Offline mode: keep local cached user if present
    const localUser = getUser();
    if (localUser) {
      return { valid: true, user: localUser };
    }
    return { valid: false };
  }
}

// Verify token is still valid
export async function verifyToken(): Promise<boolean> {
  const { valid } = await validateSession();
  return valid;
}

// Update user profile (displayName, email, avatarUrl, bio)
export async function updateUserProfile(
  payload: UpdateProfilePayload
): Promise<{ success: boolean; user?: User; message?: string; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: false, error: 'Chưa đăng nhập.' };

  try {
    const response = await trackedFetch(`${API_URL}/api/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        success: false,
        error: data?.error || 'Không thể cập nhật hồ sơ. Vui lòng thử lại.',
      };
    }

    if (data?.user && typeof window !== 'undefined') {
      localStorage.setItem(USER_KEY, JSON.stringify(data.user));
      window.dispatchEvent(new Event('auth-state-changed'));
    }

    return {
      success: true,
      user: data?.user,
      message: data?.message || 'Cập nhật hồ sơ thành công!',
    };
  } catch (error) {
    console.error('Update profile error:', error);
    return { success: false, error: 'Lỗi kết nối mạng khi cập nhật hồ sơ.' };
  }
}

// Check if localStorage has any app data
export function detectLocalData(): boolean {
  if (typeof window === 'undefined') return false;
  
  const keys = Object.values(StorageKeys);
  for (const key of keys) {
    const data = localStorage.getItem(key);
    if (data && data !== 'null' && data !== '{}' && data !== '[]') {
      return true;
    }
  }
  return false;
}

// Check if user has data on server
export async function hasServerData(): Promise<{ hasData: boolean; lastSyncAt: string | null }> {
  const token = getAuthToken();
  if (!token) return { hasData: false, lastSyncAt: null };

  try {
    const response = await trackedFetch(`${API_URL}/api/sync/status`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });

    if (!response.ok) {
      throw new Error('Failed to check server status');
    }

    const data = await response.json() as SyncStatusResponse;
    return { hasData: data.hasData, lastSyncAt: data.lastSyncAt };
  } catch (error) {
    console.error('Check server data error:', error);
    return { hasData: false, lastSyncAt: null };
  }
}

// Per-key hash tracking for deduplicating redundant sync uploads
const DELETED_KEY_SENTINEL = '__DELETED__';
let lastUploadedDataHash: string | null = null;
const lastSyncedKeyHashes = new Map<string, string>();

function collectAllSyncableKeys(): Set<string> {
  const keySet = new Set<string>(Object.values(StorageKeys));
  keySet.delete(StorageKeys.LESSONS);
  keySet.delete(StorageKeys.EXAM_PROGRESS_PREFIX);

  if (typeof window !== 'undefined') {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('flashcash-') || k.startsWith('dland_') || k.startsWith('dland'))) {
        if (!isExcludedFromUserSync(k)) {
          keySet.add(k);
        }
      }
    }
  }
  return keySet;
}

function parseStorageValue(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function seedSyncedKeyHashesFromLocalStorage(): void {
  if (typeof window === 'undefined') return;
  lastSyncedKeyHashes.clear();
  const keySet = collectAllSyncableKeys();
  for (const key of keySet) {
    if (isExcludedFromUserSync(key)) continue;
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const parsed = parseStorageValue(raw);
      lastSyncedKeyHashes.set(key, JSON.stringify(parsed));
    }
  }
}

export function invalidateSyncHash(): void {
  lastUploadedDataHash = null;
  lastSyncedKeyHashes.clear();
}

// Upload local data to server
export async function uploadToServer(skipBackup: boolean = false): Promise<{ success: boolean; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: false, error: 'Not authenticated' };

  try {
    // Collect all localStorage data (defined keys + all dynamic app keys)
    const data: Record<string, any> = {};
    const keySet = new Set<string>(Object.values(StorageKeys));
    keySet.delete(StorageKeys.LESSONS); // Obsolete key

    if (typeof window !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('flashcash-') || k.startsWith('dland_') || k.startsWith('dland'))) {
          if (!isExcludedFromUserSync(k)) {
            keySet.add(k);
          }
        }
      }
    }

    for (const key of keySet) {
      const value = localStorage.getItem(key);
      if (value !== null) {
        try {
          data[key] = JSON.parse(value);
        } catch {
          data[key] = value;
        }
      }
    }

    // Deduplicate auto-sync requests: if data hasn't changed, skip sending HTTP request
    const currentDataHash = JSON.stringify(data);
    if (skipBackup && lastUploadedDataHash === currentDataHash) {
      markLocalInSyncWithServer();
      return { success: true };
    }

    const url = skipBackup ? `${API_URL}/api/sync/upload?skipBackup=true` : `${API_URL}/api/sync/upload`;
    const response = await trackedFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ data }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return { success: false, error: errorData.error || 'Upload failed' };
    }

    const result = await response.json();
    lastUploadedDataHash = currentDataHash;
    seedSyncedKeyHashesFromLocalStorage();
    markLocalInSyncWithServer();
    localStorage.setItem(LAST_SYNC_KEY, result.timestamp || new Date().toISOString());

    return { success: true };
  } catch (error) {
    console.error('Upload error:', error);
    return { success: false, error: 'Network error' };
  }
}

// Migrate/Push all localStorage data to database immediately
export async function migrateAllLocalStorageToDatabase(): Promise<{
  success: boolean;
  totalKeys: number;
  message?: string;
  error?: string;
}> {
  const token = getAuthToken();
  if (!token) return { success: false, totalKeys: 0, error: 'Bạn cần đăng nhập để chuyển dữ liệu lên database' };

  try {
    const data: Record<string, any> = {};
    const keySet = new Set<string>(Object.values(StorageKeys));

    if (typeof window !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('flashcash-') || k.startsWith('dland_') || k.startsWith('dland'))) {
          if (!isExcludedFromUserSync(k)) {
            keySet.add(k);
          }
        }
      }
    }

    for (const key of keySet) {
      const value = localStorage.getItem(key);
      if (value !== null) {
        try {
          data[key] = JSON.parse(value);
        } catch {
          data[key] = value;
        }
      }
    }

    const totalKeys = Object.keys(data).length;
    if (totalKeys === 0) {
      return { success: true, totalKeys: 0, message: 'LocalStorage hiện tại không có dữ liệu để đồng bộ' };
    }

    const response = await trackedFetch(`${API_URL}/api/sync/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ data }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return { success: false, totalKeys, error: errorData.error || 'Lỗi khi đẩy dữ liệu lên database' };
    }

    const result = await response.json();
    seedSyncedKeyHashesFromLocalStorage();
    markLocalInSyncWithServer();
    localStorage.setItem(LAST_SYNC_KEY, result.timestamp || new Date().toISOString());

    return {
      success: true,
      totalKeys,
      message: `Đã chuyển toàn bộ ${totalKeys} nhóm dữ liệu từ LocalStorage lên Database thành công!`,
    };
  } catch (error: any) {
    console.error('Migrate all localStorage to database error:', error);
    return { success: false, totalKeys: 0, error: error?.message || 'Lỗi kết nối mạng khi tải lên database' };
  }
}

// Download data from server (replaces local user data with authenticated user's cloud state)
export async function downloadFromServer(): Promise<{ success: boolean; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: false, error: 'Not authenticated' };

  try {
    const response = await trackedFetch(`${API_URL}/api/sync/data`, {
      headers: { 'Authorization': `Bearer ${token}` },
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return { success: false, error: errorData.error || 'Download failed' };
    }

    const result = await response.json() as DataResponse;
    const serverData = result.data || {};

    // Always wipe previous user's local data before applying this user's server data
    // so accounts sharing a browser never leak data into each other
    clearLocalData({ keepLanguage: true, silent: true });

    for (const [key, value] of Object.entries(serverData)) {
      if (isExcludedFromUserSync(key)) {
        if (key === 'flashcash-lessons' || key === StorageKeys.LESSONS) {
          localStorage.removeItem(key);
        }
        continue;
      }
      if (value === null || value === undefined) {
        localStorage.removeItem(key);
        continue;
      }
      if (typeof value === 'string') {
        localStorage.setItem(key, value);
      } else {
        localStorage.setItem(key, JSON.stringify(value));
      }

      // Keep target language cookie synchronized with user's cloud preference
      if (key === StorageKeys.TARGET_LANGUAGE && typeof window !== 'undefined') {
        const langVal = typeof value === 'string' ? value.replace(/^"|"$/g, '') : String(value);
        if (langVal) {
          document.cookie = `${StorageKeys.TARGET_LANGUAGE}=${encodeURIComponent(langVal)}; path=/; max-age=31536000; SameSite=Lax`;
        }
      }
    }

    // If the user has configured a primary learning language, automatically open it after sync/login
    const rawPrimaryLang = serverData[StorageKeys.PRIMARY_LANGUAGE];
    if (rawPrimaryLang && typeof window !== 'undefined') {
      const primaryLangVal = typeof rawPrimaryLang === 'string'
        ? rawPrimaryLang.replace(/^"|"$/g, '').trim()
        : String(rawPrimaryLang).trim();
      if (primaryLangVal) {
        localStorage.setItem(StorageKeys.TARGET_LANGUAGE, JSON.stringify(primaryLangVal));
        document.cookie = `${StorageKeys.TARGET_LANGUAGE}=${encodeURIComponent(primaryLangVal)}; path=/; max-age=31536000; SameSite=Lax`;
      }
    }

    localStorage.setItem(LAST_SYNC_KEY, result.timestamp || new Date().toISOString());
    const currentUser = getUser();
    if (currentUser?.id) {
      localStorage.setItem(DATA_OWNER_KEY, currentUser.id);
    }

    // Seed per-key sync hashes so subsequent autoSync calls only upload keys that actually changed
    seedSyncedKeyHashesFromLocalStorage();

    // localStorage now mirrors the server: section hooks can skip their own reloads
    markLocalInSyncWithServer();

    // Notify all listeners
    dispatchAllDataUpdatedEvents();

    return { success: true };
  } catch (error) {
    console.error('Download error:', error);
    return { success: false, error: 'Network error' };
  }
}

// Clear all user-specific app data from localStorage (keep auth tokens & global admin caches)
export function clearLocalData(options?: { keepLanguage?: boolean; silent?: boolean }): void {
  if (typeof window === 'undefined') return;
  cancelPendingAutoSync();
  invalidateSyncHash();
  invalidateServerReadCache();

  const keepLanguage = options?.keepLanguage ?? false;
  const keysToRemove = new Set<string>(Object.values(StorageKeys));

  // Also collect all dynamic user-scoped keys (exam progress, shadowing, AI verbs, lesson activities, etc.)
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k) continue;
    if (k === AUTH_TOKEN_KEY || k === USER_KEY || k === LAST_SYNC_KEY || k === DATA_OWNER_KEY) continue;
    if (GLOBAL_CACHE_KEYS.has(k)) continue;
    if (keepLanguage && k === StorageKeys.TARGET_LANGUAGE) continue;
    if (
      k.startsWith('flashcash-') ||
      k.startsWith('dland_') ||
      k.startsWith('dland') ||
      k.startsWith('activities-lesson-')
    ) {
      keysToRemove.add(k);
    }
  }

  if (keepLanguage) {
    keysToRemove.delete(StorageKeys.TARGET_LANGUAGE);
  }
  keysToRemove.delete(StorageKeys.EXAM_PROGRESS_PREFIX);

  for (const key of keysToRemove) {
    if (key !== AUTH_TOKEN_KEY && key !== USER_KEY && key !== LAST_SYNC_KEY && key !== DATA_OWNER_KEY && !GLOBAL_CACHE_KEYS.has(key)) {
      localStorage.removeItem(key);
    }
  }

  // Clear all sessionStorage data as well
  try {
    sessionStorage.clear();
  } catch {
    // ignore storage errors
  }

  if (!options?.silent) {
    dispatchAllDataUpdatedEvents();
  }
}

// Get last sync timestamp
export function getLastSyncAt(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(LAST_SYNC_KEY);
}

// Check if sync is needed (> 24 hours since last sync)
export function needsSync(): boolean {
  const lastSync = getLastSyncAt();
  if (!lastSync) return true;

  const lastSyncTime = new Date(lastSync).getTime();
  const now = Date.now();
  const hoursSinceSync = (now - lastSyncTime) / (1000 * 60 * 60);

  return hoursSinceSync > 24;
}

// Change password
export async function changePassword(currentPassword: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: false, error: 'Not authenticated' };

  try {
    const response = await trackedFetch(`${API_URL}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });

    const data = await response.json();

    if (!response.ok) {
      return { success: false, error: data.error || 'Failed to change password' };
    }

    return { success: true };
  } catch (error) {
    console.error('Change password error:', error);
    return { success: false, error: 'Network error' };
  }
}

function normalizeSyncKeys(keys?: string | string[]): string[] {
  if (!keys) return [];
  const list = Array.isArray(keys) ? keys : [keys];
  return list.filter((k) => Boolean(k) && !isExcludedFromUserSync(k));
}

function buildDirtyAutoSyncPayload(
  specificKeys?: string[],
  includeFullDiff: boolean = false
): { data: Record<string, any>; nextHashes: Map<string, string>; hasChanges: boolean } {
  const data: Record<string, any> = {};
  const nextHashes = new Map<string, string>();
  if (typeof window === 'undefined') {
    return { data, nextHashes, hasChanges: false };
  }

  const explicitSet = new Set<string>(specificKeys || []);
  const candidateKeys = includeFullDiff ? collectAllSyncableKeys() : explicitSet;

  for (const key of candidateKeys) {
    if (isExcludedFromUserSync(key)) continue;

    const raw = localStorage.getItem(key);
    if (raw === null) {
      // Only propagate explicit key removal (e.g., clearing primary language)
      if (explicitSet.has(key) && lastSyncedKeyHashes.get(key) !== DELETED_KEY_SENTINEL) {
        data[key] = null;
        nextHashes.set(key, DELETED_KEY_SENTINEL);
      }
      continue;
    }

    const parsed = parseStorageValue(raw);
    const serialized = JSON.stringify(parsed);
    if (lastSyncedKeyHashes.get(key) === serialized) {
      continue;
    }

    data[key] = parsed;
    nextHashes.set(key, serialized);
  }

  return { data, nextHashes, hasChanges: Object.keys(data).length > 0 };
}

// Dedicated auto-sync to server endpoint (/api/sync/auto)
// When `keys` is provided, only those changed keys are sent.
// When `keys` is omitted, only keys whose value changed since the last sync are sent.
export async function autoSyncToServer(
  keys?: string | string[]
): Promise<{ success: boolean; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: false, error: 'Not authenticated' };

  try {
    const normalizedKeys = normalizeSyncKeys(keys);
    const includeFullDiff = keys === undefined;
    if (!includeFullDiff && normalizedKeys.length === 0) {
      return { success: true };
    }

    const { data, nextHashes, hasChanges } = buildDirtyAutoSyncPayload(
      normalizedKeys,
      includeFullDiff
    );

    if (!hasChanges) {
      markLocalInSyncWithServer();
      return { success: true };
    }

    const response = await trackedFetch(`${API_URL}/api/sync/auto`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ data }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return { success: false, error: errorData.error || 'Auto sync failed' };
    }

    const result = await response.json();
    for (const [k, hash] of nextHashes.entries()) {
      lastSyncedKeyHashes.set(k, hash);
    }
    lastUploadedDataHash = null;
    markLocalInSyncWithServer();
    localStorage.setItem(LAST_SYNC_KEY, result.timestamp || new Date().toISOString());

    return { success: true };
  } catch (error) {
    console.error('Auto sync error:', error);
    return { success: false, error: 'Network error' };
  }
}

function scheduleDebouncedAutoSync(): void {
  if (autoSyncTimeout) {
    clearTimeout(autoSyncTimeout);
  }

  autoSyncTimeout = setTimeout(async () => {
    autoSyncTimeout = null;
    if (!checkAuthStatus()) {
      pendingDirtyKeys.clear();
      pendingFullDiffSync = false;
      return;
    }

    const shouldFullDiff = pendingFullDiffSync;
    const keysSnapshot = Array.from(pendingDirtyKeys);
    pendingDirtyKeys.clear();
    pendingFullDiffSync = false;

    if (!shouldFullDiff && keysSnapshot.length === 0) return;

    autoSyncInFlight = true;
    try {
      const result = await autoSyncToServer(shouldFullDiff ? undefined : keysSnapshot);
      if (!result.success && checkAuthStatus()) {
        // Re-queue failed keys so the next sync attempt retries them
        if (shouldFullDiff) {
          pendingFullDiffSync = true;
        } else {
          for (const k of keysSnapshot) pendingDirtyKeys.add(k);
        }
      }
    } catch (error) {
      console.error('Auto-sync error:', error);
      if (checkAuthStatus()) {
        if (shouldFullDiff) {
          pendingFullDiffSync = true;
        } else {
          for (const k of keysSnapshot) pendingDirtyKeys.add(k);
        }
      }
    } finally {
      autoSyncInFlight = false;
      // If new dirty keys arrived while the request was in flight, schedule another pass
      if ((pendingDirtyKeys.size > 0 || pendingFullDiffSync) && !autoSyncTimeout && checkAuthStatus()) {
        scheduleDebouncedAutoSync();
      }
    }
  }, 5000);
}

// Auto-sync helper - silently sync only the changed key(s) to server via /api/sync/auto
export async function autoSync(keys?: string | string[]): Promise<void> {
  if (!checkAuthStatus()) return;

  if (keys !== undefined) {
    const validKeys = normalizeSyncKeys(keys);
    if (validKeys.length === 0) return;
    for (const k of validKeys) {
      pendingDirtyKeys.add(k);
    }
  } else {
    pendingFullDiffSync = true;
  }

  scheduleDebouncedAutoSync();
}

// Immediately flush any pending dirty keys + optional extra keys (e.g. before window.location.reload)
export async function flushAutoSyncNow(
  extraKeys?: string | string[]
): Promise<{ success: boolean; error?: string }> {
  if (!checkAuthStatus()) return { success: false, error: 'Not authenticated' };

  if (extraKeys !== undefined) {
    for (const k of normalizeSyncKeys(extraKeys)) {
      pendingDirtyKeys.add(k);
    }
  }

  if (autoSyncTimeout) {
    clearTimeout(autoSyncTimeout);
    autoSyncTimeout = null;
  }

  const shouldFullDiff = pendingFullDiffSync;
  const keysSnapshot = Array.from(pendingDirtyKeys);
  pendingDirtyKeys.clear();
  pendingFullDiffSync = false;

  if (!shouldFullDiff && keysSnapshot.length === 0) {
    return { success: true };
  }

  autoSyncInFlight = true;
  try {
    return await autoSyncToServer(shouldFullDiff ? undefined : keysSnapshot);
  } finally {
    autoSyncInFlight = false;
  }
}

// Flush pending dirty keys with keepalive on page hide / tab close so 5s debounce changes are not lost
function flushPendingAutoSyncOnExit(): void {
  if (typeof window === 'undefined') return;
  if (!pendingFullDiffSync && pendingDirtyKeys.size === 0) return;

  const token = getAuthToken();
  if (!token) {
    cancelPendingAutoSync();
    return;
  }

  if (autoSyncTimeout) {
    clearTimeout(autoSyncTimeout);
    autoSyncTimeout = null;
  }

  const shouldFullDiff = pendingFullDiffSync;
  const keysSnapshot = Array.from(pendingDirtyKeys);
  pendingDirtyKeys.clear();
  pendingFullDiffSync = false;

  const { data, nextHashes, hasChanges } = buildDirtyAutoSyncPayload(
    keysSnapshot,
    shouldFullDiff
  );
  if (!hasChanges) return;

  // Optimistically record hashes to avoid duplicate flush between visibilitychange and pagehide
  for (const [k, hash] of nextHashes.entries()) {
    lastSyncedKeyHashes.set(k, hash);
  }

  try {
    fetch(`${API_URL}/api/sync/auto`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ data }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Ignore errors during page teardown
  }
}

let autoSyncLifecycleBound = false;
if (typeof window !== 'undefined' && !autoSyncLifecycleBound) {
  autoSyncLifecycleBound = true;
  window.addEventListener('pagehide', flushPendingAutoSyncOnExit);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPendingAutoSyncOnExit();
    }
  });
  window.addEventListener('streak-updated', () => {
    if (!checkAuthStatus()) return;
    // Persist streak immediately (at most once per day) so it is not lost in the 5s debounce window
    void autoSyncToServer(StorageKeys.STREAK).then((res) => {
      if (!res.success) {
        void autoSync(StorageKeys.STREAK);
      }
    });
  });
}


// Delete all backups for current user
export async function deleteAllBackups(): Promise<{ success: boolean; deletedCount: number; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: false, deletedCount: 0, error: 'Not authenticated' };

  try {
    const response = await trackedFetch(`${API_URL}/api/backup/all`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      return { success: false, deletedCount: 0, error: errorData.error || 'Delete failed' };
    }

    const data = await response.json();
    return { success: true, deletedCount: data.deletedCount };
  } catch (error) {
    console.error('Error deleting all backups:', error);
    return { success: false, deletedCount: 0, error: String(error) };
  }
}

// Backup history functions
export interface BackupHistoryItem {
  id: string;
  created_at: string;
  backup_type: string;
  data_keys: string[];
  note: string | null;
  data_size: string;
}

export interface BackupDetail {
  id: string;
  backup_data: Record<string, any>;
  created_at: string;
  backup_type: string;
  data_keys: string[];
  note: string | null;
}

// Create manual backup snapshot on server
export async function createManualBackup(note?: string): Promise<{ success: boolean; backup?: any; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: false, error: 'Not authenticated' };

  try {
    const backupData: Record<string, any> = {};
    const keys = Object.values(StorageKeys);
    
    for (const key of keys) {
      const value = localStorage.getItem(key);
      if (value) {
        try {
          backupData[key] = JSON.parse(value);
        } catch {
          backupData[key] = value;
        }
      }
    }

    const response = await trackedFetch(`${API_URL}/api/backup/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        backupData,
        note: note || `Bản sao lưu thủ công lúc ${new Date().toLocaleTimeString('vi-VN')} ${new Date().toLocaleDateString('vi-VN')}`,
      }),
    });

    if (!response.ok) {
      const err = await response.json();
      return { success: false, error: err.error || 'Failed to create backup' };
    }

    const data = await response.json();
    return { success: true, backup: data.backup };
  } catch (error) {
    console.error('Create manual backup error:', error);
    return { success: false, error: 'Network error' };
  }
}

// Get backup history list
export async function getBackupHistory(): Promise<BackupHistoryItem[]> {
  const token = getAuthToken();
  if (!token) throw new Error('Not authenticated');

  const response = await trackedFetch(`${API_URL}/api/backup/history`, {
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error('Failed to fetch backup history');
  }

  const data = await response.json();
  return data.backups || [];
}

// Get specific backup detail
export async function getBackupDetail(backupId: string): Promise<BackupDetail> {
  const token = getAuthToken();
  if (!token) throw new Error('Not authenticated');

  const response = await trackedFetch(`${API_URL}/api/backup/${backupId}`, {
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error('Failed to fetch backup detail');
  }

  const data = await response.json();
  return data.backup;
}

// Delete backup
export async function deleteBackup(backupId: string): Promise<void> {
  const token = getAuthToken();
  if (!token) throw new Error('Not authenticated');

  const response = await trackedFetch(`${API_URL}/api/backup/${backupId}`, {
    method: 'DELETE',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error('Failed to delete backup');
  }
}

// Restore from backup
export async function restoreFromBackup(backupId: string): Promise<void> {
  const token = getAuthToken();
  if (!token) throw new Error('Not authenticated');

  const response = await trackedFetch(`${API_URL}/api/backup/${backupId}/restore`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new Error('Failed to restore backup');
  }
  invalidateServerReadCache();
}

// Vocabulary duplicate check
export interface VocabDuplicate {
  notebookId: string;
  notebookName: string;
  vocab: {
    id: string;
    kanji?: string;
    hiragana?: string;
    meaning?: string;
    onyomi?: string;
    phonetic?: string;
  };
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  duplicates: VocabDuplicate[];
}

// Check if vocabulary is duplicate in server data
export async function checkVocabDuplicate(
  kanji?: string,
  hiragana?: string,
  notebookId?: string
): Promise<DuplicateCheckResult> {
  const token = getAuthToken();
  if (!token) {
    // If not authenticated, can't check server-side
    return { isDuplicate: false, duplicates: [] };
  }

  try {
    const response = await trackedFetch(`${API_URL}/api/vocab/check-duplicate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ kanji, hiragana, notebookId }),
    });

    if (!response.ok) {
      throw new Error('Failed to check duplicate');
    }

    return await response.json();
  } catch (error) {
    console.error('Check duplicate error:', error);
    return { isDuplicate: false, duplicates: [] };
  }
}

// Upload a single vocabulary item to the server
export async function uploadSingleVocab(
  notebookId: string,
  vocab: Omit<Vocabulary, 'id'> & { id?: string }
): Promise<{ success: boolean; vocab?: any; error?: string }> {
  const token = getAuthToken();
  if (!token) {
    // If not authenticated, return success so local addition proceeds
    return { success: true };
  }

  try {
    const response = await fetch(`${API_URL}/api/vocab/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ ...vocab, notebookId }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { 
        success: false, 
        error: data.error || `Lỗi máy chủ (${response.status}: ${response.statusText})` 
      };
    }
    clearServerReadCache();

    return { success: true, vocab: data.vocab };
  } catch (error) {
    console.error('Upload single vocab error:', error);
    return { success: false, error: 'Không thể kết nối máy chủ' };
  }
}

// Delete a vocabulary item on the server (delta – no full sync needed)
export async function deleteVocabOnServer(
  notebookId: string,
  vocabId: string
): Promise<{ success: boolean; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: true }; // Not logged in → local-only is fine

  try {
    const response = await fetch(`${API_URL}/api/vocab/${vocabId}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ notebookId }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { success: false, error: data.error || `Lỗi máy chủ (${response.status})` };
    }
    clearServerReadCache();
    return { success: true };
  } catch (error) {
    console.error('Delete vocab on server error:', error);
    return { success: false, error: 'Không thể kết nối máy chủ' };
  }
}

// Patch (update) a vocabulary item on the server (delta – used for favorite, edit)
export async function patchVocabOnServer(
  notebookId: string,
  vocabId: string,
  patch: Partial<Omit<Vocabulary, 'id'>>
): Promise<{ success: boolean; vocab?: any; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: true }; // Not logged in → local-only is fine

  try {
    const response = await fetch(`${API_URL}/api/vocab/${vocabId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ notebookId, patch }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { success: false, error: data.error || `Lỗi máy chủ (${response.status})` };
    }
    clearServerReadCache();
    return { success: true, vocab: data.vocab };
  } catch (error) {
    console.error('Patch vocab on server error:', error);
    return { success: false, error: 'Không thể kết nối máy chủ' };
  }
}

// Move vocabulary items between notebooks on the server
export async function moveVocabOnServer(
  vocabIds: string[],
  toNotebookId: string
): Promise<{ success: boolean; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: true }; // Not logged in -> local-only is fine

  try {
    const response = await fetch(`${API_URL}/api/vocab/move`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ vocabIds, toNotebookId }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { success: false, error: data.error || `Lỗi máy chủ (${response.status})` };
    }
    clearServerReadCache();
    return { success: true };
  } catch (error) {
    console.error('Move vocab on server error:', error);
    return { success: false, error: 'Không thể kết nối máy chủ' };
  }
}

// === Load individual sections from server ===
// All section loaders go through cachedServerRead (dedup + TTL cache + skip when local is in sync).
// They return null when the server was not queried or failed -> callers keep local data.

function extractArray(json: any, nestedKey: string): any[] {
  const raw = json?.data;
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw[nestedKey])) return raw[nestedKey];
  return [];
}

// Load notebooks from server (returns null on error/unauthenticated/skipped, array on success)
export async function loadNotebooksFromServer(): Promise<any[] | null> {
  return cachedServerRead('/api/data/notebooks', (json) => extractArray(json, 'notebooks'));
}

// Load curriculums from server (returns null on error/unauthenticated/skipped, array on success)
export async function loadCurriculumsFromServer(): Promise<any[] | null> {
  return cachedServerRead('/api/data/curriculums', (json) => extractArray(json, 'curriculums'));
}

// Load grammar collections from server (returns null on error/unauthenticated/skipped, array on success)
export async function loadGrammarCollectionsFromServer(): Promise<any[] | null> {
  return cachedServerRead('/api/data/grammar-collections', (json) => extractArray(json, 'collections'));
}

// Load progress data from server (vocabulary + grammar + kanji + exercise share ONE request)
export async function loadProgressFromServer(): Promise<{ vocabulary?: Record<string, any>; grammar?: Record<string, any>; kanji?: Record<string, any>; exercise?: Record<string, any> } | null> {
  return cachedServerRead('/api/data/progress', (json) => json?.data || null);
}

// Load settings from server
export async function loadSettingsFromServer(): Promise<Record<string, any>> {
  const result = await cachedServerRead('/api/data/settings', (json) => json?.data || {});
  return result || {};
}

// Load practice test history from server (null = not queried / failed -> keep local)
export async function loadPracticeHistoryFromServer(): Promise<any[] | null> {
  return cachedServerRead('/api/data/practice-history', (json) => (Array.isArray(json?.data) ? json.data : []));
}

// Load curriculum completed lessons history from server (null = not queried / failed -> keep local)
export async function loadCurriculumHistoryFromServer(): Promise<any[] | null> {
  return cachedServerRead('/api/data/curriculum-history', (json) => (Array.isArray(json?.data) ? json.data : []));
}

// Load Mazii quick lookup history from server (null = not queried / failed -> keep local)
export async function loadMaziiHistoryFromServer(): Promise<any[] | null> {
  return cachedServerRead('/api/data/mazii-history', (json) => (Array.isArray(json?.data) ? json.data : []));
}

// Load Monster Shooter game history from server (null = not queried / failed -> keep local)
export async function loadMonsterShooterHistoryFromServer(): Promise<any[] | null> {
  return cachedServerRead('/api/data/monster-shooter-history', (json) => (Array.isArray(json?.data) ? json.data : []));
}

// Save a finished Monster Shooter run directly to PostgreSQL
export async function saveMonsterShooterRunToServer(
  record: Record<string, unknown>
): Promise<{ success: boolean; data?: any[]; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: true };

  pendingDeltaWrites++;
  clearServerReadCache();
  try {
    const response = await fetch(`${API_URL}/api/data/monster-shooter-history`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({ record }),
    });
    if (response.status === 401) {
      handleSessionExpired();
      return { success: false, error: 'Phiên đăng nhập đã hết hạn' };
    }
    const json = await response.json().catch(() => ({}));
    if (!response.ok || !json.success) {
      return { success: false, error: json.error || 'Không thể lưu lịch sử Bắn Quái Vật' };
    }
    return { success: true, data: Array.isArray(json.data) ? json.data : undefined };
  } catch (error: any) {
    console.error('Save monster shooter run error:', error);
    return { success: false, error: error?.message || 'Lỗi kết nối máy chủ' };
  } finally {
    pendingDeltaWrites = Math.max(0, pendingDeltaWrites - 1);
  }
}


async function sendProgressDeltaPatch(
  endpointPath: string,
  itemId: string,
  patch: Record<string, unknown>
): Promise<{ success: boolean; error?: string }> {
  const token = getAuthToken();
  if (!token) return { success: true }; // Not logged in → local-only

  pendingDeltaWrites++;
  clearServerReadCache();
  try {
    const response = await fetch(
      `${API_URL}${endpointPath}/${encodeURIComponent(itemId)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'X-Silent-Loading': '1',
        },
        body: JSON.stringify(patch),
      }
    );

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) {
        if (data?.code === 'SESSION_REVOKED') {
          handleSessionExpired(data.error);
        } else {
          handleSessionExpired();
        }
      } else if (response.status === 403 && data?.code === 'ACCOUNT_LOCKED') {
        handleSessionExpired(data.error);
      }
      return { success: false, error: data.error || `Lỗi máy chủ (${response.status})` };
    }
    markLocalInSyncWithServer();
    return { success: true };
  } catch (error) {
    console.error(`Patch ${endpointPath} error:`, error);
    return { success: false, error: 'Không thể kết nối máy chủ' };
  } finally {
    pendingDeltaWrites = Math.max(0, pendingDeltaWrites - 1);
  }
}

// Delta-patch a single vocab's progress on server (learned / favorite)
export async function patchProgressOnServer(
  vocabId: string,
  patch: { learned?: boolean; learnedAt?: string | null; favorite?: boolean }
): Promise<{ success: boolean; error?: string }> {
  return sendProgressDeltaPatch('/api/data/progress', vocabId, patch);
}

// Delta-patch a single grammar point's progress on server
export async function patchGrammarProgressOnServer(
  grammarId: string,
  patch: {
    learned?: boolean;
    learnedAt?: string | null;
    favorite?: boolean;
    masteryLevel?: number;
    lastPracticedAt?: string | null;
  }
): Promise<{ success: boolean; error?: string }> {
  return sendProgressDeltaPatch('/api/data/grammar-progress', grammarId, patch);
}

// Delta-patch a single kanji's progress on server
export async function patchKanjiProgressOnServer(
  kanjiId: string,
  patch: { learned?: boolean; learnedAt?: string | null; favorite?: boolean }
): Promise<{ success: boolean; error?: string }> {
  return sendProgressDeltaPatch('/api/data/kanji-progress', kanjiId, patch);
}


// Reset all learning history & progress (Local + Cloud server sync)
export async function resetAllLearningProgress(): Promise<{ success: boolean; error?: string }> {
  if (typeof window === 'undefined') return { success: true };

  try {
    // 1. Reset all progress keys in localStorage to empty states
    localStorage.setItem(StorageKeys.PROGRESS, JSON.stringify({}));
    localStorage.setItem(StorageKeys.GRAMMAR_PROGRESS, JSON.stringify({}));
    localStorage.setItem(StorageKeys.KANJI_PROGRESS, JSON.stringify({}));
    localStorage.setItem(StorageKeys.EXERCISE_PROGRESS, JSON.stringify({}));
    localStorage.setItem(StorageKeys.CURRICULUM_HISTORY, JSON.stringify([]));
    localStorage.setItem(StorageKeys.PRACTICE_HISTORY, JSON.stringify([]));
    localStorage.setItem(StorageKeys.STREAK, JSON.stringify({ byLanguage: {}, currentStreak: 0, longestStreak: 0, lastStreakDate: '' }));
    localStorage.setItem(StorageKeys.KAIWA_PROGRESS, JSON.stringify([]));
    localStorage.removeItem('flashcash-curriculum-progress');
    localStorage.removeItem('flashcash-vocab-progress');
    localStorage.removeItem('flashcash-streak-data');
    // Remove legacy per-lesson exercise-passed keys
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('flashcash-exercise-passed-')) {
        localStorage.removeItem(k);
      }
    }

    // 2. If logged in, call dedicated server reset-progress API & upload state
    if (checkAuthStatus()) {
      try {
        const token = getAuthToken();
        if (token) {
          await trackedFetch(`${API_URL}/api/sync/reset-progress`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
          });
          clearServerReadCache();
        }
        await uploadToServer(true);
      } catch (serverErr) {
        console.warn('Server sync error during reset:', serverErr);
      }
    }

    // 3. Dispatch browser events for reactivity
    window.dispatchEvent(new CustomEvent('practice-history-updated'));
    window.dispatchEvent(new CustomEvent('progress-updated'));
    window.dispatchEvent(new CustomEvent('curriculum-history-updated'));
    window.dispatchEvent(new CustomEvent('storage'));

    return { success: true };
  } catch (err: any) {
    console.error('Reset all learning progress error:', err);
    return { success: false, error: err?.message || 'Lỗi khi reset tiến độ' };
  }
}

// Export FULL Database Dump (All local keys + cloud server state) for migrating to a new Database
export async function exportFullDatabase(): Promise<{ success: boolean; data?: any; error?: string }> {
  const token = getAuthToken();

  try {
    const data: Record<string, any> = {};
    const keySet = new Set<string>(Object.values(StorageKeys));

    if (typeof window !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('flashcash-') || k.startsWith('dland_') || k.startsWith('dland'))) {
          if (k !== AUTH_TOKEN_KEY && k !== USER_KEY && k !== LAST_SYNC_KEY) {
            keySet.add(k);
          }
        }
      }
    }

    for (const key of keySet) {
      const value = localStorage.getItem(key);
      if (value !== null) {
        try {
          data[key] = JSON.parse(value);
        } catch {
          data[key] = value;
        }
      }
    }

    // Try fetching remote backups & cloud data if logged in
    let remoteBackups: any[] = [];
    if (token) {
      try {
        const res = await trackedFetch(`${API_URL}/api/backup/history`, {
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (res.ok) {
          const bData = await res.json();
          remoteBackups = bData.backups || [];
        }
      } catch (err) {
        console.warn('Export full database - remote backup fetch warning:', err);
      }
    }

    const currentUser = getUser();
    const dump = {
      version: '2.0.0',
      type: 'FULL_DATABASE_DUMP',
      exportedAt: new Date().toISOString(),
      metadata: {
        app: 'Dland Flashcard Multilingual',
        exportedBy: currentUser?.username || 'Guest',
        totalDataKeys: Object.keys(data).length,
        totalBackups: remoteBackups.length,
      },
      data,
      remoteBackups,
    };

    return { success: true, data: dump };
  } catch (err: any) {
    console.error('Export full database error:', err);
    return { success: false, error: err?.message || 'Lỗi xuất database' };
  }
}

// Import FULL Database Dump to migrate/restore into local & cloud database
export async function importFullDatabase(
  jsonStr: string,
  mode: 'merge' | 'replace' = 'merge'
): Promise<{ success: boolean; message?: string; error?: string }> {
  try {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object') {
      return { success: false, error: 'File JSON không hợp lệ' };
    }

    let dumpData: Record<string, any> = {};

    if (parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)) {
      dumpData = parsed.data;
    } else if (parsed.userData && typeof parsed.userData === 'object' && !Array.isArray(parsed.userData)) {
      dumpData = parsed.userData;
    } else if (parsed.backup_data && typeof parsed.backup_data === 'object' && !Array.isArray(parsed.backup_data)) {
      dumpData = parsed.backup_data;
    } else if (parsed.backupData && typeof parsed.backupData === 'object' && !Array.isArray(parsed.backupData)) {
      dumpData = parsed.backupData;
    } else if (typeof parsed === 'object' && !Array.isArray(parsed)) {
      dumpData = parsed;
    }

    // Filter valid keys (exclude metadata header fields if raw object was parsed)
    const validEntries = Object.entries(dumpData).filter(([k]) => {
      return k !== 'version' && k !== 'type' && k !== 'exportedAt' && k !== 'metadata' && k !== 'remoteBackups' && k !== 'success';
    });

    if (validEntries.length === 0) {
      return { success: false, error: 'File JSON không chứa nhóm dữ liệu nào hợp lệ để khôi phục' };
    }

    if (mode === 'replace') {
      clearLocalData();
    }

    // Write keys to localStorage
    let importedCount = 0;
    for (const [key, value] of validEntries) {
      if (typeof value === 'string') {
        localStorage.setItem(key, value);
      } else {
        localStorage.setItem(key, JSON.stringify(value));
      }
      importedCount++;
    }

    // Synchronize to cloud database if logged in
    const token = getAuthToken();
    let cloudSynced = false;
    if (token) {
      try {
        const upRes = await uploadToServer(true);
        cloudSynced = upRes.success;
      } catch (e) {
        console.warn('Import full database - cloud sync warning:', e);
      }
    }

    // Fire all UI reactivity events
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('notebooks-updated'));
      window.dispatchEvent(new CustomEvent('practice-history-updated'));
      window.dispatchEvent(new CustomEvent('curriculum-updated'));
      window.dispatchEvent(new CustomEvent('curriculum-history-updated'));
      window.dispatchEvent(new CustomEvent('progress-updated'));
      window.dispatchEvent(new CustomEvent('settings-updated'));
      window.dispatchEvent(new CustomEvent('nav-menu-settings-changed'));
      window.dispatchEvent(new CustomEvent('language-changed'));
      window.dispatchEvent(new CustomEvent('exams-updated'));
      window.dispatchEvent(new CustomEvent('exam-results-updated'));
      window.dispatchEvent(new CustomEvent('storage'));
    }

    const modeText = mode === 'replace' ? 'Ghi đè 100%' : 'Gộp dữ liệu';
    const cloudText = cloudSynced ? ' và đã đồng bộ thành công lên Cloud Database!' : '.';

    return {
      success: true,
      message: `Đã phục hồi thành công ${importedCount} bảng dữ liệu (${modeText})${cloudText}`,
    };
  } catch (err: any) {
    console.error('Import full database error:', err);
    return { success: false, error: err?.message || 'File JSON không hợp lệ' };
  }
}

