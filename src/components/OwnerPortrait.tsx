import { useEffect, useId, useState } from 'react';
import {
  OWNER_ACCESSORIES,
  resolveOwnerAccessory,
  type BusinessSettings,
  type OwnerAccessoryId,
  type SeasonalTheme,
} from '../types';

interface OwnerPortraitProps {
  settings: BusinessSettings;
  theme?: SeasonalTheme;
  overrideAccessoryId?: OwnerAccessoryId;
  alt?: string;
  className?: string;
  showShine?: boolean;
}

const cutoutCache = new Map<string, string>();
const inFlightCutouts = new Map<string, Promise<string>>();

function removeStudioWhiteBackground(src: string): Promise<string> {
  const cached = cutoutCache.get(src);
  if (cached) return Promise.resolve(cached);

  const pending = inFlightCutouts.get(src);
  if (pending) return pending;

  const task = new Promise<string>((resolve) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      resolve(src);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    img.onload = () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h) {
          resolve(src);
          return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(src);
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;
        const total = w * h;

        const visited = new Uint8Array(total);
        const cleared = new Uint8Array(total);
        const queue = new Int32Array(total);
        let head = 0;
        let tail = 0;

        const isNeutralSeed = (idx: number): boolean => {
          const p = idx * 4;
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
          const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
          return minC >= 228 && maxC - minC <= 28;
        };

        const isNeutralBg = (idx: number): boolean => {
          const p = idx * 4;
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
          const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
          return minC >= 216 && maxC - minC <= 32;
        };

        const enqueue = (idx: number) => {
          if (visited[idx]) return;
          visited[idx] = 1;
          queue[tail++] = idx;
        };

        // Seed flood-fill from all 4 outer borders so interior whites (bandana paisley, pearls, eyes) stay intact
        for (let x = 0; x < w; x++) {
          const topIdx = x;
          if (isNeutralSeed(topIdx)) enqueue(topIdx);
          const bottomIdx = (h - 1) * w + x;
          if (isNeutralSeed(bottomIdx)) enqueue(bottomIdx);
        }
        for (let y = 1; y < h - 1; y++) {
          const leftIdx = y * w;
          if (isNeutralSeed(leftIdx)) enqueue(leftIdx);
          const rightIdx = y * w + (w - 1);
          if (isNeutralSeed(rightIdx)) enqueue(rightIdx);
        }

        while (head < tail) {
          const idx = queue[head++];
          if (!isNeutralBg(idx)) continue;

          cleared[idx] = 1;
          data[idx * 4 + 3] = 0;

          const x = idx % w;
          const y = (idx - x) / w;

          if (x > 0 && !visited[idx - 1]) enqueue(idx - 1);
          if (x < w - 1 && !visited[idx + 1]) enqueue(idx + 1);
          if (y > 0 && !visited[idx - w]) enqueue(idx - w);
          if (y < h - 1 && !visited[idx + w]) enqueue(idx + w);
        }

        // Gentle 1px edge defringe & feathering so dark themes (New Year midnight) show zero white halo
        for (let y = 1; y < h - 1; y++) {
          const rowOffset = y * w;
          for (let x = 1; x < w - 1; x++) {
            const idx = rowOffset + x;
            if (cleared[idx]) continue;

            const touchesTransparent =
              cleared[idx - 1] ||
              cleared[idx + 1] ||
              cleared[idx - w] ||
              cleared[idx + w];

            if (!touchesTransparent) continue;

            const p = idx * 4;
            const r = data[p];
            const g = data[p + 1];
            const b = data[p + 2];
            const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
            const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;

            if (minC >= 182 && maxC - minC <= 38) {
              const t = Math.max(0, Math.min(1, (242 - minC) / 60));
              data[p + 3] = Math.round(data[p + 3] * t);
              // De-white foreground fringe slightly
              data[p] = Math.max(0, Math.round(r * 0.85));
              data[p + 1] = Math.max(0, Math.round(g * 0.85));
              data[p + 2] = Math.max(0, Math.round(b * 0.85));
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);
        const resultUrl = canvas.toDataURL('image/png');
        cutoutCache.set(src, resultUrl);
        resolve(resultUrl);
      } catch {
        resolve(src);
      }
    };

    img.onerror = () => resolve(src);
    img.src = src;
  }).finally(() => {
    inFlightCutouts.delete(src);
  });

  inFlightCutouts.set(src, task);
  return task;
}

export function OwnerPortrait({
  settings,
  theme,
  overrideAccessoryId,
  alt = "Jay Matt E. Catalan - Owner of JM's Layout and Printing Services",
  className = '',
  showShine = true,
}: OwnerPortraitProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const option =
    (overrideAccessoryId && OWNER_ACCESSORIES.find((a) => a.id === overrideAccessoryId)) ||
    resolveOwnerAccessory(settings, theme);

  const initialSrc = option.needsWhiteCutout
    ? cutoutCache.get(option.imageUrl) || ''
    : option.imageUrl;

  const [resolvedSrc, setResolvedSrc] = useState<string>(initialSrc);

  useEffect(() => {
    let active = true;

    if (!option.needsWhiteCutout) {
      setResolvedSrc(option.imageUrl);
      return;
    }

    const cached = cutoutCache.get(option.imageUrl);
    if (cached) {
      setResolvedSrc(cached);
      return;
    }

    setResolvedSrc('');
    void removeStudioWhiteBackground(option.imageUrl).then((dataUrl) => {
      if (active) {
        setResolvedSrc(dataUrl);
      }
    });

    return () => {
      active = false;
    };
  }, [option.imageUrl, option.needsWhiteCutout]);

  if (!resolvedSrc) {
    return (
      <img
        src={option.imageUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        className={`${className} opacity-0 transition-opacity duration-200`}
      />
    );
  }

  if (!showShine) {
    return (
      <img
        src={resolvedSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        className={`${className} opacity-100 transition-opacity duration-200`}
      />
    );
  }

  const filterId = `owner-alpha-filter-${reactId}`;
  const maskId = `owner-alpha-mask-${reactId}`;
  const gradId = `owner-shine-grad-${reactId}`;

  return (
    <span className="relative inline-flex items-end justify-center max-w-full overflow-hidden">
      <img
        src={resolvedSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        className={`${className} opacity-100 transition-opacity duration-200`}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 100 150"
        preserveAspectRatio="xMidYMax meet"
        className="pointer-events-none absolute inset-0 w-full h-full mix-blend-screen"
      >
        <defs>
          <filter id={filterId} colorInterpolationFilters="sRGB">
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"
            />
          </filter>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="150">
            <image
              href={resolvedSrc}
              x="0"
              y="0"
              width="100"
              height="150"
              preserveAspectRatio="xMidYMax meet"
              filter={`url(#${filterId})`}
            />
          </mask>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="28%" stopColor="#FFFFFF" stopOpacity="0.12" />
            <stop offset="50%" stopColor="#FFF7FB" stopOpacity="0.52" />
            <stop offset="72%" stopColor="#FFFFFF" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g mask={`url(#${maskId})`}>
          <g className="owner-portrait-shine-beam">
            <rect
              x="-24"
              y="-30"
              width="48"
              height="220"
              transform="rotate(22 50 75)"
              fill={`url(#${gradId})`}
            />
          </g>
        </g>
      </svg>
    </span>
  );
}
