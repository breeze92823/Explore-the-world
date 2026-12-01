import { Vector3 } from 'three'
import { player } from './player.js'
import { segmentClear } from './physics.js'
import { playSfx } from './audio.js'
import { isFirstPerson } from './modes.js'
import './ui/photo.css'
import { gameEvent } from './events.js'

// Photo mode (K / PHOTO on the seat bar, cruise only): the HUD and touch controls hide, the game holds still and you
// frame a shot of yourself in your seat:
//   SELFIE  the camera in front of your face (arm out),
//   ORBIT   drag (or the ◀ ▶ buttons / mouse wheel) to circle around yourself; − + to zoom.
// The shutter saves the canvas as a PNG (skyhop-air-photo.png). main.js calls apply(camera) after the normal camera
// update and afterRender(canvas) right after the frame is drawn (the only moment the canvas can be read back).
const eye = new Vector3()

export function createPhoto({ S, playerGroup, toast }) {
  const ui = document.createElement('div')
  ui.className = 'ph-ui'
  ui.hidden = true
  ui.innerHTML = `
    <div class="ph-views">
      <button data-view="selfie">🤳 Selfie</button>
      <button data-view="orbit">🔄 Orbit</button>
    </div>
    <div class="ph-orbit">
      <button data-orbit="-1" aria-label="Orbit left">◀</button>
      <button data-zoom="-1" aria-label="Closer">＋</button>
      <button data-zoom="1" aria-label="Further">－</button>
      <button data-orbit="1" aria-label="Orbit right">▶</button>
    </div>
    <div class="ph-main">
      <button class="ph-shutter" aria-label="Take photo">📸</button>
      <button class="ph-close" aria-label="Close photo mode">✕</button>
    </div>`
  const flash = document.createElement('div')
  flash.className = 'ph-flash'
  document.body.append(ui, flash)

  const st = { on: false, view: 'selfie', yaw: 0, dist: 1.6, want: false, held: 0, zoom: 0, drag: null }

  const setView = (v) => {
    st.view = v
    for (const b of ui.querySelectorAll('[data-view]')) b.classList.toggle('on', b.dataset.view === v)
    ui.classList.toggle('orbit', v === 'orbit')
    st.yaw = 0
  }
  function open() {
    if (st.on) return
    st.on = true
    document.body.classList.add('photo-mode')
    ui.hidden = false
    playerGroup.visible = true
    setView('selfie')
    playSfx('ui-open')
  }
  function close() {
    if (!st.on) return
    st.on = false
    document.body.classList.remove('photo-mode')
    ui.hidden = true
    playerGroup.visible = !isFirstPerson()
    playSfx('ui-close')
  }
  ui.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('pointerup', () => { playSfx('ui-click'); setView(b.dataset.view) }))
  ui.querySelector('.ph-close').addEventListener('pointerup', close)
  ui.querySelector('.ph-shutter').addEventListener('pointerup', () => {
    st.want = true
  })
  for (const b of ui.querySelectorAll('[data-orbit]')) {
    b.addEventListener('pointerdown', () => (st.held = Number(b.dataset.orbit)))
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => (st.held = 0))
  }
  for (const b of ui.querySelectorAll('[data-zoom]')) {
    b.addEventListener('pointerdown', () => (st.zoom = Number(b.dataset.zoom)))
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => (st.zoom = 0))
  }
  // drag anywhere on the frame to orbit
  window.addEventListener('pointerdown', (e) => {
    if (st.on && st.view === 'orbit' && !e.target.closest?.('.ph-ui')) st.drag = e.clientX
  })
  window.addEventListener('pointermove', (e) => {
    if (st.drag != null) {
      st.yaw -= (e.clientX - st.drag) * 0.008
      st.drag = e.clientX
    }
  })
  window.addEventListener('pointerup', () => (st.drag = null))
  window.addEventListener('wheel', (e) => st.on && st.view === 'orbit' && (st.dist = Math.max(0.9, Math.min(3.2, st.dist + Math.sign(e.deltaY) * 0.2))), { passive: true })
  window.addEventListener(
    'keydown',
    (e) => {
      if (!st.on) return
      e.stopPropagation()
      if (e.code === 'Escape' || e.code === 'KeyK') {
        e.preventDefault()
        close()
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault()
        st.want = true
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') st.yaw += 0.12
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') st.yaw -= 0.12
    },
    true,
  )

  // Frame the camera on the player's head; the ray keeps it out of seats and walls.
  function apply(camera, dt = 0.016) {
    if (!st.on) return
    st.yaw += st.held * -1.6 * dt
    st.dist = Math.max(0.9, Math.min(3.2, st.dist + st.zoom * 1.4 * dt))
    const p = player.renderPosition
    eye.set(p.x, p.y + (S.seated ? 1.05 : 1.45), p.z)
    // the player faces player.facing: (sin, cos) is forward (facing PI = toward -Z)
    const fx = Math.sin(player.facing)
    const fz = Math.cos(player.facing)
    const base = st.view === 'selfie' ? 0 : st.yaw
    const dist = st.view === 'selfie' ? 1.3 : st.dist
    const dx = fx * Math.cos(base) - fz * Math.sin(base)
    const dz = fx * Math.sin(base) + fz * Math.cos(base)
    const h = st.view === 'selfie' ? 0.55 : 0.3 // the selfie arm is held high, above the seat in front
    const tx = eye.x + dx * dist
    const ty = eye.y + h
    const tz = eye.z + dz * dist
    // the selfie arm reaches past the seat in front (no ray); the orbit stays out of seats and walls, never closer than half
    const k = st.view === 'selfie' ? 1 : Math.max(0.5, segmentClear(eye.x, eye.y, eye.z, tx, ty, tz) - 0.06)
    camera.position.set(eye.x + (tx - eye.x) * k, eye.y + (ty - eye.y) * k, eye.z + (tz - eye.z) * k)
    camera.lookAt(eye.x, eye.y - 0.05, eye.z)
  }
  function afterRender(canvas) {
    if (!st.want) return
    st.want = false
    playSfx('shutter')
    flash.classList.remove('go')
    void flash.offsetWidth
    flash.classList.add('go')
    try {
      canvas.toBlob((blob) => {
        if (!blob) return
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = `skyhop-air-photo-${Date.now()}.png`
        document.body.append(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(a.href), 4000)
        toast('Photo saved!', 'good')
        gameEvent('photo')
      }, 'image/png')
    } catch {
      toast('Could not save the photo.', 'bad')
    }
  }
  return {
    open,
    close,
    apply,
    afterRender,
    get active() {
      return st.on
    },
  }
}
