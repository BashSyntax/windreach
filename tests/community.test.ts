import { SupabaseRealtimeTransport } from '../src/backend/realtime.ts'
import type { SupabaseStorageProvider } from '../src/backend/storage.ts'
import { mainTopic, presence, wire } from '../src/backend/protocol.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, starter, still, questFor, profile } from '../src/game.ts'
import { town } from '../src/world/land.ts'
import { lesson, mountLoot, rideChoice } from '../src/mounts.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { Assist } from '../src/assist.ts'
import { negotiate, exchange, type Deal } from '../src/trade.ts'
import { database, alice, bob } from './postgres.ts'

test('Elder funds skill one and the first passive, both required', () => {
  const realm = new Realm(),
    p = realm.join('a', starter())
  p.x = town[0].x
  p.z = town[0].z
  realm.act(p.id, 'elder')
  assert.ok(p.gold >= 35 && p.potions >= 10)
  realm.act(p.id, 'train', '0,0')
  assert.equal(p.quest, 0)
  assert.match(questFor(p).task, /Passive/)
  realm.act(p.id, 'train', '5,0')
  assert.equal(p.quest, 1)
})
test('First Bridle, auto-ride the road, then pilot and auto-fly without keeping loan', (t) => {
  const r = new Realm(),
    p = r.join('a', { ...starter(), quest: 3, level: 3 })
  const nav = new QuestNavigator(new Assist(), {
    interact: () => r.act(p.id, 'stable'),
    select: () => {},
    announce: () => {},
    mount: () => r.act(p.id, 6),
  })
  function run() {
    nav.start(p, 'objective')
    for (let i = 0; i < 2300 && nav.active; i++) {
      const m = still()
      nav.tick(0.025, p, r.foes, m)
      r.inputs.set(p.id, m)
      r.step(0.025)
    }
    assert.ok(!nav.active, JSON.stringify([nav.mode, p.x, p.y, p.z, p.trail, p.sky, p.riding]))
  }
  assert.match(questFor(p).name, /First Bridle/)
  run()
  assert.equal(lesson(p), 'straps')
  // A rare mount drop would skip the rest of the strap lesson.
  const roll = t.mock.method(Math, 'random', () => 0.5)
  for (let i = 0; i < 3; i++) mountLoot(p, 1, () => {})
  roll.mock.restore()
  assert.equal(profile(p).straps, 3)
  run()
  assert.equal(rideChoice(p), 0)
  assert.ok(p.mounts.includes(0))
  const seals = p.seals[0]
  run()
  assert.equal(p.trail, 3)
  assert.equal(p.seals[0], seals + 1)
  p.quest = 4
  assert.equal(lesson(p), 'level')
  p.level = 5
  assert.equal(lesson(p), 'pilot')
  run()
  assert.equal(rideChoice(p), 6)
  run()
  assert.equal(p.quest, 5)
  assert.equal(p.riding, -1)
  assert.deepEqual(p.mounts, [0])
})
test('LAN negotiation rejects stale confirmations, locked items, overdraw and expired requests', () => {
  const r = new Realm(),
    a = r.join('a', { ...starter('Ari'), gold: 50 }),
    b = r.join('b', starter('Bob')),
    deals: Deal[] = []
  function send(
    h: typeof a,
    op: Parameters<typeof negotiate>[3]['op'],
    gold = 0,
    items: number[] = [],
    rev = deals[0]?.rev,
    now = 0,
  ) {
    const other = h === a ? b : a
    return negotiate(
      deals,
      h,
      other,
      { type: 'trade', to: other.name, key: deals[0]?.key, rev, op, gold, items },
      now,
    )
  }
  send(a, 'request')
  assert.equal(send(b, 'accept', 0, [], 0, 25001).message, 'Trade expired')
  send(a, 'request')
  send(b, 'accept')
  a.growth.stones = 3
  a.growth.stackLocks = [3]
  for (const items of [[-3], [1], [100], [1, 1]]) assert.ok(send(a, 'edit', 0, items).message)
  assert.ok(send(a, 'edit', 51).message)
  a.growth.stackLocks = []
  send(a, 'edit', 5, [-3])
  send(a, 'lock')
  send(b, 'lock')
  send(a, 'confirm')
  send(b, 'edit')
  assert.ok(deals[0].offers.every((o) => !o.locked && !o.confirmed))
  assert.ok(send(b, 'confirm', 0, [], 1).message)
  send(a, 'lock')
  send(b, 'lock')
  send(a, 'confirm')
  const d = send(b, 'confirm').swap!
  exchange([a, b], d)
  assert.deepEqual([a.gold, b.gold, a.growth.stones], [45, 5, 2])
})
test('authenticated guests and members share realm; only service may settle, locked gear rolls back, duplicate rejected', async () => {
  const db = await database()
  try {
    const ids = []
    for (const uid of [alice, bob]) {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
      await db.exec(
        "set role authenticated;set realtime.topic='windreach:realm:main';insert into realtime.messages values ('presence'),('broadcast')",
      )
      assert.ok((await db.query('select * from realtime.messages')).rows.length >= 2)
      await assert.rejects(db.exec("insert into realtime.messages values ('other')"), /row-level security/)
      await assert.rejects(db.exec("select rpc_execute_trade('{}')"), /permission denied/)
      const id = (
        await db.query<{ id: string }>("select rpc_create_character($1,'warrior')->>'id' id", [
          uid === alice ? 'Arian' : 'Boris',
        ])
      ).rows[0].id
      ids.push(id)
      await db.exec('reset role')
      await db.query('update characters set gold=90 where id=$1', [id])
      await db.query(
        "insert into character_items(character_id,serial_no,template_id,slot,item_level,rarity,is_locked) values($1,2,'helm',2,2,'Common',$2)",
        [id, uid === bob],
      )
    }
    const d = {
      ids,
      key: crypto.randomUUID(),
      accepted: true,
      expires: Date.now() + 60000,
      offers: [10, 20].map((gold) => ({ gold, items: [2], locked: true, confirmed: true })),
    }
    const swap = () => db.query('select rpc_execute_trade($1)', [d])
    const gear = async () =>
      (
        await db.query<{ character_id: string }>(
          "select character_id from character_items where template_id='helm' order by id",
        )
      ).rows.map((r) => r.character_id)
    const before = await gear()
    await assert.rejects(swap(), /no rows/)
    assert.deepEqual(await gear(), before)
    await db.exec('update character_items set is_locked=false where serial_no=2')
    await db.query(
      "insert into character_items(character_id,serial_no,template_id,slot,item_level,rarity) select $1,n,'boots',4,1,'Common' from generate_series(3,40) n",
      [ids[1]],
    )
    d.offers[1].items = []
    await assert.rejects(swap(), /Bag full/)
    assert.deepEqual(await gear(), before)
    d.offers[1].items = [2]
    await swap()
    assert.deepEqual(await gear(), before.reverse())
    assert.deepEqual(
      (await db.query<{ gold: number }>('select gold::int from characters order by nickname')).rows.map(
        (r) => r.gold,
      ),
      [100, 80],
    )
    await assert.rejects(swap())
    assert.equal(
      (await db.query("select * from economy_audit_log where event='player_trade'")).rows.length,
      2,
    )
  } finally {
    await db.close()
  }
})

test('presence joins, multi-tab leaves and broadcast-only late joins use character identity', async () => {
  const handlers = new Map<string, (data: unknown) => void>()
  const state: Record<string, unknown[]> = {}
  const sdk = {
    channel(topic: string) {
      return {
        presenceState: () => state,
        on(_: string, { event }: { event: string }, cb: (data: unknown) => void) {
          if (topic === mainTopic) handlers.set(event, cb)
          return this
        },
        subscribe() {
          return this
        },
      }
    },
    removeChannel() {},
  }
  const client = new SupabaseRealtimeTransport(
    { selected: { token: alice }, sdk } as unknown as SupabaseStorageProvider,
    () => {},
  )
  client['subscribe']()
  const hero = new Realm().join(bob, { ...starter('Boris'), role: 'Mage', level: 5 })
  hero.growth.gear[0].plus = 7
  hero.x = 10
  hero.riding = 6
  hero.flying = true
  const meta = { ...presence(hero), position: wire(hero, 1) }
  handlers.get('join')!({ newPresences: [meta] })
  assert.equal(client.directory.get(bob)?.room, '')
  assert.equal(client.directory.get(bob)?.riding, 6)
  state.same = [meta, { ...meta, charId: alice }, meta]
  handlers.get('sync')!({})
  assert.equal(client.directory.size, 1)
  state.same = [meta]
  handlers.get('leave')!({})
  await Promise.resolve()
  assert.equal(client.directory.size, 1)
  state.same = []
  handlers.get('leave')!({})
  await Promise.resolve()
  assert.equal(client.directory.size, 0)
  hero.x = 14
  handlers.get('move')!({ payload: { id: bob, meta: presence(hero), p: wire(hero, 2), hp: 53 } })
  const recovered = client.directory.get(bob)!
  assert.deepEqual(
    [recovered.role, recovered.level, recovered.x, recovered.hp, recovered.growth.gear[0].plus],
    ['Mage', 5, 14, 53, 7],
  )
  client.close()
})
