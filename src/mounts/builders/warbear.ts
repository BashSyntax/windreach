import { part, piece, rig, sides, ink, gold, boneWhite } from './rig.ts'
export function warbear() {
  const fur = 0x492e37,
    basalt = 0x24233c,
    armour = 0x484161,
    ruby = 0xe13b3c
  const { body, finish } = rig(5, 1.32, { legs: 4, wings: 0, segments: 0 }, (b, y, z) => {
    b.box(0, y - 0.16, z, 1.43, 0.294, 1.1, basalt)
    b.box(0, y - 0.086, z, 1.2, 0.172, 0.97, ruby)
    b.box(0, y - 0.174, z, 1.46, 0.046, 1.14, gold)
  })
  piece(body, (b) => {
    b.oval(0, -0.04, 0.28, 1.79, 1.36, 2.63, fur)
    b.oval(0, 0.13, -0.92, 2.1, 1.58, 1.28, fur)
    b.oval(0, 0.08, 1.63, 0.49, 0.38, 0.42, fur)
    b.box(0, 1.14, 1.04, 1.38, 1.41, 0.23, basalt)
    b.box(0, 1.18, 0.89, 1.17, 1.26, 0.1, ruby)
    for (let j = -2; j <= 2; j++)
      b.beam([j * 0.25, 1.65, 1.04], [j * 0.39, 2.23 - 0.17 * Math.abs(j), 1.13], 0.171, 0.014, gold)
    for (const s of sides) {
      b.box(s * 0.696, 1.26, 0.83, 0.135, 1.13, 0.48, armour)
      b.box(s * 0.693, 1.22, 0.32, 0.142, 0.079, 1.19, gold)
      b.oval(s * 0.91, 0.32, -0.92, 0.89, 0.98, 1.09, armour)
      for (let j = -1; j <= 1; j++)
        b.beam([s * 1.16, 0.53, -0.91 + j * 0.25], [s * 1.49, 0.94, -0.91 + j * 0.49], 0.15, 0.01, gold)
    }
  })
  const head = part(body, 0, 0.11, -1.43)
  piece(head, (b) => {
    b.oval(0, 0.06, -0.28, 1.41, 1.2, 1.18, fur)
    b.oval(0, -0.09, -0.884, 0.92, 0.54, 0.64, 0xbe8156)
    b.oval(0, 0.031, -1.138, 0.51, 0.26, 0.25, ink)
    b.eyes(0.46, 0.213, -0.7, 0xffaa30, 0.133)
    for (const s of sides) {
      b.oval(s * 0.467, 0.601, -0.22, 0.416, 0.44, 0.29, fur)
      b.oval(s * 0.467, 0.611, -0.274, 0.281, 0.296, 0.24, 0xb96649)
      b.beam([s * 0.32, -0.14, -1], [s * 0.35, -0.514, -1.02], 0.086, 0.01, boneWhite)
      b.beam([s * 0.11, 0.245, -0.8], [s * 0.63, 0.435, -0.64], 0.096, 0.14, basalt)
    }
  })
  const paws = sides.flatMap((s) =>
    sides.map((z) => {
      const size = z < 0 ? 0.88 : 0.68
      const arm = piece(
        body,
        (b) => {
          b.oval(0, -0.4, 0, size, 1.26, 0.87, fur)
          b.oval(0, -0.73, 0, size + 0.04, 0.42, 0.81, basalt)
          b.oval(0, -0.85, 0, size + 0.06, 0.102, 0.83, gold)
          b.oval(0, -1.047, -0.08, size, 0.42, 0.86, fur)
          for (let j = -1; j <= 1; j++)
            b.beam([j * 0.2, -1.04, -0.34], [j * 0.21, -1.219, -0.74], 0.101, 0.014, boneWhite)
        },
        s * (z < 0 ? 0.83 : 0.54),
        -0.061,
        z < 0 ? -0.94 : 1.03,
      )
      return { arm, s, z }
    }),
  )
  return finish(part(head, 0, 0, -1.24), [], ({ phase, t, gait, fast, cast }) => {
    const a = phase * 0.72
    body.rotation.z = 0.095 * gait * Math.sin(a)
    body.position.y += 0.032 * Math.sin(t * 2.6) + 0.13 * gait * Math.abs(Math.cos(a)) - (cast ? 0.12 : 0)
    head.rotation.x = 0.083 * Math.sin(t * 3) + fast * 0.14 * Math.sin(2 * a)
    for (const { s, z, arm } of paws)
      arm.rotation.x = gait * z * 0.57 * Math.sin(a + s * (1.45 - fast * 0.77))
  })
}
