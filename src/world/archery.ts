import * as T from 'three'
import { bowCycle } from '../classes.ts'
import { Batch, bone, part } from './mesh.ts'

const down = new T.Vector3(0, -1, 0),
  up = new T.Vector3(0, 1, 0)
const ease = (x: number) => T.MathUtils.smoothstep(x, 0, 1)
// Local -Z is forward, tail at the origin. Reuse the same fletching in flight.
export function feathered(b: Batch) {
  b.box(0, 0, -5.1, 0.32, 0.32, 10.2, 0xffdc9c)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      b.box(s * (0.62 - i * 0.17), 0, -0.37 - i * 0.59, 0.49, 0.32, 0.87, i === 1 ? 0xffce45 : 0x8dfff9)
    b.box(0, s * 0.38, -1, 0.3, 0.53, 1.7, 0xeafffe)
  }
  for (let i = 0; i < 3; i++) b.box(0, 0, -9.85 - i * 0.56, 1.46 - i * 0.48, 0.59, 0.76, 0x98ffff, 2)
}
export function bowRig(blade: T.Mesh, torso: T.Group, arms: T.Mesh[], fore: T.Mesh[]) {
  const rest = part(blade, 0, 1.1, -0.85)
  rest.name = 'Arrow rest'
  const shaft = bone(blade, feathered)
  shaft.scale.z = 1.24
  shaft.name = 'Nocked arrow'
  const glint = bone(
    shaft,
    (b) => {
      b.box(0, 0, 0, 2.7, 0.41, 0.42, 0xffed74, 4)
      b.box(0, 0, 0, 0.41, 2.7, 0.42, 0x81ffff, 4)
    },
    0,
    0,
    -10.6,
  )
  const tips = [-1, 1].map(() => part(blade))
  const string = [-1, 1].map(() => bone(blade, (b) => b.box(0, 0, 0, 0.238, 1, 0.238, 0xffedc6, 2.6)))
  const nock = part(blade),
    palm = part(fore[1], 0, -5.1, 0)
  const axis = new T.Vector3(),
    bend = new T.Vector3(),
    joint = new T.Vector3(),
    target = new T.Vector3()
  const invert = new T.Quaternion(),
    cant = new T.Quaternion(),
    local = new T.Quaternion()
  const facing = new T.Vector3(0, 0, 1)
  let current: T.BufferGeometry | undefined,
    original = new Float32Array(),
    last = -1
  const state = { rest, shaft, tips, string, nock, palm, glint, nockOffset: 0, phase: 1, animate }
  // Two equal-length links, solved in torso space. Both elbows stay on their
  // shoulder pivots and the nocking point comes from the actual right palm.
  function solve(i: number, x: number, y: number, z: number) {
    const arm = arms[i],
      elbow = fore[i]
    target.set(x, y, z).applyQuaternion(invert)
    axis.subVectors(target, arm.position)
    const d = Math.min(axis.length(), 10.199)
    axis.normalize()
    bend.set(i ? 1 : -1, i ? 0.18 : -0.54, i ? 1 : 0.15)
    bend.addScaledVector(axis, -bend.dot(axis)).normalize()
    joint
      .copy(axis)
      .multiplyScalar(0.5 * d)
      .addScaledVector(bend, Math.sqrt(5.1 ** 2 - 0.25 * d * d))
    arm.quaternion.setFromUnitVectors(down, joint.normalize())
    axis.multiplyScalar(d).addScaledVector(joint, -5.1).normalize()
    elbow.position.y = -5.1
    elbow.quaternion.setFromUnitVectors(down, axis).premultiply(local.copy(arm.quaternion).invert())
  }
  function animate(
    t: number,
    age: number,
    k: number,
    stage: number,
    tier: number,
    walk: number,
    mounted: boolean,
  ) {
    const length = bowCycle(k, stage)
    const u = (state.phase = mounted || (k >= 4 && k !== 7) ? 1 : Math.min(1, Math.max(0, age / length)))
    const loose = u >= 0.62
    const reach = ease(u / 0.2) * (1 - ease((u - 0.73) / 0.27))
    const tension = ease((u - 0.2) / (stage === 3 ? 0.2 : 0.36)) * (1 - ease((u - 0.66) / 0.34))
    const kick = loose ? Math.sin(ease((u - 0.62) / 0.32) * Math.PI) : 0
    const flex = loose ? 0 : tension
    const lift = Math.sin(Math.PI * ease(u / 0.2))
    const anchor = stage === 3 ? 1.05 : stage === 2 ? 0.89 : 0.96
    if (!mounted) {
      torso.rotation.y = -0.12 - 0.63 * reach
      invert.copy(torso.quaternion).invert()
      const x = -11.8 + 12.78 * reach
      const y = 17.39 + 2.73 * reach + kick * 0.39 + walk * 0.64 * (1 - reach)
      const z = -6.4 - 0.61 * reach - 5.18 * tension + kick * 0.58
      solve(0, x, y, z)
      solve(
        1,
        7 - 6.02 * reach + lift * 1.42 + kick * 3.52 + 3.1 * tension,
        11.9 + reach * 9.33 + 0.9 * tension + lift * 8.5 + 1.1 * kick,
        -1.8 - 2.92 * reach + 1.54 * tension + lift * 10 + kick * 6.23 + (anchor - 1) * reach * 3,
      )
      cant.setFromAxisAngle(
        facing,
        0.36 * (1 - reach) + (stage === 2 ? 0.314 : stage === 3 ? -0.09 : 0.035) * reach,
      )
      local.copy(torso.quaternion).multiply(arms[0].quaternion).multiply(fore[0].quaternion).invert()
      blade.quaternion.copy(local).multiply(cant)
      blade.rotateX((1 - reach) * -0.36 + 0.09 * kick)
      blade.rotateY(1.28 * (1 - reach))
    }
    const span = 11 + tier * 1.65,
      z0 = tier ? 2.7 : 3.25
    const recoil = loose
      ? 0.26 * Math.sin((u - 0.62) * 74) * Math.exp(-(u - 0.62) * 14) * (1 - ease((u - 0.85) / 0.15))
      : 0
    // Bend only the limbs, never the riser. The aura shares this vertex buffer.
    const geometry = blade.geometry
    if (geometry !== current) {
      current = geometry
      original = new Float32Array(geometry.attributes.position.array)
      last = -1
    }
    if (last !== flex) {
      const pos = geometry.attributes.position
      for (let j = 0; j < pos.count; j++) {
        const y = original[j * 3 + 1],
          f = Math.min(1, Math.max(0, (Math.abs(y) - 3) / (span - 3))) ** 2 * flex
        pos.setY(j, y - Math.sign(y) * f * 0.67)
        pos.setZ(j, original[j * 3 + 2] + f * 1.16)
      }
      pos.needsUpdate = true
      last = flex
    }
    const tipZ = z0 + flex * 1.16
    nock.position.set(0, 1.1, tipZ + recoil)
    shaft.visible = u >= 0.085 && !loose
    if (shaft.visible) {
      palm.getWorldPosition(target)
      blade.worldToLocal(target)
      if (u < 0.2) {
        // Carry the arrow from the quiver to the relaxed string.
        const pickup = ease((u - 0.085) / 0.115)
        shaft.position.lerpVectors(target, nock.position, pickup)
        target
          .subVectors(rest.position, shaft.position)
          .normalize()
          .lerp(down, 1 - pickup)
          .normalize()
      } else {
        nock.position.lerp(target, ease((u - 0.2) / 0.075))
        shaft.position.copy(nock.position)
        target.subVectors(rest.position, nock.position).normalize()
      }
      shaft.quaternion.setFromUnitVectors(axis.set(0, 0, -1), target)
      glint.visible = stage === 3 && u >= 0.38
      glint.rotation.z = t * 9
      glint.scale.setScalar(0.25 + flex * 0.81)
    }
    state.nockOffset = shaft.visible ? Math.max(0, nock.position.z - tipZ) : 0
    for (let i = 0; i < 2; i++) {
      const a = tips[i].position.set(0, (i ? 1 : -1) * (span - flex * 0.67), tipZ)
      const segment = string[i]
      segment.position.lerpVectors(a, nock.position, 0.5)
      axis.subVectors(a, nock.position)
      segment.scale.y = axis.length()
      segment.quaternion.setFromUnitVectors(up, axis.normalize())
    }
    return reach
  }
  shaft.visible = false
  return state
}
