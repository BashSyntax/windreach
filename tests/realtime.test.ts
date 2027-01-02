import { duelTitle } from '../src/cosmetics.ts'
import { knight } from '../src/world/models.ts'
import { disposeTree } from '../src/world/mesh.ts'
import { addGear } from '../src/progression.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { database, alice, bob } from './postgres.ts'
import { SupabaseRealtimeTransport } from '../src/backend/realtime.ts'
import {
  mainTopic,
  presence,
  peerSnapshot,
  roomTopic,
  peerRoomTopic,
  instanceRoom,
} from '../src/backend/protocol.ts'
import type { SupabaseStorageProvider } from '../src/backend/storage.ts'
import { spawn, starter } from '../src/game.ts'
import { floorAt } from '../src/world/land.ts'

test('012 replay grants both extensions to authenticated guest and password sessions, isolates rooms and preserves server writes', async () => {
  const db = await database() // the fixture installs the full migration history twice
  try {
    const setTopic = (topic: string) => db.query("select set_config('realtime.topic',$1,false)", [topic])
    const write = (kind: string) => db.query('insert into realtime.messages values ($1)', [kind])
    const read = async () =>
      (
        await db.query<{ extension: string }>('select extension from realtime.messages order by extension')
      ).rows.map((v) => v.extension)
    const players = []
    for (const [user, name] of [
      [alice, 'Azura'],
      [bob, 'Boris'],
    ]) {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user])
      const id = (
        await db.query<{ id: string }>("select public.rpc_create_character($1,'mage')->>'id' id", [name])
      ).rows[0].id
      players.push({ user, id })
    }
    await db.exec('grant select, insert on realtime.messages to anon; set role anon')
    await setTopic(mainTopic)
    for (const kind of ['presence', 'broadcast']) await assert.rejects(write(kind), /row-level security/)
    for (const { user, id } of players) {
      for (const room of ['', 'vault74', 'rift18']) {
        await db.exec('reset role;delete from realtime.messages;update characters set active_room=null')
        await db.query('update characters set active_room=$1 where id=$2', [room || null, id])
        await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user])
        await db.exec('set role authenticated')
        await setTopic(room ? peerRoomTopic(room) : mainTopic)
        await write('presence')
        await write('broadcast')
        assert.deepEqual(await read(), ['broadcast', 'presence'])
        await assert.rejects(write('postgres_changes'))
        for (const other of [
          mainTopic + '-fake',
          peerRoomTopic('vault99'),
          'windreach:tell:' + id,
          'windreach:inbox:' + id,
          roomTopic(room),
        ]) {
          await setTopic(other)
          await assert.rejects(write('presence'))
          await assert.rejects(write('broadcast'))
        }
        if (room) {
          await setTopic(peerRoomTopic(room))
          await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
            user === alice ? bob : alice,
          ])
          assert.deepEqual(await read(), [])
          await assert.rejects(write('broadcast'))
        }
      }
    }
  } finally {
    await db.close()
  }
})

function fixture() {
  const events: string[] = []
  const issued = () => ({
    access_token: 'guest-session',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: alice, role: 'authenticated' },
  })
  let session: ReturnType<typeof issued> | null = issued()
  let status: (state: string, error?: Error) => Promise<void>
  let ack: string | Promise<string> = 'ok'
  let state: Record<string, unknown[]> = {}
  const handlers = new Map<string, (value: unknown) => void>()
  const sent: string[] = []
  const sdk = {
    auth: {
      getSession: async () => {
        events.push('getSession')
        return { data: { session } }
      },
      refreshSession: async () => {
        events.push('refreshSession')
        session = issued()
        return { data: { session } }
      },
    },
    realtime: {
      isConnected: () => true,
      setAuth: async (jwt: string) => {
        await Promise.resolve()
        events.push('setAuth:' + jwt)
      },
    },
    channel(topic: string, options: { config: { private: boolean; presence?: { key: string } } }) {
      assert.ok(options.config.private)
      if (topic === mainTopic) assert.equal(options.config.presence?.key, alice)
      events.push('channel:' + topic)
      return {
        state: 'joined',
        on(type: string, { event }: { event?: string }, fn: (value: unknown) => void) {
          if (topic === mainTopic) handlers.set(event ?? type, fn)
          return this
        },
        subscribe(fn: (s: string, e?: Error) => Promise<void>) {
          if (topic === mainTopic) status = fn
          events.push('subscribe')
          return this
        },
        async track(meta: ReturnType<typeof presence>) {
          events.push('track')
          assert.equal(meta.characterId, alice)
          assert.equal(meta.userId, alice)
          assert.equal(meta.instanceId, 'overworld')
          assert.equal(meta.zone, 'Sanctuary Haven')
          return ack
        },
        presenceState: () => state,
        send({ event }: { event: string }) {
          sent.push(event)
        },
      }
    },
    removeChannel: async () => {
      events.push('remove')
    },
  }
  const t = new SupabaseRealtimeTransport(
    { sdk, selected: { token: alice }, user: alice } as unknown as SupabaseStorageProvider,
    () => {},
  )
  t['hero'] = spawn(alice, starter('Aurora'))
  return {
    t,
    events,
    sent,
    handlers,
    issued,
    setSession: (v: typeof session) => (session = v),
    failTrack: () => (ack = 'error'),
    delayTrack: (result: Promise<string>) => (ack = result),
    state: (v: typeof state) => (state = v),
    subscribe: () => status('SUBSCRIBED'),
    failure: (v: string) => status(v, Error('denied by policy')),
  }
}
test('tab return only requires a reload for an established session that cannot resume', async (t) => {
  const c = fixture()
  Object.assign(globalThis, { document: { hidden: false } })
  t.after(() => {
    c.t.close()
    Reflect.deleteProperty(globalThis, 'document')
  })
  await c.t['wake']()
  await c.subscribe()
  c.t['suspend']()
  c.t['resume']()
  await c.t['wake']()
  assert.equal(c.t.needsReload, false)
  c.t['suspend']()
  await c.failure('CLOSED')
  assert.equal(c.t.needsReload, false)
  c.t['resume']()
  assert.equal(c.t.needsReload, true)
})
for (const auth of ['fresh', 'expired', 'missing']) {
  test('Private realm waits for fresh JWT and SUBSCRIBED before one track: ' + auth, async () => {
    const c = fixture()
    try {
      if (auth === 'missing') c.setSession(null)
      if (auth === 'expired') c.setSession({ ...c.issued(), expires_at: Date.now() / 1000 + 8 })
      await c.t['wake']()
      assert.deepEqual(c.events.slice(0, c.events.indexOf('subscribe') + 1), [
        'getSession',
        ...(auth === 'fresh' ? [] : ['refreshSession']),
        'setAuth:guest-session',
        'channel:' + mainTopic,
        'subscribe',
      ])
      assert.equal(c.t.online, undefined)
      assert.equal(c.events.includes('track'), false)
      await c.subscribe()
      await c.subscribe()
      await c.t['wake']()
      assert.equal(c.events.filter((v) => v === 'track').length, 1)
      assert.equal(c.t.online, 1)
      assert.equal(c.sent[0], 'peer_hello')
    } finally {
      c.t.close()
    }
  })
}
test('Wrong account JWT never opens a channel', async () => {
  const c = fixture()
  try {
    c.setSession({ ...c.issued(), user: { id: bob, role: 'authenticated' } })
    await c.t['wake']()
    assert.equal(c.t.online, undefined)
    assert.equal(c.t.diagnostics.state, 'CHANNEL_ERROR')
    assert.ok(!c.events.includes('subscribe'))
  } finally {
    c.t.close()
  }
})
for (const kind of ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED', 'track']) {
  test(
    kind + ' disposes the failed channels, leaves count pending, ignores old callbacks and retries',
    async () => {
      const c = fixture()
      try {
        await c.t['wake']()
        if (kind === 'track') {
          c.failTrack()
          await c.subscribe()
        } else await c.failure(kind)
        assert.equal(c.t.online, undefined)
        assert.equal(c.t.diagnostics.tracked, false)
        assert.match(c.t.diagnostics.error, /denied by policy|Presence track/)
        assert.equal(c.events.filter((e) => e === 'remove').length, 3)
        assert.ok(c.t['retry'])
        await c.subscribe()
        assert.equal(c.t.online, undefined)
        assert.equal(c.sent.length, 0)
      } finally {
        c.t.close()
      }
    },
  )
}
test('A lost track acknowledgement times out and a late success cannot revive the failed subscription', async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setTimeout'] })
  const c = fixture()
  try {
    await c.t['wake']()
    let resolve!: (result: string) => void
    c.delayTrack(
      new Promise<string>((done) => {
        resolve = done
      }),
    )
    const pending = c.subscribe()
    assert.equal(c.t.online, undefined)
    ctx.mock.timers.tick(12000)
    assert.equal(c.t.diagnostics.state, 'TIMED_OUT')
    assert.ok(c.t['retry'])
    resolve('ok')
    await pending
    assert.equal(c.t.online, undefined)
    assert.equal(c.sent.length, 0)
  } finally {
    c.t.close()
  }
})
test('Hosted Presence limit errors tear down a tracked channel and preserve the cause for Settings', async () => {
  const c = fixture()
  try {
    await c.t['wake']()
    await c.subscribe()
    c.handlers.get('system')!({ status: 'error', message: 'ClientPresenceRateLimitReached' })
    assert.equal(c.t.diagnostics.state, 'CHANNEL_ERROR')
    assert.equal(c.t.diagnostics.error, 'ClientPresenceRateLimitReached')
    assert.equal(c.t.online, undefined)
    assert.ok(c.t['retry'])
    c.t.reconnect()
    await c.t['removing']
    await c.t['wake']()
    await c.subscribe()
    assert.equal(c.t.online, 1)
    assert.equal(c.t.diagnostics.error, 'ClientPresenceRateLimitReached')
  } finally {
    c.t.close()
  }
})
test('Presence counts a peer once while waiting for a valid position from a legacy move or state', async () => {
  const c = fixture()
  try {
    await c.t['wake']()
    await c.subscribe()
    const p = spawn(bob, starter('Boris'))
    const { position, ...meta } = peerSnapshot(p, 1)
    c.state({ first: [meta], second: [meta] })
    c.handlers.get('sync')!({})
    assert.equal(c.t.online, 2)
    assert.equal(c.t.directory.size, 0)
    c.handlers.get('move')!({ payload: { id: bob, meta, p: position } })
    assert.equal(c.t.directory.size, 1)
    assert.equal(c.t.online, 2)
    c.state({})
    c.handlers.get('sync')!({})
    c.handlers.get('state')!({ payload: { id: bob, meta: peerSnapshot(p, 2) } })
    assert.equal(c.t.directory.get(bob)?.name, p.name)
    assert.equal(c.t.online, 2)
  } finally {
    c.t.close()
  }
})
test('Zone labels do not split overworld, vault and rift instances stay isolated', () => {
  for (const zone of [
    undefined,
    'main',
    'Sanctuary Haven',
    'Verdant Meadow',
    'Titan’s Sanctum',
    'Ironwood Plains',
  ])
    assert.equal(instanceRoom({ zone }), '')
  assert.equal(instanceRoom({ zone: 'vault71' }), 'vault71')
  assert.equal(instanceRoom({ zone: 'vault71', instanceId: 'overworld' }), '')
  assert.equal(instanceRoom({ instanceId: 'rift8' }), 'rift8')
})
test('A same-account character, multi-tab presence, late move, hello deduplication and ground correction', async () => {
  const c = fixture()
  try {
    await c.t['wake']()
    await c.subscribe()
    const p = spawn(bob, starter('Boris'))
    p.y = 0
    const meta = { ...presence(p, alice, 1), zone: undefined }
    c.state({ k: [meta, meta], self: [presence(c.t['hero']!, alice)] })
    c.handlers.get('sync')!({})
    assert.equal(c.t.online, 2)
    assert.equal(c.t.directory.get(bob)?.y, floorAt(p.x, p.z))
    p.x = 8
    for (let n = 0; n < 2; n++)
      c.handlers.get('peer_hello')!({ payload: { id: bob, meta: peerSnapshot(p, 20), hello: 'join' } })
    assert.equal(c.sent.filter((e) => e === 'peer_state').length, 1)
    assert.equal(c.t.directory.get(bob)?.x, 8)
    c.handlers.get('sync')!({})
    c.handlers.get('move')!({ payload: { id: bob, meta } })
    assert.equal(c.t.directory.get(bob)?.x, 8)
    c.state({})
    c.handlers.get('sync')!({})
    assert.equal(c.t.online, 1)
    c.handlers.get('heartbeat')!({ payload: { id: bob, meta: peerSnapshot(p, 21) } })
    assert.equal(c.t.online, 2)
    assert.equal(c.t.directory.get(bob)?.x, 8)
  } finally {
    c.t.close()
  }
})
test('Presence and broadcasts keep the base equipment class and validate an Expert Job against it', async () => {
  const c = fixture()
  try {
    await c.t['wake']()
    await c.subscribe()
    const p = spawn(bob, { ...starter('Ranger'), role: 'Archer', level: 30, advancedJobId: 'deadeye' })
    const meta = presence(p, alice, 20)
    c.state({ k: [meta] })
    c.handlers.get('sync')!({})
    const remote = c.t.directory.get(bob)!
    assert.equal(remote.advancedJobId, 'deadeye')
    assert.equal(remote.role, 'Archer')
    for (const n of [1, 4, 5, 6, 10]) {
      p.growth.gear[0].plus = n
      c.handlers.get('state')!({ payload: { id: bob, meta: peerSnapshot(p, 21 + n) } })
      assert.equal(remote.growth.gear[0].plus, n)
      assert.equal(remote.growth.gear[0].job, 'Archer')
      assert.equal(remote.advancedJobId, 'deadeye')
    }
    const invalid = peerSnapshot(p, 40)
    invalid.visualLoadout.advancedJobId = 'vanguard'
    c.handlers.get('state')!({ payload: { id: bob, meta: invalid } })
    assert.equal(remote.advancedJobId, undefined)
  } finally {
    c.t.close()
  }
})

test('Remote Archer swaps both silhouettes and enhancement without losing a full draw', async () => {
  const c = fixture(),
    model = knight('Archer')
  try {
    await c.t['wake']()
    await c.subscribe()
    const p = spawn(bob, { ...starter('Ranger'), role: 'Archer' })
    const armor = addGear(p, 1, 9, 1, true)
    const state = () => c.handlers.get('state')!({ payload: { id: bob, meta: peerSnapshot(p) } })
    state()
    const remote = c.t.directory.get(bob)!
    model.dress(remote.growth.gear)
    model.animate(3, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.24, 3)
    const { blade, chest } = model
    const weapon = blade.geometry,
      body = chest.geometry,
      angle = model.torso.rotation.y
    assert.ok(model.bow!.nockOffset > 0)
    armor.tier = 4
    armor.plus = 8
    Object.assign(p.growth.gear[0], { tier: 4, plus: 10 })
    state()
    assert.equal(c.t.directory.get(bob), remote)
    model.dress(remote.growth.gear)
    assert.notEqual(blade.geometry, weapon)
    assert.notEqual(chest.geometry, body)
    assert.equal(model.torso.rotation.y, angle)
    assert.ok(model.bow!.shaft.visible)
    model.animate(3.01, 0.01, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.25, 3, -1, remote.growth.gear[0].plus)
    assert.equal(model.auraMaterial.uniforms.power.value, 5)
    assert.equal(remote.growth.gear[1].plus, 8)
    assert.ok(model.bow!.nockOffset > 0)
  } finally {
    c.t.close()
    disposeTree(model.root, true)
  }
})

test('A local Duel Champion receipt survives checkpoints, stays character-specific and respects Clear Title', () => {
  const c = fixture()
  try {
    const h = c.t['hero']!
    duelTitle(h, 'earned')
    c.t.send({ type: 'act', action: 'wardrobe', lock: 'title:duel' })
    assert.equal(h.activeTitleId, 'duel')
    assert.equal(c.t['commands'].length, 0)
    const restored = spawn(h.id, starter())
    duelTitle(restored)
    assert.equal(presence(restored).visualLoadout.activeTitleId, 'duel')
    const other = spawn(bob, starter())
    duelTitle(other)
    assert.ok(!other.unlockedTitles?.includes('duel'))
    c.t.send({ type: 'act', action: 'wardrobe', lock: 'title:clear' })
    const cleared = spawn(h.id, starter())
    duelTitle(cleared)
    assert.equal(presence(cleared).visualLoadout.activeTitleId, null)
    assert.ok(cleared.unlockedTitles?.includes('duel'))
  } finally {
    c.t.close()
  }
})

test('Presence and peer updates propagate appearance-only choices, validate IDs and clear them on reset', async () => {
  const c = fixture()
  try {
    await c.t['wake']()
    await c.subscribe()
    const h = spawn(bob, {
      ...starter('Boris'),
      role: 'Mage',
      activeTitleId: 'dragon',
      hideHelmet: true,
      transmog: { weapon: 4, armor: 0 },
    })
    addGear(h, 1, 10, 3, true)
    const meta = presence(h, alice, 20)
    c.state({ k: [meta] })
    c.handlers.get('sync')!({})
    const remote = c.t.directory.get(bob)!
    assert.deepEqual(remote.transmog, h.transmog)
    assert.equal(remote.hideHelmet, true)
    assert.equal(remote.activeTitleId, 'dragon')
    assert.deepEqual(
      remote.growth.gear.map((g) => g.tier),
      [0, 3],
    )
    assert.ok(!('unlockedAppearances' in meta.visualLoadout))
    h.activeTitleId = 'sky'
    h.transmog = { weapon: 0, armor: 4 }
    h.hideHelmet = false
    const state = (at: number) =>
      c.handlers.get('state')!({ payload: { id: bob, meta: peerSnapshot(h, at) } })
    state(21)
    assert.equal(remote.activeTitleId, 'sky')
    assert.deepEqual(remote.transmog, h.transmog)
    assert.equal(remote.hideHelmet, false)
    h.activeTitleId = null
    h.transmog = { weapon: null, armor: null }
    state(22)
    assert.equal(remote.activeTitleId, null)
    assert.deepEqual(remote.transmog, h.transmog)
  } finally {
    c.t.close()
  }
})
