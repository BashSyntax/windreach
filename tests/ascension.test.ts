import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Realm, starter, migrate, profile } from '../src/game.ts'
import { mountSkills, signatures, mountRecipe, craft, mounts } from '../src/mounts.ts'
import { town } from '../src/world/land.ts'
import * as R from '../src/progression.ts'
import { Batch, disposeTree } from '../src/world/mesh.ts'
import { forgeShape, auraBand } from '../src/world/weapon.ts'
import { knight, dragon } from '../src/world/models.ts'
import { mountMagic } from '../src/world/mountMagic.ts'

test('Twelve atomic expansions reject stale prices, enforce limits and preserve oversized legacy bags', () => {
  const p = new Realm().join('a', starter())
  const prices = [500, 1000, 1800, 3000, 4500, 6500, 9000, 12000, 16000, 21000, 27000, 35000]
  assert.deepEqual(R.expansionPrices, prices)
  for (const [i, cost] of prices.entries()) {
    const cap = 40 + i * 5
    assert.equal(p.bagCapacity, cap)
    p.gold = cost - 1
    assert.match(R.progress(p, 'expandBag', String(cap)), /Not enough/)
    assert.equal(p.gold, cost - 1)
    p.gold = cost * 3
    R.progress(p, 'expandBag', String(cap))
    R.progress(p, 'expandBag', String(cap))
    assert.equal(p.gold, cost * 2)
    assert.equal(p.bagCapacity, cap + 5)
    assert.equal(migrate(profile(p)).bagCapacity, cap + 5)
  }
  R.progress(p, 'expandBag', '100')
  assert.equal(p.bagCapacity, 100)
  for (let j = 0; j < 103; j++) R.addGear(p, 0, 1, 0)
  assert.equal(p.growth.gear.length, 100)
  assert.equal(p.growth.pending.length, 4)
  assert.equal(migrate({ growth: p.growth }).bagCapacity, 100)
  assert.equal(migrate({ mounts: [8] }).cores, 0)
  assert.deepEqual(migrate({ mounts: [8] }).mounts, [8])
})
for (const i of [6, 7, 8, 9])
  test(mounts[i].name + ' enforces rate boundary, full consumption and ownership', () => {
    const r = new Realm(),
      p = r.join('u', { ...starter(), level: 10 })
    Object.assign(p, town[2])
    const rate = i === 9 ? 10 : i === 8 ? 15 : 35
    const amounts = i >= 8 ? [i === 9 ? 7500 : 5000, 0, 30, 15, 20, 3] : [1800, 65, 6, 3, 5, 0]
    const fund = () => {
      ;[p.gold, p.shards, p.dragonShards, p.growth.stars, p.growth.iron, p.cores] = amounts
    }
    fund()
    assert.equal(mountRecipe(p, i).rate, rate)
    assert.deepEqual(
      mountRecipe(p, i).costs.map((c) => c[2]),
      amounts,
    )
    if (i >= 8) {
      r.act(p.id, 'craftMount', String(i))
      assert.equal(p.gold, amounts[0])
      for (const k of ['gold', 'dragonShards', 'cores', 'stars', 'iron'] as const) {
        if (k === 'stars' || k === 'iron') p.growth[k]--
        else p[k]--
        const before = structuredClone(profile(p))
        assert.match(craft(p, i, 0), /Insufficient/)
        assert.deepEqual(profile(p), before)
        fund()
      }
    }
    assert.match(craft(p, i, rate / 100), /FAILED/)
    assert.ok(mountRecipe(p, i).costs.every((c) => c[1] === 0))
    assert.ok(!p.mounts.includes(i))
    fund()
    assert.match(craft(p, i, rate / 100 - 0.00001), /SUCCESS/)
    assert.deepEqual(p.mounts, [i])
    assert.ok(mountRecipe(p, i).costs.every((c) => c[1] === 0))
    fund()
    assert.match(craft(p, i, 0), /Unavailable/)
    assert.equal(p.gold, amounts[0])
  })
test('All thirteen mounts expose only their own skills with per-slot cooldowns and dismount cancellation', () => {
  assert.deepEqual(
    mountSkills.map((s) => s.length),
    [1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 1, 1, 1],
  )
  assert.equal(new Set(mountSkills.flat()).size, signatures.length)
  for (const [i, slots] of mountSkills.entries()) {
    const r = new Realm(),
      p = r.join('p', { ...starter(), level: 5, mounts: [i], equipped: i })
    r.act('p', 6)
    assert.equal(p.flying, i >= 6)
    for (const slot of [0, 1]) {
      const id = slots[slot]
      r.act('p', 'mountSkill', String(slot))
      assert.equal(p.castMount, id ?? -1)
      if (id === undefined) continue
      assert.equal(p.mountCD[slot], signatures[id].cd)
      if (id === 8) assert.equal(p.radiance, 8)
      for (let j = 0; j < 84; j++) r.step(0.025)
      r.act('p', 'mountSkill', String(slot))
      assert.equal(p.castMount, -1)
    }
    p.cds[6] = 0
    r.act('p', 6)
    assert.equal(p.radiance, 0)
    assert.equal(p.riding, -1)
  }
})
test('Breath damages targets repeatedly in front while protecting targets behind', () => {
  const r = new Realm(),
    p = r.join('p', { ...starter(), level: 7, mounts: [8], equipped: 8 })
  r.act('p', 6)
  const [front, back] = r.foes
  for (const [j, m] of [front, back].entries()) {
    Object.assign(m, { x: p.x, z: p.z + (j ? 9 : -9), hp: 1000, max: 1000, stun: 3, y: p.y - 2 })
    m.home = { x: m.x, z: m.z }
  }
  r.act('p', 'mountSkill', '0')
  for (let j = 0; j < 82; j++) r.step(0.025)
  assert.ok(front.hp < 1000)
  assert.equal(back.hp, 1000)
  assert.equal(r.events.filter((e) => e.target === front.id && e.damageOnly).length, 8)
})
test('Every signature reuses one bounded VFX pool for the showcase and world', () => {
  const group = new T.Group(),
    rig = dragon(8)
  group.add(rig.root)
  const fx = mountMagic(group)
  const pool = group.children.at(-1)!.children.find((o) => o instanceof T.InstancedMesh) as T.InstancedMesh
  const matrix = pool.instanceMatrix
  for (let j = 0; j < 180; j++) {
    const id = j % 9
    fx.update(id, 1.1, j * 0.1, rig.jaw, rig.tipsWorld, j % 2 === 0)
    assert.ok(pool.count > 0 && pool.count <= matrix.count)
    assert.equal(pool.instanceMatrix, matrix)
    assert.ok(matrix.array.every(Number.isFinite))
  }
  fx.update(-1, 2, 3)
  assert.equal(group.children.at(-1)!.visible, false)
  disposeTree(group, true)
})
test('20 distinct weapon profiles, animated glow thresholds, correct replacement and retirement', () => {
  const meshes = new Set()
  for (const role of ['Warrior', 'Mage', 'Archer', 'Assassin'] as const) {
    const hero = knight(role)
    for (let tier = 0; tier < 5; tier++) {
      const b = new Batch()
      forgeShape(b, role, tier)
      meshes.add(JSON.stringify(b.pos))
      const old = (hero.tip.parent as T.Mesh).geometry
      let disposed = false
      old.addEventListener('dispose', () => (disposed = true))
      hero.dress([{ id: tier + 1, tier, level: 1, slot: 0, plus: 3, worn: true }])
      assert.ok(disposed)
      for (let n = 0; n <= 10; n++) {
        hero.animate(1, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, -1, n)
        const band = [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 5][n]
        assert.equal(auraBand(n), band)
        assert.equal(hero.auraMaterial.uniforms.power.value, band)
        assert.equal(hero.tip.parent!.children.find((c) => c instanceof T.Points)!.visible, n >= 6)
      }
    }
    disposeTree(hero.root, true)
  }
  assert.equal(meshes.size, 20)
})
test('Exact enhancement percentages apply independently to all equipment attributes', () => {
  for (const [plus, expected] of [100, 105, 110, 117, 125, 135, 146, 158, 171, 185, 200].entries()) {
    const sword = { id: 1, slot: 0, tier: 0, level: 49, plus, worn: true }
    assert.equal(R.value(sword).atk, expected)
    for (let slot = 0; slot < 6; slot++)
      for (let tier = 0; tier < 5; tier++) {
        const item = { ...sword, level: 4, tier, slot },
          base = R.value({ ...item, plus: 0 }),
          v = R.value(item)
        for (const attr of ['atk', 'def', 'hp', 'mp', 'crit', 'spd'] as const)
          assert.equal(v[attr], (base[attr] * expected) / 100)
      }
  }
})

test('Rush abilities hit along the path once, including at launch, and apply their control effects', () => {
  for (const ride of [3, 4, 5, 7]) {
    const r = new Realm(),
      p = r.join('a', { ...starter(), level: 6, mounts: [ride], equipped: ride })
    Object.assign(p, { x: 42, z: 14, y: 24 })
    const [a, b] = r.foes
    r.foes.splice(2)
    for (const [j, m] of [a, b].entries()) {
      Object.assign(m, { hp: 1000, max: 1000, x: p.x + 1, z: p.z - j * 10, y: p.y })
      m.home = { x: m.x, z: m.z }
    }
    r.act('a', 6)
    r.act('a', 'mountSkill', '0')
    for (let j = 0; j < 22; j++) r.step(0.025)
    assert.ok(p.z < 7)
    for (const m of [a, b]) {
      assert.equal(r.events.filter((e) => e.target === m.id && e.damageOnly).length, 1)
      if (ride === 3) assert.ok(m.slow)
      if (ride === 4 || ride === 5) assert.ok(m.stun)
    }
  }
})
test('Boot, cloak and relic bonuses feed the sheet and keep percentage bonuses bounded', () => {
  const p = starter(),
    before = R.derived(p)
  for (const slot of [3, 4, 5]) R.addGear(p, slot, 10, 4, true).plus = 10
  const after = R.derived(p)
  assert.ok(after.crit > 0 && after.crit <= 16 && after.speed > 100 && after.speed <= 112)
  assert.ok(after.atk > before.atk && after.mana > before.mana && after.hp > before.hp)
})
