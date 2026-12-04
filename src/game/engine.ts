import { generateSegmentForIndex } from './rng.js';
import type { ChopOutcome, GameState, PowerupType, Side, TrunkSegment } from './types.js';

export const VISIBLE_SEGMENTS = 14;
export const MAX_TIMER_MS = 6000;
export const CHAINSAW_DURATION_MS = 2800;
export const COMBO_WINDOW_MS = 1050;
export const SEGMENTS_PER_LEVEL = 22;
export const FEVER_COOLDOWN_CHOPS = 5;

/**
 * Progressive Fever charge threshold (100 -> 125 -> 150 -> ... -> 225) so Fever
 * triggers repeatedly without creating permanent god-mode uptime.
 */
export function feverRequiredForActivation(activations: number): number {
  return Math.min(225, 100 + Math.max(0, activations) * 25);
}

/**
 * Returns 0..100 percentage for the Chainsaw Fever HUD bar (whether charging or draining).
 */
export function getFeverDisplayPercent(state: GameState, nowMs: number): number {
  if (isChainsawActive(state, nowMs)) {
    return Math.max(0, Math.min(100, Math.round(state.feverCharge)));
  }
  const req = state.feverRequiredCharge ?? feverRequiredForActivation(state.chainsawActivations);
  if (req <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((state.feverCharge / req) * 100)));
}

/**
 * Sub-linear ARCADE GOLD score per broken trunk:
 * Lv.1 = 1, Lv.2-3 = 2, Lv.4-6 = 3, Lv.7-10 = 4, Lv.11+ = 5.
 */
export function levelPointValue(level: number): number {
  if (level <= 1) return 1;
  if (level <= 3) return 2;
  if (level <= 6) return 3;
  if (level <= 10) return 4;
  return 5;
}

export function computeLevel(segmentsBroken: number): number {
  return 1 + Math.floor(Math.max(0, segmentsBroken) / SEGMENTS_PER_LEVEL);
}

export function createInitialGameState(seed: number, startTimerRatio = 1): GameState {
  const cleanSeed = Math.abs(Math.floor(seed)) || 1337;
  const segments: TrunkSegment[] = [];
  let prevBranch: 'left' | 'right' | 'none' = 'none';

  for (let i = 0; i < VISIBLE_SEGMENTS; i++) {
    const gen = generateSegmentForIndex(cleanSeed, i, prevBranch);
    segments.push({
      id: i,
      branch: gen.branch,
      hasCoin: gen.hasCoin,
      barkSeed: gen.barkSeed,
      hp: gen.maxHp,
      maxHp: gen.maxHp,
      powerup: gen.powerup,
    });
    prevBranch = gen.branch;
  }

  return {
    seed: cleanSeed,
    nextSegmentIndex: VISIBLE_SEGMENTS,
    segments,
    playerSide: 'left',
    score: 0,
    level: 1,
    combo: 0,
    maxCombo: 0,
    coinsEarned: 0,
    feverCharge: 0,
    feverRequiredCharge: feverRequiredForActivation(0),
    feverCooldownChops: 0,
    chainsawUntilMs: 0,
    lastChopAtMs: 0,
    timerMs: Math.round(MAX_TIMER_MS * startTimerRatio),
    maxTimerMs: MAX_TIMER_MS,
    started: false,
    gameOver: false,
    deathReason: null,
    totalChops: 0,
    segmentsBroken: 0,
    chainsawActivations: 0,
  };
}

export function isChainsawActive(state: GameState, nowMs: number): boolean {
  return nowMs < state.chainsawUntilMs;
}

export function applyChop(state: GameState, side: Side, nowMs: number): ChopOutcome {
  if (state.gameOver) {
    return {
      state,
      choppedSegment: state.segments[0],
      segmentBroken: false,
      remainingHp: state.segments[0].hp,
      pointsEarned: 0,
      timerBonusMs: 0,
      collectedCoin: false,
      collectedPowerup: null,
      shreddedBranch: false,
      shreddedBranchSide: null,
      triggeredChainsaw: false,
      leveledUp: false,
      hitBranch: false,
    };
  }

  // Handle stale expired chainsawUntilMs defensively even if chop lands before RAF tick
  const chainsawWasExpired = state.chainsawUntilMs > 0 && nowMs >= state.chainsawUntilMs;
  const effectiveChainsawUntil = chainsawWasExpired ? 0 : state.chainsawUntilMs;
  const baseFeverCharge = chainsawWasExpired ? 0 : state.feverCharge;
  const chainsawOn = nowMs < effectiveChainsawUntil;

  let workingSegments = state.segments;
  if (chainsawWasExpired && workingSegments[0].branch === state.playerSide) {
    workingSegments = [{ ...workingSegments[0], branch: 'none' }, ...workingSegments.slice(1)];
  }

  const currentBottom = workingSegments[0];
  const brokenSoFar = state.segmentsBroken ?? Math.floor(state.totalChops);
  const currentCooldown = state.feverCooldownChops ?? 0;
  const currentReq = state.feverRequiredCharge ?? feverRequiredForActivation(state.chainsawActivations);

  // Check 1: Does current bottom segment already have a branch on the side the player moved to?
  if (currentBottom.branch === side && !chainsawOn) {
    return {
      state: {
        ...state,
        segments: workingSegments,
        chainsawUntilMs: effectiveChainsawUntil,
        feverCharge: baseFeverCharge,
        started: true,
        playerSide: side,
        gameOver: true,
        deathReason: 'branch',
        combo: 0,
      },
      choppedSegment: currentBottom,
      segmentBroken: false,
      remainingHp: currentBottom.hp,
      pointsEarned: 0,
      timerBonusMs: 0,
      collectedCoin: false,
      collectedPowerup: null,
      shreddedBranch: false,
      shreddedBranchSide: null,
      triggeredChainsaw: false,
      leveledUp: false,
      hitBranch: true,
    };
  }

  // Combo & Fever progression
  const withinCombo = state.lastChopAtMs > 0 && nowMs - state.lastChopAtMs <= COMBO_WINDOW_MS;
  const newCombo = withinCombo ? state.combo + 1 : 1;
  const newMaxCombo = Math.max(state.maxCombo, newCombo);

  // Damage dealt to bottom trunk segment (Chainsaw deals 2 hits at once!)
  const damage = chainsawOn ? 2 : 1;
  const remainingHp = Math.max(0, currentBottom.hp - damage);
  const segmentBroken = remainingHp === 0;

  // If Chainsaw hits a branch on current segment, snap it off right away!
  const snappedCurrentBranch = chainsawOn && currentBottom.branch === side;

  if (!segmentBroken) {
    // Tough multi-hit log (2x..10x) cracked but not shattered yet!
    const updatedBottom: TrunkSegment = {
      ...currentBottom,
      hp: remainingHp,
      branch: snappedCurrentBranch ? 'none' : currentBottom.branch,
    };
    const nextSegments = [updatedBottom, ...workingSegments.slice(1)];
    const chipPoints = chainsawOn ? 2 : 1;
    const newScore = state.score + chipPoints;

    let nextFever = baseFeverCharge;
    let nextCooldown = currentCooldown;
    let nextChainsawUntil = effectiveChainsawUntil;
    let triggeredChainsaw = false;
    let nextActivations = state.chainsawActivations;
    let nextReq = currentReq;

    if (!chainsawOn) {
      if (nextCooldown > 0) {
        nextCooldown -= 1;
      } else {
        nextFever = Math.min(nextReq, nextFever + 3 + (newCombo >= 10 ? 1 : 0));
      }
      if (nextFever >= nextReq) {
        nextChainsawUntil = nowMs + CHAINSAW_DURATION_MS;
        nextFever = 100;
        triggeredChainsaw = true;
        nextActivations += 1;
        nextCooldown = FEVER_COOLDOWN_CHOPS;
        nextReq = feverRequiredForActivation(nextActivations);
      }
    }

    // Normal chip hits steady the timer; Chainsaw adds 0 base time.
    const timerGain = chainsawOn ? 0 : Math.max(105, 225 - (state.level - 1) * 8);
    const nextTimerMs = Math.min(state.maxTimerMs, state.timerMs + timerGain);

    return {
      state: {
        ...state,
        started: true,
        playerSide: side,
        segments: nextSegments,
        score: newScore,
        combo: newCombo,
        maxCombo: newMaxCombo,
        coinsEarned: state.coinsEarned + (snappedCurrentBranch ? 1 : 0),
        feverCharge: nextFever,
        feverRequiredCharge: nextReq,
        feverCooldownChops: nextCooldown,
        chainsawUntilMs: nextChainsawUntil,
        lastChopAtMs: nowMs,
        timerMs: nextTimerMs,
        totalChops: state.totalChops + 1,
        segmentsBroken: brokenSoFar,
        chainsawActivations: nextActivations,
      },
      choppedSegment: updatedBottom,
      segmentBroken: false,
      remainingHp,
      pointsEarned: chipPoints,
      timerBonusMs: timerGain,
      collectedCoin: snappedCurrentBranch,
      collectedPowerup: null,
      shreddedBranch: snappedCurrentBranch,
      shreddedBranchSide: snappedCurrentBranch ? side : null,
      triggeredChainsaw,
      leveledUp: false,
      hitBranch: false,
    };
  }

  // Segment completely chopped through -> eject log & drop trunk stack!
  const nextTopPrev = workingSegments[workingSegments.length - 1].branch;
  const nextGen = generateSegmentForIndex(state.seed, state.nextSegmentIndex, nextTopPrev);
  const appended: TrunkSegment = {
    id: state.nextSegmentIndex,
    branch: nextGen.branch,
    hasCoin: nextGen.hasCoin,
    barkSeed: nextGen.barkSeed,
    hp: nextGen.maxHp,
    maxHp: nextGen.maxHp,
    powerup: nextGen.powerup,
  };
  let nextSegments = [...workingSegments.slice(1), appended];
  let newBottom = nextSegments[0];

  const newBrokenCount = brokenSoFar + 1;
  const newLevel = computeLevel(newBrokenCount);
  const leveledUp = newLevel > state.level;

  // Powerups spawned on chopped segment
  const collectedPowerup: PowerupType = currentBottom.powerup ?? null;
  const boltFeverGain = collectedPowerup === 'bolt' ? 25 : 0;

  let nextFever = baseFeverCharge;
  let nextCooldown = currentCooldown;
  let nextChainsawUntil = effectiveChainsawUntil;
  let triggeredChainsaw = false;
  let nextActivations = state.chainsawActivations;
  let nextReq = currentReq;

  if (!chainsawOn) {
    if (nextCooldown > 0) {
      nextCooldown -= 1;
      if (boltFeverGain > 0) {
        nextFever = Math.min(nextReq, nextFever + boltFeverGain);
      }
    } else {
      nextFever = Math.min(nextReq, nextFever + 4 + (newCombo >= 10 ? 1 : 0) + boltFeverGain);
    }

    if (nextFever >= nextReq) {
      nextChainsawUntil = nowMs + CHAINSAW_DURATION_MS;
      nextFever = 100;
      triggeredChainsaw = true;
      nextActivations += 1;
      nextCooldown = FEVER_COOLDOWN_CHOPS;
      nextReq = feverRequiredForActivation(nextActivations);
    }
  }

  const chainsawNowActive = nowMs < nextChainsawUntil;
  const snappedIncomingBranch = chainsawNowActive && newBottom.branch === side;
  const shreddedBranch = snappedCurrentBranch || snappedIncomingBranch;
  const shreddedBranchSide: Side | null = shreddedBranch ? side : null;

  if (snappedIncomingBranch) {
    newBottom = { ...newBottom, branch: 'none' };
    nextSegments = [newBottom, ...nextSegments.slice(1)];
  }

  // Level-Up Safety Shockwave clears immediate incoming branch on the bottom segment!
  if (leveledUp && newBottom.branch !== 'none') {
    newBottom = { ...newBottom, branch: 'none' };
    nextSegments = [newBottom, ...nextSegments.slice(1)];
  }

  const baseLogPoints = levelPointValue(newLevel) + (chainsawOn ? 1 : 0);
  const comboBonus = newCombo >= 15 ? 1 : 0;
  const toughScoreBonus = currentBottom.maxHp >= 2 ? Math.min(5, Math.ceil(currentBottom.maxHp / 2)) : 0;
  const powerScoreBonus =
    collectedPowerup === 'gem'
      ? 5
      : collectedPowerup === 'clock'
        ? 3
        : collectedPowerup === 'bolt'
          ? 2
          : 0;
  const snapScoreBonus = shreddedBranch ? 1 : 0;
  const pointsEarned =
    baseLogPoints + comboBonus + toughScoreBonus + powerScoreBonus + snapScoreBonus;
  const newScore = state.score + pointsEarned;

  const toughCoins = currentBottom.maxHp >= 3 ? 1 : 0;
  const gemCoins = collectedPowerup === 'gem' ? 3 : 0;
  const collectedCoin =
    currentBottom.hasCoin || shreddedBranch || toughCoins > 0 || gemCoins > 0;
  const coinDelta =
    (currentBottom.hasCoin ? 1 : 0) + (shreddedBranch ? 1 : 0) + toughCoins + gemCoins;

  // Check 2: After trunk drops, does the new bottom segment hit the player?
  if (newBottom.branch === side && !chainsawNowActive) {
    return {
      state: {
        ...state,
        started: true,
        playerSide: side,
        segments: nextSegments,
        nextSegmentIndex: state.nextSegmentIndex + 1,
        score: newScore,
        level: newLevel,
        combo: 0,
        maxCombo: newMaxCombo,
        coinsEarned: state.coinsEarned + coinDelta,
        feverCharge: nextFever,
        feverRequiredCharge: nextReq,
        feverCooldownChops: nextCooldown,
        chainsawUntilMs: nextChainsawUntil,
        lastChopAtMs: nowMs,
        totalChops: state.totalChops + 1,
        segmentsBroken: newBrokenCount,
        chainsawActivations: nextActivations,
        gameOver: true,
        deathReason: 'branch',
      },
      choppedSegment: currentBottom,
      segmentBroken: true,
      remainingHp: 0,
      pointsEarned,
      timerBonusMs: 0,
      collectedCoin,
      collectedPowerup,
      shreddedBranch,
      shreddedBranchSide,
      triggeredChainsaw,
      leveledUp,
      hitBranch: true,
    };
  }

  // ARCADE GOLD Timer gain calculation:
  const baseTimerGain = chainsawOn ? 0 : Math.max(135, 355 - (newLevel - 1) * 15);
  const toughTimerBonus = currentBottom.maxHp >= 2 ? 150 + currentBottom.maxHp * 42 : 0;
  const clockBonus = collectedPowerup === 'clock' ? 850 : 0;
  const levelUpBonus = leveledUp ? 420 : 0;
  const totalTimerGain = baseTimerGain + toughTimerBonus + clockBonus + levelUpBonus;
  const nextTimerMs = Math.min(state.maxTimerMs, state.timerMs + totalTimerGain);

  return {
    state: {
      ...state,
      started: true,
      playerSide: side,
      segments: nextSegments,
      nextSegmentIndex: state.nextSegmentIndex + 1,
      score: newScore,
      level: newLevel,
      combo: newCombo,
      maxCombo: newMaxCombo,
      coinsEarned: state.coinsEarned + coinDelta,
      feverCharge: nextFever,
      feverRequiredCharge: nextReq,
      feverCooldownChops: nextCooldown,
      chainsawUntilMs: nextChainsawUntil,
      lastChopAtMs: nowMs,
      timerMs: nextTimerMs,
      totalChops: state.totalChops + 1,
      segmentsBroken: newBrokenCount,
      chainsawActivations: nextActivations,
    },
    choppedSegment: currentBottom,
    segmentBroken: true,
    remainingHp: 0,
    pointsEarned,
    timerBonusMs: totalTimerGain,
    collectedCoin,
    collectedPowerup,
    shreddedBranch,
    shreddedBranchSide,
    triggeredChainsaw,
    leveledUp,
    hitBranch: false,
  };
}

export function tickGameTimer(state: GameState, deltaMs: number, nowMs: number): GameState {
  if (!state.started || state.gameOver || deltaMs <= 0) {
    return state;
  }

  const chainsawOn = isChainsawActive(state, nowMs);
  let nextFever = state.feverCharge;
  let nextChainsawUntil = state.chainsawUntilMs;
  let nextSegments = state.segments;

  if (chainsawOn) {
    const remainingRatio = Math.max(0, (state.chainsawUntilMs - nowMs) / CHAINSAW_DURATION_MS);
    nextFever = Math.round(remainingRatio * 100);
  } else if (state.chainsawUntilMs > 0 && nowMs >= state.chainsawUntilMs) {
    // BUGFIX: Reset chainsawUntilMs to 0 so Fever can recharge & activate repeatedly!
    nextFever = 0;
    nextChainsawUntil = 0;
    // Fever Safe-Exit: clear any branch on the player's side of the bottom trunk so exit is fair!
    if (state.segments[0]?.branch === state.playerSide) {
      nextSegments = [{ ...state.segments[0], branch: 'none' }, ...state.segments.slice(1)];
    }
  }

  // ARCADE GOLD smooth drain curve with real endgame urgency & gentle 35% Fever drain!
  const baseDrain = Math.min(3.15, 0.72 + (state.level - 1) * 0.135);
  const effectiveDrain = chainsawOn ? baseDrain * 0.35 : baseDrain;
  const nextTimerMs = Math.max(0, state.timerMs - deltaMs * effectiveDrain);

  if (nextTimerMs <= 0) {
    return {
      ...state,
      segments: nextSegments,
      timerMs: 0,
      feverCharge: nextFever,
      chainsawUntilMs: nextChainsawUntil,
      combo: 0,
      gameOver: true,
      deathReason: 'timeout',
    };
  }

  return {
    ...state,
    segments: nextSegments,
    timerMs: nextTimerMs,
    feverCharge: nextFever,
    chainsawUntilMs: nextChainsawUntil,
  };
}
