import * as T from 'three'
import { legacyDragon } from '../world/models.ts'
import { buildMount } from '../mounts/builders/index.ts'
import { mountMagic } from '../world/mountMagic.ts'
import { disposeTree } from '../world/mesh.ts'
import { signatures } from '../mounts.ts'

// Fixed orbit envelopes in the orthographic camera's space, indexed by mount.
// [pedestal radius, maximum radial reach, bottom, top] across idle, run, flight
// and skill poses. A turn or wing beat must never reframe the stage.
const exhibits = [
  [1.5, 2.55, -0.67, 3.85],
  [1.6, 2.6, -0.7, 2.4],
  [1.86, 2.6, -0.77, 2.45],
  [1.72, 3.15, -0.73, 2.9],
  [1.94, 4.45, -0.79, 1.95],
  [2, 2.7, -0.8, 3.9],
  [2.25, 5.75, -1.95, 7.5],
  [2.65, 6.6, -1.3, 7.9],
  [4.4, 8.5, -3.5, 11.4],
  [4.4, 8.5, -3.5, 11.4],
  [2.15, 2.4, -0.85, 3.75],
  [2.54, 6.3, -2.45, 8.35],
  [3.05, 6.1, -1.1, 7.05],
]

export function frameExhibit(camera: T.OrthographicCamera, id: number, aspect: number) {
  const [, radius, bottom, top] = exhibits[id]
  const cy = (bottom + top) / 2
  const half = Math.max((top - bottom) * 0.54, (radius * 1.06) / aspect)
  camera.right = half * aspect
  camera.left = -camera.right
  camera.top = cy + half
  camera.bottom = cy - half
  camera.updateProjectionMatrix()
}

export function stage(signal: AbortSignal) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  const canvas = renderer.domElement,
    scene = new T.Scene(),
    camera = new T.OrthographicCamera(-6, 6, 4, -4, 0.1, 100)
  const rig = new T.Group(),
    magic = mountMagic(rig)
  const models = new Map<number, ReturnType<typeof legacyDragon> | ReturnType<typeof buildMount>>()
  const sun = new T.DirectionalLight(0xffedd1, 2.6),
    flare = new T.PointLight(0xff3300, 0, 10)
  sun.position.set(-4, 8, 5)
  scene.add(rig, sun, new T.HemisphereLight(0xf2faff, 0xb996be, 2.2), flare)
  const dais = new T.Mesh(
    new T.CylinderGeometry(1, 1.1, 0.26, 16),
    new T.MeshStandardMaterial({ color: 0x323d58 }),
  )
  const trim = new T.Mesh(
    new T.TorusGeometry(1, 0.014, 6, 64),
    new T.MeshBasicMaterial({ color: 0xfad282 }),
  )
  trim.rotation.x = Math.PI / 2
  dais.position.y = -0.14
  const stars = new T.BufferGeometry()
  const field = Array.from({ length: 120 }, (_, j) => [
    Math.sin(j * 43.1) * 16,
    Math.cos(j * 17.1) * 8 + 2,
    -5 - (j % 3),
  ]).flat()
  stars.setAttribute('position', new T.Float32BufferAttribute(field, 3))
  const sky = new T.Points(
    stars,
    new T.PointsMaterial({
      color: 0xffedcb,
      size: 1.95,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.6,
    }),
  )
  const seals = new T.InstancedMesh(new T.BoxGeometry(0.016, 0.01, 0.096), trim.material, 48)
  const mark = new T.Object3D()
  for (let j = 0; j < 48; j++) {
    const a = (j * Math.PI) / 24
    mark.rotation.y = a
    mark.position.set(0.89 * Math.sin(a), 0.01, 0.89 * Math.cos(a))
    mark.scale.z = j % 4 ? 0.46 : 1
    mark.updateMatrix()
    seals.setMatrixAt(j, mark.matrix)
  }
  scene.add(sky, dais, trim, seals)
  camera.position.set(0, 6, 24)
  camera.lookAt(0, 0, 0)
  let phase = 0,
    dragging = false,
    resume = 0,
    framed = -1
  let id = -1,
    frame = 0,
    yaw = 2.34,
    last = 0,
    skill = -1,
    start = 0,
    run = false,
    flight = false,
    prev = 0
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary) return
    canvas.setPointerCapture(e.pointerId)
    last = e.clientX
    dragging = true
  }
  canvas.onlostpointercapture = () => {
    dragging = false
    resume = performance.now() / 1000 + 1.6
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      yaw += (e.clientX - last) * 0.013
      last = e.clientX
    }
  }
  function draw(ms: number) {
    if (!canvas.isConnected) {
      dragging = false
      frame = 0
      return
    }
    frame = requestAnimationFrame(draw)
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      t = ms * 0.001,
      dt = Math.min(0.04, t - prev)
    prev = t
    if (!w || !h) return
    if (framed !== id || canvas.width !== w * 2 || canvas.height !== h * 2) {
      renderer.setSize(w * 2, h * 2, false)
      frameExhibit(camera, id, w / h)
      framed = id
    }
    const model = models.get(id)!,
      air = id >= 6,
      elapsed = t - start
    if (elapsed >= 2) skill = -1
    const casting = skill >= 0
    if (!dragging && t > resume) yaw += dt * 0.33
    rig.rotation.y = yaw
    const [size] = exhibits[id]
    dais.scale.set(size, 1, size)
    trim.scale.setScalar(size)
    seals.scale.setScalar(size)
    seals.rotation.y = t * 0.13
    sky.position.y = Math.sin(t * 0.31) * 0.35
    if ('archetypeId' in model) {
      model.animate(
        t,
        run || casting || flight ? 16 : 0,
        dt,
        flight ? 0.42 * Math.sin(2 * t) : 0,
        flight ? 1 : 0,
        casting,
      )
      model.root.position.y = flight ? 0.91 : 0
    } else {
      phase += dt * (flight || casting ? 1.6 : run ? 1.25 : 0.48)
      model.animate(phase, flight ? 0 : casting ? 0.12 : 0.61, flight ? 0.58 * Math.sin(t * 2) : 0)
      model.root.position.y =
        (flight ? 2.9 : 1.62) +
        0.12 * Math.sin(t * 2) +
        (skill === 6 ? 1.24 * Math.cos(Math.min(1, elapsed / 0.75) * Math.PI) : 0)
      model.root.rotation.z = flight ? 0.17 * Math.sin(t * 2) : 0
      model.root.rotation.x = casting ? (skill === 6 ? -0.32 : 0.13) * Math.sin(elapsed * 1.57) : 0
    }
    magic.update(
      skill,
      elapsed,
      t,
      air ? model.jaw : undefined,
      flight && air ? model.tipsWorld : undefined,
      true,
    )
    flare.intensity = casting ? 22 + 6 * Math.sin(22 * t) : 0
    if (casting) {
      flare.color.setHex(signatures[skill].color)
      if (air) model.jaw.getWorldPosition(flare.position)
      else flare.position.set(0, 1, 1)
    }
    renderer.render(scene, camera)
  }
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame)
      for (const model of models.values()) {
        if ('dispose' in model) model.dispose()
        else {
          model.root.removeFromParent()
          disposeTree(model.root)
        }
      }
      models.clear()
      disposeTree(scene, true)
      renderer.dispose()
      renderer.forceContextLoss()
    },
    { once: true },
  )
  return {
    mount(el: Element, i: number) {
      if (id !== i || el.id === 'prize') {
        models.get(id)?.root.removeFromParent()
        id = i
        run = flight = false
        skill = -1
        yaw = 2.34
        framed = -1
        if (!models.has(i)) {
          const m = i === 8 || i === 9 ? legacyDragon(i) : buildMount(i)
          models.set(i, m)
        }
        rig.add(models.get(i)!.root)
      }
      el.append(canvas)
      if (!frame) frame = requestAnimationFrame(draw)
    },
    get state() {
      return { flight, run }
    },
    play(which: string) {
      if (which === 'flight' && id >= 6) {
        flight = !flight
        run = false
      } else if (which === 'run') {
        run = !run
        flight = false
      } else {
        skill = Number(which)
        start = performance.now() / 1000
        yaw = 2.14
      }
      return { flight, run }
    },
  }
}
