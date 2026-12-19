-- Short-lived 2026 event. The public feed never returns account identifiers.
begin;
create table private.christmas_tv (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default true,
  starts_at timestamptz not null default '2026-12-19 00:00+08',
  ends_at timestamptz not null default '2026-12-27 00:00+08'
);
insert into private.christmas_tv default values;
create table private.christmas_wishes (
  id uuid primary key default gen_random_uuid(),
  author uuid not null unique references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 120),
  created_at timestamptz not null default now(),
  approved boolean
);
create table private.christmas_hearts (
  wish uuid references private.christmas_wishes(id) on delete cascade,
  actor uuid references auth.users(id) on delete cascade,
  primary key(wish,actor)
);
revoke all on private.christmas_tv,private.christmas_wishes,private.christmas_hearts from public,anon,authenticated;

create function public.get_christmas_modes() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('christmas', enabled and now() >= starts_at and now() < ends_at,
    'memorial', public.get_memorial_mode()) from private.christmas_tv where singleton
$$;
create function public.set_christmas_mode(p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid := private.require_credential_admin();
begin
  update private.christmas_tv set enabled=p_enabled where singleton;
  insert into private.credential_audit_logs(actor,action,details)
    values(actor,'christmas_mode_changed',jsonb_build_object('enabled',p_enabled));
  return p_enabled;
end $$;

create function private.christmas_open() returns boolean
language sql stable security definer set search_path='' as $$
  select public.get_christmas_modes() = '{"christmas":true,"memorial":false}'::jsonb
$$;
create function private.christmas_member() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare member_id uuid := auth.uid();
begin
  if private.christmas_open() is not true or not exists (
    select 1 from public.profiles p join auth.users u on u.id=p.user_id
    where p.user_id=member_id and p.account_status='active' and u.is_anonymous=false
  ) then raise exception 'Active member and event required' using errcode='42501'; end if;
  return member_id;
end $$;
revoke all on function private.christmas_open(),private.christmas_member() from public, anon, authenticated;

create function public.get_christmas_wishes() returns table(id uuid,content text,hearts bigint,liked boolean)
language sql stable security definer set search_path='' as $$
  select w.id,w.content,(select count(*) from private.christmas_hearts h where h.wish=w.id),
    exists(select 1 from private.christmas_hearts h where h.wish=w.id and h.actor=auth.uid())
  from private.christmas_wishes w where private.christmas_open() and w.approved
  order by w.created_at desc,w.id limit 100
$$;

-- The receipt belongs to the current member only. Never put it in the public feed.
create function public.get_my_christmas_wish() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare member_id uuid := private.christmas_member();
begin
  return (select jsonb_build_object('id',w.id,'content',w.content,'approved',w.approved,
    'hearts',(select count(*) from private.christmas_hearts h where h.wish=w.id),
    'liked',exists(select from private.christmas_hearts h where h.wish=w.id and h.actor=member_id))
    from private.christmas_wishes w where w.author=member_id);
end $$;

create function public.send_christmas_wish(p_content text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare member_id uuid := private.christmas_member();
  clean text := trim(regexp_replace(p_content,'[[:space:][:cntrl:]]+',' ','g'));
begin
  if clean is null or char_length(clean) not between 1 and 120 then
    raise exception 'Invalid Christmas wish' using errcode='22023';
  end if;
  insert into private.christmas_wishes(author,content) values(member_id,clean)
    on conflict(author) do nothing;
  if not found and not exists(select 1 from private.christmas_wishes where author=member_id and content=clean) then
    raise exception 'One wish per account' using errcode='23505';
  end if;
  return public.get_my_christmas_wish();
end $$;

create function public.heart_christmas_wish(p_id uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare member_id uuid := private.christmas_member();
begin
  perform 1 from private.christmas_wishes where id=p_id and approved for share;
  if not found then raise exception 'Wish not available' using errcode='22023'; end if;
  insert into private.christmas_hearts values(p_id,member_id) on conflict do nothing;
  return (select count(*) from private.christmas_hearts where wish=p_id);
end $$;

create function public.pending_christmas_wishes() returns table(id uuid,content text)
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_credential_admin();
  return query select w.id,w.content from private.christmas_wishes w
    where approved is null and private.christmas_open() order by created_at,w.id limit 30;
end $$;

create function public.review_christmas_wish(p_id uuid,p_approved boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid := private.require_credential_admin();
begin
  update private.christmas_wishes set approved=p_approved
    where id=p_id and approved is null and p_approved is not null and private.christmas_open();
  if not found then raise exception 'Review not available' using errcode='22023'; end if;
  insert into private.credential_audit_logs(actor,action,details)
    values(actor,'christmas_wish_reviewed',jsonb_build_object('id',p_id,'approved',p_approved));
end $$;

revoke all on function public.get_christmas_modes(),public.get_christmas_wishes(),
 public.set_christmas_mode(boolean),public.get_my_christmas_wish(),public.send_christmas_wish(text),public.heart_christmas_wish(uuid),
 public.pending_christmas_wishes(),public.review_christmas_wish(uuid,boolean) from public,anon,authenticated;
grant execute on function public.get_christmas_modes(),public.get_christmas_wishes() to anon,authenticated;
grant execute on function public.set_christmas_mode(boolean),public.get_my_christmas_wish(),public.send_christmas_wish(text),
 public.heart_christmas_wish(uuid),public.pending_christmas_wishes(),public.review_christmas_wish(uuid,boolean) to authenticated;

-- Reuse the site's pg_cron installation. Remove this job after its first successful purge.
select cron.schedule('econmind-christmas-2026-expiry','15 * * * *',$job$
  do $purge$
  begin
    if exists(select 1 from private.christmas_tv where now()>=ends_at) then
      delete from private.christmas_wishes;
      perform cron.unschedule('econmind-christmas-2026-expiry');
    end if;
  end $purge$;
$job$);
commit;
