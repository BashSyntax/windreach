import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { Realm, profile, spawn, starter } from '../src/game.ts'
import { compare, upgrade } from '../src/ui/compare.ts'
import { entry, gearDetails, itemSlot } from '../src/ui/items.ts'
import { discover, stones, denied } from '../src/waystones.ts'
import { zone, floorAt, distance } from '../src/world/land.ts'
import { slide } from '../src/world/collision.ts'
import { knight } from '../src/world/models.ts'
import { showcase } from '../src/ui/showcase.ts'

test('Gear deltas compare actual builds and exclude worn, weaker, tied and incompatible gear', () => {
  const h = spawn('a', { ...starter(), role: 'Archer' })
  const gear = h.growth.gear
  const g = gear[0]
  g.level = 7
  g.tier = 2
  const candidate = { ...g, worn: false, id: 2, level: 10 }
  const badge = (i: typeof g) =>
    itemSlot(h, entry(h, i), 'data-piece="2"', false, false, { bagItem: true }).includes('gearUp')
  assert.ok(badge(candidate))
  for (const item of [
    g,
    { ...candidate, level: 7 },
    { ...candidate, level: 1 },
    { ...candidate, job: 'Mage' as const },
  ])
    assert.ok(!badge(item))
  assert.match(compare(h, candidate), /class="up">Attack 59 \(\+11 ▲\)/)
  assert.match(compare(h, { ...candidate, level: 1 }), /class="down">Attack 27 \(-21 ▼\)/)
  assert.match(compare(h, { ...candidate, level: 7 }), /class="same">Attack 48 \(=\)/)
  assert.match(gearDetails(h, { ...candidate, job: 'Mage' }), /classSeal wrong">Mage Only/)
  assert.equal(compare(h, { ...candidate, job: 'Mage' }), '')
  const armor = { ...candidate, slot: 1 }
  assert.ok(upgrade(h, armor))
  assert.match(compare(h, armor), /Comparing vs Empty Slot.*Equipping activates: Galehawk Ranger \(2\/3\)/)
  gear.push({ ...armor, worn: true }, { ...armor, id: 3, slot: 2, worn: true })
  const loss = compare(h, { ...armor, id: 4, tier: 1 })
  assert.match(loss, /Loses: -8% Lifesteal ▼/)
  assert.match(loss, /Warning: Breaks Galehawk Ranger \(3\/3\)/)
  assert.equal(gear.length, 3)
})
test('Legacy save, aerial discovery, JSON roundtrip, authoritative fee and ten-second cooldown', () => {
  const r = new Realm(),
    save = starter()
  Reflect.deleteProperty(save.growth, 'unlockedWaystones')
  const h = r.join('A', save)
  const [home, , s] = stones
  assert.deepEqual(h.growth.unlockedWaystones, ['haven'])
  h.gold = 100
  r.act(h.id, 'waystone', s.id)
  assert.equal(h.gold, 100)
  Object.assign(h, { x: s.x + 16, z: s.z, y: 60, flying: true })
  assert.equal(discover(h), s)
  assert.equal(discover(h), undefined)
  const copy = new Realm().join('B', JSON.parse(JSON.stringify(profile(h))))
  assert.deepEqual(copy.growth.unlockedWaystones, ['haven', s.id])
  Object.assign(h, home.pad, { flying: false })
  for (const state of [{ travelCombat: 1 }, { recovery: 1 }, { room: 'vault' }, { room: 'raid' }]) {
    Object.assign(h, state)
    r.act(h.id, 'waystone', s.id)
    assert.equal(distance(h, home.pad), 0)
    assert.equal(h.gold, 100)
    assert.equal(h.growth.travelWait, undefined)
    Object.assign(h, { travelCombat: 0, recovery: 0, room: '' })
  }
  r.act(h.id, 'waystone', s.id)
  assert.equal(distance(h, s.pad), 0)
  assert.equal(h.gold, 100 - s.fee)
  r.act(h.id, 'waystone', 'haven')
  assert.equal(distance(h, s.pad), 0)
  r.foes = []
  for (let i = 0; i < 399; i++) r.step(0.025)
  assert.match(denied(h, home), /Cooldown/)
  r.step(0.025)
  r.act(h.id, 'waystone', 'haven')
  assert.equal(distance(h, home.pad), 0)
  assert.equal(h.gold, 90)
})
test('Travel guards and stable landing pads', () => {
  const h = spawn('a', starter()),
    s = stones[2]
  h.growth.unlockedWaystones = ['haven', s.id]
  h.gold = 50
  assert.equal(denied(h, s), '')
  assert.ok(denied(h, s, true))
  for (const state of [
    { room: 'raid' },
    { room: 'vault' },
    { recovery: 1 },
    { travelCombat: 2 },
    { gold: 0 },
    { downed: true },
    s.pad,
  ])
    assert.ok(denied({ ...h, ...state }, s))
  for (const v of stones) {
    const p = { ...v.pad, flying: false }
    assert.equal(floorAt(v.x, v.z), p.y, v.name)
    assert.equal(zone(p.x, p.z), v.name)
    assert.equal(p.y, floorAt(p.x, p.z))
    slide(p, 0.01, 0)
    assert.ok(distance(p, v.pad) < 0.03, v.name)
  }
})
for (const role of ['Warrior', 'Archer', 'Mage', 'Assassin'] as const)
  test(role + ' signature is replayable and finite through idle', () => {
    const scene = new Scene(),
      m = knight(role),
      pose = showcase(scene)
    scene.add(m.root)
    for (let j = 0; j < 2; j++) {
      for (const t of [0, 0.32, 0.82, 1.1, 1.65, 2]) {
        const phase = pose(m, role, t, 0)
        scene.updateMatrixWorld()
        m.root.traverse((n) => assert.ok(n.matrixWorld.elements.every(Number.isFinite)))
        if (t === 0.82) {
          assert.ok(phase > 0 && phase < 1)
          if (role === 'Archer') assert.ok(m.bow!.nockOffset > 0 && m.bow!.shaft.visible)
        }
        if (t >= 1.65) {
          assert.equal(phase, 1)
          assert.ok(!m.bow?.shaft.visible)
        }
      }
    }
  })
