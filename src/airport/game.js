import { FLIGHTS, GAME, LANE_XS, SEC, SPAWN_POINT, T, SECURITY_EXIT } from './layout.js'
import { announce, playSfx } from '../audio.js'
import { buildRoute, createDirections } from './directions.js'
import { createInflight } from '../inflight.js'
import { createProgress } from '../progress.js'
import { createCityFun } from './cityfun.js'
import { gameEvent, onGameEvent } from '../events.js'
import { clearBuffs } from '../buffs.js'

// The airport journey: check in -> security -> airside -> board -> plane. Owns the quest state, the
// interaction prompts, the HUD cards and the countdown. World modules register interactables / shops.
export function createGame({ scene, hud, ctx, npcs, security, player, teleport, airside, plane, city, playerBag, bloxity, setSeated, onChange, onEvent, getBuddies }) {
  const S = {
    stage: 'checkin', // checkin | security | airside | boarding | onboard | flying | landing | city
    cruiseLeft: null, // s until the landing starts (null = not cruising yet)
    checkedIn: false,
    flight: null,
    seat: null,
    secStep: 0, // 0 none, 1 pass checked, 2 bag in tray, 3 through arch, 4 cleared
    lane: -1,
    cleared: false,
    coins: GAME.startCoins,
    countdown: GAME.boardingSeconds,
    countdownOn: false,
    boarding: false,
    items: [{ id: 'passport', label: 'Passport' }],
    purchases: {},
    stamps: [],
    flights: 0,
    seated: false,
    zone: 'outside',
    announced: false,
    cabin: 'economy', // economy | premium | business (kiosk)
    boardedEarly: false,
    photoPaid: false, // power bank perk: once per flight
  }
  const changed = () => onChange?.()
  // Progress milestones for the Bloxity features (leaderboards, results ad screen): 'flight' | 'stamp' | 'purchase'.
  const emit = (name) => {
    try {
      onEvent?.(name, S)
    } catch (err) {
      console.warn('[game] onEvent', err)
    }
  }
  const directions = createDirections(scene)
  const spend = (n) => {
    if (S.coins < n) return false
    S.coins -= n
    hud.setCoins(S.coins)
    changed()
    return true
  }
  const earn = (n) => {
    S.coins += n
    hud.setCoins(S.coins)
    changed()
  }
  const extras = {} // seat screen + photo mode hooks (filled in below)
  const inflight = createInflight({ scene, hud, plane, S, spend, earn, extras })
  // Daily streak, missions, flyer tiers, cosmetics, buffs, collectibles (src/progress.js).
  const progress = createProgress({ hud, S, earn, spend, toast: (...a) => inflight.toast(...a) })
  progress.onChange(changed)
  extras.perk = progress.perk
  const cityFun = createCityFun({ scene, ctx, hud, progress, openShop: (shop) => openShop(shop), earn, toast: (...a) => inflight.toast(...a), setObjective: () => setObjective(), player })
  const passengerName = () => bloxity?.authState?.user?.username || bloxity?.authState?.user?.name || 'Traveller'
  const fmt = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`
  const gate = () => airside?.gates?.find((g) => String(g.n) === String(S.flight?.gate)) || airside?.gates?.[0]

  // ---- HUD ---------------------------------------------------------------------------------------
  const sub = () => (S.stage === 'checkin' ? 'North Pole stamp still to collect' : S.flight ? (S.boarding ? `Doors close in ${fmt(S.countdown)}` : `Gate ${S.flight.gate}, boarding in ${fmt(S.countdown)}`) : '')
  function setObjective() {
    const o = {
      checkin: ['Check in', 'North Pole stamp still to collect'],
      security: ['Go through security', sub()],
      airside: ['Explore the airport', sub()],
      boarding: [`Boarding now at Gate ${S.flight?.gate}`, sub()],
      onboard: ['Find a seat', S.cabin === 'business' ? 'Business pods at the front' : S.cabin === 'premium' ? 'Any Economy seat · Premium menu' : 'Any Economy seat'],
      flying: [`${S.flight?.code || 'Flight'} to ${S.flight?.dest || 'the North Pole'}`, S.cruiseLeft != null ? `Landing in ${fmt(S.cruiseLeft)}` : 'Taking off'],
      landing: ['Prepare for landing', 'Seat belt sign is on'],
      city: [`Welcome to ${S.flight?.dest || 'your destination'}`, 'Walk into the terminal to fly again'],
    }[S.stage]
    hud.setObjective({ title: o[0], sub: o[1], directions: S.stage === 'flying' || S.stage === 'landing' || S.stage === 'city' ? null : directions.on })
  }
  function hotbar(selected = 'passport') {
    hud.setHotbar(S.items, selected)
  }
  function addItem(item) {
    if (!S.items.find((i) => i.id === item.id)) S.items.push(item)
    hotbar()
  }
  hud.onSfx((n) => playSfx(n))
  hud.setCoins(S.coins, { animate: false })
  hotbar()
  const useItem = (id) => {
    hotbar(id)
    if (id === 'passport') hud.passport({ name: passengerName(), stamps: S.stamps })
    else if (id === 'boarding') hud.showCard({ id: 'bp', title: `${S.flight.code} to ${S.flight.dest}`, body: `Gate ${S.flight.gate} · Seat ${S.seat || '—'} · ${S.flight.airline}`, icon: 'ticket', duration: 5 })
    else {
      const it = S.items.find((i) => i.id === id)
      const itemId = it?.itemId || ''
      hud.showCard({ id: 'item', title: it?.label || 'Item', body: progress.isGear(itemId) ? `Perk: ${progress.gearText(itemId)}` : 'A souvenir from your travels. Collect them all!', icon: 'bag', duration: 4 })
    }
  }
  hud.onHotbarSelect(useItem)

  // ---- Route / directions ----------------------------------------------------------------------------
  function target() {
    const p = player.position
    if (S.stage === 'checkin') {
      let best = null
      for (const i of ctx.interactables) if (i.kind === 'kiosk' && (!best || Math.hypot(i.x - p.x, i.z - p.z) < Math.hypot(best.x - p.x, best.z - p.z))) best = i
      return best ? { x: best.x, y: 0, z: best.z + 0.4 } : { x: 0, y: 0, z: -14 }
    }
    if (S.stage === 'security') {
      const lane = S.lane >= 0 ? S.lane : 0
      const lx = LANE_XS[lane]
      if (S.secStep === 0) return { x: lx + 1.5, y: T.UP, z: SEC.checkZ + 1.0 }
      if (S.secStep === 1) return { x: lx - 1.8, y: T.UP, z: SEC.trayZ + 0.6 }
      if (S.secStep === 2) return { x: lx, y: T.UP, z: SEC.archZ - 3.5 }
      return { x: lx - 1.9, y: T.UP, z: SEC.collectZ + 0.4 }
    }
    if (S.stage === 'onboard' || S.stage === 'flying') {
      let b = null
      const want = S.cabin === 'business' ? 'business' : 'economy'
      for (const i of ctx.interactables) if (i.kind === 'seat' && (i.cabinClass === 'business' ? 'business' : 'economy') === want && (!b || Math.hypot(i.x - p.x, i.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z))) b = i
      return b ? { x: b.x, y: 0, z: b.z } : { x: p.x, y: 0, z: p.z - 10 }
    }
    const gi = ctx.interactables.find((i) => i.kind === 'gate' && String(i.gate) === String(S.flight?.gate))
    if (gi) return { x: gi.x, y: T.UP, z: gi.z + 1.5 }
    const g = gate()
    if (g) return { x: g.x, y: T.UP, z: g.z + 6 }
    return { x: SECURITY_EXIT.x, y: T.UP, z: -80 }
  }
  function refreshRoute() {
    directions.setRoute(buildRoute({ x: player.position.x, y: player.position.y, z: player.position.z }, target()))
  }
  hud.onDirections((on) => {
    directions.setOn(on)
    if (on) refreshRoute()
    setObjective()
  })
  function showDirections(on = true) {
    directions.setOn(on)
    hud.setDirections(on)
    if (on) refreshRoute()
  }

  // ---- Stage changes ------------------------------------------------------------------------------------
  function toStage(stage) {
    S.stage = stage
    setObjective()
    if (directions.on) refreshRoute()
  }
  function onCheckedIn(res) {
    // Cabin upgrade (coins only; tier perks already applied to the price the kiosk showed)
    const cab = progress.cabinOptions().find((c) => c.id === res.cabin)
    S.cabin = cab && (cab.price === 0 || spend(cab.price)) ? cab.id : 'economy'
    S.checkedIn = true
    S.flight = res.flight || FLIGHTS[0]
    S.seat = res.seat
    S.countdown = GAME.boardingSeconds
    S.countdownOn = true
    addItem({ id: 'boarding', label: 'Boarding pass' })
    S.stamps = S.stamps.slice()
    const hot = progress.dotw()?.code === S.flight.code ? ' · Destination of the week: 2x landing coins!' : ''
    hud.showCard({ id: 'sec', title: 'Boarding pass ready', body: `Head up the escalator to security. ${S.flight.dest} · Gate ${S.flight.gate}${hot}`, icon: 'ticket', tone: 'success', duration: 7 })
    toStage('security')
    showDirections(true)
    playSfx('chime')
  }

  // ---- Interactions -----------------------------------------------------------------------------------------
  function promptFor(it) {
    switch (it.kind) {
      case 'kiosk':
        return S.checkedIn ? { object: 'Self check-in kiosk', verb: 'Already checked in' } : { object: 'Self check-in kiosk', verb: 'Check in' }
      case 'desk':
        return { object: it.airline, verb: 'Talk' }
      case 'info':
        return { object: 'Information desk', verb: 'Ask for directions' }
      case 'shop':
        return { object: it.object, verb: it.verb || 'Browse' }
      case 'podium':
        return S.checkedIn && S.secStep === 0 ? { object: 'Boarding pass check', verb: 'Show boarding pass' } : S.secStep >= 1 && S.lane === it.lane ? null : { object: 'Boarding pass check', verb: S.checkedIn ? 'Show boarding pass' : 'Check in first' }
      case 'tray':
        return S.lane === it.lane && S.secStep === 1 ? { object: 'Carry-on', verb: 'Put in tray' } : null
      case 'collect':
        return S.lane === it.lane && S.secStep === 3 && security.lanes[it.lane].bagState === 'ready' ? { object: 'Your carry-on', verb: 'Collect' } : null
      case 'gate':
        return S.boarding && S.checkedIn && String(it.gate) === String(S.flight?.gate) ? { object: `Gate ${it.gate}`, verb: 'Board flight' } : { object: `Gate ${it.gate}`, verb: 'Check gate' }
      case 'seat':
        if (S.seated) return null
        return it.cabinClass === 'business' && S.cabin !== 'business' && S.stage === 'onboard' ? { object: it.object, verb: 'Business ticket only' } : { object: it.object, verb: 'Sit' }
      case 'sit':
        return S.seated ? null : { object: 'Seat', verb: 'Sit' }
      case 'massage':
        return { object: it.object || 'Serenity Massage', verb: it.verb || 'Book massage' }
      case 'massage-bed':
        return { object: 'Massage bed', verb: 'Lie down' }
      case 'custom':
        return it.prompt?.() || null
      default:
        return null
    }
  }
  function say(npc, text) {
    npcs.say(npc, text)
    playSfx('ui-click')
  }
  // Prices in coins only. Food/drinks give a short buff on the spot; gear gives a lasting perk and sits in the
  // hotbar; souvenirs go to the hotbar too (progress.decorate / onBought).
  function openShop(shop) {
    hud.shop({
      title: shop.name,
      subtitle: 'Prices in coins · food and drinks give a boost, gear gives a perk',
      items: shop.items.map((it) => progress.decorate(shop.id, it)),
      getCoins: () => S.coins,
      onBuy: (item) => {
        if (S.coins < item.price) return false
        S.coins -= item.price
        hud.setCoins(S.coins)
        const key = `${shop.id}-${item.id}`
        S.purchases[key] = (S.purchases[key] || 0) + 1
        const line = progress.onBought(shop.id, item)
        if (!progress.isConsumable(shop.id, item)) addItem({ id: `buy-${key}`, label: item.name, itemId: item.id })
        inflight.toast(line, 'good', 3.5)
        changed()
        emit('purchase')
        playSfx('register')
        return true
      },
    })
  }
  function use(it) {
    switch (it.kind) {
      case 'kiosk':
        if (S.checkedIn) return
        hud.kiosk({ passenger: passengerName(), flights: FLIGHTS, cabins: progress.cabinOptions(), getCoins: () => S.coins, dotw: progress.dotw()?.code, onComplete: onCheckedIn, onClose: () => {} })
        playSfx('kiosk-beep')
        break
      case 'desk': {
        const n = ctx.npcs[it.npc]
        if (n?.__npc) say(n.__npc, n.line)
        break
      }
      case 'info': {
        const on = !directions.on
        showDirections(true)
        hud.showCard({ id: 'info', title: 'Directions on', body: 'Follow the blue arrows on the floor.', icon: 'info', duration: 4 })
        void on
        break
      }
      case 'shop': {
        const shop = ctx.shops.find((s) => s.id === it.shopId)
        if (shop) openShop(shop)
        break
      }
      case 'podium': {
        if (!S.checkedIn) {
          hud.showCard({ id: 'np', title: 'Check in first', body: 'You need a boarding pass. Find a self check-in kiosk downstairs.', icon: 'ticket', duration: 4 })
          return
        }
        S.lane = it.lane
        S.secStep = 1
        const st = ctx.npcs.find((n) => n.role === 'security' && n.lane === it.lane)
        if (st?.__npc) say(st.__npc, 'Thank you! Put your bag in the tray.')
        hud.showSteps([{ n: 1, label: 'Bag in a tray', icon: 'bag' }, { n: 2, label: 'Walk through the arch', icon: 'walk' }, { n: 3, label: 'Collect your bag', icon: 'bag' }], 0)
        hud.showCard({ id: 'sc', title: 'Your bag goes through the scanner', body: 'Put it in the glowing tray, walk through the arch, then collect it at the end.', icon: 'bag', button: 'Got it', duration: 0 })
        playSfx('kiosk-confirm')
        if (directions.on) refreshRoute()
        break
      }
      case 'tray': {
        playerBag.visible = false
        security.sendBag(it.lane)
        S.secStep = 2
        const st = ctx.npcs.find((n) => n.role === 'arch' && n.lane === it.lane)
        if (st?.__npc) say(st.__npc, 'Thank you! Now walk through the arch.')
        hud.showSteps([{ n: 1, label: 'Bag in a tray', icon: 'bag' }, { n: 2, label: 'Walk through the arch', icon: 'walk' }, { n: 3, label: 'Collect your bag', icon: 'bag' }], 1)
        hud.hideCard('sc')
        if (directions.on) refreshRoute()
        break
      }
      case 'collect': {
        security.takeBag(it.lane)
        playerBag.visible = true
        S.secStep = 4
        S.cleared = true
        hud.showSteps(null)
        hud.showCard({ id: 'clear', title: 'Security cleared', body: "You're ready to head to your gate. Have a good flight!", icon: 'check', tone: 'success', duration: 7 })
        earn(50)
        toStage('airside')
        playSfx('chime')
        break
      }
      case 'gate': {
        if (S.boarding && S.checkedIn) boardPlane()
        else hud.showCard({ id: 'g', title: `Gate ${it.gate}`, body: S.flight && String(it.gate) === String(S.flight.gate) ? `Boarding in ${fmt(S.countdown)}` : 'This gate is not boarding your flight.', icon: 'plane', duration: 4 })
        break
      }
      case 'seat':
        if (it.cabinClass === 'business' && S.cabin !== 'business' && S.stage === 'onboard') {
          hud.showCard({ id: 'biz', title: 'Business class only', body: 'Upgrade at the check-in kiosk next time. Economy seats are further back.', icon: 'ticket', duration: 4 })
          break
        }
        sit(it)
        break
      case 'sit':
        sit(it)
        break
      case 'custom':
        it.use?.()
        break
      case 'massage':
        hud.dialog({ title: it.object || 'Serenity Massage', subtitle: 'Relax before your flight', icon: 'info', choices: [{ id: 'neck', label: 'Neck and shoulders', sub: '10 min', badge: '150' }, { id: 'full', label: 'Full relax', sub: '20 min', badge: '260' }], confirm: 'Book', cancel: true }).then((c) => {
          if (!c) return
          const cost = c === 'neck' ? 150 : 260
          if (S.coins < cost) return hud.showCard({ id: 'm', title: 'Not enough coins', body: 'Earn more coins at the airport.', icon: 'info', duration: 3 })
          S.coins -= cost
          hud.setCoins(S.coins)
          S.massageBooked = true
          changed()
          playSfx('register')
          hud.showCard({ id: 'm', title: 'Massage booked', body: 'Lie down on a free massage bed.', icon: 'check', tone: 'success', duration: 5 })
        })
        break
      case 'massage-bed':
        if (!S.massageBooked) return hud.showCard({ id: 'm', title: 'Book a massage first', body: 'Ask at the reception desk.', icon: 'info', duration: 3 })
        sit({ ...it, seat: { x: it.x, y: it.y - 1.3, z: it.z, yaw: it.yaw || 0, label: 'Massage bed' }, massage: true })
        S.massageBooked = false
        gameEvent('massage')
        inflight.toast('💆 So relaxing... you feel light on your feet (walk 15% faster for 3 min).', 'good', 4)
        break
    }
  }
  function boardPlane(teleported = false) {
    if (!S.boarding) return
    const B = progress.boarding
    if (!teleported && !S.boardedEarly && S.countdown > B.doorsSecs - B.earlySecs) {
      S.boardedEarly = true
      earn(B.earlyCoins)
      gameEvent('early')
      inflight.toast(`🐦 Early bird! +${B.earlyCoins} coins for boarding early.`, 'good', 3.5)
    }
    S.boarding = false
    S.countdownOn = false
    hud.showCard({ id: 'bpc', title: 'Boarding pass checked', body: `${S.flight.code}, Gate ${S.flight.gate}. Enjoy your flight`, icon: 'check', tone: 'success', duration: 3 })
    hud.showFade(500).then(() => {
      toStage('onboard')
      S.zone = 'plane'
      hud.hideCard()
      teleport(plane.bridgeEntry.x, plane.bridgeEntry.y ?? 0, plane.bridgeEntry.z, Math.PI)
      hud.hideFade(700)
      hud.showCard({ id: 'wel', title: `Welcome aboard ${S.flight.code} to ${S.flight.dest}`, body: 'Please find your seat and make yourself comfortable.', icon: 'plane', duration: 6 })
      showDirections(false)
      announce(`Welcome aboard flight ${S.flight.code} to ${S.flight.dest}. Please find your seat.`)
    })
  }
  function sit(it) {
    const seat = it.seat || { x: it.x, y: Math.max(0, (it.y ?? 1.3) - 1.3), z: it.z, yaw: it.seatYaw || 0 }
    S.seated = true
    S.exitPos = it.exit || { x: p0().x, y: p0().y, z: p0().z }
    S.seatId = it.id
    S.seatIt = it
    S.tray = false
    setSeated?.(true, seat)
    hud.showPrompt(null)
    if (S.stage === 'onboard' && it.kind === 'seat') {
      S.seat = seat.label?.replace('Seat ', '') || S.seat
      S.stage = 'flying'
      hud.showCard({ id: 'tray', title: 'Seat belt fastened', body: 'Sit back. Press any movement key to stand.', icon: 'plane', duration: 5 })
      setObjective()
      S.cruiseLeft = null
      S.countdownOn = false // the boarding clock is over: the objective now shows the landing time
      S.boarding = false
      plane.takeoff?.start()
      inflight.sign(true, 'Take-off')
      announce(`Cabin crew, prepare for departure. Flight ${S.flight.code} is taking off.`)
    }
  }

  // ---- Flight: cruise -> landing -> destination city -> Fly Again -------------------------------------------
  function startCruise() {
    if (S.stage !== 'flying' || S.cruiseLeft != null) return // once per flight
    S.cruiseLeft = GAME.cruiseSeconds
    inflight.startCruise()
    S._lastCruiseSec = -1
    setObjective()
    hud.showCard({ id: 'cruise', title: 'Cruising altitude', body: `Landing in ${S.flight.dest} soon. Relax, or skip ahead.`, icon: 'plane', button: 'Skip time', onButton: () => (S.cruiseLeft = Math.min(S.cruiseLeft ?? 0, 0.01)), duration: 0 })
    announce(`This is your captain speaking. We have reached cruising altitude. We expect to land in ${S.flight.dest} shortly.`)
  }
  function beginLanding() {
    S.cruiseLeft = null
    S.stage = 'landing'
    setObjective()
    hud.showCard({ id: 'cruise', title: 'Preparing for landing', body: 'Seat belt sign is on. Please take your seat.', icon: 'plane', duration: 6 })
    announce(`Cabin crew, please prepare for landing in ${S.flight.dest}.`)
    inflight.onLanding()
    plane.landing?.start(GAME.landingSeconds)
  }
  // Doors closed before you boarded: rebook (coins, short wait) or fly standby (free, longer wait).
  function missedFlight() {
    const B = progress.boarding
    S.boarding = false
    S.countdownOn = false
    gate()?.setOpen?.(false)
    hud.hideCard('brd')
    announce(`Flight ${S.flight.code} to ${S.flight.dest} has closed.`)
    playSfx('kiosk-error')
    hud
      .dialog({
        title: `You missed ${S.flight.code}!`,
        subtitle: 'The gate doors closed. Catch the next departure to the same city.',
        icon: 'plane',
        choices: [
          { id: 'rebook', label: 'Rebook on the next flight', sub: `Boarding in ${B.rebookWait} s`, badge: `${B.rebookCoins} coins`, disabled: S.coins < B.rebookCoins },
          { id: 'standby', label: 'Fly standby', sub: `Free · boarding in ${Math.round(B.standbyWait / 60)} min` },
        ],
        cancel: false,
      })
      .then((c) => {
        const paid = c === 'rebook' && spend(B.rebookCoins)
        S.countdown = paid ? B.rebookWait : B.standbyWait
        S.countdownOn = true
        hud.showCard({ id: 'rb', title: paid ? 'Rebooked!' : 'On standby', body: `Same gate (${S.flight.gate}). Boarding in ${fmt(S.countdown)}. Don't miss it this time!`, icon: 'ticket', duration: 6 })
        if (S.stage === 'boarding') toStage('airside')
        setObjective()
      })
  }

  function arrive() {
    if (S.stage !== 'landing') return
    hud.showFade(700).then(() => {
      if (S.seated) {
        S.seated = false
        setSeated?.(false)
      }
      S.tray = false
      plane.landing?.stop()
      plane.takeoff?.stop()
      const code = S.flight?.city || 'NPL'
      city.build(code)
      const sp = city.spawn()
      teleport(sp.x, sp.y, sp.z, 0)
      S.zone = 'city'
      S.stage = 'city'
      inflight.reset()
      S.boarding = false
      S.countdownOn = false
      S.flights++
      const isNew = !S.stamps.some((st) => st.label === S.flight.dest)
      if (isNew) S.stamps.push({ label: S.flight.dest, date: new Date().toISOString().slice(0, 10) })
      let buddies = 0
      try {
        buddies = getBuddies?.() || 0
      } catch {
        buddies = 0
      }
      const pay = progress.arrival({ flight: S.flight, cabin: S.cabin, isNew, buddies })
      cityFun.build(code)
      changed()
      emit('flight')
      setObjective()
      hud.hideCard()
      hud.hideFade(900)
      playSfx('chime')
      const extra = pay.lines.slice(1).map(([l, n]) => `${l} +${n}`).join(' · ')
      hud.showCard({ id: 'arrived', title: `Welcome to ${S.flight.dest}! +${pay.coins} coins`, body: `${isNew ? `New ${S.flight.dest} passport stamp. ` : ''}${extra ? `${extra}. ` : ''}Try the souvenir stall, photo spot and sprint tour on the plaza, or tap Fly again.`, icon: 'stamp', tone: 'success', button: 'Fly again', onButton: flyAgain, duration: 0 })
    })
  }
  function resetTrip() {
    S.stage = 'checkin'
    S.checkedIn = false
    S.flight = null
    S.seat = null
    S.secStep = 0
    S.lane = -1
    S.cleared = false
    S.countdown = GAME.boardingSeconds
    S.countdownOn = false
    S.boarding = false
    S.seated = false
    S.zone = 'outside'
    S.announced = false
    S.cruiseLeft = null
    S.massageBooked = false
    S.tray = false
    S.seatIt = null
    S.cabin = 'economy'
    S.boardedEarly = false
    S.photoPaid = false
    cityFun.clear()
    clearBuffs()
    inflight.reset()
    S.items = S.items.filter((i) => i.id !== 'boarding')
    hotbar()
    for (const g of airside?.gates || []) g.setOpen?.(false)
    playerBag.visible = true
  }
  let leaving = false
  function flyAgain() {
    if (S.stage !== 'city' || leaving) return
    leaving = true
    announce('Heading back to the airport.')
    hud.showFade(700).then(() => {
      city.clear()
      resetTrip()
      teleport(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z, SPAWN_POINT.facing)
      hud.hideCard()
      hud.hideFade(900)
      showDirections(true)
      setObjective()
      hud.showCard({ id: 'start', title: 'Fly again!', body: 'Check in for your next flight: follow the blue arrows to a kiosk.', icon: 'ticket', duration: 0 })
      leaving = false
    })
  }
  // plane.js events (wired in main.js): the cruise starts when the take-off ends, the city when the landing ends
  function onPlaneEvent(name) {
    if (name === 'takeoff-complete') startCruise()
    else if (name === 'landing-complete') arrive()
  }
  const p0 = () => player.position
  function stand() {
    if (!S.seated) return
    if (!inflight.canStand()) return
    S.seated = false
    setSeated?.(false)
    if (S.exitPos) teleport(S.exitPos.x, S.exitPos.y ?? 0, S.exitPos.z, Math.PI)
    if (S.tray) plane.setTray?.(S.seatId, false)
    S.tray = false
  }

  // ---- Frame update -------------------------------------------------------------------------------------
  let best = null
  let promptKey = ''
  let acc = 0
  function update(dt, t, facing) {
    const p = player.position
    // countdown
    if (S.countdownOn && !S.boarding) {
      S.countdown -= dt
      acc += dt
      if (S.countdown <= 0) {
        S.boarding = true
        S.countdown = 120
        gate()?.setOpen?.(true)
        if (S.stage === 'airside' || S.stage === 'security') {
          toStage(S.cleared ? 'boarding' : S.stage)
        }
        hud.showCard({ id: 'brd', title: `Boarding now at Gate ${S.flight.gate}`, body: `Walk there in the first ${progress.boarding.earlySecs} s for an early-bird bonus, or skip the walk.`, icon: 'plane', button: 'Teleport onboard', onButton: () => S.cleared && boardPlane(true), duration: 0 })
        announce(`Flight ${S.flight.code} to ${S.flight.dest} is now boarding at Gate ${S.flight.gate}.`)
      }
    } else if (S.boarding && S.countdown > 0 && S.stage !== 'flying') {
      S.countdown -= dt
      if (S.countdown <= 0 && (S.stage === 'security' || S.stage === 'airside' || S.stage === 'boarding')) missedFlight()
    }
    inflight.update(dt, t)
    progress.update(dt)
    cityFun.update(dt, t)
    if (S.cruiseLeft != null) {
      S.cruiseLeft -= dt
      const sec = Math.max(0, Math.floor(S.cruiseLeft))
      if (sec !== S._lastCruiseSec) {
        S._lastCruiseSec = sec
        hud.setObjectiveSub(`Landing in ${fmt(S.cruiseLeft)}`)
      }
      if (S.cruiseLeft <= 0) beginLanding()
    }
    if (S.stage === 'city' && city.built) {
      const d = city.built.door
      const near = Math.abs(p.x - d.x) < 3 && p.z - d.z < 4.5
      city.update(dt, near)
      if (!leaving && Math.abs(p.x - d.x) < 1.6 && p.z - d.z < 1.4) flyAgain()
    } else if (city.built) city.update(dt, false)
    if (Math.floor(S.countdown) !== S._lastSec) {
      S._lastSec = Math.floor(S.countdown)
      hud.setObjectiveSub(sub())
    }
    // arch trigger
    if (S.stage === 'security' && S.lane >= 0 && (S.secStep === 1 || S.secStep === 2)) {
      const a = security.lanes[S.lane].archSensor
      if (a && Math.abs(p.x - a.x) < a.w && Math.abs(p.z - a.z) < a.d + 0.3 && p.y > T.UP - 0.5) {
        if (S.secStep === 2) {
          security.archBeep(S.lane, true)
          S.secStep = 3
          hud.showSteps([{ n: 1, label: 'Bag in a tray', icon: 'bag' }, { n: 2, label: 'Walk through the arch', icon: 'walk' }, { n: 3, label: 'Collect your bag', icon: 'bag' }], 2)
          if (directions.on) refreshRoute()
        } else if (!S._warn || t - S._warn > 4) {
          S._warn = t
          security.archBeep(S.lane, false)
          hud.showCard({ id: 'warn', title: 'Put your bag in the tray', body: 'Use the tray table on the left before the arch.', icon: 'bag', duration: 3 })
        }
      }
    }
    // auto-advance stage when reaching the upper floor / airside
    if (S.stage === 'security' && S.cleared) toStage('airside')
    // nearest interactable
    const fx = -Math.sin(facing)
    const fz = -Math.cos(facing)
    let bestScore = 1e9
    best = null
    if (!S.seated && !hud.isModalOpen()) {
      for (const it of ctx.interactables) {
        const dx = it.x - p.x
        const dz = it.z - p.z
        const d = Math.hypot(dx, dz)
        if (d > (it.radius || 2)) continue
        if (Math.abs((it.y ?? 1.3) - (p.y + 1.2)) > 2.6) continue
        // plane + world live far apart; the radius check already handles it
        const pr = promptFor(it)
        if (!pr) continue
        const ahead = (dx * fx + dz * fz) / (d || 1)
        const score = d - ahead * 0.6
        if (score < bestScore) {
          bestScore = score
          best = { it, pr }
        }
      }
    }
    const key = best ? `${best.it.id}|${best.pr.verb}` : S.seated ? `seated${S.tray}` : ''
    if (key !== promptKey) {
      promptKey = key
      if (S.seated) hud.showPrompt(S.seatId ? { key: 'E', object: 'Seat', verb: S.tray ? 'Raise tray' : 'Lower tray' } : null)
      else hud.showPrompt(best ? { key: 'E', object: best.pr.object, verb: best.pr.verb } : null)
    }
    directions.update(dt, t, p)
    // route refresh every second when active
    if (directions.on && (S._rt = (S._rt || 0) + dt) > 1.5) {
      S._rt = 0
      refreshRoute()
    }
  }
  hud.onPrompt(() => {
    if (S.seated && S.seatId && String(S.seatId).startsWith('seat')) {
      S.tray = !S.tray
      plane.setTray?.(S.seatId, S.tray)
      playSfx('ui-click')
    } else if (best) use(best.it)
  })

  // ---- Saved progress (src/net.js): coins, shop purchases, passport stamps, completed flights ------------
  function snapshot() {
    return { coins: S.coins, purchases: { ...S.purchases }, stamps: S.stamps.map((s) => ({ ...s })), flights: S.flights, ...progress.snapshot() }
  }
  // Applies the server's save (null = new account: keep the fresh state). Fields are optional.
  function hydrate(doc) {
    if (!doc) return
    if (Number.isFinite(doc.coins)) S.coins = doc.coins
    if (Number.isFinite(doc.flights)) S.flights = doc.flights
    if (Array.isArray(doc.stamps)) S.stamps = doc.stamps.map((s) => ({ label: s.label, date: s.date }))
    if (doc.purchases && typeof doc.purchases === 'object') {
      S.purchases = { ...doc.purchases }
      for (const [key, n] of Object.entries(S.purchases)) {
        if (!(n > 0)) continue
        const shop = ctx.shops.find((sh) => key.startsWith(`${sh.id}-`))
        const item = shop?.items.find((i) => `${shop.id}-${i.id}` === key)
        if (item && !progress.isConsumable(shop.id, item)) addItem({ id: `buy-${key}`, label: item.name, itemId: item.id })
      }
    }
    progress.hydrate(doc)
    hud.setCoins(S.coins, { animate: false })
    emit('hydrate')
  }

  // start
  setObjective()
  hud.setDirections(false)
  hud.showCard({ id: 'start', title: 'Check in for your flight', body: 'Follow the blue arrows to a self check-in kiosk.', icon: 'ticket', duration: 0 })
  showDirections(true)
  setObjective()

  // Coins from a completed rewarded ad.
  function grantCoins(n) {
    S.coins += n
    hud.setCoins(S.coins)
    changed()
    playSfx('register')
  }
  // power bank perk: a few coins for the first photo of each flight
  const offPhoto = (kind) => {
    if (kind === 'photo' && !S.photoPaid && progress.perk('charged') && (S.stage === 'flying' || S.stage === 'landing')) {
      S.photoPaid = true
      earn(5)
    }
  }
  onGameEvent(offPhoto)

  return {
    S,
    progress,
    openShop,
    grantCoins,
    snapshot,
    hydrate,
    useItem,
    items: () => S.items,
    update,
    stand,
    use,
    onPlaneEvent,
    flyAgain,
    inflight,
    extras,
    earn,
    toStage,
    sit,
    get best() {
      return best
    },
    // dev helper: jump to a stage
    warp(stage) {
      if (stage === 'city') {
        if (!S.checkedIn) onCheckedIn({ flight: FLIGHTS[0], seat: '12C', bags: 0 })
        S.stage = 'landing'
        arrive()
      }
      if (stage === 'checkedin') onCheckedIn({ flight: FLIGHTS[0], seat: '12C', bags: 0 })
      if (stage === 'cleared') {
        if (!S.checkedIn) onCheckedIn({ flight: FLIGHTS[0], seat: '12C', bags: 0 })
        S.cleared = true
        S.secStep = 4
        toStage('airside')
      }
    },
  }
}
