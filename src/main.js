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
import { disposeAnimator, makeAnimator } from './avatar/animator.js'

// Boot order: Bloxity SDK -> renderer -> Rapier (async wasm) -> ground + sky + lighting,
// player body -> avatar (async, swaps in when ready) -> loop. The SDK is optional at every step.
let lighting = null
let renderer = null
let postfx = null

// Settings come from the portal's settings menu (or their defaults offline).
function applySetting(key, value) {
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
setSignAtlas(true)
const rand = mulberry32(555)
ctx.npcs.push(
  ...walkers(rand, 6, [{ x0: -6, x1: 6, z0: -24, z1: -3 }, { x0: -40, x1: 40, z0: 3, z1: 7 }, { x0: -27.5, x1: -24.5, z0: -10, z1: 8 }, { x0: 24.5, x1: 27.5, z0: -10, z1: 8 }, { x0: -40, x1: 40, z0: -52, z1: -50.5 }], 0),
  ...walkers(rand, 3, [{ x0: -8, x1: 8, z0: -45, z1: -40 }], T.UP),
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
}
const game = createGame({ scene, hud, ctx, npcs: npcSys, security, player, teleport: (x, y, z, facing) => { resetPlayer({ x, y, z }, facing); syncYawToPlayer() }, airside, plane, playerBag, bloxity, setSeated })

async function loadAvatar() {
  // The SDK fires twice per change (optimistic + confirmed); only the newest load may land.
  const mine = ++generation
  try {
    const group = await loadBaseCharacter()
    if (mine !== generation) return
    const equipped = bloxity.authState.user ? bloxity.getEquippedAvatar() : null
    await attachEquippedAccessories(group, equipped, { skinTextureUrl: bloxity.getSkinTextureUrl() })
    if (mine !== generation) return
    applyProportions(group, bloxity.authState.user ? bloxity.getProportions() : null)
    setAvatar(group)
  } finally {
    if (mine === generation) avatarReady = true
  }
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
bloxity.onProportionsChanged(() => applyProportions(avatar, bloxity.getProportions()))
bloxity.onRespawnRequest(respawn)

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
  if (p.x > 500) {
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

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1) // clamp huge frames (tab switch, breakpoint)
  const elapsed = clock.elapsedTime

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
  if (player.position.x > 500 !== inCabin) {
    inCabin = player.position.x > 500
    setMode(inCabin ? 'player' : 'character')
  }
  updateCamera(camera, dt)
  if (seated) camera.position.y -= 0.38 // seated eye height
  if (plane.shake) {
    camera.position.x += (Math.random() - 0.5) * 0.03 * plane.shake
    camera.position.y += (Math.random() - 0.5) * 0.03 * plane.shake
  }
  terminal.update(dt, elapsed, player, npcSys.npcs.filter((n) => n.walk).map((n) => n.g.position))
  landside.update(dt, elapsed, player.position)
  security.update(dt, elapsed)
  airside.update(dt, elapsed, player)
  plane.update(dt, elapsed, player)
  npcSys.update(dt, elapsed, { x: p.x, y: p.y, z: p.z })
  game.update(dt, elapsed, player.facing)
  updateAudio(dt, audioState(p))
  lighting.update(dt, playerGroup.position)
  postfx.render()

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
window.addEventListener('beforeunload', bloxity.teardown)

// Dev-only console hook, e.g. __game.teleport(-24, 0, 6, Math.PI / 2)
if (import.meta.env.DEV) {
  const teleport = (x, y, z, facing = player.facing) => {
    resetPlayer({ x, y, z }, facing)
    syncYawToPlayer()
  }
  window.__game = { player, scene, renderer, camera, postfx, bodies: bodyCount, toggleMode, teleport, game, ctx, hud, security, plane, airside }
}
