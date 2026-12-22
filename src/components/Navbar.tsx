import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCheck,
  CheckCircle2,
  FileImage,
  Gift,
  Home,
  LayoutGrid,
  Package,
  ShoppingBag,
  Sparkles,
  User as UserIcon,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { LocalCustomerUser } from '../lib/localAuth';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import type { BusinessSettings, SeasonalTheme } from '../types';

export type ActiveRoute =
  | 'home'
  | 'services'
  | 'about'
  | 'influencers'
  | 'badges'
  | 'orders'
  | 'admin';

export interface ClientNotificationItem {
  id: string;
  orderCode?: string;
  kind: 'status' | 'proof' | 'payment' | 'quote' | 'pickup' | 'promo' | 'note';
  tone: 'pink' | 'emerald' | 'sky' | 'amber' | 'purple' | 'red';
  title: string;
  message: string;
  timeLabel?: string;
  unread: boolean;
  targetRoute: ActiveRoute;
}

interface NavbarProps {
  activeRoute: ActiveRoute;
  onNavigate: (route: ActiveRoute) => void;
  cartCount: number;
  onOpenCart: () => void;
  settings: BusinessSettings;
  theme?: SeasonalTheme;
  user: User | null;
  localUser?: LocalCustomerUser | null;
  notifications?: ClientNotificationItem[];
  unreadCount?: number;
  onMarkAllNotificationsRead?: () => void;
  onNotificationClick?: (item: ClientNotificationItem) => void;
  onOpenAuth?: () => void;
}

export function Navbar({
  activeRoute,
  onNavigate,
  cartCount,
  onOpenCart,
  settings,
  theme = 'NORMAL',
  user,
  localUser = null,
  notifications = [],
  unreadCount = 0,
  onMarkAllNotificationsRead,
  onNotificationClick,
  onOpenAuth,
}: NavbarProps) {
  const isSignedIn = Boolean(user || localUser);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!notifOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [notifOpen]);

  const navItems: { id: ActiveRoute; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'services', label: 'Services' },
    { id: 'about', label: 'About Us' },
    { id: 'influencers', label: 'Influencer Clients' },
    { id: 'badges', label: 'Badges & Achievements' },
    { id: 'orders', label: 'My Orders' },
    { id: 'admin', label: 'Admin' },
  ];

  const handleLinkClick = (route: ActiveRoute) => {
    setNotifOpen(false);
    onNavigate(route);
  };

  const renderNotifIcon = (item: ClientNotificationItem) => {
    const toneClass =
      item.tone === 'emerald'
        ? 'bg-emerald-100 text-emerald-700'
        : item.tone === 'sky'
          ? 'bg-sky-100 text-sky-700'
          : item.tone === 'amber'
            ? 'bg-amber-100 text-amber-800'
            : item.tone === 'purple'
              ? 'bg-purple-100 text-purple-700'
              : item.tone === 'red'
                ? 'bg-red-100 text-red-700'
                : 'bg-[#FCE4EC] text-[#F43F78]';

    const icon =
      item.kind === 'proof' ? (
        <FileImage className="w-4 h-4" />
      ) : item.kind === 'payment' ? (
        item.tone === 'red' ? (
          <XCircle className="w-4 h-4" />
        ) : (
          <CheckCircle2 className="w-4 h-4" />
        )
      ) : item.kind === 'pickup' ? (
        <Calendar className="w-4 h-4" />
      ) : item.kind === 'promo' ? (
        <Gift className="w-4 h-4" />
      ) : item.kind === 'quote' ? (
        <Sparkles className="w-4 h-4" />
      ) : (
        <Package className="w-4 h-4" />
      );

    return (
      <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${toneClass}`}>
        {icon}
      </div>
    );
  };

  return (
    <>
      {/* Top Bar: Clean 3-Zone Frosted Navigation (Theme-Aware) */}
      <header className="relative md:sticky md:top-0 z-40 theme-header bg-[#FFF9FC]/72 backdrop-blur-xl backdrop-saturate-150 border-b border-white/80 shadow-[0_6px_24px_-14px_rgba(244,63,120,0.22)]">
        {/* Optional Seasonal Greeting Ribbon & Twinkling Lights */}
        {theme === 'CHRISTMAS' && (
          <div className="relative bg-linear-to-r from-[#14532D] via-[#991B1B] to-[#14532D] text-[#FFFBEB] text-[11px] font-medium py-1.5 px-4 text-center overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0.5 flex items-center justify-around opacity-90"
            >
              {Array.from({ length: 14 }).map((_, idx) => (
                <span
                  key={idx}
                  className="fairy-bulb w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor:
                      idx % 3 === 0 ? '#FDE68A' : idx % 3 === 1 ? '#FCA5A5' : '#86EFAC',
                    boxShadow:
                      idx % 3 === 0
                        ? '0 0 6px #FDE68A'
                        : idx % 3 === 1
                          ? '0 0 6px #F87171'
                          : '0 0 6px #4ADE80',
                    animationDelay: `${(idx % 5) * 0.35}s`,
                  }}
                />
              ))}
            </div>
            <span className="relative z-10 tracking-wide">
              Season&apos;s Greetings — Merry Christmas from {settings.businessName}
            </span>
          </div>
        )}
        {theme === 'NEW_YEAR' && (
          <div className="bg-linear-to-r from-[#0F172A] via-[#312E81] to-[#0F172A] border-b border-amber-400/30 text-[#FEF3C7] text-[11px] font-medium py-1.5 px-4 text-center tracking-wide">
            <span className="inline-flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Happy New Year from {settings.businessName} — Wishing You a Bright Year Ahead</span>
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            </span>
          </div>
        )}
        {theme === 'HOLIDAY' && (
          <div className="bg-linear-to-r from-[#EA580C] via-[#E11D48] to-[#D97706] text-white text-[11px] font-medium py-1.5 px-4 text-center tracking-wide">
            Happy Holidays — Thank You for Celebrating with {settings.businessName}
          </div>
        )}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Brand Lockup */}
          <button
            type="button"
            onClick={() => handleLinkClick('home')}
            className="theme-brand-pill flex items-center gap-2.5 sm:gap-3 pr-3 sm:pr-3.5 pl-1 py-1 bg-white/55 hover:bg-white/80 border border-white/80 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#F43F78] rounded-full min-w-0"
          >
            <img
              src={settings.logoUrl || BUSINESS_LOGO_URL}
              alt="JM's Layout and Printing Services logo"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-full object-cover border-2 border-[#F8A8C5] shadow-xs shrink-0"
            />
            <span
              className={`font-semibold text-sm sm:text-lg tracking-tight whitespace-nowrap shrink-0 ${
                theme === 'NEW_YEAR' ? 'text-[#FEF3C7]' : 'text-[#29232A]'
              }`}
            >
              JM&apos;s Layout &amp; Printing
            </span>
          </button>

          {/* Zone 2: Frosted Glass Nav Pill Group */}
          <nav className="hidden md:flex items-center gap-0.5 lg:gap-1 p-1.5 rounded-full glass-nav-track text-xs xl:text-[13px] font-medium min-w-0">
            {navItems.map((item) => {
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={
                    item.id === 'influencers'
                      ? 'Featured Influencer & Vlogger Clients'
                      : item.id === 'badges'
                        ? 'Badges & Achievements'
                        : undefined
                  }
                  onClick={() => handleLinkClick(item.id)}
                  className={`px-2 lg:px-2.5 xl:px-3 py-1.5 rounded-full whitespace-nowrap shrink-0 glass-nav-pill ${
                    isActive ? 'glass-nav-pill-active' : ''
                  }`}
                >
                  {item.id === 'badges' ? (
                    <>
                      <span className="hidden xl:inline">Badges &amp; Achievements</span>
                      <span className="xl:hidden">Badges</span>
                    </>
                  ) : item.id === 'influencers' ? (
                    <>
                      <span className="hidden xl:inline">Influencer Clients</span>
                      <span className="xl:hidden">Influencers</span>
                    </>
                  ) : (
                    item.label
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Sign In (guests) + Notifications Bell + Primary Frosted Pill Cart CTA */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {!isSignedIn && onOpenAuth && (
              <button
                type="button"
                onClick={onOpenAuth}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 h-10 rounded-full text-xs font-semibold border whitespace-nowrap ${
                  theme === 'NEW_YEAR'
                    ? 'bg-white/10 hover:bg-white/20 border-amber-200/30 text-[#FEF3C7]'
                    : 'bg-white/75 hover:bg-white border-white/90 text-[#29232A]'
                }`}
              >
                <UserIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}
            {!user && localUser && (
              <button
                type="button"
                onClick={() => handleLinkClick('orders')}
                title={`Signed in as @${localUser.username}`}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 h-10 rounded-full text-xs font-semibold border whitespace-nowrap max-w-[140px] ${
                  theme === 'NEW_YEAR'
                    ? 'bg-white/10 hover:bg-white/20 border-amber-200/30 text-[#FEF3C7]'
                    : 'bg-white/75 hover:bg-white border-white/90 text-[#29232A]'
                }`}
              >
                <UserIcon className="w-3.5 h-3.5 shrink-0 text-[#F43F78]" />
                <span className="truncate">@{localUser.username}</span>
              </button>
            )}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
                aria-expanded={notifOpen}
                className={`relative w-10 h-10 rounded-full flex items-center justify-center border ${
                  notifOpen
                    ? theme === 'NEW_YEAR'
                      ? 'bg-amber-300/25 border-amber-300/60 text-[#FEF3C7]'
                      : 'bg-[#FCE4EC]/85 border-[#F43F78]/45 text-[#F43F78]'
                    : theme === 'NEW_YEAR'
                      ? 'bg-white/10 hover:bg-white/20 border-amber-200/30 text-[#FEF3C7]'
                      : 'bg-white/65 hover:bg-white/90 border-white/85 text-[#29232A]'
                }`}
              >
                <Bell className="w-4.5 h-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-[#F43F78] text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm ring-2 ring-white">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="Customer notifications"
                  className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 top-[70px] sm:top-12 sm:w-96 z-50 rounded-[24px] bg-white/92 backdrop-blur-xl backdrop-saturate-180 border border-white/90 shadow-[0_24px_60px_-14px_rgba(41,35,42,0.28),0_8px_24px_-8px_rgba(244,63,120,0.2)] overflow-hidden animate-fade-slide-up"
                >
                  <div className="px-4 py-3.5 border-b border-[#FCE4EC] flex items-center justify-between gap-2 bg-[#FFF9FC]/80">
                    <div>
                      <h3 className="text-sm font-semibold text-[#29232A]">Notifications</h3>
                      <p className="text-[11px] text-[#89818A]">
                        {isSignedIn
                          ? unreadCount > 0
                            ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}`
                            : user
                              ? 'All caught up on your orders'
                              : `Signed in as @${localUser?.username}`
                          : 'Sign in for live order updates'}
                      </p>
                    </div>
                    {user && unreadCount > 0 && onMarkAllNotificationsRead && (
                      <button
                        type="button"
                        onClick={() => onMarkAllNotificationsRead()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/80 border border-[#FCE4EC] hover:border-[#F8A8C5] text-[11px] font-semibold text-[#F43F78]"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark read</span>
                      </button>
                    )}
                  </div>

                  {!isSignedIn ? (
                    <div className="p-5 text-center space-y-3">
                      <div className="w-11 h-11 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center mx-auto">
                        <Bell className="w-5 h-5" />
                      </div>
                      <p className="text-xs text-[#89818A] leading-relaxed">
                        Sign in with Username &amp; Password, Facebook, or Google to track your print orders and receive updates.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onOpenAuth?.();
                        }}
                        className="pink-btn-primary px-5 py-2 rounded-full text-xs font-semibold"
                      >
                        Sign In / Create Account
                      </button>
                    </div>
                  ) : notifications.length === 0 ? (
                    <div className="p-6 text-center space-y-1.5">
                      <Bell className="w-7 h-7 text-[#F8A8C5] mx-auto" />
                      <p className="text-xs font-semibold text-[#29232A]">No notifications yet</p>
                      <p className="text-[11px] text-[#89818A]">
                        Updates for your print orders, payment confirmations, proofs, and promos will show up here.
                      </p>
                    </div>
                  ) : (
                    <div className="max-h-80 overflow-y-auto divide-y divide-[#FCE4EC]/75">
                      {notifications.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            if (onNotificationClick) {
                              onNotificationClick(item);
                            } else {
                              handleLinkClick(item.targetRoute);
                            }
                          }}
                          className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors ${
                            item.unread
                              ? 'bg-[#FCE4EC]/30 hover:bg-[#FCE4EC]/50'
                              : 'bg-transparent hover:bg-[#FFF9FC]'
                          }`}
                        >
                          {renderNotifIcon(item)}
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-[#29232A] leading-snug">
                                {item.title}
                              </p>
                              {item.unread && (
                                <span
                                  aria-hidden="true"
                                  className="w-2 h-2 rounded-full bg-[#F43F78] shrink-0 mt-1"
                                />
                              )}
                            </div>
                            <p className="text-[11px] text-[#6B626D] leading-relaxed line-clamp-2">
                              {item.message}
                            </p>
                            {(item.orderCode || item.timeLabel) && (
                              <p className="text-[10px] text-[#89818A] font-mono pt-0.5">
                                {[item.orderCode, item.timeLabel].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {isSignedIn && (
                    <div className="px-4 py-2.5 border-t border-[#FCE4EC] bg-[#FFF9FC]/80 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleLinkClick('orders')}
                        className="w-full py-2 rounded-full bg-white/80 border border-[#FCE4EC] hover:border-[#F8A8C5] text-xs font-semibold text-[#F43F78]"
                      >
                        View My Orders
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenCart}
              className="pink-btn-primary inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4 relative z-10" aria-hidden="true" />
              <span className="relative z-10">Cart</span>
              <span className="relative z-10 tabular-nums text-xs bg-white/95 backdrop-blur-sm text-[#F43F78] font-semibold px-2 py-0.5 rounded-full shadow-xs">
                {cartCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Floating Bottom Navigation Dock (Frosted Glass Pill Bar) */}
      {activeRoute !== 'admin' && (
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-3 left-3 right-3 z-40 rounded-full bg-white/75 backdrop-blur-xl backdrop-saturate-180 border border-white/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_14px_36px_-8px_rgba(244,63,120,0.3)] px-2 py-1.5"
        >
          <div className="grid grid-cols-5 items-center gap-1">
            <button
              type="button"
              onClick={() => handleLinkClick('home')}
              className={`flex flex-col items-center justify-center min-h-[44px] rounded-full ${
                activeRoute === 'home'
                  ? 'bg-[#FCE4EC]/80 border border-[#F8A8C5]/70 text-[#F43F78]'
                  : 'bg-white/40 border border-white/60 text-[#89818A]'
              }`}
            >
              <Home className="w-5 h-5" strokeWidth={activeRoute === 'home' ? 2.4 : 1.8} />
              <span className="text-[10px] font-medium mt-0.5">Home</span>
            </button>

            <button
              type="button"
              onClick={() => handleLinkClick('services')}
              className={`flex flex-col items-center justify-center min-h-[44px] rounded-full ${
                activeRoute === 'services'
                  ? 'bg-[#FCE4EC]/80 border border-[#F8A8C5]/70 text-[#F43F78]'
                  : 'bg-white/40 border border-white/60 text-[#89818A]'
              }`}
            >
              <LayoutGrid
                className="w-5 h-5"
                strokeWidth={activeRoute === 'services' ? 2.4 : 1.8}
              />
              <span className="text-[10px] font-medium mt-0.5">Services</span>
            </button>

            {/* Center Elevated Pink Action Button for Cart */}
            <div className="flex justify-center -mt-4">
              <button
                type="button"
                onClick={onOpenCart}
                aria-label={`Open cart (${cartCount} items)`}
                className="relative w-13 h-13 rounded-full pink-btn-primary flex items-center justify-center border-4 border-[#FFF9FC]"
              >
                <ShoppingBag className="w-5 h-5 text-white relative z-10" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-[#29232A] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums z-10">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleLinkClick('orders')}
              className={`relative flex flex-col items-center justify-center min-h-[44px] rounded-full ${
                activeRoute === 'orders'
                  ? 'bg-[#FCE4EC]/80 border border-[#F8A8C5]/70 text-[#F43F78]'
                  : 'bg-white/40 border border-white/60 text-[#89818A]'
              }`}
            >
              <Package className="w-5 h-5" strokeWidth={activeRoute === 'orders' ? 2.4 : 1.8} />
              <span className="text-[10px] font-medium mt-0.5">My Orders</span>
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-3 w-2 h-2 rounded-full bg-[#F43F78]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => handleLinkClick('admin')}
              className="flex flex-col items-center justify-center min-h-[44px] rounded-full bg-white/40 border border-white/60 text-[#89818A]"
            >
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt="Account"
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover"
                />
              ) : (
                <UserIcon className="w-5 h-5" strokeWidth={1.8} />
              )}
              <span className="text-[10px] font-medium mt-0.5">Admin</span>
            </button>
          </div>
        </nav>
      )}
    </>
  );
}
