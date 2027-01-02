import type { Role } from './classes.ts'
import type { Profile } from './game.ts'
import { branches } from './talents.ts'
import { claimed } from './questState.ts'
import type { Hunt } from './questHunt.ts'
import { regions } from './world/frontier.ts'

export const mentors = [
  { name: 'Haven Caretaker', x: -8, z: 11 },
  { name: 'Grandmaster Instructor', x: 7, z: -10 },
] as const
export const companion = { id: 'companion', name: 'A Loyal Companion' } as const
export const ascension = { id: 'ascension', name: 'Ascension of the Master' } as const
export const trial: Hunt = {
  goal: regions[2],
  name: 'Astral foes',
  total: 5,
  matches: (f) => !f.room && regions[2].levels.includes(f.level),
  count: (p) => (p.advancedJobId ? undefined : p.trialKills),
}

export function levelQuests(p: Profile) {
  const quests = []
  if (p.level >= 4 && !claimed(p, companion.id))
    quests.push({
      ...companion,
      task: p.metCaretaker ? 'Open Pets & summon a companion (0/1)' : 'Meet the Haven Caretaker',
      goal: p.metCaretaker ? undefined : mentors[0],
      action: p.metCaretaker ? 'Open Pets' : 'Visit Caretaker',
    })
  if (p.level >= 30 && !p.advancedJobId && !claimed(p, ascension.id)) {
    const ready = p.trialKills === trial.total,
      started = p.trialKills !== undefined
    quests.push({
      ...ascension,
      task: ready
        ? 'Choose your Expert Job'
        : started
          ? 'Astral foes · ' + p.trialKills + '/5'
          : 'Meet the Grandmaster',
      goal: ready ? undefined : started ? trial.goal : mentors[1],
      action: ready ? 'Choose Expert Job' : started ? 'Auto-Hunt' : 'Visit Grandmaster',
    })
  }
  return quests
}

// The save key and the class restriction are independent. Names and emblem
// IDs come from the corresponding branch so the screens cannot drift apart.
export const paths = {
  Warrior: [
    {
      id: 'vanguard',
      style: 'Shielded Tank & Shockwave Bruiser',
      stat: 'Max HP',
      lore: 'Stand where the line would break.',
    },
    {
      id: 'berserker',
      style: 'High-Crit Frenzy & Lifesteal',
      stat: 'Lifesteal',
      lore: 'Feed the fury with every strike.',
    },
  ],
  Archer: [
    {
      id: 'deadeye',
      style: 'Sniper Crit Burst & Piercing Arrows',
      stat: 'Crit Rate',
      lore: 'Find the gap in any guard.',
    },
    {
      id: 'gale',
      style: 'Rapid Multi-Shot & Evasion',
      stat: 'Attack Speed',
      lore: 'Outrun the wind that bears your arrows.',
    },
  ],
  Mage: [
    {
      id: 'pyromancer',
      style: 'Scorch Burn & Explosive AoE',
      stat: 'Crit Rate',
      lore: 'Wake the fire beneath the mountain.',
    },
    {
      id: 'frost',
      style: 'Chill Control & Cooldown Mastery',
      stat: 'Max Mana',
      lore: 'Hold a winter in the palm of your hand.',
    },
  ],
  Assassin: [
    {
      id: 'shadow',
      style: 'Guaranteed Ambush Crits & Shadow Echo',
      stat: 'Crit Damage',
      lore: 'Strike once and let the shadows answer.',
    },
    {
      id: 'bloodblade',
      style: 'High Evasion Counter & Crimson Bleed',
      stat: 'Evasion',
      lore: 'Turn a narrow escape into a killing blow.',
    },
  ],
} as const
export type JobId = (typeof paths)[Role][number]['id']
export type Advancement = {
  metCaretaker?: boolean
  trialKills?: number
  advancedJobId?: JobId
}
const jobs = (Object.keys(paths) as Role[]).flatMap((role) =>
  paths[role].map((path, i) => ({ ...branches[role][i], ...path, role })),
)
export const expertTitles = jobs.map(({ id, name, role }) => ({
  id,
  name: 'Expert ' + name.split(' ')[0],
  hint: 'Advance to ' + name,
  goal: 1,
  progress: (p: Profile) => Number(p.advancedJobId === id && p.role === role),
}))
export function jobFor(role: Role, id: unknown) {
  if (id) return jobs.find((job) => job.id === id && job.role === role)
}
export function jobName(p: Pick<Profile, 'role' | 'advancedJobId'>) {
  return jobFor(p.role, p.advancedJobId)?.name ?? p.role
}
export function restoreAdvancement(p: Profile) {
  if (p.level < 30 || !jobFor(p.role, p.advancedJobId)) delete p.advancedJobId
  if (p.level < 30 || !Number.isInteger(p.trialKills) || p.trialKills! < 0 || p.trialKills! > trial.total)
    delete p.trialKills
}
