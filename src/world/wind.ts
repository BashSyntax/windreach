import * as T from 'three'
import type { FlightPose } from './flight.ts'

// Reuse two wing washes, one sonic ring and a single spark buffer for the local mount.
export function windEffects(scene: T.Scene) {
  const geometry = new T.RingGeometry(0.82, 1, 64)
  const rings = Array.from({ length: 3 }, (_, i) => {
    const material = new T.MeshBasicMaterial({
      color: i ? 0xbcecff : 0xffdc94,
      transparent: true,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      depthWrite: false,
    })
    material.forceSinglePass = true
    const mesh = new T.Mesh(geometry, material)
    mesh.visible = false
    scene.add(mesh)
    return { mesh, age: 1 }
  })
  const particles = new T.BufferGeometry(),
    pos = new T.BufferAttribute(new Float32Array(48 * 3), 3)
  particles.setAttribute('position', pos)
  const sparks = new T.Points(
    particles,
    new T.PointsMaterial({
      color: 0xff9631,
      size: 0.18,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  sparks.material.color.multiplyScalar(3)
  sparks.frustumCulled = false
  sparks.visible = false
  scene.add(sparks)
  const origin = [new T.Vector3(), new T.Vector3()],
    flow = new T.Vector3()
  return (
    root: T.Group,
    tips: T.Group[],
    pose: FlightPose,
    dt: number,
    reduced: boolean,
    id = 8,
    budget = 1,
  ) => {
    const tint = id === 9 ? 0xffce46 : id === 8 ? 0xff3051 : id === 7 ? 0xff7133 : 0x9aeaff
    sparks.material.color.setHex(tint).multiplyScalar(3)
    for (let i = 0; i < 3; i++) {
      const ring = rings[i],
        m = ring.mesh
      ring.age += dt
      if (!reduced && (i === 0 ? pose.burst : pose.downbeat && pose.climb > 0.35)) {
        m.material.color.setHex(tint)
        ring.age = 0
        if (i) {
          tips[i - 1].getWorldPosition(m.position).lerp(root.position, 0.46)
          m.position.y -= 1.8
          m.rotation.set(-Math.PI / 2, 0, 0)
        } else {
          root.getWorldQuaternion(m.quaternion)
          flow.set(0, 0, 1).applyQuaternion(m.quaternion)
          m.position.copy(root.position)
          m.position.y -= 1
          for (let j = 0; j < 2; j++) tips[j].getWorldPosition(origin[j])
        }
      }
      const f = ring.age / (i ? 0.68 : 0.47)
      m.visible = f < 1 && !reduced
      if (m.visible) {
        if (i) m.position.y -= dt * 5
        else m.position.addScaledVector(flow, dt * 3)
        m.scale.setScalar(i ? 1 + f * 2 : 1.6 + f * 8)
        m.material.opacity = (i ? 0.24 : 0.62) * (1 - f) ** 2
      }
    }
    const a = rings[0].age
    sparks.visible = !reduced && a < 0.6
    if (!sparks.visible) return
    const count = Math.round(pos.count * budget)
    particles.setDrawRange(0, count)
    for (let i = 0; i < count; i++) {
      const p = origin[i % 2],
        l = a * (3 + (i % 11))
      pos.setXYZ(
        i,
        p.x + l * flow.x + Math.sin(i * 3.4) * a * 5,
        p.y + l * flow.y + Math.cos(i * 9) * a * 5 - a * a * 4,
        p.z + l * flow.z,
      )
    }
    pos.needsUpdate = true
    sparks.material.opacity = 1 - a / 0.6
  }
}
