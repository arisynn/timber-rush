import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyChop,
  CHAINSAW_DURATION_MS,
  createInitialGameState,
  FEVER_COOLDOWN_CHOPS,
  feverRequiredForActivation,
  getFeverDisplayPercent,
  isChainsawActive,
  levelPointValue,
  SEGMENTS_PER_LEVEL,
  tickGameTimer,
} from '../src/game/engine.js';
import { PLAYER_SKINS, TREE_SKINS } from '../src/game/cosmetics.js';
import { generateSegmentForIndex } from '../src/game/rng.js';

test('deterministic procedural seed produces identical trees & powerups across Online 1v1 clients', () => {
  const s1 = createInitialGameState(424242);
  const s2 = createInitialGameState(424242);
  assert.deepEqual(s1.segments, s2.segments);
  assert.equal(s1.segments[0].branch, 'none');
  assert.equal(s1.segments[1].branch, 'none');
  assert.equal(s1.segments[2].branch, 'none');

  let p1: 'left' | 'right' | 'none' = 'none';
  let p2: 'left' | 'right' | 'none' = 'none';
  for (let i = 0; i < 250; i++) {
    const a = generateSegmentForIndex(424242, i, p1);
    const b = generateSegmentForIndex(424242, i, p2);
    assert.deepEqual(a, b);
    p1 = a.branch;
    p2 = b.branch;
  }
});

test('branch generator never creates impossible opposite-side consecutive branches', () => {
  let prev: 'left' | 'right' | 'none' = 'none';
  for (let i = 0; i < 500; i++) {
    const seg = generateSegmentForIndex(998877, i, prev);
    if (prev === 'left') {
      assert.notEqual(seg.branch, 'right', `Opposite branch trap at index ${i}`);
    } else if (prev === 'right') {
      assert.notEqual(seg.branch, 'left', `Opposite branch trap at index ${i}`);
    }
    prev = seg.branch;
  }
});

test('high-height segments spawn multi-hit tough logs scaling from 2x up to 10x and powerups', () => {
  let maxSeen = 1;
  let powerupsSeen = 0;
  let prev: 'left' | 'right' | 'none' = 'none';
  for (let i = 0; i < 300; i++) {
    const seg = generateSegmentForIndex(777123, i, prev);
    maxSeen = Math.max(maxSeen, seg.maxHp);
    if (seg.powerup) powerupsSeen += 1;
    assert.ok(seg.maxHp >= 1 && seg.maxHp <= 10);
    prev = seg.branch;
  }
  assert.ok(maxSeen >= 5, `Expected multi-hit tough logs at high height, got maxHp=${maxSeen}`);
  assert.ok(powerupsSeen >= 3, `Expected deterministic powerups, got ${powerupsSeen}`);
});

test('ARCADE GOLD sub-linear level scoring, tough log timer bonus, and level-up shockwave', () => {
  assert.equal(levelPointValue(1), 1);
  assert.equal(levelPointValue(2), 2);
  assert.equal(levelPointValue(3), 2);
  assert.equal(levelPointValue(4), 3);
  assert.equal(levelPointValue(7), 4);
  assert.equal(levelPointValue(11), 5);
  assert.equal(levelPointValue(20), 5);

  const base = createInitialGameState(12345);
  base.timerMs = 2000;
  base.segments[0] = { id: 0, branch: 'none', hasCoin: false, barkSeed: 1, hp: 3, maxHp: 3, powerup: null };
  base.segments[1] = { id: 1, branch: 'none', hasCoin: false, barkSeed: 2, hp: 1, maxHp: 1, powerup: null };
  base.segments[2] = { id: 2, branch: 'none', hasCoin: false, barkSeed: 3, hp: 1, maxHp: 1, powerup: null };

  const hit1 = applyChop(base, 'left', 1000);
  assert.equal(hit1.segmentBroken, false);
  assert.equal(hit1.remainingHp, 2);
  assert.equal(hit1.pointsEarned, 1);

  const hit2 = applyChop(hit1.state, 'left', 1200);
  const timerBeforeShatter = hit2.state.timerMs;
  const hit3 = applyChop(hit2.state, 'left', 1400);
  assert.equal(hit3.segmentBroken, true);
  // Lv.1 base (1) + tough ceil(3/2)=2 -> 3 pts + juicy timer bonus!
  assert.equal(hit3.pointsEarned, 3);
  assert.ok(hit3.timerBonusMs >= 450);
  assert.ok(hit3.state.timerMs > timerBeforeShatter);

  // Advance across SEGMENTS_PER_LEVEL to verify Level 2 gives 2 base points + clears incoming branch
  let cur = createInitialGameState(5555);
  for (let i = 0; i < SEGMENTS_PER_LEVEL - 1; i++) {
    cur.segments[0] = { id: i, branch: 'none', hasCoin: false, barkSeed: i, hp: 1, maxHp: 1, powerup: null };
    cur.segments[1] = { id: i + 1, branch: 'none', hasCoin: false, barkSeed: i + 1, hp: 1, maxHp: 1, powerup: null };
    cur = applyChop(cur, 'left', 2000 + i * 2000).state;
  }
  cur.segments[0] = { id: 99, branch: 'none', hasCoin: false, barkSeed: 99, hp: 1, maxHp: 1, powerup: null };
  cur.segments[1] = { id: 100, branch: 'right', hasCoin: false, barkSeed: 100, hp: 1, maxHp: 1, powerup: null };
  const levelUpOutcome = applyChop(cur, 'left', 99_999);
  assert.equal(levelUpOutcome.leveledUp, true);
  assert.equal(levelUpOutcome.state.level, 2);
  assert.equal(levelUpOutcome.pointsEarned, 2);
  assert.equal(levelUpOutcome.state.segments[0].branch, 'none');
});

test('Chainsaw Fever activates MULTIPLE times, resets cleanly, and clears Safe-Exit branch', () => {
  let state = createInitialGameState(8888);
  let now = 1000;

  // Trigger Fever #1 (needs 100 charge)
  let triggeredFirst = false;
  for (let i = 0; i < 30 && !triggeredFirst; i++) {
    state.segments[0] = { id: i, branch: 'none', hasCoin: false, barkSeed: i, hp: 1, maxHp: 1, powerup: null };
    state.segments[1] = { id: i + 1, branch: 'none', hasCoin: false, barkSeed: i + 1, hp: 1, maxHp: 1, powerup: null };
    const out = applyChop(state, 'left', now);
    state = out.state;
    if (out.triggeredChainsaw) triggeredFirst = true;
    now += 200;
  }
  assert.equal(triggeredFirst, true);
  assert.equal(state.chainsawActivations, 1);
  assert.equal(state.feverRequiredCharge, feverRequiredForActivation(1)); // 125
  assert.equal(isChainsawActive(state, now), true);

  // Place a dangerous branch on player's side right as Fever expires -> Safe Exit must clear it!
  state.segments[0] = { id: 500, branch: 'left', hasCoin: false, barkSeed: 1, hp: 1, maxHp: 1, powerup: null };
  now = state.chainsawUntilMs + 50;
  state = tickGameTimer(state, 16, now);

  assert.equal(state.chainsawUntilMs, 0, 'chainsawUntilMs MUST reset to 0 after Fever ends');
  assert.equal(state.feverCharge, 0);
  assert.equal(state.segments[0].branch, 'none', 'Safe-Exit must clear branch on player side');

  // Verify subsequent chops during cooldown decrement cooldown, then recharge Fever WITHOUT resetting to 0!
  for (let c = 0; c < FEVER_COOLDOWN_CHOPS; c++) {
    now += 150;
    state.segments[0] = { id: 600 + c, branch: 'none', hasCoin: false, barkSeed: c, hp: 1, maxHp: 1, powerup: null };
    state.segments[1] = { id: 601 + c, branch: 'none', hasCoin: false, barkSeed: c, hp: 1, maxHp: 1, powerup: null };
    state = applyChop(state, 'left', now).state;
    state = tickGameTimer(state, 16, now + 16);
  }
  assert.equal(state.feverCooldownChops, 0);

  // Now chop & tick repeatedly until Fever #2 triggers!
  let triggeredSecond = false;
  for (let i = 0; i < 40 && !triggeredSecond; i++) {
    now += 180;
    state.segments[0] = { id: 700 + i, branch: 'none', hasCoin: false, barkSeed: i, hp: 1, maxHp: 1, powerup: null };
    state.segments[1] = { id: 701 + i, branch: 'none', hasCoin: false, barkSeed: i, hp: 1, maxHp: 1, powerup: null };
    const out = applyChop(state, 'left', now);
    state = out.state;
    if (out.triggeredChainsaw) {
      triggeredSecond = true;
      break;
    }
    // Tick timer every frame — previously this wiped feverCharge back to 0!
    state = tickGameTimer(state, 16, now + 16);
    assert.ok(state.feverCharge > 0, 'feverCharge must persist across ticks after Fever #1');
    assert.ok(getFeverDisplayPercent(state, now + 16) > 0);
  }
  assert.equal(triggeredSecond, true, 'Chainsaw Fever #2 must trigger cleanly');
  assert.equal(state.chainsawActivations, 2);
});

test('powerups award clock time, bolt fever, and gem coins deterministically', () => {
  const base = createInitialGameState(222);
  base.timerMs = 2000;
  base.feverCharge = 20;
  base.segments[0] = { id: 0, branch: 'none', hasCoin: false, barkSeed: 1, hp: 1, maxHp: 1, powerup: 'clock' };
  base.segments[1] = { id: 1, branch: 'none', hasCoin: false, barkSeed: 2, hp: 1, maxHp: 1, powerup: 'bolt' };
  base.segments[2] = { id: 2, branch: 'none', hasCoin: false, barkSeed: 3, hp: 1, maxHp: 1, powerup: 'gem' };
  base.segments[3] = { id: 3, branch: 'none', hasCoin: false, barkSeed: 4, hp: 1, maxHp: 1, powerup: null };

  const c = applyChop(base, 'left', 1000);
  assert.equal(c.collectedPowerup, 'clock');
  assert.ok(c.timerBonusMs >= 1000);

  const b = applyChop(c.state, 'left', 1200);
  assert.equal(b.collectedPowerup, 'bolt');
  assert.ok(b.state.feverCharge >= c.state.feverCharge + 25);

  const g = applyChop(b.state, 'left', 1400);
  assert.equal(g.collectedPowerup, 'gem');
  assert.ok(g.state.coinsEarned >= b.state.coinsEarned + 3);
});

test('stepping onto a branch without Chainsaw causes KO', () => {
  const base = createInitialGameState(555);
  base.segments[0] = { id: 0, branch: 'right', hasCoin: false, barkSeed: 1, hp: 1, maxHp: 1, powerup: null };
  const outcome = applyChop(base, 'right', 1000);
  assert.equal(outcome.hitBranch, true);
  assert.equal(outcome.state.gameOver, true);
  assert.equal(outcome.state.deathReason, 'branch');
});

test('Pure Chainsaw Fever only grants fast 2x chop (slices x2 in 1 hit) and branch immunity without extra score/timer gimmicks', () => {
  const base = createInitialGameState(777);
  base.segments[0] = { id: 0, branch: 'right', hasCoin: false, barkSeed: 1, hp: 2, maxHp: 2, powerup: null };
  base.segments[1] = { id: 1, branch: 'none', hasCoin: false, barkSeed: 2, hp: 1, maxHp: 1, powerup: null };
  base.timerMs = 2500;
  base.chainsawUntilMs = 10_000 + CHAINSAW_DURATION_MS;

  assert.equal(isChainsawActive(base, 11_000), true);
  // Cuts x2 tough trunk in 1 single chop AND survives branch on right side!
  const outcome = applyChop(base, 'right', 11_000);
  assert.equal(outcome.hitBranch, false);
  assert.equal(outcome.segmentBroken, true);
  assert.equal(outcome.remainingHp, 0);
  assert.equal(outcome.shreddedBranch, true);
  assert.equal(outcome.state.gameOver, false);
  // No extra Fever score/coin inflation: same base Lv.1 (1) + tough ceil(2/2) (1) = 2 pts, 0 coins!
  assert.equal(outcome.pointsEarned, 2);
  assert.equal(outcome.state.coinsEarned, 0);
  // x2 tough log must NOT award extra toughTimerBonus (only base Lv.1 timer gain = 355ms)
  assert.equal(outcome.timerBonusMs, 355);

  // Normal timer drain applies identically during Fever (no timer slow-mo gimmick)
  const normalState = { ...outcome.state, chainsawUntilMs: 0 };
  const afterFeverTick = tickGameTimer(outcome.state, 500, 11_500);
  const afterNormalTick = tickGameTimer(normalState, 500, 11_500);
  assert.equal(afterFeverTick.timerMs, afterNormalTick.timerMs);
});

test('timer triggers timeout KO at 0', () => {
  let state = createInitialGameState(101);
  state = { ...state, started: true, timerMs: 500 };

  const afterTick = tickGameTimer(state, 1000, 5000);
  assert.equal(afterTick.gameOver, true);
  assert.equal(afterTick.deathReason, 'timeout');
  assert.equal(afterTick.timerMs, 0);
});

test('cosmetics registry contains 6 player skins and 6 world tree species with cardUrl', () => {
  assert.equal(PLAYER_SKINS.length, 6);
  assert.equal(TREE_SKINS.length, 6);
  for (const t of TREE_SKINS) {
    assert.ok(t.cardUrl.startsWith('/assets/trees/card_'));
  }
});
