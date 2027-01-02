import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, starter, profile, migrate, still } from '../src/game.ts'
import { paths, jobFor, jobName, levelQuests, mentors, trial } from '../src/advancement.ts'
import { roles } from '../src/classes.ts'
import { compatible, derived, worn } from '../src/progression.ts'
import { presence } from '../src/backend/protocol.ts'
import { Assist } from '../src/assist.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { titleFor } from '../src/cosmetics.ts'
import { auras, weaponAura } from '../src/world/weapon.ts'
import { knight } from '../src/world/models.ts'
import { disposeTree } from '../src/world/mesh.ts'
import * as T from 'three'
const atMentor = (i: number) => ({ x: mentors[i].x, z: mentors[i].z })

test('A Loyal Companion gates the owl, pays once on summon and collects real drops', () => {
  const r = new Realm(),
    h = r.join('h', { ...starter(), level: 3, quest: 1 })
  assert.deepEqual(levelQuests(h), [])
  r.award(h, 300, 0)
  assert.equal(levelQuests(h)[0].name, 'A Loyal Companion')
  r.act(h.id, 'mentor', 'companion')
  assert.equal(h.metCaretaker, undefined)
  Object.assign(h, atMentor(0))
  r.act(h.id, 'mentor', 'companion')
  assert.ok(h.ownedPets.includes('owl'))
  assert.equal(levelQuests(h)[0].action, 'Open Pets')
  r.act(h.id, 'pet', 'on')
  r.act(h.id, 'pet', 'kitsune')
  assert.equal(h.claimedQuestIds?.includes('companion'), false)
  r.act(h.id, 'pet', 'owl')
  assert.ok(h.claimedQuestIds?.includes('companion'))
  const receipt = r.events.find((e) => e.questReward?.id === 'companion')!.questReward!
  assert.deepEqual([receipt.gold, receipt.xp], [35, 80])
  r.act(h.id, 'pet', 'dismiss')
  r.act(h.id, 'pet', 'owl')
  assert.equal(r.events.filter((e) => e.questReward?.id === 'companion').length, 1)
  assert.deepEqual(levelQuests(migrate(profile(h))), [])
  const m = r.foes.find((m) => m.level === 1)!
  Object.assign(m, { x: h.x + 2, z: h.z, hp: 1 })
  r.hit(h, m, 0)
  assert.ok(h.lootGold > 0)
  for (let i = 0; i < 20; i++) r.step(0.025)
  assert.equal(h.lootGold, 0)
  assert.ok(r.events.some((e) => e.petPickup))
})

for (const role of roles) {
  test(role + ' · both expert paths are permanent and retain all class equipment', () => {
    for (const path of paths[role]) {
      const r = new Realm()
      const h = r.join('hero', { ...starter(), role, level: 30, quest: 7, patrols: 1 })
      const job = jobFor(role, path.id)!
      assert.equal(levelQuests(h)[1].name, 'Ascension of the Master')
      r.act(h.id, 'advanceJob', job.id)
      assert.ok(!h.advancedJobId)
      Object.assign(h, atMentor(1))
      r.act(h.id, 'mentor', 'ascension')
      assert.equal(h.trialKills, 0)
      for (const m of [r.foes.find((m) => m.level === 1)!, ...r.foes.filter(trial.matches).slice(0, 5)]) {
        Object.assign(h, m.home)
        r.hit(h, m, 0, 0, 50000)
      }
      assert.equal(h.trialKills, 5)
      const base = derived(h)
      r.act(h.id, 'advanceJob', role === 'Mage' ? 'gale' : 'frost')
      assert.ok(!h.advancedJobId)
      r.act(h.id, 'advanceJob', job.id)
      r.act(h.id, 'advanceJob', paths[role][0].id)
      assert.equal(h.advancedJobId, job.id)
      assert.ok(derived(h).atk >= base.atk * 1.1 - 0.01)
      const stat = {
        'Max HP': 'hp',
        'Max Mana': 'mana',
        'Crit Rate': 'crit',
        'Crit Damage': 'damage',
        'Attack Speed': 'speed',
        Evasion: 'evade',
        Lifesteal: 'lifesteal',
      } as const
      const field = stat[job.stat]
      assert.equal(
        derived(h)[field],
        field === 'hp' || field === 'mana' ? Math.round(base[field] * 1.05) : base[field] + 5,
      )
      assert.equal(titleFor(h.activeTitleId)?.name, 'Expert ' + job.name.split(' ')[0])
      assert.equal(presence(h).visualLoadout.jobName, job.name)
      assert.equal(presence(h).classId, role.toLowerCase())
      assert.equal(r.events.filter((e) => e.questReward?.id === 'ascension').length, 1)
      for (let slot = 0; slot < 6; slot++) assert.ok(compatible(h, { ...worn(h, 0)!, slot, job: role }))
      const copy = migrate(JSON.parse(JSON.stringify(profile(h))))
      assert.equal(jobName(copy), job.name)
      assert.equal(copy.advancedJobId, job.id)
      assert.equal(copy.role, role)
      assert.ok(!levelQuests(copy).some((q) => q.id === 'ascension'))
      assert.ok(derived({ ...copy, selectedTalents: [job.nodes[0][0]] }).atk > derived(copy).atk)
    }
  })
  test(role + ' · visible tier matrix, budgets, reuse and both hands', () => {
    const hero = knight(role)
    hero.dress([{ slot: 0, worn: true, tier: 4, plus: 10, id: 1, level: 1 }])
    const blades = [hero.blade, ...(hero.offhand ? [hero.offhand.tip.parent!] : [])]
    assert.equal(blades.length, role === 'Assassin' ? 2 : 1)
    const materials = new Set()
    for (const blade of blades) {
      const shell = blade.getObjectByName('Tempering shell') as T.Mesh
      assert.ok(shell)
      materials.add(shell.material)
      const points = blade.children.find((n) => n instanceof T.Points) as T.Points
      const seen = new Set()
      for (let n = 0; n <= 10; n++) {
        hero.animate(0.12, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, -1, n)
        const { hue, opacity } = hero.auraMaterial.uniforms
        const rings = blade.children.filter((o) => o.name === 'Runic halo' && o.visible)
        assert.equal(shell.visible, n >= 2)
        assert.equal(blade.getObjectByName('Polished edge')!.visible, n === 1)
        assert.equal(points.visible, n >= 6)
        assert.equal(auras[n].motes, [0, 0, 0, 0, 0, 0, 12, 16, 26, 34, 48][n])
        assert.equal(auras[n].rings, n === 10 ? 2 : n >= 8 ? 1 : 0)
        if (n > 0) assert.ok(auras[n].opacity > auras[n - 1].opacity)
        if (n === 10) assert.ok(blade.getObjectByName('Storm lightning')!.visible)
        assert.equal(rings.length, auras[n].rings)
        assert.equal(points.geometry.drawRange.count, auras[n].motes)
        assert.equal(hue.value.getHex(), auras[n].color)
        assert.equal(opacity.value, auras[n].opacity)
        seen.add([hue.value.getHex(), opacity.value, points.geometry.drawRange.count, rings.length].join())
      }
      assert.equal(seen.size, 11)
    }
    assert.equal(materials.size, 1)
    const mesh = new T.Mesh(new T.BoxGeometry())
    const aura = weaponAura([mesh], role)
    for (const n of [8, 9, 10])
      for (const budget of [0.35, 0.7, 1]) {
        aura.update(0.12, n, budget)
        const l = aura.layers[0]
        assert.equal(l.halos.filter((halo) => halo.visible).length, auras[n].rings)
        assert.equal(l.arcs.visible, n >= 9)
        assert.equal(l.outer.visible, n >= 4)
        if (n === 10) {
          const pool = l.arcs.geometry
          for (const t of [0.28, 0.4, 0.7, 1.3]) {
            aura.update(t, n, budget)
            assert.equal(l.arcs.geometry, pool)
            assert.ok(l.arcs.visible)
          }
        }
        const counts = { 8: [22, 24, 26], 9: [30, 32, 34], 10: [40, 44, 48] } as const
        assert.equal(
          l.motes.geometry.drawRange.count,
          counts[n as keyof typeof counts][[0.35, 0.7, 1].indexOf(budget)],
        )
      }
    disposeTree(mesh, true)
    disposeTree(hero.root, true)
  })
}

test('Trial of Mastery uses normal gateway routes and stops Auto-Hunt after five credited foes', () => {
  const r = new Realm(),
    save = starter()
  save.growth.ranks.fill(8)
  save.growth.stats = [70, 30, 0, 45]
  const p = r.join('a', {
    ...save,
    level: 30,
    quest: 7,
    patrols: 1,
    mounts: [0],
    equipped: 0,
    potions: 100,
  })
  Object.assign(p, atMentor(1))
  r.act(p.id, 'mentor', 'ascension')
  const auto = new Assist()
  const nav = new QuestNavigator(auto, {
    mount: () => r.act(p.id, 6),
    interact() {},
    select() {},
    announce() {},
  })
  nav.startHunt(p, trial)
  assert.ok(nav.nodes.length)
  for (let i = 0; i < 10000 && nav.active; i++) {
    const m = still()
    nav.tick(0.025, p, r.foes, m)
    auto.tick(0.025, p, r.foes, m, (skill, id) => r.act(p.id, skill, id))
    r.inputs.set(p.id, m)
    r.step(0.025)
    nav.checkCompletion(p)
  }
  assert.equal(p.trialKills, 5, JSON.stringify([p.x, p.z, p.hp, nav.phase, p.resetSeq]))
  assert.ok(!nav.active && !auto.enabled)
})
