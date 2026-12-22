import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  formatFirebaseAuthError,
  signInWithGoogle,
} from '../lib/firebase';
import {
  loginWithUsernamePassword,
  registerWithUsernamePassword,
} from '../lib/localAuth';
import { BUSINESS_LOGO_URL } from '../data/seedCatalog';

interface CustomerAuthModalProps {
  open: boolean;
  onClose: () => void;
  businessName?: string;
  logoUrl?: string;
}

type AuthMode = 'signin' | 'signup';

export function CustomerAuthModal({
  open,
  onClose,
  businessName = "JM's Layout and Printing Services",
  logoUrl = BUSINESS_LOGO_URL,
}: CustomerAuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busyProvider, setBusyProvider] = useState<'local' | 'google' | null>(null);
  const [error, setError] = useState('');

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

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
  };

  const suggestedUsername = username.includes(' ')
    ? username
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9._-]/g, '')
        .slice(0, 32)
    : '';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanUsername = username.trim();
    if (cleanUsername.includes(' ')) {
      setError('Username cannot contain spaces. Use letters, numbers, dot (.), underscore (_), or hyphen (-).');
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUsername)) {
      setError('Username must be 3–32 characters (letters, numbers, dot, underscore, or hyphen).');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (mode === 'signup') {
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError('Please enter a valid email address or leave it blank.');
        return;
      }
    }

    setBusyProvider('local');
    try {
      if (mode === 'signin') {
        await loginWithUsernamePassword(cleanUsername, password);
      } else {
        await registerWithUsernamePassword({
          username: cleanUsername,
          password,
          displayName: fullName.trim() || cleanUsername,
          email: email.trim(),
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setBusyProvider('google');
    try {
      await signInWithGoogle();
      onClose();
    } catch (err) {
      setError(formatFirebaseAuthError(err).message);
    } finally {
      setBusyProvider(null);
    }
  };

  const isBusy = busyProvider !== null;

  return (
    <div
      className="fixed inset-0 z-[90] bg-[#29232A]/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-[28px] bg-white border border-[#FCE4EC] shadow-[0_28px_70px_-20px_rgba(41,35,42,0.35)] overflow-hidden animate-fade-slide-up">
        {/* Header */}
        <div className="relative bg-linear-to-r from-[#F43F78] to-[#FB7185] px-6 py-5 text-white">
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close sign in dialog"
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3 pr-8">
            <img
              src={logoUrl}
              alt={businessName}
              className="w-11 h-11 rounded-full object-cover bg-white p-0.5 shadow-sm shrink-0"
            />
            <div className="min-w-0">
              <h2 id="customer-auth-title" className="text-lg font-bold leading-tight">
                {mode === 'signin' ? 'Welcome back' : 'Create your account'}
              </h2>
              <p className="text-xs text-white/90 truncate">{businessName}</p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 p-1 rounded-full bg-[#FFF5F8] border border-[#FCE4EC]">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`py-2 rounded-full text-xs font-semibold transition-colors ${
                mode === 'signin'
                  ? 'bg-white text-[#F43F78] shadow-xs'
                  : 'text-[#7B6D78] hover:text-[#29232A]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`py-2 rounded-full text-xs font-semibold transition-colors ${
                mode === 'signup'
                  ? 'bg-white text-[#F43F78] shadow-xs'
                  : 'text-[#7B6D78] hover:text-[#29232A]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {/* Username & Password Form (no Firebase Email/Password required) */}
          <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5A4D58]">Username</span>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#9A8C96] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={32}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="username"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g., maria_prints"
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] pl-10 pr-3.5 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]/30"
                />
              </div>
              {suggestedUsername && suggestedUsername.length >= 3 ? (
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-[#7B6D78]">
                  <span>No spaces in usernames.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setUsername(suggestedUsername);
                      setError('');
                    }}
                    className="font-semibold text-[#F43F78] hover:underline"
                  >
                    Use &ldquo;{suggestedUsername}&rdquo;
                  </button>
                </div>
              ) : (
                mode === 'signup' && (
                  <p className="text-[11px] text-[#9A8C96] pt-0.5">
                    3–32 characters: letters, numbers, dot, underscore, or hyphen
                  </p>
                )
              )}
            </label>

            {mode === 'signup' && (
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#5A4D58]">Full Name (Optional)</span>
                  <input
                    type="text"
                    maxLength={100}
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Maria Santos"
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] px-3.5 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]/30"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#5A4D58]">Email (Optional)</span>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#9A8C96] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      maxLength={160}
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="For updates"
                      className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] pl-9 pr-3 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]/30"
                    />
                  </div>
                </label>
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5A4D58]">Password</span>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9A8C96] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  maxLength={128}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                  className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] pl-10 pr-10 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]/30"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A8C96] hover:text-[#29232A]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            {mode === 'signup' && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A4D58]">Confirm Password</span>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#9A8C96] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={128}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full rounded-2xl border border-[#FCE4EC] bg-[#FFF9FC] pl-10 pr-3.5 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]/30"
                  />
                </div>
              </label>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="w-full pink-btn-primary py-2.5 px-5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {busyProvider === 'local' && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{mode === 'signin' ? 'Sign In with Username' : 'Create Account'}</span>
            </button>
          </form>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-[#FCE4EC]" />
            <span className="shrink mx-3 text-[11px] font-medium uppercase tracking-wider text-[#9A8C96]">
              or continue with
            </span>
            <div className="flex-grow border-t border-[#FCE4EC]" />
          </div>

          {/* Optional Google Sign-In */}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleGoogle()}
            className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-full bg-white hover:bg-[#FFF9FC] border border-[#E5D5DF] text-[#29232A] text-xs font-semibold disabled:opacity-60"
          >
            {busyProvider === 'google' ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#F43F78]" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>
        </div>
      </div>
    </div>
  );
}
