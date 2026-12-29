import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, move, starter, still } from '../src/game.ts'
import { regions, species } from '../src/world/frontier.ts'
import { distance, excluded, floorAt, gate, huntingGround, ironwood, zone } from '../src/world/land.ts'
import { creature } from '../src/world/creature.ts'

test('eastern road connects Ironwood to the full ridge on foot, mounted and flying', () => {
  for (const riding of [-1, 0, 8]) {
    const h = new Realm().join('p', starter())
    Object.assign(h, ironwood, { y: 23.75, riding, flying: riding === 8 })
    for (const region of regions) {
      for (let n = 0; n < 1200 && distance(h, region) > 1.5; n++) {
        const yaw = Math.atan2(region.x - h.x, h.z - region.z)
        move(h, { ...still(), z: 1, yaw, fast: true }, 0.025)
        assert.equal(floorAt(h.x, h.z), 23.75)
      }
      assert.ok(distance(h, region) < 1.5, region.name)
      assert.equal(zone(h.x, h.z), region.name)
    }
  }
})
for (const area of regions) {
  test(area.name + ' has all species, one elite, open spawn sites and stable checkpoint IDs', () => {
    const realm = new Realm(),
      foes = realm.foes.filter((f) => area.levels.includes(f.level))
    assert.equal(foes.length, 17)
    assert.equal(new Set(realm.foes.map((f) => f.id)).size, realm.foes.length)
    assert.equal(realm.foes.find((m) => m.id === 'm40')?.kind, 'Sanctum Titan')
    assert.equal(foes.filter((f) => species[f.level]?.elite).length, 1)
    assert.deepEqual(new Set(foes.map((f) => f.level)), new Set(area.levels))
    for (const m of foes) {
      assert.ok(!excluded(m) && huntingGround(m) && distance(m, gate) > 24)
      assert.equal(zone(m.x, m.z), area.name)
      assert.ok(foes.every((n) => n === m || distance(m, n) > 7))
      for (let x = -20; x <= 20; x++)
        for (let z = -20; z <= 20; z++) assert.equal(floorAt(m.x + x, m.z + z), 23.75)
    }
  })
  for (const level of area.levels)
    test(
      species[level]!.name +
        ' animates, pursues first hit, resets beyond 40, yields and awards scaled loot',
      (t) => {
        t.mock.method(Math, 'random', () => 0)
        const r = new Realm(),
          m = r.foes.find((f) => f.level === level)!,
          p = r.join('p', { ...starter(), level: 30, quest: 7, patrols: 1 })
        r.foes = [m]
        const rig = creature(level)
        assert.ok(rig.mesh.geometry.getAttribute('position').array.every(Number.isFinite))
        assert.equal(rig.update(m, 0.1, 0.4).state, 'walk')
        rig.dispose()
        Object.assign(p, { x: m.x - 32, z: m.z, y: m.y, grace: 0 })
        r.hit(p, m, 0)
        for (let i = 0; i < 40; i++) r.step(0.025)
        assert.equal(m.aggroTargetId, p.id)
        assert.ok(distance(p, m) < 29)
        p.x = m.home.x - 40.1
        r.step(0.025)
        assert.ok(m.evading)
        for (let i = 0; i < 50; i++) r.step(0.025)
        assert.equal(m.hp, m.max)
        assert.equal(m.aggroTargetId, undefined)
        Object.assign(p, m.home)
        r.step(0.025)
        assert.ok(distance(m, p) > 0)
        assert.equal(distance(p, m.home), 0)
        const gold = p.gold
        r.hit(p, m, 0, 0, 10000)
        assert.equal(m.hp, 0)
        assert.equal(p.patrols, 1)
        const loot = p.growth.gear.at(-1)!
        assert.equal(loot.level, level)
        assert.ok(loot.tier >= (level >= 25 ? 3 : level >= 17 ? 2 : 1))
        assert.ok(p.gold - gold >= level)
        if (level >= 17) assert.ok(p.growth.stars && p.dragonShards)
        if (level >= 25) assert.ok(p.cores)
      },
    )
}
