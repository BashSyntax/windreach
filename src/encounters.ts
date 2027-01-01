import type { Foe, Hero, Realm } from './game.ts'
import { grantTitle, monsterDefeated } from './cosmetics.ts'
import { addGear, derived, rarity } from './progression.ts'
import { distance, type Point } from './world/land.ts'
import {
  boundSpire,
  checkpointAllowed,
  climb,
  floorSeconds,
  newSpire,
  openChest,
  spireFloor,
  spirePrefix,
  spireWarning,
  towerBlocked,
  type Spire,
} from './spire.ts'
import type { Role } from './classes.ts'

export const center = 1024
export const portals = [
  { x: 13, z: -11, name: 'Vault Gatekeeper' },
  { x: -8, z: -16, name: 'Raid Herald' },
]
export const stages = ['Courtyard Guardians', 'Hall of Embers', 'Malakor, Vault Dredge-Lord']
export type Hazard = Point & {
  kind: string
  owner?: string
  halfWidth?: number
  fromX?: number
  fromZ?: number
  r: number
  yaw: number
  angle: number
  left: number
  duration: number
  ring: boolean
}
type Score = { id: string; name: string; role: Role; damage: number }
type Ally = Score & Point & { yaw: number; clock: number }
type Roll = { name: string; choice: string; dice: number }
type Check = { ids: string[]; names: string[]; yes: string[]; time: number; tier: number; fill: boolean }
type Room = {
  spire?: Spire
  id: string
  raid: boolean
  tier: number
  stage: number
  phase: number
  time: number
  won: boolean
  scores: Score[]
  allies: Ally[]
  hazards: Hazard[]
  foes: Foe[]
  rolls: Roll[]
  lootTime: number
  item: number
  winner: string
  attack: number
  clock: number
  breakTime: number
  summary: Map<string, string>
  empty: number
}
export type Overview = {
  next: number
  live: boolean
  cooldown: number
  check?: Check
  room?: Omit<Room, 'foes' | 'summary'> & { reward?: string }
}
const names = ['Bran', 'Lyra', 'Astra', 'Rook', 'Orion', 'Vale', 'Iris', 'Rowan']
const ranks = ['Bronze', 'Silver', 'Gold', 'MVP']
const point = (x: number, z: number) => ({ x: center + x, z })
function moveTo(p: Point, q: Point, speed: number) {
  const d = distance(p, q)
  if (d < 0.001) return
  const k = Math.min(1, speed / d)
  p.x += (q.x - p.x) * k
  p.z += (q.z - p.z) * k
}
function enemy(r: Room, name: string, x: number, z: number, hp: number, level: number, special = '') {
  const home = point(x, z)
  const m: Foe = {
    id: r.id + '-' + (r.spire ? r.spire.floor + '-' + r.spire.wave : r.stage) + '-' + r.foes.length,
    room: r.id,
    special,
    entityKind: 'monster',
    kind: name,
    home,
    ...home,
    level,
    max: hp,
    hp,
    y: 24,
    yaw: Math.PI,
    wait: 0,
    cd: 1,
    boss: false,
  }
  r.foes.push(m)
  return m
}
const landing = point(0, 10)
function spireWave(r: Room, s: Spire) {
  r.foes = []
  r.hazards = []
  r.clock = 1.45
  r.attack = 0
  const f = spireFloor(s.floor)
  if (f.boss) {
    enemy(r, f.guardian, 0, -3, f.hp, 7, 'spire')
    return
  }
  const dir = s.wave === 1 ? 1 : -1
  for (const x of [-5, 5]) enemy(r, f.biome + ' ' + f.mob, x, -dir * 3, f.hp, f.level)
  if (f.waves === 1) enemy(r, f.biome + ' ' + f.mob, 0, 1, f.hp, f.level)
  enemy(r, f.biome + ' Hunter', 0, -dir * 10, f.hp, 5, 'archer')
}
function wave(r: Room) {
  r.foes = []
  r.hazards = []
  r.clock = 2
  r.attack = 0
  const f = r.tier === 2 ? 1.6 : 1
  if (r.raid) enemy(r, 'Ignis Dreadwyrm', 0, 0, 24000, 7, 'ignis')
  else if (r.stage === 1) {
    for (const x of [-6, 6]) {
      enemy(r, 'Vault Sentinel', x, 30, 350 * f, 4)
      enemy(r, 'Ember Sentinel', x, 24, 290 * f, 5, 'archer')
    }
  } else if (r.stage === 2) {
    enemy(r, 'Vault Warden', 0, 0, 1150 * f, 6, 'warden')
    for (const x of [-6, 6]) enemy(r, 'Warden Guard', x, 4, 365 * f, 4)
  } else enemy(r, stages[2], 0, -28, 2600 * f, 7, 'malakor')
}
export function hitsZone(z: Hazard, p: Point) {
  if (z.halfWidth) {
    const dx = p.x - z.x,
      dz = p.z - z.z,
      c = Math.cos(z.yaw),
      s = Math.sin(z.yaw)
    const along = dx * s - dz * c
    return along >= 0 && along <= z.r && Math.abs(dx * c + dz * s) <= z.halfWidth
  }
  const d = distance(z, p)
  return (
    d <= z.r &&
    (!z.ring || d > z.r - 3) &&
    (!z.angle || Math.cos(Math.atan2(p.x - z.x, z.z - p.z) - z.yaw) >= Math.cos(z.angle / 2))
  )
}
export class Encounters {
  rooms = new Map<string, Room>()
  checks = new Set<Check>()
  party = (name: string) => [name]
  serial = 0
  interval = 600
  next = this.interval
  cooldown = 0
  raid?: Room
  private realm: Realm
  constructor(realm: Realm) {
    this.realm = realm
  }
  room(p: Hero) {
    return this.rooms.get(p.room)
  }
  paused(h: Hero) {
    if (!h.room) return false
    const s = this.room(h)?.spire
    return !!s && s.status !== 'combat'
  }
  members(r: Room) {
    return [...this.realm.heroes.values()].filter((h) => h.room === r.id)
  }
  overview(p: Hero): Overview {
    const view: Overview = {
      next: this.next,
      live: !!this.raid,
      cooldown: this.cooldown,
      check: [...this.checks].find((c) => c.ids.includes(p.id)),
    }
    const room = this.room(p)
    if (room) {
      const { foes, summary, ...rest } = room
      view.room = { ...rest, reward: summary.get(p.id) }
    }
    return view
  }
  private notify(r: Room, msg: string) {
    for (const h of this.members(r)) this.realm.message(h, msg)
  }
  private create(raid: boolean, tier: number, fill: number, spire?: Spire) {
    const id = (spire ? spirePrefix : raid ? 'rift' : 'vault') + ++this.serial
    const r: Room = {
      id,
      raid,
      tier,
      stage: 1,
      phase: 1,
      time: 0,
      won: false,
      scores: [],
      allies: [],
      hazards: [],
      foes: [],
      rolls: [],
      lootTime: 0,
      item: 2,
      winner: '',
      attack: 0,
      clock: 2,
      breakTime: 0,
      summary: new Map(),
      empty: 0,
    }
    for (let i = 0; i < fill; i++) {
      const ally: Ally = {
        id: 'bot' + i,
        role: (['Warrior', 'Mage', 'Archer', 'Assassin'] as const)[i % 4],
        name: names[i],
        damage: 0,
        ...point(raid ? i * 3 - 10.5 : i % 2 ? 4 : -4, raid ? 22 : 43),
        yaw: 0,
        clock: i * 0.12,
      }
      r.allies.push(ally)
      r.scores.push(ally)
    }
    if (spire) {
      r.spire = spire
      spireWave(r, spire)
    } else wave(r)
    this.rooms.set(id, r)
    if (raid) {
      this.raid = r
      this.next = this.interval
      this.cooldown = 90
    }
    return r
  }
  private enter(h: Hero, r: Room) {
    const idx = this.members(r).length
    this.realm.resetHero(h, r.spire ? landing : point(((idx % 4) - 1.5) * 2, r.raid ? 31 : 43))
    h.room = r.id
    h.stage = r.stage
    const existing = r.scores.find((s) => s.name === h.name && !s.id.startsWith('bot'))
    if (existing) existing.id = h.id
    else r.scores.push({ name: h.name, role: h.role, id: h.id, damage: 0 })
  }
  leave(h: Hero) {
    for (const c of this.checks) if (c.ids.includes(h.id)) this.checks.delete(c)
    const r = this.room(h)
    if (!r) return
    h.room = ''
    if (!this.members(r).length && r !== this.raid) this.rooms.delete(r.id)
  }
  command(p: Hero, arg: string) {
    const r = this.room(p),
      say = (s: string) => this.realm.message(p, s)
    const check = [...this.checks].find((c) => c.ids.includes(p.id))
    if (check) {
      if (arg === 'decline') {
        this.checks.delete(check)
        for (const h of this.realm.heroes.values())
          if (check.ids.includes(h.id)) this.realm.message(h, 'Ready check declined')
      } else if (arg === 'accept' && !check.yes.includes(p.id)) {
        check.yes.push(p.id)
        if (check.yes.length === check.ids.length) {
          this.checks.delete(check)
          const party = check.ids.map((id) => this.realm.heroes.get(id)!)
          const room = this.create(false, check.tier, check.fill ? Math.min(2, 4 - party.length) : 0)
          for (const h of party) this.enter(h, room)
        }
      }
      return
    }
    if (r) {
      if (arg === 'leave') {
        this.leave(p)
        this.realm.resetHero(p)
        return
      }
      if (r.spire) {
        const s = r.spire
        if (
          (arg === 'spire-next' && s.status === 'cleared' && s.prize) ||
          (arg === 'spire-retry' && (s.status === 'timeout' || s.status === 'defeat'))
        ) {
          climb(this.realm, p, s, landing)
          r.won = false
          r.time = 0
          r.foes = []
          if (!s.rest) spireWave(r, s)
        }
        return
      }
      if (arg === 'revive' && p.downed && p.revive <= 0 && !r.won) {
        this.realm.resetHero(p, point(0, r.raid ? 31 : 43 - (r.stage - 1) * 28))
        p.room = r.id
        p.stage = r.stage
      }
      if (
        r.lootTime > 0 &&
        ['Need', 'Greed', 'Pass'].includes(arg) &&
        !r.rolls.some((a) => a.name === p.name)
      ) {
        r.rolls.push({
          name: p.name,
          choice: arg,
          dice: arg === 'Pass' ? 0 : 1 + Math.floor(Math.random() * 100),
        })
        if (this.members(r).every((h) => r.rolls.some((a) => a.name === h.name))) this.awardRoll(r)
      }
      return
    }
    if (/^spire:[1-9]\d*$/.test(arg)) {
      const floor = Number(arg.slice(6))
      const blocked = towerBlocked(p)
      if (blocked) return say(blocked)
      if (!checkpointAllowed(p, floor)) return say('Clear this milestone to unlock its checkpoint.')
      this.enter(p, this.create(false, 1, 0, newSpire(floor)))
      return
    }
    if (arg === 'summon' && !this.raid && !this.cooldown) this.create(true, 1, 8)
    if (arg === 'raid' || arg === 'summon') {
      if (this.raid) this.enter(p, this.raid)
      else say('The monolith is recharging')
      return
    }
    if (!/^(party|solo),[12],[01]$/.test(arg)) return
    const [mode, t, f] = arg.split(','),
      tier = +t,
      fill = f === '1'
    const party =
      mode === 'party' ? this.party(p.name).filter((n) => n !== 'Mira' && n !== 'Bram') : [p.name]
    if (party[0] !== p.name || party.length > 4) return say('Party leader required · 1–4 players')
    const group = party.map((name) => [...this.realm.heroes.values()].find((h) => h.name === name))
    if (
      group.some(
        (h) =>
          !h ||
          h.room ||
          h.level < (tier === 1 ? 5 : 8) ||
          [...this.checks].some((c) => c.ids.includes(h.id)),
      )
    )
      return say('Check party levels and availability')
    if (party.length === 1) this.enter(p, this.create(false, tier, fill ? 2 : 0))
    else this.checks.add({ ids: group.map((h) => h!.id), names: party, yes: [], tier, fill, time: 20 })
  }
  private awardRoll(r: Room) {
    r.lootTime = 0
    const members = this.members(r)
    const win = r.rolls
      .filter((a) => a.dice && members.some((h) => h.name === a.name))
      .sort((a, b) => Number(b.choice === 'Need') - Number(a.choice === 'Need') || b.dice - a.dice)[0]
    const h = members.find((h) => h.name === win?.name)
    if (h) {
      addGear(h, Math.floor(Math.random() * 3), h.level, r.item)
      h.dragonShards += 2
    }
    r.winner = h ? h.name + ' won ' + rarity[r.item] + ' gear + 2 Dragon Shards' : 'All passed'
    this.notify(r, r.winner)
  }
  damage(m: Foe, actor: string, amount: number) {
    const r = this.rooms.get(m.room!)
    if (!r || r.won || !m.hp || (r.spire && r.spire.status !== 'combat')) return
    if (
      !m.aggroTargetId ||
      (r.allies.some((a) => a.id === m.aggroTargetId) && this.realm.heroes.has(actor))
    ) {
      m.aggroTargetId = actor
      m.alert = 0.85
    }
    const score = r.scores.find((s) => s.id === actor)
    if (score) score.damage += Math.min(amount, m.hp)
    m.hp = Math.max(0, m.hp - amount)
    if (!m.hp) {
      m.wait = 18
      const hero = this.realm.heroes.get(actor)
      if (hero && m.special !== 'stone') monsterDefeated(hero)
    }
  }
  private finish(r: Room) {
    r.won = true
    r.hazards = []
    const party = this.members(r)
    if (!r.raid) {
      r.lootTime = 15
      r.item = Math.random() < 0.2 ? 4 : r.tier === 2 || Math.random() < 0.5 ? 3 : 2
      r.rolls = r.allies.map((a) => ({ name: a.name, choice: 'Pass', dice: 0 }))
      for (const h of party) {
        h.gold += 150 * r.tier
        h.growth.stones += 4 * r.tier
        h.growth.stars += 2 * r.tier
        h.dragonShards += r.tier
        r.summary.set(
          h.id,
          '+' +
            150 * r.tier +
            ' gold · ' +
            4 * r.tier +
            ' stones · ' +
            2 * r.tier +
            ' stars · ' +
            r.tier +
            ' shard(s)',
        )
      }
    } else {
      this.raid = undefined
      this.cooldown = 90
      this.next = this.interval
      const scores = [...r.scores].sort((a, b) => b.damage - a.damage),
        total = scores.reduce((a, b) => a + b.damage, 0)
      for (const h of party) {
        const score = scores.find((a) => a.id === h.id)!
        if (!score.damage) {
          r.summary.set(h.id, 'No contribution')
          continue
        }
        const tier =
          scores[0] === score ? 3 : score.damage / total >= 0.1 ? 2 : score.damage / total >= 0.04 ? 1 : 0
        const gear = Math.random() < 0.18 + 0.12 * tier ? 4 : 3,
          core = tier >= 2 || Math.random() < 0.25
        grantTitle(h, 'dragon')
        h.gold += 300 + 100 * tier
        h.growth.stars += 4 + tier
        h.dragonShards += 3 + tier
        if (core) h.cores++
        addGear(h, Math.floor(Math.random() * 3), h.level, gear)
        r.summary.set(
          h.id,
          ranks[tier] +
            ' · ' +
            (300 + 100 * tier) +
            ' gold · ' +
            (4 + tier) +
            ' stars · ' +
            (3 + tier) +
            ' shards · Trophy Chest opened · ' +
            rarity[gear] +
            ' gear' +
            (core ? ' + Ancient Dragon Core' : ''),
        )
      }
    }
    this.notify(r, r.raid ? 'Ignis has fallen!' : 'Dragonspire cleared · Roll for treasure!')
  }

  private warn(r: Room, m: Foe, target: Hero) {
    if (r.spire) {
      const zone = spireWarning(m, r.attack++)
      m.warning = m.windup = zone.duration
      r.hazards.push(zone)
      return
    }
    const zone = (
      kind: string,
      p: Point,
      radius: number,
      angle = 0,
      yaw = m.yaw,
      duration = 1.55,
      ring = false,
    ) =>
      r.hazards.push({
        owner: m.id,
        kind,
        x: p.x,
        z: p.z,
        r: radius,
        angle,
        yaw,
        left: duration,
        duration,
        ring,
      })
    const meteors = (n: number) => {
      for (let i = 0; i < n; i++) {
        const a = i * 2.4
        zone(
          n === 3 ? 'Lava Meteors' : 'Meteor Shower',
          { x: target.x + (i ? Math.sin(a) * 7 : 0), z: target.z + (i ? Math.cos(a) * 7 : 0) },
          4.4,
          0,
          0,
          1.32 + i * 0.08,
        )
      }
    }
    const alternate = r.attack++ % 2
    if (!r.raid) {
      if (m.special === 'warden')
        alternate ? zone('Repelling Ring', m, 9) : zone('Warden Cleave', m, 11, 2.3)
      else if (m.hp / m.max <= 0.4 && r.attack % 3 === 0) zone('Enrage Shockwave', m, 17, 0, 0, 1.8, true)
      else if (alternate) meteors(4)
      else zone('Sweeping Blade', m, 14, 2.6)
    } else if (r.phase === 1)
      alternate ? zone('Tail Slam', m, 20, 2.5, m.yaw + Math.PI) : zone('Magma Claw', m, 22, 2.3)
    else if (r.phase === 2) alternate ? meteors(3) : zone('Dragonfire Breath', m, 31, 1.85, m.yaw, 1.8)
    else if (alternate) meteors(7)
    else zone('Cataclysm Fury', m, 26, 0, 0, 1.8, true)
    m.warning = m.windup = r.hazards.findLast((z) => z.owner === m.id)!.duration
  }
  // Return true only while the shared room AI should be ticking.
  private stepSpire(r: Room, s: Spire, h: Hero, dt: number) {
    boundSpire(h, center)
    if (s.status === 'rest') {
      s.rest = Math.max(0, s.rest - dt)
      if (s.rest < 1e-8) {
        s.rest = 0
        s.status = 'combat'
        spireWave(r, s)
      }
      return false
    }
    if (s.status !== 'combat') return false
    r.time = Math.min(floorSeconds, r.time + dt)
    if (h.downed || h.hp <= 0 || r.time >= floorSeconds - 1e-8) {
      s.status = h.downed || h.hp <= 0 ? 'defeat' : 'timeout'
      r.foes = []
      r.hazards = []
      return false
    }
    if (!r.foes.some((m) => m.hp)) {
      r.hazards = []
      if (s.wave < spireFloor(s.floor).waves) {
        s.wave++
        spireWave(r, s)
      } else {
        s.status = 'cleared'
        r.won = true
        openChest(this.realm, h, s)
      }
      return false
    }
    if (s.charge) {
      const m = r.foes[0]
      const travel = Math.min(s.charge.left, 62 * dt)
      m.yaw = s.charge.yaw
      m.x += Math.sin(m.yaw) * travel
      m.z -= Math.cos(m.yaw) * travel
      boundSpire(m, center, 16)
      s.charge.left -= travel
      if (!s.charge.left) delete s.charge
      return false
    }
    return true
  }
  step(dt: number) {
    this.cooldown = Math.max(0, this.cooldown - dt)
    if (!this.raid && (this.next -= dt) <= 0) this.create(true, 1, 8)
    for (const c of this.checks) if ((c.time -= dt) <= 0) this.checks.delete(c)
    for (const r of this.rooms.values()) {
      for (const m of r.foes) if (!m.hp) m.wait = Math.max(0, m.wait - dt)
      if (r.won) {
        if (r.lootTime > 0 && (r.lootTime -= dt) <= 0) this.awardRoll(r)
        continue
      }
      const members = this.members(r),
        live = members.filter((h) => !h.downed)
      if (!members.length) {
        if ((r.empty += dt) > 180) {
          this.rooms.delete(r.id)
          if (this.raid === r) this.raid = undefined
        }
        continue
      }
      r.empty = 0
      for (const h of members) h.revive = Math.max(0, h.revive - dt)
      if (r.spire) {
        if (!this.stepSpire(r, r.spire, members[0], dt)) continue
      } else r.time += dt
      const boss = r.foes[0]
      if (!boss.hp) r.hazards = r.hazards.filter((z) => !z.owner)
      if (r.raid && !boss.hp) {
        this.finish(r)
        continue
      }
      if (!r.foes.some((f) => f.hp)) {
        if (r.stage === 3) {
          this.finish(r)
          continue
        }
        r.stage++
        wave(r)
        for (const h of members) h.stage = r.stage
        this.notify(r, stages[r.stage - 1] + ' · Barrier opened')
        continue
      }
      if (!live.length) continue
      const ratio = boss.hp / boss.max
      if (!r.raid && r.stage === 3 && ratio <= 0.4 && r.phase === 1) {
        r.phase = 2
        r.attack = 2
        r.clock = 0
      }
      if (r.raid && ratio <= 0.65 && r.phase === 1) {
        r.phase = 2
        r.attack = 0
        r.clock = 1
      }
      if (r.raid && ratio <= 0.3 && r.phase === 2) {
        r.phase = 3
        r.attack = 0
        r.clock = 1
        for (const x of [-8, 8])
          enemy(r, 'Ember Runestone', (boss.x - center) * 0.78 + x, boss.z * 0.78 + 5, 610, 3, 'stone')
        this.notify(r, 'Break both runestones for +50% damage!')
      }
      const stones = r.foes.filter((m) => m.special === 'stone' && m.hp)
      if (r.raid && r.phase === 3 && !stones.length && r.breakTime === 0) {
        r.breakTime = 7
        boss.stun = 7
        r.hazards = []
        this.notify(r, 'Ignis staggered · +50% damage')
      }
      if (r.breakTime > 0) r.breakTime = Math.max(-1, r.breakTime - dt) || -1
      for (const a of r.raid && members.length >= 3 ? [] : r.allies) {
        const target = stones[0] ?? r.foes.find((f) => f.hp)!
        if (!target || !target.hp) break
        const d = distance(a, target),
          healer = a.role === 'Mage'
        a.yaw = Math.atan2(target.x - a.x, a.z - target.z)
        if (d > (healer || a.role === 'Archer' ? 12 : 3)) moveTo(a, target, dt * 6)
        else if ((a.clock -= dt) <= 0) {
          a.clock = 1.25
          this.damage(target, a.id, Math.round((r.raid ? 47 : 34) * (r.breakTime > 0 ? 1.5 : 1)))
          if (healer) {
            const low = live.reduce((x, y) => (x.hp < y.hp ? x : y))
            low.hp = Math.min(derived(low).hp, low.hp + 9)
          }
        }
      }
      for (const m of r.foes) {
        m.alert = Math.max(0, (m.alert ?? 0) - dt)
        if (!m.hp) continue
        const pace = m.chill || m.wounds ? this.realm.tickAfflictions(m, dt) : dt
        if (!m.hp || m.special === 'stone') continue
        m.poise = Math.max(0, (m.poise ?? 0) - dt)
        m.cd -= pace
        m.strike = Math.max(0, (m.strike ?? 0) - dt)
        m.slow = Math.max(0, (m.slow ?? 0) - dt)
        m.stun = Math.max(0, (m.stun ?? 0) - dt)
        if (m.stun) continue
        const target =
          live.find((h) => h.id === m.aggroTargetId) ??
          live.reduce((a, b) => (distance(a, m) < distance(b, m) ? a : b))
        if (m.aggroTargetId && this.realm.heroes.has(m.aggroTargetId) && m.aggroTargetId !== target.id)
          m.aggroTargetId = target.id
        const tank = r.allies.find((a) => a.role === 'Warrior' && distance(a, m) < 5)
        const major = m.special === 'spire' || ['warden', 'malakor', 'ignis'].includes(m.special ?? '')
        const victim = !major && tank && (!m.aggroTargetId || m.aggroTargetId === tank.id) ? tank : target
        const d = distance(m, victim)
        if (m.warning) {
          m.warning = Math.max(0, m.warning - dt)
          if (!m.warning) m.strike = 0.42
          continue
        }
        m.yaw = Math.atan2(victim.x - m.x, m.z - victim.z)
        const reach = m.special === 'archer' ? 14 : r.raid ? 12 : major ? 5 : 2.6
        if (d > reach) moveTo(m, victim, pace * (m.slow ? 1.5 : 4))
        if (r.spire) boundSpire(m, center, major ? 16 : 17)
        if (major) {
          if ((r.clock -= pace) <= 0 && !r.hazards.length) {
            this.warn(r, m, target)
            r.clock = r.phase === 3 ? 2.9 : 3.6
          }
        } else if (d <= reach && m.cd <= 0) {
          m.cd = 2.45
          m.warning = 0.7
          r.hazards.push({
            fromX: m.x,
            fromZ: m.z,
            kind: m.special === 'archer' ? 'Ember Bolt' : 'Strike',
            x: victim.x,
            z: victim.z,
            r: 2.1,
            yaw: 0,
            angle: 0,
            left: 0.7,
            duration: 0.7,
            ring: false,
          })
        }
      }
      for (const z of r.hazards) {
        if (z.owner && !boss.hp) {
          z.left = 0
          continue
        }
        z.left = Math.max(0, z.left - dt)
        if (z.left > 0) continue
        if (r.spire && z.halfWidth) r.spire.charge = { left: z.r, yaw: z.yaw }
        if (z.owner) this.realm.events.push({ actor: z.owner, skill: -1, burst: z })
        for (const h of live)
          if (!h.downed && hitsZone(z, h)) {
            this.realm.hurt(
              h,
              boss,
              r.spire ? spireFloor(r.spire.floor).damage : (z.r < 3 ? 9 : r.raid ? 56 : 29) * r.tier,
            )
            if (z.kind === 'Repelling Ring' && !h.downed) {
              const d = Math.max(0.1, distance(h, z))
              h.x += (4 * (h.x - z.x)) / d
              h.z += (4 * (h.z - z.z)) / d
            }
          }
      }
      r.hazards = r.hazards.filter((z) => z.left > 0)
    }
  }
}
