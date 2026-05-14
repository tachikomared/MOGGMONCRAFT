// War Clash renderer — top-tier pixel art pass.
//
// All visuals come from procedurally-generated sprites pre-baked into
// offscreen canvases (see sprites.ts). The renderer composes them at
// integer positions with imageSmoothingEnabled=false for crunch.
//
// Layers, back-to-front:
//  1. Starfield background (parallax, subtle)
//  2. Tiled terrain with lane overlays
//  3. Capture-point beams (beneath structures)
//  4. Capture points + outposts + turrets
//  5. Bases
//  6. Projectiles
//  7. Units (y-sorted with shadows)
//  8. VFX (hits, muzzles, gibs, smoke, spark rings, text)
//  9. Vignette / scanlines (post)

import type { MatchState, Unit, CapturePoint, Base, Vfx } from '../types/game';
import {
  ARENA_W, ARENA_H, LANE_HEIGHT,
  CREEP_AURA_RADIUS,
} from './constants';
import {
  unitSprites, unitSpritesEnemy,
  capturePointNeutral, capturePointPlayer, capturePointEnemy,
  outpostPlayer, outpostEnemy,
  basePlayer, baseEnemy, basePlayerByRace, baseEnemyByRace, terrainTile, laneTile,
  crateProp, wreckProp, craterProp, bannerProp,
  SPRITE_SCALE,
  MAP_SPRITE_SCALE,
} from './sprites';

export function setupCanvas(ctx: CanvasRenderingContext2D) {
  ctx.imageSmoothingEnabled = false;
  (ctx as any).webkitImageSmoothingEnabled = false;
  (ctx as any).mozImageSmoothingEnabled = false;
  (ctx as any).msImageSmoothingEnabled = false;
}

// ============================================================
// Starfield — generated once
// ============================================================

const STAR_LAYER_A: { x: number; y: number; c: string }[] = [];
const STAR_LAYER_B: { x: number; y: number; c: string }[] = [];
(function initStars() {
  let s = 12345;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  for (let i = 0; i < 80; i++) {
    STAR_LAYER_A.push({
      x: Math.floor(rnd() * ARENA_W),
      y: Math.floor(rnd() * ARENA_H),
      c: ['#2a3044', '#1a2030', '#303850'][Math.floor(rnd() * 3)],
    });
  }
  for (let i = 0; i < 30; i++) {
    STAR_LAYER_B.push({
      x: Math.floor(rnd() * ARENA_W),
      y: Math.floor(rnd() * ARENA_H),
      c: rnd() > 0.6 ? '#8090b0' : '#4a5272',
    });
  }
})();

// ============================================================
// Main render
// ============================================================

export function render(
  ctx: CanvasRenderingContext2D,
  s: MatchState,
  hoverPointId: number | null,
  hoverSquadId: number | null,
  mouseX: number, mouseY: number,
  zoom: number = 1,
  panX: number = 0, panY: number = 0,
) {
  // Apply zoom + pan first (so everything beneath scales together)
  ctx.save();
  const centerX = ARENA_W / 2, centerY = ARENA_H / 2;
  ctx.translate(centerX - panX, centerY - panY);
  ctx.scale(zoom, zoom);
  ctx.translate(-centerX, -centerY);

  // Apply screen shake
  const shakeActive = s.shake > 0.1;
  if (shakeActive) {
    const sx = (Math.random() - 0.5) * s.shake;
    const sy = (Math.random() - 0.5) * s.shake;
    ctx.save();
    ctx.translate(sx, sy);
  }

  drawBackground(ctx, s);
  drawTerrain(ctx, s);
  drawProps(ctx, s);
  drawLanes(ctx, s, mouseY);
  drawCaptureBeams(ctx, s);
  drawCapturePoints(ctx, s, hoverPointId);
  // Render every commander's base (skip eliminated — they're rubble)
  for (const c of s.commanders) {
    if (!c.eliminated) drawBase(ctx, c.base, s);
    else drawBaseRubble(ctx, c.base);
  }
  drawCreep(ctx, s);
  drawJungleCamps(ctx, s);
  drawRunes(ctx, s);
  drawPylons(ctx, s);
  drawTurrets(ctx, s);
  drawProjectiles(ctx, s);
  drawDragon(ctx, s);
  drawUnits(ctx, s, hoverSquadId);
  drawVfx(ctx, s);

  if (shakeActive) ctx.restore();
  ctx.restore(); // undo zoom/pan

  // Post-processing (don't shake)
  drawVignette(ctx);
  drawScanlines(ctx);
  drawHoverCursor(ctx, mouseX, mouseY);
}

// ============================================================
// Background
// ============================================================

function drawBackground(ctx: CanvasRenderingContext2D, s: MatchState) {
  const g = ctx.createLinearGradient(0, 0, 0, ARENA_H);
  g.addColorStop(0, '#050812');
  g.addColorStop(0.5, '#0a0f1e');
  g.addColorStop(1, '#030608');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  const rad = ctx.createRadialGradient(
    ARENA_W / 2, ARENA_H / 2, 50,
    ARENA_W / 2, ARENA_H / 2, ARENA_W * 0.7,
  );
  rad.addColorStop(0, 'rgba(80, 60, 30, 0.12)');
  rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  for (const st of STAR_LAYER_A) {
    ctx.fillStyle = st.c;
    ctx.fillRect(st.x, st.y, 1, 1);
  }
  for (const st of STAR_LAYER_B) {
    const off = (st.x * 0.013 + st.y * 0.017) % 6.28;
    const t = Math.sin(s.time * 1.5 + off) * 0.5 + 0.5;
    ctx.fillStyle = t > 0.4 ? st.c : '#2a3248';
    ctx.fillRect(st.x, st.y, 1, 1);
  }
}

// ============================================================
// Terrain tiles
// ============================================================

function drawTerrain(ctx: CanvasRenderingContext2D, s: MatchState) {
  if (!terrainTile) return;
  const tw = terrainTile.width, th = terrainTile.height;
  for (let y = 0; y < ARENA_H; y += th) {
    for (let x = 0; x < ARENA_W; x += tw) {
      ctx.drawImage(terrainTile, x, y);
    }
  }
  if (!laneTile) return;
  const ltw = laneTile.width, lth = laneTile.height;
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < s.laneCount; i++) {
    const laneY = s.laneYs[i];
    const top = laneY - LANE_HEIGHT / 2;
    for (let y = top; y < top + LANE_HEIGHT; y += lth) {
      for (let x = 140; x < ARENA_W - 140; x += ltw) {
        ctx.drawImage(laneTile, x, y);
      }
    }
  }
  ctx.globalAlpha = 1;
}

// Decorative props — regenerated when the match regime changes
interface PropInstance {
  kind: 'crate' | 'wreck' | 'crater' | 'banner-p' | 'banner-e';
  x: number;
  y: number;
}
let _props: PropInstance[] | null = null;
let _propsKey: string = '';

function computeProps(s: MatchState): PropInstance[] {
  const ps: PropInstance[] = [];
  // Banners at each lane entrance
  for (let i = 0; i < s.laneCount; i++) {
    ps.push({ kind: 'banner-p', x: 150, y: s.laneYs[i] + 40 });
    ps.push({ kind: 'banner-e', x: ARENA_W - 150, y: s.laneYs[i] + 40 });
  }
  // Dead zones between lanes — craters + wrecks scatter here
  const deadYs: number[] = [];
  for (let i = 0; i < s.laneCount - 1; i++) {
    deadYs.push((s.laneYs[i] + s.laneYs[i + 1]) / 2);
  }
  if (deadYs.length > 0) {
    // Spread craters across the X range between points
    const craterCount = Math.max(4, s.pointXs.length);
    for (let i = 0; i < craterCount; i++) {
      const t = (i + 0.5) / craterCount;
      const x = 220 + t * (ARENA_W - 440);
      ps.push({ kind: 'crater', x, y: deadYs[i % deadYs.length] });
    }
    // Wrecks
    ps.push({ kind: 'wreck', x: ARENA_W * 0.32, y: deadYs[0] + 10 });
    ps.push({ kind: 'wreck', x: ARENA_W * 0.68, y: deadYs[deadYs.length - 1] - 10 });
  }
  // Crates near each base, in corners of first/last lane
  const firstY = s.laneYs[0];
  const lastY = s.laneYs[s.laneYs.length - 1];
  ps.push({ kind: 'crate', x: 170, y: firstY - 50 });
  ps.push({ kind: 'crate', x: 170, y: lastY + 50 });
  ps.push({ kind: 'crate', x: ARENA_W - 170, y: firstY - 50 });
  ps.push({ kind: 'crate', x: ARENA_W - 170, y: lastY + 50 });
  return ps;
}

function drawProps(ctx: CanvasRenderingContext2D, s: MatchState) {
  if (!crateProp) return;
  const key = `${s.regimeId}|${s.laneCount}|${s.pointsPerLane}`;
  if (!_props || _propsKey !== key) {
    _props = computeProps(s);
    _propsKey = key;
  }
  for (const p of _props) {
    let sprite: HTMLCanvasElement;
    switch (p.kind) {
      case 'crate':    sprite = crateProp; break;
      case 'wreck':    sprite = wreckProp; break;
      case 'crater':   sprite = craterProp; break;
      case 'banner-p': sprite = bannerProp; break;
      case 'banner-e': sprite = bannerProp; break;
    }
    const w = sprite.width * SPRITE_SCALE;
    const h = sprite.height * SPRITE_SCALE;
    ctx.drawImage(sprite, Math.floor(p.x - w / 2), Math.floor(p.y - h), w, h);
  }
}

// ============================================================
// Lane accents
// ============================================================

function drawLanes(ctx: CanvasRenderingContext2D, s: MatchState, mouseY: number) {
  let hoverLane = -1;
  let bestDy = Infinity;
  for (let i = 0; i < s.laneCount; i++) {
    const d = Math.abs(mouseY - s.laneYs[i]);
    if (d < bestDy) { bestDy = d; hoverLane = i; }
  }
  if (bestDy > LANE_HEIGHT / 2 + 20) hoverLane = -1;

  const hasSelection = s.selectedSquadId !== null;

  for (let i = 0; i < s.laneCount; i++) {
    const cy = s.laneYs[i];
    const isNext = s.nextPlayerLane === i;

    if (isNext) {
      const g = ctx.createLinearGradient(140, 0, ARENA_W - 140, 0);
      g.addColorStop(0, 'rgba(245, 166, 35, 0.14)');
      g.addColorStop(0.5, 'rgba(245, 166, 35, 0.05)');
      g.addColorStop(1, 'rgba(245, 166, 35, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(140, cy - LANE_HEIGHT / 2, ARENA_W - 280, LANE_HEIGHT);
    }

    if (hasSelection && i === hoverLane) {
      const g = ctx.createLinearGradient(140, 0, ARENA_W - 140, 0);
      g.addColorStop(0, 'rgba(255, 220, 80, 0.08)');
      g.addColorStop(1, 'rgba(255, 220, 80, 0.2)');
      ctx.fillStyle = g;
      ctx.fillRect(140, cy - LANE_HEIGHT / 2, ARENA_W - 280, LANE_HEIGHT);

      ctx.strokeStyle = 'rgba(255, 220, 80, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -s.time * 18;
      ctx.strokeRect(140, cy - LANE_HEIGHT / 2, ARENA_W - 280, LANE_HEIGHT);
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }

    ctx.strokeStyle = isNext ? 'rgba(245, 166, 35, 0.45)' : 'rgba(160, 180, 220, 0.12)';
    ctx.lineWidth = isNext ? 2 : 1.2;
    ctx.setLineDash([10, 14]);
    ctx.lineDashOffset = -s.time * 15;
    ctx.beginPath();
    ctx.moveTo(150, cy);
    ctx.lineTo(ARENA_W - 150, cy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;

    if (isNext) {
      const ax = 138, ay = cy;
      ctx.fillStyle = '#f5a623';
      ctx.beginPath();
      ctx.moveTo(ax, ay - 7);
      ctx.lineTo(ax + 14, ay);
      ctx.lineTo(ax, ay + 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd680';
      ctx.fillRect(ax + 2, ay - 1, 4, 2);
    }
  }

  // Horizontal dividers between consecutive lanes
  ctx.strokeStyle = 'rgba(60, 80, 110, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < s.laneCount - 1; i++) {
    const midY = (s.laneYs[i] + s.laneYs[i + 1]) / 2;
    ctx.moveTo(0, midY);
    ctx.lineTo(ARENA_W, midY);
  }
  ctx.stroke();

  // Vertical flanking corridors — subtle tinted bands connecting adjacent lanes
  if (s.corridorXs && s.corridorXs.length > 0 && s.laneCount > 1) {
    for (const cx of s.corridorXs) {
      const topY = s.laneYs[0] - 20;
      const botY = s.laneYs[s.laneYs.length - 1] + 20;
      const g = ctx.createLinearGradient(cx - 40, 0, cx + 40, 0);
      g.addColorStop(0, 'rgba(120, 140, 180, 0)');
      g.addColorStop(0.5, 'rgba(120, 140, 180, 0.08)');
      g.addColorStop(1, 'rgba(120, 140, 180, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 40, topY, 80, botY - topY);
      // Dashed outline
      ctx.strokeStyle = 'rgba(160, 180, 220, 0.2)';
      ctx.setLineDash([6, 10]);
      ctx.lineDashOffset = -s.time * 10;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 28, topY); ctx.lineTo(cx - 28, botY);
      ctx.moveTo(cx + 28, topY); ctx.lineTo(cx + 28, botY);
      ctx.stroke();
      ctx.setLineDash([]);
      // Small "FLANK" label at top
      ctx.fillStyle = 'rgba(160, 180, 220, 0.4)';
      ctx.font = 'bold 8px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('FLANK', cx, topY + 10);
    }
  }
}

// ============================================================
// Capture beams
// ============================================================

function drawCaptureBeams(ctx: CanvasRenderingContext2D, s: MatchState) {
  for (const p of s.points) {
    if (p.owner === 'neutral') continue;
    const colorRGB = p.owner === 'player' ? '61, 224, 160' : '255, 69, 96';
    const pulse = 0.4 + 0.15 * Math.sin(s.time * 3 + p.id);
    const g = ctx.createLinearGradient(p.x, p.y - 200, p.x, p.y + 20);
    g.addColorStop(0, `rgba(${colorRGB}, 0)`);
    g.addColorStop(0.7, `rgba(${colorRGB}, ${pulse * 0.15})`);
    g.addColorStop(1, `rgba(${colorRGB}, ${pulse * 0.35})`);
    ctx.fillStyle = g;
    ctx.fillRect(p.x - 16, p.y - 200, 32, 220);
  }
}

// ============================================================
// Capture points + outposts + turrets
// ============================================================

function drawCapturePoints(
  ctx: CanvasRenderingContext2D, s: MatchState, hoverId: number | null,
) {
  for (const p of s.points) {
    drawCapturePoint(ctx, p, hoverId === p.id, s.time);
  }
}

function drawCapturePoint(
  ctx: CanvasRenderingContext2D, p: CapturePoint, hover: boolean, time: number,
) {
  const sprite = p.owner === 'player' ? capturePointPlayer
               : p.owner === 'enemy' ? capturePointEnemy
               : capturePointNeutral;
  const w = sprite.width * MAP_SPRITE_SCALE;
  const h = sprite.height * MAP_SPRITE_SCALE;
  const x = Math.floor(p.x - w / 2);
  const y = Math.floor(p.y - h / 2);

  if (p.owner !== 'neutral') {
    const glowColor = p.owner === 'player' ? '#3de0a0' : '#ff4560';
    const pulse = 0.3 + 0.2 * Math.sin(time * 3 + p.id);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = glowColor;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 4, w * 0.55, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.drawImage(sprite, x, y, w, h);

  // Capture progress arc
  const t = p.captureProgress / 100;
  if (Math.abs(t) > 0.02) {
    const color = t > 0 ? '#3de0a0' : '#ff4560';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, w / 2 + 4,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * t, t < 0);
    ctx.stroke();
  }

  // Outpost (eco building only now — turret is a first-class entity drawn separately)
  if (p.hasOutpost) {
    const outpost = p.owner === 'player' ? outpostPlayer : outpostEnemy;
    const ow = outpost.width * MAP_SPRITE_SCALE;
    const oh = outpost.height * MAP_SPRITE_SCALE;
    ctx.drawImage(outpost, Math.floor(p.x - ow / 2), Math.floor(p.y - h / 2 - oh + 6), ow, oh);
  }

  if (hover) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.lineDashOffset = -time * 20;
    ctx.beginPath();
    ctx.arc(p.x, p.y, w / 2 + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  }
}

// ============================================================
// Bases
// ============================================================

function drawBase(ctx: CanvasRenderingContext2D, base: Base, state?: MatchState) {
  // Batch B — racial base sprite lookup, fall back to generic
  let sprite: HTMLCanvasElement;
  if (state) {
    const race = base.side === 'player' ? state.playerRace : state.enemyRace;
    const atlas = base.side === 'player' ? basePlayerByRace : baseEnemyByRace;
    sprite = atlas[race] ?? (base.side === 'player' ? basePlayer : baseEnemy);
  } else {
    sprite = base.side === 'player' ? basePlayer : baseEnemy;
  }
  const w = sprite.width * MAP_SPRITE_SCALE;
  const h = sprite.height * MAP_SPRITE_SCALE;
  const x = Math.floor(base.x - w / 2);
  const y = Math.floor(base.y - h / 2);

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(base.x, base.y + h / 2 - 6, w * 0.5, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.drawImage(sprite, x, y, w, h);

  // HP bar
  const barW = 110;
  const barX = base.x - barW / 2;
  const barY = base.y - h / 2 - 14;
  drawBar(
    ctx, barX, barY, barW, 8,
    Math.max(0, base.hp / base.maxHp),
    base.side === 'player' ? '#3de0a0' : '#ff4560',
  );
  ctx.font = 'bold 9px "Press Start 2P", monospace';
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.fillText('BASE', base.x, barY - 4);
}

function drawBaseRubble(ctx: CanvasRenderingContext2D, base: Base) {
  // Just a dark smoke cloud + rubble pile
  ctx.fillStyle = 'rgba(40, 20, 20, 0.6)';
  ctx.beginPath();
  ctx.ellipse(base.x, base.y + 20, 50, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#3a2820';
  ctx.fillRect(base.x - 30, base.y - 5, 60, 28);
  ctx.fillStyle = '#2a1810';
  ctx.fillRect(base.x - 18, base.y - 14, 14, 18);
  ctx.fillRect(base.x + 4, base.y - 10, 12, 14);

  // Smoke wisps
  ctx.fillStyle = 'rgba(80, 70, 70, 0.35)';
  for (let i = 0; i < 4; i++) {
    const dx = (i - 1.5) * 18;
    const dy = -10 - Math.abs(Math.sin(i)) * 16;
    ctx.beginPath();
    ctx.arc(base.x + dx, base.y + dy, 10 + i, 0, Math.PI * 2);
    ctx.fill();
  }

  // REKT label
  ctx.font = 'bold 8px "Press Start 2P", monospace';
  ctx.fillStyle = '#ff6a6a';
  ctx.textAlign = 'center';
  ctx.fillText('REKT', base.x, base.y - 28);
}

// ============================================================
// v2 Slice 6 — Jungle camps (neutral biomass sources)
// ============================================================

function drawJungleCamps(ctx: CanvasRenderingContext2D, s: MatchState) {
  const time = performance.now() * 0.001;
  for (const jc of s.jungleCamps) {
    if (jc.hp <= 0) {
      // Respawn timer indicator — fading circle + countdown
      const r = 14 + Math.sin(time * 3) * 2;
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = '#60d060';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(jc.x, jc.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (jc.respawnTimer > 0) {
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = '#80a080';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.ceil(jc.respawnTimer)}s`, jc.x, jc.y + 3);
      }
      ctx.restore();
      continue;
    }

    const big = jc.tier === 'big';
    const size = big ? 14 : 10;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(jc.x, jc.y + size * 0.7, size * 1.1, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body — green organic blob (biomass vibes)
    ctx.fillStyle = big ? '#40a040' : '#60c060';
    ctx.beginPath();
    ctx.arc(jc.x, jc.y, size, 0, Math.PI * 2);
    ctx.fill();
    // Spots
    ctx.fillStyle = big ? '#70e070' : '#90f090';
    for (let i = 0; i < (big ? 4 : 3); i++) {
      const a = (i / (big ? 4 : 3)) * Math.PI * 2 + time * 0.2;
      ctx.beginPath();
      ctx.arc(jc.x + Math.cos(a) * size * 0.5, jc.y + Math.sin(a) * size * 0.5, size * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Pulsing core — indicates available biomass
    ctx.fillStyle = '#d0ffd0';
    const corePulse = 0.6 + 0.4 * Math.sin(time * 2);
    ctx.globalAlpha = corePulse;
    ctx.beginPath();
    ctx.arc(jc.x, jc.y, size * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Angry eyes (so you know they're "alive")
    ctx.fillStyle = '#ffff00';
    ctx.fillRect(jc.x - size * 0.4, jc.y - size * 0.25, 2, 2);
    ctx.fillRect(jc.x + size * 0.25, jc.y - size * 0.25, 2, 2);

    // Tier badge above
    ctx.fillStyle = '#d0ffd0';
    ctx.font = "8px 'Press Start 2P', monospace";
    ctx.textAlign = 'center';
    ctx.fillText(big ? 'BIG' : '—', jc.x, jc.y - size - 8);
    // Biomass reward number
    ctx.fillStyle = '#80ff80';
    ctx.font = '9px monospace';
    ctx.fillText(`+${jc.biomassReward} BIO`, jc.x, jc.y - size - 20);

    // HP bar if damaged
    if (jc.hp < jc.maxHp) {
      const bw = size * 2;
      const bx = jc.x - bw / 2;
      const by = jc.y + size + 4;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
      const hpRatio = Math.max(0, jc.hp / jc.maxHp);
      ctx.fillStyle = '#80ff80';
      ctx.fillRect(bx, by, bw * hpRatio, 2);
    }
  }
}

// ============================================================
// Batch A — Buff rune shrines
// ============================================================

function drawRunes(ctx: CanvasRenderingContext2D, s: MatchState) {
  const time = performance.now() * 0.001;
  for (const r of s.runes) {
    const buffColor = r.buffKind === 'atk' ? '#ffd040' : '#60c0ff';
    if (!r.active) {
      // Dim rune — show respawn countdown
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = buffColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(r.x, r.y, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (r.cooldown > 0) {
        ctx.fillStyle = buffColor;
        ctx.font = "9px 'Press Start 2P', monospace";
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.ceil(r.cooldown)}s`, r.x, r.y + 4);
      }
      ctx.restore();
      continue;
    }
    // Active — pulsing glow
    const pulse = 0.7 + 0.3 * Math.sin(time * 4);
    // Outer halo
    ctx.save();
    const grad = ctx.createRadialGradient(r.x, r.y, 10, r.x, r.y, 50);
    grad.addColorStop(0, buffColor);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.5 * pulse;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 50, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(r.x, r.y + 12, 18, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stone base
    ctx.fillStyle = '#2a2030';
    ctx.beginPath();
    ctx.ellipse(r.x, r.y + 6, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = buffColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y + 6, 18, 8, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Floating crystal
    const yBob = Math.sin(time * 2) * 2;
    ctx.fillStyle = buffColor;
    ctx.beginPath();
    ctx.moveTo(r.x, r.y - 24 + yBob);
    ctx.lineTo(r.x - 10, r.y - 4 + yBob);
    ctx.lineTo(r.x, r.y + 4 + yBob);
    ctx.lineTo(r.x + 10, r.y - 4 + yBob);
    ctx.closePath();
    ctx.fill();
    // Inner highlight
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = pulse * 0.7;
    ctx.beginPath();
    ctx.moveTo(r.x, r.y - 20 + yBob);
    ctx.lineTo(r.x - 4, r.y - 8 + yBob);
    ctx.lineTo(r.x, r.y - 4 + yBob);
    ctx.lineTo(r.x + 4, r.y - 8 + yBob);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // Label
    ctx.fillStyle = buffColor;
    ctx.font = "8px 'Press Start 2P', monospace";
    ctx.textAlign = 'center';
    ctx.fillText(r.buffKind === 'atk' ? '+ATK' : '+ARMOR', r.x, r.y - 32);

    // Channel bar if being channeled
    if (r.channelerSide != null && r.channelProgress > 0) {
      const pct = Math.min(1, r.channelProgress / 6);
      const bw = 40;
      const bx = r.x - bw / 2;
      const by = r.y + 20;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(bx - 2, by - 2, bw + 4, 8);
      ctx.fillStyle = r.channelerSide === 'player' ? '#3de0a0' : '#ff4a6b';
      ctx.fillRect(bx, by, bw * pct, 4);
      ctx.fillStyle = '#ffffff';
      ctx.font = '9px monospace';
      ctx.fillText(`${Math.ceil(6 - r.channelProgress)}s`, r.x, by + 16);
    }
  }
}

// ============================================================
// v2 Slice 4 — Creep aura (APES) + Pylons (OGs)
// ============================================================

function drawCreep(ctx: CanvasRenderingContext2D, s: MatchState) {
  const time = performance.now() * 0.001;
  for (const c of s.commanders) {
    if (c.race !== 'zerg' || c.eliminated) continue;
    const cx = c.base.x, cy = c.base.y;
    const R = CREEP_AURA_RADIUS;
    // Pulsing aura ring (dashed), behind everything zergy
    ctx.save();
    // Radial gradient splotch — creep-colored
    const grad = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
    const tint = c.side === 'player' ? '64, 32, 96' : '120, 32, 80';
    grad.addColorStop(0, `rgba(${tint}, 0.35)`);
    grad.addColorStop(0.7, `rgba(${tint}, 0.18)`);
    grad.addColorStop(1, `rgba(${tint}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    // Organic splotches — small blobs of creep around the perimeter
    const seed = c.id * 13 + 7;
    for (let i = 0; i < 14; i++) {
      const a = ((seed + i) * 0.45) + time * 0.05;
      const rad = R * (0.55 + 0.35 * (((seed + i * 7) % 11) / 11));
      const bx = cx + Math.cos(a) * rad;
      const by = cy + Math.sin(a) * rad * 0.7;  // squash vertically
      const size = 8 + ((seed + i * 3) % 5);
      ctx.fillStyle = c.side === 'player' ? 'rgba(80, 40, 120, 0.5)' : 'rgba(140, 40, 90, 0.5)';
      ctx.beginPath();
      ctx.ellipse(bx, by, size, size * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dashed perimeter ring
    ctx.setLineDash([6, 4]);
    ctx.lineDashOffset = -time * 10;
    ctx.strokeStyle = c.side === 'player' ? 'rgba(160, 80, 200, 0.4)' : 'rgba(220, 80, 140, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

function drawPylons(ctx: CanvasRenderingContext2D, s: MatchState) {
  const time = performance.now() * 0.001;
  for (const py of s.pylons) {
    const active = py.spawnCooldown > 0;
    const color = py.side === 'player' ? '#60c0ff' : '#ff4a6b';
    const glow = py.side === 'player' ? '#a0e0ff' : '#ffa0b8';

    // Power-field radial gradient (dim if inactive)
    const R = 90;
    ctx.save();
    const grad = ctx.createRadialGradient(py.x, py.y, 20, py.x, py.y, R);
    const alpha = active ? 0.35 : 0.12;
    grad.addColorStop(0, py.side === 'player' ? `rgba(96,192,255,${alpha})` : `rgba(255,80,120,${alpha})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(py.x, py.y, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Footprint shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(py.x, py.y + 14, 22, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hex platform
    ctx.fillStyle = '#1a2240';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const r = 20;
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      const px = py.x + Math.cos(a) * r;
      const pyy = py.y + 10 + Math.sin(a) * r * 0.55;
      if (i === 0) ctx.moveTo(px, pyy); else ctx.lineTo(px, pyy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crystal shaft — pulsing
    const pulse = 0.7 + 0.3 * Math.sin(time * 3);
    ctx.fillStyle = '#0a1428';
    ctx.fillRect(py.x - 4, py.y - 24, 8, 30);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(py.x, py.y - 30);
    ctx.lineTo(py.x - 6, py.y - 10);
    ctx.lineTo(py.x + 6, py.y - 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = glow;
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.moveTo(py.x, py.y - 28);
    ctx.lineTo(py.x - 3, py.y - 12);
    ctx.lineTo(py.x + 3, py.y - 12);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    // Floor line highlight
    ctx.fillRect(py.x - 2, py.y - 26, 4, 2);

    // Charges indicator — little diamonds above
    for (let i = 0; i < 3; i++) {
      const cx = py.x - 12 + i * 12;
      const cy = py.y - 38;
      const lit = i < py.spawnCooldown;
      ctx.fillStyle = lit ? glow : '#22304a';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 3);
      ctx.lineTo(cx + 3, cy);
      ctx.lineTo(cx, cy + 3);
      ctx.lineTo(cx - 3, cy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // HP bar
    const hpRatio = Math.max(0, py.hp / py.maxHp);
    const bx = py.x - 18, by = py.y - 46, bw = 36, bh = 3;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.fillStyle = hpRatio > 0.5 ? color : hpRatio > 0.25 ? '#ffd040' : '#ff4a6b';
    ctx.fillRect(bx, by, bw * hpRatio, bh);
  }
}

// ============================================================
// Turrets — first-class map entities (v2 Slice 1)
// ============================================================

function drawTurrets(ctx: CanvasRenderingContext2D, s: MatchState) {
  for (const t of s.turrets) {
    const color = t.side === 'player' ? '#3de0a0' : '#ff4a6b';
    const rimColor = t.side === 'player' ? '#7cf0bd' : '#ff8a9e';
    const hpRatio = Math.max(0, t.hp / t.maxHp);

    // Decay hint — faded if off-point and decaying
    const decaying = t.kind === 'point' && t.decayTimer > 0;
    if (decaying) ctx.globalAlpha = 0.55;

    // Footprint shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(t.x, t.y + 10, 16, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Base platform — hexagonal footprint
    ctx.fillStyle = t.kind === 'base' ? '#20273a' : '#2a3550';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const r = 14;
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      const px = t.x + Math.cos(a) * r;
      const py = t.y + 6 + Math.sin(a) * r * 0.55;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tower body — 3D box look
    ctx.fillStyle = '#141c2e';
    ctx.fillRect(t.x - 10, t.y - 22, 20, 22);
    ctx.fillStyle = '#1f2a44';
    ctx.fillRect(t.x - 8, t.y - 20, 16, 18);
    // Gun barrel(s) — race-flavored
    if (t.race === 'terran') {
      // twin gun barrels
      ctx.fillStyle = color;
      ctx.fillRect(t.x - 7, t.y - 28, 4, 10);
      ctx.fillRect(t.x + 3, t.y - 28, 4, 10);
      ctx.fillStyle = rimColor;
      ctx.fillRect(t.x - 7, t.y - 28, 4, 2);
      ctx.fillRect(t.x + 3, t.y - 28, 4, 2);
    } else if (t.race === 'zerg') {
      // organic spike crawler
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(t.x, t.y - 34);
      ctx.lineTo(t.x - 6, t.y - 22);
      ctx.lineTo(t.x + 6, t.y - 22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = rimColor;
      ctx.fillRect(t.x - 1, t.y - 34, 2, 12);
    } else {
      // crystal cannon
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(t.x - 5, t.y - 22);
      ctx.lineTo(t.x, t.y - 32);
      ctx.lineTo(t.x + 5, t.y - 22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(t.x - 1, t.y - 30, 2, 6);
    }

    // Eye/light — pulses based on cooldown-ready
    const ready = t.cooldown <= 0.1;
    ctx.fillStyle = ready ? rimColor : color;
    ctx.fillRect(t.x - 2, t.y - 14, 4, 3);

    // HP bar on top
    const bx = t.x - 14, by = t.y - 40, bw = 28, bh = 3;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.fillStyle = hpRatio > 0.5 ? '#3de0a0' : hpRatio > 0.25 ? '#ffd040' : '#ff4a6b';
    ctx.fillRect(bx, by, bw * hpRatio, bh);

    // Range ring — only show on hover/damaged for clarity
    if (t.hp < t.maxHp) {
      // (skipped — keeping it clean)
    }

    if (decaying) ctx.globalAlpha = 1;
  }
}

// ============================================================
// Projectiles with trails
// ============================================================

function drawProjectiles(ctx: CanvasRenderingContext2D, s: MatchState) {
  for (const p of s.projectiles) {
    const dx = p.tx - p.x, dy = p.ty - p.y;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      const nx = dx / len, ny = dy / len;
      for (let i = 1; i <= 3; i++) {
        const t = i / 3;
        const alpha = Math.floor((1 - t) * 140).toString(16).padStart(2, '0');
        ctx.fillStyle = p.color + alpha;
        ctx.beginPath();
        ctx.arc(p.x - nx * i * 5, p.y - ny * i * 5, Math.max(0.5, 2 - i * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ============================================================
// Units — sprite-based with animation state
// ============================================================

function drawUnits(ctx: CanvasRenderingContext2D, s: MatchState, hoverSquadId: number | null) {
  const sorted = [...s.units].sort((a, b) => a.y - b.y);
  for (const u of sorted) {
    const isHover = hoverSquadId === u.squadId;
    const isSelected = s.selectedSquadId !== null && u.squadId === s.selectedSquadId;
    drawUnit(ctx, u, isHover, isSelected, s.time, s);
  }
  // Batch B — render stance badge once per player squad (above leader unit)
  const squadLeader = new Map<number, Unit>();
  for (const u of s.units) {
    if (u.side !== 'player' || u.hp <= 0 || u.squadId < 0) continue;
    if (!squadLeader.has(u.squadId)) squadLeader.set(u.squadId, u);
  }
  for (const [sqId, u] of squadLeader) {
    const sq = s.squads.find(x => x.id === sqId);
    if (!sq) continue;
    if (sq.stance === 'aggressive') continue;  // default — no badge
    const label = sq.stance === 'hold' ? 'HOLD' : 'PATROL';
    const color = sq.stance === 'hold' ? '#ffd040' : '#5aa9ff';
    const bx = Math.floor(u.x);
    const by = Math.floor(u.y) - 28;
    ctx.save();
    ctx.font = "7px 'Press Start 2P', monospace";
    const textW = ctx.measureText(label).width;
    // Badge background
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(bx - textW/2 - 3, by - 6, textW + 6, 10);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - textW/2 - 3, by - 6, textW + 6, 10);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(label, bx, by + 1);
    ctx.restore();
  }
}

function drawUnit(
  ctx: CanvasRenderingContext2D, u: Unit,
  hover: boolean, selected: boolean, time: number, s: MatchState,
) {
  const atlas = u.side === 'player' ? unitSprites : unitSpritesEnemy;
  const frames = atlas[u.archetype.id];
  if (!frames) return;

  let frame: HTMLCanvasElement;
  const walkLen   = Math.max(1, frames.walkP.length);
  const attackLen = Math.max(1, frames.attackP.length);
  const walkCycle   = Math.floor(u.animTime * 10) % walkLen;
  const attackCycle = Math.floor(u.animTime * 10) % attackLen;

  if (u.attackFlash > 0 || u.anim === 'attack') {
    frame = u.side === 'player' ? frames.attackP[attackCycle] : frames.attackE[attackCycle];
  } else if (u.anim === 'walk') {
    frame = u.side === 'player' ? frames.walkP[walkCycle] : frames.walkE[walkCycle];
  } else {
    const idleFrame = Math.floor(u.animTime * 2) % Math.max(1, frames.idle.length);
    frame = frames.idle[idleFrame];
  }

  const w = frame.width * SPRITE_SCALE;
  const h = frame.height * SPRITE_SCALE;
  const sx = Math.floor(u.x - w / 2);
  const sy = Math.floor(u.y - h + u.archetype.size + 2);

  // Shadow
  const bobLift = u.anim === 'walk' ? (Math.sin(time * 12 + u.bob) * 1) : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(u.x, u.y + (u.isHero ? 4 : 2), u.archetype.size + 2, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  // v2 Slice 4 — racial passive indicators
  // Compute inline to avoid threading the helpers into the renderer module.
  const mySideRace = u.side === 'player' ? s.playerRace : s.enemyRace;
  if (!u.isHero && mySideRace === 'terran') {
    const c = s.commanders.find(cm => cm.id === u.commanderId);
    if (c?.stance === 'shield_wall') {
      // Dashed cyan aura
      ctx.save();
      ctx.strokeStyle = `rgba(96, 192, 255, 0.7)`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 2]);
      ctx.lineDashOffset = -time * 14;
      ctx.beginPath();
      ctx.arc(u.x, u.y + 2, u.archetype.size + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }
  if (!u.isHero && mySideRace === 'zerg') {
    // Check creep — inline so we don't import the engine helper
    let onCreep = false;
    for (const c of s.commanders) {
      if (c.race !== 'zerg' || c.eliminated || c.side !== u.side) continue;
      const dx = u.x - c.base.x, dy = u.y - c.base.y;
      if (dx * dx + dy * dy < CREEP_AURA_RADIUS * CREEP_AURA_RADIUS) { onCreep = true; break; }
    }
    if (onCreep) {
      // Subtle purple splash underfoot
      ctx.fillStyle = 'rgba(140, 60, 180, 0.25)';
      ctx.beginPath();
      ctx.ellipse(u.x, u.y + 3, u.archetype.size + 3, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Selection pulse ring
  if (selected) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 8);
    ctx.strokeStyle = `rgba(255, 220, 80, ${0.6 + pulse * 0.4})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(u.x, u.y + 2, u.archetype.size + 6 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Buff aura
  if (u.buffTimer > 0) {
    const a = Math.min(1, u.buffTimer / 2) * 0.6;
    ctx.strokeStyle = `rgba(255, 160, 64, ${a})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(u.x, u.y + 2, u.archetype.size + 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Hero glow underneath
  if (u.isHero) {
    ctx.save();
    ctx.globalAlpha = 0.4;
    const grd = ctx.createRadialGradient(u.x, u.y, 4, u.x, u.y, 28);
    grd.addColorStop(0, u.archetype.color);
    grd.addColorStop(1, u.archetype.color + '00');
    ctx.fillStyle = grd;
    ctx.fillRect(u.x - 28, u.y - 28, 56, 56);
    ctx.restore();
  }

  // Sprite — with attack shake
  const isAttacking = u.anim === 'attack' || u.attackFlash > 0;
  const shakeX = isAttacking ? (Math.random() - 0.5) * 4 : 0;
  const shakeY = isAttacking ? (Math.random() - 0.5) * 2 : 0;
  const drawSX = sx + Math.floor(shakeX);
  const drawSY = sy + Math.floor(bobLift) + Math.floor(shakeY);
  ctx.drawImage(frame, drawSX, drawSY, w, h);

  // Attack flash overlay
  if (u.attackFlash > 0) {
    ctx.save();
    ctx.globalAlpha = u.attackFlash / 0.2 * 0.35;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(frame, drawSX, drawSY, w, h);
    ctx.restore();
  }

  // Spark burst when attacking
  if (u.attackFlash > 0) {
    drawAttackSparks(ctx, u.x, u.y, u.attackFlash / 0.2);
  }

  // Hover ring
  if (hover && !selected) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.arc(u.x, u.y + 2, u.archetype.size + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // HP bar
  if (u.isHero || u.hp < u.maxHp) {
    const bw = u.isHero ? 36 : 18;
    drawBar(
      ctx, u.x - bw / 2, sy - 4,
      bw, u.isHero ? 4 : 2,
      Math.max(0, u.hp / u.maxHp),
      u.side === 'player' ? '#3de0a0' : '#ff4560',
    );
  }

  // Hero name tag
  if (u.isHero) {
    ctx.font = 'bold 8px "Press Start 2P", monospace';
    ctx.fillStyle = u.archetype.color;
    ctx.textAlign = 'center';
    ctx.fillText(u.archetype.name.toUpperCase(), u.x, sy - 8);
  }
}

// ============================================================
// Attack sparks — moggmon battle VFX
// ============================================================

function drawAttackSparks(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, intensity: number,
) {
  const count = 6;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const len = (4 + Math.random() * 8) * intensity;
    const ex = cx + Math.cos(angle) * len;
    const ey = cy + Math.sin(angle) * len;
    // Outer spark — gold
    ctx.strokeStyle = `rgba(255, 208, 64, ${intensity * 0.9})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    // Inner core — white
    ctx.strokeStyle = `rgba(255, 255, 255, ${intensity * 0.6})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * len * 0.5, cy + Math.sin(angle) * len * 0.5);
    ctx.stroke();
  }
  // Central flash dot
  ctx.fillStyle = `rgba(255, 255, 200, ${intensity})`;
  ctx.beginPath();
  ctx.arc(cx, cy, 2 * intensity + 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ============================================================
// VFX
// ============================================================

function drawVfx(ctx: CanvasRenderingContext2D, s: MatchState) {
  for (const v of s.vfx) {
    const t = Math.max(0, v.life / v.maxLife);
    switch (v.kind) {
      case 'hit':      drawHit(ctx, v, t); break;
      case 'spark':    drawSpark(ctx, v, t); break;
      case 'capture':  drawCaptureBurst(ctx, v, t); break;
      case 'muzzle':   drawMuzzle(ctx, v, t); break;
      case 'gib':      drawGib(ctx, v, t); break;
      case 'smoke':    drawSmoke(ctx, v, t); break;
      case 'text':     drawVfxText(ctx, v, t); break;
      case 'blast':    drawBlast(ctx, v, t); break;
      case 'lightning':drawLightning(ctx, v, t); break;
      case 'heal':     drawHealSparkle(ctx, v, t); break;
    }
  }
}

function drawBlast(ctx: CanvasRenderingContext2D, v: Vfx, t: number) {
  const color = v.color ?? '#ffd040';
  const inv = 1 - t;
  // Shockwave ring (fast expand)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = color;
  ctx.lineWidth = 4 * t;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 20 + inv * 80, 0, Math.PI * 2);
  ctx.stroke();
  // Inner flash
  const grd = ctx.createRadialGradient(v.x, v.y, 4, v.x, v.y, 60 + inv * 40);
  grd.addColorStop(0, '#ffffff' + Math.floor(t * 255).toString(16).padStart(2, '0'));
  grd.addColorStop(0.3, color + Math.floor(t * 180).toString(16).padStart(2, '0'));
  grd.addColorStop(1, color + '00');
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 60 + inv * 40, 0, Math.PI * 2);
  ctx.fill();
  // Secondary ring
  ctx.strokeStyle = color + Math.floor(t * 200).toString(16).padStart(2, '0');
  ctx.lineWidth = 2 * t;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 10 + inv * 60, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawLightning(ctx: CanvasRenderingContext2D, v: Vfx, t: number) {
  if (t < 0.1) return;
  const color = v.color ?? '#e0a0ff';
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1 + t * 2;
  ctx.beginPath();
  // Jagged bolt from top
  let x = v.x, y = v.y - 40;
  ctx.moveTo(x, y);
  for (let i = 0; i < 6; i++) {
    x += (Math.random() - 0.5) * 12;
    y += 8;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
  // Glow
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.restore();
}

function drawHealSparkle(ctx: CanvasRenderingContext2D, v: Vfx, t: number) {
  const color = v.color ?? '#40ff80';
  const inv = 1 - t;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = color;
  ctx.globalAlpha = t;
  // Rising particles
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + inv * 3;
    const px = v.x + Math.cos(a) * 6;
    const py = v.y - inv * 15 + Math.sin(a) * 3;
    ctx.fillRect(Math.floor(px), Math.floor(py), 2, 2);
  }
  // Cross sparkle
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(v.x - 1, v.y - inv * 10, 2, 1);
  ctx.fillRect(v.x - 2, v.y - inv * 10, 4, 1);
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawHit(ctx: CanvasRenderingContext2D, v: Vfx, t: number) {
  const color = v.color ?? '#fff';
  const inv = 1 - t;
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5 * t;
  const r1 = 3 + inv * 6;
  const r2 = 6 + inv * 10;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + inv * 0.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = color;
  ctx.globalAlpha = t;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 2 + inv * 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawSpark(ctx: CanvasRenderingContext2D, v: Vfx, t: number) {
  const color = v.color ?? '#fff';
  const inv = 1 - t;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2 * t;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 4 + inv * 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1 * t;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 2 + inv * 12, 0, Math.PI * 2);
  ctx.stroke();
}

function drawCaptureBurst(ctx: CanvasRenderingContext2D, v: Vfx, t: number) {
  const color = v.color ?? '#fff';
  const inv = 1 - t;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3 * t;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 10 + inv * 40, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.globalAlpha = t * 0.5;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 8 + inv * 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawMuzzle(ctx: CanvasRenderingContext2D, v: Vfx, t: number) {
  const color = v.color ?? '#ffe040';
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = color;
  ctx.globalAlpha = t;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 5 * t + 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(v.x, v.y, 2 * t + 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawGib(ctx: CanvasRenderingContext2D, v: Vfx, t: number) {
  const color = v.color ?? '#c44';
  ctx.fillStyle = color;
  ctx.globalAlpha = Math.min(1, t * 2);
  ctx.fillRect(Math.floor(v.x), Math.floor(v.y), 2, 2);
  ctx.globalAlpha = 1;
}

function drawSmoke(ctx: CanvasRenderingContext2D, v: Vfx, t: number) {
  const inv = 1 - t;
  const r = 4 + inv * 14;
  ctx.fillStyle = v.color ?? '#444';
  ctx.globalAlpha = t * 0.4;
  ctx.beginPath();
  ctx.arc(v.x, v.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawVfxText(ctx: CanvasRenderingContext2D, v: Vfx, t: number) {
  ctx.font = 'bold 12px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.globalAlpha = Math.min(1, t * 1.4);
  ctx.fillStyle = '#000';
  ctx.fillText(v.text ?? '', v.x + 1, v.y - (1 - t) * 30 + 1);
  ctx.fillStyle = v.color ?? '#fff';
  ctx.fillText(v.text ?? '', v.x, v.y - (1 - t) * 30);
  ctx.globalAlpha = 1;
}

// ============================================================
// Post-processing
// ============================================================

function drawVignette(ctx: CanvasRenderingContext2D) {
  const g = ctx.createRadialGradient(
    ARENA_W / 2, ARENA_H / 2, ARENA_W * 0.35,
    ARENA_W / 2, ARENA_H / 2, ARENA_W * 0.75,
  );
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);
}

let scanCache: HTMLCanvasElement | null = null;
function drawScanlines(ctx: CanvasRenderingContext2D) {
  if (!scanCache) {
    scanCache = document.createElement('canvas');
    scanCache.width = 2;
    scanCache.height = 3;
    const c = scanCache.getContext('2d')!;
    c.fillStyle = 'rgba(0, 0, 0, 0.1)';
    c.fillRect(0, 0, 2, 1);
  }
  const pat = ctx.createPattern(scanCache, 'repeat');
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);
  }
}

function drawHoverCursor(ctx: CanvasRenderingContext2D, mx: number, my: number) {
  ctx.strokeStyle = 'rgba(255, 220, 120, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(mx - 10, my); ctx.lineTo(mx - 3, my);
  ctx.moveTo(mx + 3, my); ctx.lineTo(mx + 10, my);
  ctx.moveTo(mx, my - 10); ctx.lineTo(mx, my - 3);
  ctx.moveTo(mx, my + 3); ctx.lineTo(mx, my + 10);
  ctx.stroke();
}

function drawBar(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, pct: number, color: string,
) {
  ctx.fillStyle = '#000';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, w * pct), h);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(x, y, Math.max(0, w * pct), 1);
}

// ============================================================
// Dragon pit
// ============================================================

function drawDragon(ctx: CanvasRenderingContext2D, s: MatchState) {
  const d = s.dragon;
  const cx = d.x, cy = d.y;
  const t = performance.now() * 0.001;

  // Always draw the pit ring (visible even when dead)
  ctx.save();
  ctx.globalAlpha = d.alive ? 1 : 0.5;

  // Pit floor — dark circular area
  const pitGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 90);
  pitGrad.addColorStop(0, 'rgba(60, 30, 20, 0.7)');
  pitGrad.addColorStop(1, 'rgba(10, 5, 0, 0)');
  ctx.fillStyle = pitGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 90, 0, Math.PI * 2);
  ctx.fill();

  // Pit rim
  ctx.strokeStyle = d.alive ? 'rgba(255, 180, 60, 0.7)' : 'rgba(120, 80, 40, 0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 6]);
  ctx.lineDashOffset = -t * 15;
  ctx.beginPath();
  ctx.arc(cx, cy, 80, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  if (d.alive) {
    // Dragon body: spiky orange / red creature with pulse
    const pulse = 1 + Math.sin(t * 3) * 0.05;
    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 25, 50 * pulse, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wings (flap)
    const flap = Math.sin(t * 4) * 12;
    ctx.fillStyle = '#8a2020';
    // Left wing
    ctx.beginPath();
    ctx.moveTo(cx - 20, cy - 5);
    ctx.quadraticCurveTo(cx - 60, cy - 20 - flap, cx - 50, cy + 10);
    ctx.quadraticCurveTo(cx - 35, cy, cx - 20, cy - 5);
    ctx.fill();
    // Right wing
    ctx.beginPath();
    ctx.moveTo(cx + 20, cy - 5);
    ctx.quadraticCurveTo(cx + 60, cy - 20 - flap, cx + 50, cy + 10);
    ctx.quadraticCurveTo(cx + 35, cy, cx + 20, cy - 5);
    ctx.fill();

    // Body
    ctx.fillStyle = '#c04020';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 28 * pulse, 24 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    // Belly
    ctx.fillStyle = '#ffa040';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5, 18, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = '#801010';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 20, 16, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing eyes
    ctx.fillStyle = '#ffff80';
    ctx.fillRect(cx - 7, cy - 22, 4, 3);
    ctx.fillRect(cx + 3, cy - 22, 4, 3);
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(cx - 6, cy - 21, 2, 2);
    ctx.fillRect(cx + 4, cy - 21, 2, 2);

    // Spikes on back
    ctx.fillStyle = '#400000';
    for (let i = -2; i <= 2; i++) {
      const sx = cx + i * 8;
      const sy = cy - 15;
      ctx.beginPath();
      ctx.moveTo(sx - 3, sy);
      ctx.lineTo(sx, sy - 8);
      ctx.lineTo(sx + 3, sy);
      ctx.closePath();
      ctx.fill();
    }

    // Tail
    ctx.strokeStyle = '#c04020';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 15);
    ctx.quadraticCurveTo(cx + 30 + Math.sin(t * 2) * 10, cy + 40, cx + 50, cy + 30);
    ctx.stroke();

    // HP bar
    const barW = 160;
    const barX = cx - barW / 2;
    const barY = cy - 60;
    drawBar(ctx, barX, barY, barW, 10, d.hp / d.maxHp, '#ff6040');
    ctx.font = 'bold 10px "Press Start 2P", monospace';
    ctx.fillStyle = '#ffd040';
    ctx.textAlign = 'center';
    ctx.fillText('🐲 DRAGON', cx, barY - 6);

    // Who's winning the dragon fight
    const total = d.dmgByPlayer + d.dmgByEnemy;
    if (total > 50) {
      const pctP = d.dmgByPlayer / total;
      ctx.fillStyle = '#0008';
      ctx.fillRect(barX - 1, barY + 13, barW + 2, 4);
      ctx.fillStyle = '#3de0a0';
      ctx.fillRect(barX, barY + 14, barW * pctP, 2);
      ctx.fillStyle = '#ff4560';
      ctx.fillRect(barX + barW * pctP, barY + 14, barW * (1 - pctP), 2);
    }
  } else {
    // Dragon is dead — show respawn countdown
    ctx.fillStyle = '#555';
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = 'bold 9px "Press Start 2P", monospace';
    ctx.fillStyle = '#888';
    ctx.textAlign = 'center';
    ctx.fillText('DRAGON RETURNS', cx, cy - 30);
    ctx.fillStyle = '#ffd040';
    ctx.fillText(`${Math.ceil(d.respawnTimer)}s`, cx, cy + 4);
  }
  ctx.restore();
}
