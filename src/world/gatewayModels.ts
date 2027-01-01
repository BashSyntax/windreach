import type { Lanterns } from './weather.ts'
import * as T from 'three'
import { Batch, shade, stone } from './mesh.ts'
import { barriers, gates, localPoint, passage, headroom, type Gateway } from './gates.ts'

// Masonry, coping, metalwork, pennants and fire. Shared construction, different silhouettes.
const palette: Record<string, number[]> = {
  haven: [0x938780, 0xe3cea1, 0xf1ad43, 0x125aa0, 0xffab2e],
  west: [0x736c79, 0xc9b491, 0xd69f51, 0x962941, 0xff9633],
  north: [0x838897, 0xe7dcbd, 0xd9ac50, 0x226b65, 0xffc15a],
  south: [0x756a61, 0xd7b38b, 0xe3a44c, 0x255896, 0xffb447],
  sunspire: [0xc5ad93, 0xffe5b5, 0xffb435, 0xbb3035, 0xffce62],
  ironwood: [0x884426, 0xc3864d, 0x546474, 0x236452, 0xff7b18],
  frost: [0x435e85, 0xc6eeff, 0x63bcd8, 0x1a4d9b, 0x48eeff],
  ember: [0x332f46, 0x635469, 0xba6434, 0x9b2439, 0xff570b],
  astral: [0x372f63, 0x8174c5, 0xe8ae60, 0x6c27a1, 0x4cffe5],
  sanctum: [0x555174, 0x958aa5, 0xdf9f39, 0x771d4d, 0xd770ff],
}
const metal = 0x222439,
  gilt = 0xffc455

// A wall between the camera and a rider pressed against it must not push the eye
// inside the rider. Cut away only the foreground of the gate and attached houses.
export const gateCutaway = new T.Uniform(0)
export function gateMaterial<TMaterial extends T.Material>(material: TMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.gateCutaway = gateCutaway
    shader.fragmentShader =
      'uniform float gateCutaway;\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
       if (gateCutaway * gl_FragCoord.w > 1.0) discard;`,
      )
  }
  return material
}
const masonryMaterial = gateMaterial(stone.clone())

function build(g: Gateway, scene: T.Scene, glow: T.MeshBasicMaterial, lamps?: Lanterns) {
  const { id, axis, base } = g
  const [rock, cap, brass, cloth, fire] = palette[id]
  const winter = id === 'frost',
    lava = id === 'ember',
    fort = id === 'ironwood',
    mystic = id === 'astral' || id === 'sanctum'
  const body = new Batch(),
    lights = new Batch(),
    flags = new Batch(),
    jewel = new Batch()
  function box(
    n: number,
    y: number,
    l: number,
    depth: number,
    h: number,
    w: number,
    color: number,
    b = body,
  ) {
    const p = localPoint(g, n, l)
    b.box(p.x, base + y, p.z, axis === 'x' ? depth : w, h, axis === 'x' ? w : depth, color, 0.77)
  }
  const group = new T.Group()
  for (const b of barriers) {
    if (b.gate !== g) continue
    const { x, z, bottom, w, d } = b,
      top = b.coreTop ?? b.top
    const wide = w > d
    const wall = b.kind === 'wall'
    const color = b.kind === 'span' ? metal : rock
    // Inset the core just beneath the trim to prevent coplanar faces.
    const inset = b.kind === 'post' ? 0.04 : 0
    body.box(x, (top + bottom) / 2, z, 2 * w - inset, top - bottom, 2 * d - inset, color, 0.67)
    if (wall) {
      const coping = winter ? 0xf2fdff : cap
      body.box(x, top - 0.25, z, 2 * w + 0.035, 0.5, 2 * d + 0.035, coping)
      body.box(x, top - 0.77, z, 2 * w + 0.06, 0.27, 2 * d + 0.06, metal)
      // Staggered courses, with vertical ironwood stockades or ice and basalt buttresses.
      if (fort || winter || lava) {
        for (const s of [-1, 0, 1]) {
          const h = top - base + 1.5
          const l = (wide ? w : d) * s * 0.65
          body.box(
            x + (wide ? l : 0),
            top - h / 2 - 0.53,
            z + (wide ? 0 : l),
            wide ? w * 0.59 : 2 * w + 0.13,
            h,
            wide ? 2 * d + 0.13 : d * 0.59,
            shade(rock, 1 + s * 0.22),
            0.54,
          )
        }
      } else {
        for (let k = 1; k <= 4; k++) {
          body.box(x, top - k * 1.35, z, 2 * w + 0.024, 0.075, 2 * d + 0.024, shade(rock, 0.53))
          const l = (wide ? w : d) * (k % 2 ? 0.35 : -0.35)
          body.box(
            x + (wide ? l : 0),
            top - k * 1.35 - 0.68,
            z + (wide ? 0 : l),
            wide ? 0.07 : 2 * w + 0.026,
            1.34,
            wide ? 2 * d + 0.026 : 0.07,
            shade(rock, 0.57),
          )
        }
      }
      continue
    }
    if (b.kind === 'span') continue
    const side = Math.sign(axis === 'x' ? z - g.z : x - g.x)
    const width = 2 * (axis === 'x' ? d : w),
      center = side * (passage + width / 2)
    for (const [y, h, c] of [
      [0.6, 1.2, metal],
      [1.4, 0.4, cap],
      [1.76, 0.24, brass],
      [5.65, 0.24, brass],
      [10.8, 0.65, metal],
      [11.26, 0.33, brass],
      [11.72, 0.53, cap],
      [14.27, 0.35, brass],
      [14.73, 0.54, cap],
    ]) {
      box(0, y, center, 3.36, h, width, c)
    }
    for (const f of [-1, 1]) {
      // Recessed panels, brass uprights and a caged lantern on each face.
      box(1.62 * f, 6.2, center, 0.08, 8.5, 1.92, metal)
      box(1.67 * f, 6.2, center, 0.06, 8.1, 1.53, fort ? rock : cloth)
      for (const s of [-1, 1]) {
        box(f * 1.67, 6.18, center + s * 1.27, 0.17, 8.44, 0.24, brass)
        for (const y of [2.3, 9.98, 13.22]) box(f * 1.76, y, center + s * 1.27, 0.16, 0.22, 0.22, gilt)
      }
      for (let k = -3; k <= 3; k++)
        box(f * 1.72, 8.35 + k * 0.31, center, 0.11, 0.32, 1.24 - Math.abs(k) * 0.34, gilt)
      for (const [y, w] of [
        [3.1, 1.18],
        [3.37, 0.92],
        [5, 1.12],
        [5.24, 0.7],
      ])
        box(1.91 * f, y, center, 0.97, 0.24, w, y === 5 || y === 3.1 ? metal : brass)
      const lamp = localPoint(g, f * 2.33, center)
      lamps?.anchors.push(lamp.x, base + 4.18, lamp.z)
      box(f * 1.92, 4.18, center, 0.78, 1.42, 0.83, fire, lights)
      box(f * 2.33, 4.2, center, 0.029, 1.04, 0.37, 0xffdf94, lights)
      for (const s of [-1, 1]) box(2.32 * f, 4.18, center + s * 0.43, 0.15, 1.45, 0.11, metal)
      // Tapered hanging standards, stitched edges and the Windreach star.
      const l = side * (id === 'sunspire' ? 8.1 : 10.98)
      if (id === 'sunspire') continue
      box(1.91 * f, 10.55, l, 0.33, 0.3, 4.4, brass)
      for (let k = 0; k < 14; k++) {
        const w = 2.85 - Math.max(0, k - 9) * 0.52,
          y = 10.22 - k * 0.47
        box(1.94 * f, y, l, 0.09, 0.48, w, cloth, flags)
        for (const s of [-1, 1]) box(2.01 * f, y, l + s * (w / 2 - 0.11), 0.06, 0.48, 0.14, gilt, flags)
        if (k > 1 && k < 9)
          box(
            2.02 * f,
            y,
            l,
            0.06,
            0.48,
            k === 5 ? 1.99 : Math.abs(k - 5) === 1 ? 0.95 : 0.38,
            k === 5 ? 0xffefbf : gilt,
            flags,
          )
      }
    }
    // A line of light on the inner reveal, flush with the edge of the passage.
    for (const f of [-1, 1]) {
      box(1.17 * f, 6.18, side * (passage + 0.04), 0.38, 8.28, 0.06, metal)
      for (let j = 0; j < 8; j++)
        box(f * 1.17, 2.65 + j, side * (passage + 0.02), 0.14, 0.76, 0.04, fire, lights)
    }
    if (fort) {
      // Bolted timber uprights set into heavy granite plinths.
      for (const f of [-1, 1]) {
        for (let k = 0; k < 3; k++)
          box(f * 1.7, 0.38 + k * 0.72, center, 0.28, 0.67, width, shade(0x787686, 0.8 + k * 0.13))
        for (const s of [-1, 1]) {
          box(f * 1.76, 7, center + s * 0.99, 0.25, 8.9, 0.32, 0x663c25)
          for (const h of [2.7, 6.4, 11.15]) box(f * 1.94, h, center + s * 1.04, 0.18, 0.3, 0.3, 0xa09b8a)
        }
      }
    }
    if (winter || mystic || lava || fort) {
      box(0, 15.2, center, 2.5, 0.45, 2.5, metal)
      for (const s of [-1, 0, 1]) {
        const h = g.finial - 15.925 - Math.abs(s) * 1.65
        box(
          0,
          15.4 + h / 2,
          center + s * 0.79,
          1,
          h,
          0.68,
          s === 0 ? fire : winter ? cap : lava ? 0xff9c19 : brass,
          s === 0 || lava ? lights : body,
        )
        box(0, 15.65 + h, center + s * 0.79, 0.4, 0.55, 0.35, fire, lights)
      }
    } else if (id === 'north') {
      // The direct flight path to the keep passes over low crenellations.
      for (const f of [-1, 1])
        for (const s of [-1, 0, 1]) box(f * 1.18, g.finial - 0.2, center + s * 1.25, 0.76, 0.4, 0.78, cap)
    } else {
      for (let k = 0; k < 5; k++)
        box(0, 15.24 + k * 0.48, center, 3.82 - 0.71 * k, 0.5, 3.82 - 0.71 * k, k === 4 ? gilt : 0x244367)
      box(0, g.finial - 0.46, center, 0.32, 0.92, 0.32, gilt)
    }
  }
  // A stepped archivolt above the full clear height. The central arch is open on both faces.
  box(0, headroom + 0.19, 0, 3.39, 0.35, 12, brass)
  box(0, 14.1, 0, 3.48, 0.31, 12.1, winter ? 0xe6ffff : cap)
  for (const f of [-1, 1]) {
    for (let k = -5; k <= 5; k++) {
      const h = (5 - Math.abs(k)) * 0.22
      box(f * 1.65, 13.08 + h / 2, k * 1.087, 0.16, 1.41 + h, 1.04, shade(rock, k % 2 ? 0.88 : 1.14))
      box(f * 1.76, 13.81 + h, k * 1.087, 0.19, 0.2, 1.09, brass)
    }
    for (let k = -3; k <= 3; k++) {
      box(f * 1.9, 13.9 + k * 0.43, 0, 0.34, 0.45, 3.15 - Math.abs(k) * 0.86, metal)
      box(f * 2.09, 13.9 + k * 0.43, 0, 0.13, 0.44, 2.56 - Math.abs(k) * 0.76, gilt)
      if (Math.abs(k) < 2)
        box(f * 2.19, 13.9 + k * 0.43, 0, 0.13, 0.44, k === 0 ? 1.36 : 0.51, fire, lights)
    }
  }
  // Biome-specific crowns keep their lowest course above the lintel.
  for (const s of [-1, 1]) {
    if (fort) {
      for (let i = 0; i < 6; i++) box(0, 14.55, s * (i + 0.5), 1.3, i % 2 ? 1.5 : 2.6, 0.76, cap)
      box(0, 14.48, s * 3, 2.5, 0.43, 6, brass)
    } else if (winter) {
      for (let i = 0; i < 5; i++) {
        const h = [1, 2.3, 3.7, 1.6, 2.7][i],
          l = s * (1.87 + i * 0.91)
        box(0, 14.38 + h / 2, l, 1.12, h, 0.79, 0x7ebada)
        box(0, 14.65 + h, l, 0.75, 0.66, 0.42, 0xd5ffff, lights)
        for (const f of [-1, 1]) box(1.76 * f, 14.66 - i * 0.2, l, 0.3, 0.21, 0.97, 0xd7fbff)
      }
    } else if (lava) {
      for (let i = 0; i < 5; i++) {
        const l = s * (2.07 + i * 0.89)
        box(0, 14.57 + i * 0.32, l, 2.96, 1.59 + i * 0.63, 0.91, shade(rock, 1.3 - i * 0.14))
        for (const f of [-1, 1]) {
          box(f * 1.84, 13.28, l, 0.24, i % 2 ? 0.45 : 1.35, 0.2, fire, lights)
          box(f * 1.84, 13.37, l, 0.24, 0.18, 0.94, fire, lights)
        }
      }
    } else if (mystic) {
      for (let i = 0; i < 7; i++) {
        const l = (id === 'astral' ? 4.8 - 0.37 * i : 3.2 + 0.36 * i) * s
        box(0, 14.6 + i * 0.74, l, 1.15, 0.78, 1.15, rock)
        box(0, 14.76 + i * 0.74, l, 1.24, 0.17, 1.21, i % 2 ? brass : fire, i % 2 ? body : lights)
      }
    }
  }
  if (mystic)
    for (let k = -4; k <= 4; k++) {
      const w = 2.18 - Math.abs(k) * 0.46
      box(0, g.crown - 3.155 + k * 0.62, 0, w, 0.63, w, k % 2 ? fire : 0xc29aff, jewel)
    }
  // Flush flagstone apron, luminous inlays and inward pointing guide marks.
  for (let i = -3; i <= 3; i++)
    for (let j = -3; j <= 3; j++)
      box(i * 1.45, 0.004, j * 1.7, 1.432, 0.048, 1.68, shade(cap, (i + j) % 2 ? 0.66 : 0.56))
  for (const s of [-1, 1]) {
    box(0, 0.036, 5.27 * s, 10, 0.014, 0.19, fire, lights)
    for (const i of [-1, 1]) box(i * 4.84, 0.036, s * 3.91, 0.15, 0.014, 2.68, gilt, lights)
    for (let j = -3; j <= 3; j++)
      box(s * (2.92 + Math.abs(j) * 0.32), 0.036, j * 0.48, 0.42, 0.014, 0.5, 0xffbd4e, lights)
  }
  if (id === 'haven' || id === 'west') {
    // A wayfinding board on the approach, outside the twelve-block road.
    const n = -4.55 * g.direction,
      l = 8.9 * g.direction
    box(n, 1.85, l, 0.43, 3.7, 0.43, 0x512f22)
    for (const y of [2.42, 2.95]) box(n, y, l, 0.39, 0.51, 3.53, y > 2.5 ? 0x94552c : 0x70341c)
    for (const y of [2.21, 3.18]) box(n, y, l, 0.45, 0.09, 3.67, gilt)
    for (const f of [-1, 1]) {
      box(n + f * 0.21, 2.7, l, 0.06, 0.12, 1.94, 0xffdd8c)
      for (let k = -2; k <= 2; k++)
        box(
          n + f * 0.23,
          2.7 + k * 0.14,
          l - g.direction * (1.18 - 0.17 * Math.abs(k)),
          0.08,
          0.16,
          0.28,
          0xffdd8c,
        )
    }
  }
  const masonry = body.mesh(masonryMaterial, false)
  masonry.receiveShadow = true
  group.add(masonry, lights.mesh(glow, false))
  const banner = flags.mesh(masonryMaterial, false),
    gem = jewel.mesh(glow, false)
  if (flags.pos.length) group.add(banner)
  if (jewel.pos.length) group.add(gem)
  scene.add(group)
  const coordinates = banner.geometry.getAttribute('position')
  const component = axis === 'x' ? 0 : 2
  // Precompute the spatial phase of the cloth. Only two trig calls per animated gate.
  const wave = new Float32Array(coordinates.count * 2)
  for (let i = 0; i < coordinates.count; i++) {
    const drop = base + 10.55 - flags.pos[i * 3 + 1]
    const phase = drop * 1.37 + flags.pos[i * 3 + 2 - component] * 0.62
    wave[i * 2] = drop * 0.045 * Math.sin(phase)
    wave[i * 2 + 1] = drop * 0.045 * Math.cos(phase)
  }
  let lastUpdate = -Infinity
  return (x: number, z: number, time: number) => {
    const dist = Math.hypot(g.x - x, g.z - z)
    const lateral = axis === 'x' ? z - g.z : x - g.x
    const normal = axis === 'x' ? x - g.x : z - g.z
    group.visible = Math.abs(normal) < 185 && lateral >= -g.left - 185 && lateral <= g.right + 185
    if (dist > 85 || (dist > 35 && time - lastUpdate < 0.05)) return
    lastUpdate = time
    gem.position.y = Math.sin(time * 1.8) * 0.36
    const cos = Math.cos(time * 3.4),
      sin = Math.sin(time * 3.4)
    for (let i = 0; i < coordinates.count; i++) {
      coordinates.setComponent(
        i,
        component,
        flags.pos[i * 3 + component] + wave[i * 2] * cos - wave[i * 2 + 1] * sin,
      )
    }
    coordinates.needsUpdate = true
  }
}
export function gateways(scene: T.Scene, lamps?: Lanterns) {
  const glow = gateMaterial(new T.MeshBasicMaterial({ vertexColors: true }))
  const updates = gates.map((g) => build(g, scene, glow, lamps))
  return (x: number, z: number, time: number) => {
    glow.color.setScalar(1.25 + (lamps?.night ?? 0) * 1.75 + Math.sin(time * 3.2) * 0.22)
    for (const update of updates) update(x, z, time)
  }
}
