import type { Profile } from './game.ts'
import type { Gear } from './progression.ts'

export type QuestReward = {
  id: string
  name: string
  xp: number
  gold: number
  levelUp: boolean
  stacks: { id: number; qty: number }[]
  gear: Gear[]
  mounts: number[]
  unlock?: string
}

// Negative IDs follow the inventory stack order. Capture only the grant itself:
// a monster's drop, auto-pickup and the next quest can all occur in the same tick.
function stacks(p: Profile) {
  return [
    p.potions,
    p.greater,
    p.growth.stones,
    p.growth.iron,
    p.growth.stars,
    p.crystals,
    p.boxes,
    ...p.seals,
    p.shards,
    p.dragonShards,
    p.cores,
    p.orbs,
  ]
}

export function beginReward(p: Profile) {
  const before = stacks(p),
    { level, gold } = p,
    gearCount = p.growth.gear.length,
    pendingCount = p.growth.pending.length,
    owned = new Set(p.mounts)
  return (id: string, name: string, xp: number, unlock?: string): QuestReward => ({
    id,
    name,
    xp,
    gold: p.gold - gold,
    levelUp: p.level > level,
    unlock,
    stacks: stacks(p).flatMap((n, i) => (n > before[i] ? [{ id: -i - 1, qty: n - before[i] }] : [])),
    gear: [...p.growth.gear.slice(gearCount), ...p.growth.pending.slice(pendingCount)].map((g) => ({
      ...g,
    })),
    mounts: p.mounts.filter((i) => !owned.has(i)),
  })
}
