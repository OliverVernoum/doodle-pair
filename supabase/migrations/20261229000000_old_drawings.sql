-- Keeps earlier drawings, and lets any version of the widget show them.
create table public.old_drawings (
  id bigint generated always as identity primary key,
  sender uuid not null references public.members on delete cascade, -- unpairing deletes these too
  png bytea not null,
  sent_at timestamptz not null
);
create index on public.old_drawings (sender, id);

alter table public.old_drawings enable row level security;
revoke all on public.old_drawings from public, anon, authenticated;

-- What each widget was last given, and when.
alter table public.devices add asked_at timestamptz, add seen bigint, add shown bigint;

-- A random earlier drawing from the partner, or null.
create function public.old_drawing() returns json
language sql security definer set search_path = '' as $$
  select json_build_object('png', replace(encode(png, 'base64'), E'\n', ''), 'sent_at', extract(epoch from sent_at)::bigint)
    from public.old_drawings join public.members on user_id = sender
    where pair_id = (select pair_id from public.members where user_id = auth.uid()) and sender <> auth.uid()
    order by random() limit 1
$$;

create or replace function public.send_drawing(png_base64 text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  image bytea;
begin
  if not public.is_paired() then raise exception 'not_paired'; end if;
  if png_base64 is null then raise exception 'bad_image'; end if;
  if length(png_base64) > 1450000 then raise exception 'too_big'; end if;
  image := decode(png_base64, 'base64');
  if length(image) > 1048576 then raise exception 'too_big'; end if;
  -- PNG signature and IHDR, then a square of at most 800 (iPhones round to 798)
  if length(image) < 24
    or substr(image, 1, 16) <> '\x89504e470d0a1a0a0000000d49484452'::bytea
    or substr(image, 17, 4) <> substr(image, 21, 4)
    or substr(image, 17, 4) not between '\x00000001'::bytea and '\x00000320'::bytea then
    raise exception 'bad_image';
  end if;
  -- a fresh row takes a fresh version, and the one it replaces becomes an old drawing
  with replaced as (delete from public.drawings where sender = auth.uid() returning sender, png, sent_at)
    insert into public.old_drawings (sender, png, sent_at) select * from replaced;
  -- shortcut: the newest 300 each, raise it if the free 500 MB database has room to spare
  delete from public.old_drawings where id in
    (select id from public.old_drawings where sender = auth.uid() order by id desc offset 300);
  insert into public.drawings (sender, png, sent_at) values (auth.uid(), image, now());
end $$;

-- state: 'unpaired' | 'empty' | 'drawing'. png is left out when the widget already has that version.
-- A widget only ever says "refresh", so asking again within a minute is what turns to a random old drawing.
-- A new drawing always comes first, and the next ordinary check goes back to the newest one.
-- An old drawing's version is negative, from -2 down: widgets use -1 for "none".
create or replace function public.latest_drawing(widget_key text, have bigint default null) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare
  dev public.devices;
  my_pair uuid;
  d public.drawings;
  old public.old_drawings;
  again boolean;
begin
  select * into dev from public.devices where widget_key_hash = sha256(convert_to(widget_key, 'UTF8')) for update;
  select pair_id into my_pair from public.members where user_id = dev.user_id;
  if my_pair is null then return json_build_object('state', 'unpaired'); end if;
  select drawings.* into d from public.drawings join public.members on user_id = sender
    where pair_id = my_pair and sender <> dev.user_id;
  if d.sender is null then return json_build_object('state', 'empty'); end if;

  -- opening the app asks twice in a row, which counts as once
  again := coalesce(dev.seen = d.version and dev.asked_at > now() - interval '3 seconds', false);
  if again then
    select * into old from public.old_drawings where -1 - id = dev.shown;
  elsif dev.seen = d.version and dev.asked_at > now() - interval '1 minute' then
    select old_drawings.* into old from public.old_drawings join public.members on user_id = sender
      where pair_id = my_pair and sender <> dev.user_id
      order by -1 - id is not distinct from dev.shown, random() limit 1; -- not the same one twice running
  end if;
  if old.id is not null then
    d.version := -1 - old.id; d.png := old.png; d.sent_at := old.sent_at;
  else
    dev.seen := d.version;
  end if;

  update public.devices set seen = dev.seen, shown = d.version,
      asked_at = case when again then asked_at else now() end
    where user_id = dev.user_id;
  return json_strip_nulls(json_build_object(
    'state', 'drawing',
    'version', d.version,
    'sent_at', extract(epoch from d.sent_at)::bigint,
    'png', case when d.version is distinct from have
      then replace(encode(d.png, 'base64'), E'\n', '') end));
end $$;

revoke execute on function public.old_drawing from public, anon, authenticated;
grant execute on function public.old_drawing to authenticated;
