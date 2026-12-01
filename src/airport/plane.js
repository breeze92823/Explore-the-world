import {
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  RepeatWrapping,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  BoxGeometry,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RAPIER, addFixed } from '../physics.js'
import { mulberry32 } from '../textures.js'
import { bevelBox, bins, ball, box, canvasSign, colBox, cyl, mat, plane, roundRect, tiledMat, SIGN_FONT } from './kit.js'

// PHASE 3: the jet bridge and the aircraft cabin. They live in their own pocket of the world at
// CABIN.x (far east of the terminal) so nothing else shares the space. Layout (local metres, +Z is
// the jet bridge end / tail door, the nose points to -Z, so seats face -Z = player.facing Math.PI):
//   z 41..34 rotunda, 34..22.5 walkway, 22.5..20.5 door hood (black accordion), door opening at z 20.5
//   z 20.5..17.5 rear galley + lavatories, economy rows 30 -> 10 (z 16.2 .. -0.8, 0.85 m pitch),
//   business rows 4 -> 1 (z -3.2 .. -7.7, 1.5 m pitch), front galley + cockpit door at z -12.2.
export const CABIN = { x: 1000, y: 0, z: 0 }
const OX = CABIN.x
const OZ = CABIN.z
const GROUND = -4.6 // tarmac level: the cabin floor is ~4.6 m above the apron
const REAR = 20.5
const FRONT = -12.2
const AISLE = 0.9 // half width of the clear aisle (capsule is 0.75 radius)
const WALL = 2.28 // inner face of the fuselage wall
const CEIL = 2.4

// ---- local helpers (cabin coordinates -> world) --------------------------------------------
const B = (w, h, d, m, x, y, z, o) => box(w, h, d, m, OX + x, y, OZ + z, o)
const BB = (w, h, d, m, x, y, z, o) => bevelBox(w, h, d, m, OX + x, y, OZ + z, o) // chamfered
const CB = (x0, y0, z0, x1, y1, z1) => colBox(OX + x0, y0, OZ + z0, OX + x1, y1, OZ + z1)
const CYL = (r, h, m, x, y, z, o) => cyl(r, h, m, OX + x, y, OZ + z, o)
const BALL = (r, m, x, y, z, o) => ball(r, m, OX + x, y, OZ + z, o)

const S = (color, o = {}) => new MeshStandardMaterial({ color, roughness: 0.7, ...o })
const C = {
  navy: S('#1a3465', { roughness: 0.85 }),
  red: S('#b30f1b', { roughness: 0.8 }),
  tan: S('#c9a67a', { roughness: 0.5 }),
  white: S('#f3f2ed', { roughness: 0.55 }),
  cabin: S('#ecebe4', { roughness: 0.6 }),
  grey: S('#9ba1a9', { roughness: 0.5 }),
  dark: S('#23262c', { roughness: 0.6 }),
  steel: S('#c7cbd1', { roughness: 0.3, metalness: 0.65 }),
  black: S('#0f1013', { roughness: 0.8 }),
  lightGrey: S('#d9dce0', { roughness: 0.6 }),
  gold: S('#d9a93c', { roughness: 0.3, metalness: 0.8 }),
  coffee: S('#2b2420', { roughness: 0.5 }),
  jetWhite: S('#eef1f4', { roughness: 0.5 }),
  jetRed: S('#c2202b', { roughness: 0.5 }),
  jetBlue: S('#2748a6', { roughness: 0.5 }),
  tug: S('#d7a21a', { roughness: 0.5 }),
}
const LIGHT = new MeshBasicMaterial({ color: new Color('#f4f8ff').multiplyScalar(1.3) })
const LIGHT_WARM = new MeshBasicMaterial({ color: new Color('#ffe6b0').multiplyScalar(1.3) })
const PATH_GREEN = new MeshBasicMaterial({ color: new Color('#b6f7a0').multiplyScalar(1.2) })
const CYAN = new MeshBasicMaterial({ color: new Color('#38d6ff').multiplyScalar(1.3) })
const RED_LED = new MeshBasicMaterial({ color: new Color('#ff3a3a').multiplyScalar(1.3) })
const GREEN_LED = new MeshBasicMaterial({ color: new Color('#3dff7a').multiplyScalar(1.3) })

// ---- canvas textures -----------------------------------------------------------------------
function cv(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
function tex(canvas, repeatX = 1, repeatY = 1) {
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeatX, repeatY)
  t.anisotropy = 8
  return t
}
function paintDiamond() {
  const c = cv(128, 128)
  const g = c.getContext('2d')
  g.fillStyle = '#6d7075'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = '#8a8e94'
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    g.save()
    g.translate(x * 16 + 8 + (y % 2 ? 8 : 0), y * 16 + 8)
    g.rotate(Math.PI / 4)
    g.fillRect(-5, -1.5, 10, 3)
    g.fillRect(-1.5, -5, 3, 10)
    g.restore()
  }
  return c
}
function paintHazard() {
  const c = cv(128, 32)
  const g = c.getContext('2d')
  g.fillStyle = '#f6c20a'
  g.fillRect(0, 0, 128, 32)
  g.fillStyle = '#141414'
  for (let i = -2; i < 10; i++) {
    g.beginPath()
    g.moveTo(i * 16, 32)
    g.lineTo(i * 16 + 8, 32)
    g.lineTo(i * 16 + 24, 0)
    g.lineTo(i * 16 + 16, 0)
    g.fill()
  }
  return c
}
function paintTray() {
  const c = cv(128, 128)
  const g = c.getContext('2d')
  g.fillStyle = '#eceae3'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = '#d3d1c9'
  g.fillRect(8, 8, 112, 84)
  g.fillStyle = '#44464b'
  g.font = '700 9px sans-serif'
  g.textAlign = 'center'
  g.fillText('FASTEN SEAT BELT', 64, 28)
  g.fillText('WHILE SEATED', 64, 40)
  g.font = '600 7px sans-serif'
  g.fillStyle = '#6a6c72'
  g.fillText('TRAY TABLE - STOW FOR', 64, 56)
  g.fillText('TAKE-OFF AND LANDING', 64, 66)
  g.fillStyle = '#f2b705'
  g.fillRect(8, 98, 112, 10)
  g.fillStyle = '#44464b'
  g.fillRect(8, 112, 112, 3)
  g.fillStyle = '#9a9ca2'
  g.beginPath()
  g.arc(64, 80, 6, 0, Math.PI * 2)
  g.fill()
  return c
}
function paintBelt() {
  const c = cv(128, 40)
  const g = c.getContext('2d')
  g.fillStyle = '#1b1d22'
  g.fillRect(0, 0, 128, 40)
  g.fillStyle = '#ffe9a0'
  g.beginPath()
  g.arc(24, 20, 9, 0, Math.PI * 2)
  g.fill()
  g.fillRect(10, 26, 28, 4)
  g.font = `700 11px ${SIGN_FONT}`
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  g.fillText('FASTEN', 52, 14)
  g.fillText('SEAT BELT', 52, 28)
  return c
}
// A wide strip of scenery that tiles horizontally; used for the cabin windows.
function paintApron() {
  const c = cv(1024, 256)
  const g = c.getContext('2d')
  const sky = g.createLinearGradient(0, 0, 0, 130)
  sky.addColorStop(0, '#7fb2e5')
  sky.addColorStop(1, '#dce9f4')
  g.fillStyle = sky
  g.fillRect(0, 0, 1024, 130)
  const rand = mulberry32(14)
  g.fillStyle = '#b9c6d3'
  for (let i = 0; i < 9; i++) g.fillRect(40 + i * 110, 96 - rand() * 28, 70 + rand() * 40, 40)
  g.fillStyle = '#e8eef4'
  for (let i = 0; i < 12; i++) g.fillRect(i * 85 + 10, 118, 60, 14)
  const grd = g.createLinearGradient(0, 130, 0, 256)
  grd.addColorStop(0, '#9aa0a6')
  grd.addColorStop(1, '#5a5e65')
  g.fillStyle = grd
  g.fillRect(0, 130, 1024, 126)
  g.fillStyle = '#f2f6fb'
  for (let i = 0; i < 16; i++) g.fillRect(rand() * 1000, 132 + rand() * 20, 60 + rand() * 90, 6) // snow banks
  g.fillStyle = '#f3c61c'
  for (let i = 0; i < 8; i++) g.fillRect(i * 128 + 20, 190, 70, 6)
  g.fillStyle = '#2a2d33'
  for (let i = 0; i < 6; i++) {
    const x = 90 + i * 170
    g.fillRect(x, 70, 5, 70)
    g.fillStyle = '#fff6d6'
    g.fillRect(x - 6, 66, 17, 6)
    g.fillStyle = '#2a2d33'
  }
  g.fillStyle = 'rgba(255,255,255,0.35)'
  for (let i = 0; i < 40; i++) g.fillRect(rand() * 1000, 160 + rand() * 90, 40 + rand() * 80, 2)
  return c
}
function paintSky() {
  const c = cv(1024, 256)
  const g = c.getContext('2d')
  const sky = g.createLinearGradient(0, 0, 0, 140)
  sky.addColorStop(0, '#2f6fc9')
  sky.addColorStop(1, '#b9dcf8')
  g.fillStyle = sky
  g.fillRect(0, 0, 1024, 150)
  const sun = g.createRadialGradient(700, 70, 4, 700, 70, 90)
  sun.addColorStop(0, 'rgba(255,250,220,0.95)')
  sun.addColorStop(1, 'rgba(255,250,220,0)')
  g.fillStyle = sun
  g.fillRect(560, 0, 280, 200)
  const deck = g.createLinearGradient(0, 140, 0, 256)
  deck.addColorStop(0, '#e9f2fb')
  deck.addColorStop(1, '#a8c0d8')
  g.fillStyle = deck
  g.fillRect(0, 140, 1024, 116)
  const rand = mulberry32(51)
  for (let i = 0; i < 46; i++) {
    const x = rand() * 1024
    const y = 130 + rand() * 120
    const r = 20 + rand() * 40
    const gr = g.createRadialGradient(x, y, 2, x, y, r)
    gr.addColorStop(0, 'rgba(255,255,255,0.9)')
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 8; i++) {
    const x = rand() * 1024
    const y = 40 + rand() * 80
    const gr = g.createRadialGradient(x, y, 2, x, y, 30)
    gr.addColorStop(0, 'rgba(255,255,255,0.8)')
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr
    g.fillRect(x - 40, y - 40, 80, 80)
  }
  return c
}
function tiledCanvasMat(canvas, w, d, tile, o = {}) {
  return new MeshStandardMaterial({ map: tex(canvas, w / tile, d / tile), roughness: 0.8, ...o })
}

// ---- jets for the apron --------------------------------------------------------------------
function jet(x, z, accent, nose = -1, len = 30) {
  const r = 1.9
  const y = GROUND + 3.1
  cyl(r, len, C.jetWhite, x, y, z, { rx: Math.PI / 2, seg: 18 })
  const noseBall = ball(r, C.jetWhite, x, y, z + nose * len / 2, { seg: 14 })
  noseBall.scale.z = 1.5
  cyl(r, 11, C.jetWhite, x, y + 0.35, z - nose * (len / 2 + 5), { rx: Math.PI / 2, rTop: 0.5, seg: 14 })
  // livery stripe, windows, tail fin
  for (const sx of [-1, 1]) {
    box(0.06, 0.5, len, accent, x + sx * (r + 0.01), y - 0.35, z)
    for (let k = 0; k < 26; k++) box(0.05, 0.2, 0.26, 'black', x + sx * (r + 0.02), y + 0.45, z + nose * (len / 2 - 3) - nose * k * 0.95)
    // wings (swept back) and engines
    box(15, 0.22, 4.2, C.jetWhite, x + sx * 8.5, GROUND + 2.2, z - nose * 0.0, { yaw: -sx * 0.5 })
    cyl(1.0, 3.4, C.steel, x + sx * 5.6, GROUND + 1.0, z + nose * 1.4, { rx: Math.PI / 2, seg: 14 })
    box(8, 0.2, 2.4, C.jetWhite, x + sx * 3.8, y + 0.2, z - nose * (len / 2 + 8), { yaw: -sx * 0.4 })
  }
  box(0.3, 6.4, 5, accent, x, y + 4, z - nose * (len / 2 + 7), { rz: 0, yaw: 0 })
  for (const sx of [-1, 1]) for (const zz of [3, -3]) {
    cyl(0.13, GROUND + 3.1 > 0 ? 3 : 1.3, 'steel', x + sx * 0.9, GROUND + 0.65, z + zz * 1.6, { seg: 6 })
    cyl(0.4, 0.3, C.black, x + sx * 0.9, GROUND + 0.2, z + zz * 1.6, { rz: Math.PI / 2, seg: 10 })
  }
}

// ---- rounded-rect shapes for windows -------------------------------------------------------------
function rr(w, h, r) {
  const s = new Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}
function windowFrameGeo() {
  const outer = rr(0.36, 0.52, 0.17)
  const hole = rr(0.25, 0.4, 0.11)
  outer.holes.push(hole)
  return new ExtrudeGeometry(outer, { depth: 0.05, bevelEnabled: false, curveSegments: 5 })
}

export function buildPlane(scene, ctx) {
  const rand = mulberry32(3030)
  const seats = []
  const api = {
    entry: { x: OX, y: 0.05, z: OZ + 18.4, facing: Math.PI },
    bridgeEntry: { x: OX, y: 0.05, z: OZ + 40, facing: Math.PI },
    doorZ: OZ + REAR,
    shake: 0,
    turb: 0, // extra shake from in-flight turbulence (inflight.js)
    pitch: 0,
    seats,
    bounds: { x0: OX - 3, x1: OX + 3, z0: OZ + FRONT, z1: OZ + 42 },
    onEvent: null,
  }
  const emit = (name) => api.onEvent?.(name)
  const trayMat = new MeshStandardMaterial({ map: tex(paintTray()), roughness: 0.7 })

  // ---- outside world: tarmac, snow, terminal block, neighbours ----------------------------------
  plane(400, 400, tiledMat('asphalt', 400, 400, 6), OX, GROUND, OZ + 20)
  plane(1400, 1400, tiledMat('snow', 1400, 1400, 8), OX, GROUND - 0.03, OZ)
  box(0.3, 0.02, 160, 'yellow', OX, GROUND + 0.02, OZ + 20)
  for (let i = -3; i <= 3; i++) box(8, 0.02, 0.2, 'white', OX + 14 * (i % 2 ? 1 : -1), GROUND + 0.02, OZ + 18 + i * 9)
  box(90, 14, 36, 'concrete', OX, GROUND + 7, OZ + 60)
  box(90, 4.4, 0.4, 'glassTint', OX, GROUND + 6, OZ + 41.8)
  box(90, 1.0, 0.8, 'charcoal', OX, GROUND + 9.2, OZ + 41.7)
  cyl(0.5, -GROUND - 0.3, 'yellow', OX, GROUND / 2 - 0.15, OZ + 28, { seg: 10 })
  box(1.6, 0.6, 1.6, 'charcoal', OX, GROUND + 0.3, OZ + 28)
  jet(OX - 27, OZ + 28, C.jetRed, -1)
  jet(OX + 27, OZ + 8, C.jetBlue, -1)
  jet(OX - 30, OZ - 42, C.jetBlue, -1)
  // our own wings + engines, visible below the cabin windows
  for (const sx of [-1, 1]) {
    box(14, 0.22, 4.0, 'white', OX + sx * 9.2, -1.4, OZ - 1.8, { yaw: -sx * 0.55 })
    cyl(0.95, 3.2, 'steelLight', OX + sx * 6.4, -2.7, OZ - 0.6, { rx: Math.PI / 2, seg: 14 })
    cyl(0.62, 0.1, C.black, OX + sx * 6.4, -2.7, OZ - 2.25, { rx: Math.PI / 2, seg: 12 })
  }
  // baggage tug + carts crossing the apron (animated)
  const tug = new Group()
  const tb = new Mesh(new BoxGeometry(1.4, 0.9, 2.4), C.tug)
  tb.position.y = 0.7
  const tc = new Mesh(new BoxGeometry(1.2, 0.8, 1.0), C.dark)
  tc.position.set(0, 1.4, 0.4)
  tug.add(tb, tc)
  for (let k = 1; k <= 3; k++) {
    const cart = new Mesh(new BoxGeometry(1.6, 0.4, 2.6), C.steel)
    cart.position.set(0, 0.5, 3.4 * k)
    const bag = new Mesh(new BoxGeometry(1.1, 0.55, 0.9), k % 2 ? C.navy : C.red)
    bag.position.set(0, 0.95, 3.4 * k)
    tug.add(cart, bag)
  }
  tug.position.set(OX + 12, GROUND, OZ - 30)
  scene.add(tug)

  // ---- floors, walls, ceilings colliders -----------------------------------------------------------
  addFixed(RAPIER.ColliderDesc.cuboid(3.4, 0.5, 27.4), { x: OX, y: -0.5, z: OZ + 14.6 }, null, { friction: 0.9 })
  CB(-WALL - 0.4, 2.6, FRONT - 0.3, WALL + 0.4, 3.0, REAR + 0.3) // cabin roof
  CB(-2.8, 2.7, 20.3, 2.8, 3.1, 41.6) // bridge roof
  CB(-WALL - 0.4, 0, FRONT - 0.4, -WALL, 3, REAR) // cabin side walls
  CB(WALL, 0, FRONT - 0.4, WALL + 0.4, 3, REAR)
  CB(-WALL - 0.4, 0, FRONT - 0.4, WALL + 0.4, 3, FRONT) // front wall
  CB(-WALL - 0.4, 0, REAR, -1.15, 3, REAR + 0.3) // rear bulkhead beside the door
  CB(1.15, 0, REAR, WALL + 0.4, 3, REAR + 0.3)
  CB(-1.45, 0, 22.5, -1.15, 3, 34.2) // walkway walls
  CB(1.15, 0, 22.5, 1.45, 3, 34.2)
  CB(-1.45, 0, REAR, -1.15, 3, 22.5)
  CB(1.15, 0, REAR, 1.45, 3, 22.5)
  CB(-2.8, 0, 34.0, -1.15, 3, 34.3) // rotunda step in
  CB(1.15, 0, 34.0, 2.8, 3, 34.3)
  CB(-2.8, 0, 34.0, -2.5, 3, 41.5) // rotunda walls
  CB(2.5, 0, 34.0, 2.8, 3, 41.5)
  CB(-2.8, 0, 41.2, 2.8, 3, 41.6)

  // ---- cabin shell visuals --------------------------------------------------------------------------
  const L = REAR - FRONT
  const zm = (REAR + FRONT) / 2
  plane(2 * WALL, L, tiledMat('carpetBlue', 2 * WALL, L, 2), OX, 0.02, OZ + zm)
  B(1.2, 0.012, L - 0.4, '#101a3a' && mat('navy'), 0, 0.04, zm) // aisle runner
  for (const sx of [-1, 1]) {
    B(0.04, 0.01, L - 1.2, PATH_GREEN, sx * 0.8, 0.06, zm)
    B(0.06, 1.8, L, C.cabin, sx * (WALL - 0.03), 0.9, zm, { cast: true })
    B(0.07, 0.5, L, C.grey, sx * (WALL - 0.045), 0.25, zm)
    B(0.12, 2.9, L + 0.2, C.white, sx * (WALL + 0.12), 1.45, zm, { cast: true }) // hull skin (shadow caster)
    B(1.15, 0.28, L, C.cabin, sx * 1.72, 2.28, zm, { cast: true })
    B(0.34, 0.02, L, C.cabin, sx * 1.05, 2.275, zm, { rz: sx * -0.9 })
    B(0.08, 0.012, L - 0.6, LIGHT, sx * 0.55, 2.393, zm)
  }
  B(1.9, 0.06, L, C.cabin, 0, 2.42, zm, { cast: true })
  B(2 * WALL + 0.6, 0.15, L, C.white, 0, 2.9, zm, { cast: true })
  B(2 * WALL, 3, 0.3, C.white, 0, 1.5, FRONT - 0.1, { cast: true })
  B(2 * WALL, 3, 0.3, C.white, 0, 1.5, REAR + 0.15, { cast: true })
  // front bulkhead panelling + cockpit door
  B(2 * WALL, 2.4, 0.06, C.cabin, 0, 1.2, FRONT + 0.08)
  B(1.0, 2.05, 0.08, C.grey, 0, 1.03, FRONT + 0.12)
  B(0.12, 0.2, 0.02, C.dark, 0.35, 1.35, FRONT + 0.17)
  B(0.03, 0.03, 0.02, C.dark, 0, 1.75, FRONT + 0.17)
  const crew = canvasSign(0.7, 0.18, (g, w, h) => {
    g.fillStyle = '#1a1c21'
    roundRect(g, 0, 0, w, h, 8)
    g.fill()
    g.fillStyle = '#fff'
    g.font = `600 ${h * 0.5}px ${SIGN_FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('Flight deck - crew only', w / 2, h * 0.52)
  }, { pxPerM: 220 })
  crew.position.set(OX, 2.05, OZ + FRONT + 0.18)
  crew.rotation.y = 0
  scene.add(crew)

  // ---- windows with a moving view ----------------------------------------------------------------
  const winZ = []
  for (let i = 0; i < 21; i++) winZ.push(16.2 - 0.85 * i - 0.0)
  for (let k = 0; k < 4; k++) winZ.push(-3.2 - 1.5 * k)
  const frameGeo = windowFrameGeo()
  const groundCv = paintApron()
  const skyCv = paintSky()
  const winMats = {}
  for (const sd of ['L', 'R']) {
    const gt = tex(groundCv)
    const st = tex(skyCv)
    winMats[sd] = {
      ground: new MeshBasicMaterial({ map: gt, toneMapped: false, fog: false }),
      sky: new MeshBasicMaterial({ map: st, toneMapped: false, fog: false, transparent: true, opacity: 0, depthWrite: false }),
      gt,
      st,
    }
  }
  const paneParts = { L: [], R: [], Ls: [], Rs: [] }
  winZ.forEach((z, j) => {
    for (const sx of [-1, 1]) {
      const key = sx < 0 ? 'L' : 'R'
      const f = frameGeo.clone().rotateY(sx < 0 ? Math.PI / 2 : -Math.PI / 2).translate(OX + sx * (WALL - 0.03), 1.18, OZ + z)
      const fm = new Mesh(f, C.white)
      bins.flat.add(fm)
      for (const [list, inset] of [[paneParts[key], 0.0], [paneParts[`${key}s`], 0.004]]) {
        const p = new PlaneGeometry(0.28, 0.42)
        const uv = p.attributes.uv
        const u0 = (j * 0.137 + (sx < 0 ? 0 : 0.5)) % 1
        for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.2, 0.15 + uv.getY(i) * 0.7)
        p.rotateY(sx < 0 ? Math.PI / 2 : -Math.PI / 2).translate(OX + sx * (WALL - 0.03 - inset), 1.18, OZ + z)
        list.push(p)
      }
      // window shades, a few half drawn
      if (j % 4 === 1) B(0.03, 0.14 + (j % 3) * 0.09, 0.3, C.white, sx * (WALL - 0.06), 1.33 - ((j % 3) * 0.045), z) // 1.5 cm proud of the wall panel
    }
  })
  const mkWin = (parts, material, order) => {
    const m = new Mesh(mergeGeometries(parts), material)
    m.renderOrder = order
    m.frustumCulled = false
    scene.add(m)
    return m
  }
  mkWin(paneParts.L, winMats.L.ground, 0)
  mkWin(paneParts.R, winMats.R.ground, 0)
  mkWin(paneParts.Ls, winMats.L.sky, 1)
  mkWin(paneParts.Rs, winMats.R.sky, 1)

  // ---- overhead bins, lights, service units ------------------------------------------------------
  for (const sx of [-1, 1]) {
    for (let z = 17.2; z > -10.2; z -= 1.7) {
      const zc = z - 0.85
      BB(1.08, 0.36, 1.66, C.white, sx * 1.7, 1.97, zc, { r: 0.05 })
      B(1.08, 0.372, 0.012, C.dark, sx * 1.7, 1.97, zc + 0.84)
      B(0.5, 0.016, 0.03, C.dark, sx * 1.3, 1.788, zc)
      B(0.14, 0.012, 0.03, C.grey, sx * 1.62, 2.1, zc)
    }
  }
  const pAisleX = 1.72
  for (let i = 0; i < 21; i++) {
    const z = 16.2 - 0.85 * i
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const x = sx * (1.11 + 0.42 * k)
        B(0.06, 0.01, 0.06, LIGHT, x, 1.78, z + 0.1)
        CYL(0.018, 0.012, C.dark, x + sx * 0.1, 1.78, z - 0.12, { seg: 8 })
      }
      B(0.04, 0.01, 0.03, GREEN_LED, sx * pAisleX * 0.72, 1.78, z + 0.3)
    }
  }
  for (let k = 0; k < 4; k++) {
    const z = -3.2 - 1.5 * k
    for (const sx of [-1, 1]) for (const px of [1.22, 1.88]) B(0.06, 0.01, 0.06, LIGHT, sx * px, 1.78, z + 0.15)
  }
  // seat-belt signs (shared material; toggled by setSeatbelt) over the aisle + overhead exit signs
  const beltMat = new MeshBasicMaterial({ map: tex(paintBelt()), toneMapped: false, color: new Color(0.18, 0.18, 0.18) })
  const beltMeshes = []
  for (const z of [19.2, 12, 4, -4.5]) {
    const m = new Mesh(new PlaneGeometry(0.5, 0.16), beltMat)
    m.position.set(OX, 2.37, OZ + z)
    m.rotation.x = Math.PI / 2
    m.rotation.z = Math.PI
    scene.add(m)
    beltMeshes.push(m)
  }
  const exitSign = (x, y, z, yaw) => {
    const s = canvasSign(0.5, 0.2, (g, w, h) => {
      g.fillStyle = '#0c7a3a'
      roundRect(g, 0, 0, w, h, 10)
      g.fill()
      g.fillStyle = '#fff'
      g.font = `700 ${h * 0.55}px ${SIGN_FONT}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('EXIT', w / 2, h * 0.53)
    }, { pxPerM: 200 })
    s.position.set(OX + x, y, OZ + z)
    s.rotation.y = yaw
    scene.add(s)
  }
  exitSign(0, 2.15, REAR - 0.08, Math.PI)
  exitSign(WALL - 0.08, 1.72, 3.0, -Math.PI / 2)
  exitSign(-WALL + 0.08, 1.72, 3.0, Math.PI / 2)
  // overwing exit doors (outline on the walls)
  for (const sx of [-1, 1]) {
    B(0.03, 1.55, 0.95, C.lightGrey, sx * (WALL - 0.06), 0.95, 3.0)
    B(0.045, 0.1, 0.5, RED_LED, sx * (WALL - 0.06), 1.0, 3.0)
  }

  // ---- seats --------------------------------------------------------------------------------------------
  const takenSeats = []
  function economySeat(x, z, side, k) {
    // 126 seats. Bevelled cushion, back and headrest; the white headrest cover is a cloth that overlaps the
    // headrest and stands 1.5 cm proud (it was a strip with the same width as the back: coplanar sides, and
    // the red headrest was 5 mm off its front). Nothing here shares a plane with its neighbour.
    BB(0.4, 0.1, 0.44, C.navy, x, 0.42, z - 0.06, { r: 0.025 })
    BB(0.4, 0.44, 0.09, C.navy, x, 0.68, z + 0.2, { r: 0.02 })
    BB(0.36, 0.24, 0.1, C.red, x, 1.02, z + 0.2, { r: 0.025 })
    B(0.3, 0.1, 0.03, C.white, x, 1.04, z + 0.25)
    B(0.03, 0.2, 0.1, C.navy, x - 0.195, 1.04, z + 0.14)
    B(0.03, 0.2, 0.1, C.navy, x + 0.195, 1.04, z + 0.14)
    BALL(0.03, 'gold', x, 0.99, z + 0.272)
    B(0.34, 0.26, 0.012, trayMat, x, 0.68, z + 0.258)
    B(0.05, 0.02, 0.015, C.dark, x, 0.83, z + 0.27)
    B(0.3, 0.1, 0.025, C.navy, x, 0.5, z + 0.268)
  }
  for (let i = 0; i < 21; i++) {
    const n = 30 - i
    const z = 16.2 - 0.85 * i
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const x = side * (1.11 + 0.42 * k)
        economySeat(x, z, side, k)
        const letter = side < 0 ? 'CBA'[k] : 'DEF'[k]
        const label = `${n}${letter}`
        const taken = rand() < 0.4
        const seat = { id: `seat-${label}`, label, x: OX + x, y: 0, z: OZ + z, yaw: Math.PI, row: n, letter, cls: 'economy', taken }
        seats.push(seat)
        if (taken) {
          ctx.npcs.push({ type: 'passenger', pose: 'seated', x: OX + x, y: 0, sitY: 0.46, z: OZ + z - 0.04, yaw: Math.PI, uniform: ['navy', 'blue', 'red', 'green', 'white', 'brown'][Math.floor(rand() * 6)], hat: false, line: 'Hello! Looking forward to the North Pole.', role: 'passenger' })
        } else {
          ctx.interactables.push({ id: seat.id, kind: 'seat', x: OX + x, y: 1.0, z: OZ + z, radius: 1.3, verb: 'Sit', object: `Seat ${label}`, seat: { x: OX + x, y: 0, z: OZ + z, sitY: 0.46, yaw: Math.PI, label }, tray: { x: OX + x, y: 0.72, z: OZ + z - 0.6 }, exit: { x: OX + side * 0.3, y: 0.05, z: OZ + z }, cabinClass: 'economy' })
        }
      }
      for (let kb = 0; kb < 4; kb++) {
        const xb = side * (0.9 + 0.42 * kb)
        B(0.04, 0.04, 0.38, C.white, xb, 0.64, z - 0.06)
        B(0.03, 0.22, 0.05, C.steel, xb, 0.45, z + 0.02)
        B(0.04, 0.36, 0.04, C.steel, xb, 0.18, z + 0.08)
      }
    }
  }
  // business pods (4 rows, 2 + 2)
  for (let r = 0; r < 4; r++) {
    const n = 4 - r
    const z = -3.2 - 1.5 * r
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const x = side * (k === 0 ? 1.225 : 1.875)
        BB(0.56, 0.12, 0.7, C.tan, x, 0.4, z - 0.02, { r: 0.03 })
        BB(0.56, 0.8, 0.14, C.tan, x, 0.82, z + 0.32, { r: 0.04 })
        B(0.36, 0.17, 0.1, C.white, x, 1.04, z + 0.24)
        B(0.62, 1.05, 0.06, C.navy, x, 0.78, z + 0.47)
        B(0.5, 0.015, 0.09, C.gold, x, 1.3, z + 0.47) // trims 1.5 cm proud of the screen on each side (were 2.5 and 5 mm)
        B(0.5, 0.02, 0.1, CYAN, x, 1.275, z + 0.47)
        B(0.04, 0.24, 0.5, C.dark, x + side * 0.28, 0.5, z - 0.05)
        const letter = side < 0 ? ['C', 'A'][k] : ['D', 'F'][k]
        const label = `${n}${letter}`
        const taken = rand() < 0.4
        const seat = { id: `seat-${label}`, label, x: OX + x, y: 0, z: OZ + z, yaw: Math.PI, row: n, letter, cls: 'business', taken }
        seats.push(seat)
        if (taken) ctx.npcs.push({ type: 'passenger', pose: 'seated', x: OX + x, y: 0, sitY: 0.46, z: OZ + z - 0.05, yaw: Math.PI, uniform: ['navy', 'white', 'brown'][Math.floor(rand() * 3)], hat: false, line: 'Enjoy the flight!', role: 'passenger' })
        else ctx.interactables.push({ id: seat.id, kind: 'seat', x: OX + x, y: 1.0, z: OZ + z, radius: 1.3, verb: 'Sit', object: `Seat ${label} (Business)`, seat: { x: OX + x, y: 0, z: OZ + z, sitY: 0.46, yaw: Math.PI, label }, tray: { x: OX + x, y: 0.72, z: OZ + z - 0.5 }, exit: { x: OX + side * 0.3, y: 0.05, z: OZ + z }, cabinClass: 'business' })
      }
      B(0.05, 0.95, 1.2, C.navy, side * 0.93, 0.55, z)
      B(0.07, 0.02, 1.24, C.gold, side * 0.93, 1.035, z) // cap rail 1 cm proud of the partition on every side
      B(0.04, 0.9, 1.0, C.navy, side * 1.55, 0.5, z - 0.05)
    }
  }
  // seat block colliders (tall so nobody perches on the seats)
  for (const sx of [-1, 1]) {
    CB(sx > 0 ? AISLE : -WALL, 0, -8.5, sx > 0 ? WALL : -AISLE, 2.3, 16.8)
  }

  // ---- galleys and lavatories -----------------------------------------------------------------------------
  function galley(z0, z1, withTree) {
    const zc = (z0 + z1) / 2
    const d = z0 - z1
    BB(1.1, 0.9, d, C.white, -1.7, 0.45, zc, { r: 0.04 })
    B(1.12, 0.04, d + 0.02, C.steel, -1.7, 0.92, zc)
    BB(1.1, 0.8, d, C.white, -1.7, 1.75, zc, { r: 0.04 })
    for (let k = 0; k < 4; k++) {
      B(0.02, 0.1, 0.4, C.steel, -1.14, 0.7, zc - d / 2 + 0.3 + k * 0.55)
      B(0.02, 0.5, 0.012, C.dark, -1.14, 1.6, zc - d / 2 + 0.2 + k * 0.7)
    }
    B(0.3, 0.38, 0.34, C.coffee, -1.85, 1.13, z0 - 0.5)
    B(0.04, 0.04, 0.04, RED_LED, -1.7, 1.22, z0 - 0.5)
    B(0.2, 0.24, 0.24, C.steel, -1.6, 1.04, zc)
    B(0.42, 0.95, 0.7, C.steel, -1.55, 0.48, z1 + 0.5, { col: false })
    B(0.4, 0.04, 0.68, C.dark, -1.55, 0.96, z1 + 0.5)
    if (withTree) {
      const tx = -1.55
      const tz = z0 - 1.2
      CYL(0.05, 0.1, C.coffee, tx, 0.98, tz, { seg: 6 })
      for (let k = 0; k < 3; k++) CYL(0.2 - k * 0.05, 0.3, 'xmasGreen', tx, 1.15 + k * 0.2, tz, { seg: 10, rTop: 0.01 })
      BALL(0.035, 'xmasGold', tx, 1.82, tz)
      for (let k = 0; k < 9; k++) {
        const a = k * 2.1
        BALL(0.02, ['xmasRed', 'xmasGold', 'starWhite'][k % 3], tx + Math.cos(a) * 0.13, 1.18 + (k % 3) * 0.2, tz + Math.sin(a) * 0.13, { seg: 5 })
      }
    }
    CB(-WALL, 0, z1, -1.1, 2.3, z0)
    // right side: lavatory doors
    BB(1.1, 2.2, d, C.cabin, 1.7, 1.1, zc, { r: 0.04 })
    B(0.04, 1.9, 0.75, C.lightGrey, 1.12, 0.97, zc - d / 4)
    B(0.04, 1.9, 0.75, C.lightGrey, 1.12, 0.97, zc + d / 4)
    B(0.03, 0.12, 0.08, RED_LED, 1.1, 1.45, zc - d / 4 + 0.2)
    B(0.03, 0.12, 0.08, GREEN_LED, 1.1, 1.45, zc + d / 4 + 0.2)
    CB(1.1, 0, z1, WALL, 2.3, z0)
  }
  galley(20.3, 17.6, true)
  galley(-9.4, -12.1, false)

  // ---- rear door seal + jet bridge ------------------------------------------------------------------------
  const hazard = tiledCanvasMat(paintHazard(), 1, 1, 1, { roughness: 0.6 })
  for (let j = 0; j < 9; j++) {
    const z = REAR + 0.2 + j * 0.22
    B(2.5, 0.12, 0.12, C.black, 0, 2.3, z)
    for (const sx of [-1, 1]) B(0.12, 2.3, 0.12, C.black, sx * 1.22, 1.15, z)
  }
  B(2.5, 0.2, 0.06, hazard, 0, 2.38, REAR + 2.3)
  for (const sx of [-1, 1]) B(0.2, 2.4, 0.06, hazard, sx * 1.2, 1.2, REAR + 2.3)
  B(2.5, 0.35, 0.3, C.black, 0, 2.2, REAR + 0.15)
  B(2.4, 0.04, 0.5, tiledCanvasMat(paintDiamond(), 2.4, 0.5, 1.5), 0, 0.04, REAR)
  // walkway
  const diamond = paintDiamond()
  plane(2.4, 13.6, tiledCanvasMat(diamond, 2.4, 13.6, 1.4), OX, 0.01, OZ + 28.3)
  plane(5.4, 7.2, tiledCanvasMat(diamond, 5.4, 7.2, 1.4), OX, 0.01, OZ + 37.6)
  plane(2.3, 2.2, tiledCanvasMat(diamond, 2.3, 2.2, 1.4), OX, 0.01, OZ + 21.4)
  for (const sx of [-1, 1]) {
    B(0.1, 1.0, 11.8, C.lightGrey, sx * 1.2, 0.5, 28.3)
    for (let z = 22.8; z < 34; z += 0.6) B(0.03, 0.9, 0.06, C.grey, sx * 1.14, 0.5, z)
    // glass 2 cm thick, frames 1 cm inside the base/roof rails, strips 5 cm short: no flush faces
    B(0.08, 0.5, 11.7, C.black, sx * 1.2, 0.0 + 1.05, 28.3)
    B(0.04, 0.95, 11.6, 'glassTint', sx * 1.22, 1.55, 28.3)
    for (let z = 22.8; z <= 34.1; z += 1.4) B(0.06, 1.15, 0.1, 'glassFrame', sx * 1.2, 1.55, z)
    B(0.1, 0.5, 11.8, C.white, sx * 1.2, 2.25, 28.3)
    B(0.05, 0.05, 11.6, C.steel, sx * 1.12, 0.95, 28.3)
    // rotunda
    B(0.1, 1.0, 7.2, C.lightGrey, sx * 2.55, 0.5, 37.6)
    B(0.04, 1.2, 6.9, 'glassTint', sx * 2.56, 1.6, 37.6)
    for (let z = 34.2; z <= 41; z += 1.75) B(0.08, 1.3, 0.1, 'glassFrame', sx * 2.55, 1.6, z)
    B(0.1, 0.45, 7.2, C.white, sx * 2.55, 2.38, 37.6)
    // step-in walls from rotunda to walkway
    B(1.3, 2.6, 0.12, C.white, sx * 1.8, 1.3, 34.1)
  }
  B(5.2, 0.12, 7.4, C.white, 0, 2.58, 37.6, { cast: true })
  B(2.7, 0.12, 13.8, C.white, 0, 2.5, 28.3, { cast: true })
  B(5.6, 2.6, 0.2, C.white, 0, 1.3, 41.3)
  B(2.0, 2.2, 0.05, 'glassTint', 0, 1.1, 41.15)
  B(0.12, 2.3, 0.1, 'glassFrame', 0, 1.15, 41.1)
  for (let z = 23; z < 34; z += 2.6) B(0.14, 0.02, 1.4, LIGHT, 0, 2.46, z)
  for (let z = 35; z < 41; z += 2) B(0.9, 0.02, 0.9, LIGHT_WARM, 0, 2.54, z)
  const gateSign = canvasSign(1.8, 0.6, (g, w, h) => {
    g.fillStyle = '#15171b'
    roundRect(g, 0, 0, w, h, 14)
    g.fill()
    g.fillStyle = '#fff'
    g.font = `600 ${h * 0.6}px ${SIGN_FONT}`
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    g.fillText('Gate', w * 0.1, h * 0.54)
    g.fillStyle = '#f6b200'
    g.fillRect(w * 0.64, h * 0.12, h * 0.76, h * 0.76)
    g.fillStyle = '#15171b'
    g.font = `700 ${h * 0.6}px ${SIGN_FONT}`
    g.textAlign = 'center'
    g.fillText('1', w * 0.64 + h * 0.38, h * 0.54)
  }, { pxPerM: 160 })
  gateSign.position.set(OX, 2.05, OZ + 33.2)
  scene.add(gateSign)
  const keepClear = canvasSign(1.9, 0.5, (g, w, h) => {
    g.fillStyle = '#f6c20a'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#16161a'
    g.font = `700 ${h * 0.6}px ${SIGN_FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('Keep clear', w / 2, h * 0.54)
  }, { pxPerM: 160, emissive: false })
  keepClear.rotation.x = -Math.PI / 2
  keepClear.position.set(OX, 0.03, OZ + 24.6)
  scene.add(keepClear)
  const welcome = canvasSign(1.5, 0.3, (g, w, h) => {
    g.fillStyle = '#b30f1b'
    roundRect(g, 0, 0, w, h, 12)
    g.fill()
    g.fillStyle = '#fff'
    g.font = `600 ${h * 0.5}px ${SIGN_FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('Welcome aboard SM 822', w / 2, h * 0.54)
  }, { pxPerM: 200 })
  welcome.position.set(OX, 2.1, OZ + REAR - 0.1)
  welcome.rotation.y = Math.PI
  scene.add(welcome)
  const pull = canvasSign(0.4, 0.55, (g, w, h) => {
    g.fillStyle = '#f2f2ee'
    roundRect(g, 0, 0, w, h, 10)
    g.fill()
    g.fillStyle = '#222'
    g.font = `700 ${h * 0.14}px ${SIGN_FONT}`
    g.textAlign = 'center'
    g.fillText('PULL', w / 2, h * 0.2)
    g.fillStyle = '#d8232f'
    g.beginPath()
    g.moveTo(w / 2, h * 0.3)
    g.lineTo(w * 0.8, h * 0.58)
    g.lineTo(w * 0.58, h * 0.58)
    g.lineTo(w * 0.58, h * 0.82)
    g.lineTo(w * 0.42, h * 0.82)
    g.lineTo(w * 0.42, h * 0.58)
    g.lineTo(w * 0.2, h * 0.58)
    g.fill()
    g.fillStyle = '#d8232f'
    g.fillText('OPEN', w / 2, h * 0.95)
  }, { pxPerM: 200, emissive: false })
  pull.position.set(OX - 1.18, 1.4, OZ + REAR + 0.2)
  pull.rotation.y = Math.PI / 2 * 0 + Math.PI / 2
  scene.add(pull)

  // ---- Christmas garlands along the bins ---------------------------------------------------------------------
  const redTube = new MeshStandardMaterial({ color: '#c8141f', roughness: 0.5 })
  const bulbGeo = new OctahedronGeometry(0.025, 0)
  for (const sx of [-1, 1]) {
    for (let z = 17; z > -10; z -= 2.55) {
      const x = sx * 1.28
      const pts = [new Vector3(OX + x, 1.77, OZ + z), new Vector3(OX + x, 1.6, OZ + z - 1.27), new Vector3(OX + x, 1.77, OZ + z - 2.55)]
      bins.flat.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 16, 0.012, 5, false), redTube))
      BALL(0.045, 'gold', x, 1.55, z - 1.27, { seg: 6 })
      const bow = new Mesh(new OctahedronGeometry(0.07, 0), mat('xmasRed'))
      bow.scale.set(1.6, 1, 0.5)
      bow.position.set(OX + x, 1.76, OZ + z)
      bins.flat.add(bow)
      for (let k = 1; k < 8; k++) {
        const t = k / 8
        const b = new Mesh(bulbGeo, mat(k % 2 ? 'starWhite' : 'star'))
        b.position.set(OX + x, 1.77 - 0.17 * 4 * t * (1 - t), OZ + z - 2.55 * t)
        bins.flat.add(b)
      }
    }
  }

  // ---- crew + hero tray ------------------------------------------------------------------------------------------
  ctx.npcs.push({ type: 'staff', x: OX - 0.95, y: 0, z: OZ + 19.0, yaw: 0, uniform: 'red', hat: 'pillbox', line: 'Welcome aboard! Find any economy seat and make yourself comfortable.', role: 'cabin' })
  ctx.npcs.push({ type: 'staff', x: OX + 0.9, y: 0, z: OZ + 17.2, yaw: 0, uniform: 'red', hat: 'pillbox', line: 'Happy holidays! Your seat is anywhere in economy.', role: 'cabin' })
  ctx.npcs.push({ type: 'staff', x: OX - 0.9, y: 0, z: OZ - 8.4, yaw: 0, uniform: 'red', hat: 'pillbox', line: 'Business class is just ahead. Economy is behind you.', role: 'cabin' })
  const hero = new Group()
  const heroTable = new Mesh(new BoxGeometry(0.36, 0.3, 0.02), new MeshStandardMaterial({ color: '#f4f3ee', roughness: 0.5 }))
  heroTable.position.y = 0.15
  const heroCup = new Mesh(new BoxGeometry(0.06, 0.08, 0.06), C.red)
  heroCup.position.set(0.08, 0.2, 0.02)
  hero.add(heroTable)
  hero.rotation.x = 0
  hero.visible = false
  scene.add(hero)
  const trayState = { seat: null, target: 0, angle: 0 }
  api.setTray = (seatId, down) => {
    const s = seatId && seats.find((q) => q.id === seatId)
    if (down && s) {
      trayState.seat = s
      const front = s.cls === 'business' ? 0.58 : 0.6
      hero.position.set(s.x, 0.72, s.z - front)
      hero.scale.set(1, 1, 1)
    }
    trayState.target = down ? 1 : 0
  }
  api.setSeatbelt = (on) => {
    api.seatbeltOn = !!on
    beltMat.color.setScalar(on ? 1.6 : 0.18)
  }
  api.seatbeltOn = false

  // ---- takeoff cinematic ---------------------------------------------------------------------------------------
  const to = { on: false, t: 0, dur: 25, rotated: false, lifted: false, done: false }
  api.takeoff = {
    get progress() {
      return Math.min(1, to.t / to.dur)
    },
    get active() {
      return to.on
    },
    start() {
      to.on = true
      to.t = 0
      to.rotated = to.lifted = to.done = false
      api.setSeatbelt(true)
      emit('seatbelt-ding')
      emit('takeoff-start')
    },
    stop() {
      to.on = false
      to.t = 0
      api.shake = 0
      api.pitch = 0
      winMats.L.sky.opacity = winMats.R.sky.opacity = 0
      api.setSeatbelt(false)
    },
  }
  // ---- landing cinematic: the ground comes back into the windows, touchdown bump, reverse thrust -----------
  const ld = { on: false, t: 0, dur: 14, touched: false, done: false }
  api.landing = {
    get progress() {
      return Math.min(1, ld.t / ld.dur)
    },
    get active() {
      return ld.on
    },
    start(dur = 14) {
      to.on = false
      ld.on = true
      ld.t = 0
      ld.dur = dur
      ld.touched = ld.done = false
      winMats.L.sky.opacity = winMats.R.sky.opacity = 1
      api.setSeatbelt(true)
      emit('seatbelt-ding')
      emit('landing-start')
    },
    stop() {
      ld.on = false
      ld.t = 0
      api.shake = 0
      api.pitch = 0
      winMats.L.sky.opacity = winMats.R.sky.opacity = 0
      api.setSeatbelt(false)
    },
  }
  const sm = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }

  // ---- per-frame ---------------------------------------------------------------------------------------------------
  let blink = 0
  api.update = (dt, t, player) => {
    if (to.on) {
      to.t += dt
      const p = Math.min(1, to.t / to.dur)
      const speed = 0.01 + 1.7 * Math.pow(p, 1.6)
      winMats.L.gt.offset.x += speed * dt
      winMats.R.gt.offset.x -= speed * dt
      const sky = sm(0.6, 0.74, p)
      winMats.L.sky.opacity = winMats.R.sky.opacity = sky
      winMats.L.st.offset.x += 0.35 * dt
      winMats.R.st.offset.x -= 0.35 * dt
      let shake = p < 0.05 ? 0.12 : p < 0.55 ? 0.12 + 0.75 * sm(0.05, 0.55, p) : p < 0.72 ? 0.87 - 0.5 * sm(0.55, 0.72, p) : 0.37 - 0.25 * sm(0.72, 1, p)
      shake *= 0.9 + 0.1 * Math.sin(t * 31)
      api.shake = shake
      api.pitch = 0.16 * sm(0.5, 0.68, p) - 0.07 * sm(0.8, 1, p)
      for (const m of [winMats.L, winMats.R]) {
        m.gt.offset.y = -api.pitch * 0.4
        m.st.offset.y = -api.pitch * 0.4
      }
      if (!to.rotated && p > 0.52) {
        to.rotated = true
        emit('rotate')
      }
      if (!to.lifted && p > 0.62) {
        to.lifted = true
        emit('liftoff')
      }
      if (!to.done && p >= 1) {
        to.done = true
        emit('takeoff-complete')
      }
    }
    if (ld.on) {
      ld.t += dt
      const p = Math.min(1, ld.t / ld.dur)
      const speed = 0.01 + 1.7 * (1 - sm(0.5, 1, p))
      winMats.L.gt.offset.x += speed * dt
      winMats.R.gt.offset.x -= speed * dt
      winMats.L.st.offset.x += 0.35 * dt
      winMats.R.st.offset.x -= 0.35 * dt
      const sky = 1 - sm(0.3, 0.5, p)
      winMats.L.sky.opacity = winMats.R.sky.opacity = sky
      const bump = Math.exp(-(((p - 0.5) / 0.05) ** 2))
      let shake = 0.2 + 0.85 * bump + 0.3 * sm(0.5, 0.65, p) * (1 - sm(0.8, 1, p))
      shake *= 0.9 + 0.1 * Math.sin(t * 31)
      api.shake = shake
      api.pitch = 0.05 * (1 - sm(0.4, 0.5, p)) - 0.04 * bump
      for (const m of [winMats.L, winMats.R]) {
        m.gt.offset.y = -api.pitch * 0.4
        m.st.offset.y = -api.pitch * 0.4
      }
      if (!ld.touched && p > 0.5) {
        ld.touched = true
        emit('touchdown')
      }
      if (!ld.done && p >= 1) {
        ld.done = true
        emit('landing-complete')
      }
    }
    // turbulence (inflight.js sets api.turb 0..1) shakes the cabin on top of the cinematics
    if (!to.on && !ld.on) api.shake = 0
    api.shake += api.turb
    // seat belt sign pulse while the plane moves
    blink += dt
    if (api.seatbeltOn) beltMat.color.setScalar(1.45 + 0.15 * Math.sin(blink * 6))
    // hero tray hinge
    if (trayState.seat) {
      const d = trayState.target - trayState.angle
      trayState.angle += Math.sign(d) * Math.min(Math.abs(d), dt * 2.4)
      hero.visible = trayState.angle > 0.01
      hero.rotation.x = trayState.angle * (Math.PI / 2)
      if (!hero.children.includes(heroCup) && trayState.angle > 0.99) hero.add(heroCup)
      if (hero.children.includes(heroCup) && trayState.angle < 0.9) hero.remove(heroCup)
    }
    // apron tug loops past the windows
    tug.position.z += dt * 3.2
    if (tug.position.z > OZ + 70) tug.position.z = OZ - 70
  }
  return api
}
