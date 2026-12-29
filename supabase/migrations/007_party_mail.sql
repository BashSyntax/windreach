begin;
-- A single send has one receipt per recipient. Keep mailbox rows server-only.
alter table wind_private.whispers add column if not exists party boolean not null default false;
do $$
begin
 if exists(select from pg_constraint where conrelid='wind_private.whispers'::regclass
           and contype='p' and cardinality(conkey)=1) then
   alter table wind_private.whispers drop constraint whispers_pkey,
     add primary key(id,recipient);
 end if;
end $$;
alter table wind_private.whispers enable row level security;
revoke all on wind_private.whispers from public, anon, authenticated;
commit;
