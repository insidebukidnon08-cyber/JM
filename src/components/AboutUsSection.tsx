import { useEffect, useRef, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import type { BusinessSettings } from '../types';

interface AboutUsSectionProps {
  settings: BusinessSettings;
}

const CORE_VALUES = [
  {
    number: '01',
    title: 'Creativity',
    description:
      'Every layout begins with thoughtful visual composition—balancing color, typography, and clarity so each finished piece feels intentional and original.',
  },
  {
    number: '02',
    title: 'Dedication',
    description:
      'Built from the ground up with hands-on persistence, each order receives focused attention from initial concept through final inspection.',
  },
  {
    number: '03',
    title: 'Quality',
    description:
      'We take pride in crisp printing, accurate colors, and clean finishing—treating small personal orders and larger business projects with the same standard.',
  },
  {
    number: '04',
    title: 'Customer Satisfaction',
    description:
      'Clear communication, attentive revisions, and dependable turnaround remain at the center of how we serve returning clients and first-time visitors.',
  },
];

const JOURNEY_MILESTONES = [
  {
    step: '01',
    stage: 'The Beginning',
    title: 'Founded at Age 12',
    description:
      'Driven by a genuine passion for graphic design, creativity, and printing, Jay Matt E. Catalan stepped into entrepreneurship and became a business owner at just twelve years old.',
  },
  {
    step: '02',
    stage: 'First Year',
    title: 'Building Through Dedication',
    description:
      'Focusing on careful layout work and dependable print service, the studio earned customer trust one project at a time—proving that commitment and craft speak louder than age.',
  },
  {
    step: '03',
    stage: 'Two Years of Service',
    title: 'Growing with Our Community',
    description:
      'JM’s Layout and Printing Services proudly marks two years of continuous service, built on creativity, consistent quality, and lasting relationships with satisfied customers.',
  },
  {
    step: '04',
    stage: 'Looking Ahead',
    title: 'Our Vision for the Future',
    description:
      'With every new project, we remain committed to expanding our creative craft, improving the ordering experience, and delivering reliable layout and printing solutions for years to come.',
  },
];

function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setVisible(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.95) {
      setVisible(true);
      return;
    }

    setVisible(false);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, visible };
}

export function AboutUsSection({ settings }: AboutUsSectionProps) {
  const storyReveal = useReveal();
  const founderReveal = useReveal();
  const principlesReveal = useReveal();
  const timelineReveal = useReveal();
  const dtiReveal = useReveal();

  const businessName = settings.businessName || "JM's Layout and Printing Services";

  return (
    <section
      id="about-us"
      aria-labelledby="about-us-heading"
      className="relative overflow-hidden scroll-mt-20 bg-white border-y border-[#FCE4EC] py-16 sm:py-24"
    >
      {/* Subtle Ambient Blush Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-0 w-[520px] h-[520px] rounded-full bg-radial from-[#FCE4EC]/55 via-[#FFF9FC]/25 to-transparent blur-3xl -translate-y-1/3 translate-x-1/4"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 w-[440px] h-[440px] rounded-full bg-radial from-[#FCE4EC]/45 via-transparent to-transparent blur-3xl translate-y-1/3 -translate-x-1/4"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-20 sm:space-y-24">
        {/* 1. Our Story + Two Years of Service Milestone */}
        <div
          ref={storyReveal.ref}
          className={`grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            storyReveal.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'
          }`}
        >
          <div className="lg:col-span-7 space-y-5">
            <p className="text-xs font-semibold text-[#F43F78] tracking-[0.14em] uppercase">
              About Us · Our Story
            </p>
            <h2
              id="about-us-heading"
              className="text-3xl sm:text-4xl lg:text-[42px] font-semibold text-[#29232A] tracking-tight leading-[1.12] text-balance"
            >
              Two Years of Creativity, Dedication, and Dependable Print.
            </h2>
            <div className="space-y-4 text-[15px] sm:text-base text-[#5E5660] leading-[1.7] max-w-2xl">
              <p>
                {businessName} began with a simple goal: to bring thoughtful graphic design and
                reliable printing together in one welcoming studio. Over the past two years, every
                layout, print job, and finishing touch has been guided by patience, honesty, and
                genuine care for the people behind each project.
              </p>
              <p>
                From everyday documents and personal keepsakes to custom layouts and event prints,
                we believe good work speaks for itself. Our growth has been shaped by listening
                closely to customers, refining our craft with every order, and staying committed to
                results people are proud to hold and share.
              </p>
            </div>
          </div>

          {/* Two Years of Service Milestone Block */}
          <div className="lg:col-span-5">
            <div className="rounded-[28px] bg-linear-to-br from-[#FFF9FC] via-[#FCE4EC]/65 to-white border border-[#F8A8C5]/45 p-8 sm:p-10 shadow-[0_18px_40px_-20px_rgba(244,63,120,0.22)]">
              <p className="text-xs font-semibold text-[#F43F78] tracking-[0.14em] uppercase">
                Studio Milestone
              </p>
              <div className="mt-4 flex items-baseline gap-3">
                <span className="text-6xl sm:text-7xl font-semibold tracking-tight text-[#29232A] tabular-nums leading-none">
                  02
                </span>
                <span className="text-xl sm:text-2xl font-medium text-[#F43F78] leading-tight">
                  Years of Service
                </span>
              </div>
              <div className="h-px bg-[#F8A8C5]/45 my-6" />
              <p className="text-sm text-[#5E5660] leading-relaxed">
                Proudly serving clients through creativity, hands-on dedication, consistent print
                quality, and customer satisfaction—with a founder who started the journey at just
                12 years old.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#89818A]">
                <span>Founded at Age 12</span>
                <span aria-hidden="true" className="text-[#F8A8C5]">
                  ·
                </span>
                <span>Layout &amp; Printing</span>
                <span aria-hidden="true" className="text-[#F8A8C5]">
                  ·
                </span>
                <span>Customer-First Care</span>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Founder's Story */}
        <div
          ref={founderReveal.ref}
          className={`grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            founderReveal.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'
          }`}
        >
          {/* Portrait Frame */}
          <div className="lg:col-span-5 flex">
            <div className="relative w-full rounded-[32px] overflow-hidden bg-linear-to-b from-[#FCE4EC]/80 via-[#FFF9FC] to-[#FCE4EC]/45 border border-[#F8A8C5]/40 pt-8 px-6 flex flex-col justify-between min-h-[380px]">
              <div className="relative flex-1 flex items-end justify-center">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-0 w-60 h-60 rounded-full bg-radial from-[#F8A8C5]/45 via-[#FCE4EC]/20 to-transparent blur-2xl"
                />
                <div className="relative z-10 [mask-image:linear-gradient(to_bottom,black_90%,transparent_100%)]">
                  <img
                    src="/assets/owner_santa_straight.png"
                    alt="Jay Matt E. Catalan, Founder and Owner of JM's Layout and Printing Services"
                    referrerPolicy="no-referrer"
                    className="h-[310px] sm:h-[360px] w-auto max-w-full object-contain object-bottom"
                  />
                </div>
              </div>

              <div className="relative z-20 -mx-6 px-6 py-4 bg-white/80 backdrop-blur-md border-t border-[#FCE4EC] flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#29232A]">Jay Matt E. Catalan</p>
                  <p className="text-xs text-[#89818A]">
                    Founder &amp; Owner · Started at Age 12
                  </p>
                </div>
                <span className="text-[11px] font-semibold tracking-wider uppercase text-[#F43F78] whitespace-nowrap shrink-0">
                  Owner
                </span>
              </div>
            </div>
          </div>

          {/* Narrative */}
          <div className="lg:col-span-7 flex flex-col justify-center space-y-5">
            <p className="text-xs font-semibold text-[#F43F78] tracking-[0.14em] uppercase">
              Founder&apos;s Story
            </p>
            <h3 className="text-2xl sm:text-3xl font-semibold text-[#29232A] tracking-tight leading-[1.2] text-balance">
              Starting a Business at Just Twelve Years Old.
            </h3>
            <div className="space-y-4 text-[15px] sm:text-base text-[#5E5660] leading-[1.7] max-w-2xl">
              <p>
                Most people wait years before turning a creative passion into a livelihood. Jay Matt
                E. Catalan began that journey at just 12 years old—stepping forward as a young
                business owner driven by curiosity for graphic design, a love for visual creativity,
                and a deep respect for quality printing.
              </p>
              <p>
                Starting young came with real lessons in discipline, responsibility, and patience.
                Rather than letting age limit ambition, it became a motivation to work even harder:
                studying layout craftsmanship, listening carefully to every customer&apos;s vision,
                and ensuring every print met standards worthy of trust.
              </p>
              <p>
                Two years later, that same passion continues to guide {businessName}. What started
                as a bold dream built on heart and creativity has grown into a trusted service
                dedicated to helping customers bring their ideas cleanly and professionally to life.
              </p>
            </div>

            <div className="pt-4 border-t border-[#FCE4EC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <p className="text-sm font-semibold text-[#29232A]">Jay Matt E. Catalan</p>
              <p className="text-xs text-[#89818A]">
                Founder &amp; Owner · {businessName}
              </p>
            </div>
          </div>
        </div>

        {/* 3. Mission & Vision + Core Values */}
        <div
          ref={principlesReveal.ref}
          className={`space-y-16 transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            principlesReveal.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'
          }`}
        >
          {/* Mission & Vision Split */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-12 pt-10 border-t border-[#FCE4EC]">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#F43F78] tracking-[0.14em] uppercase">
                Our Mission
              </p>
              <h3 className="text-xl sm:text-2xl font-semibold text-[#29232A] tracking-tight">
                Quality Design &amp; Printing with Genuine Care.
              </h3>
              <p className="text-[15px] text-[#5E5660] leading-[1.7]">
                To provide dependable, creative, and high-quality layout and printing services that
                help every customer communicate their ideas clearly—backed by honest service,
                careful attention to detail, and a commitment to satisfaction on every order.
              </p>
            </div>

            <div className="space-y-3 md:pl-8 md:border-l md:border-[#FCE4EC]">
              <p className="text-xs font-semibold text-[#F43F78] tracking-[0.14em] uppercase">
                Our Vision
              </p>
              <h3 className="text-xl sm:text-2xl font-semibold text-[#29232A] tracking-tight">
                Growing with Purpose and Lasting Trust.
              </h3>
              <p className="text-[15px] text-[#5E5660] leading-[1.7]">
                To continue growing {businessName} into a widely trusted creative and printing
                partner—remembered not only for crisp work and innovation, but for the heart,
                resilience, and young entrepreneurial spirit that started it all.
              </p>
            </div>
          </div>

          {/* Core Values */}
          <div className="space-y-8">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#F43F78] tracking-[0.14em] uppercase">
                What Guides Us
              </p>
              <h3 className="text-2xl sm:text-3xl font-semibold text-[#29232A] tracking-tight">
                Our Core Values
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
              {CORE_VALUES.map((val) => (
                <div
                  key={val.title}
                  className="group pt-5 border-t border-[#F8A8C5]/60 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1"
                >
                  <p className="text-xs font-mono font-semibold text-[#F43F78] tabular-nums">
                    {val.number}
                  </p>
                  <h4 className="text-lg font-semibold text-[#29232A] mt-2">{val.title}</h4>
                  <p className="text-sm text-[#5E5660] leading-[1.65] mt-2">{val.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 4. Business Journey Timeline */}
        <div
          ref={timelineReveal.ref}
          className={`pt-10 border-t border-[#FCE4EC] space-y-10 transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            timelineReveal.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'
          }`}
        >
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold text-[#F43F78] tracking-[0.14em] uppercase">
              Our Journey
            </p>
            <h3 className="text-2xl sm:text-3xl font-semibold text-[#29232A] tracking-tight text-balance">
              From a Young Dream to Two Years of Service.
            </h3>
            <p className="text-sm sm:text-[15px] text-[#5E5660] leading-relaxed">
              Every milestone reflects steady effort, creative passion, and the customers who trusted
              us along the way.
            </p>
          </div>

          <div className="relative">
            {/* Horizontal connecting line on desktop */}
            <div
              aria-hidden="true"
              className="hidden lg:block absolute top-5 left-5 right-5 h-px bg-linear-to-r from-[#F43F78]/35 via-[#F8A8C5]/75 to-[#F43F78]/25"
            />
            {/* Vertical connecting line on mobile/tablet */}
            <div
              aria-hidden="true"
              className="lg:hidden absolute top-5 bottom-5 left-5 w-px bg-linear-to-b from-[#F43F78]/35 via-[#F8A8C5]/75 to-[#F43F78]/20"
            />

            <ol className="grid grid-cols-1 lg:grid-cols-4 gap-8 lg:gap-6">
              {JOURNEY_MILESTONES.map((item) => (
                <li
                  key={item.step}
                  className="group relative flex lg:flex-col items-start gap-5 lg:gap-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5"
                >
                  <div className="relative z-10 w-10 h-10 rounded-full bg-white border border-[#F8A8C5] text-[#F43F78] font-mono text-xs font-semibold tabular-nums flex items-center justify-center shrink-0 shadow-[0_6px_18px_-8px_rgba(244,63,120,0.35)] transition-colors duration-200 group-hover:bg-[#F43F78] group-hover:text-white group-hover:border-[#F43F78]">
                    {item.step}
                  </div>
                  <div className="space-y-1.5 pt-0.5 lg:pt-1">
                    <p className="text-xs font-medium text-[#F43F78]">{item.stage}</p>
                    <h4 className="text-base font-semibold text-[#29232A]">{item.title}</h4>
                    <p className="text-sm text-[#5E5660] leading-[1.65]">{item.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* 5. Official DTI Business Registration (Blurred for Privacy) */}
        <div
          ref={dtiReveal.ref}
          className={`pt-10 border-t border-[#FCE4EC] grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            dtiReveal.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'
          }`}
        >
          <div className="lg:col-span-7 space-y-5">
            <p className="text-xs font-semibold text-[#F43F78] tracking-[0.14em] uppercase">
              Business Registration
            </p>
            <h3 className="text-2xl sm:text-3xl font-semibold text-[#29232A] tracking-tight text-balance">
              Registered with the Department of Trade and Industry.
            </h3>
            <p className="text-[15px] sm:text-base text-[#5E5660] leading-[1.7] max-w-2xl">
              {businessName} holds a DTI Certificate of Business Name Registration under Municipal
              scope in Region X (Northern Mindanao), reinforcing our commitment to trustworthy,
              legitimate service for every customer.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-3 border-t border-[#FCE4EC]">
              <div>
                <p className="text-xs font-medium text-[#89818A]">Issuing Agency</p>
                <p className="text-sm font-semibold text-[#29232A] mt-0.5">
                  DTI Philippines
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#89818A]">Registration Scope</p>
                <p className="text-sm font-semibold text-[#29232A] mt-0.5">
                  Municipal · Region X
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 text-xs text-[#89818A] leading-relaxed max-w-xl">
              <Lock className="w-4 h-4 text-[#F43F78] shrink-0 mt-0.5" />
              <p>
                For security and privacy protection, the Business Name registration number,
                verification QR code, and reference code are permanently blurred on this public copy.
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <div
              onContextMenu={(e) => e.preventDefault()}
              className="relative w-full max-w-[360px] rounded-[26px] bg-white border border-[#F8A8C5]/50 p-3 shadow-[0_18px_40px_-20px_rgba(244,63,120,0.22)] select-none"
            >
              <div className="relative overflow-hidden rounded-[18px] border border-[#FCE4EC] bg-white aspect-[486/695]">
                <img
                  src="/assets/dti_certificate_protected.png"
                  alt="DTI Certificate of Business Name Registration for JM's Layout and Printing Services with registration number and QR code blurred for privacy"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain pointer-events-none select-none"
                />
              </div>
              <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#89818A] text-center mt-2.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#F43F78] shrink-0" />
                <span>DTI Registered · Registration Number &amp; QR Blurred</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
