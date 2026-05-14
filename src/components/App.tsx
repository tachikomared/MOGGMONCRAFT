import { useState, useCallback } from 'react';
import type { Race, MatchState } from '../types/game';
import type { RegimeId } from '../game/constants';
import { Menu } from './Menu';
import { Game } from './Game';
import { createInitialState } from '../game/engine';

export function App() {
  const [state, setState] = useState<MatchState | null>(null);

  const startMatch = useCallback((playerRace: Race, regimeId: RegimeId) => {
    // Randomize enemy race different from player
    const all: Race[] = ['terran', 'zerg', 'protoss'];
    const enemyRace = all.filter(r => r !== playerRace)[Math.floor(Math.random() * 2)];
    setState(createInitialState(playerRace, enemyRace, regimeId));
  }, []);

  const quit = useCallback(() => {
    setState(null);
  }, []);

  if (!state) return <Menu onStart={startMatch} />;
  return <Game initialState={state} onQuit={quit} />;
}
