import { useEffect, useId, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Facebook,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import type { BusinessSettings } from '../types';

export interface SealVerificationResult {
  verified: boolean;
  registryId: string;
  businessName: string;
  ownerName: string;
  host: string;
  officialHost: string;
  algorithm: string;
  issuedAt: string;
  registeredSince: string;
  fingerprint: string;
  signaturePrefix: string;
  year: number;
}

function buildScallopPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  lobes: number,
): string {
  const steps = lobes * 12;
  const parts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2 - Math.PI / 2;
    const wave = Math.cos(angle * lobes);
    const r = innerR + (outerR - innerR) * ((wave + 1) / 2);
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    parts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

function buildGuillocheRingPath(
  cx: number,
  cy: number,
  baseR: number,
  amp: number,
  freq: number,
): string {
  const steps = 240;
  const parts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const r = baseR + amp * Math.sin(t * freq);
    const x = cx + r * Math.cos(t);
    const y = cy + r * Math.sin(t);
    parts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

interface OfficialSealEmblemProps {
  size?: number;
  className?: string;
}

/**
 * Bespoke guilloché security rosette seal for JM's Layout and Printing Services.
 */
export function OfficialSealEmblem({ size = 160, className = '' }: OfficialSealEmblemProps) {
  const uid = useId().replace(/:/g, '');
  const goldGradId = `seal-gold-${uid}`;
  const goldDarkGradId = `seal-gold-dark-${uid}`;
  const roseGradId = `seal-rose-${uid}`;
  const coreGradId = `seal-core-${uid}`;
  const sheenId = `seal-sheen-${uid}`;
  const sweepGradId = `seal-sweep-${uid}`;
  const textRingId = `seal-ring-${uid}`;
  const textRingBottomId = `seal-ring-bot-${uid}`;
  const clipId = `seal-clip-${uid}`;
  const innerShadowId = `seal-emboss-${uid}`;

  const paths = useMemo(() => {
    const ticks: { x1: string; y1: string; x2: string; y2: string }[] = [];
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const r1 = 83.2;
      const r2 = i % 5 === 0 ? 79.4 : 80.8;
      ticks.push({
        x1: (100 + r1 * Math.cos(a)).toFixed(2),
        y1: (100 + r1 * Math.sin(a)).toFixed(2),
        x2: (100 + r2 * Math.cos(a)).toFixed(2),
        y2: (100 + r2 * Math.sin(a)).toFixed(2),
      });
    }
    return {
      outerScallop: buildScallopPath(100, 100, 97.5, 89.2, 36),
      outerBevel: buildScallopPath(100, 100, 93.2, 86.2, 36),
      innerBead: buildScallopPath(100, 100, 84.5, 81.2, 48),
      guillocheA: buildGuillocheRingPath(100, 100, 71.5, 2.5, 24),
      guillocheB: buildGuillocheRingPath(100, 100, 68.2, 2.3, 24),
      guillocheC: buildGuillocheRingPath(100, 100, 56.5, 1.3, 36),
      ticks,
    };
  }, []);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      className={`select-none shrink-0 drop-shadow-[0_14px_28px_rgba(120,53,15,0.28)] ${className}`}
      role="img"
      aria-label="Official Verified Seal — JM's Layout and Printing Services"
    >
      <defs>
        <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="16%" stopColor="#FCD34D" />
          <stop offset="34%" stopColor="#B45309" />
          <stop offset="52%" stopColor="#FEF08A" />
          <stop offset="70%" stopColor="#D97706" />
          <stop offset="86%" stopColor="#78350F" />
          <stop offset="100%" stopColor="#FBBF24" />
        </linearGradient>
        <linearGradient id={goldDarkGradId} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#78350F" />
          <stop offset="35%" stopColor="#F59E0B" />
          <stop offset="68%" stopColor="#FEF3C7" />
          <stop offset="100%" stopColor="#92400E" />
        </linearGradient>
        <linearGradient id={roseGradId} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="40%" stopColor="#E11D48" />
          <stop offset="76%" stopColor="#BE123C" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <radialGradient id={coreGradId} cx="32%" cy="26%" r="74%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="42%" stopColor="#FFF7ED" />
          <stop offset="78%" stopColor="#FCE4EC" />
          <stop offset="100%" stopColor="#F48FB1" />
        </radialGradient>
        <linearGradient id={sheenId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.52)" />
          <stop offset="38%" stopColor="rgba(255,255,255,0.08)" />
          <stop offset="62%" stopColor="rgba(0,0,0,0.08)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.22)" />
        </linearGradient>
        <linearGradient id={sweepGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="rgba(255,255,255,0)" />
          <stop offset="28%" stopColor="rgba(255,251,235,0.18)" />
          <stop offset="48%" stopColor="rgba(255,255,255,0.88)" />
          <stop offset="56%" stopColor="rgba(254,243,199,0.55)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>
        <filter id={innerShadowId} x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#78350F" floodOpacity="0.45" />
        </filter>
        <clipPath id={clipId}>
          <path d={paths.outerScallop} />
        </clipPath>
        <path
          id={textRingId}
          d="M 100,100 m -62.5,0 a 62.5,62.5 0 1,1 125,0"
        />
        <path
          id={textRingBottomId}
          d="M 100,100 m -63,0 a 63,63 0 1,0 126,0"
        />
      </defs>

      <g clipPath={`url(#${clipId})`}>
        {/* Outer scalloped metallic gold seal with dual bevel */}
        <path d={paths.outerScallop} fill={`url(#${goldGradId})`} />
        <path d={paths.outerBevel} fill={`url(#${goldDarkGradId})`} opacity="0.55" />

        {/* Minted coin edge reeding ticks */}
        <g stroke="#FFFBEB" strokeWidth="0.8" opacity="0.65">
          {paths.ticks.map((t, i) => (
            <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />
          ))}
        </g>

        {/* Inner recessed crimson-rose enamel ring */}
        <path d={paths.innerBead} fill={`url(#${goldGradId})`} />
        <circle cx="100" cy="100" r="78.5" fill={`url(#${roseGradId})`} />
        <circle cx="100" cy="100" r="77.2" fill="none" stroke="#FEF3C7" strokeWidth="1.2" opacity="0.88" />

        {/* Fine guilloché anti-counterfeit lattice */}
        <path d={paths.guillocheA} fill="none" stroke="#FDE68A" strokeWidth="0.7" opacity="0.62" />
        <path d={paths.guillocheB} fill="none" stroke="#FFF1F2" strokeWidth="0.6" opacity="0.48" />
        <path d={paths.guillocheC} fill="none" stroke="#FDE68A" strokeWidth="0.6" opacity="0.42" />

        {/* Official top arc lettering */}
        <text
          fill="#FFFBEB"
          fontSize="8.8"
          fontWeight="700"
          letterSpacing="2.05"
          style={{ fontFamily: "'Poppins', system-ui, sans-serif" }}
        >
          <textPath href={`#${textRingId}`} startOffset="50%" textAnchor="middle">
            ★ OFFICIAL VERIFIED ★
          </textPath>
        </text>

        {/* Official bottom arc lettering */}
        <text
          fill="#FEF3C7"
          fontSize="7.4"
          fontWeight="700"
          letterSpacing="1.65"
          style={{ fontFamily: "'Poppins', system-ui, sans-serif" }}
        >
          <textPath href={`#${textRingBottomId}`} startOffset="50%" textAnchor="middle">
            JM&apos;S LAYOUT &amp; PRINTING
          </textPath>
        </text>

        {/* Side micro stars */}
        <circle cx="34.5" cy="100" r="2.1" fill="#FEF3C7" />
        <circle cx="165.5" cy="100" r="2.1" fill="#FEF3C7" />

        {/* Inner embossed metallic gold medallion */}
        <circle cx="100" cy="100" r="51" fill={`url(#${goldDarkGradId})`} filter={`url(#${innerShadowId})`} />
        <circle cx="100" cy="100" r="48.5" fill={`url(#${goldGradId})`} />
        <circle cx="100" cy="100" r="43.5" fill={`url(#${coreGradId})`} />
        <circle
          cx="100"
          cy="100"
          r="39.5"
          fill="none"
          stroke="#B45309"
          strokeWidth="0.9"
          strokeDasharray="2.2 2.2"
          opacity="0.72"
        />

        {/* Central embossed shield + crisp check */}
        <path
          d="M100 66.5 L123 75.5 V95.5 C123 112.5 113.4 125.6 100 132 C86.6 125.6 77 112.5 77 95.5 V75.5 Z"
          fill={`url(#${roseGradId})`}
          stroke={`url(#${goldGradId})`}
          strokeWidth="2.8"
          strokeLinejoin="round"
          filter={`url(#${innerShadowId})`}
        />
        <path
          d="M90.2 98.8 L97.2 106 L111.8 90.6"
          fill="none"
          stroke="#FFFBEB"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Engraved micro year & seal mark */}
        <text
          x="100"
          y="141.5"
          textAnchor="middle"
          fill="#881337"
          fontSize="6.7"
          fontWeight="700"
          letterSpacing="1.6"
          style={{ fontFamily: "'JetBrains Mono', monospace" }}
        >
          EST. 2024 · PH
        </text>

        {/* Top ambient metallic bevel sheen */}
        <circle cx="100" cy="100" r="95" fill={`url(#${sheenId})`} pointerEvents="none" />

        {/* Animated diagonal holographic shine sweep */}
        <rect
          x="-60"
          y="-40"
          width="68"
          height="280"
          fill={`url(#${sweepGradId})`}
          className="official-seal-shine"
          pointerEvents="none"
        />
      </g>
    </svg>
  );
}

interface OfficialSealModalProps {
  open: boolean;
  onClose: () => void;
  settings: BusinessSettings;
}

export function OfficialSealModal({ open, onClose, settings }: OfficialSealModalProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SealVerificationResult | null>(null);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedSig, setCopiedSig] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');

    fetch('/api/site/verify-seal', { cache: 'no-store' })
      .then(async (resp) => {
        if (!resp.ok) throw new Error('Unable to reach the authenticity verification server.');
        const data = (await resp.json()) as SealVerificationResult;
        if (active) {
          const browserHost = window.location.host.toLowerCase();
          const hostMatchesBrowser =
            !data.host ||
            data.host.toLowerCase() === browserHost ||
            browserHost.startsWith('localhost:') ||
            browserHost.startsWith('127.0.0.1:');
          setResult({
            ...data,
            verified: Boolean(data.verified && hostMatchesBrowser),
          });
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Verification failed.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => {
      active = false;
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, onClose]);

  if (!open) return null;

  const businessName = settings.businessName || "JM's Layout and Printing Services";
  const facebookUrl = settings.facebookPage || 'https://facebook.com/jmslayoutandprinting';
  const currentHost = typeof window !== 'undefined' ? window.location.host : '';

  const handleCopy = async (text: string, type: 'id' | 'sig') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'id') {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 1800);
      } else {
        setCopiedSig(true);
        setTimeout(() => setCopiedSig(false), 1800);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#29232A]/60 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="official-certificate-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg rounded-[28px] bg-[#FFFDF9] border border-[#F59E0B]/40 shadow-[0_28px_80px_-18px_rgba(41,35,42,0.55)] overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top metallic hairline accent */}
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-linear-to-r from-[#B45309] via-[#FDE68A] via-50% to-[#F43F78]"
        />

        <button
          type="button"
          onClick={onClose}
          aria-label="Close certificate"
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/90 border border-[#FCE4EC] flex items-center justify-center text-[#89818A] hover:text-[#29232A] hover:border-[#F8A8C5] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-6 sm:p-8 space-y-6">
          {/* Header with Large Official Seal */}
          <div className="flex flex-col items-center text-center space-y-3">
            <OfficialSealEmblem size={172} />
            <div className="space-y-1">
              <p className="text-[11px] font-semibold tracking-[0.18em] uppercase text-[#B45309]">
                Official Digital Authenticity Seal
              </p>
              <h2
                id="official-certificate-title"
                className="text-xl sm:text-2xl font-semibold text-[#29232A] tracking-tight"
              >
                {businessName}
              </h2>
              <p className="text-xs text-[#89818A]">
                Owner &amp; Founder: <strong className="text-[#29232A]">Jay Matt E. Catalan</strong>
              </p>
            </div>
          </div>

          {/* Live Verification Banner */}
          {loading ? (
            <div className="rounded-2xl border border-[#FCE4EC] bg-white px-4 py-3.5 text-center text-xs text-[#89818A]">
              Checking live server cryptographic signature...
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 flex items-start gap-2.5 text-xs text-amber-900">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <div>
                <p className="font-semibold">Live Signature Check Unavailable</p>
                <p className="mt-0.5 text-amber-800">{error}</p>
              </div>
            </div>
          ) : result?.verified ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3.5 flex items-start gap-2.5 text-xs text-emerald-900">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <div>
                <p className="font-semibold">Authentic Official Website Confirmed</p>
                <p className="mt-0.5 text-emerald-800">
                  Signed live by our server with {result.algorithm} for{' '}
                  <span className="font-mono font-medium">{currentHost}</span>.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 flex items-start gap-2.5 text-xs text-red-900">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <div>
                <p className="font-semibold">Domain Mismatch Warning</p>
                <p className="mt-0.5">
                  This domain does not match our official signed host. Do not send payments until verified on our official Facebook page.
                </p>
              </div>
            </div>
          )}

          {/* Certificate Details */}
          <div className="divide-y divide-[#FCE4EC] border-y border-[#FCE4EC] text-xs">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[#89818A]">Official Registry ID</span>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono font-semibold text-[#29232A] truncate">
                  {result?.registryId || '—'}
                </span>
                {result?.registryId && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(result.registryId, 'id')}
                    className="p-1 rounded-md hover:bg-[#FCE4EC]/60 text-[#89818A] hover:text-[#F43F78] cursor-pointer"
                    aria-label="Copy Registry ID"
                  >
                    {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[#89818A]">Verified Domain</span>
              <span className="font-mono font-medium text-[#29232A] truncate max-w-[60%]">
                {currentHost || '—'}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[#89818A]">Signature Fingerprint</span>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono text-[11px] font-semibold text-[#B45309] truncate">
                  {result?.fingerprint || '—'}
                </span>
                {result?.signaturePrefix && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(result.signaturePrefix, 'sig')}
                    className="p-1 rounded-md hover:bg-[#FCE4EC]/60 text-[#89818A] hover:text-[#F43F78] cursor-pointer"
                    aria-label="Copy signature fingerprint"
                  >
                    {copiedSig ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[#89818A]">Official Contact</span>
              <span className="font-medium text-[#29232A] tabular-nums">
                {settings.contactNumber}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[#89818A]">Official Studio Logo</span>
              <img
                src={settings.logoUrl || BUSINESS_LOGO_URL}
                alt={businessName}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-full object-cover border border-[#F8A8C5]"
              />
            </div>
          </div>

          {/* Anti-Imitation Guidance */}
          <div className="space-y-2.5 text-[11px] leading-relaxed text-[#5E5660]">
            <div className="flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-[#B45309] shrink-0 mt-0.5" />
              <p>
                Fake copycat pages cannot generate our live server-signed HMAC-SHA256 fingerprint. Always verify the website address and check our official Facebook page before paying via GCash or MariBank.
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <a
              href={facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-[#FCE4EC] bg-white text-xs font-semibold text-[#1877F2] hover:border-[#1877F2]/40 transition-colors"
            >
              <Facebook className="w-4 h-4" />
              <span>Confirm on Official Page</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="pink-btn-primary px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface OfficialSealTriggerProps {
  settings: BusinessSettings;
  variant?: 'inline' | 'badge' | 'card';
  isDark?: boolean;
}

/**
 * Interactive trigger displaying JM's Official Verified Seal and opening the live signed certificate modal.
 */
export function OfficialSealTrigger({
  settings,
  variant = 'badge',
  isDark = false,
}: OfficialSealTriggerProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {variant === 'inline' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Click to verify this official JM's Layout and Printing Services website"
          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold transition-opacity hover:opacity-85 cursor-pointer whitespace-nowrap shrink-0 ${
            isDark ? 'text-amber-300' : 'text-[#B45309]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Official</span>
        </button>
      ) : variant === 'card' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group w-full sm:w-auto inline-flex items-center gap-3.5 rounded-2xl bg-[#FFFDF9] border border-[#F59E0B]/45 hover:border-[#F59E0B] px-4 py-3 text-left shadow-[0_10px_28px_-14px_rgba(180,83,9,0.28)] transition-all cursor-pointer"
        >
          <OfficialSealEmblem
            size={76}
            className="transition-transform duration-300 group-hover:scale-105"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#29232A] flex items-center gap-1.5">
              <span>Official Verified Studio</span>
            </p>
            <p className="text-[11px] text-[#89818A] mt-0.5">
              Click to inspect live authenticity seal
            </p>
          </div>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
            isDark
              ? 'border-amber-300/40 bg-amber-300/12 text-amber-200 hover:bg-amber-300/20'
              : 'border-[#F59E0B]/40 bg-[#FFFDF7] text-[#92400E] hover:border-[#F59E0B] shadow-xs'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Official Verified Seal</span>
        </button>
      )}
      <OfficialSealModal open={open} onClose={() => setOpen(false)} settings={settings} />
    </>
  );
}
