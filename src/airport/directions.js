import { DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Shape, ShapeGeometry, Vector3, Color, Euler } from 'three'
import { DOORS, ESC, T } from './layout.js'

// Blue guidance chevrons painted on the floor along a route that flows toward the destination.
const MAX = 36
const SPACING = 2.4

export function buildRoute(from, target) {
  const pts = [{ x: from.x, y: from.y, z: from.z }]
  const push = (x, y, z) => pts.push({ x, y, z })
  const onGroundOutside = from.y < 3 && from.z > 0.5
  const targetUpper = target.y > 3
  const fromUpper = from.y > 3
  if (target.x > 500 || from.x > 500) return [pts[0], { x: target.x, y: target.y, z: target.z }]
  if (onGroundOutside && target.z < 0.5) {
    const door = DOORS.reduce((a, b) => (Math.abs(b - from.x) < Math.abs(a - from.x) ? b : a), DOORS[0])
    push(door, 0, 12)
    push(door, 0, 3)
    push(door, 0, -5)
  }
  if (!fromUpper && targetUpper) {
    push(ESC.xs[0], 0, ESC.zBottom + 4)
    push(ESC.xs[0], 0, ESC.zBottom + 0.5)
    push(ESC.xs[0], T.UP, T.mezzZ - 0.6)
    push(ESC.xs[0], T.UP, T.mezzZ - 3)
  }
  if (fromUpper && !targetUpper) {
    push(ESC.xs[1], T.UP, T.mezzZ - 1)
    push(ESC.xs[1], 0, ESC.zBottom + 1)
  }
  if (target.z < T.zB - 4) {
    if (pts[pts.length - 1].z > T.zB) {
      push(0, T.UP, -62.5)
      push(0, T.UP, -76)
    }
    if (Math.abs(target.x) > 4) push(0, T.UP, target.z)
  }
  push(target.x, target.y, target.z)
  return pts
}

export function createDirections(scene) {
  const shape = new Shape()
  shape.moveTo(-0.5, -0.25)
  shape.lineTo(0, 0.3)
  shape.lineTo(0.5, -0.25)
  shape.lineTo(0.5, -0.55)
  shape.lineTo(0, -0.0)
  shape.lineTo(-0.5, -0.55)
  shape.closePath()
  const geo = new ShapeGeometry(shape)
  geo.rotateX(-Math.PI / 2) // lies flat, tip points to -Z
  const mat = new MeshBasicMaterial({ color: new Color('#3b9bff').multiplyScalar(1.5), side: DoubleSide, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })
  const mesh = new InstancedMesh(geo, mat, MAX)
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  mesh.visible = false
  scene.add(mesh)
  let route = null
  let on = false
  const m4 = new Matrix4()
  const q = new Quaternion()
  const up = new Vector3(0, 1, 0)
  const s = new Vector3()
  const p = new Vector3()
  const hideM = new Matrix4().makeScale(0, 0, 0)

  function setRoute(r) {
    route = r
  }
  function setOn(v) {
    on = v
    mesh.visible = v
  }
  function update(dt, t, player) {
    if (!on || !route || route.length < 2) {
      mesh.visible = false
      return
    }
    mesh.visible = true
    // route starts at the player: rebuild first node each frame
    const pts = route.slice()
    pts[0] = { x: player.x, y: player.y, z: player.z }
    // drop reached waypoints
    while (pts.length > 2 && Math.hypot(pts[1].x - player.x, pts[1].z - player.z) < 2.5 && Math.abs(pts[1].y - player.y) < 2) {
      pts.splice(1, 1)
      route.splice(1, 1)
    }
    let remaining = (t * 2.2) % SPACING
    let i = 0
    let seg = 0
    let placed = 0
    while (seg < pts.length - 1 && placed < MAX) {
      const a = pts[seg]
      const b = pts[seg + 1]
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z))
      while (remaining < len && placed < MAX) {
        const f = remaining / (len || 1)
        const fade = Math.min(1, Math.max(0, (placed + 0.5 - (remaining < SPACING ? 0 : 0)) / 2))
        p.set(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f + 0.06, a.z + (b.z - a.z) * f)
        q.setFromAxisAngle(up, yaw)
        const pulse = 0.8 + 0.25 * Math.sin(t * 5 - placed * 0.7)
        s.set(pulse, 1, pulse)
        m4.compose(p, q, s)
        mesh.setMatrixAt(placed, m4)
        placed++
        remaining += SPACING
      }
      remaining -= len
      seg++
    }
    for (let k = placed; k < MAX; k++) mesh.setMatrixAt(k, hideM)
    mesh.instanceMatrix.needsUpdate = true
  }
  return { setRoute, setOn, update, get on() { return on } }
}
