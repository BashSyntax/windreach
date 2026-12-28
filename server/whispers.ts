import type { Query } from './online.ts'
import { validName } from '../src/classes.ts'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
type Request = { id: string; mail: 'send' | 'resume' | 'ack'; key: string; to: string; text: string }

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
    const [row] = await q(
      'update wind_private.whispers set delivered=true,body=null where id=$1 and recipient=$2 returning sender',
      [key, id],
    )
    if (row) await broadcast(row.sender, 'receipt', { key })
    return {}
  }
  const blocked = `exists(select 1 from public.social_relations where status='blocked' and
    ((requester_char_id=$1 and target_char_id=c.id) or (target_char_id=$1 and requester_char_id=c.id)))`
  if (mail === 'resume') {
    return {
      receipts: await q(
        "select id as key from wind_private.whispers where sender=$1 and delivered and sent>now()-interval '20 seconds'",
        [id],
      ),
      messages: await q(
        `select w.id as key,c.nickname as name,w.body as text,c.id from wind_private.whispers w
      join public.characters c on c.id=w.sender where w.recipient=$1 and not w.delivered
      and w.sent>now()-interval '15 seconds' and not ${blocked} order by w.sent limit 24`,
        [id],
      ),
    }
  }
  if (mail !== 'send' || !validName(to) || typeof text !== 'string' || !text.trim() || text.length > 160)
    throw Error('Invalid input')
  const [target] = await q(
    `select c.id,c.nickname,${blocked} as blocked,
    exists(select 1 from wind_private.realms r where r.id=c.id::text and
      (r.state->'clients'->c.id::text->>'seen')::bigint > extract(epoch from now())*1000-60000) as live
    from public.characters c where c.nickname_lower=lower($2)`,
    [id, to],
  )
  if (!target || target.id === id) return { error: 'Choose another existing rider' }
  if (target.blocked) return { error: 'Whisper blocked' }
  if (!target.live) return { error: target.nickname + ' is currently offline' }
  await q("delete from wind_private.whispers where sent < now()-interval '2 minutes'")
  const [recent] = await q(
    "select count(*)::int n from wind_private.whispers where sender=$1 and sent>now()-interval '5 seconds'",
    [id],
  )
  if (Number(recent.n) >= 8) return { error: 'Slow down' }
  const [row] = await q(
    `insert into wind_private.whispers(id,sender,recipient,body) values($1,$2,$3,$4)
    on conflict(id) do update set sent=now() where whispers.sender=$2 and whispers.recipient=$3 and (whispers.delivered or whispers.body=$4) returning delivered`,
    [key, id, target.id, text],
  )
  if (!row) throw Error('Invalid input')
  if (!row.delivered) await broadcast(target.id, 'chat', { key, id, name: owner.nickname, text })
  return { peer: target.nickname, delivered: row.delivered }
}
