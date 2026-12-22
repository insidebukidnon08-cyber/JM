export type OrderStatus =
  | 'PENDING'
  | 'PENDING VERIFICATION'
  | 'PAYMENT CONFIRMED'
  | 'PROCESSING'
  | 'DESIGNING'
  | 'PRINTING'
  | 'READY FOR PICKUP'
  | 'OUT FOR DELIVERY'
  | 'COMPLETED'
  | 'CANCELLED';

export type PaymentStatus =
  | 'UNPAID'
  | 'PENDING VERIFICATION'
  | 'PAID'
  | 'REJECTED'
  | 'REFUNDED'
  | 'PENDING'
  | 'FAILED';

export type LayoutApprovalStatus =
  | 'NONE'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'CHANGES_REQUESTED';

export type PaymentMethod =
  | 'STORE_PICKUP'
  | 'COD'
  | 'ONLINE_GCASH'
  | 'ONLINE_MARIBANK'
  | 'GCASH_PAYMONGO'
  | 'CASH_ON_PICKUP';

export type FulfillmentType = 'PICKUP' | 'DELIVERY';

export type DeliveryOption =
  | 'STORE_PICKUP'
  | 'AROUND_DOMINOROG'
  | 'AROUND_BACUSANON'
  | 'LOCAL_DELIVERY'
  | 'MEETUP'
  | 'JNT_EXPRESS';

export const ORDER_STATUSES: OrderStatus[] = [
  'PENDING',
  'PENDING VERIFICATION',
  'PAYMENT CONFIRMED',
  'PROCESSING',
  'DESIGNING',
  'PRINTING',
  'READY FOR PICKUP',
  'OUT FOR DELIVERY',
  'COMPLETED',
  'CANCELLED',
];

export const PAYMENT_STATUSES: PaymentStatus[] = [
  'UNPAID',
  'PENDING VERIFICATION',
  'PAID',
  'REJECTED',
  'REFUNDED',
];

export const DELIVERY_OPTION_LABELS: Record<DeliveryOption, string> = {
  STORE_PICKUP: 'Store Pickup — Sitio Dalongdong (Free)',
  AROUND_DOMINOROG: 'Around Dominorog',
  AROUND_BACUSANON: 'Around Bacusanon',
  LOCAL_DELIVERY: 'Local Delivery',
  MEETUP: 'Meet-Up with Seller',
  JNT_EXPRESS: 'J&T Express (Fee to be confirmed)',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  STORE_PICKUP: 'Store Pickup (Cash on Pickup)',
  COD: 'Cash on Delivery (COD)',
  ONLINE_GCASH: 'Online Payment — GCash',
  ONLINE_MARIBANK: 'Online Payment — MariBank',
  GCASH_PAYMONGO: 'GCash',
  CASH_ON_PICKUP: 'Cash on Pickup',
};

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  sortOrder: number;
  active: boolean;
}

export interface PriceOption {
  id: string;
  label: string;
  group?: string;
  price: number;
  unitLabel?: string;
  note?: string;
}

export interface BulkDiscountTier {
  minQty: number;
  discountPercent: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  description: string;
  basePrice: number;
  unitLabel: string;
  imageUrl?: string;
  turnaround?: string;
  specHint?: string;
  popular: boolean;
  active: boolean;
  priceOptions?: PriceOption[];
  importantNote?: string;
  sizeGuide?: string[];
  minOrderQty?: number;
  paperTypes?: string[];
  materials?: string[];
  sizes?: string[];
  thicknessOptions?: string[];
  finishingOptions?: string[];
  colorOptions?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UploadedFileMeta {
  id?: string;
  fileName: string;
  storedName: string;
  fileUrl: string;
  mimeType: string;
  fileSize: number;
}

export interface OrderItemFileMeta {
  fileId?: string;
  fileName: string;
  fileUrl: string;
  mimeType?: string;
  fileSize?: number;
}

export interface CartItem {
  cartItemId: string;
  product: Product;
  quantity: number;
  specifications: string;
  uploadedFile?: UploadedFileMeta | null;
  uploadedFiles?: UploadedFileMeta[];
}

export interface OrderItemRecord {
  id: string;
  orderId: string;
  userId: string;
  productId: string;
  productName: string;
  categoryName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  specifications?: string;
  fileId?: string;
  fileName?: string;
  fileUrl?: string;
  files?: OrderItemFileMeta[];
}

export interface OrderRecord {
  id: string;
  orderCode: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  fulfillmentType: FulfillmentType;
  deliveryOption?: DeliveryOption;
  deliveryAddress?: string;
  orderNotes?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  subtotal: number;
  customLayoutRequested?: boolean;
  designFee?: number;
  rushOrderRequested?: boolean;
  rushFee?: number;
  bulkDiscountAmount?: number;
  bulkDiscountPercent?: number;
  customPriceOverride?: number;
  customPriceReason?: string;
  customPriceAdjustedBy?: string;
  customPriceAdjustedAt?: unknown;
  discountAmount?: number;
  promoCode?: string;
  promoRedemptionId?: string;
  fbFollowConfirmed?: boolean;
  fbProofUrl?: string;
  fbProofFileName?: string;
  fbProofMimeType?: string;
  deliveryFee: number;
  deliveryFeeConfirmed?: boolean;
  totalAmount: number;
  itemCount: number;
  generalFiles?: OrderItemFileMeta[];
  receiptUrl?: string;
  receiptFileName?: string;
  receiptMimeType?: string;
  paymentVerifiedNote?: string;
  customerNotification?: string;
  draftUrl?: string;
  draftFileName?: string;
  draftMimeType?: string;
  draftUploadedAt?: unknown;
  proofVersion?: number;
  layoutApprovalStatus?: LayoutApprovalStatus;
  layoutAdminNote?: string;
  layoutRevisionNote?: string;
  layoutRespondedAt?: unknown;
  confirmedPickupDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  items?: OrderItemRecord[];
}

export interface ProofHistoryEntry {
  id: string;
  orderId: string;
  userId: string;
  action: 'DRAFT_UPLOADED' | 'APPROVED' | 'CHANGES_REQUESTED';
  actorRole: 'ADMIN' | 'CUSTOMER';
  actorName: string;
  note?: string;
  draftUrl?: string;
  draftFileName?: string;
  version: number;
  createdAt?: unknown;
}

export type InventoryCategory =
  | 'PAPER'
  | 'INK'
  | 'VINYL'
  | 'LAMINATION'
  | 'MERCH'
  | 'PACKAGING'
  | 'OTHER';

export interface InventoryItem {
  id: string;
  name: string;
  category: InventoryCategory;
  sku?: string;
  unit: string;
  quantity: number;
  lowStockThreshold: number;
  unitCost?: number;
  supplier?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffAccount {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'STAFF';
  permissions: string[];
  active: boolean;
  uid?: string;
  notes?: string;
  createdBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderTrackingRecord {
  orderCode: string;
  orderId: string;
  userId: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod?: PaymentMethod;
  fulfillmentType: FulfillmentType;
  deliveryOption?: DeliveryOption;
  subtotal?: number;
  discountAmount?: number;
  promoCode?: string;
  deliveryFee?: number;
  totalAmount: number;
  itemCount: number;
  paymentVerifiedNote?: string;
  customerNotification?: string;
  contactVerifyHash: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderCode: string;
  userId: string;
  customerName: string;
  txnRef: string;
  provider:
    | 'STORE_PICKUP'
    | 'COD'
    | 'GCASH_MANUAL'
    | 'MARIBANK_MANUAL'
    | 'PAYMONGO_GCASH'
    | 'STORE_CASH';
  amount: number;
  status: PaymentStatus;
  deliveryOption?: DeliveryOption;
  receiptUrl?: string;
  receiptFileName?: string;
  receiptMimeType?: string;
  adminNote?: string;
  verifiedBy?: string;
  paymongoSessionId?: string;
  paymongoPaymentId?: string;
  webhookVerified: boolean;
  mode?: string;
  createdAt?: unknown;
  paidAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerProfile {
  id: string;
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  address?: string;
  fbFollowVerified?: boolean;
  fbProofUrl?: string;
  fbProofFileName?: string;
  fbProofMimeType?: string;
  fbVerifiedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BusinessSettings {
  businessName: string;
  tagline?: string;
  logoUrl?: string;
  contactNumber: string;
  email?: string;
  facebookPage?: string;
  businessAddress: string;
  businessHours?: string;
  pickupEnabled: boolean;
  pickupLocation?: string;
  pickupMapUrl?: string;
  deliveryEnabled: boolean;
  deliveryFee: number;
  dominorogFee?: number;
  bacusanonFee?: number;
  localDeliveryFee?: number;
  meetupEnabled?: boolean;
  jntEnabled?: boolean;
  freeDeliveryThreshold: number;
  designFeeEnabled?: boolean;
  designFeeAmount?: number;
  designFeeLabel?: string;
  rushOrderEnabled?: boolean;
  rushOrderFee?: number;
  rushOrderNote?: string;
  bulkDiscountEnabled?: boolean;
  bulkDiscountTiers?: BulkDiscountTier[];
  gcashEnabled: boolean;
  gcashNumber?: string;
  gcashAccountName?: string;
  maribankEnabled?: boolean;
  maribankNumber?: string;
  maribankAccountName?: string;
  messengerName?: string;
  messengerUrl?: string;
  codEnabled: boolean;
  studioRatesEyebrow?: string;
  studioRatesTitle?: string;
  studioRatesSubtitle?: string;
  studioRatesPdfUrl?: string;
  photoSizeGuide?: string[];
  seasonalTheme?: SeasonalTheme;
  musicEnabled?: boolean;
  musicAutoPlay?: boolean;
  musicVolume?: number;
  musicChristmasSource?: MusicSourceType;
  musicChristmasTrackId?: string;
  musicChristmasTitle?: string;
  musicChristmasUrl?: string;
  musicNewYearSource?: MusicSourceType;
  musicNewYearTrackId?: string;
  musicNewYearTitle?: string;
  musicNewYearUrl?: string;
  musicHolidaySource?: MusicSourceType;
  musicHolidayTrackId?: string;
  musicHolidayTitle?: string;
  musicHolidayUrl?: string;
  maintenanceMode?: boolean;
  maintenanceTitle?: string;
  maintenanceMessage?: string;
  maintenanceEta?: string;
  ownerHatMode?: OwnerAccessoryMode;
  ownerHatNormal?: OwnerAccessoryId;
  ownerHatChristmas?: OwnerAccessoryId;
  ownerHatNewYear?: OwnerAccessoryId;
  ownerHatHoliday?: OwnerAccessoryId;
  updatedAt?: unknown;
}

export type SeasonalTheme = 'NORMAL' | 'CHRISTMAS' | 'NEW_YEAR' | 'HOLIDAY';
export type OwnerAccessoryId = 'BANDANA' | 'SANTA_HAT' | 'NEW_YEAR_CROWN' | 'PINK_BOW' | 'NATURAL';
export type OwnerAccessoryMode = 'AUTO' | OwnerAccessoryId;

export interface OwnerAccessoryOption {
  id: OwnerAccessoryId;
  label: string;
  shortLabel: string;
  kind: 'Hat' | 'Hair Accessory' | 'Natural';
  description: string;
  imageUrl: string;
  needsWhiteCutout: boolean;
}

export const OWNER_ACCESSORIES: OwnerAccessoryOption[] = [
  {
    id: 'BANDANA',
    label: 'Classic Paisley Bandana',
    shortLabel: 'Bandana',
    kind: 'Hat',
    description: 'Default Normal theme look — classic paisley bandana headband.',
    imageUrl: '/src/assets/images/owner_bandana_straight_1797677694354.jpg',
    needsWhiteCutout: true,
  },
  {
    id: 'SANTA_HAT',
    label: 'Christmas Santa Hat',
    shortLabel: 'Santa Hat',
    kind: 'Hat',
    description: 'Festive plush red-and-white Santa hat for Christmas.',
    imageUrl: '/assets/owner_santa_straight.png',
    needsWhiteCutout: false,
  },
  {
    id: 'NEW_YEAR_CROWN',
    label: 'New Year Gold Star Tiara',
    shortLabel: 'Gold Tiara',
    kind: 'Hair Accessory',
    description: 'Champagne-gold star headband tiara for New Year celebrations.',
    imageUrl: '/src/assets/images/owner_newyear_crown_1797677694086.jpg',
    needsWhiteCutout: true,
  },
  {
    id: 'PINK_BOW',
    label: 'Blush Pink Bow & Pearl Clips',
    shortLabel: 'Pink Bow',
    kind: 'Hair Accessory',
    description: 'Aesthetic blush-pink satin bow with dainty pearl side clips.',
    imageUrl: '/src/assets/images/owner_pink_bow_1797677694462.jpg',
    needsWhiteCutout: true,
  },
  {
    id: 'NATURAL',
    label: 'No Hat (Natural Hair)',
    shortLabel: 'No Hat',
    kind: 'Natural',
    description: 'Clean natural center-parted straight hair without headwear.',
    imageUrl: '/src/assets/images/owner_natural_straight_1797677694299.jpg',
    needsWhiteCutout: true,
  },
];

const VALID_OWNER_ACCESSORY_IDS = new Set<string>(OWNER_ACCESSORIES.map((a) => a.id));

export function resolveOwnerAccessory(
  settings: BusinessSettings,
  theme?: SeasonalTheme,
): OwnerAccessoryOption {
  const mode = settings.ownerHatMode;
  let chosenId: OwnerAccessoryId;

  if (mode && mode !== 'AUTO' && VALID_OWNER_ACCESSORY_IDS.has(mode)) {
    chosenId = mode;
  } else {
    const activeTheme = theme || settings.seasonalTheme || 'NORMAL';
    if (activeTheme === 'CHRISTMAS') {
      chosenId =
        settings.ownerHatChristmas && VALID_OWNER_ACCESSORY_IDS.has(settings.ownerHatChristmas)
          ? settings.ownerHatChristmas
          : 'SANTA_HAT';
    } else if (activeTheme === 'NEW_YEAR') {
      chosenId =
        settings.ownerHatNewYear && VALID_OWNER_ACCESSORY_IDS.has(settings.ownerHatNewYear)
          ? settings.ownerHatNewYear
          : 'NEW_YEAR_CROWN';
    } else if (activeTheme === 'HOLIDAY') {
      chosenId =
        settings.ownerHatHoliday && VALID_OWNER_ACCESSORY_IDS.has(settings.ownerHatHoliday)
          ? settings.ownerHatHoliday
          : 'PINK_BOW';
    } else {
      chosenId =
        settings.ownerHatNormal && VALID_OWNER_ACCESSORY_IDS.has(settings.ownerHatNormal)
          ? settings.ownerHatNormal
          : 'BANDANA';
    }
  }

  return OWNER_ACCESSORIES.find((a) => a.id === chosenId) || OWNER_ACCESSORIES[0];
}
export type MusicThemeKey = 'CHRISTMAS' | 'NEW_YEAR' | 'HOLIDAY';
export type MusicSourceType = 'BUILTIN' | 'URL';

export interface BuiltinMusicTrack {
  id: string;
  theme: MusicThemeKey;
  title: string;
  subtitle: string;
  bpm: number;
}

export const BUILTIN_MUSIC_TRACKS: BuiltinMusicTrack[] = [
  {
    id: 'christmas-jingle',
    theme: 'CHRISTMAS',
    title: 'Jingle Bells',
    subtitle: 'Music-box chimes & gentle sleigh bells',
    bpm: 118,
  },
  {
    id: 'christmas-silent',
    theme: 'CHRISTMAS',
    title: 'Silent Night',
    subtitle: 'Soft celesta lullaby & warm harmony pad',
    bpm: 86,
  },
  {
    id: 'christmas-wish',
    theme: 'CHRISTMAS',
    title: 'We Wish You a Merry Christmas',
    subtitle: 'Cheerful waltz bells & warm chords',
    bpm: 126,
  },
  {
    id: 'newyear-auld',
    theme: 'NEW_YEAR',
    title: 'Auld Lang Syne',
    subtitle: 'Warm midnight chimes & glowing pad',
    bpm: 92,
  },
  {
    id: 'newyear-sparkle',
    theme: 'NEW_YEAR',
    title: 'Midnight Celebration Chimes',
    subtitle: 'Sparkling ascending arpeggios & festival bells',
    bpm: 116,
  },
  {
    id: 'holiday-joy',
    theme: 'HOLIDAY',
    title: 'Joy to the World',
    subtitle: 'Bright celebratory bell melody',
    bpm: 108,
  },
  {
    id: 'holiday-deck',
    theme: 'HOLIDAY',
    title: 'Deck the Halls',
    subtitle: 'Upbeat festive harp & music-box tune',
    bpm: 120,
  },
  {
    id: 'holiday-warm',
    theme: 'HOLIDAY',
    title: 'Cozy Holiday Bells',
    subtitle: 'Gentle ambient seasonal chimes',
    bpm: 88,
  },
];

export const DEFAULT_THEME_TRACK_ID: Record<MusicThemeKey, string> = {
  CHRISTMAS: 'christmas-jingle',
  NEW_YEAR: 'newyear-auld',
  HOLIDAY: 'holiday-joy',
};

export interface ResolvedThemeMusic {
  theme: MusicThemeKey;
  source: MusicSourceType;
  trackId: string;
  title: string;
  customUrl: string;
}

export function isSafeAudioUrl(raw?: string): boolean {
  const clean = String(raw || '').trim();
  if (!clean) return false;
  if (clean.length > 500) return false;
  return /^https?:\/\/.+/i.test(clean) || /^\/api\/uploads\/[a-zA-Z0-9_.-]+$/.test(clean);
}

export function resolveThemeMusicConfig(
  settings: BusinessSettings,
  theme: SeasonalTheme,
): ResolvedThemeMusic | null {
  if (theme === 'NORMAL') return null;

  const sourceRaw =
    theme === 'CHRISTMAS'
      ? settings.musicChristmasSource
      : theme === 'NEW_YEAR'
        ? settings.musicNewYearSource
        : settings.musicHolidaySource;

  const trackIdRaw =
    theme === 'CHRISTMAS'
      ? settings.musicChristmasTrackId
      : theme === 'NEW_YEAR'
        ? settings.musicNewYearTrackId
        : settings.musicHolidayTrackId;

  const titleRaw =
    theme === 'CHRISTMAS'
      ? settings.musicChristmasTitle
      : theme === 'NEW_YEAR'
        ? settings.musicNewYearTitle
        : settings.musicHolidayTitle;

  const urlRaw =
    theme === 'CHRISTMAS'
      ? settings.musicChristmasUrl
      : theme === 'NEW_YEAR'
        ? settings.musicNewYearUrl
        : settings.musicHolidayUrl;

  const fallbackId = DEFAULT_THEME_TRACK_ID[theme];
  const validTrack =
    BUILTIN_MUSIC_TRACKS.find((t) => t.id === trackIdRaw) ||
    BUILTIN_MUSIC_TRACKS.find((t) => t.id === fallbackId) ||
    BUILTIN_MUSIC_TRACKS[0];

  const cleanUrl = String(urlRaw || '').trim();
  const useUrl = sourceRaw === 'URL' && isSafeAudioUrl(cleanUrl);

  return {
    theme,
    source: useUrl ? 'URL' : 'BUILTIN',
    trackId: validTrack.id,
    title: (titleRaw || '').trim() || validTrack.title,
    customUrl: useUrl ? cleanUrl : '',
  };
}

export const SEASONAL_THEMES: Array<{
  id: SeasonalTheme;
  label: string;
  shortLabel: string;
  description: string;
  swatch: string;
  accentHex: string;
  badgeText?: string;
}> = [
  {
    id: 'NORMAL',
    label: 'Normal (Original)',
    shortLabel: 'Normal',
    description: 'Clean signature pink-and-white frosted glass studio look.',
    swatch: 'linear-gradient(135deg, #FFF9FC 0%, #FCE4EC 55%, #F43F78 100%)',
    accentHex: '#F43F78',
  },
  {
    id: 'CHRISTMAS',
    label: 'Christmas',
    shortLabel: 'Christmas',
    description: 'Festive pine, berry crimson, champagne gold lights & gentle falling snow.',
    swatch: 'linear-gradient(135deg, #14532D 0%, #B91C1C 60%, #F59E0B 100%)',
    accentHex: '#B91C1C',
    badgeText: 'Merry Christmas',
  },
  {
    id: 'NEW_YEAR',
    label: 'New Year',
    shortLabel: 'New Year',
    description: 'Midnight sky celebration with live animated golden fireworks & champagne accents.',
    swatch: 'linear-gradient(135deg, #0F172A 0%, #312E81 55%, #F59E0B 100%)',
    accentHex: '#D97706',
    badgeText: 'Happy New Year',
  },
  {
    id: 'HOLIDAY',
    label: 'Holiday',
    shortLabel: 'Holiday',
    description: 'Warm golden sunset palette with glowing starlight bokeh & floating confetti.',
    swatch: 'linear-gradient(135deg, #FFFBEB 0%, #FDBA74 45%, #E11D48 100%)',
    accentHex: '#EA580C',
    badgeText: 'Happy Holidays',
  },
];

export interface PublicPromoBannerInfo {
  available: boolean;
  active?: boolean;
  expired: boolean;
  id?: string;
  name?: string;
  description?: string;
  discountAmount?: number;
  minOrderAmount?: number;
  maxDiscountAmount?: number;
  freeOrderUnder20?: boolean;
  requiresFbFollow?: boolean;
  expiresAt?: string;
  message: string;
}

export interface PromoValidationResult {
  valid: boolean;
  expired?: boolean;
  error?: string;
  promoId?: string;
  promoName?: string;
  promoCode?: string;
  expiresAt?: string;
  requiresFbFollow?: boolean;
  freeOrderRuleApplied?: boolean;
  subtotal?: number;
  discountAmount?: number;
  discountedSubtotal?: number;
  deliveryFee?: number;
  finalTotal?: number;
  message?: string;
}

export interface PromotionAdminRecord {
  id: string;
  name: string;
  code: string;
  description: string;
  discountAmount: number;
  minOrderAmount: number;
  maxDiscountAmount: number;
  freeOrderUnder20: boolean;
  oneTimePerCustomer: boolean;
  requiresFbFollow: boolean;
  active: boolean;
  expiresAt: string;
  expired?: boolean;
  usageCount?: number;
  totalDiscountGiven?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PromoRedemptionAdminRecord {
  id: string;
  promoId: string;
  promoCode: string;
  promoName: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  orderCode: string;
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  finalTotal: number;
  fbFollowConfirmed: boolean;
  fbProofUrl?: string;
  fbProofFileName?: string;
  fbProofMimeType?: string;
  fbVerificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  redeemedAt: string;
  verifiedBy?: string;
  verifiedAt?: string;
  adminNote?: string;
}

export interface RestrictedUserRecord {
  id: string;
  userId: string;
  email?: string;
  customerName?: string;
  reason: string;
  promoCode?: string;
  orderCode?: string;
  fbProofUrl?: string;
  active: boolean;
  restrictedBy?: string;
  restrictedAt: string;
  updatedAt: string;
}

export interface PromoStatsSummary {
  totalRedemptions: number;
  totalDiscountsGiven: number;
  activePromosCount: number;
  pendingFbVerificationCount: number;
}

export interface FeaturedClient {
  id: string;
  name: string;
  role: string;
  badgeLabel: string;
  description: string;
  quote?: string;
  imageUrl: string;
  socialUrl?: string;
  isSpotlight: boolean;
  active: boolean;
  sortOrder: number;
  approvedConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export type EmailAutomationEventType = 'REGISTERED' | 'ORDER_PLACED' | 'ORDER_STATUS' | 'TEST';
export type EmailProviderType = 'resend' | 'smtp' | 'none';
export type EmailDeliveryStatus = 'SENT' | 'SKIPPED_NOT_CONFIGURED' | 'SKIPPED_DISABLED' | 'FAILED';

export interface EmailProviderStatus {
  configured: boolean;
  provider: EmailProviderType;
  fromAddress: string;
  label: string;
}

export interface EmailAutomationSettings {
  senderName: string;
  replyToEmail: string;
  welcomeEnabled: boolean;
  welcomeSubject: string;
  welcomeBody: string;
  orderPlacedEnabled: boolean;
  orderPlacedSubject: string;
  orderPlacedBody: string;
  orderStatusEnabled: boolean;
  orderStatusSubject: string;
  orderStatusBody: string;
  enabledOrderStatuses: OrderStatus[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface EmailLogEntry {
  id: string;
  eventType: EmailAutomationEventType;
  recipient: string;
  subject: string;
  orderCode?: string;
  orderStatus?: string;
  status: EmailDeliveryStatus;
  provider: EmailProviderType;
  messageId?: string;
  error?: string;
  createdAt: string;
}

