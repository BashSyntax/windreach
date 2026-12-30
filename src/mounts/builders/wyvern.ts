import { rig, part, piece, ink, gold, sides, boneWhite, luminous } from './rig.ts'
import { leaves, type V } from '../../world/mesh.ts'
export function wyvern() {
  const scale = 0x721d32,
    horn = 0x30203a,
    flame = 0xff6216
  const { body, finish } = rig(11, 1.69, { legs: 2, wings: 2, segments: 6 }, (b, y, z) => {
    b.box(0, y - 0.139, z, 1.19, 0.278, 1.08, horn)
    for (let i = -1; i <= 1; i++) b.box(0, y - 0.074, z + i * 0.407, 1.25, 0.11, 0.081, gold)
  })
  piece(body, (b) => {
    b.oval(0, 0.02, 0.04, 1.49, 1.48, 3.65, scale)
    b.beam([0, 0.08, -1.08], [0, 0.85, -2.17], 0.77, 0.461, scale)
    for (let i = 0; i < 5; i++) {
      b.oval(
        0,
        -0.33 + i * 0.192,
        -1.28 - i * 0.192,
        1.02 - i * 0.13,
        0.34,
        0.695,
        i % 2 ? flame : 0xfaaf26,
      )
      for (const s of sides)
        b.beam(
          [s * 0.34, 0.43 + i * 0.167, -1.02 - i * 0.22],
          [s * 0.55, 0.94 + i * 0.185, -0.78 - i * 0.213],
          0.184,
          0.011,
          horn,
        )
    }
  })
  const head = part(body, 0, 0.85, -2.11)
  piece(head, (b) => {
    b.oval(0, 0.07, -0.23, 1.124, 0.87, 1.14, scale)
    b.beam([0, 0, -0.51], [0, -0.19, -1.31], 0.455, 0.271, horn, 0.73)
    b.eyes(0.449, 0.13, -0.58, 0xffef35, 0.134)
    for (const s of sides) {
      b.beam([s * 0.34, 0.29, -0.21], [s * 0.78, 0.86, 0.58], 0.205, 0.074, horn)
      b.beam([s * 0.78, 0.86, 0.58], [s * 0.77, 1.19, 0.83], 0.085, 0.009, gold)
      b.beam([s * 0.25, -0.19, -0.97], [s * 0.245, -0.57, -0.98], 0.077, 0.008, boneWhite)
    }
  })
  piece(head, (b) => b.oval(0, -0.38, -0.41, 0.76, 0.36, 0.81, flame), 0, 0, 0, luminous)
  const legs = sides.map((s) =>
    piece(
      body,
      (b) => {
        b.oval(0, -0.264, -0.16, 0.73, 0.96, 1.01, scale)
        b.beam([0, -0.47, -0.27], [0, -0.93, 0.43], 0.28, 0.149, horn)
        b.beam([0, -0.93, 0.43], [0, -1.53, 0.08], 0.16, 0.108, scale)
        for (let j = -1; j <= 1; j++)
          b.beam([0, -1.49, 0.08], [j * 0.26, -1.61, -0.46], 0.131, 0.012, boneWhite)
      },
      s * 0.657,
      -0.075,
      1.12,
    ),
  )
  const wings = sides.map((s) => {
    const arm = part(body, s * 0.684, 0.056, -1.12)
    piece(arm, (b) => {
      b.beam([0, 0, 0], [s * 0.92, 0.76, 0.45], 0.28, 0.193, horn)
      b.beam([s * 0.92, 0.76, 0.45], [s * 2, 0.05, -0.49], 0.205, 0.15, scale)
      b.beam([s * 2, 0.05, -0.49], [s * 2.21, 0.38, -0.84], 0.138, 0.009, boneWhite)
    })
    const knuckle = part(arm, s * 2, 0.05, -0.49)
    const fingers = part(knuckle)
    piece(fingers, (b) => {
      for (let i = 0; i < 5; i++)
        b.beam([0, 0, 0], [s * (3.46 - i * 0.735), 0.13 + i * 0.042, 0.35 + i * 0.812], 0.102, 0.016, horn)
    })
    piece(
      fingers,
      (b) => {
        const tip = (i: number): V => [s * (3.46 - i * 0.735), 0.13 + i * 0.042, 0.35 + i * 0.812]
        for (let j = 0; j < 4; j++) {
          const mid: V = [s * (2.51 - j * 0.65), 0.22, 0.64 + j * 0.71]
          b.quad([0, 0, 0], tip(j), mid, tip(j + 1), j % 2 ? 0xd0381a : 0xb02028, 1, 0.54)
        }
        b.quad([0, 0, 0], tip(4), [-s * 0.48, 0.47, 2.83], [-s * 0.66, 0.74, 0.58], scale)
      },
      0,
      0,
      0,
      leaves,
    )
    return { s, arm, knuckle, fingers }
  })
  let prev = part(body, 0, 0, 1.39)
  const tail = Array.from({ length: 6 }, (_, i) => {
    const r = 0.486 - 0.069 * i
    prev = part(prev, 0, 0, i ? 0.638 : 0)
    piece(prev, (b) => {
      b.beam([0, 0, 0], [0, 0, 0.72], r, r - 0.067, scale)
      b.beam([0, r * 0.64, 0.15], [0, r + 0.26, 0.53], 0.12, 0.012, flame)
      if (i === 5) {
        b.beam([0, 0, 0.48], [0, 0, 1.39], 0.292, 0.01, ink, 0.48)
        for (const s of sides) b.beam([0, 0, 0.61], [s * 0.436, 0, 0.32], 0.18, 0.013, flame, 0.38)
      }
    })
    return prev
  })
  return finish(
    part(head, 0, -0.3, -1.28),
    wings.map((w) => part(w.fingers, w.s * 3.46, 0, 0.35)),
    ({ phase, gait, air, fast, t, bank }) => {
      const open = Math.max(air, fast)
      body.position.y +=
        open * (0.72 + 0.164 * Math.sin(t * 4.38)) + 0.064 * gait * Math.abs(Math.sin(phase))
      head.rotation.y = 0.18 * bank + 0.081 * Math.sin(t * 1.5)
      for (let i = 0; i < 2; i++) {
        const { s, arm, knuckle, fingers } = wings[i]
        legs[i].rotation.x = -open * 1.06 + s * 0.62 * gait * Math.sin(phase) * (1 - open)
        arm.rotation.set(
          s * 0.32 * gait * Math.sin(phase) * (1 - open),
          0,
          s * (-0.966 * (1 - open) + 0.54 * Math.sin(t * 4.38) * open),
          'YXZ',
        )
        knuckle.rotation.set(
          -0.19 * (1 - open),
          -s * 1.25 * (1 - open),
          s * (0.966 * (1 - open) + 0.43 * open * Math.sin(t * 4.38 - 0.78)),
          'ZYX',
        )
        fingers.rotation.z = s * 0.83 * (1 - open)
        knuckle.scale.z = 0.53 + 0.47 * open
      }
      for (let j = 0; j < tail.length; j++) {
        tail[j].rotation.y = 0.157 * Math.sin(t * 3.7 - j * 0.63) - bank * 0.14
        tail[j].rotation.x = 0.05 * Math.cos(t * 2.7 - j * 0.52)
      }
    },
  )
}
