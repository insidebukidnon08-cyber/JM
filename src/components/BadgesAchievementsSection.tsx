import { Award, CheckCircle2, Clock, FileCheck2, ShieldCheck, Smartphone, Sparkles } from 'lucide-react';
import { OfficialSealEmblem, OfficialSealTrigger } from './OfficialVerifiedSeal';
import type { BusinessSettings } from '../types';

interface BadgesAchievementsSectionProps {
  settings: BusinessSettings;
}

interface StudioBadgeItem {
  id: string;
  title: string;
  yearLabel: string;
  category: string;
  description: string;
  icon: typeof Award;
  accent: 'gold' | 'rose';
}

const STUDIO_BADGES: StudioBadgeItem[] = [
  {
    id: 'official-verified-seal',
    title: 'Official Verified Studio',
    yearLabel: 'Live Check',
    category: 'Authenticity',
    description:
      'Protected by a server-signed HMAC-SHA256 digital seal tied to our official domain so customers can confirm they are on the genuine studio website.',
    icon: ShieldCheck,
    accent: 'gold',
  },
  {
    id: 'dti-registered',
    title: 'DTI Registered Business',
    yearLabel: 'Region X',
    category: 'Compliance',
    description:
      'Holds a Certificate of Business Name Registration from the Department of Trade and Industry Philippines under Municipal scope in Northern Mindanao.',
    icon: FileCheck2,
    accent: 'rose',
  },
  {
    id: 'two-years-service',
    title: '2 Years of Service',
    yearLabel: 'Est. 2024',
    category: 'Milestone',
    description:
      'Two continuous years delivering custom graphic layouts, crisp document prints, tarpaulins, stickers, and personalized event prints for our community.',
    icon: Clock,
    accent: 'gold',
  },
  {
    id: 'young-founder',
    title: 'Founded at Age 12',
    yearLabel: 'Origin',
    category: 'Leadership',
    description:
      'Built from the ground up by young entrepreneur Jay Matt E. Catalan—driven by creativity, hands-on craft, and lasting commitment to every client.',
    icon: Sparkles,
    accent: 'rose',
  },
  {
    id: 'first-influencer-client',
    title: 'First Influencer & Vlogger Client',
    yearLabel: 'Featured',
    category: 'Community',
    description:
      'Trusted by content creator and vlogger Ms. Gerelie Magalso as the studio’s first featured influencer client showcasing our brand and services.',
    icon: Smartphone,
    accent: 'gold',
  },
  {
    id: 'transparent-online-studio',
    title: 'Digital Proofing & Live Tracking',
    yearLabel: 'Verified Flow',
    category: 'Service Standard',
    description:
      'Every custom order supports online design approval, verified GCash and MariBank receipts, and real-time order progress updates before pickup or delivery.',
    icon: CheckCircle2,
    accent: 'rose',
  },
];

export function BadgesAchievementsSection({ settings }: BadgesAchievementsSectionProps) {
  const businessName = settings.businessName || "JM's Layout and Printing Services";

  return (
    <section
      id="badges-achievements"
      aria-labelledby="badges-achievements-heading"
      className="relative overflow-hidden scroll-mt-20 py-16 sm:py-24 bg-[#FFF9FC] border-b border-[#FCE4EC]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header with Prominent Official Medallion Showcase */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-10 pb-10 border-b border-[#FCE4EC]">
          <div className="max-w-2xl space-y-3.5">
            <p className="text-xs font-semibold text-[#B45309] tracking-[0.14em] uppercase">
              Verified Credentials &amp; Studio Milestones
            </p>
            <h2
              id="badges-achievements-heading"
              className="text-3xl sm:text-4xl lg:text-[42px] font-semibold text-[#29232A] tracking-tight leading-[1.1] text-balance"
            >
              Badges &amp; Achievements
            </h2>
            <p className="text-[15px] sm:text-base text-[#5E5660] leading-[1.7]">
              Official recognition, business milestones, and service commitments that define{' '}
              <strong className="font-semibold text-[#29232A]">{businessName}</strong>.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-4">
              <OfficialSealTrigger settings={settings} variant="badge" />
              <div className="text-xs text-[#89818A] flex items-center gap-1.5">
                <span className="font-semibold text-[#29232A]">6 Verified Milestones</span>
                <span aria-hidden="true">·</span>
                <span>Live Server-Signed Seal</span>
              </div>
            </div>
          </div>

          <div className="relative flex flex-col items-center shrink-0 self-center lg:self-auto">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full bg-radial from-[#FCD34D]/35 via-[#F8A8C5]/22 to-transparent blur-2xl scale-110"
            />
            <OfficialSealEmblem
              size={220}
              className="relative z-10 w-[184px] h-[184px] sm:w-[228px] sm:h-[228px]"
            />
          </div>
        </div>

        {/* Clean 3-Column Badges Grid (Single Elevation, Zero Pill Clutter) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {STUDIO_BADGES.map((badge, idx) => {
            const Icon = badge.icon;
            const isGold = badge.accent === 'gold';
            return (
              <article
                key={badge.id}
                className="group rounded-[24px] bg-white border border-[#FCE4EC] hover:border-[#F8A8C5] p-6 transition-all duration-200 shadow-[0_10px_28px_-18px_rgba(244,63,120,0.22)] flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0 ${
                        isGold
                          ? 'bg-[#FFFDF5] border-[#F59E0B]/35 text-[#B45309]'
                          : 'bg-[#FFF5F8] border-[#F8A8C5]/60 text-[#F43F78]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="text-[11px] font-medium text-[#89818A] tabular-nums">
                      <span>{badge.category}</span>
                      <span aria-hidden="true" className="mx-1.5 text-[#D8CFD6]">
                        ·
                      </span>
                      <span className={isGold ? 'text-[#B45309] font-semibold' : 'text-[#F43F78] font-semibold'}>
                        {badge.yearLabel}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-base font-semibold text-[#29232A] tracking-tight">
                      {badge.title}
                    </h3>
                    <p className="text-sm text-[#5E5660] leading-[1.65]">
                      {badge.description}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#FCE4EC] flex items-center justify-between text-[11px] font-medium text-[#89818A]">
                  <span className="font-mono tabular-nums">
                    {String(idx + 1).padStart(2, '0')} / {String(STUDIO_BADGES.length).padStart(2, '0')}
                  </span>
                  <span className="text-[#29232A]">Verified Studio Record</span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
