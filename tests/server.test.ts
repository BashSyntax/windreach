import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { WebSocket } from 'ws'
import { town, distance } from '../src/world/land.ts'
import { host } from '../server/realm.ts'
import type { ServerMessage, Command } from '../src/game.ts'

test(
  'two live clients see a shared encounter, chat and a single saved quest reward',
  { timeout: 14000 },
  async () => {
    const { dir, connect, close } = await fixture()
    try {
      const db = new DatabaseSync(join(dir, 'characters.sqlite'))
      db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)').run(
        'first',
        JSON.stringify({ story: 2, name: 'Kael', level: 2 }),
      )
      db.close()
      const p = await connect('first'),
        q = await connect()
      const first = await p.next('state')
      assert.equal(first.data.heroes.length, 2)
      const rejection = new Promise<void>((resolve) => {
        const observe = (raw: WebSocket.RawData) => {
          const msg: ServerMessage = JSON.parse(raw.toString())
          if (
            msg.type === 'state' &&
            msg.data.events.some((e) => e.message === 'Cannot invite NPCs to a party')
          ) {
            p.socket.off('message', observe)
            resolve()
          }
        }
        p.socket.on('message', observe)
      })
      p.send({ type: 'party_invite', to: 'Bram' })
      await rejection
      const chat = q.next('chat')
      p.send({ type: 'chat', text: 'Ride out' })
      assert.equal((await chat).text, 'Ride out')
      const invite = q.next('party_invite')
      p.send({ type: 'party_invite', to: first.data.heroes.find((h) => h.id === q.id)!.name })
      const sent = (await invite).request
      const joined = p.next('party_invite_response')
      q.send({ type: 'party_invite_response', id: sent.id, reply: 'accept' })
      assert.equal((await joined).reply, 'accept')
      const privateChat = p.next('chat')
      const receiver = first.data.heroes.find((h) => h.id === p.id)!
      q.send({ type: 'chat', text: '/w ' + receiver.name + ' hello' })
      assert.equal((await privateChat).text, '[Whisper] hello')
      let seq = 0
      for (const goal of [{ x: 6, z: 0 }, town[0], town[1]]) {
        for (;;) {
          const here = (await p.next('state')).data.heroes.find((h) => h.id === p.id)!
          const reached = distance(here, goal) < 3
          p.send({
            type: 'move',
            seq: ++seq,
            motion: {
              yaw: Math.atan2(goal.x - here.x, here.z - goal.z),
              x: 0,
              z: reached ? 0 : 1,
              lift: 0,
              fast: true,
            },
          })
          if (reached) break
        }
        if (goal === town[0]) p.send({ type: 'act', action: 'elder' })
      }
      p.send({ type: 'act', action: 'lockGear', lock: '1,1' })
      p.send({ type: 'act', action: 'merchant' })
      p.send({ type: 'act', action: 'allocate', lock: '1,1,1,2' })
      p.send({ type: 'act', action: 'train', lock: '5,0' })
      p.send({ type: 'act', action: 'autoSkill', lock: '7,0' })
      const seen = q.next('state')
      p.send({ type: 'act', action: 6 })
      let state = await seen
      while (!state.data.heroes.find((h) => h.id === p.id)?.flying) state = await q.next('state')
      assert.equal(state.data.heroes.find((h) => h.id === p.id)?.riding, 8)
      assert.equal(state.data.heroes.find((h) => h.id === p.id)?.xp, 60)
      assert.equal(state.data.heroes.find((h) => h.id === q.id)?.xp, 0)
      assert.equal(state.data.heroes.find((h) => h.id === p.id)!.potions, 10)
      p.socket.close()
      await once(p.socket, 'close')
      const after = await connect(p.token)
      const next = await after.next('state')
      assert.equal(next.data.heroes.length, 2)
      const h = next.data.heroes.find((h) => h.id === after.id)!
      assert.deepEqual(h.growth.stats, [1, 1, 1, 2])
      assert.equal(h.growth.ranks[5], 1)
      assert.ok(!h.growth.allowed.includes(7))
      assert.equal(h.gold, 25)
      assert.equal(h.growth.gear[0].locked, true)
      assert.equal(h.xp, 60)
      assert.equal(h.quest, 1)
      assert.equal(h.flying, false)
      after.send({ type: 'act', action: 6 })
      const updated = await after.next('state')
      assert.equal(updated.data.heroes.find((h) => h.id === after.id)!.xp, 60)
    } finally {
      await close()
    }
  },
)
async function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'windreach-test-'))
  const server = createServer()
  host(server, dir)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const a = server.address()
  if (!a || typeof a === 'string') throw new Error('Expected TCP address')
  const addr = '127.0.0.1:' + a.port
  const clients: WebSocket[] = []
  async function connect(token = '') {
    const socket = new WebSocket('ws://' + addr + '/realm', { origin: 'http://' + addr })
    clients.push(socket)
    const send = (m: Command) => socket.send(JSON.stringify(m))
    async function next<K extends ServerMessage['type']>(type: K) {
      for (;;) {
        const [raw] = await once(socket, 'message')
        const msg: ServerMessage = JSON.parse(raw.toString())
        if (msg.type === type) return msg as Extract<ServerMessage, { type: K }>
      }
    }
    await once(socket, 'open')
    send({ type: 'join', token })
    const hello = await next('hello')
    return { socket, send, next, ...hello }
  }
  return {
    dir,
    connect,
    async close() {
      for (const c of clients) c.terminate()
      await new Promise<void>((resolve) => server.close(() => resolve()))
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
test(
  'LAN party shares ready check, isolated Vault and synchronized raid scores',
  { timeout: 12000 },
  async () => {
    const { dir, connect, close } = await fixture()
    try {
      const db = new DatabaseSync(join(dir, 'characters.sqlite'))
      for (const name of ['Kael', 'Luna'])
        db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)').run(
          name,
          JSON.stringify({ story: 2, name, level: 8 }),
        )
      db.close()
      const a = await connect('Kael'),
        b = await connect('Luna'),
        c = await connect()
      const invite = b.next('party_invite')
      a.send({ type: 'party_invite', to: 'Luna' })
      const joined = a.next('party_invite_response')
      b.send({ type: 'party_invite_response', id: (await invite).request.id, reply: 'accept' })
      await joined
      const outbound = b.next('chat')
      a.send({ type: 'chat', text: '/p Ready?' })
      assert.deepEqual(await outbound, { type: 'chat', name: 'Kael', lane: 'Party', text: 'Ready?' })
      const response = a.next('chat')
      b.send({ type: 'chat', text: '/p Ready!' })
      assert.deepEqual(await response, { type: 'chat', name: 'Luna', lane: 'Party', text: 'Ready!' })
      const act = (client: typeof a, lock: string) =>
        client.send({ type: 'act', action: 'encounter', lock })
      act(a, 'party,1,1')
      while (!(await b.next('state')).data.encounters?.check) {}
      act(b, 'accept')
      act(a, 'accept')
      async function room(client: typeof a, raid: boolean) {
        for (;;) {
          const { data } = await client.next('state')
          if (data.encounters?.room?.raid === raid && data.heroes.length === 2) return data
        }
      }
      const [left, right] = await Promise.all([room(a, false), room(b, false)])
      assert.equal(left.encounters!.room!.id, right.encounters!.room!.id)
      assert.equal(left.encounters!.room!.allies.length, 2)
      assert.equal((await c.next('state')).data.heroes.length, 1)
      act(a, 'leave')
      act(b, 'leave')
      act(a, 'summon')
      while (!(await b.next('state')).data.encounters?.live) {}
      act(b, 'raid')
      const [r1, r2] = await Promise.all([room(a, true), room(b, true)])
      assert.equal(r1.foes[0].id, r2.foes[0].id)
      for (const client of [a, b]) {
        let frame
        do {
          frame = await room(client, true)
        } while (frame.foes[0].hp === frame.foes[0].max)
        assert.equal(
          frame.encounters!.room!.scores.reduce((n, s) => n + s.damage, 0),
          frame.foes[0].max - frame.foes[0].hp,
        )
      }
    } finally {
      await close()
    }
  },
)

test(
  'LAN direct trade saves both wallets together and dismisses a disconnected partner',
  { timeout: 5000 },
  async () => {
    const { dir, connect, close } = await fixture()
    const db = new DatabaseSync(join(dir, 'characters.sqlite'))
    try {
      for (const name of ['Arian', 'Boris'])
        db.prepare('insert into profiles(token,data) values(?,?)').run(
          name,
          JSON.stringify({ story: 2, name, gold: 50, level: 5 }),
        )
      const a = await connect('Arian'),
        b = await connect('Boris')
      let key: string | undefined, rev: number | undefined
      async function send(sender: typeof a, op: import('../src/trade.ts').TradeCommand['op']) {
        const received = Promise.all([a.next('tradeState'), b.next('tradeState')])
        sender.send({
          type: 'trade',
          op,
          key,
          rev,
          to: sender === a ? 'Boris' : 'Arian',
          gold: 12,
          items: [],
        })
        const [left, right] = await received
        assert.deepEqual(left, right)
        key = left.deal?.key
        rev = left.deal?.rev
        return left.message
      }
      await send(a, 'request')
      await send(b, 'accept')
      await send(a, 'edit')
      await send(a, 'lock')
      await send(b, 'lock')
      await send(a, 'confirm')
      assert.equal(await send(b, 'confirm'), 'Trade Complete!')
      assert.deepEqual(
        db
          .prepare('select data from profiles order by token')
          .all()
          .map((row) => JSON.parse(String(row.data)).profile.gold),
        [38, 62],
      )
      await send(b, 'request')
      const cancelled = a.next('tradeState')
      b.socket.close()
      assert.match((await cancelled).message!, /cancelled/)
    } finally {
      db.close()
      await close()
    }
  },
)

test(
  'LAN directory and private chat use the same identity in both directions',
  { timeout: 6000 },
  async () => {
    const { dir, connect, close } = await fixture()
    try {
      const db = new DatabaseSync(join(dir, 'characters.sqlite'))
      for (const name of ['Luna', 'Boris', 'Aria'])
        db.prepare('insert into profiles(token,data) values(?,?)').run(
          name,
          JSON.stringify({ story: 2, name, level: 4 }),
        )
      db.close()
      const a = await connect('Luna'),
        b = await connect('Boris'),
        c = await connect('Aria')
      const peers = (await c.next('roster')).data.peers!
      assert.deepEqual(peers.map((p) => p.name).sort(), ['Boris', 'Luna'])
      let leaked = false
      c.socket.on('message', (data) => {
        if (JSON.parse(String(data)).type === 'chat') leaked = true
      })
      for (const [sender, receiver, to, from] of [
        [a, b, 'Boris', 'Luna'],
        [b, a, 'Luna', 'Boris'],
      ] as const) {
        const result = Promise.all([sender.next('chat'), receiver.next('chat')])
        sender.send({ type: 'chat', text: '/w ' + to.toLowerCase() + ' hello' })
        const [echo, received] = await result
        assert.equal(echo.peer, to)
        assert.equal(received.peer, from)
        assert.equal(received.lane, 'Whisper')
      }
      b.socket.close()
      const left = await c.next('roster')
      assert.deepEqual(
        left.data.peers?.map((p) => p.name),
        ['Luna'],
      )
      assert.equal(leaked, false)
    } finally {
      await close()
    }
  },
)
