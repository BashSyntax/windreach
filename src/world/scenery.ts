import { barriers, gates, along, across } from './gates.ts'
import { gateways, gateCutaway } from './gatewayModels.ts'
import { regions, regionAt, ridgeRoad } from './frontier.ts'
import * as T from 'three'
import { Batch, shade, leaves, stone } from './mesh.ts'
import {
  bridge,
  road,
  fieldEdge,
  courtyard,
  nest,
  elevationAt,
  keep,
  noise,
  path,
  random,
  turrets,
  watchtowers,
  terrain,
  TILE,
} from './land.ts'

const grass = [0x82ba38, 0x95c847, 0x9cc547, 0x73b03f, 0x6aa938, 0xaac94a]
const woodland = [0x347e49, 0x22735a, 0x4d8d42, 0x46814b]
const cloudberry = [0xffb324, 0xf08b1d, 0xf8c52c, 0xd96016]
const petals = [0xffefe0, 0xfff7ca, 0xffbf15, 0xf64835, 0xff5225, 0xb681ff, 0x9374ff]
const pick = (arr: number[], r: () => number) => arr[Math.floor(r() * arr.length)]
// Cut a narrow, dithered window through canopies obscuring the local rider.
const foliage = stone.clone()
const riderPosition = new T.Vector3()
foliage.onBeforeCompile = (shader) => {
  shader.uniforms.riderPosition = { value: riderPosition }
  shader.vertexShader =
    'varying vec3 canopy;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncanopy=position;')
  shader.fragmentShader =
    'uniform vec3 riderPosition;varying vec3 canopy;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    vec3 ray=riderPosition-cameraPosition;
    vec3 delta=canopy-cameraPosition;
    float along=dot(delta,ray)/max(.01,dot(ray,ray));
    if(along<1.05){
      float gap=length(delta-clamp(along,0.,1.)*ray);
      float threshold=fract(dot(floor(gl_FragCoord.xy),vec2(.25,.5)));
      if(smoothstep(.9,1.9,gap)<=threshold) discard;
    }
  `,
    )
}
const tex = stone.clone()
tex.onBeforeCompile = (shader) => {
  shader.vertexShader =
    'varying vec3 vLocal;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal=position;')
  shader.fragmentShader =
    'varying vec3 vLocal;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    vec3 vCell = floor(vLocal*10.4);
    vec3 p = fract(vCell*.1031);
    p += dot(p,p.yzx + 33.33);
    float s = fract((p.x+p.y)*p.z);
    diffuseColor.rgb *= 0.84 + floor(s*4.0)*0.092;
  `,
    )
}

function pine(b: Batch, x: number, y: number, z: number, h: number, r: () => number, detail: boolean) {
  b.box(x, y + h * 0.34, z, h * 0.094, h * 0.8, h * 0.094, 0x63432b)
  const c = pick(woodland, r)
  const layers = detail ? 8 : 4
  for (let j = 0; j < layers; j++) {
    const t = j / layers,
      w = h * (0.44 - 0.38 * t) * (j % 2 ? 0.87 : 1)
    b.box(x, y + h * (0.31 + 0.66 * t), z, w, h * 0.24, w, shade(c, 0.54 + t * 0.86), 0.42)
    if (detail && j % 2 === 0) b.box(x, y + h * (0.29 + 0.66 * t), z, w * 1.28, h * 0.15, w * 0.54, c, 0.52)
    if (detail && j % 2 === 0) b.box(x, y + h * (0.29 + 0.66 * t), z, w * 0.54, h * 0.15, w * 1.28, c, 0.52)
  }
}
function oak(
  b: Batch,
  x: number,
  y: number,
  z: number,
  h: number,
  r: () => number,
  autumn: boolean,
  detail: boolean,
) {
  const palette = autumn ? cloudberry : [0xa6ca38, 0x6aaa36, 0x93bc27, 0x69982d]
  const trunk = 0x69442b
  b.box(x, y + h * 0.29, z, h * 0.115, h * 0.7, h * 0.115, trunk, 0.55)
  for (let i = 0; i < (detail ? 13 : 5); i++) {
    const angle = i * 2.4,
      d = i === 0 ? 0 : (0.17 + r() * 0.23) * h
    const dx = Math.cos(angle) * d,
      dz = Math.sin(angle) * d
    const cy = y + h * (0.92 + r() * 0.07) - d * 0.72,
      w = h * (0.27 + r() * 0.19)
    if (detail || i < 3) {
      b.box(
        x + dx * 0.5,
        cy - h * 0.2,
        z + dz * 0.5,
        Math.abs(dx) + h * 0.06,
        h * 0.072,
        Math.abs(dz) + h * 0.06,
        trunk,
      )
      b.box(x + dx, cy - h * 0.12, z + dz, h * 0.066, h * 0.2, h * 0.066, trunk)
    }
    const col = pick(palette, r)
    b.box(x + dx, cy, z + dz, w, w * 0.68, w * 0.85, col, 0.44)
    if (detail)
      for (let j = 0; j < 5; j++) {
        b.box(
          x + dx + (r() - 0.5) * w,
          cy + (r() - 0.5) * w * 0.68,
          z + dz + (r() - 0.5) * w,
          w * 0.46,
          w * 0.39,
          w * 0.43,
          pick(palette, r),
          0.6,
        )
      }
  }
}

function plants(b: Batch, x: number, y: number, z: number, r: () => number, flower: boolean) {
  const h = 0.12 + r() * 0.32
  for (let i = 0; i < 3; i++) {
    const dx = x + (r() - 0.5) * 0.25,
      dz = z + (r() - 0.5) * 0.25
    const a = r() * 0.14 + 0.03,
      c = pick(grass, r),
      w = 0.028 + r() * 0.04
    const top = y + h * (0.56 + r() * 0.63)
    const sign = i % 2 ? -1 : 1
    b.quad(
      [dx - w, y, dz],
      [dx + w, y, dz + w],
      [dx + w + sign * a, top, dz],
      [dx + sign * a, top, dz - w],
      c,
      0.39,
      1.55,
    )
  }
  if (!flower) return
  const cy = y + h + 0.08,
    col = pick(petals, r)
  b.box(x, y + h * 0.5, z, 0.028, h + 0.11, 0.028, 0x518621)
  if (col === 0x9374ff || col === 0xb681ff) {
    for (let i = 0; i < 4; i++)
      b.box(
        x + (i % 2) * 0.042,
        cy + i * 0.071,
        z,
        0.13 - i * 0.018,
        0.082,
        0.125 - i * 0.016,
        shade(col, 1 + i * 0.2),
      )
  } else {
    b.box(x, cy, z, 0.225, 0.084, 0.092, col)
    b.box(x, cy, z, 0.108, 0.09, 0.21, col)
    b.box(x, cy + 0.043, z, 0.076, 0.064, 0.075, col === 0xffbf15 ? 0xf78014 : 0xffc922)
  }
}

function buildChunk(cx: number, cz: number, lod: number) {
  const group = new T.Group()
  const r = random(5563 + cx * 173 + cz * 3917)
  const land = new Batch(),
    trees = lod === 1 ? new Batch() : land,
    herbs = new Batch()
  const w = TILE * lod
  const near = lod === 1
  const detail = near && Math.max(Math.abs(cx), Math.abs(cz)) <= 1
  for (let i = cx * 24; i < (cx + 1) * 24; i += lod)
    for (let j = cz * 24; j < (cz + 1) * 24; j += lod) {
      const x = i * TILE,
        z = j * TILE,
        mid = x + w * 0.5,
        mz = z + w * 0.5
      const h = elevationAt(i, j)
      const trail = path(mid, mz)
      const radius = Math.hypot(mid - nest.x, mz)
      const paved = courtyard(mid, mz),
        arena = radius <= 41
      const tile = { x: mid, z: mz }
      const threshold = gates.some((g) => Math.abs(across(g, tile)) < 12 && Math.abs(along(g, tile)) < 8)
      const dirt = road(mid, mz) || (trail < 1.45 + 0.54 * noise(x * 1.4, z * 1.4) && mz > -33 && mz < 7)
      const l = noise(mid * 0.07, mz * 0.07) * 0.26 + 0.92
      const cliff = h > 30 + noise(mid * 0.088, mz * 0.088) * 6
      const snowy = h > 44 + noise(mid * 0.09, mz * 0.09) * 6
      const beach = h <= 0.625
      const area = regionAt(mid, mz)
      const tint = area
        ? ridgeRoad(mid, mz)
          ? area === regions[0]
            ? 0x8396bb
            : 0x8a7381
          : area === regions[0]
            ? l > 0.91
              ? 0xe2efff
              : 0xabcdea
            : area === regions[1]
              ? l > 0.97
                ? 0x52333c
                : 0x302935
              : l > 0.95
                ? 0x4a4587
                : 0x292a58
        : arena
          ? Math.abs(radius - 38) < 0.65 || Math.abs(radius - 13) < 0.55
            ? 0xdba958
            : (i + j) % 2
              ? 0x778399
              : 0x838da3
          : paved
            ? paving(mid, mz)
            : snowy
              ? 0xf0faff
              : cliff
                ? 0x8996a3
                : beach
                  ? 0xe8c077
                  : dirt
                    ? 0xc1975d
                    : pick(grass, r)
      const c = shade(tint, (beach || snowy ? 1 : l) * (0.89 + r() * 0.21))
      const north = elevationAt(i, j - lod),
        south = elevationAt(i, j + lod),
        west = elevationAt(i - lod, j),
        east = elevationAt(i + lod, j)
      land.top(x, h, z, w, w, c, south > h ? 0.69 : 1)
      const wall = (low: number, x1: number, z1: number, x2: number, z2: number) => {
        if (low >= h) return
        const bottom = h - (beach || cliff ? 0.01 : 0.21)
        if (bottom !== h) land.quad([x1, bottom, z1], [x2, bottom, z2], [x2, h, z2], [x1, h, z1], c, 0.65)
        const rock = cliff || h - low > 1.4
        land.quad(
          [x1, low, z1],
          [x2, low, z2],
          [x2, bottom, z2],
          [x1, bottom, z1],
          shade(
            snowy ? 0xcbdff8 : cliff ? 0x647492 : rock ? 0x877f79 : beach ? 0xdca365 : 0x976c41,
            0.81 + 0.27 * r(),
          ),
          0.58,
          1,
        )
      }
      wall(south, x, z + w, x + w, z + w)
      wall(north, x + w, z, x, z)
      wall(east, x + w, z + w, x + w, z)
      wall(west, x, z, x, z + w)
      // Skirts prevent gaps where two resolutions meet.
      if (lod > 1) {
        if (i === cx * 24) wall(h - 16, x + 0.003, z, x + 0.003, z + w)
        if (i + lod === (cx + 1) * 24) wall(h - 16, x + w - 0.003, z + w, x + w - 0.003, z)
        if (j === cz * 24) wall(h - 16, x + w, z + 0.003, x, z + 0.003)
        if (j + lod === (cz + 1) * 24) wall(h - 16, x, z + w - 0.003, x + w, z + w - 0.003)
      }
      if (threshold) continue
      if (area) {
        if (near) {
          const vein = Math.sin(mid * 0.22 + Math.sin(mz * 0.29) * 0.6) + Math.sin(mz * 0.16)
          if (!dirt && Math.abs(vein) < 0.085 && area !== regions[0])
            herbs.top(x, h + 0.024, z, w, w, area.glow)
          if (!dirt && r() < 0.075) herbs.top(mid, h + 0.031, mz, 0.2 + r() * 0.34, 0.22, area.glow)
          if (dirt && Math.abs(mid - area.x) > 1.4 && Math.abs(mz) > 1.4)
            land.top(x, h + 0.025, z, w, w, area.rock)
        }
        continue
      }
      if (arena || paved || h < 0.7 || cliff) continue
      const dist = Math.hypot(mid, mz)
      const clear =
        fieldEdge(mid, mz) < 42 ||
        radius < 52 ||
        (Math.abs(mz) < 9 && mid > -60 && mid < 158) ||
        (mid > -39 && mid < -18 && mz < -35 && mz > -69) ||
        dist < 16 ||
        (mz < -26 && mz > -72 && Math.abs(mid) < 28) ||
        (mz < 0 && mz > -70 && Math.abs(mid) < 22 && dist < 38) ||
        (mz < -35 && mz > -75 && mid > 10 && mid < 37) ||
        Math.hypot(mid - keep.x, mz - keep.z) < 16 ||
        (Math.abs(mz - bridge.z) < 4 && Math.abs(mid) < 26)
      if (!clear && !dirt && r() < (noise(mid * 0.054, mz * 0.054) > 0.1 ? 0.068 : 0.025) * lod) {
        const height = 3.2 + r() * 7.3
        if (r() < 0.74) pine(trees, mid, h - 0.25, mz, height, r, detail)
        else oak(trees, mid, h - 0.2, mz, height * 0.84, r, r() < 0.46, detail)
      }
      if (!near) continue
      if (!clear && r() < 0.07 && dist > 3 && !dirt) {
        const rad = 0.12 + r() * 0.62
        trees.box(mid, h + 0.13, mz, rad, rad * 0.78, rad * 0.92, shade(0x999380, r() + 0.5))
      }
      const amount = detail && dist < 15 ? 8 : detail ? 2 : 1
      for (let k = 0; k < amount; k++) {
        if (!detail && r() < 0.84) continue
        const px = x + r() * w,
          pz = z + r() * w
        if (dist < 1.5 || (dirt && r() < 0.93)) {
          if (r() < 0.25)
            herbs.top(px, h + 0.012, pz, 0.08 + r() * 0.2, 0.09 + r() * 0.11, shade(c, 0.68 + r() * 0.7))
          continue
        }
        plants(herbs, px, h, pz, r, r() < (noise(px * 0.45, pz * 0.45) > 0.21 ? 0.28 : 0.05))
      }
    }
  group.add(land.mesh(tex))
  if (near && trees.pos.length) group.add(trees.mesh(foliage))
  if (herbs.pos.length) group.add(herbs.mesh(leaves))
  return group
}

function tower(
  b: Batch,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  r: () => number,
  roof = true,
) {
  const cream = 0xffebd4,
    trim = 0xa29388
  b.box(x, y + h * 0.5, z, w, h, w, cream, 0.69)
  b.box(x, y + 0.8, z, w + 0.6, 1.6, w + 0.6, trim)
  for (let i = 1; i < 4; i++) {
    b.box(x, y + (h * i) / 4, z, w + 0.25, 0.34, w + 0.25, trim)
    for (const s of [-1, 1]) {
      b.box(x, y + (h * i) / 4 + 1.2, z + s * w * 0.5, w * 0.16, 1.5, 0.08, 0x374256)
      b.box(x + s * w * 0.5, y + (h * i) / 4 + 1.2, z, 0.08, 1.5, w * 0.16, 0x374256)
    }
  }
  b.box(x, y + h - 0.25, z, w + 0.9, 0.65, w + 0.9, 0x67595a)
  b.box(x, y + h + 0.35, z, w + 0.68, 0.64, w + 0.68, cream)
  if (roof) {
    b.box(x, y + h + 0.49, z, w + 1.31, 0.38, w + 1.31, 0x4a3940)
    const steps = Math.ceil(w * 2.3)
    for (let i = 0; i < steps; i++) {
      const size = (w + 1.24) * (1 - i / steps)
      b.box(x, y + h + 0.9 + i * 0.65, z, size, 0.68, size, shade(0x193767, 0.9 + r() * 0.5))
    }
    const top = y + h + steps * 0.65
    b.box(x, top + 1.34, z, 0.115, 2.55, 0.115, 0x694431)
    b.box(x, top + 0.46, z, 0.48, 0.62, 0.48, 0xffb227)
    b.box(x + 0.8, top + 2.1, z, 1.64, 0.9, 0.12, 0xd92928)
    b.box(x + 1.91, top + 1.96, z, 0.9, 0.61, 0.12, 0xe33626)
  } else
    for (let i = 0; i < 4; i++)
      for (const s of [-1, 1]) {
        b.box(x + w * (i / 3 - 0.5), y + h + 1, z + s * w * 0.5, 0.67, 0.92, 0.65, cream)
        b.box(x + s * w * 0.5, y + h + 1, z + w * (i / 3 - 0.5), 0.67, 0.92, 0.65, cream)
      }
}

function landmarks() {
  const b = new Batch(),
    r = random(117)
  const { x, z } = keep,
    y = terrain(x, z)
  b.box(x, y + 6, z, 11, 12, 10, 0xd1bca0)
  for (const [dx, dz, w, h, flat] of turrets) tower(b, x + dx, y, z + dz, w, h, r, !flat)
  for (let j = -4; j <= 4; j += 2) {
    b.box(x + j, y + 10.45, z + 5.05, 0.7, 2, 0.22, 0x303652)
    b.box(x + j, y + 9.45, z + 5.14, 1, 0.27, 0.41, 0x936345)
  }
  b.box(x, y + 12, z, 11.4, 0.38, 10.4, 0x6d5b53)
  for (let i = 0; i < 5; i++)
    b.box(x, y + 12.42 + i * 0.5, z, 11.7 - i * 1.8, 0.58, 10.1 - i * 1.62, 0x253c62)
  // Aqueduct across the Azure Run.
  b.box(4, 5.76, bridge.z, 42, 0.95, 4.6, 0x9e9386)
  for (let i = -16; i < 26; i += 8) {
    b.box(i, 2, bridge.z, 1.94, 8, 4.58, 0xa49582)
    for (let j = 0; j < 3; j++) b.box(i, 3.63 + j * 0.67, bridge.z, 2.7 + j * 1.76, 0.79, 4.54, 0xb3a492)
  }
  for (let i = -16; i < 26; i += 2)
    for (const s of [-1, 1]) {
      b.box(i, 6.49, bridge.z + 2.1 * s, 2, 0.49, 0.4, 0xb9ad9a)
      if (i % 4 === 0) b.box(i, 6.89, bridge.z + 2.1 * s, 0.6, 0.85, 0.6, 0xc5b697)
    }
  for (const p of watchtowers) {
    tower(b, p.x - 5, terrain(p.x - 5, p.z) - 1, p.z, 4, 10, r, false)
    tower(b, p.x + 6, terrain(p.x + 6, p.z) - 1, p.z, 3, 7, r, false)
  }
  return b.mesh(stone)
}

function paving(x: number, z: number) {
  const d = Math.hypot(x, z)
  if (Math.abs(d - 6) < 0.55 || Math.abs(d - 16) < 0.55) return 0xd5b680
  if (Math.abs(d - 7) < 0.6 || Math.abs(d - 17) < 0.6) return 0x746476
  if (Math.min(Math.abs(x), Math.abs(z), Math.abs(Math.abs(x) - Math.abs(z))) < 1.3) return 0xd8c5a9
  return d < 16 ? 0xaba5a2 : 0x968a86
}
export function landscape(scene: T.Scene, range = 1) {
  scene.add(landmarks())
  const havenObstacles: T.Box3[] = [],
    obstacles: T.Box3[] = []
  const animateGates = gateways(scene)
  const gateObstacles = new Set<T.Box3>()
  for (const b of barriers) {
    const bounds = new T.Box3(
      new T.Vector3(b.x - b.w, b.bottom, b.z - b.d),
      new T.Vector3(b.x + b.w, b.top, b.z + b.d),
    )
    gateObstacles.add(bounds)
    obstacles.push(bounds)
    if (Math.abs(b.x) < 70 && Math.abs(b.z) < 70) havenObstacles.push(bounds)
  }
  const updateRidge = ridgeScenery(scene, obstacles)
  const ray = new T.Ray(),
    hit = new T.Vector3(),
    padded = new T.Box3()
  function clip(from: T.Vector3, to: T.Vector3, radius: number) {
    const inHaven = Math.abs(from.x) < 46 && Math.abs(from.z) < 46
    ray.origin.copy(from)
    ray.direction.subVectors(to, from).normalize()
    let length = from.distanceTo(to)
    let blockedAt = Infinity,
      approach = Infinity
    for (const box of inHaven ? havenObstacles : obstacles) {
      if (
        box.min.x > from.x + 20 ||
        box.max.x < from.x - 20 ||
        box.min.z > from.z + 20 ||
        box.max.z < from.z - 20 ||
        box.containsPoint(from)
      )
        continue
      // Keep the cutaway for gates and houses. Anticipate solid ridge props
      // with the same shoulder clearance used for terrain.
      const cutaway = inHaven || gateObstacles.has(box)
      if (!cutaway) {
        padded.copy(box).expandByScalar(radius)
        if (!padded.containsPoint(from) && ray.intersectBox(padded, hit)) {
          approach = Math.min(approach, Math.max(0.6, Math.hypot(hit.x - from.x, hit.z - from.z)))
        }
      }
      if (!ray.intersectBox(box, hit)) continue
      const gap = hit.distanceTo(from)
      if (cutaway) blockedAt = Math.min(blockedAt, gap)
      else length = Math.min(length, Math.max(0.6, gap - 0.35))
    }
    gateCutaway.value = blockedAt < length + 0.3 ? length - 0.1 : 0
    ray.at(length, to)
    return approach
  }
  const masonry = new Batch(),
    fire = new Batch(),
    y = 23.75
  const pillar = (x: number, z: number, h: number) => {
    masonry.box(x, y + h / 2, z, 2.4, h, 2.4, 0x515875)
    for (const dy of [0, 1, h - 1, h])
      masonry.box(x, y + dy, z, 3.25, 0.62, 3.25, dy === h - 1 ? 0xeeb449 : 0x87869a)
    for (const side of [-1, 1]) masonry.box(x + side * 1.21, y + h / 2, z, 0.12, h - 2, 0.38, 0xd0a04d)
    fire.box(x, y + h + 0.9, z, 1.7, 1.2, 1.7, 0xff5c0b)
    fire.box(x, y + h + 1.88, z, 0.86, 1.65, 0.9, 0xffc536)
  }
  // The Sanctum rampart replaces the first and last columns of the ring.
  for (let i = 2; i < 15; i++) {
    const angle = (i * Math.PI) / 8
    pillar(nest.x + 42 * Math.cos(angle), 42 * Math.sin(angle), i % 2 ? 6 : 12)
  }
  scene.add(
    masonry.mesh(stone),
    fire.mesh(new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(4, 3, 2) }), false),
  )
  const foam = new Batch()
  const water = new Batch()
  const r = random(149)
  for (let i = 0; i < 14; i++) {
    const x = -32.2 + i * 0.624
    const color = shade(0x60daf8, 0.79 + 0.33 * r())
    water.box(x, 9.85, -55.96, 0.628, 18.8, 0.79 + r() * 0.45, color, 0.58)
    water.box(x, 18.96, -61.83, 0.63, 0.62, 12.14, color)
    water.box(x, 1.51, -49.17, 0.63, 0.65, 13.5, color)
    water.box(x, 1.04, -42.47, 0.63, 2, 0.66, color)
    for (let j = 0; j < 3; j++) foam.box(x, 1.84 + r() * 0.9, -54 - r() * 1.5, 0.96, 0.51, 0.98, 0xdfffff)
  }
  const rocks = new Batch()
  for (const side of [-1, 1]) {
    const x = side === 1 ? -23.25 : -33
    for (let i = 0; i < 5; i++) {
      const h = 19 - i * 3.4
      const z = -57.2 + i * 1.4
      rocks.box(x, h / 2, z, 2.45, h, 3.4, shade(0x737075, 0.7 + 0.4 * r()), 0.53)
      rocks.box(x, h, z, 2.55, 0.45, 3.52, 0x91bb41)
      if (i === 1 || i === 3) pine(rocks, x, h, z, 3 + r() * 3, r, false)
    }
  }
  scene.add(rocks.mesh(stone))
  const falls = water.mesh(new T.MeshBasicMaterial({ vertexColors: true }), false)
  const mist = foam.mesh(new T.MeshBasicMaterial({ vertexColors: true }), false)
  scene.add(falls, mist)
  const streaks = new Batch()
  for (let i = 0; i < 44; i++)
    streaks.box(
      -32.27 + r() * 8.2,
      3 + r() * 13,
      -55.28,
      0.08 + r() * 0.18,
      0.54 + r() * 2.4,
      0.08,
      0xd6faff,
    )
  const spray = streaks.mesh(
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.76 }),
    false,
  )
  scene.add(spray)
  const chunks = new Map<string, { obj: T.Group; lod: number }>()
  let jobs: { i: number; j: number; lod: number; d: number }[] = []
  let old = '',
    budget = 1
  function detail(scale: number, particles: number) {
    range = scale
    budget = particles
    spray.geometry.setDrawRange(0, Math.round(44 * budget) * 36)
  }
  function schedule(x: number, z: number) {
    const u = Math.floor(x / 30),
      v = Math.floor(z / 30),
      key = u + ',' + v + ',' + range
    if (key === old) return
    old = key
    jobs = []
    for (let i = u - 12; i <= u + 12; i++)
      for (let j = v - 12; j <= v + 12; j++) {
        const d = Math.hypot(i - u, j - v)
        if (d > 12 * range) continue
        const lod = d <= 3.7 * range ? 1 : d <= 6.3 * range ? 2 : 4
        if (chunks.get(i + ',' + j)?.lod !== lod) jobs.push({ i, j, lod, d })
      }
    for (const [k, { obj }] of chunks) {
      const [i, j] = k.split(',').map(Number)
      if (Math.hypot(i - u, j - v) > 12 * range + 1) {
        clear(obj)
        chunks.delete(k)
      }
    }
    jobs.sort((a, b) => b.d - a.d)
  }
  function clear(group: T.Group) {
    group.removeFromParent()
    for (const mesh of group.children) (mesh as T.Mesh).geometry.dispose()
  }
  function work() {
    const job = jobs.pop()
    if (!job) return
    const { i, j, lod } = job,
      key = i + ',' + j
    const prev = chunks.get(key)
    if (prev) clear(prev.obj)
    const obj = buildChunk(i, j, lod)
    scene.add(obj)
    chunks.set(key, { obj, lod })
  }
  function prepare(x: number, z: number) {
    schedule(x, z)
    while (jobs.length) work()
  }
  return Object.assign(
    (x: number, y: number, z: number, t: number) => {
      updateRidge(x, z, t, range, budget)
      animateGates(x, z, t)
      riderPosition.set(x, y + 1.2, z)
      mist.position.y = Math.sin(t * 4.2) * 0.12
      spray.position.y = 1.17 - ((t * 5) % 2.51)
      schedule(x, z)
      const start = performance.now()
      while (jobs.length && performance.now() - start < 1.8) work()
    },
    { clip, prepare, havenObstacles, detail },
  )
}

// Three static batches and one shared particle cloud per region, culled as a unit.
// Keep the road and the inner 60 by 48 combat floor clear of vertical props.
function ridgeScenery(scene: T.Scene, obstacles: T.Box3[]) {
  const block = (x: number, z: number, w: number, h: number) =>
    obstacles.push(new T.Box3(new T.Vector3(x - w, 23.75, z - w), new T.Vector3(x + w, 23.75 + h, z + w)))
  const glow = new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(2, 1.6, 2) })
  const groups = regions.map((area, index) => {
    const r = random(874 + index),
      ground = new Batch(),
      light = new Batch(),
      floating = new Batch(),
      dust = new Batch()
    const { x, z, rock, glow: color } = area
    const y = 23.75
    for (let i = 0; i < 96; i++) {
      const along = r() * 94 - 47,
        edge = (i % 2 ? 1 : -1) * (35 + 10 * r())
      const u = x + (i % 4 < 2 ? along : edge),
        v = z + (i % 4 < 2 ? edge : along)
      if (Math.abs(u - x) < 10 || Math.abs(v - z) < 10) continue
      const h = 3 + 9 * r()
      if (index === 0 && i % 3) {
        block(u, v, h * 0.18, h)
        ground.box(u, y + h * 0.25, v, 0.78, h * 0.5, 0.78, 0x51415a)
        for (let k = 0; k < 4; k++) {
          const size = (4 - k) * h * 0.105
          ground.box(u, y + h * (0.35 + k * 0.18), v, size, h * 0.24, size, 0x215067)
          ground.box(u, y + h * (0.425 + k * 0.18), v, size + 0.1, h * 0.095, size + 0.1, 0xe5f7ff)
        }
      } else {
        const width = index === 1 ? 2 + r() * 3 : 1.6
        block(u, v, width * 0.56, h + 0.4)
        for (let j = 0; j < 4; j++) {
          const w = width * (1 - j * 0.2)
          ground.box(u, y + (h * (j + 0.5)) / 4, v, w, h * 0.26, w, shade(rock, 0.78 + r() * 0.42))
          if (j === 1 || i % 4 === 0)
            light.box(u, y + (h * (j + 0.94)) / 4, v, w + 0.06, 0.18, w + 0.06, color)
        }
        light.box(u, y + h, v, 0.47, 0.75, 0.47, color)
      }
    }
    for (const side of [-1, 1]) {
      if (index === 0) {
        block(x + 39, z + side * 39, 3, 16)
        tower(ground, x + 39, y, z + side * 39, 4.8, 14, r, false)
      }
      for (let k = 0; k < 6; k++) {
        const u = x + side * (30 + r() * 2),
          v = z - 26 + k * 10
        if (Math.abs(v - z) < 9) continue
        block(u, v, 1.55, index === 2 ? 13 : 6)
        if (index === 2) {
          floating.box(u, y + 7, v, 2.7, 10, 2.7, rock)
          for (const dy of [3, 9, 12]) floating.box(u, y + dy, v, 3, 0.35, 3, color)
          for (const s of [-1, 1])
            for (let j = -2; j <= 2; j++)
              floating.box(
                u + 1.4 * s,
                y + 6 + j * 0.68,
                v + (2 - Math.abs(j)) * 0.38,
                0.14,
                0.74,
                0.52,
                0xc097ff,
              )
        } else {
          for (let n = -1; n <= 1; n++) {
            const h = (n === 0 ? 4.2 : 2.1) + r() * 1.8
            ground.box(u + n, y + h / 2, v + n * 0.5, 0.96, h, 1, index === 0 ? 0x468ecc : 0x201b2d)
            light.box(u + n, y + h * 0.72, v + n * 0.5, 1, 0.2, 1.03, color)
            light.box(u + n, y + h, v + n * 0.5, 0.69, 0.85, 0.68, color)
          }
        }
      }
      // The paired beacons mark the safe causeway between fields.
      for (const dz of [-50, -44, 44, 50]) {
        const u = x + side * 11
        block(u, z + dz, 0.8, 3.4)
        ground.box(u, y + 1.45, z + dz, 1.5, 2.9, 1.5, rock)
        light.box(u, y + 3, z + dz, 1.1, 0.75, 1.1, color)
      }
    }
    for (let i = 0; i < 400; i++) {
      const s = 0.045 + r() * 0.09
      dust.box(
        x + 72 * r() - 36,
        y + 12 * r() - 2,
        z + 72 * r() - 36,
        s,
        index === 1 ? s * 2 : s,
        s,
        index ? color : 0xffffff,
      )
    }
    const group = new T.Group(),
      particles = dust.mesh(glow, false),
      runes = floating.pos.length ? floating.mesh(stone) : undefined
    group.add(ground.mesh(stone), light.mesh(glow, false), particles)
    if (runes) group.add(runes)
    scene.add(group)
    return { area, group, runes, particles }
  })
  return (x: number, z: number, t: number, scale: number, budget: number) => {
    for (const { area, group, runes, particles } of groups) {
      group.visible = Math.abs(x - area.x) < 130 * scale && Math.abs(z - area.z) < 130 * scale
      particles.geometry.setDrawRange(0, Math.round(400 * budget) * 36)
      if (!group.visible) continue
      if (runes) runes.position.y = Math.sin(t * 1.3) * 0.65
      particles.position.y = area === regions[0] ? 3 - (t % 4) : t % 4
      particles.position.x = Math.sin(t) * 0.8
    }
  }
}
