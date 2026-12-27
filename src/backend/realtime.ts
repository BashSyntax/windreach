import type { RealtimeChannel } from '@supabase/supabase-js'
import { move, still, type Hero, type Snapshot, type Command, type ServerMessage } from '../game.ts'
import type { SupabaseStorageProvider } from './storage.ts'
import {
  Cadence,
  mainTopic,
  presence,
  roomTopic,
  Samples,
  SaveClock,
  wire,
  type Input,
  type Intent,
  type Reply,
  type RealtimeTransport,
} from './protocol.ts'

export class SupabaseRealtimeTransport implements RealtimeTransport {
  readonly store: SupabaseStorageProvider
  private receive!: (msg: ServerMessage) => void
  private status: (s: string) => void
  private id: string
  private session = crypto.randomUUID()
  private controller = new AbortController()
  private cadence = new Cadence()
  private save = new SaveClock()
  private main?: RealtimeChannel
  private inbox?: RealtimeChannel
  private zone?: RealtimeChannel
  private room = ''
  private presenceKey = ''
  private available = false
  private seen = new Set<string>()
  private samples = new Map<string, Samples>()
  private frame?: Snapshot
  private hero?: Hero
  private motion = still()
  private jumpUntil = 0
  private moving = false
  private commands: Intent[] = []
  private pending?: Input
  private seq = 0
  private stamp = 0
  private next = 0
  private last = 0
  private failures = 0
  private busy = false
  private stopped = false
  private force = false
  private urgent = true
  private host = false
  private jwt = ''
  ping = 0
  online = 0
  constructor(store: SupabaseStorageProvider, status: (s: string) => void) {
    this.store = store
    this.id = store.selected!.token
    this.status = status
  }
  start(receive: (m: ServerMessage) => void) {
    this.receive = receive
    const signal = this.controller.signal
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.flush()
        else void this.wake()
      },
      { signal },
    )
    window.addEventListener('online', () => void this.wake(), { signal })
    window.addEventListener('offline', () => this.status('Reconnecting'), { signal })
    window.addEventListener('pagehide', () => this.flush(), { signal })
    const { data } = this.store.sdk.auth.onAuthStateChange((_event, session) => {
      this.jwt = session?.access_token ?? ''
    })
    signal.addEventListener('abort', () => data.subscription.unsubscribe(), { once: true })
    void this.wake()
  }
  private async wake() {
    if (this.stopped) return
    try {
      const { data, error } = await this.store.sdk.auth.getSession()
      if (error || !data.session) throw Error('Sign in required')
      this.jwt = data.session.access_token
      await this.store.sdk.realtime.setAuth(this.jwt)
      if (this.stopped) return
      if (!this.main) this.subscribe()
      this.urgent = true
      this.next = 0
    } catch {
      this.status('Reconnecting')
    }
  }
  private subscribe() {
    const sdk = this.store.sdk
    const main = (this.main = sdk.channel(mainTopic, {
      config: { private: true, presence: { key: this.id }, broadcast: { self: false } },
    }))
    main
      .on('presence', { event: 'sync' }, () => {
        const previous = this.seen
        this.seen = new Set(Object.keys(main.presenceState()))
        if (this.seen.has(this.id)) {
          this.online = this.seen.size
          if (this.frame)
            this.frame.heroes = this.frame.heroes.filter(
              (h) => h.id === this.id || !previous.has(h.id) || this.seen.has(h.id),
            )
        }
        for (const key of this.samples.keys()) if (!this.seen.has(key)) this.samples.delete(key)
        this.urgent = true
      })
      .on('broadcast', { event: 'move' }, ({ payload }) => {
        const id = payload?.id
        if (id === this.id || !this.seen.has(id) || !this.frame?.heroes.some((h) => h.id === id)) return
        let history = this.samples.get(id)
        if (!history) {
          history = new Samples()
          this.samples.set(id, history)
        }
        history.push(performance.now(), payload.p)
      })
      .subscribe((state) => {
        this.available = state === 'SUBSCRIBED'
        if (this.available) {
          this.presenceKey = ''
          this.urgent = true
        } else if (!this.stopped) this.status('Reconnecting')
      })
    this.inbox = sdk
      .channel('windreach:inbox:' + this.id, { config: { private: true } })
      .on('broadcast', { event: 'sync' }, () => {
        this.urgent = true
      })
      .subscribe()
  }
  private join(room: string) {
    if (this.room === room) return
    if (this.zone) void this.store.sdk.removeChannel(this.zone)
    this.room = room
    this.zone = undefined
    this.samples.clear()
    if (!room) return
    this.zone = this.store.sdk
      .channel(roomTopic(room), { config: { private: true } })
      .on('broadcast', { event: 'sync' }, ({ payload }) => {
        const current = this.frame?.encounters?.room
        if (!current || !this.frame || payload?.room?.id !== this.room || payload.tick <= this.stamp) return
        if (payload.room.won || payload.room.stage !== current.stage) {
          this.urgent = true
          return
        }
        // Only the DB can write this channel. Keep private reward fields local.
        this.stamp = payload.tick
        Object.assign(current, payload.room)
        this.frame.foes = payload.foes
      })
      .subscribe()
  }
  send(m: Command) {
    if (m.type === 'move') {
      // A quick jump can begin and end between two authoritative input requests.
      if (this.motion.lift !== m.motion.lift) {
        this.urgent = true
        if (m.motion.lift > 0 && !this.hero?.flying) this.jumpUntil = performance.now() + 350
      }
      this.motion = m.motion
      const moving = !!(this.motion.x || this.motion.z || this.motion.lift)
      if (moving !== this.moving) this.urgent = true
      this.moving = moving
    } else if (m.type !== 'join' && this.commands.length < 24) {
      this.commands.push(m)
      this.urgent = true
      if (m.type === 'act' && typeof m.action === 'string') this.save.mark(performance.now())
    }
  }
  sample(dt: number) {
    if (this.stopped || document.hidden) return
    const now = performance.now(),
      h = this.hero
    if (h) {
      if (!h.downed && now - this.last < 450) move(h, this.motion, Math.min(0.05, dt))
      if (this.available && this.main && this.cadence.due(now, this.moving || h.speed > 0.1 || !!h.vy)) {
        const meta = presence(h),
          key = JSON.stringify(meta)
        if (key !== this.presenceKey) {
          this.presenceKey = key
          void this.main.track(meta).then((result) => {
            if (result !== 'ok') this.presenceKey = ''
          })
        }
        void this.main.send({
          type: 'broadcast',
          event: 'move',
          payload: { id: this.id, p: wire(h, Date.now()) },
        })
      }
      for (const other of this.frame?.heroes ?? [])
        if (other !== h) this.samples.get(other.id)?.sample(now, other)
    }
    if (this.busy || now < this.next) return
    const interval = h?.room ? (this.host ? 180 : 300) : this.moving || h?.recovery || h?.speed ? 180 : 1000
    if (this.urgent || now - this.last >= interval) void this.poll()
  }
  private input(now: number, flush: boolean): Input {
    const s: Input = {
      id: this.id,
      session: this.session,
      version: this.store.version,
      seq: ++this.seq,
      motion: flush ? still() : now < this.jumpUntil ? { ...this.motion, lift: 1 } : this.motion,
      commands: this.commands.splice(0, 12),
    }
    this.jumpUntil = 0
    if (this.save.due(now, flush)) {
      s.flush = true
      s.auto = JSON.parse(localStorage['assist:' + this.id] || '{}')
    }
    return s
  }
  private post(body: Input, keepalive: boolean) {
    return fetch(this.store.url.replace(/\/$/, '') + '/functions/v1/realm', {
      method: 'POST',
      keepalive,
      headers: {
        apikey: this.store.key,
        Authorization: 'Bearer ' + this.jwt,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: keepalive ? undefined : AbortSignal.timeout(8500),
    })
  }
  private async poll() {
    if (this.stopped || this.busy) return
    this.busy = true
    const now = performance.now()
    this.urgent = false
    try {
      if (!this.jwt) await this.wake()
      if (!this.jwt) throw Error('No session')
      const pending = (this.pending ??= this.input(now, this.force))
      this.force = false
      const response = await this.post(pending, !!pending.flush)
      if (this.stopped) return
      if (response.status === 410) {
        // A mobile OS may suspend timers beyond the server presence lease.
        // Discard outdated inputs and resume the same character from its last checkpoint.
        await this.store.current(this.id)
        this.seq = 0
        this.pending = undefined
        this.commands = []
        this.session = crypto.randomUUID()
        this.hero = undefined
        this.urgent = true
        this.next = 0
        return
      }
      if (response.status === 409) {
        // Never replay an old tab's action list over a newer character lease.
        this.close()
        location.hash = 'characters'
        location.reload()
        return
      }
      if (response.status === 401) {
        await this.store.sdk.auth.refreshSession()
        throw Error('Session expired')
      }
      if (response.status === 400) {
        this.pending = undefined
        this.seq--
        this.receive({ type: 'chat', name: 'Realm', text: 'Command rejected. Check your selection.' })
        return
      }
      if (!response.ok) throw Error('Retry')
      const reply: Reply = await response.json()
      if (this.stopped) return
      this.pending = undefined
      this.failures = 0
      this.next = Math.max(now + 90, performance.now() + 62)
      this.ping = Math.round(performance.now() - now)
      this.online = this.seen.has(this.id) ? this.seen.size : reply.online
      this.store.version = reply.version
      this.host = reply.host === this.id
      this.last = now
      const next = reply.frame.heroes.find((h) => h.id === this.id)!
      if (!this.hero) this.receive({ type: 'hello', id: this.id, token: this.id })
      // Predict at most one input interval, never feed positions back to the server.
      if (!next.downed && this.hero?.resetSeq === next.resetSeq && this.moving)
        move(next, this.motion, Math.min(0.1, this.ping / 1000))
      if (
        this.hero &&
        (this.hero.level !== next.level ||
          this.hero.quest !== next.quest ||
          (reply.frame.encounters?.room?.won && !this.frame?.encounters?.room?.won))
      )
        this.save.mark(now)
      if (this.seen.has(this.id))
        reply.frame.heroes = reply.frame.heroes.filter((h) => h.id === this.id || this.seen.has(h.id))
      this.hero = next
      this.frame = reply.frame
      this.stamp = reply.tick
      this.join(next.room)
      for (const message of reply.messages) this.receive(message)
      this.receive({ type: 'state', tick: pending.seq, ack: pending.seq, data: reply.frame })
      this.status(this.available ? 'Online' : 'Reconnecting')
    } catch {
      if (this.stopped) return
      this.status('Reconnecting')
      this.next = performance.now() + Math.min(16000, 300 * 2 ** Math.min(6, this.failures++))
    } finally {
      this.busy = false
      if (this.force && !this.pending && !this.stopped) void this.poll()
    }
  }
  flush() {
    if (this.stopped || !this.hero || !this.jwt) return
    this.force = true
    this.urgent = true
    if (!this.busy && !this.pending) void this.poll()
  }
  close() {
    if (this.stopped) return
    this.stopped = true
    this.controller.abort()
    for (const channel of [this.main, this.inbox, this.zone])
      if (channel) void this.store.sdk.removeChannel(channel)
    this.samples.clear()
  }
}
