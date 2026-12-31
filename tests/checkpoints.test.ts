import test from 'node:test'
import assert from 'node:assert/strict'
import { database, alice } from './postgres.ts'
import { advance, restorePosition } from '../server/online.ts'
import { Realm, starter, still, profile } from '../src/game.ts'
import { arrival, floorAt } from '../src/world/land.ts'
import { addGear, progress, pickup } from '../src/progression.ts'
import type { Input, Saved } from '../src/backend/protocol.ts'
import type { SupabaseStorageProvider } from '../src/backend/storage.ts'
import { SupabaseRealtimeTransport } from '../src/backend/realtime.ts'

test('slot 3 swaps in either direction and malformed duplicate equipment persist atomically', async () => {
  const db = await database()
  try {
    const saved = (await db.query<{ s: Saved }>("select rpc_create_character('Cloaks','warrior') s"))
      .rows[0].s
    const p = saved.profile,
      a = addGear(p, 3, 1, 1, true),
      b = addGear(p, 3, 1, 1)
    let version = saved.version
    async function save(winner: number) {
      version = (
        await db.query<{ v: number }>('select wind_private.persist($1,$2,$3,$4,0) v', [
          saved.id,
          version,
          p,
          { x: 238, y: 23.75, z: 1, hp: 40 },
        ])
      ).rows[0].v
      const rows = (
        await db.query(
          'select serial_no from character_items where character_id=$1 and slot=3 and is_equipped',
          [saved.id],
        )
      ).rows
      assert.deepEqual(rows, [{ serial_no: winner }])
    }
    await save(a.id)
    a.worn = false
    b.worn = true
    await save(b.id)
    a.worn = true
    b.worn = false
    await save(a.id)
    b.worn = true
    await save(b.id)
    const req: Input = {
      id: saved.id,
      session: crypto.randomUUID(),
      seq: 1,
      version,
      motion: still(),
      commands: [{ type: 'act', action: 'wear', lock: String(a.id) }],
      runs: [],
      flush: true,
    }
    const run = () =>
      db.transaction((tx) =>
        advance(async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows, alice, req),
      )
    const first = await run()
    assert.equal(first.frame.heroes[0].hp, 40)
    assert.deepEqual(
      first.frame.heroes[0].growth.gear.filter((g) => g.slot === 3 && g.worn).map((g) => g.id),
      [a.id],
    )
    req.seq++
    req.commands = [{ type: 'act', action: 'wear', lock: String(b.id) }]
    const second = await run()
    assert.equal((await run()).version, second.version)
    const final = (await db.query<{ s: Saved }>('select wind_private.hydrate($1) s', [saved.id])).rows[0].s
    assert.deepEqual(
      final.profile.growth.gear.filter((g) => g.slot === 3 && g.worn).map((g) => g.id),
      [b.id],
    )
    assert.equal(final.position.hp, 40)
  } finally {
    await db.close()
  }
})
test('full bags cannot smuggle equipped pending loot through pickup or serialization', () => {
  const r = new Realm(),
    p = r.join('a', starter())
  p.bagCapacity = p.growth.gear.length
  const cloak = addGear(p, 3, 1, 2, true)
  assert.equal(cloak.worn, false)
  p.bagCapacity = 40
  const other = addGear(p, 3, 1, 1, true)
  cloak.worn = true
  pickup(p)
  assert.equal(cloak.worn, false)
  for (const item of [cloak, other, cloak]) {
    progress(p, 'wear', String(item.id))
    assert.deepEqual(
      p.growth.gear.filter((g) => g.slot === 3 && g.worn),
      [item],
    )
  }
  other.worn = true
  assert.deepEqual(
    profile(p).growth.gear.filter((g) => g.slot === 3 && g.worn),
    [cloak],
  )
})
test('valid legacy saves retain their exact map, invalid and dead saves return to Haven', () => {
  const p = new Realm().join('p', starter())
  for (const pos of [
    null,
    { x: 301, z: 1 },
    { x: NaN, z: 0 },
    { x: 240, z: 1, hp: 0 },
    { x: 220, z: 1, y: -200 },
  ]) {
    restorePosition(p, pos)
    assert.deepEqual([p.x, p.z], [arrival.x, arrival.z])
  }
  restorePosition(p, { x: 238, z: 216 })
  assert.deepEqual([p.x, p.y, p.z], [238, floorAt(238, 216), 216])
  restorePosition(p, { x: 240, y: 50, z: 0, hp: 20 })
  assert.deepEqual([p.x, p.y, p.z, p.hp], [240, 50, 0, 20])
})
function fixture() {
  const store = { selected: { token: alice }, version: 1 }
  const t = new SupabaseRealtimeTransport(store as unknown as SupabaseStorageProvider, () => {})
  t['jwt'] = 'fixture'
  t['receive'] = () => {}
  t['hero'] = t['realm'].join(alice, starter())
  return t
}
test('stale acknowledgements cannot retire a pending final kill or its reward receipt', async (t) => {
  Object.assign(globalThis, { document: { hidden: false }, localStorage: {} })
  const c = fixture()
  t.after(() => {
    c.close()
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const h = c['hero']!
  const stalker = c['realm'].foes.find((f) => f.level === 11)!
  Object.assign(h, stalker.home, { level: 30, y: stalker.y })
  Object.assign(h.journal!, { stage: 1, count: 5, accepted: true })
  const stale = structuredClone(c['realm'].snapshot())
  c['steps'] = 1
  c['runs'] = [[1, still(), [{ type: 'act', action: 0, lock: stalker.id }]]]
  c['realm'].hit(h, stalker, 0, 0, 100000)
  const current = c['realm'].snapshot()
  assert.ok(current.events.some((e) => e.questReward?.id === 'zone:1'))
  const sent: Input[] = []
  c['post'] = async (body) => {
    const pending = body as Input
    sent.push(pending)
    if (sent.length === 1)
      return Response.json({ frame: stale, version: 2, ack: pending.seq - 1, messages: [] })
    if (sent.length === 2)
      return Response.json({ frame: stale, version: 0, ack: pending.seq, messages: [] })
    return Response.json({ frame: current, version: 2, ack: pending.seq, messages: [] })
  }
  for (let i = 0; i < 3; i++) {
    c['next'] = 0
    await c['poll']()
    assert.equal(c.store.version, i === 2 ? 2 : 1)
    assert.equal(h.journal!.stage, 2)
    assert.ok(h.claimedQuestIds?.includes('zone:1'))
    assert.equal(c['effects'].filter((e) => e.questReward?.id === 'zone:1').length, i === 2 ? 1 : 0)
    assert.equal(c['pending'], i === 2 ? undefined : sent[0])
  }
  assert.equal(sent.length, 3)
  assert.ok(sent.every((x) => x === sent[0]))
})

test('single flight, coalesced flush, stale response guard and bounded checkpoint retries', async () => {
  const globals = { document: { hidden: false }, localStorage: {} }
  Object.assign(globalThis, globals)
  try {
    const c = fixture()
    let finish!: (r: Response) => void
    const posts: Input[] = []
    c['post'] = async (body) => {
      posts.push(body as Input)
      return new Promise((resolve) => {
        finish = resolve
      })
    }
    const saving = c['poll']()
    for (let n = 0; n < 20; n++) {
      c.send({ type: 'act', action: n % 2 ? 'wear' : 'removeGear', lock: '1' })
      c['runs'].push([1, { ...still(), x: 1 }, []])
      c['steps']++
      c.flush()
      await c['poll']()
    }
    assert.equal(posts.length, 1)
    const frame = c['realm'].snapshot()
    finish(Response.json({ frame, version: 2, messages: [] }))
    await saving
    assert.equal(posts.length, 2)
    assert.equal(posts[1].runs.length, 20)
    assert.equal(posts[1].commands.length, 12)
    c.close()
    finish(Response.json({ frame, version: 3, messages: [] }))
    await new Promise((resolve) => setTimeout(resolve, 1))
    assert.equal(c.store.version, 2)
    for (const status of [400, 422, 503]) {
      const t = fixture()
      let count = 0
      t['post'] = async () => {
        count++
        return Response.json({ code: status === 400 ? 'invalid' : '23505' }, { status })
      }
      for (let n = 0; n < 15; n++) {
        await t['poll']()
        t.flush()
      }
      assert.equal(count, 1)
      assert.ok(t['paused'])
    }
    const t = fixture()
    const attempts: object[] = []
    t['post'] = async (body) => {
      attempts.push(body)
      return new Response(null, { status: 503 })
    }
    for (let i = 0; i < 8; i++) {
      t['next'] = 0
      const start = performance.now()
      await t['poll']()
      if (i < 5) assert.ok(t['next'] - start >= 1000 * 2 ** i)
      t.flush()
    }
    assert.equal(attempts.length, 6)
    assert.ok(attempts.every((a) => a === attempts[0]))
  } finally {
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key)
  }
})
