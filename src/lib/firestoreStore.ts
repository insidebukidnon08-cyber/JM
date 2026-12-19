import {
  collection,
  doc,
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
  DEFAULT_BUSINESS_SETTINGS,
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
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
  ProofHistoryEntry,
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

// Public Catalog Reads
export async function fetchPublicSettings(): Promise<BusinessSettings> {
  try {
    const snap = await getDoc(doc(db, 'business_settings', 'public'));
    if (snap.exists()) {
      return {
        ...DEFAULT_BUSINESS_SETTINGS,
        ...(snap.data() as Partial<BusinessSettings>),
      };
    }
    return DEFAULT_BUSINESS_SETTINGS;
  } catch (err) {
    console.warn('Using default business settings:', err);
    return DEFAULT_BUSINESS_SETTINGS;
  }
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

export async function fetchCustomerProfile(uid: string): Promise<{
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  address?: string;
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
      };
    }
    return null;
  } catch {
    return null;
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
  if (lowerEmail === 'mjay63510@gmail.com') {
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

export async function saveBusinessSettingsAdmin(settings: BusinessSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'business_settings', 'public'), {
      businessName: settings.businessName.trim(),
      tagline: (settings.tagline || '').trim(),
      logoUrl: (settings.logoUrl || '').trim(),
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
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'business_settings/public');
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
