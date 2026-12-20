export type FbFollowCheckStatus = 'NOT_STARTED' | 'WAITING_RETURN' | 'TOO_FAST' | 'CHECKED';

export interface FbFollowState {
  status: FbFollowCheckStatus;
  openedAt?: number;
  checkedAt?: number;
  pageUrl?: string;
}

const STORAGE_KEY = 'jms_fb_follow_state_v1';
const MIN_BROWSE_MS = 3500;

export function readFbFollowState(): FbFollowState {
  if (typeof window === 'undefined') return { status: 'NOT_STARTED' };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { status: 'NOT_STARTED' };
    const parsed = JSON.parse(raw) as Partial<FbFollowState>;
    if (
      parsed.status === 'CHECKED' ||
      parsed.status === 'WAITING_RETURN' ||
      parsed.status === 'TOO_FAST'
    ) {
      return {
        status: parsed.status,
        openedAt: typeof parsed.openedAt === 'number' ? parsed.openedAt : undefined,
        checkedAt: typeof parsed.checkedAt === 'number' ? parsed.checkedAt : undefined,
        pageUrl: typeof parsed.pageUrl === 'string' ? parsed.pageUrl : undefined,
      };
    }
  } catch {
    // ignore storage parse error
  }
  return { status: 'NOT_STARTED' };
}

export function writeFbFollowState(next: FbFollowState): FbFollowState {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function markFbPageOpened(pageUrl: string): FbFollowState {
  return writeFbFollowState({
    status: 'WAITING_RETURN',
    openedAt: Date.now(),
    pageUrl,
  });
}

export function evaluateFbReturn(): FbFollowState {
  const current = readFbFollowState();
  if (current.status === 'CHECKED') return current;
  if (current.status !== 'WAITING_RETURN' || !current.openedAt) return current;

  const elapsed = Date.now() - current.openedAt;
  if (elapsed >= MIN_BROWSE_MS) {
    return writeFbFollowState({
      ...current,
      status: 'CHECKED',
      checkedAt: Date.now(),
    });
  }

  return writeFbFollowState({
    ...current,
    status: 'TOO_FAST',
  });
}

export function clearFbFollowState(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
