import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, MessageCircle, ShoppingBag, Sparkles } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, testConnection } from './lib/firebase';
import {
  fetchCategories,
  fetchProducts,
  fetchPublicSettings,
} from './lib/firestoreStore';
import {
  DEFAULT_BUSINESS_SETTINGS,
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
} from './data/seedCatalog';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar, type ActiveRoute } from './components/Navbar';
import { StorefrontView } from './components/StorefrontView';
import { ServiceOrderModal } from './components/ServiceOrderModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { OrderTrackingView } from './components/OrderTrackingView';
import { AdminPortal } from './components/AdminPortal';
import {
  DELIVERY_OPTION_LABELS,
  type BusinessSettings,
  type CartItem,
  type Category,
  type DeliveryOption,
  type PaymentMethod,
  type Product,
  type PublicPromoBannerInfo,
  type UploadedFileMeta,
} from './types';

function MainApp() {
  const [user, setUser] = useState<User | null>(null);

  const [activeRoute, setActiveRoute] = useState<ActiveRoute>(() => {
    return window.location.pathname === '/admin' ? 'admin' : 'home';
  });

  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_BUSINESS_SETTINGS);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(DEFAULT_PRODUCTS);
  const [promoBanner, setPromoBanner] = useState<PublicPromoBannerInfo | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('jms_favorites_v1');
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('jms_print_cart_v1');
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmationOrder, setConfirmationOrder] = useState<{
    orderCode: string;
    paymentMethod: PaymentMethod;
    deliveryOption: DeliveryOption;
  } | null>(null);

  const [bannerNotice, setBannerNotice] = useState<{
    type: 'success' | 'error';
    title: string;
    detail: string;
    orderCode?: string;
  } | null>(null);
  const [lastOrderCode, setLastOrderCode] = useState('');

  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('jms_print_cart_v1', JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem('jms_favorites_v1', JSON.stringify(favorites));
    } catch {
      // ignore storage errors
    }
  }, [favorites]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const loadPromoBanner = useCallback(async () => {
    try {
      const resp = await fetch('/api/promos/active');
      if (resp.ok) {
        const json = (await resp.json()) as PublicPromoBannerInfo;
        setPromoBanner(json);
      }
    } catch {
      // ignore banner fetch errors
    }
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [pubSettings, cats, prods] = await Promise.all([
        fetchPublicSettings(),
        fetchCategories(false),
        fetchProducts(false),
      ]);
      setSettings(pubSettings);
      setCategories(cats);
      setProducts(prods);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
    loadPromoBanner();
  }, [loadCatalog, loadPromoBanner]);

  const handleNavigate = (route: ActiveRoute) => {
    setActiveRoute(route);
    if (route === 'services') {
      setTimeout(() => {
        document.getElementById('services-catalog')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleToggleFavorite = (productId: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(productId);
      const next = exists ? prev.filter((id) => id !== productId) : [...prev, productId];
      showToast(exists ? 'Removed from saved services' : 'Saved to your favorites');
      return next;
    });
  };

  const handleAddToCart = (params: {
    product: Product;
    quantity: number;
    specifications: string;
    uploadedFile?: UploadedFileMeta | null;
  }) => {
    const newItem: CartItem = {
      cartItemId: `${params.product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      product: params.product,
      quantity: params.quantity,
      specifications: params.specifications,
      uploadedFile: params.uploadedFile || null,
    };
    setCart((prev) => [...prev, newItem]);
    showToast(`Added ${params.product.name} to your bag`);
    setCartOpen(true);
  };

  const handleQuickAddToCart = (product: Product) => {
    const newItem: CartItem = {
      cartItemId: `${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      product,
      quantity: 1,
      specifications: '',
      uploadedFile: null,
    };
    setCart((prev) => [...prev, newItem]);
    showToast(`Added ${product.name} to your bag`);
  };

  const handleOrderCreated = (result: {
    orderId: string;
    orderCode: string;
    paymentMethod: PaymentMethod;
    deliveryOption: DeliveryOption;
  }) => {
    setCart([]);
    setCheckoutOpen(false);
    setCartOpen(false);
    setLastOrderCode(result.orderCode);
    setConfirmationOrder({
      orderCode: result.orderCode,
      paymentMethod: result.paymentMethod,
      deliveryOption: result.deliveryOption,
    });
    setActiveRoute('track');
  };

  const totalCartItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const messengerName = settings.messengerName || 'MATT CATALAN';
  const messengerUrl = settings.messengerUrl || 'https://m.me/';

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF9FC] text-[#29232A] pb-20 md:pb-0">
      <Navbar
        activeRoute={activeRoute}
        onNavigate={handleNavigate}
        cartCount={totalCartItems}
        onOpenCart={() => setCartOpen(true)}
        settings={settings}
        user={user}
      />

      {bannerNotice && (
        <div
          className={`border-b px-4 py-3 text-xs sm:text-sm ${
            bannerNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-[#FCE4EC] border-[#F8A8C5] text-[#29232A]'
          }`}
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {bannerNotice.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-[#F43F78] shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-semibold">{bannerNotice.title}</p>
                <p className="text-xs text-[#89818A]">{bannerNotice.detail}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              className="px-3 py-1 rounded-full bg-white text-xs font-medium text-[#F43F78]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {(activeRoute === 'home' || activeRoute === 'services') && (
          <StorefrontView
            products={products}
            categories={categories}
            settings={settings}
            promoBanner={promoBanner}
            cartCount={totalCartItems}
            loadingCatalog={loadingCatalog}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onSelectProduct={(p) => setSelectedProduct(p)}
            onQuickAddToCart={handleQuickAddToCart}
            onOpenCheckout={() => setCheckoutOpen(true)}
            onGoToTrack={() => handleNavigate('track')}
          />
        )}

        {(activeRoute === 'track' || activeRoute === 'orders') && (
          <OrderTrackingView
            mode={activeRoute}
            user={user}
            settings={settings}
            initialOrderCode={lastOrderCode}
            onGoToAdmin={() => handleNavigate('admin')}
          />
        )}

        {activeRoute === 'admin' && (
          <AdminPortal
            user={user}
            settings={settings}
            onSettingsUpdated={(next) => setSettings(next)}
            onCatalogUpdated={loadCatalog}
            onPromosUpdated={loadPromoBanner}
            onExitAdmin={() => handleNavigate('home')}
          />
        )}
      </main>

      {activeRoute !== 'admin' && (
        <footer className="bg-white border-t border-[#FCE4EC] py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#89818A]">
          <p>
            © {new Date().getFullYear()} {settings.businessName}. All rights reserved.
          </p>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => handleNavigate('services')}
              className="hover:text-[#F43F78]"
            >
              Printing Services
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('track')}
              className="hover:text-[#F43F78]"
            >
              Track My Order
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="hover:text-[#F43F78]"
            >
              Admin Portal
            </button>
          </div>
        </div>
      </footer>
      )}

      {/* Animated Cart / Favorite Notification Toast */}
      {toastMsg && (
        <div className="fixed bottom-22 md:bottom-6 right-4 sm:right-6 z-50 animate-toast-pop">
          <div className="flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#29232A] text-white text-xs font-medium shadow-xl">
            <ShoppingBag className="w-4 h-4 text-[#F8A8C5]" />
            <span>{toastMsg}</span>
          </div>
        </div>
      )}

      {/* Clear Order Confirmation Screen Modal */}
      {confirmationOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#29232A]/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#FCE4EC] rounded-[28px] max-w-md w-full p-7 text-center space-y-5 shadow-2xl animate-fade-slide-up">
            <div className="w-16 h-16 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center mx-auto">
              <Sparkles className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
                {confirmationOrder.paymentMethod === 'ONLINE_GCASH' ||
                confirmationOrder.paymentMethod === 'ONLINE_MARIBANK'
                  ? 'Pending Payment Verification'
                  : confirmationOrder.paymentMethod === 'STORE_PICKUP'
                    ? 'Free Store Pickup Order Received'
                    : 'Cash on Delivery Order Received'}
              </p>
              <h2 className="text-2xl font-semibold text-[#29232A]">
                Thank you for ordering!
              </h2>
              <p className="text-xs text-[#89818A] leading-relaxed">
                {confirmationOrder.paymentMethod === 'ONLINE_GCASH' ||
                confirmationOrder.paymentMethod === 'ONLINE_MARIBANK'
                  ? 'Your receipt has been uploaded and your order is marked PENDING VERIFICATION until our admin confirms your payment.'
                  : confirmationOrder.deliveryOption === 'JNT_EXPRESS'
                    ? 'Your order has been received. J&T Express shipping fees will be confirmed before final dispatch.'
                    : `Delivery/Pickup: ${DELIVERY_OPTION_LABELS[confirmationOrder.deliveryOption]}. Payment remains UNPAID until pickup or delivery.`}
              </p>
            </div>

            <div className="rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] p-4">
              <p className="text-[11px] text-[#89818A]">Order Reference ID</p>
              <p className="text-xl font-semibold font-mono text-[#F43F78] mt-0.5">
                {confirmationOrder.orderCode}
              </p>
            </div>

            <a
              href={messengerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-[#0084FF] text-white text-xs font-semibold hover:opacity-95"
            >
              <MessageCircle className="w-4 h-4" />
              <span>CONTACT US ON MESSENGER ({messengerName})</span>
            </a>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmationOrder(null);
                  handleNavigate('track');
                }}
                className="flex-1 pink-btn-primary py-3 px-5 rounded-full text-sm font-medium"
              >
                Track My Order
              </button>
              <button
                type="button"
                onClick={() => setConfirmationOrder(null)}
                className="py-3 px-5 rounded-full border border-[#FCE4EC] text-sm font-medium text-[#29232A] hover:bg-[#FCE4EC]/40"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <ServiceOrderModal
        product={selectedProduct}
        user={user}
        isFavorite={selectedProduct ? favorites.includes(selectedProduct.id) : false}
        onToggleFavorite={handleToggleFavorite}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        settings={settings}
        onUpdateQuantity={(id, qty) =>
          setCart((prev) =>
            prev.map((item) => (item.cartItemId === id ? { ...item, quantity: qty } : item)),
          )
        }
        onRemoveItem={(id) =>
          setCart((prev) => prev.filter((item) => item.cartItemId !== id))
        }
        onProceedToCheckout={() => {
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        items={cart}
        settings={settings}
        promoBanner={promoBanner}
        user={user}
        onOrderCreated={handleOrderCreated}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
