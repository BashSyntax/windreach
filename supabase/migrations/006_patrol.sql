-- Quest 7 remains the campaign cursor after completion. Derive its state
-- on both halves of persist's upsert, including old saves with a partial lap.
create or replace function wind_private.patrol_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.quest_id = 7 then
    if exists (select from public.characters c where c.id=new.character_id
      and coalesce((c.progress->>'patrols')::int,0)>0
      and c.progress->>'patrolActive' is distinct from 'true') then
      new.status := 'complete';
      new.progress := '{"count":0}';
    else
      new.status := 'active';
    end if;
  end if;
  return new;
end $$;
revoke all on function wind_private.patrol_status() from public, anon, authenticated;
drop trigger if exists set_patrol_status on public.character_quests;
create trigger set_patrol_status before insert or update on public.character_quests
for each row execute function wind_private.patrol_status();
update public.character_quests set progress=progress where quest_id=7 and status='active';
