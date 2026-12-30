import { rig, part, piece, ink, gold, boneWhite, leather, sides } from './rig.ts'
export function tuskboar() {
  const pelt = 0x823c29,
    iron = 0x474457,
    bronze = 0xd78942
  const { body, finish } = rig(1, 0.94, { legs: 4, wings: 0, segments: 0 }, (b, y, z) => {
    b.box(0, y - 0.09, z, 1.08, 0.18, 0.93, leather)
    b.box(0, y - 0.125, z, 1.22, 0.06, 0.97, bronze)
  })
  piece(body, (b) => {
    b.oval(0, 0, 0, 1.51, 1.09, 2.19, pelt)
    for (const s of sides) {
      for (const z of [-0.38, 0.57])
        b.beam([s * 0.5, 0.48, z], [s * 0.72, -0.38, z - 0.15], 0.123, 0.102, leather)
      b.box(s * 0.746, 0.025, -0.46, 0.12, 0.22, 0.22, gold)
      b.oval(s * 0.55, 0.08, -0.72, 0.68, 0.95, 0.91, iron)
      for (let j = 0; j < 3; j++) b.box(s * 0.868, 0.22 - j * 0.15, -0.72, 0.07, 0.067, 0.53, bronze)
    }
    for (let i = 0; i < 4; i++)
      b.beam([0, 0.37, 0.63 + 0.1 * i], [0, 0.74 - i * 0.1, 0.92 + i * 0.1], 0.16, 0.015, ink)
    b.beam([0, 0.05, 0.98], [0, 0.34, 1.34], 0.1, 0.06, 0xc97254)
  })
  const face = part(body, 0, 0.08, -0.92)
  piece(face, (b) => {
    b.oval(0, 0.04, -0.25, 1.27, 1.08, 1.26, pelt)
    b.eyes(0.533, 0.14, -0.53, 0xffbc4b, 0.12)
    b.oval(0, -0.17, -0.83, 0.81, 0.56, 0.58, iron)
    b.box(0, -0.16, -1.13, 0.61, 0.34, 0.11, bronze)
    b.beam([0, 0.49, -0.22], [0, 0.06, -0.95], 0.42, 0.2, iron, 0.49)
    for (let j = 0; j < 6; j++)
      b.beam(
        [0, 0.39, -j * 0.095],
        [0, 1.02 - 0.061 * j, 0.37 - 0.11 * j],
        0.185,
        0.027,
        j % 2 ? ink : 0x331b2e,
      )
    for (const s of sides) {
      b.box(s * 0.163, -0.16, -1.19, 0.105, 0.16, 0.03, ink)
      b.beam([s * 0.37, 0.24, -0.1], [s * 0.79, 0.68, 0.06], 0.22, 0.01, 0x4f2521)
      b.beam([s * 0.29, -0.31, -0.77], [s * 0.76, -0.27, -1.07], 0.167, 0.134, boneWhite)
      b.beam([s * 0.76, -0.27, -1.07], [s * 0.88, 0.14, -1.18], 0.14, 0.093, boneWhite)
      b.beam([s * 0.88, 0.14, -1.18], [s * 0.81, 0.53, -1.18], 0.094, 0.007, 0xfffcde)
      b.oval(s * 0.57, -0.282, -0.96, 0.26, 0.34, 0.32, gold)
    }
  })
  const legs = sides.flatMap((s) =>
    sides.map((z) => {
      const leg = piece(
        body,
        (b) => {
          b.oval(0, -0.17, 0, 0.5, 0.48, 0.52, pelt)
          b.box(0, -0.405, 0, 0.374, 0.32, 0.39, iron)
          b.box(0, -0.49, 0, 0.405, 0.075, 0.43, bronze)
          b.box(0, -0.613, -0.04, 0.37, 0.17, 0.49, ink)
        },
        s * 0.48,
        -0.24,
        z * 0.66,
      )
      return { leg, sign: s * z }
    }),
  )
  return finish(part(face, 0, -0.1, -1.2), [], ({ t, phase, gait, fast }) => {
    body.position.y += 0.014 * Math.sin(3 * t) + 0.065 * gait * Math.abs(Math.sin(phase * 1.29))
    face.position.z = -0.92 - fast * 0.18 + Math.cos(phase * 2.58) * 0.05 * gait
    face.rotation.x = 0.07 * Math.cos(3 * t) + gait * 0.18 * Math.sin(phase * 2.58)
    for (const { leg, sign } of legs) leg.rotation.x = 0.66 * sign * gait * Math.cos(phase * 1.29)
  })
}
