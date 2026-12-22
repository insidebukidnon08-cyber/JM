import type { BusinessSettings, OrderRecord, Product } from '../types';

export const ADMIN_PERMISSION_LIST = [
  { key: 'overview', label: 'Overview & KPIs' },
  { key: 'orders', label: 'Orders & Proof Approval' },
  { key: 'queue', label: 'Production Queue' },
  { key: 'walk-in-qr', label: 'Walk-In QR Print' },
  { key: 'products', label: 'Products & MOQ' },
  { key: 'featured-clients', label: 'Featured Clients' },
  { key: 'studio-rates', label: 'Studio Rates' },
  { key: 'payments', label: 'Payment Verification' },
  { key: 'promotions', label: 'Promotions' },
  { key: 'customers', label: 'Customers' },
  { key: 'inventory', label: 'Inventory & Supplies' },
  { key: 'reports', label: 'Sales Reports' },
  { key: 'settings', label: 'Fees & Settings' },
  { key: 'email-automation', label: 'Email Automation' },
  { key: 'staff', label: 'Employee Accounts' },
] as const;

export type AdminPermissionKey = (typeof ADMIN_PERMISSION_LIST)[number]['key'];

export const DEFAULT_STAFF_PERMISSIONS: AdminPermissionKey[] = [
  'overview',
  'orders',
  'queue',
  'walk-in-qr',
  'inventory',
];

export const DEFAULT_BULK_DISCOUNT_TIERS = [
  { minQty: 20, discountPercent: 5 },
  { minQty: 50, discountPercent: 10 },
  { minQty: 100, discountPercent: 15 },
];

export const COLOR_SWATCH_MAP: Record<string, string> = {
  white: '#FFFFFF',
  black: '#1F1B24',
  pink: '#F472B6',
  'hot pink': '#F43F78',
  red: '#DC2626',
  blue: '#2563EB',
  'navy blue': '#1E3A8A',
  navy: '#1E3A8A',
  'royal blue': '#1D4ED8',
  'sky blue': '#38BDF8',
  green: '#16A34A',
  yellow: '#FACC15',
  gold: '#D97706',
  orange: '#F97316',
  purple: '#9333EA',
  violet: '#7C3AED',
  gray: '#6B7280',
  grey: '#6B7280',
  maroon: '#881337',
  brown: '#78350F',
  kraft: '#C4A484',
  clear: '#E5E7EB',
  transparent: '#E5E7EB',
  silver: '#CBD5E1',
  cream: '#FEF3C7',
};

export function getColorSwatchHex(label: string): string | null {
  const key = label.trim().toLowerCase();
  if (COLOR_SWATCH_MAP[key]) return COLOR_SWATCH_MAP[key];
  for (const [name, hex] of Object.entries(COLOR_SWATCH_MAP)) {
    if (key.includes(name)) return hex;
  }
  return null;
}

export interface BulkDiscountResult {
  applied: boolean;
  percent: number;
  amount: number;
  minQty: number;
  nextTier?: { minQty: number; discountPercent: number; remainingQty: number };
}

export function calculateBulkDiscount(
  subtotal: number,
  totalQty: number,
  settings: BusinessSettings,
): BulkDiscountResult {
  if (!settings.bulkDiscountEnabled) {
    return { applied: false, percent: 0, amount: 0, minQty: 0 };
  }
  const tiers = (
    settings.bulkDiscountTiers && settings.bulkDiscountTiers.length > 0
      ? settings.bulkDiscountTiers
      : DEFAULT_BULK_DISCOUNT_TIERS
  )
    .filter((t) => Number(t.minQty) > 0 && Number(t.discountPercent) > 0)
    .map((t) => ({
      minQty: Math.floor(Number(t.minQty)),
      discountPercent: Math.min(80, Number(t.discountPercent)),
    }))
    .sort((a, b) => a.minQty - b.minQty);

  if (tiers.length === 0) {
    return { applied: false, percent: 0, amount: 0, minQty: 0 };
  }

  let matched: { minQty: number; discountPercent: number } | null = null;
  let nextTier: { minQty: number; discountPercent: number; remainingQty: number } | undefined;

  for (const tier of tiers) {
    if (totalQty >= tier.minQty) {
      matched = tier;
    } else if (!nextTier) {
      nextTier = {
        minQty: tier.minQty,
        discountPercent: tier.discountPercent,
        remainingQty: tier.minQty - totalQty,
      };
    }
  }

  if (!matched) {
    return { applied: false, percent: 0, amount: 0, minQty: 0, nextTier };
  }

  const amount = Math.round(Math.max(0, subtotal) * (matched.discountPercent / 100) * 100) / 100;
  return {
    applied: amount > 0,
    percent: matched.discountPercent,
    amount,
    minQty: matched.minQty,
    nextTier,
  };
}

export interface ProductSpecDefaults {
  paperTypes: string[];
  materials: string[];
  sizes: string[];
  thicknessOptions: string[];
  finishingOptions: string[];
  colorOptions: string[];
}

export function getProductSpecOptions(product: Product): ProductSpecDefaults {
  const cat = `${product.categoryName} ${product.name}`.toLowerCase();

  const defaults: ProductSpecDefaults = {
    paperTypes: [],
    materials: [],
    sizes: [],
    thicknessOptions: [],
    finishingOptions: [],
    colorOptions: ['Full Color', 'Black & White'],
  };

  if (cat.includes('document') || cat.includes('photocopy') || cat.includes('xerox') || cat.includes('scan')) {
    defaults.paperTypes = ['Bond Paper', 'Glossy Paper', 'Cardstock'];
    defaults.sizes = ['Short (8.5×11")', 'A4 (8.27×11.69")', 'Long (8.5×13")'];
    defaults.thicknessOptions = ['70gsm Standard', '80gsm Premium', '100gsm Thick'];
    defaults.finishingOptions = ['Loose Leaf', 'Stapled', 'Ring Bind', 'Soft Bind'];
    defaults.colorOptions = ['Black & White', 'Full Color', 'Mixed B&W + Color'];
  } else if (cat.includes('photo') || cat.includes('picture') || cat.includes('id ')) {
    defaults.paperTypes = ['Glossy Photo Paper', 'Linen Texture', 'Matte Photo Paper', 'Satin Silk'];
    defaults.sizes = ['Wallet / 1×1 / 2×2', '2R (2.5×3.5")', '3R (3.5×5")', '4R (4×6")', '5R (5×7")', '8R (8×10")', 'A4'];
    defaults.thicknessOptions = ['180gsm', '230gsm', '260gsm Heavy'];
    defaults.finishingOptions = ['Standard Cut', 'Laminated', 'With Border', 'Borderless'];
    defaults.colorOptions = ['Full Color', 'Black & White', 'Sepia'];
  } else if (cat.includes('tarp') || cat.includes('banner') || cat.includes('backdrop') || cat.includes('large')) {
    defaults.materials = ['10oz Tarpaulin', '13oz Heavy-Duty Tarpaulin', '15oz Matte Tarpaulin'];
    defaults.sizes = ['2×3 ft', '3×4 ft', '4×6 ft', '4×8 ft', 'Custom Size'];
    defaults.thicknessOptions = ['10oz Standard', '13oz Thick', '15oz Heavy'];
    defaults.finishingOptions = ['With Eyelets', 'Hemmed Edges', 'Pole Pocket', 'No Eyelets'];
    defaults.colorOptions = ['Full Color CMYK'];
  } else if (cat.includes('sticker') || cat.includes('label')) {
    defaults.materials = ['Vinyl Waterproof', 'Transparent Clear', 'Glossy Sticker Paper', 'Matte Sticker Paper', 'Kraft Sticker'];
    defaults.sizes = ['1×1"', '2×2"', '3×3"', 'A4 Sheet', 'Custom Size'];
    defaults.thicknessOptions = ['Standard Peel', 'Laminated Thick'];
    defaults.finishingOptions = ['Kiss-Cut Sheet', 'Die-Cut Individual', 'Glossy Laminate', 'Matte Laminate', 'Glitter Laminate'];
    defaults.colorOptions = ['Full Color', 'White', 'Clear', 'Gold', 'Silver', 'Black'];
  } else if (cat.includes('shirt') || cat.includes('apparel') || cat.includes('merch') || cat.includes('mug') || cat.includes('tote')) {
    defaults.materials = ['Cotton', 'Dri-Fit', 'Cotton Blend', 'Canvas'];
    defaults.sizes = ['XS', 'S', 'M', 'L', 'XL', '2XL', 'Standard'];
    defaults.thicknessOptions = ['180gsm', '220gsm Heavyweight'];
    defaults.finishingOptions = ['DTF Print', 'Sublimation', 'Vinyl Heat Press'];
    defaults.colorOptions = ['White', 'Black', 'Pink', 'Navy Blue', 'Red', 'Gray', 'Green', 'Yellow', 'Maroon'];
  } else if (cat.includes('card') || cat.includes('invite') || cat.includes('flyer') || cat.includes('brochure')) {
    defaults.paperTypes = ['C2S Glossy', 'Matte Board', 'Vellum Board', 'Kraft Board', 'Pearlescent'];
    defaults.sizes = ['Business Card (3.5×2")', '5R (5×7")', 'A5', 'A4', 'Tri-Fold'];
    defaults.thicknessOptions = ['150gsm', '220gsm', '250gsm', '300gsm Thick'];
    defaults.finishingOptions = ['Standard Cut', 'Matte Laminate', 'Glossy Laminate', 'Rounded Corners', 'Folded'];
    defaults.colorOptions = ['Full Color', 'Black & White', 'Gold', 'Pink', 'Cream', 'Kraft'];
  } else if (cat.includes('laminat')) {
    defaults.materials = ['Quaff Laminating Film'];
    defaults.sizes = ['ID Size', 'A4', 'Long / Legal', 'A3'];
    defaults.thicknessOptions = ['125 micron Standard', '250 micron Extra Thick'];
    defaults.finishingOptions = ['Glossy Finish', 'Matte Finish', 'Rounded Corners'];
    defaults.colorOptions = ['Clear'];
  } else if (cat.includes('bind')) {
    defaults.materials = ['Plastic Coil', 'Wire-O', 'Soft Cover'];
    defaults.sizes = ['Short', 'A4', 'Long'];
    defaults.finishingOptions = ['Clear Front Cover', 'Frosted Cover', 'Colored Backing'];
    defaults.colorOptions = ['Black', 'White', 'Blue', 'Red', 'Pink', 'Clear'];
  } else {
    defaults.paperTypes = ['Bond Paper', 'Glossy Paper', 'Matte Board', 'Cardstock'];
    defaults.finishingOptions = ['Standard Finish', 'Glossy Laminate', 'Matte Laminate'];
  }

  return {
    paperTypes: Array.isArray(product.paperTypes) && product.paperTypes.length > 0 ? product.paperTypes : defaults.paperTypes,
    materials: Array.isArray(product.materials) && product.materials.length > 0 ? product.materials : defaults.materials,
    sizes: Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : defaults.sizes,
    thicknessOptions: Array.isArray(product.thicknessOptions) && product.thicknessOptions.length > 0 ? product.thicknessOptions : defaults.thicknessOptions,
    finishingOptions: Array.isArray(product.finishingOptions) && product.finishingOptions.length > 0 ? product.finishingOptions : defaults.finishingOptions,
    colorOptions: Array.isArray(product.colorOptions) && product.colorOptions.length > 0 ? product.colorOptions : defaults.colorOptions,
  };
}

/** Returns true when an order requires customer digital proof approval before printing. */
export function orderRequiresProofApproval(order: OrderRecord): boolean {
  if (order.layoutApprovalStatus === 'APPROVED') return false;
  return Boolean(
    order.customLayoutRequested ||
      order.draftUrl ||
      order.layoutApprovalStatus === 'PENDING_APPROVAL' ||
      order.layoutApprovalStatus === 'CHANGES_REQUESTED',
  );
}

/** Safely parses comma-separated admin inputs into trimmed unique strings. */
export function parseCsvList(input: string, maxItems = 20): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input.split(',')) {
    const clean = raw.trim().slice(0, 60);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}
