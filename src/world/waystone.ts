import * as T from 'three'
import { attuned, stones } from '../waystones.ts'
import { distance, floorAt } from './land.ts'
import type { Hero } from '../game.ts'

export function crystals(scene: T.Scene, camera: T.Camera) {
  const base = new T.CylinderGeometry(1, 1.12, 0.36, 8),
    gem = new T.OctahedronGeometry(0.62),
    circle = new T.RingGeometry(1.41, 1.46, 32)
  const rock = new T.MeshStandardMaterial({ color: 0x292737, roughness: 0.68 }),
    brass = new T.MeshStandardMaterial({ color: 0xe8ac52, metalness: 0.42 })
  const dark = new T.Color(0x39445a),
    cyan = new T.Color(0x70edff)
  const cube = new T.BoxGeometry(),
    matrix = new T.Matrix4()
  const groups = stones.map((s) => {
    const group = new T.Group()
    scene.add(group)
    group.position.set(s.x, floorAt(s.x, s.z) + 0.04, s.z)
    for (let i = 0; i < 3; i++) {
      const plinth = new T.Mesh(base, i === 1 ? brass : rock)
      plinth.scale.setScalar(1 - i * 0.13)
      plinth.position.y = 0.16 + i * 0.26
      group.add(plinth)
    }
    // Cast corner posts and a broken band of glowing rune strokes, in two draws.
    const trim = new T.InstancedMesh(cube, brass, 8)
    const glow = new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      color: 0xffe8a2,
      side: T.DoubleSide,
    })
    const marks = new T.InstancedMesh(cube, glow, 32)
    const temp = new T.Object3D()
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16
      temp.rotation.y = a
      if (i % 4 === 0) {
        temp.position.set(Math.sin(a) * 0.77, 0.68, Math.cos(a) * 0.77)
        temp.scale.set(0.13, i % 8 === 0 ? 0.96 : 0.58, 0.14)
        temp.updateMatrix()
        trim.setMatrixAt(i / 4, temp.matrix)
      }
      temp.position.set(Math.sin(a) * 1.28, 0.015, Math.cos(a) * 1.28)
      temp.scale.set(i % 4 === 0 ? 0.09 : 0.044, 0.018, i % 4 === 0 ? 0.23 : 0.093)
      temp.updateMatrix()
      marks.setMatrixAt(i, temp.matrix)
    }
    const rune = new T.Mesh(circle, glow)
    rune.rotation.x = -Math.PI / 2
    const core = new T.Mesh(
      gem,
      new T.MeshStandardMaterial({ transparent: true, opacity: 0.85, flatShading: true }),
    )
    core.scale.y = 1.78
    const heart = new T.Mesh(gem, new T.MeshBasicMaterial({ color: 0xeaffff }))
    heart.scale.setScalar(0.55)
    core.add(heart)
    const flecks = new T.InstancedMesh(cube, glow, 12)
    flecks.frustumCulled = false
    group.add(trim, marks, core, rune, flecks)
    return { s, group, core, heart, glow, flecks, lit: 0 }
  })
  const ray = new T.Raycaster()
  const flash = new T.Mesh(
    circle,
    new T.MeshBasicMaterial({ color: 0xffdc85, transparent: true, depthWrite: false, side: T.DoubleSide }),
  )
  flash.rotation.x = -Math.PI / 2
  scene.add(flash)
  let timer = 0
  return {
    pick(x: number, y: number) {
      ray.setFromCamera(new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera)
      let nearest = Infinity,
        result
      for (const g of groups) {
        if (!g.group.visible || g.lit <= 0.5) continue
        const hit = ray.intersectObject(g.group)[0]
        if (hit && hit.distance < nearest) {
          result = g.s
          nearest = hit.distance
        }
      }
      return result
    },
    arrive() {
      timer = 0.55
    },
    update(h: Hero, t: number, dt: number) {
      timer = Math.max(0, timer - dt)
      flash.visible = timer > 0
      if (timer) {
        flash.position.set(h.x, h.y + 0.08 + timer * 3, h.z)
        flash.scale.setScalar(0.4 + (0.55 - timer) * 3)
        flash.material.opacity = timer / 0.55
      }
      for (const g of groups) {
        g.group.visible = !h.room && distance(h, g.s) < 65
        if (!g.group.visible) continue
        const on = attuned(h, g.s)
        g.lit = on ? Math.min(1, g.lit + dt * 3) : 0
        g.core.position.y = 2.16 + 0.13 * Math.sin(2 * t)
        g.core.rotation.y = t * 0.62
        g.core.material.color.copy(dark).lerp(cyan, g.lit)
        g.core.material.emissive.setRGB(0, 0.28 * g.lit, 0.5 * g.lit)
        g.glow.opacity = g.lit * 0.83
        g.heart.visible = g.flecks.visible = on
        if (on) {
          for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI) / 6 + t * 0.35
            matrix
              .makeScale(0.06, 0.094, 0.06)
              .setPosition(Math.cos(a) * 1.18, (t * 0.74 + i * 0.79) % 3.3, Math.sin(a) * 1.18)
            g.flecks.setMatrixAt(i, matrix)
          }
          g.flecks.instanceMatrix.needsUpdate = true
        }
      }
    },
  }
}
