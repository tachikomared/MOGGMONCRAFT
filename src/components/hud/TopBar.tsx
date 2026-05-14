import type { MatchState, Commander } from '../../types/game';
import { RESOURCE_CAP } from '../../game/constants';
import { FactionSigil, FACTION_META } from './factions';

interface TopBarProps {
  state: MatchState;
  muted: boolean;
  onToggleMute: () => void;
  onQuit: () => void;
}

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// Compute income for a side by summing what the engine passively awards per second.
// Mirrors logic in engine updateEconomy at a high level — enough for a UI indicator.
function estimateIncome(state: MatchState, side: 'player' | 'enemy'): number {
  const points = state.points.filter(p => p.owner === side);
  const basePts = points.length * 2; // POINT_INCOME
  const outposts = points.filter(p => p.hasOutpost).length * 3; // OUTPOST_INCOME
  // roughly 4/s base passive per alive commander (BASE_INCOME)
  const alive = state.commanders.filter(c => c.side === side && !c.eliminated).length;
  const base = alive * 4;
  // rubber-band if team lost a commander
  const total = alive;
  const teamSize = state.commanders.filter(c => c.side === side).length;
  const rubber = total < teamSize && total > 0 ? 1.25 : 1.0;
  return Math.round((basePts + outposts + base) * rubber);
}

function Crest({ state, side }: { state: MatchState; side: 'player' | 'enemy' }) {
  const race = side === 'player' ? state.playerRace : state.enemyRace;
  const meta = FACTION_META[race];
  const color = race === 'terran' ? 'var(--f-terran)' : race === 'zerg' ? 'var(--f-zerg)' : 'var(--f-protoss)';
  return (
    <div className="faction-crest" style={{ color }}>
      <div className="sigil"><FactionSigil race={race}/></div>
      <div className="label">
        {meta.name}
        <div className="sub">{meta.sub}</div>
      </div>
    </div>
  );
}

function ClashTimer({ time, maxTime }: { time: number; maxTime: number }) {
  const remaining = Math.max(0, maxTime - time);
  const pct = Math.min(1, time / maxTime);
  const ticks = 6;
  const cur = Math.min(ticks - 1, Math.floor(pct * ticks));
  return (
    <div className="clash-timer">
      <div className="caption">CLASH TIME</div>
      <div className="big">{formatTime(remaining)}</div>
      <div className="phase">
        {Array.from({ length: ticks }).map((_, i) => (
          <div
            key={i}
            className={`tick ${i < cur ? 'done' : i === cur ? 'active' : ''}`}
          />
        ))}
      </div>
    </div>
  );
}

export function TopBar({ state, muted, onToggleMute, onQuit }: TopBarProps) {
  const playerPts = state.points.filter(p => p.owner === 'player').length;
  const enemyPts = state.points.filter(p => p.owner === 'enemy').length;
  const totalPts = state.points.length;

  const pIncome = estimateIncome(state, 'player');
  const eIncome = estimateIncome(state, 'enemy');

  // Aggregate base HP across all alive commanders (shows team health)
  const playerBaseHp = state.commanders.filter(c => c.side === 'player')
    .reduce((sum, c) => sum + Math.max(0, c.base.hp), 0);
  const playerBaseMax = state.commanders.filter(c => c.side === 'player')
    .reduce((sum, c) => sum + c.base.maxHp, 0);
  const enemyBaseHp = state.commanders.filter(c => c.side === 'enemy')
    .reduce((sum, c) => sum + Math.max(0, c.base.hp), 0);
  const enemyBaseMax = state.commanders.filter(c => c.side === 'enemy')
    .reduce((sum, c) => sum + c.base.maxHp, 0);

  const pBuff = state.playerBuff.remaining > 0;
  const eBuff = state.enemyBuff.remaining > 0;

  return (
    <div className="topbar">
      <div className="tb-side">
        <Crest state={state} side="player"/>

        <div className={`res-chip ${pBuff ? 'buffed' : ''}`}>
          <div className="ico">◈</div>
          <div className="cap">GOLD · CAP {RESOURCE_CAP}</div>
          <div className="val">{Math.floor(state.playerResources)}</div>
          <div className="rate">+{pIncome}/s</div>
          <div className="hpbar"><span style={{ width: `${(state.playerResources / RESOURCE_CAP) * 100}%` }}/></div>
        </div>

        {/* v2 Slice 6 — Biomass + Shard chips */}
        <div className="res-chip" style={{ ['--chip-accent' as string]: '#80ff80' } as React.CSSProperties}>
          <div className="ico" style={{ color: '#80ff80' }}>☘</div>
          <div className="cap">BIOMASS · T2 cost 20</div>
          <div className="val" style={{ color: '#a0ffa0' }}>{Math.floor(state.playerBiomass)}</div>
          <div className="rate" style={{ color: '#80d080' }}>farm camps</div>
          <div className="hpbar"><span style={{ width: `${Math.min(100, (state.playerBiomass / 200) * 100)}%`, background: '#60d060' }}/></div>
        </div>

        <div className="res-chip" style={{ ['--chip-accent' as string]: '#c080ff' } as React.CSSProperties}>
          <div className="ico" style={{ color: '#c080ff' }}>◆</div>
          <div className="cap">SHARDS · T3 cost 15</div>
          <div className="val" style={{ color: '#e0a0ff' }}>{Math.floor(state.playerShard)}</div>
          <div className="rate" style={{ color: '#a080c0' }}>slay dragon</div>
          <div className="hpbar"><span style={{ width: `${Math.min(100, (state.playerShard / 100) * 100)}%`, background: '#a040c0' }}/></div>
        </div>

        <div className="res-chip">
          <div className="ico">▲</div>
          <div className="cap">CAPTURED of {totalPts}</div>
          <div className="val">{playerPts}<small> / {totalPts}</small></div>
        </div>

        {/* Batch A — Rune buff indicator (only shown when active) */}
        {state.playerRuneBuff.remaining > 0 && (
          <div className="res-chip" style={{
            border: `1px solid ${state.playerRuneBuff.atkBonus > 0 ? '#ffd040' : '#60c0ff'}`,
            boxShadow: `0 0 10px ${state.playerRuneBuff.atkBonus > 0 ? '#ffd04080' : '#60c0ff80'}`,
          }}>
            <div className="ico" style={{
              color: state.playerRuneBuff.atkBonus > 0 ? '#ffd040' : '#60c0ff'
            }}>
              {state.playerRuneBuff.atkBonus > 0 ? '⚔' : '⛨'}
            </div>
            <div className="cap">RUNE BUFF</div>
            <div className="val" style={{
              color: state.playerRuneBuff.atkBonus > 0 ? '#ffd040' : '#60c0ff'
            }}>
              {state.playerRuneBuff.atkBonus > 0 ? `+${Math.round(state.playerRuneBuff.atkBonus * 100)}% ATK` : `+${Math.round(state.playerRuneBuff.armorBonus * 100)}% ARM`}
            </div>
            <div className="rate">{Math.ceil(state.playerRuneBuff.remaining)}s left</div>
          </div>
        )}

        <div className="res-chip base">
          <div className="ico">❤</div>
          <div className="cap">BASE INTEGRITY</div>
          <div className="val">{playerBaseHp}</div>
          <div className="hpbar">
            <span style={{ width: playerBaseMax > 0 ? `${(playerBaseHp / playerBaseMax) * 100}%` : '0%' }}/>
          </div>
        </div>
      </div>

      <ClashTimer time={state.time} maxTime={state.maxTime}/>

      <div className="tb-side right">
        <div className="res-chip enemy base">
          <div className="ico">❤</div>
          <div className="cap">BASE INTEGRITY</div>
          <div className="val">{enemyBaseHp}</div>
          <div className="hpbar">
            <span style={{ width: enemyBaseMax > 0 ? `${(enemyBaseHp / enemyBaseMax) * 100}%` : '0%' }}/>
          </div>
        </div>

        <div className="res-chip enemy">
          <div className="ico">▲</div>
          <div className="cap">CAPTURED of {totalPts}</div>
          <div className="val">{enemyPts}<small> / {totalPts}</small></div>
        </div>

        <div className={`res-chip enemy ${eBuff ? 'buffed' : ''}`}>
          <div className="ico">◈</div>
          <div className="cap">GOLD · CAP {RESOURCE_CAP}</div>
          <div className="val">{Math.floor(state.enemyResources)}</div>
          <div className="rate">+{eIncome}/s</div>
          <div className="hpbar"><span style={{ width: `${(state.enemyResources / RESOURCE_CAP) * 100}%` }}/></div>
        </div>

        <div className="res-chip enemy">
          <div className="ico" style={{ color: '#80ff80' }}>☘</div>
          <div className="cap">BIOMASS</div>
          <div className="val" style={{ color: '#a0ffa0' }}>{Math.floor(state.enemyBiomass)}</div>
        </div>

        <div className="res-chip enemy">
          <div className="ico" style={{ color: '#c080ff' }}>◆</div>
          <div className="cap">SHARDS</div>
          <div className="val" style={{ color: '#e0a0ff' }}>{Math.floor(state.enemyShard)}</div>
        </div>

        <Crest state={state} side="enemy"/>

        <button className="tb-icon-btn" onClick={onToggleMute} title="Toggle sound (M)">
          {muted ? '✕' : '♪'}
        </button>
        <button className="tb-icon-btn" onClick={onQuit} title="Quit match">✕</button>
      </div>
    </div>
  );
}

// ============== RosterStrip ==============

function RChip({ c, isPlayerSide }: { c: Commander; isPlayerSide: boolean }) {
  const hpPct = Math.max(0, (c.base.hp / c.base.maxHp) * 100);
  const classes = [
    'rchip',
    !isPlayerSide && 'enemy',
    c.isHuman && 'you',
    c.eliminated && 'dead',
  ].filter(Boolean).join(' ');
  const tag = c.eliminated ? '✗' : c.isHuman ? 'YOU' : 'AI';
  return (
    <div className={classes}>
      {isPlayerSide ? (
        <>
          <div className="tag">{tag}</div>
          <div className="meta">
            <div className="name">{c.name}</div>
            <div className="hpline">
              <div className="hp"><span style={{ width: `${hpPct}%` }}/></div>
              <div className="hp-txt">{c.eliminated ? 'REKT' : `${Math.round(hpPct)}%`}</div>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="meta">
            <div className="name">{c.name}</div>
            <div className="hpline">
              <div className="hp"><span style={{ width: `${hpPct}%` }}/></div>
              <div className="hp-txt">{c.eliminated ? 'REKT' : `${Math.round(hpPct)}%`}</div>
            </div>
          </div>
          <div className="tag">{tag}</div>
        </>
      )}
    </div>
  );
}

export function RosterStrip({ state }: { state: MatchState }) {
  const players = state.commanders.filter(c => c.side === 'player');
  const enemies = state.commanders.filter(c => c.side === 'enemy');
  return (
    <div className="roster-strip">
      <div className="roster-side left">
        <span className="roster-label">◆ YOUR SQUAD</span>
        {players.map(c => <RChip key={c.id} c={c} isPlayerSide={true}/>)}
      </div>
      <div className="roster-vs">VS</div>
      <div className="roster-side right">
        {enemies.map(c => <RChip key={c.id} c={c} isPlayerSide={false}/>)}
        <span className="roster-label">ENEMY SQUAD ◆</span>
      </div>
    </div>
  );
}
