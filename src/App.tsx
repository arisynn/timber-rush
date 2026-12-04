import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GuideModal } from './components/GuideModal.tsx';
import { LeaderboardModal } from './components/LeaderboardModal.tsx';
import { OnlineLobbyModal } from './components/OnlineLobbyModal.tsx';
import { ShopModal } from './components/ShopModal.tsx';
import { type ChopFxEvent, TimberCanvas } from './components/TimberCanvas.tsx';
import { getPlayerSkin, getTreeSkin } from './game/cosmetics.js';
import {
  applyChop,
  createInitialGameState,
  getFeverDisplayPercent,
  isChainsawActive,
  tickGameTimer,
} from './game/engine.js';
import { sfx } from './game/sound.js';
import type {
  GameMode,
  GameState,
  PlayerSkinId,
  RivalLiveState,
  Side,
  TreeSkinId,
} from './game/types.js';
import {
  cancelWaitingRoom,
  createDuelRealtimeChannel,
  createOnlineRoom,
  ensureSignedIn,
  equipCosmetic,
  fetchTimberRoomById,
  findOrCreateQuickMatch,
  isSupabaseConfigured,
  joinOnlineRoom,
  markRoomPlaying,
  recordTimberRun,
  requestOnlineRematch,
  subscribeToTimberRoom,
  syncRoomPlayerProgress,
  syncTimberProfile,
  unlockCosmetic,
  type TimberProfileRow,
  type TimberRoomRow,
} from './lib/supabase.ts';
import {
  bindTelegramBackButton,
  initTelegramApp,
  navigateToJorjiHub,
  telegramHaptic,
} from './lib/telegram.ts';

interface LocalSave {
  displayName: string;
  bestScore: number;
  coins: number;
  unlockedPlayers: PlayerSkinId[];
  unlockedTrees: TreeSkinId[];
  equippedPlayer: PlayerSkinId;
  equippedTree: TreeSkinId;
}

const LOCAL_KEY = 'timber_rush_save_v1';

function loadLocalSave(): LocalSave {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalSave>;
      return {
        displayName: parsed.displayName || 'Lumberjack',
        bestScore: Number(parsed.bestScore || 0),
        coins: Number(parsed.coins || 0),
        unlockedPlayers:
          Array.isArray(parsed.unlockedPlayers) && parsed.unlockedPlayers.length > 0
            ? (parsed.unlockedPlayers as PlayerSkinId[])
            : ['classic'],
        unlockedTrees:
          Array.isArray(parsed.unlockedTrees) && parsed.unlockedTrees.length > 0
            ? (parsed.unlockedTrees as TreeSkinId[])
            : ['pine'],
        equippedPlayer: (parsed.equippedPlayer as PlayerSkinId) || 'classic',
        equippedTree: (parsed.equippedTree as TreeSkinId) || 'pine',
      };
    }
  } catch {
    // Ignore malformed localStorage
  }
  return {
    displayName: 'Lumberjack',
    bestScore: 0,
    coins: 0,
    unlockedPlayers: ['classic'],
    unlockedTrees: ['pine'],
    equippedPlayer: 'classic',
    equippedTree: 'pine',
  };
}

function saveLocal(data: LocalSave): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function IconHome() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 1L1 7h2v7h4v-4h2v4h4V7h2L8 1z" />
    </svg>
  );
}

function IconSound({ muted }: { muted: boolean }) {
  return muted ? (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M2 6h3l4-3v10L5 10H2V6zm9.5 1L14 9.5 13 10.5 10.5 8 13 5.5l1 1L11.5 7z" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M2 6h3l4-3v10L5 10H2V6zm9-1.5a4.5 4.5 0 010 7l-1-1.2a3 3 0 000-4.6l1-1.2zm2-2a7.5 7.5 0 010 11l-1-1.2a6 6 0 000-8.6l1-1.2z" />
    </svg>
  );
}

export function App() {
  const tgBoot = useMemo(() => initTelegramApp(), []);
  const initialLocal = useMemo(() => loadLocalSave(), []);

  const [screen, setScreen] = useState<'menu' | 'playing'>('menu');
  const [mode, setMode] = useState<GameMode>('solo');
  const [displayName, setDisplayName] = useState(
    tgBoot.user?.displayName || initialLocal.displayName,
  );
  const [profile, setProfile] = useState<TimberProfileRow | null>(null);
  const [localSave, setLocalSave] = useState<LocalSave>(initialLocal);
  const [userId, setUserId] = useState<string | null>(null);

  const [gameState, setGameState] = useState<GameState>(() =>
    createInitialGameState(Math.floor(Date.now() % 1000000)),
  );
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [chopFx, setChopFx] = useState<ChopFxEvent | null>(null);
  const fxSeqRef = useRef(0);
  const [muted, setMuted] = useState(false);
  const [flashSide, setFlashSide] = useState<Side | null>(null);

  // Modals
  const [shopOpen, setShopOpen] = useState(false);
  const [shopInitialTab, setShopInitialTab] = useState<'player' | 'tree'>('player');
  const [lobbyOpen, setLobbyOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  // Cosmetics shop feedback
  const [shopBusyId, setShopBusyId] = useState<string | null>(null);
  const [shopError, setShopError] = useState<string | null>(null);

  // Online Multiplayer state
  const [activeRoom, setActiveRoom] = useState<TimberRoomRow | null>(null);
  const [myRole, setMyRole] = useState<'host' | 'guest' | null>(null);
  const [lobbyBusy, setLobbyBusy] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [countdownText, setCountdownText] = useState<string | null>(null);
  const [rivalLive, setRivalLive] = useState<RivalLiveState | null>(null);
  const [lastReward, setLastReward] = useState<{ xp: number; coins: number } | null>(null);

  const duelBroadcastRef = useRef<{
    sendFrame: (f: {
      name: string;
      playerSkin: PlayerSkinId;
      treeSkin: TreeSkinId;
      score: number;
      side: Side;
      isChainsaw: boolean;
      alive: boolean;
    }) => void;
    cleanup: () => void;
  } | null>(null);
  const lastBroadcastAtRef = useRef(0);
  const recordedRunKeyRef = useRef<string | null>(null);
  const activeMatchSeedRef = useRef<number | null>(null);
  const matchResetAtRef = useRef<number>(0);

  const coins = profile ? profile.coins : localSave.coins;
  const bestScore = profile ? profile.best_score : localSave.bestScore;
  const unlockedPlayers = profile?.unlocked_players ?? localSave.unlockedPlayers;
  const unlockedTrees = profile?.unlocked_trees ?? localSave.unlockedTrees;
  const equippedPlayer = profile?.equipped_player ?? localSave.equippedPlayer;
  const equippedTree = profile?.equipped_tree ?? localSave.equippedTree;

  const mySkinDef = getPlayerSkin(equippedPlayer);
  const myTreeDef = getTreeSkin(equippedTree);
  const myAvatarUrl = tgBoot.user?.avatarUrl || profile?.avatar_url || mySkinDef.portraitUrl;

  // Boot Supabase profile & optional ?room=CODE invite
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;

    (async () => {
      try {
        const uid = await ensureSignedIn();
        if (!active) return;
        setUserId(uid);

        const synced = await syncTimberProfile({
          displayName: tgBoot.user?.displayName || initialLocal.displayName,
          telegramId: tgBoot.user?.telegramId ?? null,
          username: tgBoot.user?.username ?? null,
          avatarUrl: tgBoot.user?.avatarUrl ?? null,
          hubKey: tgBoot.hubKey,
        });
        if (active && synced) {
          setProfile(synced);
          setDisplayName(synced.display_name);
        }

        if (tgBoot.startRoomCode && active) {
          const room = await joinOnlineRoom({
            code: tgBoot.startRoomCode,
            playerName: synced?.display_name || tgBoot.user?.displayName || initialLocal.displayName,
            playerSkin: synced?.equipped_player || initialLocal.equippedPlayer,
            treeSkin: synced?.equipped_tree || initialLocal.equippedTree,
          });
          if (!active) return;
          const role = room.host_id === uid ? 'host' : 'guest';
          setMyRole(role);
          setActiveRoom(room);
          setMode('online');
          if (room.status === 'waiting') {
            setLobbyOpen(true);
            setScreen('menu');
          } else {
            setLobbyOpen(false);
            setScreen('playing');
          }
        }
      } catch (err) {
        if (active && tgBoot.startRoomCode) {
          setLobbyOpen(true);
          setLobbyError(err instanceof Error ? err.message : 'Gagal bergabung ke room.');
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [initialLocal, tgBoot]);

  // Keep local mirror updated
  useEffect(() => {
    saveLocal({
      displayName,
      bestScore,
      coins,
      unlockedPlayers,
      unlockedTrees,
      equippedPlayer,
      equippedTree,
    });
  }, [displayName, bestScore, coins, unlockedPlayers, unlockedTrees, equippedPlayer, equippedTree]);

  // Subscribe to active online room Postgres updates, Broadcast channel & 1.5s polling fallback
  useEffect(() => {
    if (!activeRoom || !userId) return;
    let active = true;

    const applyRoomSnapshot = (updated: TimberRoomRow) => {
      if (!active) return;
      const isNewRound =
        activeMatchSeedRef.current !== null && updated.seed !== activeMatchSeedRef.current;
      if (activeMatchSeedRef.current === null || isNewRound || updated.status === 'countdown') {
        if (isNewRound || updated.status === 'countdown') {
          matchResetAtRef.current = Date.now();
        }
        activeMatchSeedRef.current = updated.seed;
      }

      setActiveRoom(updated);
      if (updated.status === 'countdown' || updated.status === 'playing') {
        setLobbyOpen(false);
        setScreen('playing');
      }
      if (updated.status === 'finished') {
        setLobbyOpen(false);
        setCountdownText(null);
        if (!gameStateRef.current.gameOver) {
          const stopped = { ...gameStateRef.current, gameOver: true };
          gameStateRef.current = stopped;
          setGameState(stopped);
        }
      }
      const oppName = myRole === 'host' ? updated.guest_name : updated.host_name;
      if (oppName) {
        const dbOppScore = myRole === 'host' ? updated.guest_score : updated.host_score;
        const dbOppAlive = myRole === 'host' ? updated.guest_alive : updated.host_alive;
        const resetRival = isNewRound || updated.status === 'countdown';
        setRivalLive((prev) => ({
          name: oppName,
          playerSkin:
            (myRole === 'host' ? updated.guest_player_skin : updated.host_player_skin) || 'classic',
          treeSkin:
            (myRole === 'host' ? updated.guest_tree_skin : updated.host_tree_skin) || 'pine',
          score: resetRival ? dbOppScore : Math.max(prev?.score ?? 0, dbOppScore),
          side: resetRival ? 'left' : prev?.side ?? 'left',
          isChainsaw: resetRival ? false : prev?.isChainsaw ?? false,
          alive: resetRival ? dbOppAlive : dbOppAlive && (prev?.alive ?? true),
          lastChopAt: resetRival ? 0 : prev?.lastChopAt ?? 0,
        }));
      }
    };

    const channel = subscribeToTimberRoom(activeRoom.id, applyRoomSnapshot);

    const rt = createDuelRealtimeChannel({
      roomCode: activeRoom.code,
      userId,
      onRivalFrame: (rv) => {
        if (Date.now() - matchResetAtRef.current < 800 && (!rv.alive || rv.score > 20)) {
          return;
        }
        setRivalLive((prev) => ({
          ...rv,
          alive: prev ? prev.alive && rv.alive : rv.alive,
          score: Math.max(prev?.score ?? 0, rv.score),
        }));
      },
    });
    duelBroadcastRef.current = rt;

    // Fallback polling in case mobile WebView suspends/misses Realtime WebSocket events
    const pollTimer = window.setInterval(() => {
      if (gameStateRef.current.gameOver && activeRoom.status === 'finished') return;
      void fetchTimberRoomById(activeRoom.id).then((freshRoom) => {
        if (freshRoom) applyRoomSnapshot(freshRoom);
      });
    }, 1500);

    return () => {
      active = false;
      window.clearInterval(pollTimer);
      if (channel) {
        void channel.unsubscribe();
      }
      rt.cleanup();
      duelBroadcastRef.current = null;
    };
  }, [activeRoom?.id, activeRoom?.code, myRole, userId]);

  // Periodic DB score heartbeat during active Online 1v1 match so DB never holds stale 0 scores
  useEffect(() => {
    if (mode !== 'online' || !activeRoom || activeRoom.status !== 'playing' || !myRole) return;
    let lastSentScore = -1;
    const syncTimer = window.setInterval(() => {
      const cur = gameStateRef.current;
      if (cur.gameOver) return;
      if (cur.score !== lastSentScore) {
        lastSentScore = cur.score;
        void syncRoomPlayerProgress({
          roomId: activeRoom.id,
          role: myRole,
          score: cur.score,
          alive: true,
        }).then((updated) => {
          if (updated) setActiveRoom(updated);
        });
      }
    }, 1400);
    return () => window.clearInterval(syncTimer);
  }, [mode, activeRoom?.id, activeRoom?.status, myRole]);

  // Handle Online Countdown -> Playing transition without ever cancelling mid-countdown on room updates!
  const lastStartedRoomStateRef = useRef<string | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (countdownIntervalRef.current !== null) {
        window.clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!activeRoom) return;

    // Safety unlock if room already transitioned to 'playing' before local countdown initialized
    if (activeRoom.status === 'playing' && countdownIntervalRef.current === null && !gameStateRef.current.started) {
      setCountdownText(null);
      const startedState = { ...gameStateRef.current, started: true };
      gameStateRef.current = startedState;
      setGameState(startedState);
      return;
    }

    if (activeRoom.status !== 'countdown') return;
    const key = `${activeRoom.id}:${activeRoom.seed}:countdown`;
    if (lastStartedRoomStateRef.current === key) return;
    lastStartedRoomStateRef.current = key;

    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }

    const fresh = createInitialGameState(activeRoom.seed);
    gameStateRef.current = fresh;
    setGameState(fresh);
    setScreen('playing');
    setLastReward(null);
    recordedRunKeyRef.current = null;

    const oppName = myRole === 'host' ? activeRoom.guest_name : activeRoom.host_name;
    if (oppName) {
      setRivalLive({
        name: oppName,
        playerSkin:
          (myRole === 'host' ? activeRoom.guest_player_skin : activeRoom.host_player_skin) ||
          'classic',
        treeSkin:
          (myRole === 'host' ? activeRoom.guest_tree_skin : activeRoom.host_tree_skin) || 'pine',
        score: 0,
        side: 'left',
        isChainsaw: false,
        alive: true,
        lastChopAt: 0,
      });
    }

    const steps = ['3', '2', '1', 'CHOP!'];
    let idx = 0;
    setCountdownText(steps[0]);
    sfx.playCountdown(false);

    const roomIdSnapshot = activeRoom.id;
    const roleSnapshot = myRole;
    countdownIntervalRef.current = window.setInterval(() => {
      idx += 1;
      if (idx < steps.length) {
        setCountdownText(steps[idx]);
        sfx.playCountdown(idx === steps.length - 1);
      } else {
        if (countdownIntervalRef.current !== null) {
          window.clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = null;
        }
        setCountdownText(null);
        const startedState = { ...gameStateRef.current, started: true };
        gameStateRef.current = startedState;
        setGameState(startedState);
        if (roleSnapshot === 'host') {
          void markRoomPlaying(roomIdSnapshot);
        }
      }
    }, 650);
  }, [activeRoom?.id, activeRoom?.seed, activeRoom?.status, myRole]);

  // 60fps Timer Drain Loop (only when actively playing!)
  useEffect(() => {
    let raf = 0;
    let prev = performance.now();

    const tick = (now: number) => {
      const dt = now - prev;
      prev = now;
      const cur = gameStateRef.current;

      if (
        screen === 'playing' &&
        cur.started &&
        !cur.gameOver &&
        !countdownText &&
        !shopOpen &&
        !lobbyOpen &&
        !leaderboardOpen
      ) {
        const next = tickGameTimer(cur, dt, Date.now());
        if (next !== cur) {
          gameStateRef.current = next;
          setGameState(next);
          if (next.gameOver && !cur.gameOver) {
            sfx.playGameOver();
            telegramHaptic('error');
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [screen, countdownText, shopOpen, lobbyOpen, leaderboardOpen]);

  // Record finished Solo run OR sync Online KO
  useEffect(() => {
    const cur = gameState;
    if (screen !== 'playing' || !cur.gameOver) return;

    if (mode === 'solo') {
      const runKey = `solo:${cur.seed}:${cur.totalChops}:${cur.score}`;
      if (recordedRunKeyRef.current === runKey) return;
      recordedRunKeyRef.current = runKey;

      const earnedTotalCoins = cur.coinsEarned + Math.floor(cur.score / 15);
      if (!isSupabaseConfigured) {
        setLocalSave((prev) => ({
          ...prev,
          bestScore: Math.max(prev.bestScore, cur.score),
          coins: prev.coins + earnedTotalCoins,
        }));
        setLastReward({ xp: cur.score + cur.level * 4, coins: earnedTotalCoins });
        return;
      }

      void recordTimberRun({
        mode: 'solo',
        score: cur.score,
        level: cur.level,
        coins: earnedTotalCoins,
        playerSkin: equippedPlayer,
        treeSkin: equippedTree,
        identity: {
          displayName,
          telegramId: tgBoot.user?.telegramId ?? null,
          username: tgBoot.user?.username ?? null,
          avatarUrl: tgBoot.user?.avatarUrl ?? null,
          hubKey: tgBoot.hubKey,
        },
      }).then((res) => {
        if (res.profile) setProfile(res.profile);
        setLastReward({ xp: res.xpDelta, coins: res.coinsAdded });
      });
    } else if (mode === 'online' && activeRoom && myRole) {
      duelBroadcastRef.current?.sendFrame({
        name: displayName,
        playerSkin: equippedPlayer,
        treeSkin: equippedTree,
        score: cur.score,
        side: cur.playerSide,
        isChainsaw: false,
        alive: false,
      });

      void syncRoomPlayerProgress({
        roomId: activeRoom.id,
        role: myRole,
        score: cur.score,
        alive: false,
        opponentScore: rivalLive?.score ?? 0,
        opponentAlive: rivalLive?.alive ?? true,
      }).then((updated) => {
        if (updated) setActiveRoom(updated);
      });
    }
  }, [
    screen,
    gameState.gameOver,
    mode,
    activeRoom?.id,
    myRole,
    displayName,
    equippedPlayer,
    equippedTree,
    tgBoot.user,
  ]);

  // Claim Online win immediately when rival is KO and we beat their score
  useEffect(() => {
    if (
      screen !== 'playing' ||
      mode !== 'online' ||
      !activeRoom ||
      activeRoom.status === 'finished' ||
      !myRole ||
      !rivalLive ||
      rivalLive.alive
    ) {
      return;
    }
    if (gameState.score > rivalLive.score) {
      void syncRoomPlayerProgress({
        roomId: activeRoom.id,
        role: myRole,
        score: gameState.score,
        alive: !gameState.gameOver,
      }).then((updated) => {
        if (!updated) return;
        setActiveRoom(updated);
        if (updated.status === 'finished' && !gameStateRef.current.gameOver) {
          const stopped = { ...gameStateRef.current, gameOver: true };
          gameStateRef.current = stopped;
          setGameState(stopped);
        }
      });
    }
  }, [screen, mode, activeRoom, myRole, rivalLive, gameState.score, gameState.gameOver]);

  // Record Online XP/Coins once room finishes
  useEffect(() => {
    if (mode !== 'online' || !activeRoom || activeRoom.status !== 'finished' || !myRole) return;
    const key = `online:${activeRoom.id}:${activeRoom.seed}:finished`;
    if (recordedRunKeyRef.current === key) return;
    recordedRunKeyRef.current = key;

    const won =
      activeRoom.winner_role === 'draw' ? null : activeRoom.winner_role === myRole;
    if (won === true) sfx.playLevelUp();

    void recordTimberRun({
      mode: 'online',
      score: gameStateRef.current.score,
      level: gameStateRef.current.level,
      coins: gameStateRef.current.coinsEarned + Math.floor(gameStateRef.current.score / 15),
      playerSkin: equippedPlayer,
      treeSkin: equippedTree,
      won,
      identity: {
        displayName,
        telegramId: tgBoot.user?.telegramId ?? null,
        username: tgBoot.user?.username ?? null,
        avatarUrl: tgBoot.user?.avatarUrl ?? null,
        hubKey: tgBoot.hubKey,
      },
    }).then((res) => {
      if (res.profile) setProfile(res.profile);
      setLastReward({ xp: res.xpDelta, coins: res.coinsAdded });
    });
  }, [
    activeRoom?.status,
    activeRoom?.id,
    activeRoom?.seed,
    mode,
    myRole,
    displayName,
    equippedPlayer,
    equippedTree,
    tgBoot.user,
  ]);

  const handleChop = useCallback(
    (side: Side) => {
      if (screen !== 'playing' || countdownText || shopOpen || lobbyOpen || leaderboardOpen) return;
      if (mode === 'online' && activeRoom?.status === 'waiting') return;

      const cur = gameStateRef.current;
      if (cur.gameOver) return;

      setFlashSide(side);
      window.setTimeout(() => setFlashSide((prev) => (prev === side ? null : prev)), 95);

      const nowMs = Date.now();
      const outcome = applyChop(cur, side, nowMs);
      gameStateRef.current = outcome.state;
      setGameState(outcome.state);

      fxSeqRef.current += 1;
      setChopFx({
        seq: fxSeqRef.current,
        side,
        segment: outcome.choppedSegment,
        segmentBroken: outcome.segmentBroken,
        remainingHp: outcome.remainingHp,
        pointsEarned: outcome.pointsEarned,
        timerBonusMs: outcome.timerBonusMs,
        collectedCoin: outcome.collectedCoin,
        collectedPowerup: outcome.collectedPowerup,
        shreddedBranch: outcome.shreddedBranch,
        shreddedBranchSide: outcome.shreddedBranchSide,
        triggeredChainsaw: outcome.triggeredChainsaw,
        leveledUp: outcome.leveledUp,
        newLevel: outcome.state.level,
        hitBranch: outcome.hitBranch,
        score: outcome.state.score,
      });

      if (outcome.hitBranch) {
        sfx.playGameOver();
        telegramHaptic('error');
      } else {
        sfx.playChop(outcome.state.combo, isChainsawActive(outcome.state, nowMs), !outcome.segmentBroken);
        telegramHaptic('light');
        if (outcome.collectedPowerup) {
          sfx.playPowerup(outcome.collectedPowerup);
          telegramHaptic('medium');
        } else if (outcome.shreddedBranch) {
          sfx.playBranchSnap();
          telegramHaptic('medium');
        } else if (outcome.segmentBroken && outcome.choppedSegment.maxHp >= 2) {
          sfx.playCrackBreak();
          telegramHaptic('medium');
        } else if (outcome.collectedCoin) {
          sfx.playCoin();
        }
        if (outcome.triggeredChainsaw) {
          sfx.playChainsawRev();
          telegramHaptic('medium');
        } else if (outcome.leveledUp) {
          sfx.playLevelUp();
        }
      }

      if (mode === 'online' && duelBroadcastRef.current) {
        const nowPerf = performance.now();
        if (nowPerf - lastBroadcastAtRef.current >= 45 || outcome.hitBranch) {
          lastBroadcastAtRef.current = nowPerf;
          duelBroadcastRef.current.sendFrame({
            name: displayName,
            playerSkin: equippedPlayer,
            treeSkin: equippedTree,
            score: outcome.state.score,
            side: outcome.state.playerSide,
            isChainsaw: isChainsawActive(outcome.state, nowMs),
            alive: !outcome.state.gameOver,
          });
        }
      }
    },
    [
      screen,
      countdownText,
      shopOpen,
      lobbyOpen,
      leaderboardOpen,
      mode,
      activeRoom?.status,
      displayName,
      equippedPlayer,
      equippedTree,
    ],
  );

  const clearCountdownTimer = useCallback(() => {
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    lastStartedRoomStateRef.current = null;
  }, []);

  const startSoloGame = useCallback(() => {
    clearCountdownTimer();
    if (activeRoom && activeRoom.status === 'waiting') {
      void cancelWaitingRoom(activeRoom.id);
    }
    setActiveRoom(null);
    setMyRole(null);
    setRivalLive(null);
    setCountdownText(null);
    setMode('solo');
    setScreen('playing');
    setLastReward(null);
    recordedRunKeyRef.current = null;
    const fresh = createInitialGameState(Math.floor(Math.random() * 9000000) + 1000);
    gameStateRef.current = fresh;
    setGameState(fresh);
  }, [activeRoom, clearCountdownTimer]);

  const returnToMenu = useCallback(() => {
    clearCountdownTimer();
    if (activeRoom && activeRoom.status === 'waiting') {
      void cancelWaitingRoom(activeRoom.id);
    }
    setActiveRoom(null);
    setMyRole(null);
    setRivalLive(null);
    setCountdownText(null);
    setMode('solo');
    setScreen('menu');
    const preview = createInitialGameState(Math.floor(Math.random() * 9000000) + 1000);
    gameStateRef.current = preview;
    setGameState(preview);
  }, [activeRoom, clearCountdownTimer]);

  const goToJorjiHub = useCallback(
    (tab: 'arcade' | 'leaderboard' | 'profile' = 'arcade') => {
      navigateToJorjiHub({
        hubUrl: tgBoot.hubReturnUrl,
        tab,
        displayName,
        telegramId: tgBoot.user?.telegramId ?? profile?.telegram_id ?? null,
        username: tgBoot.user?.username ?? profile?.username ?? null,
        avatarUrl: tgBoot.user?.avatarUrl ?? profile?.avatar_url ?? null,
        hubKey: tgBoot.hubKey,
      });
    },
    [tgBoot, displayName, profile],
  );

  useEffect(() => {
    if (screen === 'playing') {
      return bindTelegramBackButton(true, returnToMenu);
    }
    return bindTelegramBackButton(tgBoot.launchedFromHub, () => goToJorjiHub('arcade'));
  }, [screen, tgBoot.launchedFromHub, returnToMenu, goToJorjiHub]);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (screen === 'playing') {
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          e.preventDefault();
          handleChop('left');
        } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
          e.preventDefault();
          handleChop('right');
        } else if ((e.key === ' ' || e.key === 'Enter') && gameStateRef.current.gameOver && mode === 'solo') {
          e.preventDefault();
          startSoloGame();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, handleChop, mode, startSoloGame]);

  const handleUnlockOrEquip = async (kind: 'player' | 'tree', skinId: string, isUnlocked: boolean) => {
    setShopError(null);
    setShopBusyId(`${kind}:${skinId}`);

    if (!isSupabaseConfigured) {
      setLocalSave((prev) => {
        if (kind === 'player') {
          const pId = skinId as PlayerSkinId;
          return {
            ...prev,
            unlockedPlayers: isUnlocked ? prev.unlockedPlayers : [...prev.unlockedPlayers, pId],
            equippedPlayer: pId,
          };
        }
        const tId = skinId as TreeSkinId;
        return {
          ...prev,
          unlockedTrees: isUnlocked ? prev.unlockedTrees : [...prev.unlockedTrees, tId],
          equippedTree: tId,
        };
      });
      setShopBusyId(null);
      return;
    }

    try {
      const updated = isUnlocked
        ? await equipCosmetic(kind, skinId)
        : await unlockCosmetic(kind, skinId);
      setProfile(updated);
      sfx.playCoin();
    } catch (err) {
      setShopError(err instanceof Error ? err.message : 'Gagal memproses skin.');
    } finally {
      setShopBusyId(null);
    }
  };

  const handleQuickMatch = async () => {
    setLobbyError(null);
    setLobbyBusy(true);
    try {
      const uid = userId || (await ensureSignedIn());
      setUserId(uid);
      const { room, role } = await findOrCreateQuickMatch({
        playerName: displayName,
        playerSkin: equippedPlayer,
        treeSkin: equippedTree,
      });
      setMyRole(role);
      setActiveRoom(room);
      setMode('online');
      if (room.status === 'countdown') {
        setLobbyOpen(false);
        setScreen('playing');
      }
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Gagal mencari match.');
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleCreateRoom = async (isPublic: boolean) => {
    setLobbyError(null);
    setLobbyBusy(true);
    try {
      const uid = userId || (await ensureSignedIn());
      setUserId(uid);
      const room = await createOnlineRoom({
        playerName: displayName,
        playerSkin: equippedPlayer,
        treeSkin: equippedTree,
        isPublic,
      });
      setMyRole('host');
      setActiveRoom(room);
      setMode('online');
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Gagal membuat room.');
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleJoinCode = async (code: string) => {
    setLobbyError(null);
    setLobbyBusy(true);
    try {
      const uid = userId || (await ensureSignedIn());
      setUserId(uid);
      const room = await joinOnlineRoom({
        code,
        playerName: displayName,
        playerSkin: equippedPlayer,
        treeSkin: equippedTree,
      });
      const role = room.host_id === uid ? 'host' : 'guest';
      setMyRole(role);
      setActiveRoom(room);
      setMode('online');
      setLobbyOpen(room.status === 'waiting');
      if (room.status !== 'waiting') {
        setScreen('playing');
      }
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Gagal masuk ke room.');
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleRematch = async () => {
    if (!activeRoom) return;
    try {
      const updated = await requestOnlineRematch(activeRoom.id);
      activeMatchSeedRef.current = updated.seed;
      matchResetAtRef.current = Date.now();
      setRivalLive((prev) =>
        prev ? { ...prev, score: 0, alive: true, isChainsaw: false, lastChopAt: 0 } : prev,
      );
      setActiveRoom(updated);
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Gagal rematch.');
      setLobbyOpen(true);
    }
  };

  const nowUiMs = Date.now();
  const timerPct = Math.max(0, Math.min(100, (gameState.timerMs / gameState.maxTimerMs) * 100));
  const chainsawOn = isChainsawActive(gameState, nowUiMs);
  const feverPct = getFeverDisplayPercent(gameState, nowUiMs);
  const feverCooling = !chainsawOn && (gameState.feverCooldownChops ?? 0) > 0;

  const duelResultLabel = useMemo(() => {
    if (mode !== 'online' || !activeRoom || !myRole) return null;
    const oppName = myRole === 'host' ? activeRoom.guest_name || 'Lawan' : activeRoom.host_name;
    const oppScore = Math.max(
      rivalLive?.score ?? 0,
      myRole === 'host' ? activeRoom.guest_score : activeRoom.host_score,
    );
    if (activeRoom.status !== 'finished') {
      return `KAMU KO! Menunggu ${oppName} selesai...`;
    }
    if (activeRoom.winner_role === 'draw') {
      return `Skor imbang vs ${oppName} (${oppScore} pts)`;
    }
    return activeRoom.winner_role === myRole
      ? `Menang Duel 1v1 vs ${oppName} (${oppScore} pts)`
      : `${oppName} menang (${oppScore} pts)`;
  }, [mode, activeRoom, myRole, rivalLive?.score]);

  const onlineFinished = mode === 'online' && activeRoom?.status === 'finished';
  const modalHeadline = useMemo(() => {
    if (onlineFinished && activeRoom && myRole) {
      if (activeRoom.winner_role === 'draw') return '🤝 SERI 1v1!';
      return activeRoom.winner_role === myRole ? '🏆 KAMU MENANG!' : '💀 KALAH DUEL!';
    }
    return gameState.deathReason === 'timeout' ? 'WAKTU HABIS!' : 'KENA RANTING!';
  }, [onlineFinished, activeRoom, myRole, gameState.deathReason]);

  return (
    <div className="arcade-shell">
      {/* 60fps Living Pixel-Art World Canvas */}
      <TimberCanvas
        gameState={gameState}
        playerSkinId={equippedPlayer}
        treeSkinId={equippedTree}
        chopFx={chopFx}
        previewOnly={screen === 'menu'}
      />

      {/* ==================== MAIN MENU SCREEN ==================== */}
      <AnimatePresence>
        {screen === 'menu' && (
          <motion.div
            className="menu-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.03 }}
            transition={{ duration: 0.22 }}
          >
            <div className="menu-topbar">
              <div className="hud-left-group">
                {tgBoot.launchedFromHub && (
                  <button
                    type="button"
                    className="hub-back-pixel-btn"
                    title="Kembali ke JorjiGame Hub"
                    onClick={() => goToJorjiHub('arcade')}
                  >
                    ◀ HUB
                  </button>
                )}
                <button
                  type="button"
                  className={`hud-card ${tgBoot.launchedFromHub ? 'hud-card-btn' : ''}`}
                  title={tgBoot.launchedFromHub ? 'Lihat Profil di JorjiGame Hub' : 'Terhubung ke JorjiGame Hub'}
                  onClick={() => {
                    if (tgBoot.launchedFromHub) goToJorjiHub('profile');
                  }}
                >
                  <img
                    src={myAvatarUrl}
                    alt={displayName}
                    className="hud-avatar pixel-img"
                    onError={(e) => {
                      e.currentTarget.src = mySkinDef.portraitUrl;
                    }}
                  />
                  <div className="hud-player-text">
                    <div className="hud-name">{displayName}</div>
                    <div className="hud-sub">BEST {bestScore}</div>
                  </div>
                </button>
              </div>

              <div className="hud-right-group">
                <div className="coin-pill">
                  <span className="coin-dot" />
                  <span>{coins}</span>
                </div>
                <button
                  type="button"
                  className="icon-pixel-btn"
                  aria-label="Toggle Sound"
                  onClick={() => {
                    sfx.muted = !muted;
                    setMuted(!muted);
                  }}
                >
                  <IconSound muted={muted} />
                </button>
              </div>
            </div>

            <motion.div
              className="menu-hero"
              initial={{ y: -22, scale: 0.9, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 22 }}
            >
              <motion.img
                src="/assets/ui/logo.png"
                alt="TIMBER RUSH"
                className="menu-logo pixel-img"
                animate={{ y: [0, -5, 0] }}
                transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
              />
              <div className="menu-subtitle">PIXEL LUMBERJACK · 1v1 ONLINE DUEL</div>
            </motion.div>

            <motion.div
              className="menu-card wood-panel"
              initial={{ y: 28, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 340, damping: 26, delay: 0.06 }}
            >
              <motion.button
                whileTap={{ scale: 0.96, y: 2 }}
                type="button"
                className="pixel-btn btn-green full-width big-cta"
                onClick={startSoloGame}
              >
                ▶ PLAY SOLO
              </motion.button>

              <motion.button
                whileTap={{ scale: 0.96, y: 2 }}
                type="button"
                className="pixel-btn btn-gold full-width big-cta"
                onClick={() => setLobbyOpen(true)}
              >
                ⚔ ONLINE 1v1 DUEL
              </motion.button>

              <div className="menu-secondary-row">
                <motion.button
                  whileTap={{ scale: 0.96, y: 2 }}
                  type="button"
                  className="pixel-btn btn-wood"
                  onClick={() => setGuideOpen(true)}
                >
                  CARA MAIN
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.96, y: 2 }}
                  type="button"
                  className="pixel-btn btn-wood"
                  onClick={() => setLeaderboardOpen(true)}
                >
                  TOP RANK
                </motion.button>
              </div>

              <div className="equipped-strip">
                <button
                  type="button"
                  className="equipped-pill"
                  onClick={() => {
                    setShopInitialTab('player');
                    setShopOpen(true);
                  }}
                >
                  <img
                    src={mySkinDef.portraitUrl}
                    alt={mySkinDef.name}
                    className="equipped-mini-img pixel-img"
                  />
                  <div className="equipped-pill-text">
                    <span className="equipped-kicker">PENEBANG ▸</span>
                    <span className="equipped-val">{mySkinDef.name}</span>
                  </div>
                </button>

                <button
                  type="button"
                  className="equipped-pill"
                  onClick={() => {
                    setShopInitialTab('tree');
                    setShopOpen(true);
                  }}
                >
                  <img
                    src={myTreeDef.cardUrl}
                    alt={myTreeDef.name}
                    className="equipped-mini-img pixel-img"
                  />
                  <div className="equipped-pill-text">
                    <span className="equipped-kicker">POHON ▸</span>
                    <span className="equipped-val">{myTreeDef.name}</span>
                  </div>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ==================== FOCUSED GAMEPLAY HUD ==================== */}
      {screen === 'playing' && (
        <>
          <div className="hud-overlay">
            <div className="hud-top-row">
              <div className="hud-left-group">
                <button
                  type="button"
                  className="icon-pixel-btn"
                  aria-label="Main Menu"
                  title="Kembali ke Menu Utama"
                  onClick={returnToMenu}
                >
                  <IconHome />
                </button>
                <div className="hud-card">
                  <img
                    src={myAvatarUrl}
                    alt={displayName}
                    className="hud-avatar pixel-img"
                    onError={(e) => {
                      e.currentTarget.src = mySkinDef.portraitUrl;
                    }}
                  />
                  <div className="hud-player-text">
                    <div className="hud-name">
                      {mode === 'online' ? `YOU: ${gameState.score}` : `LV.${gameState.level}`}
                    </div>
                    <div className="hud-sub">
                      {mode === 'online' ? displayName : `BEST ${bestScore}`}
                    </div>
                  </div>
                </div>
              </div>

              {mode === 'online' && activeRoom && (
                <div className={`live-pill ${rivalLive && !rivalLive.alive ? 'ko' : ''}`}>
                  <span>
                    {rivalLive
                      ? rivalLive.alive
                        ? `VS ${rivalLive.score}`
                        : `KO ${rivalLive.score}`
                      : '1v1 LIVE'}
                  </span>
                  {rivalLive?.name && <span className="live-pill-sub">{rivalLive.name}</span>}
                </div>
              )}

              <div className="hud-right-group">
                <div className="coin-pill">
                  <span className="coin-dot" />
                  <span>{coins + (gameState.gameOver ? 0 : gameState.coinsEarned)}</span>
                </div>
                <button
                  type="button"
                  className="icon-pixel-btn"
                  aria-label="Toggle Sound"
                  onClick={() => {
                    sfx.muted = !muted;
                    setMuted(!muted);
                  }}
                >
                  <IconSound muted={muted} />
                </button>
              </div>
            </div>

            <div className="timer-stack">
              <div className="timer-frame">
                <div
                  className={`timer-fill ${timerPct < 30 ? 'low' : ''}`}
                  style={{ width: `${timerPct}%` }}
                />
              </div>
              <div className="fever-frame">
                <div
                  className={`fever-fill ${chainsawOn ? 'active' : ''}`}
                  style={{ width: `${feverPct}%` }}
                />
                <span className="fever-label">
                  {chainsawOn
                    ? 'CHAINSAW FEVER · SNAP!'
                    : feverCooling
                      ? `FEVER COOLDOWN (${gameState.feverCooldownChops})`
                      : `CHAINSAW FEVER ${feverPct}%`}
                </span>
              </div>
            </div>
          </div>

          {/* Ultra-Focused Full-Height Left/Right Tap Zones (NO bottom nav bar clutter!) */}
          {!gameState.gameOver && !countdownText && (
            <div className="tap-zones">
              <div
                className="tap-half"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleChop('left');
                }}
              >
                <div
                  className={`tap-hint ${gameState.started ? 'subtle' : ''} ${flashSide === 'left' ? 'flash' : ''}`}
                >
                  ◀ CHOP LEFT
                </div>
              </div>
              <div
                className="tap-half"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleChop('right');
                }}
              >
                <div
                  className={`tap-hint ${gameState.started ? 'subtle' : ''} ${flashSide === 'right' ? 'flash' : ''}`}
                >
                  CHOP RIGHT ▶
                </div>
              </div>
            </div>
          )}

          {/* Online 3-2-1-CHOP Spring Countdown */}
          <AnimatePresence>
            {countdownText && (
              <div className="center-overlay">
                <motion.div
                  key={countdownText}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1.1, opacity: 1 }}
                  exit={{ scale: 1.6, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                  className="countdown-num"
                >
                  {countdownText}
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {/* Game Over / Match Summary Spring Modal */}
          <AnimatePresence>
            {(gameState.gameOver || onlineFinished) && (
              <motion.div
                className="center-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <motion.div
                  className="gameover-card wood-panel"
                  initial={{ scale: 0.86, y: 24, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                >
                  <h2 className="gameover-title">{modalHeadline}</h2>

                  {duelResultLabel && <div className="duel-banner">{duelResultLabel}</div>}

                  <div className="gameover-stats">
                    <div className="stat-box">
                      <div className="stat-val">{gameState.score}</div>
                      <div className="stat-lbl">SCORE</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-val">LV.{gameState.level}</div>
                      <div className="stat-lbl">LEVEL</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-val">+{lastReward?.coins ?? gameState.coinsEarned}</div>
                      <div className="stat-lbl">COINS</div>
                    </div>
                  </div>

                  <div className="gameover-actions">
                    {mode === 'online' && activeRoom ? (
                      <>
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          type="button"
                          disabled={activeRoom.status !== 'finished'}
                          onClick={handleRematch}
                          className="pixel-btn btn-green big-cta"
                        >
                          {activeRoom.status === 'finished' ? 'REMATCH 1v1' : 'MENUNGGU LAWAN...'}
                        </motion.button>
                        <button type="button" onClick={returnToMenu} className="pixel-btn btn-wood">
                          MENU UTAMA
                        </button>
                      </>
                    ) : (
                      <>
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          type="button"
                          onClick={startSoloGame}
                          className="pixel-btn btn-green big-cta"
                        >
                          MAIN LAGI
                        </motion.button>
                        <div className="menu-secondary-row">
                          <button
                            type="button"
                            onClick={() => setShopOpen(true)}
                            className="pixel-btn btn-gold"
                          >
                            SKINS
                          </button>
                          <button type="button" onClick={returnToMenu} className="pixel-btn btn-wood">
                            MENU UTAMA
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}

      {/* Modals */}
      <ShopModal
        open={shopOpen}
        initialTab={shopInitialTab}
        coins={coins}
        unlockedPlayers={unlockedPlayers}
        unlockedTrees={unlockedTrees}
        equippedPlayer={equippedPlayer}
        equippedTree={equippedTree}
        busyId={shopBusyId}
        errorMsg={shopError}
        onUnlockOrEquip={handleUnlockOrEquip}
        onClose={() => setShopOpen(false)}
      />

      <OnlineLobbyModal
        open={lobbyOpen}
        playerName={displayName}
        avatarUrl={myAvatarUrl}
        equippedPlayer={equippedPlayer}
        activeWaitingRoom={activeRoom?.status === 'waiting' ? activeRoom : null}
        busy={lobbyBusy}
        errorMsg={lobbyError}
        onQuickMatch={handleQuickMatch}
        onCreateRoom={handleCreateRoom}
        onJoinCode={handleJoinCode}
        onCancelWaiting={returnToMenu}
        onClose={() => setLobbyOpen(false)}
      />

      <LeaderboardModal
        open={leaderboardOpen}
        myProfileId={profile?.id ?? null}
        onClose={() => setLeaderboardOpen(false)}
      />

      <GuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
}
