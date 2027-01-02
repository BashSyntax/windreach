import { GraphicsSettings, quality } from '../graphics/graphicsSettings.ts'
import * as T from 'three'
import { knight } from '../world/models.ts'
import { disposeTree } from '../world/mesh.ts'
import type { Looks } from '../cosmetics.ts'
import type { Link } from '../link.ts'
import { worn } from '../progression.ts'

export function paperdoll(link: Pick<Link, 'hero'>, signal: AbortSignal) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  const canvas = renderer.domElement,
    scene = new T.Scene(),
    camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.1, 20)
  const hero = knight(link.hero.role)
  const sun = new T.DirectionalLight(0xffedd3, 2.4)
  sun.position.set(2, 4, 4)
  scene.add(hero.root, sun, new T.HemisphereLight(0xfffafa, 0xcdb9f9, 2))
  for (const r of [0.85, 0.96]) {
    const ring = new T.Mesh(
      new T.RingGeometry(r - 0.018, r, 64),
      new T.MeshBasicMaterial({ color: 0xefbd62, side: T.DoubleSide }),
    )
    ring.rotation.x = -Math.PI / 2
    scene.add(ring)
  }
  camera.position.set(0, 2.4, 7)
  camera.lookAt(0, 1.15, 0)
  let preview: Looks | undefined,
    particles = 1
  let yaw = Math.PI - 0.85,
    prev = 0,
    frame = 0
  canvas.setAttribute('aria-label', 'Drag to rotate your hero')
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    prev = e.clientX
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      yaw += (e.clientX - prev) * 0.021
      prev = e.clientX
    }
  }
  function draw(t: number) {
    if (!canvas.isConnected) {
      frame = 0
      return
    }
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    frame = requestAnimationFrame(draw)
    if (!w || !h) return
    if (canvas.width !== w * 2 || canvas.height !== h * 2) {
      renderer.setSize(w * 2, h * 2, false)
      const wide = !!preview || link.hero.transmog?.weapon != null
      camera.top = wide ? Math.max(1.78, (1.71 * h) / w) : Math.max(1.55, (1.35 * h) / w)
      camera.bottom = -camera.top
      camera.right = (camera.top * w) / h
      camera.left = -camera.right
      camera.updateProjectionMatrix()
    }
    hero.animate(
      t / 1000,
      1 / 60,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      2,
      1,
      -1,
      worn(link.hero, 0)?.plus,
      undefined,
      false,
      particles,
    )
    const player = link.hero,
      looks = preview ?? player.transmog
    hero.dress(player.growth.gear, looks, player.hideHelmet)
    hero.root.rotation.y = yaw + 0.035 * Math.sin(t * 0.001)
    // Center the widest silhouettes as the preview turns.
    const legendary = (looks?.weapon ?? worn(player, 0)?.tier) === 4
    const offset = !legendary
      ? 0
      : player.role === 'Warrior'
        ? -0.55 * Math.sin(yaw)
        : player.role === 'Mage'
          ? 0.19 * Math.cos(yaw)
          : 0
    camera.position.x = offset
    camera.lookAt(offset, 1.15, 0)
    renderer.render(scene, camera)
  }
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame)
      disposeTree(scene)
      hero.auraMaterial.dispose()
      hero.glitter.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
    { once: true },
  )
  return (el: Element, looks?: Looks) => {
    particles = quality(new GraphicsSettings().current).particles
    preview = looks
    el.append(canvas)
    if (!frame) frame = requestAnimationFrame(draw)
  }
}
