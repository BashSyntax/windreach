import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene } from 'three'
import { roles } from '../src/classes.ts'
import { Realm, migrate, profile, starter, still } from '../src/game.ts'
import { addGear, derived } from '../src/progression.ts'
import { activeSet } from '../src/equipment.ts'
import { customize, monsterDefeated, readStyle, visualStyle } from '../src/cosmetics.ts'
import { presence, type Saved, type Input } from '../src/backend/protocol.ts'
import { inspectCard } from '../src/socialPlay.ts'
import { stones } from '../src/waystones.ts'
import { reconcileJournal } from '../src/journal.ts'
import { lifeSave } from '../src/lifeSkills.ts'
import { knight } from '../src/world/models.ts'
import { disposeTree } from '../src/world/mesh.ts'
import { Lanterns, capacity, weather, nightLight } from '../src/world/weather.ts'
import { presetOptions, quality, restore } from '../src/graphics/graphicsSettings.ts'
import { advance } from '../server/online.ts'
import { database, alice } from './postgres.ts'

for (const role of roles)
  test(
    role + ' · transmog redraws both slots, hides hats and trim, and preserves the real three-piece set',
    () => {
      const realm = new Realm(),
        h = realm.join('rider', { ...starter(), role, level: 20 })
      h.growth.gear[0].tier = 2
      addGear(h, 1, 15, 2, true)
      addGear(h, 2, 15, 2, true)
      for (const slot of [0, 1]) addGear(h, slot, 15, 4)
      // Keep the silhouette even after losing both source items.
      h.growth.gear.splice(3)
      const before = structuredClone(h.growth.gear)
      const stats = derived(h),
        set = activeSet(role, before)
      assert.equal(set?.count, 3)
      const rig = knight(role)
      function render() {
        rig.dress(h.growth.gear, h.transmog, h.hideHelmet)
        return [rig.blade, rig.chest, rig.head].map((m) => m.geometry.attributes.position.count)
      }
      try {
        const actual = render()
        realm.act(h.id, 'wardrobe', 'weapon:4')
        realm.act(h.id, 'wardrobe', 'armor:4')
        const changed = render()
        for (let i = 0; i < 3; i++) assert.notEqual(changed[i], actual[i])
        const chest = rig.chest.geometry
        realm.act(h.id, 'wardrobe', 'helmet:hide')
        assert.equal(render()[2], actual[2])
        assert.equal(rig.chest.geometry, chest)
        assert.ok(rig.head.children.every((obj) => !obj.visible))
        assert.deepEqual(derived(h), stats)
        assert.deepEqual(h.growth.gear, before)
        assert.deepEqual(activeSet(role, h.growth.gear), set)
        assert.ok(!h.unlockedTitles?.includes('legend'))
        const saved = migrate(JSON.parse(JSON.stringify(profile(h))))
        assert.deepEqual(saved.transmog, { weapon: 4, armor: 4 })
        assert.equal(saved.hideHelmet, true)
        assert.deepEqual(
          presence(h).visualLoadout.slots,
          before.map((g) => [g.slot, g.id, g.tier, g.plus]),
        )
        assert.equal(inspectCard(h).activeSet?.count, 3)
        assert.deepEqual(inspectCard(h).style, visualStyle(h))
        assert.ok(!customize(h, 'armor:3'))
        assert.ok(!customize(h, 'weapon:5'))
        assert.ok(!customize(h, 'title:legend'))
        realm.act(h.id, 'wardrobe', 'helmet:show')
        assert.deepEqual(render(), changed)
        assert.ok(rig.head.children.every((obj) => obj.visible))
        realm.act(h.id, 'wardrobe', 'weapon:actual')
        assert.deepEqual(render().slice(0, 2), [actual[0], changed[1]])
        realm.act(h.id, 'wardrobe', 'armor:actual')
        assert.deepEqual(render(), actual)
        assert.ok(customize(h, 'weapon:0'))
        assert.notEqual(render()[0], actual[0])
      } finally {
        disposeTree(rig.root, true)
      }
    },
  )

test('Old saves collect owned tiers, deduplicate pending gear and discard invalid choices', () => {
  const h = starter()
  const piece = addGear(h, 1, 3, 3)
  h.growth.pending.push({ ...piece, id: 5 }, { ...piece, id: 6, tier: 2 })
  delete h.unlockedAppearances
  h.transmog = { weapon: 4, armor: 0 }
  h.activeTitleId = 'legend'
  const saved = migrate(h)
  assert.deepEqual(saved.unlockedAppearances, { weapon: [0], armor: [3, 2] })
  assert.deepEqual(saved.transmog, { weapon: null, armor: null })
  assert.equal(saved.activeTitleId, null)
  assert.deepEqual(
    readStyle(
      JSON.parse(
        '{"hideHelmet":"yes","transmogWeaponId":9,"transmogArmorId":-1,"activeTitleId":"<script>"}',
      ),
    ),
    readStyle(),
  )
})

test('Retroactive titles use real milestone thresholds, not a combined count of overlapping journal periods', () => {
  const save = starter()
  const j = reconcileJournal(save, 1)
  j.Daily.counts.kills = 13
  j.Monthly.counts.kills = 49
  const life = lifeSave()
  life.fishing = life.mining = 9
  Object.assign(save, { level: 4, life, highestTowerFloor: 9, mounts: [7], equipped: 7 })
  save.growth.gear[0].plus = 4
  save.growth.unlockedWaystones = stones.slice(0, -1).map((s) => s.id)
  const realm = new Realm(),
    h = realm.join('one', save)
  assert.equal(h.unlockedTitles?.length, 0)
  assert.equal(h.monsterKills, 49)
  monsterDefeated(h)
  assert.ok(h.unlockedTitles?.includes('beast'))
  realm.act(h.id, 6)
  assert.ok(h.unlockedTitles?.includes('sky'))
  assert.ok(customize(h, 'title:sky'))
  realm.act(h.id, 6)
  const later = profile(h)
  later.level = 5
  later.quest = 7
  later.highestTowerFloor = 10
  later.growth.gear[0].plus = 5
  later.growth.unlockedWaystones = stones.map((s) => s.id)
  later.life!.fishing = later.life!.mining = 10
  const veteran = migrate(later)
  assert.deepEqual(
    new Set(veteran.unlockedTitles),
    new Set(['adventurer', 'beast', 'sky', 'forger', 'dragon', 'spire', 'explorer', 'angler', 'delver']),
  )
  assert.equal(veteran.activeTitleId, 'sky')
  assert.ok(customize(veteran, 'title:clear'))
  assert.equal(veteran.activeTitleId, null)
  assert.ok(migrate({ ...veteran, level: 30 }).unlockedTitles?.includes('legend'))
  veteran.growth.gear[0].tier = 4
  assert.ok(customize(veteran, 'title:legend'))
  veteran.growth.gear.length = 0
  assert.equal(migrate(veteran).activeTitleId, 'legend')
})

test('Sky Rider credits legacy flights and requires riding a newly purchased mount after a loan', () => {
  const legacy = { ...starter(), sky: 1, mounts: [7], equipped: 7 }
  assert.ok(migrate(legacy).unlockedTitles?.includes('sky'))
  const trial = migrate({ ...legacy, mounts: [], equipped: -1 })
  trial.mounts.push(7)
  trial.equipped = 7
  const realm = new Realm(),
    h = realm.join('pilot', trial)
  assert.ok(!h.unlockedTitles?.includes('sky'))
  realm.act(h.id, 6)
  assert.ok(h.unlockedTitles?.includes('sky'))
  assert.ok(migrate(profile(h)).unlockedTitles?.includes('sky'))
})

test('A single static buffer covers all biomes, transitions, Movie Mode, halos and graphics budgets', () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera(),
    lamps = new Lanterns()
  lamps.anchors.push(1, 2, 3)
  const pool = weather(scene, lamps)
  const { geometry, material } = pool.points,
    positions = geometry.getAttribute('position')
  const first = positions.array.slice()
  const u = material.uniforms
  const time = 360000
  try {
    assert.equal(nightLight(12), 0)
    assert.equal(nightLight(18), 0.5)
    assert.equal(nightLight(6), 0.5)
    assert.equal(nightLight(23), 1)
    assert.equal(pool.update(camera, 'Sanctuary Haven', 0, time), 0)
    assert.equal(pool.state, 'Active Weather')
    assert.equal(pool.update(camera, 'Sanctuary Haven', 1.5, time), 0.5)
    assert.equal(pool.update(camera, 'Sanctuary Haven', 3, time), 1)
    for (const [preset, ratio] of [
      ['Low', 0.2],
      ['Medium', 0.6],
      ['High', 1],
    ] as const) {
      const settings = presetOptions(preset)
      pool.detail(quality(settings).weather, 720)
      pool.update(camera, 'Sanctuary Haven', 4, time)
      assert.equal(geometry.drawRange.count, capacity * ratio)
      lamps.night = 1
      pool.update(camera, 'Sanctuary Haven', 4, time)
      assert.equal(geometry.drawRange.count, capacity * ratio + Number(preset === 'High'))
      assert.equal(geometry.drawRange.start, Number(preset !== 'High'))
      const off = restore(JSON.stringify({ ...settings, weatherEnabled: false }), 'High')
      pool.detail(quality(off).weather, 720)
      assert.equal(pool.update(camera, 'Sanctuary Haven', 4, time), 0)
      assert.equal(geometry.drawRange.count, 0)
      assert.ok(!pool.points.visible)
      lamps.night = 0
    }
    pool.detail(1, 720)
    pool.update(camera, 'Sanctuary Haven', 5, 180000)
    assert.equal(pool.state, 'Light Weather')
    assert.equal(pool.update(camera, 'Sanctuary Haven', 8, 180000), 0.42)
    pool.update(camera, 'Sanctuary Haven', 9, 0)
    assert.equal(pool.state, 'Clear')
    assert.equal(pool.update(camera, 'Sanctuary Haven', 12, 0), 0)
    camera.layers.disable(1)
    const zones = [
      'Sanctuary Haven',
      'Verdant Meadow',
      'Ironwood Plains',
      'Frostveil Highlands',
      'Embercrag Wastes',
      'Astral Spire Plateau',
    ]
    for (let i = 0; i < 12000; i++) {
      const zone = i % 6
      camera.position.set(i, 2, 3)
      pool.update(camera, zones[zone], i + 14, 180000 * (8 - zone))
      assert.equal(u.kind.value, Math.max(1, zone - 1))
    }
    pool.update(camera, zones[5], 12020, 540000)
    assert.ok(pool.points.visible && pool.points.layers.test(camera.layers))
    assert.ok(camera.position.equals(pool.points.position))
    assert.deepEqual(scene.children, [pool.points])
    assert.equal(positions, geometry.getAttribute('position'))
    assert.deepEqual(positions.array, first)
    assert.equal(pool.points.material, material)
    assert.equal(pool.points.geometry, geometry)
    assert.equal(material.uniforms, u)
    pool.update(camera, '', 12021, time)
    assert.ok(!pool.points.visible)
  } finally {
    disposeTree(scene, true)
  }
})

test('Cloud checkpoint and hydration round-trip the wardrobe and selected title through existing profile JSON', async () => {
  const db = await database()
  try {
    const saved = (await db.query<{ s: Saved }>("select rpc_create_character('Vesper','mage') s")).rows[0].s
    const p = saved.profile
    p.level = 5
    addGear(p, 0, 5, 2)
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
      version,
      seq: 1,
      session: crypto.randomUUID(),
      motion: still(),
      runs: [],
      flush: true,
      commands: ['weapon:2', 'helmet:hide', 'title:adventurer'].map((lock) => ({
        type: 'act',
        action: 'wardrobe',
        lock,
      })),
    }
    await db.transaction((tx) =>
      advance(async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows, alice, input),
    )
    const data = (await db.query<{ s: Saved }>('select wind_private.hydrate($1) s', [saved.id])).rows[0].s
      .profile
    assert.deepEqual(data.unlockedAppearances?.weapon.toSorted(), [0, 2])
    assert.deepEqual(data.transmog, { weapon: 2, armor: null })
    assert.equal(data.hideHelmet, true)
    assert.equal(data.activeTitleId, 'adventurer')
    assert.equal(data.growth.gear.find((g) => g.worn)?.tier, 0)
  } finally {
    await db.close()
  }
})
