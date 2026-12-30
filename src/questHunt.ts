import type { Foe, Hero } from './game.ts'
import { recurringTarget, stories, tasks, type Period } from './journal.ts'
import { species } from './world/frontier.ts'
import type { Point } from './world/land.ts'

// Resolve against the current hero on every tick. Checkpoints replace journal objects.
export type Hunt = {
  goal: Point
  name: string
  total: number
  matches: (f: Foe) => boolean
  count: (p: Hero) => number | undefined
  turnIn?: boolean
  prerequisite?: boolean
}

export function storyHunt(stage: number): Hunt | undefined {
  const s = stories[stage]
  if (!s?.target) return
  return {
    goal: s.objectiveTarget,
    name: species[s.target]!.name,
    total: s.total,
    turnIn: true,
    matches: (f) => f.level === s.target,
    count: (p) => (p.journal?.stage === stage ? (p.journal.accepted ? p.journal.count : -1) : undefined),
  }
}
export function contractHunt(p: Hero, k: Period, i: number): Hunt | undefined {
  const j = p.journal
  if (!j) return
  const c = j[k],
    [name, event, total] = tasks(k, c.level)[i]
  const goal = recurringTarget(j, k, i)
  const archon = goal.speciesId === 30
  if (!archon && event !== 'kills' && event !== 'elites') return
  const key = c.key
  return {
    goal,
    name: archon ? species[30]!.name : name,
    total: archon ? 1 : total,
    prerequisite: archon && (c.counts[event] ?? 0) < total,
    matches: (f) => (archon ? f.level === 30 : event === 'elites' ? !!species[f.level]?.elite : !f.boss),
    count: (hero) => {
      const cycle = hero.journal?.[k]
      if (!cycle || cycle.key !== key || cycle.claimed.includes(i)) return
      return cycle.counts[archon ? 'archon' : event] ?? 0
    },
  }
}
