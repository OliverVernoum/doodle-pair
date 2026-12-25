-- Clients never touch these tables: every access goes through the functions below.
create table public.pairs (id uuid primary key default gen_random_uuid());

create table public.members (
  user_id uuid primary key references auth.users on delete cascade, -- primary key = one partner at a time
  pair_id uuid not null references public.pairs on delete cascade
);
create index on public.members (pair_id);

create table public.pair_codes (
  code_hash bytea primary key,
  creator uuid not null unique references auth.users on delete cascade,
  expires_at timestamptz not null
);

create table public.wrong_codes (who text not null, at timestamptz not null default now());
create index on public.wrong_codes (who, at);

create table public.drawings (
  sender uuid primary key references public.members on delete cascade, -- only the latest is kept
  version bigint generated always as identity,
  png bytea not null,
  sent_at timestamptz not null
);

create table public.devices (
  user_id uuid primary key references auth.users on delete cascade,
  widget_key_hash bytea unique,
  push_token text
);

alter table public.pairs enable row level security;
alter table public.members enable row level security;
alter table public.pair_codes enable row level security;
alter table public.wrong_codes enable row level security;
alter table public.drawings enable row level security;
alter table public.devices enable row level security;
revoke all on public.pairs, public.members, public.pair_codes, public.wrong_codes,
  public.drawings, public.devices from public, anon, authenticated;

create function public.is_paired() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = auth.uid())
$$;

create function public.create_code() returns text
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
  insert into public.pair_codes values (sha256(code::bytea), auth.uid(), now() + interval '10 minutes')
    on conflict (creator) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at;
  return code;
end $$;

-- Returns 'ok', 'wrong' or 'locked'. It must not raise on a wrong code: that would undo the count.
create function public.redeem_code(code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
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

create function public.unpair() returns void
language sql security definer set search_path = '' as $$
  delete from public.pairs where id = (select pair_id from public.members where user_id = auth.uid())
$$;

create function public.delete_me() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.unpair();
  delete from public.wrong_codes where who = auth.uid()::text;
  delete from auth.users where id = auth.uid();
end $$;

create function public.send_drawing(png_base64 text) returns void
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
  delete from public.drawings where sender = auth.uid(); -- a fresh row takes a fresh version
  insert into public.drawings (sender, png, sent_at) values (auth.uid(), image, now());
end $$;

-- The key can only read the partner's latest drawing. A new key replaces the old one.
create function public.new_widget_key() returns text
language plpgsql security definer set search_path = '' as $$
declare
  key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.devices (user_id, widget_key_hash) values (auth.uid(), sha256(key::bytea))
    on conflict (user_id) do update set widget_key_hash = excluded.widget_key_hash;
  return key;
end $$;

create function public.set_push_token(token text) returns void
language sql security definer set search_path = '' as $$
  insert into public.devices (user_id, push_token) values (auth.uid(), token)
    on conflict (user_id) do update set push_token = excluded.push_token
$$;

-- state: 'unpaired' | 'empty' | 'drawing'. png is left out when the widget already has that version.
create function public.latest_drawing(widget_key text, have bigint default null) returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select user_id from public.devices where widget_key_hash = sha256(convert_to(widget_key, 'UTF8')));
  my_pair uuid := (select pair_id from public.members where user_id = me);
  d public.drawings;
begin
  if my_pair is null then return json_build_object('state', 'unpaired'); end if;
  select drawings.* into d from public.drawings join public.members on user_id = sender
    where pair_id = my_pair and sender <> me;
  if d.sender is null then return json_build_object('state', 'empty'); end if;
  return json_strip_nulls(json_build_object(
    'state', 'drawing',
    'version', d.version,
    'sent_at', extract(epoch from d.sent_at)::bigint,
    'png', case when d.version is distinct from have
      then replace(encode(d.png, 'base64'), E'\n', '') end));
end $$;

-- Only the send function (secret key) may look up a push address.
create function public.partner_push_token(of_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select push_token from public.devices join public.members m using (user_id)
    where m.user_id <> of_user
      and m.pair_id = (select pair_id from public.members where user_id = of_user)
$$;

create function public.forget_push_token(dead text) returns void
language sql security definer set search_path = '' as $$
  update public.devices set push_token = null where push_token = dead
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_paired, public.create_code, public.redeem_code, public.unpair,
  public.delete_me, public.send_drawing, public.new_widget_key, public.set_push_token to authenticated;
grant execute on function public.latest_drawing to anon, authenticated;
grant execute on function public.partner_push_token, public.forget_push_token to service_role;
