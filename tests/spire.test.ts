import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, profile, replaceProfile, starter, still, type Hero } from '../src/game.ts'
import { derived } from '../src/progression.ts'
import { center, hitsZone } from '../src/encounters.ts'
import { spireGearTier, spireFloor, spireRadius, towerBlocked, towerRecord } from '../src/spire.ts'
import { arrival, distance } from '../src/world/land.ts'
import { Assist } from '../src/assist.ts'

function tower(floor = 1, best = 0) {
  const realm = new Realm()
  const h = realm.join('a', { ...starter(), level: 22, highestTowerFloor: best })
  h.combatSeed = 741
  const action = (lock: string) => realm.act(h.id, 'encounter', lock)
  action('spire:' + floor)
  const room = realm.encounters.room(h)!
  const s = room.spire!
  const clear = () => {
    for (const m of room.foes) realm.encounters.damage(m, h.id, m.max)
    realm.step(0.025)
  }
  return { realm, h, room, s, action, clear }
}
const tick = (r: Realm, ticks: number) => {
  for (let i = 0; i < ticks; i++) r.step(0.025)
}

test('Sky Spire gates combat and checkpoints, isolates players and bounds movement', () => {
  const { realm, h, room, s } = tower()
  assert.equal(s.floor, 1)
  const other = realm.join('b', { ...starter('Rhea'), highestTowerFloor: 9 })
  for (const floor of ['0', '-5', '2', '10', '1.5', '5x', '1e2'])
    realm.act('b', 'encounter', 'spire:' + floor)
  assert.equal(other.room, '')
  assert.ok(towerBlocked(other, true))
  for (const k of ['recovery', 'travelCombat'] as const) {
    other[k] = 1
    realm.act('b', 'encounter', 'spire:5')
    assert.equal(other.room, '')
    other[k] = 0
  }
  realm.act('b', 'encounter', 'spire:5')
  assert.notEqual(other.room, h.room)
  assert.equal(realm.encounters.room(other)?.spire?.floor, 5)
  assert.deepEqual(
    realm.forPlayer(realm.snapshot(), h).heroes.map((p) => p.id),
    ['a'],
  )
  assert.equal(realm.enemies(h), room.foes)
  realm.inputs.set(h.id, { ...still(), z: -1, x: 1, manual: true, fast: true })
  tick(realm, 120)
  assert.ok(Math.abs(Math.hypot(h.x - center, h.z) - spireRadius) < 1e-6)
  assert.equal(h.y, 24)
})

test('Sky Spire clears once, restores 35%, waits two seconds and advances two waves on one clock', () => {
  const { realm, h, room, s, action, clear } = tower()
  action('spire-next')
  assert.equal(s.floor, 1)
  clear()
  assert.equal(s.status, 'cleared')
  assert.ok(room.won)
  assert.ok(realm.forPlayer(realm.snapshot(), h).encounters?.room?.spire?.prize)
  const gold = h.gold
  tick(realm, 42)
  assert.equal(h.gold, gold)
  h.hp = 35
  h.mp = 10
  const max = derived(h)
  action('spire-next')
  action('spire-next')
  assert.equal(s.floor, 2)
  assert.equal(h.hp, 35 + max.hp * 0.35)
  assert.equal(h.mp, 10 + max.mana * 0.35)
  tick(realm, 79)
  assert.equal(room.foes.length, 0)
  tick(realm, 1)
  assert.equal(room.time, 0)
  assert.equal(room.foes.length, 3)
  tick(realm, 42)
  clear()
  assert.equal(s.wave, 2)
  assert.ok(room.time > 1)
  assert.equal(room.won, false)
  clear()
  assert.equal(h.highestTowerFloor, 2)
  assert.equal(s.total.gold, h.gold)
  assert.equal(s.total.xp, h.xp)
  assert.ok(s.total.stones >= 2)
  action('leave')
  assert.ok(distance(h, arrival) < 8)
})

test('Sky Spire milestones through 55 use locked breath, slam and charge hit zones', () => {
  for (let n = 5; n <= 55; n += 5) {
    const { realm, h, room } = tower(n, n)
    assert.equal(room.foes.length, 1)
    const boss = room.foes[0]
    assert.equal(boss.special, 'spire')
    assert.ok(boss.hp > spireFloor(n - 1).hp)
    if (n > 5) assert.ok(spireFloor(n).damage > spireFloor(n - 5).damage)
    if (n !== 5) continue
    const seen = new Set<string>()
    h.grace = 0
    for (let i = 0; i < 630; i++) {
      realm.step(0.025)
      const zone = room.hazards[0]
      if (!zone || seen.has(zone.kind)) continue
      seen.add(zone.kind)
      assert.ok(boss.warning && zone.duration > 1 && zone.owner === boss.id)
      assert.ok(hitsZone(zone, h))
      if (zone.angle) assert.ok(!hitsZone(zone, { x: zone.x, z: zone.z - 2 }))
      if (zone.halfWidth) assert.ok(!hitsZone(zone, { x: zone.x + 4, z: zone.z + 2 }))
      if (!zone.angle && !zone.halfWidth) {
        h.x = zone.x + zone.r + 0.5
        assert.ok(!hitsZone(zone, h))
        const hp = h.hp
        tick(realm, 60)
        assert.equal(h.hp, hp)
        h.x = center
      }
    }
    assert.deepEqual([...seen], ['Ember Breath', 'Radial Slam', 'Sky Charge'])
    assert.ok(h.hp < derived(h).hp)
    assert.ok(Math.hypot(boss.x - center, boss.z) <= 16.01)
  }
})

test('Sky Spire milestone drop rates improve all three rarities, including repeat runs', () => {
  const counts = (boss: boolean) => {
    const tiers = [0, 0, 0, 0, 0]
    for (let i = 0; i < 1000; i++) tiers[spireGearTier(boss, false, i / 1000)]++
    return tiers
  }
  const boss = counts(true),
    common = counts(false)
  for (const tier of [2, 3, 4]) assert.ok(boss[tier] > common[tier])
  assert.equal(spireGearTier(true, true, 0.9999), 2)
})

test('Sky Spire scaled class loot, monotonic record, milestone bonus and JSON round trip', () => {
  const { realm, h, room, s, action, clear } = tower(5, 10)
  const before = h.growth.stones
  clear()
  const reward = s.prize!
  assert.ok(reward.first && reward.gear && reward.item)
  assert.equal(h.growth.gear.at(-1)?.job, h.role)
  assert.ok(h.growth.gear.at(-1)!.tier >= 2)
  assert.equal(h.highestTowerFloor, 10)
  assert.equal(h.gold, spireFloor(5).gold)
  assert.equal(h.xp, spireFloor(5).xp)
  assert.equal(h.growth.stones - before, spireFloor(5).stones + 5)
  assert.equal(room.hazards.length, 0)
  const reload = new Realm()
  reload.restore(JSON.parse(JSON.stringify(realm.checkpoint())))
  const hero = reload.heroes.get('a')!
  assert.deepEqual(reload.encounters.room(hero)?.spire?.prize, reward)
  tick(reload, 20)
  assert.equal(hero.gold, h.gold)
  const copy = reload.join('save', JSON.parse(JSON.stringify(profile(h))))
  assert.equal(copy.highestTowerFloor, 10)
  assert.deepEqual(copy.claimedMilestoneFloors, [5])
  replaceProfile(copy, { ...profile(copy), highestTowerFloor: 1, claimedMilestoneFloors: [] })
  assert.equal(copy.highestTowerFloor, 10)
  assert.deepEqual(copy.claimedMilestoneFloors, [5])
  action('leave')
  action('spire:5')
  const replay = realm.encounters.room(h)!
  realm.encounters.damage(replay.foes[0], h.id, 1e6)
  realm.step(0.025)
  assert.equal(replay.spire?.prize?.stones, spireFloor(5).stones)
  assert.deepEqual(h.claimedMilestoneFloors, [5])
  assert.deepEqual(towerRecord({ highestTowerFloor: 10, claimedMilestoneFloors: [5, 5, -1, 4, 15] }), {
    highestTowerFloor: 10,
    claimedMilestoneFloors: [5],
  })
})

test('Sky Spire defeat, retry and timeout retain inventory, XP, best and run earnings', () => {
  const { realm, h, room, s, action, clear } = tower()
  clear()
  action('spire-next')
  tick(realm, 80)
  const wallet = (h: Hero) =>
    JSON.stringify([h.xp, h.gold, h.growth.gear, h.growth.stones, h.highestTowerFloor, s.total])
  const before = wallet(h)
  h.grace = 0
  realm.hurt(h, room.foes[0], 99999)
  realm.step(0.025)
  assert.equal(s.status, 'defeat')
  assert.equal(h.hp, 0)
  assert.equal(room.hazards.length, 0)
  action('revive')
  assert.equal(h.hp, 0)
  action('spire-retry')
  assert.equal(s.floor, 2)
  assert.equal(room.time, 0)
  assert.equal(h.hp, derived(h).hp)
  assert.equal(wallet(h), before)
  h.grace = 100
  tick(realm, 3599)
  assert.ok(room.foes.length)
  realm.step(0.025)
  assert.equal(s.status, 'timeout')
  assert.equal(room.foes.length, 0)
  action('spire-next')
  assert.equal(s.floor, 2)
  action('leave')
  assert.ok(!h.room && !h.downed && distance(h, arrival) < 8)
  assert.equal(wallet(h), before)
})

test('Sky Spire progression past Floor 50 and no speculative chest roll', () => {
  const { h, realm, s, action, clear } = tower(50, 50)
  clear()
  action('spire-next')
  tick(realm, 80)
  assert.equal(s.floor, 51)
  assert.equal(s.status, 'combat')
  const before = h.gold
  realm.predicting = true
  clear()
  clear()
  assert.equal(s.prize, undefined)
  assert.equal(h.gold, before)
  assert.equal(h.highestTowerFloor, 50)
})

for (const role of ['Warrior', 'Mage', 'Assassin', 'Archer'] as const)
  test('Sky Spire Floor 1 can be played with ' + role + ' through real skill inputs', () => {
    const r = new Realm(),
      h = r.join('r', { ...starter(), role, level: 16, potions: 10 })
    h.combatSeed = 948
    r.act(h.id, 'encounter', 'spire:1')
    const room = r.encounters.room(h)!
    const assist = new Assist()
    assist.toggle(h)
    for (let i = 0; i < 3600 && !room.won; i++) {
      const input = still()
      assist.tick(0.025, h, room.foes, input, (a, id) => r.act(h.id, a, id))
      r.inputs.set(h.id, input)
      r.step(0.025)
    }
    assert.ok(room.won, role + ' ' + room.time + 's ' + room.spire?.status)
  })
