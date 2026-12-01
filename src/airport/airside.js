import {
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from 'three'
import { bake } from '../bake.js'
import { RAPIER, addFixed, world } from '../physics.js'
import { mulberry32 } from '../textures.js'
import { addEmitter, playSfx } from '../audio.js'
import { T, GAME } from './layout.js'
import { ball, bins, box, canvasSign, col, colBox, cyl, mat, plane, placeSign, roundRect, slab, textSign, tiledMat, SIGN_FONT } from './kit.js'
import { makeBoardSign, wallPoster, xmasTree, wreath } from './checkin.js'

// PHASE 2: the airside concourse beyond security. Floor at y = T.UP, running north (-Z) from the
// security back wall (z = -66.5) to z = -266. Corridor -> plaza (restaurants, tables, trees) ->
// shopping spine (8 shops incl. massage + duty free) -> gate lounges (gates 1-4 west, 5-7 east)
// with glass walls over the snowy apron, parked airliners, jet bridges and ground vehicles.
const Y = T.UP
const RY = Y + 8 // roof underside
const Z0 = T.zB - 0.3
const Z1 = -266
const HALF = 40
export const AIRSIDE_BOUNDS = { x0: -HALF, x1: HALF, z0: Z1, z1: Z0 }

const lmCache = new Map()
const lm = (color, o = {}) => {
  const k = color + JSON.stringify(o)
  let m = lmCache.get(k)
  if (!m) lmCache.set(k, (m = new MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o })))
  return m
}
const glowM = (c, k = 1.3) => lmCache.get('g' + c) || (lmCache.set('g' + c, new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k) })), lmCache.get('g' + c))
const PAL = ['#d2432f', '#2f6fe0', '#f0b429', '#2f9e5a', '#8a4fd0', '#e96fa0', '#f4f4f2', '#1f2430', '#e87a2a', '#12a3b4'].map((c) => lm(c))
const MARBLE = () => lm('#c9c9ce', { roughness: 0.35 })
const ORANGE = () => lm('#d2552a', { roughness: 0.45, metalness: 0.2 })
const PALM = () => lm('#2d6a35', { roughness: 0.8, side: 2 })
const BAMBOO = () => lm('#8aa23b', { roughness: 0.7 })
const pick = (r, a) => a[Math.floor(r() * a.length)]

const wall = (x0, z0, x1, z1, h = 8, m = 'wall', y0 = Y) => {
  slab(m, Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y0 + h, Math.max(z0, z1), { cast: true })
  colBox(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y0 + h, Math.max(z0, z1))
}
const ceil = (m, x, y, z, w, d) => {
  const p = new Mesh(new PlaneGeometry(w, d), m)
  p.rotation.x = Math.PI / 2
  p.position.set(x, y, z)
  bins.flat.add(p)
}

// ---- furniture -----------------------------------------------------------------------------------
function chair(x, z, yaw, m = ORANGE()) {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const at = (ox, oz) => [x + ox * c + oz * s, z - ox * s + oz * c]
  box(0.42, 0.05, 0.42, m, x, Y + 0.46, z, { yaw })
  const [bx, bz] = at(0, -0.2)
  box(0.42, 0.45, 0.04, m, bx, Y + 0.72, bz, { yaw })
  for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
    const [lx, lz] = at(ox, oz)
    box(0.03, 0.44, 0.03, 'steel', lx, Y + 0.22, lz)
  }
}
function stool(x, z, m = 'woodDark') {
  cyl(0.19, 0.05, m, x, Y + 0.72, z, { seg: 12 })
  cyl(0.025, 0.7, 'steelLight', x, Y + 0.36, z, { seg: 6 })
  cyl(0.18, 0.03, 'steelLight', x, Y + 0.02, z, { seg: 10 })
}
function roundTable(x, z, interact = null, ctx = null) {
  cyl(0.55, 0.05, MARBLE(), x, Y + 0.75, z, { seg: 18, col: true })
  cyl(0.05, 0.72, 'black', x, Y + 0.38, z, { seg: 8 })
  cyl(0.3, 0.03, 'black', x, Y + 0.02, z, { seg: 12 })
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5
    chair(x + Math.cos(a) * 0.95, z + Math.sin(a) * 0.95, a - Math.PI / 2 + Math.PI)
  }
  // cup + saucer
  cyl(0.05, 0.07, 'white', x + 0.15, Y + 0.81, z + 0.1, { seg: 8 })
}
function woodTable(x, z, ctx, n = 4) {
  box(1.0, 0.05, 0.8, 'wood', x, Y + 0.75, z, { col: true })
  box(0.07, 0.72, 0.07, 'black', x, Y + 0.38, z)
  box(0.5, 0.03, 0.05, 'black', x, Y + 0.02, z)
  chair(x - 0.7, z, Math.PI / 2, lm('#a8703c'))
  chair(x + 0.7, z, -Math.PI / 2, lm('#a8703c'))
  if (n > 2) {
    chair(x, z - 0.65, 0, lm('#a8703c'))
    chair(x, z + 0.65, Math.PI, lm('#a8703c'))
  }
  // tray items
  box(0.14, 0.01, 0.14, 'white', x - 0.2, Y + 0.78, z + 0.1)
  cyl(0.04, 0.09, 'white', x + 0.2, Y + 0.83, z - 0.1, { seg: 8 })
}
function planter(x, z, ctxRand) {
  box(2.2, 0.8, 2.2, 'oak', x, Y + 0.4, z, { cast: true, col: true })
  box(1.9, 0.05, 1.9, 'black', x, Y + 0.82, z)
  cyl(0.09, 3.2, 'woodDark', x, Y + 2.2, z, { seg: 6 })
  const r = mulberry32((x * 31 + z * 7) | 0)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r()
    const leaf = box(0.28, 0.03, 1.7, PALM(), x + Math.cos(a) * 0.55, Y + 3.5 - r() * 0.4, z + Math.sin(a) * 0.55, { yaw: -a + Math.PI / 2, rx: 0.5 })
    leaf.rotation.order = 'YXZ'
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const leaf = box(0.3, 0.03, 1.2, PALM(), x + Math.cos(a) * 0.4, Y + 2.7 - r() * 0.3, z + Math.sin(a) * 0.4, { yaw: -a + Math.PI / 2, rx: 0.9 })
    leaf.rotation.order = 'YXZ'
  }
}
function bin(x, z) {
  box(0.45, 0.9, 0.45, 'blue', x, Y + 0.45, z, { col: true })
  box(0.45, 0.9, 0.45, 'green', x + 0.5, Y + 0.45, z, { col: true })
  box(0.4, 0.04, 0.02, 'white', x, Y + 0.7, z + 0.23)
}
function fountain(x, z, yawFacing, ctx) {
  box(0.5, 1.0, 0.4, 'steelLight', x, Y + 0.5, z, { cast: true, col: true })
  box(0.4, 0.06, 0.3, 'black', x, Y + 1.0, z)
  cyl(0.02, 0.16, 'steelLight', x, Y + 1.1, z + 0.08, { seg: 6 })
  addEmitter('fountain', { x, y: Y + 1, z })
}
function charger(x, z) {
  cyl(0.08, 1.1, 'charcoal', x, Y + 0.55, z, { seg: 8, col: true })
  box(0.25, 0.2, 0.25, 'black', x, Y + 1.15, z)
  box(0.1, 0.03, 0.02, 'cyan', x, Y + 1.15, z + 0.13)
}

// ---- shelving + products -------------------------------------------------------------------------
function item(kind, x, y, z, r, alongZ) {
  const put = (a, b, c, m, dy = 0) => (alongZ ? box(c, b, a, m, x, y + b / 2 + dy, z) : box(a, b, c, m, x, y + b / 2 + dy, z))
  switch (kind) {
    case 'books': put(0.04 + r() * 0.05, 0.22 + r() * 0.1, 0.18, pick(r, PAL)); break
    case 'tech': put(0.22, 0.28 + r() * 0.05, 0.1, pick(r, [PAL[7], PAL[6], PAL[1], PAL[9]])); put(0.14, 0.03, 0.01, 'cyan', 0.1); break
    case 'bottle': {
      const m = pick(r, [lm('#9a5a1a', { roughness: 0.2 }), lm('#1c6b3a', { roughness: 0.2 }), lm('#d8e8f0', { roughness: 0.15 })])
      cyl(0.045, 0.26, m, x, y + 0.13, z, { seg: 8 })
      cyl(0.016, 0.1, m, x, y + 0.31, z, { seg: 6 })
      break
    }
    case 'cloth': put(0.4, 0.1 + r() * 0.06, 0.3, pick(r, PAL)); break
    case 'toy': if (r() < 0.5) ball(0.1 + r() * 0.05, pick(r, PAL), x, y + 0.14, z, { seg: 8 }); else put(0.2, 0.2, 0.2, pick(r, PAL)); break
    case 'pharm': put(0.12, 0.18, 0.08, pick(r, [PAL[6], PAL[3], PAL[1], PAL[6]])); break
    case 'beauty': cyl(0.035, 0.14 + r() * 0.06, pick(r, [PAL[5], PAL[6], lm('#d6a53a', { metalness: 0.6, roughness: 0.3 })]), x, y + 0.1, z, { seg: 8 }); break
    case 'duty': if (r() < 0.45) item('bottle', x, y, z, r, alongZ); else put(0.2, 0.18, 0.14, pick(r, [lm('#0f4a2a'), lm('#1c1c20'), lm('#7a1e2a')])); break
    default: put(0.2, 0.2, 0.15, pick(r, PAL))
  }
}
// carcass centred at (x,z); `faces` = array of +1/-1 (normal along the thin axis) that carry products
function shelf(x, z, len, depth, alongZ, kind, r, faces, h = 2.2, rows = 5) {
  const w = alongZ ? depth : len
  const d = alongZ ? len : depth
  box(w, h, d, 'charcoal', x, Y + h / 2, z, { cast: true, col: true })
  for (const f of faces) {
    for (let k = 0; k < rows; k++) {
      const y = Y + 0.3 + k * ((h - 0.4) / rows)
      const off = depth / 2 + 0.1
      if (alongZ) box(0.22, 0.04, len, 'oak', x + f * off, y, z)
      else box(len, 0.04, 0.22, 'oak', x, y, z + f * off)
      for (let s = -len / 2 + 0.25; s < len / 2 - 0.15; s += 0.28 + r() * 0.08) {
        if (r() < 0.07) continue
        if (alongZ) item(kind, x + f * off, y + 0.02, z + s, r, true)
        else item(kind, x + s, y + 0.02, z + f * off, r, false)
      }
    }
  }
}
function counter(x, z, len, depth, alongZ, m = 'oak') {
  const w = alongZ ? depth : len
  const d = alongZ ? len : depth
  box(w, 1.05, d, m, x, Y + 0.525, z, { cast: true, col: true })
  box(w + 0.08, 0.06, d + 0.08, 'black', x, Y + 1.08, z)
}

// ---- signage + decoration -----------------------------------------------------------------------------
function hangSign(scene, text, w, x, y, z, yaw, opts = {}) {
  const s = textSign(text, w, opts.h || 0.9, { size: 0.52, ...opts })
  placeSign(s, x, y, z, yaw, scene)
  if (yaw !== 0 && Math.abs(yaw) !== Math.PI) {
    box(0.04, RY - y - 0.3, 0.04, 'steel', x, (RY + y) / 2, z - w * 0.35)
    box(0.04, RY - y - 0.3, 0.04, 'steel', x, (RY + y) / 2, z + w * 0.35)
  } else {
    box(0.04, RY - y - 0.3, 0.04, 'steel', x - w * 0.35, (RY + y) / 2, z)
    box(0.04, RY - y - 0.3, 0.04, 'steel', x + w * 0.35, (RY + y) / 2, z)
  }
  return s
}
function candyArch(scene, x, z, yaw = 0) {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 16
  const g = c.getContext('2d')
  g.fillStyle = '#fff'
  g.fillRect(0, 0, 64, 16)
  g.fillStyle = '#d4202c'
  for (let i = 0; i < 4; i++) g.fillRect(i * 16, 0, 8, 16)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.repeat.set(26, 1)
  const pts = []
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * Math.PI
    pts.push(new Vector3(Math.cos(a) * 5.5, Math.sin(a) * 4.6, 0))
  }
  const m = new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 40, 0.24, 10, false), new MeshStandardMaterial({ map: tex, roughness: 0.35 }))
  m.position.set(x, Y, z)
  m.rotation.y = yaw
  scene.add(m)
}
function garland(a, b, sag = 0.6) {
  const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5)
  mid.y -= sag
  bins.flat.add(new Mesh(new TubeGeometry(new CatmullRomCurve3([a, mid, b]), 16, 0.09, 6, false), mat('xmasGreen')))
  const n = Math.max(2, Math.round(a.distanceTo(b) / 0.8))
  for (let i = 1; i < n; i++) {
    const t = i / n
    const p = new Vector3().lerpVectors(a, b, t)
    p.y -= sag * 4 * t * (1 - t)
    const bulb = new Mesh(new OctahedronGeometry(0.07, 0), mat(['xmasGold', 'starRed', 'starWhite'][i % 3]))
    bulb.position.copy(p)
    bins.flat.add(bulb)
  }
}
function hangingDecor(r) {
  const mats = ['star', 'starRed', 'starWhite']
  const g = new OctahedronGeometry(0.22, 0)
  for (let i = 0; i < 90; i++) {
    const x = (r() - 0.5) * 70
    const z = Z0 - 20 - r() * (-Z1 + Z0 - 50)
    const len = 1.5 + r() * 3.6
    const m = new Mesh(g, mat(mats[i % 3]))
    m.scale.set(1, 1, 0.35)
    m.position.set(x, RY - len, z)
    m.rotation.y = r() * 3
    bins.flat.add(m)
    box(0.012, len, 0.012, 'xmasGold', x, RY - len / 2, z)
  }
}
// Reusable canvas content ----------------------------------------------------------------------------------
const ADS = [
  ['Fly Candy Cane Air', 'Santa\'s favourite route · To the North Pole', '#b8141f'],
  ['ParisJet', 'Christmas in Paris from 299 coins', '#7a1620'],
  ['Saltmere Duty Free', 'Festive gift sets · now in store', '#0f4a2a'],
  ['Serenity Massage', 'Rest before your flight · Gate lounge level', '#2d6a6a'],
  ['Snowfall Air', 'Northern lights in Lapland', '#1d3d7a'],
]
function adSign(w, h) {
  let i = 0
  const s = canvasSign(w, h, (g, cw, ch) => {
    const a = ADS[i % ADS.length]
    const grad = g.createLinearGradient(0, 0, cw, ch)
    grad.addColorStop(0, a[2])
    grad.addColorStop(1, '#0a0e18')
    g.fillStyle = grad
    g.fillRect(0, 0, cw, ch)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `700 ${ch * 0.2}px ${SIGN_FONT}`
    g.fillText(a[0], cw / 2, ch * 0.4)
    g.font = `500 ${ch * 0.1}px ${SIGN_FONT}`
    g.fillStyle = '#ffe9c0'
    g.fillText(a[1], cw / 2, ch * 0.65)
  }, { pxPerM: 140 })
  s.userData.next = () => {
    i++
    s.userData.repaint()
  }
  return s
}
function screenOn(scene, ad, x, y, z, yaw, w = 1.8, h = 1.0) {
  box(w + 0.1, h + 0.1, 0.08, 'black', x, y, z, { parent: scene })
  const m = new Mesh(ad.geometry, ad.material)
  m.scale.set(w / ad.geometry.parameters.width, h / ad.geometry.parameters.height, 1)
  m.position.set(x + Math.sin(yaw) * 0.05, y, z + Math.cos(yaw) * 0.05)
  m.rotation.y = yaw
  scene.add(m)
}
function boardOn(scene, board, x, y, z, yaw, hang = true) {
  box(3.8, 2.2, 0.18, 'black', x, y, z, { parent: scene })
  for (const s of [1, -1]) {
    const m = new Mesh(board.geometry, board.material)
    m.position.set(x + Math.sin(yaw) * 0.1 * s, y, z + Math.cos(yaw) * 0.1 * s)
    m.rotation.y = yaw + (s < 0 ? Math.PI : 0)
    scene.add(m)
  }
  if (hang) {
    box(0.06, RY - y - 1.1, 0.06, 'steel', x - 1.5, (RY + y + 1.1) / 2, z, { parent: scene })
    box(0.06, RY - y - 1.1, 0.06, 'steel', x + 1.5, (RY + y + 1.1) / 2, z, { parent: scene })
  }
}

// ======================================================================================================
export function buildAirside(scene, ctx) {
  const r = mulberry32(8080)
  const updaters = []
  const pointLights = []
  const gates = []
  const ads = [adSign(3.2, 1.8), adSign(3.2, 1.8)]
  const board = makeBoardSign()

  // ---- floor, pillars, roof, walls ---------------------------------------------------------------
  const floors = [
    [-8, Z0, 8, -84], // entry corridor
    [-HALF, -84, HALF, Z1],
  ]
  for (const [a, za, b, zb] of floors) {
    slab('concrete', a, Y - 0.6, zb, b, Y, za, { cast: true })
    colBox(a, Y - 0.6, zb, b, Y, za)
    plane(b - a, za - zb, tiledMat('floor', b - a, za - zb, 3), (a + b) / 2, Y + 0.012, (za + zb) / 2)
  }
  // blue-grey carpet near the entry and at the gates
  plane(16, 18, tiledMat('carpetBlue', 16, 18, 2), 0, Y + 0.02, -75)
  plane(80, 52, tiledMat('carpetBlue', 80, 52, 2), 0, Y + 0.02, -240)
  // compass medallion
  const med = canvasSign(10, 10, (g, w, h) => {
    g.translate(w / 2, h / 2)
    g.fillStyle = 'rgba(150,120,80,0.0)'
    g.strokeStyle = '#8a6a44'
    g.lineWidth = w * 0.012
    g.beginPath()
    g.arc(0, 0, w * 0.46, 0, 7)
    g.stroke()
    g.beginPath()
    g.arc(0, 0, w * 0.38, 0, 7)
    g.stroke()
    for (let i = 0; i < 8; i++) {
      g.save()
      g.rotate((i * Math.PI) / 4)
      g.fillStyle = i % 2 ? '#c9a063' : '#7c5a34'
      g.beginPath()
      g.moveTo(0, -w * (i % 2 ? 0.26 : 0.44))
      g.lineTo(w * 0.04, 0)
      g.lineTo(-w * 0.04, 0)
      g.fill()
      g.restore()
    }
  }, { pxPerM: 60, emissive: false })
  medMesh(med)
  function medMesh(m) {
    m.rotation.x = -Math.PI / 2
    m.position.set(0, Y + 0.03, -110)
    scene.add(m)
  }
  // pillars to the ground
  for (let x = -36; x <= 36; x += 24) for (let z = -90; z <= Z1; z += 24) box(1.0, Y, 1.0, 'concrete', x, Y / 2, z, { col: true })
  // side glass walls + end wall with mullions
  for (const sx of [-HALF, HALF]) {
    const d = sx < 0 ? 1 : -1
    box(0.12, RY - Y - 1, -Z1 + -84, 'glass', sx, Y + 1 + (RY - Y - 1) / 2, (Z1 - 84) / 2)
    box(0.5, 1.0, -Z1 + -84, 'wall', sx, Y + 0.5, (Z1 - 84) / 2, { cast: true })
    for (let z = Z1; z <= -83.9; z += 5) box(0.2, RY - Y, 0.2, 'glassFrame', sx + d * 0.05, Y + (RY - Y) / 2, z, { cast: true })
    box(0.3, 0.3, -Z1 + -84, 'glassFrame', sx, RY - 0.15, (Z1 - 84) / 2, { cast: true })
  }
  box(HALF * 2, RY - Y - 1, 0.12, 'glass', 0, Y + 1 + (RY - Y - 1) / 2, Z1)
  box(HALF * 2, 1, 0.5, 'wall', 0, Y + 0.5, Z1, { cast: true })
  for (let x = -HALF; x <= HALF; x += 5) box(0.2, RY - Y, 0.2, 'glassFrame', x, Y + (RY - Y) / 2, Z1 + 0.1)
  colBox(-HALF - 0.3, Y, Z1 - 0.3, HALF + 0.3, RY + 2, Z1 + 0.3)
  // entry corridor walls (timber clad) and plaza start wall
  for (const s of [-1, 1]) {
    wall(s * 8, Z0, s * 8 + s * 0.4, -84, 8, 'wallWarm')
    box(0.1, 5, 17, 'slats', s * 7.78, Y + 3, -75)
    wall(s * 8, -84, s * HALF, -84.4, 8, 'wallWarm')
  }
  // roof: slat ceiling bands with skylight gaps + roof collider
  const roofSlats = tiledMat('slats', 80, 4.4, 2.6)
  for (let z = Z0 - 1; z > Z1 - 2; z -= 6) {
    ceil(roofSlats, 0, RY - 0.02, z - 2.2, 80, 4.4)
    box(80, 0.05, 1.5, 'glass', 0, RY + 0.4, z - 5.2)
    box(80, 0.08, 0.4, 'lightCool', 0, RY - 0.12, z - 5.2)
  }
  ceil(tiledMat('slats', 16, 17, 2.6), 0, RY - 0.02, -75, 16, 17)
  colBox(-HALF - 1, RY + 0.6, Z1 - 1, HALF + 1, RY + 1.2, Z0)
  // steel roof beams
  for (let z = -90; z > Z1; z -= 12) box(HALF * 2, 0.5, 0.3, 'steel', 0, RY - 0.3, z, { cast: true })

  // ---- corridor dressing --------------------------------------------------------------------------
  hangSign(scene, 'Gates 1 to 7, Shops and Restaurants', 8, 0, Y + 5.6, -69, Math.PI, { arrow: '^', h: 1.0 })
  wallPoster(scene, -7.7, Y + 3.2, -73, Math.PI / 2, 1, 3, 3.6)
  wallPoster(scene, 7.7, Y + 3.2, -73, -Math.PI / 2, 2, 3, 3.6)
  wallPoster(scene, -7.7, Y + 3.2, -80, Math.PI / 2, 3, 3, 3.6)
  wallPoster(scene, 7.7, Y + 3.2, -80, -Math.PI / 2, 0, 3, 3.6)
  for (const s of [-1, 1]) planter(s * 6, -71)
  candyArch(scene, 0, -83.5, 0)
  hangSign(scene, 'Gates 1 to 7', 4, 0, Y + 5.4, -83.5, 0, { arrow: '^' })
  hangSign(scene, 'Gates 1 to 7', 4, 0, Y + 5.4, -83.4, Math.PI, { arrow: '^' })
  for (let i = 0; i < 4; i++) garland(new Vector3(-7.7, Y + 5.2, -68 - i * 4), new Vector3(-7.7, Y + 5.2, -72 - i * 4), 0.6)

  // ---- plaza -------------------------------------------------------------------------------------------
  hangSign(scene, 'Gates 1 to 5, Lounges and Restaurant', 9, 0, Y + 6.2, -96, 0, { arrow: '>' , h: 1.1})
  hangSign(scene, 'Gates 1 to 7 and Shops', 7, 0, Y + 6.0, -126, Math.PI, { arrow: '^' })
  xmasTree(-8, -100, 6.2)
  xmasTree(8, -118, 6.2)
  for (const x of [-30, 30]) xmasTree(x, -129, 5.4)
  for (const [x, z] of [[-14, -90], [14, -90], [-14, -123], [14, -123], [-6, -108], [6, -112]]) planter(x, z)
  // tables
  const xs = [-26, -21, -16, -11]
  for (let zi = 0; zi < 8; zi++) {
    for (const sg of [-1, 1]) {
      xs.forEach((ax, xi) => {
        const x = sg * -ax
        const z = -94 - zi * 4.4
        if (Math.abs(x) < 5) return
        if ((xi + zi) % 3 === 0) roundTable(x, z)
        else woodTable(x, z, ctx, 4)
      })
    }
  }
  ctx.zones.push({ id: 'airside', name: 'Airside concourse', x0: -HALF, z0: Z1, x1: HALF, z1: Z0, zone: 'airside' })
  ctx.zones.push({ id: 'plaza', name: 'Plaza', x0: -HALF, z0: -130, x1: HALF, z1: -84, zone: 'airside' })
  ;[[-22, -100], [22, -100], [-22, -118], [22, -118]].forEach(([x, z], i) => {
    ctx.interactables.push({ id: `sit-plaza-${i}`, kind: 'sit', x, y: Y + 0.5, z, radius: 1.6, verb: 'Sit', object: 'Seat', seatYaw: x < 0 ? -Math.PI / 2 : Math.PI / 2 })
  })
  bin(-17, -126)
  bin(17, -126)
  fountain(-3.5, -128.5, 0, ctx)
  fountain(3.5, -128.5, 0, ctx)
  charger(-3, -90)
  charger(3, -90)

  // ---- shop unit builder --------------------------------------------------------------------------------
  // side: -1 west / +1 east; front = |x| of the open face; depth toward the glass wall.
  function unit(o) {
    const { id, name, side: s, z0, z1, front, depth, kind, accent, sign, items, staffLine, verb = 'Browse', shopKind = 'shop' } = o
    const zc = (z0 + z1) / 2
    const len = z1 - z0 // z0 is the more negative edge
    const X = (u) => s * (front + u)
    const xc = X(depth / 2)
    const yawFront = s < 0 ? Math.PI / 2 : -Math.PI / 2
    const rr = mulberry32(id.length * 977 + (z0 | 0))
    const accentMat = tiledMat('carpet', depth, -len, 2)
    accentMat.color.set(accent)
    plane(depth, -len, accentMat, xc, Y + 0.025, zc)
    wall(X(0), z0, X(depth), z0 + 0.3, 8, 'wall')
    wall(X(0), z1 - 0.3, X(depth), z1, 8, 'wall')
    // fascia + drop ceiling + lights
    slab('slats', Math.min(X(0), X(0.4)) - 0.0, Y + 4.4, z0, Math.max(X(0), X(0.4)), RY, z1, { cast: true })
    colBox(Math.min(X(0), X(0.4)), Y + 4.4, z0, Math.max(X(0), X(0.4)), RY, z1)
    slab('white', Math.min(X(0), X(depth)), Y + 4.4, z0, Math.max(X(0), X(depth)), Y + 4.5, z1)
    for (let u = 2; u < depth; u += 4) for (let v = z0 + 2.5; v < z1; v += 5) cyl(0.25, 0.04, 'light', X(u), Y + 4.37, v, { seg: 10 })
    const sg = textSign(sign || name, Math.min(len - 2, 9), 1.3, { size: 0.56, bg: '#14161b', fg: o.signFg || '#f8e7bf', border: o.signBorder || '#c9a063' })
    placeSign(sg, X(-0.22), Y + 5.6, zc, yawFront, scene)
    // contents ---------------------------------------------------------------------------------
    const wallKind = { books: 'books', tech: 'tech', duty: 'duty', toys: 'toy', beauty: 'beauty', pharm: 'pharm', fashion: 'cloth' }[kind]
    const cx = X(depth - 3.2) // counter position
    if (wallKind) {
      const along = depth - 1.6
      shelf(X(1 + along / 2), z0 + 0.8, along, 0.5, false, wallKind, rr, [1], 2.4, 5)
      shelf(X(1 + along / 2), z1 - 0.8, along, 0.5, false, wallKind, rr, [-1], 2.4, 5)
      if (kind === 'fashion') {
        for (const v of [-4, 4]) {
          for (let k = 0; k < 4; k++) {
            const x = X(4 + k * 3.2)
            cyl(0.02, 1.8, 'steelLight', x, Y + 0.9, zc + v - 1.2, { seg: 6 })
            cyl(0.02, 1.8, 'steelLight', x, Y + 0.9, zc + v + 1.2, { seg: 6 })
            box(0.03, 0.03, 2.4, 'steelLight', x, Y + 1.7, zc + v)
            for (let c = 0; c < 8; c++) box(0.05, 0.9, 0.22, pick(rr, PAL), x, Y + 1.15, zc + v - 1.0 + c * 0.28, { col: false })
            col(0.3, 0.9, 1.3, x, Y + 0.9, zc + v)
          }
        }
        for (let k = 0; k < 3; k++) {
          const mx = X(5 + k * 5)
          cyl(0.06, 1.5, 'white', mx, Y + 0.95, zc, { seg: 8 })
          box(0.38, 0.6, 0.2, pick(rr, PAL), mx, Y + 1.45, zc)
          ball(0.11, 'white', mx, Y + 1.88, zc, { seg: 8 })
          cyl(0.25, 0.05, 'black', mx, Y + 0.03, zc, { seg: 12 })
          col(0.25, 1, 0.25, mx, Y + 1, zc)
        }
      } else {
        for (const v of [-3.2, 3.2]) shelf(X(7), zc + v, 9, 0.7, false, wallKind, rr, [1, -1], 1.5, 3)
        if (kind === 'toys') {
          ball(0.8, lm('#a66b3a'), X(13), Y + 0.8, zc, { seg: 12 })
          ball(0.45, lm('#a66b3a'), X(13), Y + 1.8, zc, { seg: 12 })
          ball(0.18, lm('#a66b3a'), X(13.3), Y + 2.2, zc + 0.3, { seg: 8 })
          col(0.8, 1, 0.8, X(13), Y + 1, zc)
        }
        if (kind === 'pharm') {
          box(0.1, 1.2, 1.2, 'green', X(0.3), Y + 3.7, zc + 0, { parent: scene })
          box(1.2, 0.3, 0.1, 'green_led', X(0.3), Y + 3.7, zc, { parent: scene })
        }
      }
    }
    // counter + till + staff
    if (shopKind === 'shop') {
      counter(cx, zc, 5.5, 0.9, true)
      box(0.3, 0.25, 0.3, 'screen', cx, Y + 1.25, zc - 1.2)
      box(0.2, 0.05, 0.3, 'white', cx, Y + 1.14, zc + 0.9)
      ctx.npcs.push({ type: 'staff', x: X(depth - 2.0), z: zc, yaw: yawFront, uniform: o.uniform || 'navy', hat: true, role: 'shop', line: staffLine })
      ctx.interactables.push({ id: `shop-${id}`, kind: 'shop', shopId: id, x: cx + s * -1.4, y: Y + 1.3, z: zc, radius: 2.6, verb, object: name })
    }
    ctx.shops.push({ id, name, kind: shopKind, x: cx, y: Y, z: zc, items })
    ctx.zones.push({ id: `zone-${id}`, name, x0: Math.min(X(0), X(depth)), z0, x1: Math.max(X(0), X(depth)), z1, zone: 'airside' })
    return { X, zc, yawFront, rr, z0, z1, s, depth, len }
  }

  // ---- spine shops (8) -----------------------------------------------------------------------------------
  const SPINE = { front: 18, depth: 22 }
  const mk = (side, zStart, o) => unit({ ...SPINE, side, z0: zStart - 20, z1: zStart, ...o })
  // west: Serenity Massage, Page Turner, Gadget Hub, Toy Corner
  const massage = mk(-1, -130, { id: 'massage', name: 'Serenity Massage', kind: 'massage', accent: '#6b8f78', shopKind: 'service', verb: 'Book', uniform: 'green', staffLine: 'Welcome to Serenity. A 15-minute massage will have you ready for take-off.', items: [{ id: 'massage-15', name: '15 min massage', price: 150, desc: 'Neck and shoulder relief' }, { id: 'massage-30', name: '30 min massage', price: 260, desc: 'Full back and shoulders' }], signFg: '#e6f2e0', signBorder: '#9fd0a8' })
  mk(-1, -150, { id: 'books', name: 'Page Turner Books', kind: 'books', accent: '#3a4a66', staffLine: 'Looking for a good read for the flight?', items: [{ id: 'novel', name: 'Winter novel', price: 45, desc: 'A cosy mystery' }, { id: 'magazine', name: 'Travel magazine', price: 25, desc: 'Latest issue' }, { id: 'guide', name: 'City guide', price: 55, desc: 'Pocket guide' }] })
  mk(-1, -170, { id: 'tech', name: 'Gadget Hub', kind: 'tech', accent: '#22262e', staffLine: 'Chargers, headphones and more. Take a look!', uniform: 'blue', items: [{ id: 'headphones', name: 'Headphones', price: 220, desc: 'Noise cancelling' }, { id: 'charger', name: 'Power bank', price: 80, desc: 'Never run out of battery' }, { id: 'cable', name: 'USB cable', price: 30, desc: '2 m braided' }] })
  mk(-1, -190, { id: 'toys', name: 'Toy Corner', kind: 'toys', accent: '#8a5fb0', staffLine: 'Presents for little travellers!', uniform: 'red', items: [{ id: 'plush', name: 'Plush bear', price: 90, desc: 'Extra cuddly' }, { id: 'puzzle', name: 'Puzzle', price: 50, desc: '500 pieces' }, { id: 'plane', name: 'Toy plane', price: 65, desc: 'Candy Cane Air livery' }] })
  // east: Duty Free, Boutique, Beauty, Pharmacy
  mk(1, -130, { id: 'duty', name: 'Saltmere Duty Free', kind: 'duty', accent: '#245a40', staffLine: 'Festive gift sets are in the middle aisle.', items: [{ id: 'perfume', name: 'Perfume', price: 180, desc: '50 ml eau de parfum' }, { id: 'whisky', name: 'Whisky gift box', price: 240, desc: 'Highland single malt' }, { id: 'choc', name: 'Chocolate box', price: 70, desc: 'Assorted truffles' }], signFg: '#e9f3e2', signBorder: '#c9a063' })
  mk(1, -150, { id: 'fashion', name: 'Frost & Thread', kind: 'fashion', accent: '#b8a89a', uniform: 'white', staffLine: 'New winter collection just in.', items: [{ id: 'scarf', name: 'Wool scarf', price: 110, desc: 'Cosy and warm' }, { id: 'hat', name: 'Bobble hat', price: 75, desc: 'Festive red' }, { id: 'gloves', name: 'Gloves', price: 85, desc: 'Touchscreen friendly' }] })
  mk(1, -170, { id: 'beauty', name: 'Glow Beauty', kind: 'beauty', accent: '#c78aa8', uniform: 'white', staffLine: 'Try our new winter lip balm!', items: [{ id: 'lipbalm', name: 'Lip balm', price: 30, desc: 'Peppermint' }, { id: 'cream', name: 'Hand cream', price: 55, desc: 'Travel size' }, { id: 'perfume2', name: 'Body mist', price: 95, desc: 'Vanilla and cinnamon' }] })
  mk(1, -190, { id: 'pharm', name: 'Travel Pharmacy', kind: 'pharm', accent: '#7aa6a0', uniform: 'white', staffLine: 'Travel sickness tablets? Aisle two.', items: [{ id: 'tablets', name: 'Travel tablets', price: 40, desc: 'Motion sickness' }, { id: 'plasters', name: 'Plasters', price: 20, desc: 'Pack of 20' }, { id: 'sanitiser', name: 'Sanitiser', price: 25, desc: '100 ml' }] })

  // ---- massage parlour interior ------------------------------------------------------------------------------
  {
    const m = massage
    const X = m.X
    const zc = m.zc
    // reception desk at the front
    counter(X(3.2), zc - 6.3, 3.2, 0.8, true, 'woodDark')
    ctx.npcs.push({ type: 'staff', x: X(4.3), z: zc - 6.3, yaw: m.yawFront, uniform: 'green', hat: false, role: 'shop', line: 'Welcome to Serenity. Lie down on a bed and relax.' })
    ctx.interactables.push({ id: 'massage-book', kind: 'massage', x: X(1.9), y: Y + 1.3, z: zc - 6.3, radius: 2.4, verb: 'Book massage', object: 'Serenity Massage', cost: 150 })
    // slatted partitions + beds
    const bedZs = [zc - 1.5, zc + 4.2]
    bedZs.forEach((bz, i) => {
      const bx = X(11)
      box(2.3, 0.45, 0.9, 'woodDark', bx, Y + 0.3, bz, { cast: true, col: true })
      box(2.2, 0.16, 0.85, lm('#efe6d6', { roughness: 0.9 }), bx, Y + 0.62, bz)
      box(0.4, 0.16, 0.4, lm('#d9c9a8'), bx - 0.9 * m.s * -1, Y + 0.75, bz) // face cradle
      cyl(0.09, 0.8, lm('#f4ecde'), bx + m.s * 0.7, Y + 0.8, bz + 0.5, { seg: 10, rz: Math.PI / 2 }) // towel roll
      stool(X(8.6), bz - 1.0)
      ctx.interactables.push({ id: `massage-bed-${i + 1}`, kind: 'massage-bed', x: bx, y: Y + 0.75, z: bz, radius: 1.8, verb: 'Lie down', object: 'Massage bed', yaw: m.yawFront, bed: { x: bx, y: Y + 0.8, z: bz, yaw: m.yawFront } })
      for (let k = 0; k < 7; k++) box(0.05, 2.0, 0.08, 'oak', X(13.8), Y + 1.0, bz - 1.2 + k * 0.4)
    })
    for (let k = 0; k < 8; k++) box(0.05, 2.2, 0.08, 'oak', X(9.2), Y + 1.1, zc + 1.2 + k * 0.4 - 0.0 - 1.6)
    // bamboo + zen water + candles
    for (let k = 0; k < 9; k++) {
      const bx = X(18 + r() * 2.5)
      const bz = zc + (r() - 0.5) * 6
      cyl(0.04, 3.4, BAMBOO(), bx, Y + 1.7, bz, { seg: 6 })
    }
    box(1.4, 0.5, 1.4, 'black', X(18.5), Y + 0.25, zc + 7, { col: true })
    ball(0.5, lm('#9aa0a6', { roughness: 0.9 }), X(18.5), Y + 0.6, zc + 7, { seg: 8 })
    addEmitter('fountain', { x: X(18.5), y: Y + 0.6, z: zc + 7 })
    const flames = []
    for (const [u, v] of [[8.2, 1.6], [8.2, -4.5], [14.5, 1.2], [14.5, 7.4], [3, -3.0]]) {
      box(0.5, 0.5, 0.5, 'woodDark', X(u), Y + 0.25, zc + v, { col: true })
      cyl(0.06, 0.12, 'cream', X(u), Y + 0.56, zc + v, { seg: 8 })
      const f = new Mesh(new SphereGeometry(0.035, 6, 6), new MeshBasicMaterial({ color: new Color('#ffb347').multiplyScalar(2) }))
      f.scale.y = 1.8
      f.position.set(X(u), Y + 0.68, zc + v)
      scene.add(f)
      flames.push(f)
    }
    for (const [u, v] of [[8.2, 1.6], [14.5, 4]]) {
      const pl = new PointLight('#ffb36b', 5, 9, 2)
      pl.position.set(X(u), Y + 1.2, zc + v)
      scene.add(pl)
      pointLights.push(pl)
    }
    updaters.push((dt, t) => {
      flames.forEach((f, i) => (f.scale.y = 1.6 + Math.sin(t * 9 + i * 2) * 0.3 + Math.sin(t * 17 + i) * 0.15))
      pointLights.forEach((pl, i) => (pl.intensity = 4.6 + Math.sin(t * 8 + i) * 0.6 + Math.sin(t * 13 + i * 3) * 0.3))
    })
    // soft treatment-room lights
    for (const v of [-6, 0, 6]) box(2.6, 0.04, 0.2, glowM('#ffd9a0'), X(11), Y + 4.34, zc + v)
  }

  // ---- plaza restaurants (open toward the plaza) -----------------------------------------------------------------
  const PL = { front: 30, depth: 10 }
  const food = (side, zStart, o) => unit({ ...PL, side, z0: zStart - 18, z1: zStart, shopKind: 'food', verb: 'Order', ...o })
  const cafe = food(-1, -90, { id: 'cafe', name: 'Saltmere Coffee', kind: 'cafe', accent: '#7b5a3a', staffLine: 'What can I get you? Our hot chocolate is a favourite.', items: [{ id: 'coffee', name: 'Latte', price: 35, desc: 'Fresh espresso and steamed milk' }, { id: 'cocoa', name: 'Hot chocolate', price: 40, desc: 'With marshmallows' }, { id: 'croissant', name: 'Croissant', price: 30, desc: 'Buttery and warm' }, { id: 'sandwich', name: 'Sandwich', price: 60, desc: 'Chicken and avocado' }] })
  const sushi = food(-1, -108, { id: 'sushi', name: 'Sakura Sushi', kind: 'sushi', accent: '#3a2a2a', staffLine: 'Fresh sushi! Take a plate from the belt or order a box.', items: [{ id: 'sushibox', name: 'Sushi box', price: 110, desc: '12 pieces' }, { id: 'ramen', name: 'Noodle bowl', price: 90, desc: 'Miso broth' }, { id: 'tea', name: 'Green tea', price: 25, desc: 'Hot' }] })
  const bar = food(1, -90, { id: 'bar', name: 'The Skyline Bar', kind: 'bar', accent: '#2a2430', uniform: 'red', staffLine: 'Cheers! Soft drinks, mocktails and festive punch.', items: [{ id: 'mocktail', name: 'Mocktail', price: 55, desc: 'Berry and mint' }, { id: 'punch', name: 'Festive punch', price: 45, desc: 'Alcohol free' }, { id: 'soda', name: 'Soft drink', price: 28, desc: 'Ice cold' }] })
  const pizza = food(1, -108, { id: 'pizza', name: 'Forno Pizza & Burgers', kind: 'pizza', accent: '#5a3a2a', uniform: 'red', staffLine: 'Hot out of the oven!', items: [{ id: 'pizza', name: 'Margherita pizza', price: 95, desc: 'Wood-fired' }, { id: 'burger', name: 'Cheeseburger', price: 85, desc: 'With fries' }, { id: 'fries', name: 'Fries', price: 35, desc: 'Crispy' }] })
  for (const [u, name] of [[cafe, 'cafe'], [sushi, 'sushi'], [bar, 'bar'], [pizza, 'pizza']]) {
    const X = u.X
    const zc = u.zc
    // service counter 3 m in, with back bar + staff
    counter(X(3.4), zc, 12, 1.0, true, name === 'bar' ? 'woodDark' : 'oak')
    box(0.9, 0.9, 12, 'offwhite', X(7.0), Y + 0.45, zc, { col: true })
    box(0.6, 2.4, 12, 'charcoal', X(9.6), Y + 1.2, zc, { col: true })
    for (let k = 0; k < 5; k++) box(0.3, 0.04, 11.4, 'oak', X(9.0), Y + 0.9 + k * 0.38, zc)
    for (let k = 0; k < 40; k++) {
      const row = Math.floor(k / 8)
      const z = zc - 5.2 + (k % 8) * 1.4 + r() * 0.3
      if (name === 'bar') cyl(0.05, 0.3, pick(r, [lm('#9a5a1a', { roughness: 0.2 }), lm('#1c6b3a', { roughness: 0.2 }), lm('#d8e8f0')]), X(9.0), Y + 1.07 + row * 0.38, z, { seg: 8 })
      else cyl(0.06, 0.1, 'white', X(9.0), Y + 0.98 + row * 0.38, z, { seg: 8 })
    }
    // menu boards
    for (let k = 0; k < 3; k++) {
      const items = { cafe: ['Coffee', 'Pastries', 'Cakes'], sushi: ['Nigiri', 'Rolls', 'Noodles'], bar: ['Mocktails', 'Punch', 'Soft drinks'], pizza: ['Pizza', 'Burgers', 'Sides'] }[name]
      const sg = canvasSign(2.0, 1.1, (g, w, h) => {
        g.fillStyle = '#16181c'
        roundRect(g, 0, 0, w, h, 14)
        g.fill()
        g.strokeStyle = '#c9a063'
        g.lineWidth = 3
        roundRect(g, 5, 5, w - 10, h - 10, 12)
        g.stroke()
        g.fillStyle = '#fff'
        g.textAlign = 'center'
        g.font = `700 ${h * 0.2}px ${SIGN_FONT}`
        g.fillText(items[k], w / 2, h * 0.3)
        g.font = `500 ${h * 0.11}px ${SIGN_FONT}`
        g.fillStyle = '#d9d9d9'
        ;['Fresh daily', 'Seasonal special', 'Ask our team'].forEach((t, i) => g.fillText(t, w / 2, h * (0.5 + i * 0.16)))
      }, { pxPerM: 110 })
      placeSign(sg, X(9.25), Y + 3.3, zc - 4 + k * 4, u.yawFront, scene)
    }
    // appliances / props per kind
    if (name === 'cafe') {
      box(1.0, 0.55, 0.6, 'steel', X(6.9), Y + 1.2, zc - 2, { cast: true })
      box(0.5, 0.4, 0.4, 'red', X(6.9), Y + 1.65, zc - 2)
      box(1.6, 0.5, 4, 'glass', X(3.4), Y + 1.4, zc + 2.5) // pastry case
      for (let k = 0; k < 6; k++) ball(0.12, pick(r, [lm('#d99a4a'), lm('#7a4a2a'), lm('#f0d9a8')]), X(3.4), Y + 1.18, zc + 0.8 + k * 0.55, { seg: 8 })
      addEmitter('cafe', { x: X(6), y: Y + 1.4, z: zc })
      u.steamAt = [X(6.9), Y + 1.95, zc - 2]
    } else if (name === 'sushi') {
      box(0.8, 0.06, 12, lm('#2a2a2e'), X(3.4), Y + 1.14, zc)
      for (let k = 0; k < 22; k++) {
        cyl(0.11, 0.025, pick(r, [PAL[6], PAL[0], PAL[2], PAL[3]]), X(3.4), Y + 1.18, zc - 5.6 + k * 0.52, { seg: 12 })
        box(0.14, 0.05, 0.08, pick(r, [lm('#f4a98a'), lm('#f4f4f2'), lm('#e87a2a')]), X(3.4), Y + 1.22, zc - 5.6 + k * 0.52)
      }
      for (let k = 0; k < 7; k++) stool(X(2.2), zc - 5 + k * 1.6)
      addEmitter('conveyor', { x: X(3.4), y: Y + 1.2, z: zc })
    } else if (name === 'bar') {
      for (let k = 0; k < 7; k++) stool(X(2.1), zc - 5 + k * 1.7)
    } else {
      box(2.2, 1.7, 2.4, lm('#9a4a2a', { roughness: 0.9 }), X(6.7), Y + 1.4, zc + 3, { col: true })
      box(1.2, 0.8, 0.1, 'black', X(5.55), Y + 1.4, zc + 3)
      box(1.0, 0.5, 0.05, glowM('#ff7a2a'), X(5.5), Y + 1.4, zc + 3)
      for (let k = 0; k < 6; k++) stool(X(2.1), zc - 5 + k * 1.9)
    }
    ctx.npcs.push({ type: 'staff', x: X(5), z: zc + (name === 'cafe' ? 1 : -2), yaw: u.yawFront, uniform: name === 'sushi' ? 'white' : name === 'cafe' ? 'brown' : 'red', hat: name !== 'sushi', role: 'food', line: ctx.shops.find((s) => s.id === name) ? '' : '' })
    const s = ctx.shops.find((q) => q.id === name)
    ctx.npcs[ctx.npcs.length - 1].line = { cafe: 'Fresh coffee coming up!', sushi: 'Irasshaimase! Welcome!', bar: 'Cheers! What can I get you?', pizza: 'Pizza will be ready in a minute!' }[name]
    ctx.interactables.push({ id: `shop-${name}`, kind: 'shop', shopId: name, x: X(1.4), y: Y + 1.3, z: zc, radius: 2.6, verb: 'Order', object: s.name })
    s.x = X(3.4)
    s.z = zc
  }

  // ---- gate lounges -------------------------------------------------------------------------------------------------
  const GATES = [
    { n: 1, side: -1, z: -224, jet: true },
    { n: 2, side: -1, z: -237, jet: false },
    { n: 3, side: -1, z: -250, jet: true },
    { n: 4, side: -1, z: -262, jet: false },
    { n: 5, side: 1, z: -228, jet: true },
    { n: 6, side: 1, z: -242, jet: false },
    { n: 7, side: 1, z: -256, jet: true },
  ]
  hangSign(scene, 'Gates 1 to 4', 5, -26, Y + 6.2, -212, Math.PI, { arrow: '<' })
  hangSign(scene, 'Gates 5 to 7', 5, 26, Y + 6.2, -212, Math.PI, { arrow: '>' })
  hangSign(scene, 'Gates 1 to 7', 6, 0, Y + 6.4, -206, 0, { arrow: '^' })
  candyArch(scene, 0, -205, 0)
  const jets = []
  const apron = tiledMat('asphalt', 200, 200, 6)
  for (const s of [-1, 1]) {
    plane(110, 190, apron, s * 95, 0.03, -170)
    box(0.3, 0.02, 190, 'yellow', s * 44, 0.05, -170)
  }
  GATES.forEach((g) => {
    const s = g.side
    const gx = s * HALF
    const wy = Y
    // door (glass slider) with collider, jet bridge tunnel
    const door = new Group()
    door.position.set(gx, wy, g.z)
    const pane = new Mesh(new BoxGeometry(0.08, 3.6, 3.8), mat('glassTint'))
    pane.position.y = 1.8
    const frame = new Mesh(new BoxGeometry(0.14, 3.7, 0.12), mat('steelLight'))
    frame.position.set(0, 1.85, 1.9)
    door.add(pane, frame)
    scene.add(door)
    let doorCol = addFixed(RAPIER.ColliderDesc.cuboid(0.3, 2, 2), { x: gx, y: wy + 2, z: g.z })
    const bx0 = Math.min(gx, gx + s * 18)
    const bx1 = Math.max(gx, gx + s * 18)
    slab('offwhite', bx0, wy - 0.6, g.z - 2.2, bx1, wy, g.z + 2.2, { cast: true })
    colBox(bx0, wy - 0.6, g.z - 2.2, bx1, wy, g.z + 2.2)
    for (const dz of [-2.2, 2.2]) {
      slab('wall', bx0, wy, g.z + dz - 0.1, bx1, wy + 4.2, g.z + dz + 0.1, { cast: true })
      colBox(bx0, wy, g.z + dz - 0.1, bx1, wy + 4.2, g.z + dz + 0.1)
    }
    slab('wall', bx0, wy + 4.2, g.z - 2.2, bx1, wy + 4.5, g.z + 2.2)
    colBox(gx + s * 17.6, wy, g.z - 2.2, gx + s * 18, wy + 4.5, g.z + 2.2)
    box(0.4, 0.4, 0.4, 'steel', gx + s * 12, wy / 2 - 0.3, g.z, { col: false })
    cyl(0.4, wy - 0.6, 'steel', gx + s * 12, (wy - 0.6) / 2, g.z, { seg: 8 })
    const rubber = box(0.3, 3.6, 4.4, 'black', gx + s * 18.1, wy + 1.8, g.z, { cast: true })
    for (let k = 0; k < 4; k++) box(4.2, 0.1, 0.1, 'light', gx + s * (3 + k * 4), wy + 4.0, g.z)
    const gate = { n: g.n, x: gx - s * 5, z: g.z, doorMesh: door, open: false, progress: 0, doorCol, setOpen(v) { this.open = !!v } }
    gates.push(gate)
    gate._remove = () => doorCol && world.removeCollider(doorCol, true)
    gate._add = () => (doorCol = addFixed(RAPIER.ColliderDesc.cuboid(0.3, 2, 2), { x: gx, y: wy + 2, z: g.z }))
    gate._col = () => doorCol
    addEmitter('doors', { x: gx, y: wy + 2, z: g.z })
    // gate desk + signs + board
    const dxp = s * (HALF - 14)
    box(1.2, 1.05, 4, 'oak', dxp, Y + 0.525, g.z - 6, { cast: true, col: true })
    box(1.3, 0.06, 4.1, 'black', dxp, Y + 1.08, g.z - 6)
    box(0.3, 0.3, 0.45, 'screen', dxp, Y + 1.3, g.z - 5)
    hangSign(scene, `Gate ${g.n}`, 2.6, dxp - s * 0.3, Y + 4.6, g.z - 6, s < 0 ? Math.PI / 2 : -Math.PI / 2, { size: 0.7, bg: '#d4a017', fg: '#14151a', h: 1.1 })
    boardOn(scene, board, s * (HALF - 20), Y + 5.2, g.z - 7, s < 0 ? Math.PI / 2 : -Math.PI / 2)
    ctx.npcs.push({ type: 'staff', x: dxp + s * 1.2, z: g.z - 6, yaw: s < 0 ? -Math.PI / 2 : Math.PI / 2, uniform: 'navy', hat: true, role: 'gate', line: g.n === 1 ? 'Gate 1: boarding for the North Pole will begin soon.' : `Gate ${g.n}: no flight boarding yet.` })
    ctx.interactables.push({ id: `gate-${g.n}`, kind: 'gate', gate: g.n, x: dxp - s * 1.2, y: Y + 1.3, z: g.z - 6, radius: 3.0, verb: 'Check gate', object: `Gate ${g.n}` })
    // seating rows facing the glass, between gates
    for (const rowX of [s * (HALF - 5), s * (HALF - 8)]) {
      const sz = g.z + 6
      box(0.7, 0.12, 7.6, 'steel', rowX, Y + 0.3, sz, { col: true })
      for (let k = 0; k < 4; k++) {
        const z = sz - 2.8 + k * 1.9
        box(0.55, 0.12, 0.6, lm('#2c3b5e'), rowX, Y + 0.5, z)
        box(0.1, 0.5, 0.6, lm('#2c3b5e'), rowX - s * 0.28 * -1 * -1 * 0 + (rowX === s * (HALF - 5) ? s * 0.28 : s * 0.28), Y + 0.8, z)
      }
      ctx.interactables.push({ id: `sit-g${g.n}-${rowX}`, kind: 'sit', x: rowX - s * 0.4, y: Y + 0.5, z: sz, radius: 2.0, verb: 'Sit', object: 'Seat', seatYaw: s < 0 ? -Math.PI / 2 : Math.PI / 2 })
    }
    charger(s * (HALF - 11), g.z + 6)
    ctx.zones.push({ id: `gate-${g.n}`, name: `Gate ${g.n}`, x0: Math.min(gx, gx + s * 18), z0: g.z - 8, x1: Math.max(gx, gx + s * 18), z1: g.z + 12, zone: 'airside' })
    if (g.jet) jets.push(buildJet(scene, s, g.z, ['#c8202b', '#1d3d7a', '#e9a31a', '#2f9e5a'][jets.length % 4], r))
  })

  // ---- gate-zone amenities: kids play, quiet room, toilets, water, bins --------------------------------------------------
  {
    // kids play area (soft play) east of centre
    const px = 12
    const pz = -236
    box(10, 0.3, 10, lm('#59b36a'), px, Y + 0.15, pz)
    box(10.4, 0.5, 0.2, 'yellow', px, Y + 0.45, pz - 5.1, { col: true })
    box(10.4, 0.5, 0.2, 'yellow', px, Y + 0.45, pz + 5.1, { col: true })
    box(0.2, 0.5, 10.4, 'yellow', px - 5.1, Y + 0.45, pz, { col: true })
    box(0.2, 0.5, 10.4, 'yellow', px + 5.1, Y + 0.45, pz, { col: true })
    for (let i = 0; i < 7; i++) {
      const bm = PAL[i % PAL.length]
      box(1.2, 1 + (i % 3) * 0.5, 1.2, bm, px - 3.5 + (i % 4) * 2.2, Y + 0.3 + (1 + (i % 3) * 0.5) / 2, pz - 2.5 + Math.floor(i / 4) * 3.5, { col: true, yaw: i })
    }
    box(2, 0.1, 3.6, 'red', px + 3, Y + 1.6, pz + 3, { rx: 0.5 }) // slide
    box(1.4, 1.4, 1.4, 'blue', px + 3, Y + 1.0, pz + 1.0, { col: true })
    hangSign(scene, 'Kids play area', 4, px, Y + 4.4, pz - 5, Math.PI, { bg: '#2f9e5a' })
    // quiet room (north-west) and toilets (north-east)
    const rooms = [{ id: 'quiet', name: 'Quiet room', x: -15, m: lm('#7a8fa8') }, { id: 'wc', name: 'Toilets', x: 15, m: lm('#8aa8a0') }]
    for (const rm of rooms) {
      const x0 = rm.x - 5
      const x1 = rm.x + 5
      const zb = Z1
      const zf = Z1 + 10
      wall(x0, zb, x0 + 0.3, zf, 4.4, 'wall')
      wall(x1 - 0.3, zb, x1, zf, 4.4, 'wall')
      wall(x0, zf - 0.3, rm.x - 1.8, zf, 4.4, 'wall')
      wall(rm.x + 1.8, zf - 0.3, x1, zf, 4.4, 'wall')
      slab('white', x0, Y + 4.4, zb, x1, Y + 4.5, zf)
      plane(10, 10, rm.m, rm.x, Y + 0.03, (zb + zf) / 2)
      for (let k = 0; k < 3; k++) box(0.08, 0.04, 9.2, 'light', x0 + 2 + k * 3, Y + 4.36, (zb + zf) / 2)
      const sg = textSign(rm.name, 3.0, 0.8, { size: 0.6 })
      placeSign(sg, rm.x, Y + 4.0, zf + 0.05, 0, scene)
    }
    // quiet room: benches + plant + dim candles
    box(0.8, 0.45, 6, 'woodDark', -15, Y + 0.25, Z1 + 3, { col: true })
    box(0.8, 0.12, 6, lm('#8fa2c0'), -15, Y + 0.5, Z1 + 3)
    planter(-19.5, Z1 + 2)
    // toilets: stalls + basins
    for (let k = 0; k < 4; k++) {
      box(0.1, 2.0, 2.0, 'offwhite', 11 + k * 2, Y + 1, Z1 + 2.2, { col: true })
      box(0.5, 0.4, 0.7, 'white', 11.5 + k * 2, Y + 0.25, Z1 + 1.2)
    }
    for (let k = 0; k < 3; k++) {
      box(0.6, 0.12, 0.45, 'white', 12 + k * 1.8, Y + 0.95, Z1 + 9.2, { col: false })
      box(0.05, 0.35, 0.05, 'steelLight', 12 + k * 1.8, Y + 1.15, Z1 + 9.45)
    }
    box(6, 1.2, 0.04, 'glassTint', 15, Y + 1.7, Z1 + 9.7)
    fountain(-8, Z1 + 1, 0, ctx)
    fountain(8, Z1 + 1, 0, ctx)
    ctx.zones.push({ id: 'quiet', name: 'Quiet room', x0: -20, z0: Z1, x1: -10, z1: Z1 + 10, zone: 'airside' })
    ctx.zones.push({ id: 'wc', name: 'Toilets', x0: 10, z0: Z1, x1: 20, z1: Z1 + 10, zone: 'airside' })
    for (const [x, z] of [[-6, -216], [6, -216], [-30, -246], [30, -246]]) bin(x, z)
    for (const [x, z] of [[-6, -222], [-6, -246]]) planter(x, z)
    xmasTree(0, -232, 6.6)
  }

  // ---- decor: lamps, ads, boards, posters ----------------------------------------------------------------------------------
  const amber = glowM('#ffb347', 1.4)
  for (let z = -90; z > Z1 + 2; z -= 7) {
    for (let x = -36; x <= 36; x += 8) {
      if ((z < -130 && z > -210) && Math.abs(x) > 17) continue
      box(0.01, 2.2, 0.01, 'black', x, RY - 1.1, z)
      cyl(0.32, 0.34, amber, x, RY - 2.4, z, { seg: 10, rTop: 0.05 })
    }
  }
  hangingDecor(r)
  boardOn(scene, board, -12, Y + 5.6, -96, 0)
  boardOn(scene, board, 12, Y + 5.6, -96, 0)
  boardOn(scene, board, 0, Y + 5.6, -140, 0)
  boardOn(scene, board, 0, Y + 5.6, -178, Math.PI)
  screenOn(scene, ads[0], -17.8, Y + 2.8, -135, Math.PI / 2, 3.2, 1.8)
  screenOn(scene, ads[1], 17.8, Y + 2.8, -135, -Math.PI / 2, 3.2, 1.8)
  // poster frames on the spine fascia gaps (between shops, spine side)
  const pz = [-130.2, -150.2, -170.2, -190.2]
  pz.forEach((z, i) => {
    for (const s of [-1, 1]) wallPoster(scene, s * 18.2, Y + 2.7, z, s < 0 ? Math.PI / 2 : -Math.PI / 2, i + (s > 0 ? 2 : 0), 1.6, 2.2)
  })
  for (const z of [-96, -132, -176]) {
    wreath(-39.6, Y + 5, z, Math.PI / 2)
    wreath(39.6, Y + 5, z, Math.PI / 2)
  }
  for (let z = -90; z > -200; z -= 6) {
    garland(new Vector3(-17.6, Y + 5.4, z), new Vector3(-17.6, Y + 5.4, z - 6), 0.7)
    garland(new Vector3(17.6, Y + 5.4, z), new Vector3(17.6, Y + 5.4, z - 6), 0.7)
  }
  // benches along the spine centre-sides
  for (let z = -146; z > -200; z -= 20) {
    for (const x of [-12, 12]) {
      box(0.6, 0.1, 2.4, 'oak', x, Y + 0.5, z, { col: true })
      box(0.12, 0.5, 2.4, 'oak', x + (x < 0 ? -0.25 : 0.25), Y + 0.78, z)
      ctx.interactables.push({ id: `sit-spine-${x}-${z}`, kind: 'sit', x, y: Y + 0.5, z, radius: 1.8, verb: 'Sit', object: 'Bench', seatYaw: x < 0 ? Math.PI / 2 : -Math.PI / 2 })
    }
  }
  // luggage trolleys near the entry
  for (let i = 0; i < 6; i++) {
    box(0.55, 0.04, 0.85, 'steelLight', -5.5, Y + 0.25, -86 - i * 0.7)
    box(0.03, 0.65, 0.85, 'steelLight', -5.78, Y + 0.58, -86 - i * 0.7)
    box(0.03, 0.65, 0.85, 'steelLight', -5.22, Y + 0.58, -86 - i * 0.7)
  }

  // ---- passengers (walkers) ------------------------------------------------------------------------------------------------------
  const walkA = [[-3, -90], [-3, -128], [-4, -200], [-3, -215], [-4, -200], [-3, -128]]
  const walkB = [[4, -215], [3, -170], [4, -130], [3, -95], [4, -130], [3, -170]]
  const walkC = [[0, -72], [-2, -100], [2, -118], [-3, -140], [2, -118], [-2, -100]]
  const unis = ['red', 'blue', 'green', 'brown', 'white']
  ;[walkA, walkB, walkC, walkA.slice().reverse(), walkB.slice().reverse()].forEach((w, i) => ctx.npcs.push({ type: 'passenger', x: w[0][0], z: w[0][1], yaw: Math.PI, uniform: unis[i % 5], hat: i % 2 === 0, walk: w, y: Y, line: 'Happy holidays! Which gate are you heading to?', role: 'passenger' }))
  for (const [x, z] of [[-24, -98], [-18, -119], [22, -96], [16, -121]]) ctx.npcs.push({ type: 'passenger', x, z, yaw: 0, uniform: pick(r, unis), hat: false, role: 'sitter', line: 'Mmm, this coffee is lovely.', y: Y })

  // ---- steam + animation -----------------------------------------------------------------------------------------------------------
  const steam = []
  const steamMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, depthWrite: false })
  const steamGeo = new SphereGeometry(0.06, 6, 6)
  for (const u of [cafe]) {
    if (!u.steamAt) continue
    for (let i = 0; i < 6; i++) {
      const m = new Mesh(steamGeo, steamMat)
      scene.add(m)
      steam.push({ m, base: u.steamAt, off: i / 6 })
    }
  }
  updaters.push((dt, t) => {
    for (const s of steam) {
      const k = (t * 0.5 + s.off) % 1
      s.m.position.set(s.base[0] + Math.sin(k * 6 + s.off * 9) * 0.05, s.base[1] + k * 0.6, s.base[2])
      s.m.scale.setScalar(0.6 + k * 1.8)
    }
  })
  let boardT = 0
  let adT = 0
  const doorSpeed = 1.5
  function update(dt, t, player) {
    boardT += dt
    if (boardT > 3) {
      boardT = 0
      board.userData.tickBoard?.()
    }
    adT += dt
    if (adT > 3.5) {
      adT = 0
      for (const a of ads) a.userData.next()
    }
    for (const u of updaters) u(dt, t)
    for (const j of jets) j.update(dt, t)
    for (const g of gates) {
      const target = g.open ? 1 : 0
      if (g.progress !== target) {
        const prev = g.progress
        g.progress += Math.sign(target - g.progress) * Math.min(Math.abs(target - g.progress), dt * doorSpeed)
        g.doorMesh.position.z = g.z + g.progress * 3.9
        if (prev === 0 && target === 1) {
          playSfx('door-open', { x: g.doorMesh.position.x, y: Y + 2, z: g.z })
          if (g._col()) world.removeCollider(g._col(), true), (g.doorCol = null)
        }
        if (prev === 1 && target === 0) {
          playSfx('door-close', { x: g.doorMesh.position.x, y: Y + 2, z: g.z })
        }
        if (g.progress === 0 && target === 0 && !g.doorCol) g.doorCol = g._add()
      }
    }
  }
  // fix: gate collider tracking uses g.doorCol
  gates.forEach((g) => {
    g._col = () => g.doorCol
    g._add = () => (g.doorCol = addFixed(RAPIER.ColliderDesc.cuboid(0.3, 2, 2), { x: g.doorMesh.position.x, y: Y + 2, z: g.z }))
  })
  return { update, gates, bounds: AIRSIDE_BOUNDS }
}

// ---- airliner (baked into a handful of draw calls) + apron vehicles -----------------------------------------------------------
function buildJet(scene, side, gateZ, livery, r) {
  const g = new Group()
  const white = lm('#f2f4f7', { roughness: 0.35 })
  const liv = lm(livery, { roughness: 0.4 })
  const dark = lm('#1a1d22', { roughness: 0.5 })
  const grey = lm('#7a828c', { roughness: 0.5, metalness: 0.5 })
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const me = new Mesh(geo, m)
    me.position.set(x, y, z)
    me.rotation.set(rx, ry, rz)
    g.add(me)
    return me
  }
  const R = 2.6
  const L = 36
  const cy = 6.3
  // fuselage along local +X (nose at +X)
  add(new CylinderGeometry(R, R, L, 20), white, 0, cy, 0, 0, 0, Math.PI / 2)
  add(new SphereGeometry(R, 20, 14), white, L / 2, cy, 0).scale.set(1.5, 1, 1)
  add(new CylinderGeometry(R, 0.6, 12, 20), white, -L / 2 - 4, cy + 0.5, 0, 0, 0, Math.PI / 2)
  add(new CylinderGeometry(R + 0.02, R + 0.02, 18, 20, 1, true, 0, 1.2), liv, 4, cy, 0, 0, 0, Math.PI / 2)
  add(new BoxGeometry(L - 4, 0.25, R * 2.05), liv, -2, cy - 1.15, 0)
  // windows both sides
  for (const sd of [-1, 1]) for (let i = 0; i < 24; i++) add(new BoxGeometry(0.35, 0.4, 0.06), dark, 12 - i * 1.15, cy + 0.6, sd * (R - 0.03))
  add(new BoxGeometry(2.2, 0.8, 0.1), dark, L / 2 + 1.5, cy + 0.6, 0, 0, 0, 0).scale.set(1, 1, 5)
  // wings
  for (const sd of [-1, 1]) {
    add(new BoxGeometry(6, 0.3, 12), grey, -3, cy - 0.8, sd * 7.5, 0, sd * 0.0, 0).rotation.y = sd * 0.5
    const wing = g.children[g.children.length - 1]
    wing.position.x = -4 - 3 * 0.9
    wing.position.z = sd * 7.4
    // engines
    add(new CylinderGeometry(0.95, 0.95, 3.6, 14), grey, -1, cy - 2.2, sd * 6.5, 0, 0, Math.PI / 2)
    add(new CylinderGeometry(0.7, 0.7, 0.1, 14), dark, 0.9, cy - 2.2, sd * 6.5, 0, 0, Math.PI / 2)
    add(new BoxGeometry(2, 0.2, 2.5), white, -L / 2 - 6, cy + 1.2, sd * 2.2) // tailplane
  }
  add(new BoxGeometry(5, 5.5, 0.3), liv, -L / 2 - 2.5, cy + 4.2, 0, 0, 0, 0.3)
  add(new BoxGeometry(2, 1.0, 0.31), white, -L / 2 - 1.5, cy + 7.1, 0)
  // landing gear
  for (const [x, z] of [[8, 0], [-3, 1.6], [-3, -1.6]]) {
    add(new CylinderGeometry(0.1, 0.1, 2.6, 6), grey, x, 2.5, z)
    add(new CylinderGeometry(0.55, 0.55, 0.4, 12), dark, x, 0.55, z + (z ? 0.0 : 0.25), Math.PI / 2, 0, 0)
  }
  const baked = bake(g, true)
  const root = new Group()
  root.add(baked)
  // beacon lights
  const bm = new MeshBasicMaterial({ color: new Color('#ff2020').multiplyScalar(2) })
  const b1 = new Mesh(new SphereGeometry(0.2, 6, 6), bm)
  b1.position.set(-L / 2 - 2.5, cy + 7.8, 0)
  const b2 = new Mesh(new SphereGeometry(0.2, 6, 6), bm)
  b2.position.set(0, cy + R, 0)
  root.add(b1, b2)
  // nose toward the terminal: local +X must point toward the building
  const noseX = side * (HALF + 19)
  root.position.set(side * (HALF + 20 + L / 2 + 0), 0, gateZ + 2.2)
  root.rotation.y = side < 0 ? 0 : Math.PI
  scene.add(root)
  return {
    update(dt, t) {
      const on = Math.sin(t * 6 + gateZ) > 0.6
      b1.visible = b2.visible = on
    },
  }
}
