import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  ImagePlus,
  Loader2,
  Printer,
  ShoppingBag,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import { parseJsonResponse } from '../lib/firebase';
import { uploadWalkInFile } from '../lib/uploadFile';
import type { UploadedFileMeta } from '../types';

interface WalkInPrintModalProps {
  open: boolean;
  onClose: () => void;
  onSwitchToOrder?: () => void;
  businessName?: string;
  logoUrl?: string;
}

interface WalkInConfirmation {
  queueCode: string;
  customerName: string;
  files: UploadedFileMeta[];
  createdAt: string;
}

export function WalkInPrintModal({
  open,
  onClose,
  onSwitchToOrder,
  businessName = "JM's Layout and Printing Services",
  logoUrl = BUSINESS_LOGO_URL,
}: WalkInPrintModalProps) {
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

  if (!open) return null;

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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send your walk-in print.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendAnother = () => {
    setConfirmation(null);
    setCustomerName('');
    setFiles([]);
    setError('');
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
                  Just your name &amp; images — no account required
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

          {onSwitchToOrder && (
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
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {confirmation ? (
            <div className="text-center space-y-5 py-2">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-1">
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
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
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
                        JPG, PNG, WEBP, PDF · Up to 15MB each
                      </p>
                    </div>
                    <input
                      type="file"
                      multiple
                      disabled={uploading || submitting}
                      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.pdf"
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

              <button
                type="submit"
                disabled={uploading || submitting}
                className="pink-btn-primary w-full py-3.5 rounded-full text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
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
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
