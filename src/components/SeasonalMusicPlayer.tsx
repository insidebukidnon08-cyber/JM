import { useCallback, useEffect, useRef, useState } from 'react';
import { Music, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { seasonalMusicSynth } from '../lib/seasonalMusicEngine';
import {
  resolveThemeMusicConfig,
  type BusinessSettings,
  type SeasonalTheme,
} from '../types';

const MUTE_PREF_KEY = 'jms_music_user_paused_v1';

interface SeasonalMusicPlayerProps {
  settings: BusinessSettings;
  theme: SeasonalTheme;
}

export function SeasonalMusicPlayer({ settings, theme }: SeasonalMusicPlayerProps) {
  const musicEnabled = settings.musicEnabled !== false;
  const autoPlay = settings.musicAutoPlay !== false;
  const defaultVol = Math.min(100, Math.max(0, Number(settings.musicVolume ?? 35)));
  const config = resolveThemeMusicConfig(settings, theme);

  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(defaultVol);
  const [showSlider, setShowSlider] = useState(false);
  const [userPaused, setUserPaused] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MUTE_PREF_KEY) === '1';
    } catch {
      return false;
    }
  });

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const playingRef = useRef(false);
  const configRef = useRef(config);
  configRef.current = config;

  useEffect(() => {
    setVolume(defaultVol);
  }, [defaultVol]);

  const stopAll = useCallback(() => {
    seasonalMusicSynth.stop();
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    playingRef.current = false;
    setIsPlaying(false);
  }, []);

  const startPlayback = useCallback(async (volPercent: number): Promise<boolean> => {
    const activeCfg = configRef.current;
    if (!activeCfg) return false;
    const vol01 = Math.min(1, Math.max(0, volPercent / 100));

    seasonalMusicSynth.stop();
    if (audioElRef.current) {
      audioElRef.current.pause();
    }

    if (activeCfg.source === 'URL' && activeCfg.customUrl) {
      const el = audioElRef.current || new Audio();
      audioElRef.current = el;
      el.loop = true;
      el.volume = vol01;
      if (el.src !== activeCfg.customUrl && !el.src.endsWith(activeCfg.customUrl)) {
        el.src = activeCfg.customUrl;
      }
      try {
        await el.play();
        playingRef.current = true;
        setIsPlaying(true);
        return true;
      } catch {
        // Fallback smoothly to the built-in seasonal melody if custom URL fails or is blocked
        const ok = await seasonalMusicSynth.play(activeCfg.trackId, vol01);
        playingRef.current = ok;
        setIsPlaying(ok);
        return ok;
      }
    }

    const ok = await seasonalMusicSynth.play(activeCfg.trackId, vol01);
    playingRef.current = ok;
    setIsPlaying(ok);
    return ok;
  }, []);

  // Sync live volume changes without restarting playback
  useEffect(() => {
    const vol01 = Math.min(1, Math.max(0, volume / 100));
    seasonalMusicSynth.setVolume(vol01);
    if (audioElRef.current) {
      audioElRef.current.volume = vol01;
    }
  }, [volume]);

  // Stop on unmount, NORMAL theme, or when disabled by admin
  useEffect(() => {
    if (!musicEnabled || !config) {
      stopAll();
      return;
    }
    return () => {
      stopAll();
    };
  }, [musicEnabled, config?.theme, config?.source, config?.trackId, config?.customUrl, stopAll]);

  // Gentle auto-play on first visitor gesture if enabled and not manually paused
  useEffect(() => {
    if (!musicEnabled || !config || !autoPlay || userPaused) return;

    let cancelled = false;
    const tryStart = async () => {
      if (cancelled || playingRef.current) return;
      const ok = await startPlayback(volume);
      if (ok) {
        window.removeEventListener('pointerdown', tryStart);
        window.removeEventListener('keydown', tryStart);
      }
    };

    // Attempt immediate start (succeeds if browser already unlocked audio)
    void tryStart();
    window.addEventListener('pointerdown', tryStart, { passive: true });
    window.addEventListener('keydown', tryStart, { passive: true });

    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', tryStart);
      window.removeEventListener('keydown', tryStart);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musicEnabled, autoPlay, userPaused, config?.theme, config?.source, config?.trackId, config?.customUrl]);

  if (!musicEnabled || !config) return null;

  const handleTogglePlay = async () => {
    if (isPlaying) {
      stopAll();
      setUserPaused(true);
      try {
        localStorage.setItem(MUTE_PREF_KEY, '1');
      } catch {
        // ignore storage errors
      }
    } else {
      setUserPaused(false);
      try {
        localStorage.setItem(MUTE_PREF_KEY, '0');
      } catch {
        // ignore storage errors
      }
      await startPlayback(volume);
    }
  };

  const accentBg =
    theme === 'CHRISTMAS'
      ? 'bg-red-700 hover:bg-red-800 border-amber-300/60 text-white'
      : theme === 'NEW_YEAR'
        ? 'bg-slate-900 hover:bg-slate-800 border-amber-400/70 text-amber-100'
        : 'bg-orange-600 hover:bg-orange-700 border-amber-200/80 text-white';

  const cardTheme =
    theme === 'NEW_YEAR'
      ? 'bg-slate-900/92 text-amber-50 border-amber-400/40'
      : theme === 'CHRISTMAS'
        ? 'bg-white/95 text-[#1f2d24] border-red-200'
        : 'bg-white/95 text-[#29232A] border-amber-200';

  return (
    <div className="fixed bottom-22 md:bottom-6 left-4 sm:left-6 z-40 flex items-center gap-2">
      <div
        className={`flex items-center gap-2 rounded-full border pl-1.5 pr-3 py-1.5 shadow-lg backdrop-blur-md transition-all ${cardTheme}`}
      >
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          aria-label={isPlaying ? 'Pause background music' : 'Play background music'}
          className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 transition-transform active:scale-95 ${accentBg}`}
        >
          {isPlaying ? (
            <Pause className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setShowSlider((prev) => !prev)}
          className="flex items-center gap-1.5 text-left min-w-0 max-w-[140px] sm:max-w-[190px]"
          title={`${config.title} — click to adjust volume`}
        >
          <Music
            className={`w-3.5 h-3.5 shrink-0 ${
              isPlaying ? 'animate-pulse text-amber-500' : 'opacity-65'
            }`}
          />
          <span className="truncate text-[11px] font-semibold leading-tight">
            {config.title}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowSlider((prev) => !prev)}
          aria-label={volume === 0 ? 'Unmute volume' : 'Adjust volume'}
          className="p-1 rounded-full hover:bg-black/5 shrink-0"
        >
          {volume === 0 || !isPlaying ? (
            <VolumeX className="w-3.5 h-3.5 opacity-70" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 opacity-85" />
          )}
        </button>

        {showSlider && (
          <div className="flex items-center gap-1.5 pl-1 pr-1 border-l border-current/15">
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Music volume"
              className="w-16 sm:w-20 accent-[#F43F78] cursor-pointer"
            />
            <span className="text-[10px] font-mono w-7 text-right opacity-80">{volume}%</span>
          </div>
        )}
      </div>
    </div>
  );
}
