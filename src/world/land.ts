import { npc } from '../entities.ts'
import { regionAt, ridgeRoad } from './frontier.ts'
import { createNoise2D } from 'simplex-noise'

export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
}
export const noise = createNoise2D(random(641))
export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (x: number) => ((x = clamp(x)), x * x * (3 - 2 * x))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export type Point = { x: number; z: number }
export const BOUND = 300
export const TILE = 1.25
export const STEP = 0.625
export const keep = { x: 34, z: -89 }
export const bridge = { x: 6, z: -68 }
export const grove = { x: -66, z: -71 }
export const spire = { x: 2, z: -162 }
export const nest = { x: -98, z: 0 },
  arch = { x: -58, z: 0 },
  meadow = { x: 60, z: 0 },
  ironwood = { x: 152, z: 0 }
export const arrival = { x: 0, z: 11 }
export const town = [
  { x: 0, z: -17, name: 'Elder Kael' },
  { x: 17, z: -6, name: 'Quartermaster' },
  { x: 8, z: 17, name: 'Stable Master' },
  { x: -17, z: 6, name: 'Blacksmith' },
].map((n) => ({ ...n, ...npc }))
export const arenaRadius = 40
export const excluded = (p: Point) => distance(p, nest) < arenaRadius + 24 || distance(p, arch) < 24
export function fieldEdge(x: number, z: number) {
  return Math.max(Math.max(0, meadow.x - x, x - ironwood.x), Math.abs(z))
}
// Keep the whole hunting corridor on the plateau, beyond the outermost tower (x=24.5).
export const huntBounds = { west: 49, east: 172, side: 20 }
export function huntingGround(p: Point) {
  const region = regionAt(p.x, p.z)
  if (region) return Math.abs(p.x - region.x) <= 28 && Math.abs(p.z - region.z) <= 24
  return p.x >= huntBounds.west && p.x <= huntBounds.east && Math.abs(p.z) <= huntBounds.side
}
export const courtyard = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) < 22
export const road = (x: number, z: number) =>
  ridgeRoad(x, z) ||
  (x > -60 && x < 158 && Math.abs(z) < 2.55) ||
  (Math.abs(x) < 2.55 && Math.abs(z) < 34) ||
  (Math.abs(x - keep.x) < 2.55 && z >= -81 && z <= -39)
export const gate = { x: 106, z: 48 }
export const ruins = { x: -165, z: -130 }
export const peaks = { x: 143, z: 138 }

export function river(z: number) {
  return 2 + 17 * Math.sin((z + 65) * 0.092) + 6 * Math.sin((z + 67) * 0.028)
}
export function path(x: number, z: number) {
  return Math.abs(x - 2.4 * Math.sin(z * 0.28) - 0.9 + Math.min(0, z + 4) * -0.29)
}

function elevation(x: number, z: number) {
  const r = Math.hypot(x, z)
  const d = Math.max(Math.abs(x), Math.abs(z))
  const n = noise(x * 0.016, z * 0.016)
  const rough = noise(x * 0.049, z * 0.049)
  const mountains = smooth((d - 98) / 115)
  const ridges = 1 - Math.abs(noise(x * 0.006, z * 0.006))
  let h =
    6 +
    n * 7 +
    rough * 2.2 +
    noise(x * 0.105, z * 0.105) * 0.85 +
    mountains * (9 + Math.pow(ridges, 2) * 24 + rough * 3 + n * 6)
  const bed = Math.abs(x - river(z)) - 12 - noise(x * 0.033, z * 0.033) * 2 - 4 * Math.cos((z + 44) * 0.12)
  h = mix(-2, Math.max(h, 1.5), smooth((bed + 4) / 16))
  const lake = Math.hypot((x - 6) * 0.76, z + 57) + 2.4 * rough
  h = mix(h, -2, smooth((28 - lake) / 9))
  const fortress = Math.hypot(x - keep.x, (z - keep.z) * 0.85)
  h = mix(h, 15.625, smooth((22 - fortress) / 8))
  const ridge = Math.hypot((x + 54) * 0.68, z + 67)
  h += smooth((30 - ridge) / 15) * (13 + rough * 4)
  if (x >= -32.5 && x < -23.75 && z >= -68 && z < -56.25) h = 18.75
  if (x >= -32.5 && x < -23.75 && z >= -56.25 && z < -48.75) h = Math.min(h, 1.25)
  // The starting bluff slopes into the valley, leaving a level landing above the river.
  const bluff = Math.hypot(x * 0.8, z - 7)
  const shelf = 23.75 + smooth((r - 3.8) / 9) * (rough * 1.5 + n * 1.7 + 0.4)
  h = mix(h, shelf, smooth((19 - bluff + rough * 0.48) / 10))
  if (z < -115) {
    for (const [mx, mz, peak] of [
      [-32, -207, 79],
      [16, -181, 62],
      [110, -225, 89],
      [-138, -210, 83],
      [-68, -180, 55],
    ]) {
      const mountain = peak - Math.hypot((x - mx) * 1.3, z - mz) * 0.99 + n * 7 + rough * 3
      h = Math.max(h, mountain)
    }
  }
  const edge = Math.min(
    Math.max(178 - x, x - 304, -61 - z, z - 278),
    fieldEdge(x, z) - 41,
    d - 26,
    Math.hypot(x - nest.x, z) - 44,
    Math.max(-60 - x, x - 158, Math.abs(z) - 6),
  )
  h = mix(h, 23.75, 1 - smooth(edge / 15))
  // Blend only the approaches. The whole width of each threshold is on a single voxel plane.
  // Keep a level approach in front of the north, south and western exits.
  const approach = Math.min(
    Math.max(Math.abs(x) - 13, Math.abs(z) - 34),
    Math.max(Math.abs(x + 40) - 18, Math.abs(z) - 13),
  )
  if (approach < 9) h = mix(23.75, h, smooth(approach / 9))
  if (Math.abs(x - keep.x) < 14 && z >= keep.z && z < -40) {
    // A continuous stepped causeway from the Meadow plateau to the lower keep.
    const grade = mix(15.625, 23.75, smooth((z + 69) / 29))
    h = mix(grade, h, smooth((Math.abs(x - keep.x) - 7.5) / 6))
  }
  return Math.round(h / STEP) * STEP
}

// Both simulations sample the same integer cells as the mesher.
const cache = new Int16Array(1280 * 1280).fill(-32768)
export function elevationAt(i: number, j: number) {
  const key = (i + 640) * 1280 + j + 640
  let value = cache[key]
  if (value === -32768 || value === undefined) {
    value = elevation((i + 0.5) * TILE, (j + 0.5) * TILE) / STEP
    cache[key] = value
  }
  return value * STEP
}
export const terrain = (x: number, z: number) => elevationAt(Math.floor(x / TILE), Math.floor(z / TILE))
export const watchtowers = [grove, gate, ruins, spire]
export const turrets = [
  [-10, 10, 3.45, 9],
  [10, 10, 3.45, 10],
  [-10, -10, 3.85, 13],
  [10, -10, 3.85, 15],
  [-5, 1, 3.8, 12],
  [5, 1, 3.8, 9],
  [0, -4, 5.3, 18],
  [5, -6, 3, 16],
]
// Collision and tower construction use the same footprints and roof steps.
export function floorAt(x: number, z: number) {
  if (x > 900) return 24
  const h = terrain(x, z)
  if (Math.abs(z - bridge.z) < 2.3 && x > -17 && x < 25) return Math.max(6.25, h)
  const dx = x - keep.x,
    dz = z - keep.z
  const edge = Math.max(Math.abs(dx), Math.abs(dz))
  if (edge < 14) {
    let top = h
    if (Math.abs(dx) < 5.5 && Math.abs(dz) < 5)
      top = 27.625 + 0.5 * Math.min(5, Math.ceil((5.5 - Math.max(Math.abs(dx), Math.abs(dz) + 0.5)) / 0.9))
    for (const [u, v, w, height, flat] of turrets) {
      const d = Math.max(Math.abs(dx - u), Math.abs(dz - v))
      if (d > w * 0.5 + 0.57) continue
      const roof = flat ? 1.4 : 1.24 + 0.65 * Math.floor((1 - (2 * d) / (w + 1.24)) * Math.ceil(w * 2.3))
      top = Math.max(top, 15.625 + height + roof)
    }
    return top
  }
  for (const t of watchtowers) {
    if (Math.abs(z - t.z) > 2.4) continue
    if (Math.abs(x - t.x + 5) < 2.4) return Math.max(h, terrain(t.x - 5, t.z) + 10.4)
    if (Math.abs(x - t.x - 6) < 1.85 && Math.abs(z - t.z) < 1.85)
      return Math.max(h, terrain(t.x + 6, t.z) + 7.4)
  }
  return Math.max(-0.38, h)
}

export function zone(x: number, z: number) {
  const p = { x, z }
  const region = regionAt(x, z)
  if (region) return region.name
  if (distance(p, keep) < 28 && z <= -75) return 'Sunspire Keep'
  if (distance(p, grove) < 38) return 'Amberwood'
  if (distance(p, nest) < 47 && x <= arch.x) return 'Titan’s Sanctum'
  if (courtyard(x, z)) return 'Sanctuary Haven'
  if (fieldEdge(x, z) < 44) return x < 106 ? 'Verdant Meadow' : 'Ironwood Plains'
  if (distance(p, gate) < 36) return 'The East Gate'
  if (distance(p, ruins) < 45) return 'Starfall Ruins'
  if (distance(p, spire) < 40) return 'Frostwatch'
  if (Math.max(Math.abs(x), Math.abs(z)) > 160) return 'Cloudbreak Peaks'
  if (terrain(x, z) <= 0) return 'Azure Run'
  return 'Windreach Vale'
}
