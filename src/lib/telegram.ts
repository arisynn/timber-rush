export interface TelegramUserProfile {
  telegramId: number | null;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface TelegramBootInfo {
  isTelegram: boolean;
  user: TelegramUserProfile | null;
  hubKey: string | null;
  launchedFromHub: boolean;
  startRoomCode: string | null;
  hubReturnUrl: string;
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
  BackButton?: {
    show?: () => void;
    hide?: () => void;
    onClick?: (cb: () => void) => void;
    offClick?: (cb: () => void) => void;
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

const DEFAULT_HUB_URL = 'https://jorji-game.vercel.app';
const HUB_SESSION_USER_KEY = 'jorji_eco_user_v1';
const HUB_SESSION_URL_KEY = 'jorji_eco_hub_url_v1';
const HUB_SESSION_KEY_KEY = 'jorji_eco_hub_key_v1';
const HUB_SESSION_ENTRY_KEY = 'jorji_eco_entry_v1';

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

  const hubParam = params.get('hub');
  let hubReturnUrl = DEFAULT_HUB_URL;
  if (hubParam && /^https?:\/\//i.test(hubParam)) {
    hubReturnUrl = hubParam.replace(/\/$/, '');
    try {
      sessionStorage.setItem(HUB_SESSION_URL_KEY, hubReturnUrl);
    } catch {}
  } else {
    try {
      const savedHub = sessionStorage.getItem(HUB_SESSION_URL_KEY);
      if (savedHub && /^https?:\/\//i.test(savedHub)) hubReturnUrl = savedHub;
    } catch {}
  }

  let hubKey = params.get('hub_key')?.trim() || null;
  if (hubKey) {
    try {
      sessionStorage.setItem(HUB_SESSION_KEY_KEY, hubKey);
    } catch {}
  } else {
    try {
      hubKey = sessionStorage.getItem(HUB_SESSION_KEY_KEY);
    } catch {}
  }

  if (tg) {
    try {
      tg.ready?.();
      tg.expand?.();
      tg.disableVerticalSwipes?.();
      tg.setHeaderColor?.('#1e293b');
      tg.setBackgroundColor?.('#1e293b');
    } catch {}

    const tgUser = tg.initDataUnsafe?.user;
    if (tgUser?.id) {
      const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim();
      user = {
        telegramId: tgUser.id,
        displayName: (fullName || tgUser.username || `TG-${tgUser.id}`).slice(0, 24),
        username: tgUser.username ?? null,
        avatarUrl: tgUser.photo_url ?? null,
      };
      try {
        sessionStorage.setItem(HUB_SESSION_USER_KEY, JSON.stringify(user));
      } catch {}
    }

    const fromStart = extractRoomCode(tg.initDataUnsafe?.start_param);
    if (fromStart) startRoomCode = fromStart;
  }

  // Accept forwarded JorjiGame ecosystem identity (with or without Telegram ID)
  if (!user) {
    const hubTgIdRaw = params.get('hub_tg_id');
    const hubName = params.get('hub_name')?.trim();
    const parsedTgId = hubTgIdRaw && /^\d+$/.test(hubTgIdRaw) ? Number(hubTgIdRaw) : null;
    if (parsedTgId || hubName || hubKey) {
      user = {
        telegramId: parsedTgId,
        displayName: (hubName || params.get('hub_user') || (parsedTgId ? `TG-${parsedTgId}` : 'Player')).slice(0, 24),
        username: params.get('hub_user') || null,
        avatarUrl: params.get('hub_avatar') || null,
      };
      try {
        sessionStorage.setItem(HUB_SESSION_USER_KEY, JSON.stringify(user));
      } catch {}
    } else {
      try {
        const cached = sessionStorage.getItem(HUB_SESSION_USER_KEY);
        if (cached) user = JSON.parse(cached) as TelegramUserProfile;
      } catch {}
    }
  }

  const entryParam = params.get('entry');
  let launchedFromHub = false;
  if (entryParam === 'hub') {
    launchedFromHub = true;
    try {
      sessionStorage.setItem(HUB_SESSION_ENTRY_KEY, 'hub');
    } catch {}
  } else if (entryParam === 'chat') {
    launchedFromHub = false;
    try {
      sessionStorage.setItem(HUB_SESSION_ENTRY_KEY, 'chat');
    } catch {}
  } else if (hubParam && !params.get('tgWebAppStartParam') && !params.get('room')) {
    launchedFromHub = true;
  } else {
    try {
      launchedFromHub = sessionStorage.getItem(HUB_SESSION_ENTRY_KEY) === 'hub';
    } catch {}
  }

  return {
    isTelegram: Boolean(tg),
    user,
    hubKey,
    launchedFromHub,
    startRoomCode,
    hubReturnUrl,
  };
}

export function bindTelegramBackButton(visible: boolean, onBack: () => void): () => void {
  const bb = getWebApp()?.BackButton;
  if (!bb) return () => {};
  try {
    if (visible) {
      bb.show?.();
      bb.onClick?.(onBack);
    } else {
      bb.hide?.();
    }
  } catch {}
  return () => {
    try {
      bb.offClick?.(onBack);
      bb.hide?.();
    } catch {}
  };
}

export function navigateToJorjiHub(params: {
  hubUrl?: string;
  tab?: 'arcade' | 'leaderboard' | 'profile';
  displayName?: string | null;
  telegramId?: number | null;
  username?: string | null;
  avatarUrl?: string | null;
  hubKey?: string | null;
}): void {
  const target = new URL(params.hubUrl || DEFAULT_HUB_URL);
  target.searchParams.set('from_game', '1');
  if (params.tab && params.tab !== 'arcade') target.searchParams.set('tab', params.tab);
  if (params.hubKey) target.searchParams.set('hub_key', params.hubKey);
  if (params.telegramId) target.searchParams.set('hub_tg_id', String(params.telegramId));
  if (params.displayName) target.searchParams.set('hub_name', params.displayName);
  if (params.username) target.searchParams.set('hub_user', params.username);
  if (params.avatarUrl) target.searchParams.set('hub_avatar', params.avatarUrl);
  window.location.assign(target.toString());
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
  } catch {}
}

export function buildRoomInviteUrl(code: string): string {
  const cleanCode = code.trim().toUpperCase();
  const botUsername = (
    (import.meta.env.VITE_TELEGRAM_BOT_USERNAME as string | undefined) || 'JorjiGameBot'
  )
    .replace(/^@/, '')
    .trim();
  const appShortName = (
    (import.meta.env.VITE_TELEGRAM_APP_SHORT_NAME as string | undefined) || 'play'
  ).trim();
  if (appShortName) {
    return `https://t.me/${botUsername}/${appShortName}?startapp=timber_${cleanCode}`;
  }
  return `https://t.me/${botUsername}?startapp=timber_${cleanCode}`;
}

export function shareRoomInvite(
  code: string,
  hostName: string,
): { openedTelegramShare: boolean } {
  const url = buildRoomInviteUrl(code);
  const text = `${hostName} ngajak duel Timber Rush! Tap tombol di bawah untuk langsung tanding 1v1:`;

  const tg = getWebApp();
  if (tg?.openTelegramLink) {
    const shareLink = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
    tg.openTelegramLink(shareLink);
    return { openedTelegramShare: true };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    void navigator.share({ title: 'Duel Timber Rush', text, url }).catch(() => {});
    return { openedTelegramShare: true };
  }

  navigator.clipboard?.writeText(url).catch(() => {});
  return { openedTelegramShare: false };
}
