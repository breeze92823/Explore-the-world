import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Float32BufferAttribute,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bake } from '../bake.js'
import { RAPIER, addFixed } from '../physics.js'
import { mulberry32, toTexture } from '../textures.js'

// Shared building blocks for the airport: cached materials, canvas textures, and box/cylinder
// helpers that build into world space. Static meshes go into one of two "bins" (casting / not
// casting shadows) that are merged per material at the end (bakeAll), which keeps the whole
// terminal to a few dozen draw calls. Colliders are created directly with `col`.

export const bins = { cast: new Group(), flat: new Group() }
// Drops whole face groups from a Box/Cylinder geometry (box: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z;
// cylinder: 0 side, 1 top cap, 2 bottom cap). Used for faces that can never be seen: the underside of
// something standing on a shelf, the ends of a leg that runs from floor to seat.
export function dropGroups(g, drop) {
  const idx = g.index.array
  const keep = []
  g.groups.forEach((gr, i) => {
    if (!drop.includes(i)) for (let k = gr.start; k < gr.start + gr.count; k++) keep.push(idx[k])
  })
  g.setIndex(keep)
  g.clearGroups()
  return g
}
const boxGeos = new Map()
const boxGeo = (w, h, d, drop) => {
  const k = `${w}|${h}|${d}|${drop || ''}`
  let g = boxGeos.get(k)
  if (!g) {
    g = new BoxGeometry(w, h, d)
    if (drop) dropGroups(g, drop)
    boxGeos.set(k, g)
  }
  return g
}

// Chamfered box: a cuboid whose 12 edges and 8 corners are cut flat by `c` metres. 44 triangles
// (a plain box is 12) with flat normals, so each bevel catches the light as a thin highlight and the
// silhouette stops looking like a raw cuboid. Cached by size, so repeats share one geometry.
const bevelGeos = new Map()
function chamferGeometry(w, h, d, c) {
  const hx = w / 2, hy = h / 2, hz = d / 2
  const ix = hx - c, iy = hy - c, iz = hz - c
  const pos = []
  const uv = []
  const nrm = []
  // pushes one triangle, wound so the normal points away from the box centre
  const tri = (a, b, e) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const out = nx * (a[0] + b[0] + e[0]) + ny * (a[1] + b[1] + e[1]) + nz * (a[2] + b[2] + e[2])
    if (out < 0) { [b, e] = [e, b]; nx = -nx; ny = -ny; nz = -nz }
    const L = Math.hypot(nx, ny, nz) || 1
    nx /= L; ny /= L; nz /= L
    // box-style planar UVs on the dominant axis, in 0..1 over the box faces
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz)
    for (const p of [a, b, e]) {
      pos.push(p[0], p[1], p[2])
      nrm.push(nx, ny, nz)
      if (ax >= ay && ax >= az) uv.push(p[2] / d + 0.5, p[1] / h + 0.5)
      else if (ay >= az) uv.push(p[0] / w + 0.5, p[2] / d + 0.5)
      else uv.push(p[0] / w + 0.5, p[1] / h + 0.5)
    }
  }
  const quad = (a, b, e, f) => { tri(a, b, e); tri(a, e, f) }
  const S = [-1, 1]
  for (const s of S) {
    // 6 main faces
    quad([s * hx, -iy, -iz], [s * hx, iy, -iz], [s * hx, iy, iz], [s * hx, -iy, iz])
    quad([-ix, s * hy, -iz], [ix, s * hy, -iz], [ix, s * hy, iz], [-ix, s * hy, iz])
    quad([-ix, -iy, s * hz], [ix, -iy, s * hz], [ix, iy, s * hz], [-ix, iy, s * hz])
    for (const t of S) {
      // 12 edge chamfers
      quad([s * hx, t * iy, -iz], [s * hx, t * iy, iz], [s * ix, t * hy, iz], [s * ix, t * hy, -iz]) // edges along z
      quad([s * hx, -iy, t * iz], [s * hx, iy, t * iz], [s * ix, iy, t * hz], [s * ix, -iy, t * hz]) // edges along y
      quad([-ix, s * hy, t * iz], [ix, s * hy, t * iz], [ix, s * iy, t * hz], [-ix, s * iy, t * hz]) // edges along x
      // 8 corners
      for (const u of S) tri([s * hx, t * iy, u * iz], [s * ix, t * hy, u * iz], [s * ix, t * iy, u * hz])
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nrm, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return g
}
const bevelGeo = (w, h, d, c) => {
  const k = `${w}|${h}|${d}|${c}`
  let g = bevelGeos.get(k)
  if (!g) bevelGeos.set(k, (g = chamferGeometry(w, h, d, c)))
  return g
}

// ---- Materials ------------------------------------------------------------------------------
const matCache = new Map()
const std = (color, o = {}) => new MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o })

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

// Large polished stone tiles with a faint grout grid (warm white, like the reference floor).
// One 512 px sheet holds a 2x2 set of different tiles (tone, speckle, a soft vein each) so the
// repeat stops being obvious; tiledMat doubles the tile size for it so each tile is still 3 m.
function paintFloorTiles() {
  const s = 512
  const ts = s / 2
  const c = canvas(s, s)
  const g = c.getContext('2d')
  const rand = mulberry32(31)
  const tones = [[233, 228, 222], [228, 224, 219], [236, 231, 224], [230, 226, 221]]
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const x0 = tx * ts
      const y0 = ty * ts
      const [r, gr, b] = tones[ty * 2 + tx]
      g.fillStyle = `rgb(${r},${gr},${b})`
      g.fillRect(x0, y0, ts, ts)
      g.save()
      g.beginPath()
      g.rect(x0, y0, ts, ts)
      g.clip()
      for (let i = 0; i < 700; i++) {
        const v = 218 + Math.floor(rand() * 24)
        g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.28)`
        g.fillRect(x0 + rand() * ts, y0 + rand() * ts, 2 + rand() * 6, 1 + rand() * 3)
      }
      // a couple of faint veins, different on every tile
      g.strokeStyle = 'rgba(140,128,116,0.10)'
      g.lineWidth = 1.5
      for (let k = 0; k < 2; k++) {
        g.beginPath()
        g.moveTo(x0 + rand() * ts, y0)
        g.bezierCurveTo(x0 + rand() * ts, y0 + ts * 0.3, x0 + rand() * ts, y0 + ts * 0.7, x0 + rand() * ts, y0 + ts)
        g.stroke()
      }
      g.restore()
      g.strokeStyle = 'rgba(120,110,100,0.35)'
      g.lineWidth = 3
      g.strokeRect(x0, y0, ts, ts)
      g.strokeStyle = 'rgba(255,255,255,0.35)'
      g.lineWidth = 1
      g.strokeRect(x0 + 4, y0 + 4, ts - 8, ts - 8)
    }
  }
  return c
}
// Roughness sheet for the floor (green channel x material roughness), same 2x2 layout as the colour
// sheet: polished tile faces are a little shinier than the grout, and each tile has its own gloss.
function paintFloorRough() {
  const s = 256
  const ts = s / 2
  const c = canvas(s, s)
  const g = c.getContext('2d')
  const rand = mulberry32(53)
  const levels = [186, 204, 172, 196]
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const L = levels[ty * 2 + tx]
      g.fillStyle = `rgb(${L},${L},${L})`
      g.fillRect(tx * ts, ty * ts, ts, ts)
      for (let i = 0; i < 260; i++) {
        const v = L + Math.floor((rand() - 0.5) * 36)
        g.fillStyle = `rgba(${v},${v},${v},0.5)`
        g.fillRect(tx * ts + rand() * ts, ty * ts + rand() * ts, 2 + rand() * 6, 2 + rand() * 4)
      }
      g.strokeStyle = 'rgb(255,255,255)' // grout: roughest
      g.lineWidth = 3
      g.strokeRect(tx * ts, ty * ts, ts, ts)
    }
  }
  return c
}
function paintCarpet(base = '#3c3f4a', speck = '#565a68') {
  const s = 256
  const c = canvas(s, s)
  const g = c.getContext('2d')
  const rand = mulberry32(77)
  g.fillStyle = base
  g.fillRect(0, 0, s, s)
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = rand() < 0.5 ? speck : 'rgba(0,0,0,0.25)'
    g.fillRect(rand() * s, rand() * s, 1.5, 1.5)
  }
  return c
}
function paintSlats() {
  const w = 256
  const h = 64
  const c = canvas(w, h)
  const g = c.getContext('2d')
  const rand = mulberry32(5)
  for (let i = 0; i < 8; i++) {
    const y = (i * h) / 8
    g.fillStyle = `rgb(${196 + rand() * 20},${148 + rand() * 18},${96 + rand() * 14})`
    g.fillRect(0, y, w, h / 8 - 1.5)
    g.fillStyle = 'rgba(70,40,10,0.35)'
    g.fillRect(0, y + h / 8 - 1.5, w, 1.5)
    for (let k = 0; k < 14; k++) {
      g.fillStyle = 'rgba(90,55,20,0.14)'
      g.fillRect(rand() * w, y + rand() * (h / 8 - 2), 20 + rand() * 60, 1)
    }
  }
  return c
}
function paintPavers() {
  const s = 512
  const c = canvas(s, s)
  const g = c.getContext('2d')
  const rand = mulberry32(12)
  g.fillStyle = '#9b948d'
  g.fillRect(0, 0, s, s)
  const bw = 64
  const bh = 32
  for (let y = 0; y < s / bh; y++) {
    for (let x = -1; x < s / bw; x++) {
      const ox = (y % 2) * (bw / 2)
      const v = 150 + Math.floor(rand() * 40)
      g.fillStyle = `rgb(${v + 10},${v},${v - 6})`
      g.fillRect(x * bw + ox + 1.5, y * bh + 1.5, bw - 3, bh - 3)
    }
  }
  return c
}
function paintAsphalt() {
  const s = 256
  const c = canvas(s, s)
  const g = c.getContext('2d')
  const rand = mulberry32(21)
  g.fillStyle = '#4b4d55'
  g.fillRect(0, 0, s, s)
  for (let i = 0; i < 6000; i++) {
    const v = 60 + Math.floor(rand() * 50)
    g.fillStyle = `rgba(${v},${v},${v + 4},0.5)`
    g.fillRect(rand() * s, rand() * s, 1.4, 1.4)
  }
  return c
}
function paintSnow() {
  const s = 256
  const c = canvas(s, s)
  const g = c.getContext('2d')
  const rand = mulberry32(8)
  g.fillStyle = '#f2f5fa'
  g.fillRect(0, 0, s, s)
  for (let i = 0; i < 1800; i++) {
    const v = 226 + Math.floor(rand() * 26)
    g.fillStyle = `rgba(${v - 8},${v - 3},${v + 4},0.35)`
    g.fillRect(rand() * s, rand() * s, 2 + rand() * 4, 2 + rand() * 4)
  }
  return c
}

const MAT = {
  floor: () => std('#c9c4bc', { map: toTexture(paintFloorTiles(), { repeat: 1, srgb: true }), roughnessMap: toTexture(paintFloorRough(), { anisotropy: 4 }), roughness: 0.4, metalness: 0.05 }),
  carpet: () => std('#ffffff', { map: toTexture(paintCarpet(), { repeat: 1, srgb: true }), roughness: 0.95 }),
  carpetBlue: () => std('#ffffff', { map: toTexture(paintCarpet('#27408b', '#3d5bb3'), { repeat: 1, srgb: true }), roughness: 0.95 }),
  slats: () => std('#ffffff', { map: toTexture(paintSlats(), { repeat: 1, srgb: true }), roughness: 0.75 }),
  pavers: () => std('#ffffff', { map: toTexture(paintPavers(), { repeat: 1, srgb: true }), roughness: 0.9 }),
  asphalt: () => std('#ffffff', { map: toTexture(paintAsphalt(), { repeat: 1, srgb: true }), roughness: 0.95 }),
  snow: () => std('#ffffff', { map: toTexture(paintSnow(), { repeat: 1, srgb: true }), roughness: 1 }),
  wall: () => std('#d9d4cd', { roughness: 0.85 }),
  wallWarm: () => std('#c9b9a4', { roughness: 0.85 }),
  concrete: () => std('#b8b8b6', { roughness: 0.9 }),
  white: () => std('#f4f4f2', { roughness: 0.5 }),
  offwhite: () => std('#e6e2da', { roughness: 0.55 }),
  steel: () => std('#2a2c31', { roughness: 0.4, metalness: 0.7 }),
  steelLight: () => std('#a9afb8', { roughness: 0.32, metalness: 0.85 }),
  black: () => std('#17181b', { roughness: 0.6 }),
  charcoal: () => std('#34363d', { roughness: 0.7 }),
  rubber: () => std('#101113', { roughness: 0.95 }),
  wood: () => std('#b27a45', { roughness: 0.65 }),
  woodDark: () => std('#6b4426', { roughness: 0.7 }),
  oak: () => std('#d6a46c', { roughness: 0.6 }),
  red: () => std('#c8202b', { roughness: 0.5 }),
  darkRed: () => std('#6e1018', { roughness: 0.6 }),
  blue: () => std('#2f6fe0', { roughness: 0.5 }),
  navy: () => std('#12264f', { roughness: 0.55 }),
  green: () => std('#1f8a4c', { roughness: 0.55 }),
  yellow: () => std('#f7b500', { roughness: 0.5 }),
  teal: () => std('#12a3b4', { roughness: 0.5 }),
  grass: () => std('#456b3a', { roughness: 1 }),
  leaf: () => std('#2f6b3a', { roughness: 0.9 }),
  leafSnow: () => std('#e9eff7', { roughness: 0.95 }),
  bark: () => std('#5b4129', { roughness: 1 }),
  skin: () => std('#f2c79a', { roughness: 0.8 }),
  gold: () => std('#d6a53a', { roughness: 0.3, metalness: 0.8 }),
  glassFrame: () => std('#101216', { roughness: 0.5, metalness: 0.4 }),
  glass: () =>
    new MeshPhysicalMaterial({ color: '#cfe6f2', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false, envMapIntensity: 1.4 }),
  glassTint: () =>
    new MeshPhysicalMaterial({ color: '#8fb4c8', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32, side: DoubleSide, depthWrite: false, envMapIntensity: 1.2 }),
  light: () => new MeshBasicMaterial({ color: new Color('#fff6dc').multiplyScalar(1.4) }),
  lightCool: () => new MeshBasicMaterial({ color: new Color('#e4f3ff').multiplyScalar(1.3) }),
  screen: () => new MeshBasicMaterial({ color: '#0a1424' }),
  cyan: () => new MeshBasicMaterial({ color: new Color('#33d4ff').multiplyScalar(1.3) }),
  green_led: () => new MeshBasicMaterial({ color: new Color('#3dff7a').multiplyScalar(1.3) }),
  red_led: () => new MeshBasicMaterial({ color: new Color('#ff3a3a').multiplyScalar(1.3) }),
  xmasRed: () => std('#d01f2e', { roughness: 0.4 }),
  xmasGreen: () => std('#0f5a2e', { roughness: 0.8 }),
  xmasGold: () => new MeshBasicMaterial({ color: new Color('#ffc93c').multiplyScalar(1.25) }),
  star: () => new MeshBasicMaterial({ color: new Color('#ffd23c').multiplyScalar(1.2) }),
  starRed: () => new MeshBasicMaterial({ color: new Color('#ff3040').multiplyScalar(1.2) }),
  starWhite: () => new MeshBasicMaterial({ color: new Color('#f4fbff').multiplyScalar(1.2) }),
  cream: () => std('#efe4cf', { roughness: 0.7 }),
  pink: () => std('#e96fa0', { roughness: 0.6 }),
  purple: () => std('#6e4cc0', { roughness: 0.6 }),
  orange: () => std('#ee7a2a', { roughness: 0.6 }),
  taxi: () => std('#f2b705', { roughness: 0.35, metalness: 0.3 }),
}
export const mat = (name) => {
  let m = matCache.get(name)
  if (!m) {
    if (!MAT[name]) throw new Error(`unknown material ${name}`)
    matCache.set(name, (m = MAT[name]()))
  }
  return m
}
// A tiled floor material instance whose UVs cover `w` x `d` metres (repeat set per instance via cloned texture).
export function tiledMat(name, w, d, tile = 3) {
  const base = mat(name)
  const m = base.clone()
  m.map = base.map.clone()
  m.map.needsUpdate = true
  m.map.wrapS = m.map.wrapT = RepeatWrapping
  if (name === 'floor') tile *= 2 // the floor sheet is 2x2 tiles
  m.map.repeat.set(w / tile, d / tile)
  if (base.roughnessMap) {
    m.roughnessMap = base.roughnessMap.clone()
    m.roughnessMap.needsUpdate = true
    m.roughnessMap.wrapS = m.roughnessMap.wrapT = RepeatWrapping
    m.roughnessMap.repeat.set(w / tile, d / tile)
  }
  return m
}

// ---- Placement helpers ---------------------------------------------------------------------
const toMat = (m) => (typeof m === 'string' ? mat(m) : m)
const resolveBin = (o) => (o.cast ? bins.cast : bins.flat)

// Axis-aligned (optionally yawed) box into a bin. pos = box centre.
// o.nb = no bottom face, o.drop = explicit list of face groups to leave out (see dropGroups).
export function box(w, h, d, m, x, y, z, o = {}) {
  const mesh = new Mesh(boxGeo(w, h, d, o.drop || (o.nb ? [3] : undefined)), toMat(m))
  mesh.position.set(x, y, z)
  if (o.yaw) mesh.rotation.y = o.yaw
  if (o.rx) mesh.rotation.x = o.rx
  if (o.rz) mesh.rotation.z = o.rz
  ;(o.parent || resolveBin(o)).add(mesh)
  if (o.col) col(w / 2, h / 2, d / 2, x, y, z, o.yaw || 0)
  return mesh
}
// Same as `box` but with chamfered edges (o.r = bevel size, default 3 cm, clamped to < half the
// smallest side). Falls back to a plain box when the part is too thin to bevel.
export function bevelBox(w, h, d, m, x, y, z, o = {}) {
  const c = Math.min(o.r ?? 0.03, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002)
  if (c < 0.004) return box(w, h, d, m, x, y, z, o)
  const mesh = new Mesh(bevelGeo(w, h, d, Math.round(c * 1000) / 1000), toMat(m))
  mesh.position.set(x, y, z)
  if (o.yaw) mesh.rotation.y = o.yaw
  if (o.rx) mesh.rotation.x = o.rx
  if (o.rz) mesh.rotation.z = o.rz
  ;(o.parent || resolveBin(o)).add(mesh)
  if (o.col) col(w / 2, h / 2, d / 2, x, y, z, o.yaw || 0)
  return mesh
}
// Box defined by its min/max corners.
export const slab = (m, x0, y0, z0, x1, y1, z1, o = {}) => box(x1 - x0, y1 - y0, z1 - z0, m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, o)

const cylGeos = new Map()
export function cyl(r, h, m, x, y, z, o = {}) {
  const seg = o.seg || 12
  const drop = o.drop || (o.nb ? [2] : undefined) // nb = no bottom cap
  const k = `${r}|${h}|${seg}|${o.rTop ?? r}|${drop || ''}`
  let g = cylGeos.get(k)
  if (!g) {
    g = new CylinderGeometry(o.rTop ?? r, r, h, seg)
    if (drop) dropGroups(g, drop)
    cylGeos.set(k, g)
  }
  const mesh = new Mesh(g, toMat(m))
  mesh.position.set(x, y, z)
  if (o.rx) mesh.rotation.x = o.rx
  if (o.rz) mesh.rotation.z = o.rz
  ;(o.parent || resolveBin(o)).add(mesh)
  if (o.col) addFixed(RAPIER.ColliderDesc.cylinder(h / 2, r), { x, y, z })
  return mesh
}
// Small balls (r <= 8 cm: seat knobs, ornaments, bulbs) are one shared 20-triangle icosahedron scaled
// to size instead of a fresh 60-140 triangle sphere each; pass { hi: true } to force a real sphere.
const SMALL_BALL = new IcosahedronGeometry(1, 0)
export function ball(r, m, x, y, z, o = {}) {
  const small = r <= 0.08 && !o.hi
  const mesh = new Mesh(small ? SMALL_BALL : new SphereGeometry(r, o.seg || 10, o.seg || 8), toMat(m))
  mesh.position.set(x, y, z)
  if (small) mesh.scale.setScalar(r)
  if (o.sy) mesh.scale.y = small ? r * o.sy : o.sy
  ;(o.parent || resolveBin(o)).add(mesh)
  return mesh
}
// Flat disc facing down (recessed ceiling light): 10 triangles where a 5 cm cylinder cost 40.
const discGeos = new Map()
export function disc(r, seg, m, x, y, z, o = {}) {
  const k = `${r}|${seg}`
  let g = discGeos.get(k)
  if (!g) discGeos.set(k, (g = new CircleGeometry(r, seg)))
  const mesh = new Mesh(g, toMat(m))
  mesh.rotation.x = Math.PI / 2
  mesh.position.set(x, y, z)
  ;(o.parent || resolveBin(o)).add(mesh)
  return mesh
}
export const plane = (w, d, m, x, y, z, o = {}) => {
  const mesh = new Mesh(new PlaneGeometry(w, d), toMat(m))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(x, y, z)
  mesh.receiveShadow = true
  ;(o.parent || resolveBin(o)).add(mesh)
  return mesh
}

// Fixed collider (centre + half extents, optional yaw).
export function col(hx, hy, hz, x, y, z, yaw = 0) {
  addFixed(RAPIER.ColliderDesc.cuboid(hx, hy, hz), { x, y, z }, yaw ? { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) } : null)
}
export const colBox = (x0, y0, z0, x1, y1, z1) => col((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)

// ---- Text / sign textures ------------------------------------------------------------------
const fontJobs = []
export const SIGN_FONT = '"Fredoka", "Segoe UI", system-ui, sans-serif'
if (document.fonts?.load) document.fonts.load('600 64px Fredoka').then(() => fontJobs.forEach((f) => f())).catch(() => {})

// ---- Sign atlas: static emissive signs share ONE texture so they can be merged into a few meshes ----
const AW = 4096
const AH = 4096
let atlas = null
let atlasOn = true
// Modules with live-redrawn canvases (airside, plane) turn the atlas off while they build.
export const setSignAtlas = (on) => {
  atlasOn = on
}
function getAtlas() {
  if (atlas) return atlas
  const c = canvas(AW, AH)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  atlas = { c, tex, x: 0, y: 0, rowH: 0, mat: new MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }) }
  atlas.mat.userData.atlas = true
  return atlas
}
function allocate(w, h) {
  const a = getAtlas()
  const pad = 2
  if (a.x + w + pad > AW) {
    a.x = 0
    a.y += a.rowH + pad
    a.rowH = 0
  }
  if (a.y + h + pad > AH) return null
  const r = { x: a.x, y: a.y }
  a.x += w + pad
  a.rowH = Math.max(a.rowH, h)
  return r
}

// Canvas-drawn sign plane. draw(ctx, w, h) paints it; repainted once the web font is ready.
// Static signs (the default) are packed into the shared atlas; call bakeAtlasSigns(scene) at the end.
export function canvasSign(w, h, draw, { pxPerM = 128, emissive = true, parent = null, atlas: useAtlas = true } = {}) {
  const pw = Math.round(w * pxPerM)
  const ph = Math.round(h * pxPerM)
  const slot = emissive && useAtlas && atlasOn ? allocate(pw, ph) : null
  if (slot) {
    const a = getAtlas()
    const paint = () => {
      const g = a.c.getContext('2d')
      g.save()
      g.beginPath()
      g.rect(slot.x, slot.y, pw, ph)
      g.clip()
      g.clearRect(slot.x, slot.y, pw, ph)
      g.translate(slot.x, slot.y)
      draw(g, pw, ph)
      g.restore()
      a.tex.needsUpdate = true
    }
    paint()
    fontJobs.push(paint)
    const geo = new PlaneGeometry(w, h)
    const uv = geo.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i)
      const v = uv.getY(i)
      uv.setXY(i, (slot.x + u * pw) / AW, 1 - (slot.y + (1 - v) * ph) / AH)
    }
    const mesh = new Mesh(geo, a.mat)
    mesh.userData.repaint = paint
    if (parent) parent.add(mesh)
    return mesh
  }
  const c = canvas(pw, ph)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  const paint = () => {
    const g = c.getContext('2d')
    g.clearRect(0, 0, c.width, c.height)
    draw(g, c.width, c.height)
    tex.needsUpdate = true
  }
  paint()
  fontJobs.push(paint)
  const material = emissive ? new MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }) : new MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6 })
  const mesh = new Mesh(new PlaneGeometry(w, h), material)
  mesh.userData.repaint = paint
  mesh.userData.canvas = c
  mesh.userData.tex = tex
  if (parent) parent.add(mesh)
  return mesh
}

// Merges every atlas sign in the scene into a few chunked meshes (one draw call per chunk).
export function bakeAtlasSigns(scene) {
  if (!atlas) return
  scene.updateMatrixWorld(true)
  const chunks = new Map()
  const doomed = []
  scene.traverse((o) => {
    if (o.isMesh && o.material === atlas.mat) {
      const wp = new Vector3().setFromMatrixPosition(o.matrixWorld)
      const key = `${Math.floor(wp.x / 40)}|${Math.floor(wp.z / 40)}|${Math.floor(wp.y / 6)}`
      if (!chunks.has(key)) chunks.set(key, [])
      chunks.get(key).push(o.geometry.clone().applyMatrix4(o.matrixWorld))
      doomed.push(o)
    }
  })
  for (const o of doomed) o.parent.remove(o)
  for (const geos of chunks.values()) {
    const merged = mergeGeometries(geos)
    if (!merged) continue
    const m = new Mesh(merged, atlas.mat)
    m.matrixAutoUpdate = false
    scene.add(m)
  }
}

// A dark airport sign with a lit text, optional arrow glyph ('<' '>' '^').
export function textSign(text, w, h, { bg = '#17181c', fg = '#ffffff', size = 0.62, arrow = null, align = 'center', radius = 0.12, border = null } = {}) {
  return canvasSign(w, h, (g, cw, ch) => {
    g.fillStyle = bg
    roundRect(g, 0, 0, cw, ch, ch * radius)
    g.fill()
    if (border) {
      g.strokeStyle = border
      g.lineWidth = ch * 0.05
      roundRect(g, ch * 0.03, ch * 0.03, cw - ch * 0.06, ch * 0.94, ch * radius)
      g.stroke()
    }
    g.fillStyle = fg
    g.font = `600 ${Math.round(ch * size)}px ${SIGN_FONT}`
    g.textBaseline = 'middle'
    const pad = ch * 0.35
    const textX = align === 'left' ? pad + (arrow ? ch * 0.9 : 0) : cw / 2 + (arrow ? ch * 0.4 : 0)
    g.textAlign = align === 'left' ? 'left' : 'center'
    g.fillText(text, textX, ch * 0.53)
    if (arrow) {
      g.font = `700 ${Math.round(ch * 0.7)}px ${SIGN_FONT}`
      g.textAlign = 'center'
      const ax = align === 'left' ? pad + ch * 0.35 : pad + ch * 0.2
      g.fillText({ '<': '←', '>': '→', '^': '↑', v: '↓' }[arrow] || arrow, ax, ch * 0.52)
    }
  })
}
export function roundRect(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2)
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

// Places a sign mesh in the world. yaw 0 faces +Z; Math.PI faces -Z; +PI/2 faces +X; -PI/2 faces -X.
export function placeSign(sign, x, y, z, yaw = 0, parent = null) {
  sign.position.set(x, y, z)
  sign.rotation.y = yaw
  ;(parent || bins.flat.parent || bins.flat).add(sign)
  return sign
}

export function bakeAll(scene) {
  const out = []
  for (const [key, bin] of Object.entries(bins)) {
    const baked = bake(bin, key === 'cast')
    baked.traverse((o) => {
      if (o.isMesh) {
        o.receiveShadow = true
        o.matrixAutoUpdate = false
      }
    })
    scene.add(baked)
    out.push(baked)
  }
  return out
}
