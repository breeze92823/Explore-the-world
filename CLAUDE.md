# Explore the World (airport game)

A Three.js airport journey: arrive by taxi, check in at a kiosk, go through security, explore the airside concourse (shops, restaurants, massage parlour, gate lounges), board at the gate, walk the jet bridge and sit in the aircraft for take-off. Christmas theme. (The repo/package name `bowling-roll` is a leftover of the base this started from; `GAME_SLUG` is deliberately unchanged because it is the registered Bloxity slug.)

## Rules that matter
- Never sell anything for Gems/Robux: every shop price is in coins (the chip in the HUD). See the root CLAUDE.md.
- Everything is procedural (canvas textures, merged boxes). No downloaded assets. Audio is procedural WebAudio (`src/audio.js`); recorded samples would sound more natural if ever supplied.
- Player capsule is 1.5 m wide: every walkway/door needs >= 2 m clear width. Static props are added through `src/airport/kit.js` helpers (`box`, `cyl`, `col`, ...) into two bins that `bakeAll` merges per material; only animated things go straight into the scene. Keep draw calls low (mobile).

## Phases / files (`src/airport/`)
- `layout.js`: every coordinate (terminal box, doors, escalators, kiosks, desks, shops, security lanes, `SECURITY_EXIT`, flights). Metres, +X east, +Z south, +Y up. Terminal front glass at z=0, back wall z=-66.5, upper floor y=7.2.
- Phase 1 (landside): `landside.js` (road, taxis, trees, snow, skyline), `terminal.js` (shell, doors, animated escalators + `player.carry`, stairs), `checkin.js` (kiosks, desks, info desk, boards, Christmas), `shops.js`, `security.js` (6 lanes, tray belt, arch), `npc.js` (blocky staff/passengers, speech bubbles), `props.js` (suitcase).
- Phase 2: `airside.js` (concourse z -66.8..-266 on the upper floor: plaza, restaurants, shops, massage parlour, gates 1-7, apron jets). Gate doors open via `gates[i].setOpen`.
- Phase 3: `plane.js` (jet bridge + cabin in its own pocket at x=1000; seats, takeoff cinematic; the game forces first person there).
- `game.js`: quest state machine (check in -> security -> airside -> boarding -> onboard -> flying), interaction prompts (`ctx.interactables`), shops, countdown. `directions.js`: blue floor chevrons.
- `src/ui/hud.js` + `hud.css`: objective bar, cards, hotbar, prompt (tappable on touch), kiosk/shop/passport dialogs. `src/audio.js`: ambience beds by zone, footsteps, sfx, PA announcements.
- Dev hook (dev server only): `__game.teleport(x,y,z,facing)`, `__game.game.warp('checkedin'|'cleared')`, `__game.ctx.interactables`.
- Plane coordinates: bridge entry `plane.bridgeEntry` (x=1000, z=40). Anything with x > 500 is the cabin.

## Base engine (unchanged from the starter)
Three.js (vanilla) + Vite + Rapier (`@dimforge/rapier3d-compat`). All tunables in `src/config.js`. All Bloxity SDK calls go through `src/bloxity.js` and must never throw. Player: `player.js` (kinematic capsule), `camera.js` (third person + first person), `input.js`, `touch.js`. Controls: WASD, Shift sprint, Space jump, mouse look (click = pointer lock), wheel zoom, V mode, N day/night, R respawn, E interact (tap the prompt on touch), 1-9 hotbar. Never bind P.
- `npm run dev` (use `--mode development`; `VITE_DEV_MODE=true` skips the Bloxity SDK) / `npm run build`.
- Boxity layout: the platform draws the menu/chat/invite itself top-left; keep HUD out of those rectangles (`bloxity.onReservedAreas`, handled in `hud.js`).

## Mobile & responsive (required for every change)
The game must play on phones and tablets (portrait and landscape) as well as desktop. Treat a feature as unfinished until it works on touch and on a small screen.
- **Input**: every action needs a touch path, not just a key. Use Pointer Events (`pointerdown/move/up`, check `e.pointerType`), never mouse-only events. Layout (implemented in `src/touch.js`): left-thumb virtual joystick -> `inputState.move`, right-side drag -> `inputState.look`, on-screen buttons for jump/sprint/mode/etc., pinch -> `inputState.zoom`. Everything still feeds `inputState` in `src/input.js` so game code stays input-agnostic. Pointer lock does not exist on touch; never rely on it.
- **Detection**: decide touch UI with `matchMedia('(pointer: coarse)')` / `navigator.maxTouchPoints`, not the user agent. Show touch controls only on coarse pointers; a device can have both.
- **Layout/UI**: HUD and menus use relative units (`%`, `vw/vh`, `dvh`, `clamp()`) and flexbox/grid, no fixed pixel layouts. Tap targets >= 44px. Respect notches with `env(safe-area-inset-*)` (viewport already has `viewport-fit=cover`). Text readable at 360px width. No hover-only interactions. Add `touch-action: none` on the canvas and game controls so the browser does not scroll/zoom.
- **Resize/orientation**: anything sized to the screen (camera aspect, renderer, HUD) must react to `resize` (covers orientation changes). Use `visualViewport` where the on-screen keyboard or browser bars matter.
- **Performance**: mobile GPUs are weak. Respect the `graphics_quality` presets in `src/config.js` (cap DPR, shadow map size, draw distance); default to a lower preset on coarse-pointer devices. Avoid per-frame allocations; keep draw calls and texture sizes low.
- **Testing**: check every UI/input change at a phone viewport (e.g. 375x812 and landscape 812x375) with touch emulation, plus desktop, before calling it done.
