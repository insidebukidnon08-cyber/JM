import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BUSINESS_LOGO_URL,
  DEFAULT_BUSINESS_SETTINGS,
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
  LEGACY_BUSINESS_LOGO_URL,
} from '../data/seedCatalog';
import type {
  BusinessSettings,
  CartItem,
  Category,
  CustomerProfile,
  DeliveryOption,
  FulfillmentType,
  InventoryItem,
  LayoutApprovalStatus,
  OrderItemFileMeta,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  OrderTrackingRecord,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  Product,
  PromoRedemptionAdminRecord,
  PromoStatsSummary,
  PromotionAdminRecord,
  PromoValidationResult,
  ProofHistoryEntry,
  PublicPromoBannerInfo,
  RestrictedUserRecord,
  StaffAccount,
  UploadedFileMeta,
} from '../types';

export async function sha256Hex(input: string): Promise<string> {
  const normalized = input.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function normalizeContactForHash(orderCode: string, contact: string): string {
  const cleaned = contact.trim().toLowerCase().replace(/[\s\-()+]/g, '');
  return `${orderCode.trim().toUpperCase()}:${cleaned}`;
}

export async function computeContactHash(orderCode: string, phoneOrEmail: string): Promise<string> {
  return sha256Hex(normalizeContactForHash(orderCode, phoneOrEmail));
}

export function formatPhp(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatFirestoreDate(val: unknown): string {
  if (!val) return '—';
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  if (typeof val === 'string') {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    }
  }
  return '—';
}

export function toDateObj(val: unknown): Date | null {
  if (!val) return null;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate();
  }
  if (typeof val === 'string') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function mergeBusinessSettings(
  pub: Partial<BusinessSettings>,
  exp: Partial<BusinessSettings>,
): BusinessSettings {
  const merged: BusinessSettings = {
    ...DEFAULT_BUSINESS_SETTINGS,
    ...pub,
    ...exp,
  };
  const cleanLogo = String(merged.logoUrl || '').trim();
  if (!cleanLogo || cleanLogo === LEGACY_BUSINESS_LOGO_URL) {
    merged.logoUrl = BUSINESS_LOGO_URL;
  }
  return merged;
}

// Public Catalog Reads
export async function fetchPublicSettings(): Promise<BusinessSettings> {
  try {
    const [pubSnap, expSnap] = await Promise.all([
      getDoc(doc(db, 'business_settings', 'public')),
      getDoc(doc(db, 'business_settings', 'experience')).catch(() => null),
    ]);
    return mergeBusinessSettings(
      pubSnap.exists() ? (pubSnap.data() as Partial<BusinessSettings>) : {},
      expSnap && expSnap.exists() ? (expSnap.data() as Partial<BusinessSettings>) : {},
    );
  } catch (err) {
    console.warn('Using default business settings:', err);
    return DEFAULT_BUSINESS_SETTINGS;
  }
}

export function subscribeToPublicSettings(
  onUpdate: (settings: BusinessSettings) => void,
): Unsubscribe {
  let latestPublic: Partial<BusinessSettings> = {};
  let latestExperience: Partial<BusinessSettings> = {};
  const emit = () => {
    onUpdate(mergeBusinessSettings(latestPublic, latestExperience));
  };

  const unsubPublic = onSnapshot(
    doc(db, 'business_settings', 'public'),
    (snap) => {
      if (snap.exists()) {
        latestPublic = snap.data() as Partial<BusinessSettings>;
        emit();
      }
    },
    (err) => {
      console.warn('Public settings listener unavailable:', err);
    },
  );

  const unsubExperience = onSnapshot(
    doc(db, 'business_settings', 'experience'),
    (snap) => {
      if (snap.exists()) {
        latestExperience = snap.data() as Partial<BusinessSettings>;
        emit();
      }
    },
    (err) => {
      console.warn('Experience settings listener unavailable:', err);
    },
  );

  return () => {
    unsubPublic();
    unsubExperience();
  };
}

export async function fetchCategories(includeInactive = false): Promise<Category[]> {
  try {
    const q = includeInactive
      ? query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(50))
      : query(collection(db, 'categories'), where('active', '==', true), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) {
      return DEFAULT_CATEGORIES;
    }
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }));
    return items.sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (err) {
    if (!includeInactive) return DEFAULT_CATEGORIES;
    handleFirestoreError(err, OperationType.LIST, 'categories');
  }
}

export async function fetchProducts(includeInactive = false): Promise<Product[]> {
  try {
    const q = includeInactive
      ? query(collection(db, 'products'), limit(100))
      : query(collection(db, 'products'), where('active', '==', true), limit(100));
    const snap = await getDocs(q);
    if (snap.empty) {
      return DEFAULT_PRODUCTS;
    }

    const defaultById = new Map(DEFAULT_PRODUCTS.map((p) => [p.id, p]));
    const defaultBySlug = new Map(DEFAULT_PRODUCTS.map((p) => [p.slug, p]));

    const firestoreItems: Product[] = snap.docs.map((d) => {
      const raw = d.data() as Omit<Product, 'id'>;
      const seedMatch = defaultById.get(d.id) || defaultBySlug.get(raw.slug);
      return {
        id: d.id,
        ...raw,
        priceOptions: Array.isArray(raw.priceOptions)
          ? raw.priceOptions
          : seedMatch?.priceOptions,
        importantNote:
          raw.importantNote !== undefined ? raw.importantNote : seedMatch?.importantNote,
        sizeGuide: Array.isArray(raw.sizeGuide) ? raw.sizeGuide : seedMatch?.sizeGuide,
      };
    });

    const existingIds = new Set(firestoreItems.map((p) => p.id));
    const existingSlugs = new Set(firestoreItems.map((p) => p.slug));
    for (const seedProd of DEFAULT_PRODUCTS) {
      if (!existingIds.has(seedProd.id) && !existingSlugs.has(seedProd.slug)) {
        firestoreItems.push(seedProd);
      }
    }

    return firestoreItems;
  } catch (err) {
    if (!includeInactive) return DEFAULT_PRODUCTS;
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
}

// User Profile Upsert
export async function syncCustomerProfile(params: {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  address?: string;
}): Promise<void> {
  const ref = doc(db, 'users', params.uid);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        fullName: params.fullName.slice(0, 120),
        ...(params.phone ? { phone: params.phone.slice(0, 40) } : {}),
        ...(params.address ? { address: params.address.slice(0, 300) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: params.uid,
        fullName: params.fullName.slice(0, 120) || 'Customer',
        email: params.email.slice(0, 160),
        phone: (params.phone || '').slice(0, 40),
        address: (params.address || '').slice(0, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function syncRegisteredAccountOnSignIn(params: {
  uid: string;
  fullName: string;
  email: string;
}): Promise<boolean> {
  const uid = String(params.uid || '').trim();
  const email = String(params.email || '').trim().slice(0, 160);
  if (!uid || !email) return false;

  const ref = doc(db, 'users', uid);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return false;
    }
    const cleanName =
      String(params.fullName || '').trim().slice(0, 120) ||
      email.split('@')[0]?.slice(0, 120) ||
      'Customer';
    await setDoc(ref, {
      uid,
      fullName: cleanName,
      email,
      phone: '',
      address: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.warn('Unable to sync registered account on sign-in:', err);
    return false;
  }
}

export async function fetchCustomerProfile(uid: string): Promise<{
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  address?: string;
  fbFollowVerified?: boolean;
  fbProofUrl?: string;
  fbProofFileName?: string;
  fbProofMimeType?: string;
  fbVerifiedAt?: unknown;
} | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      return snap.data() as {
        uid: string;
        fullName: string;
        email: string;
        phone?: string;
        address?: string;
        fbFollowVerified?: boolean;
        fbProofUrl?: string;
        fbProofFileName?: string;
        fbProofMimeType?: string;
        fbVerifiedAt?: unknown;
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function markCustomerFbFollowVerified(params: {
  uid: string;
  fullName: string;
  email: string;
  file: UploadedFileMeta;
}): Promise<void> {
  const ref = doc(db, 'users', params.uid);
  const safeUrl = params.file.fileUrl.trim().slice(0, 500);
  if (!safeUrl.startsWith('/api/uploads/fbproof_')) return;
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const data = existing.data() as { fbFollowVerified?: boolean };
      if (data?.fbFollowVerified === true) {
        return;
      }
      await updateDoc(ref, {
        fbFollowVerified: true,
        fbProofUrl: safeUrl,
        fbProofFileName: params.file.fileName.trim().slice(0, 200),
        fbProofMimeType: params.file.mimeType.trim().slice(0, 120),
        fbVerifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: params.uid,
        fullName: params.fullName.trim().slice(0, 120) || 'Customer',
        email: params.email.trim().slice(0, 160),
        phone: '',
        address: '',
        fbFollowVerified: true,
        fbProofUrl: safeUrl,
        fbProofFileName: params.file.fileName.trim().slice(0, 200),
        fbProofMimeType: params.file.mimeType.trim().slice(0, 120),
        fbVerifiedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Unable to save one-time Facebook follow verification to profile:', err);
  }
}

export async function resetOwnAdminFbFollowTestFirestore(uid: string): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        fbFollowVerified: false,
        fbProofUrl: '',
        fbProofFileName: '',
        fbProofMimeType: '',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Unable to reset admin test follow verification:', err);
  }
}

// Create Order Atomically with Order Items, Order Tracking, Payment, and Uploaded Files
export async function createPrintOrder(params: {
  orderCode?: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  fulfillmentType: FulfillmentType;
  deliveryOption: DeliveryOption;
  deliveryAddress: string;
  orderNotes: string;
  paymentMethod: PaymentMethod;
  subtotal: number;
  customLayoutRequested?: boolean;
  designFee?: number;
  rushOrderRequested?: boolean;
  rushFee?: number;
  bulkDiscountAmount?: number;
  bulkDiscountPercent?: number;
  discountAmount?: number;
  promoCode?: string;
  promoRedemptionId?: string;
  fbFollowConfirmed?: boolean;
  fbProofFile?: UploadedFileMeta | null;
  deliveryFee: number;
  deliveryFeeConfirmed: boolean;
  totalAmount: number;
  items: CartItem[];
  generalFiles?: UploadedFileMeta[];
  receiptFile?: UploadedFileMeta | null;
}): Promise<{ orderId: string; orderCode: string; paymentId: string; txnRef: string }> {
  const orderRef = doc(collection(db, 'orders'));
  const orderId = orderRef.id;
  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  const orderCode =
    params.orderCode && params.orderCode.trim()
      ? params.orderCode.trim().toUpperCase().slice(0, 32)
      : `JM-2026-${randomDigits}${Date.now().toString().slice(-2)}`;
  const paymentRef = doc(collection(db, 'payments'));
  const paymentId = paymentRef.id;
  const txnRef = `JM-PAY-${orderCode}`;

  const contactVerifyHash = await computeContactHash(orderCode, params.customerPhone || params.customerEmail);

  const isOnlineManual =
    params.paymentMethod === 'ONLINE_GCASH' || params.paymentMethod === 'ONLINE_MARIBANK';

  // CRITICAL: Online payment receipts MUST create orders with PENDING VERIFICATION — never PAID!
  const initialOrderStatus: OrderStatus = isOnlineManual ? 'PENDING VERIFICATION' : 'PENDING';
  const initialPaymentStatus: PaymentStatus = isOnlineManual ? 'PENDING VERIFICATION' : 'UNPAID';

  const provider: PaymentRecord['provider'] =
    params.paymentMethod === 'ONLINE_GCASH'
      ? 'GCASH_MANUAL'
      : params.paymentMethod === 'ONLINE_MARIBANK'
        ? 'MARIBANK_MANUAL'
        : params.paymentMethod === 'STORE_PICKUP'
          ? 'STORE_PICKUP'
          : 'COD';

  const mode =
    params.paymentMethod === 'ONLINE_GCASH'
      ? 'gcash_manual'
      : params.paymentMethod === 'ONLINE_MARIBANK'
        ? 'maribank_manual'
        : params.paymentMethod === 'STORE_PICKUP'
          ? 'store_pickup'
          : 'cod';

  const initialNotification = isOnlineManual
    ? 'Receipt uploaded and awaiting admin verification.'
    : params.paymentMethod === 'STORE_PICKUP'
      ? 'Order received for Free Store Pickup at Sitio Dalongdong. Payment is due upon pickup.'
      : params.deliveryOption === 'JNT_EXPRESS'
        ? 'Order received. Shipping fee via J&T Express will be confirmed before finalization.'
        : 'Order received. Cash on Delivery payment remains pending until delivery or meet-up.';

  const batch = writeBatch(db);

  batch.set(orderRef, {
    orderCode,
    userId: params.userId,
    customerName: params.customerName.trim().slice(0, 120),
    customerPhone: params.customerPhone.trim().slice(0, 40),
    customerEmail: params.customerEmail.trim().slice(0, 160),
    fulfillmentType: params.fulfillmentType,
    deliveryOption: params.deliveryOption,
    deliveryAddress: params.deliveryAddress.trim().slice(0, 300),
    orderNotes: params.orderNotes.trim().slice(0, 600),
    paymentMethod: params.paymentMethod,
    paymentStatus: initialPaymentStatus,
    orderStatus: initialOrderStatus,
    subtotal: Number(params.subtotal),
    ...(params.customLayoutRequested ? { customLayoutRequested: true, layoutApprovalStatus: 'PENDING_APPROVAL' as LayoutApprovalStatus } : {}),
    ...(typeof params.designFee === 'number' && params.designFee > 0 ? { designFee: Number(params.designFee) } : {}),
    ...(params.rushOrderRequested ? { rushOrderRequested: true } : {}),
    ...(typeof params.rushFee === 'number' && params.rushFee > 0 ? { rushFee: Number(params.rushFee) } : {}),
    ...(typeof params.bulkDiscountAmount === 'number' && params.bulkDiscountAmount > 0
      ? { bulkDiscountAmount: Number(params.bulkDiscountAmount) }
      : {}),
    ...(typeof params.bulkDiscountPercent === 'number' && params.bulkDiscountPercent > 0
      ? { bulkDiscountPercent: Math.min(80, Number(params.bulkDiscountPercent)) }
      : {}),
    ...(typeof params.discountAmount === 'number' && params.discountAmount > 0
      ? { discountAmount: Number(params.discountAmount) }
      : {}),
    ...(params.promoCode ? { promoCode: params.promoCode.trim().toUpperCase().slice(0, 40) } : {}),
    ...(params.promoRedemptionId
      ? { promoRedemptionId: params.promoRedemptionId.trim().slice(0, 128) }
      : {}),
    ...(typeof params.fbFollowConfirmed === 'boolean'
      ? { fbFollowConfirmed: params.fbFollowConfirmed }
      : {}),
    ...(params.fbProofFile?.fileUrl
      ? {
          fbProofUrl: params.fbProofFile.fileUrl.slice(0, 500),
          fbProofFileName: params.fbProofFile.fileName.slice(0, 200),
          fbProofMimeType: params.fbProofFile.mimeType.slice(0, 120),
        }
      : {}),
    deliveryFee: Number(params.deliveryFee),
    deliveryFeeConfirmed: Boolean(params.deliveryFeeConfirmed),
    totalAmount: Number(params.totalAmount),
    itemCount: params.items.reduce((sum, i) => sum + i.quantity, 0),
    ...(params.generalFiles && params.generalFiles.length > 0
      ? {
          generalFiles: params.generalFiles.slice(0, 10).map((f) => ({
            fileName: f.fileName.slice(0, 200),
            fileUrl: f.fileUrl.slice(0, 500),
            mimeType: (f.mimeType || 'application/octet-stream').slice(0, 120),
            fileSize: Number(f.fileSize || 0),
          })),
        }
      : {}),
    ...(params.receiptFile
      ? {
          receiptUrl: params.receiptFile.fileUrl.slice(0, 500),
          receiptFileName: params.receiptFile.fileName.slice(0, 200),
          receiptMimeType: params.receiptFile.mimeType.slice(0, 120),
        }
      : {}),
    customerNotification: initialNotification.slice(0, 400),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (params.generalFiles && params.generalFiles.length > 0) {
    for (const gf of params.generalFiles.slice(0, 10)) {
      const gfRef = doc(collection(db, 'uploaded_files'));
      batch.set(gfRef, {
        orderId,
        orderCode,
        userId: params.userId,
        fileName: gf.fileName.slice(0, 200),
        storedName: gf.storedName.slice(0, 200),
        fileUrl: gf.fileUrl.slice(0, 500),
        mimeType: gf.mimeType.slice(0, 120),
        fileSize: gf.fileSize,
        createdAt: serverTimestamp(),
      });
    }
  }

  if (params.receiptFile) {
    const receiptUploadRef = doc(collection(db, 'uploaded_files'));
    batch.set(receiptUploadRef, {
      orderId,
      orderCode,
      userId: params.userId,
      fileName: params.receiptFile.fileName.slice(0, 200),
      storedName: params.receiptFile.storedName.slice(0, 200),
      fileUrl: params.receiptFile.fileUrl.slice(0, 500),
      mimeType: params.receiptFile.mimeType.slice(0, 120),
      fileSize: params.receiptFile.fileSize,
      createdAt: serverTimestamp(),
    });
  }

  for (const item of params.items) {
    const itemRef = doc(collection(db, 'orders', orderId, 'order_items'));
    const allItemFiles: UploadedFileMeta[] =
      item.uploadedFiles && item.uploadedFiles.length > 0
        ? item.uploadedFiles.slice(0, 10)
        : item.uploadedFile
          ? [item.uploadedFile]
          : [];

    const savedFileMetas: OrderItemFileMeta[] = [];
    for (const uf of allItemFiles) {
      const ufRef = doc(collection(db, 'uploaded_files'));
      batch.set(ufRef, {
        orderId,
        orderCode,
        userId: params.userId,
        fileName: uf.fileName.slice(0, 200),
        storedName: uf.storedName.slice(0, 200),
        fileUrl: uf.fileUrl.slice(0, 500),
        mimeType: uf.mimeType.slice(0, 120),
        fileSize: uf.fileSize,
        createdAt: serverTimestamp(),
      });
      savedFileMetas.push({
        fileId: ufRef.id,
        fileName: uf.fileName.slice(0, 200),
        fileUrl: uf.fileUrl.slice(0, 500),
        mimeType: (uf.mimeType || 'application/octet-stream').slice(0, 120),
        fileSize: Number(uf.fileSize || 0),
      });
    }

    const firstFile = savedFileMetas[0];

    batch.set(itemRef, {
      orderId,
      userId: params.userId,
      productId: item.product.id,
      productName: item.product.name.slice(0, 120),
      categoryName: item.product.categoryName.slice(0, 80),
      unitPrice: Number(item.product.basePrice),
      quantity: Number(item.quantity),
      lineTotal: Number(item.product.basePrice * item.quantity),
      specifications: (item.specifications || '').slice(0, 500),
      ...(firstFile?.fileId ? { fileId: firstFile.fileId } : {}),
      ...(firstFile?.fileName ? { fileName: firstFile.fileName } : {}),
      ...(firstFile?.fileUrl ? { fileUrl: firstFile.fileUrl } : {}),
      ...(savedFileMetas.length > 0 ? { files: savedFileMetas } : {}),
    });
  }

  batch.set(doc(db, 'order_tracking', orderCode), {
    orderCode,
    orderId,
    userId: params.userId,
    status: initialOrderStatus,
    paymentStatus: initialPaymentStatus,
    paymentMethod: params.paymentMethod,
    fulfillmentType: params.fulfillmentType,
    deliveryOption: params.deliveryOption,
    subtotal: Number(params.subtotal),
    ...(typeof params.discountAmount === 'number' && params.discountAmount > 0
      ? { discountAmount: Number(params.discountAmount) }
      : {}),
    ...(params.promoCode ? { promoCode: params.promoCode.trim().toUpperCase().slice(0, 40) } : {}),
    deliveryFee: Number(params.deliveryFee),
    totalAmount: Number(params.totalAmount),
    itemCount: params.items.reduce((sum, i) => sum + i.quantity, 0),
    customerNotification: initialNotification.slice(0, 400),
    contactVerifyHash,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(paymentRef, {
    orderId,
    orderCode,
    userId: params.userId,
    customerName: params.customerName.trim().slice(0, 120),
    txnRef,
    provider,
    amount: Number(params.totalAmount),
    status: initialPaymentStatus,
    deliveryOption: params.deliveryOption,
    ...(params.receiptFile
      ? {
          receiptUrl: params.receiptFile.fileUrl.slice(0, 500),
          receiptFileName: params.receiptFile.fileName.slice(0, 200),
          receiptMimeType: params.receiptFile.mimeType.slice(0, 120),
        }
      : {}),
    webhookVerified: false,
    mode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { orderId, orderCode, paymentId, txnRef };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'orders');
  }
}

// Customer Receipt Re-upload (if rejected or unpaid)
export async function resubmitPaymentReceipt(params: {
  orderId: string;
  orderCode: string;
  userId: string;
  receiptFile: UploadedFileMeta;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', params.orderId), {
      receiptUrl: params.receiptFile.fileUrl.slice(0, 500),
      receiptFileName: params.receiptFile.fileName.slice(0, 200),
      receiptMimeType: params.receiptFile.mimeType.slice(0, 120),
      paymentStatus: 'PENDING VERIFICATION',
      orderStatus: 'PENDING VERIFICATION',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'order_tracking', params.orderCode), {
      status: 'PENDING VERIFICATION',
      paymentStatus: 'PENDING VERIFICATION',
      updatedAt: serverTimestamp(),
    });

    const pQuery = query(
      collection(db, 'payments'),
      where('userId', '==', params.userId),
      where('orderCode', '==', params.orderCode),
      limit(5),
    );
    const pSnap = await getDocs(pQuery);
    pSnap.docs.forEach((pDoc) => {
      batch.update(pDoc.ref, {
        receiptUrl: params.receiptFile.fileUrl.slice(0, 500),
        receiptFileName: params.receiptFile.fileName.slice(0, 200),
        receiptMimeType: params.receiptFile.mimeType.slice(0, 120),
        status: 'PENDING VERIFICATION',
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.orderId}`);
  }
}

export async function lookupOrderTracking(
  orderCode: string,
  contactInput: string,
): Promise<{ found: boolean; authorized: boolean; tracking?: OrderTrackingRecord }> {
  const cleanCode = orderCode.trim().toUpperCase();
  if (!cleanCode || !/^[a-zA-Z0-9_-]+$/.test(cleanCode)) {
    return { found: false, authorized: false };
  }

  try {
    const snap = await getDoc(doc(db, 'order_tracking', cleanCode));
    if (!snap.exists()) {
      return { found: false, authorized: false };
    }
    const tracking = snap.data() as OrderTrackingRecord;
    const candidateHash = await computeContactHash(cleanCode, contactInput);
    if (candidateHash !== tracking.contactVerifyHash) {
      return { found: true, authorized: false };
    }
    return { found: true, authorized: true, tracking };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `order_tracking/${cleanCode}`);
  }
}

export async function fetchCustomerOrders(userId: string): Promise<OrderRecord[]> {
  try {
    const q = query(
      collection(db, 'orders'),
      where('userId', '==', userId),
      limit(50),
    );
    const snap = await getDocs(q);
    const orders = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }));
    return orders.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'orders');
  }
}

export function subscribeToCustomerOrders(
  userId: string,
  onUpdate: (orders: OrderRecord[], changedOrders: OrderRecord[], isInitial: boolean) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  let isInitial = true;
  const q = query(
    collection(db, 'orders'),
    where('userId', '==', userId),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
        .sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));

      const changedOrders: OrderRecord[] = [];
      if (!isInitial) {
        for (const change of snap.docChanges()) {
          if (change.type === 'modified' || change.type === 'added') {
            changedOrders.push({
              id: change.doc.id,
              ...(change.doc.data() as Omit<OrderRecord, 'id'>),
            });
          }
        }
      }
      onUpdate(orders, changedOrders, isInitial);
      isInitial = false;
    },
    (err) => {
      if (onError) onError(err);
      else console.error('Customer orders listener error:', err);
    },
  );
}

export async function fetchOrderItems(orderId: string): Promise<OrderItemRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'orders', orderId, 'order_items'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderItemRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `orders/${orderId}/order_items`);
  }
}

// Admin & Staff RBAC Functions
export interface ResolvedAdminAccess {
  allowed: boolean;
  isOwner: boolean;
  role: 'OWNER' | 'ADMIN' | 'STAFF' | null;
  permissions: string[];
  staffName?: string;
}

export async function getCurrentStaffAccess(
  uid: string,
  email: string | null | undefined,
): Promise<ResolvedAdminAccess> {
  const lowerEmail = email?.trim().toLowerCase() || '';
  if (lowerEmail === 'mjay63510@gmail.com' || lowerEmail === 'insidebukidnon08@gmail.com') {
    return { allowed: true, isOwner: true, role: 'OWNER', permissions: ['*'] };
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', uid));
    if (adminSnap.exists()) {
      const data = adminSnap.data() as { role?: 'OWNER' | 'ADMIN' | 'STAFF'; name?: string };
      return {
        allowed: true,
        isOwner: data.role === 'OWNER' || data.role === 'ADMIN',
        role: data.role || 'ADMIN',
        permissions: ['*'],
        staffName: data.name,
      };
    }
  } catch {
    // continue to check staff_accounts
  }

  if (lowerEmail) {
    try {
      const staffSnap = await getDoc(doc(db, 'staff_accounts', lowerEmail));
      if (staffSnap.exists()) {
        const staff = staffSnap.data() as Omit<StaffAccount, 'id'>;
        if (staff.active) {
          return {
            allowed: true,
            isOwner: false,
            role: staff.role || 'STAFF',
            permissions: Array.isArray(staff.permissions) ? staff.permissions : [],
            staffName: staff.name,
          };
        }
      }
    } catch {
      // not a staff member
    }
  }

  return { allowed: false, isOwner: false, role: null, permissions: [] };
}

export async function checkIsAdminRecord(uid: string, email: string | null | undefined): Promise<boolean> {
  const access = await getCurrentStaffAccess(uid, email);
  return access.allowed;
}

export async function seedCatalogToFirestore(): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const cat of DEFAULT_CATEGORIES) {
      batch.set(doc(db, 'categories', cat.id), {
        name: cat.name,
        slug: cat.slug,
        description: cat.description || '',
        sortOrder: cat.sortOrder,
        active: cat.active,
      });
    }
    for (const prod of DEFAULT_PRODUCTS) {
      batch.set(doc(db, 'products', prod.id), {
        name: prod.name,
        slug: prod.slug,
        categoryId: prod.categoryId,
        categoryName: prod.categoryName,
        description: prod.description,
        basePrice: prod.basePrice,
        unitLabel: prod.unitLabel,
        imageUrl: prod.imageUrl || '',
        turnaround: prod.turnaround || '',
        specHint: prod.specHint || '',
        importantNote: (prod.importantNote || '').slice(0, 400),
        priceOptions: (prod.priceOptions || []).slice(0, 50),
        sizeGuide: (prod.sizeGuide || []).slice(0, 30),
        popular: prod.popular,
        active: prod.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'business_settings', 'public'), {
      ...DEFAULT_BUSINESS_SETTINGS,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'products');
  }
}

export async function fetchAllOrdersAdmin(): Promise<OrderRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'orders'), limit(200)));
    const orders = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }));
    return orders.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'orders');
  }
}

export function subscribeToAllOrdersAdmin(
  onUpdate: (orders: OrderRecord[], addedOrders: OrderRecord[], isInitial: boolean) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  let isInitial = true;
  const q = query(collection(db, 'orders'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
        .sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));

      const addedOrders: OrderRecord[] = [];
      if (!isInitial) {
        for (const change of snap.docChanges()) {
          if (change.type === 'added') {
            addedOrders.push({
              id: change.doc.id,
              ...(change.doc.data() as Omit<OrderRecord, 'id'>),
            });
          }
        }
      }
      onUpdate(orders, addedOrders, isInitial);
      isInitial = false;
    },
    (err) => {
      if (onError) onError(err);
      else console.error('Admin orders listener error:', err);
    },
  );
}

export async function fetchProofHistory(orderId: string): Promise<ProofHistoryEntry[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'orders', orderId, 'proof_history'), limit(50)),
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ProofHistoryEntry, 'id'>) }))
      .sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  } catch (err) {
    console.warn('Unable to load proof history:', err);
    return [];
  }
}

export async function uploadOrderDraftAdmin(params: {
  orderId: string;
  orderCode: string;
  orderUserId?: string;
  draftFile: UploadedFileMeta;
  layoutAdminNote?: string;
  actorName?: string;
  prevVersion?: number;
}): Promise<number> {
  const noteText = (params.layoutAdminNote || '').trim().slice(0, 400);
  const nextVersion = Math.max(1, Number(params.prevVersion || 0) + 1);
  const notification = `Digital proof v${nextVersion} is ready for review! Please preview, approve, or request revisions in My Orders before printing.`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', params.orderId), {
      draftUrl: params.draftFile.fileUrl.slice(0, 500),
      draftFileName: params.draftFile.fileName.slice(0, 200),
      draftMimeType: params.draftFile.mimeType.slice(0, 120),
      draftUploadedAt: serverTimestamp(),
      proofVersion: nextVersion,
      layoutApprovalStatus: 'PENDING_APPROVAL' as LayoutApprovalStatus,
      layoutAdminNote: noteText,
      layoutRevisionNote: '',
      customerNotification: notification,
      orderStatus: 'DESIGNING',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'order_tracking', params.orderCode), {
      status: 'DESIGNING',
      customerNotification: notification,
      updatedAt: serverTimestamp(),
    });
    const historyRef = doc(collection(db, 'orders', params.orderId, 'proof_history'));
    batch.set(historyRef, {
      orderId: params.orderId,
      userId: params.orderUserId || 'admin',
      action: 'DRAFT_UPLOADED',
      actorRole: 'ADMIN',
      actorName: (params.actorName || "JM's Studio").slice(0, 160),
      note: noteText,
      draftUrl: params.draftFile.fileUrl.slice(0, 500),
      draftFileName: params.draftFile.fileName.slice(0, 200),
      version: nextVersion,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return nextVersion;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.orderId}`);
  }
}

export async function applyCustomOrderPricingAdmin(params: {
  orderId: string;
  orderCode: string;
  customTotal: number;
  reason: string;
  adminEmail: string;
}): Promise<void> {
  const safeTotal = Math.max(0, Number(params.customTotal || 0));
  const cleanReason = params.reason.trim().slice(0, 300);
  const notification = `Custom price confirmed at ₱${safeTotal.toFixed(2)}${cleanReason ? ` (${cleanReason})` : ''}. You may now proceed with payment.`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', params.orderId), {
      customPriceOverride: safeTotal,
      customPriceReason: cleanReason,
      customPriceAdjustedBy: params.adminEmail.slice(0, 160),
      customPriceAdjustedAt: serverTimestamp(),
      totalAmount: safeTotal,
      customerNotification: notification.slice(0, 400),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'order_tracking', params.orderCode), {
      totalAmount: safeTotal,
      customerNotification: notification.slice(0, 400),
      updatedAt: serverTimestamp(),
    });
    const pQuery = query(
      collection(db, 'payments'),
      where('orderCode', '==', params.orderCode),
      limit(5),
    );
    const pSnap = await getDocs(pQuery);
    pSnap.docs.forEach((pDoc) => {
      batch.update(pDoc.ref, {
        amount: safeTotal,
        adminNote: cleanReason || 'Custom price quote applied.',
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.orderId}`);
  }
}

export async function updateConfirmedPickupDateAdmin(params: {
  orderId: string;
  confirmedPickupDate: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', params.orderId), {
      confirmedPickupDate: params.confirmedPickupDate.trim().slice(0, 32),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.orderId}`);
  }
}

export async function respondToLayoutDraft(params: {
  orderId: string;
  decision: 'APPROVED' | 'CHANGES_REQUESTED';
  revisionNote?: string;
  userId?: string;
  actorName?: string;
  version?: number;
  draftUrl?: string;
  draftFileName?: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    const cleanNote = params.decision === 'CHANGES_REQUESTED' ? (params.revisionNote || '').trim().slice(0, 600) : '';
    batch.update(doc(db, 'orders', params.orderId), {
      layoutApprovalStatus: params.decision,
      layoutRevisionNote: cleanNote,
      layoutRespondedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (params.userId) {
      const historyRef = doc(collection(db, 'orders', params.orderId, 'proof_history'));
      batch.set(historyRef, {
        orderId: params.orderId,
        userId: params.userId,
        action: params.decision,
        actorRole: 'CUSTOMER',
        actorName: (params.actorName || 'Customer').slice(0, 160),
        note: cleanNote,
        ...(params.draftUrl ? { draftUrl: params.draftUrl.slice(0, 500) } : {}),
        ...(params.draftFileName ? { draftFileName: params.draftFileName.slice(0, 200) } : {}),
        version: Math.max(1, Number(params.version || 1)),
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.orderId}`);
  }
}

export async function approveOrderPaymentAdmin(params: {
  orderId: string;
  orderCode: string;
  userId: string;
  adminEmail: string;
  note?: string;
}): Promise<void> {
  const noteText = (params.note || 'Payment receipt verified and approved by admin.').trim().slice(0, 400);
  const notification = 'Payment Approved! Your order has moved to PAYMENT CONFIRMED.';
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', params.orderId), {
      paymentStatus: 'PAID',
      orderStatus: 'PAYMENT CONFIRMED',
      paymentVerifiedNote: noteText,
      customerNotification: notification,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'order_tracking', params.orderCode), {
      paymentStatus: 'PAID',
      status: 'PAYMENT CONFIRMED',
      paymentVerifiedNote: noteText,
      customerNotification: notification,
      updatedAt: serverTimestamp(),
    });

    const pQuery = query(
      collection(db, 'payments'),
      where('orderCode', '==', params.orderCode),
      limit(5),
    );
    const pSnap = await getDocs(pQuery);
    pSnap.docs.forEach((pDoc) => {
      batch.update(pDoc.ref, {
        status: 'PAID',
        adminNote: noteText,
        verifiedBy: params.adminEmail.slice(0, 160),
        paidAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.orderId}`);
  }
}

export async function rejectOrderPaymentAdmin(params: {
  orderId: string;
  orderCode: string;
  userId: string;
  adminEmail: string;
  reason: string;
}): Promise<void> {
  const reasonText = (params.reason || 'Receipt could not be verified. Please upload a clear receipt or contact us on Messenger.').trim().slice(0, 400);
  const notification = `Payment Rejected: ${reasonText}`.slice(0, 400);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', params.orderId), {
      paymentStatus: 'REJECTED',
      orderStatus: 'PENDING',
      paymentVerifiedNote: reasonText,
      customerNotification: notification,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'order_tracking', params.orderCode), {
      paymentStatus: 'REJECTED',
      status: 'PENDING',
      paymentVerifiedNote: reasonText,
      customerNotification: notification,
      updatedAt: serverTimestamp(),
    });

    const pQuery = query(
      collection(db, 'payments'),
      where('orderCode', '==', params.orderCode),
      limit(5),
    );
    const pSnap = await getDocs(pQuery);
    pSnap.docs.forEach((pDoc) => {
      batch.update(pDoc.ref, {
        status: 'REJECTED',
        adminNote: reasonText,
        verifiedBy: params.adminEmail.slice(0, 160),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.orderId}`);
  }
}

export async function confirmCodPaymentAdmin(params: {
  orderId: string;
  orderCode: string;
  adminEmail: string;
}): Promise<void> {
  const noteText = 'Cash payment collected and confirmed upon delivery/pickup.';
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', params.orderId), {
      paymentStatus: 'PAID',
      paymentVerifiedNote: noteText,
      customerNotification: noteText,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'order_tracking', params.orderCode), {
      paymentStatus: 'PAID',
      paymentVerifiedNote: noteText,
      customerNotification: noteText,
      updatedAt: serverTimestamp(),
    });

    const pQuery = query(
      collection(db, 'payments'),
      where('orderCode', '==', params.orderCode),
      limit(5),
    );
    const pSnap = await getDocs(pQuery);
    pSnap.docs.forEach((pDoc) => {
      batch.update(pDoc.ref, {
        status: 'PAID',
        adminNote: noteText,
        verifiedBy: params.adminEmail.slice(0, 160),
        paidAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.orderId}`);
  }
}

export async function updateOrderStatusAdmin(params: {
  orderId: string;
  orderCode: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  deliveryFee?: number;
  totalAmount?: number;
  deliveryFeeConfirmed?: boolean;
  customerNotification?: string;
  confirmedPickupDate?: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    const orderUpdates: Record<string, unknown> = {
      orderStatus: params.orderStatus,
      paymentStatus: params.paymentStatus,
      updatedAt: serverTimestamp(),
    };
    const trackingUpdates: Record<string, unknown> = {
      status: params.orderStatus,
      paymentStatus: params.paymentStatus,
      updatedAt: serverTimestamp(),
    };

    if (typeof params.deliveryFee === 'number' && Number.isFinite(params.deliveryFee)) {
      orderUpdates.deliveryFee = Number(params.deliveryFee);
    }
    if (typeof params.totalAmount === 'number' && Number.isFinite(params.totalAmount)) {
      orderUpdates.totalAmount = Number(params.totalAmount);
      trackingUpdates.totalAmount = Number(params.totalAmount);
    }
    if (typeof params.deliveryFeeConfirmed === 'boolean') {
      orderUpdates.deliveryFeeConfirmed = params.deliveryFeeConfirmed;
    }
    if (typeof params.confirmedPickupDate === 'string') {
      orderUpdates.confirmedPickupDate = params.confirmedPickupDate.trim().slice(0, 32);
    }
    if (typeof params.customerNotification === 'string' && params.customerNotification.trim()) {
      const cleanNote = params.customerNotification.trim().slice(0, 400);
      orderUpdates.customerNotification = cleanNote;
      trackingUpdates.customerNotification = cleanNote;
    }

    batch.update(doc(db, 'orders', params.orderId), orderUpdates);
    batch.update(doc(db, 'order_tracking', params.orderCode), trackingUpdates);

    const pQuery = query(
      collection(db, 'payments'),
      where('orderCode', '==', params.orderCode),
      limit(5),
    );
    const pSnap = await getDocs(pQuery);
    pSnap.docs.forEach((pDoc) => {
      const payUpdates: Record<string, unknown> = {
        status: params.paymentStatus,
        updatedAt: serverTimestamp(),
      };
      if (typeof params.totalAmount === 'number' && Number.isFinite(params.totalAmount)) {
        payUpdates.amount = Number(params.totalAmount);
      }
      if (params.paymentStatus === 'PAID') {
        payUpdates.paidAt = serverTimestamp();
      }
      batch.update(pDoc.ref, payUpdates);
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${params.orderId}`);
  }
}

export async function saveProductAdmin(product: Omit<Product, 'id'> & { id?: string }): Promise<string> {
  const hasId = Boolean(product.id && product.id.trim());
  const ref = hasId ? doc(db, 'products', product.id!.trim()) : doc(collection(db, 'products'));
  const cleanSlug =
    (product.slug || '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '') ||
    product.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
    'service';

  const cleanPriceOptions = Array.isArray(product.priceOptions)
    ? product.priceOptions
        .slice(0, 50)
        .filter((opt) => opt && String(opt.label || '').trim().length > 0)
        .map((opt, idx) => ({
          id: String(opt.id || `opt-${idx}-${Date.now()}`).slice(0, 80),
          group: String(opt.group || 'Standard Rates').trim().slice(0, 80),
          label: String(opt.label || '').trim().slice(0, 120),
          price: Math.max(0, Number(opt.price || 0)),
          unitLabel: String(opt.unitLabel || product.unitLabel || 'per page').trim().slice(0, 40),
        }))
    : [];

  const cleanSizeGuide = Array.isArray(product.sizeGuide)
    ? product.sizeGuide
        .slice(0, 30)
        .map((s) => String(s || '').trim().slice(0, 120))
        .filter(Boolean)
    : [];

  const sanitizeStrList = (arr?: string[]) =>
    Array.isArray(arr)
      ? arr.slice(0, 20).map((s) => String(s || '').trim().slice(0, 60)).filter(Boolean)
      : [];

  const payloadBase = {
    name: product.name.trim().slice(0, 120),
    slug: cleanSlug.slice(0, 120),
    categoryId: product.categoryId.slice(0, 128),
    categoryName: product.categoryName.slice(0, 80),
    description: product.description.trim().slice(0, 600),
    basePrice: Math.max(0, Number(product.basePrice || 0)),
    unitLabel: (product.unitLabel.trim() || 'per piece').slice(0, 40),
    imageUrl: (product.imageUrl || '').trim().slice(0, 500),
    turnaround: (product.turnaround || '').trim().slice(0, 80),
    specHint: (product.specHint || '').trim().slice(0, 200),
    importantNote: (product.importantNote || '').trim().slice(0, 400),
    priceOptions: cleanPriceOptions,
    sizeGuide: cleanSizeGuide,
    minOrderQty: Math.max(1, Math.min(100000, Math.floor(Number(product.minOrderQty || 1)))),
    paperTypes: sanitizeStrList(product.paperTypes),
    materials: sanitizeStrList(product.materials),
    sizes: sanitizeStrList(product.sizes),
    thicknessOptions: sanitizeStrList(product.thicknessOptions),
    finishingOptions: sanitizeStrList(product.finishingOptions),
    colorOptions: sanitizeStrList(product.colorOptions),
    popular: Boolean(product.popular),
    active: Boolean(product.active),
  };

  try {
    const existingSnap = hasId ? await getDoc(ref) : null;
    if (existingSnap && existingSnap.exists()) {
      await updateDoc(ref, {
        ...payloadBase,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payloadBase,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${ref.id}`);
  }
}

export async function deleteProductAdmin(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
  }
}

export async function saveCategoryAdmin(cat: Omit<Category, 'id'> & { id?: string }): Promise<string> {
  const isNew = !cat.id;
  const ref = isNew ? doc(collection(db, 'categories')) : doc(db, 'categories', cat.id!);
  const cleanSlug =
    cat.slug ||
    cat.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
    'category';

  try {
    await setDoc(ref, {
      name: cat.name.trim(),
      slug: cleanSlug,
      description: (cat.description || '').trim(),
      sortOrder: Number(cat.sortOrder || 0),
      active: Boolean(cat.active),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${ref.id}`);
  }
}

export async function deleteCategoryAdmin(categoryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function fetchAllPaymentsAdmin(): Promise<PaymentRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'payments'), limit(200)));
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }));
    return items.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'payments');
  }
}

export async function fetchAllCustomersAdmin(): Promise<CustomerProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(200)));
    const users = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomerProfile, 'id'>) }));
    return users.sort((a, b) => (toDateObj(b.createdAt)?.getTime() || 0) - (toDateObj(a.createdAt)?.getTime() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function fetchRegisteredUsersCountAdmin(): Promise<number> {
  try {
    const countSnap = await getCountFromServer(collection(db, 'users'));
    return countSnap.data().count;
  } catch (err) {
    try {
      const snap = await getDocs(collection(db, 'users'));
      return snap.size;
    } catch {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  }
}

export async function saveBusinessSettingsAdmin(settings: BusinessSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'business_settings', 'public'), {
      businessName: settings.businessName.trim(),
      tagline: (settings.tagline || '').trim(),
      logoUrl:
        (settings.logoUrl || '').trim() === LEGACY_BUSINESS_LOGO_URL || !(settings.logoUrl || '').trim()
          ? BUSINESS_LOGO_URL
          : (settings.logoUrl || '').trim(),
      contactNumber: settings.contactNumber.trim(),
      email: (settings.email || '').trim(),
      facebookPage: (settings.facebookPage || '').trim(),
      businessAddress: settings.businessAddress.trim(),
      businessHours: (settings.businessHours || '').trim(),
      pickupEnabled: Boolean(settings.pickupEnabled),
      pickupLocation: (settings.pickupLocation || 'SITIO DALONGDONG').trim().slice(0, 200),
      pickupMapUrl: (
        settings.pickupMapUrl ||
        'https://www.google.com/maps/search/?api=1&query=Sitio+Dalongdong+Talakag+Bukidnon'
      )
        .trim()
        .slice(0, 500),
      deliveryEnabled: Boolean(settings.deliveryEnabled),
      deliveryFee: Number(settings.localDeliveryFee ?? settings.deliveryFee ?? 100),
      dominorogFee: Number(settings.dominorogFee ?? 10),
      bacusanonFee: Number(settings.bacusanonFee ?? 20),
      localDeliveryFee: Number(settings.localDeliveryFee ?? 100),
      meetupEnabled: settings.meetupEnabled !== false,
      jntEnabled: settings.jntEnabled !== false,
      freeDeliveryThreshold: Number(settings.freeDeliveryThreshold || 0),
      designFeeEnabled: settings.designFeeEnabled !== false,
      designFeeAmount: Math.max(0, Number(settings.designFeeAmount ?? 150)),
      designFeeLabel: (settings.designFeeLabel || "Custom layout & graphic design by JM's Studio")
        .trim()
        .slice(0, 200),
      rushOrderEnabled: settings.rushOrderEnabled !== false,
      rushOrderFee: Math.max(0, Number(settings.rushOrderFee ?? 100)),
      rushOrderNote: (settings.rushOrderNote || 'Priority same-day / next-in-line processing')
        .trim()
        .slice(0, 200),
      bulkDiscountEnabled: settings.bulkDiscountEnabled !== false,
      bulkDiscountTiers: Array.isArray(settings.bulkDiscountTiers)
        ? settings.bulkDiscountTiers
            .slice(0, 10)
            .filter((t) => Number(t.minQty) > 0 && Number(t.discountPercent) > 0)
            .map((t) => ({
              minQty: Math.max(1, Math.floor(Number(t.minQty))),
              discountPercent: Math.min(80, Math.max(1, Number(t.discountPercent))),
            }))
            .sort((a, b) => a.minQty - b.minQty)
        : [],
      gcashEnabled: Boolean(settings.gcashEnabled),
      gcashNumber: (settings.gcashNumber || '09554251199').trim().slice(0, 40),
      gcashAccountName: (settings.gcashAccountName || 'E*****E C.').trim().slice(0, 120),
      maribankEnabled: settings.maribankEnabled !== false,
      maribankNumber: (settings.maribankNumber || 'TO BE ADDED').trim().slice(0, 60),
      maribankAccountName: (settings.maribankAccountName || 'TO BE ADDED').trim().slice(0, 120),
      messengerName: (settings.messengerName || 'MATT CATALAN').trim().slice(0, 120),
      messengerUrl: (settings.messengerUrl || 'https://m.me/').trim().slice(0, 300),
      codEnabled: Boolean(settings.codEnabled),
      studioRatesEyebrow: (settings.studioRatesEyebrow || 'Official Studio Rates').trim().slice(0, 80),
      studioRatesTitle: (
        settings.studioRatesTitle || 'Printing, Photocopy, Scan & Lamination Pricelist'
      )
        .trim()
        .slice(0, 160),
      studioRatesSubtitle: (
        settings.studioRatesSubtitle ||
        'Files must be ready to print. Additional charges apply for file editing and formatting.'
      )
        .trim()
        .slice(0, 400),
      studioRatesPdfUrl: (settings.studioRatesPdfUrl ?? '').trim().slice(0, 500),
      photoSizeGuide: Array.isArray(settings.photoSizeGuide)
        ? settings.photoSizeGuide
            .slice(0, 30)
            .map((entry) => String(entry || '').trim().slice(0, 120))
            .filter(Boolean)
        : [],
      seasonalTheme:
        settings.seasonalTheme === 'CHRISTMAS' ||
        settings.seasonalTheme === 'NEW_YEAR' ||
        settings.seasonalTheme === 'HOLIDAY'
          ? settings.seasonalTheme
          : 'NORMAL',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'business_settings/public');
  }
}

export async function saveExperienceSettingsAdmin(settings: BusinessSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'business_settings', 'experience'), {
      seasonalTheme:
        settings.seasonalTheme === 'CHRISTMAS' ||
        settings.seasonalTheme === 'NEW_YEAR' ||
        settings.seasonalTheme === 'HOLIDAY'
          ? settings.seasonalTheme
          : 'NORMAL',
      musicEnabled: settings.musicEnabled !== false,
      musicAutoPlay: settings.musicAutoPlay !== false,
      musicVolume: Math.min(100, Math.max(0, Math.round(Number(settings.musicVolume ?? 35)))),
      musicChristmasSource: settings.musicChristmasSource === 'URL' ? 'URL' : 'BUILTIN',
      musicChristmasTrackId: (settings.musicChristmasTrackId || 'christmas-jingle').trim().slice(0, 64),
      musicChristmasTitle: (settings.musicChristmasTitle || '').trim().slice(0, 120),
      musicChristmasUrl: (settings.musicChristmasUrl || '').trim().slice(0, 500),
      musicNewYearSource: settings.musicNewYearSource === 'URL' ? 'URL' : 'BUILTIN',
      musicNewYearTrackId: (settings.musicNewYearTrackId || 'newyear-auld').trim().slice(0, 64),
      musicNewYearTitle: (settings.musicNewYearTitle || '').trim().slice(0, 120),
      musicNewYearUrl: (settings.musicNewYearUrl || '').trim().slice(0, 500),
      musicHolidaySource: settings.musicHolidaySource === 'URL' ? 'URL' : 'BUILTIN',
      musicHolidayTrackId: (settings.musicHolidayTrackId || 'holiday-joy').trim().slice(0, 64),
      musicHolidayTitle: (settings.musicHolidayTitle || '').trim().slice(0, 120),
      musicHolidayUrl: (settings.musicHolidayUrl || '').trim().slice(0, 500),
      maintenanceMode: Boolean(settings.maintenanceMode),
      maintenanceTitle: (settings.maintenanceTitle || "We'll Be Right Back!").trim().slice(0, 120),
      maintenanceMessage: (
        settings.maintenanceMessage ||
        "JM's Layout and Printing Services is getting a little refresh to serve you even better. Thank you so much for your patience—we can't wait to print with you again!"
      )
        .trim()
        .slice(0, 500),
      maintenanceEta: (settings.maintenanceEta || '').trim().slice(0, 120),
      ownerHatMode:
        settings.ownerHatMode === 'BANDANA' ||
        settings.ownerHatMode === 'SANTA_HAT' ||
        settings.ownerHatMode === 'NEW_YEAR_CROWN' ||
        settings.ownerHatMode === 'PINK_BOW' ||
        settings.ownerHatMode === 'NATURAL'
          ? settings.ownerHatMode
          : 'AUTO',
      ownerHatNormal:
        settings.ownerHatNormal === 'SANTA_HAT' ||
        settings.ownerHatNormal === 'NEW_YEAR_CROWN' ||
        settings.ownerHatNormal === 'PINK_BOW' ||
        settings.ownerHatNormal === 'NATURAL'
          ? settings.ownerHatNormal
          : 'BANDANA',
      ownerHatChristmas:
        settings.ownerHatChristmas === 'BANDANA' ||
        settings.ownerHatChristmas === 'NEW_YEAR_CROWN' ||
        settings.ownerHatChristmas === 'PINK_BOW' ||
        settings.ownerHatChristmas === 'NATURAL'
          ? settings.ownerHatChristmas
          : 'SANTA_HAT',
      ownerHatNewYear:
        settings.ownerHatNewYear === 'BANDANA' ||
        settings.ownerHatNewYear === 'SANTA_HAT' ||
        settings.ownerHatNewYear === 'PINK_BOW' ||
        settings.ownerHatNewYear === 'NATURAL'
          ? settings.ownerHatNewYear
          : 'NEW_YEAR_CROWN',
      ownerHatHoliday:
        settings.ownerHatHoliday === 'BANDANA' ||
        settings.ownerHatHoliday === 'SANTA_HAT' ||
        settings.ownerHatHoliday === 'NEW_YEAR_CROWN' ||
        settings.ownerHatHoliday === 'NATURAL'
          ? settings.ownerHatHoliday
          : 'PINK_BOW',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'business_settings/experience');
  }
}

// Inventory Management CRUD
export async function fetchInventoryItemsAdmin(): Promise<InventoryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'inventory'), limit(200)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryItem, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'inventory');
  }
}

export async function saveInventoryItemAdmin(
  item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  const hasId = Boolean(item.id && item.id.trim());
  const ref = hasId ? doc(db, 'inventory', item.id!.trim()) : doc(collection(db, 'inventory'));
  const base = {
    name: item.name.trim().slice(0, 120),
    category: item.category,
    sku: (item.sku || '').trim().slice(0, 60),
    unit: (item.unit.trim() || 'pcs').slice(0, 40),
    quantity: Math.max(0, Number(item.quantity || 0)),
    lowStockThreshold: Math.max(0, Number(item.lowStockThreshold || 0)),
    unitCost: Math.max(0, Number(item.unitCost || 0)),
    supplier: (item.supplier || '').trim().slice(0, 120),
    notes: (item.notes || '').trim().slice(0, 300),
  };
  try {
    if (hasId) {
      await updateDoc(ref, { ...base, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...base, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `inventory/${ref.id}`);
  }
}

export async function adjustInventoryQuantityAdmin(itemId: string, nextQuantity: number): Promise<void> {
  try {
    await updateDoc(doc(db, 'inventory', itemId), {
      quantity: Math.max(0, Number(nextQuantity || 0)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `inventory/${itemId}`);
  }
}

export async function deleteInventoryItemAdmin(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'inventory', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `inventory/${itemId}`);
  }
}

// Employee / Staff Account RBAC CRUD
export async function fetchStaffAccountsAdmin(): Promise<StaffAccount[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staff_accounts'), limit(100)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StaffAccount, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staff_accounts');
  }
}

export async function saveStaffAccountAdmin(params: {
  email: string;
  name: string;
  role: 'ADMIN' | 'STAFF';
  permissions: string[];
  active: boolean;
  notes?: string;
  createdBy?: string;
}): Promise<string> {
  const emailKey = params.email.trim().toLowerCase().slice(0, 160);
  const ref = doc(db, 'staff_accounts', emailKey);
  const cleanPerms = Array.from(new Set(params.permissions.map((p) => p.trim()).filter(Boolean))).slice(0, 20);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        name: params.name.trim().slice(0, 120),
        role: params.role,
        permissions: cleanPerms,
        active: Boolean(params.active),
        notes: (params.notes || '').trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email: emailKey,
        name: params.name.trim().slice(0, 120),
        role: params.role,
        permissions: cleanPerms,
        active: Boolean(params.active),
        notes: (params.notes || '').trim().slice(0, 300),
        ...(params.createdBy ? { createdBy: params.createdBy.trim().slice(0, 160) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return emailKey;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staff_accounts/${emailKey}`);
  }
}

export async function deleteStaffAccountAdmin(staffEmail: string): Promise<void> {
  const key = staffEmail.trim().toLowerCase();
  try {
    await deleteDoc(doc(db, 'staff_accounts', key));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staff_accounts/${key}`);
  }
}

// ================================
// Promotions & Promo Redemptions (Firestore-backed — works on both dev & static/deployed hosts)
// ================================

function timestampToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function sanitizePromoCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);
}

export function isPromoExpiredIso(expiresAt: string): boolean {
  const ms = new Date(expiresAt).getTime();
  if (!Number.isFinite(ms)) return true;
  return Date.now() > ms;
}

export function toDateTimeLocalInputValue(raw: string | undefined): string {
  if (!raw) return '2026-12-30T23:59';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '2026-12-30T23:59';
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function parsePromoExpiresAtToIso(raw: string | undefined): string {
  const value = String(raw || '').trim();
  if (!value) throw new Error('Please choose an expiration date and time.');
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new Error('Invalid expiration date and time.');
  }
  return d.toISOString();
}

export function computePromoDiscountValues(params: {
  promo: Pick<PromotionAdminRecord, 'discountAmount' | 'maxDiscountAmount' | 'freeOrderUnder20'>;
  subtotal: number;
  deliveryFee: number;
}) {
  const subtotal = Math.max(0, Math.round(Number(params.subtotal || 0) * 100) / 100);
  const deliveryFee = Math.max(0, Math.round(Number(params.deliveryFee || 0) * 100) / 100);
  const discountBase = Math.max(0, Number(params.promo.discountAmount || 0));
  const maxCap = Number(params.promo.maxDiscountAmount || 0) > 0
    ? Number(params.promo.maxDiscountAmount)
    : discountBase;

  let rawDiscount = 0;
  if (params.promo.freeOrderUnder20 && subtotal >= 1 && subtotal <= 19) {
    rawDiscount = Math.min(subtotal, maxCap > 0 ? maxCap : subtotal);
  } else {
    rawDiscount = Math.min(discountBase, maxCap, subtotal);
  }

  const discountAmount = Math.max(0, Math.round(rawDiscount * 100) / 100);
  const discountedSubtotal = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
  const finalTotal = Math.max(0, Math.round((discountedSubtotal + deliveryFee) * 100) / 100);

  return { subtotal, discountAmount, discountedSubtotal, deliveryFee, finalTotal };
}

function mapPromoDoc(id: string, data: Record<string, unknown>): PromotionAdminRecord {
  const expiresAt = typeof data.expiresAt === 'string' ? data.expiresAt : '';
  return {
    id,
    name: String(data.name || ''),
    code: String(data.code || id),
    description: typeof data.description === 'string' ? data.description : '',
    discountAmount: Number(data.discountAmount ?? 0),
    minOrderAmount: Number(data.minOrderAmount ?? 0),
    maxDiscountAmount: Number(data.maxDiscountAmount ?? 0),
    freeOrderUnder20: data.freeOrderUnder20 !== false,
    oneTimePerCustomer: data.oneTimePerCustomer !== false,
    requiresFbFollow: data.requiresFbFollow !== false,
    active: data.active !== false,
    expiresAt,
    expired: isPromoExpiredIso(expiresAt),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapRedemptionDoc(id: string, data: Record<string, unknown>): PromoRedemptionAdminRecord {
  return {
    id,
    promoId: String(data.promoId || ''),
    promoCode: String(data.promoCode || ''),
    promoName: String(data.promoName || ''),
    userId: String(data.userId || ''),
    customerName: String(data.customerName || ''),
    customerEmail: String(data.customerEmail || ''),
    orderCode: String(data.orderCode || ''),
    subtotal: Number(data.subtotal ?? 0),
    discountAmount: Number(data.discountAmount ?? 0),
    deliveryFee: Number(data.deliveryFee ?? 0),
    finalTotal: Number(data.finalTotal ?? 0),
    fbFollowConfirmed: Boolean(data.fbFollowConfirmed),
    ...(data.fbProofUrl ? { fbProofUrl: String(data.fbProofUrl) } : {}),
    ...(data.fbProofFileName ? { fbProofFileName: String(data.fbProofFileName) } : {}),
    ...(data.fbProofMimeType ? { fbProofMimeType: String(data.fbProofMimeType) } : {}),
    fbVerificationStatus:
      data.fbVerificationStatus === 'VERIFIED' || data.fbVerificationStatus === 'REJECTED'
        ? data.fbVerificationStatus
        : 'PENDING',
    redeemedAt: timestampToIso(data.redeemedAt),
    ...(data.verifiedBy ? { verifiedBy: String(data.verifiedBy) } : {}),
    ...(data.verifiedAt ? { verifiedAt: timestampToIso(data.verifiedAt) } : {}),
    ...(data.adminNote ? { adminNote: String(data.adminNote) } : {}),
  };
}

export async function fetchPublicPromoBannerFirestore(): Promise<PublicPromoBannerInfo | null> {
  try {
    const snap = await getDoc(doc(db, 'public_promo_banner', 'active'));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    const expiresAt = typeof d.expiresAt === 'string' ? d.expiresAt : undefined;
    const expired = Boolean(d.expired) || (expiresAt ? isPromoExpiredIso(expiresAt) : false);
    return {
      available: Boolean(d.available) && !expired,
      active: Boolean(d.active),
      expired,
      ...(typeof d.id === 'string' ? { id: d.id } : {}),
      ...(typeof d.name === 'string' ? { name: d.name } : {}),
      ...(typeof d.description === 'string' ? { description: d.description } : {}),
      ...(typeof d.discountAmount === 'number' ? { discountAmount: d.discountAmount } : {}),
      ...(typeof d.minOrderAmount === 'number' ? { minOrderAmount: d.minOrderAmount } : {}),
      ...(typeof d.maxDiscountAmount === 'number' ? { maxDiscountAmount: d.maxDiscountAmount } : {}),
      ...(typeof d.freeOrderUnder20 === 'boolean' ? { freeOrderUnder20: d.freeOrderUnder20 } : {}),
      ...(typeof d.requiresFbFollow === 'boolean' ? { requiresFbFollow: d.requiresFbFollow } : {}),
      ...(expiresAt ? { expiresAt } : {}),
      message: String(d.message || ''),
    };
  } catch {
    return null;
  }
}

export async function syncPublicPromoBannerFirestore(
  knownPromos?: PromotionAdminRecord[],
): Promise<void> {
  let list = knownPromos;
  if (!list) {
    const snap = await getDocs(query(collection(db, 'promotions'), limit(100)));
    list = snap.docs.map((d) => mapPromoDoc(d.id, d.data() as Record<string, unknown>));
  }
  const activeValid = list
    .filter((p) => p.active && !isPromoExpiredIso(p.expiresAt))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  const chosen = activeValid[0];
  const bannerRef = doc(db, 'public_promo_banner', 'active');

  if (!chosen) {
    await setDoc(bannerRef, {
      available: false,
      active: false,
      expired: false,
      message: 'No active promotion right now.',
      updatedAt: serverTimestamp(),
    });
    return;
  }

  const expiryText = new Date(chosen.expiresAt).toLocaleDateString('en-PH', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  await setDoc(bannerRef, {
    available: true,
    active: true,
    expired: false,
    id: chosen.id.slice(0, 64),
    name: chosen.name.slice(0, 120),
    description: (chosen.description || '').slice(0, 400),
    discountAmount: Math.max(0, Number(chosen.discountAmount || 0)),
    minOrderAmount: Math.max(0, Number(chosen.minOrderAmount || 0)),
    maxDiscountAmount: Math.max(0, Number(chosen.maxDiscountAmount || 0)),
    freeOrderUnder20: Boolean(chosen.freeOrderUnder20),
    requiresFbFollow: Boolean(chosen.requiresFbFollow),
    expiresAt: chosen.expiresAt.slice(0, 64),
    message: `VALID UNTIL ${expiryText.toUpperCase()}!`.slice(0, 200),
    updatedAt: serverTimestamp(),
  });
}

export async function fetchPromosAdminFirestore(): Promise<{
  promotions: PromotionAdminRecord[];
  redemptions: PromoRedemptionAdminRecord[];
  stats: PromoStatsSummary;
}> {
  try {
    const [promoSnap, redemptionSnap] = await Promise.all([
      getDocs(query(collection(db, 'promotions'), limit(100))),
      getDocs(query(collection(db, 'promo_redemptions'), limit(200))),
    ]);

    const redemptions = redemptionSnap.docs
      .map((d) => mapRedemptionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.redeemedAt).getTime() - new Date(a.redeemedAt).getTime());

    const promotions = promoSnap.docs
      .map((d) => {
        const promo = mapPromoDoc(d.id, d.data() as Record<string, unknown>);
        const matched = redemptions.filter((r) => r.promoCode === promo.code);
        return {
          ...promo,
          usageCount: matched.length,
          totalDiscountGiven: Math.round(
            matched.reduce((sum, r) => sum + Number(r.discountAmount || 0), 0) * 100,
          ) / 100,
        };
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    const stats: PromoStatsSummary = {
      totalRedemptions: redemptions.length,
      totalDiscountsGiven:
        Math.round(redemptions.reduce((sum, r) => sum + Number(r.discountAmount || 0), 0) * 100) /
        100,
      activePromosCount: promotions.filter((p) => p.active && !p.expired).length,
      pendingFbVerificationCount: redemptions.filter((r) => r.fbVerificationStatus === 'PENDING')
        .length,
    };

    return { promotions, redemptions, stats };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'promotions');
  }
}

export async function savePromoAdminFirestore(params: {
  existingCodeId?: string;
  name: string;
  code: string;
  description?: string;
  discountAmount: number;
  minOrderAmount: number;
  maxDiscountAmount: number;
  freeOrderUnder20: boolean;
  oneTimePerCustomer: boolean;
  requiresFbFollow: boolean;
  active: boolean;
  expiresAt: string;
}): Promise<string> {
  const name = params.name.trim().slice(0, 120);
  const code = sanitizePromoCode(params.code);
  const description = (params.description || '').trim().slice(0, 400);
  const discountAmount = Number.isFinite(Number(params.discountAmount))
    ? Math.max(0, Math.min(100000, Number(params.discountAmount)))
    : 20;
  const minOrderAmount = Number.isFinite(Number(params.minOrderAmount))
    ? Math.max(0, Math.min(1000000, Number(params.minOrderAmount)))
    : 0;
  const maxDiscountAmount = Number.isFinite(Number(params.maxDiscountAmount))
    ? Math.max(0, Math.min(100000, Number(params.maxDiscountAmount)))
    : discountAmount;
  const expiresAtIso = parsePromoExpiresAtToIso(params.expiresAt);

  if (!name) throw new Error('Promo name is required.');
  if (code.length < 2) {
    throw new Error('Promo code must be at least 2 characters (letters, numbers, _ or -).');
  }

  const targetRef = doc(db, 'promotions', code);
  const existingCode = params.existingCodeId ? sanitizePromoCode(params.existingCodeId) : '';

  try {
    const isRename = Boolean(existingCode && existingCode !== code);
    const targetSnap = await getDoc(targetRef);

    if ((!existingCode || isRename) && targetSnap.exists()) {
      throw new Error(`Promo code "${code}" already exists.`);
    }

    const payload = {
      name,
      code,
      description,
      discountAmount,
      minOrderAmount,
      maxDiscountAmount,
      freeOrderUnder20: Boolean(params.freeOrderUnder20),
      oneTimePerCustomer: Boolean(params.oneTimePerCustomer),
      requiresFbFollow: Boolean(params.requiresFbFollow),
      active: Boolean(params.active),
      expiresAt: expiresAtIso,
    };

    if (existingCode && !isRename && targetSnap.exists()) {
      await updateDoc(targetRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else if (isRename) {
      const oldRef = doc(db, 'promotions', existingCode);
      const batch = writeBatch(db);
      batch.set(targetRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.delete(oldRef);
      await batch.commit();
    } else {
      await setDoc(targetRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await syncPublicPromoBannerFirestore().catch(() => {});
    return code;
  } catch (err) {
    if (err instanceof Error && (err.message.includes('already exists') || err.message.includes('required') || err.message.includes('must be') || err.message.includes('Invalid expiration'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `promotions/${code}`);
  }
}

export async function togglePromoActiveAdminFirestore(code: string, active: boolean): Promise<void> {
  const cleanCode = sanitizePromoCode(code);
  try {
    await updateDoc(doc(db, 'promotions', cleanCode), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
    await syncPublicPromoBannerFirestore().catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `promotions/${cleanCode}`);
  }
}

export async function deletePromoAdminFirestore(code: string): Promise<void> {
  const cleanCode = sanitizePromoCode(code);
  try {
    await deleteDoc(doc(db, 'promotions', cleanCode));
    await syncPublicPromoBannerFirestore().catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `promotions/${cleanCode}`);
  }
}

export async function verifyPromoRedemptionFbAdminFirestore(params: {
  redemptionId: string;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  adminEmail: string;
  adminNote?: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'promo_redemptions', params.redemptionId), {
      fbVerificationStatus: params.status,
      verifiedBy: params.adminEmail.slice(0, 160),
      verifiedAt: serverTimestamp(),
      ...(params.adminNote ? { adminNote: params.adminNote.trim().slice(0, 300) } : {}),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `promo_redemptions/${params.redemptionId}`);
  }
}

export async function validatePromoCodeFirestore(params: {
  code: string;
  userId: string;
  subtotal: number;
  deliveryFee: number;
  fbFollowConfirmed: boolean;
  fbProofUrl?: string;
}): Promise<PromoValidationResult> {
  const cleanCode = sanitizePromoCode(params.code);
  if (!cleanCode || cleanCode.length < 2) {
    return { valid: false, error: 'Please enter a valid promo code.' };
  }
  const snap = await getDoc(doc(db, 'promotions', cleanCode));
  if (!snap.exists()) {
    return { valid: false, error: 'Promo code not found. Please check our Facebook Page BIO.' };
  }
  const promo = mapPromoDoc(snap.id, snap.data() as Record<string, unknown>);
  if (!promo.active) {
    return { valid: false, error: 'This promo code is currently disabled.' };
  }
  if (promo.expired) {
    return { valid: false, expired: true, error: 'This promo code has already expired.' };
  }
  if (promo.requiresFbFollow && !params.fbFollowConfirmed) {
    return {
      valid: false,
      error: "Please visit and follow JM's Layout and Printing Services on Facebook before claiming the promo discount.",
    };
  }
  if (params.subtotal < promo.minOrderAmount) {
    return {
      valid: false,
      error: `Minimum order of ${formatPhp(promo.minOrderAmount)} is required for this promo.`,
    };
  }
  if (promo.oneTimePerCustomer) {
    const detId = `${promo.code}_${params.userId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    const existing = await getDoc(doc(db, 'promo_redemptions', detId));
    if (existing.exists()) {
      return { valid: false, error: 'You have already redeemed this promo code.' };
    }
  }

  const calc = computePromoDiscountValues({
    promo,
    subtotal: params.subtotal,
    deliveryFee: params.deliveryFee,
  });

  return {
    valid: true,
    promoId: promo.id,
    promoName: promo.name,
    promoCode: promo.code,
    expiresAt: promo.expiresAt,
    requiresFbFollow: promo.requiresFbFollow,
    freeOrderRuleApplied: promo.freeOrderUnder20 && calc.subtotal >= 1 && calc.subtotal <= 19,
    subtotal: calc.subtotal,
    discountAmount: calc.discountAmount,
    discountedSubtotal: calc.discountedSubtotal,
    deliveryFee: calc.deliveryFee,
    finalTotal: calc.finalTotal,
    message: `Promo applied! You saved ${formatPhp(calc.discountAmount)}.`,
  };
}

export async function redeemPromoCodeFirestore(params: {
  code: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  orderCode: string;
  subtotal: number;
  deliveryFee: number;
  fbFollowConfirmed: boolean;
  fbProofUrl?: string;
  fbProofFileName?: string;
  fbProofMimeType?: string;
}): Promise<{ redemptionId: string; discountAmount: number; finalTotal: number; promoCode: string }> {
  const check = await validatePromoCodeFirestore({
    code: params.code,
    userId: params.userId,
    subtotal: params.subtotal,
    deliveryFee: params.deliveryFee,
    fbFollowConfirmed: params.fbFollowConfirmed,
    fbProofUrl: params.fbProofUrl,
  });
  if (!check.valid || !check.promoCode) {
    throw new Error(check.error || 'Promo code is not valid.');
  }

  const promoSnap = await getDoc(doc(db, 'promotions', check.promoCode));
  const oneTime = promoSnap.exists() ? promoSnap.data().oneTimePerCustomer !== false : true;
  const redemptionId = oneTime
    ? `${check.promoCode}_${params.userId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128)
    : `rdm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const discountAmount = Number(check.discountAmount || 0);
  const finalTotal = Number(check.finalTotal || 0);
  const cleanProofUrl = String(params.fbProofUrl || '').trim().slice(0, 500);
  const cleanProofName = String(params.fbProofFileName || '').trim().slice(0, 200);
  const cleanProofMime = String(params.fbProofMimeType || '').trim().slice(0, 120);

  await setDoc(doc(db, 'promo_redemptions', redemptionId), {
    promoId: check.promoId || check.promoCode,
    promoCode: check.promoCode,
    promoName: (check.promoName || check.promoCode).slice(0, 120),
    userId: params.userId,
    customerName: params.customerName.trim().slice(0, 120),
    customerEmail: params.customerEmail.trim().slice(0, 160),
    orderCode: params.orderCode.trim().slice(0, 32),
    subtotal: Number(check.subtotal || 0),
    discountAmount,
    deliveryFee: Number(check.deliveryFee || 0),
    finalTotal,
    fbFollowConfirmed: Boolean(params.fbFollowConfirmed),
    ...(cleanProofUrl ? { fbProofUrl: cleanProofUrl } : {}),
    ...(cleanProofName ? { fbProofFileName: cleanProofName } : {}),
    ...(cleanProofMime ? { fbProofMimeType: cleanProofMime } : {}),
    fbVerificationStatus: 'PENDING',
    redeemedAt: serverTimestamp(),
  });

  return {
    redemptionId,
    discountAmount,
    finalTotal,
    promoCode: check.promoCode,
  };
}

export async function rollbackPromoRedemptionFirestore(redemptionId: string): Promise<void> {
  if (!redemptionId) return;
  try {
    await deleteDoc(doc(db, 'promo_redemptions', redemptionId));
  } catch {
    // best-effort rollback
  }
}

// ============================================================
// Shared Admin Portal Passcode (Salted SHA-256 in /admin_security/passcode)
// Readable by authorized admins/staff; writable only by main owner admin.
// ============================================================

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPasscodeWithSalt(passcode: string, saltHex: string): Promise<string> {
  const data = new TextEncoder().encode(`${saltHex}:${passcode}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function getAdminPasscodeStatusFirestore(): Promise<{
  enabled: boolean;
  configured: boolean;
  version: string;
}> {
  try {
    const snap = await getDoc(doc(db, 'admin_security', 'passcode'));
    if (!snap.exists()) return { enabled: false, configured: false, version: '' };
    const data = snap.data() as { enabled?: boolean; passcodeHash?: string; salt?: string };
    const configured = Boolean(data.passcodeHash && data.salt);
    const version = data.salt ? String(data.salt).slice(0, 12) : configured ? 'v1' : '';
    return { enabled: Boolean(data.enabled && configured), configured, version };
  } catch {
    return { enabled: false, configured: false, version: '' };
  }
}

export async function verifyAdminPasscodeFirestore(passcode: string): Promise<boolean> {
  const clean = String(passcode || '');
  if (!clean) return false;
  try {
    const snap = await getDoc(doc(db, 'admin_security', 'passcode'));
    if (!snap.exists()) return true;
    const data = snap.data() as { enabled?: boolean; passcodeHash?: string; salt?: string };
    if (!data.enabled || !data.salt || !data.passcodeHash) return true;
    const candidate = await hashPasscodeWithSalt(clean, data.salt);
    return timingSafeHexEqual(candidate.toLowerCase(), data.passcodeHash.toLowerCase());
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'admin_security/passcode');
  }
}

export async function setAdminPasscodeOwnerFirestore(
  newPasscode: string,
  ownerEmail: string,
): Promise<string> {
  const clean = String(newPasscode || '').trim();
  if (clean.length < 4 || clean.length > 64) {
    throw new Error('Passcode must be between 4 and 64 characters.');
  }
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = bytesToHex(saltBytes);
  const passcodeHash = await hashPasscodeWithSalt(clean, salt);
  try {
    await setDoc(doc(db, 'admin_security', 'passcode'), {
      enabled: true,
      salt,
      passcodeHash,
      updatedBy: ownerEmail.trim().slice(0, 160),
      updatedAt: serverTimestamp(),
    });
    return salt.slice(0, 12);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'admin_security/passcode');
  }
}

export async function disableAdminPasscodeOwnerFirestore(): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admin_security', 'passcode'));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'admin_security/passcode');
  }
}

// ============================================================
// Restricted / Banned Users (FB Follow Compliance & Store Access Control)
// ============================================================

function mapRestrictedUserDoc(id: string, data: Record<string, unknown>): RestrictedUserRecord {
  return {
    id,
    userId: String(data.userId || id),
    ...(data.email ? { email: String(data.email) } : {}),
    ...(data.customerName ? { customerName: String(data.customerName) } : {}),
    reason: String(data.reason || "Did not follow JM's Facebook Page."),
    ...(data.promoCode ? { promoCode: String(data.promoCode) } : {}),
    ...(data.orderCode ? { orderCode: String(data.orderCode) } : {}),
    ...(data.fbProofUrl ? { fbProofUrl: String(data.fbProofUrl) } : {}),
    active: data.active === true,
    ...(data.restrictedBy ? { restrictedBy: String(data.restrictedBy) } : {}),
    restrictedAt: timestampToIso(data.restrictedAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export async function autoBanSelfForWrongFbProofFirestore(params: {
  userId: string;
  email?: string;
  customerName?: string;
  reason: string;
  fbProofUrl?: string;
}): Promise<void> {
  const uid = String(params.userId || '').trim().slice(0, 128);
  if (!uid) return;
  const ref = doc(db, 'restricted_users', uid);
  try {
    const existingSnap = await getDoc(ref);
    const payload = {
      userId: uid,
      ...(params.email ? { email: params.email.trim().slice(0, 160) } : {}),
      ...(params.customerName ? { customerName: params.customerName.trim().slice(0, 120) } : {}),
      reason: (params.reason || "Wrong Facebook follow screenshot — did not follow JM's Facebook Page.")
        .trim()
        .slice(0, 300),
      ...(params.fbProofUrl ? { fbProofUrl: params.fbProofUrl.trim().slice(0, 500) } : {}),
      active: true,
      restrictedBy: 'AUTO_AI_CHECK',
      updatedAt: serverTimestamp(),
    };
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        restrictedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Unable to persist auto-ban restriction record:', err);
  }
}

export function subscribeToMyRestriction(
  uid: string,
  onUpdate: (record: RestrictedUserRecord | null) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'restricted_users', uid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const mapped = mapRestrictedUserDoc(snap.id, snap.data() as Record<string, unknown>);
      onUpdate(mapped.active ? mapped : null);
    },
    () => {
      onUpdate(null);
    },
  );
}

export async function fetchRestrictedUsersAdmin(): Promise<RestrictedUserRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'restricted_users'), orderBy('updatedAt', 'desc'), limit(200)),
    );
    return snap.docs.map((d) => mapRestrictedUserDoc(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'restricted_users');
  }
}

export async function restrictUserAdmin(params: {
  userId: string;
  email?: string;
  customerName?: string;
  reason: string;
  promoCode?: string;
  orderCode?: string;
  fbProofUrl?: string;
  adminEmail: string;
}): Promise<void> {
  const uid = String(params.userId || '').trim().slice(0, 128);
  if (!uid) throw new Error('Valid user ID is required to restrict this account.');
  const ref = doc(db, 'restricted_users', uid);
  try {
    const existingSnap = await getDoc(ref);
    const payload = {
      userId: uid,
      ...(params.email ? { email: params.email.trim().slice(0, 160) } : {}),
      ...(params.customerName ? { customerName: params.customerName.trim().slice(0, 120) } : {}),
      reason: (params.reason || "Did not follow JM's Facebook Page.").trim().slice(0, 300),
      ...(params.promoCode ? { promoCode: params.promoCode.trim().slice(0, 40) } : {}),
      ...(params.orderCode ? { orderCode: params.orderCode.trim().slice(0, 32) } : {}),
      ...(params.fbProofUrl ? { fbProofUrl: params.fbProofUrl.trim().slice(0, 500) } : {}),
      active: true,
      restrictedBy: params.adminEmail.trim().slice(0, 160),
      updatedAt: serverTimestamp(),
    };
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        restrictedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `restricted_users/${uid}`);
  }
}

export async function unrestrictUserAdmin(userId: string): Promise<void> {
  const uid = String(userId || '').trim().slice(0, 128);
  if (!uid) return;
  try {
    await updateDoc(doc(db, 'restricted_users', uid), {
      active: false,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `restricted_users/${uid}`);
  }
}



