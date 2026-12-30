import * as T from 'three'
import { Batch, disposeTree, part, shade, painted, type V } from '../../world/mesh.ts'
import { saddles, socket } from '../../world/saddle.ts'
import { roster, mountSkills, signatures } from '../../mounts.ts'

export { part }
export const sides = [-1, 1] as const
export const gold = 0xf8b445,
  boneWhite = 0xffefc4,
  ink = 0x17152d,
  leather = 0x622e32
export const luminous = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
export const glass = new T.MeshBasicMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  transparent: true,
  opacity: 0.59,
  depthWrite: false,
})
glass.forceSinglePass = true

// Build faceted solids directly into the moving bone's vertex buffer.
export class Shape extends Batch {
  oval(x: number, y: number, z: number, w: number, h: number, d: number, c: number, n = 8) {
    const ring = (i: number, r: number, k: number): V => [
      x + Math.cos((i * 2 * Math.PI) / n) * r * w * 0.5,
      y + h * k,
      z + Math.sin((i * 2 * Math.PI) / n) * r * d * 0.5,
    ]
    for (let i = 0; i < n; i++) {
      const a = ring(i, 0.62, -0.5),
        b = ring(i, 1, -0.2),
        e = ring(i, 1, 0.18),
        f = ring(i, 0.64, 0.5)
      const g = ring(i + 1, 0.62, -0.5),
        j = ring(i + 1, 1, -0.2),
        k = ring(i + 1, 1, 0.18),
        l = ring(i + 1, 0.64, 0.5)
      this.quad(a, g, [x, y - h * 0.5, z], [x, y - h * 0.5, z], c)
      this.quad(a, b, j, g, c, 0.63, 0.88)
      this.quad(b, e, k, j, c, 0.88)
      this.quad(e, f, l, k, c)
      this.quad(f, [x, y + h * 0.5, z], [x, y + h * 0.5, z], l, c)
    }
  }
  // A tapered horn, claw or feather. The second radius controls the flatness.
  beam(a: V, b: V, r: number, end: number, c: number, flat = 1, n = 6) {
    const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    const u = new T.Vector3()
      .crossVectors(d, Math.abs(d.y) > 0.94 ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0))
      .normalize()
    const v = new T.Vector3().crossVectors(u, d).multiplyScalar(flat)
    const at = (p: V, i: number, w: number): V => {
      const s = Math.sin((Math.PI * 2 * i) / n) * w,
        t = Math.cos((Math.PI * 2 * i) / n) * w
      return [p[0] + u.x * t + v.x * s, p[1] + u.y * t + v.y * s, p[2] + u.z * t + v.z * s]
    }
    for (let i = 0; i < n; i++) {
      const l = at(a, i, r),
        m = at(a, i + 1, r),
        o = at(b, i, end),
        q = at(b, i + 1, end)
      this.quad(l, o, q, m, c, 0.8)
      this.quad(l, m, a, a, c)
      this.quad(o, b, b, q, c)
    }
  }
  eyes(x: number, y: number, z: number, color: number, size = 0.095) {
    for (const s of sides) {
      this.box(s * x, y, z, size * 0.7, size * 1.45, size * 1.7, ink)
      this.box(s * (x + size * 0.25), y, z - size * 0.15, size * 0.46, size * 0.81, size, color)
      this.box(
        s * (x + size * 0.43),
        y + size * 0.2,
        z - size * 0.33,
        size * 0.18,
        size * 0.26,
        size * 0.35,
        0xffffff,
      )
    }
  }
}
export function piece(
  parent: T.Object3D,
  build: (b: Shape) => void,
  x = 0,
  y = 0,
  z = 0,
  material: T.Material = painted,
) {
  const b = new Shape()
  build(b)
  const m = b.mesh(material, material === painted)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
export function halo(parent: T.Object3D, r: number, c: number, count: number) {
  return piece(
    parent,
    (b) => {
      for (let i = 0; i < count; i++) {
        const a = (2 * Math.PI * i) / count,
          point = (t: number): V => [r * Math.cos(t), 0, r * Math.sin(t)]
        b.beam(point(a), point(a + 5.6 / count), 0.017, 0.017, c, 1, 4)
        const [x, , z] = point(a)
        if (i % 3 === 0) {
          b.beam([x, -0.11, z], [x, 0, z], 0.005, 0.064, c, 1, 4)
          b.beam([x, 0, z], [x, 0.11, z], 0.064, 0.005, boneWhite, 1, 4)
        } else b.box(x, 0, z, 0.045, 0.05, 0.045, c)
      }
    },
    0,
    0,
    0,
    luminous,
  )
}
export type MotionState = {
  t: number
  phase: number
  gait: number
  fast: number
  air: number
  bank: number
  cast: boolean
}
type Anatomy = { legs: number; wings: number; segments: number }
export function rig(
  id: number,
  height: number,
  anatomy: Anatomy,
  saddle: (b: Shape, y: number, z: number) => void,
) {
  const root = new T.Group(),
    body = part(root, 0, height),
    seat = saddles[id]
  root.name = roster[id].archetypeId
  // The socket follows the same moving bone as the saddle or standing surface.
  piece(body, (b) => saddle(b, seat.y, seat.z))
  const saddleSocket = socket(body, id)
  const skill = signatures[mountSkills[id][0]]
  const state: MotionState = { t: 0, phase: 0, gait: 0, fast: 0, air: 0, bank: 0, cast: false }
  let disposed = false
  function finish(jaw: T.Group, tipsWorld: T.Group[], update: (state: MotionState) => void) {
    const trail = wake(root, id, skill.color)
    function animate(t: number, speed: number, dt: number, bank = 0, air = 0, cast = false) {
      const old = state.phase
      const k = 1 - Math.exp(-12 * dt)
      state.t = t
      state.bank = bank
      state.cast = cast
      state.phase += dt * Math.min(15, 2.5 + speed * 0.83)
      state.gait += (Math.min(1, speed / 6) - state.gait) * k
      state.fast += ((cast ? 1 : Math.min(1, Math.max(0, (speed - 9) / 4))) - state.fast) * k
      state.air += (air - state.air) * k
      body.position.y = height
      update(state)
      trail(state)
      return state.gait > 0.45 && Math.floor(old / Math.PI) !== Math.floor(state.phase / Math.PI)
    }
    return {
      root,
      body,
      saddleSocket,
      archetypeId: root.name,
      ...anatomy,
      skill,
      seatOffset: saddleSocket.position,
      seatHeight: height + seat.y,
      seatRotation: seat.tilt,
      riderPose: seat.riderPose,
      jaw,
      tipsWorld,
      animate,
      dispose() {
        if (disposed) return
        disposed = true
        saddleSocket.clear()
        root.removeFromParent()
        disposeTree(root)
        root.clear()
      },
    }
  }
  return { body, finish }
}
export type MountRig = ReturnType<ReturnType<typeof rig>['finish']>

// A single instanced draw per wake. No particle objects or arrays in the frame loop.
const sparkMaterial = new T.MeshBasicMaterial({ transparent: true, opacity: 0.88, depthWrite: false })
function wake(root: T.Group, id: number, tint: number) {
  const feather = id === 0 || id === 7,
    ring = id === 10 || id === 6
  const geometry = ring
    ? new T.TorusGeometry(1, 0.026, 4, id === 10 ? 6 : 30)
    : id === 1 || id === 5
      ? new T.BoxGeometry()
      : new T.OctahedronGeometry()
  const n = ring ? 5 : id === 12 ? 48 : 20
  const pool = new T.InstancedMesh(geometry, sparkMaterial, n),
    o = new T.Object3D(),
    c = new T.Color()
  pool.name = 'wake'
  pool.frustumCulled = false
  pool.visible = false
  root.add(pool)
  for (let i = 0; i < n; i++) {
    if (id === 12) c.setHSL(i / 48, 0.98, 0.7)
    else
      c.setHex(
        i % 3 ? tint : id === 7 ? 0x964fff : id === 10 ? 0x53fff0 : id === 5 ? 0x563733 : shade(tint, 1.8),
      )
    pool.setColorAt(i, c)
  }
  return ({ t, fast, cast, gait }: MotionState) => {
    const power = cast ? 1 : fast * 0.58
    pool.visible = power > 0.1 || (id === 10 && gait > 0.2)
    if (!pool.visible) return
    for (let i = 0; i < n; i++) {
      const f = (t * (ring ? 0.92 : 1.35) + (id === 12 ? i / n : i * 0.618)) % 1,
        a = 2.4 * i + f * 3
      const w = (1 - f) * (0.055 + 0.075 * power),
        s = i % 2 ? 1 : -1
      if (ring) {
        o.position.set(0, id === 6 ? 1.3 : 0.6, 0.8 + f * 4)
        o.rotation.set(id === 10 ? -1.15 : 0, 0, f * 2)
        o.scale.setScalar((1 - f) * 1.3 + 0.2)
      } else if (id === 12) {
        o.position.set(Math.sin(f * 8 - t * 4) * 0.64, 1.6 + Math.cos(f * 8 - t * 4) * 0.46, 2 + f * 6)
        o.scale.set(w, w, w * 2.5)
      } else if (id === 4) {
        // Two hot claw tracks fade from a bright leading print to scattered coals.
        const row = i >> 1,
          offset = (t * 4) % 1
        o.position.set(
          s * 0.92,
          0.046 + 0.034 * Math.sin(i + f * 3),
          0.45 + (row + offset) * 0.41 + s * 0.15,
        )
        o.rotation.set(0.07, s * 0.28, 0.02)
        o.scale.set(0.178 - row * 0.015, 0.045, 0.269 - row * 0.023).multiplyScalar(0.48 + power)
      } else if (id === 5) {
        o.position.set(
          Math.sin(i * 2.4) * (0.74 + f * 2.5),
          0.1 + Math.sin(f * Math.PI) * 1.26,
          Math.cos(i * 2.4) * (0.74 + f * 2.5),
        )
        o.rotation.set(a, i, f * 7)
        o.scale.setScalar(2.2 * w)
      } else if (id === 2) {
        o.position.set(
          s * (0.89 + 0.29 * Math.sin(a)),
          0.74 + f * 0.66 + 0.112 * Math.cos(t * 17 + i),
          0.46 + f * 3.6,
        )
        o.scale.setScalar(0.69 * w)
      } else if (id === 11) {
        o.position.set(0.31 * Math.sin(t * 11 + i), 0.31 + f * 1.31 + 0.31 * Math.sin(a), 0.76 + f * 5.49)
        o.rotation.set(-0.47, 0.18 * Math.sin(i), 0)
        o.scale.set(w, w, 5 * w)
      } else {
        const up = feather ? 1.25 : 0.14
        o.position.set(
          s * (0.45 + f * 0.86) + 0.24 * Math.cos(a),
          up + Math.sin(Math.PI * f) * (id === 1 ? 0.46 : 0.95),
          0.74 + f * (id === 7 ? 5 : 3),
        )
        o.rotation.set(a, f * 2, 2 * i)
        o.scale.set(w, feather ? w * 0.25 : w, w * (feather ? 3 : id === 3 ? 2.2 : 1))
      }
      o.updateMatrix()
      pool.setMatrixAt(i, o.matrix)
    }
    pool.instanceMatrix.needsUpdate = true
  }
}
