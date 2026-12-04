import type { BranchSide, PowerupType } from './types.js';

/**
 * Deterministic 32-bit PRNG (Mulberry32) so Online 1v1 players face
 * the exact same procedural tree, branches, powerups, and multi-hit trunks from room.seed.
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

function hashSeed(seed: number, salt: number): number {
  let h = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

type PhraseKind = 'zigzag' | 'streak' | 'gauntlet' | 'treasure';

/**
 * Generates an 8-segment procedural phrase from room.seed + chunk index,
 * then enforces strict branch fairness so players never hit impossible traps.
 */
export function generateSegmentForIndex(
  seed: number,
  index: number,
  prevBranch: BranchSide,
): {
  branch: BranchSide;
  hasCoin: boolean;
  barkSeed: number;
  maxHp: number;
  powerup: PowerupType;
} {
  // First 3 trunk segments are always safe 1-hit starter logs
  if (index < 3) {
    return {
      branch: 'none',
      hasCoin: false,
      barkSeed: hashSeed(seed, index) % 10000,
      maxHp: 1,
      powerup: null,
    };
  }

  const chunkIdx = Math.floor(index / 8);
  const stepInChunk = index % 8;
  const chunkRand = mulberry32(hashSeed(seed, chunkIdx + 7919));
  const phraseRoll = chunkRand();
  const leadSide: 'left' | 'right' = chunkRand() < 0.5 ? 'left' : 'right';

  let phrase: PhraseKind = 'zigzag';
  if (index < 16) {
    phrase = phraseRoll < 0.6 ? 'zigzag' : 'streak';
  } else if (phraseRoll < 0.34) {
    phrase = 'zigzag';
  } else if (phraseRoll < 0.64) {
    phrase = 'streak';
  } else if (phraseRoll < 0.84) {
    phrase = 'gauntlet';
  } else {
    phrase = 'treasure';
  }

  const rand = mulberry32(hashSeed(seed, index + 104729));
  // Advance 1 warm-up round so Mulberry32 high/low bits are well-mixed
  rand();
  const rBranch = rand();
  const rSide = rand();
  const rCoin = rand();
  const rBark = rand();
  const rTough = rand();
  const rToughRoll = rand();
  const rPower = rand();

  let desired: BranchSide = 'none';
  if (phrase === 'zigzag') {
    // Rhythmic alternating pattern: branch on even beats, safe breath on odd beats
    desired = stepInChunk % 2 === 0 ? (stepInChunk % 4 === 0 ? leadSide : leadSide === 'left' ? 'right' : 'left') : 'none';
    if (desired !== 'none' && index < 14 && rBranch > 0.72) {
      desired = 'none';
    }
  } else if (phrase === 'streak') {
    // Same-side cluster bursts for fast rhythm combos, then clean breath
    if (stepInChunk === 1 || stepInChunk === 2 || stepInChunk === 5 || stepInChunk === 6) {
      desired = rBranch < 0.78 ? (stepInChunk < 4 ? leadSide : leadSide === 'left' ? 'right' : 'left') : 'none';
    }
  } else if (phrase === 'gauntlet') {
    // Armored tough-trunk phrase: spaced branches around heavy 2x..10x segments
    if (stepInChunk === 0 || stepInChunk === 4) {
      desired = rSide < 0.5 ? 'left' : 'right';
    }
  } else {
    // Treasure lane: lighter branch spacing + coin/powerup pickup
    const chance = Math.min(0.55, 0.35 + index * 0.0008);
    if (rBranch < chance) {
      desired = rSide < 0.5 ? 'left' : 'right';
    }
  }

  // Strict Fairness Guard: NEVER place an immediate opposite-side branch trap!
  let branch: BranchSide = desired;
  if (prevBranch === 'left' && branch === 'right') {
    branch = 'none';
  } else if (prevBranch === 'right' && branch === 'left') {
    branch = 'none';
  }

  // Multi-hit tough armored trunks (2x -> 3x -> ... -> 10x) scale smoothly with tree height!
  let maxHp = 1;
  const toughThreshold = phrase === 'gauntlet' ? 14 : 20;
  if (index >= toughThreshold) {
    const baseTough = phrase === 'gauntlet' ? 0.38 : 0.16;
    const toughChance = Math.min(0.46, baseTough + (index - 18) * 0.0012);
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

  // Seeded Powerups & Coins (deterministic for Online 1v1 fairness!)
  let powerup: PowerupType = null;
  if (index >= 10 && maxHp === 1) {
    const powerChance = phrase === 'treasure' ? 0.24 : 0.075;
    if (rPower < powerChance) {
      const subRoll = rand();
      powerup = subRoll < 0.44 ? 'clock' : subRoll < 0.78 ? 'bolt' : 'gem';
    }
  }

  const hasCoin = !powerup && rCoin < (phrase === 'treasure' ? 0.28 : 0.14);

  return {
    branch,
    hasCoin,
    barkSeed: Math.floor(rBark * 10000),
    maxHp,
    powerup,
  };
}
