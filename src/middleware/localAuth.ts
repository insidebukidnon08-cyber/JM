import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SECRET_FILE = path.resolve(DATA_DIR, 'local-auth-secret.json');
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface LocalTokenPayload {
  typ: 'local';
  uid: string;
  username: string;
  name: string;
  email: string;
  iat: number;
  exp: number;
}

function loadOrCreateLocalAuthSecret(): string {
  const fromEnv = process.env.LOCAL_AUTH_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 24) return fromEnv;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(SECRET_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SECRET_FILE, 'utf8')) as { secret?: string };
      if (parsed.secret && parsed.secret.length >= 32) {
        return parsed.secret;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(
      SECRET_FILE,
      JSON.stringify({ secret: generated, createdAt: new Date().toISOString() }, null, 2),
      'utf8',
    );
    return generated;
  } catch (err) {
    console.error('Failed to persist local auth secret, using ephemeral secret:', err);
    return crypto.randomBytes(32).toString('hex');
  }
}

const LOCAL_AUTH_SECRET = loadOrCreateLocalAuthSecret();

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(keyHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signBody(bodyB64: string): string {
  return crypto
    .createHmac('sha256', LOCAL_AUTH_SECRET)
    .update(bodyB64)
    .digest('base64url');
}

export function createLocalSessionToken(params: {
  uid: string;
  username: string;
  name: string;
  email: string;
}): string {
  const now = Date.now();
  const payload: LocalTokenPayload = {
    typ: 'local',
    uid: params.uid,
    username: params.username,
    name: params.name,
    email: params.email,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signBody(bodyB64);
  return `loc_${bodyB64}.${sig}`;
}

export function verifyLocalSessionToken(token: string): LocalTokenPayload | null {
  if (!token || !token.startsWith('loc_')) return null;
  const raw = token.slice(4);
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return null;
  const bodyB64 = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  if (!bodyB64 || !sig) return null;

  const expectedSig = signBody(bodyB64);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8')) as Partial<LocalTokenPayload>;
    if (
      parsed.typ !== 'local' ||
      typeof parsed.uid !== 'string' ||
      !parsed.uid.startsWith('local_') ||
      typeof parsed.username !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      typ: 'local',
      uid: parsed.uid,
      username: parsed.username,
      name: typeof parsed.name === 'string' ? parsed.name : parsed.username,
      email: typeof parsed.email === 'string' ? parsed.email : '',
      iat: typeof parsed.iat === 'number' ? parsed.iat : 0,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
