import { trained as starter } from './trained.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3, Scene } from 'three'
import { roles } from '../src/classes.ts'
import { Realm, still, kit } from '../src/game.ts'
import { Assist } from '../src/assist.ts'
import { roleIcon } from '../src/ui/icons.ts'
import { knight } from '../src/world/models.ts'
import { spells } from '../src/world/spells.ts'
import { disposeTree } from '../src/world/mesh.ts'
import { distance } from '../src/world/land.ts'
import { manifest } from '../server/loading.ts'
function arena(role: (typeof roles)[number]) {
  const realm = new Realm(),
    p = realm.join('a', { ...starter(), role, quest: 1 }),
    f = realm.foes[0],
    auto = new Assist()
  realm.foes = [f]
  f.hp = f.max = 9000
  Object.assign(p, { x: f.x, z: f.z, y: f.y })
  auto.toggle(p)
  return { p, f, realm, auto }
}
for (const role of roles)
  test(role + ' manual steering, jump and casts override Auto at zero distance', () => {
    const { p, f, realm, auto } = arena(role)
    const tick = (m = still()) => {
      auto.tick(0.025, p, [f], m, (k, id) => realm.act(p.id, k, id))
      realm.inputs.set(p.id, m)
      realm.step(0.025)
      assert.ok(
        [p.x, p.z, p.y, p.yaw, p.vx, p.vz, p.vy, p.speed, p.facingLock, f.x, f.z, ...p.cds].every(
          Number.isFinite,
        ),
      )
    }
    tick()
    for (let j = 0; j < 8; j++) tick()
    assert.ok(distance(f, p) > 0.15)
    const z = p.z
    for (let j = 0; j < 23; j++) tick({ ...still(), manual: true, z: 1, lift: j === 0 ? 1 : 0 })
    assert.equal(p.jumpGrace, 0)
    assert.ok(p.y > f.y + 0.3 && p.z < z - 1)
    for (let j = 0; j < 45; j++) tick({ ...still(), manual: true, z: -1 })
    assert.ok(p.z > z)
    for (const k of [0, 1, 2, 3, 4, 7]) {
      auto.yield()
      p.mp = 80
      realm.act(p.id, k, f.id)
      assert.ok(p.cds[k] > 0)
    }
    f.hp = 0
    auto.toggle(p)
    for (let j = 0; j < 110; j++) tick()
    assert.deepEqual([p.facingLock, p.dash, p.leap, p.charge, p.queued], [0, 0, 0, 0, false])
  })
test('blocked pursuit strafes and manual movement suspends steering', () => {
  const { auto, p, f } = arena('Assassin')
  p.z += 14
  let lateral = false
  for (let i = 0; i < 50; i++) {
    const m = still()
    auto.tick(0.025, p, [f], m, () => {})
    if (Math.abs(m.x) > 0.9) lateral = true
  }
  assert.ok(lateral)
  auto.tick(0.025, p, [f], { ...still(), x: 1 }, () => {})
  const m = still()
  auto.tick(1, p, [f], m, () => {})
  assert.equal(m.z, 0)
})
test('both daggers point forward, Shadow Step stops short and Flurry hits four times', () => {
  const model = knight('Assassin')
  model.animate(1, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1)
  for (const weapon of [model, model.offhand!]) {
    const forward = weapon.tip
      .getWorldPosition(new Vector3())
      .sub(weapon.guard.getWorldPosition(new Vector3()))
      .normalize()
    assert.ok(forward.z < -0.85)
  }
  disposeTree(model.root)
  const { p, f, auto, realm } = arena('Assassin')
  p.z += 9
  auto.tick(0.025, p, [f], still(), (k, id) => realm.act(p.id, k, id))
  assert.ok(p.cds[1] && distance(p, f) >= 2.4 && distance(p, f) <= 3.2)
  realm.act(p.id, 2, f.id)
  for (let i = 0; i < 20; i++) realm.step(0.025)
  assert.equal(realm.events.filter((e) => e.damageOnly && e.skill === 2).length, 4)
  const scene = new Scene(),
    fx = spells(scene)
  p.roar = 8
  for (const skill of [0, 1, 2, 3, 4, 7]) {
    fx.cast(p, { actor: p.id, skill, endpoint: f })
    fx.update(0.08, [p])
    assert.ok(scene.children[0].visible)
    fx.update(9, [p])
  }
  fx.dispose()
  disposeTree(scene, true)
})
test('24 illustrated combat cards have distinct vector artwork', () => {
  const icons = roles.flatMap((role) =>
    [0, 1, 2, 3, 4, 7].map((k) => {
      assert.ok(kit(role)[k].name)
      const svg = roleIcon(k, role)
      assert.match(svg, /viewBox="0 0 64 64"/)
      assert.match(svg, /radialGradient/)
      assert.doesNotMatch(svg, /<text|undefined/)
      assert.ok(svg.split('<path').length > 6)
      return svg.slice(svg.indexOf('<g stroke-linejoin'), svg.lastIndexOf('<path'))
    }),
  )
  assert.equal(new Set(icons).size, 24)
})
test('inline first paint precedes the module and manifest counts real bytes', () => {
  const html = readFileSync('index.html', 'utf8')
  assert.ok(html.indexOf('id="boot"') > 0 && html.indexOf('id="boot"') < html.indexOf('src="/src/main.ts"'))
  const files = Object.fromEntries(['index.html', 'src/main.ts'].map((p) => [p, readFileSync(p).length]))
  const sizes = manifest(files)
  assert.equal(sizes.count, 2)
  assert.equal(sizes.totalBytes, Buffer.byteLength(html) + files['src/main.ts'])
})
test('invalid motion cannot poison the next steering or cooldown tick', () => {
  const { realm, p } = arena('Assassin')
  realm.act(p.id, 4)
  realm.inputs.set(p.id, { ...still(), x: NaN, yaw: Infinity, face: NaN, pitch: Infinity })
  realm.step(0.025)
  realm.step(NaN)
  assert.ok([p.x, p.z, p.speed, p.yaw, p.cds[4], p.roar].every(Number.isFinite))
  assert.ok(p.cds[4] < kit('Assassin')[4].cd)
})
test('manual movement and jumping interrupt Roar and Charge without cancelling their cooldowns', () => {
  const { p, realm, f } = arena('Warrior')
  realm.act(p.id, 4)
  realm.act(p.id, 2, f.id)
  realm.inputs.set(p.id, { ...still(), manual: true, z: 1, lift: 1 })
  for (let i = 0; i < 5; i++) realm.step(0.025)
  assert.ok(p.roar > 0 && p.cds[2] > 0 && p.vy > 0 && p.speed > 0)
  assert.equal(p.charge, 0)
})
test('an Assassin can register, rejoin and retain class and mount data', async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const { registry } = await import('../server/characters.ts')
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE profiles(token TEXT PRIMARY KEY,data TEXT NOT NULL)')
    const characters = registry(db)
    const token = characters.create('Rogue123', 'Assassin')!
    assert.ok(token)
    const saved = characters.registered(token)!
    assert.equal(saved.role, 'Assassin')
    assert.equal(characters.create('rogue123', 'Mage'), undefined)
    const realm = new Realm()
    const p = realm.join('p', saved)
    assert.equal(p.role, 'Assassin')
    assert.deepEqual(p.mounts, [])
  } finally {
    db.close()
  }
})
