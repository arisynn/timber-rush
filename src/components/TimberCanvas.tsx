import { useEffect, useRef } from 'react';
import { getPlayerSkin, getTreeSkin, type PlayerSkinDef, type TreeSkinDef } from '../game/cosmetics.ts';
import { isChainsawActive } from '../game/engine.ts';
import type { GameState, PlayerSkinId, RivalLiveState, Side, TreeSkinId, TrunkSegment } from '../game/types.ts';

interface FlyingLog {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  branch: 'left' | 'right' | 'none';
  life: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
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
  life: number;
}

export interface ChopFxEvent {
  seq: number;
  side: Side;
  segment: TrunkSegment;
  collectedCoin: boolean;
  shreddedBranch: boolean;
  triggeredChainsaw: boolean;
  hitBranch: boolean;
  score: number;
}

interface TimberCanvasProps {
  gameState: GameState;
  playerSkinId: PlayerSkinId;
  treeSkinId: TreeSkinId;
  chopFx: ChopFxEvent | null;
  rival: RivalLiveState | null;
}

function drawPixelBranch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  segW: number,
  segH: number,
  side: 'left' | 'right',
  tree: TreeSkinDef,
) {
  const dir = side === 'left' ? -1 : 1;
  const bw = Math.round(segW * 0.98);
  const bx = side === 'left' ? x - bw + 2 : x + segW - 2;
  const by = y + Math.round(segH * 0.34);

  // Branch wood arm
  ctx.fillStyle = tree.barkDark;
  ctx.fillRect(bx - 2, by - 2, bw + 4, 14);
  ctx.fillStyle = tree.barkBase;
  ctx.fillRect(bx, by, bw, 10);

  // Foliage / leaves / blossoms at branch tip
  const tipX = side === 'left' ? bx - 10 : bx + bw - 22;
  ctx.fillStyle = tree.leafMain;
  ctx.fillRect(tipX, by - 12, 34, 18);
  ctx.fillRect(tipX + (dir < 0 ? 6 : 2), by - 18, 24, 8);
  ctx.fillStyle = tree.leafHighlight;
  ctx.fillRect(tipX + 4, by - 14, 18, 7);
}

function drawTrunkSegment(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  segW: number,
  segH: number,
  seg: TrunkSegment,
  tree: TreeSkinDef,
  drawBranch = true,
) {
  // Outline
  ctx.fillStyle = '#1b1410';
  ctx.fillRect(x - 3, y, segW + 6, segH);

  // Bark base
  ctx.fillStyle = tree.barkBase;
  ctx.fillRect(x, y, segW, segH);

  // Left highlight & right shadow
  ctx.fillStyle = tree.barkLight;
  ctx.fillRect(x + 4, y, 8, segH);
  ctx.fillStyle = tree.barkDark;
  ctx.fillRect(x + segW - 12, y, 12, segH);

  if (tree.isSegmentedBamboo) {
    // Bamboo horizontal node rings
    ctx.fillStyle = tree.barkDark;
    ctx.fillRect(x - 2, y + segH - 5, segW + 4, 5);
    ctx.fillStyle = tree.barkLight;
    ctx.fillRect(x + 12, y + 6, 4, segH - 14);
  } else if (tree.isBirchStriped) {
    // Black birch horizontal flecks
    ctx.fillStyle = tree.barkDark;
    const offset = (seg.barkSeed % 12) + 4;
    ctx.fillRect(x + 4, y + offset, 18, 4);
    ctx.fillRect(x + segW - 26, y + ((offset + 18) % (segH - 8)), 16, 4);
  } else {
    // Vertical bark texture streaks
    ctx.fillStyle = tree.barkDark;
    const s1 = (seg.barkSeed % 3) * 14 + 18;
    ctx.fillRect(x + s1, y + 6, 4, segH - 14);
    ctx.fillRect(x + segW - s1 - 4, y + 12, 4, segH - 20);
  }

  // Branch
  if (drawBranch && seg.branch !== 'none') {
    drawPixelBranch(ctx, x, y, segW, segH, seg.branch, tree);
  }

  // Collectible Sap / Timber Coin on safe side
  if (drawBranch && seg.hasCoin) {
    const coinSide: Side = seg.branch === 'left' ? 'right' : 'left';
    const cx = coinSide === 'left' ? x - 26 : x + segW + 26;
    const cy = y + segH * 0.5;
    ctx.fillStyle = '#5c3a00';
    ctx.fillRect(cx - 11, cy - 11, 22, 22);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(cx - 9, cy - 9, 18, 18);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(cx - 5, cy - 5, 6, 6);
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
    // Retro RIP gravestone
    ctx.fillStyle = '#334155';
    ctx.fillRect(-20, -48, 40, 48);
    ctx.fillRect(-14, -56, 28, 10);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-16, -44, 32, 40);
    ctx.fillRect(-10, -52, 20, 10);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-10, -34, 20, 4);
    ctx.fillRect(-2, -40, 4, 18);
    ctx.restore();
    return;
  }

  // Facing towards trunk center
  const dir = side === 'left' ? 1 : -1;
  ctx.scale(dir, 1);

  const bob = isChainsaw ? Math.sin(nowMs * 0.08) * 1.8 : Math.sin(nowMs * 0.008) * 1.2;
  ctx.translate(0, bob);

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(-18, -3, 36, 6);

  // Boots & legs
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-11, -18, 8, 16);
  ctx.fillRect(3, -18, 8, 16);
  ctx.fillStyle = '#4a2c17';
  ctx.fillRect(-12, -7, 10, 6);
  ctx.fillRect(2, -7, 11, 6);

  // Torso
  ctx.fillStyle = '#1b1410';
  ctx.fillRect(-16, -46, 32, 30);
  ctx.fillStyle = skin.bodyColor;
  ctx.fillRect(-14, -44, 28, 26);
  ctx.fillStyle = skin.accentColor;
  ctx.fillRect(-14, -34, 28, 6);
  ctx.fillRect(-3, -44, 6, 26);

  // Head
  ctx.fillStyle = '#1b1410';
  ctx.fillRect(-14, -70, 28, 26);
  ctx.fillStyle = skin.skinColor;
  ctx.fillRect(-12, -68, 24, 22);

  // Eye (facing right toward trunk)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(4, -61, 5, 5);
  if (skin.hatStyle === 'visor') {
    ctx.fillStyle = '#00f5d4';
    ctx.fillRect(-2, -63, 15, 7);
    ctx.fillStyle = '#a5f3fc';
    ctx.fillRect(2, -62, 8, 3);
  }

  // Beard
  if (skin.beardColor) {
    ctx.fillStyle = skin.beardColor;
    ctx.fillRect(-12, -54, 24, 10);
    ctx.fillRect(-6, -44, 16, 4);
  }

  // Hat / Headgear
  if (skin.hatStyle === 'beanie') {
    ctx.fillStyle = '#e84118';
    ctx.fillRect(-14, -78, 28, 11);
    ctx.fillStyle = '#c23616';
    ctx.fillRect(-16, -71, 32, 5);
    ctx.fillStyle = '#fbc531';
    ctx.fillRect(-4, -83, 8, 5);
  } else if (skin.hatStyle === 'tophat') {
    ctx.fillStyle = '#1e272e';
    ctx.fillRect(-12, -92, 24, 22);
    ctx.fillStyle = '#e84118';
    ctx.fillRect(-12, -76, 24, 4);
    ctx.fillStyle = '#1e272e';
    ctx.fillRect(-19, -71, 38, 5);
  } else if (skin.hatStyle === 'kasa') {
    ctx.fillStyle = '#f6e58d';
    ctx.beginPath();
    ctx.moveTo(0, -86);
    ctx.lineTo(-24, -68);
    ctx.lineTo(24, -68);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b8860b';
    ctx.fillRect(-24, -70, 48, 3);
  } else if (skin.hatStyle === 'visor') {
    ctx.fillStyle = '#e84118';
    ctx.fillRect(-14, -78, 28, 10);
    ctx.fillRect(6, -73, 14, 4);
  } else if (skin.hatStyle === 'horns') {
    ctx.fillStyle = '#95a5a6';
    ctx.fillRect(-14, -78, 28, 11);
    ctx.fillStyle = '#ecf0f1';
    ctx.fillRect(-20, -86, 6, 12);
    ctx.fillRect(14, -86, 6, 12);
  } else if (skin.hatStyle === 'crown') {
    ctx.fillStyle = '#f1c40f';
    ctx.fillRect(-14, -76, 28, 8);
    ctx.fillRect(-14, -84, 6, 8);
    ctx.fillRect(-3, -86, 6, 10);
    ctx.fillRect(8, -84, 6, 8);
    ctx.fillStyle = '#e84118';
    ctx.fillRect(-2, -74, 4, 4);
  }

  // Tool (Axe or Chainsaw) + Arm swing
  ctx.save();
  ctx.translate(6, -34);
  const swingAngle = isChainsaw
    ? Math.sin(nowMs * 0.14) * 0.08
    : swingRatio > 0
      ? -0.85 + (1 - swingRatio) * 1.45
      : -0.35;
  ctx.rotate(swingAngle);

  if (isChainsaw) {
    // Chainsaw body & vibrating blade
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(-4, -10, 22, 18);
    ctx.fillStyle = skin.chainsawColor;
    ctx.fillRect(-2, -8, 18, 14);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(16, -5, 28, 8);
    ctx.fillStyle = '#fef08a';
    const toothOffset = Math.floor(nowMs / 40) % 6;
    for (let tx = 18 + toothOffset; tx < 42; tx += 6) {
      ctx.fillRect(tx, -7, 3, 2);
      ctx.fillRect(tx, 3, 3, 2);
    }
  } else {
    // Lumberjack Axe
    ctx.fillStyle = '#d4a373';
    ctx.fillRect(0, -4, 32, 6);
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(24, -14, 14, 18);
    ctx.fillStyle = skin.axeHeadColor;
    ctx.fillRect(26, -12, 10, 14);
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
}: TimberCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(gameState);
  const playerSkinRef = useRef(playerSkinId);
  const treeSkinRef = useRef(treeSkinId);
  const rivalRef = useRef(rival);

  const backdropCacheRef = useRef<Record<string, HTMLImageElement>>({});
  const flyingLogsRef = useRef<FlyingLog[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const ambientRef = useRef<AmbientParticle[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const dropOffsetRef = useRef(0);
  const swingEndMsRef = useRef(0);
  const shakeEndMsRef = useRef(0);
  const lastFxSeqRef = useRef(0);

  stateRef.current = gameState;
  playerSkinRef.current = playerSkinId;
  treeSkinRef.current = treeSkinId;
  rivalRef.current = rival;

  // Preload backdrop images cleanly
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

  // Spawn flying logs & particles when chopFx updates
  useEffect(() => {
    if (!chopFx || chopFx.seq === lastFxSeqRef.current) return;
    lastFxSeqRef.current = chopFx.seq;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.clientWidth || 390;
    const h = canvas.clientHeight || 720;
    const cx = w * 0.5;
    const groundY = h - Math.max(88, Math.round(h * 0.14));
    const segH = Math.max(54, Math.min(72, Math.round((groundY - 120) / 8.5)));
    const tree = getTreeSkin(treeSkinRef.current);

    const now = performance.now();
    swingEndMsRef.current = now + 130;
    shakeEndMsRef.current = now + (chopFx.hitBranch ? 240 : 75);
    dropOffsetRef.current = segH * 0.65;

    // Eject chopped trunk slice to opposite side of player
    const throwDir = chopFx.side === 'left' ? 1 : -1;
    if (!chopFx.hitBranch) {
      flyingLogsRef.current.push({
        x: cx,
        y: groundY - segH * 0.5,
        vx: throwDir * (240 + Math.random() * 140),
        vy: -190 - Math.random() * 90,
        rot: 0,
        vrot: throwDir * (5.5 + Math.random() * 3.5),
        branch: chopFx.segment.branch,
        life: 1,
      });
    }

    // Wood splinters & sparks
    const count = chopFx.shreddedBranch ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const col =
        chopFx.shreddedBranch && i % 2 === 0
          ? tree.leafMain
          : i % 3 === 0
            ? tree.woodCore
            : tree.barkBase;
      particlesRef.current.push({
        x: cx + (Math.random() - 0.5) * 36,
        y: groundY - segH * 0.45 + (Math.random() - 0.5) * 18,
        vx: (Math.random() - 0.5) * 320 + throwDir * 80,
        vy: -140 - Math.random() * 220,
        size: 5 + Math.floor(Math.random() * 5),
        color: col,
        life: 0.65,
        maxLife: 0.65,
      });
    }

    if (chopFx.collectedCoin) {
      popupsRef.current.push({
        x: cx + (chopFx.side === 'left' ? -56 : 56),
        y: groundY - segH * 1.4,
        text: '+1 COIN!',
        color: '#fde047',
        life: 0.85,
      });
    }
    if (chopFx.triggeredChainsaw) {
      popupsRef.current.push({
        x: cx,
        y: groundY - segH * 2.2,
        text: 'CHAINSAW OVERDRIVE!',
        color: '#38bdf8',
        life: 1.2,
      });
    } else if (chopFx.shreddedBranch) {
      popupsRef.current.push({
        x: cx,
        y: groundY - segH * 1.6,
        text: 'SHRED +2!',
        color: '#fb923c',
        life: 0.7,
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
      const h = Math.max(420, Math.round(rect.height));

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
      const chainsawOn = isChainsawActive(state, Date.now());

      // Screen shake
      if (now < shakeEndMsRef.current) {
        const amp = state.gameOver ? 6 : chainsawOn ? 3.5 : 2;
        ctx.translate((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2);
      }

      // 1. Scenic Pixel Backdrop
      const bgImg = backdropCacheRef.current[tree.id];
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        const scale = Math.max(w / bgImg.naturalWidth, h / bgImg.naturalHeight);
        const dw = bgImg.naturalWidth * scale;
        const dh = bgImg.naturalHeight * scale;
        ctx.drawImage(bgImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#4fa4ff';
        ctx.fillRect(0, 0, w, h);
      }

      // Biome ambient particles
      if (ambientRef.current.length < 18) {
        const pCol =
          tree.particleType === 'petals'
            ? '#ffb8d2'
            : tree.particleType === 'embers'
              ? '#fde047'
              : tree.particleType === 'autumn'
                ? '#fbbf24'
                : tree.leafHighlight;
        ambientRef.current.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 18,
          vy: tree.particleType === 'embers' ? -(22 + Math.random() * 28) : 20 + Math.random() * 24,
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

      const groundY = h - Math.max(88, Math.round(h * 0.14));
      const segW = Math.max(76, Math.min(96, Math.round(w * 0.22)));
      const segH = Math.max(54, Math.min(72, Math.round((groundY - 120) / 8.5)));
      const trunkX = Math.round(w * 0.5 - segW * 0.5);

      // Ground foreground
      ctx.fillStyle = tree.groundTop;
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.fillStyle = tree.groundDark;
      ctx.fillRect(0, groundY + 14, w, h - groundY - 14);

      // Tree roots / stump base
      ctx.fillStyle = '#1b1410';
      ctx.fillRect(trunkX - 10, groundY - 8, segW + 20, 14);
      ctx.fillStyle = tree.barkDark;
      ctx.fillRect(trunkX - 8, groundY - 6, segW + 16, 12);

      // Smooth trunk drop offset decay
      dropOffsetRef.current = Math.max(0, dropOffsetRef.current - dt * segH * 14);

      // 2. Trunk Stack (bottom to top)
      for (let i = state.segments.length - 1; i >= 0; i--) {
        const seg = state.segments[i];
        const sy = Math.round(groundY - (i + 1) * segH - dropOffsetRef.current);
        if (sy + segH < -20) continue;
        drawTrunkSegment(ctx, trunkX, sy, segW, segH, seg, tree, true);
      }

      // 3. Flying Cut Logs
      flyingLogsRef.current = flyingLogsRef.current.filter((log) => {
        log.x += log.vx * dt;
        log.y += log.vy * dt;
        log.vy += 880 * dt;
        log.rot += log.vrot * dt;
        log.life -= dt * 1.1;
        if (log.life <= 0 || log.y > h + 80) return false;

        ctx.save();
        ctx.translate(log.x, log.y);
        ctx.rotate(log.rot);
        ctx.fillStyle = '#1b1410';
        ctx.fillRect(-segW * 0.45 - 2, -segH * 0.42 - 2, segW * 0.9 + 4, segH * 0.84 + 4);
        ctx.fillStyle = tree.barkBase;
        ctx.fillRect(-segW * 0.45, -segH * 0.42, segW * 0.9, segH * 0.84);
        // Wood core oval cross-section
        ctx.fillStyle = tree.woodCore;
        ctx.fillRect(-segW * 0.34, -segH * 0.28, segW * 0.68, segH * 0.56);
        ctx.fillStyle = tree.woodRing;
        ctx.fillRect(-segW * 0.2, -segH * 0.16, segW * 0.4, segH * 0.32);
        ctx.restore();
        return true;
      });

      // 4. Lumberjack Character
      const playerX = state.playerSide === 'left' ? trunkX - 42 : trunkX + segW + 42;
      const swingRatio = Math.max(0, (swingEndMsRef.current - now) / 130);
      drawLumberjack(
        ctx,
        playerX,
        groundY + 2,
        state.playerSide,
        playerSkin,
        swingRatio,
        chainsawOn,
        state.gameOver,
        now,
        1,
      );

      // Chainsaw sparks around trunk cut point
      if (chainsawOn && !state.gameOver) {
        const sparkX = state.playerSide === 'left' ? trunkX + 6 : trunkX + segW - 6;
        const sparkY = groundY - 26;
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#38bdf8';
          ctx.fillRect(
            sparkX + (Math.random() - 0.5) * 26,
            sparkY + (Math.random() - 0.5) * 24,
            4,
            4,
          );
        }
      }

      // 5. Wood Splinter Particles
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

      // 6. Floating Score Center Number
      ctx.textAlign = 'center';
      ctx.font = 'bold 42px "Press Start 2P", monospace';
      const scoreY = Math.max(150, Math.round(h * 0.24));
      ctx.fillStyle = '#0f172a';
      ctx.fillText(String(state.score), w * 0.5 + 4, scoreY + 4);
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(String(state.score), w * 0.5, scoreY);
      ctx.fillStyle = chainsawOn ? '#38bdf8' : '#ffffff';
      ctx.fillText(String(state.score), w * 0.5, scoreY);

      // Combo badge
      if (state.combo >= 3 && !state.gameOver) {
        ctx.font = 'bold 12px "Press Start 2P", monospace';
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        const comboText = `${state.combo}x COMBO!`;
        ctx.strokeText(comboText, w * 0.5, scoreY + 26);
        ctx.fillText(comboText, w * 0.5, scoreY + 26);
      }

      // Popups
      popupsRef.current = popupsRef.current.filter((pop) => {
        pop.y -= 42 * dt;
        pop.life -= dt;
        if (pop.life <= 0) return false;
        ctx.font = 'bold 11px "Press Start 2P", monospace';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        return true;
      });

      // 7. Online 1v1 Live Rival Mini-Lane (top-right PiP card)
      const rv = rivalRef.current;
      if (rv) {
        const cardW = 92;
        const cardH = 126;
        const cardX = w - cardW - 10;
        const cardY = 122;
        const rvTree = getTreeSkin(rv.treeSkin);
        const rvSkin = getPlayerSkin(rv.playerSkin);

        // Pixel wooden/gold card frame
        ctx.fillStyle = '#1b1410';
        ctx.fillRect(cardX - 3, cardY - 3, cardW + 6, cardH + 6);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(cardX - 1, cardY - 1, cardW + 2, cardH + 2);

        // Mini background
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

        // Mini ground & trunk
        const rvGround = cardY + cardH - 14;
        ctx.fillStyle = rvTree.groundTop;
        ctx.fillRect(cardX + 2, rvGround, cardW - 4, 14);
        ctx.fillStyle = rvTree.barkBase;
        ctx.fillRect(cardX + cardW * 0.5 - 10, cardY + 20, 20, rvGround - (cardY + 20));
        ctx.fillStyle = rvTree.barkDark;
        ctx.fillRect(cardX + cardW * 0.5 + 5, cardY + 20, 5, rvGround - (cardY + 20));

        // Mini rival lumberjack
        const rvPlayerX = rv.side === 'left' ? cardX + cardW * 0.5 - 22 : cardX + cardW * 0.5 + 22;
        drawLumberjack(
          ctx,
          rvPlayerX,
          rvGround,
          rv.side,
          rvSkin,
          now - rv.lastChopAt < 120 ? 0.6 : 0,
          rv.isChainsaw,
          !rv.alive,
          now,
          0.42,
        );
        ctx.restore();

        // Header bar on PiP card
        ctx.fillStyle = rv.alive ? '#451a03' : '#7f1d1d';
        ctx.fillRect(cardX + 2, cardY + 2, cardW - 4, 16);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 8px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(rv.alive ? `RIVAL ${rv.score}` : `KO ${rv.score}`, cardX + cardW * 0.5, cardY + 13);
      }

      ctx.restore();
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return <canvas ref={canvasRef} className="timber-canvas" />;
}
