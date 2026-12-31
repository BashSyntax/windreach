import test from 'node:test'
import assert from 'node:assert/strict'
import { Assist } from '../src/assist.ts'
import { mergeHunts } from '../src/backend/questMerge.ts'
import { SupabaseRealtimeTransport } from '../src/backend/realtime.ts'
import type { SupabaseStorageProvider } from '../src/backend/storage.ts'
import { Realm, profile, starter, patrolComplete, still, type Hero, type Profile } from '../src/game.ts'
import { stories, tasks } from '../src/journal.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { claimed } from '../src/questState.ts'
import { floorAt } from '../src/world/land.ts'
import { storyHunt, contractHunt } from '../src/questHunt.ts'
import { objectives } from '../src/ui/questTracker.ts'

import { cases, objective, type Entry } from './huntCases.ts'
function assertComplete(h: Profile, entry: Entry, id: string) {
  if (entry.cycle) {
    const [k, i] = entry.cycle,
      c = h.journal![k],
      [, event, total] = tasks(k, c.level)[i]
    assert.ok(c.claimed.includes(i))
    assert.ok(c.counts[event]! >= total)
  } else if (entry.campaign === 7) assert.ok(patrolComplete(h))
  else assert.ok(claimed(h, id))
  if (entry.stage !== undefined) {
    assert.equal(h.journal?.stage, entry.stage + 1)
    assert.equal(h.journal?.count, 0)
    if (stories[entry.stage + 1]) assert.ok(h.journal?.accepted)
  }
  if (entry.campaign !== undefined && entry.campaign !== 7) assert.ok(h.quest > entry.campaign)
}

for (const entry of cases)
  test('25s reply behind final kill · ' + entry.name, async (t) => {
    const data = { ...starter(), level: 30, quest: 7, patrols: 1, trail: 3, bridle: 2, mounts: [0] }
    const id = objective(entry, data)
    const client = new SupabaseRealtimeTransport(
      { selected: { token: 'hunter' }, version: 1 } as unknown as SupabaseStorageProvider,
      () => {},
    )
    Object.assign(globalThis, { document: { hidden: false }, localStorage: {} })
    t.after(() => {
      client.close()
      Reflect.deleteProperty(globalThis, 'document')
      Reflect.deleteProperty(globalThis, 'localStorage')
    })
    const realm = client['realm'],
      h = (client['hero'] = realm.join('hunter', data))
    const foe = realm.foes.find((f) => (entry.campaign === 6 ? f.boss : f.level === entry.level))!
    assert.ok(foe)
    Object.assign(h, foe.home, { y: foe.y })
    const auto = new Assist(),
      nav = new QuestNavigator(auto, {
        mount() {},
        select() {},
        announce() {},
        interact() {
          assert.fail('unexpected visit to town')
        },
      })
    if (entry.cycle) nav.startHunt(h, contractHunt(h, ...entry.cycle)!)
    else if (entry.stage !== undefined) nav.startHunt(h, storyHunt(entry.stage)!)
    else nav.start(h, 'slay')
    nav.tick(0.025, h, [foe], still())
    const old = structuredClone(realm.snapshot())
    client['jwt'] = 'local'
    client['runs'] = [[1000, still(), []]]
    let send!: (r: Response) => void
    client['post'] = () =>
      new Promise<Response>((r) => {
        send = r
      })
    const saving = client['poll']()
    const { x, z } = h
    client['steps'] = 1
    realm.hit(h, foe, 0, 0, 100000)
    nav.checkCompletion(h)
    const paid = structuredClone(profile(h))
    const receipts = realm.events.filter((e) => e.questReward?.id === id)
    assert.equal(receipts.length, 1)
    assert.ok(receipts[0].questReward!.xp && receipts[0].questReward!.gold)
    assertComplete(h, entry, id)
    send(Response.json({ frame: old, version: 2, messages: [] }))
    await saving
    assert.equal(client.store.version, 2)
    assertComplete(h, entry, id)
    assert.deepEqual([h.gold, h.xp], [paid.gold, paid.xp])
    assert.ok(!nav.active && !auto.enabled && !nav.destination && !auto.target)
    assert.equal(nav.report, -1)
    for (let i = 0; i < 40; i++) {
      const motion = still()
      nav.tick(0.025, h, realm.foes, motion)
      assert.equal(Math.hypot(motion.x, motion.z), 0)
    }
    assert.deepEqual([h.x, h.z], [x, z])
    if (entry.stage !== undefined && stories[entry.stage + 1])
      assert.ok(objectives(h).some((o) => o.name === stories[entry.stage! + 1].name))
    if (entry.cycle) assert.ok(!objectives(h).some((o) => o.key === entry.cycle?.join(':')))
    // Both arrival orders, including a response with no outstanding local ticks.
    const behind = structuredClone(profile(old.heroes[0]))
    mergeHunts(behind, paid)
    assertComplete(behind, entry, id)
    mergeHunts(paid, profile(old.heroes[0]))
    assertComplete(paid, entry, id)
    // A save or a claim click at exactly the target must use the same single receipt.
    const saved = structuredClone(profile(old.heroes[0]))
    if (entry.stage !== undefined) saved.journal!.count++
    else if (entry.cycle) {
      const [k, i] = entry.cycle,
        c = saved.journal![k],
        [, event] = tasks(k, c.level)[i]
      c.counts[event]!++
    } else saved.progress++
    const recovered = new Realm(),
      again = recovered.join('hunter', saved)
    recovered.reconcile(again)
    if (entry.stage !== undefined || entry.cycle)
      recovered.act(again.id, 'journal', entry.cycle ? id : 'report:' + entry.stage)
    assertComplete(again, entry, id)
    assert.equal(recovered.events.filter((e) => e.questReward?.id === id).length, 1)
  })

test('a paid ticket overrides stale active cursors without paying a second time', () => {
  const r = new Realm(),
    h = r.join('x', { ...starter(), quest: 1, level: 30, progress: 4 })
  Object.assign(h.journal!, { stage: 1, accepted: true, count: 5 })
  const from = structuredClone(profile(h))
  from.claimedQuestIds!.push('zone:1', 'meadow')
  const gold = h.gold
  mergeHunts(h, from)
  mergeHunts(h, from)
  assert.deepEqual(
    [h.quest, h.progress, h.journal!.stage, h.journal!.count, h.journal!.accepted],
    [2, 0, 2, 0, true],
  )
  assert.equal(h.gold, gold)
  assert.equal(h.claimedQuestIds!.filter((id) => id === 'zone:1').length, 1)
})
test('a manual loot request is rejected above the ground and succeeds after landing', () => {
  const r = new Realm(),
    h = r.join('x', starter())
  const before = h.gold
  h.lootGold = 10
  h.y = floorAt(h.x, h.z) + 22
  r.act('x', 'collect')
  assert.deepEqual([h.gold, h.lootGold], [before, 10])
  h.y = floorAt(h.x, h.z)
  r.act('x', 'collect')
  assert.deepEqual([h.gold, h.lootGold], [before + 10, 0])
})
test('partial counts take max within a single stage, cycle or patrol only', () => {
  const r = new Realm()
  const h = r.join('x', { ...starter(), quest: 7, level: 30, progress: 5 })
  Object.assign(h.journal!, { stage: 5, accepted: true, count: 5 })
  h.journal!.Weekly.counts.kills = 14
  const older = structuredClone(profile(h))
  older.progress = 2
  older.journal!.count = 4
  older.journal!.Weekly.counts.kills = 22
  mergeHunts(h, older)
  assert.deepEqual([h.progress, h.journal!.count, h.journal!.Weekly.counts.kills], [5, 5, 22])
  const newer = structuredClone(profile(h))
  Object.assign(newer, { patrols: 1, patrolActive: true, progress: 1 })
  Object.assign(newer.journal!, { stage: 6, count: 0 })
  Object.assign(newer.journal!.Weekly, { key: '9999-W01', counts: {}, claimed: [] })
  mergeHunts(h, newer)
  mergeHunts(h, older)
  assert.deepEqual([h.progress, h.journal!.count, h.journal!.Weekly.counts.kills], [1, 0, undefined])
})
test('online replay yields the same hits and evades independent of loot rolls', () => {
  const run = () => {
    const r = new Realm(),
      h: Hero = r.join('hunter', { ...starter(), level: 30 })
    h.combatSeed = 1457
    h.grace = 0
    const foe = r.foes[0]
    foe.hp = foe.max = 100000
    for (let i = 0; i < 40; i++) {
      r.hit(h, foe, 0)
      r.hurt(h, foe, 1)
    }
    return [foe.hp, h.hp, r.events.map((e) => e.amount)]
  }
  assert.deepEqual(run(), run())
})
