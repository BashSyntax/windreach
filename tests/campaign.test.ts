import test from 'node:test'
import assert from 'node:assert/strict'
import {
  goalFor,
  patrolComplete,
  Realm,
  starter,
  still,
  profile,
  matchesQuest,
  type Action,
} from '../src/game.ts'
import { Assist } from '../src/assist.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { skyRings, lesson, trail } from '../src/mounts.ts'
import { town, arch, distance, floorAt, gate, arrival, meadow } from '../src/world/land.ts'
import { database, alice, bob } from './postgres.ts'
import { advance } from '../server/online.ts'
import { mail } from '../server/whispers.ts'
import type { Input, Saved, Run } from '../src/backend/protocol.ts'

test('private mail verifies ownership, case, offline, block, missed delivery, receipt and retry', async () => {
  const db = await database()
  try {
    const create = async (uid: string, name: string) => {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
      return (await db.query<{ s: Saved }>("select rpc_create_character($1,'warrior') s", [name])).rows[0].s
    }
    const a = await create(alice, 'AccountA'),
      b = await create(bob, 'guest7')
    const msg = { mail: 'send' as const, id: a.id, to: 'GUEST7', text: 'Hello', key: crypto.randomUUID() }
    const send = (uid: string, m: Parameters<typeof mail>[2]) =>
      db.transaction((tx) =>
        mail(async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows, uid, m),
      )
    await assert.rejects(send(bob, msg), /Character unavailable/)
    assert.match((await send(alice, msg)).error!, /offline/)
    await db.transaction((tx) =>
      advance(async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows, bob, {
        id: b.id,
        version: b.version,
        session: crypto.randomUUID(),
        seq: 1,
        runs: [],
        motion: still(),
        commands: [],
      }),
    )
    assert.equal((await send(alice, msg)).peer, 'guest7')
    const resume = { ...msg, id: b.id, mail: 'resume' as const }
    assert.deepEqual((await send(bob, resume)).messages, [
      { key: msg.key, id: a.id, name: 'AccountA', text: msg.text },
    ])
    await send(bob, { ...resume, mail: 'ack' })
    assert.deepEqual((await send(alice, { ...msg, mail: 'resume' })).receipts, [{ key: msg.key }])
    assert.deepEqual((await db.query('select body from wind_private.whispers')).rows, [{ body: null }])
    assert.equal((await send(alice, msg)).delivered, true)
    assert.deepEqual((await send(bob, resume)).messages, [])
    assert.deepEqual(
      (await db.query<{ event: string; topic: string }>('select event,topic from events')).rows.filter(
        (r) => r.event !== 'sync',
      ),
      [
        { event: 'chat', topic: 'windreach:tell:' + b.id },
        { event: 'receipt', topic: 'windreach:tell:' + a.id },
      ],
    )
    await db.query("select rpc_social($1,$2,'block')", [b.id, a.id])
    assert.match((await send(alice, msg)).error!, /blocked/)
    await db.query("select set_config('realtime.topic',$1,false)", ['windreach:tell:' + a.id])
    await db.exec("insert into realtime.messages values('broadcast');set role authenticated")
    assert.equal((await db.query('select * from realtime.messages')).rows.length, 0)
    await assert.rejects(db.exec("insert into realtime.messages values('broadcast')"))
    await assert.rejects(db.exec('select * from wind_private.whispers'))
    await db.query("select set_config('realtime.topic',$1,false)", ['windreach:tell:' + b.id])
    assert.equal((await db.query('select * from realtime.messages')).rows.length, 1)
    await assert.rejects(db.exec("insert into realtime.messages values('broadcast')"))
  } finally {
    await db.close()
  }
})

test('retroactive skill, forge, stock, mount and manual ring credit survive reload', () => {
  const r = new Realm(),
    s = starter()
  s.growth.ranks[0] = s.growth.ranks[5] = 1
  s.growth.gear[0].plus = 2
  const h = r.join('p', { ...s, progress: 1 })
  assert.equal(h.quest, 1)
  for (let i = 0; i < 5; i++) r.advance(h, 1)
  assert.equal(h.quest, 3)
  Object.assign(h, { level: 5, mounts: [2], equipped: 2 })
  r.act(h.id, 6)
  for (const point of trail) {
    Object.assign(h, point, { z: 5.5 })
    r.step(0.025)
  }
  assert.equal(h.trail, 3)
  for (let i = 0; i < 100; i++) r.step(0.025)
  Object.assign(h, { quest: 4, sky: 0, riding: -1, potions: 6 })
  r.act(h.id, 6)
  assert.equal(h.riding, 6)
  for (const point of skyRings) {
    Object.assign(h, point, { z: 8 })
    r.step(0.025)
  }
  assert.equal(h.quest, 6)
  assert.equal(r.join('again', profile(h)).quest, 6)
})

test('plaza climb and four clear checkpoints with the temporary flyer', () => {
  const r = new Realm(),
    p = r.join('p', { ...starter(), level: 5, quest: 4, sky: 0, mounts: [0], equipped: 0, trail: 3 })
  for (const point of skyRings) {
    assert.ok(point.y >= Math.max(40, floorAt(point.x, point.z)) + 18)
    assert.ok(point.x - 25 >= 25 && distance(point, arch) > 25 && distance(point, gate) > 25)
    for (let x = -25; x <= 25; x += 5)
      for (let z = -25; z <= 25; z += 5) assert.equal(floorAt(point.x + x, z), 23.75)
  }
  const nav = new QuestNavigator(new Assist(), {
    mount: () => r.act(p.id, 6),
    select() {},
    interact() {},
    announce() {},
  })
  nav.start(p)
  for (let i = 0; i < 1200 && nav.active; i++) {
    const m = still()
    nav.tick(0.025, p, r.foes, m)
    if (p.y < 63 && p.quest === 4) assert.equal(distance(p, arrival), 0)
    r.inputs.set(p.id, m)
    r.step(0.025)
  }
  assert.equal(p.sky, 4)
  assert.equal(p.quest, 5)
  assert.equal(p.riding, -1)
  assert.ok(!p.mounts.includes(6))
})

test('single guided hunt waits for five kills across repeated empty spawns and a 25s restore', () => {
  const r = new Realm(),
    p = r.join('p', { ...starter(), quest: 1 })
  Object.assign(p, meadow)
  r.foes = r.foes.filter((f) => matchesQuest(1, f)).slice(0, 1)
  const auto = new Assist()
  const nav = new QuestNavigator(auto, { mount() {}, select() {}, interact() {}, announce() {} })
  nav.start(p)
  for (let i = 0; i < 6000 && nav.active; i++) {
    const m = still()
    nav.tick(0.025, p, r.foes, m)
    auto.tick(0.025, p, r.foes, m, (a, id) => r.act(p.id, a, id))
    r.inputs.set(p.id, m)
    r.step(0.025)
    if (p.quest === 1 && p.progress > 0) assert.ok(nav.active && auto.enabled)
    if (i === 999) {
      const save = r.checkpoint()
      r.restore(save)
      assert.ok(nav.active)
    }
  }
  assert.equal(p.quest, 2)
  assert.equal(auto.enabled, false)
})

for (const online of [false, true])
  test(
    'fresh campaign through Titan and repeatable Patrol · ' + (online ? 'Edge + PostgreSQL' : 'local'),
    async (t) => {
      t.mock.method(Math, 'random', () => 0.65)
      const db = online ? await database() : undefined
      try {
        const s = db
          ? (await db.query<{ s: Saved }>("select rpc_create_character('Cadet','warrior') s")).rows[0].s
          : undefined
        const id = s?.id ?? 'local'
        const req: Input = {
          id,
          session: crypto.randomUUID(),
          seq: 0,
          motion: still(),
          runs: [],
          commands: [],
          version: s?.version ?? 0,
          flush: true,
        }
        const r = new Realm(),
          p = r.join(id, s?.profile ?? starter('Cadet'))
        const auto = new Assist()
        let acts: Run[2] = [],
          now = Date.now()
        const act = (action: Action, lock = '') => {
          r.act(id, action, lock)
          const cmd = { type: 'act' as const, action, lock }
          if (typeof action === 'number') acts.push(cmd)
          else req.commands.push(cmd)
        }
        async function sync() {
          if (db) {
            req.seq++
            const result = await db.transaction((tx) =>
              advance(
                async (sql, args) => (await tx.query<Record<string, unknown>>(sql, args)).rows,
                alice,
                req,
                now,
              ),
            )
            req.version = result.version
            const saved = (await db.query<{ s: Saved }>('select wind_private.hydrate($1) s', [id])).rows[0]
              .s.profile
            assert.deepEqual(
              [saved.quest, saved.progress, saved.trail, saved.sky, saved.straps, saved.patrols],
              [p.quest, p.progress, p.trail, p.sky, p.straps, p.patrols],
              'checkpoint ' + req.seq,
            )
          }
          req.commands = []
          req.runs = []
        }
        const nav = new QuestNavigator(auto, {
          mount: () => act(6),
          select() {},
          announce() {},
          interact: (i) => act((['elder', 'merchant', 'stable', 'smith'] as const)[i], '0'),
        })
        async function tick(m = still()) {
          if (auto.enabled) auto.tick(0.025, p, r.foes, m, act)
          r.inputs.set(id, m)
          r.step(0.025)
          req.runs.push([1, m, acts])
          acts = []
          now += 25
          if (req.runs.length === 1000) await sync()
        }
        async function route() {
          nav.start(p, 'objective')
          for (let i = 0; i < 6000 && nav.active; i++) {
            const m = still()
            nav.tick(0.025, p, r.foes, m)
            await tick(m)
          }
          assert.ok(
            !nav.active,
            JSON.stringify([p.quest, lesson(p), p.x, p.z, p.progress, nav.label, p.hp, p.level]),
          )
          await sync()
        }
        await sync()
        await route()
        act('train', '0,0')
        act('train', '5,0')
        await sync()
        assert.equal(p.quest, 1)
        await route()
        assert.equal(p.quest, 2)
        await route()
        act('enhance', p.growth.smithGift + ',1,0')
        await sync()
        assert.equal(lesson(p), 'stable')
        for (const step of ['straps', 'stable', 'ride', undefined, 'pilot', 'fly', undefined]) {
          await route()
          assert.equal(lesson(p), step)
        }
        assert.equal(p.quest, 6)
        assert.ok(p.level >= 7)
        await route()
        for (let i = 0; i < 70; i++) await tick({ ...still(), x: -1 })
        auto.toggle(p)
        for (let i = 0; i < 3600 && p.quest === 6; i++) await tick()
        assert.equal(p.quest, 7)
        await sync()
        act('unstuck')
        await sync()
        await route()
        await sync()
        if (db)
          assert.deepEqual(
            (
              await db.query('select status from character_quests where character_id=$1 and quest_id=7', [
                id,
              ])
            ).rows,
            [{ status: 'complete' }],
          )
        assert.equal(p.patrols, 1)
        assert.equal(p.progress, 0)
        assert.equal(p.quest, 7)
      } finally {
        await db?.close()
      }
    },
  )

test('a late checkpoint cannot replace the live hunt, target, new kill or corpse', async () => {
  const { SupabaseRealtimeTransport } = await import('../src/backend/realtime.ts')
  const client = new SupabaseRealtimeTransport(
    {
      selected: { token: alice },
      version: 1,
    } as unknown as import('../src/backend/storage.ts').SupabaseStorageProvider,
    () => {},
  )
  const r = client['realm'],
    h = (client['hero'] = r.join(alice, { ...starter(), quest: 1, progress: 2 }))
  client['jwt'] = 'fixture'
  const foe = r.foes.find((f) => matchesQuest(1, f))!
  Object.assign(h, foe.home)
  const auto = new Assist(),
    nav = new QuestNavigator(auto, { mount() {}, select() {}, interact() {}, announce() {} })
  nav.start(h)
  nav.tick(0.025, h, r.foes, still())
  assert.ok(auto.enabled)
  const target = auto.target
  const earlier = structuredClone(r.snapshot())
  let respond!: (response: Response) => void
  client['post'] = () =>
    new Promise<Response>((resolve) => {
      respond = resolve
    })
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { value: {}, configurable: true })
  Object.assign(globalThis, { document: { hidden: false } })
  try {
    client['runs'] = [[1000, still(), []]]
    const done = client['poll']()
    assert.equal(client['pending']?.runs[0][0], 1000)
    client['steps'] = 1
    foe.hp = 1
    r.hit(h, foe, 0)
    respond(Response.json({ frame: earlier, version: 2, messages: [] }))
    await done
    assert.equal(client.store.version, 2)
    assert.equal(h.progress, 3)
    assert.equal(foe.hp, 0)
    assert.ok(nav.active && auto.enabled && auto.target === target)
  } finally {
    client.close()
    Reflect.deleteProperty(globalThis, 'document')
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('Titan credit reaches an eligible nearby party member once, with no duplicate loot', () => {
  const r = new Realm()
  const [a, b, c] = ['Alice', 'Boris', 'Clara'].map((name) =>
    r.join(name, { ...starter(name), quest: 6, level: 7 }),
  )
  r.encounters.party = () => [a.name, b.name]
  const titan = r.foes.find((f) => f.boss)!
  for (const p of [a, b, c]) Object.assign(p, titan.home)
  titan.hp = 1
  r.hit(a, titan, 0)
  const gold = b.gold
  r.hit(a, titan, 0)
  assert.deepEqual([a.quest, b.quest, c.quest], [7, 7, 6])
  assert.equal(b.gold, gold)
  assert.equal(b.lootGear, 0)
})

test('Frontier Patrol retires once, repairs a stale lap and requires explicit acceptance near Kael', () => {
  const r = new Realm(),
    h = r.join('p', { ...starter(), level: 12, quest: 7, progress: 5 })
  const { gold, xp } = h
  r.advance(h, 7)
  assert.deepEqual(
    [h.gold, h.xp, h.patrols, h.progress, goalFor(h)],
    [gold + 15, xp + 170, 1, 0, undefined],
  )
  const other = new Realm(),
    p = other.join('q', { ...profile(h), progress: 6 })
  p.x = 100
  other.act(p.id, 'acceptPatrol')
  for (let n = 0; n < 10; n++) other.advance(p, 7)
  assert.ok(patrolComplete(p))
  assert.deepEqual([p.gold, p.progress, p.patrols], [h.gold, 0, 1])
  Object.assign(p, { x: town[0].x, z: town[0].z })
  other.act(p.id, 'elder')
  assert.ok(patrolComplete(p))
  other.act(p.id, 'acceptPatrol')
  assert.ok(goalFor(profile(p)))
  for (let n = 0; n < 6; n++) other.advance(p, 7)
  assert.equal(p.patrols, 2)
})

test('party mail ignores client recipients, resumes only missing deliveries and waits for every ack', async () => {
  const db = await database()
  try {
    const ids: string[] = []
    const names = ['Aspen', 'River', 'Pine', 'Other']
    for (const name of names) {
      const id = (await db.query<{ s: Saved }>("select rpc_create_character($1,'warrior') s", [name]))
        .rows[0].s.id
      ids.push(id)
      await db.query('insert into wind_private.realms(id,state)values($1,$2)', [
        id,
        { clients: { [id]: { seen: Date.now() } } },
      ])
    }
    const group = names.slice(0, 3)
    await db.query("insert into wind_private.realms(id,state)values('social:v2',$1)", [
      { social: { parties: group.map((n) => [n, group]) } },
    ])
    const key = crypto.randomUUID()
    const send = (i: number, op: Parameters<typeof mail>[2]['mail']) =>
      db.transaction((tx) =>
        mail(async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows, alice, {
          id: ids[i],
          mail: op,
          to: 'Other',
          text: 'Ready',
          key,
        }),
      )
    assert.match((await send(3, 'party')).error!, /Join/)
    assert.equal((await send(0, 'party')).delivered, false)
    assert.deepEqual((await send(3, 'resume')).messages, [])
    assert.equal((await send(2, 'resume')).messages![0].party, true)
    await send(1, 'ack')
    assert.deepEqual((await send(0, 'resume')).receipts, [])
    await send(0, 'party')
    assert.deepEqual((await send(1, 'resume')).messages, [])
    assert.equal((await send(2, 'resume')).messages!.length, 1)
    await send(2, 'ack')
    assert.deepEqual((await send(0, 'resume')).receipts, [{ key }])
  } finally {
    await db.close()
  }
})

test('PostgreSQL restores a manually accepted bounty and closes the next lap once', async () => {
  const db = await database()
  try {
    const saved = (await db.query<{ s: Saved }>("select rpc_create_character('Bounty','warrior') s"))
      .rows[0].s
    const load = async () =>
      (await db.query<{ s: Saved }>('select wind_private.hydrate($1) s', [saved.id])).rows[0].s
    let version = saved.version
    const persist = async (p: Saved['profile']) => {
      version = (
        await db.query<{ v: number }>('select wind_private.persist($1,$2,$3,$4,0) v', [
          saved.id,
          version,
          p,
          town[0],
        ])
      ).rows[0].v
    }
    const r = new Realm(),
      h = r.join(saved.id, { ...saved.profile, level: 12, quest: 7, patrols: 1, progress: 4 })
    Object.assign(h, { x: town[0].x, z: town[0].z })
    await persist(profile(h))
    assert.ok(patrolComplete((await load()).profile))
    r.act(h.id, 'acceptPatrol')
    for (let i = 0; i < 4; i++) r.advance(h, 7)
    await persist(profile(h))
    const again = (await load()).profile
    assert.equal(again.progress, 4)
    assert.ok(again.patrolActive)
    const q = new Realm(),
      p = q.join(saved.id, again)
    for (let i = 0; i < 12; i++) q.advance(p, 7)
    await persist(profile(p))
    const end = (await load()).profile
    assert.deepEqual([end.progress, end.patrols, end.gold, end.xp], [0, 2, again.gold + 15, again.xp + 170])
    assert.ok(patrolComplete(end))
    const cycle = p.journal!.Daily
    cycle.counts.kills = 100
    const ticket = 'Daily:' + cycle.key + ':0'
    q.act(p.id, 'journal', ticket)
    q.act(p.id, 'journal', 'accept:0')
    await persist(profile(p))
    const restored = r.join(saved.id, (await load()).profile)
    assert.ok(restored.journal?.accepted)
    const balance = restored.gold
    r.act(restored.id, 'journal', ticket)
    assert.equal(restored.gold, balance)
    assert.equal(restored.journal.Weekly.counts.daily, 1)
  } finally {
    await db.close()
  }
})
