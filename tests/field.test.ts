import { ImpactPause } from '../src/world/effects.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, starter, still, kits } from '../src/game.ts'
import { roles } from '../src/classes.ts'
import { Assist } from '../src/assist.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { distance, fieldEdge, floorAt, huntingGround, gate, bridge } from '../src/world/land.ts'
import { active } from '../src/progression.ts'
const dt = 0.025
function setup(role: (typeof roles)[number] = 'Mage') {
  const realm = new Realm()
  const p = realm.join('player', { ...starter('Luna'), role, level: 8, quest: 1, gold: 900, potions: 5 })
  for (let i = 0; i < 5; i++) realm.act(p.id, 'train', i + ',0')
  assert.deepEqual(p.growth.ranks.slice(0, 5), [1, 1, 1, 1, 1])
  return { realm, p, auto: new Assist() }
}
test('Every pack spawns on the clear plateau and returns when pulled toward Haven', () => {
  const { p, realm } = setup()
  const packs = realm.foes.filter((m) => !m.boss && m.level <= 6)
  assert.equal(packs.length, 40)
  for (const f of packs) {
    assert.ok(huntingGround(f) && fieldEdge(f.x, f.z) <= 20)
    assert.ok(f.x - 24.5 >= 24 && distance(f, gate) >= 20 && distance(f, bridge) >= 24)
    assert.equal(f.y, 23.75)
    for (let x = -20; x <= 20; x++)
      for (let z = -20; z <= 20; z++) assert.equal(floorAt(f.x + x, f.z + z), 23.75)
  }
  const m = packs[0]
  m.hp--
  Object.assign(p, { x: 49, z: m.z })
  for (let i = 0; i < 40; i++) realm.step(dt)
  assert.ok(m.x < m.home.x)
  p.x = 25
  for (let i = 0; i < 120; i++) {
    realm.step(dt)
    assert.ok(packs.every(huntingGround))
  }
  assert.ok(distance(m, m.home) < 0.2)
})
for (const role of roles)
  for (const enabled of [true, false])
    test(role + ' pincers with Auto ' + enabled, () => {
      for (const count of [2, 3, 5]) {
        const { p, realm, auto } = setup(role)
        Object.assign(p, { x: 75, z: 0, hp: 150 })
        realm.foes = realm.foes.slice(0, count)
        realm.foes.forEach((m, i) => {
          const home = { x: p.x + [-0.1, 0.1, 0, 0, 0][i], z: [0, 0, -0.1, 0.1, 0][i] }
          Object.assign(m, home, {
            home,
            passive: false,
            warning: dt,
            victim: p.id,
            blast: { x: p.x, z: p.z },
            hp: 5000,
            max: 5000,
          })
        })
        if (enabled) auto.toggle(p)
        function tick(z: number, lift = 0) {
          const motion = { ...still(), manual: true, z, lift }
          auto.tick(dt, p, realm.foes, motion, () => assert.fail('Auto took manual input'))
          realm.inputs.set(p.id, motion)
          realm.step(dt)
          assert.ok([p.x, p.y, p.z, p.vx, p.vy, p.vz, p.facingLock, ...p.cds].every(Number.isFinite))
        }
        tick(1, 1)
        assert.ok(p.z < 0 && p.vz < 0)
        realm.act(p.id, 5)
        assert.equal(p.potions, 4)
        for (const k of [0, ...active]) {
          p.mp = 90
          realm.act(p.id, k, realm.foes[k % count].id)
          assert.ok(p.cds[k] > 0)
          tick(1)
        }
        assert.ok(p.y > 23.75 && p.vy > 0)
        const before = p.z
        tick(-1)
        assert.ok(p.z > before && p.vz > 0)
        for (let i = 0; i < 55; i++) tick(-1)
        assert.ok(p.z > 4)
        assert.deepEqual([p.facingLock, p.leap, p.charge, p.dash, p.queued], [0, 0, 0, 0, false])
      }
    })
for (const d of [0, 8, 15, 18, 20])
  test('Fresh Mage basic from ' + d + ' blocks', () => {
    const { realm, p } = setup()
    const m = realm.foes[0]
    realm.foes = [m]
    Object.assign(p, { x: m.x - d, z: m.z })
    const x = p.x
    realm.act(p.id, 0, m.id)
    assert.equal(m.hp, m.max)
    for (let i = 0; i < 11; i++) realm.step(dt)
    assert.ok(m.hp < m.max)
    assert.equal(p.x, x)
    assert.equal(p.dash, 0)
  })
test('Mage ranged spell kit, chain cap, ward, chill and AoE', () => {
  const { realm, p } = setup()
  assert.deepEqual(
    [0, ...active].map((i) => kits.Mage[i].name),
    [
      'Arcane Bolt',
      'Ember Meteorite',
      'Frost Nova',
      'Stormcall Chain',
      'Arcane Ward',
      'Celestial Cataclysm',
    ],
  )
  Object.assign(p, { x: 60, z: 0 })
  realm.foes = realm.foes.slice(0, 5)
  realm.foes.forEach((m, i) => {
    const home = { x: 78 + (i % 2) * 2, z: Math.floor(i / 2) * 2 }
    Object.assign(m, home, { home, hp: 9000, max: 9000 })
  })
  const m = realm.foes[0]
  for (const k of [1, 3, 7, 4, 2]) {
    p.mp = 80
    if (k === 2) Object.assign(m, { x: 62, z: 0 })
    const prior = distance(p, m)
    realm.events = []
    realm.act(p.id, k, m.id)
    assert.equal(realm.events[0].skill, k)
    for (let i = 0; i < 32; i++) realm.step(dt)
    const hits = realm.events.filter((e) => e.damageOnly && e.skill === k)
    if (k === 4) assert.ok(p.ward >= 30 && p.roar > 7 && p.roar <= 8)
    else if (k === 2) assert.ok(m.slow && distance(p, m) > prior)
    else if (k === 3) assert.equal(realm.events.find((e) => e.chain)?.chain?.length, 4)
    else assert.ok(hits.length >= 2)
  }
})
for (const role of ['Mage', 'Archer'] as const)
  for (const quest of [true, false])
    for (const start of [
      { x: 0, z: 11 },
      { x: 17, z: -6 },
      { x: 15, z: 16 },
    ])
      test(role + ' crosses gate from ' + start.x + ' and stops at range, navigation ' + quest, () => {
        const { p, realm, auto } = setup(role)
        Object.assign(p, start)
        const nav = new QuestNavigator(auto, { mount() {}, interact() {}, select() {}, announce() {} })
        if (quest) nav.start(p)
        else auto.toggle(p)
        let crossed = false,
          first = 0,
          locked = ''
        for (let i = 0; i < 400; i++) {
          const motion = still()
          nav.tick(dt, p, realm.foes, motion)
          auto.tick(dt, p, realm.foes, motion, (k, id) => {
            const m = realm.foes.find((m) => m.id === id)!
            if (!first) {
              first = distance(p, m)
              locked = id
            }
            assert.equal(id, locked)
            realm.act(p.id, k, id)
          })
          realm.inputs.set(p.id, motion)
          realm.step(dt)
          if (Math.abs(p.x - 22) < 1) {
            crossed = true
            assert.ok(Math.abs(p.z) < 2)
          }
          if (p.cds[0]) break
        }
        assert.ok(crossed && first >= 13 && first <= 16, 'engagement ' + first)
        assert.ok(
          p.cds[0] &&
            distance(
              p,
              realm.foes.find((m) => m.id === locked)!,
            ) >= 11,
        )
      })

test('Simultaneous impact pauses consume at most 45 ms every quarter second', () => {
  const pause = new ImpactPause()
  for (let i = 0; i < 5; i++) pause.trigger(0, 0.1)
  assert.equal(pause.consume(0.03), 0.03)
  pause.trigger(0.03, 0.045)
  assert.ok(Math.abs(pause.consume(0.07) - 0.015) < 1e-9)
  pause.trigger(0.249, 0.045)
  assert.equal(pause.consume(0.1), 0)
  pause.trigger(0.25, 0.025)
  assert.equal(pause.consume(0.1), 0.025)
})
