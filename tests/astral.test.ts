import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, still, starter } from '../src/game.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { Assist } from '../src/assist.ts'
import { markerLocations, zoneDetails } from '../src/ui/map.ts'
import { stories, periods, tasks, reconcileJournal, recurringTarget } from '../src/journal.ts'
import { rollOrb, pools, tierOf, roster } from '../src/mounts.ts'
import { distance } from '../src/world/land.ts'
import { database, alice } from './postgres.ts'
import { advance } from '../server/online.ts'
import type { Saved, Input } from '../src/backend/protocol.ts'

test('Orb distribution covers the full roster, pity upgrades only lower rolls', () => {
  const p = starter(),
    counts = [0, 0, 0, 0, 0]
  for (let n = 0; n < 10000; n++) {
    p.epicPity = p.legendPity = 0
    counts[tierOf(rollOrb(p, (n + 0.5) / 10000))]++
  }
  assert.deepEqual(counts, [5200, 3000, 1300, 420, 80])
  assert.deepEqual(
    pools.map((a) => a.length),
    [3, 3, 3, 3, 1],
  )
  p.epicPity = p.legendPity = 0
  for (let n = 1; n <= 50; n++) assert.equal(tierOf(rollOrb(p, 0)), n === 50 ? 3 : n % 10 === 0 ? 2 : 0)
  p.legendPity = 49
  assert.equal(rollOrb(p, 0.999), 12)
})
test('All map landmarks and campaign objectives reachable from Haven, with or without mount', () => {
  for (const mount of [-1, 0, 12]) {
    for (const target of [
      ...Array.from({ length: markerLocations.length }, (_, i) => zoneDetails(i).goal),
      ...stories.map((s) => s.objectiveTarget),
    ]) {
      const r = new Realm(),
        h = r.join('a', {
          ...starter(),
          quest: 7,
          level: 30,
          equipped: mount,
          mounts: mount < 0 ? [] : [mount],
        })
      const nav = new QuestNavigator(new Assist(), {
        mount: () => r.act('a', 6),
        select() {},
        announce() {},
        interact() {},
      })
      r.foes = []
      nav.travel(h, target, 'test')
      for (let t = 0; t < 3100 && nav.active; t++) {
        const m = still()
        nav.tick(0.025, h, [], m)
        r.inputs.set(h.id, m)
        r.step(0.025)
      }
      assert.ok(!nav.active && distance(h, target) < 3, JSON.stringify([mount, target, h.x, h.z]))
    }
  }
  const j = reconcileJournal(starter())
  for (const k of periods)
    tasks(k, 30).forEach((_, i) => {
      const t = recurringTarget(j, k, i)
      assert.ok(t.zoneId && Number.isFinite(t.x + t.z))
    })
})
test('Edge retries never charge twice, persist duplicate conversion and two-digit IDs atomically', async () => {
  const db = await database()
  try {
    const saved = (await db.query<{ v: Saved }>("select public.rpc_create_character('Astral','mage') v"))
      .rows[0].v
    await db.exec(`update characters set level=30,progress=progress||'{"orbs":1,"legendPity":49}'`)
    for (const i of roster.keys())
      await db.query('insert into character_mounts(character_id,mount_id,rarity) values($1,$2,$3)', [
        saved.id,
        String(i),
        roster[i].rank,
      ])
    const req: Input = {
      id: saved.id,
      session: crypto.randomUUID(),
      seq: 1,
      version: saved.version,
      runs: [],
      motion: still(),
      commands: [
        { type: 'act', action: 'orb', lock: '0' },
        { type: 'act', action: 'equip', lock: '12' },
      ],
      sync: true,
    }
    const run = () =>
      db.transaction((tx) =>
        advance(
          async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows,
          alice,
          req,
          Date.now(),
        ),
      )
    const first = await run()
    assert.equal((await run()).version, first.version)
    const { profile: p } = (await db.query<{ v: Saved }>('select wind_private.hydrate($1) v', [saved.id]))
      .rows[0].v
    assert.equal(p.orbs, 0)
    assert.equal(p.legendPity, 0)
    assert.equal(p.equipped, 12)
    assert.ok([350, 450].includes(p.gold - saved.profile.gold))
    assert.equal(p.mounts.length, 13)
  } finally {
    await db.close()
  }
})

test('A failed orb transaction rolls back the first unlock, inventory and both counters', async () => {
  const db = await database()
  try {
    const saved = (await db.query<{ v: Saved }>("select public.rpc_create_character('Aurora','mage') v"))
      .rows[0].v
    await db.exec(`update characters set level=30,progress=progress||'{"orbs":1,"epicPity":9}'`)
    const request: Input = {
      id: saved.id,
      session: crypto.randomUUID(),
      seq: 1,
      version: saved.version,
      runs: [],
      motion: still(),
      commands: [
        { type: 'act', action: 'orb', lock: '12' },
        { type: 'act', action: 'orb', lock: '12' },
      ],
      sync: true,
    }
    const read = async () =>
      (await db.query<{ v: Saved }>('select wind_private.hydrate($1) v', [saved.id])).rows[0].v.profile
    const submit = (fail: boolean) =>
      db.transaction(async (tx) => {
        await advance(
          async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows,
          alice,
          request,
          Date.now(),
        )
        if (fail) throw Error('rollback')
      })
    const before = await read()
    await assert.rejects(submit(true), /rollback/)
    assert.deepEqual(await read(), before)
    await submit(false)
    const after = await read()
    assert.equal(after.orbs, 0)
    assert.equal(after.epicPity, 0)
    assert.equal(after.mounts.length, 1)
    assert.ok(tierOf(after.mounts[0]) >= 2)
    assert.equal(after.equipped, after.mounts[0])
  } finally {
    await db.close()
  }
})
