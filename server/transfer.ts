// Run on the trusted, stopped LAN server. Redirect stdout to a private file.
import { DatabaseSync } from 'node:sqlite'
import { migrate } from '../src/game.ts'
import { derived } from '../src/progression.ts'
import { validName } from '../src/classes.ts'
const name = process.argv[2]
if (!validName(name)) throw Error('Supply the registered LAN nickname')
const db = new DatabaseSync((process.env.REALM_DIR || '.realm') + '/characters.sqlite', { readOnly: true })
const row = db
  .prepare('select data from profiles join characters using(token) where characters.name=?')
  .get(name)
db.close()
if (!row) throw Error('Character unavailable')
const data = JSON.parse(String(row.data)),
  p = migrate(data.profile ?? data)
const payload = Buffer.from(JSON.stringify(p)).toString('base64')
console.log(`insert into wind_private.transfers(source_name,payload,power)
values ('${name.toLowerCase()}',convert_from(decode('${payload}','base64'),'UTF8')::jsonb,${derived(p).cp})
on conflict(source_name) do update set code=gen_random_uuid(),payload=excluded.payload,power=excluded.power,expires_at=now()+interval '24 hours'
where wind_private.transfers.claimed_at is null returning code,expires_at;`)
