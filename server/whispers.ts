import type { Query } from './online.ts'
import { validName } from '../src/classes.ts'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
type Request = {
  id: string
  mail: 'party' | 'send' | 'resume' | 'ack'
  key: string
  to: string
  text: string
}

// Run inside the authenticated Edge transaction. Neither participant's identity
// nor the destination topic comes from a client-supplied presence record.
export async function mail(q: Query, uid: string, input: Request) {
  const { id, key, to, text, mail } = input
  if (!uuid.test(id) || (mail !== 'resume' && !uuid.test(key))) throw Error('Invalid input')
  const [owner] = await q('select nickname from public.characters where id=$1 and user_id=$2 for update', [
    id,
    uid,
  ])
  if (!owner) throw Error('Character unavailable')
  const broadcast = (target: unknown, event: string, payload: object) =>
    q('select realtime.send($1::jsonb,$2,$3,true)', [payload, event, 'windreach:tell:' + target])
  if (mail === 'ack') {
    // Serialize simultaneous member receipts so exactly the last one completes the send.
    const group = await q(
      'select recipient,delivered from wind_private.whispers where id=$1 order by recipient for update',
      [key],
    )
    const [row] = await q(
      'update wind_private.whispers set delivered=true,body=null where id=$1 and recipient=$2 and not delivered returning sender',
      [key, id],
    )
    if (row && group.every((r) => r.delivered || r.recipient === id))
      await broadcast(row.sender, 'receipt', { key })
    return {}
  }
  const blocked = `exists(select 1 from public.social_relations where status='blocked' and
    ((requester_char_id=$1 and target_char_id=c.id) or (target_char_id=$1 and requester_char_id=c.id)))`
  if (mail === 'resume') {
    return {
      receipts: await q(
        "select id as key from wind_private.whispers where sender=$1 and sent>now()-interval '20 seconds' group by id having bool_and(delivered)",
        [id],
      ),
      messages: (
        await q(
          `select w.id as key,c.nickname as name,w.body as text,c.id,w.party from wind_private.whispers w
      join public.characters c on c.id=w.sender where w.recipient=$1 and not w.delivered
      and w.sent>now()-interval '15 seconds' and not ${blocked} order by w.sent limit 24`,
          [id],
        )
      ).map(({ party, ...message }) => (party ? { ...message, party } : message)),
    }
  }
  const party = mail === 'party'
  if (
    (!party && (mail !== 'send' || !validName(to))) ||
    typeof text !== 'string' ||
    !text.trim() ||
    text.length > 160
  )
    throw Error('Invalid input')
  let names = [to]
  if (party) {
    const [social] = await q(
      "select state->'social'->'parties' parties from wind_private.realms where id='social:v2'",
    )
    const members = new Map<string, string[]>(social?.parties as [string, string[]][] | undefined).get(
      String(owner.nickname),
    )
    if (!members?.includes(String(owner.nickname))) return { error: 'Join a party first' }
    names = members.filter((n) => n !== owner.nickname)
  }
  const targets = await q(
    `select c.id,c.nickname,${blocked} as blocked,
    exists(select 1 from wind_private.realms r where r.id=c.id::text and
      (r.state->'clients'->c.id::text->>'seen')::bigint > extract(epoch from now())*1000-60000) as live
    from public.characters c where c.nickname_lower=any(string_to_array(lower($2),',')) and c.id<>$1 order by c.id`,
    [id, names.join(',')],
  )
  if (!party) {
    const [target] = targets
    if (!target) return { error: 'Choose another existing rider' }
    if (target.blocked) return { error: 'Whisper blocked' }
    if (!target.live) return { error: target.nickname + ' is currently offline' }
  }
  const recipients = targets.filter((t) => t.live && !t.blocked)
  if (!recipients.length) return { error: 'No other party members online' }
  await q("delete from wind_private.whispers where sent < now()-interval '2 minutes'")
  const [recent] = await q(
    "select count(distinct id)::int n from wind_private.whispers where sender=$1 and sent>now()-interval '5 seconds'",
    [id],
  )
  if (Number(recent.n) >= 8) return { error: 'Slow down' }
  const previous = await q('select sender,recipient,party from wind_private.whispers where id=$1', [key])
  if (
    previous.length &&
    (previous.length !== recipients.length ||
      previous.some(
        (r) => r.sender !== id || r.party !== party || !recipients.some((t) => t.id === r.recipient),
      ))
  )
    return { error: 'Recipients changed. Send a new message.' }
  let delivered = true
  for (const target of recipients) {
    const [row] = await q(
      `insert into wind_private.whispers(id,sender,recipient,body,party) values($1,$2,$3,$4,$5)
    on conflict(id,recipient) do update set sent=now() where whispers.sender=$2 and whispers.party=$5 and (whispers.delivered or whispers.body=$4) returning delivered`,
      [key, id, target.id, text, party],
    )
    if (!row) throw Error('Invalid input')
    if (!row.delivered) {
      delivered = false
      await broadcast(target.id, 'chat', { key, id, name: owner.nickname, text, party })
    }
  }
  return { peer: party ? undefined : recipients[0].nickname, delivered }
}
