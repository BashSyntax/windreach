import { headers, preflight } from './cors.ts'
import postgres from 'postgres'
import { createClient } from '@supabase/supabase-js'
import { mail } from '../../../server/whispers.ts'
import { advance, validate, type Query } from '../../../server/online.ts'

const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
}).auth
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, {
  prepare: false,
  max: 4,
  idle_timeout: 15,
  connect_timeout: 6,
})
const error = (message: string, status: number) => Response.json({ message }, { status, headers })
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return preflight()
  if (request.method !== 'POST') return error('POST required', 405)
  const jwt = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!jwt) return error('Sign in required', 401)
  if (Number(request.headers.get('content-length')) > 300000) return error('Request too large', 413)
  try {
    const { data, error: invalid } = await auth.getClaims(jwt)
    if (invalid || !data?.claims.sub || data.claims.role !== 'authenticated')
      return error('Sign in required', 401)
    const raw = await request.text()
    if (raw.length > 280000) return error('Request too large', 413)
    const input = JSON.parse(raw)
    if (!input?.mail) validate(input)
    const reply = await sql.begin(async (tx) => {
      const query: Query = async (query, params = []) => {
        const args = params.map((v) =>
          v !== null && typeof v === 'object'
            ? tx.json(v as postgres.JSONValue)
            : (v as string | number | boolean | null),
        )
        return [...(await tx.unsafe(query, args))]
      }
      return input.mail ? mail(query, data.claims.sub, input) : advance(query, data.claims.sub, input)
    })
    return Response.json(reply, { headers })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (e instanceof postgres.PostgresError && e.code === '23505')
      return Response.json(
        { code: e.code, message: 'Equipment checkpoint conflict' },
        { headers, status: 422 },
      )
    if (msg === 'Lease expired') return error(msg, 410)
    if (msg === 'Slow down') return error(msg, 429)
    if (msg === 'Stale save version' || msg === 'Character unavailable') return error(msg, 409)
    if (msg === 'Invalid input' || e instanceof SyntaxError) return error('Invalid request', 400)
    console.error('Realm transaction failed', e instanceof postgres.PostgresError ? e.code : 'runtime')
    return error('Realm unavailable', 503)
  }
})
