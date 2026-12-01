import './hud.css'
import * as bloxity from '../bloxity.js'

// DOM HUD: objective bar, cards, hotbar, prompt, coin chip and modal dialogs
// (kiosk, shop, passport). Never throws; every callback is wrapped.

const ICONS = {
  chevron: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  ticket: '<svg viewBox="0 0 24 24"><path d="M3 8a2 2 0 012-2h14a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2 2 0 000-4z"/><path d="M14 6v12" stroke-dasharray="2 3"/></svg>',
  bag: '<svg viewBox="0 0 24 24"><rect x="6" y="8" width="12" height="12" rx="2"/><path d="M9 8V5h6v3M9 12v4M15 12v4"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  plane: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M21 15.5v-2L13.5 9V4.2a1.5 1.5 0 00-3 0V9L3 13.5v2l7.5-2.2v4.2L8.5 19v1.5l3.5-1 3.5 1V19l-2-1.5v-4.2z"/></svg>',
  walk: '<svg viewBox="0 0 24 24"><circle cx="13" cy="4.5" r="1.8"/><path d="M12 8l-3 4 3 2v6M12 8l3 3h3M12 14l3 2v4M9 12l-2 4"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
  shop: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2"/></svg>',
  stamp: '<svg viewBox="0 0 24 24"><path d="M8 4h8v6l2 3v2H6v-2l2-3zM5 19h14"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-6-5.5-6-10a6 6 0 0112 0c0 4.5-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
}
const icon = (n) => ICONS[n] || ICONS.info

const el = (tag, cls, html) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html != null) e.innerHTML = html
  return e
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const safe = (fn, ...a) => {
  try {
    return fn?.(...a)
  } catch (err) {
    console.warn('[hud]', err)
  }
}
const isTouch = () => document.body.classList.contains('touch-ui') || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)

export function createHud() {
  const root = el('div', 'hud')
  const top = el('div', 'hud-top')
  const obj = el('div', 'hud-obj')
  obj.hidden = true
  const objIcon = el('div', 'hud-obj-icon', icon('chevron'))
  const objText = el('div', 'hud-obj-text')
  const objTitle = el('span', 'hud-obj-title')
  const objSub = el('span', 'hud-obj-sub')
  objText.append(objTitle, objSub)
  const dirBtn = el('button', 'hud-dir')
  dirBtn.hidden = true
  obj.append(objIcon, objText, dirBtn)
  const cardBox = el('div')
  cardBox.style.cssText = 'display:contents'
  const stepsBox = el('div', 'hud-steps')
  stepsBox.hidden = true
  top.append(obj, cardBox, stepsBox)

  const coins = el('div', 'hud-coins')
  const coinsIco = el('div', 'hud-coins-ico', icon('plane'))
  const coinsNum = el('span', '', '0')
  coins.append(coinsIco, coinsNum)

  // Small action buttons under the coin chip (watch an ad for coins, open the leaderboard) and the FPS readout.
  const side = el('div', 'hud-side')
  // Active buffs (food, drinks, massage) and the snow globe radar, as small chips above the side buttons.
  const chips = el('div', 'hud-chips')
  side.append(chips)
  const fps = el('div', 'hud-fps')
  fps.hidden = true

  const bar = el('div', 'hud-bar')
  const prompt = el('div', 'hud-prompt')
  prompt.hidden = true
  root.append(top, coins, side, fps, bar, prompt)

  const layer = el('div', 'hud-modal-layer')
  const fade = el('div', 'hud-fade')
  document.body.append(root, layer, fade)

  // --- listeners ---------------------------------------------------------------------
  let dirFn = null
  let promptFn = null
  let hotFn = null
  let sfx = null
  const play = (n) => safe(sfx, n)
  let directions = false

  // --- reserved areas: push HUD below the platform toolbar when they would overlap ---
  function applyReserved(areas) {
    try {
      const w = window.innerWidth
      const pillW = Math.min(w * 0.94, 620)
      const left = (w - pillW) / 2 - 8
      let t = 12
      for (const a of areas || []) {
        if (a.id === 'chat') continue
        if (a.top < 80 && a.left + a.width > left) t = Math.max(t, a.top + a.height + 4)
      }
      root.style.setProperty('--top', `calc(env(safe-area-inset-top, 0px) + ${t}px)`)
    } catch {
      // keep defaults
    }
  }
  let offReserved = null
  safe(() => {
    offReserved = bloxity.onReservedAreas?.(applyReserved)
  })

  // --- objective ------------------------------------------------------------------------
  function setDirections(on) {
    directions = !!on
    dirBtn.classList.toggle('on', directions)
    dirBtn.innerHTML = `${icon('arrow')}<span>${directions ? 'Dismiss directions' : 'Show directions'}</span>`
    dirBtn.setAttribute('aria-label', directions ? 'Dismiss directions' : 'Show directions')
  }
  dirBtn.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    play('ui-click')
    safe(dirFn, !directions)
  })
  function setObjective({ title, sub, directions: d } = {}) {
    obj.hidden = !title
    objTitle.textContent = title || ''
    objSub.textContent = sub || ''
    objSub.hidden = !sub
    if (d == null) dirBtn.hidden = true
    else {
      dirBtn.hidden = false
      setDirections(d)
    }
  }

  // --- cards ----------------------------------------------------------------------------
  let cardEl = null
  let cardId = null
  let cardTimer = 0
  function hideCard(id = null) {
    if (id != null && id !== cardId) return
    clearTimeout(cardTimer)
    cardEl?.remove()
    cardEl = null
    cardId = null
  }
  function showCard({ id = null, title = '', body = '', icon: ic = 'info', tone = 'info', button = null, onButton, duration = 0 } = {}) {
    hideCard()
    cardId = id
    cardEl = el('div', `hud-card ${tone}`)
    cardEl.innerHTML = `<div class="hud-card-icon">${icon(ic)}</div><div class="hud-card-text"><div class="hud-card-title">${esc(title)}</div><div class="hud-card-body">${esc(body)}</div></div>`
    if (button) {
      const b = el('button', 'hud-card-btn', esc(button))
      const mine = cardEl
      b.addEventListener('pointerup', () => {
        play('ui-click')
        if (cardEl === mine) hideCard()
        safe(onButton)
      })
      cardEl.append(b)
    }
    cardBox.append(cardEl)
    play('toast')
    if (duration > 0) {
      const mine = cardEl
      cardTimer = setTimeout(() => cardEl === mine && hideCard(), duration * 1000)
    }
  }

  // --- coins ----------------------------------------------------------------------------
  let coinShown = 0
  let coinRaf = 0
  function setCoins(n, { animate = true } = {}) {
    n = Math.round(Number(n) || 0)
    cancelAnimationFrame(coinRaf)
    if (!animate || n === coinShown) {
      coinShown = n
      coinsNum.textContent = n
      return
    }
    const from = coinShown
    const t0 = performance.now()
    coins.classList.remove('bump')
    void coins.offsetWidth
    coins.classList.add('bump')
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / 600)
      coinShown = Math.round(from + (n - from) * k)
      coinsNum.textContent = coinShown
      if (k < 1) coinRaf = requestAnimationFrame(tick)
    }
    coinRaf = requestAnimationFrame(tick)
  }

  // --- hotbar ---------------------------------------------------------------------------
  let hot = []
  let hotSel = null
  function renderHotbar() {
    bar.textContent = ''
    hot.forEach((it, i) => {
      const b = el('button', `hud-slot${it.id === hotSel ? ' sel' : ''}`)
      b.style.border = ''
      b.innerHTML = `<span class="hud-slot-n">${i + 1}</span><span>${esc(it.label)}</span>`
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        selectHot(it.id)
      })
      bar.append(b)
    })
  }
  function selectHot(id) {
    hotSel = id
    renderHotbar()
    play('ui-click')
    safe(hotFn, id)
  }
  function setHotbar(items, selectedId) {
    hot = Array.isArray(items) ? items : []
    hotSel = selectedId ?? null
    renderHotbar()
  }

  // --- prompt ---------------------------------------------------------------------------
  let promptOn = false
  function showPrompt(p) {
    promptOn = !!p
    prompt.hidden = !p
    if (p) {
      prompt.innerHTML = `<div class="hud-key">${esc(p.key || 'E')}</div><div><div class="hud-prompt-obj">${esc(p.object)}</div><div class="hud-prompt-verb">${esc(p.verb)}</div></div>`
    }
  }
  prompt.addEventListener('pointerdown', (e) => {
    if (!isTouch() && e.pointerType === 'mouse') return
    e.preventDefault()
    e.stopPropagation()
    if (promptOn) safe(promptFn)
  })

  // --- fade -----------------------------------------------------------------------------
  function showFade(ms = 250) {
    fade.style.transition = `opacity ${ms}ms`
    void fade.offsetWidth
    fade.style.opacity = '1'
    return new Promise((r) => setTimeout(r, ms))
  }
  function hideFade(ms = 250) {
    fade.style.transition = `opacity ${ms}ms`
    fade.style.opacity = '0'
  }

  // --- steps ----------------------------------------------------------------------------
  function showSteps(steps, active = 0) {
    if (!steps || !steps.length) {
      stepsBox.hidden = true
      return
    }
    stepsBox.hidden = false
    stepsBox.innerHTML = steps
      .map((s, i) => `<div class="hud-step ${i === active ? 'active' : i < active ? 'done' : ''}"><span class="hud-step-n">${i < active ? icon('check') : esc(s.n ?? i + 1)}</span>${icon(s.icon || 'bag')}<span>${esc(s.label)}</span></div>`)
      .join('')
  }

  // --- modals ---------------------------------------------------------------------------
  let closeCurrent = null
  function openModal(card, onClose) {
    closeCurrent?.()
    layer.textContent = ''
    layer.append(card)
    layer.classList.add('open')
    if (document.pointerLockElement) safe(() => document.exitPointerLock())
    play('ui-open')
    const close = () => {
      if (closeCurrent !== close) return
      closeCurrent = null
      layer.classList.remove('open')
      layer.textContent = ''
      play('ui-close')
      safe(onClose)
    }
    closeCurrent = close
    return close
  }
  layer.addEventListener('pointerdown', (e) => {
    if (e.target === layer) closeCurrent?.()
  })
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.target instanceof HTMLInputElement) return
      if (e.code === 'Escape' && closeCurrent) {
        e.stopImmediatePropagation()
        e.preventDefault()
        closeCurrent()
        return
      }
      if (e.repeat) return
      if (closeCurrent) {
        e.stopImmediatePropagation()
        return
      }
      if (e.code === 'KeyE' && promptOn) safe(promptFn)
      else if (/^Digit[1-9]$/.test(e.code)) {
        const it = hot[Number(e.code.slice(5)) - 1]
        if (it) selectHot(it.id)
      }
    },
    true,
  )
  const closeBtn = (close) => {
    const x = el('button', 'hud-x', icon('close'))
    x.setAttribute('aria-label', 'Close')
    x.addEventListener('pointerup', close)
    return x
  }
  const header = (ic, title, sub) =>
    `<div class="hud-h">${ic ? `<div class="hud-h-ico">${icon(ic)}</div>` : ''}<div><div class="hud-h-t">${esc(title)}</div>${sub ? `<div class="hud-h-s">${esc(sub)}</div>` : ''}</div></div>`

  function dialog({ title = '', subtitle = '', icon: ic = 'info', choices = [], confirm = null, cancel = true } = {}) {
    return new Promise((resolve) => {
      let result = null
      let picked = null
      const card = el('div', 'hud-modal')
      card.innerHTML = header(ic, title, subtitle)
      const list = el('div', 'hud-list')
      const row = el('div', 'hud-row')
      let okBtn = null
      const close = openModal(card, () => resolve(result))
      for (const c of choices) {
        const b = el('button', 'hud-choice')
        b.disabled = !!c.disabled
        b.innerHTML = `<div class="hud-choice-main">${esc(c.label)}${c.sub ? `<div class="hud-choice-sub">${esc(c.sub)}</div>` : ''}</div>${c.badge ? `<span class="hud-badge">${esc(c.badge)}</span>` : ''}`
        b.addEventListener('pointerup', () => {
          play('ui-click')
          if (!confirm) {
            result = c.id
            close()
            return
          }
          picked = c.id
          list.querySelectorAll('.hud-choice').forEach((x) => x.classList.remove('sel'))
          b.classList.add('sel')
          if (okBtn) okBtn.disabled = false
        })
        list.append(b)
      }
      card.append(list)
      if (confirm) {
        okBtn = el('button', 'hud-btn', esc(confirm))
        okBtn.disabled = true
        okBtn.addEventListener('pointerup', () => {
          if (picked == null) return
          result = picked
          close()
        })
        row.append(okBtn)
        card.append(row)
      }
      if (cancel) card.append(closeBtn(close))
    })
  }

  // --- kiosk ----------------------------------------------------------------------------
  // cabins: [{ id, name, sub, price }] (price already includes perks), getCoins(), dotw: flight code of the
  // Destination of the Week (x2 landing coins).
  function kiosk({ passenger = '', flights = [], cabins = null, getCoins = () => 0, dotw = '', onComplete, onClose } = {}) {
    const st = { step: 'welcome', flight: null, bags: 0, seat: null, cabin: cabins?.[0] || null }
    let done = false
    let timer = 0
    const card = el('div', 'hud-modal hud-kiosk wide')
    const body = el('div')
    card.append(body)
    const close = openModal(card, () => {
      clearTimeout(timer)
      if (!done) safe(onClose)
    })
    card.append(closeBtn(close))
    const btn = (label, fn, cls = '') => {
      const b = el('button', `hud-btn ${cls}`, esc(label))
      b.addEventListener('pointerup', () => {
        play('kiosk-beep')
        fn()
      })
      return b
    }
    const go = (step) => {
      st.step = step
      render()
    }
    function render() {
      body.textContent = ''
      const main = el('div', 'hud-kiosk-main')
      const row = el('div', 'hud-row')
      if (st.step === 'welcome') {
        main.innerHTML = `<span class="hud-big-ico">${icon('plane')}</span><h3>Self check-in</h3><p>${passenger ? `Welcome, ${esc(passenger)}.` : 'Welcome.'} Start by scanning your passport.</p>`
        row.append(btn('Scan passport', () => go('scan')))
        body.append(main, row)
      } else if (st.step === 'scan') {
        main.innerHTML = `<span class="hud-big-ico">${icon('stamp')}</span><h3>Scanning passport…</h3><div class="hud-progress"><i></i></div>`
        body.append(main)
        const bar = main.querySelector('i')
        requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = '100%')))
        bar.style.transitionDuration = '1s'
        timer = setTimeout(() => {
          play('kiosk-confirm')
          go('flight')
        }, 1000)
      } else if (st.step === 'flight') {
        body.innerHTML = header('ticket', 'Choose your flight', passenger)
        const list = el('div', 'hud-list')
        for (const f of flights) {
          const b = el('button', 'hud-choice')
          const hot = dotw && f.code === dotw
          b.innerHTML = `<div class="hud-choice-main">${esc(f.dest)}${hot ? ' <span class="hud-hot">Destination of the week · 2x coins</span>' : ''}<div class="hud-choice-sub">${esc(f.airline || '')} ${esc(f.code)} · Gate ${esc(f.gate)}</div></div><span class="hud-badge">${esc(f.time)}</span>`
          b.addEventListener('pointerup', () => {
            play('kiosk-beep')
            st.flight = f
            go(cabins?.length ? 'cabin' : 'bags')
          })
          list.append(b)
        }
        body.append(list)
      } else if (st.step === 'cabin') {
        const have = Number(safe(getCoins)) || 0
        body.innerHTML = header('ticket', 'Choose your cabin', `Prices in coins · you have ${have}`)
        const list = el('div', 'hud-list')
        for (const c of cabins) {
          const b = el('button', `hud-choice${st.cabin?.id === c.id ? ' sel' : ''}`)
          b.disabled = c.price > have
          b.innerHTML = `<div class="hud-choice-main">${esc(c.name)}<div class="hud-choice-sub">${esc(c.sub || '')}</div></div><span class="hud-badge">${c.price > 0 ? `${esc(c.price)} coins` : esc(c.note || 'Free')}</span>`
          b.addEventListener('pointerup', () => {
            if (b.disabled) return
            play('kiosk-beep')
            st.cabin = c
            st.seat = null
            go('bags')
          })
          list.append(b)
        }
        body.append(list)
      } else if (st.step === 'bags') {
        main.innerHTML = `<h3>How many bags are you checking in?</h3><div class="hud-bags"></div>`
        const wrap = main.querySelector('.hud-bags')
        for (const n of [0, 1, 2]) {
          const b = el('button', `hud-choice${st.bags === n ? ' sel' : ''}`, `${n}<small>${n === 1 ? 'bag' : 'bags'}</small>`)
          b.addEventListener('pointerup', () => {
            play('kiosk-beep')
            st.bags = n
            wrap.querySelectorAll('.hud-choice').forEach((x) => x.classList.remove('sel'))
            b.classList.add('sel')
          })
          wrap.append(b)
        }
        row.append(btn('Continue', () => go('seat')))
        body.append(main, row)
      } else if (st.step === 'seat') {
        main.innerHTML = `<h3>Pick your seat</h3>`
        const grid = el('div', 'hud-seats')
        const biz = st.cabin?.id === 'business'
        const taken = new Set(biz ? ['2C', '3F', '4A'] : ['12B', '13C', '13D', '15A', '16E', '14F', '11A', '15C'])
        const letters = biz ? ['A', 'C', '', 'D', 'F'] : ['A', 'B', 'C', '', 'D', 'E', 'F']
        grid.classList.toggle('biz', biz)
        for (let r = biz ? 1 : 11; r <= (biz ? 4 : 16); r++)
          for (const l of letters) {
            if (!l) {
              grid.append(el('span', 'hud-seat-gap'))
              continue
            }
            const id = `${r}${l}`
            const b = el('button', `hud-seat${st.seat === id ? ' sel' : ''}`, id)
            b.disabled = taken.has(id)
            b.addEventListener('pointerup', () => {
              play('kiosk-beep')
              st.seat = id
              grid.querySelectorAll('.hud-seat').forEach((x) => x.classList.remove('sel'))
              b.classList.add('sel')
              next.disabled = false
            })
            grid.append(b)
          }
        const next = btn('Print boarding pass', () => st.seat && go('printing'))
        next.disabled = !st.seat
        row.append(next)
        main.append(grid)
        body.append(main, row)
      } else if (st.step === 'printing') {
        main.innerHTML = `<span class="hud-big-ico">${icon('ticket')}</span><h3>Printing boarding pass…</h3><div class="hud-progress"><i></i></div>`
        body.append(main)
        const bar = main.querySelector('i')
        requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = '100%')))
        play('printer')
        timer = setTimeout(() => {
          play('kiosk-confirm')
          go('done')
        }, 1800)
      } else {
        const f = st.flight || {}
        main.innerHTML = `<h3>You're checked in!</h3><div class="hud-pass"><b>${esc(f.dest)}</b><br>${esc(f.code)} · Gate ${esc(f.gate)} · Seat ${esc(st.seat)}<br>${esc(st.cabin?.name || 'Economy')} · ${esc(f.time)} · ${st.bags} bag${st.bags === 1 ? '' : 's'}</div>`
        row.append(
          btn('Take boarding pass', () => {
            done = true
            safe(onComplete, { flight: st.flight, bags: st.bags, seat: st.seat, cabin: st.cabin?.id || 'economy' })
            close()
          }),
        )
        body.append(main, row)
      }
    }
    render()
    return { close }
  }

  // --- shop -----------------------------------------------------------------------------
  function shop({ title = '', subtitle = '', items = [], getCoins = () => 0, onBuy } = {}) {
    const card = el('div', 'hud-modal wide')
    const close = openModal(card)
    const draw = () => {
      card.textContent = ''
      card.insertAdjacentHTML('beforeend', header('shop', title, subtitle))
      const have = Number(safe(getCoins)) || 0
      card.insertAdjacentHTML('beforeend', `<div class="hud-wallet"><i class="hud-coin"></i>${have}</div>`)
      const grid = el('div', 'hud-grid')
      for (const it of items) {
        const c = el('div', 'hud-item')
        const owned = !!safe(() => it.owned?.())
        c.innerHTML = `${it.emoji ? `<div class="hud-item-em">${esc(it.emoji)}</div>` : ''}<div class="hud-item-n">${esc(it.name)}</div><div class="hud-item-d">${esc(it.desc || '')}</div>${it.note ? `<div class="hud-item-note">${esc(it.note)}</div>` : ''}<div class="hud-price"><i class="hud-coin"></i>${it.price > 0 ? esc(it.price) : 'Free'}${it.was ? ` <s>${esc(it.was)}</s>` : ''}</div>`
        const b = el('button', 'hud-btn', owned ? 'Owned' : 'Buy')
        b.disabled = owned || have < it.price
        b.addEventListener('pointerup', () => {
          if (b.disabled) return
          const ok = safe(onBuy, it)
          play(ok ? 'kiosk-confirm' : 'ui-click')
          draw()
        })
        c.append(b)
        grid.append(c)
      }
      card.append(grid, closeBtn(close))
    }
    draw()
    return { close, refresh: draw }
  }

  // --- passport -------------------------------------------------------------------------
  function passport({ name = '', stamps = [] } = {}) {
    const card = el('div', 'hud-modal hud-ppt')
    const close = openModal(card)
    const full = stamps.map((s) => `<div class="hud-stamp full"><div>${esc(s.label)}<small>${esc(s.date || '')}</small></div></div>`)
    const empty = Array.from({ length: Math.max(0, 6 - stamps.length) }, () => '<div class="hud-stamp">Stamp</div>')
    card.innerHTML = `<div class="hud-ppt-cover">${icon('plane')}<span>PASSPORT</span></div>${header(null, name, 'Holder')}<div class="hud-stamps">${full.join('')}${empty.join('')}</div>`
    card.append(closeBtn(close))
    return { close }
  }

  // --- generic list rows + tabbed panel (Journey: missions, flyer status, collection, style) ----------
  // rows: [{ heading } | { icon, color, label, sub, progress (0..1), badge, tone, button: { label, onClick, disabled, ghost } }]
  function rows(list) {
    const box = el('div', 'hud-list')
    for (const r of list || []) {
      if (r.heading) {
        box.append(el('div', 'hud-sec', esc(r.heading)))
        continue
      }
      const row = el('div', `hud-rowi${r.tone ? ` ${r.tone}` : ''}`)
      const prog = r.progress != null ? `<div class="hud-bar2"><i style="width:${Math.round(Math.max(0, Math.min(1, r.progress)) * 100)}%"></i></div>` : ''
      row.innerHTML = `${r.icon ? `<div class="hud-rowi-ico"${r.color ? ` style="color:${esc(r.color)}"` : ''}>${esc(r.icon)}</div>` : ''}<div class="hud-choice-main">${esc(r.label)}${r.sub ? `<div class="hud-choice-sub">${esc(r.sub)}</div>` : ''}${prog}</div>${r.badge != null ? `<span class="hud-badge">${esc(r.badge)}</span>` : ''}`
      if (r.button) {
        const b = el('button', `hud-btn small${r.button.ghost ? ' ghost' : ''}`, esc(r.button.label))
        b.disabled = !!r.button.disabled
        b.addEventListener('pointerup', () => {
          if (b.disabled) return
          play('ui-click')
          safe(r.button.onClick)
        })
        row.append(b)
      }
      box.append(row)
    }
    return box
  }
  // tabs: [{ id, label }]; build(tabId, body, redraw) fills `body`. Returns { close, redraw }.
  function panel({ title = '', subtitle = '', icon: ic = 'info', tabs = [], active = null, build, onClose } = {}) {
    const card = el('div', 'hud-modal wide hud-panel')
    let tab = active || tabs[0]?.id || null
    const close = openModal(card, onClose)
    const draw = () => {
      const keep = card.querySelector('.hud-panel-body')?.scrollTop || 0
      card.textContent = ''
      card.insertAdjacentHTML('beforeend', header(ic, typeof title === 'function' ? safe(title) : title, typeof subtitle === 'function' ? safe(subtitle) : subtitle))
      if (tabs.length > 1) {
        const bar = el('div', 'hud-tabs')
        for (const t of tabs) {
          const b = el('button', `hud-tab${t.id === tab ? ' on' : ''}`, esc(typeof t.label === 'function' ? safe(t.label) : t.label))
          b.addEventListener('pointerup', () => {
            play('ui-click')
            tab = t.id
            draw()
          })
          bar.append(b)
        }
        card.append(bar)
      }
      const body = el('div', 'hud-panel-body')
      card.append(body, closeBtn(close))
      safe(build, tab, body, draw)
      body.scrollTop = keep
    }
    draw()
    return { close, redraw: draw }
  }
  // chips: [{ icon, text }] shown above the side buttons (buffs, radar).
  let chipKey = ''
  function setChips(list) {
    const key = JSON.stringify(list || [])
    if (key === chipKey) return
    chipKey = key
    chips.textContent = ''
    for (const c of list || []) chips.append(el('div', 'hud-chip', `${esc(c.icon || '')} ${esc(c.text || '')}`))
  }

  // --- side buttons + fps -----------------------------------------------------------------
  const sideBtns = new Map()
  // setSideButton(id, { label, onClick } | null): adds, relabels or removes a button.
  function setSideButton(id, spec) {
    let b = sideBtns.get(id)
    if (!spec) {
      b?.remove()
      sideBtns.delete(id)
      return
    }
    if (!b) {
      b = el('button', 'hud-side-btn')
      b.addEventListener('pointerup', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return
        play('ui-click')
        safe(b._fn)
      })
      sideBtns.set(id, b)
      side.append(b)
    }
    b._fn = spec.onClick
    b.textContent = spec.label
    b.classList.toggle('alert', !!spec.alert)
    b.disabled = !!spec.disabled
  }
  function setFps(text) {
    fps.hidden = !text
    if (text) fps.textContent = text
  }

  setDirections(false)
  return {
    setSideButton,
    setFps,
    setObjective,
    setDirections,
    onDirections: (fn) => (dirFn = fn),
    setObjectiveSub: (t) => {
      objSub.textContent = t || ''
      objSub.hidden = !t
    },
    showCard,
    hideCard,
    setCoins,
    setHotbar,
    onHotbarSelect: (fn) => (hotFn = fn),
    showPrompt,
    onPrompt: (fn) => (promptFn = fn),
    showFade,
    hideFade,
    showSteps,
    dialog,
    kiosk,
    shop,
    passport,
    panel,
    rows,
    setChips,
    onSfx: (fn) => (sfx = fn),
    isModalOpen: () => !!closeCurrent,
    setVisible: (v) => (root.hidden = !v),
    setReserved: applyReserved,
    dispose: () => offReserved?.(),
  }
}
