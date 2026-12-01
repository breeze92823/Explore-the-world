// Bloxity platform features that sit on top of the game: ads (rewarded + breaks + screen ads),
// leaderboards, chat bubbles, emotes, the FPS readout and the volume sliders. Everything goes through
// src/bloxity.js, so with the SDK missing or blocked every feature quietly switches itself off.
import * as THREE from 'three'
import * as bloxity from './bloxity.js'
import { setBreakMuted, setMasterVolume, setMusicVolume } from './audio.js'

const REWARD_COINS = 150 // coins for a completed rewarded ad (shop prices are in coins only)
const REWARD_COOLDOWN_MS = 90_000
const REWARD_PLACEMENT = 'bonus-coins' // lowercase letters, digits and hyphens only

export function installFeatures({ hud, game, playerGroup, getAnimator, remotes, player, inputState }) {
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
      rewardReadyAt = Date.now() + REWARD_COOLDOWN_MS
      game.grantCoins(REWARD_COINS)
      hud.showCard({ id: 'ad', title: `+${REWARD_COINS} coins`, body: 'Thanks for watching!', icon: 'check', tone: 'success', duration: 4 })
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
    hud.setSideButton('lb', bloxity.leaderboardSupported() ? { label: 'Leaderboard', onClick: () => bloxity.openLeaderboard('flights') } : null)
  }
  setInterval(refreshButtons, 1000)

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
  bloxity.defineLeaderboards([
    { id: 'flights', label: 'Flights taken', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
    { id: 'stamps', label: 'Passport stamps', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
  ])
  function submitScores() {
    const S = game.S
    if (S.flights > 0) bloxity.submitScore('flights', S.flights)
    if (S.stamps.length > 0) bloxity.submitScore('stamps', S.stamps.length)
  }
  // Called by game.js milestones: 'flight' | 'stamp' | 'purchase' | 'hydrate'.
  state.onGameEvent = (name) => {
    if (name === 'flight' || name === 'hydrate') submitScores()
    if (name === 'flight') resultsUntil = Date.now() + 15_000
  }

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
    if (event === 'stop_emote') return getAnimator()?.stopEmote()
    if (event !== 'play_emote' || typeof data !== 'string') return
    const mine = ++emoteToken
    const emote = await bloxity.getEmote(data)
    if (mine === emoteToken && emote?.clip) getAnimator()?.playEmote(emote.clip)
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
  state.update = (dt) => {
    // Moving or jumping ends an emote.
    const animator = getAnimator()
    if (animator?.emoting && (Math.hypot(player.velocity.x, player.velocity.z) > 0.5 || inputState.jump)) animator.stopEmote()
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
