import { trained as starter } from './trained.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Realm, still } from '../src/game.ts'
import { Navigation } from '../src/interaction.ts'
import { knight } from '../src/world/models.ts'
import { arrival, distance, floorAt } from '../src/world/land.ts'

function arena() {
  const r = new Realm(),
    p = r.join('a', starter()),
    m = r.foes[0]
  Object.assign(m, { hp: 58, max: 58, x: 2.55, z: p.z - 2.3, home: { x: 2.55, z: p.z - 2.3 } })
  r.foes.splice(0, r.foes.length, m)
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) r.step(0.025)
  }
  return { r, p, m, tick }
}
test('early input ignored, last 35% queues once, finisher staggers and window resets', () => {
  const { r, p, m, tick } = arena()
  m.hp = 200
  const slash = () => r.act(p.id, 0, m.id)
  slash()
  tick(10)
  slash()
  assert.equal(p.queued, false)
  tick(2)
  slash()
  slash()
  assert.ok(p.queued)
  tick(6)
  assert.equal(p.combo, 2)
  tick(11)
  slash()
  tick(5)
  assert.equal(p.combo, 3)
  tick(12)
  assert.ok(m.stagger)
  assert.deepEqual(
    r.events.filter((e) => e.target === m.id).map((e) => e.amount),
    [24, 24, 36],
  )
  tick(23)
  assert.equal(p.combo, 0)
  slash()
  assert.equal(p.combo, 1)
})
test('lock steps into range and attacks a selected monster off axis', () => {
  const { r, p, m, tick } = arena()
  p.x = -3
  r.act(p.id, 0, m.id)
  tick(8)
  assert.ok(distance(p, m) < 4)
  assert.equal(m.hp, 34)
})
test('Whirlwind hits three times in all directions', () => {
  const { r, p, m, tick } = arena()
  const other = { ...m, id: 'other', x: 0, z: m.z + 4.3 }
  r.foes.push(other)
  r.act(p.id, 1)
  tick(20)
  assert.deepEqual([m.hp, other.hp], [13, 13])
})
test('Charge knocks back and stuns once', () => {
  const { r, p, m, tick } = arena()
  m.x = 0
  r.act(p.id, 2)
  tick(6)
  assert.ok(m.stun && m.z < arrival.z - 3)
  assert.equal(m.hp, 22)
})
test('Leap holds damage until landing', () => {
  const { r, p, m, tick } = arena()
  p.yaw = Math.PI / 2
  Object.assign(m, { x: 5, z: p.z, y: floorAt(5, p.z) })
  r.act(p.id, 3)
  tick(10)
  assert.ok(p.y > floorAt(p.x, p.z))
  assert.equal(m.hp, 58)
  tick(25)
  assert.equal(m.hp, 9)
  assert.ok(m.stagger)
})
test('Roar buffs damage and recovery then expires', () => {
  const { r, p, m, tick } = arena()
  p.hp = 80
  p.recovery = 10
  r.act(p.id, 4)
  tick(40)
  assert.ok(Math.abs(p.hp - 81.5) < 0.001)
  r.act(p.id, 0)
  tick(9)
  assert.equal(m.hp, 28)
  r.foes.length = 0
  tick(280)
  assert.equal(p.roar, 0)
})
test('Execution cuts twice and sends a later wave down the lane', () => {
  const { r, p, m, tick } = arena()
  Object.assign(m, { hp: 200, x: 0 })
  r.act(p.id, 7)
  tick(14)
  assert.equal(m.hp, 136)
  tick(10)
  assert.equal(m.hp, 88)
})
test('yaw accelerates left and right, navigation yields immediately to manual movement', () => {
  const nav = new Navigation(),
    p = { x: 0, z: 0 },
    m = still()
  nav.steer(m, p, 0.016, -1)
  assert.ok(m.yaw < 0)
  for (let i = 0; i < 10; i++) nav.steer(m, p, 0.016, 1)
  assert.ok(m.yaw > 0)
  nav.destination = { x: 4, z: -1 }
  nav.steer(m, p, 0.016, 0)
  assert.ok(m.x > 0)
  for (const [x, z] of [
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 0],
  ]) {
    nav.destination = { x: 5, z: 0 }
    nav.steer({ ...m, x, z }, p, 0.016, 0)
    assert.equal(nav.destination, undefined)
  }
})
test('sword spine points forward and slightly up at rest, walking, running and jumping', () => {
  const model = knight()
  for (const [speed, vy] of [
    [0, 0],
    [6, 0],
    [10, 0],
    [5, 7],
  ]) {
    model.animate(1, 0.1, speed, 0, 0, vy, 0, 0, 0, 0, 0, 2, 1)
    const spine = model.tip
      .getWorldPosition(new Vector3())
      .sub(model.guard.getWorldPosition(new Vector3()))
      .normalize()
    assert.ok(
      Math.abs(spine.x) < 0.02 && spine.z < -0.93 && spine.y > 0.25 && spine.y < 0.36,
      spine.toArray().join(','),
    )
  }
})
test('tip traces opposite diagonals followed by a vertical cleave', () => {
  const model = knight()
  function pose(stage: number, age: number) {
    model.animate(0, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, age, stage)
    return model.tip.getWorldPosition(new Vector3())
  }
  for (const [stage, wind, side] of [
    [1, 0.095, 1],
    [2, 0.075, -1],
    [3, 0.19, 0],
  ]) {
    const high = pose(stage, wind),
      low = pose(stage, wind + 0.14)
    assert.ok(high.y > low.y + 1.5)
    if (side) assert.ok(high.x * side > 0.5 && low.x * side < -0.5)
    else assert.ok(Math.abs(high.x - low.x) < 0.01)
  }
})
