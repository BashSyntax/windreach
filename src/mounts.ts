import { claimed, completeOnce } from './questState.ts'
import type { Hero, Profile } from './game.ts'
import { town, distance } from './world/land.ts'

// Seal and crafting grades are permanent economy keys, independent of banner rarity.
export const mounts = [
  {
    archetypeId: 'meadow_strider',
    name: 'Meadow Strider',
    rank: 'C',
    speed: 35,
    source: 'First Bridle',
    cost: 45,
  },
  {
    archetypeId: 'ironwood_tuskboar',
    name: 'Ironwood Tuskboar',
    rank: 'C',
    speed: 38,
    source: 'Stable Master',
    cost: 60,
  },
  {
    archetypeId: 'mossback_scarab',
    name: 'Mossback Horn-Scarab',
    rank: 'C',
    speed: 40,
    source: 'Meadow beasts',
    cost: 85,
  },
  {
    archetypeId: 'frostveil_direwolf',
    name: 'Frostveil Direwolf',
    rank: 'B',
    speed: 50,
    source: 'Ironwood hunts',
  },
  {
    archetypeId: 'embercrag_salamander',
    name: 'Embercrag Magma-Salamander',
    rank: 'B',
    speed: 52,
    source: 'Stable Master',
    cost: 325,
  },
  {
    archetypeId: 'obsidian_warbear',
    name: 'Obsidian War-Bear',
    rank: 'B',
    speed: 54,
    source: 'War Preparations',
  },
  {
    archetypeId: 'stormwing_griffin',
    name: 'Stormwing Sovereign Griffin',
    rank: 'A',
    speed: 65,
    source: 'Ironhide elites',
  },
  {
    archetypeId: 'astral_phoenix',
    name: 'Sovereign Astral Phoenix',
    rank: 'A',
    speed: 70,
    source: 'Titan trophy',
  },
  {
    archetypeId: 'skywing',
    name: 'Skywing Obsidian Dragon',
    rank: 'S',
    speed: 85,
    source: 'Titan · Dragon forge',
  },
  {
    archetypeId: 'aurelion',
    name: 'Aurelion Solar Dragon',
    rank: 'S',
    speed: 90,
    source: 'Titan · Dragon forge',
  },
] as const
// Fixed legacy seal pool. Numeric IDs are permanent save keys.
const legacyGrades = [
  ...mounts,
  {
    archetypeId: 'arcane_grimoire',
    name: 'Arcane Grimoire-Skiff',
    rank: 'A',
    speed: 73,
    source: 'Astral Mount Orb',
  },
  {
    archetypeId: 'emberfang_wyvern',
    name: 'Emberfang Wyvern',
    rank: 'S',
    speed: 92,
    source: 'Astral Mount Orb',
  },
  {
    archetypeId: 'celestial_dragon',
    name: 'Celestial Starforged Dragon',
    rank: 'M',
    speed: 98,
    source: 'Astral Mount Orb',
  },
] as const
export const rarities = ['Common', 'Rare', 'Epic', 'Legendary', 'Mythic']
export const colors = ['#ceffeb', '#509fff', '#b581ff', '#ffc244', '#ff4067']
export const rates = [52, 30, 13, 4.2, 0.8]
const grades = 'CBASM'
// Keep the original slot groups for legacy grades and seal rewards.
export const pools = rates.map((_, t) => legacyGrades.flatMap((m, i) => (m.rank === grades[t] ? [i] : [])))
export const bannerPools = [
  [0, 1],
  [2, 3],
  [4, 5, 10],
  [6, 11],
  [7, 12],
]
export const roster = legacyGrades.map((m, i) => {
  const tier = bannerPools.findIndex((ids) => ids.includes(i))
  return { ...m, rank: tier < 0 ? m.rank : grades[tier] }
})
export const tierOf = (i: number) => grades.indexOf(roster[i].rank)
export function rollOrb(p: Profile, roll = Math.random(), choice?: number) {
  const floor = p.legendPity >= 49 ? 3 : p.epicPity >= 9 ? 2 : 0
  let weight = 0
  const natural = rates.findIndex((v) => (weight += v) > roll * 100)
  const tier = Math.max(floor, natural)
  p.epicPity = tier >= 2 ? 0 : p.epicPity + 1
  p.legendPity = tier >= 3 ? 0 : p.legendPity + 1
  // A uniform draw within its interval remains uniform when pity lifts its tier.
  const offset = choice ?? 1 - (weight - roll * 100) / rates[natural]
  const pool = bannerPools[tier]
  return pool[Math.min(pool.length - 1, Math.max(0, Math.floor(offset * pool.length)))]
}
export const seals = ['Novice', 'Royal', 'Ancient Dragon']
export const odds = [
  [100, 0, 0, 0],
  [0, 100, 0, 0],
  [0, 70, 30, 0],
]
export const sealPrices = [35, 450]
export const ranks = ['C', 'B', 'A', 'S']
export const stableActions = [
  'stable',
  'openBox',
  'orb',
  'buyOrb',
  'seal',
  'buySeal',
  'buyMount',
  'craftMount',
  'craftSeal',
  'equip',
  'summon',
] as const
export type StableAction = (typeof stableActions)[number]
export const initialStable = () => ({
  mounts: [] as number[],
  equipped: -1,
  bridle: 0,
  boxes: 0,
  orbs: 0,
  epicPity: 0,
  legendPity: 0,
  seals: [0, 0, 0],
  shards: 0,
  dragonShards: 0,
  cores: 0,
})
export function rollSeal(tier: number, roll = Math.random(), choice = Math.random()) {
  let weight = 0
  const rank = odds[tier].findIndex((v) => (weight += v) > roll * 100)
  const ids = mounts.map((_, i) => i).filter((i) => mounts[i].rank === ranks[rank])
  return ids[Math.floor(choice * ids.length)]
}
export const trail = [30, 43, 56].map((x) => ({ x, z: 0 }))
export const skyRings = [62, 89, 116, 143].map((x) => ({ x, y: 64, z: 0 }))
export function lesson(p: Profile) {
  if (!p.growth.legacy && p.quest === 6 && p.level < 7 && !claimed(p, 'prepare-titan')) return 'titanLevel'
  if (p.growth.legacy || p.quest < 3 || p.quest > 4) return
  if (!p.mounts.length && !claimed(p, 'saddle-up'))
    return p.boxes ? 'box' : p.bridle === 1 && (p.straps ?? 0) < 3 ? 'straps' : 'stable'
  if ((p.trail ?? 0) < 3 && !claimed(p, 'saddle-up')) return 'ride'
  if (p.quest === 4 && !claimed(p, 'flight'))
    return p.level < 5 && !claimed(p, 'prepare-flight') ? 'level' : p.sky === undefined ? 'pilot' : 'fly'
}
export const flyingMount = (p: Profile) =>
  p.equipped >= 6
    ? p.equipped
    : (p.mounts.find((i) => i >= 6) ?? (p.quest === 4 && (p.growth.legacy || lesson(p) === 'fly') ? 6 : -1))
export const rideChoice = (p: Profile) =>
  lesson(p) === 'ride'
    ? p.mounts.includes(p.equipped)
      ? p.equipped
      : p.mounts[0]
    : p.quest === 4 && (p.growth.legacy || lesson(p) === 'fly')
      ? flyingMount(p)
      : p.equipped
export const shardCost = (i: number) => [12, 30, 65, 0][ranks.indexOf(mounts[i].rank)]
export const atStable = (p: Hero) => !p.flying && distance(p, town[2]) < 5.6
export function unlock(p: Profile, i: number) {
  if (p.mounts.includes(i)) {
    const count = [3, 6, 12, 30, 60][grades.indexOf(legacyGrades[i].rank)]
    p.shards += count
    return roster[i].name + ' duplicate · +' + count + ' Mount Shards'
  }
  p.mounts.push(i)
  if (p.equipped < 0 || i === 0) p.equipped = i
  return 'Unlocked · ' + roster[i].name
}
export function stableAction(p: Hero, action: StableAction, index: number) {
  if (p.level < 3) return 'First Bridle unlocks at Level 3'
  if (action === 'buyOrb') {
    if (p.flying || distance(p, town[1]) > 5.6) return 'Visit the Quartermaster'
    if (p.gold < 500) return 'Not enough gold'
    p.gold -= 500
    p.orbs++
    return '+1 Astral Mount Orb'
  }
  if (action === 'orb') {
    if (!(p.orbs > 0)) return 'No Astral Mount Orbs'
    p.orbs--
    const i = rollOrb(p)
    if (p.mounts.includes(i)) {
      const gold = [50, 100, 200, 350, 450][tierOf(i)]
      p.gold += gold
      return roster[i].name + ' duplicate · +' + gold + ' Gold'
    }
    return unlock(p, i)
  }
  if (action === 'openBox' && p.boxes) {
    p.boxes--
    p.equipped = 0
    return unlock(p, 0)
  }
  if (!Number.isInteger(index)) return 'Select a mount'
  if (action === 'seal' && p.seals[index] > 0) {
    p.seals[index]--
    return unlock(p, rollSeal(index))
  }
  if (action === 'equip' || action === 'summon') {
    if (!p.mounts.includes(index)) return 'Mount not owned'
    if (p.riding !== -1 && action === 'summon') return 'Dismount before changing mounts'
    p.equipped = index
    return 'Equipped · ' + roster[index].name
  }
  if (!atStable(p)) return 'Visit the Stable Master in Haven'
  if (action === 'stable') {
    if (lesson(p) === 'pilot') {
      p.sky = 0
      p.cds[6] = 0
      if (!p.flying) p.riding = -1
      return (
        (p.mounts.some((i) => i >= 6) ? 'Flying mount ready' : 'Trial Stormwing Griffin equipped') +
        ' · F then Space'
      )
    }
    if (claimed(p, 'bridle')) return 'Welcome to the stables'
    if (lesson(p) === 'stable' && (p.straps ?? 0) >= 3) {
      completeOnce(p, 'bridle')
      p.bridle = 2
      return unlock(p, 0)
    }
    if (lesson(p) === 'stable') {
      p.bridle = 1
      return 'First Bridle · Collect 3 straps in Verdant Meadow'
    }
    if (lesson(p) === 'straps') return 'Meadow Bridle Straps · ' + (p.straps ?? 0) + '/3'
    if (!p.bridle) p.bridle = 1
    return p.bridle === 1 ? 'First Bridle · Hunt one meadow beast' : 'Welcome to the stables'
  }
  if (action === 'craftSeal' && p.dragonShards >= 8) {
    p.dragonShards -= 8
    p.seals[2]++
    return '+1 Ancient Dragon Seal'
  }
  if (action === 'buySeal' && [0, 1].includes(index)) {
    const cost = sealPrices[index]
    if (p.gold < cost) return 'Not enough gold'
    p.gold -= cost
    p.seals[index]++
    return '+1 ' + seals[index] + ' Seal'
  }
  const mount = mounts[index]
  if (!mount || p.mounts.includes(index)) return 'Check your collection'
  if (action === 'buyMount' && 'cost' in mount && p.gold >= mount.cost) {
    p.gold -= mount.cost
    return unlock(p, index)
  }
  if (action === 'craftMount') return craft(p, index)
  return 'Insufficient supplies'
}
export function mountLoot(p: Hero, level: number, notify: (text: string) => void) {
  if (p.level < 3) return
  if (lesson(p) === 'straps' && level <= 3) {
    p.straps = (p.straps ?? 0) + 1
    notify(
      p.straps === 3
        ? 'Return to the Stable Master for your Meadow Strider'
        : 'Meadow Bridle Strap · ' + p.straps + '/3',
    )
  } else if (p.bridle === 1 && level <= 3 && p.straps !== 3 && completeOnce(p, 'bridle')) {
    p.bridle = 2
    p.boxes++
    notify('First Bridle complete · Open your Novice Mount Box in Inventory')
  }
  if (level >= 17) {
    const shards = level >= 25 ? 3 : 2
    p.dragonShards += shards
    notify('+' + shards + ' Dragon Shards')
    if (level >= 25 && Math.random() < (level === 30 ? 0.12 : 0.02)) {
      p.cores++
      notify('+1 Ancient Dragon Core')
    }
    return
  }
  if (level === 7) {
    p.dragonShards += 4
    const roll = Math.random()
    if (Math.random() < 0.14) {
      p.cores++
      notify('+1 Ancient Dragon Core')
    }
    if (roll < 0.001) notify(unlock(p, 9))
    else if (roll < 0.003) notify(unlock(p, 8))
    else if (roll < 0.028) notify(unlock(p, 7))
    else if (roll < 0.09) {
      p.seals[2]++
      notify('+1 Ancient Dragon Seal')
    }
    notify('+4 Dragon Shards')
  } else {
    if (Math.random() < 0.09) {
      p.seals[0]++
      notify('+1 Novice Seal')
    }
    if (level === 6) {
      p.dragonShards++
      if (Math.random() < 0.012) {
        p.cores++
        notify('+1 Ancient Dragon Core')
      }
      if (Math.random() < 0.12) {
        p.seals[1]++
        notify('+1 Royal Seal')
      }
      if (Math.random() < 0.005) notify(unlock(p, 6))
    }
    if (Math.random() < 0.008) notify(unlock(p, level < 4 ? 2 : 3))
  }
}

export const signatures = [
  { name: 'Frost Pounce', cd: 9, color: 0x68eaff, desc: 'Lunge forward and chill nearby beasts.' },
  { name: 'Magma Trail', cd: 10, color: 0xff5324, desc: 'Blaze forward, staggering foes in your wake.' },
  { name: 'Quake Stomp', cd: 12, color: 0xebaa66, desc: 'Surge forward with a stunning shockwave.' },
  { name: 'Gale Glide', cd: 10, color: 0xffdb62, desc: 'Rise on a gale and push enemies back.' },
  { name: 'Supernova Dash', cd: 11, color: 0xff70db, desc: 'Dash through foes in cosmic fire.' },
  { name: 'Obsidian Firebreath', cd: 12, color: 0xff2512, desc: 'Channel a searing cone for 2 seconds.' },
  { name: 'Cataclysm Dive', cd: 18, color: 0xff5318, desc: 'Dive and strike in a wide shockwave.' },
  { name: 'Solar Flare Breath', cd: 12, color: 0xffbf31, desc: 'Channel a piercing beam for 2 seconds.' },
  { name: 'Radiant Roar', cd: 22, color: 0xffdf62, desc: 'Radiate light. +25% speed and power for 8s.' },
  { name: 'Feather Sprint', cd: 9, color: 0xffe176, desc: 'Gain speed and power for 3 seconds.' },
  { name: 'Tusk Ram', cd: 10, color: 0xc48655, desc: 'Charge forward and stun targets.' },
  { name: 'Beetle Surge', cd: 8, color: 0xffb838, desc: 'Open the wing cases and surge ahead.' },
  { name: 'Aether Blink', cd: 12, color: 0xb073ff, desc: 'Blink forward in a burst of violet runes.' },
  { name: 'Cinder Swoop', cd: 15, color: 0xff632a, desc: 'Swoop low and slow nearby enemies.' },
  {
    name: 'Starlight Soar',
    cd: 19,
    color: 0x79faff,
    desc: 'Glide at high speed with 6 seconds of starlight.',
  },
]
export const mountSkills: number[][] = [
  [9],
  [10],
  [11],
  [0],
  [1],
  [2],
  [3],
  [4],
  [5, 6],
  [7, 8],
  [12],
  [13],
  [14],
]
export function mountRecipe(p: Profile, i: number) {
  const rare = i >= 8,
    air = i >= 6
  const costs: [string, number, number][] = [
    ['Gold', p.gold, rare ? (i === 8 ? 5000 : 7500) : air ? 1800 : i >= 3 ? 300 : 0],
    ['Mount Shards', p.shards, rare ? 0 : shardCost(i)],
    ['Dragon Shards', p.dragonShards, rare ? 30 : air ? 6 : 0],
    ['Starlight Crystals', p.growth.stars, rare ? 15 : air ? 3 : 0],
    ['Refined Iron', p.growth.iron, rare ? 20 : i >= 3 ? 5 : 0],
    ['Ancient Dragon Cores', p.cores, rare ? 3 : 0],
  ]
  return {
    costs,
    rate: rare ? (i === 8 ? 15 : 10) : air ? 35 : 100,
    ready: costs.every(([, n, v]) => n >= v),
  }
}
export function craft(p: Hero, i: number, roll = Math.random()) {
  if (!atStable(p) || p.level < 3 || !Number.isInteger(i) || !mounts[i] || p.mounts.includes(i))
    return 'Unavailable'
  const { costs, rate, ready } = mountRecipe(p, i)
  if (!ready) return 'Insufficient supplies'
  const [gold, shards, dragon, stars, iron, cores] = costs.map((row) => row[2])
  p.gold -= gold
  p.shards -= shards
  p.dragonShards -= dragon
  p.growth.stars -= stars
  p.growth.iron -= iron
  p.cores -= cores
  if (roll * 100 >= rate) return 'CRAFT FAILED — Materials Consumed'
  unlock(p, i)
  return i >= 8 ? 'CRAFT SUCCESS! LEGENDARY DRAGON AWAKENED!' : 'CRAFT SUCCESS! ' + mounts[i].name
}
