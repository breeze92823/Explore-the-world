import { BoxGeometry, BufferAttribute, Color, CanvasTexture, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Sprite, SpriteMaterial, SphereGeometry, SRGBColorSpace } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../textures.js'
import { makeSuitcase } from './props.js'
import { T } from './layout.js'

// Blocky staff and passengers: uniforms, santa/pillbox hats, idle breathing and head tracking, walking
// passengers with rolling suitcases, seated pose, and speech bubbles.
const UNIFORMS = {
  navy: ['#1d2c52', '#162040', '#f2f2f2'],
  blue: ['#2f6fb5', '#233f6e', '#ffffff'],
  lightblue: ['#8fc0e8', '#23406a', '#ffffff'],
  red: ['#d01f2e', '#2a2a33', '#ffe9b0'],
  green: ['#1f7a4c', '#2a2a2a', '#ffffff'],
  white: ['#f2f2ef', '#3a3a44', '#d01f2e'],
  brown: ['#7a4a2a', '#2c2420', '#f3e0c0'],
}
const SKINS = ['#f2c79a', '#e0a878', '#c68a5c', '#8d5a3a', '#f6d9bd', '#6b4429']
const HAIRS = ['#2a1a10', '#5b3a1e', '#c9a14a', '#101010', '#8a2a1a', '#d9d9d9']
const PASSENGER_SHIRTS = ['#e0524a', '#3b82d6', '#f0b429', '#4caf7a', '#9b59b6', '#ff8a65', '#26a69a', '#ec6fa5']

const geo = {
  torso: new BoxGeometry(0.52, 0.66, 0.28),
  head: new BoxGeometry(0.3, 0.3, 0.3),
  arm: new BoxGeometry(0.14, 0.62, 0.14),
  leg: new BoxGeometry(0.2, 0.78, 0.2),
  hair: new BoxGeometry(0.32, 0.12, 0.32),
  cone: new ConeGeometry(0.17, 0.34, 10),
  brim: new CylinderGeometry(0.19, 0.19, 0.06, 12),
  ball: new SphereGeometry(0.05, 8, 6),
  pill: new CylinderGeometry(0.14, 0.17, 0.13, 12),
  tie: new BoxGeometry(0.07, 0.3, 0.02),
}
const matCache = new Map()
const mt = (c, o = {}) => {
  const k = c + JSON.stringify(o)
  if (!matCache.has(k)) matCache.set(k, new MeshStandardMaterial({ color: c, roughness: 0.7, ...o }))
  return matCache.get(k)
}
const faceTex = []
function faceMat(skin, kind) {
  const k = `${skin}${kind}`
  if (matCache.has(k)) return matCache.get(k)
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  g.fillStyle = skin
  g.fillRect(0, 0, 64, 64)
  g.fillStyle = '#1b1b1b'
  g.fillRect(18, 26, 6, 8)
  g.fillRect(40, 26, 6, 8)
  g.strokeStyle = '#6a2a2a'
  g.lineWidth = 3
  g.beginPath()
  if (kind === 0) g.arc(32, 40, 10, 0.15 * Math.PI, 0.85 * Math.PI)
  else {
    g.moveTo(24, 46)
    g.lineTo(40, 46)
  }
  g.stroke()
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  const skinM = mt(skin)
  const m = [skinM, skinM, skinM, skinM, new MeshStandardMaterial({ map: tex, roughness: 0.8 }), skinM]
  matCache.set(k, m)
  return m
}

const vcMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })
const _c = new Color()
// Part geometries merged per limb with vertex colours: 7 meshes per person instead of 16 (draw calls).
function part(items) {
  const geos = items.map(([g, color, x, y, z, rx = 0]) => {
    const c = g.clone()
    if (rx) c.rotateX(rx)
    c.translate(x, y, z)
    _c.set(color)
    const n = c.attributes.position.count
    const arr = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      arr[i * 3] = _c.r
      arr[i * 3 + 1] = _c.g
      arr[i * 3 + 2] = _c.b
    }
    c.setAttribute('color', new BufferAttribute(arr, 3))
    return c.index ? c.toNonIndexed() : c
  })
  return mergeGeometries(geos)
}

export function makeHumanoid(opts = {}) {
  const rand = opts.rand || Math.random
  const [shirt, pants, accent] = opts.uniform ? UNIFORMS[opts.uniform] : [opts.shirt || PASSENGER_SHIRTS[Math.floor(rand() * PASSENGER_SHIRTS.length)], opts.pants || '#2b3345', '#ffffff']
  const skin = SKINS[Math.floor(rand() * SKINS.length)]
  const hair = HAIRS[Math.floor(rand() * HAIRS.length)]
  const root = new Group()
  const body = new Group()
  root.add(body)
  const mesh = (g, m, parent, x = 0, y = 0, z = 0) => {
    const me = new Mesh(g, m)
    me.position.set(x, y, z)
    me.castShadow = false
    parent.add(me)
    return me
  }
  const legGeo = part([[geo.leg, pants, 0, -0.39, 0], [new BoxGeometry(0.22, 0.08, 0.3), '#141414', 0, -0.78, 0.04]])
  const legL = new Group()
  const legR = new Group()
  legL.position.set(-0.11, 0.8, 0)
  legR.position.set(0.11, 0.8, 0)
  mesh(legGeo, vcMat, legL)
  mesh(legGeo, vcMat, legR)
  body.add(legL, legR)
  const torsoItems = [[geo.torso, shirt, 0, 1.13, 0]]
  if (opts.uniform) torsoItems.push([geo.tie, accent, 0, 1.15, 0.145], [new BoxGeometry(0.1, 0.04, 0.02), '#d9b24a', 0.14, 1.3, 0.146])
  const torso = mesh(part(torsoItems), vcMat, body)
  const armGeo = part([[geo.arm, shirt, 0, -0.29, 0], [new BoxGeometry(0.13, 0.13, 0.13), skin, 0, -0.64, 0]])
  const armL = new Group()
  const armR = new Group()
  armL.position.set(-0.34, 1.42, 0)
  armR.position.set(0.34, 1.42, 0)
  mesh(armGeo, vcMat, armL)
  mesh(armGeo, vcMat, armR)
  body.add(armL, armR)
  const head = new Group()
  head.position.set(0, 1.6, 0)
  body.add(head)
  mesh(geo.head, faceMat(skin, Math.floor(rand() * 2)), head, 0, 0.17, 0)
  const gear = [[geo.hair, hair, 0, 0.33, -0.01]]
  if (opts.hat === 'pillbox') gear.push([geo.pill, '#d01f2e', 0.02, 0.4, 0])
  else if (opts.hat) gear.push([geo.brim, '#ffffff', 0, 0.37, 0], [geo.cone, '#d01f2e', 0, 0.55, -0.02, -0.18], [geo.ball, '#ffffff', 0, 0.7, -0.09])
  mesh(part(gear), vcMat, head)
  // far LOD: the whole body merged in rest pose (1 draw call instead of 7), used beyond ~16 m
  const lodItems = [
    [geo.leg, pants, -0.11, 0.41, 0], [geo.leg, pants, 0.11, 0.41, 0],
    [new BoxGeometry(0.22, 0.08, 0.3), '#141414', -0.11, 0.02, 0.04], [new BoxGeometry(0.22, 0.08, 0.3), '#141414', 0.11, 0.02, 0.04],
    ...torsoItems,
    [geo.arm, shirt, -0.34, 1.13, 0], [geo.arm, shirt, 0.34, 1.13, 0],
    [new BoxGeometry(0.13, 0.13, 0.13), skin, -0.34, 0.78, 0], [new BoxGeometry(0.13, 0.13, 0.13), skin, 0.34, 0.78, 0],
    [geo.head, skin, 0, 1.77, 0],
    ...gear.map(([g, c, x, y, z, rx]) => [g, c, x, y + 1.6, z, rx]),
  ]
  const lod = new Mesh(part(lodItems), vcMat)
  lod.visible = false
  root.add(lod)
  root.userData = { legL, legR, armL, armR, head, body, torso, lod }
  return root
}

function bubbleSprite(text) {
  const c = document.createElement('canvas')
  const g = c.getContext('2d')
  const font = '600 34px Fredoka, "Segoe UI", sans-serif'
  g.font = font
  const words = text.split(' ')
  const lines = []
  let line = ''
  for (const w of words) {
    const t = line ? `${line} ${w}` : w
    if (g.measureText(t).width > 460 && line) {
      lines.push(line)
      line = w
    } else line = t
  }
  lines.push(line)
  c.width = 520
  c.height = 40 + lines.length * 42 + 30
  const g2 = c.getContext('2d')
  g2.fillStyle = 'rgba(33,26,18,0.92)'
  g2.beginPath()
  g2.roundRect(0, 0, c.width, c.height - 20, 22)
  g2.fill()
  g2.beginPath()
  g2.moveTo(c.width / 2 - 14, c.height - 21)
  g2.lineTo(c.width / 2 + 14, c.height - 21)
  g2.lineTo(c.width / 2, c.height - 2)
  g2.fill()
  g2.font = font
  g2.fillStyle = '#fff'
  g2.textAlign = 'center'
  g2.textBaseline = 'middle'
  lines.forEach((l, i) => g2.fillText(l, c.width / 2, 30 + i * 42))
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  const s = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }))
  const h = 0.62 * (c.height / 150)
  s.scale.set(h * (c.width / c.height), h, 1)
  s.renderOrder = 20
  return s
}

export function createNpcs(scene, list) {
  const rand = mulberry32(4242)
  const npcs = []
  for (const spec of list) {
    const root = makeHumanoid({ ...spec, rand })
    const y = spec.y ?? 0
    const g = new Group()
    g.add(root)
    g.position.set(spec.x, y, spec.z)
    g.rotation.y = spec.yaw || 0
    scene.add(g)
    const npc = { spec, g, root, speaking: 0, bubble: null, walk: spec.walk || null, wp: 0, phase: rand() * 6.28, y, speed: 1.2 + rand() * 0.5, baseYaw: spec.yaw || 0, bag: null }
    if (spec.type === 'passenger' && spec.bag) {
      npc.bag = makeSuitcase(['#c8202b', '#2f6fe0', '#1f8a4c', '#444', '#e08a1f', '#9b59b6'][Math.floor(rand() * 6)], 0.9)
      scene.add(npc.bag)
    }
    if (spec.pose === 'seated') {
      const u = root.userData
      u.legL.rotation.x = -Math.PI / 2
      u.legR.rotation.x = -Math.PI / 2
      root.position.y = -0.32
      u.legL.position.y = 0.86
      u.legR.position.y = 0.86
    }
    spec.__npc = npc
    npcs.push(npc)
  }
  const tmp = { x: 0, z: 0 }
  function say(npc, text) {
    if (npc.bubble) {
      npc.g.remove(npc.bubble)
      npc.bubble.material.map.dispose()
    }
    npc.bubble = bubbleSprite(text)
    npc.bubble.position.set(0, 2.45, 0)
    npc.g.add(npc.bubble)
    npc.speaking = 4.5
  }
  function update(dt, t, player) {
    for (const n of npcs) {
      const u = n.root.userData
      const dx = player.x - n.g.position.x
      const dz = player.z - n.g.position.z
      const dist = Math.hypot(dx, dz)
      const sameFloor = Math.abs(player.y - n.y) < 3
      // distance culling: skip animation work for far NPCs
      if (dist > 35) {
        n.g.visible = false
        continue
      }
      n.g.visible = true
      const far = dist > 16 && n.spec.pose !== 'seated' && n.speaking <= 0
      if (far !== n.far) {
        n.far = far
        u.lod.visible = far
        u.body.visible = !far
      }
      if (far && !n.walk) continue
      let moving = false
      if (n.walk) {
        const target = n.walk[n.wp]
        const wx = target[0] - n.g.position.x
        const wz = target[1] - n.g.position.z
        const wd = Math.hypot(wx, wz)
        if (wd < 0.4) n.wp = (n.wp + 1) % n.walk.length
        else {
          const sp = n.speed
          n.g.position.x += (wx / wd) * sp * dt
          n.g.position.z += (wz / wd) * sp * dt
          const want = Math.atan2(wx, wz)
          const diff = Math.atan2(Math.sin(want - n.g.rotation.y), Math.cos(want - n.g.rotation.y))
          n.g.rotation.y += diff * Math.min(1, dt * 6)
          moving = true
        }
      }
      const ph = t * 6.2 * (n.speed / 1.3) + n.phase
      if (moving) {
        const s = Math.sin(ph)
        u.legL.rotation.x = s * 0.6
        u.legR.rotation.x = -s * 0.6
        u.armL.rotation.x = -s * 0.5
        u.armR.rotation.x = n.bag ? -0.35 : s * 0.5
        u.body.position.y = Math.abs(Math.cos(ph)) * 0.04
      } else if (n.spec.pose !== 'seated') {
        const b = Math.sin(t * 1.6 + n.phase)
        u.legL.rotation.x *= 0.85
        u.legR.rotation.x *= 0.85
        u.armL.rotation.x = b * 0.03
        u.armR.rotation.x = -b * 0.03
        u.body.position.y = 0
        u.torso.scale.y = 1 + b * 0.012
      }
      // staff: look at the player when close, wave when very close
      if (!n.walk && sameFloor && dist < 7 && n.spec.type === 'staff') {
        const rel = Math.atan2(dx, dz) - n.g.rotation.y
        const d = Math.atan2(Math.sin(rel), Math.cos(rel))
        u.head.rotation.y += (Math.max(-1, Math.min(1, d)) - u.head.rotation.y) * Math.min(1, dt * 5)
        if (dist < 3.5 && n.speaking <= 0) u.armR.rotation.x = -2.4 + Math.sin(t * 7 + n.phase) * 0.25
      } else u.head.rotation.y *= 0.9
      if (n.bag) {
        const yaw = n.g.rotation.y
        n.bag.position.set(n.g.position.x + Math.sin(yaw) * 0.5 - Math.cos(yaw) * 0.45, n.y, n.g.position.z + Math.cos(yaw) * 0.5 + Math.sin(yaw) * 0.45)
        n.bag.rotation.y = yaw
      }
      if (n.speaking > 0) {
        n.speaking -= dt
        if (n.speaking <= 0 && n.bubble) {
          n.g.remove(n.bubble)
          n.bubble.material.map.dispose()
          n.bubble = null
        }
        // keep the bubble upright, scaled by distance, always readable
      }
    }
  }
  return { npcs, update, say }
}

export function walkers(rand, count, boxes, y = 0) {
  // random passengers walking loops around given rectangles [{x0,x1,z0,z1}] (each walker keeps one path)
  const out = []
  for (let i = 0; i < count; i++) {
    const b = boxes[i % boxes.length]
    const pts = []
    const n = 4 + Math.floor(rand() * 3)
    for (let k = 0; k < n; k++) pts.push([b.x0 + rand() * (b.x1 - b.x0), b.z0 + rand() * (b.z1 - b.z0)])
    out.push({ type: 'passenger', x: pts[0][0], z: pts[0][1], y, yaw: 0, walk: pts, bag: rand() < 0.7 })
  }
  return out
}
