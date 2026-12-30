import { part, piece, rig, ink, sides, gold, luminous } from './rig.ts'
export function salamander() {
  const basalt = 0x392035,
    coal = 0x251a2b,
    lava = 0xff4722,
    flare = 0xffaf24
  const { body, finish } = rig(4, 0.63, { legs: 4, wings: 0, segments: 8 }, (b, y, z) => {
    b.oval(0, y - 0.14, z, 1.27, 0.21, 0.89, 0xa13b1b)
    b.box(0, y - 0.06, z, 1.04, 0.12, 0.72, coal)
    for (const s of sides) b.beam([s * 0.44, 0.44, z + 0.33], [s * 0.64, -0.11, z + 0.29], 0.1, 0.082, gold)
  })
  piece(body, (b) => {
    b.oval(0, 0, 0, 1.35, 0.72, 2.6, basalt)
    for (const s of sides)
      for (let j = 0; j < 6; j++)
        b.oval(s * 0.59, 0.035, j * 0.31 - 0.76, 0.186, 0.19, 0.27, j % 2 ? lava : flare, 5)
  })
  const front = part(body, 0, 0, -0.85)
  piece(front, (b) => {
    b.oval(0, 0, -0.45, 1.32, 0.75, 1.25, basalt)
    b.oval(0, -0.085, -1.17, 1.1, 0.44, 1.09, coal)
    b.oval(0, -0.146, -1.35, 1.03, 0.064, 0.8, lava)
    b.eyes(0.566, 0.115, -0.82, flare, 0.15)
    for (const s of sides)
      for (let j = 0; j < 6; j++) {
        const a = 0.32 * j
        b.beam(
          [s * 0.4 * Math.sin(a), 0.24 * Math.cos(a), -0.48],
          [s * 1.15 * Math.sin(a), 0.82 * Math.cos(a), 0.13],
          0.255,
          0.022,
          j % 2 ? lava : 0x9c261c,
        )
      }
  })
  piece(
    front,
    (b) => {
      for (const s of sides)
        for (let j = 1; j <= 5; j++) {
          const a = 0.32 * j
          b.beam(
            [s * 0.83 * Math.sin(a), 0.59 * Math.cos(a), -0.16],
            [s * 1.23 * Math.sin(a), 0.91 * Math.cos(a), 0.14],
            0.114,
            0.013,
            flare,
          )
        }
    },
    0,
    0,
    0,
    luminous,
  )
  const legs = sides.flatMap((s) =>
    sides.map((z) => {
      const elbow = part(z < 0 ? front : body, s * 0.47, -0.04, z < 0 ? 0.04 : 0.83)
      piece(elbow, (b) => b.beam([0, 0, 0], [s * 0.59, -0.12, z * 0.29], 0.181, 0.149, basalt))
      const foot = piece(
        elbow,
        (b) => {
          b.beam([0, 0, 0], [s * 0.15, -0.36, -z * 0.34], 0.155, 0.12, ink)
          for (let j = -1; j <= 1; j++)
            b.beam(
              [s * 0.15, -0.34, -z * 0.34],
              [s * (0.32 + j * 0.15), -0.45, -z * 0.34 - 0.29 + j * 0.07],
              0.083,
              0.018,
              flare,
            )
        },
        s * 0.59,
        -0.12,
        z * 0.29,
      )
      return { s, z, elbow, foot }
    }),
  )
  let parent = part(body, 0, 0, 0.84)
  const tail = Array.from({ length: 8 }, (_, i) => {
    const w = 0.54 - i * 0.06
    const link = part(parent, 0, 0, i ? 0.45 : 0)
    piece(link, (b) => {
      b.beam([0, 0, 0], [0, 0, 0.51], w, w - 0.052, basalt, 0.66)
      b.beam([0, w * 0.41, 0], [0, w * 1.32, 0.34], w * 0.47, 0.01, i % 2 ? lava : flare)
      b.oval(0, 0, 0.39, w * 1.93, w * 1.26, 0.067, lava)
    })
    parent = link
    return link
  })
  return finish(part(front, 0, -0.13, -1.71), [], ({ phase, gait, t, bank }) => {
    const wave = t * 2 + phase * 0.5
    body.rotation.y = 0.088 * gait * Math.sin(phase)
    front.rotation.y = 0.19 * Math.sin(phase + 0.67) * gait + 0.045 * Math.sin(t)
    for (let i = 0; i < tail.length; i++) {
      tail[i].rotation.y = (0.18 + 0.105 * gait) * Math.sin(wave - 0.67 * i) + bank * 0.084
      tail[i].rotation.x = 0.019 * Math.sin(wave - 0.6 * i)
    }
    for (const { s, z, elbow, foot } of legs) {
      elbow.rotation.y = s * z * Math.sin(phase) * 0.44 * gait
      elbow.rotation.z = 0.27 * s * Math.max(0, s * z * Math.cos(phase)) * gait
      foot.rotation.y = -elbow.rotation.y * 0.64
    }
  })
}
