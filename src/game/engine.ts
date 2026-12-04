import { generateSegmentForIndex } from './rng.js';
import type { ChopOutcome, GameState, Side, TrunkSegment } from './types.js';

export const VISIBLE_SEGMENTS = 10;
export const MAX_TIMER_MS = 5000;
export const CHAINSAW_DURATION_MS = 4500;
export const COMBO_WINDOW_MS = 950;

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
    chainsawActivations: 0,
  };
}

export function isChainsawActive(state: GameState, nowMs: number): boolean {
  return nowMs < state.chainsawUntilMs;
}

export function computeLevel(score: number): number {
  return 1 + Math.floor(score / 20);
}

export function applyChop(state: GameState, side: Side, nowMs: number): ChopOutcome {
  if (state.gameOver) {
    return {
      state,
      choppedSegment: state.segments[0],
      collectedCoin: false,
      shreddedBranch: false,
      triggeredChainsaw: false,
      leveledUp: false,
      hitBranch: false,
    };
  }

  const chainsawOn = isChainsawActive(state, nowMs);
  const currentBottom = state.segments[0];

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
      collectedCoin: false,
      shreddedBranch: false,
      triggeredChainsaw: false,
      leveledUp: false,
      hitBranch: true,
    };
  }

  // Chop succeeds: advance trunk stack and append next seeded segment
  const nextTopPrev = state.segments[state.segments.length - 1].branch;
  const nextGen = generateSegmentForIndex(state.seed, state.nextSegmentIndex, nextTopPrev);
  const appended: TrunkSegment = {
    id: state.nextSegmentIndex,
    branch: nextGen.branch,
    hasCoin: nextGen.hasCoin,
    barkSeed: nextGen.barkSeed,
  };
  const nextSegments = [...state.segments.slice(1), appended];
  const newBottom = nextSegments[0];

  // Combo & Fever progression
  const withinCombo = state.lastChopAtMs > 0 && nowMs - state.lastChopAtMs <= COMBO_WINDOW_MS;
  const newCombo = withinCombo ? state.combo + 1 : 1;
  const newMaxCombo = Math.max(state.maxCombo, newCombo);

  const shreddedBranch = chainsawOn && (currentBottom.branch === side || newBottom.branch === side);
  const scoreDelta = (chainsawOn ? 2 : 1) + (shreddedBranch ? 1 : 0);
  const newScore = state.score + scoreDelta;
  const newLevel = computeLevel(newScore);
  const leveledUp = newLevel > state.level;

  const collectedCoin = currentBottom.hasCoin || shreddedBranch;
  const coinDelta = (currentBottom.hasCoin ? 1 : 0) + (shreddedBranch ? 1 : 0);

  let nextFever = chainsawOn ? 100 : Math.min(100, state.feverCharge + 5 + Math.min(4, Math.floor(newCombo / 5)));
  let nextChainsawUntil = state.chainsawUntilMs;
  let triggeredChainsaw = false;
  let nextActivations = state.chainsawActivations;

  // Trigger Chainsaw Overdrive when Fever hits 100% OR every even level-up (Lv 2, 4, 6...)!
  if (!chainsawOn && (nextFever >= 100 || (leveledUp && newLevel % 2 === 0))) {
    nextChainsawUntil = nowMs + CHAINSAW_DURATION_MS;
    nextFever = 100;
    triggeredChainsaw = true;
    nextActivations += 1;
  }

  // Check 2: After trunk slides down, does the new bottom segment hit the player?
  const chainsawNowActive = nowMs < nextChainsawUntil;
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
        chainsawActivations: nextActivations,
        gameOver: true,
        deathReason: 'branch',
      },
      choppedSegment: currentBottom,
      collectedCoin,
      shreddedBranch,
      triggeredChainsaw,
      leveledUp,
      hitBranch: true,
    };
  }

  // Refill timer on successful chop (tapers gradually at higher levels)
  const timerGain = Math.max(175, 390 - (newLevel - 1) * 14);
  const nextTimerMs = Math.min(state.maxTimerMs, state.timerMs + timerGain);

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
      chainsawActivations: nextActivations,
    },
    choppedSegment: currentBottom,
    collectedCoin,
    shreddedBranch,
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
    const boostedTimer = Math.min(state.maxTimerMs, state.timerMs + deltaMs * 0.45);
    return {
      ...state,
      feverCharge: nextFever,
      timerMs: boostedTimer,
    };
  }

  // If chainsaw just ended, reset fever meter cleanly
  if (state.chainsawUntilMs > 0 && nowMs >= state.chainsawUntilMs && state.feverCharge === 100) {
    nextFever = 0;
  }

  // Drain gets faster every level (and slightly faster as score climbs)
  const drainRate = Math.min(3.3, 0.88 + (state.level - 1) * 0.16 + state.score * 0.0022);
  const nextTimerMs = Math.max(0, state.timerMs - deltaMs * drainRate);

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
