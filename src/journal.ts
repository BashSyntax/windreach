import type { Profile, Hero } from './game.ts'
import { regions, species, regionAt, frontierPacks } from './world/frontier.ts'

import { piers, hearth } from './lifeSkills.ts'
import { claimed, completeOnce, storyId } from './questState.ts'
export const periods = ['Daily', 'Weekly', 'Monthly'] as const
export type Period = (typeof periods)[number]
type Counter =
  'fish' | 'cook' | 'kills' | 'gold' | 'elites' | 'pickup' | 'gather' | 'daily' | 'weekly' | 'archon'
type Cycle = { key: string; counts: Partial<Record<Counter, number>>; claimed: number[]; level: number }
export type Journal = Record<Period, Cycle> & { stage: number; count: number; accepted: boolean }
const day = 86400000
export function calendar(now: number) {
  const midnight = Math.floor(now / day) * day
  const d = new Date(midnight)
  const monday = midnight - ((d.getUTCDay() + 6) % 7) * day
  const year = new Date(monday + 3 * day).getUTCFullYear()
  const week = 1 + Math.floor((monday + 3 * day - Date.UTC(year, 0, 1)) / (7 * day))
  return {
    Daily: { key: d.toISOString().slice(0, 10), end: midnight + day },
    Weekly: { key: year + '-W' + String(week).padStart(2, '0'), end: monday + 7 * day },
    Monthly: {
      key: d.toISOString().slice(0, 7),
      end: Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1),
    },
  }
}
let cachedDay = -1,
  cycles: ReturnType<typeof calendar>
export function reconcileJournal(p: Profile, now = Date.now()) {
  const today = Math.floor(now / day)
  if (cachedDay !== today) {
    cycles = calendar(now)
    cachedDay = today
  }
  const j = (p.journal ??= { stage: 0, count: 0, accepted: false } as Journal)
  for (const period of periods) {
    const key = cycles[period].key
    if (!j[period] || j[period].key < key) j[period] = { key, level: p.level, counts: {}, claimed: [] }
  }
  return j
}
type Task = [string, Counter, number]
export function tasks(period: Period, level: number): Task[] {
  const scale = Math.min(6, Math.floor(level / 5))
  switch (period) {
    case 'Daily':
      return [
        ['Thin the packs', 'kills', 4 + scale],
        ['Salvage run', 'pickup', 3 + scale],
        ['Crystal survey', 'gather', 1 + Math.floor(scale / 3)],
        ['Coin purse', 'gold', 25 + scale * 10],
        ['Lily Pool Angler', 'fish', 3],
        ['Hearthkeeper', 'cook', 2],
      ]
    case 'Weekly':
      return [
        ['Frontier sweep', 'kills', 40 + scale * 5],
        ['Elite hunter', 'elites', 2],
        ['Caravan fund', 'gold', 300 + scale * 50],
        ['Dedicated Adventurer I', 'daily', 5],
        ['Dedicated Adventurer II', 'daily', 12],
      ]
    case 'Monthly':
      return [
        ['Defender of Haven', 'kills', 200 + scale * 20],
        ['Break the siege', 'elites', 10],
        ['Realm Veteran', 'weekly', 4],
        ['Grand Conqueror', 'weekly', 8],
      ]
  }
}
export function ready(c: Cycle, period: Period, i: number) {
  const t = tasks(period, c.level)[i]
  return (
    !!t &&
    !c.claimed.includes(i) &&
    (c.counts[t[1]] ?? 0) >= t[2] &&
    (period !== 'Monthly' || i !== 3 || !!c.counts.archon)
  )
}
export function record(p: Profile, key: Counter, n = 1, now = Date.now()) {
  if (n <= 0) return
  const j = reconcileJournal(p, now)
  for (const k of periods) {
    const cycle = j[k]
    if (cycle.key !== cycles[k].key) continue
    // Counters are shared by milestones. Keep counting only while a consumer is open.
    if (
      !tasks(k, cycle.level).some(
        ([, event], i) =>
          !cycle.claimed.includes(i) && (event === key || (key === 'archon' && k === 'Monthly' && i === 3)),
      )
    )
      continue
    const c = cycle.counts
    c[key] = (c[key] ?? 0) + n
  }
}
export function payout(period: Period, lv: number) {
  const rate = { Daily: 1, Weekly: 5, Monthly: 15 }[period]
  return { xp: rate * (30 + lv * 5), gold: rate * (10 + lv * 2) }
}
export function claim(p: Profile, id: string, now = Date.now()) {
  const j = reconcileJournal(p, now)
  for (const k of periods) {
    const c = j[k]
    if (c.key !== cycles[k].key) continue
    const index = tasks(k, c.level).findIndex((_, i) => id === k + ':' + c.key + ':' + i)
    if (!ready(c, k, index)) continue
    c.claimed.push(index)
    if (k === 'Daily') record(p, 'daily', 1, now)
    if (k === 'Weekly') record(p, 'weekly', 1, now)
    return payout(k, c.level)
  }
}
const chapters: [string, number, number, number][] = [
  ['Beyond the last pine', 10, 0, 1],
  ['Tracks in the snow', 11, 11, 6],
  ['Icebound sentries', 13, 15, 4],
  ['Silence the avalanche', 16, 16, 1],
  ['Through the ash veil', 17, 0, 1],
  ['Ambush on the basalt road', 18, 18, 6],
  ['Heart of the caldera', 21, 22, 4],
  ['Quench the furnace', 24, 24, 1],
  ['Stairway to twilight', 25, 0, 1],
  ['The waking stones', 26, 26, 6],
  ['Wings over the abyss', 28, 28, 5],
  ['The last constellation', 30, 30, 1],
]
const dispatches = [
  'Our courier vanished east of Ironwood. Find the crossing between the frozen pines.',
  'Claw marks surround the courier’s empty sled. Clear the pack from the road.',
  'The sled carried a sealed ember. Break the golems guarding its trail.',
  'The Matriarch swallowed the ember. Recover it before the pass freezes shut.',
  'The ember points south. Follow the road to the next pair of beacons.',
  'Ash stalkers circle the supply train. Give the drivers a clear path.',
  'The behemoths feed the furnace. Cut off the Warden’s fuel.',
  'The Warden holds a key of black glass. Bring it out of the caldera.',
  'The key hums near the floating stones. Reach the crossroads beneath the spire.',
  'Each sentinel anchors the Archon’s shield. Break the circle.',
  'The drakes guard the last approach. Drive them from the plateau.',
  'The star gate is open. Defeat the Archon and seal it with the ember.',
]
const packs = frontierPacks()
export type ObjectiveTarget = {
  zoneId: string
  x: number
  z: number
  targetType: 'npc' | 'monster' | 'elite' | 'zone' | 'gather'
  npcId?: number
  speciesId?: number
}
function objectiveTarget(region: (typeof regions)[number], level: number): ObjectiveTarget {
  const { x, z } = packs.find((p) => p.level === level) ?? region
  return {
    zoneId: region.name,
    x,
    z,
    targetType: level ? (species[level]?.elite ? 'elite' : 'monster') : 'zone',
    speciesId: level || undefined,
  }
}
export function recurringTarget(j: Journal, k: Period, i: number): ObjectiveTarget {
  const event = tasks(k, j[k].level)[i][1]
  if (k === 'Monthly' && i === 3 && !j.Monthly.counts.archon) return objectiveTarget(regions[2], 30)
  if (event === 'fish' || event === 'cook')
    return {
      zoneId: event === 'fish' ? 'Haven Lily Pool' : 'Sanctuary Hearth',
      ...(event === 'fish' ? piers[0] : hearth),
      targetType: 'zone',
    }
  if (event === 'elites') return objectiveTarget(regions[0], 16)
  if (event === 'gather') return { zoneId: 'Verdant Meadow', x: 60, z: 37, targetType: 'gather' }
  if (event === 'daily' || event === 'weekly') {
    const sub = event === 'daily' ? 'Daily' : 'Weekly'
    const next = tasks(sub, j[sub].level).findIndex((_, n) => !j[sub].claimed.includes(n))
    if (next >= 0 && !ready(j[sub], sub, next)) return recurringTarget(j, sub, next)
    return { zoneId: 'Sanctuary Haven', x: 0, z: -14, targetType: 'npc', npcId: 0 }
  }
  return { zoneId: 'Verdant Meadow', x: 52, z: -15, targetType: 'monster', speciesId: 1 }
}
export const stories = chapters.map(([name, level, target, total], i) => {
  const region = regions[Math.floor(i / 4)]
  const task = target ? 'Defeat ' + species[target]!.name : 'Scout the crossroads in ' + region.name
  const next = chapters[i + 1]?.[1] ?? 31
  return {
    dispatch: dispatches[i],
    objectiveTarget: objectiveTarget(region, target),
    name,
    task,
    region,
    level,
    target,
    total,
    xp: 50 * (next - level) * (next + level - 1),
    gold: level * 12,
    stars: Math.ceil(level / 10),
  }
})
export function creditStory(h: Hero, level: number) {
  const j = h.journal
  if (!j?.accepted || h.room || claimed(h, storyId(j.stage))) return
  const s = stories[j.stage]
  if (!s || level !== s.target || h.level < s.level || regionAt(h.x, h.z) !== s.region) return
  if (!level && Math.hypot(h.x - s.region.x, h.z - s.region.z) > 9) return
  j.count = Math.min(j.count + 1, s.total)
}
export function report(p: Profile, id: string) {
  const j = reconcileJournal(p),
    s = stories[j.stage]
  if (!s || p.level < s.level || claimed(p, storyId(j.stage))) return
  if (!j.accepted && id === 'accept:' + j.stage) {
    j.accepted = true
    return
  }
  if ((!j.accepted && !s.target) || id !== 'report:' + j.stage || j.count < s.total) return
  completeOnce(p, storyId(j.stage))
  j.stage++
  j.count = 0
  j.accepted = false
  p.growth.stars += s.stars
  return s
}
