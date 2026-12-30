-- Preserve ownership rows and unlock times. Both persist and craft RPCs
-- supply the historical seal grade, so normalize both paths on insertion.
create or replace function wind_private.mount_rarity() returns trigger
language plpgsql set search_path='' as $$
begin
  new.rarity := substr('CCBBAASMSSASM', new.mount_id::integer + 1, 1);
  return new;
end $$;
revoke all on function wind_private.mount_rarity() from public, anon, authenticated;
drop trigger if exists mount_rarity on public.character_mounts;
create trigger mount_rarity before insert or update of mount_id,rarity on public.character_mounts
for each row execute function wind_private.mount_rarity();
update public.character_mounts set rarity=substr('CCBBAASMSSASM',mount_id::integer+1,1)
where rarity <> substr('CCBBAASMSSASM',mount_id::integer+1,1);
