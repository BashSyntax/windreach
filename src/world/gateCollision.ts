import { barriers, wallClearance, type Solid } from './gates.ts'
import type { Point } from './land.ts'

// A small spatial index shared by the authoritative realm and client prediction.
const cells = new Map<number, Solid[]>()
const cell = (n: number) => Math.floor(n / 16)
for (const b of barriers) {
  for (let i = cell(b.x - b.w - 3); i <= cell(b.x + b.w + 3); i++)
    for (let j = cell(b.z - b.d - 3); j <= cell(b.z + b.d + 3); j++) {
      const key = i * 128 + j
      if (!cells.has(key)) cells.set(key, [])
      cells.get(key)!.push(b)
    }
}
type Body = Point & { y: number; flying?: boolean; riding?: number }
const nearby = (p: Point) => cells.get(cell(p.x) * 128 + cell(p.z))
const radius = (p: Body) => (p.flying ? 1.45 : (p.riding ?? -1) >= 0 ? 0.95 : 0.43)
const height = (p: Body) => (p.flying ? 3.8 : (p.riding ?? -1) >= 0 ? 4 : 2.6)
const active = (b: Solid, p: Body) =>
  p.y < b.top + wallClearance && (b.kind !== 'span' || p.y + height(p) > b.bottom)
const inside = (b: Solid, x: number, z: number, r: number) =>
  Math.abs(x - b.x) < b.w + r - 1e-7 && Math.abs(z - b.z) < b.d + r - 1e-7

// Restore legacy saves which now sit in masonry. Reject escape faces inside an adjacent course.
export function eject(p: Body, r = radius(p)) {
  const boxes = nearby(p)
  if (!boxes) return
  for (const b of boxes) {
    if (!active(b, p) || !inside(b, p.x, p.z, r)) continue
    let best = Infinity,
      x = p.x,
      z = p.z
    for (const axis of ['x', 'z'] as const)
      for (const sign of [1, -1]) {
        const u = axis === 'x' ? b.x + sign * (b.w + r) : p.x
        const v = axis === 'z' ? b.z + sign * (b.d + r) : p.z
        const dist = Math.abs(u - p.x) + Math.abs(v - p.z)
        if (dist >= best || barriers.some((s) => active(s, p) && inside(s, u, v, r))) continue
        best = dist
        x = u
        z = v
      }
    if (!Number.isFinite(best)) {
      // Interior corner of two continuous walls.
      for (const a of boxes)
        for (const c of boxes)
          for (const i of [-1, 1])
            for (const j of [-1, 1]) {
              const u = a.x + i * (a.w + r),
                v = c.z + j * (c.d + r),
                dist = Math.abs(u - p.x) + Math.abs(v - p.z)
              if (dist >= best || barriers.some((s) => active(s, p) && inside(s, u, v, r))) continue
              best = dist
              x = u
              z = v
            }
    }
    p.x = x
    p.z = z
    return
  }
}
// Each substep is shorter than the narrowest face. Clamp only the incoming component,
// never the tangent. This also prevents catching on joints between adjacent wall blocks.
export function gateStep(p: Body, x: number, z: number, r = radius(p)) {
  const boxes = nearby(p)
  if (boxes) {
    for (const b of boxes)
      if (active(b, p) && inside(b, x, p.z, r)) x = b.x + (p.x < b.x ? -1 : 1) * (b.w + r)
    for (const b of boxes)
      if (active(b, p) && inside(b, x, z, r)) z = b.z + (p.z < b.z ? -1 : 1) * (b.d + r)
  }
  p.x = x
  p.z = z
}
export function verticalLimit(p: Body, y: number) {
  const boxes = nearby(p)
  if (!boxes) return y
  for (const b of boxes) {
    if (!inside(b, p.x, p.z, radius(p))) continue
    if (p.y >= b.top + wallClearance) y = Math.max(y, b.top + wallClearance)
    else if (b.kind === 'span') y = Math.min(y, b.bottom - height(p))
  }
  return y
}
export function moveFoe(p: Body, dx: number, dz: number) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.45))
  for (let i = 0; i < n; i++) gateStep(p, p.x + dx / n, p.z + dz / n, 1.25)
}
