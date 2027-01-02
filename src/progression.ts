import { jobFor } from './advancement.ts'
import { collectAppearance } from './cosmetics.ts'
import { firstStack, lifeItems, mealStats, type LifeRuntime } from './lifeSkills.ts'
import { pets, type Drop } from './pets.ts'
import type { Profile, Hero } from './game.ts'
import { activeSet, armorNames, classRestriction, exclusive, gearSet } from './equipment.ts'
import type { Role } from './classes.ts'
import { has, frenzied, moveFactor, resetTalents, selectTalent } from './talents.ts'
import { distance, town } from './world/land.ts'
export const attributes = ['STR', 'AGI', 'INT', 'VIT']
export const slots = ['Weapon', 'Armor', 'Helm', 'Cloak', 'Relic', 'Boots']
export const rarity = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary']
export const active = [1, 2, 3, 4, 7]
export const capacity = 40
export const expansionPrices = [500, 1000, 1800, 3000, 4500, 6500, 9000, 12000, 16000, 21000, 27000, 35000]
export const expansionPrice = (slots: number): number | undefined => expansionPrices[(slots - capacity) / 5]
export const passives = {
  Warrior: ['Greatsword Mastery', 'Iron Body', 'Lethal Precision', 'Blood Oath'],
  Archer: ['Bow Mastery', 'Ranger Grit', 'Hawk Instinct', 'Windrunner'],
  Mage: ['Arcane Mastery', 'Astral Body', 'Celestial Precision', 'Spellweaver'],
  Assassin: ['Dual-Blade Mastery', 'Shadow Grit', 'Keen Instinct', 'Night Execution'],
}
export const weapons = {
  Warrior: 'Greatsword',
  Archer: 'Longbow',
  Mage: 'Crystal Staff',
  Assassin: 'Twin Daggers',
}
export type Gear = {
  id: number
  slot: number
  level: number
  tier: number
  plus: number
  worn: boolean
  locked?: boolean
  job?: Role
}
export const itemName = (g: Gear, role: Role) => {
  const job = g.job ?? role
  const set = gearSet(g, role)
  const kind =
    g.slot === 0
      ? weapons[job]
      : g.slot === 1
        ? set
          ? armorNames[job].split(' ')[1]
          : armorNames[job]
        : slots[g.slot]
  return (set?.name ?? ['Haven', 'Meadow', 'Ironwood', 'Astral', 'Sunforged'][g.tier]) + ' ' + kind
}
export const initialGrowth = (legacy = false) => ({
  legacy,
  stackLocks: [] as number[],
  stats: [0, 0, 0, 0],
  ranks: [...Array<number>(5).fill(legacy ? 1 : 0), 0, 0, 0, 0],
  allowed: [...active],
  gear: [{ id: 1, slot: 0, level: 1, tier: 0, plus: 0, worn: true }] as Gear[],
  serial: 1,
  stones: 0,
  iron: 0,
  stars: 0,
  smithGift: 0,
  pending: [] as Gear[],
  supplies: [0, 0, 0],
})
// The SQL starter snapshot predates Waystones. Keep its wire format valid.
export type Growth = ReturnType<typeof initialGrowth> & {
  unlockedWaystones?: string[]
  travelWait?: number
}
export const points = (p: Profile) => (p.level - 1) * 5 - p.growth.stats.reduce((a, b) => a + b, 0)
// The last worn entry in inventory order wins, matching migration 008.
export function sanitizeEquipment(p: Profile) {
  const g = p.growth
  let seen = 0
  for (let i = g.gear.length - 1; i >= 0; i--) {
    const item = g.gear[i]
    if (exclusive(item.slot, item.tier)) item.job ??= p.role
    if (!item.worn) continue
    if (!compatible(p, item)) {
      item.worn = false
      continue
    }
    const bit = 1 << item.slot
    if (seen & bit) item.worn = false
    seen |= bit
  }
  for (const item of g.pending) {
    if (exclusive(item.slot, item.tier)) item.job ??= p.role
    item.worn = false
  }
}
export function addGear(p: Profile, slot: number, level: number, tier: number, wear = false) {
  const g = p.growth
  const item: Gear = {
    id: ++g.serial,
    job: exclusive(slot, tier) ? p.role : undefined,
    slot,
    level,
    tier,
    plus: 0,
    worn: wear && g.gear.length < p.bagCapacity && !g.gear.some((v) => v.slot === slot && v.worn),
  }
  if (g.gear.length < p.bagCapacity) g.gear.push(item)
  else g.pending.push(item)
  collectAppearance(p, item)
  return item
}
export function restoreGrowth(p: Profile, old?: Growth) {
  if (old) {
    p.growth = structuredClone(old)
    p.growth.unlockedWaystones = [
      ...new Set(['haven', ...(Array.isArray(old.unlockedWaystones) ? old.unlockedWaystones : [])]),
    ]
    if (!Number.isFinite(old.travelWait) || !(old.travelWait! > 0)) delete p.growth.travelWait
    sanitizeEquipment(p)
    return
  }
  p.growth = initialGrowth(true)
  if (p.armor) addGear(p, 1, 2, 0, true)
  if (p.cloak) addGear(p, 3, 6, 3, true)
  if (p.charm) addGear(p, 4, 3, 1, true)
  sanitizeEquipment(p)
}
export const worn = (p: Profile, slot: number) =>
  p.growth.gear.find((i) => i.slot === slot && i.worn && compatible(p, i))
export const enhancement = [100, 105, 110, 117, 125, 135, 146, 158, 171, 185, 200]
export const statKeys = ['atk', 'def', 'hp', 'mp', 'crit', 'spd'] as const
export const statUnit = (key: (typeof statKeys)[number]) => (key === 'crit' || key === 'spd' ? '%' : '')
export function baseStats(i: Gear) {
  const power = Math.round((2 + i.level * 2) * (1 + i.tier * 0.38))
  return {
    atk:
      i.slot === 0
        ? power
        : i.slot === 4
          ? Math.ceil(power * 0.55)
          : i.slot === 5
            ? Math.ceil(power * 0.16)
            : 0,
    def: i.slot === 1 ? power : i.slot ? Math.ceil(power * 0.45) : 0,
    hp: i.slot === 4 ? power : i.slot ? power * 3 : 0,
    mp: i.slot === 3 || i.slot === 4 ? Math.ceil(power * 0.6) : 0,
    crit: i.slot === 3 || i.slot === 4 ? Math.min(4, Math.ceil(power / 16)) : 0,
    spd: i.slot === 5 ? Math.min(6, Math.ceil(power / 10)) : 0,
  }
}
export function value(i: Gear) {
  const base = baseStats(i),
    scale = (n: number) => (n * enhancement[i.plus]) / 100
  return {
    atk: scale(base.atk),
    def: scale(base.def),
    hp: scale(base.hp),
    mp: scale(base.mp),
    crit: scale(base.crit),
    spd: scale(base.spd),
  }
}
export function breakdown(i: Gear) {
  const base = baseStats(i),
    v = value(i)
  return statKeys
    .filter((k) => base[k])
    .map(
      (k) =>
        `${k.toUpperCase()} ${v[k]}${statUnit(k)} (Base ${base[k]}${statUnit(k)} +${enhancement[i.plus] - 100}% [+${i.plus}])`,
    )
    .join(' · ')
}
export function derived(
  p: Profile & Pick<LifeRuntime, 'meal'> & Partial<Pick<Hero, 'talentRun' | 'hp'>>,
  stats = p.growth.stats,
  gear = true,
  passive = true,
) {
  const [str, agi, int, vit] = stats,
    r = p.role,
    mage = r === 'Mage',
    bow = r === 'Archer',
    rogue = r === 'Assassin'
  const job = jobFor(r, p.advancedJobId)
  const mastery = job ? 1.1 + job.nodes.reduce((sum, [id]) => sum + (has(p, id) ? 0.02 : 0), 0) : 1
  const [master, body, keen, art] = passive ? p.growth.ranks.slice(5) : [0, 0, 0, 0]
  let attack = 0,
    armor = 0,
    health = 0,
    energy = 0,
    precision = 0,
    haste = 0
  if (gear)
    for (const item of p.growth.gear)
      if (item.worn && compatible(p, item)) {
        const v = value(item)
        attack += v.atk
        armor += v.def
        health += v.hp
        energy += v.mp
        precision += v.crit
        haste += v.spd
      }
  const bonuses = gear ? activeSet(r, p.growth.gear)?.bonuses : undefined
  // Preserve small forge bonuses until final combat damage is rounded.
  const hundredths = (v: number) => Math.round(v * 100) / 100
  const atk = hundredths(
    (20 +
      (p.level - 1) * 2 +
      (p.blade - 1) * 5 +
      attack +
      (mage ? int * 2 : str * (bow || rogue ? 1 : 2) + (bow || rogue ? agi * 2 : 0))) *
      mastery *
      (1 + master * 0.025) *
      (1 + (bonuses?.atk ?? 0) / 100) *
      (has(p, 'bloodlust') ? 1.12 : has(p, 'aim') ? 1.1 : 1) *
      (p.talentRun?.counter ? 1.15 : 1),
  )
  const def = hundredths(
      (armor + vit * 2) *
        (1 + body * 0.04) *
        (1 + (bonuses?.def ?? 0) / 100) *
        (has(p, 'fortitude') ? 1.12 : 1),
    ),
    baseHP =
      Math.round((120 + (p.level - 1) * 20 + health + vit * 10) * (1 + body * 0.025)) + (bonuses?.hp ?? 0),
    hp = Math.round(baseHP * (has(p, 'fortitude') ? 1.15 : 1) * (job?.stat === 'Max HP' ? 1.05 : 1)),
    mana = Math.round(
      (80 + int * 5 + energy + (bonuses?.mp ?? 0) + (has(p, 'reservoir') ? 100 : 0)) *
        (job?.stat === 'Max Mana' ? 1.05 : 1),
    )
  const meal = p.meal && mealStats(p.meal.index)
  const frenzy = frenzied(p, hp + (meal?.health ?? 0))
  const crit = Math.min(
      65,
      hundredths(
        (job?.stat === 'Crit Rate' ? 5 : 0) +
          agi * 0.5 +
          keen * 1.2 +
          precision +
          (bonuses?.crit ?? 0) +
          (has(p, 'precision') ? 12 : 0),
      ),
    ),
    damage =
      150 +
      (job?.stat === 'Crit Damage' ? 5 : 0) +
      keen * 3 +
      (bonuses?.damage ?? 0) +
      (mage ? 0 : str * 1.5) +
      (has(p, 'precision') ? 18 : has(p, 'aim') ? 15 : 0),
    speed = hundredths(
      100 +
        (job?.stat === 'Attack Speed' ? 5 : 0) +
        agi * 1.2 +
        (bow ? art * 2 : 0) +
        haste +
        (bonuses?.speed ?? 0) +
        (has(p, 'stride') ? 12 : frenzy ? 25 : 0),
    ),
    move = (6.3 + Math.min(2, agi * 0.025)) * moveFactor(p)
  const evade = Math.min(
    60,
    (job?.stat === 'Evasion' ? 5 : 0) +
      Math.min(40, agi * 0.3 + (rogue ? art * 1.5 : 0)) +
      (bonuses?.evade ?? 0) +
      (has(p, 'siphon') ? 10 : 0) +
      (p.talentRun?.evasion ? 12 : 0) +
      (rogue && 'roar' in p && p.roar ? 20 : 0),
  )
  const lifesteal =
    (bonuses?.lifesteal ?? 0) +
    (job?.stat === 'Lifesteal' ? 5 : 0) +
    (r === 'Warrior' ? art : 0) +
    (has(p, 'bloodlust') ? 6 : has(p, 'siphon') ? 8 : 0) +
    (frenzy ? 10 : 0)
  const cp = Math.round(
    atk * 4 +
      def * 3 +
      hp * 0.3 +
      mana * 0.25 +
      crit * 2 +
      damage -
      150 +
      speed -
      100 +
      evade * 3 +
      (bonuses?.lifesteal ?? 0) * 4 +
      move * 5 +
      art * 6 +
      (passive ? p.growth.ranks.slice(0, 5).reduce((a, b) => a + b, 0) * 4 : 0),
  )
  // Meals are temporary. Keep permanent combat power and gear comparisons stable.
  const pet = p.activePetId ? pets[p.activePetId] : undefined
  if (meal || pet) {
    return {
      atk: hundredths(atk * (meal?.attack ?? 1) * (1 + (pet?.attack ?? 0) / 100)),
      def: hundredths(def * (meal?.defense ?? 1) * (1 + (pet?.defense ?? 0) / 100)),
      hp: hp + (meal?.health ?? 0),
      crit: Math.min(65, hundredths(crit + (meal?.crit ?? 0) + (pet?.crit ?? 0))),
      move: move * (meal?.move ?? 1) * (1 + (pet?.speed ?? 0) / 100),
      mana,
      damage,
      speed,
      evade,
      lifesteal: lifesteal + (pet?.leech ?? 0),
      cp,
    }
  }
  return { atk, def, hp, mana, crit, damage, speed, move, evade, lifesteal, cp }
}
export const abilityRank = (p: Profile, k: number) => p.growth.ranks[active.indexOf(k)] ?? 0
export const skillMultiplier = (rank: number) => 1 + Math.max(0, rank - 1) * 0.12
export const fee = (p: Profile, k: number, cost: number) =>
  Math.ceil(cost * (p.role === 'Mage' && active.includes(k) ? 1 - p.growth.ranks[8] * 0.025 : 1))
export const skillGate = (p: Profile, i: number) => {
  const current = p.growth.ranks[i],
    min = [1, 2, 3, 5, 6, 1, 2, 4, 6][i]
  const level = min + Math.floor((current * (10 - min)) / 9),
    gold = 10 + (i % 5) * 5 + current * 10 + current * current * 3
  return {
    current,
    level,
    gold,
    reason:
      current >= 10
        ? 'Mastered'
        : p.level < level
          ? 'Requires Lv ' + level
          : p.gold < gold
            ? 'Need ' + (gold - p.gold) + ' gold'
            : '',
  }
}
export const chances = [100, 100, 80, 60, 50, 40, 30, 10, 2.5, 1]
export const risks = [
  '100% Guaranteed Success — No risk.',
  'Safe Tier — If upgrade fails, item stays at its current level.',
  'WARNING: Downgrade Risk — If upgrade fails, enhancement level will drop by 1!',
  'DANGER: DESTRUCTION RISK — If upgrade fails, this item will be PERMANENTLY DESTROYED!',
]
export function recipe(p: Profile, item: Gear) {
  const n = item.plus + 1,
    g = p.growth,
    tier = Math.min(3, Math.floor(item.plus / 2))
  const costs: [string, number, number][] = [['Gold', p.gold, 5 * n * n]]
  if (n <= 6) costs.push(['Stones', g.stones, n])
  if (tier === 2) costs.push(['Refined Iron', g.iron, n - 3])
  if (tier === 3) costs.push(['Starlight', g.stars, n - 5])
  return {
    n,
    tier,
    chance: chances[item.plus],
    risk: risks[tier],
    costs,
    ok: n <= 10 && costs.every(([, have, need]) => have >= need),
  }
}
export const sale = (g: Gear) => 4 + g.level * 2 + g.tier * 6 + g.plus * 3
export function enhance(p: Profile, id: number, next: number, confirmed: boolean, roll = Math.random()) {
  const g = p.growth,
    item = g.gear.find((i) => i.id === id)
  if (!item || item.plus + 1 !== next || next > 10) return 'Select the current item'
  const { tier, chance, costs, ok } = recipe(p, item)
  if (tier === 3 && item.locked) return 'Unlock item first'
  if (tier === 3 && !confirmed) return 'Destruction risk requires confirmation'
  if (!ok) return 'Insufficient materials'
  p.gold -= costs[0][2]
  if (tier === 3) g.stars -= costs[1][2]
  else g.stones -= costs[1][2]
  if (tier === 2) g.iron -= costs[2][2]
  if (roll * 100 < chance) {
    item.plus++
    return 'ENHANCEMENT SUCCESS!'
  }
  if (tier === 1) return 'FAILED — SAFE'
  if (tier === 2) {
    item.plus--
    return 'FAILED — LEVEL DOWNGRADED'
  }
  g.gear.splice(g.gear.indexOf(item), 1)
  syncOutfit(p)
  return 'FAILED — ITEM DESTROYED'
}
export function dropTier(boss: boolean, roll = Math.random()) {
  return boss
    ? roll < 0.12
      ? 4
      : roll < 0.47
        ? 3
        : roll < 0.92
          ? 2
          : 1
    : roll < 0.0008
      ? 4
      : roll < 0.0068
        ? 3
        : roll < 0.0468
          ? 2
          : roll < 0.3468
            ? 1
            : 0
}
export function spoils(p: Hero, level: number) {
  const g = p.growth,
    boss = level === 7
  g.supplies[0] += boss ? 10 : 1
  if (level >= 4 && level <= 6) g.supplies[1]++
  if (boss || (level === 6 && Math.random() < 0.04)) g.supplies[2] += boss ? 4 : 1
  if (level >= 11) {
    g.supplies[1] += 2
    if (level >= 17 || Math.random() < 0.25) g.supplies[2]++
  }
  const ilvl = boss ? 7 + Math.floor(Math.random() * 4) : level
  const item: Gear = {
    id: ++g.serial,
    slot: Math.floor(Math.random() * slots.length),
    level: ilvl,
    tier:
      level >= 25
        ? Math.random() < (level === 30 ? 0.28 : 0.07)
          ? 4
          : 3
        : level >= 17
          ? Math.random() < (level === 24 ? 0.55 : 0.2)
            ? 3
            : 2
          : level >= 11
            ? Math.random() < 0.4
              ? 2
              : 1
            : dropTier(boss),
    plus: 0,
    worn: false,
  }
  item.job = classRestriction(item, p.role)
  if (g.pending.length < p.bagCapacity) g.pending.push(item)
  else p.lootGold += sale(item)
}
export function pickup(p: Hero, drop?: Drop) {
  const g = p.growth,
    supplies = drop?.supplies ?? g.supplies
  g.stones += supplies[0]
  g.iron += supplies[1]
  g.stars += supplies[2]
  for (let i = 0; i < 3; i++) g.supplies[i] -= supplies[i]
  sanitizeEquipment(p)
  if (drop) {
    const index = g.pending.findIndex((item) => item.id === drop.serial)
    if (index >= 0 && g.gear.length < p.bagCapacity) g.gear.push(...g.pending.splice(index, 1))
  } else g.gear.push(...g.pending.splice(0, p.bagCapacity - g.gear.length))
}
export const compatible = (p: Profile, i: Gear) => !i.job || i.job === p.role
export const junk = (p: Profile) =>
  p.growth.gear.filter(
    (i) => !i.worn && !i.locked && !i.tier && !i.plus && !(p.quest === 2 && i.id === p.growth.smithGift),
  )
function syncOutfit(p: Profile) {
  p.armor = !!worn(p, 1)
  p.cloak = !!worn(p, 3)
  p.charm = !!worn(p, 4)
}
function dress(p: Profile, best: boolean) {
  const before = derived(p).cp
  for (let slot = 0; slot < slots.length; slot++) {
    const current = worn(p, slot)
    if (current?.locked) continue
    let pick = best ? current : undefined,
      score = derived(p).cp
    if (current) current.worn = false
    if (best)
      for (const item of p.growth.gear) {
        if (item.slot !== slot || !compatible(p, item)) continue
        item.worn = true
        const cp = derived(p).cp
        item.worn = false
        if (cp > score) {
          pick = item
          score = cp
        }
      }
    if (pick) pick.worn = true
  }
  syncOutfit(p)
  return best ? 'Auto-Equip · +' + (derived(p).cp - before) + ' CP' : 'Unlocked gear removed'
}
export const actions = [
  'expandBag',
  'lockGear',
  'autoEquip',
  'strip',
  'removeGear',
  'junk',
  'lockStack',
  'train',
  'selectTalent',
  'resetTalents',
  'allocate',
  'respec',
  'wear',
  'sellBatch',
  'sell',
  'enhance',
  'smith',
  'supplies',
  'autoSkill',
] as const
export type ProgressAction = (typeof actions)[number]
export function progress(p: Hero, action: ProgressAction, args: string) {
  sanitizeEquipment(p)
  if (action === 'selectTalent') return selectTalent(p, args)
  if (action === 'resetTalents') return resetTalents(p, args)
  if (action === 'sellBatch') return sellBatch(p, args)
  if (action === 'autoEquip' || action === 'strip') return dress(p, action === 'autoEquip')
  if (!/^\d+(,\d+)*$/.test(args) && action !== 'smith' && action !== 'respec') return 'Invalid selection'
  const [id, n, confirm] = args.split(',').map(Number),
    g = p.growth
  if (action === 'expandBag') {
    const cost = expansionPrice(p.bagCapacity)
    if (!cost || id !== p.bagCapacity) return 'Check current bag capacity'
    if (p.gold < cost) return 'Not enough gold'
    p.gold -= cost
    p.bagCapacity += 5
    return 'Bag expanded · ' + p.bagCapacity + ' slots'
  }
  if (action === 'lockStack') {
    if (id < 1 || id >= firstStack + lifeItems.length) return 'Invalid stack'
    g.stackLocks = (g.stackLocks ?? []).filter((k) => k !== id)
    if (n === 1) g.stackLocks.push(id)
    return n === 1 ? 'Stack locked' : 'Stack unlocked'
  }
  if (action === 'junk') {
    const items = junk(p)
    if (!items.length || args !== items.map((i) => i.id).join()) return 'Inventory changed · Review junk'
    const sum = items.reduce((n, i) => n + sale(i), 0)
    g.gear = g.gear.filter((i) => !items.includes(i))
    p.gold += sum
    return 'Sold ' + items.length + ' items · +' + sum + ' gold'
  }
  if (action === 'allocate') {
    const values = args.split(',').map(Number)
    if (
      values.length !== 4 ||
      !values.every((v) => Number.isSafeInteger(v) && v >= 0) ||
      values.reduce((a, b) => a + b, 0) > points(p)
    )
      return 'Check available points'
    values.forEach((v, j) => (g.stats[j] += v))
    return 'Attributes applied'
  }
  if (action === 'respec') {
    if (p.gold < 25 || !g.stats.some(Boolean)) return 'Reset costs 25 gold'
    p.gold -= 25
    g.stats.fill(0)
    return 'Stat points refunded'
  }
  if (action === 'train') {
    if (!Number.isInteger(id) || id < 0 || id > 8) return 'Select a skill'
    const gate = skillGate(p, id)
    if (gate.current !== n) return 'Check skill level'
    if (gate.reason) return gate.reason
    p.gold -= gate.gold
    g.ranks[id]++
    return 'Skill learned · Lv ' + g.ranks[id]
  }
  if (action === 'autoSkill') {
    if (!abilityRank(p, id)) return 'Unlock in Skills [K]'
    g.allowed = g.allowed.filter((k) => k !== id)
    if (n === 1) g.allowed.push(id)
    return ''
  }
  if (action === 'supplies') {
    if (p.flying || distance(p, town[1]) > 5.6) return 'Visit the Quartermaster'
    const cost = [5, 18, 125][id]
    if (!cost || p.gold < cost) return 'Not enough gold'
    p.gold -= cost
    if (id === 0) g.stones++
    else if (id === 1) g.iron++
    else g.stars++
    return 'Material purchased'
  }
  if (action === 'smith') {
    if (p.flying || distance(p, town[3]) > 5.6) return 'Visit the Blacksmith'
    if (p.quest === 2 && !g.legacy && !g.smithGift) {
      const item = g.gear.find((i) => i.plus === 0 && i.worn) ?? g.gear.find((i) => i.plus === 0)
      if (!item) {
        if (g.gear.length >= p.bagCapacity) return 'Sell an item to make room'
        g.smithGift = addGear(p, 2, 2, 1).id
      } else g.smithGift = item.id
      g.stones += 4
      p.gold += 25
      p.progress = 1
      return 'Art of the Forge · +4 Stones · +25 gold'
    }
    return 'Choose an item to enhance'
  }
  const item = g.gear.find((i) => i.id === id)
  if (!item) return 'Select equipment'
  if (action === 'enhance') return enhance(p, id, n, confirm === 1)
  if (action === 'lockGear') {
    item.locked = n === 1
    return item.locked ? 'Item locked' : 'Item unlocked'
  }
  if (action === 'removeGear') {
    if (item.locked) return 'Unlock item first'
    item.worn = false
    syncOutfit(p)
    return 'Unequipped'
  }
  if (action === 'wear') {
    if (!compatible(p, item)) return 'Wrong class'
    if (worn(p, item.slot)?.locked) return 'Unlock equipped item first'
    if (item.slot === 1) p.armor = true
    if (item.slot === 3) p.cloak = true
    if (item.slot === 4) p.charm = true
    for (const i of g.gear) if (i.slot === item.slot) i.worn = i === item
    return 'Equipped · ' + itemName(item, p.role)
  }
  if (action !== 'sell' || item.locked) return 'Unlock item first'
  if (item.worn || (p.quest === 2 && id === g.smithGift)) return 'Equip another item first'
  p.gold += sale(item)
  g.gear.splice(g.gear.indexOf(item), 1)
  syncOutfit(p)
  return 'Sold · +' + sale(item) + ' gold'
}

// Only ordinary potions and forge materials have a buyback price.
const prices = [1, 3, 2, 7, 45]
export const unitPrice = (id: number, gear?: Gear) => (gear ? sale(gear) : prices[-id - 1])
function stock(p: Profile) {
  return [p.potions, p.greater, p.growth.stones, p.growth.iron, p.growth.stars]
}
export function quote(p: Profile, id: number) {
  const g = p.growth.gear.find((v) => v.id === id)
  if (g) {
    if (g.worn || g.locked || (p.quest === 2 && p.growth.smithGift === id)) return
    return { unit: unitPrice(id, g), max: 1, risk: g.tier >= 2 || g.plus > 0 }
  }
  const k = -id - 1,
    unit = unitPrice(id),
    max = stock(p)[k]
  if (unit && max > 0 && !p.growth.stackLocks?.includes(-id)) return { unit, max, risk: k === 4 }
}
export function saleOrder(p: Profile, chosen: Map<number, number>) {
  let total = 0,
    risk = false
  const rows = []
  for (const [id, quantity] of chosen) {
    const q = quote(p, id)
    if (!q || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > q.max) return
    total += q.unit * quantity
    risk ||= q.risk
    rows.push([id, quantity, q.unit].join(':'))
  }
  if (rows.length && Number.isSafeInteger(total)) return { total, risk, order: rows.join(',') }
}
function sellBatch(p: Hero, args: string) {
  if (p.room || p.flying || distance(p, town[1]) > 5.6) return 'Visit the Quartermaster'
  const [confirm, order] = args.split('|')
  if (!order || args.length > 2048) return 'Invalid sale'
  const chosen = new Map(
    order.split(',').map((line) => {
      const [id, n] = line.split(':')
      return [+id, +n]
    }),
  )
  const check = saleOrder(p, chosen)
  if (!check || check.order !== order || confirm !== (check.risk ? 'rare' : 'sell'))
    return 'Inventory changed · Review sale'
  const counts = stock(p)
  for (const [id, n] of chosen) if (id < 0) counts[-id - 1] -= n
  ;[p.potions, p.greater, p.growth.stones, p.growth.iron, p.growth.stars] = counts
  p.growth.gear = p.growth.gear.filter((g) => !chosen.has(g.id))
  p.gold += check.total
  const count = [...chosen.values()].reduce((a, b) => a + b, 0)
  return 'Sold ' + count + (count === 1 ? ' item' : ' items') + ' for ' + check.total + ' Gold'
}
