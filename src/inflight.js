import { Group } from 'three'
import { INFLIGHT } from './config.js'
import { player } from './player.js'
import { onKey } from './input.js'
import { announce, playSfx } from './audio.js'
import { makeDish, makeTray, TRAY_SLOTS } from './airport/food.js'
import './ui/inflight.css'
import { gameEvent } from './events.js'

// Life in your seat (game.js owns the trip; plane.js the cabin; airport/food.js the dishes), ported in spirit from
// Dont-miss-your-flight's inflight.js but sized for this game:
//   SEAT BELT (B / BELT): click-clack. Buckled you can't stand up. The sign comes on for take-off, turbulence and
//     landing; buckle up within INFLIGHT.belt.graceS s for a Model Passenger bonus.
//   TURBULENCE: every so often during the cruise the sign comes on, the cabin shakes and the camera bumps. Standing
//     passengers stumble, seated unbuckled ones get bonked, buckled ones are fine.
//   MENU (M / MENU): the cabin's dishes in coins (economy: the economy menu; business seats: everything). An
//     attendant sets the dish down on your tray table. EAT (F / EAT): bite by bite, the dish shrinks.
//   SCREEN (T) and PHOTO (K) are opened through the hooks passed in as `extras` (seatScreen.js, photo.js).
const MENU = INFLIGHT.menu
const BELT = INFLIGHT.belt
const TURB = INFLIGHT.turbulence
const ITEMS = Object.fromEntries(MENU.items.map((i) => [i.id, i]))
const SC = MENU.scale
const rr = (a, b) => a + Math.random() * (b - a)
const ease = (t) => t * t * (3 - 2 * t)
const EFFECT_TAG = { none: 'Crunchy!', full: 'Yum!', warm: 'Cosy!', happy: 'Happy!', calm: 'Calm.', jump: 'Bubbly!', speed: 'Zesty!', turbo: 'Wired!', spicy: 'Fire breath!', sleepy: 'Sleepy...', cold: 'Brain freeze!', golden: 'Golden!' }
const CATS = [['meal', 'Meals'], ['snack', 'Snacks'], ['dessert', 'Desserts'], ['drink', 'Drinks']]

export function createInflight({ scene, hud, plane, S, spend, earn, extras = {} }) {
  const st = {
    belted: false,
    sign: false,
    signT: 0,
    signPaid: false,
    nextTurb: rr(...TURB.first),
    turb: null, // { t, dur, hitIn }
    tray: null, // { g, dishes: [] }
    orders: [], // { id, t }
    bite: null, // { d, t, applied }
    barKey: '',
    toastTimer: 0,
    lastDeny: -9,
  }

  // ---- DOM: seat bar, toast, sign banner ---------------------------------------------------------------------
  const bar = document.createElement('div')
  bar.className = 'if-bar'
  bar.hidden = true
  const mk = (id, ico, label, key, fn) => {
    const b = document.createElement('button')
    b.className = 'if-btn'
    b.innerHTML = `<b>${ico}</b><span>${label}</span><small>${key}</small>`
    b.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      playSfx('ui-click')
      fn()
    })
    b.dataset.id = id
    bar.append(b)
    return b
  }
  const bBelt = mk('belt', '🪢', 'Belt', 'B', () => toggleBelt())
  const bMenu = mk('menu', '🍽️', 'Menu', 'M', () => openMenu())
  const bEat = mk('eat', '🍴', 'Eat', 'F', () => eat())
  const bScreen = mk('screen', '📺', 'Screen', 'T', () => extras.openScreen?.())
  const bPhoto = mk('photo', '📸', 'Photo', 'K', () => extras.openPhoto?.())
  const toastEl = document.createElement('div')
  toastEl.className = 'if-toast'
  toastEl.hidden = true
  const signEl = document.createElement('div')
  signEl.className = 'if-sign'
  signEl.hidden = true
  signEl.textContent = '🪢 Seat belt sign is on'
  document.body.append(bar, toastEl, signEl)

  function toast(text, tone = '', secs = 3) {
    toastEl.textContent = text
    toastEl.className = `if-toast ${tone}`
    toastEl.hidden = false
    st.toastTimer = secs
  }

  // ---- State helpers --------------------------------------------------------------------------------------------
  const inFlightStage = () => S.stage === 'flying' || S.stage === 'landing'
  const cruising = () => S.stage === 'flying' && S.cruiseLeft != null
  const busyUi = () => hud.isModalOpen?.() || extras.isOpen?.()
  // business pod = everything; a Premium (or Business) ticket in an economy seat = the premium menu too
  const seatTier = () => (S.seatIt?.cabinClass === 'business' ? 1 : S.cabin === 'premium' || S.cabin === 'business' ? 2 : 3)

  // ---- Seat belt + sign -------------------------------------------------------------------------------------------
  function sign(on, why) {
    if (on === st.sign) return
    st.sign = on
    st.signT = 0
    st.signPaid = false
    plane.setSeatbelt?.(on)
    signEl.hidden = !on
    if (on) {
      playSfx('chime')
      if (S.seated && !st.belted && why) toast(`${why}: buckle up! (B)`, 'bad', 4)
      else if (S.seated && st.belted) payBonus()
    }
  }
  function payBonus() {
    if (st.signPaid || !st.sign || !st.belted || st.signT > BELT.graceS) return
    st.signPaid = true
    earn(BELT.goodCoins)
    gameEvent('belt')
    playSfx('yum')
    toast(`Model passenger! +${BELT.goodCoins} coins`, 'good')
  }
  function toggleBelt() {
    if (!S.seated) return toast('Sit down first to fasten your seat belt.', '', 2.5)
    st.belted = !st.belted
    playSfx(st.belted ? 'seat-belt' : 'seat-belt-open')
    if (st.belted) payBonus()
    else if (st.sign) toast('The sign is on. Please keep your belt fastened.', 'bad', 3)
    barKey()
  }
  // game.stand() asks first: buckled passengers stay in their seat.
  function canStand() {
    if (!st.belted) return true
    const now = performance.now() / 1000
    if (now - st.lastDeny > 1.6) {
      st.lastDeny = now
      toast('Unbuckle first! (B)', 'bad', 2)
      playSfx('kiosk-error')
    }
    return false
  }

  // ---- Turbulence ---------------------------------------------------------------------------------------------------
  function startTurb() {
    st.turb = { t: 0, dur: TURB.duration, hitIn: 1.6 }
    st.nextTurb = rr(...TURB.every)
    sign(true, 'Turbulence ahead')
    announce('Ladies and gentlemen, we are experiencing some turbulence. Please return to your seat and fasten your seat belt.')
    playSfx('turbulence')
    toast('Turbulence! Sit down and buckle up.', 'bad', 4)
  }
  function turbulence(dt) {
    const T = st.turb
    T.t += dt
    const k = Math.min(1, T.t / 1.2) * Math.min(1, Math.max(0, (T.dur - T.t) / 1.5))
    plane.turb = TURB.shake * ease(k)
    T.hitIn -= dt
    if (T.hitIn <= 0 && k > 0.5) {
      T.hitIn = rr(1.3, 2.2)
      plane.turb = TURB.shake * 1.7 // a bump (decays on the next frame)
      if (!S.seated && extras.perk?.('steady')) {
        toast('Steady on your feet (travel tablets)!', 'good', 1.8)
      } else if (!S.seated) {
        const a = Math.random() * Math.PI * 2
        player.velocity.x += Math.cos(a) * BELT.stumble
        player.velocity.z += Math.sin(a) * BELT.stumble * 0.6
        player.velocity.y = 3.2
        toast('Whoa! Hold on to a seat!', 'bad', 1.8)
      } else if (!st.belted) {
        toast('Bonk! Buckle up next time (B).', 'bad', 2.2)
        playSfx('kiosk-error')
      }
    }
    if (T.t >= T.dur) {
      st.turb = null
      plane.turb = 0
      sign(false)
      toast('Smooth air again. Thanks for your patience.', 'good', 3)
    }
  }

  // ---- Tray + dishes ------------------------------------------------------------------------------------------------
  function ensureTray() {
    if (st.tray) return st.tray
    const it = S.seatIt
    if (!it?.tray) return null
    const g = makeTray(3, 0)
    g.scale.setScalar(SC)
    g.position.set(it.tray.x, it.tray.y + 0.05, it.tray.z + 0.17)
    scene.add(g)
    st.tray = { g, dishes: [], seatId: it.id }
    return st.tray
  }
  function lowerTable() {
    if (!S.tray && S.seatId) {
      S.tray = true
      plane.setTray?.(S.seatId, true)
    }
  }
  function addDish(id) {
    const t = ensureTray()
    if (!t) return false
    const slot = TRAY_SLOTS.findIndex((_, i) => !t.dishes.some((d) => d.slot === i))
    if (slot < 0) return false
    lowerTable()
    const item = ITEMS[id]
    const dish = makeDish(id)
    const sp = TRAY_SLOTS[slot]
    dish.g.position.set(t.g.position.x + sp.x * SC, t.g.position.y + t.g.userData.top * SC, t.g.position.z + sp.z * SC)
    dish.g.scale.setScalar(0.01)
    scene.add(dish.g)
    t.dishes.push({ id, dish, slot, left: item.bites, bites: item.bites, pop: 0, born: 0, done: false })
    playSfx('tray-down')
    toast(`${item.icon} ${item.name} is served. Tap EAT (F)!`, 'good', 3.5)
    return true
  }
  function clearTray(loud = true) {
    if (st.tray) {
      for (const d of st.tray.dishes) disposeTree(d.dish.g)
      disposeTree(st.tray.g)
      st.tray = null
      if (loud) playSfx('tray-down')
    }
    st.orders.length = 0
    st.bite = null
  }
  function disposeTree(o) {
    scene.remove(o)
    o.traverse((c) => {
      if (c.isMesh) c.geometry?.dispose?.()
    })
  }
  const onTray = () => (st.tray ? st.tray.dishes.filter((d) => d.left > 0).length : 0) + st.orders.length

  // ---- The menu -----------------------------------------------------------------------------------------------------
  async function openMenu() {
    if (!S.seated || !cruising()) return toast('Sit down in your seat during the cruise to order.', '', 2.5)
    if (hud.isModalOpen?.()) return
    if (onTray() >= MENU.maxTray) return toast('Your tray is full! Finish something first.', '', 2.5)
    const tier = seatTier()
    const list = MENU.items.filter((i) => i.tier >= tier)
    const choices = []
    for (const [cat, label] of CATS) {
      for (const i of list.filter((q) => q.cat === cat)) choices.push({ id: i.id, label: `${i.icon} ${i.name}`, sub: `${label} · ${i.desc}`, badge: String(i.price), disabled: S.coins < i.price })
    }
    playSfx('ui-open')
    const pick = await hud.dialog({ title: tier === 1 ? 'Business menu' : tier === 2 ? 'Premium menu' : 'Economy menu', subtitle: 'Prices in coins. An attendant brings it to your tray.', icon: 'info', choices, cancel: true })
    if (!pick || !S.seated) return
    const item = ITEMS[pick]
    if (!item || !spend(item.price)) return toast('Not enough coins.', 'bad', 2.5)
    st.orders.push({ id: item.id, t: rr(...MENU.deliverIn) })
    playSfx('register')
    toast(`Ordered ${item.icon} ${item.name} (-${item.price} coins). Hang tight!`, '', 3)
  }

  // ---- Eating -------------------------------------------------------------------------------------------------------
  function eat() {
    if (!S.seated) return toast('Sit down to eat.', '', 2)
    if (st.bite) return
    const d = st.tray?.dishes.find((q) => q.left > 0)
    if (!d) return toast(st.orders.length ? 'Your order is on its way...' : 'Nothing on your tray. Order from the menu (M)!', '', 2.5)
    lowerTable()
    st.bite = { d, t: 0, applied: false }
  }
  function biteTick(dt) {
    const b = st.bite
    b.t += dt
    const d = b.d
    const item = ITEMS[d.id]
    if (!b.applied && b.t > 0.28) {
      b.applied = true
      const i = d.bites - d.left
      d.left--
      d.pop = 1
      playSfx(item.sound || 'crunch')
      const pcs = d.dish.pieces
      if (pcs?.length) {
        const a0 = Math.floor((i * pcs.length) / d.bites)
        const a1 = d.left <= 0 ? pcs.length : Math.floor(((i + 1) * pcs.length) / d.bites)
        for (let k = a0; k < Math.max(a1, a0 + 1) && k < pcs.length; k++) pcs[k].visible = false
      }
      if (d.dish.liquid) d.dish.liquid.scale.y = Math.max(0.04, d.left / d.bites)
      if (d.left <= 0) {
        d.done = true
        playSfx('yum')
        toast(`${item.icon} ${item.name}: ${EFFECT_TAG[item.effect] || 'Yum!'}`, 'good', 3)
        gameEvent('meal')
        const buff = { speed: 'speed', jump: 'jump', turbo: 'turbo', full: 'fed', happy: 'speed' }[item.effect]
        if (buff) gameEvent('buff', { buff })
        for (const pc of pcs || []) pc.visible = false
        if (d.dish.liquid) d.dish.liquid.scale.y = 0.001
      }
    }
    if (b.t > 0.85) st.bite = null
  }

  // ---- Seat bar visibility ---------------------------------------------------------------------------------------
  function barKey() {
    const show = S.seated && inFlightStage() && !busyUi()
    const k = `${show}|${st.belted}|${st.sign}|${cruising()}|${S.stage}|${!!st.bite}|${st.tray?.dishes.some((d) => d.left > 0)}|${st.orders.length}`
    if (k === st.barKey) return
    st.barKey = k
    bar.hidden = !show
    bBelt.classList.toggle('on', st.belted)
    bBelt.classList.toggle('warn', st.sign && !st.belted)
    const cr = cruising()
    bMenu.hidden = bScreen.hidden = bPhoto.hidden = !cr
    bEat.hidden = !cr
    bEat.classList.toggle('busy', !!st.bite || !st.tray?.dishes.some((d) => d.left > 0))
    bMenu.classList.toggle('busy', st.orders.length > 0)
  }

  onKey('KeyB', () => S.seated && inFlightStage() && !busyUi() && toggleBelt())
  onKey('KeyM', () => !busyUi() && openMenu())
  onKey('KeyF', () => !busyUi() && S.seated && cruising() && eat())
  onKey('KeyT', () => !busyUi() && S.seated && cruising() && extras.openScreen?.())
  onKey('KeyK', () => !busyUi() && S.seated && cruising() && extras.openPhoto?.())

  // ---- Frame ------------------------------------------------------------------------------------------------------------
  function update(dt) {
    if (st.sign) st.signT += dt
    if (cruising() && !st.turb) {
      st.nextTurb -= dt
      if (st.nextTurb <= 0 && S.cruiseLeft > TURB.duration + 6) startTurb()
    }
    if (st.turb) turbulence(dt)
    for (let i = st.orders.length - 1; i >= 0; i--) {
      const o = st.orders[i]
      o.t -= dt
      if (o.t <= 0 && S.seated) {
        st.orders.splice(i, 1)
        if (!addDish(o.id)) earn(ITEMS[o.id].price) // no room on the tray: refund
      }
    }
    if (st.bite) biteTick(dt)
    if (st.tray) {
      st.tray.g.visible = !!S.tray
      for (const d of st.tray.dishes) {
        d.dish.g.visible = !!S.tray
        d.born = Math.min(1, d.born + dt * 3.5)
        d.pop = Math.max(0, d.pop - dt * 5)
        d.dish.g.scale.setScalar((0.01 + 0.99 * ease(d.born)) * (1 + 0.12 * Math.sin(d.pop * Math.PI)) * SC)
      }
    }
    if (st.toastTimer > 0 && (st.toastTimer -= dt) <= 0) toastEl.hidden = true
    barKey()
  }

  return {
    update,
    sign,
    canStand,
    startTurbulence: startTurb, // dev hook
    toast,
    startCruise() {
      st.nextTurb = rr(...TURB.first)
      sign(false)
    },
    onLanding() {
      // trays stowed, sign on: buckle up for the landing
      if (st.turb) {
        st.turb = null
        plane.turb = 0
      }
      extras.reset?.() // the seat screen and photo mode close for the landing
      clearTray(false)
      if (S.tray && S.seatId) {
        S.tray = false
        plane.setTray?.(S.seatId, false)
      }
      sign(true, 'Preparing for landing')
    },
    reset() {
      extras.reset?.()
      clearTray(false)
      st.belted = false
      st.turb = null
      plane.turb = 0
      st.sign = false
      st.nextTurb = rr(...TURB.first)
      signEl.hidden = true
      bar.hidden = true
      toastEl.hidden = true
      plane.setSeatbelt?.(false)
      st.barKey = ''
    },
    get belted() {
      return st.belted
    },
    get busy() {
      return !!st.bite
    },
    group: new Group(),
  }
}
