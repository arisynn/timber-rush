# TIMBER RUSH — Pixel Lumberjack Arcade & Online 1v1 Duel

Retro 16-bit pixel-art Timberman web game built with React 19, TypeScript, Vite, HTML5 Canvas, Web Audio ASMR/Arcade SFX, and Supabase Realtime Multiplayer.

## Features
- **Solo Endless Mode**: Tap Left/Right (or `A`/`D`, `←`/`→`) to chop fast, dodge branches, build combos, trigger **Chainsaw Overdrive**, and collect Timber Coins.
- **Online 1v1 Duel (Supabase)**: Quick Matchmaking, 6-char Private/Public Room Codes, `?room=CODE` direct invite links, identical seeded trees, live **Rival Mini-Lane** via Supabase Realtime Broadcast + Presence, and Rematch.
- **Cosmetic Wardrobe**:
  - **6 Lumberjack Skins**: Jorji Classic, Stovepipe Abe, Bamboo Ronin, Cyber-Jack, Frost Viking, Golden King.
  - **6 World Tree Species**: Pine Forest, Japanese Sakura, Coconut Palm, Giant Bamboo, Silver Birch, Ember Redwood.
- **Global Leaderboard**: High scores, XP, and online duel W/L synced via Supabase RPCs.

## Scripts
- `npm run dev` — Start Vite dev server
- `npm test` — Run deterministic engine & cosmetic unit tests
- `npm run build` — Typecheck & build production bundle
