import type { Profile } from '../game.ts'
import { periods, stories, tasks } from '../journal.ts'
import { reconcileCursors } from '../questState.ts'

// Merge only quest evidence in the presentation copy. The authoritative realm
// receives inputs, never counters, reward amounts or a client-authored profile.
export function mergeHunts(into: Profile, from: Profile) {
  if (from.quest > into.quest) {
    into.quest = from.quest
    into.progress = from.progress
  } else if (
    from.quest === into.quest &&
    ([1, 3, 5, 6].includes(into.quest) || (into.quest === 2 && into.growth.legacy))
  ) {
    into.progress = Math.max(into.progress, from.progress)
  }
  if (into.quest === 7) {
    // An explicit re-accept opens a new lap. Never carry six kills into it.
    const previous = into.patrols ?? 0,
      incoming = from.patrols ?? 0
    if (incoming > previous) {
      into.patrols = incoming
      into.patrolActive = from.patrolActive
      into.progress = from.patrolActive ? from.progress : 0
    } else if (incoming === previous && from.quest === 7) {
      if (from.patrolActive) into.patrolActive = true
      into.progress = previous && !into.patrolActive ? 0 : Math.max(into.progress, from.progress)
    }
  }
  const source = from.journal
  if (!into.journal && source) into.journal = structuredClone(source)
  const j = into.journal
  if (!source || !j) return reconcileCursors(into, stories.length, from)
  if (source.stage > j.stage) {
    j.stage = source.stage
    j.count = source.count
    j.accepted = source.accepted
  } else if (source.stage === j.stage && stories[j.stage]?.target) {
    j.count = Math.max(j.count, source.count)
    j.accepted ||= source.accepted
  }
  reconcileCursors(into, stories.length, from)
  const chapter = stories[j.stage]
  if (chapter && into.level >= chapter.level) j.accepted = true
  for (const k of periods) {
    const a = j[k],
      b = source[k]
    if (b.key > a.key) j[k] = structuredClone(b)
    if (a.key !== b.key) continue
    for (const [i, [, event]] of tasks(k, a.level).entries()) {
      if (event !== 'kills' && event !== 'elites') continue
      if (b.counts[event]) a.counts[event] = Math.max(a.counts[event] ?? 0, b.counts[event])
      if (b.claimed.includes(i) && !a.claimed.includes(i)) a.claimed.push(i)
    }
  }
}
