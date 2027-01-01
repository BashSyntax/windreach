import * as T from 'three'
import { center } from '../encounters.ts'
import type { Hero } from '../game.ts'
import { boundSpire, spireRadius } from '../spire.ts'
import { Batch } from './mesh.ts'

const brass = 0xd89b49,
  gold = 0xffdf81,
  stone = 0x272238
const tau = Math.PI * 2

// All tiles, rings and outlying shrines share one box buffer and one draw call.
export function buildSpire() {
  const root = new T.Group()
  const blocks = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), 1600)
  const dummy = new T.Object3D(),
    tint = new T.Color()
  let count = 0
  const block = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    angle = 0,
  ) => {
    dummy.position.set(x, y, z)
    dummy.scale.set(w, h, d)
    dummy.rotation.y = angle
    dummy.updateMatrix()
    blocks.setMatrixAt(count, dummy.matrix)
    blocks.setColorAt(count++, tint.setHex(color))
  }
  const rim = spireRadius + 2
  const palette = [0x393448, 0x3d384e, 0x413b53, 0x343348]
  for (let x = -rim; x <= rim; x += 2)
    for (let z = -rim; z <= rim; z += 2) {
      if (Math.hypot(x, z) > rim + 0.6) continue
      block(x, -0.6, z, 1.97, 1.2, 1.97, palette[Math.abs((x * 13 + z * 19) / 2) % 4])
    }
  const base = new T.Mesh(
    new T.CylinderGeometry(rim + 0.5, rim - 2, 3, 64),
    new T.MeshStandardMaterial({ color: 0x14101c }),
  )
  base.position.y = -1.55
  root.add(base)
  const glow = new Batch()
  for (let i = 0; i < 96; i++) {
    const a = (i * tau) / 96,
      x = Math.sin(a),
      z = Math.cos(a)
    const ring = (r: number, y: number, w: number, h: number, d: number, color: number) =>
      block(x * r, y, z * r, w, h, d, color, a)
    for (const r of [4.25, 12, 12.5, rim - 0.75])
      ring(r, 0.012, r * 0.066, 0.022, r === 12 ? 0.14 : 0.07, brass)
    ring(rim, 0, 1.36, 0.72, 0.86, i % 3 ? stone : brass)
    ring(rim, 0.38, 1.35, 0.07, 0.9, i % 3 ? brass : gold)
    if (i % 3 === 0) {
      ring(11.55, 0.02, 0.13, 0.03, i % 12 === 0 ? 1.6 : 0.44, gold)
      if (i % 12 === 0) {
        ring(6.6, 0.015, 0.08, 0.025, 8.6, brass)
        for (const r of [3.3, 9.4, 14]) block(x * r, 0.034, z * r, 0.65, 0.04, 0.65, gold, a + Math.PI / 4)
        ring(rim, 0.55, 1.6, 1.2, 1.5, stone)
        ring(rim, 1.19, 1.75, 0.13, 1.65, gold)
        glow.box(x * rim, 1.47, z * rim, 0.56, 0.56, 0.56, 0x74edff)
      }
    }
  }
  // Suspended bastions beyond camera reach. No tall occluders on the play surface.
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) * tau) / 24,
      r = i % 3 === 0 ? 44 : 62 + ((i * 17) % 24)
    const x = Math.sin(a) * r,
      z = Math.cos(a) * r,
      y = i % 3 === 0 ? 0 : -8 + ((i * 3) % 13)
    const tower = (dy: number, w: number, h: number, c: number) => block(x, y + dy, z, w, h, w, c, a)
    for (let j = 0; j < 4; j++) tower(-j * 2.5, 9 - j * 2, 2.55, j === 0 ? 0x423856 : stone)
    tower(1.38, 9.25, 0.36, brass)
    tower(2, 5, 1, stone)
    tower(6, 3, 8, 0x39304d)
    for (const dy of [2.7, 8.7, 10]) tower(dy, 3.7, 0.44, brass)
    tower(11, 2.1, 2, stone)
    tower(12.2, 1.25, 1, brass)
    glow.box(x, y + 14, z, 0.7, 3, 0.7, 0x91e7ff)
    glow.box(x, y + 6, z, 0.65, 5, 4, 0xffc45b)
  }
  blocks.count = count
  blocks.receiveShadow = true
  root.add(blocks, glow.mesh(new T.MeshBasicMaterial({ vertexColors: true }), false))

  const chest = new T.Group(),
    body = new Batch(),
    lid = new Batch()
  body.box(0, 0.65, 0, 3.2, 1.3, 1.94, 0x612733)
  lid.box(0, 0.35, 0.96, 3.14, 0.7, 1.92, 0x842d35)
  for (const x of [-1.46, -0.87, 0.87, 1.46]) {
    body.box(x, 0.65, 0, 0.18, 1.3, 2.02, brass)
    lid.box(x, 0.36, 0.96, 0.18, 0.73, 2, gold)
  }
  for (const y of [0.16, 1.19]) body.box(0, y, 0, 3.4, 0.24, 2.1, gold)
  body.box(0, 0.9, 1.04, 0.64, 0.7, 0.14, brass)
  body.box(0, 0.92, 1.13, 0.34, 0.4, 0.08, 0x61fdff)
  const hinge = lid.mesh(),
    light = new Batch()
  hinge.position.set(0, 1.31, -0.97)
  light.box(0, 1.36, 0, 3.13, 0.19, 1.91, 0xfff69e)
  const ray = new T.Mesh(
    new T.CylinderGeometry(2.3, 0.86, 6, 8, 1, true),
    new T.MeshBasicMaterial({
      color: 0xffbf46,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
    }),
  )
  ray.position.y = 4.3
  chest.add(body.mesh(), hinge, light.mesh(new T.MeshBasicMaterial({ vertexColors: true }), false), ray)
  root.add(chest)
  const motes = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 0xffde77 }), 80)
  motes.frustumCulled = false
  root.add(motes)
  let opened = 0
  function update(h: Hero, cleared: boolean, t: number, yaw: number) {
    if (cleared && !chest.visible) {
      opened = t
      const q = { x: h.x - center - 5.4 * Math.cos(yaw), z: h.z - 5.4 * Math.sin(yaw) }
      boundSpire(q, 0, 17.7)
      chest.position.set(q.x, 0, q.z)
      chest.rotation.y = -yaw + 0.42
    }
    chest.visible = cleared
    if (cleared) {
      hinge.rotation.x = -1.22 * Math.min(1, (t - opened) * 2.4)
      ray.material.opacity = 0.15 + 0.05 * Math.sin(t * 4)
    }
    for (let i = 0; i < motes.count; i++) {
      const a = i * 2.4,
        f = (t * 0.32 + i * 0.347) % 1
      const radius = cleared ? 0.5 + f * 2 : 16 + Math.sin(i) * 3
      dummy.position.set(Math.cos(a) * radius, (cleared ? 1.4 : 0) + f * 7, Math.sin(a) * radius)
      if (cleared) dummy.position.add(chest.position)
      dummy.scale.setScalar((cleared ? 0.16 : 0.08) * Math.sin(Math.PI * f))
      dummy.rotation.set(a, t, a + t)
      dummy.updateMatrix()
      motes.setMatrixAt(i, dummy.matrix)
    }
    motes.instanceMatrix.needsUpdate = true
  }
  chest.visible = false
  return { root, update }
}
