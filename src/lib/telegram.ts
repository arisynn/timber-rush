export interface TelegramUserProfile {
  telegramId: number;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface TelegramBootInfo {
  isTelegram: boolean;
  user: TelegramUserProfile | null;
  startRoomCode: string | null;
}

interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };
  };
  ready?: () => void;
  expand?: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

function getWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  const tg = window.Telegram?.WebApp;
  if (!tg) return null;
  if (tg.initData || tg.initDataUnsafe?.user || tg.initDataUnsafe?.start_param) {
    return tg;
  }
  return null;
}

export function extractRoomCode(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^room[_-]/i, '').toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(cleaned) ? cleaned : null;
}

export function initTelegramApp(): TelegramBootInfo {
  const tg = getWebApp();
  const params = new URLSearchParams(window.location.search);

  let user: TelegramUserProfile | null = null;
  let startRoomCode =
    extractRoomCode(params.get('room')) ?? extractRoomCode(params.get('tgWebAppStartParam'));

  if (tg) {
    try {
      tg.ready?.();
      tg.expand?.();
      tg.disableVerticalSwipes?.();
      tg.setHeaderColor?.('#1e293b');
      tg.setBackgroundColor?.('#1e293b');
    } catch {
      // Ignore optional client mismatches
    }

    const tgUser = tg.initDataUnsafe?.user;
    if (tgUser?.id) {
      const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim();
      user = {
        telegramId: tgUser.id,
        displayName: (fullName || tgUser.username || `TG-${tgUser.id}`).slice(0, 24),
        username: tgUser.username ?? null,
        avatarUrl: tgUser.photo_url ?? null,
      };
    }

    const fromStart = extractRoomCode(tg.initDataUnsafe?.start_param);
    if (fromStart) startRoomCode = fromStart;
  }

  return {
    isTelegram: Boolean(tg),
    user,
    startRoomCode,
  };
}

export function telegramHaptic(kind: 'light' | 'medium' | 'success' | 'error'): void {
  const hf = getWebApp()?.HapticFeedback;
  if (!hf) return;
  try {
    if (kind === 'success' || kind === 'error') {
      hf.notificationOccurred?.(kind);
    } else {
      hf.impactOccurred?.(kind);
    }
  } catch {
    // No-op outside Telegram
  }
}

export function buildRoomInviteUrl(code: string): string {
  const cleanCode = code.trim().toUpperCase();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?room=${cleanCode}`;
}
