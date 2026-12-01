// Other players, drawn from the server roster (net.js onRoster): the default character with the
// shared walk animator, a floating name tag, and smoothed movement between the ~10 Hz pose updates.
import { CanvasTexture, Group, LinearFilter, Sprite, SpriteMaterial } from 'three'
import { buildDefaultCharacter, loadBaseCharacter } from './avatar/character.js'
import { applyProportions, attachEquippedAccessories } from './avatar/loader.js'
import { decodeLook } from './avatar/share.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { dressWithKit, loadCustomCharacter } from './avatar/kit.js'
import * as bloxity from './bloxity.js'
import { isEquipped } from './avatar/cdn.js'
import { COSMETICS, TIERS } from './progressData.js'

const FOLLOW = 12 // 1/s: how fast a remote player glides to its latest pose
const TELEPORT = 25 // m: further than this snaps (boarding, respawn)
const TAG_HEIGHT = 2.35 // m above the feet

// Roster `flair` = "<tier>.<tag>.<trail>" (progress.js flair()); only known ids are used.
const TIER = Object.fromEntries(TIERS.map((t) => [t.id, t]))
const COSM = Object.fromEntries(COSMETICS.map((c) => [c.id, c]))
function parseFlair(raw) {
  const [tier, tag, trail] = String(raw || '').split('.')
  return { tier: TIER[tier] || null, tag: COSM[tag]?.slot === 'tag' ? COSM[tag] : null, trail: COSM[trail]?.slot === 'trail' ? trail : '' }
}

function nameTag(text, flair = {}) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const g = c.getContext('2d')
  g.font = '600 30px Fredoka, system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const icon = flair.tag?.icon ? `${flair.tag.icon} ` : ''
  const label = `${icon}${(text || 'Traveller').slice(0, 18 - icon.length)}`
  const w = Math.min(244, g.measureText(label).width + 28)
  g.fillStyle = 'rgba(10,20,40,0.62)'
  g.beginPath()
  g.roundRect((256 - w) / 2, 8, w, 48, 24)
  g.fill()
  // frequent-flyer tier rim (Silver and up) and the name tag cosmetic's colour
  const rim = flair.tier && flair.tier.id !== 'bronze' ? flair.tier.color : null
  if (rim) {
    g.lineWidth = 4
    g.strokeStyle = rim
    g.stroke()
  }
  g.fillStyle = flair.tag?.color || '#fff'
  g.fillText(label, 128, 33)
  const tex = new CanvasTexture(c)
  tex.minFilter = LinearFilter
  const s = new Sprite(new SpriteMaterial({ map: tex, depthTest: false, transparent: true }))
  s.scale.set(1.8, 0.45, 1)
  s.renderOrder = 10
  return s
}

export function createRemotePlayers(scene) {
  const others = new Map() // sessionId -> { group, avatar, animator, state, tag, name, vx, vz }

  function add(id, state, listen) {
    const group = new Group()
    const avatar = buildDefaultCharacter()
    group.add(avatar)
    const r = { group, avatar, animator: makeAnimator(avatar), state, tag: null, name: '', seen: false, lastY: state.y, id, dressed: false, gen: 0, look: '', kit: null, emote: '', emoteClip: null, emoteGen: 0 }
    group.position.set(state.x, state.y, state.z)
    group.rotation.y = state.yaw
    scene.add(group)
    others.set(id, r)
    // A late username (sign-in after joining) redraws the tag.
    listen?.listen?.('username', () => retag(r))
    // Their Bloxity look: dressed again whenever they change it in the customizer.
    listen?.listen?.('avatar', () => relook(r))
    // Their emote (Boxity catalogue id, '' = stopped): fetched from Boxity and played on their character.
    listen?.listen?.('emote', () => reemote(r))
    // Their flyer tier, name tag style and trail.
    listen?.listen?.('flair', () => retag(r))
    retag(r)
    relook(r)
  }

  function swapAvatar(r, next) {
    r.group.remove(r.avatar)
    disposeAnimator(r.animator)
    r.avatar = next
    r.group.add(next)
    r.animator = makeAnimator(next)
    if (r.emoteClip) r.animator?.playEmote(r.emoteClip) // keep dancing across a re-dress
  }

  async function reemote(r) {
    const id = r.state.emote || ''
    if (id === r.emote) return
    r.emote = id
    const mine = ++r.emoteGen
    if (!id) {
      r.emoteClip = null
      return r.animator?.stopEmote()
    }
    const emote = await bloxity.getEmote(id)
    if (mine !== r.emoteGen || !others.has(r.id) || !emote?.clip) return
    r.emoteClip = emote.clip
    r.animator?.playEmote(emote.clip)
  }

  // The newest look wins (r.gen); a bad or missing one leaves the default character.
  async function relook(r) {
    const json = r.state.avatar || ''
    if (json === r.look) return
    r.look = json
    const mine = ++r.gen
    const look = decodeLook(json)
    if (!look) {
      if (r.dressed) swapAvatar(r, buildDefaultCharacter())
      r.dressed = false
      return
    }
    try {
      // A custom Bloxity character replaces the whole body.
      const wantsCustom = isEquipped(look.equipped.characterId)
      const custom = wantsCustom ? await loadCustomCharacter(await bloxity.getCharacterFor(look.equipped)) : null
      if (mine !== r.gen || !others.has(r.id)) return
      if (custom) {
        r.kit?.dispose?.()
        r.kit = null
        swapAvatar(r, custom)
        r.dressed = true
        return
      }
      const group = await loadBaseCharacter()
      if (mine !== r.gen || !others.has(r.id)) return
      const kit = look.outfitKey && bloxity.canDressOutfit(look.outfitKey) ? await dressWithKit(group, look.outfitKey) : null
      if (mine !== r.gen || !others.has(r.id)) {
        kit?.dispose?.()
        return
      }
      if (!kit) await attachEquippedAccessories(group, look.equipped, { skinTextureUrl: look.skinTextureUrl })
      if (mine !== r.gen || !others.has(r.id)) return
      applyProportions(group, look.proportions)
      r.kit?.dispose?.()
      r.kit = kit
      swapAvatar(r, group)
      r.dressed = true
    } catch (err) {
      console.warn('[remotePlayers] could not dress a player', err)
    }
  }

  function retag(r) {
    const name = r.state.username || 'Traveller'
    const flair = r.state.flair || ''
    if (name === r.name && flair === r.flair) return
    r.name = name
    r.flair = flair
    const f = parseFlair(flair)
    r.trail = { x: 0, y: 0, z: 0, speed: 0, kind: f.trail, acc: 0 }
    if (r.tag) {
      r.group.remove(r.tag)
      r.tag.material.map?.dispose()
      r.tag.material.dispose()
    }
    r.tag = nameTag(name, f)
    r.tag.position.y = TAG_HEIGHT
    r.group.add(r.tag)
  }

  function remove(id) {
    const r = others.get(id)
    if (!r) return
    others.delete(id)
    scene.remove(r.group)
    r.kit?.dispose?.()
    disposeAnimator(r.animator)
    if (r.tag) {
      r.tag.material.map?.dispose()
      r.tag.material.dispose()
    }
  }

  function clear() {
    for (const id of [...others.keys()]) remove(id)
  }

  function update(dt) {
    const k = 1 - Math.exp(-FOLLOW * dt)
    for (const r of others.values()) {
      const s = r.state
      const g = r.group
      if (!r.seen || Math.hypot(s.x - g.position.x, s.z - g.position.z) > TELEPORT || Math.abs(s.y - g.position.y) > TELEPORT) {
        g.position.set(s.x, s.y, s.z)
        r.seen = true
      } else {
        g.position.x += (s.x - g.position.x) * k
        g.position.y += (s.y - g.position.y) * k
        g.position.z += (s.z - g.position.z) * k
      }
      // Shortest-arc turn toward the sender's heading.
      let d = s.yaw - g.rotation.y
      d = Math.atan2(Math.sin(d), Math.cos(d))
      g.rotation.y += d * k
      const vy = (s.y - r.lastY) / Math.max(dt, 1e-3)
      r.lastY = s.y
      r.animator?.update(dt, { grounded: Math.abs(vy) < 3, speed: s.speed, verticalVelocity: Math.abs(vy) < 40 ? vy : 0, turn: 0 })
    }
  }

  // The group of the player called `name` (chat bubbles), or null.
  function groupByName(name) {
    for (const r of others.values()) if (r.state.username === name) return r.group
    return null
  }

  // Trail emitters for trails.js (players with a trail cosmetic), refreshed in place.
  const emitters = []
  function trailEmitters() {
    emitters.length = 0
    for (const r of others.values()) {
      if (!r.trail?.kind) continue
      r.trail.x = r.group.position.x
      r.trail.y = r.group.position.y
      r.trail.z = r.group.position.z
      r.trail.speed = r.state.speed
      emitters.push(r.trail)
    }
    return emitters
  }
  // How many other players match (e.g. on board / at the destination: x > 500).
  function countWhere(fn) {
    let n = 0
    for (const r of others.values()) if (fn(r.state)) n++
    return n
  }

  return { add, remove, clear, update, groupByName, trailEmitters, countWhere, get count() { return others.size } }
}
