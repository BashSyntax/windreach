import { patrolNames } from '../entities.ts'
import { stories } from '../journal.ts'
import {
  type Point,
  arrival,
  distance,
  arch,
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
import { kinds, goalFor, type Hero, type Snapshot } from '../game.ts'
export const markerLocations: [string, { x: number; z: number }][] = [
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
  ['Cloudbreak Peaks', { x: -175, z: 64 }],
  ['Azure Run', { x: 0, z: 100 }],
  ['Windreach Vale', { x: 75, z: 94 }],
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
  // Cache projected marker positions per canvas. Route changes always redraw.
  const frames = new WeakMap<HTMLCanvasElement, number[]>()
  const signs = [
    'M-11 9V-6H-6V0H-4V-10L0 -16 4 -10V0H6V-6H11V9H3V3H-3V9Z',
    'M-12 4V-6L-7 -12H7L12 -6V4L7 6V12H-7V6Z',
  ].map((s) => new Path2D(s))
  function draw(
    canvas: HTMLCanvasElement,
    p: Hero,
    state: Snapshot,
    yaw: number,
    full: boolean,
    route?: Point[],
  ) {
    const story = p.journal?.accepted ? stories[p.journal.stage] : undefined
    const goal =
      route?.at(-1) ??
      (story ? (p.journal!.count >= story.total ? town[0] : story.objectiveTarget) : goalFor(p))
    let frame = frames.get(canvas)
    if (!frame) {
      frame = []
      frames.set(canvas, frame)
    }
    let i = 0,
      changed = false
    function stamp(n: number) {
      if (frame![i] !== n) {
        frame![i] = n
        changed = true
      }
      i++
    }
    stamp(Math.round(p.x * 4))
    stamp(Math.round(p.z * 4))
    stamp(Math.round(yaw * 200))
    if (full) stamp(Number(canvas.dataset.selected))
    stamp(goal?.x ?? Infinity)
    stamp(goal?.z ?? Infinity)
    const groups = [state.heroes, state.foes, state.nodes]
    for (const group of groups) {
      stamp(group.length)
      for (const a of group) {
        stamp(Math.round(a.x * 4))
        stamp(Math.round(a.z * 4))
        stamp('wait' in a && a.wait ? 1 : 0)
      }
    }
    for (const a of route ?? []) {
      stamp(a.x)
      stamp(a.z)
    }
    if (!changed && frame.length === i) return
    frame.length = i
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
      if (!full && (at.x === 0 || name === 'Cloudbreak Peaks' || name === 'Windreach Vale')) continue
      c.save()
      c.translate(X(at.x), Z(at.z))
      if (full && markerLocations[Number(canvas.dataset.selected)]?.[1] === at) {
        c.beginPath()
        c.arc(0, 0, 25, 0, Math.PI * 2)
        c.fillStyle = '#12203599'
        c.fill()
        c.save()
        c.strokeStyle = '#ffdd72'
        c.stroke()
        c.restore()
      }
      const boss = at === nest
      c.fillStyle = boss ? '#ff835a' : '#ffedc5'
      const path = signs[Number(boss)]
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
        const y =
          at === meadow
            ? 68
            : at === ironwood
              ? -62
              : name === 'Sanctuary Haven'
                ? -31
                : at === gate
                  ? 51
                  : 28
        c.strokeText(name, 0, y)
        c.fillText(name, 0, y)
      }
      c.restore()
    }
    for (const group of groups)
      for (const a of group) {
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
    const label = zone(p.x, p.z)
    if (canvas.getAttribute('aria-label') !== label) canvas.setAttribute('aria-label', label)
  }
  return draw
}

const fieldNotes: Record<string, [string, string, number[], string]> = {
  'Cloudbreak Peaks': ['1+', 'Windswept foothills', [], 'No recorded drops'],
  'Azure Run': ['1+', 'River crossing', [], 'No recorded drops'],
  'Windreach Vale': ['1+', 'Open woodland', [], 'No recorded drops'],
  'Sunspire Keep': ['1+', 'Fortified heights', [], 'No recorded drops'],
  Amberwood: ['1+', 'Amber forest', [], 'No recorded drops'],
  'East Gate': ['1+', 'Haven road', [], 'No recorded drops'],
  Frostwatch: ['1+', 'Snowy lookout', [], 'No recorded drops'],
  'Starfall Ruins': ['1+', 'Ancient stones', [], 'No recorded drops'],
  'Sanctuary Haven': [
    '1+',
    'Sheltered plaza',
    [],
    'Quartermaster · Astral Mount Orb, crystals, iron, potions',
  ],
  'Verdant Meadow': [
    '1–3',
    'Sunlit grasslands',
    [1, 2, 3],
    'Gather crystals · Bridle straps, Novice Seals, Mossback Horn-Scarab',
  ],
  'Ironwood Plains': [
    '4–9',
    'Windblown frontier',
    [4, 5, 6],
    'Gather crystals · Refined Iron, Novice & Royal Seals, Dragon Shards, cores, Frostveil Direwolf, Stormwing Griffin',
  ],
  'Titan’s Sanctum': [
    '7+',
    'Sealed arena',
    [7],
    'Astral Mount Orb, Ancient Dragon Seal, cores, Phoenix & dragons',
  ],
}
export function zoneDetails(i: number) {
  const [name, point] = markerLocations[i],
    r = regions.find((r) => r === point)
  const [range, tag, levels, loot] = fieldNotes[name] ?? [
    r!.range,
    ['Frozen pass', 'Volcanic basin', 'Twilight heights'][i],
    r!.levels,
    'Enhancement Stones, Refined Iron, Starlight Crystals, gear, Astral Mount Orb (elite)' +
      (i ? ', Dragon Shards' : '') +
      (i === 2 ? ', Ancient Dragon Core' : ''),
  ]
  const monsters = levels
    .map(
      (n) =>
        `<p>${species[n]?.name ?? kinds[n]} · Lv ${n} ${species[n]?.elite || n === 7 ? '<b class="elite">' + (n === 7 ? 'Boss' : 'Elite') + '</b>' : ''}</p>`,
    )
    .join('')
  const npcs =
    name === 'Sanctuary Haven'
      ? town
          .map((n, j) => '<p>' + n.name + ' · ' + ['Quest', 'Merchant', 'Mounts', 'Forge'][j] + '</p>')
          .join('') + patrolNames.map((n) => '<p>' + n + ' · Patrol</p>').join('')
      : 'None'
  const goal =
    point === nest
      ? { x: arch.x + 4, z: 0 }
      : name === 'Sanctuary Haven'
        ? arrival
        : point === keep
          ? { x: 34, z: -63 }
          : point === grove
            ? { x: -66, z: -47 }
            : point === spire
              ? { x: -22, z: -132 }
              : point
  return {
    name,
    goal,
    html: `<h3 class="here">${name}</h3><strong>Lv ${range}</strong> · ${tag}
 <h4>NPCs</h4>${npcs}<h4>Monsters</h4>${monsters || 'None'}<h4>Resources & drops</h4><p>${loot}</p>`,
  }
}
export function atlasPanel(host: HTMLElement, h: Hero) {
  host.innerHTML = `<canvas id="atlas" width="760" height="760"></canvas><aside class="atlasKey"><select aria-label="Select zone">${markerLocations.map(([name], i) => '<option value="' + i + '">' + name + '</option>').join('')}</select><section id="zoneNotes"></section><button class="primary" data-travel>Auto-Travel to Zone</button></aside>`
  const canvas = host.querySelector('canvas')!,
    select = host.querySelector('select')!
  const show = (i: number) => {
    select.selectedIndex = i
    canvas.dataset.selected = String(i)
    const notes = host.querySelector<HTMLElement>('#zoneNotes')!
    notes.innerHTML = zoneDetails(i).html
    notes.scrollTop = 0
    host.querySelector<HTMLElement>('[data-travel]')!.dataset.travel = String(i)
  }
  function nearest(p: Point) {
    const close = markerLocations.findIndex(([, at]) => distance(p, at) < 16)
    if (close >= 0) return close
    const name = zone(p.x, p.z).replace(/^The /, '')
    return markerLocations.findIndex(([n]) => n === name)
  }
  select.onchange = () => show(select.selectedIndex)
  canvas.onclick = (e) =>
    show(
      nearest({
        x: (e.offsetX / canvas.clientWidth - 0.5) * 650,
        z: (e.offsetY / canvas.clientHeight - 0.5) * 650,
      }),
    )
  show(nearest(h))
}
