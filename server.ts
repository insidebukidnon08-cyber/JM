import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import multer from 'multer';
import nodemailer from 'nodemailer';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { requireAuth, requireAdmin, PRIMARY_ADMIN_EMAIL, isAdminEmail, type AuthRequest } from './src/middleware/auth.ts';
import {
  createLocalSessionToken,
  hashPasswordScrypt,
  verifyLocalSessionToken,
  verifyPasswordScrypt,
} from './src/middleware/localAuth.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads');
const UPLOADS_TMP_DIR = path.resolve(UPLOADS_DIR, '.tmp');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const LEDGER_FILE = path.resolve(DATA_DIR, 'paymongo-ledger.json');
const PROMOS_FILE = path.resolve(DATA_DIR, 'promotions.json');
const RESTRICTED_USERS_FILE = path.resolve(DATA_DIR, 'restricted-users.json');
const VERIFIED_FOLLOWERS_FILE = path.resolve(DATA_DIR, 'verified-fb-followers.json');
const ANALYTICS_FILE = path.resolve(DATA_DIR, 'site-analytics.json');
const SEAL_KEY_FILE = path.resolve(DATA_DIR, 'site-seal-key.json');
const FEATURED_CLIENTS_FILE = path.resolve(DATA_DIR, 'featured-clients.json');
const EMAIL_AUTOMATION_FILE = path.resolve(DATA_DIR, 'email-automation.json');
const LOCAL_ACCOUNTS_FILE = path.resolve(DATA_DIR, 'local-accounts.json');
const LOCAL_ORDERS_FILE = path.resolve(DATA_DIR, 'local-orders.json');
const WALK_IN_FILE = path.resolve(DATA_DIR, 'walk-in-submissions.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_TMP_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

interface SiteSealKeyState {
  secret: string;
  registryId: string;
  createdAt: string;
}

function loadOrCreateSiteSealKey(): SiteSealKeyState {
  const envSecret = process.env.SITE_SEAL_SECRET?.trim();
  try {
    if (fs.existsSync(SEAL_KEY_FILE)) {
      const raw = fs.readFileSync(SEAL_KEY_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SiteSealKeyState>;
      if (parsed.secret && parsed.registryId && parsed.createdAt) {
        return {
          secret: envSecret || parsed.secret,
          registryId: parsed.registryId,
          createdAt: parsed.createdAt,
        };
      }
    }
  } catch (err) {
    console.error('Failed to read site seal key file:', err);
  }
  const secret = envSecret || crypto.randomBytes(32).toString('hex');
  const idDigest = crypto
    .createHash('sha256')
    .update(`JMS-OFFICIAL:${secret}`)
    .digest('hex')
    .toUpperCase();
  const registryId = `JMS-PH-2026-${idDigest.slice(0, 4)}-${idDigest.slice(4, 8)}`;
  const state: SiteSealKeyState = {
    secret,
    registryId,
    createdAt: new Date().toISOString(),
  };
  try {
    fs.writeFileSync(SEAL_KEY_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist site seal key:', err);
  }
  return state;
}

const siteSealKey = loadOrCreateSiteSealKey();

interface FeaturedClientRecord {
  id: string;
  name: string;
  role: string;
  badgeLabel: string;
  description: string;
  quote?: string;
  imageUrl: string;
  socialUrl?: string;
  isSpotlight: boolean;
  active: boolean;
  sortOrder: number;
  approvedConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

const DEFAULT_FEATURED_CLIENTS: FeaturedClientRecord[] = [
  {
    id: 'client-gerelie-magalso',
    name: 'Ms. Gerelie Magalso',
    role: 'Content Creator & Vlogger',
    badgeLabel: 'First Ever Influencer & Vlogger Client',
    description:
      "We are proud to feature Ms. Gerelie Magalso as the very first influencer and vlogger client to trust JM's Layout and Printing Services. Having a local content creator choose our studio marks a memorable milestone in our two-year print and layout journey.",
    quote: '',
    imageUrl: '/src/assets/images/influencer_gerelie_phone_1797746981408.jpg',
    socialUrl: '',
    isSpotlight: true,
    active: true,
    sortOrder: 0,
    approvedConfirmed: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function loadFeaturedClients(): FeaturedClientRecord[] {
  try {
    if (fs.existsSync(FEATURED_CLIENTS_FILE)) {
      const raw = fs.readFileSync(FEATURED_CLIENTS_FILE, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is FeaturedClientRecord =>
            Boolean(item && typeof item === 'object' && typeof (item as FeaturedClientRecord).id === 'string'),
        );
      }
    }
  } catch (err) {
    console.error('Failed to read featured clients store:', err);
  }
  const initial = DEFAULT_FEATURED_CLIENTS.map((c) => ({ ...c }));
  saveFeaturedClients(initial);
  return initial;
}

function saveFeaturedClients(clients: FeaturedClientRecord[]): void {
  try {
    fs.writeFileSync(FEATURED_CLIENTS_FILE, JSON.stringify(clients, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist featured clients store:', err);
  }
}

let featuredClients: FeaturedClientRecord[] = loadFeaturedClients();

function sortFeaturedClients(list: FeaturedClientRecord[]): FeaturedClientRecord[] {
  return [...list].sort((a, b) => {
    if (a.isSpotlight !== b.isSpotlight) return a.isSpotlight ? -1 : 1;
    if ((a.sortOrder ?? 0) !== (b.sortOrder ?? 0)) return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

function isSafeClientImageUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val || val.length > 500) return false;
  if (/^\/api\/uploads\/[a-zA-Z0-9_.-]+$/.test(val)) return true;
  if (/^\/src\/assets\/[a-zA-Z0-9_./-]+$/.test(val) && !val.includes('..')) return true;
  if (/^\/assets\/[a-zA-Z0-9_./-]+$/.test(val) && !val.includes('..')) return true;
  try {
    const u = new URL(val);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeOptionalHttpUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val) return true;
  if (val.length > 400) return false;
  try {
    const u = new URL(val);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function matchesImageMagicBytes(buffer: Buffer, ext: string): boolean {
  if (buffer.length < 12) return false;
  if (ext === '.jpg' || ext === '.jpeg' || ext === '.jfif') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (ext === '.webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (ext === '.gif') {
    const hdr = buffer.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (ext === '.bmp') {
    return buffer[0] === 0x42 && buffer[1] === 0x4d;
  }
  if (ext === '.avif' || ext === '.heic' || ext === '.heif') {
    return buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  return false;
}

function removeLocalClientImageIfUnused(imageUrl: string, excludeId?: string): void {
  if (!/^\/api\/uploads\/client_[a-zA-Z0-9-]+\.(jpg|jpeg|jfif|png|webp|gif|heic|heif|bmp|avif)$/.test(imageUrl)) {
    return;
  }
  const stillUsed = featuredClients.some(
    (c) => c.id !== excludeId && c.imageUrl === imageUrl,
  );
  if (stillUsed) return;
  const safeName = path.basename(imageUrl);
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return;
  try {
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch (err) {
    console.warn('Failed to clean up unused client image:', err);
  }
}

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

interface VisitorRecord {
  firstSeenAt: string;
  lastSeenAt: string;
  visits: number;
  lastDevice?: string;
  lastPage?: string;
  lastUserUid?: string;
  lastUserName?: string;
  lastUserEmail?: string;
}

interface VisitLogEntry {
  id: string;
  visitorId: string;
  visitedAt: string;
  device: string;
  page: string;
  isSignedIn: boolean;
  userUid?: string;
  userName?: string;
  userEmail?: string;
}

interface SiteAnalyticsState {
  totalPageViews: number;
  uniqueVisitors: Record<string, VisitorRecord>;
  dailyViews: Record<string, number>;
  recentVisits: VisitLogEntry[];
  lastVisitAt: string | null;
}

const MAX_RECENT_VISITS = 150;

function parseDeviceLabel(userAgent: string): string {
  const ua = userAgent || '';
  if (/iPad|Tablet/i.test(ua)) return 'Tablet';
  if (/iPhone/i.test(ua)) return 'Mobile (iPhone)';
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Mobile (Android)' : 'Tablet (Android)';
  if (/Windows/i.test(ua)) return 'Desktop (Windows)';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Desktop (Mac)';
  if (/CrOS/i.test(ua)) return 'Desktop (ChromeOS)';
  if (/Linux/i.test(ua)) return 'Desktop (Linux)';
  return 'Web Browser';
}

function sanitizePagePath(raw: unknown): string {
  const str = typeof raw === 'string' ? raw.trim() : '/';
  if (!str) return '/';
  const cleaned = str.split('?')[0].split('#')[0].slice(0, 80);
  if (!cleaned.startsWith('/')) return `/${cleaned}`.slice(0, 80);
  return cleaned;
}

function maskVisitorId(visitorId: string): string {
  if (!visitorId) return 'guest';
  if (visitorId.length <= 8) return visitorId;
  return `${visitorId.slice(0, 6)}···${visitorId.slice(-4)}`;
}

async function tryVerifyOptionalUser(
  req: express.Request,
): Promise<{ uid: string; email?: string; name?: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded?.uid) return null;
    const email = typeof decoded.email === 'string' ? decoded.email.trim().slice(0, 160) : undefined;
    const rawName =
      typeof decoded.name === 'string' && decoded.name.trim()
        ? decoded.name.trim()
        : email
          ? email.split('@')[0]
          : undefined;
    return {
      uid: decoded.uid,
      email,
      name: rawName ? rawName.slice(0, 120) : undefined,
    };
  } catch {
    return null;
  }
}

function getManilaDateKey(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function loadSiteAnalytics(): SiteAnalyticsState {
  try {
    if (fs.existsSync(ANALYTICS_FILE)) {
      const raw = fs.readFileSync(ANALYTICS_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SiteAnalyticsState>;
      return {
        totalPageViews:
          typeof parsed.totalPageViews === 'number' && Number.isFinite(parsed.totalPageViews)
            ? Math.max(0, Math.floor(parsed.totalPageViews))
            : 0,
        uniqueVisitors:
          parsed.uniqueVisitors && typeof parsed.uniqueVisitors === 'object'
            ? parsed.uniqueVisitors
            : {},
        dailyViews:
          parsed.dailyViews && typeof parsed.dailyViews === 'object' ? parsed.dailyViews : {},
        recentVisits: Array.isArray(parsed.recentVisits)
          ? parsed.recentVisits.slice(0, MAX_RECENT_VISITS)
          : [],
        lastVisitAt: typeof parsed.lastVisitAt === 'string' ? parsed.lastVisitAt : null,
      };
    }
  } catch (err) {
    console.error('Failed to read site analytics store:', err);
  }
  return {
    totalPageViews: 0,
    uniqueVisitors: {},
    dailyViews: {},
    recentVisits: [],
    lastVisitAt: null,
  };
}

function saveSiteAnalytics(state: SiteAnalyticsState): void {
  try {
    fs.writeFileSync(ANALYTICS_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist site analytics store:', err);
  }
}

const siteAnalytics: SiteAnalyticsState = loadSiteAnalytics();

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

const IMAGE_ALLOWED_EXTS = new Set([
  '.jpg', '.jpeg', '.jfif', '.png', '.webp', '.gif', '.heic', '.heif', '.bmp', '.avif',
]);
const INLINE_SAFE_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.jfif', '.png', '.webp', '.gif', '.bmp', '.avif']);
const DESIGN_ALLOWED_EXTS = new Set([
  '.jpg', '.jpeg', '.jfif', '.png', '.webp', '.gif', '.heic', '.heif', '.bmp', '.avif',
  '.pdf', '.svg', '.ai', '.psd', '.doc', '.docx',
]);
const RECEIPT_ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.jfif', '.png', '.webp', '.heic', '.heif', '.pdf']);
const AUDIO_ALLOWED_EXTS = new Set(['.mp3', '.ogg', '.wav', '.m4a']);

const SERVER_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/bmp': '.bmp',
  'image/x-ms-bmp': '.bmp',
  'image/avif': '.avif',
  'image/svg+xml': '.svg',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};

const SERVER_EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
};

function resolveUploadExtension(
  originalName: string,
  mimeType: string | undefined,
  allowedSet: Set<string>,
): string {
  const rawExt = path.extname(String(originalName || '').trim()).toLowerCase();
  const normalizedExt = rawExt === '.jfif' ? '.jpg' : rawExt;
  if (normalizedExt && allowedSet.has(normalizedExt)) {
    return normalizedExt;
  }
  const cleanMime = String(mimeType || '').toLowerCase().split(';')[0].trim();
  const inferred = SERVER_MIME_TO_EXT[cleanMime] || '';
  if (inferred && allowedSet.has(inferred)) {
    return inferred;
  }
  return '';
}

function inferMimeType(ext: string, rawMime?: string): string {
  const cleanMime = String(rawMime || '').trim().slice(0, 120);
  if (
    cleanMime &&
    cleanMime !== 'application/octet-stream' &&
    /^[a-zA-Z0-9.+/-]+$/.test(cleanMime)
  ) {
    return cleanMime;
  }
  return SERVER_EXT_TO_MIME[ext.toLowerCase()] || 'application/octet-stream';
}

function writeJsonAtomic(filePath: string, data: unknown): boolean {
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    console.error('Atomic JSON write failed:', filePath, err);
    return false;
  }
}

function removeFileQuietly(filePath: string): void {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup error
  }
}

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
    const ext = resolveUploadExtension(file.originalname, file.mimetype, DESIGN_ALLOWED_EXTS);
    if (!ext) {
      res.status(400).json({
        error: 'Unsupported file type. Allowed: JPG, PNG, WEBP, GIF, HEIC, PDF, SVG, AI, PSD, DOC, DOCX.',
      });
      return;
    }

    const storedName = `design_${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, storedName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path' });
      return;
    }

    try {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      fs.writeFileSync(targetPath, file.buffer);
    } catch (err) {
      console.error('Design upload write error:', err);
      res.status(500).json({ error: 'Unable to save uploaded file. Please try again.' });
      return;
    }
    res.json({
      fileName: path.basename(file.originalname || storedName).slice(0, 180),
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: inferMimeType(ext, file.mimetype),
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
    const ext = resolveUploadExtension(file.originalname, file.mimetype, RECEIPT_ALLOWED_EXTS);
    if (!ext) {
      res.status(400).json({
        error: 'Unsupported receipt file type. Only JPG, PNG, WEBP, HEIC, and PDF files are allowed.',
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

    try {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      fs.writeFileSync(targetPath, file.buffer);
    } catch (err) {
      console.error('Receipt upload write error:', err);
      res.status(500).json({ error: 'Unable to save uploaded receipt. Please try again.' });
      return;
    }
    res.json({
      fileName: path.basename(file.originalname || storedName).slice(0, 180),
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: inferMimeType(ext, file.mimetype),
      fileSize: file.size,
    });
  });

  // Chunked JSON upload fallback (persisted to disk so sessions survive restarts without 404s)
  type ChunkUploadKind = 'design' | 'receipt' | 'product' | 'client';
  interface ChunkUploadSession {
    uploadId: string;
    uid: string;
    kind: ChunkUploadKind;
    fileName: string;
    ext: string;
    mimeType: string;
    maxBytes: number;
    expectedBytes: number;
    writtenBytes: number;
    receivedChunks: number;
    tempPath: string;
    createdAt: number;
  }
  const chunkSessions = new Map<string, ChunkUploadSession>();
  const CHUNK_SESSION_TTL_MS = 30 * 60 * 1000;
  const MAX_CHUNK_RAW_BYTES = 600 * 1024;
  const MAX_CHUNK_BASE64_LEN = Math.ceil((MAX_CHUNK_RAW_BYTES / 3) * 4) + 16;

  function getChunkMetaPath(uploadId: string): string {
    return path.resolve(UPLOADS_TMP_DIR, `${path.basename(uploadId)}.meta.json`);
  }

  function saveChunkSession(session: ChunkUploadSession): void {
    chunkSessions.set(session.uploadId, session);
    const metaPath = getChunkMetaPath(session.uploadId);
    if (metaPath.startsWith(UPLOADS_TMP_DIR + path.sep)) {
      writeJsonAtomic(metaPath, session);
    }
  }

  function loadChunkSession(uploadId: string): ChunkUploadSession | null {
    if (!/^chk_[a-zA-Z0-9-]+$/.test(uploadId)) return null;
    const cached = chunkSessions.get(uploadId);
    if (cached && fs.existsSync(cached.tempPath)) {
      return cached;
    }
    const metaPath = getChunkMetaPath(uploadId);
    if (!metaPath.startsWith(UPLOADS_TMP_DIR + path.sep) || !fs.existsSync(metaPath)) {
      return null;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ChunkUploadSession;
      if (
        !parsed ||
        parsed.uploadId !== uploadId ||
        Date.now() - Number(parsed.createdAt || 0) > CHUNK_SESSION_TTL_MS ||
        !parsed.tempPath ||
        !path.resolve(parsed.tempPath).startsWith(UPLOADS_TMP_DIR + path.sep) ||
        !fs.existsSync(parsed.tempPath)
      ) {
        removeFileQuietly(metaPath);
        if (parsed?.tempPath) removeFileQuietly(parsed.tempPath);
        return null;
      }
      chunkSessions.set(uploadId, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  function deleteChunkSession(uploadId: string, tempPath?: string): void {
    chunkSessions.delete(uploadId);
    const metaPath = getChunkMetaPath(uploadId);
    if (metaPath.startsWith(UPLOADS_TMP_DIR + path.sep)) {
      removeFileQuietly(metaPath);
    }
    if (tempPath && path.resolve(tempPath).startsWith(UPLOADS_TMP_DIR + path.sep)) {
      removeFileQuietly(tempPath);
    }
  }

  function cleanupExpiredChunkSessions() {
    const now = Date.now();
    for (const [id, session] of chunkSessions.entries()) {
      if (now - session.createdAt > CHUNK_SESSION_TTL_MS) {
        deleteChunkSession(id, session.tempPath);
      }
    }
    try {
      if (fs.existsSync(UPLOADS_TMP_DIR)) {
        for (const entry of fs.readdirSync(UPLOADS_TMP_DIR)) {
          if (!entry.startsWith('chk_') && !entry.startsWith('wichk_')) continue;
          const fullPath = path.resolve(UPLOADS_TMP_DIR, entry);
          if (!fullPath.startsWith(UPLOADS_TMP_DIR + path.sep)) continue;
          try {
            const st = fs.statSync(fullPath);
            if (now - st.mtimeMs > CHUNK_SESSION_TTL_MS) {
              fs.unlinkSync(fullPath);
            }
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
    }
  }
  cleanupExpiredChunkSessions();

  app.post('/api/uploads/chunk-init', requireAuth, (req: AuthRequest, res) => {
    cleanupExpiredChunkSessions();
    const uid = req.user!.uid;
    const rawKind = String(req.body?.kind || '');
    const kind: ChunkUploadKind | '' =
      rawKind === 'receipt' || rawKind === 'design' || rawKind === 'product' || rawKind === 'client'
        ? rawKind
        : '';
    if (!kind) {
      res.status(400).json({ error: 'Invalid upload kind.' });
      return;
    }

    if (kind === 'product' || kind === 'client') {
      const email = req.user?.email?.toLowerCase();
      if (req.isLocalCustomer || req.user?.email_verified !== true || !isAdminEmail(email)) {
        res.status(403).json({ error: 'Forbidden: Administrator access required' });
        return;
      }
    }

    const rawName = String(req.body?.fileName || '').trim();
    const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().slice(0, 120) : '';
    const allowed =
      kind === 'receipt'
        ? RECEIPT_ALLOWED_EXTS
        : kind === 'product' || kind === 'client'
          ? IMAGE_ALLOWED_EXTS
          : DESIGN_ALLOWED_EXTS;
    const ext = resolveUploadExtension(rawName, rawMime, allowed);
    const safeFileName = (path.basename(rawName || `upload${ext}`) || `upload${ext}`).slice(0, 180);
    if (!ext) {
      res.status(400).json({
        error:
          kind === 'receipt'
            ? 'Unsupported receipt file type. Only JPG, PNG, WEBP, HEIC, and PDF files are allowed.'
            : kind === 'product' || kind === 'client'
              ? 'Only JPG, PNG, and WEBP images are allowed.'
              : 'Unsupported file type. Allowed: JPG, PNG, WEBP, GIF, HEIC, PDF, SVG, AI, PSD, DOC, DOCX.',
      });
      return;
    }

    const maxBytes =
      kind === 'product' || kind === 'client'
        ? 5 * 1024 * 1024
        : kind === 'receipt'
          ? 10 * 1024 * 1024
          : 15 * 1024 * 1024;
    const totalSize = Number(req.body?.totalSize || 0);
    if (!Number.isFinite(totalSize) || totalSize <= 0 || totalSize > maxBytes) {
      const mb = Math.round(maxBytes / (1024 * 1024));
      res.status(400).json({ error: `File must be between 1 byte and ${mb}MB.` });
      return;
    }

    let userActive = 0;
    for (const s of chunkSessions.values()) {
      if (s.uid === uid) userActive += 1;
    }
    if (userActive >= 25 || chunkSessions.size >= 150) {
      res.status(429).json({ error: 'Too many uploads in progress. Please wait a moment and try again.' });
      return;
    }

    const uploadId = `chk_${crypto.randomUUID()}`;
    const tempPath = path.resolve(UPLOADS_TMP_DIR, `${uploadId}.part`);
    if (!tempPath.startsWith(UPLOADS_TMP_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    try {
      fs.mkdirSync(UPLOADS_TMP_DIR, { recursive: true });
      fs.writeFileSync(tempPath, Buffer.alloc(0));
    } catch (err) {
      console.error('Chunk init error:', err);
      res.status(500).json({ error: 'Unable to initialize file upload.' });
      return;
    }

    const session: ChunkUploadSession = {
      uploadId,
      uid,
      kind,
      fileName: safeFileName,
      ext,
      mimeType: inferMimeType(ext, rawMime),
      maxBytes,
      expectedBytes: Math.round(totalSize),
      writtenBytes: 0,
      receivedChunks: 0,
      tempPath,
      createdAt: Date.now(),
    };
    saveChunkSession(session);

    res.status(201).json({ uploadId });
  });

  app.post('/api/uploads/chunk', requireAuth, (req: AuthRequest, res) => {
    cleanupExpiredChunkSessions();
    const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId.trim() : '';
    const session = loadChunkSession(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session not found or expired. Please try again.' });
      return;
    }
    if (session.uid !== req.user!.uid) {
      res.status(403).json({ error: 'Forbidden: Upload session belongs to another user.' });
      return;
    }

    const chunkIndex = Number(req.body?.chunkIndex);
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
      res.status(400).json({ error: 'Invalid upload chunk sequence.' });
      return;
    }
    // Idempotent retry: chunk already written on server
    if (chunkIndex < session.receivedChunks) {
      res.json({ ok: true, duplicate: true, receivedChunks: session.receivedChunks, writtenBytes: session.writtenBytes });
      return;
    }
    if (chunkIndex !== session.receivedChunks) {
      res.status(400).json({ error: 'Invalid upload chunk sequence.' });
      return;
    }

    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    if (!dataBase64 || dataBase64.length > MAX_CHUNK_BASE64_LEN) {
      res.status(400).json({ error: 'Invalid or oversized upload chunk.' });
      return;
    }

    const buf = Buffer.from(dataBase64, 'base64');
    if (buf.length === 0 || buf.length > MAX_CHUNK_RAW_BYTES) {
      res.status(400).json({ error: 'Invalid chunk byte size.' });
      return;
    }
    if (session.writtenBytes + buf.length > session.maxBytes) {
      deleteChunkSession(uploadId, session.tempPath);
      res.status(400).json({ error: 'Uploaded file exceeds the maximum allowed size.' });
      return;
    }

    try {
      fs.appendFileSync(session.tempPath, buf);
      session.writtenBytes += buf.length;
      session.receivedChunks += 1;
      saveChunkSession(session);
    } catch (err) {
      console.error('Chunk write error:', err);
      res.status(500).json({ error: 'Failed while saving file data. Please try again.' });
      return;
    }

    res.json({ ok: true, receivedChunks: session.receivedChunks, writtenBytes: session.writtenBytes });
  });

  app.post('/api/uploads/chunk-complete', requireAuth, (req: AuthRequest, res) => {
    cleanupExpiredChunkSessions();
    const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId.trim() : '';
    const session = loadChunkSession(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session not found or expired. Please try again.' });
      return;
    }
    if (session.uid !== req.user!.uid) {
      res.status(403).json({ error: 'Forbidden: Upload session belongs to another user.' });
      return;
    }

    const totalChunks = Number(req.body?.totalChunks);
    if (!Number.isInteger(totalChunks) || totalChunks !== session.receivedChunks || session.writtenBytes <= 0) {
      deleteChunkSession(uploadId, session.tempPath);
      res.status(400).json({ error: 'Incomplete upload. Please try attaching the file again.' });
      return;
    }

    if (session.kind === 'client') {
      try {
        const finalBuf = fs.readFileSync(session.tempPath);
        if (!matchesImageMagicBytes(finalBuf, session.ext)) {
          deleteChunkSession(uploadId, session.tempPath);
          res.status(400).json({ error: 'Uploaded file does not match a valid image format.' });
          return;
        }
      } catch {
        deleteChunkSession(uploadId, session.tempPath);
        res.status(500).json({ error: 'Unable to validate uploaded image.' });
        return;
      }
    }

    const storedName = `${session.kind}_${crypto.randomUUID()}${session.ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, storedName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      deleteChunkSession(uploadId, session.tempPath);
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }

    try {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      fs.renameSync(session.tempPath, targetPath);
      deleteChunkSession(uploadId);
    } catch (err) {
      console.error('Chunk finalize error:', err);
      deleteChunkSession(uploadId, session.tempPath);
      res.status(500).json({ error: 'Unable to finalize uploaded file. Please try again.' });
      return;
    }

    res.json({
      fileName: session.fileName,
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: session.mimeType,
      fileSize: session.writtenBytes,
    });
  });

  // Secure File Upload: Customer Facebook Follow Proof Screenshot
  app.post('/api/uploads/fb-proof', requireAuth, uploadMiddleware.single('file'), (req: AuthRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No Facebook follow proof screenshot uploaded.' });
      return;
    }
    const ext = resolveUploadExtension(file.originalname, file.mimetype, IMAGE_ALLOWED_EXTS);
    if (!ext) {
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

    try {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      fs.writeFileSync(targetPath, file.buffer);
    } catch (err) {
      console.error('FB proof write error:', err);
      res.status(500).json({ error: 'Unable to save screenshot right now. Please try again.' });
      return;
    }
    res.json({
      fileName: path.basename(file.originalname || storedName).slice(0, 180),
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: inferMimeType(ext, file.mimetype),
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
      const ext = resolveUploadExtension(file.originalname, file.mimetype, IMAGE_ALLOWED_EXTS);
      if (!ext) {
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
      try {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        fs.writeFileSync(targetPath, file.buffer);
      } catch (err) {
        console.error('FB verify proof write error:', err);
        res.status(500).json({ error: 'Unable to save screenshot right now. Please try again.' });
        return;
      }

      const fileMeta = {
        fileName: path.basename(file.originalname || storedName).slice(0, 180),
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
    const ext = resolveUploadExtension(file.originalname, file.mimetype, IMAGE_ALLOWED_EXTS);
    if (!ext) {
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

    try {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      fs.writeFileSync(targetPath, file.buffer);
    } catch (err) {
      console.error('Product image write error:', err);
      res.status(500).json({ error: 'Unable to save product image. Please try again.' });
      return;
    }
    res.json({
      fileName: path.basename(file.originalname || storedName).slice(0, 180),
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: inferMimeType(ext, file.mimetype),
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
      mimeType: inferMimeType(ext, file.mimetype),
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
    if (
      !resolvedPath.startsWith(UPLOADS_DIR + path.sep) ||
      !fs.existsSync(resolvedPath) ||
      !fs.statSync(resolvedPath).isFile()
    ) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const ext = path.extname(safeName).toLowerCase();
    const mime = SERVER_EXT_TO_MIME[ext];
    if (mime) {
      res.setHeader('Content-Type', mime);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (INLINE_SAFE_IMAGE_EXTS.has(ext) || AUDIO_ALLOWED_EXTS.has(ext)) {
      res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    } else {
      // Force download for SVG/PDF/docs/HEIC so scripts cannot execute inline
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

  // Public: Server-signed Official Site Authenticity Seal certificate (HMAC-SHA256)
  app.get('/api/site/verify-seal', (req, res) => {
    const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').trim();
    const requestHost = rawHost.split(',')[0].trim().toLowerCase().slice(0, 180);
    const officialBase =
      process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')
        ? process.env.APP_URL.replace(/\/$/, '')
        : '';
    let officialHost = requestHost;
    if (officialBase) {
      try {
        officialHost = new URL(officialBase).host.toLowerCase();
      } catch {
        officialHost = requestHost;
      }
    }

    const hostMatches =
      !officialBase ||
      requestHost === officialHost ||
      requestHost.startsWith('localhost:') ||
      requestHost.startsWith('127.0.0.1:') ||
      requestHost.endsWith('.run.app');

    const issuedAt = new Date().toISOString();
    const dayStamp = issuedAt.slice(0, 10);
    const businessName = "JM's Layout and Printing Services";
    const ownerName = 'Jay Matt E. Catalan';
    const payload = `${siteSealKey.registryId}|${requestHost}|${businessName}|${ownerName}|${dayStamp}`;
    const signature = crypto
      .createHmac('sha256', siteSealKey.secret)
      .update(payload)
      .digest('hex')
      .toUpperCase();
    const fingerprint = `${signature.slice(0, 4)} · ${signature.slice(4, 8)} · ${signature.slice(8, 12)} · ${signature.slice(12, 16)}`;

    res.json({
      verified: hostMatches,
      registryId: siteSealKey.registryId,
      businessName,
      ownerName,
      host: requestHost,
      officialHost,
      algorithm: 'HMAC-SHA256',
      issuedAt,
      registeredSince: siteSealKey.createdAt,
      fingerprint,
      signaturePrefix: signature.slice(0, 32),
      year: 2026,
    });
  });

  // Public: Record a real storefront view session (exposes zero counts to callers)
  app.post('/api/analytics/visit', async (req, res) => {
    const rawId = typeof req.body?.visitorId === 'string' ? req.body.visitorId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{8,128}$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid visitor identifier.' });
      return;
    }

    const now = new Date().toISOString();
    const todayKey = getManilaDateKey();
    const device = parseDeviceLabel(String(req.headers['user-agent'] || ''));
    const page = sanitizePagePath(req.body?.page);
    const verifiedUser = await tryVerifyOptionalUser(req);

    siteAnalytics.totalPageViews += 1;
    siteAnalytics.dailyViews[todayKey] = (siteAnalytics.dailyViews[todayKey] || 0) + 1;
    siteAnalytics.lastVisitAt = now;

    const existing = siteAnalytics.uniqueVisitors[rawId];
    if (existing) {
      existing.lastSeenAt = now;
      existing.visits = (existing.visits || 0) + 1;
      existing.lastDevice = device;
      existing.lastPage = page;
      if (verifiedUser) {
        existing.lastUserUid = verifiedUser.uid;
        if (verifiedUser.name) existing.lastUserName = verifiedUser.name;
        if (verifiedUser.email) existing.lastUserEmail = verifiedUser.email;
      }
    } else {
      siteAnalytics.uniqueVisitors[rawId] = {
        firstSeenAt: now,
        lastSeenAt: now,
        visits: 1,
        lastDevice: device,
        lastPage: page,
        ...(verifiedUser
          ? {
              lastUserUid: verifiedUser.uid,
              ...(verifiedUser.name ? { lastUserName: verifiedUser.name } : {}),
              ...(verifiedUser.email ? { lastUserEmail: verifiedUser.email } : {}),
            }
          : {}),
      };
    }

    const activeUserUid = verifiedUser?.uid || existing?.lastUserUid;
    const activeUserName = verifiedUser?.name || existing?.lastUserName;
    const activeUserEmail = verifiedUser?.email || existing?.lastUserEmail;

    const entry: VisitLogEntry = {
      id: `v_${crypto.randomUUID()}`,
      visitorId: rawId,
      visitedAt: now,
      device,
      page,
      isSignedIn: Boolean(activeUserUid),
      ...(activeUserUid ? { userUid: activeUserUid } : {}),
      ...(activeUserName ? { userName: activeUserName } : {}),
      ...(activeUserEmail ? { userEmail: activeUserEmail } : {}),
    };
    siteAnalytics.recentVisits.unshift(entry);
    if (siteAnalytics.recentVisits.length > MAX_RECENT_VISITS) {
      siteAnalytics.recentVisits = siteAnalytics.recentVisits.slice(0, MAX_RECENT_VISITS);
    }

    saveSiteAnalytics(siteAnalytics);
    res.json({ ok: true });
  });

  // Authenticated: Link a verified signed-in user to their visitorId without double-counting page views
  app.post('/api/analytics/identify', requireAuth, (req: AuthRequest, res) => {
    const rawId = typeof req.body?.visitorId === 'string' ? req.body.visitorId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{8,128}$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid visitor identifier.' });
      return;
    }

    const uid = req.user!.uid;
    const email =
      typeof req.user?.email === 'string' ? req.user.email.trim().slice(0, 160) : undefined;
    const rawName =
      typeof req.user?.name === 'string' && req.user.name.trim()
        ? req.user.name.trim()
        : email
          ? email.split('@')[0]
          : undefined;
    const name = rawName ? rawName.slice(0, 120) : undefined;
    const device = parseDeviceLabel(String(req.headers['user-agent'] || ''));
    const page = sanitizePagePath(req.body?.page);
    const now = new Date().toISOString();

    const existing = siteAnalytics.uniqueVisitors[rawId];
    if (existing) {
      existing.lastSeenAt = now;
      existing.lastDevice = device;
      existing.lastPage = page;
      existing.lastUserUid = uid;
      if (name) existing.lastUserName = name;
      if (email) existing.lastUserEmail = email;
    } else {
      siteAnalytics.uniqueVisitors[rawId] = {
        firstSeenAt: now,
        lastSeenAt: now,
        visits: 1,
        lastDevice: device,
        lastPage: page,
        lastUserUid: uid,
        ...(name ? { lastUserName: name } : {}),
        ...(email ? { lastUserEmail: email } : {}),
      };
    }

    // Backfill the most recent anonymous visit from this same visitorId so the log shows who visited
    const latestFromVisitor = siteAnalytics.recentVisits.find((v) => v.visitorId === rawId);
    if (latestFromVisitor && !latestFromVisitor.isSignedIn) {
      latestFromVisitor.isSignedIn = true;
      latestFromVisitor.userUid = uid;
      if (name) latestFromVisitor.userName = name;
      if (email) latestFromVisitor.userEmail = email;
    } else if (!latestFromVisitor || latestFromVisitor.userUid !== uid) {
      siteAnalytics.recentVisits.unshift({
        id: `v_${crypto.randomUUID()}`,
        visitorId: rawId,
        visitedAt: now,
        device,
        page,
        isSignedIn: true,
        userUid: uid,
        ...(name ? { userName: name } : {}),
        ...(email ? { userEmail: email } : {}),
      });
      if (siteAnalytics.recentVisits.length > MAX_RECENT_VISITS) {
        siteAnalytics.recentVisits = siteAnalytics.recentVisits.slice(0, MAX_RECENT_VISITS);
      }
    }

    saveSiteAnalytics(siteAnalytics);
    res.json({ ok: true });
  });

  // Admin-only: Real site view, unique visitor analytics, and recent visitor log
  app.get('/api/admin/analytics', requireAdmin, (_req: AuthRequest, res) => {
    const todayKey = getManilaDateKey();
    const visitorEntries = Object.entries(siteAnalytics.uniqueVisitors);

    const signedInByUid = new Map<
      string,
      {
        uid: string;
        name: string;
        email: string;
        lastSeenAt: string;
        visits: number;
        lastDevice: string;
        lastPage: string;
      }
    >();

    for (const [, rec] of visitorEntries) {
      if (!rec.lastUserUid) continue;
      const prev = signedInByUid.get(rec.lastUserUid);
      if (!prev) {
        signedInByUid.set(rec.lastUserUid, {
          uid: rec.lastUserUid,
          name: rec.lastUserName || rec.lastUserEmail?.split('@')[0] || 'Customer',
          email: rec.lastUserEmail || '',
          lastSeenAt: rec.lastSeenAt,
          visits: rec.visits || 1,
          lastDevice: rec.lastDevice || 'Web Browser',
          lastPage: rec.lastPage || '/',
        });
      } else {
        prev.visits += rec.visits || 1;
        if (rec.lastSeenAt > prev.lastSeenAt) {
          prev.lastSeenAt = rec.lastSeenAt;
          prev.lastDevice = rec.lastDevice || prev.lastDevice;
          prev.lastPage = rec.lastPage || prev.lastPage;
          if (rec.lastUserName) prev.name = rec.lastUserName;
          if (rec.lastUserEmail) prev.email = rec.lastUserEmail;
        }
      }
    }

    const signedInVisitors = Array.from(signedInByUid.values()).sort((a, b) =>
      b.lastSeenAt.localeCompare(a.lastSeenAt),
    );

    const recentVisits = siteAnalytics.recentVisits.slice(0, 100).map((entry) => {
      const rec = siteAnalytics.uniqueVisitors[entry.visitorId];
      return {
        id: entry.id,
        visitorLabel: maskVisitorId(entry.visitorId),
        visitedAt: entry.visitedAt,
        device: entry.device || 'Web Browser',
        page: entry.page || '/',
        visitsCount: rec?.visits || 1,
        isSignedIn: Boolean(entry.isSignedIn),
        userUid: entry.userUid,
        userName: entry.userName,
        userEmail: entry.userEmail,
      };
    });

    res.json({
      totalPageViews: siteAnalytics.totalPageViews,
      uniqueVisitors: visitorEntries.length,
      todayViews: siteAnalytics.dailyViews[todayKey] || 0,
      lastVisitAt: siteAnalytics.lastVisitAt,
      signedInVisitorsCount: signedInVisitors.length,
      signedInVisitors,
      recentVisits,
    });
  });

  // Public: Published Featured Clients
  app.get('/api/featured-clients', (_req, res) => {
    const published = sortFeaturedClients(featuredClients.filter((c) => c.active));
    res.json({ clients: published });
  });

  // Admin: All Featured Clients (including hidden drafts)
  app.get('/api/admin/featured-clients', requireAdmin, (_req: AuthRequest, res) => {
    res.json({ clients: sortFeaturedClients(featuredClients) });
  });

  // Admin: Upload Featured Client Photo (JPG/PNG/WEBP, <=5MB, magic-byte validated)
  app.post(
    '/api/uploads/featured-client-image',
    requireAdmin,
    uploadMiddleware.single('file'),
    (req: AuthRequest, res) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No image file uploaded.' });
        return;
      }
      const ext = resolveUploadExtension(file.originalname, file.mimetype, IMAGE_ALLOWED_EXTS);
      if (!ext) {
        res.status(400).json({ error: 'Only JPG, PNG, and WEBP images are allowed.' });
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Client photo must be 5MB or smaller.' });
        return;
      }
      if (!matchesImageMagicBytes(file.buffer, ext)) {
        res.status(400).json({ error: 'Uploaded file does not match a valid image format.' });
        return;
      }

      const storedName = `client_${crypto.randomUUID()}${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, storedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }

      try {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
        fs.writeFileSync(targetPath, file.buffer);
      } catch (err) {
        console.error('Featured client image write error:', err);
        res.status(500).json({ error: 'Unable to save client photo. Please try again.' });
        return;
      }
      res.json({
        fileName: path.basename(file.originalname || storedName).slice(0, 180),
        storedName,
        fileUrl: `/api/uploads/${storedName}`,
        mimeType: inferMimeType(ext, file.mimetype),
        fileSize: file.size,
      });
    },
  );

  // Admin: Create Featured Client
  app.post('/api/admin/featured-clients', requireAdmin, (req: AuthRequest, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim().slice(0, 120);
    const role = String(body.role || '').trim().slice(0, 120);
    const badgeLabel = String(body.badgeLabel || 'Featured Client').trim().slice(0, 100);
    const description = String(body.description || '').trim().slice(0, 800);
    const quote = String(body.quote || '').trim().slice(0, 400);
    const imageUrl = String(body.imageUrl || '').trim();
    const socialUrl = String(body.socialUrl || '').trim();
    const active = body.active !== false;
    const isSpotlight = Boolean(body.isSpotlight);
    const approvedConfirmed = Boolean(body.approvedConfirmed);

    if (!name) {
      res.status(400).json({ error: 'Client name is required.' });
      return;
    }
    if (!role) {
      res.status(400).json({ error: 'Client role or title is required.' });
      return;
    }
    if (!description) {
      res.status(400).json({ error: 'Please add a short story or description.' });
      return;
    }
    if (!isSafeClientImageUrl(imageUrl)) {
      res.status(400).json({ error: 'Please upload a valid photo or provide a valid https:// image URL.' });
      return;
    }
    if (!isSafeOptionalHttpUrl(socialUrl)) {
      res.status(400).json({ error: 'Social link must start with https:// or http://.' });
      return;
    }
    if (!approvedConfirmed) {
      res.status(400).json({
        error: 'Please confirm that this is an approved photo with permission to publish.',
      });
      return;
    }

    const now = new Date().toISOString();
    const nextOrder =
      featuredClients.reduce((max, c) => Math.max(max, Number(c.sortOrder || 0)), -1) + 1;

    if (isSpotlight) {
      featuredClients = featuredClients.map((c) => ({ ...c, isSpotlight: false }));
    }

    const record: FeaturedClientRecord = {
      id: `client_${crypto.randomUUID().slice(0, 12)}`,
      name,
      role,
      badgeLabel: badgeLabel || 'Featured Client',
      description,
      quote,
      imageUrl,
      socialUrl,
      isSpotlight,
      active,
      sortOrder: nextOrder,
      approvedConfirmed: true,
      createdAt: now,
      updatedAt: now,
      updatedBy: req.user?.email || 'admin',
    };

    featuredClients.push(record);
    saveFeaturedClients(featuredClients);
    res.status(201).json({ client: record, clients: sortFeaturedClients(featuredClients) });
  });

  // Admin: Reorder Featured Clients
  app.post('/api/admin/featured-clients/reorder', requireAdmin, (req: AuthRequest, res) => {
    const orderedIds = Array.isArray(req.body?.orderedIds)
      ? (req.body.orderedIds as unknown[]).filter((v): v is string => typeof v === 'string')
      : [];
    if (orderedIds.length === 0) {
      res.status(400).json({ error: 'orderedIds array is required.' });
      return;
    }
    const rankMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => {
      if (!rankMap.has(id)) rankMap.set(id, idx);
    });
    const now = new Date().toISOString();
    let fallbackIdx = orderedIds.length;
    featuredClients = featuredClients.map((c) => ({
      ...c,
      sortOrder: rankMap.has(c.id) ? rankMap.get(c.id)! : fallbackIdx++,
      updatedAt: now,
      updatedBy: req.user?.email || c.updatedBy,
    }));
    saveFeaturedClients(featuredClients);
    res.json({ clients: sortFeaturedClients(featuredClients) });
  });

  // Admin: Update Featured Client
  app.put('/api/admin/featured-clients/:id', requireAdmin, (req: AuthRequest, res) => {
    const id = String(req.params.id || '').trim();
    const index = featuredClients.findIndex((c) => c.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Featured client not found.' });
      return;
    }

    const current = featuredClients[index];
    const body = req.body || {};
    const name = body.name !== undefined ? String(body.name).trim().slice(0, 120) : current.name;
    const role = body.role !== undefined ? String(body.role).trim().slice(0, 120) : current.role;
    const badgeLabel =
      body.badgeLabel !== undefined
        ? String(body.badgeLabel).trim().slice(0, 100) || 'Featured Client'
        : current.badgeLabel;
    const description =
      body.description !== undefined
        ? String(body.description).trim().slice(0, 800)
        : current.description;
    const quote =
      body.quote !== undefined ? String(body.quote).trim().slice(0, 400) : current.quote || '';
    const imageUrl =
      body.imageUrl !== undefined ? String(body.imageUrl).trim() : current.imageUrl;
    const socialUrl =
      body.socialUrl !== undefined ? String(body.socialUrl).trim() : current.socialUrl || '';
    const active = body.active !== undefined ? Boolean(body.active) : current.active;
    const isSpotlight =
      body.isSpotlight !== undefined ? Boolean(body.isSpotlight) : current.isSpotlight;
    const approvedConfirmed =
      body.approvedConfirmed !== undefined
        ? Boolean(body.approvedConfirmed)
        : current.approvedConfirmed;

    if (!name || !role || !description) {
      res.status(400).json({ error: 'Name, role, and description are required.' });
      return;
    }
    if (!isSafeClientImageUrl(imageUrl)) {
      res.status(400).json({ error: 'Please upload a valid photo or provide a valid https:// image URL.' });
      return;
    }
    if (!isSafeOptionalHttpUrl(socialUrl)) {
      res.status(400).json({ error: 'Social link must start with https:// or http://.' });
      return;
    }
    if (active && !approvedConfirmed) {
      res.status(400).json({
        error: 'Please confirm that this is an approved photo with permission to publish.',
      });
      return;
    }

    const oldImageUrl = current.imageUrl;
    if (isSpotlight) {
      featuredClients = featuredClients.map((c) => ({ ...c, isSpotlight: false }));
    }

    const updated: FeaturedClientRecord = {
      ...current,
      name,
      role,
      badgeLabel,
      description,
      quote,
      imageUrl,
      socialUrl,
      active,
      isSpotlight,
      approvedConfirmed,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user?.email || 'admin',
    };

    const nextIdx = featuredClients.findIndex((c) => c.id === id);
    if (nextIdx !== -1) {
      featuredClients[nextIdx] = updated;
    }
    saveFeaturedClients(featuredClients);

    if (oldImageUrl && oldImageUrl !== imageUrl) {
      removeLocalClientImageIfUnused(oldImageUrl, id);
    }

    res.json({ client: updated, clients: sortFeaturedClients(featuredClients) });
  });

  // Admin: Delete Featured Client
  app.delete('/api/admin/featured-clients/:id', requireAdmin, (req: AuthRequest, res) => {
    const id = String(req.params.id || '').trim();
    const target = featuredClients.find((c) => c.id === id);
    if (!target) {
      res.status(404).json({ error: 'Featured client not found.' });
      return;
    }

    featuredClients = featuredClients.filter((c) => c.id !== id);
    if (target.isSpotlight && featuredClients.length > 0) {
      const nextSpotlight =
        sortFeaturedClients(featuredClients.filter((c) => c.active))[0] ||
        sortFeaturedClients(featuredClients)[0];
      if (nextSpotlight) {
        featuredClients = featuredClients.map((c) =>
          c.id === nextSpotlight.id ? { ...c, isSpotlight: true } : c,
        );
      }
    }
    saveFeaturedClients(featuredClients);
    removeLocalClientImageIfUnused(target.imageUrl, id);

    res.json({ ok: true, clients: sortFeaturedClients(featuredClients) });
  });

  // =========================================================================
  // Email Automation Engine & Routes (Registered + Order Placed + Order Status)
  // =========================================================================
  type EmailEventType = 'REGISTERED' | 'ORDER_PLACED' | 'ORDER_STATUS' | 'TEST';
  type EmailProviderKind = 'resend' | 'smtp' | 'none';
  type EmailSendStatus = 'SENT' | 'SKIPPED_NOT_CONFIGURED' | 'SKIPPED_DISABLED' | 'FAILED';

  const VALID_ORDER_STATUS_SET = new Set<string>([
    'PENDING',
    'PENDING VERIFICATION',
    'PAYMENT CONFIRMED',
    'PROCESSING',
    'DESIGNING',
    'PRINTING',
    'READY FOR PICKUP',
    'OUT FOR DELIVERY',
    'COMPLETED',
    'CANCELLED',
  ]);

  interface EmailSettingsState {
    senderName: string;
    replyToEmail: string;
    welcomeEnabled: boolean;
    welcomeSubject: string;
    welcomeBody: string;
    orderPlacedEnabled: boolean;
    orderPlacedSubject: string;
    orderPlacedBody: string;
    orderStatusEnabled: boolean;
    orderStatusSubject: string;
    orderStatusBody: string;
    enabledOrderStatuses: string[];
    updatedAt: string;
    updatedBy?: string;
  }

  interface EmailLogRecord {
    id: string;
    eventType: EmailEventType;
    recipient: string;
    subject: string;
    orderCode?: string;
    orderStatus?: string;
    status: EmailSendStatus;
    provider: EmailProviderKind;
    messageId?: string;
    error?: string;
    createdAt: string;
  }

  interface EmailAutomationStore {
    settings: EmailSettingsState;
    sentWelcomeUids: string[];
    logs: EmailLogRecord[];
  }

  const DEFAULT_EMAIL_SETTINGS: EmailSettingsState = {
    senderName: "JM's Layout and Printing Services",
    replyToEmail: '',
    welcomeEnabled: true,
    welcomeSubject: "Welcome to {{businessName}}, {{name}}!",
    welcomeBody: [
      'Hi {{name}},',
      '',
      'Thank you for creating an account with {{businessName}}. Your studio account is now ready!',
      '',
      'You can browse our printing services, upload your layout files, place custom orders, and track every order live from your My Orders page.',
      '',
      'Need help with a layout or rush print? Just reply to this email or visit our website anytime.',
      '',
      'Warm regards,',
      '{{businessName}}',
    ].join('\n'),
    orderPlacedEnabled: true,
    orderPlacedSubject: 'Order Received: {{orderCode}} — {{businessName}}',
    orderPlacedBody: [
      'Hi {{name}},',
      '',
      'We have received your order {{orderCode}}!',
      'Current Status: {{status}}',
      'Payment Status: {{paymentStatus}}',
      'Estimated Total: {{total}}',
      '',
      '{{note}}',
      '',
      'You can check live updates and upload/approve proofs anytime under My Orders.',
      '',
      'Thank you for choosing {{businessName}}!',
    ].join('\n'),
    orderStatusEnabled: true,
    orderStatusSubject: 'Order {{orderCode}} Update: {{status}}',
    orderStatusBody: [
      'Hi {{name}},',
      '',
      'There is a new update for your order {{orderCode}}.',
      'Order Status: {{status}}',
      'Payment Status: {{paymentStatus}}',
      'Order Total: {{total}}',
      'Pickup / Target Date: {{pickupDate}}',
      '',
      '{{note}}',
      '',
      'Thank you for trusting {{businessName}}!',
    ].join('\n'),
    enabledOrderStatuses: [
      'PENDING VERIFICATION',
      'PAYMENT CONFIRMED',
      'DESIGNING',
      'PRINTING',
      'READY FOR PICKUP',
      'OUT FOR DELIVERY',
      'COMPLETED',
      'CANCELLED',
    ],
    updatedAt: new Date().toISOString(),
  };

  function loadEmailAutomationStore(): EmailAutomationStore {
    try {
      if (fs.existsSync(EMAIL_AUTOMATION_FILE)) {
        const raw = fs.readFileSync(EMAIL_AUTOMATION_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<EmailAutomationStore>;
        const rawSettings = (parsed.settings || {}) as Partial<EmailSettingsState>;
        const mergedStatuses = Array.isArray(rawSettings.enabledOrderStatuses)
          ? rawSettings.enabledOrderStatuses.filter((s) => typeof s === 'string' && VALID_ORDER_STATUS_SET.has(s))
          : DEFAULT_EMAIL_SETTINGS.enabledOrderStatuses;
        return {
          settings: {
            ...DEFAULT_EMAIL_SETTINGS,
            ...rawSettings,
            enabledOrderStatuses: mergedStatuses,
          },
          sentWelcomeUids: Array.isArray(parsed.sentWelcomeUids)
            ? parsed.sentWelcomeUids.filter((id): id is string => typeof id === 'string').slice(-5000)
            : [],
          logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 200) : [],
        };
      }
    } catch (err) {
      console.error('Failed to read email automation store:', err);
    }
    return {
      settings: { ...DEFAULT_EMAIL_SETTINGS },
      sentWelcomeUids: [],
      logs: [],
    };
  }

  function saveEmailAutomationStore(store: EmailAutomationStore): void {
    try {
      if (store.logs.length > 200) store.logs = store.logs.slice(0, 200);
      if (store.sentWelcomeUids.length > 5000) {
        store.sentWelcomeUids = store.sentWelcomeUids.slice(-5000);
      }
      fs.writeFileSync(EMAIL_AUTOMATION_FILE, JSON.stringify(store, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to save email automation store:', err);
    }
  }

  let emailStore = loadEmailAutomationStore();

  function stripHeaderChars(raw: string): string {
    return String(raw || '').replace(/[\r\n\0]+/g, ' ').trim();
  }

  function isValidEmailAddress(raw: string): boolean {
    const clean = stripHeaderChars(raw);
    if (!clean || clean.length > 160) return false;
    return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(clean);
  }

  function extractBareEmail(raw: string): string {
    const match = raw.match(/<([^>]+)>/);
    return (match ? match[1] : raw).trim();
  }

  function getEmailProviderStatus(): {
    configured: boolean;
    provider: EmailProviderKind;
    fromAddress: string;
    label: string;
  } {
    const resendKey = process.env.RESEND_API_KEY?.trim();
    const envFrom = stripHeaderChars(process.env.EMAIL_FROM || '');
    if (resendKey) {
      return {
        configured: true,
        provider: 'resend',
        fromAddress: envFrom || 'onboarding@resend.dev',
        label: 'Resend API (Live)',
      };
    }

    const smtpHost = process.env.SMTP_HOST?.trim();
    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS?.trim();
    if (smtpHost && smtpUser && smtpPass) {
      return {
        configured: true,
        provider: 'smtp',
        fromAddress: envFrom || smtpUser,
        label: 'SMTP Server (Live)',
      };
    }

    return {
      configured: false,
      provider: 'none',
      fromAddress: envFrom || '',
      label: 'Not Configured',
    };
  }

  function interpolateTemplate(template: string, vars: Record<string, string>): string {
    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
      return vars[key] ?? '';
    });
  }

  function formatPhpServer(amount?: number): string {
    if (typeof amount !== 'number' || !Number.isFinite(amount)) return 'To be confirmed';
    return `₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function renderBrandedEmailHtml(params: {
    title: string;
    bodyText: string;
    orderCode?: string;
    orderStatus?: string;
    paymentStatus?: string;
    ctaLabel: string;
    ctaUrl: string;
    businessName: string;
  }): string {
    const safeTitle = escapeHtml(params.title);
    const safeBusiness = escapeHtml(params.businessName);
    const safeCtaLabel = escapeHtml(params.ctaLabel);
    const safeCtaUrl = /^https?:\/\//i.test(params.ctaUrl) ? escapeHtml(params.ctaUrl) : '#';
    const bodyHtml = escapeHtml(params.bodyText)
      .replace(/\n{3,}/g, '\n\n')
      .split('\n')
      .map((line) => (line.trim() === '' ? '<div style="height:10px"></div>' : `<p style="margin:0 0 6px;line-height:1.6;color:#29232A;font-size:14px;">${line}</p>`))
      .join('');

    const badgeBlock =
      params.orderCode || params.orderStatus
        ? `<div style="margin:18px 0;padding:14px 16px;background:#FFF5F8;border:1px solid #FCE4EC;border-radius:14px;">
            ${params.orderCode ? `<div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#9F1239;font-weight:700;">Order Code</div><div style="font-size:16px;font-weight:700;color:#29232A;font-family:ui-monospace,monospace;margin-bottom:${params.orderStatus || params.paymentStatus ? '8px' : '0'};">${escapeHtml(params.orderCode)}</div>` : ''}
            ${params.orderStatus ? `<div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#F43F78;color:#FFFFFF;font-size:11px;font-weight:700;letter-spacing:0.04em;margin-right:6px;">${escapeHtml(params.orderStatus)}</div>` : ''}
            ${params.paymentStatus ? `<div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#FFFFFF;border:1px solid #F9A8D4;color:#831843;font-size:11px;font-weight:700;letter-spacing:0.04em;">Payment: ${escapeHtml(params.paymentStatus)}</div>` : ''}
          </div>`
        : '';

    return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:24px 12px;background:#FFF9FC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #FCE4EC;border-radius:22px;overflow:hidden;box-shadow:0 16px 36px -20px rgba(244,63,120,0.28);">
    <div style="padding:22px 26px;background:linear-gradient(135deg,#F43F78 0%,#FB7185 100%);color:#FFFFFF;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;opacity:0.9;">Official Notification</div>
      <div style="font-size:20px;font-weight:700;margin-top:4px;">${safeBusiness}</div>
    </div>
    <div style="padding:24px 26px;">
      <h1 style="margin:0 0 12px;font-size:18px;font-weight:700;color:#29232A;">${safeTitle}</h1>
      ${badgeBlock}
      <div style="margin-top:12px;">${bodyHtml}</div>
      <div style="margin-top:22px;">
        <a href="${safeCtaUrl}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#29232A;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:600;">${safeCtaLabel}</a>
      </div>
    </div>
    <div style="padding:14px 26px;background:#FFF9FC;border-top:1px solid #FCE4EC;font-size:11px;color:#7B6D78;line-height:1.5;">
      Sent automatically by ${safeBusiness}. Official Registry ID: ${escapeHtml(siteSealKey.registryId)}.
    </div>
  </div>
</body>
</html>`;
  }

  function appendEmailLog(entry: Omit<EmailLogRecord, 'id' | 'createdAt'>): EmailLogRecord {
    const record: EmailLogRecord = {
      ...entry,
      id: `mail_${crypto.randomUUID().slice(0, 12)}`,
      createdAt: new Date().toISOString(),
    };
    emailStore.logs.unshift(record);
    saveEmailAutomationStore(emailStore);
    return record;
  }

  async function dispatchTransactionalEmail(params: {
    eventType: EmailEventType;
    recipient: string;
    subject: string;
    textBody: string;
    htmlBody: string;
    orderCode?: string;
    orderStatus?: string;
  }): Promise<{ status: EmailSendStatus; provider: EmailProviderKind; messageId?: string; error?: string }> {
    const recipient = stripHeaderChars(params.recipient);
    const subject = stripHeaderChars(params.subject).slice(0, 180) || "Update from JM's Layout and Printing Services";
    const statusInfo = getEmailProviderStatus();

    if (!isValidEmailAddress(recipient)) {
      const error = 'Invalid recipient email address.';
      appendEmailLog({
        eventType: params.eventType,
        recipient: recipient.slice(0, 160),
        subject,
        orderCode: params.orderCode,
        orderStatus: params.orderStatus,
        status: 'FAILED',
        provider: statusInfo.provider,
        error,
      });
      return { status: 'FAILED', provider: statusInfo.provider, error };
    }

    if (!statusInfo.configured) {
      const error = 'No email provider configured yet. Add RESEND_API_KEY or SMTP_* secrets in Settings → Secrets.';
      appendEmailLog({
        eventType: params.eventType,
        recipient,
        subject,
        orderCode: params.orderCode,
        orderStatus: params.orderStatus,
        status: 'SKIPPED_NOT_CONFIGURED',
        provider: 'none',
        error,
      });
      return { status: 'SKIPPED_NOT_CONFIGURED', provider: 'none', error };
    }

    const senderName = stripHeaderChars(emailStore.settings.senderName || "JM's Layout and Printing Services").slice(0, 80);
    const fromEmailBare = extractBareEmail(statusInfo.fromAddress);
    const formattedFrom = fromEmailBare ? `"${senderName.replace(/"/g, '')}" <${fromEmailBare}>` : statusInfo.fromAddress;
    const replyTo = isValidEmailAddress(emailStore.settings.replyToEmail)
      ? stripHeaderChars(emailStore.settings.replyToEmail)
      : undefined;

    try {
      if (statusInfo.provider === 'resend') {
        const resendKey = process.env.RESEND_API_KEY!.trim();
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: formattedFrom,
            to: [recipient],
            subject,
            text: params.textBody,
            html: params.htmlBody,
            ...(replyTo ? { reply_to: replyTo } : {}),
          }),
        });
        const json = (await resp.json().catch(() => ({}))) as { id?: string; message?: string; error?: { message?: string } };
        if (!resp.ok) {
          throw new Error(json?.message || json?.error?.message || `Resend returned HTTP ${resp.status}`);
        }
        const messageId = String(json.id || '');
        appendEmailLog({
          eventType: params.eventType,
          recipient,
          subject,
          orderCode: params.orderCode,
          orderStatus: params.orderStatus,
          status: 'SENT',
          provider: 'resend',
          messageId,
        });
        return { status: 'SENT', provider: 'resend', messageId };
      }

      // Option B: Standard SMTP via nodemailer
      const smtpHost = process.env.SMTP_HOST!.trim();
      const smtpPort = Math.min(65535, Math.max(1, Number(process.env.SMTP_PORT || 587) || 587));
      const smtpSecure =
        String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || smtpPort === 465;
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        auth: {
          user: process.env.SMTP_USER!.trim(),
          pass: process.env.SMTP_PASS!.trim(),
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });

      const info = await transporter.sendMail({
        from: formattedFrom,
        to: recipient,
        subject,
        text: params.textBody,
        html: params.htmlBody,
        ...(replyTo ? { replyTo } : {}),
      });

      const messageId = String(info.messageId || '');
      appendEmailLog({
        eventType: params.eventType,
        recipient,
        subject,
        orderCode: params.orderCode,
        orderStatus: params.orderStatus,
        status: 'SENT',
        provider: 'smtp',
        messageId,
      });
      return { status: 'SENT', provider: 'smtp', messageId };
    } catch (err) {
      const error = (err instanceof Error ? err.message : 'Email delivery failed.').slice(0, 300);
      console.error('Transactional email delivery error:', error);
      appendEmailLog({
        eventType: params.eventType,
        recipient,
        subject,
        orderCode: params.orderCode,
        orderStatus: params.orderStatus,
        status: 'FAILED',
        provider: statusInfo.provider,
        error,
      });
      return { status: 'FAILED', provider: statusInfo.provider, error };
    }
  }

  // Trigger: New Customer Account Registered (recipient strictly locked to req.user.email, deduped per uid)
  app.post('/api/email/registered', requireAuth, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const recipient = stripHeaderChars(req.user!.email || '');
    if (!recipient || !isValidEmailAddress(recipient)) {
      res.status(400).json({ error: 'Authenticated account has no valid email address.' });
      return;
    }
    if (emailStore.sentWelcomeUids.includes(uid)) {
      res.json({ ok: true, alreadySent: true });
      return;
    }

    const name = stripHeaderChars(String(req.body?.name || recipient.split('@')[0] || 'Customer')).slice(0, 120);
    if (!emailStore.settings.welcomeEnabled) {
      res.json({ ok: true, status: 'SKIPPED_DISABLED' });
      return;
    }

    const vars = {
      name,
      businessName: emailStore.settings.senderName || "JM's Layout and Printing Services",
    };
    const subject = interpolateTemplate(emailStore.settings.welcomeSubject, vars);
    const textBody = interpolateTemplate(emailStore.settings.welcomeBody, vars);
    const ctaUrl = getBaseUrl(req);
    const htmlBody = renderBrandedEmailHtml({
      title: subject,
      bodyText: textBody,
      ctaLabel: 'Browse Printing Services',
      ctaUrl,
      businessName: vars.businessName,
    });

    const result = await dispatchTransactionalEmail({
      eventType: 'REGISTERED',
      recipient,
      subject,
      textBody,
      htmlBody,
    });

    if (result.status === 'SENT' || result.status === 'SKIPPED_NOT_CONFIGURED') {
      emailStore.sentWelcomeUids.push(uid);
      saveEmailAutomationStore(emailStore);
    }

    res.json({ ok: true, ...result });
  });

  // Trigger: New Order Placed Confirmation (recipient strictly locked to req.user.email)
  app.post('/api/email/order-placed', requireAuth, async (req: AuthRequest, res) => {
    const recipient = stripHeaderChars(req.user!.email || '');
    if (!recipient || !isValidEmailAddress(recipient)) {
      res.status(400).json({ error: 'Authenticated account has no valid email address.' });
      return;
    }
    if (!emailStore.settings.orderPlacedEnabled) {
      res.json({ ok: true, status: 'SKIPPED_DISABLED' });
      return;
    }

    const body = req.body || {};
    const orderCode = stripHeaderChars(String(body.orderCode || '')).slice(0, 40);
    if (!orderCode) {
      res.status(400).json({ error: 'orderCode is required.' });
      return;
    }
    const customerName = stripHeaderChars(String(body.customerName || recipient.split('@')[0] || 'Customer')).slice(0, 120);
    const orderStatus = stripHeaderChars(String(body.orderStatus || 'PENDING')).slice(0, 40);
    const paymentStatus = stripHeaderChars(String(body.paymentStatus || 'UNPAID')).slice(0, 40);
    const totalAmount = typeof body.totalAmount === 'number' && Number.isFinite(body.totalAmount) ? body.totalAmount : undefined;
    const note = String(body.note || '').trim().slice(0, 400);

    const vars = {
      name: customerName,
      orderCode,
      status: orderStatus,
      paymentStatus,
      total: formatPhpServer(totalAmount),
      pickupDate: 'To be confirmed',
      note: note || 'Our team will review your order details shortly.',
      businessName: emailStore.settings.senderName || "JM's Layout and Printing Services",
    };

    const subject = interpolateTemplate(emailStore.settings.orderPlacedSubject, vars);
    const textBody = interpolateTemplate(emailStore.settings.orderPlacedBody, vars);
    const htmlBody = renderBrandedEmailHtml({
      title: subject,
      bodyText: textBody,
      orderCode,
      orderStatus,
      paymentStatus,
      ctaLabel: 'Track My Order',
      ctaUrl: `${getBaseUrl(req)}/`,
      businessName: vars.businessName,
    });

    const result = await dispatchTransactionalEmail({
      eventType: 'ORDER_PLACED',
      recipient,
      subject,
      textBody,
      htmlBody,
      orderCode,
      orderStatus,
    });

    res.json({ ok: true, ...result });
  });

  // Trigger: Admin Order Status Update Email
  app.post('/api/email/order-status', requireAdmin, async (req: AuthRequest, res) => {
    if (!emailStore.settings.orderStatusEnabled) {
      res.json({ ok: true, status: 'SKIPPED_DISABLED' });
      return;
    }

    const body = req.body || {};
    const recipient = stripHeaderChars(String(body.recipientEmail || '')).slice(0, 160);
    const orderCode = stripHeaderChars(String(body.orderCode || '')).slice(0, 40);
    const orderStatus = stripHeaderChars(String(body.orderStatus || '')).toUpperCase().slice(0, 40);
    const paymentStatus = stripHeaderChars(String(body.paymentStatus || '')).toUpperCase().slice(0, 40);
    const forceSend = Boolean(body.forceSend);

    if (!orderCode || !orderStatus) {
      res.status(400).json({ error: 'orderCode and orderStatus are required.' });
      return;
    }
    if (!isValidEmailAddress(recipient)) {
      res.status(400).json({ error: 'Valid customer recipientEmail is required.' });
      return;
    }

    if (
      !forceSend &&
      VALID_ORDER_STATUS_SET.has(orderStatus) &&
      !emailStore.settings.enabledOrderStatuses.includes(orderStatus)
    ) {
      res.json({ ok: true, status: 'SKIPPED_DISABLED', reason: `Email automation disabled for status ${orderStatus}.` });
      return;
    }

    const customerName = stripHeaderChars(String(body.customerName || 'Valued Customer')).slice(0, 120);
    const totalAmount = typeof body.totalAmount === 'number' && Number.isFinite(body.totalAmount) ? body.totalAmount : undefined;
    const pickupDate = stripHeaderChars(String(body.pickupDate || '')).slice(0, 40);
    const note = String(body.note || '').trim().slice(0, 450);

    const vars = {
      name: customerName,
      orderCode,
      status: orderStatus,
      paymentStatus: paymentStatus || 'UNCHANGED',
      total: formatPhpServer(totalAmount),
      pickupDate: pickupDate || 'To be confirmed',
      note: note || 'Check your My Orders page anytime for full order details and updates.',
      businessName: emailStore.settings.senderName || "JM's Layout and Printing Services",
    };

    const subject = interpolateTemplate(emailStore.settings.orderStatusSubject, vars);
    const textBody = interpolateTemplate(emailStore.settings.orderStatusBody, vars);
    const htmlBody = renderBrandedEmailHtml({
      title: subject,
      bodyText: textBody,
      orderCode,
      orderStatus,
      paymentStatus: paymentStatus || undefined,
      ctaLabel: 'View Order Details',
      ctaUrl: `${getBaseUrl(req)}/`,
      businessName: vars.businessName,
    });

    const result = await dispatchTransactionalEmail({
      eventType: 'ORDER_STATUS',
      recipient,
      subject,
      textBody,
      htmlBody,
      orderCode,
      orderStatus,
    });

    res.json({ ok: true, ...result });
  });

  // Admin: Read Email Automation Settings, Provider Status & Delivery Logs
  app.get('/api/admin/email-settings', requireAdmin, (_req: AuthRequest, res) => {
    const provider = getEmailProviderStatus();
    const sentCount = emailStore.logs.filter((l) => l.status === 'SENT').length;
    const skippedCount = emailStore.logs.filter(
      (l) => l.status === 'SKIPPED_NOT_CONFIGURED' || l.status === 'SKIPPED_DISABLED',
    ).length;
    const failedCount = emailStore.logs.filter((l) => l.status === 'FAILED').length;

    res.json({
      settings: emailStore.settings,
      provider,
      logs: emailStore.logs.slice(0, 100),
      stats: {
        sentCount,
        skippedCount,
        failedCount,
        totalLogged: emailStore.logs.length,
        welcomedAccounts: emailStore.sentWelcomeUids.length,
      },
    });
  });

  // Admin: Update Email Automation Settings
  app.put('/api/admin/email-settings', requireAdmin, (req: AuthRequest, res) => {
    const body = req.body || {};
    const senderName = stripHeaderChars(String(body.senderName ?? emailStore.settings.senderName)).slice(0, 80);
    const replyToEmail = stripHeaderChars(String(body.replyToEmail ?? emailStore.settings.replyToEmail)).slice(0, 160);

    if (replyToEmail && !isValidEmailAddress(replyToEmail)) {
      res.status(400).json({ error: 'Reply-to email must be a valid email address.' });
      return;
    }

    const enabledOrderStatuses = Array.isArray(body.enabledOrderStatuses)
      ? (body.enabledOrderStatuses as unknown[]).filter(
          (s): s is string => typeof s === 'string' && VALID_ORDER_STATUS_SET.has(s),
        )
      : emailStore.settings.enabledOrderStatuses;

    emailStore.settings = {
      senderName: senderName || "JM's Layout and Printing Services",
      replyToEmail,
      welcomeEnabled: body.welcomeEnabled !== undefined ? Boolean(body.welcomeEnabled) : emailStore.settings.welcomeEnabled,
      welcomeSubject: stripHeaderChars(String(body.welcomeSubject ?? emailStore.settings.welcomeSubject)).slice(0, 160) || DEFAULT_EMAIL_SETTINGS.welcomeSubject,
      welcomeBody: String(body.welcomeBody ?? emailStore.settings.welcomeBody).trim().slice(0, 2000) || DEFAULT_EMAIL_SETTINGS.welcomeBody,
      orderPlacedEnabled: body.orderPlacedEnabled !== undefined ? Boolean(body.orderPlacedEnabled) : emailStore.settings.orderPlacedEnabled,
      orderPlacedSubject: stripHeaderChars(String(body.orderPlacedSubject ?? emailStore.settings.orderPlacedSubject)).slice(0, 160) || DEFAULT_EMAIL_SETTINGS.orderPlacedSubject,
      orderPlacedBody: String(body.orderPlacedBody ?? emailStore.settings.orderPlacedBody).trim().slice(0, 2000) || DEFAULT_EMAIL_SETTINGS.orderPlacedBody,
      orderStatusEnabled: body.orderStatusEnabled !== undefined ? Boolean(body.orderStatusEnabled) : emailStore.settings.orderStatusEnabled,
      orderStatusSubject: stripHeaderChars(String(body.orderStatusSubject ?? emailStore.settings.orderStatusSubject)).slice(0, 160) || DEFAULT_EMAIL_SETTINGS.orderStatusSubject,
      orderStatusBody: String(body.orderStatusBody ?? emailStore.settings.orderStatusBody).trim().slice(0, 2000) || DEFAULT_EMAIL_SETTINGS.orderStatusBody,
      enabledOrderStatuses,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user?.email || 'admin',
    };
    saveEmailAutomationStore(emailStore);

    res.json({
      settings: emailStore.settings,
      provider: getEmailProviderStatus(),
    });
  });

  // Admin: Send Test Email strictly to the signed-in admin's own verified email
  app.post('/api/admin/email-test', requireAdmin, async (req: AuthRequest, res) => {
    const recipient = stripHeaderChars(req.user?.email || '');
    if (!isValidEmailAddress(recipient)) {
      res.status(400).json({ error: 'Your signed-in admin account has no valid email address.' });
      return;
    }

    const businessName = emailStore.settings.senderName || "JM's Layout and Printing Services";
    const subject = `Test Email — ${businessName}`;
    const textBody = [
      `Hi ${recipient},`,
      '',
      `This is a test email from ${businessName} to confirm your email automation setup is working properly.`,
      '',
      `Registry ID: ${siteSealKey.registryId}`,
      `Sent at: ${new Date().toISOString()}`,
    ].join('\n');

    const htmlBody = renderBrandedEmailHtml({
      title: 'Email Automation Test Successful',
      bodyText: textBody,
      orderCode: 'TEST-SAMPLE',
      orderStatus: 'READY FOR PICKUP',
      paymentStatus: 'PAID',
      ctaLabel: 'Open Studio Website',
      ctaUrl: getBaseUrl(req),
      businessName,
    });

    const result = await dispatchTransactionalEmail({
      eventType: 'TEST',
      recipient,
      subject,
      textBody,
      htmlBody,
      orderCode: 'TEST-SAMPLE',
      orderStatus: 'TEST',
    });

    res.json({ ok: result.status === 'SENT', recipient, ...result });
  });

  // Admin: Clear Email Delivery Logs
  app.delete('/api/admin/email-logs', requireAdmin, (_req: AuthRequest, res) => {
    emailStore.logs = [];
    saveEmailAutomationStore(emailStore);
    res.json({ ok: true });
  });

  // =========================================================================
  // Local Username & Password Authentication (No Firebase Provider Setup Needed)
  // =========================================================================
  interface LocalAccountRecord {
    uid: string;
    username: string;
    usernameKey: string;
    displayName: string;
    email: string;
    passwordHash: string;
    createdAt: string;
    lastLoginAt: string;
  }

  interface LocalOrderItem {
    productId: string;
    productName: string;
    categoryName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    specifications?: string;
    files?: { fileName: string; fileUrl: string; mimeType?: string; fileSize?: number }[];
  }

  interface LocalOrderRecord {
    id: string;
    orderCode: string;
    userId: string;
    username: string;
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    fulfillmentType: string;
    deliveryOption: string;
    deliveryAddress: string;
    orderNotes: string;
    paymentMethod: string;
    paymentStatus: string;
    orderStatus: string;
    subtotal: number;
    designFee: number;
    rushFee: number;
    bulkDiscountAmount: number;
    bulkDiscountPercent: number;
    discountAmount: number;
    deliveryFee: number;
    totalAmount: number;
    itemCount: number;
    items: LocalOrderItem[];
    generalFiles?: { fileName: string; fileUrl: string; mimeType?: string; fileSize?: number }[];
    receiptUrl?: string;
    receiptFileName?: string;
    receiptMimeType?: string;
    customerNotification?: string;
    createdAt: string;
    updatedAt: string;
  }

  function loadJsonArray<T>(filePath: string): T[] {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
        if (Array.isArray(parsed)) return parsed as T[];
      }
    } catch (err) {
      console.error(`Failed to read ${filePath}:`, err);
    }
    return [];
  }

  function saveJsonArray<T>(filePath: string, data: T[]): boolean {
    const tmpPath = `${filePath}.${crypto.randomUUID().slice(0, 8)}.tmp`;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tmpPath, filePath);
      return true;
    } catch (err) {
      console.error(`Failed to save ${filePath}:`, err);
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
      return false;
    }
  }

  const localAccounts = loadJsonArray<LocalAccountRecord>(LOCAL_ACCOUNTS_FILE);
  const localOrders = loadJsonArray<LocalOrderRecord>(LOCAL_ORDERS_FILE);
  const localAuthAttempts = new Map<string, { count: number; resetAt: number }>();
  const LOCAL_AUTH_WINDOW_MS = 15 * 60 * 1000;
  const LOCAL_AUTH_MAX_ATTEMPTS = 12;
  const LOCAL_REG_MAX_ATTEMPTS = 30;

  function checkLocalAuthRateLimit(key: string, maxAttempts = LOCAL_AUTH_MAX_ATTEMPTS): boolean {
    const now = Date.now();
    const entry = localAuthAttempts.get(key);
    if (!entry || entry.resetAt <= now) return true;
    return entry.count < maxAttempts;
  }

  function recordLocalAuthFailure(key: string): void {
    const now = Date.now();
    const entry = localAuthAttempts.get(key);
    if (!entry || entry.resetAt <= now) {
      localAuthAttempts.set(key, { count: 1, resetAt: now + LOCAL_AUTH_WINDOW_MS });
    } else {
      entry.count += 1;
    }
  }

  app.post('/api/local-auth/register', async (req, res) => {
    const rawUsername = String(req.body?.username || '').trim();
    const usernameKey = rawUsername.toLowerCase();
    const password = String(req.body?.password || '');
    const displayName = String(req.body?.displayName || '').trim().slice(0, 100) || rawUsername;
    const rawEmail = stripHeaderChars(String(req.body?.email || '')).toLowerCase().slice(0, 160);

    const rateKey = `reg:${req.ip || 'unknown'}`;
    if (!checkLocalAuthRateLimit(rateKey, LOCAL_REG_MAX_ATTEMPTS)) {
      res.status(429).json({ error: 'Too many signup attempts. Please wait a few minutes and try again.' });
      return;
    }

    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(rawUsername)) {
      recordLocalAuthFailure(rateKey);
      res.status(400).json({
        error: 'Username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }
    if (rawEmail && !isValidEmailAddress(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
      return;
    }

    if (localAccounts.some((acc) => acc.usernameKey === usernameKey)) {
      res.status(409).json({ error: 'That username is already taken. Please choose another one or sign in.' });
      return;
    }

    const now = new Date().toISOString();
    const account: LocalAccountRecord = {
      uid: `local_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      username: rawUsername,
      usernameKey,
      displayName,
      email: rawEmail,
      passwordHash: hashPasswordScrypt(password),
      createdAt: now,
      lastLoginAt: now,
    };

    localAccounts.push(account);
    if (!saveJsonArray(LOCAL_ACCOUNTS_FILE, localAccounts)) {
      localAccounts.pop();
      res.status(500).json({ error: 'Unable to save your new account right now. Please try again.' });
      return;
    }

    // Trigger welcome email if optional email was provided and provider is configured
    if (rawEmail && emailStore.settings.welcomeEnabled && !emailStore.sentWelcomeUids.includes(account.uid)) {
      const vars = {
        name: displayName,
        businessName: emailStore.settings.senderName || "JM's Layout and Printing Services",
      };
      const subject = interpolateTemplate(emailStore.settings.welcomeSubject, vars);
      const textBody = interpolateTemplate(emailStore.settings.welcomeBody, vars);
      const htmlBody = renderBrandedEmailHtml({
        title: subject,
        bodyText: textBody,
        ctaLabel: 'Browse Printing Services',
        ctaUrl: getBaseUrl(req),
        businessName: vars.businessName,
      });
      void dispatchTransactionalEmail({
        eventType: 'REGISTERED',
        recipient: rawEmail,
        subject,
        textBody,
        htmlBody,
      }).then((result) => {
        if (result.status === 'SENT' || result.status === 'SKIPPED_NOT_CONFIGURED') {
          emailStore.sentWelcomeUids.push(account.uid);
          saveEmailAutomationStore(emailStore);
        }
      }).catch(() => {});
    }

    const token = createLocalSessionToken({
      uid: account.uid,
      username: account.username,
      name: account.displayName,
      email: account.email,
    });

    res.status(201).json({
      token,
      user: {
        uid: account.uid,
        username: account.username,
        displayName: account.displayName,
        email: account.email,
        isLocalCustomer: true,
      },
    });
  });

  app.post('/api/local-auth/login', (req, res) => {
    const rawUsername = String(req.body?.username || '').trim();
    const usernameKey = rawUsername.toLowerCase();
    const password = String(req.body?.password || '');

    const rateKey = `login:${req.ip || 'unknown'}:${usernameKey}`;
    if (!checkLocalAuthRateLimit(rateKey)) {
      res.status(429).json({ error: 'Too many failed login attempts. Please wait 15 minutes and try again.' });
      return;
    }

    const account = localAccounts.find((acc) => acc.usernameKey === usernameKey);
    if (!account || !verifyPasswordScrypt(password, account.passwordHash)) {
      recordLocalAuthFailure(rateKey);
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    localAuthAttempts.delete(rateKey);
    account.lastLoginAt = new Date().toISOString();
    saveJsonArray(LOCAL_ACCOUNTS_FILE, localAccounts);

    const token = createLocalSessionToken({
      uid: account.uid,
      username: account.username,
      name: account.displayName,
      email: account.email,
    });

    res.json({
      token,
      user: {
        uid: account.uid,
        username: account.username,
        displayName: account.displayName,
        email: account.email,
        isLocalCustomer: true,
      },
    });
  });

  app.get('/api/local-auth/me', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = verifyLocalSessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }
    const account = localAccounts.find((acc) => acc.uid === payload.uid);
    if (!account) {
      res.status(401).json({ error: 'Account no longer exists.' });
      return;
    }
    res.json({
      user: {
        uid: account.uid,
        username: account.username,
        displayName: account.displayName,
        email: account.email,
        isLocalCustomer: true,
      },
    });
  });

  // Local customer order submission (persisted in data/local-orders.json)
  app.post('/api/local-auth/orders', requireAuth, (req: AuthRequest, res) => {
    if (!req.isLocalCustomer || !req.user?.uid.startsWith('local_')) {
      res.status(403).json({ error: 'This endpoint is only for username/password customer sessions.' });
      return;
    }
    const uid = req.user.uid;
    const account = localAccounts.find((acc) => acc.uid === uid);
    if (!account) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }

    const body = req.body || {};
    const itemsRaw = Array.isArray(body.items) ? body.items : [];
    if (itemsRaw.length === 0) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }

    const cleanItems: LocalOrderItem[] = itemsRaw.slice(0, 50).map((it: any) => {
      const qty = Math.max(1, Math.min(10000, Math.round(Number(it.quantity || 1))));
      const unitPrice = Math.max(0, Number(it.unitPrice || 0));
      return {
        productId: String(it.productId || 'custom').slice(0, 80),
        productName: String(it.productName || 'Printing Service').slice(0, 120),
        categoryName: String(it.categoryName || 'Printing').slice(0, 80),
        unitPrice,
        quantity: qty,
        lineTotal: unitPrice * qty,
        specifications: String(it.specifications || '').slice(0, 500),
        files: Array.isArray(it.files)
          ? it.files.slice(0, 10).map((f: any) => ({
              fileName: String(f.fileName || 'file').slice(0, 200),
              fileUrl: String(f.fileUrl || '').slice(0, 500),
              mimeType: String(f.mimeType || 'application/octet-stream').slice(0, 120),
              fileSize: Number(f.fileSize || 0),
            }))
          : [],
      };
    });

    const isOnlineManual =
      body.paymentMethod === 'ONLINE_GCASH' || body.paymentMethod === 'ONLINE_MARIBANK';
    const orderCode =
      String(body.orderCode || '').trim().toUpperCase().slice(0, 32) ||
      `JM-2026-${Math.floor(1000 + Math.random() * 9000)}${Date.now().toString().slice(-2)}`;
    const now = new Date().toISOString();

    const record: LocalOrderRecord = {
      id: `lorder_${crypto.randomUUID().slice(0, 12)}`,
      orderCode,
      userId: uid,
      username: account.username,
      customerName: String(body.customerName || account.displayName).trim().slice(0, 120),
      customerPhone: String(body.customerPhone || '').trim().slice(0, 40),
      customerEmail: stripHeaderChars(String(body.customerEmail || account.email || '')).slice(0, 160),
      fulfillmentType: String(body.fulfillmentType || 'PICKUP').slice(0, 20),
      deliveryOption: String(body.deliveryOption || 'STORE_PICKUP').slice(0, 40),
      deliveryAddress: String(body.deliveryAddress || '').trim().slice(0, 300),
      orderNotes: String(body.orderNotes || '').trim().slice(0, 600),
      paymentMethod: String(body.paymentMethod || 'STORE_PICKUP').slice(0, 40),
      paymentStatus: isOnlineManual ? 'PENDING VERIFICATION' : 'UNPAID',
      orderStatus: isOnlineManual ? 'PENDING VERIFICATION' : 'PENDING',
      subtotal: Math.max(0, Number(body.subtotal || 0)),
      designFee: Math.max(0, Number(body.designFee || 0)),
      rushFee: Math.max(0, Number(body.rushFee || 0)),
      bulkDiscountAmount: Math.max(0, Number(body.bulkDiscountAmount || 0)),
      bulkDiscountPercent: Math.max(0, Number(body.bulkDiscountPercent || 0)),
      discountAmount: Math.max(0, Number(body.discountAmount || 0)),
      deliveryFee: Math.max(0, Number(body.deliveryFee || 0)),
      totalAmount: Math.max(0, Number(body.totalAmount || 0)),
      itemCount: cleanItems.reduce((sum, item) => sum + item.quantity, 0),
      items: cleanItems,
      generalFiles: Array.isArray(body.generalFiles)
        ? body.generalFiles.slice(0, 10).map((f: any) => ({
            fileName: String(f.fileName || 'file').slice(0, 200),
            fileUrl: String(f.fileUrl || '').slice(0, 500),
            mimeType: String(f.mimeType || 'application/octet-stream').slice(0, 120),
            fileSize: Number(f.fileSize || 0),
          }))
        : [],
      receiptUrl: body.receiptUrl ? String(body.receiptUrl).slice(0, 500) : undefined,
      receiptFileName: body.receiptFileName ? String(body.receiptFileName).slice(0, 200) : undefined,
      receiptMimeType: body.receiptMimeType ? String(body.receiptMimeType).slice(0, 120) : undefined,
      customerNotification: isOnlineManual
        ? 'Receipt uploaded and awaiting admin verification.'
        : 'Order received. Our team will contact you with updates.',
      createdAt: now,
      updatedAt: now,
    };

    localOrders.unshift(record);
    if (localOrders.length > 500) localOrders.splice(500);
    saveJsonArray(LOCAL_ORDERS_FILE, localOrders);

    res.status(201).json({ orderId: record.id, orderCode: record.orderCode, order: record });
  });

  app.get('/api/local-auth/orders', requireAuth, (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const own = localOrders.filter((ord) => ord.userId === uid);
    res.json({ orders: own });
  });

  // Admin: Read & update local username/password customer orders
  app.get('/api/admin/local-orders', requireAdmin, (_req: AuthRequest, res) => {
    res.json({ orders: localOrders });
  });

  app.patch('/api/admin/local-orders/:orderId', requireAdmin, (req: AuthRequest, res) => {
    const orderId = String(req.params.orderId || '').trim();
    const order = localOrders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const body = req.body || {};
    if (typeof body.orderStatus === 'string' && VALID_ORDER_STATUS_SET.has(body.orderStatus)) {
      order.orderStatus = body.orderStatus;
    }
    if (typeof body.paymentStatus === 'string') {
      order.paymentStatus = stripHeaderChars(body.paymentStatus).toUpperCase().slice(0, 40);
    }
    if (typeof body.customerNotification === 'string') {
      order.customerNotification = body.customerNotification.trim().slice(0, 400);
    }
    order.updatedAt = new Date().toISOString();
    saveJsonArray(LOCAL_ORDERS_FILE, localOrders);
    res.json({ order });
  });

  // =========================================================
  // Walk-In Quick Print (ONLY Name + Images/PDF, No Sign-In)
  // =========================================================
  const WALK_IN_ALLOWED_EXTS = new Set([
    '.jpg', '.jpeg', '.jfif', '.png', '.webp', '.gif', '.heic', '.heif', '.bmp', '.avif', '.pdf',
  ]);
  const WALK_IN_MAX_FILE_BYTES = 15 * 1024 * 1024;
  const WALK_IN_URL_RE = /^\/api\/uploads\/walkin_[a-zA-Z0-9-]+\.(jpg|jpeg|jfif|png|webp|gif|heic|heif|bmp|avif|pdf)$/;

  interface WalkInFileMeta {
    fileName: string;
    storedName: string;
    fileUrl: string;
    mimeType: string;
    fileSize: number;
  }

  interface WalkInSubmissionRecord {
    id: string;
    queueCode: string;
    customerName: string;
    services?: string[];
    files: WalkInFileMeta[];
    status: 'WAITING' | 'PRINTING' | 'DONE' | 'CANCELLED';
    createdAt: string;
    updatedAt: string;
  }

  function loadWalkInSubmissions(): WalkInSubmissionRecord[] {
    try {
      if (!fs.existsSync(WALK_IN_FILE)) return [];
      const raw = JSON.parse(fs.readFileSync(WALK_IN_FILE, 'utf8'));
      return Array.isArray(raw) ? (raw as WalkInSubmissionRecord[]) : [];
    } catch {
      return [];
    }
  }

  const walkInSubmissions: WalkInSubmissionRecord[] = loadWalkInSubmissions();

  function saveWalkInSubmissions(): boolean {
    return saveJsonArray(WALK_IN_FILE, walkInSubmissions);
  }

  const walkInRateBuckets = new Map<string, { count: number; resetAt: number }>();
  function checkWalkInRate(key: string, max: number, windowMs = 10 * 60 * 1000): boolean {
    const now = Date.now();
    const cur = walkInRateBuckets.get(key);
    if (!cur || cur.resetAt <= now) {
      walkInRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (cur.count >= max) return false;
    cur.count += 1;
    return true;
  }

  interface WalkInChunkSession {
    uploadId: string;
    uploadToken: string;
    fileName: string;
    ext: string;
    mimeType: string;
    writtenBytes: number;
    receivedChunks: number;
    tempPath: string;
    createdAt: number;
  }
  const walkInChunkSessions = new Map<string, WalkInChunkSession>();

  function verifyWalkInChunkToken(expected: string, provided: string): boolean {
    if (!expected || !provided) return false;
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(provided, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  function getWalkInMetaPath(uploadId: string): string {
    return path.resolve(UPLOADS_TMP_DIR, `${path.basename(uploadId)}.meta.json`);
  }

  function saveWalkInChunkSession(session: WalkInChunkSession): void {
    walkInChunkSessions.set(session.uploadId, session);
    const metaPath = getWalkInMetaPath(session.uploadId);
    if (metaPath.startsWith(UPLOADS_TMP_DIR + path.sep)) {
      writeJsonAtomic(metaPath, session);
    }
  }

  function loadWalkInChunkSession(uploadId: string): WalkInChunkSession | null {
    if (!/^wichk_[a-zA-Z0-9-]+$/.test(uploadId)) return null;
    const cached = walkInChunkSessions.get(uploadId);
    if (cached && fs.existsSync(cached.tempPath)) {
      return cached;
    }
    const metaPath = getWalkInMetaPath(uploadId);
    if (!metaPath.startsWith(UPLOADS_TMP_DIR + path.sep) || !fs.existsSync(metaPath)) {
      return null;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as WalkInChunkSession;
      if (
        !parsed ||
        parsed.uploadId !== uploadId ||
        Date.now() - Number(parsed.createdAt || 0) > CHUNK_SESSION_TTL_MS ||
        !parsed.tempPath ||
        !path.resolve(parsed.tempPath).startsWith(UPLOADS_TMP_DIR + path.sep) ||
        !fs.existsSync(parsed.tempPath)
      ) {
        removeFileQuietly(metaPath);
        if (parsed?.tempPath) removeFileQuietly(parsed.tempPath);
        return null;
      }
      walkInChunkSessions.set(uploadId, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  function deleteWalkInChunkSession(uploadId: string, tempPath?: string): void {
    walkInChunkSessions.delete(uploadId);
    const metaPath = getWalkInMetaPath(uploadId);
    if (metaPath.startsWith(UPLOADS_TMP_DIR + path.sep)) {
      removeFileQuietly(metaPath);
    }
    if (tempPath && path.resolve(tempPath).startsWith(UPLOADS_TMP_DIR + path.sep)) {
      removeFileQuietly(tempPath);
    }
  }

  function cleanupExpiredWalkInChunks() {
    const now = Date.now();
    for (const [id, session] of walkInChunkSessions.entries()) {
      if (now - session.createdAt > CHUNK_SESSION_TTL_MS) {
        deleteWalkInChunkSession(id, session.tempPath);
      }
    }
  }

  app.post('/api/walk-in/upload', uploadMiddleware.single('file'), (req, res) => {
    const ip = String(req.ip || 'unknown');
    if (!checkWalkInRate(`up:${ip}`, 40)) {
      res.status(429).json({ error: 'Too many uploads. Please wait a few minutes and try again.' });
      return;
    }
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No image or file attached.' });
      return;
    }
    const ext = resolveUploadExtension(file.originalname, file.mimetype, WALK_IN_ALLOWED_EXTS);
    if (!ext) {
      res.status(400).json({ error: 'Only images (JPG, PNG, WEBP, GIF, HEIC) and PDF files are allowed for Walk-In.' });
      return;
    }
    if (file.size <= 0 || file.size > WALK_IN_MAX_FILE_BYTES) {
      res.status(400).json({ error: 'Each file must be 15MB or smaller.' });
      return;
    }

    const storedName = `walkin_${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, storedName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    try {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      fs.writeFileSync(targetPath, file.buffer);
    } catch (err) {
      console.error('Walk-in upload write error:', err);
      res.status(500).json({ error: 'Unable to save file right now. Please try again.' });
      return;
    }

    res.json({
      fileName: path.basename(file.originalname || storedName).slice(0, 180),
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: inferMimeType(ext, file.mimetype),
      fileSize: file.size,
    });
  });

  app.post('/api/walk-in/chunk-init', (req, res) => {
    cleanupExpiredWalkInChunks();
    const ip = String(req.ip || 'unknown');
    if (!checkWalkInRate(`cinit:${ip}`, 40)) {
      res.status(429).json({ error: 'Too many uploads. Please wait a few minutes and try again.' });
      return;
    }
    const rawName = String(req.body?.fileName || '').trim();
    const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().slice(0, 120) : '';
    const ext = resolveUploadExtension(rawName, rawMime, WALK_IN_ALLOWED_EXTS);
    const safeFileName = (path.basename(rawName || `upload${ext}`) || `upload${ext}`).slice(0, 180);
    if (!ext) {
      res.status(400).json({ error: 'Only images (JPG, PNG, WEBP, GIF, HEIC) and PDF files are allowed for Walk-In.' });
      return;
    }
    const totalSize = Number(req.body?.totalSize || 0);
    if (!Number.isFinite(totalSize) || totalSize <= 0 || totalSize > WALK_IN_MAX_FILE_BYTES) {
      res.status(400).json({ error: 'Each file must be between 1 byte and 15MB.' });
      return;
    }
    if (walkInChunkSessions.size >= 150) {
      res.status(429).json({ error: 'Server busy with uploads. Please try again in a moment.' });
      return;
    }
    const uploadId = `wichk_${crypto.randomUUID()}`;
    const uploadToken = crypto.randomBytes(24).toString('hex');
    const tempPath = path.resolve(UPLOADS_TMP_DIR, `${uploadId}.part`);
    if (!tempPath.startsWith(UPLOADS_TMP_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    try {
      fs.mkdirSync(UPLOADS_TMP_DIR, { recursive: true });
      fs.writeFileSync(tempPath, Buffer.alloc(0));
    } catch {
      res.status(500).json({ error: 'Unable to initialize upload.' });
      return;
    }
    saveWalkInChunkSession({
      uploadId,
      uploadToken,
      fileName: safeFileName,
      ext,
      mimeType: inferMimeType(ext, rawMime),
      writtenBytes: 0,
      receivedChunks: 0,
      tempPath,
      createdAt: Date.now(),
    });
    res.status(201).json({ uploadId, uploadToken });
  });

  app.post('/api/walk-in/chunk', (req, res) => {
    cleanupExpiredWalkInChunks();
    const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId.trim() : '';
    const uploadToken = typeof req.body?.uploadToken === 'string' ? req.body.uploadToken.trim() : '';
    const session = loadWalkInChunkSession(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session expired. Please try again.' });
      return;
    }
    if (!verifyWalkInChunkToken(session.uploadToken, uploadToken)) {
      res.status(403).json({ error: 'Forbidden: Invalid upload session token.' });
      return;
    }
    const chunkIndex = Number(req.body?.chunkIndex);
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
      res.status(400).json({ error: 'Invalid chunk sequence.' });
      return;
    }
    // Idempotent retry: chunk already written on server
    if (chunkIndex < session.receivedChunks) {
      res.json({ ok: true, duplicate: true });
      return;
    }
    if (chunkIndex !== session.receivedChunks) {
      res.status(400).json({ error: 'Invalid chunk sequence.' });
      return;
    }
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    if (!dataBase64 || dataBase64.length > MAX_CHUNK_BASE64_LEN) {
      res.status(400).json({ error: 'Invalid upload chunk.' });
      return;
    }
    const buf = Buffer.from(dataBase64, 'base64');
    if (buf.length === 0 || buf.length > MAX_CHUNK_RAW_BYTES) {
      res.status(400).json({ error: 'Invalid chunk byte size.' });
      return;
    }
    if (session.writtenBytes + buf.length > WALK_IN_MAX_FILE_BYTES) {
      deleteWalkInChunkSession(uploadId, session.tempPath);
      res.status(400).json({ error: 'File exceeds 15MB maximum size.' });
      return;
    }
    try {
      fs.appendFileSync(session.tempPath, buf);
      session.writtenBytes += buf.length;
      session.receivedChunks += 1;
      saveWalkInChunkSession(session);
    } catch {
      res.status(500).json({ error: 'Failed saving file chunk.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/walk-in/chunk-complete', (req, res) => {
    cleanupExpiredWalkInChunks();
    const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId.trim() : '';
    const uploadToken = typeof req.body?.uploadToken === 'string' ? req.body.uploadToken.trim() : '';
    const session = loadWalkInChunkSession(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Upload session expired. Please try again.' });
      return;
    }
    if (!verifyWalkInChunkToken(session.uploadToken, uploadToken)) {
      res.status(403).json({ error: 'Forbidden: Invalid upload session token.' });
      return;
    }
    const totalChunks = Number(req.body?.totalChunks);
    if (!Number.isInteger(totalChunks) || totalChunks !== session.receivedChunks || session.writtenBytes <= 0) {
      deleteWalkInChunkSession(uploadId, session.tempPath);
      res.status(400).json({ error: 'Incomplete upload. Please try again.' });
      return;
    }
    const storedName = `walkin_${crypto.randomUUID()}${session.ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, storedName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      deleteWalkInChunkSession(uploadId, session.tempPath);
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }
    try {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      fs.renameSync(session.tempPath, targetPath);
      deleteWalkInChunkSession(uploadId);
    } catch {
      deleteWalkInChunkSession(uploadId, session.tempPath);
      res.status(500).json({ error: 'Unable to finalize upload.' });
      return;
    }
    res.json({
      fileName: session.fileName,
      storedName,
      fileUrl: `/api/uploads/${storedName}`,
      mimeType: session.mimeType,
      fileSize: session.writtenBytes,
    });
  });

  app.post('/api/walk-in/submit', (req, res) => {
    const ip = String(req.ip || 'unknown');
    if (!checkWalkInRate(`sub:${ip}`, 20)) {
      res.status(429).json({ error: 'Too many submissions. Please wait a few minutes and try again.' });
      return;
    }

    const rawServices = Array.isArray(req.body?.services) ? req.body.services : [];
    const services = Array.from(
      new Set(
        rawServices
          .map((s: unknown) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 120))
          .filter(Boolean),
      ),
    ).slice(0, 10) as string[];
    if (services.length === 0) {
      res.status(400).json({ error: 'Please choose at least one service first.' });
      return;
    }

    const customerName = String(req.body?.customerName || '').trim().replace(/\s+/g, ' ').slice(0, 100);
    if (!customerName) {
      res.status(400).json({ error: 'Please enter your name.' });
      return;
    }

    const rawFiles = Array.isArray(req.body?.files) ? req.body.files : [];
    if (rawFiles.length === 0) {
      res.status(400).json({ error: 'Please attach at least one image or PDF file.' });
      return;
    }

    const cleanFiles: WalkInFileMeta[] = [];
    for (const f of rawFiles.slice(0, 10)) {
      const fileUrl = String(f?.fileUrl || '').trim();
      if (!WALK_IN_URL_RE.test(fileUrl)) {
        res.status(400).json({ error: 'Invalid attached file reference. Please re-upload your image.' });
        return;
      }
      const storedName = path.basename(fileUrl);
      cleanFiles.push({
        fileName: path.basename(String(f?.fileName || storedName)).slice(0, 180),
        storedName,
        fileUrl,
        mimeType: String(f?.mimeType || 'image/jpeg').slice(0, 120),
        fileSize: Math.max(0, Number(f?.fileSize || 0)),
      });
    }

    const now = new Date().toISOString();
    const queueCode = `WI-${Math.floor(1000 + Math.random() * 9000)}`;
    const record: WalkInSubmissionRecord = {
      id: `wi_${crypto.randomUUID().slice(0, 12)}`,
      queueCode,
      customerName,
      services,
      files: cleanFiles,
      status: 'WAITING',
      createdAt: now,
      updatedAt: now,
    };

    walkInSubmissions.unshift(record);
    if (walkInSubmissions.length > 500) walkInSubmissions.splice(500);
    if (!saveWalkInSubmissions()) {
      walkInSubmissions.shift();
      res.status(500).json({ error: 'Unable to save your walk-in request right now. Please try again.' });
      return;
    }

    res.status(201).json({ submission: record });
  });

  app.get('/api/admin/walk-in', requireAdmin, (_req: AuthRequest, res) => {
    res.json({ submissions: walkInSubmissions });
  });

  app.patch('/api/admin/walk-in/:id', requireAdmin, (req: AuthRequest, res) => {
    const id = String(req.params.id || '').trim();
    const rec = walkInSubmissions.find((s) => s.id === id);
    if (!rec) {
      res.status(404).json({ error: 'Walk-in submission not found.' });
      return;
    }
    const nextStatus = String(req.body?.status || '').toUpperCase();
    if (!['WAITING', 'PRINTING', 'DONE', 'CANCELLED'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }
    rec.status = nextStatus as WalkInSubmissionRecord['status'];
    rec.updatedAt = new Date().toISOString();
    saveWalkInSubmissions();
    res.json({ submission: rec });
  });

  app.delete('/api/admin/walk-in/:id', requireAdmin, (req: AuthRequest, res) => {
    const id = String(req.params.id || '').trim();
    const idx = walkInSubmissions.findIndex((s) => s.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Walk-in submission not found.' });
      return;
    }
    const [removed] = walkInSubmissions.splice(idx, 1);
    saveWalkInSubmissions();
    for (const f of removed.files) {
      const safe = path.basename(f.storedName || '');
      if (/^walkin_[a-zA-Z0-9-]+\.(jpg|jpeg|jfif|png|webp|gif|heic|heif|bmp|avif|pdf)$/.test(safe)) {
        const resolved = path.resolve(UPLOADS_DIR, safe);
        if (resolved.startsWith(UPLOADS_DIR + path.sep)) {
          try {
            if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
          } catch {
            // ignore
          }
        }
      }
    }
    res.json({ deleted: true });
  });

  // --- 24/7 AI Customer Support Chatbot (Gemini Helium) ---
  const SUPPORT_CHAT_WINDOW_MS = 60 * 1000;
  const SUPPORT_CHAT_MAX_REQUESTS = 25;
  const supportChatRateMap = new Map<string, { count: number; resetAt: number }>();

  function checkSupportChatRateLimit(ip: string): boolean {
    const now = Date.now();
    if (supportChatRateMap.size > 2000) {
      for (const [key, entry] of supportChatRateMap) {
        if (now > entry.resetAt) supportChatRateMap.delete(key);
      }
    }
    const existing = supportChatRateMap.get(ip);
    if (!existing || now > existing.resetAt) {
      supportChatRateMap.set(ip, { count: 1, resetAt: now + SUPPORT_CHAT_WINDOW_MS });
      return true;
    }
    if (existing.count >= SUPPORT_CHAT_MAX_REQUESTS) return false;
    existing.count += 1;
    return true;
  }

  function sanitizeSupportText(val: unknown, maxLen: number): string {
    return typeof val === 'string' ? val.replace(/\0/g, '').trim().slice(0, maxLen) : '';
  }

  function buildSupportSystemInstruction(rawContext: unknown): string {
    const ctx =
      rawContext && typeof rawContext === 'object' ? (rawContext as Record<string, unknown>) : {};
    const businessName =
      sanitizeSupportText(ctx.businessName, 120) || "JM's Layout and Printing Services";
    const tagline = sanitizeSupportText(ctx.tagline, 180);
    const address = sanitizeSupportText(ctx.businessAddress, 240);
    const contactNumber = sanitizeSupportText(ctx.contactNumber, 60);
    const email = sanitizeSupportText(ctx.email, 120);
    const businessHours = sanitizeSupportText(ctx.businessHours, 120);
    const facebookPage = sanitizeSupportText(ctx.facebookPage, 200);
    const messengerName = sanitizeSupportText(ctx.messengerName, 120);
    const messengerUrl = sanitizeSupportText(ctx.messengerUrl, 200);
    const pickupLocation = sanitizeSupportText(ctx.pickupLocation, 200);

    const fees: string[] = [];
    if (ctx.pickupEnabled === true) fees.push('Store Pickup: Free');
    if (ctx.deliveryEnabled === true) {
      const dominorogFee = Number(ctx.dominorogFee);
      const bacusanonFee = Number(ctx.bacusanonFee);
      const localFee = Number(ctx.localDeliveryFee ?? ctx.deliveryFee);
      const freeThreshold = Number(ctx.freeDeliveryThreshold);
      if (Number.isFinite(dominorogFee) && dominorogFee >= 0) {
        fees.push(`Around Dominorog delivery: ₱${dominorogFee}`);
      }
      if (Number.isFinite(bacusanonFee) && bacusanonFee >= 0) {
        fees.push(`Around Bacusanon delivery: ₱${bacusanonFee}`);
      }
      if (Number.isFinite(localFee) && localFee >= 0) {
        fees.push(`Local Delivery: ₱${localFee}`);
      }
      if (Number.isFinite(freeThreshold) && freeThreshold > 0) {
        fees.push(`Free delivery on orders ₱${freeThreshold} and above`);
      }
    }
    if (ctx.meetupEnabled === true) fees.push('Meet-Up with Seller: Available');
    if (ctx.jntEnabled === true) fees.push('J&T Express shipping: Available (fee confirmed by seller)');
    if (ctx.designFeeEnabled === true && Number.isFinite(Number(ctx.designFeeAmount))) {
      fees.push(`Custom Layout/Design fee: ₱${Number(ctx.designFeeAmount)}`);
    }
    if (ctx.rushOrderEnabled === true && Number.isFinite(Number(ctx.rushOrderFee))) {
      fees.push(`Rush order fee: ₱${Number(ctx.rushOrderFee)}`);
    }

    const payments: string[] = [];
    if (ctx.gcashEnabled === true) {
      const acct = sanitizeSupportText(ctx.gcashAccountName, 80);
      payments.push(`GCash${acct ? ` (${acct})` : ''}`);
    }
    if (ctx.maribankEnabled === true) {
      const acct = sanitizeSupportText(ctx.maribankAccountName, 80);
      payments.push(`MariBank${acct ? ` (${acct})` : ''}`);
    }
    if (ctx.pickupEnabled === true) payments.push('Cash on Pickup (Store Pickup)');
    if (ctx.codEnabled === true) payments.push('Cash on Delivery (COD)');

    const bulkTiers = Array.isArray(ctx.bulkDiscountTiers)
      ? ctx.bulkDiscountTiers
          .slice(0, 8)
          .map((t) => {
            if (!t || typeof t !== 'object') return '';
            const rec = t as Record<string, unknown>;
            const minQty = Number(rec.minQty);
            const pct = Number(rec.discountPercent);
            if (!Number.isFinite(minQty) || !Number.isFinite(pct) || minQty <= 0 || pct <= 0) {
              return '';
            }
            return `${minQty}+ pcs: ${pct}% off`;
          })
          .filter(Boolean)
      : [];

    const services = Array.isArray(ctx.services)
      ? ctx.services
          .slice(0, 60)
          .map((item) => {
            if (!item || typeof item !== 'object') return '';
            const s = item as Record<string, unknown>;
            const name = sanitizeSupportText(s.name, 100);
            if (!name) return '';
            const category = sanitizeSupportText(s.categoryName, 60);
            const price = Number(s.basePrice);
            const unit = sanitizeSupportText(s.unitLabel, 30) || 'pc';
            const turnaround = sanitizeSupportText(s.turnaround, 60);
            const minQty = Number(s.minOrderQty);
            const priceOpts = Array.isArray(s.priceOptions)
              ? s.priceOptions
                  .slice(0, 12)
                  .map((o) => {
                    if (!o || typeof o !== 'object') return '';
                    const opt = o as Record<string, unknown>;
                    const lbl = sanitizeSupportText(opt.label, 60);
                    const op = Number(opt.price);
                    return lbl && Number.isFinite(op) ? `${lbl} ₱${op}` : '';
                  })
                  .filter(Boolean)
                  .join(', ')
              : '';
            const parts = [`- ${name}${category ? ` [${category}]` : ''}`];
            if (Number.isFinite(price)) parts.push(`₱${price}/${unit}`);
            if (minQty > 1) parts.push(`Min qty: ${minQty}`);
            if (turnaround) parts.push(`Turnaround: ${turnaround}`);
            if (priceOpts) parts.push(`Options: ${priceOpts}`);
            return parts.join(' | ');
          })
          .filter(Boolean)
      : [];

    const promoLine = sanitizeSupportText(ctx.promoSummary, 240);

    const lines = [
      `You are the friendly, reliable 24/7 Customer Support Assistant for "${businessName}".`,
      tagline ? `Shop tagline: ${tagline}` : '',
      'Your role is to help customers anytime (day or night) with clear, accurate, concise answers about our printing & layout services, prices, ordering, walk-in printing, payments, delivery/pickup, file uploads, accounts, and order tracking.',
      'Language rule: Reply naturally in the same language the customer uses (English, Tagalog/Filipino, Taglish, or Bisaya/Cebuano). Be warm, polite, and easy to scan (short paragraphs or bullet points; avoid walls of text).',
      'Formatting rule: Keep answers concise (usually 2–6 short lines unless listing services/prices). Use simple **bold** for key terms/prices and bullet lines starting with "- ".',
      '',
      'Shop details (use ONLY these facts; never invent prices, hours, policies, or discounts):',
      address ? `- Address: ${address}` : '',
      pickupLocation ? `- Pickup Location: ${pickupLocation}` : '',
      businessHours ? `- Shop Hours: ${businessHours}` : '',
      contactNumber ? `- Contact Number: ${contactNumber}` : '',
      email ? `- Email: ${email}` : '',
      facebookPage ? `- Facebook Page: ${facebookPage}` : '',
      messengerUrl
        ? `- Messenger Support: ${messengerName ? `${messengerName} — ` : ''}${messengerUrl}`
        : '',
      payments.length ? `- Accepted Payments: ${payments.join(', ')}` : '',
      fees.length ? `- Fulfillment & Fees: ${fees.join('; ')}` : '',
      bulkTiers.length ? `- Bulk Discounts: ${bulkTiers.join(', ')}` : '',
      promoLine ? `- Active Promo: ${promoLine}` : '',
      '',
      'How our website works (guide customers step by step when asked):',
      '- Walk-In Print: Tap "Walk-In" from the site. Step 1: Choose at least one printing service (search or filter by category). Step 2: Enter only your Name and upload your image(s) or PDF file(s). You receive a queue code (WI-XXXX) to show at the counter. No account or login is needed for walk-in.',
      '- Online Order: Browse Printing Services, pick a service, set quantity/specs, upload your design files (JPG, PNG, WEBP, HEIC, GIF, PDF, etc.), add to cart, and check out. Sign in with Google or a Username & Password account (free to register).',
      '- Uploading files: Supports JPG, JPEG, JFIF, PNG, WEBP, GIF, HEIC/HEIF, BMP, AVIF, and PDF. Large photos are automatically compressed for faster mobile uploads.',
      '- Tracking & Layout Approval: Visit "My Orders" to check order status, approve layout drafts, or request revisions.',
      '- Account Help: Customers can sign in or create an account using Google or Username & Password (usernames have no spaces). Never ask for a customer password, OTP, or verification code.',
      '',
      'Important accuracy & escalation rules:',
      '- You cannot view private customer accounts, live order databases, or confirm GCash/MariBank payments directly in chat.',
      `- If a customer asks to check a specific order code, verify a payment receipt, negotiate a custom quote, request an urgent deadline, or resolve an issue that needs staff action, politely direct them to "My Orders" (for live status) or to message our team on Messenger${messengerUrl ? ` (${messengerUrl})` : ''}${contactNumber ? ` or call/text ${contactNumber}` : ''}.`,
      '- If a service or price is not listed in the catalog below, say you can help connect them to our team on Messenger for an exact quote rather than guessing.',
      services.length ? `\nActive Services & Pricing Catalog:\n${services.join('\n')}` : '',
    ];

    return lines.filter(Boolean).join('\n');
  }

  function extractInteractionText(interaction: unknown): string {
    if (!interaction || typeof interaction !== 'object') return '';
    const rec = interaction as {
      output_text?: unknown;
      steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
    };
    if (typeof rec.output_text === 'string' && rec.output_text.trim()) {
      return rec.output_text.trim();
    }
    if (Array.isArray(rec.steps)) {
      let combined = '';
      for (const step of rec.steps) {
        if (step?.type === 'model_output' && Array.isArray(step.content)) {
          for (const part of step.content) {
            if (part?.type === 'text' && typeof part.text === 'string') {
              combined += part.text;
            }
          }
        }
      }
      return combined.trim();
    }
    return '';
  }

  app.post('/api/support/chat', async (req, res) => {
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkSupportChatRateLimit(clientIp)) {
      res.status(429).json({
        error: 'You are sending messages a bit too quickly. Please wait a moment and try again.',
      });
      return;
    }

    const message = sanitizeSupportText(req.body?.message, 1200);
    if (!message) {
      res.status(400).json({ error: 'Please type a message first.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: '24/7 AI support is temporarily unavailable. Please reach us on Messenger.',
      });
      return;
    }

    const rawHistory: unknown[] = Array.isArray(req.body?.history) ? req.body.history : [];
    const safeHistory: Array<{ role: 'user' | 'assistant'; text: string }> = rawHistory
      .slice(-18)
      .map((item: unknown): { role: 'user' | 'assistant'; text: string } | null => {
        if (!item || typeof item !== 'object') return null;
        const entry = item as Record<string, unknown>;
        const role = entry.role === 'assistant' ? 'assistant' : entry.role === 'user' ? 'user' : null;
        const text = sanitizeSupportText(entry.text, 1600);
        if (!role || !text) return null;
        return { role, text };
      })
      .filter((x): x is { role: 'user' | 'assistant'; text: string } => x !== null);

    // Ensure conversation replay starts on a user turn when possible
    while (safeHistory.length > 0 && safeHistory[0].role !== 'user') {
      safeHistory.shift();
    }

    const inputSteps: Array<
      | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
      | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
    > = [
      ...safeHistory.map((turn) =>
        turn.role === 'user'
          ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: turn.text }] }
          : { type: 'model_output' as const, content: [{ type: 'text' as const, text: turn.text }] },
      ),
      { type: 'user_input', content: [{ type: 'text', text: message }] },
    ];

    const systemInstruction = buildSupportSystemInstruction(req.body?.shopContext);

    const runCall = () =>
      ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        input: inputSteps,
      });

    try {
      let interaction: unknown;
      try {
        interaction = await runCall();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        const transient = /\b(502|503|504|ETIMEDOUT|ECONNRESET|fetch failed|UNAVAILABLE)\b/i.test(msg);
        if (!transient) throw firstErr;
        await new Promise((r) => setTimeout(r, 350));
        interaction = await runCall();
      }

      const reply = extractInteractionText(interaction);
      if (!reply) {
        res.status(502).json({
          error: 'Could not generate a response right now. Please try asking again.',
        });
        return;
      }

      res.json({ reply });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error('Support chat Gemini error:', errMsg);
      if (/RESOURCE_EXHAUSTED|\b429\b/i.test(errMsg)) {
        res.status(429).json({
          error: 'Support chat is busy right now. Please try again in a few seconds.',
        });
        return;
      }
      if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b/i.test(errMsg)) {
        res.status(503).json({
          error: '24/7 AI support is temporarily unavailable. Please message us on Messenger.',
        });
        return;
      }
      res.status(502).json({
        error: 'Unable to reach 24/7 support right now. Please try again in a moment.',
      });
    }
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
