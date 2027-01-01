import { gates, levels, type Gateway } from '../world/gates.ts'
import { patrolNames } from '../entities.ts'
import { piers, hearth } from '../lifeSkills.ts'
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
// Offsets in the 760 px atlas. Keep the short Haven spokes free of text.
const captions: Record<string, [number, number]> = {
  Amberwood: [-39, 29],
  'Sunspire Keep': [0, -25],
  'Sanctuary Haven': [17, -51],
  'Verdant Meadow': [-26, 64],
  'Ironwood Plains': [0, -58],
  'Titan’s Sanctum': [-31, 40],
  'East Gate': [42, 33],
  'Windreach Vale': [31, 37],
  'Azure Run': [-26, 35],
}
type Pin = Point & { gate: Gateway }
import { attuned, stones, denied, type Stone } from '../waystones.ts'
const diamonds = new WeakMap<HTMLCanvasElement, (Point & { stone: Stone })[]>()
const pins = new WeakMap<HTMLCanvasElement, Pin[]>()
// Keep the player, objective and gates distinct on a densely populated road.
// A displaced marker retains a leader to its exact world coordinate.
function gatePins(
  size: number,
  X: (x: number) => number,
  Z: (z: number) => number,
  p: Point,
  goal: Point | undefined,
  full: boolean,
) {
  const placed: Pin[] = []
  const labels: { x: number; z: number; w: number }[] = []
  const blocked = [{ x: X(p.x), z: Z(p.z), r: full ? 16 : 20 }]
  if (goal) blocked.push({ x: X(goal.x), z: Z(goal.z), r: 18 })
  for (const [name, at] of markerLocations) {
    if (!full && (at.x === 0 || name === 'Cloudbreak Peaks' || name === 'Windreach Vale')) continue
    blocked.push({ x: X(at.x), z: Z(at.z), r: 13 })
    if (full) {
      const [dx, dy] = captions[name] ?? [0, 28]
      labels.push({ x: X(at.x) + dx, z: Z(at.z) + dy - 5, w: name.length * 4.8 })
    }
  }
  for (const gate of gates) {
    const x = X(gate.x),
      z = Z(gate.z)
    if (!full && Math.hypot(x - size / 2, z - size / 2) > size * 0.45) continue
    for (let i = 0; i < 49; i++) {
      const r = i ? 12 + Math.floor((i - 1) / 12) * 11 : 0,
        angle = (-i * Math.PI) / 6
      const q = { x: x + r * Math.cos(angle), z: z + r * Math.sin(angle), gate }
      if (!full && Math.hypot(q.x - size / 2, q.z - size / 2) > size * 0.45) continue
      if (labels.some((l) => Math.abs(l.x - q.x) < l.w + 12 && Math.abs(l.z - q.z) < 21)) continue
      if (blocked.some((b) => distance(b, q) < b.r + 12)) continue
      blocked.push({ ...q, r: 12 })
      placed.push(q)
      break
    }
  }
  return placed
}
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
  g.lineTo(34, -68)
  g.lineTo(34, -89)
  g.moveTo(0, -35)
  g.lineTo(0, 35)
  g.stroke()
  g.strokeStyle = '#feefb5'
  g.lineWidth = 3
  g.strokeRect(-BOUND, -BOUND, BOUND * 2, BOUND * 2)
  // Cache projected marker positions per canvas. Route changes always redraw.
  const frames = new WeakMap<HTMLCanvasElement, number[]>()
  const fish = new Path2D('M-6 0Q2-11 11 0Q2 11-6 0L-11 5V-5Z')
  const flame = new Path2D('M-6-4Q-6 0-3 0Q1-5-1-10Q11 0 5 6Q1 10-5 6Q-9 3-6-4')
  const signs = [
    'M-11 9V-6H-6V0H-4V-10L0 -16 4 -10V0H6V-6H11V9H3V3H-3V9Z',
    'M-12 4V-6L-7 -12H7L12 -6V4L7 6V12H-7V6Z',
  ].map((s) => new Path2D(s))
  const archway = new Path2D('M-10 9V-7H-7V-5H-5V-8L0 -11 5 -8V-5H7V-7H10V9H5V2Q5 -5 0 -5Q-5 -5 -5 2V9Z')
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
      (story
        ? !story.target && p.journal!.count >= story.total
          ? town[0]
          : story.objectiveTarget
        : goalFor(p))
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
    stamp(p.growth.unlockedWaystones?.length ?? 0)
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
    const markers = gatePins(size, X, Z, p, goal, full)
    pins.set(canvas, markers)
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
          c.strokeText(line, 0, 28 + i * 16)
          c.fillText(line, 0, 28 + i * 16)
        }
      } else if (full) {
        c.textAlign = 'center'
        c.font = 'bold 16px Inter, sans-serif'
        const [x, y] = captions[name] ?? [0, 28]
        c.strokeText(name, x, y)
        c.fillText(name, x, y)
      }
      c.restore()
    }
    for (const group of groups)
      for (const a of group) {
        if (markers.some((m) => Math.hypot(X(a.x) - m.x, Z(a.z) - m.z) < 20)) continue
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
        c.font = 'bold 19px Inter'
        c.fillStyle = '#ffdd76'
        c.fillText(
          i === 3 ? '⚒' : i === 2 ? '♞' : i ? '$' : '!',
          X(n.x) + [-24, 11, 9, -25][i],
          Z(n.z) + [-8, -9, 16, 21][i],
        )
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
    for (const m of markers) {
      c.save()
      c.beginPath()
      c.moveTo(X(m.gate.x), Z(m.gate.z))
      c.lineTo(m.x, m.z)
      c.strokeStyle = '#ffe299'
      c.lineWidth = 2
      c.stroke()
      c.translate(m.x, m.z)
      c.lineJoin = 'round'
      c.lineWidth = 5
      c.strokeStyle = '#241812'
      c.fillStyle = '#241812'
      c.fillRect(-9, -6, 18, 15)
      c.stroke(archway)
      c.fillStyle = '#ffd360'
      c.fill(archway)
      c.fillStyle = '#fff8d5'
      c.fillRect(-2, -9, 4, 4)
      c.restore()
    }
    const marks: (Point & { stone: Stone })[] = []
    for (const stone of stones) {
      const x = X(stone.x),
        z = Z(stone.z)
      if (x < 0 || x > size || z < 0 || z > size) continue
      const busy = (a: number, b: number) =>
        (full &&
          markerLocations.some(([name, at]) => {
            const [dx, dy] = captions[name] ?? [0, 28]
            return (
              Math.hypot(a - X(at.x), b - Z(at.z)) < 30 ||
              (Math.abs(a - X(at.x) - dx) < name.length * 4.8 + 13 && Math.abs(b - Z(at.z) - dy + 5) < 25)
            )
          })) ||
        Math.hypot(a - X(p.x), b - Z(p.z)) < 32 ||
        markers.some((m) => Math.hypot(a - m.x, b - m.z) < 29) ||
        marks.some((m) => Math.hypot(a - m.x, b - m.z) < 29)
      let a = x,
        b = z
      for (let j = 0; j < 112 && busy(a, b); j++) {
        const r = 30 + Math.floor(j / 8) * 14
        a = x + r * Math.cos((j * Math.PI) / 4)
        b = z + r * Math.sin((j * Math.PI) / 4)
      }
      marks.push({ x: a, z: b, stone })
      const lit = attuned(p, stone)
      c.save()
      c.beginPath()
      c.moveTo(x, z)
      c.lineTo(a, b)
      c.strokeStyle = '#e2cd93'
      c.lineWidth = 1.5
      c.stroke()
      c.translate(a, b)
      c.beginPath()
      c.moveTo(0, -15)
      c.lineTo(11, 0)
      c.lineTo(0, 15)
      c.lineTo(-11, 0)
      c.closePath()
      c.fillStyle = lit ? '#ffcc51' : '#728298'
      c.strokeStyle = '#151420'
      c.lineWidth = 5
      c.stroke()
      c.fill()
      c.scale(0.45, 0.62)
      c.fillStyle = lit ? '#fffde9' : '#253040'
      c.fill()
      c.restore()
    }
    diamonds.set(canvas, marks)
    // Place only life-skill badges in the gaps between existing map symbols.
    const occupied: Point[] = [...markers, ...marks, { x: X(p.x), z: Z(p.z) }]
    if (goal) occupied.push({ x: X(goal.x), z: Z(goal.z) })
    for (const site of [...piers, hearth]) {
      const x = X(site.x),
        z = Z(site.z)
      if (!full && Math.hypot(x - size / 2, z - size / 2) > size * 0.46) continue
      let dx = 0,
        dz = 0
      for (let j = 0; j < 85; j++) {
        const r = j ? 20 + Math.floor((j - 1) / 12) * 10 : 0
        dx = r * Math.cos((j * Math.PI) / 6)
        dz = r * Math.sin((j * Math.PI) / 6)
        const u = x + dx,
          v = z + dz
        if (!full && Math.hypot(u - size / 2, v - size / 2) > size * 0.44) continue
        if (occupied.some((m) => Math.hypot(m.x - u, m.z - v) < 31)) continue
        if (
          markerLocations.some(([name, at]) => {
            const [ox, oz] = captions[name] ?? [0, 28]
            return (
              Math.hypot(X(at.x) - u, Z(at.z) - v) < 29 ||
              (full &&
                Math.abs(u - X(at.x) - ox) < name.length * 4.8 + 13 &&
                Math.abs(v - Z(at.z) - oz + 5) < 24)
            )
          })
        )
          continue
        break
      }
      occupied.push({ x: x + dx, z: z + dz })
      c.save()
      c.translate(x, z)
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(dx, dz)
      c.lineWidth = 2
      c.strokeStyle = '#f4d192'
      c.stroke()
      c.translate(dx, dz)
      c.beginPath()
      c.arc(0, 0, 13, 0, Math.PI * 2)
      c.fillStyle = '#102130'
      c.fill()
      c.stroke()
      c.fillStyle = site === hearth ? '#ffac46' : '#77f5e8'
      c.fill(site === hearth ? flame : fish)
      if (site !== hearth) {
        c.fillStyle = '#102130'
        c.fillRect(5, -2, 2.5, 2.5)
      }
      c.restore()
    }
    if (full && import.meta.env.VITE_PLAYTEST === 'true')
      canvas.dataset.stones = JSON.stringify(marks.map((m) => [m.stone.id, m.x, m.z]))
    c.translate(X(p.x), Z(p.z))
    if (full) c.scale(0.75, 0.75)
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
  'Windreach Vale': [
    '1+',
    'Open woodland',
    [],
    'Fishing on the eastern shore of Azure Run, north of Haven',
  ],
  'Sunspire Keep': ['1+', 'Fortified heights', [], 'No recorded drops'],
  Amberwood: ['1+', 'Amber forest', [], 'No recorded drops'],
  'East Gate': ['1+', 'Haven road', [], 'No recorded drops'],
  Frostwatch: ['1+', 'Snowy lookout', [], 'No recorded drops'],
  'Starfall Ruins': ['1+', 'Ancient stones', [], 'No recorded drops'],
  'Sanctuary Haven': [
    '1+',
    'Sheltered plaza',
    [],
    'Fishing at Haven Lily Pool · Cook fish at the Sanctuary Hearth in the southwest plaza. Quartermaster · Astral Mount Orb, crystals, iron, potions',
  ],
  'Verdant Meadow': [
    '1–3',
    'Sunlit grasslands',
    [1, 2, 3],
    'Fishing at Meadow Spring · Iron Ore Veins · Gather crystals · Bridle straps, Novice Seals, Mossback Horn-Scarab',
  ],
  'Ironwood Plains': [
    '4–9',
    'Windblown frontier',
    [4, 5, 6],
    'Iron Ore Veins · Gather crystals · Refined Iron, Novice & Royal Seals, Dragon Shards, cores, Frostveil Direwolf, Stormwing Griffin',
  ],
  'Titan’s Sanctum': [
    '7+',
    'Sealed arena',
    [7],
    'Astral Mount Orb, Ancient Dragon Seal, cores, Phoenix & dragons',
  ],
}
export function zoneDetails(i: number, gateLabel = false) {
  const [name, point] = markerLocations[i],
    r = regions.find((r) => r === point)
  const [range, tag, levels, loot] = fieldNotes[name] ?? [
    r!.range,
    ['Frozen pass', 'Volcanic basin', 'Twilight heights'][i],
    r!.levels,
    (i ? 'Obsidian Starlight Veins · Gold Ore · ' : 'Fishing at Frostveil Tarn · Glacier Quartz Veins · ') +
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
          ? { x: 34, z: -80 }
          : point === grove
            ? { x: -66, z: -47 }
            : point === spire
              ? { x: -22, z: -132 }
              : point
  const heading = gateLabel
    ? `<h3 class="here">${name} Gate <span class="gateLevel">· Lv ${range}</span></h3>`
    : `<h3 class="here">${name}</h3><strong>Lv ${range}</strong> · `
  return {
    name,
    goal,
    html: `${heading}${tag}
 <h4>NPCs</h4>${npcs}<h4>Monsters</h4>${monsters || 'None'}<h4>Resources & drops</h4><p>${loot}</p>`,
  }
}
export function atlasPanel(host: HTMLElement, h: Hero, initial?: Stone) {
  host.innerHTML = `<canvas id="atlas" width="760" height="760"></canvas><aside class="atlasKey"><select aria-label="Select zone">${markerLocations.map(([name], i) => '<option value="' + i + '">' + name + '</option>').join('')}</select><section id="zoneNotes"></section><button class="primary" data-travel>Auto-Travel to Zone</button></aside>`
  const canvas = host.querySelector('canvas')!,
    select = host.querySelector('select')!
  const options = document.createElement('optgroup')
  options.label = 'Waystones'
  for (const stone of stones) options.append(new Option('◆ ' + stone.name, stone.id))
  select.append(options)
  const action = host.querySelector<HTMLButtonElement>('[data-travel]')!
  const show = (i: number) => {
    delete action.dataset.waystone
    action.disabled = false
    action.textContent = 'Auto-Travel to Zone'
    select.selectedIndex = i
    canvas.dataset.selected = String(i)
    const notes = host.querySelector<HTMLElement>('#zoneNotes')!
    notes.innerHTML = zoneDetails(i).html
    notes.scrollTop = 0
    action.dataset.travel = String(i)
  }
  function nearest(p: Point) {
    const close = markerLocations.findIndex(([, at]) => distance(p, at) < 16)
    if (close >= 0) return close
    const name = zone(p.x, p.z).replace(/^The /, '')
    return markerLocations.findIndex(([n]) => n === name)
  }
  const label = host.querySelector<HTMLElement>('#zoneNotes')!
  function hit(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect()
    const pos = {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      z: ((e.clientY - rect.top) * canvas.height) / rect.height,
    }
    const gate = pins
      .get(canvas)
      ?.filter((m) => distance(pos, m) < Math.max(14, (12 * canvas.width) / rect.width))
      .sort((a, b) => distance(pos, a) - distance(pos, b))[0]?.gate
    // Preserve taps on nearby landmarks even with a larger touch hit area.
    if (gate) {
      const marker = pins.get(canvas)!.find((m) => m.gate === gate)!
      if (
        markerLocations.some(
          ([, at]) =>
            Math.hypot(
              pos.x - canvas.width * (0.5 + at.x / 650),
              pos.z - canvas.height * (0.5 + at.z / 650),
            ) < distance(pos, marker),
        )
      )
        return { gate: undefined, pos }
    }
    return { gate, pos }
  }
  let selectedGate: Gateway | undefined
  function describe(g?: Gateway) {
    const title = label.querySelector('h3')!
    const text = g ? g.to + ' Gate · Lv ' + levels[g.to] : markerLocations[select.selectedIndex][0]
    if (title.textContent !== text) {
      const index = g ? markerLocations.findIndex(([name]) => name === g.to) : select.selectedIndex
      label.innerHTML = zoneDetails(index, !!g).html
      label.scrollTop = 0
    }
  }
  function openStone(s: Stone) {
    select.value = s.id
    canvas.dataset.selected = String(
      markerLocations.findIndex(([name]) => name === s.name.replace(/^The /, '')),
    )
    action.removeAttribute('data-travel')
    action.dataset.waystone = s.id
    const known = attuned(h, s)
    label.innerHTML = `<article class="stoneCard ${known ? '' : 'dormant'}"><svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="24" cy="24" r="18" stroke="#c29752" stroke-dasharray="2 4"/><path d="M24 3 35 21 24 42 13 21Z" fill="currentColor" fill-opacity=".25"/><path d="M24 3 21 21 24 42 35 21Z" fill="currentColor" fill-opacity=".65"/><path d="M13 21H35M24 3 21 21 24 42" stroke="#fff5dd"/></svg><h3>${s.name}</h3><p>Waystone · Lv ${s.level}</p><p>${known ? 'Attuned · ' + (s.fee ? s.fee + ' Gold' : 'Free') : 'Undiscovered — Visit this zone to attune'}</p></article>`
    label.scrollTop = 0
    updateStone(host, h, false)
  }
  canvas.onpointermove = (e) => {
    if (!action.dataset.waystone) describe(hit(e).gate ?? selectedGate)
  }
  canvas.onpointerleave = () => {
    if (!action.dataset.waystone) describe(selectedGate)
  }
  select.onchange = () => {
    selectedGate = undefined
    const destination = stones.find((s) => s.id === select.value)
    if (destination) return openStone(destination)
    show(select.selectedIndex)
  }
  canvas.onclick = (e) => {
    const { gate, pos } = hit(e)
    const mark = diamonds
      .get(canvas)
      ?.filter((m) => distance(m, pos) < Math.max(16, (10 * canvas.width) / canvas.clientWidth))
      .sort((a, b) => distance(a, pos) - distance(b, pos))[0]
    if (
      mark &&
      !markerLocations.some(
        ([, v]) =>
          Math.hypot(pos.x - 380 - (v.x * 760) / 650, pos.z - 380 - (v.z * 760) / 650) <
          distance(pos, mark),
      ) &&
      (!gate ||
        distance(mark, pos) <
          distance(
            pins.get(canvas)!.find((m) => m.gate === gate)!,
            pos,
          ))
    )
      return openStone(mark.stone)
    selectedGate = gate
    show(
      gate
        ? markerLocations.findIndex(([name]) => name === gate.to)
        : nearest({
            x: (pos.x / canvas.width - 0.5) * 650,
            z: (pos.z / canvas.height - 0.5) * 650,
          }),
    )
    describe(gate)
  }
  if (initial) openStone(initial)
  else show(nearest(h))
}
export function updateStone(host: HTMLElement, h: Hero, duel: boolean) {
  const b = host.querySelector<HTMLButtonElement>('[data-waystone]')
  if (!b) return
  const s = stones.find((v) => v.id === b.dataset.waystone)!
  const why = denied(h, s, duel)
  if (b.disabled !== !!why) b.disabled = !!why
  if (b.textContent !== (why || 'Fast Travel')) b.textContent = why || 'Fast Travel'
}
