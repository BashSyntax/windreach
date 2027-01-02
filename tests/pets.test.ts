import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Realm, starter, profile, migrate, still, move, type Hero } from '../src/game.ts'
import { floorAt, nest } from '../src/world/land.ts'
import { petIds, type PetId } from '../src/pets.ts'
import { follower } from '../src/pets/follow.ts'
import { peerSnapshot, presence } from '../src/backend/protocol.ts'

function setup(id: PetId | null = 'ember') {
  const realm = new Realm()
  const hero = realm.join('player', { ...starter(), level: 12, ownedPets: petIds, activePetId: id })
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) realm.step(0.025)
  }
  const kill = (range = 4) => {
    const target = realm.foes.find((m) => m.level === 1 && m.hp)!
    Object.assign(target, { x: hero.x + range, z: hero.z, y: hero.y, hp: 1 })
    realm.hit(hero, target, 0)
    assert.equal(target.hp, 0)
  }
  return { hero, realm, tick, kill }
}
const save = (h: Hero) => JSON.parse(JSON.stringify(profile(h)))

test('Legacy heroes get a dormant starter, reject unknown and unowned pets, and persist their choice', () => {
  const r = new Realm(),
    p = r.join('a', migrate({ story: 2 }))
  assert.deepEqual(p.ownedPets, ['ember'])
  for (const id of ['toString', '__proto__', 'owl', 'golem', 'kitsune']) {
    r.act('a', 'pet', id)
    assert.equal(p.activePetId, null)
  }
  r.act('a', 'pet', 'ember')
  r.act('a', 'pet', 'off')
  const json = save(p)
  const h = new Realm().join('b', json)
  assert.deepEqual(h.ownedPets, ['ember'])
  assert.equal(h.activePetId, 'ember')
  assert.equal(h.petAutoLootEnabled, false)
  assert.equal(migrate({ ...json, activePetId: 'golem' }).activePetId, null)
  r.act('a', 'pet', 'dismiss')
  assert.equal(p.activePetId, null)
})
test('Mount rewards, frontier elites and the Titan permanently unlock the original three unlockable pets', () => {
  const r = new Realm(),
    p = r.join('hero', { ...starter(), level: 12, quest: 6, boxes: 1 })
  r.act(p.id, 'pet', 'owl')
  assert.equal(p.activePetId, null)
  r.act(p.id, 'openBox', '0')
  assert.ok(p.ownedPets.includes('owl'))
  for (const level of [16, 7]) {
    const m = r.foes.find((m) => m.level === level)!
    Object.assign(p, level === 7 ? nest : m.home)
    p.y = floorAt(p.x, p.z)
    m.hp = 1
    r.hit(p, m, 0)
    assert.equal(m.hp, 0)
  }
  assert.deepEqual(migrate(save(p)).ownedPets, ['ember', 'kitsune', 'owl', 'golem'])
})
test('Passives affect earned gold and XP only while summoned, with exact small-drop accumulation', () => {
  for (const [id, xp, gold] of [
    ['ember', 100, 105],
    ['kitsune', 105, 100],
    ['owl', 100, 100],
    ['golem', 108, 108],
  ] as const) {
    const { hero, realm } = setup(id)
    realm.award(hero, 100, 100)
    assert.deepEqual([hero.xp, hero.gold], [xp, gold])
    realm.act(hero.id, 'pet', 'dismiss')
    realm.award(hero, 100, 100)
    assert.deepEqual([hero.xp, hero.gold], [xp + 100, gold + 100])
  }
  const { hero, realm } = setup()
  for (let i = 0; i < 19; i++) realm.award(hero, 0, 1)
  const other = new Realm(),
    restored = other.join('r', save(hero))
  other.award(restored, 0, 1)
  assert.equal(restored.gold, 21)
})
test('Frostveil Owl adds four percent to sustained movement', () => {
  const base = setup(null).hero,
    owl = setup('owl').hero
  for (const h of [base, owl]) for (let i = 0; i < 12; i++) move(h, { ...still(), z: 1 }, 0.025)
  assert.ok(base.speed > 0 && Math.abs(owl.speed / base.speed - 1.04) < 1e-6)
})
test('The swoop reaches a drop at 350 ms. Only that drop is collected and replay never duplicates it', () => {
  const { hero: h, realm, tick, kill } = setup()
  kill(22)
  kill(16)
  const [far, near] = h.growth.pending.map((item) => item.id)
  assert.equal(h.lootGold, 14)
  tick(13)
  assert.equal(h.gold, 0)
  assert.equal(h.petRun?.serial, near)
  tick(1)
  assert.deepEqual([h.gold, h.lootGold, h.growth.stones, h.growth.supplies[0]], [7, 7, 1, 1])
  assert.ok(h.growth.gear.some((item) => item.id === near))
  assert.deepEqual(
    h.growth.pending.map((item) => item.id),
    [far],
  )
  assert.equal(realm.events.filter((e) => e.petPickup).length, 1)
  tick(30)
  assert.equal(h.gold, 7)
  const saved = save(h)
  assert.ok(!('petRun' in saved))
  const reload = new Realm(),
    p = reload.join('next', saved)
  assert.equal(p.groundLoot?.length, 1)
  p.x += 8
  p.y = floorAt(p.x, p.z)
  for (let i = 0; i < 15; i++) reload.step(0.025)
  assert.equal(p.gold, 14)
  assert.equal(p.growth.pending.length, 0)
  reload.act(p.id, 'collect')
  assert.equal(p.gold, 14)
})
test('Manual pickup during a swoop cancels the automatic path without duplicating loot', () => {
  const { hero: h, realm, tick, kill } = setup()
  kill()
  tick(5)
  realm.act(h.id, 'collect')
  tick(15)
  assert.equal(h.gold, 7)
  assert.equal(h.lootGold, 0)
  assert.ok(!realm.events.some((e) => e.petPickup))
})
test('Auto-loot rechecks toggle, bag space, life, distance and pet before arrival', () => {
  for (const condition of ['off', 'full', 'down', 'far', 'dismiss']) {
    const { hero: h, realm, tick, kill } = setup()
    kill()
    tick(5)
    if (condition === 'off' || condition === 'dismiss') realm.act(h.id, 'pet', condition)
    if (condition === 'full') h.bagCapacity = h.growth.gear.length
    if (condition === 'down') h.downed = true
    if (condition === 'far') h.x -= 20
    tick(18)
    assert.equal(h.gold, 0, condition)
    assert.equal(h.lootGold, 7)
    assert.equal(h.growth.pending.length, 1)
  }
})
test('Auto-loot OFF wins over legacy assist and manual pickup still works', () => {
  const { hero: h, realm, tick, kill } = setup()
  realm.act(h.id, 'pet', 'off')
  kill()
  realm.act(h.id, 'autoLoot')
  tick(25)
  assert.equal(h.gold, 0)
  realm.act(h.id, 'collect')
  assert.equal(h.gold, 7)
})
test('Realtime peers get only the active pet, never the collection or preferences', () => {
  const { hero, realm } = setup('golem')
  for (const { visualLoadout: load } of [presence(hero), peerSnapshot(hero)]) {
    assert.equal(load.activePetId, 'golem')
    assert.ok(!('ownedPets' in load || 'petAutoLootEnabled' in load))
  }
  realm.act(hero.id, 'pet', 'dismiss')
  assert.equal(peerSnapshot(hero).visualLoadout.activePetId, null)
})
test('Companion rigs change and release cleanly, with fox tucked away for flight', () => {
  const scene = new T.Scene(),
    pet = follower(scene),
    h = setup().hero
  for (const id of petIds) {
    h.activePetId = id
    for (const fly of [false, true, false]) {
      h.flying = fly
      pet.update(h, 0.016, 3)
      assert.equal(pet.id, fly && id === 'kitsune' ? null : id)
      assert.equal(scene.children.length, 1)
      scene.updateMatrixWorld()
      scene.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite)))
    }
  }
  pet.dispose()
  assert.equal(scene.children.length, 0)
})
