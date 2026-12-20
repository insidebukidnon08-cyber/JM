import { ArrowRight, Smartphone, Sparkles } from 'lucide-react';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import type { BusinessSettings } from '../types';

interface InfluencerSpotlightSectionProps {
  settings: BusinessSettings;
  onExploreServices: () => void;
}

const INFLUENCER_PORTRAIT_URL =
  '/src/assets/images/influencer_gerelie_phone_1797746981408.jpg';

export function InfluencerSpotlightSection({
  settings,
  onExploreServices,
}: InfluencerSpotlightSectionProps) {
  const businessName = settings.businessName || "JM's Layout and Printing Services";
  const logoUrl = settings.logoUrl || BUSINESS_LOGO_URL;

  return (
    <section
      id="featured-influencer"
      aria-labelledby="featured-influencer-heading"
      className="relative overflow-hidden scroll-mt-20 py-16 sm:py-24 bg-linear-to-b from-[#FFF9FC] via-[#FCE4EC]/35 to-[#FFF9FC] border-b border-[#FCE4EC]"
    >
      {/* Subtle Studio Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[360px] rounded-full bg-radial from-[#F8A8C5]/30 via-transparent to-transparent blur-3xl"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left: Featured Editorial Portrait Holding Phone with JM's New Logo */}
          <div className="lg:col-span-5 flex justify-center lg:justify-start">
            <figure className="relative w-full max-w-[390px] rounded-[32px] overflow-hidden bg-white border border-[#F8A8C5]/45 p-3 shadow-[0_22px_50px_-22px_rgba(244,63,120,0.28)]">
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[22px] bg-[#2D0D17]">
                <img
                  src={INFLUENCER_PORTRAIT_URL}
                  alt="Ms. Gerelie Magalso holding a smartphone showcasing JM's Layout and Printing Services and its new pink studio logo"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                />
                {/* Soft bottom legibility scrim */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-linear-to-t from-[#1E0810]/85 via-[#1E0810]/35 to-transparent"
                />
                <figcaption className="absolute inset-x-0 bottom-0 px-5 py-4 flex items-center justify-between gap-3 text-white">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[#F8A8C5] tracking-wide uppercase">
                      First Ever Influencer &amp; Vlogger Client
                    </p>
                    <p className="text-base sm:text-lg font-semibold tracking-tight truncate">
                      Ms. Gerelie Magalso
                    </p>
                  </div>
                  <img
                    src={logoUrl}
                    alt={`${businessName} logo`}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border-2 border-white/90 shadow-md shrink-0 bg-white"
                  />
                </figcaption>
              </div>
            </figure>
          </div>

          {/* Right: Editorial Feature Story & Brand Spotlight */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#F43F78] tracking-[0.14em] uppercase">
                First Ever Influencer / Vlogger Client
              </p>
              <h2
                id="featured-influencer-heading"
                className="text-3xl sm:text-4xl lg:text-[42px] font-semibold text-[#29232A] tracking-tight leading-[1.12] text-balance"
              >
                Ms. Gerelie Magalso
              </h2>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#89818A] pt-0.5">
                <span>Content Creator &amp; Vlogger</span>
                <span aria-hidden="true" className="text-[#F43F78]">
                  ·
                </span>
                <span>Studio Client Milestone</span>
                <span aria-hidden="true" className="text-[#F43F78]">
                  ·
                </span>
                <span>{businessName}</span>
              </div>
            </div>

            <div className="space-y-4 text-[15px] sm:text-base text-[#5E5660] leading-[1.7] max-w-2xl">
              <p>
                We are proud to feature <strong className="font-semibold text-[#29232A]">Ms. Gerelie Magalso</strong> as
                the very first influencer and vlogger client to trust {businessName}. Having a local
                content creator choose our studio marks a memorable milestone in our two-year print
                and layout journey.
              </p>
              <p>
                From vibrant promotional prints and custom layout branding to everyday studio
                essentials, we bring the same precision, crisp color accuracy, and personal care to
                every creator, entrepreneur, and returning customer.
              </p>
            </div>

            {/* Clean Hairline Brand Pair (New Logo + Phone Showcase Highlight) */}
            <div className="pt-5 border-t border-[#FCE4EC] grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
              <div className="flex items-center gap-3.5">
                <img
                  src={logoUrl}
                  alt={`${businessName} official logo`}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-2xl object-cover border border-[#F8A8C5]/60 bg-white shadow-xs shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#F43F78] uppercase tracking-wider">
                    Official Studio Logo
                  </p>
                  <p className="text-sm font-semibold text-[#29232A] truncate">
                    {businessName}
                  </p>
                  <p className="text-xs text-[#89818A]">Your Ideas, Our Print!</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#29232A]">
                    Creator-Trusted Print &amp; Design
                  </p>
                  <p className="text-xs text-[#89818A] leading-relaxed">
                    Seamless mobile ordering, custom layouts, and print-ready finishes.
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onExploreServices}
                className="pink-btn-primary inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-semibold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Order Custom Print &amp; Layout</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
