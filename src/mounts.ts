import { claimed, completeOnce } from './questState.ts'
import type { Hero, Profile } from './game.ts'
import { town, distance } from './world/land.ts'

export const mounts = [
  { name: 'Meadow Pony', rank: 'C', speed: 35, source: 'First Bridle', cost: 45 },
  { name: 'Timber Boar', rank: 'C', speed: 38, source: 'Stable Master', cost: 60 },
  { name: 'Plains Stag', rank: 'C', speed: 40, source: 'Meadow beasts', cost: 85 },
  { name: 'Dire Frostwolf', rank: 'B', speed: 50, source: 'Ironwood hunts' },
  { name: 'Armored Warhorse', rank: 'B', speed: 52, source: 'Stable Master', cost: 325 },
  { name: 'Gilded Battle Ram', rank: 'B', speed: 54, source: 'War Preparations' },
  { name: 'Storm Gryphon', rank: 'A', speed: 65, source: 'Ironhide elites' },
  { name: 'Shadow Phoenix', rank: 'A', speed: 70, source: 'Titan trophy' },
  { name: 'Skywing Obsidian Dragon', rank: 'S', speed: 85, source: 'Titan · Dragon forge' },
  { name: 'Aurelion Solar Dragon', rank: 'S', speed: 90, source: 'Titan · Dragon forge' },
] as const
// Fixed legacy seal pool. Numeric IDs are permanent save keys.
export const roster = [
  ...mounts,
  { name: 'Embercrest Roc', rank: 'A', speed: 73, source: 'Astral Mount Orb' },
  { name: 'Runestone Drake', rank: 'S', speed: 92, source: 'Astral Mount Orb' },
  { name: 'Celestial Starforged Wyrm', rank: 'M', speed: 98, source: 'Astral Mount Orb' },
] as const
export const rarities = ['Common', 'Rare', 'Epic', 'Legendary', 'Mythic']
export const colors = ['#ceffeb', '#509fff', '#b581ff', '#ffc244', '#ff4067']
export const rates = [52, 30, 13, 4.2, 0.8]
export const tierOf = (i: number) => 'CBASM'.indexOf(roster[i].rank)
export const pools = rates.map((_, t) => roster.map((_, i) => i).filter((i) => tierOf(i) === t))
export function rollOrb(p: Profile, roll = Math.random(), choice = Math.random()) {
  const floor = p.legendPity >= 49 ? 3 : p.epicPity >= 9 ? 2 : 0
  let weight = 0
  const tier = Math.max(
    floor,
    rates.findIndex((v) => (weight += v) > roll * 100),
  )
  p.epicPity = tier >= 2 ? 0 : p.epicPity + 1
  p.legendPity = tier >= 3 ? 0 : p.legendPity + 1
  return pools[tier][Math.floor(choice * pools[tier].length)]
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
    const count = [3, 6, 12, 30, 60][tierOf(i)]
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
        (p.mounts.some((i) => i >= 6) ? 'Flying mount ready' : 'Trial Storm Gryphon equipped') +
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
        ? 'Return to the Stable Master for your Meadow Pony'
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
  { name: 'Frost Dash', cd: 9, color: 0x74eeff, desc: 'Dash and chill nearby beasts.' },
  { name: 'Cavalry Charge', cd: 10, color: 0xffbe53, desc: 'Rush forward and stagger foes.' },
  { name: 'Horn Trample', cd: 12, color: 0xff9239, desc: 'Trample and stun nearby foes.' },
  { name: 'Tempest Gust', cd: 10, color: 0x85efff, desc: 'Blast a cone of wind to push foes back.' },
  { name: 'Cinder Wings', cd: 11, color: 0xff491e, desc: 'Surge forward in a ring of flame.' },
  { name: 'Obsidian Firebreath', cd: 12, color: 0xff2512, desc: 'Channel a searing cone for 2 seconds.' },
  { name: 'Cataclysm Dive', cd: 18, color: 0xff5318, desc: 'Dive and strike in a wide shockwave.' },
  { name: 'Solar Flare Breath', cd: 12, color: 0xffbf31, desc: 'Channel a piercing beam for 2 seconds.' },
  { name: 'Radiant Roar', cd: 22, color: 0xffdf62, desc: 'Radiate light. +25% speed and power for 8s.' },
  { name: 'Meadow Sprint', cd: 9, color: 0xaaffbb, desc: 'Gain speed and power for 3s.' },
  { name: 'Tusk Bash', cd: 10, color: 0xff9955, desc: 'Bash and stun nearby foes.' },
  { name: 'Nimble Leap', cd: 8, color: 0xccff77, desc: 'Leap forward to escape.' },
  { name: 'Ash Cyclone', cd: 12, color: 0xff6700, desc: 'Scorch foes within 10m.' },
  { name: 'Rune Pulse', cd: 15, color: 0x77ffcf, desc: 'Slow foes within 14m.' },
  { name: 'Prismatic Nova', cd: 19, color: 0xff3377, desc: 'Burst in a 16m radius and empower for 6s.' },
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
