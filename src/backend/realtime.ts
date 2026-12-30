import { roster } from '../mounts.ts'
import { presentPlayers, characterId, playerTarget } from '../entities.ts'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { roles, validName } from '../classes.ts'
import { derived, sanitizeEquipment } from '../progression.ts'
import {
  Realm,
  replaceProfile,
  starter,
  spawn,
  profile,
  still,
  type Effect,
  type Motion,
  type Hero,
  type Command,
  type ServerMessage,
} from '../game.ts'
import type { SupabaseStorageProvider } from './storage.ts'
import {
  Cadence,
  elect,
  mainTopic,
  presence,
  roomTopic,
  Samples,
  type Run,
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
  private realm = new Realm()
  private tell?: RealtimeChannel
  private remotes = new Map<string, Hero>()
  private runs: Run[] = []
  private acts: Run[2] = []
  private time = 0
  private tick = 0
  private steps = 0
  private sync = false
  private pingAt = 0
  private remoteRaid = false
  private leader = ''
  private host = ''
  private encounterSample?: { at: number; id: string; stage: number; phase: number; foes: number[][] }
  private damage = new Map<string, number>()
  private effects: Effect[] = []

  private ready?: NonNullable<Reply['frame']['encounters']>['check']
  private main?: RealtimeChannel
  private inbox?: RealtimeChannel
  private zone?: RealtimeChannel
  private room = ''
  private presenceKey = ''
  private available = false
  private seen = new Set<string>()
  private samples = new Map<string, Samples>()

  private hero?: Hero
  private motion = still()

  private moving = false
  private commands: Intent[] = []
  private pending?: Input
  private seq = 0

  private next = 0
  private last = 0
  private failures = 0
  private paused = false
  private stateRevision = 0
  private scheduled = false
  private renewed = false
  // During unload a second request cannot overtake an outstanding checkpoint.
  // Keep only the unacknowledged input journal in this tab, never a spawn snapshot.
  private get recoveryKey() {
    return 'windreach:exit:' + this.id
  }
  private rememberExit() {
    if (this.paused || !this.pending || this.pending.seq < 2 || this.failures) return
    try {
      const requests = [this.pending]
      if (this.runs.length)
        requests.push({ ...this.pending, seq: this.pending.seq + 1, commands: [], runs: this.runs })
      sessionStorage.setItem(this.recoveryKey, JSON.stringify({ at: Date.now(), requests }))
    } catch {
      /* Storage can be disabled. The keepalive request still runs. */
    }
  }
  private async recoverExit() {
    let exit: { at: number; requests: Input[] }
    try {
      const raw = sessionStorage.getItem(this.recoveryKey)
      if (!raw) return
      sessionStorage.removeItem(this.recoveryKey)
      exit = JSON.parse(raw)
      if (
        !Number.isFinite(exit.at) ||
        Math.abs(Date.now() - exit.at) > 60000 ||
        !Array.isArray(exit.requests) ||
        exit.requests.length > 2
      )
        return
    } catch {
      return
    }
    await this.wake()
    if (!this.jwt || this.stopped) return
    // Realm rejects a journal from any superseded lease. Duplicate sequences only
    // acknowledge the prior transaction. No replay response can set the avatar.
    for (const intent of exit.requests) {
      if (
        intent?.id !== this.id ||
        !Number.isSafeInteger(intent.seq) ||
        intent.seq < 2 ||
        intent.session !== exit.requests[0].session
      )
        return
      const response = await this.post(intent, false)
      if (!response.ok || this.stopped) return
      const reply: Reply = await response.json()
      if (this.stopped || !Number.isSafeInteger(reply.version)) return
      this.store.version = Math.max(this.store.version, reply.version)
    }
  }
  async hydrate() {
    await this.recoverExit()
    while (!this.hero && !this.stopped && !this.paused) {
      const delay = this.next - performance.now()
      if (delay > 0) await new Promise<void>((resolve) => setTimeout(resolve, Math.ceil(delay)))
      await this.poll()
    }
    if (!this.hero || this.stopped || this.paused) throw Error('Hydration failed')
    this.receive({
      type: 'state',
      tick: ++this.tick,
      ack: this.seq,
      data: this.realm.forPlayer(this.realm.snapshot(), this.hero),
    })
  }
  private pause() {
    this.paused = true
    this.force = false
    this.status('Save paused')
    this.receive({
      type: 'chat',
      name: 'Realm',
      text: 'Checkpoint failed. Saving paused. Reconnect before continuing.',
    })
  }
  private busy = false
  private stopped = false
  private force = false
  private urgent = true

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
    window.addEventListener(
      'pagehide',
      (event) => {
        this.flush()
        if (!event.persisted) this.rememberExit()
      },
      { signal },
    )
    const { data } = this.store.sdk.auth.onAuthStateChange((_event, session) => {
      this.jwt = session?.access_token ?? ''
    })
    signal.addEventListener('abort', () => data.subscription.unsubscribe(), { once: true })
    void this.wake()
  }
  private waking?: Promise<void>
  private wake() {
    // Visibility, auth and online events can arrive in the same frame.
    return (this.waking ??= this.connect().finally(() => {
      this.waking = undefined
    }))
  }
  private async connect() {
    if (this.stopped) return
    try {
      const { data, error } = await this.store.sdk.auth.getSession()
      if (error || !data.session) throw Error('Sign in required')
      this.jwt = data.session.access_token
      if (!this.main || !this.available) await this.store.sdk.realtime.setAuth(this.jwt)
      if (this.stopped) return
      this.presenceKey = ''
      if (!this.main) this.subscribe()
      else if (this.available && !this.paused && this.hero) this.status('Online')
      if (!this.hero) this.urgent = true
    } catch {
      this.status('Reconnecting')
    }
  }
  private beats = new Map<string, number>()
  get directory() {
    return this.remotes
  }
  private outfits = new Map<string, string>()
  private forget(key: string) {
    this.outfits.delete(key)
    this.remotes.delete(key)
    this.samples.delete(key)
    this.beats.delete(key)
    this.damage.delete(key)
  }
  private register(meta: ReturnType<typeof presence>) {
    const key = meta?.charId
    if (
      !characterId(key) ||
      !playerTarget(meta) ||
      key === this.id ||
      !validName(meta.nickname) ||
      typeof meta.zone !== 'string'
    )
      return
    const role = roles.find((r) => r.toLowerCase() === meta.classId)
    if (!role) return
    const h = this.remotes.get(key) ?? spawn(key, starter(meta.nickname))
    if (Number.isFinite(meta.maxHP) && meta.maxHP > 0 && meta.maxHP <= 1000000) h.remoteMaxHP = meta.maxHP
    h.name = meta.nickname
    h.role = role
    h.room = meta.zone === 'main' ? '' : meta.zone
    h.level = Number.isInteger(meta.level) ? Math.min(100, Math.max(1, meta.level)) : 1
    const load = meta.visualLoadout
    if (
      load &&
      load.job === role &&
      Array.isArray(load.slots) &&
      load.slots.length <= 6 &&
      load.slots.every(
        (v) =>
          Array.isArray(v) &&
          v.length === 4 &&
          v.every(Number.isSafeInteger) &&
          v[0] >= 0 &&
          v[0] < 6 &&
          v[1] > 0 &&
          v[2] >= 0 &&
          v[2] <= 4 &&
          v[3] >= 0 &&
          v[3] <= 10,
      )
    ) {
      const signature = JSON.stringify(load)
      if (this.outfits.get(key) !== signature) {
        this.outfits.set(key, signature)
        h.growth.gear = load.slots.map(([slot, id, tier, plus]) => ({
          slot,
          id,
          tier,
          plus,
          level: h.level,
          worn: true,
        }))
        h.armor = h.growth.gear.some((g) => g.slot === 1)
        h.cloak = h.growth.gear.some((g) => g.slot === 3)
        h.charm = h.growth.gear.some((g) => g.slot === 4)
        h.riding =
          Number.isInteger(load.mount) && load.mount >= 0 && load.mount < roster.length ? load.mount : -1
        h.flying = h.riding >= 6
      }
    } else if (!this.outfits.has(key)) {
      const gear = h.growth.gear[0]
      gear.plus = Number.isInteger(meta.weaponEnhancement)
        ? Math.max(0, Math.min(10, meta.weaponEnhancement))
        : 0
      gear.tier = Number(String(meta.weaponTemplateId).match(/-([0-4])$/)?.[1] ?? 0)
      gear.worn = !!meta.weaponTemplateId
    }
    h.equipped =
      Number.isInteger(meta.activeMountId) && meta.activeMountId >= 0 && meta.activeMountId < 10
        ? meta.activeMountId
        : -1

    if (!this.remotes.has(key)) this.beats.set(key, performance.now())
    if (
      !this.samples.has(key) &&
      'position' in meta &&
      Array.isArray(meta.position) &&
      meta.position.length === 8 &&
      meta.position.every(Number.isFinite)
    ) {
      const v = meta.position
      h.flying = v[5] === 2
      h.riding = Number.isInteger(v[6]) && v[6] >= 0 && v[6] < roster.length ? v[6] : -1
      h.hp = ((h.remoteMaxHP ?? derived(h).hp) * Math.max(0, Math.min(100, v[7]))) / 100
      h.x = v[1] / 100
      h.y = v[2] / 100
      h.z = v[3] / 100
      h.yaw = v[4] / 1000
    }
    this.remotes.set(key, h)
    return h
  }
  private subscribe() {
    const sdk = this.store.sdk
    const main = (this.main = sdk.channel(mainTopic, {
      config: { private: true, presence: { key: this.id }, broadcast: { self: false } },
    }))
    const sync = () => {
      const prior = this.seen
      const state = main.presenceState<ReturnType<typeof presence>>()
      this.seen = presentPlayers(state)
      for (const entries of Object.values(state)) {
        for (const meta of entries) {
          this.register(meta)
        }
      }
      for (const key of prior) if (!this.seen.has(key)) this.forget(key)
    }
    main
      .on('presence', { event: 'sync' }, sync)
      .on('presence', { event: 'join' }, ({ newPresences }) => {
        for (const m of newPresences) this.register(m as unknown as ReturnType<typeof presence>)
      })
      .on('presence', { event: 'leave' }, () => queueMicrotask(sync))
      .on('broadcast', { event: 'avatar_update' }, ({ payload }) => {
        if (payload?.id === payload?.meta?.charId) this.register(payload?.meta)
      })
      .on('broadcast', { event: 'move' }, ({ payload }) => {
        const h =
            payload?.meta && payload.meta.charId === payload.id
              ? this.register(payload.meta)
              : this.remotes.get(payload?.id),
          p = payload?.p
        if (
          !h ||
          !Array.isArray(p) ||
          p.length !== 8 ||
          !p.every(Number.isFinite) ||
          Math.max(...p.slice(1, 4).map(Math.abs)) > 200000
        )
          return
        let history = this.samples.get(h.id)
        if (!history || Math.hypot(h.x - p[1] / 100, h.z - p[3] / 100, h.y - p[2] / 100) > 12) {
          history = new Samples()
          this.samples.set(h.id, history)
          h.x = p[1] / 100
          h.y = p[2] / 100
          h.z = p[3] / 100
        }
        this.beats.set(h.id, performance.now())
        history.push(performance.now(), p)
        h.flying = p[5] === 2
        h.speed = p[5] ? 6 : 0
        h.riding = Number.isInteger(p[6]) && p[6] >= 0 && p[6] < roster.length ? p[6] : -1
        h.hp =
          h.remoteMaxHP && Number.isFinite(payload.hp)
            ? Math.max(0, Math.min(h.remoteMaxHP, payload.hp))
            : ((h.remoteMaxHP ?? derived(h).hp) * Math.min(100, Math.max(0, p[7]))) / 100
        if (h.room !== this.hero?.room) return
        if (h.room) {
          if (Number.isSafeInteger(payload.damage) && payload.damage >= 0 && payload.damage <= 1000000)
            this.damage.set(h.id, payload.damage)
          const r = payload.room
          if (
            this.host === h.id &&
            r &&
            [1, 2, 3].includes(r.phase) &&
            [1, 2, 3].includes(r.stage) &&
            Array.isArray(r.foes) &&
            r.foes.length <= 12 &&
            r.foes.every(
              (row: unknown) =>
                Array.isArray(row) &&
                row.length === 4 &&
                row.every((x) => Number.isFinite(x) && Math.abs(x) < 100000),
            )
          ) {
            this.encounterSample = {
              at: performance.now(),
              id: h.room,
              stage: r.stage,
              phase: r.phase,
              foes: r.foes,
            }
          }
        }
        if (Array.isArray(payload.effects))
          for (const e of payload.effects.slice(0, 8)) {
            if (e && Number.isInteger(e.skill) && e.skill >= 0 && e.skill <= 7 && this.effects.length < 64)
              this.effects.push({
                actor: h.id,
                skill: e.skill,
                stage: [1, 2, 3].includes(e.stage) ? e.stage : 1,
                target: typeof e.target === 'string' ? e.target : undefined,
              })
          }
        // A peer can animate a pull but cannot credit damage or loot locally.
        if (!h.room && Array.isArray(payload.mobs))
          for (const row of payload.mobs.slice(0, 6)) {
            if (!Array.isArray(row) || row.length !== 4 || !row.slice(1).every(Number.isFinite)) continue
            const f = this.realm.foes.find((m) => m.id === row[0])
            if (
              f &&
              f.hp &&
              (!f.aggroTargetId || f.aggroTargetId === h.id) &&
              Math.hypot(f.home.x - row[1], f.home.z - row[2]) < 42
            ) {
              this.observed.set(f.id, {
                x: row[1],
                z: row[2],
                hp: Math.max(0, Math.min(f.max, row[3])),
                aggroTargetId: h.id,
                until: performance.now() + 1200,
              })
            }
          }
      })
      .on('broadcast', { event: 'chat' }, ({ payload }) => this.chat(payload))
      .on('broadcast', { event: 'raid' }, ({ payload }) => {
        if (this.remotes.has(payload?.id)) this.remoteRaid = payload.live === true
      })
      .subscribe((state) => {
        this.available = state === 'SUBSCRIBED'
        if (this.available) this.presenceKey = ''
        if (!this.stopped && !this.paused && this.hero)
          this.status(this.available ? 'Online' : 'Reconnecting')
      })
    this.tell = sdk
      .channel('windreach:tell:' + this.id, { config: { private: true } })
      .on('broadcast', { event: 'chat' }, ({ payload }) => this.incoming(payload))
      .on('broadcast', { event: 'receipt' }, ({ payload }) => this.outbox.get(payload?.key)?.(''))
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') void this.resumeMail()
      })
    this.inbox = sdk
      .channel('windreach:inbox:' + this.id, { config: { private: true } })
      .on('broadcast', { event: 'sync' }, () => {
        this.sync = true
        this.urgent = true
      })
      .subscribe()
  }
  private observed = new Map<
    string,
    { x: number; z: number; hp: number; aggroTargetId: string; until: number }
  >()
  private party: string[] = []
  private chat(payload: { id: string; text: string; name?: string }) {
    const name = this.remotes.get(payload?.id)?.name ?? payload?.name
    if (validName(name) && typeof payload.text === 'string' && payload.id !== this.id)
      this.receive({ type: 'chat', name, text: payload.text.slice(0, 160) })
  }
  private friends: string[] = []
  private received = new Set<string>()
  private outbox = new Map<string, (reason: string) => void>()
  private async mailbox(body: object) {
    const response = await this.post({ id: this.id, ...body }, false)
    if (!response.ok)
      throw Error(
        response.status === 401
          ? 'Sign in again'
          : response.status === 400
            ? 'Check the nickname and message'
            : 'Realm unavailable',
      )
    return response.json()
  }
  private async resumeMail() {
    try {
      const { messages, receipts } = await this.mailbox({ mail: 'resume' })
      for (const { key } of receipts) this.outbox.get(key)?.('')
      for (const m of messages) this.incoming(m)
    } catch {
      if (!this.stopped)
        this.receive({ type: 'chat', name: 'Realm', text: 'Could not restore recent messages' })
    }
  }
  private incoming(m: { party?: boolean; key: string; name: string; id: string; text: string }) {
    if (this.stopped || !m?.key || !validName(m.name) || typeof m.text !== 'string') return
    if (!this.received.has(m.key)) {
      this.received.add(m.key)
      if (this.received.size > 256) this.received.delete(this.received.values().next().value!)
      this.receive({
        type: 'chat',
        lane: m.party ? 'Party' : 'Whisper',
        name: m.name,
        peer: m.name,
        text: m.text,
      })
    }
    const acknowledge = () => this.mailbox({ mail: 'ack', key: m.key })
    void acknowledge().catch(async () => {
      if (!this.stopped)
        await acknowledge().catch(() =>
          this.receive({ type: 'chat', name: 'Realm', text: 'Message received, receipt unavailable' }),
        )
    })
  }
  private async sendMail(
    name: string,
    to: string,
    text: string,
    key: string = crypto.randomUUID(),
    party = false,
  ) {
    if (this.outbox.has(key)) return
    if (!party && !validName(to)) {
      this.receive({
        type: 'chat',
        lane: 'Whisper',
        name,
        peer: to,
        key,
        text,
        delivery: 'Invalid nickname',
      })
      return
    }
    const known = [...this.remotes.values()].map((h) => h.name).concat(this.friends, this.party)
    let peer = known.find((n) => n.toLowerCase() === to.toLowerCase()) ?? to
    const show = (delivery: string) => {
      if (!this.stopped)
        this.receive({ type: 'chat', lane: party ? 'Party' : 'Whisper', name, peer, key, text, delivery })
    }
    show('Sending…')
    const timer = setTimeout(() => finish('No receipt · offline or reconnecting'), 16000)
    const finish = (reason: string) => {
      if (!this.outbox.delete(key)) return
      clearTimeout(timer)
      show(reason)
    }
    this.outbox.set(key, finish)
    try {
      const result = await this.mailbox({ mail: party ? 'party' : 'send', key, to: peer, text })
      peer = result.peer ?? peer
      if (result.error || result.delivered) finish(result.error ?? '')
    } catch (e) {
      finish(
        e instanceof Error &&
          ['Sign in again', 'Realm unavailable', 'Check the nickname and message'].includes(e.message)
          ? e.message
          : 'Network error',
      )
    }
  }
  private say(text: string, key?: string) {
    const h = this.hero
    if (!h || !text.trim()) return
    const match = /^\/w\s+(\w+)\s+(.+)/i.exec(text)
    if (match) return void this.sendMail(h.name, match[1], match[2].slice(0, 160), key)
    if (/^\/p /i.test(text)) return void this.sendMail(h.name, '', text.slice(3, 163), key, true)
    if (!this.available || /^\/[wpr]\b/i.test(text)) return
    const payload = { id: h.id, name: h.name, text: text.slice(0, 160) }
    void this.main?.send({ type: 'broadcast', event: 'chat', payload })
    this.receive({ type: 'chat', name: h.name, text: payload.text })
  }
  private join(room: string) {
    if (room === this.room) return
    if (this.zone) void this.store.sdk.removeChannel(this.zone)
    this.room = room
    this.damage.clear()
    this.encounterSample = undefined
    this.zone = undefined
    if (!room) return
    this.zone = this.store.sdk
      .channel(roomTopic(room), { config: { private: true } })
      .on('broadcast', { event: 'sync' }, ({ payload }) => {
        if (payload?.room?.id !== this.room) return
        const current = this.realm.encounters.rooms.get(room)
        if (!current) return
        if (payload.room.won !== current.won || payload.room.stage !== current.stage) {
          this.sync = true
          this.urgent = true
        } else {
          current.rolls = payload.room.rolls
          current.winner = payload.room.winner
          current.hazards = payload.room.hazards
          current.phase = payload.room.phase
          current.lootTime = payload.room.lootTime
        }
      })
      .subscribe()
  }
  send(m: Command) {
    if (this.paused || this.stopped) return
    if (m.type === 'move') {
      this.motion = m.motion
      this.moving = !!(m.motion.x || m.motion.z || m.motion.lift)
      return
    }
    if (m.type === 'join' || !this.hero) return
    if (m.type === 'chat') {
      this.say(m.text, m.key)
      return
    }
    if (
      m.type === 'act' &&
      (typeof m.action === 'number' ||
        ['mountSkill', 'gather', 'collect', 'manualLoot', 'autoLoot'].includes(m.action))
    ) {
      if (this.acts.length < 16) this.acts.push(m)
    } else if (this.commands.length < 24) {
      this.commands.push(m)
      this.urgent = true
    }
  }
  get remainder() {
    return Math.min(0.025, this.time)
  }
  sample(dt: number) {
    if (this.stopped || this.paused || document.hidden) return
    const now = performance.now(),
      h = this.hero
    if (h) {
      if (this.steps < 1250) this.time += dt
      const level = h.level,
        patrols = h.patrols,
        awaitingTrail = h.awaitingTrail,
        straps = h.straps,
        quest = h.quest,
        room = this.realm.encounters.room(h),
        won = room?.won,
        stage = room?.stage
      while (this.time >= 0.025 && this.steps < 1250) {
        this.time -= 0.025
        const acts = this.acts.splice(0),
          m = this.motion
        for (const a of acts) this.realm.act(this.id, a.action, a.lock)
        this.realm.inputs.set(this.id, m)
        this.realm.step(0.025)
        const prev = this.runs.at(-1)
        if (prev && !acts.length && sameMotion(prev[1], m)) prev[0]++
        else this.runs.push([1, { ...m }, acts])
        this.steps++
      }
      if (
        h.quest !== quest ||
        h.patrols !== patrols ||
        (h.awaitingTrail && !awaitingTrail) ||
        (h.straps === 3 && straps !== 3)
      ) {
        h.validatingQuest = true
        this.urgent = true
      }
      if (h.level !== level || h.quest !== quest || room?.won !== won || room?.stage !== stage)
        this.urgent = true
      const frame = this.realm.forPlayer(this.realm.snapshot(), h)
      if (frame.encounters) {
        if (this.ready && this.ready.time > 0) {
          this.ready.time -= dt
          frame.encounters.check = this.ready
        }
        if (this.remoteRaid && !h.room) frame.encounters.live = true
      }
      if (!h.room && this.observed.size)
        frame.foes = frame.foes.map((f) => {
          const o = this.observed.get(f.id)
          if (!o || o.until < now || f.aggroTargetId === this.id || !f.hp) return f
          return { ...f, ...o }
        })
      for (const [key, at] of this.beats) if (now - at > 20000) this.forget(key)
      this.online = this.available ? this.seen.size : 0
      for (const other of this.remotes.values())
        if (other.room === h.room) {
          this.samples.get(other.id)?.sample(now, other)
          frame.heroes.push(other)
        }
      // The host projects shared visuals only. Never feed peer HP or DPS back
      // into the validation journal or use it to determine a victory.
      if (room && frame.encounters?.room) {
        const ids = [h.id, ...frame.heroes.filter((o) => o !== h).map((o) => o.id)]
        this.host = elect(ids, room.raid ? undefined : this.leader) ?? h.id
        const ui = frame.encounters.room
        ui.scores = room.scores.map((s) => ({ ...s, damage: this.damage.get(s.id) ?? s.damage }))
        const peer = this.encounterSample
        if (
          this.host !== h.id &&
          peer?.id === room.id &&
          now - peer.at < 850 &&
          peer.stage === room.stage
        ) {
          ui.phase = peer.phase
          frame.foes = frame.foes.map((f, i) => {
            const p = peer.foes[i]
            return p ? { ...f, x: p[0], z: p[1], hp: Math.max(0, Math.min(f.max, p[2])), yaw: p[3] } : f
          })
        }
      }
      for (const e of frame.events)
        if (e.actor === h.id && e.skill >= 0 && !e.damageOnly && this.outgoing.length < 8)
          this.outgoing.push({ actor: h.id, skill: e.skill, target: e.target, stage: e.stage })
      frame.events.push(...this.effects.splice(0))
      this.receive({ type: 'state', tick: ++this.tick, ack: this.seq, data: frame })
      if (this.available && this.main) {
        if (
          this.cadence.due(
            now,
            this.moving || !!h.speed || !!h.vy || !!this.outgoing.length || !!h.recovery || !!h.room,
          )
        ) {
          const mobs = this.realm.foes
            .filter((f) => f.aggroTargetId === h.id)
            .slice(0, 6)
            .map((f) => [f.id, +f.x.toFixed(2), +f.z.toFixed(2), f.hp])
          void this.main.send({
            type: 'broadcast',
            event: 'move',
            payload: {
              id: h.id,
              meta: presence(h),
              hp: h.hp,
              p: wire(h, Date.now()),
              effects: this.outgoing.splice(0),
              mobs,
              damage: room?.scores.find((s) => s.id === h.id)?.damage,
              room:
                room && this.host === h.id
                  ? {
                      stage: room.stage,
                      phase: room.phase,
                      foes: room.foes.map((f) => [
                        +f.x.toFixed(2),
                        +f.z.toFixed(2),
                        f.hp,
                        +f.yaw.toFixed(3),
                      ]),
                    }
                  : undefined,
            },
          })
        }
        if (now >= this.refreshPresence) {
          this.refreshPresence = now + 250
          const meta = presence(h),
            key = JSON.stringify(meta)
          if (key !== this.presenceKey || now >= this.pingAt) {
            if (key !== this.presenceKey)
              void this.main.send({
                type: 'broadcast',
                event: 'avatar_update',
                payload: { id: h.id, meta: { ...meta, position: wire(h, Date.now()) } },
              })
            this.presenceKey = key
            this.pingAt = now + 15000
            void this.main.track({ ...meta, position: wire(h, Date.now()) }).then((res) => {
              if (res === 'ok') this.ping = Math.round(performance.now() - now)
              else this.pingAt = Math.min(this.pingAt, performance.now() + 2000)
            })
          }
        }
      }
    }
    if (
      !this.scheduled &&
      !this.busy &&
      now >= this.next &&
      (this.pending ||
        this.urgent ||
        now - this.last >= 25000 ||
        // Changing aim can produce one run per tick. Count ticks, not turns,
        // so fighting uses the same 25s save interval as walking.
        this.steps >= 1100)
    ) {
      this.scheduled = true
      setTimeout(() => {
        this.scheduled = false
        if (!document.hidden) void this.poll()
      }, 0)
    }
  }
  private refreshPresence = 0
  private outgoing: Effect[] = []
  private checkpointProgress = ''
  private progress(h: Hero) {
    return [
      h.quest,
      h.progress,
      h.trail,
      h.awaitingTrail,
      h.straps,
      h.sky,
      h.bridle,
      h.level,
      h.patrols,
      h.patrolActive,
      h.claimedQuestIds,
      h.journal?.stage,
      h.journal?.count,
      h.journal?.accepted,
      h.journal?.Daily.counts.kills,
      h.journal?.Weekly.counts.elites,
      h.journal?.Monthly.counts.kills,
      h.journal?.Monthly.counts.elites,
      h.journal?.Monthly.counts.archon,
      h.journal?.Weekly.counts.kills,
    ].join('/')
  }
  private input(): Input {
    this.checkpointProgress = this.hero ? this.progress(this.hero) : ''
    const runs = this.runs
    this.runs = []
    this.steps = 0
    const input: Input = {
      id: this.id,
      session: this.session,
      version: this.store.version,
      seq: ++this.seq,
      motion: still(),
      runs,
      commands: this.commands.splice(0, 12),
      sync: this.sync || (this.party.length > 1 && !!this.hero?.validatingQuest && this.hero.quest === 7),
      flush: true,
    }
    this.sync = false
    if (this.hero)
      try {
        input.auto = JSON.parse(localStorage['assist:' + this.id] || '{}')
      } catch {
        /* Ignore invalid preferences. */
      }
    return input
  }
  private async post(body: object, keepalive: boolean) {
    const data = JSON.stringify(body)
    // Browsers reject keepalive request bodies over 64 KiB, even for
    // visibility changes where the tab remains alive.
    return fetch(this.store.url.replace(/\/$/, '') + '/functions/v1/realm', {
      method: 'POST',
      keepalive: keepalive && new TextEncoder().encode(data).length <= 64000,
      headers: {
        apikey: this.store.key,
        Authorization: 'Bearer ' + this.jwt,
        'Content-Type': 'application/json',
      },
      body: data,
      signal: AbortSignal.timeout(8500),
    })
  }
  private async poll() {
    if (
      this.stopped ||
      this.busy ||
      this.paused ||
      (performance.now() < this.next && (!this.force || this.failures))
    )
      return
    const revision = ++this.stateRevision
    this.busy = true
    const now = performance.now()
    this.urgent = false
    try {
      if (!this.jwt) await this.wake()
      if (this.stopped) return
      if (!this.jwt) throw Error('No session')
      // Only intent runs go over the wire. Keep the prediction and server profile canonical.
      if (this.hero) sanitizeEquipment(this.hero)
      const pending = (this.pending ??= this.input())
      const closing = this.force || document.hidden
      this.force = false

      const response = await this.post(pending, closing)
      if (this.stopped) return
      if (!response.ok) {
        const detail = await response.text()
        if (this.stopped) return
        if (/23505|idx_equipped_one/.test(detail)) return this.pause()
        if (response.status === 401 && !this.renewed) {
          this.renewed = true
          await this.store.sdk.auth.refreshSession()
          throw Error('Refresh session')
        }
        // A pagehide save can commit between roster fetch and first lease acquisition.
        if (response.status === 409 && !this.hero && !this.renewed) {
          this.renewed = true
          const entry = await this.store.current(this.id)
          pending.version = entry.version
          throw Error('Refresh lease')
        }
        if (response.status < 500 && response.status !== 429 && response.status !== 408) return this.pause()
        throw Error('Temporary realm failure')
      }
      const reply: Reply = await response.json()
      if (this.stopped || revision !== this.stateRevision || this.session !== pending.session) return
      if (
        !Number.isSafeInteger(reply.version) ||
        reply.version < this.store.version ||
        !reply.frame.heroes.some((v) => v.id === this.id)
      )
        return this.pause()
      this.renewed = false
      this.pending = undefined
      this.failures = 0
      this.next = performance.now() + 100
      this.last = now
      this.store.version = reply.version
      const server = reply.frame.heroes.find((v) => v.id === this.id)!
      const initial = !this.hero,
        transition =
          initial ||
          pending.commands.some(
            (c) => c.type === 'act' && (c.action === 'unstuck' || c.action === 'return'),
          ) ||
          this.hero!.room !== server.room ||
          this.hero!.resetSeq !== server.resetSeq
      if (initial) this.receive({ type: 'hello', id: this.id, token: this.id })
      // The response covers only the journal prefix sent by input(). Keep
      // advances made during the round trip until their own validation.
      const ahead = !transition && this.steps > 0 && this.progress(this.hero!) !== this.checkpointProgress
      if (transition) {
        this.realm = new Realm()
        this.realm.predicting = true
        sanitizeEquipment(server)
        this.hero = server
        this.realm.heroes.set(this.id, server)
        this.realm.inputs.set(this.id, still())
        this.join(server.room)
      } else {
        // Ride in the collection is a server command. Unlike F it has no
        // predicted movement to carry the new mount into the local simulation.
        if (pending.commands.some((c) => c.type === 'act' && c.action === 'summon')) {
          const local = this.hero!
          const { riding, flying, castMount, castTime, radiance } = server
          Object.assign(local, { riding, flying, castMount, castTime, radiance })
          local.cds[6] = server.cds[6]
          if (flying) {
            local.y = server.y
            local.vy = server.vy
            local.speed = server.speed
          }
        }
        if (!ahead) {
          const local = this.hero!
          if (local.awaitingTrail && server.trail !== 3) {
            // Resume navigation from the last position validated by the server.
            const { x, y, z, riding, flying, speed, vy } = server
            Object.assign(local, { x, y, z, riding, flying, speed, vy })
          }
          if (local.awaitingTrail && server.trail === 3 && !pending.commands.length)
            this.effects.push(
              ...reply.frame.events.filter(
                (e) => e.actor === this.id && e.message?.startsWith('Saddle Up complete'),
              ),
            )
          local.awaitingTrail = false
          replaceProfile(local, profile(server))
          this.hero!.validatingQuest = false
        } else this.urgent = true
      }
      this.leader = reply.host ?? ''
      this.ready = reply.frame.encounters?.check
      if (reply.instance) {
        for (const ally of reply.instance.allies) {
          const index = reply.instance.scores.findIndex((s) => s.id === ally.id)
          if (index >= 0) reply.instance.scores[index] = ally
        }
        const r = { ...reply.instance, summary: new Map(reply.instance.summary) }
        this.realm.encounters.rooms.set(r.id, r)
        this.realm.encounters.raid = r.raid && !r.won ? r : undefined
        if (r.raid) {
          this.remoteRaid = !r.won
          void this.main?.send({ type: 'broadcast', event: 'raid', payload: { id: this.id, live: !r.won } })
        }
      } else if (!ahead) {
        for (const f of reply.frame.foes) {
          const target = this.realm.foes.find((v) => v.id === f.id)
          if (target) Object.assign(target, f)
        }
      }
      if (transition || pending.commands.length) this.effects.push(...reply.frame.events)
      for (const msg of reply.messages)
        if (
          msg.type !== 'roster' ||
          pending.sync ||
          pending.commands.some((c) => c.type !== 'act') ||
          initial
        ) {
          if (msg.type === 'roster') {
            this.party = msg.data.party.map((p) => p.name)
            this.friends = msg.data.friends
          }
          this.receive(msg)
        }
      if (this.commands.length || this.sync) this.urgent = true
      if (this.available) this.status('Online')
    } catch {
      if (this.stopped) return
      if (!this.available || this.failures > 0) this.status('Reconnecting')
      if (++this.failures > 5) return this.pause()
      this.next =
        performance.now() + Math.min(30000, 1000 * 2 ** (this.failures - 1) * (1 + Math.random() * 0.3))
    } finally {
      this.busy = false
      if (this.force && !this.pending && !this.stopped && !this.paused) {
        if (this.steps || this.commands.length || this.acts.length) void this.poll()
        else this.force = false
      }
    }
  }
  flush() {
    if (this.stopped || this.paused || !this.hero || !this.jwt) return
    if (!this.pending && !this.steps && !this.commands.length && !this.acts.length) return
    this.force = true
    this.urgent = true
    if (!this.busy) void this.poll()
  }
  close() {
    if (this.stopped) return
    this.stopped = true
    this.stateRevision++
    this.controller.abort()
    for (const channel of [this.main, this.inbox, this.tell, this.zone])
      if (channel) void this.store.sdk.removeChannel(channel)
    for (const finish of this.outbox.values()) finish('Disconnected')
    this.samples.clear()
  }
}

function sameMotion(a: Motion, b: Motion) {
  return (
    a.x === b.x &&
    a.z === b.z &&
    a.yaw === b.yaw &&
    a.face === b.face &&
    a.pitch === b.pitch &&
    a.lift === b.lift &&
    a.manual === b.manual &&
    a.fast === b.fast
  )
}
