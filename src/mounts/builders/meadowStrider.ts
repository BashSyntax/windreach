import { rig, part, piece, gold, ink, sides, boneWhite, leather } from './rig.ts'

export function meadowStrider() {
  const saffron = 0xf49a28,
    honey = 0xffcc43,
    teal = 0x208e86,
    red = 0xd54035
  const { body, finish } = rig(0, 1.38, { legs: 2, wings: 2, segments: 0 }, (b, y, z) => {
    b.oval(0, y - 0.17, z, 1.09, 0.26, 1.02, teal)
    b.box(0, y - 0.067, z, 0.87, 0.134, 0.76, leather)
    for (const s of sides) b.beam([s * 0.48, 0.42, -0.23], [s * 0.46, 0.61, -0.47], 0.07, 0.045, gold)
  })
  piece(body, (b) => {
    b.oval(0, 0, 0, 1.16, 1.1, 1.81, saffron)
    b.oval(0, -0.06, -0.53, 1.04, 0.94, 1.06, boneWhite)
    for (let j = -4; j <= 4; j++) {
      const z = 2.15 - 0.14 * Math.abs(j)
      b.beam(
        [j * 0.075, 0.06, 0.54],
        [j * 0.275, 0.72 - 0.05 * Math.abs(j), z],
        0.25,
        0.048,
        j % 2 ? teal : honey,
        0.42,
      )
      b.beam(
        [j * 0.165, 0.43, z - 0.55],
        [j * 0.28, 0.74 - 0.05 * Math.abs(j), z + 0.02],
        0.12,
        0.018,
        j % 2 ? 0x2f5362 : red,
        0.48,
      )
    }
  })
  const neck = part(body, 0, 0.12, -0.88)
  piece(neck, (b) => {
    b.beam([0, 0, 0], [0, 0.46, -0.44], 0.42, 0.3, honey)
    b.beam([0, 0.39, -0.43], [0, 1.05, -0.28], 0.29, 0.25, saffron)
    b.oval(0, 0.57, -0.37, 0.6, 0.12, 0.63, teal)
    b.oval(0, 1.21, -0.44, 0.77, 0.74, 0.92, honey)
    b.eyes(0.35, 1.29, -0.6, 0x61feed, 0.13)
    b.beam([0, 1.15, -0.75], [0, 1.08, -1.47], 0.285, 0.02, 0xda5920, 0.68)
    b.beam([0, 1.04, -0.74], [0, 1.05, -1.34], 0.2, 0.03, ink, 0.42)
    for (let j = -1; j <= 1; j++)
      b.beam([j * 0.14, 1.45, -0.44], [j * 0.32, 2 - 0.21 * Math.abs(j), -0.28], 0.135, 0.015, red)
  })
  const limbs = sides.map((s) => {
    const hip = part(body, s * 0.29, -0.23, 0.17)
    piece(hip, (b) => {
      b.oval(0, -0.15, -0.08, 0.48, 0.55, 0.59, saffron)
      b.beam([0, -0.21, -0.15], [0, -0.61, 0.24], 0.135, 0.088, 0x883d27)
    })
    const hock = part(hip, 0, -0.61, 0.24)
    piece(hock, (b) => {
      b.beam([0, 0, 0], [0, -0.45, -0.29], 0.104, 0.07, 0xd77b23)
      b.oval(0, -0.09, -0.06, 0.24, 0.105, 0.24, gold)
      for (let j = -1; j <= 1; j++)
        b.beam([0, -0.45, -0.29], [j * 0.2, -0.515, -0.72 + 0.1 * Math.abs(j)], 0.093, 0.025, ink)
    })
    const wing = piece(
      body,
      (b) => {
        for (let j = 0; j < 5; j++)
          b.beam(
            [0, -j * 0.09, -0.08],
            [s * (0.18 + 0.035 * j), -0.25 - j * 0.078, 1 - 0.1 * j],
            0.185,
            0.026,
            j === 4 ? teal : j % 2 ? saffron : honey,
            0.66,
          )
      },
      s * 0.49,
      0.08,
      -0.51,
    )
    return { s, hip, hock, wing }
  })
  return finish(
    part(neck, 0, 1, -1.4),
    limbs.map((l) => part(l.wing, 0, 0, 1)),
    ({ phase, gait, fast, t, air }) => {
      body.position.y += 0.025 * Math.sin(3 * t) + gait * 0.14 * Math.abs(Math.cos(phase))
      neck.rotation.x = 0.065 * Math.sin(t * 2) + 0.16 * gait * Math.cos(2 * phase)
      for (const { s, hip, hock, wing } of limbs) {
        hip.rotation.x = s * gait * 0.75 * Math.sin(phase)
        hock.rotation.x = -0.87 * gait * Math.max(0, s * Math.cos(phase)) - 0.46 * air
        wing.rotation.y = s * (0.09 + Math.max(fast, air) * (0.91 + 0.23 * Math.sin(t * 19)))
        wing.rotation.z = s * air * 0.6
      }
    },
  )
}
