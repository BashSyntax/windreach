import { trained as starter } from './trained.ts'
import { Group, Scene, Vector3, Mesh, Points } from 'three'
import { windEffects } from '../src/world/wind.ts'
import { dragon } from '../src/world/models.ts'
import { disposeTree } from '../src/world/mesh.ts'

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { move, spawn, still, Realm } from '../src/game.ts'
import { Navigation } from '../src/interaction.ts'
import { FlightPose } from '../src/world/flight.ts'

for (const flying of [false, true]) {
  const mode = flying ? 'dragon' : 'hero'
  test(mode + ' turns toward the camera and retains facing through mouse and keyboard orbit', () => {
    const p = spawn('a', starter())
    p.flying = flying
    const m = { ...still(), z: -1, yaw: 0.62 }
    for (let i = 0; i < 40; i++) {
      const old = p.yaw
      move(p, m, 0.025)
      assert.ok(Math.abs(old - p.yaw) <= (flying ? 5.6 : 15) * 0.025 + 1e-6)
      assert.ok(Math.sin(p.yaw) * p.vx - Math.cos(p.yaw) * p.vz >= 0)
    }
    assert.ok(Math.cos(p.yaw - m.yaw) < -0.999 && p.z > 1)
    const last = p.yaw,
      nav = new Navigation()
    m.z = 0
    for (const orbit of [-1, 1]) {
      m.yaw += 1.8
      for (let i = 0; i < 40; i++) {
        nav.steer(m, p, 0.025, orbit)
        move(p, m, 0.025)
        assert.equal(p.yaw, last)
      }
    }
  })
  test(mode + ' arrives behind the start without turning back', () => {
    const p = spawn('a', starter()),
      nav = new Navigation()
    p.flying = flying
    const behind = p.z + 2
    nav.destination = { x: 0, z: behind }
    for (let i = 0; i < 160; i++) {
      const m = still()
      nav.steer(m, p, 0.025, 0)
      move(p, m, 0.025)
    }
    assert.equal(nav.destination, undefined)
    assert.ok(Math.abs(p.z - behind) < 0.4 && Math.cos(p.yaw) < -0.98)
  })
}
test('shortest turn through pi and normalized diagonals', () => {
  const p = spawn('p', starter())
  p.yaw = Math.PI - 0.1
  move(p, { ...still(), yaw: 0.1, z: -1 }, 0.025)
  assert.ok(p.yaw > Math.PI)
  for (let i = 0; i < 45; i++) move(p, { ...still(), x: 1, z: 1 }, 0.025)
  assert.ok(Math.cos(p.yaw - Math.PI / 4) > 0.999 && Math.abs(p.speed - 6.3) < 0.01)
})
test('selection only changes facing on combat input and leaves it after recovery', () => {
  const r = new Realm(),
    p = r.join('p', starter()),
    m = r.foes[0]
  Object.assign(m, { x: 2.55, z: p.z - 2.3, home: { x: 2.55, z: p.z - 2.3 } })
  r.inputs.get(p.id)!.yaw = 2
  r.step(0.025)
  assert.equal(p.yaw, 0)
  r.act('p', 1, m.id)
  const facing = p.yaw
  assert.ok(facing > 0.5)
  for (let i = 0; i < 40; i++) r.step(0.025)
  assert.equal(p.yaw, facing)
})
test('climb, burst, surge, power dive and recovery blend without phase jumps', () => {
  const pose = new FlightPose()
  let bursts = 0,
    beats = 0,
    maxThrust = 0
  function fly(vy: number, boosting: boolean, frames = 120) {
    for (let i = 0; i < frames; i++) {
      const phase = pose.phase
      pose.update({ vy, boosting, flying: true, speed: 25 }, 1 / 60)
      assert.ok(pose.phase > phase && pose.phase - phase < 0.11)
      if (pose.burst) bursts++
      if (pose.downbeat) beats++
      maxThrust = Math.max(maxThrust, pose.thrust)
    }
  }
  fly(12, false)
  assert.ok(pose.pitch > 0.31 && pose.amplitude > 1.3 && beats > 0)
  fly(22, true)
  assert.ok(pose.pitch > 0.31 && pose.fold < 0.5 && maxThrust > 0.95)
  fly(0, true)
  assert.ok(pose.fold > 0.5 && pose.boost > 0.95)
  fly(-26, true)
  assert.ok(pose.pitch < -0.5 && pose.fold > 0.85 && pose.amplitude < 0.15)
  assert.equal(bursts, 1)
  fly(0, false)
  assert.ok(pose.fold < 0.02 && Math.abs(pose.pitch) < 0.01)
  fly(0, true, 15)
  assert.equal(bursts, 2)
})

test('repeated launches reuse and dispose the wind geometry and materials', () => {
  const scene = new Scene(),
    root = new Group(),
    model = dragon(),
    pose = new FlightPose()
  const update = windEffects(scene)
  root.add(model.root)
  const handles = new Set(
    scene.children.flatMap((o) => {
      assert.ok(o instanceof Mesh || o instanceof Points)
      return [o.geometry, o.material]
    }),
  )
  let released = 0
  for (const handle of handles) {
    handle.addEventListener('dispose', () => released++)
  }
  const tip = new Vector3()
  let launches = 0,
    washes = 0
  for (let i = 0; i < 1200; i++) {
    const vy = i % 180 < 90 ? 18 : -24
    pose.update({ flying: true, boosting: i % 60 < 30, vy, speed: 30 }, 1 / 60)
    model.animate(i / 60, pose.boost, 0, pose)
    update(root, model.tipsWorld, pose, 1 / 60, false)
    if (pose.burst) {
      launches++
      assert.ok(scene.children[0].visible && scene.children[3].visible)
    }
    if (scene.children[1].visible) washes++
    assert.ok(Number.isFinite(model.tipsWorld[0].getWorldPosition(tip).length()))
  }
  assert.equal(launches, 20)
  assert.ok(washes > 0)
  assert.equal(scene.children.length, 4)
  disposeTree(scene, true)
  disposeTree(root)
  assert.equal(released, handles.size)
})
