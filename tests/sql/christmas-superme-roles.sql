-- Synthetic role records for disposable fixtures only.
alter table public.profiles add column platform_role text default 'user';
create table private.superme_platform_admins(user_id uuid primary key);
create function public.is_superme_platform_admin(p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from private.superme_platform_admins s
    join public.profiles p on p.user_id=s.user_id
    where s.user_id=p_user_id and p.platform_role='platform_admin')
$$;
update public.profiles set platform_role='platform_admin';
insert into private.superme_platform_admins values
  ('00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000002');
