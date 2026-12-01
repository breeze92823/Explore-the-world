// Hidden snow globes (progressData.js GLOBES): 8 landside/terminal, 12 airside, 4 on board, 4 per city.
// All of them are drawn with three InstancedMeshes (base, glass, snowman), so they cost 3 draw calls in total.
// Walk into one to collect it (progress.collect). Found ones disappear for good; city globes only show in
// the city that is built. The radar perk (City guide) reports the nearest unfound globe.
import { CylinderGeometry, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial, Object3D, SphereGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CITY_SITE } from '../config.js'
import { CITY_CODES, GLOBES } from '../progressData.js'

const LIFT = 1.05 // m above the floor
const PICK = 1.45 // m pickup radius (3D, from the player's chest)

export function createCollectibles(scene, { progress, cityCode }) {
  // Every globe: { id, x, y, z, city }
  const list = []
  GLOBES.land.forEach(([x, y, z], i) => list.push({ id: `g-land-${i}`, x, y, z, city: null }))
  GLOBES.air.forEach(([x, y, z], i) => list.push({ id: `g-air-${i}`, x, y, z, city: null }))
  GLOBES.cabin.forEach(([x, y, z], i) => list.push({ id: `g-cabin-${i}`, x, y, z, city: null }))
  CITY_CODES.forEach((code, ci) => {
    const m = ci % 2 ? -1 : 1 // mirror every other city so the spots differ
    GLOBES.city.forEach(([x, z], i) => list.push({ id: `g-${code}-${i}`, x: CITY_SITE.x + x * m, y: CITY_SITE.y + 0.2, z: CITY_SITE.z + z, city: code }))
  })

  const base = mergeGeometries([new CylinderGeometry(0.2, 0.24, 0.14, 12).translate(0, -0.28, 0), new CylinderGeometry(0.17, 0.2, 0.06, 12).translate(0, -0.19, 0)])
  const glass = new SphereGeometry(0.27, 16, 12)
  const inner = mergeGeometries([new IcosahedronGeometry(0.075, 1).translate(0, -0.1, 0), new IcosahedronGeometry(0.055, 1).translate(0, 0.0, 0)])
  const mk = (geo, mat) => {
    const m = new InstancedMesh(geo, mat, list.length)
    m.instanceMatrix.setUsage(DynamicDrawUsage)
    m.frustumCulled = false // instances are spread over km; bounds would cover everything anyway
    scene.add(m)
    return m
  }
  const bases = mk(base, new MeshStandardMaterial({ color: '#c8202b', roughness: 0.35, metalness: 0.4, emissive: '#5a0a10', emissiveIntensity: 0.6 }))
  const globes = mk(glass, new MeshStandardMaterial({ color: '#bfe6ff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45, emissive: '#7fc8ff', emissiveIntensity: 0.9, depthWrite: false }))
  const snow = mk(inner, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.5 }))
  globes.renderOrder = 2

  const tmp = new Object3D()
  const hide = new Object3D()
  hide.scale.set(0, 0, 0)
  hide.updateMatrix()
  const visible = (g, code) => !progress.hasFound(g.id) && (!g.city || g.city === code)
  let radarT = 0

  function update(dt, t, p) {
    const code = cityCode()
    const cx = p.x
    const cy = p.y + 1.0
    const cz = p.z
    let nearest = Infinity
    list.forEach((g, i) => {
      if (!visible(g, code)) {
        bases.setMatrixAt(i, hide.matrix)
        globes.setMatrixAt(i, hide.matrix)
        snow.setMatrixAt(i, hide.matrix)
        return
      }
      const y = g.y + LIFT + Math.sin(t * 2 + i) * 0.08
      tmp.position.set(g.x, y, g.z)
      tmp.rotation.set(0, t * 0.8 + i, 0)
      tmp.scale.setScalar(1)
      tmp.updateMatrix()
      bases.setMatrixAt(i, tmp.matrix)
      globes.setMatrixAt(i, tmp.matrix)
      snow.setMatrixAt(i, tmp.matrix)
      const d = Math.hypot(g.x - cx, y - cy, g.z - cz)
      if (d < PICK) progress.collect(g.id)
      // radar: same area only (cabin pocket x 500..1500, city x > 1500, airport otherwise), not across floors
      const sameArea = (g.x > 1500) === (p.x > 1500) && (g.x > 500 && g.x < 1500) === (p.x > 500 && p.x < 1500) && Math.abs(g.y - p.y) < 4
      if (sameArea && d < nearest) nearest = d
    })
    bases.instanceMatrix.needsUpdate = true
    globes.instanceMatrix.needsUpdate = true
    snow.instanceMatrix.needsUpdate = true
    if ((radarT += dt) > 0.3) {
      radarT = 0
      progress.setRadar(progress.perk('radar') ? (nearest < Infinity ? `Globe ${Math.round(nearest)} m` : 'No globes on this floor') : '')
    }
  }

  return { list, update }
}
