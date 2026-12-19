import { useState } from 'react';
import { CheckCircle2, Eye, Power, Sparkles } from 'lucide-react';
import type { BusinessSettings } from '../types';
import { MaintenanceScreen } from './MaintenanceScreen';

interface AdminMaintenanceCardProps {
  settingsForm: BusinessSettings;
  onChangeForm: (updater: (prev: BusinessSettings) => BusinessSettings) => void;
  onSaveSettings: (next: BusinessSettings, message?: string) => Promise<void>;
  saving: boolean;
}

export function AdminMaintenanceCard({
  settingsForm,
  onChangeForm,
  onSaveSettings,
  saving,
}: AdminMaintenanceCardProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const isMaintenanceOn = Boolean(settingsForm.maintenanceMode);

  const handleToggleLive = async () => {
    setErrorMsg('');
    setFeedback('');
    const nextEnabled = !isMaintenanceOn;
    const nextSettings: BusinessSettings = {
      ...settingsForm,
      maintenanceMode: nextEnabled,
    };
    onChangeForm(() => nextSettings);
    try {
      await onSaveSettings(
        nextSettings,
        nextEnabled
          ? 'Maintenance Mode is now ON — visitors see the pink maintenance screen.'
          : 'Maintenance Mode is now OFF — your store is open to all visitors!',
      );
      setFeedback(
        nextEnabled
          ? 'Maintenance Mode turned ON live. Admins can still access Admin Portal anytime.'
          : 'Storefront is back OPEN live for all visitors!',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to toggle Maintenance Mode.');
    }
  };

  const handleSaveDetails = async () => {
    setErrorMsg('');
    setFeedback('');
    try {
      await onSaveSettings(settingsForm, 'Maintenance Mode message saved.');
      setFeedback('Maintenance Mode details saved!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save details.');
    }
  };

  return (
    <>
      <div
        className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors ${
          isMaintenanceOn
            ? 'border-[#F43F78]/60 bg-gradient-to-br from-[#FFF0F6] to-[#FFF9FC]'
            : 'border-[#FCE4EC] bg-[#FFF9FC]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isMaintenanceOn ? 'bg-[#F43F78] text-white' : 'bg-[#FCE4EC] text-[#F43F78]'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#29232A]">
                Storefront Maintenance Mode
              </h3>
              <p className="text-[11px] text-[#89818A] leading-snug">
                Pause customer browsing anytime with a soft aesthetic pink maintenance screen. Admins can always sign in and reopen the store instantly.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleToggleLive()}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer disabled:opacity-60 ${
              isMaintenanceOn
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                : 'bg-[#F43F78] hover:bg-[#D81B60] text-white shadow-sm'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{isMaintenanceOn ? 'Open Store (Turn OFF)' : 'Close Store (Turn ON)'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-white border border-[#FCE4EC]">
          <span className="text-xs font-medium text-[#29232A]">
            Current Status:{' '}
            <strong className={isMaintenanceOn ? 'text-[#D81B60]' : 'text-emerald-700'}>
              {isMaintenanceOn ? 'Closed for Maintenance (Pink Page Active)' : 'Store is Open'}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#FCE4EC] bg-[#FFF9FC] text-[11px] font-semibold text-[#F43F78] hover:bg-[#FCE4EC]/50 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview Pink Page</span>
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-[#FCE4EC] p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#29232A] mb-1">
                Maintenance Heading
              </label>
              <input
                type="text"
                maxLength={120}
                value={settingsForm.maintenanceTitle ?? "We'll Be Right Back!"}
                onChange={(e) =>
                  onChangeForm((s) => ({ ...s, maintenanceTitle: e.target.value }))
                }
                placeholder="We'll Be Right Back!"
                className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#29232A] mb-1">
                Return Time / Status Note
              </label>
              <input
                type="text"
                maxLength={120}
                value={settingsForm.maintenanceEta ?? ''}
                onChange={(e) =>
                  onChangeForm((s) => ({ ...s, maintenanceEta: e.target.value }))
                }
                placeholder="e.g., Back online shortly"
                className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#29232A] mb-1">
              Message to Customers
            </label>
            <textarea
              rows={3}
              maxLength={500}
              value={settingsForm.maintenanceMessage ?? ''}
              onChange={(e) =>
                onChangeForm((s) => ({ ...s, maintenanceMessage: e.target.value }))
              }
              placeholder="Write a warm note letting customers know you'll be back soon..."
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs resize-none"
            />
          </div>

          {errorMsg && <p className="text-xs font-medium text-red-600">{errorMsg}</p>}
          {feedback && (
            <p className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{feedback}</span>
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveDetails()}
              className="pink-btn-primary px-4 py-2 rounded-full text-xs font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Maintenance Details'}
            </button>
          </div>
        </div>
      </div>

      {previewOpen && (
        <MaintenanceScreen
          settings={settingsForm}
          onOpenAdmin={() => setPreviewOpen(false)}
          isPreview
          onClosePreview={() => setPreviewOpen(false)}
        />
      )}
    </>
  );
}
