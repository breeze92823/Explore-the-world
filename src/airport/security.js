import { Mesh, MeshBasicMaterial, Color, BoxGeometry } from 'three'
import { LANE_W, LANE_XS, OPEN_LANES, SEC, T } from './layout.js'
import { bevelBox, bins, box, canvasSign, col, colBox, cyl, mat, placeSign, textSign, SIGN_FONT, roundRect } from './kit.js'
import { makeSuitcase, makeTray } from './props.js'
import { playSfx, addEmitter } from '../audio.js'

// The security hall on the upper floor: queue stanchions, six lanes (1-3 open, 4-6 open soon) each with a
// boarding pass podium, tray table, X-ray tunnel with an animated belt, walk-through arch and collection table.
const Y = T.UP
const BELT_X = -3.2 // lane-local x of the belt
const BELT_SPEED = 1.5
const BAG_START = SEC.trayZ - 0.6
const BAG_END = SEC.collectZ - 0.4

function stepsSign(c) {
  return canvasSign(3.2, 0.7, (g, w, h) => {
    g.fillStyle = '#0d1018'
    roundRect(g, 0, 0, w, h, 14)
    g.fill()
    const items = [['1', 'Bag in a tray'], ['2', 'Walk through the arch'], ['3', 'Collect your bag']]
    items.forEach(([n, label], i) => {
      const cx = (w / 3) * i + w / 6
      g.fillStyle = '#2f6fe0'
      g.beginPath()
      g.arc(cx - w * 0.1, h * 0.38, h * 0.2, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = '#fff'
      g.font = `700 ${h * 0.28}px ${SIGN_FONT}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(n, cx - w * 0.1, h * 0.4)
      g.font = `500 ${h * 0.17}px ${SIGN_FONT}`
      g.fillText(label, cx, h * 0.82)
    })
  }, { pxPerM: 160 })
}

function stanchion(x, z) {
  cyl(0.04, 1.0, 'steelLight', x, Y + 0.5, z, { seg: 8 })
  cyl(0.2, 0.07, 'charcoal', x, Y + 0.035, z, { seg: 12 }) // base stands 5 cm proud of the floor tiles and carpet
  cyl(0.07, 0.07, 'steelLight', x, Y + 1.03, z, { seg: 8 })
}
function strap(x, z0, z1, colr = 'blue') {
  box(0.03, 0.08, Math.abs(z1 - z0) - 0.1, colr, x, Y + 0.95, (z0 + z1) / 2) // 5 cm short each end: no flush end faces
}

export function buildSecurity(scene, ctx) {
  const lanes = []
  // ---- queue area: serpentine-free guide rails between lane groups ----------------------------------------
  const boundaries = LANE_XS.map((c) => c - LANE_W / 2).concat([LANE_XS[5] + LANE_W / 2])
  for (const bx of boundaries) {
    for (let z = SEC.queueZ; z >= SEC.checkZ + 0.01; z -= 2) stanchion(bx, z)
    strap(bx, SEC.queueZ, SEC.checkZ)
    colBox(bx - 0.08, Y, SEC.checkZ, bx + 0.08, Y + 1.2, SEC.queueZ)
    // glass partition along the working part of the lane
    // glass stands on the steel base rail and is 5 cm shorter at each end, so no faces share a plane
    // (checkZ - collectZ is the positive lane length; the old code passed a negative depth)
    box(0.06, 2.11, SEC.checkZ - SEC.collectZ - 0.1, 'glassTint', bx, Y + 1.245, (SEC.checkZ + SEC.collectZ) / 2) // 1 cm into the rail
    bevelBox(0.12, 0.2, SEC.checkZ - SEC.collectZ, 'steelLight', bx, Y + 0.1, (SEC.checkZ + SEC.collectZ) / 2, { r: 0.02 })
    colBox(bx - 0.1, Y, SEC.collectZ, bx + 0.1, Y + 2.4, SEC.checkZ)
  }
  // solid screens at both ends so nobody can walk around the lanes
  for (const [a, b] of [[-47.7, boundaries[0]], [boundaries[6], 47.7]]) {
    box(b - a, 3.2, 0.3, 'wall', (a + b) / 2, Y + 1.6, SEC.checkZ - 0.1, { cast: true, col: true })
    box(b - a - 1, 0.7, 0.04, 'slats', (a + b) / 2, Y + 1.6, SEC.checkZ + 0.07)
    colBox(a, Y, SEC.collectZ - 0.1, b, Y + 3.2, SEC.checkZ)
    box(b - a, 3.2, 0.3, 'wall', (a + b) / 2, Y + 1.6, SEC.collectZ - 0.4, { cast: true })
  }
  // entry banner
  const entry = textSign('Security', 5.6, 0.9, { size: 0.55, arrow: null })
  placeSign(entry, 0, 11.6, -41.5, 0, scene)
  box(0.05, 2.4, 0.05, 'steel', -2.5, 12.8, -41.5)
  box(0.05, 2.4, 0.05, 'steel', 2.5, 12.8, -41.5)
  const soon = textSign('Lanes 4 to 6 open soon', 9.5, 0.9, { size: 0.5, bg: '#1b1d22', fg: '#e0e0e0' })
  placeSign(soon, 13.5, 10.4, SEC.checkZ - 0.2, 0, scene)

  LANE_XS.forEach((c, i) => {
    const open = i < OPEN_LANES
    const lane = { index: i, x: c, open, bag: null, bagState: 'idle', bagZ: BAG_START, archLight: null, scanLight: null }
    // lane number sign
    const numSign = canvasSign(2.6, 0.9, (g, w, h) => {
      g.fillStyle = '#f7b500'
      g.fillRect(0, 0, h, h)
      g.fillStyle = '#17181c'
      g.font = `700 ${h * 0.75}px ${SIGN_FONT}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(String(i + 1), h / 2, h * 0.54)
      g.fillStyle = '#17181c'
      g.fillRect(h, 0, w - h, h)
      g.fillStyle = '#fff'
      g.font = `600 ${h * 0.5}px ${SIGN_FONT}`
      g.textAlign = 'left'
      g.fillText('Lane', h * 1.2, h * 0.55)
    }, { pxPerM: 120 })
    placeSign(numSign, c, 9.6, SEC.checkZ - 0.15, 0, scene)
    box(0.04, 4.4, 0.04, 'steel', c - 1.1, 11.8, SEC.checkZ - 0.15)
    box(0.04, 4.4, 0.04, 'steel', c + 1.1, 11.8, SEC.checkZ - 0.15)
    const label = canvasSign(0.7, 0.7, (g, w, h) => {
      g.fillStyle = '#f7b500'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#17181c'
      g.font = `700 ${h * 0.75}px ${SIGN_FONT}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(String(i + 1), w / 2, h * 0.54)
    }, { pxPerM: 100 })
    placeSign(label, c + 4.0, Y + 2.7, SEC.checkZ - 4.3 + 0.0, 0, scene)

    if (!open) {
      // closed lane: barrier tape across the entrance + sign
      for (const dx of [-3.8, 3.8]) stanchion(c + dx, SEC.checkZ + 0.2)
      box(7.6, 0.1, 0.04, 'red', c, Y + 0.95, SEC.checkZ + 0.2)
      colBox(c - 4.4, Y, SEC.checkZ - 0.15, c + 4.4, Y + 1.4, SEC.checkZ + 0.3)
      const s = textSign('Lane closed', 2.0, 0.45, { size: 0.55, bg: '#c8202b' })
      placeSign(s, c, Y + 1.35, SEC.checkZ + 0.25, 0, scene)
      // dark equipment behind
      box(1.2, 1.0, 6.0, 'charcoal', c + BELT_X, Y + 0.5, -52.5, { col: true })
      box(1.6, 1.4, 3.0, 'charcoal', c + BELT_X, Y + 0.9, -52.5, { cast: true })
      box(0.3, 2.4, 0.5, 'steel', c - 1.35, Y + 1.2, SEC.archZ, { col: true })
      box(0.3, 2.4, 0.5, 'steel', c + 1.35, Y + 1.2, SEC.archZ, { col: true })
      box(3.0, 0.4, 0.5, 'steel', c, Y + 2.5, SEC.archZ)
      lanes.push(lane)
      return
    }

    // ---- podium (boarding pass check) ------------------------------------------------------------
    const px = c + 3.3
    bevelBox(0.9, 1.1, 0.7, 'offwhite', px, Y + 0.55, SEC.checkZ - 0.4, { cast: true, col: true, r: 0.04 })
    bevelBox(0.96, 0.06, 0.76, 'black', px, Y + 1.13, SEC.checkZ - 0.4, { r: 0.02 })
    box(0.34, 0.04, 0.26, 'cyan', px - 0.15, Y + 1.18, SEC.checkZ - 0.2)
    const pl = textSign('Boarding pass check', 1.5, 0.3, { size: 0.5 })
    placeSign(pl, px + 0.0, Y + 0.7, SEC.checkZ - 0.04, 0, scene)
    ctx.npcs.push({ type: 'staff', x: px, z: SEC.checkZ - 1.5, y: Y, yaw: 0, uniform: 'lightblue', hat: true, line: 'Boarding pass and passport please. Thank you!', role: 'security', lane: i })
    ctx.interactables.push({ id: `podium-${i}`, kind: 'podium', lane: i, x: px - 1.4, y: 1.3 + Y, z: SEC.checkZ + 0.3, radius: 2.2 })

    // ---- tray table, tunnel, exit table ----------------------------------------------------------
    const bx = c + BELT_X
    bevelBox(1.2, 0.85, 2.4, 'steelLight', bx, Y + 0.45, -49.2, { cast: true, col: true, r: 0.03 })
    for (let k = 0; k < 10; k++) cyl(0.05, 1.14, 'black', bx, Y + 0.9, -48.2 - k * 0.23, { seg: 6, rz: Math.PI / 2 })
    box(1.4, 0.05, 2.6, 'steel', bx, Y + 0.86, -49.2)
    // trays stack
    for (let k = 0; k < 3; k++) {
      const t = makeTray()
      t.position.set(bx, Y + 0.95 + k * 0.05, -48.6)
      scene.add(t)
    }
    // x-ray tunnel
    bevelBox(1.7, 1.15, 5.0, 'steel', bx, Y + 0.58, -52.5, { cast: true, col: true, r: 0.05 })
    box(1.6, 0.75, 0.04, 'black', bx, Y + 1.4, -50.0 - 0.0)
    bevelBox(1.7, 1.1, 4.8, 'white', bx, Y + 1.8, -52.5, { cast: true, r: 0.06 })
    box(1.4, 0.8, 0.06, 'black', bx, Y + 1.3, -50.02)
    box(1.4, 0.8, 0.06, 'black', bx, Y + 1.3, -55.0)
    box(0.5, 0.08, 0.5, 'cyan', bx, Y + 2.38, -50.3)
    const scanMat = new MeshBasicMaterial({ color: new Color('#3dff7a').multiplyScalar(1.3) })
    const scanLight = new Mesh(new BoxGeometry(0.4, 0.08, 0.4), scanMat)
    scanLight.position.set(bx, Y + 2.44, -52.5)
    scene.add(scanLight)
    lane.scanMat = scanMat
    // operator screen
    box(0.08, 0.28, 0.08, 'charcoal', bx - 1.6, Y + 1.04, -53.5) // stand (the screen used to float)
    box(0.9, 0.7, 0.1, 'black', bx - 1.6, Y + 1.5, -53.5, { col: false })
    bevelBox(0.5, 0.9, 1.0, 'charcoal', bx - 1.6, Y + 0.45, -53.5, { col: true, r: 0.04 })
    // exit rollers + collection table
    bevelBox(1.2, 0.85, 2.6, 'steelLight', bx, Y + 0.45, -56.9, { cast: true, col: true, r: 0.03 })
    box(1.4, 0.05, 2.8, 'steel', bx, Y + 0.86, -56.9)
    for (let k = 0; k < 10; k++) cyl(0.05, 1.14, 'black', bx, Y + 0.9, -55.8 - k * 0.25, { seg: 6, rz: Math.PI / 2 })
    box(1.3, 0.04, 0.5, 'cyan', bx, Y + 0.9, -58.4)
    // conveyor loop hum
    addEmitter('conveyor', { x: bx, y: Y + 1, z: -52.5 })

    // ---- arch -----------------------------------------------------------------------------------------
    for (const sx of [-1.35, 1.35]) {
      bevelBox(0.3, 2.4, 0.5, 'offwhite', c + sx, Y + 1.2, SEC.archZ, { cast: true, col: true, r: 0.04 })
      box(0.08, 1.9, 0.52, 'cyan', c + sx * 0.88, Y + 1.25, SEC.archZ)
    }
    bevelBox(3.0, 0.5, 0.5, 'offwhite', c, Y + 2.55, SEC.archZ, { cast: true, r: 0.05 })
    const archMat = new MeshBasicMaterial({ color: new Color('#3dff7a').multiplyScalar(1.3) })
    const archLight = new Mesh(new BoxGeometry(0.8, 0.08, 0.3), archMat)
    archLight.position.set(c, Y + 2.84, SEC.archZ)
    scene.add(archLight)
    lane.archMat = archMat
    // glass screen from the right arch post to the lane partition so nobody walks around the arch
    box(2.8, 2.17, 0.08, 'glassTint', c + 3.0, Y + 1.215, SEC.archZ) // 1 cm into the rail, 5 cm short each end
    bevelBox(2.9, 0.14, 0.14, 'steelLight', c + 3.0, Y + 0.07, SEC.archZ, { r: 0.02 })
    colBox(c + 1.45, Y, SEC.archZ - 0.12, c + 4.55, Y + 2.4, SEC.archZ + 0.12)
    const ss = stepsSign(c)
    placeSign(ss, c, Y + 2.9, SEC.archZ + 0.4, 0, scene)
    // staff by the arch
    ctx.npcs.push({ type: 'staff', x: c + 3.2, z: SEC.archZ - 1.2, y: Y, yaw: Math.PI, uniform: 'lightblue', hat: true, line: 'Thank you! Now walk through the arch.', role: 'arch', lane: i })
    // paths on the floor (blue chevrons)
    // floor chevrons: the old height (top Y+0.0375) was UNDER the carpet plane at Y+0.04, so they never showed
    for (let k = 0; k < 4; k++) box(0.4, 0.015, 0.14, 'blue', c - 1.8, Y + 0.065, -49.5 - k * 0.8, { rz: 0 })

    // ---- suitcase on belt (hidden until used) -----------------------------------------------------------
    const bag = makeSuitcase('#1f8a4c')
    bag.visible = false
    scene.add(bag)
    const tray = makeTray()
    tray.visible = false
    scene.add(tray)
    lane.bag = bag
    lane.tray = tray
    lane.bagPos = { x: bx, y: Y + 0.88 }
    // interactables: tray and collect
    ctx.interactables.push({ id: `tray-${i}`, kind: 'tray', lane: i, x: bx + 1.6, y: Y + 1.2, z: -49.0, radius: 1.9 })
    ctx.interactables.push({ id: `collect-${i}`, kind: 'collect', lane: i, x: bx + 1.7, y: Y + 1.2, z: -57.0, radius: 2.1 })
    lane.archSensor = { x: c, z: SEC.archZ, w: 1.2, d: 0.8 }
    lanes.push(lane)
  })

  // ---- animation ------------------------------------------------------------------------------------------
  function update(dt, t) {
    for (const l of lanes) {
      if (!l.open) continue
      if (l.bagState === 'moving') {
        l.bagZ -= BELT_SPEED * dt
        if (l.bagZ <= BAG_END) {
          l.bagZ = BAG_END
          l.bagState = 'ready'
          l.scanMat.color.set('#3dff7a').multiplyScalar(1.3)
          playSfx('scanner-beep', { x: l.bagPos.x, y: l.bagPos.y, z: BAG_END })
        }
        const inside = l.bagZ < SEC.scannerZ0 && l.bagZ > SEC.scannerZ1
        l.scanMat.color.set(inside ? '#ffb02e' : '#3dff7a').multiplyScalar(1.3)
        l.bag.visible = !inside || false
        // bag is hidden inside the tunnel (looks like it is scanned), the tray rides along
        l.tray.visible = !inside
      }
      l.bag.position.set(l.bagPos.x, l.bagPos.y + 0.0, l.bagZ)
      l.tray.position.set(l.bagPos.x, l.bagPos.y + 0.05, l.bagZ)
      if (l.archFlash > 0) {
        l.archFlash -= dt
        if (l.archFlash <= 0) l.archMat.color.set('#3dff7a').multiplyScalar(1.3)
      }
    }
  }

  function sendBag(lane) {
    const l = lanes[lane]
    l.bagState = 'moving'
    l.bagZ = BAG_START
    l.bag.visible = true
    l.tray.visible = true
    l.bag.rotation.y = Math.PI / 2
    playSfx('tray-place', { x: l.bagPos.x, y: l.bagPos.y, z: BAG_START })
    playSfx('conveyor-start', { x: l.bagPos.x, y: l.bagPos.y, z: -52 })
  }
  function takeBag(lane) {
    const l = lanes[lane]
    l.bagState = 'idle'
    l.bag.visible = false
    l.tray.visible = false
    playSfx('pickup', { x: l.bagPos.x, y: l.bagPos.y, z: BAG_END })
  }
  function archBeep(lane, ok) {
    const l = lanes[lane]
    l.archMat.color.set(ok ? '#3dff7a' : '#ff3a3a').multiplyScalar(1.4)
    l.archFlash = 1.2
    playSfx(ok ? 'arch-ok' : 'arch-alarm', { x: l.x, y: Y + 2, z: SEC.archZ })
  }
  return { lanes, update, sendBag, takeBag, archBeep }
}
