\set ON_ERROR_STOP on
insert into auth.users select ('00000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 5) n;

create function pg_temp.be(n int, ip text default '9.9.9.9') returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n)::text, false);
  perform set_config('request.headers', json_build_object('cf-connecting-ip', ip)::text, false);
end $$;
create function pg_temp.fails(sql text, message text) returns void language plpgsql as $$ begin
  begin execute sql; exception when others then
    if sqlerrm not like message then raise exception 'wanted "%", got "%"', message, sqlerrm; end if; return;
  end;
  raise exception 'should have failed: %', sql;
end $$;
create function pg_temp.png(size int, tail int default 10) returns text language sql as $$
  select encode('\x89504e470d0a1a0a0000000d49484452'::bytea || int4send(size) || int4send(size)
    || convert_to(repeat('x', tail), 'UTF8'), 'base64') $$;
create temp table t (name text primary key, value text);
grant all on t to anon, authenticated;

set role authenticated;
do $$
declare r json; v bigint;
begin
  -- direct table access and push lookup are closed to clients
  perform pg_temp.fails('select * from public.drawings', 'permission denied%');
  perform pg_temp.fails('select * from public.devices', 'permission denied%');
  perform pg_temp.fails('select public.partner_push_token(gen_random_uuid())', 'permission denied%');

  perform pg_temp.be(1);
  insert into t values ('key1', public.new_widget_key());
  assert public.latest_drawing((select value from t where name = 'key1')) ->> 'state' = 'unpaired';
  perform pg_temp.fails('select public.send_drawing(pg_temp.png(800))', 'not_paired');
  insert into t values ('code', public.create_code());
  assert (select value from t where name = 'code') ~ '^[A-HJ-NP-Z2-9]{6}$';
  assert public.redeem_code((select value from t where name = 'code')) = 'wrong', 'own code';

  perform pg_temp.be(2);
  insert into t values ('key2', public.new_widget_key());
  assert public.redeem_code(' ' || lower((select value from t where name = 'code')) || ' ') = 'ok', 'case and spaces';
  assert public.is_paired();
  perform pg_temp.fails('select public.create_code()', 'already_paired');
  assert public.latest_drawing((select value from t where name = 'key2')) ->> 'state' = 'empty';

  perform pg_temp.be(3, '8.8.8.8');
  insert into t values ('key3', public.new_widget_key());
  assert public.redeem_code((select value from t where name = 'code')) = 'wrong', 'used code';

  perform pg_temp.be(1);
  assert public.is_paired();
  perform pg_temp.fails('select public.send_drawing(pg_temp.png(801))', 'bad_image');
  perform pg_temp.fails('select public.send_drawing(pg_temp.png(0))', 'bad_image');
  perform public.send_drawing(pg_temp.png(798));
  perform pg_temp.fails('select public.send_drawing('''')', 'bad_image');
  perform pg_temp.fails('select public.send_drawing(null)', 'bad_image');
  perform pg_temp.fails('select public.send_drawing(pg_temp.png(800, 1048576))', 'too_big');
  perform public.send_drawing(pg_temp.png(800));
  perform public.send_drawing(pg_temp.png(800, 20));

  -- the partner gets the newest; the sender and a stranger do not
  r := public.latest_drawing((select value from t where name = 'key2'));
  assert r ->> 'state' = 'drawing' and r ->> 'png' = replace(pg_temp.png(800, 20), E'\n', '');
  v := (r ->> 'version')::bigint;
  assert public.latest_drawing((select value from t where name = 'key2'), v) ->> 'png' is null, 'already has it';
  assert public.latest_drawing((select value from t where name = 'key2'), v - 1) ->> 'png' is not null;
  assert public.latest_drawing((select value from t where name = 'key1')) ->> 'state' = 'empty';
  assert public.latest_drawing((select value from t where name = 'key3')) ->> 'state' = 'unpaired';
  assert public.latest_drawing('nonsense') ->> 'state' = 'unpaired';
  assert public.latest_drawing(null) ->> 'state' = 'unpaired';
end $$;

reset role;
select pg_temp.be(2); select public.set_push_token('phone-2');
do $$ begin
  assert public.partner_push_token('00000000-0000-0000-0000-000000000001') = 'phone-2';
  assert public.partner_push_token('00000000-0000-0000-0000-000000000003') is null;
  perform public.forget_push_token('phone-2');
  assert public.partner_push_token('00000000-0000-0000-0000-000000000001') is null;
end $$;

-- unpairing deletes drawings and locks the old partner out
select pg_temp.be(1); select public.unpair();
do $$ begin
  assert (select count(*) from public.drawings) = 0;
  assert public.latest_drawing((select value from t where name = 'key2')) ->> 'state' = 'unpaired';
end $$;

-- expired code
update t set value = public.create_code() where name = 'code';
update public.pair_codes set expires_at = now() - interval '1 second';
delete from public.wrong_codes;
select pg_temp.be(2);
do $$ begin assert public.redeem_code((select value from t where name = 'code')) = 'wrong', 'expired'; end $$;

-- ten wrong tries lock the person (new address) and the address (new person), even with the right code
do $$ begin
  for i in 1..9 loop assert public.redeem_code('AAAAA' || i) = 'wrong'; end loop;
end $$;
select pg_temp.be(1); update t set value = public.create_code() where name = 'code';
do $$ begin
  perform pg_temp.be(2, '7.7.7.7'); assert public.redeem_code((select value from t where name = 'code')) = 'locked';
  perform pg_temp.be(4); assert public.redeem_code((select value from t where name = 'code')) = 'locked';
  perform pg_temp.be(4, '7.7.7.7'); assert public.redeem_code((select value from t where name = 'code')) = 'ok';
  perform public.delete_me();
  assert not exists (select 1 from auth.users where id::text like '%4');
  perform pg_temp.be(1); assert not public.is_paired(), 'partner deleting their data unpairs';
end $$;

set role anon;
select pg_temp.fails('select public.create_code()', 'permission denied%');
\echo server tests passed
