import { BoxGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RAPIER, addFixed } from '../physics.js'
import { playSfx, addEmitter } from '../audio.js'
import { DOORS, DOOR_W, ESC, STAIRS, T } from './layout.js'
import { ball, bevelBox, bins, box, col, colBox, cyl, disc, mat, plane, slab, tiledMat } from './kit.js'

// The terminal shell: floors, the upper (security) floor, glass front and side walls, roof,
// escalators (animated steps that carry the player), stairs and the sliding entrance doors.
const { x0, x1, zF, zB, H, UP, mezzZ } = T
const W = x1 - x0
const SLOPE_RUN = ESC.zBottom - ESC.zTop
const THETA = Math.atan2(UP, SLOPE_RUN)
const SLOPE_LEN = Math.hypot(SLOPE_RUN, UP)
const STEP_PITCH = 0.4 // m along the slope per step
const RISE = STEP_PITCH * Math.sin(THETA)
const RUN = STEP_PITCH * Math.cos(THETA)

function ceiling(m, x, y, z, w, d, parent = bins.flat) {
  const p = new Mesh(new PlaneGeometry(w, d), m)
  p.rotation.x = Math.PI / 2
  p.position.set(x, y, z)
  parent.add(p)
  return p
}

function rampCollider(hx, hy, x, y, z, theta, lenHalf) {
  const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), theta)
  addFixed(RAPIER.ColliderDesc.cuboid(hx, hy, lenHalf), { x, y, z }, { x: q.x, y: q.y, z: q.z, w: q.w }, { friction: 0.2 })
}

export function buildTerminal(scene) {
  const anim = { doors: [], escalators: [] }

  // ---- Floors ----------------------------------------------------------------------------
  plane(W, -zB, tiledMat('floor', W, -zB, 3), 0, 0.03, zB / 2)
  // upper floor slab (collider + visuals)
  slab('concrete', x0, UP - T.slab, zB, x1, UP, mezzZ, { cast: true })
  colBox(x0, UP - T.slab, zB, x1, UP, mezzZ)
  plane(W, mezzZ - zB, tiledMat('floor', W, mezzZ - zB, 3), 0, UP + 0.02, (mezzZ + zB) / 2)
  // security flooring (dark carpet) where the lanes are
  plane(60, 14, tiledMat('carpet', 60, 14, 2), 0, UP + 0.04, -53.5)

  // ---- Walls -----------------------------------------------------------------------------
  // west / east: low solid panel + glass curtain wall with mullions
  for (const sx of [x0, x1]) {
    const inward = sx === x0 ? 1 : -1
    box(0.5, 1.0, -zB, 'wall', sx, 0.5, zB / 2, { cast: true })
    box(0.5, 1.0, mezzZ - zB, 'wall', sx, UP + 0.5, (zB + mezzZ) / 2, { cast: true })
    // glass sits 1 cm above the sill and 2 cm under the top beam so no face is flush with a frame face
    box(0.12, H - 1.03, -zB, 'glass', sx, 1.01 + (H - 1.03) / 2, zB / 2)
    for (let z = zB; z <= 0.01; z += 5.5) box(0.2, H, 0.2, 'glassFrame', sx - inward * 0.05, H / 2, z, { cast: true })
    box(0.3, 0.3, -zB, 'glassFrame', sx, H - 0.14, zB / 2, { cast: true }) // top 1 cm above the wall tops
    box(0.2, 0.18, -zB, 'glassFrame', sx - inward * 0.05, UP + 0.9, zB / 2)
    colBox(sx - 0.3, 0, zB, sx + 0.3, H + 1, 0)
  }
  // back wall (solid, warm panels) with timber cladding on the upper floor
  // ground floor wall is solid; the upper floor has an 12 m wide opening at x = 0 into the airside concourse (phase 2)
  box(W, UP, 0.5, 'wall', 0, UP / 2, zB, { cast: true, col: true })
  for (const [a, b] of [[x0, -6], [6, x1]]) {
    box(b - a, H - UP, 0.5, 'wall', (a + b) / 2, (H + UP) / 2, zB, { cast: true, col: true })
    box(b - a - 0.2, 6, 0.1, 'slats', (a + b) / 2, UP + 3.4, zB + 0.3)
  }
  box(12, H - UP - 5.2, 0.5, 'wall', 0, H - (H - UP - 5.2) / 2, zB, { cast: true })
  // front glass facade with door openings
  const gap = DOOR_W / 2
  const spans = []
  let cursor = x0
  for (const dx of DOORS) {
    spans.push([cursor, dx - gap])
    cursor = dx + gap
  }
  spans.push([cursor, x1])
  for (const [a, b] of spans) {
    box(b - a, 1.0, 0.4, 'wall', (a + b) / 2, 0.5, zF, { cast: true })
    box(b - a, H - 1.03, 0.1, 'glass', (a + b) / 2, 1.01 + (H - 1.03) / 2, zF)
    colBox(a, 0, zF - 0.3, b, H + 1, zF + 0.3)
    for (let x = Math.ceil(a / 3) * 3; x <= b; x += 3) if (x > a + 0.3 && x < b - 0.3) box(0.14, H, 0.22, 'glassFrame', x, H / 2, zF, { cast: true })
  }
  // transoms + door headers
  for (const y of [UP - 0.3, 4.2, H - 0.2]) box(W + 0.04, 0.18, 0.24, 'glassFrame', 0, y, zF, { cast: true }) // 2 cm past the glass ends
  for (const dx of DOORS) {
    box(DOOR_W, H - 4.23, 0.1, 'glass', dx, 4.21 + (H - 4.23) / 2, zF)
    box(0.2, 4.2, 0.28, 'glassFrame', dx - gap, 2.1, zF, { cast: true })
    box(0.2, 4.2, 0.28, 'glassFrame', dx + gap, 2.1, zF, { cast: true })
    // sliding door panels (animated)
    const make = (side) => {
      const g = new Group()
      g.position.set(dx, 0, zF + 0.12)
      const pw = gap
      const glass = new Mesh(new BoxGeometry(pw - 0.05, 4.1, 0.08), mat('glassTint'))
      glass.position.set(side * (pw / 2), 2.05, 0)
      const frame = new Mesh(new BoxGeometry(0.08, 4.1, 0.14), mat('steelLight'))
      frame.position.set(side * (pw - 0.08), 2.05, 0) // inset so its faces never meet the door frame's
      const top = new Mesh(new BoxGeometry(pw, 0.1, 0.14), mat('steelLight'))
      top.position.set(side * (pw / 2), 4.1, 0)
      const bottom = new Mesh(new BoxGeometry(pw, 0.1, 0.14), mat('steelLight'))
      bottom.position.set(side * (pw / 2), 0.1, 0)
      g.add(glass, frame, top, bottom)
      scene.add(g)
      return g
    }
    const left = make(-1)
    const right = make(1)
    // sensor housing over the opening
    box(DOOR_W + 0.4, 0.35, 0.4, 'charcoal', dx, 4.35, zF, { cast: true })
    box(0.5, 0.12, 0.08, 'green_led', dx, 4.32, zF + 0.22)
    anim.doors.push({ x: dx, left, right, open: 0, was: false, panel: gap - 0.13 }) // stops 3 cm short of the frame, not flush
    addEmitter('doors', { x: dx, y: 2, z: zF })
  }

  // ---- Canopy over the forecourt, columns ---------------------------------------------------
  slab('white', x0 - 2, 9.6, zF - 0.04, x1 + 2, 10.4, 9.5, { cast: true })
  ceiling(tiledMat('slats', W + 4, 9.5, 2.6), 0, 9.58, 4.75)
  box(W + 4.1, 0.5, 0.3, 'offwhite', 0, 10.1, 9.55, { cast: true })
  for (let x = x0 + 4; x <= x1 - 3; x += 8) {
    cyl(0.28, 9.6, 'white', x, 4.8, 8.4, { seg: 14, cast: true, col: true })
    cyl(0.42, 0.25, 'steelLight', x, 0.12, 8.4, { seg: 14 })
    cyl(0.36, 0.14, 'steelLight', x, 9.45, 8.4, { seg: 14 }) // collar under the canopy
  }
  // recessed lights under the canopy (flat discs: only the underside is ever seen)
  for (let x = x0 + 3; x < x1; x += 4) for (const z of [2.4, 6.4]) disc(0.22, 10, 'light', x, 9.57, z)

  // ---- Roof + upper ceiling --------------------------------------------------------------------
  // hall skylight (glass) with steel beams + white louvres
  const skyD = -mezzZ
  box(W, 0.1, skyD, 'glass', 0, H, mezzZ / 2)
  for (let x = x0 + 0.1; x <= x1 + 0.01; x += 6) box(0.35, 0.8, skyD, 'steel', x, H - 0.42, mezzZ / 2, { cast: true }) // top 2 cm under the frame beams
  for (let z = 0; z >= mezzZ - 0.01; z -= 4.5) box(W, 0.28, 0.24, 'steel', 0, H - 0.5, z, { cast: true })
  for (let z = -0.5; z > mezzZ; z -= 1.5) box(W, 0.04, 0.55, 'white', 0, H - 0.95, z)
  // front and rear edge beams, a timber soffit band at the front
  box(W, 1.4, 0.4, 'steel', 0, H - 0.2, zF, { cast: true })
  // upper level ceiling (slats) with hanging linear lights
  ceiling(tiledMat('slats', W, -zB + mezzZ, 2.6), 0, H - 0.02, (zB + mezzZ) / 2)
  for (let z = zB + 3; z < mezzZ; z += 5.2) {
    for (let x = -42; x <= 42; x += 12) box(7, 0.08, 0.35, 'lightCool', x + (z % 2 ? 3 : 0), H - 0.35, z)
  }
  box(W, 0.6, 0.5, 'steel', 0, H - 0.3, mezzZ, { cast: true })
  // roof collider so the chase camera never leaves the building
  colBox(x0 - 2, H + 0.3, zB - 1, x1 + 2, H + 1.0, 9.5)
  colBox(x0 - 2, 10.4, zF, x1 + 2, 10.8, 9.5)

  // ---- Ground floor ceiling under the upper floor + lights ---------------------------------
  ceiling(mat('white'), 0, UP - T.slab - 0.01, (zB + mezzZ) / 2, W, mezzZ - zB)
  for (let z = zB + 3; z < mezzZ - 1; z += 4.5) for (let x = -44; x <= 44; x += 6) disc(0.22, 10, 'light', x, UP - T.slab - 0.025, z)
  // structural columns on the slab edge: bevelled shaft with a base plinth and a capital
  for (const x of [-42, -30, -18, -10, 16, 26, 36, 44]) {
    const cz = mezzZ + 0.5
    bevelBox(0.7, 6.4, 0.7, 'white', x, 3.4, cz, { cast: true, r: 0.06 }) // 0.2 .. 6.6, runs up into the slab
    box(0.9, 0.25, 0.9, 'steelLight', x, 0.125, cz, { cast: true })
    box(0.88, 0.25, 0.88, 'steelLight', x, 6.425, cz) // capital, top 6.55 (ceiling is at 6.59)
    col(0.35, UP / 2, 0.35, x, UP / 2, cz)
  }
  // glass balustrade along the upper floor edge, with openings for the escalators and stairs
  const edge = [
    [x0, -ESC.xs[1] - 4.5],
    [4.5, STAIRS.x - STAIRS.w / 2],
    [STAIRS.x + STAIRS.w / 2, x1],
  ]
  for (const [a, b] of edge) {
    box(b - a - 0.1, 0.97, 0.06, 'glassTint', (a + b) / 2, UP + 0.615, mezzZ + 0.15) // 1 cm into the base rail, 5 cm short each end
    box(b - a, 0.07, 0.18, 'steelLight', (a + b) / 2, UP + 1.12, mezzZ + 0.15)
    box(b - a, 0.14, 0.2, 'steelLight', (a + b) / 2, UP + 0.07, mezzZ + 0.15)
    colBox(a, UP, mezzZ + 0.05, b, UP + 3, mezzZ + 0.3)
  }

  // ---- Escalators ----------------------------------------------------------------------------
  // Each step: dark tread + riser with a yellow edge strip (vertex colours, one shared material, so the
  // three escalators still cost three draw calls). The strip is narrower than the tread so no side faces meet.
  const tint = (g, hex) => {
    const c = new Color(hex)
    const a = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b }
    g.setAttribute('color', new Float32BufferAttribute(a, 3))
    return g
  }
  const stepGeo = mergeGeometries([
    tint(new BoxGeometry(ESC.tread - 0.04, 0.05, RUN).translate(0, -0.025, RUN / 2), '#2a2c31'),
    tint(new BoxGeometry(ESC.tread - 0.04, RISE, 0.03).translate(0, -RISE / 2 - 0.0, RUN - 0.015), '#2a2c31'),
    tint(new BoxGeometry(ESC.tread - 0.08, 0.012, 0.05).translate(0, 0.006, RUN - 0.04), '#f7b500'),
  ])
  const stepMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.7 })
  const pos = new Vector3()
  const identityQ = new Quaternion()
  const one = new Vector3(1, 1, 1)
  const zero = new Vector3(0, 0, 0)
  const m4 = new Matrix4()
  const nSteps = Math.ceil(SLOPE_LEN / STEP_PITCH) + 2
  const nVec = new Vector3(0, Math.cos(THETA), Math.sin(THETA)) // surface normal (up and toward the hall)
  ESC.xs.forEach((ex, idx) => {
    const dir = ESC.dirs[idx]
    const half = ESC.tread / 2
    // ramp collider: top face sits just under the steps
    const mid = new Vector3(ex, UP / 2 - 0.09, (ESC.zBottom + ESC.zTop) / 2)
    mid.addScaledVector(nVec, -0.1)
    rampCollider(half, 0.1, mid.x, mid.y, mid.z, THETA, SLOPE_LEN / 2 + 0.2)
    // steps
    const mesh = new InstancedMesh(stepGeo, stepMat, nSteps)
    mesh.frustumCulled = false
    scene.add(mesh)
    anim.escalators.push({ x: ex, dir, mesh })
    // side balustrades: skirt, glass, handrail
    for (const sd of [-1, 1]) {
      const sx = ex + sd * (half + ESC.wall / 2)
      // skirt, glass and handrail sit in the slope's tilted frame; world positions via `up`, merged into the
      // bins (they were 3 loose meshes per side). Body is bevelled; the rail is a rubber strip proud of it.
      const mz = (ESC.zBottom + ESC.zTop) / 2
      const up = (ly) => [sx, UP / 2 + ly * Math.cos(THETA), mz + ly * Math.sin(THETA)]
      bevelBox(ESC.wall, 0.5, SLOPE_LEN + 0.6, 'steelLight', ...up(0), { rx: THETA, r: 0.04 })
      box(0.06, 0.85, SLOPE_LEN + 0.2, 'glassTint', ...up(0.6), { rx: THETA })
      box(0.2, 0.1, SLOPE_LEN + 0.6, 'rubber', ...up(1.08), { rx: THETA })
      // wall collider (tall so nobody jumps out)
      const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), THETA)
      addFixed(RAPIER.ColliderDesc.cuboid(ESC.wall / 2, 1.2, SLOPE_LEN / 2 + 0.2), { x: sx, y: UP / 2 + 0.8, z: (ESC.zBottom + ESC.zTop) / 2 }, { x: q.x, y: q.y, z: q.z, w: q.w })
    }
    // comb plates at both ends
    box(ESC.tread, 0.06, 0.9, 'steelLight', ex, 0.04, ESC.zBottom + 0.35)
    box(ESC.tread, 0.06, 0.9, 'steelLight', ex, UP + 0.03, mezzZ - 0.35)
    addEmitter('escalator', { x: ex, y: UP / 2, z: (ESC.zBottom + ESC.zTop) / 2 })
    // direction chevrons on the plates
    const col2 = dir === 'up' ? 'green_led' : 'red_led'
    box(0.35, 0.02, 0.35, col2, ex, 0.08, ESC.zBottom + 0.9, { rx: 0 })
    box(0.35, 0.02, 0.35, col2, ex, UP + 0.08, mezzZ - 0.9)
  })
  // newel walls between/around the bank at the top and bottom
  for (const ez of [ESC.zBottom + 0.3, mezzZ - 0.2]) {
    const yBase = ez > -30 ? 0 : UP
    for (const x of [ESC.xs[0] - 1.5, ESC.xs[2] + 1.5]) bevelBox(0.4, 1.3, 0.8, 'steelLight', x, yBase + 0.65, ez, { r: 0.04 })
  }

  // ---- Stairs --------------------------------------------------------------------------------
  const stairX = STAIRS.x
  const stairSteps = Math.round(UP / 0.2)
  const sRun = (STAIRS.zBottom - STAIRS.zTop) / stairSteps
  for (let i = 0; i < stairSteps; i++) {
    const topY = (i + 1) * 0.2
    box(STAIRS.w, 0.2, sRun, 'offwhite', stairX, topY - 0.1, STAIRS.zBottom - sRun * (i + 0.5), { cast: i % 2 === 0 })
    if (i % 2 === 0) box(STAIRS.w - 0.06, 0.03, 0.06, 'yellow', stairX, topY + 0.005, STAIRS.zBottom - sRun * i - 0.04)
  }
  const sTheta = Math.atan2(UP, STAIRS.zBottom - STAIRS.zTop)
  const sLen = Math.hypot(STAIRS.zBottom - STAIRS.zTop, UP)
  {
    const mz = (STAIRS.zBottom + STAIRS.zTop) / 2
    const n = new Vector3(0, Math.cos(sTheta), Math.sin(sTheta))
    const c = new Vector3(stairX, UP / 2 - 0.08, mz).addScaledVector(n, -0.1)
    rampCollider(STAIRS.w / 2, 0.1, c.x, c.y, c.z, sTheta, sLen / 2 + 0.1)
  }
  for (const sd of [-1, 1]) {
    const sx = stairX + sd * (STAIRS.w / 2 + 0.1)
    const smz = (STAIRS.zBottom + STAIRS.zTop) / 2
    const sUp = (ly) => [sx, UP / 2 + ly * Math.cos(sTheta), smz + ly * Math.sin(sTheta)]
    box(0.06, 1.0, sLen, 'glassTint', ...sUp(0.6), { rx: sTheta })
    box(0.08, 0.08, sLen, 'steelLight', ...sUp(1.12), { rx: sTheta })
    const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), sTheta)
    addFixed(RAPIER.ColliderDesc.cuboid(0.12, 1.2, sLen / 2), { x: sx, y: UP / 2 + 0.9, z: (STAIRS.zBottom + STAIRS.zTop) / 2 }, { x: q.x, y: q.y, z: q.z, w: q.w })
  }
  // wall closing the gap between the escalator bank and the stairs at ground level is not needed (open hall).

  // ---- Animation + carry ---------------------------------------------------------------------
  const carry = { x: 0, y: 0, z: 0 }
  function update(dt, t, player, extraMovers = []) {
    // escalator steps
    for (const e of anim.escalators) {
      const sign = e.dir === 'up' ? 1 : -1
      const off = (((t * ESC.speed * sign) % STEP_PITCH) + STEP_PITCH) % STEP_PITCH
      for (let i = 0; i < nSteps; i++) {
        const s = i * STEP_PITCH + off - STEP_PITCH
        if (s < -0.001 || s > SLOPE_LEN + 0.001) {
          m4.compose(pos.set(e.x, -50, 0), identityQ, zero)
        } else {
          const z = ESC.zBottom - s * Math.cos(THETA)
          const y = s * Math.sin(THETA) - 0.09
          m4.compose(pos.set(e.x, y, z), identityQ, one)
        }
        e.mesh.setMatrixAt(i, m4)
      }
      e.mesh.instanceMatrix.needsUpdate = true
    }
    // carry the player when standing on an escalator
    carry.x = carry.y = carry.z = 0
    player.onEscalator = false
    const p = player.position
    if (p.z < ESC.zBottom + 0.2 && p.z > ESC.zTop - 0.2 && p.y > -0.1) {
      const idx = ESC.xs.findIndex((ex) => Math.abs(p.x - ex) < ESC.tread / 2)
      const surfaceY = (ESC.zBottom - p.z) * Math.tan(THETA)
      if (idx >= 0 && player.grounded && Math.abs(p.y - surfaceY) < 0.9) {
        const sign = ESC.dirs[idx] === 'up' ? 1 : -1
        carry.z = -Math.cos(THETA) * ESC.speed * sign
        player.onEscalator = true
      }
    }
    player.carry = carry
    // sliding doors: open when anybody (player or npc) is near
    for (const d of anim.doors) {
      let near = Math.abs(p.x - d.x) < 6 && p.z > -4 && p.z < 7
      for (const m of extraMovers) if (!near && Math.abs(m.x - d.x) < 5 && m.z > -4 && m.z < 6) near = true
      if (near !== d.was) {
        d.was = near
        playSfx(near ? 'door-open' : 'door-close', { x: d.x, y: 2, z: 0 })
      }
      d.open += ((near ? 1 : 0) - d.open) * Math.min(1, dt * 3.2)
      const slide = d.open * d.panel
      d.left.position.x = d.x - slide
      d.right.position.x = d.x + slide
    }
  }

  return { update, anim, carry }
}
