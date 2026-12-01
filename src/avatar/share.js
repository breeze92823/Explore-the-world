// Sharing a player's Bloxity look with the others over the game server (net.js `setAvatar`, roster
// `avatar`). The server treats it as an opaque string of at most AVATAR_MAX_LEN characters
// (backend constants.ts), so encode() drops the skin URL, then the proportions, to fit. Everything
// decoded comes from another player: ids become CDN path segments and the skin becomes a fetched
// URL, so decode() only lets through plain ids, numbers and https URLs on bloxity.io.
import { AVATAR_SLOTS } from './cdn.js'
import { PROPORTIONS } from '../config.js'

export const AVATAR_MAX_LEN = 3000 // keep in step with the backend's constants.ts
const LOOK_KEYS = [...AVATAR_SLOTS.map((s) => s.key), 'skinId', 'pantsId', 'shirtId', 'faceId', 'makeupId', 'characterId']
// The Boxity outfit key (one URL-safe string for everything worn): used by the character kit when it is on.
const OUTFIT_RE = /^[A-Za-z0-9_-]{1,400}$/
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/

function trustedSkinUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 400) return null
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && /(^|\.)bloxity\.io$/.test(u.hostname) ? u.href : null
  } catch {
    return null
  }
}

// '' (default look) when there is nothing to share, e.g. a guest.
export function encodeLook(equipped, proportions, skinTextureUrl, outfitKey) {
  if (!equipped || typeof equipped !== 'object') return ''
  const e = {}
  for (const k of LOOK_KEYS) if (equipped[k] != null && equipped[k] !== '') e[k] = equipped[k]
  const p = {}
  for (const k of Object.keys(PROPORTIONS)) if (Number.isFinite(Number(proportions?.[k]))) p[k] = Math.round(Number(proportions[k]) * 1000) / 1000
  const o = typeof outfitKey === 'string' && OUTFIT_RE.test(outfitKey) ? outfitKey : undefined
  for (const look of [{ e, p, s: skinTextureUrl || undefined, o }, { e, p, o }, { e, o }, { e }]) {
    const json = JSON.stringify(look)
    if (json.length <= AVATAR_MAX_LEN) return json
  }
  return ''
}

// { equipped, proportions, skinTextureUrl } or null (default look).
export function decodeLook(json) {
  if (typeof json !== 'string' || !json || json.length > AVATAR_MAX_LEN) return null
  let raw
  try {
    raw = JSON.parse(json)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const equipped = {}
  for (const k of LOOK_KEYS) {
    const v = raw.e?.[k]
    if (typeof v === 'number' && Number.isFinite(v)) equipped[k] = v
    else if (typeof v === 'string' && ID_RE.test(v)) equipped[k] = v
  }
  const proportions = {}
  for (const k of Object.keys(PROPORTIONS)) {
    const v = raw.p?.[k]
    if (typeof v === 'number' && Number.isFinite(v)) proportions[k] = v // applyProportions clamps
  }
  const outfitKey = typeof raw.o === 'string' && OUTFIT_RE.test(raw.o) ? raw.o : null
  return { equipped, proportions, skinTextureUrl: trustedSkinUrl(raw.s), outfitKey }
}
