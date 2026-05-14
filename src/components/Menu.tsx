import { useState } from 'react';
import type { Race } from '../types/game';
import type { RegimeId } from '../game/constants';
import { REGIMES } from '../game/constants';
import { RACES } from '../game/races';
import { sfx } from '../game/sound';

interface Props {
  onStart: (race: Race, regime: RegimeId) => void;
}

const RACE_DESCRIPTIONS: Record<Race, { tag: string; style: string }> = {
  terran: {
    tag: 'Mid-tier humans with guns. They copium.',
    style: 'Balanced squads of 5. Chad Marines, Whale Marauders, FOMO Firebats. Mid vibes.',
  },
  zerg: {
    tag: 'Full degen mode. No thoughts, just swarm.',
    style: 'Swarms of 10 degens. Zero hands, all feet. Vibe check: giga.',
  },
  protoss: {
    tag: 'OGs from the first cycle. Diamond hands only.',
    style: 'Elite squad of 3. Diamond Hands, Sniper Bots, Alpha Sigmas. One shot, one rug.',
  },
};

export function Menu({ onStart }: Props) {
  const [race, setRace] = useState<Race | null>(null);
  const [regime, setRegime] = useState<RegimeId>('trio');
  const [fcAuth, setFcAuth] = useState(false);

  const handleStart = () => {
    if (!race) return;
    sfx.build();
    onStart(race, regime);
  };

  const handleFarcaster = () => {
    sfx.click();
    setFcAuth(v => !v);
  };

  return (
    <div className="menu">
      <div className="menu-inner">
        <div className="menu-subtitle">◣ DEGEN AUTO-RTS ◥</div>
        <h1>MOGGMONCRAFT</h1>
        <div className="menu-tagline">DAWN OF WAR</div>
        <div className="menu-tag">Send squads. Hold points. Dunk on the other team. WAGMI.</div>
        <div className="menu-credits">built by TachikomaRed &amp; smolemaru</div>

        <div className="menu-race-title">Pick Your Faction</div>

        <div className="race-grid">
          {(['terran', 'zerg', 'protoss'] as Race[]).map(r => {
            const cfg = RACES[r];
            const desc = RACE_DESCRIPTIONS[r];
            return (
              <div
                key={r}
                className={`race-card ${race === r ? 'selected' : ''}`}
                onClick={() => { sfx.click(); setRace(r); }}
              >
                <h3 className={r}>{cfg.name.toUpperCase()}</h3>
                <p>{desc.tag}</p>
                <div className="stats">
                  <div>{desc.style}</div>
                  <div style={{ marginTop: 8 }}>
                    <b>Squad:</b> {cfg.squadSize} units &nbsp; <b>Every:</b> {cfg.squadProductionInterval}s
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="menu-race-title" style={{ marginTop: 24 }}>Lobby Size</div>
        <div className="regime-row">
          {REGIMES.map(r => (
            <button
              key={r.id}
              className={`regime-btn ${regime === r.id ? 'active' : ''}`}
              onClick={() => { sfx.click(); setRegime(r.id); }}
            >
              <span className="regime-name">{r.name}</span>
              <span className="regime-desc">{r.description}</span>
            </button>
          ))}
        </div>

        <div className="menu-actions">
          <button
            className="menu-btn"
            onClick={handleStart}
            disabled={!race}
          >
            {race ? `APE IN AS ${RACES[race].name}` : 'Pick a faction'}
          </button>
          <button
            className="farcaster-btn"
            onClick={handleFarcaster}
            title="Farcaster authentication (demo)"
          >
            {fcAuth ? '✓ Connected to Farcaster' : 'Connect Farcaster'}
          </button>
        </div>

        <div className="menu-footer">
          PROCEDURAL PIXEL · AUTO-COMBAT · 4–8 MIN MATCHES · GMI
        </div>
      </div>
    </div>
  );
}
