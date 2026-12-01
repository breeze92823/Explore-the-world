// Movement buffs (food, drinks, massage, gear) read by player.js every step. One timed buff per kind;
// a new one of the same kind refreshes the timer. `env` is set by progress.js (snowy-city warm perk).
import { BUFFS } from './progressData.js'

const active = new Map() // kind -> seconds left
export const buffEnv = { warm: false } // true while the warm perk applies (snowy city + scarf/hat/gloves)

export function addBuff(kind, secs) {
  if (!BUFFS[kind]) return
  active.set(kind, Math.max(active.get(kind) || 0, secs ?? BUFFS[kind].secs))
}
export function tickBuffs(dt) {
  for (const [k, t] of active) {
    if (t - dt <= 0) active.delete(k)
    else active.set(k, t - dt)
  }
}
export function clearBuffs() {
  active.clear()
}
export const buffList = () => [...active].map(([kind, left]) => ({ kind, left, ...BUFFS[kind] }))

const mul = (k) => (active.has(k) ? BUFFS[k].mul : 1)
// Walk speed factor (sprint gets `turbo` on top).
export function speedMul(sprinting) {
  let m = Math.max(mul('speed'), mul('fed'), mul('relaxed'))
  if (buffEnv.warm) m *= 1.15
  if (sprinting) m *= mul('turbo')
  return m
}
export const jumpMul = () => Math.max(mul('jump'), mul('fed'))
