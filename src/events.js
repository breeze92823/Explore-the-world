// A tiny game-event bus, so systems deep in the game (in-flight meals, seat screen, photo mode, city
// activities) can report what the player did without being wired to progress.js. Listeners never throw.
const listeners = new Set()

export function onGameEvent(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
// kind: 'flight' | 'food' | 'purchase' | 'belt' | 'meal' | 'arcade' | 'photo' | 'globe' | 'early' | 'massage'
//       | 'city-shop' | 'tour' | 'buddy' | 'dotw' ... data: optional { n, key, ... }
export function gameEvent(kind, data = {}) {
  for (const fn of listeners) {
    try {
      fn(kind, data)
    } catch (err) {
      console.warn('[events]', kind, err)
    }
  }
}
