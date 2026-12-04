/**
 * Deterministic 32-bit PRNG (Mulberry32) so Online 1v1 players face
 * the exact same branch & coin sequence from a shared room seed.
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
): { branch: 'left' | 'right' | 'none'; hasCoin: boolean; barkSeed: number } {
  // First 3 trunk segments are always branch-free for fair start
  if (index < 3) {
    return {
      branch: 'none',
      hasCoin: false,
      barkSeed: (seed + index * 97) >>> 0,
    };
  }

  const rand = mulberry32((seed ^ Math.imul(index + 1, 2654435761)) >>> 0);
  const rBranch = rand();
  const rCoin = rand();
  const rBark = rand();

  // Difficulty scales branch probability from ~46% up to ~74%
  const branchChance = Math.min(0.74, 0.46 + index * 0.0012);
  let branch: 'left' | 'right' | 'none' = 'none';

  if (prevBranch === 'none') {
    if (rBranch < branchChance) {
      branch = rBranch < branchChance * 0.5 ? 'left' : 'right';
    }
  } else {
    // Fairness rule: never immediately put a branch on the opposite side.
    // Either leave a safe gap ('none'), or occasionally repeat the same side at higher levels.
    const repeatChance = index > 25 ? 0.24 : 0.1;
    if (rBranch < repeatChance) {
      branch = prevBranch;
    } else {
      branch = 'none';
    }
  }

  const hasCoin = rCoin < 0.14;
  return {
    branch,
    hasCoin,
    barkSeed: Math.floor(rBark * 10000),
  };
}
