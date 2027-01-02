import type { Hero, Profile } from './game.ts'
import type { Point } from './world/land.ts'

export const rarities = {
  Common: '#d8d9cf',
  Uncommon: '#8fe6ad',
  Rare: '#77c2ff',
  Epic: '#d4a1ff',
  Legendary: '#ffc359',
}
const base = { gold: 0, xp: 0, speed: 0, attack: 0, defense: 0, crit: 0, leech: 0, regen: 0, luck: 0 }
function pet(
  name: string,
  rarity: keyof typeof rarities,
  source: string,
  buff: string,
  stats: Partial<typeof base>,
) {
  return { name, rarity, source, buff, color: rarities[rarity], ...base, ...stats }
}
export const pets = {
  ember: pet('Ember Wyrmling', 'Rare', 'Starter companion', '+5% Gold · +3% Attack', {
    gold: 5,
    attack: 3,
  }),
  kitsune: pet('Aether Kitsune', 'Rare', 'Defeat a frontier elite', '+5% XP · +4% Crit', {
    xp: 5,
    crit: 4,
  }),
  owl: pet('Frostveil Owl', 'Uncommon', 'Haven Caretaker · Lv 4 or mount box', '+4% Move Speed', {
    speed: 4,
  }),
  golem: pet('Starlight Golem Cub', 'Legendary', 'Defeat the Titan', '+8% Gold & XP · +5% Defense', {
    gold: 8,
    xp: 8,
    defense: 5,
  }),
  sprout: pet('Mossy Sproutling', 'Common', 'Waters of Sanctuary', '+3% Gold Gain', { gold: 3 }),
  pup: pet('Timber Pup', 'Common', "Alchemist's Hearth", '+3% XP Gain', { xp: 3 }),
  tortoise: pet('Pebble Tortoise', 'Uncommon', 'Taste of Power', '+4% Defense', { defense: 4 }),
  otter: pet('River Otter Cub', 'Rare', 'Reach Fishing Lv 2', '+10% Fishing Luck · +5% Gold', {
    luck: 10,
    gold: 5,
  }),
  griffin: pet('Stormhawk Griffin', 'Epic', 'Cook Astral Sovereign Feast', '+6% Attack · +5% Move Speed', {
    attack: 6,
    speed: 5,
  }),
  moth: pet(
    'Void Moth Familiar',
    'Epic',
    'Brew Gale-Fin Swiftness Draught',
    '+6% Lifesteal, MP Regen & XP',
    { leech: 6, regen: 6, xp: 6 },
  ),
  wolf: pet('Glacier Wolf Pup', 'Epic', 'Defeat the Pyroclast Warden', '+6% Crit & Defense', {
    crit: 6,
    defense: 6,
  }),
  drake: pet(
    'Celestial Astral Drake',
    'Legendary',
    'Defeat the Starforged Archon',
    '+8% Attack & Gold · +6% Crit & Speed',
    { attack: 8, gold: 8, crit: 6, speed: 6 },
  ),
}
export type PetId = keyof typeof pets
export const petIds = Object.keys(pets) as PetId[]
export const groundedPet = (id: PetId) =>
  ['kitsune', 'sprout', 'pup', 'tortoise', 'otter', 'wolf'].includes(id)
export const isPet = (id: unknown): id is PetId => typeof id === 'string' && Object.hasOwn(pets, id)
export type PetState = {
  ownedPets: PetId[]
  activePetId: PetId | null
  petAutoLootEnabled: boolean
  petFractions?: { gold: number; xp: number }
  groundLoot?: Drop[]
}
export function petState(save?: Partial<PetState>): PetState {
  const ownedPets = petIds.filter(
    (id) => id === 'ember' || (Array.isArray(save?.ownedPets) && save.ownedPets.includes(id)),
  )
  return {
    ownedPets,
    activePetId: save?.activePetId && ownedPets.includes(save.activePetId) ? save.activePetId : null,
    petAutoLootEnabled: save?.petAutoLootEnabled !== false,
  }
}
export function unlockPet(p: Hero, id: PetId) {
  if (p.ownedPets.includes(id)) return
  p.ownedPets.push(id)
  return 'New companion · ' + pets[id].name
}
export function managePet(p: Hero, command: string) {
  if (command === 'on' || command === 'off') p.petAutoLootEnabled = command === 'on'
  else if (command === 'dismiss') p.activePetId = null
  else if (isPet(command) && p.ownedPets.includes(command)) p.activePetId = command
  else return
  p.petRun = undefined
}

// Bank hundredths so small, frequent drops still yield the advertised percentage.
export function petGain(p: Profile, kind: 'gold' | 'xp', amount: number) {
  const rate = p.activePetId && pets[p.activePetId][kind]
  if (!rate || amount <= 0) return amount
  const carry = (p.petFractions ??= { gold: 0, xp: 0 })
  const bonus = amount * rate + carry[kind]
  carry[kind] = bonus % 100
  return amount + Math.floor(bonus / 100)
}

// Existing loot counters remain canonical. A location indexes only the part of
// the pending inventory earned by one kill, never a second copy of the gear.
export type Drop = Point & {
  serial: number
  gold: number
  potions: number
  crystals: number
  armor: boolean
  supplies: number[]
}
export type PetRun = Point & { serial: number; elapsed: number; returning: boolean }
export const swoopTime = 0.35
export function lootTotals(p: Hero) {
  return {
    gold: p.lootGold,
    potions: p.lootPotions,
    crystals: p.lootGear,
    armor: p.lootArmor,
    supplies: p.growth.supplies.slice(),
  }
}
export function locateDrop(p: Hero, { x, z }: Point, before: ReturnType<typeof lootTotals>) {
  const drops = (p.groundLoot ??= [])
  // Limit pending markers like the existing pending gear queue. Excess remains
  // available through the normal Collect Loot action.
  if (drops.length >= p.bagCapacity) return
  drops.push({
    x,
    z,
    serial: p.growth.serial,
    gold: p.lootGold - before.gold,
    potions: p.lootPotions - before.potions,
    crystals: p.lootGear - before.crystals,
    armor: p.lootArmor && !before.armor,
    supplies: p.growth.supplies.map((n, i) => n - before.supplies[i]),
  })
}
function range(p: Hero, d: Point) {
  return (d.x - p.x) ** 2 + (d.z - p.z) ** 2
}
export function petPickup(p: Hero, dt: number, grounded: boolean) {
  if (
    !p.activePetId ||
    !p.petAutoLootEnabled ||
    p.downed ||
    p.hp <= 0 ||
    p.room ||
    !grounded ||
    (p.flying && p.activePetId === 'kitsune')
  ) {
    p.petRun = undefined
    return
  }
  let run = p.petRun
  if (run?.returning) {
    run.elapsed += dt
    if (run.elapsed >= swoopTime * 2) p.petRun = undefined
    return
  }
  if (p.growth.gear.length >= p.bagCapacity) {
    p.petRun = undefined
    return
  }
  if (!run) {
    let nearest: Drop | undefined,
      best = 16 ** 2
    if (p.groundLoot) {
      for (const d of p.groundLoot) {
        const r = range(p, d)
        if (r <= best) {
          nearest = d
          best = r
        }
      }
      if (!nearest) return
    } else if (!(p.lootGold || p.lootGear || p.lootPotions || p.lootArmor || p.growth.pending.length))
      return
    // Older saves held one unpositioned bundle at the hero's feet.
    run = p.petRun = {
      x: nearest?.x ?? p.x,
      z: nearest?.z ?? p.z,
      serial: nearest?.serial ?? 0,
      elapsed: 0,
      returning: false,
    }
  }
  if (range(p, run) > 16 ** 2) {
    p.petRun = undefined
    return
  }
  run.elapsed += dt
  if (run.elapsed + 1e-8 < swoopTime) return
  const drop = p.groundLoot?.find((d) => d.serial === run.serial)
  if (run.serial ? !drop : p.groundLoot) {
    p.petRun = undefined
    return
  }
  run.returning = true
  return { drop }
}
