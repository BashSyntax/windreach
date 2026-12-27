import { socket, saddles } from './saddle.ts'
import { Group } from 'three'
import { bone, part } from './mesh.ts'

export function groundMount(id: number) {
  const root = new Group(),
    torso = part(root, 0, 1.03)
  const [coat, trim] = [
    [0xb9592c, 0xffe2aa],
    [0x693631, 0x361f1e],
    [0xc08445, 0xffeeca],
    [0x324866, 0x90eaff],
    [0x253144, 0xa8bccd],
    [0x614964, 0xffba35],
  ][id]
  const boar = id === 1,
    stag = id === 2,
    wolf = id === 3,
    steel = id === 4,
    ram = id === 5
  const broad = boar || ram,
    low = boar || wolf,
    width = broad ? 1.13 : wolf ? 0.74 : 0.85
  bone(torso, (b) => {
    b.box(0, 0, 0, width, broad ? 0.93 : 0.74, 1.94, coat)
    b.box(0, saddles[id].y - 0.1, 0, width + 0.1, 0.2, 0.88, 0x492532)
    b.box(0, 0.24, 0, width + 0.12, 0.1, 0.93, 0xf5ad48)
    for (const s of [-1, 1]) {
      b.box(s * width * 0.51, 0.08, 0, 0.08, 0.45, 0.18, 0x713928)
      if (steel || ram)
        for (let j = 0; j < 3; j++)
          b.box(
            s * width * 0.51,
            0.2 - j * 0.14,
            -0.7,
            0.12,
            0.18,
            0.6 - j * 0.08,
            j === 2 ? 0xffcf60 : trim,
          )
      if (wolf || stag)
        for (let j = 0; j < 3; j++)
          b.box(s * width * 0.49, 0.1 - j * 0.09, 0.4 + j * 0.16, 0.07, 0.11, 0.1, trim)
    }
  })
  const neck = bone(
    torso,
    (b) => {
      b.box(0, 0, 0, 0.54, low ? 0.52 : 0.94, 0.58, coat)
      if (!low) b.box(0, 0.1, 0.3, 0.26, 1, 0.17, trim)
      b.box(0, 0.24, -0.18, 0.65, 0.61, 0.77, steel ? trim : coat)
      b.box(0, 0.09, -0.67, boar ? 0.63 : 0.42, 0.34, 0.42, stag ? coat : trim)
      b.box(0, 0.13, -0.9, 0.36, 0.17, 0.08, 0x241926)
      for (const s of [-1, 1]) {
        b.box(s * 0.32, 0.3, -0.37, 0.065, 0.09, 0.14, wolf ? trim : 0x171120)
        b.box(s * 0.23, 0.62, 0, 0.15, wolf ? 0.44 : 0.29, 0.19, coat)
        if (boar) b.box(s * 0.34, 0.13, -0.73, 0.12, 0.44, 0.13, 0xffedcb)
        if (stag)
          for (let j = 0; j < 5; j++) {
            b.box(s * (0.27 + j * 0.135), 0.56 + j * 0.145, 0.05 + j * 0.05, 0.2, 0.22, 0.14, trim)
            if (j % 2)
              b.box(s * (0.27 + j * 0.135), 0.8 + j * 0.145, 0.05 + j * 0.05, 0.105, 0.35, 0.12, trim)
          }
        if (ram)
          for (let j = 0; j < 13; j++) {
            const angle = j * 0.43,
              r = 0.42 - 0.017 * j
            b.box(
              s * (0.34 + j * 0.018),
              0.28 + Math.cos(angle) * r,
              Math.sin(angle) * r - 0.13,
              0.22,
              0.2,
              0.21,
              trim,
            )
          }
      }
    },
    0,
    low ? 0.16 : 0.54,
    -0.92,
  )
  const tail = bone(
    torso,
    (b) => {
      for (let j = 0; j < 4; j++)
        b.box(0, -j * 0.16, j * (wolf ? 0.19 : 0.08), wolf ? 0.32 : 0.21, 0.27, 0.32, trim)
    },
    0,
    0.18,
    0.94,
  )
  const legs = [-1, 1].flatMap((s) =>
    [-1, 1].map((z) => {
      const upper = bone(
        torso,
        (b) => b.box(0, -0.21, 0, broad ? 0.34 : 0.24, 0.52, 0.32, coat),
        s * width * 0.35,
        -0.13,
        z * 0.63,
      )
      const lower = bone(
        upper,
        (b) => {
          b.box(0, -0.19, 0, 0.18, 0.42, 0.21, steel ? trim : coat)
          b.box(0, -0.38, -0.04, 0.22, 0.16, 0.29, wolf ? trim : 0x261f2b)
        },
        0,
        -0.44,
      )
      return { upper, lower, s, z }
    }),
  )
  let phase = 0
  function animate(t: number, speed: number, dt: number) {
    const stride = Math.min(1, speed / 7),
      old = phase
    phase += dt * speed * (boar ? 1.53 : stag ? 1.1 : 1.26)
    torso.position.y = 1.03 + Math.sin(t * 3) * 0.012 + stride * Math.abs(Math.sin(phase)) * 0.095
    neck.rotation.x = 0.065 * Math.sin(t * 2) + stride * 0.12 * Math.cos(2 * phase)
    tail.rotation.y = 0.52 * Math.sin(t * 4 + phase)
    for (const { upper, lower, s, z } of legs) {
      const angle = phase + (wolf && speed > 8 ? z * 1.57 + s * 0.32 : s * z * 1.57)
      upper.rotation.x = Math.sin(angle) * stride * 0.67
      lower.rotation.x = Math.max(0, Math.cos(angle)) * stride * z * 0.57
    }
    return speed > 7 && Math.floor(old / Math.PI) !== Math.floor(phase / Math.PI)
  }
  return { root, animate, saddleSocket: socket(torso, id) }
}
