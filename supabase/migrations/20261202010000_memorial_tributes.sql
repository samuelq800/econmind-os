-- Anonymous tributes: idempotent browser tokens, no personal data.
begin;
create table private.memorial_tribute_settings (
  singleton boolean primary key default true check (singleton),
  accepting boolean not null default true
);
insert into private.memorial_tribute_settings(singleton) values (true);
create table private.memorial_tributes (
  token_hash text primary key check (length(token_hash) = 64),
  created_at timestamptz not null default now()
);
create index memorial_tributes_created_at_idx on private.memorial_tributes(created_at);
revoke all on private.memorial_tribute_settings, private.memorial_tributes from public, anon, authenticated;

create function public.get_memorial_tribute_count() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('count', (select count(*) from private.memorial_tributes),
    'accepting', (select accepting from private.memorial_tribute_settings where singleton))
$$;
revoke all on function public.get_memorial_tribute_count() from public;
grant execute on function public.get_memorial_tribute_count() to anon, authenticated;

create function public.light_memorial_candle(p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare key text; total bigint; accepting boolean;
begin
  if p_token is null then raise exception 'Invalid tribute token' using errcode='22023'; end if;
  key := encode(extensions.digest(p_token::text, 'sha256'), 'hex');
  -- Serialize capacity checks and insertion so retries are idempotent under concurrency.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('memorial_tributes', 0));
  if exists (select 1 from private.memorial_tributes where token_hash=key) then
    select count(*) into total from private.memorial_tributes;
    return jsonb_build_object('recorded', true, 'count', total);
  end if;
  select s.accepting into accepting from private.memorial_tribute_settings s where singleton;
  if not coalesce(accepting,false) then return jsonb_build_object('recorded',false,'reason','closed'); end if;
  if (select count(*) from private.memorial_tributes where created_at > now() - interval '1 minute') >= 100 then
    return jsonb_build_object('recorded',false,'reason','rate_limited');
  end if;
  insert into private.memorial_tributes(token_hash) values (key);
  select count(*) into total from private.memorial_tributes;
  return jsonb_build_object('recorded', true, 'count', total);
end
$$;
revoke all on function public.light_memorial_candle(uuid) from public;
grant execute on function public.light_memorial_candle(uuid) to anon, authenticated;

create function public.set_memorial_tribute_accepting(p_accepting boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare actor uuid := private.require_credential_admin();
begin
  if p_accepting is null then raise exception 'Value required' using errcode='22023'; end if;
  update private.memorial_tribute_settings set accepting=p_accepting where singleton;
  insert into private.credential_audit_logs(actor, action, details)
    values (actor,'memorial_tribute_accepting_changed',jsonb_build_object('accepting',p_accepting));
  return p_accepting;
end
$$;
revoke all on function public.set_memorial_tribute_accepting(boolean) from public, anon;
grant execute on function public.set_memorial_tribute_accepting(boolean) to authenticated;
commit;
