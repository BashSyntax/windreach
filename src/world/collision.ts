import { arch, bridge, BOUND, clamp, floorAt, nest, type Point } from './land.ts'

// Only fixed scenery participates. Friendly actors are interaction targets, never solids.
const solids: { x: number; z: number; w: number; d: number; top: number }[] = []
function box(x: number, z: number, w: number, d: number, top: number) {
  solids.push({ x, z, w: w + 0.33, d: d + 0.33, top })
}
for (const side of [-1, 1]) {
  box(arch.x, side * 8, 1.63, 1.63, 40)
  box(4, bridge.z + side * 2.1, 21, 0.22, 7.2)
  for (const x of [-22, 22]) {
    box(x, side * 5, 1.3, 1.3, 32)
    box(Math.sign(x) * 21, side * 13, 3.5, 3, 33.5)
    box(Math.sign(x) * 13, side * 21, 3.5, 3, 32)
  }
}
box(-20.6, 7.8, 1.75, 2, 28)
box(0, 0, 1.2, 1.2, 29)
for (let i = 1; i < 16; i++) {
  const a = (i * Math.PI) / 8
  box(nest.x + 42 * Math.cos(a), 42 * Math.sin(a), 1.63, 1.63, i % 2 ? 30 : 36)
}
type Walker = Point & { y: number; flying: boolean }
export function slide(p: Walker, dx: number, dz: number) {
  if (p.x > 900) {
    p.x += dx
    p.z += dz
    return
  }
  // Heightfield supplies tower, cliff and bridge tops. Always resolve existing penetration first.
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.45))
  for (let i = 0; i < steps; i++) {
    const x = clamp(p.x + dx / steps, -BOUND, BOUND),
      z = clamp(p.z + dz / steps, -BOUND, BOUND)
    const base = Math.max(p.y, floorAt(p.x, p.z))
    if (p.flying || floorAt(x, p.z) <= base + 1.26) p.x = x
    if (p.flying || floorAt(p.x, z) <= base + 1.26) p.z = z
    for (let pass = 0; pass < 3; pass++) {
      let adjusted = false
      for (const s of solids) {
        if (p.y >= s.top) continue
        const u = p.x - s.x,
          v = p.z - s.z,
          a = s.w - Math.abs(u),
          b = s.d - Math.abs(v)
        if (a <= 1e-6 || b <= 1e-6) continue
        if (a < b) p.x = s.x + (u < 0 ? -s.w : s.w)
        else p.z = s.z + (v < 0 ? -s.d : s.d)
        adjusted = true
      }
      if (!adjusted) break
    }
  }
}
