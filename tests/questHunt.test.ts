import test from 'node:test'
import assert from 'node:assert/strict'
import { Realm, still, starter, type Hero } from '../src/game.ts'
import { Assist } from '../src/assist.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { storyHunt, contractHunt } from '../src/questHunt.ts'
import { stories, periods, tasks, ready } from '../src/journal.ts'
import { distance, town } from '../src/world/land.ts'

function fixture(role: Hero['role'] = 'Warrior', stage = 1, quest = 7) {
  const r = new Realm(),
    profile = starter()
  profile.growth.stats = [45, 45, 45, 10]
  profile.growth.ranks = [1, 1, 1, 1, 1, 1, 1, 1, 1]
  const p = r.join('player', {
    ...profile,
    level: 30,
    role,
    quest,
    patrols: quest === 7 ? 1 : 0,
    potions: 50,
    mounts: [0],
    equipped: 0,
  })
  const j = p.journal!
  j.stage = stage
  r.act(p.id, 'journal', 'accept:' + stage)
  const auto = new Assist(),
    locks = new Set<string>(),
    messages: string[] = []
  let selected = '',
    mounted = false,
    attacks = 0
  const nav = new QuestNavigator(auto, {
    mount() {
      r.act(p.id, 6)
      mounted ||= p.riding >= 0
    },
    interact() {},
    select(id) {
      selected = id
      if (id) locks.add(id)
    },
    announce(text) {
      messages.push(text)
    },
  })
  function step() {
    const m = still()
    nav.tick(0.025, p, r.foes, m)
    auto.tick(0.025, p, r.foes, m, (skill, id) => {
      if (skill !== 5) {
        assert.equal(p.riding, -1)
        assert.equal(auto.autoBattleSource, 'auto_quest')
        assert.equal(id, selected)
        attacks++
      }
      r.act(p.id, skill, id)
    })
    r.inputs.set(p.id, m)
    r.step(0.025)
    nav.checkCompletion(p)
  }
  return { r, p, j, nav, auto, step, locks, messages, state: () => ({ mounted, selected, attacks }) }
}

for (const role of ['Warrior', 'Assassin', 'Mage', 'Archer'] as const)
  test(role + ' finishes Tracks in the snow in the field', () => {
    const { nav, p, r, j, auto, state, step, locks } = fixture(role)
    nav.startHunt(p, storyHunt(j.stage)!)
    for (let i = 0; i < 5000 && j.stage === 1; i++) step()
    assert.equal(j.stage, 2, JSON.stringify([p.x, p.z, nav.phase, p.hp, p.resetSeq]))
    assert.equal(stories[1].total, 6)
    assert.equal(nav.phase, undefined)
    assert.equal(r.events.filter((e) => e.questReward?.id === 'zone:1').length, 1)
    assert.ok(state().mounted && state().attacks > 0 && !state().selected)
    assert.ok(locks.size >= 2)
    for (const id of locks) assert.equal(r.foes.find((f) => f.id === id)?.level, 11)
    assert.ok(!auto.enabled && !auto.target)
    for (let i = 0; i < 40; i++) step()
    assert.ok(!nav.active && !nav.destination && distance(p, town[0]) > 150)
    assert.ok(j.accepted)
  })

for (const [i, s] of stories.entries())
  test('dispatch target · ' + s.name, () => {
    const { r, p, nav, auto, step } = fixture('Archer', i)
    const hunt = storyHunt(i)
    if (!s.target) return assert.equal(hunt, undefined)
    nav.startHunt(p, hunt!)
    for (let t = 0; t < 3000 && !auto.enabled; t++) step()
    assert.equal(r.foes.find((f) => f.id === auto.target)?.level, s.target)
  })

for (const period of periods)
  for (const [i, [name, event]] of tasks(period, 30).entries()) {
    if (!['elites', 'kills'].includes(event) && !(period === 'Monthly' && i === 3)) continue
    test(period + ' · ' + name + ' stops at quota and only pure hunts auto-claim', () => {
      const { p, nav, auto, step, r, j, messages } = fixture('Mage')
      const c = j[period]
      c.counts[event] = tasks(period, 30)[i][2] - (event === 'weekly' ? 0 : 1)
      const hunt = contractHunt(p, period, i)!
      nav.startHunt(p, hunt)
      for (let t = 0; t < 3500 && nav.active; t++) {
        step()
        if (auto.target) assert.ok(hunt.matches(r.foes.find((f) => f.id === auto.target)!))
      }
      assert.ok(!nav.active && !auto.enabled && !auto.target)
      if (event === 'weekly') {
        assert.ok(ready(c, period, i))
        assert.match(messages.at(-1)!, /Ready to Claim/)
      } else {
        assert.ok(c.claimed.includes(i))
        assert.equal(ready(c, period, i), false)
        const ticket = period + ':' + c.key + ':' + i
        r.act(p.id, 'journal', ticket)
        assert.equal(r.events.filter((e) => e.questReward?.id === ticket).length, 1)
      }
    })
  }
test('priority, self-defense, waiting for respawn and replacement', () => {
  const { r, p, nav, auto, step } = fixture()
  const stalker = r.foes.find((f) => f.level === 11)!,
    other = r.foes.find((f) => f.level === 13)!
  r.foes = [other, stalker]
  Object.assign(p, stalker.home, { x: stalker.x + 8 })
  Object.assign(other, { x: p.x, z: p.z, aggroTargetId: p.id })
  nav.startHunt(p, storyHunt(1)!)
  step()
  assert.equal(auto.target, stalker.id)
  stalker.hp = 0
  stalker.wait = 10
  for (let t = 0; t < 19; t++) step()
  assert.equal(auto.target, other.id)
  other.evading = true
  nav.tick(0.025, p, r.foes, still())
  assert.equal(auto.target, '')
  stalker.hp = 10
  stalker.wait = 0
  nav.tick(0.025, p, r.foes, still())
  assert.equal(auto.target, stalker.id)
  nav.startHunt(p, contractHunt(p, 'Weekly', 1)!)
  assert.equal(auto.target, '')
  assert.ok(!auto.enabled)
})
for (const action of ['direction', 'toggle', 'cancel', 'death', 'teleport', 'rollover'])
  test('no re-engagement after ' + action, () => {
    const { r, p, j, nav, auto, step, state } = fixture()
    Object.assign(p, r.foes.find((f) => f.level === 11)!.home)
    nav.startHunt(p, contractHunt(p, 'Daily', 0)!)
    step()
    assert.ok(auto.enabled)
    const attacks = state().attacks
    if (action === 'direction') nav.tick(0.025, p, r.foes, { ...still(), x: 0.25 })
    if (action === 'toggle') auto.toggle(p)
    if (action === 'cancel') nav.cancel(p)
    if (action === 'death') p.downed = true
    if (action === 'teleport') p.resetSeq++
    if (action === 'rollover') j.Daily.key = 'new'
    step()
    p.downed = false
    for (let i = 0; i < 60; i++) step()
    assert.ok(!nav.active && !auto.enabled && !auto.target && !state().selected)
    assert.equal(state().attacks, attacks)
  })
test('a pre-existing manual battle resumes after a direct objective completes', () => {
  const { r, p, nav, auto, step, j } = fixture()
  Object.assign(p, r.foes.find((f) => f.level === 1)!.home)
  auto.toggle(p)
  nav.startHunt(p, contractHunt(p, 'Daily', 0)!)
  step()
  assert.equal(auto.autoBattleSource, 'auto_quest')
  j.Daily.counts.kills = 100
  nav.checkCompletion(p)
  assert.equal(auto.autoBattleSource, 'manual')
  assert.ok(auto.enabled && !auto.target && !nav.active)
})
test('explicit Titan hunt enters the arena and stops before Patrol', () => {
  const { p, r, nav, auto, step } = fixture('Warrior', 1, 6)
  nav.start(p, 'slay')
  for (let i = 0; i < 2500 && nav.active; i++) step()
  assert.equal(p.quest, 7, JSON.stringify([nav.label, p.x, p.z, r.foes.at(-1)?.hp]))
  assert.ok(!nav.active && !auto.enabled)
})
