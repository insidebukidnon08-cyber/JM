import { Home, LayoutGrid, Package, ShoppingBag, User as UserIcon } from 'lucide-react';
import type { User } from 'firebase/auth';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import type { BusinessSettings } from '../types';

export type ActiveRoute = 'home' | 'services' | 'track' | 'orders' | 'admin';

interface NavbarProps {
  activeRoute: ActiveRoute;
  onNavigate: (route: ActiveRoute) => void;
  cartCount: number;
  onOpenCart: () => void;
  settings: BusinessSettings;
  user: User | null;
}

export function Navbar({
  activeRoute,
  onNavigate,
  cartCount,
  onOpenCart,
  settings,
  user,
}: NavbarProps) {
  const navItems: { id: ActiveRoute; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'services', label: 'Services' },
    { id: 'track', label: 'Track Order' },
    { id: 'orders', label: 'My Orders' },
    { id: 'admin', label: 'Admin' },
  ];

  const handleLinkClick = (route: ActiveRoute) => {
    onNavigate(route);
  };

  return (
    <>
      {/* Top Bar: Clean 3-Zone Pink Frosted Navigation */}
      <header className="relative md:sticky md:top-0 z-40 bg-[#FFF9FC]/90 backdrop-blur-md border-b border-[#FCE4EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Lockup */}
          <button
            type="button"
            onClick={() => handleLinkClick('home')}
            className="flex items-center gap-3 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#F43F78] rounded-full"
          >
            <img
              src={settings.logoUrl || BUSINESS_LOGO_URL}
              alt="JM's Layout and Printing Services logo"
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-full object-cover border-2 border-[#F8A8C5] shadow-xs shrink-0"
            />
            <span className="font-semibold text-base sm:text-lg tracking-tight text-[#29232A] whitespace-nowrap shrink-0">
              JM&apos;s Layout &amp; Printing
            </span>
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#89818A]">
            {navItems.map((item) => {
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleLinkClick(item.id)}
                  className={`py-1.5 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    isActive
                      ? 'text-[#F43F78] border-[#F43F78] font-semibold'
                      : 'border-transparent hover:text-[#29232A] hover:border-[#F8A8C5]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Pill Cart CTA (plus mobile profile avatar shortcut) */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenCart}
              className="pink-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
              <span>Cart</span>
              <span className="tabular-nums text-xs bg-white text-[#F43F78] font-semibold px-2 py-0.5 rounded-full">
                {cartCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Floating Bottom Navigation Dock (Airbnb-inspired rounded pill bar) */}
      {activeRoute !== 'admin' && (
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-3 left-3 right-3 z-40 rounded-full bg-white/95 backdrop-blur-md border border-[#FCE4EC] shadow-[0_14px_36px_-8px_rgba(244,63,120,0.28)] px-2 py-1.5"
        >
          <div className="grid grid-cols-5 items-center">
            <button
              type="button"
              onClick={() => handleLinkClick('home')}
              className={`flex flex-col items-center justify-center min-h-[44px] rounded-full transition-colors ${
                activeRoute === 'home' ? 'text-[#F43F78]' : 'text-[#89818A]'
              }`}
            >
              <Home className="w-5 h-5" strokeWidth={activeRoute === 'home' ? 2.4 : 1.8} />
              <span className="text-[10px] font-medium mt-0.5">Home</span>
            </button>

            <button
              type="button"
              onClick={() => handleLinkClick('services')}
              className={`flex flex-col items-center justify-center min-h-[44px] rounded-full transition-colors ${
                activeRoute === 'services' ? 'text-[#F43F78]' : 'text-[#89818A]'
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
                <ShoppingBag className="w-5 h-5 text-white" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-[#29232A] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleLinkClick('track')}
              className={`flex flex-col items-center justify-center min-h-[44px] rounded-full transition-colors ${
                activeRoute === 'track' ? 'text-[#F43F78]' : 'text-[#89818A]'
              }`}
            >
              <Package className="w-5 h-5" strokeWidth={activeRoute === 'track' ? 2.4 : 1.8} />
              <span className="text-[10px] font-medium mt-0.5">Orders</span>
            </button>

            <button
              type="button"
              onClick={() => handleLinkClick('orders')}
              className={`flex flex-col items-center justify-center min-h-[44px] rounded-full transition-colors ${
                activeRoute === 'orders' ? 'text-[#F43F78]' : 'text-[#89818A]'
              }`}
            >
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt="Profile"
                  referrerPolicy="no-referrer"
                  className={`w-5 h-5 rounded-full object-cover ${
                    activeRoute === 'orders' ? 'ring-2 ring-[#F43F78]' : ''
                  }`}
                />
              ) : (
                <UserIcon className="w-5 h-5" strokeWidth={activeRoute === 'orders' ? 2.4 : 1.8} />
              )}
              <span className="text-[10px] font-medium mt-0.5">Profile</span>
            </button>
          </div>
        </nav>
      )}
    </>
  );
}
