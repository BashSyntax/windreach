import * as T from 'three'
import type { knight } from '../world/models.ts'
import type { Role } from '../classes.ts'
import { bowCycle } from '../classes.ts'

// Reuse the rig's own keyframes, including the ragdoll-free grip and the real bowstring.
const signature = {
  Warrior: { skill: 3, stage: 3, seconds: 0.91, color: 0xffcc70 },
  Assassin: { skill: 2, stage: 1, seconds: 0.46, color: 0xbb8aff },
  Archer: { skill: 0, stage: 3, seconds: bowCycle(0, 3), color: 0x98ffdc },
  Mage: { skill: 0, stage: 1, seconds: 0.45, color: 0x7fdaff },
}

function ribbon(scene: T.Scene) {
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
  })
  const geometry = new T.BufferGeometry()
  const samples = 9
  const points = new T.BufferAttribute(new Float32Array(6 * samples), 3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', points)
  const colors: number[] = [],
    index: number[] = []
  for (let i = 0; i < samples; i++) {
    const k = 1 - i / (samples - 1),
      j = i * 2
    colors.push(k, k, k, k * 0.06, k * 0.06, k * 0.06)
    if (i) index.push(j - 2, j - 1, j, j, j - 1, j + 1)
  }
  geometry.setIndex(index)
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  scene.add(mesh)
  const end = new T.Vector3(),
    base = new T.Vector3()
  let last = 0
  return (t: number, opacity: number, color: number, edge?: { guard: T.Object3D; tip: T.Object3D }) => {
    mesh.visible = !!edge && opacity > 0.01
    if (!mesh.visible || !edge) {
      last = 0
      return
    }
    edge.tip.getWorldPosition(end)
    edge.guard.getWorldPosition(base).lerp(end, 0.54)
    if (last && t > last && t - last < 0.12) points.array.copyWithin(6, 0)
    else
      for (let i = 1; i < samples; i++) {
        end.toArray(points.array, i * 6)
        base.toArray(points.array, i * 6 + 3)
      }
    last = t
    end.toArray(points.array, 0)
    base.toArray(points.array, 3)
    points.needsUpdate = true
    material.color.set(color)
    material.opacity = opacity
  }
}

export function showcase(scene: T.Scene) {
  const primary = ribbon(scene),
    secondary = ribbon(scene)
  const mat = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
  })
  const arc = new T.Mesh(new T.RingGeometry(0.94, 1, 40, 1, 0, Math.PI * 1.6), mat)
  const wave = new T.Mesh(new T.RingGeometry(0.95, 1, 48), mat)
  const sparks = new T.InstancedMesh(new T.OctahedronGeometry(0.035), mat, 18)
  const m = new T.Matrix4(),
    anchor = new T.Vector3()
  sparks.frustumCulled = false
  scene.add(arc, wave, sparks)
  return (model: ReturnType<typeof knight>, role: Role, t: number, yaw: number) => {
    const u = Math.max(0, Math.min(1, t / 1.65)),
      pulse = Math.sin(u * Math.PI)
    const bow = role === 'Archer',
      mage = role === 'Mage',
      blade = role === 'Warrior',
      dual = role === 'Assassin'
    const { skill, stage, seconds, color } = signature[role]
    model.root.rotation.y = Math.PI + yaw + (bow ? 0.74 : blade ? -0.45 : mage ? -0.34 : 0.28) * pulse
    model.animate(t, 1 / 60, 0, 0, pulse, 0, 0, 0, 0, 0, skill, u * seconds, stage)
    if (mage) {
      const lift = Math.sin(Math.PI * Math.min(1, u / 0.59)) ** 2
      model.arms[1].rotation.x += 0.78 * lift
    }
    if (blade) model.arms[1].rotation.z += pulse * 0.38
    const sweep = dual ? pulse : Math.pow(pulse, 6)
    primary(t, sweep, color, blade || dual ? model : undefined)
    secondary(t, sweep, color, model.offhand)
    const burst = bow ? Math.max(0, (u - 0.62) / 0.38) : Math.max(0, (u - 0.52) / 0.48)
    const power = bow ? Math.sin(burst * Math.PI) : mage ? pulse : 0
    arc.visible = mage && power > 0.01
    wave.visible = (bow || mage) && burst > 0 && u < 1
    sparks.visible = power > 0.01
    if (sparks.visible) {
      mat.opacity = 0.91 * power
      mat.color.set(color)
      if (mage) model.tip.getWorldPosition(anchor)
      else anchor.set(0.51, 1.43, 0.52)
      arc.rotation.set(0.86, 0.29, u * 9)
      arc.position.copy(anchor)
      arc.scale.setScalar(0.34)
      wave.position.copy(anchor)
      wave.position.z += burst * 0.42
      wave.scale.setScalar(0.12 + burst * 0.78)
      for (let j = 0; j < 18; j++) {
        const a = t * 4 + j * 2.4,
          r = bow ? 0.12 + burst * 0.64 : 0.18 + j * 0.017
        m.makeTranslation(
          anchor.x + Math.sin(a) * r,
          anchor.y + Math.cos(a) * r,
          anchor.z + Math.sin(j + t * 4) * 0.26,
        )
        sparks.setMatrixAt(j, m)
      }
      sparks.instanceMatrix.needsUpdate = true
    }
    return u
  }
}
