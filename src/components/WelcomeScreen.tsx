import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Facebook,
  Printer,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import {
  evaluateFbReturn,
  markFbPageOpened,
  readFbFollowState,
  type FbFollowState,
} from '../lib/fbFollowTracker';
import { OfficialSealEmblem, OfficialSealTrigger } from './OfficialVerifiedSeal';
import type { BusinessSettings, SeasonalTheme } from '../types';

interface WelcomeScreenProps {
  settings: BusinessSettings;
  theme?: SeasonalTheme;
  onEnterHome: () => void;
  onChooseWalkIn?: () => void;
  onOpenAdmin: () => void;
}

export function WelcomeScreen({
  settings,
  theme = 'NORMAL',
  onEnterHome,
  onChooseWalkIn,
  onOpenAdmin,
}: WelcomeScreenProps) {
  const [exiting, setExiting] = useState(false);
  const [fbState, setFbState] = useState<FbFollowState>(() => readFbFollowState());

  const businessName = settings.businessName || "JM's Layout and Printing Services";
  const logoUrl = settings.logoUrl || BUSINESS_LOGO_URL;
  const facebookUrl = settings.facebookPage || 'https://facebook.com/jmslayoutandprinting';
  const isNewYear = theme === 'NEW_YEAR';

  useEffect(() => {
    const syncReturn = () => {
      if (document.visibilityState === 'hidden') return;
      const updated = evaluateFbReturn();
      setFbState(updated);
    };
    window.addEventListener('focus', syncReturn);
    document.addEventListener('visibilitychange', syncReturn);
    return () => {
      window.removeEventListener('focus', syncReturn);
      document.removeEventListener('visibilitychange', syncReturn);
    };
  }, []);

  const handleJoinHome = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => {
      onEnterHome();
    }, 340);
  };

  const handleWalkIn = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => {
      if (onChooseWalkIn) {
        onChooseWalkIn();
      } else {
        onEnterHome();
      }
    }, 260);
  };

  const handleOpenFacebook = () => {
    const next = markFbPageOpened(facebookUrl);
    setFbState(next);
  };

  const bgClass =
    theme === 'CHRISTMAS'
      ? 'bg-linear-to-b from-[#DCFCE7]/70 via-[#FFFDF9] to-[#FCE4EC]/35'
      : theme === 'NEW_YEAR'
        ? 'bg-linear-to-b from-[#0F172A] via-[#1E1B4B] to-[#0B1120]'
        : theme === 'HOLIDAY'
          ? 'bg-linear-to-b from-[#FFEDD5]/85 via-[#FFFBF5] to-[#FCE4EC]/40'
          : 'bg-linear-to-b from-[#FCE4EC]/80 via-[#FFF9FC] to-[#FCE4EC]/50';

  return (
    <div
      className={`fixed inset-0 z-50 overflow-y-auto flex flex-col justify-between px-4 py-6 sm:px-8 sm:py-8 transition-all duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${bgClass} ${
        exiting ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-studio-title"
    >
      {/* Top Row: Studio Tag + Quick Admin Link */}
      <div className="relative z-10 max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <div
          className={`inline-flex items-center gap-2 text-xs font-medium tracking-wide ${
            isNewYear ? 'text-amber-200/90' : 'text-[#89818A]'
          }`}
        >
          <span>Welcome Display</span>
          <span aria-hidden="true" className={isNewYear ? 'text-amber-300' : 'text-[#F43F78]'}>
            ·
          </span>
          <span>2 Years of Service</span>
        </div>

        <button
          type="button"
          onClick={onOpenAdmin}
          className={`text-xs font-semibold px-3.5 py-1.5 rounded-full border transition-colors ${
            isNewYear
              ? 'border-amber-200/30 bg-white/10 text-[#FEF3C7] hover:bg-white/20'
              : 'border-[#FCE4EC] bg-white/80 text-[#89818A] hover:text-[#F43F78] hover:border-[#F8A8C5]'
          }`}
        >
          Admin Portal
        </button>
      </div>

      {/* Center Welcome Card */}
      <div className="relative z-10 max-w-2xl w-full mx-auto my-auto py-8 flex flex-col items-center text-center space-y-6 animate-fade-slide-up">
        {/* Glossy Brand Logo Seal */}
        <div className="relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className={`absolute w-36 h-36 sm:w-44 sm:h-44 rounded-full blur-2xl ${
              isNewYear ? 'bg-amber-400/25' : 'bg-[#F8A8C5]/55'
            }`}
          />
          <div
            className={`relative w-28 h-28 sm:w-32 sm:h-32 rounded-full p-1.5 shadow-[0_18px_42px_-12px_rgba(244,63,120,0.42)] border-2 ${
              isNewYear ? 'bg-white border-amber-300' : 'bg-white border-[#F8A8C5]'
            }`}
          >
            <img
              src={logoUrl}
              alt={`${businessName} logo`}
              referrerPolicy="no-referrer"
              className="w-full h-full rounded-full object-cover"
            />
          </div>
          <div className="absolute -bottom-3 -right-5 sm:-right-7 z-20">
            <OfficialSealEmblem size={64} />
          </div>
        </div>

        {/* Welcome Greeting */}
        <div className="space-y-3">
          <p
            className={`text-xs font-semibold tracking-[0.16em] uppercase ${
              isNewYear ? 'text-amber-300' : 'text-[#F43F78]'
            }`}
          >
            Welcome to Our Official Print Studio
          </p>
          <h1
            id="welcome-studio-title"
            className={`text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.1] text-balance ${
              isNewYear ? 'text-white' : 'text-[#29232A]'
            }`}
          >
            {businessName}
          </h1>
          <p
            className={`text-sm sm:text-base max-w-xl mx-auto leading-relaxed ${
              isNewYear ? 'text-slate-200' : 'text-[#5E5660]'
            }`}
          >
            {settings.tagline ||
              'Precision Layout, High-Resolution Print & Same-Day Finishing. Upload your designs, track live proofs, and order seamlessly online.'}
          </p>
          <div className="pt-1 flex justify-center">
            <OfficialSealTrigger settings={settings} variant="badge" isDark={isNewYear} />
          </div>
        </div>

        {/* Primary Choice: WALK IN vs ORDER */}
        <div className="w-full max-w-lg mx-auto space-y-3 pt-1">
          <p
            className={`text-[11px] font-bold uppercase tracking-[0.14em] ${
              isNewYear ? 'text-amber-200/90' : 'text-[#89818A]'
            }`}
          >
            Choose How You Want to Print
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleWalkIn}
              className={`group rounded-[24px] p-4 sm:p-5 text-left border-2 transition-all active:scale-[0.98] cursor-pointer ${
                isNewYear
                  ? 'bg-white/12 border-amber-300/60 hover:bg-white/20 text-white'
                  : 'bg-white border-[#F8A8C5] hover:border-[#F43F78] shadow-[0_12px_28px_-14px_rgba(244,63,120,0.35)] text-[#29232A]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center">
                  <Printer className="w-5 h-5" />
                </div>
                <ArrowRight className="w-4 h-4 text-[#F43F78] transition-transform group-hover:translate-x-0.5" />
              </div>
              <p className="text-base font-bold mt-3 tracking-tight">WALK IN</p>
              <p
                className={`text-xs mt-0.5 leading-snug ${
                  isNewYear ? 'text-slate-200' : 'text-[#6E606B]'
                }`}
              >
                Fast counter print — only your name &amp; images.
              </p>
            </button>

            <button
              type="button"
              onClick={handleJoinHome}
              className="group pink-btn-primary rounded-[24px] p-4 sm:p-5 text-left transition-all active:scale-[0.98] cursor-pointer"
            >
              <div className="relative z-10 flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-full bg-white/25 text-white flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <ArrowRight className="w-4 h-4 text-white transition-transform group-hover:translate-x-0.5" />
              </div>
              <p className="relative z-10 text-base font-bold mt-3 tracking-tight text-white">
                ORDER
              </p>
              <p className="relative z-10 text-xs mt-0.5 leading-snug text-white/90">
                Full catalog, custom specs, pickup or delivery.
              </p>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-center pt-1">
          <a
            href={facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleOpenFacebook}
            className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold border transition-colors ${
              fbState.status === 'CHECKED'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : isNewYear
                  ? 'bg-white/12 border-amber-200/35 text-white hover:bg-white/20'
                  : 'bg-white border-[#FCE4EC] text-[#1877F2] hover:border-[#1877F2]/40 shadow-xs'
            }`}
          >
            {fbState.status === 'CHECKED' ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Facebook Visit Checked</span>
              </>
            ) : (
              <>
                <Facebook className="w-4 h-4" />
                <span>Follow Our Facebook Page</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-75" />
              </>
            )}
          </a>
        </div>

        {fbState.status === 'WAITING_RETURN' && (
          <p
            className={`text-xs font-medium ${
              isNewYear ? 'text-amber-200' : 'text-[#F43F78]'
            }`}
          >
            Facebook Page opened — tap Follow &amp; grab your promo code in our Bio, then come right back!
          </p>
        )}
        {fbState.status === 'CHECKED' && (
          <p
            className={`text-xs font-medium ${
              isNewYear ? 'text-emerald-300' : 'text-emerald-700'
            }`}
          >
            Facebook visit recorded — your promo eligibility will be pre-checked at Checkout.
          </p>
        )}
      </div>

      {/* Bottom Trust Strip */}
      <div
        className={`relative z-10 max-w-4xl w-full mx-auto pt-4 border-t flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs ${
          isNewYear
            ? 'border-white/10 text-slate-300'
            : 'border-[#F8A8C5]/35 text-[#89818A]'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#F43F78]" />
          DTI Registered Print Studio
        </span>
        <span aria-hidden="true">·</span>
        <span>Store Pickup, COD, GCash &amp; MariBank</span>
        <span aria-hidden="true">·</span>
        <span>Owner: Jay Matt E. Catalan</span>
      </div>
    </div>
  );
}
