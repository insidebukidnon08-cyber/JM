import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { requireAuth, requireAdmin, PRIMARY_ADMIN_EMAIL, isAdminEmail, type AuthRequest } from './src/middleware/auth.ts';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const LEDGER_FILE = path.resolve(DATA_DIR, 'paymongo-ledger.json');
const PROMOS_FILE = path.resolve(DATA_DIR, 'promotions.json');
const RESTRICTED_USERS_FILE = path.resolve(DATA_DIR, 'restricted-users.json');
const VERIFIED_FOLLOWERS_FILE = path.resolve(DATA_DIR, 'verified-fb-followers.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Ephemeral fallback webhook secret for server-hosted sandbox checkout simulation
const SANDBOX_WEBHOOK_SECRET =
  process.env.PAYMONGO_WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex');

interface PromotionRecord {
  id: string;
  name: string;
  code: string;
  description: string;
  discountAmount: number;
  minOrderAmount: number;
  maxDiscountAmount: number;
  freeOrderUnder20: boolean;
  oneTimePerCustomer: boolean;
  requiresFbFollow: boolean;
  active: boolean;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

interface PromoRedemptionRecord {
  id: string;
  promoId: string;
  promoCode: string;
  promoName: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  orderCode: string;
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  finalTotal: number;
  fbFollowConfirmed: boolean;
  fbVerificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  redeemedAt: string;
  verifiedBy?: string;
  verifiedAt?: string;
  adminNote?: string;
}

interface PromoStoreState {
  promotions: PromotionRecord[];
  redemptions: PromoRedemptionRecord[];
}

const DEFAULT_CHRISTMAS_PROMO: PromotionRecord = {
  id: 'promo-christmas-2026',
  name: "🎄 JM'S CHRISTMAS SPECIAL PROMO 🎁",
  code: 'JMCHRISTMAS20',
  description:
    'Follow JM’s Layout and Printing Services on Facebook and enter the promo code from our Facebook Page BIO to enjoy ₱20.00 OFF (or FREE on ₱1–₱19 orders)!',
  discountAmount: 20,
  minOrderAmount: 1,
  maxDiscountAmount: 20,
  freeOrderUnder20: true,
  oneTimePerCustomer: true,
  requiresFbFollow: true,
  active: true,
  expiresAt: '2026-12-30T23:59:59+08:00',
  createdAt: '2026-12-01T00:00:00+08:00',
  updatedAt: '2026-12-01T00:00:00+08:00',
};

function loadPromoStore(): PromoStoreState {
  try {
    if (fs.existsSync(PROMOS_FILE)) {
      const raw = fs.readFileSync(PROMOS_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PromoStoreState>;
      const promotions = Array.isArray(parsed.promotions) && parsed.promotions.length > 0
        ? parsed.promotions
        : [DEFAULT_CHRISTMAS_PROMO];
      const redemptions = Array.isArray(parsed.redemptions) ? parsed.redemptions : [];
      return { promotions, redemptions };
    }
  } catch (err) {
    console.error('Failed to read promotions store:', err);
  }
  const initial: PromoStoreState = {
    promotions: [DEFAULT_CHRISTMAS_PROMO],
    redemptions: [],
  };
  savePromoStore(initial);
  return initial;
}

function savePromoStore(state: PromoStoreState): void {
  try {
    fs.writeFileSync(PROMOS_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist promotions store:', err);
  }
}

const promoStore: PromoStoreState = loadPromoStore();

function isPromoExpired(promo: PromotionRecord): boolean {
  const expMs = new Date(promo.expiresAt).getTime();
  if (!Number.isFinite(expMs)) return true;
  return Date.now() > expMs;
}

function computeServerPromoCalculation(params: {
  promo: PromotionRecord;
  subtotal: number;
  deliveryFee: number;
}) {
  const subtotal = Math.max(0, Math.round(Number(params.subtotal || 0) * 100) / 100);
  const deliveryFee = Math.max(0, Math.round(Number(params.deliveryFee || 0) * 100) / 100);
  const promo = params.promo;

  const maxCap = promo.maxDiscountAmount > 0 ? promo.maxDiscountAmount : promo.discountAmount;
  let rawDiscount = 0;

  if (promo.freeOrderUnder20 && subtotal >= 1 && subtotal <= 19) {
    rawDiscount = Math.min(subtotal, maxCap > 0 ? maxCap : subtotal);
  } else {
    rawDiscount = Math.min(promo.discountAmount, maxCap, subtotal);
  }

  const discountAmount = Math.max(0, Math.round(rawDiscount * 100) / 100);
  const discountedSubtotal = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
  const finalTotal = Math.max(0, Math.round((discountedSubtotal + deliveryFee) * 100) / 100);

  return {
    subtotal,
    discountAmount,
    discountedSubtotal,
    deliveryFee,
    finalTotal,
  };
}

interface PaymongoTxnRecord {
  txnRef: string;
  orderId: string;
  orderCode: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  amountCentavos: number;
  amountPhp: number;
  status: 'PENDING' | 'PAID' | 'FAILED';
  mode: 'paymongo_live' | 'paymongo_sandbox';
  paymongoSessionId: string;
  paymongoPaymentId?: string;
  checkoutUrl: string;
  webhookVerified: boolean;
  createdAt: string;
  paidAt?: string;
  updatedAt: string;
}

interface WebhookLogEntry {
  eventId: string;
  eventType: string;
  orderCode?: string;
  txnRef?: string;
  signatureValid: boolean;
  processedAt: string;
}

interface LedgerState {
  transactions: Record<string, PaymongoTxnRecord>; // keyed by txnRef
  processedEventIds: string[];
  webhookLogs: WebhookLogEntry[];
}

function loadLedger(): LedgerState {
  try {
    if (fs.existsSync(LEDGER_FILE)) {
      const raw = fs.readFileSync(LEDGER_FILE, 'utf8');
      const parsed = JSON.parse(raw) as LedgerState;
      return {
        transactions: parsed.transactions || {},
        processedEventIds: parsed.processedEventIds || [],
        webhookLogs: parsed.webhookLogs || [],
      };
    }
  } catch (err) {
    console.error('Failed to read PayMongo ledger file:', err);
  }
  return { transactions: {}, processedEventIds: [], webhookLogs: [] };
}

function saveLedger(state: LedgerState): void {
  try {
    fs.writeFileSync(LEDGER_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist PayMongo ledger:', err);
  }
}

const ledger: LedgerState = loadLedger();

interface ServerRestrictedUser {
  userId: string;
  email?: string;
  reason: string;
  fbProofUrl?: string;
  active: boolean;
  updatedAt: string;
}

function loadRestrictedUsersStore(): Record<string, ServerRestrictedUser> {
  try {
    if (fs.existsSync(RESTRICTED_USERS_FILE)) {
      const raw = fs.readFileSync(RESTRICTED_USERS_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, ServerRestrictedUser>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    }
  } catch (err) {
    console.error('Failed to read restricted users store:', err);
  }
  return {};
}

function saveRestrictedUsersStore(store: Record<string, ServerRestrictedUser>): void {
  try {
    fs.writeFileSync(RESTRICTED_USERS_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist restricted users store:', err);
  }
}

const restrictedUsersStore: Record<string, ServerRestrictedUser> = loadRestrictedUsersStore();

interface ServerVerifiedFollower {
  userId: string;
  email?: string;
  file: {
    fileName: string;
    storedName: string;
    fileUrl: string;
    mimeType: string;
    fileSize: number;
  };
  detectedPageName?: string;
  reason: string;
  verifiedAt: string;
}

function loadVerifiedFollowersStore(): Record<string, ServerVerifiedFollower> {
  try {
    if (fs.existsSync(VERIFIED_FOLLOWERS_FILE)) {
      const raw = fs.readFileSync(VERIFIED_FOLLOWERS_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, ServerVerifiedFollower>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    }
  } catch (err) {
    console.error('Failed to read verified followers store:', err);
  }
  return {};
}

function saveVerifiedFollowersStore(store: Record<string, ServerVerifiedFollower>): void {
  try {
    fs.writeFileSync(VERIFIED_FOLLOWERS_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist verified followers store:', err);
  }
}

const verifiedFollowersStore: Record<string, ServerVerifiedFollower> = loadVerifiedFollowersStore();

function verifyPaymongoSignature(rawBody: Buffer, signatureHeader: string | undefined, secret: string): boolean {
  if (!signatureHeader || !secret) return false;
  const parts = signatureHeader.split(',').reduce<Record<string, string>>((acc, part) => {
    const [k, v] = part.split('=');
    if (k && v) acc[k.trim()] = v.trim();
    return acc;
  }, {});

  const timestamp = parts['t'];
  const testSig = parts['te'];
  const liveSig = parts['li'];
  if (!timestamp || (!testSig && !liveSig)) return false;

  // Reject stale signatures older than 10 minutes
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 600) {
    return false;
  }

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expectedHex = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');

  const candidate = liveSig || testSig;
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const candidateBuf = Buffer.from(candidate, 'utf8');
  if (expectedBuf.length !== candidateBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

function applyWebhookEvent(eventPayload: any, signatureValid: boolean): { ok: boolean; duplicate: boolean } {
  const eventData = eventPayload?.data;
  const eventId = String(eventData?.id || crypto.randomUUID());
  const eventType = String(eventData?.attributes?.type || '');

  // Prevent duplicate payment processing
  if (ledger.processedEventIds.includes(eventId)) {
    return { ok: true, duplicate: true };
  }

  const resourceData = eventData?.attributes?.data;
  const resourceAttrs = resourceData?.attributes || {};
  const metadata = resourceAttrs?.metadata || {};
  const sessionId = String(resourceData?.id || resourceAttrs?.checkout_session_id || '');
  const txnRefFromMeta = String(metadata?.txnRef || '');
  const orderCodeFromMeta = String(metadata?.orderCode || resourceAttrs?.reference_number || '');

  let matchedTxn: PaymongoTxnRecord | undefined = txnRefFromMeta
    ? ledger.transactions[txnRefFromMeta]
    : undefined;

  if (!matchedTxn && sessionId) {
    matchedTxn = Object.values(ledger.transactions).find(
      (t) => t.paymongoSessionId === sessionId,
    );
  }
  if (!matchedTxn && orderCodeFromMeta) {
    matchedTxn = Object.values(ledger.transactions).find(
      (t) => t.orderCode === orderCodeFromMeta && t.status === 'PENDING',
    );
  }

  const now = new Date().toISOString();

  if (matchedTxn) {
    if (eventType === 'checkout_session.payment.paid' || eventType === 'payment.paid') {
      if (matchedTxn.status !== 'PAID') {
        const payments = resourceAttrs?.payments;
        const firstPaymentId =
          Array.isArray(payments) && payments[0]?.id
            ? String(payments[0].id)
            : String(resourceData?.id || `pay_${crypto.randomBytes(6).toString('hex')}`);

        matchedTxn.status = 'PAID';
        matchedTxn.paymongoPaymentId = firstPaymentId;
        matchedTxn.webhookVerified = true;
        matchedTxn.paidAt = now;
        matchedTxn.updatedAt = now;
      }
    } else if (eventType === 'payment.failed') {
      if (matchedTxn.status === 'PENDING') {
        matchedTxn.status = 'FAILED';
        matchedTxn.webhookVerified = true;
        matchedTxn.updatedAt = now;
      }
    }
  }

  ledger.processedEventIds.push(eventId);
  if (ledger.processedEventIds.length > 500) {
    ledger.processedEventIds = ledger.processedEventIds.slice(-500);
  }

  ledger.webhookLogs.unshift({
    eventId,
    eventType,
    orderCode: matchedTxn?.orderCode || orderCodeFromMeta || undefined,
    txnRef: matchedTxn?.txnRef || txnRefFromMeta || undefined,
    signatureValid,
    processedAt: now,
  });
  if (ledger.webhookLogs.length > 200) {
    ledger.webhookLogs = ledger.webhookLogs.slice(0, 200);
  }

  saveLedger(ledger);
  return { ok: true, duplicate: false };
}

function getBaseUrl(req: express.Request): string {
  if (process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const DESIGN_ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.svg', '.ai', '.psd', '.doc', '.docx']);
const IMAGE_ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const RECEIPT_ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.pdf']);
const AUDIO_ALLOWED_EXTS = new Set(['.mp3', '.ogg', '.wav', '.m4a']);

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB max
  },
});

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // PayMongo Webhook endpoint MUST receive raw Buffer BEFORE express.json()
  app.post(
    '/api/paymongo/webhook',
    express.raw({ type: 'application/json', limit: '1mb' }),
    (req, res) => {
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(JSON.stringify(req.body || {}));
      const sigHeader = req.header('Paymongo-Signature') || req.header('paymongo-signature');
      const secret = process.env.PAYMONGO_WEBHOOK_SECRET || SANDBOX_WEBHOOK_SECRET;

      const valid = verifyPaymongoSignature(rawBody, sigHeader, secret);
      if (!valid) {
        res.status(401).json({ error: 'Invalid PayMongo webhook signature' });
        return;
      }

      try {
        const parsed = JSON.parse(rawBody.toString('utf8'));
        const result = applyWebhookEvent(parsed, true);
        res.status(200).json({ received: true, duplicate: result.duplicate });
      } catch (err) {
        console.error('Webhook payload parse error:', err);
        res.status(400).json({ error: 'Malformed webhook JSON payload' });
      }
    },
  );

  app.use(express.json({ limit: '2mb' }));

  // Public gateway capability status (no secrets exposed)
  app.get('/api/paymongo/config-status', (_req, res) => {
    res.json({
      liveConfigured: Boolean(process.env.PAYMONGO_SECRET_KEY),
      webhookSecretConfigured: Boolean(process.env.PAYMONGO_WEBHOOK_SECRET),
      adminPasscodeConfigured: Boolean(process.env.ADMIN_PORTAL_PASSCODE),
    });
  });

  // Admin secondary passcode verification (open to any signed-in authorized admin/staff)
  const passcodeAttempts = new Map<string, { count: number; resetAt: number }>();
  const PASSCODE_WINDOW_MS = 15 * 60 * 1000;
  const PASSCODE_MAX_ATTEMPTS = 5;

  app.post('/api/admin/verify-passcode', requireAuth, (req: AuthRequest, res) => {
    const expected = process.env.ADMIN_PORTAL_PASSCODE || '';
    if (!expected) {
      res.json({ verified: true, passcodeRequired: false });
      return;
    }

    const rateKey = `${req.user?.uid || 'anon'}:${req.ip || 'unknown'}`;
    const now = Date.now();
    const entry = passcodeAttempts.get(rateKey);
    if (entry && entry.resetAt > now && entry.count >= PASSCODE_MAX_ATTEMPTS) {
      res.status(429).json({
        error: 'Too many failed passcode attempts. Please wait 15 minutes and try again.',
      });
      return;
    }

    const provided = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(provided, 'utf8');
    const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!ok) {
      const nextCount = entry && entry.resetAt > now ? entry.count + 1 : 1;
      passcodeAttempts.set(rateKey, { count: nextCount, resetAt: now + PASSCODE_WINDOW_MS });
      res.status(403).json({ error: 'Invalid admin portal passcode' });
      return;
    }
    passcodeAttempts.delete(rateKey);
    res.json({ verified: true, passcodeRequired: true });
  });

  // Secure File Upload: Customer Design / Document
  app.post('/api/uploads/design', requireAuth, uploadMiddleware.single('file'), (req: AuthRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }
    const ext = path.extname(file.originalname).toLowerCase();
    if (!DESIGN_ALLOWED_EXTS.has(ext)) {
      res.status(400).json({
        error: 'Unsupported file type. Allowed: JPG, PNG, WEBP, PDF, SVG, AI, PSD, DOC, DOCX.',
      });
      return;
    }

    const storedName = `design_${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, storedName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path' });
      return;
    }

    fs.writeFileSync(targetPath, file.buffer);
    res.json({
      fileName: path.basename(file.originalname).slice(0, 180),
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: file.mimetype || 'application/octet-stream',
      fileSize: file.size,
    });
  });

  // Secure File Upload: Customer Payment Receipt (GCash / MariBank)
  app.post('/api/uploads/receipt', requireAuth, uploadMiddleware.single('file'), (req: AuthRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No payment receipt file uploaded' });
      return;
    }
    const ext = path.extname(file.originalname).toLowerCase();
    if (!RECEIPT_ALLOWED_EXTS.has(ext)) {
      res.status(400).json({
        error: 'Unsupported receipt file type. Only JPG, PNG, and PDF files are allowed.',
      });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'Receipt file must be 10MB or smaller.' });
      return;
    }

    const storedName = `receipt_${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, storedName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path' });
      return;
    }

    fs.writeFileSync(targetPath, file.buffer);
    res.json({
      fileName: path.basename(file.originalname).slice(0, 180),
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: file.mimetype || (ext === '.pdf' ? 'application/pdf' : 'image/png'),
      fileSize: file.size,
    });
  });

  // Secure File Upload: Customer Facebook Follow Proof Screenshot
  app.post('/api/uploads/fb-proof', requireAuth, uploadMiddleware.single('file'), (req: AuthRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No Facebook follow proof screenshot uploaded.' });
      return;
    }
    const ext = path.extname(file.originalname).toLowerCase();
    if (!IMAGE_ALLOWED_EXTS.has(ext)) {
      res.status(400).json({
        error: 'Unsupported screenshot format. Only JPG, PNG, and WEBP images are allowed.',
      });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'Screenshot image must be 10MB or smaller.' });
      return;
    }

    const storedName = `fbproof_${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, storedName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path' });
      return;
    }

    fs.writeFileSync(targetPath, file.buffer);
    res.json({
      fileName: path.basename(file.originalname).slice(0, 180),
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: file.mimetype || 'image/png',
      fileSize: file.size,
    });
  });

  // Check current user's one-time Facebook follow verification / restriction status
  app.get('/api/uploads/fb-follow-status', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const isCallerAdmin = isAdminEmail(req.user?.email);

    if (!isCallerAdmin && restrictedUsersStore[uid]?.active) {
      res.json({
        verified: false,
        banned: true,
        reason:
          restrictedUsersStore[uid].reason ||
          "Your account is restricted because your Facebook follow screenshot did not match JM's Layout and Printing Services.",
      });
      return;
    }

    const saved = verifiedFollowersStore[uid];
    if (saved && saved.file?.fileUrl) {
      res.json({
        verified: true,
        alreadyVerified: true,
        banned: false,
        isAdmin: isCallerAdmin,
        file: saved.file,
        detectedPageName: saved.detectedPageName,
        reason: saved.reason,
        verifiedAt: saved.verifiedAt,
      });
      return;
    }

    res.json({
      verified: false,
      alreadyVerified: false,
      banned: false,
      isAdmin: isCallerAdmin,
    });
  });

  // Admin-only: Allow an admin to reset their own test verification state
  app.post('/api/uploads/reset-fb-follow-test', requireAdmin, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    if (verifiedFollowersStore[uid]) {
      delete verifiedFollowersStore[uid];
      saveVerifiedFollowersStore(verifiedFollowersStore);
    }
    res.json({ reset: true });
  });

  // Automatic AI Verification + Upload: Customer Facebook Follow Proof Screenshot (Once Only Per Verified User)
  app.post(
    '/api/uploads/verify-fb-follow',
    requireAuth,
    uploadMiddleware.single('file'),
    async (req: AuthRequest, res) => {
      const uid = req.user!.uid;
      const isCallerAdmin = isAdminEmail(req.user?.email);

      if (!isCallerAdmin && restrictedUsersStore[uid]?.active) {
        res.status(403).json({
          verified: false,
          banned: true,
          shouldBan: true,
          reason:
            restrictedUsersStore[uid].reason ||
            "Your account is restricted because your Facebook follow screenshot did not match JM's Layout and Printing Services.",
        });
        return;
      }

      const existingVerified = verifiedFollowersStore[uid];
      if (existingVerified && existingVerified.file?.fileUrl) {
        res.json({
          verified: true,
          alreadyVerified: true,
          banned: false,
          shouldBan: false,
          file: existingVerified.file,
          analysis: {
            isFacebookScreenshot: true,
            matchesTargetPage: true,
            showsFollowingStatus: true,
            detectedPageName: existingVerified.detectedPageName || "JM's Layout and Printing Services",
            observedFollowButtonText: 'Following',
            approved: true,
            reason: existingVerified.reason,
          },
          verifiedAt: existingVerified.verifiedAt,
          reason:
            'Your Facebook follow check was already verified once for this account. No need to upload another screenshot.',
        });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a screenshot image to verify.' });
        return;
      }
      const ext = path.extname(file.originalname).toLowerCase();
      if (!IMAGE_ALLOWED_EXTS.has(ext)) {
        res.status(400).json({
          error: 'Unsupported screenshot format. Only JPG, PNG, and WEBP images are allowed.',
        });
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        res.status(400).json({ error: 'Screenshot image must be 10MB or smaller.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Automatic screenshot verification is currently unavailable because GEMINI_API_KEY is not configured.',
        });
        return;
      }

      const storedName = `fbproof_${crypto.randomUUID()}${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, storedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path' });
        return;
      }
      fs.writeFileSync(targetPath, file.buffer);

      const fileMeta = {
        fileName: path.basename(file.originalname).slice(0, 180),
        storedName,
        fileUrl: `/api/uploads/${storedName}`,
        mimeType:
          ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : ext === '.webp'
              ? 'image/webp'
              : 'image/png',
        fileSize: file.size,
      };

      const targetBusinessName = String(
        req.body?.businessName || "JM's Layout and Printing Services",
      ).slice(0, 120);
      const targetFbUrl = String(
        req.body?.facebookPageUrl || 'https://facebook.com/jmslayoutandprinting',
      ).slice(0, 240);

      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          store: false,
          generation_config: { thinking_level: 'low' },
          input: [
            {
              type: 'image',
              mime_type: fileMeta.mimeType,
              data: file.buffer.toString('base64'),
            },
            {
              type: 'text',
              text: [
                `You are an automated verification gate for ${targetBusinessName} (official Facebook Page: ${targetFbUrl}).`,
                'Inspect the uploaded screenshot carefully and determine if the customer is genuinely FOLLOWING this Facebook Page.',
                'Requirements to be APPROVED:',
                `1. isFacebookScreenshot: The image is clearly a real screenshot from the Facebook app or Facebook website showing a Facebook Page or profile header (not a random photo, meme, selfie, receipt, blank screen, or unrelated app).`,
                `2. matchesTargetPage: The Facebook Page shown clearly belongs to "${targetBusinessName}" (accept minor capitalization/punctuation differences such as "JM's Layout and Printing Services", "JMs Layout and Printing Services", "JM's Layout & Printing", or handle "jmslayoutandprinting"). Reject if it is any other page or personal account.`,
                `3. showsFollowingStatus: The screenshot visibly shows the user IS ALREADY FOLLOWING or LIKED the page (for example a "Following" button, "Followed", "Liked" + "Following", or checkmark indicating following). If it shows an unclicked blue "Follow" or "Like" button (meaning they have NOT followed yet), or if no follow status is visible, set showsFollowingStatus to false.`,
                'Set approved to true ONLY when ALL three (isFacebookScreenshot, matchesTargetPage, showsFollowingStatus) are true.',
                'Provide a clear 1-sentence reason explaining exactly what you observed in the screenshot.',
              ].join('\n'),
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                isFacebookScreenshot: { type: 'boolean' },
                matchesTargetPage: { type: 'boolean' },
                showsFollowingStatus: { type: 'boolean' },
                detectedPageName: { type: 'string' },
                observedFollowButtonText: { type: 'string' },
                approved: { type: 'boolean' },
                reason: { type: 'string' },
              },
              required: [
                'isFacebookScreenshot',
                'matchesTargetPage',
                'showsFollowingStatus',
                'detectedPageName',
                'observedFollowButtonText',
                'approved',
                'reason',
              ],
            },
          },
        });

        const rawText = (interaction.output_text || '').trim();
        const cleanedJson = rawText
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim() || '{}';
        let analysis: {
          isFacebookScreenshot?: boolean;
          matchesTargetPage?: boolean;
          showsFollowingStatus?: boolean;
          detectedPageName?: string;
          observedFollowButtonText?: string;
          approved?: boolean;
          reason?: string;
        };
        try {
          analysis = JSON.parse(cleanedJson);
        } catch {
          throw new Error('Verification service returned an unreadable response. Please try again.');
        }

        const verified = Boolean(
          analysis.approved &&
            analysis.isFacebookScreenshot &&
            analysis.matchesTargetPage &&
            analysis.showsFollowingStatus,
        );

        if (verified) {
          const verifiedReason =
            analysis.reason ||
            "Verified: Screenshot confirms you are following JM's Layout and Printing Services on Facebook.";
          const verifiedAt = new Date().toISOString();
          verifiedFollowersStore[uid] = {
            userId: uid,
            email: req.user?.email || '',
            file: fileMeta,
            detectedPageName: analysis.detectedPageName || targetBusinessName,
            reason: verifiedReason,
            verifiedAt,
          };
          saveVerifiedFollowersStore(verifiedFollowersStore);

          res.json({
            verified: true,
            alreadyVerified: false,
            banned: false,
            shouldBan: false,
            file: fileMeta,
            analysis,
            verifiedAt,
            reason: verifiedReason,
          });
          return;
        }

        const failReason = String(
          analysis.reason ||
            "Screenshot rejected: It does not show you following JM's Layout and Printing Services on Facebook.",
        ).slice(0, 290);

        if (!isCallerAdmin) {
          restrictedUsersStore[uid] = {
            userId: uid,
            email: req.user?.email || '',
            reason: failReason,
            fbProofUrl: fileMeta.fileUrl,
            active: true,
            updatedAt: new Date().toISOString(),
          };
          saveRestrictedUsersStore(restrictedUsersStore);
        }

        res.json({
          verified: false,
          banned: !isCallerAdmin,
          shouldBan: !isCallerAdmin,
          isAdminTest: isCallerAdmin,
          file: fileMeta,
          analysis,
          reason: failReason,
        });
      } catch (err) {
        console.error('Gemini Facebook screenshot verification failed:', err);
        res.status(502).json({
          error:
            err instanceof Error
              ? `Automatic screenshot verification error: ${err.message}`
              : 'Unable to verify screenshot automatically right now. Please try again.',
        });
      }
    },
  );

  // Admin: Sync server-side ban record and clear any cached verification
  app.post('/api/admin/ban-user', requireAdmin, (req: AuthRequest, res) => {
    const userId = String(req.body?.userId || '').trim();
    if (!userId) {
      res.status(400).json({ error: 'userId is required' });
      return;
    }
    const email = String(req.body?.email || '').trim().slice(0, 180);
    const reason = String(
      req.body?.reason ||
        "Your account is restricted for not following JM's Layout and Printing Services on Facebook.",
    )
      .trim()
      .slice(0, 300);

    restrictedUsersStore[userId] = {
      userId,
      email,
      reason,
      fbProofUrl: restrictedUsersStore[userId]?.fbProofUrl || '',
      active: true,
      updatedAt: new Date().toISOString(),
    };
    saveRestrictedUsersStore(restrictedUsersStore);

    if (verifiedFollowersStore[userId]) {
      delete verifiedFollowersStore[userId];
      saveVerifiedFollowersStore(verifiedFollowersStore);
    }

    res.json({ banned: true });
  });

  // Admin: Clear server-side auto-ban record when unbanning a user
  app.post('/api/admin/unban-user', requireAdmin, (req: AuthRequest, res) => {
    const userId = String(req.body?.userId || '').trim();
    if (!userId) {
      res.status(400).json({ error: 'userId is required' });
      return;
    }
    if (restrictedUsersStore[userId]) {
      restrictedUsersStore[userId].active = false;
      restrictedUsersStore[userId].updatedAt = new Date().toISOString();
      saveRestrictedUsersStore(restrictedUsersStore);
    }
    res.json({ unbanned: true });
  });

  // Secure File Upload: Admin Product Image
  app.post('/api/uploads/product-image', requireAdmin, uploadMiddleware.single('file'), (req: AuthRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No image file uploaded' });
      return;
    }
    const ext = path.extname(file.originalname).toLowerCase();
    if (!IMAGE_ALLOWED_EXTS.has(ext)) {
      res.status(400).json({ error: 'Only JPG, PNG, and WEBP product images are allowed.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Product image must be 5MB or smaller.' });
      return;
    }

    const storedName = `product_${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, storedName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path' });
      return;
    }

    fs.writeFileSync(targetPath, file.buffer);
    res.json({
      fileName: path.basename(file.originalname).slice(0, 180),
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: file.mimetype,
      fileSize: file.size,
    });
  });

  // Secure File Upload: Admin Background Audio
  app.post('/api/uploads/audio', requireAdmin, uploadMiddleware.single('file'), (req: AuthRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No audio file uploaded' });
      return;
    }
    const ext = path.extname(file.originalname).toLowerCase();
    if (!AUDIO_ALLOWED_EXTS.has(ext)) {
      res.status(400).json({ error: 'Only MP3, OGG, WAV, and M4A audio files are allowed.' });
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      res.status(400).json({ error: 'Audio file must be 12MB or smaller.' });
      return;
    }

    const storedName = `music_${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, storedName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path' });
      return;
    }

    fs.writeFileSync(targetPath, file.buffer);
    res.json({
      fileName: path.basename(file.originalname).slice(0, 180),
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: file.mimetype,
      fileSize: file.size,
    });
  });

  // Confined safe file serving
  app.get('/api/uploads/:filename', (req, res) => {
    const safeName = path.basename(String(req.params.filename || ''));
    if (!/^[a-zA-Z0-9_.-]+$/.test(safeName)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const resolvedPath = path.resolve(UPLOADS_DIR, safeName);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const ext = path.extname(safeName).toLowerCase();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (IMAGE_ALLOWED_EXTS.has(ext) || AUDIO_ALLOWED_EXTS.has(ext)) {
      res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    } else {
      // Force download for SVG/PDF/docs so scripts cannot execute inline
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }
    res.sendFile(resolvedPath);
  });

  // Create PayMongo GCash Checkout Session
  app.post('/api/paymongo/create-checkout', requireAuth, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const { orderId, orderCode, amountPhp, customerName, customerEmail, customerPhone, items } = req.body || {};

    if (
      typeof orderId !== 'string' ||
      typeof orderCode !== 'string' ||
      typeof amountPhp !== 'number' ||
      !Number.isFinite(amountPhp) ||
      amountPhp <= 0
    ) {
      res.status(400).json({ error: 'Invalid order payment parameters' });
      return;
    }

    // Prevent duplicate payment processing for already paid orders
    const existingPaid = Object.values(ledger.transactions).find(
      (t) => t.orderCode === orderCode && t.status === 'PAID',
    );
    if (existingPaid) {
      res.status(409).json({ error: 'This order has already been paid.' });
      return;
    }

    const amountCentavos = Math.max(100, Math.round(amountPhp * 100)); // PayMongo min ₱1.00 = 100 centavos
    const txnRef = `JM-TXN-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const baseUrl = getBaseUrl(req);
    const successUrl = `${baseUrl}/?payment=return&order=${encodeURIComponent(orderCode)}&txn=${encodeURIComponent(txnRef)}`;
    const cancelUrl = `${baseUrl}/?payment=cancelled&order=${encodeURIComponent(orderCode)}&txn=${encodeURIComponent(txnRef)}`;
    const now = new Date().toISOString();

    const paymongoSecretKey = process.env.PAYMONGO_SECRET_KEY;

    if (paymongoSecretKey) {
      try {
        const lineItems = Array.isArray(items) && items.length > 0
          ? items.map((item: any) => ({
              currency: 'PHP',
              amount: Math.max(100, Math.round(Number(item.unitPrice || amountPhp) * 100)),
              name: String(item.productName || 'Printing Service').slice(0, 120),
              quantity: Math.max(1, Math.round(Number(item.quantity || 1))),
            }))
          : [
              {
                currency: 'PHP',
                amount: amountCentavos,
                name: `Order ${orderCode} - JM's Layout and Printing Services`,
                quantity: 1,
              },
            ];

        const pmResponse = await fetch('https://api.paymongo.com/v1/checkout_sessions', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${paymongoSecretKey}:`).toString('base64')}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            data: {
              attributes: {
                billing: {
                  name: String(customerName || 'Customer').slice(0, 100),
                  email: String(customerEmail || req.user?.email || '').slice(0, 120),
                  phone: String(customerPhone || '').slice(0, 30),
                },
                send_email_receipt: true,
                show_description: true,
                show_line_items: true,
                description: `JM's Layout and Printing Services — Order ${orderCode}`,
                line_items: lineItems,
                payment_method_types: ['gcash'],
                reference_number: orderCode,
                success_url: successUrl,
                cancel_url: cancelUrl,
                metadata: {
                  orderId,
                  orderCode,
                  txnRef,
                  userId: uid,
                },
              },
            },
          }),
        });

        const pmJson = (await pmResponse.json()) as any;
        if (!pmResponse.ok || !pmJson?.data?.attributes?.checkout_url) {
          console.error('PayMongo API error:', pmJson);
          res.status(502).json({
            error: pmJson?.errors?.[0]?.detail || 'Failed to create PayMongo GCash checkout session',
          });
          return;
        }

        const sessionId = String(pmJson.data.id);
        const checkoutUrl = String(pmJson.data.attributes.checkout_url);

        const record: PaymongoTxnRecord = {
          txnRef,
          orderId,
          orderCode,
          userId: uid,
          customerName: String(customerName || 'Customer'),
          customerEmail: String(customerEmail || req.user?.email || ''),
          amountCentavos,
          amountPhp,
          status: 'PENDING',
          mode: 'paymongo_live',
          paymongoSessionId: sessionId,
          checkoutUrl,
          webhookVerified: false,
          createdAt: now,
          updatedAt: now,
        };
        ledger.transactions[txnRef] = record;
        saveLedger(ledger);

        res.json({
          txnRef,
          sessionId,
          checkoutUrl,
          mode: 'paymongo_live',
        });
        return;
      } catch (err) {
        console.error('PayMongo network error:', err);
        res.status(502).json({ error: 'Unable to reach PayMongo checkout service' });
        return;
      }
    }

    // PayMongo Sandbox Checkout Session (server-hosted checkout + real HMAC-signed webhook)
    const sessionId = `cs_sandbox_${crypto.randomBytes(10).toString('hex')}`;
    const checkoutUrl = `${baseUrl}/gcash-checkout?session=${encodeURIComponent(sessionId)}&txn=${encodeURIComponent(txnRef)}`;

    const record: PaymongoTxnRecord = {
      txnRef,
      orderId,
      orderCode,
      userId: uid,
      customerName: String(customerName || 'Customer'),
      customerEmail: String(customerEmail || req.user?.email || ''),
      amountCentavos,
      amountPhp,
      status: 'PENDING',
      mode: 'paymongo_sandbox',
      paymongoSessionId: sessionId,
      checkoutUrl,
      webhookVerified: false,
      createdAt: now,
      updatedAt: now,
    };
    ledger.transactions[txnRef] = record;
    saveLedger(ledger);

    res.json({
      txnRef,
      sessionId,
      checkoutUrl,
      mode: 'paymongo_sandbox',
    });
  });

  // Hosted GCash Sandbox Checkout page (simulates official PayMongo GCash redirect + dispatches signed webhook)
  app.get('/gcash-checkout', (req, res) => {
    const txnRef = String(req.query.txn || '');
    const sessionId = String(req.query.session || '');
    const txn = ledger.transactions[txnRef];
    if (!txn || txn.paymongoSessionId !== sessionId) {
      res.status(404).send('<h1>Checkout Session Not Found</h1>');
      return;
    }

    const baseUrl = getBaseUrl(req);
    const cancelUrl = `${baseUrl}/?payment=cancelled&order=${encodeURIComponent(txn.orderCode)}&txn=${encodeURIComponent(txn.txnRef)}`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PayMongo GCash Checkout — ${escapeHtml(txn.orderCode)}</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f1f5f9; color: #0f172a; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 20px; }
    .card { width: 100%; max-width: 440px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 40px -20px rgba(15,23,42,0.2); }
    .top { background: #007dfe; color: #ffffff; padding: 24px; }
    .badge { display: inline-block; background: rgba(255,255,255,0.18); font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 999px; letter-spacing: 0.04em; text-transform: uppercase; }
    .merchant { font-size: 18px; font-weight: 700; margin: 12px 0 4px; }
    .amount { font-size: 32px; font-weight: 800; font-variant-numeric: tabular-nums; margin-top: 8px; }
    .body { padding: 24px; }
    .row { display: flex; justify-content: space-between; font-size: 13px; padding: 8px 0; border-bottom: 1px solid #f1f5f9; }
    .label { color: #64748b; }
    .val { font-weight: 600; color: #0f172a; font-family: ui-monospace, monospace; }
    .note { background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; font-size: 12px; padding: 12px; border-radius: 10px; margin: 16px 0; line-height: 1.5; }
    .btn { width: 100%; padding: 13px 16px; border-radius: 10px; border: none; font-size: 14px; font-weight: 600; cursor: pointer; margin-top: 10px; }
    .btn-primary { background: #007dfe; color: #ffffff; }
    .btn-primary:hover { background: #0066d6; }
    .btn-danger { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
    .btn-ghost { background: transparent; color: #475569; text-decoration: none; display: block; text-align: center; margin-top: 14px; font-size: 13px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="top">
      <span class="badge">PayMongo · GCash Checkout (Test Sandbox)</span>
      <div class="merchant">JM's Layout and Printing Services</div>
      <div class="amount">₱${txn.amountPhp.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
    </div>
    <div class="body">
      <div class="row"><span class="label">Order ID</span><span class="val">${escapeHtml(txn.orderCode)}</span></div>
      <div class="row"><span class="label">Transaction Ref</span><span class="val">${escapeHtml(txn.txnRef)}</span></div>
      <div class="row"><span class="label">Customer</span><span class="val">${escapeHtml(txn.customerName)}</span></div>
      <div class="note">
        Approving payment dispatches a cryptographically signed <strong>Paymongo-Signature</strong> webhook to <code>/api/paymongo/webhook</code> and verifies payment server-side.
      </div>
      <form method="POST" action="/api/paymongo/sandbox-authorize">
        <input type="hidden" name="txnRef" value="${escapeHtml(txn.txnRef)}" />
        <input type="hidden" name="sessionId" value="${escapeHtml(txn.paymongoSessionId)}" />
        <input type="hidden" name="outcome" value="paid" />
        <button type="submit" class="btn btn-primary">Authorize &amp; Pay ₱${txn.amountPhp.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} via GCash</button>
      </form>
      <form method="POST" action="/api/paymongo/sandbox-authorize">
        <input type="hidden" name="txnRef" value="${escapeHtml(txn.txnRef)}" />
        <input type="hidden" name="sessionId" value="${escapeHtml(txn.paymongoSessionId)}" />
        <input type="hidden" name="outcome" value="failed" />
        <button type="submit" class="btn btn-danger">Simulate Failed Payment</button>
      </form>
      <a class="btn-ghost" href="${cancelUrl}">Cancel and return to store</a>
    </div>
  </div>
</body>
</html>`);
  });

  // Sandbox authorize handler: generates real HMAC-SHA256 PayMongo webhook & verifies it
  app.post('/api/paymongo/sandbox-authorize', express.urlencoded({ extended: false }), async (req, res) => {
    const txnRef = String(req.body?.txnRef || '');
    const sessionId = String(req.body?.sessionId || '');
    const outcome = String(req.body?.outcome || 'paid');
    const txn = ledger.transactions[txnRef];

    if (!txn || txn.paymongoSessionId !== sessionId) {
      res.status(404).send('Invalid checkout session');
      return;
    }

    const baseUrl = getBaseUrl(req);
    const eventType = outcome === 'failed' ? 'payment.failed' : 'checkout_session.payment.paid';
    const paymentId = `pay_sandbox_${crypto.randomBytes(8).toString('hex')}`;
    const eventPayload = {
      data: {
        id: `evt_${crypto.randomBytes(8).toString('hex')}`,
        type: 'event',
        attributes: {
          type: eventType,
          data: {
            id: txn.paymongoSessionId,
            type: 'checkout_session',
            attributes: {
              reference_number: txn.orderCode,
              metadata: {
                orderId: txn.orderId,
                orderCode: txn.orderCode,
                txnRef: txn.txnRef,
                userId: txn.userId,
              },
              payments: [
                {
                  id: paymentId,
                  type: 'payment',
                  attributes: {
                    amount: txn.amountCentavos,
                    currency: 'PHP',
                    status: outcome === 'failed' ? 'failed' : 'paid',
                  },
                },
              ],
            },
          },
        },
      },
    };

    const rawBody = Buffer.from(JSON.stringify(eventPayload), 'utf8');
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto
      .createHmac('sha256', process.env.PAYMONGO_WEBHOOK_SECRET || SANDBOX_WEBHOOK_SECRET)
      .update(`${ts}.${rawBody.toString('utf8')}`)
      .digest('hex');
    const sigHeader = `t=${ts},te=${sig}`;

    // Verify signature through exact same webhook verifier before applying
    const valid = verifyPaymongoSignature(
      rawBody,
      sigHeader,
      process.env.PAYMONGO_WEBHOOK_SECRET || SANDBOX_WEBHOOK_SECRET,
    );
    if (valid) {
      applyWebhookEvent(eventPayload, true);
    }

    if (outcome === 'failed') {
      res.redirect(`${baseUrl}/?payment=failed&order=${encodeURIComponent(txn.orderCode)}&txn=${encodeURIComponent(txn.txnRef)}`);
      return;
    }
    res.redirect(`${baseUrl}/?payment=return&order=${encodeURIComponent(txn.orderCode)}&txn=${encodeURIComponent(txn.txnRef)}`);
  });

  // Server-side Payment Verification (never trusts frontend query parameters)
  app.get('/api/paymongo/verify-status', requireAuth, async (req: AuthRequest, res) => {
    const orderCode = String(req.query.orderCode || '');
    const txnRef = String(req.query.txnRef || '');

    let txn = txnRef ? ledger.transactions[txnRef] : undefined;
    if (!txn && orderCode) {
      txn = Object.values(ledger.transactions).find(
        (t) => t.orderCode === orderCode && t.userId === req.user!.uid,
      );
    }

    if (!txn) {
      res.status(404).json({ error: 'Payment transaction not found' });
      return;
    }

    if (txn.userId !== req.user!.uid && !isAdminEmail(req.user?.email)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    // If live PayMongo key is configured and status is still PENDING, poll PayMongo directly from server
    const paymongoSecretKey = process.env.PAYMONGO_SECRET_KEY;
    if (paymongoSecretKey && txn.mode === 'paymongo_live' && txn.status === 'PENDING') {
      try {
        const pmResp = await fetch(
          `https://api.paymongo.com/v1/checkout_sessions/${encodeURIComponent(txn.paymongoSessionId)}`,
          {
            headers: {
              Authorization: `Basic ${Buffer.from(`${paymongoSecretKey}:`).toString('base64')}`,
              Accept: 'application/json',
            },
          },
        );
        if (pmResp.ok) {
          const pmData = (await pmResp.json()) as any;
          const payments = pmData?.data?.attributes?.payments || [];
          const paidPayment = payments.find((p: any) => p?.attributes?.status === 'paid');
          if (paidPayment || pmData?.data?.attributes?.payment_intent?.attributes?.status === 'succeeded') {
            const now = new Date().toISOString();
            txn.status = 'PAID';
            txn.paymongoPaymentId = paidPayment?.id || txn.paymongoPaymentId;
            txn.paidAt = now;
            txn.updatedAt = now;
            saveLedger(ledger);
          }
        }
      } catch (err) {
        console.error('Failed to query PayMongo checkout session:', err);
      }
    }

    res.json({
      verified: txn.status === 'PAID',
      status: txn.status,
      orderCode: txn.orderCode,
      orderId: txn.orderId,
      txnRef: txn.txnRef,
      paymongoSessionId: txn.paymongoSessionId,
      paymongoPaymentId: txn.paymongoPaymentId || null,
      webhookVerified: txn.webhookVerified,
      mode: txn.mode,
      paidAt: txn.paidAt || null,
    });
  });

  // Admin: View server-verified PayMongo ledger & webhook logs
  app.get('/api/admin/paymongo-ledger', requireAdmin, (_req, res) => {
    const transactions = Object.values(ledger.transactions).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    res.json({
      transactions,
      webhookLogs: ledger.webhookLogs.slice(0, 50),
      liveConfigured: Boolean(process.env.PAYMONGO_SECRET_KEY),
    });
  });

  // Public: Active Christmas / Featured Promo status (never exposes secret code!)
  app.get('/api/promos/active', (_req, res) => {
    const christmas =
      promoStore.promotions.find((p) => p.id === 'promo-christmas-2026') ||
      promoStore.promotions[0];

    if (!christmas) {
      res.json({ available: false, expired: true, message: 'CHRISTMAS PROMO HAS ENDED' });
      return;
    }

    const expired = isPromoExpired(christmas);
    res.json({
      available: christmas.active && !expired,
      active: christmas.active,
      expired,
      id: christmas.id,
      name: christmas.name,
      description: christmas.description,
      discountAmount: christmas.discountAmount,
      minOrderAmount: christmas.minOrderAmount,
      maxDiscountAmount: christmas.maxDiscountAmount,
      freeOrderUnder20: christmas.freeOrderUnder20,
      requiresFbFollow: christmas.requiresFbFollow,
      expiresAt: christmas.expiresAt,
      message: expired ? 'CHRISTMAS PROMO HAS ENDED' : 'VALID UNTIL DECEMBER 30 ONLY!',
    });
  });

  // Authenticated Customer: Server-side Promo Validation & Discount Calculation
  app.post('/api/promos/validate', requireAuth, (req: AuthRequest, res) => {
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const subtotal = Number(req.body?.subtotal);
    const deliveryFee = Number(req.body?.deliveryFee ?? 0);
    const fbFollowConfirmed = Boolean(req.body?.fbFollowConfirmed);

    if (!rawCode) {
      res.status(400).json({ valid: false, error: 'Please enter a promo code.' });
      return;
    }
    if (!Number.isFinite(subtotal) || subtotal < 0) {
      res.status(400).json({ valid: false, error: 'Invalid order subtotal.' });
      return;
    }
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
      res.status(400).json({ valid: false, error: 'Invalid delivery fee.' });
      return;
    }

    const promo = promoStore.promotions.find((p) => p.code.toUpperCase() === rawCode);
    if (!promo) {
      res.status(404).json({
        valid: false,
        error: 'Invalid Christmas promo code. Check our official Facebook Page BIO for the code.',
      });
      return;
    }

    if (isPromoExpired(promo)) {
      res.status(410).json({
        valid: false,
        expired: true,
        error: 'CHRISTMAS PROMO HAS ENDED',
      });
      return;
    }

    if (!promo.active) {
      res.status(400).json({
        valid: false,
        error: 'This promotion is currently disabled.',
      });
      return;
    }

    if (promo.requiresFbFollow && !fbFollowConfirmed) {
      res.status(400).json({
        valid: false,
        error: "Please confirm that you are following JM's Layout and Printing Services on Facebook.",
      });
      return;
    }

    if (subtotal < promo.minOrderAmount) {
      res.status(400).json({
        valid: false,
        error: `Minimum order subtotal of ₱${promo.minOrderAmount.toFixed(2)} is required for this promo.`,
      });
      return;
    }

    const uid = req.user!.uid;
    const email = (req.user?.email || '').toLowerCase();
    if (promo.oneTimePerCustomer) {
      const alreadyUsed = promoStore.redemptions.some(
        (r) =>
          r.promoId === promo.id &&
          (r.userId === uid || (email && r.customerEmail.toLowerCase() === email)),
      );
      if (alreadyUsed) {
        res.status(409).json({
          valid: false,
          error: 'You have already redeemed this Christmas promo code.',
        });
        return;
      }
    }

    const calc = computeServerPromoCalculation({ promo, subtotal, deliveryFee });
    res.json({
      valid: true,
      promoId: promo.id,
      promoName: promo.name,
      promoCode: promo.code,
      expiresAt: promo.expiresAt,
      requiresFbFollow: promo.requiresFbFollow,
      freeOrderRuleApplied: promo.freeOrderUnder20 && calc.subtotal >= 1 && calc.subtotal <= 19,
      ...calc,
      message:
        calc.discountedSubtotal === 0 && calc.subtotal > 0
          ? `Promo applied! Special Free Order rule covered your entire ₱${calc.subtotal.toFixed(2)} product subtotal.`
          : `Christmas promo applied! ₱${calc.discountAmount.toFixed(2)} discount deducted.`,
    });
  });

  // Authenticated Customer: Server-side Atomic Promo Redemption & Final Total Calculation
  app.post('/api/promos/redeem', requireAuth, (req: AuthRequest, res) => {
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const subtotal = Number(req.body?.subtotal);
    const deliveryFee = Number(req.body?.deliveryFee ?? 0);
    const fbFollowConfirmed = Boolean(req.body?.fbFollowConfirmed);
    const customerName =
      typeof req.body?.customerName === 'string' && req.body.customerName.trim()
        ? req.body.customerName.trim().slice(0, 120)
        : req.user?.name || 'Customer';
    const orderCode =
      typeof req.body?.orderCode === 'string' ? req.body.orderCode.trim().slice(0, 32) : '';

    if (!rawCode || !orderCode) {
      res.status(400).json({ error: 'Promo code and order reference are required.' });
      return;
    }
    if (!Number.isFinite(subtotal) || subtotal <= 0 || !Number.isFinite(deliveryFee) || deliveryFee < 0) {
      res.status(400).json({ error: 'Invalid subtotal or delivery fee.' });
      return;
    }

    const promo = promoStore.promotions.find((p) => p.code.toUpperCase() === rawCode);
    if (!promo) {
      res.status(404).json({ error: 'Invalid Christmas promo code.' });
      return;
    }
    if (isPromoExpired(promo)) {
      res.status(410).json({ error: 'CHRISTMAS PROMO HAS ENDED' });
      return;
    }
    if (!promo.active) {
      res.status(400).json({ error: 'This promotion is currently disabled.' });
      return;
    }
    if (promo.requiresFbFollow && !fbFollowConfirmed) {
      res.status(400).json({
        error: "Please confirm that you are following JM's Layout and Printing Services on Facebook.",
      });
      return;
    }
    if (subtotal < promo.minOrderAmount) {
      res.status(400).json({
        error: `Minimum order subtotal of ₱${promo.minOrderAmount.toFixed(2)} is required.`,
      });
      return;
    }

    const uid = req.user!.uid;
    const email = (req.user?.email || '').slice(0, 160);
    if (promo.oneTimePerCustomer) {
      const alreadyUsed = promoStore.redemptions.some(
        (r) =>
          r.promoId === promo.id &&
          (r.userId === uid || (email && r.customerEmail.toLowerCase() === email.toLowerCase())),
      );
      if (alreadyUsed) {
        res.status(409).json({ error: 'You have already redeemed this Christmas promo code.' });
        return;
      }
    }

    const calc = computeServerPromoCalculation({ promo, subtotal, deliveryFee });
    const redemption: PromoRedemptionRecord = {
      id: `redemp_${crypto.randomUUID()}`,
      promoId: promo.id,
      promoCode: promo.code,
      promoName: promo.name,
      userId: uid,
      customerName,
      customerEmail: email,
      orderCode,
      subtotal: calc.subtotal,
      discountAmount: calc.discountAmount,
      deliveryFee: calc.deliveryFee,
      finalTotal: calc.finalTotal,
      fbFollowConfirmed,
      fbVerificationStatus: 'PENDING',
      redeemedAt: new Date().toISOString(),
    };

    promoStore.redemptions.unshift(redemption);
    savePromoStore(promoStore);

    res.json({
      redemptionId: redemption.id,
      promoId: promo.id,
      promoCode: promo.code,
      promoName: promo.name,
      ...calc,
    });
  });

  // Authenticated Customer: Rollback Promo Redemption if client order creation fails
  app.post('/api/promos/rollback', requireAuth, (req: AuthRequest, res) => {
    const redemptionId = typeof req.body?.redemptionId === 'string' ? req.body.redemptionId : '';
    const idx = promoStore.redemptions.findIndex(
      (r) => r.id === redemptionId && r.userId === req.user!.uid,
    );
    if (idx !== -1) {
      promoStore.redemptions.splice(idx, 1);
      savePromoStore(promoStore);
    }
    res.json({ rolledBack: idx !== -1 });
  });

  // Admin: List All Promotions, Redemptions & Usage Statistics
  app.get('/api/admin/promos', requireAdmin, (_req, res) => {
    const totalRedemptions = promoStore.redemptions.length;
    const totalDiscountsGiven = Math.round(
      promoStore.redemptions.reduce((sum, r) => sum + Number(r.discountAmount || 0), 0) * 100,
    ) / 100;
    const activePromosCount = promoStore.promotions.filter(
      (p) => p.active && !isPromoExpired(p),
    ).length;
    const pendingFbVerificationCount = promoStore.redemptions.filter(
      (r) => r.fbVerificationStatus === 'PENDING',
    ).length;

    const promotionsWithStats = promoStore.promotions.map((p) => {
      const uses = promoStore.redemptions.filter((r) => r.promoId === p.id);
      const totalSaved = Math.round(
        uses.reduce((s, r) => s + Number(r.discountAmount || 0), 0) * 100,
      ) / 100;
      return {
        ...p,
        expired: isPromoExpired(p),
        usageCount: uses.length,
        totalDiscountGiven: totalSaved,
      };
    });

    res.json({
      promotions: promotionsWithStats,
      redemptions: promoStore.redemptions,
      stats: {
        totalRedemptions,
        totalDiscountsGiven,
        activePromosCount,
        pendingFbVerificationCount,
      },
    });
  });

  // Admin: Create Promo Code
  app.post('/api/admin/promos', requireAdmin, (req: AuthRequest, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40) : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 400) : '';
    const discountAmount = Math.max(0, Number(req.body?.discountAmount ?? 20));
    const minOrderAmount = Math.max(0, Number(req.body?.minOrderAmount ?? 1));
    const maxDiscountAmount = Math.max(0, Number(req.body?.maxDiscountAmount ?? discountAmount));
    const expiresAtRaw = typeof req.body?.expiresAt === 'string' ? req.body.expiresAt : '2026-12-30T23:59:59+08:00';

    if (!name || !code) {
      res.status(400).json({ error: 'Promo name and promo code are required.' });
      return;
    }
    if (promoStore.promotions.some((p) => p.code.toUpperCase() === code)) {
      res.status(409).json({ error: `Promo code "${code}" already exists.` });
      return;
    }
    const expDate = new Date(expiresAtRaw);
    if (Number.isNaN(expDate.getTime())) {
      res.status(400).json({ error: 'Invalid expiration date.' });
      return;
    }

    const now = new Date().toISOString();
    const promo: PromotionRecord = {
      id: `promo_${crypto.randomUUID().slice(0, 8)}`,
      name,
      code,
      description,
      discountAmount,
      minOrderAmount,
      maxDiscountAmount,
      freeOrderUnder20: req.body?.freeOrderUnder20 !== false,
      oneTimePerCustomer: req.body?.oneTimePerCustomer !== false,
      requiresFbFollow: req.body?.requiresFbFollow !== false,
      active: req.body?.active !== false,
      expiresAt: expDate.toISOString(),
      createdAt: now,
      updatedAt: now,
    };

    promoStore.promotions.push(promo);
    savePromoStore(promoStore);
    res.status(201).json({ promo });
  });

  // Admin: Update Promo Code
  app.patch('/api/admin/promos/:id', requireAdmin, (req: AuthRequest, res) => {
    const id = String(req.params.id || '');
    const promo = promoStore.promotions.find((p) => p.id === id);
    if (!promo) {
      res.status(404).json({ error: 'Promotion not found.' });
      return;
    }

    if (typeof req.body?.code === 'string' && req.body.code.trim()) {
      const nextCode = req.body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
      if (!nextCode) {
        res.status(400).json({ error: 'Invalid promo code format.' });
        return;
      }
      const dup = promoStore.promotions.find((p) => p.id !== id && p.code.toUpperCase() === nextCode);
      if (dup) {
        res.status(409).json({ error: `Promo code "${nextCode}" is already used by another promo.` });
        return;
      }
      promo.code = nextCode;
    }

    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      promo.name = req.body.name.trim().slice(0, 120);
    }
    if (typeof req.body?.description === 'string') {
      promo.description = req.body.description.trim().slice(0, 400);
    }
    if (req.body?.discountAmount !== undefined && Number.isFinite(Number(req.body.discountAmount))) {
      promo.discountAmount = Math.max(0, Number(req.body.discountAmount));
    }
    if (req.body?.minOrderAmount !== undefined && Number.isFinite(Number(req.body.minOrderAmount))) {
      promo.minOrderAmount = Math.max(0, Number(req.body.minOrderAmount));
    }
    if (req.body?.maxDiscountAmount !== undefined && Number.isFinite(Number(req.body.maxDiscountAmount))) {
      promo.maxDiscountAmount = Math.max(0, Number(req.body.maxDiscountAmount));
    }
    if (typeof req.body?.freeOrderUnder20 === 'boolean') {
      promo.freeOrderUnder20 = req.body.freeOrderUnder20;
    }
    if (typeof req.body?.oneTimePerCustomer === 'boolean') {
      promo.oneTimePerCustomer = req.body.oneTimePerCustomer;
    }
    if (typeof req.body?.requiresFbFollow === 'boolean') {
      promo.requiresFbFollow = req.body.requiresFbFollow;
    }
    if (typeof req.body?.active === 'boolean') {
      promo.active = req.body.active;
    }
    if (typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim()) {
      const expDate = new Date(req.body.expiresAt);
      if (Number.isNaN(expDate.getTime())) {
        res.status(400).json({ error: 'Invalid expiration date.' });
        return;
      }
      promo.expiresAt = expDate.toISOString();
    }

    promo.updatedAt = new Date().toISOString();
    savePromoStore(promoStore);
    res.json({ promo });
  });

  // Admin: Delete Promo Code (prevents deleting default ID unless recreated, allows removing extra promos)
  app.delete('/api/admin/promos/:id', requireAdmin, (req: AuthRequest, res) => {
    const id = String(req.params.id || '');
    const idx = promoStore.promotions.findIndex((p) => p.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Promotion not found.' });
      return;
    }
    promoStore.promotions.splice(idx, 1);
    savePromoStore(promoStore);
    res.json({ deleted: true });
  });

  // Admin: Manually verify or reject customer's Facebook Page follow eligibility
  app.patch('/api/admin/promos/redemptions/:id', requireAdmin, (req: AuthRequest, res) => {
    const id = String(req.params.id || '');
    const redemption = promoStore.redemptions.find((r) => r.id === id);
    if (!redemption) {
      res.status(404).json({ error: 'Promo redemption record not found.' });
      return;
    }
    const status = req.body?.fbVerificationStatus;
    if (status !== 'PENDING' && status !== 'VERIFIED' && status !== 'REJECTED') {
      res.status(400).json({ error: 'Invalid Facebook verification status.' });
      return;
    }
    redemption.fbVerificationStatus = status;
    redemption.verifiedBy = req.user?.email || PRIMARY_ADMIN_EMAIL;
    redemption.verifiedAt = new Date().toISOString();
    if (typeof req.body?.adminNote === 'string') {
      redemption.adminNote = req.body.adminNote.trim().slice(0, 300);
    }
    savePromoStore(promoStore);
    res.json({ redemption });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err instanceof multer.MulterError) {
        const message =
          err.code === 'LIMIT_FILE_SIZE'
            ? 'File is too large. Maximum allowed upload size is 15MB.'
            : err.message || 'Upload validation failed.';
        res.status(400).json({ error: message });
        return;
      }
      if (req.originalUrl.startsWith('/api')) {
        console.error('Unhandled API error:', err);
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unexpected server error.',
        });
        return;
      }
      next(err);
    },
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JM's Layout and Printing Services server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
