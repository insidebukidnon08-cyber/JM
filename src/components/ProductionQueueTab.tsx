import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  FileImage,
  MessageSquareWarning,
  Palette,
  Printer,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  DELIVERY_OPTION_LABELS,
  type OrderRecord,
  type OrderStatus,
} from '../types';
import { authFetch } from '../lib/firebase';
import { formatPhp, updateConfirmedPickupDateAdmin, updateOrderStatusAdmin } from '../lib/firestoreStore';
import { orderRequiresProofApproval } from '../lib/pricing';

interface ProductionQueueTabProps {
  orders: OrderRecord[];
  onManageOrder: (order: OrderRecord) => void;
  onActionMsg: (msg: string) => void;
  onActionError: (msg: string) => void;
}

type QueueFilter = 'ALL' | 'SCHEDULED' | 'UNSCHEDULED';

function parsePickupDate(raw?: string): Date | null {
  if (!raw || !raw.trim()) return null;
  const iso = raw.length === 10 ? `${raw}T09:00` : raw;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getUrgencyMeta(raw?: string): {
  label: string;
  className: string;
  formatted: string;
} {
  const target = parsePickupDate(raw);
  if (!target) {
    return {
      label: 'Needs Date',
      className: 'bg-[#FCE4EC] text-[#F43F78] border-[#F8A8C5]',
      formatted: 'No confirmed pickup date',
    };
  }
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const diffDays = Math.round((targetStart - todayStart) / (24 * 60 * 60 * 1000));

  const formatted =
    raw && raw.length > 10
      ? target.toLocaleString('en-PH', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })
      : target.toLocaleDateString('en-PH', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });

  if (diffDays < 0) {
    return {
      label: 'OVERDUE',
      className: 'bg-red-100 text-red-800 border-red-200',
      formatted,
    };
  }
  if (diffDays === 0) {
    return {
      label: 'DUE TODAY',
      className: 'bg-amber-100 text-amber-900 border-amber-300',
      formatted,
    };
  }
  if (diffDays === 1) {
    return {
      label: 'DUE TOMORROW',
      className: 'bg-sky-100 text-sky-800 border-sky-200',
      formatted,
    };
  }
  return {
    label: `In ${diffDays} days`,
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    formatted,
  };
}

function getLayoutBadge(order: OrderRecord) {
  if (order.layoutApprovalStatus === 'APPROVED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-semibold">
        <CheckCircle2 className="w-3 h-3" />
        Layout Approved
      </span>
    );
  }
  if (order.layoutApprovalStatus === 'CHANGES_REQUESTED') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-semibold">
        <MessageSquareWarning className="w-3 h-3" />
        Changes Requested
      </span>
    );
  }
  if (order.layoutApprovalStatus === 'PENDING_APPROVAL') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-semibold">
        <FileImage className="w-3 h-3" />
        Awaiting Approval
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFF9FC] text-[#89818A] border border-[#FCE4EC] text-[11px] font-medium">
      No Draft Sent
    </span>
  );
}

export function ProductionQueueTab({
  orders,
  onManageOrder,
  onActionMsg,
  onActionError,
}: ProductionQueueTabProps) {
  const [filter, setFilter] = useState<QueueFilter>('ALL');
  const [dateDrafts, setDateDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.orderStatus !== 'COMPLETED' && o.orderStatus !== 'CANCELLED',
      ),
    [orders],
  );

  const { scheduled, unscheduled } = useMemo(() => {
    const withDate: OrderRecord[] = [];
    const withoutDate: OrderRecord[] = [];
    for (const o of activeOrders) {
      if (parsePickupDate(o.confirmedPickupDate)) {
        withDate.push(o);
      } else {
        withoutDate.push(o);
      }
    }
    withDate.sort((a, b) => {
      const ta = parsePickupDate(a.confirmedPickupDate)?.getTime() || Number.MAX_SAFE_INTEGER;
      const tb = parsePickupDate(b.confirmedPickupDate)?.getTime() || Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });
    return { scheduled: withDate, unscheduled: withoutDate };
  }, [activeOrders]);

  const overdueOrTodayCount = useMemo(() => {
    return scheduled.filter((o) => {
      const label = getUrgencyMeta(o.confirmedPickupDate).label;
      return label === 'OVERDUE' || label === 'DUE TODAY';
    }).length;
  }, [scheduled]);

  const handleSavePickupDate = async (order: OrderRecord) => {
    const value = (dateDrafts[order.id] ?? order.confirmedPickupDate ?? '').trim();
    if (!value) {
      onActionError('Please choose a confirmed pickup date and time first.');
      return;
    }
    setBusyId(order.id);
    try {
      await updateConfirmedPickupDateAdmin({
        orderId: order.id,
        confirmedPickupDate: value,
      });
      onActionMsg(`Confirmed pickup date saved for ${order.orderCode}.`);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to save pickup date.');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickStatus = async (order: OrderRecord, nextStatus: OrderStatus) => {
    if (
      (nextStatus === 'PRINTING' ||
        nextStatus === 'READY FOR PICKUP' ||
        nextStatus === 'OUT FOR DELIVERY') &&
      orderRequiresProofApproval(order)
    ) {
      onActionError(
        `Cannot move ${order.orderCode} to ${nextStatus} until the customer approves the final digital proof.`,
      );
      return;
    }
    setBusyId(order.id);
    try {
      await updateOrderStatusAdmin({
        orderId: order.id,
        orderCode: order.orderCode,
        orderStatus: nextStatus,
        paymentStatus: order.paymentStatus,
      });
      if (order.customerEmail) {
        void authFetch('/api/email/order-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientEmail: order.customerEmail,
            customerName: order.customerName,
            orderCode: order.orderCode,
            orderStatus: nextStatus,
            paymentStatus: order.paymentStatus,
            totalAmount: order.totalAmount,
            pickupDate: order.confirmedPickupDate || '',
          }),
        }).catch(() => {});
      }
      onActionMsg(`${order.orderCode} moved to ${nextStatus}.`);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to update order status.');
    } finally {
      setBusyId(null);
    }
  };

  const visibleScheduled = filter === 'UNSCHEDULED' ? [] : scheduled;
  const visibleUnscheduled = filter === 'SCHEDULED' ? [] : unscheduled;

  const renderCard = (order: OrderRecord, index?: number) => {
    const urgency = getUrgencyMeta(order.confirmedPickupDate);
    const isBusy = busyId === order.id;
    const needsProof = orderRequiresProofApproval(order);

    return (
      <div
        key={order.id}
        className="pink-card rounded-[22px] p-5 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {typeof index === 'number' && (
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#29232A] text-white text-[11px] font-bold font-mono shrink-0">
                  {index + 1}
                </span>
              )}
              <span className="font-mono text-sm font-bold text-[#29232A]">
                {order.orderCode}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${urgency.className}`}
              >
                <Clock className="w-3 h-3" />
                {urgency.label}
              </span>
              {order.rushOrderRequested && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                  <Zap className="w-3 h-3" />
                  RUSH
                </span>
              )}
              {order.customLayoutRequested && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FCE4EC]/75 text-[#F43F78] border border-[#F8A8C5] text-[11px] font-semibold">
                  <Palette className="w-3 h-3" />
                  Design
                </span>
              )}
              {getLayoutBadge(order)}
            </div>
            <p className="text-sm font-semibold text-[#29232A]">
              {order.customerName}{' '}
              <span className="text-xs font-normal text-[#89818A]">
                · {order.customerPhone} ·{' '}
                {order.deliveryOption
                  ? DELIVERY_OPTION_LABELS[order.deliveryOption]
                  : order.fulfillmentType}
              </span>
            </p>
            <p className="text-xs text-[#89818A]">
              Stage: <strong className="text-[#F43F78]">{order.orderStatus}</strong> · Payment:{' '}
              <strong
                className={
                  order.paymentStatus === 'PAID' ? 'text-emerald-700' : 'text-[#29232A]'
                }
              >
                {order.paymentStatus}
              </strong>{' '}
              · {order.itemCount} item(s) ·{' '}
              <span className="font-mono font-semibold text-[#29232A]">
                {formatPhp(order.totalAmount)}
              </span>
            </p>
            {order.layoutApprovalStatus === 'CHANGES_REQUESTED' && order.layoutRevisionNote && (
              <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
                <strong>Customer requested:</strong> {order.layoutRevisionNote}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {needsProof && (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-semibold">
                <ShieldAlert className="w-3.5 h-3.5" />
                Needs Proof Approval
              </span>
            )}
            {order.orderStatus !== 'PRINTING' && order.orderStatus !== 'READY FOR PICKUP' && order.orderStatus !== 'OUT FOR DELIVERY' && (
              <button
                type="button"
                disabled={isBusy || needsProof}
                title={needsProof ? 'Customer must approve final digital proof before printing.' : undefined}
                onClick={() => handleQuickStatus(order, 'PRINTING')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#F8A8C5] text-[#F43F78] hover:bg-[#FCE4EC]/50 text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Start Printing</span>
              </button>
            )}
            {order.orderStatus !== 'READY FOR PICKUP' && order.fulfillmentType === 'PICKUP' && (
              <button
                type="button"
                disabled={isBusy || needsProof}
                title={needsProof ? 'Customer must approve final digital proof before pickup.' : undefined}
                onClick={() => handleQuickStatus(order, 'READY FOR PICKUP')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ready for Pickup</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onManageOrder(order)}
              className="pink-btn-primary px-4 py-1.5 rounded-full text-xs font-semibold"
            >
              Manage / Draft
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#FCE4EC]">
          <div className="flex items-center gap-2 text-xs text-[#29232A]">
            <Calendar className="w-4 h-4 text-[#F43F78] shrink-0" />
            <span className="font-medium">
              Confirmed Pickup: <strong>{urgency.formatted}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="datetime-local"
              value={dateDrafts[order.id] ?? order.confirmedPickupDate ?? ''}
              onChange={(e) =>
                setDateDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
              }
              aria-label={`Confirmed pickup date for ${order.orderCode}`}
              className="rounded-full border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
            />
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleSavePickupDate(order)}
              className="px-3.5 py-1.5 rounded-full border border-[#FCE4EC] bg-white hover:border-[#F43F78] text-xs font-semibold text-[#29232A] disabled:opacity-50"
            >
              {isBusy ? 'Saving...' : 'Set Pickup Date'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="pink-card rounded-[22px] p-4">
          <p className="text-xs text-[#89818A]">Scheduled in Queue</p>
          <p className="text-2xl font-bold text-[#29232A] font-mono mt-1">{scheduled.length}</p>
        </div>
        <div className="pink-card rounded-[22px] p-4">
          <p className="text-xs text-[#89818A]">Due Today / Overdue</p>
          <p className="text-2xl font-bold text-[#F43F78] font-mono mt-1">{overdueOrTodayCount}</p>
        </div>
        <div className="pink-card rounded-[22px] p-4">
          <p className="text-xs text-[#89818A]">Needs Pickup Date</p>
          <p className="text-2xl font-bold text-amber-700 font-mono mt-1">{unscheduled.length}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#29232A]">Production Queue</h2>
          <p className="text-xs text-[#89818A]">
            Active orders sorted by earliest confirmed pickup date so your team knows what to print first.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {([
            { id: 'ALL', label: `All Active (${activeOrders.length})` },
            { id: 'SCHEDULED', label: `Scheduled (${scheduled.length})` },
            { id: 'UNSCHEDULED', label: `Unscheduled (${unscheduled.length})` },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                filter === opt.id
                  ? 'pink-btn-primary'
                  : 'bg-white border border-[#FCE4EC] text-[#89818A] hover:text-[#29232A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {activeOrders.length === 0 ? (
        <div className="pink-card rounded-[24px] p-10 text-center text-sm text-[#89818A]">
          All caught up! No active orders in the production queue.
        </div>
      ) : (
        <div className="space-y-6">
          {visibleScheduled.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
                Work On First — Sorted by Confirmed Pickup Date
              </p>
              <div className="space-y-3">
                {visibleScheduled.map((order, idx) => renderCard(order, idx))}
              </div>
            </div>
          )}

          {visibleUnscheduled.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#89818A]">
                Awaiting Confirmed Pickup Date ({visibleUnscheduled.length})
              </p>
              <div className="space-y-3">
                {visibleUnscheduled.map((order) => renderCard(order))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
