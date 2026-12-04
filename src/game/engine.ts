import { generateSegmentForIndex } from './rng.js';
import type { ChopOutcome, GameState, PowerupType, Side, TrunkSegment } from './types.js';

export const VISIBLE_SEGMENTS = 14;
export const MAX_TIMER_MS = 6000;
export const CHAINSAW_DURATION_MS = 3400;
export const COMBO_WINDOW_MS = 1050;
export const SEGMENTS_PER_LEVEL = 20;

/**
 * Points per broken trunk start at 10 on Level 1, 11 on Level 2, 12 on Level 3, etc.
 */
export function levelPointValue(level: number): number {
  return 10 + Math.max(0, level - 1);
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

  const chainsawOn = isChainsawActive(state, nowMs);
  const currentBottom = state.segments[0];
  const brokenSoFar = state.segmentsBroken ?? Math.floor(state.totalChops);

  // Check 1: Does current bottom segment already have a branch on the side the player moved to?
  if (currentBottom.branch === side && !chainsawOn) {
    return {
      state: {
        ...state,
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
    const nextSegments = [updatedBottom, ...state.segments.slice(1)];
    const chipPoints = chainsawOn ? 4 : 2;
    const newScore = state.score + chipPoints;

    let nextFever = chainsawOn
      ? state.feverCharge
      : Math.min(100, state.feverCharge + 4 + (newCombo >= 10 ? 1 : 0));
    let nextChainsawUntil = state.chainsawUntilMs;
    let triggeredChainsaw = false;
    let nextActivations = state.chainsawActivations;

    if (!chainsawOn && nextFever >= 100) {
      nextChainsawUntil = nowMs + CHAINSAW_DURATION_MS;
      nextFever = 100;
      triggeredChainsaw = true;
      nextActivations += 1;
    }

    // Normal chip hits on tough armored logs steady the timer; Chainsaw adds 0 base time.
    const timerGain = chainsawOn ? 0 : Math.max(135, 240 - (state.level - 1) * 5);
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
  const nextTopPrev = state.segments[state.segments.length - 1].branch;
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
  let nextSegments = [...state.segments.slice(1), appended];
  let newBottom = nextSegments[0];

  const newBrokenCount = brokenSoFar + 1;
  const newLevel = computeLevel(newBrokenCount);
  const leveledUp = newLevel > state.level;

  // Powerups spawned on chopped segment
  const collectedPowerup: PowerupType = currentBottom.powerup ?? null;
  const boltFeverGain = collectedPowerup === 'bolt' ? 25 : 0;

  let nextFever = chainsawOn
    ? state.feverCharge
    : Math.min(100, state.feverCharge + 5 + (newCombo >= 10 ? 1 : 0) + boltFeverGain);
  let nextChainsawUntil = state.chainsawUntilMs;
  let triggeredChainsaw = false;
  let nextActivations = state.chainsawActivations;

  if (!chainsawOn && nextFever >= 100) {
    nextChainsawUntil = nowMs + CHAINSAW_DURATION_MS;
    nextFever = 100;
    triggeredChainsaw = true;
    nextActivations += 1;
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

  const baseLogPoints = levelPointValue(newLevel);
  const comboBonus = newCombo >= 15 ? 2 : newCombo >= 8 ? 1 : 0;
  const toughScoreBonus = currentBottom.maxHp >= 2 ? currentBottom.maxHp * 3 : 0;
  const powerScoreBonus =
    collectedPowerup === 'gem'
      ? 30
      : collectedPowerup === 'clock'
        ? 25
        : collectedPowerup === 'bolt'
          ? 15
          : 0;
  const snapScoreBonus = shreddedBranch ? 5 : 0;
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

  // Timer gain calculation:
  // - Base normal chop refill (0 during Chainsaw Fever so Fever itself stays balanced)
  // - Breaking tough multi-hit logs (2x..10x) explicitly restores bonus time!
  // - Chrono Leaf ('clock') & Level Up also award clean bonus time!
  const baseTimerGain = chainsawOn ? 0 : Math.max(185, 360 - (newLevel - 1) * 10);
  const toughTimerBonus = currentBottom.maxHp >= 2 ? 180 + currentBottom.maxHp * 55 : 0;
  const clockBonus = collectedPowerup === 'clock' ? 950 : 0;
  const levelUpBonus = leveledUp ? 500 : 0;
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

  if (chainsawOn) {
    const remainingRatio = Math.max(0, (state.chainsawUntilMs - nowMs) / CHAINSAW_DURATION_MS);
    nextFever = Math.round(remainingRatio * 100);
  } else if (state.chainsawUntilMs > 0 && nowMs >= state.chainsawUntilMs && state.feverCharge > 0) {
    nextFever = 0;
  }

  // Smooth readable drain curve, slowed down to 22% gentle tension during Chainsaw Fever!
  const baseDrain = Math.min(2.15, 0.70 + (state.level - 1) * 0.085);
  const effectiveDrain = chainsawOn ? baseDrain * 0.22 : baseDrain;
  const nextTimerMs = Math.max(0, state.timerMs - deltaMs * effectiveDrain);

  if (nextTimerMs <= 0) {
    return {
      ...state,
      timerMs: 0,
      feverCharge: nextFever,
      combo: 0,
      gameOver: true,
      deathReason: 'timeout',
    };
  }

  return {
    ...state,
    timerMs: nextTimerMs,
    feverCharge: nextFever,
  };
}
