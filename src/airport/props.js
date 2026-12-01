import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three'

const cache = new Map()
const m = (c, o = {}) => {
  const k = c + JSON.stringify(o)
  if (!cache.has(k)) cache.set(k, new MeshStandardMaterial({ color: c, roughness: 0.55, ...o }))
  return cache.get(k)
}
const bx = (w, h, d) => new BoxGeometry(w, h, d)

// A hard-shell rolling suitcase, origin at the floor under its centre, 0.62 m tall, handle up.
export function makeSuitcase(color = '#1f8a4c', scale = 1) {
  const g = new Group()
  const body = new Mesh(bx(0.46, 0.62, 0.24), m(color, { roughness: 0.4 }))
  body.position.y = 0.4
  g.add(body)
  for (let i = -2; i <= 2; i++) {
    const rib = new Mesh(bx(0.02, 0.58, 0.255), m(color, { roughness: 0.3 }))
    rib.position.set(i * 0.085, 0.4, 0)
    rib.scale.set(1, 1, 1)
    rib.material = m(shade(color), { roughness: 0.35 })
    g.add(rib)
  }
  for (const sy of [0.12, 0.68]) {
    const cap = new Mesh(bx(0.48, 0.07, 0.26), m('#f0e6cf'))
    cap.position.y = sy
    g.add(cap)
  }
  for (const sx of [-0.18, 0.18]) {
    const wheel = new Mesh(new CylinderGeometry(0.035, 0.035, 0.03, 8), m('#111'))
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(sx, 0.04, -0.06)
    g.add(wheel)
    const rail = new Mesh(bx(0.014, 0.32, 0.014), m('#999', { metalness: 0.8 }))
    rail.position.set(sx * 0.55, 0.88, 0.0)
    g.add(rail)
  }
  const grip = new Mesh(bx(0.24, 0.025, 0.04), m('#222'))
  grip.position.set(0, 1.05, 0)
  g.add(grip)
  const tag = new Mesh(bx(0.08, 0.14, 0.01), m('#c8202b'))
  tag.position.set(0.15, 0.62, 0.125)
  g.add(tag)
  g.scale.setScalar(scale)
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  return g
}
function shade(hex) {
  const n = parseInt(hex.slice(1), 16)
  const f = (v) => Math.max(0, Math.floor(v * 0.75))
  return `#${[f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

export function makeTray() {
  const g = new Group()
  const base = new Mesh(bx(0.6, 0.03, 0.4), m('#3b8fb5', { transparent: true, opacity: 0.85 }))
  g.add(base)
  for (const [sx, sz, w, d] of [[0, 0.2, 0.6, 0.02], [0, -0.2, 0.6, 0.02], [0.3, 0, 0.02, 0.4], [-0.3, 0, 0.02, 0.4]]) {
    const r = new Mesh(bx(w, 0.05, d), m('#2b6f90'))
    r.position.set(sx, 0.03, sz)
    g.add(r)
  }
  return g
}

// Swaps a makeSuitcase() group's shell colour (body = child 0, the five ribs = children 1-5). Cosmetic
// suitcases from the Journey > Style tab (progress.js); materials come from the shared cache.
export function recolorSuitcase(g, color) {
  const kids = g.children
  if (kids[0]?.isMesh) kids[0].material = m(color, { roughness: 0.4 })
  for (let i = 1; i <= 5; i++) if (kids[i]?.isMesh) kids[i].material = m(shade(color), { roughness: 0.35 })
}
