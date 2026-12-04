import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyChop,
  CHAINSAW_DURATION_MS,
  createInitialGameState,
  isChainsawActive,
  tickGameTimer,
} from '../src/game/engine.js';
import { PLAYER_SKINS, TREE_SKINS } from '../src/game/cosmetics.js';
import { generateSegmentForIndex } from '../src/game/rng.js';

test('deterministic seeded PRNG produces identical trees across Online 1v1 clients', () => {
  const s1 = createInitialGameState(424242);
  const s2 = createInitialGameState(424242);
  assert.deepEqual(s1.segments, s2.segments);
  assert.equal(s1.segments[0].branch, 'none');
  assert.equal(s1.segments[1].branch, 'none');
  assert.equal(s1.segments[2].branch, 'none');
});

test('branch generator never creates impossible opposite-side consecutive branches', () => {
  let prev: 'left' | 'right' | 'none' = 'none';
  for (let i = 0; i < 400; i++) {
    const seg = generateSegmentForIndex(998877, i, prev);
    if (prev === 'left') {
      assert.notEqual(seg.branch, 'right', `Opposite branch trap at index ${i}`);
    } else if (prev === 'right') {
      assert.notEqual(seg.branch, 'left', `Opposite branch trap at index ${i}`);
    }
    prev = seg.branch;
  }
});

test('high-height segments spawn multi-hit tough logs scaling from 2x up to 10x', () => {
  let maxSeen = 1;
  let prev: 'left' | 'right' | 'none' = 'none';
  for (let i = 0; i < 260; i++) {
    const seg = generateSegmentForIndex(777123, i, prev);
    maxSeen = Math.max(maxSeen, seg.maxHp);
    assert.ok(seg.maxHp >= 1 && seg.maxHp <= 10);
    prev = seg.branch;
  }
  assert.ok(maxSeen >= 5, `Expected multi-hit tough logs at high height, got maxHp=${maxSeen}`);
});

test('multi-hit tough log decrements HP per chop before breaking and dropping trunk', () => {
  const base = createInitialGameState(12345);
  base.segments[0] = { id: 0, branch: 'none', hasCoin: false, barkSeed: 1, hp: 3, maxHp: 3 };
  base.segments[1] = { id: 1, branch: 'none', hasCoin: false, barkSeed: 2, hp: 1, maxHp: 1 };

  const hit1 = applyChop(base, 'left', 1000);
  assert.equal(hit1.segmentBroken, false);
  assert.equal(hit1.remainingHp, 2);
  assert.equal(hit1.state.segments[0].id, 0);
  assert.equal(hit1.state.score, 1);

  const hit2 = applyChop(hit1.state, 'left', 1200);
  assert.equal(hit2.segmentBroken, false);
  assert.equal(hit2.remainingHp, 1);

  const hit3 = applyChop(hit2.state, 'left', 1400);
  assert.equal(hit3.segmentBroken, true);
  assert.equal(hit3.remainingHp, 0);
  assert.equal(hit3.state.segments[0].id, 1);
});

test('stepping onto a branch without Chainsaw causes KO', () => {
  const base = createInitialGameState(555);
  base.segments[0] = { id: 0, branch: 'right', hasCoin: false, barkSeed: 1, hp: 1, maxHp: 1 };
  const outcome = applyChop(base, 'right', 1000);
  assert.equal(outcome.hitBranch, true);
  assert.equal(outcome.state.gameOver, true);
  assert.equal(outcome.state.deathReason, 'branch');
});

test('Chainsaw Fever snaps branches cleanly AND nerfed to add ZERO time', () => {
  const base = createInitialGameState(777);
  base.segments[0] = { id: 0, branch: 'right', hasCoin: false, barkSeed: 1, hp: 1, maxHp: 1 };
  base.timerMs = 2500;
  base.chainsawUntilMs = 10_000 + CHAINSAW_DURATION_MS;

  assert.equal(isChainsawActive(base, 11_000), true);
  const outcome = applyChop(base, 'right', 11_000);
  assert.equal(outcome.hitBranch, false);
  assert.equal(outcome.shreddedBranch, true);
  assert.equal(outcome.shreddedBranchSide, 'right');
  assert.equal(outcome.state.gameOver, false);
  // NERF CHECK: chopping in Chainsaw mode must NOT add time!
  assert.equal(outcome.state.timerMs, 2500);

  // NERF CHECK: timer MUST STILL DRAIN during Chainsaw mode!
  const afterTick = tickGameTimer(outcome.state, 500, 11_500);
  assert.ok(afterTick.timerMs < 2500, 'Timer should still drain during nerfed Chainsaw mode');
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
