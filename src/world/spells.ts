import { trailColor } from './weapon.ts'
import * as T from 'three'
import { feathered } from './archery.ts'
import { Batch } from './mesh.ts'
import { bowLoose, rangedImpact } from '../classes.ts'
import { radiusFactor } from '../talents.ts'
import type { Effect, Foe, Hero } from '../game.ts'
import { clamp } from './land.ts'

// A bounded instance buffer shares one additive draw for bolts, runes and trails.
export function spells(scene: T.Scene) {
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
    1024,
  )
  mesh.frustumCulled = false
  scene.add(mesh)
  const shape = new Batch()
  feathered(shape)
  const arrows = new T.InstancedMesh(
    shape.mesh().geometry,
    new T.MeshBasicMaterial({ vertexColors: true }),
    64,
  )
  arrows.frustumCulled = false
  arrows.name = 'Wind arrows'
  arrows.count = 0
  scene.add(arrows)
  const flight = new T.Vector3(),
    forward = new T.Vector3(0, 0, -1),
    offset = new T.Vector3()
  const orientation = new T.Quaternion()
  const slots = Array.from({ length: 32 }, () => ({
    age: 100,
    plus: 0,
    skill: 0,
    stage: 0,
    empowered: false,
    split: false,
    area: 1,
    rogue: false,
    chain: false,
    actor: '',
    yaw: 0,
    archer: false,
    rest: undefined as T.Object3D | undefined,
    launchAge: -1,
    start: new T.Vector3(),
    end: new T.Vector3(),
  }))
  const dummy = new T.Object3D(),
    color = new T.Color(),
    at = new T.Vector3(),
    from = new T.Vector3()
  let cursor = 0
  function cast(p: Hero, e: Effect, tip?: T.Object3D, target?: { x: number; y: number; z: number }) {
    from.set(p.x, p.y + 1.54, p.z)
    if (p.role === 'Archer' && !tip && e.skill !== 4) return
    if (tip && !e.chain) tip.getWorldPosition(from)
    for (const end of e.chain ?? [e.endpoint ?? p]) {
      const s = slots[cursor++ % slots.length]
      s.age = 0
      s.skill = e.skill
      s.plus = p.growth.gear.find((g) => g.slot === 0 && g.worn)?.plus ?? 0
      s.stage = e.stage ?? 1
      s.empowered = e.talent === 'deadeye'
      s.split = e.talent === 'split'
      s.area = radiusFactor(p)
      s.archer = p.role === 'Archer'
      s.rest = s.archer ? tip : undefined
      s.launchAge = -1
      s.rogue = p.role === 'Assassin'
      s.chain = !!e.chain
      s.actor = p.id
      s.yaw = p.yaw
      s.start.copy(from)
      if (e.origin) s.start.set(e.origin.x, p.y + 1, e.origin.z)
      s.end.set(end.x, (target?.y ?? p.y) + 1, end.z)
      if (s.split && target) s.end.set(target.x, target.y + 1, target.z)
      from.copy(s.end)
    }
  }
  function cube(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    if (mesh.count >= 1024) return
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, yaw, 0)
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count, dummy.matrix)
    mesh.setColorAt(mesh.count++, color)
  }
  function update(dt: number, heroes: Hero[], budget = 1, foes: Foe[] = []) {
    mesh.count = 0
    arrows.count = 0
    // Persistent wards are driven by replicated buff state, independent of the cast ring buffer.
    for (const hero of heroes) {
      const shield = hero.role === 'Warrior' && hero.ward > 0 && !!hero.talentRun?.shield
      if (!shield && (hero.role !== 'Mage' || hero.roar <= 0)) continue
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + hero.roar * 0.55
        for (let j = 0; j < 4; j++) {
          const r = [1.28, 1.49, 1.25, 0.72][j]
          color
            .setHex(shield ? (j % 2 ? 0xffc442 : 0xffed94) : j % 2 ? 0x583cf4 : 0x13ceff)
            .multiplyScalar(0.7)
          cube(
            hero.x + r * Math.sin(a),
            hero.y + 0.16 + j * 0.74,
            hero.z + r * Math.cos(a),
            1.16 * r,
            0.055,
            0.055,
            a,
          )
          color.multiplyScalar(0.13)
          cube(
            hero.x + r * Math.sin(a),
            hero.y + 0.51 + j * 0.74,
            hero.z + r * Math.cos(a),
            1.16 * r,
            0.7,
            0.035,
            a,
          )
        }
        color.setHex(shield ? 0xffec86 : 0x68faff)
        cube(hero.x + 1.49 * Math.sin(a), hero.y + 1.23, hero.z + 1.49 * Math.cos(a), 0.06, 0.31, 0.06, a)
      }
    }
    for (const m of foes) {
      if (!m.chill || !m.hp) continue
      for (let j = 0; j < 12; j++) {
        const angle = (j * Math.PI) / 6 + m.chill.left * 0.75
        const h = j % 2 ? 0.34 : 0.7
        color.setHex(j % 2 ? 0x409fff : 0x7cffff).multiplyScalar(Math.min(1, m.chill.left * 3))
        cube(m.x + Math.sin(angle), m.y + h / 2, m.z + Math.cos(angle), 0.12, h, 0.12, angle)
      }
    }
    for (const s of slots) {
      const { skill: k, start: a, end: b, archer } = s,
        t = (s.age += dt)
      if (t > (k === 4 ? (s.rogue ? 8 : 2) : 1.16)) continue
      if (s.rogue) {
        const h = heroes.find((h) => h.id === s.actor)
        if (!h || (k === 4 && !h.roar)) continue
        const x = h.x,
          z = h.z,
          y = h.y + 1
        if (k === 3) {
          for (let blade = -2; blade <= 2; blade++)
            for (let j = 0; j < 8; j++) {
              const angle = s.yaw + blade * 0.4,
                d = t * 38 - j * 0.28
              if (d < 0 || d > 11) continue
              color.setHex(j === 0 ? 0xffddfe : j < 4 ? 0xff1352 : 0x902dff).multiplyScalar(2)
              cube(
                a.x + Math.sin(angle) * d,
                y,
                a.z - Math.cos(angle) * d,
                0.15 - j * 0.015,
                0.1,
                j === 0 ? 0.9 : 0.34,
                -angle,
              )
            }
        } else if (k === 4 || k === 1) {
          for (let j = 0; j < 48; j++) {
            const angle = j * 2.4 + t * 4,
              life = k === 4 ? (j / 48 + t) % 1 : t * 1.7
            if (life >= 1) continue
            const r = 0.81 + life * 0.67,
              w = (1 - life) * (k === 4 ? 0.16 : 0.42)
            color.setHex(j % 3 ? 0x632590 : 0xba35ef)
            cube(
              (k === 4 ? x : a.x) + Math.sin(angle) * r,
              y - 1 + life * 2,
              (k === 4 ? z : a.z) + Math.cos(angle) * r,
              w,
              w * 1.6,
              w,
              angle,
            )
          }
          if (k === 4) {
            for (let j = 0; j < 24; j++) {
              const a = t + (j * Math.PI) / 12
              color.setHex(j % 4 ? 0x5c2393 : 0xff1367)
              cube(
                x + Math.sin(a) * 1.32,
                y - 0.89,
                z + Math.cos(a) * 1.32,
                0.25,
                j % 4 ? 0.06 : 0.25,
                0.14,
                a,
              )
            }
            continue
          }
        }
        if (k === 3) continue
        const count = k === 7 ? 6 : k === 2 ? 4 : 1
        for (let n = 0; n < count; n++) {
          const u = (t - n * (k === 7 ? 0.115 : 0.095)) / 0.32
          if (u < 0 || u > 1) continue
          const final = k === 7 && n === 5
          for (let j = 0; j < 32; j++) {
            const f = j / 31,
              angle = f * Math.PI * 2
            color.setHex(j % 2 ? 0xcc35ff : 0xff164e).multiplyScalar(2 * (1 - u))
            if (final)
              cube(
                b.x + Math.sin(angle) * u * 5.4,
                b.y - 0.87,
                b.z + Math.cos(angle) * u * 5.4,
                0.63,
                0.16,
                0.19,
                angle,
              )
            if (final) {
              const theta = (f - 0.5) * 4.7
              color.setHex(0xff1341).multiplyScalar(3 * (1 - u))
              cube(
                b.x + Math.cos(theta + u * 3) * 3.7,
                b.y + f,
                b.z + Math.sin(theta + u * 3) * 3.7,
                0.25,
                0.6 * Math.sin(f * Math.PI),
                0.64,
                -theta - u * 3,
              )
            }
            const dir = s.yaw + n * 2.4,
              r = final ? 4 : k === 7 ? 2.4 : 1.33
            const dx = (f * 2 - 1) * r,
              dz = Math.sin(f * Math.PI) * 0.62
            for (const side of [-1, 1])
              cube(
                b.x + dx * Math.cos(dir) + dz * Math.sin(dir),
                b.y + (final ? dz * 2 : dx * side * 0.73),
                b.z + dx * Math.sin(dir) - dz * Math.cos(dir),
                0.17,
                0.12 * (1 - u),
                0.17,
                dir,
              )
          }
        }
        continue
      }
      color
        .setHex(
          (archer
            ? [0x51ffca, 0x88ff86, 0x82fcff, 0x64eea8, 0xffc552, 0, 0, 0xffa622]
            : [0xb881ff, 0xff5519, 0x65cdff, 0xcb76ff, 0x74dcff, 0, 0, 0xffb538])[k],
        )
        .multiplyScalar(1.7)
      const delay = s.split ? 0.16 : rangedImpact(k, s.stage, archer)
      const yaw = Math.atan2(b.x - a.x, b.z - a.z)
      if (!archer) {
        if (k === 4) continue
        if (k === 3 && !s.chain && t < 0.32) {
          for (let j = 0; j < 30; j++) {
            color.setHex(j % 3 ? 0xa857ff : 0xeefaff).multiplyScalar(2)
            cube(
              b.x + Math.sin(j * 1.73 + t * 27) * 0.31,
              b.y + j * 0.48,
              b.z + Math.cos(j) * 0.17,
              0.23,
              0.69,
              0.23,
            )
          }
        }
        if (k === 7 && t < delay) {
          color.setHex(0xae43ff)
          for (let j = 0; j < 12; j++) {
            const angle = (j * Math.PI) / 6 - t
            cube(
              b.x + 4.45 * Math.sin(angle),
              b.y - 0.84,
              b.z + 4.45 * Math.cos(angle),
              5.14,
              0.08,
              0.13,
              angle,
            )
          }
        }
        const life = (t - delay) / 0.44
        if (life >= 0 && life < 1 && k !== 4) {
          for (let j = 0; j < Math.round(24 * budget); j++) {
            const a = j * 2.4,
              r = life * s.area * (k === 1 ? 5 : k === 2 ? 7 : k === 7 ? 8 : 2)
            color
              .setHex(
                k === 1
                  ? j % 2
                    ? 0xff4711
                    : 0xffb32c
                  : k === 2
                    ? 0x69deff
                    : k === 7
                      ? 0xffb047
                      : j % 2
                        ? 0x884fff
                        : 0x79faff,
              )
              .multiplyScalar(1.7 * (1 - life))
            cube(
              b.x + r * Math.sin(a),
              b.y - 0.6 + Math.sin(life * Math.PI) * (0.4 + (j % 4) * 0.55),
              b.z + r * Math.cos(a),
              0.12,
              k === 2 ? 0.48 : 0.18,
              0.12,
              a,
            )
          }
        }
      }
      if (
        k === 1 ||
        k === 7 ||
        k === 4 ||
        (k === 2 && !archer) ||
        (s.stage === 3 && !archer && t >= delay)
      ) {
        const radius = k === 7 ? (archer ? 4 : 8) : k === 2 ? 7 : k === 4 ? 1.2 : k === 0 ? 4 : 5
        const r = radius * s.area * (t < delay ? 0.87 : clamp((t - delay) * 4))
        for (let i = 0; i < 48; i++) {
          const angle = (i * Math.PI) / 24 + t
          const h =
            k === 2 ? (1.6 + 0.77 * Math.sin(i * 3.43)) * Math.sin(t * 3) ** 2 : k === 4 ? 0.14 : 0.06
          cube(
            b.x + r * Math.sin(angle),
            b.y - 0.88 + h * 0.5 + (k === 4 ? t * 0.7 : 0),
            b.z + r * Math.cos(angle),
            r * 0.11,
            h,
            0.08,
            angle,
          )
          if (!archer && k === 7 && t > delay)
            cube(
              b.x + r * 0.68 * Math.sin(angle),
              b.y - 0.8 + Math.sin((t - delay) * 7) * 2,
              b.z + r * 0.68 * Math.cos(angle),
              0.5,
              0.16,
              0.18,
              angle,
            )
        }
      }
      if (!archer && k === 7 && t > delay) {
        const pulse = clamp((t - delay) * 3.6)
        for (let arc = 1; arc < 6; arc++) {
          const phi = (arc * Math.PI) / 12,
            r = Math.cos(phi) * pulse * 8 * s.area
          for (let j = 0; j < 24; j++) {
            const angle = (j * Math.PI) / 12 + t * 2
            cube(
              b.x + r * Math.sin(angle),
              b.y - 0.85 + Math.sin(phi) * pulse * 6,
              b.z + r * Math.cos(angle),
              r * 0.21,
              0.13 * (1 - pulse),
              0.15,
              angle,
            )
          }
        }
      }
      if (k === 4 || (!archer && k === 2)) continue
      if (!archer && k === 3) {
        if (s.chain && t < 0.33)
          for (let j = 0; j <= 48; j++) {
            at.lerpVectors(a, b, j / 48)
            color.setHex(j % 3 ? 0xb462ff : 0xffffff).multiplyScalar(2)
            cube(at.x, at.y + Math.sin(j * 3 + t * 24) * 0.31, at.z, 0.16, 0.33, 0.58, yaw)
          }
        continue
      }
      if (archer) {
        const loose = s.split ? 0 : bowLoose(k, s.stage)
        if (t < loose) continue
        // Read the grip only after the current frame's rider pose has been solved.
        if (s.rest) {
          s.rest.getWorldPosition(a)
          s.rest = undefined
          s.launchAge = t
        }
        const power = k === 0 && s.stage === 3
        const elapsed = t - s.launchAge,
          duration = Math.max(0.025, delay - s.launchAge)
        const segment = (a.distanceTo(b) * 0.007) / duration
        flight.subVectors(b, a).normalize()
        orientation.setFromUnitVectors(forward, flight)
        if (power && elapsed < 0.2)
          for (let i = 0; i < 24; i++) {
            const r = 0.25 + elapsed * 3,
              phi = (i * Math.PI) / 12
            offset
              .set(Math.cos(phi) * r, Math.sin(phi) * r, -0.2 - elapsed)
              .applyQuaternion(orientation)
              .add(a)
            color.setHex(i % 2 ? 0x73efff : 0xffda74).multiplyScalar(2 - elapsed * 9)
            cube(offset.x, offset.y, offset.z, 0.073, 0.073, 0.073)
          }
        const count = k === 1 ? 21 : k === 7 ? 5 : k === 0 && s.stage === 2 ? 2 : 1
        for (let i = 0; i < count; i++) {
          const time = elapsed - i * (k === 1 ? 0.016 : 0.12)
          if (time < 0 || time > duration + 0.065) continue
          if (k === 1 && i) {
            flight.set(0, -1, 0)
            orientation.setFromUnitVectors(forward, flight)
          }
          for (let j = 0; j < 8; j++) {
            const u = (time - j * 0.007) / duration
            if (u < 0 || u > 1) continue
            at.lerpVectors(a, b, u)
            if (s.split) {
              const drift = Math.sin(Math.PI * u) * 1.2
              at.x += drift * Math.cos(s.yaw)
              at.z += drift * Math.sin(s.yaw)
            }
            if (k === 1 && i)
              at.set(b.x + Math.sin(i * 3.7) * 3.3, b.y + (1 - u) * 11, b.z + Math.cos(i * 2.4) * 3.4)
            if (j === 0 && arrows.count < 64) {
              dummy.position.copy(at)
              dummy.quaternion.copy(orientation)
              dummy.scale.setScalar(power ? 0.103 : 0.081)
              dummy.updateMatrix()
              arrows.setMatrixAt(arrows.count++, dummy.matrix)
            }
            const size = (power ? 0.115 : s.stage === 2 ? 0.084 : 0.058) * (1 - j / 9)
            color
              .setHex(
                s.plus >= 5
                  ? trailColor(s.plus, j)
                  : s.empowered
                    ? j % 2
                      ? 0xffb322
                      : 0xffed83
                    : s.split
                      ? 0x44ffad
                      : power && j % 2
                        ? 0xffbd42
                        : 0x6fffff,
              )
              .multiplyScalar(1.9 - j * 0.18)
            if (mesh.count < 1024) {
              dummy.position.copy(at)
              dummy.quaternion.copy(orientation)
              dummy.scale.set(
                size,
                size,
                Math.max(size, Math.min(1.32, k === 1 && i ? (11 * 0.007) / duration : segment)),
              )
              dummy.updateMatrix()
              mesh.setMatrixAt(mesh.count, dummy.matrix)
              mesh.setColorAt(mesh.count++, color)
            }
          }
        }
        continue
      }
      const n = k === 0 && s.stage === 2 ? 2 : 1
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 8; j++) {
          const u = (t - i * (n > 5 ? 0.016 : 0.12) - j * 0.011) / delay
          if (u < 0 || u > 1) continue
          at.lerpVectors(a, b, u)
          if (k === 7) at.set(b.x, b.y + 16 * (1 - u * u), b.z)
          if (k === 1) at.y += Math.sin(u * Math.PI) * 3
          {
            if (k === 0) at.y += Math.sin(Math.PI * u) * 1.35
            if (n === 2) {
              const angle = u * Math.PI * 4 + i * Math.PI,
                r = 0.5 * Math.sin(Math.PI * u)
              at.x += Math.cos(yaw) * Math.sin(angle) * r
              at.z -= Math.sin(yaw) * Math.sin(angle) * r
              at.y += Math.cos(angle) * r
            }
            color
              .setHex(
                s.plus >= 5
                  ? trailColor(s.plus, j)
                  : j === 0
                    ? 0xe6feff
                    : k === 1
                      ? j < 4
                        ? 0xff9621
                        : 0xf52d09
                      : k === 7
                        ? j < 4
                          ? 0xffb129
                          : 0xa535ff
                        : i || j > 4
                          ? 0x3722ca
                          : 0x008bff,
              )
              .multiplyScalar(j === 0 ? 1.8 : 0.8)
          }
          const size = (1 - j / 9) * (k === 7 ? 1.75 : k === 1 ? 0.82 : s.stage === 3 ? 0.88 : 0.49)
          cube(at.x, at.y, at.z, size, size, j > 0 ? Math.max(size, 0.91) : size, yaw)
        }
    }
    arrows.visible = !!arrows.count
    if (arrows.visible) arrows.instanceMatrix.needsUpdate = true
    mesh.visible = !!mesh.count
    if (mesh.visible) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
  }
  return {
    cast,
    update,
    arrows,
    dispose() {
      mesh.dispose()
      arrows.geometry.dispose()
      arrows.material.dispose()
      arrows.dispose()
    },
  }
}
