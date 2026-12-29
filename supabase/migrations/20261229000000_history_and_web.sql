-- Keeps earlier drawings, and lets a web page act as someone who can't update the app on their phone.
create table public.old_drawings (
  id bigint generated always as identity primary key,
  sender uuid not null references public.members on delete cascade, -- unpairing deletes these too
  png bytea not null,
  sent_at timestamptz not null
);
create index on public.old_drawings (sender, id);

create table public.web_links (
  key_hash bytea primary key,
  owner uuid not null unique references auth.users on delete cascade,
  expires_at timestamptz not null
);

create table public.browsers (
  user_id uuid primary key references auth.users on delete cascade,
  acts_as uuid not null references auth.users on delete cascade
);

alter table public.old_drawings enable row level security;
alter table public.web_links enable row level security;
alter table public.browsers enable row level security;
revoke all on public.old_drawings, public.web_links, public.browsers from public, anon, authenticated;

-- The person behind a request: a linked browser counts as the phone it was linked to.
-- Widget keys and push addresses stay on auth.uid(), so a browser can't take over the phone's widget.
create function public.me() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce((select acts_as from public.browsers where user_id = auth.uid()), auth.uid())
$$;

-- Run by the project owner in the SQL editor. A new link cuts off the old one and its browsers.
create function public.create_web_link(for_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.members where user_id = for_user) then raise exception 'not_paired'; end if;
  delete from public.browsers where acts_as = for_user;
  insert into public.web_links values (sha256(key::bytea), for_user, now() + interval '7 days')
    on conflict (owner) do update set key_hash = excluded.key_hash, expires_at = excluded.expires_at;
  return key;
end $$;

create function public.use_web_link(key text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  target uuid := (select owner from public.web_links
    where key_hash = sha256(convert_to(key, 'UTF8')) and expires_at > now());
begin
  if target is null or exists (select 1 from public.members where user_id = auth.uid()) then return false; end if;
  insert into public.browsers values (auth.uid(), target)
    on conflict (user_id) do update set acts_as = excluded.acts_as;
  return true;
end $$;

-- A random earlier drawing from the partner, or null.
create function public.old_drawing() returns json
language sql security definer set search_path = '' as $$
  select json_build_object('png', replace(encode(png, 'base64'), E'\n', ''), 'sent_at', extract(epoch from sent_at)::bigint)
    from public.old_drawings join public.members on user_id = sender
    where pair_id = (select pair_id from public.members where user_id = public.me()) and sender <> public.me()
    order by random() limit 1
$$;

-- The rest are the first migration's functions, with public.me() in place of auth.uid().
create or replace function public.is_paired() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = public.me())
$$;

create or replace function public.create_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  -- 32 symbols, so a random byte maps evenly; I, O, 0 and 1 are left out
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  random_bytes bytea := uuid_send(gen_random_uuid());
  code text := '';
begin
  if public.is_paired() then raise exception 'already_paired'; end if;
  for i in 0..5 loop
    code := code || substr(alphabet, get_byte(random_bytes, i) % 32 + 1, 1);
  end loop;
  delete from public.pair_codes where expires_at < now();
  insert into public.pair_codes values (sha256(code::bytea), public.me(), now() + interval '10 minutes')
    on conflict (creator) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at;
  return code;
end $$;

-- Returns 'ok', 'wrong' or 'locked'. It must not raise on a wrong code: that would undo the count.
create or replace function public.redeem_code(code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.me();
  address text := current_setting('request.headers', true)::json ->> 'cf-connecting-ip';
  partner uuid;
  new_pair uuid;
begin
  if public.is_paired() then raise exception 'already_paired'; end if;
  delete from public.wrong_codes where at < now() - interval '1 hour';
  if (select count(*) from public.wrong_codes where who = me::text) >= 10
    or (select count(*) from public.wrong_codes where who = address) >= 10 then
    return 'locked';
  end if;
  delete from public.pair_codes
    where code_hash = sha256(convert_to(upper(trim(redeem_code.code)), 'UTF8'))
      and expires_at > now() and creator <> me
    returning creator into partner;
  if partner is null then
    insert into public.wrong_codes (who) select w from unnest(array[me::text, address]) w where w is not null;
    return 'wrong';
  end if;
  insert into public.pairs default values returning id into new_pair;
  insert into public.members values (me, new_pair), (partner, new_pair);
  delete from public.pair_codes where creator in (me, partner);
  return 'ok';
end $$;

create or replace function public.unpair() returns void
language sql security definer set search_path = '' as $$
  delete from public.pairs where id = (select pair_id from public.members where user_id = public.me())
$$;

-- Only the caller: deleting a browser's data must not unpair the phone it is linked to.
create or replace function public.delete_me() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.pairs where id = (select pair_id from public.members where user_id = auth.uid());
  delete from public.wrong_codes where who = auth.uid()::text;
  delete from auth.users where id = auth.uid();
end $$;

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
  with replaced as (delete from public.drawings where sender = public.me() returning sender, png, sent_at)
    insert into public.old_drawings (sender, png, sent_at) select * from replaced;
  -- shortcut: the newest 300 each, raise it if the free 500 MB database has room to spare
  delete from public.old_drawings where id in
    (select id from public.old_drawings where sender = public.me() order by id desc offset 300);
  insert into public.drawings (sender, png, sent_at) values (public.me(), image, now());
end $$;

-- of_user can be a linked browser. Only the send function (secret key) may look up a push address.
create or replace function public.partner_push_token(of_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  with sender as (select coalesce((select acts_as from public.browsers where user_id = of_user), of_user) as id)
  select push_token from public.devices join public.members m using (user_id)
    where m.user_id <> (select id from sender)
      and m.pair_id = (select pair_id from public.members where user_id = (select id from sender))
$$;

revoke execute on function public.me, public.create_web_link, public.use_web_link, public.old_drawing
  from public, anon, authenticated;
grant execute on function public.use_web_link, public.old_drawing to authenticated;
