import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  Headphones,
  MessageCircle,
  PackageSearch,
  Printer,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { BusinessSettings, Product, PublicPromoBannerInfo } from '../types';

export interface SupportMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
}

interface SupportChatWidgetProps {
  settings: BusinessSettings;
  products: Product[];
  promoBanner?: PublicPromoBannerInfo | null;
  messengerUrl: string;
  messengerName: string;
  onOpenWalkIn: () => void;
  onNavigateOrders: () => void;
}

const STORAGE_KEY = 'jm_support_chat_v1';
const MAX_STORED_MESSAGES = 30;
let memoryMessages: SupportMessage[] = [];

const QUICK_PROMPTS = [
  'What services and prices do you offer?',
  'How does Walk-In Printing work?',
  'What are your delivery & pickup options?',
  'How do I pay and upload my files?',
];

function loadSavedMessages(): SupportMessage[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return memoryMessages;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return memoryMessages;
    const clean = parsed
      .filter(
        (m): m is SupportMessage =>
          Boolean(m) &&
          typeof m.id === 'string' &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string' &&
          m.text.trim().length > 0 &&
          typeof m.createdAt === 'number',
      )
      .slice(-MAX_STORED_MESSAGES);
    memoryMessages = clean;
    return clean;
  } catch {
    return memoryMessages;
  }
}

function saveMessages(messages: SupportMessage[]): void {
  const trimmed = messages.slice(-MAX_STORED_MESSAGES);
  memoryMessages = trimmed;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage restrictions inside private/embedded browsers
  }
}

function formatMessageTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function renderInlineFormatting(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|https?:\/\/[^\s)<>]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      parts.push(
        <strong key={`b-${key++}`} className="font-semibold text-[#29232A]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (/^https?:\/\//i.test(token)) {
      const cleanedUrl = token.replace(/[.,;!?]+$/, '');
      const trailing = token.slice(cleanedUrl.length);
      parts.push(
        <a
          key={`a-${key++}`}
          href={cleanedUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-[#F43F78]/50 text-[#D81B60] hover:text-[#B5144F] break-all"
        >
          {cleanedUrl}
        </a>,
      );
      if (trailing) parts.push(trailing);
    } else {
      parts.push(token);
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function FormattedMessageText({ text, isUser }: { text: string; isUser: boolean }) {
  if (isUser) {
    return <p className="whitespace-pre-wrap break-words">{text}</p>;
  }

  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let bulletBuffer: string[] = [];

  const flushBullets = (idxKey: number) => {
    if (bulletBuffer.length === 0) return;
    blocks.push(
      <ul key={`ul-${idxKey}`} className="list-disc pl-4 space-y-1 my-1">
        {bulletBuffer.map((item, i) => (
          <li key={i} className="leading-relaxed break-words">
            {renderInlineFormatting(item)}
          </li>
        ))}
      </ul>,
    );
    bulletBuffer = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushBullets(idx);
      return;
    }
    const bulletMatch = line.match(/^[-•*]\s+(.+)/);
    if (bulletMatch) {
      bulletBuffer.push(bulletMatch[1]);
      return;
    }
    flushBullets(idx);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed break-words">
        {renderInlineFormatting(line)}
      </p>,
    );
  });
  flushBullets(lines.length);

  return <div className="space-y-1.5">{blocks}</div>;
}

export function SupportChatWidget({
  settings,
  products,
  promoBanner,
  messengerUrl,
  messengerName,
  onOpenWalkIn,
  onNavigateOrders,
}: SupportChatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<SupportMessage[]>(() => loadSavedMessages());
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedText, setLastFailedText] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const shopContext = useMemo(() => {
    const activeServices = products
      .filter((p) => p.active)
      .slice(0, 60)
      .map((p) => ({
        name: p.name,
        categoryName: p.categoryName,
        basePrice: p.basePrice,
        unitLabel: p.unitLabel,
        turnaround: p.turnaround || '',
        minOrderQty: p.minOrderQty || 1,
        priceOptions: Array.isArray(p.priceOptions)
          ? p.priceOptions.slice(0, 12).map((o) => ({ label: o.label, price: o.price }))
          : [],
      }));

    const promoSummary =
      promoBanner && promoBanner.available && !promoBanner.expired
        ? `${promoBanner.name || 'Special Promo'}${promoBanner.message ? ` — ${promoBanner.message}` : ''}${promoBanner.discountAmount ? ` (₱${promoBanner.discountAmount} off${promoBanner.minOrderAmount ? `, min order ₱${promoBanner.minOrderAmount}` : ''})` : ''}${promoBanner.requiresFbFollow ? ' [Requires following FB page]' : ''}`
        : '';

    return {
      businessName: settings.businessName,
      tagline: settings.tagline || '',
      businessAddress: settings.businessAddress,
      pickupLocation: settings.pickupLocation || '',
      businessHours: settings.businessHours || '',
      contactNumber: settings.contactNumber,
      email: settings.email || '',
      facebookPage: settings.facebookPage || '',
      messengerName,
      messengerUrl,
      pickupEnabled: settings.pickupEnabled,
      deliveryEnabled: settings.deliveryEnabled,
      deliveryFee: settings.deliveryFee,
      dominorogFee: settings.dominorogFee,
      bacusanonFee: settings.bacusanonFee,
      localDeliveryFee: settings.localDeliveryFee,
      freeDeliveryThreshold: settings.freeDeliveryThreshold,
      meetupEnabled: settings.meetupEnabled,
      jntEnabled: settings.jntEnabled,
      designFeeEnabled: settings.designFeeEnabled,
      designFeeAmount: settings.designFeeAmount,
      rushOrderEnabled: settings.rushOrderEnabled,
      rushOrderFee: settings.rushOrderFee,
      bulkDiscountTiers: settings.bulkDiscountEnabled ? settings.bulkDiscountTiers || [] : [],
      gcashEnabled: settings.gcashEnabled,
      gcashAccountName: settings.gcashAccountName || '',
      maribankEnabled: settings.maribankEnabled,
      maribankAccountName: settings.maribankAccountName || '',
      codEnabled: settings.codEnabled,
      promoSummary,
      services: activeServices,
    };
  }, [settings, products, promoBanner, messengerUrl, messengerName]);

  useEffect(() => {
    saveMessages(messages);
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 40);
    return () => window.clearTimeout(timer);
  }, [open, messages, sending, errorMsg]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const sendMessage = async (rawText: string, skipAppendUser = false) => {
    const text = rawText.trim();
    if (!text || sending) return;

    setErrorMsg(null);
    setLastFailedText(null);
    setSending(true);

    const priorHistory = messages.slice(-16).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    if (!skipAppendUser) {
      const userMsg: SupportMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: 'user',
        text,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev.slice(-(MAX_STORED_MESSAGES - 1)), userMsg]);
      setInput('');
    }

    try {
      const response = await fetch('/api/support/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          message: text,
          history: skipAppendUser ? priorHistory.slice(0, -1) : priorHistory,
          shopContext,
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await response.json() : null;

      if (!response.ok || !data?.reply) {
        const msg =
          (data && typeof data.error === 'string' && data.error) ||
          'Unable to reach 24/7 support right now. Please try again.';
        setErrorMsg(msg);
        setLastFailedText(text);
        return;
      }

      const botMsg: SupportMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: 'assistant',
        text: String(data.reply),
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev.slice(-(MAX_STORED_MESSAGES - 1)), botMsg]);
    } catch {
      setErrorMsg('Connection issue. Please check your internet and try again.');
      setLastFailedText(text);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    setErrorMsg(null);
    setLastFailedText(null);
    inputRef.current?.focus();
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            window.setTimeout(() => inputRef.current?.focus(), 180);
          }}
          aria-label="Open 24/7 Customer Support"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-40 group flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full bg-gradient-to-r from-[#F43F78] to-[#E11D64] text-white shadow-[0_14px_30px_-8px_rgba(244,63,120,0.55)] border border-white/30"
        >
          <span className="relative flex h-6 w-6 items-center justify-center">
            <Headphones className="w-5 h-5" />
            <span
              className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#F43F78]"
              aria-hidden="true"
            />
          </span>
          <span className="text-xs font-bold tracking-tight whitespace-nowrap">
            24/7 Support
          </span>
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="24/7 Customer Support Chat"
          className="fixed inset-x-3 bottom-20 md:inset-x-auto md:bottom-6 md:right-6 z-50 md:w-[390px] h-[min(72vh,580px)] md:h-[580px] flex flex-col rounded-[26px] bg-white border border-[#FCE4EC] shadow-[0_24px_60px_-14px_rgba(41,35,42,0.3)] overflow-hidden animate-fade-slide-up"
        >
          {/* Header */}
          <div className="shrink-0 bg-gradient-to-r from-[#F43F78] to-[#E11D64] text-white px-4 py-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.businessName}
                  className="w-9 h-9 rounded-full object-cover border border-white/50 bg-white shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                  <Headphones className="w-4.5 h-4.5 text-white" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight truncate">24/7 Support</p>
                <p className="text-[11px] text-white/90 flex items-center gap-1.5 truncate">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-300 shrink-0" />
                  <span>Always online • Instant help</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  title="Clear chat"
                  aria-label="Clear chat history"
                  className="p-2 rounded-full text-white/85 hover:bg-white/15 hover:text-white transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close support chat"
                aria-label="Close support chat"
                className="p-2 rounded-full text-white/85 hover:bg-white/15 hover:text-white transition-colors"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {/* Quick shortcut strip */}
          <div className="shrink-0 px-3 py-2 bg-[#FFF6FA] border-b border-[#FCE4EC] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenWalkIn();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#F8C6D8] text-[11px] font-semibold text-[#C2185B] whitespace-nowrap shrink-0"
            >
              <Printer className="w-3 h-3" />
              <span>Walk-In Print</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onNavigateOrders();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#FCE4EC] text-[11px] font-semibold text-[#4E444F] whitespace-nowrap shrink-0"
            >
              <PackageSearch className="w-3 h-3 text-[#F43F78]" />
              <span>Track Order</span>
            </button>
            <a
              href={messengerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#CFE6FF] text-[11px] font-semibold text-[#0073E6] whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3 h-3" />
              <span>Messenger</span>
            </a>
          </div>

          {/* Messages thread */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#FFFCFD]">
            {/* Welcome message */}
            <div className="flex items-start gap-2.5">
              <div className="w-7 h-7 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <div className="max-w-[85%] rounded-2xl rounded-tl-md bg-white border border-[#FCE4EC] px-3.5 py-2.5 text-xs text-[#3C333D] shadow-xs space-y-1.5">
                <p className="font-semibold text-[#29232A]">
                  Hi there! Welcome to {settings.businessName}.
                </p>
                <p className="leading-relaxed text-[#6E636F]">
                  I&apos;m available 24/7 to help with prices, walk-in printing, delivery, payments,
                  and file uploads. Ask me in English, Tagalog, or Bisaya!
                </p>
              </div>
            </div>

            {messages.length === 0 && !sending && (
              <div className="pl-9 flex flex-wrap gap-1.5 pt-1">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="text-left text-[11px] font-medium px-3 py-1.5 rounded-full bg-white border border-[#F8C6D8] text-[#C2185B] hover:bg-[#FFF0F5] transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="w-7 h-7 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center shrink-0 mb-0.5">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                  )}
                  <div
                    className={`max-w-[84%] px-3.5 py-2.5 text-xs shadow-xs ${
                      isUser
                        ? 'rounded-2xl rounded-br-md bg-[#F43F78] text-white'
                        : 'rounded-2xl rounded-bl-md bg-white border border-[#FCE4EC] text-[#3C333D]'
                    }`}
                  >
                    <FormattedMessageText text={msg.text} isUser={isUser} />
                    <p
                      className={`mt-1 text-[10px] ${
                        isUser ? 'text-white/75 text-right' : 'text-[#A096A2]'
                      }`}
                    >
                      {formatMessageTime(msg.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center shrink-0">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <div className="rounded-2xl rounded-tl-md bg-white border border-[#FCE4EC] px-3.5 py-3 shadow-xs">
                  <div className="flex items-center gap-1.5" aria-label="Support is typing">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F43F78] animate-bounce [animation-delay:-0.2s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F43F78] animate-bounce [animation-delay:-0.1s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F43F78] animate-bounce" />
                  </div>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 flex items-center justify-between gap-2">
                <span className="leading-snug">{errorMsg}</span>
                {lastFailedText && (
                  <button
                    type="button"
                    onClick={() => void sendMessage(lastFailedText, true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-rose-200 text-rose-700 font-semibold whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="shrink-0 p-3 bg-white border-t border-[#FCE4EC] flex items-end gap-2"
          >
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything about printing, prices, or orders..."
              maxLength={1200}
              disabled={sending}
              aria-label="Type your support question"
              className="flex-1 resize-none rounded-2xl border border-[#F2D5DF] bg-[#FFF9FB] px-3.5 py-2.5 text-xs text-[#29232A] placeholder:text-[#9D919E] focus:outline-none focus:border-[#F43F78] focus:bg-white max-h-24 leading-relaxed disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label="Send message"
              className="shrink-0 w-10 h-10 rounded-full bg-[#F43F78] text-white flex items-center justify-center shadow-sm hover:bg-[#E11D64] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
