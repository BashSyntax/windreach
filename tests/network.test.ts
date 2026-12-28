import test from 'node:test'
import assert from 'node:assert/strict'
import { database, alice, bob } from './postgres.ts'
import { preflight, headers } from '../supabase/functions/realm/cors.ts'
import { advance } from '../server/online.ts'
import { still } from '../src/game.ts'
import type { Input, Saved } from '../src/backend/protocol.ts'

test('realm OPTIONS and POST share a 24-hour preflight cache', () => {
  const response = preflight()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Access-Control-Max-Age'), '86400')
  assert.equal(headers['Access-Control-Max-Age'], '86400')
})

test('independent 25s combat checkpoints and forge transactions lock only their owner and persist quest progress', async () => {
  const db = await database()
  try {
    let now = Date.now()
    async function actor(uid: string, name: string) {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid])
      const hero = (await db.query<{ s: Saved }>("select rpc_create_character($1,'warrior') s", [name]))
        .rows[0].s
      await db.query(
        `update characters set gold=800,currencies=currencies||'{"enhancement_stones":8}'::jsonb,world_pos='{"x":0,"z":-15}' where id=$1`,
        [hero.id],
      )
      const req: Input = {
        id: hero.id,
        seq: 1,
        session: crypto.randomUUID(),
        motion: still(),
        version: hero.version,
        runs: [],
        commands: [],
        flush: true,
      }
      let locks = 0
      const send = () =>
        db.transaction((tx) =>
          advance(
            async (sql, args) => {
              if (/for update/i.test(sql)) {
                assert.match(sql, /characters where id=\$1 for update/i)
                assert.deepEqual(args, [hero.id])
                locks++
              }
              if (sql.startsWith('insert into wind_private.realms')) assert.equal(args?.[0], hero.id)
              return (await tx.query<Record<string, unknown>>(sql, args)).rows
            },
            uid,
            req,
            now,
          ),
        )
      await send()
      return async () => {
        req.seq++
        req.commands = [
          { type: 'act', action: 'elder' },
          { type: 'act', action: 'train', lock: '0,0' },
          { type: 'act', action: 'train', lock: '5,0' },
          { type: 'act', action: 'enhance', lock: '1,1' },
        ]
        req.runs = [
          [100, still(), [{ type: 'act', action: 0 }]],
          [900, still(), []],
        ]
        const result = await send()
        const replay = await send()
        assert.equal(replay.version, result.version)
        const p = (await db.query<{ s: Saved }>('select wind_private.hydrate($1) s', [hero.id])).rows[0].s
          .profile
        assert.equal(p.quest, 1)
        assert.equal(p.growth.gear[0].plus, 1)
        assert.equal(locks, 3)
        req.seq++
        req.commands = []
        await assert.rejects(send(), /Slow down/)
        req.runs = [[1, still(), [{ type: 'act', action: 'expandBag' }]]]
        await assert.rejects(send(), /Invalid input/)
      }
    }
    const a = await actor(alice, 'Atlas'),
      b = await actor(bob, 'Meridian')
    now += 25000
    await Promise.all([a(), b()])
    const states = await db.query<{ count: number }>(
      "select jsonb_array_length(state->'simulation'->'foes') as count from wind_private.realms",
    )
    assert.deepEqual(
      states.rows.map((row) => row.count),
      [0, 0],
    )
  } finally {
    await db.close()
  }
})
