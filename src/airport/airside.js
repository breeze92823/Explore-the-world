import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  Quaternion,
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
import { ball, bevelBox, bins, box, canvasSign, col, colBox, cyl, disc, mat, plane, placeSign, roundRect, slab, textSign, tiledMat, SIGN_FONT } from './kit.js'
import { AIRLINES, makeBoardSign, xmasTree, wreath } from './checkin.js'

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

// ---- perf helpers: sign atlas, instanced board faces, vertex-colour merge ------------------------------------
let signQueue = []
let boardFaces = []
let jetStatic = null
const S = (sign, x, y, z, yaw) => signQueue.push({ sign, x, y, z, yaw })
function poster(x, y, z, yaw, idx, w, h) {
  const a = AIRLINES[idx % AIRLINES.length]
  const grads = [['#12254e', '#6aa6d8'], ['#2d3560', '#f08a4b'], ['#3a2f6e', '#e9805a'], ['#14705f', '#0a1226'], ['#2a4a7a', '#c9d8ea']]
  const gc = grads[idx % grads.length]
  const sg = canvasSign(w, h, (g, cw, ch) => {
    const gr = g.createLinearGradient(0, 0, 0, ch)
    gr.addColorStop(0, gc[0])
    gr.addColorStop(1, gc[1])
    g.fillStyle = gr
    g.fillRect(0, 0, cw, ch)
    g.fillStyle = a.c1
    g.fillRect(0, 0, cw, ch * 0.2)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `700 ${ch * 0.075}px ${SIGN_FONT}`
    g.fillText(a.short, cw / 2, ch * 0.08)
    g.font = `500 ${ch * 0.04}px ${SIGN_FONT}`
    g.fillText(a.line, cw / 2, ch * 0.15)
    g.fillStyle = 'rgba(20,16,30,0.7)'
    g.beginPath()
    g.moveTo(0, ch)
    g.quadraticCurveTo(cw * 0.3, ch * 0.55, cw * 0.55, ch)
    g.fill()
  }, { pxPerM: 70 })
  box(w + 0.16, h + 0.16, 0.06, 'woodDark', x - Math.sin(yaw) * 0.02, y, z - Math.cos(yaw) * 0.02, { yaw })
  S(sg, x + Math.sin(yaw) * 0.05, y, z + Math.cos(yaw) * 0.05, yaw)
}
function tile(w, d, x, y, z, color, bin = bins.flat) {
  const g = new PlaneGeometry(w, d)
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 3), uv.getY(i) * (d / 3))
  g.rotateX(-Math.PI / 2)
  const c = new Color(color).multiplyScalar(2.4)
  const arr = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < arr.length; i += 3) {
    arr[i] = c.r
    arr[i + 1] = c.g
    arr[i + 2] = c.b
  }
  g.setAttribute('color', new BufferAttribute(arr, 3))
  if (!tile.mat) tile.mat = new MeshStandardMaterial({ map: mat('carpet').map, vertexColors: true, roughness: 0.95 })
  const m = new Mesh(g, tile.mat)
  m.position.set(x, y, z)
  bin.add(m)
}
function flushSigns(scene) {
  if (!signQueue.length) return
  const items = signQueue.map((q) => ({ q, c: q.sign.userData.canvas })).sort((a, b) => b.c.height - a.c.height)
  const sc = 0.7
  const PAD = 3
  const AW = 4096
  const tryPack = (AH) => {
    let x = 0
    let y = 0
    let rowH = 0
    for (const it of items) {
      const w = Math.ceil(it.c.width * sc) + PAD
      const h = Math.ceil(it.c.height * sc) + PAD
      if (x + w > AW) {
        x = 0
        y += rowH
        rowH = 0
      }
      if (y + h > AH) return false
      it.px = x
      it.py = y
      x += w
      rowH = Math.max(rowH, h)
    }
    return true
  }
  let AH = 2048
  if (!tryPack(AH)) {
    AH = 4096
    tryPack(AH)
  }
  const atlas = document.createElement('canvas')
  atlas.width = AW
  atlas.height = AH
  const g = atlas.getContext('2d')
  const tex = new CanvasTexture(atlas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  const blit = () => {
    g.clearRect(0, 0, AW, AH)
    for (const it of items) g.drawImage(it.c, it.px, it.py, it.c.width * sc, it.c.height * sc)
    tex.needsUpdate = true
  }
  blit()
  if (document.fonts?.load) document.fonts.load('600 64px Fredoka').then(() => setTimeout(blit, 80)).catch(() => {})
  const pos = []
  const uvs = []
  const idx = []
  items.forEach((it, i) => {
    const { q, c } = it
    const w = q.sign.geometry.parameters.width
    const h = q.sign.geometry.parameters.height
    const cs = Math.cos(q.yaw)
    const sn = Math.sin(q.yaw)
    const u0 = it.px / AW
    const u1 = (it.px + c.width * sc) / AW
    const vT = 1 - it.py / AH
    const vB = 1 - (it.py + c.height * sc) / AH
    for (const [lx, ly, u, v] of [[-w / 2, h / 2, u0, vT], [w / 2, h / 2, u1, vT], [-w / 2, -h / 2, u0, vB], [w / 2, -h / 2, u1, vB]]) {
      pos.push(q.x + lx * cs, q.y + ly, q.z - lx * sn)
      uvs.push(u, v)
    }
    idx.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3)
  })
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  geo.setIndex(idx)
  geo.computeBoundingSphere()
  scene.add(new Mesh(geo, new MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })))
  signQueue = []
}
function flushBoards(scene, board) {
  if (!boardFaces.length) return
  const im = new InstancedMesh(new PlaneGeometry(3.6, 2.0), board.material, boardFaces.length)
  const m4 = new Matrix4()
  const q = new Quaternion()
  const up = new Vector3(0, 1, 0)
  boardFaces.forEach((f, i) => {
    q.setFromAxisAngle(up, f.yaw)
    m4.compose(new Vector3(f.x, f.y, f.z), q, new Vector3(1, 1, 1))
    im.setMatrixAt(i, m4)
  })
  im.frustumCulled = false
  scene.add(im)
  boardFaces = []
}
const AO_FOOT = 0.8 // vertex-colour multiplier at the foot of a prop
const AO_SPAN = 0.28 // ...rising to 1.08 at the top
// Converts plain coloured meshes added to the kit bins since `start` to a few shared vertex-colour materials.
function vcConvert(startCast, startFlat) {
  const mats = new Map()
  const geos = new Map()
  for (const [bin, start] of [[bins.cast, startCast], [bins.flat, startFlat]]) {
    for (const o of bin.children.slice(start)) {
      if (!o.isMesh || Array.isArray(o.material)) continue
      const m = o.material
      if (m.map || m.transparent || m.isMeshPhysicalMaterial || m.vertexColors) continue
      const basic = m.isMeshBasicMaterial
      if (!basic && !m.isMeshStandardMaterial) continue
      const mk = `${basic ? 'b' : 's'}|${Math.round((m.roughness ?? 0) * 8)}|${Math.round((m.metalness ?? 0) * 4)}|${m.side}|${m.flatShading}`
      let vm = mats.get(mk)
      if (!vm) {
        vm = basic
          ? new MeshBasicMaterial({ vertexColors: true, side: m.side })
          : new MeshStandardMaterial({ vertexColors: true, roughness: Math.round(m.roughness * 8) / 8, metalness: Math.round(m.metalness * 4) / 4, side: m.side, flatShading: m.flatShading })
        mats.set(mk, vm)
      }
      // Fake ambient occlusion for free: props between 12 cm and 3.2 m tall (that stand upright, lit
      // materials only) get a vertical vertex-colour gradient, dark at the foot to light at the top. It
      // reads as contact shadow where things meet the floor, a shelf or a counter. No triangles, no draw calls.
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
      const hgt = o.geometry.boundingBox.max.y - o.geometry.boundingBox.min.y
      const shade = !basic && o.rotation.x === 0 && o.rotation.z === 0 && hgt * o.scale.y > 0.12 && hgt * o.scale.y < 3.2
      const gk = `${o.geometry.uuid}|${m.color.r.toFixed(3)},${m.color.g.toFixed(3)},${m.color.b.toFixed(3)}|${shade ? 'ao' : 'flat'}`
      let ng = geos.get(gk)
      if (!ng) {
        ng = o.geometry.clone()
        const pos = ng.attributes.position
        const y0 = o.geometry.boundingBox.min.y
        const arr = new Float32Array(pos.count * 3)
        for (let i = 0; i < pos.count; i++) {
          const f = shade ? AO_FOOT + AO_SPAN * ((pos.getY(i) - y0) / hgt) : 1
          arr[i * 3] = m.color.r * f
          arr[i * 3 + 1] = m.color.g * f
          arr[i * 3 + 2] = m.color.b * f
        }
        ng.setAttribute('color', new BufferAttribute(arr, 3))
        geos.set(gk, ng)
      }
      o.geometry = ng
      o.material = vm
    }
  }
}


// ---- furniture -----------------------------------------------------------------------------------
function chair(x, z, yaw, m = ORANGE()) {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const at = (ox, oz) => [x + ox * c + oz * s, z - ox * s + oz * c]
  // ~270 chairs: bevelled seat and back (the back now overlaps the seat; it floated 1 cm above it), legs are
  // open tubes (top and bottom are hidden inside the seat / under the floor)
  bevelBox(0.42, 0.05, 0.42, m, x, Y + 0.46, z, { yaw, r: 0.02 })
  const [bx, bz] = at(0, -0.2)
  bevelBox(0.42, 0.45, 0.04, m, bx, Y + 0.7, bz, { yaw, r: 0.015 })
  for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
    const [lx, lz] = at(ox, oz)
    box(0.03, 0.44, 0.03, 'steel', lx, Y + 0.22, lz, { drop: [2, 3] })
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
  bevelBox(1.0, 0.05, 0.8, 'wood', x, Y + 0.75, z, { col: true, r: 0.02 })
  box(0.07, 0.72, 0.07, 'black', x, Y + 0.38, z, { drop: [2, 3] })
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
// A palm frond: one tapered, double-sided leaf of 3 triangles (was a 12-triangle box), unit length,
// centred on its middle; scaled to the frond length at the call site.
let leafGeo = null
function getLeafGeo() {
  if (leafGeo) return leafGeo
  const v = [[-0.05, 0, -0.5], [0.05, 0, -0.5], [0.14, 0, 0], [-0.14, 0, 0], [0, 0, 0.5]]
  const pos = []
  const uv = []
  for (const t of [[0, 1, 2], [0, 2, 3], [3, 2, 4]]) for (const i of t) { pos.push(...v[i]); uv.push(v[i][0] + 0.5, v[i][2] + 0.5) }
  leafGeo = new BufferGeometry()
  leafGeo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  leafGeo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  leafGeo.computeVertexNormals()
  return leafGeo
}
function frond(x, y, z, len, yaw, rx) {
  const leaf = new Mesh(getLeafGeo(), PALM())
  leaf.scale.set(1, 1, len)
  leaf.position.set(x, y, z)
  leaf.rotation.set(rx, yaw, 0, 'YXZ')
  bins.flat.add(leaf)
}
function planter(x, z, ctxRand) {
  bevelBox(2.2, 0.8, 2.2, 'oak', x, Y + 0.4, z, { cast: true, col: true, r: 0.05 })
  box(1.9, 0.05, 1.9, 'black', x, Y + 0.82, z)
  cyl(0.09, 3.2, 'woodDark', x, Y + 2.2, z, { seg: 6 })
  const r = mulberry32((x * 31 + z * 7) | 0)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r()
    frond(x + Math.cos(a) * 0.55, Y + 3.5 - r() * 0.4, z + Math.sin(a) * 0.55, 1.7, -a + Math.PI / 2, 0.5)
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    frond(x + Math.cos(a) * 0.4, Y + 2.7 - r() * 0.3, z + Math.sin(a) * 0.4, 1.2, -a + Math.PI / 2, 0.9)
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
// Shelf products: ~160k triangles in the airside alone, so every item skips the faces nobody sees
// (the underside of a box or can standing on a shelf) and uses the cheapest shape that still reads:
// bottles are a 6-sided body + 5-sided neck, toys' balls are 20-triangle icosahedra.
const TOY_BALL = new IcosahedronGeometry(1, 0)
function item(kind, x, y, z, r, alongZ) {
  const put = (a, b, c, m, dy = 0) => (alongZ ? box(c, b, a, m, x, y + b / 2 + dy, z, { nb: true }) : box(a, b, c, m, x, y + b / 2 + dy, z, { nb: true }))
  switch (kind) {
    case 'books': put(0.04 + r() * 0.05, 0.22 + r() * 0.1, 0.18, pick(r, PAL)); break
    case 'tech': put(0.22, 0.28 + r() * 0.05, 0.1, pick(r, [PAL[7], PAL[6], PAL[1], PAL[9]])); put(0.14, 0.03, 0.01, 'cyan', 0.1); break
    case 'bottle': {
      const m = pick(r, [lm('#9a5a1a', { roughness: 0.2 }), lm('#1c6b3a', { roughness: 0.2 }), lm('#d8e8f0', { roughness: 0.15 })])
      cyl(0.045, 0.26, m, x, y + 0.13, z, { seg: 6, nb: true })
      cyl(0.016, 0.1, m, x, y + 0.31, z, { seg: 5, nb: true })
      break
    }
    case 'cloth': put(0.4, 0.1 + r() * 0.06, 0.3, pick(r, PAL)); break
    case 'toy':
      if (r() < 0.5) {
        const rad = 0.1 + r() * 0.05
        const b = new Mesh(TOY_BALL, pick(r, PAL))
        b.scale.setScalar(rad)
        b.position.set(x, y + 0.14, z)
        bins.flat.add(b)
      } else put(0.2, 0.2, 0.2, pick(r, PAL))
      break
    case 'pharm': put(0.12, 0.18, 0.08, pick(r, [PAL[6], PAL[3], PAL[1], PAL[6]])); break
    case 'beauty': cyl(0.035, 0.14 + r() * 0.06, pick(r, [PAL[5], PAL[6], lm('#d6a53a', { metalness: 0.6, roughness: 0.3 })]), x, y + 0.1, z, { seg: 6, nb: true }); break
    case 'duty': if (r() < 0.45) item('bottle', x, y, z, r, alongZ); else put(0.2, 0.18, 0.14, pick(r, [lm('#0f4a2a'), lm('#1c1c20'), lm('#7a1e2a')])); break
    default: put(0.2, 0.2, 0.15, pick(r, PAL))
  }
}
// carcass centred at (x,z); `faces` = array of +1/-1 (normal along the thin axis) that carry products
function shelf(x, z, len, depth, alongZ, kind, r, faces, h = 2.2, rows = 5) {
  const w = alongZ ? depth : len
  const d = alongZ ? len : depth
  bevelBox(w, h, d, 'charcoal', x, Y + h / 2, z, { cast: true, col: true, r: 0.03 })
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
  bevelBox(w, 1.05, d, m, x, Y + 0.525, z, { cast: true, col: true, r: 0.04 })
  bevelBox(w + 0.08, 0.06, d + 0.08, 'black', x, Y + 1.08, z, { r: 0.02 })
}

// ---- signage + decoration -----------------------------------------------------------------------------
function hangSign(scene, text, w, x, y, z, yaw, opts = {}) {
  const s = textSign(text, w, opts.h || 0.9, { size: 0.52, ...opts })
  S(s, x, y, z, yaw)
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
  bins.flat.add(m)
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
  box(w + 0.1, h + 0.1, 0.08, 'black', x, y, z)
  const m = new Mesh(ad.geometry, ad.material)
  m.scale.set(w / ad.geometry.parameters.width, h / ad.geometry.parameters.height, 1)
  m.position.set(x + Math.sin(yaw) * 0.05, y, z + Math.cos(yaw) * 0.05)
  m.rotation.y = yaw
  scene.add(m)
}
function boardOn(scene, board, x, y, z, yaw, hang = true) {
  box(3.8, 2.2, 0.18, 'black', x, y, z)
  boardFaces.push({ x: x + Math.sin(yaw) * 0.1, y, z: z + Math.cos(yaw) * 0.1, yaw })
  boardFaces.push({ x: x - Math.sin(yaw) * 0.1, y, z: z - Math.cos(yaw) * 0.1, yaw: yaw + Math.PI })
  if (hang) {
    box(0.06, RY - y - 1.1, 0.06, 'steel', x - 1.5, (RY + y + 1.1) / 2, z)
    box(0.06, RY - y - 1.1, 0.06, 'steel', x + 1.5, (RY + y + 1.1) / 2, z)
  }
}

// ---- phase 3 furniture ------------------------------------------------------------------------------------
function armchair(x, z, yaw, m) {
  m = m || lm('#5a2e1a', { roughness: 0.55 })
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const at = (ox, oz) => [x + ox * c + oz * s, z - ox * s + oz * c]
  bevelBox(0.85, 0.35, 0.85, m, x, Y + 0.35, z, { yaw, r: 0.05 })
  bevelBox(0.5, 0.12, 0.5, lm('#6e3a22', { roughness: 0.5 }), x, Y + 0.58, z, { yaw, r: 0.03 })
  const [bx, bz] = at(0, -0.38)
  bevelBox(0.85, 0.7, 0.18, m, bx, Y + 0.75, bz, { yaw, r: 0.05 })
  for (const sd of [-1, 1]) {
    const [ax, az] = at(sd * 0.4, 0)
    bevelBox(0.14, 0.28, 0.85, m, ax, Y + 0.58, az, { yaw, r: 0.03 })
  }
  box(0.7, 0.12, 0.7, 'woodDark', x, Y + 0.08, z, { yaw, nb: true })
  col(0.45, 0.5, 0.45, x, Y + 0.5, z, yaw)
}
function sofa(x, z, yaw, len, m) {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const at = (ox, oz) => [x + ox * c + oz * s, z - ox * s + oz * c]
  bevelBox(len, 0.4, 0.95, m, x, Y + 0.3, z, { yaw, r: 0.05 })
  const [bx, bz] = at(0, -0.42)
  bevelBox(len, 0.65, 0.18, m, bx, Y + 0.8, bz, { yaw, r: 0.05 })
  for (const sd of [-1, 1]) {
    const [ax, az] = at(sd * (len / 2 - 0.1), 0)
    bevelBox(0.2, 0.3, 0.95, m, ax, Y + 0.6, az, { yaw, r: 0.04 })
  }
  col(len / 2, 0.45, 0.5, x, Y + 0.45, z, yaw)
}
function redChair(x, z, yaw) {
  chair(x, z, yaw, lm('#c4202b', { roughness: 0.45 }))
}

// ---- travelator (moving walkway) -------------------------------------------------------------------------------
function travelator(scene, x, dir, z0, z1, ctx) {
  const len = z1 - z0
  const pitch = 0.4
  const n = Math.round(len / pitch)
  const slatGeo = new BoxGeometry(2.2, 0.05, 0.36)
  const slatMat = lm('#2c2f36', { roughness: 0.5, metalness: 0.6 })
  const im = new InstancedMesh(slatGeo, slatMat, n)
  im.frustumCulled = false
  scene.add(im)
  const rib = new InstancedMesh(new BoxGeometry(2.2, 0.012, 0.05), lm('#8a919b', { roughness: 0.4, metalness: 0.8 }), n)
  rib.frustumCulled = false
  scene.add(rib)
  box(2.4, 0.04, len, 'black', x, Y + 0.02, (z0 + z1) / 2) // pit under the slats
  for (const sd of [-1, 1]) {
    const sx = x + sd * 1.35
    box(0.32, 0.4, len, 'steelLight', sx, Y + 0.2, (z0 + z1) / 2, { cast: true })
    box(0.06, 0.85, len, 'glassTint', sx, Y + 0.85, (z0 + z1) / 2)
    box(0.18, 0.09, len, 'rubber', sx, Y + 1.3, (z0 + z1) / 2)
    colBox(sx - 0.17, Y, z0, sx + 0.17, Y + 2.2, z1)
    for (const ez of [z0, z1]) {
      box(0.42, 1.2, 0.7, 'steelLight', sx, Y + 0.6, ez + (ez === z0 ? 0.35 : -0.35), { cast: true })
      box(0.3, 0.05, 0.55, 'cyan', sx, Y + 1.22, ez + (ez === z0 ? 0.35 : -0.35))
    }
  }
  for (const ez of [z0 + 0.25, z1 - 0.25]) box(2.4, 0.06, 0.5, 'steelLight', x, Y + 0.05, ez)
  addEmitter('escalator', { x, y: Y + 0.5, z: (z0 + z1) / 2 })
  const m4 = new Matrix4()
  const v = new Vector3()
  const q = new Quaternion()
  const one = new Vector3(1, 1, 1)
  const belt = { x, dir, z0, z1 }
  belt.update = (t) => {
    const off = (((t * 1.4 * dir) % pitch) + pitch) % pitch
    for (let i = 0; i < n; i++) {
      const s = (i * pitch + off) % len
      v.set(x, Y + 0.055, z0 + s)
      m4.compose(v, q, one)
      im.setMatrixAt(i, m4)
      v.y += 0.03
      m4.compose(v, q, one)
      rib.setMatrixAt(i, m4)
    }
    im.instanceMatrix.needsUpdate = true
    rib.instanceMatrix.needsUpdate = true
  }
  belt.update(0)
  return belt
}

// ======================================================================================================
export function buildAirside(scene, ctx) {
  const startCast = bins.cast.children.length
  const startFlat = bins.flat.children.length
  signQueue = []
  boardFaces = []
  jetStatic = new Group()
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
  tile(16, 18, 0, Y + 0.02, -75, '#41578f')
  tile(80, 52, 0, Y + 0.02, -240, '#41578f')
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
    // glass runs 2 cm into the sill wall and stops 2 cm under the top beam (it was flush with both)
    box(0.12, RY - Y - 1, -Z1 + -84, 'glass', sx, Y + 0.98 + (RY - Y - 1) / 2, (Z1 - 84) / 2)
    box(0.5, 1.0, -Z1 + -84, 'wall', sx, Y + 0.5, (Z1 - 84) / 2, { cast: true })
    for (let z = Z1; z <= -83.9; z += 5) box(0.2, RY - Y, 0.2, 'glassFrame', sx + d * 0.05, Y + (RY - Y) / 2, z, { cast: true })
    box(0.3, 0.3, -Z1 + -84, 'glassFrame', sx, RY - 0.15, (Z1 - 84) / 2, { cast: true })
  }
  box(HALF * 2, RY - Y - 1, 0.12, 'glass', 0, Y + 0.98 + (RY - Y - 1) / 2, Z1)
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
  poster(-7.7, Y + 3.2, -73, Math.PI / 2, 1, 3, 3.6)
  poster(7.7, Y + 3.2, -73, -Math.PI / 2, 2, 3, 3.6)
  poster(-7.7, Y + 3.2, -80, Math.PI / 2, 3, 3, 3.6)
  poster(7.7, Y + 3.2, -80, -Math.PI / 2, 0, 3, 3.6)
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
    tile(depth, -len, xc, Y + 0.025, zc, accent)
    wall(X(0), z0, X(depth), z0 + 0.3, 8, 'wall')
    wall(X(0), z1 - 0.3, X(depth), z1, 8, 'wall')
    // fascia + drop ceiling + lights
    slab('slats', Math.min(X(0), X(0.4)) - 0.0, Y + 4.4, z0, Math.max(X(0), X(0.4)), RY, z1, { cast: true })
    colBox(Math.min(X(0), X(0.4)), Y + 4.4, z0, Math.max(X(0), X(0.4)), RY, z1)
    slab('white', Math.min(X(0), X(depth)), Y + 4.4, z0, Math.max(X(0), X(depth)), Y + 4.5, z1)
    for (let u = 2; u < depth; u += 4) for (let v = z0 + 2.5; v < z1; v += 5) disc(0.25, 10, 'light', X(u), Y + 4.385, v)
    const sg = textSign(sign || name, Math.min(len - 2, 9), 1.3, { size: 0.56, bg: '#14161b', fg: o.signFg || '#f8e7bf', border: o.signBorder || '#c9a063' })
    S(sg, X(-0.22), Y + 5.6, zc, yawFront)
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
          box(0.1, 1.2, 1.2, 'green', X(0.3), Y + 3.7, zc + 0)
          box(1.2, 0.3, 0.1, 'green_led', X(0.3), Y + 3.7, zc)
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
      S(sg, X(9.25), Y + 3.3, zc - 4 + k * 4, u.yawFront)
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
    door.add(pane)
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
    if (g.jet || g.n === 1) ctx.npcs.push({ type: 'staff', x: dxp + s * 1.2, z: g.z - 6, yaw: s < 0 ? -Math.PI / 2 : Math.PI / 2, uniform: 'navy', hat: true, role: 'gate', line: g.n === 1 ? 'Gate 1: boarding for the North Pole will begin soon.' : `Gate ${g.n}: no flight boarding yet.` })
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
      S(sg, rm.x, Y + 4.0, zf + 0.05, 0)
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
    xmasTree(0, -232, 6.6)
  }

  // ================= PHASE 3: travelators, lounges, direction signs =================================================
  const belts = [travelator(scene, -8, -1, -178, -138, ctx), travelator(scene, 8, 1, -178, -138, ctx)]
  for (const b of belts) {
    const sg = textSign(b.dir < 0 ? 'Travelator  ↑' : 'Travelator  ↓', 3.4, 0.6, { size: 0.6, bg: '#0e3a5a' })
    S(sg, b.x, Y + 3.6, b.dir < 0 ? -136.8 : -179.2, b.dir < 0 ? 0 : Math.PI)
    S(textSign(b.dir < 0 ? 'Travelator  ↑' : 'Travelator  ↓', 3.4, 0.6, { size: 0.6, bg: '#0e3a5a' }), b.x, Y + 3.6, b.dir < 0 ? -136.7 : -179.3, b.dir < 0 ? Math.PI : 0)
    box(0.05, RY - Y - 3.9, 0.05, 'steel', b.x - 1.3, (RY + Y + 3.9) / 2, b.dir < 0 ? -136.8 : -179.2)
    box(0.05, RY - Y - 3.9, 0.05, 'steel', b.x + 1.3, (RY + Y + 3.9) / 2, b.dir < 0 ? -136.8 : -179.2)
  }
  ctx.zones.push({ id: 'travelators', name: 'Travelators', x0: -9.5, z0: -178, x1: 9.5, z1: -138, zone: 'airside' })

  const lDoors = []
  const LF = 8
  const arcadeScreens = []
  function lounge(o) {
    const { id, name, side: s, z0, z1, depth = 14, accent, floor, sign, signFg, signBorder, signW = 9 } = o
    const zc = (z0 + z1) / 2
    const len = z1 - z0
    const X = (u) => s * (LF + u)
    const yawFront = s < 0 ? Math.PI / 2 : -Math.PI / 2
    const rr = mulberry32(id.length * 313 + (z0 | 0))
    tile(depth, -len, X(depth / 2), Y + 0.025, zc, floor)
    wall(X(0), z0, X(depth), z0 + 0.3, 8, 'wall')
    wall(X(0), z1 - 0.3, X(depth), z1, 8, 'wall')
    wall(X(depth - 0.3), z0, X(depth), z1, 8, 'wallWarm')
    for (const [a, b] of [[z0, zc - 2], [zc + 2, z1]]) {
      box(0.1, 4.0, b - a, 'glassTint', X(0), Y + 2.2, (a + b) / 2)
      box(0.12, 0.4, b - a, 'steel', X(0), Y + 0.2, (a + b) / 2)
      colBox(Math.min(X(-0.1), X(0.1)), Y, a, Math.max(X(-0.1), X(0.1)), Y + 4.4, b)
    }
    box(0.5, RY - (Y + 4.4), len, lm(accent, { roughness: 0.45 }), X(0), (Y + 4.4 + RY) / 2, zc, { cast: true, col: true })
    slab('white', Math.min(X(0), X(depth)), Y + 4.4, z0, Math.max(X(0), X(depth)), Y + 4.5, z1)
    for (let u = 2; u < depth; u += 4) for (let v = z0 + 2.5; v < z1; v += 5) disc(0.25, 10, 'light', X(u), Y + 4.385, v)
    S(textSign(sign || name, signW, 1.3, { size: 0.56, bg: o.signBg || '#14161b', fg: signFg || '#fff', border: signBorder || null }), X(-0.3), Y + 5.9, zc, yawFront)
    // sliding glass door
    const dg = new Group()
    dg.position.set(X(0.15), Y, zc)
    const pm = mat('glassTint')
    const pl = new Mesh(new BoxGeometry(0.08, 3.9, 2), pm)
    const pr = new Mesh(new BoxGeometry(0.08, 3.9, 2), pm)
    pl.position.set(0, 1.95, -1)
    pr.position.set(0, 1.95, 1)
    dg.add(pl, pr)
    scene.add(dg)
    lDoors.push({ pl, pr, x: X(0), z: zc, open: 0, was: false })
    addEmitter('doors', { x: X(0), y: Y + 2, z: zc })
    ctx.zones.push({ id: `zone-${id}`, name, x0: Math.min(X(0), X(depth)), z0, x1: Math.max(X(0), X(depth)), z1, zone: 'airside' })
    return { X, zc, yawFront, rr, s, depth, len, z0, z1 }
  }
  const sub = (txt, w, x, y, z, yaw) => hangSign(scene, txt, w, x, y, z, yaw, { size: 0.6, h: 0.7, bg: '#1b1710', fg: '#e8c46a', border: '#a9822e' })

  // ---- First Class Lounge (west) ----------------------------------------------------------------------------------
  {
    const L = lounge({ id: 'lounge-first', name: 'First Class Lounge', side: -1, z0: -234, z1: -214, accent: '#14110d', floor: '#7a5a34', signFg: '#f0cf72', signBorder: '#d4a73a', signBg: '#0d0c0a' })
    const { X, zc, yawFront, rr } = L
    // dining: buffet + tables
    counter(X(3.6), zc - 6.5, 6.5, 1.0, true, 'woodDark')
    box(0.5, 0.12, 6.0, 'steelLight', X(3.4), Y + 1.14, zc - 6.5)
    for (let k = 0; k < 6; k++) {
      box(0.5, 0.1, 0.8, 'steelLight', X(3.4), Y + 1.2, zc - 9 + k * 0.95)
      ball(0.16, pick(rr, [lm('#d99a4a'), lm('#7a4a2a'), lm('#b8d86a'), lm('#e8d080')]), X(3.4), Y + 1.3, zc - 9 + k * 0.95, { seg: 8, sy: 0.6 })
    }
    for (const [u, v] of [[8, -8], [12, -8], [8, -4], [12, -4]]) woodTable(X(u), zc + v, ctx, 4)
    S(textSign('Dining', 2.6, 0.7, { size: 0.6, bg: '#1b1710', fg: '#e8c46a', border: '#a9822e' }), X(6.5), Y + 3.7, zc - 10, yawFront)
    sub('Dining', 2.6, X(3), Y + 3.7, zc - 6.5, yawFront)
    // library
    shelf(X(13.2), zc - 1.8, 5.5, 0.5, true, 'books', rr, [-L.s], 3.2, 7)
    for (const [u, v] of [[9.5, -3.2], [9.5, 0.4]]) armchair(X(u), zc + v, yawFront + Math.PI)
    box(0.7, 0.5, 0.7, 'woodDark', X(10.4), Y + 0.25, zc - 1.4, { col: true })
    sub('Library', 2.6, X(10.5), Y + 3.7, zc - 1.6, yawFront)
    // garden terrace (back right)
    box(0.12, 2.6, 8.4, 'glassTint', X(5.6), Y + 1.4, zc + 5.9)
    colBox(Math.min(X(5.5), X(5.7)), Y, zc + 1.7, Math.max(X(5.5), X(5.7)), Y + 2.6, zc + 10)
    for (const [u, v] of [[13, 4], [13, 7.2], [8, 9.2]]) planter(X(u), zc + v)
    cyl(0.75, 0.45, 'charcoal', X(9), Y + 0.23, zc + 6.5, { seg: 14, col: true })
    cyl(0.55, 0.05, glowM('#ff7a2a', 1.6), X(9), Y + 0.47, zc + 6.5, { seg: 12 })
    for (const sd of [-1.7, 1.7]) {
      box(0.7, 0.3, 1.8, lm('#c9b79a'), X(9 + sd), Y + 0.3, zc + 6.5 - 0.0, { col: true })
    }
    sub('Garden terrace', 4.0, X(9.5), Y + 3.7, zc + 6.5, yawFront)
    // reception
    counter(X(2.4), zc + 8.4, 3.2, 0.8, false, 'woodDark')
    armchair(X(5), zc + 8.4, yawFront)
    ctx.npcs.push({ type: 'staff', x: X(3.4), z: zc + 8.4, yaw: yawFront, uniform: 'navy', hat: false, role: 'shop', line: 'Welcome to the First Class Lounge. A day pass is 300 coins.' })
    ctx.npcs.push({ type: 'staff', x: X(5), z: zc - 6.5, yaw: yawFront, uniform: 'white', hat: true, role: 'food', line: 'Please help yourself to the buffet.' })
    ctx.npcs.push({ type: 'staff', x: X(11), z: zc + 8.6, yaw: yawFront, uniform: 'navy', hat: false, role: 'food', line: 'Sparkling juice on the terrace?' })
    ctx.shops.push({ id: 'lounge-first', name: 'First Class Lounge', kind: 'service', x: X(2.4), y: Y, z: zc + 8.4, items: [{ id: 'lounge-pass', name: 'Day pass', price: 300, desc: 'Dining, library and terrace' }, { id: 'buffet', name: 'Buffet plate', price: 80, desc: 'Hot and cold dishes' }, { id: 'juice', name: 'Sparkling juice', price: 60, desc: 'Champagne-free' }, { id: 'loan', name: 'Library book loan', price: 0, desc: 'Borrow a book' }] })
    ctx.interactables.push({ id: 'shop-lounge-first', kind: 'shop', shopId: 'lounge-first', x: X(1.0), y: Y + 1.3, z: zc + 8.4, radius: 2.6, verb: 'Browse', object: 'First Class Lounge' })
  }

  // ---- Private Jet Lounge (east) -------------------------------------------------------------------------------------
  {
    const L = lounge({ id: 'lounge-jet', name: 'Private Jet Lounge', side: 1, z0: -234, z1: -214, accent: '#3b1f66', floor: '#4a3470', sign: 'Private Jet Lounge  ✈', signFg: '#f1e4ff', signBorder: '#b58cf0', signBg: '#26124a' })
    const { X, zc, yawFront, rr } = L
    counter(X(2.4), zc + 8.4, 3.2, 0.8, false, 'woodDark')
    ctx.npcs.push({ type: 'staff', x: X(3.4), z: zc + 8.4, yaw: yawFront, uniform: 'navy', hat: false, role: 'shop', line: 'Welcome aboard. Our suites are available by the hour.' })
    ctx.npcs.push({ type: 'staff', x: X(6), z: zc - 7.5, yaw: yawFront, uniform: 'white', hat: false, role: 'food', line: 'Can I bring you a snack plate?' })
    // private suites along the back wall
    ;[-7.5, -3, 1.5, 6].forEach((v, i) => {
      for (const e of [-2.25, 2.25]) {
        box(0.1, 2.8, 0.08, 'glassFrame', X(11.2), Y + 1.4, zc + v + e)
      }
      box(0.1, 2.6, 4.2, 'glassTint', X(8.6), Y + 1.4, zc + v)
      sofa(X(12.6), zc + v, yawFront + Math.PI, 2.2, lm(['#6b4a9a', '#3e7a8a', '#8a4a5a', '#4a5a8a'][i], { roughness: 0.6 }))
      box(0.8, 0.45, 1.0, 'black', X(10.4), Y + 0.23, zc + v, { col: true })
      box(0.06, 1.0, 1.7, 'black', X(13.85), Y + 1.6, zc + v)
      box(0.04, 0.8, 1.5, glowM('#3a78ff', 1.1), X(13.78), Y + 1.6, zc + v)
      S(textSign(`Suite ${i + 1}`, 1.6, 0.5, { size: 0.6, bg: '#26124a', fg: '#f1e4ff' }), X(8.45), Y + 3.0, zc + v, yawFront)
    })
    for (const [u, v] of [[4.5, -6.5], [4.5, -2.5]]) {
      sofa(X(u), zc + v, yawFront, 2.8, lm('#8a6ab8', { roughness: 0.6 }))
      box(1.0, 0.4, 1.0, 'white', X(u + 1.8), Y + 0.2, zc + v, { col: true })
    }
    box(0.9, 1.3, 0.9, 'white', X(6), Y + 1.0, zc + 3.5, { col: true }) // mock jet model plinth
    box(0.2, 0.2, 1.4, 'white', X(6), Y + 1.95, zc + 3.5)
    box(0.9, 0.05, 0.25, 'white', X(6), Y + 1.95, zc + 3.5)
    ctx.shops.push({ id: 'lounge-jet', name: 'Private Jet Lounge', kind: 'service', x: X(2.4), y: Y, z: zc + 8.4, items: [{ id: 'suite', name: 'Private suite (1 hour)', price: 250, desc: 'Quiet suite with a screen' }, { id: 'jet-snack', name: 'Snack plate', price: 80, desc: 'Canapes and fruit' }, { id: 'jet-juice', name: 'Sparkling juice', price: 60, desc: 'Champagne-free' }] })
    ctx.interactables.push({ id: 'shop-lounge-jet', kind: 'shop', shopId: 'lounge-jet', x: X(1.0), y: Y + 1.3, z: zc + 8.4, radius: 2.6, verb: 'Browse', object: 'Private Jet Lounge' })
  }

  // ---- Play & Relax arcade (west) ----------------------------------------------------------------------------------------
  {
    const L = lounge({ id: 'lounge-play', name: 'Play & Relax', side: -1, z0: -252, z1: -238, accent: '#0e7f8a', floor: '#2a3a52', signFg: '#e6fffd', signBorder: '#42e0d6', signBg: '#0a4a52', signW: 7 })
    const { X, zc, yawFront, rr, s } = L
    const faceDir = -s // direction toward the interior along x
    ;[-5.5, -3.3, -1.1, 1.1, 3.3, 5.5].forEach((v, i) => {
      const cx = X(13)
      const bodyM = lm(['#c4202b', '#2f6fe0', '#8a4fd0', '#1f8a4c', '#ee7a2a', '#12a3b4'][i], { roughness: 0.4 })
      box(0.8, 1.7, 0.9, bodyM, cx, Y + 0.85, zc + v, { cast: true, col: true })
      box(0.6, 0.12, 0.9, 'black', cx + faceDir * 0.55, Y + 1.0, zc + v) // control panel
      box(0.2, 0.2, 0.8, glowM(['#33d4ff', '#ff9a2a'][i % 2], 1.5), cx + faceDir * 0.3, Y + 1.95, zc + v) // marquee
      arcadeScreens.push({ x: cx + faceDir * 0.43, y: Y + 1.35, z: zc + v, yaw: faceDir > 0 ? Math.PI / 2 : -Math.PI / 2, col: i })
      stool(X(11.3), zc + v, 'black')
    })
    for (const u of [10.2, 12.3]) {
      box(0.08, 0.02, 12.8, glowM('#33d4ff', 1.6), X(u), Y + 0.04, zc)
    }
    box(0.08, 0.02, 12.8, glowM('#ff9a2a', 1.6), X(9.2), Y + 0.04, zc)
    for (const [u, v, c] of [[4.2, -4.5, '#e96fa0'], [5.8, -2.8, '#2f6fe0'], [4.2, 3.2, '#f0b429'], [5.8, 4.6, '#2f9e5a']]) ball(0.6, lm(c, { roughness: 0.85 }), X(u), Y + 0.3, zc + v, { seg: 10, sy: 0.55 })
    sofa(X(2.4), zc - 5.5, yawFront, 2.6, lm('#0e7f8a', { roughness: 0.6 }))
    counter(X(1.8), zc + 5.8, 2.6, 0.8, false, 'woodDark')
    S(textSign('Arcade', 3.2, 0.8, { size: 0.65, bg: '#0a1a2e', fg: '#42e0d6', border: '#ff9a2a' }), X(12.5), Y + 3.6, zc, yawFront)
    ctx.npcs.push({ type: 'staff', x: X(3), z: zc + 5.8, yaw: yawFront, uniform: 'blue', hat: true, role: 'shop', line: 'Grab a token and have a go! The cabinets are just for show today.' })
    ctx.shops.push({ id: 'lounge-play', name: 'Play & Relax', kind: 'service', x: X(1.8), y: Y, z: zc + 5.8, items: [{ id: 'token', name: 'Play token', price: 20, desc: 'One game' }, { id: 'gamepack', name: 'Game pack', price: 90, desc: '6 tokens' }, { id: 'play-snack', name: 'Snack', price: 35, desc: 'Popcorn' }] })
    ctx.interactables.push({ id: 'shop-lounge-play', kind: 'shop', shopId: 'lounge-play', x: X(0.9), y: Y + 1.3, z: zc + 5.8, radius: 2.6, verb: 'Browse', object: 'Play & Relax' })
  }

  // ---- Saltmere Kitchen (east) food hall -------------------------------------------------------------------------------------
  {
    const L = lounge({ id: 'kitchen', name: 'Saltmere Kitchen', side: 1, z0: -252, z1: -238, accent: '#a8161f', floor: '#9a7a5a', signFg: '#fff1d8', signBorder: '#f0b429', signBg: '#7a1018', signW: 7 })
    const { X, zc, yawFront, rr } = L
    const stations = [['Sushi', -5.2, '#e8643c'], ['Coffee', -1.7, '#7b5a3a'], ['Fresh', 1.7, '#3a9a5a'], ['Cream', 5.2, '#e96fa0']]
    const items = { Sushi: [['sushi-set', 'Sushi set', 110, '12 pieces'], ['ramen', 'Ramen', 90, 'Miso broth']], Coffee: [['k-latte', 'Latte', 40, 'Fresh espresso']], Fresh: [['k-salad', 'Fresh salad', 70, 'Seasonal greens'], ['k-wrap', 'Wrap', 65, 'Chicken and slaw']], Cream: [['k-ice', 'Ice cream', 45, 'Two scoops'], ['k-cake', 'Cake slice', 55, 'Vanilla sponge']] }
    ctx.shops.push({ id: 'kitchen', name: 'Saltmere Kitchen', kind: 'food', x: X(10.6), y: Y, z: zc, items: Object.values(items).flat().map(([id, name, price, desc]) => ({ id, name, price, desc })) })
    stations.forEach(([name, v, c]) => {
      counter(X(12.4), zc + v, 3.2, 0.9, true, 'offwhite')
      box(0.5, 0.06, 3.0, lm(c), X(12.0), Y + 1.12, zc + v)
      box(0.9, 0.9, 3.2, 'charcoal', X(13.3), Y + 0.45, zc + v, { col: true })
      box(0.2, 2.2, 3.2, 'charcoal', X(13.8), Y + 1.9, zc + v)
      S(textSign(name, 3.0, 0.7, { size: 0.65, bg: c, fg: '#fff' }), X(11.0), Y + 3.4, zc + v, yawFront)
      S(textSign(`${name} menu\n`.trim(), 2.2, 0.6, { size: 0.5, bg: '#16181c', fg: '#ffe9c0', border: '#c9a063' }), X(13.65), Y + 2.4, zc + v, yawFront)
      for (let k = 0; k < 4; k++) ball(0.1, pick(rr, [lm(c), PAL[6], PAL[2]]), X(12.4), Y + 1.18, zc + v - 1.2 + k * 0.8, { seg: 8, sy: 0.6 })
      ctx.npcs.push({ type: 'staff', x: X(13.4), z: zc + v, yaw: yawFront, uniform: name === 'Cream' ? 'white' : 'red', hat: true, role: 'food', line: `${name} station: freshly made, just for you.` })
      ctx.interactables.push({ id: `shop-kitchen-${name}`, kind: 'shop', shopId: 'kitchen', x: X(10.9), y: Y + 1.3, z: zc + v, radius: 2.2, verb: 'Order', object: `Saltmere Kitchen · ${name}` })
    })
    for (const [u, v] of [[5, -5], [5, 0], [5, 5], [8, -5], [8, 5]]) {
      cyl(0.5, 0.05, 'white', X(u), Y + 0.75, zc + v, { seg: 16, col: true })
      cyl(0.05, 0.72, 'black', X(u), Y + 0.38, zc + v, { seg: 8 })
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2
        redChair(X(u) + Math.cos(a) * 0.85, zc + v + Math.sin(a) * 0.85, a + Math.PI / 2)
      }
    }
  }

  // ---- direction signs ---------------------------------------------------------------------------------------------------------
  hangSign(scene, 'Gate 2  ↑      Gates 3 to 5  ↑', 10, 0, Y + 6.5, -134, 0, { h: 1.1 })
  hangSign(scene, 'Gates 2 to 5', 5, -6, Y + 6.3, -200, 0, { arrow: '^' })
  hangSign(scene, 'First Class Lounge · Dining · Library · Garden terrace  ←', 14, -10, Y + 5.6, -208, 0, { size: 0.46, h: 1.0 })
  hangSign(scene, 'Private Jet Lounge · Play & Relax · Kitchen  →', 12.5, 10, Y + 5.6, -208, 0, { size: 0.46, h: 1.0 })

  // arcade screens: one instanced draw with an animated canvas
  {
    const cv = document.createElement('canvas')
    cv.width = 128
    cv.height = 96
    const g2 = cv.getContext('2d')
    const tex = new CanvasTexture(cv)
    tex.colorSpace = SRGBColorSpace
    const im = new InstancedMesh(new PlaneGeometry(0.7, 0.5), new MeshBasicMaterial({ map: tex, toneMapped: false }), arcadeScreens.length)
    const q = new Quaternion()
    const qx = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.35)
    const qy = new Quaternion()
    const m4 = new Matrix4()
    const cols = ['#ff5a5a', '#5ab0ff', '#c08aff', '#5affb0', '#ffb05a', '#5ae8ff']
    arcadeScreens.forEach((a, i) => {
      qy.setFromAxisAngle(new Vector3(0, 1, 0), a.yaw)
      q.copy(qy).multiply(qx)
      m4.compose(new Vector3(a.x, a.y, a.z), q, new Vector3(1, 1, 1))
      im.setMatrixAt(i, m4)
      im.setColorAt(i, new Color(cols[i % cols.length]))
    })
    scene.add(im)
    let acc = 0
    let frame = 0
    const draw = () => {
      g2.fillStyle = '#050816'
      g2.fillRect(0, 0, 128, 96)
      for (let i = 0; i < 14; i++) {
        g2.fillStyle = ['#33d4ff', '#ff9a2a', '#ffffff', '#3dff7a'][i % 4]
        g2.fillRect((i * 37 + frame * 5) % 120, (i * 23 + frame * 3) % 88, 6, 6)
      }
      g2.fillStyle = '#ffd23c'
      g2.fillRect(56 + Math.sin(frame * 0.4) * 40, 80, 16, 6)
      tex.needsUpdate = true
    }
    draw()
    updaters.push((dt) => {
      acc += dt
      if (acc > 0.15) {
        acc = 0
        frame++
        draw()
      }
    })
  }
  updaters.push((dt, t, player) => {
    for (const d of lDoors) {
      const near = !!player && Math.hypot(player.position.x - d.x, player.position.z - d.z) < 4.5
      if (near !== d.was) {
        d.was = near
        playSfx(near ? 'door-open' : 'door-close', { x: d.x, y: Y + 2, z: d.z })
      }
      d.open += ((near ? 1 : 0) - d.open) * Math.min(1, dt * 3.2)
      d.pl.position.z = -1 - d.open * 1.9
      d.pr.position.z = 1 + d.open * 1.9
    }
    for (const b of belts) b.update(t)
    if (!player || !player.carry) return
    const p = player.position
    for (const b of belts) {
      if (Math.abs(p.x - b.x) < 1.1 && p.z > b.z0 + 0.4 && p.z < b.z1 - 0.4 && player.grounded && Math.abs(p.y - Y) < 0.5) {
        player.carry.z += b.dir * 1.4
        player.onEscalator = true
      }
    }
  })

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
    for (const s of [-1, 1]) poster(s * 18.2, Y + 2.7, z, s < 0 ? Math.PI / 2 : -Math.PI / 2, i + (s > 0 ? 2 : 0), 1.6, 2.2)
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
  ;[walkA, walkB, walkC].forEach((w, i) => ctx.npcs.push({ type: 'passenger', x: w[0][0], z: w[0][1], yaw: Math.PI, uniform: unis[i % 5], hat: i % 2 === 0, walk: w, y: Y, line: 'Happy holidays! Which gate are you heading to?', role: 'passenger' }))
  for (const [x, z] of [[-24, -98], [22, -96]]) ctx.npcs.push({ type: 'passenger', x, z, yaw: 0, uniform: pick(r, unis), hat: false, role: 'sitter', line: 'Mmm, this coffee is lovely.', y: Y })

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
    for (const u of updaters) u(dt, t, player)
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
  flushSigns(scene)
  flushBoards(scene, board)
  vcConvert(startCast, startFlat)
  scene.add(bake(jetStatic, false))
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
  const noseSide = side
  g.position.set(side * (HALF + 20 + L / 2), 0, gateZ + 2.2)
  g.rotation.y = side < 0 ? 0 : Math.PI
  jetStatic.add(g)
  const bm = new MeshBasicMaterial({ color: new Color('#ff2020').multiplyScalar(2) })
  const b1 = new Mesh(new SphereGeometry(0.25, 6, 6), bm)
  b1.position.set(side * (HALF + 20 + L / 2 + (L / 2 + 2.5) * (side < 0 ? -1 : 1) * -1 * 0) , cy + 7.8, 0)
  b1.position.set(side * (HALF + 20 + L / 2) + (side < 0 ? -1 : 1) * (L / 2 + 2.5) * 1, cy + 7.8, gateZ + 2.2)
  scene.add(b1)
  return {
    update(dt, t) {
      const on = Math.sin(t * 6 + gateZ) > 0.6
      b1.visible = on
    },
  }
}
