-- Reapplicable after 011. Never grant client writes to the transaction's
-- sync, inbox or tell channels. Instance peers use a separate topic.
begin;
alter table realtime.messages enable row level security;
drop policy if exists windreach_main_read on realtime.messages;
drop policy if exists windreach_write on realtime.messages;
drop policy if exists windreach_peers_read on realtime.messages;
drop policy if exists windreach_peers_write on realtime.messages;

create policy windreach_main_read on realtime.messages for select to authenticated using (
  (select realtime.topic()) = 'windreach:realm:main' and extension in ('presence','broadcast')
);
create policy windreach_write on realtime.messages for insert to authenticated with check (
  (select realtime.topic()) = 'windreach:realm:main' and extension in ('presence','broadcast')
);

create policy windreach_peers_read on realtime.messages for select to authenticated using (
  extension in ('presence','broadcast') and (select realtime.topic()) in (
    select case when active_room like 'rift%' then 'windreach:raid:ignis:peers'
                when active_room like 'vault%' then 'windreach:dungeon:' || active_room || ':peers' end
    from public.characters where user_id = (select auth.uid()) and active_room is not null
  )
);
create policy windreach_peers_write on realtime.messages for insert to authenticated with check (
  extension in ('presence','broadcast') and (select realtime.topic()) in (
    select case when active_room like 'rift%' then 'windreach:raid:ignis:peers'
                when active_room like 'vault%' then 'windreach:dungeon:' || active_room || ':peers' end
    from public.characters where user_id = (select auth.uid()) and active_room is not null
  )
);
commit;
