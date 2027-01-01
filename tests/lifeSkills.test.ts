import test from 'node:test'
import assert from 'node:assert/strict'
import { Realm, profile, starter, still, move, type Hero } from '../src/game.ts'
import { derived } from '../src/progression.ts'
import {
  bonusChance,
  firstStack,
  hearth,
  lifeSave,
  marker,
  nearbySite,
  piers,
  recipes,
  reelTime,
  sweetWidth,
  veinName,
  veins,
  type Fishing,
} from '../src/lifeSkills.ts'
import { inventory } from '../src/ui/items.ts'
import { distance, floorAt, road, zone, type Point } from '../src/world/land.ts'
import { across, along, gates } from '../src/world/gates.ts'
import { database } from './postgres.ts'
import type { Saved } from '../src/backend/protocol.ts'
import { Link } from '../src/link.ts'

function setup(site: Point = piers[0]) {
  const realm = new Realm(),
    h = realm.join('a', starter('Juniper'))
  function place(p: Point) {
    h.x = p.x
    h.z = p.z
    h.y = floorAt(h.x, h.z)
  }
  place(site)
  const act = (cmd: string) => realm.act(h.id, 'gather', 'life:' + cmd)
  const tick = (frames: number) => {
    for (let i = 0; i < frames; i++) realm.step(0.025)
  }
  function cast(): Fishing {
    act('fish')
    const a = h.activity
    assert.ok(a?.kind === 'fish')
    assert.ok(a.wait >= 1.8 && a.wait <= 3.2)
    return a
  }
  function catchFish() {
    const a = cast()
    tick(Math.ceil(a.wait * 40) - 1)
    assert.ok(a.time < a.wait)
    tick(1)
    assert.ok(a.time >= a.wait)
    tick(Math.round(a.center * reelTime * 40))
    assert.ok(Math.abs(marker(a) - a.center) < a.width / 2)
    act('reel')
    assert.equal(h.activity, undefined)
  }
  return { realm, h, tick, act, place, cast, catchFish }
}
const fishCount = (p: Hero) => p.life!.stacks.slice(0, 4).reduce((a, b) => a + b, 0)

test('Every pier supports a bite, one catch and progression. Replay cannot claim twice', () => {
  const { h, act, place, catchFish } = setup()
  for (const [i, site] of piers.entries()) {
    place(site)
    catchFish()
    act('reel')
    assert.equal(fishCount(h), i + 1)
  }
  assert.equal(h.life!.fishing, 2)
  assert.ok(sweetWidth(h.life!.fishing) > sweetWidth(1))
  const loaded = new Realm().join('b', JSON.parse(JSON.stringify(profile(h))))
  assert.deepEqual(loaded.life, h.life)
  assert.equal(loaded.activity, undefined)
  assert.ok(inventory(loaded).some((i) => i.type === 9))
})

test('Early reel, outside the sweet spot, timeout, mounted and combat attempts give no fish', () => {
  const { h, act, tick, cast } = setup()
  cast()
  act('reel')
  assert.equal(h.activity, undefined)
  const a = cast()
  tick(Math.ceil(a.wait * 40) + 1)
  act('reel')
  assert.equal(h.activity, undefined)
  cast()
  tick(225)
  assert.equal(h.activity, undefined)
  h.riding = 0
  act('fish')
  assert.equal(h.activity, undefined)
  h.riding = -1
  h.travelCombat = 3
  act('fish')
  assert.equal(h.activity, undefined)
  assert.equal(fishCount(h), 0)
  assert.equal(h.life!.catches, 0)
})

test('A seeded run yields every fish rarity, bonus stones, shards, gold ore and redeemable pouches', () => {
  const { realm, h, act, place, tick, catchFish } = setup()
  realm.foes = []
  for (let i = 0; i < 20; i++) catchFish()
  const bag = h.life!.stacks
  assert.ok(bag.slice(0, 4).every((n) => n > 0))
  assert.equal(fishCount(h), 20)
  assert.ok(bag[8] > 0)
  let ironBonuses = 0,
    quartzCrystals = 0
  for (let pass = 0; pass < 5; pass++) {
    for (const v of veins) {
      const { stones, stars } = h.growth
      place(v)
      act('mine')
      tick(72)
      if (v.tier === 0) ironBonuses += h.growth.stones - stones
      if (v.tier === 1) quartzCrystals += h.growth.stars - stars
    }
    tick(1800)
  }
  assert.ok(ironBonuses > 0 && ironBonuses < 20)
  assert.ok(quartzCrystals >= 3 && bag[10] < 3)
  assert.ok(bag[9] > 0)
  const gold = h.gold,
    pouches = bag[8],
    ore = bag[9]
  act('use:8')
  act('use:9')
  assert.equal(h.gold, gold + 75)
  assert.equal(bag[8], pouches - 1)
  assert.equal(bag[9], ore - 1)
})

test('Movement, jumping, damage and respawn release the rod and pickaxe without granting rewards', () => {
  for (const kind of ['fish', 'mine']) {
    const { h, realm, tick, act } = setup(kind === 'fish' ? piers[0] : veins[0])
    for (const m of [{ x: 1 }, { z: 1 }, { lift: 1 }]) {
      act(kind)
      assert.ok(h.activity)
      realm.inputs.set(h.id, { ...still(), ...m })
      tick(1)
      assert.equal(h.activity, undefined)
      realm.inputs.set(h.id, still())
      tick(48)
    }
    act(kind)
    tick(71)
    assert.ok(h.activity)
    h.combatSeed = 56789
    realm.hurt(h, realm.foes[0], 25)
    tick(1)
    assert.ok(h.recovery > 0)
    assert.equal(h.activity, undefined)
    tick(245)
    act(kind)
    assert.ok(h.activity)
    realm.resetHero(h)
    assert.equal(h.activity, undefined)
    assert.equal(fishCount(h), 0)
    assert.equal(h.growth.iron, 0)
  }
})
test('A removed activity and expired meal also clear on the reused presentation hero', () => {
  const { h, cast, act } = setup()
  // Exercise snapshot presentation without opening a network transport.
  const link = Object.assign(Object.create(Link.prototype), {
    hero: h,
    id: h.id,
    predicted: {},
    sinceFrame: 0,
  }) as Link
  cast()
  h.meal = { index: 0, remaining: 1 }
  assert.ok(link.presentation().activity)
  act('cancel')
  delete h.meal
  assert.equal(link.presentation().activity, undefined)
  assert.equal(link.presentation().meal, undefined)
})

test('Veins grant biome materials only after 1.8s, deplete independently and return after 45s', () => {
  const { h, act, place, tick } = setup(veins[0])
  act('mine')
  tick(71)
  assert.equal(h.growth.iron, 0)
  tick(1)
  assert.equal(h.growth.iron, 2)
  assert.equal(h.depleted?.[0], 45)
  act('mine')
  assert.equal(h.activity, undefined)
  tick(1799)
  assert.equal(nearbySite(h), undefined)
  tick(1)
  assert.equal(nearbySite(h)?.kind, 'mine')
  const old = h.growth.stones
  for (const i of [4, 5, 6]) {
    place(veins[i])
    act('mine')
    tick(72)
  }
  assert.equal(h.growth.stones - old, 8)
  assert.ok(h.growth.stars * 3 + h.life!.stacks[10] >= 5)
  assert.equal(h.life!.mining, 2)
  assert.ok(bonusChance(2) > bonusChance(1))
  assert.ok(h.depleted?.[4] && h.depleted[5] && h.depleted[6])
})

test('Checkpoint replay preserves the active bite, catch, meal and per-player cooldown', () => {
  const { realm, h, act, place, tick, cast } = setup(veins[1])
  act('mine')
  tick(72)
  const other = realm.join('b', starter('Alder'))
  Object.assign(other, { x: h.x, y: h.y, z: h.z })
  assert.equal(nearbySite(other)?.kind, 'mine')
  assert.equal(nearbySite(h), undefined)
  place(hearth)
  h.life!.stacks[3] = 1
  act('cook:3')
  act('use:7')
  place(piers[0])
  const a = cast()
  tick(Math.ceil(a.wait * 40))
  const copy = new Realm()
  copy.restore(JSON.parse(JSON.stringify(realm.checkpoint())))
  const otherHero = copy.heroes.get(h.id)!
  assert.deepEqual(otherHero.activity, h.activity)
  for (const r of [realm, copy]) {
    for (let i = 0; i < Math.round(a.center * reelTime * 40); i++) r.step(0.025)
    r.act(h.id, 'gather', 'life:reel')
  }
  assert.equal(fishCount(h), 1)
  assert.deepEqual(otherHero.life, h.life)
  assert.deepEqual(otherHero.meal, h.meal)
  assert.deepEqual(otherHero.depleted, h.depleted)
})

test('Veins use biome titles and avoid roads, walls, gathering crystals and monster aggro ranges', () => {
  const r = new Realm()
  assert.equal(new Set(veins.map((v) => zone(v.x, v.z))).size, 5)
  for (const [i, v] of veins.entries()) {
    const name = zone(v.x, v.z)
    assert.equal(
      veinName(i),
      name === 'Frostveil Highlands'
        ? 'Glacier Quartz Vein'
        : /Meadow|Ironwood/.test(name)
          ? 'Iron Ore Vein'
          : 'Obsidian Starlight Vein',
    )
    assert.ok(!road(v.x, v.z))
    for (const g of gates)
      assert.ok(Math.abs(across(g, v)) > 5 || Math.abs(along(g, v)) > Math.max(g.left, g.right) + 5)
    assert.ok(r.nodes.every((n) => distance(n, v) > 7))
    assert.ok(r.foes.every((m) => distance(m, v) > 11))
  }
})

test('Hearth consumes one unlocked fish and produces stackable meals usable anywhere', () => {
  const { h, act, place, realm } = setup()
  h.life = lifeSave()
  h.life.stacks[0] = 2
  act('cook:0')
  assert.equal(h.life.stacks[0], 2)
  place(hearth)
  realm.act(h.id, 'lockStack', firstStack + ',1')
  act('cook:0')
  assert.equal(h.life.stacks[0], 2)
  realm.act(h.id, 'lockStack', firstStack + ',0')
  act('cook:0')
  act('cook:0')
  act('cook:0')
  assert.equal(h.life.stacks[0], 0)
  const item = inventory(h).find((i) => i.name === 'Grilled Trout')
  assert.equal(item?.category, 1)
  assert.equal(item?.qty, 2)
  place(piers[0])
  act('use:4')
  assert.equal(h.life.stacks[4], 1)
  assert.equal(h.meal?.remaining, 600)
  assert.equal(h.meal?.index, 0)
})

test('Each meal changes real stats, movement, damage or earned XP. Replacement and expiry restore base stats and clamp HP', () => {
  const { h, realm, tick, act } = setup(hearth)
  h.life = lifeSave()
  h.growth.stats[3] = 8
  const stats = derived(h)
  for (const i of [0, 2, 3, 1]) {
    h.life.stacks[i] = 1
    act('cook:' + i)
    assert.ok(inventory(h).some((v) => v.name === recipes[i].meal))
    act('use:' + (4 + i))
    const d = derived(h)
    assert.equal(d.cp, stats.cp)
    if (i === 0 || i === 3) assert.equal(d.atk, Math.round(stats.atk * (i === 0 ? 108 : 112)) / 100)
    if (i === 0) {
      const foe = realm.foes[0]
      const damage = () => {
        const hp = foe.hp
        h.combatSeed = 54321
        realm.hit(h, foe, 0)
        return hp - foe.hp
      }
      const boosted = damage()
      delete h.meal
      assert.ok(boosted > damage())
    }
    if (i === 2) {
      assert.equal(d.crit, stats.crit + 8)
      assert.equal(d.atk, stats.atk)
      const slow = { ...h, meal: undefined },
        fast = { ...h }
      for (const hero of [slow, fast]) move(hero, { ...still(), z: 1, manual: true }, 0.025)
      assert.ok(Math.abs(fast.speed / slow.speed - 1.05) < 1e-8)
    }
    if (i === 3 || i === 1) assert.equal(d.def, stats.def * 1.1)
    if (i === 3) {
      assert.equal(d.crit, stats.crit)
      assert.equal(realm.award(h, 40, 0).xp, 44)
    }
    if (i === 1) {
      assert.equal(d.hp, stats.hp + 80)
      assert.equal(d.atk, stats.atk)
      h.hp = d.hp
    }
  }
  realm.foes = []
  tick(23999)
  assert.ok(h.meal)
  tick(1)
  assert.equal(h.meal, undefined)
  assert.equal(h.hp, stats.hp)
  assert.deepEqual(derived(h), stats)
})

test('Existing character JSON preserves both skills and item stacks in the cloud store', async () => {
  const db = await database()
  try {
    const {
      id,
      profile: p,
      version,
    } = (await db.query<{ s: Saved }>("select rpc_create_character('Angler','warrior') s")).rows[0].s
    p.life = lifeSave()
    p.life.fishing = 8
    p.life.mining = 6
    p.life.stacks[2] = 5
    p.life.stacks[6] = 2
    await db.query('select wind_private.persist($1,$2,$3,$4,0)', [
      id,
      version,
      p,
      { x: hearth.x, y: 23.75, z: hearth.z },
    ])
    const saved = (await db.query<{ s: Saved }>('select wind_private.hydrate($1) s', [id])).rows[0].s
    assert.deepEqual(saved.profile.life, p.life)
  } finally {
    await db.close()
  }
})
