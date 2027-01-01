import { Vector3 } from 'three'
import { clamp, floorAt, mix, smooth } from './land.ts'
import type { Motion } from '../game.ts'

const hunt = { response: 10, gain: 2.8, maxTurn: 2.25, slack: 0.075, manualHold: 1.25, follow: 10 }
const cliff = {
  clearance: 0.44,
  probe: 0.4,
  radius: 0.95,
  lead: 0.12,
  approach: 18,
  turnBoost: 15,
  release: 14,
  settle: 8,
  hold: 0.05,
}

// Orbit around the existing movement vector. Keep the navigator's world-space heading
// and combat facing intact, including while the player looks away from the fight.
export function orbitMotion(m: Motion, turn: number) {
  const { x, z } = m
  m.x = x * Math.cos(turn) - z * Math.sin(turn)
  m.z = z * Math.cos(turn) + x * Math.sin(turn)
  m.yaw += turn
}

export class HuntCamera {
  private speed = 0
  private manual = 0
  reset() {
    this.speed = this.manual = 0
  }
  lookAround() {
    this.speed = 0
    this.manual = hunt.manualHold
  }
  turn(dt: number, yaw: number, goal: number, range: number, combat: boolean) {
    if (this.manual > 0) {
      this.manual -= dt
      return 0
    }
    // Ease into a three-quarter view, ignoring tiny heading changes at melee range.
    const flank = combat ? smooth((8 - range) / 5) * 0.78 : 0
    const delta = goal + flank - yaw
    const error = Math.atan2(Math.sin(delta), Math.cos(delta))
    const slack = combat ? hunt.slack : 0.025
    const desired =
      Math.sign(error) * Math.min(hunt.maxTurn, Math.max(0, Math.abs(error) - slack) * hunt.gain)
    const target = range < 0.65 ? 0 : desired
    const change = (target - this.speed) * (1 - Math.exp(-hunt.response * dt))
    this.speed += change
    return target * dt - change / hunt.response
  }
}

// The scene clips the centre ray in place and reports an optional padded horizontal reach.
type Clip = (from: Vector3, to: Vector3, radius: number) => number | void

// Keep collision recovery independent of the zoom spring. Probe the full requested
// boom even when compressed so that a blocked arm never chases its own endpoint.
export class FollowCamera {
  private pivot = new Vector3()
  private reach = Infinity
  private lift = 0
  private hold = 0
  private speed = 0
  private ready = false
  private lastYaw?: number
  private lag = new Vector3()

  reset() {
    this.ready = false
    this.lastYaw = undefined
    this.lag.setScalar(0)
    this.reach = Infinity
    this.lift = this.hold = this.speed = 0
  }
  follow(point: Vector3, hunting: boolean, dt: number) {
    if (this.pivot.distanceToSquared(point) > 50 * 50) this.reset()
    if (this.ready && hunting) {
      this.pivot.lerp(point, 1 - Math.exp(-hunt.follow * dt))
      this.lag.subVectors(this.pivot, point)
    } else {
      this.lag.multiplyScalar(Math.exp(-hunt.follow * dt))
      this.pivot.copy(point).add(this.lag)
    }
    this.ready = true
    return this.pivot
  }
  place(
    from: Vector3,
    to: Vector3,
    yaw: number,
    pitch: number,
    length: number,
    dt: number,
    clip: Clip,
    floor = floorAt,
  ) {
    const dx = -Math.sin(yaw),
      dz = Math.cos(yaw),
      slope = Math.tan(pitch)
    // Step along a fixed spatial grid. Low ledges tilt the boom, tall faces
    // shorten it. Refine the first contact instead of snapping a whole step.
    const maxSlope = Math.max(0.52, slope)
    const height = (d: number) => floor(from.x + dx * d, from.z + dz * d) - from.y
    let limit = length,
      shoulder = length,
      clearance = 0,
      minimum = 0
    // Probe past the endpoint so a wall approaching head-on has a lead-in.
    const endpoint = Math.ceil(length / cliff.probe)
    const samples = Math.ceil((length + cliff.radius) / cliff.probe)
    // During a fast orbit the boom can sweep past the shoulder probe in a
    // single frame. Sample the upcoming arc for soft compression only.
    const turn = yaw - (this.lastYaw ?? yaw)
    this.lastYaw = yaw
    const lead =
      dt > 0 ? clamp((Math.atan2(Math.sin(turn), Math.cos(turn)) * cliff.lead) / dt, -1.2, 1.2) : 0
    if (Math.abs(lead) * length > cliff.radius) {
      for (let j = 1; j <= 2; j++) {
        const angle = yaw + (lead * j) / 2
        const x = -Math.sin(angle),
          z = Math.cos(angle)
        for (let d = cliff.probe; d < shoulder; d += cliff.probe) {
          if (floor(from.x + x * d, from.z + z * d) + 0.18 > from.y + maxSlope * d) {
            shoulder = Math.max(0.6, d - 0.72)
            break
          }
        }
      }
    }
    for (let i = 1; i <= samples; i++) {
      const d = i === endpoint ? length : i * cliff.probe
      // A wider, softer probe anticipates a cliff as the camera sweeps
      // sideways. Only the centre line can force an immediate safety cut.
      if (i % 2 === 0 && d - 0.72 < shoulder) {
        const x = from.x + dx * d,
          z = from.z + dz * d
        const left = floor(x - dz * cliff.radius, z + dx * cliff.radius)
        const right = floor(x + dz * cliff.radius, z - dx * cliff.radius)
        if (Math.max(left, right) + 0.18 > from.y + maxSlope * d)
          shoulder = Math.min(length, Math.max(0.6, d - 0.72))
      }
      const y = height(d)
      if (y + 0.18 > maxSlope * d) {
        let lo = Math.min(length, (i - 1) * cliff.probe),
          hi = d
        for (let j = 0; j < 5; j++) {
          const mid = (lo + hi) / 2
          if (height(mid) + 0.18 > maxSlope * mid) hi = mid
          else lo = mid
        }
        limit = Math.min(length, Math.max(0.15, lo - Math.min(0.18, lo * 0.4)))
        shoulder = Math.min(shoulder, Math.max(0.6, lo - 0.54))
        break
      }
      // Start retracting before the pivot drops below the lip of a ledge.
      if (y + cliff.radius + cliff.clearance > maxSlope * d)
        shoulder = Math.min(shoulder, Math.max(0.6, d - 0.52))
      if (d <= length) {
        clearance = Math.max(clearance, (y + cliff.clearance) / d - slope)
        minimum = Math.max(minimum, (y + 0.18) / d - slope)
      }
    }
    this.lift = Math.max(
      minimum,
      mix(this.lift, Math.min(clearance, maxSlope - slope), 1 - Math.exp(-cliff.settle * dt)),
    )
    to.set(from.x + dx * limit, from.y + (slope + this.lift) * limit, from.z + dz * limit)
    const padded = clip(from, to, cliff.radius)
    const safe = Math.hypot(to.x - from.x, to.z - from.z)
    const target = Math.min(shoulder, safe, padded ?? Infinity)
    const current = Math.min(length, this.reach)
    const compress = target < length - 0.001 && target <= current + 0.001
    // Critically damp both directions. Consume just the remaining hold time,
    // so the first clear frame doesn't give a kick or cost a whole extra tick.
    const elapsed = compress ? dt : Math.max(0, dt - this.hold)
    this.hold = compress ? cliff.hold : Math.max(0, this.hold - dt)
    const rate = compress ? cliff.approach + cliff.turnBoost * Math.abs(lead) : cliff.release
    const offset = current - target
    const velocity = compress ? Math.min(0, this.speed) : Math.max(0, this.speed)
    const decay = Math.exp(-rate * elapsed)
    const c = velocity + rate * offset
    const next = target + (offset + c * elapsed) * decay
    this.reach = Math.min(safe, compress ? Math.max(target, next) : Math.min(target, next))
    this.speed = this.reach === safe || this.reach === target ? 0 : (velocity - c * rate * elapsed) * decay
    if (this.reach >= length - 0.001) this.reach = Infinity
    if (safe > this.reach) to.lerp(from, 1 - this.reach / safe)
  }
}
