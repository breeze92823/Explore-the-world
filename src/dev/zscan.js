import { Raycaster, Vector3 } from 'three'

// Dev-only tools (loaded from main.js inside `import.meta.env.DEV`, never shipped):
//
//   __zscan(opts)  finds Z-fighting candidates: pairs of same-facing, axis-aligned triangles with
//                  different materials that overlap in the same plane (within `eps` metres).
//                  Each cluster is then ray-tested so hidden faces (inside furniture, under
//                  floors) are reported separately from conflicts a player can actually see.
//                  opts: { box: [x0,y0,z0,x1,y1,z1] world-space filter, eps = 0.006,
//                          verify = true, list = 40 }
//                  Rotated/yawed faces are not covered.
//   __drawStats()  last frame's draw calls / triangles (all passes: shadow + scene + post).

const AX = [
  [1, 2],
  [0, 2],
  [0, 1],
]
const mkey = (m) => [m.type, m.color?.getHexString?.(), m.map?.uuid?.slice(0, 4), m.opacity, m.transparent ? 1 : 0, m.side].join('|')
const mdesc = (m) => `${m.type.replace('Mesh', '').replace('Material', '')}:${m.color ? m.color.getHexString() : '-'}${m.map ? '+map' : ''}${m.transparent ? '~' + m.opacity : ''}`
const comp = (v, a) => (a === 0 ? v.x : a === 1 ? v.y : v.z)

function inTri(x, y, p) {
  const d1 = (x - p[2]) * (p[1] - p[3]) - (p[0] - p[2]) * (y - p[3])
  const d2 = (x - p[4]) * (p[3] - p[5]) - (p[2] - p[4]) * (y - p[5])
  const d3 = (x - p[0]) * (p[5] - p[1]) - (p[4] - p[0]) * (y - p[1])
  if (Math.abs(d1) < 1e-9 || Math.abs(d2) < 1e-9 || Math.abs(d3) < 1e-9) return false
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))
}
function samples(p) {
  const cx = (p[0] + p[2] + p[4]) / 3
  const cy = (p[1] + p[3] + p[5]) / 3
  return [[cx, cy], [(cx + p[0]) / 2, (cy + p[1]) / 2], [(cx + p[2]) / 2, (cy + p[3]) / 2], [(cx + p[4]) / 2, (cy + p[5]) / 2]]
}
function overlaps(A, B) {
  if (A.umax <= B.umin || B.umax <= A.umin || A.vmax <= B.vmin || B.vmax <= A.vmin) return false
  for (const [x, y] of samples(A.p)) if (inTri(x, y, B.p)) return true
  for (const [x, y] of samples(B.p)) if (inTri(x, y, A.p)) return true
  return false
}

export function zscan(scene, { box = null, eps = 0.006, verify = true, list = 40 } = {}) {
  const t0 = performance.now()
  scene.updateMatrixWorld(true)
  const tris = []
  const v = [new Vector3(), new Vector3(), new Vector3()]
  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes.position) return
    const mat = Array.isArray(o.material) ? o.material[0] : o.material
    const p = o.geometry.attributes.position
    const idx = o.geometry.index
    const n = idx ? idx.count : p.count
    const both = mat.side === 2
    for (let i = 0; i < n; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, idx ? idx.getX(i + k) : i + k).applyMatrix4(o.matrixWorld)
      const e1x = v[1].x - v[0].x, e1y = v[1].y - v[0].y, e1z = v[1].z - v[0].z
      const e2x = v[2].x - v[0].x, e2y = v[2].y - v[0].y, e2z = v[2].z - v[0].z
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x
      const L = Math.hypot(nx, ny, nz)
      if (L < 1e-9) continue
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz)
      const mx = Math.max(ax, ay, az)
      if (mx / L < 0.99995) continue
      const a = mx === ax ? 0 : mx === ay ? 1 : 2
      const sg = [nx, ny, nz][a] > 0 ? 1 : -1
      const [ua, va] = AX[a]
      const c = (comp(v[0], a) + comp(v[1], a) + comp(v[2], a)) / 3
      const pts = [comp(v[0], ua), comp(v[0], va), comp(v[1], ua), comp(v[1], va), comp(v[2], ua), comp(v[2], va)]
      const umin = Math.min(pts[0], pts[2], pts[4]), umax = Math.max(pts[0], pts[2], pts[4])
      const vmin = Math.min(pts[1], pts[3], pts[5]), vmax = Math.max(pts[1], pts[3], pts[5])
      if ((umax - umin) * (vmax - vmin) < 1e-5) continue
      if (box) {
        const lo = [0, 0, 0], hi = [0, 0, 0]
        lo[a] = hi[a] = c
        lo[ua] = umin; hi[ua] = umax; lo[va] = vmin; hi[va] = vmax
        if (hi[0] < box[0] || lo[0] > box[3] || hi[1] < box[1] || lo[1] > box[4] || hi[2] < box[2] || lo[2] > box[5]) continue
      }
      for (const s of both ? [1, -1] : [sg]) tris.push({ a, s, c, umin, umax, vmin, vmax, p: pts, mk: mkey(mat), md: mdesc(mat), tr: !!mat.transparent })
    }
  })

  const buckets = new Map()
  tris.forEach((t, i) => {
    const k = `${t.a}|${t.s}|${Math.round(t.c / 0.01)}`
    let b = buckets.get(k)
    if (!b) buckets.set(k, (b = []))
    b.push(i)
  })
  const pairs = []
  const CELL = 4
  for (const [k, ids] of buckets) {
    const [a, s, r] = k.split('|')
    const all = ids.concat(buckets.get(`${a}|${s}|${+r + 1}`) || [])
    const grid = new Map()
    const big = []
    for (const i of all) {
      const t = tris[i]
      const cu0 = Math.floor(t.umin / CELL), cu1 = Math.floor(t.umax / CELL), cv0 = Math.floor(t.vmin / CELL), cv1 = Math.floor(t.vmax / CELL)
      if ((cu1 - cu0 + 1) * (cv1 - cv0 + 1) > 64) { big.push(i); continue }
      for (let u = cu0; u <= cu1; u++) for (let w = cv0; w <= cv1; w++) {
        const gk = u * 100003 + w
        let l = grid.get(gk)
        if (!l) grid.set(gk, (l = []))
        l.push(i)
      }
    }
    const seen = new Set()
    const test = (i, j) => {
      if (i === j) return
      const A = tris[i], B = tris[j]
      if (Math.abs(A.c - B.c) > eps || A.mk === B.mk) return
      const key = i < j ? i * 1e6 + j : j * 1e6 + i
      if (seen.has(key)) return
      seen.add(key)
      if (overlaps(A, B)) pairs.push([i, j])
    }
    for (const l of grid.values()) for (let x = 0; x < l.length; x++) for (let y = x + 1; y < l.length; y++) test(l[x], l[y])
    for (const i of big) for (const j of all) test(i, j)
  }

  // cluster into ~1 m spots per material pair
  const spots = new Map()
  for (const [i, j] of pairs) {
    const A = tris[i], B = tris[j]
    const [ua, va] = AX[A.a]
    const pos = [0, 0, 0]
    pos[A.a] = (A.c + B.c) / 2
    pos[ua] = (Math.max(A.umin, B.umin) + Math.min(A.umax, B.umax)) / 2
    pos[va] = (Math.max(A.vmin, B.vmin) + Math.min(A.vmax, B.vmax)) / 2
    const key = [A.a, A.s, Math.round(pos[0]), Math.round(pos[1]), Math.round(pos[2]), [A.md, B.md].sort().join('<>')].join('|')
    let e = spots.get(key)
    if (!e) spots.set(key, (e = { axis: 'xyz'[A.a], s: A.s, n: 0, pos, mats: [A.md, B.md].sort(), dcMm: 0, tr: A.tr || B.tr, visible: null }))
    e.n++
    e.dcMm = Math.max(e.dcMm, Math.abs(A.c - B.c) * 1000)
  }
  const out = [...spots.values()].sort((x, y) => y.n - x.n)

  if (verify) {
    // A conflict counts as visible when, seen from 5 cm in front of the plane, the first opaque
    // surface is at the plane (not hidden behind something) AND that viewpoint is not inside a
    // solid (a face pressed against a slab or the floor can never be seen).
    const rc = new Raycaster()
    const dir = new Vector3()
    const org = new Vector3()
    const nrm = new Vector3()
    const saved = new Map()
    scene.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material) || o.material.transparent || saved.has(o.material)) return
      saved.set(o.material, o.material.side)
    })
    const opaque = (h) => h.object.isMesh && !h.object.material.transparent
    for (const e of out) {
      const ai = 'xyz'.indexOf(e.axis)
      dir.set(0, 0, 0)
      dir.setComponent(ai, -e.s)
      org.fromArray(e.pos).addScaledVector(dir, -0.05)
      if (org.y < 0.005) { e.visible = false; continue } // beneath the floor
      rc.set(org, dir)
      rc.far = 0.2
      const hits = rc.intersectObject(scene, true).filter(opaque)
      e.visible = hits.length > 0 && Math.abs(hits[0].distance - 0.05) < 0.004
      if (!e.visible) continue
      // inside-a-solid test: nearest surface away from the plane must not be a back face
      for (const m of saved.keys()) m.side = 2
      rc.set(org, dir.negate())
      rc.far = 3
      const away = rc.intersectObject(scene, true).filter(opaque)
      for (const [m, s] of saved) m.side = s
      if (away.length && away[0].face) {
        nrm.copy(away[0].face.normal).transformDirection(away[0].object.matrixWorld)
        if (nrm.dot(dir) > 0) e.visible = false // dir is now the outward normal; same-side normal = back face
      }
    }
  }
  const visible = out.filter((e) => e.visible)
  const fmt = (e) => `${e.n}x ${e.axis}${e.s > 0 ? '+' : '-'} @(${e.pos.map((q) => q.toFixed(1)).join(',')}) ${e.dcMm.toFixed(1)}mm ${e.mats.join(' <> ')}${e.visible ? '  VISIBLE' : ''}`
  return {
    ms: Math.round(performance.now() - t0),
    axisAlignedTris: tris.length,
    candidatePairs: pairs.length,
    spots: out.length,
    visibleSpots: verify ? visible.length : 'n/a',
    visibleExact: verify ? visible.filter((e) => e.dcMm < 0.1).length : 'n/a',
    list: (verify ? visible : out).slice(0, list).map(fmt),
    all: out,
  }
}

export function installDevTools(renderer, scene) {
  renderer.info.autoReset = false
  const last = { calls: 0, triangles: 0 }
  window.__zscan = (opts) => zscan(scene, opts)
  window.__drawStats = () => ({ ...last })
  // called once per frame, after postfx.render()
  return () => {
    last.calls = renderer.info.render.calls
    last.triangles = renderer.info.render.triangles
    renderer.info.reset()
  }
}
