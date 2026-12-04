import { generateSegmentForIndex } from './rng.js';
import type { ChopOutcome, GameState, Side, TrunkSegment } from './types.js';

export const VISIBLE_SEGMENTS = 10;
export const MAX_TIMER_MS = 5000;
// Nerfed Chainsaw Fever: shorter, earned only at 100% Fever, NEVER adds time!
export const CHAINSAW_DURATION_MS = 3200;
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
      hp: gen.maxHp,
      maxHp: gen.maxHp,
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
  return 1 + Math.floor(score / 25);
}

export function applyChop(state: GameState, side: Side, nowMs: number): ChopOutcome {
  if (state.gameOver) {
    return {
      state,
      choppedSegment: state.segments[0],
      segmentBroken: false,
      remainingHp: state.segments[0].hp,
      collectedCoin: false,
      shreddedBranch: false,
      shreddedBranchSide: null,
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
      segmentBroken: false,
      remainingHp: currentBottom.hp,
      collectedCoin: false,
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
    // Tough multi-hit log (2x..10x) chipped but not broken yet!
    const updatedBottom: TrunkSegment = {
      ...currentBottom,
      hp: remainingHp,
      branch: snappedCurrentBranch ? 'none' : currentBottom.branch,
    };
    const nextSegments = [updatedBottom, ...state.segments.slice(1)];
    const scoreDelta = chainsawOn ? 2 : 1;
    const newScore = state.score + scoreDelta;
    const newLevel = computeLevel(newScore);
    const leveledUp = newLevel > state.level;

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

    // NERF: Chainsaw Overdrive adds ZERO time! Normal hits on tough logs give moderate time.
    const timerGain = chainsawOn ? 0 : Math.max(115, 225 - (newLevel - 1) * 7);
    const nextTimerMs = Math.min(state.maxTimerMs, state.timerMs + timerGain);

    return {
      state: {
        ...state,
        started: true,
        playerSide: side,
        segments: nextSegments,
        score: newScore,
        level: newLevel,
        combo: newCombo,
        maxCombo: newMaxCombo,
        coinsEarned: state.coinsEarned + (snappedCurrentBranch ? 1 : 0),
        feverCharge: nextFever,
        chainsawUntilMs: nextChainsawUntil,
        lastChopAtMs: nowMs,
        timerMs: nextTimerMs,
        totalChops: state.totalChops + 1,
        chainsawActivations: nextActivations,
      },
      choppedSegment: updatedBottom,
      segmentBroken: false,
      remainingHp,
      collectedCoin: snappedCurrentBranch,
      shreddedBranch: snappedCurrentBranch,
      shreddedBranchSide: snappedCurrentBranch ? side : null,
      triggeredChainsaw,
      leveledUp,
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
  };
  let nextSegments = [...state.segments.slice(1), appended];
  let newBottom = nextSegments[0];

  // Check if Fever triggers right on this chop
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

  const chainsawNowActive = nowMs < nextChainsawUntil;
  const snappedIncomingBranch = chainsawNowActive && newBottom.branch === side;
  const shreddedBranch = snappedCurrentBranch || snappedIncomingBranch;
  const shreddedBranchSide: Side | null = shreddedBranch ? side : null;

  // If Chainsaw shreds the incoming branch on the dropped bottom segment, physically remove it!
  if (snappedIncomingBranch) {
    newBottom = { ...newBottom, branch: 'none' };
    nextSegments = [newBottom, ...nextSegments.slice(1)];
  }

  const toughBonus = currentBottom.maxHp >= 3 ? 1 : 0;
  const scoreDelta = (chainsawOn ? 2 : 1) + (shreddedBranch ? 1 : 0);
  const newScore = state.score + scoreDelta;
  const newLevel = computeLevel(newScore);
  const leveledUp = newLevel > state.level;

  const collectedCoin = currentBottom.hasCoin || shreddedBranch || toughBonus > 0;
  const coinDelta = (currentBottom.hasCoin ? 1 : 0) + (shreddedBranch ? 1 : 0) + toughBonus;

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
        chainsawActivations: nextActivations,
        gameOver: true,
        deathReason: 'branch',
      },
      choppedSegment: currentBottom,
      segmentBroken: true,
      remainingHp: 0,
      collectedCoin,
      shreddedBranch,
      shreddedBranchSide,
      triggeredChainsaw,
      leveledUp,
      hitBranch: true,
    };
  }

  // NERF: During Chainsaw Overdrive, chopping adds ZERO timer refill!
  const timerGain = chainsawOn ? 0 : Math.max(155, 345 - (newLevel - 1) * 13);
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
    segmentBroken: true,
    remainingHp: 0,
    collectedCoin,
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

  // NERF: Timer STILL drains during Chainsaw Overdrive (no free pause/refill!).
  const baseDrain = Math.min(3.4, 0.92 + (state.level - 1) * 0.16 + state.score * 0.0022);
  const effectiveDrain = chainsawOn ? baseDrain * 0.85 : baseDrain;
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
