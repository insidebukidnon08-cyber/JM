import { parseJsonResponse } from './firebase';

export interface LocalCustomerUser {
  uid: string;
  username: string;
  displayName: string;
  email: string;
  isLocalCustomer: true;
}

const LOCAL_TOKEN_KEY = 'jms_local_auth_token_v1';
const LOCAL_USER_KEY = 'jms_local_auth_user_v1';
const LOCAL_AUTH_EVENT = 'jms-local-auth-change';

// In-memory session fallback ensures account creation and uploads work
// reliably even when browser storage is blocked (e.g., iframes or private mode).
let memoryToken: string | null = null;
let memoryUser: LocalCustomerUser | null = null;

function safeReadStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage errors; in-memory session remains active
  }
}

function safeRemoveStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function normalizeLocalUser(raw: unknown): LocalCustomerUser | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<LocalCustomerUser>;
  if (!parsed.uid || !parsed.username) return null;
  return {
    uid: String(parsed.uid),
    username: String(parsed.username),
    displayName: String(parsed.displayName || parsed.username),
    email: String(parsed.email || ''),
    isLocalCustomer: true,
  };
}

function emitLocalAuthChange(): void {
  try {
    window.dispatchEvent(new CustomEvent(LOCAL_AUTH_EVENT));
  } catch {
    // ignore if window unavailable
  }
}

export function getLocalAuthToken(): string | null {
  if (memoryToken && memoryToken.startsWith('loc_')) {
    return memoryToken;
  }
  const stored = safeReadStorage(LOCAL_TOKEN_KEY);
  if (stored && stored.startsWith('loc_')) {
    memoryToken = stored;
    return stored;
  }
  return null;
}

export function getSavedLocalUser(): LocalCustomerUser | null {
  if (!getLocalAuthToken()) return null;
  if (memoryUser) return memoryUser;
  const raw = safeReadStorage(LOCAL_USER_KEY);
  if (!raw) return null;
  try {
    const normalized = normalizeLocalUser(JSON.parse(raw));
    if (normalized) {
      memoryUser = normalized;
      return normalized;
    }
  } catch {
    // ignore parse error
  }
  return null;
}

export function saveLocalAuthSession(token: string, user: LocalCustomerUser): void {
  const normalized = normalizeLocalUser(user);
  if (!token || !token.startsWith('loc_') || !normalized) return;
  memoryToken = token;
  memoryUser = normalized;
  safeWriteStorage(LOCAL_TOKEN_KEY, token);
  safeWriteStorage(LOCAL_USER_KEY, JSON.stringify(normalized));
  emitLocalAuthChange();
}

export function clearLocalAuthSession(): void {
  memoryToken = null;
  memoryUser = null;
  safeRemoveStorage(LOCAL_TOKEN_KEY);
  safeRemoveStorage(LOCAL_USER_KEY);
  emitLocalAuthChange();
}

export function subscribeLocalAuthChange(listener: () => void): () => void {
  window.addEventListener(LOCAL_AUTH_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(LOCAL_AUTH_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

function formatFriendlyAuthError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    const lower = err.message.toLowerCase();
    if (
      err.name === 'TypeError' ||
      lower.includes('failed to fetch') ||
      lower.includes('load failed') ||
      lower.includes('networkerror')
    ) {
      return 'Unable to reach the server. Please check your internet connection and try again.';
    }
    if (err.message.trim()) return err.message;
  }
  return fallback;
}

export async function loginWithUsernamePassword(
  username: string,
  password: string,
): Promise<LocalCustomerUser> {
  try {
    const resp = await fetch('/api/local-auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
    });
    const json = await parseJsonResponse<{
      error?: string;
      token?: string;
      user?: LocalCustomerUser;
    }>(resp, 'Unable to sign in right now. Please refresh the page and try again.');
    if (!resp.ok || !json?.token || !json?.user) {
      throw new Error(json?.error || 'Invalid username or password.');
    }
    saveLocalAuthSession(json.token, json.user);
    return json.user;
  } catch (err) {
    throw new Error(formatFriendlyAuthError(err, 'Invalid username or password.'));
  }
}

export async function registerWithUsernamePassword(params: {
  username: string;
  password: string;
  displayName?: string;
  email?: string;
}): Promise<LocalCustomerUser> {
  try {
    const resp = await fetch('/api/local-auth/register', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: params.username.trim(),
        password: params.password,
        displayName: (params.displayName || '').trim(),
        email: (params.email || '').trim(),
      }),
    });
    const json = await parseJsonResponse<{
      error?: string;
      token?: string;
      user?: LocalCustomerUser;
    }>(resp, 'Unable to create account right now. Please refresh the page and try again.');
    if (!resp.ok || !json?.token || !json?.user) {
      throw new Error(json?.error || 'Unable to create account.');
    }
    saveLocalAuthSession(json.token, json.user);
    return json.user;
  } catch (err) {
    throw new Error(formatFriendlyAuthError(err, 'Unable to create account.'));
  }
}

export async function verifyLocalSessionOnBoot(): Promise<LocalCustomerUser | null> {
  const token = getLocalAuthToken();
  if (!token) return null;
  try {
    const resp = await fetch('/api/local-auth/me', {
      credentials: 'same-origin',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resp.status === 401 || resp.status === 403) {
      clearLocalAuthSession();
      return null;
    }
    if (!resp.ok) {
      return getSavedLocalUser();
    }
    const json = await parseJsonResponse<{ user?: LocalCustomerUser }>(resp);
    if (!json?.user) {
      return getSavedLocalUser();
    }
    saveLocalAuthSession(token, json.user);
    return json.user;
  } catch {
    return getSavedLocalUser();
  }
}
