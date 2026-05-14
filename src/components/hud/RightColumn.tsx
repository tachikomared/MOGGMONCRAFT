import type { MatchState } from '../../types/game';
import { ARENA_W, ARENA_H } from '../../game/constants';

// ============== Minimap ==============

function Minimap({ state }: { state: MatchState }) {
  // Map arena coordinates to percentage for absolute positioning
  const toPct = (x: number, y: number) => ({
    left: `${(x / ARENA_W) * 100}%`,
    top: `${(y / ARENA_H) * 100}%`,
  });

  // Sample every 3rd unit to avoid hundreds of DOM nodes
  const sampledUnits = state.units.filter((_, i) => i % 3 === 0);

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="title">◆ MINIMAP</div>
        <div className="meta">{state.laneCount} LANES · {state.points.length} POINTS</div>
      </div>
      <div className="minimap">
        {/* lane lines */}
        {state.laneYs.map((y, i) => (
          <div key={i} className="mm-line" style={{ top: `${(y / ARENA_H) * 100}%` }}/>
        ))}
        {/* capture points */}
        {state.points.map(p => {
          const cls = p.owner === 'player' ? 'player' : p.owner === 'enemy' ? 'enemy' : '';
          return <div key={p.id} className={`mm-point ${cls}`} style={toPct(p.x, p.y)}/>;
        })}
        {/* turrets — small filled squares, colored by side */}
        {state.turrets.map(t => (
          <div
            key={`t-${t.id}`}
            style={{
              position: 'absolute',
              width: 5, height: 5,
              ...toPct(t.x, t.y),
              transform: 'translate(-50%, -50%)',
              background: t.side === 'player' ? '#3de0a0' : '#ff4a6b',
              border: '1px solid #000',
              opacity: t.decayTimer > 0 ? 0.5 : 1,
            }}
          />
        ))}
        {/* pylons — cyan diamonds (v2 Slice 4) */}
        {state.pylons.map(py => (
          <div
            key={`py-${py.id}`}
            style={{
              position: 'absolute',
              width: 7, height: 7,
              ...toPct(py.x, py.y),
              transform: 'translate(-50%, -50%) rotate(45deg)',
              background: py.side === 'player' ? '#60c0ff' : '#ff6a8a',
              border: '1px solid #fff',
              boxShadow: py.spawnCooldown > 0 ? '0 0 4px #60c0ff' : 'none',
              opacity: py.spawnCooldown > 0 ? 1 : 0.5,
            }}
          />
        ))}
        {/* jungle camps — green circles, faded when dead (v2 Slice 6) */}
        {state.jungleCamps.map(jc => (
          <div
            key={`jc-${jc.id}`}
            style={{
              position: 'absolute',
              width: jc.tier === 'big' ? 6 : 4,
              height: jc.tier === 'big' ? 6 : 4,
              ...toPct(jc.x, jc.y),
              transform: 'translate(-50%, -50%)',
              background: '#60c060',
              borderRadius: '50%',
              border: '1px solid #1a3a1a',
              opacity: jc.hp > 0 ? 1 : 0.3,
            }}
          />
        ))}
        {/* Batch A — rune shrines — diamond stars, pulsing when active */}
        {state.runes.map(r => (
          <div
            key={`rune-${r.id}`}
            style={{
              position: 'absolute',
              width: 8, height: 8,
              ...toPct(r.x, r.y),
              transform: 'translate(-50%, -50%) rotate(45deg)',
              background: r.buffKind === 'atk' ? '#ffd040' : '#60c0ff',
              border: '1px solid #fff',
              opacity: r.active ? 1 : 0.35,
              boxShadow: r.active ? `0 0 6px ${r.buffKind === 'atk' ? '#ffd040' : '#60c0ff'}` : 'none',
              animation: r.active ? 'pulse 1.2s ease-in-out infinite' : 'none',
            }}
          />
        ))}
        {/* bases — one dot per commander base */}
        {state.commanders.filter(c => !c.eliminated).map(c => (
          <div
            key={c.id}
            className={`mm-base ${c.side === 'enemy' ? 'enemy' : ''}`}
            style={toPct(c.base.x, c.base.y)}
          />
        ))}
        {/* dragon */}
        {state.dragon.alive && (
          <div className="mm-dragon" style={toPct(state.dragon.x, state.dragon.y)}/>
        )}
        {/* unit dots */}
        {sampledUnits.map(u => (
          <div
            key={u.id}
            className={`mm-unit ${u.side === 'enemy' ? 'enemy' : ''}`}
            style={toPct(u.x, u.y)}
          />
        ))}
      </div>
    </div>
  );
}

// ============== Dragon Objective ==============

function Objective({ state }: { state: MatchState }) {
  const d = state.dragon;
  const hpPct = d.maxHp > 0 ? (d.hp / d.maxHp) * 100 : 0;
  return (
    <div className="panel">
      <div className="panel-head">
        <div className="title">⚑ WORLD OBJECTIVE</div>
        <div className="meta">CENTER PIT</div>
      </div>
      <div className="objective">
        <div className="glyph">🐲</div>
        <div className="info">
          <div className="name">DRAGON</div>
          <div className="sub">Kill = +400 res + 90s buff</div>
        </div>
        <div className="timer">
          {d.alive ? 'LIVE' : d.respawnTimer > 0 ? `${Math.ceil(d.respawnTimer)}s` : '—'}
        </div>
        <div className="hp-bar">
          <span style={{ width: `${hpPct}%` }}/>
        </div>
      </div>
    </div>
  );
}

// ============== Event log ==============

function tagFor(kind: string): string {
  switch (kind) {
    case 'capture': return 'CAP';
    case 'lost':    return 'LOST';
    case 'tech':    return 'TECH';
    case 'hero':    return 'HERO';
    case 'dragon':  return 'PIT';
    default:        return 'LOG';
  }
}

function relative(now: number, t: number): string {
  const ago = Math.max(0, now - t);
  if (ago < 1) return 'now';
  if (ago < 60) return `${Math.floor(ago)}s`;
  return `${Math.floor(ago / 60)}m`;
}

function EventLog({ state }: { state: MatchState }) {
  // Show most recent 20 events, newest first
  const recent = state.log.slice(-20).reverse();
  return (
    <div className="panel event-log">
      <div className="panel-head">
        <div className="title">⌬ EVENT STREAM</div>
        <div className="meta">LIVE</div>
      </div>
      <div className="log-body">
        {recent.length === 0 && (
          <div style={{ fontSize: 10, color: 'var(--ink-mute)', padding: 'var(--sp-3)', textAlign: 'center', letterSpacing: '0.08em' }}>
            AWAITING FIRST BLOOD...
          </div>
        )}
        {recent.map((e, i) => (
          <div key={i} className={`log-entry kind-${e.kind}`}>
            <div className="ts">{relative(state.time, e.t)}</div>
            <div className="msg">
              <span className="tag">{tagFor(e.kind)}</span>
              {e.msg}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============== Right column composition ==============

export function RightColumn({ state }: { state: MatchState }) {
  return (
    <div className="right-col">
      <Minimap state={state}/>
      <Objective state={state}/>
      <EventLog state={state}/>
    </div>
  );
}
