import { barriers, gates, localPoint, across, along, type Gateway } from './gates.ts'
import { distance, type Point } from './land.ts'

// Cross a boundary only on the explicit approach -> portal -> exit edge.
// This includes trips that start very close to a wall, in either direction.
const dividers = gates.map((g) => {
  const c = localPoint(g, 0, (g.right - g.left) / 2)
  return {
    ...c,
    w: g.axis === 'x' ? 0 : (g.right + g.left) / 2,
    d: g.axis === 'z' ? 0 : (g.right + g.left) / 2,
  }
})
type Rect = Point & { w: number; d: number }
function cuts(p: Point, q: Point, b: Rect, pad = 0) {
  const x = q.x - p.x,
    z = q.z - p.z,
    u = b.x - p.x,
    v = b.z - p.z,
    w = b.w + pad,
    d = b.d + pad
  if ((!x && Math.abs(u) > w) || (!z && Math.abs(v) > d)) return false
  const x1 = x ? (u - w) / x : -Infinity,
    x2 = x ? (u + w) / x : Infinity
  const z1 = z ? (v - d) / z : -Infinity,
    z2 = z ? (v + d) / z : Infinity
  return (
    Math.max(0.000001, Math.min(x1, x2), Math.min(z1, z2)) <=
    Math.min(0.999999, Math.max(x1, x2), Math.max(z1, z2))
  )
}
export function crossesBoundary(a: Point, b: Point) {
  return dividers.some((d) => cuts(a, b, d))
}
const props: Rect[] = [{ x: 0, z: 0, w: 2.25, d: 2.25 }]
function visible(a: Point, b: Point) {
  if (crossesBoundary(a, b)) return false
  for (const r of barriers) {
    if (r.kind === 'span' || !cuts(a, b, r, 1.2)) continue
    // A rider initially touching a face must be allowed to slide away from it.
    const margin = Math.min(
      1.2,
      Math.max(Math.abs(a.x - r.x) - r.w, Math.abs(a.z - r.z) - r.d),
      Math.max(Math.abs(b.x - r.x) - r.w, Math.abs(b.z - r.z) - r.d),
    )
    if (cuts(a, b, r, Math.max(0, margin - 0.01))) return false
  }
  return !props.some((r) => cuts(a, b, r, 0.72) && !cuts(a, a, r, 0.72) && !cuts(b, b, r, 0.72))
}
type Edge = { to: number; cost: number; via?: Gateway }
const points: Point[] = gates.flatMap((g) =>
  [-1, 1].map((s) => localPoint(g, s * (g.id === 'sunspire' ? 5 : 6))),
)
for (const x of [-1, 1])
  for (const z of [-1, 1])
    points.push({ x: x * 6, z: z * 6 }, { x: x * 15, z: z * 8 }, { x: x * 8, z: z * 15 })
points.push({ x: 238, z: 0 }, { x: 238, z: 108 }, { x: 238, z: 216 })
const edges = points.map(() => [] as Edge[])
for (const [i, p] of points.entries())
  for (let j = 0; j < i; j++) {
    const via = i % 2 && j === i - 1 ? gates[Math.floor(i / 2)] : undefined
    if (!via && !visible(p, points[j])) continue
    const cost = distance(p, points[j])
    edges[i].push({ to: j, cost, via })
    edges[j].push({ to: i, cost, via })
  }

export function gateRoute(p: Point, goal: Point): Point[] {
  const court = { x: 34, z: -40 }
  if (goal.z <= -75 && Math.abs(goal.x - 34) < 10 && p.z > -40)
    return [...path(p, court), court, ...path(court, goal)]
  if (p.z <= -75 && Math.abs(p.x - 34) < 10 && goal.z > -40)
    return [...path(p, court), court, ...path(court, goal)]
  // Keep the turn on the ridge road rather than cutting across the Frost Stalker packs.
  const bend = { x: 238, z: 0 }
  if (p.x < 192 && goal.x >= 210 && Math.abs(goal.z) > 5)
    return [...path(p, bend), bend, ...gateRoute(bend, goal)]
  if (p.x >= 210 && goal.x < 192 && Math.abs(p.z) > 5)
    return [...gateRoute(p, bend), bend, ...path(bend, goal)]
  if (p.x >= 192 && goal.x >= 192 && Math.abs(goal.z - p.z) > 35) {
    const start = { x: 238, z: p.z },
      end = { x: 238, z: goal.z }
    return [...path(p, start), start, ...path(start, end), end, ...path(end, goal)]
  }
  return path(p, goal)
}
function path(p: Point, goal: Point): Point[] {
  if (p.x > 900 || visible(p, goal)) return []
  const costs = points.map((q) => (visible(p, q) ? distance(p, q) : Infinity))
  const visited = new Set<number>()
  const previous: (Edge | undefined)[] = []
  let last = -1,
    best = Infinity
  while (true) {
    let i = -1,
      low = best
    for (let j = 0; j < points.length; j++)
      if (!visited.has(j) && costs[j] < low) {
        i = j
        low = costs[j]
      }
    if (i < 0) break
    visited.add(i)
    const total = low + distance(points[i], goal)
    if (total < best && visible(points[i], goal)) {
      last = i
      best = total
    }
    for (const e of edges[i])
      if (low + e.cost < costs[e.to]) {
        costs[e.to] = low + e.cost
        previous[e.to] = { ...e, to: i }
      }
  }
  const result: (Point | Gateway)[] = []
  while (last >= 0) {
    result.push(points[last])
    const edge = previous[last]
    if (!edge) break
    if (edge.via) result.push(edge.via)
    last = edge.to
  }
  result.reverse()
  while (result.length && distance(p, result[0]) < 1.5) result.shift()
  // Starting under an arch should not require backing out to its approach.
  const first = result[1],
    lastGate = result[result.length - 2]
  if (first && 'axis' in first && Math.abs(across(first, p)) < 6 && Math.abs(along(first, p)) < 4)
    result.shift()
  if (
    lastGate &&
    'axis' in lastGate &&
    Math.abs(across(lastGate, goal)) < 6 &&
    Math.abs(along(lastGate, goal)) < 4
  )
    result.pop()
  return result
}
