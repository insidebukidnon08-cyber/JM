import { CheckCircle2, Crown, RotateCcw, Sparkles } from 'lucide-react';
import {
  OWNER_ACCESSORIES,
  resolveOwnerAccessory,
  SEASONAL_THEMES,
  type BusinessSettings,
  type OwnerAccessoryId,
  type OwnerAccessoryMode,
  type SeasonalTheme,
} from '../types';
import { OwnerPortrait } from './OwnerPortrait';

interface AdminOwnerAccessoryCardProps {
  settingsForm: BusinessSettings;
  onChangeForm: React.Dispatch<React.SetStateAction<BusinessSettings>>;
  onSaveSettings: (nextSettings: BusinessSettings, message?: string) => Promise<void>;
  saving: boolean;
}

const THEME_ASSIGNMENT_ROWS: Array<{
  theme: SeasonalTheme;
  label: string;
  field: 'ownerHatNormal' | 'ownerHatChristmas' | 'ownerHatNewYear' | 'ownerHatHoliday';
  defaultAccessory: OwnerAccessoryId;
  helper: string;
}> = [
  {
    theme: 'NORMAL',
    label: 'Normal Theme',
    field: 'ownerHatNormal',
    defaultAccessory: 'BANDANA',
    helper: 'Defaults to Classic Paisley Bandana.',
  },
  {
    theme: 'CHRISTMAS',
    label: 'Christmas Theme',
    field: 'ownerHatChristmas',
    defaultAccessory: 'SANTA_HAT',
    helper: 'Defaults to Christmas Santa Hat.',
  },
  {
    theme: 'NEW_YEAR',
    label: 'New Year Theme',
    field: 'ownerHatNewYear',
    defaultAccessory: 'NEW_YEAR_CROWN',
    helper: 'Defaults to New Year Gold Star Tiara.',
  },
  {
    theme: 'HOLIDAY',
    label: 'Holiday Theme',
    field: 'ownerHatHoliday',
    defaultAccessory: 'PINK_BOW',
    helper: 'Defaults to Blush Pink Bow & Pearl Clips.',
  },
];

export function AdminOwnerAccessoryCard({
  settingsForm,
  onChangeForm,
  onSaveSettings,
  saving,
}: AdminOwnerAccessoryCardProps) {
  const activeMode: OwnerAccessoryMode = settingsForm.ownerHatMode || 'AUTO';
  const activeTheme: SeasonalTheme = settingsForm.seasonalTheme || 'NORMAL';
  const activeAccessory = resolveOwnerAccessory(settingsForm, activeTheme);
  const activeThemeLabel =
    SEASONAL_THEMES.find((t) => t.id === activeTheme)?.shortLabel || 'Normal';

  const handleSelectMode = async (nextMode: OwnerAccessoryMode) => {
    const nextSettings: BusinessSettings = {
      ...settingsForm,
      ownerHatMode: nextMode,
    };
    onChangeForm(nextSettings);

    if (nextMode === 'AUTO') {
      const resolved = resolveOwnerAccessory(nextSettings, activeTheme);
      await onSaveSettings(
        nextSettings,
        `Owner portrait set to Follow Theme (${resolved.label} for ${activeThemeLabel} theme).`,
      );
    } else {
      const chosen = OWNER_ACCESSORIES.find((a) => a.id === nextMode);
      await onSaveSettings(
        nextSettings,
        `Owner hat/accessory switched to ${chosen?.label || nextMode} live across the website.`,
      );
    }
  };

  const handleThemeDefaultChange = async (
    field: 'ownerHatNormal' | 'ownerHatChristmas' | 'ownerHatNewYear' | 'ownerHatHoliday',
    value: OwnerAccessoryId,
    themeLabel: string,
  ) => {
    const nextSettings: BusinessSettings = {
      ...settingsForm,
      [field]: value,
    };
    onChangeForm(nextSettings);
    const chosen = OWNER_ACCESSORIES.find((a) => a.id === value);
    await onSaveSettings(
      nextSettings,
      `${themeLabel} portrait accessory updated to ${chosen?.label || value}.`,
    );
  };

  const handleResetDefaults = async () => {
    const nextSettings: BusinessSettings = {
      ...settingsForm,
      ownerHatMode: 'AUTO',
      ownerHatNormal: 'BANDANA',
      ownerHatChristmas: 'SANTA_HAT',
      ownerHatNewYear: 'NEW_YEAR_CROWN',
      ownerHatHoliday: 'PINK_BOW',
    };
    onChangeForm(nextSettings);
    await onSaveSettings(
      nextSettings,
      'Owner portrait hat & hair accessory defaults restored (Normal = Bandana).',
    );
  };

  const isNewYearPreview = activeTheme === 'NEW_YEAR';

  return (
    <div className="rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Crown className="w-4 h-4 text-[#F43F78]" />
          <div>
            <h3 className="text-sm font-semibold text-[#29232A]">
              Owner Portrait Hat &amp; Hair Accessories
            </h3>
            <p className="text-[11px] text-[#89818A]">
              Change the owner&apos;s hat or hair accessory anytime without altering facial features,
              pose, or straight hair. Normal theme defaults to Bandana.
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-white border border-[#FCE4EC] text-[11px] font-semibold text-[#F43F78]">
          Shown Now: {activeAccessory.shortLabel}
        </span>
      </div>

      {/* Live Preview + Quick Switcher */}
      <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr] gap-4 items-start">
        {/* Live Portrait Frame */}
        <div
          className={`rounded-2xl border p-3 flex flex-col items-center text-center gap-2 ${
            isNewYearPreview
              ? 'bg-linear-to-b from-[#0F172A] to-[#1E1B4B] border-amber-300/35 text-white'
              : 'bg-linear-to-b from-[#FCE4EC]/75 via-white to-[#FFF9FC] border-[#F8A8C5]/50 text-[#29232A]'
          }`}
        >
          <div className="w-full h-44 flex items-end justify-center overflow-hidden [mask-image:linear-gradient(to_bottom,black_90%,transparent_100%)]">
            <OwnerPortrait
              settings={settingsForm}
              theme={activeTheme}
              alt="Live Owner Portrait Preview"
              className="h-44 w-auto object-contain object-bottom"
            />
          </div>
          <div className="w-full pt-1 border-t border-black/5">
            <p className="text-[11px] font-semibold leading-tight">{activeAccessory.label}</p>
            <p
              className={`text-[10px] mt-0.5 ${
                isNewYearPreview ? 'text-amber-200/90' : 'text-[#89818A]'
              }`}
            >
              {activeMode === 'AUTO'
                ? `Auto-matched to ${activeThemeLabel} theme`
                : 'Manual override active'}
            </p>
          </div>
        </div>

        {/* Anytime Mode Switcher */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#29232A]">
              Quick Switch Anytime (Live Override or Auto)
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSelectMode('AUTO')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-all ${
                activeMode === 'AUTO'
                  ? 'bg-[#F43F78] text-white border-[#F43F78] shadow-xs'
                  : 'bg-white text-[#29232A] border-[#FCE4EC] hover:border-[#F8A8C5]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Follow Active Theme ({activeThemeLabel})
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5">
            {OWNER_ACCESSORIES.map((acc) => {
              const isSelectedOverride = activeMode === acc.id;
              const isCurrentlyRendered = activeAccessory.id === acc.id;

              return (
                <button
                  key={acc.id}
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSelectMode(acc.id)}
                  className={`text-left rounded-2xl p-2 border transition-all flex flex-col gap-2 ${
                    isSelectedOverride
                      ? 'bg-white border-[#F43F78] shadow-[0_10px_24px_-10px_rgba(244,63,120,0.32)] ring-1 ring-[#F43F78]/35'
                      : isCurrentlyRendered
                        ? 'bg-white border-[#F8A8C5] shadow-xs'
                        : 'bg-white/85 border-[#FCE4EC] hover:border-[#F8A8C5]'
                  }`}
                >
                  <div className="w-full h-24 rounded-xl bg-linear-to-b from-[#FCE4EC]/55 to-[#FFF9FC] flex items-end justify-center overflow-hidden pt-1">
                    <OwnerPortrait
                      settings={settingsForm}
                      overrideAccessoryId={acc.id}
                      alt={acc.label}
                      showShine={false}
                      className="h-22 w-auto object-contain object-bottom"
                    />
                  </div>
                  <div className="space-y-0.5 px-0.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-semibold text-[#29232A] truncate">
                        {acc.shortLabel}
                      </span>
                      {(isSelectedOverride || (activeMode === 'AUTO' && isCurrentlyRendered)) && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#F43F78] shrink-0" />
                      )}
                    </div>
                    <p className="text-[10px] text-[#89818A] leading-tight">{acc.kind}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Per-Theme Defaults */}
      <div className="rounded-2xl bg-white border border-[#FCE4EC] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#29232A]">
              Default Accessory Per Storefront Theme
            </p>
            <p className="text-[11px] text-[#89818A]">
              Used automatically whenever &ldquo;Follow Active Theme&rdquo; is enabled above.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleResetDefaults()}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#F43F78] hover:underline"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Defaults
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {THEME_ASSIGNMENT_ROWS.map((row) => {
            const val = settingsForm[row.field] || row.defaultAccessory;
            return (
              <div key={row.theme} className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#29232A]">
                  {row.label}
                </label>
                <select
                  value={val}
                  disabled={saving}
                  onChange={(e) =>
                    void handleThemeDefaultChange(
                      row.field,
                      e.target.value as OwnerAccessoryId,
                      row.label,
                    )
                  }
                  className="w-full rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2 text-xs text-[#29232A]"
                >
                  {OWNER_ACCESSORIES.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.shortLabel} — {acc.kind}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-[#89818A]">{row.helper}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
