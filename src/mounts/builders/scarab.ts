import { rig, part, piece, glass, gold, ink, sides, luminous } from './rig.ts'
export function scarab() {
  const jade = 0x117768,
    moss = 0x85c741,
    shadow = 0x133041
  const { body, finish } = rig(2, 0.87, { legs: 6, wings: 4, segments: 0 }, (b, y, z) => {
    b.oval(0, y - 0.185, z, 1.29, 0.29, 1.07, 0x783a26)
    b.oval(0, y - 0.095, z, 1.15, 0.12, 1, gold)
    b.box(0, y - 0.033, z, 0.93, 0.066, 0.8, shadow)
  })
  piece(body, (b) => {
    b.oval(0, 0, 0.27, 1.62, 1.09, 2.45, shadow, 10)
    b.oval(0, 0.08, -0.59, 1.57, 0.95, 1.04, jade)
    b.oval(0, 0.04, -1.18, 1.1, 0.78, 0.79, ink)
    b.eyes(0.41, 0.055, -1.39, 0xf7fd52, 0.14)
    b.beam([0, 0.02, -1.4], [0, 0.16, -2.06], 0.27, 0.192, jade)
    b.beam([0, 0.16, -2.06], [0, 0.56, -2.32], 0.2, 0.13, shadow)
    for (const s of sides) {
      b.beam([0, 0.55, -2.32], [0.23 * s, 0.96, -2.27], 0.13, 0.008, gold)
      b.beam([s * 0.42, -0.15, -1.32], [s * 0.65, 0.07, -1.89], 0.12, 0.014, gold)
      b.beam([s * 0.54, 0.21, -0.41], [s * 0.65, 0.56, -0.85], 0.19, 0.11, moss)
      for (let i = 0; i < 4; i++) b.box(s * 0.68, 0.01, 0.1 + i * 0.26, 0.14, 0.34, 0.083, gold)
    }
  })
  const legs = sides.flatMap((s) =>
    [-1, 0, 1].map((row) => {
      const hip = part(body, s * 0.64, -0.12, 0.17 + row * 0.63)
      piece(hip, (b) => {
        b.beam([0, 0, 0], [s * 0.69, 0.28, row * 0.39], 0.144, 0.092, jade)
        b.oval(s * 0.69, 0.28, row * 0.39, 0.26, 0.25, 0.26, gold)
      })
      const knee = piece(
        hip,
        (b) => {
          b.beam([0, 0, 0], [s * 0.28, -0.69, row * 0.18], 0.13, 0.07, shadow)
          b.beam([s * 0.28, -0.69, row * 0.18], [s * 0.42, -1.03, row * 0.31], 0.08, 0.012, ink)
          b.beam([s * 0.11, -0.19, row * 0.054], [s * 0.31, -0.47, row * 0.11], 0.1, 0.016, moss)
        },
        s * 0.69,
        0.28,
        row * 0.39,
      )
      return { s, hip, knee, sign: s * (row === 0 ? -1 : 1) }
    }),
  )
  const wings = sides.map((s) => {
    const shell = piece(
      body,
      (b) => {
        b.oval(s * 0.34, 0.07, 0.62, 0.91, 0.66, 1.6, jade)
        b.beam([s * 0.045, 0.245, 0.07], [s * 0.05, 0.21, 1.25], 0.061, 0.04, gold)
        for (let i = 0; i < 5; i++)
          b.oval(
            s * 0.39,
            0.37 - 0.024 * Math.abs(i - 2),
            0.17 + i * 0.22,
            0.48,
            0.13,
            0.24,
            i % 2 ? 0x62a338 : moss,
            6,
          )
      },
      s * 0.08,
      0.18,
      0.35,
    )
    const wing = piece(
      body,
      (b) => {
        b.beam([0, 0, 0], [s * 0.42, 0.11, 1.87], 0.32, 0.11, 0xffc349, 0.09)
      },
      s * 0.52,
      0.34,
      0.37,
      glass,
    )
    piece(wing, (b) => b.beam([0, 0, 0], [s * 0.59, 0.11, 1.72], 0.025, 0.008, 0xffbb43), 0, 0, 0, luminous)
    return { shell, wing, s }
  })
  return finish(
    part(body, 0, 0.2, -2),
    wings.map(({ s, wing }) => part(wing, s * 0.42, 0, 1.8)),
    ({ t, phase, gait, fast, air }) => {
      const spread = Math.max(fast, air)
      body.position.y += 0.026 * Math.sin(3 * t) + 0.065 * spread
      for (const { s, hip, knee, sign } of legs) {
        const lift = Math.max(0, sign * Math.sin(phase * 1.37)) * gait
        hip.rotation.y = sign * 0.42 * gait * Math.cos(phase * 1.37)
        hip.rotation.z = s * lift * 0.24
        knee.rotation.z = -s * lift * 0.17
      }
      for (const { s, shell, wing } of wings) {
        shell.rotation.y = s * spread * 0.81
        shell.rotation.x = -spread * 0.54
        wing.visible = spread > 0.14
        wing.rotation.y = s * spread * 1.26
        wing.rotation.z = s * spread * (0.1 + 0.31 * Math.sin(t * 79))
      }
    },
  )
}
