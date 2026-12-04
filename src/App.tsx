import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LeaderboardModal } from './components/LeaderboardModal.tsx';
import { OnlineLobbyModal } from './components/OnlineLobbyModal.tsx';
import { ShopModal } from './components/ShopModal.tsx';
import { type ChopFxEvent, TimberCanvas } from './components/TimberCanvas.tsx';
import { getPlayerSkin } from './game/cosmetics.ts';
import { applyChop, createInitialGameState, isChainsawActive, tickGameTimer } from './game/engine.ts';
import { sfx } from './game/sound.ts';
import type {
  GameMode,
  GameState,
  PlayerSkinId,
  RivalLiveState,
  Side,
  TreeSkinId,
} from './game/types.ts';
import {
  cancelWaitingRoom,
  createDuelRealtimeChannel,
  createOnlineRoom,
  ensureSignedIn,
  equipCosmetic,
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
import { initTelegramApp, telegramHaptic } from './lib/telegram.ts';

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

export function App() {
  const tgBoot = useMemo(() => initTelegramApp(), []);
  const initialLocal = useMemo(() => loadLocalSave(), []);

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

  // Modals
  const [shopOpen, setShopOpen] = useState(false);
  const [lobbyOpen, setLobbyOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);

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

  // Authoritative cosmetic & wallet values (Supabase profile merged with local fallback)
  const coins = profile ? profile.coins : localSave.coins;
  const bestScore = Math.max(profile?.best_score ?? 0, localSave.bestScore ?? 0);
  const unlockedPlayers = profile?.unlocked_players ?? localSave.unlockedPlayers;
  const unlockedTrees = profile?.unlocked_trees ?? localSave.unlockedTrees;
  const equippedPlayer = profile?.equipped_player ?? localSave.equippedPlayer;
  const equippedTree = profile?.equipped_tree ?? localSave.equippedTree;

  const mySkinDef = getPlayerSkin(equippedPlayer);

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
          setLobbyOpen(false);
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

  // Subscribe to active online room Postgres updates & Broadcast channel
  useEffect(() => {
    if (!activeRoom || !userId) return;

    const channel = subscribeToTimberRoom(activeRoom.id, (updated) => {
      setActiveRoom(updated);
      if (updated.status === 'countdown' || updated.status === 'playing') {
        setLobbyOpen(false);
      }
      // Update rival snapshot from DB if broadcast hasn't arrived yet
      const oppName = myRole === 'host' ? updated.guest_name : updated.host_name;
      if (oppName) {
        setRivalLive((prev) => ({
          name: oppName,
          playerSkin:
            (myRole === 'host' ? updated.guest_player_skin : updated.host_player_skin) || 'classic',
          treeSkin:
            (myRole === 'host' ? updated.guest_tree_skin : updated.host_tree_skin) || 'pine',
          score: Math.max(
            prev?.score ?? 0,
            myRole === 'host' ? updated.guest_score : updated.host_score,
          ),
          side: prev?.side ?? 'left',
          isChainsaw: prev?.isChainsaw ?? false,
          alive: myRole === 'host' ? updated.guest_alive : updated.host_alive,
          lastChopAt: prev?.lastChopAt ?? 0,
        }));
      }
    });

    const rt = createDuelRealtimeChannel({
      roomCode: activeRoom.code,
      userId,
      onRivalFrame: (rv) => {
        setRivalLive(rv);
      },
    });
    duelBroadcastRef.current = rt;

    return () => {
      if (channel) {
        void channel.unsubscribe();
      }
      rt.cleanup();
      duelBroadcastRef.current = null;
    };
  }, [activeRoom?.id, activeRoom?.code, myRole, userId]);

  // Handle Online Countdown -> Playing transition
  const lastStartedRoomStateRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'countdown') return;
    const key = `${activeRoom.id}:${activeRoom.seed}:countdown`;
    if (lastStartedRoomStateRef.current === key) return;
    lastStartedRoomStateRef.current = key;

    const fresh = createInitialGameState(activeRoom.seed);
    gameStateRef.current = fresh;
    setGameState(fresh);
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

    const interval = window.setInterval(() => {
      idx += 1;
      if (idx < steps.length) {
        setCountdownText(steps[idx]);
        sfx.playCountdown(idx === steps.length - 1);
      } else {
        window.clearInterval(interval);
        setCountdownText(null);
        // Start timer immediately on Online duel start
        const startedState = { ...gameStateRef.current, started: true };
        gameStateRef.current = startedState;
        setGameState(startedState);
        if (myRole === 'host') {
          void markRoomPlaying(activeRoom.id);
        }
      }
    }, 650);

    return () => window.clearInterval(interval);
  }, [activeRoom, myRole]);

  // 60fps Timer Drain Loop
  useEffect(() => {
    let raf = 0;
    let prev = performance.now();

    const tick = (now: number) => {
      const dt = now - prev;
      prev = now;
      const cur = gameStateRef.current;

      if (cur.started && !cur.gameOver && !countdownText && !shopOpen && !lobbyOpen && !leaderboardOpen) {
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
  }, [countdownText, shopOpen, lobbyOpen, leaderboardOpen]);

  // Record finished Solo run OR sync finished Online duel result
  useEffect(() => {
    const cur = gameState;
    if (!cur.gameOver) return;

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
        },
      }).then((res) => {
        if (res.profile) setProfile(res.profile);
        setLastReward({ xp: res.xpDelta, coins: res.coinsAdded });
      });
    } else if (mode === 'online' && activeRoom && myRole) {
      // Broadcast KO and sync to Postgres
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
    gameState.gameOver,
    mode,
    activeRoom?.id,
    myRole,
    displayName,
    equippedPlayer,
    equippedTree,
    tgBoot.user,
  ]);

  // If rival already KO'd and we just passed their score -> claim victory immediately!
  useEffect(() => {
    if (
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
        opponentScore: rivalLive.score,
        opponentAlive: false,
      }).then((updated) => {
        if (updated) setActiveRoom(updated);
      });
    }
  }, [mode, activeRoom, myRole, rivalLive, gameState.score, gameState.gameOver]);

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
      },
    }).then((res) => {
      if (res.profile) setProfile(res.profile);
      setLastReward({ xp: res.xpDelta, coins: res.coinsAdded });
    });
  }, [activeRoom?.status, activeRoom?.id, activeRoom?.seed, mode, myRole, displayName, equippedPlayer, equippedTree, tgBoot.user]);

  const handleChop = useCallback(
    (side: Side) => {
      if (countdownText || shopOpen || lobbyOpen || leaderboardOpen) return;
      if (mode === 'online' && activeRoom?.status === 'waiting') return;

      const cur = gameStateRef.current;
      if (cur.gameOver) return;

      const nowMs = Date.now();
      const outcome = applyChop(cur, side, nowMs);
      gameStateRef.current = outcome.state;
      setGameState(outcome.state);

      fxSeqRef.current += 1;
      setChopFx({
        seq: fxSeqRef.current,
        side,
        segment: outcome.choppedSegment,
        collectedCoin: outcome.collectedCoin,
        shreddedBranch: outcome.shreddedBranch,
        triggeredChainsaw: outcome.triggeredChainsaw,
        hitBranch: outcome.hitBranch,
        score: outcome.state.score,
      });

      if (outcome.hitBranch) {
        sfx.playGameOver();
        telegramHaptic('error');
      } else {
        sfx.playChop(outcome.state.combo, isChainsawActive(outcome.state, nowMs));
        telegramHaptic('light');
        if (outcome.collectedCoin) sfx.playCoin();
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

  const startSoloGame = useCallback(() => {
    if (activeRoom && activeRoom.status === 'waiting') {
      void cancelWaitingRoom(activeRoom.id);
    }
    setActiveRoom(null);
    setMyRole(null);
    setRivalLive(null);
    setCountdownText(null);
    setMode('solo');
    setLastReward(null);
    recordedRunKeyRef.current = null;
    const fresh = createInitialGameState(Math.floor(Math.random() * 9000000) + 1000);
    gameStateRef.current = fresh;
    setGameState(fresh);
  }, [activeRoom]);

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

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
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleChop, mode, startSoloGame]);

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
      setLobbyOpen(false);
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
      setActiveRoom(updated);
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Gagal rematch.');
      setLobbyOpen(true);
    }
  };

  const timerPct = Math.max(0, Math.min(100, (gameState.timerMs / gameState.maxTimerMs) * 100));
  const chainsawOn = isChainsawActive(gameState, Date.now());

  const duelResultLabel = useMemo(() => {
    if (mode !== 'online' || !activeRoom || !myRole) return null;
    if (activeRoom.status !== 'finished') {
      return 'KAMU KO! Menunggu lawan selesai menebang...';
    }
    if (activeRoom.winner_role === 'draw') return 'SERI! Skor sama kuat!';
    return activeRoom.winner_role === myRole ? '🏆 KAMU MENANG DUEL 1v1!' : '💀 LAWAN MENANG DUEL!';
  }, [mode, activeRoom, myRole]);

  return (
    <div className="arcade-shell">
      <TimberCanvas
        gameState={gameState}
        playerSkinId={equippedPlayer}
        treeSkinId={equippedTree}
        chopFx={chopFx}
        rival={mode === 'online' ? rivalLive : null}
      />

      {/* Top HUD */}
      <div className="hud-overlay">
        <div className="hud-top-row">
          <div className="hud-card">
            <img src={mySkinDef.portraitUrl} alt={mySkinDef.name} className="hud-avatar pixel-img" />
            <div className="hud-player-text">
              <div className="hud-name">{displayName}</div>
              <div className="hud-sub">
                LV.{gameState.level} · BEST {bestScore}
              </div>
            </div>
          </div>

          {mode === 'online' && activeRoom && (
            <div className="live-pill">
              1v1
              <br />
              LIVE
            </div>
          )}

          <div className="hud-right-group">
            <div className="coin-pill">
              <span className="coin-dot" />
              <span>{coins}</span>
            </div>
            <button
              type="button"
              className="icon-pixel-btn"
              title="Mute / Unmute"
              onClick={() => {
                sfx.muted = !muted;
                setMuted(!muted);
              }}
            >
              {muted ? 'OFF' : 'SFX'}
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
              style={{ width: `${gameState.feverCharge}%` }}
            />
            <span className="fever-label">
              {chainsawOn ? 'CHAINSAW OVERDRIVE!' : `CHAINSAW FEVER ${gameState.feverCharge}%`}
            </span>
          </div>
        </div>
      </div>

      {/* Left / Right Instant Tap Zones */}
      {!gameState.gameOver && !countdownText && (
        <div className="tap-zones">
          <div
            className="tap-half"
            onPointerDown={(e) => {
              e.preventDefault();
              handleChop('left');
            }}
          >
            <div className={`tap-hint ${gameState.started ? 'subtle' : ''}`}>◀ CHOP LEFT</div>
          </div>
          <div
            className="tap-half"
            onPointerDown={(e) => {
              e.preventDefault();
              handleChop('right');
            }}
          >
            <div className={`tap-hint ${gameState.started ? 'subtle' : ''}`}>CHOP RIGHT ▶</div>
          </div>
        </div>
      )}

      {/* Online Waiting / Countdown Overlay */}
      {countdownText && (
        <div className="center-overlay">
          <div className="countdown-num">{countdownText}</div>
        </div>
      )}

      {/* Game Over / Match Summary Overlay */}
      {gameState.gameOver && (
        <div className="center-overlay">
          <div className="gameover-card">
            <h2 className="gameover-title">
              {gameState.deathReason === 'timeout' ? 'WAKTU HABIS!' : 'KENA RANTING!'}
            </h2>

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
                  <button
                    type="button"
                    disabled={activeRoom.status !== 'finished'}
                    onClick={handleRematch}
                    className="pixel-btn btn-green big-cta"
                  >
                    {activeRoom.status === 'finished' ? 'REMATCH 1v1' : 'MENUNGGU LAWAN...'}
                  </button>
                  <button type="button" onClick={startSoloGame} className="pixel-btn btn-wood">
                    PINDAH KE SOLO
                  </button>
                </>
              ) : (
                <button type="button" onClick={startSoloGame} className="pixel-btn btn-green big-cta">
                  MAIN LAGI (TAP / SPACE)
                </button>
              )}
              <button type="button" onClick={() => setShopOpen(true)} className="pixel-btn btn-gold">
                SKINS &amp; WORLD TREES
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Retro Navigation */}
      <div className="bottom-nav">
        <button
          type="button"
          className={`nav-tab ${mode === 'solo' && !shopOpen && !lobbyOpen && !leaderboardOpen ? 'active' : ''}`}
          onClick={startSoloGame}
        >
          <span>SOLO</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${mode === 'online' || lobbyOpen ? 'active' : ''}`}
          onClick={() => setLobbyOpen(true)}
        >
          <span>ONLINE 1v1</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${shopOpen ? 'active' : ''}`}
          onClick={() => setShopOpen(true)}
        >
          <span>SKINS</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${leaderboardOpen ? 'active' : ''}`}
          onClick={() => setLeaderboardOpen(true)}
        >
          <span>TOP RANK</span>
        </button>
      </div>

      {/* Modals */}
      <ShopModal
        open={shopOpen}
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
        onChangeName={(v) => setDisplayName(v)}
        activeWaitingRoom={activeRoom?.status === 'waiting' ? activeRoom : null}
        busy={lobbyBusy}
        errorMsg={lobbyError}
        onQuickMatch={handleQuickMatch}
        onCreateRoom={handleCreateRoom}
        onJoinCode={handleJoinCode}
        onCancelWaiting={startSoloGame}
        onClose={() => setLobbyOpen(false)}
      />

      <LeaderboardModal
        open={leaderboardOpen}
        myProfileId={profile?.id ?? null}
        onClose={() => setLeaderboardOpen(false)}
      />
    </div>
  );
}
