import type { Hero } from './game.ts'
import { distance, floorAt, zone } from './world/land.ts'
import { levels } from './world/gates.ts'

// IDs are save keys. Resolve display names and floor heights from the same
// geography used for biome audio, collision and the map.
function stone(id: string, x: number, z: number, fee: number, dx = 0, dz = 3) {
  const name = zone(x, z)
  return {
    id,
    x,
    z,
    name,
    fee,
    level: levels[name] ?? '1+',
    pad: { x: x + dx, z: z + dz, y: floorAt(x + dx, z + dz) },
  }
}
export const stones = [
  stone('haven', -6, 5, 0),
  stone('vale', -42, 6, 10),
  stone('meadow', 40, -6, 10),
  stone('ironwood', 123, 27, 15),
  stone('titan', -62, 16, 20),
  stone('keep', 31, -80, 10),
  stone('amber', -54, -70, 10),
  stone('east', 86, 59, 15),
  stone('ruins', -175, -131, 15),
  stone('watch', 1.875, -151.875, 15, 0, -2.5),
  stone('peaks', -169, 54, 20, 3, 0),
  stone('azure', -10, -68, 10, 3, 0),
  stone('frost', 208, 4, 15),
  stone('ember', 208, 102, 20),
  stone('astral', 208, 209, 25),
]
export type Stone = (typeof stones)[number]
export function attuned(h: Hero, s: Stone) {
  return s.id === 'haven' || !!h.growth.unlockedWaystones?.includes(s.id)
}
export function discover(h: Hero) {
  if (h.room || h.downed) return
  const ids = (h.growth.unlockedWaystones ??= ['haven'])
  for (const s of stones)
    if (Math.abs(h.x - s.x) <= 17 && distance(h, s) <= 17 && !ids.includes(s.id)) {
      ids.push(s.id)
      return s
    }
}
export function denied(h: Hero, s: Stone, duel = false) {
  if (h.room) return 'Leave Dungeon or Raid'
  if (duel) return 'Duel in progress'
  if (h.downed || h.castTime > 0 || h.recovery > 0 || (h.travelCombat ?? 0) > 0) return 'Leave combat first'
  if (!attuned(h, s)) return 'Undiscovered'
  if (distance(h, s) <= 5) return 'Already here'
  if (h.growth.travelWait) return 'Cooldown · ' + Math.ceil(h.growth.travelWait) + 's'
  return h.gold < s.fee ? 'Insufficient Gold' : ''
}
