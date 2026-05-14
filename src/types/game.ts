// Core game type definitions for War Clash

export type Race = 'terran' | 'zerg' | 'protoss';
export type Side = 'player' | 'enemy';  // team color
export type LaneId = number;
// Ground units: infantry (melee/ranged/anti_armor) → tier 1
// Ground armor: tank (heavy, slow, AOE) → tier 2
// Air: air (flying, ignores ground-only attackers) → tier 3
// Anti-air: dedicated air-counter → tier 2
export type UnitRole = 'melee' | 'ranged' | 'anti_armor' | 'tank' | 'air' | 'anti_air';

// v2 Slice 2 — damage/armor matrix
// Each unit has a damage type that multiplies/reduces vs different armors.
// Effect on combat is a single lookup: dmg * MATRIX[attackerDamageType][targetArmor].
export type DamageType = 'normal' | 'piercing' | 'siege' | 'psionic';
export type ArmorType = 'light' | 'heavy' | 'shielded' | 'massive';

// --- A "commander" — one AI or human controlling a base on their team's side ---
// In 1v1 there's 1 commander per side with all 3 lanes. In 2v2 each has 1-2 lanes.
// In 3v3, each commander owns 1 lane + their personal base.
// When a commander's base is destroyed, they're eliminated — no more squads
// from them, but the match continues until all of a team's commanders are out.
export interface Commander {
  id: number;
  side: Side;
  name: string;
  isHuman: boolean;
  race: Race;
  lane: LaneId;         // home lane (where their base sits)
  resources: number;
  // Personal base — each commander gets their own. In 1v1 there's 1 per side.
  base: Base;
  // True once base.hp reaches 0 — commander is out of the game.
  eliminated: boolean;
  // Tech tier unlocked: 1 = infantry only (default), 2 = + armor, 3 = + air
  tier: 1 | 2 | 3;
  // v2 Slice 4 racial passives:
  //   Terran — stance drives Shield Wall for all their units
  //   Zerg   — (no per-commander state; creep radiates from their base)
  //   Protoss— pylonPlaced gates the deploy; pylonRecharge ticks down
  //            after the pylon dies, re-enabling deployPylon when zero
  stance: Stance;
  pylonPlaced: boolean;
  pylonRecharge: number;
}

// --- Unit archetype: static data about a unit type ---
export interface UnitArchetype {
  id: string;
  name: string;
  role: UnitRole;
  hp: number;
  dmg: number;
  range: number;        // px
  attackSpeed: number;  // attacks per second
  moveSpeed: number;    // px per second
  size: number;         // visual radius
  color: string;        // body
  accent: string;       // accent
  // v2 Slice 2: damage type + what armor they count as when hit
  damageType: DamageType;
  armorType: ArmorType;
}

// --- Race config ---
export interface RaceConfig {
  id: Race;
  name: string;
  color: string;
  accent: string;
  squadSize: number;             // units per squad
  squadProductionInterval: number; // seconds
  unitPool: UnitArchetype[];     // tier 1 pool
  // Tier 2 unlock: armor/tank unit. Added to squad pool when tier >= 2.
  tier2?: UnitArchetype;
  // Tier 3 unlock: air unit. Added when tier >= 3.
  tier3?: UnitArchetype;
  startResources: number;
  hero: HeroArchetype[];
}

// v2 Slice 5 — hero ability kit
// Each hero has 3 abilities (Q/W/E). Q keeps the original single-ability
// semantics so heroes spawned with the old shape still work. XP curve:
// +1 level per 30s alive, capped at 6; each level gives +10% dmg/hp.
export type HeroAbilityKind =
  | 'nuke' | 'heal' | 'stim' | 'storm'
  | 'dash' | 'shield' | 'summon' | 'snipe' | 'slow'
  // Batch A — ultimate (R) kinds
  | 'global_nuke'     // SERIES A — huge AOE on target lane
  | 'team_rage'       // HIVE MIND — all friendly units stim 10s
  | 'invincible'      // ARCHON FORM — caster is invulnerable 8s + big dmg
  | 'global_snipe'    // KILLSWITCH — 400 damage to any enemy on map
  | 'econ_freeze'     // YIELD CURVE — enemy gold income frozen 12s
  | 'mutate_team'     // MUTATE — permanent +100 maxHp to all allied units
  | 'team_heal_stim'  // HOPE CASCADE — heal all + stim 6s
  | 'singularity'     // SINGULARITY — pull enemies + stun 3s
  | 'warp_legion'     // WARP STORM — summon 8 zealots anywhere
  ;

export interface HeroAbility {
  slot: 'Q' | 'W' | 'E' | 'R';
  name: string;
  desc: string;
  kind: HeroAbilityKind;
  cooldown: number;   // seconds
  // Optional tuning per ability — interpreted by useHeroAbility
  radius?: number;
  damage?: number;
  duration?: number;
  amount?: number;    // heal amount, speed mult, etc.
}

export interface HeroArchetype {
  id: string;
  name: string;
  title: string;
  color: string;
  hp: number;
  dmg: number;
  range: number;
  attackSpeed: number;
  moveSpeed: number;
  // v2 Slice 5 — Q kept for back-compat. Full abilities array preferred.
  cooldown: number;            // legacy: Q cooldown (overridden by abilities[0])
  abilityName: string;         // legacy
  abilityDesc: string;         // legacy
  ability: HeroAbilityKind;    // legacy
  abilities: HeroAbility[];    // Q, W, E in order
}

// --- Runtime unit instance ---
export interface Unit {
  id: number;
  archetype: UnitArchetype;
  side: Side;
  // Which commander owns this unit (for base routing — when their base is
  // destroyed, their units still exist but don't respawn; enemy units find
  // the nearest alive enemy base to attack).
  commanderId: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  lane: LaneId;
  squadId: number;
  targetId: number | null;
  cooldown: number;            // attack cooldown
  // movement target (either a point or pushing toward enemy base)
  targetX: number;
  targetY: number;
  isHero?: boolean;
  heroAbility?: HeroArchetype;
  // v2 Slice 5 — hero XP/level + per-ability cooldowns
  heroLevel?: number;          // 1..6
  heroXp?: number;             // seconds alive
  abilityCooldowns?: number[]; // parallel to archetype.abilities (Q/W/E)
  // for visual bobbing
  bob: number;
  // stim / buff
  buffTimer: number;
  // Render/animation state
  anim: 'idle' | 'walk' | 'attack';
  animTime: number;     // accumulated seconds in current state
  attackFlash: number;  // > 0 for attack pose frames
}

export interface Squad {
  id: number;
  side: Side;
  lane: LaneId;
  unitIds: number[];
  // the lane the squad is heading toward (may be redirected)
  orderedLane: LaneId;
  // Batch B — tactical stance
  stance: SquadStance;
  // For patrol: current patrol target direction (-1 toward own base, +1 toward enemy)
  patrolDir: 1 | -1;
}

// --- Capture points ---
export type PointState = 'neutral' | 'player' | 'enemy';

export interface CapturePoint {
  id: number;
  lane: LaneId;
  x: number;
  y: number;
  // progress goes -100..+100; negative = enemy, positive = player
  captureProgress: number;
  owner: PointState;
  // v2: capture points have a 2x2 build slot unlocked when owned.
  // Keeps legacy outpost flag for eco building (resource bonus) and
  // adds a separate turretId pointing to the Turret entity if one
  // is planted there. A point supports one outpost AND one turret.
  hasOutpost: boolean;
  outpostLevel: number; // 0 (none), 1 (eco)
  // legacy — old turret-on-point system; kept for back-compat with renderer
  turretCooldown: number;
}

// --- Turrets ---
// First-class map entity (not a flag on capture points). Each turret has
// its own HP, attacks nearest enemy, can be destroyed. Three roles:
//   'base' → spawned at match start, 2 per enemy lane, guards approach
//   'point' → player-built on a captured point's build slot
//   'field' → temporary (Engineer-dropped, not implemented yet)
export type TurretKind = 'base' | 'point' | 'field';

// v2 Slice 4 — Normies Shield Wall stance
export type Stance = 'normal' | 'shield_wall';

// Batch B — per-squad tactical stance (independent from Normies Shield Wall)
// Aggressive — current behavior (chase enemies, push to lane endpoint)
// Hold       — stop at the first enemy turret or capture point reached
// Patrol     — walk back and forth across controlled points in this lane
export type SquadStance = 'aggressive' | 'hold' | 'patrol';

// v2 Slice 4 — OGs Pylon / Warp-In (simplified: next 3 squads spawn here)
export interface Pylon {
  id: number;
  side: Side;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  // Remaining "squad charges" — each squad spawning here consumes 1.
  // Zero means pylon is a passive structure (can still be attacked).
  spawnCooldown: number;
}

// Batch A — Buff rune shrines.
// Two of them sit in the jungle. Every 90s one activates (glows). A unit
// standing on it channels for 6s — if channel completes uninterrupted,
// the channeler's team gets a 60s team-wide buff (ATK or ARMOR).
export type RuneBuffKind = 'atk' | 'armor';
export interface BuffRune {
  id: number;
  x: number;
  y: number;
  // Active = glowing and contestable; inactive = cooling down
  active: boolean;
  cooldown: number;        // seconds until next activation (when not active)
  // Channel progress 0..6 by the side currently channeling
  channelerSide: Side | null;
  channelProgress: number;
  // Which buff does this rune grant when claimed — cycles each spawn
  buffKind: RuneBuffKind;
}

// v2 Slice 6 — jungle camps (neutral creep camps, drop Biomass on kill)
export interface JungleCamp {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  // Which side dealt the killing blow; untouched before death
  killedBy: Side | null;
  biomassReward: number;
  // Respawn timer — when alive, cooldown = 0; when dead, counts down to respawn
  respawnTimer: number;
  // Flavor: "big" camps drop more biomass, "small" are quick-clears
  tier: 'small' | 'big';
}

export interface Turret {
  id: number;
  side: Side;         // who owns it — enemies attack the other side's turrets
  kind: TurretKind;
  race: Race;         // flavor: terran=gun-bunker, zerg=spine, protoss=cannon
  x: number;
  y: number;
  lane: LaneId;
  hp: number;
  maxHp: number;
  range: number;
  dmg: number;
  attackSpeed: number; // attacks per second
  cooldown: number;    // seconds until next shot
  // v2 Slice 2: turrets have armor type — 'shielded' by default
  // (vulnerable to siege, resistant to normal damage)
  armorType: ArmorType;
  damageType: DamageType;  // what they shoot — usually 'normal'
  // Which point (if any) this turret is anchored to — when the point
  // flips ownership, a 'point' turret starts to decay. Base turrets
  // have pointId = -1.
  pointId: number;
  decayTimer: number;  // seconds remaining before decay destroys it (10s standard)
}

// --- Bases ---
export interface Base {
  side: Side;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  buildings: Building[];
  productionTimer: number;      // next squad countdown
  upgrades: Upgrades;
  heroSpawned: boolean;
  heroCooldown: number;         // ability cooldown remaining
  heroId: string | null;
  // -1 means no timer (hero alive or never summoned).
  // Positive value = seconds remaining until auto-respawn.
  heroRespawnTimer: number;
}

export interface Building {
  id: string;
  kind: 'barracks' | 'factory' | 'starport' | 'upgrades' | 'hero_altar';
  name: string;
}

export interface Upgrades {
  attack: number;   // 0..3
  armor: number;    // 0..3
  speed: number;    // 0..3
  income: number;   // 0..3
}

// --- Projectiles (turrets, ranged VFX) ---
export interface Projectile {
  id: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  targetId: number | null;
  dmg: number;
  damageType: DamageType;  // v2 Slice 2
  side: Side;
  speed: number;
  color: string;
  life: number;
}

// --- Floating VFX ---
export interface Vfx {
  id: number;
  x: number;
  y: number;
  kind: 'hit' | 'capture' | 'text' | 'spark' | 'muzzle' | 'gib' | 'smoke' | 'blast' | 'lightning' | 'heal';
  life: number;
  maxLife: number;
  text?: string;
  color?: string;
  vx?: number;
  vy?: number;
}

// --- Match state ---
export type MatchPhase = 'menu' | 'playing' | 'win' | 'lose';

// --- Dragon — neutral pit objective like Rosh/Dragon in DotA ---
// Spawns at center of map; team that kills it gets bonus resources + temporary
// damage buff for all their units. Respawns periodically if killed.
export interface Dragon {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;  // seconds until respawn (only matters while dead)
  // HP dealt by each side — winner of the kill gets the reward
  dmgByPlayer: number;
  dmgByEnemy: number;
}

// Team-level buff from killing dragon
export interface TeamBuff {
  damageMult: number;    // 1.0 = no buff
  remaining: number;     // seconds
}

// Event stream for the live log in the right-hand HUD column
export type LogKind = 'capture' | 'lost' | 'tech' | 'hero' | 'dragon';

export interface LogEntry {
  t: number;           // match time (seconds) when the event fired
  kind: LogKind;
  msg: string;
}

export interface MatchState {
  phase: MatchPhase;
  time: number;
  maxTime: number;
  // Race/resources for backwards compat — legacy single-commander API
  playerRace: Race;
  enemyRace: Race;
  // NEW: commander-per-lane model. commanders[0] side==='player' isHuman===true
  //      is "you". Other player-side commanders are AI allies. All enemy-side
  //      commanders are AI. In solo regime there's 1 per side; duo 2; trio 3.
  commanders: Commander[];
  // Map regime runtime data
  regimeId: string;
  laneYs: number[];
  pointXs: number[];
  corridorXs: number[];     // vertical flanking corridor positions
  laneCount: number;
  pointsPerLane: number;
  // Aggregated team resources (sum of commanders' resources) for win condition
  // Resources — v2 Slice 6 — 3 parallel stockpiles per side.
  // Gold (playerResources): baseline currency from points + base income.
  // Biomass: harvested from jungle camps, gates Tier 2 and heavier units.
  // Shard: dropped by objectives (dragon) + slow trickle, gates Tier 3 + heroes.
  playerResources: number;     // "Gold"
  playerBiomass: number;
  playerShard: number;
  enemyResources: number;
  enemyBiomass: number;
  enemyShard: number;
  nextUnitId: number;
  nextSquadId: number;
  nextVfxId: number;
  units: Unit[];
  squads: Squad[];
  points: CapturePoint[];
  playerBase: Base;
  enemyBase: Base;
  projectiles: Projectile[];
  vfx: Vfx[];
  // v2: first-class turrets on the map
  turrets: Turret[];
  nextTurretId: number;
  // v2 Slice 4 — OGs pylons
  pylons: Pylon[];
  nextPylonId: number;
  // v2 Slice 6 — jungle camps (neutral biomass sources)
  jungleCamps: JungleCamp[];
  nextJungleCampId: number;
  // Batch A — rune shrines on the jungle map
  runes: BuffRune[];
  nextRuneId: number;
  // Batch A — per-side active rune buffs (bonuses for 60s after claim)
  playerRuneBuff: { atkBonus: number; armorBonus: number; remaining: number };
  enemyRuneBuff:  { atkBonus: number; armorBonus: number; remaining: number };
  // Batch A — Abathur MUTATE hero ult grants a permanent +maxHp bonus
  playerTeamMaxHpBonus: number;
  enemyTeamMaxHpBonus: number;
  // Batch A — Jerome YIELD CURVE hero ult freezes enemy gold income
  playerEconFreeze: number;  // seconds remaining where PLAYER's income is frozen
  enemyEconFreeze: number;
  // Batch A — Normies Drop Pod cooldown (player/enemy shared between races, but
  // only Normies can actually use it — others ignore)
  playerDropPodCd: number;
  enemyDropPodCd: number;
  selectedSquadId: number | null;
  nextPlayerLane: LaneId;
  heroSelectOpen: boolean;
  soundOn: boolean;
  shake: number;
  // Neutral dragon + team buffs from killing it
  dragon: Dragon;
  playerBuff: TeamBuff;
  enemyBuff: TeamBuff;
  // Live event feed displayed in the right-column HUD
  log: LogEntry[];
}
