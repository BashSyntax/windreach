import { rig, part, piece, ink, leather, sides, boneWhite, luminous } from './rig.ts'
export function direwolf() {
  const fur = 0x435c87,
    ice = 0x74f5ff,
    snow = 0xc7eaff
  const { body, finish } = rig(3, 1.06, { legs: 4, wings: 0, segments: 2 }, (b, y, z) => {
    b.box(0, y - 0.115, z, 0.94, 0.16, 1.19, 0x153044)
    b.box(0, y - 0.06, z, 0.85, 0.12, 0.8, leather)
    for (const s of sides) b.box(s * 0.438, 0.21, z, 0.064, 0.5, 0.164, ice)
  })
  piece(body, (b) => {
    b.oval(0, 0.01, 0.06, 0.86, 0.79, 2.52, fur)
    b.oval(0, 0.01, -0.85, 1.04, 1.13, 1.12, snow)
    b.oval(0, 0.04, 0.93, 1.01, 0.93, 1.08, fur)
    for (const s of sides) {
      for (let j = 0; j < 4; j++)
        b.beam(
          [s * 0.31, 0.27 - j * 0.165, -0.95],
          [s * 0.69, 0.55 - j * 0.27, -0.53],
          0.235,
          0.012,
          j % 2 ? fur : snow,
        )
    }
  })
  piece(
    body,
    (b) => {
      for (const s of sides)
        for (let j = 0; j < 5; j++) {
          const a = 0.4 * j
          b.beam(
            [s * Math.sin(a) * 0.39, Math.cos(a) * 0.32, -0.99],
            [s * Math.sin(a) * 0.86, Math.cos(a) * 0.78, -0.53 - j * 0.035],
            0.123,
            0.008,
            j % 2 ? ice : 0x589bf9,
          )
        }
    },
    0,
    0,
    0,
    luminous,
  )
  const head = part(body, 0, 0.29, -1.14)
  piece(head, (b) => {
    b.oval(0, 0.01, -0.34, 0.92, 0.79, 0.99, fur)
    b.oval(0, -0.14, -0.79, 0.5, 0.38, 0.81, snow)
    b.box(0, -0.045, -1.18, 0.31, 0.17, 0.23, ink)
    b.eyes(0.359, 0.086, -0.62, ice, 0.111)
    for (const s of sides) {
      b.beam([s * 0.23, 0.21, -0.25], [s * 0.416, 0.86, -0.26], 0.231, 0.014, 0x26304e)
      b.beam([s * 0.26, 0.31, -0.39], [s * 0.39, 0.713, -0.3], 0.118, 0.01, ice)
      b.beam([s * 0.176, -0.17, -0.97], [s * 0.178, -0.41, -0.98], 0.069, 0.005, boneWhite)
    }
  })
  const tail = piece(body, (b) => b.beam([0, 0, 0], [0, 0.08, 0.79], 0.156, 0.3, fur), 0, 0.12, 1.15)
  const brush = piece(
    tail,
    (b) => {
      b.beam([0, 0, 0], [0, 0.165, 0.58], 0.31, 0.245, snow)
      b.beam([0, 0.165, 0.55], [0, 0.44, 1.15], 0.26, 0.021, ice)
    },
    0,
    0.08,
    0.77,
  )
  const legs = sides.flatMap((s) =>
    sides.map((z) => {
      const leg = part(body, s * 0.33, -0.12, z * 0.88)
      const bend = z > 0 ? -0.24 : 0.12
      piece(leg, (b) => b.beam([0, 0.12, 0], [0, -0.42, bend], z > 0 ? 0.266 : 0.196, 0.12, fur))
      const paw = piece(
        leg,
        (b) => {
          b.beam([0, 0, 0], [0, -0.23, -bend], 0.13, 0.092, ink)
          b.beam([0, -0.21, -bend], [0, -0.43, -bend - 0.11], 0.1, 0.079, snow)
          b.oval(0, -0.438, -bend - 0.16, 0.28, 0.165, 0.416, snow, 6)
        },
        0,
        -0.42,
        bend,
      )
      return { s, z, leg, paw }
    }),
  )
  return finish(part(head, 0, 0, -1.2), [], ({ phase, gait, fast, t, bank }) => {
    body.rotation.x = Math.sin(phase) * gait * 0.106
    body.position.y += 0.022 * Math.sin(2 * t) + 0.15 * fast * Math.abs(Math.cos(phase))
    head.rotation.x = -body.rotation.x * 0.68 - 0.082 * fast
    tail.rotation.y = 0.42 * Math.sin(t * 4) + bank * 0.54
    brush.rotation.y = 0.38 * Math.sin(t * 4 - 0.7)
    brush.rotation.x = 0.23 * Math.cos(phase) * gait
    for (const { s, z, leg, paw } of legs) {
      const a = phase + s * (1.57 - fast * 1.3)
      leg.rotation.x = z * 0.78 * Math.sin(a) * gait
      paw.rotation.x = gait * (-0.37 + 0.47 * Math.cos(a) * z)
    }
  })
}
