import type { Object3D } from 'three'
import { part } from './mesh.ts'
export const saddles = [
  // x, seat surface, behind withers, lean, thigh spread, outer half-width
  [0, 0.45, 0.09, 0.115, 1.05, 0.49],
  [0, 0.49, 0.12, 0.17, 1.2, 0.63],
  [0, 0.45, 0.18, 0.085, 1.09, 0.49],
  [0, 0.45, 0.08, 0.19, 0.98, 0.43],
  [0, 0.46, 0.13, 0.105, 1.12, 0.51],
  [0, 0.49, 0.16, 0.135, 1.23, 0.63],
  [0, 0.95, 0.13, 0.17, 1.28, 0.86],
  [0, 0.95, 0.18, 0.21, 1.31, 0.87],
  [0, 0.95, 0.21, 0.235, 1.34, 0.89],
  [0, 0.95, 0.23, 0.215, 1.35, 0.9],
  [0, 0.95, 0.18, 0.21, 1.31, 0.87],
  [0, 0.95, 0.21, 0.235, 1.34, 0.89],
  [0, 0.95, 0.23, 0.215, 1.35, 0.9],
].map(([x, y, z, tilt, legSpreadAngle, width]) => ({ x, y, z, tilt, legSpreadAngle, width }))
export function socket(parent: Object3D, id: number) {
  const { x, y, z } = saddles[id]
  const anchor = part(parent, x, y, z)
  anchor.name = 'saddleSocket'
  return anchor
}
