// Bloxity platform features that sit on top of the game: ads (rewarded + breaks + screen ads),
// leaderboards, chat bubbles, emotes, the FPS readout and the volume sliders. Everything goes through
// src/bloxity.js, so with the SDK missing or blocked every feature quietly switches itself off.
import * as THREE from 'three'
import * as bloxity from './bloxity.js'
import { setBreakMuted, setMasterVolume, setMusicVolume } from './audio.js'
import { onGameEvent } from './events.js'

const REWARD_COINS = 150 // coins for a completed rewarded ad (shop prices are in coins only)
const REWARD_COOLDOWN_MS = 90_000
const REWARD_PLACEMENT = 'bonus-coins' // lowercase letters, digits and hyphens only

export function installFeatures({ hud, game, playerGroup, getAnimator, remotes, player, inputState, getNet }) {
  let adBreak = false
  const state = {
    // True while an ad break plays: the main loop freezes the world.
    get paused() {
      return adBreak
    },
  }

  bloxity.registerFeature('emotes')

  // --- Ad breaks: pause + mute, resume on end ------------------------------------------------
  bloxity.onAdBreak(
    () => {
      adBreak = true
      setBreakMuted(true)
    },
    () => {
      adBreak = false
      setBreakMuted(false)
    },
  )

  // --- Rewarded ad: coins ---------------------------------------------------------------------
  let rewardReadyAt = 0
  let rewardBusy = false
  async function watchAd() {
    if (rewardBusy || Date.now() < rewardReadyAt) return
    rewardBusy = true
    refreshButtons()
    const res = await bloxity.showRewardedAd(REWARD_PLACEMENT)
    rewardBusy = false
    if (res.status === 'completed') {
      // The server checks the reward token with Bloxity before the coins are granted. Preview (test) ads and
      // offline play have nothing to verify, so they grant straight away.
      const verdict = res.test || !res.rewardToken ? null : await getNet?.()?.verifyAdReward(res.rewardToken)
      if (verdict === false) {
        hud.showCard({ id: 'ad', title: 'Reward not confirmed', body: 'The ad could not be verified. Try again.', icon: 'info', duration: 4 })
      } else {
        rewardReadyAt = Date.now() + REWARD_COOLDOWN_MS
        game.grantCoins(REWARD_COINS)
        hud.showCard({ id: 'ad', title: `+${REWARD_COINS} coins`, body: 'Thanks for watching!', icon: 'check', tone: 'success', duration: 4 })
      }
    } else if (res.status !== 'skipped') {
      hud.showCard({ id: 'ad', title: 'No ad right now', body: 'Try again in a little while.', icon: 'info', duration: 3 })
    }
    refreshButtons()
  }

  function refreshButtons() {
    if (bloxity.adsAvailable()) {
      const wait = Math.ceil((rewardReadyAt - Date.now()) / 1000)
      hud.setSideButton('ad', { label: wait > 0 ? `Bonus in ${wait}s` : `Watch ad: +${REWARD_COINS}`, onClick: watchAd, disabled: rewardBusy || wait > 0 })
    } else hud.setSideButton('ad', null)
    hud.setSideButton('friends', bloxity.authState.user ? { label: 'Friends', onClick: openFriends } : null)
    hud.setSideButton('lb', bloxity.leaderboardSupported() ? { label: 'Leaderboard', onClick: pickBoard } : null)
  }
  setInterval(refreshButtons, 1000)

  // --- Friends: invite online friends into this room, or copy a link -------------------------------------------
  async function openFriends() {
    const friends = (await bloxity.getFriends()).slice(0, 12)
    const online = friends.filter((f) => f.presence?.status && f.presence.status !== 'offline')
    const choices = [
      ...online.map((f) => ({ id: `f:${f._id}`, label: f.displayName || f.username, sub: f.presence.status === 'in-game' ? `Playing ${f.presence.gameName || 'a game'}` : 'Online' })),
      { id: 'link', label: 'Copy invite link', sub: 'Share it with anyone' },
    ]
    const pick = await hud.dialog({ title: 'Friends', subtitle: online.length ? 'Invite a friend to your airport' : 'No friends online right now', icon: 'info', choices, cancel: true })
    if (!pick) return
    if (pick === 'link') {
      const url = bloxity.inviteLink(getNet?.()?.state.roomId || '')
      try {
        await navigator.clipboard.writeText(url)
        hud.showCard({ id: 'inv', title: 'Link copied', body: 'Send it to a friend.', icon: 'check', tone: 'success', duration: 3 })
      } catch {
        hud.showCard({ id: 'inv', title: 'Invite link', body: url, icon: 'info', duration: 8 })
      }
    } else if (await bloxity.inviteFriend(pick.slice(2))) {
      hud.showCard({ id: 'inv', title: 'Invite sent', body: 'They can join you from their invites.', icon: 'check', tone: 'success', duration: 3 })
    } else hud.showCard({ id: 'inv', title: 'Could not invite', body: 'Try again in a moment.', icon: 'info', duration: 3 })
  }

  // --- Screen ads: shown on dialogs and after a flight; never during gameplay ----------------------
  bloxity.declareAdScreens({ panel: {}, results: {}, gameplay: {} })
  let screen = ''
  let resultsUntil = 0
  setInterval(() => {
    const want = Date.now() < resultsUntil ? 'results' : hud.isModalOpen() ? 'panel' : ''
    if (want === screen) return
    screen = want
    if (want) bloxity.showAdScreen(want)
    else bloxity.hideAdScreen()
  }, 500)

  // --- Leaderboards ---------------------------------------------------------------------------------
  const BOARDS = [
    { id: 'flights', label: 'Flights taken', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
    { id: 'flights-week', label: 'Flights this week', order: 'desc', mode: 'best', format: 'number', reset: 'weekly' },
    { id: 'stamps', label: 'Passport stamps', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
    { id: 'globes', label: 'Snow globes found', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
    { id: 'arcade', label: 'Seat-screen high score', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
  ]
  bloxity.defineLeaderboards(BOARDS)
  async function pickBoard() {
    const id = await hud.dialog({ title: 'Leaderboards', subtitle: 'Pick a board', icon: 'info', choices: BOARDS.map((b) => ({ id: b.id, label: b.label, sub: b.reset === 'weekly' ? 'Resets every week' : 'All time' })), cancel: true })
    if (id) bloxity.openLeaderboard(id)
  }
  function submitScores() {
    const S = game.S
    const P = game.progress?.P
    if (S.flights > 0) bloxity.submitScore('flights', S.flights)
    if (S.stamps.length > 0) bloxity.submitScore('stamps', S.stamps.length)
    if (P?.week?.flights > 0) bloxity.submitScore('flights-week', P.week.flights)
    const globes = (P?.found || []).filter((id) => id.startsWith('g-')).length
    if (globes > 0) bloxity.submitScore('globes', globes)
    const arcade = Math.max(0, ...Object.values(P?.best || {}))
    if (arcade > 0) bloxity.submitScore('arcade', arcade)
  }
  // Called by game.js milestones: 'flight' | 'stamp' | 'purchase' | 'hydrate'; plus progress events below.
  state.onGameEvent = (name) => {
    if (name === 'flight' || name === 'hydrate') submitScores()
    if (name === 'flight') resultsUntil = Date.now() + 15_000
  }
  // Globe finds and seat-screen scores update their boards too (throttled to one submit per 20 s).
  let lastSubmit = 0
  onGameEvent((kind) => {
    if ((kind === 'globe' || kind === 'score') && Date.now() - lastSubmit > 20_000) {
      lastSubmit = Date.now()
      setTimeout(submitScores, 500)
    }
  })

  // --- Chat bubbles over the speaker's head ---------------------------------------------------------------
  const bubbles = new Map() // target Object3D -> { remove() }
  bloxity.onChatMessage((m) => {
    const target = m.isLocalPlayer ? playerGroup : remotes.groupByName(m.username)
    if (!target) return
    bubbles.get(target)?.remove?.()
    const b = bloxity.attachChatBubble(THREE, target, m)
    if (b) bubbles.set(target, b)
  })

  // --- Emotes -----------------------------------------------------------------------------------------------
  let emoteToken = 0
  bloxity.onPlayerEvent(async (event, data) => {
    if (event === 'stop_emote') return getAnimator()?.stopEmote() // update() tells the others
    if (event !== 'play_emote' || typeof data !== 'string') return
    const mine = ++emoteToken
    const emote = await bloxity.getEmote(data)
    if (mine === emoteToken && emote?.clip) {
      getAnimator()?.playEmote(emote.clip)
      getNet?.()?.sendEmote(data)
    }
  })

  // --- Portal settings that are not handled in main.js ------------------------------------------------------------
  let showFps = false
  state.applySetting = (key, value) => {
    if (key === 'master_volume') setMasterVolume(value)
    else if (key === 'music_volume') setMusicVolume(value)
    else if (key === 'show_fps') {
      showFps = !!value
      if (!showFps) hud.setFps('')
    }
  }

  // --- Per frame ----------------------------------------------------------------------------------------------------------
  let frames = 0
  let since = 0
  let wasEmoting = false
  state.update = (dt) => {
    // Moving or jumping ends an emote.
    const animator = getAnimator()
    if (animator?.emoting && (Math.hypot(player.velocity.x, player.velocity.z) > 0.5 || inputState.jump)) animator.stopEmote()
    const emoting = !!animator?.emoting
    if (wasEmoting && !emoting) getNet?.()?.sendEmote('') // ended or interrupted: tell the others
    wasEmoting = emoting
    if (showFps) {
      frames++
      since += dt
      if (since >= 0.5) {
        hud.setFps(`${Math.round(frames / since)} FPS`)
        frames = 0
        since = 0
      }
    }
  }

  refreshButtons()
  return state
}
