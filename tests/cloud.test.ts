import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { database, alice, bob } from './postgres.ts'
import {
  backend,
  Cadence,
  elect,
  Samples,
  wire,
  SaveClock,
  type Input,
  type Intent,
  type Saved,
} from '../src/backend/protocol.ts'
import { Realm, spawn, starter, still, type Hero } from '../src/game.ts'
import { advance } from '../server/online.ts'
import { chances, expansionPrices, recipe } from '../src/progression.ts'
import { mountRecipe } from '../src/mounts.ts'
import { manifest } from '../server/loading.ts'
let db: Awaited<ReturnType<typeof database>>
before(async () => {
  db = await database()
})
after(async () => {
  await db.close()
})
async function one<T = number>(expr: string, params: unknown[] = []) {
  return (await db.query<{ v: T }>('select ' + expr + ' as v', params)).rows[0]?.v
}
async function role(uid: string) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
  await db.exec('set role authenticated')
}
const create = (name: string, cls = 'mage') => one<Saved>('public.rpc_create_character($1,$2)', [name, cls])
test('provider auto, partial env, explicit LAN and online', () => {
  const env = { VITE_SUPABASE_URL: 'https://project.example', VITE_SUPABASE_ANON_KEY: 'public' }
  assert.equal(backend({}).mode, 'local')
  assert.equal(backend({ ...env, VITE_SUPABASE_URL: '' }).mode, 'local')
  assert.equal(backend({ ...env, VITE_BACKEND_MODE: 'local' }).mode, 'local')
  assert.equal(backend(env).mode, 'supabase')
  assert.equal(backend(env).name, 'Windreach Global 1')
})
test('movement budget, quantization, shortest yaw arc, out of order frames and host failover', () => {
  const c = new Cadence(),
    idle = new Cadence()
  let count = 0,
    rest = 0
  for (let ms = 0; ms < 1000; ms++) {
    if (c.due(ms, true)) count++
    if (idle.due(ms, false)) rest++
  }
  assert.ok(count <= 12 && count >= 10)
  assert.equal(rest, 1)
  const h = spawn('hero', starter()),
    s = new Samples()
  h.x = 1.234
  h.yaw = 3.12
  const packet = wire(h, 8)
  assert.equal(packet[1], 123)
  s.push(100, packet)
  h.x = 3.23
  h.yaw = -3.12
  s.push(200, wire(h, 9))
  s.push(250, packet)
  s.sample(250, h)
  assert.ok(Math.abs(h.x - 2.23) < 0.001 && Math.abs(Math.abs(h.yaw) - Math.PI) < 0.01)
  assert.equal(elect(['b', 'a'], 'b'), 'b')
  assert.equal(elect(['d', 'a'], 'b'), 'a')
})
test('save clock coalesces repeated events, idle saves, page hide', () => {
  const clock = new SaveClock()
  for (let i = 0; i < 300; i++) clock.mark(i)
  assert.ok(!clock.due(349) && clock.due(350) && !clock.due(351))
  assert.ok(clock.due(30350) && clock.due(30351, true))
})
test('SPA, cache headers, PWA icons and measured static assets', () => {
  const config = JSON.parse(readFileSync('vercel.json', 'utf8')),
    app = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  assert.equal(config.rewrites[0].destination, '/index.html')
  assert.match(JSON.stringify(config.headers), /immutable/)
  assert.equal(app.orientation, 'any')
  assert.equal(app.display, 'standalone')
  assert.deepEqual(app.display_override, ['fullscreen', 'standalone'])
  for (const i of app.icons) assert.ok(statSync('public' + i.src).size > 200)
  assert.equal(manifest({ a: 4, b: 8 }).totalBytes, 12)
})
test('migrations replay safely, RLS covers every gameplay table, cards reveal only cosmetics', async () => {
  const tables = (
    await db.query<{ relrowsecurity: boolean }>(
      "select relname,relrowsecurity from pg_class where relnamespace in ('public'::regnamespace,'wind_private'::regnamespace) and relkind='r' and relname<>'events'",
    )
  ).rows
  assert.equal(tables.length, 12)
  assert.ok(tables.every((t) => t.relrowsecurity))
  await role(alice)
  const a = await create('Alyssa')
  const baseline = starter('Alyssa')
  baseline.role = 'Mage'
  assert.deepEqual(a.profile, {
    ...baseline,
    growth: { ...baseline.growth, gear: [{ ...baseline.growth.gear[0], locked: false }] },
  })
  assert.equal(a.profile.growth.gear.length, 1)
  assert.equal(
    a.profile.growth.ranks.reduce((n, v) => n + v),
    0,
  )
  assert.equal(await one('public.rpc_resume()'), true)
  await db.exec('reset role;update auth.users set is_anonymous=false;set role authenticated')
  assert.equal(await one('public.rpc_resume()'), false)
  await role(bob)
  assert.equal(await one('(select count(*)::int from public.characters)'), 0)
  assert.equal(await one('(select count(*)::int from public.character_items)'), 0)
  assert.equal(await one("public.rpc_check_nickname('ALYSSA')->>'available'"), 'false')
  await assert.rejects(create('ALYSSA'))
  await assert.rejects(create('a!'))
  await assert.rejects(db.exec('update public.characters set gold=99999'))
  await assert.rejects(db.exec('select * from public.economy_audit_log'))
  await assert.rejects(one('wind_private.hydrate($1)', [a.id]))
  await assert.rejects(one('public.rpc_save_character_snapshot($1,1,\'{"auto":{}}\')', [a.id]))
  assert.deepEqual(
    Object.keys(
      (await db.query<Record<string, unknown>>('select * from public.public_character_cards')).rows[0],
    ),
    [
      'id',
      'nickname',
      'class_id',
      'level',
      'combat_power',
      'active_mount_id',
      'weapon_template_id',
      'weapon_enhancement',
    ],
  )
  await assert.rejects(
    one("public.rpc_record_raid_victory(gen_random_uuid(),$1,1,'[]',1,'{}',1)", [a.id]),
    /permission denied/,
  )
})
test('private Realtime channels accept owner inbox reads and reserve game state writes for the backend', async () => {
  await db.exec('reset role')
  const id = await one<string>("(select id from characters where nickname='Alyssa')")
  await db.exec("insert into realtime.messages values('presence')")
  const count = () => one('(select count(*)::int from realtime.messages)')
  await role(alice)
  await db.query("select set_config('realtime.topic',$1,false)", ['windreach:inbox:' + id])
  assert.equal(await count(), 1)
  await assert.rejects(db.exec("insert into realtime.messages values('broadcast')"))
  await role(bob)
  assert.equal(await count(), 0)
  await db.exec("set realtime.topic='windreach:dungeon:vault1'")
  assert.equal(await count(), 0)
  await db.exec("set realtime.topic='windreach:raid:ignis'")
  await assert.rejects(db.exec("insert into realtime.messages values('broadcast')"))
  await db.exec(
    "set realtime.topic='windreach:realm:main';insert into realtime.messages values('broadcast')",
  )
  assert.equal(await count(), 2)
})
test('social handshake, owner-only updates, stale tab and fabricated balance rejected', async () => {
  await role(bob)
  const b = await create('Borea', 'archer'),
    a = await one<string>("(select id from public.public_character_cards where nickname='Alyssa')")
  await one("public.rpc_social($1,$2,'request')", [b.id, a])
  await assert.rejects(one("public.rpc_social($1,$2,'accept')", [b.id, a]))
  await role(alice)
  await one("public.rpc_social($1,$2,'accept')", [a, b.id])
  assert.equal(await one('(select status from public.social_relations)'), 'friends')
  const save = (v: number, p: object) =>
    one<Saved>('public.rpc_save_character_snapshot($1,$2,$3)', [a, v, p])
  await assert.rejects(save(1, { auto: {}, gold: 999999 }))
  assert.equal((await save(1, { auto: { move: true } })).version, 2)
  await assert.rejects(save(1, { auto: {} }), /Stale/)
})
test('exact bag prices, all forge risk bands, locked/confirmation safeguards, audit trail', async () => {
  await role(alice)
  const { id } = await create('ForgeTest')
  await db.exec('reset role')
  await db.query('update characters set gold=999999 where id=$1', [id])
  const item = await one<string>('(select id from character_items where character_id=$1)', [id])
  for (const cost of expansionPrices) {
    const old = await one<string>('(select gold from characters where id=$1)', [id])
    const result = await one<Saved>('rpc_expand_bag_slots($1)', [id])
    assert.equal(+old - result.profile.gold, cost)
  }
  await assert.rejects(one('rpc_expand_bag_slots($1)', [id]))
  const forge = (confirm: boolean | null) =>
    one<Saved & { chance: number; success: boolean }>('rpc_forge_enhance_item($1,$2,$3)', [
      id,
      item,
      confirm,
    ])
  for (let n = 1; n <= 10; n++) {
    await db.query(
      `insert into character_items(id,character_id,serial_no,template_id,slot,item_level,rarity,enhancement,is_locked)
 values($1,$2,1,'mage-0-0',0,1,'Common',$3,true) on conflict(id) do update set enhancement=$3,is_locked=true`,
      [item, id, n - 1],
    )
    await db.query(
      `update characters set gold=10000,currencies=currencies||'{"enhancement_stones":100,"refined_iron":100,"starlight_crystals":100}'::jsonb where id=$1`,
      [id],
    )
    if (n >= 7) {
      await assert.rejects(forge(true))
      await db.query('update character_items set is_locked=false where id=$1', [item])
      await assert.rejects(forge(null))
      await assert.rejects(forge(false))
    }
    const r = await forge(true),
      p = r.profile,
      g = p.growth
    assert.equal(r.chance, chances[n - 1])
    const costs = Object.fromEntries(
      recipe(p, { ...starter().growth.gear[0], plus: n - 1 }).costs.map(([k, , v]) => [k, v]),
    )
    assert.deepEqual(
      [10000 - p.gold, 100 - g.stones, 100 - g.iron, 100 - g.stars],
      [costs.Gold, costs.Stones ?? 0, costs['Refined Iron'] ?? 0, costs.Starlight ?? 0],
    )
    assert.equal(g.gear[0]?.plus, r.success ? n : n >= 7 ? undefined : n >= 5 ? n - 2 : n - 1)
  }
  assert.equal(await one("(select count(*)::int from economy_audit_log where event='forge_attempt')"), 10)
})
test('craft rates, materials on success and failure, four-character cap', async () => {
  await role(alice)
  const { id } = await create('RiderTest')
  await db.exec('reset role')
  for (let i = 0; i < 10; i++) {
    await db.query(
      `update characters set level=8,gold=10000,currencies=currencies||'{"mount_shards":100,"dragon_shards":100,"refined_iron":100,"starlight_crystals":100,"ancient_dragon_cores":100}'::jsonb where id=$1`,
      [id],
    )
    const result = await one<Saved & { chance: number; success: boolean }>('rpc_craft_mount($1,$2)', [
      id,
      String(i),
    ])
    const p = result.profile,
      expected = mountRecipe(p, i)
    assert.equal(result.chance, expected.rate)
    assert.equal(p.mounts.includes(i), result.success)
    assert.deepEqual(
      [
        10000 - p.gold,
        100 - p.shards,
        100 - p.dragonShards,
        100 - p.growth.stars,
        100 - p.growth.iron,
        100 - p.cores,
      ],
      expected.costs.map((c) => c[2]),
    )
  }
  await role(alice)
  await create('Fourth', 'assassin')
  await assert.rejects(create('Fifth'), /Four slots/)
})
test('Edge transactions preserve party readiness, host migration, shared raid, whispers and exactly-once actions', async () => {
  await db.exec('reset role;update characters set level=8,gold=1000')
  const client = async (uid: string, name: string) => {
    const saved = await one<Saved>('(select wind_private.hydrate(id) from characters where nickname=$1)', [
      name,
    ])
    const req: Input = {
      id: saved.id,
      session: crypto.randomUUID(),
      seq: 0,
      motion: still(),
      version: saved.version,
      commands: [],
      runs: [],
      sync: true,
    }
    const run = () =>
      db.transaction((tx) =>
        advance(async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows, uid, req, now),
      )
    return {
      id: req.id,
      replay: run,
      send: (...commands: Intent[]) => {
        req.seq++
        req.runs = req.seq === 1 ? [] : [[7, still(), []]]
        req.commands = commands
        now += 180
        return run()
      },
    }
  }
  let now = Date.now()
  const a = await client(alice, 'Alyssa'),
    b = await client(bob, 'Borea')
  await a.send()
  await b.send()
  const rejected = await a.send({ type: 'party_invite', to: 'Mira' })
  assert.ok(rejected.frame.events.some((e) => e.message === 'Cannot invite NPCs to a party'))
  const bag = await a.send({ type: 'act', action: 'expandBag', lock: '40' })
  assert.equal(bag.frame.heroes.find((h) => h.id === a.id)?.gold, 500)
  assert.equal((await a.replay()).version, bag.version)
  await a.send({ type: 'party_invite', to: 'Borea' }, { type: 'chat', text: '/w Borea secret' })
  const inbox = (await b.send()).messages
  const invite = inbox.find((m) => m.type === 'party_invite')
  assert.ok(invite && inbox.some((m) => m.type === 'chat' && m.text === '[Whisper] secret'))
  await b.send({ type: 'party_invite_response', id: invite.request.id, reply: 'accept' })
  const act = (lock: string): Intent => ({ type: 'act', action: 'encounter', lock })
  await a.send(act('party,1,1'))
  assert.ok((await b.send()).frame.encounters?.check)
  await a.send(act('accept'))
  const joined = await b.send(act('accept'))
  assert.equal(joined.host, a.id)
  assert.equal(joined.frame.foes.length, 4)
  now += 3700
  assert.equal((await b.send()).host, b.id)
  // End the last vault wave, resolve the party roll and verify durable rewards.
  const vault = 'room:' + joined.frame.encounters!.room!.id
  const sim = await one<ReturnType<Realm['checkpoint']>>(
    "(select state->'simulation' from wind_private.realms where id=$1)",
    [vault],
  )
  sim.rooms[0].stage = 3
  for (const foe of sim.rooms[0].foes) foe.hp = 0
  await db.query(
    "update wind_private.realms set state=jsonb_set(state,'{simulation}',$1::jsonb) where id=$2",
    [sim, vault],
  )
  assert.ok((await a.send(act('Need'))).instance?.won)
  assert.match((await b.send(act('Pass'))).instance!.winner, /Alyssa/)
  await b.replay()
  const persisted = await one<Saved>('wind_private.hydrate($1)', [a.id])
  assert.equal(persisted.profile.gold, 650)
  assert.equal(persisted.profile.dragonShards, 3)
  await a.send(act('leave'))
  await b.send(act('leave'))
  await a.send(act('summon'))
  const raid = await b.send(act('raid'))
  assert.ok(raid.frame.encounters?.room?.raid)
  assert.equal(raid.frame.foes[0].id, (await a.send()).frame.foes[0].id)
  assert.equal(raid.frame.heroes.find((h: Hero) => h.id === a.id)?.gold, 0)
  // Fast-forward the simulation to a final staggered hit. Both real participants
  // contributed before the last AI strike, so each must get exactly one reward.
  const realm = new Realm()
  realm.restore(await one("(select state->'simulation' from wind_private.realms where id='raid:ignis')"))
  const r = realm.encounters.raid!
  const boss = r.foes[0]
  realm.encounters.damage(boss, a.id, 700)
  realm.encounters.damage(boss, b.id, 300)
  boss.hp = 71
  r.phase = 3
  Object.assign(r.allies[0], { x: boss.x, z: boss.z, clock: 0 })
  await db.query(
    "update wind_private.realms set state=jsonb_set(state,'{simulation}',$1::jsonb) where id='raid:ignis'",
    [realm.checkpoint()],
  )
  const clear = await a.send()
  assert.equal(clear.frame.encounters?.room?.won, true)
  assert.equal((await a.replay()).version, clear.version)
  await b.send()
  assert.equal(await one("(select count(*)::int from raid_records where mvp_nickname='Alyssa')"), 2)
  assert.equal(await one("(select count(*)::int from economy_audit_log where event='raid_reward')"), 2)
  assert.equal(Number(await one('(select gold from characters where id=$1)', [a.id])), 1250)
  const left = await b.send({ type: 'manage', op: 'leave', to: '' })
  assert.deepEqual(left.messages.find((m) => m.type === 'roster')?.data.party, [])
  assert.deepEqual((await a.send()).messages.find((m) => m.type === 'roster')?.data.party, [])
  assert.deepEqual(
    await one("(select state->'social'->'parties' from wind_private.realms where id='social:v2')"),
    [],
  )
  const other = await client(alice, 'Alyssa')
  await other.send()
  await assert.rejects(a.send(), /Stale/)
})
test('verified raid rewards and leaderboard roll back on replay', async () => {
  await db.exec('reset role')
  const p = await one<Saved>("(select wind_private.hydrate(id) from characters where nickname='Fourth')")
  const encounter = crypto.randomUUID()
  p.profile.gold += 600
  const record = () =>
    one('rpc_record_raid_victory($1,$2,54000,$3,$4,$5,800)', [
      encounter,
      p.id,
      JSON.stringify([{ id: p.id, name: p.profile.name, damage: 1234 }]),
      p.version,
      p.profile,
    ])
  await record()
  await assert.rejects(record())
  assert.equal(await one('(select tier from raid_records where character_id=$1)', [p.id]), 'MVP')
  assert.equal(Number(await one('(select gold from characters where id=$1)', [p.id])), p.profile.gold)
})

test('SQLite transfer preserves trusted progress, rejects taken nicknames and cannot replay', async () => {
  await db.exec('reset role')
  const p = starter('OldHero')
  p.level = 8
  p.gold = 6500
  p.mounts = [1, 7]
  p.growth.ranks[2] = 4
  p.growth.gear[0].plus = 6
  const code = await one<string>('(with x as (select gen_random_uuid() code) select code from x)')
  await db.query(
    "insert into wind_private.transfers(code,source_name,payload,power) values($1,'OldHero',$2,700)",
    [code, p],
  )
  await role(bob)
  const claim = (name: string) => one<Saved>('rpc_import_character($1,$2)', [code, name])
  await assert.rejects(claim('alyssa'))
  const saved = await claim('NewHero')
  assert.equal(saved.profile.name, 'NewHero')
  assert.equal(saved.profile.growth.gear[0].plus, 6)
  assert.equal(saved.profile.growth.ranks[2], 4)
  assert.equal(saved.profile.gold, 6500)
  assert.deepEqual(saved.profile.mounts, [1, 7])
  await assert.rejects(claim('Duplicate'), /expired/)
})
