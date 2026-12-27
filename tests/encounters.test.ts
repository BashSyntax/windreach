import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, still, starter } from '../src/game.ts'
import { distance, arrival, town } from '../src/world/land.ts'
const tick = (r: Realm, n: number) => {
  for (let i = 0; i < n; i++) r.step(0.025)
}
test('Death clears scripts, inputs and combat even with a peer at the sanctuary', () => {
  const r = new Realm(),
    peer = r.join('b', starter()),
    p = r.join('a', starter()),
    m = r.foes[0]
  Object.assign(p, m.home, { hp: 1, dash: 0.5, facingLock: 2, queued: true })
  Object.assign(m, { warning: 0.01, blast: m.home, victim: p.id, passive: false })
  r.inputs.set(p.id, { ...still(), z: 1 })
  r.step(0.025)
  assert.ok(
    p.grace === 2.5 && distance(p, arrival) <= 8 && [peer, ...town].every((h) => distance(h, p) >= 2.5),
  )
  assert.ok(!p.speed && !p.queued && !p.dash && !p.facingLock && !r.inputs.get(p.id)?.z)
  r.act(p.id, 0)
  assert.ok(p.cds[0])
  for (const [x, z] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ]) {
    Object.assign(peer, { x: p.x, z: p.z })
    r.inputs.set(p.id, { ...still(), x, z, manual: true, lift: 1 })
    tick(r, 5)
    assert.ok((p.x - peer.x) * x - (p.z - peer.z) * z > 0 && Number.isFinite(p.vy))
  }
  assert.ok(p.y > peer.y)
})
for (const role of ['Mage', 'Archer'] as const)
  test(role + ' first hit chases, attacks and evades beyond gate', () => {
    const r = new Realm(),
      p = r.join('a', { ...starter(), role }),
      m = r.foes[0]
    Object.assign(p, m.home, { x: m.x - (role === 'Mage' ? 18 : 16) })
    r.act(p.id, 0, m.id)
    tick(r, 11)
    assert.equal(m.aggroTargetId, p.id)
    assert.ok(m.alert && m.x < m.home.x)
    tick(r, 225)
    assert.ok(r.events.some((e) => e.actor === m.id && e.target === p.id))
    p.x = 21
    tick(r, 1)
    const hp = m.hp
    r.hit(p, m, 1)
    assert.equal(hp, m.hp)
    assert.ok(m.evading)
    tick(r, 160)
    assert.ok(!m.evading && distance(m, m.home) < 0.1 && m.hp === m.max)
  })

import { Assist } from '../src/assist.ts'
import { profile } from '../src/game.ts'
for (const cmd of ['solo,1,1', 'summon']) {
  test('Play to victory via Auto ' + cmd, () => {
    const r = new Realm(),
      h = r.join('a', { ...starter(), role: 'Mage', level: 8, potions: 50 })
    h.growth.ranks.fill(3)
    r.act('a', 'encounter', cmd)
    const room = r.encounters.room(h)!,
      auto = new Assist(),
      seen = new Set<number>()
    auto.toggle(h)
    for (let i = 0; i < 6500 && !room.won; i++) {
      const input = still()
      auto.tick(0.025, h, room.foes, input, (k, id) => r.act('a', k, id))
      r.inputs.set(h.id, input)
      r.step(0.025)
      seen.add(room.raid ? room.phase : room.stage)
      if (h.downed && !h.revive) r.act('a', 'encounter', 'revive')
    }
    assert.ok(room.won)
    assert.deepEqual([...seen], [1, 2, 3])
    if (room.raid) assert.ok(room.summary.get(h.id)?.includes('Trophy Chest'))
    else r.act('a', 'encounter', 'Need')
    assert.ok(h.dragonShards >= 3 && h.growth.gear.length === 2)
    const saved = profile(h)
    tick(r, 600)
    assert.equal(h.gold, saved.gold)
    r.act('a', 'encounter', 'leave')
    assert.ok(!h.room && distance(h, arrival) <= 8)
    assert.equal(r.join('saved', saved).dragonShards, h.dragonShards)
  })
}
test('Real party requires unanimous readiness, isolated dungeon, need beats greed', () => {
  const r = new Realm()
  const [a, b, c] = ['Ayla', 'Bryn', 'Cole'].map((n) => r.join(n, { ...starter(n), level: 9 }))
  const act = (h: typeof a, v: string) => r.act(h.id, 'encounter', v)
  r.encounters.party = () => [a.name, b.name]
  act(a, 'party,2,1')
  act(a, 'accept')
  act(b, 'decline')
  assert.ok(!a.room)
  act(a, 'party,2,1')
  tick(r, 810)
  assert.equal(r.encounters.checks.size, 0)
  act(a, 'party,2,1')
  act(a, 'accept')
  assert.ok(!a.room)
  act(b, 'accept')
  act(c, 'solo,1,0')
  const room = r.encounters.room(a)!
  assert.ok(room.id === b.room && room.id !== c.room && room.allies.length === 2)
  const m = room.foes[0]
  r.hit(c, m, 1)
  assert.equal(m.hp, m.max)
  assert.equal(r.forPlayer(r.snapshot(), c).heroes.length, 1)
  for (let i = 0; i < 3; i++) {
    for (const f of room.foes) r.hit(a, f, 1, 1, 999)
    tick(r, 1)
  }
  assert.ok(room.lootTime === 15)
  act(b, 'Greed')
  act(a, 'Need')
  assert.ok(room.winner.includes(a.name) && a.dragonShards > b.dragonShards)
  assert.ok(room.rolls.every((a) => a.dice <= 100 && (a.choice === 'Pass' || a.dice >= 1)))
  const earned = a.dragonShards
  act(a, 'Need')
  assert.equal(a.dragonShards, earned)
})
test('Raid schedule, five-second revival, runestones and reward tiers', () => {
  const r = new Realm(),
    p = r.join('a', starter('Thorn'))
  r.encounters.next = 0.01
  tick(r, 1)
  r.act(p.id, 'encounter', 'raid')
  const room = r.encounters.room(p)!,
    boss = room.foes[0]
  r.hit(p, boss, 1, 1, 100)
  const score = room.scores.find((s) => s.id === p.id)!
  const dmg = score.damage
  p.grace = 0
  r.hurt(p, boss, 9999)
  r.act(p.id, 'encounter', 'revive')
  assert.ok(p.downed)
  tick(r, 202)
  r.act(p.id, 'encounter', 'revive')
  assert.ok(!p.downed && p.hp && score.damage === dmg)
  boss.hp = boss.max * 0.6
  tick(r, 1)
  assert.equal(room.phase, 2)
  boss.hp = boss.max * 0.28
  tick(r, 1)
  assert.equal(room.phase, 3)
  for (const stone of room.foes.slice(1)) r.hit(p, stone, 1, 1, 100)
  tick(r, 1)
  assert.ok(room.breakTime > 6)
  r.hit(p, boss, 1, 1, 2000)
  tick(r, 1)
  assert.ok(room.won && p.cores === 1 && room.summary.get(p.id)?.includes('MVP'))
})

test('A single ranged pull holds first threat, leaves neighbors idle, and resets past 40 blocks', () => {
  const r = new Realm(),
    a = r.join('a', starter('Ayla')),
    b = r.join('b', starter('Bryn')),
    m = r.foes[0]
  Object.assign(a, { x: m.x + 25, z: m.z })
  Object.assign(b, { x: m.x + 23, z: m.z })
  r.hit(a, m, 0)
  r.hit(b, m, 0)
  tick(r, 20)
  assert.equal(m.aggroTargetId, a.id)
  assert.ok(m.x > m.home.x)
  assert.ok(r.foes.slice(1).every((f) => !f.aggroTargetId))
  a.x = m.home.x + 41
  tick(r, 1)
  assert.ok(m.evading)
  tick(r, 18)
  assert.equal(m.hp, m.max)
  assert.equal(distance(m, m.home), 0)
})
