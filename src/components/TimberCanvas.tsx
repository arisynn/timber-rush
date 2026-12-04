import { useEffect, useRef } from 'react';
import { getPlayerSkin, getTreeSkin, type PlayerSkinDef, type TreeSkinDef } from '../game/cosmetics.js';
import { isChainsawActive, levelPointValue } from '../game/engine.js';
import type { GameState, PlayerSkinId, PowerupType, RivalLiveState, Side, TreeSkinId, TrunkSegment } from '../game/types.js';

interface FlyingLog {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  life: number;
}

interface FlyingBranch {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  side: Side;
  life: number;
}

interface SlashFlash {
  x: number;
  y: number;
  side: Side;
  life: number;
  maxLife: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  scale: number;
  life: number;
}

export interface ChopFxEvent {
  seq: number;
  side: Side;
  segment: TrunkSegment;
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
  newLevel: number;
  hitBranch: boolean;
  score: number;
}

interface TimberCanvasProps {
  gameState: GameState;
  playerSkinId: PlayerSkinId;
  treeSkinId: TreeSkinId;
  chopFx: ChopFxEvent | null;
  rival: RivalLiveState | null;
  previewOnly?: boolean;
}

/**
 * Draws an organic, tapered 16-bit pixel-art tree bough with species-specific foliage.
 */
function drawOrganicBranch(
  ctx: CanvasRenderingContext2D,
  attachX: number,
  attachY: number,
  segW: number,
  side: Side,
  tree: TreeSkinDef,
  snappedEnd = false,
) {
  ctx.save();
  ctx.translate(attachX, attachY);
  const dir = side === 'left' ? -1 : 1;
  ctx.scale(dir, 1);

  const bLen = Math.round(segW * 1.18);

  // If snapped flying branch, show splintered pale wood core at the left base
  if (snappedEnd) {
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(-5, -8, 8, 16);
    ctx.fillStyle = tree.woodCore;
    ctx.fillRect(-3, -6, 6, 12);
    ctx.fillStyle = tree.woodRing;
    ctx.fillRect(-2, -3, 3, 6);
  }

  // Tapered stepped bough arm (thick near trunk, curving slightly upward & thinner at tip)
  const segs = [
    { x: -2, y: -7, w: Math.round(bLen * 0.34), h: 15 },
    { x: Math.round(bLen * 0.28), y: -8, w: Math.round(bLen * 0.34), h: 12 },
    { x: Math.round(bLen * 0.56), y: -9, w: Math.round(bLen * 0.32), h: 9 },
  ];

  // Dark outline first
  ctx.fillStyle = '#1b1410';
  segs.forEach((s) => ctx.fillRect(s.x - 2, s.y - 2, s.w + 4, s.h + 4));
  // Bark shadow, base, and top highlight
  segs.forEach((s) => {
    ctx.fillStyle = tree.barkDark;
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.fillStyle = tree.barkBase;
    ctx.fillRect(s.x, s.y, s.w, Math.max(4, s.h - 4));
    ctx.fillStyle = tree.barkLight;
    ctx.fillRect(s.x, s.y, s.w, 3);
  });

  // Species-specific lush pixel foliage clusters
  const fx = Math.round(bLen * 0.42);
  if (tree.id === 'sakura') {
    const puffs = [
      { x: fx + 8, y: -18, w: 34, h: 20, c: tree.leafDark },
      { x: fx + 28, y: -12, w: 34, h: 18, c: tree.leafDark },
      { x: fx + 10, y: -20, w: 30, h: 16, c: tree.leafMain },
      { x: fx + 30, y: -14, w: 28, h: 14, c: tree.leafMain },
      { x: fx + 16, y: -22, w: 18, h: 8, c: tree.leafHighlight },
      { x: fx + 36, y: -15, w: 14, h: 6, c: tree.leafHighlight },
    ];
    ctx.fillStyle = '#1b1410';
    puffs.slice(0, 2).forEach((p) => ctx.fillRect(p.x - 2, p.y - 2, p.w + 4, p.h + 4));
    puffs.forEach((p) => {
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x, p.y, p.w, p.h);
    });
  } else if (tree.id === 'palm') {
    // Arching palm frond blades + coconut pair near trunk
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(6, 2, 16, 14);
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(8, 4, 12, 10);
    ctx.fillStyle = '#8b5a2b';
    ctx.fillRect(10, 5, 4, 4);

    for (let i = 0; i < 4; i++) {
      const lx = fx - 4 + i * 15;
      const ly = -16 + i * 3;
      ctx.fillStyle = '#1b1410';
      ctx.fillRect(lx - 2, ly - 2, 20, 14);
      ctx.fillStyle = tree.leafDark;
      ctx.fillRect(lx, ly, 16, 10);
      ctx.fillStyle = tree.leafMain;
      ctx.fillRect(lx, ly, 14, 7);
      ctx.fillStyle = tree.leafHighlight;
      ctx.fillRect(lx + 2, ly, 10, 3);
    }
  } else {
    // Tiered evergreen / bamboo / birch / redwood needle & leaf fronds
    const tiers = [
      { x: fx - 2, y: -15, w: 46, h: 12 },
      { x: fx + 10, y: -23, w: 44, h: 11 },
      { x: fx + 26, y: -12, w: 38, h: 12 },
      { x: fx + 20, y: -28, w: 26, h: 8 },
    ];
    ctx.fillStyle = '#1b1410';
    tiers.forEach((t) => ctx.fillRect(t.x - 2, t.y - 2, t.w + 4, t.h + 4));
    tiers.forEach((t) => {
      ctx.fillStyle = tree.leafDark;
      ctx.fillRect(t.x, t.y, t.w, t.h);
      ctx.fillStyle = tree.leafMain;
      ctx.fillRect(t.x + 2, t.y, t.w - 4, Math.max(4, t.h - 4));
      ctx.fillStyle = tree.leafHighlight;
      ctx.fillRect(t.x + 4, t.y, Math.max(8, t.w - 14), 3);
    });
  }

  ctx.restore();
}

function drawTrunkSegment(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  segW: number,
  segH: number,
  seg: TrunkSegment,
  tree: TreeSkinDef,
  isBottom: boolean,
  playerSide: Side,
  nowMs: number,
) {
  const isTough = seg.maxHp > 1;

  // Outer pixel outline
  ctx.fillStyle = '#1b1410';
  ctx.fillRect(x - 3, y, segW + 6, segH);

  // 5-tone cylindrical bark lighting
  ctx.fillStyle = tree.barkDark;
  ctx.fillRect(x, y, segW, segH);
  ctx.fillStyle = tree.barkMidDark;
  ctx.fillRect(x + 4, y, segW - 10, segH);
  ctx.fillStyle = tree.barkBase;
  ctx.fillRect(x + 8, y, segW - 22, segH);
  ctx.fillStyle = tree.barkLight;
  ctx.fillRect(x + 14, y, Math.round(segW * 0.24), segH);
  // Bright center grain ridge
  ctx.fillStyle = tree.woodCore;
  ctx.globalAlpha = 0.16;
  ctx.fillRect(x + 20, y, 6, segH);
  ctx.globalAlpha = 1;

  if (tree.isSegmentedBamboo) {
    ctx.fillStyle = tree.barkDark;
    ctx.fillRect(x - 2, y + segH - 6, segW + 4, 6);
    ctx.fillStyle = tree.barkLight;
    ctx.fillRect(x, y + segH - 8, segW, 2);
  } else if (tree.isBirchStriped) {
    ctx.fillStyle = tree.barkDark;
    const off = (seg.barkSeed % 12) + 5;
    ctx.fillRect(x + 4, y + off, 20, 4);
    ctx.fillRect(x + segW - 28, y + ((off + 18) % Math.max(12, segH - 10)), 18, 4);
    ctx.fillRect(x + 18, y + segH - 12, 14, 3);
  } else {
    // Deep textured vertical bark fissures
    ctx.fillStyle = tree.barkDark;
    const s1 = (seg.barkSeed % 3) * 10 + 12;
    const s2 = ((seg.barkSeed >> 2) % 3) * 10 + 44;
    ctx.fillRect(x + s1, y + 6, 4, segH - 14);
    ctx.fillRect(x + Math.min(segW - 14, s2), y + 12, 4, segH - 18);
    ctx.fillStyle = tree.barkLight;
    ctx.fillRect(x + s1 + 4, y + 8, 2, segH - 18);
  }

  // Tough Multi-Hit Trunk visual armor bands + progressive cracks + ×HP badge!
  if (isTough) {
    // Ironbark reinforced bands
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x - 4, y + 2, segW + 8, 7);
    ctx.fillRect(x - 4, y + segH - 9, segW + 8, 7);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(x - 2, y + 4, segW + 4, 3);
    ctx.fillRect(x - 2, y + segH - 7, segW + 4, 3);

    // Progressive axe notch & jagged glowing fissure cracks as HP drops
    const damageDone = seg.maxHp - seg.hp;
    if (damageDone > 0) {
      const dmgRatio = damageDone / seg.maxHp;
      const notchW = Math.round(12 + dmgRatio * (segW * 0.4));
      const notchX = playerSide === 'left' ? x : x + segW - notchW;
      ctx.fillStyle = '#1b1410';
      ctx.fillRect(notchX, y + Math.round(segH * 0.4), notchW, 13);
      ctx.fillStyle = tree.woodCore;
      ctx.fillRect(
        notchX + (playerSide === 'left' ? 0 : 2),
        y + Math.round(segH * 0.44),
        Math.max(4, notchW - 2),
        8,
      );

      // Jagged zig-zag crack lines spreading across the trunk face
      ctx.strokeStyle = '#1b1410';
      ctx.lineWidth = dmgRatio > 0.6 ? 4 : 3;
      ctx.beginPath();
      ctx.moveTo(x + segW * 0.25, y + 8);
      ctx.lineTo(x + segW * 0.42, y + segH * 0.34);
      ctx.lineTo(x + segW * 0.33, y + segH * 0.62);
      ctx.lineTo(x + segW * 0.52, y + segH - 8);
      ctx.stroke();

      if (dmgRatio >= 0.34) {
        ctx.beginPath();
        ctx.moveTo(x + segW * 0.72, y + 10);
        ctx.lineTo(x + segW * 0.56, y + segH * 0.46);
        ctx.lineTo(x + segW * 0.68, y + segH - 10);
        ctx.stroke();
      }

      // Hot glowing amber fissure core as trunk nears breaking point
      if (dmgRatio >= 0.45) {
        ctx.strokeStyle = seg.hp === 1 ? '#fef08a' : '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x + segW * 0.25, y + 8);
        ctx.lineTo(x + segW * 0.42, y + segH * 0.34);
        ctx.lineTo(x + segW * 0.33, y + segH * 0.62);
        ctx.stroke();
      }
    }

    // Crisp ×HP pixel badge on trunk center
    const badgeW = seg.hp >= 10 ? 48 : 38;
    const badgeH = 22;
    const bx = Math.round(x + segW * 0.5 - badgeW * 0.5);
    const by = Math.round(y + segH * 0.5 - badgeH * 0.5);
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(bx - 2, by - 2, badgeW + 4, badgeH + 4);
    ctx.fillStyle = isBottom ? '#dc2626' : '#b45309';
    ctx.fillRect(bx, by, badgeW, badgeH);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(bx, by, badgeW, 3);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`x${seg.hp}`, x + segW * 0.5, by + 16);
  }

  // Branch attached smoothly into trunk side
  if (seg.branch !== 'none') {
    const attachX = seg.branch === 'left' ? x + 2 : x + segW - 2;
    const attachY = y + Math.round(segH * 0.48);
    drawOrganicBranch(ctx, attachX, attachY, segW, seg.branch, tree, false);
  }

  // Animated gleaming Timber Coin on safe side
  if (seg.hasCoin) {
    const coinSide: Side = seg.branch === 'left' ? 'right' : 'left';
    const cx = coinSide === 'left' ? x - 30 : x + segW + 30;
    const bob = Math.sin(nowMs * 0.007 + seg.id) * 3;
    const cy = y + segH * 0.5 + bob;
    const spinW = Math.max(7, Math.round(Math.abs(Math.cos(nowMs * 0.005 + seg.id)) * 18));

    ctx.fillStyle = '#1b1410';
    ctx.fillRect(Math.round(cx - spinW / 2 - 2), Math.round(cy - 11), spinW + 4, 22);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(Math.round(cx - spinW / 2), Math.round(cy - 9), spinW, 18);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(Math.round(cx - spinW / 2 + 2), Math.round(cy - 7), Math.max(2, Math.round(spinW * 0.45)), 8);
  }

  // Deterministic Seeded Powerup Pickups ('clock' +Time, 'bolt' +Fever, 'gem' +3 Coins)
  if (seg.powerup) {
    const pSide: Side = seg.branch === 'left' ? 'right' : 'left';
    const px = pSide === 'left' ? x - 34 : x + segW + 34;
    const bob = Math.sin(nowMs * 0.008 + seg.id) * 4;
    const py = y + segH * 0.5 + bob;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(Math.round(px - 13), Math.round(py - 13), 26, 26);

    if (seg.powerup === 'clock') {
      ctx.fillStyle = '#0891b2';
      ctx.fillRect(Math.round(px - 11), Math.round(py - 11), 22, 22);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(Math.round(px - 9), Math.round(py - 9), 18, 18);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(Math.round(px - 2), Math.round(py - 6), 4, 8);
      ctx.fillRect(Math.round(px - 2), Math.round(py), 7, 3);
    } else if (seg.powerup === 'bolt') {
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(Math.round(px - 11), Math.round(py - 11), 22, 22);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(Math.round(px - 9), Math.round(py - 9), 18, 18);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(Math.round(px - 1), Math.round(py - 7), 6, 4);
      ctx.fillRect(Math.round(px - 5), Math.round(py - 3), 8, 4);
      ctx.fillRect(Math.round(px - 3), Math.round(py + 1), 6, 6);
    } else {
      ctx.fillStyle = '#059669';
      ctx.fillRect(Math.round(px - 11), Math.round(py - 11), 22, 22);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(Math.round(px - 8), Math.round(py - 8), 16, 16);
      ctx.fillStyle = '#d1fae5';
      ctx.fillRect(Math.round(px - 4), Math.round(py - 6), 6, 6);
    }
  }
}

function drawLumberjack(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  side: Side,
  skin: PlayerSkinDef,
  swingRatio: number,
  isChainsaw: boolean,
  isDead: boolean,
  nowMs: number,
  scale = 1,
) {
  ctx.save();
  ctx.translate(cx, groundY);
  ctx.scale(scale, scale);

  if (isDead) {
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(-22, -50, 44, 50);
    ctx.fillRect(-16, -58, 32, 10);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-19, -47, 38, 45);
    ctx.fillRect(-13, -55, 26, 10);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-16, -45, 26, 40);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-9, -35, 18, 4);
    ctx.fillRect(-2, -42, 4, 20);
    ctx.restore();
    return;
  }

  const dir = side === 'left' ? 1 : -1;
  ctx.scale(dir, 1);

  // Subtle squash & stretch motion-graphic bounce on chop!
  const squashX = swingRatio > 0 ? 1 + swingRatio * 0.1 : 1;
  const squashY = swingRatio > 0 ? 1 - swingRatio * 0.08 : 1;
  const bob = isChainsaw ? Math.sin(nowMs * 0.09) * 1.6 : Math.sin(nowMs * 0.006) * 1.2;
  ctx.translate(0, bob);
  ctx.scale(squashX, squashY);

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(-20, -4, 40, 7);

  // Chainsaw overdrive aura glow
  if (isChainsaw) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.fillRect(-24, -84, 52, 84);
  }

  // Legs & rugged boots
  ctx.fillStyle = '#1b1410';
  ctx.fillRect(-13, -20, 11, 18);
  ctx.fillRect(2, -20, 11, 18);
  ctx.fillStyle = '#334155';
  ctx.fillRect(-11, -18, 7, 11);
  ctx.fillRect(4, -18, 7, 11);
  ctx.fillStyle = '#5c3317';
  ctx.fillRect(-12, -8, 10, 6);
  ctx.fillRect(3, -8, 12, 6);

  // Torso (Plaid flannel / armored coat + suspenders)
  ctx.fillStyle = '#1b1410';
  ctx.fillRect(-17, -48, 34, 30);
  ctx.fillStyle = skin.bodyColor;
  ctx.fillRect(-15, -46, 30, 26);
  // Plaid / accent stripe pattern
  ctx.fillStyle = skin.accentColor;
  ctx.fillRect(-15, -36, 30, 5);
  ctx.fillRect(-15, -26, 30, 4);
  ctx.fillRect(-8, -46, 5, 26);
  ctx.fillRect(4, -46, 5, 26);
  // Belt buckle
  ctx.fillStyle = '#1b1410';
  ctx.fillRect(-15, -23, 30, 4);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(0, -23, 6, 4);

  // Head
  ctx.fillStyle = '#1b1410';
  ctx.fillRect(-15, -72, 30, 26);
  ctx.fillStyle = skin.skinColor;
  ctx.fillRect(-13, -70, 26, 22);
  // Nose highlight & determined brow + eye
  ctx.fillStyle = '#e5b08a';
  ctx.fillRect(9, -60, 5, 5);
  ctx.fillStyle = '#1b1410';
  ctx.fillRect(2, -65, 9, 2);
  ctx.fillRect(4, -62, 5, 5);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(5, -62, 2, 2);

  if (skin.hatStyle === 'visor') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-3, -65, 17, 9);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(-1, -63, 14, 5);
    ctx.fillStyle = '#cffafe';
    ctx.fillRect(2, -63, 7, 2);
  }

  // Rich sculpted beard
  if (skin.beardColor) {
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(-14, -56, 28, 12);
    ctx.fillStyle = skin.beardColor;
    ctx.fillRect(-12, -55, 24, 10);
    ctx.fillRect(-6, -46, 16, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(1, -53, 7, 2);
  }

  // Headgear
  if (skin.hatStyle === 'beanie') {
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(-16, -80, 32, 13);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-14, -78, 28, 10);
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(-16, -72, 32, 5);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-4, -85, 8, 5);
  } else if (skin.hatStyle === 'tophat') {
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(-14, -95, 28, 25);
    ctx.fillRect(-21, -73, 42, 7);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-12, -93, 24, 21);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-9, -93, 6, 21);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-12, -77, 24, 4);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-19, -71, 38, 3);
  } else if (skin.hatStyle === 'kasa') {
    ctx.fillStyle = '#1b1410';
    ctx.beginPath();
    ctx.moveTo(0, -90);
    ctx.lineTo(-27, -67);
    ctx.lineTo(27, -67);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(0, -86);
    ctx.lineTo(-23, -69);
    ctx.lineTo(23, -69);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ca8a04';
    ctx.fillRect(-23, -71, 46, 3);
  } else if (skin.hatStyle === 'visor') {
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(-15, -80, 30, 12);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-13, -78, 26, 9);
    ctx.fillRect(6, -73, 14, 4);
  } else if (skin.hatStyle === 'horns') {
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(-16, -80, 32, 13);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-14, -78, 28, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-22, -88, 7, 13);
    ctx.fillRect(15, -88, 7, 13);
  } else if (skin.hatStyle === 'crown') {
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(-16, -87, 32, 19);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-14, -77, 28, 8);
    ctx.fillRect(-14, -85, 6, 8);
    ctx.fillRect(-3, -87, 6, 10);
    ctx.fillRect(8, -85, 6, 8);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-2, -75, 4, 4);
  }

  // Tool Arm (Real curved pixel Lumberjack Axe OR Roaring Chainsaw)
  ctx.save();
  ctx.translate(6, -34);
  const swingAngle = isChainsaw
    ? Math.sin(nowMs * 0.16) * 0.08
    : swingRatio > 0
      ? -1.15 + (1 - swingRatio) * 1.85
      : -0.45;
  ctx.rotate(swingAngle);

  // Forearm sleeve & glove
  ctx.fillStyle = skin.bodyColor;
  ctx.fillRect(-4, -5, 14, 9);
  ctx.fillStyle = skin.skinColor;
  ctx.fillRect(7, -4, 7, 7);

  if (isChainsaw) {
    // Roaring pixel chainsaw with dark outline, engine body, handle, bar & spinning teeth
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(2, -13, 24, 21);
    ctx.fillRect(24, -7, 32, 12);
    ctx.fillStyle = skin.chainsawColor;
    ctx.fillRect(4, -11, 20, 17);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(6, -9, 10, 6);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(24, -5, 30, 8);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(26, -3, 24, 3);
    // Spinning chainsaw chain teeth
    ctx.fillStyle = '#fef08a';
    const toothOff = Math.floor(nowMs / 35) % 6;
    for (let tx = 26 + toothOff; tx < 52; tx += 6) {
      ctx.fillRect(tx, -8, 3, 3);
      ctx.fillRect(tx, 3, 3, 3);
    }
  } else {
    // Authentic curved Lumberjack Axe!
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(4, -5, 32, 9);
    ctx.fillStyle = '#c88d55';
    ctx.fillRect(6, -3, 28, 5);
    ctx.fillStyle = '#e7ba87';
    ctx.fillRect(6, -3, 28, 2);

    // Curved axe head (pointing downward/forward to chop!)
    ctx.fillStyle = '#1b1410';
    ctx.beginPath();
    ctx.moveTo(24, -10);
    ctx.lineTo(38, -10);
    ctx.lineTo(42, 10);
    ctx.lineTo(30, 14);
    ctx.lineTo(22, 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = skin.axeHeadColor;
    ctx.beginPath();
    ctx.moveTo(26, -8);
    ctx.lineTo(36, -8);
    ctx.lineTo(39, 8);
    ctx.lineTo(31, 11);
    ctx.lineTo(25, 4);
    ctx.closePath();
    ctx.fill();

    // Gleaming sharp axe blade edge
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(36, -6, 3, 14);
  }
  ctx.restore();

  ctx.restore();
}

export function TimberCanvas({
  gameState,
  playerSkinId,
  treeSkinId,
  chopFx,
  rival,
  previewOnly = false,
}: TimberCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(gameState);
  const playerSkinRef = useRef(playerSkinId);
  const treeSkinRef = useRef(treeSkinId);
  const rivalRef = useRef(rival);
  const previewRef = useRef(previewOnly);

  const backdropCacheRef = useRef<Record<string, HTMLImageElement>>({});
  const flyingLogsRef = useRef<FlyingLog[]>([]);
  const flyingBranchesRef = useRef<FlyingBranch[]>([]);
  const slashFlashesRef = useRef<SlashFlash[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const ambientRef = useRef<AmbientParticle[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const dropOffsetRef = useRef(0);
  const scorePopScaleRef = useRef(1);
  const swingEndMsRef = useRef(0);
  const shakeEndMsRef = useRef(0);
  const lastFxSeqRef = useRef(0);

  stateRef.current = gameState;
  playerSkinRef.current = playerSkinId;
  treeSkinRef.current = treeSkinId;
  rivalRef.current = rival;
  previewRef.current = previewOnly;

  useEffect(() => {
    const ids: TreeSkinId[] = ['pine', 'sakura', 'palm', 'bamboo', 'birch', 'redwood'];
    ids.forEach((id) => {
      if (!backdropCacheRef.current[id]) {
        const img = new Image();
        img.src = getTreeSkin(id).backdropUrl;
        backdropCacheRef.current[id] = img;
      }
    });
  }, []);

  // Spawn flying logs, SNAPPING BRANCHES, slash streaks & wood chips on chopFx
  useEffect(() => {
    if (!chopFx || chopFx.seq === lastFxSeqRef.current) return;
    lastFxSeqRef.current = chopFx.seq;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.clientWidth || 390;
    const h = canvas.clientHeight || 780;
    const cx = w * 0.5;
    const groundY = h - Math.max(82, Math.round(h * 0.13));
    const segH = Math.max(54, Math.min(72, Math.round((groundY - 120) / 8.5)));
    const segW = Math.max(76, Math.min(96, Math.round(w * 0.22)));
    const tree = getTreeSkin(treeSkinRef.current);

    const now = performance.now();
    swingEndMsRef.current = now + 125;
    shakeEndMsRef.current = now + (chopFx.hitBranch ? 260 : chopFx.shreddedBranch ? 140 : 75);
    scorePopScaleRef.current = 1.32;

    const throwDir = chopFx.side === 'left' ? 1 : -1;

    if (chopFx.segmentBroken && !chopFx.hitBranch) {
      dropOffsetRef.current = segH * 0.68;
      // Launch round 3D wood slice
      flyingLogsRef.current.push({
        x: cx,
        y: groundY - segH * 0.5,
        vx: throwDir * (260 + Math.random() * 140),
        vy: -210 - Math.random() * 90,
        rot: (Math.random() - 0.5) * 0.6,
        vrot: throwDir * (6.2 + Math.random() * 3.5),
        life: 1.05,
      });

      if (chopFx.segment.maxHp >= 2) {
        // Dramatic shatter burst & bonus time popup on tough log destruction!
        shakeEndMsRef.current = now + 185;
        for (let i = 0; i < 16; i++) {
          particlesRef.current.push({
            x: cx + (Math.random() - 0.5) * 48,
            y: groundY - segH * 0.5 + (Math.random() - 0.5) * 26,
            vx: (Math.random() - 0.5) * 420,
            vy: -190 - Math.random() * 260,
            size: 5 + Math.floor(Math.random() * 5),
            color: i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#f59e0b' : tree.woodCore,
            life: 0.82,
          });
        }
        const bonusSec = (chopFx.timerBonusMs / 1000).toFixed(1);
        popupsRef.current.push({
          x: cx,
          y: groundY - segH * 1.45,
          text: `PECAH! +${bonusSec}s`,
          color: '#34d399',
          scale: 1.2,
          life: 0.95,
        });
      }
    } else if (!chopFx.hitBranch) {
      // Tough multi-hit log cracked — micro bounce + golden crack sparks!
      dropOffsetRef.current = 7;
      for (let i = 0; i < 10; i++) {
        particlesRef.current.push({
          x: cx + (chopFx.side === 'left' ? -18 : 18),
          y: groundY - segH * 0.5 + (Math.random() - 0.5) * 22,
          vx: (Math.random() - 0.5) * 260 + throwDir * 70,
          vy: -140 - Math.random() * 180,
          size: 4 + Math.floor(Math.random() * 4),
          color: i % 2 === 0 ? '#fde047' : tree.woodCore,
          life: 0.52,
        });
      }
      popupsRef.current.push({
        x: cx + (chopFx.side === 'left' ? -38 : 38),
        y: groundY - segH * 0.9,
        text: `RETAK! x${chopFx.remainingHp}`,
        color: '#fde047',
        scale: 1.15,
        life: 0.6,
      });
    }

    // CHAINSAW BRANCH SNAP EFFECT! Physically snap & launch the broken branch!
    if (chopFx.shreddedBranch && chopFx.shreddedBranchSide) {
      const bSide = chopFx.shreddedBranchSide;
      const bDir = bSide === 'left' ? -1 : 1;
      const snapX = bSide === 'left' ? cx - segW * 0.5 : cx + segW * 0.5;
      const snapY = groundY - segH * 0.55;

      flyingBranchesRef.current.push({
        x: snapX,
        y: snapY,
        vx: bDir * (210 + Math.random() * 110),
        vy: -260 - Math.random() * 80,
        rot: 0,
        vrot: bDir * (7.5 + Math.random() * 3),
        side: bSide,
        life: 1.15,
      });

      slashFlashesRef.current.push({
        x: snapX,
        y: snapY,
        side: bSide,
        life: 0.22,
        maxLife: 0.22,
      });

      // Explosive leaf + wood splinter burst!
      for (let i = 0; i < 24; i++) {
        const col =
          i % 3 === 0 ? tree.leafHighlight : i % 3 === 1 ? tree.leafMain : i % 2 === 0 ? '#fef08a' : tree.woodCore;
        particlesRef.current.push({
          x: snapX + bDir * (Math.random() * 44),
          y: snapY + (Math.random() - 0.5) * 24,
          vx: bDir * (90 + Math.random() * 240) + (Math.random() - 0.5) * 120,
          vy: -160 - Math.random() * 260,
          size: 5 + Math.floor(Math.random() * 5),
          color: col,
          life: 0.78,
        });
      }

      popupsRef.current.push({
        x: snapX + bDir * 24,
        y: snapY - 34,
        text: 'BRANCH SNAP!',
        color: '#38bdf8',
        scale: 1.25,
        life: 0.85,
      });
    }

    // Standard wood chips on chop
    const chipCount = chopFx.segmentBroken ? 11 : 7;
    for (let i = 0; i < chipCount; i++) {
      const col = i % 3 === 0 ? tree.woodCore : i % 3 === 1 ? tree.barkLight : tree.barkBase;
      particlesRef.current.push({
        x: cx + (Math.random() - 0.5) * 34,
        y: groundY - segH * 0.45 + (Math.random() - 0.5) * 18,
        vx: (Math.random() - 0.5) * 310 + throwDir * 90,
        vy: -140 - Math.random() * 220,
        size: 4 + Math.floor(Math.random() * 5),
        color: col,
        life: 0.62,
      });
    }

    if (chopFx.collectedPowerup && !chopFx.hitBranch) {
      const powerText =
        chopFx.collectedPowerup === 'clock'
          ? '+1.0s WAKTU!'
          : chopFx.collectedPowerup === 'bolt'
            ? '+25% FEVER!'
            : '+3 COINS!';
      const powerColor =
        chopFx.collectedPowerup === 'clock'
          ? '#22d3ee'
          : chopFx.collectedPowerup === 'bolt'
            ? '#38bdf8'
            : '#34d399';
      popupsRef.current.push({
        x: cx + (chopFx.side === 'left' ? 46 : -46),
        y: groundY - segH * 1.9,
        text: powerText,
        color: powerColor,
        scale: 1.25,
        life: 1.0,
      });
    } else if (chopFx.collectedCoin && !chopFx.shreddedBranch) {
      popupsRef.current.push({
        x: cx + (chopFx.side === 'left' ? -52 : 52),
        y: groundY - segH * 1.4,
        text: '+1 COIN',
        color: '#fde047',
        scale: 1.0,
        life: 0.8,
      });
    }
    if (chopFx.leveledUp && !chopFx.hitBranch) {
      popupsRef.current.push({
        x: cx,
        y: groundY - segH * 2.8,
        text: `LEVEL ${chopFx.newLevel}! +${levelPointValue(chopFx.newLevel)} PTS`,
        color: '#fde047',
        scale: 1.28,
        life: 1.35,
      });
    }
    if (chopFx.triggeredChainsaw) {
      popupsRef.current.push({
        x: cx,
        y: groundY - segH * 2.3,
        text: 'CHAINSAW FEVER!',
        color: '#38bdf8',
        scale: 1.35,
        life: 1.15,
      });
    }
  }, [chopFx]);

  // 60fps RAF loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(300, Math.round(rect.width));
      const h = Math.max(460, Math.round(rect.height));

      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = false;

      const state = stateRef.current;
      const tree = getTreeSkin(treeSkinRef.current);
      const playerSkin = getPlayerSkin(playerSkinRef.current);
      const chainsawOn = !previewRef.current && isChainsawActive(state, Date.now());

      // Dynamic screen shake
      if (now < shakeEndMsRef.current) {
        const amp = state.gameOver ? 6 : chainsawOn ? 3.8 : 2.2;
        ctx.translate((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2);
      }

      // 1. Upgraded Smooth 16-bit Pixel Backdrop
      const bgImg = backdropCacheRef.current[tree.id];
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        const scale = Math.max(w / bgImg.naturalWidth, h / bgImg.naturalHeight);
        const dw = bgImg.naturalWidth * scale;
        const dh = bgImg.naturalHeight * scale;
        ctx.drawImage(bgImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#48a6f8';
        ctx.fillRect(0, 0, w, h);
      }

      // Ambient drifting biome particles
      if (ambientRef.current.length < 20) {
        const pCol =
          tree.particleType === 'petals'
            ? '#fbcfe8'
            : tree.particleType === 'embers'
              ? '#fde047'
              : tree.particleType === 'autumn'
                ? '#fbbf24'
                : tree.leafHighlight;
        ambientRef.current.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 20,
          vy: tree.particleType === 'embers' ? -(24 + Math.random() * 26) : 18 + Math.random() * 24,
          size: 4 + Math.floor(Math.random() * 3),
          color: pCol,
        });
      }
      ambientRef.current.forEach((ap) => {
        ap.x += ap.vx * dt;
        ap.y += ap.vy * dt;
        if (ap.y > h) ap.y = -6;
        if (ap.y < -8) ap.y = h + 4;
        if (ap.x > w) ap.x = 0;
        if (ap.x < 0) ap.x = w;
        ctx.fillStyle = ap.color;
        ctx.fillRect(Math.round(ap.x), Math.round(ap.y), ap.size, ap.size);
      });

      const groundY = h - Math.max(82, Math.round(h * 0.13));
      const segW = Math.max(76, Math.min(96, Math.round(w * 0.22)));
      const segH = Math.max(54, Math.min(72, Math.round((groundY - 120) / 8.5)));
      const trunkX = Math.round(w * 0.5 - segW * 0.5);

      // Foreground layered meadow
      ctx.fillStyle = tree.groundTop;
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.fillStyle = tree.groundDark;
      ctx.fillRect(0, groundY + 18, w, h - groundY - 18);

      // Flared pixel roots at tree base
      ctx.fillStyle = '#1b1410';
      ctx.fillRect(trunkX - 18, groundY - 6, segW + 36, 14);
      ctx.fillRect(trunkX - 11, groundY - 14, segW + 22, 10);
      ctx.fillStyle = tree.barkDark;
      ctx.fillRect(trunkX - 15, groundY - 4, segW + 30, 10);
      ctx.fillStyle = tree.barkBase;
      ctx.fillRect(trunkX - 9, groundY - 12, segW + 18, 12);
      ctx.fillStyle = tree.barkLight;
      ctx.fillRect(trunkX - 4, groundY - 10, 12, 8);

      // Spring-snappy trunk drop settle
      dropOffsetRef.current = Math.max(0, dropOffsetRef.current - dt * segH * 15);
      scorePopScaleRef.current = Math.max(1, scorePopScaleRef.current - dt * 2.8);

      // 2. Trunk Stack (top down to bottom, always extending past top of screen!)
      let topMostY = groundY;
      for (let i = state.segments.length - 1; i >= 0; i--) {
        const seg = state.segments[i];
        const sy = Math.round(groundY - (i + 1) * segH - dropOffsetRef.current);
        topMostY = Math.min(topMostY, sy);
        if (sy + segH < -40) continue;
        drawTrunkSegment(
          ctx,
          trunkX,
          sy,
          segW,
          segH,
          seg,
          tree,
          i === 0,
          state.playerSide,
          now,
        );
      }
      // Guarantee trunk extends past top edge even on ultra-tall screens
      if (topMostY > -20) {
        const extH = topMostY + 24;
        ctx.fillStyle = '#1b1410';
        ctx.fillRect(trunkX - 3, -24, segW + 6, extH);
        ctx.fillStyle = tree.barkDark;
        ctx.fillRect(trunkX, -24, segW, extH);
        ctx.fillStyle = tree.barkMidDark;
        ctx.fillRect(trunkX + 4, -24, segW - 10, extH);
        ctx.fillStyle = tree.barkBase;
        ctx.fillRect(trunkX + 8, -24, segW - 22, extH);
        ctx.fillStyle = tree.barkLight;
        ctx.fillRect(trunkX + 14, -24, Math.round(segW * 0.24), extH);
      }

      // 3. 3D-Style Flying Cut Log Discs (oval wood rings + bark rim!)
      flyingLogsRef.current = flyingLogsRef.current.filter((log) => {
        log.x += log.vx * dt;
        log.y += log.vy * dt;
        log.vy += 900 * dt;
        log.rot += log.vrot * dt;
        log.life -= dt * 1.1;
        if (log.life <= 0 || log.y > h + 90) return false;

        ctx.save();
        ctx.translate(log.x, log.y);
        ctx.rotate(log.rot);
        const rx = segW * 0.44;
        const ry = segH * 0.36;

        // Thick bark rim depth
        ctx.fillStyle = '#1b1410';
        ctx.beginPath();
        ctx.ellipse(0, 6, rx + 3, ry + 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = tree.barkDark;
        ctx.beginPath();
        ctx.ellipse(0, 5, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Top cut face showing bright wood core & concentric growth rings
        ctx.fillStyle = '#1b1410';
        ctx.beginPath();
        ctx.ellipse(0, 0, rx + 3, ry + 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = tree.barkBase;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = tree.woodCore;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.82, ry * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = tree.woodRing;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.56, ry * 0.52, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.28, ry * 0.26, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return true;
      });

      // 4. Snapped Flying Broken Branches (Chainsaw Fever FX!)
      flyingBranchesRef.current = flyingBranchesRef.current.filter((fb) => {
        fb.x += fb.vx * dt;
        fb.y += fb.vy * dt;
        fb.vy += 860 * dt;
        fb.rot += fb.vrot * dt;
        fb.life -= dt * 1.05;
        if (fb.life <= 0 || fb.y > h + 90) return false;

        ctx.save();
        ctx.translate(fb.x, fb.y);
        ctx.rotate(fb.rot);
        drawOrganicBranch(ctx, 0, 0, segW * 0.92, fb.side, tree, true);
        ctx.restore();
        return true;
      });

      // Chainsaw Slash Flash streaks
      slashFlashesRef.current = slashFlashesRef.current.filter((sf) => {
        sf.life -= dt;
        if (sf.life <= 0) return false;
        const alpha = sf.life / sf.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(sf.x - 18, sf.y - 26);
        ctx.lineTo(sf.x + 18, sf.y + 26);
        ctx.stroke();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sf.x + 14, sf.y - 22);
        ctx.lineTo(sf.x - 14, sf.y + 22);
        ctx.stroke();
        ctx.restore();
        return true;
      });

      // 5. Lumberjack Character
      const playerX = state.playerSide === 'left' ? trunkX - 44 : trunkX + segW + 44;
      const swingRatio = Math.max(0, (swingEndMsRef.current - now) / 125);
      drawLumberjack(
        ctx,
        playerX,
        groundY + 2,
        state.playerSide,
        playerSkin,
        swingRatio,
        chainsawOn,
        !previewRef.current && state.gameOver,
        now,
        1,
      );

      // Chainsaw starburst sparks on trunk cut point
      if (chainsawOn && !state.gameOver) {
        const sparkX = state.playerSide === 'left' ? trunkX + 5 : trunkX + segW - 5;
        const sparkY = groundY - 28;
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#38bdf8';
          ctx.fillRect(
            sparkX + (Math.random() - 0.5) * 34,
            sparkY + (Math.random() - 0.5) * 28,
            4,
            4,
          );
        }
      }

      // 6. Wood Splinter & Leaf Particles
      particlesRef.current = particlesRef.current.filter((p) => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 760 * dt;
        p.life -= dt;
        if (p.life <= 0) return false;
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
        return true;
      });

      // 7. Crisp Score Counter & Popups (only during active gameplay)
      if (!previewRef.current) {
        const scoreY = Math.max(152, Math.round(h * 0.24));
        ctx.save();
        ctx.translate(w * 0.5, scoreY);
        ctx.scale(scorePopScaleRef.current, scorePopScaleRef.current);
        ctx.textAlign = 'center';
        ctx.font = 'bold 40px "Press Start 2P", monospace';
        // Crisp 16-bit drop shadow + clean 3px outline (never muddies digit interior!)
        ctx.fillStyle = '#0f172a';
        ctx.fillText(String(state.score), 4, 4);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#0f172a';
        ctx.strokeText(String(state.score), 0, 0);
        ctx.fillStyle = chainsawOn ? '#38bdf8' : '#ffffff';
        ctx.fillText(String(state.score), 0, 0);
        ctx.restore();

        if (!state.gameOver) {
          ctx.textAlign = 'center';
          ctx.font = 'bold 10px "Press Start 2P", monospace';
          const rateText = `LV.${state.level} · +${levelPointValue(state.level)} PTS`;
          ctx.fillStyle = '#0f172a';
          ctx.fillText(rateText, w * 0.5 + 2, scoreY + 20);
          ctx.fillStyle = '#a7f3d0';
          ctx.fillText(rateText, w * 0.5, scoreY + 18);
        }

        if (state.combo >= 3 && !state.gameOver) {
          ctx.textAlign = 'center';
          ctx.font = 'bold 11px "Press Start 2P", monospace';
          ctx.fillStyle = '#0f172a';
          const comboText = `${state.combo}x COMBO`;
          ctx.fillText(comboText, w * 0.5 + 2, scoreY + 40);
          ctx.fillStyle = chainsawOn ? '#38bdf8' : '#fde047';
          ctx.fillText(comboText, w * 0.5, scoreY + 38);
        }

        popupsRef.current = popupsRef.current.filter((pop) => {
          pop.y -= 44 * dt;
          pop.life -= dt;
          if (pop.life <= 0) return false;
          ctx.save();
          ctx.translate(pop.x, pop.y);
          ctx.scale(pop.scale, pop.scale);
          ctx.textAlign = 'center';
          ctx.font = 'bold 10px "Press Start 2P", monospace';
          ctx.fillStyle = '#0f172a';
          ctx.fillText(pop.text, 2, 2);
          ctx.fillStyle = pop.color;
          ctx.fillText(pop.text, 0, 0);
          ctx.restore();
          return true;
        });

        // 8. Online 1v1 Live Rival Mini-Lane (top-right PiP card)
        const rv = rivalRef.current;
        if (rv) {
          const cardW = 94;
          const cardH = 128;
          const cardX = w - cardW - 10;
          const cardY = 124;
          const rvTree = getTreeSkin(rv.treeSkin);
          const rvSkin = getPlayerSkin(rv.playerSkin);

          ctx.fillStyle = '#1b1410';
          ctx.fillRect(cardX - 3, cardY - 3, cardW + 6, cardH + 6);
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(cardX - 1, cardY - 1, cardW + 2, cardH + 2);

          ctx.save();
          ctx.beginPath();
          ctx.rect(cardX + 2, cardY + 18, cardW - 4, cardH - 20);
          ctx.clip();

          const rvBg = backdropCacheRef.current[rvTree.id];
          if (rvBg && rvBg.complete && rvBg.naturalWidth > 0) {
            ctx.drawImage(rvBg, cardX + 2, cardY + 18, cardW - 4, cardH - 20);
          } else {
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(cardX + 2, cardY + 18, cardW - 4, cardH - 20);
          }

          const rvGround = cardY + cardH - 14;
          ctx.fillStyle = rvTree.groundTop;
          ctx.fillRect(cardX + 2, rvGround, cardW - 4, 14);
          ctx.fillStyle = rvTree.barkBase;
          ctx.fillRect(cardX + cardW * 0.5 - 10, cardY + 20, 20, rvGround - (cardY + 20));
          ctx.fillStyle = rvTree.barkDark;
          ctx.fillRect(cardX + cardW * 0.5 + 5, cardY + 20, 5, rvGround - (cardY + 20));

          const rvPlayerX = rv.side === 'left' ? cardX + cardW * 0.5 - 22 : cardX + cardW * 0.5 + 22;
          drawLumberjack(
            ctx,
            rvPlayerX,
            rvGround,
            rv.side,
            rvSkin,
            now - rv.lastChopAt < 120 ? 0.65 : 0,
            rv.isChainsaw,
            !rv.alive,
            now,
            0.42,
          );
          ctx.restore();

          ctx.fillStyle = rv.alive ? '#451a03' : '#7f1d1d';
          ctx.fillRect(cardX + 2, cardY + 2, cardW - 4, 16);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 8px "Press Start 2P", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(rv.alive ? `RIVAL ${rv.score}` : `KO ${rv.score}`, cardX + cardW * 0.5, cardY + 13);
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return <canvas ref={canvasRef} className="timber-canvas" />;
}
