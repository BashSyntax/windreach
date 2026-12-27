import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { Realm, starter, still } from '../src/game.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { Assist } from '../src/assist.ts'
import { arrival, town, distance } from '../src/world/land.ts'
import { Bird, haven } from '../src/world/haven.ts'
import { disposeTree } from '../src/world/mesh.ts'
import * as R from '../src/progression.ts'

test('Best uses compatible CP upgrades, preserves locks, and cannot refill health by swapping', () => {
  const r = new Realm(),
    p = r.join('a', starter())
  const first = p.growth.gear[0]
  R.addGear(p, 0, 5, 3)
  const weak = R.addGear(p, 1, 1, 0, true),
    best = R.addGear(p, 1, 5, 3)
  const other = R.addGear(p, 1, 10, 4)
  Object.assign(other, { job: 'Mage' })
  r.act(p.id, 'lockGear', '1,1')
  const before = R.derived(p).cp
  r.act(p.id, 'autoEquip')
  assert.ok(R.derived(p).cp > before)
  assert.ok(first.worn && best.worn && !weak.worn && !other.worn)
  r.act(p.id, 'wear', '2')
  r.act(p.id, 'wear', String(other.id))
  assert.ok(first.worn && best.worn)
  p.hp = 23
  r.act(p.id, 'strip')
  assert.deepEqual(
    p.growth.gear.filter((i) => i.worn),
    [first],
  )
  r.act(p.id, 'autoEquip')
  assert.ok(Math.abs(p.hp - 23) < 1e-8)
  r.act(p.id, 'lockGear', '1,0')
  r.act(p.id, 'autoEquip')
  assert.equal(R.worn(p, 0)?.id, 2)
})
test('Locked items resist sale, stale junk confirmation and destructive forge attempts', () => {
  const p = new Realm().join('a', starter())
  p.gold = 10000
  p.growth.stars = 100
  const spare = R.addGear(p, 1, 1, 0),
    trash = R.addGear(p, 2, 1, 0)
  const ids = R.junk(p)
    .map((i) => i.id)
    .join()
  R.progress(p, 'lockGear', spare.id + ',1')
  assert.match(R.progress(p, 'sell', String(spare.id)), /Unlock/)
  assert.match(R.progress(p, 'junk', ids), /changed/)
  assert.equal(p.gold, 10000)
  R.progress(p, 'junk', String(trash.id))
  assert.ok(p.growth.gear.includes(spare) && !p.growth.gear.includes(trash))
  for (let next = 7; next <= 10; next++) {
    spare.plus = next - 1
    const before = structuredClone(p.growth)
    assert.match(R.enhance(p, spare.id, next, true, 0.999), /Unlock/)
    assert.deepEqual(p.growth, before)
  }
})
test('Southern arrival faces the fountain and every district has a reachable quest standoff', () => {
  for (const [index, target] of town.entries()) {
    for (const other of town) if (other !== target) assert.ok(distance(target, other) >= 14)
    for (const fromRoad of [false, true]) {
      const realm = new Realm(),
        p = realm.join('a', starter())
      assert.equal(distance(p, arrival), 0)
      assert.ok(p.z > 0 && p.x === 0 && p.yaw === 0)
      if (fromRoad) Object.assign(p, { x: 36, z: 0 })
      p.quest = [0, 5, 3, 2][index]
      let reached = -1
      const nav = new QuestNavigator(new Assist(), {
        announce() {},
        mount() {
          realm.act(p.id, 6)
        },
        select() {},
        interact(i) {
          reached = i
        },
      })
      nav.start(p, index === 1 ? 'shop' : index === 2 ? 'stable' : 'default')
      for (let i = 0; i < 1200 && nav.active; i++) {
        const m = still()
        nav.tick(0.025, p, realm.foes, m)
        realm.inputs.set(p.id, m)
        realm.step(0.025)
      }
      assert.equal(
        reached,
        index,
        target.name + ' from ' + (fromRoad ? 'road' : 'spawn') + ' at ' + p.x + ',' + p.z,
      )
      assert.ok(distance(p, target) < 4)
    }
  }
})
test('Ground birds scatter, circle, perch on the rim, bathe, shake dry and return', () => {
  const b = new Bird(1)
  assert.equal(b.mode, 'peck')
  assert.equal(b.step(0.02, [{ x: b.x, z: b.z }]), true)
  const modes = new Set<string>()
  for (let i = 0; i < 2000; i++) {
    modes.add(b.mode)
    b.step(0.025, [])
    assert.ok(Number.isFinite(b.x + b.y + b.z + b.wing + b.dip))
  }
  assert.deepEqual([...modes], ['scatter', 'circle', 'land', 'rim', 'bathe', 'shake', 'rise', 'peck'])
})
test('Plaza animates streams, droplets and ripples in bounded instance pools and releases buffers', () => {
  const scene = new Scene(),
    { update, inst, ripples, surface, birds } = haven(scene)
  assert.equal(birds.length, 12)
  const streams = inst.instanceMatrix,
    rings = ripples.instanceMatrix
  update(0, 0, [arrival])
  const water = streams.array.slice(0, 16),
    spray = streams.array.slice(32 * 16, 33 * 16),
    ring = rings.array.slice(0, 16)
  for (let i = 1; i <= 600; i++) {
    update(i / 20, 0.05, [arrival])
    assert.ok(inst.count <= streams.count && inst.count > 300)
  }
  assert.equal(surface.uniforms.time.value, 30)
  assert.equal(inst.instanceMatrix, streams)
  assert.equal(ripples.instanceMatrix, rings)
  update(30.073, 0.073, [arrival])
  assert.notDeepEqual(streams.array.slice(0, 16), water)
  assert.notDeepEqual(streams.array.slice(32 * 16, 33 * 16), spray)
  assert.notDeepEqual(rings.array.slice(0, 16), ring)
  assert.ok(streams.array.every(Number.isFinite) && rings.array.every(Number.isFinite))
  let released = 0
  for (const mesh of [inst, ripples]) mesh.addEventListener('dispose', () => released++)
  disposeTree(scene, true)
  assert.equal(released, 2)
})
