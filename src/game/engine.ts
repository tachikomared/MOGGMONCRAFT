// War Clash game engine. Pure, framework-agnostic simulation.
// Tick-based update functions take a MatchState and dt (seconds).

import type {
  MatchState, Race, Side, LaneId, Unit, Squad, CapturePoint, SquadStance,
  UnitArchetype, Base, Vfx, HeroArchetype, Commander, RaceConfig,
  LogEntry, Turret, Pylon, JungleCamp, BuffRune,
} from '../types/game';
import { getRace } from './races';
import {
  ARENA_W, ARENA_H, PLAYER_BASE_X, ENEMY_BASE_X, BASE_Y,
  BASE_HP, CAPTURE_RATE, POINT_INCOME, OUTPOST_INCOME,
  BASE_INCOME, AGGRO_RANGE,
  RegimeId, Regime, getRegime, computeLaneYs, computePointXs, computeCorridorXs,
  RESOURCE_CAP, RUBBER_BAND_MULT,
  DRAGON_HP, DRAGON_SPAWN_TIME,
  DRAGON_REWARD_RESOURCES, DRAGON_BUFF_DURATION, DRAGON_BUFF_DAMAGE_MULT,
  DRAGON_RADIUS,
  BASE_TURRETS_PER_LANE, BASE_TURRET_HP, BASE_TURRET_DMG,
  BASE_TURRET_RANGE, BASE_TURRET_ATTACK_SPEED,
  POINT_TURRET_HP, POINT_TURRET_DMG, POINT_TURRET_RANGE,
  POINT_TURRET_ATTACK_SPEED, POINT_TURRET_COST, POINT_TURRET_DECAY_TIME,
  DAMAGE_MATRIX,
  SHIELD_WALL_SPEED_MULT, SHIELD_WALL_ARMOR_BONUS, SHIELD_WALL_RANGE_BONUS,
  CREEP_AURA_RADIUS, CREEP_SPEED_MULT, CREEP_REGEN_PER_SEC,
  PYLON_HP, PYLON_RADIUS, PYLON_SQUAD_USES, PYLON_RECHARGE_SEC,
  BIOMASS_TRICKLE_PER_SEC, SHARD_TRICKLE_PER_SEC, SHARD_DRAGON_REWARD,
  BIOMASS_CAP, SHARD_CAP,
  JUNGLE_SMALL_HP, JUNGLE_BIG_HP, JUNGLE_SMALL_REWARD, JUNGLE_BIG_REWARD, JUNGLE_RESPAWN_SEC,
  TIER2_BIOMASS_COST, TIER3_SHARD_COST, HERO_ALTAR_SHARD_COST,
  // Batch A
  RUNE_RESPAWN_SEC, RUNE_CHANNEL_SEC, RUNE_BUFF_DURATION_SEC,
  RUNE_ATK_BONUS, RUNE_ARMOR_BONUS,
  DROP_POD_COOLDOWN, DROP_POD_COST_GOLD, DROP_POD_SQUAD_SIZE,
  BANELING_EXPLODE_MULT, BANELING_EXPLODE_RADIUS,
} from './constants';
import type { DamageType, ArmorType } from '../types/game';

// ============================================================
// Crypto-slang names for AI commanders — gives each game some flavor.
// ============================================================
const CRYPTO_NAMES = [
  'DegenKing', 'ApeLord_0x', 'FomoFrank', 'GigaChad',
  'WagmiWade', 'DiamondHandz', 'RektRick', 'MoonBoi',
  'WenLambo', 'NgmiNate', 'CopePasta', 'PumpMaster',
  'BagHolder', 'ShillBot', 'GMgm', 'AnonApe',
  'SerHodlot', 'Ruggy', 'ChaddyVC', 'McNuggetDAO',
];
function pickName(seed: number): string {
  return CRYPTO_NAMES[seed % CRYPTO_NAMES.length];
}

function buildCommanders(regime: Regime, playerRace: Race, enemyRace: Race, laneYs: number[]): Commander[] {
  const cs: Commander[] = [];
  let cid = 0;

  // Home-lane layout: in 1v1 base sits middle; in 2v2 bases at top & bottom;
  // in 3v3 one base per lane.
  const homeLanes: LaneId[] = regime.teamSize === 1
    ? [Math.floor(regime.laneCount / 2)]
    : regime.teamSize === 2
      ? [0, regime.laneCount - 1]
      : [0, 1, 2];

  const baseHpScaled = BASE_HP; // same HP per base regardless of team size

  // Player side (left). Commander 0 is the human.
  for (let i = 0; i < regime.teamSize; i++) {
    const homeLane = homeLanes[i];
    const base: Base = {
      side: 'player',
      x: PLAYER_BASE_X, y: laneYs[homeLane],
      hp: baseHpScaled, maxHp: baseHpScaled,
      buildings: [{ id: `main_${cid}`, kind: 'barracks', name: 'Command Center' }],
      productionTimer: 4 + i * 1.5,   // stagger first spawns
      upgrades: { attack: 0, armor: 0, speed: 0, income: 0 },
      heroSpawned: false, heroCooldown: 0, heroId: null, heroRespawnTimer: -1,
    };
    cs.push({
      id: cid++, side: 'player',
      name: i === 0 ? 'YOU' : pickName(i * 3 + 1),
      isHuman: i === 0,
      race: playerRace,
      lane: homeLane,
      resources: 100,
      base,
      eliminated: false,
      tier: 1,
      stance: 'normal',
      pylonPlaced: false,
      pylonRecharge: 0,
    });
  }
  // Enemy side (right)
  for (let i = 0; i < regime.teamSize; i++) {
    const homeLane = homeLanes[i];
    const base: Base = {
      side: 'enemy',
      x: ENEMY_BASE_X, y: laneYs[homeLane],
      hp: baseHpScaled, maxHp: baseHpScaled,
      buildings: [{ id: `main_e${cid}`, kind: 'barracks', name: 'Command Center' }],
      productionTimer: 5 + i * 1.5,
      upgrades: { attack: 0, armor: 0, speed: 0, income: 0 },
      heroSpawned: false, heroCooldown: 0, heroId: null, heroRespawnTimer: -1,
    };
    cs.push({
      id: cid++, side: 'enemy',
      name: pickName(i * 7 + 11),
      isHuman: false,
      race: enemyRace,
      lane: homeLane,
      resources: 100,
      base,
      eliminated: false,
      tier: 1,
      stance: 'normal',
      pylonPlaced: false,
      pylonRecharge: 0,
    });
  }
  return cs;
}

// ============================================================
// Initial state
// ============================================================

export function createInitialState(
  playerRace: Race, enemyRace: Race, regimeId: RegimeId = 'trio',
): MatchState {
  const regime = getRegime(regimeId);
  const laneYs = computeLaneYs(regime.laneCount);
  const pointXs = computePointXs(regime.pointsPerLane);
  const corridorXs = computeCorridorXs(pointXs);

  // Build commanders — each gets their own base
  const commanders = buildCommanders(regime, playerRace, enemyRace, laneYs);

  const points: CapturePoint[] = [];
  let pid = 0;
  for (let lane = 0; lane < regime.laneCount; lane++) {
    for (let i = 0; i < regime.pointsPerLane; i++) {
      points.push({
        id: pid++,
        lane,
        x: pointXs[i],
        y: laneYs[lane],
        captureProgress: 0,
        owner: 'neutral',
        hasOutpost: false,
        outpostLevel: 0,
        turretCooldown: 0,
      });
    }
  }

  // Dragon pit position — sits between the middle and bottom lanes so it
  // doesn't overlap the mid capture point. X is arena center.
  // For laneCount === 3: between lane 1 (mid) and lane 2 (bot).
  // For laneCount === 2: between lane 0 and lane 1 (map center).
  // For laneCount === 1: below the single lane, in arena's lower half.
  const dragonX = ARENA_W / 2;
  let dragonY: number;
  if (laneYs.length >= 3) {
    dragonY = (laneYs[1] + laneYs[2]) / 2;
  } else if (laneYs.length === 2) {
    dragonY = (laneYs[0] + laneYs[1]) / 2;
  } else {
    dragonY = laneYs[0] + 180;
  }

  const pCfg = getRace(playerRace);
  const eCfg = getRace(enemyRace);

  // playerBase / enemyBase are legacy references used throughout the engine
  // for upgrades, hero state, and HUD — they point at the HUMAN player's base
  // (commanders[0]) and the first enemy commander's base. Per-commander bases
  // live on commander.base; those get hit by units, and the legacy references
  // happen to share the object for the human's base.
  const humanCmdr = commanders.find(c => c.isHuman)!;
  const firstEnemy = commanders.find(c => c.side === 'enemy')!;
  const playerBase = humanCmdr.base;
  const enemyBase = firstEnemy.base;

  // Player starts with MID lane selected (can switch to top/bot)
  const defaultLane = 1;

  // ==== v2 Slice 1: spawn defensive base-turrets ====
  // 2 per lane on EACH side, placed between the base and the nearest
  // capture point. Units must chew through them to reach the base.
  const turrets: Turret[] = [];
  let nextTurretId = 1;
  const outerPointX = pointXs[0];
  const innerPointX = pointXs[pointXs.length - 1];
  for (let lane = 0; lane < regime.laneCount; lane++) {
    const laneY = laneYs[lane];
    // Player side turrets (defending left base) — between player base and first point
    for (let i = 0; i < BASE_TURRETS_PER_LANE; i++) {
      const frac = (i + 1) / (BASE_TURRETS_PER_LANE + 1);
      turrets.push({
        id: nextTurretId++,
        side: 'player', kind: 'base',
        race: playerRace,
        x: PLAYER_BASE_X + 90 + (outerPointX - PLAYER_BASE_X - 130) * frac,
        y: laneY,
        lane,
        hp: BASE_TURRET_HP, maxHp: BASE_TURRET_HP,
        range: BASE_TURRET_RANGE, dmg: BASE_TURRET_DMG,
        attackSpeed: BASE_TURRET_ATTACK_SPEED,
        cooldown: 0,
        pointId: -1, decayTimer: 0,
        armorType: "shielded", damageType: "normal",
      });
    }
    // Enemy side turrets (defending right base) — between last point and enemy base
    for (let i = 0; i < BASE_TURRETS_PER_LANE; i++) {
      const frac = (i + 1) / (BASE_TURRETS_PER_LANE + 1);
      turrets.push({
        id: nextTurretId++,
        side: 'enemy', kind: 'base',
        race: enemyRace,
        x: innerPointX + 90 + (ENEMY_BASE_X - innerPointX - 130) * (1 - frac),
        y: laneY,
        lane,
        hp: BASE_TURRET_HP, maxHp: BASE_TURRET_HP,
        range: BASE_TURRET_RANGE, dmg: BASE_TURRET_DMG,
        attackSpeed: BASE_TURRET_ATTACK_SPEED,
        cooldown: 0,
        pointId: -1, decayTimer: 0,
        armorType: "shielded", damageType: "normal",
      });
    }
  }

  // v2 Slice 6 — Jungle camps. Placed in corridor gaps between lanes plus
  // flank camps in the top/bottom gutters. On a 3-lane map that's
  //   2 lane-gaps × 3 camps = 6 lane-gap camps
  //   + 2 top-gutter + 2 bottom-gutter = 4 flank camps
  // Total: 10 camps. Plays longer, more interesting map control.
  const jungleCamps: JungleCamp[] = [];
  let nextJungleCampId = 1;
  if (regime.laneCount >= 2) {
    for (let i = 0; i < regime.laneCount - 1; i++) {
      const midY = (laneYs[i] + laneYs[i + 1]) / 2;
      const positionsX = [
        ARENA_W * 0.30,  // player-side jungle
        ARENA_W * 0.50,  // center (big camp)
        ARENA_W * 0.70,  // enemy-side jungle
      ];
      const tiers: Array<'small' | 'big'> = ['small', 'big', 'small'];
      for (let k = 0; k < 3; k++) {
        const tier = tiers[k];
        const hp = tier === 'big' ? JUNGLE_BIG_HP : JUNGLE_SMALL_HP;
        const rew = tier === 'big' ? JUNGLE_BIG_REWARD : JUNGLE_SMALL_REWARD;
        jungleCamps.push({
          id: nextJungleCampId++,
          x: positionsX[k], y: midY,
          hp, maxHp: hp,
          killedBy: null, biomassReward: rew,
          respawnTimer: 0, tier,
        });
      }
    }
    // Top-gutter flank camps (above lane 0)
    const topY = Math.max(80, laneYs[0] - 130);
    // Bottom-gutter flank camps (below last lane)
    const botY = Math.min(ARENA_H - 80, laneYs[laneYs.length - 1] + 130);
    for (const y of [topY, botY]) {
      for (const xf of [0.35, 0.65]) {
        jungleCamps.push({
          id: nextJungleCampId++,
          x: ARENA_W * xf, y,
          hp: JUNGLE_SMALL_HP, maxHp: JUNGLE_SMALL_HP,
          killedBy: null, biomassReward: JUNGLE_SMALL_REWARD,
          respawnTimer: 0, tier: 'small',
        });
      }
    }
  }

  // Batch A — buff rune shrines, one at top + one at bottom of the map
  const runes: BuffRune[] = [];
  let nextRuneId = 1;
  if (regime.laneCount >= 2) {
    const topY = Math.max(60, laneYs[0] - 160);
    const botY = Math.min(ARENA_H - 60, laneYs[laneYs.length - 1] + 160);
    runes.push({
      id: nextRuneId++, x: ARENA_W * 0.5, y: topY,
      active: false, cooldown: 45,
      channelerSide: null, channelProgress: 0,
      buffKind: 'atk',
    });
    runes.push({
      id: nextRuneId++, x: ARENA_W * 0.5, y: botY,
      active: false, cooldown: 60,
      channelerSide: null, channelProgress: 0,
      buffKind: 'armor',
    });
  }

  return {
    phase: 'playing',
    time: 0,
    maxTime: regime.duration,
    playerRace, enemyRace,
    commanders,
    regimeId,
    laneYs,
    pointXs,
    corridorXs,
    laneCount: regime.laneCount,
    pointsPerLane: regime.pointsPerLane,
    playerResources: pCfg.startResources,
    playerBiomass: 0,
    playerShard: 0,
    enemyResources: eCfg.startResources,
    enemyBiomass: 0,
    enemyShard: 0,
    nextUnitId: 1,
    nextSquadId: 1,
    nextVfxId: 1,
    units: [],
    squads: [],
    points,
    playerBase,
    enemyBase,
    projectiles: [],
    vfx: [],
    turrets,
    nextTurretId,
    pylons: [],
    nextPylonId: 1,
    jungleCamps,
    nextJungleCampId,
    runes,
    nextRuneId,
    playerRuneBuff: { atkBonus: 0, armorBonus: 0, remaining: 0 },
    enemyRuneBuff:  { atkBonus: 0, armorBonus: 0, remaining: 0 },
    playerTeamMaxHpBonus: 0,
    enemyTeamMaxHpBonus: 0,
    playerEconFreeze: 0,
    enemyEconFreeze: 0,
    playerDropPodCd: 0,
    enemyDropPodCd: 0,
    selectedSquadId: null,
    nextPlayerLane: defaultLane,
    heroSelectOpen: false,
    soundOn: true,
    shake: 0,
    dragon: {
      x: dragonX, y: dragonY,
      hp: 0, maxHp: DRAGON_HP,
      alive: false,
      respawnTimer: DRAGON_SPAWN_TIME,
      dmgByPlayer: 0, dmgByEnemy: 0,
    },
    playerBuff: { damageMult: 1, remaining: 0 },
    enemyBuff: { damageMult: 1, remaining: 0 },
    log: [],
  };
}

// ============================================================
// Helpers
// ============================================================

/** Add an event to the live feed shown in the right-column HUD. */
export function logEvent(s: MatchState, kind: LogEntry['kind'], msg: string) {
  s.log.push({ t: s.time, kind, msg });
  // Cap history to keep memory bounded — UI shows newest 20 anyway.
  if (s.log.length > 60) s.log.shift();
}

function dist2(ax: number, ay: number, bx: number, by: number) {
  const dx = ax - bx; const dy = ay - by;
  return dx * dx + dy * dy;
}

function addVfx(s: MatchState, v: Omit<Vfx, 'id'>) {
  s.vfx.push({ ...v, id: s.nextVfxId++ });
}

export function spawnSquadFromCommander(
  s: MatchState, cmdr: Commander, lane: LaneId,
): Squad {
  const cfg = getRace(cmdr.race);
  const base = cmdr.base;

  // v2 Slice 4 — Pylon: if OGs commander has an active pylon with charges,
  // the squad spawns there. Each squad consumes 1 charge.
  let spawnX = base.x;
  let spawnY = base.y;
  let viaPylon = false;
  if (cmdr.race === 'protoss') {
    const pylon = s.pylons.find(p => p.side === cmdr.side && p.hp > 0 && p.spawnCooldown > 0);
    if (pylon) {
      spawnX = pylon.x;
      spawnY = pylon.y;
      pylon.spawnCooldown -= 1;
      viaPylon = true;
      addVfx(s, {
        x: pylon.x, y: pylon.y,
        kind: 'blast', life: 0.5, maxLife: 0.5,
        color: '#60c0ff',
      });
    }
  }

  const squad: Squad = {
    id: s.nextSquadId++,
    side: cmdr.side, lane,
    unitIds: [],
    orderedLane: lane,
    stance: 'aggressive',
    patrolDir: 1,
  };

  const laneY = s.laneYs[lane];
  // Pick unit pool based on commander's tier
  const pool = poolForTier(cfg, cmdr.tier);

  for (let i = 0; i < cfg.squadSize; i++) {
    const archetype = pool[i % pool.length];
    const offsetX = (i % 3) * 14 * (cmdr.side === 'player' ? -1 : 1);
    const offsetY = (Math.floor(i / 3) - 1) * 14;
    // Batch A — apply Abathur MUTATE team hp bonus
    const teamHpBonus = cmdr.side === 'player' ? s.playerTeamMaxHpBonus : s.enemyTeamMaxHpBonus;
    const u: Unit = {
      id: s.nextUnitId++,
      archetype,
      side: cmdr.side,
      commanderId: cmdr.id,
      x: spawnX + offsetX + (viaPylon ? 0 : (cmdr.side === 'player' ? 20 : -20)),
      y: spawnY + offsetY,
      hp: archetype.hp + teamHpBonus,
      maxHp: archetype.hp + teamHpBonus,
      lane,
      squadId: squad.id,
      targetId: null,
      cooldown: 0,
      targetX: cmdr.side === 'player' ? s.pointXs[0] : s.pointXs[s.pointXs.length - 1],
      targetY: laneY,
      bob: Math.random() * Math.PI * 2,
      buffTimer: 0,
      anim: 'idle',
      animTime: Math.random(),
      attackFlash: 0,
    };
    s.units.push(u);
    squad.unitIds.push(u.id);
  }

  s.squads.push(squad);
  addVfx(s, {
    x: spawnX, y: spawnY,
    kind: 'spark', life: 0.4, maxLife: 0.4,
    color: cfg.accent,
  });
  return squad;
}

/** Pick the unit pool available at a given tier.
 *  Tier 1: base infantry pool.
 *  Tier 2: infantry + tank mixed in.
 *  Tier 3: infantry + tank + air unit mixed in. */
function poolForTier(cfg: RaceConfig, tier: number): UnitArchetype[] {
  // Put higher-tier units near the front so they show up in every squad.
  // Squad picks via `pool[i % pool.length]` starting from index 0.
  const base = cfg.unitPool;
  if (tier === 1) return [...base];
  const result: UnitArchetype[] = [];
  // Tier 3: air first (rare, powerful)
  if (tier >= 3 && cfg.tier3) result.push(cfg.tier3);
  // Tier 2: tank next
  if (tier >= 2 && cfg.tier2) result.push(cfg.tier2);
  // Base infantry fills the rest
  result.push(...base);
  // Also pad tank at end so it shows up multiple times in large swarms
  if (tier >= 2 && cfg.tier2) result.push(cfg.tier2);
  return result;
}

/** Legacy spawnSquad — route to the first alive commander of that side. */
export function spawnSquad(
  s: MatchState, side: Side, lane: LaneId,
): Squad {
  const cmdr = s.commanders.find(c => c.side === side && !c.eliminated) ?? s.commanders.find(c => c.side === side)!;
  return spawnSquadFromCommander(s, cmdr, lane);
}

export function spawnHero(
  s: MatchState, side: Side, hero: HeroArchetype,
): Unit {
  const base = side === 'player' ? s.playerBase : s.enemyBase;
  // Attach hero to the human commander (on player side) or the first alive enemy commander.
  const cmdr = s.commanders.find(c =>
    c.side === side && (side === 'player' ? c.isHuman : !c.eliminated)
  ) ?? s.commanders.find(c => c.side === side)!;
  const archetype: UnitArchetype = {
    id: hero.id, name: hero.name, role: 'ranged',
    hp: hero.hp, dmg: hero.dmg, range: hero.range,
    attackSpeed: hero.attackSpeed, moveSpeed: hero.moveSpeed,
    size: 11, color: hero.color, accent: '#ffffff',
    // Heroes deal psionic (ignores armor), count as shielded themselves
    damageType: 'psionic', armorType: 'shielded',
  };
  const u: Unit = {
    id: s.nextUnitId++,
    archetype,
    side,
    commanderId: cmdr.id,
    x: base.x + (side === 'player' ? 30 : -30),
    y: base.y,
    hp: hero.hp,
    maxHp: hero.hp,
    lane: Math.floor(s.laneCount / 2),
    squadId: -1,
    targetId: null,
    cooldown: 0,
    targetX: s.pointXs[Math.floor(s.pointXs.length / 2)],
    targetY: s.laneYs[Math.floor(s.laneCount / 2)],
    isHero: true,
    heroAbility: hero,
    heroLevel: 1,
    heroXp: 0,
    abilityCooldowns: hero.abilities.map(() => 0),
    bob: 0,
    buffTimer: 0,
    anim: 'idle',
    animTime: 0,
    attackFlash: 0,
  };
  s.units.push(u);
  base.heroSpawned = true;
  base.heroId = hero.id;
  base.heroCooldown = 10;
  addVfx(s, {
    x: base.x, y: base.y,
    kind: 'text', life: 2, maxLife: 2,
    text: `${hero.name} has arrived`,
    color: hero.color,
  });
  if (side === 'player') {
    logEvent(s, 'hero', `${hero.name} summoned`);
  }
  return u;
}

// ============================================================
// Tick: main update
// ============================================================

export function tick(s: MatchState, dt: number) {
  if (s.phase !== 'playing') return;
  s.time += dt;
  if (s.time >= s.maxTime) {
    resolveTimeout(s);
    return;
  }

  updateEconomy(s, dt);
  updateProduction(s, dt);
  updateCapturePoints(s, dt);
  updateTurrets(s, dt);
  updatePylons(s, dt);
  updateJungleCamps(s, dt);
  updateRunes(s, dt);
  updateBatchABuffs(s, dt);
  updateUnits(s, dt);
  updateProjectiles(s, dt);
  updateDragon(s, dt);
  updateVfx(s, dt);
  updateEnemyAI(s, dt);
  checkEndConditions(s);

  // hero ability cooldown
  if (s.playerBase.heroCooldown > 0) s.playerBase.heroCooldown -= dt;
  if (s.enemyBase.heroCooldown > 0) s.enemyBase.heroCooldown -= dt;

  // Hero auto-respawn: if a hero was summoned but isn't on the field, tick a 60s timer
  updateHeroRespawn(s, s.playerBase, dt);
  updateHeroRespawn(s, s.enemyBase, dt);

  // Shake decay
  if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 40);
}

function updateHeroRespawn(s: MatchState, base: Base, dt: number) {
  if (!base.heroSpawned || !base.heroId) return;
  // Is the hero alive on the field?
  const alive = s.units.some(u => u.isHero && u.side === base.side && u.hp > 0);
  if (alive) {
    base.heroRespawnTimer = -1;
    return;
  }
  // Hero is dead — start or tick the respawn timer
  if (base.heroRespawnTimer < 0) {
    base.heroRespawnTimer = 25; // Fix 3 — 25s respawn (was 60s)
    addVfx(s, {
      x: base.x, y: base.y - 60,
      kind: 'text', life: 2.5, maxLife: 2.5,
      text: 'HERO DOWN', color: base.side === 'player' ? '#ff8040' : '#ffa040',
    });
  } else {
    base.heroRespawnTimer -= dt;
    if (base.heroRespawnTimer <= 0) {
      // Respawn!
      const cfg = getRace(base.side === 'player' ? s.playerRace : s.enemyRace);
      const hero = cfg.hero.find(h => h.id === base.heroId);
      if (hero) {
        spawnHero(s, base.side, hero);
        base.heroRespawnTimer = -1;
      }
    }
  }
}

// --- Economy: resources from base and points ---
// Includes rubber-band multiplier (+25% if your team lost a commander)
// and a hard cap so players can't stockpile infinitely.

function updateEconomy(s: MatchState, dt: number) {
  const pIncomeMult = 1 + 0.2 * s.playerBase.upgrades.income;
  const eIncomeMult = 1 + 0.2 * s.enemyBase.upgrades.income;

  // Rubber-band: if your team lost someone, alive members earn 25% more
  const playerTeamLost = s.commanders.some(c => c.side === 'player' && c.eliminated);
  const enemyTeamLost = s.commanders.some(c => c.side === 'enemy' && c.eliminated);
  const pMult = pIncomeMult * (playerTeamLost ? RUBBER_BAND_MULT : 1);
  const eMult = eIncomeMult * (enemyTeamLost ? RUBBER_BAND_MULT : 1);
  // Batch A — Jerome's YIELD CURVE freezes enemy gold income
  const pFreeze = s.playerEconFreeze > 0 ? 0 : 1;
  const eFreeze = s.enemyEconFreeze > 0 ? 0 : 1;

  s.playerResources += BASE_INCOME * pMult * pFreeze * dt;
  s.enemyResources  += BASE_INCOME * eMult * eFreeze * dt;

  for (const p of s.points) {
    if (p.owner === 'player') {
      s.playerResources += (POINT_INCOME + (p.hasOutpost ? OUTPOST_INCOME : 0)) * pMult * pFreeze * dt;
    } else if (p.owner === 'enemy') {
      s.enemyResources += (POINT_INCOME + (p.hasOutpost ? OUTPOST_INCOME : 0)) * eMult * eFreeze * dt;
    }
  }

  // Hard cap — forces you to spend, can't stockpile forever
  s.playerResources = Math.min(s.playerResources, RESOURCE_CAP);
  s.enemyResources = Math.min(s.enemyResources, RESOURCE_CAP);

  // Buff countdowns
  if (s.playerBuff.remaining > 0) {
    s.playerBuff.remaining -= dt;
    if (s.playerBuff.remaining <= 0) {
      s.playerBuff.remaining = 0;
      s.playerBuff.damageMult = 1;
    }
  }
  if (s.enemyBuff.remaining > 0) {
    s.enemyBuff.remaining -= dt;
    if (s.enemyBuff.remaining <= 0) {
      s.enemyBuff.remaining = 0;
      s.enemyBuff.damageMult = 1;
    }
  }

  // v2 Slice 6 — passive trickle of biomass + shard so every match has
  // some access to higher tiers even without jungle/dragon kills.
  s.playerBiomass = Math.min(BIOMASS_CAP, s.playerBiomass + BIOMASS_TRICKLE_PER_SEC * dt);
  s.playerShard   = Math.min(SHARD_CAP,   s.playerShard   + SHARD_TRICKLE_PER_SEC   * dt);
  s.enemyBiomass  = Math.min(BIOMASS_CAP, s.enemyBiomass  + BIOMASS_TRICKLE_PER_SEC * dt);
  s.enemyShard    = Math.min(SHARD_CAP,   s.enemyShard    + SHARD_TRICKLE_PER_SEC   * dt);
}

// --- Dragon: neutral pit objective ---
// Spawns at DRAGON_SPAWN_TIME, units can attack it (it has HP), the team that
// lands the killing blow gets a resource lump + damage buff for the team.
function updateDragon(s: MatchState, dt: number) {
  const d = s.dragon;
  if (!d.alive) {
    d.respawnTimer -= dt;
    if (d.respawnTimer <= 0) {
      d.alive = true;
      d.hp = d.maxHp;
      d.dmgByPlayer = 0;
      d.dmgByEnemy = 0;
      addVfx(s, {
        x: d.x, y: d.y - 40,
        kind: 'text', life: 3, maxLife: 3,
        text: '🐲 DRAGON SPAWNED',
        color: '#ffd040',
      });
      addVfx(s, {
        x: d.x, y: d.y,
        kind: 'blast', life: 1.5, maxLife: 1.5,
        color: '#ff8040',
      });
      s.shake = Math.max(s.shake, 8);
      logEvent(s, 'dragon', 'Dragon spawned · pit live');
    }
    return;
  }
  // Alive — check if dead from damage dealt
  if (d.hp <= 0) {
    d.alive = false;
    d.respawnTimer = 180; // 3-minute respawn
    const winner: Side = d.dmgByPlayer > d.dmgByEnemy ? 'player' : 'enemy';
    // Award resources + buff
    if (winner === 'player') {
      s.playerResources = Math.min(RESOURCE_CAP, s.playerResources + DRAGON_REWARD_RESOURCES);
      s.playerShard = Math.min(SHARD_CAP, s.playerShard + SHARD_DRAGON_REWARD);
      s.playerBuff = { damageMult: DRAGON_BUFF_DAMAGE_MULT, remaining: DRAGON_BUFF_DURATION };
    } else {
      s.enemyResources = Math.min(RESOURCE_CAP, s.enemyResources + DRAGON_REWARD_RESOURCES);
      s.enemyShard = Math.min(SHARD_CAP, s.enemyShard + SHARD_DRAGON_REWARD);
      s.enemyBuff = { damageMult: DRAGON_BUFF_DAMAGE_MULT, remaining: DRAGON_BUFF_DURATION };
    }
    addVfx(s, {
      x: d.x, y: d.y - 40,
      kind: 'text', life: 3, maxLife: 3,
      text: winner === 'player' ? `DRAGON SLAIN! +${DRAGON_REWARD_RESOURCES} gold · +${SHARD_DRAGON_REWARD} shards` : 'ENEMY TOOK DRAGON!',
      color: winner === 'player' ? '#3de0a0' : '#ff4560',
    });
    addVfx(s, { x: d.x, y: d.y, kind: 'blast', life: 2, maxLife: 2, color: '#ffd040' });
    s.shake = Math.max(s.shake, 14);
    logEvent(s, 'dragon', winner === 'player'
      ? 'Dragon slain — +400 res, +15% DMG for 90s'
      : 'Enemy took dragon — they buffed');
  }
}

// --- Squad production — each commander from their own personal base -------
// Every commander ticks their own productionTimer. Eliminated commanders
// (base destroyed) skip. Human uses nextPlayerLane, AI chooses strategically.

function updateProduction(s: MatchState, dt: number) {
  for (const cmdr of s.commanders) {
    if (cmdr.eliminated) continue;
    cmdr.base.productionTimer -= dt;
    if (cmdr.base.productionTimer > 0) continue;
    // Time to spawn
    const race = getRace(cmdr.race);
    const extra = cmdr.base.buildings.filter(b => b.kind === 'barracks').length - 1;
    const interval = race.squadProductionInterval / (1 + 0.3 * extra);
    // Pick lane
    let lane: LaneId;
    if (cmdr.isHuman) {
      lane = s.nextPlayerLane;
    } else if (cmdr.side === 'player') {
      lane = chooseAllyLane(s);
    } else {
      lane = chooseEnemyLane(s);
    }
    spawnSquadFromCommander(s, cmdr, lane);
    cmdr.base.productionTimer = interval;
  }
}

/** AI ally (player side, non-human) picks a lane strategically:
 *  - prefers lanes where enemy has more presence (to reinforce)
 *  - occasionally pushes into enemy weakness
 *  - mild randomness so allies don't all pile into the same lane */
function chooseAllyLane(s: MatchState): LaneId {
  // Count unit presence per lane (on ground)
  const playerPower: number[] = new Array(s.laneCount).fill(0);
  const enemyPower: number[] = new Array(s.laneCount).fill(0);
  for (const u of s.units) {
    if (u.hp <= 0) continue;
    if (u.side === 'player') playerPower[u.lane] += u.archetype.hp;
    else enemyPower[u.lane] += u.archetype.hp;
  }
  // Capture points owned tweaks the priority
  for (const p of s.points) {
    if (p.owner === 'enemy') enemyPower[p.lane] += 150;  // deny
    if (p.owner === 'player') playerPower[p.lane] += 100;
  }
  // Score each lane: reinforce where enemy is stronger, but don't abandon
  let bestLane = 0, bestScore = -Infinity;
  for (let i = 0; i < s.laneCount; i++) {
    const deficit = enemyPower[i] - playerPower[i];
    const score = deficit + (Math.random() * 80);  // some variance
    if (score > bestScore) { bestScore = score; bestLane = i; }
  }
  return bestLane;
}

// --- Capture points ------------------------------------------

function updateCapturePoints(s: MatchState, dt: number) {
  for (const p of s.points) {
    // Find units within radius
    let player = 0, enemy = 0;
    for (const u of s.units) {
      if (u.hp <= 0) continue;
      const d2 = dist2(u.x, u.y, p.x, p.y);
      if (d2 < 60 * 60) {
        if (u.side === 'player') player++;
        else enemy++;
      }
    }

    // Capture progress shifts toward dominant side, but is blocked when contested
    const net = player - enemy;
    if (net !== 0 && (player === 0 || enemy === 0)) {
      p.captureProgress += Math.sign(net) * CAPTURE_RATE * Math.min(3, Math.abs(net)) * dt;
    } else if (net !== 0) {
      // contested — partial pressure
      p.captureProgress += Math.sign(net) * CAPTURE_RATE * 0.2 * dt;
    }
    p.captureProgress = Math.max(-100, Math.min(100, p.captureProgress));

    // Ownership transitions
    const prevOwner = p.owner;
    if (p.captureProgress >= 100) p.owner = 'player';
    else if (p.captureProgress <= -100) p.owner = 'enemy';
    else if (p.captureProgress > -100 && p.captureProgress < 100 &&
             ((prevOwner === 'player' && p.captureProgress < 60) ||
              (prevOwner === 'enemy'  && p.captureProgress > -60))) {
      // decaying owner → contested / neutral
      // (we keep owner until opposing side fully captures to give "holding" feel)
    }

    if (prevOwner !== p.owner) {
      // Outpost is destroyed on flip
      const hadOutpost = p.hasOutpost;
      if (p.hasOutpost) {
        p.hasOutpost = false;
        p.outpostLevel = 0;
      }
      addVfx(s, {
        x: p.x, y: p.y,
        kind: 'capture', life: 1.0, maxLife: 1.0,
        color: p.owner === 'player' ? '#3de0a0' : '#ff4560',
      });
      // Emit event-log entry so the right-column feed updates
      const laneLabel = s.laneCount === 3
        ? (p.lane === 0 ? 'TOP' : p.lane === 1 ? 'MID' : 'BOT')
        : `L${p.lane + 1}`;
      const lanePoints = s.points.filter(pt => pt.lane === p.lane).sort((a, b) => a.x - b.x);
      const pointIdx = lanePoints.indexOf(p) + 1;
      const locLabel = `${laneLabel}-${pointIdx}`;
      if (p.owner === 'player') {
        logEvent(s, 'capture', `Captured ${locLabel}`);
      } else if (p.owner === 'enemy') {
        logEvent(s, 'lost', hadOutpost ? `${locLabel} outpost razed` : `Lost ${locLabel}`);
      }
    }
  }
}

// --- Turrets (v2 Slice 1) ----------------------------------
// Turrets are first-class map entities. Each turret:
//  - auto-fires projectiles at the nearest enemy unit in range
//  - takes damage from units in updateUnits (handled there)
//  - dies when hp <= 0 and is removed from the map
//  - point-turrets decay if the point flips ownership

// --- Pylons (v2 Slice 4) ----------------------------------
// --- Jungle Camps (v2 Slice 6) ----------------------------------
// Neutral camps that any side can kill for Biomass. Respawn after 60s.
function updateJungleCamps(s: MatchState, dt: number) {
  for (const jc of s.jungleCamps) {
    // If dead, tick respawn timer
    if (jc.hp <= 0) {
      // Safety: if timer was never set (e.g. external kill, debug), set it now
      if (jc.respawnTimer <= 0) jc.respawnTimer = JUNGLE_RESPAWN_SEC;
      jc.respawnTimer -= dt;
      if (jc.respawnTimer <= 0) {
        jc.hp = jc.maxHp;
        jc.killedBy = null;
        addVfx(s, {
          x: jc.x, y: jc.y - 20,
          kind: 'text', life: 1.5, maxLife: 1.5,
          text: 'CAMP SPAWNED', color: '#80d080',
        });
        addVfx(s, { x: jc.x, y: jc.y, kind: 'spark', life: 0.8, maxLife: 0.8, color: '#80ff80' });
      }
    }
  }
}

/** Find nearest jungle camp within range for a unit on side `mySide`. */
function findNearestJungleCamp(
  s: MatchState, x: number, y: number, range: number,
): JungleCamp | null {
  let best: JungleCamp | null = null;
  let bestD = range * range;
  for (const jc of s.jungleCamps) {
    if (jc.hp <= 0) continue;
    const d = dist2(x, y, jc.x, jc.y);
    if (d < bestD) { bestD = d; best = jc; }
  }
  return best;
}

// --- Batch A — buff rune shrines + team buff bookkeeping ---------

function updateRunes(s: MatchState, dt: number) {
  for (const r of s.runes) {
    if (!r.active) {
      r.cooldown -= dt;
      if (r.cooldown <= 0) {
        r.active = true;
        r.channelerSide = null;
        r.channelProgress = 0;
        addVfx(s, {
          x: r.x, y: r.y - 28, kind: 'text',
          life: 2.5, maxLife: 2.5,
          text: r.buffKind === 'atk' ? 'RUNE ACTIVE · +ATK' : 'RUNE ACTIVE · +ARMOR',
          color: r.buffKind === 'atk' ? '#ffd040' : '#60c0ff',
        });
        addVfx(s, { x: r.x, y: r.y, kind: 'spark', life: 1.2, maxLife: 1.2,
          color: r.buffKind === 'atk' ? '#ffd040' : '#60c0ff' });
      }
      continue;
    }
    let playerNearby = false;
    let enemyNearby = false;
    for (const u of s.units) {
      if (u.hp <= 0) continue;
      const dx = u.x - r.x, dy = u.y - r.y;
      if (dx * dx + dy * dy < 40 * 40) {
        if (u.side === 'player') playerNearby = true;
        else enemyNearby = true;
      }
    }

    if (playerNearby && enemyNearby) {
      // Contested — channel interrupted
      if (r.channelerSide !== null) {
        addVfx(s, { x: r.x, y: r.y - 20, kind: 'text',
          life: 1.0, maxLife: 1.0, text: 'CONTESTED', color: '#ff8080' });
      }
      r.channelerSide = null;
      r.channelProgress = 0;
    } else if (playerNearby) {
      if (r.channelerSide !== 'player') {
        r.channelerSide = 'player';
        r.channelProgress = 0;
      }
      r.channelProgress += dt;
    } else if (enemyNearby) {
      if (r.channelerSide !== 'enemy') {
        r.channelerSide = 'enemy';
        r.channelProgress = 0;
      }
      r.channelProgress += dt;
    } else {
      // No one present — channel resets slowly
      if (r.channelerSide !== null) {
        r.channelProgress = Math.max(0, r.channelProgress - dt * 0.5);
        if (r.channelProgress <= 0) r.channelerSide = null;
      }
    }

    // Channel complete?
    if (r.channelProgress >= RUNE_CHANNEL_SEC && r.channelerSide !== null) {
      const side = r.channelerSide;
      const buff = side === 'player' ? s.playerRuneBuff : s.enemyRuneBuff;
      if (r.buffKind === 'atk') {
        buff.atkBonus = Math.max(buff.atkBonus, RUNE_ATK_BONUS);
      } else {
        buff.armorBonus = Math.max(buff.armorBonus, RUNE_ARMOR_BONUS);
      }
      buff.remaining = RUNE_BUFF_DURATION_SEC;
      r.active = false;
      r.cooldown = RUNE_RESPAWN_SEC;
      r.channelerSide = null;
      r.channelProgress = 0;
      addVfx(s, { x: r.x, y: r.y - 30, kind: 'text',
        life: 2.5, maxLife: 2.5,
        text: side === 'player'
          ? `RUNE CLAIMED · +${r.buffKind.toUpperCase()} 60s`
          : `ENEMY RUNE · +${r.buffKind.toUpperCase()}`,
        color: side === 'player' ? '#3de0a0' : '#ff4a6b',
      });
      addVfx(s, { x: r.x, y: r.y, kind: 'blast', life: 1.0, maxLife: 1.0,
        color: side === 'player' ? '#3de0a0' : '#ff4a6b' });
      logEvent(s, side === 'player' ? 'capture' : 'lost',
        side === 'player' ? `Rune claimed (+${r.buffKind})` : `Enemy rune (+${r.buffKind})`);
      s.shake = Math.max(s.shake, 6);
    }
  }
}

function updateBatchABuffs(s: MatchState, dt: number) {
  // Rune buff countdowns
  if (s.playerRuneBuff.remaining > 0) {
    s.playerRuneBuff.remaining -= dt;
    if (s.playerRuneBuff.remaining <= 0) {
      s.playerRuneBuff.atkBonus = 0;
      s.playerRuneBuff.armorBonus = 0;
      s.playerRuneBuff.remaining = 0;
    }
  }
  if (s.enemyRuneBuff.remaining > 0) {
    s.enemyRuneBuff.remaining -= dt;
    if (s.enemyRuneBuff.remaining <= 0) {
      s.enemyRuneBuff.atkBonus = 0;
      s.enemyRuneBuff.armorBonus = 0;
      s.enemyRuneBuff.remaining = 0;
    }
  }
  // Econ freeze
  if (s.playerEconFreeze > 0) s.playerEconFreeze -= dt;
  if (s.enemyEconFreeze > 0) s.enemyEconFreeze -= dt;
  // Drop pod CDs
  if (s.playerDropPodCd > 0) s.playerDropPodCd -= dt;
  if (s.enemyDropPodCd > 0) s.enemyDropPodCd -= dt;
}

function updatePylons(s: MatchState, dt: number) {
  for (let i = s.pylons.length - 1; i >= 0; i--) {
    const py = s.pylons[i];
    if (py.hp <= 0) {
      addVfx(s, {
        x: py.x, y: py.y, kind: 'blast',
        life: 1.0, maxLife: 1.0, color: '#60c0ff',
      });
      for (let g = 0; g < 8; g++) {
        addVfx(s, {
          x: py.x, y: py.y, kind: 'gib',
          life: 1.5, maxLife: 1.5,
          vx: (Math.random() - 0.5) * 180,
          vy: -80 - Math.random() * 80,
          color: '#a0d0ff',
        });
      }
      s.shake = Math.max(s.shake, 8);
      // Fix 2 — start recharge timer on the pylon's owning commander.
      // After PYLON_RECHARGE_SEC they can redeploy.
      const owner = s.commanders.find(c =>
        c.side === py.side && c.race === 'protoss' && c.pylonPlaced);
      if (owner) {
        owner.pylonRecharge = PYLON_RECHARGE_SEC;
      }
      if (py.side === 'enemy') {
        logEvent(s, 'capture', 'Enemy pylon destroyed');
      } else {
        logEvent(s, 'lost', `Pylon destroyed · recharge ${PYLON_RECHARGE_SEC}s`);
      }
      s.pylons.splice(i, 1);
    }
  }
  // Tick recharge timers for protoss commanders
  for (const c of s.commanders) {
    if (c.race !== 'protoss' || !c.pylonPlaced) continue;
    if (c.pylonRecharge > 0) {
      c.pylonRecharge -= dt;
      if (c.pylonRecharge <= 0) {
        c.pylonRecharge = 0;
        c.pylonPlaced = false;  // can deploy again
        if (c.isHuman) {
          logEvent(s, 'tech', 'Pylon ready to redeploy');
          addVfx(s, {
            x: c.base.x, y: c.base.y - 40, kind: 'text',
            life: 2, maxLife: 2, text: 'PYLON READY', color: '#60c0ff',
          });
        }
      }
    }
  }
}

function updateTurrets(s: MatchState, dt: number) {
  // Kill any dead turrets, spawn explosion VFX, log the event
  for (let i = s.turrets.length - 1; i >= 0; i--) {
    const t = s.turrets[i];
    if (t.hp <= 0) {
      addVfx(s, {
        x: t.x, y: t.y, kind: 'blast',
        life: 0.8, maxLife: 0.8, color: '#ff8040',
      });
      for (let g = 0; g < 6; g++) {
        addVfx(s, {
          x: t.x, y: t.y, kind: 'gib', life: 1.2, maxLife: 1.2,
          vx: (Math.random() - 0.5) * 140, vy: -60 - Math.random() * 80,
          color: '#aaaaaa',
        });
      }
      s.shake = Math.max(s.shake, 5);
      const laneLabel = s.laneCount === 3
        ? (t.lane === 0 ? 'TOP' : t.lane === 1 ? 'MID' : 'BOT')
        : `L${t.lane + 1}`;
      if (t.side === 'enemy') {
        logEvent(s, 'capture', `Turret down · ${laneLabel}`);
      } else {
        logEvent(s, 'lost', `Our turret fell · ${laneLabel}`);
      }
      s.turrets.splice(i, 1);
      continue;
    }

    // Point-turret decay: if the anchored point no longer belongs to us, tick
    if (t.kind === 'point' && t.pointId >= 0) {
      const p = s.points.find(pt => pt.id === t.pointId);
      if (!p || (p.owner !== t.side && p.owner !== 'neutral')) {
        t.decayTimer += dt;
        if (t.decayTimer >= POINT_TURRET_DECAY_TIME) {
          t.hp = 0; // will be removed next tick
          continue;
        }
        // Visual decay hint — small smoke every ~0.6s
        if (Math.floor(t.decayTimer / 0.6) !== Math.floor((t.decayTimer - dt) / 0.6)) {
          addVfx(s, {
            x: t.x, y: t.y - 10, kind: 'smoke',
            life: 1.2, maxLife: 1.2, color: '#555555',
          });
        }
      } else {
        t.decayTimer = 0; // reset if we re-capture
      }
    }

    // Attack — find nearest enemy in range
    if (t.cooldown > 0) { t.cooldown -= dt; continue; }
    const enemySide: Side = t.side === 'player' ? 'enemy' : 'player';
    const target = findNearestEnemy(s, t.x, t.y, enemySide, t.range);
    if (target) {
      s.projectiles.push({
        id: s.nextVfxId++,
        x: t.x, y: t.y - 22,
        tx: target.x, ty: target.y,
        targetId: target.id,
        dmg: t.dmg,
        damageType: t.damageType,
        side: t.side,
        speed: 450,
        color: t.side === 'player' ? '#ffe070' : '#ff6080',
        life: 2,
      });
      t.cooldown = 1 / t.attackSpeed;
      addVfx(s, {
        x: t.x, y: t.y - 22, kind: 'muzzle',
        life: 0.12, maxLife: 0.12,
        color: t.side === 'player' ? '#fff8d0' : '#ffc0c8',
      });
    }
  }
}

function findNearestEnemy(
  s: MatchState, x: number, y: number, enemySide: Side, range: number,
): Unit | null {
  let best: Unit | null = null;
  let bestD = range * range;
  for (const u of s.units) {
    if (u.hp <= 0 || u.side !== enemySide) continue;
    const d = dist2(x, y, u.x, u.y);
    if (d < bestD) { bestD = d; best = u; }
  }
  return best;
}

/** Find the nearest enemy turret to (x,y) within range. Returns null if none. */
function findNearestEnemyTurret(
  s: MatchState, x: number, y: number, enemySide: Side, range: number,
): Turret | null {
  let best: Turret | null = null;
  let bestD = range * range;
  for (const t of s.turrets) {
    if (t.hp <= 0 || t.side !== enemySide) continue;
    const d = dist2(x, y, t.x, t.y);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

// --- Unit movement + combat ----------------------------------

function updateUnits(s: MatchState, dt: number) {
  // Build quick lookup for units by id for target validity
  const byId = new Map<number, Unit>();
  for (const u of s.units) byId.set(u.id, u);

  for (const u of s.units) {
    if (u.hp <= 0) continue;
    u.bob += dt * 8;
    u.animTime += dt;
    if (u.buffTimer > 0) u.buffTimer -= dt;
    else if (u.buffTimer < 0) u.buffTimer = Math.min(0, u.buffTimer + dt);
    if (u.attackFlash > 0) u.attackFlash -= dt;

    // v2 Slice 5 — hero XP & ability cooldowns
    if (u.isHero) {
      u.heroXp = (u.heroXp ?? 0) + dt;
      const newLevel = Math.min(6, 1 + Math.floor((u.heroXp ?? 0) / 30));
      if (newLevel !== (u.heroLevel ?? 1)) {
        const prev = u.heroLevel ?? 1;
        u.heroLevel = newLevel;
        // Level-up: +10% max HP & current HP, +10% dmg per level over base
        if (u.heroAbility && newLevel > prev) {
          const mult = 1 + 0.1 * (newLevel - 1);
          const baseHp = u.heroAbility.hp;
          u.maxHp = Math.round(baseHp * mult);
          u.hp = Math.min(u.maxHp, u.hp + baseHp * 0.1 * (newLevel - prev));
          addVfx(s, {
            x: u.x, y: u.y - 20, kind: 'text',
            life: 2, maxLife: 2,
            text: `LVL ${newLevel}`, color: '#ffd040',
          });
          addVfx(s, { x: u.x, y: u.y, kind: 'blast', life: 0.5, maxLife: 0.5, color: '#ffd040' });
          if (u.side === 'player') logEvent(s, 'hero', `Hero → LVL ${newLevel}`);
        }
      }
      if (u.abilityCooldowns) {
        for (let i = 0; i < u.abilityCooldowns.length; i++) {
          if (u.abilityCooldowns[i] > 0) u.abilityCooldowns[i] -= dt;
        }
      }
    }

    // NORMIES passive — Medkit Doctrine: 1% max HP/s regen when not in combat.
    // "In combat" = has a target in aggro range. We use u.targetId as the signal.
    const mySideRace = u.side === 'player' ? s.playerRace : s.enemyRace;
    if (mySideRace === 'terran' && !u.targetId && u.hp < u.maxHp && !u.isHero) {
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.01 * dt);
    }

    // APES Creep passive — regen on creep out-of-combat
    if (mySideRace === 'zerg' && !u.targetId && u.hp < u.maxHp && !u.isHero && onCreep(s, u)) {
      u.hp = Math.min(u.maxHp, u.hp + CREEP_REGEN_PER_SEC * dt);
    }

    // Default this tick: idle. Set to walk/attack below as appropriate.
    let newAnim: 'idle' | 'walk' | 'attack' = 'idle';

    // Refresh target if dead / out of range
    let target = u.targetId != null ? byId.get(u.targetId) ?? null : null;
    if (target && (target.hp <= 0 || dist2(u.x, u.y, target.x, target.y) > AGGRO_RANGE * AGGRO_RANGE * 1.2)) {
      target = null; u.targetId = null;
    }
    if (!target) {
      const enemy = findNearestEnemy(s, u.x, u.y, u.side === 'player' ? 'enemy' : 'player', AGGRO_RANGE);
      if (enemy) { target = enemy; u.targetId = enemy.id; }
    }

    // Attack dragon if it's alive and close enough
    if (s.dragon.alive && !target) {
      const dd2 = dist2(u.x, u.y, s.dragon.x, s.dragon.y);
      const dReach = u.archetype.range + DRAGON_RADIUS;
      if (dd2 < dReach * dReach) {
        newAnim = 'attack';
        u.cooldown -= dt;
        if (u.cooldown <= 0) {
          const atkUp = u.side === 'player' ? s.playerBase.upgrades.attack : s.enemyBase.upgrades.attack;
          // Dragon is 'massive' — siege shreds it, normal tickles
          const matrix = matrixMultiplier(u.archetype.damageType, 'massive');
          const dmg = u.archetype.dmg * (1 + 0.15 * atkUp) * matrix * (u.buffTimer > 0 ? 1.5 : 1) * (u.heroLevel ? 1 + 0.1 * (u.heroLevel - 1) : 1) * runeAtkMult(s, u.side);
          s.dragon.hp -= dmg;
          if (u.side === 'player') s.dragon.dmgByPlayer += dmg;
          else s.dragon.dmgByEnemy += dmg;
          u.cooldown = 1 / u.archetype.attackSpeed;
          u.attackFlash = 0.2;
          addVfx(s, {
            x: s.dragon.x + (Math.random() - 0.5) * 40,
            y: s.dragon.y + (Math.random() - 0.5) * 40,
            kind: 'hit', life: 0.3, maxLife: 0.3,
            color: '#ffd040',
          });
        }
        if (newAnim !== u.anim) { u.anim = newAnim; u.animTime = 0; }
        continue;
      }
    }

    // v2 Slice 4 — enemy pylons are valid targets (before turret logic)
    if (!target) {
      const enemySide = u.side === 'player' ? 'enemy' : 'player';
      let bestPylon: Pylon | null = null;
      let bestPyD = AGGRO_RANGE * AGGRO_RANGE;
      for (const py of s.pylons) {
        if (py.side !== enemySide || py.hp <= 0) continue;
        const dx = u.x - py.x, dy = u.y - py.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestPyD) { bestPyD = d2; bestPylon = py; }
      }
      if (bestPylon) {
        const pyReach = effectiveRange(s, u) + 22;
        if (bestPyD > pyReach * pyReach) {
          newAnim = 'walk';
          moveToward(u, bestPylon.x, bestPylon.y, dt, s);
        } else {
          newAnim = 'attack';
          u.cooldown -= dt;
          if (u.cooldown <= 0) {
            const atkUp = u.side === 'player' ? s.playerBase.upgrades.attack : s.enemyBase.upgrades.attack;
            // Pylons count as 'shielded' armor (Protoss tech)
            const matrix = matrixMultiplier(u.archetype.damageType, 'shielded');
            const dmg = u.archetype.dmg * (1 + 0.15 * atkUp) * matrix * (u.buffTimer > 0 ? 1.5 : 1) * (u.heroLevel ? 1 + 0.1 * (u.heroLevel - 1) : 1) * runeAtkMult(s, u.side);
            bestPylon.hp -= dmg;
            u.cooldown = 1 / u.archetype.attackSpeed;
            u.attackFlash = 0.15;
            addVfx(s, {
              x: bestPylon.x + (Math.random() - 0.5) * 16,
              y: bestPylon.y - 8 + (Math.random() - 0.5) * 16,
              kind: 'hit', life: 0.3, maxLife: 0.3,
              color: '#60c0ff',
            });
          }
        }
        if (newAnim !== u.anim) { u.anim = newAnim; u.animTime = 0; }
        continue;
      }
    }

    // v2 Slice 6 — engage neutral jungle camp if one is close (before turret).
    // Camps don't fight back in this version; just attackable for biomass.
    if (!target) {
      const camp = findNearestJungleCamp(s, u.x, u.y, AGGRO_RANGE * 0.6);
      if (camp) {
        const cReach = effectiveRange(s, u) + 16;
        const cd2 = dist2(u.x, u.y, camp.x, camp.y);
        if (cd2 > cReach * cReach) {
          newAnim = 'walk';
          moveToward(u, camp.x, camp.y, dt, s);
        } else {
          newAnim = 'attack';
          u.cooldown -= dt;
          if (u.cooldown <= 0) {
            const atkUp = u.side === 'player' ? s.playerBase.upgrades.attack : s.enemyBase.upgrades.attack;
            // Camps are 'heavy' — siege units farm them best
            const matrix = matrixMultiplier(u.archetype.damageType, 'heavy');
            const dmg = u.archetype.dmg * (1 + 0.15 * atkUp) * matrix;
            camp.hp -= dmg;
            u.cooldown = 1 / u.archetype.attackSpeed;
            u.attackFlash = 0.12;
            addVfx(s, {
              x: camp.x + (Math.random() - 0.5) * 20,
              y: camp.y + (Math.random() - 0.5) * 20,
              kind: 'hit', life: 0.3, maxLife: 0.3, color: '#80ff80',
            });
            if (camp.hp <= 0) {
              // Award biomass to the attacker's side
              camp.killedBy = u.side;
              camp.respawnTimer = JUNGLE_RESPAWN_SEC;
              if (u.side === 'player') {
                s.playerBiomass = Math.min(BIOMASS_CAP, s.playerBiomass + camp.biomassReward);
                logEvent(s, 'capture', `+${camp.biomassReward} biomass (camp)`);
              } else {
                s.enemyBiomass = Math.min(BIOMASS_CAP, s.enemyBiomass + camp.biomassReward);
                logEvent(s, 'lost', `Enemy farmed a camp (+${camp.biomassReward} bio)`);
              }
              addVfx(s, {
                x: camp.x, y: camp.y - 20,
                kind: 'text', life: 2, maxLife: 2,
                text: `+${camp.biomassReward} BIO`, color: '#80ff80',
              });
              for (let g = 0; g < 6; g++) {
                addVfx(s, { x: camp.x, y: camp.y, kind: 'gib',
                  life: 1.0, maxLife: 1.0, color: '#60d060',
                  vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 60 });
              }
            }
          }
        }
        if (newAnim !== u.anim) { u.anim = newAnim; u.animTime = 0; }
        continue;
      }
    }

    // Batch A — if unit is within seek-range of an active rune, slow-seek it
    // so channels actually complete. Radius 80 so units linger naturally.
    if (!target) {
      let nearestActiveRune: typeof s.runes[0] | null = null;
      let rbest = 80 * 80;
      for (const rn of s.runes) {
        if (!rn.active) continue;
        const dx = u.x - rn.x, dy = u.y - rn.y;
        const d2 = dx*dx + dy*dy;
        if (d2 < rbest) { rbest = d2; nearestActiveRune = rn; }
      }
      if (nearestActiveRune) {
        const dx = u.x - nearestActiveRune.x, dy = u.y - nearestActiveRune.y;
        if (dx*dx + dy*dy < 36 * 36) {
          // Standing on rune — stay put, channel progresses in updateRunes
          newAnim = 'idle';
          if (newAnim !== u.anim) { u.anim = newAnim; u.animTime = 0; }
          continue;
        } else {
          // Approach the rune
          newAnim = 'walk';
          moveToward(u, nearestActiveRune.x, nearestActiveRune.y, dt, s);
          if (newAnim !== u.anim) { u.anim = newAnim; u.animTime = 0; }
          continue;
        }
      }
    }

    // v2 Slice 1 — prefer a nearby enemy TURRET if no unit target.
    // Units will chew through turrets before reaching the base. This is
    // the "pushing feels like pushing" moment from the v2 bible.
    if (!target) {
      const enemyTurret = findNearestEnemyTurret(
        s, u.x, u.y, u.side === 'player' ? 'enemy' : 'player', AGGRO_RANGE,
      );
      if (enemyTurret) {
        const tReach = effectiveRange(s, u) + 18; // turret body radius
        const td2 = dist2(u.x, u.y, enemyTurret.x, enemyTurret.y);
        if (td2 > tReach * tReach) {
          newAnim = 'walk';
          moveToward(u, enemyTurret.x, enemyTurret.y, dt, s);
        } else {
          newAnim = 'attack';
          u.cooldown -= dt;
          if (u.cooldown <= 0) {
            const atkUp = u.side === 'player' ? s.playerBase.upgrades.attack : s.enemyBase.upgrades.attack;
            // Turret armor matters — siege units shred them, normal tickles
            const matrix = matrixMultiplier(u.archetype.damageType, enemyTurret.armorType);
            const dmg = u.archetype.dmg * (1 + 0.15 * atkUp) * matrix * (u.buffTimer > 0 ? 1.5 : 1) * (u.heroLevel ? 1 + 0.1 * (u.heroLevel - 1) : 1) * runeAtkMult(s, u.side);
            enemyTurret.hp -= dmg;
            u.cooldown = 1 / u.archetype.attackSpeed;
            u.attackFlash = 0.15;
            addVfx(s, {
              x: enemyTurret.x + (Math.random() - 0.5) * 16,
              y: enemyTurret.y - 8 + (Math.random() - 0.5) * 16,
              kind: 'hit', life: 0.3, maxLife: 0.3,
              color: '#ffa040',
            });
          }
        }
        if (newAnim !== u.anim) { u.anim = newAnim; u.animTime = 0; }
        continue;
      }
    }

    // Attack base if close enough — find the nearest ALIVE enemy-side base
    const enemyBase = findNearestAliveBase(s, u.side === 'player' ? 'enemy' : 'player', u.x, u.y);
    if (!enemyBase) {
      // All enemy bases destroyed — nothing to attack; just continue (end will trigger)
      if (newAnim !== u.anim) { u.anim = newAnim; u.animTime = 0; }
      continue;
    }
    const baseDist2 = dist2(u.x, u.y, enemyBase.x, enemyBase.y);
    const baseReach = effectiveRange(s, u) + 50;
    if (!target && baseDist2 < baseReach * baseReach) {
      // attack base
      newAnim = 'attack';
      u.cooldown -= dt;
      if (u.cooldown <= 0) {
        const atkMul = 1 + 0.15 * (u.side === 'player' ? s.playerBase.upgrades.attack : s.enemyBase.upgrades.attack);
        // Base is 'massive' — siege units break through, small arms don't
        const matrix = matrixMultiplier(u.archetype.damageType, 'massive');
        const dmg = u.archetype.dmg * atkMul * matrix * (u.buffTimer > 0 ? 1.5 : 1);
        enemyBase.hp -= dmg;
        u.cooldown = 1 / u.archetype.attackSpeed;
        u.attackFlash = 0.15;
        s.shake = Math.max(s.shake, 2);
        addVfx(s, {
          x: enemyBase.x + (Math.random() - 0.5) * 40,
          y: enemyBase.y + (Math.random() - 0.5) * 40,
          kind: 'hit', life: 0.3, maxLife: 0.3,
          color: '#ff4040',
        });
      }
      if (newAnim !== u.anim) { u.anim = newAnim; u.animTime = 0; }
      continue;
    }

    if (target) {
      const d2 = dist2(u.x, u.y, target.x, target.y);
      const r = effectiveRange(s, u);
      if (d2 > r * r) {
        // Move toward target, stop before entering other units too much
        newAnim = 'walk';
        moveToward(u, target.x, target.y, dt, s);
      } else {
        // In range → attack
        newAnim = 'attack';
        u.cooldown -= dt;
        if (u.cooldown <= 0) {
          const atkUp = u.side === 'player' ? s.playerBase.upgrades.attack : s.enemyBase.upgrades.attack;
          const armorUp = target.side === 'player' ? s.playerBase.upgrades.armor : s.enemyBase.upgrades.armor;
          let dmg = u.archetype.dmg * (1 + 0.15 * atkUp) * (1 - 0.1 * armorUp);
          dmg = Math.max(1, dmg) * (u.buffTimer > 0 ? 1.5 : 1);
          // v2 Slice 5 — hero level scaling
          if (u.heroLevel) dmg *= 1 + 0.1 * (u.heroLevel - 1);

          // v2 Slice 2 — damage type vs armor type matrix
          dmg *= matrixMultiplier(u.archetype.damageType, target.archetype.armorType);

          // rock-paper-scissors modifier (role-based flanking)
          dmg *= roleMultiplier(u.archetype.role, target.archetype.role);

          // Dragon team buff (from slaying dragon)
          dmg *= u.side === 'player' ? s.playerBuff.damageMult : s.enemyBuff.damageMult;

          // OGs (Protoss) Khala Link: +15% damage if their hero is alive
          const myRace = u.side === 'player' ? s.playerRace : s.enemyRace;
          if (myRace === 'protoss') {
            const heroAlive = s.units.some(h =>
              h.isHero && h.side === u.side && h.hp > 0);
            if (heroAlive) dmg *= 1.15;
          }

          // v2 Slice 4 — Shield Wall on defender reduces incoming damage
          dmg *= incomingDamageMult(s, target);
          // Batch A — rune armor buff
          dmg *= runeArmorMult(s, target.side);

          target.hp -= dmg;
          u.cooldown = (1 / u.archetype.attackSpeed) * (u.buffTimer > 0 ? 0.75 : 1);
          u.attackFlash = 0.2;

          // Muzzle flash VFX at unit's gun position (for ranged)
          if (u.archetype.role !== 'melee') {
            const dx = target.x - u.x;
            const dy = target.y - u.y;
            const len = Math.max(1, Math.hypot(dx, dy));
            const mx = u.x + (dx / len) * (u.archetype.size + 8);
            const my = u.y + (dy / len) * (u.archetype.size + 4) - 2;
            addVfx(s, {
              x: mx, y: my,
              kind: 'muzzle', life: 0.1, maxLife: 0.1,
              color: u.side === 'player' ? '#ffeb40' : '#ff6040',
            });
          }

          addVfx(s, {
            x: target.x + (Math.random() - 0.5) * 4,
            y: target.y - 6,
            kind: 'hit', life: 0.25, maxLife: 0.25,
            color: u.side === 'player' ? '#ffcc40' : '#ff4060',
          });

          if (target.hp <= 0) {
            // Multi-part death burst
            addVfx(s, {
              x: target.x, y: target.y,
              kind: 'spark', life: 0.5, maxLife: 0.5,
              color: target.archetype.accent,
            });
            for (let i = 0; i < 5; i++) {
              addVfx(s, {
                x: target.x + (Math.random() - 0.5) * 8,
                y: target.y + (Math.random() - 0.5) * 8,
                kind: 'gib', life: 0.5 + Math.random() * 0.3,
                maxLife: 0.8,
                color: target.archetype.color,
                vx: (Math.random() - 0.5) * 40,
                vy: -20 - Math.random() * 30,
              });
            }
          }
        }
      }
    } else {
      // No target → march down lane. Gate progression on capture:
      // units stop at the NEXT uncaptured point on their lane until it's
      // owned by their side. Once a point is ours, they advance to the next.
      newAnim = 'walk';
      const squad = s.squads.find(sq => sq.id === u.squadId);
      let orderedLane = squad ? squad.orderedLane : u.lane;
      const mySide = u.side;
      const enemySide: Side = mySide === 'player' ? 'enemy' : 'player';

      // ==== AUTO-REROUTE ====
      // If there's no alive enemy base on our ordered lane AND we've already
      // cleared all capture points on it, switch to a lane that still has an
      // alive enemy base. Rewrite the squad's orderedLane so the whole squad
      // migrates together.
      const enemyBasesByLane = new Map<number, Base>();
      for (const c of s.commanders) {
        if (c.side === enemySide && !c.eliminated) {
          // Index by which lane the base sits on (closest laneY)
          let bestLane = 0, bestDy = Infinity;
          for (let i = 0; i < s.laneCount; i++) {
            const dy = Math.abs(c.base.y - s.laneYs[i]);
            if (dy < bestDy) { bestDy = dy; bestLane = i; }
          }
          enemyBasesByLane.set(bestLane, c.base);
        }
      }

      const laneHasAliveBase = enemyBasesByLane.has(orderedLane);
      const myLanePointsCleared = s.points
        .filter(p => p.lane === orderedLane)
        .every(p => p.owner === mySide);

      if (!laneHasAliveBase && myLanePointsCleared && enemyBasesByLane.size > 0) {
        // Pick the lane with an alive base that's closest to us
        let bestLane = orderedLane;
        let bestD = Infinity;
        for (const [laneId, base] of enemyBasesByLane) {
          const d = Math.abs(s.laneYs[laneId] - u.y);
          if (d < bestD) { bestD = d; bestLane = laneId; }
        }
        orderedLane = bestLane;
        if (squad) squad.orderedLane = bestLane;
      }

      const myLaneY = s.laneYs[orderedLane];

      // Pick target base — nearest alive one (used when on enemy side of map)
      const targetBase = findNearestAliveBase(s, enemySide, u.x, u.y);
      if (!targetBase) {
        if (newAnim !== u.anim) { u.anim = newAnim; u.animTime = 0; }
        continue;
      }

      // Find capture points on our (possibly rerouted) lane
      const pointsOnLane = s.points
        .filter(p => p.lane === orderedLane)
        .sort((a, b) => mySide === 'player' ? a.x - b.x : b.x - a.x);

      const gatePoint = pointsOnLane.find(p => {
        if (p.owner === mySide) return false;
        return mySide === 'player' ? p.x > u.x - 30 : p.x < u.x + 30;
      });

      // ==== FLANKING ====
      // If our current gate point is heavily contested (lots of enemy units),
      // check if a neighboring lane has an easier path at the same x-progress.
      // Hero units don't flank — they stick to their assigned lane.
      if (gatePoint && !u.isHero && s.laneCount > 1 && s.corridorXs && s.corridorXs.length > 0) {
        // Are we near a corridor? (within 80px)
        const nearCorridor = s.corridorXs.some(cx => Math.abs(u.x - cx) < 80);
        if (nearCorridor) {
          // Count enemies within 120px of our current gate
          let myGateEnemies = 0;
          for (const e of s.units) {
            if (e.side !== mySide && e.hp > 0 &&
                dist2(e.x, e.y, gatePoint.x, gatePoint.y) < 120 * 120) myGateEnemies++;
          }
          if (myGateEnemies >= 4) {
            // Heavy contest — try adjacent lanes for an easier gate
            const neighbors = [orderedLane - 1, orderedLane + 1].filter(n =>
              n >= 0 && n < s.laneCount);
            let bestLane = orderedLane;
            let bestScore = myGateEnemies;
            for (const nl of neighbors) {
              const nGate = s.points
                .filter(p => p.lane === nl)
                .sort((a, b) => mySide === 'player' ? a.x - b.x : b.x - a.x)
                .find(p => p.owner !== mySide &&
                  (mySide === 'player' ? p.x > u.x - 30 : p.x < u.x + 30));
              if (!nGate) {
                // no gate = all clear on that lane, flank!
                bestLane = nl; bestScore = -1; break;
              }
              let cnt = 0;
              for (const e of s.units) {
                if (e.side !== mySide && e.hp > 0 &&
                    dist2(e.x, e.y, nGate.x, nGate.y) < 120 * 120) cnt++;
              }
              if (cnt < bestScore - 1) { bestScore = cnt; bestLane = nl; }
            }
            if (bestLane !== orderedLane) {
              orderedLane = bestLane;
              if (squad) squad.orderedLane = bestLane;
            }
          }
        }
      }

      // Re-fetch after potential flank
      const finalLaneY = s.laneYs[orderedLane];
      const finalPointsOnLane = s.points
        .filter(p => p.lane === orderedLane)
        .sort((a, b) => mySide === 'player' ? a.x - b.x : b.x - a.x);
      const finalGatePoint = finalPointsOnLane.find(p => {
        if (p.owner === mySide) return false;
        return mySide === 'player' ? p.x > u.x - 30 : p.x < u.x + 30;
      });

      // Batch B — apply per-squad stance
      const squadStance = squad?.stance ?? 'aggressive';

      // Lane transition first
      if (Math.abs(u.y - myLaneY) > 10) {
        moveToward(u, u.x + (mySide === 'player' ? 40 : -40), finalLaneY, dt, s);
      } else if (squadStance === 'hold') {
        // HOLD: stop at the last friendly point (don't push further).
        // If there's no friendly point on this lane yet, behave like aggressive
        // up to the gate, but don't push past it.
        const friendlyPoints = finalPointsOnLane.filter(p => p.owner === mySide);
        let holdPoint: CapturePoint | null = null;
        if (friendlyPoints.length > 0) {
          // Hold at the frontmost friendly point
          holdPoint = mySide === 'player'
            ? friendlyPoints[friendlyPoints.length - 1]
            : friendlyPoints[0];
        }
        if (holdPoint) {
          const dx = holdPoint.x - u.x;
          if (Math.abs(dx) < 40) {
            // Stay near the hold point, idle
            newAnim = 'idle';
            moveToward(u,
              holdPoint.x + Math.sin(u.bob * 1.5) * 30,
              holdPoint.y + Math.cos(u.bob * 1.2) * 20,
              dt, s);
          } else {
            moveToward(u, holdPoint.x, finalLaneY + Math.sin(u.bob) * 1.5, dt, s);
          }
          u.lane = orderedLane;
        } else if (finalGatePoint) {
          // No friendly point yet — push to gate but stop there
          const dx = finalGatePoint.x - u.x;
          const distX = Math.abs(dx);
          if (distX < 55) {
            newAnim = 'idle';
            moveToward(u, finalGatePoint.x + Math.sin(u.bob * 2) * 20,
                          finalGatePoint.y + Math.cos(u.bob * 2) * 20, dt, s);
          } else {
            moveToward(u, finalGatePoint.x, finalLaneY + Math.sin(u.bob) * 1.5, dt, s);
          }
          u.lane = orderedLane;
        } else {
          // No gate, no friendly point — idle in lane
          newAnim = 'idle';
        }
      } else if (squadStance === 'patrol') {
        // PATROL: walk back and forth along friendly points in this lane.
        // If no friendly points yet, patrol between own base and first point.
        const friendlyPoints = finalPointsOnLane.filter(p => p.owner === mySide);
        let leftX: number, rightX: number;
        if (friendlyPoints.length >= 2) {
          leftX = Math.min(...friendlyPoints.map(p => p.x));
          rightX = Math.max(...friendlyPoints.map(p => p.x));
        } else if (friendlyPoints.length === 1) {
          // Patrol between base and the one friendly point
          const ownBase = s.commanders.find(c => c.side === mySide && !c.eliminated)?.base;
          leftX = ownBase ? Math.min(ownBase.x, friendlyPoints[0].x) : friendlyPoints[0].x - 200;
          rightX = ownBase ? Math.max(ownBase.x, friendlyPoints[0].x) : friendlyPoints[0].x + 200;
        } else {
          // Fallback: patrol near base
          const ownBase = s.commanders.find(c => c.side === mySide && !c.eliminated)?.base;
          if (ownBase) { leftX = ownBase.x - 100; rightX = ownBase.x + 300; }
          else { leftX = u.x - 200; rightX = u.x + 200; }
        }
        if (squad) {
          if (u.x >= rightX - 20) squad.patrolDir = -1;
          else if (u.x <= leftX + 20) squad.patrolDir = 1;
        }
        const patrolTarget = squad?.patrolDir === 1 ? rightX : leftX;
        moveToward(u, patrolTarget, finalLaneY + Math.sin(u.bob) * 1.5, dt, s);
        u.lane = orderedLane;
      } else if (finalGatePoint) {
        // AGGRESSIVE — original behavior
        const dx = finalGatePoint.x - u.x;
        const distX = Math.abs(dx);
        if (distX < 55) {
          newAnim = 'idle';
          moveToward(u, finalGatePoint.x + (Math.sin(u.bob * 2) * 20),
                        finalGatePoint.y + (Math.cos(u.bob * 2) * 20), dt, s);
        } else {
          moveToward(u, finalGatePoint.x, finalLaneY + (Math.sin(u.bob) * 1.5), dt, s);
        }
        u.lane = orderedLane;
      } else {
        // All points on our (effective) lane are ours — march to nearest alive enemy base
        moveToward(u, targetBase.x, targetBase.y + (Math.sin(u.bob) * 1.5), dt, s);
      }
    }

    if (newAnim !== u.anim) { u.anim = newAnim; u.animTime = 0; }
  }

  // APES passive — Hive Mind: 15% chance that when a zerg unit dies, a free
  // Zergling spawns in its place to keep the swarm going.
  const hiveReplacements: Unit[] = [];
  for (const u of s.units) {
    if (u.hp > 0) continue;
    if (u.isHero) continue;
    const race = u.side === 'player' ? s.playerRace : s.enemyRace;
    if (race !== 'zerg') continue;
    if (Math.random() > 0.15) continue;
    const cfg = getRace('zerg');
    const zergling = cfg.unitPool[0]; // first is always the baseline melee
    hiveReplacements.push({
      id: s.nextUnitId++,
      archetype: zergling,
      side: u.side,
      commanderId: u.commanderId,
      x: u.x, y: u.y,
      hp: zergling.hp, maxHp: zergling.hp,
      lane: u.lane,
      squadId: u.squadId,
      targetId: null,
      cooldown: 0,
      targetX: u.targetX, targetY: u.targetY,
      bob: Math.random() * Math.PI * 2,
      buffTimer: 0,
      anim: 'walk',
      animTime: 0,
      attackFlash: 0,
    });
    addVfx(s, {
      x: u.x, y: u.y, kind: 'spark', life: 0.4, maxLife: 0.4,
      color: '#a858b0',
    });
  }

  // Cleanup dead
  s.units = s.units.filter(u => u.hp > 0);
  // Add hive replacements
  if (hiveReplacements.length > 0) {
    s.units.push(...hiveReplacements);
    // Register them in the squads they replaced
    for (const r of hiveReplacements) {
      const sq = s.squads.find(q => q.id === r.squadId);
      if (sq) sq.unitIds.push(r.id);
    }
  }

  // Cleanup empty squads
  for (const sq of s.squads) {
    sq.unitIds = sq.unitIds.filter(id => byId.has(id) && (byId.get(id)!.hp > 0));
  }
  s.squads = s.squads.filter(sq => sq.unitIds.length > 0);
}

// v2 Slice 2 — damage type vs armor type matrix lookup.
// Returns multiplier 0.6..1.5 per DAMAGE_MATRIX in constants.
// Batch A — rune buff helpers
function runeAtkMult(s: MatchState, side: Side): number {
  const b = side === 'player' ? s.playerRuneBuff : s.enemyRuneBuff;
  return 1 + (b.remaining > 0 ? b.atkBonus : 0);
}
function runeArmorMult(s: MatchState, side: Side): number {
  const b = side === 'player' ? s.playerRuneBuff : s.enemyRuneBuff;
  return 1 - (b.remaining > 0 ? b.armorBonus : 0);
}

function matrixMultiplier(dmgType: DamageType, armor: ArmorType): number {
  return DAMAGE_MATRIX[dmgType]?.[armor] ?? 1;
}

function roleMultiplier(atk: UnitArchetype['role'], def: UnitArchetype['role']): number {
  // Rock-paper-scissors circle with 6 roles:
  //   melee > ranged > anti_armor > melee           (infantry triangle)
  //   tank > melee (crushes), anti_armor > tank     (anti-armor still counters)
  //   air beats ground (1.3x vs non-air ground melee/tank),
  //   anti_air > air (1.8x), air < anti_air (implicit 0.6x by symmetry)
  //   ranged vs air = weak (0.7x, ranged fires bullets not missiles)
  if (atk === def) return 1;

  // Air interactions
  if (atk === 'air') {
    if (def === 'anti_air') return 0.5;
    if (def === 'ranged') return 1.3;
    if (def === 'melee' || def === 'tank') return 1.3;
    return 1.0;
  }
  if (def === 'air') {
    if (atk === 'anti_air') return 1.8;
    if (atk === 'ranged') return 0.7;
    return 0.5; // melee/tank/anti_armor can't really hit air
  }

  // Tank interactions (ground only)
  if (atk === 'tank' && def === 'melee') return 1.5;
  if (atk === 'melee' && def === 'tank') return 0.6;
  if (atk === 'anti_armor' && def === 'tank') return 1.5;
  if (atk === 'tank' && def === 'anti_armor') return 0.6;

  // Classic infantry triangle
  if (atk === 'melee' && def === 'ranged') return 1.5;
  if (atk === 'ranged' && def === 'anti_armor') return 1.5;
  if (atk === 'anti_armor' && def === 'melee') return 1.5;

  return 0.85; // fallback
}

/** Find the nearest alive base on a given side. Bases from eliminated
 *  commanders are skipped. Returns null if all are destroyed. */
function findNearestAliveBase(s: MatchState, side: Side, fromX: number, fromY: number): Base | null {
  let best: Base | null = null;
  let bestD2 = Infinity;
  for (const c of s.commanders) {
    if (c.side !== side) continue;
    if (c.eliminated) continue;
    const d2 = dist2(fromX, fromY, c.base.x, c.base.y);
    if (d2 < bestD2) { bestD2 = d2; best = c.base; }
  }
  return best;
}

// v2 Slice 4 — Racial passive helpers
// ----------------------------------------------------------------

/** Find the commander that owns this unit (by commanderId). */
function findCommander(s: MatchState, u: Unit): Commander | null {
  return s.commanders.find(c => c.id === u.commanderId) ?? null;
}

/** Is this unit inside an active creep aura? Only ape-race commanders radiate.
 *  Dead/eliminated commanders don't. Hero units are exempt. */
function onCreep(s: MatchState, u: Unit): boolean {
  if (u.isHero) return false;
  if (u.side === 'player' && s.playerRace !== 'zerg') return false;
  if (u.side === 'enemy' && s.enemyRace !== 'zerg') return false;
  for (const c of s.commanders) {
    if (c.side !== u.side || c.eliminated) continue;
    if (c.race !== 'zerg') continue;
    const dx = u.x - c.base.x, dy = u.y - c.base.y;
    if (dx * dx + dy * dy < CREEP_AURA_RADIUS * CREEP_AURA_RADIUS) return true;
  }
  return false;
}

/** Normies Shield Wall stance: inherits from owning commander. Heroes ignore. */
function inShieldWall(s: MatchState, u: Unit): boolean {
  if (u.isHero) return false;
  const c = findCommander(s, u);
  return c?.stance === 'shield_wall' && c.race === 'terran';
}

/** Effective move speed with all passives/buffs applied. */
function effectiveMoveSpeed(s: MatchState, u: Unit): number {
  const speedUp = u.side === 'player' ? s.playerBase.upgrades.speed : s.enemyBase.upgrades.speed;
  let mult = (1 + 0.1 * speedUp) * (u.buffTimer > 0 ? 1.5 : 1);
  // v2 Slice 5 — slow encoded as negative buffTimer
  if (u.buffTimer < 0) mult *= 0.5;
  if (inShieldWall(s, u)) mult *= SHIELD_WALL_SPEED_MULT;
  if (onCreep(s, u)) mult *= CREEP_SPEED_MULT;
  return u.archetype.moveSpeed * mult;
}

/** Effective attack range considering Shield Wall bonus. */
function effectiveRange(s: MatchState, u: Unit): number {
  return u.archetype.range * (inShieldWall(s, u) ? SHIELD_WALL_RANGE_BONUS : 1);
}

/** Incoming-damage multiplier (for the defender). Shield Wall reduces it. */
function incomingDamageMult(s: MatchState, u: Unit): number {
  return inShieldWall(s, u) ? (1 - SHIELD_WALL_ARMOR_BONUS) : 1;
}

function moveToward(u: Unit, tx: number, ty: number, dt: number, s: MatchState) {
  const dx = tx - u.x; const dy = ty - u.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.5) return;
  const speed = effectiveMoveSpeed(s, u);
  const step = Math.min(d, speed * dt);
  u.x += (dx / d) * step;
  u.y += (dy / d) * step;

  // keep in bounds
  u.x = Math.max(20, Math.min(ARENA_W - 20, u.x));
  u.y = Math.max(40, Math.min(ARENA_H - 40, u.y));
}

// --- Projectiles ---------------------------------------------

function updateProjectiles(s: MatchState, dt: number) {
  for (const p of s.projectiles) {
    // track target if alive, else fly to last pos
    const target = p.targetId != null ? s.units.find(u => u.id === p.targetId) : null;
    if (target && target.hp > 0) { p.tx = target.x; p.ty = target.y; }

    const dx = p.tx - p.x; const dy = p.ty - p.y;
    const d = Math.hypot(dx, dy);
    const step = Math.min(d, p.speed * dt);
    p.x += (dx / d) * step;
    p.y += (dy / d) * step;
    p.life -= dt;

    if (d < 6 || p.life <= 0) {
      if (target && target.hp > 0) {
        const matrix = matrixMultiplier(p.damageType, target.archetype.armorType);
        // v2 Slice 4 — Shield Wall also applies against projectile hits
        target.hp -= p.dmg * matrix * incomingDamageMult(s, target) * runeArmorMult(s, target.side);
        addVfx(s, { x: p.x, y: p.y, kind: 'hit', life: 0.3, maxLife: 0.3, color: p.color });
      }
      p.life = 0;
    }
  }
  s.projectiles = s.projectiles.filter(p => p.life > 0);
}

function updateVfx(s: MatchState, dt: number) {
  for (const v of s.vfx) {
    v.life -= dt;
    if (v.kind === 'gib') {
      if (v.vx != null) v.x += v.vx * dt;
      if (v.vy != null) { v.y += v.vy * dt; v.vy += 120 * dt; } // gravity
    } else if (v.kind === 'smoke') {
      if (v.vy != null) v.y += v.vy * dt;
    }
  }
  s.vfx = s.vfx.filter(v => v.life > 0);

  // Spawn ambient smoke at a damaged base
  for (const base of [s.playerBase, s.enemyBase]) {
    const dmgRatio = 1 - base.hp / base.maxHp;
    if (dmgRatio > 0.3 && Math.random() < dmgRatio * 0.6 * dt * 6) {
      s.vfx.push({
        id: s.nextVfxId++,
        x: base.x + (Math.random() - 0.5) * 50,
        y: base.y - 30 + (Math.random() - 0.5) * 20,
        kind: 'smoke',
        life: 1.5 + Math.random(),
        maxLife: 2.5,
        color: '#444',
        vy: -15 - Math.random() * 10,
      });
    }
  }
}

// ============================================================
// Enemy AI
// ============================================================

function chooseEnemyLane(s: MatchState): LaneId {
  // Simple heuristic: pick lane where we have the least power.
  const power: number[] = new Array(s.laneCount).fill(0);
  const enemyPower: number[] = new Array(s.laneCount).fill(0);
  for (const u of s.units) {
    if (u.hp <= 0) continue;
    if (u.side === 'enemy') power[u.lane] += u.archetype.hp;
    else enemyPower[u.lane] += u.archetype.hp;
  }
  // capture-point bias: if a lane has more player-owned points, reinforce
  for (const p of s.points) {
    if (p.owner === 'player') enemyPower[p.lane] += 150;
    if (p.owner === 'enemy')  power[p.lane] += 100;
  }
  let bestLane: LaneId = Math.floor(s.laneCount / 2);
  let bestScore = -Infinity;
  for (let i = 0; i < s.laneCount; i++) {
    const score = enemyPower[i] - power[i] + (Math.random() * 60);
    if (score > bestScore) { bestScore = score; bestLane = i; }
  }
  return bestLane;
}

function updateEnemyAI(s: MatchState, _dt: number) {
  // Each enemy commander can tier-upgrade when they have the budget.
  // Tier 1→2 at ~45s, Tier 2→3 at ~150s, if resources allow.
  for (const c of s.commanders) {
    if (c.side !== 'enemy' || c.eliminated) continue;
    if (c.tier === 1 && s.time > 45 && s.enemyResources >= 280) {
      c.tier = 2;
      s.enemyResources -= 280;
      c.base.buildings.push({ id: `et2_${c.id}`, kind: 'factory', name: 'War Factory' });
      addVfx(s, { x: c.base.x, y: c.base.y - 40, kind: 'text', life: 1.5, maxLife: 1.5,
        text: 'ARMOR', color: '#ff8080' });
    } else if (c.tier === 2 && s.time > 150 && s.enemyResources >= 450) {
      c.tier = 3;
      s.enemyResources -= 450;
      c.base.buildings.push({ id: `et3_${c.id}`, kind: 'starport', name: 'Air Hangar' });
      addVfx(s, { x: c.base.x, y: c.base.y - 40, kind: 'text', life: 1.5, maxLife: 1.5,
        text: 'AIR', color: '#ff8080' });
    }
  }

  // Build outposts on captured points if affordable
  for (const p of s.points) {
    if (p.owner !== 'enemy') continue;
    if (!p.hasOutpost && s.enemyResources >= 80) {
      p.hasOutpost = true; p.outpostLevel = 1;
      s.enemyResources -= 80;
      addVfx(s, { x: p.x, y: p.y - 20, kind: 'text', life: 1.2, maxLife: 1.2,
        text: 'Outpost', color: '#ff8080' });
    }
    // v2: plant a first-class enemy turret on the point after 60s if they have one
    const alreadyHasTurret = s.turrets.some(t => t.pointId === p.id);
    if (!alreadyHasTurret && s.time > 60 && s.enemyResources >= POINT_TURRET_COST) {
      s.enemyResources -= POINT_TURRET_COST;
      const enemyCmdr = s.commanders.find(c => c.side === 'enemy' && c.lane === p.lane && !c.eliminated)
        ?? s.commanders.find(c => c.side === 'enemy' && !c.eliminated);
      s.turrets.push({
        id: s.nextTurretId++,
        side: 'enemy', kind: 'point',
        race: enemyCmdr?.race ?? s.enemyRace,
        x: p.x, y: p.y, lane: p.lane,
        hp: POINT_TURRET_HP, maxHp: POINT_TURRET_HP,
        range: POINT_TURRET_RANGE, dmg: POINT_TURRET_DMG,
        attackSpeed: POINT_TURRET_ATTACK_SPEED,
        cooldown: 0, pointId: p.id, decayTimer: 0,
        armorType: "shielded", damageType: "normal",
      });
      addVfx(s, { x: p.x, y: p.y - 20, kind: 'text', life: 1.2, maxLife: 1.2,
        text: 'TURRET', color: '#ff8080' });
    }
  }

  // Build extra barracks
  if (s.time > 45 && s.enemyBase.buildings.filter(b => b.kind === 'barracks').length < 2 && s.enemyResources >= 180) {
    s.enemyBase.buildings.push({ id: 'ebar2', kind: 'barracks', name: 'Barracks' });
    s.enemyResources -= 180;
  }
  if (s.time > 150 && s.enemyBase.buildings.filter(b => b.kind === 'barracks').length < 3 && s.enemyResources >= 180) {
    s.enemyBase.buildings.push({ id: 'ebar3', kind: 'barracks', name: 'Barracks' });
    s.enemyResources -= 180;
  }

  // Upgrades
  const eu = s.enemyBase.upgrades;
  const upgradeCosts = [120, 200, 320];
  const tryUpgrade = (key: keyof typeof eu) => {
    const tier = eu[key];
    if (tier < 3 && s.enemyResources >= upgradeCosts[tier]) {
      eu[key] = tier + 1;
      s.enemyResources -= upgradeCosts[tier];
    }
  };
  if (s.time > 60) tryUpgrade('attack');
  if (s.time > 120) tryUpgrade('armor');
  if (s.time > 180) tryUpgrade('income');
  if (s.time > 240) tryUpgrade('speed');

  // Hero altar + hero spawn
  if (s.time > 90 && !s.enemyBase.heroSpawned && s.enemyResources >= 250) {
    const cfg = getRace(s.enemyRace);
    const hero = cfg.hero[Math.floor(Math.random() * cfg.hero.length)];
    s.enemyResources -= 250;
    spawnHero(s, 'enemy', hero);
  }

  // Cast hero ability periodically
  if (s.enemyBase.heroSpawned && s.enemyBase.heroCooldown <= 0) {
    const heroUnit = s.units.find(u => u.side === 'enemy' && u.isHero);
    if (heroUnit && heroUnit.heroAbility) {
      castHeroAbility(s, 'enemy', heroUnit);
      const cfg = getRace(s.enemyRace);
      const h = cfg.hero.find(h => h.id === heroUnit.heroAbility!.id);
      s.enemyBase.heroCooldown = (h?.cooldown ?? 30);
    }
  }
}

// ============================================================
// Hero abilities
// ============================================================

/** Find the point in range around hero where the most enemy units are clustered.
 *  Uses greedy search: sample enemy positions, pick the one with most neighbors
 *  within the ability radius. Falls back to densest-lane center if no enemies. */
function findBestEnemyCluster(
  s: MatchState, side: Side, hero: Unit, castRange: number, abilityRadius: number,
): { x: number; y: number; count: number } {
  const enemies = s.units.filter(u =>
    u.side !== side && u.hp > 0 &&
    dist2(u.x, u.y, hero.x, hero.y) <= castRange * castRange
  );
  if (enemies.length === 0) {
    // Fallback: aim in front of hero
    const dirX = side === 'player' ? 1 : -1;
    return { x: hero.x + dirX * 180, y: hero.y, count: 0 };
  }
  // Evaluate each enemy as a candidate cluster center
  let best = { x: enemies[0].x, y: enemies[0].y, count: 0 };
  for (const candidate of enemies) {
    let count = 0;
    for (const e of enemies) {
      if (dist2(candidate.x, candidate.y, e.x, e.y) < abilityRadius * abilityRadius) count++;
    }
    if (count > best.count) best = { x: candidate.x, y: candidate.y, count };
  }
  return best;
}

/** Find a point near hero that buffs/heals the most allies. */
function findBestAllyCluster(
  s: MatchState, side: Side, hero: Unit, radius: number,
): { x: number; y: number } {
  const allies = s.units.filter(u =>
    u.side === side && u.hp > 0 && u.id !== hero.id &&
    dist2(u.x, u.y, hero.x, hero.y) < 400 * 400
  );
  if (allies.length === 0) return { x: hero.x, y: hero.y };
  let best = { x: hero.x, y: hero.y, count: 0 };
  const candidates = [{ x: hero.x, y: hero.y }, ...allies.map(a => ({ x: a.x, y: a.y }))];
  for (const c of candidates) {
    let count = 0;
    for (const a of allies) {
      if (dist2(c.x, c.y, a.x, a.y) < radius * radius) count++;
    }
    if (count > best.count) best = { x: c.x, y: c.y, count };
  }
  return { x: best.x, y: best.y };
}

export function castHeroAbility(s: MatchState, side: Side, hero: Unit, targetLane?: LaneId) {
  // Legacy: cast Q (first ability) or fall back to single-ability `ability` field
  if (hero.heroAbility?.abilities && hero.heroAbility.abilities.length > 0) {
    castHeroAbilitySlot(s, side, hero, 0, targetLane);
    return;
  }
  legacyCastHeroAbility(s, side, hero, targetLane);
}

/** v2 Slice 5 — cast a specific ability slot (0=Q, 1=W, 2=E). */
export function castHeroAbilitySlot(
  s: MatchState, side: Side, hero: Unit, slotIndex: number, targetLane?: LaneId,
) {
  if (!hero.heroAbility?.abilities) return;
  const ab = hero.heroAbility.abilities[slotIndex];
  if (!ab) return;

  // Center for abilities that target a spot — either lane-aimed or cluster-aimed
  const centerSelf = () => ({ x: hero.x, y: hero.y });
  const enemyCluster = (radius: number) => {
    if (targetLane != null) {
      return { x: side === 'player' ? s.pointXs[Math.max(0, s.pointXs.length - 2)] : s.pointXs[Math.min(s.pointXs.length - 1, 1)], y: s.laneYs[targetLane] };
    }
    return findBestEnemyCluster(s, side, hero, 400, radius);
  };

  if (ab.kind === 'nuke') {
    const radius = ab.radius ?? 110;
    const damage = ab.damage ?? 200;
    const { x, y } = enemyCluster(radius);
    for (const u of s.units) {
      if (u.side === side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, x, y) < radius * radius) u.hp -= damage;
    }
    addVfx(s, { x, y, kind: 'blast', life: 0.8, maxLife: 0.8, color: '#ffd040' });
    addVfx(s, { x, y, kind: 'spark', life: 1.2, maxLife: 1.2, color: '#ffd040' });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      addVfx(s, { x, y, kind: 'gib', life: 0.6 + Math.random() * 0.4, maxLife: 1.0,
        color: '#ffa040', vx: Math.cos(ang) * 120, vy: Math.sin(ang) * 120 - 30 });
    }
    addVfx(s, { x, y: y - 30, kind: 'text', life: 1.6, maxLife: 1.6, text: ab.name.toUpperCase(), color: '#ffd040' });
    s.shake = Math.max(s.shake, 12);
  } else if (ab.kind === 'storm') {
    const radius = ab.radius ?? 140;
    const damage = ab.damage ?? 150;
    const { x, y } = enemyCluster(radius);
    for (const u of s.units) {
      if (u.side === side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, x, y) < radius * radius) u.hp -= damage;
    }
    addVfx(s, { x, y, kind: 'blast', life: 1.2, maxLife: 1.2, color: '#c080ff' });
    for (let i = 0; i < 8; i++) {
      addVfx(s, {
        x: x + (Math.random() - 0.5) * 200, y: y + (Math.random() - 0.5) * 120,
        kind: 'lightning', life: 0.3 + Math.random() * 0.4, maxLife: 0.7, color: '#e0a0ff',
      });
    }
    addVfx(s, { x, y: y - 30, kind: 'text', life: 1.6, maxLife: 1.6, text: ab.name.toUpperCase(), color: '#c080ff' });
    s.shake = Math.max(s.shake, 8);
  } else if (ab.kind === 'heal') {
    const radius = ab.radius ?? 180;
    const amount = ab.amount ?? 0.4;  // fraction of maxHp
    const tgt = radius >= 9999 ? { x: hero.x, y: hero.y } : findBestAllyCluster(s, side, hero, radius);
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0) continue;
      if (radius < 9999 && dist2(u.x, u.y, tgt.x, tgt.y) > radius * radius) continue;
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * amount);
      addVfx(s, { x: u.x, y: u.y - 8, kind: 'heal', life: 0.6, maxLife: 0.6, color: '#40ff80' });
    }
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 1.6, maxLife: 1.6, text: ab.name.toUpperCase(), color: '#40ff80' });
  } else if (ab.kind === 'stim') {
    const radius = ab.radius ?? 200;
    const duration = ab.duration ?? 8;
    const tgt = findBestAllyCluster(s, side, hero, radius);
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, tgt.x, tgt.y) > radius * radius) continue;
      u.buffTimer = duration;
      addVfx(s, { x: u.x, y: u.y - 8, kind: 'heal', life: 0.4, maxLife: 0.4, color: '#ffa040' });
    }
    addVfx(s, { x: tgt.x, y: tgt.y - 30, kind: 'text', life: 1.6, maxLife: 1.6, text: ab.name.toUpperCase(), color: '#ffa040' });
  } else if (ab.kind === 'dash') {
    const dist = ab.amount ?? 300;
    const dx = side === 'player' ? dist : -dist;
    hero.x += dx;
    hero.x = Math.max(40, Math.min(ARENA_W - 40, hero.x));
    hero.buffTimer = Math.max(hero.buffTimer, ab.duration ?? 0.3);
    // Trail
    for (let i = 0; i < 6; i++) {
      addVfx(s, {
        x: hero.x - dx * (i / 6), y: hero.y,
        kind: 'spark', life: 0.4 - i * 0.05, maxLife: 0.4,
        color: hero.heroAbility.color,
      });
    }
    addVfx(s, { x: hero.x, y: hero.y - 20, kind: 'text', life: 1.0, maxLife: 1.0, text: ab.name.toUpperCase(), color: hero.heroAbility.color });
  } else if (ab.kind === 'shield') {
    // Apply defensive buff via buffTimer — we reuse buffTimer for duration,
    // and simply heal a small amount immediately as visual feedback.
    const radius = ab.radius ?? 180;
    const duration = ab.duration ?? 5;
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, hero.x, hero.y) > radius * radius) continue;
      u.buffTimer = Math.max(u.buffTimer, duration);
      addVfx(s, { x: u.x, y: u.y - 6, kind: 'heal', life: 0.4, maxLife: 0.4, color: '#80d0ff' });
    }
    addVfx(s, { x: hero.x, y: hero.y, kind: 'blast', life: 0.8, maxLife: 0.8, color: '#80d0ff' });
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 1.4, maxLife: 1.4, text: ab.name.toUpperCase(), color: '#80d0ff' });
  } else if (ab.kind === 'summon') {
    // Summon N basic units of this race at hero's location
    const count = ab.amount ?? 3;
    const cmdr = s.commanders.find(c => c.id === hero.commanderId);
    if (cmdr) {
      const cfg = getRace(cmdr.race);
      const arche = cfg.unitPool[0];
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const sx = hero.x + Math.cos(ang) * 30;
        const sy = hero.y + Math.sin(ang) * 30;
        s.units.push({
          id: s.nextUnitId++,
          archetype: arche,
          side, commanderId: cmdr.id,
          x: sx, y: sy,
          hp: arche.hp * 0.7, maxHp: arche.hp * 0.7,
          lane: hero.lane, squadId: -1,
          targetId: null, cooldown: 0,
          targetX: hero.x, targetY: hero.y,
          bob: Math.random() * Math.PI * 2, buffTimer: 0,
          anim: 'idle', animTime: 0, attackFlash: 0,
        });
        addVfx(s, { x: sx, y: sy, kind: 'spark', life: 0.5, maxLife: 0.5, color: cfg.accent });
      }
    }
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 1.4, maxLife: 1.4, text: ab.name.toUpperCase(), color: '#b040d0' });
  } else if (ab.kind === 'snipe') {
    const damage = ab.damage ?? 200;
    // Find nearest enemy within 400px
    let best: Unit | null = null;
    let bestD = 400 * 400;
    for (const u of s.units) {
      if (u.side === side || u.hp <= 0) continue;
      const d = dist2(u.x, u.y, hero.x, hero.y);
      if (d < bestD) { bestD = d; best = u; }
    }
    if (best) {
      best.hp -= damage;
      addVfx(s, { x: best.x, y: best.y, kind: 'blast', life: 0.5, maxLife: 0.5, color: '#ff4040' });
      // Muzzle line
      addVfx(s, { x: (hero.x + best.x) / 2, y: (hero.y + best.y) / 2, kind: 'spark', life: 0.2, maxLife: 0.2, color: '#ff8080' });
    }
    addVfx(s, { x: hero.x, y: hero.y - 20, kind: 'text', life: 1.2, maxLife: 1.2, text: ab.name.toUpperCase(), color: '#ff8080' });
  } else if (ab.kind === 'slow') {
    const radius = ab.radius ?? 160;
    const duration = ab.duration ?? 4;
    // Set a negative buffTimer on enemies — we interpret this as "slowed" in effectiveMoveSpeed below.
    // Simpler: apply a temporary attackFlash as visible marker; real slow via commander-level flag would need bigger refactor.
    for (const u of s.units) {
      if (u.side === side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, hero.x, hero.y) > radius * radius) continue;
      // Use buffTimer negative to encode slow duration — engine reads both.
      u.buffTimer = Math.min(u.buffTimer, -duration);
      addVfx(s, { x: u.x, y: u.y - 6, kind: 'heal', life: 0.4, maxLife: 0.4, color: '#4080ff' });
    }
    addVfx(s, { x: hero.x, y: hero.y, kind: 'blast', life: 0.6, maxLife: 0.6, color: '#4080ff' });
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 1.4, maxLife: 1.4, text: ab.name.toUpperCase(), color: '#4080ff' });
  }
  // ===== Batch A — Ultimate (R) dispatch =====
  else if (ab.kind === 'global_nuke') {
    // SERIES A — Orbital strike on target lane. Massive AOE + reveal.
    const radius = ab.radius ?? 200;
    const damage = ab.damage ?? 250;
    const laneY = targetLane != null ? s.laneYs[targetLane] : hero.y;
    const x = ARENA_W / 2;
    const y = laneY;
    for (const u of s.units) {
      if (u.side === side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, x, y) < radius * radius) u.hp -= damage;
    }
    // Also damage turrets and pylons in radius
    for (const t of s.turrets) {
      if (t.side === side) continue;
      if (dist2(t.x, t.y, x, y) < radius * radius) t.hp -= damage * 0.6;
    }
    for (let i = 0; i < 30; i++) {
      const ang = (i / 30) * Math.PI * 2;
      const r2 = Math.random() * radius;
      addVfx(s, { x: x + Math.cos(ang) * r2, y: y + Math.sin(ang) * r2,
        kind: 'blast', life: 0.4 + Math.random() * 0.6, maxLife: 1.0, color: '#ffa040' });
    }
    addVfx(s, { x, y, kind: 'blast', life: 1.8, maxLife: 1.8, color: '#ffff80' });
    addVfx(s, { x, y: y - 40, kind: 'text', life: 3, maxLife: 3,
      text: ab.name.toUpperCase(), color: '#ffd040' });
    s.shake = Math.max(s.shake, 25);
  }
  else if (ab.kind === 'team_rage') {
    // HIVE MIND — All your units gain stim (1.5x) for duration
    const duration = ab.duration ?? 10;
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0) continue;
      u.buffTimer = Math.max(u.buffTimer, duration);
      addVfx(s, { x: u.x, y: u.y - 6, kind: 'heal', life: 0.4, maxLife: 0.4, color: '#ff40a0' });
    }
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 2.5, maxLife: 2.5,
      text: ab.name.toUpperCase(), color: '#ff40a0' });
    s.shake = Math.max(s.shake, 12);
  }
  else if (ab.kind === 'invincible') {
    // ARCHON FORM — hero becomes invulnerable + deals extra damage for duration
    const duration = ab.duration ?? 8;
    // Flag via very large buffTimer — use a negative "invincibility" marker with
    // attackFlash shelf; simplest: full-heal + big buffTimer + visual ring.
    hero.hp = hero.maxHp;
    hero.buffTimer = Math.max(hero.buffTimer, duration);
    addVfx(s, { x: hero.x, y: hero.y, kind: 'blast', life: 1.5, maxLife: 1.5, color: '#c0f0ff' });
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 2.5, maxLife: 2.5,
      text: ab.name.toUpperCase(), color: '#c0f0ff' });
    s.shake = Math.max(s.shake, 10);
  }
  else if (ab.kind === 'global_snipe') {
    // KILLSWITCH — 400 damage to any enemy anywhere, prioritizing enemy heroes
    const damage = ab.damage ?? 400;
    let target: Unit | null = null;
    // Prefer enemy hero
    for (const u of s.units) {
      if (u.side === side || u.hp <= 0) continue;
      if (u.isHero) { target = u; break; }
    }
    // Else strongest enemy (highest hp)
    if (!target) {
      for (const u of s.units) {
        if (u.side === side || u.hp <= 0) continue;
        if (!target || u.hp > target.hp) target = u;
      }
    }
    if (target) {
      target.hp -= damage;
      addVfx(s, { x: target.x, y: target.y, kind: 'blast', life: 1.0, maxLife: 1.0, color: '#ff2020' });
      addVfx(s, { x: target.x, y: target.y - 20, kind: 'text', life: 2, maxLife: 2,
        text: `KILLSWITCH · -${damage}`, color: '#ff8080' });
      // Laser line from hero to target
      const steps = 12;
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        addVfx(s, {
          x: hero.x + (target.x - hero.x) * t,
          y: hero.y + (target.y - hero.y) * t,
          kind: 'spark', life: 0.3, maxLife: 0.3, color: '#ff8080',
        });
      }
    }
    s.shake = Math.max(s.shake, 10);
  }
  else if (ab.kind === 'econ_freeze') {
    // YIELD CURVE — freeze enemy gold income for duration
    const duration = ab.duration ?? 12;
    if (side === 'player') s.enemyEconFreeze = duration;
    else s.playerEconFreeze = duration;
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 2.5, maxLife: 2.5,
      text: ab.name.toUpperCase(), color: '#80c0ff' });
    addVfx(s, { x: hero.x, y: hero.y, kind: 'blast', life: 0.8, maxLife: 0.8, color: '#80c0ff' });
    s.shake = Math.max(s.shake, 8);
  }
  else if (ab.kind === 'mutate_team') {
    // MUTATE — permanent +100 maxHp to all current + future units
    const bonus = ab.amount ?? 100;
    if (side === 'player') s.playerTeamMaxHpBonus += bonus;
    else s.enemyTeamMaxHpBonus += bonus;
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0) continue;
      u.maxHp += bonus;
      u.hp += bonus;
      addVfx(s, { x: u.x, y: u.y - 6, kind: 'heal', life: 0.6, maxLife: 0.6, color: '#80ff80' });
    }
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 2.5, maxLife: 2.5,
      text: ab.name.toUpperCase(), color: '#80ff80' });
    s.shake = Math.max(s.shake, 8);
  }
  else if (ab.kind === 'team_heal_stim') {
    // HOPE CASCADE — heal all allies AND stim them
    const duration = ab.duration ?? 6;
    const healAmount = ab.amount ?? 0.6;
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0) continue;
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * healAmount);
      u.buffTimer = Math.max(u.buffTimer, duration);
      addVfx(s, { x: u.x, y: u.y - 6, kind: 'heal', life: 0.5, maxLife: 0.5, color: '#40ff80' });
    }
    addVfx(s, { x: hero.x, y: hero.y, kind: 'blast', life: 1.0, maxLife: 1.0, color: '#40ff80' });
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 2.5, maxLife: 2.5,
      text: ab.name.toUpperCase(), color: '#40ff80' });
    s.shake = Math.max(s.shake, 10);
  }
  else if (ab.kind === 'singularity') {
    // SINGULARITY — pull enemies toward hero + stun + aoe dmg
    const radius = ab.radius ?? 250;
    const damage = ab.damage ?? 150;
    const duration = ab.duration ?? 3;
    for (const u of s.units) {
      if (u.side === side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, hero.x, hero.y) > radius * radius) continue;
      // Pull toward hero: move 60% of the way in
      u.x = u.x + (hero.x - u.x) * 0.6;
      u.y = u.y + (hero.y - u.y) * 0.6;
      u.hp -= damage;
      // Stun via negative buffTimer (slow) for duration — "stun" is strong slow
      u.buffTimer = Math.min(u.buffTimer, -duration);
      addVfx(s, { x: u.x, y: u.y, kind: 'hit', life: 0.5, maxLife: 0.5, color: '#a020ff' });
    }
    addVfx(s, { x: hero.x, y: hero.y, kind: 'blast', life: 1.4, maxLife: 1.4, color: '#a020ff' });
    // Swirling vortex vfx
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const r = 40 + Math.random() * (radius - 40);
      addVfx(s, {
        x: hero.x + Math.cos(ang) * r,
        y: hero.y + Math.sin(ang) * r,
        kind: 'spark', life: 0.5 + Math.random() * 0.5, maxLife: 1.0, color: '#c040ff',
      });
    }
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 2.5, maxLife: 2.5,
      text: ab.name.toUpperCase(), color: '#c040ff' });
    s.shake = Math.max(s.shake, 15);
  }
  else if (ab.kind === 'warp_legion') {
    // WARP STORM — summon 8 zealots at hero location
    const count = ab.amount ?? 8;
    const cmdr = s.commanders.find(c => c.id === hero.commanderId);
    if (cmdr) {
      const cfg = getRace(cmdr.race);
      // Find a zealot-equivalent (first unit in pool, typically frontline)
      const arche = cfg.unitPool[0];
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const sx = hero.x + Math.cos(ang) * 50;
        const sy = hero.y + Math.sin(ang) * 50;
        s.units.push({
          id: s.nextUnitId++,
          archetype: arche,
          side, commanderId: cmdr.id,
          x: sx, y: sy,
          hp: arche.hp, maxHp: arche.hp,
          lane: hero.lane, squadId: -1,
          targetId: null, cooldown: 0,
          targetX: hero.x, targetY: hero.y,
          bob: Math.random() * Math.PI * 2, buffTimer: 0,
          anim: 'idle', animTime: 0, attackFlash: 0,
        });
        addVfx(s, { x: sx, y: sy, kind: 'blast', life: 0.5, maxLife: 0.5, color: '#ffd040' });
      }
    }
    addVfx(s, { x: hero.x, y: hero.y, kind: 'blast', life: 1.2, maxLife: 1.2, color: '#ffd040' });
    addVfx(s, { x: hero.x, y: hero.y - 30, kind: 'text', life: 2.5, maxLife: 2.5,
      text: ab.name.toUpperCase(), color: '#ffd040' });
    s.shake = Math.max(s.shake, 12);
  }

  if (side === 'player') {
    logEvent(s, 'hero', `Hero cast ${ab.name}`);
  }
}

/** Legacy single-ability dispatcher — kept for heroes without the abilities array. */
function legacyCastHeroAbility(s: MatchState, side: Side, hero: Unit, targetLane?: LaneId) {
  if (!hero.heroAbility) return;
  const ab = hero.heroAbility;

  if (ab.ability === 'nuke') {
    // Auto-target: densest enemy cluster within 400px of hero
    const radius = 110;
    const tgt = targetLane != null
      ? { x: side === 'player' ? s.pointXs[Math.max(0, s.pointXs.length - 2)] : s.pointXs[Math.min(s.pointXs.length - 1, 1)], y: s.laneYs[targetLane] }
      : findBestEnemyCluster(s, side, hero, 400, radius);
    const { x, y } = tgt;
    for (const u of s.units) {
      if (u.side === side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, x, y) < radius * radius) u.hp -= 220;
    }
    addVfx(s, { x, y, kind: 'blast', life: 0.8, maxLife: 0.8, color: '#ffd040' });
    addVfx(s, { x, y, kind: 'spark', life: 1.2, maxLife: 1.2, color: '#ffd040' });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      addVfx(s, {
        x, y, kind: 'gib', life: 0.6 + Math.random() * 0.4, maxLife: 1.0,
        color: '#ffa040',
        vx: Math.cos(ang) * 120, vy: Math.sin(ang) * 120 - 30,
      });
    }
    addVfx(s, { x, y: y - 30, kind: 'text', life: 1.6, maxLife: 1.6, text: 'NUKE!', color: '#ffd040' });
    s.shake = Math.max(s.shake, 12);
  } else if (ab.ability === 'storm') {
    const radius = 140;
    const tgt = targetLane != null
      ? { x: side === 'player' ? s.pointXs[Math.max(0, s.pointXs.length - 2)] : s.pointXs[Math.min(s.pointXs.length - 1, 1)], y: s.laneYs[targetLane] }
      : findBestEnemyCluster(s, side, hero, 400, radius);
    const { x, y } = tgt;
    for (const u of s.units) {
      if (u.side === side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, x, y) < radius * radius) u.hp -= 150;
    }
    addVfx(s, { x, y, kind: 'blast', life: 1.2, maxLife: 1.2, color: '#c080ff' });
    for (let i = 0; i < 8; i++) {
      addVfx(s, {
        x: x + (Math.random() - 0.5) * 200,
        y: y + (Math.random() - 0.5) * 120,
        kind: 'lightning', life: 0.3 + Math.random() * 0.4, maxLife: 0.7,
        color: '#e0a0ff',
      });
    }
    addVfx(s, { x, y, kind: 'spark', life: 1.5, maxLife: 1.5, color: '#c080ff' });
    addVfx(s, { x, y: y - 30, kind: 'text', life: 1.6, maxLife: 1.6, text: 'PSI STORM!', color: '#c080ff' });
    s.shake = Math.max(s.shake, 8);
  } else if (ab.ability === 'heal') {
    // Heal allies in a radius near the best-ally-cluster point
    const radius = 180;
    const tgt = findBestAllyCluster(s, side, hero, radius);
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, tgt.x, tgt.y) > radius * radius) continue;
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.4);
      addVfx(s, {
        x: u.x, y: u.y - 8, kind: 'heal', life: 0.6, maxLife: 0.6, color: '#40ff80',
      });
    }
    addVfx(s, { x: tgt.x, y: tgt.y - 30, kind: 'text', life: 1.6, maxLife: 1.6, text: 'HEAL SURGE!', color: '#40ff80' });
  } else if (ab.ability === 'stim') {
    // Stim allies in a radius near cluster
    const radius = 200;
    const tgt = findBestAllyCluster(s, side, hero, radius);
    for (const u of s.units) {
      if (u.side !== side || u.hp <= 0) continue;
      if (dist2(u.x, u.y, tgt.x, tgt.y) > radius * radius) continue;
      u.buffTimer = 8;
      addVfx(s, {
        x: u.x, y: u.y - 8, kind: 'heal', life: 0.4, maxLife: 0.4, color: '#ffa040',
      });
    }
    addVfx(s, { x: tgt.x, y: tgt.y - 30, kind: 'text', life: 1.6, maxLife: 1.6, text: 'STIM PACK!', color: '#ffa040' });
  }
}

function pickDensestEnemyLane(s: MatchState, side: Side): LaneId {
  const counts: number[] = new Array(s.laneCount).fill(0);
  for (const u of s.units) {
    if (u.side !== side && u.hp > 0) counts[u.lane]++;
  }
  let best: LaneId = Math.floor(s.laneCount / 2);
  let bv = -1;
  for (let i = 0; i < s.laneCount; i++) {
    if (counts[i] > bv) { bv = counts[i]; best = i; }
  }
  return best;
}

// ============================================================
// End conditions + commander elimination
// ============================================================

function checkEndConditions(s: MatchState) {
  // First: mark any commander whose base is dead as eliminated
  for (const c of s.commanders) {
    if (c.eliminated) continue;
    if (c.base.hp <= 0) {
      c.eliminated = true;
      c.base.hp = 0;
      addVfx(s, {
        x: c.base.x, y: c.base.y - 30,
        kind: 'text', life: 3, maxLife: 3,
        text: `${c.name} REKT`,
        color: c.side === 'player' ? '#ff6a6a' : '#ffa040',
      });
      // Big blast at the base
      addVfx(s, {
        x: c.base.x, y: c.base.y,
        kind: 'blast', life: 1.2, maxLife: 1.2,
        color: '#ff8040',
      });
      s.shake = Math.max(s.shake, 14);
      logEvent(s, 'lost', `${c.name} REKT — base fell`);

      // Reroute squads targeting this lane to the nearest alive enemy base lane
      const eliminatedLane = (() => {
        let best = 0, bestDy = Infinity;
        for (let i = 0; i < s.laneCount; i++) {
          const dy = Math.abs(c.base.y - s.laneYs[i]);
          if (dy < bestDy) { bestDy = dy; best = i; }
        }
        return best;
      })();

      for (const sq of s.squads) {
        if (sq.orderedLane !== eliminatedLane) continue;
        const enemySide: Side = sq.side === 'player' ? 'enemy' : 'player';
        const aliveEnemyLanes: number[] = [];
        for (const ec of s.commanders) {
          if (ec.side !== enemySide || ec.eliminated) continue;
          let best = 0, bestDy = Infinity;
          for (let i = 0; i < s.laneCount; i++) {
            const dy = Math.abs(ec.base.y - s.laneYs[i]);
            if (dy < bestDy) { bestDy = dy; best = i; }
          }
          aliveEnemyLanes.push(best);
        }
        if (aliveEnemyLanes.length === 0) continue;

        const firstUnit = s.units.find(u => sq.unitIds.includes(u.id));
        const refY = firstUnit ? firstUnit.y : s.laneYs[eliminatedLane];
        let bestLane = aliveEnemyLanes[0];
        let bestD = Infinity;
        for (const l of aliveEnemyLanes) {
          const d = Math.abs(s.laneYs[l] - refY);
          if (d < bestD) { bestD = d; bestLane = l; }
        }
        sq.orderedLane = bestLane;
        for (const id of sq.unitIds) {
          const u = s.units.find(u => u.id === id);
          if (u) u.targetY = s.laneYs[bestLane];
        }
      }
    }
  }

  // A team loses when all its commanders are eliminated
  const playerAlive = s.commanders.some(c => c.side === 'player' && !c.eliminated);
  const enemyAlive = s.commanders.some(c => c.side === 'enemy' && !c.eliminated);
  if (!enemyAlive) { s.phase = 'win'; return; }
  if (!playerAlive) { s.phase = 'lose'; return; }
}

function resolveTimeout(s: MatchState) {
  // Sum HP across all alive commanders' bases for each side
  let pHp = 0, eHp = 0;
  for (const c of s.commanders) {
    if (c.side === 'player') pHp += Math.max(0, c.base.hp);
    else eHp += Math.max(0, c.base.hp);
  }
  s.phase = pHp > eHp ? 'win' : 'lose';
}

// ============================================================
// Player actions
// ============================================================

export function orderNextSquadToLane(s: MatchState, lane: LaneId) {
  s.nextPlayerLane = lane;
}

export function redirectSquad(s: MatchState, squadId: number, lane: LaneId) {
  const sq = s.squads.find(s => s.id === squadId);
  if (!sq || sq.side !== 'player') return;
  sq.orderedLane = lane;
  // update unit target Ys so movement picks it up
  for (const id of sq.unitIds) {
    const u = s.units.find(u => u.id === id);
    if (u) u.targetY = s.laneYs[lane];
  }
  addVfx(s, {
    x: s.units.find(u => u.squadId === squadId)?.x ?? 0,
    y: s.laneYs[lane],
    kind: 'text', life: 1, maxLife: 1, text: 'REROUTE', color: '#3de0a0',
  });
}

// Batch B — set stance for a specific player squad
export function setSquadStance(s: MatchState, squadId: number, stance: SquadStance): boolean {
  const sq = s.squads.find(sq => sq.id === squadId);
  if (!sq || sq.side !== 'player') return false;
  sq.stance = stance;
  // VFX on first unit so player sees the change
  const u = s.units.find(u => u.squadId === squadId);
  if (u) {
    const label = stance === 'aggressive' ? 'AGGRESSIVE'
                : stance === 'hold' ? 'HOLD'
                : 'PATROL';
    const color = stance === 'aggressive' ? '#ff4a6b'
                : stance === 'hold' ? '#ffd040'
                : '#5aa9ff';
    addVfx(s, {
      x: u.x, y: u.y - 20, kind: 'text',
      life: 1.5, maxLife: 1.5, text: label, color,
    });
  }
  return true;
}

// Cycle through stances: aggressive → hold → patrol → aggressive
export function cycleSquadStance(s: MatchState, squadId: number): boolean {
  const sq = s.squads.find(sq => sq.id === squadId);
  if (!sq || sq.side !== 'player') return false;
  const next: SquadStance = sq.stance === 'aggressive' ? 'hold'
                          : sq.stance === 'hold' ? 'patrol'
                          : 'aggressive';
  return setSquadStance(s, squadId, next);
}

export function buildOutpost(s: MatchState, pointId: number): boolean {
  const p = s.points.find(p => p.id === pointId);
  if (!p || p.owner !== 'player' || p.hasOutpost) return false;
  if (s.playerResources < 80) return false;
  s.playerResources -= 80;
  p.hasOutpost = true;
  p.outpostLevel = 1;
  addVfx(s, { x: p.x, y: p.y - 20, kind: 'text', life: 1.2, maxLife: 1.2, text: '+Outpost', color: '#3de0a0' });
  return true;
}

/** v2: Build a first-class Turret on a captured point. The point must be owned
 *  by the player and must not already have a turret. Unlike the old
 *  upgradeOutpost, this spawns a real Turret entity that takes damage. */
export function buildPointTurret(s: MatchState, pointId: number): boolean {
  const p = s.points.find(p => p.id === pointId);
  if (!p || p.owner !== 'player') return false;
  // Check for existing turret on this point
  if (s.turrets.some(t => t.pointId === pointId)) return false;
  if (s.playerResources < POINT_TURRET_COST) return false;
  s.playerResources -= POINT_TURRET_COST;
  const humanCmdr = s.commanders.find(c => c.isHuman);
  s.turrets.push({
    id: s.nextTurretId++,
    side: 'player', kind: 'point',
    race: humanCmdr?.race ?? s.playerRace,
    x: p.x, y: p.y,
    lane: p.lane,
    hp: POINT_TURRET_HP, maxHp: POINT_TURRET_HP,
    range: POINT_TURRET_RANGE, dmg: POINT_TURRET_DMG,
    attackSpeed: POINT_TURRET_ATTACK_SPEED,
    cooldown: 0,
    pointId, decayTimer: 0,
    armorType: "shielded", damageType: "normal",
  });
  addVfx(s, {
    x: p.x, y: p.y - 20, kind: 'text', life: 1.4, maxLife: 1.4,
    text: '+TURRET', color: '#ffd040',
  });
  addVfx(s, { x: p.x, y: p.y, kind: 'blast', life: 0.5, maxLife: 0.5, color: '#ffd040' });
  return true;
}

/** Legacy upgrade path — kept working by delegating to buildPointTurret. */
export function upgradeOutpost(s: MatchState, pointId: number): boolean {
  return buildPointTurret(s, pointId);
}

export function buyUpgrade(s: MatchState, kind: keyof import('../types/game').Upgrades): boolean {
  const tier = s.playerBase.upgrades[kind];
  const costs = [120, 200, 320];
  if (tier >= 3 || s.playerResources < costs[tier]) return false;
  s.playerResources -= costs[tier];
  s.playerBase.upgrades[kind] = tier + 1;
  return true;
}

export function buildBarracks(s: MatchState): boolean {
  if (s.playerResources < 180) return false;
  if (s.playerBase.buildings.filter(b => b.kind === 'barracks').length >= 3) return false;
  s.playerResources -= 180;
  s.playerBase.buildings.push({ id: `pb${s.playerBase.buildings.length}`, kind: 'barracks', name: 'Barracks' });
  return true;
}

// v2 Slice 4 — Racial passive actions
// ----------------------------------------------------------------

/** Terran: toggle Shield Wall stance for the human commander.
 *  Slower, tougher, longer range. */
export function toggleStance(s: MatchState): boolean {
  const cmdr = s.commanders.find(c => c.isHuman);
  if (!cmdr || cmdr.eliminated) return false;
  if (cmdr.race !== 'terran') return false;
  cmdr.stance = cmdr.stance === 'shield_wall' ? 'normal' : 'shield_wall';
  const on = cmdr.stance === 'shield_wall';
  addVfx(s, {
    x: cmdr.base.x, y: cmdr.base.y - 30,
    kind: 'text', life: 1.8, maxLife: 1.8,
    text: on ? 'SHIELD WALL' : 'FORM UP',
    color: on ? '#60c0ff' : '#3de0a0',
  });
  logEvent(s, 'capture',
    on ? 'Shield Wall: +armor +range, slower'
       : 'Shield Wall dropped');
  return true;
}

/** Protoss: deploy the one-shot Pylon at the given arena coordinates.
 *  Next 3 squads spawn there. Pylon is a real structure with HP. */
export function deployPylon(s: MatchState, x: number, y: number): boolean {
  const cmdr = s.commanders.find(c => c.isHuman);
  if (!cmdr || cmdr.eliminated) return false;
  if (cmdr.race !== 'protoss') return false;
  if (cmdr.pylonPlaced) return false;
  cmdr.pylonPlaced = true;
  // Clamp to arena with margin
  x = Math.max(80, Math.min(ARENA_W - 80, x));
  y = Math.max(80, Math.min(ARENA_H - 80, y));
  s.pylons.push({
    id: s.nextPylonId++,
    side: 'player', x, y,
    hp: PYLON_HP, maxHp: PYLON_HP,
    spawnCooldown: PYLON_SQUAD_USES,
  });
  addVfx(s, { x, y, kind: 'blast', life: 0.8, maxLife: 0.8, color: '#60c0ff' });
  addVfx(s, { x, y: y - 30, kind: 'text', life: 2, maxLife: 2,
    text: '+PYLON', color: '#60c0ff' });
  s.shake = Math.max(s.shake, 6);
  logEvent(s, 'capture', 'Pylon deployed · 3 warp charges');
  return true;
}

/** Batch A — NORMIES Drop Pod: spend gold, drop a free squad anywhere. */
export function deployDropPod(s: MatchState, x: number, y: number): boolean {
  const cmdr = s.commanders.find(c => c.isHuman);
  if (!cmdr || cmdr.eliminated) return false;
  if (cmdr.race !== 'terran') return false;
  if (s.playerDropPodCd > 0) return false;
  if (s.playerResources < DROP_POD_COST_GOLD) return false;
  s.playerResources -= DROP_POD_COST_GOLD;
  s.playerDropPodCd = DROP_POD_COOLDOWN;
  x = Math.max(80, Math.min(ARENA_W - 80, x));
  y = Math.max(80, Math.min(ARENA_H - 80, y));

  const cfg = getRace(cmdr.race);
  const pool = poolForTier(cfg, cmdr.tier);
  const teamHpBonus = s.playerTeamMaxHpBonus;

  // Big orange blast for pod impact
  addVfx(s, { x, y, kind: 'blast', life: 1.2, maxLife: 1.2, color: '#ffa040' });
  for (let g = 0; g < 12; g++) {
    addVfx(s, { x, y, kind: 'gib', life: 1.0, maxLife: 1.0,
      vx: (Math.random() - 0.5) * 200, vy: -80 - Math.random() * 80,
      color: '#ffa040' });
  }
  s.shake = Math.max(s.shake, 15);

  // Spawn DROP_POD_SQUAD_SIZE units
  const squad: Squad = {
    id: s.nextSquadId++, side: cmdr.side, lane: cmdr.lane,
    unitIds: [], orderedLane: cmdr.lane, stance: 'aggressive', patrolDir: 1,
  };
  for (let i = 0; i < DROP_POD_SQUAD_SIZE; i++) {
    const archetype = pool[i % pool.length];
    const ang = (i / DROP_POD_SQUAD_SIZE) * Math.PI * 2;
    const offX = Math.cos(ang) * 20;
    const offY = Math.sin(ang) * 20;
    const u: Unit = {
      id: s.nextUnitId++, archetype,
      side: cmdr.side, commanderId: cmdr.id,
      x: x + offX, y: y + offY,
      hp: archetype.hp + teamHpBonus,
      maxHp: archetype.hp + teamHpBonus,
      lane: cmdr.lane, squadId: squad.id,
      targetId: null, cooldown: 0,
      targetX: x, targetY: y,
      bob: Math.random() * Math.PI * 2, buffTimer: 0,
      anim: 'idle', animTime: 0, attackFlash: 0,
    };
    s.units.push(u);
    squad.unitIds.push(u.id);
  }
  s.squads.push(squad);

  addVfx(s, { x, y: y - 30, kind: 'text', life: 2, maxLife: 2,
    text: 'DROP POD', color: '#ffd040' });
  logEvent(s, 'tech', `Drop Pod · ${DROP_POD_SQUAD_SIZE} units deployed`);
  return true;
}

/** Batch A — Volunteer Explode: manually detonate a baneling squad for bonus dmg.
 *  The selected squad's banelings charge the nearest enemy cluster and blow up. */
export function volunteerExplode(s: MatchState, squadId: number): boolean {
  const squad = s.squads.find(sq => sq.id === squadId);
  if (!squad || squad.side !== 'player') return false;
  let banelingsFound = 0;
  for (const unitId of squad.unitIds) {
    const u = s.units.find(uu => uu.id === unitId);
    if (!u || u.hp <= 0) continue;
    if (u.archetype.id !== 'baneling') continue;
    banelingsFound++;
    // Deal massive AOE damage at this unit's position, then kill it
    const explodeDmg = u.archetype.dmg * BANELING_EXPLODE_MULT;
    for (const t of s.units) {
      if (t.side === u.side || t.hp <= 0) continue;
      const d = dist2(u.x, u.y, t.x, t.y);
      if (d < BANELING_EXPLODE_RADIUS * BANELING_EXPLODE_RADIUS) {
        const matrix = matrixMultiplier('siege', t.archetype.armorType);
        t.hp -= explodeDmg * matrix;
      }
    }
    for (const tur of s.turrets) {
      if (tur.side === u.side) continue;
      const d = dist2(u.x, u.y, tur.x, tur.y);
      if (d < BANELING_EXPLODE_RADIUS * BANELING_EXPLODE_RADIUS) {
        const matrix = matrixMultiplier('siege', tur.armorType);
        tur.hp -= explodeDmg * 0.6 * matrix;
      }
    }
    // Visual blast + kill
    addVfx(s, { x: u.x, y: u.y, kind: 'blast', life: 1.0, maxLife: 1.0, color: '#a0ff60' });
    for (let g = 0; g < 8; g++) {
      const ang = (g / 8) * Math.PI * 2;
      addVfx(s, {
        x: u.x, y: u.y, kind: 'gib',
        life: 0.8, maxLife: 0.8,
        vx: Math.cos(ang) * 160, vy: Math.sin(ang) * 160 - 40,
        color: '#a0ff60',
      });
    }
    u.hp = 0;
    s.shake = Math.max(s.shake, 10);
  }
  if (banelingsFound > 0) {
    logEvent(s, 'hero', `${banelingsFound} volunteer${banelingsFound > 1 ? 's' : ''} detonated`);
    return true;
  }
  return false;
}

/** Upgrade the human commander's tech tier. 1→2 unlocks armor (tank),
 *  2→3 unlocks air. Costs 280 / 450. */
export function upgradeTier(s: MatchState): boolean {
  const cmdr = s.commanders.find(c => c.isHuman);
  if (!cmdr || cmdr.eliminated) return false;
  if (cmdr.tier >= 3) return false;
  const goldCost = cmdr.tier === 1 ? 280 : 450;
  const bioCost = cmdr.tier === 1 ? TIER2_BIOMASS_COST : 0;
  const shardCost = cmdr.tier === 2 ? TIER3_SHARD_COST : 0;
  if (s.playerResources < goldCost) return false;
  if (s.playerBiomass < bioCost) return false;
  if (s.playerShard < shardCost) return false;
  s.playerResources -= goldCost;
  s.playerBiomass -= bioCost;
  s.playerShard -= shardCost;
  cmdr.tier = (cmdr.tier + 1) as 1 | 2 | 3;
  cmdr.base.buildings.push({
    id: `tier${cmdr.tier}`,
    kind: cmdr.tier === 2 ? 'factory' : 'starport',
    name: cmdr.tier === 2 ? 'War Factory' : 'Air Hangar',
  });
  addVfx(s, {
    x: cmdr.base.x, y: cmdr.base.y - 40,
    kind: 'text', life: 2, maxLife: 2,
    text: cmdr.tier === 2 ? 'TIER 2 · ARMOR UNLOCKED' : 'TIER 3 · AIR UNLOCKED',
    color: '#f5a623',
  });
  logEvent(s, 'tech', cmdr.tier === 2 ? 'T1→T2 armor unlocked' : 'T2→T3 air unlocked');
  return true;
}

export function getUpgradeTierCost(s: MatchState): number | null {
  const cmdr = s.commanders.find(c => c.isHuman);
  if (!cmdr || cmdr.tier >= 3) return null;
  return cmdr.tier === 1 ? 280 : 450;
}

/** v2 Slice 6 — extra resource cost for next tier (biomass or shard). */
export function getUpgradeTierExtraCost(s: MatchState): { biomass: number; shard: number } {
  const cmdr = s.commanders.find(c => c.isHuman);
  if (!cmdr || cmdr.tier >= 3) return { biomass: 0, shard: 0 };
  return {
    biomass: cmdr.tier === 1 ? TIER2_BIOMASS_COST : 0,
    shard: cmdr.tier === 2 ? TIER3_SHARD_COST : 0,
  };
}

export function buildHeroAltar(s: MatchState): boolean {
  if (s.playerBase.buildings.some(b => b.kind === 'hero_altar')) return false;
  if (s.playerResources < 250) return false;
  if (s.playerShard < HERO_ALTAR_SHARD_COST) return false;
  s.playerResources -= 250;
  s.playerShard -= HERO_ALTAR_SHARD_COST;
  s.playerBase.buildings.push({ id: 'altar', kind: 'hero_altar', name: 'Hero Altar' });
  s.heroSelectOpen = true;
  return true;
}

export function selectHero(s: MatchState, heroId: string) {
  if (s.playerBase.heroSpawned) return;
  const cfg = getRace(s.playerRace);
  const hero = cfg.hero.find(h => h.id === heroId);
  if (!hero) return;
  spawnHero(s, 'player', hero);
  s.heroSelectOpen = false;
}

export function useHeroAbility(s: MatchState, lane?: LaneId) {
  if (!s.playerBase.heroSpawned || s.playerBase.heroCooldown > 0) return;
  const hero = s.units.find(u => u.side === 'player' && u.isHero);
  if (!hero) return;
  castHeroAbility(s, 'player', hero, lane);
  const cfg = getRace(s.playerRace);
  const h = cfg.hero.find(h => h.id === hero.heroAbility!.id);
  s.playerBase.heroCooldown = h?.cooldown ?? 30;
}

/** v2 Slice 5 — cast a specific ability slot (0=Q, 1=W, 2=E). Checks per-slot CD. */
export function useHeroAbilitySlot(s: MatchState, slot: number, lane?: LaneId): boolean {
  const hero = s.units.find(u => u.side === 'player' && u.isHero);
  if (!hero || !hero.heroAbility?.abilities) return false;
  const ab = hero.heroAbility.abilities[slot];
  if (!ab) return false;
  if (!hero.abilityCooldowns) hero.abilityCooldowns = hero.heroAbility.abilities.map(() => 0);
  if (hero.abilityCooldowns[slot] > 0) return false;
  castHeroAbilitySlot(s, 'player', hero, slot, lane);
  hero.abilityCooldowns[slot] = ab.cooldown;
  return true;
}
