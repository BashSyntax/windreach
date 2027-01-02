import type { Hero, Profile } from './game.ts'
import type { Point } from './world/land.ts'

export const pets = {
  ember: {
    name: 'Ember Wyrmling',
    rarity: 'Rare',
    color: '#77c2ff',
    source: 'Starter companion',
    buff: '+5% Gold Gain',
    gold: 5,
    xp: 0,
    speed: 0,
  },
  kitsune: {
    name: 'Aether Kitsune',
    rarity: 'Epic',
    color: '#d4a1ff',
    source: 'Defeat a frontier elite',
    buff: '+5% XP Gain',
    gold: 0,
    xp: 5,
    speed: 0,
  },
  owl: {
    name: 'Frostveil Owl',
    rarity: 'Uncommon',
    color: '#8fe6ad',
    source: 'Haven Caretaker · Lv 4 or mount box',
    buff: '+4% Move Speed',
    gold: 0,
    xp: 0,
    speed: 4,
  },
  golem: {
    name: 'Starlight Golem Cub',
    rarity: 'Legendary',
    color: '#ffc359',
    source: 'Defeat the Titan',
    buff: '+6% Gold & +6% XP',
    gold: 6,
    xp: 6,
    speed: 0,
  },
} as const
export type PetId = keyof typeof pets
export const petIds = Object.keys(pets) as PetId[]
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
