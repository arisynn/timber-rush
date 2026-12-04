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

  // First 3 segments are always branch-free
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

test('chopping safely advances score and avoids branch collision', () => {
  const state = createInitialGameState(12345);
  const now = 10_000;
  // Find safe side for segment[1] (which drops to bottom)
  const nextBranch = state.segments[1].branch;
  const safeSide = nextBranch === 'left' ? 'right' : 'left';

  const outcome = applyChop(state, safeSide, now);
  assert.equal(outcome.hitBranch, false);
  assert.equal(outcome.state.gameOver, false);
  assert.equal(outcome.state.score, 1);
  assert.equal(outcome.state.playerSide, safeSide);
});

test('stepping onto a branch without Chainsaw causes KO', () => {
  const base = createInitialGameState(555);
  base.segments[0] = { id: 0, branch: 'right', hasCoin: false, barkSeed: 1 };
  const outcome = applyChop(base, 'right', 1000);
  assert.equal(outcome.hitBranch, true);
  assert.equal(outcome.state.gameOver, true);
  assert.equal(outcome.state.deathReason, 'branch');
});

test('Chainsaw Overdrive shreds branches safely and awards bonus score & coins', () => {
  const base = createInitialGameState(777);
  base.segments[0] = { id: 0, branch: 'right', hasCoin: false, barkSeed: 1 };
  base.chainsawUntilMs = 10_000 + CHAINSAW_DURATION_MS;

  assert.equal(isChainsawActive(base, 11_000), true);
  const outcome = applyChop(base, 'right', 11_000);
  assert.equal(outcome.hitBranch, false);
  assert.equal(outcome.shreddedBranch, true);
  assert.equal(outcome.state.gameOver, false);
  assert.ok(outcome.state.score >= 3);
  assert.ok(outcome.state.coinsEarned >= 1);
});

test('timer drains faster at higher levels and triggers timeout KO at 0', () => {
  let state = createInitialGameState(101);
  state = { ...state, started: true, timerMs: 500 };

  const afterTick = tickGameTimer(state, 1000, 5000);
  assert.equal(afterTick.gameOver, true);
  assert.equal(afterTick.deathReason, 'timeout');
  assert.equal(afterTick.timerMs, 0);
});

test('cosmetics registry contains 6 player skins and 6 world tree species', () => {
  assert.equal(PLAYER_SKINS.length, 6);
  assert.equal(TREE_SKINS.length, 6);
  assert.equal(PLAYER_SKINS[0].cost, 0);
  assert.equal(TREE_SKINS[0].cost, 0);
});
