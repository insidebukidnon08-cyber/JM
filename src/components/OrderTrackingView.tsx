import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  LogOut,
  MessageCircle,
  Package,
  Search,
  Shield,
  Upload,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { authFetch, formatFirebaseAuthError, logOut, signInWithGoogle } from '../lib/firebase';
import {
  fetchCustomerOrders,
  fetchOrderItems,
  formatFirestoreDate,
  formatPhp,
  lookupOrderTracking,
  resubmitPaymentReceipt,
} from '../lib/firestoreStore';
import {
  DELIVERY_OPTION_LABELS,
  PAYMENT_METHOD_LABELS,
  type BusinessSettings,
  type OrderItemRecord,
  type OrderRecord,
  type OrderStatus,
  type OrderTrackingRecord,
} from '../types';

const PIPELINE_STEPS: OrderStatus[] = [
  'PENDING',
  'PENDING VERIFICATION',
  'PAYMENT CONFIRMED',
  'PROCESSING',
  'DESIGNING',
  'PRINTING',
  'READY FOR PICKUP',
  'OUT FOR DELIVERY',
  'COMPLETED',
];

interface OrderTrackingViewProps {
  mode: 'track' | 'orders';
  user: User | null;
  settings: BusinessSettings;
  initialOrderCode?: string;
  onGoToAdmin?: () => void;
}

export function OrderTrackingView({
  mode,
  user,
  settings,
  initialOrderCode,
  onGoToAdmin,
}: OrderTrackingViewProps) {
  const [orderCodeInput, setOrderCodeInput] = useState(initialOrderCode || '');
  const [contactInput, setContactInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackingResult, setTrackingResult] = useState<OrderTrackingRecord | null>(null);

  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [orderItemsMap, setOrderItemsMap] = useState<Record<string, OrderItemRecord[]>>({});
  const [uploadingForOrderId, setUploadingForOrderId] = useState<string | null>(null);
  const [ordersError, setOrdersError] = useState('');
  const [ordersSuccess, setOrdersSuccess] = useState('');

  const messengerName = settings.messengerName || 'MATT CATALAN';
  const messengerUrl = settings.messengerUrl || 'https://m.me/';

  useEffect(() => {
    if (initialOrderCode) setOrderCodeInput(initialOrderCode);
  }, [initialOrderCode]);

  const reloadCustomerOrders = async () => {
    if (!user) return;
    setLoadingOrders(true);
    try {
      const orders = await fetchCustomerOrders(user.uid);
      setMyOrders(orders);
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (mode === 'orders' && user) {
      reloadCustomerOrders();
    }
  }, [mode, user]);

  const handleTrackSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackingResult(null);

    if (!orderCodeInput.trim() || !contactInput.trim()) {
      setTrackError('Please enter both your Order ID and registered phone number or email.');
      return;
    }

    setSearching(true);
    try {
      const res = await lookupOrderTracking(orderCodeInput, contactInput);
      if (!res.found) {
        setTrackError('No order found with that Order ID. Please double-check your receipt.');
        return;
      }
      if (!res.authorized || !res.tracking) {
        setTrackError('Contact details do not match this Order ID.');
        return;
      }
      setTrackingResult(res.tracking);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Unable to look up order.');
    } finally {
      setSearching(false);
    }
  };

  const handleToggleOrderItems = async (orderId: string) => {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null);
      return;
    }
    setExpandedOrderId(orderId);
    if (!orderItemsMap[orderId]) {
      const items = await fetchOrderItems(orderId);
      setOrderItemsMap((prev) => ({ ...prev, [orderId]: items }));
    }
  };

  const handleReuploadReceipt = async (order: OrderRecord, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setOrdersError('');
    setOrdersSuccess('');

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['jpg', 'jpeg', 'png', 'pdf'].includes(ext)) {
      setOrdersError('Only JPG, PNG, and PDF payment receipts are allowed.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    setUploadingForOrderId(order.id);
    try {
      const resp = await authFetch('/api/uploads/receipt', {
        method: 'POST',
        body: formData,
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json?.error || 'Receipt upload failed');

      await resubmitPaymentReceipt({
        orderId: order.id,
        orderCode: order.orderCode,
        userId: user.uid,
        receiptFile: json,
      });
      await reloadCustomerOrders();
      setOrdersSuccess(`Receipt uploaded for ${order.orderCode}. Status is now PENDING VERIFICATION.`);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Failed to upload receipt');
    } finally {
      setUploadingForOrderId(null);
    }
  };

  const paymentBadgeClass = (status: string) => {
    switch (status) {
      case 'PAID':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'PENDING VERIFICATION':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'REJECTED':
      case 'FAILED':
        return 'bg-red-100 text-red-800 border-red-200';
      default:
        return 'bg-[#FCE4EC] text-[#F43F78] border-[#F8A8C5]';
    }
  };

  if (mode === 'track') {
    const activeIdx = trackingResult ? PIPELINE_STEPS.indexOf(trackingResult.status) : -1;

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-7">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
            Live Order Status
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#29232A] mt-1">
            Track My Print Order
          </h1>
          <p className="text-sm text-[#89818A] mt-1">
            Enter your Order ID and the phone number or email used at checkout.
          </p>
        </div>

        <form onSubmit={handleTrackSubmit} className="pink-card rounded-[26px] p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#29232A] mb-1.5">
                Order ID *
              </label>
              <input
                type="text"
                required
                value={orderCodeInput}
                onChange={(e) => setOrderCodeInput(e.target.value)}
                placeholder="JM-2026-481201"
                className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-3 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#29232A] mb-1.5">
                Registered Phone or Email *
              </label>
              <input
                type="text"
                required
                value={contactInput}
                onChange={(e) => setContactInput(e.target.value)}
                placeholder="0917 123 4567"
                className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
              />
            </div>
          </div>

          {trackError && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {trackError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={searching}
              className="pink-btn-primary inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-medium disabled:opacity-50"
            >
              <Search className="w-4 h-4" />
              <span>{searching ? 'Checking Status...' : 'Track My Order'}</span>
            </button>
            <a
              href={messengerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-3 rounded-full bg-[#0084FF] text-white text-xs font-semibold hover:opacity-95"
            >
              <MessageCircle className="w-4 h-4" />
              <span>CONTACT US ON MESSENGER ({messengerName})</span>
            </a>
          </div>
        </form>

        {trackingResult && (
          <div className="pink-card rounded-[26px] p-6 space-y-6 animate-fade-slide-up">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#FCE4EC]">
              <div>
                <p className="text-xs text-[#89818A]">Order Reference</p>
                <p className="text-xl font-semibold font-mono text-[#29232A]">
                  {trackingResult.orderCode}
                </p>
                <p className="text-xs text-[#89818A] mt-0.5">
                  {trackingResult.deliveryOption
                    ? DELIVERY_OPTION_LABELS[trackingResult.deliveryOption]
                    : trackingResult.fulfillmentType === 'DELIVERY'
                      ? 'Delivery'
                      : 'Store Pickup'}
                </p>
              </div>
              <div className="text-right space-y-1">
                <span
                  className={`inline-block px-3 py-1 rounded-full border text-[11px] font-semibold ${paymentBadgeClass(
                    trackingResult.paymentStatus,
                  )}`}
                >
                  Payment: {trackingResult.paymentStatus}
                </span>
                <p className="text-lg font-semibold font-mono tabular-nums text-[#F43F78]">
                  {formatPhp(trackingResult.totalAmount)}
                </p>
              </div>
            </div>

            {typeof trackingResult.subtotal === 'number' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#FFF9FC] p-3.5 rounded-2xl border border-[#FCE4EC]">
                <div>
                  <p className="text-[#89818A]">Order Subtotal</p>
                  <p className="font-mono font-semibold text-[#29232A]">
                    {formatPhp(trackingResult.subtotal)}
                  </p>
                </div>
                {Number(trackingResult.discountAmount || 0) > 0 && (
                  <div>
                    <p className="text-emerald-700 font-medium">
                      Christmas Discount ({trackingResult.promoCode || 'PROMO'})
                    </p>
                    <p className="font-mono font-semibold text-emerald-700">
                      -{formatPhp(Number(trackingResult.discountAmount || 0))}
                    </p>
                  </div>
                )}
                <div>
                  <p className="text-[#89818A]">Delivery Fee</p>
                  <p className="font-mono font-semibold text-[#F43F78]">
                    {Number(trackingResult.deliveryFee || 0) === 0
                      ? 'FREE (₱0.00)'
                      : formatPhp(Number(trackingResult.deliveryFee || 0))}
                  </p>
                </div>
                <div>
                  <p className="text-[#89818A]">FINAL TOTAL</p>
                  <p className="font-mono font-bold text-[#F43F78]">
                    {formatPhp(trackingResult.totalAmount)}
                  </p>
                </div>
              </div>
            )}

            {trackingResult.customerNotification && (
              <div
                className={`p-4 rounded-2xl border text-xs flex items-start gap-2.5 ${
                  trackingResult.paymentStatus === 'REJECTED'
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : trackingResult.paymentStatus === 'PAID'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Payment &amp; Order Update</p>
                  <p className="mt-0.5">{trackingResult.customerNotification}</p>
                </div>
              </div>
            )}

            {trackingResult.status === 'CANCELLED' ? (
              <div className="flex items-center gap-3 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800">
                <XCircle className="w-5 h-5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold">Order Cancelled</p>
                  <p className="text-xs mt-0.5">
                    Updated {formatFirestoreDate(trackingResult.updatedAt)}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#89818A]">
                  Production Pipeline · Current:{' '}
                  <span className="text-[#F43F78]">{trackingResult.status}</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PIPELINE_STEPS.map((step, index) => {
                    const reached = activeIdx >= index;
                    const isCurrent = activeIdx === index;
                    return (
                      <div
                        key={step}
                        className={`flex items-center gap-2.5 p-3.5 rounded-2xl border text-xs font-medium ${
                          isCurrent
                            ? 'border-[#F43F78] bg-[#FCE4EC]/60 text-[#29232A] font-semibold'
                            : reached
                              ? 'border-[#F8A8C5] bg-white text-[#29232A]'
                              : 'border-[#FCE4EC] bg-[#FFF9FC] text-[#89818A]'
                        }`}
                      >
                        {reached ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#F43F78]" />
                        ) : (
                          <Clock className="w-4 h-4 shrink-0 text-[#F8A8C5]" />
                        )}
                        <span>{step}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // My Orders & Profile View
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
            Customer Profile
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#29232A] mt-0.5">
            My Orders &amp; Account
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={messengerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0084FF] text-white text-xs font-semibold hover:opacity-95"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Messenger ({messengerName})</span>
          </a>
          {onGoToAdmin && (
            <button
              type="button"
              onClick={onGoToAdmin}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#FCE4EC] text-xs font-medium text-[#29232A] hover:border-[#F43F78]"
            >
              <Shield className="w-3.5 h-3.5 text-[#F43F78]" />
              <span>Admin Portal</span>
            </button>
          )}
          {user && (
            <button
              type="button"
              onClick={() => logOut()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FCE4EC]/70 text-xs font-medium text-[#F43F78]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </div>

      {ordersSuccess && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {ordersSuccess}
        </div>
      )}
      {ordersError && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
          {ordersError}
        </div>
      )}

      {!user ? (
        <div className="pink-card rounded-[28px] p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center mx-auto">
            <Package className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#29232A]">Sign in to view your orders</h2>
            <p className="text-sm text-[#89818A] mt-1">
              Access your complete print history, uploaded designs, and GCash / MariBank verification status.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setOrdersError('');
              signInWithGoogle().catch((err) => {
                setOrdersError(formatFirebaseAuthError(err).message);
              });
            }}
            className="pink-btn-primary px-6 py-3 rounded-full text-sm font-medium"
          >
            Sign in with Google
          </button>
        </div>
      ) : (
        <>
          {/* Profile Summary Card */}
          <div className="pink-card rounded-2xl p-4 flex items-center gap-3.5">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Customer'}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border-2 border-[#F8A8C5]"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center font-semibold">
                {(user.displayName || user.email || 'C')[0].toUpperCase()}
              </div>
            )}
            <div>
              <p className="text-sm font-semibold text-[#29232A]">
                {user.displayName || 'Customer Account'}
              </p>
              <p className="text-xs text-[#89818A]">{user.email}</p>
            </div>
          </div>

          {loadingOrders ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-24 rounded-[24px] bg-[#FCE4EC]/45 animate-pulse" />
              ))}
            </div>
          ) : myOrders.length === 0 ? (
            <div className="pink-card rounded-[28px] p-10 text-center">
              <p className="text-base font-semibold text-[#29232A]">No orders placed yet</p>
              <p className="text-sm text-[#89818A] mt-1">
                Your custom printing orders, delivery statuses, and payment receipts will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {myOrders.map((order) => {
                const expanded = expandedOrderId === order.id;
                const items = orderItemsMap[order.id] || [];
                const isRejected = order.paymentStatus === 'REJECTED';
                const canReupload =
                  (order.paymentMethod === 'ONLINE_GCASH' ||
                    order.paymentMethod === 'ONLINE_MARIBANK') &&
                  (order.paymentStatus === 'REJECTED' || order.paymentStatus === 'UNPAID') &&
                  order.orderStatus !== 'CANCELLED' &&
                  order.orderStatus !== 'COMPLETED';

                return (
                  <div key={order.id} className="pink-card rounded-[24px] overflow-hidden">
                    <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#89818A]">
                          <span className="font-mono font-semibold text-sm text-[#29232A]">
                            {order.orderCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatFirestoreDate(order.createdAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {order.deliveryOption
                              ? DELIVERY_OPTION_LABELS[order.deliveryOption]
                              : order.fulfillmentType}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] font-semibold text-[#F43F78]">
                            Order: {order.orderStatus}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full border font-semibold ${paymentBadgeClass(
                              order.paymentStatus,
                            )}`}
                          >
                            Payment: {order.paymentStatus}
                          </span>
                          <span className="text-[#89818A]">
                            {PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}
                          </span>
                        </div>
                        {(order.customerNotification || order.paymentVerifiedNote) && (
                          <p
                            className={`text-xs mt-1 font-medium ${
                              isRejected
                                ? 'text-red-700'
                                : order.paymentStatus === 'PAID'
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {order.customerNotification || order.paymentVerifiedNote}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-lg font-semibold font-mono tabular-nums text-[#29232A]">
                          {formatPhp(order.totalAmount)}
                        </span>
                        {canReupload && (
                          <label className="pink-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap shrink-0">
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {uploadingForOrderId === order.id ? 'Uploading...' : 'Re-upload Receipt'}
                            </span>
                            <input
                              type="file"
                              disabled={uploadingForOrderId === order.id}
                              accept=".jpg,.jpeg,.png,.pdf"
                              onChange={(e) => handleReuploadReceipt(order, e)}
                              className="sr-only"
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleOrderItems(order.id)}
                          className="px-4 py-2 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] hover:border-[#F8A8C5] text-xs font-medium text-[#29232A] whitespace-nowrap shrink-0"
                        >
                          {expanded ? 'Hide Details' : 'View Details'}
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="px-5 py-4 bg-[#FFF9FC] border-t border-[#FCE4EC] space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs bg-white p-3.5 rounded-2xl border border-[#FCE4EC]">
                          <div>
                            <p className="text-[#89818A]">Order Subtotal</p>
                            <p className="font-mono font-semibold text-[#29232A]">
                              {formatPhp(order.subtotal)}
                            </p>
                          </div>
                          {Number(order.discountAmount || 0) > 0 && (
                            <div>
                              <p className="text-emerald-700 font-medium">
                                Promo ({order.promoCode || 'DISCOUNT'})
                              </p>
                              <p className="font-mono font-semibold text-emerald-700">
                                -{formatPhp(Number(order.discountAmount || 0))}
                              </p>
                            </div>
                          )}
                          <div>
                            <p className="text-[#89818A]">Delivery Fee</p>
                            <p className="font-mono font-semibold text-[#F43F78]">
                              {order.deliveryOption === 'JNT_EXPRESS' && !order.deliveryFeeConfirmed
                                ? 'To be confirmed'
                                : order.deliveryFee === 0
                                  ? 'FREE (₱0.00)'
                                  : formatPhp(order.deliveryFee)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#89818A]">Delivery / Pickup Address</p>
                            <p className="font-medium text-[#29232A]">
                              {order.deliveryAddress || 'SITIO DALONGDONG'}
                            </p>
                          </div>
                        </div>

                        {order.receiptUrl && (
                          <div className="p-3.5 rounded-2xl bg-white border border-[#FCE4EC] space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#29232A]">
                                Uploaded Payment Receipt
                              </span>
                              <a
                                href={order.receiptUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#F43F78] font-medium hover:underline"
                              >
                                <span>Open Receipt ({order.receiptFileName || 'File'})</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                            {order.receiptMimeType?.startsWith('image/') ? (
                              <img
                                src={order.receiptUrl}
                                alt="Payment receipt"
                                className="max-h-48 rounded-xl border border-[#FCE4EC] object-contain"
                              />
                            ) : (
                              <div className="flex items-center gap-2 text-xs text-[#89818A]">
                                <FileText className="w-4 h-4 text-[#F43F78]" />
                                <span>{order.receiptFileName || 'Receipt PDF uploaded'}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {items.length === 0 ? (
                          <p className="text-xs text-[#89818A]">Loading items...</p>
                        ) : (
                          items.map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs bg-white p-3.5 rounded-2xl border border-[#FCE4EC]"
                            >
                              <div>
                                <p className="font-semibold text-[#29232A]">
                                  {item.productName} × {item.quantity}
                                </p>
                                {item.specifications && (
                                  <p className="text-[#89818A] mt-0.5">
                                    Specs: {item.specifications}
                                  </p>
                                )}
                                {item.fileUrl && (
                                  <a
                                    href={item.fileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[#F43F78] font-medium hover:underline mt-1"
                                  >
                                    <span>{item.fileName || 'Uploaded design'}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                              <span className="font-mono font-semibold tabular-nums text-[#29232A]">
                                {formatPhp(item.lineTotal)}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
