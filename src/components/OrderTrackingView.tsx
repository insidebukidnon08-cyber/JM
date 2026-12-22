import { useEffect, useState, type ChangeEvent } from 'react';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  History,
  LogOut,
  MessageCircle,
  MessageSquareWarning,
  Package,
  Palette,
  RotateCcw,
  Shield,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  authFetch,
  logOut,
  parseJsonResponse,
} from '../lib/firebase';
import {
  clearLocalAuthSession,
  type LocalCustomerUser,
} from '../lib/localAuth';
import { uploadCustomerFile } from '../lib/uploadFile';
import {
  fetchCustomerOrders,
  fetchOrderItems,
  fetchProofHistory,
  formatFirestoreDate,
  formatPhp,
  respondToLayoutDraft,
  resubmitPaymentReceipt,
} from '../lib/firestoreStore';
import {
  DELIVERY_OPTION_LABELS,
  PAYMENT_METHOD_LABELS,
  type BusinessSettings,
  type OrderItemRecord,
  type OrderRecord,
  type ProofHistoryEntry,
} from '../types';

interface OrderTrackingViewProps {
  user: User | null;
  localUser?: LocalCustomerUser | null;
  settings: BusinessSettings;
  onGoToAdmin?: () => void;
  onOpenAuth?: () => void;
  onReorder?: (order: OrderRecord, items: OrderItemRecord[]) => void;
}

function formatPickupDate(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
  if (Number.isNaN(d.getTime())) return raw;
  return raw.length > 10
    ? d.toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : d.toLocaleDateString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
}

export function OrderTrackingView({
  user,
  localUser = null,
  settings,
  onGoToAdmin,
  onOpenAuth,
  onReorder,
}: OrderTrackingViewProps) {
  const isSignedIn = Boolean(user || localUser);
  const [myOrders, setMyOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [orderItemsMap, setOrderItemsMap] = useState<Record<string, OrderItemRecord[]>>({});
  const [proofHistoryMap, setProofHistoryMap] = useState<Record<string, ProofHistoryEntry[]>>({});
  const [uploadingForOrderId, setUploadingForOrderId] = useState<string | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [revisionOpenId, setRevisionOpenId] = useState<string | null>(null);
  const [revisionNotes, setRevisionNotes] = useState<Record<string, string>>({});
  const [submittingLayoutId, setSubmittingLayoutId] = useState<string | null>(null);
  const [previewDraftOrder, setPreviewDraftOrder] = useState<OrderRecord | null>(null);
  const [ordersError, setOrdersError] = useState('');
  const [ordersSuccess, setOrdersSuccess] = useState('');

  const messengerName = settings.messengerName || 'MATT CATALAN';
  const messengerUrl = settings.messengerUrl || 'https://m.me/';

  const reloadCustomerOrders = async () => {
    if (!user && !localUser) {
      setMyOrders([]);
      return;
    }
    setLoadingOrders(true);
    try {
      if (user) {
        const orders = await fetchCustomerOrders(user.uid);
        setMyOrders(orders);
      } else if (localUser) {
        const resp = await authFetch('/api/local-auth/orders');
        const json = await parseJsonResponse<{
          orders?: Array<{
            id: string;
            orderCode: string;
            userId: string;
            customerName: string;
            customerPhone: string;
            customerEmail: string;
            fulfillmentType: OrderRecord['fulfillmentType'];
            deliveryOption?: OrderRecord['deliveryOption'];
            deliveryAddress?: string;
            orderNotes?: string;
            paymentMethod: OrderRecord['paymentMethod'];
            paymentStatus: OrderRecord['paymentStatus'];
            orderStatus: OrderRecord['orderStatus'];
            subtotal: number;
            designFee?: number;
            rushFee?: number;
            bulkDiscountAmount?: number;
            bulkDiscountPercent?: number;
            discountAmount?: number;
            deliveryFee: number;
            totalAmount: number;
            itemCount: number;
            items?: Array<{
              productId: string;
              productName: string;
              categoryName: string;
              unitPrice: number;
              quantity: number;
              lineTotal: number;
              specifications?: string;
              files?: Array<{
                fileName: string;
                fileUrl: string;
                mimeType?: string;
                fileSize?: number;
              }>;
            }>;
            generalFiles?: OrderRecord['generalFiles'];
            receiptUrl?: string;
            receiptFileName?: string;
            receiptMimeType?: string;
            customerNotification?: string;
            createdAt?: string;
            updatedAt?: string;
          }>;
          error?: string;
        }>(resp, 'Unable to load your orders right now.');
        if (!resp.ok || !json) {
          throw new Error(json?.error || 'Unable to load your orders right now.');
        }
        const itemsByOrder: Record<string, OrderItemRecord[]> = {};
        const mappedOrders: OrderRecord[] = (json.orders || []).map((ord) => {
          const mappedItems: OrderItemRecord[] = (ord.items || []).map((it, idx) => ({
            id: `${ord.id}_item_${idx}`,
            orderId: ord.id,
            userId: ord.userId,
            productId: it.productId,
            productName: it.productName,
            categoryName: it.categoryName,
            unitPrice: Number(it.unitPrice || 0),
            quantity: Number(it.quantity || 1),
            lineTotal: Number(it.lineTotal || 0),
            specifications: it.specifications,
            files: (it.files || []).map((f) => ({
              fileName: f.fileName,
              fileUrl: f.fileUrl,
              mimeType: f.mimeType,
              fileSize: f.fileSize,
            })),
          }));
          itemsByOrder[ord.id] = mappedItems;
          return {
            id: ord.id,
            orderCode: ord.orderCode,
            userId: ord.userId,
            customerName: ord.customerName,
            customerPhone: ord.customerPhone,
            customerEmail: ord.customerEmail,
            fulfillmentType: ord.fulfillmentType,
            deliveryOption: ord.deliveryOption,
            deliveryAddress: ord.deliveryAddress,
            orderNotes: ord.orderNotes,
            paymentMethod: ord.paymentMethod,
            paymentStatus: ord.paymentStatus,
            orderStatus: ord.orderStatus,
            subtotal: Number(ord.subtotal || 0),
            designFee: ord.designFee,
            rushFee: ord.rushFee,
            bulkDiscountAmount: ord.bulkDiscountAmount,
            bulkDiscountPercent: ord.bulkDiscountPercent,
            discountAmount: ord.discountAmount,
            deliveryFee: Number(ord.deliveryFee || 0),
            deliveryFeeConfirmed: ord.deliveryOption !== 'JNT_EXPRESS',
            totalAmount: Number(ord.totalAmount || 0),
            itemCount: Number(ord.itemCount || 0),
            generalFiles: ord.generalFiles,
            receiptUrl: ord.receiptUrl,
            receiptFileName: ord.receiptFileName,
            receiptMimeType: ord.receiptMimeType,
            customerNotification: ord.customerNotification,
            createdAt: ord.createdAt,
            updatedAt: ord.updatedAt,
            items: mappedItems,
          };
        });
        setOrderItemsMap((prev) => ({ ...prev, ...itemsByOrder }));
        setMyOrders(mappedOrders);
      }
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Unable to load orders.');
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (user || localUser) {
      void reloadCustomerOrders();
    } else {
      setMyOrders([]);
    }
  }, [user, localUser]);

  const handleToggleOrderItems = async (orderId: string) => {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null);
      return;
    }
    setExpandedOrderId(orderId);
    if (orderId.startsWith('lorder_')) {
      return;
    }
    const tasks: Promise<void>[] = [];
    if (!orderItemsMap[orderId]) {
      tasks.push(
        fetchOrderItems(orderId).then((items) => {
          setOrderItemsMap((prev) => ({ ...prev, [orderId]: items }));
        }),
      );
    }
    if (!proofHistoryMap[orderId]) {
      tasks.push(
        fetchProofHistory(orderId).then((entries) => {
          setProofHistoryMap((prev) => ({ ...prev, [orderId]: entries }));
        }),
      );
    }
    await Promise.all(tasks);
  };

  const handleReuploadReceipt = async (order: OrderRecord, e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file || !user) {
      input.value = '';
      return;
    }
    setOrdersError('');
    setOrdersSuccess('');

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['jpg', 'jpeg', 'png', 'pdf'].includes(ext)) {
      input.value = '';
      setOrdersError('Only JPG, PNG, and PDF payment receipts are allowed.');
      return;
    }

    setUploadingForOrderId(order.id);
    try {
      const uploaded = await uploadCustomerFile(file, 'receipt');
      await resubmitPaymentReceipt({
        orderId: order.id,
        orderCode: order.orderCode,
        userId: user.uid,
        receiptFile: uploaded,
      });
      await reloadCustomerOrders();
      setOrdersSuccess(`Receipt uploaded for ${order.orderCode}. Status is now PENDING VERIFICATION.`);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Failed to upload receipt');
    } finally {
      input.value = '';
      setUploadingForOrderId(null);
    }
  };

  const handleReorderClick = async (order: OrderRecord) => {
    if (!onReorder) return;
    setOrdersError('');
    setReorderingId(order.id);
    try {
      let items = orderItemsMap[order.id];
      if (!items && !order.id.startsWith('lorder_')) {
        items = await fetchOrderItems(order.id);
        setOrderItemsMap((prev) => ({ ...prev, [order.id]: items }));
      }
      if (!items || items.length === 0) {
        setOrdersError(`No line items found for order ${order.orderCode}.`);
        return;
      }
      onReorder(order, items);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Unable to load order items for reorder.');
    } finally {
      setReorderingId(null);
    }
  };

  const handleApproveLayout = async (order: OrderRecord) => {
    setOrdersError('');
    setOrdersSuccess('');
    setSubmittingLayoutId(order.id);
    try {
      await respondToLayoutDraft({
        orderId: order.id,
        decision: 'APPROVED',
        userId: user?.uid,
        actorName: user?.displayName || order.customerName || 'Customer',
        version: order.proofVersion || 1,
        draftUrl: order.draftUrl,
        draftFileName: order.draftFileName,
      });
      await reloadCustomerOrders();
      const entries = await fetchProofHistory(order.id);
      setProofHistoryMap((prev) => ({ ...prev, [order.id]: entries }));
      setRevisionOpenId(null);
      setOrdersSuccess(`Layout approved for ${order.orderCode}! Our studio can now proceed with printing.`);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Unable to approve layout right now.');
    } finally {
      setSubmittingLayoutId(null);
    }
  };

  const handleRequestLayoutChanges = async (order: OrderRecord) => {
    const note = (revisionNotes[order.id] || '').trim();
    if (!note) {
      setOrdersError('Please describe the changes you want made to the layout before submitting.');
      return;
    }
    setOrdersError('');
    setOrdersSuccess('');
    setSubmittingLayoutId(order.id);
    try {
      await respondToLayoutDraft({
        orderId: order.id,
        decision: 'CHANGES_REQUESTED',
        revisionNote: note,
        userId: user?.uid,
        actorName: user?.displayName || order.customerName || 'Customer',
        version: order.proofVersion || 1,
        draftUrl: order.draftUrl,
        draftFileName: order.draftFileName,
      });
      await reloadCustomerOrders();
      const entries = await fetchProofHistory(order.id);
      setProofHistoryMap((prev) => ({ ...prev, [order.id]: entries }));
      setRevisionOpenId(null);
      setOrdersSuccess(`Change request sent for ${order.orderCode}. We will update your layout draft shortly.`);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Unable to send revision request.');
    } finally {
      setSubmittingLayoutId(null);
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
          {isSignedIn && (
            <button
              type="button"
              onClick={() => {
                if (user) {
                  void logOut();
                } else {
                  clearLocalAuthSession();
                }
              }}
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

      {!isSignedIn ? (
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
              onOpenAuth?.();
            }}
            className="pink-btn-primary px-6 py-3 rounded-full text-sm font-medium"
          >
            Sign In (Username, Facebook, or Google)
          </button>
        </div>
      ) : (
        <>
          {/* Profile Summary Card */}
          <div className="pink-card rounded-2xl p-4 flex items-center gap-3.5">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Customer'}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border-2 border-[#F8A8C5]"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center font-semibold">
                {(
                  user?.displayName ||
                  user?.email ||
                  localUser?.displayName ||
                  localUser?.username ||
                  'C'
                )[0].toUpperCase()}
              </div>
            )}
            <div>
              <p className="text-sm font-semibold text-[#29232A]">
                {user?.displayName || localUser?.displayName || 'Customer Account'}
              </p>
              <p className="text-xs text-[#89818A]">
                {user
                  ? user.email
                  : `@${localUser?.username}${localUser?.email ? ` · ${localUser.email}` : ''}`}
              </p>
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
                  !order.id.startsWith('lorder_') &&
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
                          {order.layoutApprovalStatus === 'PENDING_APPROVAL' && (
                            <span className="px-2.5 py-0.5 rounded-full border border-sky-200 bg-sky-100 text-sky-800 font-semibold">
                              Draft Ready for Approval
                            </span>
                          )}
                          {order.layoutApprovalStatus === 'APPROVED' && (
                            <span className="px-2.5 py-0.5 rounded-full border border-emerald-200 bg-emerald-100 text-emerald-800 font-semibold">
                              Layout Approved
                            </span>
                          )}
                          {order.layoutApprovalStatus === 'CHANGES_REQUESTED' && (
                            <span className="px-2.5 py-0.5 rounded-full border border-amber-200 bg-amber-100 text-amber-800 font-semibold">
                              Changes Requested
                            </span>
                          )}
                          {order.rushOrderRequested && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-amber-300 bg-amber-100 text-amber-900 font-semibold">
                              <Zap className="w-3 h-3" />
                              Rush Order
                            </span>
                          )}
                          {order.customLayoutRequested && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[#F8A8C5] bg-[#FCE4EC]/70 text-[#F43F78] font-semibold">
                              <Palette className="w-3 h-3" />
                              Custom Layout
                            </span>
                          )}
                          {typeof order.customPriceOverride === 'number' && (
                            <span className="px-2.5 py-0.5 rounded-full border border-purple-200 bg-purple-100 text-purple-800 font-semibold">
                              Custom Quote Applied
                            </span>
                          )}
                          <span className="text-[#89818A]">
                            {PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}
                          </span>
                        </div>
                        {order.confirmedPickupDate && (
                          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Confirmed Pickup: {formatPickupDate(order.confirmedPickupDate)}</span>
                          </p>
                        )}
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
                        {onReorder && (
                          <button
                            type="button"
                            disabled={reorderingId === order.id}
                            onClick={() => handleReorderClick(order)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FCE4EC]/75 hover:bg-[#FCE4EC] text-xs font-semibold text-[#F43F78] whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{reorderingId === order.id ? 'Adding...' : 'Reorder'}</span>
                          </button>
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

                    {/* Prominent Layout Draft Preview & Approval Panel */}
                    {order.draftUrl && (
                      <div className="px-5 py-4 bg-sky-50/55 border-t border-sky-200/80 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold uppercase tracking-wider text-sky-800">
                              Layout Draft Preview
                            </p>
                            <p className="text-xs text-[#29232A]">
                              {order.layoutApprovalStatus === 'APPROVED'
                                ? 'You approved this layout. It is ready for printing.'
                                : order.layoutApprovalStatus === 'CHANGES_REQUESTED'
                                  ? 'You requested changes. Our designer will upload an updated draft.'
                                  : 'Please review your draft carefully and approve it or request changes before we print.'}
                            </p>
                            {order.layoutAdminNote && (
                              <p className="text-xs text-[#89818A] pt-0.5">
                                Designer note: <span className="text-[#29232A]">{order.layoutAdminNote}</span>
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {order.draftMimeType?.startsWith('image/') && (
                              <button
                                type="button"
                                onClick={() => setPreviewDraftOrder(order)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-sky-200 text-xs font-semibold text-sky-800 hover:bg-sky-50"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Zoom Preview</span>
                              </button>
                            )}
                            <a
                              href={order.draftUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#FCE4EC] text-xs font-medium text-[#29232A] hover:border-[#F43F78]"
                            >
                              <ExternalLink className="w-3.5 h-3.5 text-[#F43F78]" />
                              <span>{order.draftFileName || 'Open Draft'}</span>
                            </a>
                          </div>
                        </div>

                        {order.draftMimeType?.startsWith('image/') && (
                          <button
                            type="button"
                            onClick={() => setPreviewDraftOrder(order)}
                            className="block w-full sm:w-auto text-left"
                          >
                            <img
                              src={order.draftUrl}
                              alt={`Layout draft for ${order.orderCode}`}
                              className="max-h-56 rounded-2xl border border-sky-200 bg-white object-contain hover:opacity-95 transition-opacity"
                            />
                          </button>
                        )}

                        {order.layoutRevisionNote && (
                          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                            <span className="font-semibold">Your requested changes:</span>{' '}
                            {order.layoutRevisionNote}
                          </div>
                        )}

                        {order.orderStatus !== 'COMPLETED' && order.orderStatus !== 'CANCELLED' && (
                          <div className="space-y-2.5 pt-1">
                            {order.layoutApprovalStatus !== 'APPROVED' && (
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={submittingLayoutId === order.id}
                                  onClick={() => handleApproveLayout(order)}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>
                                    {submittingLayoutId === order.id
                                      ? 'Saving...'
                                      : 'Approve Layout for Printing'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={submittingLayoutId === order.id}
                                  onClick={() => {
                                    setRevisionOpenId((prev) => (prev === order.id ? null : order.id));
                                    setRevisionNotes((prev) => ({
                                      ...prev,
                                      [order.id]: prev[order.id] ?? order.layoutRevisionNote ?? '',
                                    }));
                                  }}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-amber-300 text-amber-800 hover:bg-amber-50 text-xs font-semibold disabled:opacity-50"
                                >
                                  <MessageSquareWarning className="w-4 h-4" />
                                  <span>
                                    {order.layoutApprovalStatus === 'CHANGES_REQUESTED'
                                      ? 'Update Change Request'
                                      : 'Request Changes'}
                                  </span>
                                </button>
                              </div>
                            )}

                            {revisionOpenId === order.id && (
                              <div className="p-3.5 rounded-2xl bg-white border border-amber-200 space-y-2.5">
                                <label className="block text-xs font-semibold text-[#29232A]">
                                  What should we adjust before printing?
                                </label>
                                <textarea
                                  rows={3}
                                  maxLength={600}
                                  value={revisionNotes[order.id] || ''}
                                  onChange={(e) =>
                                    setRevisionNotes((prev) => ({
                                      ...prev,
                                      [order.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="e.g., Fix spelling of the name, make the title larger, brighten background..."
                                  className="w-full rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setRevisionOpenId(null)}
                                    className="px-3.5 py-1.5 rounded-full border border-[#FCE4EC] text-xs font-medium text-[#29232A]"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submittingLayoutId === order.id}
                                    onClick={() => handleRequestLayoutChanges(order)}
                                    className="px-4 py-1.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
                                  >
                                    {submittingLayoutId === order.id ? 'Sending...' : 'Send Change Request'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {expanded && (
                      <div className="px-5 py-4 bg-[#FFF9FC] border-t border-[#FCE4EC] space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-white p-3.5 rounded-2xl border border-[#FCE4EC]">
                          <div>
                            <p className="text-[#89818A]">Order Subtotal</p>
                            <p className="font-mono font-semibold text-[#29232A]">
                              {formatPhp(order.subtotal)}
                            </p>
                          </div>
                          {Number(order.designFee || 0) > 0 && (
                            <div>
                              <p className="text-[#89818A]">Design Service Fee</p>
                              <p className="font-mono font-semibold text-[#29232A]">
                                +{formatPhp(Number(order.designFee || 0))}
                              </p>
                            </div>
                          )}
                          {Number(order.rushFee || 0) > 0 && (
                            <div>
                              <p className="text-amber-700 font-medium">Rush Order Fee</p>
                              <p className="font-mono font-semibold text-amber-800">
                                +{formatPhp(Number(order.rushFee || 0))}
                              </p>
                            </div>
                          )}
                          {Number(order.bulkDiscountAmount || 0) > 0 && (
                            <div>
                              <p className="text-emerald-700 font-medium">
                                Bulk Discount {order.bulkDiscountPercent ? `(${order.bulkDiscountPercent}%)` : ''}
                              </p>
                              <p className="font-mono font-semibold text-emerald-700">
                                -{formatPhp(Number(order.bulkDiscountAmount || 0))}
                              </p>
                            </div>
                          )}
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

                        {typeof order.customPriceOverride === 'number' && (
                          <div className="p-3 rounded-2xl bg-purple-50 border border-purple-200 text-xs text-purple-900">
                            <strong>Custom Price Confirmed:</strong>{' '}
                            <span className="font-mono font-semibold">
                              {formatPhp(order.customPriceOverride)}
                            </span>
                            {order.customPriceReason ? ` — ${order.customPriceReason}` : ''}
                          </div>
                        )}

                        {order.generalFiles && order.generalFiles.length > 0 && (
                          <div className="p-3.5 rounded-2xl bg-white border border-[#FCE4EC] space-y-1.5 text-xs">
                            <p className="font-semibold text-[#29232A]">
                              Additional Attached Files ({order.generalFiles.length})
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {order.generalFiles.map((f, idx) => (
                                <a
                                  key={`${f.fileUrl || f.fileName}-${idx}`}
                                  href={f.fileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FCE4EC]/50 text-[#F43F78] font-medium hover:underline"
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>{f.fileName}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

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

                        {(order.draftUrl || order.customLayoutRequested || (proofHistoryMap[order.id]?.length || 0) > 0) && (
                          <div className="p-3.5 rounded-2xl bg-white border border-[#FCE4EC] space-y-2">
                            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#29232A]">
                              <History className="w-3.5 h-3.5 text-[#F43F78]" />
                              <span>Digital Proof Approval History</span>
                            </p>
                            {!proofHistoryMap[order.id] || proofHistoryMap[order.id].length === 0 ? (
                              <p className="text-[11px] text-[#89818A]">
                                No proof history entries recorded yet.
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {proofHistoryMap[order.id].map((entry) => (
                                  <div
                                    key={entry.id}
                                    className="flex flex-wrap items-start justify-between gap-2 text-[11px] p-2.5 rounded-xl bg-[#FFF9FC] border border-[#FCE4EC]"
                                  >
                                    <div className="space-y-0.5">
                                      <p className="font-semibold text-[#29232A]">
                                        v{entry.version} ·{' '}
                                        {entry.action === 'APPROVED'
                                          ? 'Approved for Printing'
                                          : entry.action === 'CHANGES_REQUESTED'
                                            ? 'Revision Requested'
                                            : 'Proof Draft Uploaded'}{' '}
                                        <span className="text-[#89818A] font-normal">
                                          by {entry.actorName} ({entry.actorRole})
                                        </span>
                                      </p>
                                      {entry.note && (
                                        <p className="text-[#29232A]">{entry.note}</p>
                                      )}
                                      {entry.draftUrl && (
                                        <a
                                          href={entry.draftUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-[#F43F78] hover:underline"
                                        >
                                          <span>{entry.draftFileName || 'View draft file'}</span>
                                          <ExternalLink className="w-3 h-3" />
                                        </a>
                                      )}
                                    </div>
                                    <span className="text-[#89818A] shrink-0">
                                      {formatFirestoreDate(entry.createdAt)}
                                    </span>
                                  </div>
                                ))}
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
                                {item.files && item.files.length > 0 ? (
                                  <div className="flex flex-wrap gap-2 mt-1">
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
                                      className="inline-flex items-center gap-1 text-[#F43F78] font-medium hover:underline mt-1"
                                    >
                                      <span>{item.fileName || 'Uploaded design'}</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )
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

      {/* Full-Screen Draft Preview Lightbox */}
      {previewDraftOrder && previewDraftOrder.draftUrl && (
        <div
          className="fixed inset-0 z-50 bg-[#29232A]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewDraftOrder(null)}
        >
          <div
            className="bg-white rounded-[24px] max-w-4xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#FCE4EC] flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-mono font-semibold text-[#F43F78]">
                  {previewDraftOrder.orderCode}
                </p>
                <p className="text-sm font-semibold text-[#29232A]">
                  {previewDraftOrder.draftFileName || 'Layout Draft Preview'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDraftOrder(null)}
                className="p-2 rounded-full hover:bg-[#FCE4EC]/50"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-[#FFF9FC] p-4 flex items-center justify-center">
              <img
                src={previewDraftOrder.draftUrl}
                alt={`Full preview for ${previewDraftOrder.orderCode}`}
                className="max-h-[72vh] w-auto object-contain rounded-xl border border-[#FCE4EC] bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
