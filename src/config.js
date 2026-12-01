// Every tunable constant lives here; the rest of src/ holds no theme values.

// --- Identity -------------------------------------------------------------
export const GAME_SLUG = 'explore-the-world' // slug registered on bloxity.io
export const GAME_TITLE = 'Explore the World'

// Forces the Bloxity SDK and avatar CDN to be treated as unavailable (see .env.example).
export const DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true'

// --- World (metres: +X east, +Z south, +Y up) -------------------------------
export const GROUND_Y = 0
// The ground (world.js): one convex slab of land in a sea. The shoreline sweeps from
// the front edge (-Z) back toward +Z on both wings.
export const BEACH = {
  front: -46, // z of the shoreline at the front edge
  back: 90, // z of the back edge
  halfWidth: 75, // x extent of the wings
  wingZ: 24, // z of the shoreline at the far left/right ends
  gateEdge: 21.5, // half-width of the straight shoreline at the front edge
  depth: 4, // slab thickness above the sea floor
  tile: 18, // m per sand texture tile
  fenceHeight: 3, // invisible wall around the sand so nobody walks into the sea
}
export const WATER = { level: -0.6, size: 1400, color: '#12a9e6', shallow: '#7ff0ff' }
export const SPAWN = { x: -34, y: 0.05, z: 19 } // on the road in front of the terminal (airport/layout.js SPAWN_POINT)
export const SPAWN_FACING = Math.PI // yaw the character faces on spawn (PI = toward -Z)

// --- Player modes (modes.js) -------------------------------------------------
// 'character' = third-person chase cam with the avatar on screen.
// 'player' = first-person, the camera is the player's eyes and the avatar is hidden.
export const MODES = ['character', 'player']
export const START_MODE = 'character'

// --- Physics (physics.js, player.js) ------------------------------------------
export const PHYSICS = {
  gravity: -22, // m/s^2 for dynamic bodies and the player
  fixedStep: 1 / 60, // s per physics tick; rendering interpolates between ticks
  maxSubSteps: 5, // a long frame never runs more ticks than this
  walkSpeed: 8, // m/s
  sprintSpeed: 14, // m/s with Shift held
  accel: 70, // m/s^2 toward the target velocity on the ground
  airAccel: 22, // m/s^2 steering while airborne
  decel: 60, // m/s^2 when no key is held
  turnSpeed: 12, // rad/s the body turns toward its heading
  jumpSpeed: 8.5, // m/s
  coyoteTime: 0.1, // s after leaving a ledge a jump still counts
  jumpBuffer: 0.12, // s a jump pressed before landing is remembered
  stepHeight: 0.45, // m autostep
  maxSlope: 50, // degrees the player can walk up
  snapToGround: 0.4, // m the controller stays glued to downward steps and slopes
  pushMass: 80, // kg the character weighs when shoving crates
  killY: -6, // sank this far: respawn
}
export const PLAYER_DIMS = { radius: 0.75, height: 1.8 } // capsule the character controller moves

// --- Look ------------------------------------------------------------------
export const RENDER = { exposure: 1.0 }
export const FOG = { near: 170, far: 650 }
// The two lighting moods lighting.js blends between (key N toggles).
export const TIME_OF_DAY = {
  transition: 2.5, // s to blend day <-> night
  day: {
    zenith: '#1576f0',
    horizon: '#a9e2ff',
    sunColor: '#fff4de',
    // Sun + hemi + env together keep the pale sand (#eed39c) near its own tan;
    // much more and ACES washes it (and the props) out to grey-white.
    sunIntensity: 2.4,
    sunElevation: 55, // degrees above the horizon
    sunAzimuth: 35, // degrees, 0 = from +Z
    hemiSky: '#e4f2ff',
    hemiGround: '#d8c39a',
    hemiIntensity: 0.8,
    envIntensity: 0.45,
    lampIntensity: 0,
    stars: 0,
    exposure: 0.95,
  },
  night: {
    zenith: '#050b22',
    horizon: '#24345e',
    sunColor: '#9fb4ff', // the moon
    sunIntensity: 0.55,
    sunElevation: 38,
    sunAzimuth: -60,
    hemiSky: '#3a4c80',
    hemiGround: '#1a1a22',
    hemiIntensity: 0.35,
    envIntensity: 0.25,
    lampIntensity: 30,
    stars: 1,
    exposure: 1.15,
  },
}
export const LIGHT = {
  shadowRange: 60, // half-width of the sun's shadow box around the player
  lampColor: '#ffb35c',
  lampDistance: 22,
}

// Default (fallback) character look, used only when player.glb cannot load.
export const CHARACTER_COLORS = { skin: '#f2c79a', suit: '#2f6fd0', hair: '#4a2f1c' }

export const MATERIAL_PBR = {
  PLAYER: { roughness: 0.7, metalness: 0 },
  GROUND: { roughness: 0.95, metalness: 0 },
}

// --- Graphics presets, picked by the Bloxity graphics_quality setting ----------
export const GRAPHICS_PRESETS = {
  Low: { shadows: false, shadowMap: 512, antialias: false, dpr: 1, bloom: false, particles: 0.35 },
  Medium: { shadows: true, shadowMap: 1024, antialias: false, dpr: 1.25, bloom: false, particles: 0.6 },
  High: { shadows: true, shadowMap: 2048, antialias: true, dpr: 2, bloom: true, particles: 1 },
  Ultra: { shadows: true, shadowMap: 4096, antialias: true, dpr: 2, bloom: true, particles: 1 },
}

// Bloom (postfx.js): only HDR-bright pixels (above threshold, linear, before
// tone mapping) glow: neon rails, waterfall, VIP gate, particles. Sunlit sand
// stays under the threshold.
export const BLOOM = { strength: 0.6, radius: 0.35, threshold: 2.0 }
// Neon materials (propkit.js): k = HDR colour multiplier with bloom on; with
// bloom off they are capped at plainMax so they stay coloured, not white.
export const NEON = { k: 3.5, plainMax: 1.2 }

// Phones and tablets default to a lighter preset when the portal sends no value,
// and any preset is capped there (a phone at DPR 3 renders 9x the pixels; bloom
// is a full-screen multi-pass blur, so it stays off on phones).
export const COARSE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
export const DEFAULT_GRAPHICS = COARSE_POINTER ? 'Medium' : 'High'
export const MOBILE_GRAPHICS_CAP = { dpr: 1.5, shadowMap: 1024, particles: 0.6 }

// The preset to render with on this device.
export function graphicsPreset(name) {
  const p = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS]
  if (!COARSE_POINTER) return p
  const cap = MOBILE_GRAPHICS_CAP
  return { ...p, dpr: Math.min(p.dpr, cap.dpr), shadowMap: Math.min(p.shadowMap, cap.shadowMap), bloom: false, particles: Math.min(p.particles, cap.particles) }
}

// --- Touch controls (touch.js) --------------------------------------------------
export const TOUCH = {
  deadZone: 0.12, // fraction of the joystick radius that does nothing
  lookScale: 1.5, // touch drag pixels -> look, relative to a mouse pixel
  pinchPixelsPerNotch: 30, // finger spread change that equals one wheel notch
}

// --- Camera (camera.js) -------------------------------------------------------
export const CAMERA = {
  fov: 70,
  near: 0.25, // a larger near plane keeps depth precision (no z-fighting on far surfaces)
  far: 900,
  startPitch: 0.14, // radians above the horizon (low chase cam)
  minPitch: -0.35,
  maxPitch: 1.25,
  firstPersonPitch: 1.45, // |pitch| limit looking up/down in player mode
  eyeHeight: 0.92, // eye height as a fraction of player height (player mode)
  distance: 12.4, // resting boom length, m
  minDistance: 2.5, // wheel in past this enters player mode
  maxDistance: 26,
  followLerp: 14, // 1/s: the one smoothing stage, on the point the camera follows
  targetHeight: 1.2, // look-at point as a fraction of player height
  lookSensitivity: 0.0026, // rad per pixel of mouse movement
  zoomStep: 0.9, // m per wheel notch
  zoomEase: 12, // 1/s the zoom glides to its target
  speedFov: 6, // degrees the FOV widens at sprint speed
  speedEase: 3, // 1/s the speed framing eases in and out
  clearEase: 6, // 1/s the boom eases back out once a wall stops blocking it
}

// --- Bloxity (bloxity.js, avatar/) -------------------------------------------------
// SDK setting keys this game listens for; registering a listener makes the control
// appear in the portal's settings menu.
export const SETTINGS = {
  graphics_quality: { def: DEFAULT_GRAPHICS, type: 'enum', values: ['Low', 'Medium', 'High', 'Ultra'] },
  camera_sensitivity: { def: '1', type: 'number', min: 0.1, max: 5 },
  show_fps: { def: 'false', type: 'bool' },
  master_volume: { def: '80', type: 'number', min: 0, max: 100 },
  music_volume: { def: '80', type: 'number', min: 0, max: 100 },
  fullscreen: { def: 'false', type: 'bool' },
}

// The base rig, measured from player.glb: origin at the feet, 6.4 units tall at bind pose.
export const RIG_HEIGHT = 6.4
// Bind-pose values of the rig nodes the SDK proportions drive.
export const RIG = { armOffsetX: 2, legOffsetX: 0.6, neckOffsetY: 0.6 }
// getProportions() ranges, straight from the SDK spec; clamped before they reach the scene graph.
export const PROPORTIONS = {
  height: { def: 1, min: 0.5, max: 1.6 },
  shoulderWidth: { def: 1, min: 0.5, max: 1.5 },
  armLength: { def: 1, min: 0.05, max: 3 },
  legOffsetX: { def: 1, min: -0.7, max: 5 },
  torsoScaleX: { def: 1, min: 0.3, max: 2 },
  neckHeight: { def: 1, min: 0.94, max: 1.2 },
  headScale: { def: 1, min: 0.3, max: 2.6 },
}

// Procedural animation (avatar/animator.js), ported from Clean Leaves for Loot.
// Rotations are radians in CHARACTER space: +X swings a limb backward, +Y yaws, +Z rolls.
const deg = (d) => (d * Math.PI) / 180
export const ANIM = {
  airborneDelay: 0.07, // s off the ground before the air pose (ignores a step down a ledge)
  // Walk -> run is one cycle at two depths; phase advances with distance travelled.
  locomotion: {
    minFrequency: 0.7,
    maxFrequency: 3.6,
    strideDistance: 3.8, // m per cycle
    idleSpeed: 0.6,
    walkSpeed: 2.5,
    runSpeed: 8,
    sprintSpeed: 13,
    hipSwing: { walk: deg(22), run: deg(42), sprint: deg(56) },
    kneeBend: { walk: deg(30), run: deg(58), sprint: deg(72) },
    armSwing: { walk: deg(18), run: deg(36), sprint: deg(52) },
    elbowBend: { walk: deg(14), run: deg(44), sprint: deg(70) },
    torsoTwist: { walk: deg(4), run: deg(7), sprint: deg(9) },
    torsoLean: { walk: deg(3), run: deg(10), sprint: deg(18) },
    headCounterTwist: { walk: deg(2), run: deg(4), sprint: deg(5) },
    torsoRoll: { walk: deg(2), run: deg(3), sprint: deg(3) },
    bob: { walk: 0.03, run: 0.07, sprint: 0.09 }, // m, on the avatar root
    bankAngle: deg(9),
    bankRate: 8,
  },
  idle: {
    breathFrequency: 0.35,
    breathAmount: deg(1.8),
    breathBob: 0.007,
    basePose: {
      ArmL1: { x: deg(-4), z: deg(8) },
      ArmL2: { x: deg(12) },
      ArmR1: { x: deg(-4), z: deg(-8) },
      ArmR2: { x: deg(12) },
      LegL1: { x: deg(-4) },
      LegR1: { x: deg(4) },
    },
  },
  airborne: {
    rise: {
      LegL1: { x: deg(-38) }, LegR1: { x: deg(8) }, LegL2: { x: deg(62) }, LegR2: { x: deg(40) },
      ArmL1: { x: deg(-40), z: deg(34) }, ArmR1: { x: deg(-30), z: deg(-34) },
      ArmL2: { x: deg(30) }, ArmR2: { x: deg(30) }, Spine1: { x: deg(6) },
    },
    fall: {
      LegL1: { x: deg(-14) }, LegR1: { x: deg(10) }, LegL2: { x: deg(22) }, LegR2: { x: deg(18) },
      ArmL1: { x: deg(-70), z: deg(40) }, ArmR1: { x: deg(-60), z: deg(-40) },
      ArmL2: { x: deg(20) }, ArmR2: { x: deg(20) }, Spine1: { x: deg(-4) },
    },
    velocityReference: 8, // m/s vertical speed that reads as fully rising / falling
  },
  landing: {
    duration: 0.16,
    pose: {
      LegL1: { x: deg(-34) }, LegR1: { x: deg(-34) }, LegL2: { x: deg(58) }, LegR2: { x: deg(58) },
      ArmL1: { x: deg(-18), z: deg(20) }, ArmR1: { x: deg(-18), z: deg(-20) }, Spine1: { x: deg(14) },
    },
    bobY: -0.2,
  },
  transitions: { toLocomotion: 0.14, toAirborne: 0.12, toLanding: 0.06 }, // s to blend a pose change
}

export const FONT_FAMILY = 'Fredoka'

export function clamp(n, min, max) {
  return n < min ? min : n > max ? max : n
}

// Coerce one raw SDK string against its SETTINGS entry.
export function coerceSetting(key, raw) {
  const spec = SETTINGS[key]
  if (!spec) return raw
  const value = raw === '' || raw == null ? spec.def : raw
  if (spec.type === 'bool') return value === 'true' || value === true
  if (spec.type === 'enum') return spec.values.includes(value) ? value : spec.def
  const n = Number(value)
  return clamp(Number.isFinite(n) ? n : Number(spec.def), spec.min, spec.max)
}

// --- Destination streets (airport/city.js, ported from Dont-miss-your-flight): the arrival street + landmark per city ---
// The street is built in its own pocket far from the airport and cabin. Flags are documented at the top of city.js.
export const CITY_SITE = { x: 2000, y: 0, z: 0 }
export const CITIES = {
  CDG: { name: 'Paris', walls: ['#eadcc0', '#e4d3b1', '#efe4cc', '#ddc9a5', '#e8dbc0'], trim: '#f7f1e3', roof: 'mansard', fireEscapes: false, balconies: true, shops: ['café', 'boulangerie', 'fleurs', 'fromagerie', 'crêpes', 'librairie', 'pâtisserie', 'bistro'], awnings: ['#b3202a', '#1f3f7a', '#2a6a3a', '#7a1f4a'], taxi: '#f5f5f5', bus: null, landmark: 'eiffel', sidewalk: '#d8d0c0', tree: '#4c9640' },
  FCO: { name: 'Rome', walls: ['#d9a066', '#c9824e', '#e3b779', '#b8653a', '#e8c690', '#cf8f5a'], trim: '#f1e4c8', roof: 'tiles', roofCol: '#b5562e', balconies: true, classicLamps: true, shops: ['gelato', 'trattoria', 'espresso', 'pizzeria', 'pasta', 'leather', 'farmacia', 'vino'], awnings: ['#2a5c3a', '#7a1f2a', '#c8782a', '#1b3d6b'], taxi: '#f4f4f0', bus: null, landmark: 'colosseum', sidewalk: '#d6c8ae', tree: '#4a7a34' },
  KEF: { name: 'Reykjavik', walls: ['#d6232e', '#f2c230', '#2a8ad6', '#f4f4f0', '#3aaa6a', '#2a3a4a'], trim: '#ffffff', roof: 'tiles', roofCol: '#2a3a4a', corrugated: true, snow: true, pines: true, shops: ['hot dogs', 'wool sweaters', 'fish soup', 'bakery', 'puffins', 'skyr', 'records', 'hot springs'], awnings: ['#1b3d6b', '#d6232e', '#2a6a3a', '#1b1d22'], taxi: '#f2f2f2', bus: null, landmark: 'hallgrim', sidewalk: '#e6eaee', tree: '#2f5a3a' },
  NPL: { name: 'North Pole', walls: ['#c8202b', '#f4f4f0', '#2f7a4a', '#d9a63a', '#a8283a', '#e6dcc8'], trim: '#ffffff', roof: 'gable', roofCol: '#f2f5f9', snow: true, pines: true, lanterns: true, lanternCol: '#ffd23b', classicLamps: true, shutters: '#2f7a4a', shops: ['toy workshop', 'candy canes', 'hot cocoa', 'gingerbread', 'elf tailor', 'snow globes', 'cookies', 'mittens'], awnings: ['#c8202b', '#1f6a3a', '#f4f4f0', '#1b1d22'], taxi: '#d6232e', bus: null, landmark: 'workshop', sidewalk: '#eef2f6', tree: '#2f5a3a' },
  EDI: { name: 'Edinburgh', walls: ['#a89a86', '#8f8678', '#b9ad98', '#7d7468', '#c4b8a2'], trim: '#e8e2d4', roof: 'chimneys', classicLamps: true, railings: true, shops: ['whisky', 'tartan', 'shortbread', 'pipes & drums', 'books', 'haggis', 'tea room', 'woollens'], awnings: ['#1b3d6b', '#2a5c3a', '#7a1f2a', '#1b1d22'], taxi: '#15171c', bus: '#7a1f2a', landmark: 'castle', sidewalk: '#bdb9b0', tree: '#3d7a3e' },
  LAP: { name: 'Lapland', walls: ['#8a5a3a', '#a8683c', '#c98a52', '#6a4228', '#b87a48'], trim: '#f4efe5', roof: 'gable', roofCol: '#f2f5f9', snow: true, pines: true, lanterns: true, lanternCol: '#ffcf6a', shutters: '#2f5a3a', shops: ['reindeer stew', 'husky rides', 'wool socks', 'aurora tours', 'sauna', 'cloudberry jam', 'crafts', 'hot berry juice'], awnings: ['#2f5a3a', '#7a1f2a', '#1b3d6b', '#1b1d22'], taxi: '#f2f2f2', bus: null, landmark: 'lodge', sidewalk: '#e6eaee', tree: '#2f5a3a' },
}

// --- In-flight life (src/inflight.js, ported from Dont-miss-your-flight): seat belt, turbulence, meals, seat screen, photo mode ---
export const INFLIGHT = {
  belt: { graceS: 6, goodCoins: 5, stumble: 6.5, bonk: 0.6 }, // s to buckle for the bonus, coins, knock-back speed, jolt
  turbulence: { first: [14, 22], every: [28, 48], duration: 9, shake: 0.95 }, // s after the cruise starts / between bumps / long
  menu: {
    maxTray: 3, // dishes on your tray at once
    scale: 1.5, // food + trays drawn bigger than life (the avatars are chunky)
    deliverIn: [2.5, 5], // s before the attendant sets down your order
    // tier 3 = Economy, 2 = Premium, 1 = Business (the First cabin dishes are left out: this plane has no First)
    items: [
      { id: 'chicken', tier: 3, cat: 'meal', name: 'Chicken & Rice', icon: '🍗', price: 35, bites: 5, sound: 'chew', crumbs: ['#c9773a', '#f4ecd8'], effect: 'full', desc: 'Roast chicken, buttery rice and peas.' },
      { id: 'pasta', tier: 3, cat: 'meal', name: 'Tomato Pasta', icon: '🍝', price: 35, bites: 5, sound: 'slurp', crumbs: ['#f1c75a', '#d2412a'], effect: 'full', desc: 'Penne in a rich tomato sauce.' },
      { id: 'sandwich', tier: 3, cat: 'meal', name: 'Club Sandwich', icon: '🥪', price: 25, bites: 4, sound: 'crunch', crumbs: ['#e8c07a', '#7ac943'], effect: 'full', desc: 'Toasted triple-decker, cut in triangles.' },
      { id: 'noodles', tier: 3, cat: 'meal', name: 'Cup Noodles', icon: '🍜', price: 20, bites: 4, sound: 'slurp', crumbs: ['#f3d27a', '#ffffff'], effect: 'warm', desc: 'Steaming hot. Watch your tongue!' },
      { id: 'chips', tier: 3, cat: 'snack', name: 'Potato Chips', icon: '🥔', price: 15, bites: 6, sound: 'crunch', crumbs: ['#f2c94c', '#e0a72e'], effect: 'none', desc: 'The crunchiest bag on board.' },
      { id: 'popcorn', tier: 3, cat: 'snack', name: 'Movie Popcorn', icon: '🍿', price: 14, bites: 5, sound: 'crunch', crumbs: ['#fff3c4', '#f2c94c'], effect: 'happy', desc: 'Buttery, salty, made for the seat screen.' },
      { id: 'cookie', tier: 3, cat: 'snack', name: 'Choc Chip Cookie', icon: '🍪', price: 12, bites: 3, sound: 'crunch', crumbs: ['#c98a4a', '#4a2a14'], effect: 'happy', desc: 'Still warm from the galley oven.' },
      { id: 'cola', tier: 3, cat: 'drink', name: 'Cola', icon: '🥤', price: 15, bites: 3, sound: 'fizzy', crumbs: ['#5a2a14'], effect: 'jump', desc: 'Ice-cold and fizzy. Bouncy legs!' },
      { id: 'juice', tier: 3, cat: 'drink', name: 'Orange Juice', icon: '🧃', price: 15, bites: 3, sound: 'sip', crumbs: ['#ff9d2e'], effect: 'speed', desc: 'Freshly squeezed vitamin boost.' },
      { id: 'tea', tier: 3, cat: 'drink', name: 'Hot Tea', icon: '🍵', price: 10, bites: 3, sound: 'sip', crumbs: ['#b5733a'], effect: 'calm', desc: 'A proper cuppa. So relaxing.' },
      { id: 'burger', tier: 2, cat: 'meal', name: 'Burger & Fries', icon: '🍔', price: 55, bites: 5, sound: 'chew', crumbs: ['#e3a04a', '#7ac943', '#d2412a'], effect: 'full', desc: 'Double patty, cheese, crispy fries.' },
      { id: 'curry', tier: 2, cat: 'meal', name: 'Spicy Curry', icon: '🍛', price: 50, bites: 5, sound: 'chew', crumbs: ['#e0812a', '#ffffff'], effect: 'spicy', desc: 'Fiery! Fire burps guaranteed.' },
      { id: 'cheesecake', tier: 2, cat: 'dessert', name: 'Strawberry Cheesecake', icon: '🍰', price: 40, bites: 3, sound: 'creamy', crumbs: ['#fff3d6', '#e8434f'], effect: 'happy', desc: 'Creamy, with a strawberry crown.' },
      { id: 'smoothie', tier: 2, cat: 'drink', name: 'Berry Smoothie', icon: '🍹', price: 30, bites: 3, sound: 'slurp', crumbs: ['#c03a8a'], effect: 'speed', desc: 'Slurp it through the straw!' },
      { id: 'coffee', tier: 2, cat: 'drink', name: 'Espresso', icon: '☕', price: 25, bites: 2, sound: 'sip', crumbs: ['#5a3418'], effect: 'turbo', desc: 'Double shot. Sprint like the wind.' },
      { id: 'steak', tier: 1, cat: 'meal', name: 'Steak & Mash', icon: '🥩', price: 110, bites: 6, sound: 'chew', crumbs: ['#7a3a22', '#f4ecd8'], effect: 'sleepy', desc: 'Fillet, creamy mash, red wine jus.' },
      { id: 'sushi', tier: 1, cat: 'meal', name: 'Sushi Platter', icon: '🍣', price: 95, bites: 6, sound: 'chew', crumbs: ['#ff8a6a', '#ffffff'], effect: 'full', desc: 'Salmon nigiri and maki rolls.' },
      { id: 'lavacake', tier: 1, cat: 'dessert', name: 'Lava Cake', icon: '🧁', price: 80, bites: 4, sound: 'creamy', crumbs: ['#4a2414', '#ffffff'], effect: 'happy', desc: 'Molten chocolate centre. Oozy!' },
      { id: 'mocktail', tier: 1, cat: 'drink', name: 'Sunset Mocktail', icon: '🍸', price: 60, bites: 3, sound: 'fizzy', crumbs: ['#ff7a3a'], effect: 'jump', desc: 'Sparkling passionfruit and orange.' },
    ],
  },
}
