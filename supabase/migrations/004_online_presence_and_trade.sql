begin;
drop policy if exists windreach_main_read on realtime.messages;
drop policy if exists windreach_read on realtime.messages;
create policy windreach_read on realtime.messages for select to authenticated using(
 (select realtime.topic())='windreach:raid:ignis' or
 (select realtime.topic()) in (select 'windreach:inbox:'||id::text from public.characters where user_id=(select auth.uid())) or
 (select realtime.topic()) in (select 'windreach:dungeon:'||active_room from public.characters where user_id=(select auth.uid()) and active_room like 'vault%'));
create policy windreach_main_read on realtime.messages for select to authenticated using (
 (select realtime.topic())='windreach:realm:main' and extension in ('presence','broadcast'));
drop policy if exists windreach_write on realtime.messages;
create policy windreach_write on realtime.messages for insert to authenticated with check (
 (select realtime.topic())='windreach:realm:main' and extension in ('presence','broadcast'));

alter table public.economy_audit_log drop constraint if exists economy_audit_log_event_check;
alter table public.economy_audit_log add constraint economy_audit_log_event_check check
(event in ('forge_attempt','item_destroyed','mount_craft_attempt','bag_expand','raid_reward','player_trade'));
create unique index if not exists one_trade_per_party on public.economy_audit_log(character_id,(details->>'key')) where event='player_trade';

-- Called only by the authenticated Edge transaction with the server's locked deal.
create or replace function public.rpc_execute_trade(d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 ids uuid[]:=array[(d->'ids'->>0)::uuid,(d->'ids'->>1)::uuid];
 amounts bigint[]:=array[0,0]; serials integer[]:=array[0,0]; sizes integer[]:=array[0,0]; caps integer[]:=array[0,0];
 wallets jsonb[]:=array['{}'::jsonb,'{}'::jsonb]; moved uuid[]:='{}'; recipients int[]:='{}';
 mats text[]:=array['enhancement_stones','refined_iron','starlight_crystals'];
 c public.characters; o jsonb; it public.character_items; n int; j int; k int; t int; mat text; seen int[]; sz int; sn int;
begin
 if ids[1]=ids[2] or (d->>'key')::uuid is null or d->>'accepted' is distinct from 'true'
 or coalesce((d->>'expires')::bigint,0)<=extract(epoch from clock_timestamp())*1000 then raise exception 'Expired trade';end if;
 perform id from public.characters where id=any(ids) order by id asc for update;
 if exists(select from public.social_relations where status='blocked' and requester_char_id=any(ids) and target_char_id=any(ids)) then raise exception 'Blocked';end if;
 for n in 1..2 loop
   select * into strict c from public.characters where id=ids[n];
   o:=d->'offers'->(n-1);
   if o->>'locked' is distinct from 'true' or o->>'confirmed' is distinct from 'true' or
    jsonb_typeof(o->'items') is distinct from 'array' or jsonb_array_length(o->'items')>4 then raise exception 'Invalid offer';end if;
   amounts[n]:=(o->>'gold')::bigint;
   if amounts[n] is null or amounts[n]<0 or amounts[n]>c.gold then raise exception 'Insufficient gold';end if;
   wallets[n]:=c.currencies;
   caps[n]:=c.bag_capacity;
   select count(*),greatest(coalesce(max(serial_no),0),coalesce((c.progress->'growth'->>'serial')::int,0)) into sz,sn from public.character_items where character_id=c.id;
   sizes[n]:=sz;serials[n]:=sn;
 end loop;
 for n in 1..2 loop
   t:=3-n;seen:='{}';
   select * into strict c from public.characters where id=ids[n];
   for k in select value::int from jsonb_array_elements_text(d->'offers'->(n-1)->'items') loop
     if k=any(seen) then raise exception 'Repeated item';end if;
     seen:=array_append(seen,k);
     if k between -5 and -3 then
       mat:=mats[-k-2];
       if coalesce((c.currencies->>mat)::int,0)<1 or (c.progress->'growth'->'stackLocks') @> jsonb_build_array(-k) then raise exception 'Material unavailable';end if;
       wallets[n]:=wallets[n]||jsonb_build_object(mat,(wallets[n]->>mat)::int-1);
       wallets[t]:=wallets[t]||jsonb_build_object(mat,(wallets[t]->>mat)::int+1);
     else
       select * into strict it from public.character_items where character_id=c.id and serial_no=k and not is_locked and not is_equipped for update;
       if (c.progress->'growth'->>'smithGift')::int=k and exists(select from public.character_quests where character_id=c.id and quest_id=2 and status='active') then raise exception 'Quest item';end if;
       moved:=array_append(moved,it.id);recipients:=array_append(recipients,t);
       sizes[n]:=sizes[n]-1;sizes[t]:=sizes[t]+1;
     end if;
   end loop;
 end loop;
 for j in 1..cardinality(moved) loop
   t:=recipients[j];serials[t]:=serials[t]+1;
   update public.character_items set character_id=ids[t],serial_no=serials[t] where id=moved[j];
 end loop;
 for n in 1..2 loop
   if sizes[n]>caps[n] then raise exception 'Bag full';end if;
   update public.characters set gold=gold-amounts[n]+amounts[3-n],currencies=wallets[n],
    progress=jsonb_set(progress,'{growth,serial}',to_jsonb(serials[n])),save_version=save_version+1,updated_at=now() where id=ids[n];
   insert into public.economy_audit_log(character_id,event,details) values(ids[n],'player_trade',d);
 end loop;
 return jsonb_build_array(wind_private.hydrate(ids[1]),wind_private.hydrate(ids[2]));
end $$;
revoke all on function public.rpc_execute_trade(jsonb) from public,anon,authenticated;
grant execute on function public.rpc_execute_trade(jsonb) to service_role;
commit;
