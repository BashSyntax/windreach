import type { Hero, Realm } from './game.ts'
import type { Hazard } from './encounters.ts'
import { addGear, derived, rarity, slots } from './progression.ts'
import type { Point } from './world/land.ts'

// Keep the vault prefix for the existing private dungeon snapshot and peer channel.
export const spirePrefix = 'vaultSpire'
export const spireRadius = 18
export const floorSeconds = 90
export type TowerRecord = {
  highestTowerFloor?: number
  claimedMilestoneFloors?: number[]
}

export function towerRecord(data: TowerRecord) {
  const best = data.highestTowerFloor ?? 0
  const highestTowerFloor = Number.isSafeInteger(best) && best > 0 ? best : 0
  const claims = Array.isArray(data.claimedMilestoneFloors) ? data.claimedMilestoneFloors : []
  return {
    highestTowerFloor,
    claimedMilestoneFloors: [
      ...new Set(
        claims.filter((n) => Number.isSafeInteger(n) && n > 0 && n <= highestTowerFloor && n % 5 === 0),
      ),
    ].sort((a, b) => a - b),
  }
}
export function checkpointAllowed(h: TowerRecord, floor: number) {
  return (
    floor === 1 ||
    (Number.isSafeInteger(floor) && floor > 0 && floor % 5 === 0 && floor <= (h.highestTowerFloor ?? 0))
  )
}
export function towerBlocked(h: Hero, duel = false) {
  return duel
    ? 'Finish your duel first'
    : h.downed || h.hp <= 0
      ? 'Revive first'
      : h.recovery > 0 || (h.travelCombat ?? 0) > 0
        ? 'Leave combat first'
        : ''
}

export function boundSpire(p: Point, center: number, radius = spireRadius) {
  const dx = p.x - center
  const d = Math.hypot(dx, p.z)
  if (d > radius) {
    p.x = center + (dx * radius) / d
    p.z *= radius / d
  }
}

type Loot = { gold: number; xp: number; stones: number; gear: number }
export type Spire = {
  floor: number
  wave: number
  status: 'combat' | 'rest' | 'cleared' | 'defeat' | 'timeout'
  rest: number
  total: Loot
  prize?: Loot & { item?: string; first: boolean }
  charge?: { left: number; yaw: number }
}
export function newSpire(floor: number): Spire {
  return { floor, wave: 1, status: 'combat', rest: 0, total: { gold: 0, xp: 0, stones: 0, gear: 0 } }
}
const biomes = [
  ['Mistwood', 'Stalker', 4, 'Thornwarden'],
  ['Ironpeak', 'Golem', 6, 'Brassbreaker'],
  ['Frostfall', 'Wolf', 3, 'Rimeheart'],
  ['Ashen', 'Direwolf', 5, 'Cindermaw'],
  ['Starfall', 'Sentinel', 6, 'Void Monarch'],
] as const
export function spireFloor(n: number) {
  const [biome, mob, level, guardian] = biomes[Math.floor((n - 1) / 5) % biomes.length]
  const boss = n % 5 === 0
  const waves = boss || n === 1 ? 1 : 2
  const budget = 3360 + n * 155 + n * n * 5
  return {
    boss,
    waves,
    biome,
    mob,
    level,
    guardian,
    hp: Math.round(boss ? budget * 1.26 : budget / (waves * (waves === 1 ? 4 : 3))),
    damage: boss ? 46 + n * 4 : 8 + n * 0.68,
    gold: (50 + n * 8) * (boss ? 2 : 1),
    xp: (70 + n * 10) * (boss ? 2 : 1),
    stones: 1 + Math.floor(n / 5) + (boss ? 3 : 0),
  }
}

const attacks = [
  { kind: 'Ember Breath', r: 18, angle: 1.6, duration: 1.7 },
  { kind: 'Radial Slam', r: 8, angle: 0, duration: 1.5 },
  { kind: 'Sky Charge', r: 17, angle: 0, duration: 1.35, halfWidth: 2.7 },
]
export function spireWarning(owner: Point & { id: string; yaw: number }, index: number): Hazard {
  const attack = attacks[index % attacks.length]
  return {
    ...attack,
    owner: owner.id,
    x: owner.x,
    z: owner.z,
    yaw: owner.yaw,
    ring: false,
    left: attack.duration,
  }
}

export function climb(realm: Realm, h: Hero, s: Spire, spawn: Point) {
  const next = s.status === 'cleared'
  if (!next && s.status !== 'defeat' && s.status !== 'timeout') return
  const { hp, mp, room } = h
  realm.resetHero(h, spawn)
  h.room = room
  h.stage = 1
  if (next) {
    const max = derived(h)
    h.hp = Math.min(max.hp, hp + max.hp * 0.35)
    h.mp = Math.min(max.mana, mp + max.mana * 0.35)
    s.floor++
  }
  s.wave = 1
  s.rest = next ? 2 : 0
  s.status = next ? 'rest' : 'combat'
  delete s.prize
  delete s.charge
}

// Cumulative drop thresholds. First victories guarantee at least Rare.
export function spireGearTier(boss: boolean, first: boolean, roll: number) {
  if (roll < (boss ? 0.1 : 0.005)) return 4
  if (roll < (boss ? 0.45 : 0.035)) return 3
  return roll < (boss ? 0.85 : 0.15) || first ? 2 : 0
}

export function openChest(realm: Realm, h: Hero, s: Spire) {
  // Only the authoritative simulation rolls the chest, once at the clear transition.
  if (realm.predicting || s.prize || s.status !== 'cleared') return
  const f = spireFloor(s.floor)
  const first = f.boss && !h.claimedMilestoneFloors?.includes(s.floor)
  h.highestTowerFloor = Math.max(h.highestTowerFloor ?? 0, s.floor)
  if (first) h.claimedMilestoneFloors = [...(h.claimedMilestoneFloors ?? []), s.floor]
  const stones = f.stones + (first ? 5 : 0)
  h.growth.stones += stones
  const { xp, gold } = realm.award(h, f.xp, f.gold)
  const tier = spireGearTier(f.boss, first, Math.random())
  let item: string | undefined
  if (tier) {
    const slot = Math.floor(Math.random() * 3)
    addGear(h, slot, h.level, tier)
    item = rarity[tier] + ' ' + h.role + ' ' + slots[slot]
  }
  s.prize = { xp, gold, stones, gear: Number(!!tier), item, first }
  s.total.gold += gold
  s.total.xp += xp
  s.total.stones += stones
  s.total.gear += s.prize.gear
}
