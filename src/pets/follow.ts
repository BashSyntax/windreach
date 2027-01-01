import * as T from 'three'
import { floorAt } from '../world/land.ts'
import { Batch, disposeTree } from '../world/mesh.ts'
import { isPet, swoopTime, type PetRun } from '../pets.ts'
import type { Hero } from '../game.ts'
import { petRig } from './rig.ts'

// One reusable local drop marker and a burst of instanced golden flecks.
function pickupFX(scene: T.Scene) {
  const loot = new Batch()
  loot.box(0, 0, 0, 0.52, 0.42, 0.43, 0x9a4812)
  loot.box(0, 0.16, 0, 0.48, 0.19, 0.46, 0xf2a32d)
  loot.box(0, 0.03, 0, 0.1, 0.48, 0.48, 0xffe783)
  loot.box(0, 0.43, 0, 0.17, 0.17, 0.17, 0xffef94)
  const marker = loot.mesh(new T.MeshBasicMaterial({ vertexColors: true }), false)
  const star = new Batch()
  star.box(0, 0, 0, 0.065, 0.3, 0.065, 0xffd240)
  star.box(0, 0, 0, 0.23, 0.058, 0.064, 0xffdc61)
  star.box(0, 0, 0, 0.1, 0.12, 0.08, 0xfffee9)
  const sparkles = new T.InstancedMesh(star.mesh(marker.material, false).geometry, marker.material, 16)
  sparkles.frustumCulled = false
  const point = new T.Object3D()
  const ring = new T.Mesh(
    new T.RingGeometry(0.59, 0.63, 24),
    new T.MeshBasicMaterial({ color: 0xffdb64, side: T.DoubleSide }),
  )
  ring.rotation.x = -Math.PI / 2
  scene.add(marker, ring, sparkles)
  function update(run?: PetRun) {
    marker.visible = !!run && !run.returning
    sparkles.visible = !!run?.returning
    ring.visible = !!run
    if (!run) return
    const { x, z } = run,
      ground = floorAt(x, z),
      u = Math.max(0, run.elapsed / swoopTime - 1)
    marker.position.set(x, ground + 0.36, z)
    marker.rotation.y = run.elapsed * 5
    ring.position.set(x, ground + 0.06, z)
    ring.scale.setScalar(1 + u)
    if (!sparkles.visible) return
    sparkles.position.set(x, ground + 0.4, z)
    for (let i = 0; i < sparkles.count; i++) {
      const a = i * 2.4,
        r = 0.38 + u * (i % 2 ? 2.2 : 1.55)
      point.position.set(
        Math.sin(a) * r,
        (1.25 + (i % 5) * 0.3) * Math.sin(u * 2.3) - 0.55 * u,
        Math.cos(a) * r,
      )
      point.rotation.set(0, a * 0.1, 0.35 * Math.sin(a + u * 7))
      point.scale.setScalar((1.1 + 0.42 * Math.sin(a + u * 10)) * (1 - u))
      point.updateMatrix()
      sparkles.setMatrixAt(i, point.matrix)
    }
    sparkles.instanceMatrix.needsUpdate = true
  }
  return {
    update,
    dispose() {
      for (const mesh of [marker, sparkles, ring]) {
        mesh.removeFromParent()
        disposeTree(mesh, mesh !== sparkles)
      }
    },
  }
}

export function follower(scene: T.Scene, local = false) {
  let model: ReturnType<typeof petRig> | undefined
  let effect: ReturnType<typeof pickupFX> | undefined
  let current: Hero['activePetId'] = null
  const home = new T.Vector3(),
    target = new T.Vector3()
  let fresh = true
  function dispose() {
    model?.dispose()
    effect?.dispose()
    model = effect = undefined
    current = null
    fresh = true
  }
  function update(h: Hero, dt: number, t: number, x = h.x, z = h.z) {
    const id = h.activePetId
    if (id !== current) {
      dispose()
      if (!isPet(id)) return
      current = id
      model = petRig(id)
      scene.add(model.root)
    }
    if (!model) return
    const { root } = model,
      fox = id === 'kitsune'
    root.visible = !h.downed && h.hp > 0 && !(fox && h.flying)
    const run = local && root.visible ? h.petRun : undefined
    if (run) effect ??= pickupFX(scene)
    effect?.update(run)
    if (!root.visible) {
      fresh = true
      return
    }
    const yaw = h.yaw
    const side = h.flying ? 6.8 : h.riding >= 0 ? 2.6 : 1.72
    const back = h.flying ? 2.3 : 0.52
    target.set(
      x + Math.cos(yaw) * side - Math.sin(yaw) * back,
      h.y + (h.flying ? 3.8 : h.riding >= 0 ? 2.84 : 1.97),
      z + Math.sin(yaw) * side + Math.cos(yaw) * back,
    )
    const jump = fresh || home.distanceToSquared(target) > 144
    home.lerp(target, jump ? 1 : 1 - Math.exp(-dt * (h.flying ? 12 : 8)))
    const floor = floorAt(home.x, home.z)
    if (fox) {
      const base = floor + 0.46
      home.y = jump
        ? base
        : Math.max(base, root.position.y + (base - root.position.y) * (1 - Math.exp(-dt * 14)))
    } else home.y = Math.max(floor + 1.15, home.y)
    root.position.copy(home)
    let facing = Math.PI - yaw,
      dive = 0
    if (run) {
      const u = Math.min(1, Math.max(0, 1 - Math.abs(1 - run.elapsed / swoopTime)))
      dive = u * u * (3 - 2 * u)
      const dx = run.x - home.x,
        dz = run.z - home.z
      if (dx * dx + dz * dz > 0.1) facing = Math.atan2(dx, dz) + (run.returning ? Math.PI : 0)
      target.set(run.x, floorAt(run.x, run.z) + (fox ? 0.55 : 0.89), run.z)
      root.position.lerp(target, dive)
      root.position.y += Math.sin(Math.PI * dive) * (fox ? 0.7 : 0.44)
    }
    const minY = floorAt(root.position.x, root.position.z) + (fox ? 0.45 : 0.8)
    root.position.y = Math.max(minY, root.position.y)
    const angle = facing - root.rotation.y
    root.rotation.y +=
      Math.atan2(Math.sin(angle), Math.cos(angle)) * (fresh ? 1 : 1 - Math.exp(-dt * (run ? 19 : 10)))
    root.rotation.z = fox ? 0 : -0.12 * Math.sin(angle)
    const pace = Math.min(1, h.speed / 5)
    model.animate(t, pace, dive)
    fresh = false
  }
  return {
    update,
    dispose,
    get id() {
      return model?.root.visible ? current : null
    },
  }
}
