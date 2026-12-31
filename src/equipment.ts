import type { Role } from './classes.ts'
import type { Gear } from './progression.ts'

export const armorNames = {
  Warrior: 'Vanguard Plate',
  Archer: 'Ranger Brigandine',
  Mage: 'Mystic Vestments',
  Assassin: 'Nightstalker Garb',
}
export const setSlots = ['Weapon', 'Armor', 'Helm']
type Bonuses = Partial<
  Record<'atk' | 'def' | 'hp' | 'mp' | 'evade' | 'crit' | 'damage' | 'lifesteal' | 'speed', number>
>
export type GearSet = { name: string; job: Role; two: Bonuses; three: Bonuses }
function line(job: Role, name: string, two: Bonuses, three: Bonuses): GearSet {
  return { job, name, two, three }
}
// Rare pieces share a set. Epic and Legendary pieces share the second set
// so replacing one endgame piece never breaks its bonuses.
export const sets = {
  Warrior: [
    line('Warrior', 'Ironbastion Vanguard', { def: 12, hp: 120 }, { atk: 15, lifesteal: 8 }),
    line('Warrior', 'Dragonforged Bulwark', { def: 18, hp: 180 }, { atk: 18, lifesteal: 10 }),
  ],
  Archer: [
    line('Archer', 'Galehawk Ranger', { atk: 12, evade: 10 }, { crit: 15, lifesteal: 8 }),
    line('Archer', 'Stormstrider Sovereign', { atk: 16, evade: 12 }, { speed: 12, lifesteal: 10 }),
  ],
  Mage: [
    line('Mage', 'Astral Weaver', { atk: 14, mp: 80 }, { lifesteal: 10, def: 12 }),
    line('Mage', 'Starforged Archon', { atk: 18, mp: 120 }, { lifesteal: 12, crit: 12 }),
  ],
  Assassin: [
    line('Assassin', 'Nightveil Stalker', { evade: 14, atk: 10 }, { lifesteal: 12, damage: 15 }),
    line('Assassin', 'Bloodmoon Phantom', { evade: 16, atk: 14 }, { lifesteal: 14, damage: 20 }),
  ],
}
export const exclusive = (slot: number, tier: number) =>
  slot === 0 || slot === 1 || (slot === 2 && tier >= 2)
// Keep the established job field as the one persistent class restriction.
export const classRestriction = (g: Gear, role: Role) =>
  g.job ?? (exclusive(g.slot, g.tier) ? role : undefined)
export const gearSet = (g: Gear, role: Role) =>
  g.tier >= 2 && g.slot >= 0 && g.slot < setSlots.length
    ? sets[g.job ?? role]?.[g.tier === 2 ? 0 : 1]
    : undefined

// Each slot contributes once. Three eligible slots mean only one active set at a time.
export function activeSet(role: Role, gear: Gear[]) {
  let rare = 0,
    mythic = 0
  for (const g of gear) {
    if (!g.worn || g.slot < 0 || g.slot >= 3 || g.tier < 2 || (g.job && g.job !== role)) continue
    if (g.tier === 2) rare |= 1 << g.slot
    else mythic |= 1 << g.slot
  }
  const high = !!(mythic & (mythic - 1))
  const mask = high ? mythic : rare
  if (!(mask & (mask - 1))) return
  const set = sets[role][high ? 1 : 0]
  return { set, count: mask === 7 ? 3 : 2, bonuses: mask === 7 ? { ...set.two, ...set.three } : set.two }
}
export const bonusText = (bonus: Bonuses) => {
  const labels = {
    atk: 'Attack',
    def: 'Defense',
    hp: 'Max HP',
    mp: 'Max MP',
    evade: 'Evasion',
    crit: 'Crit Rate',
    damage: 'Crit Damage',
    lifesteal: 'Lifesteal',
    speed: 'Attack Speed',
  }
  return (Object.keys(bonus) as (keyof Bonuses)[])
    .map((key) => '+' + bonus[key] + (key === 'hp' || key === 'mp' ? ' ' : '% ') + labels[key])
    .join(' · ')
}
