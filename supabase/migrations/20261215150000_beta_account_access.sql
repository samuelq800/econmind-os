begin;

create table private.beta_account_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);
alter table private.beta_account_access enable row level security;
revoke all on private.beta_account_access from public, anon, authenticated;

create function public.has_econmind_beta_access() returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    coalesce(public.is_credential_source_observer(), false)
    or exists (
      select 1
      from private.beta_account_access grant_row
      join public.profiles profile on profile.user_id = grant_row.user_id
      join auth.users account on account.id = grant_row.user_id
      where grant_row.user_id = auth.uid()
        and profile.account_status = 'active'
        and account.deleted_at is null
        and not coalesce(account.is_anonymous, false)
        and (account.banned_until is null or account.banned_until <= now())
    )
  )
$$;
revoke all on function public.has_econmind_beta_access() from public, anon, authenticated;
grant execute on function public.has_econmind_beta_access() to authenticated;

commit;
