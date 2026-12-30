import { part, piece, rig, halo, sides, boneWhite, gold, luminous } from './rig.ts'
export function celestialDragon() {
  const night = 0x211655,
    scale = 0x4344ae,
    turquoise = 0x54fff2,
    rose = 0xf778d3
  const { body, finish } = rig(12, 1.95, { legs: 0, wings: 0, segments: 8 }, (b, y, z) => {
    b.oval(0, y - 0.21, z, 1.33, 0.29, 1.01, gold)
    b.oval(0, y - 0.134, z, 1.22, 0.192, 1.07, 0xd13852)
    b.box(0, y - 0.053, z, 0.91, 0.106, 0.94, night)
  })
  const orbit = halo(body, 1.53, 0xffcf59, 30)
  orbit.position.set(0, 1.72, 0.76)
  orbit.rotation.x = Math.PI / 2
  const spine = Array.from({ length: 8 }, (_, i) => {
    const joint = part(body, 0, 0, (i - 3) * 0.909)
    joint.name = 'vertebra-' + i
    const r = [0.55, 0.56, 0.6, 0.682, 0.652, 0.55, 0.391, 0.264][i]
    piece(joint, (b) => {
      b.oval(0, 0, 0, r * 2, r * 2, 1.57, scale, 10)
      b.oval(0, -0.49 * r, 0, r * 1.61, r, 1.39, boneWhite)
      b.oval(0, 0, 0.17, r * 2.05, r * 2.044, 0.177, gold, 10)
      for (const s of sides) {
        b.beam([s * r * 0.78, 0, -0.39], [s * r * 1.05, 0.28, 0.65], 0.212, 0.02, night, 0.8)
        b.beam([s * r * 0.93, 0.09, -0.3], [s * r * 1.1, 0.28, 0.51], 0.094, 0.016, turquoise, 0.61)
      }
      if (i !== 3 && i !== 4) b.beam([0, r * 0.69, -0.23], [0, r + 0.58, 0.27], 0.207, 0.01, turquoise)
      if (i === 7)
        for (let j = -2; j <= 2; j++)
          b.beam(
            [0, 0, 0.14],
            [j * 0.37, 0.42, 2.31 - Math.abs(j) * 0.42],
            0.231,
            0.012,
            j % 2 ? rose : turquoise,
            0.42,
          )
    })
    piece(
      joint,
      (b) => {
        for (const s of sides)
          b.oval(s * r * 1.04, 0, 0.15, 0.128, 0.192, 0.19, i % 2 ? rose : turquoise, 5)
      },
      0,
      0,
      0,
      luminous,
    )
    return joint
  })
  const head = part(spine[0], 0, 0.084, -0.65)
  piece(head, (b) => {
    b.oval(0, 0.055, -0.32, 1.49, 1.22, 1.59, night)
    b.oval(0, -0.09, -1.11, 0.909, 0.736, 1.25, scale)
    b.oval(0, -0.29, -1.06, 0.936, 0.283, 1.41, boneWhite)
    b.oval(0, 0.1, -1.59, 0.89, 0.32, 0.458, gold)
    b.eyes(0.617, 0.16, -0.711, turquoise, 0.185)
    for (const s of sides) {
      b.beam([s * 0.23, 0.28, -0.92], [s * 0.91, 0.64, -0.36], 0.139, 0.056, gold)
      b.beam([s * 0.426, 0.463, -0.09], [s * 0.85, 1.16, 0.59], 0.165, 0.092, gold)
      b.beam([s * 0.85, 1.16, 0.59], [s * 0.946, 1.474, 1.42], 0.094, 0.01, gold)
      b.beam([s * 0.746, 1.013, 0.47], [s * 0.664, 1.71, 0.548], 0.102, 0.008, boneWhite)
      b.beam([s * 0.87, 1.16, 0.59], [s * 1.38, 1.33, 0.83], 0.078, 0.013, boneWhite)
      for (let j = 0; j < 5; j++)
        b.beam(
          [s * 0.56, 0.51 - j * 0.22, -0.41],
          [s * 1.03, 0.89 - 0.42 * j, 0.898],
          0.183,
          0.014,
          j % 2 ? turquoise : rose,
        )
    }
    b.beam([0, 0.37, -0.65], [0, 1.07, -0.21], 0.204, 0.028, rose)
    b.beam([0, -0.39, -1.448], [0, -0.99, -1.06], 0.175, 0.015, boneWhite)
  })
  const whiskers = sides.map((s) => {
    let parent = part(head, s * 0.29, 0.043, -1.59)
    return Array.from({ length: 5 }, (_, i) => {
      const joint = part(parent)
      piece(joint, (b) =>
        b.beam([0, 0, 0], [s * 0.409, 0, 0.35], 0.045 - i * 0.006, 0.039 - i * 0.006, gold),
      )
      parent = part(joint, s * 0.409, 0, 0.35)
      return joint
    })
  })
  return finish(
    part(head, 0, -0.13, -1.65),
    sides.map((s) => part(spine[7], s * 0.68, 0.39, 1.5)),
    ({ t, fast, bank }) => {
      body.position.y += 0.166 * Math.sin(t * 2.3)
      orbit.rotation.y = t * 0.41
      for (let i = 0; i < 8; i++) {
        const k = i - 3,
          a = t * 3.14 - k * 0.81
        const amp = 0.28 + 0.079 * Math.abs(k)
        spine[i].position.y = amp * (Math.sin(a) - Math.sin(t * 3.14)) + (k < 0 ? -0.192 * k : 0)
        spine[i].position.x = (0.43 - fast * 0.24) * (Math.cos(a) - Math.cos(t * 3.14)) - k * bank * 0.31
        spine[i].rotation.x = 0.23 * Math.cos(a)
        spine[i].rotation.y = 0.29 * Math.sin(a)
      }
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 5; i++) {
          whiskers[j][i].rotation.x = 0.57 * Math.cos(4 * t - i * 0.97)
          whiskers[j][i].rotation.y = (j ? 1 : -1) * (0.31 * Math.sin(t * 3 - i * 0.6) - 0.17)
        }
    },
  )
}
