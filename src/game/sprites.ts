// War Clash sprite bank — V2 top-tier procedural pixel art.
//
// Everything is drawn programmatically into offscreen canvases at module
// init time. Compared to V1 this pass delivers:
//  - Bigger native sprite canvas (units 24×28) for more detail
//  - Proper 4-frame leg-cycle walk (alternating feet)
//  - Rim-lighting & softer shading via layered pixel passes
//  - Race-specific silhouettes with hand-crafted armor/body detail
//  - Dynamic team-color accents (shoulder pads, banners, trim)
//  - Detailed heroes with glowing auras + weapons
//  - Richer structures (animated capture points, turrets w/ barrels)
//  - Terrain tiles with cracks, grates, and tech pattern overlays

export const SPRITE_SCALE = 2;
export const MAP_SPRITE_SCALE = 3;

type UnitKind =
  | 'marine' | 'marauder' | 'firebat'
  | 'zergling' | 'hydralisk' | 'roach'
  | 'zealot' | 'stalker' | 'archon'
  | 'tank' | 'viking' | 'ultralisk' | 'mutalisk' | 'immortal' | 'phoenix'
  // v2 Slice 3 — bible roster additions
  | 'medic' | 'engineer' | 'drone'      // Terran support / builder / scout
  | 'baneling' | 'lurker'               // Zerg suicide / stealth
  | 'observer' | 'templar' | 'colossus' // Protoss scout / caster / siege
  | 'raynor' | 'nova' | 'kerrigan' | 'zagara' | 'tassadar' | 'zeratul'
  | 'abathur' | 'artanis';

export interface UnitSpriteFrames {
  idle: HTMLCanvasElement[];      // 2 breathing frames
  walkP: HTMLCanvasElement[];     // 4-frame walk facing right
  walkE: HTMLCanvasElement[];     // 4-frame walk facing left
  attackP: HTMLCanvasElement[];   // 2-frame attack
  attackE: HTMLCanvasElement[];
}

// ----------------------------------------------------------------
// Pixel canvas helper
// ----------------------------------------------------------------

class Pix {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w: number; h: number;

  constructor(w: number, h: number) {
    this.w = w; this.h = h;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    this.canvas = c;
    this.ctx = c.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
  }

  px(x: number, y: number, color: string) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x | 0, y | 0, 1, 1);
  }

  rect(x: number, y: number, w: number, h: number, color: string) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x | 0, y | 0, w | 0, h | 0);
  }

  circle(cx: number, cy: number, r: number, color: string) {
    for (let y = -r; y <= r; y++) {
      for (let x = -r; x <= r; x++) {
        if (x * x + y * y <= r * r) this.px(cx + x, cy + y, color);
      }
    }
  }

  ring(cx: number, cy: number, r: number, color: string) {
    for (let y = -r; y <= r; y++) {
      for (let x = -r; x <= r; x++) {
        const d = x * x + y * y;
        if (d <= r * r && d >= (r - 1) * (r - 1)) this.px(cx + x, cy + y, color);
      }
    }
  }

  hline(x: number, y: number, len: number, color: string) {
    this.rect(x, y, len, 1, color);
  }
  vline(x: number, y: number, len: number, color: string) {
    this.rect(x, y, 1, len, color);
  }

  /** Draw a 1-pixel dark outline around all opaque pixels */
  outline(color: string) {
    const img = this.ctx.getImageData(0, 0, this.w, this.h);
    const data = img.data;
    const copy = new Uint8ClampedArray(data);
    const alpha = (i: number) => copy[i * 4 + 3];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        if (alpha(i) > 0) continue;
        const up    = y > 0 ? alpha(i - this.w) : 0;
        const down  = y < this.h - 1 ? alpha(i + this.w) : 0;
        const left  = x > 0 ? alpha(i - 1) : 0;
        const right = x < this.w - 1 ? alpha(i + 1) : 0;
        if (up || down || left || right) this.px(x, y, color);
      }
    }
  }

  /** Add a rim-lit top edge (sample opaque pixels and tint the one above) */
  rimLight(color: string) {
    const img = this.ctx.getImageData(0, 0, this.w, this.h);
    const data = img.data;
    const alpha = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
      return data[(y * this.w + x) * 4 + 3];
    };
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (alpha(x, y) > 0 && alpha(x, y - 1) === 0) {
          this.px(x, y, color);
        }
      }
    }
  }

  clone(): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = this.w; out.height = this.h;
    const octx = out.getContext('2d')!;
    octx.imageSmoothingEnabled = false;
    octx.drawImage(this.canvas, 0, 0);
    return out;
  }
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

// ----------------------------------------------------------------
// Palettes
// ----------------------------------------------------------------

const TERRAN = {
  armor: '#a8b2c0', armorDark: '#5a6478', armorHilite: '#e0e8f4', armorShadow: '#3a4050',
  visor: '#4a9eff', visorLit: '#c8e8ff',
  accent: '#d94c4c', accentDark: '#7a1818',
  gun: '#2a2e38', gunHilite: '#4a5060', gunMuzzle: '#ffd060',
  boot: '#2a2e36', bootHilite: '#4a5060',
};

const ZERG = {
  shell: '#8a2aa0', shellDark: '#3a0f48', shellHilite: '#d070e0', shellShadow: '#20062a',
  flesh: '#d06090', fleshDark: '#7a2040',
  claw: '#e4d070', clawDark: '#7a6a20', clawHilite: '#fff0a0',
  eye: '#ff4060', eyeLit: '#ffff80',
  blood: '#4ac080',
};

const PROTOSS = {
  armor: '#e8bc40', armorDark: '#805020', armorHilite: '#fff4a0', armorShadow: '#3a2208',
  robe: '#4060d0', robeDark: '#101840',
  glow: '#60c0ff', glowLit: '#e0f0ff', glowSoft: '#a0d0ff',
  shield: '#80d0ff',
  jewel: '#e040a0', jewelLit: '#ff80d0',
};

// ================================================================
// BASE BODY BUILDERS — foot-step cycle argument drives walk frame
// step: 0=neutral, 1=left fwd, 2=neutral, 3=right fwd
// ================================================================

/** Terran Marine — CMC armor, pauldrons, gauss rifle */
function makeMarine(team: string, step: number, arm: number): Pix {
  const p = new Pix(22, 26);
  const c = TERRAN;

  // Legs — alternating step
  const legL = step === 1 ? 22 : step === 3 ? 21 : 22;
  const legR = step === 3 ? 22 : step === 1 ? 21 : 22;
  p.rect(8, 18, 2, legL - 18, c.boot);
  p.rect(12, 18, 2, legR - 18, c.boot);
  p.rect(7, legL - 1, 4, 1, c.bootHilite);
  p.rect(11, legR - 1, 4, 1, c.bootHilite);

  // Hip/pelvis belt
  p.rect(7, 16, 8, 3, c.armor);
  p.rect(7, 16, 8, 1, c.armorHilite);
  p.rect(7, 18, 8, 1, c.armorShadow);

  // Torso
  p.rect(6, 8, 10, 8, c.armor);
  p.rect(6, 8, 10, 1, c.armorHilite);
  p.rect(7, 15, 8, 1, c.armorShadow);

  // Chest plate
  p.rect(8, 10, 6, 5, c.armorDark);
  p.rect(9, 11, 4, 1, c.armor);
  // Team color center band
  p.rect(10, 12, 2, 3, team);
  p.px(10, 12, '#fff');

  // Shoulder pauldrons (big, team-colored trim)
  p.rect(4, 8, 3, 4, c.armorDark);
  p.rect(4, 8, 3, 1, c.armor);
  p.rect(4, 8, 1, 4, team);
  p.rect(15, 8 + arm, 3, 4, c.armorDark);
  p.rect(15, 8 + arm, 3, 1, c.armor);
  p.rect(17, 8 + arm, 1, 4, team);

  // Head + helmet
  p.rect(8, 3, 6, 5, c.armor);
  p.rect(8, 3, 6, 1, c.armorHilite);
  p.rect(8, 7, 6, 1, c.armorShadow);
  // Visor
  p.rect(8, 4, 6, 3, c.visor);
  p.rect(8, 4, 6, 1, c.visorLit);
  p.px(13, 4, '#fff');
  // Helmet mouthpiece
  p.rect(9, 6, 4, 1, c.armorDark);

  // Arms
  p.rect(3, 12, 2, 4, c.armor);
  p.rect(3, 12, 2, 1, c.armorHilite);
  p.rect(15, 12 + arm, 2, 3, c.armor);

  // Gauss rifle — held at hip, barrel extending right
  const gy = 13 + arm;
  p.rect(16, gy, 5, 2, c.gun);
  p.rect(16, gy, 5, 1, c.gunHilite);
  // Scope
  p.rect(17, gy - 1, 2, 1, c.gun);
  // Muzzle
  p.px(21, gy, c.gunMuzzle);
  p.px(21, gy + 1, c.gunMuzzle);
  if (arm === 1) {
    // Muzzle flash on recoil pose
    p.rect(17, gy - 1, 4, 1, '#fff8a0');
  }

  // Ammo clip visible on hip
  p.rect(14, 16, 2, 2, c.gun);

  p.outline('#000');
  p.rimLight('#e8f4ff');
  return p;
}

/** Marauder — heavy power armor, dual grenade launchers */
function makeMarauder(team: string, step: number, arm: number): Pix {
  const p = new Pix(24, 28);
  const c = TERRAN;

  // Big boots
  const legL = step === 1 ? 24 : step === 3 ? 23 : 24;
  const legR = step === 3 ? 24 : step === 1 ? 23 : 24;
  p.rect(7, 22, 3, legL - 22, c.boot);
  p.rect(14, 22, 3, legR - 22, c.boot);
  p.rect(7, legL - 1, 3, 1, '#000');
  p.rect(14, legR - 1, 3, 1, '#000');

  // Wide hip plate
  p.rect(5, 19, 14, 4, c.armor);
  p.rect(5, 19, 14, 1, c.armorHilite);
  p.rect(6, 22, 12, 1, c.armorShadow);

  // Heavy torso
  p.rect(4, 8, 16, 12, c.armor);
  p.rect(4, 8, 16, 1, c.armorHilite);
  p.rect(5, 19, 14, 1, c.armorShadow);
  // Plating segments
  p.hline(5, 12, 14, c.armorDark);
  p.hline(5, 16, 14, c.armorDark);

  // Chest insignia (team color rhombus)
  p.rect(10, 11, 4, 4, team);
  p.px(11, 12, '#fff');
  p.px(12, 13, '#fff');
  // Vents
  p.rect(6, 15, 2, 2, '#ff9020');
  p.rect(16, 15, 2, 2, '#ff9020');

  // Small armored head
  p.rect(9, 2, 6, 6, c.armor);
  p.rect(9, 2, 6, 1, c.armorHilite);
  p.rect(9, 3, 6, 3, c.visor);
  p.rect(9, 3, 6, 1, c.visorLit);
  p.rect(10, 6, 4, 1, c.armorDark);

  // Huge shoulder pads
  p.rect(1, 7, 4, 5, c.armorDark);
  p.rect(1, 7, 4, 1, c.armor);
  p.rect(1, 7, 4, 1, team);  // stripe top
  p.rect(19, 7 + arm, 4, 5, c.armorDark);
  p.rect(19, 7 + arm, 4, 1, c.armor);
  p.rect(19, 7 + arm, 4, 1, team);

  // Grenade launchers on each arm
  p.rect(0, 11, 4, 3, c.gun);
  p.rect(0, 11, 4, 1, c.gunHilite);
  p.px(0, 12, c.gunMuzzle);
  p.rect(20, 11 + arm, 4, 3, c.gun);
  p.rect(20, 11 + arm, 4, 1, c.gunHilite);
  p.px(23, 12 + arm, c.gunMuzzle);
  if (arm === 1) {
    p.rect(0, 9, 4, 1, '#ffb040');
    p.rect(20, 9, 4, 1, '#ffb040');
  }

  p.outline('#000');
  p.rimLight('#e8f4ff');
  return p;
}

/** Firebat — bulky armor, flame tanks, dual nozzles */
function makeFirebat(team: string, step: number, arm: number): Pix {
  const p = new Pix(22, 26);
  const c = TERRAN;

  // Legs
  const legL = step === 1 ? 22 : step === 3 ? 21 : 22;
  const legR = step === 3 ? 22 : step === 1 ? 21 : 22;
  p.rect(8, 19, 2, legL - 19, c.boot);
  p.rect(12, 19, 2, legR - 19, c.boot);

  // Hip
  p.rect(7, 16, 8, 4, c.armor);
  p.rect(7, 16, 8, 1, c.armorHilite);

  // Torso
  p.rect(6, 8, 10, 9, c.armor);
  p.rect(6, 8, 10, 1, c.armorHilite);

  // Fuel tanks on sides (red + yellow)
  p.rect(4, 9, 2, 6, '#c24028');
  p.rect(4, 9, 2, 1, '#ff6040');
  p.px(4, 10, '#fff');  // label dot
  p.rect(16, 9, 2, 6, '#e8b040');
  p.rect(16, 9, 2, 1, '#ffd860');
  p.px(16, 10, '#fff');

  // Team color chest band
  p.rect(7, 12, 8, 2, team);
  p.rect(7, 12, 8, 1, '#fff');

  // Head — tinted orange visor
  p.rect(8, 3, 6, 5, c.armor);
  p.rect(8, 3, 6, 1, c.armorHilite);
  p.rect(8, 4, 6, 3, '#ff8020');
  p.rect(8, 4, 6, 1, '#ffc060');

  // Arms
  p.rect(5, 13, 2, 4, c.armor);
  p.rect(15, 13 + arm, 2, 3, c.armor);

  // Dual flame nozzles on right arm
  const fy = 14 + arm;
  p.rect(17, fy - 1, 4, 1, c.gun);
  p.rect(17, fy + 2, 4, 1, c.gun);
  p.rect(18, fy, 3, 2, c.gun);
  p.px(21, fy - 1, '#ff3020');
  p.px(21, fy + 2, '#ff3020');

  if (arm === 1) {
    // Flame burst
    for (let i = 0; i < 4; i++) {
      const col = i < 2 ? '#ff4020' : i < 3 ? '#ffa040' : '#ffd060';
      p.px(18 + i, fy - 1, col);
      p.px(18 + i, fy + 2, col);
    }
  }

  p.outline('#000');
  p.rimLight('#e8f4ff');
  return p;
}

/** Zergling — fast melee, 4 legs, scything claws */
function makeZergling(team: string, step: number, arm: number): Pix {
  const p = new Pix(20, 16);
  const c = ZERG;

  // Belly shadow
  p.rect(4, 11, 10, 2, c.shellShadow);

  // 4 legs — alternate split-step
  const f1 = step % 2 === 0 ? 13 : 14;
  const f2 = step % 2 === 0 ? 14 : 13;
  p.px(3, f1, c.shellDark); p.px(3, f1 + 1, c.shellDark);
  p.px(6, f2, c.shellDark);
  p.px(12, f2, c.shellDark);
  p.px(15, f1, c.shellDark); p.px(15, f1 + 1, c.shellDark);

  // Low elongated body
  p.rect(4, 6, 10, 6, c.shell);
  p.rect(4, 6, 10, 1, c.shellHilite);
  p.rect(5, 11, 8, 1, c.shellDark);
  // Carapace plates (vertical ribs)
  p.vline(6, 6, 6, c.shellDark);
  p.vline(9, 6, 6, c.shellDark);
  p.vline(12, 6, 6, c.shellDark);

  // Back spines
  p.px(5, 5, c.claw);
  p.px(8, 5, c.claw);
  p.px(11, 5, c.claw);
  p.px(14, 5, c.claw);

  // Head — forward-pointing
  p.rect(13, 6, 4, 4, c.shell);
  p.rect(13, 6, 4, 1, c.shellHilite);
  p.rect(14, 9, 3, 1, c.shellDark);
  // Jaws open
  p.px(16, 7, c.claw);
  p.px(16, 8, c.claw);

  // Eyes
  p.px(14, 7, c.eye);
  p.px(15, 7, c.eye);

  // Team color stripe
  p.rect(5, 7, 8, 1, team);

  // Scything claws on arms (forward)
  const cx = 16 + arm;
  p.px(cx, 5, c.claw);
  p.px(cx + 1, 4, c.clawHilite);
  p.px(cx + 1, 3, c.claw);
  p.px(cx, 10, c.claw);
  p.px(cx + 1, 11, c.clawHilite);
  p.px(cx + 1, 12, c.claw);
  if (arm === 1) {
    // Slash effect
    p.px(18, 6, '#fff');
    p.px(19, 7, '#fff');
    p.px(18, 9, '#fff');
    p.px(19, 10, '#fff');
  }

  p.outline('#000');
  p.rimLight('#f0a0ff');
  return p;
}

/** Hydralisk — upright serpent, spine launcher */
function makeHydralisk(team: string, step: number, arm: number): Pix {
  const p = new Pix(22, 28);
  const c = ZERG;

  // Coiled serpent base — undulates with step
  const baseOff = step % 2 === 0 ? 0 : 1;
  p.rect(5, 23, 10, 4, c.shellDark);
  p.rect(5, 23, 10, 1, c.shell);
  p.rect(4, 24 + baseOff, 2, 2, c.shellDark);
  p.rect(16, 24 - baseOff, 2, 2, c.shellDark);

  // Belly
  p.rect(6, 19, 8, 5, c.flesh);
  p.rect(6, 19, 8, 1, c.shellDark);
  p.hline(7, 21, 6, c.fleshDark);

  // Upper body (upright)
  p.rect(7, 9, 6, 11, c.shell);
  p.rect(7, 9, 6, 1, c.shellHilite);
  p.rect(8, 19, 4, 1, c.shellShadow);
  // Chitin rings
  p.hline(7, 12, 6, c.shellDark);
  p.hline(7, 15, 6, c.shellDark);
  p.hline(7, 18, 6, c.shellDark);

  // Head + snout
  p.rect(9, 4, 5, 4, c.shell);
  p.rect(13, 5, 3, 3, c.shell);   // snout
  p.rect(13, 5, 3, 1, c.shellHilite);
  p.rect(9, 4, 5, 1, c.shellHilite);
  // Glowing eyes
  p.rect(14, 6, 2, 1, c.eye);
  p.px(15, 6, c.eyeLit);
  // Teeth
  p.rect(14, 7, 3, 1, '#fff');

  // Spine crest
  p.px(8, 3, c.claw);
  p.px(9, 2, c.clawHilite);
  p.px(10, 1, c.claw);
  p.px(11, 2, c.clawHilite);
  p.px(12, 3, c.claw);

  // Needle-spine launcher arm
  const bx = 13 + arm;
  p.rect(bx, 12, 5, 1, c.claw);
  p.rect(bx, 14 + arm, 5, 1, c.claw);
  p.rect(bx, 16, 5, 1, c.claw);
  p.px(bx - 1, 12, c.shellDark);
  p.px(bx - 1, 14 + arm, c.shellDark);
  p.px(bx - 1, 16, c.shellDark);
  if (arm === 1) {
    p.px(18, 12, c.eyeLit);
    p.px(18, 14, c.eyeLit);
    p.px(18, 16, c.eyeLit);
  }

  // Team color dorsal stripe
  p.rect(8, 10, 5, 1, team);

  p.outline('#000');
  p.rimLight('#f0a0ff');
  return p;
}

/** Roach — heavily armored, acid spit */
function makeRoach(team: string, step: number, arm: number): Pix {
  const p = new Pix(24, 20);
  const c = ZERG;

  // Legs (3 per side, staggered)
  const o1 = step % 2 === 0 ? 15 : 16;
  const o2 = step % 2 === 0 ? 16 : 15;
  p.px(4, o1, c.shellDark); p.px(4, o1 + 1, c.shellDark);
  p.px(8, o2, c.shellDark); p.px(8, o2 + 1, c.shellDark);
  p.px(12, o1, c.shellDark); p.px(12, o1 + 1, c.shellDark);
  p.px(17, o2, c.shellDark); p.px(17, o2 + 1, c.shellDark);
  p.px(20, o1, c.shellDark); p.px(20, o1 + 1, c.shellDark);

  // Thick carapace
  p.rect(3, 7, 17, 8, c.shell);
  p.rect(3, 7, 17, 1, c.shellHilite);
  p.rect(4, 14, 15, 1, c.shellShadow);
  // Carapace segments
  p.vline(7, 7, 8, c.shellDark);
  p.vline(11, 7, 8, c.shellDark);
  p.vline(15, 7, 8, c.shellDark);

  // Dorsal spikes
  p.px(5, 6, c.claw);
  p.px(9, 6, c.claw);
  p.px(13, 6, c.claw);
  p.px(17, 6, c.claw);

  // Team color hazard stripes
  p.rect(5, 8, 14, 1, team);
  p.rect(5, 12, 14, 1, team);

  // Head / acid spitter
  p.rect(19, 8, 4, 5, c.shell);
  p.rect(19, 8, 4, 1, c.shellHilite);
  p.rect(22 + arm, 9, 1, 3, '#60ff80');
  p.px(21, 9, c.eye); p.px(21, 11, c.eye);
  if (arm === 1) {
    p.rect(22, 8, 2, 1, '#80ff80');
    p.rect(22, 13, 2, 1, '#80ff80');
  }

  p.outline('#000');
  p.rimLight('#f0a0ff');
  return p;
}

/** Zealot — psi blades, heavy gold armor */
function makeZealot(team: string, step: number, arm: number): Pix {
  const p = new Pix(24, 30);
  const c = PROTOSS;

  // Legs (tall, armored)
  const legL = step === 1 ? 28 : step === 3 ? 27 : 28;
  const legR = step === 3 ? 28 : step === 1 ? 27 : 28;
  p.rect(9, 22, 2, legL - 22, c.armorDark);
  p.rect(9, 22, 2, 1, c.armor);
  p.rect(13, 22, 2, legR - 22, c.armorDark);
  p.rect(13, 22, 2, 1, c.armor);
  p.rect(8, legL - 1, 4, 1, '#000');
  p.rect(12, legR - 1, 4, 1, '#000');

  // Thigh armor
  p.rect(7, 19, 10, 4, c.armor);
  p.rect(7, 19, 10, 1, c.armorHilite);

  // Robe/cape behind
  p.rect(5, 10, 2, 12, team);
  p.rect(17, 10, 2, 12, team);
  p.rect(5, 10, 2, 1, '#fff');
  p.rect(17, 10, 2, 1, '#fff');

  // Torso
  p.rect(7, 9, 10, 11, c.armor);
  p.rect(7, 9, 10, 1, c.armorHilite);
  p.rect(8, 19, 8, 1, c.armorShadow);
  // Chest jewel
  p.rect(11, 12, 2, 4, c.jewel);
  p.px(11, 12, c.jewelLit);
  p.px(11, 15, c.armorShadow);

  // Abs detail
  p.hline(8, 16, 8, c.armorDark);

  // Pauldrons
  p.rect(4, 8, 4, 4, c.armor);
  p.rect(4, 8, 4, 1, c.armorHilite);
  p.rect(4, 11, 4, 1, c.armorShadow);
  p.rect(16, 8, 4, 4, c.armor);
  p.rect(16, 8, 4, 1, c.armorHilite);

  // Team color shoulder trim
  p.rect(4, 12, 1, 2, team);
  p.rect(19, 12, 1, 2, team);

  // Head (no face, helmet w/ glowing eyes)
  p.rect(9, 2, 6, 7, c.armor);
  p.rect(9, 2, 6, 1, c.armorHilite);
  p.rect(9, 8, 6, 1, c.armorShadow);
  // Mask w/ slit
  p.rect(9, 5, 6, 3, c.armorDark);
  p.px(9, 5, c.glowLit);
  p.px(11, 5, c.glowLit);
  p.px(13, 5, c.glowLit);
  // Crown
  p.px(8, 1, c.armor); p.px(9, 0, c.armor);
  p.px(14, 0, c.armor); p.px(15, 1, c.armor);
  p.px(11, 0, c.armorHilite);
  p.px(12, 0, c.armorHilite);

  // Psi blade (huge, glowing)
  const bx = 18 + arm * 2;
  // Core blade
  p.vline(bx, 8, 10, c.glow);
  p.vline(bx, 7, 1, c.glowLit);
  p.vline(bx + 1, 9, 8, c.glowLit);
  p.vline(bx - 1, 10, 6, c.glow);
  // Gauntlet
  p.rect(17, 14, 2, 3, c.armor);
  p.rect(17, 14, 2, 1, c.armorHilite);
  if (arm === 1) {
    // Slash trails
    for (let i = 0; i < 5; i++) {
      p.px(bx - 1 - i, 10 + i, c.glowSoft);
      p.px(bx - 2 - i, 9 + i, c.glowLit);
    }
  }

  p.outline('#000');
  p.rimLight('#fff0a0');
  return p;
}

/** Stalker — spider walker, disruptor cannon */
function makeStalker(team: string, step: number, arm: number): Pix {
  const p = new Pix(26, 26);
  const c = PROTOSS;

  // 4 dragoon legs — alternating height
  const h1 = step % 2 === 0 ? 24 : 23;
  const h2 = step % 2 === 0 ? 23 : 24;
  p.rect(3, 17, 1, h1 - 17, c.armorDark);
  p.rect(7, 17, 1, h2 - 17, c.armorDark);
  p.rect(17, 17, 1, h2 - 17, c.armorDark);
  p.rect(21, 17, 1, h1 - 17, c.armorDark);
  // Hoof tips
  p.px(3, h1, '#000'); p.px(7, h2, '#000');
  p.px(17, h2, '#000'); p.px(21, h1, '#000');
  // Leg joints
  p.px(4, 14, c.armorHilite); p.px(6, 14, c.armorHilite);
  p.px(18, 14, c.armorHilite); p.px(20, h1 - 5, c.armorHilite);

  // Abdomen (central floating pod)
  p.rect(6, 8, 12, 8, c.armor);
  p.rect(6, 8, 12, 1, c.armorHilite);
  p.rect(7, 15, 10, 1, c.armorShadow);
  // Central glowing core
  p.rect(10, 10, 4, 4, c.glow);
  p.rect(10, 10, 4, 1, c.glowLit);
  p.px(11, 11, c.glowLit);

  // Plating detail
  p.hline(7, 12, 10, c.armorDark);

  // Dorsal head sensor
  p.rect(10, 4, 4, 4, c.armor);
  p.rect(10, 4, 4, 1, c.armorHilite);
  p.px(11, 5, c.glowLit);
  p.px(13, 5, c.glowLit);
  p.rect(10, 7, 4, 1, c.armorShadow);

  // Team color beacon
  p.rect(11, 2, 2, 2, team);
  p.px(11, 2, '#fff');

  // Particle disruptor barrel
  const bx = 18 + arm;
  p.rect(bx, 11, 6, 3, c.armorDark);
  p.rect(bx, 11, 6, 1, c.armor);
  p.rect(bx + 4, 11, 2, 3, c.glow);
  p.px(bx + 5, 12, c.glowLit);
  if (arm === 1) {
    p.px(bx + 6, 11, c.glowLit);
    p.px(bx + 6, 12, '#fff');
    p.px(bx + 6, 13, c.glowLit);
    p.px(bx + 7, 12, c.glowSoft);
  }

  p.outline('#000');
  p.rimLight('#fff0a0');
  return p;
}

/** Archon — floating ball of psionic energy */
function makeArchon(team: string, _step: number, _arm: number): Pix {
  const p = new Pix(24, 24);
  const c = PROTOSS;

  const cx = 12, cy = 12;

  // Outer halo (team-tinted)
  p.circle(cx, cy, 10, team + '40');  // will get alpha via outline removal
  p.circle(cx, cy, 9, c.glowSoft);
  p.circle(cx, cy, 7, c.glow);
  p.circle(cx, cy, 5, c.glowLit);
  p.circle(cx, cy, 3, '#ffffff');
  p.circle(cx, cy, 2, c.jewel);
  p.px(cx, cy, '#fff');

  // Lightning arcs
  const phase = _step;
  const arcs = [
    [cx - 9, cy - 4], [cx + 8, cy - 5],
    [cx - 8, cy + 5], [cx + 9, cy + 3],
    [cx, cy - 10], [cx, cy + 10],
    [cx + 10, cy], [cx - 10, cy],
  ];
  for (let i = 0; i < arcs.length; i++) {
    if ((i + phase) % 2 === 0) {
      p.px(arcs[i][0], arcs[i][1], c.glowLit);
    } else {
      p.px(arcs[i][0], arcs[i][1], c.glowSoft);
    }
  }

  // Crackling rays
  p.px(cx + 11, cy + 1, c.glow);
  p.px(cx - 11, cy - 1, c.glow);
  p.px(cx + 1, cy + 11, c.glow);
  p.px(cx - 1, cy - 11, c.glow);

  // Team color ring
  p.ring(cx, cy, 10, team);

  return p;
}

// ================================================================
// HEROES — bigger, cape, banner, unique ability tell
// ================================================================

function makeHeroFrame(team: string, kind: UnitKind, step: number, arm: number): Pix {
  const p = new Pix(28, 34);

  // Legs
  const legL = step === 1 ? 30 : step === 3 ? 29 : 30;
  const legR = step === 3 ? 30 : step === 1 ? 29 : 30;
  p.rect(10, 24, 2, legL - 24, '#1a1e24');
  p.rect(14, 24, 2, legR - 24, '#1a1e24');
  p.rect(9, legL - 1, 4, 1, '#000');
  p.rect(13, legR - 1, 4, 1, '#000');

  // Huge billowing cape
  const capeOff = (step % 2) === 0 ? 0 : 1;
  p.rect(4, 9, 3, 18, team);
  p.rect(4, 9, 3, 1, '#fff');
  p.rect(4, 26, 3, 1, '#000');
  p.rect(21, 9 + capeOff, 3, 18 - capeOff, team);
  p.rect(21, 9 + capeOff, 3, 1, '#fff');
  // Cape middle fold
  p.rect(6, 22, 16, 5, team);
  p.rect(6, 22, 16, 1, '#000');
  p.rect(6, 26, 16, 1, '#000');

  if (kind === 'raynor' || kind === 'nova') {
    const c = TERRAN;
    // Heavy torso
    p.rect(7, 10, 14, 12, c.armor);
    p.rect(7, 10, 14, 1, c.armorHilite);
    p.rect(8, 21, 12, 1, c.armorShadow);
    // Plating
    p.hline(8, 14, 12, c.armorDark);
    p.hline(8, 18, 12, c.armorDark);
    // Chest star insignia (team)
    p.px(13, 14, '#ffd040');
    p.rect(12, 15, 3, 1, '#ffd040');
    p.px(13, 16, '#ffd040');
    p.rect(11, 15, 5, 1, '#ffd040');
    // Central stripe (team)
    p.rect(13, 17, 2, 4, team);

    // Head + helmet
    p.rect(9, 2, 8, 8, c.armor);
    p.rect(9, 2, 8, 1, c.armorHilite);
    p.rect(9, 9, 8, 1, c.armorShadow);
    // Big visor
    p.rect(9, 4, 8, 4, kind === 'nova' ? '#80e0ff' : '#ff9040');
    p.rect(9, 4, 8, 1, kind === 'nova' ? '#c0f0ff' : '#ffc080');
    // Cheek plates
    p.rect(9, 6, 1, 3, c.armorDark);
    p.rect(16, 6, 1, 3, c.armorDark);
    // Rank stripe
    p.rect(10, 3, 6, 1, '#ffd040');

    // Big pauldrons
    p.rect(3, 8, 4, 5, c.armor);
    p.rect(3, 8, 4, 1, c.armorHilite);
    p.rect(3, 8, 4, 1, team);
    p.rect(21, 8 + arm, 4, 5, c.armor);
    p.rect(21, 8 + arm, 4, 1, c.armorHilite);
    p.rect(21, 8 + arm, 4, 1, team);

    // Star badge on pauldron
    p.px(4, 10, '#ffd040');
    p.px(23, 10 + arm, '#ffd040');

    // Big weapon
    p.rect(24, 14 + arm, 4, 3, c.gun);
    p.rect(24, 14 + arm, 4, 1, c.gunHilite);
    p.rect(22, 15 + arm, 2, 2, c.gun);
    if (arm === 1) {
      p.rect(24, 12, 4, 1, '#ffff80');
      p.rect(26, 13, 2, 1, '#fff');
    }
  } else if (kind === 'kerrigan' || kind === 'zagara' || kind === 'abathur') {
    const c = ZERG;
    // Exoskeleton torso
    p.rect(7, 10, 14, 12, c.shell);
    p.rect(7, 10, 14, 1, c.shellHilite);
    p.rect(8, 21, 12, 1, c.shellShadow);
    // Ribs
    p.hline(8, 13, 12, c.shellDark);
    p.hline(8, 17, 12, c.shellDark);
    p.hline(8, 20, 12, c.shellDark);
    // Exposed flesh at center
    p.rect(12, 12, 4, 7, c.flesh);
    p.rect(12, 12, 4, 1, c.fleshDark);

    // Skull head
    p.rect(10, 2, 8, 8, c.shell);
    p.rect(10, 2, 8, 1, c.shellHilite);
    p.rect(11, 4, 6, 3, c.shellShadow);
    // Glowing eyes
    p.px(12, 5, c.eye); p.rect(12, 5, 2, 1, c.eye);
    p.px(15, 5, c.eye); p.rect(15, 5, 2, 1, c.eye);
    // Teeth
    p.rect(12, 8, 5, 1, '#fff');

    // Dreadlock tendrils
    p.px(8, 2, c.claw); p.px(9, 3, c.clawHilite);
    p.px(19, 2, c.claw); p.px(18, 3, c.clawHilite);
    p.px(7, 4, c.claw); p.px(20, 4, c.claw);
    p.px(6, 6, c.claw); p.px(21, 6, c.claw);

    // Chitin wings
    p.rect(2, 9, 3, 10, c.shell);
    p.rect(2, 9, 3, 1, c.shellHilite);
    p.px(1, 10, c.claw);
    p.px(1, 14, c.claw);
    p.rect(23, 9 + arm, 3, 10, c.shell);
    p.rect(23, 9 + arm, 3, 1, c.shellHilite);
    p.px(26, 10 + arm, c.claw);
    p.px(26, 14 + arm, c.claw);

    // Massive scythe claw
    p.rect(23, 16 + arm, 3, 5, c.claw);
    p.rect(23, 16 + arm, 3, 1, c.clawHilite);
    p.px(26, 15 + arm, c.clawDark);
    p.px(27, 14 + arm, c.clawDark);
    if (arm === 1) {
      p.rect(22, 13, 6, 1, c.eyeLit);
      p.rect(23, 12, 4, 1, '#fff');
    }
  } else {
    // Protoss heroes
    const c = PROTOSS;
    p.rect(7, 10, 14, 12, c.armor);
    p.rect(7, 10, 14, 1, c.armorHilite);
    p.rect(8, 21, 12, 1, c.armorShadow);
    // Robe overlay
    p.rect(7, 17, 14, 5, c.robe);
    p.rect(7, 17, 14, 1, c.robeDark);
    // Chest gem (big)
    p.rect(12, 13, 4, 4, c.jewel);
    p.rect(12, 13, 4, 1, c.jewelLit);
    p.px(13, 14, '#fff');
    // Central sash (team)
    p.rect(13, 17, 2, 5, team);

    // Helmet
    p.rect(10, 2, 8, 8, c.armor);
    p.rect(10, 2, 8, 1, c.armorHilite);
    p.rect(10, 9, 8, 1, c.armorShadow);
    // Mask
    p.rect(10, 5, 8, 3, c.armorDark);
    p.px(10, 5, c.glowLit);
    p.px(13, 5, c.glowLit);
    p.px(17, 5, c.glowLit);
    // Horns/crown
    p.rect(8, 1, 2, 2, c.armor);
    p.rect(18, 1, 2, 2, c.armor);
    p.px(8, 0, c.armorHilite);
    p.px(19, 0, c.armorHilite);
    p.rect(13, 0, 2, 2, c.armor);

    // Pauldrons
    p.rect(3, 9, 4, 5, c.armor);
    p.rect(3, 9, 4, 1, c.armorHilite);
    p.rect(3, 9, 4, 1, team);
    p.rect(21, 9 + arm, 4, 5, c.armor);
    p.rect(21, 9 + arm, 4, 1, c.armorHilite);

    // Psi blade (dark void for zeratul, bright for tassadar)
    const glowColor = kind === 'zeratul' ? '#c040ff' : c.glow;
    const glowLit = kind === 'zeratul' ? '#ff80ff' : c.glowLit;
    p.vline(24, 9 + arm, 13, glowColor);
    p.vline(24, 8 + arm, 1, '#fff');
    p.vline(25, 11 + arm, 10, glowLit);
    p.vline(23, 12 + arm, 8, glowColor);
    // Gauntlet
    p.rect(22, 15 + arm, 3, 3, c.armor);
    p.rect(22, 15 + arm, 3, 1, c.armorHilite);
    if (arm === 1) {
      for (let i = 0; i < 6; i++) {
        p.px(23 - i, 12 - i, glowLit);
        p.px(22 - i, 13 - i, glowColor);
      }
    }
  }

  p.outline('#000');
  p.rimLight('#ffffff');
  return p;
}

// ================================================================
// TIER 2 — ARMOR UNITS (tanks)
// ================================================================

// Terran Siege Tank — low, wide, big barrel gun
function makeTank(team: string, step: number, _arm: number): Pix {
  const p = new Pix(28, 28);
  const body = '#808a6a', bodyD = '#4a5238', bodyL = '#a8b488';
  const tread = '#303028';
  // Treads (wheels) — animate by shifting step
  const treadOff = step % 2;
  for (let x = 2; x < 26; x += 3) {
    p.rect(x + treadOff, 22, 2, 5, tread);
  }
  p.rect(1, 22, 26, 1, '#1a1a16');
  p.rect(1, 26, 26, 1, '#1a1a16');
  // Chassis
  p.rect(3, 14, 22, 9, body);
  p.rect(3, 14, 22, 1, bodyL);
  p.rect(3, 22, 22, 1, bodyD);
  // Side vents
  p.rect(4, 18, 4, 2, '#ff8020');
  p.rect(20, 18, 4, 2, '#ff8020');
  // Turret base
  p.rect(8, 8, 12, 7, body);
  p.rect(8, 8, 12, 1, bodyL);
  p.rect(9, 14, 10, 1, bodyD);
  // Turret team stripe
  p.rect(8, 11, 12, 1, team);
  // Cannon barrel (long)
  p.rect(18, 10, 10, 3, body);
  p.rect(18, 10, 10, 1, bodyL);
  p.rect(26, 10, 2, 3, '#1a1a16');
  p.rect(27, 11, 1, 1, '#ff4020');  // muzzle
  // Hatch
  p.rect(10, 5, 6, 4, bodyD);
  p.rect(10, 5, 6, 1, bodyL);
  p.rect(12, 6, 2, 2, '#ffb040');  // light
  // Antenna
  p.rect(15, 2, 1, 4, '#808080');
  p.px(15, 1, team);
  p.outline('#000');
  p.rimLight('#c8d0a8');
  return p;
}

// Zerg Ultralisk — massive beast with twin blades
function makeUltralisk(team: string, step: number, _arm: number): Pix {
  const p = new Pix(28, 28);
  const body = '#6a2840', bodyD = '#3a1020', bodyL = '#9a4060';
  // 4 legs — stepping animation
  const L1 = step === 0 || step === 2 ? 25 : 24;
  const L2 = step === 0 || step === 2 ? 24 : 25;
  p.rect(4, 22, 3, L1 - 22, bodyD);
  p.rect(10, 22, 3, L2 - 22, bodyD);
  p.rect(15, 22, 3, L1 - 22, bodyD);
  p.rect(21, 22, 3, L2 - 22, bodyD);
  // Main body (bulky)
  p.rect(3, 10, 22, 13, body);
  p.rect(3, 10, 22, 1, bodyL);
  p.rect(4, 22, 20, 1, bodyD);
  // Chitin ridges
  p.hline(4, 14, 20, bodyD);
  p.hline(4, 18, 20, bodyD);
  p.rect(13, 12, 2, 8, team);
  // Head/carapace
  p.rect(5, 4, 18, 7, body);
  p.rect(5, 4, 18, 1, bodyL);
  p.rect(6, 10, 16, 1, bodyD);
  // Eyes (glowing)
  p.rect(8, 7, 3, 2, '#ffc040');
  p.rect(17, 7, 3, 2, '#ffc040');
  p.px(9, 7, '#fff');
  p.px(18, 7, '#fff');
  // Twin kaiser blades (tusks)
  p.rect(0, 8, 5, 2, '#c8c0a0');
  p.rect(0, 8, 5, 1, '#fff8d0');
  p.rect(23, 8, 5, 2, '#c8c0a0');
  p.rect(23, 8, 5, 1, '#fff8d0');
  // Spikes on back
  p.rect(8, 2, 2, 4, bodyD);
  p.rect(14, 1, 2, 5, bodyD);
  p.rect(20, 2, 2, 4, bodyD);
  p.outline('#000');
  p.rimLight('#d080a0');
  return p;
}

// Protoss Immortal — big, armored, shield bubble
function makeImmortal(team: string, step: number, arm: number): Pix {
  const p = new Pix(28, 28);
  const body = '#e0a040', bodyD = '#805020', bodyL = '#ffd880';
  // Legs (4, walker type)
  p.rect(5, 21, 3, 6, bodyD);
  p.rect(10, 22, 3, 5, bodyD);
  p.rect(15, 22, 3, 5, bodyD);
  p.rect(20, 21, 3, 6, bodyD);
  const wiggle = step % 2;
  p.rect(5, 26 + wiggle, 3, 1, '#000');
  p.rect(20, 26 + (1 - wiggle), 3, 1, '#000');
  // Hip
  p.rect(4, 18, 20, 4, body);
  p.rect(4, 18, 20, 1, bodyL);
  // Main torso / cannon housing
  p.rect(3, 6, 22, 13, body);
  p.rect(3, 6, 22, 1, bodyL);
  p.rect(4, 18, 20, 1, bodyD);
  // Central reactor core
  p.rect(11, 9, 6, 6, '#40e0ff');
  p.rect(11, 9, 6, 1, '#a0f0ff');
  p.px(13, 11, '#fff');
  p.px(14, 12, '#fff');
  // Side cannons
  p.rect(0, 10, 5, 4, bodyD);
  p.rect(0, 10, 5, 1, bodyL);
  p.px(0, 11, '#80f0ff');
  p.rect(23, 10, 5, 4, bodyD);
  p.rect(23, 10, 5, 1, bodyL);
  p.px(27, 11, '#80f0ff');
  // Team stripes
  p.rect(6, 7, 16, 1, team);
  // Shield bubble (faint)
  if (arm === 1) {
    for (let i = 0; i < 28; i++) {
      const dy = Math.sin(i * 0.3) * 2;
      p.px(i, Math.floor(3 + dy), '#80c0ff');
    }
  }
  p.outline('#000');
  p.rimLight('#fff0c0');
  return p;
}

// ================================================================
// TIER 3 — AIR UNITS (flying)
// ================================================================

// Terran Viking — fighter jet silhouette
function makeViking(team: string, step: number, _arm: number): Pix {
  const p = new Pix(28, 20);
  const body = '#a0b0c0', bodyD = '#3a4858', bodyL = '#d0e0f0';
  // Shadow on ground (faint, below)
  // Wings (wide, flat)
  p.rect(2, 9, 24, 3, body);
  p.rect(2, 9, 24, 1, bodyL);
  p.rect(2, 11, 24, 1, bodyD);
  // Wing tips
  p.rect(0, 9, 3, 3, bodyD);
  p.rect(25, 9, 3, 3, bodyD);
  // Engine cans + pulse
  const pulse = step % 2;
  p.rect(1, 10, 2, 1, pulse ? '#ff8020' : '#ffd040');
  p.rect(25, 10, 2, 1, pulse ? '#ff8020' : '#ffd040');
  // Fuselage
  p.rect(8, 5, 12, 11, body);
  p.rect(8, 5, 12, 1, bodyL);
  p.rect(9, 15, 10, 1, bodyD);
  // Cockpit glass
  p.rect(11, 7, 6, 3, '#40a0ff');
  p.rect(11, 7, 6, 1, '#a0d0ff');
  // Nose cone
  p.rect(18, 8, 4, 5, body);
  p.rect(18, 8, 4, 1, bodyL);
  p.rect(22, 10, 2, 1, '#ff4040');  // red tip
  // Team insignia on wing
  p.rect(5, 10, 2, 1, team);
  p.rect(21, 10, 2, 1, team);
  // Missile pods under wings
  p.rect(7, 12, 3, 1, bodyD);
  p.rect(18, 12, 3, 1, bodyD);
  p.outline('#000');
  p.rimLight('#e0f0ff');
  return p;
}

// Zerg Mutalisk — flying organic creature
function makeMutalisk(team: string, step: number, _arm: number): Pix {
  const p = new Pix(28, 22);
  const body = '#a858b0', bodyD = '#501058', bodyL = '#d890d8';
  // Flapping wings — step controls position
  const wingLift = step === 0 || step === 2 ? 0 : 2;
  // Left wing
  p.rect(0, 6 + wingLift, 10, 2, body);
  p.rect(0, 5 + wingLift, 8, 1, bodyL);
  p.rect(2, 8 + wingLift, 8, 1, bodyD);
  // Right wing
  p.rect(18, 6 + wingLift, 10, 2, body);
  p.rect(20, 5 + wingLift, 8, 1, bodyL);
  p.rect(18, 8 + wingLift, 8, 1, bodyD);
  // Body (sinuous)
  p.rect(9, 8, 10, 8, body);
  p.rect(9, 8, 10, 1, bodyL);
  p.rect(10, 15, 8, 1, bodyD);
  // Chitin stripes
  p.hline(10, 11, 8, bodyD);
  p.hline(10, 13, 8, bodyD);
  p.rect(13, 9, 2, 6, team);
  // Head
  p.rect(11, 4, 6, 5, body);
  p.rect(11, 4, 6, 1, bodyL);
  // Eyes
  p.rect(12, 6, 1, 1, '#ffc040');
  p.rect(15, 6, 1, 1, '#ffc040');
  // Tail
  p.rect(13, 16, 2, 4, bodyD);
  p.px(13, 20, team);
  p.px(14, 20, team);
  p.outline('#000');
  p.rimLight('#e0c0e8');
  return p;
}

// Protoss Phoenix — sleek crystalline flyer
function makePhoenix(team: string, step: number, _arm: number): Pix {
  const p = new Pix(28, 18);
  const body = '#60d0ff', bodyD = '#104060', bodyL = '#c0f0ff';
  // Extended wings (crystalline look)
  p.rect(2, 7, 10, 2, body);
  p.rect(2, 6, 10, 1, bodyL);
  p.rect(16, 7, 10, 2, body);
  p.rect(16, 6, 10, 1, bodyL);
  // Wing tips
  p.rect(0, 7, 2, 2, bodyD);
  p.rect(26, 7, 2, 2, bodyD);
  // Central fuselage (arrowhead)
  p.rect(10, 4, 8, 10, body);
  p.rect(10, 4, 8, 1, bodyL);
  p.rect(11, 13, 6, 1, bodyD);
  // Cockpit prism
  p.rect(12, 6, 4, 4, '#ffd040');
  p.rect(12, 6, 4, 1, '#fff0a0');
  p.px(13, 8, '#fff');
  // Nose
  p.rect(17, 7, 4, 4, body);
  p.rect(21, 8, 2, 2, '#ffc040');
  // Rear engine trail (step animation)
  if (step % 2) {
    p.rect(6, 8, 4, 1, '#ffa040');
    p.rect(4, 8, 2, 1, '#ffd880');
  }
  // Team accent
  p.rect(13, 4, 2, 1, team);
  p.outline('#000');
  p.rimLight('#f0f8ff');
  return p;
}

// ================================================================
// BUILD UNIT FRAME SETS
// ================================================================

export const unitSprites: Record<string, UnitSpriteFrames> = {} as any;
export const unitSpritesEnemy: Record<string, UnitSpriteFrames> = {} as any;

/** Called by moggmon-loader once images are sliced — overlays moggmon sprites on
 *  top of procedural ones. Mutates in place so bundler references stay in sync.
 *  Procedural fallbacks remain for any archetype not covered. */
export function setMoggmonSprites(
  player: Record<string, UnitSpriteFrames>,
  enemy: Record<string, UnitSpriteFrames>,
) {
  if (Object.keys(player).length === 0) return; // nothing loaded — keep procedural
  Object.assign(unitSprites, player);
  Object.assign(unitSpritesEnemy, enemy);
}

function buildUnitFrames(
  teamColor: string,
  fn: (team: string, step: number, arm: number) => Pix,
): UnitSpriteFrames {
  // Idle: 2 frames (neutral + slight breathing via arm=0 step=0/2)
  const idle = [fn(teamColor, 0, 0).clone(), fn(teamColor, 2, 0).clone()];
  // Walk: full 4-frame cycle
  const walkP = [
    fn(teamColor, 0, 0).clone(),
    fn(teamColor, 1, 0).clone(),
    fn(teamColor, 2, 0).clone(),
    fn(teamColor, 3, 0).clone(),
  ];
  // Attack: 2-frame (anticipate + strike)
  const attackP = [fn(teamColor, 0, 0).clone(), fn(teamColor, 0, 1).clone()];
  const walkE = walkP.map(mirrorCanvas);
  const attackE = attackP.map(mirrorCanvas);
  return { idle, walkP, walkE, attackP, attackE };
}

// ================================================================
// STRUCTURES & PROPS
// ================================================================

export let capturePointNeutral: HTMLCanvasElement;
export let capturePointPlayer: HTMLCanvasElement;
export let capturePointEnemy: HTMLCanvasElement;
export let outpostPlayer: HTMLCanvasElement;
export let outpostEnemy: HTMLCanvasElement;
export let turretPlayer: HTMLCanvasElement;
export let turretEnemy: HTMLCanvasElement;
export let basePlayer: HTMLCanvasElement;
export let baseEnemy: HTMLCanvasElement;
// Batch B — per-race bases, indexed by race
export let basePlayerByRace: Record<string, HTMLCanvasElement> = {};
export let baseEnemyByRace: Record<string, HTMLCanvasElement> = {};
export let terrainTile: HTMLCanvasElement;
export let laneTile: HTMLCanvasElement;
export let crateProp: HTMLCanvasElement;
export let wreckProp: HTMLCanvasElement;
export let craterProp: HTMLCanvasElement;
export let bannerProp: HTMLCanvasElement;

function makeCapturePoint(team: string, glow: string): HTMLCanvasElement {
  const p = new Pix(40, 40);
  const cx = 20, cy = 20;

  // Deep base pit
  p.circle(cx, cy, 18, '#0a0e14');
  p.circle(cx, cy, 17, '#141824');
  p.ring(cx, cy, 17, team);
  p.ring(cx, cy, 16, team);

  // Inner grate ring
  p.ring(cx, cy, 14, '#2a3244');
  p.ring(cx, cy, 13, '#3a4256');
  // Grate crosshatch
  for (let a = 0; a < 360; a += 30) {
    const rad = a * Math.PI / 180;
    const x1 = cx + Math.cos(rad) * 12 | 0;
    const y1 = cy + Math.sin(rad) * 12 | 0;
    const x2 = cx + Math.cos(rad) * 14 | 0;
    const y2 = cy + Math.sin(rad) * 14 | 0;
    p.px(x1, y1, team);
    p.px(x2, y2, '#2a3244');
  }

  // Central beacon — multi-layer
  p.circle(cx, cy, 6, glow);
  p.circle(cx, cy, 4, '#ffffff');
  p.circle(cx, cy, 2, glow);
  p.px(cx, cy, '#ffffff');

  // Flag pole + banner
  p.vline(cx, cy - 18, 8, '#aaaaaa');
  p.vline(cx, cy - 18, 8, '#888888');
  p.rect(cx + 1, cy - 18, 6, 4, team);
  p.rect(cx + 1, cy - 18, 6, 1, '#fff');
  p.rect(cx + 1, cy - 15, 6, 1, '#000');
  p.px(cx + 3, cy - 17, '#ffd040');  // emblem

  // Corner pylon tips
  p.px(cx - 15, cy - 10, team);
  p.px(cx + 15, cy - 10, team);
  p.px(cx - 15, cy + 10, team);
  p.px(cx + 15, cy + 10, team);

  return p.canvas;
}

function makeOutpost(team: string): HTMLCanvasElement {
  const p = new Pix(28, 26);

  // Foundation / buttresses
  p.rect(2, 20, 24, 5, '#2a2e38');
  p.rect(2, 20, 24, 1, '#3a4050');
  p.rect(2, 24, 24, 1, '#000');
  // Foundation rivets
  p.px(4, 22, '#666'); p.px(9, 22, '#666');
  p.px(18, 22, '#666'); p.px(23, 22, '#666');

  // Main building — stone/steel bunker
  p.rect(4, 8, 20, 12, '#5a6478');
  p.rect(4, 8, 20, 1, '#8a95a8');
  p.rect(5, 19, 18, 1, '#2a2e36');
  // Wall panels
  p.vline(9, 8, 11, '#3a4050');
  p.vline(14, 8, 11, '#3a4050');
  p.vline(19, 8, 11, '#3a4050');

  // Team-colored roof
  p.rect(2, 5, 24, 4, team);
  p.rect(2, 4, 24, 1, '#fff');
  p.rect(2, 8, 24, 1, '#000');
  // Roof ridge
  p.rect(12, 2, 4, 3, team);
  p.rect(13, 2, 2, 1, '#fff');

  // Glowing windows
  p.rect(6, 11, 3, 4, '#ffd040');
  p.px(6, 11, '#fff8c0'); p.px(8, 14, '#a07020');
  p.rect(12, 11, 3, 4, '#ffd040');
  p.px(12, 11, '#fff8c0'); p.px(14, 14, '#a07020');
  p.rect(18, 11, 3, 4, '#ffd040');
  p.px(18, 11, '#fff8c0'); p.px(20, 14, '#a07020');

  // Main door
  p.rect(13, 15, 4, 5, '#2a2e36');
  p.rect(13, 15, 4, 1, '#555');
  p.px(16, 17, '#ffd040');  // door light

  // Communication antenna
  p.vline(14, 0, 3, '#888');
  p.px(14, 0, team);
  // Side antenna
  p.vline(5, 2, 3, '#666');
  p.vline(22, 2, 3, '#666');

  // Support columns (vertical edges)
  p.vline(4, 8, 12, '#3a4050');
  p.vline(23, 8, 12, '#3a4050');

  p.outline('#000');
  p.rimLight('#b0bcd0');
  return p.canvas;
}

function makeTurret(team: string): HTMLCanvasElement {
  const p = new Pix(20, 22);

  // Base mount
  p.rect(2, 14, 16, 7, '#2a2e38');
  p.rect(2, 14, 16, 1, '#4a5060');
  p.rect(2, 20, 16, 1, '#000');
  // Mount bolts
  p.px(4, 16, '#888'); p.px(4, 19, '#888');
  p.px(15, 16, '#888'); p.px(15, 19, '#888');

  // Turret housing (rounded top)
  p.rect(4, 6, 12, 8, '#5a6478');
  p.rect(4, 6, 12, 1, '#8a95a8');
  p.rect(5, 13, 10, 1, '#2a2e36');
  // Rounded corners
  p.px(4, 6, '#4a5060');
  p.px(15, 6, '#4a5060');

  // Team color trim
  p.rect(4, 8, 12, 1, team);
  p.rect(4, 10, 12, 1, team);

  // Twin cannon barrels
  p.rect(14, 7, 6, 2, '#2a2e38');
  p.rect(14, 7, 6, 1, '#3a4050');
  p.rect(14, 11, 6, 2, '#2a2e38');
  p.rect(14, 11, 6, 1, '#3a4050');
  // Barrel tips (glowing)
  p.px(19, 7, '#ffd040'); p.px(19, 8, '#ff8040');
  p.px(19, 11, '#ffd040'); p.px(19, 12, '#ff8040');
  // Heat sinks on barrels
  p.px(16, 9, '#666'); p.px(17, 9, '#666');
  p.px(16, 13, '#666'); p.px(17, 13, '#666');

  // Targeting laser
  p.px(9, 10, '#ff4040');

  // Top radar bowl
  p.px(9, 5, '#888');
  p.rect(8, 4, 4, 1, '#aaa');
  p.rect(9, 3, 2, 1, '#ccc');

  p.outline('#000');
  p.rimLight('#b0bcd0');
  return p.canvas;
}

function makeBase(team: string, accent: string, race: 'terran' | 'zerg' | 'protoss' = 'terran'): HTMLCanvasElement {
  const p = new Pix(64, 72);

  // Ground platform
  p.rect(0, 58, 64, 14, '#2a2e38');
  p.rect(0, 58, 64, 1, '#3a4050');
  p.rect(0, 71, 64, 1, '#000');
  // Platform details
  p.hline(0, 62, 64, '#1a1e26');
  p.hline(0, 67, 64, '#1a1e26');
  for (let x = 8; x < 60; x += 8) {
    p.vline(x, 58, 14, '#1a1e26');
  }
  // Pipe / conduit
  p.rect(4, 64, 56, 2, accent);
  p.rect(4, 64, 56, 1, team);

  // Main tower (thick, pixel-art stronghold)
  p.rect(14, 18, 36, 42, '#5a6478');
  p.rect(14, 18, 36, 2, '#8a95a8');
  p.rect(14, 58, 36, 2, '#2a2e38');
  // Wall panel seams
  p.vline(22, 18, 42, '#3a4050');
  p.vline(30, 18, 42, '#3a4050');
  p.vline(34, 18, 42, '#3a4050');
  p.vline(42, 18, 42, '#3a4050');

  // Side vertical accents (team-colored)
  p.rect(12, 22, 2, 36, accent);
  p.rect(50, 22, 2, 36, accent);
  p.px(12, 22, '#fff'); p.px(50, 22, '#fff');
  p.px(12, 57, '#000'); p.px(51, 57, '#000');

  // Upper tier (narrower)
  p.rect(16, 6, 32, 12, '#4a5466');
  p.rect(16, 6, 32, 1, '#6a7488');
  p.rect(16, 17, 32, 1, '#2a2e38');

  // Roof (team-colored)
  p.rect(14, 2, 36, 4, team);
  p.rect(14, 1, 36, 1, '#fff');
  p.rect(14, 5, 36, 1, accent);
  // Roof peak
  p.rect(28, -1, 8, 3, team);
  p.rect(29, -1, 6, 1, '#fff');

  // Window array (4x5 grid, warm glowing)
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 5; col++) {
      const x = 18 + col * 6;
      const y = 22 + r * 8;
      p.rect(x, y, 4, 5, '#ffd040');
      p.px(x, y, '#fff8c0');
      p.px(x + 3, y + 4, '#a07020');
      // Window frame
      p.px(x - 1, y + 2, '#3a4050');
      p.px(x + 4, y + 2, '#3a4050');
    }
  }

  // Upper windows (blue, command)
  for (let i = 0; i < 4; i++) {
    const x = 18 + i * 7;
    p.rect(x, 9, 4, 5, '#5aa0ff');
    p.px(x, 9, '#a0d0ff');
    p.px(x + 3, 13, '#204080');
  }

  // Large ceremonial banner
  p.vline(31, -6, 10, '#ccc');
  p.rect(32, -6, 14, 6, team);
  p.rect(32, -6, 14, 1, '#fff');
  p.rect(32, -1, 14, 1, accent);
  // Banner emblem
  p.rect(37, -4, 4, 3, '#ffd040');
  p.px(38, -3, '#fff');

  // Corner turret stubs
  p.rect(10, 18, 2, 4, '#3a4050');
  p.rect(52, 18, 2, 4, '#3a4050');
  p.px(11, 17, '#ff4040');
  p.px(53, 17, '#ff4040');

  // Ground-level support buttresses
  p.rect(8, 28, 6, 32, '#4a5466');
  p.rect(8, 28, 6, 1, '#6a7488');
  p.rect(8, 59, 6, 1, '#000');
  p.rect(50, 28, 6, 32, '#4a5466');
  p.rect(50, 28, 6, 1, '#6a7488');
  p.rect(50, 59, 6, 1, '#000');

  // Buttress windows
  p.rect(10, 34, 2, 2, '#ffd040');
  p.rect(52, 34, 2, 2, '#ffd040');
  p.rect(10, 42, 2, 2, '#ffd040');
  p.rect(52, 42, 2, 2, '#ffd040');

  // Ground-level vehicle door
  p.rect(28, 48, 8, 12, '#2a2e38');
  p.rect(28, 48, 8, 1, '#555');
  p.hline(28, 54, 8, '#444');
  p.px(32, 52, '#ffd040');
  p.px(31, 56, '#ffd040');

  // Smokestack (top right, emits smoke via VFX)
  p.rect(44, -3, 4, 8, '#3a4050');
  p.rect(44, -3, 4, 1, '#1a1e26');
  p.px(45, -2, '#888');
  p.px(46, -1, '#888');

  // Radar dish (top left)
  p.vline(20, -2, 5, '#888');
  p.rect(18, -4, 5, 2, '#aaa');
  p.rect(19, -5, 3, 1, '#ccc');

  // Batch B — racial overlays distinguish Barracks/Hatchery/Nexus
  if (race === 'zerg') {
    // APES — Hatchery: organic spikes, biomass carapace roof, pink/purple
    p.rect(14, 2, 36, 4, '#6a1060');
    p.rect(14, 1, 36, 1, '#ff40a0');
    for (let x = 16; x < 48; x += 6) p.rect(x, 2, 2, 3, '#a02070');
    for (let i = 0; i < 5; i++) {
      const sx = 18 + i * 7;
      p.px(sx, 0, '#ff80c0');
      p.px(sx, -1, '#ff80c0');
      p.px(sx, -2, '#c06090');
    }
    p.rect(30, -8, 6, 10, '#ff40a0');
    p.rect(31, -10, 4, 2, '#ff80c0');
    p.px(32, -12, '#ffb0d0');
    p.rect(0, 56, 64, 2, '#6a2060');
    p.rect(0, 55, 64, 1, '#a04080');
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 5; col++) {
        const x = 18 + col * 6;
        const y = 22 + r * 8;
        p.rect(x, y, 4, 5, '#40a080');
        p.px(x + 1, y + 1, '#80ffa0');
      }
    }
  } else if (race === 'protoss') {
    // OGs — Nexus: gold roof, cyan crystal peak, psi windows
    p.rect(14, 2, 36, 4, '#ffd040');
    p.rect(14, 1, 36, 1, '#ffffff');
    p.rect(28, -4, 8, 4, '#80c0ff');
    p.rect(29, -6, 6, 2, '#c0e0ff');
    p.rect(30, -8, 4, 2, '#ffffff');
    p.px(31, -10, '#ffffff');
    p.rect(12, 22, 2, 36, '#ffd040');
    p.rect(50, 22, 2, 36, '#ffd040');
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 5; col++) {
        const x = 18 + col * 6;
        const y = 22 + r * 8;
        p.rect(x, y, 4, 5, '#60c0ff');
        p.px(x + 1, y + 1, '#e0f0ff');
      }
    }
    p.rect(22, 9, 2, 2, '#ffd040');
    p.rect(28, 9, 2, 2, '#ffd040');
    p.rect(34, 9, 2, 2, '#ffd040');
    p.rect(40, 9, 2, 2, '#ffd040');
  } else {
    // NORMIES — extra banner emblem + antennae cluster
    p.rect(37, -4, 4, 3, '#ffd040');
    p.px(38, -3, '#fff');
    p.px(39, -2, '#fff');
    p.px(21, -6, '#fff');
    p.px(22, -7, '#fff');
    p.px(21, -4, '#aaa');
  }

  p.outline('#000');
  p.rimLight('#b0bcd0');
  return p.canvas;
}

function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function makeTerrainTile(): HTMLCanvasElement {
  const p = new Pix(32, 32);
  p.rect(0, 0, 32, 32, '#0d1320');
  const rnd = seededRandom(42);
  // Noise
  for (let i = 0; i < 100; i++) {
    const x = Math.floor(rnd() * 32);
    const y = Math.floor(rnd() * 32);
    const t = rnd();
    p.px(x, y, t > 0.75 ? '#1a2030' : t > 0.5 ? '#141828' : '#0f1522');
  }
  // Cracks
  for (let i = 0; i < 2; i++) {
    let x = Math.floor(rnd() * 24) + 4;
    let y = Math.floor(rnd() * 24) + 4;
    for (let s = 0; s < 6 + rnd() * 4; s++) {
      p.px(x, y, '#08090d');
      x += Math.floor(rnd() * 3) - 1;
      y += Math.floor(rnd() * 3) - 1;
    }
  }
  // Small rocks
  for (let i = 0; i < 5; i++) {
    const x = Math.floor(rnd() * 28) + 1;
    const y = Math.floor(rnd() * 28) + 1;
    p.px(x, y, '#2a3040');
    p.px(x + 1, y, '#353b4e');
    p.px(x, y + 1, '#20252e');
    p.px(x + 1, y + 1, '#2a3040');
  }
  // Occasional metal/tech fleck
  const mr = Math.floor(rnd() * 32);
  const my = Math.floor(rnd() * 32);
  p.px(mr, my, '#4a5064');
  return p.canvas;
}

function makeLaneTile(): HTMLCanvasElement {
  const p = new Pix(32, 32);
  // Paved lane base — slightly lighter w/ tech pattern
  p.rect(0, 0, 32, 32, '#1a1e2c');
  const rnd = seededRandom(17);
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(rnd() * 32);
    const y = Math.floor(rnd() * 32);
    p.px(x, y, '#262c3c');
  }
  // Thin tech grid lines
  for (let x = 0; x < 32; x += 8) p.vline(x, 0, 32, '#202632');
  for (let y = 0; y < 32; y += 8) p.hline(0, y, 32, '#202632');
  // Bioluminescent flecks
  for (let i = 0; i < 3; i++) {
    const x = Math.floor(rnd() * 30);
    const y = Math.floor(rnd() * 30);
    p.px(x, y, '#3a5070');
  }
  return p.canvas;
}

function makeCrate(): HTMLCanvasElement {
  const p = new Pix(14, 12);
  p.rect(0, 3, 14, 9, '#6a6040');
  p.rect(0, 3, 14, 1, '#a09070');
  p.rect(0, 11, 14, 1, '#3a3020');
  // Slats
  p.hline(0, 5, 14, '#443a20');
  p.hline(0, 9, 14, '#443a20');
  p.vline(4, 3, 9, '#443a20');
  p.vline(9, 3, 9, '#443a20');
  // Top
  p.rect(1, 2, 12, 2, '#7a7050');
  p.rect(1, 2, 12, 1, '#a09070');
  // Label
  p.px(6, 7, '#d94c4c');
  p.px(7, 7, '#d94c4c');
  p.outline('#000');
  return p.canvas;
}

function makeWreck(): HTMLCanvasElement {
  const p = new Pix(18, 10);
  // Broken chassis
  p.rect(1, 4, 16, 5, '#4a4d56');
  p.rect(1, 4, 16, 1, '#686b74');
  p.rect(1, 8, 16, 1, '#282a32');
  // Torn metal
  p.px(0, 5, '#3a3d46');
  p.px(17, 6, '#3a3d46');
  p.rect(4, 2, 3, 2, '#4a4d56');
  p.rect(11, 2, 3, 2, '#4a4d56');
  // Burn marks
  p.rect(6, 5, 2, 2, '#1a1b22');
  p.rect(12, 6, 2, 2, '#1a1b22');
  // Exposed wires
  p.px(9, 3, '#ff4040');
  p.px(10, 3, '#ffd040');
  p.outline('#000');
  return p.canvas;
}

function makeCrater(): HTMLCanvasElement {
  const p = new Pix(22, 14);
  // Crater shadow
  for (let y = 0; y < 14; y++) {
    for (let x = 0; x < 22; x++) {
      const dx = (x - 11) / 11;
      const dy = (y - 7) / 7;
      const d = dx * dx + dy * dy;
      if (d < 1) {
        const c = d < 0.3 ? '#050608' : d < 0.7 ? '#0a0c10' : '#14161c';
        p.px(x, y, c);
      }
    }
  }
  // Debris ring
  p.px(2, 7, '#2a2d38');
  p.px(19, 7, '#2a2d38');
  p.px(11, 1, '#2a2d38');
  p.px(11, 12, '#2a2d38');
  return p.canvas;
}

function makeBanner(team: string): HTMLCanvasElement {
  const p = new Pix(8, 18);
  // Pole
  p.vline(3, 0, 18, '#888');
  p.vline(4, 0, 18, '#666');
  // Banner
  p.rect(5, 1, 3, 10, team);
  p.rect(5, 1, 3, 1, '#fff');
  // Tail (tattered)
  p.px(5, 11, team);
  p.px(7, 12, team);
  p.px(5, 13, team);
  p.px(6, 14, team);
  // Emblem
  p.px(6, 5, '#ffd040');
  // Top finial
  p.px(3, -1, '#ffd040');
  p.px(4, -1, '#ffd040');
  p.outline('#000');
  return p.canvas;
}

// ================================================================
// v2 Slice 3 — Bible roster additions
// ================================================================

/** Medic — white armor, red cross, healing beam caster */
function makeMedic(team: string, step: number, arm: number): Pix {
  const p = new Pix(22, 26);
  const c = TERRAN;
  const legL = step === 1 ? 22 : 21;
  const legR = step === 3 ? 22 : 21;
  p.rect(8, 18, 2, legL - 18, c.boot);
  p.rect(12, 18, 2, legR - 18, c.boot);
  // Clean white medical suit
  p.rect(6, 8, 10, 10, '#f0f4fa');
  p.rect(6, 8, 10, 1, '#ffffff');
  p.rect(7, 17, 8, 1, '#8a94a8');
  // Red cross on chest
  p.rect(10, 11, 2, 5, '#d94c4c');
  p.rect(8, 12, 6, 1, '#d94c4c');
  p.rect(9, 13, 4, 1, '#ff6070');
  // Helmet with visor
  p.rect(7, 3, 8, 5, '#f0f4fa');
  p.rect(7, 3, 8, 1, '#ffffff');
  p.rect(8, 5, 6, 2, c.visor);
  p.rect(8, 5, 6, 1, c.visorLit);
  // Healing wand raised
  p.rect(16, 8 + arm, 2, 5, '#c8c8c8');
  p.rect(16, 6 + arm, 2, 2, team);   // team-glow tip
  p.px(15, 5 + arm, team);
  p.px(18, 5 + arm, team);
  // Left arm
  p.rect(4, 9, 2, 5, '#f0f4fa');
  p.outline('#1a2030');
  return p;
}

/** Engineer — yellow hard-hat, wrench, utility vest */
function makeEngineer(team: string, step: number, arm: number): Pix {
  const p = new Pix(22, 26);
  const c = TERRAN;
  const legL = step === 1 ? 22 : 21;
  const legR = step === 3 ? 22 : 21;
  p.rect(8, 18, 2, legL - 18, c.boot);
  p.rect(12, 18, 2, legR - 18, c.boot);
  // Brown utility vest
  p.rect(6, 8, 10, 10, '#6a4a28');
  p.rect(6, 8, 10, 1, '#a07648');
  // Chest pockets
  p.rect(7, 10, 3, 3, '#4a3418');
  p.rect(12, 10, 3, 3, '#4a3418');
  // Tool belt with team-color accent
  p.rect(6, 15, 10, 2, '#2a1a08');
  p.rect(7, 15, 2, 2, team);
  // Yellow hard hat
  p.rect(7, 4, 8, 4, '#ffd040');
  p.rect(7, 4, 8, 1, '#fff080');
  p.rect(6, 7, 10, 1, '#ffd040');  // brim
  p.rect(8, 6, 6, 1, '#5a4020');    // strap under
  // Face
  p.rect(9, 8, 4, 1, '#d0a080');
  // Wrench/tool raised
  p.rect(16, 8 + arm, 2, 4, '#9a9a9a');
  p.rect(15, 7 + arm, 4, 2, '#c8c8c8');
  p.px(15, 7 + arm, '#ffd040');
  // Other arm
  p.rect(4, 10, 2, 4, '#6a4a28');
  p.outline('#1a1208');
  return p;
}

/** Drone — tiny airborne scout, single rotor prop */
function makeDrone(team: string, step: number, _arm: number): Pix {
  const p = new Pix(22, 20);
  // Hovering — slight vertical bob
  const yOff = step === 1 || step === 3 ? -1 : 0;
  // Spinning rotor (horizontal blur lines)
  const rotorShift = step % 2 === 0 ? 0 : 1;
  p.rect(4 + rotorShift, 4 + yOff, 14 - rotorShift * 2, 1, '#c0c0c0');
  p.rect(3, 5 + yOff, 16, 1, '#808080');
  // Central hub
  p.rect(9, 6 + yOff, 4, 3, '#2a2e38');
  p.rect(9, 6 + yOff, 4, 1, '#6a7280');
  // Team LED eye
  p.px(10, 7 + yOff, team);
  p.px(11, 7 + yOff, team);
  // Landing struts / legs
  p.rect(8, 9 + yOff, 1, 3, '#808080');
  p.rect(13, 9 + yOff, 1, 3, '#808080');
  // Camera gimbal below
  p.rect(10, 10 + yOff, 2, 2, '#1a1e28');
  p.px(10, 10 + yOff, '#4a9eff');  // lens glint
  // Motion trail (tail)
  p.px(2, 8 + yOff, '#606878');
  p.px(19, 8 + yOff, '#606878');
  p.outline('#0a1020');
  return p;
}

/** Baneling — bloated green sac, rolling on stubs */
function makeBaneling(team: string, step: number, _arm: number): Pix {
  const p = new Pix(20, 20);
  const roll = step % 2;
  // Main bloated body
  p.rect(5, 8, 10, 9, ZERG.flesh);
  p.rect(5, 8, 10, 1, '#ff90b0');  // hilite
  p.rect(5, 16, 10, 1, ZERG.fleshDark);
  // Volatile chemical sacs (yellow-green)
  p.rect(7, 10, 2, 3, '#a0ff60');
  p.rect(11, 10, 2, 3, '#a0ff60');
  p.rect(9, 13, 2, 2, '#a0ff60');
  p.px(7, 10, '#ffff80');
  p.px(11, 10, '#ffff80');
  // Dangerous veins (team accent stripes)
  p.rect(6, 9, 8, 1, team);
  p.rect(6, 15, 8, 1, team);
  // Stub legs (animate)
  if (roll === 0) {
    p.rect(6, 17, 2, 2, ZERG.shellDark);
    p.rect(12, 17, 2, 2, ZERG.shellDark);
  } else {
    p.rect(7, 17, 2, 2, ZERG.shellDark);
    p.rect(11, 17, 2, 2, ZERG.shellDark);
  }
  // Angry eyes
  p.px(8, 11, ZERG.eye);
  p.px(11, 11, ZERG.eye);
  // Fuse on top (about to pop)
  p.px(9, 7, '#ff4000');
  p.px(10, 7, '#ffa000');
  p.px(9, 6, '#ffff80');
  p.outline('#1a0818');
  return p;
}

/** Lurker — segmented spined ambusher */
function makeLurker(team: string, step: number, _arm: number): Pix {
  const p = new Pix(24, 18);
  const ripple = step % 2;
  // Segmented carapace (3 segments)
  p.rect(4, 10, 5, 5, ZERG.shell);
  p.rect(10, 10, 5, 5, ZERG.shell);
  p.rect(16, 10, 4, 5, ZERG.shell);
  p.rect(4, 10, 16, 1, ZERG.shellHilite);
  // Shadow below
  p.rect(4, 15, 16, 1, ZERG.shellShadow);
  // Spines (erupt upward on even step for "attacking" feel)
  const spineY = ripple === 0 ? 7 : 8;
  p.vline(6, spineY, 3, ZERG.claw);
  p.vline(9, spineY, 3, ZERG.claw);
  p.vline(12, spineY, 3, ZERG.claw);
  p.vline(15, spineY, 3, ZERG.claw);
  p.vline(18, spineY, 3, ZERG.claw);
  p.px(6, spineY - 1, ZERG.clawHilite);
  p.px(12, spineY - 1, ZERG.clawHilite);
  p.px(18, spineY - 1, ZERG.clawHilite);
  // Team stripe
  p.rect(4, 12, 16, 1, team);
  // Front — mandibles + eye
  p.rect(2, 11, 2, 3, ZERG.shellDark);
  p.px(1, 11, ZERG.claw);
  p.px(1, 13, ZERG.claw);
  p.px(4, 12, ZERG.eye);
  // Feet (tiny sliders)
  for (let x = 5; x < 20; x += 4) {
    p.px(x + ripple, 16, ZERG.shellDark);
  }
  p.outline('#1a0818');
  return p;
}

/** Observer — floating Protoss invisible drone, shimmer effect */
function makeObserver(team: string, step: number, _arm: number): Pix {
  const p = new Pix(20, 20);
  const yOff = step === 1 || step === 3 ? -1 : 0;
  // Main pod — crystalline
  p.rect(6, 6 + yOff, 8, 6, PROTOSS.armor);
  p.rect(6, 6 + yOff, 8, 1, PROTOSS.armorHilite);
  p.rect(6, 11 + yOff, 8, 1, PROTOSS.armorShadow);
  // Observation lens (central)
  p.rect(8, 8 + yOff, 4, 3, '#0a1a40');
  p.rect(8, 8 + yOff, 4, 1, PROTOSS.glowLit);
  p.px(10, 9 + yOff, team);
  // Shimmer halo (cloaked feel)
  if (step % 2 === 0) {
    p.px(4, 8 + yOff, PROTOSS.glowSoft);
    p.px(15, 9 + yOff, PROTOSS.glowSoft);
    p.px(5, 11 + yOff, PROTOSS.glowSoft);
    p.px(14, 7 + yOff, PROTOSS.glowSoft);
  } else {
    p.px(3, 10 + yOff, PROTOSS.glowSoft);
    p.px(16, 10 + yOff, PROTOSS.glowSoft);
  }
  // Anti-grav underside
  p.rect(7, 12 + yOff, 6, 1, PROTOSS.glow);
  p.rect(8, 13 + yOff, 4, 1, PROTOSS.glowLit);
  p.outline('#0a1030');
  return p;
}

/** High Templar — robed psionic caster */
function makeTemplar(team: string, step: number, arm: number): Pix {
  const p = new Pix(22, 28);
  const c = PROTOSS;
  const sway = step === 1 || step === 3 ? 1 : 0;
  // Long robe (flowing)
  p.rect(5 + sway, 14, 12, 12, c.robe);
  p.rect(5 + sway, 14, 12, 1, '#6080f0');
  p.rect(4 + sway, 20, 14, 4, c.robe);
  p.rect(4 + sway, 24, 14, 1, c.robeDark);
  // Fancy gold trim
  p.rect(5 + sway, 15, 12, 1, c.armor);
  p.rect(5 + sway, 22, 12, 1, c.armor);
  // Glowing core at chest (psionic)
  p.rect(9, 16, 4, 3, c.glow);
  p.rect(10, 17, 2, 1, c.glowLit);
  // Shoulders — gold pauldrons
  p.rect(4, 11, 3, 4, c.armor);
  p.rect(4, 11, 3, 1, c.armorHilite);
  p.rect(15, 11 + arm, 3, 4, c.armor);
  p.rect(15, 11 + arm, 3, 1, c.armorHilite);
  // Hood/head — only helmet showing
  p.rect(7, 6, 8, 6, c.armorDark);
  p.rect(7, 6, 8, 1, c.armor);
  // Glowing eyes (psi)
  p.px(9, 9, c.glowLit);
  p.px(12, 9, c.glowLit);
  // Team-color jewel on forehead
  p.px(10, 7, team);
  p.px(11, 7, team);
  // Staff raised
  p.rect(18, 9 + arm, 1, 12, c.armorDark);
  p.rect(17, 8 + arm, 3, 3, c.glow);     // psi-orb head
  p.px(18, 9 + arm, c.glowLit);
  p.outline('#080818');
  return p;
}

/** Colossus — four-legged tripod walker, beam lens */
function makeColossus(team: string, step: number, _arm: number): Pix {
  const p = new Pix(26, 30);
  const c = PROTOSS;
  // Four tall spindly legs — animate alternating pair
  const legOffsets = step === 1 ? [0, 2, 0, 2] : step === 3 ? [2, 0, 2, 0] : [1, 1, 1, 1];
  const legXs = [4, 9, 15, 20];
  for (let i = 0; i < 4; i++) {
    p.vline(legXs[i], 14 + legOffsets[i], 15 - legOffsets[i], c.armorDark);
    p.vline(legXs[i] + 1, 14 + legOffsets[i], 15 - legOffsets[i], c.armorShadow);
    // Joint highlight
    p.px(legXs[i], 18, c.armor);
  }
  // Main chassis (wide armored body)
  p.rect(3, 8, 20, 6, c.armor);
  p.rect(3, 8, 20, 1, c.armorHilite);
  p.rect(3, 13, 20, 1, c.armorShadow);
  // Top hump with vents
  p.rect(6, 5, 14, 4, c.armorDark);
  p.rect(6, 5, 14, 1, c.armor);
  // Vent lines
  p.vline(9, 5, 3, '#000');
  p.vline(13, 5, 3, '#000');
  p.vline(17, 5, 3, '#000');
  // Team-color accent stripe
  p.rect(3, 12, 20, 1, team);
  // Forward beam emitters (two lenses)
  p.rect(2, 9, 2, 3, c.armorDark);
  p.rect(1, 10, 1, 1, c.glow);
  p.px(0, 10, c.glowLit);
  p.rect(22, 9, 2, 3, c.armorDark);
  p.rect(24, 10, 1, 1, c.glow);
  p.px(25, 10, c.glowLit);
  // Power core glow center
  p.rect(11, 9, 4, 3, c.glow);
  p.rect(12, 10, 2, 1, c.glowLit);
  p.outline('#080818');
  return p;
}

// ================================================================
// INITIALIZATION
// ================================================================

let _ready = false;

export function initSprites() {
  if (_ready) return;
  _ready = true;

  const P = '#3de0a0'; // player
  const E = '#ff4560'; // enemy

  unitSprites.marine    = buildUnitFrames(P, makeMarine);
  unitSprites.marauder  = buildUnitFrames(P, makeMarauder);
  unitSprites.firebat   = buildUnitFrames(P, makeFirebat);
  unitSprites.zergling  = buildUnitFrames(P, makeZergling);
  unitSprites.hydralisk = buildUnitFrames(P, makeHydralisk);
  unitSprites.roach     = buildUnitFrames(P, makeRoach);
  unitSprites.zealot    = buildUnitFrames(P, makeZealot);
  unitSprites.stalker   = buildUnitFrames(P, makeStalker);
  unitSprites.archon    = buildUnitFrames(P, makeArchon);
  unitSprites.tank      = buildUnitFrames(P, makeTank);
  unitSprites.ultralisk = buildUnitFrames(P, makeUltralisk);
  unitSprites.immortal  = buildUnitFrames(P, makeImmortal);
  unitSprites.viking    = buildUnitFrames(P, makeViking);
  unitSprites.mutalisk  = buildUnitFrames(P, makeMutalisk);
  unitSprites.phoenix   = buildUnitFrames(P, makePhoenix);
  // v2 Slice 3 — new bible-roster units
  unitSprites.medic     = buildUnitFrames(P, makeMedic);
  unitSprites.engineer  = buildUnitFrames(P, makeEngineer);
  unitSprites.drone     = buildUnitFrames(P, makeDrone);
  unitSprites.baneling  = buildUnitFrames(P, makeBaneling);
  unitSprites.lurker    = buildUnitFrames(P, makeLurker);
  unitSprites.observer  = buildUnitFrames(P, makeObserver);
  unitSprites.templar   = buildUnitFrames(P, makeTemplar);
  unitSprites.colossus  = buildUnitFrames(P, makeColossus);

  for (const h of ['raynor', 'nova', 'kerrigan', 'kerrigan_g', 'zagara', 'tassadar', 'zeratul', 'abathur', 'artanis'] as UnitKind[]) {
    unitSprites[h] = buildUnitFrames(P, (team, step, arm) => makeHeroFrame(team, h, step, arm));
  }

  // Enemy atlases
  unitSpritesEnemy.marine    = buildUnitFrames(E, makeMarine);
  unitSpritesEnemy.marauder  = buildUnitFrames(E, makeMarauder);
  unitSpritesEnemy.firebat   = buildUnitFrames(E, makeFirebat);
  unitSpritesEnemy.zergling  = buildUnitFrames(E, makeZergling);
  unitSpritesEnemy.hydralisk = buildUnitFrames(E, makeHydralisk);
  unitSpritesEnemy.roach     = buildUnitFrames(E, makeRoach);
  unitSpritesEnemy.zealot    = buildUnitFrames(E, makeZealot);
  unitSpritesEnemy.stalker   = buildUnitFrames(E, makeStalker);
  unitSpritesEnemy.archon    = buildUnitFrames(E, makeArchon);
  unitSpritesEnemy.tank      = buildUnitFrames(E, makeTank);
  unitSpritesEnemy.ultralisk = buildUnitFrames(E, makeUltralisk);
  unitSpritesEnemy.immortal  = buildUnitFrames(E, makeImmortal);
  unitSpritesEnemy.viking    = buildUnitFrames(E, makeViking);
  unitSpritesEnemy.mutalisk  = buildUnitFrames(E, makeMutalisk);
  unitSpritesEnemy.phoenix   = buildUnitFrames(E, makePhoenix);
  // v2 Slice 3
  unitSpritesEnemy.medic     = buildUnitFrames(E, makeMedic);
  unitSpritesEnemy.engineer  = buildUnitFrames(E, makeEngineer);
  unitSpritesEnemy.drone     = buildUnitFrames(E, makeDrone);
  unitSpritesEnemy.baneling  = buildUnitFrames(E, makeBaneling);
  unitSpritesEnemy.lurker    = buildUnitFrames(E, makeLurker);
  unitSpritesEnemy.observer  = buildUnitFrames(E, makeObserver);
  unitSpritesEnemy.templar   = buildUnitFrames(E, makeTemplar);
  unitSpritesEnemy.colossus  = buildUnitFrames(E, makeColossus);
  for (const h of ['raynor', 'nova', 'kerrigan', 'kerrigan_g', 'zagara', 'tassadar', 'zeratul', 'abathur', 'artanis'] as UnitKind[]) {
    unitSpritesEnemy[h] = buildUnitFrames(E, (team, step, arm) => makeHeroFrame(team, h, step, arm));
  }

  capturePointNeutral = makeCapturePoint('#555', '#888');
  capturePointPlayer  = makeCapturePoint('#3de0a0', '#80ffd0');
  capturePointEnemy   = makeCapturePoint('#ff4560', '#ffa0b0');
  outpostPlayer       = makeOutpost('#3de0a0');
  outpostEnemy        = makeOutpost('#ff4560');
  turretPlayer        = makeTurret('#3de0a0');
  turretEnemy         = makeTurret('#ff4560');
  basePlayer          = makeBase('#3de0a0', '#208060');
  baseEnemy           = makeBase('#ff4560', '#802030');
  // Batch B — racial bases (one per race, player + enemy tint)
  basePlayerByRace = {
    terran:  makeBase('#3de0a0', '#208060', 'terran'),
    zerg:    makeBase('#3de0a0', '#208060', 'zerg'),
    protoss: makeBase('#3de0a0', '#208060', 'protoss'),
  };
  baseEnemyByRace = {
    terran:  makeBase('#ff4560', '#802030', 'terran'),
    zerg:    makeBase('#ff4560', '#802030', 'zerg'),
    protoss: makeBase('#ff4560', '#802030', 'protoss'),
  };

  terrainTile = makeTerrainTile();
  laneTile    = makeLaneTile();
  crateProp   = makeCrate();
  wreckProp   = makeWreck();
  craterProp  = makeCrater();
  bannerProp  = makeBanner('#f5a623');
}
