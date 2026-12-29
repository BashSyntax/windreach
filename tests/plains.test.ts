import { trained as starter } from './trained.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, still, canFight, migrate, profile, spawn, matchesQuest, type Action } from '../src/game.ts'
import { Assist } from '../src/assist.ts'
import { Community } from '../src/community.ts'
import {
  town,
  meadow,
  ironwood,
  floorAt,
  nest,
  arch,
  excluded,
  distance,
  arenaRadius,
} from '../src/world/land.ts'
test('two 80m hunting squares, east-west road and 80m arena are flat', () => {
  for (const center of [meadow, ironwood, nest]) {
    for (let x = -40; x <= 40; x++)
      for (let z = -40; z <= 40; z++) {
        if (center === nest && Math.hypot(x, z) > 40) continue
        assert.equal(floorAt(x + center.x, z), 23.75)
      }
  }
  for (let x = nest.x; x <= ironwood.x; x++) assert.equal(floorAt(x, 0), 23.75)
})
test('no spawns or wandering across the buffer, warned attack and clean reset', () => {
  const r = new Realm(),
    boss = r.foes.find((m) => m.boss)!,
    p = r.join('p', { ...starter(), quest: 6, level: 7 })
  assert.ok(r.foes.every((m) => m.boss || !excluded(m)))
  Object.assign(r.foes[0], arch)
  Object.assign(p, nest)
  r.step(0.025)
  assert.ok(boss.warning && boss.blast)
  assert.ok(!excluded(r.foes[0]))
  const hp = p.hp
  for (let i = 0; i < 53; i++) r.step(0.025)
  assert.ok(p.hp < hp && p.hp > 0)
  r.hit(p, boss, 0)
  Object.assign(p, { x: arch.x + 1 })
  r.step(0.025)
  assert.equal(boss.hp, boss.max)
  assert.equal(distance(boss, nest), 0)
  assert.equal(boss.warning, 0)
  assert.ok(!r.assists.size)
})
for (const route of ['shop', 'elites'])
  test('readiness and gated Titan via ' + route, () => {
    const r = new Realm(),
      p = r.join('p', starter())
    Object.assign(p, nest)
    assert.ok(!canFight(p))
    Object.assign(p, { x: 0, z: 0 })
    for (const action of ['elder', 'elder', 'merchant', 'merchant'] as const) {
      Object.assign(p, town[action === 'elder' ? 0 : 1])
      r.act('p', action)
    }
    assert.equal(p.potions, 10)
    assert.equal(p.quest, 1)
    const kill = () => {
      const m = r.foes.find((f) => matchesQuest(p.quest, f) && f.hp)!
      Object.assign(p, m.home)
      m.hp = 1
      r.hit(p, m, 0)
    }
    for (let i = 0; i < 5; i++) kill()
    assert.ok(p.potions >= 15 && p.blade >= 2)
    for (let i = 0; i < 6; i++) kill()
    assert.ok(p.charm && p.level >= 4)
    for (let i = 0; i < 6; i++) kill()
    assert.equal(p.greater, 6)
    assert.equal(p.quest, 4)
    r.act('p', 6)
    Object.assign(p, arch, { y: 40 })
    r.step(0.025)
    assert.equal(p.quest, 5)
    assert.equal(p.greater, 11)
    Object.assign(p, { flying: false, ...town[1], y: 23.75 })
    for (let i = 0; i < 6; i++)
      if (route === 'shop') r.act('p', 'buy')
      else kill()
    assert.ok(p.level >= 7 && p.cloak && p.quest === 6 && p.greater === 19)
    Object.assign(p, nest)
    assert.ok(canFight(p))
    assert.deepEqual(migrate(profile(p)), profile(p))
  })
test('legacy progress keeps inventory and replaces obsolete counters', () => {
  const p = migrate({ quest: 4, progress: 9, level: 3, gold: 87, potions: 14, blade: 4 })
  assert.deepEqual([p.quest, p.progress, p.gold, p.potions, p.blade], [2, 0, 87, 14, 4])
})
test('Auto respects settings, manual pause, combo timing and potion threshold', () => {
  const r = new Realm(),
    p = r.join('p', { ...starter(), potions: 2, quest: 1 }),
    auto = new Assist()
  const f = r.foes[0]
  f.hp = f.max = 500
  const actions: Action[] = []
  const step = (dt = 0.025, m = still()) => {
    auto.tick(dt, p, r.foes, m, (a, id) => {
      actions.push(a)
      r.act('p', a, id)
    })
    r.inputs.set('p', m)
    r.step(0.025)
    return m
  }
  auto.toggle(p)
  auto.settings.skills = false
  assert.ok(step().x > 0)
  assert.ok(
    matchesQuest(
      1,
      r.foes.find((f) => f.id === auto.target)!,
    ),
  )
  step(0.025, { ...still(), x: 1 })
  assert.equal(step(1).x, 0)
  auto.target = f.id
  Object.assign(p, f.home, { z: f.z + 2, speed: 0 })
  step(0.6)
  for (let i = 0; i < 55; i++) step()
  assert.deepEqual(
    r.events
      .filter((e) => e.actor === 'p' && e.skill === 0 && !e.damageOnly)
      .slice(0, 3)
      .map((e) => e.stage),
    [1, 2, 3],
  )
  assert.deepEqual([...new Set(actions)], [0])
  auto.settings.basic = false
  auto.settings.allowed = [4]
  auto.settings.skills = true
  p.hp = 66
  step()
  assert.equal(p.potions, 2)
  p.hp = 65
  for (let i = 0; i < 64; i++) step()
  assert.equal(p.potions, 1)
  assert.ok(actions.includes(4))
  assert.ok(actions.every((i) => i === 0 || i === 4 || i === 5))
  auto.toggle(p)
  assert.ok(!auto.enabled)
})
test('Auto cannot approach or acquire Titan from outside', () => {
  const auto = new Assist(),
    r = new Realm(),
    p = spawn('p', { ...starter(), quest: 6, level: 7 })
  p.x = nest.x + arenaRadius + 2
  auto.toggle(p)
  for (const x of [arch.x + 1, nest.x]) {
    p.x = x
    const m = still()
    auto.tick(0.1, p, r.foes, m, () => assert.fail())
    assert.equal(m.x, 0)
    assert.equal(auto.target, '')
  }
  auto.toggle(p)
  auto.toggle(p)
  auto.tick(0.1, p, r.foes, still(), () => {})
  assert.equal(auto.target, r.foes.at(-1)!.id)
})
test('Auto dismounts only when enabled inside the Sanctum for the Trial', () => {
  const auto = new Assist()
  const r = new Realm()
  const p = spawn('p', { ...starter(), quest: 6, level: 7 })
  Object.assign(p, nest, { flying: true })
  auto.toggle(p)
  const actions: Action[] = []
  auto.tick(0.1, p, r.foes, still(), (i) => actions.push(i))
  assert.deepEqual(actions, [6])
})
for (const type of ['party_invite', 'friend_request'] as const)
  test(type + ' requires recipient consent, expires and rejects replay', () => {
    const c = new Community()
    for (const name of ['A', 'B', 'C']) c.people.set(name, { name, hp: 120, level: 1 })
    const count = () =>
      type === 'party_invite' ? c.roster('A').party.length : c.roster('A').friends.length
    const send = () => {
      c.command('A', { type, to: 'B' }, 0)
      return c.roster('A').pending[0].id
    }
    const answer = (name: string, id: string, reply: 'accept' | 'decline') =>
      c.command(
        name,
        { type: type === 'party_invite' ? 'party_invite_response' : 'friend_request_response', id, reply },
        10,
      )
    const first = send()
    assert.equal(send(), first)
    assert.equal(count(), 0)
    answer('C', first, 'accept')
    assert.equal(count(), 0)
    answer('B', first, 'decline')
    answer('B', first, 'accept')
    assert.equal(count(), 0)
    send()
    c.tick(30001)
    assert.equal(c.pending.size, 0)
    assert.equal(count(), 0)
    answer('B', send(), 'accept')
    assert.ok(count() > 0)
    assert.ok(
      type === 'party_invite' ? c.roster('B').party.length === 2 : c.roster('B').friends.includes('A'),
    )
  })
test('patrol NPCs cannot auto-accept party invitations', () => {
  const c = new Community()
  c.people.set('A', { name: 'A', hp: 100, level: 2 })
  c.command('A', { type: 'party_invite', to: 'Mira' }, 0)
  c.tick(1800)
  assert.equal(c.roster('A').party.length, 0)
  c.tick(2100)
  assert.equal(c.pending.size, 0)
  assert.equal(c.roster('A').party.length, 0)
})
test('Auto traverses the full hunting loop from Haven through Ironwood', () => {
  const r = new Realm(),
    p = r.join('p', starter()),
    auto = new Assist()
  Object.assign(p, town[0])
  r.act('p', 'elder')
  Object.assign(p, town[1])
  r.act('p', 'merchant')
  auto.toggle(p)
  for (let i = 0; i < 9000 && p.quest < 4; i++) {
    const m = still()
    auto.tick(0.025, p, r.foes, m, (k, id) => r.act('p', k, id))
    r.inputs.set('p', m)
    r.step(0.025)
    assert.ok(!excluded(p))
  }
  assert.equal(p.quest, 4)
})
test('manual loot stays unclaimed through reconnect until collected once', () => {
  const r = new Realm(),
    p = r.join('a', starter()),
    m = r.foes[0]
  Object.assign(p, m.home)
  r.act('a', 'manualLoot')
  m.hp = 1
  r.hit(p, m, 0)
  assert.equal(p.gold, 0)
  assert.equal(p.lootGold, 7)
  const saved = profile(p)
  r.leave('a')
  const again = r.join('a', saved)
  r.act('a', 'collect')
  r.act('a', 'collect')
  assert.equal(again.gold, 7)
  assert.equal(again.lootGold, 0)
})
test('a prepared level 7 Warrior can clear the full-health Titan using the awarded kit', () => {
  const r = new Realm()
  const p = r.join('p', {
    ...starter(),
    level: 7,
    quest: 6,
    blade: 4,
    charm: true,
    cloak: true,
    greater: 19,
  })
  Object.assign(p, nest, { x: nest.x + 16, y: floorAt(nest.x + 16, nest.z) })
  const auto = new Assist()
  auto.toggle(p)
  for (let i = 0; i < 2400 && p.quest === 6; i++) {
    const m = still()
    auto.tick(0.025, p, r.foes, m, (k, id) => r.act('p', k, id))
    r.inputs.set('p', m)
    r.step(0.025)
    assert.ok(canFight(p))
  }
  assert.equal(p.quest, 7)
  assert.equal(r.foes.find((f) => f.boss)?.hp, 0)
})
