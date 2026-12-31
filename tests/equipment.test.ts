import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { Matrix4, Vector3, Scene } from 'three'
import { roles, bowCycle, bowLoose, type Role } from '../src/classes.ts'
import { Realm, starter, profile, still, kits } from '../src/game.ts'
import { activeSet, sets } from '../src/equipment.ts'
import { addGear, derived, worn, progress, value, spoils } from '../src/progression.ts'
import { entry, itemIcon, bag, sheet, filters } from '../src/ui/items.ts'
import { nest } from '../src/world/land.ts'
import { knight } from '../src/world/models.ts'
import { spells } from '../src/world/spells.ts'
import { disposeTree } from '../src/world/mesh.ts'
import { shopGear, cartSummary, products } from '../src/shop.ts'
import { registry } from '../server/characters.ts'
import { database, alice } from './postgres.ts'
import { advance } from '../server/online.ts'
import type { Saved, Input } from '../src/backend/protocol.ts'

function fixture(role: Role) {
  const realm = new Realm()
  const hero = realm.join('a', { ...starter(), role })
  const foe = realm.foes[0]
  foe.hp = foe.max = 10000
  foe.level = 1
  return { realm, hero, foe }
}
const pos = (obj: import('three').Object3D) => obj.getWorldPosition(new Vector3())
for (const role of roles) {
  test(role + ' · each tier changes weapon, cuirass, shoulders and icons', () => {
    const { hero: h } = fixture(role)
    const model = knight(role)
    const profiles = Array.from({ length: 5 }, () => new Set<string>())
    for (let tier = 0; tier < 5; tier++) {
      const gear = [0, 1].map((slot) => addGear(h, slot, 6, tier))
      for (const g of gear) {
        assert.equal(g.job, role)
        assert.match(progress(h, 'wear', String(g.id)), /^Equipped/)
        profiles[g.slot].add(itemIcon(h, entry(h, g)))
      }
      model.dress(h.growth.gear)
      for (const [i, m] of [model.blade, model.chest, model.arms[0]].entries())
        profiles[i + 2].add(JSON.stringify(m.geometry.attributes.position.array))
      for (const u of [0, 0.14, 0.44, 0.62, 0.74, 1]) {
        model.animate(u, 1 / 60, 5, 0, 0.4, 2, 0.03, 0.02, 0, 0, 0, u * bowCycle(0, 3), 3)
        model.root.updateMatrixWorld(true)
        model.root.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite)))
        for (const i of [0, 1]) {
          assert.equal(model.elbows[i].parent, model.arms[i])
          assert.ok(pos(model.elbows[i]).distanceTo(pos(model.arms[i])) < 0.36)
          assert.ok(pos(model.knees[i]).distanceTo(pos(model.legs[i])) < 0.42)
        }
      }
    }
    for (const set of profiles) assert.equal(set.size, 5)
    if (role === 'Archer') {
      assert.equal(model.quiver?.parent, model.torso)
      assert.ok(model.quiver!.rotation.z < 0)
      assert.equal(model.blade.parent, model.elbows[0])
    }
    if (role === 'Mage') {
      assert.ok(model.torso.getObjectByName('Archmage hat'))
      assert.ok(model.torso.getObjectByName('Hip grimoire'))
      for (const leg of model.legs) assert.ok(leg.getObjectByName('Split robe'))
      assert.equal(model.blade.parent, model.elbows[1])
    }
    disposeTree(model.root, true)
  })
  test(role + ' · class identity survives SQLite restore, forged wear and Auto-Equip', () => {
    const { hero: h } = fixture(role)
    const db = new DatabaseSync(':memory:')
    try {
      db.exec('CREATE TABLE profiles(token TEXT PRIMARY KEY,data TEXT NOT NULL)')
      const wrong = roles.find((job) => job !== role)!
      const foreign = [0, 1, 2].map((slot) => {
        const item = addGear(h, slot, 30, 4)
        item.job = wrong
        item.worn = true
        return item
      })
      const old = addGear(h, 1, 2, 1, true)
      delete old.job
      old.worn = true
      db.prepare("insert into profiles values('legacy',?)").run(JSON.stringify({ profile: h }))
      const r = new Realm(),
        p = r.join('r', registry(db).registered('legacy')!)
      assert.equal(worn(p, 1)?.job, role)
      for (const g of foreign) {
        const html = bag(p, filters(), g.id, '')
        assert.match(html, new RegExp(wrong + ' Only'))
        assert.ok(html.includes('data-wear="' + g.id + '" disabled'))
        r.act(p.id, 'wear', String(g.id))
        assert.notEqual(worn(p, g.slot)?.id, g.id)
      }
      r.act(p.id, 'autoEquip', '0')
      assert.ok(profile(p).growth.gear.every((g) => !g.worn || g.job === role))
    } finally {
      db.close()
    }
  })
  for (const tier of [2, 3]) {
    const set = sets[role][tier - 2]
    test(set.name + ' · thresholds, stats, toast, real damage, heals and deactivation', () => {
      const { realm: r, hero: h, foe: m } = fixture(role)
      const weapon = addGear(h, 0, 8, tier),
        armor = addGear(h, 1, 8, tier),
        helm = addGear(h, 2, 8, tier === 3 ? 4 : 2)
      const wear = (id: number) => r.act(h.id, 'wear', String(id))
      wear(weapon.id)
      assert.equal(activeSet(role, h.growth.gear), undefined)
      wear(armor.id)
      assert.equal(activeSet(role, h.growth.gear)?.count, 2)
      assert.ok(r.events.some((e) => e.message === 'Set Bonus Activated: ' + set.name + ' (2/3)'))
      assert.match(bag(h, filters(), helm.id, ''), /SET: .*\(2\/3\)/)
      assert.equal(derived(h).lifesteal, 0)
      wear(helm.id)
      const stats = derived(h),
        b = { ...set.two, ...set.three }
      assert.equal(stats.atk, Math.round((20 + value(weapon).atk) * (100 + (b.atk ?? 0))) / 100)
      assert.equal(stats.def, Math.round((value(armor).def + value(helm).def) * (100 + (b.def ?? 0))) / 100)
      assert.equal(stats.hp, 120 + value(armor).hp + value(helm).hp + (b.hp ?? 0))
      assert.equal(stats.mana, 80 + (b.mp ?? 0))
      assert.equal(stats.crit, b.crit ?? 0)
      assert.equal(stats.damage, 150 + (b.damage ?? 0))
      assert.equal(stats.speed, 100 + (b.speed ?? 0))
      assert.equal(stats.evade, b.evade ?? 0)
      assert.equal(stats.lifesteal, b.lifesteal)
      assert.ok(r.events.some((e) => e.message === 'Set Bonus Activated: ' + set.name + ' (3/3)'))
      const panel = sheet(h, 0, '')
      for (const text of ['Active Set Bonuses', 'Evasion (Miss)', 'Lifesteal', set.name + ' (3/3)'])
        assert.ok(panel.includes(text))
      for (const skill of [0, 1]) {
        r.events = []
        const hp = m.hp
        h.hp = 10
        h.combatSeed = 123456
        r.hit(h, m, skill)
        assert.equal(hp - m.hp, Math.round(kits[role][skill].power + stats.atk - 24))
        const heal = Math.max(1, Math.round(((hp - m.hp) * stats.lifesteal) / 100))
        assert.equal(h.hp, 10 + heal)
        assert.equal(r.events.find((e) => e.siphon)?.amount, heal)
      }
      h.hp = stats.hp - 1
      r.hit(h, m, 0)
      assert.equal(h.hp, stats.hp)
      h.combatSeed = 123456
      r.hurt(h, m, 100)
      assert.equal(stats.hp - h.hp, Math.round(10000 / (100 + stats.def)))
      if (stats.evade) {
        const hp = h.hp
        h.combatSeed = 1
        r.hurt(h, m, 100)
        assert.equal(h.hp, hp)
        assert.ok(r.events.at(-1)?.miss)
        assert.equal(r.events.at(-1)?.amount, 0)
      }
      r.act(h.id, 'removeGear', String(armor.id))
      assert.equal(derived(h).lifesteal, 0)
      r.act(h.id, 'removeGear', String(helm.id))
      assert.equal(activeSet(role, h.growth.gear), undefined)
    })
  }
}
for (const stage of [1, 2, 3])
  test('Archery ' + stage + ' · arrow, hand, tension, release socket and recovery across five bows', () => {
    const { hero } = fixture('Archer'),
      model = knight('Archer'),
      bow = model.bow!
    model.root.position.set(4, 2, -3)
    model.root.rotation.y = -0.81
    const duration = bowCycle(0, stage)
    function frame(u: number) {
      model.animate(3, 1 / 60, 0, 0, 0, 0, 0, 0, 0, 0, 0, u * duration, stage)
      model.root.updateMatrixWorld(true)
    }
    for (let tier = 0; tier < 5; tier++) {
      model.dress([{ id: tier + 2, slot: 0, tier, worn: true, plus: 10, level: 5 }])
      const vfx = spells(new Scene())
      frame(0)
      const span = bow.tips[1].position.y
      vfx.cast(hero, { actor: hero.id, skill: 0, stage, endpoint: { x: 13, z: -14 } }, bow.rest)
      frame(0.55)
      const dt = 0.55 * duration
      vfx.update(dt, [hero])
      assert.equal(vfx.arrows.count, 0)
      assert.ok(bow.nockOffset > 0 && bow.shaft.visible && bow.tips[1].position.y < span)
      assert.ok(pos(bow.nock).distanceTo(pos(bow.palm)) < 1e-5)
      assert.equal(bow.glint.visible, stage === 3)
      assert.ok(Math.abs(model.torso.rotation.y + 0.75) < 0.01)
      frame(0.62)
      vfx.update(bowLoose(0, stage) - dt, [hero])
      assert.ok(!bow.shaft.visible)
      assert.equal(vfx.arrows.count, 1)
      const matrix = new Matrix4()
      vfx.arrows.getMatrixAt(0, matrix)
      const origin = new Vector3().setFromMatrixPosition(matrix)
      assert.ok(origin.distanceTo(pos(bow.rest)) < 0.00001)
      assert.ok(origin.distanceTo(pos(model.torso)) > 1)
      frame(1)
      assert.equal(bow.nockOffset, 0)
      assert.equal(bow.nock.position.z, bow.tips[0].position.z)
      vfx.dispose()
    }
    disposeTree(model.root, true)
  })
test('Evasion is capped even with Shadow Cloak and a full set, including against the world boss', () => {
  const { realm, hero: h } = fixture('Assassin')
  Object.assign(h, nest, { quest: 6, level: 30, y: 0, roar: 3 })
  h.growth.stats[1] = 145
  for (const slot of [0, 1, 2]) progress(h, 'wear', String(addGear(h, slot, 25, 4).id))
  const boss = realm.foes.find((m) => m.boss)!
  assert.equal(derived(h).evade, 60)
  h.combatSeed = 1
  const hp = h.hp
  realm.hurt(h, boss, 700)
  assert.equal(h.hp, hp)
  assert.ok(realm.events.at(-1)?.miss)
  boss.hp = 1
  h.hp = 12
  realm.hit(h, boss, 0)
  assert.equal(boss.hp, 0)
  assert.equal(h.hp, 13, 'overkill heals only for the one HP actually dealt')
})
for (const cmd of ['solo,1,1', 'summon'])
  test('Lifesteal follows instance damage and ignores invalid targets · ' + cmd, () => {
    const { realm: r, hero: h } = fixture('Mage')
    h.level = 12
    for (const slot of [0, 1, 2]) progress(h, 'wear', String(addGear(h, slot, 8, 2).id))
    r.act(h.id, 'encounter', cmd)
    const m = r.encounters.room(h)!.foes[0]
    const hp = m.hp
    h.hp = 20
    r.hit(h, m, 1)
    assert.ok(m.hp < hp)
    assert.equal(h.hp, 20 + Math.max(1, Math.round((hp - m.hp) * 0.1)))
    const after = h.hp
    r.hit(h, r.foes[0], 1)
    assert.equal(h.hp, after)
  })
test('First rendered frame after a fractional loose still starts on the bow for all Archer shots', () => {
  const { hero } = fixture('Archer'),
    model = knight('Archer'),
    bow = model.bow!
  const vfx = spells(new Scene())
  model.dress(hero.growth.gear)
  for (const k of [0, 1, 2, 3, 7]) {
    const age = bowLoose(k, 1) + 0.005
    vfx.cast(hero, { actor: hero.id, skill: k, stage: 1, endpoint: { x: 14, z: 0 } }, bow.rest)
    model.animate(3, 1 / 60, 2, 0, 0, 0, 0, 0, 0, 0, k, age, 1)
    vfx.update(age, [hero])
    const transform = new Matrix4()
    assert.ok(vfx.arrows.count > 0)
    vfx.arrows.getMatrixAt(0, transform)
    assert.ok(new Vector3().setFromMatrixPosition(transform).distanceTo(pos(bow.rest)) < 1e-5)
    vfx.update(2, [hero])
  }
  vfx.dispose()
  disposeTree(model.root, true)
})
test('Tier stock covers every class set. The server enforces prices and levels.', () => {
  for (const job of roles) {
    const { hero } = fixture(job)
    hero.gold = 999999
    for (const product of products.filter((p) => p.id >= 10)) {
      const g = shopGear(product.id, job),
        cart = new Map([[product.id, 1]])
      assert.equal(g.job, job)
      hero.level = g.level - 1
      assert.ok(cartSummary(hero, cart).error)
      hero.level = g.level
      assert.equal(cartSummary(hero, cart).total, product.price)
    }
    for (let i = 0; i < 40; i++) spoils(hero, 30)
    assert.ok(hero.growth.pending.every((g) => g.slot > 2 || g.job === job))
  }
})
test('Realm replay rejects a traded class item, equips the valid set and persists its binding', async () => {
  const db = await database()
  try {
    const saved = (await db.query<{ s: Saved }>("select rpc_create_character('Raven','archer') s")).rows[0]
      .s
    const p = saved.profile
    const valid = addGear(p, 1, 8, 2),
      invalid = addGear(p, 1, 18, 3)
    invalid.job = 'Mage'
    p.growth.gear[0].tier = 2
    const version = (
      await db.query<{ v: number }>('select wind_private.persist($1,$2,$3,$4,0) v', [
        saved.id,
        saved.version,
        p,
        {},
      ])
    ).rows[0].v
    const input: Input = {
      id: saved.id,
      session: crypto.randomUUID(),
      seq: 1,
      version,
      motion: still(),
      commands: [valid, invalid].map((g) => ({ type: 'act', action: 'wear', lock: String(g.id) })),
      runs: [],
      flush: true,
    }
    const response = await db.transaction((tx) =>
      advance(async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows, alice, input),
    )
    assert.equal(worn(response.frame.heroes[0], 1)?.id, valid.id)
    const rows = await db.query(
      "select stats->>'job' job from character_items where slot=1 order by serial_no",
    )
    assert.deepEqual(rows.rows, [{ job: 'Archer' }, { job: 'Mage' }])
  } finally {
    await db.close()
  }
})
