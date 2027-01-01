import { duelTitle } from './cosmetics.ts'
import type { Link } from './link.ts'
import type { Hero, Effect } from './game.ts'
import { distance } from './world/land.ts'
import { eligible, duelHit, fighter, validFighter, type Match, type Packet } from './socialPlay.ts'

export class Duel {
  link: Link
  notify: (msg: string) => void
  result?: { winner: string; until: number }
  pending?: { peer: Hero; key: string; incoming: boolean; until: number; accepted?: boolean }
  match?: Match
  busy = new Map<string, number>()
  private outside = [0, 0]
  private heard = 0
  private sent = 0
  private finished = new Set<string>()
  constructor(link: Link, notify: (msg: string) => void) {
    this.link = link
    this.notify = notify
  }
  get self() {
    return this.match?.players.find((p) => p.id === this.link.hero.id)
  }
  get host() {
    return this.match?.players[0].id === this.link.hero.id
  }
  get peer() {
    return this.match?.players.find((p) => p.id !== this.link.hero.id)
  }
  get warning() {
    const i = this.host ? 0 : 1
    return this.outside[i] ? Math.max(0, Math.ceil((this.outside[i] + 5000 - Date.now()) / 1000)) : 0
  }
  can(h: Hero) {
    return (
      !!this.link.cloud &&
      !this.match &&
      !this.pending &&
      eligible(this.link.hero, h) &&
      (this.busy.get(h.id) ?? 0) < Date.now()
    )
  }
  challenge(peer: Hero) {
    if (!this.can(peer)) return
    const key = crypto.randomUUID(),
      until = Date.now() + 15000
    this.pending = { key, until, peer, incoming: false }
    this.link.broadcast({ type: 'duel_request', to: peer.id, key, until })
  }
  answer(accept: boolean) {
    const p = this.pending
    if (!p) return
    if (accept && p.incoming && Date.now() < p.until && eligible(this.link.hero, p.peer)) {
      p.accepted = true
      this.link.broadcast({
        type: 'duel_accept',
        to: p.peer.id,
        key: p.key,
        player: fighter(this.link.hero),
      })
    } else {
      this.link.broadcast({ type: 'duel_decline', to: p.peer.id, key: p.key })
      this.pending = undefined
    }
  }
  private start(m: Match) {
    this.pending = undefined
    this.result = undefined
    this.heard = Date.now()
    this.outside = [0, 0]
    const h = this.link.hero
    if (h.riding >= 0 || h.flying) this.link.act(6)
    this.match = m
  }
  private end(winner: string) {
    const m = this.match
    if (!m) return
    if (winner === this.link.hero.id && !this.link.hero.unlockedTitles?.includes('duel'))
      duelTitle(this.link.hero, 'earned')
    this.finished.add(m.key)
    if (this.finished.size > 40) this.finished.delete(this.finished.values().next().value!)
    this.result = {
      winner: m.players.find((p) => p.id === winner)!.data.characterName,
      until: Date.now() + 4300,
    }
    for (const p of m.players) this.busy.delete(p.id)
    this.match = undefined
    this.outside = [0, 0]
  }
  private publish(effects?: Effect[], winner?: string) {
    const match = this.match!
    match.seq++
    this.sent = Date.now()
    this.link.broadcast({ type: 'duel_state', match, effects, winner })
    if (effects) this.link.events.push(...effects)
    if (winner) this.end(winner)
  }
  forfeit() {
    if (this.pending) this.answer(false)
    if (!this.match) return
    const winner = this.peer!.id
    if (this.host) this.publish(undefined, winner)
    else {
      this.link.broadcast({ type: 'duel_forfeit', to: winner, key: this.match.key })
      this.end(winner)
    }
  }
  attack(skill: number, side = 0) {
    const m = this.match
    if (!m || Date.now() < m.start || ![0, 1, 2, 3, 4, 7].includes(skill)) return
    if (!this.host) {
      if (Date.now() - this.sent < 150) return
      this.sent = Date.now()
      this.link.broadcast({ type: 'duel_attack', to: m.players[0].id, key: m.key, skill })
      return
    }
    const peer = this.link.directory.find((p) => p.id === m.players[1].id)
    if (!peer) return
    const a = m.players[side],
      b = m.players[1 - side]
    const effects = duelHit(a, b, skill, distance(this.link.hero, peer), Date.now() - m.start)
    if (effects) {
      const dest = side ? this.link.hero : peer
      effects[0].endpoint = { x: dest.x, z: dest.z }
      this.publish(effects, b.hp <= 1 ? a.id : undefined)
    }
  }
  receive(h: Hero, p: Packet) {
    const me = this.link.hero,
      now = Date.now(),
      req = this.pending
    if ('to' in p && p.to !== me.id) return
    if (p.type === 'duel_state') {
      const m = p.match
      if (
        !m ||
        !Array.isArray(m.players) ||
        m.players.length !== 2 ||
        m.players[0]?.id !== h.id ||
        typeof m.key !== 'string' ||
        m.key.length > 64 ||
        this.finished.has(m.key) ||
        !Number.isSafeInteger(m.seq) ||
        !Number.isFinite(m.start) ||
        !Number.isFinite(m.center?.x) ||
        !Number.isFinite(m.center?.z)
      )
        return
      const other =
        m.players[1]?.id === me.id ? me : this.link.directory.find((v) => v.id === m.players[1]?.id)
      if (
        !other ||
        other.id === h.id ||
        !validFighter(m.players[0], h) ||
        !validFighter(m.players[1], other)
      )
        return
      if (p.winner && !m.players.some((f) => f.id === p.winner)) return
      if (other === me) {
        if (!this.match) {
          if (
            !req?.accepted ||
            req.peer.id !== h.id ||
            req.key !== m.key ||
            now > req.until + 1000 ||
            distance(me, m.center) > 19 ||
            Math.abs(m.start - now) > 6000
          )
            return
          this.start(m)
        } else {
          if (this.host || m.key !== this.match.key || this.peer?.id !== h.id || m.seq <= this.match.seq)
            return
          this.match = m
        }
        this.heard = now
        if (Array.isArray(p.effects))
          for (const e of p.effects.slice(0, 3)) {
            if (
              e &&
              m.players.some((f) => f.id === e.actor) &&
              m.players.some((f) => f.id === e.target) &&
              [0, 1, 2, 3, 4, 5, 7].includes(e.skill) &&
              (e.amount === undefined || Number.isFinite(e.amount))
            )
              this.link.events.push({
                actor: e.actor,
                target: e.target,
                skill: e.skill,
                stage: 1,
                endpoint: e.target === me.id ? { x: me.x, z: me.z } : { x: h.x, z: h.z },
                damageOnly: !!e.damageOnly,
                amount: e.amount,
                crit: !!e.crit,
                miss: !!e.miss,
                heal: !!e.heal,
                siphon: !!e.siphon,
              })
          }
        if (p.winner) this.end(p.winner)
      } else if (p.winner && distance(me, m.center) < 32 && !this.match) {
        this.result = {
          winner: m.players.find((f) => f.id === p.winner)!.data.characterName,
          until: now + 4300,
        }
      }
      for (const f of m.players)
        if (p.winner) this.busy.delete(f.id)
        else this.busy.set(f.id, now + 4500)
      return
    }
    if (!('key' in p) || typeof p.key !== 'string' || p.key.length > 64) return
    if (p.type === 'duel_request' && this.can(h) && p.until > now && p.until <= now + 17000) {
      this.pending = { key: p.key, peer: h, until: Math.min(now + 15000, p.until), incoming: true }
    } else if (req && req.peer.id === h.id && p.key === req.key) {
      if (p.type === 'duel_decline') {
        this.pending = undefined
        this.notify('Duel declined')
      }
      if (
        p.type === 'duel_accept' &&
        !req.incoming &&
        now < req.until &&
        eligible(me, h) &&
        validFighter(p.player, h)
      ) {
        const guest = fighter(h)
        Object.assign(guest, { hp: p.player.hp, mp: p.player.mp, data: p.player.data })
        this.start({
          key: req.key,
          start: now + 3000,
          center: { x: (h.x + me.x) / 2, z: (h.z + me.z) / 2 },
          players: [fighter(me), guest],
          seq: 0,
        })
        this.publish()
      }
    } else if (this.host && this.match?.key === p.key && h.id === this.peer?.id) {
      if (p.type === 'duel_attack') this.attack(p.skill, 1)
      if (p.type === 'duel_forfeit') this.publish(undefined, me.id)
    }
  }
  tick() {
    const now = Date.now(),
      m = this.match
    for (const [id, until] of this.busy) if (until <= now) this.busy.delete(id)
    if (this.pending && !this.link.directory.some((h) => h.id === this.pending!.peer.id)) {
      this.pending = undefined
      this.notify('Duelist disconnected')
    }
    if (this.pending && now > this.pending.until) {
      this.pending = undefined
      this.notify('Duel challenge expired')
    }
    if (!m) return
    const me = this.link.hero,
      peer = this.link.directory.find((h) => h.id === this.peer!.id)
    if (!peer || peer.room || (!this.host && now - this.heard > 5000)) {
      if (this.host) this.publish(undefined, me.id)
      else this.end(me.id)
      return
    }
    if (me.room || me.downed) {
      this.forfeit()
      return
    }
    if (me.riding >= 0 && me.cds[6] <= 0) this.link.act(6, 'duel-dismount')
    for (let i = 0; i < 2; i++) {
      const h = m.players[i].id === me.id ? me : peer
      this.outside[i] = distance(h, m.center) > 17 ? this.outside[i] || now : 0
      if (this.host && this.outside[i] && now - this.outside[i] >= 5000) {
        this.publish(undefined, m.players[1 - i].id)
        return
      }
    }
    if (this.host && now - this.sent > 1500) this.publish()
  }
}
