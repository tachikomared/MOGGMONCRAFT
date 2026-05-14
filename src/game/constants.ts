// Arena constants. The game world is a fixed logical size; the canvas
// renders it scaled to the available container.

import type { DamageType, ArmorType } from '../types/game';

export const ARENA_W = 2600;
export const ARENA_H = 1200;

export const LANE_HEIGHT = 180;

// Base positions (centers)
export const PLAYER_BASE_X = 80;
export const ENEMY_BASE_X = ARENA_W - 80;
export const BASE_Y = ARENA_H / 2;
export const BASE_SIZE = 80;
export const BASE_HP = 1000;

// ====== Map regimes ======
// A regime is a named map layout: how many lanes × how many capture points.
// The engine uses laneYs and pointXs from the match state at runtime,
// which are computed from the chosen regime in engine.createInitialState.

export type RegimeId = 'solo' | 'duo' | 'trio' | 'canyon';

export interface Regime {
  id: RegimeId;
  name: string;
  description: string;
  // Team structure
  teamSize: number;     // 1, 2, or 3 players per side
  laneCount: number;    // always teamSize (1 lane per player)
  pointsPerLane: number;
  duration: number;     // match length in seconds
}

export const REGIMES: Regime[] = [
  {
    id: 'solo',
    name: '1 v 1 — DEGEN DUEL',
    description: 'solo · 3 lanes · 3 points each · 4-min · no alliances, just vibes',
    teamSize: 1, laneCount: 3, pointsPerLane: 3, duration: 4 * 60,
  },
  {
    id: 'duo',
    name: '2 v 2 — APE SQUAD',
    description: '2-man squad · 3 lanes · 3 points each · 6-min · WAGMI',
    teamSize: 2, laneCount: 3, pointsPerLane: 3, duration: 6 * 60,
  },
  {
    id: 'trio',
    name: '3 v 3 — WAR PARTY',
    description: '3-man war party · 3 lanes · 3 points each · 8-min · full chaos',
    teamSize: 3, laneCount: 3, pointsPerLane: 3, duration: 8 * 60,
  },
  // v2 Slice 6 — new map: tighter, fewer lanes, more points per lane, jungle-heavy
  {
    id: 'canyon',
    name: '2v2 — DEGEN CANYON',
    description: '2-man · 2 lanes · 4 points each · 6-min · jungle eco matters',
    teamSize: 2, laneCount: 2, pointsPerLane: 4, duration: 6 * 60,
  },
];

export function getRegime(id: RegimeId): Regime {
  return REGIMES.find(r => r.id === id) ?? REGIMES[2];
}

// Compute lane Y positions evenly spaced down the arena
export function computeLaneYs(laneCount: number): number[] {
  if (laneCount === 1) return [ARENA_H / 2];
  const margin = laneCount === 2 ? 220 : 180;
  const usable = ARENA_H - 2 * margin;
  const ys: number[] = [];
  for (let i = 0; i < laneCount; i++) {
    ys.push(margin + (usable * i) / (laneCount - 1));
  }
  return ys;
}

// Compute point X positions evenly spaced between bases
export function computePointXs(pointsPerLane: number): number[] {
  const left = PLAYER_BASE_X + 260;
  const right = ENEMY_BASE_X - 260;
  const xs: number[] = [];
  for (let i = 0; i < pointsPerLane; i++) {
    xs.push(left + ((right - left) * i) / Math.max(1, pointsPerLane - 1));
  }
  return xs;
}

// Vertical flanking corridors — X positions where units can switch lanes.
// Typically 2 corridors between the 3 points (before point 1 and before point 2,
// from the player's perspective). Units passing through a corridor X can
// re-route to adjacent lanes.
export function computeCorridorXs(pointXs: number[]): number[] {
  if (pointXs.length < 2) return [];
  const corridors: number[] = [];
  for (let i = 0; i < pointXs.length - 1; i++) {
    corridors.push((pointXs[i] + pointXs[i + 1]) / 2);
  }
  return corridors;
}

// Dragon pit location (center of the map — the big neutral objective)
export const DRAGON_X = ARENA_W / 2;
export const DRAGON_Y = ARENA_H / 2;
export const DRAGON_RADIUS = 80;

// Legacy exports kept for compat with old code — default to classic regime.
export const LANE_Y = computeLaneYs(3);
export const POINT_XS = computePointXs(3);
export const POINT_COUNT_PER_LANE = 3;

export const POINT_RADIUS = 34;
// Capture / income — tightened for meaningful choices
export const CAPTURE_RATE = 15;  // was 18 — points take a bit longer to capture
export const POINT_INCOME = 2;   // was 3 — base income per captured point
export const OUTPOST_INCOME = 3; // was 5 — outpost bonus

// Economy — upgrades are expensive so you have to commit to a build
export const BASE_INCOME = 4;    // was 6 — passive base income
export const OUTPOST_COST = 120; // was 80
export const TURRET_UPGRADE_COST = 220; // was 140
export const UPGRADE_COST = [180, 320, 520]; // was [120,200,320] — 1.5-1.6x
export const HERO_ALTAR_COST = 380; // was 250
export const BARRACKS_EXTRA_COST = 280; // was 180

// Income cap — prevents infinite stockpiling + mid-game snowballs
export const RESOURCE_CAP = 1500;

// Rubber-band: if your team has lost a commander, surviving team members
// get +25% income to stay in the game.
export const RUBBER_BAND_MULT = 1.25;

// ==== Racial passives (v2 Slice 4) ====
// Normies Shield Wall — toggle stance. Slower, tougher, longer range.
export const SHIELD_WALL_SPEED_MULT = 0.5;
export const SHIELD_WALL_ARMOR_BONUS = 0.4;
export const SHIELD_WALL_RANGE_BONUS = 1.2;
// Apes Creep — passive radial aura around alive Ape commander bases
export const CREEP_AURA_RADIUS = 260;
export const CREEP_SPEED_MULT = 1.25;
export const CREEP_REGEN_PER_SEC = 1.5;
// OGs Pylon — one-shot forward deploy, fuels 3 squads then goes cold
export const PYLON_HP = 400;
export const PYLON_RADIUS = 80;
export const PYLON_COST = 0;
export const PYLON_SQUAD_USES = 3;
// When a pylon is destroyed, the player can redeploy after this many seconds.
export const PYLON_RECHARGE_SEC = 45;
// ==== Batch A — Hero ultimates, Buff runes, Drop Pod, Volunteer Explode ====

// Buff runes
export const RUNE_RESPAWN_SEC = 90;
export const RUNE_CHANNEL_SEC = 6;
export const RUNE_BUFF_DURATION_SEC = 60;
export const RUNE_ATK_BONUS = 0.20;      // +20% damage
export const RUNE_ARMOR_BONUS = 0.25;    // -25% incoming damage

// Hero ultimate cooldowns (slot 3 / R). Expensive + gamechanging.
export const ULT_COOLDOWN_STANDARD = 90;
export const ULT_COOLDOWN_LONG = 120;

// Normies Drop Pod — deploy a free squad near a chosen location
export const DROP_POD_COOLDOWN = 70;
export const DROP_POD_COST_GOLD = 150;
export const DROP_POD_SQUAD_SIZE = 5;

// Volunteer Explode (baneling suicide) — damage multiplier vs direct attack
export const BANELING_EXPLODE_MULT = 3.0;
export const BANELING_EXPLODE_RADIUS = 60;

// ==== 3-resource economy + jungle (v2 Slice 6) ====
// Gold is the legacy `playerResources` — normal base/point income.
// Biomass comes from jungle camps; gates Tier 2.
// Shard drops from the dragon + slow passive trickle; gates Tier 3 + Hero Altar.

// Passive trickle so matches without kills still advance tech.
export const BIOMASS_TRICKLE_PER_SEC = 0.3;   // ~18/min
export const SHARD_TRICKLE_PER_SEC = 0.15;    // ~9/min

// Kill reward: slaying the dragon gives the winning side bonus Shards.
export const SHARD_DRAGON_REWARD = 12;

// Per-resource caps — players can't endlessly stockpile
export const BIOMASS_CAP = 200;
export const SHARD_CAP = 100;

// Jungle camps on the map.
export const JUNGLE_SMALL_HP = 180;
export const JUNGLE_BIG_HP = 400;
export const JUNGLE_SMALL_REWARD = 10;
export const JUNGLE_BIG_REWARD = 25;
export const JUNGLE_RESPAWN_SEC = 60;

// Tier 2/3 costs now include Biomass + Shard (in addition to gold).
// Balanced for a 6-8 min match with realistic trickle + partial camp farming.
export const TIER2_BIOMASS_COST = 15;
export const TIER3_SHARD_COST = 8;
// Hero Altar costs Shards on top of its gold price.
export const HERO_ALTAR_SHARD_COST = 3;

// Match
export const MATCH_DURATION = 6 * 60;

// Combat
export const AGGRO_RANGE = 120;
export const TURRET_RANGE = 150;
export const TURRET_DMG = 22;
export const TURRET_COOLDOWN = 1.2;

export const SQUAD_SPREAD = 22;
export const LANE_WALK_JITTER = 6;

// ==== Damage matrix (v2 Slice 2) ====
// dmg * DAMAGE_MATRIX[attacker damage type][target armor type]
// 1.5 = hard counter, 1.0 = neutral, 0.6 = resisted.
// Design intent from bible:
//   - normal: bread-and-butter. Good vs light + shielded; weak vs heavy/massive.
//   - piercing: rifleman/stalker/anti-armor. Shreds light; neutral vs heavy; weak vs shielded.
//   - siege: tanks, colossus, broodlord, cannons vs buildings. Bonus vs heavy + massive.
//     Weak vs light (hits the ground, not the zerglings).
//   - psionic: templar, archon, caster heroes. Ignores shields; bonus vs shielded.
//     Weak vs heavy (physical plating resists psi).
export const DAMAGE_MATRIX: Record<DamageType, Record<ArmorType, number>> = {
  normal:   { light: 1.15, heavy: 0.75, shielded: 1.10, massive: 0.60 },
  piercing: { light: 1.50, heavy: 1.00, shielded: 0.70, massive: 0.80 },
  siege:    { light: 0.60, heavy: 1.50, shielded: 1.00, massive: 1.50 },
  psionic:  { light: 1.00, heavy: 0.70, shielded: 1.50, massive: 1.00 },
};

export const DRAGON_SPAWN_TIME = 60;     // first spawns at 60s
export const DRAGON_HP = 800;
export const DRAGON_REWARD_RESOURCES = 400;
export const DRAGON_BUFF_DURATION = 90;  // seconds
export const DRAGON_BUFF_DAMAGE_MULT = 1.15;

// ==== Turrets (v2 Slice 1) ====
// 2 defensive base turrets per enemy lane at match start. Player turrets can
// be built on captured points for a flat cost, decay when point flips.

/** Defensive turrets per enemy lane spawned at match start. */
export const BASE_TURRETS_PER_LANE = 2;

/** Base turret: tough, moderate DPS. Die = lane opens up. */
export const BASE_TURRET_HP = 600;
export const BASE_TURRET_DMG = 14;
export const BASE_TURRET_RANGE = 150;
export const BASE_TURRET_ATTACK_SPEED = 1.2; // attacks/sec

/** Point turret: smaller, player-built on captured points. */
export const POINT_TURRET_HP = 400;
export const POINT_TURRET_DMG = 10;
export const POINT_TURRET_RANGE = 135;
export const POINT_TURRET_ATTACK_SPEED = 1.3;

/** Cost to build a turret on a captured point. */
export const POINT_TURRET_COST = 160;

/** Seconds after point flips to the enemy before your point-turret decays. */
export const POINT_TURRET_DECAY_TIME = 10;
