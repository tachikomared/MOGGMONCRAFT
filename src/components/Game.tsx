import { useEffect, useRef, useState, useCallback } from 'react';
import type { MatchState, LaneId } from '../types/game';
import {
  tick, orderNextSquadToLane, redirectSquad, buildOutpost, buildPointTurret,
  buyUpgrade, buildBarracks, buildHeroAltar, selectHero, useHeroAbility,
  useHeroAbilitySlot,
  upgradeTier,
  toggleStance, deployPylon, deployDropPod, volunteerExplode,
  cycleSquadStance,
} from '../game/engine';
import { render, setupCanvas } from '../game/renderer';
import { initSprites } from '../game/sprites';
import { loadMoggmonSprites } from '../game/moggmon-loader';
import { ARENA_W, ARENA_H, POINT_RADIUS } from '../game/constants';
import { getRace } from '../game/races';
import { sfx, setMuted, isMuted } from '../game/sound';
import { PointPopup } from './PointPopup';
import { TopBar, RosterStrip } from './hud/TopBar';
import { BottomBar, type BuyAction } from './hud/BottomBar';
import { RightColumn } from './hud/RightColumn';

interface Props {
  initialState: MatchState;
  onQuit: () => void;
}

export function Game({ initialState, onQuit }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Using refs for mutable game state + hover data so the game loop
  // mounts once and never restarts on re-render.
  const stateRef = useRef<MatchState>(initialState);
  const hoverPointRef = useRef<number | null>(null);
  const hoverSquadRef = useRef<number | null>(null);
  const mouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const endSfxPlayed = useRef(false);

  const [, force] = useState(0);
  const [, setHoverPointId] = useState<number | null>(null);
  const [, setHoverSquadId] = useState<number | null>(null);
  const [openPopupId, setOpenPopupId] = useState<number | null>(null);
  const [popupPos, setPopupPos] = useState<{ x: number; y: number } | null>(null);
  const [showHint, setShowHint] = useState(true);
  const [spritesReady, setSpritesReady] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [pylonPlacing, setPylonPlacing] = useState(false);
  const [dropPodPlacing, setDropPodPlacing] = useState(false);

  // Zoom/pan
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  zoomRef.current = zoom;
  panRef.current = pan;
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const toArena = useCallback((ev: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const csx = ARENA_W / rect.width;
    const csy = ARENA_H / rect.height;
    const cx = (ev.clientX - rect.left) * csx;
    const cy = (ev.clientY - rect.top) * csy;
    const centerX = ARENA_W / 2, centerY = ARENA_H / 2;
    return {
      x: (cx - centerX + pan.x) / zoom + centerX,
      y: (cy - centerY + pan.y) / zoom + centerY,
      rect,
    };
  }, [zoom, pan]);

  useEffect(() => {
    initSprites();
    loadMoggmonSprites()
      .catch(e => console.warn('[moggmon] sprite load failed, using procedural fallback', e))
      .finally(() => setSpritesReady(true));
  }, []);

  // Canvas resize — fit-to-container preserving aspect ratio
  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const aspect = ARENA_W / ARENA_H;
      let w = rect.width;
      let h = w / aspect;
      if (h > rect.height) { h = rect.height; w = h * aspect; }
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = ARENA_W;
      canvas.height = ARENA_H;
      setupCanvas(canvas.getContext('2d')!);
    };
    resize();
    window.addEventListener('resize', resize);
    // also refit when window layout stabilizes
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    return () => {
      window.removeEventListener('resize', resize);
      ro.disconnect();
    };
  }, []);

  // Game loop — mounts once
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let huLast = last;
    let running = true;

    const loop = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      tick(s, dt);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d')!;
        render(ctx, s, hoverPointRef.current, hoverSquadRef.current,
          mouseRef.current.x, mouseRef.current.y,
          zoomRef.current, panRef.current.x, panRef.current.y);
      }

      if (now - huLast > 100) {
        huLast = now;
        force(v => v + 1);
      }

      if (s.phase === 'playing') {
        raf = requestAnimationFrame(loop);
      } else {
        force(v => v + 1);
        if (!endSfxPlayed.current) {
          endSfxPlayed.current = true;
          if (s.phase === 'win') sfx.win();
          else if (s.phase === 'lose') sfx.lose();
        }
        raf = requestAnimationFrame(loop);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => { running = false; cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setShowHint(false), 9000);
    return () => clearTimeout(t);
  }, []);

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    const { x, y } = toArena(e);
    mouseRef.current.x = x;
    mouseRef.current.y = y;
    const s = stateRef.current;

    let bestSquad: number | null = null;
    let bestSquadD = 26 * 26;
    for (const u of s.units) {
      if (u.side !== 'player' || u.squadId < 0) continue;
      const dx = u.x - x, dy = u.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestSquadD) { bestSquadD = d; bestSquad = u.squadId; }
    }

    let bestP: number | null = null;
    let bestD = (POINT_RADIUS + 8) * (POINT_RADIUS + 8);
    for (const p of s.points) {
      const dx = p.x - x, dy = p.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; bestP = p.id; }
    }

    hoverSquadRef.current = bestSquad;
    hoverPointRef.current = bestP;
    setHoverSquadId(bestSquad);
    setHoverPointId(bestP);
  }, [toArena]);

  const onMouseLeave = useCallback(() => {
    hoverPointRef.current = null;
    hoverSquadRef.current = null;
    setHoverPointId(null);
    setHoverSquadId(null);
  }, []);

  const onClick = useCallback((e: React.MouseEvent) => {
    const { x, y, rect } = toArena(e);
    const s = stateRef.current;
    sfx.click();

    // v2 Slice 4 — pylon placement mode intercepts clicks
    if (pylonPlacing) {
      const ok = deployPylon(s, x, y);
      setPylonPlacing(false);
      if (ok) sfx.build();
      force(v => v + 1);
      return;
    }
    // Batch A — drop pod placement
    if (dropPodPlacing) {
      const ok = deployDropPod(s, x, y);
      setDropPodPlacing(false);
      if (ok) sfx.build();
      force(v => v + 1);
      return;
    }

    const hp = hoverPointRef.current;
    const hs = hoverSquadRef.current;

    if (hp != null) {
      const p = s.points.find(p => p.id === hp);
      if (p && p.owner === 'player') {
        setOpenPopupId(p.id);
        const scaleX = rect.width / ARENA_W;
        const scaleY = rect.height / ARENA_H;
        setPopupPos({
          x: rect.left + p.x * scaleX,
          y: rect.top + (p.y - 60) * scaleY,
        });
        return;
      }
    }

    if (hs != null) {
      s.selectedSquadId = s.selectedSquadId === hs ? null : hs;
      force(v => v + 1);
      return;
    }

    let clickedLane: LaneId = Math.floor(s.laneCount / 2);
    let bestDy = Infinity;
    for (let i = 0; i < s.laneCount; i++) {
      const d = Math.abs(y - s.laneYs[i]);
      if (d < bestDy) { bestDy = d; clickedLane = i; }
    }

    if (s.selectedSquadId != null) {
      redirectSquad(s, s.selectedSquadId, clickedLane);
      s.selectedSquadId = null;
      sfx.squad();
    } else {
      orderNextSquadToLane(s, clickedLane);
    }
    setOpenPopupId(null);
  }, [toArena, pylonPlacing, dropPodPlacing]);

  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = stateRef.current;
      if (s.phase !== 'playing') return;
      const keyNum = parseInt(e.key, 10);
      if (!isNaN(keyNum) && keyNum >= 1 && keyNum <= s.laneCount) {
        orderNextSquadToLane(s, keyNum - 1);
      }
      else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (s.playerBase.heroSpawned) {
          // v2 Slice 5 — Space casts Q
          if (useHeroAbilitySlot(s, 0)) sfx.hero();
          else { useHeroAbility(s); sfx.hero(); }  // legacy fallback
        }
      } else if ((e.key === 'q' || e.key === 'Q') && s.playerBase.heroSpawned) {
        if (useHeroAbilitySlot(s, 0)) sfx.hero();
      } else if ((e.key === 'w' || e.key === 'W') && s.playerBase.heroSpawned) {
        if (useHeroAbilitySlot(s, 1)) sfx.hero();
      } else if ((e.key === 'e' || e.key === 'E') && s.playerBase.heroSpawned) {
        if (useHeroAbilitySlot(s, 2)) sfx.hero();
      } else if ((e.key === 'r' || e.key === 'R') && s.playerBase.heroSpawned) {
        // Batch A — R = ultimate (slot 3)
        if (useHeroAbilitySlot(s, 3)) sfx.hero();
      } else if (e.key === 'm' || e.key === 'M') {
        const next = !isMuted();
        setMuted(next); setMutedState(next);
      } else if (e.key === 'Escape') {
        setOpenPopupId(null);
        s.selectedSquadId = null;
        setPylonPlacing(false);
        setDropPodPlacing(false);
      } else if ((e.key === 's' || e.key === 'S') && s.playerRace === 'terran') {
        // v2 Slice 4 — hotkey S toggles Shield Wall
        toggleStance(s);
        sfx.build();
      } else if ((e.key === 'd' || e.key === 'D') && s.playerRace === 'terran') {
        // Batch A — hotkey D opens drop pod placement
        if (s.playerDropPodCd <= 0 && s.playerResources >= 150) {
          setDropPodPlacing(true);
        }
      } else if (e.key === 'z' || e.key === 'Z') {
        // Batch B — cycle squad stance on selected squad
        if (s.selectedSquadId != null) {
          if (cycleSquadStance(s, s.selectedSquadId)) sfx.build();
        }
      } else if ((e.key === 'v' || e.key === 'V') && s.playerRace === 'zerg') {
        // Batch A — Volunteer Explode on selected squad
        if (s.selectedSquadId != null) {
          if (volunteerExplode(s, s.selectedSquadId)) sfx.hero();
        }
      } else if ((e.key === 'p' || e.key === 'P') && s.playerRace === 'protoss') {
        // v2 Slice 4 — hotkey P opens pylon placement
        const cmdr = s.commanders.find(c => c.isHuman);
        if (cmdr && !cmdr.pylonPlaced) setPylonPlacing(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const s = stateRef.current;

  const onPickLane = useCallback((lane: LaneId) => {
    orderNextSquadToLane(stateRef.current, lane);
    sfx.click();
    force(v => v + 1);
  }, []);

  const onBuy = useCallback((action: BuyAction) => {
    const state = stateRef.current;
    let ok = false;
    switch (action) {
      case 'barracks':        ok = buildBarracks(state); break;
      case 'altar':           ok = buildHeroAltar(state); break;
      case 'tier':            ok = upgradeTier(state); break;
      case 'upgrade_attack':  ok = buyUpgrade(state, 'attack'); break;
      case 'upgrade_armor':   ok = buyUpgrade(state, 'armor'); break;
      case 'upgrade_speed':   ok = buyUpgrade(state, 'speed'); break;
      case 'upgrade_income':  ok = buyUpgrade(state, 'income'); break;
      case 'stance':          ok = toggleStance(state); break;
      case 'pylon':           // enter placement mode; actual deploy happens on canvas click
        setPylonPlacing(true);
        ok = false;  // no sfx yet
        break;
      case 'drop_pod':
        setDropPodPlacing(true);
        ok = false;
        break;
    }
    if (ok) sfx.build();
    force(v => v + 1);
  }, []);

  const onHeroAbility = useCallback(() => {
    useHeroAbility(stateRef.current);
    sfx.hero();
    force(v => v + 1);
  }, []);

  // v2 Slice 5 — Q/W/E per-slot ability
  const onHeroAbilitySlot = useCallback((slot: number) => {
    if (useHeroAbilitySlot(stateRef.current, slot)) {
      sfx.hero();
      force(v => v + 1);
    }
  }, []);

  const onToggleMute = useCallback(() => {
    const next = !isMuted();
    setMuted(next);
    setMutedState(next);
  }, []);

  const rootClass = `hud-root faction-${s.playerRace}`;

  return (
    <div className={rootClass}>
      <div>
        <TopBar
          state={s}
          muted={muted}
          onToggleMute={onToggleMute}
          onQuit={onQuit}
        />
        {s.commanders.filter(c => c.side === 'player').length > 1 && (
          <RosterStrip state={s}/>
        )}
      </div>

      <div className="body-wrap">
        <div className="arena" ref={wrapRef}>
          <div className="arena-inner">
            {!spritesReady && (
              <div style={{
                position: 'absolute', inset: 0, display: 'flex',
                alignItems: 'center', justifyContent: 'center',
                background: '#070c18', zIndex: 10,
                fontFamily: '"Press Start 2P", monospace',
                fontSize: 12, color: '#3de0a0', letterSpacing: 2,
              }}>
                LOADING SPRITES…
              </div>
            )}
            <canvas
              ref={canvasRef}
              className="arena-canvas"
              onMouseMove={(e) => {
                if (isDragging.current) {
                  const canvas = canvasRef.current!;
                  const rect = canvas.getBoundingClientRect();
                  const csx = ARENA_W / rect.width;
                  const csy = ARENA_H / rect.height;
                  const dx = (e.clientX - dragStart.current.x) * csx;
                  const dy = (e.clientY - dragStart.current.y) * csy;
                  setPan({ x: dragStart.current.panX - dx, y: dragStart.current.panY - dy });
                } else {
                  onMouseMove(e);
                }
              }}
              onMouseLeave={() => { onMouseLeave(); isDragging.current = false; }}
              onMouseDown={(e) => {
                if (e.button === 2 || (e.button === 0 && e.shiftKey)) {
                  e.preventDefault();
                  isDragging.current = true;
                  dragStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
                }
              }}
              onMouseUp={() => { isDragging.current = false; }}
              onContextMenu={(e) => e.preventDefault()}
              onClick={(e) => { if (!isDragging.current) onClick(e); }}
              onWheel={(e) => {
                const delta = -Math.sign(e.deltaY) * 0.15;
                setZoom(z => Math.max(0.6, Math.min(2.5, z + delta)));
              }}
            />
          </div>

          <div className="zoom-controls">
            <button onClick={() => setZoom(z => Math.min(2.5, z + 0.25))} title="Zoom in">＋</button>
            <button onClick={() => setZoom(1)} title="Reset zoom">{(zoom * 100).toFixed(0)}%</button>
            <button onClick={() => setZoom(z => Math.max(0.6, z - 0.25))} title="Zoom out">−</button>
            {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
              <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} title="Reset view">⟲</button>
            )}
          </div>

          {dropPodPlacing && (
            <div className="hint" style={{
              background: 'rgba(255, 160, 64, 0.2)',
              border: '1px solid #ffa040',
              color: '#ffd080',
            }}>
              Click anywhere to deploy your Drop Pod · <span className="kbd" onClick={() => setDropPodPlacing(false)} style={{ cursor: 'pointer' }}>ESC</span> cancel
            </div>
          )}
          {pylonPlacing && (
            <div className="hint" style={{
              background: 'rgba(96, 192, 255, 0.2)',
              border: '1px solid #60c0ff',
              color: '#a0e0ff',
            }}>
              Click anywhere on the arena to deploy your Pylon · <span className="kbd" onClick={() => setPylonPlacing(false)} style={{ cursor: 'pointer' }}>ESC</span> cancel
            </div>
          )}
          {showHint && !pylonPlacing && !dropPodPlacing && s.phase === 'playing' && (
            <div className="hint">
              Click a <span className="kbd">LANE</span> to deploy next squad &nbsp;·&nbsp;
              Click a <span className="kbd">SQUAD</span> then lane to redirect &nbsp;·&nbsp;
              <span className="kbd">Q</span><span className="kbd">W</span><span className="kbd">E</span><span className="kbd">R</span> Hero Abilities &nbsp;·&nbsp;
              <span className="kbd">Z</span> Stance (on selected squad) &nbsp;·&nbsp;
              {s.playerRace === 'terran' && <><span className="kbd">S</span> Shield Wall <span className="kbd">D</span> Drop Pod</>}
              {s.playerRace === 'zerg' && <><span className="kbd">V</span> Volunteer Explode</>}
              {s.playerRace === 'protoss' && <><span className="kbd">P</span> Pylon</>}
            </div>
          )}

          {s.dragon.alive && s.dragon.hp < s.dragon.maxHp && s.dragon.hp > 0 && (
            <div className="arena-alerts">
              <div className="alert-pill dragon"><span className="dot"/>DRAGON CONTESTED</div>
            </div>
          )}
          {s.playerBuff.remaining > 0 && !(s.dragon.alive && s.dragon.hp < s.dragon.maxHp) && (
            <div className="arena-alerts">
              <div className="alert-pill buff"><span className="dot"/>+15% DMG · {Math.ceil(s.playerBuff.remaining)}s</div>
            </div>
          )}

          {openPopupId != null && popupPos && (
            <PointPopup
              point={s.points.find(p => p.id === openPopupId)!}
              state={s}
              pos={popupPos}
              onBuildOutpost={() => {
                if (buildOutpost(s, openPopupId)) sfx.build();
                setOpenPopupId(null);
              }}
              onBuildTurret={() => {
                if (buildPointTurret(s, openPopupId)) sfx.build();
                setOpenPopupId(null);
              }}
              onClose={() => setOpenPopupId(null)}
            />
          )}

          {s.heroSelectOpen && (
            <HeroSelectDialog
              state={s}
              onPick={(id) => { selectHero(s, id); sfx.hero(); force(v => v + 1); }}
            />
          )}

          {(s.phase === 'win' || s.phase === 'lose') && (
            <ResultDialog state={s} onQuit={onQuit}/>
          )}
        </div>

        <RightColumn state={s}/>
      </div>

      <BottomBar
        state={s}
        onPickLane={onPickLane}
        onBuy={onBuy}
        onHeroAbility={onHeroAbility}
        onHeroAbilitySlot={onHeroAbilitySlot}
      />
    </div>
  );
}

// ============== Hero select dialog ==============

function HeroSelectDialog({ state, onPick }: { state: MatchState; onPick: (id: string) => void }) {
  const cfg = getRace(state.playerRace);
  return (
    <div className="dialog-backdrop">
      <div className="dialog">
        <h2>Summon a Hero</h2>
        <div className="sub">◇ Choose Your Champion ◇</div>
        <div className="hero-grid">
          {cfg.hero.map(h => (
            <div key={h.id} className="hero-card" onClick={() => onPick(h.id)}>
              <h3>{h.name}</h3>
              <div className="title">{h.title}</div>
              <div className="ability">✦ {h.abilityName} · {h.cooldown}s CD</div>
              <div className="desc">{h.abilityDesc}</div>
              <div style={{ marginTop: 10, fontSize: 10, color: 'var(--ink-mute)', fontFamily: 'var(--fm)' }}>
                HP {h.hp} · DMG {h.dmg} · RNG {h.range}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============== Result dialog ==============

function ResultDialog({ state, onQuit }: { state: MatchState; onQuit: () => void }) {
  const win = state.phase === 'win';
  const message = win
    ? (state.enemyBase.hp <= 0 ? 'Enemy base destroyed.' : 'Time out — you had more resources.')
    : (state.playerBase.hp <= 0 ? 'Your base has fallen.' : 'Time out — enemy had more resources.');
  const playerPoints = state.points.filter(p => p.owner === 'player').length;
  const enemyPoints = state.points.filter(p => p.owner === 'enemy').length;
  const mins = Math.floor(state.time / 60);
  const secs = Math.floor(state.time % 60);

  return (
    <div className="dialog-backdrop">
      <div className="dialog result-dialog">
        <div className="emoji">{win ? '🏆' : '💀'}</div>
        <h1 className={win ? 'win' : 'lose'}>{win ? 'VICTORY' : 'DEFEAT'}</h1>
        <p>{message}</p>
        <div className="stats">
          <div className="stat-item">
            <span>Duration</span>
            <b>{mins}:{secs.toString().padStart(2, '0')}</b>
          </div>
          <div className="stat-item">
            <span>Resources</span>
            <b>{Math.floor(state.playerResources)} vs {Math.floor(state.enemyResources)}</b>
          </div>
          <div className="stat-item">
            <span>Points Held</span>
            <b>{playerPoints} / {state.points.length}</b>
          </div>
          <div className="stat-item">
            <span>Enemy Points</span>
            <b>{enemyPoints} / {state.points.length}</b>
          </div>
        </div>
        <button className="menu-btn" onClick={onQuit}>Return to Menu</button>
      </div>
    </div>
  );
}
