import { useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, Smartphone, Sparkles } from 'lucide-react';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import type { BusinessSettings, FeaturedClient } from '../types';

interface InfluencerSpotlightSectionProps {
  settings: BusinessSettings;
  onExploreServices: () => void;
}

const DEFAULT_SPOTLIGHT_CLIENT: FeaturedClient = {
  id: 'client-gerelie-magalso',
  name: 'Ms. Gerelie Magalso',
  role: 'Content Creator & Vlogger',
  badgeLabel: 'First Ever Influencer & Vlogger Client',
  description:
    "We are proud to feature Ms. Gerelie Magalso as the very first influencer and vlogger client to trust JM's Layout and Printing Services. Having a local content creator choose our studio marks a memorable milestone in our two-year print and layout journey.",
  quote: '',
  imageUrl: '/src/assets/images/influencer_gerelie_phone_1797746981408.jpg',
  socialUrl: '',
  isSpotlight: true,
  active: true,
  sortOrder: 0,
  approvedConfirmed: true,
  createdAt: '',
  updatedAt: '',
};

export function InfluencerSpotlightSection({
  settings,
  onExploreServices,
}: InfluencerSpotlightSectionProps) {
  const businessName = settings.businessName || "JM's Layout and Printing Services";
  const logoUrl = settings.logoUrl || BUSINESS_LOGO_URL;
  const [clients, setClients] = useState<FeaturedClient[]>([DEFAULT_SPOTLIGHT_CLIENT]);

  useEffect(() => {
    let active = true;
    fetch('/api/featured-clients')
      .then(async (resp) => {
        if (!resp.ok) return null;
        return (await resp.json()) as { clients?: FeaturedClient[] };
      })
      .then((data) => {
        if (!active || !data || !Array.isArray(data.clients)) return;
        setClients(data.clients);
      })
      .catch(() => {
        // Keep default fallback when offline
      });
    return () => {
      active = false;
    };
  }, []);

  if (clients.length === 0) return null;

  const spotlight = clients.find((c) => c.isSpotlight) || clients[0];
  const additionalClients = clients.filter((c) => c.id !== spotlight.id);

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

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left: Featured Editorial Portrait */}
          <div className="lg:col-span-5 flex justify-center lg:justify-start">
            <figure className="relative w-full max-w-[390px] rounded-[32px] overflow-hidden bg-white border border-[#F8A8C5]/45 p-3 shadow-[0_22px_50px_-22px_rgba(244,63,120,0.28)]">
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[22px] bg-[#2D0D17]">
                <img
                  src={spotlight.imageUrl}
                  alt={`${spotlight.name} — ${spotlight.badgeLabel}`}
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
                    <p className="text-[11px] font-medium text-[#F8A8C5] tracking-wide uppercase truncate">
                      {spotlight.badgeLabel}
                    </p>
                    <p className="text-base sm:text-lg font-semibold tracking-tight truncate">
                      {spotlight.name}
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
                {spotlight.badgeLabel}
              </p>
              <h2
                id="featured-influencer-heading"
                className="text-3xl sm:text-4xl lg:text-[42px] font-semibold text-[#29232A] tracking-tight leading-[1.12] text-balance"
              >
                {spotlight.name}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#89818A] pt-0.5">
                <span>{spotlight.role}</span>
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
              <p>{spotlight.description}</p>
              {spotlight.quote ? (
                <blockquote className="border-l-2 border-[#F43F78] pl-4 italic text-[#29232A]">
                  &ldquo;{spotlight.quote}&rdquo;
                </blockquote>
              ) : (
                <p>
                  From vibrant promotional prints and custom layout branding to everyday studio
                  essentials, we bring the same precision, crisp color accuracy, and personal care
                  to every creator, entrepreneur, and returning customer.
                </p>
              )}
            </div>

            {/* Clean Hairline Brand Pair */}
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
                  <p className="text-sm font-semibold text-[#29232A] truncate">{businessName}</p>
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

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onExploreServices}
                className="pink-btn-primary inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-semibold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Order Custom Print &amp; Layout</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {spotlight.socialUrl && (
                <a
                  href={spotlight.socialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-5 py-3 rounded-full bg-white border border-[#FCE4EC] text-sm font-medium text-[#29232A] hover:border-[#F43F78] transition-colors"
                >
                  <span>Visit Page</span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#F43F78]" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Additional Published Featured Clients */}
        {additionalClients.length > 0 && (
          <div className="pt-10 border-t border-[#FCE4EC] space-y-6">
            <div>
              <p className="text-xs font-semibold text-[#F43F78] uppercase tracking-wider">
                More Featured Collaborations
              </p>
              <h3 className="text-2xl font-semibold text-[#29232A] mt-0.5">
                Featured Clients &amp; Creators
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {additionalClients.map((client) => (
                <article
                  key={client.id}
                  className="pink-card rounded-[26px] p-3.5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[20px] bg-[#2D0D17]">
                      <img
                        src={client.imageUrl}
                        alt={`${client.name} — ${client.badgeLabel}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <div className="px-1.5 space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#F43F78] uppercase tracking-wider truncate">
                        {client.badgeLabel}
                      </p>
                      <h4 className="text-base font-semibold text-[#29232A] truncate">
                        {client.name}
                      </h4>
                      <p className="text-xs font-medium text-[#89818A] truncate">{client.role}</p>
                      <p className="text-xs text-[#5E5660] leading-relaxed line-clamp-3">
                        {client.description}
                      </p>
                      {client.quote && (
                        <blockquote className="text-xs italic text-[#29232A] border-l-2 border-[#F8A8C5] pl-3 mt-1.5 line-clamp-2">
                          &ldquo;{client.quote}&rdquo;
                        </blockquote>
                      )}
                    </div>
                  </div>
                  {client.socialUrl && (
                    <div className="px-1.5 pt-2 border-t border-[#FCE4EC]">
                      <a
                        href={client.socialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F43F78] hover:underline"
                      >
                        <span>Visit Client Page</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

