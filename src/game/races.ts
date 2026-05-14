import type { RaceConfig, UnitArchetype, HeroArchetype } from '../types/game';

// v2 Slice 3 — 18 units, 6 per faction
// Bible roles per faction: frontline, ranged, support/builder, scout/caster, bruiser, siege
// Damage+armor types from Slice 2 drive the combat matrix.

// ====================================================================
// NORMIES (Terran) — trench discipline, medics, siege
// ====================================================================

const terranGrunt: UnitArchetype = {
  // Frontline melee — cheap body, forms Shield Wall
  id: 'firebat', name: 'Tung Tung', role: 'melee',
  hp: 80, dmg: 9, range: 26, attackSpeed: 1.2, moveSpeed: 40, size: 6,
  color: '#c24a28', accent: '#5a1408',
  damageType: 'normal', armorType: 'light',
};
const terranRifle: UnitArchetype = {
  // Ranged DPS
  id: 'marine', name: 'Patapim Sprout', role: 'ranged',
  hp: 55, dmg: 7, range: 75, attackSpeed: 1.4, moveSpeed: 42, size: 5,
  color: '#c8d2dc', accent: '#3a5a80',
  damageType: 'piercing', armorType: 'light',
};
const terranMedic: UnitArchetype = {
  // Support healer — tags as 'anti_air' role so roleMultiplier doesn't
  // accidentally buff them; they heal in a separate system (Slice 5).
  id: 'medic', name: 'Trelalero', role: 'anti_air',
  hp: 60, dmg: 6, range: 55, attackSpeed: 1.0, moveSpeed: 40, size: 5,
  color: '#f0f4fa', accent: '#d94c4c',
  damageType: 'normal', armorType: 'light',
};
const terranEngineer: UnitArchetype = {
  // Builder/repair — deployable. Role: anti_armor (siege-adjacent).
  id: 'engineer', name: 'Pipi Camelo', role: 'anti_armor',
  hp: 75, dmg: 10, range: 30, attackSpeed: 0.9, moveSpeed: 40, size: 6,
  color: '#6a4a28', accent: '#ffd040',
  damageType: 'normal', armorType: 'light',
};
const terranDrone: UnitArchetype = {
  // Flying scout + tag
  id: 'drone', name: 'Voli Camelo', role: 'air',
  hp: 50, dmg: 6, range: 60, attackSpeed: 1.2, moveSpeed: 65, size: 5,
  color: '#808080', accent: '#4a9eff',
  damageType: 'piercing', armorType: 'light',
};
const terranTank: UnitArchetype = {
  id: 'tank', name: 'Tung Tung Tung Sahur', role: 'tank',
  hp: 260, dmg: 32, range: 90, attackSpeed: 0.55, moveSpeed: 24, size: 10,
  color: '#808a6a', accent: '#3a4020',
  damageType: 'siege', armorType: 'heavy',
};
// Kept for tier3 — vikings still exist as late-game air
const terranViking: UnitArchetype = {
  id: 'viking', name: 'Voli Bunny Ultra', role: 'air',
  hp: 150, dmg: 18, range: 85, attackSpeed: 1.0, moveSpeed: 56, size: 8,
  color: '#a0b0c0', accent: '#20303a',
  damageType: 'piercing', armorType: 'light',
};
// Kept as pool legacy — marauder acts as alt anti-armor
const terranMarauder: UnitArchetype = {
  id: 'marauder', name: 'Tung', role: 'anti_armor',
  hp: 110, dmg: 14, range: 60, attackSpeed: 0.9, moveSpeed: 34, size: 7,
  color: '#8a6a3a', accent: '#402a14',
  damageType: 'siege', armorType: 'heavy',
};

// ====================================================================
// APES (Zerg) — swarm, creep, self-sacrifice
// ====================================================================

const zergLing: UnitArchetype = {
  id: 'zergling', name: 'Spidi Boo', role: 'melee',
  hp: 30, dmg: 5, range: 18, attackSpeed: 1.6, moveSpeed: 58, size: 4,
  color: '#9a3a9a', accent: '#3a0f3a',
  damageType: 'normal', armorType: 'light',
};
const zergRoach: UnitArchetype = {
  id: 'roach', name: 'Spidi Boo Boo', role: 'anti_armor',
  hp: 100, dmg: 11, range: 40, attackSpeed: 1.0, moveSpeed: 38, size: 7,
  color: '#4a5a28', accent: '#1a200a',
  damageType: 'siege', armorType: 'heavy',
};
const zergSpitter: UnitArchetype = {
  // Renamed hydralisk — splash ranged
  id: 'hydralisk', name: 'Spidi Boo Plus', role: 'ranged',
  hp: 65, dmg: 9, range: 70, attackSpeed: 1.1, moveSpeed: 40, size: 6,
  color: '#6a2a8a', accent: '#2a0830',
  damageType: 'piercing', armorType: 'light',
};
const zergBane: UnitArchetype = {
  // Suicide roller — tank role for anti-melee bonus
  id: 'baneling', name: 'Spidi Bluebe', role: 'tank',
  hp: 40, dmg: 38, range: 16, attackSpeed: 0.8, moveSpeed: 50, size: 5,
  color: '#d06090', accent: '#a0ff60',
  damageType: 'siege', armorType: 'light',
};
const zergLurker: UnitArchetype = {
  // Ambusher (spine walls) — ranged-ish via spine pops
  id: 'lurker', name: 'Spidi Bluebe Plus', role: 'ranged',
  hp: 130, dmg: 15, range: 55, attackSpeed: 0.8, moveSpeed: 32, size: 8,
  color: '#8a2aa0', accent: '#e4d070',
  damageType: 'piercing', armorType: 'heavy',
};
const zergUltralisk: UnitArchetype = {
  id: 'ultralisk', name: 'Brr Brr Patapim', role: 'tank',
  hp: 320, dmg: 28, range: 24, attackSpeed: 0.8, moveSpeed: 32, size: 11,
  color: '#6a2840', accent: '#200810',
  damageType: 'normal', armorType: 'massive',
};
const zergMuta: UnitArchetype = {
  // Flying harasser
  id: 'mutalisk', name: 'Trelalero Cannone', role: 'air',
  hp: 110, dmg: 14, range: 60, attackSpeed: 1.3, moveSpeed: 60, size: 8,
  color: '#a858b0', accent: '#301030',
  damageType: 'normal', armorType: 'light',
};

// ====================================================================
// OGs (Protoss) — shields, psionics, prestige tech
// ====================================================================

const ogZealot: UnitArchetype = {
  id: 'zealot', name: 'Voli Bunny', role: 'melee',
  hp: 180, dmg: 16, range: 24, attackSpeed: 1.1, moveSpeed: 46, size: 7,
  color: '#f0c040', accent: '#804010',
  damageType: 'normal', armorType: 'shielded',
};
const ogStalker: UnitArchetype = {
  id: 'stalker', name: 'Voli Bunny Prime', role: 'anti_armor',
  hp: 150, dmg: 20, range: 80, attackSpeed: 0.8, moveSpeed: 44, size: 7,
  color: '#3088d0', accent: '#0a2450',
  damageType: 'piercing', armorType: 'shielded',
};
const ogObserver: UnitArchetype = {
  // Invisible flying scout
  id: 'observer', name: 'Patapim Brr', role: 'air',
  hp: 60, dmg: 4, range: 30, attackSpeed: 0.7, moveSpeed: 65, size: 5,
  color: '#e8bc40', accent: '#60c0ff',
  damageType: 'normal', armorType: 'shielded',
};
const ogTemplar: UnitArchetype = {
  // Psi-caster — glass cannon
  id: 'templar', name: 'Tralalero Tralala', role: 'ranged',
  hp: 80, dmg: 22, range: 50, attackSpeed: 0.6, moveSpeed: 38, size: 7,
  color: '#4060d0', accent: '#60c0ff',
  damageType: 'psionic', armorType: 'shielded',
};
const ogColossus: UnitArchetype = {
  // Walking siege
  id: 'colossus', name: 'Voli Camelo Plus', role: 'tank',
  hp: 280, dmg: 30, range: 85, attackSpeed: 0.7, moveSpeed: 34, size: 11,
  color: '#e8bc40', accent: '#60c0ff',
  damageType: 'siege', armorType: 'heavy',
};
const ogImmortal: UnitArchetype = {
  id: 'immortal', name: 'Ombra Boo', role: 'tank',
  hp: 300, dmg: 36, range: 60, attackSpeed: 0.6, moveSpeed: 30, size: 10,
  color: '#e0a040', accent: '#5a2808',
  damageType: 'piercing', armorType: 'shielded',
};
const ogPhoenix: UnitArchetype = {
  id: 'phoenix', name: 'Ombra Boo Plus', role: 'air',
  hp: 140, dmg: 20, range: 70, attackSpeed: 1.2, moveSpeed: 62, size: 8,
  color: '#60d0ff', accent: '#102840',
  damageType: 'piercing', armorType: 'shielded',
};
const ogArchon: UnitArchetype = {
  id: 'archon', name: 'Pipi Camelo Max', role: 'ranged',
  hp: 240, dmg: 24, range: 55, attackSpeed: 0.7, moveSpeed: 38, size: 9,
  color: '#ffd070', accent: '#c050f0',
  damageType: 'psionic', armorType: 'shielded',
};

// ====================================================================
// HEROES (v2 Slice 5 — Q/W/E ability kits, 3 per faction = 9 total)
// ====================================================================

const terranHeroes: HeroArchetype[] = [
  { id: 'raynor', name: 'Pira Fuoco', title: '// Renegade Dev',
    color: '#e0c040', hp: 400, dmg: 28, range: 80, attackSpeed: 1.3, moveSpeed: 44,
    cooldown: 35, abilityName: 'Rug Pull',
    abilityDesc: 'Orbital strike on target lane. Everyone gets rugged.',
    ability: 'nuke',
    abilities: [
      { slot: 'Q', name: 'Rug Pull',   kind: 'nuke',  cooldown: 35, damage: 140, radius: 120,
        desc: 'Orbital strike — massive AOE damage in a wide radius' },
      { slot: 'W', name: 'Degen Dash', kind: 'dash',  cooldown: 14, duration: 0.3, amount: 320,
        desc: 'Blink forward 320px, stim briefly' },
      { slot: 'E', name: 'Cover Fire', kind: 'stim',  cooldown: 22, duration: 6, amount: 1.5,
        desc: 'Allies within 180px get +50% atk speed for 6s' },
      { slot: 'R', name: 'SERIES A', kind: 'global_nuke', cooldown: 120, damage: 250, radius: 200,
        desc: 'ULT · Orbital strike. Massive AOE, reveals target lane' },
    ]},
  { id: 'kerrigan_g', name: 'Pira Fuoco Max', title: '// Anon Alpha Leaker',
    color: '#a0d0ff', hp: 320, dmg: 32, range: 100, attackSpeed: 1.1, moveSpeed: 50,
    cooldown: 28, abilityName: 'Degen Stim',
    abilityDesc: 'Team stims: +50% speed & attack rate for 8s. NGMI',
    ability: 'stim',
    abilities: [
      { slot: 'Q', name: 'Degen Stim', kind: 'stim',  cooldown: 28, duration: 8, amount: 1.5,
        desc: 'Whole team: +50% speed & atk rate for 8s' },
      { slot: 'W', name: 'Pinpoint',   kind: 'snipe', cooldown: 12, damage: 180, radius: 30,
        desc: 'Snipe a single enemy for massive damage' },
      { slot: 'E', name: 'Flashbang',  kind: 'slow',  cooldown: 18, duration: 4, radius: 160,
        desc: 'Slow enemies in 160px radius by 50% for 4s' },
      { slot: 'R', name: 'KILLSWITCH', kind: 'global_snipe', cooldown: 100, damage: 400,
        desc: 'ULT · 400 dmg to any enemy hero or toughest unit anywhere' },
    ]},
  // v2 Slice 5 — new Normies hero
  { id: 'nova', name: 'Pira Fuoco Ultra', title: '// Rate Enforcer',
    color: '#c0c0ff', hp: 380, dmg: 34, range: 90, attackSpeed: 1.2, moveSpeed: 48,
    cooldown: 25, abilityName: 'Rate Hike',
    abilityDesc: 'Freeze all enemies in place. Market in shock.',
    ability: 'slow',
    abilities: [
      { slot: 'Q', name: 'Rate Hike',  kind: 'slow',  cooldown: 25, duration: 5, radius: 260,
        desc: 'Freeze all enemies on screen (-80% speed) for 5s' },
      { slot: 'W', name: 'QE Print',   kind: 'heal',  cooldown: 20, amount: 0.3, radius: 220,
        desc: 'Print liquidity — heal allies within 220px for 30% HP' },
      { slot: 'E', name: 'Hawk Dive',  kind: 'dash',  cooldown: 10, duration: 0.25, amount: 280,
        desc: 'Swoop forward 280px — passes over enemies' },
      { slot: 'R', name: 'YIELD CURVE', kind: 'econ_freeze', cooldown: 110, duration: 12,
        desc: 'ULT · Enemy gold income frozen 12s — rate hike' },
    ]},
];

const zergHeroes: HeroArchetype[] = [
  { id: 'kerrigan', name: 'Spidi Rosso', title: '// Apex Broodmom',
    color: '#e040a0', hp: 420, dmg: 30, range: 50, attackSpeed: 1.4, moveSpeed: 50,
    cooldown: 30, abilityName: 'FUD Storm',
    abilityDesc: 'Psionic FUD blast. Weak hands get rekt.',
    ability: 'storm',
    abilities: [
      { slot: 'Q', name: 'FUD Storm',   kind: 'storm',  cooldown: 30, damage: 120, radius: 160,
        desc: 'Psionic pulse damage over a 160px radius' },
      { slot: 'W', name: 'Claw Leap',   kind: 'dash',   cooldown: 12, duration: 0.3, amount: 300,
        desc: 'Leap 300px — hits for bonus dmg on land' },
      { slot: 'E', name: 'Call Swarm',  kind: 'summon', cooldown: 30, amount: 4,
        desc: 'Summon 4 free Lings at your location' },
      { slot: 'R', name: 'HIVE MIND', kind: 'team_rage', cooldown: 100, duration: 10, amount: 1.5,
        desc: 'ULT · All degens +50% speed & attack rate for 10s' },
    ]},
  { id: 'zagara', name: 'Spidi Rosso Plus', title: '// Swarm Coordinator',
    color: '#b040d0', hp: 380, dmg: 22, range: 55, attackSpeed: 1.2, moveSpeed: 46,
    cooldown: 32, abilityName: 'Copium Surge',
    abilityDesc: 'Heal every ally by 40%. Ngmi → gmi.',
    ability: 'heal',
    abilities: [
      { slot: 'Q', name: 'Copium Surge', kind: 'heal',   cooldown: 32, amount: 0.4, radius: 9999,
        desc: 'Heal every ally on the field for 40% HP' },
      { slot: 'W', name: 'Corrosive',    kind: 'slow',   cooldown: 16, duration: 5, radius: 140,
        desc: 'Acid puddle — enemies slowed 50% for 5s' },
      { slot: 'E', name: 'Spawn Bane',   kind: 'summon', cooldown: 25, amount: 3,
        desc: 'Hatch 3 Banelings at your location' },
      { slot: 'R', name: 'HOPE CASCADE', kind: 'team_heal_stim', cooldown: 110, duration: 6, amount: 0.6,
        desc: 'ULT · Heal all allies 60% AND stim them 6s' },
    ]},
  // v2 Slice 5 — new Apes hero
  { id: 'abathur', name: 'Spidi Rosso Boss', title: '// Memetic Evolver',
    color: '#a0d080', hp: 340, dmg: 24, range: 60, attackSpeed: 1.1, moveSpeed: 48,
    cooldown: 26, abilityName: 'Mitosis',
    abilityDesc: 'Clone the two nearest allies with half HP.',
    ability: 'summon',
    abilities: [
      { slot: 'Q', name: 'Mitosis',   kind: 'summon', cooldown: 26, amount: 2,
        desc: 'Clone 2 nearest allies (half HP) at your location' },
      { slot: 'W', name: 'Carapace',  kind: 'shield', cooldown: 18, duration: 6, amount: 0.5, radius: 160,
        desc: 'Shield allies within 160px — -50% incoming dmg for 6s' },
      { slot: 'E', name: 'Bile Toss', kind: 'nuke',   cooldown: 14, damage: 80, radius: 90,
        desc: 'Lob acid bile — 80 AOE damage in a 90px radius' },
      { slot: 'R', name: 'MUTATE', kind: 'mutate_team', cooldown: 120, amount: 100,
        desc: 'ULT · PERMANENT +100 max HP to every current + future unit' },
    ]},
];

const protossHeroes: HeroArchetype[] = [
  { id: 'tassadar', name: 'Voli Acqua', title: '// Diamond Templar',
    color: '#40d0ff', hp: 360, dmg: 26, range: 90, attackSpeed: 1.0, moveSpeed: 42,
    cooldown: 30, abilityName: 'Laser Eyes',
    abilityDesc: 'Psionic lasers. Enemies in wide radius vaporized.',
    ability: 'storm',
    abilities: [
      { slot: 'Q', name: 'Laser Eyes',  kind: 'storm',  cooldown: 30, damage: 130, radius: 180,
        desc: 'Channel psionic beam — 130 damage in a 180px radius' },
      { slot: 'W', name: 'Warp Shield', kind: 'shield', cooldown: 22, duration: 5, amount: 0.6, radius: 200,
        desc: 'Shield allies within 200px: -60% incoming dmg for 5s' },
      { slot: 'E', name: 'Blink',       kind: 'dash',   cooldown: 8,  duration: 0.15, amount: 350,
        desc: 'Blink instantly 350px forward' },
      { slot: 'R', name: 'ARCHON FORM', kind: 'invincible', cooldown: 110, duration: 8, amount: 2,
        desc: 'ULT · Invulnerable + 2× damage for 8s' },
    ]},
  { id: 'zeratul', name: 'Voli Acqua Prime', title: '// Void Prelate',
    color: '#8040ff', hp: 420, dmg: 40, range: 28, attackSpeed: 1.6, moveSpeed: 54,
    cooldown: 28, abilityName: 'Hopium Wave',
    abilityDesc: 'Heal the whole squad. WAGMI.',
    ability: 'heal',
    abilities: [
      { slot: 'Q', name: 'Void Strike', kind: 'snipe', cooldown: 10, damage: 220, radius: 30,
        desc: 'Void assassinate — huge single-target damage' },
      { slot: 'W', name: 'Hopium Wave', kind: 'heal',  cooldown: 28, amount: 0.5, radius: 9999,
        desc: 'Heal the whole team for 50% HP' },
      { slot: 'E', name: 'Shadow Step', kind: 'dash',  cooldown: 7,  duration: 0.2, amount: 280,
        desc: 'Teleport 280px — untargetable during dash' },
      { slot: 'R', name: 'SINGULARITY', kind: 'singularity', cooldown: 110, radius: 250, damage: 150, duration: 3,
        desc: 'ULT · Collapse enemies toward you · AoE stun 3s · 150 dmg' },
    ]},
  // v2 Slice 5 — new OGs hero
  { id: 'artanis', name: 'Voli Acqua Ultra', title: '// Executor Class',
    color: '#ffd040', hp: 480, dmg: 32, range: 50, attackSpeed: 1.0, moveSpeed: 44,
    cooldown: 35, abilityName: 'Warp Legion',
    abilityDesc: 'Summon 4 Zealots at your location.',
    ability: 'summon',
    abilities: [
      { slot: 'Q', name: 'Warp Legion', kind: 'summon', cooldown: 35, amount: 4,
        desc: 'Warp in 4 Zealots at your location' },
      { slot: 'W', name: 'Solar Flare', kind: 'nuke',   cooldown: 18, damage: 110, radius: 130,
        desc: 'Scorching blast — 110 AOE damage, 130px radius' },
      { slot: 'E', name: 'Guardian',    kind: 'shield', cooldown: 20, duration: 6, amount: 0.4, radius: 180,
        desc: 'Shield nearby allies — -40% incoming dmg for 6s' },
      { slot: 'R', name: 'WARP STORM', kind: 'warp_legion', cooldown: 120, amount: 8,
        desc: 'ULT · Warp in 8 Zealots at your location' },
    ]},
];


// ====================================================================
// RACE CONFIGS
// ====================================================================
// Squad pool uses T0–T1 units (frontline + ranged + support).
// tier2 adds a heavy ground unit (Tank/Ultralisk/Colossus).
// tier3 adds a flier (Viking/Mutalisk/Phoenix).
// Marauder / Bane+Lurker / Immortal+Archon live in the pool as alt choices.

export const RACES: Record<string, RaceConfig> = {
  terran: {
    id: 'terran', name: 'NORMIES', color: '#c8d2dc', accent: '#3a5a80',
    squadSize: 5, squadProductionInterval: 9,
    unitPool: [terranRifle, terranRifle, terranGrunt, terranMedic, terranEngineer, terranMarauder, terranDrone],
    tier2: terranTank,
    tier3: terranViking,
    startResources: 200,
    hero: terranHeroes,
  },
  zerg: {
    id: 'zerg', name: 'DEGENS', color: '#9a3a9a', accent: '#3a0f3a',
    squadSize: 10, squadProductionInterval: 9,
    unitPool: [zergLing, zergLing, zergLing, zergSpitter, zergRoach, zergBane, zergLurker],
    tier2: zergUltralisk,
    tier3: zergMuta,
    startResources: 200,
    hero: zergHeroes,
  },
  protoss: {
    id: 'protoss', name: 'OGs', color: '#f0c040', accent: '#804010',
    squadSize: 3, squadProductionInterval: 10,
    unitPool: [ogZealot, ogStalker, ogTemplar, ogObserver, ogArchon],
    tier2: ogColossus,
    tier3: ogPhoenix,
    startResources: 200,
    hero: protossHeroes,
  },
};

export function getRace(id: string): RaceConfig {
  return RACES[id] ?? RACES.terran;
}

/** v2 Slice 3 — flat list of all 18 canonical units for UI browsers. */
export const ALL_UNITS_BY_RACE: Record<string, UnitArchetype[]> = {
  terran: [terranGrunt, terranRifle, terranMedic, terranEngineer, terranDrone, terranTank],
  zerg:   [zergLing, zergRoach, zergSpitter, zergBane, zergLurker, zergUltralisk],
  protoss:[ogZealot, ogStalker, ogObserver, ogTemplar, ogColossus, ogImmortal],
};
