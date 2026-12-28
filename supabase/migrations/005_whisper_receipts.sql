begin;
-- Only the realm transaction can originate private messages and receipts.
drop policy if exists windreach_tell_write on realtime.messages;
create table if not exists wind_private.whispers (
  id uuid primary key,
  sender uuid not null references public.characters(id) on delete cascade,
  recipient uuid not null references public.characters(id) on delete cascade,
  body text check (char_length(body) between 1 and 160),
  sent timestamptz not null default now(),
  delivered boolean not null default false,
  check (delivered = (body is null))
);
alter table wind_private.whispers enable row level security;
revoke all on wind_private.whispers from public, anon, authenticated;
create index if not exists whispers_expiry on wind_private.whispers(sent);
create index if not exists whispers_recipient on wind_private.whispers(recipient,sent);
create index if not exists whispers_sender on wind_private.whispers(sender,sent);
commit;
