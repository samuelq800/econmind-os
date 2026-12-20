-- Additive patch for 20261219000000_christmas_tv.sql. No historical wish is published.
begin;

create or replace function private.christmas_member() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare member_id uuid := auth.uid();
begin
  if private.christmas_open() is not true or public.has_econmind_beta_access() is not true or not exists (
    select 1 from public.profiles p join auth.users u on u.id=p.user_id
    where p.user_id=member_id and p.account_status='active' and u.is_anonymous=false
  ) then raise exception 'Active member and event required' using errcode='42501'; end if;
  return member_id;
end $$;

create or replace function public.get_christmas_wishes() returns table(id uuid,content text,hearts bigint,liked boolean)
language sql stable security definer set search_path='' as $$
  select w.id,w.content,(select count(*) from private.christmas_hearts h where h.wish=w.id),
    exists(select 1 from private.christmas_hearts h where h.wish=w.id and h.actor=auth.uid())
  from private.christmas_wishes w where private.christmas_open() and public.has_econmind_beta_access() is true and w.approved
  order by w.created_at desc,w.id limit 100
$$;

-- Old clients promise review; never reinterpret their consent as direct publication.
drop function if exists public.send_christmas_wish(text);
create or replace function public.publish_christmas_wish(p_content text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare member_id uuid := private.christmas_member();
  clean text := trim(regexp_replace(p_content,'[[:space:][:cntrl:]]+',' ','g'));
begin
  if clean is null or char_length(clean) not between 1 and 120 then
    raise exception 'Invalid Christmas wish' using errcode='22023';
  end if;
  insert into private.christmas_wishes(author,content,approved) values(member_id,clean,true)
    on conflict(author) do nothing;
  if not found and not exists(select 1 from private.christmas_wishes where author=member_id and content=clean) then
    raise exception 'One wish per account' using errcode='23505';
  end if;
  return public.get_my_christmas_wish();
end $$;

-- Explicitly remove the moderation actions. No changes to unrelated role grants.
drop function if exists public.review_christmas_wish(uuid,boolean);
drop function if exists public.pending_christmas_wishes();

create or replace function public.admin_list_christmas_wishes(p_after uuid default null)
returns table(id uuid, content text)
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_credential_admin();
  return query select w.id,w.content from private.christmas_wishes w
    where w.approved is true and (p_after is null or w.id>p_after)
    order by w.id limit 50;
end $$;

create or replace function public.delete_christmas_wish(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid := private.require_credential_admin();
begin
  -- Remove the text and all likes. Keep the account's one-post slot used.
  update private.christmas_wishes set approved=false, content='—'
    where id=p_id and approved is true;
  if not found then raise exception 'Published wish not found' using errcode='22023'; end if;
  delete from private.christmas_hearts where wish=p_id;
  insert into private.credential_audit_logs(actor,action,details)
    values(actor,'christmas_wish_deleted',jsonb_build_object('id',p_id));
end $$;

revoke all on function public.get_christmas_wishes(), public.publish_christmas_wish(text), public.admin_list_christmas_wishes(uuid),
 public.delete_christmas_wish(uuid) from public,anon,authenticated;
grant execute on function public.get_christmas_wishes(),public.publish_christmas_wish(text),public.admin_list_christmas_wishes(uuid),
 public.delete_christmas_wish(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
