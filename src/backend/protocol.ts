import { jobName } from '../advancement.ts'
import { visualStyle } from '../cosmetics.ts'
import { zone } from '../world/land.ts'
import { derived } from '../progression.ts'
import type { Hero, Motion, ServerMessage, Command, Profile, Snapshot } from '../game.ts'
import type { Role } from '../classes.ts'

export type Entry = { name: string; role: Role; token: string; level: number; cp?: number; mount?: number }
export type Current = Partial<Entry> & { claim?: boolean }
export interface StorageProvider {
  readonly mode: 'local' | 'supabase'
  current(token: string): Promise<Current>
  check(name: string): Promise<{ valid: boolean; available: boolean; reason: string }>
  create(name: string, role: Role, claim?: string): Promise<Partial<Entry> & { reason?: string }>
}
export interface RealtimeTransport {
  start(receive: (msg: ServerMessage) => void, disconnect: (code: number) => void): void
  send(msg: Command): void
  close(): void
  readonly ping?: number
  readonly online?: number
  readonly directory?: Map<string, Hero>
  readonly remainder?: number
  sample?(dt: number): void
}
export type Saved = {
  profile: Profile
  id: string
  version: number
  cp: number
  position: {
    x: number
    z: number
    y?: number
    hp?: number
    mp?: number
    yaw?: number
    riding?: number
    flying?: boolean
    zone?: string
  }
  auto: Record<string, unknown>
  message?: string
}
export type Intent = Exclude<Command, { type: 'move' | 'join' }>
// Run-length encoded 25 ms inputs. No client-supplied balances, hits or positions.
export type Run = [number, Motion, Extract<Intent, { type: 'act' }>[]]
export type Input = {
  runs: Run[]
  sync?: boolean
  id: string
  session: string
  seq: number
  version: number
  motion: Motion
  commands: Intent[]
  auto?: Record<string, unknown>
  flush?: boolean
}
export type Reply = {
  ack?: number
  instance?: ReturnType<import('../game.ts').Realm['checkpoint']>['rooms'][number]
  frame: Snapshot
  version: number
  messages: ServerMessage[]
  online: number
  tick: number
  host?: string
}
export const mainTopic = 'windreach:realm:main'
export const roomTopic = (room: string) =>
  room.startsWith('rift') ? 'windreach:raid:ignis' : 'windreach:dungeon:' + room
export const peerRoomTopic = (room: string) => roomTopic(room) + ':peers'
export const elect = (players: readonly string[], leader?: string) =>
  leader && players.includes(leader) ? leader : [...players].sort()[0]
export function backend(env: {
  VITE_BACKEND_MODE?: string
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_ANON_KEY?: string
  VITE_REALM_NAME?: string
}) {
  const url = env.VITE_SUPABASE_URL?.trim() || '',
    key = env.VITE_SUPABASE_ANON_KEY?.trim() || ''
  const mode = env.VITE_BACKEND_MODE !== 'local' && url && key ? 'supabase' : 'local'
  return { mode, url, key, name: env.VITE_REALM_NAME?.trim() || 'Windreach Global 1' } as const
}
// Equipped rows already persist in character_items and LAN snapshots.
export function visualLoadout(h: Hero) {
  return {
    ...visualStyle(h),
    job: h.role,
    advancedJobId: h.advancedJobId,
    jobName: jobName(h),
    mount: h.riding,
    activePetId: h.activePetId ?? null,
    slots: h.growth.gear.filter((g) => g.worn).map((g) => [g.slot, g.id, g.tier, g.plus] as const),
  }
}
// Movement and idle broadcasts retain enough context for a late spawn without
// sending auth IDs or duplicate world coordinates at the movement cadence.
export function peerSnapshot(h: Hero, updatedAt = Date.now()) {
  const maxHP = derived(h).hp
  return {
    entityKind: h.entityKind,
    charId: h.id,
    characterId: h.id,
    nickname: h.name,
    classId: h.role.toLowerCase(),
    level: h.level,
    instanceId: h.room || 'overworld',
    zone: h.room || 'main',
    visualLoadout: visualLoadout(h),
    activeMountId: h.riding >= 0 ? h.riding : h.equipped,
    position: wire(h, updatedAt, maxHP),
    hp: h.hp,
    maxHP,
  }
}
export function presence(h: Hero, userId = '', updatedAt = Date.now()) {
  const item = h.growth.gear.find((i) => i.slot === 0 && i.worn)
  const meta = peerSnapshot(h, updatedAt)
  return {
    ...meta,
    userId,
    updatedAt,
    maxHp: meta.maxHP,
    x: h.x,
    y: h.y,
    z: h.z,
    yaw: h.yaw,
    weaponTemplateId: item ? h.role.toLowerCase() + '-0-' + item.tier : null,
    weaponEnhancement: item?.plus ?? 0,
    zone: h.room || zone(h.x, h.z),
  }
}
export const wire = (h: Hero, t: number, hp = derived(h).hp) => [
  t,
  Math.round(h.x * 100),
  Math.round(h.y * 100),
  Math.round(h.z * 100),
  Math.round(h.yaw * 1000),
  h.flying ? 2 : h.speed > 0.1 ? 1 : 0,
  h.riding,
  Math.round((h.hp * 100) / Math.max(1, hp)),
]
export type PresenceMeta = ReturnType<typeof presence>
// Zone names are presentation labels. Old builds encoded only vault/raid IDs in zone.
export function instanceRoom(meta: { instanceId?: string; zone?: string }) {
  if (meta.instanceId) return meta.instanceId === 'overworld' ? '' : meta.instanceId
  return /^(vault|rift)\d+$/.test(meta.zone ?? '') ? meta.zone! : ''
}
export function validWire(p: unknown): p is number[] {
  return (
    Array.isArray(p) &&
    p.length === 8 &&
    p.every(Number.isFinite) &&
    Math.abs(p[4]) <= 1e6 &&
    Math.max(Math.abs(p[1]), Math.abs(p[2]), Math.abs(p[3])) <= 200000 &&
    [0, 1, 2].includes(p[5])
  )
}
export class Cadence {
  last = -Infinity
  due(now: number, moving: boolean) {
    if (now - this.last < (moving ? 90 : 1000)) return false
    this.last = now
    return true
  }
}
export class Samples {
  private points: { at: number; values: number[] }[] = []
  push(at: number, v: number[]) {
    if (
      !Array.isArray(v) ||
      v.length !== 8 ||
      !v.every(Number.isFinite) ||
      Math.abs(v[4]) > 1e6 ||
      v[0] <= (this.points.at(-1)?.values[0] ?? -1)
    )
      return
    this.points.push({ at, values: v })
    if (this.points.length > 8) this.points.shift()
  }
  sample(now: number, h: Hero) {
    const time = now - 100
    while (this.points.length > 2 && this.points[1].at < time) this.points.shift()
    const a = this.points[0],
      b = this.points[1] ?? a
    if (!a || now - b.at > 1200) return
    const k = Math.max(0, Math.min(1, (time - a.at) / Math.max(1, b.at - a.at)))
    const f = (i: number) => (a.values[i] + (b.values[i] - a.values[i]) * k) / 100
    const x = f(1),
      y = f(2),
      z = f(3)
    // Broadcast data only smooths a verified actor within its last server envelope.
    if (Math.hypot(h.x - x, h.z - z, h.y - y) > 12) return
    const yaw = a.values[4] / 1000,
      d = b.values[4] / 1000 - yaw
    h.x = x
    h.y = y
    h.z = z
    h.yaw = yaw + k * Math.atan2(Math.sin(d), Math.cos(d))
  }
}
export class SaveClock {
  private last = 0
  private dirty = Infinity
  mark(now: number) {
    this.dirty = Math.min(this.dirty, now + 350)
  }
  due(now: number, flush = false) {
    if (!flush && now - this.last < 30000 && now < this.dirty) return false
    this.last = now
    this.dirty = Infinity
    return true
  }
}
