import { element, species } from './frontier.ts'
import * as T from 'three'
import { Batch, painted } from './mesh.ts'
import { clamp, smooth } from './land.ts'
import type { Foe } from '../game.ts'

export const deathTime = 0.9
export function phase(m: Foe, moving: boolean, hurt: number) {
  if (!m.hp) return 'death'
  if (m.warning) return 'windup'
  if (m.strike) return m.strike > 0.3 ? 'strike' : 'recover'
  if (hurt > 0) return 'hurt'
  return moving ? 'walk' : 'idle'
}

// Rigid skinning keeps every creature in one draw even when all joints move.
export function creature(level: number) {
  const wild = species[level],
    titan = level === 7,
    heavy = wild ? !!wild.heavy : level >= 6,
    slime = level === 2,
    boar = level === 1
  const b = new Batch(),
    bones: T.Bone[] = [],
    indices: number[] = [],
    weights: number[] = []
  function joint(parent: T.Bone | null, x: number, y: number, z: number) {
    const bone = new T.Bone()
    bone.position.set(x, y, z)
    parent?.add(bone)
    bones.push(bone)
    return bone
  }
  function box(j: T.Bone, ...args: Parameters<Batch['box']>) {
    b.box(...args)
    const id = bones.indexOf(j)
    while (indices.length / 4 < b.pos.length / 3) {
      indices.push(id, 0, 0, 0)
      weights.push(1, 0, 0, 0)
    }
  }
  const root = joint(null, 0, 0, 0),
    body = joint(root, 0, heavy ? 2.6 : 0.77, 0)
  const head = joint(body, 0, heavy ? 1.1 : 0.21, heavy ? 0 : -0.74)
  const jaw = joint(head, 0, -0.12, -0.35),
    tail = joint(body, 0, 0.17, 0.78)
  const legs: T.Bone[] = [],
    arms: T.Bone[] = []
  const coat =
    wild?.coat ?? [0, 0x89422a, 0x5ac94b, 0x778599, 0x39705d, 0x483548, 0x506177, 0x343146][level]
  const accent = wild ? element(level).glow : heavy ? 0xff8524 : slime ? 0xccff71 : 0xffdb9a
  const eyesStart = b.pos.length / 3
  for (const s of [-1, 1])
    box(
      slime ? body : head,
      s * (heavy ? 0.46 : 0.3),
      heavy ? 4.35 : slime ? 0.84 : 1.11,
      heavy ? -0.86 : slime ? -0.65 : -1.3,
      heavy ? 0.54 : 0.18,
      heavy ? 0.22 : 0.16,
      heavy ? 0.16 : 0.09,
      heavy || wild ? accent : 0x151928,
    )
  const eyesEnd = b.pos.length / 3
  if (!heavy) {
    box(body, 0, 0.79, 0, 1.35, slime ? 1.18 : 0.92, slime ? 1.25 : 1.85, coat)
    if (!slime) {
      box(head, 0, 1, -0.86, 1.06, 0.86, 0.86, coat)
      box(head, 0, 0.91, -1.34, 0.62, 0.29, 0.34, boar ? 0xe79374 : 0x292134)
      box(jaw, 0, 0.71, -1.32, 0.54, 0.16, 0.39, 0x542535)
      box(tail, 0, 0.95, boar ? 1 : 1.24, 0.24, 0.26, boar ? 0.39 : 1, coat)
    } else {
      box(body, 0, 0.24, 0, 1.52, 0.34, 1.37, 0x399942)
      box(body, 0, 0.62, -0.65, 0.25, 0.08, 0.08, 0x224030)
    }
    for (const s of [-1, 1]) {
      if (slime) {
        box(head, s * 0.34, 1.44, 0.08, 0.22, 0.44, 0.18, accent)
        continue
      }
      box(head, s * 0.37, 1.51, -0.77, 0.23, 0.4, 0.25, coat)
      if (boar) box(jaw, s * 0.38, 0.82, -1.45, 0.12, 0.45, 0.14, accent)
      for (const z of [-0.58, 0.58]) {
        const leg = joint(root, s * 0.41, 0.64, z)
        legs.push(leg)
        box(leg, s * 0.41, 0.36, z, 0.34, 0.61, 0.38, coat)
        box(leg, s * 0.41, 0.11, z - 0.04, 0.36, 0.22, 0.44, 0x302332)
      }
    }
  } else {
    const plate = wild
        ? level === 15
          ? 0xc5faff
          : level >= 25
            ? 0x8373d8
            : 0x532d33
        : titan
          ? 0x53566a
          : 0x758797,
      trim = wild ? accent : titan ? 0xcc8b37 : 0x373c4d
    box(body, 0, 2.74, 0, 2.48, 2.06, 1.74, coat)
    box(body, 0, 2.97, -0.91, 2.64, 0.43, 0.26, trim)
    box(body, 0, 2.84, -1.07, 1.06, 1.06, 0.28, plate)
    box(body, 0, 2.84, -1.25, 0.57, 0.65, 0.14, accent)
    box(body, 0, 2.84, -1.33, 0.28, 0.37, 0.08, 0xffe974)
    box(head, 0, 4.22, 0, 1.88, 1.44, 1.6, coat)
    box(head, 0, 4.82, 0, 2.04, 0.48, 1.84, plate)
    box(head, 0, 4.68, -0.94, 2.1, 0.16, 0.15, trim)
    box(head, 0, 4.35, -0.91, 0.23, 0.81, 0.23, trim)
    for (const s of [-1, 1]) {
      const leg = joint(root, s * 0.71, 1.76, 0),
        arm = joint(body, s * 1.78, 0.98, 0)
      arms.push(arm)
      legs.push(leg)
      box(leg, s * 0.71, 0.89, 0, 0.96, 1.76, 1.21, plate)
      box(leg, s * 0.71, 0.34, -0.26, 1.2, 0.66, 1.84, coat)
      box(leg, s * 0.71, 1.38, 0, 1.02, 0.24, 1.26, trim)
      box(arm, s * 1.78, 2.55, 0, 0.98, 2.33, 1.22, coat)
      box(arm, s * 1.88, 1.74, -0.18, 1.24, 1.12, 1.57, plate)
      for (const h of [1.42, 2.02]) box(arm, s * 1.88, h, -0.18, 1.3, 0.12, 1.63, trim)
      box(arm, s * 1.78, 3.69, 0, 1.54, 0.91, 1.97, plate)
      box(arm, s * 1.78, 3.32, 0, 1.62, 0.19, 2, trim)
      if (titan)
        for (let i = 0; i < 3; i++) {
          box(head, s * (1.02 + i * 0.23), 4.85 + i * 0.35, 0, 0.48 - i * 0.06, 0.58, 0.56, trim)
          box(arm, s * (1.33 + i * 0.45), 4.18, 0, 0.32, 0.48 + i * 0.23, 0.37, coat)
        }
    }
  }
  // Add species-specific silhouettes to the articulated skeleton. All trim,
  // wings and orbiting motes remain in the same indexed skinned draw.
  const wings: T.Bone[] = []
  let halo: T.Bone | undefined
  if (wild) {
    const crown = level === 16 || level === 13,
      winged = level === 28 || level === 30
    for (const s of [-1, 1]) {
      if (!heavy) {
        box(jaw, s * 0.22, 0.73, -1.48, 0.1, level === 11 ? 0.48 : 0.25, 0.14, 0xf7e5b9)
        for (let k = 0; k < 3; k++) {
          box(body, s * 0.655, 0.9, 0.24 * k - 0.37, 0.09, 0.49 - k * 0.09, 0.115, accent)
          if (level === 20 || level === 18)
            box(
              body,
              s * 0.34,
              1.34,
              0.4 * k - 0.36,
              0.32,
              level === 20 ? 0.42 : 0.22,
              0.29,
              level === 18 ? 0xffbf42 : 0x3c3d51,
            )
        }
        if (crown) {
          for (let k = 0; k < 4; k++) {
            box(
              head,
              s * (0.45 + 0.19 * k),
              1.65 + k * 0.24,
              -0.7 + k * 0.1,
              0.24,
              0.36,
              0.24,
              level === 13 ? 0xffd9aa : accent,
            )
            if (k % 2 === 1)
              box(head, s * (0.45 + 0.19 * k), 2.02 + k * 0.24, -0.7 + k * 0.1, 0.13, 0.64, 0.14, 0xf3ffff)
          }
        } else if (level === 11 || level === 20) {
          box(head, s * 0.5, 0.83, -0.67, 0.32, 0.96, 0.72, level === 11 ? 0xe0f8ff : 0x472137)
          box(tail, s * 0.09, 1.01, 1.65, 0.26, 0.34, 0.74, accent)
        } else if (level === 18) box(head, s * 0.45, 1.72, -0.82, 0.14, 0.48, 0.14, 0xf78042)
      } else {
        const arm = arms[s === 1 ? 1 : 0]
        const spikes = level === 15 ? 4 : level === 22 ? 2 : 3
        for (let i = 0; i < spikes; i++) {
          const height = level === 15 ? 1.8 - i * 0.36 : 0.65 + i * 0.25
          box(
            arm,
            s * (1.32 + i * 0.345),
            4 + height * 0.45,
            0,
            0.32,
            height,
            0.42,
            level === 22 ? 0x282339 : accent,
          )
        }
        if (level === 22 || level === 24) {
          for (let j = 0; j < 3; j++)
            box(
              head,
              s * (0.92 + j * 0.32),
              4.72 + j * j * 0.15,
              -0.33,
              0.43,
              0.45 + j * 0.15,
              0.51,
              j === 2 ? accent : 0xe6a071,
            )
          box(arm, s * 1.96, 1.54, -0.94, 0.78, 0.33, 0.28, accent)
        }
        if (level === 24 || level === 26) {
          box(arm, s * 2, 2, -1.03, 0.23, 4.5, 0.24, 0xddd9be)
          box(arm, s * 2, 4.35, -1.03, level === 24 ? 1.65 : 0.54, 1.18, 0.44, accent)
        }
      }
      if (winged) {
        const y = heavy ? 3.5 : 1.16
        const wing = joint(body, s * 0.53, y - (heavy ? 2.6 : 0.77), 0.46)
        wings.push(wing)
        for (let k = 0; k < 6; k++) {
          box(wing, s * (0.77 + k * 0.45), y + 0.32 * k, 0.57, 0.48, 0.3, 0.38, accent)
          box(
            wing,
            s * (0.77 + k * 0.45),
            y + 0.31 * k - 0.54,
            0.62,
            0.39,
            1.24 + k * 0.12,
            0.14,
            level === 30 ? 0xc486ff : 0x8152d8,
          )
        }
      }
    }
    halo = joint(root, 0, heavy ? 3 : 1, 0)
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5,
        d = heavy ? 2.84 : 1.25
      box(
        halo,
        Math.cos(a) * d,
        (heavy ? 3 : 1) + Math.sin(a * 3) * 0.62,
        Math.sin(a) * d,
        0.096,
        0.2,
        0.096,
        accent,
      )
      if (wild.elite || level === 26)
        box(
          halo,
          Math.cos(a) * 0.88,
          heavy ? 5.7 : 2.76,
          Math.sin(a) * 0.88,
          0.24,
          j % 2 ? 0.32 : 0.59,
          0.24,
          0xffd368,
        )
    }
  }
  const geo = b.mesh().geometry
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4))
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  const mat = painted.clone()
  const mesh = new T.SkinnedMesh(geo, mat)
  mesh.add(root)
  mesh.bind(new T.Skeleton(bones))
  mesh.scale.setScalar(
    wild
      ? heavy
        ? wild.elite
          ? 0.96
          : 0.68
        : wild.elite
          ? 1.95
          : level === 28
            ? 1.51
            : 1.19
      : titan
        ? 1
        : heavy
          ? 0.57
          : level >= 4
            ? 1.16
            : 1,
  )
  mesh.castShadow = mesh.receiveShadow = true
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0, heavy ? 3 : 1, 0), wild ? 7 : heavy ? 6 : 2.6)
  const tint = geo.getAttribute('color')
  const eye = new T.Color(heavy || wild ? accent : 0x151928)
  let time = 0,
    gait = 0,
    walk = 0,
    flinch = 0,
    death = 0,
    lit = false,
    prevHP = 0,
    step = false
  function update(m: Foe, dt: number, travel: number, reduced = false, obscures = false) {
    if (m.hp < prevHP) flinch = 0.18
    prevHP = m.hp
    const died = !m.hp && !death
    death = m.hp ? 0 : death + dt
    const fall = smooth(death / 0.69)
    time += dt
    walk += ((travel > 0.005 ? 1 : 0) - walk) * (1 - Math.exp(-dt * 12))
    gait += Math.min(0.4, travel * (heavy ? 1.35 : 2.7))
    const state = phase(m, walk > 0.15, flinch)
    const wind = m.warning ? smooth(1 - m.warning / (m.windup ?? (titan ? 1.25 : heavy ? 0.45 : 0.38))) : 0
    const strike = m.strike ?? 0
    const load = strike ? smooth((strike - 0.32) / 0.14) : wind
    const hit = strike ? smooth((0.46 - strike) / 0.1) * smooth(strike / 0.3) : 0
    const recoil = clamp(flinch / 0.18)
    flinch = Math.max(0, flinch - dt)
    const breath = Math.sin(time * 2.8 + m.home.x)
    if (halo) {
      halo.rotation.y = reduced ? 0 : time * (level === 26 ? 1.55 : 0.8)
      halo.position.y = (heavy ? 3 : 1) + (reduced ? 0 : 0.18 * breath)
      wings.forEach(
        (wing, i) => (wing.rotation.z = (i ? 1 : -1) * (0.29 * Math.sin(time * 4) + 0.46 * load)),
      )
    }
    const stride = Math.sin(gait) * walk
    const bounce = Math.abs(stride)
    root.position.z = 0.26 * load - (heavy ? 0.4 : 0.88) * hit + 0.16 * recoil
    root.position.y = (slime ? 0.48 : 0.12) * bounce - (heavy ? 1.2 : slime ? 0 : 0.46) * fall
    root.scale.y = slime
      ? (1 + 0.095 * breath + 0.35 * load - 0.24 * hit + 0.22 * bounce) * (1 - 0.94 * fall)
      : 1
    root.scale.x = slime ? 1 - 0.07 * breath + 0.19 * hit + 0.4 * fall : 1
    root.rotation.z = slime ? 0 : fall * (heavy ? 0.52 : 1.56)
    body.position.y =
      (heavy ? 2.6 : 0.77) + 0.04 * breath - (heavy ? 0.2 : 0.16) * load - (heavy ? 0.64 : 0) * fall
    body.rotation.x = 0.24 * recoil + (boar ? -0.38 : 0.21) * load - (heavy ? 0.5 : 0.22) * hit
    head.rotation.y = 0.15 * Math.sin(time * 1.72) * (1 - load - hit)
    head.rotation.x = 0.06 * breath - (boar ? 0.47 : 0.11) * load + 0.32 * hit
    jaw.rotation.x = -0.68 * load
    tail.rotation.y = 0.5 * Math.sin(time * 5 + gait)
    legs.forEach((leg, i) => {
      leg.rotation.x = (i === 0 || i === 3 ? 1 : -1) * stride * (heavy ? 0.42 : 0.75) + fall * 0.6
      if (boar && i === 0) leg.rotation.x += load * Math.sin(time * 25) * 0.64
    })
    arms.forEach((arm, i) => {
      arm.rotation.x = load * 2.82 + 0.51 * hit + (i ? 1 : -1) * (0.08 * breath + 0.31 * stride)
      arm.position.x = (i ? 1 : -1) * (1.78 + fall * 1.6)
      arm.position.y = 0.98 - fall * 1.6
      arm.rotation.z = (i ? 1 : -1) * fall * 1.3
    })
    if (lit !== (load > 0.36 && !reduced)) {
      lit = !lit
      for (let i = eyesStart; i < eyesEnd; i++)
        tint.setXYZ(i, lit ? 5 : eye.r, lit ? 1.45 : eye.g, lit ? 0.2 : eye.b)
      tint.needsUpdate = true
    }
    mat.emissive.setHex(wild ? accent : 0xffad67)
    mat.emissiveIntensity = reduced
      ? 0
      : recoil * 1.4 + (m.windup ? wind * 0.26 : 0) + (wild?.elite ? 0.08 + 0.04 * breath : 0)
    mat.opacity = obscures ? 0.2 : 1 - smooth((death - 0.34) / 0.56)
    const transparent = !!death || obscures
    if (mat.transparent !== transparent) {
      mat.transparent = transparent
      mat.depthWrite = !transparent
      mat.needsUpdate = true
    }
    const planted = stride > 0
    const dust = step !== planted && walk > 0.55 && !death
    step = planted
    return { state, died, dust }
  }
  return {
    mesh,
    update,
    dispose() {
      mesh.skeleton.dispose()
      geo.dispose()
      mat.dispose()
    },
  }
}
