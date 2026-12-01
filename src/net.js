// Game-server client (Colyseus). Talks to ../Explore-the-world-backend: joins the "world" room,
// loads/saves the player's progress (the server's Mongo doc is the only save) and relays presence
// (pose + avatar) so players see each other. Nothing here may throw: offline play always works.
//
// Contract (keep in step with the backend's src/constants.ts, sanitize.ts and WorldRoom.ts):
//   join options  { userId, token, username, pfp, pose, avatar, flair }
//   client -> srv saveProgress { coins, purchases, stamps, flights, playtime, lastSeen,
//                                daily, missions, missionsDone, xp, found, owned, equipped, best, week }  (progress.js)
//                 pose { x, y, z, yaw, speed } (~10/s), setAvatar { avatar }, setFlair { flair }, identify { userId, token, username, pfp },
//                 emote { id } ('' = stop), adReward { token } -> adRewardResult { ok }
//   srv -> client progress {...doc, serverTime} | noProgress { serverTime } | serverError   (private, once per identity)
//   roster        room.state.players[sessionId] = { username, signedIn, pfp, x, y, z, yaw, speed, avatar, emote, flair }
//                 flair = "<tier>.<tag>.<trail>" (slugs; frequent-flyer tier + name tag + trail cosmetics)
import { Client, getStateCallbacks } from '@colyseus/sdk'
import * as bloxity from './bloxity.js'

const ROOM_NAME = 'world'
const POSE_EVERY_MS = 100
const SAVE_DEBOUNCE_MS = 2000
const SAVE_MAX_MS = 15000
const RETRY_MS = [1000, 2000, 5000, 10000, 20000]
// Dev only: where the local backend listens (`npm start` in Explore-the-world-backend).
const DEV_URL = import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? 'ws://localhost:2567' : '')

const GUEST_KEY = 'etw-guest-id'
function guestId() {
  try {
    let id = localStorage.getItem(GUEST_KEY)
    if (!id) {
      id = `guest-${Math.random().toString(36).slice(2, 12)}`
      localStorage.setItem(GUEST_KEY, id)
    }
    return id
  } catch {
    return `guest-${Math.random().toString(36).slice(2, 12)}`
  }
}

function identity() {
  const u = bloxity.authState.user
  return {
    userId: u ? bloxity.getUserId() || guestId() : guestId(),
    // The JWT the server verifies with Bloxity: it trusts only the account id that comes back, never `userId`.
    token: u ? bloxity.getToken() || '' : '',
    username: bloxity.displayName(),
    pfp: bloxity.getPfp(),
  }
}

// opts: { getProgress(): obj, applyProgress(doc|null): void, onLoaded(serverTime): void, getPose(): {x,y,z,yaw,speed}, getAvatar(): string, getFlair(): string,
//         onRoster({ add(id, p), remove(id) }) }
export function createNet(opts) {
  let room = null
  let alive = true
  let attempt = 0
  let launchId = bloxity.launchRoomId()
  let canSave = false // only after the server answered progress/noProgress for the current identity
  let dirty = false
  let lastSave = 0
  let debounce = null
  let lastPose = ''
  let lastAvatar = ''
  let lastFlair = ''
  const state = { connected: false, offline: true, roomId: '' }
  let adResolve = null

  async function endpoint(userId) {
    // A local backend (vite dev, or VITE_SERVER_URL) wins over the portal's matchmaker.
    if (DEV_URL) return { url: DEV_URL }
    if (bloxity.canResolveServer()) {
      const { endpoint: ep, relayRoomId } = await bloxity.resolveServerEndpoint(userId.startsWith('guest-') ? '' : userId)
      return { url: ep, relayRoomId }
    }
    return null
  }

  async function connect() {
    if (!alive) return
    const id = identity()
    let ep = null
    try {
      ep = await endpoint(id.userId)
    } catch (err) {
      console.warn('[net] could not resolve a server', err)
    }
    if (!ep) {
      if (!bloxity.canResolveServer() && !DEV_URL) return console.info('[net] no game server configured: playing offline')
      return retry()
    }
    try {
      const joinOpts = { ...id, pose: opts.getPose?.(), avatar: opts.getAvatar?.() || '', flair: opts.getFlair?.() || '' }
      // First connect only: a ?roomId= launch (Open Rooms "Join" or a friend invite) goes straight to that room.
      let launched = null
      if (launchId && !DEV_URL) {
        const wanted = launchId
        launchId = ''
        try {
          const loc = await bloxity.locateRoom(wanted)
          if (loc) {
            const lc = new Client(loc.endpoint)
            launched = { room: await lc.joinById(loc.roomId, joinOpts), relayRoomId: loc.relayRoomId }
          }
        } catch (err) {
          console.warn('[net] could not join the launch room; matchmaking instead', err?.message || err)
        }
      }
      const client = launched ? null : new Client(ep.url)
      const r = launched ? launched.room : await client.joinOrCreate(ROOM_NAME, joinOpts)
      if (launched) ep = { ...ep, relayRoomId: launched.relayRoomId }
      if (!alive) return r.leave()
      room = r
      attempt = 0
      state.connected = true
      state.offline = false
      canSave = false
      lastPose = ''
      lastAvatar = ''
      lastFlair = joinOpts.flair
      wire(r)
      state.roomId = ep.relayRoomId ? `${ep.relayRoomId}~${r.roomId}` : r.roomId
      bloxity.updateRoom(state.roomId)
      console.info('[net] joined', r.roomId)
    } catch (err) {
      console.warn('[net] join failed', err?.message || err)
      retry()
    }
  }

  function retry() {
    if (!alive) return
    const wait = RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)]
    setTimeout(connect, wait)
  }

  function wire(r) {
    r.onMessage('progress', (doc) => {
      try {
        opts.applyProgress?.(doc)
        opts.onLoaded?.(doc?.serverTime)
      } finally {
        canSave = true
      }
    })
    r.onMessage('noProgress', (m) => {
      canSave = true
      try {
        opts.onLoaded?.(m?.serverTime)
      } catch (err) {
        console.warn('[net] onLoaded', err)
      }
      markDirty() // a new account: store the fresh state straight away
    })
    // The server's verdict on a finished rewarded ad (see verifyAdReward below).
    r.onMessage('adRewardResult', (m) => adResolve?.(!!m?.ok))
    r.onMessage('serverError', () => {
      canSave = false // the save could not be read: never overwrite it
      console.warn('[net] server could not read the save; saving is off this session')
    })
    const $ = getStateCallbacks(r)
    $(r.state).players.onAdd((p, sessionId) => {
      if (sessionId === r.sessionId) return
      opts.onRoster?.add?.(sessionId, p, $(p))
    })
    $(r.state).players.onRemove((_p, sessionId) => opts.onRoster?.remove?.(sessionId))
    r.onLeave((code) => {
      state.connected = false
      room = null
      canSave = false
      opts.onRoster?.clear?.()
      state.roomId = ''
      bloxity.updateRoom('')
      if (alive && code !== 1000) retry() // 1000 = we left on purpose
    })
    r.onError?.((code, msg) => console.warn('[net] room error', code, msg))
  }

  // --- Progress ---------------------------------------------------------------
  function flush() {
    if (debounce) clearTimeout(debounce)
    debounce = null
    if (!room || !canSave || !dirty) return
    dirty = false
    lastSave = Date.now()
    try {
      room.send('saveProgress', { ...opts.getProgress(), lastSeen: Date.now() })
    } catch (err) {
      dirty = true
      console.warn('[net] save failed', err)
    }
  }
  function markDirty() {
    dirty = true
    if (debounce) return
    const wait = Math.min(SAVE_DEBOUNCE_MS, Math.max(0, lastSave + SAVE_MAX_MS - Date.now()))
    debounce = setTimeout(flush, wait)
  }

  // --- Presence ---------------------------------------------------------------
  const poseTimer = setInterval(() => {
    if (!room) return
    const p = opts.getPose?.()
    if (p) {
      const key = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)},${p.yaw.toFixed(2)},${p.speed.toFixed(1)}`
      if (key !== lastPose) {
        lastPose = key
        room.send('pose', p)
      }
    }
    const a = opts.getAvatar?.() || ''
    if (a !== lastAvatar) {
      lastAvatar = a
      room.send('setAvatar', { avatar: a })
    }
    const f = opts.getFlair?.() || ''
    if (f !== lastFlair) {
      lastFlair = f
      room.send('setFlair', { flair: f })
    }
  }, POSE_EVERY_MS)

  // A sign-in/out after joining: re-state identity; the server answers progress/noProgress again.
  let lastUser = identity().userId
  bloxity.subscribeAuth(() => {
    const id = identity()
    if (id.userId === lastUser) return
    flush() // under the old identity first
    lastUser = id.userId
    canSave = false
    if (room) room.send('identify', id)
  })

  const onHide = () => document.visibilityState === 'hidden' && flush()
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', flush)

  connect()

  // Tells the others which emote this player plays ('' = stopped).
  function sendEmote(id) {
    try {
      room?.send('emote', { id: id || '' })
    } catch {
      // Cosmetic only.
    }
  }

  // Asks the server to check a rewarded ad's token. Resolves true / false, or null when there is no server
  // connection (offline play: nothing to verify against).
  function verifyAdReward(token) {
    if (!room) return Promise.resolve(null)
    return new Promise((resolve) => {
      const done = (ok) => {
        clearTimeout(timer)
        adResolve = null
        resolve(ok)
      }
      const timer = setTimeout(() => done(false), 8000)
      adResolve = done
      try {
        room.send('adReward', { token })
      } catch {
        done(false)
      }
    })
  }

  return {
    state,
    sendEmote,
    verifyAdReward,
    markDirty,
    flush,
    close() {
      alive = false
      clearInterval(poseTimer)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
      try {
        room?.leave()
      } catch {
        // Closing anyway.
      }
    },
  }
}
