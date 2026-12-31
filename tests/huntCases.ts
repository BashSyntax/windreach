import { Realm, starter, quests, type Profile } from '../src/game.ts'
import { periods, stories, tasks, reconcileJournal, type Period } from '../src/journal.ts'
import { campaignIds, storyId } from '../src/questState.ts'
export type Entry = {
  name: string
  level: number
  campaign?: number
  stage?: number
  cycle?: [Period, number]
}
export const cases: Entry[] = []
for (const [stage, s] of stories.entries())
  if (s.target) cases.push({ stage, name: s.task, level: s.target })
for (const [campaign, level] of [
  [1, 1],
  [2, 2],
  [3, 4],
  [5, 6],
  [6, 7],
  [7, 1],
])
  cases.push({ campaign, level, name: quests[campaign].name })
for (const k of periods)
  for (const [i, [name, event]] of tasks(k, 30).entries())
    if (event === 'kills' || event === 'elites')
      cases.push({ cycle: [k, i], level: event === 'kills' ? 1 : 16, name })

export function objective({ stage, cycle, campaign }: Entry, p: Profile) {
  if (stage !== undefined) {
    const j = reconcileJournal(p)
    Object.assign(j, { stage, count: stories[stage].total - 1, accepted: true })
    return storyId(stage)
  }
  if (cycle) {
    const [k, i] = cycle,
      c = reconcileJournal(p)[k],
      [, event, total] = tasks(k, c.level)[i]
    c.counts[event] = total - 1
    return k + ':' + c.key + ':' + i
  }
  p.quest = campaign!
  p.progress = quests[p.quest].count - 1
  p.patrols = 0
  if (p.quest === 2) p.growth.legacy = true
  return campaignIds[p.quest] ?? 'patrol:1'
}

// Collect real grant events from isolated fights for the Chrome modal queue.
export function huntReceipts(actor: string) {
  return cases.map((entry) => {
    const realm = new Realm()
    const data = { ...starter(), level: 30, quest: 7, patrols: 1, trail: 3, bridle: 2, mounts: [0] }
    const ticket = objective(entry, data)
    const h = realm.join(actor, data)
    const m = realm.foes.find((f) => (entry.campaign === 6 ? f.boss : f.level === entry.level))!
    Object.assign(h, m.home, { y: m.y })
    realm.hit(h, m, 0, 0, 100000)
    return realm.events.find((e) => e.questReward?.id === ticket)!
  })
}
