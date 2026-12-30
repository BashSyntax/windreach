import { invalidInvite } from '../src/entities.ts'
import { negotiate, exchange, type Deal } from '../src/trade.ts'
import { registry } from './characters.ts'
import { Community } from '../src/community.ts'
import { WebSocketServer, WebSocket } from 'ws'
import type { Server } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { Realm, profile, skills, extras } from '../src/game.ts'
import type { Command, ServerMessage } from '../src/game.ts'
import { clamp, distance } from '../src/world/land.ts'

type Peer = {
  motionAt: number
  id: string
  token: string
  ack: number
  chat: number
  budget: number
  saved: string
}
const names = ['Kael', 'Liora', 'Thane', 'Ember', 'Arin', 'Nyra', 'Rowan', 'Orla']
export function host(server: Server, directory = process.env.REALM_DIR || '.realm', realm = new Realm()) {
  mkdirSync(directory, { recursive: true })
  const db = new DatabaseSync(directory + '/characters.sqlite')
  db.exec('CREATE TABLE IF NOT EXISTS profiles(token TEXT PRIMARY KEY, data TEXT NOT NULL)')
  const characters = registry(db)
  const save = db.prepare('INSERT OR REPLACE INTO profiles(token,data) VALUES(?,?)')
  let count = Number(db.prepare('SELECT COUNT(*) AS n FROM profiles').get()!.n)
  const wss = new WebSocketServer({ noServer: true, maxPayload: 3072 })
  const trades: Deal[] = []
  const social = new Community()
  db.exec('CREATE TABLE IF NOT EXISTS friends(name TEXT PRIMARY KEY, data TEXT NOT NULL)')
  const saveFriends = db.prepare('INSERT OR REPLACE INTO friends(name,data) VALUES(?,?)')
  for (const row of db.prepare('SELECT * FROM friends').all())
    social.friends.set(String(row.name), new Set(JSON.parse(String(row.data))))
  social.changed = () => {
    for (const [name, set] of social.friends) saveFriends.run(name, JSON.stringify([...set]))
  }
  const rosters = new WeakMap<WebSocket, string>()
  social.emit = (name, event) => {
    for (const [ws, p] of peers) if (realm.heroes.get(p.id)?.name === name) send(ws, event)
  }
  realm.encounters.party = (name) => social.parties.get(name) ?? [name]
  const peers = new Map<WebSocket, Peer>()
  let tick = 0
  function send(ws: WebSocket, msg: ServerMessage) {
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 131072) ws.send(JSON.stringify(msg))
  }
  function persist(peer: Peer) {
    const hero = realm.heroes.get(peer.id)
    if (!hero) return
    const data = JSON.stringify({ version: 2, profile: profile(hero) })
    if (data !== peer.saved) {
      save.run(peer.token, data)
      peer.saved = data
    }
  }
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/realm') return
    if (
      !req.headers.host ||
      !['https://', 'http://'].some((s) => req.headers.origin === s + req.headers.host)
    )
      return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  })
  wss.on('connection', (ws) => {
    const peer: Peer = { motionAt: 0, id: randomUUID(), token: '', ack: 0, chat: -1, budget: 60, saved: '' }
    const timeout = setTimeout(() => {
      if (!peer.token) ws.close()
    }, 8000)
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      clearTimeout(timeout)
      persist(peer)
      const h = realm.heroes.get(peer.id)
      if (h) social.leave(h.name)
      const index = trades.findIndex((t) => t.ids.includes(peer.id))
      if (index >= 0) {
        const [deal] = trades.splice(index, 1)
        for (const [socket, p] of peers)
          if (p !== peer && deal.ids.includes(p.id))
            send(socket, { type: 'tradeState', message: 'Trade cancelled · Partner left' })
      }
      peers.delete(ws)
      realm.leave(peer.id)
    })
    ws.on('message', (raw) => {
      if (--peer.budget < 0) return
      let m: Command
      try {
        m = JSON.parse(raw.toString())
      } catch {
        return
      }
      if (!m || typeof m !== 'object') return
      if (!peer.token) {
        if (m.type !== 'join' || typeof m.token !== 'string') return
        if (m.token && [...peers.values()].some((p) => p.token === m.token))
          return ws.close(4001, 'Already online')
        let token = m.token
        if (!token) {
          do {
            const name =
              names[count % names.length] +
              (count < names.length ? '' : String(Math.floor(count / names.length) + 1))
            count++
            token = characters.create(name, 'Warrior') ?? ''
          } while (!token)
        }
        const stored = characters.registered(token)
        if (!stored) return ws.close(4002, 'Claim a nickname')
        peer.token = token
        const hero = realm.join(peer.id, stored)
        social.people.set(hero.name, hero)
        peers.set(ws, peer)
        persist(peer)
        send(ws, { type: 'hello', id: peer.id, token: peer.token })
        return
      }
      if (m.type === 'move' && m.motion && Number.isSafeInteger(m.seq) && m.seq > peer.ack) {
        const { x, z, lift, yaw, fast } = m.motion
        if (![x, z, lift, yaw].every(Number.isFinite)) return
        peer.ack = m.seq
        peer.motionAt = realm.time
        realm.inputs.set(peer.id, {
          manual: m.motion.manual === true,
          x: clamp(x, -1, 1),
          z: clamp(z, -1, 1),
          pitch: Number.isFinite(m.motion.pitch) ? clamp(m.motion.pitch!, -1, 1) : 0,
          lift: clamp(lift, -1, 1),
          yaw: yaw % (2 * Math.PI),
          fast: !!fast,
          face: Number.isFinite(m.motion.face) ? m.motion.face! % (2 * Math.PI) : undefined,
        })
      }
      if (
        m.type === 'party_invite' ||
        m.type === 'party_invite_response' ||
        m.type === 'friend_request' ||
        m.type === 'friend_request_response' ||
        m.type === 'manage'
      ) {
        if (m.type === 'party_invite' && !social.people.has(m.to))
          return realm.message(realm.heroes.get(peer.id)!, invalidInvite)
        social.command(realm.heroes.get(peer.id)!.name, m)
      }
      if (m.type === 'trade') {
        const h = realm.heroes.get(peer.id)!,
          other = [...realm.heroes.values()].find((p) => p.name === m.to)
        const result = negotiate(trades, h, other, m, Date.now())
        if (result.swap) {
          const people = result.swap.ids.map((id) => realm.heroes.get(id)!)
          const owners = people.map((h) => [...peers.values()].find((p) => p.id === h.id)!)
          const backup = people.map((h) => structuredClone(profile(h)))
          db.exec('begin immediate')
          try {
            exchange(people, result.swap)
            for (const owner of owners) persist(owner)
            db.exec('commit')
          } catch {
            db.exec('rollback')
            people.forEach((v, i) => {
              Object.assign(v, backup[i])
              owners[i].saved = ''
            })
            result.message = 'Trade failed'
          }
        }
        for (const [socket, p] of peers)
          if (p === peer || (result.both && p.id === other?.id))
            send(socket, { type: 'tradeState', deal: result.deal, message: result.message })
      }
      if (m.type === 'act') {
        const a = m.action
        if (a === 'buyBatch') {
          const hero = realm.heroes.get(peer.id)!
          const order = typeof m.lock === 'string' && m.lock.length <= 512 ? m.lock : ''
          const backup = structuredClone(hero)
          const eventCount = realm.events.length
          try {
            realm.act(peer.id, a, order)
            // SQLite commits the complete profile in one statement before the next broadcast.
            persist(peer)
          } catch {
            Object.assign(hero, backup)
            realm.events.length = eventCount
            realm.events.push({
              actor: peer.id,
              skill: -1,
              purchase: { order, ok: false },
              message: 'Purchase could not be saved',
            })
          }
          return
        }
        if (
          (typeof a === 'number' && Number.isInteger(a) && a >= 0 && a < skills.length) ||
          extras.some((k) => k === a)
        )
          realm.act(peer.id, a, typeof m.lock === 'string' ? m.lock : '')
      }
      if (m.type === 'chat' && typeof m.text === 'string') {
        const party = /^\/p /i.test(m.text.trim())
        if (realm.time - peer.chat < 0.65 && party)
          return send(ws, {
            type: 'chat',
            lane: 'Party',
            name: realm.heroes.get(peer.id)!.name,
            key: m.key ?? randomUUID(),
            text: m.text.trim().slice(3, 163),
            delivery: 'Slow down',
          })
        if (realm.time - peer.chat < 0.65)
          return send(ws, { type: 'chat', name: 'Realm', text: 'Slow down · Try again' })
        peer.chat = realm.time
        const text = m.text.trim().slice(0, party ? 163 : 160)
        if (!text) return
        const name = realm.heroes.get(peer.id)!.name
        if (/^\/p /i.test(text)) {
          const group = social.parties.get(name)
          if (!group)
            return send(ws, { type: 'chat', name: 'Realm', lane: 'Party', text: 'Join a party first' })
          for (const [client, user] of peers)
            if (group.includes(realm.heroes.get(user.id)!.name))
              send(client, {
                type: 'chat',
                name,
                lane: 'Party',
                key: client === ws ? m.key : undefined,
                text: text.slice(3),
              })
        } else if (/^\/w /i.test(text)) {
          const recipient = [...peers.entries()]
            .sort((a, b) => realm.heroes.get(b[1].id)!.name.length - realm.heroes.get(a[1].id)!.name.length)
            .find(([, user]) =>
              text.toLowerCase().startsWith('/w ' + realm.heroes.get(user.id)!.name.toLowerCase() + ' '),
            )
          if (!recipient) {
            send(ws, {
              type: 'chat',
              name: 'Realm',
              lane: 'Whisper',
              text: 'Recipient is currently offline',
            })
            return
          }
          const to = realm.heroes.get(recipient[1].id)!.name
          send(recipient[0], {
            type: 'chat',
            name,
            lane: 'Whisper',
            peer: name,
            text: '[Whisper] ' + text.slice(to.length + 4),
          })
          send(ws, { type: 'chat', name, lane: 'Whisper', peer: to, text: text.slice(to.length + 4) })
        } else for (const client of peers.keys()) send(client, { type: 'chat', name, text })
      }
    })
  })
  const timer = setInterval(() => {
    if (!peers.size) return
    social.tick()
    realm.step(1 / 40)
    if (++tick % 2) return
    const snapshot = realm.snapshot()
    for (const [ws, peer] of peers) {
      peer.budget = Math.min(60, peer.budget + 3)
      const h = realm.heroes.get(peer.id)!
      if (realm.time - peer.motionAt > 0.35) {
        const input = realm.inputs.get(peer.id)!
        input.x = input.z = input.lift = 0
      }
      if (tick % 4 === 0) {
        const roster = {
            ...social.roster(h.name),
            peers: [...realm.heroes.values()]
              .filter((p) => p.id !== h.id)
              .map(({ id, name, x, z, level, role, room, hp }) => ({
                id,
                name,
                x: Math.round(x),
                z: Math.round(z),
                level,
                role,
                room,
                hp,
              })),
          },
          key = JSON.stringify(roster)
        if (rosters.get(ws) !== key) {
          send(ws, { type: 'roster', data: roster })
          rosters.set(ws, key)
        }
      }
      const frame = realm.forPlayer(snapshot, h)
      const near = (a: { x: number; z: number }) => distance(h, a) < 100
      const events = frame.events.filter(
        (e) =>
          e.actor === h.id ||
          (!e.message && (e.target === h.id || frame.heroes.some((p) => p.id === e.actor && near(p)))),
      )
      const data = {
        events,
        encounters: frame.encounters,
        foes: frame.foes.filter(near),
        nodes: frame.nodes.filter(near),
        heroes: frame.heroes
          .filter(near)
          .map((p) =>
            p === h
              ? p
              : { ...p, growth: { ...p.growth, pending: [], gear: p.growth.gear.filter((i) => i.worn) } },
          ),
      }
      send(ws, { type: 'state', tick, ack: peer.ack, data })
      persist(peer)
    }
  }, 25)
  timer.unref()
  server.once('close', () => {
    clearInterval(timer)
    for (const [ws, p] of peers) {
      persist(p)
      realm.leave(p.id)
      ws.terminate()
    }
    wss.close()
    db.close()
  })
  return characters.api
}
