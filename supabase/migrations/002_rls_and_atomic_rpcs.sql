begin;
alter table public.characters add column if not exists active_room text;
-- Owners can read private data. All mutations go through narrow validated routines.
drop policy if exists owner on public.profiles;
create policy owner on public.profiles for select to authenticated using(id=(select auth.uid()));
drop policy if exists owner on public.characters;
create policy owner on public.characters for select to authenticated using(user_id=(select auth.uid()));
do $$ declare t text; begin
 foreach t in array array['character_skills','character_items','character_mounts','character_quests'] loop
   execute format('drop policy if exists owner on public.%I',t);
   execute format('create policy owner on public.%I for select to authenticated using(character_id in (select id from public.characters where user_id=(select auth.uid())))',t);
 end loop;
end $$;
drop policy if exists participants on public.social_relations;
create policy participants on public.social_relations for select to authenticated using(
 requester_char_id in (select id from public.characters where user_id=(select auth.uid())) or
 (status<>'blocked' and target_char_id in (select id from public.characters where user_id=(select auth.uid()))));
drop policy if exists hall on public.raid_records;
create policy hall on public.raid_records for select to authenticated using(true);
grant select on public.profiles,public.characters,public.character_items,public.character_skills,public.character_mounts,public.character_quests,public.social_relations,public.raid_records to authenticated;
-- No policies on audit or checkpoint tables. The Edge DB connection owns them.
create or replace function wind_private.ensure_profile() returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null then raise exception 'Sign in required'; end if;
 insert into public.profiles(id,is_guest) select id,coalesce(is_anonymous,true) from auth.users where id=u
 on conflict(id) do update set last_seen_at=now(),is_guest=excluded.is_guest;
 return u;
end $$;
create or replace function public.rpc_resume() returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=wind_private.ensure_profile();
begin return (select is_guest from public.profiles where id=u); end $$;

create or replace function wind_private.owned(cid uuid) returns public.characters language plpgsql security definer set search_path='' as $$
declare c public.characters;
begin
 select * into strict c from public.characters where id=cid and user_id=auth.uid() for update;
 return c;
end $$;

create or replace function wind_private.hydrate(cid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',id,'version',save_version,'cp',combat_power,'position',world_pos,'auto',auto_config,
 'profile',c.progress||jsonb_build_object('name',nickname,'role',initcap(class_id),'level',level,'gold',gold,'xp',xp,
 'bagCapacity',bag_capacity,'equipped',coalesce(active_mount_id::int,-1),
 'mounts',coalesce((select jsonb_agg(mount_id::int order by unlocked_at,mount_id) from public.character_mounts where character_id=cid),'[]'),
 'quest',coalesce((select max(quest_id) from public.character_quests where character_id=cid),0),
 'progress',coalesce((select (progress->>'count')::int from public.character_quests where character_id=cid and status='active' order by quest_id desc limit 1),0),
 'potions',currencies->'potions','greater',currencies->'greater_potions','seals',currencies->'mount_seals',
 'shards',currencies->'mount_shards','dragonShards',currencies->'dragon_shards','cores',currencies->'ancient_dragon_cores',
 'growth',(c.progress->'growth')||jsonb_build_object(
 'stats',jsonb_build_array(stats->'STR',stats->'AGI',stats->'INT',stats->'VIT'),
 'stones',currencies->'enhancement_stones','iron',currencies->'refined_iron','stars',currencies->'starlight_crystals',
 'ranks',(select jsonb_agg(coalesce(s.level,0) order by i) from generate_series(0,8) i left join public.character_skills s on s.skill_id=i and s.character_id=cid),
 'gear',coalesce((select jsonb_agg(jsonb_build_object('id',serial_no,'slot',slot,'worn',is_equipped,'locked',is_locked,
 'tier',array_position(array['Common','Uncommon','Rare','Epic','Legendary'],rarity)-1,'level',item_level,'plus',enhancement)||stats order by serial_no)
 from public.character_items where character_id=cid),'[]'))))
 from public.characters c where id=cid
$$;

create or replace function public.rpc_check_nickname(p_nickname text) returns jsonb language sql stable security definer set search_path='' as $$
 with valid as(select coalesce(p_nickname ~ '^[A-Za-z0-9]{3,16}$',false) ok),
 available as(select ok,ok and lower(p_nickname) not in ('mira','bram','elderkael','quartermaster','stablemaster','realm','bran','lyra','astra','rook','orion','vale','iris','rowan') and not exists(select 1 from public.characters where nickname_lower=lower(p_nickname)) free from valid)
 select jsonb_build_object('valid',ok,'available',free,'reason',case when free then 'Available' when ok then 'Already taken' else 'Use 3–16 letters and numbers' end) from available
$$;

create or replace function public.rpc_create_character(p_nickname text,p_class_id text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=wind_private.ensure_profile(); cid uuid;
begin
 perform 1 from public.profiles where id=u for update;
 if (select count(*) from public.characters where user_id=u)>=4 then raise exception 'Four slots already used'; end if;
 if not (public.rpc_check_nickname(p_nickname)->>'available')::boolean then raise exception 'Nickname unavailable'; end if;
 insert into public.characters(user_id,nickname,class_id,combat_power) values(u,p_nickname,p_class_id,184) returning id into cid;
 insert into public.character_items(character_id,serial_no,template_id,slot,item_level,rarity,is_equipped)
 values(cid,1,p_class_id||'-0-0',0,1,'Common',true);
 insert into public.character_quests(character_id,quest_id,status,progress) values(cid,0,'active','{"count":0}');
 return wind_private.hydrate(cid);
end $$;

-- The only writer of gameplay snapshots is the trusted simulation. Client JSON is never passed here.
create or replace function wind_private.persist(cid uuid,expected int,p jsonb,pos jsonb,cp int) returns int language plpgsql security definer set search_path='' as $$
declare g jsonb:=p->'growth'; s jsonb:=g->'stats'; v int;
begin
 update public.characters set
 level=(p->>'level')::int,xp=(p->>'xp')::bigint,gold=(p->>'gold')::bigint,combat_power=cp,
 stat_points=5*((p->>'level')::int-1)-(select sum(i::int) from jsonb_array_elements_text(s) i),
 stats=jsonb_build_object('STR',s->0,'AGI',s->1,'INT',s->2,'VIT',s->3),
 bag_capacity=(p->>'bagCapacity')::int,active_mount_id=nullif(p->>'equipped','-1'),
 currencies=jsonb_build_object('potions',p->'potions','greater_potions',p->'greater','mount_seals',p->'seals','mount_shards',p->'shards',
 'enhancement_stones',g->'stones','refined_iron',g->'iron','starlight_crystals',g->'stars','dragon_shards',p->'dragonShards','ancient_dragon_cores',p->'cores'),
 progress=(p-array['name','role','level','xp','gold','bagCapacity','equipped','mounts','quest','progress','potions','greater','seals','shards','dragonShards','cores'])||
 jsonb_build_object('growth',g-array['stats','stones','gear','iron','stars','ranks']),
 world_pos=pos,save_version=save_version+1,updated_at=now()
 where id=cid and save_version=expected returning save_version into v;
 if not found then raise exception 'Stale save version' using errcode='40001'; end if;
 delete from public.character_items where character_id=cid and serial_no not in(select (i->>'id')::int from jsonb_array_elements(g->'gear') i);
 update public.character_items set is_equipped=false where character_id=cid and is_equipped;
 insert into public.character_items(character_id,serial_no,template_id,slot,item_level,rarity,enhancement,is_equipped,is_locked,stats)
 select cid,(i->>'id')::int,lower(p->>'role')||'-'||(i->>'slot')||'-'||(i->>'tier'),(i->>'slot')::int,(i->>'level')::int,
 (array['Common','Uncommon','Rare','Epic','Legendary'])[1+(i->>'tier')::int],(i->>'plus')::int,(i->>'worn')::boolean,
 coalesce((i->>'locked')::boolean,false),i-array['id','slot','level','tier','plus','locked','worn']
 from jsonb_array_elements(g->'gear') i on conflict(character_id,serial_no) do update set enhancement=excluded.enhancement,
 template_id=excluded.template_id,item_level=excluded.item_level,rarity=excluded.rarity,slot=excluded.slot,
 is_equipped=excluded.is_equipped,is_locked=excluded.is_locked,stats=excluded.stats;
 insert into public.character_mounts(character_id,mount_id,rarity)
 select cid,i,substr('CCCBBBAASS',1+i::int,1) from jsonb_array_elements_text(p->'mounts') i on conflict do nothing;
 insert into public.character_skills(character_id,skill_id,skill_type,level)
 select cid,n-1,case when n<=5 then 'active' else 'passive' end,l::int from jsonb_array_elements_text(g->'ranks') with ordinality a(l,n) where l::int>0
 on conflict(character_id,skill_id) do update set level=excluded.level,updated_at=now();
 update public.character_quests set status='complete',updated_at=now() where character_id=cid and status='active' and quest_id<(p->>'quest')::int;
 insert into public.character_quests(character_id,quest_id,status,progress) values(cid,(p->>'quest')::int,'active',jsonb_build_object('count',p->'progress'))
 on conflict(character_id,quest_id) do update set progress=excluded.progress,updated_at=now();
 return v;
end $$;

create or replace function public.rpc_import_character(p_code uuid,p_nickname text) returns jsonb language plpgsql security definer set search_path='' as $$
declare transfer wind_private.transfers; cid uuid;
begin
 select * into transfer from wind_private.transfers where code=p_code and expires_at>now() and claimed_at is null for update;
 if not found then raise exception 'Invalid or expired transfer code'; end if;
 cid:=(public.rpc_create_character(p_nickname,lower(transfer.payload->>'role'))->>'id')::uuid;
 perform wind_private.persist(cid,1,transfer.payload,'{"x":0,"z":11}',transfer.power);
 update wind_private.transfers set claimed_at=now(),payload='{}' where code=p_code;
 return wind_private.hydrate(cid);
end $$;

-- Untrusted callers may save preferences only. Never deserialize a browser's balances, gear or position.
create or replace function public.rpc_save_character_snapshot(p_character_id uuid,p_expected_version int,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.characters:=wind_private.owned(p_character_id);
begin
 if c.save_version is distinct from p_expected_version then raise exception 'Stale save version' using errcode='40001'; end if;
 if jsonb_typeof(p_payload) is distinct from 'object' or p_payload-'auto' <> '{}' or jsonb_typeof(p_payload->'auto') is distinct from 'object' or (p_payload->'auto') ?|array['__proto__','constructor','prototype'] then raise exception 'Invalid preferences'; end if;
 update public.characters set auto_config=p_payload->'auto',save_version=save_version+1,updated_at=now() where id=c.id;
 return wind_private.hydrate(c.id);
end $$;

create or replace function public.rpc_expand_bag_slots(p_character_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.characters:=wind_private.owned(p_character_id); cost int;
begin
 cost:=(array[500,1000,1800,3000,4500,6500,9000,12000,16000,21000,27000,35000])[1+(c.bag_capacity-40)/5];
 if cost is null or c.gold<cost then raise exception 'Check bag limit and gold'; end if;
 update public.characters set gold=gold-cost,bag_capacity=bag_capacity+5,save_version=save_version+1,updated_at=now() where id=c.id;
 insert into public.economy_audit_log(character_id,event,details) values(c.id,'bag_expand',jsonb_build_object('gold',cost,'slots',c.bag_capacity+5));
 return wind_private.hydrate(c.id)||jsonb_build_object('message','Bag expanded · '||(c.bag_capacity+5)||' slots');
end $$;

create or replace function public.rpc_forge_enhance_item(p_character_id uuid,p_item_id uuid,p_confirm_destruction boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.characters:=wind_private.owned(p_character_id); i public.character_items; n int; cost int; stones int; iron int; stars int; rate numeric; won boolean; result text; details jsonb;
begin
 select * into strict i from public.character_items where character_id=c.id and id=p_item_id for update;
 n:=i.enhancement+1;
 if n>10 then raise exception 'Maximum enhancement reached'; end if;
 if n>=7 and (i.is_locked or p_confirm_destruction is not true) then raise exception 'Unlock and confirm destruction risk'; end if;
 cost:=5*n*n;
 stones:=(c.currencies->>'enhancement_stones')::int-case when n<=6 then n else 0 end;
 iron:=(c.currencies->>'refined_iron')::int-case when n in (5,6) then n-3 else 0 end;
 stars:=(c.currencies->>'starlight_crystals')::int-case when n>=7 then n-5 else 0 end;
 if c.gold<cost or least(stones,iron,stars)<0 then raise exception 'Insufficient materials'; end if;
 rate:=(array[100,100,80,60,50,40,30,10,2.5,1])[n];
 won:=random()*100<rate;
 update public.characters set gold=gold-cost,currencies=currencies||jsonb_build_object('enhancement_stones',stones,'refined_iron',iron,'starlight_crystals',stars),
 save_version=save_version+1,updated_at=now() where id=c.id;
 details:=jsonb_build_object('item',i.id,'next',n,'gold',cost,'chance',rate,'success',won);
 if won then
  update public.character_items set enhancement=n where id=i.id;
  result:='ENHANCEMENT SUCCESS!';
 elsif n>=7 then
  delete from public.character_items where id=i.id;
  insert into public.economy_audit_log(character_id,event,details) values(c.id,'item_destroyed',details);
  result:='FAILED — ITEM DESTROYED';
 elsif n>=5 then
  update public.character_items set enhancement=enhancement-1 where id=i.id;
  result:='FAILED — LEVEL DOWNGRADED';
 else result:='FAILED — SAFE';
 end if;
 insert into public.economy_audit_log(character_id,event,details) values(c.id,'forge_attempt',details);
 return wind_private.hydrate(c.id)||details||jsonb_build_object('message',result);
end $$;

create or replace function public.rpc_craft_mount(p_character_id uuid,p_mount_id text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.characters:=wind_private.owned(p_character_id); i int; cost int; rate int; shards int; dragon int; stars int; iron int; cores int; won boolean; details jsonb;
begin
 if c.level<3 or p_mount_id is null or p_mount_id !~ '^[0-9]$' or exists(select 1 from public.character_mounts where character_id=c.id and mount_id=p_mount_id) then raise exception 'Mount unavailable'; end if;
 i:=p_mount_id::int;
 cost:=(array[0,0,0,300,300,300,1800,1800,5000,7500])[i+1];
 rate:=(array[100,100,100,100,100,100,35,35,15,10])[i+1];
 shards:=(c.currencies->>'mount_shards')::int-(array[12,12,12,30,30,30,65,65,0,0])[i+1];
 dragon:=(c.currencies->>'dragon_shards')::int-case when i>=8 then 30 when i>=6 then 6 else 0 end;
 stars:=(c.currencies->>'starlight_crystals')::int-case when i>=8 then 15 when i>=6 then 3 else 0 end;
 iron:=(c.currencies->>'refined_iron')::int-case when i>=8 then 20 when i>=3 then 5 else 0 end;
 cores:=(c.currencies->>'ancient_dragon_cores')::int-case when i>=8 then 3 else 0 end;
 if c.gold<cost or least(shards,dragon,stars,iron,cores)<0 then raise exception 'Insufficient supplies'; end if;
 won:=random()*100<rate;
 update public.characters set gold=gold-cost,currencies=currencies||jsonb_build_object('mount_shards',shards,'dragon_shards',dragon,'starlight_crystals',stars,'refined_iron',iron,'ancient_dragon_cores',cores),
 active_mount_id=case when won and (active_mount_id is null or i=0) then p_mount_id else active_mount_id end,
 save_version=save_version+1,updated_at=now() where id=c.id;
 if won then insert into public.character_mounts(character_id,mount_id,rarity) values(c.id,p_mount_id,substr('CCCBBBAASS',i+1,1)); end if;
 details:=jsonb_build_object('mount',i,'chance',rate,'success',won,'gold',cost);
 insert into public.economy_audit_log(character_id,event,details) values(c.id,'mount_craft_attempt',details);
 return wind_private.hydrate(c.id)||details||jsonb_build_object('message',case when won then 'CRAFT SUCCESS! Mount unlocked' else 'CRAFT FAILED — Materials Consumed' end);
end $$;

-- Only the trusted simulation calls this, in the same transaction as the killing blow.
-- Its computed chest, core roll and balances are committed once per (encounter, contributor).
create or replace function public.rpc_record_raid_victory(p_encounter_id uuid,p_character_id uuid,p_duration_ms int,p_scores jsonb,p_expected_version int,p_rewarded_profile jsonb,p_cp int) returns int language plpgsql security definer set search_path='' as $$
declare d bigint; total bigint; mvp text; tier_name text;
begin
 select (s->>'damage')::bigint into strict d from jsonb_array_elements(p_scores) s where s->>'id'=p_character_id::text and (s->>'damage')::bigint>0;
 select sum((s->>'damage')::bigint) into total from jsonb_array_elements(p_scores) s;
 select s->>'name' into mvp from jsonb_array_elements(p_scores) s order by (s->>'damage')::bigint desc limit 1;
 tier_name:=case when mvp=p_rewarded_profile->>'name' then 'MVP' when d>=total*.1 then 'Gold' when d>=total*.04 then 'Silver' else 'Bronze' end;
 insert into public.raid_records(encounter_id,character_id,mvp_nickname,damage,duration_ms,tier,scores)
 values(p_encounter_id,p_character_id,mvp,d,p_duration_ms,tier_name,p_scores);
 insert into public.economy_audit_log(character_id,event,details) values(p_character_id,'raid_reward',jsonb_build_object('encounter',p_encounter_id,'damage',d,'tier',tier_name));
 return wind_private.persist(p_character_id,p_expected_version,p_rewarded_profile,'{"x":0,"z":11}',p_cp);
end $$;

create or replace function public.rpc_social(p_character_id uuid,p_target uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$
declare c public.characters:=wind_private.owned(p_character_id);
begin
 if c.id=p_target then raise exception 'Choose another adventurer'; end if;
 if p_action='unblock' then
  delete from public.social_relations where requester_char_id=c.id and target_char_id=p_target and status='blocked'; return;
 end if;
 if p_action in ('block','remove') then
  delete from public.social_relations where status<>'blocked' and ((requester_char_id=c.id and target_char_id=p_target) or (target_char_id=c.id and requester_char_id=p_target));
  if p_action='block' then insert into public.social_relations(requester_char_id,target_char_id,status) values(c.id,p_target,'blocked') on conflict do nothing; end if;
  return;
 end if;
 if exists(select from public.social_relations where status='blocked' and ((requester_char_id=c.id and target_char_id=p_target) or (target_char_id=c.id and requester_char_id=p_target))) then raise exception 'Unavailable'; end if;
 if p_action='request' then
  delete from public.social_relations where status='pending' and expires_at<=now() and c.id in(requester_char_id,target_char_id);
  insert into public.social_relations(requester_char_id,target_char_id,status,expires_at) values(c.id,p_target,'pending',now()+interval '30 seconds');
 elsif p_action='accept' then
  update public.social_relations set status='friends',expires_at=null where target_char_id=c.id and requester_char_id=p_target and status='pending' and expires_at>now();
  if not found then raise exception 'Request expired'; end if;
 elsif p_action='decline' then
  delete from public.social_relations where target_char_id=c.id and requester_char_id=p_target and status='pending';
 elsif p_action='cancel' then
  delete from public.social_relations where requester_char_id=c.id and target_char_id=p_target and status='pending';
 else raise exception 'Unknown action'; end if;
end $$;

revoke all on all functions in schema wind_private from public,anon,authenticated;
revoke all on function public.rpc_record_raid_victory(uuid,uuid,int,jsonb,int,jsonb,int) from public,anon,authenticated;
grant execute on function public.rpc_record_raid_victory(uuid,uuid,int,jsonb,int,jsonb,int) to service_role;
do $$ declare f regprocedure; begin
 foreach f in array array['public.rpc_import_character(uuid,text)'::regprocedure,'public.rpc_resume()'::regprocedure,'public.rpc_check_nickname(text)'::regprocedure,
 'public.rpc_create_character(text,text)'::regprocedure,'public.rpc_save_character_snapshot(uuid,int,jsonb)'::regprocedure,
 'public.rpc_expand_bag_slots(uuid)'::regprocedure,'public.rpc_forge_enhance_item(uuid,uuid,boolean)'::regprocedure,
 'public.rpc_craft_mount(uuid,text)'::regprocedure,'public.rpc_social(uuid,uuid,text)'::regprocedure] loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;

-- Private channels only. Browser writes are cosmetic movement and presence on main.
-- Zone state, receipts, social events and whispers originate in the transaction.
drop policy if exists windreach_read on realtime.messages;
create policy windreach_read on realtime.messages for select to authenticated using(
 (select realtime.topic()) in ('windreach:realm:main','windreach:raid:ignis') or
 (select realtime.topic()) in (select 'windreach:inbox:'||id::text from public.characters where user_id=(select auth.uid())) or
 (select realtime.topic()) in (select 'windreach:dungeon:'||active_room from public.characters where user_id=(select auth.uid()) and active_room like 'vault%'));
drop policy if exists windreach_write on realtime.messages;
create policy windreach_write on realtime.messages for insert to authenticated with check(
 (select realtime.topic())='windreach:realm:main' and extension in ('broadcast','presence'));
commit;
