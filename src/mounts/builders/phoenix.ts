import { part, piece, rig, sides, gold, boneWhite, luminous } from './rig.ts'
export function phoenix() {
  const core = 0xffecab,
    flame = 0xff8523,
    scarlet = 0xd61e40,
    violet = 0x8427d1,
    shade = 0x421271
  const { body, finish } = rig(7, 1.81, { legs: 0, wings: 2, segments: 3 }, (b, y, z) => {
    b.oval(0, y - 0.233, z, 1.35, 0.383, 1.52, shade)
    b.oval(0, y - 0.127, z, 1.14, 0.254, 1.12, gold)
  })
  piece(body, (b) => {
    b.oval(0, 0.04, 0.04, 1.49, 1.37, 3.62, scarlet)
    b.oval(0, 0.236, -0.86, 1.41, 1.51, 1.879, flame)
    b.beam([0, 0.42, -1.13], [0, 1.136, -1.88], 0.645, 0.34, core)
    for (const s of sides)
      for (let j = 0; j < 6; j++) {
        b.beam(
          [s * 0.329, 0.84 - j * 0.218, -1.46],
          [s * 0.715, 0.76 - j * 0.192, -0.56],
          0.19,
          0.017,
          j % 2 ? flame : core,
        )
      }
  })
  const head = part(body, 0, 1.06, -1.79)
  piece(head, (b) => {
    b.oval(0, 0.202, -0.19, 0.932, 0.94, 1.092, core)
    b.beam([0, 0.21, -0.649], [0, 0.039, -1.45], 0.248, 0.012, gold)
    b.eyes(0.389, 0.219, -0.426, violet, 0.129)
    for (let j = -2; j <= 2; j++) {
      b.beam([j * 0.123, 0.46, -0.19], [j * 0.316, 1.526 - 0.23 * Math.abs(j), 0.69], 0.14, 0.019, scarlet)
      b.beam([j * 0.123, 0.51, -0.261], [j * 0.28, 1.4 - 0.23 * Math.abs(j), 0.45], 0.089, 0.007, gold)
    }
  })
  const wings = sides.map((s) => {
    const arm = part(body, s * 0.793, 0.19, -1.426)
    const wrist = part(arm, s * 1.89, 0.41, 0.12)
    for (let j = 0; j < 3; j++) {
      const colors = [violet, scarlet, core],
        tips = [shade, flame, 0xffffff]
      piece(arm, (b) => {
        for (let i = 0; i < 9; i++) {
          const x = i * 0.209
          b.beam(
            [s * x, 0.202 * x + 0.12 * j, 0],
            [
              s * (x + (i < 4 ? 0.19 : 0.53)),
              0.16 * x + 0.11 * j,
              i < 4 ? 0.21 + i * 0.036 : 2.02 - j * 0.56,
            ],
            0.237,
            0.022,
            colors[j],
            0.36,
          )
        }
      })
      piece(wrist, (b) => {
        for (let i = 0; i < 11; i++) {
          const x = 3.97 - 0.226 * i - 0.72 * j,
            z = i * 0.228 + 0.16 + 0.034 * i * i * 0.36
          const end: [number, number, number] = [s * x, 0.11 * j - 0.15 * i, z]
          b.beam([0, 0.12 * j, i * (0.18 - j * 0.049)], end, 0.327, 0.018, colors[j], 0.25)
          b.beam([s * x * 0.74, 0.11 * j - 0.15 * i + 0.065, z * 0.89], end, 0.125, 0.015, tips[j], 0.28)
        }
      })
    }
    return { arm, wrist, s }
  })
  const plumes = [-1, 0, 1].map((s) => {
    let next = part(body, s * 0.36, 0, 1.27)
    return Array.from({ length: 7 }, (_, i) => {
      const link = next
      const length = s ? 0.58 : 0.735
      piece(
        link,
        (b) => {
          b.beam(
            [0, 0, -0.08],
            [0, 0, length + 0.05],
            i === 6 ? 0.294 : 0.229,
            i === 6 ? 0.018 : 0.222,
            i < 2 ? scarlet : violet,
            0.32,
          )
          b.beam(
            [0, 0.074, -0.07],
            [0, 0.074, length + 0.025],
            0.096,
            i === 6 ? 0.005 : 0.093,
            i === 5 ? boneWhite : gold,
            0.37,
          )
          if (i === 5) b.oval(0, 0.07, length * 0.51, 0.384, 0.106, 0.516, flame)
        },
        0,
        0,
        0,
        luminous,
      )
      next = part(link, 0, 0, length)
      return link
    })
  })
  return finish(
    part(head, 0, 0, -1.32),
    wings.map((w) => part(w.wrist, w.s * 3.87, 0, 0)),
    ({ t, bank, fast }) => {
      const beat = 4.37 * t
      body.position.y += 0.24 + 0.199 * Math.sin(beat - 0.49)
      head.rotation.x = 0.12 * Math.sin(beat + 0.54)
      for (const { s, arm, wrist } of wings) {
        arm.rotation.z = s * (0.29 + (0.52 - 0.24 * fast) * Math.cos(beat))
        wrist.rotation.z = s * (0.32 * Math.cos(beat - 0.85) - 0.08)
        arm.rotation.y = -s * (0.055 + 0.085 * fast)
        wrist.rotation.y = -s * (0.125 + 0.345 * fast)
      }
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 7; i++) {
          const link = plumes[j][i]
          link.rotation.x = 0.18 * Math.sin(beat - i * 0.67 + j * 0.65) - fast * 0.034
          link.rotation.y = (i ? 0 : (j - 1) * 0.31) + 0.088 * Math.cos(t * 3 - i * 0.7 + j) - bank * 0.136
        }
    },
  )
}
