import { getDesiredCombatRange, isRanged } from './classes.ts'
import { rideChoice, lesson, trail, skyRings } from './mounts.ts'
import { patrolComplete, matchesQuest, quests, type Hero, type Motion, type Foe } from './game.ts'
import {
  arch,
  town,
  nest,
  arenaRadius,
  distance,
  floorAt,
  clamp,
  meadow,
  ironwood,
  type Point,
} from './world/land.ts'
import type { Assist } from './assist.ts'

export const staging = { x: arch.x + 4, z: arch.z }
const eastApproach = { x: 16, z: 0 }
const road = [
  staging,
  { x: -15, z: 0 },
  eastApproach,
  { x: 22, z: 0 },
  { x: 29, z: 0 },
  meadow,
  { x: 106, z: 0 },
  ironwood,
]
const heading = (a: Point, b: Point) => Math.atan2(b.x - a.x, a.z - b.z)
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
type Mode = 'travel' | 'trail' | 'npc' | 'boss' | 'hunt' | 'scout'
type Hooks = {
  mount: () => void
  select: (id: string) => void
  interact: (index: number) => void
  announce: (message: string) => void
}

// The main road is a chain. Enter and leave on the nearest side of the two flat fields.
export function route(p: Point, goal: Point): Point[] {
  if (p.x >= 192 && goal.x < 192 && Math.abs(p.z) > 5) {
    const bend = { x: 238, z: 0 }
    return [{ x: 238, z: p.z }, bend, ...route(bend, goal)]
  }
  if (goal.x >= 192 && Math.abs(goal.z) > 5 && p.x < 192) {
    const bend = { x: 238, z: 0 }
    return [...route(p, bend), bend, { x: 238, z: goal.z }]
  }
  if (goal.x >= 192 && p.x >= 192 && Math.abs(goal.z - p.z) > 35)
    return [
      { x: 238, z: p.z },
      { x: 238, z: goal.z },
    ]
  const sign = Math.sign(goal.x - p.x)
  const nodes = road.filter((n) => (n.x - p.x) * sign > 2 && (goal.x - n.x) * sign > 2)
  if (sign < 0) nodes.reverse()
  // Side approaches (especially the Quartermaster) must align before crossing the posts.
  if (goal.x >= 49 && p.x >= 14 && p.x < 21 && Math.abs(p.z) > 1.25) nodes.unshift(eastApproach)
  if (distance(p, goal) < 35 && p.x > 27 && goal.x > 27) return []
  // Route crossing segments around the fountain, including north-south arrivals.
  const result: Point[] = []
  let from = p
  for (const to of [...nodes, goal]) {
    const dx = to.x - from.x,
      dz = to.z - from.z,
      len = Math.hypot(dx, dz)
    const u = -(from.x * dx + from.z * dz) / (len * len)
    const side = (from.z * dx - from.x * dz) / len
    if (u > 0 && u < 1 && Math.abs(side) < 5 && len > 5) {
      const k = (side < 0 ? -7 : 7) / len
      result.push({ x: -dz * k, z: dx * k })
    }
    if (to !== goal) result.push(to)
    from = to
  }
  return result
}
export class QuestNavigator {
  travelingZone = false
  mode?: Mode
  destination?: Point
  nodes: Point[] = []
  label = ''
  report = -1
  reportNpc = 0
  private bridle = false
  private quest = -1
  private progress = 0
  private npc = 0
  private loot = 0
  private wait = 0
  private stalled = 0
  private last?: Point
  private airborne = false
  private detour = false
  private target = ''
  private auto: Assist
  private hooks: Hooks
  constructor(auto: Assist, hooks: Hooks) {
    this.auto = auto
    this.hooks = hooks
  }
  get active() {
    return !!this.mode
  }
  start(p: Hero, choice: 'default' | 'shop' | 'objective' | 'stable' | 'bridle' = 'default') {
    this.cancel(p)
    if (patrolComplete(p) && (choice === 'default' || choice === 'objective')) return
    if (this.auto.enabled) this.auto.toggle(p)
    this.hooks.select('')
    const training = lesson(p)
    if (training === 'stable' || training === 'pilot') choice = 'stable'
    if (training === 'straps') choice = 'bridle'
    const returnTrip = choice === 'default' && this.report === p.quest
    this.report = -1
    this.quest = p.quest
    this.progress = p.progress
    this.bridle = choice === 'bridle' && p.bridle === 1
    this.mode = this.bridle
      ? 'hunt'
      : choice === 'stable' || returnTrip || !p.quest || (p.quest === 5 && choice === 'shop')
        ? 'npc'
        : p.quest === 6
          ? 'boss'
          : p.quest === 4
            ? 'scout'
            : 'hunt'
    this.npc = choice === 'stable' ? 2 : returnTrip ? this.reportNpc : p.quest === 5 ? 1 : p.progress
    if (!p.growth.legacy && !this.bridle && choice !== 'stable' && (p.quest === 2 || !p.quest)) {
      this.mode = 'npc'
      this.npc = p.quest === 2 ? 3 : 0
    }
    const npc = town[this.npc]
    this.destination =
      this.mode === 'npc'
        ? [
            { x: 0, z: 2.95 },
            { x: -2.95, z: 0 },
            { x: 0, z: -2.95 },
            { x: 2.95, z: 0 },
          ].map((v) => ({ x: npc.x + v.x, z: npc.z + v.z }))[this.npc]
        : this.mode === 'boss'
          ? staging
          : this.bridle
            ? meadow
            : quests[p.quest].goal
    this.label =
      this.mode === 'npc'
        ? npc.name
        : this.mode === 'boss'
          ? 'Sanctum entrance'
          : this.mode === 'scout'
            ? 'Scout the arch'
            : this.bridle || p.quest < 3
              ? 'Verdant Meadow'
              : 'Ironwood Plains'
    if (training === 'level' || training === 'titanLevel') {
      this.mode = 'hunt'
      this.label = 'Ironwood Plains'
      this.destination = ironwood
    }
    if (training === 'ride' && choice !== 'stable') {
      this.mode = 'trail'
      this.label = 'Ground Trail'
      this.destination = trail[p.trail ?? 0]
    }
    if (training === 'fly' && this.mode === 'scout') this.destination = skyRings[p.sky ?? 0]
    this.nodes = this.mode === 'scout' ? [] : route(p, this.destination)
    // From behind the Sanctum, travel around the perimeter on Skywing.
    this.detour = this.mode === 'boss' && p.x < staging.x
    if (this.detour) {
      this.nodes = []
      const side = p.z < 0 ? -1 : 1
      if (p.x < nest.x + arenaRadius && distance(p, nest) > arenaRadius) {
        const angle = Math.atan2(Math.abs(p.z), p.x - nest.x)
        for (let a = angle; a > 0.15; a -= 0.45)
          this.nodes.push({ x: nest.x + 58 * Math.cos(a), z: side * 58 * Math.sin(a) })
      }
      this.nodes.push({ x: staging.x + 12, z: 0 })
    }
    this.loot = this.wait = this.stalled = 0
    this.last = undefined
    this.airborne =
      this.detour || this.mode === 'scout' || Math.abs(p.z) > 42 || p.x < arch.x - 2 || p.x > 194
  }
  travel(p: Hero, goal: Point, label: string, zone = false) {
    this.cancel(p)
    if (this.auto.enabled) this.auto.toggle(p)
    this.hooks.select('')
    this.travelingZone = zone
    this.mode = 'travel'
    this.label = label
    this.destination = goal
    this.nodes = route(p, goal)
    this.airborne = this.detour = this.bridle = false
    this.last = undefined
    this.wait = this.stalled = 0
  }
  cancel(p: Hero) {
    if (!this.mode) return
    if (this.auto.enabled) this.auto.toggle(p)
    this.hooks.select('')
    this.target = ''
    this.auto.guidedWait = false
    this.travelingZone = false
    this.mode = undefined
    this.destination = undefined
    this.nodes = []
  }
  tick(dt: number, p: Hero, foes: Foe[], m: Motion) {
    const mode = this.mode
    if (!mode) return
    if (m.x || m.z || (m.lift && mode !== 'hunt')) return this.cancel(p)
    if (p.validatingQuest || p.downed) return
    if (mode === 'hunt' && !this.bridle && patrolComplete(p)) {
      this.report = -1
      this.hooks.announce('Frontier Patrol completed · Visit Elder Kael to repeat')
      this.cancel(p)
      return
    }
    if (
      mode !== 'travel' &&
      ((this.bridle && (p.bridle !== 1 || p.straps === 3)) ||
        p.quest !== this.quest ||
        (mode === 'hunt' &&
          !this.bridle &&
          ((p.quest === 4 && lesson(p) !== 'level') || (p.quest === 6 && lesson(p) !== 'titanLevel'))) ||
        (!p.quest && this.progress !== p.progress))
    ) {
      if (
        mode === 'hunt' &&
        !this.bridle &&
        p.quest !== 6 &&
        !lesson(p) &&
        (p.growth.legacy || p.quest !== 2)
      ) {
        this.report = p.quest
        this.reportNpc = 0
      }
      if (mode === 'hunt' && !p.growth.legacy)
        this.hooks.announce('Objective Complete! Click Quest Tracker to continue')
      this.cancel(p)
      return
    }
    this.progress = p.progress
    this.wait -= dt
    const mount = () => {
      if (!p.cds[6] && this.wait <= 0) {
        this.wait = 0.65
        this.hooks.mount()
      }
    }
    if (mode === 'trail') {
      if (lesson(p) !== 'ride') return this.cancel(p)
      if (p.riding < 0) {
        mount()
        return
      }
      const target = trail[p.trail ?? 0]
      if (this.destination !== target) {
        this.destination = target
        this.nodes = route(p, target)
      }
    }
    if (mode === 'scout' && lesson(p) === 'fly') {
      this.destination = skyRings[p.sky ?? 0]
      this.label = 'Ring ' + ((p.sky ?? 0) + 1) + '/' + skyRings.length
    }
    if (mode === 'hunt') {
      if (this.target && foes.some((f) => f.id === this.target && !f.hp)) {
        this.target = ''
        this.hooks.select('')
        this.auto.target = ''
        this.auto.guidedWait = true
        this.auto.status = 'Collecting loot'
        this.loot = this.auto.settings.loot ? 0.4 : 0
      }
      if ((this.loot -= dt) > 0) return
      let nearest: Foe | undefined
      for (const f of foes) {
        if (
          !f.hp ||
          f.evading ||
          f.boss ||
          (this.bridle ? f.level > 3 : !matchesQuest([4, 6].includes(p.quest) ? 3 : p.quest, f))
        )
          continue
        if (f.id === this.target) {
          nearest = f
          break
        }
        if (!nearest || distance(p, f) < distance(p, nearest)) nearest = f
      }
      if (nearest) {
        if (this.target !== nearest.id) {
          this.target = nearest.id
          this.nodes = route(p, nearest)
        }
        this.destination = nearest
        this.label = nearest.kind
        if (this.auto.enabled) {
          this.auto.target = this.target
          this.auto.guidedWait =
            !this.auto.settings.move && distance(p, nearest) > getDesiredCombatRange(p.role)
          if (!this.auto.guidedWait) return
          this.auto.status = 'Approaching ' + nearest.kind
        }
      } else {
        this.target = ''
        const center = this.bridle ? meadow : [4, 6].includes(p.quest) ? ironwood : quests[p.quest].goal
        if (this.destination !== center) this.nodes = route(p, center)
        this.destination = center
        this.label = 'Waiting for targets'
        this.auto.target = ''
        this.auto.guidedWait = true
        this.auto.status = this.label
      }
    }
    const goal = this.destination!
    if (this.detour) {
      while (this.nodes.length && distance(p, this.nodes[0]) < 5) this.nodes.shift()
      if (!this.nodes.length) this.detour = false
    }
    const d = distance(p, goal)
    if (
      p.riding < 0 &&
      p.level >= 3 &&
      p.mounts.includes(rideChoice(p)) &&
      d > 42 &&
      mode !== 'scout' &&
      mode !== 'trail' &&
      !this.detour &&
      !this.auto.enabled
    ) {
      mount()
    }
    if (mode === 'travel' && d < 2.6 && !p.flying && p.riding < 0) {
      this.hooks.announce('Arrived · ' + this.label)
      return this.cancel(p)
    }
    m.pitch = 0
    if (mode !== 'trail' && p.riding >= 0 && !p.flying && (mode === 'scout' || d < 10)) {
      mount()
      return
    }
    if (mode === 'scout') {
      if (!p.flying) {
        mount()
        return
      }
      const altitude = Math.max(floorAt(p.x, p.z) + 18, p.growth.legacy ? 64 : skyRings[p.sky ?? 0].y)
      m.lift = clamp((altitude - p.y) * 0.4, -1, 1)
      if (p.y < altitude - 0.25) {
        m.face = heading(p, goal)
        return
      }
    } else {
      if (this.airborne && rideChoice(p) >= 6 && !p.flying && (this.detour || d > 12)) {
        mount()
        return
      }
      if (p.flying && mode !== 'trail') {
        m.lift = clamp((floorAt(p.x, p.z) + (d < 22 ? 2 : 10) - p.y) * 0.26, -1, 1)
        if (d < 12 && !this.detour && (mode !== 'boss' || p.x >= staging.x)) {
          if (p.y - floorAt(p.x, p.z) < 5) {
            this.airborne = false
            mount()
          }
          return
        }
      }
      if (!p.flying && p.y > floorAt(p.x, p.z) + 0.3) return
      if (
        mode === 'hunt' &&
        this.target &&
        d < (!isRanged(p.role) && this.auto.settings.move ? 10 : getDesiredCombatRange(p.role)) &&
        !p.flying
      ) {
        this.nodes = []
        this.hooks.select(this.target)
        if (!this.auto.enabled) this.auto.toggle(p)
        this.auto.guidedWait = false
        this.auto.bridle = this.bridle
        this.auto.target = this.target
        return
      }
    }
    while (this.nodes.length && distance(p, this.nodes[0]) < 2.2) this.nodes.shift()
    if (!this.detour && mode !== 'scout' && d < 0.24) {
      this.nodes = []
      if (mode === 'hunt' || mode === 'trail') return
      const face = heading(p, mode === 'boss' ? nest : town[this.npc])
      m.face = face
      if (p.speed > 0.2 || Math.abs(wrap(face - p.yaw)) > 0.06) return
      this.cancel(p)
      if (mode === 'npc') this.hooks.interact(this.npc)
      else this.hooks.announce('Arrived at Titan’s Sanctum — Prepare potions & engage the Boss when ready!')
      return
    }
    if (p.flying && !this.detour) this.nodes = []
    let next = this.nodes[0] ?? goal
    // Avoid cutting through the arch pillars or town corner posts on diagonal approaches.
    if (!p.flying) {
      for (const x of [-22, 22, arch.x])
        for (const side of [-1, 1]) {
          const post = { x, z: side * (x === arch.x ? 8 : 5) }
          if (
            distance(p, post) < 5 &&
            distance(next, post) > 2 &&
            Math.abs(wrap(heading(p, next) - heading(p, post))) < 0.55
          ) {
            next = { x: p.x, z: post.z - side * 3 }
          }
        }
      const step = heading(p, next)
      if (floorAt(p.x + Math.sin(step) * 1.4, p.z - Math.cos(step) * 1.4) > p.y + 1.26) this.airborne = true
      if (!this.last || distance(this.last, p) > 0.45) {
        this.last = { x: p.x, z: p.z }
        this.stalled = 0
      } else if ((this.stalled += dt) > 1.3 && d > 12) this.airborne = true
    }
    const angle = heading(p, next) - m.yaw
    const speed = clamp((this.detour ? distance(p, next) : d) / (p.flying ? 28 : 3), 0, 1)
    m.x = Math.sin(angle) * speed
    m.z = Math.cos(angle) * speed
    m.fast = d > 10
  }
}
