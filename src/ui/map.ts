import {
  type Point,
  BOUND,
  clamp,
  elevationAt,
  gate,
  grove,
  keep,
  nest,
  meadow,
  ironwood,
  town,
  noise,
  random,
  ruins,
  spire,
  TILE,
  zone,
} from '../world/land.ts'
import { regions, regionAt, species } from '../world/frontier.ts'
import { goalFor, type Hero, type Snapshot } from '../game.ts'
const markerLocations: [string, { x: number; z: number }][] = [
  ...regions.map((r): [string, Point] => [r.name, r]),
  ['Sunspire Keep', keep],
  ['Amberwood', grove],
  ['Titan’s Sanctum', nest],
  ['Verdant Meadow', meadow],
  ['Ironwood Plains', ironwood],
  ['East Gate', gate],
  ['Frostwatch', spire],
  ['Starfall Ruins', ruins],
  ['Sanctuary Haven', { x: 0, z: 0 }],
]
export function cartography() {
  const sheet = document.createElement('canvas')
  const extent = 400,
    diameter = extent * 2
  sheet.width = sheet.height = diameter
  const g = sheet.getContext('2d')!
  const r = random(331)
  const pixels = g.createImageData(diameter, diameter)
  for (let z = -extent; z < extent; z++)
    for (let x = -extent; x < extent; x++) {
      const i = Math.floor(x / TILE),
        j = Math.floor(z / TILE)
      const h = elevationAt(i, j)
      const gr = noise(x * 0.054, z * 0.054)
      const c =
        regionAt(x, z)?.map ??
        (h < 0
          ? [46, 135, 172]
          : h < 1
            ? [216, 189, 117]
            : h > 43
              ? [234, 236, 216]
              : h > 28
                ? [150, 142, 126]
                : gr > 0.22
                  ? [44, 104, 70]
                  : gr > -0.24
                    ? [89, 141, 72]
                    : [145, 170, 69])
      const slope = h < 0 ? 0 : clamp(h - elevationAt(i - 1, j - 1), -3, 3) * 12
      const lum = slope + r() * 17 + gr * 11 + noise(x * 0.022, z * 0.022) * 15
      const p = ((z + extent) * diameter + x + extent) * 4
      for (let k = 0; k < 3; k++) pixels.data[p + k] = c[k] + lum
      pixels.data[p + 3] = 255
    }
  g.putImageData(pixels, 0, 0)
  g.translate(extent, extent)
  for (let j = 0; j < 9000; j++) {
    const x = Math.round((r() - 0.5) * diameter),
      z = Math.round((r() - 0.5) * diameter)
    const h = elevationAt(Math.floor(x / TILE), Math.floor(z / TILE))
    if (regionAt(x, z) || h < 1 || h > 30 || noise(x * 0.054, z * 0.054) < -0.05) continue
    g.fillStyle = '#183e39a8'
    g.beginPath()
    g.moveTo(x - 2.6, z + 2)
    g.lineTo(x + 0.1, z - 3)
    g.lineTo(x + 3, z + 2)
    g.fill()
    g.fillStyle = '#b0c3679c'
    g.fillRect(x - 1, z - 2, 1.6, 3)
  }
  g.strokeStyle = '#f9dc92'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(-98, 0)
  g.lineTo(238, 0)
  g.lineTo(238, 238)
  g.moveTo(0, 0)
  g.bezierCurveTo(-30, -24, -42, -74, -16, -68)
  g.lineTo(20, -68)
  g.lineTo(34, -89)
  g.stroke()
  g.strokeStyle = '#feefb5'
  g.lineWidth = 3
  g.strokeRect(-BOUND, -BOUND, BOUND * 2, BOUND * 2)
  function draw(
    canvas: HTMLCanvasElement,
    p: Hero,
    state: Snapshot,
    yaw: number,
    full: boolean,
    route?: Point[],
  ) {
    const c = canvas.getContext('2d')!
    const size = canvas.width
    const scale = full ? size / 650 : size / 222
    const ox = full ? 0 : p.x,
      oz = full ? 0 : p.z
    const X = (x: number) => size / 2 + (x - ox) * scale
    const Z = (z: number) => size / 2 + (z - oz) * scale
    c.fillStyle = '#0f2436'
    c.fillRect(0, 0, size, size)
    c.drawImage(sheet, X(-extent), Z(-extent), diameter * scale, diameter * scale)
    c.lineWidth = 3
    c.strokeStyle = '#142732'
    for (const [name, at] of markerLocations) {
      if (!full && at.x === 0) continue
      c.save()
      c.translate(X(at.x), Z(at.z))
      const boss = at === nest
      c.fillStyle = boss ? '#ff835a' : '#ffedc5'
      const path = new Path2D(
        boss
          ? 'M-12 4V-6L-7 -12H7L12 -6V4L7 6V12H-7V6Z'
          : 'M-11 9V-6H-6V0H-4V-10L0 -16 4 -10V0H6V-6H11V9H3V3H-3V9Z',
      )
      c.stroke(path)
      c.fill(path)
      if (boss) {
        c.fillStyle = '#27142c'
        c.fillRect(-8, -5, 6, 6)
        c.fillRect(2, -5, 6, 6)
        c.fillStyle = '#ffb252'
        c.shadowColor = '#ff4f00'
        c.shadowBlur = 8
      }
      const area = regions.find((r) => r === at)
      if (area && full) {
        c.font = 'bold 14px Inter'
        c.textAlign = 'center'
        for (const [i, line] of [area.name, 'Lv ' + area.range].entries()) {
          c.strokeText(line, 0, 42 + i * 16)
          c.fillText(line, 0, 42 + i * 16)
        }
      } else if (full) {
        c.textAlign = 'center'
        c.font = 'bold 16px Inter, sans-serif'
        const y = at === meadow ? 68 : at === ironwood ? -62 : at.x === 0 ? -31 : at === gate ? 51 : 28
        c.strokeText(name, 0, y)
        c.fillText(name, 0, y)
      }
      c.restore()
    }
    for (const a of [...state.heroes, ...state.foes, ...state.nodes]) {
      if (('boss' in a && a.boss) || ('wait' in a && a.wait) || a.id === p.id) continue
      c.beginPath()
      const elite = 'boss' in a && 'level' in a && species[a.level]?.elite
      c.arc(X(a.x), Z(a.z), elite ? 7 : 'boss' in a ? (full ? 3 : 4) : 5, 0, Math.PI * 2)
      c.fillStyle = elite ? '#ffc244' : 'boss' in a ? '#ff5c35' : 'hp' in a ? 'white' : '#36faff'
      c.lineWidth = 1.7
      c.stroke()
      c.fill()
    }
    if (!full)
      for (const [i, n] of town.entries()) {
        c.font = 'bold 22px Inter'
        c.fillStyle = '#ffdd76'
        c.fillText(i === 3 ? '⚒' : i === 2 ? '♞' : i ? '$' : '!', X(n.x) + (i ? 9 : -18), Z(n.z) - 11)
      }
    if (route?.length) {
      c.save()
      c.beginPath()
      c.moveTo(X(p.x), Z(p.z))
      for (const n of route) c.lineTo(X(n.x), Z(n.z))
      c.strokeStyle = '#84fff8'
      c.lineCap = 'round'
      c.shadowColor = '#052633'
      c.shadowBlur = 4
      c.lineWidth = 5
      c.setLineDash([2, 10])
      c.stroke()
      c.restore()
    }
    const goal = route?.at(-1) ?? goalFor(p)
    if (goal) {
      c.save()
      c.translate(X(goal.x), Z(goal.z))
      c.rotate(Math.PI / 4)
      c.strokeStyle = '#48241b'
      c.lineWidth = 6
      c.strokeRect(-11, -11, 22, 22)
      c.lineWidth = 3
      c.strokeStyle = '#ffdc46'
      c.strokeRect(-11, -11, 22, 22)
      c.restore()
    }
    c.save()
    c.translate(X(p.x), Z(p.z))
    c.rotate(yaw)
    c.shadowColor = 'black'
    c.shadowBlur = 5
    c.strokeStyle = '#183451'
    c.lineWidth = 5
    c.beginPath()
    c.moveTo(0, -19)
    c.lineTo(14, 15)
    c.lineTo(0, 9)
    c.lineTo(-14, 15)
    c.closePath()
    c.stroke()
    c.fillStyle = 'white'
    c.fill()
    c.restore()
    canvas.setAttribute('aria-label', zone(p.x, p.z))
  }
  return draw
}
