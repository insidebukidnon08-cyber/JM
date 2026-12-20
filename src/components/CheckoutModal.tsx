import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Facebook,
  FileCheck2,
  FileText,
  Gift,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Navigation,
  Palette,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Truck,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { auth, authFetch, parseJsonResponse, signInWithGoogle } from '../lib/firebase';
import {
  evaluateFbReturn,
  markFbPageOpened,
  readFbFollowState,
  type FbFollowState,
} from '../lib/fbFollowTracker';
import {
  autoBanSelfForWrongFbProofFirestore,
  createPrintOrder,
  fetchCustomerProfile,
  formatPhp,
  markCustomerFbFollowVerified,
  redeemPromoCodeFirestore,
  resetOwnAdminFbFollowTestFirestore,
  rollbackPromoRedemptionFirestore,
  syncCustomerProfile,
  validatePromoCodeFirestore,
} from '../lib/firestoreStore';
import { calculateBulkDiscount } from '../lib/pricing';
import {
  DELIVERY_OPTION_LABELS,
  type BusinessSettings,
  type CartItem,
  type DeliveryOption,
  type FulfillmentType,
  type PaymentMethod,
  type PromoValidationResult,
  type PublicPromoBannerInfo,
  type UploadedFileMeta,
} from '../types';

type MainPaymentChoice = 'STORE_PICKUP' | 'COD' | 'ONLINE';
type OnlineSubChoice = 'ONLINE_GCASH' | 'ONLINE_MARIBANK';

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  settings: BusinessSettings;
  promoBanner: PublicPromoBannerInfo | null;
  user: User | null;
  onOrderCreated: (result: {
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
  }) => void;
}

export function CheckoutModal({
  open,
  onClose,
  items,
  settings,
  promoBanner,
  user,
  onOrderCreated,
}: CheckoutModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [orderNotes, setOrderNotes] = useState('');
  const [generalFiles, setGeneralFiles] = useState<UploadedFileMeta[]>([]);
  const [uploadingDesign, setUploadingDesign] = useState(false);
  const [customLayoutRequested, setCustomLayoutRequested] = useState(false);
  const [rushOrderRequested, setRushOrderRequested] = useState(false);

  // Payment & Delivery State
  const [mainPayment, setMainPayment] = useState<MainPaymentChoice>('STORE_PICKUP');
  const [deliveryOption, setDeliveryOption] = useState<DeliveryOption>('STORE_PICKUP');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [onlineProvider, setOnlineProvider] = useState<OnlineSubChoice>('ONLINE_GCASH');
  const [showLocationMap, setShowLocationMap] = useState(false);

  // Mandatory Pre-Checkout Facebook Follow AI Verification + Promo State
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [fbFollowState, setFbFollowState] = useState<FbFollowState>(() => readFbFollowState());
  const [fbFollowConfirmed, setFbFollowConfirmed] = useState(
    () => readFbFollowState().status === 'CHECKED',
  );
  const [fbProofFile, setFbProofFile] = useState<UploadedFileMeta | null>(null);
  const [fbProofPreviewUrl, setFbProofPreviewUrl] = useState<string>('');
  const [uploadingFbProof, setUploadingFbProof] = useState(false);
  const [fbCheckingSavedStatus, setFbCheckingSavedStatus] = useState(false);
  const [fbProofVerified, setFbProofVerified] = useState(false);
  const [fbAlreadyVerifiedOnce, setFbAlreadyVerifiedOnce] = useState(false);
  const [fbIsAdmin, setFbIsAdmin] = useState(false);
  const [fbCheckResult, setFbCheckResult] = useState<'IDLE' | 'CHECKING' | 'APPROVED' | 'WRONG'>('IDLE');
  const [fbCheckReason, setFbCheckReason] = useState('');
  const [fbDetectedPage, setFbDetectedPage] = useState('');
  const [fbAdminTestWarning, setFbAdminTestWarning] = useState(false);
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [appliedPromo, setAppliedPromo] = useState<PromoValidationResult | null>(null);
  const [promoError, setPromoError] = useState('');

  // Receipt Upload State
  const [receiptFile, setReceiptFile] = useState<UploadedFileMeta | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string>('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'gcash' | 'maribank' | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    if (user.displayName) setFullName((prev) => prev || user.displayName || '');
    if (user.email) setEmail((prev) => prev || user.email || '');
  }, [user]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError('');
    setPromoError('');
    setCustomLayoutRequested(false);
    setRushOrderRequested(false);
    setGeneralFiles([]);
    setFbAdminTestWarning(false);

    if (!user) {
      setStep(1);
      setFbCheckingSavedStatus(false);
      setFbProofFile(null);
      setFbProofPreviewUrl('');
      setFbProofVerified(false);
      setFbAlreadyVerifiedOnce(false);
      setFbIsAdmin(false);
      setFbCheckResult('IDLE');
      setFbCheckReason('');
      setFbDetectedPage('');
      return () => {
        cancelled = true;
      };
    }

    setFbCheckingSavedStatus(true);
    Promise.all([
      fetchCustomerProfile(user.uid).catch(() => null),
      authFetch('/api/uploads/fb-follow-status')
        .then((resp) => (resp.ok ? resp.json() : null))
        .catch(() => null),
    ])
      .then(([profile, serverStatus]) => {
        if (cancelled) return;
        if (profile) {
          if (profile.fullName) setFullName(profile.fullName);
          if (profile.email) setEmail(profile.email);
          if (profile.phone) setPhone(profile.phone);
          if (profile.address) setDeliveryAddress(profile.address);
        } else {
          if (user.displayName) setFullName(user.displayName);
          if (user.email) setEmail(user.email);
        }

        const isAdminUser = Boolean(serverStatus?.isAdmin);
        setFbIsAdmin(isAdminUser);

        const serverVerifiedFile =
          serverStatus?.verified && !serverStatus?.banned && serverStatus?.file?.fileUrl
            ? (serverStatus.file as UploadedFileMeta)
            : null;
        const profileVerifiedFile: UploadedFileMeta | null =
          !serverStatus?.banned && profile?.fbFollowVerified && profile?.fbProofUrl
            ? {
                fileName: profile.fbProofFileName || 'Verified FB Follow Screenshot',
                storedName: 'verified',
                fileUrl: profile.fbProofUrl,
                mimeType: profile.fbProofMimeType || 'image/png',
                fileSize: 0,
              }
            : null;

        const savedFile = serverVerifiedFile || profileVerifiedFile;
        if (savedFile) {
          setFbProofFile(savedFile);
          setFbProofPreviewUrl('');
          setFbProofVerified(true);
          setFbAlreadyVerifiedOnce(true);
          setFbFollowConfirmed(true);
          setFbCheckResult('APPROVED');
          setFbCheckReason(
            serverStatus?.reason ||
              "One-time Facebook follow check already completed for your account. No need to upload another screenshot.",
          );
          setFbDetectedPage(
            serverStatus?.detectedPageName || settings.businessName || "JM's Layout and Printing Services",
          );
          setStep(2);

          if (serverVerifiedFile && profile?.fbFollowVerified !== true) {
            void markCustomerFbFollowVerified({
              uid: user.uid,
              fullName: profile?.fullName || user.displayName || 'Customer',
              email: profile?.email || user.email || '',
              file: serverVerifiedFile,
            });
          }
        } else if (serverStatus?.banned && !isAdminUser) {
          const banReason =
            serverStatus.reason ||
            "Your account is restricted because your screenshot did not show you following JM's Layout and Printing Services on Facebook.";
          setStep(1);
          setFbProofFile(null);
          setFbProofPreviewUrl('');
          setFbProofVerified(false);
          setFbAlreadyVerifiedOnce(false);
          setFbFollowConfirmed(false);
          setFbCheckResult('WRONG');
          setFbCheckReason(banReason);
          setFbDetectedPage('');
          void autoBanSelfForWrongFbProofFirestore({
            userId: user.uid,
            email: profile?.email || user.email || '',
            customerName: profile?.fullName || user.displayName || 'Customer',
            reason: banReason,
          }).catch(() => null);
        } else {
          setStep(1);
          setFbProofFile(null);
          setFbProofPreviewUrl('');
          setFbProofVerified(false);
          setFbAlreadyVerifiedOnce(false);
          setFbCheckResult('IDLE');
          setFbCheckReason('');
          setFbDetectedPage('');
        }
      })
      .finally(() => {
        if (!cancelled) setFbCheckingSavedStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, user, settings.businessName]);

  useEffect(() => {
    if (!open) return;
    const latest = readFbFollowState();
    setFbFollowState(latest);
    if (latest.status === 'CHECKED') {
      setFbFollowConfirmed(true);
    }

    const handleReturnFromFb = () => {
      if (document.visibilityState === 'hidden') return;
      const evaluated = evaluateFbReturn();
      setFbFollowState(evaluated);
      if (evaluated.status === 'CHECKED') {
        setFbFollowConfirmed(true);
        setPromoError('');
      }
    };

    window.addEventListener('focus', handleReturnFromFb);
    document.addEventListener('visibilitychange', handleReturnFromFb);
    return () => {
      window.removeEventListener('focus', handleReturnFromFb);
      document.removeEventListener('visibilitychange', handleReturnFromFb);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (receiptPreviewUrl && receiptPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(receiptPreviewUrl);
      }
    };
  }, [receiptPreviewUrl]);

  useEffect(() => {
    return () => {
      if (fbProofPreviewUrl && fbProofPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(fbProofPreviewUrl);
      }
    };
  }, [fbProofPreviewUrl]);

  if (!open) return null;

  const pickupLocation = settings.pickupLocation || 'SITIO DALONGDONG';
  const pickupMapUrl =
    settings.pickupMapUrl ||
    'https://www.google.com/maps/search/?api=1&query=Sitio+Dalongdong+Talakag+Bukidnon';
  const dominorogFee = Number(settings.dominorogFee ?? 10);
  const bacusanonFee = Number(settings.bacusanonFee ?? 20);
  const localDeliveryFee = Number(settings.localDeliveryFee ?? 100);
  const gcashNumber = settings.gcashNumber || '09554251199';
  const gcashAccountName = settings.gcashAccountName || 'E*****E C.';
  const maribankNumber = settings.maribankNumber || 'TO BE ADDED';
  const maribankAccountName = settings.maribankAccountName || 'TO BE ADDED';
  const messengerName = settings.messengerName || 'MATT CATALAN';
  const messengerUrl = settings.messengerUrl || 'https://m.me/';

  const codDeliveryOptions: {
    id: Exclude<DeliveryOption, 'STORE_PICKUP'>;
    title: string;
    subtitle: string;
    fee: number;
    feeBadge: string;
  }[] = [
    {
      id: 'AROUND_DOMINOROG',
      title: 'A. AROUND DOMINOROG',
      subtitle: 'Standard door-to-door rider delivery around Dominorog',
      fee: dominorogFee,
      feeBadge: formatPhp(dominorogFee),
    },
    {
      id: 'AROUND_BACUSANON',
      title: 'B. AROUND BACUSANON',
      subtitle: 'Door-to-door delivery around Bacusanon',
      fee: bacusanonFee,
      feeBadge: formatPhp(bacusanonFee),
    },
    {
      id: 'LOCAL_DELIVERY',
      title: 'C. LOCAL DELIVERY',
      subtitle: 'Extended local area delivery',
      fee: localDeliveryFee,
      feeBadge: formatPhp(localDeliveryFee),
    },
    ...(settings.meetupEnabled !== false
      ? [
          {
            id: 'MEETUP' as const,
            title: 'D. MEET-UP',
            subtitle: 'Arrange a convenient meet-up with the seller',
            fee: 0,
            feeBadge: '₱0.00 (Meet-Up)',
          },
        ]
      : []),
    ...(settings.jntEnabled !== false
      ? [
          {
            id: 'JNT_EXPRESS' as const,
            title: 'E. J&T EXPRESS',
            subtitle: 'Shipping fees must be confirmed before the order is finalized',
            fee: 0,
            feeBadge: 'Fee to Confirm',
          },
        ]
      : []),
  ];

  const getDeliveryFeeForOption = (opt: DeliveryOption): number => {
    switch (opt) {
      case 'STORE_PICKUP':
        return 0;
      case 'AROUND_DOMINOROG':
        return dominorogFee;
      case 'AROUND_BACUSANON':
        return bacusanonFee;
      case 'LOCAL_DELIVERY':
        return localDeliveryFee;
      case 'MEETUP':
      case 'JNT_EXPRESS':
      default:
        return 0;
    }
  };

  const activeDeliveryOption: DeliveryOption =
    mainPayment === 'STORE_PICKUP' ? 'STORE_PICKUP' : deliveryOption;

  const fulfillmentType: FulfillmentType =
    activeDeliveryOption === 'STORE_PICKUP' ? 'PICKUP' : 'DELIVERY';

  const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.product.basePrice * item.quantity, 0);
  const designFeeAvailable = settings.designFeeEnabled !== false;
  const designFeeUnit = Math.max(0, Number(settings.designFeeAmount ?? 150));
  const designFee = designFeeAvailable && customLayoutRequested ? designFeeUnit : 0;
  const rushOrderAvailable = settings.rushOrderEnabled !== false;
  const rushFeeUnit = Math.max(0, Number(settings.rushOrderFee ?? 100));
  const rushFee = rushOrderAvailable && rushOrderRequested ? rushFeeUnit : 0;
  const bulkDiscount = calculateBulkDiscount(subtotal, totalQty, settings);
  const bulkDiscountAmount = bulkDiscount.applied ? bulkDiscount.amount : 0;
  const bulkDiscountPercent = bulkDiscount.applied ? bulkDiscount.percent : 0;
  const deliveryFee = getDeliveryFeeForOption(activeDeliveryOption);
  const discountAmount = appliedPromo?.valid ? Number(appliedPromo.discountAmount || 0) : 0;
  const totalAmount = Math.max(
    0,
    subtotal + designFee + rushFee - bulkDiscountAmount - discountAmount + deliveryFee,
  );
  const moqViolations = items.filter(
    (item) => item.quantity < Math.max(1, Number(item.product.minOrderQty || 1)),
  );

  const resolvedPaymentMethod: PaymentMethod =
    mainPayment === 'STORE_PICKUP'
      ? 'STORE_PICKUP'
      : mainPayment === 'COD'
        ? 'COD'
        : onlineProvider;

  const revalidatePromoForFee = async (
    nextPromoCode: string,
    nextFee: number,
    nextFbConfirmed: boolean,
    nextFbProofUrl: string | undefined = fbProofFile?.fileUrl,
  ) => {
    if (!nextPromoCode || !user) return;
    setValidatingPromo(true);
    setPromoError('');
    try {
      const json: PromoValidationResult = await validatePromoCodeFirestore({
        code: nextPromoCode,
        userId: user.uid,
        subtotal,
        deliveryFee: nextFee,
        fbFollowConfirmed: nextFbConfirmed,
        fbProofUrl: nextFbProofUrl,
      });
      if (!json.valid) {
        setAppliedPromo(null);
        setPromoError(json?.error || 'Promo code is not valid.');
      } else {
        setAppliedPromo(json);
      }
    } catch {
      setPromoError('Unable to validate promo code right now.');
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleFbProofUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (fbProofVerified) {
      setError("Your Facebook follow screenshot is already verified once for your account. No need to upload again.");
      return;
    }
    setError('');
    setPromoError('');
    setFbAdminTestWarning(false);

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      setError('Only JPG, PNG, and WEBP screenshot images are allowed.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Screenshot image must be 10MB or smaller.');
      return;
    }

    if (!user) {
      try {
        await signInWithGoogle();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Please sign in first to verify your Facebook follow screenshot.');
        return;
      }
    }

    const activeUser = user || auth.currentUser;
    if (!activeUser) {
      setError('Please sign in with Google first to verify your Facebook follow screenshot.');
      return;
    }

    const localPreview = URL.createObjectURL(file);
    if (fbProofPreviewUrl && fbProofPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(fbProofPreviewUrl);
    }
    setFbProofPreviewUrl(localPreview);
    setFbProofVerified(false);
    setFbCheckResult('CHECKING');
    setFbCheckReason('');
    setFbDetectedPage('');
    setUploadingFbProof(true);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('businessName', settings.businessName || "JM's Layout and Printing Services");
    formData.append('facebookPageUrl', settings.facebookPage || 'https://facebook.com/jmslayoutandprinting');

    try {
      const resp = await authFetch('/api/uploads/verify-fb-follow', {
        method: 'POST',
        body: formData,
      });

      if (resp.status === 404) {
        throw new Error(
          'Automatic screenshot verification endpoint returned 404 (not found). Please refresh this page or make sure you are using the live published app URL.',
        );
      }

      const json = await parseJsonResponse<{
        verified?: boolean;
        alreadyVerified?: boolean;
        banned?: boolean;
        shouldBan?: boolean;
        isAdminTest?: boolean;
        file?: UploadedFileMeta;
        analysis?: {
          isFacebookScreenshot?: boolean;
          matchesTargetPage?: boolean;
          showsFollowingStatus?: boolean;
          detectedPageName?: string;
          observedFollowButtonText?: string;
          approved?: boolean;
          reason?: string;
        };
        reason?: string;
        error?: string;
      }>(
        resp,
        'Automatic screenshot verification is unavailable because the verification server did not respond.',
      );

      if (resp.status === 403 && json?.banned) {
        const banReason =
          json.reason ||
          "Your account is restricted because your screenshot did not show you following JM's Layout and Printing Services on Facebook.";
        setFbProofVerified(false);
        setFbFollowConfirmed(false);
        setFbCheckResult('WRONG');
        setFbCheckReason(banReason);
        await autoBanSelfForWrongFbProofFirestore({
          userId: activeUser.uid,
          email: activeUser.email || email,
          customerName: fullName || activeUser.displayName || 'Customer',
          reason: banReason,
        });
        return;
      }

      if (!resp.ok || !json) {
        throw new Error(json?.error || 'Unable to verify screenshot automatically right now. Please try again.');
      }

      if (json?.verified && json?.file?.fileUrl) {
        setFbProofFile(json.file);
        setFbProofVerified(true);
        setFbAlreadyVerifiedOnce(true);
        setFbFollowConfirmed(true);
        setFbCheckResult('APPROVED');
        setFbCheckReason(
          json.reason ||
            "Verified: Your screenshot confirms you are following JM's Layout and Printing Services on Facebook.",
        );
        setFbDetectedPage(json.analysis?.detectedPageName || settings.businessName || "JM's Layout and Printing Services");
        setError('');
        await markCustomerFbFollowVerified({
          uid: activeUser.uid,
          fullName: fullName || activeUser.displayName || 'Customer',
          email: activeUser.email || email,
          file: json.file,
        });
        return;
      }

      const failReason =
        json?.reason ||
        "Wrong screenshot: This image does not show you following JM's Layout and Printing Services on Facebook.";
      setFbProofFile(json?.file || null);
      setFbProofVerified(false);
      setFbFollowConfirmed(false);
      setAppliedPromo(null);
      setFbCheckResult('WRONG');
      setFbCheckReason(failReason);
      setFbDetectedPage(json?.analysis?.detectedPageName || '');
      if (json?.isAdminTest) {
        setFbAdminTestWarning(true);
      }

      if (json?.shouldBan) {
        await autoBanSelfForWrongFbProofFirestore({
          userId: activeUser.uid,
          email: activeUser.email || email,
          customerName: fullName || activeUser.displayName || 'Customer',
          reason: failReason,
          fbProofUrl: json?.file?.fileUrl,
        });
      }
    } catch (err) {
      setFbCheckResult('IDLE');
      setFbProofFile(null);
      setFbProofPreviewUrl('');
      setFbProofVerified(false);
      setError(err instanceof Error ? err.message : 'Unable to check screenshot right now. Please try again.');
    } finally {
      setUploadingFbProof(false);
    }
  };

  const handleApplyPromo = async () => {
    setPromoError('');
    if (!user) {
      setPromoError('Please sign in with Google first to apply a promo code.');
      return;
    }
    if (!promoCodeInput.trim()) {
      setPromoError('Please enter your Christmas promo code.');
      return;
    }
    if (!fbFollowConfirmed) {
      setPromoError("Please confirm that you are following JM's Layout and Printing Services on Facebook.");
      return;
    }
    if (promoBanner?.requiresFbFollow !== false && !fbProofFile?.fileUrl) {
      setPromoError(
        "Please upload a screenshot proving that you follow JM's Layout and Printing Services on Facebook before applying the promo discount.",
      );
      return;
    }
    await revalidatePromoForFee(
      promoCodeInput.trim().toUpperCase(),
      deliveryFee,
      fbFollowConfirmed,
      fbProofFile?.fileUrl,
    );
  };

  const handleDeliveryOptionChange = (nextOption: DeliveryOption) => {
    setDeliveryOption(nextOption);
    if (appliedPromo?.valid && appliedPromo.promoCode) {
      void revalidatePromoForFee(
        appliedPromo.promoCode,
        getDeliveryFeeForOption(nextOption),
        fbFollowConfirmed,
        fbProofFile?.fileUrl,
      );
    }
  };

  const handleSelectMainPayment = (choice: MainPaymentChoice) => {
    setError('');
    setMainPayment(choice);
    let nextDeliveryOpt: DeliveryOption = deliveryOption;
    if (choice === 'STORE_PICKUP') {
      nextDeliveryOpt = 'STORE_PICKUP';
      setDeliveryOption('STORE_PICKUP');
    } else if (choice === 'COD') {
      if (deliveryOption === 'STORE_PICKUP') {
        nextDeliveryOpt = 'AROUND_DOMINOROG';
        setDeliveryOption('AROUND_DOMINOROG');
      }
    }
    if (appliedPromo?.valid && appliedPromo.promoCode) {
      void revalidatePromoForFee(
        appliedPromo.promoCode,
        getDeliveryFeeForOption(nextDeliveryOpt),
        fbFollowConfirmed,
        fbProofFile?.fileUrl,
      );
    }
  };

  const handleCopyAccount = async (key: 'gcash' | 'maribank', value: string) => {
    if (!value || value === 'TO BE ADDED') return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // ignore clipboard fallback
    }
  };

  const handleGeneralFilesUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;
    setError('');

    const remainingSlots = Math.max(0, 10 - generalFiles.length);
    if (remainingSlots <= 0) {
      setError('You can attach up to 10 additional files per order.');
      return;
    }

    const toUpload = selected.slice(0, remainingSlots);
    const allowedExt = new Set(['jpg', 'jpeg', 'png', 'webp', 'pdf', 'svg', 'ai', 'psd', 'doc', 'docx']);
    const invalid = toUpload.find((f) => {
      const ext = f.name.split('.').pop()?.toLowerCase() || '';
      return !allowedExt.has(ext);
    });
    if (invalid) {
      setError(`Unsupported file type: ${invalid.name}. Please upload JPG, PNG, PDF, SVG, AI, PSD, or DOC files.`);
      return;
    }

    if (!user) {
      try {
        await signInWithGoogle();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Please sign in first to upload files.');
        return;
      }
    }

    setUploadingDesign(true);
    try {
      const uploaded: UploadedFileMeta[] = [];
      for (const file of toUpload) {
        const formData = new FormData();
        formData.append('file', file);
        const resp = await authFetch('/api/uploads/design', {
          method: 'POST',
          body: formData,
        });
        const json = await parseJsonResponse<UploadedFileMeta & { error?: string }>(
          resp,
          `Failed to upload ${file.name} because the upload server is unavailable.`,
        );
        if (!resp.ok || !json) throw new Error(json?.error || `Failed to upload ${file.name}`);
        uploaded.push(json);
      }
      setGeneralFiles((prev) => [...prev, ...uploaded].slice(0, 10));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload design file(s).');
    } finally {
      setUploadingDesign(false);
    }
  };

  const handleReceiptUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['jpg', 'jpeg', 'png', 'pdf'].includes(ext)) {
      setError('Only JPG, PNG, and PDF payment receipts are allowed.');
      return;
    }

    if (!user) {
      try {
        await signInWithGoogle();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Please sign in first to upload your receipt.');
        return;
      }
    }

    const localPreview = URL.createObjectURL(file);
    if (receiptPreviewUrl && receiptPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(receiptPreviewUrl);
    }
    setReceiptPreviewUrl(localPreview);

    const formData = new FormData();
    formData.append('file', file);
    setUploadingReceipt(true);
    try {
      const resp = await authFetch('/api/uploads/receipt', {
        method: 'POST',
        body: formData,
      });
      const json = await parseJsonResponse<UploadedFileMeta & { error?: string }>(
        resp,
        'Receipt upload failed because the upload server is unavailable.',
      );
      if (!resp.ok || !json) throw new Error(json?.error || 'Receipt upload failed');
      setReceiptFile(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload payment receipt.');
      setReceiptFile(null);
      setReceiptPreviewUrl('');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const goToDetailsStep = () => {
    setError('');
    if (!user) {
      setError('Please sign in with Google above before verifying your Facebook follow screenshot.');
      return;
    }
    if (!fbProofVerified || !fbProofFile?.fileUrl) {
      setError(
        "Please upload a valid screenshot showing you follow JM's Layout and Printing Services on Facebook before proceeding to checkout.",
      );
      return;
    }
    setStep(2);
  };

  const goNextStep = () => {
    setError('');
    if (!user) {
      setError('Please sign in with Google above to continue.');
      return;
    }
    if (!fbProofVerified || !fbProofFile?.fileUrl) {
      setStep(1);
      setError(
        "Please pass the automatic Facebook follow screenshot check first before continuing.",
      );
      return;
    }
    if (moqViolations.length > 0) {
      const first = moqViolations[0];
      setError(
        `Minimum order quantity for "${first.product.name}" is ${Math.max(1, Number(first.product.minOrderQty || 1))}. Please update your cart.`,
      );
      return;
    }
    if (!fullName.trim() || !phone.trim() || !email.trim()) {
      setError('Please enter your full name, active contact number, and email address.');
      return;
    }
    setStep(3);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!user) {
      setError('Please sign in with Google so we can secure your order and tracking record.');
      return;
    }
    if (!fbProofVerified || !fbProofFile?.fileUrl) {
      setStep(1);
      setError(
        "Automatic Facebook follow screenshot verification is required before placing an order.",
      );
      return;
    }
    if (!fullName.trim() || !phone.trim() || !email.trim()) {
      setError('Please provide your full name, active contact number, and email address.');
      return;
    }
    if (fulfillmentType === 'DELIVERY' && !deliveryAddress.trim()) {
      setError(
        activeDeliveryOption === 'MEETUP'
          ? 'Please enter your preferred meet-up location and schedule.'
          : 'Please enter your complete delivery address.',
      );
      return;
    }
    if (mainPayment === 'ONLINE' && totalAmount > 0) {
      if (onlineProvider === 'ONLINE_MARIBANK' && maribankNumber === 'TO BE ADDED') {
        setError('MariBank account details are not yet configured. Please choose GCash, COD, or Store Pickup.');
        return;
      }
      if (!receiptFile?.fileUrl) {
        setError('Please upload your payment receipt (JPG, PNG, or PDF) before submitting your online payment order.');
        return;
      }
    }
    if (items.length === 0) {
      setError('Your cart is empty.');
      return;
    }
    if (moqViolations.length > 0) {
      const first = moqViolations[0];
      setError(
        `Minimum order quantity for "${first.product.name}" is ${Math.max(1, Number(first.product.minOrderQty || 1))}. Please update your cart.`,
      );
      return;
    }

    setSubmitting(true);
    let promoRedemptionId = '';
    try {
      await syncCustomerProfile({
        uid: user.uid,
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        address: deliveryAddress.trim(),
      });

      const itemsWithFallbackFile = items.map((item, idx) =>
        idx === 0 && !item.uploadedFile && (!item.uploadedFiles || item.uploadedFiles.length === 0) && generalFiles.length > 0
          ? { ...item, uploadedFile: generalFiles[0] }
          : item,
      );

      const randomDigits = Math.floor(1000 + Math.random() * 9000);
      const generatedOrderCode = `JM-2026-${randomDigits}${Date.now().toString().slice(-2)}`;

      let serverDiscount = 0;
      let serverFinalTotal = totalAmount;
      let appliedCode = '';

      if (appliedPromo?.valid && appliedPromo.promoCode) {
        if (appliedPromo.requiresFbFollow && (!fbFollowConfirmed || !fbProofFile?.fileUrl)) {
          setError(
            "Please upload a screenshot proving that you follow JM's Layout and Printing Services on Facebook to use this promo code.",
          );
          setSubmitting(false);
          return;
        }
        const redeemResult = await redeemPromoCodeFirestore({
          code: appliedPromo.promoCode,
          userId: user.uid,
          customerName: fullName.trim(),
          customerEmail: email.trim(),
          orderCode: generatedOrderCode,
          subtotal,
          deliveryFee,
          fbFollowConfirmed,
          fbProofUrl: fbProofFile?.fileUrl,
          fbProofFileName: fbProofFile?.fileName,
          fbProofMimeType: fbProofFile?.mimeType,
        });
        promoRedemptionId = redeemResult.redemptionId;
        serverDiscount = Number(redeemResult.discountAmount || 0);
        serverFinalTotal = Math.max(
          0,
          subtotal + designFee + rushFee - bulkDiscountAmount - serverDiscount + deliveryFee,
        );
        appliedCode = redeemResult.promoCode;
      }

      const effectivePaymentMethod: PaymentMethod =
        mainPayment === 'ONLINE' && serverFinalTotal === 0 && !receiptFile?.fileUrl
          ? 'STORE_PICKUP'
          : resolvedPaymentMethod;

      const { orderId, orderCode } = await createPrintOrder({
        orderCode: generatedOrderCode,
        userId: user.uid,
        customerName: fullName.trim(),
        customerPhone: phone.trim(),
        customerEmail: email.trim(),
        fulfillmentType,
        deliveryOption: activeDeliveryOption,
        deliveryAddress:
          fulfillmentType === 'DELIVERY'
            ? deliveryAddress.trim()
            : `STORE PICKUP: ${pickupLocation}`,
        orderNotes: orderNotes.trim(),
        paymentMethod: effectivePaymentMethod,
        subtotal,
        customLayoutRequested,
        designFee,
        rushOrderRequested,
        rushFee,
        bulkDiscountAmount,
        bulkDiscountPercent,
        discountAmount: serverDiscount,
        promoCode: appliedCode || undefined,
        promoRedemptionId: promoRedemptionId || undefined,
        fbFollowConfirmed: true,
        fbProofFile,
        deliveryFee,
        deliveryFeeConfirmed: activeDeliveryOption !== 'JNT_EXPRESS',
        totalAmount: serverFinalTotal,
        items: itemsWithFallbackFile,
        generalFiles,
        receiptFile: mainPayment === 'ONLINE' && serverFinalTotal > 0 ? receiptFile : null,
      });

      setAppliedPromo(null);
      setPromoCodeInput('');
      setReceiptFile(null);
      setReceiptPreviewUrl('');

      onOrderCreated({
        orderId,
        orderCode,
        paymentMethod: effectivePaymentMethod,
        deliveryOption: activeDeliveryOption,
        customerName: fullName.trim(),
        subtotal,
        designFee,
        rushFee,
        bulkDiscountAmount,
        bulkDiscountPercent,
        discountAmount: serverDiscount,
        deliveryFee,
        totalAmount: serverFinalTotal,
        items: itemsWithFallbackFile,
      });
    } catch (err) {
      if (promoRedemptionId) {
        await rollbackPromoRedemptionFirestore(promoRedemptionId);
      }
      setError(err instanceof Error ? err.message : 'Unable to place order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#29232A]/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-heading"
    >
      <div className="bg-[#FFF9FC] rounded-t-[28px] sm:rounded-[28px] max-w-5xl w-full shadow-2xl overflow-hidden animate-fade-slide-up max-h-[94vh] flex flex-col">
        {/* Top Header + Pink Progress Indicator */}
        <div className="px-6 py-4 bg-white border-b border-[#FCE4EC] space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 id="checkout-heading" className="text-lg sm:text-xl font-semibold text-[#29232A]">
                Checkout
              </h2>
              <p className="text-[11px] text-[#89818A]">
                JM&apos;s Layout and Printing Services · Store Pickup, COD, or GCash / MariBank
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close checkout"
              className="w-9 h-9 rounded-full bg-[#FCE4EC]/50 text-[#29232A] hover:bg-[#FCE4EC] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {[
              { num: 1 as const, label: fbProofVerified ? 'FB Verified ✓' : 'FB Follow Check' },
              { num: 2 as const, label: 'Contact & Print Files' },
              { num: 3 as const, label: 'Promo & Payment' },
            ].map((s) => {
              const active = step === s.num;
              const done = step > s.num || (s.num === 1 && fbProofVerified);
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => {
                    if (s.num === 1 || s.num < step || (s.num === 2 && fbProofVerified)) {
                      setError('');
                      setStep(s.num);
                    }
                  }}
                  className="text-left space-y-1.5"
                >
                  <div
                    className={`h-1.5 rounded-full transition-colors ${
                      done || active ? 'bg-[#F43F78]' : 'bg-[#FCE4EC]'
                    }`}
                  />
                  <p
                    className={`text-[11px] font-medium ${
                      active
                        ? 'text-[#F43F78] font-semibold'
                        : done
                          ? 'text-[#29232A]'
                          : 'text-[#89818A]'
                    }`}
                  >
                    {s.num}. {s.label}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto">
          {/* Left Form Steps */}
          <div className="lg:col-span-7 p-6 space-y-5">
            {step === 1 && (
              <div className="space-y-4 animate-fade-slide-up">
                {!user ? (
                  <div className="p-4 rounded-2xl border border-[#F8A8C5] bg-[#FCE4EC]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#29232A]">
                        Sign in first before checking out
                      </p>
                      <p className="text-xs text-[#89818A] mt-0.5">
                        Required to run your one-time Facebook follow verification.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => signInWithGoogle()}
                      className="pink-btn-primary px-5 py-2.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      Sign in with Google
                    </button>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#FCE4EC] text-xs text-emerald-700 font-medium">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Signed in as {user.email}</span>
                  </div>
                )}

                {fbCheckingSavedStatus ? (
                  <div className="rounded-[22px] border border-[#F8A8C5] bg-white p-8 flex flex-col items-center justify-center text-center gap-2.5">
                    <Loader2 className="w-7 h-7 text-[#F43F78] animate-spin" />
                    <p className="text-sm font-semibold text-[#29232A]">
                      Checking your account&apos;s Facebook follow status...
                    </p>
                    <p className="text-xs text-[#89818A]">
                      If you already followed and verified once, we&apos;ll skip you straight to checkout.
                    </p>
                  </div>
                ) : fbProofVerified && fbProofFile?.fileUrl ? (
                  <div className="rounded-[22px] border border-emerald-300 bg-white p-5 space-y-4 shadow-xs">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                          {fbAlreadyVerifiedOnce ? 'One-Time Check Completed' : 'Verified Follower'}
                        </p>
                        <h3 className="text-base font-semibold text-[#29232A]">
                          Facebook Follow Already Verified ✓
                        </h3>
                        <p className="text-xs text-[#5E5660] mt-1 leading-relaxed">
                          You have already verified that you follow{' '}
                          <strong>{settings.businessName || "JM's Layout and Printing Services"}</strong>.
                          This check only runs once per account—you do not need to upload another screenshot.
                        </p>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 flex flex-col sm:flex-row items-start sm:items-center gap-3">
                      <img
                        src={fbProofPreviewUrl || fbProofFile.fileUrl}
                        alt="Verified Facebook follow screenshot"
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-xl object-cover border border-emerald-300 shrink-0 bg-white"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-semibold text-emerald-900 truncate">
                          {fbProofFile.fileName || 'Verified Screenshot'}
                        </p>
                        {fbDetectedPage && (
                          <p className="text-[11px] text-emerald-800">
                            Page: <strong>{fbDetectedPage}</strong>
                          </p>
                        )}
                        {fbCheckReason && (
                          <p className="text-[11px] text-emerald-800/90 leading-relaxed">
                            {fbCheckReason}
                          </p>
                        )}
                      </div>
                    </div>

                    {fbIsAdmin && user && (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
                        <span>Admin testing tool: reset your own one-time verification if you want to re-test uploading.</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await Promise.all([
                              authFetch('/api/uploads/reset-fb-follow-test', { method: 'POST' }).catch(() => null),
                              resetOwnAdminFbFollowTestFirestore(user.uid),
                            ]);
                            setFbProofFile(null);
                            setFbProofPreviewUrl('');
                            setFbProofVerified(false);
                            setFbAlreadyVerifiedOnce(false);
                            setFbCheckResult('IDLE');
                            setFbCheckReason('');
                            setFbDetectedPage('');
                          }}
                          className="px-3 py-1 rounded-full bg-white border border-amber-300 font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0"
                        >
                          Reset Test Check
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-[22px] border border-[#F8A8C5] bg-white p-5 space-y-4 shadow-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-full bg-[#1877F2]/10 text-[#1877F2] flex items-center justify-center shrink-0">
                          <Facebook className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#F43F78]">
                            One-Time Pre-Checkout Check
                          </p>
                          <h3 className="text-base font-semibold text-[#29232A]">
                            Automatic Facebook Follow Verification
                          </h3>
                          <p className="text-xs text-[#5E5660] mt-1 leading-relaxed">
                            Please follow{' '}
                            <strong>{settings.businessName || "JM's Layout and Printing Services"}</strong> on
                            Facebook and upload a screenshot showing the{' '}
                            <strong>&quot;Following&quot;</strong> status. Once verified, you won&apos;t have to do this again!
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Step 1A: Open Facebook Page */}
                    <div className="rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#29232A]">
                          1. Follow Our Official Facebook Page
                        </p>
                        <p className="text-[11px] text-[#89818A]">
                          Tap &quot;Follow&quot; on our page, then take a screenshot showing &quot;Following&quot;.
                        </p>
                      </div>
                      <a
                        href={settings.facebookPage || 'https://facebook.com/jmslayoutandprinting'}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          const next = markFbPageOpened(
                            settings.facebookPage || 'https://facebook.com/jmslayoutandprinting',
                          );
                          setFbFollowState(next);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1877F2] text-white text-xs font-semibold hover:opacity-95 whitespace-nowrap shrink-0"
                      >
                        <Facebook className="w-3.5 h-3.5" />
                        <span>
                          {fbFollowState.status === 'CHECKED'
                            ? 'Open Facebook Page ✓'
                            : 'Follow Us on Facebook'}
                        </span>
                      </a>
                    </div>

                    {/* Step 1B: Upload & Automatic AI Inspection */}
                    <div className="rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Camera className="w-4 h-4 text-[#F43F78]" />
                          <p className="text-xs font-semibold text-[#29232A]">
                            2. Upload Follow Screenshot (Once Only) *
                          </p>
                        </div>
                        <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#FCE4EC] text-[#F43F78]">
                          Auto-Checked Once
                        </span>
                      </div>

                      <label className="block">
                        <div className="rounded-2xl border-2 border-dashed border-[#F8A8C5] bg-white hover:bg-[#FCE4EC]/25 transition-colors p-5 text-center cursor-pointer space-y-2">
                          {uploadingFbProof || fbCheckResult === 'CHECKING' ? (
                            <div className="flex flex-col items-center gap-2 py-2">
                              <Loader2 className="w-7 h-7 text-[#F43F78] animate-spin" />
                              <p className="text-xs font-semibold text-[#29232A]">
                                Automatically checking your Facebook screenshot...
                              </p>
                              <p className="text-[11px] text-[#89818A]">
                                Verifying page name and &quot;Following&quot; status. Please wait.
                              </p>
                            </div>
                          ) : (
                            <>
                              <div className="w-11 h-11 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center mx-auto">
                                <Upload className="w-5 h-5" />
                              </div>
                              <p className="text-xs font-semibold text-[#29232A]">
                                Click to Upload Facebook Follow Screenshot (JPG, PNG, WEBP)
                              </p>
                              <p className="text-[11px] text-[#89818A]">
                                Must clearly display &quot;JM&apos;s Layout and Printing Services&quot; and &quot;Following&quot;
                              </p>
                            </>
                          )}
                        </div>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp"
                          disabled={uploadingFbProof}
                          onChange={handleFbProofUpload}
                          className="sr-only"
                        />
                      </label>

                      {(fbProofPreviewUrl || fbProofFile?.fileUrl) && (
                        <div
                          className={`rounded-2xl border p-3 flex flex-col sm:flex-row items-start sm:items-center gap-3 ${
                            fbCheckResult === 'WRONG'
                              ? 'bg-red-50 border-red-200'
                              : 'bg-white border-[#FCE4EC]'
                          }`}
                        >
                          <img
                            src={fbProofPreviewUrl || fbProofFile?.fileUrl || ''}
                            alt="Uploaded Facebook follow screenshot"
                            referrerPolicy="no-referrer"
                            className="w-20 h-20 rounded-xl object-cover border border-black/10 shrink-0 bg-white"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            {fbCheckResult === 'WRONG' && (
                              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-red-800">
                                <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                                <span>Wrong Screenshot Detected — Account Restricted</span>
                              </p>
                            )}
                            {fbDetectedPage && (
                              <p className="text-[11px] font-medium text-[#29232A]">
                                Detected Page: <span className="font-semibold">{fbDetectedPage}</span>
                              </p>
                            )}
                            {fbCheckReason && (
                              <p className="text-[11px] text-[#5E5660] leading-relaxed">
                                {fbCheckReason}
                              </p>
                            )}
                            {fbAdminTestWarning && (
                              <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 mt-1">
                                Admin test notice: Customer accounts submitting this wrong screenshot are automatically banned.
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex items-start gap-2 rounded-xl bg-red-50/90 border border-red-200 px-3.5 py-2.5 text-[11px] text-red-900 leading-relaxed">
                        <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>Strict Auto-Ban Policy:</strong> Our automatic checker inspects your
                          screenshot immediately. Uploading a screenshot of a different page, an unfollowed
                          page, or an unrelated photo will <strong>immediately ban/restrict</strong> your
                          account from using the site.
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4 animate-fade-slide-up">
                {!user ? (
                  <div className="p-4 rounded-2xl border border-[#F8A8C5] bg-[#FCE4EC]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#29232A]">
                        Sign in to place your order
                      </p>
                      <p className="text-xs text-[#89818A] mt-0.5">
                        Links your print files, uploaded receipt, and live order status.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => signInWithGoogle()}
                      className="pink-btn-primary px-5 py-2.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      Sign in with Google
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#FCE4EC] text-xs text-emerald-700 font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Signed in as {user.email}</span>
                    </div>
                    {fbProofVerified && (
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold hover:bg-emerald-100"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                        <span>FB Follow Verified Once ✓</span>
                      </button>
                    )}
                  </div>
                )}

                <h3 className="text-sm font-semibold text-[#29232A]">Customer Information</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#29232A] mb-1.5">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Juan Dela Cruz"
                      className="w-full rounded-2xl bg-white border border-[#FCE4EC] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#29232A] mb-1.5">
                      Active Contact Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0917 123 4567"
                      className="w-full rounded-2xl bg-white border border-[#FCE4EC] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1.5">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="juan@example.com"
                    className="w-full rounded-2xl bg-white border border-[#FCE4EC] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-[#29232A]">
                      Attach Additional Designs / Documents (JPG, PNG, PDF · up to 10)
                    </label>
                    <span className="text-[11px] text-[#89818A]">{generalFiles.length}/10 attached</span>
                  </div>
                  {generalFiles.length > 0 && (
                    <div className="space-y-1.5">
                      {generalFiles.map((file, idx) => (
                        <div
                          key={`${file.storedName || file.fileName}-${idx}`}
                          className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl border border-[#F8A8C5] bg-[#FCE4EC]/40"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileCheck2 className="w-4 h-4 text-[#F43F78] shrink-0" />
                            <span className="text-xs font-semibold text-[#29232A] truncate">
                              {file.fileName}
                            </span>
                            <span className="text-[10px] text-[#89818A] shrink-0">
                              {(file.fileSize / 1024).toFixed(0)} KB
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setGeneralFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-xs text-[#F43F78] font-medium shrink-0 ml-2"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {generalFiles.length < 10 && (
                    <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white border border-[#F8A8C5] text-xs font-medium text-[#29232A] hover:bg-[#FCE4EC]/40 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#F43F78]" />
                      <span>
                        {uploadingDesign
                          ? 'Uploading...'
                          : generalFiles.length > 0
                            ? 'Add More Files'
                            : 'Upload Designs / Documents'}
                      </span>
                      <input
                        type="file"
                        multiple
                        disabled={uploadingDesign}
                        accept=".jpg,.jpeg,.png,.webp,.pdf,.svg,.ai,.psd,.doc,.docx"
                        onChange={handleGeneralFilesUpload}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>

                {moqViolations.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
                    Minimum order quantity not met for{' '}
                    <strong>{moqViolations[0].product.name}</strong> (minimum{' '}
                    {Math.max(1, Number(moqViolations[0].product.minOrderQty || 1))}). Please adjust your quantity in the cart.
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#29232A] mb-1.5">
                    Order Notes / Layout Instructions
                  </label>
                  <textarea
                    rows={2}
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    placeholder="Preferred pickup schedule, landmark, or print instructions..."
                    className="w-full rounded-2xl bg-white border border-[#FCE4EC] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4 animate-fade-slide-up">
                {/* 🎄 JM'S CHRISTMAS SPECIAL PROMO 🎁 Section */}
                <div className="rounded-2xl border border-amber-300/70 bg-linear-to-br from-[#FFF9FC] via-[#FCE4EC]/50 to-[#FFF5E6] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Gift className="w-4 h-4 text-[#F43F78]" />
                      <h3 className="text-xs font-bold text-[#29232A]">
                        🎄 JM&apos;S CHRISTMAS SPECIAL PROMO 🎁
                      </h3>
                    </div>
                    <span className="text-[11px] font-semibold text-amber-800">
                      {promoBanner?.expired ? 'CHRISTMAS PROMO HAS ENDED' : '₱20 OFF · Valid until Dec 30, 2026'}
                    </span>
                  </div>

                  {promoBanner?.expired ? (
                    <p className="text-xs font-semibold text-red-700">
                      CHRISTMAS PROMO HAS ENDED
                    </p>
                  ) : (
                    <>
                      {fbProofFile && fbProofVerified && (
                        <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={fbProofPreviewUrl || fbProofFile.fileUrl}
                              alt="Verified Facebook follow proof screenshot"
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-lg object-cover border border-emerald-300 shrink-0 bg-white"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-emerald-900 inline-flex items-center gap-1">
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>Facebook Follow Auto-Verified ✓</span>
                              </p>
                              <p className="text-[10px] text-emerald-700 truncate">
                                {fbProofFile.fileName} · Enter the Christmas promo code below to claim ₱20 OFF
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setStep(1)}
                            className="text-[11px] font-semibold text-[#F43F78] hover:underline shrink-0 px-2 py-1"
                          >
                            View Proof
                          </button>
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={promoCodeInput}
                          onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                          placeholder="Enter Christmas Promo Code"
                          className="flex-1 rounded-full bg-white border border-[#F8A8C5] px-4 py-2 text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                        />
                        {appliedPromo?.valid ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedPromo(null);
                              setPromoCodeInput('');
                              setPromoError('');
                            }}
                            className="px-4 py-2 rounded-full border border-[#F8A8C5] bg-white text-xs font-semibold text-[#F43F78] hover:bg-[#FCE4EC]/40"
                          >
                            Remove Code
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={validatingPromo}
                            onClick={handleApplyPromo}
                            className="pink-btn-primary px-5 py-2 rounded-full text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                          >
                            {validatingPromo ? 'Validating...' : 'Apply Promo'}
                          </button>
                        )}
                      </div>

                      {promoError && (
                        <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                          {promoError}
                        </p>
                      )}

                      {appliedPromo?.valid && (
                        <div className="flex items-start gap-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                          <Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{appliedPromo.message}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Optional Add-On Services: Design Service & Rush Processing */}
                {(designFeeAvailable || rushOrderAvailable) && (
                  <div className="rounded-2xl bg-white border border-[#FCE4EC] p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
                      Optional Print Services
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {designFeeAvailable && (
                        <label
                          className={`flex items-start gap-2.5 p-3 rounded-2xl border cursor-pointer transition-all ${
                            customLayoutRequested
                              ? 'border-[#F43F78] bg-[#FCE4EC]/45'
                              : 'border-[#FCE4EC] bg-[#FFF9FC] hover:border-[#F8A8C5]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={customLayoutRequested}
                            onChange={(e) => setCustomLayoutRequested(e.target.checked)}
                            className="mt-1 accent-[#F43F78]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#29232A]">
                                <Palette className="w-3.5 h-3.5 text-[#F43F78]" />
                                Custom Layout
                              </span>
                              <span className="text-xs font-mono font-semibold text-[#F43F78] shrink-0">
                                +{formatPhp(designFeeUnit)}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#89818A] mt-0.5">
                              {settings.designFeeLabel || 'Includes designer draft & digital proof approval before printing.'}
                            </p>
                          </div>
                        </label>
                      )}
                      {rushOrderAvailable && (
                        <label
                          className={`flex items-start gap-2.5 p-3 rounded-2xl border cursor-pointer transition-all ${
                            rushOrderRequested
                              ? 'border-amber-400 bg-amber-50/70'
                              : 'border-[#FCE4EC] bg-[#FFF9FC] hover:border-[#F8A8C5]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={rushOrderRequested}
                            onChange={(e) => setRushOrderRequested(e.target.checked)}
                            className="mt-1 accent-amber-600"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#29232A]">
                                <Zap className="w-3.5 h-3.5 text-amber-600" />
                                Rush Order
                              </span>
                              <span className="text-xs font-mono font-semibold text-amber-700 shrink-0">
                                +{formatPhp(rushFeeUnit)}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#89818A] mt-0.5">
                              {settings.rushOrderNote || 'Priority production queue for urgent pickup or delivery.'}
                            </p>
                          </div>
                        </label>
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="text-sm font-semibold text-[#29232A]">
                    Select Payment &amp; Delivery Method
                  </h3>
                  <p className="text-xs text-[#89818A] mt-0.5">
                    Choose Store Pickup, Cash on Delivery (COD), or Online Payment (GCash / MariBank).
                  </p>
                </div>

                {/* 3 MAIN OPTIONS */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectMainPayment('STORE_PICKUP')}
                    className={`p-3.5 rounded-2xl border text-left transition-all space-y-1 ${
                      mainPayment === 'STORE_PICKUP'
                        ? 'border-[#F43F78] bg-[#FCE4EC]/55 shadow-xs'
                        : 'border-[#FCE4EC] bg-white hover:border-[#F8A8C5]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Store className="w-4 h-4 text-[#F43F78]" />
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                        FREE
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#29232A]">1. STORE PICKUP</p>
                    <p className="text-[11px] text-[#89818A]">{pickupLocation} · ₱0.00</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectMainPayment('COD')}
                    className={`p-3.5 rounded-2xl border text-left transition-all space-y-1 ${
                      mainPayment === 'COD'
                        ? 'border-[#F43F78] bg-[#FCE4EC]/55 shadow-xs'
                        : 'border-[#FCE4EC] bg-white hover:border-[#F8A8C5]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Truck className="w-4 h-4 text-[#F43F78]" />
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FCE4EC] text-[#F43F78]">
                        COD
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#29232A]">2. CASH ON DELIVERY</p>
                    <p className="text-[11px] text-[#89818A]">Pay on delivery or meet-up</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectMainPayment('ONLINE')}
                    className={`p-3.5 rounded-2xl border text-left transition-all space-y-1 ${
                      mainPayment === 'ONLINE'
                        ? 'border-[#F43F78] bg-[#FCE4EC]/55 shadow-xs'
                        : 'border-[#FCE4EC] bg-white hover:border-[#F8A8C5]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <CreditCard className="w-4 h-4 text-[#F43F78]" />
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 text-sky-700">
                        E-WALLET
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#29232A]">3. ONLINE PAYMENT</p>
                    <p className="text-[11px] text-[#89818A]">GCash / MariBank + Receipt</p>
                  </button>
                </div>

                {/* 1. STORE PICKUP PANEL */}
                {mainPayment === 'STORE_PICKUP' && (
                  <div className="rounded-2xl bg-white border border-[#FCE4EC] p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
                          FREE STORE PICKUP · ₱0.00
                        </span>
                        <h4 className="text-sm font-semibold text-[#29232A] mt-2">
                          Pickup Location: {pickupLocation}
                        </h4>
                        <p className="text-xs text-[#89818A] mt-0.5">
                          {settings.businessHours || 'Mon–Sat · 8:00 AM – 7:00 PM'} · Pay cash when you claim your prints.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setShowLocationMap((v) => !v)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FCE4EC]/70 text-[#F43F78] hover:bg-[#FCE4EC] text-xs font-semibold"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          <span>{showLocationMap ? 'Hide Map' : 'View Location'}</span>
                        </button>
                        <a
                          href={pickupMapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#FCE4EC] hover:border-[#F43F78] text-xs font-medium text-[#29232A]"
                        >
                          <Navigation className="w-3.5 h-3.5 text-[#F43F78]" />
                          <span>Open in Maps</span>
                        </a>
                      </div>
                    </div>

                    {/* Interactive Pickup Map */}
                    <div className="rounded-2xl overflow-hidden border border-[#FCE4EC] bg-[#FFF9FC]">
                      {showLocationMap ? (
                        <iframe
                          title={`Pickup Map - ${pickupLocation}`}
                          src={`https://maps.google.com/maps?q=${encodeURIComponent(
                            `${pickupLocation} Talakag Bukidnon`,
                          )}&t=&z=14&ie=UTF8&iwloc=&output=embed`}
                          className="w-full h-52 border-0"
                          loading="lazy"
                        />
                      ) : (
                        <div className="p-3.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 text-xs">
                            <div className="w-9 h-9 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center shrink-0">
                              <MapPin className="w-4 h-4" />
                            </div>
                            <div>
                              <p className="font-semibold text-[#29232A]">{pickupLocation}</p>
                              <p className="text-[11px] text-[#89818A]">
                                Tap &quot;View Location&quot; to inspect the interactive pickup map before ordering.
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 2. CASH ON DELIVERY (COD) PANEL */}
                {mainPayment === 'COD' && (
                  <div className="rounded-2xl bg-white border border-[#FCE4EC] p-4 space-y-4">
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
                        Select Delivery Option &amp; Fee
                      </h4>
                      <div className="grid grid-cols-1 gap-2 mt-2.5">
                        {codDeliveryOptions.map((opt) => {
                          const selected = deliveryOption === opt.id;
                          return (
                            <label
                              key={opt.id}
                              className={`flex items-start justify-between gap-3 p-3 rounded-2xl border cursor-pointer transition-all ${
                                selected
                                  ? 'border-[#F43F78] bg-[#FCE4EC]/40'
                                  : 'border-[#FCE4EC] bg-[#FFF9FC] hover:border-[#F8A8C5]'
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                <input
                                  type="radio"
                                  name="codDeliveryOption"
                                  checked={selected}
                                  onChange={() => handleDeliveryOptionChange(opt.id)}
                                  className="mt-1 accent-[#F43F78]"
                                />
                                <div>
                                  <p className="text-xs font-semibold text-[#29232A]">{opt.title}</p>
                                  <p className="text-[11px] text-[#89818A]">{opt.subtitle}</p>
                                </div>
                              </div>
                              <span className="text-xs font-mono font-semibold text-[#F43F78] whitespace-nowrap shrink-0">
                                {opt.feeBadge}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-[#29232A] mb-1">
                          {deliveryOption === 'MEETUP'
                            ? 'Meet-Up Location & Preferred Time *'
                            : 'Complete Delivery Address *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder={
                            deliveryOption === 'MEETUP'
                              ? 'e.g., Dominorog Public Market, 3:00 PM'
                              : 'House/Purok, Sitio/Barangay, Municipality, Landmarks'
                          }
                          className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-[#29232A] mb-1">
                          Active Contact Number *
                        </label>
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="0917 123 4567"
                          className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                        />
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
                      <strong>Pending Collection:</strong> COD payment stays <strong>UNPAID / PENDING</strong> until you pay in cash upon delivery or meet-up.
                      {deliveryOption === 'JNT_EXPRESS' && (
                        <> Shipping via <strong>J&amp;T Express</strong> requires shipping fee confirmation before final dispatch.</>
                      )}
                    </div>
                  </div>
                )}

                {/* 3. ONLINE PAYMENT (GCASH / MARIBANK) PANEL */}
                {mainPayment === 'ONLINE' && (
                  <div className="rounded-2xl bg-white border border-[#FCE4EC] p-4 space-y-4">
                    {/* Choose Delivery / Pickup option first so total updates dynamically */}
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[#29232A] mb-1.5">
                        Fulfillment / Delivery Method
                      </label>
                      <select
                        value={deliveryOption}
                        onChange={(e) => handleDeliveryOptionChange(e.target.value as DeliveryOption)}
                        className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-4 py-2.5 text-xs font-medium text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                      >
                        <option value="STORE_PICKUP">
                          Store Pickup — {pickupLocation} (FREE · ₱0.00)
                        </option>
                        <option value="AROUND_DOMINOROG">
                          Around Dominorog (+{formatPhp(dominorogFee)})
                        </option>
                        <option value="AROUND_BACUSANON">
                          Around Bacusanon (+{formatPhp(bacusanonFee)})
                        </option>
                        <option value="LOCAL_DELIVERY">
                          Local Delivery (+{formatPhp(localDeliveryFee)})
                        </option>
                        {settings.meetupEnabled !== false && (
                          <option value="MEETUP">Meet-Up with Seller (₱0.00)</option>
                        )}
                        {settings.jntEnabled !== false && (
                          <option value="JNT_EXPRESS">
                            J&amp;T Express (Shipping fee to be confirmed)
                          </option>
                        )}
                      </select>

                      {deliveryOption !== 'STORE_PICKUP' && (
                        <div className="mt-2.5">
                          <label className="block text-xs font-medium text-[#29232A] mb-1">
                            Complete Delivery Address / Meet-up Spot *
                          </label>
                          <input
                            type="text"
                            required
                            value={deliveryAddress}
                            onChange={(e) => setDeliveryAddress(e.target.value)}
                            placeholder="Purok, Barangay, Municipality & landmark"
                            className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                          />
                        </div>
                      )}
                    </div>

                    {/* Choose GCash or MariBank */}
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
                        Choose Online Payment Channel
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setOnlineProvider('ONLINE_GCASH')}
                          className={`p-3.5 rounded-2xl border text-left transition-all ${
                            onlineProvider === 'ONLINE_GCASH'
                              ? 'border-[#007DFE] bg-sky-50/70 shadow-xs'
                              : 'border-[#FCE4EC] bg-[#FFF9FC]'
                          }`}
                        >
                          <p className="text-xs font-bold text-[#007DFE]">A. GCASH</p>
                          <p className="text-xs font-mono font-semibold text-[#29232A] mt-0.5">
                            {gcashNumber}
                          </p>
                          <p className="text-[11px] text-[#89818A]">{gcashAccountName}</p>
                        </button>

                        {settings.maribankEnabled !== false && (
                          <button
                            type="button"
                            onClick={() => setOnlineProvider('ONLINE_MARIBANK')}
                            className={`p-3.5 rounded-2xl border text-left transition-all ${
                              onlineProvider === 'ONLINE_MARIBANK'
                                ? 'border-[#F43F78] bg-[#FCE4EC]/50 shadow-xs'
                                : 'border-[#FCE4EC] bg-[#FFF9FC]'
                            }`}
                          >
                            <p className="text-xs font-bold text-[#F43F78]">B. MARIBANK</p>
                            <p className="text-xs font-mono font-semibold text-[#29232A] mt-0.5">
                              {maribankNumber}
                            </p>
                            <p className="text-[11px] text-[#89818A]">{maribankAccountName}</p>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Account Details + Copy + Instructions */}
                    {onlineProvider === 'ONLINE_GCASH' ? (
                      <div className="p-4 rounded-2xl bg-sky-50/70 border border-sky-200 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-semibold text-sky-800 uppercase">
                              GCash Payment Details
                            </p>
                            <p className="text-base font-mono font-bold text-[#29232A] mt-0.5">
                              {gcashNumber}
                            </p>
                            <p className="text-xs text-[#29232A]">
                              Account Name: <strong>{gcashAccountName}</strong>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyAccount('gcash', gcashNumber)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-sky-300 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                          >
                            {copiedKey === 'gcash' ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy GCash Number</span>
                              </>
                            )}
                          </button>
                        </div>
                        <p className="text-xs font-semibold text-sky-900">
                          Please send your payment to the GCash number above.
                        </p>
                        <ol className="text-[11px] text-sky-900/90 list-decimal pl-4 space-y-0.5">
                          <li>Send exact total amount: <strong>{formatPhp(totalAmount)}</strong>.</li>
                          <li>Save a screenshot or PDF receipt of the completed GCash transfer.</li>
                          <li>Upload your payment receipt below to submit your order for admin verification.</li>
                        </ol>
                      </div>
                    ) : (
                      <div className="p-4 rounded-2xl bg-[#FCE4EC]/35 border border-[#F8A8C5] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-semibold text-[#F43F78] uppercase">
                              MariBank Account Details
                            </p>
                            <p className="text-base font-mono font-bold text-[#29232A] mt-0.5">
                              {maribankNumber}
                            </p>
                            <p className="text-xs text-[#29232A]">
                              Account Name: <strong>{maribankAccountName}</strong>
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={maribankNumber === 'TO BE ADDED'}
                            onClick={() => handleCopyAccount('maribank', maribankNumber)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-[#F8A8C5] text-xs font-semibold text-[#F43F78] disabled:opacity-50"
                          >
                            {copiedKey === 'maribank' ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy Account Number</span>
                              </>
                            )}
                          </button>
                        </div>
                        <ol className="text-[11px] text-[#29232A]/90 list-decimal pl-4 space-y-0.5">
                          <li>Transfer <strong>{formatPhp(totalAmount)}</strong> to the MariBank account shown above.</li>
                          <li>Upload a screenshot or PDF copy of your receipt below.</li>
                          <li>Your order stays <strong>PENDING VERIFICATION</strong> until confirmed by admin.</li>
                        </ol>
                      </div>
                    )}

                    {/* Upload Payment Receipt + Live Preview */}
                    {totalAmount === 0 ? (
                      <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
                        Your Final Total is <strong>₱0.00</strong> after applying the Christmas Promo discount. No online payment transfer or receipt upload is required!
                      </div>
                    ) : (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-[#29232A]">
                          Upload Payment Receipt (JPG, PNG, PDF) *
                        </label>
                        <label className="inline-flex items-center gap-2 px-4 py-2 rounded-full pink-btn-primary text-xs font-medium cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {uploadingReceipt
                              ? 'Uploading Receipt...'
                              : receiptFile
                                ? 'Change Receipt'
                                : 'Upload Payment Receipt'}
                          </span>
                          <input
                            type="file"
                            disabled={uploadingReceipt}
                            accept=".jpg,.jpeg,.png,.pdf"
                            onChange={handleReceiptUpload}
                            className="sr-only"
                          />
                        </label>
                      </div>

                      {receiptFile && (
                        <div className="p-3.5 rounded-2xl border border-[#F8A8C5] bg-[#FFF9FC] space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span className="text-xs font-semibold text-[#29232A] truncate">
                                {receiptFile.fileName}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setReceiptFile(null);
                                setReceiptPreviewUrl('');
                              }}
                              className="text-xs text-[#F43F78] font-medium shrink-0"
                            >
                              Remove
                            </button>
                          </div>

                          {/* Visual Receipt Preview */}
                          {receiptFile.mimeType.startsWith('image/') && (receiptPreviewUrl || receiptFile.fileUrl) ? (
                            <div className="rounded-xl overflow-hidden border border-[#FCE4EC] bg-white max-h-56 flex items-center justify-center">
                              <img
                                src={receiptPreviewUrl || receiptFile.fileUrl}
                                alt="Uploaded payment receipt preview"
                                referrerPolicy="no-referrer"
                                className="max-h-56 w-auto object-contain"
                              />
                            </div>
                          ) : (
                            <div className="p-3 rounded-xl bg-white border border-[#FCE4EC] flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 text-xs">
                                <FileText className="w-5 h-5 text-[#F43F78] shrink-0" />
                                <div>
                                  <p className="font-semibold text-[#29232A]">PDF Receipt Ready</p>
                                  <p className="text-[11px] text-[#89818A]">
                                    {(receiptFile.fileSize / 1024).toFixed(1)} KB
                                  </p>
                                </div>
                              </div>
                              {receiptPreviewUrl && (
                                <a
                                  href={receiptPreviewUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#F43F78] hover:underline"
                                >
                                  <span>Preview PDF</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC]">
                        <p className="text-[11px] text-[#89818A]">
                          Need help confirming payment? Message <strong>{messengerName}</strong> directly.
                        </p>
                        <a
                          href={messengerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#0084FF] text-white text-xs font-semibold hover:opacity-95 whitespace-nowrap shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>CONTACT US ON MESSENGER ({messengerName})</span>
                        </a>
                      </div>
                    </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {/* Step Navigation Buttons */}
            <div className="flex items-center justify-between gap-3 pt-2">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep(step === 3 ? 2 : 1);
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-white border border-[#FCE4EC] text-xs font-medium text-[#29232A] hover:border-[#F8A8C5]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              ) : (
                <div />
              )}

              {step === 1 && (
                <button
                  type="button"
                  disabled={uploadingFbProof || fbCheckingSavedStatus || !fbProofVerified}
                  onClick={goToDetailsStep}
                  className="pink-btn-primary inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-medium disabled:opacity-45"
                >
                  <span>Continue to Checkout Details</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {step === 2 && (
                <button
                  type="button"
                  onClick={goNextStep}
                  className="pink-btn-primary inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-medium"
                >
                  <span>Continue to Payment &amp; Delivery</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Right Order Summary Card */}
          <div className="lg:col-span-5 bg-white border-t lg:border-t-0 lg:border-l border-[#FCE4EC] p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-[#29232A]">Order Summary</h3>

              <div className="space-y-3 divide-y divide-[#FCE4EC]">
                {items.map((item) => (
                  <div key={item.cartItemId} className="pt-3 first:pt-0 space-y-1">
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#29232A]">
                        {item.product.name} × {item.quantity}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#29232A] shrink-0">
                        {formatPhp(item.product.basePrice * item.quantity)}
                      </span>
                    </div>
                    {item.specifications && (
                      <p className="text-[11px] text-[#89818A]">Specs: {item.specifications}</p>
                    )}
                    {item.uploadedFiles && item.uploadedFiles.length > 0 ? (
                      <p className="text-[11px] text-[#F43F78] truncate">
                        Files ({item.uploadedFiles.length}):{' '}
                        {item.uploadedFiles.map((f) => f.fileName).join(', ')}
                      </p>
                    ) : (
                      item.uploadedFile && (
                        <p className="text-[11px] text-[#F43F78] truncate">
                          File: {item.uploadedFile.fileName}
                        </p>
                      )
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-[#FCE4EC]">
              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-[#89818A]">
                  <span>Delivery / Pickup</span>
                  <span className="font-medium text-[#29232A] text-right">
                    {DELIVERY_OPTION_LABELS[activeDeliveryOption]}
                  </span>
                </div>
                <div className="flex justify-between text-[#89818A]">
                  <span>Payment Method</span>
                  <span className="font-medium text-[#29232A] text-right">
                    {mainPayment === 'STORE_PICKUP'
                      ? 'Store Pickup'
                      : mainPayment === 'COD'
                        ? 'Cash on Delivery (COD)'
                        : onlineProvider === 'ONLINE_GCASH'
                          ? 'Online — GCash'
                          : 'Online — MariBank'}
                  </span>
                </div>
                <div className="flex justify-between text-[#89818A] pt-1">
                  <span>Order Subtotal ({totalQty} {totalQty === 1 ? 'pc' : 'pcs'})</span>
                  <span className="font-mono tabular-nums text-[#29232A]">
                    {formatPhp(subtotal)}
                  </span>
                </div>
                {designFee > 0 && (
                  <div className="flex justify-between text-[#89818A]">
                    <span>Design Service Fee</span>
                    <span className="font-mono tabular-nums text-[#29232A]">
                      +{formatPhp(designFee)}
                    </span>
                  </div>
                )}
                {rushFee > 0 && (
                  <div className="flex justify-between text-amber-800 font-medium">
                    <span>Rush Order Fee</span>
                    <span className="font-mono tabular-nums">
                      +{formatPhp(rushFee)}
                    </span>
                  </div>
                )}
                {bulkDiscountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-medium">
                    <span>Bulk Discount ({bulkDiscountPercent}% off)</span>
                    <span className="font-mono tabular-nums">
                      -{formatPhp(bulkDiscountAmount)}
                    </span>
                  </div>
                )}
                {!bulkDiscount.applied && bulkDiscount.nextTier && (
                  <p className="text-[11px] text-[#89818A]">
                    Add {bulkDiscount.nextTier.remainingQty} more item(s) to unlock{' '}
                    <span className="font-semibold text-emerald-700">
                      {bulkDiscount.nextTier.discountPercent}% bulk discount
                    </span>
                    .
                  </p>
                )}
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-medium">
                    <span>
                      Christmas Discount ({appliedPromo?.promoCode})
                    </span>
                    <span className="font-mono tabular-nums">
                      -{formatPhp(discountAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[#89818A]">
                  <span>Delivery Fee</span>
                  <span className="font-mono tabular-nums text-[#F43F78] font-medium">
                    {activeDeliveryOption === 'JNT_EXPRESS'
                      ? 'To be confirmed'
                      : deliveryFee === 0
                        ? 'Free (₱0.00)'
                        : formatPhp(deliveryFee)}
                  </span>
                </div>
                <div className="flex justify-between text-base font-semibold text-[#29232A] pt-2 border-t border-[#FCE4EC]">
                  <span>FINAL TOTAL</span>
                  <span className="font-mono tabular-nums text-[#F43F78]">
                    {formatPhp(totalAmount)}
                  </span>
                </div>
              </div>

              {step === 3 && (
                <button
                  type="submit"
                  disabled={submitting || uploadingDesign || uploadingReceipt || validatingPromo || !fbProofVerified}
                  className="w-full py-3.5 px-6 rounded-full pink-btn-primary disabled:opacity-50 text-sm font-medium flex items-center justify-center gap-2"
                >
                  <Lock className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Submitting Order...'
                      : mainPayment === 'ONLINE' && totalAmount > 0
                        ? `Submit Receipt & Place Order · ${formatPhp(totalAmount)}`
                        : `Place Order · ${formatPhp(totalAmount)}`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
