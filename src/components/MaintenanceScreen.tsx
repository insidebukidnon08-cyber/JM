import { Clock, Heart, Lock, MessageCircle, Phone, Sparkles, X } from 'lucide-react';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import type { BusinessSettings } from '../types';

interface MaintenanceScreenProps {
  settings: BusinessSettings;
  onOpenAdmin: () => void;
  isPreview?: boolean;
  onClosePreview?: () => void;
}

export function MaintenanceScreen({
  settings,
  onOpenAdmin,
  isPreview = false,
  onClosePreview,
}: MaintenanceScreenProps) {
  const title = (settings.maintenanceTitle || '').trim() || "We'll Be Right Back!";
  const message =
    (settings.maintenanceMessage || '').trim() ||
    "JM's Layout and Printing Services is getting a little refresh to serve you even better. Thank you so much for your patience—we can't wait to print with you again!";
  const eta = (settings.maintenanceEta || '').trim();
  const logoUrl = settings.logoUrl || BUSINESS_LOGO_URL;
  const messengerUrl = settings.messengerUrl || 'https://m.me/';
  const facebookUrl = settings.facebookPage || '';
  const contactPhone = settings.contactNumber || '';

  return (
    <div
      className={`${
        isPreview ? 'fixed inset-0 z-50 overflow-y-auto' : 'min-h-screen'
      } relative flex items-center justify-center px-4 py-12 overflow-hidden`}
      style={{
        background:
          'radial-gradient(circle at 18% 16%, rgba(255, 214, 231, 0.92) 0%, rgba(255, 244, 248, 0.95) 38%, rgba(255, 249, 252, 1) 70%), linear-gradient(145deg, #FFF5F9 0%, #FFE6F0 48%, #FFF9FC 100%)',
      }}
    >
      {/* Dreamy Soft-Pink Floating Bokeh Orbs */}
      <div
        aria-hidden="true"
        className="maintenance-orb pointer-events-none fixed -top-24 -left-20 w-80 h-80 sm:w-[26rem] sm:h-[26rem] rounded-full blur-3xl opacity-65"
        style={{ background: 'radial-gradient(circle, #F9A8D4 0%, rgba(252,228,236,0) 70%)' }}
      />
      <div
        aria-hidden="true"
        className="maintenance-orb-slow pointer-events-none fixed -bottom-28 -right-24 w-96 h-96 sm:w-[30rem] sm:h-[30rem] rounded-full blur-3xl opacity-60"
        style={{ background: 'radial-gradient(circle, #FBCFE8 0%, rgba(244,63,120,0.14) 55%, transparent 72%)' }}
      />
      <div
        aria-hidden="true"
        className="maintenance-orb pointer-events-none fixed top-1/3 right-12 w-44 h-44 rounded-full blur-2xl opacity-45"
        style={{ background: 'radial-gradient(circle, #FDE2E4 0%, transparent 72%)' }}
      />

      {/* Subtle Floating Sparkle Accents */}
      <Sparkles
        aria-hidden="true"
        className="maintenance-petal pointer-events-none absolute top-14 left-[12%] w-6 h-6 text-[#F472B6]/60 hidden sm:block"
      />
      <Heart
        aria-hidden="true"
        className="maintenance-petal pointer-events-none absolute bottom-16 left-[16%] w-5 h-5 text-[#F43F78]/35 fill-[#FBCFE8]/60 hidden sm:block"
      />
      <Sparkles
        aria-hidden="true"
        className="maintenance-petal pointer-events-none absolute top-24 right-[14%] w-5 h-5 text-[#EC4899]/50 hidden sm:block"
      />
      <Heart
        aria-hidden="true"
        className="maintenance-petal pointer-events-none absolute bottom-20 right-[15%] w-6 h-6 text-[#F472B6]/40 fill-[#FCE4EC]/70 hidden sm:block"
      />

      {isPreview && onClosePreview && (
        <button
          type="button"
          onClick={onClosePreview}
          className="fixed top-5 right-5 z-50 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/95 border border-[#F8A8C5] text-xs font-semibold text-[#D81B60] shadow-lg hover:bg-[#FCE4EC]/50 cursor-pointer"
        >
          <X className="w-4 h-4" />
          <span>Close Preview</span>
        </button>
      )}

      {/* Main Frosted-Glass Aesthetic Pink Card */}
      <main className="relative z-10 w-full max-w-lg animate-fade-slide-up">
        <div
          className="relative rounded-[34px] border border-white/90 px-6 py-9 sm:px-10 sm:py-11 text-center backdrop-blur-xl"
          style={{
            background:
              'linear-gradient(160deg, rgba(255,255,255,0.88) 0%, rgba(255,244,248,0.82) 100%)',
            boxShadow:
              '0 28px 70px -24px rgba(244, 63, 120, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.96)',
          }}
        >
          {/* Logo with Blush Glow Ring */}
          <div className="relative mx-auto w-24 h-24 sm:w-28 sm:h-28 mb-6 flex items-center justify-center">
            <span
              aria-hidden="true"
              className="maintenance-ring absolute inset-0 rounded-full bg-gradient-to-tr from-[#FBCFE8] via-[#FCE4EC] to-[#F9A8D4]"
            />
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border-[3px] border-white bg-white shadow-md">
              <img
                src={logoUrl}
                alt={settings.businessName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <span className="absolute -bottom-1 -right-0.5 w-8 h-8 rounded-full bg-gradient-to-br from-[#F43F78] to-[#EC4899] border-2 border-white text-white flex items-center justify-center shadow-md">
              <Sparkles className="w-4 h-4" />
            </span>
          </div>

          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D81B60]/85 mb-2">
            {settings.businessName}
          </p>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#3A1D2B] leading-tight">
            {title}
          </h1>

          <p className="mt-2 font-['Dancing_Script',cursive] text-2xl sm:text-[26px] font-bold text-[#F43F78]">
            Making things even prettier for you
          </p>

          <div
            aria-hidden="true"
            className="mx-auto my-5 h-[2px] w-16 rounded-full bg-gradient-to-r from-transparent via-[#F8A8C5] to-transparent"
          />

          <p className="text-sm sm:text-[15px] leading-relaxed text-[#6E4D5D] max-w-md mx-auto">
            {message}
          </p>

          {eta && (
            <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-white/90 border border-[#FCE4EC] px-4 py-2 text-xs font-semibold text-[#C2185B] shadow-xs">
              <Clock className="w-3.5 h-3.5 text-[#F43F78]" />
              <span>{eta}</span>
            </div>
          )}

          {/* Customer Contact Actions */}
          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
            <a
              href={messengerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full pink-btn-primary text-xs sm:text-sm font-semibold"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Message Us on Messenger</span>
            </a>
            {contactPhone && (
              <a
                href={`tel:${contactPhone.replace(/[^+\d]/g, '')}`}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-white/90 border border-[#F8A8C5]/80 text-[#3A1D2B] hover:bg-[#FCE4EC]/50 text-xs sm:text-sm font-medium transition-colors"
              >
                <Phone className="w-4 h-4 text-[#F43F78]" />
                <span>{contactPhone}</span>
              </a>
            )}
          </div>

          {facebookUrl && (
            <div className="mt-4">
              <a
                href={facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-[#C2185B] hover:text-[#F43F78] underline underline-offset-4 decoration-[#F8A8C5]"
              >
                Visit our Facebook Page for live updates
              </a>
            </div>
          )}

          {/* Footer with Subtle Always-Open Admin Access */}
          <div className="mt-8 pt-5 border-t border-[#FCE4EC] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#9A7487]">
            <span>© {new Date().getFullYear()} {settings.businessName}</span>
            {!isPreview && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1.5 font-semibold text-[#C2185B] hover:text-[#F43F78] transition-colors cursor-pointer"
              >
                <Lock className="w-3 h-3" />
                <span>Admin Access</span>
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
