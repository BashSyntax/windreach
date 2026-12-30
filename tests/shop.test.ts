import test from 'node:test'
import assert from 'node:assert/strict'
import { Realm, spawn, starter, still } from '../src/game.ts'
import { addGear } from '../src/progression.ts'
import { buyBatch, cartSummary, limitFor } from '../src/shop.ts'
import { town } from '../src/world/land.ts'
import { advance } from '../server/online.ts'
import type { Input, Saved } from '../src/backend/protocol.ts'
import { alice, database } from './postgres.ts'

function shopper() {
  const h = spawn('shopper', { ...starter(), gold: 150, level: 12, quest: 3 })
  h.x = town[1].x
  h.z = town[1].z
  return h
}

test('The quantity cap reserves all earlier Gold and gear slots', () => {
  const h = shopper()
  const cart = new Map<number, number>()
  assert.equal(limitFor(h, cart, -1).max, 30)
  cart.set(-1, 10)
  assert.equal(limitFor(h, cart, -4).max, 5)
  cart.set(-4, 2)
  assert.equal(limitFor(h, cart, 2).max, 1)
  cart.set(2, 1)
  assert.deepEqual(cartSummary(h, cart), {
    total: 126,
    remaining: 24,
    slots: 1,
    free: 38,
    order: '-1:10:5,-4:2:18,2:1:40',
  })
  assert.equal(limitFor(h, cart, 1).reason, 'Insufficient Gold')
  assert.equal(h.gold, 150)
  assert.equal(h.growth.gear.length, 1)
})

for (const order of [
  '',
  '0:1:5',
  '-91:1:5',
  '-1:0:5',
  '-1:-1:5',
  '-1:0.5:5',
  '-1:NaN:5',
  '-1:Infinity:5',
  '-1:1e1:5',
  '-1:01:5',
  '-1:1:0',
  '-1:1',
  '-1:1:5,-1:2:5',
  '-1:2:5,2:1:39',
  '-1:1:5,',
  '-1:1:5:5',
  '-1:9007199254740991:5',
  '-1:1:5,'.repeat(100),
]) {
  test(
    'Reject malformed or forged purchase without granting any row ' + JSON.stringify(order.slice(0, 34)),
    () => {
      const h = shopper(),
        before = structuredClone(h)
      assert.ok(buyBatch(h, order).error)
      assert.deepEqual(h, before)
    },
  )
}
for (const changes of [{ downed: true }, { room: 'dungeon' }, { flying: true }, { x: 100 }, { gold: 85 }]) {
  test('Recheck merchant eligibility before payment ' + JSON.stringify(changes), () => {
    const h = Object.assign(shopper(), changes),
      before = structuredClone(h)
    assert.ok(buyBatch(h, '-1:10:5,-4:2:18').error)
    assert.deepEqual(h, before)
  })
}
test('Orb level requirement applies even to a mixed order', () => {
  const h = Object.assign(shopper(), { level: 2, gold: 505 }),
    before = structuredClone(h)
  assert.equal(buyBatch(h, '-1:1:5,-14:1:500').error, 'Requires Level 3')
  assert.deepEqual(h, before)
})
test('A stale bag cancels everything. Stacks still fit in a full gear bag', () => {
  const h = Object.assign(shopper(), { gold: 10000 })
  while (h.growth.gear.length < h.bagCapacity - 2) addGear(h, 0, 2, 0)
  const cart = new Map([
    [1, 1],
    [-4, 2],
  ])
  assert.equal(limitFor(h, cart, 2).max, 1)
  cart.set(2, 1)
  assert.equal(limitFor(h, cart, 1).reason, 'Bag Full')
  const order = cartSummary(h, cart).order!
  addGear(h, 1, 1, 0)
  const before = structuredClone(h)
  assert.equal(buyBatch(h, order).error, 'Bag Full')
  assert.deepEqual(h, before)
  assert.equal(buyBatch(h, '2:1:40').total, 40)
  assert.equal(buyBatch(h, '-4:2:18').total, 36)
  assert.equal(h.growth.iron, 2)
  assert.deepEqual(h.growth.pending, [])
})

for (const role of ['Warrior', 'Mage', 'Archer', 'Assassin'] as const)
  test('Mixed purchase mints unique class gear and updates every stack for ' + role, () => {
    const h = Object.assign(shopper(), { gold: 1000, role })
    const result = buyBatch(h, '-1:1:5,-2:2:12,-14:1:500,1:2:25,2:2:40,-3:3:5,-4:4:18,-5:1:125')
    assert.equal(result.total, 871)
    assert.deepEqual(
      [h.gold, h.potions, h.greater, h.orbs, h.growth.stones, h.growth.iron, h.growth.stars],
      [129, 1, 2, 1, 3, 4, 1],
    )
    assert.deepEqual(
      h.growth.gear.map((g) => g.id),
      [1, 2, 3, 4, 5],
    )
    assert.equal(h.growth.gear.filter((g) => g.worn && g.slot === 1).length, 1)
    assert.deepEqual(
      h.growth.gear.slice(-2).map((g) => g.job),
      [role, role],
    )
  })
test('A full potion purchase advances War Preparations exactly once', () => {
  const h = Object.assign(shopper(), { quest: 5 }),
    r = new Realm()
  r.heroes.set(h.id, h)
  r.act(h.id, 'buyBatch', '-1:20:5')
  assert.equal(h.quest, 6)
  assert.equal(h.progress, 0)
  assert.equal(r.events.filter((e) => e.purchase?.ok).length, 1)
})

test('PostgreSQL rolls back a failed batch and replays the same request only once', async () => {
  const db = await database()
  try {
    const saved = (await db.query<{ v: Saved }>("select public.rpc_create_character('Thalia','mage') as v"))
      .rows[0].v
    await db.query(
      `update characters set level=12,gold=150,world_pos='{"x":17,"z":-6}',currencies=currencies||'{"potions":10}' where id=$1`,
      [saved.id],
    )
    const req: Input = {
      id: saved.id,
      session: crypto.randomUUID(),
      seq: 1,
      motion: still(),
      version: saved.version,
      commands: [],
      runs: [],
      sync: true,
    }
    const now = Date.now()
    const send = (fail = false) =>
      db.transaction(async (tx) => {
        const reply = await advance(
          async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows,
          alice,
          req,
          now + req.seq * 180,
        )
        if (fail) throw new Error('simulated failure before commit')
        return reply
      })
    const state = async () =>
      (await db.query<{ v: Saved }>('select wind_private.hydrate($1) as v', [saved.id])).rows[0].v
    req.version = (await send()).version
    req.seq++
    req.commands = [{ type: 'act', action: 'buyBatch', lock: '-1:10:5,-4:2:18,2:1:40' }]
    const before = await state()
    await assert.rejects(send(true), /simulated failure/)
    assert.deepEqual(await state(), before)
    const receipt = await send()
    assert.ok(receipt.frame.events.some((e) => e.purchase?.ok))
    const after = await state()
    assert.equal(after.profile.gold, 24)
    assert.equal(after.profile.potions, 20)
    assert.equal(after.profile.growth.iron, 2)
    assert.equal(after.profile.growth.gear.length, 2)
    assert.equal((await send()).version, receipt.version)
    assert.deepEqual(await state(), after)
    req.version = receipt.version
    req.seq++
    assert.ok((await send()).frame.events.some((e) => e.purchase?.ok === false))
    assert.deepEqual((await state()).profile, after.profile)
  } finally {
    await db.close()
  }
})
