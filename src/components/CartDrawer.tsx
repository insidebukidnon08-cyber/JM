import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { formatPhp } from '../lib/firestoreStore';
import type { BusinessSettings, CartItem } from '../types';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  settings: BusinessSettings;
  onUpdateQuantity: (cartItemId: string, quantity: number) => void;
  onRemoveItem: (cartItemId: string) => void;
  onProceedToCheckout: () => void;
}

export function CartDrawer({
  open,
  onClose,
  items,
  settings,
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout,
}: CartDrawerProps) {
  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.product.basePrice * item.quantity, 0);
  const pickupLocation = settings.pickupLocation || 'SITIO DALONGDONG';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#29232A]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Cart"
    >
      <div className="w-full max-w-md bg-[#FFF9FC] h-full flex flex-col shadow-2xl border-l border-[#FCE4EC] animate-fade-slide-up rounded-l-[28px] overflow-hidden">
        <div className="px-6 py-5 bg-white border-b border-[#FCE4EC] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#29232A]">Your Print Bag</h2>
              <p className="text-[11px] text-[#89818A]">{items.length} service item(s)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="w-9 h-9 rounded-full bg-[#FCE4EC]/50 text-[#29232A] hover:bg-[#FCE4EC] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {items.length === 0 ? (
            <div className="text-center py-20 px-6">
              <div className="w-16 h-16 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center mx-auto mb-4">
                <ShoppingBag className="w-7 h-7" />
              </div>
              <p className="text-base font-semibold text-[#29232A]">Your print bag is empty</p>
              <p className="text-xs text-[#89818A] mt-1 leading-relaxed">
                Explore our printing services to customize specifications and upload your layouts.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.cartItemId}
                className="pink-card rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-[#F43F78]">
                      {item.product.categoryName}
                    </p>
                    <h3 className="text-sm font-semibold text-[#29232A]">{item.product.name}</h3>
                    <p className="text-xs text-[#89818A] tabular-nums mt-0.5">
                      {formatPhp(item.product.basePrice)} {item.product.unitLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.cartItemId)}
                    aria-label={`Remove ${item.product.name}`}
                    className="p-2 text-[#89818A] hover:text-[#F43F78] rounded-full hover:bg-[#FCE4EC]/50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {item.specifications && (
                  <p className="text-xs text-[#29232A] bg-[#FFF9FC] rounded-xl px-3 py-2 border border-[#FCE4EC]">
                    Specs: {item.specifications}
                  </p>
                )}

                {item.uploadedFile && (
                  <p className="text-xs font-medium text-[#F43F78] truncate">
                    File: {item.uploadedFile.fileName}
                  </p>
                )}

                <div className="flex items-center justify-between pt-1">
                  <div className="inline-flex items-center bg-[#FFF9FC] border border-[#FCE4EC] rounded-full p-0.5">
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(item.cartItemId, Math.max(1, item.quantity - 1))}
                      aria-label="Decrease quantity"
                      className="w-7 h-7 rounded-full hover:bg-[#FCE4EC] text-[#29232A] flex items-center justify-center"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-3 text-xs font-semibold font-mono tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQuantity(item.cartItemId, item.quantity + 1)}
                      aria-label="Increase quantity"
                      className="w-7 h-7 rounded-full hover:bg-[#FCE4EC] text-[#29232A] flex items-center justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span className="text-sm font-semibold text-[#29232A] tabular-nums font-mono">
                    {formatPhp(item.product.basePrice * item.quantity)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="p-6 bg-white border-t border-[#FCE4EC] space-y-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between text-[#89818A]">
                <span>Products Subtotal</span>
                <span className="font-semibold font-mono tabular-nums text-[#29232A]">
                  {formatPhp(subtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-[#89818A]">
                <span>Store Pickup ({pickupLocation})</span>
                <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                  FREE (₱0.00)
                </span>
              </div>
              <p className="text-[11px] text-[#89818A]">
                Delivery options &amp; GCash / MariBank online payment selectable at checkout.
              </p>
            </div>

            <button
              type="button"
              onClick={onProceedToCheckout}
              className="w-full py-3.5 px-6 rounded-full pink-btn-primary text-sm font-medium flex items-center justify-center gap-2"
            >
              <span>Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
