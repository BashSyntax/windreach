-- persist() replaces characters.progress in the same transaction as rewards.
-- Reject a stale snapshot as a whole. Merging just its ids could roll back loot.
create or replace function wind_private.protect_quest_claims() returns trigger
language plpgsql set search_path = '' as $$
declare
  period text;
  previous_cycle jsonb;
  incoming_cycle jsonb;
begin
  if not (coalesce(new.progress->'claimedQuestIds','[]'::jsonb)
          @> coalesce(old.progress->'claimedQuestIds','[]'::jsonb))
     or coalesce((new.progress#>>'{journal,stage}')::int,0)
          < coalesce((old.progress#>>'{journal,stage}')::int,0)
     or coalesce((new.progress->>'patrols')::int,0) < coalesce((old.progress->>'patrols')::int,0)
  then raise exception 'Quest history regression'; end if;
  foreach period in array array['Daily','Weekly','Monthly'] loop
    previous_cycle := old.progress->'journal'->period;
    incoming_cycle := new.progress->'journal'->period;
    if coalesce(incoming_cycle->>'key','') < previous_cycle->>'key'
       or (incoming_cycle->>'key' = previous_cycle->>'key'
           and not (coalesce(incoming_cycle->'claimed','[]'::jsonb) @> (previous_cycle->'claimed')))
    then raise exception 'Quest cycle regression: %',period; end if;
  end loop;
  return new;
end $$;
revoke all on function wind_private.protect_quest_claims() from public, anon, authenticated;
drop trigger if exists protect_quest_claims on public.characters;
create trigger protect_quest_claims before update of progress on public.characters
for each row execute function wind_private.protect_quest_claims();
