import type { Hunt } from './questHunt.ts'
import { getDesiredCombatRange } from './classes.ts'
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
  phase?: 'traveling' | 'engaging' | 'hunting' | 'waiting' | 'returning'
  private hunt?: Hunt
  private reset = 0
  private resumeManual = false
  private engaged = false
  private training = false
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
  start(p: Hero, choice: 'default' | 'shop' | 'objective' | 'stable' | 'bridle' | 'slay' = 'default') {
    const manual = this.resumeManual || this.auto.autoBattleSource === 'manual'
    this.cancel(p)
    if (patrolComplete(p) && (choice === 'default' || choice === 'objective')) return
    this.resumeManual = manual
    this.reset = p.resetSeq
    if (this.auto.enabled) this.auto.toggle(p)
    this.hooks.select('')
    const training = lesson(p)
    this.training = training === 'level' || training === 'titanLevel'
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
    if (this.mode === 'boss' && choice === 'slay') {
      this.mode = 'hunt'
      this.destination = nest
      this.label = 'Titan'
    }
    if (training === 'ride' && choice !== 'stable') {
      this.mode = 'trail'
      this.label = 'Ground Trail'
      this.destination = trail[p.trail ?? 0]
    }
    if (this.mode === 'hunt') this.phase = 'traveling'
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
  startHunt(p: Hero, hunt: Hunt) {
    const manual = this.resumeManual || (this.auto.enabled && this.auto.autoBattleSource === 'manual')
    this.travel(p, hunt.goal, hunt.name)
    this.resumeManual = manual
    this.mode = 'hunt'
    this.phase = 'traveling'
    this.hunt = hunt
    this.quest = p.quest
    this.loot = 0
  }
  status(p: Hero) {
    if (this.phase === 'returning') return 'Returning to Turn-In'
    if (this.phase === 'waiting') return 'Waiting for respawn · ' + this.label
    if (this.phase === 'traveling') return 'Traveling to ' + this.label
    if (this.phase === 'engaging') return 'Engaging ' + this.label
    if (!this.hunt && this.training)
      return 'Fighting ' + this.label + ' (Lv ' + p.level + '/' + (this.quest === 4 ? 5 : 7) + ')'
    const count = this.hunt?.count(p) ?? (this.bridle ? (p.straps ?? 0) : p.progress)
    const total = this.hunt?.total ?? (this.bridle ? 3 : quests[this.quest]?.count)
    return 'Fighting ' + this.label + ' (' + Math.max(0, count) + '/' + total + ')'
  }
  travel(p: Hero, goal: Point, label: string, zone = false) {
    this.cancel(p)
    if (this.auto.enabled) this.auto.toggle(p)
    this.hooks.select('')
    this.reset = p.resetSeq
    this.travelingZone = zone
    this.mode = 'travel'
    this.label = label
    this.destination = goal
    this.nodes = route(p, goal)
    this.airborne = this.detour = this.bridle = false
    this.last = undefined
    this.wait = this.stalled = 0
  }
  cancel(p: Hero, completed = false) {
    if (!this.mode) return
    if (this.auto.enabled) this.auto.toggle(p)
    if (completed && this.resumeManual) this.auto.toggle(p)
    this.resumeManual = false
    this.engaged = false
    this.hunt = undefined
    this.phase = undefined
    this.hooks.select('')
    this.target = ''
    this.auto.guidedWait = false
    this.travelingZone = false
    this.mode = undefined
    this.destination = undefined
    this.nodes = []
  }
  checkCompletion(p: Hero) {
    if (!this.mode) return
    if (
      p.downed ||
      p.hp <= 0 ||
      p.room ||
      p.resetSeq !== this.reset ||
      (this.engaged && !this.auto.enabled)
    )
      return this.cancel(p)
    if (!this.hunt) return this.checkCampaign(p, this.mode)
    const hunt = this.hunt,
      count = hunt.count(p)
    if (count === undefined) return this.cancel(p)
    if (count < hunt.total) return
    if (hunt.turnIn) {
      const manual = this.resumeManual
      this.travel(p, { x: town[0].x, z: town[0].z + 2.95 }, 'Elder Kael')
      this.phase = 'returning'
      this.resumeManual = manual
    } else {
      this.cancel(p, true)
      this.hooks.announce(
        hunt.prerequisite ? 'Archon defeated · Finish weekly claims' : 'Quest Complete — Ready to Claim!',
      )
    }
  }
  private checkCampaign(p: Hero, mode: Mode) {
    if (mode === 'hunt' && !this.bridle && patrolComplete(p)) {
      this.report = -1
      this.hooks.announce('Frontier Patrol completed · Visit Elder Kael to repeat')
      this.cancel(p, true)
      return
    }
    if (
      mode !== 'travel' &&
      ((this.bridle && (p.bridle !== 1 || p.straps === 3)) ||
        p.quest !== this.quest ||
        (mode === 'hunt' &&
          !this.bridle &&
          ((p.quest === 4 && lesson(p) !== 'level') ||
            (p.quest === 6 && this.training && lesson(p) !== 'titanLevel'))) ||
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
      this.cancel(p, true)
      return
    }
  }
  tick(dt: number, p: Hero, foes: Foe[], m: Motion) {
    this.checkCompletion(p)
    const mode = this.mode
    if (!mode) return
    if (m.x || m.z || (m.lift && mode !== 'hunt')) return this.cancel(p)
    if (p.validatingQuest || this.hunt?.count(p) === -1) return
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
      let nearest: Foe | undefined, defender: Foe | undefined
      for (const f of foes) {
        if (f.hp <= 0 || f.evading || f.wait || f.room) continue
        const match = this.hunt
          ? this.hunt.matches(f)
          : this.bridle
            ? f.level <= 3
            : matchesQuest(this.training ? 3 : this.quest, f)
        if (!match) {
          if (
            !f.boss &&
            f.aggroTargetId === p.id &&
            distance(p, f) < 14 &&
            (!defender || distance(p, f) < distance(p, defender))
          )
            defender = f
          continue
        }
        if (f.id === this.target && this.phase === 'hunting') {
          nearest = f
          break
        }
        if (!nearest || distance(p, f) < distance(p, nearest)) nearest = f
      }
      if (defender && (!nearest || distance(p, nearest) > 40)) nearest = defender
      if (nearest) {
        if (this.target !== nearest.id) {
          this.target = nearest.id
          this.nodes = route(p, nearest)
          this.hooks.select('')
          this.auto.target = ''
        }
        this.destination = nearest
        this.label = nearest.kind
        const near = distance(p, nearest) <= Math.max(15, getDesiredCombatRange(p.role))
        this.phase = near ? 'engaging' : 'traveling'
        this.auto.guidedWait = true
        if (near && !p.flying && p.riding >= 0) {
          mount()
          return
        }
        if (
          near &&
          !p.flying &&
          (this.auto.settings.move || distance(p, nearest) <= getDesiredCombatRange(p.role))
        ) {
          this.nodes = []
          this.hooks.select(this.target)
          if (!this.auto.enabled) this.auto.toggle(p)
          this.engaged = true
          this.auto.autoBattleSource = 'auto_quest'
          this.auto.bridle = this.bridle
          this.auto.target = this.target
          this.auto.guidedWait = false
          this.phase = 'hunting'
          return
        }
      } else {
        if (this.target) this.hooks.select('')
        this.target = ''
        const center =
          this.hunt?.goal ?? (this.bridle ? meadow : this.training ? ironwood : quests[this.quest].goal)
        if (this.destination !== center) this.nodes = route(p, center)
        this.destination = center
        this.phase = distance(p, center) < 10 ? 'waiting' : 'traveling'
        this.label = this.hunt?.name ?? quests[this.quest].name
        this.auto.target = ''
        this.auto.guidedWait = true
        this.auto.status = 'Waiting for targets'
        if (this.phase === 'waiting' && !p.flying) return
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
      d > (mode === 'hunt' ? 24 : 42) &&
      mode !== 'scout' &&
      mode !== 'trail' &&
      !this.detour &&
      (!this.auto.enabled || this.auto.guidedWait)
    ) {
      mount()
    }
    if (mode === 'travel' && d < 2.6 && !p.flying && p.riding < 0) {
      this.hooks.announce(
        this.phase === 'returning' ? 'Elder Kael · Tap the tracker to report' : 'Arrived · ' + this.label,
      )
      return this.cancel(p, true)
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
      if (this.airborne && mode !== 'hunt' && rideChoice(p) >= 6 && !p.flying && (this.detour || d > 12)) {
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
      } else if ((this.stalled += dt) > 1.3 && d > 12) {
        if (mode === 'hunt') {
          // Rejoin the road past a blocked approach, including without a flyer.
          const angle = heading(p, next)
          this.nodes = [{ x: p.x + Math.cos(angle) * 4, z: p.z + Math.sin(angle) * 4 }, ...route(p, goal)]
          this.last = undefined
        } else this.airborne = true
      }
    }
    const angle = heading(p, next) - m.yaw
    const speed = clamp((this.detour ? distance(p, next) : d) / (p.flying ? 28 : 3), 0, 1)
    m.x = Math.sin(angle) * speed
    m.z = Math.cos(angle) * speed
    m.fast = d > 10
  }
}
