export type Side = 'left' | 'right';
export type BranchSide = Side | 'none';
export type GameMode = 'solo' | 'online';
export type PowerupType = 'clock' | 'bolt' | 'gem' | null;

export type PlayerSkinId = 'classic' | 'abe' | 'ronin' | 'cyber' | 'viking' | 'king';
export type TreeSkinId = 'pine' | 'sakura' | 'palm' | 'bamboo' | 'birch' | 'redwood';

export interface TrunkSegment {
  id: number;
  branch: BranchSide;
  hasCoin: boolean;
  barkSeed: number;
  hp: number;
  maxHp: number;
  powerup?: PowerupType;
}

export interface GameState {
  seed: number;
  nextSegmentIndex: number;
  segments: TrunkSegment[];
  playerSide: Side;
  score: number;
  level: number;
  combo: number;
  maxCombo: number;
  coinsEarned: number;
  feverCharge: number; // 0..feverRequiredCharge (or 0..100 countdown % while active)
  feverRequiredCharge?: number;
  feverCooldownChops?: number;
  chainsawUntilMs: number;
  lastChopAtMs: number;
  timerMs: number;
  maxTimerMs: number;
  started: boolean;
  gameOver: boolean;
  deathReason: 'branch' | 'timeout' | null;
  totalChops: number;
  segmentsBroken?: number;
  chainsawActivations: number;
}

export interface ChopOutcome {
  state: GameState;
  choppedSegment: TrunkSegment;
  segmentBroken: boolean;
  remainingHp: number;
  pointsEarned: number;
  timerBonusMs: number;
  collectedCoin: boolean;
  collectedPowerup: PowerupType;
  shreddedBranch: boolean;
  shreddedBranchSide: Side | null;
  triggeredChainsaw: boolean;
  leveledUp: boolean;
  hitBranch: boolean;
}

export interface RivalLiveState {
  name: string;
  playerSkin: PlayerSkinId;
  treeSkin: TreeSkinId;
  score: number;
  side: Side;
  isChainsaw: boolean;
  alive: boolean;
  lastChopAt: number;
}
