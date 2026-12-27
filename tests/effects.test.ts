import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, MeshBasicMaterial } from 'three'
import { pool, pose, windups } from '../src/world/effects.ts'
import { move, spawn, starter, still } from '../src/game.ts'

test('fixed pool wraps under burst load and releases GPU handles exactly once', () => {
  let released = 0
  const slots = pool(16, () => {
    const geometry = new BufferGeometry(),
      material = new MeshBasicMaterial()
    for (const object of [geometry, material]) object.addEventListener('dispose', () => released++)
    return { geometry, material }
  })
  const identities = new Set(slots.items)
  for (let i = 0; i < 10000; i++) assert.ok(identities.has(slots.take()))
  slots.clear((slot) => {
    slot.geometry.dispose()
    slot.material.dispose()
  })
  slots.clear(() => assert.fail())
  assert.equal(slots.items.length, 0)
  assert.equal(released, 32)
})
test('cast poses anticipate, strike and settle for every skill', () => {
  windups.forEach((windup, i) => {
    assert.equal(Math.abs(pose(0, i)), 0)
    assert.ok(pose(windup * 0.9, i) < 0)
    assert.ok(pose(windup + 0.09, i) > 0.99)
    assert.equal(pose(1, i), 0)
  })
})
test('dive stores momentum then climb spends it', () => {
  const h = spawn('a', starter())
  h.y = 90
  h.flying = true
  const input = { ...still(), pitch: 1, z: 1 }
  for (let i = 0; i < 40; i++) move(h, input, 0.025)
  const energy = h.energy
  assert.ok(h.speed > 30 && h.vy < 0)
  input.pitch = -1
  for (let i = 0; i < 12; i++) move(h, input, 0.025)
  assert.ok(h.vy > 0 && h.energy < energy)
})
