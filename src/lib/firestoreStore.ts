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
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  OrderTrackingRecord,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  Product,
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
  discountAmount?: number;
  promoCode?: string;
  promoRedemptionId?: string;
  fbFollowConfirmed?: boolean;
  deliveryFee: number;
  deliveryFeeConfirmed: boolean;
  totalAmount: number;
  items: CartItem[];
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
    let fileId = '';
    if (item.uploadedFile) {
      const ufRef = doc(collection(db, 'uploaded_files'));
      fileId = ufRef.id;
      batch.set(ufRef, {
        orderId,
        orderCode,
        userId: params.userId,
        fileName: item.uploadedFile.fileName.slice(0, 200),
        storedName: item.uploadedFile.storedName.slice(0, 200),
        fileUrl: item.uploadedFile.fileUrl.slice(0, 500),
        mimeType: item.uploadedFile.mimeType.slice(0, 120),
        fileSize: item.uploadedFile.fileSize,
        createdAt: serverTimestamp(),
      });
    }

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
      ...(fileId ? { fileId } : {}),
      ...(item.uploadedFile?.fileName ? { fileName: item.uploadedFile.fileName.slice(0, 200) } : {}),
      ...(item.uploadedFile?.fileUrl ? { fileUrl: item.uploadedFile.fileUrl.slice(0, 500) } : {}),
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

export async function fetchOrderItems(orderId: string): Promise<OrderItemRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'orders', orderId, 'order_items'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderItemRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `orders/${orderId}/order_items`);
  }
}

// Admin Functions
export async function checkIsAdminRecord(uid: string, email: string | null | undefined): Promise<boolean> {
  if (email?.toLowerCase() === 'mjay63510@gmail.com') return true;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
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
