import postgres from 'postgres'
import { createClient } from '@supabase/supabase-js'
import { advance, validate } from '../../../server/online.ts'

const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
}).auth
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, {
  prepare: false,
  max: 1,
  idle_timeout: 15,
  connect_timeout: 6,
})
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const error = (message: string, status: number) => Response.json({ message }, { status, headers })
Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'POST') return error('POST required', 405)
  const jwt = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!jwt) return error('Sign in required', 401)
  if (Number(request.headers.get('content-length')) > 12000) return error('Request too large', 413)
  try {
    const { data, error: invalid } = await auth.getClaims(jwt)
    if (invalid || !data?.claims.sub || data.claims.role !== 'authenticated')
      return error('Sign in required', 401)
    const raw = await request.text()
    if (raw.length > 10000) return error('Request too large', 413)
    const input = JSON.parse(raw)
    validate(input)
    const reply = await sql.begin(async (tx) =>
      advance(
        async (query, params = []) => {
          const args = params.map((v) =>
            v !== null && typeof v === 'object'
              ? tx.json(v as postgres.JSONValue)
              : (v as string | number | boolean | null),
          )
          return [...(await tx.unsafe(query, args))]
        },
        data.claims.sub,
        input,
      ),
    )
    return Response.json(reply, { headers })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg === 'Lease expired') return error(msg, 410)
    if (msg === 'Slow down') return error(msg, 429)
    if (msg === 'Stale save version' || msg === 'Character unavailable') return error(msg, 409)
    if (msg === 'Invalid input' || e instanceof SyntaxError) return error('Invalid request', 400)
    console.error('Realm transaction failed', e instanceof postgres.PostgresError ? e.code : 'runtime')
    return error('Realm unavailable', 503)
  }
})
