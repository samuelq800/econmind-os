-- REVIEW-ONLY candidate. Intentionally outside supabase/migrations.
-- Apply only in an isolated Beta test project after reviewing Storage integration.
begin;

create schema if not exists private;
create table private.activity_archive_beta_control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into private.activity_archive_beta_control default values;
revoke all on private.activity_archive_beta_control from public, anon, authenticated;

-- Defense in depth: direct REST, RPC and Storage calls must not bypass
-- the Admin gate. At most two explicit owner-reviewed test identities.
create table private.activity_archive_beta_testers (
  slot smallint primary key check (slot in (1, 2)),
  user_id uuid not null unique references public.profiles(user_id) on delete cascade
);
revoke all on private.activity_archive_beta_testers from public, anon, authenticated;

create function private.activity_archive_beta_member(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.activity_archive_beta_control g
    join private.activity_archive_beta_testers tester on tester.user_id = p_uid
    join public.profiles p on p.user_id = p_uid
    join auth.users u on u.id = p.user_id
    where g.enabled and p.account_status = 'active' and u.is_anonymous is false
      and coalesce(public.is_superme_platform_admin(p_uid), false)
      and (select count(*) from private.activity_archive_beta_testers) = 2
  )
$$;
revoke all on function private.activity_archive_beta_member(uuid) from public, anon, authenticated;

create table public.activity_archive_beta_records (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  owner_id uuid not null references public.profiles(user_id) on delete cascade,
  title text not null default '' check (char_length(title) <= 140),
  activity_date date,
  school_name text not null default '' check (char_length(school_name) <= 140),
  city text not null default '' check (char_length(city) <= 120),
  notes text not null default '' check (char_length(notes) <= 5000),
  participant_count integer check (participant_count between 0 and 1000000),
  visibility text not null default 'draft' check (visibility in ('draft','private','league')),
  shared_at timestamptz,
  version integer not null default 0 check (version >= 0),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  check ((visibility = 'league') = (shared_at is not null))
);
create index activity_archive_beta_owner_idx on public.activity_archive_beta_records(owner_id, created_at desc);
create index activity_archive_beta_shared_idx on public.activity_archive_beta_records(activity_date desc, id)
  where visibility = 'league';

create table public.activity_archive_beta_files (
  id uuid primary key,
  record_id uuid not null references public.activity_archive_beta_records(id) on delete cascade,
  object_name text not null unique,
  display_name text not null check (char_length(display_name) between 1 and 180),
  mime_type text not null,
  byte_size integer not null check (byte_size between 1 and 52428800),
  state text not null default 'pending' check (state in ('pending','ready','rejected')),
  expires_at timestamptz not null default (statement_timestamp() + interval '1 hour'),
  created_at timestamptz not null default statement_timestamp()
);
create index activity_archive_beta_file_record_idx on public.activity_archive_beta_files(record_id);

create function private.activity_archive_beta_can_read_as(p_record uuid,p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.activity_archive_beta_member(p_uid) and exists (
    select 1 from public.activity_archive_beta_records r where r.id = p_record
      and (r.owner_id = p_uid or
        (r.visibility = 'league' and private.activity_archive_beta_member(r.owner_id)))
  )
$$;
revoke all on function private.activity_archive_beta_can_read_as(uuid,uuid) from public, anon, authenticated;
create function private.activity_archive_beta_can_read(p_record uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.activity_archive_beta_can_read_as(p_record,auth.uid())
$$;
revoke all on function private.activity_archive_beta_can_read(uuid) from public, anon, authenticated;
grant execute on function private.activity_archive_beta_can_read(uuid) to authenticated;

alter table public.activity_archive_beta_records enable row level security;
alter table public.activity_archive_beta_files enable row level security;
revoke all on public.activity_archive_beta_records, public.activity_archive_beta_files from public, anon, authenticated;
grant select on public.activity_archive_beta_records to authenticated;
-- An object locator is only returned to the authorizing application gateway;
-- normal record reads expose IDs and display metadata, not storage locators.
grant select (id, record_id, display_name, mime_type, byte_size, state, expires_at, created_at)
  on public.activity_archive_beta_files to authenticated;
create policy archive_beta_record_read on public.activity_archive_beta_records
  for select to authenticated using (private.activity_archive_beta_can_read(id));
create policy archive_beta_file_metadata_read on public.activity_archive_beta_files
  for select to authenticated using (
    exists (select 1 from public.activity_archive_beta_records r
      where r.id = record_id and (r.owner_id = (select auth.uid()) or state = 'ready'))
  );

create function public.activity_archive_beta_create() returns public.activity_archive_beta_records
language plpgsql security definer set search_path = '' as $$
declare r public.activity_archive_beta_records;
begin
  if not private.activity_archive_beta_member(auth.uid()) then
    raise exception using errcode='42501', message='Archive Beta membership required';
  end if;
  insert into public.activity_archive_beta_records(owner_id) values (auth.uid()) returning * into r;
  return r;
end
$$;

create function public.activity_archive_beta_save(
  p_id uuid, p_version integer, p_title text, p_activity_date date, p_city text,
  p_notes text, p_count integer, p_visibility text, p_authorized_share boolean default false,
  p_school_name text default null
) returns public.activity_archive_beta_records
language plpgsql security definer set search_path = '' as $$
declare r public.activity_archive_beta_records;
begin
  if not private.activity_archive_beta_member(auth.uid()) then
    raise exception using errcode='42501', message='Archive Beta membership required';
  end if;
  select * into r from public.activity_archive_beta_records
    where id = p_id and owner_id = auth.uid() for update;
  if not found then raise exception using errcode='42501', message='Activity unavailable'; end if;
  if r.version is distinct from p_version then
    raise exception using errcode='40001', message='Activity changed; reload before retrying';
  end if;
  if p_visibility is null or p_visibility not in ('draft','private','league') then
    raise exception using errcode='22023', message='Invalid visibility';
  end if;
  if p_visibility <> 'draft' and coalesce(btrim(p_title), '') = '' and coalesce(btrim(p_notes), '') = ''
    and not exists (select 1 from public.activity_archive_beta_files f where f.record_id = r.id and f.state = 'ready') then
    raise exception using errcode='22023', message='A saved activity needs a title, note, or verified attachment';
  end if;
  if p_visibility = 'league' then
    if p_authorized_share is distinct from true then
      raise exception using errcode='22023', message='Explicit League share authorization required';
    end if;
    if exists (select 1 from public.activity_archive_beta_files f where f.record_id = r.id and f.state = 'pending') then
      raise exception using errcode='22023', message='Wait for attachment review before sharing';
    end if;
  end if;
  update public.activity_archive_beta_records set title = coalesce(btrim(p_title),''),
    activity_date=p_activity_date, school_name=coalesce(btrim(p_school_name),r.school_name),
    city=coalesce(btrim(p_city),''), notes=coalesce(btrim(p_notes),''),
    participant_count=p_count, visibility=p_visibility,
    shared_at=case when p_visibility = 'league' then statement_timestamp() else null end,
    updated_at=statement_timestamp(), version=version+1 where id = r.id returning * into r;
  return r;
end
$$;

-- Explicit, one-statement withdrawal. It does not wait for object deletion or
-- need an old editor version; the row lock serializes with concurrent edits.
create function public.activity_archive_beta_withdraw(p_id uuid) returns public.activity_archive_beta_records
language plpgsql security definer set search_path = '' as $$
declare r public.activity_archive_beta_records;
begin
  if not private.activity_archive_beta_member(auth.uid()) then
    raise exception using errcode='42501', message='Archive Beta membership required';
  end if;
  update public.activity_archive_beta_records set visibility='private', shared_at=null,
    updated_at=statement_timestamp(), version=version+1 where id=p_id and owner_id=auth.uid()
    returning * into r;
  if not found then raise exception using errcode='42501', message='Activity unavailable'; end if;
  return r;
end
$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('activity-archive-beta','activity-archive-beta',false,52428800,array[
  'image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime',
  'audio/mpeg','audio/wav','application/pdf','text/plain','application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
]);
-- Do not normalize/retain a pre-existing same-name bucket silently.

create function public.activity_archive_beta_reserve_file(
  p_id uuid,p_version integer,p_name text,p_type text,p_size integer
) returns table(file_id uuid, upload_object_name text, record_version integer)
language plpgsql security definer set search_path = '' as $$
declare r public.activity_archive_beta_records; f uuid := pg_catalog.gen_random_uuid(); loc text;
begin
  if not private.activity_archive_beta_member(auth.uid()) then
    raise exception using errcode='42501', message='Archive Beta membership required';
  end if;
  select * into r from public.activity_archive_beta_records
    where id = p_id and owner_id = auth.uid() for update;
  if not found then raise exception using errcode='42501', message='Activity unavailable'; end if;
  if r.version is distinct from p_version then raise exception using errcode='40001', message='Activity changed'; end if;
  if r.visibility = 'league' then raise exception using errcode='22023', message='Withdraw before adding attachments'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 180 or p_name ~ '[[:cntrl:]/]' or strpos(p_name,chr(92)) > 0
    or p_size is null or p_size not between 1 and 52428800
    or not coalesce((select p_type = any(b.allowed_mime_types) from storage.buckets b
                     where b.id='activity-archive-beta' and not b.public), false) then
    raise exception using errcode='22023', message='Attachment metadata not allowed';
  end if;
  if (select count(*) from public.activity_archive_beta_files x where x.record_id=r.id) >= 15 then
    raise exception using errcode='22023', message='Activity has reached its attachment limit';
  end if;
  loc := r.owner_id::text || '/' || r.id::text || '/' || f::text;
  insert into public.activity_archive_beta_files(id,record_id,object_name,display_name,mime_type,byte_size)
    values(f,r.id,loc,btrim(p_name),p_type,p_size);
  update public.activity_archive_beta_records set updated_at=statement_timestamp(),version=version+1
    where id=r.id returning version into record_version;
  return query select f,loc,record_version;
end
$$;

create function private.activity_archive_beta_can_upload(p_object text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.activity_archive_beta_member(auth.uid()) and exists(
    select 1 from public.activity_archive_beta_files f
    join public.activity_archive_beta_records r on r.id=f.record_id
    where f.object_name=p_object and f.state='pending' and f.expires_at > statement_timestamp()
      and r.owner_id=auth.uid() and r.visibility<>'league'
  )
$$;
revoke all on function private.activity_archive_beta_can_upload(text) from public, anon, authenticated;
grant execute on function private.activity_archive_beta_can_upload(text) to authenticated;

-- A restrictive boundary also protects this bucket if another broad permissive
-- Storage policy is added. End users cannot read, sign, update, or remove bytes.
create policy archive_beta_no_direct_read on storage.objects as restrictive
  for select to public using (bucket_id <> 'activity-archive-beta');
create policy archive_beta_no_direct_update on storage.objects as restrictive
  for update to public using (bucket_id <> 'activity-archive-beta') with check (bucket_id <> 'activity-archive-beta');
create policy archive_beta_no_direct_delete on storage.objects as restrictive
  for delete to public using (bucket_id <> 'activity-archive-beta');
create policy archive_beta_guest_no_insert on storage.objects as restrictive
  for insert to anon with check (bucket_id <> 'activity-archive-beta');
create policy archive_beta_upload_boundary on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'activity-archive-beta' or private.activity_archive_beta_can_upload(name));
create policy archive_beta_reserved_upload on storage.objects for insert to authenticated
  with check (bucket_id='activity-archive-beta' and private.activity_archive_beta_can_upload(name));

-- The trusted synthetic-pilot operator requests one still-pending object
-- reference only. Ordinary members cannot call this endpoint.
create function public.activity_archive_beta_resolve_pending_synthetic(p_file uuid)
returns table(object_name text, display_name text, mime_type text, byte_size integer)
language sql stable security definer set search_path = '' as $$
  select f.object_name, f.display_name, f.mime_type, f.byte_size
  from public.activity_archive_beta_files f
  join public.activity_archive_beta_records r on r.id=f.record_id
  where f.id=p_file and f.state='pending' and r.visibility<>'league'
    and f.expires_at > statement_timestamp()
    and private.activity_archive_beta_member(r.owner_id)
$$;

-- Only a trusted isolated verifier may call this after checking actual bytes.
create function public.activity_archive_beta_verify_file(p_file uuid, p_clean boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.activity_archive_beta_files; r public.activity_archive_beta_records;
begin
  select pr.* into r from public.activity_archive_beta_records pr
    join public.activity_archive_beta_files pf on pf.record_id=pr.id
    where pf.id=p_file for update of pr;
  if not found then raise exception using errcode='42501', message='Attachment unavailable'; end if;
  select * into f from public.activity_archive_beta_files where id=p_file for update;
  if f.state is distinct from 'pending' or r.visibility='league'
    or not private.activity_archive_beta_member(r.owner_id) or f.expires_at <= statement_timestamp() then
    raise exception using errcode='42501', message='Attachment unavailable or reservation expired';
  end if;
  if p_clean is true and not exists (
    select 1 from storage.objects o
      where o.bucket_id='activity-archive-beta' and o.name=f.object_name
        and o.metadata->>'size'=f.byte_size::text and o.metadata->>'mimetype'=f.mime_type
  ) then raise exception using errcode='22023', message='Stored attachment does not match the reservation'; end if;
  update public.activity_archive_beta_files set state=case when p_clean is true then 'ready' else 'rejected' end where id=f.id;
  update public.activity_archive_beta_records set updated_at=statement_timestamp(),version=version+1 where id=r.id;
end
$$;

-- The gateway must invoke the authorization check using the viewer's JWT.
-- Only the trusted gateway may resolve the locator, with the UUID verified by
-- Auth, never a viewer value supplied in request parameters. Resolution repeats
-- the live gate to deny if permission changed between the two checks.
create function public.activity_archive_beta_authorize_file(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.activity_archive_beta_files f
    where f.id=p_file and f.state='ready' and private.activity_archive_beta_can_read(f.record_id))
$$;
create function public.activity_archive_beta_resolve_file(p_file uuid,p_verified_viewer uuid)
returns table(object_name text, display_name text, mime_type text, byte_size integer)
language sql stable security definer set search_path = '' as $$
  select f.object_name, f.display_name, f.mime_type, f.byte_size
  from public.activity_archive_beta_files f
  where f.id=p_file and f.state='ready'
    and private.activity_archive_beta_can_read_as(f.record_id,p_verified_viewer)
$$;

revoke all on function public.activity_archive_beta_create(),
  public.activity_archive_beta_save(uuid,integer,text,date,text,text,integer,text,boolean,text),
  public.activity_archive_beta_withdraw(uuid),
  public.activity_archive_beta_reserve_file(uuid,integer,text,text,integer),
  public.activity_archive_beta_verify_file(uuid,boolean),
  public.activity_archive_beta_resolve_pending_synthetic(uuid),
  public.activity_archive_beta_authorize_file(uuid), public.activity_archive_beta_resolve_file(uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.activity_archive_beta_create(),
  public.activity_archive_beta_save(uuid,integer,text,date,text,text,integer,text,boolean,text),
  public.activity_archive_beta_withdraw(uuid),
  public.activity_archive_beta_reserve_file(uuid,integer,text,text,integer),
  public.activity_archive_beta_authorize_file(uuid) to authenticated;
grant execute on function public.activity_archive_beta_verify_file(uuid,boolean),
  public.activity_archive_beta_resolve_pending_synthetic(uuid),
  public.activity_archive_beta_resolve_file(uuid,uuid) to service_role;

commit;
