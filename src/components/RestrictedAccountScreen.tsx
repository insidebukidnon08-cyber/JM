import { LogOut, MessageCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import { logOut } from '../lib/firebase';
import { formatFirestoreDate } from '../lib/firestoreStore';
import type { BusinessSettings, RestrictedUserRecord } from '../types';

interface RestrictedAccountScreenProps {
  user: User;
  restriction: RestrictedUserRecord;
  settings: BusinessSettings;
  onOpenAdmin: () => void;
}

export function RestrictedAccountScreen({
  user,
  restriction,
  settings,
  onOpenAdmin,
}: RestrictedAccountScreenProps) {
  const messengerName = settings.messengerName || 'MATT CATALAN';
  const messengerUrl = settings.messengerUrl || 'https://m.me/';

  return (
    <div className="min-h-screen bg-linear-to-b from-[#FFF1F5] via-[#FFF9FC] to-[#FCE4EC]/70 text-[#29232A] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-lg w-full bg-white border border-red-200 rounded-[32px] p-6 sm:p-9 shadow-[0_24px_60px_-20px_rgba(220,38,38,0.28)] space-y-6 text-center">
        <div className="w-16 h-16 rounded-full bg-red-100 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-[11px] font-bold uppercase tracking-wider text-red-700">
            Account Restricted
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#29232A] tracking-tight">
            Access Temporarily Restricted
          </h1>
          <p className="text-xs sm:text-sm text-[#89818A] leading-relaxed">
            Your account (<strong className="text-[#29232A]">{user.email || restriction.email || 'Signed-in user'}</strong>) has been restricted from placing orders or claiming promos on{' '}
            <strong className="text-[#29232A]">{settings.businessName}</strong>.
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFF9FC] border border-red-200/80 p-4 text-left space-y-2 text-xs">
          <p className="font-semibold text-red-800">Reason for Restriction</p>
          <p className="text-[#29232A] leading-relaxed">{restriction.reason}</p>
          {(restriction.promoCode || restriction.orderCode) && (
            <div className="pt-2 border-t border-red-100 flex flex-wrap gap-3 text-[11px] text-[#89818A]">
              {restriction.promoCode && (
                <span>
                  Promo: <strong className="font-mono text-[#29232A]">{restriction.promoCode}</strong>
                </span>
              )}
              {restriction.orderCode && (
                <span>
                  Order: <strong className="font-mono text-[#29232A]">{restriction.orderCode}</strong>
                </span>
              )}
              <span>Updated: {formatFirestoreDate(restriction.updatedAt)}</span>
            </div>
          )}
        </div>

        <p className="text-xs text-[#89818A] leading-relaxed">
          If you have already followed our official Facebook Page and would like to send your follow screenshot for review and unblocking, please message us directly.
        </p>

        <div className="space-y-2.5">
          <a
            href={messengerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-full bg-[#0084FF] text-white text-xs font-semibold hover:opacity-95"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Appeal via Messenger ({messengerName})</span>
          </a>

          <button
            type="button"
            onClick={() => void logOut()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-full border border-[#FCE4EC] bg-white text-xs font-semibold text-[#29232A] hover:bg-[#FCE4EC]/40"
          >
            <LogOut className="w-4 h-4 text-[#F43F78]" />
            <span>Sign Out / Switch Account</span>
          </button>
        </div>

        <div className="pt-2 border-t border-[#FCE4EC]">
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#89818A] hover:text-[#F43F78]"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Staff / Admin Sign-In</span>
          </button>
        </div>
      </div>
    </div>
  );
}
