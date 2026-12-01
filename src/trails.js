// Footstep trails (cosmetics from the Journey > Style tab): sparkles, hearts, jet stream, snowflakes. One
// Points object with a small fixed pool shared by the local player and everyone else, so all trails together
// are a single draw call and nothing is allocated per frame.
import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial } from 'three'

const N = 360
const KINDS = {
  'trail-sparkle': { color: '#ffe680', life: 0.9, size: 0.34, rise: 0.6, spread: 0.35, rate: 22 },
  'trail-hearts': { color: '#ff5f8f', life: 1.1, size: 0.38, rise: 0.9, spread: 0.25, rate: 14 },
  'trail-jet': { color: '#9fe3ff', life: 1.6, size: 0.46, rise: 0.1, spread: 0.12, rate: 26 },
  'trail-snow': { color: '#ffffff', life: 1.3, size: 0.32, rise: -0.25, spread: 0.45, rate: 20 },
}

export function createTrails(scene) {
  const pos = new Float32Array(N * 3)
  const col = new Float32Array(N * 3)
  const life = new Float32Array(N) // 1 -> 0
  const size = new Float32Array(N)
  const vel = new Float32Array(N * 3)
  const decay = new Float32Array(N)
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('color', new BufferAttribute(col, 3))
  geo.setAttribute('life', new BufferAttribute(life, 1))
  geo.setAttribute('size', new BufferAttribute(size, 1))
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    vertexShader: `attribute float life; attribute float size; varying float vLife; varying vec3 vCol;
      void main() { vLife = life; vCol = color; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = life > 0.0 ? size * (0.4 + 0.6 * life) * 420.0 / max(0.5, -mv.z) : 0.0; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vLife; varying vec3 vCol;
      void main() { vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard;
        float core = smoothstep(0.5, 0.15, r); float a = core * vLife; gl_FragColor = vec4(mix(vCol, vec3(1.0), smoothstep(0.25, 0.0, r) * 0.6), a); }`,
  })
  const pts = new Points(geo, mat)
  pts.frustumCulled = false
  pts.renderOrder = 3
  scene.add(pts)
  const c = new Color()
  let next = 0

  function spawn(x, y, z, k) {
    const i = next
    next = (next + 1) % N
    pos[i * 3] = x + (Math.random() - 0.5) * k.spread
    pos[i * 3 + 1] = y + 0.15 + Math.random() * 0.5
    pos[i * 3 + 2] = z + (Math.random() - 0.5) * k.spread
    vel[i * 3] = (Math.random() - 0.5) * 0.3
    vel[i * 3 + 1] = k.rise * (0.6 + Math.random() * 0.8)
    vel[i * 3 + 2] = (Math.random() - 0.5) * 0.3
    c.set(k.color)
    col[i * 3] = c.r
    col[i * 3 + 1] = c.g
    col[i * 3 + 2] = c.b
    life[i] = 1
    size[i] = k.size * (0.7 + Math.random() * 0.6)
    decay[i] = 1 / k.life
  }

  // emitters: [{ x, y, z, speed, kind, acc }] (acc is kept on the emitter object between frames)
  function update(dt, emitters) {
    for (const e of emitters) {
      const k = KINDS[e.kind]
      if (!k || e.speed < 1) continue
      e.acc = (e.acc || 0) + dt * k.rate
      while (e.acc >= 1) {
        e.acc -= 1
        spawn(e.x, e.y, e.z, k)
      }
    }
    for (let i = 0; i < N; i++) {
      if (life[i] <= 0) continue
      life[i] = Math.max(0, life[i] - dt * decay[i])
      pos[i * 3] += vel[i * 3] * dt
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt
    }
    geo.attributes.position.needsUpdate = true
    geo.attributes.life.needsUpdate = true
    geo.attributes.color.needsUpdate = true
    geo.attributes.size.needsUpdate = true
  }
  return { update }
}
