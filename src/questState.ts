import type { Profile } from './game.ts'

// Stable save keys. The old and current campaigns share the same reward slots.
export const campaignIds = ['awakening', 'meadow', 'forge', 'ironwood', undefined, 'war', 'titan'] as const
export const milestones = [
  { id: 'bridle', name: 'First Bridle' },
  { id: 'saddle-up', name: 'Saddle Up · Ground Mount Mastery' },
  { id: 'prepare-titan', name: 'Prepare for Titan’s Sanctum' },
] as const
export const storyId = (stage: number) => 'zone:' + stage
export const claimed = (p: Profile, id: string) => !!p.claimedQuestIds?.includes(id)
export function completeOnce(p: Profile, id: string) {
  if (claimed(p, id)) return false
  ;(p.claimedQuestIds ??= []).push(id)
  return true
}

// Slot 4 was the aerial trial. Never renumber subsequent saved quests or
// manufacture a receipt for a retired quest.
export function retireFlight(p: Profile) {
  if (p.quest === 4) {
    p.quest = 5
    p.progress = 0
  }
  delete p.sky
  for (const field of ['activeQuests', 'trackedQuests'] as const) {
    const entries = p[field]
    if (Array.isArray(entries))
      p[field] = entries.filter((row) => {
        const id = typeof row === 'object' && row && 'id' in row ? row.id : row
        return id !== 'flight' && id !== 'prepare-flight' && id !== 4 && id !== '4'
      })
  }
}

export function reconcileLevels(p: Profile) {
  if (p.growth.legacy) return
  if (p.quest >= 6 && p.level >= 7) completeOnce(p, 'prepare-titan')
}

// A durable receipt takes precedence over an older campaign or chapter cursor.
export function reconcileCursors(p: Profile, chapters: number, other?: Profile) {
  for (let i = 0; i < campaignIds.length; i++) {
    const id = campaignIds[i]
    if (!id) {
      if (p.quest === i) retireFlight(p)
      continue
    }
    if (other && claimed(other, id)) completeOnce(p, id)
    if (i < p.quest) completeOnce(p, id)
    else if (i === p.quest && claimed(p, id)) {
      p.quest++
      p.progress = 0
    }
  }
  const j = p.journal
  if (j)
    for (let i = 0; i < chapters; i++) {
      if (other && claimed(other, storyId(i))) completeOnce(p, storyId(i))
      if (i < j.stage) completeOnce(p, storyId(i))
      else if (i === j.stage && claimed(p, storyId(i))) {
        j.stage++
        j.count = 0
        j.accepted = false
      }
    }
}

// Only use durable evidence. A pony or a seal can also come from unrelated loot.
export function reconcileClaims(p: Profile, chapters: number) {
  reconcileCursors(p, chapters)
  if (p.bridle === 2) completeOnce(p, 'bridle')
  if (claimed(p, 'bridle')) {
    p.bridle = 2
    // A paid bridle yields either a box or permanent ownership. Recover a
    // missing entitlement directly, without a second unlock or duplicate shards.
    if (!p.boxes && !p.mounts.length) {
      p.mounts.push(0)
      p.equipped = 0
    }
  }
  if (!p.growth.legacy) {
    if ((p.trail ?? 0) >= 3 || p.sky !== undefined || p.quest > 4 || (p.quest === 3 && p.progress > 0))
      completeOnce(p, 'saddle-up')
    if (claimed(p, 'saddle-up')) p.trail = 3
    if (p.quest || p.progress) completeOnce(p, 'elder-gift')
    if (!p.quest && claimed(p, 'elder-gift')) p.progress = 1
    reconcileLevels(p)
  }
}
