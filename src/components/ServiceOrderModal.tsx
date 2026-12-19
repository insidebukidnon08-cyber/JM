import { useEffect, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  FileCheck2,
  FileText,
  Heart,
  Minus,
  Palette,
  Plus,
  Printer,
  Ruler,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import { authFetch, parseJsonResponse, signInWithGoogle } from '../lib/firebase';
import { formatPhp } from '../lib/firestoreStore';
import { getColorSwatchHex, getProductSpecOptions } from '../lib/pricing';
import type { PriceOption, Product, UploadedFileMeta } from '../types';

interface ServiceOrderModalProps {
  product: Product | null;
  user: User | null;
  isFavorite?: boolean;
  onToggleFavorite?: (productId: string) => void;
  onClose: () => void;
  onAddToCart: (params: {
    product: Product;
    quantity: number;
    specifications: string;
    uploadedFile?: UploadedFileMeta | null;
    uploadedFiles?: UploadedFileMeta[];
  }) => void;
}

export function ServiceOrderModal({
  product,
  user,
  isFavorite = false,
  onToggleFavorite,
  onClose,
  onAddToCart,
}: ServiceOrderModalProps) {
  const [quantity, setQuantity] = useState(1);
  const [selectedOptionId, setSelectedOptionId] = useState('');
  const [selectedPaperType, setSelectedPaperType] = useState('');
  const [selectedMaterial, setSelectedMaterial] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedThickness, setSelectedThickness] = useState('');
  const [selectedFinishing, setSelectedFinishing] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [specifications, setSpecifications] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileMeta[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (product) {
      const moq = Math.max(1, Math.floor(Number(product.minOrderQty || 1)));
      const specOpts = getProductSpecOptions(product);
      setQuantity(moq);
      setSelectedOptionId(product.priceOptions?.[0]?.id || '');
      setSelectedPaperType(specOpts.paperTypes[0] || '');
      setSelectedMaterial(specOpts.materials[0] || '');
      setSelectedSize(specOpts.sizes[0] || '');
      setSelectedThickness(specOpts.thicknessOptions[0] || '');
      setSelectedFinishing(specOpts.finishingOptions[0] || '');
      setSelectedColor(specOpts.colorOptions[0] || '');
      setSpecifications('');
      setUploadedFiles([]);
      setUploadError('');
      setImgFailed(false);
    }
  }, [product]);

  if (!product) return null;

  const minOrderQty = Math.max(1, Math.floor(Number(product.minOrderQty || 1)));
  const specOpts = getProductSpecOptions(product);

  const options = product.priceOptions || [];
  const selectedOption: PriceOption | undefined =
    options.find((opt) => opt.id === selectedOptionId) || options[0];

  const effectiveUnitPrice = selectedOption ? selectedOption.price : product.basePrice;
  const effectiveUnitLabel = selectedOption?.unitLabel || product.unitLabel;
  const lineTotal = effectiveUnitPrice * quantity;

  // Group priceOptions by `group` preserving insertion order
  const groupedOptions: Array<{ groupName: string; items: PriceOption[] }> = [];
  for (const opt of options) {
    const groupName = opt.group || 'Available Rates';
    let bucket = groupedOptions.find((g) => g.groupName === groupName);
    if (!bucket) {
      bucket = { groupName, items: [] };
      groupedOptions.push(bucket);
    }
    bucket.items.push(opt);
  }

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;
    setUploadError('');

    const remainingSlots = Math.max(0, 10 - uploadedFiles.length);
    if (remainingSlots <= 0) {
      setUploadError('You can attach up to 10 design files per item.');
      return;
    }

    if (!user) {
      try {
        await signInWithGoogle();
      } catch (err) {
        setUploadError(
          err instanceof Error
            ? err.message
            : 'Please sign in with Google to upload your design files.',
        );
        return;
      }
    }

    const toUpload = fileList.slice(0, remainingSlots);
    setUploading(true);
    try {
      const newlyUploaded: UploadedFileMeta[] = [];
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
        if (!resp.ok || !json) {
          throw new Error(json?.error || `Failed to upload ${file.name}`);
        }
        newlyUploaded.push({
          fileName: json.fileName,
          storedName: json.storedName,
          fileUrl: json.fileUrl,
          mimeType: json.mimeType,
          fileSize: json.fileSize,
        });
      }
      setUploadedFiles((prev) => [...prev, ...newlyUploaded].slice(0, 10));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload file(s).');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirm = () => {
    const finalProduct: Product = selectedOption
      ? {
          ...product,
          basePrice: selectedOption.price,
          unitLabel: selectedOption.unitLabel || product.unitLabel,
        }
      : product;

    const specParts: string[] = [];
    if (selectedOption) specParts.push(selectedOption.label);
    if (selectedPaperType) specParts.push(`Paper: ${selectedPaperType}`);
    if (selectedMaterial) specParts.push(`Material: ${selectedMaterial}`);
    if (selectedSize) specParts.push(`Size: ${selectedSize}`);
    if (selectedThickness) specParts.push(`Thickness: ${selectedThickness}`);
    if (selectedFinishing) specParts.push(`Finish: ${selectedFinishing}`);
    if (selectedColor) specParts.push(`Color: ${selectedColor}`);
    const cleanSpecs = specifications.trim();
    if (cleanSpecs) specParts.push(cleanSpecs);

    const combinedSpecs = specParts.join(' · ').slice(0, 500);
    const safeQty = Math.max(minOrderQty, Number(quantity) || minOrderQty);

    onAddToCart({
      product: finalProduct,
      quantity: safeQty,
      specifications: combinedSpecs,
      uploadedFile: uploadedFiles[0] || null,
      uploadedFiles,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#29232A]/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-service-title"
    >
      <div className="bg-[#FFF9FC] rounded-t-[28px] sm:rounded-[28px] max-w-2xl w-full overflow-hidden shadow-2xl animate-fade-slide-up max-h-[94vh] flex flex-col">
        {/* Scrollable Sheet Body */}
        <div className="flex-1 overflow-y-auto">
          {/* Top Full-Bleed Image with Floating Circular Glass Buttons */}
          <div className="relative h-52 sm:h-60 bg-[#FCE4EC]">
            {product.imageUrl && !imgFailed ? (
              <img
                src={product.imageUrl}
                alt={product.name}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-linear-to-br from-[#FCE4EC] to-[#F8A8C5]/40">
                <Printer className="w-10 h-10 text-[#F43F78] mb-2" />
                <span className="text-sm font-semibold text-[#29232A]">{product.name}</span>
              </div>
            )}
            <div className="absolute inset-0 bg-linear-to-b from-[#29232A]/35 via-transparent to-transparent" />

            <button
              type="button"
              onClick={onClose}
              aria-label="Close service details"
              className="absolute top-4 left-4 w-10 h-10 rounded-full bg-white/90 backdrop-blur-md text-[#29232A] flex items-center justify-center shadow-md hover:bg-white transition-transform active:scale-90"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            {onToggleFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(product.id)}
                aria-label="Toggle favorite"
                className="absolute top-4 right-4 w-10 h-10 rounded-full bg-[#29232A]/35 backdrop-blur-md border border-white/50 text-white flex items-center justify-center shadow-md transition-transform active:scale-90"
              >
                <Heart
                  className={`w-4 h-4 ${
                    isFavorite ? 'fill-[#F43F78] text-[#F43F78]' : 'text-white'
                  }`}
                />
              </button>
            )}
          </div>

          {/* Overlapping Rounded Sheet Container */}
          <div className="-mt-6 relative rounded-t-[28px] bg-[#FFF9FC] px-6 pt-3 pb-6 space-y-5">
            <div className="w-10 h-1.5 rounded-full bg-[#F8A8C5]/60 mx-auto" />

            <div>
              <h2
                id="modal-service-title"
                className="text-2xl font-semibold text-[#29232A] leading-tight"
              >
                {product.name}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#89818A] mt-1.5">
                <span className="inline-flex items-center gap-1 font-semibold text-[#29232A]">
                  <Star className="w-3.5 h-3.5 fill-[#F43F78] text-[#F43F78]" />
                  <span>4.9</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>{product.categoryName}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#F43F78] font-medium">Top Rated Print</span>
              </div>
            </div>

            {/* 3 Clean Metric Tiles */}
            <div className="grid grid-cols-3 gap-3">
              <div className="pink-card rounded-2xl p-3 text-center">
                <Clock className="w-4 h-4 text-[#F43F78] mx-auto mb-1" />
                <p className="text-xs font-semibold text-[#29232A]">
                  {product.turnaround || 'Same Day'}
                </p>
                <p className="text-[10px] text-[#89818A]">Turnaround</p>
              </div>
              <div className="pink-card rounded-2xl p-3 text-center">
                <Printer className="w-4 h-4 text-[#F43F78] mx-auto mb-1" />
                <p className="text-xs font-semibold text-[#29232A] font-mono tabular-nums">
                  {formatPhp(effectiveUnitPrice)}
                </p>
                <p className="text-[10px] text-[#89818A]">{effectiveUnitLabel}</p>
              </div>
              <div className="pink-card rounded-2xl p-3 text-center">
                <FileText className="w-4 h-4 text-[#F43F78] mx-auto mb-1" />
                <p className="text-xs font-semibold text-[#29232A]">PDF / PNG</p>
                <p className="text-[10px] text-[#89818A]">Ready Upload</p>
              </div>
            </div>

            {/* Pricelist Rate Selector (when service has size/type rates) */}
            {groupedOptions.length > 0 && (
              <div className="pink-card rounded-2xl p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#29232A]">
                    Select Size &amp; Print Rate
                  </p>
                  <span className="text-[11px] font-medium text-[#F43F78]">
                    {options.length} pricelist options
                  </span>
                </div>

                <div className="space-y-3">
                  {groupedOptions.map((grp) => (
                    <div key={grp.groupName} className="space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#89818A] uppercase tracking-wider">
                        {grp.groupName}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {grp.items.map((opt) => {
                          const isSelected = selectedOption?.id === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setSelectedOptionId(opt.id)}
                              className={`text-left px-3.5 py-2.5 rounded-xl border text-xs transition-all flex items-center justify-between gap-2 ${
                                isSelected
                                  ? 'bg-[#FCE4EC] border-[#F43F78] text-[#29232A] font-semibold shadow-2xs'
                                  : 'bg-[#FFF9FC] border-[#FCE4EC] text-[#29232A] hover:border-[#F8A8C5]'
                              }`}
                            >
                              <span className="truncate">{opt.label}</span>
                              <span className="font-mono font-semibold text-[#F43F78] shrink-0 tabular-nums">
                                {formatPhp(opt.price)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Important Formatting Note from Pricelist */}
            {product.importantNote && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Print Note: </span>
                  <span>{product.importantNote}</span>
                </div>
              </div>
            )}

            {/* Photo Size Guide (when applicable) */}
            {product.sizeGuide && product.sizeGuide.length > 0 && (
              <div className="rounded-2xl bg-white border border-[#FCE4EC] p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#29232A]">
                  <Ruler className="w-3.5 h-3.5 text-[#F43F78]" />
                  <span>Photo Size Reference Guide</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {product.sizeGuide.map((sz) => (
                    <span
                      key={sz}
                      className="px-2.5 py-1 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] text-[11px] font-mono text-[#29232A]"
                    >
                      {sz}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Studio Banner */}
            <div className="rounded-2xl bg-[#FCE4EC]/55 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={BUSINESS_LOGO_URL}
                  alt="JM's Print Studio"
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover border border-[#F8A8C5]"
                />
                <div>
                  <p className="text-xs font-semibold text-[#29232A]">
                    Printed by JM&apos;s Studio
                  </p>
                  <p className="text-[11px] text-[#89818A]">
                    Color calibrated · Quality checked before release
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-white text-[11px] font-medium text-[#F43F78] shadow-2xs">
                Verified
              </span>
            </div>

            <p className="text-xs sm:text-sm text-[#89818A] leading-relaxed">
              {product.description}
            </p>

            {/* What this service offers chips */}
            <div className="grid grid-cols-2 gap-2.5">
              {[
                'Vivid CMYK Output',
                'Free Pre-Print Check',
                'Pickup or Delivery',
                'GCash Verified',
              ].map((feat) => (
                <div
                  key={feat}
                  className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-white border border-[#FCE4EC] text-xs font-medium text-[#29232A]"
                >
                  <Check className="w-3.5 h-3.5 text-[#F43F78] shrink-0" />
                  <span>{feat}</span>
                </div>
              ))}
            </div>

            {/* Quantity Stepper */}
            <div className="pink-card rounded-2xl p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#29232A]">Order Quantity</p>
                <p className="text-xs text-[#89818A]">
                  {effectiveUnitLabel}
                  {minOrderQty > 1 && (
                    <span className="ml-1.5 inline-flex items-center px-2 py-0.5 rounded-full bg-[#FCE4EC] text-[#F43F78] text-[10px] font-semibold">
                      Min. {minOrderQty}
                    </span>
                  )}
                </p>
              </div>
              <div className="inline-flex items-center gap-2 bg-[#FFF9FC] border border-[#FCE4EC] rounded-full p-1">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(minOrderQty, q - 1))}
                  disabled={quantity <= minOrderQty}
                  aria-label="Decrease quantity"
                  className="w-9 h-9 rounded-full bg-white text-[#29232A] hover:bg-[#FCE4EC] disabled:opacity-40 flex items-center justify-center shadow-2xs transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  min={minOrderQty}
                  max={10000}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(minOrderQty, Number(e.target.value) || minOrderQty))}
                  className="w-14 text-center text-sm font-semibold font-mono tabular-nums text-[#29232A] bg-transparent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(10000, q + 1))}
                  aria-label="Increase quantity"
                  className="w-9 h-9 rounded-full bg-white text-[#29232A] hover:bg-[#FCE4EC] flex items-center justify-center shadow-2xs transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Structured Printing Specifications */}
            {(specOpts.paperTypes.length > 0 ||
              specOpts.materials.length > 0 ||
              specOpts.sizes.length > 0 ||
              specOpts.thicknessOptions.length > 0 ||
              specOpts.finishingOptions.length > 0) && (
              <div className="pink-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#F43F78]" />
                  <p className="text-sm font-semibold text-[#29232A]">Printing Specifications</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {specOpts.paperTypes.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#89818A] mb-1">
                        Paper Type
                      </label>
                      <select
                        value={selectedPaperType}
                        onChange={(e) => setSelectedPaperType(e.target.value)}
                        className="w-full rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2 text-xs text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                      >
                        {specOpts.paperTypes.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {specOpts.materials.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#89818A] mb-1">
                        Material
                      </label>
                      <select
                        value={selectedMaterial}
                        onChange={(e) => setSelectedMaterial(e.target.value)}
                        className="w-full rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2 text-xs text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                      >
                        {specOpts.materials.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {specOpts.sizes.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#89818A] mb-1">
                        Size
                      </label>
                      <select
                        value={selectedSize}
                        onChange={(e) => setSelectedSize(e.target.value)}
                        className="w-full rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2 text-xs text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                      >
                        {specOpts.sizes.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {specOpts.thicknessOptions.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#89818A] mb-1">
                        Thickness / GSM
                      </label>
                      <select
                        value={selectedThickness}
                        onChange={(e) => setSelectedThickness(e.target.value)}
                        className="w-full rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] px-3 py-2 text-xs text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                      >
                        {specOpts.thicknessOptions.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {specOpts.finishingOptions.length > 0 && (
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-[#89818A] mb-1">
                        Finishing Option
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {specOpts.finishingOptions.map((opt) => {
                          const active = selectedFinishing === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setSelectedFinishing(opt)}
                              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                                active
                                  ? 'bg-[#FCE4EC] border-[#F43F78] text-[#F43F78]'
                                  : 'bg-[#FFF9FC] border-[#FCE4EC] text-[#29232A] hover:border-[#F8A8C5]'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Color Selection */}
            {specOpts.colorOptions.length > 0 && (
              <div className="pink-card rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Palette className="w-4 h-4 text-[#F43F78]" />
                    <p className="text-sm font-semibold text-[#29232A]">Color Selection</p>
                  </div>
                  <span className="text-[11px] font-medium text-[#F43F78]">{selectedColor}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {specOpts.colorOptions.map((color) => {
                    const active = selectedColor === color;
                    const hex = getColorSwatchHex(color);
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setSelectedColor(color)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                          active
                            ? 'bg-[#FCE4EC] border-[#F43F78] text-[#29232A] font-semibold'
                            : 'bg-[#FFF9FC] border-[#FCE4EC] text-[#29232A] hover:border-[#F8A8C5]'
                        }`}
                      >
                        {hex && (
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-[#29232A]/20 shrink-0"
                            style={{ backgroundColor: hex }}
                            aria-hidden="true"
                          />
                        )}
                        <span>{color}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Additional Printing Notes */}
            <div>
              <label
                htmlFor="service-specs"
                className="block text-xs font-semibold text-[#29232A] mb-1.5"
              >
                Additional Instructions / Custom Text
              </label>
              <textarea
                id="service-specs"
                rows={2}
                value={specifications}
                onChange={(e) => setSpecifications(e.target.value)}
                placeholder={
                  product.specHint ||
                  'Add layout notes, names, dates, or special cutting instructions...'
                }
                className="w-full rounded-2xl bg-white border border-[#FCE4EC] px-4 py-3 text-sm text-[#29232A] placeholder:text-[#89818A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
              />
            </div>

            {/* Multiple Design Uploads */}
            <div>
              <label className="block text-xs font-semibold text-[#29232A] mb-1">
                Upload Design Files{' '}
                <span className="font-normal text-[#89818A]">
                  (Optional · Up to 10 JPG, PNG, PDF files)
                </span>
              </label>
              <p className="text-[11px] text-[#89818A] mb-2">
                Select one or multiple JPG, PNG, PDF, WEBP, SVG, AI, PSD, DOC, DOCX files (up to 15MB each).
              </p>

              {uploadedFiles.length > 0 && (
                <div className="space-y-2 mb-2.5">
                  {uploadedFiles.map((file, idx) => (
                    <div
                      key={`${file.storedName}-${idx}`}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-[#F8A8C5] bg-[#FCE4EC]/40"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileCheck2 className="w-4 h-4 text-[#F43F78] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#29232A] truncate">
                            {file.fileName}
                          </p>
                          <p className="text-[10px] text-[#89818A] tabular-nums">
                            {(file.fileSize / 1024).toFixed(1)} KB · Uploaded
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setUploadedFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove ${file.fileName}`}
                        className="p-1.5 rounded-full bg-white text-[#F43F78] hover:bg-[#FCE4EC]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {uploadedFiles.length < 10 && (
                <label className="flex flex-col items-center justify-center gap-1.5 border border-dashed border-[#F8A8C5] bg-white rounded-2xl p-4 cursor-pointer hover:bg-[#FCE4EC]/30 transition-colors">
                  <Upload className="w-5 h-5 text-[#F43F78]" />
                  <span className="text-xs font-semibold text-[#29232A]">
                    {uploading
                      ? 'Uploading securely...'
                      : uploadedFiles.length > 0
                        ? `Add more files (${uploadedFiles.length}/10 attached)`
                        : 'Tap to upload design file(s) — JPG, PNG, PDF'}
                  </span>
                  {!user && (
                    <span className="text-[11px] text-[#89818A]">
                      Quick Google Sign-In required before upload
                    </span>
                  )}
                  <input
                    type="file"
                    multiple
                    disabled={uploading}
                    accept=".jpg,.jpeg,.png,.webp,.pdf,.svg,.ai,.psd,.doc,.docx"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              )}
              {uploadError && (
                <p className="mt-2 text-xs font-medium text-red-600">{uploadError}</p>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Bottom Purchase Bar */}
        <div className="px-6 py-4 bg-white border-t border-[#FCE4EC] flex items-center justify-between gap-4">
          <div>
            <p className="text-xl font-semibold text-[#29232A] font-mono tabular-nums">
              {formatPhp(lineTotal)}
            </p>
            <p className="text-[11px] text-[#89818A] inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-[#F43F78]" />
              <span>Instant GCash Checkout</span>
            </p>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={handleConfirm}
            className="pink-btn-primary px-7 py-3 rounded-full text-sm font-medium disabled:opacity-50 whitespace-nowrap"
          >
            Add to Cart
          </button>
        </div>
      </div>
    </div>
  );
}
