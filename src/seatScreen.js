import { GAME } from './airport/layout.js'
import { playSfx } from './audio.js'
import './ui/seatScreen.css'
import { gameEvent } from './events.js'

// The seat-back screen (T / SCREEN on the seat bar): a full-screen overlay with
//   FLIGHT MAP   the route and how far along you are (S.cruiseLeft),
//   SNOW CATCH   catch the falling snowflakes and gifts in your basket, dodge the coal (drag / tap sides / A D),
//   GIFT TAP     tap the gifts as they pop up before they vanish.
// Each game pays a few coins once per flight (SCREEN.coinsPerGame, best score only counts once).
// While it is open every key is swallowed so A/D/arrows never stand you up.
const SCREEN = { gameSeconds: 25, coinsPerGame: 5, goal: { snow: 12, tap: 12 } }
const rr = (a, b) => a + Math.random() * (b - a)

export function createSeatScreen({ S, earn, toast, perk }) {
  const root = document.createElement('div')
  root.className = 'ss-root'
  root.hidden = true
  root.innerHTML = `
    <div class="ss-frame">
      <div class="ss-top"><span class="ss-title">skyhop air · seat screen</span><button class="ss-x" aria-label="Close">✕</button></div>
      <div class="ss-tabs"></div>
      <div class="ss-body"></div>
    </div>`
  document.body.append(root)
  const tabs = root.querySelector('.ss-tabs')
  const body = root.querySelector('.ss-body')
  let open = false
  let raf = 0
  let current = null // { stop() }
  const paid = { snow: false, tap: false }
  let dir = 0 // -1 / 0 / 1 from the keys

  const TABS = [
    ['map', '🗺️ Flight map'],
    ['snow', '❄️ Snow catch'],
    ['tap', '🎁 Gift tap'],
  ]
  for (const [id, label] of TABS) {
    const b = document.createElement('button')
    b.className = 'ss-tab'
    b.textContent = label
    b.dataset.id = id
    b.addEventListener('pointerup', () => {
      playSfx('ui-click')
      show(id)
    })
    tabs.append(b)
  }
  root.querySelector('.ss-x').addEventListener('pointerup', () => close())

  function stopCurrent() {
    cancelAnimationFrame(raf)
    current?.stop?.()
    current = null
    body.innerHTML = ''
  }
  function show(id) {
    stopCurrent()
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.id === id)
    if (id === 'map') current = mapView()
    else current = game(id)
  }

  // ---- Flight map ---------------------------------------------------------------------------------------------------------
  function mapView() {
    const cv = document.createElement('canvas')
    cv.width = 640
    cv.height = 360
    cv.className = 'ss-canvas'
    const info = document.createElement('div')
    info.className = 'ss-info'
    body.append(cv, info)
    const g = cv.getContext('2d')
    const frame = () => {
      const prog = S.cruiseLeft == null ? 0 : 1 - Math.max(0, S.cruiseLeft) / GAME.cruiseSeconds
      g.fillStyle = '#0d2b52'
      g.fillRect(0, 0, 640, 360)
      g.fillStyle = '#1b4a82'
      for (let i = 0; i < 40; i++) g.fillRect((i * 97) % 640, (i * 53) % 360, 2, 2)
      const a = { x: 80, y: 250 }
      const b = { x: 560, y: 120 }
      const c = { x: 320, y: 40 }
      g.lineWidth = 3
      g.setLineDash([8, 8])
      g.strokeStyle = '#7fb4ff'
      g.beginPath()
      g.moveTo(a.x, a.y)
      g.quadraticCurveTo(c.x, c.y, b.x, b.y)
      g.stroke()
      g.setLineDash([])
      const t = Math.min(1, prog)
      const px = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x
      const py = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y
      g.strokeStyle = '#ffd23b'
      g.beginPath()
      g.moveTo(a.x, a.y)
      for (let k = 1; k <= 30; k++) {
        const u = (t * k) / 30
        g.lineTo((1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * c.x + u * u * b.x, (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * c.y + u * u * b.y)
      }
      g.stroke()
      for (const [p, label] of [[a, 'Skyport'], [b, S.flight?.dest || 'Destination']]) {
        g.fillStyle = '#fff'
        g.beginPath()
        g.arc(p.x, p.y, 7, 0, 7)
        g.fill()
        g.font = '600 20px Fredoka, sans-serif'
        g.textAlign = 'center'
        g.fillText(label, p.x, p.y + 28)
      }
      g.font = '34px sans-serif'
      g.fillText('✈️', px, py + 10)
      const left = Math.max(0, Math.ceil(S.cruiseLeft ?? 0))
      info.textContent = `${S.flight?.code || ''} to ${S.flight?.dest || ''} · ${Math.round(t * 100)}% · altitude ${(10400 + Math.sin(performance.now() / 4000) * 60).toFixed(0)} m · lands in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
      raf = requestAnimationFrame(frame)
    }
    frame()
    return {}
  }

  // ---- The two games ------------------------------------------------------------------------------------------------------
  function game(kind) {
    const W = 640
    const H = 360
    const cv = document.createElement('canvas')
    cv.width = W
    cv.height = H
    cv.className = 'ss-canvas'
    const hud = document.createElement('div')
    hud.className = 'ss-info'
    const pad = document.createElement('div')
    pad.className = 'ss-pad'
    pad.innerHTML = kind === 'snow' ? '<button data-d="-1">◀</button><button data-d="1">▶</button>' : ''
    body.append(cv, hud, pad)
    const g = cv.getContext('2d')
    const st = { t: 0, score: 0, over: false, started: false, items: [], x: W / 2, spawn: 0 }
    let last = performance.now()
    let held = 0
    const toX = (e) => ((e.clientX - cv.getBoundingClientRect().left) / cv.getBoundingClientRect().width) * W
    const toY = (e) => ((e.clientY - cv.getBoundingClientRect().top) / cv.getBoundingClientRect().height) * H
    const onMove = (e) => {
      if (kind === 'snow' && e.buttons !== 0 && st.started) st.x = Math.max(40, Math.min(W - 40, toX(e)))
    }
    const onDown = (e) => {
      if (!st.started || st.over) {
        st.started = true
        if (st.over) Object.assign(st, { t: 0, score: 0, over: false, items: [] })
        return
      }
      if (kind === 'snow') st.x = Math.max(40, Math.min(W - 40, toX(e)))
      else {
        const x = toX(e)
        const y = toY(e)
        for (const it of st.items) {
          if (!it.hit && Math.hypot(it.x - x, it.y - y) < 44) {
            it.hit = true
            st.score++
            playSfx('kiosk-beep')
          }
        }
      }
    }
    cv.addEventListener('pointermove', onMove)
    cv.addEventListener('pointerdown', onDown)
    pad.querySelectorAll('button').forEach((b) => {
      b.addEventListener('pointerdown', () => (held = Number(b.dataset.d)))
      b.addEventListener('pointerup', () => (held = 0))
      b.addEventListener('pointerleave', () => (held = 0))
    })
    const finish = () => {
      st.over = true
      const goal = SCREEN.goal[kind]
      let msg = `Score ${st.score}. Tap to play again.`
      gameEvent('score', { game: kind, score: st.score, goal: st.score >= goal })
      const prize = SCREEN.coinsPerGame * (perk?.('screen2x') ? 2 : 1) // earbuds / headphones perk
      if (st.score >= goal && !paid[kind]) {
        paid[kind] = true
        earn(prize)
        playSfx('yum')
        msg = `Score ${st.score}: +${prize} coins! Tap to play again.`
        toast(`Nice game! +${prize} coins`, 'good')
      } else if (st.score >= goal) msg = `Score ${st.score}. (Prize already claimed this flight.) Tap to play again.`
      else msg = `Score ${st.score} (need ${goal}). Tap to play again.`
      hud.textContent = msg
    }
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      g.fillStyle = kind === 'snow' ? '#12306a' : '#3a1d5c'
      g.fillRect(0, 0, W, H)
      if (!st.started || st.over) {
        g.fillStyle = '#fff'
        g.font = '700 28px Fredoka, sans-serif'
        g.textAlign = 'center'
        g.fillText(kind === 'snow' ? '❄️ Snow catch' : '🎁 Gift tap', W / 2, 140)
        g.font = '500 18px Fredoka, sans-serif'
        g.fillText(kind === 'snow' ? 'Drag (or ◀ ▶ / A D) to catch snowflakes and gifts. Dodge the coal!' : 'Tap the gifts before they vanish!', W / 2, 180)
        g.fillText(st.over ? 'Tap to play again' : 'Tap to start', W / 2, 220)
        if (!st.over) hud.textContent = `Goal: ${SCREEN.goal[kind]} points for ${SCREEN.coinsPerGame} coins (once per flight)`
      } else {
        st.t += dt
        st.spawn -= dt
        const dirNow = held || dir
        if (kind === 'snow') {
          st.x = Math.max(40, Math.min(W - 40, st.x + dirNow * 360 * dt))
          if (st.spawn <= 0) {
            st.spawn = rr(0.28, 0.6)
            const r = Math.random()
            st.items.push({ x: rr(30, W - 30), y: -20, v: rr(90, 170), type: r < 0.6 ? 'snow' : r < 0.8 ? 'gift' : 'coal' })
          }
          for (const it of st.items) {
            it.y += it.v * dt
            if (!it.hit && it.y > H - 50 && it.y < H - 14 && Math.abs(it.x - st.x) < 44) {
              it.hit = true
              if (it.type === 'coal') {
                st.score = Math.max(0, st.score - 2)
                playSfx('kiosk-error')
              } else {
                st.score += it.type === 'gift' ? 2 : 1
                playSfx('kiosk-beep')
              }
            }
          }
          st.items = st.items.filter((it) => !it.hit && it.y < H + 30)
          g.font = '30px sans-serif'
          g.textAlign = 'center'
          for (const it of st.items) g.fillText(it.type === 'snow' ? '❄️' : it.type === 'gift' ? '🎁' : '🪨', it.x, it.y)
          g.fillText('🧺', st.x, H - 20)
        } else {
          if (st.spawn <= 0) {
            st.spawn = rr(0.4, 0.8)
            st.items.push({ x: rr(50, W - 50), y: rr(60, H - 60), life: rr(1.0, 1.7), age: 0 })
          }
          for (const it of st.items) it.age += dt
          st.items = st.items.filter((it) => !it.hit && it.age < it.life)
          g.font = '44px sans-serif'
          g.textAlign = 'center'
          for (const it of st.items) {
            g.globalAlpha = Math.min(1, (it.life - it.age) * 2)
            g.fillText('🎁', it.x, it.y + 14)
          }
          g.globalAlpha = 1
        }
        const left = Math.max(0, SCREEN.gameSeconds - st.t)
        g.fillStyle = '#fff'
        g.font = '700 20px Fredoka, sans-serif'
        g.textAlign = 'left'
        g.fillText(`Score ${st.score}`, 14, 28)
        g.textAlign = 'right'
        g.fillText(`${Math.ceil(left)}s`, W - 14, 28)
        hud.textContent = `Goal: ${SCREEN.goal[kind]} · ${SCREEN.gameSeconds}s`
        if (left <= 0) finish()
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return {
      stop() {
        cv.removeEventListener('pointermove', onMove)
        cv.removeEventListener('pointerdown', onDown)
      },
    }
  }

  // keys: swallow everything while open (A / D / arrows steer the basket, Esc closes)
  const onKeyDown = (e) => {
    if (!open) return
    e.stopPropagation()
    if (e.code === 'Escape' || e.code === 'KeyT') {
      e.preventDefault()
      close()
    } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') dir = -1
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') dir = 1
  }
  const onKeyUp = (e) => {
    if (!open) return
    e.stopPropagation()
    if (['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD'].includes(e.code)) dir = 0
  }
  window.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('keyup', onKeyUp, true)

  function openScreen() {
    if (open) return
    open = true
    root.hidden = false
    playSfx('ui-open')
    show('map')
  }
  function close() {
    if (!open) return
    open = false
    root.hidden = true
    stopCurrent()
    dir = 0
    playSfx('ui-close')
  }
  return {
    open: openScreen,
    close,
    get isOpen() {
      return open
    },
    resetFlight() {
      paid.snow = paid.tap = false
      close()
    },
  }
}
