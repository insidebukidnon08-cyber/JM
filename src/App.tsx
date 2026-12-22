import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Download, MessageCircle, Printer, ShoppingBag } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, authFetch, consumeRedirectSignInResult, parseJsonResponse, testConnection } from './lib/firebase';
import {
  clearLocalAuthSession,
  getSavedLocalUser,
  subscribeLocalAuthChange,
  verifyLocalSessionOnBoot,
  type LocalCustomerUser,
} from './lib/localAuth';
import {
  fetchCategories,
  fetchProducts,
  fetchPublicPromoBannerFirestore,
  fetchPublicSettings,
  formatFirestoreDate,
  formatPhp,
  getCurrentStaffAccess,
  subscribeToCustomerOrders,
  subscribeToMyRestriction,
  subscribeToPublicSettings,
  syncRegisteredAccountOnSignIn,
} from './lib/firestoreStore';
import { downloadReceiptImage, type ReceiptData } from './lib/receiptDownload';
import {
  DEFAULT_BUSINESS_SETTINGS,
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
} from './data/seedCatalog';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar, type ActiveRoute, type ClientNotificationItem } from './components/Navbar';
import { StorefrontView } from './components/StorefrontView';
import { SeasonalEffects } from './components/SeasonalEffects';
import { MaintenanceScreen } from './components/MaintenanceScreen';
import { RestrictedAccountScreen } from './components/RestrictedAccountScreen';
import { WelcomeScreen } from './components/WelcomeScreen';

const ServiceOrderModal = lazy(() =>
  import('./components/ServiceOrderModal').then((m) => ({ default: m.ServiceOrderModal })),
);
const CartDrawer = lazy(() =>
  import('./components/CartDrawer').then((m) => ({ default: m.CartDrawer })),
);
const CheckoutModal = lazy(() =>
  import('./components/CheckoutModal').then((m) => ({ default: m.CheckoutModal })),
);
const OrderTrackingView = lazy(() =>
  import('./components/OrderTrackingView').then((m) => ({ default: m.OrderTrackingView })),
);
const AdminPortal = lazy(() =>
  import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal })),
);
const CustomerAuthModal = lazy(() =>
  import('./components/CustomerAuthModal').then((m) => ({ default: m.CustomerAuthModal })),
);
const WalkInPrintModal = lazy(() =>
  import('./components/WalkInPrintModal').then((m) => ({ default: m.WalkInPrintModal })),
);
const SupportChatWidget = lazy(() =>
  import('./components/SupportChatWidget').then((m) => ({ default: m.SupportChatWidget })),
);
import {
  DELIVERY_OPTION_LABELS,
  type BusinessSettings,
  type CartItem,
  type Category,
  type DeliveryOption,
  type OrderItemRecord,
  type OrderRecord,
  type PaymentMethod,
  type Product,
  type PublicPromoBannerInfo,
  type RestrictedUserRecord,
  type SeasonalTheme,
  type UploadedFileMeta,
} from './types';

function MainApp() {
  const [user, setUser] = useState<User | null>(null);
  const [localUser, setLocalUser] = useState<LocalCustomerUser | null>(() => getSavedLocalUser());

  const [activeRoute, setActiveRoute] = useState<ActiveRoute>(() => {
    return window.location.pathname === '/admin' ? 'admin' : 'home';
  });
  const [showWelcome, setShowWelcome] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (window.location.pathname === '/admin') return false;
    try {
      return sessionStorage.getItem('jms_welcome_entered_v1') !== '1';
    } catch {
      return true;
    }
  });

  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_BUSINESS_SETTINGS);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(DEFAULT_PRODUCTS);
  const [promoBanner, setPromoBanner] = useState<PublicPromoBannerInfo | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);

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
  const [confirmationOrder, setConfirmationOrder] = useState<ReceiptData | null>(null);

  const [bannerNotice, setBannerNotice] = useState<{
    type: 'success' | 'error';
    title: string;
    detail: string;
    orderCode?: string;
  } | null>(null);

  const [clientOrders, setClientOrders] = useState<OrderRecord[]>([]);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const prevOrderSigsRef = useRef<Record<string, string>>({});
  const [accountRestriction, setAccountRestriction] = useState<RestrictedUserRecord | null>(null);
  const [isAdminBypass, setIsAdminBypass] = useState(false);
  const syncedRegisteredUidRef = useRef<string | null>(null);
  const identifiedVisitorUidRef = useRef<string | null>(null);

  const getOrCreateVisitorId = useCallback((): string | null => {
    try {
      let visitorId = localStorage.getItem('jms_visitor_id_v1') || '';
      if (!/^[a-zA-Z0-9_-]{8,128}$/.test(visitorId)) {
        visitorId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? `vis_${crypto.randomUUID()}`
            : `vis_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
        localStorage.setItem('jms_visitor_id_v1', visitorId);
      }
      return visitorId;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (activeRoute === 'admin') return;
    try {
      if (sessionStorage.getItem('jms_visit_recorded_v1') === '1') return;
      const visitorId = getOrCreateVisitorId();
      if (!visitorId) return;
      sessionStorage.setItem('jms_visit_recorded_v1', '1');
      const sendVisit = async () => {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (auth.currentUser) {
          try {
            const token = await auth.currentUser.getIdToken();
            if (token) headers.Authorization = `Bearer ${token}`;
          } catch {
            // continue anonymously if token unavailable
          }
        }
        await fetch('/api/analytics/visit', {
          method: 'POST',
          headers,
          body: JSON.stringify({ visitorId, page: window.location.pathname || '/' }),
        });
      };
      void sendVisit().catch(() => {
        try {
          sessionStorage.removeItem('jms_visit_recorded_v1');
        } catch {
          // ignore storage error
        }
      });
    } catch {
      // ignore analytics errors if storage blocked
    }
  }, [activeRoute, getOrCreateVisitorId]);

  useEffect(() => {
    if (!user || activeRoute === 'admin') return;
    if (identifiedVisitorUidRef.current === user.uid) return;
    const visitorId = getOrCreateVisitorId();
    if (!visitorId) return;
    identifiedVisitorUidRef.current = user.uid;
    void authFetch('/api/analytics/identify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId, page: window.location.pathname || '/' }),
    }).catch(() => {
      identifiedVisitorUidRef.current = null;
    });
  }, [user, activeRoute, getOrCreateVisitorId]);

  useEffect(() => {
    testConnection();
    void consumeRedirectSignInResult().catch(() => null);
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        clearLocalAuthSession();
        setLocalUser(null);
      }
    });
    const unsubLocal = subscribeLocalAuthChange(() => {
      setLocalUser(getSavedLocalUser());
    });
    void verifyLocalSessionOnBoot().then((verified) => {
      if (verified && !auth.currentUser) {
        setLocalUser(verified);
      }
    });
    return () => {
      unsubscribe();
      unsubLocal();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setAccountRestriction(null);
      setIsAdminBypass(false);
      syncedRegisteredUidRef.current = null;
      identifiedVisitorUidRef.current = null;
      return;
    }

    if (user.email && syncedRegisteredUidRef.current !== user.uid) {
      syncedRegisteredUidRef.current = user.uid;
      const displayName = user.displayName || user.email.split('@')[0] || 'Customer';
      void syncRegisteredAccountOnSignIn({
        uid: user.uid,
        fullName: displayName,
        email: user.email,
      }).then((isNewAccount) => {
        if (isNewAccount) {
          void authFetch('/api/email/registered', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: displayName }),
          }).catch(() => {});
        }
      });
    }

    if (activeRoute !== 'admin' && identifiedVisitorUidRef.current !== user.uid) {
      const visitorId = getOrCreateVisitorId();
      if (visitorId) {
        identifiedVisitorUidRef.current = user.uid;
        void authFetch('/api/analytics/identify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitorId, page: window.location.pathname || '/' }),
        }).catch(() => {
          identifiedVisitorUidRef.current = null;
        });
      }
    }

    let cancelled = false;
    getCurrentStaffAccess(user.uid, user.email)
      .then((access) => {
        if (!cancelled) setIsAdminBypass(access.allowed);
      })
      .catch(() => {
        if (!cancelled) setIsAdminBypass(false);
      });

    const unsubRestriction = subscribeToMyRestriction(user.uid, (record) => {
      if (!cancelled) setAccountRestriction(record);
    });

    return () => {
      cancelled = true;
      unsubRestriction();
    };
  }, [user]);

  useEffect(() => {
    if (!user) {
      setClientOrders([]);
      setReadNotifIds([]);
      prevOrderSigsRef.current = {};
      return;
    }

    try {
      const saved = localStorage.getItem(`jms_client_notif_read_${user.uid}`);
      setReadNotifIds(saved ? (JSON.parse(saved) as string[]) : []);
    } catch {
      setReadNotifIds([]);
    }

    const unsubscribe = subscribeToCustomerOrders(
      user.uid,
      (liveOrders, changedOrders, isInitial) => {
        setClientOrders(liveOrders);
        if (isInitial) {
          const sigs: Record<string, string> = {};
          for (const o of liveOrders) {
            sigs[o.id] = `${o.orderStatus}|${o.paymentStatus}|${o.layoutApprovalStatus || ''}|${o.confirmedPickupDate || ''}|${o.customPriceOverride ?? ''}|${o.customerNotification || ''}`;
          }
          prevOrderSigsRef.current = sigs;
          return;
        }

        for (const o of changedOrders) {
          const nextSig = `${o.orderStatus}|${o.paymentStatus}|${o.layoutApprovalStatus || ''}|${o.confirmedPickupDate || ''}|${o.customPriceOverride ?? ''}|${o.customerNotification || ''}`;
          const prevSig = prevOrderSigsRef.current[o.id];
          prevOrderSigsRef.current[o.id] = nextSig;
          if (prevSig && prevSig !== nextSig) {
            const msg =
              o.layoutApprovalStatus === 'PENDING_APPROVAL' && o.draftUrl
                ? `${o.orderCode}: Draft ready for your approval`
                : o.orderStatus === 'READY FOR PICKUP'
                  ? `${o.orderCode} is Ready for Pickup!`
                  : o.paymentStatus === 'PAID' && !prevSig.includes('|PAID|')
                    ? `${o.orderCode}: Payment verified`
                    : `${o.orderCode} updated: ${o.orderStatus}`;
            setToastMsg(msg);
            setTimeout(() => {
              setToastMsg((curr) => (curr === msg ? null : curr));
            }, 4200);
          }
        }
      },
      (err) => {
        console.warn('Order notifications listener unavailable:', err);
      },
    );
    return unsubscribe;
  }, [user]);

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
      const fromFirestore = await fetchPublicPromoBannerFirestore();
      if (fromFirestore) {
        setPromoBanner(fromFirestore);
        return;
      }
      const resp = await fetch('/api/promos/active');
      const contentType = resp.headers.get('content-type') || '';
      if (resp.ok && contentType.includes('application/json')) {
        const json = await parseJsonResponse<PublicPromoBannerInfo>(
          resp,
          'Unable to load promo banner.',
        );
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

  useEffect(() => {
    const unsubscribe = subscribeToPublicSettings((liveSettings) => {
      setSettings(liveSettings);
    });
    return unsubscribe;
  }, []);

  const handleNavigate = (route: ActiveRoute) => {
    setActiveRoute(route);
    if (route === 'services') {
      setTimeout(() => {
        document.getElementById('services-catalog')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else if (route === 'about') {
      setTimeout(() => {
        document.getElementById('about-us')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else if (route === 'influencers') {
      setTimeout(() => {
        document.getElementById('featured-influencer')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else if (route === 'badges') {
      setTimeout(() => {
        document.getElementById('badges-achievements')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleEnterHome = () => {
    try {
      sessionStorage.setItem('jms_welcome_entered_v1', '1');
    } catch {
      // ignore sessionStorage errors
    }
    setShowWelcome(false);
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
    uploadedFiles?: UploadedFileMeta[];
  }) => {
    const files =
      params.uploadedFiles && params.uploadedFiles.length > 0
        ? params.uploadedFiles
        : params.uploadedFile
          ? [params.uploadedFile]
          : [];
    const newItem: CartItem = {
      cartItemId: `${params.product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      product: params.product,
      quantity: params.quantity,
      specifications: params.specifications,
      uploadedFile: files[0] || null,
      uploadedFiles: files,
    };
    setCart((prev) => [...prev, newItem]);
    showToast(`Added ${params.product.name} to your bag`);
    setCartOpen(true);
  };

  const handleQuickAddToCart = (product: Product) => {
    const moq = Math.max(1, Math.floor(Number(product.minOrderQty || 1)));
    const newItem: CartItem = {
      cartItemId: `${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      product,
      quantity: moq,
      specifications: '',
      uploadedFile: null,
      uploadedFiles: [],
    };
    setCart((prev) => [...prev, newItem]);
    showToast(`Added ${product.name}${moq > 1 ? ` (×${moq} min.)` : ''} to your bag`);
  };

  const handleOrderCreated = (result: {
    orderId: string;
    orderCode: string;
    paymentMethod: PaymentMethod;
    deliveryOption: DeliveryOption;
    customerName: string;
    subtotal: number;
    designFee?: number;
    rushFee?: number;
    bulkDiscountAmount?: number;
    bulkDiscountPercent?: number;
    discountAmount: number;
    deliveryFee: number;
    totalAmount: number;
    items: CartItem[];
  }) => {
    setCart([]);
    setCheckoutOpen(false);
    setCartOpen(false);
    setConfirmationOrder({
      orderCode: result.orderCode,
      paymentMethod: result.paymentMethod,
      deliveryOption: result.deliveryOption,
      customerName: result.customerName,
      subtotal: result.subtotal,
      designFee: result.designFee,
      rushFee: result.rushFee,
      bulkDiscountAmount: result.bulkDiscountAmount,
      bulkDiscountPercent: result.bulkDiscountPercent,
      discountAmount: result.discountAmount,
      deliveryFee: result.deliveryFee,
      totalAmount: result.totalAmount,
      items: result.items,
      createdAt: new Date().toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
    });
    setActiveRoute('orders');
  };

  const readNotifSet = useMemo(() => new Set(readNotifIds), [readNotifIds]);

  const clientNotifications = useMemo<ClientNotificationItem[]>(() => {
    const items: ClientNotificationItem[] = [];
    for (const o of clientOrders.slice(0, 20)) {
      const timeLabel = formatFirestoreDate(o.updatedAt || o.createdAt);

      if (o.layoutApprovalStatus === 'PENDING_APPROVAL' && o.draftUrl) {
        const id = `proof-${o.id}-v${o.proofVersion || 1}`;
        items.push({
          id,
          orderCode: o.orderCode,
          kind: 'proof',
          tone: 'sky',
          title: 'Digital proof ready to review',
          message: `Preview your layout draft (v${o.proofVersion || 1}) and approve it or request changes before printing.`,
          timeLabel,
          unread: !readNotifSet.has(id),
          targetRoute: 'orders',
        });
      }

      if (typeof o.customPriceOverride === 'number') {
        const id = `quote-${o.id}-${o.customPriceOverride}`;
        items.push({
          id,
          orderCode: o.orderCode,
          kind: 'quote',
          tone: 'purple',
          title: `Custom price confirmed: ${formatPhp(o.customPriceOverride)}`,
          message: o.customPriceReason || 'Your custom quote has been applied. You may now proceed with payment.',
          timeLabel,
          unread: !readNotifSet.has(id),
          targetRoute: 'orders',
        });
      }

      if (o.paymentStatus === 'REJECTED') {
        const id = `pay-${o.id}-REJECTED`;
        items.push({
          id,
          orderCode: o.orderCode,
          kind: 'payment',
          tone: 'red',
          title: 'Payment receipt needs re-upload',
          message: o.paymentVerifiedNote || 'Please open My Orders to upload a clearer payment receipt.',
          timeLabel,
          unread: !readNotifSet.has(id),
          targetRoute: 'orders',
        });
      } else if (o.paymentStatus === 'PAID') {
        const id = `pay-${o.id}-PAID`;
        items.push({
          id,
          orderCode: o.orderCode,
          kind: 'payment',
          tone: 'emerald',
          title: 'Payment verified',
          message: `Your payment of ${formatPhp(o.totalAmount)} has been confirmed.`,
          timeLabel,
          unread: !readNotifSet.has(id),
          targetRoute: 'orders',
        });
      }

      if (o.confirmedPickupDate) {
        const id = `pickup-${o.id}-${o.confirmedPickupDate}`;
        items.push({
          id,
          orderCode: o.orderCode,
          kind: 'pickup',
          tone: 'emerald',
          title: 'Pickup schedule confirmed',
          message: `Confirmed pickup: ${o.confirmedPickupDate.replace('T', ' ')}`,
          timeLabel,
          unread: !readNotifSet.has(id),
          targetRoute: 'orders',
        });
      }

      const statusId = `status-${o.id}-${o.orderStatus}`;
      const statusTone: ClientNotificationItem['tone'] =
        o.orderStatus === 'READY FOR PICKUP' || o.orderStatus === 'COMPLETED'
          ? 'emerald'
          : o.orderStatus === 'CANCELLED'
            ? 'red'
            : o.orderStatus === 'PRINTING' || o.orderStatus === 'OUT FOR DELIVERY'
              ? 'sky'
              : o.orderStatus === 'PENDING VERIFICATION'
                ? 'amber'
                : 'pink';
      const statusTitle =
        o.orderStatus === 'READY FOR PICKUP'
          ? 'Order ready for pickup!'
          : o.orderStatus === 'OUT FOR DELIVERY'
            ? 'Order is out for delivery'
            : o.orderStatus === 'PRINTING'
              ? 'Your order is now printing'
              : o.orderStatus === 'COMPLETED'
                ? 'Order completed'
                : o.orderStatus === 'CANCELLED'
                  ? 'Order cancelled'
                  : `Order status: ${o.orderStatus}`;
      items.push({
        id: statusId,
        orderCode: o.orderCode,
        kind: 'status',
        tone: statusTone,
        title: statusTitle,
        message:
          o.customerNotification ||
          `${o.itemCount} item(s) · Total ${formatPhp(o.totalAmount)}. Tap to view details in My Orders.`,
        timeLabel,
        unread: !readNotifSet.has(statusId),
        targetRoute: 'orders',
      });
    }

    if (promoBanner && !promoBanner.expired) {
      const promoId = `promo-active-${promoBanner.name || 'holiday'}`;
      items.push({
        id: promoId,
        kind: 'promo',
        tone: 'amber',
        title: promoBanner.name || 'Special Studio Promo Active',
        message:
          promoBanner.message ||
          `Enjoy ${formatPhp(promoBanner.discountAmount || 20)} off eligible orders at checkout!`,
        unread: !readNotifSet.has(promoId),
        targetRoute: 'services',
      });
    }

    return items.slice(0, 30);
  }, [clientOrders, readNotifSet, promoBanner]);

  const unreadNotifCount = useMemo(
    () => clientNotifications.filter((n) => n.unread).length,
    [clientNotifications],
  );

  const persistReadIds = (next: string[]) => {
    setReadNotifIds(next);
    if (user) {
      try {
        localStorage.setItem(`jms_client_notif_read_${user.uid}`, JSON.stringify(next.slice(-150)));
      } catch {
        // ignore storage errors
      }
    }
  };

  const handleMarkAllNotificationsRead = () => {
    const merged = Array.from(new Set([...readNotifIds, ...clientNotifications.map((n) => n.id)]));
    persistReadIds(merged);
  };

  const handleNotificationClick = (item: ClientNotificationItem) => {
    if (item.unread) {
      persistReadIds(Array.from(new Set([...readNotifIds, item.id])));
    }
    handleNavigate(item.targetRoute);
  };

  const activeTheme: SeasonalTheme = settings.seasonalTheme || 'NORMAL';

  useEffect(() => {
    const applied = activeRoute === 'admin' ? 'NORMAL' : activeTheme;
    document.documentElement.dataset.theme = applied;
    return () => {
      if (applied !== 'NORMAL') {
        document.documentElement.dataset.theme = 'NORMAL';
      }
    };
  }, [activeTheme, activeRoute]);

  const totalCartItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const messengerName = settings.messengerName || 'MATT CATALAN';
  const messengerUrl = settings.messengerUrl || 'https://m.me/';

  if (accountRestriction?.active && user && !isAdminBypass && activeRoute !== 'admin') {
    return (
      <RestrictedAccountScreen
        user={user}
        restriction={accountRestriction}
        settings={settings}
        onOpenAdmin={() => handleNavigate('admin')}
      />
    );
  }

  if (settings.maintenanceMode && activeRoute !== 'admin') {
    return (
      <MaintenanceScreen
        settings={settings}
        onOpenAdmin={() => handleNavigate('admin')}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col theme-page-bg bg-[#FFF9FC] text-[#29232A] pb-20 md:pb-0">
      {showWelcome && activeRoute !== 'admin' && (
        <WelcomeScreen
          settings={settings}
          theme={activeTheme}
          onEnterHome={handleEnterHome}
          onChooseWalkIn={() => {
            handleEnterHome();
            setWalkInOpen(true);
          }}
          onOpenAdmin={() => {
            handleEnterHome();
            handleNavigate('admin');
          }}
        />
      )}
      {activeRoute !== 'admin' && <SeasonalEffects theme={activeTheme} mode="ambient" />}
      <Navbar
        activeRoute={activeRoute}
        onNavigate={handleNavigate}
        cartCount={totalCartItems}
        onOpenCart={() => setCartOpen(true)}
        settings={settings}
        theme={activeRoute === 'admin' ? 'NORMAL' : activeTheme}
        user={user}
        localUser={user ? null : localUser}
        notifications={clientNotifications}
        unreadCount={unreadNotifCount}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
        onNotificationClick={handleNotificationClick}
        onOpenAuth={() => setAuthModalOpen(true)}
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
        {(activeRoute === 'home' ||
          activeRoute === 'services' ||
          activeRoute === 'about' ||
          activeRoute === 'influencers' ||
          activeRoute === 'badges') && (
          <StorefrontView
            products={products}
            categories={categories}
            settings={settings}
            promoBanner={promoBanner}
            theme={activeTheme}
            cartCount={totalCartItems}
            loadingCatalog={loadingCatalog}
            favorites={favorites}
            onToggleFavorite={handleToggleFavorite}
            onSelectProduct={(p) => setSelectedProduct(p)}
            onQuickAddToCart={handleQuickAddToCart}
            onOpenCheckout={() => setCheckoutOpen(true)}
            onOpenWalkIn={() => setWalkInOpen(true)}
          />
        )}

        {activeRoute === 'orders' && (
          <Suspense
            fallback={
              <div className="max-w-3xl mx-auto px-4 py-16 text-center text-sm text-[#7B6D78]">
                Loading My Orders...
              </div>
            }
          >
          <OrderTrackingView
            user={user}
            localUser={user ? null : localUser}
            settings={settings}
            onGoToAdmin={() => handleNavigate('admin')}
            onOpenAuth={() => setAuthModalOpen(true)}
            onReorder={(order: OrderRecord, items: OrderItemRecord[]) => {
              const newItems: CartItem[] = items.map((it, idx) => {
                const matched = products.find((p) => p.id === it.productId);
                const product: Product = matched
                  ? { ...matched, basePrice: Number(it.unitPrice || matched.basePrice) }
                  : {
                      id: it.productId || `reorder-${idx}`,
                      name: it.productName,
                      slug: it.productName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'service',
                      categoryId: 'reordered',
                      categoryName: it.categoryName || 'Printing',
                      description: it.productName,
                      basePrice: Number(it.unitPrice || 0),
                      unitLabel: 'per unit',
                      popular: false,
                      active: true,
                    };
                const uploadedFiles: UploadedFileMeta[] =
                  it.files && it.files.length > 0
                    ? it.files.map((f) => ({
                        id: f.fileId,
                        fileName: f.fileName,
                        storedName: f.fileName,
                        fileUrl: f.fileUrl,
                        mimeType: f.mimeType || 'application/octet-stream',
                        fileSize: Number(f.fileSize || 1),
                      }))
                    : it.fileUrl
                      ? [
                          {
                            id: it.fileId,
                            fileName: it.fileName || 'Previous design file',
                            storedName: it.fileName || 'previous-file',
                            fileUrl: it.fileUrl,
                            mimeType: 'application/octet-stream',
                            fileSize: 1,
                          },
                        ]
                      : [];
                const moq = Math.max(1, Math.floor(Number(product.minOrderQty || 1)));
                return {
                  cartItemId: `reorder-${order.id}-${it.id || idx}-${Date.now()}-${idx}`,
                  product,
                  quantity: Math.max(moq, Number(it.quantity) || moq),
                  specifications: it.specifications || '',
                  uploadedFile: uploadedFiles[0] || null,
                  uploadedFiles,
                };
              });
              setCart((prev) => [...prev, ...newItems]);
              showToast(`Added ${newItems.length} item(s) from ${order.orderCode} — edit before checkout`);
              setCartOpen(true);
            }}
          />
          </Suspense>
        )}

        {activeRoute === 'admin' && (
          <Suspense
            fallback={
              <div className="max-w-3xl mx-auto px-4 py-16 text-center text-sm text-[#7B6D78]">
                Loading Admin Portal...
              </div>
            }
          >
          <AdminPortal
            user={user}
            settings={settings}
            onSettingsUpdated={(next) => setSettings(next)}
            onCatalogUpdated={loadCatalog}
            onPromosUpdated={loadPromoBanner}
            onExitAdmin={() => handleNavigate('home')}
          />
          </Suspense>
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
              onClick={() => handleNavigate('influencers')}
              className="hover:text-[#F43F78]"
            >
              Influencer Clients
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('badges')}
              className="hover:text-[#F43F78]"
            >
              Badges &amp; Achievements
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('orders')}
              className="hover:text-[#F43F78]"
            >
              My Orders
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
        <div className="fixed bottom-36 md:bottom-22 right-4 sm:right-6 z-50 animate-toast-pop">
          <div className="flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#29232A] text-white text-xs font-medium shadow-xl">
            <ShoppingBag className="w-4 h-4 text-[#F8A8C5]" />
            <span>{toastMsg}</span>
          </div>
        </div>
      )}

      {/* Receipt Confirmation Modal */}
      {confirmationOrder && (
        <div
          className="fixed inset-0 z-50 bg-[#29232A]/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#FCE4EC] rounded-[28px] max-w-xl w-full p-6 sm:p-8 space-y-6 shadow-2xl animate-fade-slide-up max-h-[92vh] overflow-y-auto">
            {/* Header / Brand with Green Check */}
            <div className="text-center space-y-1 border-b border-[#FCE4EC] pb-5">
              <div
                className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-3"
                aria-label="Order confirmed"
              >
                <div className="w-11 h-11 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
                  <Check className="w-6 h-6" strokeWidth={3} />
                </div>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#29232A]">
                {settings.businessName}
              </h2>
              <p className="text-xs text-[#89818A]">
                {settings.businessAddress} · Contact: {settings.contactNumber}
              </p>
            </div>

            {/* Greeting & Status */}
            <div className="bg-[#FFF9FC] rounded-2xl border border-[#FCE4EC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#F43F78]">
                  {confirmationOrder.customerName ? `Hello, ${confirmationOrder.customerName}!` : 'Thank you for ordering!'}
                </p>
                <p className="text-sm font-bold text-[#29232A] mt-0.5">
                  Order #{confirmationOrder.orderCode}
                </p>
                <p className="text-[11px] text-[#89818A] mt-0.5">
                  Date: {confirmationOrder.createdAt || new Date().toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}
                </p>
              </div>
              <div className="text-right">
                <span className="inline-block px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                  {confirmationOrder.paymentMethod === 'ONLINE_GCASH' || confirmationOrder.paymentMethod === 'ONLINE_MARIBANK'
                    ? 'Pending Verification'
                    : confirmationOrder.paymentMethod === 'STORE_PICKUP'
                    ? 'Store Pickup'
                    : 'Cash on Delivery'}
                </span>
                <p className="text-[11px] text-[#89818A] mt-1">
                  Delivery: {DELIVERY_OPTION_LABELS[confirmationOrder.deliveryOption]}
                </p>
              </div>
            </div>

            {/* Itemized Breakdown */}
            {confirmationOrder.items && confirmationOrder.items.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[#29232A] uppercase tracking-wider">
                  Itemized Print Services / Products
                </p>
                <div className="border border-[#FCE4EC] rounded-2xl overflow-hidden divide-y divide-[#FCE4EC] text-xs">
                  {confirmationOrder.items.map((item, idx) => (
                    <div key={idx} className="p-3.5 flex items-center justify-between gap-3 bg-white">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#29232A] truncate">
                          {item.product.name} × {item.quantity} {item.product.unitLabel || 'pcs'}
                        </p>
                        {item.specifications && (
                          <p className="text-[11px] text-[#89818A] truncate">
                            Specs: {item.specifications}
                          </p>
                        )}
                      </div>
                      <span className="font-mono font-semibold text-[#29232A] whitespace-nowrap">
                        {formatPhp(item.product.basePrice * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Financial Summary */}
            <div className="rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] p-4 space-y-2 text-xs">
              <div className="flex justify-between text-[#89818A]">
                <span>Subtotal</span>
                <span className="font-mono text-[#29232A]">{formatPhp(confirmationOrder.subtotal || 0)}</span>
              </div>
              {Number(confirmationOrder.designFee || 0) > 0 && (
                <div className="flex justify-between text-[#89818A]">
                  <span>Design Service Fee</span>
                  <span className="font-mono text-[#29232A]">{formatPhp(confirmationOrder.designFee || 0)}</span>
                </div>
              )}
              {Number(confirmationOrder.rushFee || 0) > 0 && (
                <div className="flex justify-between text-amber-700 font-medium">
                  <span>Rush Order Fee</span>
                  <span className="font-mono">{formatPhp(confirmationOrder.rushFee || 0)}</span>
                </div>
              )}
              {Number(confirmationOrder.bulkDiscountAmount || 0) > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>
                    Bulk Discount
                    {confirmationOrder.bulkDiscountPercent
                      ? ` (${confirmationOrder.bulkDiscountPercent}%)`
                      : ''}
                  </span>
                  <span className="font-mono">-{formatPhp(confirmationOrder.bulkDiscountAmount || 0)}</span>
                </div>
              )}
              {Number(confirmationOrder.discountAmount || 0) > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>Christmas Promo Discount</span>
                  <span className="font-mono">-{formatPhp(confirmationOrder.discountAmount || 0)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#89818A]">
                <span>Delivery Fee</span>
                <span className="font-mono text-[#29232A]">{formatPhp(confirmationOrder.deliveryFee || 0)}</span>
              </div>
              <div className="pt-2 border-t border-[#FCE4EC] flex justify-between text-sm font-bold text-[#29232A]">
                <span>Total Amount Due</span>
                <span className="font-mono text-lg text-[#F43F78]">{formatPhp(confirmationOrder.totalAmount || 0)}</span>
              </div>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  downloadReceiptImage(confirmationOrder, settings);
                  showToast('Receipt downloaded');
                }}
                className="inline-flex items-center justify-center gap-2 py-3 px-5 rounded-full bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-2 py-3 px-5 rounded-full border border-[#F43F78] text-[#F43F78] hover:bg-[#FCE4EC]/40 text-xs font-semibold transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmationOrder(null);
                  handleNavigate('orders');
                }}
                className="pink-btn-primary py-3 px-5 rounded-full text-xs font-semibold"
              >
                View My Orders
              </button>
              <button
                type="button"
                onClick={() => setConfirmationOrder(null)}
                className="py-3 px-5 rounded-full border border-[#FCE4EC] text-xs font-medium text-[#29232A] hover:bg-[#FCE4EC]/40"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedProduct && (
        <Suspense fallback={null}>
          <ServiceOrderModal
            product={selectedProduct}
            user={user}
            localUser={user ? null : localUser}
            isFavorite={favorites.includes(selectedProduct.id)}
            onToggleFavorite={handleToggleFavorite}
            onClose={() => setSelectedProduct(null)}
            onAddToCart={handleAddToCart}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        </Suspense>
      )}

      {cartOpen && (
        <Suspense fallback={null}>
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
            onUpdateItem={(id, updates) =>
              setCart((prev) =>
                prev.map((item) =>
                  item.cartItemId === id
                    ? {
                        ...item,
                        quantity: updates.quantity,
                        specifications: updates.specifications,
                        uploadedFile: updates.removeFile ? null : item.uploadedFile,
                        uploadedFiles: updates.removeFile ? [] : item.uploadedFiles,
                      }
                    : item,
                ),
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
        </Suspense>
      )}

      {checkoutOpen && (
        <Suspense fallback={null}>
          <CheckoutModal
            open={checkoutOpen}
            onClose={() => setCheckoutOpen(false)}
            items={cart}
            settings={settings}
            promoBanner={promoBanner}
            user={user}
            localUser={user ? null : localUser}
            onOrderCreated={handleOrderCreated}
            onOpenAuth={() => setAuthModalOpen(true)}
            onSwitchToWalkIn={() => {
              setCheckoutOpen(false);
              setWalkInOpen(true);
            }}
          />
        </Suspense>
      )}

      {walkInOpen && (
        <Suspense fallback={null}>
          <WalkInPrintModal
            open={walkInOpen}
            onClose={() => setWalkInOpen(false)}
            onSwitchToOrder={() => {
              setWalkInOpen(false);
            }}
            businessName={settings.businessName}
            logoUrl={settings.logoUrl}
            products={products}
            categories={categories}
          />
        </Suspense>
      )}

      {authModalOpen && (
        <Suspense fallback={null}>
          <CustomerAuthModal
            open={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            businessName={settings.businessName}
            logoUrl={settings.logoUrl}
          />
        </Suspense>
      )}

      {activeRoute !== 'admin' && !walkInOpen && !checkoutOpen && !cartOpen && !selectedProduct && !authModalOpen && !confirmationOrder && (
        <Suspense fallback={null}>
          <SupportChatWidget
            settings={settings}
            products={products}
            promoBanner={promoBanner}
            messengerUrl={messengerUrl}
            messengerName={messengerName}
            onOpenWalkIn={() => setWalkInOpen(true)}
            onNavigateOrders={() => handleNavigate('orders')}
          />
        </Suspense>
      )}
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
