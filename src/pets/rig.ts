import * as T from 'three'
import { Batch, disposeTree, part } from '../world/mesh.ts'
import type { PetId } from '../pets.ts'

// Voxel coordinates face +Z. Each moving cluster is a single indexed buffer.
// Shoulder roots and hip blocks extend inside the torso through the entire swing.
const brass = 0xe6a447,
  gold = 0xffdc78,
  ink = 0x21172d,
  ivory = 0xfff3db
const sides = [-1, 1]
export function petRig(id: PetId) {
  const root = new T.Group(),
    body = part(root)
  root.name = 'companion:' + id
  body.scale.setScalar(id === 'golem' ? 0.069 : 0.064)
  const lit = new T.MeshLambertMaterial({ vertexColors: true })
  const light = new T.MeshBasicMaterial({ vertexColors: true })
  const motion: ((t: number, pace: number, dive: number) => void)[] = []
  function cluster(parent: T.Object3D, build: (b: Batch) => void, glow = false) {
    const b = new Batch()
    build(b)
    const mesh = b.mesh(glow ? light : lit, false)
    parent.add(mesh)
    return mesh
  }
  function halo(parent: T.Object3D, x: number, y: number, z: number, color: number, size: number) {
    const data = new Uint8Array(32 * 32 * 4)
    for (let i = 0; i < 1024; i++) {
      const r = Math.hypot((i % 32) - 15.5, Math.floor(i / 32) - 15.5) / 16
      data.set([255, 255, 255, Math.round(178 * Math.max(0, 1 - r) ** 2)], 4 * i)
    }
    const texture = new T.DataTexture(data, 32, 32)
    texture.magFilter = T.LinearFilter
    texture.needsUpdate = true
    const sprite = new T.Sprite(
      new T.SpriteMaterial({ map: texture, color, blending: T.AdditiveBlending, depthWrite: false }),
    )
    sprite.position.set(x, y, z)
    parent.add(sprite)
    motion.push((t) => sprite.scale.setScalar(size * (1 + 0.12 * Math.sin(6 * t))))
  }
  const head = part(body, 0, 3, 3)
  const fox = id === 'kitsune'
  if (id === 'ember' || fox) {
    const hide = fox ? 0x524394 : 0xb52d25,
      bright = fox ? 0x9c89ed : 0xf76430,
      chest = fox ? 0xd8efff : 0xffbe62
    cluster(body, (b) => {
      b.box(0, 0, -1, 8, 7, 11, hide)
      b.box(0, 0, -5, 6, 6, 5, bright)
      b.box(0, -1, 2, 7, 6, 6, chest)
      b.box(0, 1, 2, 9, 2.5, 6, fox ? ivory : brass)
      b.box(0, 0, 5.1, 2, 2, 1, gold)
      if (!fox) for (let i = 0; i < 3; i++) b.box(0, 4 - i * 0.3, -i * 2.6, 2, 2, 2, 0xff8921)
    })
    cluster(head, (b) => {
      b.box(0, 2, 2, 11, 8, 8, bright)
      b.box(0, 0, 3, 10, 5, 7, hide)
      b.box(0, -0.5, 6, fox ? 5 : 7, 3.6, 4, chest)
      b.box(0, 0.6, 7, fox ? 4 : 7, 2, 3, fox ? ivory : bright)
      if (fox) b.box(0, 1, 8.5, 2, 1.5, 1.2, ink)
      for (const s of sides) {
        b.box(s * 3.3, 2, 6.3, 2.5, 3.7, 1.1, ink)
        b.box(s * 3, 2.9, 7, 1.1, 1, 0.6, ivory)
        b.box(s * 3.4, 1.05, 6.97, 1.5, 1.15, 0.55, fox ? 0x51fcff : gold)
        b.box(s * 3.4, 4.35, 6.1, 3.5, 1.2, 1.4, fox ? ivory : 0xff8e37)
        b.box(s * 5.1, 0, 2.6, 2.7, 2.1, 5, fox ? ivory : 0xf58d3b)
        b.box(s * 5.8, 1.4, -0.5, 2.4, 2, 4, fox ? chest : hide)
        if (fox) {
          b.box(s * 4, 6.7, 1, 4, 5.4, 3.2, hide)
          b.box(s * 4.8, 9, 1, 2.5, 4, 2.5, hide)
          b.box(s * 4.1, 7.1, 2.55, 2.4, 3.2, 0.6, 0xff94c7)
          b.box(s * 5, 11, 1, 2, 1.4, 2, 0x96fffa)
        } else {
          b.box(s * 3.8, 6, 0.3, 3, 3, 3, brass)
          b.box(s * 4, 7.5, -0.8, 2.4, 3, 3, 0xffdd9b)
          b.box(s * 4.1, 9, -2, 1.6, 2.4, 2, ivory)
          b.box(s * 2.15, 1.15, 8.55, 1, 0.8, 0.5, ink)
          b.box(s * 2.6, -1, 8.1, 1.2, 1.75, 0.8, ivory)
        }
      }
    })
    for (const s of sides)
      for (const f of sides) {
        const leg = part(body, s * 2.85, -1, f * 3.5 - 1)
        cluster(leg, (b) => {
          b.box(0, -1.6, 0, 3, 5, 3.6, hide)
          b.box(0, -3.9, 0, 2.6, 2, 3, fox ? ink : bright)
          b.box(0, -5, 0.45, 3, 1.8, 4, chest)
        })
        motion.push((t, pace, dive) => {
          leg.rotation.x = fox
            ? s * f * Math.sin(t * 15) * pace * 0.55 - dive * 0.4
            : 0.32 + 0.15 * Math.sin(t * 5 + s * f)
        })
      }
    if (fox) {
      for (const s of [-1, 0, 1]) {
        const tail = part(body, 0, 0, -5)
        cluster(tail, (b) => {
          b.box(0, 1, -2, 4, 4, 6, hide)
          b.box(0, 3, -5, 4.6, 5, 5, bright)
          b.box(0, 5, -7, 5, 6, 5, 0xcbd8ff)
        })
        cluster(
          tail,
          (b) => {
            b.box(0, 7, -8, 4.5, 5, 4.5, 0x42d8ef)
            b.box(0, 9, -9, 3, 4, 3, 0x8cfff4)
            b.box(0, 11, -9, 1.8, 2, 2, 0xf1ffff)
          },
          true,
        )
        motion.push((t) => {
          tail.rotation.y = s * 0.76 + 0.12 * Math.sin(t * 3 + s)
          tail.rotation.x = 0.11 - Math.abs(s) * 0.54 + 0.13 * Math.cos(t * 4 + s)
        })
      }
      halo(body, 0, 9, -14, 0x31eaff, 21)
    } else {
      const tail = part(body, 0, 0, -5)
      cluster(tail, (b) => {
        b.box(0, -0.45, -2, 5, 4, 6, hide)
        b.box(0, -0.6, -6, 3.4, 3, 5, bright)
        b.box(0, 0.5, -9, 2.6, 3, 4, brass)
      })
      cluster(
        tail,
        (b) => {
          b.box(0, 2, -11, 4, 4.5, 4, 0xff5012)
          b.box(0, 3, -12, 2.7, 4, 3, 0xffbf28)
          b.box(0.55, 5.5, -12, 1.5, 2.5, 1.9, 0xffea89)
        },
        true,
      )
      halo(tail, 0, 3, -12, 0xff6823, 19)
      motion.push((t) => (tail.rotation.y = 0.36 * Math.sin(t * 3.4)))
    }
  } else if (id === 'owl') {
    head.position.set(0, 2, 1)
    cluster(body, (b) => {
      b.box(0, 0, 0, 10, 10, 9, 0x8a9abe)
      b.box(0, -1, 1, 9, 8, 9, ivory)
      b.box(0, 0, 0, 11, 2, 11, brass)
      b.box(0, -1, 5.6, 2.5, 3, 1, 0x47c0e0)
      b.box(0, -3, -5, 8, 2, 7, 0xb6cae4)
      for (const s of sides) {
        b.box(s * 2.5, -5, 2, 3.3, 2.5, 3.6, brass)
        b.box(s * 2.5, -5.6, 3, 2.3, 1.6, 3, gold)
        b.box(s * 2.5, -2, 5.5, 1.7, 1, 0.6, 0x8a9abe)
      }
    })
    cluster(head, (b) => {
      b.box(0, 2.8, 0, 13, 9, 10, 0xc9d9ef)
      b.box(0, 4.3, 0, 12, 7.2, 10.5, ivory)
      for (const s of sides) {
        b.box(s * 4.8, 7.1, -1, 4, 3, 6, 0xeef7ff)
        b.box(s * 6.1, 8.6, -2, 2, 3, 4, 0xb1ceec)
        b.box(s * 3.25, 2.75, 5, 6.3, 6.2, 2, brass)
        b.box(s * 3.25, 2.65, 5.85, 5, 5, 1, ink)
        b.box(s * 3.05, 2.45, 6.5, 3.8, 3.8, 0.6, 0xffb729)
        b.box(s * 2.7, 2.8, 6.85, 2.4, 3, 0.55, ink)
        b.box(s * 2.25, 3.6, 7.2, 1, 1, 0.45, ivory)
        b.box(s * 4.25, 6, 5.85, 5.5, 1.8, 2.2, ivory)
      }
      b.box(0, 1, 6.6, 2.3, 2.5, 2.4, gold)
      b.box(0, -0.4, 6.3, 1.45, 1.6, 2, brass)
    })
  } else if (id === 'golem') {
    const rock = 0x394266,
      edge = 0x8591b9
    head.position.set(0, 4.5, 0)
    cluster(head, (b) => {
      b.box(0, 1.7, 0, 12, 7, 10, rock)
      b.box(0, 4.6, 0, 10, 2.6, 8, edge)
      b.box(0, 1.2, 4.7, 10, 4, 2, ink)
      b.box(0, 3.7, 5, 12.6, 1.7, 1.8, gold)
      b.box(0, 4.8, 5.4, 2.5, 3, 2.2, brass)
      for (const s of sides) b.box(s * 6, 2.1, 0, 2, 4.6, 6, brass)
    })
    cluster(
      head,
      (b) => {
        for (const s of sides) b.box(s * 2.6, 1.3, 5.85, 2.7, 1.6, 0.8, 0x78ffff)
      },
      true,
    )
    cluster(body, (b) => {
      b.box(0, -1.9, 0, 10, 8, 8, rock)
      b.box(0, -1.5, 0, 11, 5, 9, edge)
      b.box(0, -2, 4, 7, 6, 2, brass)
      b.box(0, -2, 5, 5, 5, 1, ink)
      b.box(0, -6, 0, 7, 2.6, 6, brass)
      b.box(0, -7.5, 0, 4, 2, 4, rock)
    })
    cluster(
      body,
      (b) => {
        b.box(0, -2, 5.7, 3, 3, 1.5, 0x6dfff9)
        b.box(0, -2, 6.5, 1.5, 1.5, 1, 0xffffff)
      },
      true,
    )
      .geometry.translate(0, 2, 0)
      .rotateZ(Math.PI / 4)
      .translate(0, -2, 0)
    halo(body, 0, -2, 7, 0x31eafa, 18)
    for (const s of sides) {
      const arm = part(body, s * 6.6, 0.6, 0)
      cluster(arm, (b) => {
        b.box(0, 0, 0, 4, 4, 6, brass)
        b.box(s * 1, -3, 1, 4.8, 6, 6, rock)
        b.box(s * 1, -2, 1, 5.2, 2, 6.3, edge)
        b.box(s * 1, -5, 2, 5.2, 2.6, 6, gold)
      })
      motion.push((t) => (arm.rotation.x = -0.4 + s * 0.22 * Math.sin(t * 3)))
    }
    const orbit = part(body, 0, 1, 0)
    cluster(
      orbit,
      (b) => {
        for (const s of sides) {
          b.box(s * 12, 0, 0, 2.6, 3.6, 2.6, 0x6cdbff)
          b.box(s * 12, 0, 0, 1.55, 5.5, 1.55, 0xe2fcff)
          b.box(0, 0, s * 11, 1.6, 2.8, 1.6, 0xac8aff)
        }
      },
      true,
    )
    orbit.rotation.order = 'ZXY'
    motion.push((t) => {
      orbit.rotation.z = 0.37
      orbit.rotation.y = t * 1.75
    })
  } else {
    const sprout = id === 'sprout',
      turtle = id === 'tortoise',
      otter = id === 'otter',
      pup = id === 'pup',
      wolf = id === 'wolf',
      moth = id === 'moth',
      griffin = id === 'griffin',
      drake = id === 'drake'
    const [coat, trim, bib] = {
      sprout: [0x568342, 0xa4e251, 0xffdf9d],
      pup: [0xa5572b, 0x5a3023, 0xffc57b],
      tortoise: [0x699843, 0x965719, 0xd0e881],
      otter: [0x834531, 0x4be1db, 0xffdaa1],
      griffin: [0x4b587c, 0xf6b436, ivory],
      moth: [0x472568, 0xac47ff, 0xffb2ff],
      wolf: [0x547cbd, 0x68e6ff, 0xdffcff],
      drake: [0x087e9e, 0x5efcff, gold],
    }[id]
    const flying = moth || griffin || drake
    body.scale.setScalar(flying ? 0.054 : 0.058)
    head.position.set(0, sprout ? 0 : turtle ? -1 : moth ? 3 : 3.4, sprout ? 0 : turtle ? 7 : moth ? 2 : 4)
    cluster(body, (b) => {
      b.box(0, 0, 0, sprout ? 9 : moth ? 4 : 8, 7, sprout ? 6 : moth ? 5 : 12, coat)
      if (turtle) {
        b.box(0, 0.8, 0, 14, 3, 14, gold)
        b.box(0, 3, 0, 12, 3, 12, trim)
        for (const x of [-1, 0, 1])
          for (const z of [-1, 0, 1]) {
            b.box(
              x * 3.8,
              4.6 + (x === 0 && z === 0 ? 1 : 0),
              z * 3.8,
              3.4,
              2,
              3.4,
              (x + z) % 2 ? brass : gold,
            )
          }
      } else if (moth) {
        for (let i = 0; i < 3; i++)
          b.box(0, -3 - i * 1.5, -1, 4 - i * 0.5, 1.55, 4 - i * 0.5, i % 2 ? trim : bib)
      } else if (!sprout) {
        b.box(0, 0, 4, 8.6, 7, 5, bib)
        b.box(0, 2.3, 3.5, 9, 2.1, 6, otter ? trim : pup ? 0xda3e27 : brass)
        b.box(0, 0.7, 6.9, 2, 2, 1, otter ? ivory : gold)
        if (wolf || drake)
          for (let i = 0; i < 4; i++) {
            b.box(0, 4.1, 1 - i * 2.1, 1.7, 5 - i * 0.63, 2, trim)
            for (const sign of sides)
              b.box(sign * 4.2, 1 + i * 0.5, 3.4 - i * 1.6, 2.2, 5 - i * 0.65, 2, bib)
          }
      }
    })
    cluster(head, (b) => {
      const w = turtle ? 8 : sprout ? 12 : 10
      b.box(0, 1, 1, w, turtle ? 6 : 8, 7, sprout ? bib : griffin ? ivory : coat)
      if (!sprout && !moth && !turtle) {
        b.box(0, -0.65, 5, griffin ? 3 : 5, 3, griffin ? 5 : 4, griffin ? trim : bib)
        b.box(0, 0.2, 7, 2, 1.5, 1.2, griffin ? brass : ink)
      }
      if (sprout) {
        b.box(0, 5, 0, 13, 2.4, 8, coat)
        b.box(0, 7, 0, 1.4, 5, 1.4, coat)
        b.box(0, 9.5, 0, 2, 2, 2, gold)
      }
      for (const sign of sides) {
        const x = sign * w * 0.29
        b.box(x, 1, 4.65, 2, 3, 0.8, ink)
        b.box(x - 0.36, 1.65, 5.15, 0.86, 1, 0.38, ivory)
        b.box(x, 0.2, 5.1, 1.4, 0.78, 0.32, flying || wolf ? trim : brass)
        if (sprout) {
          b.box(sign * 4, -0.8, 4.6, 2, 1, 0.45, 0xfd9875)
          b.box(sign * 2.9, 8.2, 0, 5, 2.3, 4, trim)
          b.box(sign * 5.6, 9.5, 0, 3, 1.9, 3, 0x88b338)
        } else if (moth || drake) {
          for (let i = 0; i < 3; i++)
            b.box(sign * (2.5 + i), 5 + i * 1.7, -i, drake ? 2 : 1.1, 2.8, 1.8, i === 2 ? bib : brass)
        } else if (pup || otter) {
          b.box(
            sign * (pup ? 5.1 : 4.1),
            pup ? 2 : 5,
            1.2,
            pup ? 3.1 : 2.5,
            pup ? 7 : 2.3,
            3,
            pup ? trim : coat,
          )
          if (otter) for (const y of [-0.4, -1.6]) b.box(sign * 3.6, y, 6.4, 4, 0.35, 0.4, bib)
        } else if (!turtle)
          for (let j = 0; j < 3; j++)
            b.box(sign * 3.6, 5 + j * 1.4, -j, 4 - j, 2.4, 3, j === 2 ? trim : coat)
      }
    })
    if (!moth)
      for (const sign of sides)
        for (const end of sides) {
          const leg = part(body, sign * (turtle ? 4.5 : 2.8), -2.1, end * (sprout ? 1.4 : 3.8))
          cluster(leg, (b) => {
            b.box(0, -1, 0, 2.6, 4, 2.6, coat)
            b.box(0, -3, 0.4, 2.9, 2.3, 3.4, griffin || drake ? gold : bib)
          })
          motion.push(
            (t, pace) =>
              (leg.rotation.x =
                sign * end * Math.sin(t * (turtle ? 7 : otter ? 13 : 16)) * pace * (flying ? 0.22 : 0.57)),
          )
        }
    if (!sprout && !turtle && !moth) {
      const tail = part(body, 0, 1, -5)
      cluster(tail, (b) => {
        for (let j = 0; j < (drake ? 7 : 4); j++) {
          const radius = drake ? 3 - j * 0.26 : wolf ? 4.3 : otter ? 3.6 - j * 0.5 : 2.6
          b.box(
            0,
            j * (otter ? -0.57 : drake ? 0.2 : 1.35),
            -1.6 * j,
            radius,
            radius,
            2.5,
            j < 3 ? coat : bib,
          )
        }
      })
      motion.push((t) => {
        tail.rotation.y = Math.sin(t * (pup ? 10 : otter ? 5 : 3)) * (pup ? 0.68 : 0.37)
        tail.rotation.x = 0.23 * Math.sin(t * 4)
      })
    }
    if (flying) {
      for (const side of sides) {
        const wing = part(body, side * 2, 2, -1)
        cluster(
          wing,
          (b) => {
            for (let i = 0; i < 6; i++) {
              const x = side * (1.6 + i * 2.15)
              if (moth) {
                b.box(x, 1 + i, -1, 2.4, 7 + i, 0.95, i % 2 ? trim : coat)
                b.box(x, -3 - i * 0.44, -1, 2.2, 4 + i * 0.52, 1, trim)
                b.box(x, 3 + i, 0, 1.4, 1.8, 1.4, i % 2 ? bib : gold)
              } else {
                b.box(x, 2 + i * 0.85, -2, 2.45, 2.1, 4, drake ? gold : trim)
                b.box(x, i * 0.89, -4, 2.28, 1.6, 11 - i * 0.74, drake ? trim : ivory)
                b.box(x, i * 0.89, -9 + i * 0.35, 2.14, 1.75, 2, drake ? ivory : coat)
              }
            }
          },
          moth || drake,
        )
        motion.push((t, pace) => {
          wing.rotation[moth ? 'y' : 'z'] =
            side * (0.38 + 0.64 * Math.sin(t * (moth ? 12 : griffin ? 7 : 9)) * (1 - 0.4 * pace))
        })
      }
      halo(body, 0, 0, -2, trim, 27)
      if (drake) {
        const stars = cluster(
          body,
          (b) => {
            for (let i = 0; i < 14; i++)
              b.box(3 * Math.sin(i * 3), 2 * Math.cos(i * 2), -8 - i, 0.7, 1.45, 0.7, i % 2 ? gold : trim)
          },
          true,
        )
        motion.push((t) => {
          stars.position.y = Math.sin(5 * t) * 1.6
          stars.rotation.z = t * 1.8
        })
      }
    } else
      motion.push((t, pace) => {
        body.position.y = sprout
          ? 0.3 * Math.abs(Math.sin(t * (4 + pace * 4)))
          : 0.048 * pace * Math.abs(Math.sin(t * (turtle ? 7 : 14)))
        body.rotation.z = (otter ? 0.14 : 0.05) * Math.sin(t * (turtle ? 3 : 6))
      })
  }
  if (id === 'ember' || id === 'owl')
    for (const s of sides) {
      const owl = id === 'owl'
      const wing = part(body, s * (owl ? 4 : 3), owl ? 0 : 2.4, -1.9)
      if (!owl) {
        wing.rotation.order = 'ZXY'
        wing.rotation.x = 0.5
        wing.scale.x = 1.12
      }
      cluster(wing, (b) => {
        if (owl) {
          b.box(s * 3, 0, 0, 7, 3.4, 7, 0xf2faff)
          for (let j = 0; j < 4; j++) {
            b.box(s * (6 + j * 2), 0, -j, 3, 2.2, 9 - j, 0xe1ecff)
            b.box(s * (6 + j * 2), 0, -4 - j * 0.5, 3, 2.35, 1.6, j % 2 ? brass : 0x778bb2)
          }
        } else {
          b.box(s * 3, 0, 0, 8, 2.6, 3, 0x852539)
          b.box(s * 8, 1, 0.6, 5, 2, 2.7, 0xb52d25)
          b.box(s * 11, 1.6, 0.8, 3, 1.7, 2, gold)
          for (let j = 0; j < 5; j++) {
            b.box(s * (2 + j * 2.1), j * 0.24, -3, 2.4, 1, 7 + (j % 2) * 2 - j * 0.42, 0xfd8726)
            if (j % 2 === 0) b.box(s * (2 + j * 2.1), j * 0.24, -3, 0.95, 1.55, 9 - j * 0.45, 0xac2438)
          }
        }
      })
      motion.push((t, pace, dive) => {
        wing.rotation.z =
          s *
          (owl
            ? -1.16 + (1.24 + 0.24 * Math.sin(t * 7)) * Math.max(pace, dive, 0.5 + 0.5 * Math.sin(t * 1.8))
            : 0.5 + 0.51 * Math.sin(t * 9) * (1 - 0.66 * dive))
      })
    }
  function animate(t: number, pace = 0, dive = 0) {
    head.rotation.y = 0.23 * Math.sin(t * 1.81) * (1 - dive)
    head.rotation.x = 0.07 * Math.cos(t * 3.8) + 0.14 * dive
    body.rotation.x = (fox ? 0.06 : 0.15) * Math.sin(t * 3.3) + dive * 0.27
    body.position.y = fox ? 0.045 * pace * Math.abs(Math.sin(t * 15)) : Math.sin(t * 3) * 0.084
    for (const update of motion) update(t, pace, dive)
  }
  return {
    root,
    animate,
    dispose() {
      root.removeFromParent()
      disposeTree(root, true)
    },
  }
}
