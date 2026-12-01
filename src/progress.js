// Engagement systems on top of the airport journey: daily login streak, daily + weekly missions,
// frequent-flyer points and tiers (with perks), coin-bought cosmetics, shop item effects (buffs + gear
// perks), hidden snow globes / city postcards, seat-screen best scores and the Destination of the Week.
// Saved with the rest of the progress (game.snapshot() merges snapshot() here; backend sanitize.ts bounds it).
// Every reward and price is in coins: nothing is bought with Gems/Robux (root CLAUDE.md).
import { FLIGHTS, GAME } from './airport/layout.js'
import {
  BOARDING, BUDDY, BUFFS, CABINS, CITY_CODES, CITY_SOUVENIRS, COINS_GLOBE, CONSUMABLE_RULES, COSMETICS, DAILY_COUNT, DAILY_MISSIONS, DAILY_REWARDS, DAILY_XP,
  DEFAULT_EQUIPPED, DOTW_MULT, FOOD_SHOPS, GEAR_PERKS, GLOBES, SNOWY, TIERS, WEEKLY_COUNT, WEEKLY_MISSIONS, XP,
} from './progressData.js'
import { onGameEvent } from './events.js'
import { addBuff, buffEnv, buffList, tickBuffs } from './buffs.js'
import { playSfx } from './audio.js'

const DAY_MS = 86_400_000
const pad = (n) => String(n).padStart(2, '0')
export const dayKey = (t) => {
  const d = new Date(t)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}
function isoWeek(t) {
  const d = new Date(t)
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7))
  const y0 = Date.UTC(x.getUTCFullYear(), 0, 1)
  return { year: x.getUTCFullYear(), week: Math.ceil(((x - y0) / DAY_MS + 1) / 7) }
}
export const weekKey = (t) => {
  const w = isoWeek(t)
  return `${w.year}-W${pad(w.week)}`
}
function seeded(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}
function pick(pool, n, seed) {
  const r = seeded(seed)
  const a = pool.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a.slice(0, n)
}
const fmtLeft = (ms) => {
  const h = Math.max(0, Math.floor(ms / 3_600_000))
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h >= 1 ? `${h}h ${Math.floor((ms % 3_600_000) / 60_000)}m` : `${Math.max(1, Math.ceil(ms / 60_000))}m`
}
export const GLOBE_TOTAL = GLOBES.land.length + GLOBES.air.length + GLOBES.cabin.length + GLOBES.city.length * CITY_CODES.length
const COSMETIC = Object.fromEntries(COSMETICS.map((c) => [c.id, c]))
const CITY_NAME = { NPL: 'North Pole', CDG: 'Paris', FCO: 'Rome', EDI: 'Edinburgh', LAP: 'Lapland', KEF: 'Reykjavik' }

export function createProgress({ hud, S, earn, spend, toast }) {
  const P = {
    daily: { last: '', streak: 0 },
    missions: { day: '', d: [], week: '', w: [] },
    missionsDone: 0,
    xp: 0,
    found: [],
    owned: COSMETICS.filter((c) => c.price === 0).map((c) => c.id),
    equipped: { ...DEFAULT_EQUIPPED },
    best: {},
    week: { id: '', flights: 0 },
  }
  let offset = 0 // server clock - local clock (ms)
  let isReady = false
  let changed = () => {}
  const lookFns = new Set()
  const now = () => Date.now() + offset
  const save = () => changed()

  // ---- days, weeks, missions -------------------------------------------------------------------------------
  const DEF = { d: Object.fromEntries(DAILY_MISSIONS.map((m) => [m.id, m])), w: Object.fromEntries(WEEKLY_MISSIONS.map((m) => [m.id, m])) }
  function rollover() {
    const t = now()
    const day = dayKey(t)
    const week = weekKey(t)
    const M = P.missions
    if (M.day !== day || !M.d.length) {
      M.day = day
      M.d = pick(DAILY_MISSIONS, DAILY_COUNT, `d${day}`).map((m) => ({ id: m.id, n: 0, c: false }))
    }
    if (M.week !== week || !M.w.length) {
      M.week = week
      M.w = pick(WEEKLY_MISSIONS, WEEKLY_COUNT, `w${week}`).map((m) => ({ id: m.id, n: 0, c: false, ...(m.uniq ? { s: [] } : {}) }))
    }
    if (P.week.id !== week) P.week = { id: week, flights: 0 }
  }
  function track(kind, data = {}) {
    if (!isReady) return
    rollover()
    let hit = false
    for (const list of ['d', 'w']) {
      for (const m of P.missions[list]) {
        const def = DEF[list][m.id]
        if (!def || def.kind !== kind || m.n >= def.n) continue
        if (def.uniq) {
          const key = String(data.key || '')
          if (!key || m.s?.includes(key)) continue
          m.s = [...(m.s || []), key]
          m.n = m.s.length
        } else m.n = Math.min(def.n, m.n + (data.n || 1))
        hit = true
        if (m.n >= def.n) {
          toast?.(`🎯 Mission complete: ${def.text}! Claim it in Journey.`, 'good', 4)
          playSfx('chime')
        }
      }
    }
    if (hit) {
      save()
      refreshButton()
    }
  }
  function claim(list, id) {
    const m = P.missions[list].find((x) => x.id === id)
    const def = DEF[list][id]
    if (!m || !def || m.c || m.n < def.n) return
    m.c = true
    P.missionsDone++
    earn(def.coins)
    addXp(list === 'd' ? XP.daily : XP.weekly)
    playSfx('register')
    save()
    refreshButton()
  }
  const claimableMissions = () => ['d', 'w'].reduce((a, l) => a + P.missions[l].filter((m) => !m.c && m.n >= (DEF[l][m.id]?.n ?? 1e9)).length, 0)
  const dailyReady = () => isReady && P.daily.last !== dayKey(now())
  const claimable = () => claimableMissions() + (dailyReady() ? 1 : 0)

  // ---- daily login streak -----------------------------------------------------------------------------------
  function nextStreak() {
    const yesterday = dayKey(now() - DAY_MS)
    return P.daily.last === yesterday ? P.daily.streak + 1 : 1
  }
  const rewardFor = (streak) => DAILY_REWARDS[(streak - 1) % DAILY_REWARDS.length]
  function claimDaily() {
    if (!dailyReady()) return 0
    const streak = nextStreak()
    const coins = rewardFor(streak)
    P.daily = { last: dayKey(now()), streak }
    earn(coins)
    addXp(DAILY_XP)
    playSfx('register')
    save()
    refreshButton()
    return coins
  }
  function dailyDays(box) {
    const ready = dailyReady()
    const streak = ready ? nextStreak() : P.daily.streak
    const pos = ((streak - 1) % 7) + 1 // 1..7 within the cycle
    const days = document.createElement('div')
    days.className = 'hud-days'
    for (let i = 1; i <= 7; i++) {
      const d = document.createElement('div')
      d.className = `hud-day${i < pos || (i === pos && !ready) ? ' got' : i === pos ? ' today' : ''}`
      d.innerHTML = `Day ${i}<b>${DAILY_REWARDS[i - 1]}</b>`
      days.append(d)
    }
    box.append(days)
  }
  function openDaily() {
    if (!dailyReady()) return
    if (hud.isModalOpen()) return void setTimeout(openDaily, 4000)
    const streak = nextStreak()
    const coins = rewardFor(streak)
    hud.panel({
      title: 'Daily reward',
      subtitle: streak > 1 ? `${streak}-day streak! Come back tomorrow to keep it going.` : 'Log in every day for bigger rewards.',
      icon: 'check',
      build: (_t, body, redraw) => {
        dailyDays(body)
        const big = document.createElement('div')
        big.className = 'hud-big'
        big.textContent = dailyReady() ? `+${coins} coins today` : `Claimed! Day ${P.daily.streak} streak`
        body.append(big)
        const sub = document.createElement('div')
        sub.className = 'hud-center'
        sub.textContent = `Missing a day resets the streak. Day 7 pays ${DAILY_REWARDS[6]}.`
        body.append(sub)
        body.append(
          hud.rows([
            dailyReady()
              ? { icon: '🎁', label: `Claim ${coins} coins`, sub: `+${DAILY_XP} flyer points`, tone: 'ready', button: { label: 'Claim', onClick: () => (claimDaily(), redraw()) } }
              : { icon: '✅', label: 'See your missions', sub: 'Daily and weekly goals pay coins and flyer points', tone: 'done', button: { label: 'Journey', onClick: () => open('missions') } },
          ]),
        )
      },
    })
  }

  // ---- flyer points + tiers ------------------------------------------------------------------------------------
  const tierIndex = (xp = P.xp) => {
    let i = 0
    TIERS.forEach((t, k) => xp >= t.xp && (i = k))
    return i
  }
  const tier = () => TIERS[tierIndex()]
  const atLeast = (id) => tierIndex() >= TIERS.findIndex((t) => t.id === id)
  function addXp(n) {
    if (!(n > 0)) return
    const before = tierIndex()
    P.xp += Math.round(n)
    const after = tierIndex()
    if (after > before) {
      const t = TIERS[after]
      playSfx('chime')
      hud.showCard({ id: 'tier', title: `${t.name} Flyer!`, body: `New perks: ${t.perks.join(' · ')}`, icon: 'plane', tone: 'success', button: 'See perks', onButton: () => open('flyer'), duration: 10 })
      emitLook()
    }
    save()
  }

  // ---- perks, shop effects, prices ------------------------------------------------------------------------------
  const owns = (itemId) => Object.entries(S.purchases).some(([k, n]) => n > 0 && k.endsWith(`-${itemId}`))
  function perk(name) {
    for (const [id, g] of Object.entries(GEAR_PERKS)) if (g.perk === name && owns(id)) return true
    return false
  }
  function consumable(shopId, item) {
    if (GEAR_PERKS[item.id]) return null
    const text = `${item.id} ${item.name}`.toLowerCase()
    for (const [re, kind] of CONSUMABLE_RULES) if (re.test(text)) return kind
    return FOOD_SHOPS.includes(shopId) ? 'fed' : null
  }
  // What the shop card shows under an item, and whether it is gear you already own.
  function decorate(shopId, item) {
    const g = GEAR_PERKS[item.id]
    const buff = consumable(shopId, item)
    const { price, was } = priceFor(shopId, item)
    return {
      ...item,
      price,
      was,
      note: g ? `Perk: ${g.text}` : buff ? `${BUFFS[buff].icon} ${BUFFS[buff].desc}` : item.note,
      owned: g ? () => perk(g.perk) && owns(item.id) : undefined,
    }
  }
  function priceFor(shopId, item) {
    const base = item.price
    let price = base
    if (shopId === 'lounge-first' && item.id === 'lounge-pass' && atLeast('gold')) price = 0
    if (shopId === 'lounge-jet' && item.id === 'suite' && atLeast('platinum')) price = 0
    if (shopId.startsWith('city-') && perk('adapter')) price = Math.round(base * 0.9)
    return { price, was: price !== base ? base : null }
  }
  // After a shop purchase: buffs for food, mission tracking. Returns a line for the toast.
  function onBought(shopId, item) {
    const buff = consumable(shopId, item)
    track('purchase')
    if (shopId.startsWith('city-')) track('city-shop')
    if (buff) {
      addBuff(buff)
      if (!shopId.startsWith('city-')) track('food')
      return `${BUFFS[buff].icon} ${BUFFS[buff].label}: ${BUFFS[buff].desc} for ${BUFFS[buff].secs} s`
    }
    const g = GEAR_PERKS[item.id]
    return g ? `New perk: ${g.text}` : 'Souvenir added to your collection'
  }
  const isGear = (itemId) => !!GEAR_PERKS[itemId]
  const isConsumable = (shopId, item) => !!consumable(shopId, item)
  const gearText = (itemId) => GEAR_PERKS[itemId]?.text || ''
  function cabinOptions() {
    return CABINS.map((c) => {
      let price = c.price
      let note = ''
      if (c.id === 'business' && atLeast('gold')) price = Math.round(c.price / 2)
      if (c.id === 'premium' && atLeast('platinum')) {
        price = 0
        note = 'Platinum: free'
      }
      return { ...c, price, note, sub: price !== c.price && c.id === 'business' ? `${c.sub} · Gold half price` : c.sub }
    })
  }

  // ---- arrival: every coin source in one breakdown -----------------------------------------------------------------
  const dotw = () => {
    const w = isoWeek(now())
    return FLIGHTS[(w.year * 53 + w.week) % FLIGHTS.length]
  }
  function arrival({ flight, cabin = 'economy', isNew, buddies = 0 }) {
    const base = GAME.arrivalReward
    const lines = [[`Landing`, base]]
    if (isNew) lines.push(['First visit bonus', base])
    const hot = flight && dotw()?.code === flight.code
    if (hot) lines.push(['Destination of the week', base * (DOTW_MULT - 1)])
    const cab = CABINS.find((c) => c.id === cabin)
    if (cab?.landing) lines.push([`${cab.name} ticket`, cab.landing])
    const t = tier()
    if (t.landing) lines.push([`${t.name} flyer +${t.landing}%`, Math.round((base * t.landing) / 100)])
    if (perk('lucky')) lines.push(['Lucky charm +10%', Math.round(base * 0.1)])
    if (perk('rested')) lines.push(['Well rested (neck pillow)', 20])
    const nb = Math.min(BUDDY.max, buddies)
    if (nb > 0) lines.push([`Flew with ${buddies} other player${buddies === 1 ? '' : 's'}`, nb * BUDDY.coins])
    const coins = lines.reduce((a, l) => a + l[1], 0)
    earn(coins)
    rollover()
    P.week.flights++
    addXp(XP.flight + (isNew ? XP.newStamp : 0) + (nb > 0 ? XP.buddy : 0))
    track('flight', { key: flight?.city })
    if (hot) track('dotw')
    if (nb > 0) track('buddy')
    save()
    return { coins, lines }
  }

  // ---- collectibles ----------------------------------------------------------------------------------------------------
  const found = new Set()
  const hasFound = (id) => found.has(id)
  function collect(id, label) {
    if (found.has(id)) return false
    found.add(id)
    P.found = [...found]
    const globe = id.startsWith('g-')
    earn(globe ? COINS_GLOBE : 40)
    addXp(globe ? XP.globe : XP.postcard)
    if (globe) track('globe')
    const g = [...found].filter((x) => x.startsWith('g-')).length
    toast?.(globe ? `🔮 Snow globe found! ${g}/${GLOBE_TOTAL} · +${COINS_GLOBE} coins` : `📮 ${label || 'Postcard'} added to your album · +40 coins`, 'good', 3.5)
    playSfx('chime')
    save()
    return true
  }

  // ---- best scores (seat screen) ---------------------------------------------------------------------------------
  function score(kind, s, reachedGoal) {
    if (s > (P.best[kind] || 0)) {
      P.best[kind] = s
      save()
    }
    if (reachedGoal) track('arcade')
  }

  // ---- cosmetics -------------------------------------------------------------------------------------------------------
  const month = () => new Date(now()).getUTCMonth()
  const onSale = (c) => !c.season || c.season.includes(month())
  const isOwned = (id) => P.owned.includes(id)
  function buyCosmetic(id) {
    const c = COSMETIC[id]
    if (!c || isOwned(id) || !onSale(c) || !spend(c.price)) return false
    P.owned = [...P.owned, id]
    playSfx('register')
    equip(id)
    return true
  }
  function equip(id) {
    const c = COSMETIC[id]
    if (!c || !isOwned(id)) return
    P.equipped = { ...P.equipped, [c.slot]: id }
    emitLook()
    save()
  }
  const look = () => ({ tier: tier(), bag: COSMETIC[P.equipped.bag] || COSMETIC['bag-classic'], trail: COSMETIC[P.equipped.trail], tag: COSMETIC[P.equipped.tag] })
  const flair = () => `${tier().id}.${P.equipped.tag || 'tag-plain'}.${P.equipped.trail || 'trail-none'}`
  function emitLook() {
    for (const fn of lookFns) {
      try {
        fn(look(), flair())
      } catch (err) {
        console.warn('[progress] look', err)
      }
    }
  }

  // ---- the Journey panel ---------------------------------------------------------------------------------------------
  let panelRef = null
  function missionRows(list) {
    return P.missions[list].map((m) => {
      const def = DEF[list][m.id]
      if (!def) return null
      const done = m.n >= def.n
      return {
        icon: m.c ? '✅' : done ? '🎁' : list === 'd' ? '🎯' : '🏆',
        label: def.text,
        sub: `${Math.min(m.n, def.n)}/${def.n} · ${def.coins} coins + ${list === 'd' ? XP.daily : XP.weekly} pts`,
        progress: m.n / def.n,
        tone: m.c ? 'done' : done ? 'ready' : '',
        button: m.c ? null : done ? { label: 'Claim', onClick: () => (claim(list, m.id), panelRef?.redraw()) } : null,
      }
    }).filter(Boolean)
  }
  function buildMissions(body) {
    rollover()
    const t = now()
    const nextDay = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), new Date(t).getUTCDate() + 1)
    const wd = new Date(t).getUTCDay() || 7
    const nextWeek = nextDay + (7 - wd) * DAY_MS
    const d = dotw()
    const rows = [
      dailyReady()
        ? { icon: '🎁', label: `Daily reward: ${rewardFor(nextStreak())} coins`, sub: `Day ${nextStreak()} of your streak`, tone: 'ready', button: { label: 'Claim', onClick: () => (claimDaily(), panelRef?.redraw()) } }
        : { icon: '📅', label: `${P.daily.streak}-day login streak`, sub: `Tomorrow: ${rewardFor(P.daily.streak + 1)} coins`, tone: 'done' },
      { icon: '🌟', label: `Destination of the week: ${d.dest}`, sub: `${d.code} · Gate ${d.gate} · landing pays ${DOTW_MULT}x coins` },
      { heading: `Daily missions · new in ${fmtLeft(nextDay - t)}` },
      ...missionRows('d'),
      { heading: `Weekly missions · new in ${fmtLeft(nextWeek - t)}` },
      ...missionRows('w'),
    ]
    body.append(hud.rows(rows))
  }
  function buildFlyer(body) {
    const i = tierIndex()
    const t = TIERS[i]
    const next = TIERS[i + 1]
    const rows = [
      { icon: '✈', color: t.color, label: `${t.name} Flyer · ${P.xp} points`, sub: next ? `${next.xp - P.xp} points to ${next.name}` : 'Top tier reached!', progress: next ? (P.xp - t.xp) / (next.xp - t.xp) : 1 },
      { heading: 'Tiers and perks' },
      ...TIERS.map((x, k) => ({ icon: k <= i ? '✅' : '🔒', color: x.color, label: `${x.name} · ${x.xp} pts`, sub: x.perks.join(' · '), tone: k <= i ? 'done' : 'locked' })),
      { heading: 'Earn flyer points' },
      { icon: '🛬', label: 'Land a flight', badge: `+${XP.flight}` },
      { icon: '🛂', label: 'New passport stamp', badge: `+${XP.newStamp}` },
      { icon: '🎯', label: 'Daily / weekly mission', badge: `+${XP.daily} / +${XP.weekly}` },
      { icon: '🔮', label: 'Snow globe · postcard', badge: `+${XP.globe} / +${XP.postcard}` },
      { icon: '🏃', label: 'Board early · city sprint tour', badge: `+${XP.earlyBird} / +${XP.tour}` },
      { icon: '👥', label: 'Fly with other players', badge: `+${XP.buddy}` },
      { heading: `This week: ${P.week.flights} flight${P.week.flights === 1 ? '' : 's'} (weekly leaderboard)` },
    ]
    body.append(hud.rows(rows))
  }
  function buildCollection(body) {
    const count = (pre) => [...found].filter((x) => x.startsWith(pre)).length
    const area = (label, pre, total, icon) => ({ icon, label, sub: `${count(pre)}/${total} snow globes`, progress: count(pre) / total, tone: count(pre) >= total ? 'done' : '' })
    const gear = Object.entries(GEAR_PERKS).filter(([id]) => owns(id))
    const seen = new Set()
    const rows = [
      { icon: '🔮', label: `Snow globes ${count('g-')}/${GLOBE_TOTAL}`, sub: perk('radar') ? 'Your city guide shows the nearest one' : 'Tip: a City guide from the bookshop shows the nearest one', progress: count('g-') / GLOBE_TOTAL },
      { heading: 'Where to look' },
      area('Airport: landside and terminal', 'g-land-', GLOBES.land.length, '🏢'),
      area('Airside concourse', 'g-air-', GLOBES.air.length, '🛍️'),
      area('On board the aircraft', 'g-cabin-', GLOBES.cabin.length, '💺'),
      ...CITY_CODES.map((c) => area(CITY_NAME[c], `g-${c}-`, GLOBES.city.length, S.stamps.some((s) => s.label === CITY_NAME[c]) ? '📍' : '❔')),
      { heading: `Postcards ${count('pc-')}/${CITY_CODES.length} (photo spot in each city)` },
      ...CITY_CODES.map((c) => ({ icon: found.has(`pc-${c}`) ? '📮' : '▫️', label: CITY_NAME[c], sub: found.has(`pc-${c}`) ? 'Collected' : 'Visit the photo spot on the plaza', tone: found.has(`pc-${c}`) ? 'done' : '' })),
      { heading: 'Gear perks' },
      ...(gear.length
        ? gear.filter(([, g]) => !seen.has(g.perk) && seen.add(g.perk)).map(([, g]) => ({ icon: '🎒', label: g.text, tone: 'done' }))
        : [{ icon: '🎒', label: 'No gear yet', sub: 'Gadgets, books and souvenirs in airport shops give lasting perks' }]),
      { heading: 'Seat-screen best scores' },
      { icon: '❄', label: 'Snow catch', badge: P.best.snow || 0 },
      { icon: '👆', label: 'Tap the gifts', badge: P.best.tap || 0 },
    ]
    body.append(hud.rows(rows))
  }
  function buildStyle(body) {
    const rows = [{ icon: '🪙', label: `You have ${S.coins} coins`, sub: 'Style is cosmetic. Other players see your trail and name tag.' }]
    for (const [slot, title] of [['bag', 'Suitcase'], ['trail', 'Trail'], ['tag', 'Name tag']]) {
      rows.push({ heading: title })
      for (const c of COSMETICS.filter((x) => x.slot === slot)) {
        const own = isOwned(c.id)
        const on = P.equipped[slot] === c.id
        if (!own && !onSale(c)) continue // limited items only show while on sale
        rows.push({
          // a colour swatch shows what you get (suitcase colour / trail colour); name tags show their symbol
          icon: c.icon || (c.color ? (slot === 'bag' ? '■' : '✦') : slot === 'bag' ? '🧳' : slot === 'trail' ? '·' : '🏷️'),
          color: c.color,
          label: `${c.name}${c.season ? ' · Limited' : ''}`,
          sub: c.desc,
          tone: on ? 'done' : '',
          button: on ? { label: 'Equipped', disabled: true, ghost: true } : own ? { label: 'Equip', onClick: () => (equip(c.id), panelRef?.redraw()) } : { label: `${c.price} coins`, disabled: S.coins < c.price, onClick: () => (buyCosmetic(c.id), panelRef?.redraw()) },
        })
      }
    }
    body.append(hud.rows(rows))
  }
  function open(tab = 'missions') {
    rollover()
    panelRef = hud.panel({
      title: 'Journey',
      subtitle: () => `${tier().name} Flyer · ${P.xp} pts · ${P.daily.streak}-day streak`,
      icon: 'plane',
      tabs: [
        { id: 'missions', label: () => `Missions${claimable() ? ` (${claimable()})` : ''}` },
        { id: 'flyer', label: 'Flyer status' },
        { id: 'collection', label: 'Collection' },
        { id: 'style', label: 'Style' },
      ],
      active: tab,
      build: (t, body) => (t === 'missions' ? buildMissions(body) : t === 'flyer' ? buildFlyer(body) : t === 'collection' ? buildCollection(body) : buildStyle(body)),
      onClose: () => (panelRef = null),
    })
  }
  function refreshButton() {
    const n = claimable()
    hud.setSideButton('journey', { label: n ? `Journey (${n})` : 'Journey', alert: n > 0, onClick: () => open(dailyReady() ? 'missions' : 'missions') })
  }

  // ---- per frame: buffs + chips -------------------------------------------------------------------------------------
  let radar = ''
  let chipT = 0
  let lastDay = ''
  function update(dt) {
    tickBuffs(dt)
    buffEnv.warm = S.stage === 'city' && SNOWY.includes(S.flight?.city) && perk('warm')
    if ((chipT += dt) < 0.25) return
    chipT = 0
    const chips = buffList().map((b) => ({ icon: b.icon, text: `${b.label} ${Math.ceil(b.left)}s` }))
    if (buffEnv.warm) chips.push({ icon: '🧣', text: 'Warm' })
    if (radar) chips.push({ icon: '🔮', text: radar })
    hud.setChips(chips)
    // a new UTC day while playing: new missions + daily reward
    if (isReady) {
      const d = dayKey(now())
      if (lastDay && d !== lastDay) {
        rollover()
        refreshButton()
        openDaily()
      }
      lastDay = d
    }
  }

  // ---- events from the rest of the game ------------------------------------------------------------------------------
  onGameEvent((kind, data) => {
    if (kind === 'score') return score(data.game, data.score, data.goal)
    if (kind === 'massage') addBuff('relaxed')
    if (kind === 'early') addXp(XP.earlyBird)
    if (kind === 'tour') addXp(XP.tour)
    if (kind === 'buff') return addBuff(data.buff)
    track(kind, data)
  })

  // ---- save -------------------------------------------------------------------------------------------------------------
  function snapshot() {
    return {
      daily: { ...P.daily },
      missions: { day: P.missions.day, d: P.missions.d.map((m) => ({ ...m })), week: P.missions.week, w: P.missions.w.map((m) => ({ ...m, ...(m.s ? { s: [...m.s] } : {}) })) },
      missionsDone: P.missionsDone,
      xp: P.xp,
      found: [...found],
      owned: [...P.owned],
      equipped: { ...P.equipped },
      best: { ...P.best },
      week: { ...P.week },
    }
  }
  function hydrate(doc) {
    if (!doc) return
    if (doc.daily && typeof doc.daily === 'object') P.daily = { last: String(doc.daily.last || ''), streak: Number(doc.daily.streak) || 0 }
    if (doc.missions && typeof doc.missions === 'object') {
      const M = doc.missions
      const list = (a) => (Array.isArray(a) ? a.filter((m) => m && typeof m.id === 'string').map((m) => ({ id: m.id, n: Number(m.n) || 0, c: !!m.c, ...(Array.isArray(m.s) ? { s: m.s.slice() } : {}) })) : [])
      P.missions = { day: String(M.day || ''), d: list(M.d), week: String(M.week || ''), w: list(M.w) }
    }
    if (Number.isFinite(doc.missionsDone)) P.missionsDone = doc.missionsDone
    if (Number.isFinite(doc.xp)) P.xp = doc.xp
    if (Array.isArray(doc.found)) {
      found.clear()
      for (const id of doc.found) if (typeof id === 'string') found.add(id)
      P.found = [...found]
    }
    if (Array.isArray(doc.owned)) P.owned = [...new Set([...COSMETICS.filter((c) => c.price === 0).map((c) => c.id), ...doc.owned.filter((id) => COSMETIC[id])])]
    if (doc.equipped && typeof doc.equipped === 'object') for (const [slot, id] of Object.entries(doc.equipped)) if (COSMETIC[id]?.slot === slot && P.owned.includes(id)) P.equipped[slot] = id
    if (doc.best && typeof doc.best === 'object') P.best = { ...doc.best }
    if (doc.week && typeof doc.week === 'object') P.week = { id: String(doc.week.id || ''), flights: Number(doc.week.flights) || 0 }
    emitLook()
    refreshButton()
  }
  // The server answered (progress or noProgress): its clock decides the day. Offline play calls it with no time.
  function ready(serverTime) {
    if (Number.isFinite(serverTime)) offset = serverTime - Date.now()
    isReady = true
    rollover()
    refreshButton()
    save()
    if (dailyReady()) setTimeout(openDaily, 1800)
  }

  refreshButton()
  return {
    P,
    get ready() {
      return isReady
    },
    setReady: ready,
    onChange: (fn) => (changed = fn),
    onLook: (fn) => (lookFns.add(fn), fn(look(), flair())),
    look,
    flair,
    track,
    perk,
    tier,
    atLeast,
    addXp,
    decorate,
    onBought,
    isGear,
    isConsumable,
    gearText,
    cabinOptions,
    dotw,
    arrival,
    hasFound,
    collect,
    setRadar: (t) => (radar = t || ''),
    open,
    openDaily,
    update,
    snapshot,
    hydrate,
    souvenirs: (code) => (CITY_SOUVENIRS[code] || []).map(([id, name, price]) => ({ id, name, price, desc: `From ${CITY_NAME[code] || code}` })),
    boarding: BOARDING,
    now,
  }
}
