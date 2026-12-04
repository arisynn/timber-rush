import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyChop,
  CHAINSAW_DURATION_MS,
  createInitialGameState,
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

  // Verify 250 procedural segments deep also match identically for both clients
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

test('multi-hit tough log decrements HP, gives timer bonus on shatter, and scales score by level (10 -> 11 -> 12)', () => {
  const base = createInitialGameState(12345);
  base.timerMs = 2000;
  base.segments[0] = { id: 0, branch: 'none', hasCoin: false, barkSeed: 1, hp: 3, maxHp: 3, powerup: null };
  base.segments[1] = { id: 1, branch: 'none', hasCoin: false, barkSeed: 2, hp: 1, maxHp: 1, powerup: null };
  base.segments[2] = { id: 2, branch: 'none', hasCoin: false, barkSeed: 3, hp: 1, maxHp: 1, powerup: null };

  assert.equal(levelPointValue(1), 10);
  assert.equal(levelPointValue(2), 11);
  assert.equal(levelPointValue(3), 12);

  const hit1 = applyChop(base, 'left', 1000);
  assert.equal(hit1.segmentBroken, false);
  assert.equal(hit1.remainingHp, 2);
  assert.equal(hit1.pointsEarned, 2);
  assert.ok(hit1.timerBonusMs > 0);

  const hit2 = applyChop(hit1.state, 'left', 1200);
  assert.equal(hit2.segmentBroken, false);
  assert.equal(hit2.remainingHp, 1);

  const timerBeforeShatter = hit2.state.timerMs;
  const hit3 = applyChop(hit2.state, 'left', 1400);
  assert.equal(hit3.segmentBroken, true);
  assert.equal(hit3.remainingHp, 0);
  // Shattering 3x tough log gives level 1 base 10 pts + tough bonus AND big extra timer bonus!
  assert.ok(hit3.pointsEarned >= 10);
  assert.ok(hit3.timerBonusMs >= 500);
  assert.ok(hit3.state.timerMs > timerBeforeShatter);

  // Advance across SEGMENTS_PER_LEVEL to verify Level 2 gives 11 base points!
  let cur = createInitialGameState(5555);
  cur.segments = cur.segments.map((s) => ({ ...s, branch: 'none', hp: 1, maxHp: 1, powerup: null }));
  for (let i = 0; i < SEGMENTS_PER_LEVEL - 1; i++) {
    cur.segments[0] = { id: i, branch: 'none', hasCoin: false, barkSeed: i, hp: 1, maxHp: 1, powerup: null };
    cur.segments[1] = { id: i + 1, branch: 'none', hasCoin: false, barkSeed: i + 1, hp: 1, maxHp: 1, powerup: null };
    cur = applyChop(cur, 'left', 2000 + i * 2000).state; // > COMBO_WINDOW so combo stays 1
  }
  cur.segments[0] = { id: 99, branch: 'none', hasCoin: false, barkSeed: 99, hp: 1, maxHp: 1, powerup: null };
  cur.segments[1] = { id: 100, branch: 'right', hasCoin: false, barkSeed: 100, hp: 1, maxHp: 1, powerup: null };
  const levelUpOutcome = applyChop(cur, 'left', 99_999);
  assert.equal(levelUpOutcome.leveledUp, true);
  assert.equal(levelUpOutcome.state.level, 2);
  assert.equal(levelUpOutcome.pointsEarned, 11);
  // Level-Up shockwave should also clear incoming branch on segment[0] for safety
  assert.equal(levelUpOutcome.state.segments[0].branch, 'none');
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

test('Chainsaw Fever snaps branches cleanly AND slows timer drain gently without crashing', () => {
  const base = createInitialGameState(777);
  base.segments[0] = { id: 0, branch: 'right', hasCoin: false, barkSeed: 1, hp: 1, maxHp: 1, powerup: null };
  base.segments[1] = { id: 1, branch: 'none', hasCoin: false, barkSeed: 2, hp: 1, maxHp: 1, powerup: null };
  base.timerMs = 2500;
  base.chainsawUntilMs = 10_000 + CHAINSAW_DURATION_MS;

  assert.equal(isChainsawActive(base, 11_000), true);
  const outcome = applyChop(base, 'right', 11_000);
  assert.equal(outcome.hitBranch, false);
  assert.equal(outcome.shreddedBranch, true);
  assert.equal(outcome.shreddedBranchSide, 'right');
  assert.equal(outcome.state.gameOver, false);
  // Base Chainsaw chop adds zero free timer refill
  assert.equal(outcome.state.timerMs, 2500);

  // During Chainsaw mode, timer drains gently (~22% speed) instead of dropping drastically!
  const normalState = { ...outcome.state, chainsawUntilMs: 0 };
  const afterFeverTick = tickGameTimer(outcome.state, 500, 11_500);
  const afterNormalTick = tickGameTimer(normalState, 500, 11_500);
  assert.ok(afterFeverTick.timerMs < 2500);
  assert.ok(afterFeverTick.timerMs > afterNormalTick.timerMs);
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
