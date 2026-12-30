import { part, piece, rig, ink, sides, gold, boneWhite, leather } from './rig.ts'
export function griffin() {
  const fur = 0xc17a35,
    blue = 0x2c4574,
    snow = 0xfff7db
  const { body, finish } = rig(6, 1.59, { legs: 4, wings: 2, segments: 0 }, (b, y, z) => {
    b.oval(0, y - 0.265, z, 1.56, 0.43, 1.61, blue)
    b.box(0, y - 0.096, z, 1.22, 0.192, 1.14, leather)
    b.box(0, y - 0.157, z, 1.36, 0.05, 1.27, gold)
  })
  piece(body, (b) => {
    b.oval(0, 0.02, 0, 1.39, 1.36, 3.23, fur)
    b.oval(0, 0.17, -1.08, 1.66, 1.78, 1.64, snow)
    for (const s of sides) {
      b.oval(s * 0.46, 0, 1.11, 0.99, 1.21, 1.18, fur)
      for (let j = 0; j < 5; j++)
        b.beam(
          [s * 0.47, 0.74 - j * 0.21, -1.44],
          [s * 0.81, 0.48 - j * 0.21, -0.8],
          0.214,
          0.014,
          j % 2 ? 0xd8dae2 : snow,
        )
      b.beam([s * 0.47, 0.87, -0.867], [s * 0.57, -0.26, -1.68], 0.105, 0.097, blue)
    }
    b.oval(0, 0.12, -1.89, 0.52, 0.58, 0.2, gold, 6)
    b.oval(0, 0.12, -1.99, 0.311, 0.35, 0.13, 0x25b4ea, 6)
  })
  const head = part(body, 0, 0.81, -1.48)
  piece(head, (b) => {
    b.oval(0, 0.25, -0.31, 1.02, 0.95, 1.139, snow)
    b.eyes(0.41, 0.31, -0.61, 0x34d4ff, 0.143)
    b.beam([0, 0.26, -0.67], [0, 0.23, -1.27], 0.335, 0.151, gold, 0.75)
    b.beam([0, 0.23, -1.27], [0, -0.11, -1.26], 0.154, 0.017, 0xd77521)
    b.beam([0, 0.066, -0.78], [0, 0.076, -1.16], 0.221, 0.089, ink, 0.48)
    for (const s of sides) {
      b.beam([s * 0.23, 0.5, -0.44], [s * 0.57, 1.139, 0.44], 0.18, 0.013, blue)
      b.beam([s * 0.094, 0.39, -0.84], [s * 0.58, 0.55, -0.52], 0.076, 0.119, boneWhite)
    }
  })
  const legs = sides.flatMap((s) =>
    sides.map((z) => {
      const foot = piece(
        body,
        (b) => {
          if (z > 0) {
            b.oval(0, -0.26, 0, 0.69, 0.96, 0.86, fur)
            b.beam([0, -0.52, 0], [0, -1.27, 0.13], 0.247, 0.154, fur)
            b.oval(0, -1.29, 0, 0.47, 0.38, 0.69, boneWhite)
          } else {
            b.beam([0, 0.04, 0], [0, -0.71, 0.05], 0.344, 0.2, snow)
            b.beam([0, -0.64, 0], [0, -1.34, 0], 0.162, 0.11, gold)
            for (let i = -1; i <= 1; i++) b.beam([0, -1.31, 0], [i * 0.21, -1.46, -0.46], 0.099, 0.01, ink)
          }
        },
        s * 0.56,
        -0.11,
        z * 1.09,
      )
      return { foot, s, z }
    }),
  )
  const tail = piece(
    body,
    (b) => {
      b.beam([0, 0, 0], [0, -0.34, 0.84], 0.11, 0.09, fur)
      b.beam([0, -0.34, 0.84], [0, 0.08, 1.69], 0.091, 0.085, fur)
      b.beam([0, 0.08, 1.65], [0, 0.46, 1.99], 0.197, 0.012, blue)
    },
    0,
    0.083,
    1.54,
  )
  const wings = sides.map((s) => {
    const arm = part(body, s * 0.83, 0.38, -1.15)
    piece(arm, (b) => {
      for (let i = 0; i < 8; i++) {
        const x = i * 0.254
        b.beam(
          [s * x, 0.21 * x, 0],
          [s * (x + 0.48), 0.18 * x, 1.32 + 0.18 * x],
          0.25,
          0.035,
          i % 2 ? 0xcadcf1 : snow,
          0.35,
        )
        b.beam(
          [s * x, 0.21 * x + 0.074, -0.03],
          [s * (x + 0.51), 0.21 * x + 0.07, 0.78],
          0.21,
          0.026,
          blue,
          0.51,
        )
      }
      b.beam([0, 0.08, -0.07], [s * 2.04, 0.54, 0], 0.192, 0.094, gold)
    })
    const wrist = piece(
      arm,
      (b) => {
        for (let i = 0; i < 10; i++) {
          const a = i * 0.138
          b.beam(
            [0, 0, i * 0.091],
            [s * (2.74 - i * 0.21), 0.18 * Math.cos(a), 0.08 + a],
            0.274,
            0.017,
            i % 2 ? boneWhite : snow,
            0.34,
          )
          b.beam([0, 0.046, i * 0.09], [s * (1.89 - i * 0.15), 0.188, 0.075 + a], 0.236, 0.024, blue, 0.38)
          b.beam(
            [0, 0.108, i * 0.07],
            [s * (1.14 - i * 0.09), 0.2, 0.09 + a * 0.81],
            0.175,
            0.029,
            gold,
            0.34,
          )
        }
      },
      s * 1.99,
      0.42,
      0,
    )
    return { s, arm, wrist }
  })
  return finish(
    part(head, 0, 0, -1.26),
    wings.map((w) => part(w.wrist, w.s * 2.7, 0, 0)),
    ({ t, phase, gait, fast, air, bank }) => {
      const open = Math.max(air, fast)
      body.position.y += open * (0.49 + 0.17 * Math.sin(t * 5)) + 0.042 * Math.sin(t * 3)
      head.rotation.x = 0.092 * Math.sin(phase)
      tail.rotation.y = Math.sin(t * 3) * 0.38 + bank
      for (const { s, foot, z } of legs)
        foot.rotation.x = z * s * gait * 0.54 * Math.cos(phase) * (1 - open) - open * 1.02
      for (const { s, arm, wrist } of wings) {
        arm.rotation.set(0, -s * (1 - open) * 1.29, s * (open * 0.51 * Math.sin(t * 5) - 0.16), 'YXZ')
        wrist.rotation.set(0, s * 0.22 * (1 - open), s * 0.44 * Math.sin(t * 5 - 0.78) * open)
        wrist.scale.x = 0.56 + 0.44 * open
      }
    },
  )
}
