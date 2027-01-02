import type { Packet } from './socialPlay.ts'
import type { TradeCommand, TradeNotice } from './trade.ts'
import { LocalWebSocketTransport } from './backend/local.ts'
import { SupabaseRealtimeTransport } from './backend/realtime.ts'
import type { SupabaseStorageProvider } from './backend/storage.ts'
import type { RealtimeTransport } from './backend/protocol.ts'
import { Community, emptyRoster, type Notice, type SocialCommand } from './community.ts'
import { Realm, move, spawn, starter, still, profile } from './game.ts'
import type { Action, Command, ServerMessage, Snapshot, Hero, Effect } from './game.ts'

export class Link {
  onPlay?: (peer: Hero, packet: Packet) => void
  intercept?: (action: Action, lock: string) => boolean
  broadcast(packet: Packet) {
    if (this.socket instanceof SupabaseRealtimeTransport) this.socket.play(packet)
  }
  trade?: TradeNotice
  transact(command: TradeCommand) {
    this.send(command)
  }
  selected = ''
  roster = emptyRoster()
  notices: Notice[] = []
  private localSocial = new Community()
  social(command: SocialCommand) {
    if (this.solo) this.localSocial.command(this.hero.name, command)
    else this.send(command)
  }
  state: Snapshot = { heroes: [], nodes: [], foes: [], events: [] }
  hero!: Hero
  motion = still()
  events: Effect[] = []
  chat: Omit<Extract<ServerMessage, { type: 'chat' }>, 'type'>[] = []
  status = 'Connecting'
  private id = ''
  readonly cloud?: SupabaseStorageProvider
  private socket?: RealtimeTransport
  get directory() {
    return this.socket?.directory
      ? [...this.socket.directory.values()].filter((h) => h.entityKind === 'player')
      : this.state.heroes.filter((p) => p.entityKind === 'player' && p.id !== this.hero.id)
  }
  get needsReload() {
    return this.socket instanceof SupabaseRealtimeTransport && this.socket.needsReload
  }
  get diagnostics() {
    if (this.socket instanceof SupabaseRealtimeTransport) return this.socket.diagnostics
    return { topic: '/realm', state: this.status, tracked: this.status === 'Online', error: '' }
  }
  reconnectRealtime() {
    if (this.socket instanceof SupabaseRealtimeTransport) this.socket.reconnect()
    else if (!this.solo) this.socket?.close()
  }
  get telemetry() {
    if (!this.cloud) return this.status === 'Online' ? 'Local LAN' : this.status
    return (
      this.cloud.name +
      ' · ' +
      this.status +
      ' · ' +
      (this.socket?.ping ?? 0) +
      ' ms · ' +
      (this.socket?.online ?? '…') +
      ' online'
    )
  }
  private retry?: number
  private tick = 0
  private seq = 0
  private solo?: Realm
  private elapsed = 0
  private stale = 0
  private sinceFrame = 0
  private predicted = {} as Hero
  private petCache = ''
  private spireCache = ''
  private talentCache = ''
  private stopped = false
  private connected = false
  get online() {
    return this.cloud
      ? (this.socket?.online ?? '…')
      : this.solo
        ? 0
        : this.roster.peers
          ? this.roster.peers.length + 1
          : this.state.heroes.filter((h) => h.entityKind === 'player').length
  }
  constructor(cloud?: SupabaseStorageProvider) {
    this.cloud = cloud
    if (!cloud) this.hero = spawn('guest', starter())
    this.connect()
  }
  async hydrate() {
    if (this.socket instanceof SupabaseRealtimeTransport) await this.socket.hydrate()
  }
  private connect() {
    const ws = (this.socket = this.cloud
      ? new SupabaseRealtimeTransport(this.cloud, (s) => (this.status = s))
      : new LocalWebSocketTransport())
    if (ws instanceof SupabaseRealtimeTransport) ws.onPlay = (peer, msg) => this.onPlay?.(peer, msg)
    ws.start(
      (m: ServerMessage) => {
        if (this.stopped || this.socket !== ws) return
        if (m.type === 'tradeState') this.trade = m
        else if (m.type === 'roster') this.roster = m.data
        else if ('request' in m) this.notices.push(m)
        else if (m.type === 'hello') {
          this.id = m.id
          this.connected = true
          this.tick = 0
          if (!this.cloud) sessionStorage.rider = localStorage.rider = m.token
          this.status = this.cloud ? 'Connecting' : 'Online'
        } else if (m.type === 'state' && m.tick > this.tick) {
          this.tick = m.tick
          this.update(m.data)
        } else if (m.type === 'chat') {
          this.chat.push(m)
          if (this.chat.length > 30) this.chat.shift()
        }
      },
      (code: number) => {
        this.roster = emptyRoster()
        this.id = ''
        if (this.stopped) return
        if (code === 4001 || code === 4002) {
          location.hash = 'characters'
          location.reload()
          return
        }
        if (!this.connected) {
          this.solo = new Realm()
          this.id = 'solo'
          this.status = 'Solo'
          this.hero = this.solo.join(this.id, JSON.parse(localStorage.windreachSolo || 'null') ?? starter())
        } else {
          this.status = 'Reconnecting'
          this.retry = window.setTimeout(() => this.connect(), 1200)
        }
      },
    )
  }
  private send(m: Command) {
    this.socket?.send(m)
  }
  private update(frame: Snapshot) {
    this.state = frame
    const hero = frame.heroes.find((h) => h.id === this.id)
    if (hero) {
      this.hero = hero
      // Cache confirmed choices only. Solo play already restores the complete profile.
      const talentKey = 'windreach.talents:' + (this.cloud ? this.id : hero.name)
      const selectedTalents = hero.selectedTalents ?? []
      const signature = talentKey + ':' + selectedTalents.join() + ':' + hero.advancedJobId
      if (signature !== this.talentCache) {
        this.talentCache = signature
        try {
          localStorage.setItem(
            talentKey,
            JSON.stringify({ selectedTalents, advancedJobId: hero.advancedJobId }),
          )
        } catch {
          // Private browsing can disable local storage.
        }
      }
      const { highestTowerFloor = 0, claimedMilestoneFloors = [] } = hero
      const towerKey = 'windreach.spire:' + (this.cloud ? this.id : hero.name)
      const record = towerKey + ':' + highestTowerFloor + ':' + claimedMilestoneFloors.length
      if (record !== this.spireCache) {
        this.spireCache = record
        try {
          localStorage.setItem(towerKey, JSON.stringify({ highestTowerFloor, claimedMilestoneFloors }))
        } catch {
          /* Storage may be disabled. */
        }
      }
      // Account snapshots are authoritative. Keep only this character's last
      // confirmed pet selection locally, never import ownership into the realm.
      const { ownedPets, activePetId, petAutoLootEnabled } = hero
      if (ownedPets) {
        const key = this.id + ':' + hero.name
        const signature = key + ':' + ownedPets.length + ':' + activePetId + ':' + petAutoLootEnabled
        if (signature !== this.petCache) {
          this.petCache = signature
          try {
            localStorage.setItem(
              'windreach.pets:' + (this.cloud ? this.id : hero.name),
              JSON.stringify({ ownedPets, activePetId, petAutoLootEnabled }),
            )
          } catch {
            /* Storage may be disabled. */
          }
        }
      }
    }
    this.events.push(...frame.events)
    if (this.events.length > 90) this.events.splice(0, this.events.length - 90)
    this.stale = 0
    this.sinceFrame = 0
  }
  // Extrapolate at most one snapshot, then converge on the next server position.
  // The display copy never awards loot, changes resources, or feeds the server.
  presentation() {
    if (this.solo || !this.id) return this.hero
    // Optional life-skill fields disappear from snapshots at the end of an
    // action or buff. Clear them on the reused presentation copy as well.
    this.predicted.activity = this.hero.activity
    this.predicted.meal = this.hero.meal
    this.predicted.talentRun = this.hero.talentRun
    this.predicted.selectedTalents = this.hero.selectedTalents
    this.predicted.depleted = this.hero.depleted
    Object.assign(this.predicted, this.hero)
    const dt = this.socket?.remainder ?? Math.min(0.05, this.sinceFrame)
    if (dt > 0 && !this.hero.downed) move(this.predicted, this.motion, dt)
    return this.predicted
  }
  advance(dt: number) {
    if (this.cloud) {
      this.send({ type: 'move', motion: this.motion, seq: ++this.seq })
      this.socket?.sample?.(dt)
      return
    }
    this.sinceFrame += dt
    this.elapsed += dt
    this.stale += dt
    if (this.solo) {
      const hub = this.localSocial
      if (!hub.people.size) {
        hub.people.set(this.hero.name, this.hero)
        hub.friends.set(this.hero.name, new Set(JSON.parse(localStorage.soloFriends || '[]')))
        hub.changed = () =>
          (localStorage.soloFriends = JSON.stringify([...(hub.friends.get(this.hero.name) ?? [])]))
        hub.emit = (_, event) => this.notices.push(event)
      }
      hub.tick()
      this.roster = hub.roster(this.hero.name)
      this.solo.inputs.set(this.id, this.motion)
      while (this.elapsed >= 0.025) {
        this.solo.step(0.025)
        this.elapsed -= 0.025
      }
      this.update(this.solo.forPlayer(this.solo.snapshot(), this.hero))
      const data = JSON.stringify(profile(this.hero))
      if (localStorage.windreachSolo !== data) localStorage.windreachSolo = data
    } else if (this.elapsed >= 0.033 && this.id) {
      this.send({ type: 'move', seq: ++this.seq, motion: this.motion })
      this.elapsed = 0
      if (this.stale > 5) this.socket?.close()
    } else if (!this.id) this.elapsed = 0
  }
  act(action: Action, lock = this.selected) {
    if (this.intercept?.(action, lock)) return
    if (this.solo) this.solo.act(this.id, action, lock)
    else if (this.id) this.send({ type: 'act', action, lock })
  }
  say(text: string, key?: string) {
    if (!this.id && /^\/p /i.test(text)) {
      this.chat.push({
        name: this.hero.name,
        lane: 'Party',
        key: key ?? crypto.randomUUID(),
        text: text.slice(3),
        delivery: 'Disconnected',
      })
      return
    }
    if (this.solo)
      this.chat.push(
        /^\/p /i.test(text)
          ? { name: 'Realm', lane: 'Party', text: 'Join a party first' }
          : { name: this.hero.name, text },
      )
    else this.send({ type: 'chat', text, key })
  }
  dispose() {
    this.stopped = true
    window.clearTimeout(this.retry)
    this.socket?.close()
  }
}
