import { clamp } from './land.ts'
import type { Hero } from '../game.ts'

const smooth = (x: number) => {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}
const damp = (x: number, target: number, dt: number, rate: number) =>
  x + (target - x) * (1 - Math.exp(-rate * dt))

// Per mount. Integrating the beat phase keeps the pose continuous across changes of cadence.
export class FlightPose {
  phase = 0
  climb = 0
  dive = 0
  boost = 0
  pitch = 0
  fold = 0
  amplitude = 1
  frequency = 3.7
  launch = 1
  thrust = 0
  burst = false
  downbeat = false
  private held = false
  update(p: Pick<Hero, 'flying' | 'boosting' | 'vy' | 'speed'>, dt: number) {
    const shift = p.flying && p.boosting
    if (shift && !this.held) this.launch = 0
    this.held = shift
    const before = this.launch
    this.launch = p.flying ? Math.min(1, before + dt) : 1
    this.burst = p.flying && before < 0.115 && this.launch >= 0.115
    const anticipation = smooth(this.launch / 0.065) * (1 - smooth((this.launch - 0.065) / 0.07))
    this.thrust = smooth((this.launch - 0.065) / 0.12) * (1 - smooth((this.launch - 0.185) / 0.16))
    const vy = p.flying ? p.vy : 0
    this.climb = damp(this.climb, clamp(vy / 12), dt, 8)
    this.dive = damp(this.dive, clamp(-vy / 18), dt, 7)
    this.boost = damp(this.boost, shift ? 1 : 0, dt, shift ? 8 : 5)
    const streamline = Math.max(this.dive, this.boost * (1 - 0.62 * this.climb))
    this.pitch = damp(this.pitch, clamp(vy * 0.034 - 0.045 * this.boost, -0.695, 0.475), dt, 7)
    this.frequency = damp(this.frequency, 3.7 + 2.3 * this.climb - 1.15 * streamline, dt, 6)
    const previous = this.phase
    this.phase += dt * this.frequency
    this.downbeat =
      Math.floor((previous + Math.PI) / (2 * Math.PI)) !==
      Math.floor((this.phase + Math.PI) / (2 * Math.PI))
    const pulse = Math.pow(Math.max(0, -Math.cos(this.phase)), 4) * this.boost * (1 - this.dive)
    this.amplitude = damp(
      this.amplitude,
      (1 + 0.55 * this.climb) * (1 - 0.96 * streamline) + 0.78 * pulse,
      dt,
      11,
    )
    this.fold = damp(
      this.fold,
      clamp(0.94 * streamline + 0.96 * anticipation - 0.65 * this.thrust - 0.34 * pulse),
      dt,
      18,
    )
  }
}
