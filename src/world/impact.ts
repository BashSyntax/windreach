import type { Effect } from '../game.ts'
export class Impact {
  private holds = new Map<string, number>()
  private age = 1
  private strong = false
  private on = true
  set enabled(value: boolean) {
    this.on = value
    if (!value) this.clear()
  }
  clear() {
    this.holds.clear()
    this.age = 1
  }
  hit(e: Effect) {
    if (!e.amount || e.heal || e.miss) return
    const heavy = e.skill === 3 || e.skill === 7
    if (heavy || e.crit || e.stage === 3) this.trigger(heavy, e.actor, e.target)
  }
  trigger(heavy: boolean, ...actors: (string | undefined)[]) {
    if (!this.on) return
    if (heavy || this.age > 0.14 || !this.strong) {
      this.age = 0
      this.strong = heavy
    }
    for (const id of actors)
      if (id) this.holds.set(id, Math.max(this.holds.get(id) ?? 0, heavy ? 0.05 : 0.035))
  }
  tick(dt: number) {
    this.age += dt
    for (const [id, left] of this.holds)
      if (left <= dt) this.holds.delete(id)
      else this.holds.set(id, left - dt)
  }
  delta(id: string, dt: number) {
    return Math.max(0, dt - (this.holds.get(id) ?? 0))
  }
  get amplitude() {
    const u = this.age / (this.strong ? 0.24 : 0.16)
    return u >= 1 ? 0 : (this.strong ? 0.135 : 0.065) * Math.exp(-3 * u) * (1 - u)
  }
  get phase() {
    return this.age * 94
  }
}
