import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
export const alice = '00000000-0000-4000-8000-000000000001',
  bob = '00000000-0000-4000-8000-000000000002'
export async function database() {
  const db = new PGlite()
  await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth; create table auth.users(id uuid primary key,is_anonymous boolean);
 insert into auth.users values ('${alice}',true),('${bob}',false);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create schema realtime;create table realtime.messages(extension text); alter table realtime.messages enable row level security;
 create function realtime.topic() returns text language sql as $$select current_setting('realtime.topic',true)$$;
 create table events(payload jsonb,event text,topic text);
 create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$ insert into events values($1,$2,$3) $$;
 grant usage on schema auth,realtime to authenticated,anon;
 grant select,insert on realtime.messages to authenticated;
 set request.jwt.claim.sub='${alice}';`)
  for (let pass = 0; pass < 2; pass++)
    for (const file of [
      '001_windreach_core_schema',
      '002_rls_and_atomic_rpcs',
      '003_realtime_whispers',
      '004_online_presence_and_trade',
      '005_whisper_receipts',
      '006_patrol',
      '007_party_mail',
      '008_checkpoint_equipment',
      '009_astral_mounts',
      '010_quest_claims',
      '011_mount_archetypes',
      '012_realtime_presence_sync',
    ]) {
      await db.exec(readFileSync('supabase/migrations/' + file + '.sql', 'utf8'))
    }
  return db
}
