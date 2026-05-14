# Moggmoncraft: Dawn of War

Degen auto-RTS inspired by StarCraft, Warhammer 40,000 and Dota.  
Pick your faction, send squads, hold capture points, destroy enemy bases.  
Every unit is a Moggmon creature (CC0 pixel art).

Built by **TachikomaRed** & **smolemaru**.

## Play

Live demo: https://moggmoncraft.vercel.app

## Run locally

```bash
npm install
node scripts/download-moggmon.js   # downloads sprite assets (run once)
npm run dev
```

Open http://localhost:5173.

```bash
npm run build    # production build → dist/
npm run preview  # preview the build locally
```

## Controls

| Input | Action |
|-------|--------|
| `1` / `2` / `3` | Deploy next squad to TOP / MID / BOT lane |
| Click lane on arena | Same as above |
| Click squad → click lane | Redirect that squad |
| Click owned capture point | Build / upgrade outpost |
| `SPACE` | Hero ability |
| `M` | Mute |
| `Esc` | Cancel selection / close popup |
| Mouse wheel | Zoom (0.6×–2.5×) |
| Shift+drag or right-click drag | Pan |

## Factions

| Faction | Playstyle |
|---------|-----------|
| NORMIES (Terran) | Balanced squads of 5, mid-tier |
| DEGENS (Zerg) | Swarms of 10, fast and cheap |
| OGs (Protoss) | Elite squads of 3, slow but powerful |

## Regimes

| Mode | Teams | Lanes | Duration |
|------|-------|-------|----------|
| 1v1 Degen Duel | 1v1 | 1 | 4 min |
| 2v2 Duo Clash | 2v2 | 3 | 6 min |
| 3v3 Trio War | 3v3 | 3 | 8 min |
| 2v2 Degen Canyon | 2v2 | 2 | 6 min |

## Deploy

Static Vite SPA — no backend, no database, no environment variables required.  
Connect repo to [Vercel](https://vercel.com), build command `npm run build`, output `dist/`.  
`vercel.json` is included for SPA routing.

## Project structure

```
src/
  components/
    App.tsx
    Menu.tsx          — race + lobby picker
    Game.tsx          — game screen, input handling, game loop
    PointPopup.tsx    — capture-point outpost popup
    hud/
      factions.tsx    — faction sigils + hero avatars
      TopBar.tsx      — resource bar, clash timer, roster strip
      BottomBar.tsx   — lane picker, command deck, hero cluster
      RightColumn.tsx — minimap, dragon objective, event log
  game/
    engine.ts         — tick loop, all game logic
    renderer.ts       — canvas rendering, sprites, VFX
    sprites.ts        — procedural pixel-art sprite bank
    moggmon-loader.ts — loads Moggmon PNG atlas sprites
    races.ts          — race configs, unit archetypes, heroes
    constants.ts      — arena size, regimes, costs
    sound.ts          — WebAudio SFX
  types/game.ts       — shared TypeScript types
public/
  assets/moggmon/     — 35 × (PNG + JSON atlas) sprite sheets
scripts/
  download-moggmon.js — one-time asset downloader (CC0 source)
```

## Credits

Moggmon sprites — [nicoduclare/moggmon-assets](https://github.com/nicoduclare/moggmon-assets) (CC0)
