import { regions } from './frontier.ts'
import type { Point } from './land.ts'

export const passage = 6
export const headroom = 12
export const wallClearance = 0.35
const depth = 1.6
const haven = 'Sanctuary Haven',
  vale = 'Windreach Vale',
  meadow = 'Verdant Meadow',
  plains = 'Ironwood Plains'
export const levels: Record<string, string> = {
  [haven]: '1+',
  [vale]: '1+',
  [meadow]: '1–3',
  [plains]: '4–9',
  'Titan’s Sanctum': '7+',
  'Sunspire Keep': '1+',
  ...Object.fromEntries(regions.map((r) => [r.name, r.range])),
}
function gateway(
  id: string,
  x: number,
  z: number,
  axis: 'x' | 'z',
  direction: 1 | -1,
  from: string,
  to: string,
  left: number,
  right: number,
  height: number,
  base = 23.75,
) {
  // Bound the entire silhouette, including the tips of stepped roofs and floating gems.
  const arcane = id === 'sanctum' || id === 'astral'
  const finial =
    id === 'north'
      ? 15.4
      : id === 'frost'
        ? 20.525
        : id === 'ember'
          ? 19.625
          : arcane || id === 'ironwood'
            ? 18.725
            : 18.3
  const crown = arcane
    ? 21.155
    : id === 'frost'
      ? 18.68
      : id === 'ember'
        ? 17.905
        : id === 'ironwood'
          ? 15.85
          : 15.415
  return { id, x, z, axis, direction, from, to, left, right, height, base, finial, crown }
}
export type Gateway = ReturnType<typeof gateway>
// Negative and positive extents along the wall, measured from the road centre.
export const gates = [
  gateway('haven', 22, 0, 'x', 1, haven, meadow, 22, 22, 7),
  gateway('west', -22, 0, 'x', -1, haven, vale, 22, 22, 7),
  gateway('north', 0, -22, 'z', -1, haven, vale, 22, 22, 6),
  gateway('south', 0, 22, 'z', 1, haven, vale, 22, 22, 6),
  gateway('sanctum', -58, 0, 'x', -1, vale, 'Titan’s Sanctum', 20, 20, 9),
  gateway('ironwood', 106, 0, 'x', 1, meadow, plains, 44, 44, 8),
  gateway('frost', 192, 0, 'x', 1, plains, regions[0].name, 60, 276, 10),
  gateway('ember', 238, 54, 'z', 1, regions[0].name, regions[1].name, 46, 62, 11),
  gateway('astral', 238, 162, 'z', 1, regions[1].name, regions[2].name, 46, 62, 10),
  gateway('sunspire', 34, -75, 'z', -1, vale, 'Sunspire Keep', 10, 10, 6, 15.625),
]
export function localPoint(g: Gateway, normal: number, lateral = 0): Point {
  return { x: g.x + (g.axis === 'x' ? normal : lateral), z: g.z + (g.axis === 'x' ? lateral : normal) }
}
export const along = (g: Gateway, p: Point) => (g.axis === 'x' ? p.z - g.z : p.x - g.x)
export const across = (g: Gateway, p: Point) => p[g.axis] - g[g.axis]
export type Solid = Point & {
  w: number
  d: number
  bottom: number
  top: number
  coreTop?: number
  kind: 'wall' | 'post' | 'span'
  gate: Gateway
}
// w and d are half extents. The physics solver expands them by the body radius only.
export const barriers: Solid[] = []
for (const g of gates) {
  const part = (kind: Solid['kind'], a: number, b: number, low: number, high: number) => {
    if (b <= a) return
    const half = (b - a) / 2
    barriers.push({
      ...localPoint(g, 0, (a + b) / 2),
      kind,
      gate: g,
      w: g.axis === 'x' ? depth : half,
      d: g.axis === 'x' ? half : depth,
      bottom: g.base + low,
      coreTop: g.base + high,
      top: g.base + (kind === 'post' ? g.finial : kind === 'span' ? g.crown : high),
    })
  }
  for (const s of [-1, 1]) {
    const end = s < 0 ? g.left : g.right
    const shoulder = g.id === 'sunspire' ? 9 : 9.5
    part('post', s < 0 ? -shoulder : passage, s < 0 ? -passage : shoulder, -1, 15)
    // Block courses form a continuous face, even where the land drops below the road.
    const steps = Math.ceil((end - shoulder) / 6)
    for (let i = 0; i < steps; i++) {
      const a = shoulder + ((end - shoulder) * i) / steps,
        b = shoulder + ((end - shoulder) * (i + 1)) / steps
      const rise = g.id === 'frost' || g.id === 'ember' ? ((i * 7) % 5) * 0.75 : 0
      part('wall', s < 0 ? -b : a, s < 0 ? -a : b, -28, g.height + rise)
    }
  }
  part('span', -passage, passage, headroom, 14.2)
}
const keepGate = gates.find((g) => g.id === 'sunspire')!
for (const s of [-1, 1])
  barriers.push({
    gate: keepGate,
    kind: 'wall',
    x: 34 + s * 10,
    z: -87,
    w: 0.65,
    d: 12,
    bottom: 14,
    top: 21.625,
  })
barriers.push({ gate: keepGate, kind: 'wall', x: 34, z: -99, w: 10.65, d: 0.65, bottom: 14, top: 21.625 })
// The outer ice ridge is the northern edge of the highlands. There is no road to its north.
const frost = gates.find((g) => g.id === 'frost')!
for (let i = 0; i < 18; i++)
  barriers.push({
    gate: frost,
    kind: 'wall',
    x: 195 + i * 6,
    z: -60,
    w: 3,
    d: 2,
    bottom: -4,
    top: 34 + ((i * 7) % 10),
  })

export function crossing(a: Point, b: Point) {
  for (const g of gates) {
    const u = across(g, a) * g.direction,
      v = across(g, b) * g.direction
    const entering = v >= 0
    if (u >= 0 === entering) continue
    const t = u / (u - v)
    if (Math.abs(along(g, a) * (1 - t) + along(g, b) * t) < passage)
      return { gate: g, name: entering ? g.to : g.from }
  }
}
