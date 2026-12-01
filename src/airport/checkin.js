import {
  BufferGeometry,
  CanvasTexture,
  Color,
  CatmullRomCurve3,
  Float32BufferAttribute,
  IcosahedronGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Mesh,
  OctahedronGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { mulberry32 } from '../textures.js'
import { DESK_SIDES, DESK_ZS, FLIGHTS, INFO_DESK, KIOSK_XS, KIOSK_Z, T } from './layout.js'
import { bevelBox, bins, box, canvasSign, col, cyl, mat, placeSign, roundRect, textSign, SIGN_FONT } from './kit.js'

// The check-in hall: self check-in kiosks, airline desks with bag-drop belts, the information desk,
// departure boards, trolleys, airline posters and the Christmas decoration.
const AIRLINES = [
  { name: 'Candy Cane Air', short: 'Fly Candy Cane Air', line: 'To the North Pole', c1: '#b8141f', c2: '#f0d9d9' },
  { name: 'ParisJet', short: 'Fly ParisJet', line: 'Christmas in Paris', c1: '#7a1620', c2: '#f3b36b' },
  { name: 'RomaJet', short: 'Fly RomaJet', line: 'Christmas in Rome', c1: '#6d1018', c2: '#e6b25d' },
  { name: 'Tarton Air', short: 'Fly Tarton Air', line: 'Tartan skies to Edinburgh', c1: '#a11a2a', c2: '#2d3b8c' },
  { name: 'Snowfall Air', short: 'Fly Snowfall Air', line: 'Northern lights in Lapland', c1: '#8c1620', c2: '#4e8fd6' },
]

function tube(points, radius, m, seg = 24, radial = 6) {
  const geo = new TubeGeometry(new CatmullRomCurve3(points), seg, radius, radial, false)
  const mesh = new Mesh(geo, m)
  bins.flat.add(mesh)
  return mesh
}
function rod(x, y0, y1, z, parent) {
  box(0.04, y1 - y0, 0.04, 'steel', x, (y0 + y1) / 2, z)
}

// ---- Departure board (one shared canvas, repainted every few seconds) ----------------------------
function makeBoardSign() {
  let tick = 0
  const sign = canvasSign(3.6, 2.0, (g, w, h) => {
    g.fillStyle = '#05080d'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#c8202b'
    g.fillRect(0, 0, w, h * 0.17)
    g.fillStyle = '#fff'
    g.font = `700 ${h * 0.11}px ${SIGN_FONT}`
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    g.fillText('Departures', w * 0.03, h * 0.088)
    g.textAlign = 'right'
    g.fillText(`${(9 + Math.floor(tick / 60)) % 24}:${String(tick % 60).padStart(2, '0')}`.replace(/^(\d):/, '0$1:'), w * 0.97, h * 0.088)
    const cols = [0.03, 0.2, 0.52, 0.7, 0.8]
    g.font = `600 ${h * 0.06}px ${SIGN_FONT}`
    g.fillStyle = '#8aa0b8'
    g.textAlign = 'left'
    ;['Time', 'Destination', 'Flight', 'Gate', 'Status'].forEach((t, i) => g.fillText(t, w * cols[i], h * 0.23))
    FLIGHTS.forEach((f, i) => {
      const y = h * (0.32 + i * 0.13)
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.09)'
      g.fillRect(w * 0.015, y - h * 0.055, w * 0.97, h * 0.11)
      g.font = `600 ${h * 0.075}px ${SIGN_FONT}`
      g.fillStyle = '#ffe9a8'
      g.fillText(f.time, w * cols[0], y)
      g.fillStyle = '#f2f6fb'
      g.fillText(f.dest, w * cols[1], y)
      g.fillStyle = '#9fd1ff'
      g.fillText(f.code, w * cols[2], y)
      g.fillStyle = '#ffffff'
      g.fillText(f.gate, w * cols[3], y)
      const phase = (tick + i * 2) % 12
      const status = i === 0 ? (phase < 6 ? 'Check-in open' : 'Boarding soon') : phase < 7 ? 'Check-in open' : 'On time'
      g.fillStyle = status === 'Boarding soon' ? '#ffcf4a' : '#4dff88'
      g.fillText(status, w * cols[4], y)
    })
  }, { pxPerM: 200 })
  sign.userData.tickBoard = () => {
    tick++
    sign.userData.repaint()
  }
  return sign
}

function hangBoard(scene, sign, x, z, yaw, y = 9.6) {
  const body = box(3.8, 2.2, 0.18, 'black', x, y, z, { parent: scene })
  const front = new Mesh(sign.geometry, sign.material)
  front.position.set(x + Math.sin(yaw) * 0.1, y, z + Math.cos(yaw) * 0.1)
  front.rotation.y = yaw
  const back = new Mesh(sign.geometry, sign.material)
  back.position.set(x - Math.sin(yaw) * 0.1, y, z - Math.cos(yaw) * 0.1)
  back.rotation.y = yaw + Math.PI
  scene.add(front, back)
  box(0.06, T.H - y - 1.1, 0.06, 'steel', x - 1.5, (T.H + y + 1.1) / 2, z, { parent: scene })
  box(0.06, T.H - y - 1.1, 0.06, 'steel', x + 1.5, (T.H + y + 1.1) / 2, z, { parent: scene })
}

// ---- Posters ---------------------------------------------------------------------------------------
function paintPoster(g, w, h, a, kind) {
  const grad = g.createLinearGradient(0, 0, 0, h)
  if (kind === 1) {
    grad.addColorStop(0, '#2d3560')
    grad.addColorStop(0.6, '#f08a4b')
    grad.addColorStop(1, '#f7d27a')
  } else if (kind === 2) {
    grad.addColorStop(0, '#3a2f6e')
    grad.addColorStop(0.7, '#e9805a')
    grad.addColorStop(1, '#f2c47c')
  } else if (kind === 4) {
    grad.addColorStop(0, '#0b1c3d')
    grad.addColorStop(0.55, '#14705f')
    grad.addColorStop(1, '#0a1226')
  } else {
    grad.addColorStop(0, '#12254e')
    grad.addColorStop(1, '#6aa6d8')
  }
  g.fillStyle = grad
  roundRect(g, 0, 0, w, h, 14)
  g.fill()
  // header band
  g.fillStyle = a.c1
  g.fillRect(0, 0, w, h * 0.2)
  g.fillStyle = '#fff'
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  g.font = `700 ${h * 0.065}px ${SIGN_FONT}`
  g.fillText(a.short, w * 0.07, h * 0.075)
  g.font = `500 ${h * 0.035}px ${SIGN_FONT}`
  g.fillStyle = '#ffe9d0'
  g.fillText(a.line, w * 0.07, h * 0.15)
  // simple landmark silhouettes
  g.fillStyle = 'rgba(20,16,30,0.78)'
  const bx = w * 0.5
  const by = h * 0.92
  if (kind === 1) {
    // Eiffel tower
    g.beginPath()
    g.moveTo(bx - w * 0.2, by)
    g.lineTo(bx - w * 0.04, h * 0.45)
    g.lineTo(bx, h * 0.3)
    g.lineTo(bx + w * 0.04, h * 0.45)
    g.lineTo(bx + w * 0.2, by)
    g.lineTo(bx + w * 0.11, by)
    g.lineTo(bx, h * 0.66)
    g.lineTo(bx - w * 0.11, by)
    g.fill()
  } else if (kind === 2) {
    // Colosseum arches
    g.fillRect(w * 0.12, h * 0.6, w * 0.76, h * 0.32)
    g.fillStyle = '#e9805a'
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) roundRect(g, w * (0.17 + i * 0.12), h * (0.64 + r * 0.14), w * 0.07, h * 0.1, 8), g.fill()
  } else if (kind === 4) {
    for (let i = 0; i < 5; i++) {
      g.beginPath()
      g.moveTo(w * (0.15 + i * 0.17), by)
      g.lineTo(w * (0.22 + i * 0.17), h * (0.55 + (i % 2) * 0.08))
      g.lineTo(w * (0.29 + i * 0.17), by)
      g.fill()
    }
  } else {
    // tartan hills + snow
    g.beginPath()
    g.moveTo(0, by)
    g.quadraticCurveTo(w * 0.3, h * 0.55, w * 0.55, by)
    g.quadraticCurveTo(w * 0.8, h * 0.62, w, by)
    g.fill()
  }
  g.fillStyle = 'rgba(255,255,255,0.8)'
  for (let i = 0; i < 40; i++) g.fillRect(((i * 97) % w), ((i * 53) % (h * 0.8)) + h * 0.2, 3, 3)
}
function totem(scene, x, z, yaw, idx) {
  const a = AIRLINES[idx % AIRLINES.length]
  bevelBox(1.9, 3.3, 0.18, 'black', x, 1.75, z, { cast: true, yaw, r: 0.04 })
  box(1.5, 0.1, 0.5, 'charcoal', x, 0.05, z, { yaw })
  const sign = canvasSign(1.7, 3.1, (g, w, h) => paintPoster(g, w, h, a, idx % 5), { pxPerM: 160 })
  sign.position.set(x + Math.sin(yaw) * 0.1, 1.75, z + Math.cos(yaw) * 0.1)
  sign.rotation.y = yaw
  scene.add(sign)
  col(1.0, 1.7, 0.2, x, 1.7, z, yaw)
}
function wallPoster(scene, x, y, z, yaw, idx, w = 2.6, h = 3.6) {
  const a = AIRLINES[idx % AIRLINES.length]
  const sign = canvasSign(w, h, (g, cw, ch) => paintPoster(g, cw, ch, a, idx % 5), { pxPerM: 130 })
  sign.position.set(x, y, z)
  sign.rotation.y = yaw
  scene.add(sign)
}

// ---- Kiosks ------------------------------------------------------------------------------------------
const KT = -0.28 // screen tilt about x
const KC = Math.cos(KT)
const KS = Math.sin(KT)
function kiosk(scene, x, z, interactables, index) {
  // foot, plinth and a slim bevelled column (hidden faces are never coplanar: parts overlap, not touch)
  box(0.76, 0.05, 0.66, 'steelLight', x, 0.025, z, { cast: true })
  box(0.5, 0.1, 0.4, 'charcoal', x, 0.1, z - 0.05, { cast: true })
  bevelBox(0.22, 0.82, 0.2, 'white', x, 0.56, z - 0.05, { cast: true, r: 0.05 })
  box(0.3, 0.1, 0.16, 'charcoal', x, 1.0, z - 0.02)
  // tilted screen: every part sits in the screen's frame (tilt KT about x), world position via `at`,
  // so it all lands in the merged bins instead of ~4 loose meshes per kiosk
  const at = (ly, lz) => [x, 1.28 + ly * KC - lz * KS, z + 0.02 + ly * KS + lz * KC]
  box(0.78, 0.6, 0.05, 'cyan', ...at(0, -0.035), { rx: KT })
  bevelBox(0.72, 0.54, 0.1, 'white', ...at(0, 0), { rx: KT, r: 0.035, cast: true })
  box(0.66, 0.48, 0.008, 'charcoal', ...at(0, 0.054), { rx: KT })
  box(0.6, 0.42, 0.012, 'screen', ...at(0, 0.0595), { rx: KT })
  const glowTex = canvasSign(0.58, 0.4, (g, w, h) => {
    g.fillStyle = '#0f2a52'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#4fa8ff'
    g.font = `600 ${h * 0.2}px ${SIGN_FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('Check in', w / 2, h * 0.36)
    g.fillStyle = '#ffffff'
    g.font = `500 ${h * 0.11}px ${SIGN_FONT}`
    g.fillText('Touch to begin', w / 2, h * 0.62)
  }, { pxPerM: 140 })
  glowTex.position.set(...at(0, 0.0685))
  glowTex.rotation.x = KT
  scene.add(glowTex)
  // printer with a boarding-pass slot and a card reader on top
  bevelBox(0.34, 0.1, 0.16, 'charcoal', x, 0.88, z + 0.125, { cast: true, r: 0.02 })
  box(0.2, 0.02, 0.01, 'black', x, 0.88, z + 0.207)
  box(0.12, 0.012, 0.08, 'cyan', x + 0.06, 0.936, z + 0.13)
  col(0.4, 0.85, 0.32, x, 0.85, z)
  interactables.push({ id: `kiosk-${index}`, kind: 'kiosk', x, y: 1.2, z: z + 0.9, radius: 2.0, facing: -Math.PI / 2 })
}

// ---- Desks ---------------------------------------------------------------------------------------------
function checkInDesk(scene, side, z, idx, ctx) {
  const dir = side.facing // +1: desks face east (+x)
  const a = AIRLINES[idx % AIRLINES.length]
  const X = (o) => side.x + dir * o
  const yaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2 // facing for signs
  // counter body: 0.9 deep (along x), 2.4 long (along z)
  // Parts overlap instead of touching face-to-face, so no two visible faces share a plane.
  box(0.86, 0.1, 2.56, 'charcoal', X(0), 0.05, z) // plinth
  bevelBox(0.9, 0.9, 2.6, 'offwhite', X(0), 0.55, z, { cast: true, r: 0.05 }) // body, 0.1..1.0
  col(0.45, 0.535, 1.3, X(0), 0.535, z)
  box(0.92, 0.32, 2.62, 'darkRed', X(0), 0.28, z) // lower skirt band, 0.12..0.44
  bevelBox(1.0, 0.07, 2.72, 'black', X(0), 1.035, z, { r: 0.03 }) // counter top, 1.0..1.07
  box(0.04, 0.5, 2.2, new MeshBasicMaterial({ color: new Color(a.c1) }), X(0.47), 0.72, z) // airline colour panel
  // monitor on a stand (screen faces the agent), keyboard, printer
  box(0.2, 0.015, 0.26, 'charcoal', X(-0.2), 1.0775, z - 0.5)
  box(0.03, 0.2, 0.06, 'charcoal', X(-0.2), 1.185, z - 0.5) // thinner than the monitor so its faces never meet the monitor's
  box(0.05, 0.34, 0.56, 'black', X(-0.2), 1.4, z - 0.5, { cast: true })
  box(0.01, 0.3, 0.5, 'screen', X(-0.2 - 0.03), 1.4, z - 0.5)
  box(0.3, 0.02, 0.18, 'charcoal', X(-0.05), 1.08, z - 0.5)
  box(0.18, 0.22, 0.3, 'white', X(0), 1.18, z + 0.6)
  // bag scale belt in front-right of the desk
  bevelBox(2.6, 0.34, 1.0, 'steelLight', X(2.0), 0.27, z + 2.0, { cast: true, r: 0.03 })
  col(1.3, 0.16, 0.5, X(2.0), 0.3, z + 2.0)
  box(2.5, 0.1, 0.9, 'charcoal', X(2.0), 0.05, z + 2.0)
  box(2.5, 0.06, 0.84, 'rubber', X(2.0), 0.47, z + 2.0)
  for (const dz of [-0.475, 0.475]) box(2.6, 0.1, 0.05, 'steelLight', X(2.0), 0.52, z + 2.0 + dz)
  // weigh display on a leg beside the belt, its green readout facing the belt
  box(0.12, 0.375, 0.12, 'steelLight', X(1.0), 0.19, z + 2.7)
  box(0.3, 0.45, 0.35, 'charcoal', X(1.0), 0.6, z + 2.7, { cast: true })
  box(0.22, 0.12, 0.012, 'green_led', X(1.0), 0.65, z + 2.7 - 0.175 - 0.004)
  // back screen + banner behind
  const banner = canvasSign(2.4, 2.9, (g, w, h) => {
    g.fillStyle = a.c1
    roundRect(g, 0, 0, w, h, 16)
    g.fill()
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `700 ${h * 0.1}px ${SIGN_FONT}`
    g.fillText(a.name, w / 2, h * 0.32)
    g.font = `500 ${h * 0.058}px ${SIGN_FONT}`
    g.fillText(a.line, w / 2, h * 0.46)
    g.fillStyle = a.c2
    g.beginPath()
    g.arc(w / 2, h * 0.72, h * 0.16, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = a.c1
    g.font = `700 ${h * 0.15}px ${SIGN_FONT}`
    g.fillText('✈', w / 2, h * 0.73)
  }, { pxPerM: 130 })
  banner.position.set(X(-1.6), 2.2, z)
  banner.rotation.y = yaw
  scene.add(banner)
  box(0.12, 3.3, 3.0, 'charcoal', X(-1.68), 1.8, z, { cast: true })
  // hanging desk number
  const n = String(side.facing > 0 ? idx + 1 : idx + 6).padStart(2, '0')
  const num = textSign(n, 1.4, 0.7, { size: 0.65, bg: '#14151a', border: '#c8202b' })
  placeSign(num, X(0.4), 4.0, z, yaw, scene)
  box(0.04, T.H - 4.4, 0.04, 'steel', X(0.4), (T.H + 4.4) / 2, z - 0.55)
  box(0.04, T.H - 4.4, 0.04, 'steel', X(0.4), (T.H + 4.4) / 2, z + 0.55)
  // staff
  ctx.npcs.push({ type: 'staff', x: X(-0.7), z, yaw, uniform: idx % 2 ? 'blue' : 'navy', hat: true, line: `Welcome to ${a.name}! Please use a self check-in kiosk, then head up to security.`, role: 'desk' })
  ctx.interactables.push({ id: `desk-${side.x}-${idx}`, kind: 'desk', x: X(1.4), y: 1.3, z: z - 0.2, radius: 2.4, airline: a.name, npc: ctx.npcs.length - 1 })
}

function infoDesk(scene, ctx) {
  const { x, z } = INFO_DESK
  box(6.3, 0.1, 1.1, 'charcoal', x, 0.05, z) // plinth
  bevelBox(6.4, 1.0, 1.2, 'oak', x, 0.6, z, { cast: true, r: 0.05 }) // body, 0.1..1.1
  col(3.2, 0.55, 0.6, x, 0.55, z)
  bevelBox(6.5, 0.06, 1.3, 'black', x, 1.13, z, { r: 0.02 }) // counter top, 1.1..1.16
  box(6.2, 0.9, 0.04, 'slats', x, 0.55, z + 0.62)
  bevelBox(6.5, 0.9, 0.22, 'black', x, 2.5, z - 0.4, { cast: true, r: 0.03 }) // sign board, 2.05..2.95
  for (const px of [-3, 3]) box(0.12, 0.9, 0.12, 'charcoal', x + px, 1.61, z - 0.4) // posts up to the board
  const s = textSign('Information', 3.6, 0.7, { size: 0.55, bg: '#222429', fg: '#f3d59a' })
  placeSign(s, x, 2.5, z - 0.27, 0, scene)
  // two staff monitors on stands, screens facing the staff (-z)
  for (const mx of [-1.6, 1.6]) {
    box(0.06, 0.16, 0.06, 'charcoal', x + mx, 1.24, z - 0.2)
    box(0.5, 0.3, 0.08, 'black', x + mx, 1.47, z - 0.2)
    box(0.44, 0.24, 0.01, 'screen', x + mx, 1.47, z - 0.2 - 0.045)
  }
  ctx.npcs.push({ type: 'staff', x: x - 1.6, z: z - 1.1, yaw: 0, uniform: 'navy', hat: true, line: 'Hello! Check in at a kiosk, then take the escalator up to security.', role: 'info' })
  ctx.npcs.push({ type: 'staff', x: x + 1.6, z: z - 1.1, yaw: 0, uniform: 'blue', hat: true, line: 'Happy holidays! Need directions? Press the Show directions button.', role: 'info' })
  ctx.interactables.push({ id: 'info', kind: 'info', x, y: 1.3, z: z + 1.3, radius: 3.4 })
}

function trolleys(x, z) {
  for (let i = 0; i < 8; i++) {
    const tz = z - i * 0.7
    box(0.55, 0.04, 0.85, 'steelLight', x, 0.25, tz)
    box(0.55, 0.03, 0.03, 'steelLight', x, 0.9, tz - 0.4)
    box(0.03, 0.65, 0.85, 'steelLight', x - 0.27, 0.58, tz)
    box(0.03, 0.65, 0.85, 'steelLight', x + 0.27, 0.58, tz)
    // handle: two uprights and a blue grip bar
    box(0.04, 0.75, 0.04, 'steelLight', x - 0.22, 0.65, tz + 0.4)
    box(0.04, 0.75, 0.04, 'steelLight', x + 0.22, 0.65, tz + 0.4)
    box(0.6, 0.045, 0.045, 'blue', x, 1.02, tz + 0.4)
  }
  // castors under the front trolley of the nested stack
  for (const sx of [-0.22, 0.22]) {
    for (const sz of [-0.35, 0.35]) {
      box(0.03, 0.13, 0.03, 'steelLight', x + sx, 0.165, z + sz)
      cyl(0.045, 0.04, 'rubber', x + sx, 0.055, z + sz, { seg: 6, rz: Math.PI / 2 })
    }
  }
  col(0.4, 0.5, 2.9, x, 0.5, z - 2.4)
  const s = textSign('Trolleys', 1.8, 0.5, { size: 0.58 })
  s.position.set(x, 3.4, z - 1.5)
}

// ---- Christmas -----------------------------------------------------------------------------------------
// One shared tier (48 triangles): apex, a mid ring, and a skirt whose tips alternate long/short so the
// silhouette reads as branches. Scaled per tier; flat normals like the rest of the game.
let tierGeo = null
function getTierGeo() {
  if (tierGeo) return tierGeo
  const n = 12
  const pos = []
  const A = [0, 0.5, 0]
  const C = [0, -0.46, 0]
  const ring = (rad, y, i) => [Math.cos((i / n) * Math.PI * 2) * rad, y, Math.sin((i / n) * Math.PI * 2) * rad]
  const M = (i) => ring(0.6, -0.05, i % n)
  const B = (i) => (i % 2 ? ring(0.8, -0.42, i % n) : ring(1, -0.5, i % n))
  const tri = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const outward = nx * (a[0] + b[0] + c[0]) + ny * (a[1] + b[1] + c[1]) + nz * (a[2] + b[2] + c[2])
    for (const p of outward < 0 ? [a, c, b] : [a, b, c]) pos.push(...p)
  }
  for (let i = 0; i < n; i++) {
    tri(A, M(i), M(i + 1))
    tri(M(i), M(i + 1), B(i + 1))
    tri(M(i), B(i + 1), B(i))
    tri(C, B(i + 1), B(i))
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  const uv = []
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] * 0.5 + 0.5, pos[i + 2] * 0.5 + 0.5)
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.computeVertexNormals() // non-indexed: flat shading
  tierGeo = g
  return g
}
let baubleGeo = null

function xmasTree(x, z, h = 6.2, ctxTrees) {
  const rand = mulberry32((x * 13 + z * 7) | 0)
  baubleGeo ||= new IcosahedronGeometry(1, 0)
  // tub + trunk
  cyl(0.55, 0.35, 'xmasRed', x, 0.175, z, { seg: 12 })
  cyl(0.3, 0.9, 'woodDark', x, 0.6, z, { seg: 8 })
  const layers = 5
  const mats = [mat('xmasGreen'), mat('leaf')]
  const baubles = [mat('xmasRed'), mat('xmasGold'), mat('starWhite'), mat('blue')]
  for (let i = 0; i < layers; i++) {
    const r = h * 0.24 * (1 - i / (layers + 0.5))
    const hgt = r * 1.5
    const y = 0.8 + (i * (h - 1.2)) / layers + r * 0.55
    const tier = new Mesh(getTierGeo(), mats[i % 2])
    tier.scale.set(r, hgt, r)
    tier.position.set(x, y, z)
    tier.rotation.y = rand() * 0.5
    bins.flat.add(tier)
    // baubles hang from the skirt tips
    const nb = 3 + i
    for (let k = 0; k < nb; k++) {
      const ang = (k / nb) * Math.PI * 2 + rand()
      const b = new Mesh(baubleGeo, baubles[(k + i) % 4])
      b.scale.setScalar(0.07 + rand() * 0.05)
      b.position.set(x + Math.cos(ang) * r * 0.9, y - hgt * 0.5 - 0.04, z + Math.sin(ang) * r * 0.9)
      bins.flat.add(b)
    }
  }
  // gold garland spiralling down the tree, draped just outside the skirts
  // envelope = straight line from the top tier's apex to the bottom tier's skirt tips
  const rTop = h * 0.24 * (1 - (layers - 1) / (layers + 0.5))
  const apex = 0.8 + ((layers - 1) * (h - 1.2)) / layers + rTop * 0.55 + rTop * 0.75
  const rBottom = h * 0.24
  const yLow = 0.55
  const pts = []
  for (let j = 0; j <= 28; j++) {
    const t = j / 28
    const y = apex - 0.35 - t * (apex - 0.35 - 0.95)
    const rad = rBottom * ((apex - y) / (apex - yLow)) + 0.05
    const ang = t * Math.PI * 2 * 3.2
    pts.push(new Vector3(x + Math.cos(ang) * rad, y, z + Math.sin(ang) * rad))
  }
  bins.flat.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 44, 0.035, 3, false), mat('xmasGold')))
  // star on top: two crossed points
  for (const rz of [0, Math.PI / 4]) {
    const star = new Mesh(new OctahedronGeometry(0.35, 0), mat('xmasGold'))
    star.scale.set(1, 1, 0.4)
    star.rotation.z = rz
    star.position.set(x, h + 0.25, z)
    bins.flat.add(star)
  }
  col(0.8, 1.2, 0.8, x, 1.2, z)
  // presents with a crossed ribbon and a bow; ribbons stand 6 mm proud so nothing is coplanar
  const pm = ['xmasRed', 'blue', 'green', 'gold', 'purple']
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    const w = 0.5 + rand() * 0.5
    const ph = w * 0.8
    const px = x + Math.cos(a) * 2.0
    const pz = z + Math.sin(a) * 2.0
    const yaw = rand() * 3
    box(w, ph, w, pm[i % pm.length], px, ph / 2, pz, { yaw })
    box(w + 0.03, ph + 0.016, 0.07, 'xmasGold', px, ph / 2 + 0.008, pz, { yaw })
    box(0.07, ph + 0.016, w + 0.03, 'xmasGold', px, ph / 2 + 0.008, pz, { yaw })
    const bow = new Mesh(baubleGeo, mat('xmasGold'))
    bow.scale.set(0.1, 0.06, 0.1)
    bow.position.set(px, ph + 0.05, pz)
    bins.flat.add(bow)
  }
}

function candyArch(x, z) {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 16
  const g = c.getContext('2d')
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 64, 16)
  g.fillStyle = '#d4202c'
  for (let i = 0; i < 4; i++) g.fillRect(i * 16, 0, 8, 16)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.repeat.set(26, 1)
  const m = new MeshStandardMaterial({ map: tex, roughness: 0.35 })
  const pts = []
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI
    pts.push(new Vector3(x + Math.cos(a) * 2.8, 0.1 + Math.sin(a) * 4.0 * 1.0, z))
  }
  const mesh = new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 48, 0.22, 10, false), m)
  mesh.castShadow = true
  bins.cast.add(mesh)
}

function garland(a, b, sag = 0.7, withLights = true) {
  const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5)
  mid.y -= sag
  tube([a, mid, b], 0.1, mat('xmasGreen'), 20, 6)
  const n = Math.max(2, Math.round(a.distanceTo(b) / 0.8))
  for (let i = 1; i < n; i++) {
    const t = i / n
    const p = new Vector3().lerpVectors(a, b, t)
    p.y -= sag * 4 * t * (1 - t)
    const bulb = new Mesh(new OctahedronGeometry(0.07, 0), mat(['xmasGold', 'starRed', 'starWhite'][i % 3]))
    bulb.position.copy(p)
    bins.flat.add(bulb)
  }
  for (const p of [a, b]) {
    const bow = new Mesh(new OctahedronGeometry(0.16, 0), mat('xmasRed'))
    bow.scale.set(1.6, 1, 0.5)
    bow.position.copy(p)
    bins.flat.add(bow)
  }
}

function wreath(x, y, z, yaw = 0) {
  const ring = new Mesh(new TorusGeometry(0.75, 0.16, 8, 20), mat('xmasGreen'))
  ring.position.set(x, y, z)
  ring.rotation.y = yaw
  bins.flat.add(ring)
  const bow = new Mesh(new OctahedronGeometry(0.2, 0), mat('xmasRed'))
  bow.scale.set(1.8, 1.1, 0.5)
  bow.position.set(x, y - 0.75, z + Math.cos(yaw) * 0.04)
  bins.flat.add(bow)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const b = new Mesh(new OctahedronGeometry(0.06, 0), mat(i % 2 ? 'xmasRed' : 'xmasGold'))
    b.position.set(x + Math.cos(a) * 0.75 * Math.cos(yaw), y + Math.sin(a) * 0.75, z - Math.cos(a) * 0.75 * Math.sin(yaw))
    bins.flat.add(b)
  }
}

function hangingStars() {
  const rand = mulberry32(2024)
  const mats = ['star', 'starRed', 'starWhite']
  const starGeo = new OctahedronGeometry(0.22, 0)
  for (let i = 0; i < 110; i++) {
    const x = (rand() - 0.5) * 92
    const z = -rand() * (-T.mezzZ - 1) - 0.8
    const len = 2.4 + rand() * 5.5
    const m = new Mesh(starGeo, mat(mats[i % 3]))
    m.scale.set(1, 1, 0.3 + rand() * 0.2)
    m.position.set(x, T.H - len, z)
    m.rotation.y = rand() * 3
    bins.flat.add(m)
    box(0.012, len, 0.012, 'xmasGold', x, T.H - len / 2, z)
  }
}

export function buildCheckIn(scene, ctx) {
  // ---- kiosks + overhead sign ------------------------------------------------------------------
  KIOSK_XS.forEach((x, i) => kiosk(scene, x, KIOSK_Z, ctx.interactables, i))
  for (const cx of [-19, 19]) {
    const s = textSign('Self check-in', 4.6, 0.85, { size: 0.55, arrow: null })
    placeSign(s, cx, 6.2, KIOSK_Z + 0.3, 0, scene)
    const s2 = textSign('Self check-in', 4.6, 0.85, { size: 0.55 })
    placeSign(s2, cx, 6.2, KIOSK_Z + 0.2, Math.PI, scene)
    box(0.05, T.H - 6.6, 0.05, 'steel', cx - 2, (T.H + 6.6) / 2, KIOSK_Z + 0.25)
    box(0.05, T.H - 6.6, 0.05, 'steel', cx + 2, (T.H + 6.6) / 2, KIOSK_Z + 0.25)
  }
  // ---- desks ------------------------------------------------------------------------------------------
  for (const side of DESK_SIDES) DESK_ZS.forEach((z, i) => checkInDesk(scene, side, z, i, ctx))
  for (const side of DESK_SIDES) {
    const yaw = side.facing > 0 ? Math.PI / 2 : -Math.PI / 2
    const s = textSign('Check-in and bag drop', 6.4, 0.9, { size: 0.5, arrow: '^' })
    placeSign(s, side.x + side.facing * 3, 7.0, (DESK_ZS[0] + DESK_ZS[4]) / 2, yaw, scene)
    for (const dz of [-3, 3]) box(0.05, T.H - 7.4, 0.05, 'steel', side.x + side.facing * 3, (T.H + 7.4) / 2, (DESK_ZS[0] + DESK_ZS[4]) / 2 + dz)
    // queue stanchions in front of each bank (visual only; leaves wide gaps)
    for (let i = 0; i < 6; i++) {
      const pz = DESK_ZS[0] + 2.6 - i * 5.6
      const sx = side.x + side.facing * 5.0
      cyl(0.05, 0.96, 'steelLight', sx, 0.5, pz, { seg: 8, col: false })
      cyl(0.18, 0.07, 'charcoal', sx, 0.035, pz, { seg: 12 }) // weighted base, stands 4 cm proud of the floor
      cyl(0.065, 0.05, 'steelLight', sx, 1.005, pz, { seg: 8 }) // cap
    }
  }
  infoDesk(scene, ctx)
  trolleys(-33.5, -3)
  // ---- boards, posters, totems -------------------------------------------------------------------------
  const board = makeBoardSign()
  ctx.boards.push(board)
  hangBoard(scene, board, -16, -9, 0)
  hangBoard(scene, board, 16, -9, 0)
  hangBoard(scene, board, -30, -26, 0, 9.0)
  hangBoard(scene, board, 30, -26, 0, 9.0)
  hangBoard(scene, board, -41, -37, Math.PI / 2, 5.6)
  hangBoard(scene, board, 41, -37, -Math.PI / 2, 5.6)
  ;[-29, -7, 7, 29].forEach((x, i) => totem(scene, x, -18, Math.PI * 0, i + 1))
  wallPoster(scene, -47.55, 4.5, -45, Math.PI / 2, 0)
  wallPoster(scene, 47.55, 4.5, -45, -Math.PI / 2, 4)
  // ---- signs for navigation -------------------------------------------------------------------------------
  const dep = textSign('Departures and Security', 7.4, 1.0, { size: 0.52, arrow: '^' })
  placeSign(dep, 0, 8.6, -30.2, 0, scene)
  box(0.05, 4.75, 0.05, 'steel', -3.5, 11.625, -30.2) // runs up into the roof glass (13.95..14.05), not flush with it
  box(0.05, 4.75, 0.05, 'steel', 3.5, 11.625, -30.2)
  const dep2 = textSign('Departures and Security', 7.4, 1.0, { size: 0.52, arrow: '^' })
  placeSign(dep2, 0, 8.6, -30.3, Math.PI, scene)
  const wc = textSign('Toilets', 2.4, 0.6, { size: 0.6, arrow: '>' })
  placeSign(wc, 31, 6.0, -33, 0, scene)
  // ---- Christmas ----------------------------------------------------------------------------------------------
  xmasTree(-8.5, -9, 6.4)
  xmasTree(9, -10, 6.4)
  xmasTree(-24, -33, 5.4)
  xmasTree(24, -33, 5.4)
  candyArch(0, -2.5)
  candyArch(-26, -2.2)
  candyArch(26, -2.2)
  hangingStars()
  for (let x = -45; x < 45; x += 6) garland(new Vector3(x, T.UP - 0.8, T.mezzZ + 0.4), new Vector3(x + 6, T.UP - 0.8, T.mezzZ + 0.4), 0.7)
  for (let x = -45; x < 45; x += 6) garland(new Vector3(x, 4.1, 0.3), new Vector3(x + 6, 4.1, 0.3), 0.6)
  for (let x = -45; x < 45; x += 6) garland(new Vector3(x, 9.7, 0.3), new Vector3(x + 6, 9.7, 0.3), 0.8)
  for (const x of [-38, -14, 14, 38]) wreath(x, 5.2, 0.12)
  for (const x of [-38, -22, 22, 38]) wreath(x, 3.0, -2.0, Math.PI / 2 * 0)
}

export { AIRLINES, wallPoster, xmasTree, wreath, garland, hangBoard, makeBoardSign, totem }
