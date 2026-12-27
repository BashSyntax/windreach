import { trained as starter } from './trained.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { registry } from '../server/characters.ts'
import { roles, validName } from '../src/classes.ts'
import { kit, Realm, still } from '../src/game.ts'
import { knight } from '../src/world/models.ts'
import { disposeTree } from '../src/world/mesh.ts'
import { Assist } from '../src/assist.ts'

test('SQLite nickname claims are case-insensitive, atomic and preserve legacy records', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE profiles(token TEXT PRIMARY KEY,data TEXT NOT NULL)')
  const insert = db.prepare('INSERT INTO profiles VALUES(?,?)')
  insert.run('old', JSON.stringify({ ...starter('Old Hero'), level: 6, gold: 400 }))
  const chars = registry(db)
  const server = createServer((req, res) => void chars.api(req, res, () => res.end()))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const a = server.address()
    if (!a || typeof a === 'string') throw Error()
    const url = 'http://127.0.0.1:' + a.port + '/api/characters'
    const create = (name: string, claim?: string) =>
      fetch(url, { method: 'POST', body: JSON.stringify({ name, claim }) })
    for (const name of ['ab', 'a b', 'a@b', 'a_b', 'a-b', 'a!b', '😀abc', '0123456789abcdefg']) {
      assert.ok(!validName(name))
      assert.equal((await create(name)).status, 400)
    }
    assert.ok(validName('Hero123'))
    const results = await Promise.all([create('Hero123'), create('hero123')])
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])
    assert.equal((await (await fetch(url + '/check-name?name=HERO123')).json()).available, false)
    assert.equal((await create('OldHero', 'old')).status, 201)
    assert.equal(chars.registered('old')?.gold, 400)
    assert.equal((await create('Again', 'old')).status, 409)
  } finally {
    server.close()
    db.close()
  }
})
for (const [i, role] of roles.entries())
  test(role + ' weapon, combo, skills and Auto range', () => {
    const rig = knight(role)
    assert.equal(rig.weapon, ['Greatsword', 'Longbow', 'Crystal staff', 'Twin daggers'][i])
    disposeTree(rig.root)
    const r = new Realm(),
      p = r.join('p', { ...starter(), role, quest: 1 }),
      m = r.foes[0]
    r.foes = [m]
    m.hp = m.max = 9000
    Object.assign(p, m.home, { z: m.z + 14 })
    const auto = new Assist()
    auto.toggle(p)
    const motion = still()
    auto.tick(0.05, p, [m], motion, () => {})
    assert.equal(!!motion.z, i === 0 || i === 3)
    for (const k of [0, 0, 0, 1, 2, 3, 4, 7]) {
      Object.assign(p, m.home, { z: m.z + (i === 0 || i === 3 || k === 2 ? 2 : 13), mp: 80, vy: 0, y: m.y })
      const hp = m.hp
      r.act(p.id, k, m.id)
      for (let j = 0; j < (k === 0 ? 26 : 41); j++) r.step(0.025)
      if (k === 4) assert.ok(p.roar > 0)
      else assert.ok(m.hp < hp, kit(role)[k].name)
    }
    assert.deepEqual(
      r.events.filter((e) => e.actor === 'p' && e.skill === 0 && !e.damageOnly).map((e) => e.stage),
      [1, 2, 3],
    )
  })
