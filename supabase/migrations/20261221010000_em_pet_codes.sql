-- Persistent per-award bearer codes. Return only the charm identifier to the desktop.
begin;
alter table private.member_medals add column pet_code uuid not null default gen_random_uuid() unique;

create function public.my_pet_code(p_medal text) returns uuid
language sql stable security definer set search_path='' as $$
  select m.pet_code from private.member_medals m
    where m.owner_id=auth.uid() and m.medal=p_medal and public.my_medal_wall() is not null
$$;
create function public.redeem_pet_code(p_code uuid) returns text
language sql stable security definer set search_path='' as $$
  select m.medal from private.member_medals m
    where m.pet_code=p_code and exists (
      select from public.profiles p join auth.users u on u.id=p.user_id
      where p.user_id=m.owner_id and p.account_status='active' and u.is_anonymous=false)
$$;
revoke all on function public.my_pet_code(text), public.redeem_pet_code(uuid) from public,anon,authenticated;
grant execute on function public.my_pet_code(text) to authenticated;
grant execute on function public.redeem_pet_code(uuid) to anon,authenticated;
notify pgrst, 'reload schema';
commit;
