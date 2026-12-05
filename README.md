# Clockwork Climb

**Built with Grok** · A 3D precision platformer (Three.js + Vite) where a tiny wind-up automaton climbs a tower of ticking gears and can **rewind the last four seconds of time**.

一个可以“倒带 4 秒”的 3D 精确平台跳跃游戏，内置可选的 Grok 关卡提示按钮。

▶ **Play online:** https://opengame.io/g/qab4uidsgm (OpenGame Game Jam #1, Platformer track)

| | |
|---|---|
| ![Title](screenshots/clockwork-climb-1-title.png) | ![Pendulum Spire](screenshots/clockwork-climb-2-pendulum-spire.png) |
| ![Chrono Foundry](screenshots/clockwork-climb-3-chrono-foundry.png) | ![Wind-Up](screenshots/clockwork-climb-4-wind-up.png) |

## Ask Grok (optional)
`src/grok.js` adds an **Ask Grok** button. Click it during a level and Grok (xAI) gives a one-line, playful hint
for the current level, using the level name and its in-world signs as context.

- The API key never reaches the browser: `server.mjs` serves the built game and forwards `POST /api/grok-hint`
  to the xAI Chat Completions API (`https://api.x.ai/v1`, OpenAI-compatible).
- No key → the button is simply not shown, and the game works exactly as before (including static hosting).

```sh
npm install
npm run build
XAI_API_KEY=xai-... npm start          # http://localhost:8080
# optional: XAI_MODEL=grok-4  XAI_BASE_URL=https://api.x.ai/v1  PORT=8080
```

## Run without Grok
```sh
npm install
npm run dev          # Vite dev server
```

A 3D precision platformer for OpenGame Game Jam #1 (Platformer track).
A tiny wind-up automaton climbs a tower of ticking gears and can **rewind the last four seconds of time**.
Brass machines rewind with you; teal **chronoglass** machines keep ticking forward, so rewinding shifts
brass and glass out of step — or into it. Rewinding also leaves a translucent brass **echo** that replays
the path you undid. Players and echoes hold brass pressure plates open.

Everything (models, textures, sound effects, music) is generated in code at runtime. No asset files.

## Controls
- **WASD / arrow keys** — move (camera-relative)
- **Space** — jump (hold for height; press again mid-air to double jump after the Twin Spring in Movement III)
- **Mouse** — camera (click the game to lock the pointer; drag also works) · **Q / E** rotate camera
- **R or right mouse (hold)** — rewind time (drains the gauge; cogs, golden gears and lanterns refill it)
- **Esc / P** — pause · **M** — mute · **F** — fullscreen

## Content
7 movements + 1 bonus (unlocked by finishing VII): Wind-Up (tutorial), Gearworks, Piston Hall
(double jump), Pendulum Spire, Echo Gallery (echo plates), Chrono Foundry (rewind phase-shift puzzles),
Resonant Walkways (echo and chronoglass), Grand Escapement (bonus).
Each has checkpoints, 5 golden gears, a timer with best time + gold/silver/bronze medal saved in
localStorage, a translucent ghost of your best run, and an optional Unwound badge for a finish without rewinding.

## Build only
```
npm install
npm run build        # -> dist/ (index.html at the root)
```

## Tests (tools/)
- `node tools/validate.mjs` — builds each level with the game's own world code, samples every mechanism
  over time, and searches the graph of standable surfaces using the jump envelope of the real controller.
  Confirms the goal, all checkpoints and all golden gears are reachable. `--noshift` proves Chrono
  Foundry needs the rewind phase-shift. `--noecho` verifies that both Echo movements need an echo-held bridge.
- `node tools/mechanics.mjs` — drives the real controller against gears, pendulums, crumbling plates,
  stompers, hammers, springs, sweepers, elevators, pressure plates, gates, echo playback, coyote time,
  jump buffer, variable jump, and double jump.
- `npm run build:test && python3 tools/playtest.py play low` — headless Chromium play-test (input, rewind, pause, resize).
  The browser tools need the `testing` build (`dist-test/`), the only build that exposes the `window.__cc` test hooks;
  the shipped `dist/` has no debug hooks or URL switches.

## Code map
- `src/sim/` — deterministic simulation (world mechanisms on two clocks, character controller)
- `src/gfx/` — procedural textures/geometry, level renderer, character, particles, sky/lighting
- `src/levels.js` — hand-built level data
- `src/audio.js` — WebAudio SFX and music-box soundtrack
- `src/main.js` — boot loader: starts the OpenGame SDK at once, checks for WebGL 2, loads the game chunk, and shows a
  clear message (never dead buttons) if WebGL is unavailable or boot fails
- `src/game.js`, `src/ui.js` — game loop, rewind, camera, menus, HUD, auto quality, `og.ready()` after the first frame

## License
MIT
