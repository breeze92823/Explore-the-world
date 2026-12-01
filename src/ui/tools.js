import { isMuted, setMuted } from '../audio.js'

// Top-right utility buttons from the reference HUD: Bag (inventory), sound, screenshot, settings
// (graphics quality). Phones: a second row under the coin chip, 44px targets.
const CSS = `
.hud-tools{position:fixed;z-index:20;top:calc(var(--top,12px));right:calc(env(safe-area-inset-right,0px) + 150px);display:flex;gap:8px;font-family:Fredoka,system-ui,sans-serif}
.hud-tools button{pointer-events:auto;height:46px;min-width:46px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(18,22,34,.82);color:#fff;font:600 15px Fredoka,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;touch-action:manipulation;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.hud-tools button:active{transform:scale(.95)}
.hud-tools svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.hud-tools .off{opacity:.55}
.hud-toast{position:fixed;z-index:40;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 150px);min-width:200px;max-width:260px;padding:10px 14px;border-radius:12px;background:rgba(18,22,34,.92);color:#fff;font:500 13px Fredoka,system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .25s}
.hud-toast b{display:block;font-size:15px;margin-bottom:2px}
.hud-toast.on{opacity:1}
@media (max-width:640px),(max-height:500px){.hud-tools{flex-direction:column;top:calc(var(--top,12px) + 200px);right:auto;left:calc(env(safe-area-inset-left,0px) + 12px)}.hud-tools .lbl{display:none}}
.touch-ui .hud-tools{flex-direction:column;top:calc(var(--top,12px) + 200px);right:auto;left:calc(env(safe-area-inset-left,0px) + 12px)}
`
const ICON = {
  bag: '<svg viewBox="0 0 24 24"><rect x="5" y="8" width="14" height="12" rx="3"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M16.5 9a4 4 0 0 1 0 6"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M17 9l4 6M21 9l-4 6"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="3"/><circle cx="12" cy="13.5" r="3.6"/><path d="M8 7l1.5-3h5L16 7"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/></svg>',
}

export function createTools({ hud, renderer, game, getItems, setQuality, getQuality, sfx }) {
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.appendChild(style)
  const root = document.createElement('div')
  root.className = 'hud-tools'
  const mk = (icon, label, fn) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.innerHTML = `${icon}${label ? `<span class="lbl">${label}</span>` : ''}`
    b.addEventListener('click', (e) => {
      e.stopPropagation()
      sfx?.('ui-click')
      fn(b)
    })
    root.appendChild(b)
    return b
  }
  const toast = document.createElement('div')
  toast.className = 'hud-toast'
  document.body.appendChild(toast)
  let toastT = 0
  const say = (title, body) => {
    toast.innerHTML = `<b>${title}</b>${body}`
    toast.classList.add('on')
    clearTimeout(toastT)
    toastT = setTimeout(() => toast.classList.remove('on'), 2600)
  }

  mk(ICON.bag, 'Bag', () => {
    const items = getItems()
    hud.dialog({
      title: 'Bag',
      subtitle: items.length ? 'Your things' : 'Your bag is empty',
      icon: 'bag',
      choices: items.map((i) => ({ id: i.id, label: i.label, sub: i.id === 'passport' ? 'Opens your passport' : i.id === 'boarding' ? 'Flight details' : 'Purchased' })),
      cancel: true,
    }).then((id) => id && game.useItem(id))
  })
  const snd = mk(ICON.sound, '', (b) => {
    setMuted(!isMuted())
    b.innerHTML = isMuted() ? ICON.mute : ICON.sound
    b.classList.toggle('off', isMuted())
  })
  mk(ICON.cam, '', async () => {
    try {
      renderer.render(game.scene, game.camera)
      const blob = await new Promise((r) => renderer.domElement.toBlob(r, 'image/png'))
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `saltmere-airport-${Date.now()}.png`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      say('Screenshot Taken', 'Saved to your downloads folder.')
    } catch {
      say('Screenshot failed', 'Your browser blocked the capture.')
    }
  })
  mk(ICON.gear, '', () => {
    hud
      .dialog({
        title: 'Settings',
        subtitle: 'Graphics quality',
        icon: 'info',
        choices: ['Low', 'Medium', 'High', 'Ultra'].map((q) => ({ id: q, label: q, sub: q === getQuality() ? 'Current' : '' })),
        cancel: true,
      })
      .then((q) => {
        if (q) {
          setQuality(q)
          say('Graphics', `${q} quality`)
        }
      })
  })
  ;(document.querySelector('.hud') || document.body).appendChild(root)
  return { say, root }
}
