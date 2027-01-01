import type { Lanterns } from './weather.ts'
import { gateMaterial } from './gatewayModels.ts'
import * as T from 'three'
import { Batch, stone, shade } from './mesh.ts'
import { type Point, clamp, distance, random, smooth, mix } from './land.ts'
const tau = Math.PI * 2
const slate = 0x49506a,
  marble = 0xd6c9b1,
  gold = 0xe6a543,
  timber = 0x653a2b,
  oak = 0xa96239,
  roof = 0x244963
const rng = () => random(146)
function districts(root: T.Group, obstacles: T.Box3[], lamps?: Lanterns) {
  function occluder(x: number, z: number, width: number, depth: number, height: number) {
    const y = root.position.y
    obstacles.push(
      new T.Box3(
        new T.Vector3(x - width / 2, y, z - depth / 2),
        new T.Vector3(x + width / 2, y + height, z + depth / 2),
      ),
    )
  }
  const b = new Batch(),
    lights = new Batch(),
    flowers = new Batch(),
    r = rng()
  const box = b.box.bind(b)
  for (const side of [-1, 1]) {
    for (const sign of [-1, 1]) {
      // Half-timber cottages with stepped roofs, dormers, mullioned windows and chimneys.
      for (const row of [0, 1]) {
        // Recess the gatehouses into the wall. Their street faces and the exterior
        // rampart are flush, so a rider sliding along the wall never meets a lip.
        const cx = side * (row ? 22 : 15.9),
          cz = sign * (row ? 15.9 : 22),
          sx = row ? 3.24 / 7 : 1,
          sz = row ? 1 : 3.24 / 6,
          height = 5 + row * 1.5
        const facade =
          (batch: Batch) => (x: number, y: number, z: number, w: number, h: number, d: number, c: number) =>
            batch.box(cx + (x - cx) * sx, y, cz + (z - cz) * sz, w * sx, h, d * sz, c)
        const box = facade(b),
          windowLight = facade(lights)
        occluder(cx, cz, 7.5 * sx, 6.4 * sz, height + 2.9)
        for (const j of [-1, 1]) {
          const x = row ? cx + side * 3.65 : cx + j * 1.82,
            z = row ? cz + j * 1.64 : cz + sign * 3.15
          windowLight(x, 3.84, z, row ? 0.16 : 1.42, 1.71, row ? 1.42 : 0.16, 0xffb44e)
          box(x, 3.84, z, row ? 0.22 : 0.15, 1.75, row ? 0.15 : 0.22, timber)
          box(x, 3.19, z, row ? 0.44 : 1.89, 0.25, row ? 1.89 : 0.44, timber)
        }
        box(cx, height / 2, cz, 7, height, 6, 0xe6cca0)
        for (const dy of [0.45, 3, height]) box(cx, dy, cz, 7.4, 0.34, 6.4, timber)
        for (const dx of [-3.45, 0, 3.45])
          for (const dz of [-3, 3]) box(cx + dx, height * 0.5, cz + dz, 0.34, height, 0.34, timber)
        for (const f of [-1, 1]) {
          for (const y of [1.75, 4.1]) {
            windowLight(cx + f * 1.85, y, cz - 3 * sign, 1.32, 1.38, 0.18, 0xffad47)
            windowLight(cx - side * 3.5, y, cz + f * 1.42, 0.18, 1.38, 1.3, 0xffad47)
            box(cx + f * 1.85, y, cz - 3.13 * sign, 0.14, 1.55, 0.15, timber)
            box(cx + f * 1.85, y - 0.77, cz - 3.15 * sign, 1.68, 0.21, 0.5, oak)
            box(cx - side * 3.63, y, cz + f * 1.42, 0.16, 1.52, 0.14, timber)
          }
        }
        for (let j = 0; j < 7; j++) {
          box(
            cx,
            height + j * 0.54,
            cz,
            8.65 - j * 1.18,
            0.58,
            7.65,
            j === 6 ? gold : shade(row ? 0x9c3730 : roof, 1 + j * 0.07),
          )
          if (j < 5) box(cx, height + j * 0.54, cz, 6.8 - j * 1.23, 0.56, 7.7, 0xc89a6c)
        }
        box(cx + 2, height + 2.1, cz, 1, 5, 1, slate)
        box(cx + 2, height + 4.6, cz, 1.3, 0.52, 1.3, marble)
      }
      // Orange lanterns and flower beds.
      for (const [px, pz] of [
        [11, 10],
        [7.7, 15],
        [16, 9],
      ]) {
        const X = px * side,
          Z = pz * sign
        box(X, 1.95, Z, 0.29, 3.9, 0.29, timber)
        box(X, 0.4, Z, 0.82, 0.85, 0.82, slate)
        lamps?.anchors.push(X, root.position.y + 3.95, Z)
        lights.box(X, 3.95, Z, 0.62, 0.88, 0.62, 0xffab33)
        for (const h of [3.47, 4.43]) box(X, h, Z, 0.91, 0.18, 0.91, slate)
        box(X, 4.65, Z, 0.45, 0.33, 0.45, gold)
        box(X, 0.41, Z, 2.85, 0.73, 1.55, 0x917568)
        box(X, 0.79, Z, 2.92, 0.14, 1.62, marble)
        for (let j = 0; j < 26; j++) {
          const x = X + (r() - 0.5) * 2.55,
            z = Z + (r() - 0.5) * 1.2
          box(x, 0.94, z, 0.44, 0.36, 0.45, shade(0x519438, 0.6 + r()))
          flowers.box(
            x,
            1.12 + r() * 0.26,
            z,
            0.22,
            0.21,
            0.23,
            [0xffd03f, 0xed4682, 0xffebbd, 0x995aff][j % 4],
          )
        }
      }
      const bx = side * 13,
        bz = sign * 11
      for (const dx of [-1, 1]) box(bx + dx, 0.34, bz, 0.36, 0.66, 1, slate)
      for (let j = -1; j <= 1; j++) box(bx, 0.69, bz + j * 0.31, 3.35, 0.16, 0.28, oak)
      box(bx, 1.17, bz + sign * 0.5, 3.35, 0.64, 0.18, timber)
    }
  }
  // East apothecary
  for (const z of [-9, -6.85]) for (const x of [16, 20]) box(x, 2, z, 0.2, 4, 0.2, timber)
  for (let j = 0; j < 10; j++) {
    const z = -9 + j * 0.24,
      c = j % 2 ? 0xffe0aa : 0xcc3843
    box(18, 4, z, 5, 0.24, 0.25, c)
    box(15.55, 3.7, z, 0.24, 0.65, 0.25, c)
  }
  box(19, 0.59, -8, 1.45, 1.2, 2.5, oak)
  for (let i = 0; i < 12; i++) {
    const z = -9 + 0.2 * i
    lights.box(18.7, 1.5, z, 0.28, 0.41, 0.28, [0xf7396e, 0x22bdff, 0x74ff47][i % 3])
    box(18.7, 1.8, z, 0.16, 0.19, 0.16, gold)
  }
  for (const z of [-9.6]) {
    box(18, 0.7, z, 1.4, 1.4, 1.4, oak)
    for (const h of [0.25, 1.2]) box(18, h, z, 1.48, 0.2, 1.48, slate)
    box(16, 0.58, z, 1.1, 1.17, 1.1, timber)
  }
  // West furnace and swords
  box(-21.9, 2, 10.8, 3.2, 4, 3, slate)
  box(-21.9, 5, 10.8, 1.8, 5, 2, slate)
  lights.box(-20.22, 1.7, 10.8, 0.22, 2, 2.6, 0xff5509)
  box(-16, 0.5, 8, 0.9, 1, 0.87, timber)
  box(-16, 1.1, 8, 1.3, 0.45, 1.8, slate)
  box(-16, 1.25, 7, 1, 0.19, 0.8, 0xff8031)
  for (const h of [0.55, 1.55]) box(-18, h, 8, 0.4, 0.35, 3, timber)
  for (let i = 0; i < 4; i++) {
    box(-17.7, 1.65, 7 + i * 0.6, 0.18, 2.4, 0.19, marble)
    box(-17.7, 1, 7 + i * 0.6, 0.3, 0.18, 0.6, gold)
  }
  for (let x = 7; x <= 13; x += 2) box(x, 0.93, 19, 0.33, 1.86, 0.33, timber)
  for (const y of [0.55, 1.36]) box(10, y, 19, 6, 0.21, 0.24, oak)
  for (let j = 0; j < 3; j++) {
    box(11 + (j % 2), 0.6 + (j === 2 ? 1 : 0), 17, 1.3, 1.1, 1.55, 0xefab32)
    box(11 + (j % 2), 0.6 + (j === 2 ? 1 : 0), 17, 0.17, 1.15, 1.62, timber)
  }
  const bloom = flowers.mesh(stone, false)
  const glow = gateMaterial(new T.MeshBasicMaterial({ vertexColors: true }))
  root.add(b.mesh(gateMaterial(stone.clone())), lights.mesh(glow, false), bloom)
  return { bloom, glow }
}

export type BirdMode = 'circle' | 'land' | 'rim' | 'peck' | 'bathe' | 'shake' | 'scatter' | 'rise'
const touchdown = 2.6,
  hopTime = 0.2,
  foldTime = 0.36
const settle = touchdown + hopTime + foldTime
const birdStride = 0.26
const walkIn = 0.32,
  brakeTime = 0.62 + hopTime
// Integral of smoothstep velocity. Sampling the endpoints gives the same
// distance when a frame is split at touchdown, wing fold or the first step.
function easedTime(t: number, duration: number) {
  if (t >= duration) return t - duration * 0.5
  const u = Math.max(0, t / duration)
  return duration * u ** 3 * (1 - u * 0.5)
}
const duration = { land: settle, rim: 1, bathe: 4.2, shake: 0.85, peck: 6, rise: 2.6, scatter: 1.2 }
export class Bird {
  mode: BirdMode = 'circle'
  age = 0
  angle = 0
  radius = 0
  x = 0
  y = 0
  z = 0
  yaw = 0
  bath = false
  wing = 0
  dip = 0
  folded = 0
  stepPhase = 0
  walking = 0
  private takeoffHeight = 0
  private takeoffRadius = 0
  private takeoffWing = 0
  private takeoffFold = 0
  index = 0
  constructor(index: number) {
    this.index = index
    this.angle = index === 0 ? -0.68 : index * 2.4
    this.bath = index % 3 === 0
    this.radius = this.bath ? 3.54 : 6 + (index % 5)
    this.mode = index < 7 ? (this.bath ? 'bathe' : 'peck') : 'circle'
    this.age = this.bath && index < 7 ? index * 0.14 : index * 0.33
    this.position()
  }
  private position() {
    const t = this.age,
      a = this.angle
    const landing = this.mode === 'land'
    const leaving = this.mode === 'scatter' || this.mode === 'rise'
    const rim =
      this.mode === 'rim'
        ? 1 - smooth((t - 0.5) * 2)
        : this.mode === 'bathe'
          ? 0
          : this.mode === 'shake'
            ? smooth(t * 3)
            : 1
    const ground = this.bath ? 0.69 + 0.25 * rim : 0.19
    const lift =
      this.mode === 'circle'
        ? 1
        : landing
          ? 1 - clamp(t / touchdown)
          : leaving
            ? clamp(t / (this.mode === 'scatter' ? 1.2 : 2.6))
            : 0
    const f = smooth(lift)
    const baseRadius = leaving ? this.takeoffRadius : this.radius + (this.bath ? 0.54 * rim : 0)
    const r = mix(baseRadius, 10 + (this.index % 7), f)
    this.x = r * Math.sin(a)
    this.z = r * Math.cos(a)
    const hop = landing ? clamp((t - touchdown) / hopTime) : 0
    const fold = smooth((t - touchdown - hopTime) / foldTime)
    this.walking = this.mode === 'peck' ? smooth(t / walkIn) : 0
    this.y =
      mix(leaving ? this.takeoffHeight : ground, 6.19 + (this.index % 4) + Math.sin(a * 2), f) +
      0.095 * (4 * hop * (1 - hop)) ** 2 +
      this.walking * 0.014 * Math.sin(this.stepPhase) ** 2
    this.yaw = a - Math.PI / 2
    const flap =
      Math.sin(t * (this.mode === 'circle' ? 9 : 23)) *
      1.03 *
      (this.mode === 'circle' && Math.cos(t * 1.7) < -0.3 ? 0.12 : 1)
    this.folded = landing
      ? fold
      : this.mode === 'peck'
        ? 1
        : this.mode === 'rim'
          ? 1 - smooth((t - 0.55) / 0.45)
          : leaving
            ? this.takeoffFold * (1 - smooth(t / 0.16))
            : 0
    if (landing) {
      const brake = smooth((t - touchdown + 0.36) / 0.36)
      this.wing = mix(mix(flap, 0.43 - 0.32 * smooth(hop), brake), -1.18, fold)
    } else if (leaving) this.wing = mix(this.takeoffWing, flap, smooth(t / 0.16))
    else if (this.mode === 'circle') this.wing = flap
    else if (this.mode === 'bathe') this.wing = 0.68 * Math.sin(27 * t)
    else if (this.mode === 'shake') this.wing = 0.4 * Math.sin(t * 34)
    else this.wing = -1.18 * this.folded
    this.dip =
      this.mode === 'peck'
        ? this.walking * smooth(Math.sin(t * 4)) * 0.22
        : this.mode === 'bathe'
          ? 0.14 + 0.1 * Math.sin(14 * t)
          : 0
  }
  step(dt: number, players: Point[]) {
    const ground =
      ['rim', 'bathe', 'peck', 'shake'].includes(this.mode) ||
      (this.mode === 'land' && this.age >= touchdown)
    const startled =
      ground && players.some((p) => (!('y' in p) || Number(p.y) < 27) && distance(p, this) < 2.45)
    const enter = (m: BirdMode) => {
      if (m === 'scatter' || m === 'rise') {
        this.takeoffHeight = this.y
        this.takeoffRadius = Math.hypot(this.x, this.z)
        this.takeoffWing = this.wing
        this.takeoffFold = this.folded
      }
      if (m === 'land') {
        this.bath = !this.bath
        this.radius = this.bath ? 3.54 : 6 + (this.index % 5)
        this.stepPhase = 0
      }
      this.mode = m
      this.age = 0
    }
    if (startled) enter('scatter')
    // Carry the remainder through state changes, including low-FPS touchdown.
    while (dt > 0) {
      const m = this.mode
      const end = m === 'circle' ? 6 + (this.index % 5) : duration[m]
      const slice = Math.min(dt, end - this.age)
      if (m === 'peck') {
        const travel = 0.48 * (easedTime(this.age + slice, walkIn) - easedTime(this.age, walkIn))
        this.angle += travel / this.radius
        this.stepPhase += (tau * travel) / birdStride
      } else if (m === 'land') {
        const remaining = touchdown + hopTime - this.age
        this.angle += 0.29 * (easedTime(remaining, brakeTime) - easedTime(remaining - slice, brakeTime))
      } else if (m === 'circle') this.angle += slice * 0.43
      else if (m === 'scatter' || m === 'rise') this.angle += slice * 0.29
      this.age += slice
      dt -= slice
      this.position()
      if (this.age >= end) {
        if (m === 'circle') enter('land')
        else if (m === 'land') enter(this.bath ? 'rim' : 'peck')
        else if (m === 'rim') enter('bathe')
        else if (m === 'bathe') enter('shake')
        else if (m === 'shake' || m === 'peck') enter('rise')
        else enter('circle')
      }
    }
    return startled
  }
}

export function haven(scene: T.Scene, obstacles: T.Box3[] = [], lamps?: Lanterns) {
  const root = new T.Group()
  scene.add(root)
  root.position.y = 23.75
  const { bloom: blooms, glow } = districts(root, obstacles, lamps)
  const masonry = new Batch()
  function band(radius: number, y: number, w: number, h: number, c: number, count = 8) {
    for (let j = 0; j < count; j++) {
      const a = (j * tau) / count,
        offset = masonry.pos.length
      masonry.box(
        0,
        y,
        radius,
        2 * (radius + w / 2) * Math.tan(Math.PI / count),
        h,
        w,
        j % 2 ? shade(c, 0.92) : c,
      )
      for (let k = offset; k < masonry.pos.length; k += 3) {
        const x = masonry.pos[k],
          z = masonry.pos[k + 2]
        masonry.pos[k] = x * Math.cos(a) + z * Math.sin(a)
        masonry.pos[k + 2] = z * Math.cos(a) - x * Math.sin(a)
        const u = masonry.normals[k],
          v = masonry.normals[k + 2]
        masonry.normals[k] = u * Math.cos(a) + v * Math.sin(a)
        masonry.normals[k + 2] = v * Math.cos(a) - u * Math.sin(a)
      }
    }
  }
  for (const radius of [5.45, 5.7, 10.8, 15.25]) band(radius, 0.019, 0.11, 0.032, gold, 48)
  for (const [r, y, w, h, c] of [
    [4, 0.15, 0.89, 0.3, slate],
    [4, 0.37, 0.66, 0.26, marble],
    [4, 0.52, 0.68, 0.1, gold],
    [4, 0.65, 0.78, 0.19, marble],
    [0.77, 1.3, 1.12, 2, slate],
    [1.38, 2, 0.78, 0.5, marble],
    [1.56, 2.32, 0.69, 0.13, gold],
    [1.68, 2.5, 0.58, 0.24, marble],
    [0.37, 3, 0.63, 1.55, slate],
    [0.74, 3.7, 0.64, 0.3, gold],
    [0.93, 3.96, 0.5, 0.26, marble],
    [0.32, 4.27, 0.52, 0.48, gold],
  ])
    band(r, y, w, h, c)
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8,
      x = Math.sin(a),
      z = Math.cos(a)
    masonry.box(x * 4, 0.61, z * 4, 0.63, 0.84, 0.63, slate)
    masonry.box(x * 4, 1.08, z * 4, 0.69, 0.17, 0.69, gold)
    masonry.box(x * 4, 1.26, z * 4, 0.34, 0.26, 0.34, 0x4fd9ed)
  }
  root.add(masonry.mesh(stone))
  const gem = new T.Mesh(
    new T.OctahedronGeometry(0.67),
    new T.MeshStandardMaterial({ color: 0x55fcff, emissive: 0x00aacf, flatShading: true }),
  )
  gem.scale.y = 1.52
  root.add(gem)
  const surface = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float time;varying vec2 p;void main(){float f=sin(length(p)*15.-time*4.+sin(p.x*6.+time))+cos(p.y*14.+time*2.+sin(p.x*9.));gl_FragColor=vec4(mix(vec3(.015,.32,.55),vec3(.25,.92,1.),.42+f*.21)+smoothstep(1.7,2.,f)*.4,.84);}`,
  })
  for (const [r, y] of [
    [4.07, 0.56],
    [1.78, 2.55],
    [1.06, 4.05],
  ]) {
    const pool = new T.Mesh(new T.CircleGeometry(r, 8, Math.PI / 8), surface)
    pool.rotation.x = -Math.PI / 2
    pool.position.y = y
    root.add(pool)
  }
  // One shared dynamic batch per material. All particles and wing joints reuse their matrices.
  const cube = new T.BoxGeometry(),
    lit = new T.MeshBasicMaterial(),
    inst = new T.InstancedMesh(cube, lit, 560)
  const ripples = new T.InstancedMesh(
    new T.RingGeometry(0.93, 1, 32),
    new T.MeshBasicMaterial({ color: 0xbdfaff, transparent: true, opacity: 0.71 }),
    16,
  )
  const dummy = new T.Object3D(),
    tint = new T.Color(),
    birds = Array.from({ length: 12 }, (_, i) => new Bird(i))
  root.add(inst, ripples)
  inst.frustumCulled = ripples.frustumCulled = false
  let n = 0
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    yaw = 0,
    roll = 0,
    pitch = 0,
  ) {
    dummy.position.set(x, y, z)
    dummy.scale.set(w, h, d)
    dummy.rotation.set(pitch, yaw, roll, 'YXZ')
    dummy.updateMatrix()
    inst.setMatrixAt(n, dummy.matrix)
    inst.setColorAt(n++, tint.setHex(c))
  }
  function update(t: number, dt: number, players: Point[]) {
    root.visible = players.length > 0 && Math.hypot(players[0].x, players[0].z) < 83
    if (!root.visible) return false
    const night = lamps?.night ?? 0
    glow.color.setRGB(1.15 + 2.6 * night, 1 + 1.75 * night, 0.85 + 0.7 * night)
    n = 0
    blooms.position.x = 0.054 * Math.sin(t * 2.7)
    gem.position.y = 5.57 + 0.12 * Math.sin(2 * t)
    gem.rotation.y = t * 0.9
    surface.uniforms.time.value = t
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) * tau) / 8,
        x = Math.sin(a),
        z = Math.cos(a)
      for (let j = 0; j < 32; j++) {
        const u = (j + ((t * 22) % 1)) / 32,
          r = 0.96 + 2.32 * u,
          y = 4 + 3.25 * u - 6.7 * u * u
        block(
          x * r,
          y,
          z * r,
          0.105,
          0.12,
          0.14 + 0.19 * u,
          (j + i) % 5 ? 0x5edfff : 0xbffaff,
          a,
          0,
          Math.atan2(13.4 * u - 3.25, 2.32),
        )
      }
      for (let j = 0; j < 9; j++) {
        const u = (t * 1.7 + j * 0.213) % 1,
          r = 3.28 + 0.38 * u * Math.cos(j * 3)
        block(
          x * r + Math.sin(j) * 0.21,
          0.56 + u * (1 - u) * (1 + j * 0.23),
          z * r + Math.cos(j) * 0.24,
          0.057,
          0.064,
          0.057,
          0xeaffff,
        )
      }
      for (let j = 0; j < 2; j++) {
        const r = 0.055 + ((t * 0.88 + j * 0.5 + i * 0.18) % 1) * 0.53
        dummy.position.set(x * 3.28, 0.578, z * 3.28)
        dummy.scale.setScalar(r)
        dummy.rotation.set(-Math.PI / 2, 0, 0)
        dummy.updateMatrix()
        ripples.setMatrixAt(i * 2 + j, dummy.matrix)
      }
      const u = (t * 0.58 + i * 0.137) % 1
      block(
        -18.6 + Math.sin(i + t) * 0.48,
        2 + 3 * u,
        7.8 + Math.cos(i) * 0.66,
        0.076,
        0.09,
        0.064,
        0xff922d,
      )
    }
    let flutter = false
    for (const bird of birds) {
      if (bird.step(dt, players)) flutter = true
      const { x, y, z, yaw: a, wing, dip, folded, index: i } = bird,
        c = i % 3 === 1 ? 0xd6ac80 : i % 3 === 2 ? 0x8994ac : 0xf9f5df
      const dx = Math.sin(a),
        dz = Math.cos(a)
      block(x, y, z, 0.32, 0.255, 0.54, c, a, 0, -0.09 * folded)
      block(x - dx * 0.21, y + 0.19 - 0.04 * folded - dip, z - dz * 0.21, 0.225, 0.24, 0.22, c, a)
      block(x - dx * 0.36, y + 0.16 - 0.04 * folded - dip, z - dz * 0.36, 0.085, 0.08, 0.14, 0xff9b1f, a)
      block(
        x + dx * 0.32,
        y + 0.07,
        z + dz * 0.32,
        0.2,
        0.078,
        0.29,
        0xbab7bc,
        a,
        0,
        -0.32 + 0.18 * Math.sin(t * 6),
      )
      for (const side of [-1, 1]) {
        block(
          x - dx * 0.26 + side * dz * 0.115,
          y + 0.22 - 0.04 * folded - dip,
          z - dz * 0.26 - side * dx * 0.115,
          0.035,
          0.043,
          0.051,
          0x1a1524,
          a,
        )
        const spread = mix(0.16 + 0.21 * Math.cos(wing), 0.16, folded)
        if (folded > 0) {
          const phase = (bird.stepPhase / tau + (side < 0 ? 0.5 : 0)) % 1
          const swing = Math.max(0, phase * 2 - 1)
          const back = folded * birdStride * (phase < 0.5 ? phase - 0.25 : 0.25 - smooth(swing) * 0.5)
          const lift = bird.walking * 0.052 * Math.sin(Math.PI * swing)
          block(
            x + dx * back + side * dz * 0.083,
            y - 0.15 * folded + lift,
            z + dz * back - side * dx * 0.083,
            0.044,
            0.079,
            0.104,
            0xdf872d,
            a,
          )
        }
        block(
          x + side * dz * spread + dx * folded * 0.064,
          y + mix(0.1 + 0.21 * Math.sin(wing), 0.023, folded),
          z - side * dx * spread + dz * folded * 0.064,
          mix(0.51, 0.18, folded),
          0.075,
          mix(0.32, 0.4, folded),
          c,
          a,
          wing * side,
        )
      }
      if (bird.mode === 'bathe')
        for (let j = 0; j < 8; j++) {
          const u = (t * 3 + j * 0.31) % 1
          block(
            x + u * 0.55 * Math.cos(j),
            y + 1.5 * u * (1 - u),
            z + u * 0.54 * Math.sin(j),
            0.04,
            0.046,
            0.04,
            0xc7ffff,
          )
        }
    }
    inst.count = n
    inst.instanceMatrix.needsUpdate = true
    inst.instanceColor!.needsUpdate = true
    ripples.instanceMatrix.needsUpdate = true
    return flutter
  }
  return { root, update, birds, inst, ripples, surface }
}
