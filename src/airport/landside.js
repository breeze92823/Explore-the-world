import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  SphereGeometry,
} from 'three'
import { RAPIER, addFixed } from '../physics.js'
import { mulberry32, paintSoftDot, toTexture } from '../textures.js'
import { playSfx } from '../audio.js'
import { FORECOURT, T } from './layout.js'
import { bevelBox, bins, box, canvasSign, col, cyl, mat, plane, tiledMat, textSign } from './kit.js'

// Everything outside the glass: ground, road with drop-off and taxi bays, pavement, bollards,
// trees, lamps, benches, a pond, parked and passing taxis, falling snow and the distant skyline.
const ROAD_Z0 = FORECOURT.roadZ0 + 1.5
const ROAD_Z1 = FORECOURT.roadZ1

const flatMat = (color, o = {}) => new MeshStandardMaterial({ color, flatShading: true, roughness: 0.95, ...o })
const treeLeaf = flatMat('#3f7a43')
const treeLeaf2 = flatMat('#2f6a3c')
const treeSnow = flatMat('#f1f5fb', { roughness: 1 })
const blobGeo = new IcosahedronGeometry(1, 1)

function jitter(geo, rand, amt) {
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + (rand() - 0.5) * amt), p.getY(i) * (1 + (rand() - 0.5) * amt), p.getZ(i) * (1 + (rand() - 0.5) * amt))
  geo.computeVertexNormals()
  return geo
}

export function tree(x, z, scale = 1, seed = 1, snowy = true) {
  const rand = mulberry32(seed * 977)
  const g = bins.cast
  const trunkH = 2.6 * scale
  cyl(0.22 * scale, trunkH, 'bark', x, trunkH / 2, z, { seg: 7, cast: true })
  const blobs = 4
  for (let i = 0; i < blobs; i++) {
    const r = (1.7 + rand() * 0.9) * scale
    const m = new Mesh(jitter(blobGeo.clone(), rand, 0.35), i % 2 ? treeLeaf2 : treeLeaf)
    m.scale.set(r, r * 0.82, r)
    m.position.set(x + (rand() - 0.5) * 1.6 * scale, trunkH + 1.0 * scale + i * 0.5 * scale + rand() * 0.5, z + (rand() - 0.5) * 1.6 * scale)
    m.updateMatrix()
    g.add(m)
    if (snowy) {
      const s = new Mesh(jitter(blobGeo.clone(), rand, 0.3), treeSnow)
      s.scale.set(r * 0.78, r * 0.38, r * 0.78)
      s.position.set(m.position.x, m.position.y + r * 0.55, m.position.z)
      g.add(s)
    }
  }
  addFixed(RAPIER.ColliderDesc.cylinder(trunkH / 2, 0.3 * scale), { x, y: trunkH / 2, z })
}

function lamp(x, z, h = 8, facing = 1) {
  cyl(0.13, h, 'steel', x, h / 2, z, { seg: 8, cast: true, col: true })
  cyl(0.24, 0.3, 'steelLight', x, 0.15, z, { seg: 8 }) // base collar
  box(0.16, 0.16, 2.2, 'steel', x, h, z + facing * 1.0)
  box(0.5, 0.12, 0.9, 'light', x, h - 0.12, z + facing * 2.0)
}

function bench(x, z, yaw = 0) {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const put = (w, h, d, m, ox, oy, oz) => bevelBox(w, h, d, m, x + ox * c + oz * s, oy, z - ox * s + oz * c, { yaw, r: 0.02 })
  put(2.0, 0.08, 0.5, 'wood', 0, 0.48, 0)
  put(2.0, 0.5, 0.07, 'wood', 0, 0.85, -0.28)
  put(0.1, 0.48, 0.5, 'steel', -0.9, 0.24, 0)
  put(0.1, 0.48, 0.5, 'steel', 0.9, 0.24, 0)
  col(1.0, 0.45, 0.3, x, 0.45, z, yaw)
}

function planter(x, z, w = 3, d = 1.2) {
  bevelBox(w, 0.7, d, 'offwhite', x, 0.35, z, { cast: true, col: true, r: 0.05 })
  const rand = mulberry32((x * 31 + z * 17) | 0)
  for (let i = 0; i < 3; i++) {
    const m = new Mesh(blobGeo, treeLeaf2)
    const r = 0.45 + rand() * 0.25
    m.scale.set(r * 1.4, r, r)
    m.position.set(x + (i - 1) * (w / 3.2), 0.95, z)
    m.updateMatrix()
    bins.flat.add(m)
  }
}

function taxiBody(color = 'taxi') {
  const g = new Group()
  const add = (geo, m, x, y, z) => {
    const me = new Mesh(geo, typeof m === 'string' ? mat(m) : m)
    me.position.set(x, y, z)
    me.castShadow = true
    g.add(me)
    return me
  }
  add(new BoxGeometry(4.6, 0.8, 1.9), color, 0, 0.78, 0)
  add(new BoxGeometry(2.4, 0.7, 1.7), 'taxi', -0.2, 1.5, 0)
  add(new BoxGeometry(2.3, 0.55, 1.74), 'glassTint', -0.2, 1.52, 0)
  add(new BoxGeometry(0.55, 0.2, 0.3), 'white', -0.2, 1.98, 0)
  add(new BoxGeometry(0.1, 0.18, 1.5), 'light', 2.28, 0.85, 0)
  add(new BoxGeometry(0.1, 0.16, 1.5), 'red_led', -2.28, 0.85, 0)
  add(new BoxGeometry(4.62, 0.06, 1.92), 'black', 0, 0.42, 0)
  const wheelGeo = new CylinderGeometry(0.38, 0.38, 0.28, 14)
  for (const [wx, wz] of [[1.45, 0.88], [-1.45, 0.88], [1.45, -0.88], [-1.45, -0.88]]) {
    const w = add(wheelGeo, 'rubber', wx, 0.38, wz)
    w.rotation.x = Math.PI / 2
  }
  return g
}

export function buildLandside(scene) {
  // ---- ground, road, pavement ------------------------------------------------------------
  addFixed(RAPIER.ColliderDesc.cuboid(600, 1, 600), { x: 0, y: -1, z: 0 }, null, { friction: 0.9 })
  plane(1400, 1400, tiledMat('snow', 1400, 1400, 8), 0, -0.04, 0)
  plane(1400, ROAD_Z1 - ROAD_Z0, tiledMat('asphalt', 1400, ROAD_Z1 - ROAD_Z0, 6), 0, 0.015, (ROAD_Z0 + ROAD_Z1) / 2)
  // pavement slab in front of the terminal (raised kerb)
  box(220, 0.14, ROAD_Z0, 'concrete', 0, 0.07, ROAD_Z0 / 2, { cast: false })
  plane(220, ROAD_Z0, tiledMat('pavers', 220, ROAD_Z0, 5), 0, 0.16, ROAD_Z0 / 2)
  col(110, 0.07, ROAD_Z0 / 2, 0, 0.07, ROAD_Z0 / 2)
  // far-side pavement and park
  plane(220, 6, tiledMat('pavers', 220, 6, 5), 0, 0.02, ROAD_Z1 + 3)
  box(220, 0.1, 0.3, 'concrete', 0, 0.05, ROAD_Z1 + 0.15)

  // markings
  const white = mat('white')
  for (let x = -100; x < 100; x += 8) {
    const m = new Mesh(new BoxGeometry(3.6, 0.02, 0.16), white)
    m.position.set(x, 0.05, 22.6)
    bins.flat.add(m)
  }
  box(220, 0.02, 0.18, 'yellow', 0, 0.05, ROAD_Z1 - 0.5)
  box(220, 0.02, 0.18, 'yellow', 0, 0.05, ROAD_Z1 - 0.9)
  // bays along the pavement side: drop-off (x -60..0) and taxi rank (x 0..60)
  for (let x = -60; x <= 60; x += 6) {
    box(0.14, 0.02, 4.4, 'white', x, 0.05, ROAD_Z0 + 2.4)
  }
  box(120, 0.02, 0.14, 'white', 0, 0.05, ROAD_Z0 + 4.6)
  const roadText = (text, x, z, w, h = 1.2) => {
    const s = canvasSign(w, h, (g, cw, ch) => {
      g.fillStyle = 'rgba(245,245,240,0.92)'
      g.font = `700 ${Math.round(ch * 0.9)}px Arial, sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(text, cw / 2, ch / 2)
    }, { pxPerM: 96, emissive: false })
    s.rotation.x = -Math.PI / 2
    s.position.set(x, 0.055, z)
    scene.add(s)
  }
  roadText('DROP-OFF', -36, ROAD_Z0 + 6.2, 7)
  roadText('TAXIS', 30, ROAD_Z0 + 6.2, 5)
  roadText('DROP-OFF', -52, ROAD_Z0 + 6.2, 7)
  // zebra crossing
  for (let i = 0; i < 9; i++) box(0.55, 0.02, 3.2, 'white', -12 + i * 1.0 - 4.5, 0.05, 26.8 + 0.0 - 0)

  // bollards along the kerb (white reflective band)
  for (let x = -86; x <= 86; x += 4) {
    if (x > -10 && x < 10) continue
    cyl(0.14, 0.95, 'black', x, 0.62, ROAD_Z0 - 0.5, { seg: 10, col: true })
    cyl(0.165, 0.1, 'white', x, 0.95, ROAD_Z0 - 0.5, { seg: 10 }) // reflective band, 2.5 cm proud (was 5 mm: z-fought)
  }
  // entrance floor mats on the pavement (pavers are at y 0.16) + steel drainage strips 10 cm shorter than the mat
  for (const dx of [-26, 0, 26]) {
    box(7, 0.03, 3, 'charcoal', dx, 0.175, 2.0)
    for (let i = 0; i < 6; i++) box(0.12, 0.06, 2.9, 'steelLight', dx - 3 + i * 1.2, 0.17, 2.0)
  }
  // round tree grates / circular mats in the pavement (like the reference)
  for (let x = -40; x <= 44; x += 12) {
    if (Math.abs(x) < 8 || Math.abs(Math.abs(x) - 26) < 5) continue
    cyl(0.9, 0.05, 'woodDark', x, 0.16, 6.2, { seg: 20 })
  }

  // lamps, trees, benches, planters
  for (let x = -80; x <= 80; x += 20) lamp(x, ROAD_Z1 + 1.4, 8, -1)
  for (let x = -70; x <= 70; x += 14) tree(x + (x % 3), ROAD_Z1 + 7 + (Math.abs(x) % 5), 1.0 + (Math.abs(x) % 3) * 0.12, Math.abs(x) + 3)
  for (let x = -100; x <= 100; x += 20) tree(x, ROAD_Z1 + 22 + (Math.abs(x) % 7), 1.4, Math.abs(x) + 7)
  for (let x = -28; x <= 28; x += 28) bench(x, ROAD_Z1 + 3.6, 0)
  for (const x of [-60, 60, 76, -76]) planter(x, 4.5)
  // snowy hedges along the far kerb
  for (let x = -90; x <= 90; x += 3) {
    if (x > -20 && x < 20) continue
    const m = new Mesh(blobGeo, treeLeaf)
    m.scale.set(1.6, 0.8, 0.9)
    m.position.set(x, 0.6, ROAD_Z1 + 5.6)
    m.updateMatrix()
    bins.flat.add(m)
  }
  // pond with a little low wall
  cyl(7, 0.2, 'concrete', -52, 0.1, ROAD_Z1 + 14, { seg: 32 })
  cyl(6.4, 0.22, 'teal', -52, 0.12, ROAD_Z1 + 14, { seg: 32 })
  // bus shelter
  {
    const sx = 44
    const sz = ROAD_Z1 + 2.5
    box(7, 0.12, 2.6, 'steel', sx, 3.0, sz, { cast: true })
    for (const dx of [-3.4, 3.4]) box(0.12, 3, 0.12, 'steel', sx + dx, 1.5, sz - 1.1, { col: true })
    box(7, 2.4, 0.06, 'glassTint', sx, 1.6, sz - 1.25)
    bench(sx, sz - 0.6, 0)
    const s = textSign('Bus · Saltmere City', 3.6, 0.5, { bg: '#c8202b', size: 0.6 })
    s.position.set(sx, 2.7, sz + 1.32)
    scene.add(s)
  }

  // ---- distant skyline: old hangar, tower, apron buildings -------------------------------------
  const far = new Group()
  const hangar = new Mesh(new CylinderGeometry(22, 22, 70, 24, 1, false, 0, Math.PI), new MeshStandardMaterial({ color: '#d7dde6', roughness: 0.8, side: 2 }))
  hangar.rotation.z = Math.PI / 2
  hangar.position.set(-150, 0, -20)
  hangar.scale.set(1, 1, 0.55)
  far.add(hangar)
  const tower = new Group()
  const shaft = new Mesh(new CylinderGeometry(3, 4, 55, 12), mat('concrete'))
  shaft.position.y = 27
  const cab = new Mesh(new CylinderGeometry(7, 5, 6, 12), mat('glassTint'))
  cab.position.y = 58
  const cap = new Mesh(new CylinderGeometry(7.6, 7.6, 0.8, 12), mat('white'))
  cap.position.y = 61.4
  tower.add(shaft, cab, cap)
  tower.position.set(140, 0, -60)
  far.add(tower)
  for (const [bx, bz, bw, bh, bd] of [[-210, 90, 40, 24, 22], [-160, 120, 30, 18, 20], [190, 100, 48, 30, 24], [120, 130, 30, 20, 20], [0, 190, 60, 26, 26], [-60, 170, 34, 16, 20]]) {
    const b = new Mesh(new BoxGeometry(bw, bh, bd), new MeshStandardMaterial({ color: '#cfd6e0', roughness: 0.85 }))
    b.position.set(bx, bh / 2, bz)
    far.add(b)
    const roof = new Mesh(new BoxGeometry(bw + 0.6, 1.2, bd + 0.6), treeSnow)
    roof.position.set(bx, bh + 0.5, bz)
    far.add(roof)
  }
  scene.add(far)

  // ---- parked taxis + passing traffic ----------------------------------------------------------
  const cars = []
  const makeCar = (x, z, dir, color) => {
    const car = taxiBody(color)
    car.position.set(x, 0, z)
    car.rotation.y = dir > 0 ? 0 : Math.PI
    scene.add(car)
    return car
  }
  for (const x of [8, 20, 32]) {
    makeCar(x, ROAD_Z0 + 2.4, 1, 'taxi')
    col(2.3, 0.8, 0.95, x, 0.8, ROAD_Z0 + 2.4)
  }
  const carColors = ['taxi', 'red', 'blue', 'white', 'green']
  for (let i = 0; i < 5; i++) {
    const dir = i % 2 ? -1 : 1
    const car = makeCar(-140 + i * 60, dir > 0 ? 25.5 : 19.6, dir, carColors[i])
    cars.push({ car, dir, speed: 6.5 + (i % 3) * 1.6, lastNear: false })
  }

  // ---- snow --------------------------------------------------------------------------------------
  const count = 1100
  const geo = new BufferGeometry()
  const pos = new Float32Array(count * 3)
  const rand = mulberry32(99)
  const R = 45
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rand() - 0.5) * R * 2
    pos[i * 3 + 1] = rand() * 30
    pos[i * 3 + 2] = (rand() - 0.5) * R * 2
  }
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  const snowMat = new PointsMaterial({ size: 0.22, map: toTexture(paintSoftDot(), { srgb: true }), transparent: true, depthWrite: false, opacity: 0.85, color: '#ffffff' })
  const snow = new Points(geo, snowMat)
  snow.frustumCulled = false
  scene.add(snow)
  const drift = (i) => Math.sin(i * 12.9898) * 0.5

  function update(dt, t, focus) {
    for (const c of cars) {
      c.car.position.x += c.dir * c.speed * dt
      if (c.car.position.x > 160) c.car.position.x = -160
      if (c.car.position.x < -160) c.car.position.x = 160
      const near = Math.hypot(c.car.position.x - focus.x, c.car.position.z - focus.z) < 22
      if (near && !c.lastNear) playSfx('taxi-pass', { x: c.car.position.x, y: 1, z: c.car.position.z })
      c.lastNear = near
    }
    // no snow once you are past the terminal back wall (airside concourse) or in the cabin pocket
    snow.visible = !(focus.x > 500 || focus.z < T.zB)
    if (!snow.visible) return
    const a = geo.attributes.position
    for (let i = 0; i < count; i++) {
      let x = a.getX(i)
      let y = a.getY(i) - dt * (1.6 + (i % 5) * 0.25)
      let z = a.getZ(i)
      x += dt * (0.5 + drift(i)) * (1 + Math.sin(t * 0.7 + i) * 0.5)
      if (y < 0) y += 30
      // wrap around the player in x and z
      const fx = focus.x
      const fz = focus.z
      if (x - fx > R) x -= R * 2
      else if (x - fx < -R) x += R * 2
      if (z - fz > R) z -= R * 2
      else if (z - fz < -R) z += R * 2
      if (x > T.x0 && x < T.x1 && z > T.zB && z < 9.5 && y < T.H) y = 55 // none falls inside the terminal
      a.setXYZ(i, x, y, z)
    }
    a.needsUpdate = true
  }
  return { update, cars }
}
