import { part, piece, rig, gold, boneWhite, halo, luminous, sides } from './rig.ts'
export function grimoire() {
  const cover = 0x421470,
    paper = 0xffdfa3,
    cyan = 0x41faff
  const { body, finish } = rig(10, 0.15, { legs: 0, wings: 0, segments: 0 }, (b, y) => {
    b.box(0, y - 0.19, 0, 3.33, 0.095, 2.49, cover)
    b.box(0, y - 0.24, 0, 3.37, 0.05, 2.52, gold)
    b.box(0, y - 0.16, 0, 0.248, 0.23, 2.58, cover)
    for (const s of sides) {
      b.box(s * 0.81, y - 0.073, 0, 1.57, 0.145, 2.28, paper)
      b.box(s * 0.81, y - 0.015, 0, 1.52, 0.03, 2.19, boneWhite)
      for (let j = 0; j < 5; j++) b.box(s * 0.81, y - 0.05 - j * 0.02, 0, 1.593, 0.005, 2.31, 0xb26528)
    }
  })
  piece(body, (b) => {
    for (const s of sides) {
      for (let i = 0; i < 9; i++) {
        const z = -0.91 + i * 0.221
        b.box(s * 1.009, 0.954, z, 0.63 + (i % 3) * 0.091, 0.012, 0.038, cover)
        b.box(s * 0.53, 0.954, z, 0.09, 0.016, 0.082, 0xbd434d)
      }
      b.box(s * 1.46, 0.954, 0, 0.032, 0.02, 2.05, gold)
      for (const z of sides) {
        b.box(s * 1.53, 0.837, z * 1.095, 0.32, 0.31, 0.34, gold)
        b.beam([s * 1.53, 0.96, z * 1.095], [s * 1.53, 1.19, z * 1.095], 0.154, 0.008, 0x4cbaff, 1, 4)
      }
      b.oval(0, 0.81, s * 1.244, 0.395, 0.39, 0.36, gold, 6)
    }
    b.oval(0, 0.57, 0, 1.71, 0.26, 1.55, cover)
  })
  const inner = halo(body, 1.42, cyan, 24),
    outer = halo(body, 2.18, 0xbc66ff, 36)
  inner.position.y = 0.48
  outer.position.y = 0.77
  const motes = Array.from({ length: 10 }, (_, i) =>
    piece(
      body,
      (b) => {
        if (i % 3) b.box(0, 0, 0, 0.158, 0.012, 0.236, boneWhite)
        else {
          b.box(0, 0, 0, 0.042, 0.28, 0.04, cyan)
          b.box(0, 0, 0, 0.19, 0.044, 0.042, cyan)
        }
      },
      0,
      0,
      0,
      luminous,
    ),
  )
  return finish(
    part(body, 0, 1, -1.33),
    sides.map((s) => part(body, s * 1.68, 0.78, 1)),
    ({ t, bank, fast }) => {
      body.position.y += 0.126 * Math.sin(t * 2.9)
      body.rotation.z = bank * 0.44 + 0.026 * Math.sin(t * 1.5)
      body.rotation.x = -fast * 0.13
      inner.rotation.y = t * 1.32
      outer.rotation.y = -t * 0.84
      for (let i = 0; i < motes.length; i++) {
        const a = t * 0.93 + i * 2.4
        motes[i].position.set(1.94 * Math.cos(a), 1.32 + 0.51 * Math.sin(3 * a + i), 1.74 * Math.sin(a))
        motes[i].rotation.set(a * 3, a, a * 0.73)
      }
    },
  )
}
