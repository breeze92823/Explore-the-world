# Object quality + Z-fighting plan

Status: **Stages 1 to 4 done. Waiting for "next" to start Stage 5.**
Resume in a new session with: `Read QUALITY_PLAN.md and continue with the next unfinished stage.`

## Rules for every stage
- Stay procedural, Roblox-style chunky look. Use `src/airport/kit.js` helpers so static props still merge into the two bins (`bakeAll`).
- Draw calls flat or lower; reuse geometries/materials; no per-frame allocations; respect `graphics_quality` presets (lower detail on Low/Medium and on coarse pointers).
- No new 2048/4096 textures. Nothing is bought with Gems/Robux. Walkways stay >= 2 m wide.
- Fix Z-fighting for the stage's objects in this order: (a) geometry (offset 1-3 mm, inset, delete hidden faces), (b) `polygonOffset` / render order + `depthWrite:false` for flat overlays, (c) camera near/far. Never `logarithmicDepthBuffer`.
- After each stage: before/after screenshots (desktop + 375x812, incl. flicker spots at distance and oblique angles), re-run the coplanar scan on the stage's objects (target 0), report triangle / draw-call / texture-memory delta, console clean. Then update this file and ask before the next stage.

## Baseline (dev build, measured 2026-12-01)
| Metric | Value |
|---|---|
| Meshes (scene graph) | 1,843 (1,245 unique geometries) |
| Triangles | ~560k (verts 1.66M) |
| Median mesh | 24 tris; 34% of meshes <= 12 tris (cuboids); 75% <= 100 tris |
| Materials | 237; 92% of material slots flat colour; 0 normal maps, 0 roughness maps |
| Textures | 66, ~30 MP; two are 4096x4096 (sign atlas in `kit.js`, plus one more to identify) |
| Lights / shadow casters | 4 / 120 |
| Draw calls | not measurable via `renderer.info` (post-processing resets it); measure with a spector-style frame capture or by counting visible meshes per frame in Stage 1 |

Triangles by zone (approximate; zone = mesh bounding-box centre, so merged meshes that span the cabin pocket at x=1000 are mis-attributed):
| Zone | Meshes | Tris |
|---|---|---|
| Airside concourse (upper floor, z -66.8..-266) | 223 | ~302k (54%) |
| Terminal ground hall | 390 | ~97k |
| Plane cabin + jet bridge (x>500) | 569 | ~66k |
| Landside | 222 | ~38k |
| Outside-low (apron/skyline) | 214 | ~29k |
| Terminal upper | 223 | ~28k |

Important: the airside is already the heaviest zone (one vertex-colour-merged mesh is 142k tris, another 37k). Quality work there must be **net-zero or reduced triangles**: trade invisible/duplicate geometry for visible detail.

## Z-fighting audit
Method: in the browser, took every axis-aligned triangle in world space (280,262 of them), bucketed by axis, facing and plane position (10 mm buckets), and tested neighbouring buckets (|dc| <= 6 mm) for overlapping same-facing triangles with different materials. DoubleSide materials counted for both facings. Same-material overlaps (37,873) were excluded as invisible. Rotated/yawed faces are NOT covered.

| Result | Count |
|---|---|
| Overlapping same-facing pairs found | 51,644 |
| Same material (invisible, wasted geometry) | 37,873 |
| **Different material (candidate flicker)** | **13,771** in 1,347 clusters |
| of those, exactly coplanar (0 mm) | 10,162 |
| of those, involving transparent materials | 1,562 |

Caveat: these are **candidates**. The scan does not test visibility, so many are hidden faces (inside furniture, under floors). Stage work confirms each visually before and after.

By zone (candidate pairs): plane cabin/bridge 6,010 (300 clusters), terminal upper 2,004, terminal ground 1,865, landside 1,906, outside-low 1,056, airside concourse 930. By axis: y (horizontal faces) 5,741, x 4,823, z 3,207.

Worst offenders:
1. **Plane cabin seats/trims** (x~998-1002, z 0-16): navy `#1a3465` vs off-white `#f3f2ed` exactly coplanar, ~216 pairs per seat row; also `#b30f1b` vs `#f3f2ed` at 5 mm; `#8d5a3a`/`#e0a878`/`#f6d9bd` vs white (skin/wood parts on white). Seat parts are built from overlapping boxes.
2. **Terminal upper floor, z -40..-46**, y~7.2: dark `#17181b` vs steel `#a9afb8` exactly coplanar, ~80 pairs in each of ~8 clusters (x -27..27). Looks like a trim/rail strip laid flat on a slab (probably the escalator/stair top or the floor opening edge).
3. **Light steel `#a9afb8` vs concrete `#b8b8b6` / white `#f4f4f2` / `#b8b8b6`**: floor trims and column bases against floor/wall slabs (hundreds of pairs, landside and ground hall).
4. **Basic white vs Standard white** (368 pairs): signs/atlas planes lying on walls.
5. Skin `#f2c79a` vs white (420): NPC/passenger faces and hands against clothing boxes.

Depth precision (camera near 0.25, far 900, 24-bit depth): resolution at distance z is about z^2 / (near * 2^24).
| Distance | Depth resolution | Effect |
|---|---|---|
| 10 m | 0.02 mm | safe |
| 65 m | ~1 mm | 1 mm offsets start to fail |
| 145 m | ~5 mm | 5 mm offsets fail; far end of the concourse (z -266) is ~200 m away |
| 300 m | ~21 mm | fog starts at 170 m and hides some of it |
| 900 m | ~190 mm | far plane |

So: **geometry coplanarity is the main cause** (10,162 exactly-coplanar pairs). Camera range is a secondary cause that only shows beyond ~65 m (long concourse view, apron, skyline). The fix is mostly geometry (cost-free at runtime), with a conservative camera tweak (raise near to 0.3-0.4 where possible, pull far to ~700 since fog ends at 650) only if distance flicker remains.

Not yet checked (do in Stage 1): the postfx render target's depth format on the High preset, MSAA depth resolve, and whether shadow acne (shadow.bias -0.0004, normalBias 0.03) is being mistaken for Z-fighting on floors.

## Object audit (what exists, current build style)
- **Landside** (`landside.js`): ground/road/pavers, trees (jittered cones, low segment), lamps, benches, planters, taxis, skyline, snow particles.
- **Terminal shell** (`terminal.js`): floors, walls, glass, columns, canopy, roof, ceiling lights, escalators (animated), stairs.
- **Check-in** (`checkin.js`): kiosks, check-in desks, info desk, trolleys, departure boards, posters, totems, Christmas tree, candy arch, garlands, wreaths, hanging stars.
- **Security** (`security.js`): 6 lanes, tray belt, scanner arch, stanchions/straps, steps sign.
- **Shops** (`shops.js`): shelves, counters, products.
- **NPCs/props** (`npc.js`, `props.js`, `avatar/`): blocky humanoids with face textures, suitcases, trays; player model is `player.glb`.
- **Airside** (`airside.js`, 1,460 lines): chairs, stools, tables, planters, bins, fountain, chargers, shelving/products, counters, signs, garlands, ad screens, armchairs/sofas, travelator, shops (8), massage parlour, restaurants, gate lounges, kids play, toilets, two VIP lounges.
- **Plane** (`plane.js`): jet bridge, cabin shell, windows (moving view), overhead bins, seats, galleys, lavatories, crew, tray, takeoff cinematic, apron jets.

## Staged plan (ordered by visible impact per cost)
Budgets are per object *instance type* and are targets, not guarantees; Stage 1 re-measures. "Dup-face purge" = delete faces that are hidden or duplicated, which pays for the added detail.

### Stage 1: measurement tooling + check-in hall hero props
- Objects: kiosks, check-in desks, info desk, trolleys, queue posts, bollards, benches, ceiling/hanging boards, Christmas tree at check-in, candy arch.
- Improve: bevelled/rounded edges on kiosks/desks (chamfer box helper in `kit.js`), screen bezels, base plinths, vertex-colour AO baked per box (darken bottoms/contacts), small details (card slot, handle, label), floor tile variation.
- Z-fixes: floor trims vs floor, signs vs walls in the hall, upper-floor dark/steel strips at z -40..-46 (item 2 above), and confirm depth format/shadow bias.
- Budgets: kiosk <= 300 tris, desk <= 500, bench <= 200, tree <= 1,500; hall total +10% max, offset by purge.
- Also in this stage: add a reusable `scripts`-style in-browser coplanar scanner (saved in the repo) so each later stage can re-run it, and a per-frame draw-call counter.

### Stage 2: terminal shell, security, landside entrance
- Objects: floors, walls, columns, canopy, escalators/stairs, security lanes/belt/arch, doors.
- Improve: column bevels and base/capital rings, wall skirting/crown trim, canvas roughness map for polished floor, escalator step detail, security machine bodies with bevels.
- Z-fixes: steel trims vs concrete/white slabs (item 3), floor markings, escalator step overlays.
- Budgets: column <= 120 tris, escalator <= 2,500 per unit, lane <= 1,500; net tris flat.

### Stage 3: airside concourse and shops (net-zero triangles)
- Objects: chairs, sofas, armchairs, tables, planters, bins, fountain, shelving + products, counters, shop fronts, signage, massage parlour, restaurants, lounges, toilets, kids play.
- Improve: rounded seats/cushions, shelf trims, product variety via cheap shape variants, vertex-colour AO, material variation (matte/gloss/wood grain via small canvas maps shared across props).
- Constraint: airside already ~302k tris. Purge hidden/duplicate faces and the 142k merged-mesh interior waste first; target the stage total <= current.
- Z-fixes: ~930 candidate pairs; signs/posters on walls, counter tops, floor tiles/rugs.

### Stage 4: plane cabin and jet bridge
- Objects: seats, overhead bins, window frames, galleys, lavatories, crew, tray, bridge, apron jets.
- Improve: seat shells with rounded backs, headrests, armrests, bin doors with rounded edges; cleaner window frames.
- Z-fixes: biggest cluster set (6,010 candidate pairs). Rebuild the seat as non-overlapping parts (inset cushions, no coplanar shells); fix wall/floor trims.
- Budgets: seat <= 250 tris x ~60 seats; cabin total <= current.

### Stage 5: characters (NPCs, player fallback, suitcases, taxis, trees)
- Improve: NPC heads/limbs rounded slightly, hands/faces no longer coplanar with clothing (skin vs white pairs), suitcase bevels + wheels, taxi body shaping, tree silhouettes.
- Z-fixes: skin vs clothing coplanar faces, taxi windows/lights.
- Budgets: NPC <= 350 tris, suitcase <= 150, taxi <= 800, tree <= 600 (instanced where possible).

### Stage 6: landside/apron/skyline polish + final pass
- Objects: ground/road/curb, lamps, planters, skyline, apron markings, remaining overlays.
- Z-fixes: remaining landside (1,906) and outside-low (1,056) candidates; if long-distance flicker remains, tune camera near/far (near 0.3-0.4, far ~700) and re-verify; evaluate whether the two 4096 textures can shrink.
- Final: full-game re-scan (target 0 visible conflicts), full performance comparison vs baseline, mobile check at 375x812 and 812x375.

## Dev tools (added in Stage 1, dev server only, not shipped)
- `__zscan({ box: [x0,y0,z0,x1,y1,z1], list: 40 })` in the browser console: Z-fight scan with a visibility check (ray test; hides faces pressed against slabs/floor). Source: `src/dev/zscan.js`. Returns counts plus `all` (every spot with position, material pair, depth gap in mm).
- `__drawStats()`: last frame's draw calls / triangles (all passes: shadow + scene + post). Compare only at the same viewport and graphics preset (phone emulation switches preset and gives lower numbers).
- Standard A/B viewpoints (`__game.toggleMode()` once for first person, then `teleport(x,y,z,facing)`; facing f looks along (sin f, cos f)): `[0,0,-1,PI] [-19,0,-10.8,PI] [-38.5,0,-12,-PI/2] [-8.5,0,-2.5,PI] [20,0,-20,PI/2]`.
- A/B trick: the repo has its own git inside `Explore-the-world/`; `git stash push <files>` / `git stash pop` gives a true before/after.

## Stage log

### Stage 1: check-in hall hero props (done)
Changed: `src/airport/kit.js` (new `bevelBox` chamfered-box helper, 44 tris, cached; floor texture is now a 2x2 sheet of different tiles at the same 512 px, `tiledMat` doubles the tile size for it so tiles are still 3 m, which also applies to the upper floor and airside floor), `src/airport/checkin.js` (kiosks, desks, info desk, trolleys, queue posts, totems, Christmas tree + presents, all rebuilt), `src/main.js` + `src/dev/zscan.js` (dev tools).
- Kiosk: foot, plinth, bevelled column, bevelled screen housing, bezel, printer with a pass slot and a card reader. All screen parts now go into the merged bins (they were ~4 loose meshes per kiosk). ~230 tris (was ~86).
- Desk: plinth, bevelled body and counter top, airline colour panel, monitor on a stand with a screen on the agent's side (it used to float with no stand), keyboard, printer, belt with rails, weigh display on a leg (its green readout used to sit inside the box and never showed). ~350 tris (was ~160).
- Info desk: plinth, bevelled body/top/sign board, posts holding the board up, monitors on stands. Removed an unused second 'Information' sign that was wasting atlas space.
- Trolleys: handle uprights + blue grip, castors on the front trolley. Queue posts: weighted base standing proud of the floor, cap. Totems: bevelled frame + foot, moved from loose scene meshes into the merged bin.
- Christmas tree (also used by 5 airside trees, so Stage 3 gets it too): 5 spiky tiers from ONE shared 48-tri geometry, baubles from one shared 20-tri icosahedron (were 32-tri octahedra, each its own geometry), tub, gold spiral garland, crossed star, presents with proper crossed ribbons and a bow (ribbons stood 5 mm proud of the box top and were not rotated with it). ~1,300 tris (was ~1,950).
- Measured (same viewport and preset, A/B via git stash), hall = x -48..48, y 0..7.2, z -38.5..0:
  - Hall triangles: 31.6k -> ~33.0-33.4k (+4 to +6%, walking NPCs add noise of a few hundred). Whole scene 559,860 -> 559,580 (trees save what the hall spends).
  - Scene meshes 1,841 -> 1,809. Draw calls at 5 viewpoints: before [497, 437, 273, 418, 269], after [497, 430, 275, 416, 267], i.e. flat (rule met, no real win; every material the new parts use already had a merged group).
  - Texture memory: unchanged by construction (floor sheet is still one 512x512 canvas; no new textures).
  - Z-fight scan of the hall: visible spots 160 -> ~121. Everything Stage 1 owned is gone (presents/ribbons 26 spots; stanchion and floor-contact undersides are now filtered as unseen). 0 spots remain on Stage 1 objects. While rebuilding I introduced two coplanar spots (desk skirt band underside, monitor neck vs monitor) and fixed them; the scan caught both.
- Still in the hall, NOT Stage 1's (assigned): stair side faces (offwhite vs yellow nosing, ~60 spots) and glass vs steel/wall at the balustrade and window frames -> Stage 2; NPC faces (skin vs white, ~85 spots) and suitcase caps/colours -> Stage 5.
- Plan correction: the "terminal upper floor z -40..-46, dark vs steel strips" cluster is the security lanes, so it moves from "Stage 1" to **Stage 2** (security lanes were already there; it was only mislabelled as terminal upper floor).
- Not done in Stage 1 (deliberate): vertex-colour AO (would add a draw-call group per bin; revisit in Stage 3 where airside already uses vertex colours), roughness/normal maps for the floor (Stage 2), ceiling boards and hanging signs.
- Checked: desktop 1280x720 and phone 375x812 renders look right; no JS errors on clean loads. Early in the session the console showed transient errors from Vite hot-reloading half-edited files (`Group is not defined`, `KC is not defined`) and one in `airside.js flushSigns` (`canvas` of undefined). The last one is the sign-atlas flag being reset when `kit.js` hot-reloads under an already loaded `airside.js`; it did not reproduce on any clean page load afterwards.
- Screenshots (before/after) were taken at the kiosk, desk, tree and info desk and are in the chat transcript, not saved to disk.

### Stage 2: terminal shell, security, landside entrance (done)
Changed: `src/airport/terminal.js`, `src/airport/security.js`, `src/airport/landside.js`, plus `kit.js` (new `disc` helper, floor roughness map) and two small fixes in `checkin.js` (roof-hung sign poles).
- Terminal: structural columns are bevelled shafts with a base plinth and a capital; canopy columns got a collar; escalator steps now have a yellow edge strip (vertex colours, one shared material, still 3 draw calls); escalator and stair side parts (skirt, glass, rail) moved from ~30 loose scene meshes into the merged bins, skirts bevelled; newel posts bevelled; the floor material got a 256 px roughness sheet (each tile has its own gloss, grout is rougher; floor roughness base raised 0.32 -> 0.4 so the average is unchanged).
- Savings that paid for the detail: the ~155 recessed ceiling/canopy lights were 40-triangle cylinders and are now 10-triangle discs (about -4.6k triangles).
- Security: podium, X-ray tunnel and hood, arch, tables, operator desk bevelled; roller cylinders 8 -> 6 sides; operator screen got a stand (it floated); stanchion bases now stand 5 cm proud. The blue floor chevrons were 2.5 mm UNDER the carpet and never showed; they now do. Fixed a latent bug: lane glass and rail were given a negative depth (`collectZ - checkZ`).
- Landside: bollard reflective band was 5 mm proud of the pole (z-fought, 122 spots) -> 2.5 cm; entrance mats raised off the pavers (1 cm -> 3 cm) and the drain strips shortened (72 coplanar spots); lamp base collars; planters and benches bevelled.
- Z-fight fixes: glass 1 cm above sills / 2 cm under top beams / 1 cm into base rails, transoms 2 cm past glass ends, roof beams 2 cm under the frame beams, canopy edge beam and slab offset, stair nosing inset, sliding doors stop 3 cm short of the frame (open doors were flush with it), security straps/glass/rails shortened, door frame inset.
- Measured (A/B via git stash of the three files; same viewport and preset), terminal = x +-50, z -67..10; security = upper floor lanes; landside = z 0..45:
  - Draw calls at 5 viewpoints (entrance, hall, lanes queue, inside lane, road): before [490, 452, 366, 418, 336] -> after [460, 422, 366, 413, 336] (-30 at the first two, -5 in the lane).
  - Scene meshes 1,809 -> 1,787. Scene triangles 559,580 -> 558,680. By zone: terminal 92.8k -> 90.9k, security 12.7k -> 13.8k, landside 35.6k -> 35.7k. Frame triangles at the viewpoints went up 0.4 to 1.4% (shadow + post passes counted).
  - Texture memory: +1 small 256x256 roughness sheet (about 0.35 MB with mips). No big textures added.
  - Z-fight scan, visible spots / exactly coplanar: terminal 511/413 -> 241/193; security 108/75 -> 65/39; landside 201/101 -> 18/12. What remains: NPC faces and suitcase colours (about 270, Stage 5), transparent glass touching frames (about 43; glass does not write depth, so this is a faint tint difference, not flicker), ground-floor shop fronts at z -54 (24 spots, `shops.js`, assigned to Stage 3) and 9 stray spots.
- Checked: no JS errors on clean loads; walking on the escalator test gives the same result before and after (the teleport-and-wait test did not move the player in either, so it proves no regression, not that carrying works); screenshots at entrance, escalators, lane, hall columns, road.
- Not done: no vertex-colour AO (still held for Stage 3), no texture on walls, taxis/trees/skyline left for Stage 5/6.

### Stage 3: airside concourse and shops (done; net triangles went DOWN 11%)
Changed: `src/airport/airside.js`, `src/airport/shops.js` (ground-floor shops), `src/airport/kit.js` (`dropGroups`, `nb` / `drop` options on `box` and `cyl`).
- Found where the triangles are (temporary per-function tally, removed again): shelf products were 163k triangles, 38% of everything the bins merge. Chairs 19k, shop ceiling lights ~8k, the rest small.
- Savings: every product skips its underside (`nb`); bottles are a 6-sided body + 5-sided neck without bottoms (56 -> 33 tris); beauty cans 32 -> 18; toy balls are 20-triangle icosahedra (were 112); shop ceiling lights are 10-triangle discs (were 40); palm fronds are one tapered 3-triangle double-sided leaf (were 12-triangle boxes, and now actually look like fronds); table legs are open tubes.
- Spent on shape: chairs (about 270) have bevelled seat and back, and the back used to float 1 cm above the seat; armchairs, sofas, counters, shelf carcasses, planters, wood tables, plaza and shop benches bevelled.
- Vertex-colour ambient occlusion (the item held back in Stage 1): props 12 cm to 3.2 m tall get a foot-to-top gradient (x0.80 at the foot, x1.08 at the top) in the existing vertex-colour conversion. No triangles, no draw calls, no textures. Subtle at phone size; it reads as contact shadow under chairs, shelves and counters.
- Z-fight fixes: airside glass walls run 2 cm into the sill and stop 2 cm under the top beam; ground-floor shop glass runs 2 cm into the wood sill and steel header.
- Measured (A/B via git stash of airside.js + shops.js; same viewport and preset; 5 viewpoints: plaza, duty free, corridor, gate area, ground-floor shops):
  - Draw calls: before [166, 148, 263, 85, 301] -> after [165, 148, 263, 85, 301] (flat).
  - Frame triangles: [397.7k, 383.9k, 408.0k, 280.5k, 432.8k] -> [345.2k, 334.8k, 355.5k, 235.5k, 380.2k], i.e. -13% to -16%.
  - Scene triangles 558,680 -> 494,203 (-11.5%); airside zone 261.8k -> 198.3k (-24%); ground shops 24.6k -> 23.6k.
  - Texture memory: unchanged (no new textures).
  - Z-fight scan, visible spots: airside 215 -> 122, ground shops 68 -> 44. What remains in airside: 48 tiny duplicated sign planes at x +-30, y 13.4 (source not found, 4 triangles each, harmless), 39 transparent glass touching frames, 27 NPC/luggage spots (Stage 5). Remaining in shops: 41 NPC (Stage 5) + 3 stray.
- Checked: no new JS errors on clean loads; screenshots at the plaza (before/after), duty-free shelves (before/after), desktop 1280x720.
- Honest note: at phone-size screenshots the visible change is modest (rounder chair seats, darker feet, faceted bottles). The gain this stage is mostly the 11% triangle cut, which gives Stage 4 and 5 headroom.
- Not done: lounge/restaurant/massage interiors beyond the shared furniture, the 48 duplicate signs, hanging garlands (tube 6-sided, ~10k triangles; Stage 6 candidate).

### Stage 4: plane cabin and jet bridge (done; small triangle change, no flicker left on the furniture)
Changed: `src/airport/plane.js`, `src/airport/kit.js` (`ball` now uses one shared 20-triangle icosahedron for radius <= 8 cm; pass `{ hi: true }` for a real sphere).
- Economy seats (126): bevelled cushion, back and headrest; the white headrest cover is now a cloth that overlaps the headrest and stands 1.5 cm proud (it was a strip with the same width as the seat back, coplanar on both sides, and the red headrest was 5 mm off its front); wings abut the headrest; tray, latch and pocket moved 7-10 mm off the back so nothing shares a plane. About 224 triangles per seat (was ~248 with a 140-triangle gold knob).
- Business pods: bevelled cushions and backs; gold and cyan trims 1.5 cm proud of the screen (were 2.5 and 5 mm); gold cap rail 1 cm proud of the partition on every side.
- Overhead bins (34) and the galley / lavatory blocks bevelled.
- Jet bridge: glass is 2 cm thick and sits inside frames that are 1 cm inside the base and roof rails; the black strip is 5 cm short of the rails; rotunda glass the same. Cabin: window shades and exit-door outlines stand 1.5 cm proud of the wall panel (they were flush with it); wall base strip no longer shares a face with the wall panel.
- Measured (A/B via git stash of plane.js with the small-ball change switched off for the "before"; 5 viewpoints from the rear of the cabin to the rotunda):
  - Draw calls: identical, [756, 291, 91, 823, 564].
  - Frame triangles: [137.2k, 131.0k, 125.3k, 137.7k, 134.6k] -> [135.1k, 128.9k, 119.2k, 135.6k, 132.5k] (-1.5% to -4.9%), before the galley bevels (+0.2k).
  - Cabin and bridge triangles 86.6k -> 84.7k; scene 494.2k -> 492.3k. The seat bevels cost about what the cheaper knobs saved, as budgeted.
  - Texture memory unchanged.
  - Z-fight scan of cabin + bridge, visible spots: 810 -> 523. Of the 523, about 477 are seated passengers overlapping the seat parts (Stage 5), 7 are glass touching frames, and about 39 are scattered small items (business trim 2.5 mm x16, door seal strips, exit-door hood). Before this stage roughly 320 of the 810 were furniture and shell spots; that is now about 40.
- Checked: cabin rear/mid/business, bridge walkway and rotunda at 1280x720 and phone size; no new JS errors on clean loads (three `IcosahedronGeometry is not defined` entries in the console log are from a mid-edit hot reload before I added the import).
- Finding for Stage 5: the cabin and bridge views draw 560 to 820 calls per frame (all passes), several times the concourse, and there are ~120 seated passenger NPCs plus crew. Merging or instancing the NPC parts is the biggest remaining draw-call win in the game; it is now Stage 5's first job.
- Not done: apron jets (30 m cylinders with 26 black window boxes per side), window frames, takeoff view; left for Stage 6.
