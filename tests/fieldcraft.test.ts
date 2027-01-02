import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {
  Realm,
  starter,
  still,
  questRegistry,
  profile,
  replaceProfile,
  move,
  type Hero,
} from '../src/game.ts'
import {
  lifeSave,
  brews,
  broth,
  elixir,
  firstStack,
  piers,
  hearth,
  nearbySite,
  reelTime,
  recipes,
} from '../src/lifeSkills.ts'
import { derived } from '../src/progression.ts'
import { pets, petIds, rarities } from '../src/pets.ts'
import { follower } from '../src/pets/follow.ts'
import { petRig } from '../src/pets/rig.ts'
import { mentors } from '../src/advancement.ts'
import { Assist } from '../src/assist.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { trail } from '../src/mounts.ts'
import { periods, tasks, stories, reconcileJournal, ready } from '../src/journal.ts'
import { floorAt, town, type Point } from '../src/world/land.ts'

function place(h: Hero, { x, z }: Point) {
  Object.assign(h, { x, z, y: floorAt(x, z), vy: 0, speed: 0 })
}
function catchFish(r: Realm, h: Hero) {
  assert.equal(nearbySite(h)?.kind, 'fish')
  r.act(h.id, 'gather', 'life:fish')
  const a = h.activity
  assert.ok(a?.kind === 'fish')
  for (let n = Math.round((a.wait + a.center * reelTime) * 40); n > 0; n--) r.step(0.025)
  const count = () => h.life!.stacks.slice(0, 4).reduce((a, b) => a + b)
  const before = count()
  r.act(h.id, 'gather', 'life:reel')
  r.act(h.id, 'gather', 'life:reel')
  assert.equal(count(), before + 1)
}
test('Retired quests disappear from checkpoint, profile replacement and cloud snapshots', () => {
  const r = new Realm(),
    h = r.join('hero', starter())
  const stale = {
    ...profile(h),
    quest: 4,
    sky: 2,
    progress: 1,
    activeQuests: ['flight', 'prepare-flight', 4, 'war'],
    trackedQuests: ['4', { id: 'flight' }, 'companion'],
  }
  replaceProfile(h, stale)
  const check = (p: Hero) => {
    assert.equal(p.quest, 5)
    assert.equal(p.sky, undefined)
    assert.deepEqual(profile(p).activeQuests, ['war'])
    assert.deepEqual(profile(p).trackedQuests, ['companion'])
  }
  check(h)
  const save = r.checkpoint()
  Object.assign(save.heroes[0], stale, { flying: true, riding: 6 })
  const restored = new Realm()
  restored.restore(save)
  check(restored.heroes.get(h.id)!)
  assert.equal(restored.heroes.get(h.id)!.riding, -1)
  assert.ok(!questRegistry().some((q) => ['prepare-flight', 'flight'].includes(q.id)))
})
test('Every registered reward has a live completion trigger, including consecutive daily and weekly resets', (t) => {
  let clock = Date.UTC(2026, 0, 5, 12)
  t.mock.method(Date, 'now', () => clock)
  const paid = new Set<string>()
  const collectReceipts = (r: Realm) => {
    for (const e of r.events)
      if (e.questReward) {
        const id = e.questReward.id
        paid.add(id.startsWith('patrol:') ? 'patrol' : id.replace(/^(Daily|Weekly|Monthly):[^:]+:/, '$1:'))
      }
    r.events = []
  }
  // Leave the actual NPCs, spawn points, kill pipeline and journal intact.
  // Teleport between objectives and shorten combat instead of seeding counters.
  function kill(r: Realm, h: Hero, level: number) {
    const m = r.foes.find((m) => m.level === level)
    assert.ok(m, 'No spawn at level ' + level)
    place(h, m.home)
    Object.assign(m, { hp: 1, wait: 0, x: m.home.x, z: m.home.z, y: h.y })
    r.hit(h, m, 0)
    assert.equal(m.hp, 0)
    r.act(h.id, 'collect')
  }
  {
    const r = new Realm(),
      h = r.join('hero', starter())
    place(h, town[0])
    r.act(h.id, 'elder')
    r.act(h.id, 'train', '0,0')
    r.act(h.id, 'train', '5,0')
    for (let i = 0; i < 5; i++) kill(r, h, 1)
    place(h, town[3])
    r.act(h.id, 'smith')
    r.act(h.id, 'enhance', h.growth.smithGift + ',1,0')
    place(h, town[2])
    r.act(h.id, 'stable', '0')
    for (let i = 0; i < 3; i++) kill(r, h, 1)
    place(h, town[2])
    r.act(h.id, 'stable', '0')
    r.act(h.id, 6)
    for (const point of trail) {
      place(h, point)
      r.step(0.025)
    }
    for (let i = 0; i < 60; i++) r.step(0.025)
    r.act(h.id, 6)
    for (let i = 0; i < 6; i++) kill(r, h, 4)
    assert.equal(h.quest, 6)
    kill(r, h, 7)
    assert.equal(h.quest, 7)
    for (let i = 0; i < 6; i++) kill(r, h, 1)
    collectReceipts(r)
  }
  {
    const r = new Realm(),
      h = r.join('veteran', { ...starter(), level: 6, quest: 6, trail: 3, xp: 590 })
    kill(r, h, 6)
    assert.equal(h.level, 7)
    collectReceipts(r)
  }
  const r = new Realm(),
    h = r.join('expert', { ...starter(), level: 30, quest: 7, patrols: 1, bagCapacity: 1000 })
  place(h, mentors[0])
  r.act(h.id, 'mentor', 'companion')
  r.act(h.id, 'pet', 'owl')
  r.act(h.id, 'pet', 'dismiss')
  place(h, mentors[1])
  r.act(h.id, 'mentor', 'ascension')
  for (const [i, s] of stories.entries()) {
    r.act(h.id, 'journal', 'accept:' + i)
    if (s.target) {
      for (let j = 0; j < s.total; j++) {
        assert.equal(h.journal!.count, j)
        kill(r, h, s.target)
      }
    } else {
      place(h, s.objectiveTarget)
      r.step(0.025)
      r.act(h.id, 'journal', 'report:' + i)
    }
    assert.equal(h.journal!.stage, i + 1, s.name)
  }
  r.act(h.id, 'advanceJob', 'vanguard')
  assert.equal(h.advancedJobId, 'vanguard')
  assert.ok(h.ownedPets.includes('drake') && h.ownedPets.includes('wolf'))
  for (const day of [0, 1, 7, 8]) {
    clock = Date.UTC(2026, 0, 5 + day, 12)
    const journal = reconcileJournal(h)
    if (day > 0) for (let n = 0; n < 1201; n++) r.step(0.025)
    for (let i = 0; i < 85; i++) kill(r, h, i < 5 ? 16 : 1)
    for (const node of r.nodes.filter((n) => !n.wait).slice(0, 3)) {
      place(h, node)
      r.act(h.id, 'gather')
    }
    place(h, piers[0])
    for (let i = 0; i < 3; i++) catchFish(r, h)
    place(h, hearth)
    r.act(h.id, 'gather', 'life:brew:0')
    const fish = recipes.findIndex((_, i) => h.life!.stacks[i] > 0)
    r.act(h.id, 'gather', 'life:cook:' + fish)
    r.act(h.id, 'gather', 'life:use:' + (4 + fish))
    for (const period of periods) {
      const cycle = journal[period]
      for (const [i] of tasks(period, cycle.level).entries())
        if (ready(cycle, period, i)) r.act(h.id, 'journal', period + ':' + cycle.key + ':' + i)
    }
    assert.equal(journal.Daily.claimed.length, 6, JSON.stringify(journal.Daily))
    collectReceipts(r)
  }
  assert.deepEqual(
    [...paid].sort(),
    questRegistry()
      .map((q) => q.id)
      .sort(),
  )
})
test('Both side-quest routes stop inside their interaction range', () => {
  const r = new Realm(),
    h = r.join('angler', starter())
  const nav = new QuestNavigator(new Assist(), { select() {}, mount() {}, announce() {}, interact() {} })
  for (const site of [piers[0], hearth]) {
    nav.travel(h, site, 'Destination', false, 1.05)
    for (let n = 0; n < 800 && nav.active; n++) {
      const m = still()
      nav.tick(0.025, h, r.foes, m)
      r.inputs.set(h.id, m)
      r.step(0.025)
    }
    assert.ok(!nav.active)
    r.inputs.set(h.id, still())
    for (let n = 0; n < 20; n++) r.step(0.025)
    assert.equal(nearbySite(h)?.kind, site === hearth ? 'cook' : 'fish')
    if (site === piers[0]) catchFish(r, h)
    else r.act(h.id, 'gather', 'life:brew:0')
  }
  assert.equal(h.life!.stacks[broth], 1)
})
test('Brew atomically, respect locks and use both healing paths plus all four buffs', () => {
  const r = new Realm(),
    h = r.join('cook', starter())
  h.life = lifeSave()
  h.life.stacks.fill(0, broth)
  h.life.stacks.fill(5, 0, broth)
  const act = (command: string) => r.act(h.id, 'gather', 'life:' + command)
  act('brew:0')
  assert.equal(h.life.stacks[broth], 0)
  place(h, hearth)
  h.growth.stackLocks = [firstStack + 11]
  const original = [...h.life.stacks]
  act('brew:0')
  assert.deepEqual(h.life.stacks, original)
  h.growth.stackLocks = []
  for (const [index] of brews.entries()) {
    act('brew:' + index)
    assert.equal(h.life.stacks[broth + index], 1)
  }
  assert.ok(h.ownedPets.includes('moth') && h.ownedPets.includes('griffin'))
  const base = derived(h)
  h.hp = 1
  h.recovery = 15
  r.act(h.id, 5)
  assert.equal(h.hp, 1 + 0.45 * base.hp)
  assert.equal(h.life.stacks[broth], 0)
  act('use:17')
  assert.equal(h.life.stacks[elixir], 1)
  for (let n = 0; n < 400; n++) r.step(0.025)
  assert.equal(h.brothRegen, undefined)
  assert.ok(Math.abs(h.hp - (1 + 0.55 * base.hp)) < 1e-6)
  h.recovery = 0
  act('brew:0')
  h.hp = 1
  act('use:16')
  assert.equal(h.hp, 1 + 0.45 * base.hp)
  h.cds[5] = 0
  h.hp = 1
  h.mp = 0
  act('use:17')
  assert.equal(h.hp, 1 + 0.7 * base.hp)
  assert.equal(h.mp, base.mana * 0.6)
  act('use:18')
  assert.equal(derived(h).atk, Math.round(base.atk * 115) / 100)
  assert.equal(h.meal?.remaining, 600)
  act('use:19')
  assert.equal(derived(h).hp, base.hp + 120)
  assert.equal(derived(h).def, Math.round(base.def * 115) / 100)
  h.hp = derived(h).hp
  act('use:20')
  assert.equal(h.hp, base.hp)
  assert.equal(derived(h).crit, base.crit + 10)
  assert.equal(derived(h).move, base.move * 1.08)
  act('use:21')
  assert.equal(derived(h).atk, Math.round(base.atk * 112) / 100)
  assert.equal(derived(h).def, Math.round(base.def * 112) / 100)
  assert.deepEqual(r.award(h, 50, 50), { xp: 55, gold: 55 })
})
test('Mount and release are neutral while the independent throttle boosts both kinds of mounts', () => {
  for (const equipped of [0, 8]) {
    const r = new Realm(),
      h = r.join('hero', { ...starter(), level: 10, mounts: [equipped], equipped })
    h.speed = h.vx = h.vz = 9
    r.act(h.id, 6)
    const tick = (z: number, fast: boolean, n = 1) => {
      for (let i = 0; i < n; i++) move(h, { ...still(), z, fast }, 0.025)
    }
    tick(0, true, 20)
    assert.equal(h.speed, 0)
    tick(1, false, 30)
    const cruise = h.speed
    tick(1, true, 20)
    assert.ok(h.boosting && h.speed > cruise * 1.25)
    tick(0, true)
    assert.ok(!h.boosting && !h.speed && !h.vx && !h.vz)
    tick(0, false, 10)
    assert.equal(h.speed, 0)
  }
})
test('All five rarities have unique animated geometry and a disposable summon and dismiss effect', () => {
  const builds = new Set<string>()
  for (const tier of Object.keys(rarities))
    assert.ok(petIds.filter((id) => pets[id].rarity === tier).length >= 2)
  const scene = new T.Scene(),
    pet = follower(scene)
  const r = new Realm(),
    h = r.join('hero', { ...starter(), ownedPets: petIds })
  for (const id of petIds) {
    const rig = petRig(id)
    const geometry: number[] = []
    rig.root.traverse((n) => {
      if (n instanceof T.Mesh) geometry.push(...n.geometry.attributes.position.array)
    })
    builds.add(JSON.stringify(geometry))
    rig.dispose()
    assert.ok(pets[id].source && pets[id].buff)
    r.act(h.id, 'pet', id)
    pet.update(h, 0, 0)
    const actor = scene.getObjectByName('companion:' + id)!
    assert.equal(actor.scale.x, 0.05)
    const disk = scene.getObjectByName('Runic summoning circle')!
    assert.ok(disk && disk.getObjectByName('Summon spiral'))
    let released = 0
    disk.traverse((node) => {
      if (node instanceof T.Mesh) node.geometry.addEventListener('dispose', () => released++)
    })
    pet.update(h, 0.442, 1)
    assert.ok(actor.scale.x > 1.07)
    pet.update(h, 0.21, 2)
    assert.ok(Math.abs(actor.scale.x - 1) < 1e-6)
    assert.equal(released, 2)
    assert.ok(!scene.getObjectByName(disk.name))
    r.act(h.id, 'pet', 'dismiss')
    pet.update(h, 0.17, 3)
    assert.ok(actor.scale.x < 1 && actor.scale.x > 0)
    pet.update(h, 0.19, 4)
    assert.equal(scene.children.length, 0)
  }
  assert.equal(builds.size, 12)
  assert.equal(new Set(petIds.map((id) => pets[id].buff)).size, 12)
  pet.dispose()
})

test('First Bridle accepts all three straps even if another mount was unlocked before the turn-in', () => {
  const r = new Realm(),
    h = r.join('rider', { ...starter(), level: 4, quest: 3 })
  place(h, town[2])
  r.act(h.id, 'stable', '0')
  for (const m of r.foes.filter((m) => m.level <= 2).slice(0, 3)) {
    place(h, m.home)
    m.hp = 1
    r.hit(h, m, 0)
  }
  assert.equal(h.straps, 3)
  h.mounts.push(2)
  h.equipped = 2
  place(h, town[2])
  r.act(h.id, 'stable', '0')
  r.act(h.id, 'stable', '0')
  assert.equal(h.bridle, 2)
  assert.deepEqual(h.mounts, [2, 0])
  assert.equal(r.events.filter((e) => e.questReward?.id === 'bridle').length, 1)
})
test('Pet combat bonuses follow the active companion and vanish on dismissal', () => {
  const r = new Realm(),
    h = r.join('rider', { ...starter(), ownedPets: petIds, level: 20 })
  h.growth.stats[3] = 24
  const base = derived(h)
  for (const id of petIds) {
    r.act(h.id, 'pet', id)
    const d = derived(h),
      bonus = pets[id]
    assert.equal(d.atk, Math.round(base.atk * (1 + bonus.attack / 100) * 100) / 100)
    assert.equal(d.def, Math.round(base.def * (1 + bonus.defense / 100) * 100) / 100)
    assert.equal(d.crit, Math.round((base.crit + bonus.crit) * 100) / 100)
    assert.equal(d.lifesteal, base.lifesteal + bonus.leech)
    assert.equal(d.move, base.move * (1 + bonus.speed / 100))
    h.mp = 0
    r.step(0.025)
    assert.ok(Math.abs(h.mp - 0.1 * (1 + bonus.regen / 100)) < 1e-6)
  }
  r.act(h.id, 'pet', 'dismiss')
  assert.deepEqual(derived(h), base)
})
