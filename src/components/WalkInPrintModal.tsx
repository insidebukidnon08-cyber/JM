import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  ImagePlus,
  Loader2,
  Printer,
  Search,
  ShoppingBag,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import { parseJsonResponse } from '../lib/firebase';
import { formatPhp } from '../lib/firestoreStore';
import { uploadWalkInFile } from '../lib/uploadFile';
import type { Category, Product, UploadedFileMeta } from '../types';

interface WalkInPrintModalProps {
  open: boolean;
  onClose: () => void;
  onSwitchToOrder?: () => void;
  businessName?: string;
  logoUrl?: string;
  products: Product[];
  categories: Category[];
}

interface WalkInConfirmation {
  queueCode: string;
  customerName: string;
  services?: string[];
  files: UploadedFileMeta[];
  createdAt: string;
}

export function WalkInPrintModal({
  open,
  onClose,
  onSwitchToOrder,
  businessName = "JM's Layout and Printing Services",
  logoUrl = BUSINESS_LOGO_URL,
  products,
  categories,
}: WalkInPrintModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [files, setFiles] = useState<UploadedFileMeta[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState<WalkInConfirmation | null>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products],
  );

  const visibleCategories = useMemo(() => {
    const usedIds = new Set(activeProducts.map((p) => p.categoryId));
    return categories.filter((c) => c.active !== false && usedIds.has(c.id));
  }, [categories, activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCategoryId !== 'ALL' && p.categoryId !== selectedCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.categoryName || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });
  }, [activeProducts, selectedCategoryId, searchQuery]);

  if (!open) return null;

  const toggleService = (serviceName: string) => {
    setError('');
    setSelectedServices((prev) => {
      if (prev.includes(serviceName)) {
        return prev.filter((name) => name !== serviceName);
      }
      if (prev.length >= 10) {
        setError('You can select up to 10 services per walk-in request.');
        return prev;
      }
      return [...prev, serviceName];
    });
  };

  const handleContinueToUpload = () => {
    setError('');
    if (selectedServices.length === 0) {
      setError('Please choose at least one service first.');
      return;
    }
    setStep(2);
  };

  const handleSelectFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const selected = Array.from(input.files || []);
    if (selected.length === 0) return;
    setError('');

    const remaining = Math.max(0, 10 - files.length);
    if (remaining <= 0) {
      input.value = '';
      setError('You can attach up to 10 images or PDF files.');
      return;
    }

    const toUpload = selected.slice(0, remaining);
    setUploading(true);
    try {
      const uploadedList: UploadedFileMeta[] = [];
      for (const file of toUpload) {
        const meta = await uploadWalkInFile(file);
        uploadedList.push(meta);
      }
      setFiles((prev) => [...prev, ...uploadedList].slice(0, 10));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach file. Please try again.');
    } finally {
      input.value = '';
      setUploading(false);
    }
  };

  const handleRemoveFile = (idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (selectedServices.length === 0) {
      setStep(1);
      setError('Please choose at least one service first.');
      return;
    }
    const cleanName = customerName.trim();
    if (!cleanName) {
      setError('Please enter your name.');
      return;
    }
    if (files.length === 0) {
      setError('Please attach at least one image or PDF file.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/walk-in/submit', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: cleanName,
          services: selectedServices,
          files,
        }),
      });
      const json = await parseJsonResponse<{
        error?: string;
        submission?: WalkInConfirmation;
      }>(resp, 'Unable to send your walk-in print right now.');
      if (!resp.ok || !json?.submission) {
        throw new Error(json?.error || 'Unable to send your walk-in print right now.');
      }
      setConfirmation(json.submission);
      setCustomerName('');
      setFiles([]);
      setSelectedServices([]);
      setStep(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send your walk-in print.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendAnother = () => {
    setConfirmation(null);
    setSelectedServices([]);
    setSelectedCategoryId('ALL');
    setSearchQuery('');
    setCustomerName('');
    setFiles([]);
    setError('');
    setStep(1);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#29232A]/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="walkin-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#FFF9FC] rounded-t-[28px] sm:rounded-[28px] max-w-lg w-full shadow-2xl overflow-hidden animate-fade-slide-up max-h-[94vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-white border-b border-[#FCE4EC] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={logoUrl}
                alt={businessName}
                className="w-10 h-10 rounded-full object-cover border-2 border-[#F8A8C5] shrink-0"
              />
              <div className="min-w-0">
                <h2 id="walkin-modal-title" className="text-lg font-semibold text-[#29232A] truncate">
                  Walk-In Quick Print
                </h2>
                <p className="text-[11px] text-[#89818A] truncate">
                  {confirmation
                    ? 'Sent to our counter queue'
                    : step === 1
                      ? 'Step 1 of 2 · Choose your service(s) first'
                      : 'Step 2 of 2 · Enter your name & attach files'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close walk-in print"
              className="w-9 h-9 rounded-full bg-[#FCE4EC]/50 text-[#29232A] hover:bg-[#FCE4EC] flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {onSwitchToOrder && !confirmation && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-[#FCE4EC]/60 border border-[#FCE4EC]">
              <button
                type="button"
                className="inline-flex items-center justify-center gap-1.5 py-2 rounded-full bg-[#F43F78] text-white text-xs font-semibold shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>WALK IN</span>
              </button>
              <button
                type="button"
                onClick={onSwitchToOrder}
                className="inline-flex items-center justify-center gap-1.5 py-2 rounded-full text-[#5E5660] hover:text-[#29232A] text-xs font-semibold transition-colors"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>ORDER</span>
              </button>
            </div>
          )}

          {/* Progress Step Bar */}
          {!confirmation && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep(1);
                }}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-semibold border ${
                  step === 1
                    ? 'bg-[#FCE4EC] border-[#F8A8C5] text-[#F43F78]'
                    : 'bg-white border-[#FCE4EC] text-emerald-700'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                    step === 1 ? 'bg-[#F43F78] text-white' : 'bg-emerald-600 text-white'
                  }`}
                >
                  {step === 1 ? '1' : <Check className="w-2.5 h-2.5" />}
                </span>
                <span className="truncate">
                  {selectedServices.length > 0
                    ? `Services (${selectedServices.length})`
                    : 'Choose Service'}
                </span>
              </button>

              <button
                type="button"
                disabled={selectedServices.length === 0}
                onClick={() => handleContinueToUpload()}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-semibold border disabled:opacity-50 ${
                  step === 2
                    ? 'bg-[#FCE4EC] border-[#F8A8C5] text-[#F43F78]'
                    : 'bg-white border-[#FCE4EC] text-[#89818A]'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                    step === 2 ? 'bg-[#F43F78] text-white' : 'bg-[#FCE4EC] text-[#89818A]'
                  }`}
                >
                  2
                </span>
                <span className="truncate">Name &amp; Images</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        {confirmation ? (
          <div className="p-6 overflow-y-auto flex-1">
            <div className="text-center space-y-5 py-2">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Sent to Counter
                </p>
                <h3 className="text-2xl font-bold text-[#29232A] font-mono">
                  {confirmation.queueCode}
                </h3>
                <p className="text-sm text-[#5E5660]">
                  Thank you, <strong className="text-[#29232A]">{confirmation.customerName}</strong>! Show this number at the counter so our staff can print your files right away.
                </p>
              </div>

              {confirmation.services && confirmation.services.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5">
                  {confirmation.services.map((serviceName) => (
                    <span
                      key={serviceName}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FCE4EC] text-[#F43F78] text-[11px] font-semibold"
                    >
                      <Printer className="w-3 h-3" />
                      {serviceName}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                {confirmation.files.map((f, i) => (
                  <div
                    key={`${f.storedName}-${i}`}
                    className="rounded-xl overflow-hidden border border-[#FCE4EC] bg-white aspect-square flex flex-col items-center justify-center p-1"
                  >
                    {f.mimeType?.startsWith('image/') ? (
                      <img
                        src={f.fileUrl}
                        alt={f.fileName}
                        className="w-full h-full object-cover rounded-lg"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-center px-1">
                        <FileText className="w-6 h-6 text-[#F43F78] mb-1" />
                        <span className="text-[10px] text-[#5E5660] line-clamp-2">{f.fileName}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleSendAnother}
                  className="py-3 rounded-full border border-[#F8A8C5] bg-white text-xs font-semibold text-[#F43F78] hover:bg-[#FCE4EC]/40"
                >
                  Send Another
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="pink-btn-primary py-3 rounded-full text-xs font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        ) : step === 1 ? (
          <>
            <div className="p-5 overflow-y-auto flex-1 space-y-3.5 animate-fade-slide-up">
              <div className="relative">
                <Search className="w-4 h-4 text-[#89818A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search printing services..."
                  className="w-full rounded-full bg-white border border-[#FCE4EC] pl-10 pr-4 py-2.5 text-sm text-[#29232A] placeholder:text-[#89818A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]/30"
                />
              </div>

              {visibleCategories.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId('ALL')}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border ${
                      selectedCategoryId === 'ALL'
                        ? 'bg-[#F43F78] border-[#F43F78] text-white'
                        : 'bg-white border-[#FCE4EC] text-[#5E5660]'
                    }`}
                  >
                    All Services
                  </button>
                  {visibleCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategoryId(cat.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border ${
                        selectedCategoryId === cat.id
                          ? 'bg-[#F43F78] border-[#F43F78] text-white'
                          : 'bg-white border-[#FCE4EC] text-[#5E5660]'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              )}

              {filteredProducts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#F8A8C5] bg-white p-6 text-center text-xs text-[#7B6D78]">
                  No services match &ldquo;{searchQuery}&rdquo;. Try another keyword.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredProducts.map((product) => {
                    const isSelected = selectedServices.includes(product.name);
                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => toggleService(product.name)}
                        aria-pressed={isSelected}
                        className={`text-left p-2.5 rounded-2xl border flex items-center gap-3 ${
                          isSelected
                            ? 'bg-[#FCE4EC]/70 border-[#F43F78] ring-2 ring-[#F43F78]/20'
                            : 'bg-white border-[#FCE4EC] hover:border-[#F8A8C5]'
                        }`}
                      >
                        <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#FCE4EC]/60 border border-[#FCE4EC] shrink-0 flex items-center justify-center">
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt={product.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Printer className="w-5 h-5 text-[#F43F78]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[#29232A] line-clamp-2 leading-snug">
                            {product.name}
                          </p>
                          <p className="text-[11px] text-[#89818A] truncate mt-0.5">
                            {formatPhp(product.basePrice)} · {product.unitLabel}
                          </p>
                        </div>
                        <span
                          className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-[#F43F78] border-[#F43F78] text-white'
                              : 'bg-white border-[#F8A8C5] text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            {/* Sticky Footer for Step 1 */}
            <div className="px-5 py-4 bg-white border-t border-[#FCE4EC] space-y-2.5">
              {selectedServices.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-16 overflow-y-auto">
                  {selectedServices.map((name) => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FCE4EC] text-[#F43F78] text-[11px] font-semibold"
                    >
                      <span className="truncate max-w-[180px]">{name}</span>
                      <button
                        type="button"
                        onClick={() => toggleService(name)}
                        aria-label={`Remove ${name}`}
                        className="hover:text-[#BE185D]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <button
                type="button"
                disabled={selectedServices.length === 0}
                onClick={handleContinueToUpload}
                className="pink-btn-primary w-full py-3 rounded-full text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-45"
              >
                <span>
                  {selectedServices.length === 0
                    ? 'Select a service to continue'
                    : `Continue (${selectedServices.length} selected)`}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
            <div className="p-6 overflow-y-auto flex-1 space-y-5 animate-fade-slide-up">
              {/* Chosen Services Summary */}
              <div className="rounded-2xl bg-white border border-[#FCE4EC] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F43F78]">
                    Selected Service{selectedServices.length > 1 ? 's' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setStep(1);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5E5660] hover:text-[#F43F78]"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    Change
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedServices.map((name) => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FCE4EC] text-[#F43F78] text-xs font-semibold"
                    >
                      <Printer className="w-3 h-3 shrink-0" />
                      <span>{name}</span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Field 1: Name ONLY */}
              <div>
                <label
                  htmlFor="walkin-name-input"
                  className="block text-xs font-semibold text-[#29232A] mb-1.5"
                >
                  Your Name *
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#89818A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="walkin-name-input"
                    type="text"
                    required
                    maxLength={100}
                    autoFocus
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full rounded-2xl bg-white border border-[#FCE4EC] pl-11 pr-4 py-3 text-sm text-[#29232A] placeholder:text-[#89818A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
              </div>

              {/* Field 2: Images / Files ONLY */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-[#29232A]">
                    Images / Files *
                  </label>
                  <span className="text-[11px] text-[#89818A]">{files.length}/10 attached</span>
                </div>

                {files.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {files.map((file, idx) => (
                      <div
                        key={`${file.storedName}-${idx}`}
                        className="relative group rounded-2xl overflow-hidden border border-[#F8A8C5] bg-white aspect-square flex items-center justify-center"
                      >
                        {file.mimeType?.startsWith('image/') ? (
                          <img
                            src={file.fileUrl}
                            alt={file.fileName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="p-2 text-center flex flex-col items-center justify-center">
                            <FileText className="w-6 h-6 text-[#F43F78] mb-1" />
                            <span className="text-[10px] text-[#29232A] line-clamp-2 break-all">
                              {file.fileName}
                            </span>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(idx)}
                          aria-label={`Remove ${file.fileName}`}
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-[#29232A]/75 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {files.length < 10 && (
                  <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[#F8A8C5] bg-white rounded-[22px] p-6 cursor-pointer hover:bg-[#FCE4EC]/30 transition-colors text-center">
                    {uploading ? (
                      <Loader2 className="w-7 h-7 text-[#F43F78] animate-spin" />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center">
                        <ImagePlus className="w-6 h-6" />
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-semibold text-[#29232A]">
                        {uploading
                          ? 'Uploading images...'
                          : files.length > 0
                            ? 'Add more images or PDFs'
                            : 'Tap to attach images or PDFs'}
                      </p>
                      <p className="text-[11px] text-[#89818A] mt-0.5">
                        Images (JPG, PNG, WEBP, HEIC, GIF) &amp; PDF · Up to 15MB each
                      </p>
                    </div>
                    <input
                      type="file"
                      multiple
                      disabled={uploading || submitting}
                      accept="image/*,.jpg,.jpeg,.jfif,.png,.webp,.gif,.heic,.heif,.pdf"
                      onChange={handleSelectFiles}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-white border-t border-[#FCE4EC] flex items-center gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setError('');
                  setStep(1);
                }}
                className="px-4 py-3 rounded-full border border-[#FCE4EC] bg-white text-xs font-semibold text-[#5E5660] hover:text-[#29232A] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
              <button
                type="submit"
                disabled={uploading || submitting}
                className="pink-btn-primary flex-1 py-3 rounded-full text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sending to Counter...</span>
                  </>
                ) : (
                  <>
                    <Printer className="w-4 h-4" />
                    <span>Send Walk-In Print</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
