import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Mail,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { authFetch, parseJsonResponse } from '../lib/firebase';
import {
  ORDER_STATUSES,
  type EmailAutomationSettings,
  type EmailLogEntry,
  type EmailProviderStatus,
  type OrderStatus,
} from '../types';

interface EmailAutomationTabProps {
  adminEmail: string;
  onActionMsg: (msg: string) => void;
  onActionError: (msg: string) => void;
}

interface EmailSettingsResponse {
  error?: string;
  settings: EmailAutomationSettings;
  provider: EmailProviderStatus;
  logs: EmailLogEntry[];
  stats: {
    sentCount: number;
    skippedCount: number;
    failedCount: number;
    totalLogged: number;
    welcomedAccounts: number;
  };
}

const PLACEHOLDER_TOKENS = [
  { token: '{{name}}', desc: 'Customer name' },
  { token: '{{businessName}}', desc: 'Sender display name' },
  { token: '{{orderCode}}', desc: 'Order code' },
  { token: '{{status}}', desc: 'Order status' },
  { token: '{{paymentStatus}}', desc: 'Payment status' },
  { token: '{{total}}', desc: 'Formatted PHP total' },
  { token: '{{pickupDate}}', desc: 'Confirmed pickup/target date' },
  { token: '{{note}}', desc: 'Admin note or status message' },
];

const STATUS_BADGE_MAP: Record<EmailLogEntry['status'], { label: string; cls: string }> = {
  SENT: {
    label: 'Sent',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  SKIPPED_NOT_CONFIGURED: {
    label: 'Not Configured',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  SKIPPED_DISABLED: {
    label: 'Disabled',
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  FAILED: {
    label: 'Failed',
    cls: 'bg-red-50 text-red-700 border-red-200',
  },
};

const EVENT_LABELS: Record<EmailLogEntry['eventType'], string> = {
  REGISTERED: 'Registered',
  ORDER_PLACED: 'Order Placed',
  ORDER_STATUS: 'Order Status',
  TEST: 'Test Email',
};

function formatShortDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function EmailAutomationTab({
  adminEmail,
  onActionMsg,
  onActionError,
}: EmailAutomationTabProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [clearingLogs, setClearingLogs] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [settings, setSettings] = useState<EmailAutomationSettings | null>(null);
  const [provider, setProvider] = useState<EmailProviderStatus>({
    configured: false,
    provider: 'none',
    fromAddress: '',
    label: 'Not Configured',
  });
  const [logs, setLogs] = useState<EmailLogEntry[]>([]);
  const [stats, setStats] = useState({
    sentCount: 0,
    skippedCount: 0,
    failedCount: 0,
    totalLogged: 0,
    welcomedAccounts: 0,
  });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await authFetch('/api/admin/email-settings');
      const json = await parseJsonResponse<EmailSettingsResponse>(
        resp,
        'Unable to load email automation settings.',
      );
      if (!resp.ok || !json) {
        throw new Error(json?.error || 'Failed to load email automation settings.');
      }
      setSettings(json.settings);
      setProvider(json.provider);
      setLogs(json.logs || []);
      setStats(
        json.stats || {
          sentCount: 0,
          skippedCount: 0,
          failedCount: 0,
          totalLogged: 0,
          welcomedAccounts: 0,
        },
      );
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to load email automation.');
    } finally {
      setLoading(false);
    }
  }, [onActionError]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleToggleOrderStatus = (status: OrderStatus) => {
    if (!settings) return;
    const exists = settings.enabledOrderStatuses.includes(status);
    const next = exists
      ? settings.enabledOrderStatuses.filter((s) => s !== status)
      : [...settings.enabledOrderStatuses, status];
    setSettings({ ...settings, enabledOrderStatuses: next });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    onActionError('');
    try {
      const resp = await authFetch('/api/admin/email-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const json = await parseJsonResponse<{
        error?: string;
        settings: EmailAutomationSettings;
        provider: EmailProviderStatus;
      }>(resp, 'Unable to save email automation settings.');
      if (!resp.ok || !json) {
        throw new Error(json?.error || 'Failed to save email settings.');
      }
      setSettings(json.settings);
      setProvider(json.provider);
      onActionMsg('Email automation settings saved.');
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Failed to save email settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    setSendingTest(true);
    onActionError('');
    try {
      const resp = await authFetch('/api/admin/email-test', {
        method: 'POST',
      });
      const json = await parseJsonResponse<{
        ok?: boolean;
        status?: string;
        recipient?: string;
        error?: string;
      }>(resp, 'Unable to send test email.');
      if (!resp.ok || !json) {
        throw new Error(json?.error || 'Test email request failed.');
      }
      if (json.status === 'SENT') {
        onActionMsg(`Test email sent to ${json.recipient || adminEmail}.`);
      } else if (json.status === 'SKIPPED_NOT_CONFIGURED') {
        onActionError(
          'Email provider is not configured yet. Add RESEND_API_KEY or SMTP secrets in Settings → Secrets to send live emails.',
        );
      } else {
        onActionError(json.error || 'Test email failed to deliver.');
      }
      await loadSettings();
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to send test email.');
    } finally {
      setSendingTest(false);
    }
  };

  const handleClearLogs = async () => {
    setClearingLogs(true);
    try {
      const resp = await authFetch('/api/admin/email-logs', {
        method: 'DELETE',
      });
      if (!resp.ok) {
        throw new Error('Failed to clear email delivery logs.');
      }
      setConfirmClear(false);
      onActionMsg('Email delivery logs cleared.');
      await loadSettings();
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to clear logs.');
    } finally {
      setClearingLogs(false);
    }
  };

  if (loading && !settings) {
    return (
      <div className="pink-card rounded-[24px] p-10 text-center">
        <RefreshCw className="w-6 h-6 text-[#F43F78] animate-spin mx-auto mb-3" />
        <p className="text-sm text-[#7B6D78]">Loading email automation settings...</p>
      </div>
    );
  }

  if (!settings) return null;

  return (
    <div className="space-y-6">
      {/* Header & Provider Status */}
      <div className="pink-card rounded-[24px] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
            <Mail className="w-4 h-4" />
            Automated Customer Emails
          </div>
          <h2 className="text-xl font-semibold text-[#29232A]">Email Automation</h2>
          <p className="text-sm text-[#6E606B] max-w-2xl">
            Automatically email customers when they register a new account, place an order, or when you update their order status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadSettings()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#FCE4EC] bg-white hover:bg-[#FFF5F8] text-xs font-medium text-[#29232A]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleSendTest()}
            disabled={sendingTest}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#29232A] hover:bg-[#3B333C] text-white text-xs font-semibold disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            {sendingTest ? 'Sending...' : `Send Test to ${adminEmail.split('@')[0]}`}
          </button>
        </div>
      </div>

      {/* Live Provider Banner (No Secret Inputs) */}
      <div
        className={`rounded-[22px] border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start gap-3 ${
          provider.configured
            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
            : 'bg-amber-50/80 border-amber-200 text-amber-950'
        }`}
      >
        {provider.configured ? (
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
        ) : (
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        )}
        <div className="space-y-1.5 text-xs sm:text-sm min-w-0 flex-1">
          <div className="font-semibold flex flex-wrap items-center gap-2">
            <span>Mail Provider: {provider.label}</span>
            {provider.fromAddress && (
              <span className="font-mono text-[11px] font-normal px-2 py-0.5 rounded-full bg-white/80 border border-current/15">
                From: {provider.fromAddress}
              </span>
            )}
          </div>
          {provider.configured ? (
            <p className="text-xs opacity-90">
              Live sending is active using your server-side secrets. All credentials stay protected on the server.
            </p>
          ) : (
            <div className="text-xs space-y-1 opacity-95 leading-relaxed">
              <p>
                Templates and automation logs are active, and live email delivery will begin automatically once you add mail credentials in <strong>Settings → Secrets</strong> (never stored in browser code):
              </p>
              <p className="font-mono text-[11px] bg-white/75 rounded-xl px-3 py-2 border border-amber-200/80">
                Option A (Resend): RESEND_API_KEY, EMAIL_FROM
                <br />
                Option B (SMTP / Gmail App Password): SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM
              </p>
            </div>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="pink-card rounded-[20px] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7B6D78]">Sent</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{stats.sentCount}</p>
        </div>
        <div className="pink-card rounded-[20px] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7B6D78]">Queued / Skipped</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{stats.skippedCount}</p>
        </div>
        <div className="pink-card rounded-[20px] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7B6D78]">Failed</p>
          <p className="text-2xl font-bold text-red-700 mt-1 tabular-nums">{stats.failedCount}</p>
        </div>
        <div className="pink-card rounded-[20px] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7B6D78]">Welcomed Users</p>
          <p className="text-2xl font-bold text-[#F43F78] mt-1 tabular-nums">{stats.welcomedAccounts}</p>
        </div>
      </div>

      {/* Automation Settings Form */}
      <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
        {/* Sender Details */}
        <div className="pink-card rounded-[24px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#29232A]">
            <ShieldCheck className="w-4 h-4 text-[#F43F78]" />
            Sender Identity
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#5A4D58]">Sender Display Name</span>
              <input
                type="text"
                maxLength={80}
                value={settings.senderName}
                onChange={(e) => setSettings({ ...settings, senderName: e.target.value })}
                className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]/30"
              />
            </label>
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#5A4D58]">Reply-To Email (Optional)</span>
              <input
                type="email"
                maxLength={160}
                value={settings.replyToEmail}
                onChange={(e) => setSettings({ ...settings, replyToEmail: e.target.value })}
                placeholder="e.g., mjay63510@gmail.com"
                className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]/30"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {PLACEHOLDER_TOKENS.map((item) => (
              <span
                key={item.token}
                title={item.desc}
                className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-[#FFF5F8] border border-[#FCE4EC] text-[#9F1239]"
              >
                {item.token}
              </span>
            ))}
          </div>
        </div>

        {/* 1. Welcome / Registered Account */}
        <div className="pink-card rounded-[24px] p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#29232A]">
                1. New Registered Account (Welcome Email)
              </h3>
              <p className="text-xs text-[#6E606B] mt-0.5">
                Sent once automatically when a customer signs in and registers their account for the first time.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 select-none">
              <input
                type="checkbox"
                checked={settings.welcomeEnabled}
                onChange={(e) => setSettings({ ...settings, welcomeEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#F43F78]"
              />
              <span className="text-xs font-semibold text-[#29232A]">
                {settings.welcomeEnabled ? 'Enabled' : 'Paused'}
              </span>
            </label>
          </div>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#5A4D58]">Subject</span>
            <input
              type="text"
              maxLength={160}
              value={settings.welcomeSubject}
              onChange={(e) => setSettings({ ...settings, welcomeSubject: e.target.value })}
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm text-[#29232A]"
            />
          </label>
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#5A4D58]">Message Body</span>
            <textarea
              rows={5}
              maxLength={2000}
              value={settings.welcomeBody}
              onChange={(e) => setSettings({ ...settings, welcomeBody: e.target.value })}
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-xs sm:text-sm text-[#29232A] font-sans leading-relaxed"
            />
          </label>
        </div>

        {/* 2. Order Placed Confirmation */}
        <div className="pink-card rounded-[24px] p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#29232A]">
                2. Order Placed Confirmation
              </h3>
              <p className="text-xs text-[#6E606B] mt-0.5">
                Sent immediately after a customer submits a new print order at checkout.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 select-none">
              <input
                type="checkbox"
                checked={settings.orderPlacedEnabled}
                onChange={(e) => setSettings({ ...settings, orderPlacedEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#F43F78]"
              />
              <span className="text-xs font-semibold text-[#29232A]">
                {settings.orderPlacedEnabled ? 'Enabled' : 'Paused'}
              </span>
            </label>
          </div>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#5A4D58]">Subject</span>
            <input
              type="text"
              maxLength={160}
              value={settings.orderPlacedSubject}
              onChange={(e) => setSettings({ ...settings, orderPlacedSubject: e.target.value })}
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm text-[#29232A]"
            />
          </label>
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#5A4D58]">Message Body</span>
            <textarea
              rows={5}
              maxLength={2000}
              value={settings.orderPlacedBody}
              onChange={(e) => setSettings({ ...settings, orderPlacedBody: e.target.value })}
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-xs sm:text-sm text-[#29232A] font-sans leading-relaxed"
            />
          </label>
        </div>

        {/* 3. Order Status Updates */}
        <div className="pink-card rounded-[24px] p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#29232A]">
                3. Order Status Updates
              </h3>
              <p className="text-xs text-[#6E606B] mt-0.5">
                Sent automatically when you update an order status, approve/reject payment, upload a proof, or move an item in the Production Queue.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 select-none">
              <input
                type="checkbox"
                checked={settings.orderStatusEnabled}
                onChange={(e) => setSettings({ ...settings, orderStatusEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#F43F78]"
              />
              <span className="text-xs font-semibold text-[#29232A]">
                {settings.orderStatusEnabled ? 'Enabled' : 'Paused'}
              </span>
            </label>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-[#5A4D58] block">
              Trigger emails for these statuses:
            </span>
            <div className="flex flex-wrap gap-2">
              {ORDER_STATUSES.map((status) => {
                const active = settings.enabledOrderStatuses.includes(status);
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => handleToggleOrderStatus(status)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-colors ${
                      active
                        ? 'bg-[#F43F78] text-white border-[#F43F78]'
                        : 'bg-white text-[#6E606B] border-[#FCE4EC] hover:border-[#F9A8D4]'
                    }`}
                  >
                    {status}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#5A4D58]">Subject</span>
            <input
              type="text"
              maxLength={160}
              value={settings.orderStatusSubject}
              onChange={(e) => setSettings({ ...settings, orderStatusSubject: e.target.value })}
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm text-[#29232A]"
            />
          </label>
          <label className="space-y-1.5 block">
            <span className="text-xs font-medium text-[#5A4D58]">Message Body</span>
            <textarea
              rows={6}
              maxLength={2000}
              value={settings.orderStatusBody}
              onChange={(e) => setSettings({ ...settings, orderStatusBody: e.target.value })}
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-xs sm:text-sm text-[#29232A] font-sans leading-relaxed"
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#F43F78] hover:bg-[#E11D62] text-white text-sm font-semibold shadow-sm disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving Settings...' : 'Save Automation Settings'}
          </button>
        </div>
      </form>

      {/* Delivery Log Table */}
      <div className="pink-card rounded-[24px] overflow-hidden">
        <div className="p-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#FCE4EC]">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#F43F78]" />
            <h3 className="text-base font-semibold text-[#29232A]">Recent Delivery Log</h3>
            <span className="text-xs text-[#7B6D78]">({logs.length})</span>
          </div>

          {logs.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#FCE4EC] text-xs font-medium text-[#6E606B] hover:text-red-700 hover:border-red-200"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Log
            </button>
          )}
          {confirmClear && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-red-700 font-medium">Clear all logs?</span>
              <button
                type="button"
                disabled={clearingLogs}
                onClick={() => void handleClearLogs()}
                className="px-3 py-1 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
              >
                {clearingLogs ? 'Clearing...' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-1 rounded-full border border-[#FCE4EC] text-xs font-medium text-[#29232A]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {logs.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#7B6D78]">
            No automated emails logged yet. Send a test email above to verify your setup.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FFF9FC] text-[#7B6D78] border-b border-[#FCE4EC]">
                  <th className="py-3 px-4 font-semibold">Event</th>
                  <th className="py-3 px-4 font-semibold">Recipient</th>
                  <th className="py-3 px-4 font-semibold">Subject / Order</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FCE4EC]">
                {logs.map((entry) => {
                  const badge = STATUS_BADGE_MAP[entry.status];
                  return (
                    <tr key={entry.id} className="hover:bg-[#FFF9FC]/70 align-top">
                      <td className="py-3 px-4 font-semibold text-[#29232A] whitespace-nowrap">
                        {EVENT_LABELS[entry.eventType] || entry.eventType}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#5A4D58]">
                        {entry.recipient}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="text-[#29232A] font-medium truncate">{entry.subject}</div>
                        {entry.orderCode && (
                          <div className="text-[11px] font-mono text-[#7B6D78] mt-0.5">
                            {entry.orderCode}
                            {entry.orderStatus ? ` · ${entry.orderStatus}` : ''}
                          </div>
                        )}
                        {entry.error && (
                          <div className="text-[11px] text-amber-800 mt-1 line-clamp-2">
                            {entry.error}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#7B6D78] whitespace-nowrap">
                        {formatShortDateTime(entry.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
