// Loads CC0 Moggmon pixel sprites from public/assets/moggmon/ and builds
// UnitSpriteFrames maps that replace the procedural sprites in sprites.ts.
//
// Each moggmon has a 1280×56 PNG with 23 horizontal frames (64×64 source each).
// We slice all 23 frames and use them for every animation state:
//   idle    → frames 0–1  (slow 2fps breathing)
//   walkP   → frames 0–22 (full strip, 10fps, facing right — normal)
//   walkE   → frames 0–22 mirrored horizontally (facing left)
//   attackP → frames 0–22 (shake applied in renderer)
//   attackE → frames 0–22 mirrored (shake applied in renderer)
//
// Both unitSprites and unitSpritesEnemy receive the same UnitSpriteFrames
// object per archetype. The renderer picks walkP vs walkE based on u.side.

import type { UnitSpriteFrames } from './sprites';
import { setMoggmonSprites } from './sprites';

// archetype id → moggmon file id (zero-padded 3 digits)
export const MOGGMON_MAP: Record<string, string> = {
  // Terran / NORMIES
  marine:     '001', // Patapim Sprout
  marauder:   '004', // Tung
  firebat:    '005', // Tung Tung
  medic:      '007', // Trelalero
  engineer:   '019', // Pipi Camelo
  drone:      '021', // Voli Camelo
  tank:       '006', // Tung Tung Tung Sahur
  viking:     '018', // Voli Bunny Ultra
  // Zerg / APES
  zergling:   '013', // Spidi Boo
  hydralisk:  '014', // Spidi Boo Plus
  roach:      '015', // Spidi Boo Boo
  baneling:   '010', // Spidi Bluebe
  lurker:     '011', // Spidi Bluebe Plus
  mutalisk:   '009', // Trelalero Cannone
  ultralisk:  '003', // Brr Brr Patapim
  // Protoss / OGs
  zealot:     '016', // Voli Bunny
  stalker:    '017', // Voli Bunny Prime
  observer:   '002', // Patapim Brr
  templar:    '008', // Tralalero Tralala
  archon:     '020', // Pipi Camelo Max
  colossus:   '022', // Voli Camelo Plus
  immortal:   '023', // Ombra Boo
  phoenix:    '024', // Ombra Boo Plus
  // Heroes — Terran
  raynor:     '027', // Pira Fuoco
  kerrigan_g: '028', // Pira Fuoco Max
  nova:       '029', // Pira Fuoco Ultra
  // Heroes — Zerg
  kerrigan:   '030', // Spidi Rosso
  zagara:     '031', // Spidi Rosso Plus
  abathur:    '032', // Spidi Rosso Boss
  // Heroes — Protoss
  tassadar:   '033', // Voli Acqua
  zeratul:    '034', // Voli Acqua Prime
  artanis:    '035', // Voli Acqua Ultra
};

// Moggmon ID → display name (for hero name tags in renderer)
export const MOGGMON_NAMES: Record<string, string> = {
  '001': 'Patapim Sprout',    '002': 'Patapim Brr',
  '003': 'Brr Brr Patapim',   '004': 'Tung',
  '005': 'Tung Tung',         '006': 'Tung Tung Tung Sahur',
  '007': 'Trelalero',         '008': 'Tralalero Tralala',
  '009': 'Trelalero Cannone', '010': 'Spidi Bluebe',
  '011': 'Spidi Bluebe Plus', '012': 'Spidi Bluebe Boss',
  '013': 'Spidi Boo',         '014': 'Spidi Boo Plus',
  '015': 'Spidi Boo Boo',     '016': 'Voli Bunny',
  '017': 'Voli Bunny Prime',  '018': 'Voli Bunny Ultra',
  '019': 'Pipi Camelo',       '020': 'Pipi Camelo Max',
  '021': 'Voli Camelo',       '022': 'Voli Camelo Plus',
  '023': 'Ombra Boo',         '024': 'Ombra Boo Plus',
  '025': 'Ombra Boo Boo',     '026': 'Ombra Boo Boo',
  '027': 'Pira Fuoco',        '028': 'Pira Fuoco Max',
  '029': 'Pira Fuoco Ultra',  '030': 'Spidi Rosso',
  '031': 'Spidi Rosso Plus',  '032': 'Spidi Rosso Boss',
  '033': 'Voli Acqua',        '034': 'Voli Acqua Prime',
  '035': 'Voli Acqua Ultra',
};

interface AtlasFrame {
  filename: string;
  frame: { x: number; y: number; w: number; h: number };
  spriteSourceSize: { x: number; y: number; w: number; h: number };
  sourceSize: { w: number; h: number };
}
interface Atlas {
  textures: [{
    frames: AtlasFrame[];
  }];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

// Render at original source size for crisp pixel art (no downscale blur).
// Source is 64×64; SPRITE_SCALE=2 → 128px on screen.
const MOGGMON_OUT = 64;

function sliceFrame(img: HTMLImageElement, f: AtlasFrame): HTMLCanvasElement {
  const { x, y, w, h } = f.frame;
  const { w: sw, h: sh } = f.sourceSize;
  const { x: ox, y: oy } = f.spriteSourceSize;
  const scale = MOGGMON_OUT / sw;
  const out = document.createElement('canvas');
  out.width = MOGGMON_OUT; out.height = Math.round(sh * scale);
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, x, y, w, h, ox * scale, oy * scale, w * scale, h * scale);
  return out;
}

function mirrorCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = src.width; out.height = src.height;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(src.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(src, 0, 0);
  return out;
}

async function loadMoggmon(id: string): Promise<UnitSpriteFrames> {
  const base = `/assets/moggmon/${id}`;
  const [img, atlas] = await Promise.all([
    loadImage(`${base}.png`),
    fetch(`${base}.json`).then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${base}.json`);
      return r.json() as Promise<Atlas>;
    }),
  ]);

  // frames is an array already in order inside textures[0]
  const orderedFrames = atlas.textures[0].frames
    .slice()
    .sort((a, b) => a.filename.localeCompare(b.filename))
    .map(f => sliceFrame(img, f));

  // Original sprite faces LEFT. Mirror it so player units (going right) face right.
  // Enemy units go left → use original (left-facing) frames.
  const mirroredFrames = orderedFrames.map(mirrorCanvas);
  const idleFrames = mirroredFrames;

  return {
    idle:    [idleFrames[0], idleFrames[1] ?? idleFrames[0]],
    walkP:   mirroredFrames, // player goes right  → mirrored = faces right ✓
    walkE:   orderedFrames,  // enemy goes left    → original = faces left  ✓
    attackP: mirroredFrames,
    attackE: orderedFrames,
  };
}

export async function loadMoggmonSprites(): Promise<void> {
  const uniqueIds = [...new Set(Object.values(MOGGMON_MAP))];
  console.log(`[moggmon] loading ${uniqueIds.length} sprites...`);

  const loaded = new Map<string, UnitSpriteFrames>();
  await Promise.all(
    uniqueIds.map(async mid => {
      try {
        loaded.set(mid, await loadMoggmon(mid));
      } catch (e) {
        console.warn(`[moggmon] failed to load ${mid}:`, e);
      }
    })
  );
  console.log(`[moggmon] loaded ${loaded.size}/${uniqueIds.length} sprites OK`);

  const playerMap: Record<string, UnitSpriteFrames> = {};
  const enemyMap: Record<string, UnitSpriteFrames> = {};

  for (const [archetypeId, mid] of Object.entries(MOGGMON_MAP)) {
    const frames = loaded.get(mid);
    if (!frames) continue;
    // Both maps share the same frames object.
    // Renderer uses walkP/attackP for player side, walkE/attackE for enemy side.
    playerMap[archetypeId] = frames;
    enemyMap[archetypeId] = frames;
  }

  setMoggmonSprites(playerMap, enemyMap);
}
