import { lifeSave, lifeQuests, hearth, piers, reelTime } from '../src/lifeSkills.ts'
import { floorAt } from '../src/world/land.ts'
import { mentors } from '../src/advancement.ts'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  Realm,
  needed,
  profile,
  starter,
  questRegistry,
  questFor,
  patrolComplete,
  replaceProfile,
  type Hero,
} from '../src/game.ts'
import {
  calendar,
  creditStory,
  stories,
  tasks,
  record,
  reconcileJournal,
  payout,
  claim,
} from '../src/journal.ts'
import { claimed } from '../src/questState.ts'
import { lesson, mountLoot, trail } from '../src/mounts.ts'
import { town, meadow } from '../src/world/land.ts'
import type { Saved } from '../src/backend/protocol.ts'
import { database } from './postgres.ts'

let db: Awaited<ReturnType<typeof database>>
before(async () => {
  db = await database()
})
after(async () => {
  await db?.close()
})
const registry = questRegistry()
test('unique keys for all reward slots', () => {
  assert.equal(new Set(registry.map((q) => q.id)).size, registry.length)
  assert.ok(registry.every((q) => q.id && q.cadence))
})
function rewards(h: Hero) {
  return structuredClone([
    h.level,
    h.xp,
    h.gold,
    h.orbs,
    h.greater,
    h.potions,
    h.seals,
    h.shards,
    h.mounts,
    h.growth.stars,
    h.growth.stones,
    h.growth.gear.map((g) => g.id),
    h.journal?.Weekly.counts.daily,
    h.journal?.Monthly.counts.weekly,
  ])
}
for (const [i, q] of registry.entries())
  test(q.cadence + ' · ' + q.name, async () => {
    const uid = crypto.randomUUID()
    await db.query('insert into auth.users values($1,false)', [uid])
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
    const save = (await db.query<{ s: Saved }>("select rpc_create_character($1,'warrior') s", ['Hero' + i]))
      .rows[0].s
    const r = new Realm(),
      p = { ...save.profile, level: 30, mounts: [0], equipped: 0 }
    r.foes = []
    if (q.kind === 'campaign') {
      p.quest = q.index
      if (q.index >= 3) p.trail = 3
      if (q.index === 7) p.patrols = 1
    } else if (q.kind === 'zone') reconcileJournal(p).stage = q.index
    else if (q.kind === 'milestone') {
      p.quest = q.id === 'prepare-titan' ? 6 : 3
      if (q.id === 'bridle') {
        p.mounts = []
        p.equipped = -1
      }
      if (p.quest > 3) {
        p.trail = 3
        p.level = 6
      }
    }
    if (q.kind === 'life') p.claimedQuestIds = lifeQuests.slice(0, q.index).map((s) => s.id)
    const h = r.join(save.id, p)
    let retry = (world: Realm, hero: Hero) => world.reconcile(hero)
    let expectedXP = 0
    if (q.kind === 'life') {
      retry = (world, hero) => {
        if (claimed(hero, q.id))
          return world.act(hero.id, 'gather', 'life:' + ['reel', 'brew:0', 'use:4'][q.index])
        const site = q.index ? hearth : piers[0]
        Object.assign(hero, { x: site.x, z: site.z, y: floorAt(site.x, site.z) })
        hero.life = lifeSave()
        if (!q.index) {
          world.act(hero.id, 'gather', 'life:fish')
          const a = hero.activity
          assert.ok(a?.kind === 'fish')
          for (let j = 0; j < Math.round((a.wait + a.center * reelTime) * 40); j++) world.step(0.025)
          world.act(hero.id, 'gather', 'life:reel')
        } else {
          for (const n of [0, 11, 15, 4]) hero.life.stacks[n] = 1
          world.act(hero.id, 'gather', q.index === 1 ? 'life:brew:0' : 'life:use:4')
        }
        assert.ok(hero.ownedPets.includes(q.pet))
      }
    } else if (q.kind === 'zone') {
      const s = stories[q.index]
      r.act(h.id, 'journal', 'accept:' + q.index)
      Object.assign(h, { x: s.region.x, z: s.region.z })
      for (let n = 0; n < s.total; n++) creditStory(h, s.target)
      retry = (world, hero) => world.act(hero.id, 'journal', 'report:' + q.index)
      expectedXP = s.xp
    } else if (q.kind === 'cycle') {
      const c = h.journal![q.period],
        [, event, n] = tasks(q.period, c.level)[q.index]
      // Seed only this ticket. A monthly kill quota would also finish the
      // shorter daily and weekly hunts on the next reconciliation.
      if (event === 'kills' || event === 'elites') c.counts[event] = n
      else record(h, event, n)
      if (q.period === 'Monthly' && q.index === 3) record(h, 'archon')
      const ticket = q.period + ':' + c.key + ':' + q.index
      retry = (world, hero) => world.act(hero.id, 'journal', ticket)
      expectedXP = payout(q.period, c.level).xp
    } else if (q.kind === 'campaign') {
      expectedXP = questFor(h).xp
      if (q.index === 7) {
        Object.assign(h, town[0])
        r.act(h.id, 'acceptPatrol')
        assert.ok(h.patrolActive)
      }
      if (q.index === 0) {
        Object.assign(h, town[0])
        r.act(h.id, 'elder')
        h.growth.ranks[0] = h.growth.ranks[5] = 1
      } else if (q.index === 2) h.growth.gear[0].plus = 1
      else {
        retry = (world, hero) => world.advance(hero, q.index)
        for (let n = 1; n < questFor(h).count; n++) retry(r, h)
      }
    } else if (q.kind === 'levelCampaign') {
      const pet = q.id === 'companion'
      const { x, z } = mentors[pet ? 0 : 1]
      Object.assign(h, { x, z })
      r.act(h.id, 'mentor', q.id)
      if (pet) {
        assert.ok(h.ownedPets.includes('owl'))
        retry = (world, hero) => world.act(hero.id, 'pet', 'owl')
        expectedXP = 80
      } else {
        assert.equal(h.trialKills, 0)
        h.trialKills = 5
        retry = (world, hero) => world.act(hero.id, 'advanceJob', 'vanguard')
      }
    } else if (q.id === 'bridle') {
      Object.assign(h, town[2])
      r.act(h.id, 'stable')
      for (let n = 0; n < 3; n++) mountLoot(h, 1, () => {})
      retry = (world, hero) => world.act(hero.id, 'stable')
    } else if (q.id === 'saddle-up') {
      expectedXP = 60
      r.act(h.id, 6)
      retry = (world, hero) => {
        for (const point of trail) {
          Object.assign(hero, point)
          world.step(0.025)
        }
      }
    } else {
      assert.ok(lesson(h))
      expectedXP = needed(h.level)
      r.award(h, expectedXP, 0)
    }
    retry(r, h)
    if (q.kind === 'cycle') {
      const c = h.journal![q.period]
      const [, event] = tasks(q.period, c.level)[q.index]
      const count = c.counts[event]
      record(h, event)
      if (!tasks(q.period, c.level).some(([, e], n) => e === event && n !== q.index))
        assert.equal(c.counts[event], count)
      if (q.period === 'Daily') assert.equal(h.journal!.Weekly.counts.daily, 1)
      if (q.period === 'Weekly') assert.equal(h.journal!.Monthly.counts.weekly, 1)
    }
    const paid = rewards(h)
    let xp = h.xp
    for (let lv = p.level; lv < h.level; lv++) xp += needed(lv)
    assert.equal(xp, expectedXP)
    if (q.id === 'bridle') assert.deepEqual(h.mounts, [0])
    if (q.id === 'saddle-up') assert.deepEqual([h.gold, h.seals[0]], [40, 1])
    function check(hero: Hero) {
      assert.deepEqual(rewards(hero), paid)
      if (q.cadence === 'one_time') {
        assert.ok(claimed(hero, q.id))
        if (q.kind === 'life') assert.ok(hero.ownedPets.includes(q.pet))
        if (q.id === 'ascension') assert.equal(hero.advancedJobId, 'vanguard')
        if (q.id === 'companion') assert.equal(hero.activePetId, 'owl')
        assert.notEqual(questFor(hero).name, q.name)
        if (q.kind === 'zone') assert.ok(hero.journal!.stage > q.index)
      } else if (q.kind === 'cycle') assert.ok(hero.journal![q.period].claimed.includes(q.index))
      else assert.ok(patrolComplete(hero))
    }
    check(h)
    retry(r, h)
    const receiptId =
      q.kind === 'cycle'
        ? q.period + ':' + h.journal![q.period].key + ':' + q.index
        : q.id === 'patrol'
          ? 'patrol:' + h.patrols
          : q.id
    const receipts = r.events.flatMap((e) => (e.questReward?.id === receiptId ? [e.questReward] : []))
    assert.equal(receipts.length, 1)
    const [receipt] = receipts
    assert.ok(receipt.name && (receipt.xp || receipt.gold || receipt.unlock || receipt.mounts.length))
    assert.equal(receipt.xp, q.id.startsWith('prepare-') ? 0 : expectedXP)
    for (const point of [town[0], meadow, town[0]]) {
      Object.assign(h, { x: point.x, z: point.z })
      r.act(h.id, 6)
      for (let tick = 0; tick < 340; tick++) r.step(0.025)
      r.reconcile(h)
      check(h)
    }
    const persist = async (data: Saved['profile'], version: number) =>
      db.query('select wind_private.persist($1,$2,$3,$4,0)', [save.id, version, data, town[0]])
    await persist(profile(h), save.version)
    const load = (await db.query<{ s: Saved }>('select wind_private.hydrate($1) s', [save.id])).rows[0].s
    const world = new Realm(),
      again = world.join(save.id, load.profile)
    retry(world, again)
    check(again)
    if (q.kind === 'cycle') {
      const old = again.journal![q.period].key
      const regressed = structuredClone(profile(again))
      regressed.journal![q.period].claimed = []
      await assert.rejects(persist(regressed, load.version), /cycle regression/)
      const end = calendar(Date.now())[q.period].end
      assert.ok(reconcileJournal(again, end - 1)[q.period].claimed.includes(q.index))
      const next = reconcileJournal(again, end)[q.period]
      assert.ok(next.key > old)
      assert.deepEqual(next.claimed, [])
      assert.equal(claim(again, q.period + ':' + old + ':' + q.index, end), undefined)
      reconcileJournal(again, end - 1)
      assert.equal(again.journal![q.period].key, next.key)
      await persist(profile(again), load.version)
    } else if (q.id === 'saddle-up') {
      await assert.rejects(
        persist({ ...profile(again), claimedQuestIds: [] }, load.version),
        /history regression/,
      )
    } else if (q.id === 'patrol') {
      Object.assign(again, town[0])
      world.act(again.id, 'acceptPatrol')
      assert.ok(again.patrolActive)
    }
  })
test('repair stale mastery and campaign cursors without paying, preserve partial trail and clear omitted predictions', () => {
  const r = new Realm()
  for (const data of [
    { quest: 3, progress: 2 },
    { quest: 4, sky: 0 },
    { quest: 3, claimedQuestIds: ['saddle-up'] },
  ]) {
    const h = r.join('a', { ...starter(), level: 5, mounts: [0], trail: 1, ...data })
    assert.equal(h.trail, 3)
    assert.ok(claimed(h, 'saddle-up'))
    assert.deepEqual([h.gold, h.xp, h.seals[0]], [0, 0, 0])
    const saved = structuredClone(profile(h))
    r.reconcile(h)
    assert.deepEqual(profile(h), saved)
  }
  const h = r.join('b', { ...starter(), level: 5, mounts: [0], quest: 3, trail: 2 })
  assert.equal(h.trail, 2)
  assert.equal(lesson(h), 'ride')
  replaceProfile(h, starter())
  assert.equal(h.trail, undefined)
  assert.equal(h.claimedQuestIds, undefined)
})

test('prediction waits at the last marker without paying or displaying completion', () => {
  const r = new Realm()
  r.predicting = true
  const h = r.join('p', { ...starter(), level: 5, quest: 3, trail: 2, mounts: [0], equipped: 0 })
  r.act(h.id, 6)
  Object.assign(h, trail[2])
  for (let i = 0; i < 100; i++) r.step(0.025)
  assert.ok(h.awaitingTrail)
  assert.equal(lesson(h), 'ride')
  assert.deepEqual([h.xp, h.gold, h.seals[0]], [0, 0, 0])
  assert.ok(!claimed(h, 'saddle-up'))
  assert.ok(!r.events.some((e) => e.message?.includes('Saddle Up complete')))
})
test('paid bridle and campaign and zone cursors repair once without repeat gifts', () => {
  const r = new Realm(),
    p = starter()
  const j = reconcileJournal(p)
  j.accepted = true
  j.count = 1
  const h = r.join('p', { ...p, level: 5, quest: 2, claimedQuestIds: ['forge', 'bridle', 'zone:0'] })
  assert.equal(h.quest, 3)
  assert.equal(h.journal!.stage, 1)
  assert.equal(h.journal!.accepted, false)
  Object.assign(h, town[2])
  r.act(h.id, 'stable')
  r.reconcile(h)
  assert.deepEqual(h.mounts, [0])
  assert.equal(h.shards, 0)
  assert.deepEqual([h.gold, h.xp, h.orbs], [0, 0, 0])
})

test('SQL hydration moves a retired active quest to War Preparations without replaying a reward', async () => {
  const uid = crypto.randomUUID()
  await db.query('insert into auth.users values($1,false)', [uid])
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
  const initial = (await db.query<{ s: Saved }>("select rpc_create_character('OldRider','warrior') s"))
    .rows[0].s
  const load = async () =>
    (await db.query<{ s: Saved }>('select wind_private.hydrate($1) s', [initial.id])).rows[0].s
  const stale = {
    ...initial.profile,
    quest: 4,
    progress: 1,
    sky: 2,
    potions: 0,
    claimedQuestIds: ['prepare-flight'],
    activeQuests: ['flight', 'war'],
    trackedQuests: ['prepare-flight', 'companion'],
  }
  await db.query('select wind_private.persist($1,$2,$3,$4,0)', [
    initial.id,
    initial.version,
    stale,
    town[0],
  ])
  const old = await load()
  assert.equal(old.profile.quest, 4)
  const r = new Realm(),
    h = r.join(old.id, old.profile)
  assert.equal(h.quest, 5)
  assert.ok(!r.events.some((e) => e.questReward))
  await db.query('select wind_private.persist($1,$2,$3,$4,0)', [old.id, old.version, profile(h), town[0]])
  const saved = (await load()).profile
  assert.equal(saved.quest, 5)
  assert.equal(saved.progress, 0)
  assert.deepEqual(saved.activeQuests, ['war'])
  assert.deepEqual(saved.trackedQuests, ['companion'])
  assert.ok(saved.claimedQuestIds?.includes('prepare-flight'))
})
