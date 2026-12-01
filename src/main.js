import { ACESFilmicToneMapping, Clock, Group, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { CAMERA, DEFAULT_GRAPHICS, graphicsPreset, RENDER } from './config.js'
import * as bloxity from './bloxity.js'
import { install as installInput, onKey } from './input.js'
import { installTouch } from './touch.js'
import { createPlayerBody, interpolate as interpolatePlayer, player, resetPlayer, respawn } from './player.js'
import { setCameraSensitivity, syncYawToPlayer, update as updateCamera } from './camera.js'
import { onModeChanged, setMode, toggleMode } from './modes.js'
import { bodyCount, initPhysics, stepPhysics } from './physics.js'
import { createLighting } from './lighting.js'
import { createClouds } from './world.js'
import { bakeAll, bakeAtlasSigns, setSignAtlas } from './airport/kit.js'
import { buildTerminal } from './airport/terminal.js'
import { buildLandside } from './airport/landside.js'
import { buildCheckIn } from './airport/checkin.js'
import { buildShops } from './airport/shops.js'
import { buildSecurity } from './airport/security.js'
import { createNpcs, walkers } from './airport/npc.js'
import { createGame } from './airport/game.js'
import { makeSuitcase } from './airport/props.js'
import { buildAirside } from './airport/airside.js'
import { buildPlane } from './airport/plane.js'
import { createCity } from './airport/city.js'
import { createSeatScreen } from './seatScreen.js'
import { createPhoto } from './photo.js'
import { CITY_SITE } from './config.js'
import { initAudio, playSfx, updateAudio } from './audio.js'
import { createHud } from './ui/hud.js'
import { createTools } from './ui/tools.js'
import { inputState } from './input.js'
import { getYaw } from './camera.js'
import { mulberry32 } from './textures.js'
import { T } from './airport/layout.js'
import { createPostFx } from './postfx.js'
import { setNeonBloom } from './propkit.js'
import { buildDefaultCharacter, loadBaseCharacter } from './avatar/character.js'
import { applyProportions, attachEquippedAccessories } from './avatar/loader.js'
import { dressWithKit, loadCustomCharacter } from './avatar/kit.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { createNet } from './net.js'
import { encodeLook } from './avatar/share.js'
import { createRemotePlayers } from './remotePlayers.js'
import { installFeatures } from './features.js'
import { createCollectibles } from './airport/collectibles.js'
import { createTrails } from './trails.js'
import { recolorSuitcase } from './airport/props.js'

// Boot order: Bloxity SDK -> renderer -> Rapier (async wasm) -> ground + sky + lighting,
// player body -> avatar (async, swaps in when ready) -> loop. The SDK is optional at every step.
let lighting = null
let renderer = null
let postfx = null
let features = null // src/features.js: ads, leaderboards, chat bubbles, emotes

// Settings come from the portal's settings menu (or their defaults offline).
function applySetting(key, value) {
  features?.applySetting?.(key, value)
  if (key === 'camera_sensitivity') setCameraSensitivity(value)
  else if (key === 'fullscreen') bloxity.requestFullscreen(value)
  else if (key === 'graphics_quality' && renderer) {
    const next = graphicsPreset(value)
    renderer.shadowMap.enabled = next.shadows
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, next.dpr))
    lighting?.setShadows(next)
    postfx?.configure(next)
    setNeonBloom(next.bloom)
    postfx?.setSize(window.innerWidth, window.innerHeight)
  }
}
bloxity.onSetting(applySetting)
bloxity.init()

// --- Renderer ---------------------------------------------------------------
const preset = graphicsPreset(bloxity.settings.graphics_quality)
renderer = new WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' })
renderer.outputColorSpace = SRGBColorSpace
renderer.toneMapping = ACESFilmicToneMapping
renderer.toneMappingExposure = RENDER.exposure
renderer.shadowMap.enabled = preset.shadows
renderer.shadowMap.type = PCFSoftShadowMap
renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.dpr))
document.body.appendChild(renderer.domElement)
installInput(() => bloxity.showMenu(), renderer.domElement) // Esc opens the portal menu

const scene = new Scene()
const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far)
postfx = createPostFx(renderer, scene, camera)
postfx.configure(preset)

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight)
  postfx.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
resize()

for (const key of Object.keys(bloxity.settings)) applySetting(key, bloxity.settings[key])

// --- Physics + ground + sky --------------------------------------------------
bloxity.loadingStep('Starting physics')
await initPhysics()

lighting = createLighting(scene, renderer, preset)
scene.add(createClouds())
const ctx = { interactables: [], npcs: [], shops: [], boards: [], zones: [] }
const landside = buildLandside(scene)
const terminal = buildTerminal(scene)
buildCheckIn(scene, ctx)
buildShops(scene, ctx)
const security = buildSecurity(scene, ctx)
setSignAtlas(false) // airside and the cabin manage their own sign canvases
const airside = buildAirside(scene, ctx)
const plane = buildPlane(scene, ctx)
const city = createCity(scene) // the destination street: built on arrival, cleared on Fly Again
setSignAtlas(true)
const rand = mulberry32(555)
ctx.npcs.push(
  ...walkers(rand, 6, [{ x0: -6, x1: 6, z0: -24, z1: -3 }, { x0: -40, x1: 40, z0: 3, z1: 7 }, { x0: -27.5, x1: -24.5, z0: -10, z1: 8 }, { x0: 24.5, x1: 27.5, z0: -10, z1: 8 }, { x0: -40, x1: 40, z0: -52, z1: -50.5 }], 0),
  ...walkers(rand, 3, [{ x0: -8, x1: 8, z0: -45, z1: -40 }], T.UP),
  // pedestrians for the destination street (it only exists after landing; they stroll the sidewalks)
  ...walkers(rand, 12, [-1, 1].flatMap((sd) => [{ x0: CITY_SITE.x + (sd < 0 ? -11 : 8.6), x1: CITY_SITE.x + (sd < 0 ? -8.6 : 11), z0: CITY_SITE.z + 2, z1: CITY_SITE.z + 70 }, { x0: CITY_SITE.x + (sd < 0 ? -11 : 8.6), x1: CITY_SITE.x + (sd < 0 ? -8.6 : 11), z0: CITY_SITE.z + 70, z1: CITY_SITE.z + 140 }]), CITY_SITE.y + 0.2),
)
bakeAll(scene) // merges every static prop per material
bakeAtlasSigns(scene) // and every static sign into a few chunked meshes
// loose (unbaked) meshes are small props and signs: they do not cast shadows (halves the shadow pass cost)
scene.traverse((o) => {
  if (o.isMesh && o.matrixAutoUpdate && o.castShadow && !o.userData.keepShadow) o.castShadow = false
})
initAudio()
const hud = createHud()
createPlayerBody()
syncYawToPlayer()

// --- Player avatar ----------------------------------------------------------
// The Bloxity base rig (player.glb; procedural fallback if it fails), dressed
// with the signed-in player's equipped cosmetics and body proportions. It
// rebuilds on customizer edits and sign-in/out.
const playerGroup = new Group()
scene.add(playerGroup)
let avatar = null
let animator = null
let generation = 0
let avatarKit = null // character-kit handle while Boxity dresses the rig
let avatarReady = false

function setAvatar(next) {
  if (avatar) playerGroup.remove(avatar)
  disposeAnimator(animator)
  avatar = next
  playerGroup.add(avatar)
  animator = makeAnimator(avatar)
}

setAvatar(buildDefaultCharacter()) // visible immediately; replaced once the rig loads
const playerBag = makeSuitcase('#1f8a4c')
playerBag.position.set(0.62, 0, -0.45)
playerGroup.add(playerBag)
let seated = null // { x, y, z, yaw } while sitting
let seatedFor = 0
function setSeated(on, seat) {
  if (on) {
    seated = seat
    seatedFor = 0
    resetPlayer({ x: seat.x, y: seat.y ?? 0, z: seat.z }, seat.yaw ?? Math.PI)
    syncYawToPlayer()
    playerBag.visible = false
  } else {
    seated = null
    playerBag.visible = true
  }
}
const npcSys = createNpcs(scene, ctx.npcs)
plane.onEvent = (name) => {
  if (name === 'seatbelt-ding') playSfx('chime')
  else if (name === 'liftoff') playSfx('boarding-chime')
  else if (name === 'touchdown') playSfx('boarding-chime')
  game?.onPlaneEvent(name)
}
let net = null // server link (src/net.js), created below once the game exists
// Other players on the same aircraft / at the destination when you land (x > 500: cabin pocket + city site).
const countBuddies = () => remotes.countWhere((s) => s.x > 500)
const game = createGame({ scene, hud, ctx, npcs: npcSys, security, player, teleport: (x, y, z, facing) => { resetPlayer({ x, y, z }, facing); syncYawToPlayer() }, airside, plane, city, playerBag, bloxity, setSeated, onChange: () => net?.markDirty(), onEvent: (name) => features?.onGameEvent?.(name), getBuddies: () => countBuddies() })
const progress = game.progress

// Hidden snow globes (3 draw calls for all of them) and footstep trails (1 draw call for everyone).
const collectibles = createCollectibles(scene, { progress, cityCode: () => (game.S.stage === 'city' ? game.S.flight?.city : null) })
const trails = createTrails(scene)
const myTrail = { x: 0, y: 0, z: 0, speed: 0, kind: '', acc: 0 }
let flairNow = ''
progress.onLook((look, flair) => {
  recolorSuitcase(playerBag, look.bag?.color || '#1f8a4c')
  myTrail.kind = look.trail?.id || ''
  flairNow = flair
})

// In-flight extras: the seat-back screen (T) and photo mode (K); the seat bar in inflight.js opens them.
const seatScreen = createSeatScreen({ S: game.S, earn: game.earn, toast: game.inflight.toast, perk: progress.perk })
const photo = createPhoto({ S: game.S, playerGroup, toast: game.inflight.toast })
Object.assign(game.extras, { openScreen: seatScreen.open, openPhoto: photo.open, isOpen: () => seatScreen.isOpen || photo.active, reset: () => { seatScreen.resetFlight(); photo.close() } })

async function loadAvatar() {
  // The SDK fires twice per change (optimistic + confirmed); only the newest load may land.
  const mine = ++generation
  try {
    const equipped = bloxity.lookEquipped()
    // A custom Bloxity character replaces the whole body (no skin, parts or proportions on it).
    const custom = await loadCustomCharacter(await bloxity.getCharacter())
    if (mine !== generation) return
    if (custom) {
      avatarKit?.dispose?.()
      avatarKit = null
      setAvatar(custom)
      refreshLook()
      return
    }
    const group = await loadBaseCharacter()
    if (mine !== generation) return
    // Boxity's character kit dresses the rig when it is switched on; otherwise (null) we dress it ourselves.
    const kit = await dressWithKit(group, bloxity.getOutfitKey())
    if (mine !== generation) {
      kit?.dispose?.()
      return
    }
    if (!kit) await attachEquippedAccessories(group, equipped, { skinTextureUrl: bloxity.getSkinTextureUrl() })
    if (mine !== generation) return
    applyProportions(group, bloxity.lookProportions())
    avatarKit?.dispose?.()
    avatarKit = kit
    setAvatar(group)
    refreshLook()
  } finally {
    if (mine === generation) avatarReady = true
  }
}

// The look shared with the other players (net.js getAvatar): '' for guests.
let lookJson = ''
function refreshLook() {
  // Guests share their Bloxity look too, so everyone shows up in their own skin.
  lookJson = encodeLook(bloxity.lookEquipped(), bloxity.lookProportions(), bloxity.getSkinTextureUrl(), bloxity.getOutfitKey())
}

let signedIn = null
bloxity.subscribeAuth((s) => {
  const now = !!s.user
  if (now !== signedIn) {
    signedIn = now
    loadAvatar() // also runs once at start to swap in the real rig
  }
})
bloxity.onAvatarChanged(loadAvatar)
bloxity.onProportionsChanged(() => {
  applyProportions(avatar, bloxity.lookProportions())
  refreshLook()
})
bloxity.onRespawnRequest(respawn)

// --- Game server: progress save + other players ---------------------------------
const remotes = createRemotePlayers(scene)
let playtime = 0 // s with the game visible, added to the saved total
let savedPlaytime = 0
net = createNet({
  getProgress: () => ({ ...game.snapshot(), playtime: Math.floor(savedPlaytime + playtime) }),
  applyProgress: (doc) => {
    savedPlaytime = Number.isFinite(doc?.playtime) ? doc.playtime : 0
    playtime = 0
    game.hydrate(doc)
  },
  getPose: () => ({ x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.facing, speed: Math.hypot(player.velocity.x, player.velocity.z) }),
  getAvatar: () => lookJson,
  getFlair: () => flairNow,
  onLoaded: (serverTime) => progress.setReady(serverTime),
  onRoster: { add: remotes.add, remove: remotes.remove, clear: remotes.clear },
})
setInterval(() => document.visibilityState === 'visible' && (playtime += 1), 1000)
setInterval(() => net.markDirty(), 60000) // keeps playtime saved even when nothing else changes
// No server answer (offline play, or a slow server): the engagement systems start on the local clock. A late
// server answer hydrates and re-readies them with the server's clock.
setTimeout(() => !progress.ready && progress.setReady(), 8000)

features = installFeatures({ hud, game, playerGroup, getAnimator: () => animator, remotes, player, inputState, getNet: () => net })
for (const key of ['master_volume', 'music_volume', 'show_fps']) features.applySetting(key, bloxity.settings[key])

// --- Modes + keys --------------------------------------------------------------
onModeChanged((mode) => {
  playerGroup.visible = mode !== 'player' // first person: you are the camera
})
onKey('KeyV', toggleMode)
onKey('KeyN', () => lighting.toggleDayNight())
onKey('KeyR', respawn)
installTouch({ mode: toggleMode, day: () => lighting.toggleDayNight(), respawn })

// Where the player is, for the audio beds and footsteps.
function audioState(p) {
  let zone = 'hall'
  let surface = 'tile'
  const inside = p.x > T.x0 && p.x < T.x1 && p.z < 0 && p.z > T.zB
  if (p.x > 1500) {
    zone = 'outside' // the destination street
    surface = 'pavement'
  } else if (p.x > 500) {
    zone = 'airside'
    surface = 'carpet'
  } else if (p.z < T.zB) {
    zone = 'airside'
    surface = 'carpet'
  } else if (!inside) {
    zone = 'outside'
    surface = p.z > 9.5 ? 'road' : p.z > 0 ? 'pavement' : 'snow'
  } else if (p.y > 4) {
    zone = p.z < -40 ? 'security' : 'upper'
    surface = p.z < -46 && p.z > -58 ? 'carpet' : 'tile'
  }
  if (player.onEscalator) surface = 'metal'
  return { x: p.x, y: p.y, z: p.z, yaw: getYaw(), speed: Math.hypot(player.velocity.x, player.velocity.z), grounded: player.grounded, surface, zone, sprint: inputState.sprint, onEscalator: player.onEscalator }
}

// --- Loop -------------------------------------------------------------------
const clock = new Clock()
let shownLoading = true
let readySince = 0
let inCabin = false
let devFrame = null // dev-only per-frame draw-call capture (src/dev/zscan.js)

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1) // clamp huge frames (tab switch, breakpoint)
  const elapsed = clock.elapsedTime
  if (features?.paused) return postfx.render() // an ad break is playing: world frozen

  // sitting: movement stands you up again, otherwise the body is frozen in place
  if (seated) {
    seatedFor += dt
    const mv = Math.hypot(inputState.move.x, inputState.move.z)
    if (seatedFor > 0.6 && (mv > 0.3 || inputState.jump)) game.stand()
    inputState.move.x = inputState.move.z = 0
    inputState.jump = false
  }
  stepPhysics(dt) // runs the player controller + world at the fixed rate, interpolates bodies
  interpolatePlayer()

  const p = player.renderPosition
  playerGroup.position.set(p.x, p.y - (seated ? 0.38 : 0), p.z)
  playerGroup.rotation.y = player.facing
  animator?.update(dt, {
    grounded: player.grounded,
    speed: Math.hypot(player.velocity.x, player.velocity.z),
    verticalVelocity: player.velocity.y,
    turn: 0,
  })

  // the cabin is only 2.2 m high: always first person in there
  if ((player.position.x > 500 && player.position.x < 1500) !== inCabin) {
    inCabin = player.position.x > 500 && player.position.x < 1500
    setMode(inCabin ? 'player' : 'character')
  }
  updateCamera(camera, dt)
  if (seated) camera.position.y -= 0.38 // seated eye height
  if (plane.shake) {
    camera.position.x += (Math.random() - 0.5) * 0.03 * plane.shake
    camera.position.y += (Math.random() - 0.5) * 0.03 * plane.shake
  }
  photo.apply(camera, dt)
  terminal.update(dt, elapsed, player, npcSys.npcs.filter((n) => n.walk).map((n) => n.g.position))
  landside.update(dt, elapsed, player.position)
  security.update(dt, elapsed)
  airside.update(dt, elapsed, player)
  plane.update(dt, elapsed, player)
  npcSys.update(dt, elapsed, { x: p.x, y: p.y, z: p.z })
  game.update(dt, elapsed, player.facing)
  collectibles.update(dt, elapsed, player.position)
  remotes.update(dt)
  myTrail.x = p.x
  myTrail.y = p.y
  myTrail.z = p.z
  myTrail.speed = seated ? 0 : Math.hypot(player.velocity.x, player.velocity.z)
  const em = remotes.trailEmitters()
  if (myTrail.kind) em.push(myTrail)
  trails.update(dt, em)
  features?.update(dt)
  updateAudio(dt, audioState(p))
  lighting.update(dt, playerGroup.position)
  postfx.render()
  photo.afterRender(renderer.domElement)
  devFrame?.()

  // Loading ends once the scene has drawn and the avatar has had its chance (max ~5 s).
  if (shownLoading) {
    readySince += dt
    if (avatarReady || readySince > 5) {
      shownLoading = false
      bloxity.notifyFirstFrame()
    }
  }
})

let quality = bloxity.settings.graphics_quality || DEFAULT_GRAPHICS
createTools({ hud, renderer, game: { useItem: game.useItem, scene, camera }, getItems: game.items, setQuality: (q) => { quality = q; applySetting('graphics_quality', q) }, getQuality: () => quality, sfx: playSfx })
window.addEventListener('beforeunload', () => {
  net.close()
  bloxity.teardown()
})

// Dev-only console hook, e.g. __game.teleport(-24, 0, 6, Math.PI / 2)
if (import.meta.env.DEV) {
  const teleport = (x, y, z, facing = player.facing) => {
    resetPlayer({ x, y, z }, facing)
    syncYawToPlayer()
  }
  window.__game = { player, scene, renderer, camera, postfx, bodies: bodyCount, toggleMode, teleport, game, ctx, hud, security, plane, airside, city, remotes, net, progress, collectibles }
  // __zscan({ box }) Z-fighting scan, __drawStats() draw calls per frame
  import('./dev/zscan.js').then((m) => { devFrame = m.installDevTools(renderer, scene) })
}
