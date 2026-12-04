/**
 * Deterministic 32-bit PRNG (Mulberry32) so Online 1v1 players face
 * the exact same branch, coin, and multi-hit tough-log sequence from room.seed.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateSegmentForIndex(
  seed: number,
  index: number,
  prevBranch: 'left' | 'right' | 'none',
): {
  branch: 'left' | 'right' | 'none';
  hasCoin: boolean;
  barkSeed: number;
  maxHp: number;
} {
  // First 3 trunk segments are always safe 1-hit segments
  if (index < 3) {
    return {
      branch: 'none',
      hasCoin: false,
      barkSeed: (seed + index * 97) >>> 0,
      maxHp: 1,
    };
  }

  const rand = mulberry32((seed ^ Math.imul(index + 1, 2654435761)) >>> 0);
  const rBranch = rand();
  const rCoin = rand();
  const rBark = rand();
  const rTough = rand();
  const rToughRoll = rand();

  // Difficulty scales branch probability from ~46% up to ~74%
  const branchChance = Math.min(0.74, 0.46 + index * 0.0012);
  let branch: 'left' | 'right' | 'none' = 'none';

  if (prevBranch === 'none') {
    if (rBranch < branchChance) {
      branch = rBranch < branchChance * 0.5 ? 'left' : 'right';
    }
  } else {
    // Fairness rule: never immediately put a branch on the opposite side.
    const repeatChance = index > 25 ? 0.24 : 0.1;
    if (rBranch < repeatChance) {
      branch = prevBranch;
    } else {
      branch = 'none';
    }
  }

  // Multi-hit tough trunks (2x -> 3x -> ... -> 10x) scale up as tree height / score climbs!
  let maxHp = 1;
  if (index >= 18) {
    const toughChance = Math.min(0.4, 0.2 + (index - 18) * 0.0014);
    if (rTough < toughChance) {
      if (index < 38) {
        maxHp = 2;
      } else if (index < 65) {
        maxHp = 2 + Math.floor(rToughRoll * 2); // 2..3
      } else if (index < 100) {
        maxHp = 3 + Math.floor(rToughRoll * 3); // 3..5
      } else if (index < 145) {
        maxHp = 4 + Math.floor(rToughRoll * 4); // 4..7
      } else {
        maxHp = 5 + Math.floor(rToughRoll * 6); // 5..10
      }
      maxHp = Math.min(10, Math.max(2, maxHp));
    }
  }

  const hasCoin = rCoin < 0.15;
  return {
    branch,
    hasCoin,
    barkSeed: Math.floor(rBark * 10000),
    maxHp,
  };
}
