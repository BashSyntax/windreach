export type Kind = 'party_invite' | 'friend_request'
export type Reply = 'accept' | 'decline' | 'cancel' | 'timeout'
export type SocialCommand =
  | { type: Kind; to: string }
  | { type: 'party_invite_response' | 'friend_request_response'; id: string; reply: Reply }
  | { type: 'manage'; op: 'kick' | 'leave' | 'disband' | 'remove' | 'simulate'; to: string }
export type Request = {
  role?: string
  id: string
  kind: Kind
  from: string
  to: string
  expires: number
  level: number
}
type EventType = Kind | 'party_invite_response' | 'friend_request_response'
export type Notice = { [K in EventType]: { type: K; request: Request; reply?: Reply } }[EventType]
import { derived } from './progression.ts'
import type { Hero } from './game.ts'
export type Member = { maxHealth?: number; role?: string; name: string; level: number; hp: number }
export type Roster = {
  peers?: Pick<Hero, 'name' | 'id' | 'x' | 'z' | 'room' | 'level' | 'role' | 'hp'>[]
  pending: Request[]
  party: Member[]
  friends: string[]
  online: string[]
}
export const emptyRoster = (): Roster => ({ pending: [], party: [], friends: [], online: [] })
const bots = ['Mira', 'Bram']
const bot = (name: string) => bots.includes(name)
export class Community {
  people = new Map<string, Member>()
  friends = new Map<string, Set<string>>()
  parties = new Map<string, string[]>()
  pending = new Map<string, Request>()
  private seq = 0
  checkpoint() {
    return { seq: this.seq, parties: [...this.parties], pending: [...this.pending] }
  }
  restore(s: ReturnType<Community['checkpoint']>) {
    this.seq = s.seq
    this.parties = new Map(s.parties)
    this.pending = new Map(s.pending)
  }
  emit: (name: string, n: Notice) => void = () => {}
  changed = () => {}
  roster(name: string): Roster {
    const friends = [...(this.friends.get(name) ?? [])]
    return {
      friends,
      online: friends.filter((n) => bot(n) || this.people.has(n)),
      pending: [...this.pending.values()].filter((r) => r.from === name || r.to === name),
      party: (this.parties.get(name) ?? []).map((n) => {
        const p = this.people.get(n)
        return p
          ? {
              name: n,
              hp: p.hp,
              level: p.level,
              maxHealth: 'growth' in p ? derived(p as Hero).hp : undefined,
            }
          : { name: n, hp: n === 'Mira' ? 180 : 220, level: n === 'Mira' ? 4 : 6 }
      }),
    }
  }
  private group(list: string[]) {
    for (const n of list)
      if (!bot(n)) {
        if (list.length < 2) this.parties.delete(n)
        else this.parties.set(n, list)
      }
  }
  private pair(a: string, b: string, add: boolean) {
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      if (bot(x)) continue
      const set = this.friends.get(x) ?? new Set<string>()
      if (add) set.add(y)
      else set.delete(y)
      this.friends.set(x, set)
    }
    this.changed()
  }
  private notify(r: Request, reply?: Reply) {
    const type = reply
      ? r.kind === 'party_invite'
        ? 'party_invite_response'
        : 'friend_request_response'
      : r.kind
    for (const n of [r.from, r.to]) if (!bot(n)) this.emit(n, { type, request: r, reply })
  }
  private finish(r: Request, reply: Reply) {
    this.pending.delete(r.id)
    if (reply === 'accept') {
      if (r.kind === 'friend_request') this.pair(r.from, r.to, true)
      else {
        const party = this.parties.get(r.from) ?? [r.from]
        if (party[0] !== r.from || party.includes(r.to) || this.parties.has(r.to)) reply = 'decline'
        else this.group([...party, r.to])
      }
    }
    this.notify(r, reply)
  }
  tick(now = Date.now()) {
    for (const r of this.pending.values()) {
      if (now >= r.expires) this.finish(r, 'timeout')
      else if (bot(r.to) && now >= r.expires - 28000) this.finish(r, 'accept')
    }
  }
  leave(name: string) {
    for (const r of this.pending.values()) if (r.from === name || r.to === name) this.finish(r, 'cancel')
    this.command(name, { type: 'manage', op: 'leave', to: name })
    this.people.delete(name)
  }
  command(name: string, c: SocialCommand, now = Date.now()) {
    if (!this.people.has(name)) return
    this.tick(now)
    if ('id' in c) {
      const r = this.pending.get(c.id)
      if (!r || c.type !== r.kind + '_response') return
      if (
        c.reply === 'cancel'
          ? name === r.from
          : name === r.to && (c.reply === 'accept' || c.reply === 'decline')
      )
        this.finish(r, c.reply)
      return
    }
    if (typeof c.to !== 'string') return
    if (c.type === 'manage' && c.op !== 'simulate') {
      if (c.op === 'remove') return this.pair(name, c.to, false)
      const party = this.parties.get(name)
      if (!party || (c.op !== 'leave' && party[0] !== name)) return
      if (c.op === 'disband') {
        for (const n of party) this.parties.delete(n)
        return
      }
      const who = c.op === 'leave' ? name : c.to
      if (!party.includes(who)) return
      this.parties.delete(who)
      this.group(party.filter((n) => n !== who))
      return
    }
    const from = c.type === 'manage' ? 'Bram' : name,
      to = c.type === 'manage' ? name : c.to
    const kind = c.type === 'manage' ? 'friend_request' : c.type
    if (from === to || (!bot(to) && !this.people.has(to))) return
    if (kind === 'friend_request' && (this.friends.get(from)?.has(to) || this.friends.get(to)?.has(from)))
      return
    const party = this.parties.get(from)
    if (
      kind === 'party_invite' &&
      (this.parties.has(to) || (party && (party[0] !== from || party.includes(to))))
    )
      return
    for (const r of this.pending.values())
      if (r.kind === kind && ((r.from === from && r.to === to) || (r.from === to && r.to === from))) return
    const r = {
      kind,
      id: String(++this.seq),
      from,
      to,
      expires: now + 30000,
      role: this.people.get(from)?.role ?? 'Warrior',
      level: this.people.get(from)?.level ?? 6,
    }
    this.pending.set(r.id, r)
    this.notify(r)
  }
}
