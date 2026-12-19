import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { CheckCircle2, Music, Play, Square, Upload, Volume2 } from 'lucide-react';
import { authFetch, parseJsonResponse } from '../lib/firebase';
import { seasonalMusicSynth } from '../lib/seasonalMusicEngine';
import {
  BUILTIN_MUSIC_TRACKS,
  isSafeAudioUrl,
  type BusinessSettings,
  type MusicSourceType,
  type MusicThemeKey,
} from '../types';

interface AdminMusicSettingsCardProps {
  settingsForm: BusinessSettings;
  onChangeForm: (updater: (prev: BusinessSettings) => BusinessSettings) => void;
  onSaveMusic: (next: BusinessSettings) => Promise<void>;
  saving: boolean;
  isOwner: boolean;
}

const MUSIC_TABS: Array<{ key: MusicThemeKey; label: string; accent: string }> = [
  { key: 'CHRISTMAS', label: 'Christmas Song', accent: 'text-red-700' },
  { key: 'NEW_YEAR', label: 'New Year Song', accent: 'text-indigo-700' },
  { key: 'HOLIDAY', label: 'Holiday Song', accent: 'text-orange-700' },
];

export function AdminMusicSettingsCard({
  settingsForm,
  onChangeForm,
  onSaveMusic,
  saving,
  isOwner,
}: AdminMusicSettingsCardProps) {
  const [selectedTheme, setSelectedTheme] = useState<MusicThemeKey>('CHRISTMAS');
  const [previewingKey, setPreviewingKey] = useState<MusicThemeKey | null>(null);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreview = () => {
    seasonalMusicSynth.stop();
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setPreviewingKey(null);
  };

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, []);

  const getFields = (key: MusicThemeKey) => {
    if (key === 'CHRISTMAS') {
      return {
        source: (settingsForm.musicChristmasSource || 'BUILTIN') as MusicSourceType,
        trackId: settingsForm.musicChristmasTrackId || 'christmas-jingle',
        title: settingsForm.musicChristmasTitle ?? 'Jingle Bells',
        url: settingsForm.musicChristmasUrl || '',
      };
    }
    if (key === 'NEW_YEAR') {
      return {
        source: (settingsForm.musicNewYearSource || 'BUILTIN') as MusicSourceType,
        trackId: settingsForm.musicNewYearTrackId || 'newyear-auld',
        title: settingsForm.musicNewYearTitle ?? 'Auld Lang Syne',
        url: settingsForm.musicNewYearUrl || '',
      };
    }
    return {
      source: (settingsForm.musicHolidaySource || 'BUILTIN') as MusicSourceType,
      trackId: settingsForm.musicHolidayTrackId || 'holiday-joy',
      title: settingsForm.musicHolidayTitle ?? 'Joy to the World',
      url: settingsForm.musicHolidayUrl || '',
    };
  };

  const setFields = (
    key: MusicThemeKey,
    patch: Partial<{ source: MusicSourceType; trackId: string; title: string; url: string }>,
  ) => {
    onChangeForm((prev) => {
      if (key === 'CHRISTMAS') {
        return {
          ...prev,
          ...(patch.source !== undefined ? { musicChristmasSource: patch.source } : {}),
          ...(patch.trackId !== undefined ? { musicChristmasTrackId: patch.trackId } : {}),
          ...(patch.title !== undefined ? { musicChristmasTitle: patch.title } : {}),
          ...(patch.url !== undefined ? { musicChristmasUrl: patch.url } : {}),
        };
      }
      if (key === 'NEW_YEAR') {
        return {
          ...prev,
          ...(patch.source !== undefined ? { musicNewYearSource: patch.source } : {}),
          ...(patch.trackId !== undefined ? { musicNewYearTrackId: patch.trackId } : {}),
          ...(patch.title !== undefined ? { musicNewYearTitle: patch.title } : {}),
          ...(patch.url !== undefined ? { musicNewYearUrl: patch.url } : {}),
        };
      }
      return {
        ...prev,
        ...(patch.source !== undefined ? { musicHolidaySource: patch.source } : {}),
        ...(patch.trackId !== undefined ? { musicHolidayTrackId: patch.trackId } : {}),
        ...(patch.title !== undefined ? { musicHolidayTitle: patch.title } : {}),
        ...(patch.url !== undefined ? { musicHolidayUrl: patch.url } : {}),
      };
    });
  };

  const activeFields = getFields(selectedTheme);
  const volumePct = Math.min(100, Math.max(0, Number(settingsForm.musicVolume ?? 35)));
  const tracksForTheme = BUILTIN_MUSIC_TRACKS.filter((t) => t.theme === selectedTheme);
  const allTracksGrouped = BUILTIN_MUSIC_TRACKS;

  const handleTogglePreview = async () => {
    setErrorMsg('');
    if (previewingKey === selectedTheme) {
      stopPreview();
      return;
    }
    stopPreview();
    const vol01 = Math.min(1, Math.max(0.05, volumePct / 100));

    if (activeFields.source === 'URL') {
      const cleanUrl = activeFields.url.trim();
      if (!isSafeAudioUrl(cleanUrl)) {
        setErrorMsg('Please enter a valid http(s) audio URL (.mp3, .ogg, .wav, .m4a) to preview.');
        return;
      }
      const el = previewAudioRef.current || new Audio();
      previewAudioRef.current = el;
      el.loop = true;
      el.volume = vol01;
      el.src = cleanUrl;
      try {
        await el.play();
        setPreviewingKey(selectedTheme);
      } catch {
        setErrorMsg(
          'Could not play this audio URL directly. Make sure it is a direct .mp3/.ogg/.wav link that allows streaming.',
        );
      }
      return;
    }

    const ok = await seasonalMusicSynth.play(activeFields.trackId, vol01);
    if (ok) {
      setPreviewingKey(selectedTheme);
    } else {
      setErrorMsg('Audio playback was blocked by the browser. Click Preview again.');
    }
  };

  const handleUploadAudio = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setFeedback('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await authFetch('/api/uploads/audio', {
        method: 'POST',
        body: formData,
      });
      const json = await parseJsonResponse<{
        fileUrl?: string;
        fileName?: string;
        error?: string;
      }>(resp, 'Audio upload endpoint is unavailable on this deployment. Paste a direct HTTPS MP3 URL instead.');
      if (!resp.ok || !json?.fileUrl) {
        throw new Error(json?.error || 'Audio upload failed.');
      }
      const suggestedTitle = (json.fileName || file.name)
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim()
        .slice(0, 120);
      setFields(selectedTheme, {
        source: 'URL',
        url: json.fileUrl,
        ...(activeFields.title ? {} : { title: suggestedTitle }),
      });
      setFeedback('Audio uploaded! Click "Save Music Settings" to apply it to the live storefront.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload audio file.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveClick = async () => {
    setErrorMsg('');
    setFeedback('');
    for (const tab of MUSIC_TABS) {
      const f = getFields(tab.key);
      if (f.source === 'URL' && f.url.trim() && !isSafeAudioUrl(f.url)) {
        setSelectedTheme(tab.key);
        setErrorMsg(
          `Invalid URL for ${tab.label}. Use a direct https:// or http:// audio link (or switch to Built-in Melody).`,
        );
        return;
      }
    }
    try {
      await onSaveMusic(settingsForm);
      setFeedback('Seasonal background music settings saved and live!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save music settings.');
    }
  };

  return (
    <div className="rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#FCE4EC] flex items-center justify-center shrink-0">
            <Music className="w-4 h-4 text-[#F43F78]" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#29232A]">
              Seasonal Background Music
            </h3>
            <p className="text-[11px] text-[#89818A] leading-snug">
              Choose built-in classic festive melodies or add your own custom audio URL for Christmas, New Year, and Holiday themes.
            </p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#29232A] cursor-pointer shrink-0">
          <input
            type="checkbox"
            className="accent-[#F43F78]"
            checked={settingsForm.musicEnabled !== false}
            onChange={(e) =>
              onChangeForm((s) => ({ ...s, musicEnabled: e.target.checked }))
            }
          />
          <span>Music Enabled</span>
        </label>
      </div>

      {/* Global Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white rounded-2xl border border-[#FCE4EC] p-3.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-[#29232A]">
            <span className="inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-[#F43F78]" />
              Default Volume
            </span>
            <span className="font-mono text-[#F43F78]">{volumePct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={volumePct}
            onChange={(e) => {
              const nextVol = Number(e.target.value);
              onChangeForm((s) => ({ ...s, musicVolume: nextVol }));
              seasonalMusicSynth.setVolume(nextVol / 100);
              if (previewAudioRef.current) previewAudioRef.current.volume = nextVol / 100;
            }}
            className="w-full accent-[#F43F78] cursor-pointer"
          />
        </div>
        <label className="flex items-center gap-2.5 text-xs text-[#29232A] cursor-pointer sm:justify-end">
          <input
            type="checkbox"
            className="accent-[#F43F78]"
            checked={settingsForm.musicAutoPlay !== false}
            onChange={(e) =>
              onChangeForm((s) => ({ ...s, musicAutoPlay: e.target.checked }))
            }
          />
          <span>Auto-play on first visitor tap (visitors can pause anytime)</span>
        </label>
      </div>

      {/* Theme Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {MUSIC_TABS.map((t) => {
          const isSelected = selectedTheme === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                if (previewingKey && previewingKey !== t.key) stopPreview();
                setSelectedTheme(t.key);
                setErrorMsg('');
                setFeedback('');
              }}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-all ${
                isSelected
                  ? 'bg-white border-[#F43F78] text-[#F43F78] shadow-xs'
                  : 'bg-white/70 border-[#FCE4EC] text-[#29232A] hover:border-[#F8A8C5]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Per-Theme Editor */}
      <div className="bg-white rounded-2xl border border-[#FCE4EC] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-full bg-[#FFF9FC] border border-[#FCE4EC] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                stopPreview();
                setFields(selectedTheme, { source: 'BUILTIN' });
              }}
              className={`px-3 py-1.5 rounded-full transition-colors ${
                activeFields.source === 'BUILTIN'
                  ? 'bg-[#F43F78] text-white'
                  : 'text-[#89818A] hover:text-[#29232A]'
              }`}
            >
              Built-in Melody
            </button>
            <button
              type="button"
              onClick={() => {
                stopPreview();
                setFields(selectedTheme, { source: 'URL' });
              }}
              className={`px-3 py-1.5 rounded-full transition-colors ${
                activeFields.source === 'URL'
                  ? 'bg-[#F43F78] text-white'
                  : 'text-[#89818A] hover:text-[#29232A]'
              }`}
            >
              Custom Audio URL
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleTogglePreview()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#FCE4EC] bg-[#FFF9FC] text-xs font-semibold text-[#F43F78] hover:bg-[#FCE4EC]/50"
          >
            {previewingKey === selectedTheme ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                <span>Stop Preview</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                <span>Preview Song</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#29232A] mb-1">
              Display Song Title
            </label>
            <input
              type="text"
              maxLength={120}
              value={activeFields.title}
              onChange={(e) => setFields(selectedTheme, { title: e.target.value })}
              placeholder="e.g., Jingle Bells"
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs"
            />
          </div>

          {activeFields.source === 'BUILTIN' ? (
            <div>
              <label className="block text-xs font-medium text-[#29232A] mb-1">
                Built-in Track
              </label>
              <select
                value={activeFields.trackId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const meta = allTracksGrouped.find((t) => t.id === nextId);
                  setFields(selectedTheme, {
                    trackId: nextId,
                    ...(meta ? { title: meta.title } : {}),
                  });
                  if (previewingKey === selectedTheme) {
                    void seasonalMusicSynth.play(nextId, Math.max(0.05, volumePct / 100));
                  }
                }}
                className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs"
              >
                <optgroup label="Recommended for this theme">
                  {tracksForTheme.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} — {t.subtitle}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="All built-in seasonal melodies">
                  {allTracksGrouped
                    .filter((t) => t.theme !== selectedTheme)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} — {t.subtitle}
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-[#29232A] mb-1">
                Direct Audio File URL (.mp3, .ogg, .wav, .m4a)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={500}
                  value={activeFields.url}
                  onChange={(e) => setFields(selectedTheme, { url: e.target.value })}
                  placeholder="https://example.com/song.mp3"
                  className="flex-1 min-w-0 rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs"
                />
                {isOwner && (
                  <label className="px-3 py-2 rounded-full border border-[#FCE4EC] text-[11px] font-semibold cursor-pointer hover:bg-[#FCE4EC]/40 shrink-0 inline-flex items-center gap-1">
                    <Upload className="w-3 h-3" />
                    <span>{uploading ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept=".mp3,.ogg,.wav,.m4a,audio/*"
                      onChange={(e) => void handleUploadAudio(e)}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>
              <p className="text-[10px] text-[#89818A] mt-1">
                Tip: Direct HTTPS audio links work on both preview and published links. If a link fails to load, visitors automatically hear the built-in melody.
              </p>
            </div>
          )}
        </div>

        {errorMsg && <p className="text-xs font-medium text-red-600">{errorMsg}</p>}
        {feedback && (
          <p className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{feedback}</span>
          </p>
        )}

        <div className="flex items-center justify-between pt-1">
          <p className="text-[11px] text-[#89818A]">
            Normal theme stays silent. Music plays automatically whenever Christmas, New Year, or Holiday is active.
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveClick()}
            className="pink-btn-primary px-4 py-2 rounded-full text-xs font-semibold shrink-0 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Music Settings'}
          </button>
        </div>
      </div>
    </div>
  );
}
