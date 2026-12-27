import { trained as starter } from './trained.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { derived } from '../src/progression.ts'
import { Realm, profile } from '../src/game.ts'
import { BOUND, distance, floorAt, keep, terrain } from '../src/world/land.ts'

function advance(realm: Realm, seconds: number) {
  for (let i = 0; i < seconds * 40; i++) realm.step(0.025)
}
test('flight, landing, world bounds and repeat visits to the keep', () => {
  const r = new Realm()
  const h = r.join('a', { ...starter(), mounts: [8], equipped: 8 })
  const yaw = Math.atan2(keep.x - h.x, h.z - keep.z)
  r.act(h.id, 6)
  // Clear the north cottages before flying to the keep.
  r.inputs.set(h.id, { yaw, x: 0, z: 0, fast: false, lift: 1 })
  advance(r, 1)
  r.inputs.set(h.id, { yaw, x: 0, z: 1, fast: false, lift: 0 })
  advance(r, distance(h, keep) / 19.7 + 0.16)
  assert.ok(distance(h, keep) < 1)
  assert.equal(h.quest, 0)
  assert.equal(h.level, 1)
  assert.equal(h.xp, 0)
  assert.ok(h.y > terrain(h.x, h.z) + 5)
  r.inputs.get(h.id)!.z = 0
  r.act(h.id, 6)
  advance(r, 3)
  assert.equal(h.y, floorAt(h.x, h.z))
  r.act(h.id, 6)
  advance(r, 1)
  assert.equal(h.xp, 0)
  r.inputs.get(h.id)!.z = 1
  advance(r, 24)
  assert.ok(h.z >= -BOUND && h.x <= BOUND)
})
test('cooperative kills give one award to each contributor and respawn once', () => {
  const r = new Realm()
  const a = r.join('a', starter()),
    b = r.join('b', starter())
  const m = r.foes[0]
  m.hp = 58 // Both players contribute to the final hits.
  for (const h of [a, b]) Object.assign(h, { x: m.x, z: m.z + 1, y: m.y, quest: 1 })
  r.act('a', 0)
  const hp = m.hp
  r.act('a', 0)
  assert.equal(m.hp, hp)
  advance(r, 0.2)
  r.act('b', 1)
  advance(r, 0.55)
  assert.equal(m.hp, 0)
  for (const h of [a, b]) {
    assert.equal(h.xp, 24)
    assert.equal(h.progress, 1)
    assert.equal(h.gold, 7)
  }
  r.leave('b')
  r.leave('a')
  advance(r, 19)
  assert.equal(m.hp, m.max)
  assert.equal(m.wait, 0)
  assert.equal(r.assists.size, 0)
})
test('harvesting, brewing, upgrades and health checks respect available resources', () => {
  const r = new Realm()
  const h = r.join('a', { ...starter(), quest: 3, potions: 3, gold: 15 })
  r.act(h.id, 'gather')
  assert.equal(h.crystals, 0)
  for (const n of r.nodes.slice(0, 2)) {
    Object.assign(h, { x: n.x, y: floorAt(n.x, n.z), z: n.z })
    r.act(h.id, 'gather')
    r.act(h.id, 'gather')
  }
  assert.equal(h.crystals, 2)
  assert.equal(h.quest, 3)
  r.act(h.id, 'forge')
  r.act(h.id, 'forge')
  assert.equal(h.blade, 2)
  assert.equal(h.gold, 5)
  assert.equal(h.crystals, 0)
  h.crystals = 1
  r.act(h.id, 'brew')
  assert.equal(h.potions, 4)
  r.act(h.id, 5)
  assert.equal(h.potions, 4)
  h.hp -= 32
  r.act(h.id, 5)
  assert.equal(h.potions, 3)
  assert.equal(h.hp, derived(h).hp)
  assert.equal(h.gold, 0)
})
test('boss progression and revival preserve durable progress', () => {
  const r = new Realm()
  const h = r.join('a', { ...starter(), quest: 6, blade: 5, level: 7, potions: 3 })
  const m = r.foes.find((f) => f.boss)!
  Object.assign(h, { x: m.x, y: m.y, z: m.z + 1 })
  for (let i = 0; i < 34 && m.hp; i++) {
    r.act(h.id, 0, m.id)
    advance(r, 0.55)
  }
  assert.equal(m.hp, 0)
  assert.equal(h.quest, 7)
  assert.equal(h.crystals, 3)
  const before = profile(h)
  const foe = r.foes[2]
  Object.assign(h, { x: foe.x, z: foe.z, y: foe.y, hp: 1 })
  advance(r, 1)
  assert.equal(h.hp, derived(h).hp)
  assert.deepEqual(profile(h), before)
})
