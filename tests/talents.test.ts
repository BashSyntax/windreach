import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, migrate, profile, replaceProfile, starter, still, move } from '../src/game.ts'
import { derived } from '../src/progression.ts'
import { branches, tiers, unspent, type Talent } from '../src/talents.ts'
import { roles, type Role } from '../src/classes.ts'
import { trained } from './trained.ts'
import { database, alice } from './postgres.ts'
import type { Input, Saved } from '../src/backend/protocol.ts'
import { advance } from '../server/online.ts'

function setup(role: Role, ...ids: Talent[]) {
  const realm = new Realm(),
    hero = realm.join('player', { ...trained(), role, level: 30, quest: 7, gold: 100 })
  const foe = realm.foes[0]
  realm.foes = [foe]
  Object.assign(foe, { hp: 9000, max: 9000, stun: 20 })
  Object.assign(hero, { x: foe.x, z: foe.z + 3, y: foe.y, combatSeed: 12345 })
  const choose = (id: string) => realm.act(hero.id, 'selectTalent', id)
  const cast = (k: number) => realm.act(hero.id, k, foe.id)
  const tick = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 40); i++) realm.step(0.025)
  }
  ids.forEach(choose)
  return { realm, hero, foe, choose, cast, tick }
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

for (const role of roles)
  for (const [b, branch] of branches[role].entries()) {
    test(role + ' · ' + branch.name + ' gates each choice, persists and refunds exactly once', () => {
      const { hero, realm, choose } = setup(role)
      const initial = derived(hero)
      const ids: Talent[] = []
      for (const [i, level] of tiers.entries()) {
        const id = branch.nodes[i][0]
        hero.level = level - 1
        assert.equal(unspent(hero), false)
        choose(id)
        assert.deepEqual(hero.selectedTalents ?? [], ids)
        hero.level++
        assert.ok(unspent(hero))
        choose(id)
        choose(branches[role][1 - b].nodes[i][0])
        choose(id)
        ids.push(id)
        assert.deepEqual(hero.selectedTalents, ids)
        assert.equal(unspent(hero), false)
      }
      assert.equal(hero.gold, 100)
      const saved = JSON.parse(JSON.stringify(profile(hero)))
      const restored = new Realm().join('copy', saved)
      assert.deepEqual(restored.selectedTalents, ids)
      assert.deepEqual(derived(restored), derived(hero))
      const reset = () => realm.act(hero.id, 'resetTalents', ids.join())
      realm.act(hero.id, 'resetTalents', 'stale')
      assert.equal(hero.gold, 100)
      hero.gold = 49
      reset()
      assert.deepEqual(hero.selectedTalents, ids)
      hero.gold = 100
      reset()
      reset()
      assert.equal(hero.gold, 50)
      assert.deepEqual(hero.selectedTalents, [])
      assert.deepEqual(derived(hero), initial)
      assert.deepEqual(hero.growth.ranks, saved.growth.ranks)
      replaceProfile(restored, profile(hero))
      assert.deepEqual(derived(restored), initial)
      assert.equal(restored.hp, initial.hp)
      assert.equal(restored.mp, initial.mana)
    })
  }

test('legacy, malformed, wrong-class and over-level choices fail closed, mixed builds work', () => {
  const p = starter()
  assert.equal(migrate(p).selectedTalents, undefined)
  assert.deepEqual(
    migrate({
      ...p,
      level: 10,
      selectedTalents: ['siphon', 'aegis', 'fortitude', 'bloodlust', 'fortitude'],
    }).selectedTalents,
    ['fortitude'],
  )
  assert.deepEqual(migrate({ ...p, level: 30, selectedTalents: JSON.parse('{"a":1}') }).selectedTalents, [])
  const { hero, choose } = setup('Mage', 'flow', 'inferno', 'chill')
  choose('aegis')
  assert.deepEqual(hero.selectedTalents, ['inferno', 'chill', 'flow'])
})

test('Vanguard health, armor, 5s absorption, 1s guard cooldown, reset and damage overflow', () => {
  const { hero, realm, foe, choose, cast, tick } = setup('Warrior', 'aegis', 'quake')
  hero.growth.stats[3] = 10
  hero.hp = 400
  choose('fortitude')
  assert.equal(derived(hero).hp, 920)
  assert.equal(derived(hero).def, 22.4)
  assert.equal(hero.hp, 460)
  cast(4)
  const shield = 138
  assert.equal(hero.ward, shield)
  assert.equal('talentRun' in profile(hero), false)
  hero.cds[1] = 3
  hero.cds[5] = 4
  realm.hurt(hero, foe, 40)
  realm.hurt(hero, foe, 40)
  assert.equal(hero.ward, shield - 2 * Math.round((40 * 0.75) / 1.224))
  assert.equal(hero.hp, 460)
  assert.deepEqual([hero.cds[1], hero.cds[4], hero.cds[5]], [2.5, 15.5, 4])
  tick(1)
  realm.hurt(hero, foe, 10)
  near(hero.cds[1], 1)
  tick(3.975)
  assert.ok(hero.ward > 0)
  tick(0.025)
  assert.equal(hero.ward, 0)
  hero.cds[4] = 0
  cast(4)
  const before = hero.hp
  realm.hurt(hero, foe, 400)
  near(hero.hp, before - (Math.round((400 * 0.75) / 1.224) - shield))
  hero.cds[4] = 0
  cast(4)
  realm.act(hero.id, 'resetTalents', hero.selectedTalents!.join())
  assert.equal(hero.ward, 0)
  assert.equal(hero.talentRun, undefined)
})

test('Seismic Guard adds damage to the Earthshatter landing', () => {
  const { hero, realm, foe } = setup('Warrior', 'quake')
  realm.hit(hero, foe, 3)
  assert.equal(foe.max - foe.hp, Math.round((49 + 58) * 1.25))
})

test('Berserker boosts active crits, leeches actual damage and enters Frenzy strictly below 60%', () => {
  const { hero, foe, realm } = setup('Warrior', 'bloodlust', 'rend', 'frenzy')
  assert.equal(derived(hero).atk, 91.84)
  hero.hp = 420
  assert.equal(derived(hero).speed, 100)
  hero.combatSeed = 1
  realm.hit(hero, foe, 1)
  const hit = foe.max - foe.hp
  assert.ok(realm.events.some((e) => e.skill === 1 && e.crit))
  assert.equal(hero.hp, 420 + Math.round(hit * 0.06))
  hero.hp = 419
  assert.equal(derived(hero).speed, 125)
  const before = foe.hp
  hero.combatSeed = 1
  realm.hit(hero, foe, 0)
  assert.equal(hero.hp, 419 + Math.round((before - foe.hp) * 0.16))
  assert.ok(realm.events.some((e) => e.skill === 0 && !e.crit))
})

test('Deadeye opening is strict and third arrow pierces even after combo expiry', () => {
  const { hero, foe, realm, cast, tick } = setup('Archer', 'aim', 'opening', 'deadeye')
  assert.equal(derived(hero).damage, 165)
  assert.equal(derived(hero).atk, 90.2)
  realm.hit(hero, foe, 3)
  assert.equal(foe.max - foe.hp, Math.round((65 + 66.2) * 1.3))
  foe.hp = 4500
  realm.hit(hero, foe, 3)
  assert.equal(4500 - foe.hp, Math.round(65 + 66.2))
  const extra = { ...foe, id: 'extra', z: foe.z - 4 }
  realm.foes.push(extra)
  cast(0)
  tick(1)
  cast(0)
  tick(1)
  assert.equal(hero.combo, 0)
  const hp = extra.hp
  cast(0)
  tick(0.4)
  assert.equal(hp - extra.hp, Math.round((29 + 66.2) * 1.65 * 1.25))
  assert.ok(realm.events.some((e) => e.talent === 'deadeye'))
  assert.equal(realm.events.filter((e) => e.skill === 0 && e.crit).length, 2)
})

test('Gale split rolls per arrow, Tailwind cuts only other skills and evasion expires', () => {
  const { hero, foe, realm, cast, tick } = setup('Archer', 'stride', 'split', 'tailwind')
  assert.equal(derived(hero).speed, 112)
  near(derived(hero).move, 6.3 * 1.08)
  for (const skill of [0, 1, 7]) {
    hero.combatSeed = 1
    const before = foe.hp
    realm.hit(hero, foe, skill, 1)
    const [main, extra] = realm.events.splice(-2)
    assert.equal(extra.talent, 'split')
    assert.equal(extra.amount, Math.round(main.amount! * 0.5))
    assert.equal(before - foe.hp, main.amount! + extra.amount!)
  }
  hero.combatSeed = 12345
  realm.hit(hero, foe, 0, 1)
  assert.equal(realm.events.at(-1)?.talent, undefined)
  hero.cds[1] = 3
  hero.cds[5] = 4
  hero.cds[7] = 1
  cast(2)
  assert.deepEqual([hero.cds[1], hero.cds[2], hero.cds[5], hero.cds[7]], [1.5, 4, 4, 0])
  assert.equal(derived(hero).evade, 12)
  tick(4)
  assert.equal(derived(hero).evade, 0)
  hero.speed = 0
  move(hero, { ...still(), z: 1 }, 0.025)
  near(hero.speed, derived(hero).move * (1 - Math.exp(-14 * 0.025)))
})

test('Pyromancer expands meteor radius, applies exactly 20% in three ticks and survives checkpoint replay', () => {
  const { realm, hero, foe, cast, tick } = setup('Mage', 'inferno', 'scorch')
  const edge = { ...foe, id: 'edge', x: foe.x + 5.5 }
  realm.foes.push(edge)
  cast(1)
  tick(0.4)
  const hit = Math.round((73 + 58) * 1.14)
  assert.equal(foe.max - foe.hp, hit)
  assert.equal(edge.hp, foe.hp)
  assert.equal(hero.hp, 700)
  tick(1)
  assert.equal(foe.max - foe.hp, hit + Math.round((hit * 0.2) / 3))
  assert.equal('wounds' in profile(hero), false)
  const replay = new Realm()
  replay.restore(JSON.parse(JSON.stringify(realm.checkpoint())))
  for (let i = 0; i < 80; i++) replay.step(0.025)
  assert.equal(foe.max - replay.foes[0].hp, hit + Math.round(hit * 0.2))
  assert.equal(replay.foes[0].wounds, undefined)
  assert.equal(replay.events.filter((e) => e.talent === 'scorch' && e.target === foe.id).length, 2)
})

test('Ember Blast only hits nearby secondary targets and cannot chain', () => {
  const { hero, realm, foe } = setup('Mage', 'blast', 'scorch')
  const close = { ...foe, id: 'near', x: foe.x + 2 },
    far = { ...foe, id: 'far', x: foe.x + 4 }
  realm.foes.push(close, far)
  realm.hit(hero, foe, 7)
  assert.equal(close.max - close.hp, Math.round((foe.max - foe.hp) * 0.3))
  assert.equal(close.wounds, undefined)
  assert.equal(far.hp, far.max)
  assert.deepEqual(
    realm.events.filter((e) => e.talent === 'blast').map((e) => e.target),
    [foe.id, close.id],
  )
})

test('Frost Archon scales ranked cooldowns, pays cast costs first and slows real foe movement and attacks', () => {
  const { hero, realm, foe, cast, tick } = setup('Mage', 'reservoir', 'chill', 'flow')
  assert.equal(hero.mp, 180)
  hero.hp = 400
  hero.mp = 60
  hero.growth.ranks[3] = 5
  cast(4)
  cast(4)
  near(hero.mp, 60 - 12 + 180 * 0.06)
  near(hero.hp, 400 + 700 * 0.04)
  near(hero.cds[4], 16 * 0.9 * 0.85)
  hero.z = foe.z + 12
  realm.hit(hero, foe, 1)
  foe.stun = 0
  foe.cd = 5
  const start = foe.z
  tick(0.5)
  near(foe.z - start, 6 * 0.7 * 0.5)
  near(foe.cd, 5 - 0.7 * 0.5)
  tick(2.5)
  assert.equal(foe.chill, undefined)
  near(foe.cd, 5 - 0.7 * 3)
  tick(0.25)
  near(foe.cd, 5 - 0.7 * 3 - 0.25)
})

test('Shadow Step primes one follow-up for 3s, Echo strikes once for 25% of the crit', () => {
  const { hero, realm, foe, cast, tick } = setup('Assassin', 'precision', 'ambush', 'echo')
  assert.deepEqual([derived(hero).crit, derived(hero).damage], [12, 168])
  cast(1)
  tick(0.15)
  hero.combatSeed = 12345
  const hp = foe.hp
  realm.hit(hero, foe, 0, 1)
  const [main, echo] = realm.events.slice(-2)
  assert.ok(main.crit)
  assert.equal(echo.talent, 'echo')
  assert.equal(echo.amount, Math.round(main.amount! * 0.25))
  assert.equal(hp - foe.hp, main.amount! + echo.amount!)
  hero.combatSeed = 12345
  realm.hit(hero, foe, 0, 1)
  assert.equal(realm.events.at(-1)?.crit, false)
  hero.cds[1] = 0
  cast(1)
  tick(3)
  assert.equal(hero.talentRun?.ambush, 0)
})

test('Phantom heals only on MISS, boosts attack for 4s and leeches on every bleed tick', () => {
  const { hero, realm, foe, tick } = setup('Assassin', 'siphon', 'riposte', 'bleed')
  hero.hp = 350
  hero.recovery = 10
  hero.combatSeed = 1
  assert.deepEqual([derived(hero).evade, derived(hero).lifesteal], [10, 8])
  realm.hurt(hero, foe, 80)
  assert.ok(realm.events.at(-1)?.miss)
  assert.equal(hero.hp, 385)
  near(derived(hero).atk, 82 * 1.15)
  realm.hit(hero, foe, 0, 3)
  const hit = foe.max - foe.hp,
    after = hero.hp
  tick(3)
  const bleed = realm.events.filter((e) => e.talent === 'bleed')
  assert.equal(bleed.length, 3)
  assert.equal(foe.max - foe.hp, hit + Math.round(hit / 4))
  assert.equal(
    hero.hp - after,
    bleed.reduce((n, e) => n + Math.max(1, Math.round(e.amount! * 0.08)), 0),
  )
  tick(1)
  assert.equal(derived(hero).atk, 82)
  hero.combatSeed = 12345
  const hp = hero.hp
  realm.hurt(hero, foe, 80)
  assert.equal(hero.hp, hp - 80)
})

test('existing character JSON persists talent actions and replays a confirmed reset without double charging', async () => {
  const db = await database()
  try {
    const saved = (await db.query<{ s: Saved }>("select rpc_create_character('Talents','mage') s")).rows[0]
      .s
    const version = (
      await db.query<{ v: number }>('select wind_private.persist($1,$2,$3,$4,0) v', [
        saved.id,
        saved.version,
        { ...saved.profile, level: 30, gold: 100 },
        saved.position,
      ])
    ).rows[0].v
    const req: Input = {
      id: saved.id,
      session: crypto.randomUUID(),
      seq: 1,
      version,
      motion: still(),
      runs: [],
      flush: true,
      commands: [
        { type: 'act', action: 'selectTalent', lock: 'reservoir' },
        { type: 'act', action: 'selectTalent', lock: 'scorch' },
      ],
    }
    const run = () =>
      db.transaction((tx) =>
        advance(async (s, p) => (await tx.query<Record<string, unknown>>(s, p)).rows, alice, req),
      )
    const read = async () =>
      (await db.query<{ s: Saved }>('select wind_private.hydrate($1) s', [saved.id])).rows[0].s.profile
    await run()
    assert.deepEqual((await read()).selectedTalents, ['reservoir', 'scorch'])
    req.seq++
    req.commands = [{ type: 'act', action: 'resetTalents', lock: 'reservoir,scorch' }]
    await run()
    await run()
    const reset = await read()
    assert.deepEqual(reset.selectedTalents, [])
    assert.equal(reset.gold, 50)
  } finally {
    await db.close()
  }
})

test('Scorch in a dungeon credits the caster, stops on death and never spills into the field', () => {
  const { realm, hero, foe, tick } = setup('Mage', 'scorch')
  realm.act(hero.id, 'encounter', 'solo,1,0')
  const room = realm.encounters.room(hero)!
  const target = room.foes[0]
  target.max = target.hp = 9000
  const score = room.scores.find((s) => s.id === hero.id)!
  realm.hit(hero, target, 1)
  const damage = target.max - target.hp
  assert.equal(score.damage, damage)
  tick(1)
  assert.equal(score.damage, damage + Math.round(Math.round(damage * 0.2) / 3))
  const before = score.damage
  target.hp = 1
  tick(2)
  assert.equal(target.hp, 0)
  assert.equal(score.damage, before + 1)
  assert.equal(target.wounds, undefined)
  assert.equal(foe.hp, foe.max)
})

test('respec removes pending burn and temporary buffs even when an account refresh includes a new choice', () => {
  const { realm, hero, foe, tick } = setup('Mage', 'scorch')
  realm.hit(hero, foe, 1)
  const after = foe.hp
  realm.act(hero.id, 'resetTalents', 'scorch')
  tick(3)
  assert.equal(foe.hp, after)
  assert.equal(foe.wounds, undefined)
  const warrior = setup('Warrior', 'aegis')
  warrior.cast(4)
  assert.ok(warrior.hero.ward > 0)
  replaceProfile(warrior.hero, { ...profile(warrior.hero), selectedTalents: ['rend'] })
  assert.equal(warrior.hero.ward, 0)
  assert.equal(warrior.hero.talentRun, undefined)
})
