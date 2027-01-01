import { trained as starter } from './trained.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, still, canFight } from '../src/game.ts'
import { QuestNavigator, staging } from '../src/questNavigator.ts'
import { Assist } from '../src/assist.ts'
import { town, distance, arch, nest } from '../src/world/land.ts'

function harness(quest = 0) {
  const realm = new Realm(),
    p = realm.join('r', { ...starter(), mounts: [8], equipped: 8, quest, level: 7, blade: 4, potions: 10 })
  const auto = new Assist()
  let selected = ''
  const events: string[] = []
  const nav = new QuestNavigator(auto, {
    interact: (i) => {
      events.push(town[i].name)
      realm.act(p.id, i ? 'merchant' : 'elder')
    },
    select: (id) => (selected = id),
    mount: () => realm.act(p.id, 6),
    announce: (text) => events.push(text),
  })
  function run() {
    for (let i = 0; i < 3200 && nav.active; i++) {
      const m = still()
      nav.tick(0.025, p, realm.foes, m)
      if (auto.enabled) auto.tick(0.025, p, realm.foes, m, (a, id) => realm.act(p.id, a, id))
      realm.inputs.set(p.id, m)
      realm.step(0.025)
      if (quest === 6) {
        assert.ok(!auto.enabled && !selected && !canFight(p) && distance(p, nest) > 40)
        assert.equal(realm.foes.at(-1)?.hp, 1850)
      }
    }
    assert.ok(!nav.active, JSON.stringify([nav.mode, p.x, p.y, p.z, p.quest, p.progress]))
  }
  return { realm, p, auto, nav, events, run }
}
test('NPC standoff, mounted shop arrival and one starter reward', () => {
  const { realm, p, nav, events, run } = harness()
  p.x = 36
  nav.start(p)
  run()
  assert.ok(Math.abs(distance(p, town[0]) - 3) < 0.3)
  realm.act(p.id, 6)
  nav.start(p)
  run()
  assert.deepEqual(events, ['Elder Kael', 'Quartermaster'])
  assert.ok(!p.flying && p.quest === 1 && p.potions === 20)
})
test('legacy hunt stops in the field and a second click tracks the next hunt', () => {
  const { p, auto, nav, events, run } = harness(1)
  nav.start(p)
  run()
  assert.equal(p.quest, 2)
  assert.ok(!auto.enabled)
  nav.start(p)
  run()
  assert.deepEqual(events, [])
  assert.equal(p.quest, 3)
  assert.equal(nav.report, -1)
})
test('flight scouts the arch, then shop route lands in Haven', () => {
  const { p, nav, events, run } = harness(4)
  p.x = 154
  nav.start(p)
  run()
  assert.ok(p.flying && distance(p, arch) < 18 && p.quest === 5)
  nav.start(p, 'shop')
  run()
  assert.deepEqual(events, ['Quartermaster'])
})
test('boss staging always faces inward without acquiring or aggroing the Titan', () => {
  for (const [x, z, mounted] of [
    [0, 0, false],
    [0, 0, true],
    [-162, 0, true],
    [-100, 55, false],
    [-57, -21, true],
  ] as const) {
    const { p, realm, auto, nav, events, run } = harness(6)
    Object.assign(p, { x, z })
    if (mounted) realm.act(p.id, 6)
    auto.toggle(p)
    nav.start(p)
    run()
    assert.ok(distance(p, staging) < 0.3 && distance(p, nest) > 40 && Math.sin(p.yaw) < -0.99 && !p.flying)
    assert.match(events[0], /Prepare potions/)
  }
})
test('manual direction cancels quest steering without overriding input', () => {
  const { p, nav, auto } = harness(1)
  for (const [x, z] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    nav.start(p)
    const m = { ...still(), x, z }
    nav.tick(0.025, p, [], m)
    assert.deepEqual(m, { ...still(), x, z })
    assert.ok(!nav.active && !auto.enabled)
  }
})
test('all guided hunts end at their own quota and preserve skill preferences', (t) => {
  // Exercise navigation without random crits, evasion or extra armor/potion drops.
  t.mock.method(Math, 'random', () => 0.5)
  for (const q of [1, 2, 3, 5, 7]) {
    const { p, nav, auto, run, realm } = harness(q)
    auto.settings.allowed = [1, 4]
    const saved = JSON.stringify(auto.settings)
    if (q === 5) {
      // Spend 10 of the level-seven hero's 30 points on vitality. The starter
      // kit alone can fall on the last pull without a lucky armor drop.
      p.growth.stats[3] = 10
      Object.assign(p, arch, { y: 40 })
      realm.act(p.id, 6)
    }
    nav.start(p)
    run()
    assert.equal(p.resetSeq, 0, `Hero respawned during hunt ${q} at progress ${p.progress}`)
    assert.equal(p.quest, Math.min(q + 1, 7))
    assert.equal(p.progress, 0)
    assert.ok(!auto.enabled)
    assert.equal(JSON.stringify(auto.settings), saved)
  }
})
test('on-foot scouting borrows the trial gryphon, completes and returns it automatically', () => {
  const { p, nav, run } = harness(4)
  p.x = 154
  p.mounts = []
  p.equipped = -1
  nav.start(p)
  run()
  assert.equal(p.quest, 5)
  assert.equal(p.riding, -1)
  assert.equal(p.flying, false)
  assert.deepEqual(p.mounts, [])
  nav.start(p, 'shop')
  run()
})
test('First Bridle reachable on foot from meadow', () => {
  const { p, nav, run, events } = harness(2)
  p.x = 69
  p.z = 8
  p.mounts = []
  p.equipped = -1
  nav.start(p, 'stable')
  run()
  assert.equal(events[0], 'Stable Master')
})
test('First Bridle guides one kill even during the Ironwood hunt', () => {
  const { p, nav, run, auto } = harness(3)
  p.x = 11
  p.z = 4
  p.mounts = []
  p.equipped = -1
  p.bridle = 1
  nav.start(p, 'bridle')
  run()
  assert.equal(p.boxes, 1)
  assert.equal(p.quest, 3)
  assert.equal(auto.enabled, false)
})
