alter table public.characters alter column progress set default '{"orbs":0,"epicPity":0,"legendPity":0,"story":2,"blade":1,"bridle":0,"boxes":0,"crystals":0,"charm":false,"cloak":false,"armor":false,"lootGold":0,"lootPotions":0,"lootGear":0,"lootArmor":false,"growth":{"serial":1,"pending":[],"stackLocks":[],"allowed":[1,2,3,4,7],"supplies":[0,0,0],"smithGift":0,"legacy":false}}';
alter table public.characters drop constraint if exists characters_active_mount_id_check,
 add constraint characters_active_mount_id_check check(active_mount_id ~ '^([0-9]|1[012])$');
alter table public.character_mounts drop constraint if exists character_mounts_mount_id_check,
 drop constraint if exists character_mounts_rarity_check,
 add constraint character_mounts_mount_id_check check(mount_id ~ '^([0-9]|1[012])$'),
 add constraint character_mounts_rarity_check check(rarity in ('C','B','A','S','M'));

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
 -- The last entry wins for repeated serial numbers. Preserve payload order
 -- so the same item wins a slot conflict in the browser and in PostgreSQL.
 select jsonb_set(g,'{gear}',coalesce(jsonb_agg(item order by ord),'[]'::jsonb))
 into g from (
   select distinct on ((item->>'id')::int) item,ord
   from jsonb_array_elements(g->'gear') with ordinality as gear(item,ord)
   order by (item->>'id')::int,ord desc
 ) canonical;
 update public.character_items set is_equipped=false where character_id=cid and is_equipped;
 delete from public.character_items where character_id=cid and serial_no not in(select (i->>'id')::int from jsonb_array_elements(g->'gear') i);
 insert into public.character_items(character_id,serial_no,template_id,slot,item_level,rarity,enhancement,is_equipped,is_locked,stats)
 select cid,(i->>'id')::int,lower(p->>'role')||'-'||(i->>'slot')||'-'||(i->>'tier'),(i->>'slot')::int,(i->>'level')::int,
 (array['Common','Uncommon','Rare','Epic','Legendary'])[1+(i->>'tier')::int],(i->>'plus')::int,false,
 coalesce((i->>'locked')::boolean,false),i-array['id','slot','level','tier','plus','locked','worn']
 from jsonb_array_elements(g->'gear') i on conflict(character_id,serial_no) do update set enhancement=excluded.enhancement,
 template_id=excluded.template_id,item_level=excluded.item_level,rarity=excluded.rarity,slot=excluded.slot,
 is_equipped=excluded.is_equipped,is_locked=excluded.is_locked,stats=excluded.stats;
 -- Only promote one row per slot after every serial has its final slot.
 with winners as (
   select distinct on ((item->>'slot')::int) (item->>'id')::int as serial_no
   from jsonb_array_elements(g->'gear') with ordinality as gear(item,ord)
   where (item->>'worn')::boolean
   order by (item->>'slot')::int,ord desc
 )
 update public.character_items i set is_equipped=true from winners w
 where i.character_id=cid and i.serial_no=w.serial_no;
 insert into public.character_mounts(character_id,mount_id,rarity)
 select cid,i,substr('CCCBBBAASSASM',1+i::int,1) from jsonb_array_elements_text(p->'mounts') i on conflict do nothing;
 insert into public.character_skills(character_id,skill_id,skill_type,level)
 select cid,n-1,case when n<=5 then 'active' else 'passive' end,l::int from jsonb_array_elements_text(g->'ranks') with ordinality a(l,n) where l::int>0
 on conflict(character_id,skill_id) do update set level=excluded.level,updated_at=now();
 update public.character_quests set status='complete',updated_at=now() where character_id=cid and status='active' and quest_id<(p->>'quest')::int;
 insert into public.character_quests(character_id,quest_id,status,progress) values(cid,(p->>'quest')::int,'active',jsonb_build_object('count',p->'progress'))
 on conflict(character_id,quest_id) do update set progress=excluded.progress,updated_at=now();
 return v;
end $$;
revoke all on function wind_private.persist(uuid,int,jsonb,jsonb,int) from public,anon,authenticated;
