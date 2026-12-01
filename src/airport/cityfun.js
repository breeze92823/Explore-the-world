// Things to do at the destination (built with the city street, cleared on Fly Again):
//   - a souvenir stall on the plaza (city items, coins only; food gives buffs, see progress.decorate),
//   - a postcard photo spot (collect the city's postcard once: coins + flyer points),
//   - a sprint tour: run through rings up the street against the clock (coins once per visit, best under par
//     pays more). Interactables carry their own prompt()/use(), so game.js stays generic.
import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TorusGeometry } from 'three'
import { CITIES, CITY_SITE } from '../config.js'
import { TOUR } from '../progressData.js'
import { gameEvent } from '../events.js'
import { playSfx } from '../audio.js'

const Y = CITY_SITE.y + 0.2 // pavement height in the city (city.js)

function signTex(text, bg, fg) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = bg
  g.fillRect(0, 0, 512, 128)
  g.strokeStyle = fg
  g.lineWidth = 8
  g.strokeRect(8, 8, 496, 112)
  g.fillStyle = fg
  g.font = '700 56px Fredoka, system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 256, 68)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

export function createCityFun({ scene, ctx, hud, progress, openShop, earn, toast, setObjective, player }) {
  let built = null

  function clear() {
    if (!built) return
    tourStop(false)
    scene.remove(built.root)
    built.root.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose()
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
    for (let i = ctx.interactables.length - 1; i >= 0; i--) if (built.ids.has(ctx.interactables[i].id)) ctx.interactables.splice(i, 1)
    built = null
  }

  function build(code) {
    clear()
    const style = CITIES[code] || {}
    const name = style.name || code
    const root = new Group()
    root.position.set(CITY_SITE.x, 0, CITY_SITE.z)
    const ids = new Set()
    const add = (geo, color, x, y, z, o = {}) => {
      const m = new Mesh(geo, new MeshStandardMaterial({ color, roughness: 0.6, ...o }))
      m.position.set(x, y, z)
      m.castShadow = true
      root.add(m)
      return m
    }
    const awn = style.awnings?.[0] || '#c8202b'

    // --- souvenir stall (plaza, west side) ---
    const sx = -11
    const sz = -17
    add(new BoxGeometry(3.2, 1.05, 1.2), '#7a4a2a', sx, Y + 0.53, sz)
    add(new BoxGeometry(3.4, 0.08, 1.4), '#e9dcc0', sx, Y + 1.1, sz)
    for (const dx of [-1.5, 1.5]) add(new CylinderGeometry(0.05, 0.05, 2.4, 8), '#3a2a1a', sx + dx, Y + 1.2, sz - 0.5)
    add(new BoxGeometry(3.6, 0.16, 1.8), awn, sx, Y + 2.45, sz + 0.1)
    const s1 = add(new PlaneGeometry(2.8, 0.7), '#ffffff', sx, Y + 2.9, sz + 0.5, { map: signTex('Souvenirs', awn, '#ffffff'), emissive: '#ffffff', emissiveIntensity: 0.25 })
    s1.material.emissiveMap = s1.material.map
    for (let i = 0; i < 5; i++) add(new BoxGeometry(0.32, 0.32, 0.32), ['#ffd23b', '#2a8ad6', '#3aaa6a', '#ff6fb1', '#f4f4f0'][i], sx - 1.2 + i * 0.6, Y + 1.32, sz + (i % 2 ? 0.2 : -0.15))
    const stallId = `cityfun-stall-${code}`
    ids.add(stallId)
    ctx.interactables.push({
      id: stallId,
      kind: 'custom',
      x: CITY_SITE.x + sx,
      y: Y + 1.3,
      z: CITY_SITE.z + sz + 1.4,
      radius: 2.6,
      prompt: () => ({ object: `${name} souvenirs`, verb: 'Browse' }),
      use: () => openShop({ id: `city-${code}`, name: `${name} Souvenirs`, items: progress.souvenirs(code) }),
    })

    // --- postcard photo spot (plaza, east side) ---
    const px = 9
    const pz = -14
    add(new CylinderGeometry(1.1, 1.1, 0.04, 28), '#ffd23b', px, Y + 0.03, pz, { emissive: '#7a5a00', emissiveIntensity: 0.4 })
    for (const a of [0, 2.1, 4.2]) {
      const leg = add(new CylinderGeometry(0.025, 0.025, 1.4, 6), '#22252b', px + Math.sin(a) * 0.25 - 1.6, Y + 0.68, pz + Math.cos(a) * 0.25)
      leg.rotation.set(Math.cos(a) * 0.18, 0, -Math.sin(a) * 0.18)
    }
    add(new BoxGeometry(0.34, 0.24, 0.2), '#22252b', px - 1.6, Y + 1.45, pz)
    const s2 = add(new PlaneGeometry(2.2, 0.55), '#ffffff', px, Y + 2.3, pz - 1.3, { map: signTex('Photo spot', '#1b3d6b', '#ffd23b'), emissive: '#ffffff', emissiveIntensity: 0.25 })
    s2.material.emissiveMap = s2.material.map
    add(new CylinderGeometry(0.05, 0.05, 2.1, 8), '#22252b', px, Y + 1.05, pz - 1.35)
    const photoId = `cityfun-photo-${code}`
    ids.add(photoId)
    ctx.interactables.push({
      id: photoId,
      kind: 'custom',
      x: CITY_SITE.x + px,
      y: Y + 1.3,
      z: CITY_SITE.z + pz,
      radius: 1.8,
      prompt: () => ({ object: 'Photo spot', verb: progress.hasFound(`pc-${code}`) ? 'Strike a pose' : 'Take a postcard photo' }),
      use: () => {
        playSfx('shutter')
        hud.showFade(90).then(() => hud.hideFade(260))
        gameEvent('photo')
        if (!progress.collect(`pc-${code}`, `${name} postcard`)) toast?.('Say cheese! You already have this postcard.', '', 2.5)
      },
    })

    // --- sprint tour: start post + rings up the street ---
    const tx = -3
    const tz = -13
    add(new CylinderGeometry(0.12, 0.12, 2.6, 10), '#f4f4f0', tx, Y + 1.3, tz)
    const s3 = add(new PlaneGeometry(2.4, 0.6), '#ffffff', tx, Y + 2.8, tz, { map: signTex('Sprint tour', '#d62839', '#ffffff'), emissive: '#ffffff', emissiveIntensity: 0.25 })
    s3.material.emissiveMap = s3.material.map
    s3.rotation.y = Math.PI
    const ringGeo = new TorusGeometry(2.1, 0.16, 8, 28)
    const rings = TOUR.rings.map(([x, z]) => {
      const m = add(ringGeo.clone(), '#2a8ad6', x, Y + 2.2, z, { emissive: '#2a8ad6', emissiveIntensity: 0.3, transparent: true, opacity: 0.85 })
      m.visible = false
      return { m, x: CITY_SITE.x + x, z: CITY_SITE.z + z }
    })
    ringGeo.dispose()
    const tourId = `cityfun-tour-${code}`
    ids.add(tourId)
    ctx.interactables.push({
      id: tourId,
      kind: 'custom',
      x: CITY_SITE.x + tx,
      y: Y + 1.3,
      z: CITY_SITE.z + tz,
      radius: 2.2,
      prompt: () => (built?.tour ? null : { object: 'City sprint tour', verb: built?.tourPaid ? 'Run again (for fun)' : `Start (par ${TOUR.gold} s)` }),
      use: tourStart,
    })

    scene.add(root)
    built = { root, ids, rings, code, name, tour: null, tourPaid: false }
  }

  function paintRings() {
    const T = built.tour
    built.rings.forEach((r, i) => {
      r.m.visible = !!T && i >= T.next
      const on = T && i === T.next
      r.m.material.color.set(on ? '#ffd23b' : '#2a8ad6')
      r.m.material.emissive.set(on ? '#ffb800' : '#2a8ad6')
      r.m.material.emissiveIntensity = on ? 0.9 : 0.3
    })
  }
  function tourStart() {
    if (!built || built.tour) return
    built.tour = { t: 0, next: 0, lastSec: -1 }
    paintRings()
    playSfx('kiosk-confirm')
    toast?.(`Go! Run through the ${built.rings.length} rings up the street. Hold Shift (or SPRINT) to run.`, 'good', 3.5)
  }
  function tourStop(restore = true) {
    if (!built?.tour) return
    built.tour = null
    paintRings()
    if (restore) setObjective()
  }
  function update(dt, t) {
    if (!built) return
    for (const r of built.rings) if (r.m.visible) r.m.rotation.y = Math.sin(t * 1.5) * 0.25
    const T = built.tour
    if (!T) return
    T.t += dt
    const p = player.position
    const r = built.rings[T.next]
    if (r && Math.abs(p.z - r.z) < 1.4 && Math.abs(p.x - r.x) < 2.2) {
      T.next++
      playSfx('ui-click')
      paintRings()
      if (T.next >= built.rings.length) return finish(T.t)
    }
    const sec = Math.floor(T.t * 10)
    if (sec !== T.lastSec) {
      T.lastSec = sec
      hud.setObjective({ title: 'City sprint tour', sub: `Ring ${Math.min(T.next + 1, built.rings.length)}/${built.rings.length} · ${T.t.toFixed(1)} s (par ${TOUR.gold} s)` })
    }
    if (T.t > TOUR.limit) {
      toast?.(`Out of time! Try again from the red sign.`, 'bad', 3)
      playSfx('kiosk-error')
      tourStop()
    }
  }
  function finish(secs) {
    const gold = secs <= TOUR.gold
    let msg = `Tour done in ${secs.toFixed(1)} s${gold ? ' · under par!' : ''}`
    if (!built.tourPaid) {
      built.tourPaid = true
      const coins = gold ? TOUR.goldCoins : TOUR.coins
      gameEvent('tour', { secs })
      earn(coins)
      msg += ` · +${coins} coins`
    } else msg += ' (prize already won this visit)'
    toast?.(`🏁 ${msg}`, 'good', 4)
    playSfx('chime')
    tourStop()
  }
  return {
    build,
    clear,
    update,
    get touring() {
      return !!built?.tour
    },
  }
}
