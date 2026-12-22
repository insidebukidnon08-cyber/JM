import { useState } from 'react';
import {
  ArrowRight,
  Clock,
  CreditCard,
  ExternalLink,
  Facebook,
  FileText,
  Gift,
  Heart,
  IdCard,
  LayoutGrid,
  Mail,
  MapPin,
  Maximize2,
  Phone,
  Printer,
  Search,
  ShieldCheck,
  Shirt,
  Snowflake,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { BUSINESS_LOGO_URL, PHOTO_SIZE_GUIDE, PRICELIST_PDF_URL } from '../data/seedCatalog';
import { markFbPageOpened } from '../lib/fbFollowTracker';
import { formatPhp } from '../lib/firestoreStore';
import { AboutUsSection } from './AboutUsSection';
import { BadgesAchievementsSection } from './BadgesAchievementsSection';
import { InfluencerSpotlightSection } from './InfluencerSpotlightSection';
import { OfficialSealTrigger } from './OfficialVerifiedSeal';
import { OwnerPortrait } from './OwnerPortrait';
import { SeasonalEffects } from './SeasonalEffects';
import type {
  BusinessSettings,
  Category,
  Product,
  PublicPromoBannerInfo,
  SeasonalTheme,
} from '../types';

interface StorefrontViewProps {
  products: Product[];
  categories: Category[];
  settings: BusinessSettings;
  promoBanner: PublicPromoBannerInfo | null;
  theme?: SeasonalTheme;
  cartCount?: number;
  loadingCatalog?: boolean;
  favorites: string[];
  onToggleFavorite: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAddToCart?: (product: Product) => void;
  onOpenCheckout?: () => void;
  onOpenWalkIn?: () => void;
}

const TESTIMONIALS = [
  {
    name: 'Camille Mendoza',
    role: 'Events Coordinator, Bloom & Co. Weddings',
    quote:
      'JM’s Layout and Printing produced 150 linen invitation suites and our 6x8ft reception tarpaulin in two days. Every gold detail printed crisp and true to color.',
  },
  {
    name: 'Rafael Villanueva',
    role: 'Owner, BrewCraft Coffee Cart',
    quote:
      'Their waterproof vinyl cup stickers never peel even on iced drinks, and paying with GCash online saved us a trip before pickup.',
  },
  {
    name: 'Tessa Pangilinan',
    role: 'HR Officer, MetroLink Logistics',
    quote:
      'We order PVC company ID layouts and staff polo prints here every quarter. Clean layouts, fast turnaround, and effortless order tracking.',
  },
];

function getCategoryIcon(slug: string) {
  if (slug.includes('document')) return FileText;
  if (slug.includes('id')) return IdCard;
  if (slug.includes('large')) return Maximize2;
  if (slug.includes('card')) return CreditCard;
  if (slug.includes('merch')) return Shirt;
  return LayoutGrid;
}

export function StorefrontView({
  products,
  categories,
  settings,
  promoBanner,
  theme = 'NORMAL',
  cartCount = 0,
  loadingCatalog = false,
  favorites,
  onToggleFavorite,
  onSelectProduct,
  onOpenCheckout,
  onOpenWalkIn,
}: StorefrontViewProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [claimModalOpen, setClaimModalOpen] = useState(false);

  const activeProducts = products.filter((p) => p.active);

  const filteredProducts = activeProducts.filter((product) => {
    const matchesCat =
      selectedCategoryId === 'all' || product.categoryId === selectedCategoryId;
    const matchesFav = !showFavoritesOnly || favorites.includes(product.id);
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      product.name.toLowerCase().includes(q) ||
      product.description.toLowerCase().includes(q) ||
      product.categoryName.toLowerCase().includes(q);
    return matchesCat && matchesFav && matchesSearch;
  });

  const scrollToServices = () => {
    document.getElementById('services-catalog')?.scrollIntoView({ behavior: 'smooth' });
  };

  const isNewYear = theme === 'NEW_YEAR';
  const heroSectionClass =
    theme === 'CHRISTMAS'
      ? 'bg-linear-to-b from-[#DCFCE7]/60 via-[#FFFDF9] to-[#F7FAF7]'
      : theme === 'NEW_YEAR'
        ? 'bg-linear-to-b from-[#0F172A] via-[#1E1B4B] to-[#0B1120]'
        : theme === 'HOLIDAY'
          ? 'bg-linear-to-b from-[#FFEDD5]/85 via-[#FFF7ED] to-[#FFFBF5]'
          : 'bg-linear-to-b from-[#FCE4EC]/75 via-[#FFF9FC] to-[#FFF9FC]';
  const portraitGlowClass =
    theme === 'CHRISTMAS'
      ? 'from-[#FCD34D]/45 via-[#FCA5A5]/25 to-transparent'
      : theme === 'NEW_YEAR'
        ? 'from-[#FDE68A]/35 via-[#F59E0B]/18 to-transparent'
        : theme === 'HOLIDAY'
          ? 'from-[#FDBA74]/50 via-[#F9A8D4]/25 to-transparent'
          : 'from-[#F8A8C5]/40 via-[#FCE4EC]/20 to-transparent';

  return (
    <div className="theme-page-bg bg-[#FFF9FC]">
      {/* 1. Hero & Airbnb-Inspired Pill Search + Category Tiles */}
      <section className={`relative overflow-hidden ${heroSectionClass} pt-8 pb-10 sm:pt-12 sm:pb-14`}>
        {/* Live Canvas Fireworks behind Hero on New Year Theme */}
        {isNewYear && <SeasonalEffects theme="NEW_YEAR" mode="hero" />}

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {/* Hero Showcase: Flanking Bold Glowing Cursive Callouts + Centered Owner Portrait */}
          <div className="flex flex-col items-center space-y-6 sm:space-y-7">
            <div className="w-full grid grid-cols-2 sm:grid-cols-[1fr_auto_1fr] items-center gap-x-4 gap-y-2 sm:gap-x-8 lg:gap-x-12">
              {/* Left Side: Bold Glowing Cursive — Young Business Owner */}
              <div className="order-2 sm:order-1 flex flex-col items-center sm:items-end justify-center text-center sm:text-right px-1">
                <p className="hero-cursive-glow text-2xl sm:text-4xl md:text-[42px] lg:text-5xl xl:text-[56px] leading-[1.12] tracking-normal select-none">
                  Young
                  <br />
                  Business Owner
                </p>
              </div>

              {/* Center: Owner Cutout Portrait with Theme/Admin Hat & Accessory */}
              <div className="order-1 sm:order-2 col-span-2 sm:col-span-1 relative flex justify-center items-end pt-1">
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-2 w-56 h-56 sm:w-64 sm:h-64 lg:w-72 lg:h-72 rounded-full bg-radial ${portraitGlowClass} blur-2xl`}
                />
                <div className="relative z-10 [mask-image:linear-gradient(to_bottom,black_88%,transparent_100%)]">
                  <OwnerPortrait
                    settings={settings}
                    theme={theme}
                    alt="Jay Matt E. Catalan - Owner of JM's Layout and Printing Services"
                    className="h-[260px] sm:h-[310px] lg:h-[350px] xl:h-[380px] w-auto max-w-full object-contain object-bottom select-none"
                  />
                </div>
              </div>

              {/* Right Side: Bold Glowing Cursive — 2 Years of Service */}
              <div className="order-3 sm:order-3 flex flex-col items-center sm:items-start justify-center text-center sm:text-left px-1">
                <p className="hero-cursive-glow text-2xl sm:text-4xl md:text-[42px] lg:text-5xl xl:text-[56px] leading-[1.12] tracking-normal select-none">
                  2 Years
                  <br />
                  of Service
                </p>
              </div>
            </div>

            {/* Centered Owner Badge, Headline, Search Pill & CTA */}
            <div className="max-w-3xl mx-auto text-center space-y-5 flex flex-col items-center">
              <div
                className={`inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 px-3.5 py-2 sm:px-4 sm:py-2 rounded-full backdrop-blur-md border max-w-full ${
                  isNewYear
                    ? 'bg-white/12 border-amber-300/40 shadow-[0_8px_24px_-8px_rgba(245,158,11,0.35)]'
                    : 'bg-white/85 border-[#FCE4EC] shadow-[0_8px_24px_-8px_rgba(244,63,120,0.18)]'
                }`}
              >
                <img
                  src={settings.logoUrl || BUSINESS_LOGO_URL}
                  alt={settings.businessName}
                  referrerPolicy="no-referrer"
                  className={`w-7 h-7 rounded-full object-cover border shadow-xs shrink-0 ${
                    isNewYear ? 'border-amber-300' : 'border-[#F8A8C5]'
                  }`}
                />
                <span
                  className={`text-[11px] sm:text-xs font-semibold tracking-wide text-center leading-snug ${
                    isNewYear ? 'text-[#FEF3C7]' : 'text-[#29232A]'
                  }`}
                >
                  JM&apos;S LAYOUT AND PRINTING SERVICES{' '}
                  <span className={isNewYear ? 'text-amber-300 font-bold px-0.5' : 'text-[#F43F78] font-bold px-0.5'}>
                    |
                  </span>{' '}
                  <span className={isNewYear ? 'text-amber-300' : 'text-[#F43F78]'}>OWNER</span>{' '}
                  <span className={isNewYear ? 'text-amber-300 font-bold px-0.5' : 'text-[#F43F78] font-bold px-0.5'}>
                    |
                  </span>{' '}
                  JAY MATT E. CATALAN{' '}
                  <span className={isNewYear ? 'text-amber-300 font-bold px-0.5' : 'text-[#F43F78] font-bold px-0.5'}>
                    |
                  </span>
                </span>
                <OfficialSealTrigger settings={settings} variant="inline" isDark={isNewYear} />
              </div>

              <h1
                className={`font-semibold tracking-tight leading-[1.08] text-3xl sm:text-5xl text-balance ${
                  isNewYear ? 'text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.45)]' : 'text-[#29232A]'
                }`}
              >
                Custom Print &amp; Design Studio, Made Effortless.
              </h1>

              <p
                className={`text-sm sm:text-base leading-relaxed max-w-xl ${
                  isNewYear ? 'text-slate-200' : 'text-[#89818A]'
                }`}
              >
                {settings.tagline ||
                  'Order custom tarpaulins, calling cards, invitations, stickers, t-shirts, and crisp documents online. Upload your layout and pay seamlessly via GCash.'}
              </p>

              {/* Airbnb-Inspired Pill Search Bar */}
              <div className="w-full max-w-xl bg-white rounded-full p-2 pl-5 shadow-[0_12px_34px_-10px_rgba(244,63,120,0.22)] border border-[#FCE4EC] flex items-center gap-3 text-left">
                <Search className="w-5 h-5 text-[#29232A] shrink-0" />
                <div className="flex-1 min-w-0">
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="What would you like to print today?"
                    className="w-full text-sm font-medium text-[#29232A] placeholder:text-[#89818A] bg-transparent focus:outline-none"
                  />
                  <p className="text-[11px] text-[#89818A] truncate hidden sm:block">
                    Tarpaulins · Invitations · Stickers · Documents · T-Shirts
                  </p>
                </div>
                <button
                  type="button"
                  onClick={scrollToServices}
                  aria-label="Browse services"
                  className="w-11 h-11 rounded-full pink-btn-primary flex items-center justify-center shrink-0"
                >
                  <ArrowRight className="w-5 h-5 text-white" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={scrollToServices}
                  className="pink-btn-primary inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-medium whitespace-nowrap"
                >
                  <span>Order Now</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                {onOpenWalkIn && (
                  <button
                    type="button"
                    onClick={onOpenWalkIn}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-white/90 hover:bg-white border-2 border-[#F8A8C5] text-sm font-semibold text-[#F43F78] shadow-xs whitespace-nowrap transition-colors"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Walk-In Print</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Airbnb-Inspired Rounded Icon Category Tiles */}
          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pt-2 pb-1">
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId('all');
                setShowFavoritesOnly(false);
              }}
              className={`min-w-[104px] px-4 py-3 rounded-2xl bg-white border transition-all flex flex-col items-center gap-1.5 shrink-0 ${
                selectedCategoryId === 'all' && !showFavoritesOnly
                  ? 'border-[#F43F78] shadow-[0_8px_20px_-6px_rgba(244,63,120,0.28)]'
                  : 'border-[#FCE4EC] hover:border-[#F8A8C5]'
              }`}
            >
              <LayoutGrid
                className={`w-5 h-5 ${
                  selectedCategoryId === 'all' && !showFavoritesOnly
                    ? 'text-[#F43F78]'
                    : 'text-[#89818A]'
                }`}
              />
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  selectedCategoryId === 'all' && !showFavoritesOnly
                    ? 'text-[#F43F78] font-semibold'
                    : 'text-[#29232A]'
                }`}
              >
                All Services
              </span>
              <span
                className={`h-0.5 w-6 rounded-full transition-opacity ${
                  selectedCategoryId === 'all' && !showFavoritesOnly
                    ? 'bg-[#F43F78] opacity-100'
                    : 'opacity-0'
                }`}
              />
            </button>

            {categories
              .filter((c) => c.active)
              .map((cat) => {
                const Icon = getCategoryIcon(cat.slug);
                const isActive = selectedCategoryId === cat.id && !showFavoritesOnly;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategoryId(cat.id);
                      setShowFavoritesOnly(false);
                    }}
                    className={`min-w-[120px] px-4 py-3 rounded-2xl bg-white border transition-all flex flex-col items-center gap-1.5 shrink-0 ${
                      isActive
                        ? 'border-[#F43F78] shadow-[0_8px_20px_-6px_rgba(244,63,120,0.28)]'
                        : 'border-[#FCE4EC] hover:border-[#F8A8C5]'
                    }`}
                  >
                    <Icon
                      className={`w-5 h-5 ${isActive ? 'text-[#F43F78]' : 'text-[#89818A]'}`}
                    />
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        isActive ? 'text-[#F43F78] font-semibold' : 'text-[#29232A]'
                      }`}
                    >
                      {cat.name}
                    </span>
                    <span
                      className={`h-0.5 w-6 rounded-full transition-opacity ${
                        isActive ? 'bg-[#F43F78] opacity-100' : 'opacity-0'
                      }`}
                    />
                  </button>
                );
              })}

            <button
              type="button"
              onClick={() => setShowFavoritesOnly((prev) => !prev)}
              className={`min-w-[104px] px-4 py-3 rounded-2xl bg-white border transition-all flex flex-col items-center gap-1.5 shrink-0 ${
                showFavoritesOnly
                  ? 'border-[#F43F78] shadow-[0_8px_20px_-6px_rgba(244,63,120,0.28)]'
                  : 'border-[#FCE4EC] hover:border-[#F8A8C5]'
              }`}
            >
              <Heart
                className={`w-5 h-5 ${
                  showFavoritesOnly ? 'fill-[#F43F78] text-[#F43F78]' : 'text-[#89818A]'
                }`}
              />
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  showFavoritesOnly ? 'text-[#F43F78] font-semibold' : 'text-[#29232A]'
                }`}
              >
                Saved ({favorites.length})
              </span>
              <span
                className={`h-0.5 w-6 rounded-full transition-opacity ${
                  showFavoritesOnly ? 'bg-[#F43F78] opacity-100' : 'opacity-0'
                }`}
              />
            </button>
          </div>

          {/* 🎄 JM'S CHRISTMAS SPECIAL PROMO 🎁 Banner */}
          <div className="relative overflow-hidden rounded-[28px] border border-amber-300/60 bg-linear-to-br from-[#FFF9FC] via-[#FCE4EC]/75 to-[#FFF5E6] p-6 sm:p-8 shadow-[0_18px_45px_-16px_rgba(244,63,120,0.28)]">
            {/* Festive SVG Garland & Ornaments Accent (subtle pink & champagne gold) */}
            <div className="pointer-events-none absolute -top-6 -right-6 opacity-25 text-[#D97706] animate-festive-float">
              <Snowflake className="w-28 h-28" />
            </div>
            <div className="pointer-events-none absolute -bottom-5 -left-5 opacity-20 text-[#F43F78]">
              <Gift className="w-24 h-24" />
            </div>

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2.5 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-800">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 border border-amber-300/80 text-[#F43F78] shadow-2xs">
                    <Gift className="w-3.5 h-3.5 text-amber-600" />
                    <span>🎄 JM&apos;S CHRISTMAS SPECIAL PROMO 🎁</span>
                  </span>
                  <span className="text-amber-700 font-bold tracking-wide">
                    {promoBanner?.expired || promoBanner?.available === false
                      ? 'CHRISTMAS PROMO HAS ENDED'
                      : 'VALID UNTIL DECEMBER 30 ONLY!'}
                  </span>
                </div>

                {promoBanner?.expired || promoBanner?.available === false ? (
                  <div className="space-y-1.5 pt-1">
                    <h2 className="text-2xl sm:text-3xl font-bold text-[#29232A] tracking-tight">
                      CHRISTMAS PROMO HAS ENDED
                    </h2>
                    <p className="text-sm text-[#89818A]">
                      Thank you for celebrating the holiday season with {settings.businessName}! Stay tuned on our official Facebook Page for our next studio promo.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-sm sm:text-base font-bold text-[#F43F78] tracking-wide">
                      MERRY CHRISTMAS FROM JM&apos;S! 🎄
                    </p>
                    <h2 className="text-2xl sm:text-4xl font-bold text-[#29232A] tracking-tight leading-tight">
                      GET ₱{Number(promoBanner?.discountAmount ?? 20).toFixed(0)} OFF YOUR ORDER!
                    </h2>
                    <p className="text-sm text-[#29232A]/85 leading-relaxed">
                      Follow our Facebook Page and get your exclusive Christmas discount!
                    </p>
                    <p className="text-xs font-medium text-amber-800">
                      Orders from ₱1–₱19 are <strong className="text-[#F43F78]">FREE</strong> on products (delivery fees apply separately) · Code posted in our Facebook Page BIO.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
                {!(promoBanner?.expired || promoBanner?.available === false) && (
                  <>
                    <button
                      type="button"
                      onClick={() => setClaimModalOpen(true)}
                      className="pink-btn-primary inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold whitespace-nowrap border border-amber-200/70"
                    >
                      <Gift className="w-4 h-4 text-amber-200" />
                      <span>CLAIM YOUR DISCOUNT</span>
                      <Sparkles className="w-4 h-4 text-amber-200" />
                    </button>
                    <a
                      href={settings.facebookPage || 'https://facebook.com/jmslayoutandprinting'}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        markFbPageOpened(
                          settings.facebookPage || 'https://facebook.com/jmslayoutandprinting',
                        )
                      }
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-white border border-[#F8A8C5] text-xs font-semibold text-[#1877F2] hover:bg-[#FCE4EC]/40 transition-colors whitespace-nowrap"
                    >
                      <Facebook className="w-4 h-4" />
                      <span>FOLLOW US ON FACEBOOK</span>
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Christmas Promo Claim Guide Modal */}
      {claimModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#29232A]/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="christmas-claim-title"
        >
          <div className="bg-white border border-amber-300/70 rounded-[28px] max-w-md w-full p-6 space-y-5 shadow-2xl animate-fade-slide-up">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#F43F78]">
                  🎄 JM&apos;S CHRISTMAS SPECIAL PROMO 🎁
                </p>
                <h3 id="christmas-claim-title" className="text-xl font-bold text-[#29232A]">
                  How to Claim ₱{Number(promoBanner?.discountAmount ?? 20).toFixed(0)} OFF
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setClaimModalOpen(false)}
                aria-label="Close promo guide"
                className="p-2 rounded-full bg-[#FCE4EC]/50 text-[#29232A] hover:bg-[#FCE4EC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-linear-to-br from-[#FFF9FC] to-[#FFF5E6] border border-amber-200 p-4 space-y-3 text-xs text-[#29232A]">
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#F43F78] text-white font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <p>
                  To enjoy our Christmas discount, please follow our official Facebook page!
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#F43F78] text-white font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <p>
                  Tap <strong>Follow</strong> on our Facebook Page and copy the exclusive <strong>Promo Code</strong> from our Page <strong>BIO</strong>.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[#F43F78] text-white font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <p>
                  Enter the promo code at <strong>Checkout</strong> to deduct ₱{Number(promoBanner?.discountAmount ?? 20).toFixed(2)} (or get ₱1–₱19 orders <strong>FREE</strong> on products!).
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <a
                href={settings.facebookPage || 'https://facebook.com/jmslayoutandprinting'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  markFbPageOpened(
                    settings.facebookPage || 'https://facebook.com/jmslayoutandprinting',
                  )
                }
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-full bg-[#1877F2] text-white text-xs font-semibold hover:opacity-95"
              >
                <Facebook className="w-4 h-4" />
                <span>FOLLOW US ON FACEBOOK &amp; CHECK BIO</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              {cartCount > 0 && onOpenCheckout ? (
                <button
                  type="button"
                  onClick={() => {
                    setClaimModalOpen(false);
                    onOpenCheckout();
                  }}
                  className="w-full pink-btn-primary py-3 px-5 rounded-full text-xs font-semibold"
                >
                  Proceed to Checkout &amp; Enter Promo Code
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setClaimModalOpen(false);
                    scrollToServices();
                  }}
                  className="w-full pink-btn-primary py-3 px-5 rounded-full text-xs font-semibold"
                >
                  Browse Printing Services
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Official Studio Rates & Printing Pricelist */}
      <section id="services-catalog" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#F43F78] uppercase tracking-wider">
              {settings.studioRatesEyebrow || 'Official Studio Rates'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#29232A] mt-0.5">
              {settings.studioRatesTitle || 'Printing, Photocopy, Scan & Lamination Pricelist'} ({filteredProducts.length})
            </h2>
            <p className="text-xs text-[#89818A] mt-1">
              {settings.studioRatesSubtitle ||
                'Files must be ready to print. Additional charges apply for file editing and formatting.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto shrink-0">
            {(settings.studioRatesPdfUrl !== undefined
              ? settings.studioRatesPdfUrl
              : PRICELIST_PDF_URL) && (
              <a
                href={
                  settings.studioRatesPdfUrl !== undefined
                    ? settings.studioRatesPdfUrl
                    : PRICELIST_PDF_URL
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#F8A8C5] text-xs font-semibold text-[#F43F78] hover:bg-[#FCE4EC]/50 transition-colors"
              >
                <span>Open Original PDF</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            {(selectedCategoryId !== 'all' || searchQuery || showFavoritesOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoryId('all');
                  setSearchQuery('');
                  setShowFavoritesOnly(false);
                }}
                className="px-4 py-2 rounded-full bg-[#FCE4EC] text-[#F43F78] text-xs font-medium"
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>

        {loadingCatalog ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="rounded-[24px] bg-white border border-[#FCE4EC] p-5 space-y-3 animate-pulse"
              >
                <div className="h-4 w-2/3 bg-[#FCE4EC] rounded-full" />
                <div className="h-3 w-full bg-[#FCE4EC]/60 rounded-full" />
                <div className="h-3 w-5/6 bg-[#FCE4EC]/60 rounded-full" />
                <div className="h-8 w-1/3 bg-[#FCE4EC] rounded-full" />
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="pink-card rounded-[28px] p-12 text-center">
            <p className="text-base font-semibold text-[#29232A]">
              {showFavoritesOnly
                ? 'No saved printing services yet'
                : 'No printing services match your search'}
            </p>
            <p className="text-sm text-[#89818A] mt-1">
              {showFavoritesOnly
                ? 'Tap the heart icon on any service rate card to save it here.'
                : 'Try a different keyword or browse all categories.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId('all');
                setSearchQuery('');
                setShowFavoritesOnly(false);
              }}
              className="mt-5 px-6 py-2.5 rounded-full pink-btn-primary text-xs font-medium"
            >
              Show All Services
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredProducts.map((svc) => {
              const isFav = favorites.includes(svc.id);
              const groups: Record<string, typeof svc.priceOptions> = {};
              for (const opt of svc.priceOptions || []) {
                const key = opt.group || 'Standard Rates';
                if (!groups[key]) groups[key] = [];
                groups[key]!.push(opt);
              }
              const hasOptions = Boolean(svc.priceOptions && svc.priceOptions.length > 0);

              return (
                <div
                  key={`pricelist-${svc.id}`}
                  onClick={() => onSelectProduct(svc)}
                  className="pink-card rounded-[24px] p-5 flex flex-col justify-between gap-4 cursor-pointer hover:-translate-y-0.5 transition-transform"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#FCE4EC]">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-[#F43F78] uppercase tracking-wider truncate">
                          {svc.categoryName}
                        </p>
                        <h3 className="text-base font-semibold text-[#29232A] mt-0.5">
                          {svc.name}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(svc.id);
                          }}
                          aria-label={isFav ? `Remove ${svc.name} from saved` : `Save ${svc.name}`}
                          className="w-8 h-8 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] flex items-center justify-center hover:border-[#F43F78] transition-colors"
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              isFav ? 'fill-[#F43F78] text-[#F43F78]' : 'text-[#89818A]'
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectProduct(svc);
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-[#FCE4EC] text-[#F43F78] text-xs font-semibold hover:bg-[#F8A8C5]/40"
                        >
                          Order
                        </button>
                      </div>
                    </div>

                    {hasOptions ? (
                      <div className="space-y-3">
                        {Object.entries(groups).map(([groupTitle, opts]) => (
                          <div key={groupTitle} className="space-y-1">
                            <p className="text-[11px] font-semibold text-[#89818A]">
                              {groupTitle}
                            </p>
                            <ul className="space-y-1">
                              {opts?.map((opt) => (
                                <li
                                  key={opt.id}
                                  className="flex items-center justify-between gap-2 text-xs text-[#29232A]"
                                >
                                  <span className="truncate">{opt.label}</span>
                                  <span className="font-mono font-semibold text-[#F43F78] shrink-0 tabular-nums">
                                    {formatPhp(opt.price)}
                                    {opt.unitLabel
                                      ? `/${opt.unitLabel.replace(/^per\s+/i, '')}`
                                      : ''}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs text-[#89818A] leading-relaxed">
                          {svc.description}
                        </p>
                        <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-3.5 py-2.5 text-xs">
                          <span className="text-[#89818A]">
                            {svc.turnaround || 'Standard Turnaround'}
                          </span>
                          <span className="font-mono font-semibold text-[#F43F78] tabular-nums">
                            {formatPhp(svc.basePrice)} / {svc.unitLabel.replace(/^per\s+/i, '')}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {svc.importantNote && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                      Note: {svc.importantNote}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Photo Size Reference Card (2R to S8R / A4) */}
        {(settings.photoSizeGuide && settings.photoSizeGuide.length > 0
          ? settings.photoSizeGuide
          : PHOTO_SIZE_GUIDE
        ).length > 0 && (
          <div className="pink-card rounded-[24px] p-5">
            <p className="text-xs font-semibold text-[#F43F78] uppercase tracking-wider mb-2">
              Photo &amp; Lamination Size Reference
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {(settings.photoSizeGuide && settings.photoSizeGuide.length > 0
                ? settings.photoSizeGuide
                : PHOTO_SIZE_GUIDE
              ).map((entry, idx) => {
                const colonIdx = entry.indexOf(':');
                const sizeName = colonIdx > -1 ? entry.slice(0, colonIdx).trim() : entry;
                const dims = colonIdx > -1 ? entry.slice(colonIdx + 1).trim() : '';
                return (
                  <div
                    key={`${entry}-${idx}`}
                    className="rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] p-3 text-center"
                  >
                    <p className="text-sm font-semibold text-[#29232A]">{sizeName}</p>
                    {dims && (
                      <p className="text-[11px] font-mono text-[#89818A] mt-0.5">{dims}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* 5. About Us & Founder's Story */}
      <AboutUsSection settings={settings} />

      {/* 5B. First Ever Influencer / Vlogger Client Spotlight */}
      <InfluencerSpotlightSection settings={settings} onExploreServices={scrollToServices} />

      {/* 5C. Badges & Achievements */}
      <BadgesAchievementsSection settings={settings} />

      {/* 6. Customer Testimonials */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="mb-8">
          <p className="text-xs font-semibold text-[#F43F78] uppercase tracking-wider">
            Trusted by Local Businesses &amp; Events
          </p>
          <h2 className="text-2xl sm:text-3xl font-semibold text-[#29232A] mt-0.5">
            What Our Customers Say
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {TESTIMONIALS.map((t) => (
            <div key={t.name} className="pink-card rounded-[26px] p-6 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center gap-1 text-[#F43F78]">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className="w-4 h-4 fill-[#F43F78]" />
                  ))}
                </div>
                <p className="text-sm text-[#29232A] leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
              </div>
              <div className="pt-3 border-t border-[#FCE4EC]">
                <p className="text-sm font-semibold text-[#29232A]">{t.name}</p>
                <p className="text-xs text-[#89818A]">{t.role}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Contact Section */}
      <section className="bg-[#FCE4EC]/45 border-t border-[#FCE4EC] py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
              Visit or Message Us
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#29232A]">
              {settings.businessName}
            </h2>
            <p className="text-sm text-[#89818A] leading-relaxed">
              Need custom layout assistance or bulk quotations? Reach our print studio directly or place your order online for pickup or delivery.
            </p>
            <div className="pt-1 space-y-2.5">
              <OfficialSealTrigger settings={settings} variant="card" />
              <p className="flex items-center gap-1.5 text-xs text-[#89818A]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#F43F78] shrink-0" />
                <span>Store Pickup, COD, GCash &amp; MariBank Accepted</span>
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="pink-card rounded-2xl p-5 flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs text-[#89818A]">Phone &amp; Viber</p>
                <p className="text-sm font-semibold text-[#29232A] mt-0.5 tabular-nums">
                  {settings.contactNumber}
                </p>
              </div>
            </div>

            <div className="pink-card rounded-2xl p-5 flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs text-[#89818A]">Email</p>
                <p className="text-sm font-semibold text-[#29232A] mt-0.5">
                  {settings.email || 'orders@jmsprinting.ph'}
                </p>
              </div>
            </div>

            <div className="pink-card rounded-2xl p-5 flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs text-[#89818A]">Studio Address</p>
                <p className="text-sm font-semibold text-[#29232A] mt-0.5">
                  {settings.businessAddress}
                </p>
              </div>
            </div>

            <div className="pink-card rounded-2xl p-5 flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs text-[#89818A]">Opening Hours</p>
                <p className="text-sm font-semibold text-[#29232A] mt-0.5">
                  {settings.businessHours || 'Mon–Sat · 8:00 AM – 7:00 PM'}
                </p>
              </div>
            </div>

            {settings.facebookPage && (
              <div className="sm:col-span-2 pink-card rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Facebook className="w-4 h-4 text-[#F43F78] shrink-0" />
                  <span className="text-xs font-medium text-[#29232A] truncate">
                    {settings.facebookPage}
                  </span>
                </div>
                <a
                  href={settings.facebookPage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-1.5 rounded-full bg-[#FCE4EC] text-[#F43F78] text-xs font-semibold shrink-0 hover:bg-[#F8A8C5]/40"
                >
                  Visit Page
                </a>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
