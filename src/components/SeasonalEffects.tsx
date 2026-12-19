import { useEffect, useRef } from 'react';
import type { SeasonalTheme } from '../types';

interface SeasonalEffectsProps {
  theme: SeasonalTheme;
  /** 'hero' renders fireworks inside the hero canvas; 'ambient' renders subtle viewport particles */
  mode?: 'hero' | 'ambient';
}

interface Snowflake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftPhase: number;
  driftSpeed: number;
  driftAmp: number;
  alpha: number;
}

interface HolidaySpark {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftX: number;
  alpha: number;
  twinklePhase: number;
  twinkleSpeed: number;
  color: string;
  isStar: boolean;
}

interface FireworkRocket {
  x: number;
  y: number;
  targetY: number;
  vy: number;
  vx: number;
  color: string;
  trail: Array<{ x: number; y: number }>;
}

interface FireworkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  decay: number;
  size: number;
  color: string;
  gravity: number;
  twinkle: boolean;
}

const FIREWORK_PALETTES = [
  ['#FDE68A', '#F59E0B', '#FFFBEB'], // Champagne Gold
  ['#F9A8D4', '#F43F78', '#FFE4E6'], // Rose Pink
  ['#93C5FD', '#E0F2FE', '#FFFFFF'], // Ice Silver Blue
  ['#FCD34D', '#FB923C', '#FEF3C7'], // Warm Amber
  ['#C4B5FD', '#FDE68A', '#FFFFFF'], // Lavender Gold
];

const HOLIDAY_COLORS = ['#F59E0B', '#FB923C', '#F43F78', '#FDE68A', '#F97316', '#FFFFFF'];

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const radius = i % 2 === 0 ? outerR : innerR;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

export function SeasonalEffects({ theme, mode = 'ambient' }: SeasonalEffectsProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (theme === 'NORMAL') return;
    if (mode === 'hero' && theme !== 'NEW_YEAR') return;
    if (mode === 'ambient' && theme === 'NEW_YEAR') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const parent = mode === 'hero' ? canvas.parentElement : null;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, w);
      height = Math.max(1, h);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    // 1. CHRISTMAS — Gentle falling snow
    if (theme === 'CHRISTMAS' && mode === 'ambient') {
      const count = Math.min(68, Math.max(28, Math.floor(window.innerWidth / 22)));
      const flakes: Snowflake[] = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.6 + Math.random() * 3.4,
        speedY: 0.45 + Math.random() * 0.95,
        driftPhase: Math.random() * Math.PI * 2,
        driftSpeed: 0.008 + Math.random() * 0.015,
        driftAmp: 0.3 + Math.random() * 0.7,
        alpha: 0.42 + Math.random() * 0.48,
      }));

      const animateSnow = () => {
        ctx.clearRect(0, 0, width, height);
        for (const f of flakes) {
          f.driftPhase += f.driftSpeed;
          f.y += f.speedY;
          f.x += Math.sin(f.driftPhase) * f.driftAmp;

          if (f.y > height + 10) {
            f.y = -10;
            f.x = Math.random() * width;
          }
          if (f.x > width + 10) f.x = -10;
          if (f.x < -10) f.x = width + 10;

          ctx.save();
          ctx.globalAlpha = f.alpha;
          const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 1.9);
          grad.addColorStop(0, 'rgba(255,255,255,1)');
          grad.addColorStop(0.55, 'rgba(255,248,248,0.75)');
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * 1.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        rafId = window.requestAnimationFrame(animateSnow);
      };

      rafId = window.requestAnimationFrame(animateSnow);
    }

    // 2. HOLIDAY — Warm floating starlight bokeh & festive confetti
    if (theme === 'HOLIDAY' && mode === 'ambient') {
      const count = Math.min(44, Math.max(20, Math.floor(window.innerWidth / 34)));
      const sparks: HolidaySpark[] = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 2.5 + Math.random() * 5.2,
        speedY: 0.28 + Math.random() * 0.55,
        driftX: (Math.random() - 0.5) * 0.35,
        alpha: 0.28 + Math.random() * 0.42,
        twinklePhase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.02 + Math.random() * 0.03,
        color: HOLIDAY_COLORS[Math.floor(Math.random() * HOLIDAY_COLORS.length)],
        isStar: Math.random() > 0.42,
      }));

      const animateHoliday = () => {
        ctx.clearRect(0, 0, width, height);
        for (const s of sparks) {
          s.twinklePhase += s.twinkleSpeed;
          s.y -= s.speedY;
          s.x += s.driftX + Math.sin(s.twinklePhase * 0.5) * 0.18;

          if (s.y < -18) {
            s.y = height + 18;
            s.x = Math.random() * width;
          }
          if (s.x > width + 18) s.x = -18;
          if (s.x < -18) s.x = width + 18;

          const twinkleAlpha = s.alpha * (0.65 + 0.35 * Math.sin(s.twinklePhase));
          ctx.save();
          ctx.globalAlpha = twinkleAlpha;
          ctx.fillStyle = s.color;
          if (s.isStar) {
            ctx.shadowColor = s.color;
            ctx.shadowBlur = 10;
            drawFourPointStar(ctx, s.x, s.y, s.r * 1.45, s.r * 0.42);
          } else {
            const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 2);
            grad.addColorStop(0, s.color);
            grad.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r * 2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        rafId = window.requestAnimationFrame(animateHoliday);
      };

      rafId = window.requestAnimationFrame(animateHoliday);
    }

    // 3. NEW_YEAR — Live animated midnight fireworks in the hero sky
    if (theme === 'NEW_YEAR' && mode === 'hero') {
      const rockets: FireworkRocket[] = [];
      const particles: FireworkParticle[] = [];
      const stars = Array.from({ length: 48 }, () => ({
        x: Math.random(),
        y: Math.random() * 0.78,
        r: 0.7 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2,
        speed: 0.015 + Math.random() * 0.028,
      }));

      let lastLaunch = 0;
      const launchRocket = (preferredSide?: 'left' | 'right' | 'center') => {
        const palette = FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
        const color = palette[Math.floor(Math.random() * palette.length)];
        let startX = width * (0.1 + Math.random() * 0.8);
        if (preferredSide === 'left') startX = width * (0.08 + Math.random() * 0.28);
        if (preferredSide === 'right') startX = width * (0.64 + Math.random() * 0.28);
        if (preferredSide === 'center') startX = width * (0.34 + Math.random() * 0.32);

        rockets.push({
          x: startX,
          y: height * 0.92,
          targetY: height * (0.1 + Math.random() * 0.34),
          vy: -(6.8 + Math.random() * 3.1),
          vx: (Math.random() - 0.5) * 1.1,
          color,
          trail: [],
        });
      };

      const explode = (x: number, y: number) => {
        const palette = FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
        const count = 42 + Math.floor(Math.random() * 24);
        for (let i = 0; i < count; i++) {
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
          const speed = 1.4 + Math.random() * 3.8;
          particles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            alpha: 1,
            decay: 0.011 + Math.random() * 0.011,
            size: 1.5 + Math.random() * 2.1,
            color: palette[Math.floor(Math.random() * palette.length)],
            gravity: 0.048,
            twinkle: Math.random() > 0.5,
          });
        }
        // Bright inner gold core burst
        for (let i = 0; i < 12; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 0.5 + Math.random() * 1.4;
          particles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            alpha: 1,
            decay: 0.018 + Math.random() * 0.01,
            size: 1.8 + Math.random() * 1.6,
            color: '#FFFBEB',
            gravity: 0.02,
            twinkle: true,
          });
        }
      };

      // Seed opening celebration right away so users see fireworks immediately
      launchRocket('left');
      launchRocket('right');
      explode(width * 0.22, height * 0.24);
      explode(width * 0.78, height * 0.22);

      const animateFireworks = (time: number) => {
        ctx.clearRect(0, 0, width, height);

        // Twinkling midnight stars
        for (const st of stars) {
          st.phase += st.speed;
          const a = 0.28 + 0.55 * (0.5 + 0.5 * Math.sin(st.phase));
          ctx.fillStyle = `rgba(255, 251, 235, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(st.x * width, st.y * height, st.r, 0, Math.PI * 2);
          ctx.fill();
        }

        if (time - lastLaunch > 1050 && rockets.length < 4) {
          lastLaunch = time;
          const pick = Math.random();
          launchRocket(pick < 0.42 ? 'left' : pick < 0.84 ? 'right' : 'center');
          if (Math.random() > 0.55) {
            launchRocket(pick < 0.5 ? 'right' : 'left');
          }
        }

        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i];
          r.trail.push({ x: r.x, y: r.y });
          if (r.trail.length > 9) r.trail.shift();

          r.x += r.vx;
          r.y += r.vy;
          r.vy += 0.055;

          for (let t = 0; t < r.trail.length; t++) {
            const pt = r.trail[t];
            ctx.fillStyle = r.color;
            ctx.globalAlpha = ((t + 1) / r.trail.length) * 0.55;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
          ctx.fill();

          if (r.y <= r.targetY || r.vy >= -0.6) {
            explode(r.x, r.y);
            rockets.splice(i, 1);
          }
        }

        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.985;
          p.vy = p.vy * 0.985 + p.gravity;
          p.alpha -= p.decay;

          if (p.alpha <= 0.02) {
            particles.splice(i, 1);
            continue;
          }

          ctx.save();
          const flick = p.twinkle ? 0.72 + Math.random() * 0.28 : 1;
          ctx.globalAlpha = Math.max(0, p.alpha * flick);
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        rafId = window.requestAnimationFrame(animateFireworks);
      };

      rafId = window.requestAnimationFrame(animateFireworks);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [theme, mode]);

  if (theme === 'NORMAL') return null;
  if (mode === 'hero' && theme !== 'NEW_YEAR') return null;
  if (mode === 'ambient' && theme === 'NEW_YEAR') return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={
        mode === 'hero'
          ? 'pointer-events-none absolute inset-0 w-full h-full z-0'
          : 'pointer-events-none fixed inset-0 w-full h-full z-30'
      }
    />
  );
}
