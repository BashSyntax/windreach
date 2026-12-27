begin;
create schema if not exists wind_private;
revoke all on schema wind_private from public,anon,authenticated;

create table if not exists public.profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 is_guest boolean not null default true, display_handle text check(length(display_handle)<=32),
 created_at timestamptz not null default now(), last_seen_at timestamptz not null default now()
);
create table if not exists public.characters(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 nickname text not null check(nickname ~ '^[A-Za-z0-9]{3,16}$'),
 nickname_lower text generated always as (lower(nickname)) stored,
 class_id text not null check(class_id in ('warrior','archer','mage','assassin')),
 level int not null default 1 check(level between 1 and 100),
 xp bigint not null default 0 check(xp>=0), gold bigint not null default 0 check(gold>=0),
 stat_points int not null default 0 check(stat_points>=0),
 stats jsonb not null default '{"STR":0,"AGI":0,"INT":0,"VIT":0}' check(jsonb_typeof(stats)='object' and stats ?& array['STR','AGI','INT','VIT']),
 bag_capacity int not null default 40 check(bag_capacity between 40 and 100 and bag_capacity%5=0),
 currencies jsonb not null default '{"potions":0,"greater_potions":0,"enhancement_stones":0,"refined_iron":0,"starlight_crystals":0,"dragon_shards":0,"ancient_dragon_cores":0,"mount_seals":[0,0,0],"mount_shards":0}'
 check(jsonb_typeof(currencies)='object' and currencies ?& array['potions','greater_potions','enhancement_stones','refined_iron','starlight_crystals','dragon_shards','ancient_dragon_cores','mount_seals','mount_shards'] and not jsonb_path_exists(currencies,'$.** ? (@.type() == "number" && @ < 0)')),
 active_mount_id text check(active_mount_id ~ '^[0-9]$'),
 auto_config jsonb not null default '{}' check(jsonb_typeof(auto_config)='object' and length(auto_config::text)<=2048),
 world_pos jsonb not null default '{"x":0,"z":11}' check(jsonb_typeof(world_pos)='object'),
 -- Remaining durable flags, pending drops and supply stacks. No combat or auth state.
 progress jsonb not null default '{"story":2,"blade":1,"bridle":0,"boxes":0,"crystals":0,"charm":false,"cloak":false,"armor":false,"lootGold":0,"lootPotions":0,"lootGear":0,"lootArmor":false,"growth":{"serial":1,"pending":[],"stackLocks":[],"allowed":[1,2,3,4,7],"supplies":[0,0,0],"smithGift":0,"legacy":false}}',
 combat_power int not null default 0 check(combat_power>=0),
 save_version int not null default 1 check(save_version>=1),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create unique index if not exists idx_characters_nickname_lower_unique on public.characters(nickname_lower);
create index if not exists idx_characters_owner on public.characters(user_id);
create index if not exists idx_characters_power on public.characters(combat_power desc);

create table if not exists public.character_skills(
 id uuid primary key default gen_random_uuid(),character_id uuid not null references public.characters on delete cascade,
 skill_id int not null check(skill_id between 0 and 8), skill_type text not null check(skill_type in ('active','passive')),
 level int not null check(level between 1 and 10),updated_at timestamptz not null default now(),unique(character_id,skill_id)
);
create table if not exists public.character_items(
 id uuid primary key default gen_random_uuid(),character_id uuid not null references public.characters on delete cascade,
 serial_no int not null check(serial_no>0), template_id text not null, slot int not null check(slot between 0 and 5),
 item_level int not null check(item_level between 1 and 100),rarity text not null check(rarity in ('Common','Uncommon','Rare','Epic','Legendary')),
 enhancement int not null default 0 check(enhancement between 0 and 10),quantity int not null default 1 check(quantity>=1),
 is_equipped boolean not null default false,is_locked boolean not null default false,stats jsonb not null default '{}' check(jsonb_typeof(stats)='object'),
 created_at timestamptz not null default now(),unique(character_id,serial_no)
);
create unique index if not exists idx_equipped_one on public.character_items(character_id,slot) where is_equipped;
create table if not exists public.character_mounts(
 id uuid primary key default gen_random_uuid(),character_id uuid not null references public.characters on delete cascade,
 mount_id text not null check(mount_id ~ '^[0-9]$'),rarity text not null check(rarity in ('C','B','A','S')),
 unlocked_at timestamptz not null default now(), unique(character_id,mount_id)
);
create table if not exists public.character_quests(
 id uuid primary key default gen_random_uuid(),character_id uuid not null references public.characters on delete cascade,
 quest_id int not null check(quest_id between 0 and 7), status text not null check(status in ('active','complete')),
 progress jsonb not null default '{}' check(jsonb_typeof(progress)='object'),updated_at timestamptz not null default now(), unique(character_id,quest_id)
);
create table if not exists public.social_relations(
 id uuid primary key default gen_random_uuid(),
 requester_char_id uuid not null references public.characters on delete cascade,
 target_char_id uuid not null references public.characters on delete cascade,
 status text not null check(status in ('pending','friends','blocked')), expires_at timestamptz,
 created_at timestamptz not null default now(), check(requester_char_id<>target_char_id),
 check(status<>'pending' or expires_at is not null)
);
create unique index if not exists idx_social_pair on public.social_relations(least(requester_char_id,target_char_id),greatest(requester_char_id,target_char_id)) where status<>'blocked';
create unique index if not exists idx_social_block on public.social_relations(requester_char_id,target_char_id) where status='blocked';
create index if not exists idx_social_from on public.social_relations(requester_char_id);
create index if not exists idx_social_to on public.social_relations(target_char_id);
create table if not exists public.raid_records(
 id uuid primary key default gen_random_uuid(),encounter_id uuid not null,character_id uuid not null references public.characters on delete cascade,
 mvp_nickname text not null check(mvp_nickname ~ '^[A-Za-z0-9]{3,16}$'),damage bigint not null check(damage>0),
 duration_ms int not null check(duration_ms>0),tier text not null check(tier in ('Bronze','Silver','Gold','MVP')),
 scores jsonb not null check(jsonb_typeof(scores)='array'), cleared_at timestamptz not null default now(),unique(encounter_id,character_id)
);
alter table public.raid_records add column if not exists dps numeric generated always as (damage::numeric*1000/duration_ms) stored;
create index if not exists idx_raid_dps on public.raid_records(dps desc);
create table if not exists public.economy_audit_log(
 id uuid primary key default gen_random_uuid(), character_id uuid not null,
 event text not null check(event in ('forge_attempt','item_destroyed','mount_craft_attempt','bag_expand','raid_reward')),
 details jsonb not null,created_at timestamptz not null default now()
);
create index if not exists idx_audit_character on public.economy_audit_log(character_id,created_at desc);

-- One-use transfers seeded by the trusted SQLite operator, never by a browser.
create table if not exists wind_private.transfers(
 code uuid primary key default gen_random_uuid(), source_name text not null unique,
 payload jsonb not null check(jsonb_typeof(payload)='object'), power int not null check(power>=0),
 expires_at timestamptz not null default now()+interval '24 hours', claimed_at timestamptz
);
alter table wind_private.transfers enable row level security;

-- Server-only simulation checkpoints survive Edge isolate restarts.
create table if not exists wind_private.realms(
 id text primary key, state jsonb not null default '{}', updated_at timestamptz not null default now()
);
alter table wind_private.realms enable row level security;
do $$ declare t text; begin
 foreach t in array array['profiles','characters','character_skills','character_items','character_mounts','character_quests','social_relations','raid_records','economy_audit_log'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end $$;
-- Deliberate owner view. The projection is fixed and has no user-controlled expressions.
create or replace view public.public_character_cards with(security_barrier=true) as
 select c.id,c.nickname,c.class_id,c.level,c.combat_power,c.active_mount_id,
 i.template_id weapon_template_id,i.enhancement weapon_enhancement
 from public.characters c left join public.character_items i on i.character_id=c.id and i.slot=0 and i.is_equipped;
revoke all on public.public_character_cards from public,anon,authenticated;
grant select on public.public_character_cards to anon,authenticated;
commit;
