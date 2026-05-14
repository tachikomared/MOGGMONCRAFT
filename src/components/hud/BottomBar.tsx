import React from 'react';
import type { MatchState, LaneId, Race } from '../../types/game';
import {
  UPGRADE_COST, BARRACKS_EXTRA_COST, HERO_ALTAR_COST, TURRET_UPGRADE_COST,
  HERO_ALTAR_SHARD_COST,
} from '../../game/constants';
import { getRace } from '../../game/races';
import { HeroAvatar } from './factions';
import { getUpgradeTierCost, getUpgradeTierExtraCost } from '../../game/engine';

// ============== Lane picker ==============

function laneLabels(laneCount: number): string[] {
  if (laneCount === 2) return ['NORTH', 'SOUTH'];
  if (laneCount === 3) return ['TOP', 'MID', 'BOT'];
  if (laneCount === 4) return ['L1', 'L2', 'L3', 'L4'];
  return new Array(laneCount).fill(0).map((_, i) => `L${i + 1}`);
}

// Compute pressure per lane: -1..+1 based on (player units - enemy units) / 20
function lanePressure(state: MatchState, lane: LaneId): number {
  let p = 0, e = 0;
  for (const u of state.units) {
    if (u.lane !== lane) continue;
    if (u.side === 'player') p++;
    else e++;
  }
  const diff = p - e;
  return Math.max(-1, Math.min(1, diff / 20));
}

// Per-point owner mini-char for the lane diagram
function pointOwner(state: MatchState, lane: LaneId, idx: number): 'p' | 'e' | 'b' | 'n' {
  const lanePoints = state.points.filter(pt => pt.lane === lane)
    .sort((a, b) => a.x - b.x);
  const p = lanePoints[idx];
  if (!p) return 'n';
  if (p.owner === 'player') return 'p';
  if (p.owner === 'enemy') return 'e';
  // contested: progress != 0 and owner neutral
  if (p.captureProgress !== 0) return 'b';
  return 'n';
}

// Squad ETA for a given commander/lane — pull from productionTimer on
// whichever commander's home lane matches (or the first alive one if it's
// the "shared" player squad, lane not attached to specific commander)
function squadEta(state: MatchState): number {
  const human = state.commanders.find(c => c.isHuman && !c.eliminated);
  if (!human) return 9;
  return Math.max(0, human.base.productionTimer);
}

function MiniLaneDiagram({ state, lane }: { state: MatchState; lane: LaneId }) {
  const pointsPerLane = state.pointsPerLane;
  return (
    <div className="vis">
      <div className="mini-b"/>
      <div className="mini-bar"/>
      {Array.from({ length: pointsPerLane }).map((_, i) => (
        <React.Fragment key={i}>
          <div className={`mini-pt ${pointOwner(state, lane, i)}`}/>
          {i < pointsPerLane - 1 && <div className="mini-bar"/>}
        </React.Fragment>
      ))}
      <div className="mini-bar"/>
      <div className="mini-b e"/>
    </div>
  );
}

interface LanePickerProps {
  state: MatchState;
  onPickLane: (lane: LaneId) => void;
}

function LanePicker({ state, onPickLane }: LanePickerProps) {
  const labels = laneLabels(state.laneCount);
  const eta = squadEta(state);

  // Next-squad composition preview: pull from player race + tier, 1 unit pixel per member
  const human = state.commanders.find(c => c.isHuman);
  const tier = human?.tier ?? 1;
  const cfg = getRace(state.playerRace);
  const nextSquadSize = cfg.squadSize;
  // Rough pool mapping for preview
  const previewKinds: Array<'ranged' | 'melee' | 'tank'> = [];
  for (let i = 0; i < nextSquadSize; i++) {
    const arche = cfg.unitPool[i % cfg.unitPool.length];
    if (arche.role === 'melee') previewKinds.push('melee');
    else if (arche.role === 'tank' || arche.role === 'anti_armor') previewKinds.push('tank');
    else previewKinds.push('ranged');
  }

  // v2 Slice 2: summarize damage types in the queue composition so the
  // player can quickly read e.g. "PIERCING · SIEGE" and decide if they
  // can break through a shielded turret line.
  const dmgCounts: Record<string, number> = {};
  for (let i = 0; i < nextSquadSize; i++) {
    const arche = cfg.unitPool[i % cfg.unitPool.length];
    dmgCounts[arche.damageType] = (dmgCounts[arche.damageType] || 0) + 1;
  }
  const dmgSummary = Object.entries(dmgCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t.toUpperCase())
    .join(' · ');

  return (
    <div className="bblock lane-picker">
      <div className="bblock-head">
        <div className="title">▸ DEPLOY · NEXT SQUAD</div>
        <div className="hint">press {labels.map((_, i) => i + 1).join('·')}</div>
      </div>
      <div className="lane-deploy">
        {labels.map((name, i) => {
          const pressure = lanePressure(state, i);
          const label = pressure > 0.2 ? 'ADVANCING' : pressure < -0.2 ? 'LOSING' : 'CONTESTED';
          const active = state.nextPlayerLane === i;
          return (
            <button
              key={i}
              className={`lane-row ${active ? 'active' : ''}`}
              onClick={() => onPickLane(i)}
            >
              <div className="key">{i + 1}</div>
              <div style={{ display: 'grid', gap: 3 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{
                    fontFamily: "'Press Start 2P', monospace",
                    fontSize: 8, letterSpacing: '0.2em',
                    color: 'var(--accent)',
                  }}>{name}</span>
                  <span style={{ fontSize: 9, color: 'var(--ink-mute)', letterSpacing: '0.1em' }}>LANE</span>
                </div>
                <MiniLaneDiagram state={state} lane={i}/>
              </div>
              <div className="meta">
                <div>{label}</div>
                <div style={{ color: 'var(--ink-mute)', fontSize: 9, marginTop: 2 }}>
                  ETA {eta.toFixed(1)}s
                </div>
              </div>
            </button>
          );
        })}
      </div>
      <div className="lane-next">
        <div className="label">QUEUE</div>
        <div className="squad-preview">
          {previewKinds.map((k, i) => (
            <div key={i} className={`pix ${k}`}/>
          ))}
          <span style={{ fontSize: 9, color: 'var(--ink-mute)', marginLeft: 8, letterSpacing: '0.06em' }}>
            {nextSquadSize} · T{tier}
          </span>
        </div>
        <div style={{
          fontFamily: "'Press Start 2P', monospace",
          fontSize: 7, letterSpacing: '0.15em',
          color: 'var(--gold)', marginTop: 4,
        }} title="Damage types in this squad — read the matrix vs turret/unit armor">
          {dmgSummary}
        </div>
        <div className="cd">
          <div className="ring"/>
          {eta.toFixed(1)}s
        </div>
      </div>
    </div>
  );
}

// ============== Build deck ==============

export type BuyAction =
  | 'tier' | 'barracks' | 'altar'
  | 'upgrade_attack' | 'upgrade_armor' | 'upgrade_speed' | 'upgrade_income'
  | 'stance' | 'pylon' | 'drop_pod';  // Batch A

interface BuildCardDef {
  id: BuyAction;
  name: string;
  icon: string;
  desc: string;
  hotkey: string;
  max: number;
  tier: (s: MatchState) => number;
  cost: (s: MatchState) => number | null;  // gold cost; null = maxed
  // v2 Slice 6 — optional biomass + shard requirement beyond gold
  extraCost?: (s: MatchState) => { biomass?: number; shard?: number };
  show?: (s: MatchState) => boolean;
}

const BUILD_DECK: BuildCardDef[] = [
  {
    id: 'tier', name: 'TECH TIER', icon: '⌬',
    desc: 'Unlock T2 armor → T3 air · needs biomass/shard', hotkey: 'T', max: 3,
    tier: s => s.commanders.find(c => c.isHuman)?.tier ?? 1,
    cost: s => getUpgradeTierCost(s),
    extraCost: s => getUpgradeTierExtraCost(s),
  },
  {
    id: 'barracks', name: 'BARRACKS', icon: '▣',
    desc: 'Extra barracks — faster squad production', hotkey: 'B', max: 3,
    tier: s => s.playerBase.buildings.filter(b => b.kind === 'barracks').length,
    cost: s => {
      const n = s.playerBase.buildings.filter(b => b.kind === 'barracks').length;
      return n >= 3 ? null : BARRACKS_EXTRA_COST;
    },
  },
  // v2 Slice 4 — NORMIES Shield Wall stance toggle
  {
    id: 'stance', name: 'SHIELD WALL', icon: '▥',
    desc: 'Toggle stance: slower but tougher + longer range', hotkey: 'S', max: 1,
    tier: s => (s.commanders.find(c => c.isHuman)?.stance === 'shield_wall' ? 1 : 0),
    cost: () => 0,
    show: s => s.playerRace === 'terran',
  },
  // v2 Slice 4 — OGs Pylon deploy (one-shot, opens placement mode)
  {
    id: 'pylon', name: 'PYLON', icon: '◈',
    desc: 'Click to deploy pylon — next 3 squads warp in there', hotkey: 'P', max: 1,
    tier: s => (s.commanders.find(c => c.isHuman)?.pylonPlaced ? 1 : 0),
    cost: s => (s.commanders.find(c => c.isHuman)?.pylonPlaced ? null : 0),
    show: s => s.playerRace === 'protoss',
  },
  // Batch A — NORMIES Drop Pod
  {
    id: 'drop_pod', name: 'DROP POD', icon: '✈',
    desc: 'Click to drop a squad anywhere · 150 gold · 70s CD', hotkey: 'D', max: 1,
    tier: s => s.playerDropPodCd > 0 ? 1 : 0,
    cost: s => s.playerDropPodCd > 0 ? null : 150,
    show: s => s.playerRace === 'terran',
  },
  {
    id: 'upgrade_attack', name: 'ATTACK', icon: '⚔',
    desc: '+15% unit damage per tier', hotkey: '+', max: 3,
    tier: s => s.playerBase.upgrades.attack,
    cost: s => UPGRADE_COST[s.playerBase.upgrades.attack] ?? null,
  },
  {
    id: 'upgrade_armor', name: 'ARMOR', icon: '⛨',
    desc: '+12% unit HP per tier', hotkey: '+', max: 3,
    tier: s => s.playerBase.upgrades.armor,
    cost: s => UPGRADE_COST[s.playerBase.upgrades.armor] ?? null,
  },
  {
    id: 'upgrade_speed', name: 'SPEED', icon: '⌁',
    desc: '+10% move and attack speed', hotkey: '+', max: 3,
    tier: s => s.playerBase.upgrades.speed,
    cost: s => UPGRADE_COST[s.playerBase.upgrades.speed] ?? null,
  },
  {
    id: 'upgrade_income', name: 'ECON', icon: '◉',
    desc: '+2/s income per tier', hotkey: 'R', max: 3,
    tier: s => s.playerBase.upgrades.income,
    cost: s => UPGRADE_COST[s.playerBase.upgrades.income] ?? null,
  },
  {
    id: 'altar', name: 'HERO ALTAR', icon: '✦',
    desc: `Summon a hero champion · needs ${HERO_ALTAR_SHARD_COST} shards`, hotkey: 'H', max: 1,
    tier: s => s.playerBase.buildings.some(b => b.kind === 'hero_altar') ? 1 : 0,
    cost: s => s.playerBase.buildings.some(b => b.kind === 'hero_altar') ? null : HERO_ALTAR_COST,
    extraCost: s => s.playerBase.buildings.some(b => b.kind === 'hero_altar')
      ? {} : { shard: HERO_ALTAR_SHARD_COST },
  },
];

// Silence "unused" for TURRET_UPGRADE_COST — we keep it referenced to document
// the current cost in case it's later surfaced in-card.
void TURRET_UPGRADE_COST;

function BuildCard({
  def, state, onBuy,
}: { def: BuildCardDef; state: MatchState; onBuy: (a: BuyAction) => void }) {
  const tier = def.tier(state);
  const cost = def.cost(state);
  const extra = def.extraCost ? def.extraCost(state) : {};
  const needBio = extra.biomass ?? 0;
  const needShard = extra.shard ?? 0;
  const maxed = cost == null;
  const goldOk = cost != null && state.playerResources >= cost;
  const bioOk = state.playerBiomass >= needBio;
  const shardOk = state.playerShard >= needShard;
  const affordable = cost != null && goldOk && bioOk && shardOk;
  const locked = !maxed && !affordable;
  const cls = [
    'bcard',
    affordable && 'ready',
    maxed && 'maxed',
    locked && 'locked',
  ].filter(Boolean).join(' ');

  return (
    <button
      className={cls}
      onClick={() => { if (affordable) onBuy(def.id); }}
      title={def.desc}
      disabled={!affordable}
    >
      <div className="hotkey">{def.hotkey}</div>
      <div className="bcard-icon">{def.icon}</div>
      <div className="name">{def.name}</div>
      <div className="progress-dots">
        {Array.from({ length: def.max }).map((_, i) => (
          <div key={i} className={`dot ${i < tier ? 'filled' : ''}`}/>
        ))}
      </div>
      <div className="row">
        <div className="cost">
          {maxed ? (
            <span style={{ color: 'var(--gold)' }}>
              {def.id === 'stance' ? 'ON'
                : def.id === 'pylon' ? 'PLACED'
                : def.id === 'drop_pod' ? `${Math.ceil(state.playerDropPodCd)}s`
                : 'MAX'}
            </span>
          ) : cost === 0 ? (
            <span style={{ color: 'var(--accent)' }}>
              {def.id === 'stance' ? (tier === 1 ? 'DROP' : 'FORM') :
               def.id === 'pylon' ? 'DEPLOY' : 'READY'}
            </span>
          ) : (
            <span style={{ fontSize: 9, lineHeight: 1.2, textAlign: 'right' }}>
              <span style={{ color: goldOk ? 'inherit' : '#ff6a7a' }}>◈{cost}</span>
              {needBio > 0 && (
                <><br/><span style={{ color: bioOk ? '#80ff80' : '#ff6a7a' }}>☘{needBio}</span></>
              )}
              {needShard > 0 && (
                <><br/><span style={{ color: shardOk ? '#c080ff' : '#ff6a7a' }}>◆{needShard}</span></>
              )}
            </span>
          )}
        </div>
        <div className="tier">{def.max > 1 ? `T${tier}/${def.max}` : tier ? '✓' : '—'}</div>
      </div>
    </button>
  );
}

interface BuildDeckProps {
  state: MatchState;
  onBuy: (a: BuyAction) => void;
}

function BuildDeck({ state, onBuy }: BuildDeckProps) {
  return (
    <div className="bblock build-deck">
      <div className="bblock-head">
        <div className="title">⌬ COMMAND DECK · TECH &amp; ECON</div>
        <div className="hint">hover for details</div>
      </div>
      <div className="build-grid">
        {BUILD_DECK.filter(card => !card.show || card.show(state)).map(card => (
          <BuildCard key={card.id} def={card} state={state} onBuy={onBuy}/>
        ))}
      </div>
    </div>
  );
}

// ============== Hero cluster ==============

// Approximate XP as time-based progress toward hero respawn or altar-build
function estimateHeroLevel(state: MatchState): number {
  // simple: level grows every 60s elapsed, capped at 9
  return Math.min(9, 1 + Math.floor(state.time / 60));
}

interface HeroClusterProps {
  state: MatchState;
  onHeroAbility: () => void;
  onHeroAbilitySlot?: (slot: number) => void;  // v2 Slice 5 — Q/W/E
}

function HeroCluster({ state, onHeroAbility, onHeroAbilitySlot }: HeroClusterProps) {
  const human = state.commanders.find(c => c.isHuman);
  const race: Race = state.playerRace;
  const cfg = getRace(race);
  const heroCfg = state.playerBase.heroId
    ? cfg.hero.find(h => h.id === state.playerBase.heroId) ?? null
    : null;

  const altarBuilt = state.playerBase.buildings.some(b => b.kind === 'hero_altar');
  const spawned = state.playerBase.heroSpawned;

  // Find the hero unit in play to read HP + level + XP + per-slot CDs
  const heroUnit = state.units.find(u => u.isHero && u.side === 'player' && u.commanderId === human?.id);
  const heroHp = heroUnit ? Math.max(0, Math.floor(heroUnit.hp)) : (heroCfg?.hp ?? 0);
  const heroMax = heroUnit ? heroUnit.maxHp : (heroCfg?.hp ?? 1);
  const hpPct = heroMax > 0 ? (heroHp / heroMax) * 100 : 0;

  // v2 Slice 5 — real XP/level from the hero unit, fall back to time heuristic
  const level = heroUnit?.heroLevel ?? estimateHeroLevel(state);
  const heroXp = heroUnit?.heroXp ?? 0;
  const xpIntoLevel = heroXp % 30;
  const xpPct = level >= 6 ? 100 : (xpIntoLevel / 30) * 100;

  // Placeholder while altar isn't built — unchanged single-button view
  if (!altarBuilt) {
    return (
      <div className="bblock hero-cluster">
        <div className="hero-portrait">
          <div className="avatar"><HeroAvatar race={race}/></div>
          <div className="level">—</div>
        </div>
        <div className="hero-content">
          <div className="hero-name">
            NO CHAMPION
            <span className="title">// build the Hero Altar to summon</span>
          </div>
          <div className="hero-vitals">
            <div className="hero-vital hp">
              <div className="cap">HP</div>
              <div className="bar"><span style={{ width: '0%' }}/></div>
              <div className="val">— / —</div>
            </div>
            <div className="hero-vital xp">
              <div className="cap">XP</div>
              <div className="bar"><span style={{ width: '0%' }}/></div>
              <div className="val">LVL —</div>
            </div>
          </div>
          <button className="ability-btn cd" disabled>
            <div className="ability-icon">✦</div>
            <div className="ability-info">
              <div className="name">NO ABILITY</div>
              <div className="desc">Build an altar first — costs {HERO_ALTAR_COST} res.</div>
              <div className="footer">
                <span className="kbd">SPACE</span>
                <span className="cd-val">LOCKED</span>
              </div>
            </div>
          </button>
        </div>
      </div>
    );
  }

  const name = heroCfg?.name ?? 'CHOOSE HERO';
  const title = heroCfg?.title ?? '// altar built · awaiting pick';
  const abilities = heroCfg?.abilities ?? [];
  const cds = heroUnit?.abilityCooldowns ?? abilities.map(() => 0);

  return (
    <div className="bblock hero-cluster">
      <div className="hero-portrait">
        <div className="avatar"><HeroAvatar race={race} heroId={state.playerBase.heroId}/></div>
        <div className="level">LVL {level}</div>
      </div>
      <div className="hero-content">
        <div className="hero-name">
          {name}
          <span className="title">{title}</span>
        </div>
        <div className="hero-vitals">
          <div className="hero-vital hp">
            <div className="cap">HP</div>
            <div className="bar"><span style={{ width: `${hpPct}%` }}/></div>
            <div className="val">
              {heroUnit ? `${heroHp} / ${heroMax}` : (state.playerBase.heroRespawnTimer > 0
                ? `RESPAWN ${Math.ceil(state.playerBase.heroRespawnTimer)}s`
                : `— / —`)}
            </div>
          </div>
          <div className="hero-vital xp">
            <div className="cap">XP</div>
            <div className="bar"><span style={{ width: `${xpPct}%` }}/></div>
            <div className="val">LVL {level}{level < 6 ? ` · ${Math.floor(xpIntoLevel)}/30s` : ' MAX'}</div>
          </div>
        </div>
        {/* v2 Slice 5 — Q/W/E ability strip */}
        {abilities.length >= 3 ? (
          <div style={{ display: 'grid', gridTemplateColumns: abilities.length >= 4 ? '1fr 1fr 1fr 1fr' : '1fr 1fr 1fr', gap: 6 }}>
            {abilities.slice(0, 4).map((ab, i) => {
              const cd = cds[i] ?? 0;
              const maxCd = ab.cooldown;
              const ready = heroUnit != null && cd <= 0;
              const cdPct = maxCd > 0 ? Math.max(0, Math.min(100, (cd / maxCd) * 100)) : 0;
              return (
                <button
                  key={i}
                  className={`ability-btn ${ready ? 'ready' : 'cd'}`}
                  onClick={() => onHeroAbilitySlot?.(i)}
                  disabled={!ready}
                  style={{
                    ['--cd-pct' as string]: `${cdPct}%`,
                    padding: '6px 8px',
                    minHeight: 60,
                  } as React.CSSProperties}
                  title={ab.desc}
                >
                  <div style={{
                    fontFamily: "'Press Start 2P', monospace",
                    fontSize: 9, letterSpacing: '0.15em',
                    color: 'var(--gold)',
                  }}>{ab.slot}</div>
                  <div className="ability-info" style={{ textAlign: 'left' }}>
                    <div className="name" style={{ fontSize: 8, lineHeight: 1.2 }}>{ab.name.toUpperCase()}</div>
                    <div className="footer" style={{ marginTop: 4 }}>
                      <span className="kbd">{ab.slot}</span>
                      <span className="cd-val">{ready ? 'RDY' : `${Math.ceil(cd)}s`}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          // fallback: legacy single-button hero (shouldn't happen with v2-s5 races)
          <button
            className="ability-btn cd"
            onClick={onHeroAbility}
            disabled={!spawned}
          >
            <div className="ability-icon">✦</div>
            <div className="ability-info">
              <div className="name">{heroCfg?.abilityName ?? '—'}</div>
              <div className="desc">{heroCfg?.abilityDesc ?? '—'}</div>
            </div>
          </button>
        )}
      </div>
    </div>
  );
}

// ============== BottomBar composition ==============

export interface BottomBarProps {
  state: MatchState;
  onPickLane: (lane: LaneId) => void;
  onBuy: (a: BuyAction) => void;
  onHeroAbility: () => void;
  onHeroAbilitySlot?: (slot: number) => void;  // v2 Slice 5
}

export function BottomBar(props: BottomBarProps) {
  return (
    <div className="bottombar">
      <LanePicker state={props.state} onPickLane={props.onPickLane}/>
      <BuildDeck state={props.state} onBuy={props.onBuy}/>
      <HeroCluster state={props.state} onHeroAbility={props.onHeroAbility} onHeroAbilitySlot={props.onHeroAbilitySlot}/>
    </div>
  );
}
