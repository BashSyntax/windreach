import type { Role } from './classes.ts'
import type { Hero, Profile } from './game.ts'

export const tiers = [10, 20, 30] as const
export const resetCost = 50
type Node = readonly [id: string, name: string, effect: string]
type Branch = { name: string; style: string; nodes: readonly [Node, Node, Node] }

// Stable IDs are the only talent data in a character save. Each row is an
// independent choice, so an unspent early tier never blocks a later tier.
export const branches = {
  Warrior: [
    {
      name: 'Vanguard Bulwark',
      style: 'Tank & control',
      nodes: [
        ['fortitude', 'Iron Fortitude', '+15% Max HP and +12% Defense.'],
        ['aegis', 'Golden Aegis', 'Warlord’s Roar grants a 5s shield worth 15% of Max HP.'],
        [
          'quake',
          'Seismic Guard',
          'Hits cut skill cooldowns by 0.5s once per second. Leap gains an 8m shockwave and +25% damage.',
        ],
      ],
    },
    {
      name: 'Berserker Ravager',
      style: 'Offense & sustain',
      nodes: [
        ['bloodlust', 'Bloodlust', '+12% Attack and +6% Lifesteal.'],
        ['rend', 'Crimson Edge', 'Cleave and other offensive skills gain +20% Crit Rate.'],
        ['frenzy', 'Battle Frenzy', 'Below 60% HP, gain +25% Attack Speed and +10% Lifesteal.'],
      ],
    },
  ],
  Archer: [
    {
      name: 'Deadeye Marksman',
      style: 'Precision & burst',
      nodes: [
        ['aim', 'Steady Aim', '+15% Crit Damage and +10% Attack.'],
        [
          'opening',
          'Execution Opening',
          'Charged arrows and Piercing Gale deal +30% damage to targets above 50% HP.',
        ],
        [
          'deadeye',
          'Golden Flight',
          'Every third basic attack pierces and always crits for +25% damage, even between combos.',
        ],
      ],
    },
    {
      name: 'Gale Ranger',
      style: 'Speed & multi-shot',
      nodes: [
        ['stride', 'Wind Stride', '+12% Attack Speed and +8% Move Speed.'],
        [
          'split',
          'Split Wind',
          'Basic attacks, Arrow Rain and Tempest Barrage have a 30% chance to fire a second arrow for 50% damage.',
        ],
        [
          'tailwind',
          'Tailwind',
          'Gale Vault and Piercing Gale cut other skill cooldowns by 1.5s and grant +12% Evasion for 4s.',
        ],
      ],
    },
  ],
  Mage: [
    {
      name: 'Pyromancer',
      style: 'Burn & area burst',
      nodes: [
        ['inferno', 'Inferno', '+14% Skill Damage and +15% area radius.'],
        ['scorch', 'Scorch Burn', 'Offensive spells burn enemies for 20% extra fire damage over 3s.'],
        [
          'blast',
          'Ember Blast',
          'Critical spells explode, dealing 30% of the hit to other enemies within 3m.',
        ],
      ],
    },
    {
      name: 'Frost Archon',
      style: 'Control & sustain',
      nodes: [
        ['reservoir', 'Glacial Reservoir', '−15% skill cooldowns and +100 Max MP.'],
        ['chill', 'Chill', 'Offensive spells slow enemy movement and attacks by 30% for 3s.'],
        ['flow', 'Arcane Flow', 'Casting a skill restores 4% of Max HP and 6% of Max MP.'],
      ],
    },
  ],
  Assassin: [
    {
      name: 'Shadow Burst',
      style: 'Critical finishers',
      nodes: [
        ['precision', 'Keen Blades', '+12% Crit Rate and +18% Crit Damage.'],
        ['ambush', 'Ambush', 'After Shadow Step, your next strike within 3s always crits.'],
        ['echo', 'Shadow Echo', 'Each critical hit instantly strikes again for 25% damage.'],
      ],
    },
    {
      name: 'Bloodblade Phantom',
      style: 'Evasion & drain',
      nodes: [
        ['siphon', 'Phantom Thirst', '+10% Evasion and +8% Lifesteal.'],
        ['riposte', 'Evade Counter', 'Evading a strike heals 5% of Max HP and grants +15% Attack for 4s.'],
        [
          'bleed',
          'Crimson Bleed',
          'Dagger finishers bleed for 25% extra damage over 3s. Each tick triggers Lifesteal.',
        ],
      ],
    },
  ],
} as const satisfies Record<Role, readonly [Branch, Branch]>

export type Talent = (typeof branches)[Role][number]['nodes'][number][0]
export const has = (p: Profile, id: Talent) => p.selectedTalents?.includes(id) ?? false
export const choice = (p: Profile, tier: number) =>
  branches[p.role].find((branch) => has(p, branch.nodes[tier][0]))
export const unspent = (p: Profile) => tiers.some((level, i) => p.level >= level && !choice(p, i))

export function readTalents(p: Profile) {
  if (!Array.isArray(p.selectedTalents)) return []
  const ids: Talent[] = []
  for (const [i, level] of tiers.entries()) {
    const node = choice(p, i)?.nodes[i]
    if (node && p.level >= level) ids.push(node[0])
  }
  return ids
}

export function selectTalent(h: Hero, id: string) {
  for (const branch of branches[h.role]) {
    const i = branch.nodes.findIndex((node) => node[0] === id)
    if (i < 0) continue
    if (h.level < tiers[i]) return 'Requires Lv ' + tiers[i]
    if (choice(h, i)) return 'Reset talents to change this tier'
    h.selectedTalents = [...(h.selectedTalents ?? []), branch.nodes[i][0]]
    h.selectedTalents = readTalents(h)
    return ''
  }
  return 'Invalid talent'
}

export function resetTalents(h: Hero, expected: string) {
  if (!h.selectedTalents?.length || h.selectedTalents.join() !== expected) return 'Check selected talents'
  if (h.gold < resetCost) return 'Not enough gold'
  h.gold -= resetCost
  h.selectedTalents = []
  clearTalentEffects(h)
  return ''
}

export type TalentRun = {
  shield?: number
  guard?: number
  arrows?: number
  evasion?: number
  ambush?: number
  counter?: number
}

export function clearTalentEffects(h: Hero) {
  if (h.talentRun?.shield) h.ward = 0
  delete h.talentRun
}

export function tickTalents(h: Hero, dt: number) {
  const run = h.talentRun
  if (!run) return
  const remain = (time: number) => (time - dt > 1e-8 ? time - dt : 0)
  if (run.shield) {
    run.shield = remain(run.shield)
    if (!run.shield) h.ward = 0
  }
  if (run.guard) run.guard = remain(run.guard)
  if (run.evasion) run.evasion = remain(run.evasion)
  if (run.ambush) run.ambush = remain(run.ambush)
  if (run.counter) run.counter = remain(run.counter)
}

export const moveFactor = (p: Profile) => (has(p, 'stride') ? 1.08 : 1)
export const radiusFactor = (p: Profile) => (has(p, 'inferno') ? 1.15 : 1)
export const skillDamage = (p: Profile) => (has(p, 'inferno') ? 1.14 : 1)
export const skillCooldown = (p: Profile, base: number, rank: number) =>
  base * (1 - 0.025 * Math.max(0, rank - 1)) * (has(p, 'reservoir') ? 0.85 : 1)
export const frenzied = (p: Profile & { hp?: number }, max: number) =>
  has(p, 'frenzy') && p.hp !== undefined && p.hp < max * 0.6
