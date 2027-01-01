import * as T from 'three'
import type { Hero } from '../game.ts'
import { fishingTargets, hearth, piers, veins } from '../lifeSkills.ts'
import { distance, floorAt, random, smooth } from './land.ts'
import { Batch, bone, part, shade, stone } from './mesh.ts'
import type { knight } from './models.ts'

const brass = 0xe5a648,
  oak = 0x94502c,
  bark = 0x4b2a23,
  slate = 0x4c4351
const bright = new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(1.85, 1.55, 1.32) })
function fishingPier(scene: T.Scene, index: number) {
  const site = piers[index],
    target = fishingTargets[index]
  const root = part(scene, site.x, floorAt(site.x, site.z), site.z)
  const b = new Batch(),
    light = new Batch(),
    r = random(642 + index)
  const y = site.lake ? 0.04 - root.position.y : 0.07
  // Stepped banks, lily pads, reed clusters and reflected sky on the shallows.
  if (!site.lake) {
    for (let row = -6; row <= 6; row++) {
      const z = row * 0.5,
        span = 0.5 * Math.round(Math.sqrt(47 - row * row))
      const tint = index === 3 ? 0x338bb3 : 0x197e86
      b.box(-4.4, y - 0.08, z, span * 2, 0.16, 0.5, shade(tint, 0.76 + r() * 0.44))
      for (let j = 0; j < 4; j++)
        b.top(
          -4.4 + (r() * 1.8 - 0.95) * span,
          y + 0.006,
          z + r() * 0.36 - 0.22,
          0.1 + r() * 0.5,
          0.04,
          0x6ec8c9,
        )
      for (const side of [-1, 1]) {
        const x = -4.4 + side * span
        if (side > 0 && Math.abs(row) < 3) continue
        const h = 0.18 + r() * 0.31
        b.box(x, h / 2, z, 0.75, h, 0.56, shade(index === 3 ? 0x92adcf : 0x696472, 0.7 + r() * 0.65))
        b.box(x, h, z, 0.76, 0.08, 0.57, index === 3 ? 0xe4f6ff : 0x769143)
        if (r() < 0.27)
          for (let j = 0; j < 4; j++) {
            const u = x + r() * 0.5 - 0.25,
              len = 0.3 + r() * 0.68
            b.box(u, h + len / 2, z, 0.055, len, 0.055, 0x619344)
            b.box(u, h + len, z, 0.082, 0.24, 0.085, 0xa65829)
          }
      }
    }
    for (const side of [-1, 1]) b.box(-4.4, 0.09, side * 3.23, 3.2, 0.28, 0.44, 0x877f75)
    for (const [x, z] of [
      [-3, 1.76],
      [-5.77, -1.91],
      [-5.28, -2.06],
      [-6, 1.28],
    ]) {
      b.box(x, y + 0.02, z, 0.61, 0.03, 0.45, 0x699a46)
      b.box(x, y + 0.02, z, 0.44, 0.036, 0.62, 0x6fa449)
      if (z > 0) {
        b.box(x, y + 0.11, z, 0.29, 0.12, 0.27, 0xff99af)
        b.box(x, y + 0.18, z, 0.15, 0.08, 0.15, 0xffefa4)
      }
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = 1 - i * 0.43
    b.box(x, 0.005, 0, 0.415, 0.19, 2.26 + r() * 0.08, shade(oak, 0.83 + r() * 0.5))
    for (const z of [-0.85, 0.85]) b.box(x, 0.106, z, 0.064, 0.02, 0.064, brass)
  }
  for (const z of [-1.12, 1.12]) {
    for (const x of [0.7, -1.84]) {
      b.box(x, -0.26, z, 0.26, 1.54, 0.26, bark)
      b.box(x, 0.41, z, 0.29, 0.12, 0.29, brass)
    }
  }
  // A hooded lantern on the far rail, clear of the casting arc.
  b.box(-1.84, 1.37, 1.12, 0.19, 2.74, 0.19, bark)
  b.box(-2.18, 2.54, 1.12, 1.13, 0.16, 0.19, oak)
  b.box(-2.49, 2.28, 1.12, 0.065, 0.48, 0.065, brass)
  light.box(-2.49, 1.85, 1.12, 0.36, 0.5, 0.36, 0xffbc4f)
  for (const h of [1.56, 2.14]) {
    b.box(-2.49, h, 1.12, 0.54, 0.11, 0.54, slate)
    b.box(-2.49, h + 0.06, 1.12, 0.42, 0.064, 0.42, brass)
  }
  root.add(b.mesh(stone, false), light.mesh(bright, false))
  const ripple = new T.Mesh(
    new T.RingGeometry(0.93, 1, 32),
    new T.MeshBasicMaterial({ color: 0xbcfff9, transparent: true, opacity: 0.76, depthWrite: false }),
  )
  ripple.rotation.x = -Math.PI / 2
  ripple.position.set(target.x - site.x, y + 0.041, 0)
  root.add(ripple)
  return { root, ripple, water: root.position.y + y }
}

function campfire(scene: T.Scene) {
  const root = part(scene, hearth.x, floorAt(hearth.x, hearth.z), hearth.z)
  const b = new Batch(),
    fire = new Batch()
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6
    b.box(
      Math.cos(angle) * 0.88,
      0.16,
      Math.sin(angle) * 0.88,
      0.41,
      0.32 + (i % 3) * 0.06,
      0.41,
      i % 2 ? slate : 0x716470,
    )
  }
  for (const sign of [-1, 1]) {
    b.box(0, 0.27, sign * 0.32, 1.52, 0.28, 0.26, bark)
    b.box(sign * 0.36, 0.47, 0, 0.25, 0.23, 1.29, oak)
    b.box(sign * 1.13, 1.04, 0, 0.14, 2.08, 0.14, bark)
    b.box(sign * 1.13, 1.67, 0, 0.18, 0.21, 0.18, brass)
  }
  b.box(0, 1.91, 0, 2.68, 0.13, 0.14, slate)
  b.box(0, 1.57, 0, 0.06, 0.7, 0.06, brass)
  b.box(0, 1.06, 0, 0.85, 0.48, 0.8, 0x29212d)
  b.box(0, 1.26, 0, 0.96, 0.1, 0.92, brass)
  b.box(0, 1.32, 0, 0.8, 0.04, 0.77, 0xda6226)
  for (let i = 0; i < 9; i++) {
    const x = 0.46 * Math.cos(i * 0.7),
      z = 0.46 * Math.sin(i * 0.7)
    fire.box(x, 0.52, z, 0.29, 0.52, 0.29, 0xff5710)
    fire.box(x, 0.68, z, 0.15, 0.46 + (i % 3) * 0.19, 0.19, 0xffbd24)
  }
  fire.box(0, 0.43, 0, 0.88, 0.5, 0.89, 0xffec64)
  const flames = fire.mesh(bright, false)
  root.add(b.mesh(stone, false), flames)
  const glow = new T.Mesh(
    new T.CircleGeometry(2.4, 32),
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader:
        'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 v;void main(){gl_FragColor=vec4(1.,.29,.03,pow(1.-min(1.,length(v-.5)*2.),2.));}',
    }),
  )
  glow.rotation.x = -Math.PI / 2
  glow.position.y = 0.055
  root.add(glow)
  return { root, flames }
}

function deposits(scene: T.Scene) {
  const base = new Batch(),
    ore = new Batch(),
    r = random(483)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      h = 0.27 + r() * 0.48
    base.box(
      Math.cos(a) * 0.84,
      h / 2,
      Math.sin(a) * 0.75,
      0.38 + r() * 0.55,
      h,
      0.55,
      shade(0x443e50, 0.6 + r()),
      0.56,
    )
  }
  base.box(0, 0.41, 0, 1.49, 0.82, 1.29, 0x574f61, 0.5)
  for (const [x, z, h, w] of [
    [-0.58, 0, 1.05, 0.43],
    [0, 0.1, 1.58, 0.5],
    [0.47, -0.23, 1.16, 0.48],
    [0.5, 0.47, 0.62, 0.34],
    [-0.4, 0.53, 0.55, 0.29],
  ]) {
    const y = 0.64
    for (let j = 0; j < 4; j++) {
      const s = w * (1 - 0.18 * j)
      ore.box(
        x * (1 + j * 0.1),
        y + h * (j + 0.5) * 0.25,
        z,
        s,
        h * 0.26,
        s,
        shade(0xffffff, 0.36 + j * 0.21),
        0.8,
      )
      ore.box(x * (1 + j * 0.1) - s * 0.25, y + h * (j + 0.5) * 0.25, z, 0.06, h * 0.26, s + 0.02, 0xffffff)
    }
  }
  const rocks = new T.InstancedMesh(base.mesh().geometry, stone, veins.length)
  const gems = new T.InstancedMesh(ore.mesh().geometry, bright, veins.length)
  scene.add(rocks, gems)
  const matrix = new T.Matrix4()
  const active = veins.map((v, i) => {
    matrix.makeTranslation(v.x, floorAt(v.x, v.z), v.z)
    rocks.setMatrixAt(i, matrix)
    gems.setMatrixAt(i, matrix)
    gems.setColorAt(i, new T.Color([0xffb37a, 0x54dafa, 0xc38aff][v.tier]))
    return true
  })
  gems.computeBoundingSphere()
  return (p: Hero) => {
    let nearby = false
    for (let i = 0; i < veins.length; i++) {
      const v = veins[i],
        up = !p.depleted?.[i]
      if (!nearby && Math.abs(p.x - v.x) < 58 && distance(p, v) < 58) nearby = true
      if (active[i] === up) continue
      active[i] = up
      rocks.getMatrixAt(i, matrix)
      if (!up) matrix.makeScale(0, 0, 0)
      gems.setMatrixAt(i, matrix)
      gems.instanceMatrix.needsUpdate = true
    }
    rocks.visible = gems.visible = nearby
  }
}

export function lifeScene(scene: T.Scene, model: ReturnType<typeof knight>) {
  const docks = piers.map((_, i) => fishingPier(scene, i))
  const fire = campfire(scene),
    updateOre = deposits(scene)
  const grip = part(model.elbows[1], 0, -4.3, 0)
  const rod = bone(grip, (b) => {
    b.box(0, 0, 0, 1.9, 10, 1.9, bark)
    b.box(0, 13, 0, 1.17, 17, 1.17, oak)
    b.box(0, 27, 0, 0.81, 12, 0.81, 0xb0662c)
    b.box(0, 37.5, 0, 0.59, 10, 0.59, 0x602f23)
    for (const y of [-5, 4, 6, 20, 32, 42])
      b.box(0, y, 0, y < 10 ? 2.1 : 1.35, 1, y < 10 ? 2.1 : 1.35, brass)
    b.box(0, 3, -2.3, 2.7, 3.7, 3.25, slate)
    b.box(1.48, 3, -2.3, 0.64, 2.6, 2.45, brass)
  })
  const axe = bone(grip, (b) => {
    b.box(0, 5.8, 0, 1.55, 20, 1.55, oak)
    for (const y of [-4, 2, 11, 16]) b.box(0, y, 0, 1.95, 1.4, 1.95, brass)
    b.box(0, 14.3, 0, 2.54, 3.2, 7.5, 0x8095b4)
    for (const sign of [-1, 1])
      for (let j = 0; j < 4; j++)
        b.box(
          0,
          14 - j * j * 0.26,
          sign * (4 + j * 1.32),
          2.21 - j * 0.41,
          2.91 - j * 0.51,
          1.72,
          j < 2 ? 0x92a6c1 : 0xdbf0ff,
        )
    b.box(0, 14.3, 0, 2.9, 3.5, 2.9, brass)
  })
  const bob = new Batch()
  bob.box(0, 0, 0, 0.21, 0.21, 0.21, 0xfff6ce)
  bob.box(0, 0.18, 0, 0.21, 0.17, 0.21, 0xff342a)
  bob.box(0, 0.32, 0, 0.058, 0.16, 0.058, brass)
  const float = bob.mesh(bright, false)
  const thread = new T.BufferAttribute(new Float32Array(9), 3)
  const line = new T.Line(
    new T.BufferGeometry().setAttribute('position', thread),
    new T.LineBasicMaterial({ color: 0xffefc0 }),
  )
  line.frustumCulled = false
  const sparks = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 0xffdf6b }), 14)
  sparks.frustumCulled = false
  scene.add(float, line, sparks)
  grip.visible = line.visible = float.visible = sparks.visible = false
  const tip = new T.Vector3(),
    matrix = new T.Matrix4()
  function update(p: Hero, t: number, reduced: boolean) {
    const a = p.activity
    updateOre(p)
    fire.root.visible = distance(p, hearth) < 43
    if (fire.root.visible)
      fire.flames.scale.y = reduced ? 1 : 0.93 + 0.13 * Math.sin(t * 12) + 0.08 * Math.sin(t * 18)
    for (let i = 0; i < docks.length; i++) {
      const d = docks[i]
      d.root.visible = distance(p, piers[i]) < 53
      if (!d.root.visible) continue
      const bite = a?.kind === 'fish' && a.index === i && a.time >= a.wait
      d.ripple.scale.setScalar(
        reduced ? 0.61 : bite ? 0.3 + (((a.time - a.wait) * 2) % 1) : 0.61 + 0.13 * Math.sin(t * 3.6),
      )
    }
    grip.visible = !!a
    line.visible = float.visible = a?.kind === 'fish'
    sparks.visible = false
    if (!a) return
    model.blade.visible = false
    if (model.offhand?.guard.parent) model.offhand.guard.parent.visible = false
    rod.visible = a.kind === 'fish'
    axe.visible = !rod.visible
    const phase = a.time % 0.6
    const raise =
      a.kind === 'mine'
        ? smooth(phase / 0.28) * (1 - smooth((phase - 0.28) / 0.16))
        : 1 - smooth(a.time / 0.46)
    const upper = a.kind === 'mine' ? 0.98 + 1.27 * raise : 0.62 + 0.66 * raise
    const fore = a.kind === 'mine' ? 0.49 : 1.08
    const tilt = a.kind === 'mine' ? -0.29 + 1.56 * raise : 0.36 + 1.3 * raise + 0.037 * Math.sin(t * 4)
    model.torso.rotation.set(a.kind === 'mine' ? -0.14 + 0.23 * raise : -0.025, 0.08 * raise, 0)
    model.head.rotation.x = -0.17
    model.arms[1].rotation.set(upper, 0, -0.1)
    model.elbows[1].rotation.x = fore
    model.arms[0].rotation.set(0.29 + raise * 0.37, 0, -0.23)
    model.elbows[0].rotation.x = 0.48
    grip.rotation.x = tilt - Math.PI / 2 - upper - fore
    if (a.kind === 'fish') {
      const target = fishingTargets[a.index],
        water = docks[a.index].water
      tip.set(0, 42, 0)
      grip.localToWorld(tip)
      const cast = smooth((a.time - 0.15) / 0.45)
      float.position.set(
        p.x + (target.x - p.x) * cast,
        water +
          1.36 * (1 - cast) +
          1.6 * Math.sin(cast * Math.PI) +
          0.042 * Math.sin(t * 6) -
          (a.time >= a.wait ? 0.12 * Math.cos(t * 18) : 0),
        p.z + (target.z - p.z) * cast,
      )
      const end = float.position
      thread.setXYZ(0, tip.x, tip.y, tip.z)
      thread.setXYZ(1, (tip.x + end.x) / 2, (tip.y + end.y) / 2 - 0.14, (tip.z + end.z) / 2)
      thread.setXYZ(2, end.x, end.y + 0.33, end.z)
      thread.needsUpdate = true
    } else if (!reduced && a.time >= 0.44) {
      const age = (a.time - 0.44) % 0.6
      if (age > 0.28) return
      sparks.visible = true
      const v = veins[a.index],
        len = Math.max(1, distance(v, p))
      for (let i = 0; i < sparks.count; i++) {
        const s = (0.28 - age) * 0.26
        matrix.makeScale(s, s * 1.8, s)
        matrix.setPosition(
          v.x + ((p.x - v.x) * 0.72) / len + Math.sin(i * 7) * age * 3,
          p.y + 1 + age * (2 + (i % 5) - 12 * age),
          v.z + ((p.z - v.z) * 0.72) / len + Math.cos(i * 7) * age * 3,
        )
        sparks.setMatrixAt(i, matrix)
      }
      sparks.instanceMatrix.needsUpdate = true
    }
  }
  // Mesh resources are released by disposeTree. The line owns separate buffers.
  function dispose() {
    line.geometry.dispose()
    line.material.dispose()
  }
  return { update, dispose }
}
