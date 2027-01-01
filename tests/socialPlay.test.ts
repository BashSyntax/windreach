import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { spawn, starter, type Hero } from '../src/game.ts'
import type { Link } from '../src/link.ts'
import {
  inspectCard,
  validCard,
  eligible,
  duelHit,
  emotes,
  fighter,
  ranked,
  type Packet,
} from '../src/socialPlay.ts'
import { Duel } from '../src/duel.ts'
import { duelRing, gesture } from '../src/world/socialStage.ts'
import { knight } from '../src/world/models.ts'
import { activeSet } from '../src/equipment.ts'
import { derived } from '../src/progression.ts'

const hero = (id: string) => spawn(id, starter(id))
test('Only real nearby overworld peers can duel', () => {
  const a = hero('a'),
    b = hero('b')
  assert.ok(eligible(a, b))
  assert.ok(!eligible(a, a))
  for (const bad of [
    { id: 'guide1' },
    { entityKind: 'npc' },
    { room: 'rift' },
    { downed: true },
    { x: a.x + 29 },
  ])
    assert.ok(!eligible(a, { ...b, ...bad } as Hero))
})
test('Inspect shares equipped pieces and exact combat summary without bag contents', () => {
  const h = hero('Rider')
  h.growth.gear = [0, 1, 2, 3].map((slot) => ({
    id: slot + 1,
    slot,
    level: 5,
    tier: 2,
    plus: 4,
    worn: slot !== 3,
  }))
  const c = inspectCard(h)
  assert.equal(c.activeSet?.count, 3)
  assert.equal(c.gear[0].rarity, 'Rare')
  assert.equal(c.gear[0].setId, c.activeSet?.set.name)
  assert.ok(validCard(c, h))
  assert.equal(c.gear.length, 3)
  assert.equal(activeSet(h.role, c.gear)?.count, 3)
  assert.equal(c.stats.def, derived(h).def)
  assert.ok(!validCard({ ...c, gear: [{ ...c.gear[0], plus: 19 }] }, h))
  assert.ok(!validCard({ ...c, stats: { ...c.stats, atk: NaN } }, h))
})
function pair() {
  const a = hero('Host'),
    b = hero('Guest')
  function side(h: Hero, other: Hero, send: (p: Packet) => void) {
    const link = {
      hero: h,
      cloud: {},
      events: [],
      directory: [other],
      act: () => (h.riding = -1),
      broadcast: (p: Packet) => send(structuredClone(p)),
    } as unknown as Link
    return new Duel(link, () => {})
  }
  const first: Duel = side(a, b, (p) => second.receive(a, p))
  const second: Duel = side(b, a, (p) => first.receive(b, p))
  return { a, b, first, second }
}
test('Duel accepts, dismounts, waits for FIGHT and restores unmodified PvE vitals after forfeit', () => {
  const { a, b, first, second } = pair()
  const before = [a.hp, a.mp, b.hp, b.mp]
  a.riding = b.riding = 1
  first.challenge(b)
  second.answer(true)
  assert.ok(first.match && second.match)
  assert.equal(a.riding + b.riding, -2)
  first.attack(1)
  assert.equal(first.match.seq, 1)
  first.match.start -= 3500
  first.attack(1)
  assert.equal(first.match.seq, 2)
  assert.equal(first.self?.mp, second.peer?.mp)
  assert.ok(second.self!.hp < b.hp)
  second.forfeit()
  assert.ok(!first.match && !second.match)
  assert.equal(first.result?.winner, a.name)
  assert.equal(second.result?.winner, a.name)
  assert.deepEqual([a.hp, a.mp, b.hp, b.mp], before)
})
test('Decline, timeout, stranger packets, disconnect and 5 second ring-out', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 100000 })
  const { a, b, first, second } = pair()
  first.challenge(b)
  second.answer(false)
  assert.ok(!first.pending && !second.pending)
  first.challenge(b)
  t.mock.timers.tick(15001)
  first.tick()
  second.tick()
  assert.ok(!first.pending && !second.pending)
  first.challenge(b)
  second.answer(true)
  first.receive(hero('stranger'), { type: 'duel_forfeit', to: a.id, key: first.match!.key })
  assert.ok(first.match)
  b.z += 19
  first.tick()
  t.mock.timers.tick(4900)
  first.tick()
  assert.ok(first.match)
  t.mock.timers.tick(100)
  first.tick()
  assert.ok(!first.match && !second.match)
  assert.equal(second.result?.winner, a.name)
  b.z -= 19
  first.challenge(b)
  second.answer(true)
  first.link.directory.length = 0
  first.tick()
  assert.ok(!first.match && !second.match)
})
test('Damage clamps at one, respects cooldown, distance, MISS, crit and lifesteal', () => {
  const a = fighter(hero('A')),
    b = fighter(hero('B'))
  a.hp = 50
  a.data.stats.crit = 60
  a.data.stats.lifesteal = 40
  b.data.stats.evade = 10
  assert.equal(duelHit(a, b, 0, 29, 0), undefined)
  assert.ok(duelHit(a, b, 0, 2, 0, () => 0)![1].miss)
  assert.equal(duelHit(a, b, 0, 2, 200), undefined)
  assert.ok(duelHit(a, b, 0, 2, 700, () => 0.3)![1].crit)
  assert.ok(a.hp > 50)
  b.hp = 2
  duelHit(a, b, 0, 2, 1500, () => 0.3)
  assert.equal(b.hp, 1)
})
test('Duel boundary and pennants reuse one group and detach after fight', () => {
  const scene = new Scene(),
    ring = duelRing(scene)
  ring.show({ x: 2, z: 2 })
  const root = scene.children[0]
  assert.equal(root.children.length, 9)
  ring.show()
  assert.equal(scene.children.length, 0)
  ring.show({ x: 5, z: 3 })
  assert.equal(scene.children[0], root)
  ring.dispose()
  assert.equal(scene.children.length, 0)
})
test('Boss contribution includes every attacker in denominator and sorts by damage', () => {
  const scores = ranked(
    [25, 10, 30, 5, 15, 15].map((damage, i) => ({ id: String(i), name: 'R' + i, role: 'Mage', damage })),
  )
  assert.deepEqual(
    scores.slice(0, 5).map((s) => s.share),
    [30, 25, 15, 15, 10],
  )
})
for (const role of ['Warrior', 'Archer', 'Mage', 'Assassin'] as const)
  test(role + ' emotes keep limbs attached and clear on animation resume', () => {
    const m = knight(role)
    const idle = () => m.animate(1, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, -1)
    for (const name of emotes) {
      idle()
      const arm = m.arms[1],
        base = arm.rotation.z
      gesture(m, { name, start: 0 }, 710)
      assert.notEqual(arm.rotation.z, base)
      assert.ok(arm.parent === m.torso && m.knees[0].parent?.parent === m.legs[0])
      if (name === 'Sit') assert.ok(m.hips.parent!.position.y < -0.5)
      idle()
      assert.equal(arm.rotation.z, base)
    }
  })
test('A finishing blow settles both clients at one duel HP without touching real vitals', () => {
  const { a, b, first, second } = pair()
  const before = [a.hp, a.mp, b.hp, b.mp]
  first.challenge(b)
  second.answer(true)
  first.match!.start -= 4000
  const target = first.peer!
  target.hp = 2
  target.data.stats.evade = 0
  first.attack(0)
  assert.equal(target.hp, 1)
  assert.ok(a.unlockedTitles?.includes('duel'))
  assert.ok(!b.unlockedTitles?.includes('duel'))
  assert.ok(!first.match && !second.match)
  assert.equal(first.result?.winner, a.name)
  assert.equal(second.result?.winner, a.name)
  assert.deepEqual([a.hp, a.mp, b.hp, b.mp], before)
})
