import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Ban,
  BarChart3,
  Bell,
  Boxes,
  Calendar,
  Camera,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileImage,
  Gift,
  History,
  LayoutDashboard,
  ListOrdered,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquareWarning,
  Package,
  Palette,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  Users,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  authFetch,
  consumeRedirectSignInResult,
  FIREBASE_PROJECT_ID,
  formatFirebaseAuthError,
  logOut,
  parseJsonResponse,
  signInWithGoogle,
  signInWithGoogleRedirect,
  type ParsedAuthError,
} from '../lib/firebase';
import {
  applyCustomOrderPricingAdmin,
  approveOrderPaymentAdmin,
  confirmCodPaymentAdmin,
  deleteCategoryAdmin,
  deleteProductAdmin,
  deletePromoAdminFirestore,
  disableAdminPasscodeOwnerFirestore,
  fetchAllCustomersAdmin,
  fetchAllOrdersAdmin,
  fetchAllPaymentsAdmin,
  fetchCategories,
  fetchInventoryItemsAdmin,
  fetchOrderItems,
  fetchProducts,
  fetchPromosAdminFirestore,
  fetchProofHistory,
  fetchRegisteredUsersCountAdmin,
  fetchRestrictedUsersAdmin,
  fetchStaffAccountsAdmin,
  formatFirestoreDate,
  formatPhp,
  getAdminPasscodeStatusFirestore,
  getCurrentStaffAccess,
  rejectOrderPaymentAdmin,
  restrictUserAdmin,
  saveBusinessSettingsAdmin,
  saveCategoryAdmin,
  saveExperienceSettingsAdmin,
  saveProductAdmin,
  savePromoAdminFirestore,
  seedCatalogToFirestore,
  setAdminPasscodeOwnerFirestore,
  subscribeToAllOrdersAdmin,
  toDateObj,
  toDateTimeLocalInputValue,
  togglePromoActiveAdminFirestore,
  unrestrictUserAdmin,
  updateOrderStatusAdmin,
  uploadOrderDraftAdmin,
  verifyAdminPasscodeFirestore,
  verifyPromoRedemptionFbAdminFirestore,
  type ResolvedAdminAccess,
} from '../lib/firestoreStore';
import {
  DEFAULT_BULK_DISCOUNT_TIERS,
  orderRequiresProofApproval,
  parseCsvList,
} from '../lib/pricing';
import { AdminMaintenanceCard } from './AdminMaintenanceCard';
import { AdminOwnerAccessoryCard } from './AdminOwnerAccessoryCard';

const ProductionQueueTab = lazy(() =>
  import('./ProductionQueueTab').then((m) => ({ default: m.ProductionQueueTab })),
);
const InventoryTab = lazy(() =>
  import('./InventoryTab').then((m) => ({ default: m.InventoryTab })),
);
const StaffManagementTab = lazy(() =>
  import('./StaffManagementTab').then((m) => ({ default: m.StaffManagementTab })),
);
const FeaturedClientsTab = lazy(() =>
  import('./FeaturedClientsTab').then((m) => ({ default: m.FeaturedClientsTab })),
);
const EmailAutomationTab = lazy(() =>
  import('./EmailAutomationTab').then((m) => ({ default: m.EmailAutomationTab })),
);
const WalkInQrTab = lazy(() =>
  import('./WalkInQrTab').then((m) => ({ default: m.WalkInQrTab })),
);
import { BUSINESS_LOGO_URL, PHOTO_SIZE_GUIDE } from '../data/seedCatalog';
import {
  DELIVERY_OPTION_LABELS,
  ORDER_STATUSES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUSES,
  SEASONAL_THEMES,
  type BulkDiscountTier,
  type BusinessSettings,
  type Category,
  type CustomerProfile,
  type InventoryItem,
  type OrderItemRecord,
  type OrderRecord,
  type OrderStatus,
  type PaymentRecord,
  type PaymentStatus,
  type Product,
  type PromoRedemptionAdminRecord,
  type PromoStatsSummary,
  type PromotionAdminRecord,
  type ProofHistoryEntry,
  type RestrictedUserRecord,
  type SeasonalTheme,
  type StaffAccount,
} from '../types';

type AdminTab =
  | 'overview'
  | 'orders'
  | 'queue'
  | 'products'
  | 'featured-clients'
  | 'studio-rates'
  | 'payments'
  | 'promotions'
  | 'customers'
  | 'inventory'
  | 'reports'
  | 'settings'
  | 'email-automation'
  | 'walk-in-qr'
  | 'staff';

const LAST_SEEN_ORDER_TS_KEY = 'jms_admin_last_seen_order_ts';
const ADMIN_PASSCODE_UNLOCK_KEY_PREFIX = 'jms_admin_passcode_verified_v1_';

function hasSavedPasscodeVerification(
  uid: string,
  source: 'env' | 'firestore',
  version: string,
): boolean {
  try {
    const raw = localStorage.getItem(`${ADMIN_PASSCODE_UNLOCK_KEY_PREFIX}${uid}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { source?: string; version?: string };
    return parsed.source === source && parsed.version === version;
  } catch {
    return false;
  }
}

function savePasscodeVerification(
  uid: string,
  source: 'env' | 'firestore',
  version: string,
): void {
  try {
    localStorage.setItem(
      `${ADMIN_PASSCODE_UNLOCK_KEY_PREFIX}${uid}`,
      JSON.stringify({ source, version, verifiedAt: Date.now() }),
    );
  } catch {
    // ignore storage quota/privacy errors
  }
}

function clearPasscodeVerification(uid: string): void {
  try {
    localStorage.removeItem(`${ADMIN_PASSCODE_UNLOCK_KEY_PREFIX}${uid}`);
  } catch {
    // ignore storage errors
  }
}

function playNewOrderChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.11);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Web Audio API may be blocked until user interaction
  }
}

function formatPickupShort(raw?: string): string {
  if (!raw || !raw.trim()) return '';
  const iso = raw.length === 10 ? `${raw}T09:00` : raw;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return raw;
  return raw.length > 10
    ? d.toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
}

interface LedgerTransaction {
  txnRef: string;
  orderId: string;
  orderCode: string;
  userId: string;
  customerName: string;
  amountPhp: number;
  status: 'PENDING' | 'PAID' | 'FAILED';
  mode: string;
  paymongoSessionId: string;
  paymongoPaymentId?: string;
  webhookVerified: boolean;
  createdAt: string;
  paidAt?: string;
}

interface WebhookLog {
  eventId: string;
  eventType: string;
  orderCode?: string;
  txnRef?: string;
  signatureValid: boolean;
  processedAt: string;
}

interface AdminPortalProps {
  user: User | null;
  settings: BusinessSettings;
  onSettingsUpdated: (next: BusinessSettings) => void;
  onCatalogUpdated: () => void;
  onPromosUpdated?: () => void;
  onExitAdmin: () => void;
}

export function AdminPortal({
  user,
  settings,
  onSettingsUpdated,
  onCatalogUpdated,
  onPromosUpdated,
  onExitAdmin,
}: AdminPortalProps) {
  const [checkingRole, setCheckingRole] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminAccess, setAdminAccess] = useState<ResolvedAdminAccess | null>(null);
  const [passcodeRequired, setPasscodeRequired] = useState(false);
  const [passcodeVerified, setPasscodeVerified] = useState(false);
  const [passcodeSource, setPasscodeSource] = useState<'none' | 'env' | 'firestore'>('none');
  const [envPasscodeActive, setEnvPasscodeActive] = useState(false);
  const [firestorePasscodeEnabled, setFirestorePasscodeEnabled] = useState(false);
  const [passcodeVersion, setPasscodeVersion] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [verifyingPasscode, setVerifyingPasscode] = useState(false);
  const [passcodeFailCount, setPasscodeFailCount] = useState(0);
  const [passcodeLockedUntil, setPasscodeLockedUntil] = useState(0);
  const [newPasscodeInput, setNewPasscodeInput] = useState('');
  const [savingPasscode, setSavingPasscode] = useState(false);
  const [passcodeStatusMsg, setPasscodeStatusMsg] = useState('');
  const [passcodeStatusErr, setPasscodeStatusErr] = useState('');
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [signInIssue, setSignInIssue] = useState<ParsedAuthError | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [ledgerTxns, setLedgerTxns] = useState<LedgerTransaction[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLog[]>([]);
  const [paymongoLive, setPaymongoLive] = useState(false);
  const [firestoreProductsCount, setFirestoreProductsCount] = useState<number>(0);

  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>([]);
  const [siteAnalytics, setSiteAnalytics] = useState<{
    totalPageViews: number;
    uniqueVisitors: number;
    todayViews: number;
    lastVisitAt: string | null;
    signedInVisitorsCount: number;
    signedInVisitors: {
      uid: string;
      name: string;
      email: string;
      lastSeenAt: string;
      visits: number;
      lastDevice: string;
      lastPage: string;
    }[];
    recentVisits: {
      id: string;
      visitorLabel: string;
      visitedAt: string;
      device: string;
      page: string;
      visitsCount: number;
      isSignedIn: boolean;
      userUid?: string;
      userName?: string;
      userEmail?: string;
    }[];
  } | null>(null);
  const [visitorLogFilter, setVisitorLogFilter] = useState<'ALL' | 'SIGNED_IN' | 'GUEST'>('ALL');
  const [registeredUsersCount, setRegisteredUsersCount] = useState<number>(0);

  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('ALL');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [selectedOrderItems, setSelectedOrderItems] = useState<OrderItemRecord[]>([]);
  const [selectedProofHistory, setSelectedProofHistory] = useState<ProofHistoryEntry[]>([]);
  const [editOrderStatus, setEditOrderStatus] = useState<OrderStatus>('PENDING');
  const [editPaymentStatus, setEditPaymentStatus] = useState<PaymentStatus>('UNPAID');
  const [editDeliveryFee, setEditDeliveryFee] = useState<number>(0);
  const [editNotificationNote, setEditNotificationNote] = useState<string>('');
  const [editPickupDate, setEditPickupDate] = useState<string>('');
  const [customPriceInput, setCustomPriceInput] = useState<string>('');
  const [customPriceReason, setCustomPriceReason] = useState<string>('');
  const [savingCustomPrice, setSavingCustomPrice] = useState(false);
  const [uploadingDraft, setUploadingDraft] = useState(false);
  const [draftAdminNote, setDraftAdminNote] = useState<string>('');
  const [draftError, setDraftError] = useState<string>('');
  const [unseenOrderIds, setUnseenOrderIds] = useState<string[]>([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [liveAlertOrder, setLiveAlertOrder] = useState<OrderRecord | null>(null);
  const [rejectReasonMap, setRejectReasonMap] = useState<Record<string, string>>({});
  const [processingPaymentId, setProcessingPaymentId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [specCsv, setSpecCsv] = useState({
    paperTypes: '',
    materials: '',
    sizes: '',
    thicknessOptions: '',
    finishingOptions: '',
    colorOptions: '',
  });
  const [uploadingProdImg, setUploadingProdImg] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const [selectedCustomer, setSelectedCustomer] = useState<CustomerProfile | null>(null);

  const [settingsForm, setSettingsForm] = useState<BusinessSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [promotions, setPromotions] = useState<PromotionAdminRecord[]>([]);
  const [promoRedemptions, setPromoRedemptions] = useState<PromoRedemptionAdminRecord[]>([]);
  const [promoStats, setPromoStats] = useState<PromoStatsSummary>({
    totalRedemptions: 0,
    totalDiscountsGiven: 0,
    activePromosCount: 0,
    pendingFbVerificationCount: 0,
  });
  const [editingPromo, setEditingPromo] = useState<Partial<PromotionAdminRecord> | null>(null);
  const [savingPromo, setSavingPromo] = useState(false);
  const [promoModalError, setPromoModalError] = useState('');
  const [verifyingRedemptionId, setVerifyingRedemptionId] = useState<string | null>(null);
  const [restrictedUsers, setRestrictedUsers] = useState<RestrictedUserRecord[]>([]);
  const [viewingFbProof, setViewingFbProof] = useState<PromoRedemptionAdminRecord | null>(null);
  const [viewingBannedProof, setViewingBannedProof] = useState<RestrictedUserRecord | null>(null);
  const [processingBanUserId, setProcessingBanUserId] = useState<string | null>(null);

  useEffect(() => {
    setSettingsForm(settings);
  }, [settings]);

  useEffect(() => {
    if (editingProduct) {
      setSpecCsv({
        paperTypes: (editingProduct.paperTypes || []).join(', '),
        materials: (editingProduct.materials || []).join(', '),
        sizes: (editingProduct.sizes || []).join(', '),
        thicknessOptions: (editingProduct.thicknessOptions || []).join(', '),
        finishingOptions: (editingProduct.finishingOptions || []).join(', '),
        colorOptions: (editingProduct.colorOptions || []).join(', '),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingProduct?.id, Boolean(editingProduct)]);

  useEffect(() => {
    consumeRedirectSignInResult().catch((err) => {
      setSignInIssue(formatFirebaseAuthError(err));
    });
  }, []);

  useEffect(() => {
    let active = true;
    async function verifyAccess() {
      setCheckingRole(true);
      setAuthError('');
      setPasscodeInput('');
      setPasscodeFailCount(0);
      setPasscodeLockedUntil(0);
      try {
        let isServerEnvConfigured = false;
        try {
          const cfgResp = await fetch('/api/paymongo/config-status');
          const contentType = cfgResp.headers.get('content-type') || '';
          if (cfgResp.ok && contentType.includes('application/json')) {
            const cfg = await cfgResp.json();
            isServerEnvConfigured = Boolean(cfg?.adminPasscodeConfigured);
          }
        } catch {
          // Backend config check unavailable; fall back to Firestore passcode check
        }
        if (active) {
          setEnvPasscodeActive(isServerEnvConfigured);
        }

        if (!user) {
          if (active) {
            setIsAdmin(false);
            setAdminAccess(null);
            setFirestorePasscodeEnabled(false);
            setPasscodeSource(isServerEnvConfigured ? 'env' : 'none');
            setPasscodeRequired(isServerEnvConfigured);
            setPasscodeVerified(!isServerEnvConfigured);
          }
          return;
        }
        const access = await getCurrentStaffAccess(user.uid, user.email);
        if (!active) return;

        setIsAdmin(access.allowed);
        setAdminAccess(access);
        if (access.allowed) {
          setSignInIssue(null);
          if (!access.permissions.includes('*') && access.permissions.length > 0) {
            setActiveTab((curr) =>
              access.permissions.includes(curr)
                ? curr
                : (access.permissions[0] as AdminTab),
            );
          }

          const fsStatus = await getAdminPasscodeStatusFirestore();
          if (!active) return;
          setFirestorePasscodeEnabled(fsStatus.enabled);

          if (isServerEnvConfigured) {
            const ver = 'env_v1';
            setPasscodeSource('env');
            setPasscodeVersion(ver);
            setPasscodeRequired(true);
            setPasscodeVerified(hasSavedPasscodeVerification(user.uid, 'env', ver));
          } else if (fsStatus.enabled) {
            const ver = fsStatus.version || 'v1';
            setPasscodeSource('firestore');
            setPasscodeVersion(ver);
            setPasscodeRequired(true);
            setPasscodeVerified(hasSavedPasscodeVerification(user.uid, 'firestore', ver));
          } else {
            setPasscodeSource('none');
            setPasscodeVersion('');
            setPasscodeRequired(false);
            setPasscodeVerified(true);
          }
        } else {
          setFirestorePasscodeEnabled(false);
          setPasscodeSource('none');
          setPasscodeRequired(false);
          setPasscodeVerified(false);
        }
      } catch (err) {
        console.error('Admin check error:', err);
        if (active) {
          setIsAdmin(false);
          setAdminAccess(null);
          setPasscodeSource('none');
          setPasscodeRequired(false);
          setPasscodeVerified(false);
        }
      } finally {
        if (active) setCheckingRole(false);
      }
    }
    verifyAccess();
    return () => {
      active = false;
    };
  }, [user]);

  const handleAdminGoogleSignIn = async () => {
    setSigningIn(true);
    setSignInIssue(null);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setSignInIssue(formatFirebaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleAdminGoogleRedirectSignIn = async () => {
    setSigningIn(true);
    setSignInIssue(null);
    setAuthError('');
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setSignInIssue(formatFirebaseAuthError(err));
      setSigningIn(false);
    }
  };

  const handleCopyHostname = async (hostname: string) => {
    try {
      await navigator.clipboard.writeText(hostname);
      setCopiedHost(true);
      setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // Clipboard write unavailable
    }
  };

  const reloadInventory = useCallback(async () => {
    try {
      const list = await fetchInventoryItemsAdmin();
      setInventoryItems(list);
    } catch {
      // ignore if unavailable
    }
  }, []);

  const reloadStaff = useCallback(async () => {
    try {
      const list = await fetchStaffAccountsAdmin();
      setStaffAccounts(list);
    } catch {
      // ignore if unavailable
    }
  }, []);

  const isRealAdmin =
    adminAccess?.role === 'OWNER' || adminAccess?.role === 'ADMIN';

  const loadAdminData = useCallback(async () => {
    if (!user || !isAdmin || (passcodeRequired && !passcodeVerified)) return;
    setLoadingData(true);
    try {
      const [ordList, prodList, catList, payList, custList, invList, staffList] = await Promise.all([
        fetchAllOrdersAdmin(),
        fetchProducts(true),
        fetchCategories(true),
        fetchAllPaymentsAdmin(),
        fetchAllCustomersAdmin(),
        fetchInventoryItemsAdmin().catch(() => [] as InventoryItem[]),
        fetchStaffAccountsAdmin().catch(() => [] as StaffAccount[]),
      ]);
      setOrders(ordList);
      setProducts(prodList);
      setFirestoreProductsCount(prodList.length);
      setCategories(catList);
      setPayments(payList);
      setCustomers(custList);
      setInventoryItems(invList);
      setStaffAccounts(staffList);

      if (isRealAdmin) {
        try {
          const [usersTotal, analyticsResp] = await Promise.all([
            fetchRegisteredUsersCountAdmin().catch(() => custList.length),
            authFetch('/api/admin/analytics').catch(() => null),
          ]);
          setRegisteredUsersCount(usersTotal);
          if (analyticsResp && analyticsResp.ok) {
            const ct = analyticsResp.headers.get('content-type') || '';
            if (ct.includes('application/json')) {
              const analyticsJson = await parseJsonResponse<{
                totalPageViews?: number;
                uniqueVisitors?: number;
                todayViews?: number;
                lastVisitAt?: string | null;
                signedInVisitorsCount?: number;
                signedInVisitors?: {
                  uid: string;
                  name: string;
                  email: string;
                  lastSeenAt: string;
                  visits: number;
                  lastDevice: string;
                  lastPage: string;
                }[];
                recentVisits?: {
                  id: string;
                  visitorLabel: string;
                  visitedAt: string;
                  device: string;
                  page: string;
                  visitsCount: number;
                  isSignedIn: boolean;
                  userUid?: string;
                  userName?: string;
                  userEmail?: string;
                }[];
              }>(analyticsResp, 'Unable to load site analytics.');
              if (analyticsJson) {
                setSiteAnalytics({
                  totalPageViews: Number(analyticsJson.totalPageViews || 0),
                  uniqueVisitors: Number(analyticsJson.uniqueVisitors || 0),
                  todayViews: Number(analyticsJson.todayViews || 0),
                  lastVisitAt: analyticsJson.lastVisitAt || null,
                  signedInVisitorsCount: Number(analyticsJson.signedInVisitorsCount || 0),
                  signedInVisitors: Array.isArray(analyticsJson.signedInVisitors)
                    ? analyticsJson.signedInVisitors
                    : [],
                  recentVisits: Array.isArray(analyticsJson.recentVisits)
                    ? analyticsJson.recentVisits
                    : [],
                });
              }
            }
          }
        } catch {
          setRegisteredUsersCount(custList.length);
        }
      } else {
        setSiteAnalytics(null);
        setRegisteredUsersCount(0);
      }

      try {
        const ledgerResp = await authFetch('/api/admin/paymongo-ledger');
        if (ledgerResp.ok) {
          const contentType = ledgerResp.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const ledgerJson = await parseJsonResponse<{
              transactions?: typeof ledgerTxns;
              webhookLogs?: typeof webhookLogs;
              liveConfigured?: boolean;
            }>(ledgerResp, 'Unable to load payment ledger.');
            if (ledgerJson) {
              setLedgerTxns(ledgerJson.transactions || []);
              setWebhookLogs(ledgerJson.webhookLogs || []);
              setPaymongoLive(Boolean(ledgerJson.liveConfigured));
            }
          }
        }
      } catch {
        // ledger endpoint unavailable
      }
      try {
        const [promoData, restrictedList] = await Promise.all([
          fetchPromosAdminFirestore(),
          fetchRestrictedUsersAdmin().catch(() => [] as RestrictedUserRecord[]),
        ]);
        setPromotions(promoData.promotions);
        setPromoRedemptions(promoData.redemptions);
        setPromoStats(promoData.stats);
        setRestrictedUsers(restrictedList);
      } catch (err) {
        console.warn('Unable to load promotions from Firestore:', err);
      }
    } finally {
      setLoadingData(false);
    }
  }, [user, isAdmin, isRealAdmin, passcodeRequired, passcodeVerified]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  useEffect(() => {
    if (!user || !isAdmin || (passcodeRequired && !passcodeVerified)) return;

    const unsubscribe = subscribeToAllOrdersAdmin(
      (liveOrders, addedOrders, isInitial) => {
        setOrders(liveOrders);
        if (isInitial) {
          try {
            const rawTs = localStorage.getItem(LAST_SEEN_ORDER_TS_KEY);
            if (rawTs) {
              const lastSeenTs = Number(rawTs);
              if (Number.isFinite(lastSeenTs) && lastSeenTs > 0) {
                const newerIds = liveOrders
                  .filter((o) => {
                    const t = toDateObj(o.createdAt)?.getTime() || 0;
                    return t > lastSeenTs && o.orderStatus !== 'CANCELLED';
                  })
                  .map((o) => o.id);
                if (newerIds.length > 0) {
                  setUnseenOrderIds(newerIds);
                }
              }
            } else {
              localStorage.setItem(LAST_SEEN_ORDER_TS_KEY, String(Date.now()));
            }
          } catch {
            // localStorage unavailable
          }
          return;
        }

        if (addedOrders.length > 0) {
          setUnseenOrderIds((prev) => {
            const next = new Set(prev);
            for (const o of addedOrders) next.add(o.id);
            return Array.from(next);
          });
          setLiveAlertOrder(addedOrders[0]);
          playNewOrderChime();
        }
      },
      (err) => {
        console.error('Live admin order listener error:', err);
      },
    );

    return () => {
      unsubscribe();
    };
  }, [user, isAdmin, passcodeRequired, passcodeVerified]);

  const markAllOrdersSeen = useCallback(() => {
    setUnseenOrderIds([]);
    setLiveAlertOrder(null);
    setAlertsOpen(false);
    try {
      localStorage.setItem(LAST_SEEN_ORDER_TS_KEY, String(Date.now()));
    } catch {
      // localStorage unavailable
    }
  }, []);

  const markOrderSeen = useCallback((orderId: string) => {
    setUnseenOrderIds((prev) => prev.filter((id) => id !== orderId));
    setLiveAlertOrder((prev) => (prev?.id === orderId ? null : prev));
    try {
      localStorage.setItem(LAST_SEEN_ORDER_TS_KEY, String(Date.now()));
    } catch {
      // localStorage unavailable
    }
  }, []);

  const handlePasscodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!passcodeInput.trim()) {
      setAuthError('Please enter the shared admin passcode.');
      return;
    }

    if (passcodeSource === 'env') {
      setVerifyingPasscode(true);
      try {
        const resp = await authFetch('/api/admin/verify-passcode', {
          method: 'POST',
          body: JSON.stringify({ passcode: passcodeInput }),
        });
        const json = await parseJsonResponse<{ error?: string }>(
          resp,
          'Passcode verification endpoint is unavailable on this deployment.',
        );
        if (!resp.ok) {
          throw new Error(json?.error || 'Invalid admin portal passcode');
        }
        if (user?.uid) {
          savePasscodeVerification(user.uid, 'env', passcodeVersion || 'env_v1');
        }
        setPasscodeVerified(true);
        setPasscodeInput('');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Verification failed');
      } finally {
        setVerifyingPasscode(false);
      }
      return;
    }

    if (passcodeSource === 'firestore') {
      const now = Date.now();
      if (passcodeLockedUntil > now) {
        const waitSec = Math.ceil((passcodeLockedUntil - now) / 1000);
        setAuthError(`Too many incorrect attempts. Please wait ${waitSec}s and try again.`);
        return;
      }
      setVerifyingPasscode(true);
      try {
        const matched = await verifyAdminPasscodeFirestore(passcodeInput);
        if (!matched) {
          const nextFails = passcodeFailCount + 1;
          setPasscodeFailCount(nextFails);
          if (nextFails >= 5) {
            setPasscodeLockedUntil(Date.now() + 60_000);
            setPasscodeFailCount(0);
            setAuthError('Too many incorrect attempts. Please wait 60 seconds and try again.');
          } else {
            setAuthError('Invalid admin portal passcode');
          }
          return;
        }
        setPasscodeFailCount(0);
        setPasscodeLockedUntil(0);
        if (user?.uid) {
          savePasscodeVerification(user.uid, 'firestore', passcodeVersion || 'v1');
        }
        setPasscodeVerified(true);
        setPasscodeInput('');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Verification failed');
      } finally {
        setVerifyingPasscode(false);
      }
      return;
    }

    setPasscodeVerified(true);
    setPasscodeInput('');
  };

  const handleSaveSharedPasscode = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminAccess?.isOwner || !user) return;
    setPasscodeStatusMsg('');
    setPasscodeStatusErr('');
    const clean = newPasscodeInput.trim();
    if (clean.length < 4 || clean.length > 64) {
      setPasscodeStatusErr('Passcode must be between 4 and 64 characters.');
      return;
    }
    setSavingPasscode(true);
    try {
      const newVersion = await setAdminPasscodeOwnerFirestore(clean, user.email || 'owner');
      setNewPasscodeInput('');
      setFirestorePasscodeEnabled(true);
      if (!envPasscodeActive) {
        setPasscodeSource('firestore');
        setPasscodeVersion(newVersion || 'v1');
        setPasscodeRequired(true);
        savePasscodeVerification(user.uid, 'firestore', newVersion || 'v1');
        setPasscodeVerified(true);
      }
      setPasscodeStatusMsg(
        envPasscodeActive
          ? 'Saved securely. Note: the server ADMIN_PORTAL_PASSCODE secret currently takes precedence.'
          : 'Shared admin passcode updated. Other admins/staff will be asked to enter the new passcode once.',
      );
    } catch (err) {
      setPasscodeStatusErr(err instanceof Error ? err.message : 'Unable to save passcode.');
    } finally {
      setSavingPasscode(false);
    }
  };

  const handleDisableSharedPasscode = async () => {
    if (!adminAccess?.isOwner) return;
    setPasscodeStatusMsg('');
    setPasscodeStatusErr('');
    setSavingPasscode(true);
    try {
      await disableAdminPasscodeOwnerFirestore();
      setFirestorePasscodeEnabled(false);
      setNewPasscodeInput('');
      if (user?.uid) {
        clearPasscodeVerification(user.uid);
      }
      if (!envPasscodeActive) {
        setPasscodeSource('none');
        setPasscodeVersion('');
        setPasscodeRequired(false);
        setPasscodeVerified(true);
      }
      setPasscodeStatusMsg(
        envPasscodeActive
          ? 'Database passcode removed. The server ADMIN_PORTAL_PASSCODE secret remains active.'
          : 'Shared passcode requirement disabled. Authorized admins/staff can still access via Google Sign-In.',
      );
    } catch (err) {
      setPasscodeStatusErr(err instanceof Error ? err.message : 'Unable to disable passcode.');
    } finally {
      setSavingPasscode(false);
    }
  };

  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.orderStatus !== 'CANCELLED');
    const totalSales = validOrders
      .filter((o) => o.paymentStatus === 'PAID' || o.orderStatus === 'COMPLETED')
      .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const pendingVerification = validOrders.filter(
      (o) => o.paymentStatus === 'PENDING VERIFICATION',
    ).length;
    const pendingPayments = validOrders.filter(
      (o) => o.paymentStatus === 'UNPAID' || o.paymentStatus === 'PENDING' || o.paymentStatus === 'PENDING VERIFICATION',
    ).length;
    const paidOrders = validOrders.filter((o) => o.paymentStatus === 'PAID').length;
    const processingOrders = validOrders.filter((o) =>
      ['PAYMENT CONFIRMED', 'PROCESSING', 'DESIGNING', 'PRINTING'].includes(o.orderStatus),
    ).length;
    const completedOrders = orders.filter((o) => o.orderStatus === 'COMPLETED').length;

    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const dailySales = validOrders
      .filter((o) => {
        const d = toDateObj(o.createdAt);
        return d && now - d.getTime() <= dayMs && (o.paymentStatus === 'PAID' || o.orderStatus === 'COMPLETED');
      })
      .reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    const weeklySales = validOrders
      .filter((o) => {
        const d = toDateObj(o.createdAt);
        return d && now - d.getTime() <= 7 * dayMs && (o.paymentStatus === 'PAID' || o.orderStatus === 'COMPLETED');
      })
      .reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    const monthlySales = validOrders
      .filter((o) => {
        const d = toDateObj(o.createdAt);
        return d && now - d.getTime() <= 30 * dayMs && (o.paymentStatus === 'PAID' || o.orderStatus === 'COMPLETED');
      })
      .reduce((s, o) => s + Number(o.totalAmount || 0), 0);

    return {
      totalOrders: orders.length,
      totalSales,
      pendingVerification,
      pendingPayments,
      paidOrders,
      processingOrders,
      completedOrders,
      dailySales,
      weeklySales,
      monthlySales,
    };
  }, [orders]);

  const bestSellers = useMemo(() => {
    const counts: Record<string, { name: string; count: number; revenue: number }> = {};
    for (const o of orders) {
      if (o.orderStatus === 'CANCELLED') continue;
      const key = o.paymentMethod;
      if (!counts[key]) {
        counts[key] = {
          name: PAYMENT_METHOD_LABELS[key] || key,
          count: 0,
          revenue: 0,
        };
      }
      counts[key].count += 1;
      counts[key].revenue += Number(o.totalAmount || 0);
    }
    return Object.values(counts).sort((a, b) => b.revenue - a.revenue);
  }, [orders]);

  const handleSeedCatalog = async () => {
    setActionMsg('');
    await seedCatalogToFirestore();
    await loadAdminData();
    onCatalogUpdated();
    setActionMsg('Default printing services and categories synced to Firestore.');
  };

  const handleOpenOrder = async (order: OrderRecord) => {
    markOrderSeen(order.id);
    setSelectedOrder(order);
    setEditOrderStatus(order.orderStatus);
    setEditPaymentStatus(order.paymentStatus);
    setEditDeliveryFee(Number(order.deliveryFee || 0));
    setEditNotificationNote(order.customerNotification || '');
    setEditPickupDate(order.confirmedPickupDate || '');
    setCustomPriceInput(String(order.customPriceOverride ?? order.totalAmount ?? ''));
    setCustomPriceReason(order.customPriceReason || '');
    setDraftAdminNote(order.layoutAdminNote || '');
    setDraftError('');
    setSelectedOrderItems([]);
    setSelectedProofHistory([]);
    const [items, history] = await Promise.all([
      fetchOrderItems(order.id),
      fetchProofHistory(order.id),
    ]);
    setSelectedOrderItems(items);
    setSelectedProofHistory(history);
  };

  const computeOrderTotalWithFee = (order: OrderRecord, deliveryFeeVal: number): number => {
    if (typeof order.customPriceOverride === 'number') {
      return Math.max(0, order.customPriceOverride);
    }
    const base =
      Number(order.subtotal || 0) +
      Number(order.designFee || 0) +
      Number(order.rushFee || 0) -
      Number(order.bulkDiscountAmount || 0) -
      Number(order.discountAmount || 0);
    return Math.max(0, base) + Number(deliveryFeeVal || 0);
  };

  const handleSaveOrderStatus = async () => {
    if (!selectedOrder) return;
    if (
      (editOrderStatus === 'PRINTING' ||
        editOrderStatus === 'READY FOR PICKUP' ||
        editOrderStatus === 'OUT FOR DELIVERY') &&
      orderRequiresProofApproval(selectedOrder)
    ) {
      setActionError(
        `Cannot move ${selectedOrder.orderCode} to ${editOrderStatus} until the customer approves the final digital proof.`,
      );
      return;
    }
    setSavingOrder(true);
    setActionError('');
    const updatedTotal = computeOrderTotalWithFee(selectedOrder, editDeliveryFee);
    try {
      await updateOrderStatusAdmin({
        orderId: selectedOrder.id,
        orderCode: selectedOrder.orderCode,
        orderStatus: editOrderStatus,
        paymentStatus: editPaymentStatus,
        deliveryFee: Number(editDeliveryFee || 0),
        totalAmount: updatedTotal,
        deliveryFeeConfirmed: true,
        customerNotification: editNotificationNote,
        confirmedPickupDate: editPickupDate,
      });
      if (selectedOrder.customerEmail) {
        void authFetch('/api/email/order-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientEmail: selectedOrder.customerEmail,
            customerName: selectedOrder.customerName,
            orderCode: selectedOrder.orderCode,
            orderStatus: editOrderStatus,
            paymentStatus: editPaymentStatus,
            totalAmount: updatedTotal,
            pickupDate: editPickupDate.trim(),
            note: editNotificationNote.trim(),
          }),
        }).catch(() => {});
      }
      await loadAdminData();
      setSelectedOrder((prev) =>
        prev
          ? {
              ...prev,
              orderStatus: editOrderStatus,
              paymentStatus: editPaymentStatus,
              deliveryFee: Number(editDeliveryFee || 0),
              totalAmount: updatedTotal,
              deliveryFeeConfirmed: true,
              customerNotification: editNotificationNote,
              confirmedPickupDate: editPickupDate.trim(),
            }
          : null,
      );
      setActionMsg(`Order ${selectedOrder.orderCode} updated.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update order.');
    } finally {
      setSavingOrder(false);
    }
  };

  const handleApplyCustomPrice = async () => {
    if (!selectedOrder || !user) return;
    const parsed = Number(customPriceInput);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setActionError('Please enter a valid custom price amount (0 or higher).');
      return;
    }
    setSavingCustomPrice(true);
    setActionError('');
    try {
      await applyCustomOrderPricingAdmin({
        orderId: selectedOrder.id,
        orderCode: selectedOrder.orderCode,
        customTotal: parsed,
        reason: customPriceReason.trim(),
        adminEmail: user.email || 'admin',
      });
      await loadAdminData();
      setSelectedOrder((prev) =>
        prev
          ? {
              ...prev,
              customPriceOverride: parsed,
              customPriceReason: customPriceReason.trim(),
              customPriceAdjustedBy: user.email || 'admin',
              totalAmount: parsed,
            }
          : null,
      );
      setActionMsg(`Custom price of ${formatPhp(parsed)} applied to ${selectedOrder.orderCode}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to apply custom price.');
    } finally {
      setSavingCustomPrice(false);
    }
  };

  const handleUploadDraft = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedOrder) return;
    setUploadingDraft(true);
    setDraftError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await authFetch('/api/uploads/design', {
        method: 'POST',
        body: formData,
      });
      const json = await parseJsonResponse<{
        error?: string;
        fileName: string;
        storedName: string;
        fileUrl: string;
        mimeType: string;
        fileSize: number;
      }>(resp, 'Draft upload failed because the upload server is unavailable.');
      if (!resp.ok || !json) {
        throw new Error(json?.error || 'Draft upload failed.');
      }
      const nextVersion = await uploadOrderDraftAdmin({
        orderId: selectedOrder.id,
        orderCode: selectedOrder.orderCode,
        orderUserId: selectedOrder.userId,
        draftFile: json,
        layoutAdminNote: draftAdminNote,
        actorName: adminAccess?.staffName || user?.displayName || user?.email || "JM's Studio",
        prevVersion: selectedOrder.proofVersion || 0,
      });
      if (selectedOrder.customerEmail) {
        void authFetch('/api/email/order-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientEmail: selectedOrder.customerEmail,
            customerName: selectedOrder.customerName,
            orderCode: selectedOrder.orderCode,
            orderStatus: 'DESIGNING',
            paymentStatus: selectedOrder.paymentStatus,
            totalAmount: selectedOrder.totalAmount,
            pickupDate: selectedOrder.confirmedPickupDate || '',
            note: draftAdminNote.trim()
              ? `Digital proof v${nextVersion} uploaded for your review. Note: ${draftAdminNote.trim()}`
              : `Digital proof v${nextVersion} is ready for your approval under My Orders.`,
          }),
        }).catch(() => {});
      }
      const history = await fetchProofHistory(selectedOrder.id);
      setSelectedProofHistory(history);
      setSelectedOrder((prev) =>
        prev
          ? {
              ...prev,
              draftUrl: json.fileUrl,
              draftFileName: json.fileName,
              draftMimeType: json.mimeType,
              proofVersion: nextVersion,
              layoutApprovalStatus: 'PENDING_APPROVAL',
              layoutAdminNote: draftAdminNote.trim(),
              layoutRevisionNote: '',
              orderStatus: 'DESIGNING',
            }
          : null,
      );
      setEditOrderStatus('DESIGNING');
      setActionMsg(`Digital proof v${nextVersion} sent to ${selectedOrder.customerName} for approval (${selectedOrder.orderCode}).`);
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : 'Failed to upload layout draft.');
    } finally {
      setUploadingDraft(false);
    }
  };

  const handleApprovePayment = async (order: OrderRecord) => {
    if (!user) return;
    setActionError('');
    setProcessingPaymentId(order.id);
    try {
      await approveOrderPaymentAdmin({
        orderId: order.id,
        orderCode: order.orderCode,
        userId: order.userId,
        adminEmail: user.email || 'admin',
      });
      if (order.customerEmail) {
        void authFetch('/api/email/order-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientEmail: order.customerEmail,
            customerName: order.customerName,
            orderCode: order.orderCode,
            orderStatus: 'PAYMENT CONFIRMED',
            paymentStatus: 'PAID',
            totalAmount: order.totalAmount,
            pickupDate: order.confirmedPickupDate || '',
            note: 'Your payment has been verified and confirmed. Thank you!',
          }),
        }).catch(() => {});
      }
      await loadAdminData();
      setActionMsg(`Approved payment for ${order.orderCode}. Order is now PAID & PAYMENT CONFIRMED.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to approve payment.');
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const handleRejectPayment = async (order: OrderRecord) => {
    if (!user) return;
    setActionError('');
    setProcessingPaymentId(order.id);
    const reason =
      (rejectReasonMap[order.id] || '').trim() ||
      'Invalid or unclear receipt. Please re-upload a valid screenshot or contact us on Messenger.';
    try {
      await rejectOrderPaymentAdmin({
        orderId: order.id,
        orderCode: order.orderCode,
        userId: order.userId,
        adminEmail: user.email || 'admin',
        reason,
      });
      if (order.customerEmail) {
        void authFetch('/api/email/order-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientEmail: order.customerEmail,
            customerName: order.customerName,
            orderCode: order.orderCode,
            orderStatus: 'PENDING VERIFICATION',
            paymentStatus: 'REJECTED',
            totalAmount: order.totalAmount,
            note: reason,
            forceSend: true,
          }),
        }).catch(() => {});
      }
      await loadAdminData();
      setActionMsg(`Rejected payment for ${order.orderCode}. Customer has been notified.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to reject payment.');
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const handleConfirmCodPayment = async (order: OrderRecord) => {
    if (!user) return;
    setActionError('');
    setProcessingPaymentId(order.id);
    try {
      await confirmCodPaymentAdmin({
        orderId: order.id,
        orderCode: order.orderCode,
        adminEmail: user.email || 'admin',
      });
      if (order.customerEmail) {
        void authFetch('/api/email/order-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientEmail: order.customerEmail,
            customerName: order.customerName,
            orderCode: order.orderCode,
            orderStatus: order.orderStatus,
            paymentStatus: 'PAID',
            totalAmount: order.totalAmount,
            note: 'Cash payment received and confirmed. Thank you!',
            forceSend: true,
          }),
        }).catch(() => {});
      }
      await loadAdminData();
      setActionMsg(`Confirmed cash payment collected for ${order.orderCode}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to confirm COD payment.');
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const handleProductImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingProduct) return;
    const formData = new FormData();
    formData.append('file', file);
    setUploadingProdImg(true);
    try {
      const resp = await authFetch('/api/uploads/product-image', {
        method: 'POST',
        body: formData,
      });
      const json = await parseJsonResponse<{ error?: string; fileUrl: string }>(
        resp,
        'Image upload failed because the upload server is unavailable.',
      );
      if (!resp.ok || !json) throw new Error(json?.error || 'Image upload failed');
      setEditingProduct((prev) => (prev ? { ...prev, imageUrl: json.fileUrl } : null));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to upload product image');
    } finally {
      setUploadingProdImg(false);
    }
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    const cat = categories.find((c) => c.id === editingProduct.categoryId) || categories[0];
    if (!cat) {
      setActionError('Please create a category first.');
      return;
    }
    setSavingProduct(true);
    try {
      await saveProductAdmin({
        id: editingProduct.id,
        name: String(editingProduct.name || ''),
        slug: String(editingProduct.slug || ''),
        categoryId: cat.id,
        categoryName: cat.name,
        description: String(editingProduct.description || ''),
        basePrice: Number(editingProduct.basePrice || 0),
        unitLabel: String(editingProduct.unitLabel || 'per piece'),
        imageUrl: editingProduct.imageUrl || '',
        turnaround: editingProduct.turnaround || '',
        specHint: editingProduct.specHint || '',
        importantNote: editingProduct.importantNote || '',
        priceOptions: editingProduct.priceOptions || [],
        sizeGuide: editingProduct.sizeGuide || [],
        minOrderQty: Math.max(1, Math.floor(Number(editingProduct.minOrderQty || 1))),
        paperTypes: parseCsvList(specCsv.paperTypes),
        materials: parseCsvList(specCsv.materials),
        sizes: parseCsvList(specCsv.sizes),
        thicknessOptions: parseCsvList(specCsv.thicknessOptions),
        finishingOptions: parseCsvList(specCsv.finishingOptions),
        colorOptions: parseCsvList(specCsv.colorOptions),
        popular: Boolean(editingProduct.popular),
        active: editingProduct.active !== false,
      });
      setEditingProduct(null);
      await loadAdminData();
      onCatalogUpdated();
      setActionMsg('Studio rate & service details saved successfully.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save service rates.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (prod: Product) => {
    await deleteProductAdmin(prod.id);
    await loadAdminData();
    onCatalogUpdated();
    setActionMsg(`Removed "${prod.name}".`);
  };

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    await saveCategoryAdmin({
      name: newCatName.trim(),
      slug: newCatName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-'),
      sortOrder: categories.length + 1,
      active: true,
    });
    setNewCatName('');
    await loadAdminData();
    onCatalogUpdated();
  };

  // Legacy PayMongo sync unused after manual verification update; keep placeholder clean
  void ledgerTxns;
  void webhookLogs;
  void paymongoLive;

  const handleSavePromo = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPromo) return;
    setPromoModalError('');
    setSavingPromo(true);
    try {
      const isEdit = Boolean(editingPromo.id);
      await savePromoAdminFirestore({
        existingCodeId: editingPromo.id,
        name: editingPromo.name || '',
        code: editingPromo.code || '',
        description: editingPromo.description || '',
        discountAmount: Number(editingPromo.discountAmount ?? 20),
        minOrderAmount: Number(editingPromo.minOrderAmount ?? 1),
        maxDiscountAmount: Number(editingPromo.maxDiscountAmount ?? 20),
        freeOrderUnder20: editingPromo.freeOrderUnder20 !== false,
        oneTimePerCustomer: editingPromo.oneTimePerCustomer !== false,
        requiresFbFollow: editingPromo.requiresFbFollow !== false,
        active: editingPromo.active !== false,
        expiresAt: editingPromo.expiresAt || '',
      });
      setEditingPromo(null);
      await loadAdminData();
      onPromosUpdated?.();
      setActionMsg(isEdit ? 'Promotion updated successfully.' : 'New promo code created.');
    } catch (err) {
      setPromoModalError(err instanceof Error ? err.message : 'Unable to save promo code');
    } finally {
      setSavingPromo(false);
    }
  };

  const handleTogglePromoActive = async (promo: PromotionAdminRecord) => {
    setActionError('');
    try {
      await togglePromoActiveAdminFirestore(promo.id, !promo.active);
      await loadAdminData();
      onPromosUpdated?.();
      setActionMsg(`Promo ${promo.code} ${!promo.active ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update promo status');
    }
  };

  const handleDeletePromo = async (promo: PromotionAdminRecord) => {
    setActionError('');
    try {
      await deletePromoAdminFirestore(promo.id);
      await loadAdminData();
      onPromosUpdated?.();
      setActionMsg(`Deleted promo code ${promo.code}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete promo');
    }
  };

  const handleVerifyFbFollow = async (
    redemption: PromoRedemptionAdminRecord,
    status: 'VERIFIED' | 'REJECTED',
  ) => {
    setActionError('');
    setVerifyingRedemptionId(redemption.id);
    try {
      await verifyPromoRedemptionFbAdminFirestore({
        redemptionId: redemption.id,
        status,
        adminEmail: user?.email || 'admin',
      });
      await loadAdminData();
      setActionMsg(
        `Facebook follow status for ${redemption.customerName} (${redemption.orderCode}) marked ${status}.`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update Facebook follow verification',
      );
    } finally {
      setVerifyingRedemptionId(null);
    }
  };

  const handleBanRedemptionUser = async (redemption: PromoRedemptionAdminRecord) => {
    if (!redemption.userId) return;
    if (user?.uid && redemption.userId === user.uid) {
      setActionError('You cannot ban your own signed-in admin account.');
      return;
    }
    setActionError('');
    setProcessingBanUserId(redemption.userId);
    try {
      await Promise.all([
        verifyPromoRedemptionFbAdminFirestore({
          redemptionId: redemption.id,
          status: 'REJECTED',
          adminEmail: user?.email || 'admin',
          adminNote: "Rejected & user restricted for not following JM's Facebook Page.",
        }),
        restrictUserAdmin({
          userId: redemption.userId,
          email: redemption.customerEmail,
          customerName: redemption.customerName,
          reason:
            "Did not follow JM's Layout and Printing Services on Facebook or submitted invalid follow proof.",
          promoCode: redemption.promoCode,
          orderCode: redemption.orderCode,
          adminEmail: user?.email || 'admin',
        }),
        authFetch('/api/admin/ban-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: redemption.userId,
            email: redemption.customerEmail,
            reason:
              "Did not follow JM's Layout and Printing Services on Facebook or submitted invalid follow proof.",
          }),
        }).catch(() => null),
      ]);
      await loadAdminData();
      setViewingFbProof((curr) => (curr?.id === redemption.id ? null : curr));
      setActionMsg(
        `${redemption.customerName} (${redemption.customerEmail}) has been restricted/banned from using the site.`,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to restrict customer account.');
    } finally {
      setProcessingBanUserId(null);
    }
  };

  const handleUnbanUser = async (record: RestrictedUserRecord) => {
    setActionError('');
    setProcessingBanUserId(record.userId);
    try {
      await Promise.all([
        unrestrictUserAdmin(record.userId),
        authFetch('/api/admin/unban-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: record.userId }),
        }).catch(() => null),
      ]);
      await loadAdminData();
      setActionMsg(
        `Restored site access for ${record.customerName || record.email || record.userId}.`,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to restore customer access.');
    } finally {
      setProcessingBanUserId(null);
    }
  };

  const handleRebanUser = async (record: RestrictedUserRecord) => {
    setActionError('');
    setProcessingBanUserId(record.userId);
    try {
      await Promise.all([
        restrictUserAdmin({
          userId: record.userId,
          email: record.email,
          customerName: record.customerName,
          reason: record.reason,
          promoCode: record.promoCode,
          orderCode: record.orderCode,
          adminEmail: user?.email || 'admin',
        }),
        authFetch('/api/admin/ban-user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: record.userId,
            email: record.email,
            reason: record.reason,
          }),
        }).catch(() => null),
      ]);
      await loadAdminData();
      setActionMsg(`Re-restricted access for ${record.customerName || record.email || record.userId}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to restrict user.');
    } finally {
      setProcessingBanUserId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Order Code',
      'Customer Name',
      'Email',
      'Phone',
      'Fulfillment',
      'Payment Method',
      'Payment Status',
      'Order Status',
      'Subtotal',
      'Promo Code',
      'Discount',
      'Delivery Fee',
      'Total Amount',
      'Created At',
    ];
    const rows = orders.map((o) => [
      o.orderCode,
      o.customerName,
      o.customerEmail,
      o.customerPhone,
      o.fulfillmentType,
      o.paymentMethod,
      o.paymentStatus,
      o.orderStatus,
      o.subtotal,
      o.promoCode || '',
      o.discountAmount || 0,
      o.deliveryFee,
      o.totalAmount,
      formatFirestoreDate(o.createdAt),
    ]);
    const csv = [headers, ...rows]
      .map((row) =>
        row.map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`).join(','),
      )
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jms-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    setUploadingLogo(true);
    try {
      const resp = await authFetch('/api/uploads/product-image', {
        method: 'POST',
        body: formData,
      });
      const json = await parseJsonResponse<{ error?: string; fileUrl: string }>(
        resp,
        'Logo upload failed because the upload server is unavailable.',
      );
      if (!resp.ok || !json) throw new Error(json?.error || 'Logo upload failed');
      setSettingsForm((prev) => ({ ...prev, logoUrl: json.fileUrl }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to upload logo');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setActionError('');
    try {
      await Promise.all([
        saveBusinessSettingsAdmin(settingsForm),
        saveExperienceSettingsAdmin(settingsForm),
      ]);
      onSettingsUpdated(settingsForm);
      setActionMsg('Storefront & Studio Rates settings saved.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSelectTheme = async (nextTheme: SeasonalTheme) => {
    const nextSettings: BusinessSettings = { ...settingsForm, seasonalTheme: nextTheme };
    setSettingsForm(nextSettings);
    setSavingSettings(true);
    setActionError('');
    try {
      await saveExperienceSettingsAdmin(nextSettings);
      onSettingsUpdated(nextSettings);
      const meta = SEASONAL_THEMES.find((t) => t.id === nextTheme);
      setActionMsg(`Storefront theme switched to ${meta?.label || nextTheme} live for all visitors.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update storefront theme.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveMaintenanceSettings = async (
    nextSettings: BusinessSettings,
    message?: string,
  ) => {
    setSavingSettings(true);
    setActionError('');
    try {
      await saveExperienceSettingsAdmin(nextSettings);
      onSettingsUpdated(nextSettings);
      if (message) setActionMsg(message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save maintenance mode settings.';
      setActionError(msg);
      throw err;
    } finally {
      setSavingSettings(false);
    }
  };

  if (checkingRole) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6">
        <p className="text-sm font-medium text-[#89818A]">Verifying administrator credentials...</p>
      </div>
    );
  }

  if (!user || !isAdmin || (passcodeRequired && !passcodeVerified)) {
    return (
      <div className="min-h-[80vh] bg-[#FFF9FC] flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full pink-card rounded-[28px] p-8 space-y-6">
          <div className="flex items-center gap-3.5">
            <img
              src={settings.logoUrl || BUSINESS_LOGO_URL}
              alt="JM's Layout and Printing Services"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border-2 border-[#F8A8C5]"
            />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
                Restricted Access
              </p>
              <h1 className="text-xl font-semibold text-[#29232A]">Admin Portal Login</h1>
            </div>
          </div>

          {!user ? (
            <div className="space-y-4">
              <p className="text-sm text-[#89818A] leading-relaxed">
                Sign in with your authorized administrator Google account to manage orders, printing services, GCash transactions, and store settings.
              </p>
              <button
                type="button"
                disabled={signingIn}
                onClick={handleAdminGoogleSignIn}
                className="w-full py-3.5 px-6 rounded-full pink-btn-primary text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Lock className="w-4 h-4" />
                <span>{signingIn ? 'Opening Google Sign-In...' : 'Sign in with Admin Google Account'}</span>
              </button>

              {signInIssue && (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2.5 leading-relaxed">
                  <p className="font-semibold">Sign-in could not be completed</p>
                  <p>{signInIssue.message}</p>
                  {signInIssue.needsAuthorizedDomain && signInIssue.hostname && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between gap-2 bg-white border border-red-200 rounded-xl px-3 py-2">
                        <code className="text-[11px] font-mono text-[#29232A] truncate">
                          {signInIssue.hostname}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyHostname(signInIssue.hostname)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#F43F78] shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{copiedHost ? 'Copied!' : 'Copy'}</span>
                        </button>
                      </div>
                      <a
                        href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F43F78] hover:underline"
                      >
                        <span>Open Firebase Authentication → Authorized Domains</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                  {signInIssue.needsRedirectFallback && (
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={handleAdminGoogleRedirectSignIn}
                      className="w-full py-2.5 px-4 rounded-full bg-white border border-red-200 text-xs font-semibold text-[#29232A] hover:bg-red-100/60"
                    >
                      Sign in via Redirect Instead
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : !isAdmin ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed space-y-1">
                <p>
                  The account <strong>{user.email}</strong> does not have administrator privileges.
                </p>
                <p className="text-[11px] text-red-700">
                  Please sign in with the owner account or an active employee Google account added in Staff Management.
                </p>
              </div>
              {signInIssue && (
                <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
                  {signInIssue.message}
                </div>
              )}
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={handleAdminGoogleSignIn}
                  className="flex-1 py-2.5 px-4 rounded-full pink-btn-primary text-xs font-medium disabled:opacity-60"
                >
                  {signingIn ? 'Switching...' : 'Switch Google Account'}
                </button>
                <button
                  type="button"
                  onClick={() => logOut()}
                  className="py-2.5 px-4 rounded-full border border-[#FCE4EC] text-xs font-medium text-[#29232A] hover:bg-[#FCE4EC]/40"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePasscodeSubmit} className="space-y-4">
              <p className="text-sm text-[#89818A]">
                Signed in as <strong className="text-[#29232A]">{user.email}</strong>. Enter the shared admin passcode once on this device to unlock the dashboard.
              </p>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Shared Admin Portal Passcode"
                className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
              />
              {authError && <p className="text-xs font-medium text-red-600">{authError}</p>}
              <button
                type="submit"
                disabled={verifyingPasscode}
                className="w-full py-3 px-5 rounded-full pink-btn-primary text-sm font-medium disabled:opacity-60"
              >
                {verifyingPasscode ? 'Verifying...' : 'Unlock Admin Dashboard'}
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-[#FCE4EC] text-center">
            <button
              type="button"
              onClick={onExitAdmin}
              className="text-xs font-medium text-[#89818A] hover:text-[#F43F78]"
            >
              ← Return to Customer Storefront
            </button>
          </div>
        </div>
      </div>
    );
  }

  const filteredOrders = orders.filter((o) => {
    const matchesStatus = orderStatusFilter === 'ALL' || o.orderStatus === orderStatusFilter;
    const q = orderSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      o.orderCode.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerEmail.toLowerCase().includes(q) ||
      o.customerPhone.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const activeQueueCount = orders.filter(
    (o) => o.orderStatus !== 'COMPLETED' && o.orderStatus !== 'CANCELLED',
  ).length;
  const unseenOrders = orders.filter((o) => unseenOrderIds.includes(o.id));

  const lowStockCount = inventoryItems.filter((i) => i.quantity <= i.lowStockThreshold).length;

  const allNavTabs: { id: AdminTab; label: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'orders', label: 'Orders', icon: ShoppingBag, badge: unseenOrders.length || undefined },
    { id: 'queue', label: 'Production Queue', icon: ListOrdered, badge: activeQueueCount || undefined },
    { id: 'walk-in-qr', label: 'Walk-In QR Print', icon: QrCode },
    { id: 'inventory', label: 'Inventory & Supplies', icon: Boxes, badge: lowStockCount || undefined },
    { id: 'studio-rates', label: 'Official Studio Rates', icon: Tag },
    { id: 'payments', label: 'Payment & Delivery', icon: CreditCard },
    { id: 'promotions', label: 'Promotions', icon: Gift },
    { id: 'products', label: 'Products & Services', icon: Package },
    { id: 'featured-clients', label: 'Featured Clients', icon: Camera },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'reports', label: 'Sales Reports', icon: BarChart3 },
    { id: 'staff', label: 'Employee Accounts', icon: UserCog },
    { id: 'email-automation', label: 'Email Automation', icon: Mail },
    { id: 'settings', label: 'Website Settings', icon: Settings },
  ];

  const perms = adminAccess?.permissions || [];
  const canSeeTab = (tabId: AdminTab) =>
    perms.includes('*') || perms.includes(tabId);
  const navTabs = allNavTabs.filter((t) => canSeeTab(t.id));

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#FFF9FC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-[#FCE4EC] flex-col justify-between shrink-0">
        <div className="p-4 space-y-6">
          <div className="px-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F43F78]">
                Admin Console
              </p>
              {adminAccess?.role && (
                <span className="px-2 py-0.5 rounded-full bg-[#FCE4EC] text-[#F43F78] text-[10px] font-bold">
                  {adminAccess.role}
                </span>
              )}
            </div>
            <p className="text-sm font-semibold text-[#29232A] truncate mt-0.5">
              {adminAccess?.staffName || user.email}
            </p>
          </div>

          <nav className="space-y-1.5">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-full text-sm font-medium transition-all ${
                    active
                      ? 'pink-btn-primary'
                      : 'text-[#89818A] hover:bg-[#FCE4EC]/50 hover:text-[#29232A]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate flex-1 text-left">{tab.label}</span>
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                        active
                          ? 'bg-white/25 text-white'
                          : tab.id === 'orders'
                            ? 'bg-[#F43F78] text-white'
                            : tab.id === 'inventory'
                              ? 'bg-amber-500 text-white'
                              : 'bg-[#FCE4EC] text-[#F43F78]'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#FCE4EC] space-y-2">
          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full px-4 py-2 rounded-full text-xs font-medium text-[#29232A] hover:bg-[#FCE4EC]/50 text-left"
          >
            View Customer Storefront
          </button>
          <button
            type="button"
            onClick={() => logOut()}
            className="w-full flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium text-[#F43F78] hover:bg-[#FCE4EC]/40"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-[#29232A]/45 backdrop-blur-xs">
          <div className="w-68 bg-white h-full p-5 flex flex-col justify-between rounded-r-[28px]">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#29232A]">Admin Navigation</span>
                <button type="button" onClick={() => setSidebarOpen(false)} className="p-1.5">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="space-y-1.5">
                {navTabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab.id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-full text-sm font-medium ${
                        activeTab === tab.id
                          ? 'pink-btn-primary'
                          : 'text-[#89818A] hover:bg-[#FCE4EC]/50'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="flex-1 text-left">{tab.label}</span>
                      {tab.badge !== undefined && tab.badge > 0 && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                            activeTab === tab.id
                              ? 'bg-white/25 text-white'
                              : tab.id === 'orders'
                                ? 'bg-[#F43F78] text-white'
                                : 'bg-[#FCE4EC] text-[#F43F78]'
                          }`}
                        >
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={() => logOut()}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#F43F78]"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#FCE4EC]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-full border border-[#FCE4EC] bg-white text-[#29232A]"
              aria-label="Open admin menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-xs text-[#89818A]">
              JM&apos;s Admin /{' '}
              <span className="text-[#29232A] font-semibold">
                {navTabs.find((t) => t.id === activeTab)?.label}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {canSeeTab('settings') && (
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => {
                  const nextOn = !settingsForm.maintenanceMode;
                  const nextSettings: BusinessSettings = {
                    ...settingsForm,
                    maintenanceMode: nextOn,
                  };
                  setSettingsForm(nextSettings);
                  void handleSaveMaintenanceSettings(
                    nextSettings,
                    nextOn
                      ? 'Maintenance Mode turned ON — visitors see the aesthetic pink screen.'
                      : 'Maintenance Mode turned OFF — your store is now open!',
                  );
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  settingsForm.maintenanceMode
                    ? 'bg-[#F43F78] border-[#F43F78] text-white shadow-xs hover:bg-[#D81B60]'
                    : 'bg-white border-[#FCE4EC] text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50'
                }`}
                title="Click to quickly open or close the storefront for maintenance"
              >
                <Power className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {settingsForm.maintenanceMode ? 'Maintenance ON' : 'Store Open'}
                </span>
              </button>
            )}
            {firestoreProductsCount === 0 && (
              <button
                type="button"
                onClick={handleSeedCatalog}
                className="pink-btn-primary px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap shrink-0"
              >
                Sync Default 13 Services
              </button>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((o) => !o)}
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#FCE4EC] bg-white hover:border-[#F8A8C5] text-[#29232A] shrink-0"
                aria-label="New order alerts"
              >
                <Bell className={`w-4 h-4 ${unseenOrders.length > 0 ? 'text-[#F43F78]' : 'text-[#89818A]'}`} />
                {unseenOrders.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F43F78] text-white text-[10px] font-bold flex items-center justify-center">
                    {unseenOrders.length > 9 ? '9+' : unseenOrders.length}
                  </span>
                )}
              </button>
              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#FCE4EC] rounded-2xl shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#FCE4EC] flex items-center justify-between bg-[#FFF9FC]">
                    <span className="text-xs font-semibold text-[#29232A]">
                      New Order Alerts ({unseenOrders.length})
                    </span>
                    {unseenOrders.length > 0 && (
                      <button
                        type="button"
                        onClick={markAllOrdersSeen}
                        className="text-[11px] font-semibold text-[#F43F78] hover:underline"
                      >
                        Mark all seen
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#FCE4EC]/70">
                    {unseenOrders.length === 0 ? (
                      <div className="p-5 text-center text-xs text-[#89818A]">
                        All caught up! New customer orders will appear here instantly.
                      </div>
                    ) : (
                      unseenOrders.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => {
                            setAlertsOpen(false);
                            setActiveTab('orders');
                            void handleOpenOrder(o);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-[#FCE4EC]/25 transition-colors space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-[#F43F78]">
                              {o.orderCode}
                            </span>
                            <span className="font-mono text-xs font-semibold text-[#29232A]">
                              {formatPhp(o.totalAmount)}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-[#29232A] truncate">
                            {o.customerName}
                          </p>
                          <p className="text-[11px] text-[#89818A]">
                            {o.deliveryOption ? DELIVERY_OPTION_LABELS[o.deliveryOption] : o.fulfillmentType}
                            {' · '}
                            {formatFirestoreDate(o.createdAt)}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={loadAdminData}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#FCE4EC] bg-white hover:border-[#F8A8C5] text-xs font-medium text-[#29232A] whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#F43F78] ${loadingData ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {liveAlertOrder && (
          <div className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] bg-white border-2 border-[#F43F78] rounded-2xl shadow-2xl p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-full bg-[#FCE4EC] flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4 text-[#F43F78]" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[#F43F78] uppercase tracking-wide">
                    New Order Received
                  </p>
                  <p className="text-sm font-semibold text-[#29232A]">
                    {liveAlertOrder.customerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLiveAlertOrder(null)}
                className="p-1 rounded-full hover:bg-[#FCE4EC]/50 text-[#89818A]"
                aria-label="Dismiss new order alert"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#89818A]">
              Order <span className="font-mono font-semibold text-[#29232A]">{liveAlertOrder.orderCode}</span>
              {' · '}
              <span className="font-mono font-semibold text-[#29232A]">
                {formatPhp(liveAlertOrder.totalAmount)}
              </span>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = liveAlertOrder;
                  setActiveTab('orders');
                  void handleOpenOrder(target);
                }}
                className="pink-btn-primary px-4 py-1.5 rounded-full text-xs font-semibold"
              >
                View Order
              </button>
              <button
                type="button"
                onClick={() => markOrderSeen(liveAlertOrder.id)}
                className="px-3 py-1.5 rounded-full border border-[#FCE4EC] text-xs font-medium text-[#89818A] hover:text-[#29232A]"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {actionMsg && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between">
            <span>{actionMsg}</span>
            <button type="button" onClick={() => setActionMsg('')} className="text-emerald-700 font-semibold">
              Dismiss
            </button>
          </div>
        )}
        {actionError && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center justify-between">
            <span>{actionError}</span>
            <button type="button" onClick={() => setActionError('')} className="text-red-700 font-semibold">
              Dismiss
            </button>
          </div>
        )}

        {/* 1. OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {metrics.pendingVerification > 0 && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-amber-900">
                  <p className="font-semibold text-sm">
                    {metrics.pendingVerification} Online Payment Receipt(s) Pending Verification
                  </p>
                  <p className="mt-0.5">
                    Review uploaded GCash / MariBank screenshots before approving and marking orders as PAID.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('payments')}
                  className="pink-btn-primary px-4 py-2 rounded-full text-xs font-medium"
                >
                  Review Receipts Now
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
              {[
                { label: 'Total Orders', value: String(metrics.totalOrders) },
                { label: 'Total Sales', value: formatPhp(metrics.totalSales) },
                { label: 'Pending Verifications', value: String(metrics.pendingVerification) },
                { label: 'Paid Orders', value: String(metrics.paidOrders) },
                { label: 'Processing', value: String(metrics.processingOrders) },
                { label: 'Completed', value: String(metrics.completedOrders) },
              ].map((stat) => (
                <div key={stat.label} className="pink-card rounded-2xl p-4">
                  <p className="text-[11px] font-medium text-[#89818A]">{stat.label}</p>
                  <p className="text-xl font-semibold font-mono tabular-nums text-[#29232A] mt-1.5">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            {isRealAdmin && (
              <div className="pink-card rounded-[24px] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-[#F43F78]" />
                    <h2 className="text-sm font-semibold text-[#29232A]">
                      Live Storefront Audience &amp; Registered Users
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FCE4EC] text-[#F43F78] text-[10px] font-bold uppercase tracking-wider">
                      <Lock className="w-3 h-3" />
                      Admin Only
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('customers')}
                      className="text-xs font-medium text-[#F43F78] hover:underline"
                    >
                      View Visitor Log →
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] p-4">
                    <p className="text-[11px] font-medium text-[#89818A]">Total Users Viewed Site</p>
                    <p className="text-2xl font-semibold font-mono tabular-nums text-[#29232A] mt-1">
                      {(siteAnalytics?.totalPageViews ?? 0).toLocaleString()}
                    </p>
                    <p className="text-[11px] text-[#89818A] mt-1">
                      {(siteAnalytics?.todayViews ?? 0).toLocaleString()} views today
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] p-4">
                    <p className="text-[11px] font-medium text-[#89818A]">Unique Visitors</p>
                    <p className="text-2xl font-semibold font-mono tabular-nums text-[#29232A] mt-1">
                      {(siteAnalytics?.uniqueVisitors ?? 0).toLocaleString()}
                    </p>
                    <p className="text-[11px] text-[#89818A] mt-1">
                      {(siteAnalytics?.signedInVisitorsCount ?? 0).toLocaleString()} signed-in ·{' '}
                      {Math.max(
                        0,
                        (siteAnalytics?.uniqueVisitors ?? 0) -
                          (siteAnalytics?.signedInVisitorsCount ?? 0),
                      ).toLocaleString()}{' '}
                      guest(s)
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] p-4">
                    <p className="text-[11px] font-medium text-[#89818A]">Total Registered Users</p>
                    <p className="text-2xl font-semibold font-mono tabular-nums text-[#F43F78] mt-1">
                      {(registeredUsersCount || customers.length).toLocaleString()}
                    </p>
                    <p className="text-[11px] text-[#89818A] mt-1">
                      Verified Google accounts synced
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="pink-card rounded-[24px] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#FCE4EC] flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#29232A]">Recent Transactions</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="text-xs font-medium text-[#F43F78] hover:underline"
                >
                  Manage All Orders →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A] uppercase">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Order ID</th>
                      <th className="px-4 py-3 font-semibold">Customer</th>
                      <th className="px-4 py-3 font-semibold">Order Status</th>
                      <th className="px-4 py-3 font-semibold">Payment</th>
                      <th className="px-4 py-3 font-semibold text-right">Amount</th>
                      <th className="px-4 py-3 font-semibold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FCE4EC]/70">
                    {orders.slice(0, 8).map((order) => (
                      <tr
                        key={order.id}
                        onClick={() => {
                          setActiveTab('orders');
                          handleOpenOrder(order);
                        }}
                        className="hover:bg-[#FCE4EC]/25 cursor-pointer"
                      >
                        <td className="px-4 py-3 font-mono font-semibold text-[#F43F78]">
                          {order.orderCode}
                        </td>
                        <td className="px-4 py-3 text-[#29232A] font-medium">
                          {order.customerName}
                        </td>
                        <td className="px-4 py-3 text-[#29232A]">{order.orderStatus}</td>
                        <td className="px-4 py-3 font-semibold">
                          <span
                            className={
                              order.paymentStatus === 'PAID'
                                ? 'text-emerald-700'
                                : order.paymentStatus === 'FAILED'
                                  ? 'text-red-600'
                                  : 'text-[#F43F78]'
                            }
                          >
                            {order.paymentStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#29232A]">
                          {formatPhp(order.totalAmount)}
                        </td>
                        <td className="px-4 py-3 text-[#89818A]">
                          {formatFirestoreDate(order.createdAt)}
                        </td>
                      </tr>
                    ))}
                    {orders.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-[#89818A]">
                          No orders placed yet. Orders from the storefront will appear here automatically.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 2. ORDER MANAGEMENT TAB */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#89818A] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search Order ID, customer name, email, or phone..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-full border border-[#FCE4EC] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                />
              </div>
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="rounded-full border border-[#FCE4EC] bg-white px-4 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
              >
                <option value="ALL">All Statuses ({orders.length})</option>
                {ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="pink-card rounded-[24px] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A] uppercase">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Order ID</th>
                      <th className="px-4 py-3 font-semibold">Customer</th>
                      <th className="px-4 py-3 font-semibold">Fulfillment</th>
                      <th className="px-4 py-3 font-semibold">Payment</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Total</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FCE4EC]/70">
                    {filteredOrders.map((order) => (
                      <tr key={order.id} className="hover:bg-[#FCE4EC]/20">
                        <td className="px-4 py-3 font-mono font-semibold text-[#29232A]">
                          <p>{order.orderCode}</p>
                          <div className="flex flex-wrap gap-1 mt-0.5 font-sans">
                            {order.rushOrderRequested && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[9px] font-bold">
                                <Zap className="w-2.5 h-2.5" />
                                RUSH
                              </span>
                            )}
                            {order.customLayoutRequested && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FCE4EC] text-[#F43F78] text-[9px] font-bold">
                                <Palette className="w-2.5 h-2.5" />
                                DESIGN
                              </span>
                            )}
                            {typeof order.customPriceOverride === 'number' && (
                              <span className="px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[9px] font-bold">
                                CUSTOM ₱
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#29232A]">{order.customerName}</p>
                          <p className="text-[#89818A]">{order.customerPhone}</p>
                        </td>
                        <td className="px-4 py-3 text-[#89818A]">
                          <p>
                            {order.deliveryOption
                              ? DELIVERY_OPTION_LABELS[order.deliveryOption]
                              : order.fulfillmentType}
                          </p>
                          {order.confirmedPickupDate && (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#29232A]">
                              <Calendar className="w-3 h-3 text-[#F43F78]" />
                              <span>{formatPickupShort(order.confirmedPickupDate)}</span>
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-semibold ${
                              order.paymentStatus === 'PAID'
                                ? 'text-emerald-700'
                                : order.paymentStatus === 'PENDING VERIFICATION'
                                  ? 'text-amber-700'
                                  : order.paymentStatus === 'REJECTED'
                                    ? 'text-red-600'
                                    : 'text-[#F43F78]'
                            }`}
                          >
                            {order.paymentStatus}
                          </span>
                          <span className="text-[#89818A]">
                            {' '}· {PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#F43F78]">{order.orderStatus}</p>
                          {order.layoutApprovalStatus === 'APPROVED' && (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Layout Approved</span>
                            </p>
                          )}
                          {order.layoutApprovalStatus === 'CHANGES_REQUESTED' && (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700">
                              <MessageSquareWarning className="w-3 h-3" />
                              <span>Changes Req.</span>
                            </p>
                          )}
                          {order.layoutApprovalStatus === 'PENDING_APPROVAL' && (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#89818A]">
                              <FileImage className="w-3 h-3 text-[#F43F78]" />
                              <span>Draft Sent</span>
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#29232A]">
                          {formatPhp(order.totalAmount)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleOpenOrder(order)}
                            className="pink-btn-primary px-3.5 py-1.5 rounded-full font-medium"
                          >
                            Manage
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredOrders.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-[#89818A]">
                          No orders match your search or status filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {selectedOrder && (
              <div className="fixed inset-0 z-50 bg-[#29232A]/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
                <div className="bg-white border border-[#FCE4EC] rounded-[28px] max-w-2xl w-full p-6 space-y-5 shadow-2xl my-auto">
                  <div className="flex items-start justify-between border-b border-[#FCE4EC] pb-4">
                    <div>
                      <p className="text-xs font-mono text-[#F43F78] font-semibold">
                        {selectedOrder.orderCode}
                      </p>
                      <h3 className="text-lg font-semibold text-[#29232A] mt-0.5">
                        {selectedOrder.customerName}
                      </h3>
                      <p className="text-xs text-[#89818A]">
                        {selectedOrder.customerEmail} · {selectedOrder.customerPhone}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(null)}
                      className="p-2 rounded-full hover:bg-[#FCE4EC]/50"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-[#FFF9FC] p-4 rounded-2xl border border-[#FCE4EC]">
                    <div>
                      <p className="text-[#89818A]">Delivery / Pickup Option</p>
                      <p className="font-semibold text-[#29232A] mt-0.5">
                        {selectedOrder.deliveryOption
                          ? DELIVERY_OPTION_LABELS[selectedOrder.deliveryOption]
                          : selectedOrder.fulfillmentType}
                      </p>
                      <p className="text-[#89818A] mt-0.5">{selectedOrder.deliveryAddress}</p>
                    </div>
                    <div>
                      <p className="text-[#89818A]">Payment Method &amp; Notes</p>
                      <p className="font-semibold text-[#29232A] mt-0.5">
                        {PAYMENT_METHOD_LABELS[selectedOrder.paymentMethod] || selectedOrder.paymentMethod}
                      </p>
                      <p className="text-[#89818A] mt-0.5">
                        Notes: {selectedOrder.orderNotes || 'None'}
                      </p>
                    </div>
                  </div>

                  {(selectedOrder.promoCode ||
                    Number(selectedOrder.discountAmount || 0) > 0 ||
                    Number(selectedOrder.designFee || 0) > 0 ||
                    Number(selectedOrder.rushFee || 0) > 0 ||
                    Number(selectedOrder.bulkDiscountAmount || 0) > 0) && (
                    <div className="p-3.5 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] text-xs space-y-1.5">
                      <p className="font-semibold text-[#29232A]">Pricing Breakdown</p>
                      <div className="flex justify-between text-[#89818A]">
                        <span>Subtotal</span>
                        <span className="font-mono text-[#29232A]">{formatPhp(selectedOrder.subtotal)}</span>
                      </div>
                      {Number(selectedOrder.designFee || 0) > 0 && (
                        <div className="flex justify-between text-[#29232A]">
                          <span>Design Service Fee</span>
                          <span className="font-mono">+{formatPhp(Number(selectedOrder.designFee || 0))}</span>
                        </div>
                      )}
                      {Number(selectedOrder.rushFee || 0) > 0 && (
                        <div className="flex justify-between text-amber-800 font-medium">
                          <span>Rush Order Fee</span>
                          <span className="font-mono">+{formatPhp(Number(selectedOrder.rushFee || 0))}</span>
                        </div>
                      )}
                      {Number(selectedOrder.bulkDiscountAmount || 0) > 0 && (
                        <div className="flex justify-between text-emerald-700 font-medium">
                          <span>Bulk Discount ({selectedOrder.bulkDiscountPercent || 0}%)</span>
                          <span className="font-mono">-{formatPhp(Number(selectedOrder.bulkDiscountAmount || 0))}</span>
                        </div>
                      )}
                      {Number(selectedOrder.discountAmount || 0) > 0 && (
                        <div className="flex justify-between text-emerald-700 font-medium">
                          <span>
                            Promo: {selectedOrder.promoCode || 'CHRISTMAS PROMO'} (FB confirmed: {selectedOrder.fbFollowConfirmed ? 'Yes' : 'No'})
                          </span>
                          <span className="font-mono">-{formatPhp(Number(selectedOrder.discountAmount || 0))}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Custom Pricing Override Card */}
                  <div className="p-4 rounded-2xl bg-purple-50/55 border border-purple-200 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-purple-900">
                        Custom Pricing / Manual Quote Override
                      </p>
                      {typeof selectedOrder.customPriceOverride === 'number' && (
                        <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-mono font-semibold text-[11px]">
                          Active Quote: {formatPhp(selectedOrder.customPriceOverride)}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-purple-800">
                      Set a manual total for special or custom print jobs before customer payment. Updates the order, tracking record, and payment amount together.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={customPriceInput}
                        onChange={(e) => setCustomPriceInput(e.target.value)}
                        placeholder="Final PHP amount"
                        className="rounded-xl border border-purple-200 bg-white px-3 py-2 font-mono text-xs"
                      />
                      <input
                        type="text"
                        value={customPriceReason}
                        onChange={(e) => setCustomPriceReason(e.target.value)}
                        placeholder="Reason / quote note (e.g., complex layout)"
                        className="sm:col-span-2 rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingCustomPrice}
                        onClick={handleApplyCustomPrice}
                        className="px-4 py-1.5 rounded-full bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold disabled:opacity-50"
                      >
                        {savingCustomPrice ? 'Applying Quote...' : 'Apply Custom Price'}
                      </button>
                    </div>
                  </div>

                  {selectedOrder.receiptUrl && (
                    <div className="p-4 rounded-2xl bg-[#FFF9FC] border border-[#F8A8C5] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#29232A]">
                          Uploaded Payment Receipt ({selectedOrder.receiptFileName || 'Receipt'})
                        </span>
                        <a
                          href={selectedOrder.receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#F43F78] font-semibold hover:underline"
                        >
                          <span>Open Full Receipt</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                      {selectedOrder.receiptMimeType?.startsWith('image/') && (
                        <img
                          src={selectedOrder.receiptUrl}
                          alt="Uploaded payment receipt"
                          referrerPolicy="no-referrer"
                          className="max-h-56 rounded-xl border border-[#FCE4EC] bg-white object-contain"
                        />
                      )}
                      {selectedOrder.paymentStatus !== 'PAID' && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            disabled={processingPaymentId === selectedOrder.id}
                            onClick={() => handleApprovePayment(selectedOrder).then(() => setSelectedOrder(null))}
                            className="px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                          >
                            Approve Payment (Mark PAID)
                          </button>
                          <button
                            type="button"
                            disabled={processingPaymentId === selectedOrder.id}
                            onClick={() => handleRejectPayment(selectedOrder).then(() => setSelectedOrder(null))}
                            className="px-4 py-2 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                          >
                            Reject Payment
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {selectedOrder.fbProofUrl && (
                    <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-emerald-900">
                          Auto-Verified Facebook Follow Proof ({selectedOrder.fbProofFileName || 'Screenshot'})
                        </span>
                        <a
                          href={selectedOrder.fbProofUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
                        >
                          <span>Open Screenshot</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                      <img
                        src={selectedOrder.fbProofUrl}
                        alt="Verified Facebook follow screenshot"
                        referrerPolicy="no-referrer"
                        className="max-h-44 rounded-xl border border-emerald-200 bg-white object-contain"
                      />
                    </div>
                  )}

                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#89818A]">
                      Order Items, Specifications &amp; Uploaded Designs
                    </p>
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {selectedOrderItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-2xl border border-[#FCE4EC] text-xs flex justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <p className="font-semibold text-[#29232A]">
                              {item.productName} × {item.quantity}
                            </p>
                            {item.specifications && (
                              <p className="text-[#89818A]">Specs: {item.specifications}</p>
                            )}
                            {item.files && item.files.length > 0 ? (
                              <div className="flex flex-wrap gap-2">
                                {item.files.map((f, idx) => (
                                  <a
                                    key={`${f.fileName}-${idx}`}
                                    href={f.fileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[#F43F78] font-medium hover:underline"
                                  >
                                    <span>{f.fileName || `File ${idx + 1}`}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                ))}
                              </div>
                            ) : (
                              item.fileUrl && (
                                <a
                                  href={item.fileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[#F43F78] font-medium hover:underline"
                                >
                                  <span>Download: {item.fileName || 'Design File'}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )
                            )}
                          </div>
                          <span className="font-mono font-semibold tabular-nums text-[#29232A] shrink-0">
                            {formatPhp(item.lineTotal)}
                          </span>
                        </div>
                      ))}
                    </div>
                    {selectedOrder.generalFiles && selectedOrder.generalFiles.length > 0 && (
                      <div className="p-3 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] text-xs space-y-1.5">
                        <p className="font-semibold text-[#29232A]">
                          Additional Order Files ({selectedOrder.generalFiles.length})
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {selectedOrder.generalFiles.map((f, idx) => (
                            <a
                              key={`${f.fileUrl || f.fileName}-${idx}`}
                              href={f.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#FCE4EC] text-[#F43F78] font-medium hover:underline"
                            >
                              <span>{f.fileName}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="p-4 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileImage className="w-4 h-4 text-[#F43F78]" />
                        <span className="text-xs font-semibold text-[#29232A]">
                          Layout Draft &amp; Customer Approval
                        </span>
                      </div>
                      {selectedOrder.layoutApprovalStatus === 'APPROVED' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Approved for Printing</span>
                        </span>
                      )}
                      {selectedOrder.layoutApprovalStatus === 'CHANGES_REQUESTED' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-200">
                          <MessageSquareWarning className="w-3 h-3" />
                          <span>Changes Requested</span>
                        </span>
                      )}
                      {selectedOrder.layoutApprovalStatus === 'PENDING_APPROVAL' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FCE4EC] text-[#F43F78] border border-[#F8A8C5]">
                          <span>Awaiting Customer Approval</span>
                        </span>
                      )}
                    </div>

                    {selectedOrder.layoutRevisionNote && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                        <p className="font-semibold">Customer Change Request:</p>
                        <p className="mt-0.5">{selectedOrder.layoutRevisionNote}</p>
                      </div>
                    )}

                    {selectedOrder.draftUrl && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white p-3 rounded-xl border border-[#FCE4EC]">
                        <div className="flex items-center gap-3 min-w-0">
                          {selectedOrder.draftMimeType?.startsWith('image/') && (
                            <img
                              src={selectedOrder.draftUrl}
                              alt="Layout draft proof"
                              className="w-12 h-12 rounded-lg object-cover border border-[#FCE4EC] shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-[#29232A] truncate">
                              {selectedOrder.draftFileName || 'Layout Draft'}
                            </p>
                            <p className="text-[11px] text-[#89818A]">
                              Upload a new file below to send an updated draft.
                            </p>
                          </div>
                        </div>
                        <a
                          href={selectedOrder.draftUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#F43F78] font-semibold hover:underline shrink-0"
                        >
                          <span>Preview</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={draftAdminNote}
                        onChange={(e) => setDraftAdminNote(e.target.value)}
                        placeholder="Optional designer note for customer..."
                        className="flex-1 rounded-2xl border border-[#FCE4EC] bg-white px-3.5 py-2 text-xs"
                      />
                      <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full border border-[#F8A8C5] bg-white hover:bg-[#FCE4EC]/40 text-xs font-semibold text-[#F43F78] cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingDraft ? 'Uploading...' : selectedOrder.draftUrl ? 'Send Revised Draft' : 'Send Draft for Approval'}</span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.pdf,.svg"
                          disabled={uploadingDraft}
                          onChange={handleUploadDraft}
                          className="sr-only"
                        />
                      </label>
                    </div>
                    {draftError && (
                      <p className="text-xs text-red-600 font-medium">{draftError}</p>
                    )}

                    {/* Immutable Proof Approval History */}
                    {selectedProofHistory.length > 0 && (
                      <div className="pt-2 border-t border-[#FCE4EC] space-y-1.5">
                        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#29232A]">
                          <History className="w-3.5 h-3.5 text-[#F43F78]" />
                          <span>Proof Approval History ({selectedProofHistory.length})</span>
                        </p>
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {selectedProofHistory.map((entry) => (
                            <div
                              key={entry.id}
                              className="flex items-start justify-between gap-2 text-[11px] bg-white px-3 py-2 rounded-xl border border-[#FCE4EC]"
                            >
                              <div>
                                <p className="font-semibold text-[#29232A]">
                                  v{entry.version} ·{' '}
                                  {entry.action === 'APPROVED'
                                    ? 'Approved'
                                    : entry.action === 'CHANGES_REQUESTED'
                                      ? 'Revision Requested'
                                      : 'Draft Sent'}{' '}
                                  <span className="font-normal text-[#89818A]">
                                    by {entry.actorName} ({entry.actorRole})
                                  </span>
                                </p>
                                {entry.note && <p className="text-[#29232A]">{entry.note}</p>}
                              </div>
                              <span className="text-[#89818A] shrink-0">
                                {formatFirestoreDate(entry.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {orderRequiresProofApproval(selectedOrder) && (
                    <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        <strong>Print lock active:</strong> Customer final proof approval is required before this order can move to <strong>PRINTING</strong>, <strong>READY FOR PICKUP</strong>, or <strong>OUT FOR DELIVERY</strong>.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#FCE4EC]">
                    <div>
                      <label className="block text-xs font-medium text-[#29232A] mb-1">
                        Order Status
                      </label>
                      <select
                        value={editOrderStatus}
                        onChange={(e) => setEditOrderStatus(e.target.value as OrderStatus)}
                        className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2 text-xs"
                      >
                        {ORDER_STATUSES.map((st) => {
                          const locked =
                            orderRequiresProofApproval(selectedOrder) &&
                            (st === 'PRINTING' ||
                              st === 'READY FOR PICKUP' ||
                              st === 'OUT FOR DELIVERY');
                          return (
                            <option key={st} value={st} disabled={locked}>
                              {locked ? `${st} (Proof Locked)` : st}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#29232A] mb-1">
                        Payment Status
                      </label>
                      <select
                        value={editPaymentStatus}
                        onChange={(e) => setEditPaymentStatus(e.target.value as PaymentStatus)}
                        className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2 text-xs"
                      >
                        {PAYMENT_STATUSES.map((pst) => (
                          <option key={pst} value={pst}>
                            {pst}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#29232A] mb-1">
                        Delivery Fee (PHP)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={editDeliveryFee}
                        onChange={(e) => setEditDeliveryFee(Number(e.target.value))}
                        className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#29232A] mb-1">
                        Confirmed Pickup Date
                      </label>
                      <input
                        type="datetime-local"
                        value={editPickupDate}
                        onChange={(e) => setEditPickupDate(e.target.value)}
                        className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#29232A] mb-1">
                      Customer Status / Shipping Confirmation Note
                    </label>
                    <input
                      type="text"
                      value={editNotificationNote}
                      onChange={(e) => setEditNotificationNote(e.target.value)}
                      placeholder="e.g., J&T Express shipping fee confirmed at ₱95.00"
                      className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap justify-between gap-3 pt-2">
                    <button
                      type="button"
                      disabled={savingOrder}
                      onClick={async () => {
                        setEditOrderStatus('CANCELLED');
                        await updateOrderStatusAdmin({
                          orderId: selectedOrder.id,
                          orderCode: selectedOrder.orderCode,
                          orderStatus: 'CANCELLED',
                          paymentStatus: editPaymentStatus,
                        });
                        if (selectedOrder.customerEmail) {
                          void authFetch('/api/email/order-status', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              recipientEmail: selectedOrder.customerEmail,
                              customerName: selectedOrder.customerName,
                              orderCode: selectedOrder.orderCode,
                              orderStatus: 'CANCELLED',
                              paymentStatus: editPaymentStatus,
                              totalAmount: selectedOrder.totalAmount,
                              note: 'Your order has been cancelled. Message us anytime if you need help or wish to reorder.',
                            }),
                          }).catch(() => {});
                        }
                        await loadAdminData();
                        setSelectedOrder(null);
                      }}
                      className="px-4 py-2 rounded-full border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium"
                    >
                      Cancel Order
                    </button>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(null)}
                        className="px-4 py-2 rounded-full border border-[#FCE4EC] text-xs font-medium text-[#29232A]"
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        disabled={savingOrder}
                        onClick={handleSaveOrderStatus}
                        className="pink-btn-primary px-5 py-2 rounded-full text-xs font-medium"
                      >
                        {savingOrder
                          ? 'Saving...'
                          : `Save Changes · Total ${formatPhp(
                              computeOrderTotalWithFee(selectedOrder, editDeliveryFee),
                            )}`}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2B. PRODUCTION QUEUE TAB */}
        {activeTab === 'queue' && (
          <Suspense fallback={<div className="pink-card rounded-[24px] p-8 text-center text-sm text-[#7B6D78]">Loading Production Queue...</div>}>
            <ProductionQueueTab
              orders={orders}
              onManageOrder={(order) => {
                setActiveTab('orders');
                void handleOpenOrder(order);
              }}
              onActionMsg={setActionMsg}
              onActionError={setActionError}
            />
          </Suspense>
        )}

        {/* 2C. INVENTORY & SUPPLIES TAB */}
        {activeTab === 'inventory' && (
          <Suspense fallback={<div className="pink-card rounded-[24px] p-8 text-center text-sm text-[#7B6D78]">Loading Inventory...</div>}>
            <InventoryTab
              items={inventoryItems}
              onReload={reloadInventory}
              onActionMsg={setActionMsg}
              onActionError={setActionError}
            />
          </Suspense>
        )}

        {/* 2D. EMPLOYEE ACCOUNTS & RBAC TAB */}
        {activeTab === 'staff' && (
          <Suspense fallback={<div className="pink-card rounded-[24px] p-8 text-center text-sm text-[#7B6D78]">Loading Employee Accounts...</div>}>
            <StaffManagementTab
              staff={staffAccounts}
              currentAdminEmail={user.email || 'admin'}
              onReload={reloadStaff}
              onActionMsg={setActionMsg}
              onActionError={setActionError}
            />
          </Suspense>
        )}

        {/* 3. PRODUCTS & CATEGORIES MANAGEMENT TAB */}
        {activeTab === 'products' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-lg font-semibold text-[#29232A]">
                Printing Services &amp; Products ({products.length})
              </h2>
              <button
                type="button"
                onClick={() =>
                  setEditingProduct({
                    name: '',
                    categoryId: categories[0]?.id || '',
                    description: '',
                    basePrice: 0,
                    unitLabel: 'per piece',
                    turnaround: '1–2 Days',
                    popular: false,
                    active: true,
                  })
                }
                className="pink-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-medium"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Service</span>
              </button>
            </div>

            <div className="pink-card rounded-[24px] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[#29232A]">Categories</h3>
                <form onSubmit={handleAddCategory} className="flex gap-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="New category name"
                    className="rounded-full border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-full bg-[#29232A] text-white text-xs font-medium"
                  >
                    Add Category
                  </button>
                </form>
              </div>
              <div className="flex flex-wrap gap-2">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#FCE4EC] bg-[#FFF9FC] text-xs font-medium text-[#29232A]"
                  >
                    <span>{cat.name}</span>
                    <button
                      type="button"
                      onClick={() => deleteCategoryAdmin(cat.id).then(loadAdminData)}
                      aria-label={`Delete ${cat.name}`}
                      className="text-[#89818A] hover:text-[#F43F78]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="pink-card rounded-[24px] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A] uppercase">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Service / Product</th>
                      <th className="px-4 py-3 font-semibold">Category</th>
                      <th className="px-4 py-3 font-semibold text-right">Price</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FCE4EC]/70">
                    {products.map((prod) => (
                      <tr key={prod.id} className="hover:bg-[#FCE4EC]/20">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {prod.imageUrl && (
                              <img
                                src={prod.imageUrl}
                                alt={prod.name}
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 rounded-xl object-cover border border-[#FCE4EC] shrink-0"
                              />
                            )}
                            <div>
                              <p className="font-semibold text-[#29232A]">{prod.name}</p>
                              <p className="text-[#89818A]">{prod.turnaround || 'Standard'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#29232A]">{prod.categoryName}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#29232A]">
                          {formatPhp(prod.basePrice)} {prod.unitLabel}
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          <span className={prod.active ? 'text-emerald-700' : 'text-[#89818A]'}>
                            {prod.active ? 'Enabled' : 'Disabled'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setEditingProduct(prod)}
                            className="px-3.5 py-1.5 rounded-full border border-[#FCE4EC] text-[#29232A] font-medium hover:bg-[#FCE4EC]/40"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(prod)}
                            className="p-1.5 rounded-full text-[#89818A] hover:text-red-600"
                            aria-label={`Delete ${prod.name}`}
                          >
                            <Trash2 className="w-4 h-4 inline" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 3A. FEATURED CLIENTS UPLOAD MANAGER TAB */}
        {activeTab === 'featured-clients' && (
          <Suspense fallback={<div className="pink-card rounded-[24px] p-8 text-center text-sm text-[#7B6D78]">Loading Featured Clients...</div>}>
            <FeaturedClientsTab
              onActionMsg={setActionMsg}
              onActionError={setActionError}
            />
          </Suspense>
        )}

        {/* 3A2. EMAIL AUTOMATION TAB */}
        {activeTab === 'email-automation' && (
          <Suspense fallback={<div className="pink-card rounded-[24px] p-8 text-center text-sm text-[#7B6D78]">Loading Email Automation...</div>}>
            <EmailAutomationTab
              adminEmail={user?.email || ''}
              onActionMsg={setActionMsg}
              onActionError={setActionError}
            />
          </Suspense>
        )}

        {/* 3A3. WALK-IN QR PRINT TAB */}
        {activeTab === 'walk-in-qr' && (
          <Suspense fallback={<div className="pink-card rounded-[24px] p-8 text-center text-sm text-[#7B6D78]">Loading Walk-In QR Print...</div>}>
            <WalkInQrTab
              settings={settings}
              onActionMsg={setActionMsg}
              onActionError={setActionError}
            />
          </Suspense>
        )}

        {/* 3B. OFFICIAL STUDIO RATES EDITOR TAB */}
        {activeTab === 'studio-rates' && (
          <div className="space-y-6">
            <div className="pink-card rounded-[24px] p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
                  Storefront Pricelist &amp; Studio Rates
                </p>
                <h2 className="text-lg font-semibold text-[#29232A] mt-0.5">
                  Official Studio Rates Editor
                </h2>
                <p className="text-xs text-[#89818A] mt-0.5">
                  Customize the Official Studio Rates section heading, studio notice, pricelist PDF, Photo Size Reference, and individual service rate tiers.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSeedCatalog}
                  className="px-4 py-2.5 rounded-full border border-[#FCE4EC] bg-white hover:border-[#F8A8C5] text-xs font-medium text-[#29232A]"
                >
                  Sync Default Rates to DB
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditingProduct({
                      name: '',
                      categoryId: categories[0]?.id || '',
                      description: '',
                      basePrice: 0,
                      unitLabel: 'per page',
                      turnaround: 'Same Day',
                      importantNote: '',
                      priceOptions: [],
                      popular: false,
                      active: true,
                    })
                  }
                  className="pink-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-medium"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Studio Rate Service</span>
                </button>
              </div>
            </div>

            {/* Header, Notice, PDF & Photo Size Reference Editor */}
            <form onSubmit={handleSaveSettings} className="pink-card rounded-[24px] p-6 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[#29232A]">
                  Section Header, Studio Notice &amp; Photo Size Reference
                </h3>
                <p className="text-xs text-[#89818A] mt-0.5">
                  Edits here update the Official Studio Rates header and size chart on the customer homepage.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Section Eyebrow Label
                  </label>
                  <input
                    type="text"
                    value={settingsForm.studioRatesEyebrow ?? 'Official Studio Rates'}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, studioRatesEyebrow: e.target.value }))
                    }
                    placeholder="Official Studio Rates"
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Pricelist Heading Title
                  </label>
                  <input
                    type="text"
                    value={
                      settingsForm.studioRatesTitle ??
                      'Printing, Photocopy, Scan & Lamination Pricelist'
                    }
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, studioRatesTitle: e.target.value }))
                    }
                    placeholder="Printing, Photocopy, Scan & Lamination Pricelist"
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Subtitle / Ready-to-Print Notice
                  </label>
                  <input
                    type="text"
                    value={
                      settingsForm.studioRatesSubtitle ??
                      'Files must be ready to print. Additional charges apply for file editing and formatting.'
                    }
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, studioRatesSubtitle: e.target.value }))
                    }
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Pricelist PDF URL (leave blank to hide the Open Original PDF button)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.studioRatesPdfUrl ?? ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, studioRatesPdfUrl: e.target.value }))
                    }
                    placeholder="/assets/aistudio/687834875-Pricelist-printing__1__8b7c9feb.pdf"
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Photo & Lamination Size Reference List */}
              <div className="space-y-2.5 pt-2 border-t border-[#FCE4EC]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#29232A]">
                      Photo &amp; Lamination Size Reference
                    </p>
                    <p className="text-[11px] text-[#89818A]">
                      Format each entry as <code>Size: Dimensions</code> (e.g.{' '}
                      <code>4R: 4&quot; × 6&quot; (10.2cm × 15.2cm)</code>).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const current =
                        settingsForm.photoSizeGuide && settingsForm.photoSizeGuide.length > 0
                          ? settingsForm.photoSizeGuide
                          : [...PHOTO_SIZE_GUIDE];
                      setSettingsForm((s) => ({
                        ...s,
                        photoSizeGuide: [...current, 'New Size: Dimensions'],
                      }));
                    }}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full border border-[#F8A8C5] bg-white text-xs font-semibold text-[#F43F78] hover:bg-[#FCE4EC]/40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Size Entry</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(settingsForm.photoSizeGuide && settingsForm.photoSizeGuide.length > 0
                    ? settingsForm.photoSizeGuide
                    : PHOTO_SIZE_GUIDE
                  ).map((entry, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={entry}
                        onChange={(e) => {
                          const base =
                            settingsForm.photoSizeGuide && settingsForm.photoSizeGuide.length > 0
                              ? [...settingsForm.photoSizeGuide]
                              : [...PHOTO_SIZE_GUIDE];
                          base[idx] = e.target.value;
                          setSettingsForm((s) => ({ ...s, photoSizeGuide: base }));
                        }}
                        className="flex-1 rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const base =
                            settingsForm.photoSizeGuide && settingsForm.photoSizeGuide.length > 0
                              ? [...settingsForm.photoSizeGuide]
                              : [...PHOTO_SIZE_GUIDE];
                          base.splice(idx, 1);
                          setSettingsForm((s) => ({ ...s, photoSizeGuide: base }));
                        }}
                        aria-label="Remove size guide entry"
                        className="p-2 rounded-full text-[#89818A] hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="pink-btn-primary px-6 py-2.5 rounded-full text-xs font-medium"
              >
                {savingSettings
                  ? 'Saving Studio Rates Header...'
                  : 'Save Studio Rates Header & Size Guide'}
              </button>
            </form>

            {/* Editable Pricelist Service Cards */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#29232A]">
                  Editable Service Rate Cards ({products.length})
                </h3>
                <span className="text-xs text-[#89818A]">
                  Click &quot;Edit Rates &amp; Details&quot; on any card to update prices, size tiers, or notes.
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {products.map((svc) => (
                  <div
                    key={svc.id}
                    className={`pink-card rounded-[24px] p-5 flex flex-col justify-between gap-3 ${
                      !svc.active ? 'opacity-70' : ''
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#FCE4EC]">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-[#F43F78] uppercase tracking-wider">
                              {svc.categoryName}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                svc.active
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {svc.active ? 'VISIBLE' : 'HIDDEN'}
                            </span>
                          </div>
                          <h4 className="text-base font-semibold text-[#29232A] mt-0.5">
                            {svc.name}
                          </h4>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-mono font-bold text-[#F43F78]">
                            From {formatPhp(svc.basePrice)}
                          </p>
                          <p className="text-[10px] text-[#89818A]">{svc.unitLabel}</p>
                        </div>
                      </div>

                      {svc.priceOptions && svc.priceOptions.length > 0 ? (
                        <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                          {svc.priceOptions.map((opt) => (
                            <div
                              key={opt.id}
                              className="flex items-center justify-between gap-2 text-xs text-[#29232A]"
                            >
                              <span className="truncate">
                                {opt.group ? `${opt.group} · ` : ''}
                                {opt.label}
                              </span>
                              <span className="font-mono font-semibold text-[#F43F78] shrink-0">
                                {formatPhp(opt.price)}
                                {opt.unitLabel
                                  ? `/${opt.unitLabel.replace(/^per\s+/i, '')}`
                                  : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-[#89818A] line-clamp-2">{svc.description}</p>
                      )}

                      {svc.importantNote && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
                          Note: {svc.importantNote}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#FCE4EC]">
                      <span className="text-[11px] text-[#89818A]">
                        {svc.priceOptions?.length
                          ? `${svc.priceOptions.length} rate tier(s)`
                          : 'Single flat rate'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(svc)}
                          className="p-1.5 rounded-full text-[#89818A] hover:text-red-600"
                          aria-label={`Delete ${svc.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProduct({
                              ...svc,
                              priceOptions: svc.priceOptions
                                ? svc.priceOptions.map((o) => ({ ...o }))
                                : [],
                            })
                          }
                          className="pink-btn-primary px-4 py-1.5 rounded-full text-xs font-medium"
                        >
                          Edit Rates &amp; Details
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 4. PAYMENT AND DELIVERY MANAGEMENT TAB */}
        {activeTab === 'payments' && (
          <div className="space-y-6">
            <div className="pink-card rounded-[24px] p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
                  Manual Verification &amp; Fulfillment
                </p>
                <h2 className="text-lg font-semibold text-[#29232A] mt-0.5">
                  Payment &amp; Delivery Management
                </h2>
                <p className="text-xs text-[#89818A] mt-0.5">
                  Verify GCash &amp; MariBank receipts, confirm COD collections, and configure delivery fees, store pickup location, and payment accounts.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-3.5 py-1.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                  {orders.filter((o) => o.paymentStatus === 'PENDING VERIFICATION').length} Pending Verifications
                </span>
                <span className="px-3.5 py-1.5 rounded-full bg-[#FCE4EC] text-[#F43F78] font-semibold">
                  {orders.filter((o) => (o.paymentMethod === 'COD' || o.paymentMethod === 'STORE_PICKUP') && o.paymentStatus === 'UNPAID' && o.orderStatus !== 'CANCELLED').length} Pending COD / Pickup
                </span>
              </div>
            </div>

            {/* A. Uploaded Receipt Verifications Queue */}
            <div className="pink-card rounded-[24px] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-[#29232A]">
                Online Payment Receipt Verification Queue (GCash / MariBank)
              </h3>
              {orders.filter(
                (o) =>
                  o.paymentMethod === 'ONLINE_GCASH' ||
                  o.paymentMethod === 'ONLINE_MARIBANK' ||
                  Boolean(o.receiptUrl),
              ).length === 0 ? (
                <p className="text-xs text-[#89818A] py-4">
                  No GCash or MariBank receipt uploads yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {orders
                    .filter(
                      (o) =>
                        o.paymentMethod === 'ONLINE_GCASH' ||
                        o.paymentMethod === 'ONLINE_MARIBANK' ||
                        Boolean(o.receiptUrl),
                    )
                    .map((order) => {
                      const isPending = order.paymentStatus === 'PENDING VERIFICATION';
                      const isPaid = order.paymentStatus === 'PAID';
                      return (
                        <div
                          key={order.id}
                          className={`rounded-2xl border p-4 space-y-3 ${
                            isPending
                              ? 'border-amber-300 bg-amber-50/40'
                              : isPaid
                                ? 'border-emerald-200 bg-emerald-50/30'
                                : 'border-[#FCE4EC] bg-[#FFF9FC]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-mono text-sm font-bold text-[#F43F78]">
                                {order.orderCode}
                              </p>
                              <p className="text-xs font-semibold text-[#29232A]">
                                {order.customerName} · {order.customerPhone}
                              </p>
                              <p className="text-[11px] text-[#89818A]">
                                {PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod} ·{' '}
                                {order.deliveryOption
                                  ? DELIVERY_OPTION_LABELS[order.deliveryOption]
                                  : order.fulfillmentType}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-mono font-bold text-sm text-[#29232A]">
                                {formatPhp(order.totalAmount)}
                              </p>
                              <span
                                className={`inline-block mt-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                                  isPaid
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : isPending
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-red-100 text-red-700'
                                }`}
                              >
                                {order.paymentStatus}
                              </span>
                            </div>
                          </div>

                          {order.receiptUrl && (
                            <div className="rounded-xl border border-[#FCE4EC] bg-white p-2.5 space-y-2">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-medium text-[#29232A] truncate">
                                  Receipt: {order.receiptFileName || 'Uploaded file'}
                                </span>
                                <a
                                  href={order.receiptUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[#F43F78] font-semibold hover:underline shrink-0"
                                >
                                  <span>View Full Receipt</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                              {order.receiptMimeType?.startsWith('image/') && (
                                <img
                                  src={order.receiptUrl}
                                  alt={`Receipt for ${order.orderCode}`}
                                  className="max-h-48 w-full object-contain rounded-lg bg-[#FFF9FC]"
                                />
                              )}
                            </div>
                          )}

                          {!isPaid && order.orderStatus !== 'CANCELLED' && (
                            <div className="space-y-2 pt-1">
                              <input
                                type="text"
                                value={rejectReasonMap[order.id] || ''}
                                onChange={(e) =>
                                  setRejectReasonMap((prev) => ({
                                    ...prev,
                                    [order.id]: e.target.value,
                                  }))
                                }
                                placeholder="Optional rejection reason / verification note..."
                                className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2 text-xs"
                              />
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={processingPaymentId === order.id}
                                  onClick={() => handleApprovePayment(order)}
                                  className="flex-1 py-2 px-4 rounded-full bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Approve Payment (Mark PAID)
                                </button>
                                <button
                                  type="button"
                                  disabled={processingPaymentId === order.id}
                                  onClick={() => handleRejectPayment(order)}
                                  className="py-2 px-4 rounded-full border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 disabled:opacity-50"
                                >
                                  Reject Payment
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* B. Cash on Delivery & Store Pickup Collection Queue */}
            <div className="pink-card rounded-[24px] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#FCE4EC]">
                <h3 className="text-sm font-semibold text-[#29232A]">
                  COD &amp; Store Pickup Orders (Pending Cash Collection)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A] uppercase">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Order ID</th>
                      <th className="px-4 py-3 font-semibold">Customer &amp; Address</th>
                      <th className="px-4 py-3 font-semibold">Delivery Option</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Amount</th>
                      <th className="px-4 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FCE4EC]/70">
                    {orders
                      .filter(
                        (o) =>
                          (o.paymentMethod === 'COD' ||
                            o.paymentMethod === 'STORE_PICKUP' ||
                            o.paymentMethod === 'CASH_ON_PICKUP') &&
                          o.orderStatus !== 'CANCELLED',
                      )
                      .map((order) => (
                        <tr key={order.id}>
                          <td className="px-4 py-3 font-mono font-semibold text-[#F43F78]">
                            {order.orderCode}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#29232A]">
                              {order.customerName} ({order.customerPhone})
                            </p>
                            <p className="text-[#89818A]">{order.deliveryAddress}</p>
                          </td>
                          <td className="px-4 py-3 text-[#29232A]">
                            {order.deliveryOption
                              ? DELIVERY_OPTION_LABELS[order.deliveryOption]
                              : order.fulfillmentType}
                          </td>
                          <td className="px-4 py-3 font-semibold">
                            <span
                              className={
                                order.paymentStatus === 'PAID'
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }
                            >
                              {order.paymentStatus}
                            </span>
                            <span className="text-[#89818A]"> · {order.orderStatus}</span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                            {formatPhp(order.totalAmount)}
                          </td>
                          <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                            {order.paymentStatus !== 'PAID' && (
                              <button
                                type="button"
                                disabled={processingPaymentId === order.id}
                                onClick={() => handleConfirmCodPayment(order)}
                                className="px-3.5 py-1.5 rounded-full bg-emerald-600 text-white font-medium hover:bg-emerald-700"
                              >
                                Confirm COD Paid
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenOrder(order)}
                              className="px-3.5 py-1.5 rounded-full border border-[#FCE4EC] text-[#29232A] font-medium hover:bg-[#FCE4EC]/40"
                            >
                              Delivery / Fee
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* C. Quick Editor: Delivery Fees, Store Pickup Location, GCash, MariBank & Messenger */}
            <form onSubmit={handleSaveSettings} className="pink-card rounded-[24px] p-6 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[#29232A]">
                  Edit Store Pickup, Delivery Fees, GCash, MariBank &amp; Messenger Contact
                </h3>
                <p className="text-xs text-[#89818A] mt-0.5">
                  Changes apply immediately to customer checkout and payment instructions.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Store Pickup Location
                  </label>
                  <input
                    type="text"
                    value={settingsForm.pickupLocation || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, pickupLocation: e.target.value }))
                    }
                    placeholder="SITIO DALONGDONG"
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    A. Around Dominorog Fee (PHP)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={settingsForm.dominorogFee ?? 10}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, dominorogFee: Number(e.target.value) }))
                    }
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    B. Around Bacusanon Fee (PHP)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={settingsForm.bacusanonFee ?? 20}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, bacusanonFee: Number(e.target.value) }))
                    }
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    C. Local Delivery Fee (PHP)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={settingsForm.localDeliveryFee ?? 100}
                    onChange={(e) =>
                      setSettingsForm((s) => ({
                        ...s,
                        localDeliveryFee: Number(e.target.value),
                        deliveryFee: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    GCash Number
                  </label>
                  <input
                    type="text"
                    value={settingsForm.gcashNumber || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, gcashNumber: e.target.value }))
                    }
                    placeholder="09554251199"
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    GCash Account Name
                  </label>
                  <input
                    type="text"
                    value={settingsForm.gcashAccountName || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, gcashAccountName: e.target.value }))
                    }
                    placeholder="E*****E C."
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    MariBank Account Number
                  </label>
                  <input
                    type="text"
                    value={settingsForm.maribankNumber || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, maribankNumber: e.target.value }))
                    }
                    placeholder="TO BE ADDED"
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    MariBank Account Name
                  </label>
                  <input
                    type="text"
                    value={settingsForm.maribankAccountName || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, maribankAccountName: e.target.value }))
                    }
                    placeholder="TO BE ADDED"
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Messenger Contact Name
                  </label>
                  <input
                    type="text"
                    value={settingsForm.messengerName || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, messengerName: e.target.value }))
                    }
                    placeholder="MATT CATALAN"
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Messenger Link (URL)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.messengerUrl || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, messengerUrl: e.target.value }))
                    }
                    placeholder="https://m.me/..."
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Pickup Map Link (URL)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.pickupMapUrl || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, pickupMapUrl: e.target.value }))
                    }
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="pink-btn-primary px-6 py-2.5 rounded-full text-xs font-medium"
              >
                {savingSettings ? 'Saving Payment & Delivery Settings...' : 'Save Payment & Delivery Settings'}
              </button>
            </form>

            {/* D. All Payment Ledger Records */}
            <div className="pink-card rounded-[24px] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#FCE4EC]">
                <h3 className="text-sm font-semibold text-[#29232A]">
                  All Payment Records ({payments.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A] uppercase">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Ref</th>
                      <th className="px-4 py-3 font-semibold">Order ID</th>
                      <th className="px-4 py-3 font-semibold">Provider</th>
                      <th className="px-4 py-3 font-semibold">Receipt</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Amount</th>
                      <th className="px-4 py-3 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FCE4EC]/70">
                    {payments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="px-4 py-3 font-mono">{pay.txnRef}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-[#F43F78]">
                          {pay.orderCode}
                        </td>
                        <td className="px-4 py-3">{pay.provider}</td>
                        <td className="px-4 py-3">
                          {pay.receiptUrl ? (
                            <a
                              href={pay.receiptUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#F43F78] hover:underline font-medium"
                            >
                              <span>View Receipt</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-[#89818A]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold">{pay.status}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                          {formatPhp(pay.amount)}
                        </td>
                        <td className="px-4 py-3 text-[#89818A]">
                          {formatFirestoreDate(pay.paidAt || pay.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 4B. PROMOTIONS MANAGEMENT TAB */}
        {activeTab === 'promotions' && (
          <div className="space-y-6">
            <div className="pink-card rounded-[24px] p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
                  Christmas &amp; Seasonal Offers
                </p>
                <h2 className="text-lg font-semibold text-[#29232A] mt-0.5">
                  Promotions &amp; Discount Code Management
                </h2>
                <p className="text-xs text-[#89818A] mt-0.5">
                  Manage Christmas promo codes, discount amounts, expiration dates, usage limits, and Facebook follow verification.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPromoModalError('');
                  setEditingPromo({
                    name: "🎄 JM'S CHRISTMAS SPECIAL PROMO 🎁",
                    code: '',
                    description: 'Follow our Facebook Page and get ₱20 OFF your print order.',
                    discountAmount: 20,
                    minOrderAmount: 1,
                    maxDiscountAmount: 20,
                    freeOrderUnder20: true,
                    oneTimePerCustomer: true,
                    requiresFbFollow: true,
                    active: true,
                    expiresAt: '2026-12-30T23:59',
                  });
                }}
                className="pink-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-medium"
              >
                <Plus className="w-4 h-4" />
                <span>Create Promo Code</span>
              </button>
            </div>

            {/* Promo Usage Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Active Promos', value: String(promoStats.activePromosCount) },
                { label: 'Total Redemptions', value: String(promoStats.totalRedemptions) },
                {
                  label: 'Total Discounts Given',
                  value: formatPhp(promoStats.totalDiscountsGiven),
                },
                {
                  label: 'Pending FB Follow Verifications',
                  value: String(promoStats.pendingFbVerificationCount),
                },
              ].map((stat) => (
                <div key={stat.label} className="pink-card rounded-2xl p-4">
                  <p className="text-[11px] font-medium text-[#89818A]">{stat.label}</p>
                  <p className="text-xl font-semibold font-mono tabular-nums text-[#29232A] mt-1.5">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Promo Codes List */}
            <div className="pink-card rounded-[24px] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#29232A]">
                  Configured Promo Codes ({promotions.length})
                </h3>
                <span className="text-[11px] text-[#89818A]">
                  Customers obtain the secret code from your Facebook Page BIO.
                </span>
              </div>

              {promotions.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <p className="text-xs text-[#89818A]">No promotions configured yet.</p>
                  <button
                    type="button"
                    onClick={async () => {
                      setActionError('');
                      try {
                        await savePromoAdminFirestore({
                          name: "🎄 JM'S CHRISTMAS SPECIAL PROMO 🎁",
                          code: 'JMCHRISTMAS20',
                          description:
                            'Follow our Facebook Page and get ₱20 OFF your print order.',
                          discountAmount: 20,
                          minOrderAmount: 1,
                          maxDiscountAmount: 20,
                          freeOrderUnder20: true,
                          oneTimePerCustomer: true,
                          requiresFbFollow: true,
                          active: true,
                          expiresAt: '2026-12-30T23:59',
                        });
                        await loadAdminData();
                        onPromosUpdated?.();
                        setActionMsg('Loaded default Christmas promo (JMCHRISTMAS20).');
                      } catch (err) {
                        setActionError(
                          err instanceof Error ? err.message : 'Unable to load default promo.',
                        );
                      }
                    }}
                    className="px-4 py-2 rounded-full border border-[#FCE4EC] bg-white hover:border-[#F43F78] text-xs font-medium text-[#29232A]"
                  >
                    Load Default Christmas Promo
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {promotions.map((promo) => {
                    const isExpired = Boolean(promo.expired);
                    return (
                      <div
                        key={promo.id}
                        className={`rounded-2xl border p-4 space-y-3 ${
                          isExpired
                            ? 'border-red-200 bg-red-50/30'
                            : promo.active
                              ? 'border-[#F8A8C5] bg-[#FFF9FC]'
                              : 'border-[#FCE4EC] bg-white opacity-80'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-3 py-1 rounded-full bg-[#FCE4EC] text-[#F43F78] font-mono text-xs font-bold">
                                {promo.code}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                                  isExpired
                                    ? 'bg-red-100 text-red-700'
                                    : promo.active
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {isExpired ? 'EXPIRED' : promo.active ? 'ACTIVE' : 'DISABLED'}
                              </span>
                            </div>
                            <h4 className="text-sm font-semibold text-[#29232A] mt-2">
                              {promo.name}
                            </h4>
                            {promo.description && (
                              <p className="text-xs text-[#89818A] mt-0.5">{promo.description}</p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-base font-mono font-bold text-[#F43F78]">
                              -{formatPhp(promo.discountAmount)}
                            </p>
                            <p className="text-[11px] text-[#89818A]">
                              Used {promo.usageCount || 0}× · Saved{' '}
                              {formatPhp(promo.totalDiscountGiven || 0)}
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] bg-white p-3 rounded-xl border border-[#FCE4EC]">
                          <div>
                            <span className="text-[#89818A] block">Min Order</span>
                            <span className="font-mono font-semibold text-[#29232A]">
                              {formatPhp(promo.minOrderAmount)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#89818A] block">Max Discount</span>
                            <span className="font-mono font-semibold text-[#29232A]">
                              {formatPhp(promo.maxDiscountAmount)}
                            </span>
                          </div>
                          <div className="col-span-2 sm:col-span-1">
                            <span className="text-[#89818A] block">Expires</span>
                            <span className="font-medium text-[#29232A]">
                              {formatFirestoreDate(promo.expiresAt)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap gap-1.5 text-[10px] text-[#89818A]">
                            {promo.freeOrderUnder20 && (
                              <span className="px-2 py-0.5 rounded-full bg-white border border-[#FCE4EC]">
                                Free ₱1–₱19 Rule
                              </span>
                            )}
                            {promo.oneTimePerCustomer && (
                              <span className="px-2 py-0.5 rounded-full bg-white border border-[#FCE4EC]">
                                1× Per Customer
                              </span>
                            )}
                            {promo.requiresFbFollow && (
                              <span className="px-2 py-0.5 rounded-full bg-white border border-[#FCE4EC]">
                                FB Follow Required
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleTogglePromoActive(promo)}
                              className="px-3 py-1.5 rounded-full border border-[#FCE4EC] bg-white hover:border-[#F43F78] text-xs font-medium text-[#29232A]"
                            >
                              {promo.active ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPromoModalError('');
                                setEditingPromo({
                                  ...promo,
                                  expiresAt: toDateTimeLocalInputValue(promo.expiresAt),
                                });
                              }}
                              className="pink-btn-primary px-3.5 py-1.5 rounded-full text-xs font-medium"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePromo(promo)}
                              className="p-1.5 rounded-full text-[#89818A] hover:text-red-600"
                              aria-label={`Delete ${promo.code}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Customers Using Promo Codes & Facebook Follow Proof Verification */}
            <div className="pink-card rounded-[24px] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#FCE4EC] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#29232A]">
                    Customers Using Promo Codes ({promoRedemptions.length})
                  </h3>
                  <p className="text-xs text-[#89818A]">
                    Review customer promo redemptions and Facebook follow confirmations.
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A] uppercase">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Order</th>
                      <th className="px-4 py-3 font-semibold">Customer</th>
                      <th className="px-4 py-3 font-semibold">Promo Code</th>
                      <th className="px-4 py-3 font-semibold text-right">Discount</th>
                      <th className="px-4 py-3 font-semibold text-right">Final Total</th>
                      <th className="px-4 py-3 font-semibold">Proof Screenshot</th>
                      <th className="px-4 py-3 font-semibold">FB Follow Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Verification &amp; Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FCE4EC]/70">
                    {promoRedemptions.map((red) => {
                      const isBanned = restrictedUsers.some(
                        (r) => r.active && r.userId === red.userId,
                      );
                      return (
                        <tr key={red.id} className="hover:bg-[#FCE4EC]/20">
                          <td className="px-4 py-3">
                            <p className="font-mono font-semibold text-[#F43F78]">{red.orderCode}</p>
                            <p className="text-[11px] text-[#89818A]">
                              {formatFirestoreDate(red.redeemedAt)}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-semibold text-[#29232A]">{red.customerName}</p>
                              {isBanned && (
                                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold">
                                  RESTRICTED
                                </span>
                              )}
                            </div>
                            <p className="text-[#89818A]">{red.customerEmail}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2.5 py-0.5 rounded-full bg-[#FCE4EC] text-[#F43F78] font-mono font-semibold">
                              {red.promoCode}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                            -{formatPhp(red.discountAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-[#29232A]">
                            {formatPhp(red.finalTotal)}
                          </td>
                          <td className="px-4 py-3">
                            {red.fbProofUrl ? (
                              <button
                                type="button"
                                onClick={() => setViewingFbProof(red)}
                                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[#F8A8C5] bg-white hover:bg-[#FCE4EC]/40 text-[11px] font-semibold text-[#F43F78]"
                              >
                                <img
                                  src={red.fbProofUrl}
                                  alt="Follow proof"
                                  referrerPolicy="no-referrer"
                                  className="w-7 h-7 rounded-md object-cover border border-[#FCE4EC]"
                                />
                                <Eye className="w-3.5 h-3.5" />
                                <span>View Proof</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-[#89818A] italic">No screenshot</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                                red.fbVerificationStatus === 'VERIFIED'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : red.fbVerificationStatus === 'REJECTED'
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {red.fbVerificationStatus}
                            </span>
                            <p className="text-[10px] text-[#89818A] mt-0.5">
                              Self-confirmed: {red.fbFollowConfirmed ? 'Yes' : 'No'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              disabled={verifyingRedemptionId === red.id}
                              onClick={() => handleVerifyFbFollow(red, 'VERIFIED')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Verify Follow</span>
                            </button>
                            <button
                              type="button"
                              disabled={verifyingRedemptionId === red.id}
                              onClick={() => handleVerifyFbFollow(red, 'REJECTED')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-red-200 bg-white text-red-700 text-[11px] font-semibold hover:bg-red-50 disabled:opacity-50"
                            >
                              <XCircle className="w-3 h-3" />
                              <span>Reject</span>
                            </button>
                            <button
                              type="button"
                              disabled={processingBanUserId === red.userId || isBanned}
                              onClick={() => handleBanRedemptionUser(red)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 disabled:opacity-45"
                              title="Reject promo and restrict/ban this customer from the site"
                            >
                              <Ban className="w-3 h-3" />
                              <span>{isBanned ? 'Banned' : 'Reject & Ban'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {promoRedemptions.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-[#89818A]">
                          No promo code redemptions recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Restricted / Banned Users Management */}
            <div className="pink-card rounded-[24px] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#FCE4EC] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-red-600" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#29232A]">
                      Restricted &amp; Banned Users ({restrictedUsers.filter((r) => r.active).length} active)
                    </h3>
                    <p className="text-xs text-[#89818A]">
                      Customers banned for failing to follow JM&apos;s Facebook Page are blocked from ordering or accessing the storefront until unbanned.
                    </p>
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A] uppercase">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Customer</th>
                      <th className="px-4 py-3 font-semibold">Reason / Source</th>
                      <th className="px-4 py-3 font-semibold">Screenshot Proof</th>
                      <th className="px-4 py-3 font-semibold">Order / Promo</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Updated</th>
                      <th className="px-4 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FCE4EC]/70">
                    {restrictedUsers.map((rec) => (
                      <tr key={rec.id} className="hover:bg-[#FCE4EC]/20">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#29232A]">
                            {rec.customerName || 'Customer'}
                          </p>
                          <p className="text-[#89818A]">{rec.email || rec.userId}</p>
                        </td>
                        <td className="px-4 py-3 max-w-xs text-[#29232A] space-y-1">
                          <p>{rec.reason}</p>
                          {rec.restrictedBy === 'AUTO_AI_CHECK' && (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                              AUTO CHECK BAN
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {rec.fbProofUrl ? (
                            <button
                              type="button"
                              onClick={() => setViewingBannedProof(rec)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#F8A8C5] text-[11px] font-semibold text-[#F43F78] hover:bg-[#FCE4EC]/40"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View Wrong Proof</span>
                            </button>
                          ) : (
                            <span className="text-[#89818A]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#5E5660]">
                          {rec.orderCode || '—'} {rec.promoCode ? `· ${rec.promoCode}` : ''}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              rec.active
                                ? 'bg-red-100 text-red-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {rec.active ? 'BANNED / RESTRICTED' : 'UNBANNED'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-[#89818A]">
                          {formatFirestoreDate(rec.updatedAt)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {rec.active ? (
                            <button
                              type="button"
                              disabled={processingBanUserId === rec.userId}
                              onClick={() => handleUnbanUser(rec)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <UserCheck className="w-3 h-3" />
                              <span>Unban / Allow Access</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={processingBanUserId === rec.userId}
                              onClick={() => handleRebanUser(rec)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-red-200 bg-white text-red-700 text-[11px] font-semibold hover:bg-red-50 disabled:opacity-50"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Re-ban</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {restrictedUsers.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-[#89818A]">
                          No restricted or banned users recorded.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {viewingBannedProof && viewingBannedProof.fbProofUrl && (
              <div
                className="fixed inset-0 z-50 bg-[#29232A]/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
                role="dialog"
                aria-modal="true"
              >
                <div className="bg-white border border-[#FCE4EC] rounded-[28px] max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl my-auto">
                  <div className="flex items-start justify-between gap-3 border-b border-[#FCE4EC] pb-3">
                    <div>
                      <p className="text-xs font-semibold text-red-600">
                        Auto-Ban Trigger Screenshot · {viewingBannedProof.restrictedBy || 'Admin'}
                      </p>
                      <h3 className="text-base font-bold text-[#29232A]">
                        {viewingBannedProof.customerName || 'Customer'} ({viewingBannedProof.email || viewingBannedProof.userId})
                      </h3>
                      <p className="text-[11px] text-[#5E5660] mt-0.5">{viewingBannedProof.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewingBannedProof(null)}
                      className="p-2 rounded-full hover:bg-[#FCE4EC]/50"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] p-3 flex items-center justify-center max-h-[60vh] overflow-auto">
                    <img
                      src={viewingBannedProof.fbProofUrl}
                      alt={`Banned proof screenshot from ${viewingBannedProof.customerName || viewingBannedProof.email}`}
                      referrerPolicy="no-referrer"
                      className="max-h-[55vh] w-auto rounded-xl object-contain"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#FCE4EC]">
                    <a
                      href={viewingBannedProof.fbProofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F43F78] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Full Image</span>
                    </a>
                    {viewingBannedProof.active && (
                      <button
                        type="button"
                        disabled={processingBanUserId === viewingBannedProof.userId}
                        onClick={() => {
                          void handleUnbanUser(viewingBannedProof);
                          setViewingBannedProof(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Unban / Allow Access</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Facebook Follow Proof Screenshot Lightbox Modal */}
            {viewingFbProof && viewingFbProof.fbProofUrl && (
              <div
                className="fixed inset-0 z-50 bg-[#29232A]/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
                role="dialog"
                aria-modal="true"
              >
                <div className="bg-white border border-[#FCE4EC] rounded-[28px] max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl my-auto">
                  <div className="flex items-start justify-between gap-3 border-b border-[#FCE4EC] pb-3">
                    <div>
                      <p className="text-xs font-semibold text-[#F43F78]">
                        Facebook Follow Proof Screenshot · {viewingFbProof.orderCode}
                      </p>
                      <h3 className="text-base font-bold text-[#29232A]">
                        {viewingFbProof.customerName} ({viewingFbProof.customerEmail})
                      </h3>
                      <p className="text-[11px] text-[#89818A]">
                        Promo: <span className="font-mono font-semibold">{viewingFbProof.promoCode}</span> ·{' '}
                        {viewingFbProof.fbProofFileName || 'Screenshot proof'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewingFbProof(null)}
                      className="p-2 rounded-full hover:bg-[#FCE4EC]/50"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] p-3 flex items-center justify-center max-h-[60vh] overflow-auto">
                    <img
                      src={viewingFbProof.fbProofUrl}
                      alt={`Facebook follow proof from ${viewingFbProof.customerName}`}
                      referrerPolicy="no-referrer"
                      className="max-h-[55vh] w-auto rounded-xl object-contain"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#FCE4EC]">
                    <a
                      href={viewingFbProof.fbProofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F43F78] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Full Image</span>
                    </a>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={verifyingRedemptionId === viewingFbProof.id}
                        onClick={() => {
                          void handleVerifyFbFollow(viewingFbProof, 'VERIFIED');
                          setViewingFbProof(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Verify Follow</span>
                      </button>
                      <button
                        type="button"
                        disabled={verifyingRedemptionId === viewingFbProof.id}
                        onClick={() => {
                          void handleVerifyFbFollow(viewingFbProof, 'REJECTED');
                          setViewingFbProof(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject Only</span>
                      </button>
                      <button
                        type="button"
                        disabled={processingBanUserId === viewingFbProof.userId}
                        onClick={() => void handleBanRedemptionUser(viewingFbProof)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Reject &amp; Ban User</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {editingPromo && (
              <div className="fixed inset-0 z-50 bg-[#29232A]/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
                <form
                  onSubmit={handleSavePromo}
                  className="bg-white border border-[#FCE4EC] rounded-[28px] max-w-lg w-full p-6 space-y-4 shadow-2xl my-auto"
                >
                  <div className="flex items-center justify-between border-b border-[#FCE4EC] pb-3">
                    <h3 className="text-lg font-semibold text-[#29232A]">
                      {editingPromo.id ? 'Edit Promotion' : 'Create Promo Code'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingPromo(null)}
                      className="p-1.5 rounded-full hover:bg-[#FCE4EC]/40"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-[#29232A] mb-1">
                        Promo Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={editingPromo.name || ''}
                        onChange={(e) =>
                          setEditingPromo((p) => (p ? { ...p, name: e.target.value } : null))
                        }
                        className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#29232A] mb-1">
                          Promo Code (Shared in FB BIO) *
                        </label>
                        <input
                          type="text"
                          required
                          value={editingPromo.code || ''}
                          onChange={(e) =>
                            setEditingPromo((p) =>
                              p ? { ...p, code: e.target.value.toUpperCase() } : null,
                            )
                          }
                          placeholder="JMCHRISTMAS20"
                          className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm font-mono uppercase"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#29232A] mb-1">
                          Expiration Date &amp; Time *
                        </label>
                        <input
                          type="datetime-local"
                          required
                          value={editingPromo.expiresAt || ''}
                          onChange={(e) =>
                            setEditingPromo((p) =>
                              p ? { ...p, expiresAt: e.target.value } : null,
                            )
                          }
                          className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#29232A] mb-1">
                          Discount (₱) *
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          required
                          value={editingPromo.discountAmount ?? 20}
                          onChange={(e) =>
                            setEditingPromo((p) =>
                              p ? { ...p, discountAmount: Number(e.target.value) } : null,
                            )
                          }
                          className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2.5 text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#29232A] mb-1">
                          Min Order (₱)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={editingPromo.minOrderAmount ?? 1}
                          onChange={(e) =>
                            setEditingPromo((p) =>
                              p ? { ...p, minOrderAmount: Number(e.target.value) } : null,
                            )
                          }
                          className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2.5 text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#29232A] mb-1">
                          Max Discount (₱)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={editingPromo.maxDiscountAmount ?? 20}
                          onChange={(e) =>
                            setEditingPromo((p) =>
                              p ? { ...p, maxDiscountAmount: Number(e.target.value) } : null,
                            )
                          }
                          className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2.5 text-sm font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#29232A] mb-1">
                        Promo Description
                      </label>
                      <textarea
                        rows={2}
                        value={editingPromo.description || ''}
                        onChange={(e) =>
                          setEditingPromo((p) =>
                            p ? { ...p, description: e.target.value } : null,
                          )
                        }
                        className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs font-medium text-[#29232A]">
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="accent-[#F43F78]"
                          checked={editingPromo.active !== false}
                          onChange={(e) =>
                            setEditingPromo((p) =>
                              p ? { ...p, active: e.target.checked } : null,
                            )
                          }
                        />
                        <span>Promo Enabled</span>
                      </label>
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="accent-[#F43F78]"
                          checked={editingPromo.oneTimePerCustomer !== false}
                          onChange={(e) =>
                            setEditingPromo((p) =>
                              p ? { ...p, oneTimePerCustomer: e.target.checked } : null,
                            )
                          }
                        />
                        <span>One-Time Per Customer</span>
                      </label>
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="accent-[#F43F78]"
                          checked={editingPromo.freeOrderUnder20 !== false}
                          onChange={(e) =>
                            setEditingPromo((p) =>
                              p ? { ...p, freeOrderUnder20: e.target.checked } : null,
                            )
                          }
                        />
                        <span>Free Product Rule (₱1–₱19)</span>
                      </label>
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="accent-[#F43F78]"
                          checked={editingPromo.requiresFbFollow !== false}
                          onChange={(e) =>
                            setEditingPromo((p) =>
                              p ? { ...p, requiresFbFollow: e.target.checked } : null,
                            )
                          }
                        />
                        <span>Require Facebook Follow</span>
                      </label>
                    </div>

                    {promoModalError && (
                      <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                        {promoModalError}
                      </p>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-[#FCE4EC]">
                    <button
                      type="button"
                      onClick={() => setEditingPromo(null)}
                      className="px-4 py-2 rounded-full border border-[#FCE4EC] text-xs font-medium text-[#29232A]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingPromo}
                      className="pink-btn-primary px-5 py-2 rounded-full text-xs font-medium"
                    >
                      {savingPromo ? 'Saving...' : 'Save Promo Code'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* 5. CUSTOMERS TAB */}
        {activeTab === 'customers' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-[#29232A]">
                Registered Users ({(isRealAdmin ? registeredUsersCount || customers.length : customers.length).toLocaleString()})
              </h2>
              {isRealAdmin && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#FCE4EC] text-[#29232A] font-medium">
                    <Eye className="w-3.5 h-3.5 text-[#F43F78]" />
                    <span>
                      {(siteAnalytics?.totalPageViews ?? 0).toLocaleString()} site views
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#FCE4EC] text-[#29232A] font-medium">
                    <Users className="w-3.5 h-3.5 text-[#F43F78]" />
                    <span>
                      {(siteAnalytics?.uniqueVisitors ?? 0).toLocaleString()} unique visitors
                    </span>
                  </span>
                </div>
              )}
            </div>
            <div className="pink-card rounded-[24px] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A] uppercase">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Customer Name</th>
                      <th className="px-4 py-3 font-semibold">Email</th>
                      <th className="px-4 py-3 font-semibold">Phone</th>
                      <th className="px-4 py-3 font-semibold">FB Follow</th>
                      {isRealAdmin && (
                        <th className="px-4 py-3 font-semibold">Last Visit</th>
                      )}
                      <th className="px-4 py-3 font-semibold text-right">Orders</th>
                      <th className="px-4 py-3 font-semibold text-right">Lifetime Spend</th>
                      <th className="px-4 py-3 font-semibold text-right">History</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FCE4EC]/70">
                    {customers.map((cust) => {
                      const custOrders = orders.filter((o) => o.userId === cust.uid);
                      const spend = custOrders
                        .filter((o) => o.orderStatus !== 'CANCELLED')
                        .reduce((s, o) => s + Number(o.totalAmount || 0), 0);
                      const visitInfo = isRealAdmin
                        ? siteAnalytics?.signedInVisitors.find((v) => v.uid === cust.uid)
                        : undefined;
                      return (
                        <tr key={cust.id} className="hover:bg-[#FCE4EC]/20">
                          <td className="px-4 py-3 font-semibold text-[#29232A]">
                            {cust.fullName}
                          </td>
                          <td className="px-4 py-3 text-[#89818A]">{cust.email}</td>
                          <td className="px-4 py-3 text-[#89818A]">{cust.phone || '—'}</td>
                          <td className="px-4 py-3">
                            {cust.fbFollowVerified ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Verified Once</span>
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#89818A]">Not yet</span>
                            )}
                          </td>
                          {isRealAdmin && (
                            <td className="px-4 py-3 text-[#89818A] whitespace-nowrap">
                              {visitInfo ? (
                                <div>
                                  <p className="text-[#29232A] font-medium">
                                    {formatFirestoreDate(visitInfo.lastSeenAt)}
                                  </p>
                                  <p className="text-[10px] text-[#89818A]">
                                    {visitInfo.lastDevice} · {visitInfo.visits}{' '}
                                    {visitInfo.visits === 1 ? 'visit' : 'visits'}
                                  </p>
                                </div>
                              ) : (
                                <span className="text-[11px]">—</span>
                              )}
                            </td>
                          )}
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {custOrders.length}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                            {formatPhp(spend)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedCustomer(cust)}
                              className="text-[#F43F78] font-medium hover:underline"
                            >
                              View Orders
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {customers.length === 0 && (
                      <tr>
                        <td colSpan={isRealAdmin ? 8 : 7} className="px-4 py-10 text-center text-[#89818A]">
                          No registered customers yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {isRealAdmin && (
              <div className="pink-card rounded-[24px] overflow-hidden">
                <div className="px-5 py-4 border-b border-[#FCE4EC] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-[#F43F78]" />
                    <div>
                      <h3 className="text-sm font-semibold text-[#29232A]">
                        Recent Visitors Log
                      </h3>
                      <p className="text-[11px] text-[#89818A]">
                        Signed-in accounts are linked automatically; guests stay anonymous with a masked ID.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'ALL', label: 'All Visits' },
                        { id: 'SIGNED_IN', label: 'Signed-In Only' },
                        { id: 'GUEST', label: 'Anonymous Guests' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVisitorLogFilter(opt.id)}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                          visitorLogFilter === opt.id
                            ? 'bg-[#F43F78] text-white'
                            : 'bg-[#FFF9FC] text-[#89818A] border border-[#FCE4EC] hover:text-[#29232A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A] uppercase">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Visitor</th>
                        <th className="px-4 py-3 font-semibold">Type</th>
                        <th className="px-4 py-3 font-semibold">Device</th>
                        <th className="px-4 py-3 font-semibold">Page</th>
                        <th className="px-4 py-3 font-semibold text-right">Visits</th>
                        <th className="px-4 py-3 font-semibold">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#FCE4EC]/70">
                      {(siteAnalytics?.recentVisits || [])
                        .filter((v) => {
                          if (visitorLogFilter === 'SIGNED_IN') return v.isSignedIn;
                          if (visitorLogFilter === 'GUEST') return !v.isSignedIn;
                          return true;
                        })
                        .map((entry) => (
                          <tr key={entry.id} className="hover:bg-[#FCE4EC]/20">
                            <td className="px-4 py-3">
                              {entry.isSignedIn ? (
                                <div>
                                  <p className="font-semibold text-[#29232A]">
                                    {entry.userName || 'Signed-in User'}
                                  </p>
                                  <p className="text-[11px] text-[#89818A]">
                                    {entry.userEmail || entry.visitorLabel}
                                  </p>
                                </div>
                              ) : (
                                <div>
                                  <p className="font-medium text-[#29232A]">Anonymous Guest</p>
                                  <p className="text-[11px] font-mono text-[#89818A]">
                                    {entry.visitorLabel}
                                  </p>
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {entry.isSignedIn ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                  <UserCheck className="w-3 h-3" />
                                  Signed In
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FCE4EC]/60 text-[#89818A] text-[10px] font-bold">
                                  Guest
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-[#89818A]">{entry.device}</td>
                            <td className="px-4 py-3 font-mono text-[11px] text-[#89818A]">
                              {entry.page}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#29232A]">
                              {entry.visitsCount}
                            </td>
                            <td className="px-4 py-3 text-[#89818A] whitespace-nowrap">
                              {formatFirestoreDate(entry.visitedAt)}
                            </td>
                          </tr>
                        ))}
                      {(siteAnalytics?.recentVisits || []).filter((v) => {
                        if (visitorLogFilter === 'SIGNED_IN') return v.isSignedIn;
                        if (visitorLogFilter === 'GUEST') return !v.isSignedIn;
                        return true;
                      }).length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-[#89818A]">
                            No matching visits recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {selectedCustomer && (
              <div className="pink-card rounded-[24px] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-[#29232A]">
                      Order History — {selectedCustomer.fullName}
                    </h3>
                    <p className="text-xs text-[#89818A]">
                      {selectedCustomer.email} · {selectedCustomer.phone || 'No phone saved'} ·{' '}
                      {selectedCustomer.address || 'No address saved'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCustomer(null)}
                    className="text-xs font-medium text-[#F43F78]"
                  >
                    Close
                  </button>
                </div>
                <div className="divide-y divide-[#FCE4EC] text-xs">
                  {orders
                    .filter((o) => o.userId === selectedCustomer.uid)
                    .map((o) => (
                      <div key={o.id} className="py-2.5 flex justify-between">
                        <span className="font-mono font-semibold text-[#F43F78]">
                          {o.orderCode} · {o.orderStatus}
                        </span>
                        <span className="font-mono tabular-nums font-semibold">
                          {formatPhp(o.totalAmount)}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 6. SALES REPORTS TAB */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-lg font-semibold text-[#29232A]">Sales &amp; Revenue Analytics</h2>
              <button
                type="button"
                onClick={handleExportCsv}
                className="pink-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-medium"
              >
                <Download className="w-4 h-4" />
                <span>Export Reports to CSV</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Daily Sales (24h)', value: formatPhp(metrics.dailySales) },
                { label: 'Weekly Sales (7d)', value: formatPhp(metrics.weeklySales) },
                { label: 'Monthly Sales (30d)', value: formatPhp(metrics.monthlySales) },
                { label: 'Total Verified Revenue', value: formatPhp(metrics.totalSales) },
              ].map((card) => (
                <div key={card.label} className="pink-card rounded-2xl p-5">
                  <p className="text-xs font-medium text-[#89818A]">{card.label}</p>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-[#29232A] mt-1.5">
                    {card.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="pink-card rounded-[24px] p-6 space-y-4">
              <h3 className="text-sm font-semibold text-[#29232A]">Revenue Breakdown by Payment Channel</h3>
              {bestSellers.length === 0 ? (
                <p className="text-xs text-[#89818A]">No sales data recorded yet.</p>
              ) : (
                <div className="space-y-3.5">
                  {bestSellers.map((row) => (
                    <div key={row.name} className="space-y-1.5">
                      <div className="flex justify-between text-xs font-medium">
                        <span className="text-[#29232A]">
                          {row.name} ({row.count} orders)
                        </span>
                        <span className="font-mono tabular-nums text-[#F43F78] font-semibold">
                          {formatPhp(row.revenue)}
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#FCE4EC] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-linear-to-r from-[#F43F78] to-[#F8A8C5]"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (row.revenue /
                                  Math.max(
                                    1,
                                    bestSellers.reduce((s, r) => s + r.revenue, 0),
                                  )) *
                                  100,
                              ),
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 7. WEBSITE SETTINGS TAB */}
        {activeTab === 'settings' && (
          <div className="space-y-6 max-w-3xl">
          <form onSubmit={handleSaveSettings} className="pink-card rounded-[24px] p-6 space-y-6">
            <h2 className="text-lg font-semibold text-[#29232A]">Website &amp; Store Settings</h2>

            {/* Storefront Seasonal Theme Switcher (Live Instant Save) */}
            <div className="rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 text-[#F43F78]" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#29232A]">Storefront Seasonal Theme</h3>
                    <p className="text-[11px] text-[#89818A]">
                      Click any theme below to switch the live website appearance immediately for all visitors.
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-white border border-[#FCE4EC] text-[11px] font-semibold text-[#F43F78]">
                  Active:{' '}
                  {SEASONAL_THEMES.find((t) => t.id === (settingsForm.seasonalTheme || 'NORMAL'))?.label ||
                    'Normal (Original)'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {SEASONAL_THEMES.map((t) => {
                  const isSelected = (settingsForm.seasonalTheme || 'NORMAL') === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={savingSettings}
                      onClick={() => void handleSelectTheme(t.id)}
                      className={`text-left rounded-2xl p-3.5 border transition-all flex items-start gap-3 ${
                        isSelected
                          ? 'bg-white border-[#F43F78] shadow-[0_10px_24px_-10px_rgba(244,63,120,0.3)] ring-1 ring-[#F43F78]/30'
                          : 'bg-white/80 border-[#FCE4EC] hover:border-[#F8A8C5]'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="w-11 h-11 rounded-xl shrink-0 border border-white/80 shadow-xs"
                        style={{ background: t.swatch }}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#29232A]">{t.label}</span>
                          {isSelected && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#F43F78]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#89818A] leading-snug">{t.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Owner Portrait Hat & Hair Accessories Switcher */}
            <AdminOwnerAccessoryCard
              settingsForm={settingsForm}
              onChangeForm={setSettingsForm}
              onSaveSettings={handleSaveMaintenanceSettings}
              saving={savingSettings}
            />

            {/* Aesthetic Pink Storefront Maintenance Mode Editor */}
            <AdminMaintenanceCard
              settingsForm={settingsForm}
              onChangeForm={setSettingsForm}
              onSaveSettings={handleSaveMaintenanceSettings}
              saving={savingSettings}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  Business Name *
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.businessName}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, businessName: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  Contact Number *
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.contactNumber}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, contactNumber: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={settingsForm.email || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, email: e.target.value }))}
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  Facebook Page URL
                </label>
                <input
                  type="text"
                  value={settingsForm.facebookPage || ''}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, facebookPage: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#29232A] mb-1">
                Business Address *
              </label>
              <input
                type="text"
                required
                value={settingsForm.businessAddress}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, businessAddress: e.target.value }))
                }
                className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">Tagline</label>
                <input
                  type="text"
                  value={settingsForm.tagline || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, tagline: e.target.value }))}
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  Business Logo
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={settingsForm.logoUrl || ''}
                    onChange={(e) => setSettingsForm((s) => ({ ...s, logoUrl: e.target.value }))}
                    className="flex-1 rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs"
                  />
                  <label className="px-4 py-2 rounded-full border border-[#FCE4EC] text-xs font-medium cursor-pointer hover:bg-[#FCE4EC]/40">
                    {uploadingLogo ? 'Uploading...' : 'Upload'}
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp"
                      onChange={handleLogoUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#FCE4EC]">
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  Around Dominorog Fee (PHP)
                </label>
                <input
                  type="number"
                  min={0}
                  value={settingsForm.dominorogFee ?? 10}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, dominorogFee: Number(e.target.value) }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  Around Bacusanon Fee (PHP)
                </label>
                <input
                  type="number"
                  min={0}
                  value={settingsForm.bacusanonFee ?? 20}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, bacusanonFee: Number(e.target.value) }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  Local Delivery Fee (PHP)
                </label>
                <input
                  type="number"
                  min={0}
                  value={settingsForm.localDeliveryFee ?? settingsForm.deliveryFee}
                  onChange={(e) =>
                    setSettingsForm((s) => ({
                      ...s,
                      localDeliveryFee: Number(e.target.value),
                      deliveryFee: Number(e.target.value),
                    }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#FCE4EC]">
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  Store Pickup Location
                </label>
                <input
                  type="text"
                  value={settingsForm.pickupLocation || ''}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, pickupLocation: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  Messenger Contact Name
                </label>
                <input
                  type="text"
                  value={settingsForm.messengerName || ''}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, messengerName: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  GCash Number
                </label>
                <input
                  type="text"
                  value={settingsForm.gcashNumber || ''}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, gcashNumber: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  GCash Account Name
                </label>
                <input
                  type="text"
                  value={settingsForm.gcashAccountName || ''}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, gcashAccountName: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  MariBank Account Number
                </label>
                <input
                  type="text"
                  value={settingsForm.maribankNumber || ''}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, maribankNumber: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#29232A] mb-1">
                  MariBank Account Name
                </label>
                <input
                  type="text"
                  value={settingsForm.maribankAccountName || ''}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, maribankAccountName: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
              <label className="flex items-center gap-2 text-xs font-medium text-[#29232A]">
                <input
                  type="checkbox"
                  className="accent-[#F43F78]"
                  checked={settingsForm.pickupEnabled}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, pickupEnabled: e.target.checked }))
                  }
                />
                <span>Store Pickup</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#29232A]">
                <input
                  type="checkbox"
                  className="accent-[#F43F78]"
                  checked={settingsForm.deliveryEnabled}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, deliveryEnabled: e.target.checked }))
                  }
                />
                <span>Delivery Options</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#29232A]">
                <input
                  type="checkbox"
                  className="accent-[#F43F78]"
                  checked={settingsForm.gcashEnabled}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, gcashEnabled: e.target.checked }))
                  }
                />
                <span>GCash Online</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#29232A]">
                <input
                  type="checkbox"
                  className="accent-[#F43F78]"
                  checked={settingsForm.maribankEnabled !== false}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, maribankEnabled: e.target.checked }))
                  }
                />
                <span>MariBank Online</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#29232A]">
                <input
                  type="checkbox"
                  className="accent-[#F43F78]"
                  checked={settingsForm.meetupEnabled !== false}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, meetupEnabled: e.target.checked }))
                  }
                />
                <span>Meet-Up</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#29232A]">
                <input
                  type="checkbox"
                  className="accent-[#F43F78]"
                  checked={settingsForm.jntEnabled !== false}
                  onChange={(e) =>
                    setSettingsForm((s) => ({ ...s, jntEnabled: e.target.checked }))
                  }
                />
                <span>J&amp;T Express</span>
              </label>
            </div>

            {/* Design Fee, Rush Order Fee & Bulk Discounts Configuration */}
            <div className="pt-4 border-t border-[#FCE4EC] space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[#29232A]">
                  Design Service, Rush Orders &amp; Bulk Discounts
                </h3>
                <p className="text-xs text-[#89818A] mt-0.5">
                  Configure automatic add-on fees and quantity-based bulk discounts applied at checkout.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Design Service Fee */}
                <div className="p-4 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] space-y-3">
                  <label className="flex items-center justify-between text-xs font-semibold text-[#29232A]">
                    <span>Design Service Fee</span>
                    <input
                      type="checkbox"
                      className="accent-[#F43F78]"
                      checked={settingsForm.designFeeEnabled !== false}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, designFeeEnabled: e.target.checked }))
                      }
                    />
                  </label>
                  <div>
                    <label className="block text-[11px] text-[#89818A] mb-1">Amount (PHP)</label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={settingsForm.designFeeAmount ?? 150}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, designFeeAmount: Number(e.target.value) }))
                      }
                      className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#89818A] mb-1">Customer Label / Note</label>
                    <input
                      type="text"
                      value={settingsForm.designFeeLabel || ''}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, designFeeLabel: e.target.value }))
                      }
                      placeholder="Custom layout & digital proof approval"
                      className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Rush Order Fee */}
                <div className="p-4 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] space-y-3">
                  <label className="flex items-center justify-between text-xs font-semibold text-[#29232A]">
                    <span>Rush Order Fee</span>
                    <input
                      type="checkbox"
                      className="accent-[#F43F78]"
                      checked={settingsForm.rushOrderEnabled !== false}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, rushOrderEnabled: e.target.checked }))
                      }
                    />
                  </label>
                  <div>
                    <label className="block text-[11px] text-[#89818A] mb-1">Amount (PHP)</label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={settingsForm.rushOrderFee ?? 100}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, rushOrderFee: Number(e.target.value) }))
                      }
                      className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#89818A] mb-1">Customer Note</label>
                    <input
                      type="text"
                      value={settingsForm.rushOrderNote || ''}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, rushOrderNote: e.target.value }))
                      }
                      placeholder="Priority processing queue"
                      className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Bulk Discount Tiers */}
              <div className="p-4 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#29232A]">
                    <input
                      type="checkbox"
                      className="accent-[#F43F78]"
                      checked={settingsForm.bulkDiscountEnabled !== false}
                      onChange={(e) =>
                        setSettingsForm((s) => ({ ...s, bulkDiscountEnabled: e.target.checked }))
                      }
                    />
                    <span>Automatic Bulk Order Discounts</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSettingsForm((s) => {
                        const curr =
                          s.bulkDiscountTiers && s.bulkDiscountTiers.length > 0
                            ? s.bulkDiscountTiers
                            : DEFAULT_BULK_DISCOUNT_TIERS;
                        return {
                          ...s,
                          bulkDiscountTiers: [...curr, { minQty: 50, discountPercent: 10 }].slice(0, 10),
                        };
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border border-[#F8A8C5] text-[11px] font-semibold text-[#F43F78]"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Tier</span>
                  </button>
                </div>
                <div className="space-y-2">
                  {(settingsForm.bulkDiscountTiers && settingsForm.bulkDiscountTiers.length > 0
                    ? settingsForm.bulkDiscountTiers
                    : DEFAULT_BULK_DISCOUNT_TIERS
                  ).map((tier: BulkDiscountTier, idx: number) => (
                    <div key={idx} className="flex items-center gap-2 text-xs">
                      <span className="text-[#89818A] w-16 shrink-0">Min Qty</span>
                      <input
                        type="number"
                        min={1}
                        value={tier.minQty}
                        onChange={(e) =>
                          setSettingsForm((s) => {
                            const next = [
                              ...(s.bulkDiscountTiers && s.bulkDiscountTiers.length > 0
                                ? s.bulkDiscountTiers
                                : DEFAULT_BULK_DISCOUNT_TIERS),
                            ];
                            next[idx] = { ...next[idx], minQty: Math.max(1, Number(e.target.value) || 1) };
                            return { ...s, bulkDiscountTiers: next };
                          })
                        }
                        className="w-24 rounded-xl border border-[#FCE4EC] bg-white px-3 py-1.5 font-mono"
                      />
                      <span className="text-[#89818A] w-20 shrink-0">Discount %</span>
                      <input
                        type="number"
                        min={1}
                        max={80}
                        value={tier.discountPercent}
                        onChange={(e) =>
                          setSettingsForm((s) => {
                            const next = [
                              ...(s.bulkDiscountTiers && s.bulkDiscountTiers.length > 0
                                ? s.bulkDiscountTiers
                                : DEFAULT_BULK_DISCOUNT_TIERS),
                            ];
                            next[idx] = {
                              ...next[idx],
                              discountPercent: Math.min(80, Math.max(0, Number(e.target.value) || 0)),
                            };
                            return { ...s, bulkDiscountTiers: next };
                          })
                        }
                        className="w-24 rounded-xl border border-[#FCE4EC] bg-white px-3 py-1.5 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsForm((s) => {
                            const next = (
                              s.bulkDiscountTiers && s.bulkDiscountTiers.length > 0
                                ? s.bulkDiscountTiers
                                : DEFAULT_BULK_DISCOUNT_TIERS
                            ).filter((_, i) => i !== idx);
                            return { ...s, bulkDiscountTiers: next };
                          })
                        }
                        className="p-1.5 rounded-full hover:bg-red-50 text-red-600"
                        aria-label="Remove discount tier"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="pink-btn-primary px-6 py-3 rounded-full text-sm font-medium"
            >
              {savingSettings ? 'Saving Settings...' : 'Save Website Settings'}
            </button>
          </form>

          {adminAccess?.isOwner && (
            <form
              onSubmit={handleSaveSharedPasscode}
              className="pink-card rounded-[24px] p-6 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#FCE4EC] flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4 text-[#F43F78]" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-[#29232A]">
                      Shared Admin Portal Passcode
                    </h3>
                    <p className="text-xs text-[#89818A] mt-0.5 leading-relaxed">
                      One shared secondary passcode open to the owner and every active admin or staff account added in Employee Accounts. Stored only as a salted SHA-256 hash—never saved in plain text.
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] text-[11px] font-semibold text-[#F43F78] shrink-0">
                  {envPasscodeActive
                    ? 'Server Secret Active'
                    : firestorePasscodeEnabled
                      ? 'Passcode Active'
                      : 'Not Set'}
                </span>
              </div>

              {envPasscodeActive && (
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    A server environment secret (<strong>ADMIN_PORTAL_PASSCODE</strong>) is currently set and overrides the database-saved passcode on this deployment.
                  </span>
                </div>
              )}

              <div className="space-y-2">
                <label
                  htmlFor="shared-admin-passcode-input"
                  className="block text-xs font-medium text-[#29232A]"
                >
                  Set or Update Shared Passcode
                </label>
                <input
                  id="shared-admin-passcode-input"
                  type="password"
                  autoComplete="new-password"
                  value={newPasscodeInput}
                  onChange={(e) => setNewPasscodeInput(e.target.value)}
                  placeholder="Enter new shared passcode (4–64 characters)"
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                />
              </div>

              {passcodeStatusErr && (
                <p className="text-xs font-medium text-red-600">{passcodeStatusErr}</p>
              )}
              {passcodeStatusMsg && (
                <p className="text-xs font-medium text-emerald-700">{passcodeStatusMsg}</p>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={savingPasscode || !newPasscodeInput.trim()}
                  className="pink-btn-primary px-5 py-2.5 rounded-full text-xs font-medium disabled:opacity-60"
                >
                  {savingPasscode ? 'Saving...' : 'Save Passcode'}
                </button>
                {firestorePasscodeEnabled && (
                  <button
                    type="button"
                    disabled={savingPasscode}
                    onClick={() => void handleDisableSharedPasscode()}
                    className="px-5 py-2.5 rounded-full border border-[#FCE4EC] text-xs font-medium text-[#29232A] hover:bg-[#FCE4EC]/40 disabled:opacity-60"
                  >
                    Disable Passcode
                  </button>
                )}
              </div>
            </form>
          )}
          </div>
        )}

        {/* Shared Modal: Edit Studio Rate Card & Printing Service */}
        {editingProduct && (
          <div className="fixed inset-0 z-50 bg-[#29232A]/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <form
              onSubmit={handleSaveProduct}
              className="bg-white border border-[#FCE4EC] rounded-[28px] max-w-2xl w-full p-6 space-y-4 shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-[#FCE4EC] pb-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F43F78]">
                    Official Studio Rates Editor
                  </p>
                  <h3 className="text-lg font-semibold text-[#29232A]">
                    {editingProduct.id ? `Edit: ${editingProduct.name}` : 'Add Studio Rate Service'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="p-1.5 rounded-full hover:bg-[#FCE4EC]/40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Service Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingProduct.name || ''}
                    onChange={(e) =>
                      setEditingProduct((p) => (p ? { ...p, name: e.target.value } : null))
                    }
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#29232A] mb-1">
                      Category *
                    </label>
                    <select
                      value={editingProduct.categoryId || ''}
                      onChange={(e) =>
                        setEditingProduct((p) =>
                          p ? { ...p, categoryId: e.target.value } : null,
                        )
                      }
                      className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-sm"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#29232A] mb-1">
                      Turnaround
                    </label>
                    <input
                      type="text"
                      value={editingProduct.turnaround || ''}
                      onChange={(e) =>
                        setEditingProduct((p) =>
                          p ? { ...p, turnaround: e.target.value } : null,
                        )
                      }
                      placeholder="Same Day"
                      className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#29232A] mb-1">
                      Starting / Base Price (PHP) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={editingProduct.basePrice ?? 0}
                      onChange={(e) =>
                        setEditingProduct((p) =>
                          p ? { ...p, basePrice: Number(e.target.value) } : null,
                        )
                      }
                      className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#29232A] mb-1">
                      Default Unit Label *
                    </label>
                    <input
                      type="text"
                      required
                      value={editingProduct.unitLabel || ''}
                      onChange={(e) =>
                        setEditingProduct((p) =>
                          p ? { ...p, unitLabel: e.target.value } : null,
                        )
                      }
                      placeholder="per page"
                      className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Description *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={editingProduct.description || ''}
                    onChange={(e) =>
                      setEditingProduct((p) =>
                        p ? { ...p, description: e.target.value } : null,
                      )
                    }
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#29232A] mb-1">
                      Important Note (Amber Notice on Rate Card)
                    </label>
                    <input
                      type="text"
                      value={editingProduct.importantNote || ''}
                      onChange={(e) =>
                        setEditingProduct((p) =>
                          p ? { ...p, importantNote: e.target.value } : null,
                        )
                      }
                      placeholder="e.g., Files must be ready to print."
                      className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#29232A] mb-1">
                      Specification Hint (Customer Placeholder)
                    </label>
                    <input
                      type="text"
                      value={editingProduct.specHint || ''}
                      onChange={(e) =>
                        setEditingProduct((p) =>
                          p ? { ...p, specHint: e.target.value } : null,
                        )
                      }
                      placeholder="Paper size, color, finish..."
                      className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Dynamic Rate Tiers / Pricelist Options Editor */}
                <div className="rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#29232A]">
                        Pricelist Rate Tiers ({(editingProduct.priceOptions || []).length})
                      </p>
                      <p className="text-[11px] text-[#89818A]">
                        Add paper sizes, B&amp;W / Colored tiers, or lamination options shown inside this Studio Rate card.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingProduct((p) =>
                          p
                            ? {
                                ...p,
                                priceOptions: [
                                  ...(p.priceOptions || []),
                                  {
                                    id: `rate-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                    group: 'Standard Rates',
                                    label: '',
                                    price: Number(p.basePrice || 0),
                                    unitLabel: p.unitLabel || 'per page',
                                  },
                                ],
                              }
                            : null,
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-[#F8A8C5] text-xs font-semibold text-[#F43F78] hover:bg-[#FCE4EC]/40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Rate Tier</span>
                    </button>
                  </div>

                  {(editingProduct.priceOptions || []).length === 0 ? (
                    <p className="text-[11px] text-[#89818A] italic">
                      No rate tiers added. The storefront will display the single Base Price ({formatPhp(Number(editingProduct.basePrice || 0))}).
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {(editingProduct.priceOptions || []).map((opt, idx) => (
                        <div
                          key={opt.id || idx}
                          className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded-xl border border-[#FCE4EC]"
                        >
                          <input
                            type="text"
                            value={opt.group || ''}
                            onChange={(e) => {
                              const next = [...(editingProduct.priceOptions || [])];
                              next[idx] = { ...next[idx], group: e.target.value };
                              setEditingProduct((p) => (p ? { ...p, priceOptions: next } : null));
                            }}
                            placeholder="Group (e.g. Plain Text)"
                            className="col-span-12 sm:col-span-3 rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] px-2.5 py-1.5 text-xs"
                          />
                          <input
                            type="text"
                            required
                            value={opt.label}
                            onChange={(e) => {
                              const next = [...(editingProduct.priceOptions || [])];
                              next[idx] = { ...next[idx], label: e.target.value };
                              setEditingProduct((p) => (p ? { ...p, priceOptions: next } : null));
                            }}
                            placeholder="Rate label (e.g. A4 Size)"
                            className="col-span-12 sm:col-span-4 rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] px-2.5 py-1.5 text-xs"
                          />
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            required
                            value={opt.price}
                            onChange={(e) => {
                              const next = [...(editingProduct.priceOptions || [])];
                              next[idx] = { ...next[idx], price: Number(e.target.value) };
                              setEditingProduct((p) => (p ? { ...p, priceOptions: next } : null));
                            }}
                            placeholder="₱"
                            className="col-span-5 sm:col-span-2 rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] px-2.5 py-1.5 text-xs font-mono"
                          />
                          <input
                            type="text"
                            value={opt.unitLabel || ''}
                            onChange={(e) => {
                              const next = [...(editingProduct.priceOptions || [])];
                              next[idx] = { ...next[idx], unitLabel: e.target.value };
                              setEditingProduct((p) => (p ? { ...p, priceOptions: next } : null));
                            }}
                            placeholder="per page"
                            className="col-span-5 sm:col-span-2 rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...(editingProduct.priceOptions || [])];
                              next.splice(idx, 1);
                              setEditingProduct((p) => (p ? { ...p, priceOptions: next } : null));
                            }}
                            aria-label="Remove rate tier"
                            className="col-span-2 sm:col-span-1 p-1.5 rounded-full text-[#89818A] hover:text-red-600 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1">
                    Product Image
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="text"
                      value={editingProduct.imageUrl || ''}
                      onChange={(e) =>
                        setEditingProduct((p) =>
                          p ? { ...p, imageUrl: e.target.value } : null,
                        )
                      }
                      placeholder="/api/uploads/..."
                      className="flex-1 rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs"
                    />
                    <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#FCE4EC] text-xs font-medium cursor-pointer hover:bg-[#FCE4EC]/40 shrink-0">
                      <Upload className="w-3.5 h-3.5 text-[#F43F78]" />
                      <span>{uploadingProdImg ? 'Uploading...' : 'Upload'}</span>
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp"
                        onChange={handleProductImageUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                {/* MOQ, Printing Specifications & Color Options */}
                <div className="rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] p-4 space-y-3">
                  <div>
                    <p className="text-xs font-semibold text-[#29232A]">
                      Minimum Order Quantity &amp; Customization Options
                    </p>
                    <p className="text-[11px] text-[#89818A]">
                      Leave option lists blank to use smart category defaults. Separate choices with commas.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-[#29232A] mb-1">
                        Minimum Order Quantity (MOQ)
                      </label>
                      <input
                        type="number"
                        min={1}
                        step="1"
                        value={editingProduct.minOrderQty ?? 1}
                        onChange={(e) =>
                          setEditingProduct((p) =>
                            p ? { ...p, minOrderQty: Math.max(1, Number(e.target.value) || 1) } : null,
                          )
                        }
                        className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#29232A] mb-1">
                        Color Options (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={specCsv.colorOptions}
                        onChange={(e) => setSpecCsv((s) => ({ ...s, colorOptions: e.target.value }))}
                        placeholder="White, Black, Pink, Full Color"
                        className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#29232A] mb-1">
                        Paper Types
                      </label>
                      <input
                        type="text"
                        value={specCsv.paperTypes}
                        onChange={(e) => setSpecCsv((s) => ({ ...s, paperTypes: e.target.value }))}
                        placeholder="Glossy, Matte, Bond, Cardstock"
                        className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#29232A] mb-1">
                        Materials
                      </label>
                      <input
                        type="text"
                        value={specCsv.materials}
                        onChange={(e) => setSpecCsv((s) => ({ ...s, materials: e.target.value }))}
                        placeholder="Vinyl, Tarpaulin, Cotton"
                        className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#29232A] mb-1">
                        Sizes
                      </label>
                      <input
                        type="text"
                        value={specCsv.sizes}
                        onChange={(e) => setSpecCsv((s) => ({ ...s, sizes: e.target.value }))}
                        placeholder="A4, 4R, 5R, 3×4 ft"
                        className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#29232A] mb-1">
                        Thickness Options
                      </label>
                      <input
                        type="text"
                        value={specCsv.thicknessOptions}
                        onChange={(e) =>
                          setSpecCsv((s) => ({ ...s, thicknessOptions: e.target.value }))
                        }
                        placeholder="70gsm, 230gsm, 13oz"
                        className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-medium text-[#29232A] mb-1">
                        Finishing Options
                      </label>
                      <input
                        type="text"
                        value={specCsv.finishingOptions}
                        onChange={(e) =>
                          setSpecCsv((s) => ({ ...s, finishingOptions: e.target.value }))
                        }
                        placeholder="Glossy Laminate, Matte Laminate, Die-Cut, Eyelets"
                        className="w-full rounded-xl border border-[#FCE4EC] bg-white px-3 py-2"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-6 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#29232A]">
                    <input
                      type="checkbox"
                      className="accent-[#F43F78]"
                      checked={editingProduct.active !== false}
                      onChange={(e) =>
                        setEditingProduct((p) => (p ? { ...p, active: e.target.checked } : null))
                      }
                    />
                    <span>Enabled in Official Studio Rates</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#29232A]">
                    <input
                      type="checkbox"
                      className="accent-[#F43F78]"
                      checked={Boolean(editingProduct.popular)}
                      onChange={(e) =>
                        setEditingProduct((p) => (p ? { ...p, popular: e.target.checked } : null))
                      }
                    />
                    <span>Featured / Popular</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#FCE4EC]">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 rounded-full border border-[#FCE4EC] text-xs font-medium text-[#29232A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProduct || uploadingProdImg}
                  className="pink-btn-primary px-5 py-2 rounded-full text-xs font-medium"
                >
                  {savingProduct ? 'Saving...' : 'Save Studio Rate'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
