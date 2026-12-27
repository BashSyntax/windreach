import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
export async function returning(page, name = 'Kael', overrides = {}) {
  const token = 'fixture' + name
  const db = new DatabaseSync(join(process.env.REALM_DIR, 'characters.sqlite'))
  db.prepare('INSERT OR IGNORE INTO profiles(token,data) VALUES(?,?)').run(
    token,
    JSON.stringify({ story: 2, name, role: 'Warrior', ...overrides }),
  )
  db.close()
  await page.addInitScript((t) => {
    if (!sessionStorage.rider) sessionStorage.rider = t
  }, token)
}
