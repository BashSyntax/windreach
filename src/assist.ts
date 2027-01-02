import { available, broth, elixir } from './lifeSkills.ts'
import { crossesBoundary } from './world/gateRoute.ts'
import { derived, abilityRank, fee } from './progression.ts'
import { route } from './questNavigator.ts'
import { getDesiredCombatRange, isRanged } from './classes.ts'
import {
  kits,
  matchesQuest,
  canFight,
  quests,
  type Hero,
  type Foe,
  type Motion,
  type Action,
} from './game.ts'
import { distance, nest, arenaRadius, type Point } from './world/land.ts'

export const defaults = () => ({
  move: true,
  basic: true,
  skills: true,
  potion: true,
  loot: true,
  threshold: 55,
  allowed: [1, 2, 3, 4, 7],
})
export class Assist {
  enabled = false
  autoBattleSource?: 'manual' | 'auto_quest'
  // Navigation owns movement while collecting drops or waiting for a respawn.
  guidedWait = false
  settings = defaults()
  status = ''
  bridle = false
  target = ''
  private approach: Point[] = []
  private goal?: Point
  private anchor?: Point
  private blocked = 0
  private sidestep = 0
  private side = 1
  private boss = false
  private pause = 0
  private wait = 0
  private notice = 0
  private cadence = 0
  toggle(p: Hero) {
    this.approach = []
    this.goal = undefined
    this.anchor = undefined
    this.blocked = this.sidestep = 0
    this.bridle = false
    this.guidedWait = false
    this.enabled = !this.enabled
    this.autoBattleSource = this.enabled ? 'manual' : undefined
    this.boss = distance(p, nest) <= arenaRadius && p.quest >= 6
    this.target = ''
    this.pause = this.wait = this.notice = this.cadence = 0
    this.status = 'Searching'
  }
  yield() {
    this.approach = []
    this.goal = undefined
    this.anchor = undefined
    this.blocked = this.sidestep = this.wait = 0
    this.pause = 1.2
    this.status = 'Paused'
    this.target = ''
  }
  tick(dt: number, p: Hero, foes: Foe[], m: Motion, act: (a: Action, id: string) => void) {
    if (!this.enabled || this.guidedWait || !Number.isFinite(dt) || dt <= 0) return
    if (m.x || m.z || m.lift) return this.yield()
    this.pause -= dt
    this.wait -= dt
    this.cadence -= dt
    this.notice -= dt
    if (this.pause > 0) return
    const guided = this.autoBattleSource === 'auto_quest'
    const cfg = this.settings
    const low = cfg.potion && p.hp * 100 < derived(p).hp * cfg.threshold
    const empty = low && !p.potions && !p.greater && !available(p, broth) && !available(p, elixir)
    const fire = (i: number, delay: number) => {
      if (this.wait > 0) return
      this.wait = delay
      if (i !== 0 && i !== 6) this.cadence = 1.7
      act(i, this.target)
    }
    if (low && !empty && !p.cds[5] && this.notice <= 0) {
      this.notice = 0.8
      this.status = 'Using potion'
      act(5, this.target)
      return
    }
    if (this.notice > 0) return
    if (this.boss && distance(p, nest) > arenaRadius) this.boss = false
    if (!this.boss && distance(p, nest) < arenaRadius + 13 && p.quest !== 5) {
      this.status = 'Sanctum boundary'
      this.target = ''
      return
    }
    if (this.boss && p.flying && cfg.move) {
      this.status = 'Dismounting'
      fire(6, 0.65)
      return
    }
    const training = !p.growth.legacy && p.quest === 6 && p.level < 7
    const quest = training || [1, 3, 5].includes(p.quest) || (p.quest === 2 && p.growth.legacy)
    // The navigator owns the lock. Never fall back to another campaign target.
    const valid = guided
      ? foes.filter((f) => f.id === this.target && f.hp > 0 && !f.evading)
      : p.room
        ? foes.filter((f) => f.hp)
        : foes.filter(
            (f) =>
              f.hp &&
              !f.evading &&
              (f.boss
                ? this.boss && canFight(p)
                : !this.boss &&
                  (this.bridle
                    ? f.level <= 3
                    : quest
                      ? matchesQuest(training ? 3 : p.quest, f)
                      : f.level <= p.level + 1 && distance(p, f) < 36)),
          )
    const f =
      valid.find((f) => f.special === 'stone') ??
      valid.find((f) => f.id === this.target) ??
      valid.sort((a, b) => distance(a, p) - distance(b, p))[0]
    this.target = f?.id ?? ''
    const walk = (goal: Point) => {
      if (!p.room && !p.flying) {
        if (
          !this.goal ||
          distance(this.goal, goal) > 3 ||
          (!this.approach.length && crossesBoundary(p, goal))
        ) {
          this.goal = { x: goal.x, z: goal.z }
          this.approach = route(p, goal)
        }
        while (this.approach.length && distance(p, this.approach[0]) < 1.6) this.approach.shift()
        goal = this.approach[0] ?? goal
      }
      if (distance(goal, p) < 0.001) return
      let heading = Math.atan2(goal.x - p.x, p.z - goal.z)
      if (!this.boss) {
        const projection = (nest.x - p.x) * Math.sin(heading) - (nest.z - p.z) * Math.cos(heading)
        if (
          projection > 0 &&
          projection < distance(p, goal) &&
          Math.abs((nest.x - p.x) * Math.cos(heading) + (nest.z - p.z) * Math.sin(heading)) < 54
        ) {
          this.status = 'Sanctum boundary'
          return
        }
      }
      if (this.sidestep > 0) {
        this.sidestep -= dt
        heading += this.side * Math.PI * 0.5
      } else if (!this.anchor || distance(this.anchor, p) >= 0.15) {
        this.anchor = { x: p.x, z: p.z }
        this.blocked = 0
      } else if ((this.blocked += dt) > 1) {
        this.sidestep = 0.38
        this.side *= -1
        this.anchor = undefined
      }
      m.x = Math.sin(heading - m.yaw)
      m.z = Math.cos(heading - m.yaw)
      m.fast = true
    }
    if (empty) this.status = 'Out of potions'
    else this.status = f ? 'Hunting ' + f.kind : 'No nearby targets'
    if (!f) {
      if (
        !guided &&
        !p.room &&
        quest &&
        cfg.move &&
        !this.boss &&
        distance(p, quests[training ? 3 : p.quest].goal) > 8
      ) {
        if (!empty) this.status = 'Moving to quest zone'
        walk(quests[training ? 3 : p.quest].goal)
      }
      return
    }
    const d = distance(p, f)
    if (p.flying || p.riding >= 0) {
      if (cfg.move) {
        if (d > 18) walk(f)
        else fire(6, 0.65)
      }
      return
    }
    if (!p.room && crossesBoundary(p, f) && cfg.move) return walk(f)
    const ready = (i: number) =>
      this.cadence <= 0 &&
      cfg.skills &&
      abilityRank(p, i) > 0 &&
      p.growth.allowed.includes(i) &&
      cfg.allowed.includes(i) &&
      !p.cds[i] &&
      fee(p, i, kits[p.role][i].cost) <= p.mp
    if (p.charge || p.leap) return
    const assassin = p.role === 'Assassin',
      ranged = isRanged(p.role)
    const reach = getDesiredCombatRange(p.role)
    if (d <= reach) {
      this.anchor = undefined
      this.blocked = 0
    }
    if (assassin && low && !p.roar && ready(4) && this.wait <= 0) {
      fire(4, 0.16)
      return
    }
    if (assassin && d <= 11 && d > reach && cfg.move && ready(1) && this.wait <= 0) {
      fire(1, 0.24)
      return
    }
    if (assassin && d <= reach && !p.roar && ready(4) && this.wait <= 0) {
      fire(4, 0.16)
      return
    }
    if (ranged && d <= reach) {
      m.face = d < 0.001 ? p.yaw : Math.atan2(f.x - p.x, p.z - f.z)
      if (d < 13.5 && cfg.move && p.x > 30 && !f.boss) {
        const retreat = { x: p.x - Math.sin(m.face) * 3, z: p.z + Math.cos(m.face) * 3 }
        if (p.room || (retreat.x > 27 && retreat.x < 192 && Math.abs(retreat.z) < 40)) walk(retreat)
      }
    }
    if (d > reach) {
      if (!cfg.move) return
      if (!assassin && !ranged && d >= 7 && d <= 10 && ready(2) && this.wait <= 0) fire(2, 0.42)
      else walk(f)
      return
    }
    if (this.wait > 0 || p.queued) return
    if (p.role === 'Mage' && d <= 6 && ready(2)) return fire(2, 0.35)
    if (p.combo && p.window > 0 && p.combo < 3 && cfg.basic) {
      if (!p.cds[0]) fire(0, assassin ? 0.14 : p.combo === 2 ? 0.85 : 0.2)
      return
    }
    if (p.role === 'Archer' && d < 7 && ready(2)) fire(2, 0.52)
    else if (!p.roar && ready(4)) fire(4, 0.48)
    else if (ready(7) && (p.role === 'Mage' || f.level >= 6 || f.hp >= 155)) fire(7, 0.8)
    else if (assassin && ready(2)) fire(2, 0.43)
    else if (!assassin && ready(1)) fire(1, 0.55)
    else if (ready(3) && (ranged || (cfg.move && f.hp > 80 && !f.boss))) fire(3, 0.72)
    else if (cfg.basic && !p.cds[0]) fire(0, 0.22)
  }
}
