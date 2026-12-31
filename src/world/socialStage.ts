import * as T from 'three'
import { floorAt, type Point } from './land.ts'
import type { knight } from './models.ts'
import type { Pose } from '../socialPlay.ts'
import { disposeTree } from './mesh.ts'

export const ringRadius = 17
export function duelRing(scene: T.Scene) {
  const root = new T.Group()
  root.name = 'Friendly Duel'
  const gold = new T.MeshBasicMaterial({
    color: 0xffca56,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const border = new T.Mesh(
    new T.RingGeometry(ringRadius - 0.22, ringRadius, 160).rotateX(-Math.PI / 2),
    gold,
  )
  root.add(border)
  const pole = new T.CylinderGeometry(0.047, 0.067, 3.4, 6)
  const cloth = new T.Shape()
  cloth.moveTo(0, 0)
  cloth.lineTo(1.65, -0.34)
  cloth.lineTo(0, -0.97)
  cloth.closePath()
  const flag = new T.ShapeGeometry(cloth),
    silk = new T.MeshBasicMaterial({ color: 0xae2733, side: T.DoubleSide })
  const posts = Array.from({ length: 8 }, (_, i) => {
    const post = new T.Group(),
      staff = new T.Mesh(pole, gold),
      banner = new T.Mesh(flag, i % 2 ? gold : silk)
    staff.position.y = 1.7
    banner.position.y = 3.25
    post.add(staff, banner)
    const a = ((i + 0.5) * Math.PI) / 4
    post.position.set(Math.sin(a) * ringRadius, 0, Math.cos(a) * ringRadius)
    post.rotation.y = a
    root.add(post)
    return post
  })
  return {
    get active() {
      return !!root.parent
    },
    show(p?: Point) {
      if (!p) {
        root.removeFromParent()
        return
      }
      if (root.parent && root.position.x === p.x && root.position.z === p.z) return
      root.position.set(p.x, 0, p.z)
      const pos = border.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) pos.setY(i, floorAt(p.x + pos.getX(i), p.z + pos.getZ(i)) + 0.11)
      pos.needsUpdate = true
      border.geometry.computeBoundingSphere()
      for (const { position: v } of posts) v.y = floorAt(p.x + v.x, p.z + v.z)
      scene.add(root)
    },
    dispose() {
      root.removeFromParent()
      disposeTree(root)
    },
  }
}

export function gesture(m: ReturnType<typeof knight>, pose: Pose, now: number) {
  const t = Math.max(0, (now - pose.start) / 1000)
  m.blade.visible = false
  if (m.offhand) m.offhand.tip.parent!.visible = false
  const sit = pose.name === 'Sit',
    dance = pose.name === 'Dance',
    cheer = pose.name === 'Cheer'
  const u = T.MathUtils.smoothstep(Math.min(t, sit || dance ? 1 : 2.2 - t), 0, 0.24)
  const pulse = Math.sin(7 * t),
    body = m.hips.parent!
  if (sit) {
    body.position.y = -0.562 * u
    m.seatedHip.visible = true
  } else if (dance) {
    body.position.y += 0.11 * pulse * pulse * u
    m.torso.rotation.z = 0.24 * pulse * u
    m.hips.rotation.y = 0.26 * Math.cos(t * 7) * u
  } else if (cheer) body.position.y += 0.28 * Math.max(0, pulse) * u
  for (let j = 0; j < 2; j++) {
    const side = j ? 1 : -1
    const arm = m.arms[j]
    if (sit) {
      m.legs[j].rotation.x = 1.87 * u
      m.knees[j].rotation.x = -0.7 * u
      m.legs[j].rotation.z = 0.12 * side * u
    } else if (dance) m.legs[j].rotation.x = 0.32 * side * pulse * u
    const raise = cheer
      ? 2.58 + 0.19 * pulse
      : dance
        ? 1.35 + side * 0.86 * pulse
        : sit
          ? 0.22
          : j
            ? 2.57 + 0.38 * Math.sin(t * 12)
            : 0.15
    arm.rotation.set((sit ? 0.72 : dance ? 0.7 : 0.22) * u, 0, side * raise * u)
    m.elbows[j].rotation.x = (sit ? 0.3 : dance ? 0.9 : 0.12) * u
  }
}

// Lazily attached to the rider; the normal character teardown owns the meshes.
export function emoteOrnaments(root: T.Group, wave: T.Sprite) {
  const stars = new T.InstancedMesh(
    new T.OctahedronGeometry(0.055),
    new T.MeshBasicMaterial({ color: 0xffcf57 }),
    14,
  )
  stars.frustumCulled = false
  const at = new T.Object3D()
  root.add(stars, wave)
  return (p: Pose | undefined, now: number) => {
    stars.visible = p?.name === 'Cheer'
    wave.visible = p?.name === 'Wave'
    if (!p) return
    const age = (now - p.start) / 1000
    wave.position.set(0.84, 2.84 + 0.08 * Math.sin(age * 8), 0)
    if (!stars.visible) return
    for (let i = 0; i < stars.count; i++) {
      const u = (age * 1.2 + i * 0.257) % 1,
        a = i * 2.4
      at.position.set(Math.sin(a) * 1.05, 1.4 + u * 1.9, Math.cos(a) * 1.05)
      at.scale.set(0.85, 2, 0.85).multiplyScalar(Math.sin(u * Math.PI))
      at.updateMatrix()
      stars.setMatrixAt(i, at.matrix)
    }
    stars.instanceMatrix.needsUpdate = true
  }
}
