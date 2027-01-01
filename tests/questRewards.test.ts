import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { registry } from '../server/characters.ts'
import { Realm, starter, still, profile, patrolComplete } from '../src/game.ts'
import { claimed } from '../src/questState.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { Assist } from '../src/assist.ts'
import { objectives } from '../src/ui/questTracker.ts'
import { town } from '../src/world/land.ts'
import { stories } from '../src/journal.ts'

const receipts = (r: Realm) => r.events.flatMap((e) => (e.questReward ? [e.questReward] : []))

test('Fifth Meadow kill pays in the field, clears movement, pins Forge and survives a SQLite round trip', () => {
  const r = new Realm(),
    p = r.join('r', { ...starter('Lyra'), level: 2, xp: 125, quest: 1, progress: 4 })
  const m = r.foes.find((f) => f.level === 1)!
  Object.assign(p, { x: m.x, z: m.z + 2, y: m.y })
  const auto = new Assist()
  const nav = new QuestNavigator(auto, {
    mount() {},
    interact() {
      assert.fail('Unexpected NPC visit')
    },
    announce() {},
    select() {},
  })
  nav.start(p)
  nav.tick(0.025, p, [m], still())
  assert.ok(nav.active && auto.enabled)
  const { x, z } = p
  r.hit(p, m, 0, 0, 10000)
  nav.checkCompletion(p)
  assert.ok(!nav.active && !auto.enabled && !auto.target && !nav.destination)
  assert.equal(nav.report, -1)
  assert.ok(claimed(p, 'meadow'))
  assert.equal(objectives(p)[0].name, 'Art of the Forge')
  const [award] = receipts(r)
  assert.deepEqual([award.name, award.xp, award.gold, award.levelUp], ['Verdant Meadow Hunt', 65, 15, true])
  assert.deepEqual(award.stacks, [
    { id: -1, qty: 5 },
    { id: -3, qty: 3 },
  ])
  assert.equal(award.gear.length, 1)
  assert.deepEqual([award.gear[0].slot, award.gear[0].tier], [0, 1])
  assert.deepEqual([p.x, p.z, p.level, p.xp], [x, z, 3, 14])
  for (let i = 0; i < 40; i++) {
    const motion = still()
    nav.tick(0.025, p, r.foes, motion)
    assert.equal(Math.hypot(motion.x, motion.z), 0)
  }
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('create table profiles(token text primary key,data text not null)')
    db.prepare('insert into profiles values (?,?)').run(
      'r',
      JSON.stringify({ version: 2, profile: profile(p) }),
    )
    const other = new Realm(),
      restored = other.join('r', registry(db).registered('r')!)
    other.advance(restored, 1)
    assert.deepEqual(
      [restored.quest, restored.gold, restored.xp, restored.growth.stones],
      [2, p.gold, p.xp, p.growth.stones],
    )
    assert.equal(receipts(other).length, 0)
  } finally {
    db.close()
  }
})
test('One kill queues separate Meadow, retroactive Forge and daily rewards without double-counting drops', () => {
  const r = new Realm(),
    p = r.join('r', { ...starter(), quest: 1, progress: 4 })
  p.growth.gear[0].plus = 1
  p.journal!.Daily.counts.kills = 3
  const m = r.foes.find((f) => f.level === 1)!
  Object.assign(p, m.home)
  r.hit(p, m, 0, 0, 10000)
  const daily = 'Daily:' + p.journal!.Daily.key + ':0'
  const results = receipts(r)
  assert.deepEqual(
    results.map((r) => r.id),
    ['meadow', 'forge', daily],
  )
  assert.deepEqual(
    results.map((r) => [r.xp, r.gold]),
    [
      [65, 15],
      [160, 15],
      [35, 12],
    ],
  )
  assert.deepEqual(
    results.map((r) => r.gear.map((g) => g.slot)),
    [[0], [4], []],
  )
  assert.equal(p.orbs, 1)
  r.act('r', 'journal', daily)
  r.reconcile(p)
  assert.equal(receipts(r).length, 3)
  assert.equal(p.orbs, 1)
  assert.ok(!objectives(p).some((q) => q.key === 'Daily:0'))
})
test('Patrol remains retired through unrelated kills and only manual acceptance opens the next lap', () => {
  const r = new Realm(),
    p = r.join('r', { ...starter(), level: 9, quest: 7, progress: 5 })
  for (const m of r.foes.slice(0, 2)) {
    Object.assign(p, m.home)
    r.hit(p, m, 0, 0, 10000)
  }
  assert.equal(p.patrols, 1)
  assert.ok(patrolComplete(p))
  assert.ok(!objectives(p).some((q) => q.name === 'Frontier Patrol'))
  assert.deepEqual(
    receipts(r).map((q) => [q.id, q.xp, q.gold]),
    [['patrol:1', 170, 15]],
  )
  Object.assign(p, town[0])
  r.act('r', 'acceptPatrol')
  assert.equal(objectives(p)[0].name, 'Frontier Patrol')
  for (let i = 0; i < 6; i++) r.advance(p, 7)
  assert.equal(receipts(r).at(-1)?.id, 'patrol:2')
})
test('A level gate activates a dispatch on the spot but dialogue still owns its reward', () => {
  const r = new Realm(),
    p = r.join('r', { ...starter(), level: 9, quest: 7, patrols: 1 })
  assert.ok(!objectives(p).some((o) => o.key === 'story'))
  r.award(p, 900, 0)
  assert.ok(p.journal?.accepted)
  assert.equal(objectives(p)[0].name, stories[0].name)
  Object.assign(p, { x: stories[0].region.x, z: stories[0].region.z })
  r.step(0.025)
  assert.equal(receipts(r).length, 0)
  r.act(p.id, 'journal', 'report:0')
  r.act(p.id, 'journal', 'report:0')
  const [reward] = receipts(r)
  assert.deepEqual([reward.id, reward.gold, reward.xp], ['zone:0', stories[0].gold, stories[0].xp])
  assert.deepEqual(reward.stacks, [
    { id: -5, qty: 1 },
    { id: -14, qty: 1 },
  ])
  assert.equal(objectives(p)[0].name, stories[1].name)
  assert.equal(p.journal.stage, 1)
  assert.ok(p.journal.accepted)
})
test('War Preparations reports the actual grant, including duplicates converted to shards', () => {
  for (const owned of [true, false]) {
    const r = new Realm()
    r.join('r', { ...starter(), quest: 5, potions: 6, level: 7, mounts: owned ? [5] : [] })
    const [award] = receipts(r)
    assert.equal(award.id, 'war')
    assert.deepEqual(award.mounts, owned ? [] : [5])
    assert.deepEqual(
      award.stacks.map((s) => s.id),
      owned ? [-2, -9, -11] : [-2, -9],
    )
    assert.equal(award.gear[0].slot, 3)
  }
})
test('First Bridle reports ownership once only after Stable Master hands over the reward', () => {
  const r = new Realm(),
    h = r.join('p', { ...starter(), level: 3, quest: 3, bridle: 1, straps: 3 })
  assert.equal(receipts(r).length, 0)
  Object.assign(h, town[2])
  r.act(h.id, 'stable')
  r.act(h.id, 'stable')
  assert.deepEqual(
    receipts(r).map((q) => [q.id, q.mounts]),
    [['bridle', [0]]],
  )
  assert.match(objectives(h)[0].name, /Saddle Up/)
})

test('An independent First Bridle unlock can grant a box without replacing the active campaign', (t) => {
  // A Novice Seal can drop during the same mountLoot call as the quest box.
  t.mock.method(Math, 'random', () => 0.5)
  const r = new Realm(),
    h = r.join('p', { ...starter(), level: 2, quest: 2 })
  const bridle = () => objectives(h).some((q) => q.key === 'bridle')
  assert.ok(!bridle())
  r.award(h, 200, 0)
  assert.ok(bridle())
  Object.assign(h, town[2])
  r.act(h.id, 'stable')
  const m = r.foes.find((f) => f.level === 1)!
  Object.assign(h, m.home)
  r.hit(h, m, 0, 0, 10000)
  assert.equal(h.boxes, 1)
  assert.deepEqual(
    receipts(r).map((r) => r.stacks),
    [[{ id: -7, qty: 1 }]],
  )
  assert.ok(!bridle())
  assert.equal(objectives(h)[0].name, 'Art of the Forge')
})
