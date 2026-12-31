import { invalidInvite } from '../src/entities.ts'
import { negotiate, type Deal } from '../src/trade.ts'
// Runs exclusively inside an authenticated Postgres transaction in the Edge Function.
import {
  Realm,
  replaceProfile,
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
import { derived, recipe, expansionPrice, worn, sanitizeEquipment } from '../src/progression.ts'
import { atStable, mountRecipe } from '../src/mounts.ts'
import { arrival, BOUND, zone, clamp, floorAt, distance } from '../src/world/land.ts'
import { elect, roomTopic, type Saved, type Input, type Reply } from '../src/backend/protocol.ts'
import { validName } from '../src/classes.ts'

export type Query = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>
type Client = {
  receipt?: { messages: ServerMessage[]; events: Effect[] }
  session: string
  seq: number
  version: number
  preferences?: string
  budget?: number
  seen: number
  saved: number
  chat: number
  messages: ServerMessage[]
  events: Effect[]
}
type Checkpoint = {
  trades?: Deal[]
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
  if (!input) throw Error('Invalid input')
  {
    if (!Array.isArray(input.runs) || input.runs.length > 1300) throw Error('Invalid input')
    let ticks = 0,
      actions = 0
    for (const run of input.runs) {
      if (!Array.isArray(run)) throw Error('Invalid input')
      const [n, m, acts] = run
      if (
        !Number.isInteger(n) ||
        n < 1 ||
        (ticks += n) > 1300 ||
        !m ||
        ![m.x, m.z, m.lift, m.yaw].every(Number.isFinite) ||
        !Array.isArray(acts) ||
        (actions += acts.length) > 300
      )
        throw Error('Invalid input')
      for (const a of acts)
        if (
          a?.type !== 'act' ||
          !(
            (Number.isInteger(a.action) && Number(a.action) >= 0 && Number(a.action) <= 7) ||
            ['mountSkill', 'collect', 'manualLoot', 'autoLoot', 'gather'].includes(String(a.action))
          ) ||
          typeof (a.lock ?? '') !== 'string'
        )
          throw Error('Invalid input')
    }
  }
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
// Only simulation output is persisted. Active instances have their own DB snapshot.
const position = (h: Hero) =>
  h.room
    ? arrival
    : {
        x: h.x,
        y: h.y,
        z: h.z,
        zone: zone(h.x, h.z),
        hp: h.hp,
        mp: h.mp,
        yaw: h.yaw,
        riding: h.riding,
        flying: h.flying,
      }
export function restorePosition(h: Hero, pos: Saved['position'] | null) {
  const stats = derived(h)
  const valid =
    pos &&
    Number.isFinite(pos.x) &&
    Number.isFinite(pos.z) &&
    Math.max(Math.abs(pos.x), Math.abs(pos.z)) <= BOUND &&
    (pos.hp === undefined || (Number.isFinite(pos.hp) && pos.hp > 0)) &&
    (pos.y === undefined ||
      (Number.isFinite(pos.y) && pos.y >= floorAt(pos.x, pos.z) - 0.01 && pos.y <= 130))
  const p: Saved['position'] = valid ? pos : arrival
  h.x = p.x
  h.z = p.z
  h.y = p.y ?? floorAt(p.x, p.z)
  h.hp = Math.min(p.hp ?? stats.hp, stats.hp)
  h.mp = Number.isFinite(p.mp) ? clamp(p.mp!, 0, stats.mana) : stats.mana
  h.yaw = Number.isFinite(p.yaw) ? p.yaw! : 0
  h.riding = p.riding !== undefined && h.mounts.includes(p.riding) ? p.riding : -1
  h.flying = !!p.flying && h.riding >= 6
  h.vy = h.speed = 0
  h.downed = false
}
function apply(h: Hero, save: Saved) {
  replaceProfile(h, { ...starter(), ...save.profile })
  sanitizeEquipment(h)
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
  const [access] = await q(
    'select nickname,active_room from public.characters where id=$1 and user_id=$2',
    [id, uid],
  )
  if (!access) throw Error('Character unavailable')
  const now = clock ?? Date.now()
  // Only explicit party/encounter operations consult the coordinator. An ordinary
  // movement, combat or economy checkpoint touches a single character partition.
  const coordinated =
    !!access.active_room ||
    input.sync ||
    input.commands.some((c) => c.type !== 'act' || c.action === 'encounter')
  const active = String(access.active_room ?? '')
  const raidAction = input.commands.some(
    (c) => c.type === 'act' && c.action === 'encounter' && (c.lock === 'raid' || c.lock === 'summon'),
  )
  // Each vault has its own row. Only the participants in Ignis share its clock.
  const scope =
    raidAction || active.startsWith('rift')
      ? 'raid:ignis'
      : active.startsWith('vault')
        ? 'room:' + active
        : 'social:v2'
  // A room owns combat, but party edits must reach the same row used by
  // the mailbox. Take the social lock first, just as when creating a vault.
  const editSocial =
    scope !== 'social:v2' &&
    input.commands.some((c) =>
      [
        'manage',
        'party_invite',
        'party_invite_response',
        'friend_request',
        'friend_request_response',
      ].includes(c.type),
    )
  let coordinator: Checkpoint['social'] | undefined
  if (editSocial) {
    await q("insert into wind_private.realms(id) values('social:v2') on conflict do nothing")
    const [row] = await q(
      "select state->'social' social from wind_private.realms where id='social:v2' for update",
    )
    coordinator = row.social as Checkpoint['social']
  }
  let shared = {} as Checkpoint
  if (coordinated) {
    await q('insert into wind_private.realms(id) values($1) on conflict do nothing', [scope])
    shared = (await q('select state from wind_private.realms where id=$1 for update', [scope]))[0]
      .state as Checkpoint
  }
  const hub = new Community(),
    realm = new Realm()
  const socialState = editSocial ? coordinator : shared.social
  if (socialState) hub.restore(socialState)
  const names = new Set(hub.parties.get(String(access.nickname)) ?? [])
  for (const c of input.commands) {
    if ('to' in c && validName(c.to)) names.add(c.to)
    // Older clients can still put private chat into a coordinated journal.
    if (c.type === 'chat' && typeof c.text === 'string') {
      const to = /^\/w\s+(\w+)\s+/i.exec(c.text.trim())?.[1]
      if (validName(to)) names.add(to)
    }
  }
  for (const req of hub.pending.values())
    if ([req.to, req.from].includes(String(access.nickname))) {
      names.add(req.to)
      names.add(req.from)
    }
  const trades = shared.trades ?? []
  const group = shared.simulation
  const members = new Set([id])
  if (group) {
    for (const check of group.checks) if (check.ids.includes(id)) for (const k of check.ids) members.add(k)
    for (const room of group.rooms)
      for (const score of room.scores) if (!score.id.startsWith('bot')) members.add(score.id)
  }
  if (names.size)
    for (const row of await q(
      "select id from public.characters where nickname_lower=any(string_to_array(lower($1),','))",
      [[...names].join(',')],
    ))
      members.add(String(row.id))
  const rows =
    members.size === 1
      ? await q('select id,save_version,active_room from public.characters where id=$1 for update', [id])
      : await q(
          "select id,save_version,active_room from public.characters where id=any(string_to_array($1,',')::uuid[]) order by id for update",
          [[...members].join(',')],
        )
  const states = await q("select id,state from wind_private.realms where id=any(string_to_array($1,','))", [
    [...members].join(','),
  ])
  const saves = new Map(states.map((r) => [String(r.id), r.state as Checkpoint]))
  const s = saves.get(id) ?? ({} as Checkpoint)
  const clients: Record<string, Client> = {}
  const base = realm.checkpoint()
  if (group) {
    Object.assign(base, {
      rooms: group.rooms,
      checks: group.checks,
      raid: group.raid,
      serial: group.serial,
      next: group.next,
      cooldown: group.cooldown,
    })
  }
  for (const [key, data] of saves) {
    const part = data.simulation
    clients[key] = data.clients[key]
    base.heroes.push(...part.heroes)
    base.inputs.push(...part.inputs)
    base.attacks.push(...part.attacks)
    base.rush.push(...part.rush)
    if (key === id) {
      base.time = part.time
      base.nodes = part.nodes
      base.assists = part.assists
      for (const f of part.foes) {
        const idx = base.foes.findIndex((m) => m.id === f.id)
        if (idx >= 0) base.foes[idx] = f
      }
    }
  }
  // Measure repairs against the stored snapshot so they reach persist even on idle reconnect.
  realm.restore(base, false)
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
    if (now - clients[h.id].seen > 120000) {
      realm.leave(h.id)
      hub.leave(h.name)
      delete clients[h.id]
      await q('delete from wind_private.realms where id=$1', [h.id])
      await q('update public.characters set active_room=null where id=$1', [h.id])
    }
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
      me = realm.join(id, save.profile, false)
      hub.people.set(me.name, me)
    } else apply(me, save)
    if (!me.room) restorePosition(me, save.position)
    me.combatSeed = Math.floor(Math.random() * 4294967295) + 1
    client = clients[id] = {
      budget: client ? Math.min(33000, (client.budget ?? 0) + Math.max(0, now - client.seen)) : 1000,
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
  for (const h of list()) realm.reconcile(h)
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
  const start = (coordinated ? shared.time : s.time) ?? now,
    steps = Math.max(0, Math.floor((now - start) / 25))
  if (!duplicate) {
    const ticks = input.runs.reduce((n, r) => n + r[0], 0)
    const credit = Math.min(33000, (client.budget ?? 1000) + Math.max(0, now - client.seen))
    if (ticks * 25 > credit) throw Error('Slow down')
    client.budget = credit - ticks * 25
    // Restrict validation to the local hunting area. Distant spawns are static.
    let roomTicks = steps
    const all = realm.foes
    const active = all.filter((m) => m.wait || m.aggroTargetId || m.hp !== m.max || distance(m, me!) < 52)
    realm.foes = active
    let origin = { x: me.x, z: me.z }
    for (const [n, m, acts] of input.runs) {
      realm.inputs.set(id, motion(m))
      for (const a of acts) realm.act(id, a.action, a.lock)
      for (let t = 0; t < n; t++) {
        if (distance(origin, me) > 18) {
          origin = { x: me.x, z: me.z }
          for (const f of all) if (distance(f, me) < 52 && !active.includes(f)) active.push(f)
        }
        realm.step(0.025, id, !coordinated || roomTicks-- > 0)
      }
    }
    realm.foes = all
    realm.inputs.set(id, still())
  }
  hub.tick(now)
  const victory = raidBefore?.won ? raidBefore : undefined
  const raidId = shared.raid ?? crypto.randomUUID()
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
    } else if (before.get(h.id) !== json(p)) {
      const [result] = await q('select wind_private.persist($1,$2,$3::jsonb,$4::jsonb,$5) v', [
        h.id,
        peer.version,
        p,
        position(h),
        power,
      ])
      peer.version = Number(result.v)
    } else if (force || now - peer.saved >= 30000) {
      // Walking and idle saves never rewrite gear, currencies or skills.
      const [result] = await q(
        'update public.characters set world_pos=$2::jsonb,save_version=save_version+1,updated_at=now() where id=$1 and save_version=$3 returning save_version',
        [h.id, position(h), peer.version],
      )
      if (!result) throw Error('Stale save version')
      peer.version = Number(result.save_version)
    } else return
    peer.saved = now
    before.set(h.id, json(p))
  }
  if (victory) for (const h of list()) await save(h)
  if (!duplicate) {
    client.seen = now
    client.seq = seq
    realm.inputs.set(id, still())
    for (const cmd of input.commands) {
      if (!cmd || typeof cmd !== 'object') continue
      if (cmd.type === 'trade') {
        const other = person(cmd.to)
        const result = negotiate(trades, me, blocked.has(cmd.to) ? undefined : other, cmd, now)
        if (result.swap && other) {
          // Persist class bindings on legacy gear before SQL moves it to a new owner.
          for (const [i, offer] of result.swap.offers.entries()) {
            if (offer.items.some((id) => id > 0)) before.delete(result.swap.ids[i])
          }
          await save(me)
          await save(other)
          const [row] = await q('select public.rpc_execute_trade($1::jsonb) result', [result.swap])
          for (const saved of row.result as Saved[]) {
            const h = realm.heroes.get(saved.id)!
            apply(h, saved)
            clients[saved.id].version = saved.version
            before.set(h.id, json(profile(h)))
          }
        }
        const event = { type: 'tradeState' as const, deal: result.deal, message: result.message }
        deliver(me, event)
        if (result.both && other) deliver(other, event)
      } else if (cmd.type === 'act') {
        const k = cmd.action,
          lock =
            typeof cmd.lock === 'string' && cmd.lock.length <= (k === 'sellBatch' ? 2048 : 512)
              ? cmd.lock
              : ''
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
          realm.reconcile(me)
          await save(me, true)
        } else realm.act(id, k, lock)
      } else if (cmd.type === 'chat' && typeof cmd.text === 'string' && now - client.chat >= 650) {
        client.chat = now
        const text = cmd.text.trim().slice(0, 160),
          party = /^\/p /i.test(text),
          whisper = /^\/w\s+(\w+)\s+(.+)/i.exec(text)
        if (!text || (/^\/w\b/i.test(text) && !whisper)) continue
        if (whisper) {
          const target = list().find(
            (h) => h.id !== id && h.name.toLowerCase() === whisper[1].toLowerCase(),
          )
          if (!target || blocked.has(target.name)) {
            deliver(me, {
              type: 'chat',
              name: 'Realm',
              lane: 'Whisper',
              text: target ? 'Whisper blocked' : whisper[1] + ' is currently offline',
            })
            continue
          }
          deliver(target, {
            type: 'chat',
            name: me.name,
            lane: 'Whisper',
            peer: me.name,
            text: '[Whisper] ' + whisper[2],
          })
          // No recipient receipt is available on this compatibility path.
          continue
        }
        for (const h of list()) {
          if (blocked.has(h.name) || (party && !hub.parties.get(me.name)?.includes(h.name))) continue
          deliver(h, {
            type: 'chat',
            name: me.name,
            lane: party ? 'Party' : undefined,
            text: party ? text.slice(3) : text,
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
        if (social.type === 'party_invite') {
          const target = person(social.to)
          if (!target || target.id === id || !clients[target.id] || now - clients[target.id].seen > 60000) {
            realm.message(me, invalidInvite)
            continue
          }
        }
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
            (!(social.type === 'manage' && (social.op === 'leave' || social.op === 'disband')) &&
              !validName(social.to)) ||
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
        if (social.type === 'manage' && social.op !== 'remove') {
          for (const name of hub.parties.get(me.name) ?? []) {
            const member = person(name)
            if (member) notices.add(member.id)
          }
        }
        hub.command(me.name, social, now)
      }
    }
    if (input.auto && client.preferences !== json(input.auto)) {
      client.preferences = json(input.auto)
      const [result] = await q('select public.rpc_save_character_snapshot($1,$2,$3::jsonb) result', [
        id,
        client.version,
        { auto: input.auto },
      ])
      client.version = (result.result as Saved).version
    }
  }
  if (input.commands.some((c) => c.type === 'act' && c.action === 'encounter') || victory)
    for (const h of list()) notices.add(h.id)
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
    if (peer.events.length > 64) {
      // A long replay can generate many hits after a quest. Retain its receipt.
      const receipts = peer.events.filter((e) => e.questReward).slice(-64)
      peer.events =
        receipts.length === 64
          ? receipts
          : [...receipts, ...peer.events.filter((e) => !e.questReward).slice(receipts.length - 64)]
    }
    if (events.some((e) => e.message) && ((h.room && !input.sync) || h.id !== id)) notices.add(h.id)
    if ((versions.get(h.id)?.active_room ?? '') !== h.room) {
      await q('update public.characters set active_room=$2 where id=$1', [h.id, h.room || null])
      notices.add(h.id)
    }
    await save(h, h.id === id && !duplicate && (fresh || !!input.flush))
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
  if (editSocial && !duplicate)
    await q(
      "update wind_private.realms set state=jsonb_set(state,'{social}',$1::jsonb),updated_at=now() where id='social:v2'",
      [hub.checkpoint()],
    )
  const roster = hub.roster(me.name)
  // Login and instanced rooms do not own the social coordinator's roster.
  if (
    (seq === 1 || input.sync || input.commands.some((c) => c.type !== 'act')) &&
    !editSocial &&
    (!coordinated || scope !== 'social:v2')
  ) {
    const [row] = await q("select state->'social' as social from wind_private.realms where id='social:v2'")
    if (row?.social) {
      const social = new Community()
      social.restore(row.social as Checkpoint['social'])
      social.people = hub.people
      const current = social.roster(me.name)
      roster.party = current.party
      roster.pending = current.pending
    }
  }
  messages.push({ type: 'roster', data: roster })
  const activeMembers = list().filter((h) => h.room === me!.room && now - clients[h.id].seen < 3500)
  const host = room
    ? elect(
        activeMembers.map((h) => h.id),
        room.raid ? undefined : person(enc.party(me.name)[0])?.id,
      )
    : undefined
  const send = (topic: string, payload: unknown) =>
    q("select realtime.send($1::jsonb,'sync',$2,true)", [payload, topic])
  // Wake the receiver. Payloads stay in its private, reconnectable queue.
  for (const key of notices) if (key !== id) await send('windreach:inbox:' + key, { tick: now })
  const sent = shared.sent ?? {}
  for (const key of Object.keys(sent)) if (!enc.rooms.has(key)) delete sent[key]
  if (
    room &&
    (host === id || room.won || input.commands.some((c) => c.type === 'act' && c.action === 'encounter')) &&
    !input.sync &&
    now - (sent[room.id] ?? 0) >= 170
  ) {
    sent[room.id] = now
    const { reward: _, ...safe } = room
    await send(roomTopic(room.id), { tick: now, room: safe, foes: own.foes })
  }
  const sim = realm.checkpoint()
  for (const h of list()) {
    const old = saves.get(h.id)?.simulation
    const part = {
      ...sim,
      heroes: [h],
      inputs: [[h.id, still()]],
      rush: sim.rush.filter(([key]) => key === h.id),
      attacks: sim.attacks.filter((a) => a.p === h.id),
      rooms: [],
      checks: [],
      raid: undefined,
      nodes: h.id === id ? sim.nodes : (old?.nodes ?? sim.nodes),
      assists: h.id === id ? sim.assists : (old?.assists ?? []),
      foes:
        h.id === id
          ? sim.foes.filter((f) => f.wait || f.hp !== f.max || f.evading || f.aggroTargetId)
          : (old?.foes ?? []),
    }
    await q(
      'insert into wind_private.realms(id,state) values($1,$2::jsonb) on conflict(id) do update set state=excluded.state,updated_at=now()',
      [h.id, { simulation: part, time: now, clients: { [h.id]: clients[h.id] } }],
    )
  }
  if (coordinated) {
    if (scope === 'social:v2') {
      for (const room of sim.rooms.filter((r) => !r.raid)) {
        const instance = {
          ...sim,
          rooms: [room],
          heroes: [],
          inputs: [],
          attacks: [],
          assists: [],
          rush: [],
          foes: [],
          nodes: [],
          checks: [],
          raid: undefined,
        }
        await q(
          'insert into wind_private.realms(id,state) values($1,$2::jsonb) on conflict(id) do update set state=excluded.state,updated_at=now()',
          ['room:' + room.id, { simulation: instance, time: now, social: hub.checkpoint() }],
        )
      }
      sim.rooms = []
    }
    const simulation = {
      ...sim,
      heroes: [],
      inputs: [],
      attacks: [],
      assists: [],
      rush: [],
      foes: [],
      nodes: [],
    }
    await q('update wind_private.realms set state=$1::jsonb,updated_at=now() where id=$2', [
      {
        time: now,
        simulation,
        social: hub.checkpoint(),
        trades,
        sent,
        raid: enc.raid ? raidId : undefined,
      },
      scope,
    ])
  }
  if (!room) own.foes = own.foes.filter((f) => f.wait || f.aggroTargetId || f.hp !== f.max)
  own.events = own.events.filter((e) => e.message)
  const instance = enc.room(me)
  return {
    frame: own,
    ack: seq,
    version: client.version,
    messages,
    online: list().length,
    tick: now,
    host,
    instance: instance
      ? { ...instance, summary: instance.summary.has(id) ? [[id, instance.summary.get(id)!]] : [] }
      : undefined,
  }
}
