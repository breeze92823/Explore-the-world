// Procedural airport audio (WebAudio only, no samples). See the exported API at the bottom half.
// Bus layout: beds / emitters / sfx -> master (compressor) -> destination, with a small reverb send for sfx.

let ctx = null
let master = null
let sfxBus = null
let emitBus = null
let bedBus = null
let reverbSend = null
let bufWhite = null
let bufBrown = null
let muted = false
let breakMuted = false // an ad break is playing (Bloxity ads.onBreakStart)
let masterVol = 1 // portal master_volume 0..1
let musicVol = 1 // portal music_volume 0..1 (the ambience beds)
let voices = 0
const MAXV = 24
let gestureHooked = false

const rnd = (a, b) => a + Math.random() * (b - a)
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const INDOOR = new Set(['hall', 'upper', 'security', 'airside'])

// --- Setup -----------------------------------------------------------------------
function makeNoise(seconds, brown) {
  const n = Math.floor(ctx.sampleRate * seconds)
  const b = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = b.getChannelData(0)
  let last = 0
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1
    if (brown) {
      last = (last + 0.02 * w) / 1.02
      d[i] = last * 3.5
    } else d[i] = w
  }
  if (brown) {
    // crossfade the loop seam so the loop does not click
    const f = Math.min(2000, n >> 2)
    for (let i = 0; i < f; i++) {
      const k = i / f
      d[i] = d[i] * k + d[n - f + i] * (1 - k)
    }
  }
  return b
}

function makeReverbIR(seconds = 2.4) {
  const n = Math.floor(ctx.sampleRate * seconds)
  const b = ctx.createBuffer(2, n, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2)
  }
  return b
}

function buildGraph() {
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -16
  comp.knee.value = 18
  comp.ratio.value = 3
  comp.attack.value = 0.01
  comp.release.value = 0.25
  master = ctx.createGain()
  master.gain.value = muted || breakMuted ? 0 : 0.85 * masterVol
  master.connect(comp)
  comp.connect(ctx.destination)

  bedBus = ctx.createGain()
  bedBus.gain.value = musicVol
  emitBus = ctx.createGain()
  sfxBus = ctx.createGain()
  bedBus.connect(master)
  emitBus.connect(master)
  sfxBus.connect(master)

  const conv = ctx.createConvolver()
  conv.buffer = makeReverbIR()
  reverbSend = ctx.createGain()
  reverbSend.gain.value = 0.16
  const wet = ctx.createGain()
  wet.gain.value = 0.7
  reverbSend.connect(conv)
  conv.connect(wet)
  wet.connect(master)
  sfxBus.connect(reverbSend)

  bufWhite = makeNoise(2, false)
  bufBrown = makeNoise(4, true)
}

// --- Voice helpers ----------------------------------------------------------------
function track(node, extra) {
  voices++
  node.onended = () => {
    voices--
    try {
      node.disconnect()
      extra?.forEach((n) => n.disconnect())
    } catch (_) {}
  }
}

// Filtered noise burst. o: buf, type, freq, freq2, q, t, dur, vol, att, dest, rate
function burst(o) {
  if (voices >= MAXV) return
  const buf = o.buf || bufWhite
  const s = ctx.createBufferSource()
  s.buffer = buf
  s.playbackRate.value = o.rate || 1
  const long = o.dur > buf.duration - 0.2
  s.loop = long
  const f = ctx.createBiquadFilter()
  f.type = o.type || 'bandpass'
  f.frequency.setValueAtTime(o.freq, o.t)
  if (o.freq2) f.frequency.exponentialRampToValueAtTime(o.freq2, o.t + o.dur)
  f.Q.value = o.q ?? 1
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, o.t)
  g.gain.linearRampToValueAtTime(o.vol, o.t + (o.att ?? 0.004))
  g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur)
  s.connect(f)
  f.connect(g)
  g.connect(o.dest)
  s.start(o.t, Math.random() * Math.max(0, buf.duration - (long ? 0 : o.dur) - 0.05))
  s.stop(o.t + o.dur + 0.05)
  track(s, [f, g])
}

// Oscillator with an envelope. o: type, f, f2, t, dur, vol, att, dest, lp
function tone(o) {
  if (voices >= MAXV) return
  const s = ctx.createOscillator()
  s.type = o.type || 'sine'
  s.frequency.setValueAtTime(o.f, o.t)
  if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, o.t + o.dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, o.t)
  g.gain.linearRampToValueAtTime(o.vol, o.t + (o.att ?? 0.005))
  g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur)
  const extra = [g]
  let tail = g
  s.connect(g)
  if (o.lp) {
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = o.lp
    g.connect(lp)
    tail = lp
    extra.push(lp)
  }
  tail.connect(o.dest)
  s.start(o.t)
  s.stop(o.t + o.dur + 0.05)
  track(s, extra)
}

// A bell: fundamental plus inharmonic partials.
function bell(f, t, dur, vol, dest) {
  tone({ f, t, dur, vol, att: 0.003, dest })
  tone({ f: f * 2.76, t, dur: dur * 0.5, vol: vol * 0.35, att: 0.003, dest })
  tone({ f: f * 5.4, t, dur: dur * 0.25, vol: vol * 0.15, att: 0.003, dest })
}

// A noise (or tone) source whose gain is pulsed at the given times: one voice for many ticks.
function pulsedNoise(times, o) {
  if (voices >= MAXV) return
  const s = ctx.createBufferSource()
  s.buffer = o.buf || bufWhite
  s.loop = true
  const f = ctx.createBiquadFilter()
  f.type = o.type || 'bandpass'
  f.frequency.value = o.freq
  f.Q.value = o.q ?? 1
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, o.t)
  for (const dt of times) {
    const tt = o.t + dt
    g.gain.setValueAtTime(0.0001, tt)
    g.gain.linearRampToValueAtTime(o.vol * rnd(0.6, 1), tt + 0.003)
    g.gain.exponentialRampToValueAtTime(0.0001, tt + o.decay)
  }
  const end = o.t + times[times.length - 1] + o.decay + 0.05
  s.connect(f)
  f.connect(g)
  g.connect(o.dest)
  s.start(o.t, Math.random())
  s.stop(end)
  track(s, [f, g])
}

// --- One-shot sound effects --------------------------------------------------------
const SFX = {
  // ---- in-flight (src/inflight.js): food, seat belt, turbulence ----
  crunch(t, d, v) {
    tone({ f: 240, f2: 110, t, dur: 0.06, vol: 0.14 * v, dest: d })
    for (let i = 0; i < 5; i++) burst({ type: 'bandpass', freq: rnd(1800, 4800), q: rnd(1.5, 4), t: t + i * rnd(0.025, 0.06), dur: rnd(0.025, 0.05), vol: rnd(0.12, 0.22) * v, att: 0.001, dest: d })
    return 0.35
  },
  chew(t, d, v) {
    for (let i = 0; i < 3; i++) {
      burst({ buf: bufBrown, type: 'lowpass', freq: rnd(500, 800), freq2: 260, q: 1.2, t: t + i * 0.17, dur: 0.12, vol: 0.2 * v, att: 0.012, dest: d })
      tone({ f: rnd(130, 170), f2: 90, t: t + i * 0.17, dur: 0.1, vol: 0.05 * v, dest: d })
    }
    return 0.6
  },
  slurp(t, d, v) {
    burst({ type: 'bandpass', freq: 500, freq2: 2600, q: 2.2, t, dur: 0.55, vol: 0.2 * v, att: 0.04, dest: d })
    for (let i = 0; i < 6; i++) tone({ f: rnd(500, 1100), f2: rnd(1200, 1800), t: t + 0.05 + i * 0.07, dur: 0.04, vol: 0.03 * v, dest: d })
    return 0.7
  },
  sip(t, d, v) {
    burst({ type: 'bandpass', freq: 1500, freq2: 3200, q: 2.5, t, dur: 0.2, vol: 0.12 * v, att: 0.02, dest: d })
    tone({ f: 210, f2: 95, t: t + 0.25, dur: 0.14, vol: 0.14 * v, dest: d })
    return 0.5
  },
  fizzy(t, d, v) {
    burst({ type: 'highpass', freq: 5000, t, dur: 0.5, vol: 0.1 * v, att: 0.02, dest: d })
    tone({ f: 210, f2: 95, t: t + 0.4, dur: 0.14, vol: 0.12 * v, dest: d })
    return 0.7
  },
  creamy(t, d, v) {
    burst({ buf: bufBrown, type: 'lowpass', freq: 900, freq2: 400, q: 0.8, t, dur: 0.3, vol: 0.2 * v, att: 0.03, dest: d })
    tone({ f: 330, f2: 260, t, dur: 0.2, vol: 0.04 * v, dest: d })
    return 0.4
  },
  'seat-belt'(t, d, v) {
    burst({ type: 'bandpass', freq: 2400, q: 3, t, dur: 0.03, vol: 0.2 * v, dest: d })
    burst({ type: 'bandpass', freq: 1300, q: 3, t: t + 0.09, dur: 0.05, vol: 0.28 * v, dest: d })
    tone({ f: 180, f2: 110, t: t + 0.09, dur: 0.07, vol: 0.12 * v, dest: d })
    return 0.3
  },
  'seat-belt-open'(t, d, v) {
    burst({ type: 'bandpass', freq: 1800, q: 2.5, t, dur: 0.05, vol: 0.22 * v, dest: d })
    burst({ type: 'highpass', freq: 3000, t: t + 0.06, dur: 0.08, vol: 0.08 * v, dest: d })
    return 0.25
  },
  turbulence(t, d, v) {
    burst({ buf: bufBrown, type: 'lowpass', freq: 160, freq2: 320, q: 0.6, t, dur: 2.2, vol: 0.5 * v, att: 0.3, dest: d })
    burst({ buf: bufBrown, type: 'lowpass', freq: 220, freq2: 90, q: 0.6, t: t + 2.0, dur: 2.0, vol: 0.4 * v, att: 0.2, dest: d })
    return 4.2
  },
  'tray-down'(t, d, v) {
    burst({ type: 'bandpass', freq: 1300, q: 1.8, t, dur: 0.06, vol: 0.2 * v, dest: d })
    tone({ f: 150, f2: 80, t, dur: 0.1, vol: 0.14 * v, dest: d })
    bell(2093, t + 0.12, 0.4, 0.03 * v, d)
    return 0.6
  },
  yum(t, d, v) {
    tone({ type: 'triangle', f: 659, t, dur: 0.12, vol: 0.1 * v, dest: d })
    tone({ type: 'triangle', f: 880, t: t + 0.1, dur: 0.12, vol: 0.1 * v, dest: d })
    tone({ type: 'triangle', f: 1175, t: t + 0.2, dur: 0.3, vol: 0.1 * v, dest: d })
    return 0.6
  },
  shutter(t, d, v) {
    burst({ type: 'bandpass', freq: 3200, q: 2, t, dur: 0.03, vol: 0.25 * v, dest: d })
    burst({ type: 'bandpass', freq: 1800, q: 2, t: t + 0.07, dur: 0.05, vol: 0.22 * v, dest: d })
    return 0.2
  },
  'ui-click'(t, d, v) {
    tone({ f: 1900, f2: 1200, t, dur: 0.05, vol: 0.12 * v, dest: d })
    burst({ type: 'highpass', freq: 3000, t, dur: 0.02, vol: 0.05 * v, dest: d })
    return 0.1
  },
  'ui-open'(t, d, v) {
    tone({ f: 520, f2: 880, t, dur: 0.16, vol: 0.1 * v, dest: d })
    burst({ type: 'bandpass', freq: 800, freq2: 2600, q: 0.8, t, dur: 0.2, vol: 0.05 * v, dest: d })
    return 0.3
  },
  'ui-close'(t, d, v) {
    tone({ f: 880, f2: 480, t, dur: 0.14, vol: 0.1 * v, dest: d })
    burst({ type: 'bandpass', freq: 2200, freq2: 700, q: 0.8, t, dur: 0.16, vol: 0.04 * v, dest: d })
    return 0.25
  },
  toast(t, d, v) {
    bell(1175, t, 0.7, 0.1 * v, d)
    bell(1568, t + 0.12, 0.9, 0.08 * v, d)
    return 1.1
  },
  'kiosk-beep'(t, d, v) {
    tone({ type: 'square', f: 1480, t, dur: 0.07, vol: 0.05 * v, att: 0.002, dest: d, lp: 3500 })
    return 0.12
  },
  'kiosk-confirm'(t, d, v) {
    tone({ type: 'triangle', f: 988, t, dur: 0.12, vol: 0.1 * v, dest: d })
    tone({ type: 'triangle', f: 1319, t: t + 0.1, dur: 0.25, vol: 0.1 * v, dest: d })
    return 0.45
  },
  'kiosk-error'(t, d, v) {
    tone({ type: 'sawtooth', f: 210, t, dur: 0.14, vol: 0.08 * v, dest: d, lp: 900 })
    tone({ type: 'sawtooth', f: 180, t: t + 0.17, dur: 0.2, vol: 0.08 * v, dest: d, lp: 900 })
    return 0.45
  },
  printer(t, d, v) {
    // dot-matrix style chatter over a small motor whine
    const times = []
    for (let i = 0; i < 38; i++) times.push(i * 0.032 + rnd(0, 0.01))
    pulsedNoise(times, { t, freq: 2600, q: 1.4, vol: 0.09 * v, decay: 0.022, dest: d })
    tone({ type: 'sawtooth', f: 240, f2: 300, t, dur: 1.25, vol: 0.02 * v, att: 0.05, dest: d, lp: 700 })
    burst({ type: 'bandpass', freq: 1500, freq2: 3200, q: 1.2, t: t + 1.25, dur: 0.18, vol: 0.05 * v, dest: d }) // paper tear
    return 1.5
  },
  pickup(t, d, v) {
    tone({ f: 520, f2: 1040, t, dur: 0.12, vol: 0.09 * v, dest: d })
    burst({ type: 'bandpass', freq: 2500, q: 1.5, t, dur: 0.03, vol: 0.06 * v, dest: d })
    return 0.2
  },
  'tray-place'(t, d, v) {
    burst({ type: 'bandpass', freq: 1300, q: 1.8, t, dur: 0.06, vol: 0.2 * v, dest: d })
    burst({ type: 'bandpass', freq: 2800, q: 2, t: t + 0.03, dur: 0.04, vol: 0.1 * v, dest: d })
    tone({ f: 150, f2: 80, t, dur: 0.1, vol: 0.16 * v, dest: d })
    return 0.2
  },
  'conveyor-start'(t, d, v) {
    tone({ type: 'sawtooth', f: 45, f2: 90, t, dur: 0.9, vol: 0.06 * v, att: 0.2, dest: d, lp: 300 })
    burst({ buf: bufBrown, type: 'lowpass', freq: 250, freq2: 500, q: 0.5, t, dur: 1.0, vol: 0.25 * v, att: 0.25, dest: d })
    burst({ type: 'bandpass', freq: 900, q: 1, t, dur: 0.15, vol: 0.05 * v, dest: d }) // relay click
    return 1.2
  },
  'scanner-beep'(t, d, v) {
    tone({ type: 'square', f: 1046, t, dur: 0.12, vol: 0.05 * v, att: 0.003, dest: d, lp: 2800 })
    return 0.2
  },
  'arch-ok'(t, d, v) {
    tone({ f: 880, t, dur: 0.18, vol: 0.09 * v, dest: d })
    tone({ f: 1318, t: t + 0.14, dur: 0.3, vol: 0.09 * v, dest: d })
    return 0.5
  },
  'arch-alarm'(t, d, v) {
    for (let i = 0; i < 4; i++) tone({ type: 'square', f: i % 2 ? 700 : 1000, t: t + i * 0.16, dur: 0.15, vol: 0.06 * v, dest: d, lp: 2500, att: 0.004 })
    return 0.75
  },
  'door-open'(t, d, v) {
    burst({ type: 'bandpass', freq: 400, freq2: 1800, q: 0.6, t, dur: 0.7, vol: 0.12 * v, att: 0.15, dest: d })
    tone({ type: 'sawtooth', f: 110, f2: 140, t, dur: 0.8, vol: 0.035 * v, att: 0.1, dest: d, lp: 320 })
    burst({ type: 'lowpass', freq: 900, t: t + 0.72, dur: 0.1, vol: 0.06 * v, dest: d })
    return 1
  },
  'door-close'(t, d, v) {
    burst({ type: 'bandpass', freq: 1800, freq2: 400, q: 0.6, t, dur: 0.7, vol: 0.12 * v, att: 0.15, dest: d })
    tone({ type: 'sawtooth', f: 140, f2: 105, t, dur: 0.8, vol: 0.035 * v, att: 0.1, dest: d, lp: 320 })
    burst({ type: 'lowpass', freq: 600, t: t + 0.72, dur: 0.12, vol: 0.12 * v, dest: d })
    tone({ f: 90, f2: 55, t: t + 0.72, dur: 0.12, vol: 0.12 * v, dest: d })
    return 1
  },
  register(t, d, v) {
    pulsedNoise([0, 0.05, 0.1, 0.15, 0.2, 0.25], { t, freq: 3000, q: 2, vol: 0.07 * v, decay: 0.03, dest: d })
    bell(2637, t + 0.32, 0.9, 0.09 * v, d)
    burst({ type: 'lowpass', freq: 500, t: t + 0.34, dur: 0.1, vol: 0.12 * v, dest: d }) // drawer
    return 1.3
  },
  buy(t, d, v) {
    tone({ type: 'triangle', f: 1568, t, dur: 0.1, vol: 0.09 * v, dest: d })
    tone({ type: 'triangle', f: 2093, t: t + 0.08, dur: 0.35, vol: 0.09 * v, dest: d })
    burst({ type: 'bandpass', freq: 5000, q: 3, t: t + 0.08, dur: 0.1, vol: 0.04 * v, dest: d })
    return 0.6
  },
  stamp(t, d, v) {
    tone({ f: 110, f2: 45, t, dur: 0.14, vol: 0.3 * v, att: 0.002, dest: d })
    burst({ type: 'lowpass', freq: 700, t, dur: 0.09, vol: 0.2 * v, dest: d })
    burst({ type: 'bandpass', freq: 3500, q: 1, t: t + 0.02, dur: 0.05, vol: 0.05 * v, dest: d }) // paper
    return 0.3
  },
  chime(t, d, v) {
    // three-note ding-dong: G5 E5 C5
    ;[784, 659, 523].forEach((f, i) => {
      tone({ f, t: t + i * 0.5, dur: 1.1, vol: 0.12 * v, att: 0.01, dest: d })
      tone({ f: f * 2, t: t + i * 0.5, dur: 0.5, vol: 0.03 * v, att: 0.01, dest: d })
    })
    return 2.6
  },
  'boarding-chime'(t, d, v) {
    ;[523, 659, 784, 1047].forEach((f, i) => {
      tone({ f, t: t + i * 0.22, dur: 0.9, vol: 0.1 * v, att: 0.01, dest: d })
    })
    return 2
  },
  'suitcase-roll'(t, d, v) {
    // wheel rumble over tile with joint clicks
    burst({ buf: bufBrown, type: 'lowpass', freq: 380, q: 0.7, t, dur: 1.1, vol: 0.3 * v, att: 0.15, dest: d })
    burst({ type: 'bandpass', freq: 1500, q: 0.8, t, dur: 1.1, vol: 0.05 * v, att: 0.2, dest: d })
    pulsedNoise([0.2, 0.45, 0.7, 0.95], { t, freq: 1100, q: 1.5, vol: 0.09 * v, decay: 0.05, dest: d })
    return 1.3
  },
  'taxi-pass'(t, d, v) {
    burst({ buf: bufBrown, type: 'lowpass', freq: 500, freq2: 200, q: 0.8, t, dur: 3, vol: 0.4 * v, att: 1.3, dest: d })
    burst({ type: 'bandpass', freq: 1400, freq2: 700, q: 0.8, t, dur: 3, vol: 0.1 * v, att: 1.3, dest: d })
    tone({ type: 'sawtooth', f: 95, f2: 68, t, dur: 3, vol: 0.05 * v, att: 1.3, dest: d, lp: 260 })
    return 3.3
  },
  jingle(t, d, v) {
    const times = []
    for (let i = 0; i < 14; i++) times.push(i * 0.07 + rnd(0, 0.04))
    ;[3400, 4300, 5200].forEach((f) => {
      if (voices >= MAXV) return
      const o = ctx.createOscillator()
      o.frequency.value = f * rnd(0.97, 1.03)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      for (const dt of times) {
        if (Math.random() < 0.4) continue
        g.gain.setValueAtTime(0.0001, t + dt)
        g.gain.linearRampToValueAtTime(0.025 * v, t + dt + 0.003)
        g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.25)
      }
      o.connect(g)
      g.connect(d)
      o.start(t)
      o.stop(t + 1.4)
      track(o, [g])
    })
    return 1.5
  },
  clink(t, d, v) {
    bell(rnd(3000, 4200), t, 0.25, 0.05 * v, d)
    return 0.4
  },
}

function makePanner(pos, ref = 4, rolloff = 1.3) {
  const p = ctx.createPanner()
  p.panningModel = 'equalpower'
  p.distanceModel = 'inverse'
  p.refDistance = ref
  p.rolloffFactor = rolloff
  p.maxDistance = 250
  setPannerPos(p, pos)
  return p
}
function setPannerPos(p, pos) {
  if (p.positionX) {
    p.positionX.value = pos.x
    p.positionY.value = pos.y ?? 0
    p.positionZ.value = pos.z
  } else p.setPosition(pos.x, pos.y ?? 0, pos.z)
}

// --- Beds (zone ambience) ----------------------------------------------------------
const bed = {} // name -> { gain }
const ZONE_MIX = {
  //            wind traffic room crowd hvac mach
  outside: { wind: 1, traffic: 1, room: 0, crowd: 0, hvac: 0, mach: 0 },
  hall: { wind: 0, traffic: 0, room: 1, crowd: 1, hvac: 0.6, mach: 0 },
  upper: { wind: 0, traffic: 0, room: 0.9, crowd: 0.8, hvac: 0.7, mach: 0.3 },
  security: { wind: 0, traffic: 0, room: 0.9, crowd: 0.7, hvac: 0.6, mach: 0.8 },
  airside: { wind: 0, traffic: 0, room: 1, crowd: 0.9, hvac: 0.6, mach: 0 },
}
const BED_LEVEL = { wind: 0, traffic: 0.35, room: 0, crowd: 0, hvac: 0, mach: 0 }

function loopSrc(buf, rate = 1) {
  const s = ctx.createBufferSource()
  s.buffer = buf
  s.loop = true
  s.playbackRate.value = rate
  s.start(0, Math.random() * buf.duration)
  return s
}
function filt(type, freq, q = 0.7) {
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  return f
}
function lfo(freq, depth, target, type = 'sine') {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.value = freq
  const g = ctx.createGain()
  g.gain.value = depth
  o.connect(g)
  g.connect(target)
  o.start()
  return o
}
function newBed(name) {
  const g = ctx.createGain()
  g.gain.value = 0
  g.connect(bedBus)
  bed[name] = { gain: g }
  return g
}

// Slow-moving murmur layer: bandpassed noise whose pitch and level drift like distant talk.
function murmurLayer(dest, freq, q, level, buf = bufWhite) {
  const s = loopSrc(buf, rnd(0.9, 1.1))
  const bp = filt('bandpass', freq, q)
  const mod = ctx.createGain()
  mod.gain.value = level
  s.connect(bp)
  bp.connect(mod)
  mod.connect(dest)
  lfo(rnd(0.15, 0.4), freq * 0.25, bp.frequency)
  lfo(rnd(0.3, 0.6), level * 0.4, mod.gain)
  lfo(rnd(3.2, 5.0), level * 0.25, mod.gain) // syllable rate
}

function buildBeds() {
  // wind: gusting band-limited brown noise
  {
    const out = newBed('wind')
    const s = loopSrc(bufBrown, 1.3)
    const bp = filt('bandpass', 600, 0.5)
    const mod = ctx.createGain()
    mod.gain.value = 0.7
    s.connect(bp)
    bp.connect(mod)
    mod.connect(out)
    lfo(0.09, 0.3, mod.gain)
    lfo(0.13, 250, bp.frequency)
    const s2 = loopSrc(bufWhite)
    const hp = filt('bandpass', 2200, 0.8)
    const m2 = ctx.createGain()
    m2.gain.value = 0.05
    s2.connect(hp)
    hp.connect(m2)
    m2.connect(out)
    lfo(0.11, 0.04, m2.gain)
  }
  // distant traffic
  {
    const out = newBed('traffic')
    const s = loopSrc(bufBrown, 0.8)
    const lp = filt('lowpass', 220, 0.6)
    s.connect(lp)
    lp.connect(out)
    const s2 = loopSrc(bufBrown, 1.2)
    const bp = filt('bandpass', 700, 0.8)
    const m = ctx.createGain()
    m.gain.value = 0.25
    s2.connect(bp)
    bp.connect(m)
    m.connect(out)
    lfo(0.07, 0.15, m.gain)
  }
  // large-room tone: low rumble + soft hiss
  {
    const out = newBed('room')
    const s = loopSrc(bufBrown, 0.9)
    const lp = filt('lowpass', 170, 0.5)
    s.connect(lp)
    lp.connect(out)
    const s2 = loopSrc(bufWhite)
    const hp = filt('highpass', 4500, 0.5)
    const m = ctx.createGain()
    m.gain.value = 0.015
    s2.connect(hp)
    hp.connect(m)
    m.connect(out)
  }
  // crowd murmur: several layers at different formant-ish centres
  {
    const out = newBed('crowd')
    murmurLayer(out, 420, 1.6, 0.45)
    murmurLayer(out, 780, 1.8, 0.4)
    murmurLayer(out, 1350, 2.0, 0.25)
    murmurLayer(out, 2400, 2.2, 0.1)
  }
  // HVAC air hiss
  {
    const out = newBed('hvac')
    const s = loopSrc(bufWhite, 0.8)
    const bp = filt('bandpass', 320, 0.7)
    s.connect(bp)
    bp.connect(out)
    lfo(0.05, 80, bp.frequency)
  }
  // security machinery: hum and a faint tonal drone
  {
    const out = newBed('mach')
    ;[50, 100, 150].forEach((f, i) => {
      const o = ctx.createOscillator()
      o.frequency.value = f
      const g = ctx.createGain()
      g.gain.value = 0.05 / (i + 1)
      o.connect(g)
      g.connect(out)
      o.start()
    })
    const s = loopSrc(bufBrown, 1.1)
    const lp = filt('lowpass', 260, 0.7)
    s.connect(lp)
    lp.connect(out)
  }
}

// --- Footsteps ----------------------------------------------------------------------
function thump(t, f, vol) {
  tone({ f, f2: f * 0.45, t, dur: 0.09, vol, att: 0.002, dest: sfxBus })
}
const STEP = {
  snow(t, k) {
    thump(t, 95, 0.05) // no wind/hiss, just a soft step
  },
  tile(t, k) {
    burst({ type: 'bandpass', freq: 3200 * k, q: 2.2, t, dur: 0.035, vol: 0.2, att: 0.001, dest: sfxBus })
    burst({ type: 'lowpass', freq: 900, t, dur: 0.05, vol: 0.1, dest: sfxBus })
    thump(t, 150 * k, 0.1)
  },
  carpet(t, k) {
    burst({ type: 'lowpass', freq: 520 * k, q: 0.6, t, dur: 0.09, vol: 0.16, att: 0.01, dest: sfxBus })
    thump(t, 85 * k, 0.12)
  },
  pavement(t, k) {
    burst({ type: 'bandpass', freq: 1800 * k, q: 1, t, dur: 0.06, vol: 0.18, att: 0.002, dest: sfxBus })
    burst({ type: 'highpass', freq: 5000, t: t + 0.01, dur: 0.03, vol: 0.05, dest: sfxBus })
    thump(t, 115 * k, 0.1)
  },
  road(t, k) {
    burst({ type: 'bandpass', freq: 1400 * k, q: 0.9, t, dur: 0.07, vol: 0.16, att: 0.003, dest: sfxBus })
    burst({ type: 'highpass', freq: 4500, t: t + 0.01, dur: 0.04, vol: 0.07, dest: sfxBus })
    thump(t, 100 * k, 0.09)
  },
  metal(t, k) {
    burst({ type: 'bandpass', freq: 2500 * k, q: 2, t, dur: 0.05, vol: 0.14, att: 0.001, dest: sfxBus })
    tone({ f: 900 * k, t, dur: 0.18, vol: 0.035, att: 0.002, dest: sfxBus })
    tone({ f: 1380 * k, t, dur: 0.12, vol: 0.02, att: 0.002, dest: sfxBus })
    thump(t, 130 * k, 0.08)
  },
}
let stepPhase = 0
let stepAlt = 0

// --- Emitters -----------------------------------------------------------------------
const emitters = []

function buildEmitter(e) {
  if (!ctx || e.nodes || e.removed) return
  const vol = e.opts.volume ?? 1
  const out = ctx.createGain()
  out.gain.value = vol
  const pan = makePanner(e.pos, e.opts.ref ?? 4, e.opts.rolloff ?? 1.5)
  out.connect(pan)
  pan.connect(emitBus)
  const srcs = []
  const mk = (s) => (srcs.push(s), s)
  switch (e.kind) {
    case 'escalator': {
      const s = mk(loopSrc(bufBrown, 1.4))
      const lp = filt('lowpass', 320, 0.7)
      const hum = ctx.createGain()
      hum.gain.value = 0.35
      s.connect(lp)
      lp.connect(hum)
      hum.connect(out)
      // step clatter: noise gated by a square LFO
      const c = mk(loopSrc(bufWhite))
      const bp = filt('bandpass', 1900, 1.2)
      const gate = ctx.createGain()
      gate.gain.value = 0.03
      c.connect(bp)
      bp.connect(gate)
      gate.connect(out)
      srcs.push(lfo(5.5, 0.03, gate.gain, 'square'))
      // motor whine
      const m = ctx.createOscillator()
      m.type = 'sawtooth'
      m.frequency.value = 78
      const mg = ctx.createGain()
      mg.gain.value = 0.012
      const mlp = filt('lowpass', 300)
      m.connect(mg)
      mg.connect(mlp)
      mlp.connect(out)
      m.start()
      srcs.push(m)
      break
    }
    case 'conveyor': {
      const s = mk(loopSrc(bufBrown, 1.2))
      const lp = filt('lowpass', 420, 0.8)
      const g = ctx.createGain()
      g.gain.value = 0.35
      s.connect(lp)
      lp.connect(g)
      g.connect(out)
      srcs.push(lfo(9, 0.12, g.gain))
      const r = mk(loopSrc(bufWhite))
      const bp = filt('bandpass', 1200, 1)
      const rg = ctx.createGain()
      rg.gain.value = 0.015
      r.connect(bp)
      bp.connect(rg)
      rg.connect(out)
      srcs.push(lfo(14, 0.012, rg.gain))
      break
    }
    case 'cafe': {
      const g = ctx.createGain()
      g.gain.value = 0.5
      g.connect(out)
      murmurLayer(g, 500, 1.6, 0.4)
      murmurLayer(g, 1000, 1.8, 0.3)
      murmurLayer(g, 1900, 2, 0.12)
      e.clinkIn = rnd(2, 6)
      break
    }
    case 'doors': {
      const o = ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = 96
      const g = ctx.createGain()
      g.gain.value = 0.008
      const lp = filt('lowpass', 240)
      o.connect(g)
      g.connect(lp)
      lp.connect(out)
      o.start()
      srcs.push(o)
      const s = mk(loopSrc(bufBrown, 1))
      const lp2 = filt('lowpass', 200)
      const g2 = ctx.createGain()
      g2.gain.value = 0.1
      s.connect(lp2)
      lp2.connect(g2)
      g2.connect(out)
      break
    }
    case 'fountain': {
      const s = mk(loopSrc(bufWhite, 1))
      const bp = filt('bandpass', 3200, 0.5)
      const g = ctx.createGain()
      g.gain.value = 0.2
      s.connect(bp)
      bp.connect(g)
      g.connect(out)
      srcs.push(lfo(0.7, 0.05, g.gain), lfo(2.3, 0.04, g.gain))
      const s2 = mk(loopSrc(bufBrown, 1.5))
      const lp = filt('lowpass', 700)
      const g2 = ctx.createGain()
      g2.gain.value = 0.25
      s2.connect(lp)
      lp.connect(g2)
      g2.connect(out)
      break
    }
    default:
      break
  }
  e.nodes = { out, pan, srcs }
}

function destroyEmitter(e) {
  if (!e.nodes) return
  try {
    e.nodes.srcs.forEach((s) => s.stop?.())
    e.nodes.out.disconnect()
    e.nodes.pan.disconnect()
  } catch (_) {}
  e.nodes = null
}

// --- PA announcements ----------------------------------------------------------------
const paQueue = []
let paBusy = false
let voiceChoice = null
const PA_LINES = [
  'Passengers for Gate 1: boarding will begin shortly.',
  'Please keep your belongings with you at all times.',
  'Security lanes four to six will open soon.',
  'Welcome to the airport. Please have your passport and boarding pass ready.',
]

function pickVoice() {
  if (voiceChoice) return voiceChoice
  const list = window.speechSynthesis.getVoices?.() || []
  const en = list.filter((v) => /^en/i.test(v.lang))
  voiceChoice =
    en.find((v) => /female|zira|samantha|hazel|susan|aria|jenny|libby|google uk english female/i.test(v.name)) || en[0] || null
  return voiceChoice
}

function nextAnnouncement() {
  if (paBusy || !paQueue.length || !ctx) return
  const text = paQueue.shift()
  paBusy = true
  const done = () => {
    paBusy = false
    setTimeout(nextAnnouncement, 600)
  }
  playSfx('chime', null, { volume: 1 })
  setTimeout(() => {
    try {
      if (muted || !window.speechSynthesis) return done()
      const u = new SpeechSynthesisUtterance(text)
      const v = pickVoice()
      if (v) u.voice = v
      u.lang = v?.lang || 'en-GB'
      u.rate = 0.95
      u.pitch = 1.05
      u.volume = 0.8
      let fin = false
      const once = () => {
        if (fin) return
        fin = true
        done()
      }
      u.onend = once
      u.onerror = once
      setTimeout(once, 20000)
      window.speechSynthesis.speak(u)
    } catch (_) {
      done()
    }
  }, 2300)
}

// --- Context lifecycle ----------------------------------------------------------------
function ensureContext() {
  if (ctx) {
    if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {})
    return
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = new AC({ latencyHint: 'interactive' })
    buildGraph()
    buildBeds()
    emitters.forEach(buildEmitter)
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  } catch (_) {
    ctx = null
  }
}

export function initAudio() {
  try {
    if (gestureHooked) return
    gestureHooked = true
    const go = () => ensureContext()
    window.addEventListener('pointerdown', go, { passive: true })
    window.addEventListener('keydown', go, { passive: true })
    window.addEventListener('touchend', go, { passive: true })
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return
      try {
        if (document.hidden) {
          ctx.suspend()
          window.speechSynthesis?.cancel()
          paBusy = false
        } else ctx.resume()
      } catch (_) {}
    })
    window.speechSynthesis?.getVoices?.()
  } catch (_) {}
}

function applyMaster() {
  try {
    if (master) master.gain.setTargetAtTime(muted || breakMuted ? 0 : 0.85 * masterVol, ctx.currentTime, 0.05)
    if (muted || breakMuted) window.speechSynthesis?.cancel()
  } catch (_) {}
}
export function setMuted(m) {
  muted = !!m
  applyMaster()
}
// Ad breaks mute everything until they end.
export function setBreakMuted(m) {
  breakMuted = !!m
  applyMaster()
}
// Portal sliders, 0..100.
export function setMasterVolume(v) {
  masterVol = clamp(Number(v) / 100, 0, 1)
  applyMaster()
}
export function setMusicVolume(v) {
  musicVol = clamp(Number(v) / 100, 0, 1)
  try {
    if (bedBus) bedBus.gain.setTargetAtTime(musicVol, ctx.currentTime, 0.05)
  } catch (_) {}
}
export const isMuted = () => muted

// --- Public: sfx / emitters / announce --------------------------------------------------
export function playSfx(name, pos = null, opts = {}) {
  try {
    if (!ctx || ctx.state !== 'running' || muted || breakMuted) return
    const fn = SFX[name]
    if (!fn) return
    const t = ctx.currentTime + 0.01
    let dest = sfxBus
    let pan = null
    if (pos) {
      pan = makePanner(pos, opts.ref ?? 4, opts.rolloff ?? 1.3)
      pan.connect(sfxBus)
      dest = pan
    }
    const len = fn(t, dest, opts.volume ?? 1) || 1
    if (pan) setTimeout(() => pan.disconnect(), len * 1000 + 400)
  } catch (_) {}
}

export function addEmitter(kind, pos, opts = {}) {
  const e = { kind, pos: { x: pos.x, y: pos.y ?? 0, z: pos.z }, opts, nodes: null, removed: false, clinkIn: 0 }
  emitters.push(e)
  try {
    buildEmitter(e)
  } catch (_) {}
  return {
    remove() {
      e.removed = true
      destroyEmitter(e)
      const i = emitters.indexOf(e)
      if (i >= 0) emitters.splice(i, 1)
    },
  }
}

export function announce(text) {
  try {
    if (!text) return
    paQueue.push(String(text))
    nextAnnouncement()
  } catch (_) {}
}

// --- Per-frame update ----------------------------------------------------------------------
const timers = { car: 5, jet: 25, trolley: 6, scan: 4, pa: 50 }
const rel = { x: 0, y: 0, z: 0 }
let curZone = null
let emitterCull = 0

export function updateAudio(dt, s) {
  try {
    if (!ctx || ctx.state !== 'running' || !s) return
    const now = ctx.currentTime

    // listener
    const L = ctx.listener
    const fx = -Math.sin(s.yaw || 0)
    const fz = -Math.cos(s.yaw || 0)
    if (L.positionX) {
      L.positionX.value = s.x
      L.positionY.value = s.y
      L.positionZ.value = s.z
      L.forwardX.value = fx
      L.forwardY.value = 0
      L.forwardZ.value = fz
      L.upX.value = 0
      L.upY.value = 1
      L.upZ.value = 0
    } else {
      L.setPosition(s.x, s.y, s.z)
      L.setOrientation(fx, 0, fz, 0, 1, 0)
    }

    // beds
    const zone = ZONE_MIX[s.zone] ? s.zone : 'hall'
    if (zone !== curZone) {
      curZone = zone
      const mix = ZONE_MIX[zone]
      for (const k in bed) bed[k].gain.gain.setTargetAtTime(mix[k] * BED_LEVEL[k], now, 0.5)
    }

    const indoor = INDOOR.has(zone)

    // footsteps
    const cadence = s.grounded && !s.onEscalator ? clamp((s.speed || 0) / 3.4, 0, 4.2) : 0
    if (cadence > 0.3) {
      stepPhase += cadence * dt
      if (stepPhase >= 1) {
        stepPhase -= 1
        const fn = (s.surface === 'snow' && indoor ? STEP.tile : STEP[s.surface]) || STEP.tile
        const k = rnd(0.92, 1.08) * (stepAlt++ & 1 ? 1.04 : 0.97)
        fn(now + 0.005, k)
      }
    } else stepPhase = 0.6

    // random life
    timers.car -= dt
    timers.jet -= dt
    timers.trolley -= dt
    timers.scan -= dt
    timers.pa -= dt
    if (zone === 'outside') {
      if (timers.car <= 0) {
        timers.car = rnd(6, 14)
        const a = rnd(0, Math.PI * 2)
        const d = rnd(25, 55)
        rel.x = s.x + Math.cos(a) * d
        rel.y = 1
        rel.z = s.z + Math.sin(a) * d
        playSfx('taxi-pass', rel, { volume: rnd(0.4, 0.8), ref: 8 })
      }
      if (timers.jet <= 0) {
        timers.jet = rnd(30, 70)
        burst({ buf: bufBrown, type: 'bandpass', freq: 220, freq2: 520, q: 0.6, t: now, dur: 9, vol: 0.28, att: 4, dest: bedBus })
        burst({ type: 'bandpass', freq: 800, freq2: 1800, q: 0.5, t: now, dur: 9, vol: 0.03, att: 4, dest: bedBus })
      }
    } else if (indoor) {
      if (false && timers.trolley <= 0) {
        timers.trolley = rnd(5, 12)
        const a = rnd(0, Math.PI * 2)
        const d = rnd(10, 26)
        rel.x = s.x + Math.cos(a) * d
        rel.y = 1
        rel.z = s.z + Math.sin(a) * d
        playSfx('suitcase-roll', rel, { volume: rnd(0.4, 0.9) })
      }
      if (zone === 'security' || zone === 'upper') {
        if (false && timers.scan <= 0) {
          timers.scan = rnd(3, 8)
          const a = rnd(0, Math.PI * 2)
          const d = rnd(6, 18)
          rel.x = s.x + Math.cos(a) * d
          rel.y = 1.5
          rel.z = s.z + Math.sin(a) * d
          playSfx(Math.random() < 0.8 ? 'scanner-beep' : 'arch-ok', rel, { volume: 0.7 })
        }
      }
      if (timers.pa <= 0) {
        timers.pa = rnd(40, 90)
        announce(PA_LINES[(Math.random() * PA_LINES.length) | 0])
      }
    } else timers.pa = Math.max(timers.pa, 5)

    // emitters: tick cafe clinks; mute far ones
    emitterCull -= dt
    const cull = emitterCull <= 0
    if (cull) emitterCull = 0.5
    for (const e of emitters) {
      if (!e.nodes) continue
      const dx = e.pos.x - s.x
      const dz = e.pos.z - s.z
      const dy = e.pos.y - s.y
      const d2 = dx * dx + dy * dy + dz * dz
      const maxD = e.opts.distance ?? 70
      if (cull) e.nodes.out.gain.setTargetAtTime(indoor || d2 > maxD * maxD ? 0 : e.opts.volume ?? 1, now, 0.2)
      if (!indoor && e.kind === 'cafe' && d2 < 900) {
        e.clinkIn -= dt
        if (e.clinkIn <= 0) {
          e.clinkIn = rnd(2, 7)
          playSfx('clink', e.pos, { volume: 0.8 })
        }
      }
    }
  } catch (_) {}
}
