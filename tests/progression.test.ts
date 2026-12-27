import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, Vector3, Box3 } from 'three'
import { roles } from '../src/classes.ts'
import { knight, dragon } from '../src/world/models.ts'
import { groundMount } from '../src/world/mountModels.ts'
import { saddles } from '../src/world/saddle.ts'
import { town } from '../src/world/land.ts'
import { Realm, starter, migrate, profile, still } from '../src/game.ts'
import { Assist } from '../src/assist.ts'
import * as R from '../src/progression.ts'

for (const [id, seat] of saddles.entries())
  test('seat ' + id + ' · animated saddle, belt, thighs and boot clearance across all classes', () => {
    const m = id < 6 ? groundMount(id) : dragon(id),
      socket = m.saddleSocket
    assert.equal(socket.name, 'saddleSocket')
    assert.ok(socket.parent && socket.parent !== m.root)
    const back = socket.parent.children[0] as Mesh
    back.geometry.computeBoundingBox()
    assert.ok(Math.abs(back.geometry.boundingBox!.max.y - seat.y) < 0.00001)
    for (const role of roles) {
      const k = knight(role)
      socket.add(k.root)
      for (const t of [0.2, 1, 1.5]) {
        m.root.rotation.set(t * 0.22, 1, t * 0.3)
        m.animate(t, 0.8, 0.016)
        k.animate(t, 0.016, 10, 1, 0, 0, 0.7, 0, 0, 0, 0, 2, 1, id, 8)
        m.root.updateMatrixWorld(true)
        const inverse = socket.matrixWorld.clone().invert()
        const bounds = (mesh: Mesh) => {
          const box = new Box3(),
            pos = mesh.geometry.attributes.position
          for (let i = 0; i < pos.count; i++)
            box.expandByPoint(
              new Vector3()
                .fromBufferAttribute(pos, i)
                .applyMatrix4(mesh.matrixWorld)
                .applyMatrix4(inverse),
            )
          return box
        }
        const belt = k.torso.children.find((o) => o instanceof Mesh && o.position.length() === 0) as Mesh
        for (const mesh of [belt, ...k.legs]) {
          const y = bounds(mesh).min.y
          assert.ok(y >= -1e-5 && y < 0.09, role + ' seat ' + id + ' min ' + y)
        }
        assert.ok(bounds(k.knees[0]).max.x <= -seat.width)
        assert.ok(bounds(k.knees[1]).min.x >= seat.width)
        assert.ok(k.holster.visible)
      }
      socket.remove(k.root)
      k.animate(2, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1)
      assert.equal(k.torso.rotation.x, 0)
      assert.ok(!k.holster.visible)
      assert.equal(k.legs[0].scale.y, 1)
    }
  })

test('progression tutorials award once and reserve the first guaranteed enhancement', () => {
  const r = new Realm(),
    h = r.join('p', starter())
  const act = (k: Parameters<Realm['act']>[1], args = '') => r.act('p', k, args)
  Object.assign(h, town[0])
  act('elder')
  act('elder')
  act('merchant')
  assert.equal(h.gold, 35)
  assert.equal(h.potions, 10)
  assert.equal(h.quest, 0)
  act('train', '0,0')
  act('train', '5,0')
  assert.equal(h.quest, 1)
  for (let i = 0; i < 5; i++) {
    r.award(h, 24, 7)
    r.advance(h, 1)
  }
  assert.equal(h.level, 2)
  assert.equal(R.points(h), 5)
  assert.equal(h.quest, 2)
  act('smith')
  assert.equal(h.progress, 0)
  Object.assign(h, town[3])
  act('smith')
  act('smith')
  assert.equal(h.growth.stones, 7)
  act('enhance', h.growth.smithGift + ',1,0')
  assert.equal(h.quest, 3)
  assert.equal(h.level, 3)
  assert.equal(R.points(h), 10)
})
test('pre-upgrade saves keep actives and retroactive points', () => {
  const { growth, ...old } = starter()
  const p = migrate({ ...old, level: 7, quest: 2, progress: 4, armor: true })
  assert.equal(p.progress, 4)
  assert.equal(R.points(p), 30)
  assert.ok(R.worn(p, 1))
  assert.deepEqual(p.growth.ranks.slice(0, 5), [1, 1, 1, 1, 1])
})
for (const role of roles)
  test(role + ' · validated spending, skill gates and persistent Auto selection', () => {
    const r = new Realm(),
      p = r.join('p', { ...starter(), role })
    const act = (k: Parameters<Realm['act']>[1], args = '') => r.act('p', k, args)
    for (const k of R.active) {
      act(k)
      assert.equal(p.cds[k], 0)
    }
    act('train', '0,0')
    assert.equal(p.growth.ranks[0], 0)
    p.gold = 100000
    act('train', '1,0')
    assert.equal(p.growth.ranks[1], 0)
    r.award(p, 4500, 0)
    assert.equal(R.points(p), 45)
    const base = R.derived(p)
    for (const args of ['-1,2,0,0', '60,0,0,0', 'NaN,0,0,0']) act('allocate', args)
    assert.equal(R.points(p), 45)
    act('allocate', '5,5,5,5')
    const stats = R.derived(p)
    for (const k of ['hp', 'mana', 'def', 'atk', 'speed', 'crit', 'evade'] as const)
      assert.ok(stats[k] > base[k])
    for (let i = 0; i < 9; i++) {
      for (let n = 0; n < 10; n++) act('train', i + ',' + n)
      const gold = p.gold
      act('train', i + ',10')
      assert.equal(p.gold, gold)
      assert.equal(p.growth.ranks[i], 10)
    }
    assert.ok(R.derived(p).cp > stats.cp)
    for (const k of R.active) act('autoSkill', k + ',0')
    const saved = r.join('q', profile(p))
    assert.deepEqual(R.derived(saved), R.derived(p))
    assert.deepEqual(saved.growth.allowed, [])
    const auto = new Assist(),
      f = r.foes[0]
    saved.x = f.x
    saved.z = f.z + 1
    saved.y = f.y
    auto.toggle(saved)
    auto.tick(0.1, saved, [f], still(), (a) => assert.equal(a, 0))
    act(1)
    assert.ok(p.cds[1] > 0)
    act('respec')
    assert.equal(R.points(p), 45)
  })
for (const [i, chance] of [100, 100, 80, 60, 50, 40, 30, 10, 2.5, 1].entries())
  test('forge +' + (i + 1) + ' at ' + chance + '%', () => {
    const p = starter(),
      g = p.growth,
      item = g.gear[0]
    p.gold = g.stones = g.iron = g.stars = 1999
    item.plus = i
    const before = R.derived(p)
    assert.equal(R.recipe(p, item).chance, chance)
    if (i >= 6) {
      assert.match(R.enhance(p, 1, i + 1, false, 0), /confirmation/)
      assert.equal(p.gold, 1999)
    }
    assert.match(R.enhance(p, 1, i + 1, true, chance / 100 - 0.00001), /SUCCESS/)
    assert.equal(item.plus, i + 1)
    assert.ok(R.derived(p).atk > before.atk)
    if (i < 2) return
    item.plus = i
    const gold = p.gold
    assert.match(R.enhance(p, 1, i + 1, true, chance / 100), /FAILED/)
    assert.equal(p.gold, gold - 5 * (i + 1) ** 2)
    if (i >= 6) {
      assert.equal(g.gear.length, 0)
      assert.ok(R.derived(p).cp < before.cp)
    } else assert.equal(item.plus, i >= 4 ? i - 1 : i)
  })
test('stratified rarity rates and boss loot levels', () => {
  for (const boss of [false, true]) {
    const counts = [0, 0, 0, 0, 0]
    for (let i = 0; i < 10000; i++) counts[R.dropTier(boss, (i + 0.5) / 10000)]++
    assert.deepEqual(counts.slice(2), boss ? [4500, 3500, 1200] : [400, 60, 8])
  }
  const p = new Realm().join('p', starter())
  for (let lv = 1; lv <= 7; lv++) {
    R.spoils(p, lv)
    R.pickup(p)
    const i = p.growth.gear.at(-1)!
    assert.ok(i.level >= lv && i.level <= (lv === 7 ? 10 : lv))
  }
  assert.ok(p.growth.stars >= 4)
})
