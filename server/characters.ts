import type { DatabaseSync } from 'node:sqlite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { starter, migrate } from '../src/game.ts'
import { roles, validName, type Role } from '../src/classes.ts'

export function registry(db: DatabaseSync) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS characters(token TEXT PRIMARY KEY,name TEXT NOT NULL COLLATE NOCASE UNIQUE)',
  )
  const reserve = db.prepare('INSERT INTO characters(token,name) VALUES (?,?)')
  const byName = db.prepare('SELECT token FROM characters WHERE name=?')
  const byToken = db.prepare('SELECT name FROM characters WHERE token=?')
  const get = db.prepare('SELECT data FROM profiles WHERE token=?')
  const save = db.prepare('INSERT OR REPLACE INTO profiles(token,data) VALUES (?,?)')
  function read(token: string) {
    const row = get.get(token)
    if (!row) return
    const data = JSON.parse(String(row.data))
    return migrate(data.profile ?? data)
  }
  const available = (name: string) =>
    !['mira', 'bram', 'elderkael', 'quartermaster', 'stablemaster', 'realm'].includes(name.toLowerCase()) &&
    !byName.get(name)
  function registered(token: string) {
    const p = read(token)
    if (!p) return
    if (byToken.get(token)) return p
    if (validName(p.name) && available(p.name)) {
      reserve.run(token, p.name)
      return p
    }
  }
  for (const row of db
    .prepare('SELECT token FROM profiles WHERE token NOT IN (SELECT token FROM characters) ORDER BY rowid')
    .all())
    registered(String(row.token))
  function create(name: string, role: Role, claim = '') {
    const token = claim || randomUUID()
    db.exec('BEGIN IMMEDIATE')
    try {
      const p = claim ? read(token) : { ...starter(name), role }
      if (!p || byToken.get(token) || !available(name)) {
        db.exec('ROLLBACK')
        return
      }
      reserve.run(token, name)
      save.run(token, JSON.stringify({ version: 2, profile: { ...p, name } }))
      db.exec('COMMIT')
      return token
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  async function api(req: IncomingMessage, res: ServerResponse, next: () => void) {
    if (!req.url?.startsWith('/api/characters')) return next()
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    function send(status: number, body: unknown) {
      res.statusCode = status
      res.end(JSON.stringify(body))
    }
    const url = new URL(req.url, 'http://realm')
    if (req.method === 'GET' && url.pathname === '/api/characters/check-name') {
      const name = url.searchParams.get('name')
      const valid = validName(name),
        free = valid && available(name)
      return send(200, {
        valid,
        available: free,
        reason: !valid ? 'Letters & numbers only' : free ? 'Available' : 'Already taken',
      })
    }
    if (req.method !== 'POST') return send(405, {})
    if (
      req.headers.origin &&
      !['http://', 'https://'].some((s) => req.headers.origin === s + req.headers.host)
    )
      return send(403, {})
    try {
      let raw = ''
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 1024) return send(413, {})
      }
      const data = JSON.parse(raw)
      if (url.pathname === '/api/characters/current') {
        if (typeof data.token !== 'string') return send(400, {})
        const p = registered(data.token)
        if (p) return send(200, { name: p.name, role: p.role, level: p.level })
        const legacy = read(data.token)
        return send(200, { claim: !!legacy, role: legacy?.role })
      }
      const { name, claim } = data,
        role = data.role ?? data.class ?? 'Warrior'
      if (!validName(name) || !roles.includes(role) || (claim !== undefined && typeof claim !== 'string'))
        return send(400, { reason: 'Invalid nickname or class' })
      const token = create(name, role, claim)
      return token
        ? send(201, { token, name, role: claim ? read(token)?.role : role })
        : send(409, { reason: 'Already taken' })
    } catch {
      return send(400, { reason: 'Invalid character request' })
    }
  }
  return { registered, api, create, available }
}
