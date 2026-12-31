import { test } from 'node:test'
import assert from 'node:assert/strict'
import { move, spawn, starter, still, Realm } from '../src/game.ts'
import { town, distance, floorAt } from '../src/world/land.ts'
import { slide } from '../src/world/collision.ts'
import { adventurers } from '../src/interaction.ts'
for (const npc of [...town, ...adventurers])
  test('walk through ' + npc.name + ' and reverse on both axes', () => {
    for (const [x, z] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const p = spawn('me', starter())
      p.x = npc.x - x * 1.6
      p.z = npc.z + z * 1.6
      p.yaw = Math.atan2(x, z)
      for (let i = 0; i < 21; i++) move(p, { ...still(), x, z }, 0.025)
      assert.ok((p.x - npc.x) * x - (p.z - npc.z) * z > 1)
      for (let i = 0; i < 42; i++) move(p, { ...still(), x: -x, z: -z }, 0.025)
      assert.ok((p.x - npc.x) * x - (p.z - npc.z) * z < -1)
    }
  })
test('depenetrate a pillar, slide, then recover without healing', () => {
  const r = new Realm(),
    p = r.join('a', starter())
  Object.assign(p, { x: 22, z: 7.75, hp: 22 })
  slide(p, 0, 0)
  assert.ok(distance(p, { x: 22, z: 7.75 }) > 1.6)
  slide(p, 0.7, -0.5)
  assert.ok(p.x > 22.6 && p.z > 6.6)
  r.act(p.id, 'unstuck')
  assert.ok(p.y === floorAt(p.x, p.z) && p.hp === 22 && p.z === 11)
})
test('a galloping mount passes through another hero at each friendly NPC', () => {
  for (const npc of town) {
    const r = new Realm(),
      p = r.join('rider', { ...starter(), level: 3, mounts: [2], equipped: 2 }),
      other = r.join('peer', starter())
    p.x = npc.x
    p.z = npc.z + 2
    other.x = npc.x
    other.z = npc.z
    r.act(p.id, 6)
    r.inputs.set(p.id, { ...still(), z: 1, fast: true })
    for (let i = 0; i < 16; i++) r.step(0.025)
    assert.ok(p.z < npc.z - 1 && p.speed > 10)
    assert.equal(other.z, npc.z)
  }
})
