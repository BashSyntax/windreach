begin;
-- Dedicated mailboxes. Only the recipient may read a whisper channel.
drop policy if exists windreach_tell_read on realtime.messages;
create policy windreach_tell_read on realtime.messages for select to authenticated using (
  extension='broadcast' and (select realtime.topic()) in (
    select 'windreach:tell:'||id::text from public.characters where user_id=(select auth.uid())
  )
);
drop policy if exists windreach_tell_write on realtime.messages;
create policy windreach_tell_write on realtime.messages for insert to authenticated with check (
  extension='broadcast' and (select realtime.topic()) ~ '^windreach:tell:[0-9a-f-]{36}$'
);
commit;
