import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Maximize2,
  Minimize2,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { authFetch, parseJsonResponse } from '../lib/firebase';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';
import type { BusinessSettings } from '../types';

interface WalkInSubmission {
  id: string;
  queueCode: string;
  customerName: string;
  services?: string[];
  files: Array<{
    fileName: string;
    storedName: string;
    fileUrl: string;
    mimeType: string;
    fileSize: number;
  }>;
  status: 'WAITING' | 'PRINTING' | 'DONE' | 'CANCELLED';
  createdAt: string;
}

const WALK_IN_QR_IMAGE_URL = '/assets/aistudio/QR-Print-cloud_57b07eff.png';
const STORAGE_KEY = 'jms_walkin_qr_poster_v1';

interface WalkInQrPosterConfig {
  headline: string;
  subtitle: string;
  step1: string;
  step2: string;
  step3: string;
  footerNote: string;
}

const DEFAULT_CONFIG: WalkInQrPosterConfig = {
  headline: 'Scan to Print Instantly',
  subtitle: 'Fast Walk-In Cloud Printing — Send your file straight from your phone.',
  step1: 'Open your phone camera and scan this QR code.',
  step2: 'Select and upload your document or photo file.',
  step3: 'Confirm your print copies with our staff at the counter.',
  footerNote: 'Ask our staff for assistance or free counter Wi-Fi if needed.',
};

interface WalkInQrTabProps {
  settings: BusinessSettings;
  onActionMsg: (msg: string) => void;
  onActionError: (msg: string) => void;
}

function loadSavedConfig(): WalkInQrPosterConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<WalkInQrPosterConfig>;
    return {
      headline: String(parsed.headline || DEFAULT_CONFIG.headline).slice(0, 80),
      subtitle: String(parsed.subtitle || DEFAULT_CONFIG.subtitle).slice(0, 160),
      step1: String(parsed.step1 || DEFAULT_CONFIG.step1).slice(0, 120),
      step2: String(parsed.step2 || DEFAULT_CONFIG.step2).slice(0, 120),
      step3: String(parsed.step3 || DEFAULT_CONFIG.step3).slice(0, 120),
      footerNote: String(parsed.footerNote ?? DEFAULT_CONFIG.footerNote).slice(0, 160),
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const words = text.split(/\s+/).filter(Boolean);
  let line = '';
  let currentY = y;
  for (let i = 0; i < words.length; i += 1) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      line = words[i];
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

export function WalkInQrTab({ settings, onActionMsg, onActionError }: WalkInQrTabProps) {
  const [config, setConfig] = useState<WalkInQrPosterConfig>(() => loadSavedConfig());
  const [fullscreen, setFullscreen] = useState(false);
  const [downloadingPoster, setDownloadingPoster] = useState(false);
  const [submissions, setSubmissions] = useState<WalkInSubmission[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadWalkInQueue = useCallback(async () => {
    setLoadingQueue(true);
    try {
      const resp = await authFetch('/api/admin/walk-in');
      const json = await parseJsonResponse<{ submissions?: WalkInSubmission[]; error?: string }>(
        resp,
        'Unable to load walk-in queue.',
      );
      if (resp.ok && json?.submissions) {
        setSubmissions(json.submissions);
      }
    } catch {
      // silently ignore background fetch error when not verified
    } finally {
      setLoadingQueue(false);
    }
  }, []);

  useEffect(() => {
    void loadWalkInQueue();
  }, [loadWalkInQueue]);

  const handleUpdateWalkInStatus = async (
    id: string,
    status: WalkInSubmission['status'],
  ) => {
    setBusyId(id);
    try {
      const resp = await authFetch(`/api/admin/walk-in/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!resp.ok) {
        throw new Error('Failed to update walk-in status.');
      }
      setSubmissions((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)));
      onActionMsg(`Walk-in marked as ${status}.`);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteWalkIn = async (id: string) => {
    setBusyId(id);
    try {
      const resp = await authFetch(`/api/admin/walk-in/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!resp.ok) {
        throw new Error('Failed to delete walk-in entry.');
      }
      setSubmissions((prev) => prev.filter((s) => s.id !== id));
      onActionMsg('Walk-in entry removed.');
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to remove entry.');
    } finally {
      setBusyId(null);
    }
  };

  const businessName = settings.businessName || "JM's Layout and Printing Services";
  const logoUrl = settings.logoUrl || BUSINESS_LOGO_URL;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const handleReset = () => {
    setConfig(DEFAULT_CONFIG);
    onActionMsg('Walk-in QR poster text reset to default.');
  };

  const handleDownloadQrOnly = () => {
    const link = document.createElement('a');
    link.href = WALK_IN_QR_IMAGE_URL;
    link.download = 'jms-walk-in-qr-print.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    onActionMsg('Downloaded QR code image.');
  };

  const handleDownloadPoster = async () => {
    setDownloadingPoster(true);
    try {
      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Could not load QR image for poster export.'));
        img.src = WALK_IN_QR_IMAGE_URL;
      });

      const W = 1240;
      const H = 1754;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is unavailable in this browser.');

      // Background
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#FFF5F8');
      bg.addColorStop(0.5, '#FFFFFF');
      bg.addColorStop(1, '#FCE4EC');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Outer rounded border
      ctx.strokeStyle = '#F9A8D4';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(48, 48, W - 96, H - 96, 48);
      ctx.stroke();

      // Top bar accent
      const headerGrad = ctx.createLinearGradient(48, 48, W - 48, 260);
      headerGrad.addColorStop(0, '#F43F78');
      headerGrad.addColorStop(1, '#FB7185');
      ctx.fillStyle = headerGrad;
      ctx.beginPath();
      ctx.roundRect(48, 48, W - 96, 200, [48, 48, 0, 0]);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '700 26px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WALK-IN FAST CLOUD PRINT', W / 2, 126);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 44px system-ui, -apple-system, sans-serif';
      wrapCanvasText(ctx, businessName, W / 2, 190, W - 180, 52);

      // Headline & subtitle
      ctx.fillStyle = '#29232A';
      ctx.font = '800 64px system-ui, -apple-system, sans-serif';
      let nextY = wrapCanvasText(ctx, config.headline, W / 2, 355, W - 180, 74);

      ctx.fillStyle = '#6E606B';
      ctx.font = '500 32px system-ui, -apple-system, sans-serif';
      nextY = wrapCanvasText(ctx, config.subtitle, W / 2, nextY + 12, W - 220, 42);

      // Crisp white quiet-zone QR box
      const qrBoxSize = 720;
      const qrBoxX = (W - qrBoxSize) / 2;
      const qrBoxY = Math.max(nextY + 34, 495);
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(41, 35, 42, 0.10)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      ctx.beginPath();
      ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 36);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      ctx.strokeStyle = '#FCE4EC';
      ctx.lineWidth = 4;
      ctx.stroke();

      const pad = 42;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(qrImg, qrBoxX + pad, qrBoxY + pad, qrBoxSize - pad * 2, qrBoxSize - pad * 2);
      ctx.imageSmoothingEnabled = true;

      // 3 Steps
      const steps = [config.step1, config.step2, config.step3];
      let stepY = qrBoxY + qrBoxSize + 86;
      ctx.textAlign = 'left';
      steps.forEach((stepText, idx) => {
        ctx.fillStyle = '#F43F78';
        ctx.beginPath();
        ctx.arc(170, stepY - 12, 28, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 28px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(idx + 1), 170, stepY - 2);

        ctx.fillStyle = '#29232A';
        ctx.font = '600 30px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'left';
        stepY = wrapCanvasText(ctx, stepText, 224, stepY - 2, W - 360, 40) + 34;
      });

      // Footer note
      ctx.textAlign = 'center';
      ctx.fillStyle = '#7B6D78';
      ctx.font = '500 24px system-ui, -apple-system, sans-serif';
      wrapCanvasText(ctx, config.footerNote, W / 2, H - 150, W - 200, 34);

      if (settings.contactNumber) {
        ctx.fillStyle = '#F43F78';
        ctx.font = '700 26px system-ui, -apple-system, sans-serif';
        ctx.fillText(settings.contactNumber, W / 2, H - 96);
      }

      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = 'jms-walk-in-print-poster.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
      onActionMsg('Downloaded printable walk-in QR poster (PNG).');
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to export poster image.');
    } finally {
      setDownloadingPoster(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Walk-In Submissions Queue (Name & Images only) */}
      <div className="pink-card rounded-[24px] p-5 sm:p-6 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
              Live Counter Queue
            </p>
            <h3 className="text-lg font-semibold text-[#29232A]">
              Walk-In Prints ({submissions.filter((s) => s.status !== 'DONE' && s.status !== 'CANCELLED').length} active)
            </h3>
            <p className="text-xs text-[#6E606B]">
              Customers who choose <strong>WALK IN</strong> pick their service(s) first, then send their name and images here.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingQueue}
            onClick={() => void loadWalkInQueue()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#FCE4EC] bg-white hover:bg-[#FFF5F8] text-xs font-semibold text-[#29232A] disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingQueue ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {submissions.length === 0 ? (
          <div className="rounded-2xl bg-[#FFF9FC] border border-dashed border-[#F8A8C5] p-6 text-center text-xs text-[#7B6D78]">
            {loadingQueue
              ? 'Loading walk-in prints...'
              : 'No walk-in submissions yet. When a customer picks WALK IN and attaches images, they will appear right here.'}
          </div>
        ) : (
          <div className="space-y-3">
            {submissions.map((item) => {
              const badgeCls =
                item.status === 'DONE'
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                  : item.status === 'PRINTING'
                    ? 'bg-sky-100 text-sky-800 border-sky-200'
                    : item.status === 'CANCELLED'
                      ? 'bg-gray-100 text-gray-600 border-gray-200'
                      : 'bg-amber-100 text-amber-800 border-amber-200';
              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-white border border-[#FCE4EC] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#FCE4EC] text-[#F43F78]">
                        {item.queueCode}
                      </span>
                      <span className="text-sm font-semibold text-[#29232A]">
                        {item.customerName}
                      </span>
                      <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badgeCls}`}>
                        {item.status}
                      </span>
                      <span className="text-[11px] text-[#89818A]">
                        {new Date(item.createdAt).toLocaleString('en-PH', {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.status !== 'PRINTING' && item.status !== 'DONE' && (
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleUpdateWalkInStatus(item.id, 'PRINTING')}
                          className="px-3 py-1 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold disabled:opacity-50"
                        >
                          Mark Printing
                        </button>
                      )}
                      {item.status !== 'DONE' && (
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleUpdateWalkInStatus(item.id, 'DONE')}
                          className="px-3 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-50"
                        >
                          Done
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleDeleteWalkIn(item.id)}
                        aria-label={`Delete ${item.queueCode}`}
                        className="p-1.5 rounded-full border border-[#FCE4EC] text-[#89818A] hover:text-red-600 hover:border-red-200 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {item.services && item.services.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.services.map((serviceName) => (
                        <span
                          key={serviceName}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFF5F8] border border-[#F8A8C5] text-[#F43F78] text-[11px] font-semibold"
                        >
                          <Printer className="w-3 h-3 shrink-0" />
                          <span>{serviceName}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2.5">
                    {item.files.map((f, idx) => (
                      <a
                        key={`${f.storedName}-${idx}`}
                        href={f.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex items-center gap-2 p-1.5 pr-3 rounded-xl border border-[#FCE4EC] bg-[#FFF9FC] hover:border-[#F43F78] transition-colors"
                      >
                        {f.mimeType?.startsWith('image/') ? (
                          <img
                            src={f.fileUrl}
                            alt={f.fileName}
                            className="w-11 h-11 rounded-lg object-cover border border-[#FCE4EC]"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-lg bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center">
                            <FileText className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0 max-w-[160px]">
                          <p className="text-xs font-medium text-[#29232A] truncate">
                            {f.fileName}
                          </p>
                          <p className="text-[10px] text-[#F43F78] inline-flex items-center gap-1">
                            <span>Open / Print</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </p>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Header Controls (hidden on print) */}
      <div className="pink-card rounded-[24px] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
            <QrCode className="w-4 h-4" />
            Walk-In Express Counter
          </div>
          <h2 className="text-xl font-semibold text-[#29232A]">Walk-In QR Print</h2>
          <p className="text-sm text-[#6E606B] max-w-2xl">
            Show this QR code to walk-in customers so they can scan with their phone camera and send files to print right away.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#F43F78] hover:bg-[#E11D62] text-white text-xs font-semibold shadow-sm"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Open Fullscreen Display
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#29232A] hover:bg-[#3B333C] text-white text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Counter Stand
          </button>
          <button
            type="button"
            disabled={downloadingPoster}
            onClick={() => void handleDownloadPoster()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-[#FCE4EC] bg-white hover:bg-[#FFF5F8] text-xs font-medium text-[#29232A] disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-[#F43F78]" />
            {downloadingPoster ? 'Generating...' : 'Download Poster'}
          </button>
          <button
            type="button"
            onClick={handleDownloadQrOnly}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-[#FCE4EC] bg-white hover:bg-[#FFF5F8] text-xs font-medium text-[#29232A]"
          >
            <Download className="w-3.5 h-3.5" />
            QR Only
          </button>
        </div>
      </div>

      {/* Main Split: Printable Poster Preview + Customizer */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Printable Poster Card */}
        <div className="lg:col-span-7 print:col-span-12">
          <div className="bg-white rounded-[32px] border-2 border-[#FCE4EC] shadow-[0_20px_50px_-24px_rgba(244,63,120,0.3)] overflow-hidden print:shadow-none print:border-[#F9A8D4] print:max-w-[680px] print:mx-auto">
            {/* Pink Top Banner */}
            <div className="bg-linear-to-r from-[#F43F78] to-[#FB7185] px-6 py-5 text-white text-center">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] opacity-95">
                <Sparkles className="w-3.5 h-3.5" />
                Walk-In Fast Cloud Print
              </div>
              <div className="mt-2 flex items-center justify-center gap-2.5">
                <img
                  src={logoUrl}
                  alt={businessName}
                  className="w-9 h-9 rounded-full object-cover bg-white p-0.5 shadow-sm"
                />
                <h3 className="text-lg sm:text-xl font-bold tracking-tight">{businessName}</h3>
              </div>
            </div>

            {/* Body */}
            <div className="px-6 py-8 sm:px-10 sm:py-9 text-center space-y-6">
              <div className="space-y-1.5">
                <h4 className="text-2xl sm:text-3xl font-extrabold text-[#29232A] tracking-tight">
                  {config.headline}
                </h4>
                <p className="text-sm text-[#6E606B] max-w-md mx-auto">{config.subtitle}</p>
              </div>

              {/* Clean High-Contrast QR Frame */}
              <div className="inline-flex flex-col items-center p-4 sm:p-5 bg-white rounded-[28px] border-2 border-[#FCE4EC] shadow-sm">
                <img
                  src={WALK_IN_QR_IMAGE_URL}
                  alt="Walk-in Cloud Print QR Code"
                  className="w-60 h-60 sm:w-72 sm:h-72 object-contain select-none"
                  style={{ imageRendering: 'pixelated' }}
                />
                <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#F43F78]">
                  <Smartphone className="w-3.5 h-3.5" />
                  Point phone camera here
                </div>
              </div>

              {/* 3 Simple Steps */}
              <div className="max-w-md mx-auto text-left space-y-2.5 pt-1">
                {[config.step1, config.step2, config.step3].map((step, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-3 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5"
                  >
                    <span className="w-6 h-6 rounded-full bg-[#F43F78] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <p className="text-xs sm:text-sm font-medium text-[#29232A] leading-snug">
                      {step}
                    </p>
                  </div>
                ))}
              </div>

              {config.footerNote.trim() && (
                <p className="text-xs text-[#7B6D78] pt-1">{config.footerNote}</p>
              )}
              {settings.contactNumber && (
                <p className="text-xs font-semibold text-[#F43F78]">{settings.contactNumber}</p>
              )}
            </div>
          </div>
        </div>

        {/* Customizer Panel (hidden on print) */}
        <div className="lg:col-span-5 pink-card rounded-[24px] p-5 sm:p-6 space-y-4 print:hidden">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#29232A]">Customize Counter Stand</h3>
              <p className="text-xs text-[#6E606B] mt-0.5">
                Edits update the preview, fullscreen screen, and printed poster automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#FCE4EC] bg-white hover:bg-[#FFF5F8] text-xs font-medium text-[#5A4D58] shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#5A4D58]">Headline</span>
            <input
              type="text"
              maxLength={80}
              value={config.headline}
              onChange={(e) => setConfig({ ...config, headline: e.target.value })}
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm text-[#29232A]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#5A4D58]">Subtitle</span>
            <input
              type="text"
              maxLength={160}
              value={config.subtitle}
              onChange={(e) => setConfig({ ...config, subtitle: e.target.value })}
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-sm text-[#29232A]"
            />
          </label>

          <div className="space-y-2.5 pt-1">
            <span className="text-xs font-medium text-[#5A4D58] block">Customer Instructions</span>
            <input
              type="text"
              maxLength={120}
              value={config.step1}
              onChange={(e) => setConfig({ ...config, step1: e.target.value })}
              placeholder="Step 1"
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs text-[#29232A]"
            />
            <input
              type="text"
              maxLength={120}
              value={config.step2}
              onChange={(e) => setConfig({ ...config, step2: e.target.value })}
              placeholder="Step 2"
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs text-[#29232A]"
            />
            <input
              type="text"
              maxLength={120}
              value={config.step3}
              onChange={(e) => setConfig({ ...config, step3: e.target.value })}
              placeholder="Step 3"
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs text-[#29232A]"
            />
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#5A4D58]">Footer / Wi-Fi Reminder</span>
            <input
              type="text"
              maxLength={160}
              value={config.footerNote}
              onChange={(e) => setConfig({ ...config, footerNote: e.target.value })}
              placeholder="e.g., Free Wi-Fi: JMS-Guest"
              className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2 text-xs text-[#29232A]"
            />
          </label>

          <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-3.5 flex items-start gap-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Saved automatically on this counter device. Use <strong>Open Fullscreen Display</strong> on a tablet or laptop at the desk for the fastest walk-in scanning.
            </span>
          </div>
        </div>
      </div>

      {/* Fullscreen Counter Kiosk Overlay */}
      {fullscreen && (
        <div
          className="fixed inset-0 z-[100] bg-white flex flex-col items-center justify-center p-6 sm:p-10 text-center overflow-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Walk-In Cloud Print QR Display"
        >
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            className="fixed top-5 right-5 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#29232A] hover:bg-[#3B333C] text-white text-xs font-semibold shadow-md print:hidden"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            Exit Fullscreen (Esc)
          </button>

          <div className="max-w-xl w-full space-y-5">
            <div className="flex items-center justify-center gap-3">
              <img
                src={logoUrl}
                alt={businessName}
                className="w-11 h-11 rounded-full object-cover border border-[#FCE4EC]"
              />
              <div className="text-left">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#F43F78]">
                  Walk-In Fast Cloud Print
                </p>
                <p className="text-base font-bold text-[#29232A]">{businessName}</p>
              </div>
            </div>

            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#29232A] tracking-tight">
              {config.headline}
            </h2>

            <div className="inline-flex p-5 sm:p-6 bg-white rounded-[32px] border-2 border-[#FCE4EC] shadow-lg">
              <img
                src={WALK_IN_QR_IMAGE_URL}
                alt="Walk-in Cloud Print QR Code"
                className="w-72 h-72 sm:w-96 sm:h-96 object-contain select-none"
                style={{ imageRendering: 'pixelated' }}
              />
            </div>

            <p className="text-sm sm:text-base text-[#5A4D58] font-medium max-w-md mx-auto">
              {config.subtitle}
            </p>
            {config.footerNote.trim() && (
              <p className="text-xs sm:text-sm text-[#7B6D78]">{config.footerNote}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
