import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, starter, profile, still } from '../src/game.ts'
import { town } from '../src/world/land.ts'
import { mounts, craft, mountLoot, rollSeal, odds, ranks } from '../src/mounts.ts'
test('first bridle gates mount, awards one box and persists ownership', () => {
  const r = new Realm(),
    p = r.join('a', starter())
  assert.deepEqual(p.mounts, [])
  r.act('a', 6)
  assert.equal(p.riding, -1)
  Object.assign(p, town[2])
  r.act('a', 'stable')
  assert.equal(p.bridle, 0)
  p.level = 3
  r.act('a', 'stable')
  for (let i = 0; i < 2; i++) mountLoot(p, 1, () => {})
  assert.equal(p.boxes, 1)
  r.act('a', 'openBox')
  assert.equal(p.equipped, 0)
  assert.equal(p.boxes, 0)
  r.act('a', 6)
  assert.equal(p.riding, 0)
  assert.equal(p.flying, false)
  const saved = r.join('b', profile(p))
  assert.equal(saved.equipped, 0)
  assert.equal(saved.riding, -1)
})
test('ten mounts, ground jump vs flight, ownership and rejected shard-only dragon craft', () => {
  assert.equal(mounts.length, 10)
  const r = new Realm(),
    p = r.join('a', { ...starter(), level: 5 })
  Object.assign(p, town[2])
  r.act('a', 'equip', '9')
  assert.equal(p.equipped, -1)
  p.dragonShards = 40
  r.act('a', 'craftMount', '9')
  assert.equal(p.dragonShards, 40)
  assert.equal(p.equipped, -1)
  mounts.forEach((m, i) => {
    assert.equal(m.name.includes('Dragon'), m.rank === 'S')
    const h = r.join('h' + i, { ...starter(), level: 4, mounts: [i] })
    r.act(h.id, 'summon', String(i))
    assert.equal(h.riding, i)
    assert.equal(h.flying, ['A', 'S'].includes(m.rank))
    r.inputs.set(h.id, { ...still(), z: 1, lift: 1 })
    for (let j = 0; j < 5; j++) r.step(0.025)
    assert.ok(h.vy > 0)
  })
})
test('seal odds match exact rank counts and duplicates yield shards', () => {
  assert.deepEqual(odds, [
    [100, 0, 0, 0],
    [0, 100, 0, 0],
    [0, 70, 30, 0],
  ])
  odds.forEach((weights, tier) => {
    const counts = [0, 0, 0, 0]
    for (let i = 0; i < 10000; i++)
      counts[ranks.indexOf(mounts[rollSeal(tier, (i + 0.5) / 10000, 0.5)].rank)]++
    assert.deepEqual(
      counts,
      weights.map((v) => Math.round(v * 100)),
    )
  })
  const r = new Realm(),
    p = r.join('a', { ...starter(), level: 5, seals: [1, 0, 0], mounts: mounts.map((_, i) => i) })
  r.act('a', 'seal', '0')
  assert.ok(p.shards > 0)
  assert.equal(p.seals[0], 0)
})
test('shop proximity, seal prices, dragon materials and saved collection', () => {
  const r = new Realm(),
    p = r.join('shop', { ...starter(), gold: 570, level: 3 })
  r.act(p.id, 'buySeal', '1')
  assert.equal(p.gold, 570)
  p.x = town[2].x
  p.z = town[2].z
  r.act(p.id, 'buySeal', '0')
  r.act(p.id, 'buySeal', '1')
  assert.deepEqual(p.seals, [1, 1, 0])
  assert.equal(p.gold, 85)
  p.dragonShards = 8
  r.act(p.id, 'craftSeal', '2')
  assert.equal(p.seals[2], 1)
  assert.equal(p.dragonShards, 0)
  p.shards = 120
  r.act(p.id, 'craftMount', '8')
  assert.equal(p.shards, 120)
  Object.assign(p, { gold: 5000, dragonShards: 30, cores: 3 })
  Object.assign(p.growth, { stars: 15, iron: 20 })
  assert.match(craft(p, 8, 0), /SUCCESS/)
  const saved = r.join('return', profile(p))
  assert.deepEqual(saved.mounts, [8])
  assert.equal(saved.equipped, 8)
  assert.deepEqual(saved.seals, [1, 1, 1])
})
