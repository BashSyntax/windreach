import { trained as starter } from './trained.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Assist } from '../src/assist.ts'
import { Realm, still } from '../src/game.ts'
import { creature } from '../src/world/creature.ts'
import { realmURL } from '../src/endpoint.ts'
import { lanOrigin } from '../server/lan.ts'
import config from '../vite.config.ts'

test('all creature rigs animate locomotion, anticipation, strike, recoil and delayed death', () => {
  const realm = new Realm()
  for (let level = 1; level <= 7; level++) {
    const m = realm.foes.find((f) => f.level === level)!
    const rig = creature(level)
    const pose = (dt = 0.1, d = 0) => rig.update(m, dt, d).state
    assert.equal(pose(), 'idle')
    assert.equal(pose(0.1, 0.3), 'walk')
    m.warning = 0.15
    assert.equal(pose(), 'windup')
    const before = rig.mesh.skeleton.bones[0].position.z
    m.warning = 0
    m.strike = 0.36
    assert.equal(pose(), 'strike')
    assert.ok(rig.mesh.skeleton.bones[0].position.z < before)
    m.strike = 0.2
    assert.equal(pose(), 'recover')
    m.strike = 0
    m.hp--
    assert.equal(pose(), 'hurt')
    m.hp = 0
    assert.equal(pose(), 'death')
    pose(0.5)
    assert.ok(rig.mesh.material.opacity > 0 && rig.mesh.material.opacity < 1)
    pose(0.31)
    assert.equal(rig.mesh.material.opacity, 0)
    m.hp = m.max
    assert.equal(pose(), 'idle')
    assert.equal(rig.mesh.material.opacity, 1)
    rig.dispose()
  }
})
for (let level = 1; level <= 6; level++)
  test('level ' + level + ' melee and charge starts allow retaliation before kill', () => {
    for (const gap of [2, 9]) {
      const realm = new Realm(),
        auto = new Assist()
      const player = realm.join('test', { ...starter(), level, blade: level < 3 ? 1 : level < 5 ? 2 : 4 })
      const m = realm.foes.find((f) => f.level === level)!
      realm.foes = [m]
      Object.assign(player, { x: m.x, y: m.y, z: m.z + gap })
      auto.toggle(player)
      const hits: number[] = []
      while (m.hp && realm.time < 10) {
        const input = still()
        auto.tick(0.025, player, [m], input, (k, id) => realm.act(player.id, k, id))
        realm.inputs.set(player.id, input)
        realm.step(0.025)
        if (realm.events.some((e) => e.actor === m.id && e.target === player.id && e.amount)) {
          assert.ok(m.strike)
          hits.push(realm.time)
        }
        realm.events.length = 0
      }
      assert.ok(realm.time >= 5 && realm.time <= 8, 'seconds ' + realm.time)
      assert.ok(hits.length >= 2)
      assert.ok(hits[1] - hits[0] > 1.8 && hits[1] - hits[0] < 2.4)
      assert.ok(!m.hp && m.wait && player.hp > 0)
    }
  })
test('LAN hosts share the page port, reject public origins and support TLS', () => {
  assert.equal(config.server?.host, '0.0.0.0')
  assert.equal(config.preview?.host, '0.0.0.0')
  for (const host of [
    '192.168.1.50:5174',
    '10.23.141.123:5174',
    '172.16.0.12',
    '172.31.255.254',
    'localhost:4173',
  ]) {
    assert.ok(lanOrigin.test('http://' + host))
    assert.equal(realmURL({ protocol: 'http:', host }), 'ws://' + host + '/realm')
    assert.equal(realmURL({ protocol: 'https:', host }), 'wss://' + host + '/realm')
  }
  for (const host of ['172.32.0.1', '192.168.1.1.example.com', '10.1.2.3.evil', 'example.com'])
    assert.ok(!lanOrigin.test('https://' + host))
})
test('basic hits do not cancel a wind-up and poise resists chained control', () => {
  const realm = new Realm()
  const hero = realm.join('tank', starter())
  const wolf = realm.foes.find((f) => f.level === 3)!
  Object.assign(hero, { x: wolf.x, z: wolf.z + 2, y: wolf.y })
  for (let i = 0; i < 21; i++) realm.step(0.025)
  assert.ok(wolf.warning)
  realm.hit(hero, wolf, 0, 3)
  assert.ok(wolf.warning)
  for (let i = 0; i < 19; i++) realm.step(0.025)
  assert.ok(hero.hp < 120)
  realm.hit(hero, wolf, 2)
  assert.equal(wolf.stun, 0.9)
  for (let i = 0; i < 40; i++) realm.step(0.025)
  realm.hit(hero, wolf, 3)
  assert.equal(wolf.stun, 0)
  assert.ok(wolf.poise)
})
