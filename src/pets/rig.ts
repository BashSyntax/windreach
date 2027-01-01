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
  } else {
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
