-- All active, registered members may now use the Christmas board.
-- An older client can still post for Beta only. Only an explicit submission
-- through the new form opts into the larger audience. Letters never join here.
begin;
alter table private.christmas_wishes add column member_board boolean not null default false;

create function public.member_christmas_board_2026(p_include_beta boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  member_id uuid:=private.christmas_recipient_2026();
  with_beta boolean:=(p_include_beta is true and public.has_econmind_beta_access() is true);
begin
  return jsonb_build_object(
    'entries', coalesce((
      select jsonb_agg(card order by created_at desc, id)
      from (
        select w.id,w.created_at,jsonb_build_object('id',w.id,'content',w.content,
          'hearts',(select count(*) from private.christmas_hearts h where h.wish=w.id),
          'liked',exists(select from private.christmas_hearts h where h.wish=w.id and h.actor=member_id)) card
        from private.christmas_wishes w
        where w.approved and (w.member_board or with_beta)
        order by w.created_at desc,w.id limit 100
      ) recent
    ),'[]'::jsonb),
    'removed',exists(select from private.christmas_wishes w where w.author=member_id
        and not w.approved and w.content=U&'\2014'),
    'mine', (
      select jsonb_build_object('id',w.id,'content',w.content,'approved',true,'wide',w.member_board,
        'hearts',(select count(*) from private.christmas_hearts h where h.wish=w.id),
        'liked',exists(select from private.christmas_hearts h where h.wish=w.id and h.actor=member_id))
      from private.christmas_wishes w where w.author=member_id and w.approved and (w.member_board or with_beta)
    )
  );
end $$;

create function public.post_member_christmas_wish_2026(p_content text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  member_id uuid:=private.christmas_recipient_2026();
  clean text:=btrim(regexp_replace(p_content,'[[:space:][:cntrl:]]+',' ','g'));
  current_post private.christmas_wishes;
begin
  if clean is null or char_length(clean) not between 1 and 120 then
    raise exception 'Invalid Christmas wish' using errcode='22023';
  end if;
  insert into private.christmas_wishes(author,content,approved,member_board)
    values(member_id,clean,true,true) on conflict(author) do nothing;
  select * into current_post from private.christmas_wishes where author=member_id for update;
  if not found or (current_post.member_board and
    (current_post.approved is not true or current_post.content<>clean))
    or (current_post.approved=false and current_post.content=U&'\2014')
    or exists(select from private.credential_audit_logs a where a.action='christmas_wish_deleted'
      and a.details->>'id'=current_post.id::text) then
    raise exception 'One wish per account' using errcode='23505';
  end if;
  if not current_post.member_board then
    -- Fresh text and explicit consent required. Never transfer another message's hearts.
    if current_post.content<>clean then
      delete from private.christmas_hearts where wish=current_post.id;
    end if;
    update private.christmas_wishes set content=clean, member_board=true, approved=true,
      created_at=now() where id=current_post.id;
  end if;
  return public.member_christmas_board_2026(false)->'mine';
end $$;

create function public.heart_member_christmas_wish_2026(p_id uuid)
returns bigint language plpgsql security definer set search_path='' as $$
declare member_id uuid:=private.christmas_recipient_2026();
begin
  perform 1 from private.christmas_wishes w where w.id=p_id and w.approved
    and (w.member_board or public.has_econmind_beta_access() is true) for share;
  if not found then raise exception 'Wish unavailable' using errcode='22023'; end if;
  insert into private.christmas_hearts(wish,actor) values(p_id,member_id) on conflict do nothing;
  return (select count(*) from private.christmas_hearts where wish=p_id);
end $$;

create function public.withdraw_member_christmas_wish_2026(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare member_id uuid:=auth.uid();
begin
  if not private.pet_active_owner(member_id) then
    raise exception 'Account required' using errcode='42501';
  end if;
  update private.christmas_wishes set content=U&'\2014',approved=false
    where author=member_id and id=p_id and member_board;
  if not found then return false; end if;
  delete from private.christmas_hearts where wish=p_id;
  return true;
end $$;

revoke all on function public.member_christmas_board_2026(boolean),
 public.post_member_christmas_wish_2026(text),public.heart_member_christmas_wish_2026(uuid),
 public.withdraw_member_christmas_wish_2026(uuid) from public,anon,authenticated;
grant execute on function public.member_christmas_board_2026(boolean),
 public.post_member_christmas_wish_2026(text),public.heart_member_christmas_wish_2026(uuid),
 public.withdraw_member_christmas_wish_2026(uuid) to authenticated;
-- Advertise readiness only in the last transaction. Keep get_christmas_modes()
-- byte-for-byte compatible with the original private.christmas_open() comparison.
create function public.christmas_post_status_2026() returns jsonb
language sql stable security definer set search_path='' as $$
  select public.get_christmas_modes() || jsonb_build_object('post2026',true)
$$;
revoke all on function public.christmas_post_status_2026() from public,anon,authenticated;
grant execute on function public.christmas_post_status_2026() to anon,authenticated;
notify pgrst,'reload schema';
commit;
