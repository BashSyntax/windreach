import type { Hero, Motion } from './game.ts'
import { distance, floorAt, random, type Point } from './world/land.ts'

// Each short pier faces west. The lake uses the existing water plane. Raised
// plateaus have shallow, stone-lined pools, independent of the terrain mesh.
export const piers = [
  { x: -10.6, z: 15.2, name: 'Haven Lily Pool' },
  { x: 6.5, z: -53.2, name: 'Azure Run', lake: true },
  { x: 81, z: 31, name: 'Meadow Spring' },
  { x: 232, z: -30, name: 'Frostveil Tarn' },
]
export const hearth = { x: -5, z: 12.8 }
export const veinNames = ['Iron Ore Vein', 'Glacier Quartz Vein', 'Obsidian Starlight Vein']
export const veins = [
  { x: 46, z: 30, tier: 0 },
  { x: 82, z: -31, tier: 0 },
  { x: 132, z: -32, tier: 0 },
  { x: 166, z: 31, tier: 0 },
  { x: 218, z: 31, tier: 1 },
  { x: 256, z: -31, tier: 1 },
  { x: 220, z: 77, tier: 2 },
  { x: 256, z: 139, tier: 2 },
  { x: 220, z: 185, tier: 2 },
  { x: 256, z: 247, tier: 2 },
]
export const veinName = (index: number) => veinNames[veins[index].tier]
export const recipes = [
  { fish: 'Silver Trout', meal: 'Grilled Trout', effect: '+8% Attack' },
  { fish: 'Sunscale Carp', meal: 'Spiced Carp Stew', effect: '+10% Defense & +80 Max HP' },
  { fish: 'Frostfin Salmon', meal: 'Frostfin Sashimi', effect: '+8% Crit Rate & +5% Move Speed' },
  { fish: 'Astral Koi', meal: 'Astral Feast', effect: '+12% Attack, +10% Defense & +10% XP Gain' },
]
export const firstStack = 15
export const lifeItems = [
  ...recipes.map(({ fish, meal }, tier) => ({
    name: fish,
    tier,
    type: 9,
    description: 'Cook at the Sanctuary Hearth to make ' + meal + '.',
  })),
  ...recipes.map(({ meal, effect }, tier) => ({
    name: meal,
    tier,
    type: 10,
    description: effect + ' for 10m. Replaces your active meal.',
  })),
  { name: 'Sunken Gold Pouch', tier: 2, type: 11, description: 'Open for 50 Gold.' },
  { name: 'Gold Ore', tier: 3, type: 12, description: 'Refine for 25 Gold.' },
  {
    name: 'Starlight Crystal Shard',
    tier: 2,
    type: 7,
    description: 'Three shards automatically form a Starlight Crystal.',
  },
]
export type Life = {
  fishing: number
  mining: number
  catches: number
  strikes: number
  stacks: number[]
  serial: number
  xpCarry: number
}
export function lifeSave(data?: Life): Life {
  const count = (v = 0) => (Number.isSafeInteger(v) && v > 0 ? v : 0)
  const level = (v?: number) => Math.max(1, Math.min(20, count(v)))
  return {
    fishing: level(data?.fishing),
    mining: level(data?.mining),
    catches: count(data?.catches),
    strikes: count(data?.strikes),
    serial: count(data?.serial),
    xpCarry: count(data?.xpCarry) % 10,
    stacks: lifeItems.map((_, i) => count(data?.stacks?.[i])),
  }
}

export const reelTime = 2.4,
  mineTime = 1.8
export type Fishing = {
  kind: 'fish'
  index: number
  time: number
  wait: number
  center: number
  width: number
}
export type Activity = Fishing | { kind: 'mine'; index: number; time: number }
export type Meal = { index: number; remaining: number }
export type LifeRuntime = {
  activity?: Activity
  meal?: Meal
  depleted?: Record<number, number>
}
export function mealStats(i: number) {
  return {
    attack: i === 0 ? 1.08 : i === 3 ? 1.12 : 1,
    defense: i === 1 || i === 3 ? 1.1 : 1,
    health: i === 1 ? 80 : 0,
    crit: i === 2 ? 8 : 0,
    move: i === 2 ? 1.05 : 1,
  }
}
export function mealXP(p: Hero, xp: number) {
  if (p.meal?.index !== 3 || !p.life) return xp
  const sum = xp + p.life.xpCarry
  p.life.xpCarry = sum % 10
  return xp + Math.floor(sum / 10)
}

export const marker = (a: Fishing) => Math.max(0, Math.min(1, (a.time - a.wait) / reelTime))
export const sweetWidth = (level: number) => 0.19 + (level - 1) * 0.005
export const bonusChance = (level: number) => 0.17 + (level - 1) * 0.008
export const fishingTargets = piers.map(({ x, z }) => ({ x: x - 4.4, z }))
function peaceful(p: Hero) {
  return (
    !p.downed &&
    !p.room &&
    !p.flying &&
    p.riding < 0 &&
    !p.castTime &&
    !p.recovery &&
    !p.travelCombat &&
    !p.dash &&
    !p.crouch &&
    !p.leap
  )
}
function near(p: Hero, site: Point, range: number) {
  return (
    Math.abs(p.x - site.x) <= range &&
    distance(p, site) <= range &&
    Math.abs(p.y - floorAt(site.x, site.z)) < 1
  )
}
export function nearbySite(p: Hero) {
  if (!peaceful(p)) return
  if (near(p, hearth, 3)) return { kind: 'cook' as const, index: 0 }
  const pier = piers.findIndex((s) => near(p, s, 2.35) && p.x > s.x - 1.3)
  if (pier >= 0) return { kind: 'fish' as const, index: pier }
  const vein = veins.findIndex((s, i) => !p.depleted?.[i] && near(p, s, 3))
  if (vein >= 0) return { kind: 'mine' as const, index: vein }
}

// Both prediction and authoritative replay draw the same sequence. The client
// sends only the action, never the timer, result, level or a loot roll.
function rolls(p: Hero, serial: number) {
  let seed = serial
  for (const c of p.name) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619)
  return random(seed)
}
function advance(life: Life, skill: 'fishing' | 'mining') {
  const count = skill === 'fishing' ? 'catches' : 'strikes'
  if (life[skill] < 20 && ++life[count] >= 3 + life[skill]) {
    life[count] = 0
    return ' · ' + (skill === 'fishing' ? 'Fishing' : 'Mining') + ' Lv ' + ++life[skill]
  }
  return ''
}
function valid(p: Hero, a: Activity, m?: Motion) {
  if (m?.x || m?.z || m?.lift || m?.manual) return false
  const site = nearbySite(p)
  return site?.kind === a.kind && site.index === a.index
}
function reel(p: Hero, m?: Motion) {
  const a = p.activity
  if (a?.kind !== 'fish') return
  delete p.activity
  if (!valid(p, a, m)) return
  if (a.time < a.wait) return 'Too soon · Wait for a bite'
  if (Math.abs(marker(a) - a.center) > a.width / 2) return 'Missed · The fish slipped away'
  const life = p.life!,
    r = rolls(p, ++life.serial)
  const roll = r(),
    fish = roll < 0.52 ? 0 : roll < 0.81 ? 1 : roll < 0.96 ? 2 : 3
  life.stacks[fish]++
  const extra = r() < 0.09
  if (extra) life.stacks[8]++
  return 'Caught ' + recipes[fish].fish + (extra ? ' · Sunken Gold Pouch' : '') + advance(life, 'fishing')
}
function mine(p: Hero, index: number) {
  const life = p.life!,
    g = p.growth,
    tier = veins[index].tier
  const extra = rolls(p, ++life.serial)() < bonusChance(life.mining)
  ;(p.depleted ??= {})[index] = 45
  let result: string
  if (!tier) {
    g.iron += 2
    if (extra) g.stones++
    result = '+2 Refined Iron' + (extra ? ' · +1 Enhancement Stone' : '')
  } else if (tier === 1) {
    g.stones += 2
    life.stacks[10] += extra ? 2 : 1
    result = '+2 Enhancement Stones · +' + (extra ? 2 : 1) + ' Starlight Crystal Shard' + (extra ? 's' : '')
    if (life.stacks[10] >= 3) {
      life.stacks[10] -= 3
      g.stars++
      result += ' · +1 Starlight Crystal'
    }
  } else {
    g.stars++
    g.stones += 4
    if (extra) life.stacks[9]++
    result = '+1 Starlight Crystal · +4 Enhancement Stones' + (extra ? ' · Gold Ore' : '')
  }
  return result + advance(life, 'mining')
}

export function lifeAction(p: Hero, command: string, motion?: Motion) {
  if (command === 'cancel') {
    delete p.activity
    return
  }
  if (command === 'reel') return reel(p, motion)
  if (p.activity || p.downed) return
  if (command === 'fish' || command === 'mine') {
    const site = nearbySite(p)
    if (!site || site.kind !== command || Math.abs(p.vy) > 0.1) return
    const life = (p.life ??= lifeSave())
    const target = command === 'fish' ? fishingTargets[site.index] : veins[site.index]
    p.yaw = Math.atan2(target.x - p.x, p.z - target.z)
    p.speed = p.vx = p.vz = 0
    const r = rolls(p, ++life.serial)
    p.activity =
      command === 'fish'
        ? {
            ...site,
            kind: command,
            time: 0,
            wait: 1.8 + 1.4 * r(),
            center: 0.33 + 0.44 * r(),
            width: sweetWidth(life.fishing),
          }
        : { ...site, kind: command, time: 0 }
    return
  }
  const match = /^(cook:[0-3]|use:[4-9])$/.exec(command)
  if (!match || !p.life) return
  const i = Number(command.at(-1)),
    life = p.life
  if (!life.stacks[i]) return 'No ' + lifeItems[i].name + ' left'
  if (p.growth.stackLocks?.includes(firstStack + i)) return 'Unlock this stack first'
  if (i < 4 && nearbySite(p)?.kind !== 'cook') return 'Visit the Sanctuary Hearth'
  life.stacks[i]--
  life.serial++
  if (i < 4) {
    life.stacks[i + 4]++
    return 'Cooked ' + recipes[i].meal
  }
  if (i >= 8) {
    const gold = i === 8 ? 50 : 25
    p.gold += gold
    return '+' + gold + ' Gold'
  }
  p.meal = { index: i - 4, remaining: 600 }
  return recipes[i - 4].meal + ' · ' + recipes[i - 4].effect + ' for 10m'
}
export function tickLifeTimers(p: Hero, dt: number) {
  if (p.meal && (p.meal.remaining -= dt) <= 1e-8) delete p.meal
  if (p.depleted) {
    let live = false
    for (const key in p.depleted) {
      if ((p.depleted[key] -= dt) <= 1e-8) delete p.depleted[key]
      else live = true
    }
    if (!live) delete p.depleted
  }
}
export function tickLife(p: Hero, dt: number, motion?: Motion) {
  const a = p.activity
  if (!a) return
  if (!valid(p, a, motion)) {
    delete p.activity
    return
  }
  a.time += dt
  if (a.kind === 'mine' && a.time >= mineTime - 1e-8) {
    delete p.activity
    return mine(p, a.index)
  }
  if (a.kind === 'fish' && marker(a) >= 1) {
    delete p.activity
    return 'Missed · The fish got away'
  }
}
