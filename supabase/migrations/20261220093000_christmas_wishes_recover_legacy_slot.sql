-- Permit explicit fresh posting over a legacy unpublished wish; never publish existing content automatically.
begin;

create or replace function public.publish_christmas_wish(p_content text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare member_id uuid := private.christmas_member();
  clean text := trim(regexp_replace(p_content,'[[:space:][:cntrl:]]+',' ','g'));
begin
  if clean is null or char_length(clean) not between 1 and 120 then
    raise exception 'Invalid Christmas wish' using errcode='22023';
  end if;
  insert into private.christmas_wishes as current_wish (author, content, approved)
    values (member_id, clean, true)
    on conflict (author) do update
    set content = excluded.content, approved = true, created_at = now()
    -- A fresh clicked submission can replace an old, never-published wish.
    -- Preserve admin deletion: the scrubbed marker also covers concurrent deletion.
    where current_wish.approved is not true
      and (current_wish.approved is null or current_wish.content <> U&'\2014')
      and not exists (
        select 1 from private.credential_audit_logs a
        where a.action = 'christmas_wish_deleted'
          and a.details->>'id' = current_wish.id::text
      );
  if not found and not exists (
    select 1 from private.christmas_wishes w
    where w.author = member_id and w.approved is true and w.content = clean
  ) then
    raise exception 'One wish per account' using errcode='23505';
  end if;
  return public.get_my_christmas_wish();
end $$;

notify pgrst, 'reload schema';
commit;

