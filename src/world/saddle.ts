import type { Object3D } from 'three'
import { part } from './mesh.ts'
export const saddles = [
  // x, seat surface, behind withers, lean, thigh spread, outer half-width
  [0, 0.66, 0.1, 0.115, 1.24, 0.64],
  [0, 0.65, 0.15, 0.18, 1.28, 0.77],
  [0, 0.73, -0.17, 0.16, 1.31, 0.83],
  [0, 0.56, 0.08, 0.19, 1.13, 0.52],
  [0, 0.49, 0.09, 0.13, 1.24, 0.72],
  [0, 0.86, 0.24, 0.04, 1.34, 0.96],
  [0, 0.95, 0.14, 0.17, 1.29, 0.87],
  [0, 0.95, 0.12, 0.18, 1.26, 0.78],
  [0, 0.95, 0.21, 0.235, 1.34, 0.89],
  [0, 0.95, 0.23, 0.215, 1.35, 0.9],
  [0, 0.95, 0, 0.08, 1.18, 0.52],
  [0, 0.95, 0.17, 0.2, 1.29, 0.83],
  [0, 0.95, 0, 0.14, 1.28, 0.76],
].map(
  ([x, y, z, tilt, legSpreadAngle, width], i) =>
    ({
      x,
      y,
      z,
      tilt,
      legSpreadAngle,
      width,
      riderPose: i === 10 ? 'stand_surf' : i === 5 ? 'throne_sit' : 'straddle',
    }) as const,
)
export function socket(parent: Object3D, id: number) {
  const { x, y, z } = saddles[id]
  const anchor = part(parent, x, y, z)
  anchor.name = 'saddleSocket'
  return anchor
}
