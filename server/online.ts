// Runs exclusively inside an authenticated Postgres transaction in the Edge Function.
import {
  Realm,
  profile,
  starter,
  still,
  extras,
  type Hero,
  type ServerMessage,
  type Motion,
  type Effect,
} from '../src/game.ts'
import { Community, type SocialCommand } from '../src/community.ts'
import { derived, recipe, expansionPrice, worn } from '../src/progression.ts'
import { atStable, mountRecipe } from '../src/mounts.ts'
import { arrival, clamp, floorAt, distance } from '../src/world/land.ts'
import { elect, roomTopic, type Saved, type Input, type Reply } from '../src/backend/protocol.ts'
import { validName } from '../src/classes.ts'

export type Query = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>
type Client = {
  receipt?: { messages: ServerMessage[]; events: Effect[] }
  session: string
  seq: number
  version: number
  seen: number
  saved: number
  chat: number
  messages: ServerMessage[]
  events: Effect[]
}
type Checkpoint = {
  simulation: ReturnType<Realm['checkpoint']>
  social: ReturnType<Community['checkpoint']>
  clients: Record<string, Client>
  time: number
  raid?: string
  sent: Record<string, number>
}
const json = JSON.stringify
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export function validate(input: Input) {
  if (
    !input ||
    !uuid.test(input.id) ||
    !uuid.test(input.session) ||
    !Number.isSafeInteger(input.seq) ||
    input.seq < 1 ||
    !Number.isSafeInteger(input.version) ||
    !Array.isArray(input.commands) ||
    input.commands.length > 12 ||
    !input.motion ||
    ![input.motion.x, input.motion.z, input.motion.lift, input.motion.yaw].every(Number.isFinite)
  )
    throw Error('Invalid input')
}
function motion(m: Motion) {
  return {
    x: clamp(m.x, -1, 1),
    z: clamp(m.z, -1, 1),
    lift: clamp(m.lift, -1, 1),
    yaw: m.yaw % (2 * Math.PI),
    manual: m.manual === true,
    fast: m.fast === true,
    pitch: Number.isFinite(m.pitch) ? clamp(m.pitch!, -1, 1) : 0,
    face: Number.isFinite(m.face) ? m.face! % (2 * Math.PI) : undefined,
  }
}
const position = (h: Hero) => (h.room ? arrival : { x: h.x, z: h.z })
function apply(h: Hero, save: Saved) {
  Object.assign(h, starter(), save.profile)
  h.armor = !!worn(h, 1)
  h.cloak = !!worn(h, 3)
  h.charm = !!worn(h, 4)
  h.hp = Math.min(h.hp, derived(h).hp)
  h.mp = Math.min(h.mp, derived(h).mana)
}
function appearance(h: Hero) {
  const safe = { ...h, ...starter(h.name), role: h.role, level: h.level, equipped: h.equipped }
  safe.growth.gear = h.growth.gear.filter((i) => i.worn)
  return safe
}
async function economy(q: Query, h: Hero, action: string, args: string) {
  const [id, n, confirm] = args.split(',').map(Number)
  let rows
  if (action === 'expandBag') {
    const price = expansionPrice(h.bagCapacity)
    if (id !== h.bagCapacity || !price || h.gold < price) return
    rows = await q('select public.rpc_expand_bag_slots($1) result', [h.id])
  } else if (action === 'craftMount') {
    if (
      !atStable(h) ||
      h.level < 3 ||
      !/^([0-7]|[89],confirm)$/.test(args) ||
      h.mounts.includes(id) ||
      !mountRecipe(h, id).ready
    )
      return
    rows = await q('select public.rpc_craft_mount($1,$2) result', [h.id, String(id)])
  } else {
    const i = h.growth.gear.find((v) => v.id === id)
    if (!i || n !== i.plus + 1 || !recipe(h, i).ok || (n >= 7 && (i.locked || confirm !== 1))) return
    rows = await q(
      'select public.rpc_forge_enhance_item(character_id,id,$3) result from public.character_items where character_id=$1 and serial_no=$2',
      [h.id, id, confirm === 1],
    )
  }
  return rows[0]?.result as Saved | undefined
}

export async function advance(q: Query, uid: string, input: Input, clock?: number): Promise<Reply> {
  validate(input)
  const { id, session, seq } = input
  await q("select set_config('request.jwt.claim.sub',$1,true)", [uid])
  const [access] = await q('select user_id from public.characters where id=$1 and user_id=$2', [id, uid])
  if (!access) throw Error('Character unavailable')
  await q("insert into wind_private.realms(id) values('main') on conflict do nothing")
  const [row] = await q("select state from wind_private.realms where id='main' for update")
  const now = clock ?? Date.now(),
    s = row.state as Checkpoint
  const clients = s.clients ?? {},
    realm = new Realm(),
    hub = new Community()
  if (s.simulation) {
    realm.restore(s.simulation)
    hub.restore(s.social)
  }
  const enc = realm.encounters
  enc.party = (name) => hub.parties.get(name) ?? [name]
  const list = () => [...realm.heroes.values()]
  const person = (name: string) => list().find((h) => h.name === name)
  const notices = new Set<string>()
  function deliver(h: Hero, m: ServerMessage) {
    const inbox = clients[h.id].messages
    inbox.push(m)
    if (inbox.length > 24) inbox.shift()
    notices.add(h.id)
  }
  hub.emit = (name, msg) => {
    const h = person(name)
    if (h) deliver(h, msg)
  }
  for (const h of list()) hub.people.set(h.name, h)
  for (const h of list())
    if (now - clients[h.id].seen > 20000) {
      realm.leave(h.id)
      hub.leave(h.name)
      delete clients[h.id]
      await q('update public.characters set active_room=null where id=$1', [h.id])
    }
  // Lock in stable order. Direct economy RPCs can never be overwritten by a stale checkpoint.
  const rows = await q(
    'select id,save_version,active_room from public.characters where id=any(string_to_array($1,chr(44))::uuid[]) order by id for update',
    [[...new Set([...Object.keys(clients), id])].join(',')],
  )
  const versions = new Map(rows.map((r) => [String(r.id), r]))
  const load = async (key: string) =>
    (await q('select wind_private.hydrate($1) result', [key]))[0].result as Saved
  for (const h of list()) {
    const db = versions.get(h.id)
    if (!db) {
      realm.leave(h.id)
      hub.leave(h.name)
      delete clients[h.id]
      continue
    }
    if (db.save_version !== clients[h.id].version) {
      const saved = await load(h.id)
      apply(h, saved)
      clients[h.id].version = saved.version
    }
  }
  let me = realm.heroes.get(id)
  let client = clients[id]
  const fresh = !client || client.session !== session
  if (!client && seq > 1) throw Error('Lease expired')
  if (fresh) {
    if (seq !== 1 || input.version !== versions.get(id)?.save_version) throw Error('Stale save version')
    // A new tab claims the lease by incrementing the database version.
    await q('update public.characters set save_version=save_version+1 where id=$1', [id])
    const save = await load(id)
    if (!me) {
      me = realm.join(id, save.profile)
      const { x, z } = save.position
      if (Math.max(Math.abs(x), Math.abs(z)) <= 300 && distance(save.position, arrival) > 0.1)
        Object.assign(me, { x, z, y: floorAt(x, z) })
      hub.people.set(me.name, me)
    }
    client = clients[id] = {
      session,
      seq: 0,
      seen: now,
      version: save.version,
      saved: now,
      chat: 0,
      messages: [],
      events: [],
    }
  } else if (now - client.seen < 55 && seq > client.seq && !input.flush) throw Error('Slow down')
  if (!me || seq < client.seq || seq > client.seq + 1) throw Error('Stale save version')
  const duplicate = seq === client.seq
  const before = new Map(list().map((h) => [h.id, json(profile(h))]))
  const friends = await q(
    `select a.nickname a,b.nickname b,s.status from public.social_relations s join public.characters a on a.id=s.requester_char_id join public.characters b on b.id=s.target_char_id where s.status in ('friends','blocked') and (a.id=$1 or b.id=$1)`,
    [id],
  )
  const blocked = new Set<string>()
  for (const r of friends) {
    const other = String(r.a === me.name ? r.b : r.a)
    if (r.status === 'blocked') blocked.add(other)
    else {
      if (!hub.friends.has(me.name)) hub.friends.set(me.name, new Set())
      hub.friends.get(me.name)!.add(other)
    }
  }
  const raidBefore = enc.raid
  const start = s.time ?? now,
    steps = Math.max(0, Math.floor((now - start) / 25))
  // Expire old movement after sleep. Never replay minutes of queued combat.
  for (let i = 0; i < Math.min(steps, 60); i++) {
    for (const h of list()) if (start + i * 25 - clients[h.id].seen > 450) realm.inputs.set(h.id, still())
    realm.step(0.025)
  }
  if (steps > 60 && !enc.raid) enc.next = Math.max(0, enc.next - (steps - 60) * 0.025)
  hub.tick(now)
  const victory = raidBefore?.won ? raidBefore : undefined
  const raidId = s.raid ?? crypto.randomUUID()
  const committed = new Set<string>()
  async function save(h: Hero, force = false) {
    const peer = clients[h.id],
      p = profile(h),
      power = derived(h).cp
    const score = victory?.scores.find((a) => a.id === h.id)
    if (victory && score?.damage && h.room === victory.id && !committed.has(h.id)) {
      const scores = victory.scores.map(({ id, name, role, damage }) => ({ id, name, role, damage }))
      const [result] = await q(
        'select public.rpc_record_raid_victory($1,$2,$3,$4::jsonb,$5,$6::jsonb,$7) v',
        [raidId, h.id, Math.max(1, Math.round(victory.time * 1000)), scores, peer.version, p, power],
      )
      peer.version = Number(result.v)
      committed.add(h.id)
    } else if (force || before.get(h.id) !== json(p) || now - peer.saved >= 30000) {
      const [result] = await q('select wind_private.persist($1,$2,$3::jsonb,$4::jsonb,$5) v', [
        h.id,
        peer.version,
        p,
        position(h),
        power,
      ])
      peer.version = Number(result.v)
    } else return
    peer.saved = now
    before.set(h.id, json(p))
  }
  if (victory) for (const h of list()) await save(h)
  if (!duplicate) {
    client.seen = now
    client.seq = seq
    realm.inputs.set(id, motion(input.motion))
    for (const cmd of input.commands) {
      if (!cmd || typeof cmd !== 'object') continue
      if (cmd.type === 'act') {
        const k = cmd.action,
          lock = typeof cmd.lock === 'string' ? cmd.lock.slice(0, 512) : ''
        if (typeof k === 'number' ? !Number.isInteger(k) || k < 0 || k > 7 : !extras.some((a) => a === k))
          continue
        if (k === 'enhance' || k === 'craftMount' || k === 'expandBag') {
          if (me.downed) continue
          await save(me)
          const result = await economy(q, me, k, lock)
          if (!result) {
            realm.message(me, 'Check materials, location and confirmation')
            continue
          }
          apply(me, result)
          client.version = result.version
          realm.message(me, result.message!)
          if (
            k === 'enhance' &&
            result.message?.startsWith('ENHANCEMENT') &&
            me.quest === 2 &&
            me.progress === 1 &&
            lock.split(',')[1] === '1'
          )
            realm.advance(me, 2)
          await save(me, true)
        } else realm.act(id, k, lock)
      } else if (cmd.type === 'chat' && typeof cmd.text === 'string' && now - client.chat >= 650) {
        client.chat = now
        const text = cmd.text.trim().slice(0, 160),
          whisper = /^\/w\s+(\w+)\s+(.+)/.exec(text)
        if (!text || (text.startsWith('/w') && !whisper)) continue
        for (const h of list()) {
          if (blocked.has(h.name) || (whisper && h.id !== id && h.name !== whisper[1])) continue
          deliver(h, {
            type: 'chat',
            name: me.name,
            text: whisper ? (h.id === id ? '[To ' + whisper[1] + '] ' : '[Whisper] ') + whisper[2] : text,
          })
        }
      } else if (
        [
          'manage',
          'party_invite',
          'party_invite_response',
          'friend_request',
          'friend_request_response',
        ].includes(cmd.type)
      ) {
        const social = cmd as SocialCommand
        if ('id' in social) {
          const req = hub.pending.get(social.id)
          if (
            !req ||
            !['accept', 'decline', 'cancel'].includes(social.reply) ||
            social.type !== req.kind + '_response'
          )
            continue
          const name = social.reply === 'cancel' ? req.to : req.from,
            target = person(name)
          if (!target || blocked.has(name) || (social.reply === 'cancel' ? req.from : req.to) !== me.name)
            continue
          if (req.kind === 'friend_request') {
            if (
              social.reply === 'accept' &&
              !(
                await q(
                  "select 1 from public.social_relations where requester_char_id=$1 and target_char_id=$2 and status='pending' and expires_at>now() for update",
                  [target.id, id],
                )
              ).length
            )
              continue
            await q('select public.rpc_social($1,$2,$3)', [id, target.id, social.reply])
          }
        } else {
          if (
            !validName(social.to) ||
            blocked.has(social.to) ||
            (social.to === me.name && social.type !== 'manage')
          )
            continue
          if (social.type === 'manage' && !['remove', 'kick', 'leave', 'disband'].includes(social.op))
            continue
          if (social.type === 'friend_request' || (social.type === 'manage' && social.op === 'remove')) {
            const target = person(social.to)
            if (
              social.type === 'friend_request' &&
              (!target ||
                hub.friends.get(me.name)?.has(social.to) ||
                [...hub.pending.values()].some(
                  (r) =>
                    r.kind === 'friend_request' &&
                    [r.to, r.from].includes(me!.name) &&
                    [r.to, r.from].includes(social.to),
                ))
            )
              continue
            if (
              social.type === 'friend_request' &&
              (
                await q(
                  "select 1 from public.social_relations where status='pending' and expires_at>now() and $1 in(requester_char_id,target_char_id) and $2 in(requester_char_id,target_char_id)",
                  [id, target!.id],
                )
              ).length
            )
              continue
            await q('select public.rpc_social($1,id,$3) from public.characters where nickname=$2', [
              id,
              social.to,
              social.type === 'manage' ? 'remove' : 'request',
            ])
          }
        }
        hub.command(me.name, social, now)
      }
    }
    if (input.auto) {
      const [result] = await q('select public.rpc_save_character_snapshot($1,$2,$3::jsonb) result', [
        id,
        client.version,
        { auto: input.auto },
      ])
      client.version = (result.result as Saved).version
    }
  }
  const frame = realm.snapshot()
  for (const h of list()) {
    const peer = clients[h.id]
    const events = frame.events.filter(
      (e) =>
        e.actor === h.id ||
        (!e.message &&
          (e.target === h.id ||
            realm.heroes.get(e.actor)?.room === h.room ||
            realm.enemies(h).some((m) => m.id === e.actor))),
    )
    peer.events.push(...events)
    if (peer.events.length > 64) peer.events.splice(0, peer.events.length - 64)
    if (events.some((e) => e.actor !== h.id)) notices.add(h.id)
    if ((versions.get(h.id)?.active_room ?? '') !== h.room) {
      await q('update public.characters set active_room=$2 where id=$1', [h.id, h.room || null])
      notices.add(h.id)
    }
    await save(h, h.id === id && (fresh || !!input.flush))
  }
  const own = realm.forPlayer(frame, me),
    room = own.encounters?.room
  own.heroes = own.heroes
    .filter((h) => distance(h, me!) <= 100)
    .map((h) => (h.id === id ? h : appearance(h)))
  own.foes = own.foes.filter((f) => distance(f, me!) <= 100)
  // Retain the most recent receipt until the next sequence acknowledges delivery.
  const receipt =
    duplicate && client.receipt
      ? client.receipt
      : { messages: client.messages.splice(0), events: client.events.splice(0) }
  client.receipt = receipt
  own.events = receipt.events
  const messages = [...receipt.messages]
  messages.push({ type: 'roster', data: hub.roster(me.name) })
  const members = list().filter((h) => h.room === me!.room && now - clients[h.id].seen < 3500)
  const host = room
    ? elect(
        members.map((h) => h.id),
        room.raid ? undefined : person(enc.party(me.name)[0])?.id,
      )
    : undefined
  const send = (topic: string, payload: unknown) =>
    q("select realtime.send($1::jsonb,'sync',$2,true)", [payload, topic])
  // Wake the receiver. Payloads stay in its private, reconnectable queue.
  for (const key of notices) if (key !== id) await send('windreach:inbox:' + key, { tick: now })
  const sent = s.sent ?? {}
  for (const key of Object.keys(sent)) if (!enc.rooms.has(key)) delete sent[key]
  if (room && host === id && now - (sent[room.id] ?? 0) >= 170) {
    sent[room.id] = now
    const { reward: _, ...safe } = room
    await send(roomTopic(room.id), { tick: now, room: safe, foes: own.foes })
  }
  const next: Checkpoint = {
    time: steps > 60 ? now : start + steps * 25,
    simulation: realm.checkpoint(),
    clients,
    social: hub.checkpoint(),
    sent,
    raid: enc.raid ? raidId : undefined,
  }
  await q("update wind_private.realms set state=$1::jsonb,updated_at=now() where id='main'", [next])
  return { frame: own, version: client.version, messages, online: list().length, tick: now, host }
}
