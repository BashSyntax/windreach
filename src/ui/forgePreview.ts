import * as T from 'three'
import type { Role } from '../classes.ts'
import { Batch, disposeTree } from '../world/mesh.ts'
import { forgeShape, weaponAura } from '../world/weapon.ts'
import { GraphicsSettings, quality } from '../graphics/graphicsSettings.ts'

// Isolate the selected weapon, even for an unworn item. No character stats,
// transmog or equipment flags are mutated to preview an upgrade.
export function forgePreview(signal: AbortSignal) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-24, 24, 12, -12, 0.1, 150)
  const canvas = renderer.domElement
  camera.position.z = 65
  const sun = new T.DirectionalLight(0xffedcb, 2.1)
  sun.position.set(-2, 4, 4)
  scene.add(sun, new T.HemisphereLight(0xfffaff, 0xcdb9f9, 1.65))
  const mount = new T.Group()
  scene.add(mount)
  let effect: ReturnType<typeof weaponAura> | undefined,
    shape = '',
    frame = 0,
    level = 0,
    budget = 1,
    extent = 0,
    height = 0
  function clear() {
    effect?.material.dispose()
    effect?.glitter.dispose()
    disposeTree(mount)
    mount.clear()
  }
  function draw(ms: number) {
    if (!canvas.isConnected) {
      frame = 0
      return
    }
    frame = requestAnimationFrame(draw)
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    if (
      canvas.width !== 2 * w ||
      canvas.height !== 2 * h ||
      camera.top !== Math.max(height, (extent * h) / w)
    ) {
      renderer.setSize(w * 2, h * 2, false)
      camera.top = Math.max(height, (extent * h) / w)
      camera.right = (camera.top * w) / h
      camera.bottom = -camera.top
      camera.left = -camera.right
      camera.updateProjectionMatrix()
    }
    mount.rotation.x = 0.26 * Math.sin(ms * 0.00085)
    effect?.update(ms * 0.001, level, budget)
    renderer.render(scene, camera)
  }
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame)
      clear()
      renderer.dispose()
      renderer.forceContextLoss()
    },
    { once: true },
  )
  return (host: Element, role: Role, tier: number, plus: number) => {
    if (shape !== role + tier) {
      shape = role + tier
      clear()
      extent = role === 'Warrior' ? 17.5 : role === 'Mage' ? 27 : role === 'Archer' ? 24 : 22
      height = role === 'Mage' ? 15 : role === 'Archer' ? 13 : 12.5
      const batch = new Batch()
      forgeShape(batch, role, tier)
      const blade = batch.mesh()
      const weapons = role === 'Assassin' ? [blade, blade.clone()] : [blade]
      blade.geometry.computeBoundingBox()
      const center = blade.geometry.boundingBox!.getCenter(new T.Vector3())
      weapons.forEach((mesh, i) => {
        mesh.rotation.set(0, role === 'Archer' ? 1.22 : 0.32, -1.27 + i * 3.14, 'ZXY')
        mesh.position.copy(center).applyQuaternion(mesh.quaternion).negate()
        if (weapons.length === 2) mesh.position.x += i ? 9 : -9
        mount.add(mesh)
      })
      effect = weaponAura(weapons, role)
    }
    budget = quality(new GraphicsSettings().current).particles
    level = plus
    canvas.setAttribute('aria-label', role + ' weapon +' + level)
    host.append(canvas)
    if (!frame) frame = requestAnimationFrame(draw)
  }
}
