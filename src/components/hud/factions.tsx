import type { Race } from '../../types/game';

// SVG crest for each faction. Stroke color threads through from --accent.
export function FactionSigil({ race }: { race: Race }) {
  if (race === 'terran') {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
        <path d="M14 4 L24 10 L24 18 L14 24 L4 18 L4 10 Z"
          stroke="currentColor" strokeWidth="1.5" fill="none"/>
        <path d="M14 9 L19 12 L19 16 L14 19 L9 16 L9 12 Z" fill="currentColor" opacity="0.6"/>
        <path d="M14 13 L14 16 M12 14.5 L16 14.5" stroke="#000" strokeWidth="1"/>
      </svg>
    );
  }
  if (race === 'zerg') {
    return (
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
        <path d="M14 4 Q22 10 20 18 Q18 24 14 24 Q10 24 8 18 Q6 10 14 4 Z"
          stroke="currentColor" strokeWidth="1.5" fill="currentColor" fillOpacity="0.15"/>
        <path d="M14 10 L11 15 L14 14 L17 15 Z" fill="currentColor"/>
        <circle cx="12" cy="12" r="1" fill="#fff"/>
        <circle cx="16" cy="12" r="1" fill="#fff"/>
      </svg>
    );
  }
  // protoss
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
      <path d="M14 3 L23 14 L14 25 L5 14 Z" stroke="currentColor" strokeWidth="1.5" fill="none"/>
      <path d="M14 8 L19 14 L14 20 L9 14 Z" fill="currentColor" opacity="0.6"/>
      <circle cx="14" cy="14" r="1.5" fill="#fff"/>
    </svg>
  );
}

// Blocky pixel hero portrait, sized 64x64 from a 16x16 grid.
// Fallback if no specific heroId — matches race palette.
export function HeroAvatar({ race, heroId }: { race: Race; heroId?: string | null }) {
  const color = race === 'terran' ? '#5aa9ff' : race === 'zerg' ? '#d74aa6' : '#ffd040';

  if (race === 'terran') {
    // The Founder / The Whisperer — blocky helmeted marine
    return (
      <svg width="64" height="64" viewBox="0 0 16 16" shapeRendering="crispEdges">
        <rect x="5" y="2" width="6" height="4" fill={color}/>
        <rect x="4" y="6" width="8" height="5" fill="#4a5a80"/>
        <rect x="3" y="7" width="2" height="3" fill="#4a5a80"/>
        <rect x="11" y="7" width="2" height="3" fill="#4a5a80"/>
        <rect x="6" y="11" width="4" height="3" fill="#2a3550"/>
        <rect x="6" y="4" width="4" height="1" fill="#0a1020"/>
        <rect x="7" y="4" width="2" height="1" fill={color}/>
        <rect x="4" y="3" width="1" height="1" fill={color}/>
        <rect x="11" y="3" width="1" height="1" fill={color}/>
        {heroId === 'kerrigan_g' && <rect x="7" y="3" width="2" height="1" fill="#a0d0ff"/>}
      </svg>
    );
  }
  if (race === 'zerg') {
    // Queen Ape / CopeDaddy — crested carapace with glowing eyes
    return (
      <svg width="64" height="64" viewBox="0 0 16 16" shapeRendering="crispEdges">
        <rect x="6" y="2" width="4" height="3" fill={color}/>
        <rect x="5" y="3" width="1" height="2" fill={color}/>
        <rect x="10" y="3" width="1" height="2" fill={color}/>
        <rect x="4" y="5" width="8" height="6" fill="#5a1860"/>
        <rect x="3" y="6" width="1" height="4" fill={color}/>
        <rect x="12" y="6" width="1" height="4" fill={color}/>
        <rect x="6" y="11" width="4" height="3" fill="#3a0f3a"/>
        <rect x="7" y="6" width="1" height="1" fill="#fff"/>
        <rect x="8" y="6" width="1" height="1" fill="#fff"/>
      </svg>
    );
  }
  // protoss — Ser Tassadar / Zeratul.eth — crowned templar with visor
  return (
    <svg width="64" height="64" viewBox="0 0 16 16" shapeRendering="crispEdges">
      <rect x="6" y="1" width="4" height="1" fill={color}/>
      <rect x="5" y="2" width="6" height="4" fill={color}/>
      <rect x="4" y="6" width="8" height="5" fill="#6a4810"/>
      <rect x="3" y="7" width="1" height="3" fill={color}/>
      <rect x="12" y="7" width="1" height="3" fill={color}/>
      <rect x="6" y="11" width="4" height="3" fill="#3a2408"/>
      <rect x="7" y="3" width="2" height="1" fill="#fff"/>
      <rect x="6" y="4" width="4" height="1" fill="#ffeb8a"/>
      {heroId === 'zeratul' && <rect x="6" y="4" width="4" height="1" fill="#c87aff"/>}
    </svg>
  );
}

// Design-level faction metadata used by the HUD (label, sub-caption, ability glyph).
export interface FactionMeta {
  name: string;
  sub: string;
  abilityGlyph: string;
}

export const FACTION_META: Record<Race, FactionMeta> = {
  terran:  { name: 'NORMIES', sub: '// TERRAN TRENCH CREW', abilityGlyph: '☢' },
  zerg:    { name: 'DEGENS',  sub: '// SWARM COLLECTIVE',   abilityGlyph: '✺' },
  protoss: { name: 'OGs',     sub: '// DIAMOND CONCLAVE',   abilityGlyph: '◈' },
};
