import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifyLocalSessionToken } from './localAuth.ts';

export const PRIMARY_ADMIN_EMAIL = 'mjay63510@gmail.com';
export const ADMIN_EMAILS = ['mjay63510@gmail.com', 'insidebukidnon08@gmail.com'] as const;

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return ADMIN_EMAILS.some((allowed) => allowed.toLowerCase() === normalized);
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  isLocalCustomer?: boolean;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  if (token.startsWith('loc_')) {
    const localPayload = verifyLocalSessionToken(token);
    if (!localPayload) {
      res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
      return;
    }
    req.isLocalCustomer = true;
    req.user = {
      uid: localPayload.uid,
      email: localPayload.email || undefined,
      name: localPayload.name || localPayload.username,
      email_verified: false,
    } as unknown as DecodedIdToken;
    next();
    return;
  }

  try {
    req.isLocalCustomer = false;
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid authentication token' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, () => {
    if (req.isLocalCustomer) {
      res.status(403).json({ error: 'Forbidden: Administrator access requires verified Google sign-in' });
      return;
    }
    const email = req.user?.email?.toLowerCase();
    const emailVerified = req.user?.email_verified === true;
    if (!emailVerified || !isAdminEmail(email)) {
      res.status(403).json({ error: 'Forbidden: Administrator access required' });
      return;
    }
    next();
  });
};
