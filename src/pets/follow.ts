import * as T from 'three'
import { floorAt } from '../world/land.ts'
import { Batch, disposeTree } from '../world/mesh.ts'
import { groundedPet, pets, isPet, swoopTime, type PetRun } from '../pets.ts'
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

export function summonScale(u: number) {
  const rise = Math.min(1, u / 0.68)
  return 0.05 + 1.03 * rise * rise * (3 - 2 * rise) - 0.08 * Math.max(0, (u - 0.68) / 0.32)
}
export function summoning(color: string, vanish: boolean) {
  const root = new T.Group()
  root.name = 'Runic summoning circle'
  const glow = new T.MeshBasicMaterial({
    color,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.AdditiveBlending,
  })
  const disk = new T.Mesh(
    new T.RingGeometry(0.38, 1.48, 64),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      uniforms: { tint: { value: glow.color }, alpha: { value: 1 } },
      vertexShader: `varying vec2 p;
    void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;uniform vec3 tint;uniform float alpha;
    void main(){
      float r=length(p), a=atan(p.y,p.x);
      float ring=min(min(abs(r-1.33),abs(r-1.24)),abs(r-.87));
      float rune=abs(abs(fract(a*3.81972)-.5)*.46+abs(r-1.05)-.135);
      float star=abs(r*cos(mod(a,1.047198)-.52360)-.73);
      float d=min(min(ring,rune),star);
      float ink=1.-smoothstep(.008,.028+fwidth(d),d);
      gl_FragColor=vec4(tint+vec3(.26*ink),alpha*(ink+.42*exp(-12.*d)));
    }`,
    }),
  )
  disk.rotation.x = -Math.PI / 2
  const diamond = new T.OctahedronGeometry(0.065)
  diamond.scale(1, 2.8, 1)
  const stars = new T.InstancedMesh(diamond, glow, 36)
  stars.frustumCulled = false
  stars.name = 'Summon spiral'
  const pivot = new T.Object3D()
  root.add(disk, stars)
  return {
    root,
    tick(u: number, y: number) {
      const size = vanish ? 1 - u : 1 - (1 - u) ** 3
      disk.scale.setScalar(size)
      disk.rotation.z = u * 2.5
      disk.material.uniforms.alpha.value = Math.min(1, (1 - u) * 3.5)
      glow.opacity = Math.min(1, 4 * (1 - u))
      for (let i = 0; i < stars.count; i++) {
        const a = i * 2.4 + u * (i % 2 ? 5 : -4),
          r = size * (0.46 + (i % 9) * 0.105)
        pivot.position.set(Math.cos(a) * r, (y + 1.15) * u * (0.34 + (i % 11) / 10), Math.sin(a) * r)
        pivot.rotation.set(0.2 * Math.sin(a), a, 0.4 * Math.cos(a))
        pivot.scale.setScalar(0.86 + 0.47 * Math.sin(a + u * 15))
        pivot.updateMatrix()
        stars.setMatrixAt(i, pivot.matrix)
      }
      stars.instanceMatrix.needsUpdate = true
    },
    dispose() {
      root.removeFromParent()
      disposeTree(root, true)
    },
  }
}

export function follower(scene: T.Scene, local = false) {
  let model: ReturnType<typeof petRig> | undefined
  let effect: ReturnType<typeof pickupFX> | undefined
  let current: Hero['activePetId'] = null
  const home = new T.Vector3(),
    target = new T.Vector3()
  const container = new T.Group()
  let entrance: ReturnType<typeof summoning> | undefined
  let elapsed = 0,
    dismissing = false,
    from = 1
  let fresh = true
  function dispose() {
    entrance?.dispose()
    entrance = undefined
    container.removeFromParent()
    dismissing = false
    elapsed = 0
    model?.dispose()
    effect?.dispose()
    model = effect = undefined
    current = null
    fresh = true
  }
  function update(h: Hero, dt: number, t: number, x = h.x, z = h.z) {
    const id = h.activePetId
    if (id !== current || (dismissing && id)) {
      if (!isPet(id)) {
        if (!model) return
        if (!dismissing) {
          dismissing = true
          elapsed = 0
          from = model.root.scale.x
          entrance?.dispose()
          entrance = summoning('#ffbe47', true)
          container.add(entrance.root)
          model.root.traverse((node) => {
            if (node instanceof T.Mesh) {
              node.material.transparent = true
              node.material.depthWrite = false
            }
          })
        }
      } else {
        dispose()
        current = id
        model = petRig(id)
        entrance = summoning(pets[id].color, false)
        container.add(model.root, entrance.root)
        scene.add(container)
      }
    }
    if (!model || !current) return
    const { root } = model,
      walking = groundedPet(current) && !h.flying
    elapsed += dt
    if (dismissing && elapsed >= 0.35) return dispose()
    root.visible = !h.downed && h.hp > 0 && !(current === 'kitsune' && h.flying)
    if (entrance) entrance.root.visible = root.visible
    const run = local && !dismissing && root.visible ? h.petRun : undefined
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
      walking ? floorAt(x, z) + 0.46 : h.y + (h.flying ? 3.8 : h.riding >= 0 ? 2.84 : 1.97),
      z + Math.sin(yaw) * side + Math.cos(yaw) * back,
    )
    const jump = fresh || home.distanceToSquared(target) > 144
    home.lerp(target, jump ? 1 : 1 - Math.exp(-dt * (h.flying ? 12 : 8)))
    const floor = floorAt(home.x, home.z)
    if (walking) {
      const base = floor + 0.46
      home.y = jump ? base : Math.max(base, home.y + (base - home.y) * (1 - Math.exp(-dt * 14)))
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
      target.set(run.x, floorAt(run.x, run.z) + (walking ? 0.55 : 0.89), run.z)
      root.position.lerp(target, dive)
      root.position.y += Math.sin(Math.PI * dive) * (walking ? 0.7 : 0.44)
    }
    const minY = floorAt(root.position.x, root.position.z) + (walking ? 0.45 : 0.8)
    root.position.y = Math.max(minY, root.position.y)
    const angle = facing - root.rotation.y
    root.rotation.y +=
      Math.atan2(Math.sin(angle), Math.cos(angle)) * (fresh ? 1 : 1 - Math.exp(-dt * (run ? 19 : 10)))
    root.rotation.z = walking ? 0 : -0.12 * Math.sin(angle)
    const pace = Math.min(1, h.speed / 5)
    if (entrance) {
      const u = Math.min(1, elapsed / (dismissing ? 0.35 : 0.65))
      const base = floorAt(root.position.x, root.position.z) + 0.09
      entrance.root.position.set(root.position.x, base, root.position.z)
      entrance.tick(u, root.position.y - base)
      if (dismissing) {
        root.scale.setScalar(from * (1 - u * u))
        root.traverse((node) => {
          if (node instanceof T.Mesh || node instanceof T.Sprite) node.material.opacity = 1 - u
        })
      } else {
        root.scale.setScalar(summonScale(u))
        root.position.y += 0.46 * Math.sin(Math.PI * u)
        root.rotation.y = facing + Math.PI * 2 * (1 - u) ** 2
        if (u === 1) {
          entrance.dispose()
          entrance = undefined
        }
      }
    }
    model.animate(t, pace, dive)
    fresh = false
  }
  return {
    update,
    dispose,
    get id() {
      return model?.root.visible && !dismissing ? current : null
    },
  }
}
