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

export function getLocalAuthToken(): string | null {
  try {
    const token = localStorage.getItem(LOCAL_TOKEN_KEY);
    return token && token.startsWith('loc_') ? token : null;
  } catch {
    return null;
  }
}

export function getSavedLocalUser(): LocalCustomerUser | null {
  try {
    if (!getLocalAuthToken()) return null;
    const raw = localStorage.getItem(LOCAL_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalCustomerUser>;
    if (!parsed.uid || !parsed.username) return null;
    return {
      uid: String(parsed.uid),
      username: String(parsed.username),
      displayName: String(parsed.displayName || parsed.username),
      email: String(parsed.email || ''),
      isLocalCustomer: true,
    };
  } catch {
    return null;
  }
}

export function saveLocalAuthSession(token: string, user: LocalCustomerUser): void {
  try {
    localStorage.setItem(LOCAL_TOKEN_KEY, token);
    localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(user));
    window.dispatchEvent(new CustomEvent(LOCAL_AUTH_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function clearLocalAuthSession(): void {
  try {
    localStorage.removeItem(LOCAL_TOKEN_KEY);
    localStorage.removeItem(LOCAL_USER_KEY);
    window.dispatchEvent(new CustomEvent(LOCAL_AUTH_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function subscribeLocalAuthChange(listener: () => void): () => void {
  window.addEventListener(LOCAL_AUTH_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(LOCAL_AUTH_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

export async function loginWithUsernamePassword(
  username: string,
  password: string,
): Promise<LocalCustomerUser> {
  const resp = await fetch('/api/local-auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: username.trim(), password }),
  });
  const json = (await resp.json().catch(() => ({}))) as {
    error?: string;
    token?: string;
    user?: LocalCustomerUser;
  };
  if (!resp.ok || !json.token || !json.user) {
    throw new Error(json.error || 'Invalid username or password.');
  }
  saveLocalAuthSession(json.token, json.user);
  return json.user;
}

export async function registerWithUsernamePassword(params: {
  username: string;
  password: string;
  displayName?: string;
  email?: string;
}): Promise<LocalCustomerUser> {
  const resp = await fetch('/api/local-auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: params.username.trim(),
      password: params.password,
      displayName: (params.displayName || '').trim(),
      email: (params.email || '').trim(),
    }),
  });
  const json = (await resp.json().catch(() => ({}))) as {
    error?: string;
    token?: string;
    user?: LocalCustomerUser;
  };
  if (!resp.ok || !json.token || !json.user) {
    throw new Error(json.error || 'Unable to create account.');
  }
  saveLocalAuthSession(json.token, json.user);
  return json.user;
}

export async function verifyLocalSessionOnBoot(): Promise<LocalCustomerUser | null> {
  const token = getLocalAuthToken();
  if (!token) return null;
  try {
    const resp = await fetch('/api/local-auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      clearLocalAuthSession();
      return null;
    }
    const json = (await resp.json()) as { user?: LocalCustomerUser };
    if (!json.user) {
      clearLocalAuthSession();
      return null;
    }
    saveLocalAuthSession(token, json.user);
    return json.user;
  } catch {
    return getSavedLocalUser();
  }
}
