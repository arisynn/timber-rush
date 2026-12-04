import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { PlayerSkinId, RivalLiveState, Side, TreeSkinId } from '../game/types.ts';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export interface TimberProfileRow {
  id: number;
  user_id: string;
  telegram_id: number | null;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  best_score: number;
  coins: number;
  xp: number;
  wins: number;
  losses: number;
  matches_played: number;
  unlocked_players: PlayerSkinId[];
  unlocked_trees: TreeSkinId[];
  equipped_player: PlayerSkinId;
  equipped_tree: TreeSkinId;
  created_at: string;
  updated_at: string;
}

export interface TimberRoomRow {
  id: number;
  code: string;
  is_public: boolean;
  status: 'waiting' | 'countdown' | 'playing' | 'finished';
  seed: number;
  host_id: string;
  host_name: string;
  host_player_skin: PlayerSkinId;
  host_tree_skin: TreeSkinId;
  host_score: number;
  host_alive: boolean;
  guest_id: string | null;
  guest_name: string | null;
  guest_player_skin: PlayerSkinId | null;
  guest_tree_skin: TreeSkinId | null;
  guest_score: number;
  guest_alive: boolean;
  winner_role: 'host' | 'guest' | 'draw' | null;
  started_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlayerIdentity {
  displayName: string;
  telegramId?: number | null;
  username?: string | null;
  avatarUrl?: string | null;
  hubKey?: string | null;
}

export async function ensureSignedIn(): Promise<string> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData.session?.user?.id) {
    return sessionData.session.user.id;
  }
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user?.id) {
    throw new Error(error?.message || 'Gagal autentikasi anonymous ke Supabase.');
  }
  return data.user.id;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function randomSeed(): number {
  return Math.floor(10000 + Math.random() * 8999999);
}

export async function syncTimberProfile(identity: PlayerIdentity): Promise<TimberProfileRow | null> {
  if (!supabase) return null;
  await ensureSignedIn();
  const { data, error } = await supabase.rpc('upsert_timber_profile', {
    p_display_name: identity.displayName.trim().slice(0, 24) || 'Lumberjack',
    p_telegram_id: identity.telegramId ?? null,
    p_username: identity.username ?? null,
    p_avatar_url: identity.avatarUrl ?? null,
    p_hub_key: identity.hubKey ?? null,
  });
  if (error || !data) return null;
  return data as TimberProfileRow;
}

export async function recordTimberRun(params: {
  mode: 'solo' | 'online';
  score: number;
  level: number;
  coins: number;
  playerSkin: PlayerSkinId;
  treeSkin: TreeSkinId;
  won?: boolean | null;
  identity: PlayerIdentity;
}): Promise<{ xpDelta: number; coinsAdded: number; profile: TimberProfileRow | null }> {
  if (!supabase) return { xpDelta: 0, coinsAdded: 0, profile: null };
  await ensureSignedIn();
  const { data, error } = await supabase.rpc('record_timber_run', {
    p_mode: params.mode,
    p_score: params.score,
    p_level: params.level,
    p_coins: params.coins,
    p_player_skin: params.playerSkin,
    p_tree_skin: params.treeSkin,
    p_won: params.won ?? null,
    p_display_name: params.identity.displayName.trim().slice(0, 24) || 'Lumberjack',
    p_telegram_id: params.identity.telegramId ?? null,
    p_username: params.identity.username ?? null,
    p_avatar_url: params.identity.avatarUrl ?? null,
    p_hub_key: params.identity.hubKey ?? null,
  });

  if (error || !data) return { xpDelta: 0, coinsAdded: 0, profile: null };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { xpDelta: 0, coinsAdded: 0, profile: null };
  return {
    xpDelta: Number(row.xp_delta ?? 0),
    coinsAdded: Number(row.coins_added ?? 0),
    profile: (row.profile as TimberProfileRow) ?? null,
  };
}

export async function unlockCosmetic(kind: 'player' | 'tree', skinId: string): Promise<TimberProfileRow> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  await ensureSignedIn();
  const { data, error } = await supabase.rpc('unlock_timber_cosmetic', {
    p_kind: kind,
    p_skin_id: skinId,
  });
  if (error || !data) {
    throw new Error(error?.message || 'Gagal membuka skin.');
  }
  return data as TimberProfileRow;
}

export async function equipCosmetic(kind: 'player' | 'tree', skinId: string): Promise<TimberProfileRow> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  await ensureSignedIn();
  const { data, error } = await supabase.rpc('equip_timber_cosmetic', {
    p_kind: kind,
    p_skin_id: skinId,
  });
  if (error || !data) {
    throw new Error(error?.message || 'Gagal mengganti skin.');
  }
  return data as TimberProfileRow;
}

export async function fetchTimberLeaderboard(limit = 25): Promise<TimberProfileRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('timber_profiles')
    .select('*')
    .order('best_score', { ascending: false })
    .order('xp', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data as TimberProfileRow[];
}

export async function fetchOpenRooms(): Promise<TimberRoomRow[]> {
  if (!supabase) return [];
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('timber_rooms')
    .select('*')
    .eq('status', 'waiting')
    .eq('is_public', true)
    .is('guest_id', null)
    .gte('created_at', cutoff)
    .order('created_at', { ascending: false })
    .limit(10);
  if (error || !data) return [];
  return data as TimberRoomRow[];
}

export async function createOnlineRoom(params: {
  playerName: string;
  playerSkin: PlayerSkinId;
  treeSkin: TreeSkinId;
  isPublic?: boolean;
}): Promise<TimberRoomRow> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const userId = await ensureSignedIn();
  const cleanName = params.playerName.trim().slice(0, 24) || 'Lumberjack';

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode();
    const { data, error } = await supabase
      .from('timber_rooms')
      .insert({
        code,
        is_public: params.isPublic ?? true,
        status: 'waiting',
        seed: randomSeed(),
        host_id: userId,
        host_name: cleanName,
        host_player_skin: params.playerSkin,
        host_tree_skin: params.treeSkin,
      })
      .select()
      .single();

    if (!error && data) return data as TimberRoomRow;
    if (error && !error.message.toLowerCase().includes('duplicate')) {
      throw new Error(error.message);
    }
  }
  throw new Error('Gagal membuat room online. Coba lagi.');
}

export async function joinOnlineRoom(params: {
  code: string;
  playerName: string;
  playerSkin: PlayerSkinId;
  treeSkin: TreeSkinId;
}): Promise<TimberRoomRow> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const userId = await ensureSignedIn();
  const code = params.code.trim().toUpperCase();
  const cleanName = params.playerName.trim().slice(0, 24) || 'Rival';

  const { data: existing, error: fetchError } = await supabase
    .from('timber_rooms')
    .select('*')
    .eq('code', code)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message);

  let room = existing as TimberRoomRow | null;

  // Instant Inline-Card Auto-Create: first player tapping a chat Duel card creates the room as Host!
  if (!room) {
    const { data: created, error: createError } = await supabase
      .from('timber_rooms')
      .insert({
        code,
        is_public: false,
        status: 'waiting',
        seed: randomSeed(),
        host_id: userId,
        host_name: cleanName,
        host_player_skin: params.playerSkin,
        host_tree_skin: params.treeSkin,
      })
      .select()
      .single();

    if (!createError && created) {
      return created as TimberRoomRow;
    }

    // Handle concurrent click race: re-fetch room and join as Guest
    const { data: raced } = await supabase
      .from('timber_rooms')
      .select('*')
      .eq('code', code)
      .maybeSingle();

    if (!raced) {
      throw new Error(createError?.message || `Room "${code}" tidak ditemukan.`);
    }
    room = raced as TimberRoomRow;
  }

  if (room.host_id === userId || room.guest_id === userId) {
    return room;
  }
  if (room.status !== 'waiting' || room.guest_id !== null) {
    throw new Error('Room sudah penuh atau pertandingan sudah dimulai.');
  }

  const { data: updated, error: updateError } = await supabase
    .from('timber_rooms')
    .update({
      guest_id: userId,
      guest_name: cleanName,
      guest_player_skin: params.playerSkin,
      guest_tree_skin: params.treeSkin,
      status: 'countdown',
      started_at: new Date().toISOString(),
    })
    .eq('id', room.id)
    .is('guest_id', null)
    .select()
    .single();

  if (updateError || !updated) {
    throw new Error(updateError?.message || 'Gagal bergabung ke room.');
  }
  return updated as TimberRoomRow;
}

export async function findOrCreateQuickMatch(params: {
  playerName: string;
  playerSkin: PlayerSkinId;
  treeSkin: TreeSkinId;
}): Promise<{ room: TimberRoomRow; role: 'host' | 'guest' }> {
  const userId = await ensureSignedIn();
  const openRooms = await fetchOpenRooms();
  const candidate = openRooms.find((r) => r.host_id !== userId);

  if (candidate) {
    try {
      const joined = await joinOnlineRoom({
        code: candidate.code,
        playerName: params.playerName,
        playerSkin: params.playerSkin,
        treeSkin: params.treeSkin,
      });
      return { room: joined, role: 'guest' };
    } catch {
      // Fallback to creating a room if someone raced us
    }
  }

  const created = await createOnlineRoom({
    playerName: params.playerName,
    playerSkin: params.playerSkin,
    treeSkin: params.treeSkin,
    isPublic: true,
  });
  return { room: created, role: 'host' };
}

export async function markRoomPlaying(roomId: number): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('timber_rooms')
    .update({ status: 'playing' })
    .eq('id', roomId)
    .eq('status', 'countdown');
}

export async function cancelWaitingRoom(roomId: number): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('timber_rooms')
    .update({ status: 'finished' })
    .eq('id', roomId)
    .eq('status', 'waiting');
}

export async function syncRoomPlayerProgress(params: {
  roomId: number;
  role: 'host' | 'guest';
  score: number;
  alive: boolean;
  opponentScore: number;
  opponentAlive: boolean;
}): Promise<TimberRoomRow | null> {
  if (!supabase) return null;

  const patch: Record<string, unknown> =
    params.role === 'host'
      ? { host_score: params.score, host_alive: params.alive }
      : { guest_score: params.score, guest_alive: params.alive };

  // Determine match finish if both are KO, or survivor already beat KO'd opponent
  let shouldFinish = false;
  let winnerRole: 'host' | 'guest' | 'draw' | null = null;

  const hostScore = params.role === 'host' ? params.score : params.opponentScore;
  const guestScore = params.role === 'guest' ? params.score : params.opponentScore;
  const hostAlive = params.role === 'host' ? params.alive : params.opponentAlive;
  const guestAlive = params.role === 'guest' ? params.alive : params.opponentAlive;

  if (!hostAlive && !guestAlive) {
    shouldFinish = true;
    winnerRole = hostScore > guestScore ? 'host' : guestScore > hostScore ? 'guest' : 'draw';
  } else if (!hostAlive && guestAlive && guestScore > hostScore) {
    shouldFinish = true;
    winnerRole = 'guest';
  } else if (!guestAlive && hostAlive && hostScore > guestScore) {
    shouldFinish = true;
    winnerRole = 'host';
  }

  if (shouldFinish && winnerRole) {
    patch.status = 'finished';
    patch.winner_role = winnerRole;
  }

  const { data } = await supabase
    .from('timber_rooms')
    .update(patch)
    .eq('id', params.roomId)
    .select()
    .maybeSingle();

  return (data as TimberRoomRow) ?? null;
}

export async function requestOnlineRematch(roomId: number): Promise<TimberRoomRow> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const { data, error } = await supabase.rpc('request_timber_rematch', {
    p_room_id: roomId,
    p_new_seed: randomSeed(),
  });
  if (error || !data) throw new Error(error?.message || 'Gagal meminta rematch.');
  return data as TimberRoomRow;
}

export function subscribeToTimberRoom(
  roomId: number,
  onUpdate: (room: TimberRoomRow) => void,
): RealtimeChannel | null {
  if (!supabase) return null;
  const client = supabase;

  const channel = client
    .channel(`timber-room-${roomId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'timber_rooms',
        filter: `id=eq.${roomId}`,
      },
      (payload) => {
        if (payload.new) onUpdate(payload.new as TimberRoomRow);
      },
    )
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        const { data } = await client.from('timber_rooms').select('*').eq('id', roomId).single();
        if (data) onUpdate(data as TimberRoomRow);
      }
    });

  return channel;
}

export interface DuelBroadcastPayload {
  userId: string;
  name: string;
  playerSkin: PlayerSkinId;
  treeSkin: TreeSkinId;
  score: number;
  side: Side;
  isChainsaw: boolean;
  alive: boolean;
  ts: number;
}

export function createDuelRealtimeChannel(params: {
  roomCode: string;
  userId: string;
  onRivalFrame: (rival: RivalLiveState) => void;
  onPresenceCount?: (count: number) => void;
}): {
  sendFrame: (frame: Omit<DuelBroadcastPayload, 'userId' | 'ts'>) => void;
  cleanup: () => void;
} {
  if (!supabase) {
    return {
      sendFrame: () => {},
      cleanup: () => {},
    };
  }

  const client = supabase;
  const channel = client.channel(`timber-duel-${params.roomCode}`, {
    config: {
      broadcast: { self: false },
      presence: { key: params.userId },
    },
  });

  channel
    .on('broadcast', { event: 'chop' }, ({ payload }) => {
      const p = payload as DuelBroadcastPayload;
      if (!p || p.userId === params.userId) return;
      params.onRivalFrame({
        name: p.name,
        playerSkin: p.playerSkin,
        treeSkin: p.treeSkin,
        score: p.score,
        side: p.side,
        isChainsaw: p.isChainsaw,
        alive: p.alive,
        lastChopAt: p.ts,
      });
    })
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      params.onPresenceCount?.(Object.keys(state).length);
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ online_at: Date.now() });
      }
    });

  return {
    sendFrame: (frame) => {
      void channel.send({
        type: 'broadcast',
        event: 'chop',
        payload: {
          ...frame,
          userId: params.userId,
          ts: Date.now(),
        } satisfies DuelBroadcastPayload,
      });
    },
    cleanup: () => {
      void client.removeChannel(channel);
    },
  };
}
