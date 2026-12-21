-- EconMind OS Activity Archive. One private namespace. No Beta data is imported.
begin;

do $check$
begin
  if not exists (select 1 from pg_catalog.pg_class
    where oid = 'storage.objects'::regclass and relrowsecurity)
    or not exists (select 1 from pg_catalog.pg_class
    where oid = 'storage.buckets'::regclass and relrowsecurity)
    or to_regprocedure('storage.allow_only_operation(text)') is null
    or to_regprocedure('storage.allow_any_operation(text[])') is null then
    raise exception 'Storage operation-aware RLS required';
  end if;
end $check$;

-- Intentionally fail on a pre-existing namespace or bucket. Never adopt old files.
create schema activity_archive;
revoke all on schema activity_archive from public, anon, authenticated;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('os-activity-private', 'os-activity-private', false, 50000000, array[
  'image/jpeg','image/png','image/webp','image/heic','image/heif',
  'video/mp4','video/webm','video/quicktime','application/pdf','text/plain','text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
]);

create table activity_archive.entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 150),
  activity_date date not null check (isfinite(activity_date) and activity_date between '0001-01-01' and '9999-12-31'),
  school text not null check (char_length(school) <= 150),
  venue text not null check (char_length(venue) <= 200),
  attendance integer check (attendance >= 0),
  notes text not null check (char_length(notes) <= 5000),
  revision bigint not null default 1,
  created_at timestamptz not null default now()
);
create index activity_archive_by_owner on activity_archive.entries(owner_id, created_at desc, id);
create table activity_archive.files (
  id uuid primary key,
  entry_id uuid not null references activity_archive.entries(id),
  path text unique not null,
  label text not null check (char_length(label) between 1 and 180 and label !~ '[[:cntrl:]/\\]'),
  mime text not null,
  bytes integer not null check (bytes between 1 and 50000000),
  state text not null default 'pending' check (state in ('pending','ready','removing')),
  created_at timestamptz not null default now()
);
create index activity_archive_files on activity_archive.files(entry_id, created_at);
-- A code locates one consenting account. It is neither a session nor a bearer link.
create table activity_archive.recipients (
  code uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade
);
create table activity_archive.shares (
  entry_id uuid not null references activity_archive.entries(id) on delete cascade,
  code uuid not null references activity_archive.recipients(code) on delete cascade,
  granted_at timestamptz not null default now(),
  primary key(entry_id, code)
);
create index activity_archive_shared_with on activity_archive.shares(code);
alter table activity_archive.entries enable row level security;
alter table activity_archive.files enable row level security;
alter table activity_archive.recipients enable row level security;
alter table activity_archive.shares enable row level security;
revoke all on all tables in schema activity_archive from public, anon, authenticated;

create function activity_archive.active(p_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join auth.users u on u.id = p.user_id
    where p.user_id = p_id and p.account_status = 'active' and u.is_anonymous is false
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
  )
$$;

create function activity_archive.actor() returns uuid
language plpgsql stable set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not activity_archive.active(actor)
    or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'Active OS account required' using errcode = '42501';
  end if;
  return actor;
end $$;

create function activity_archive.shared(p_id uuid, p_actor uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from activity_archive.shares s join activity_archive.recipients r using(code)
    where s.entry_id = p_id and r.user_id = p_actor
  )
$$;

-- Explicit scope. Teachers, school leaders and viewer invitations have no special access.
create function public.os_archive_list(p_scope text, p_page integer, p_search text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := activity_archive.actor();
  admin boolean := public.is_platform_admin(actor) is true;
  result jsonb;
begin
  if p_scope is null or p_scope not in ('mine','shared','moderation')
    or (p_scope = 'moderation' and not admin) or p_page is null or p_page < 0
    or p_search is null or char_length(p_search) > 150 then
    raise exception 'Unavailable archive scope' using errcode = '42501';
  end if;
  with visible as (
    select e.* from activity_archive.entries e
    where (case p_scope
      when 'mine' then e.owner_id = actor
      when 'shared' then activity_archive.shared(e.id, actor) and activity_archive.active(e.owner_id)
      when 'moderation' then admin and e.owner_id <> actor
    end) and strpos(lower(concat_ws(' ',e.title,e.school,e.venue)), lower(p_search)) > 0
    order by e.created_at desc, e.id limit 21 offset (p_page::bigint * 20)
  ), batch as (select * from visible order by created_at desc, id limit 20)
  select jsonb_build_object(
    'hasMore', (select count(*) > 20 from visible),
    'canModerate', admin,
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'title', e.title, 'date', e.activity_date, 'school', e.school, 'venue', e.venue,
      'attendance', e.attendance, 'notes', e.notes, 'revision', e.revision,
      'files', coalesce((select jsonb_agg(jsonb_build_object(
          'id', f.id, 'path', f.path, 'name', f.label, 'mime', f.mime, 'size', f.bytes, 'state', f.state
        ) order by f.created_at, f.id) from activity_archive.files f where f.entry_id = e.id
          and (f.state = 'ready' or e.owner_id = actor)), '[]'::jsonb),
      'recipients', case when p_scope = 'shared' then '[]'::jsonb else
        coalesce((select jsonb_agg(s.code order by s.granted_at) from activity_archive.shares s
          where s.entry_id = e.id),'[]'::jsonb) end
    ) order by e.created_at desc, e.id),'[]'::jsonb)
  ) into result from batch e;
  return result;
end $$;

create function public.os_archive_save(p_id uuid, p_revision bigint, p_title text, p_date date,
  p_school text, p_venue text, p_attendance integer, p_notes text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := activity_archive.actor(); saved uuid;
begin
  if p_id is null and p_revision = 0 then
    insert into activity_archive.entries(owner_id,title,activity_date,school,venue,attendance,notes)
    values(actor,btrim(p_title),p_date,btrim(p_school),btrim(p_venue),p_attendance,p_notes) returning id into saved;
  else
    update activity_archive.entries set title=btrim(p_title), activity_date=p_date, school=btrim(p_school),
      venue=btrim(p_venue), attendance=p_attendance, notes=p_notes, revision=revision+1
      where id=p_id and owner_id=actor and revision=p_revision returning id into saved;
    if not found then raise exception 'Unavailable or changed activity' using errcode='42501'; end if;
    -- Sharing never silently follows edited content or new files.
    delete from activity_archive.shares where entry_id=saved;
  end if;
  return saved;
end $$;

create function public.os_archive_delete(p_id uuid, p_revision bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := activity_archive.actor();
begin
  -- Storage API must remove each private object before its relational record can go.
  delete from activity_archive.entries where id=p_id and owner_id=actor and revision=p_revision
    and not exists (select 1 from activity_archive.files where entry_id=p_id);
  if not found then raise exception 'Activity has files, changed or inaccessible' using errcode='42501'; end if;
end $$;

create function public.os_archive_recipient_code()
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := activity_archive.actor(); result uuid;
begin
  insert into activity_archive.recipients(user_id) values(actor) on conflict (user_id) do nothing;
  select code into strict result from activity_archive.recipients where user_id=actor;
  return result;
end $$;

create function public.os_archive_share(p_id uuid, p_revision bigint, p_code uuid, p_grant boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := activity_archive.actor(); target activity_archive.entries; recipient uuid;
begin
  select * into target from activity_archive.entries where id=p_id and revision=p_revision
    and (owner_id=actor or (p_grant is false and public.is_platform_admin(actor))) for update;
  if not found or p_grant is null then raise exception 'Activity unavailable' using errcode='42501'; end if;
  if p_grant then
    select user_id into recipient from activity_archive.recipients where code=p_code;
    if recipient is null or recipient=actor or not activity_archive.active(recipient)
      or exists (select 1 from activity_archive.files where entry_id=p_id and state<>'ready') then
      raise exception 'Cannot share with that account or while uploads are incomplete' using errcode='42501';
    end if;
    insert into activity_archive.shares(entry_id,code) values(p_id,p_code) on conflict do nothing;
  else
    delete from activity_archive.shares where entry_id=p_id and code=p_code;
  end if;
  update activity_archive.entries set revision=revision+1 where id=p_id;
end $$;

-- Only a pending, server-named slot can receive a new object. No overwrites.
create function public.os_archive_reserve(p_id uuid, p_name text, p_size integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := activity_archive.actor();
  file_id uuid := gen_random_uuid();
  ext text := lower(substring(p_name from '\.([A-Za-z0-9]+)$'));
  object_path text := p_id::text||'/'||file_id::text||'.'||ext;
  media text;
begin
  media := case ext
    when 'jpg' then 'image/jpeg' when 'jpeg' then 'image/jpeg'
    when 'png' then 'image/png' when 'webp' then 'image/webp'
    when 'heic' then 'image/heic' when 'heif' then 'image/heif'
    when 'mp4' then 'video/mp4' when 'webm' then 'video/webm' when 'mov' then 'video/quicktime'
    when 'pdf' then 'application/pdf' when 'txt' then 'text/plain' when 'csv' then 'text/csv'
    when 'docx' then 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    when 'pptx' then 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    when 'xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  end;
  if media is null or p_name ~ U&'[\202A-\202E\2066-\2069]' then
    raise exception 'Unsupported file format';
  end if;
  update activity_archive.entries set revision=revision+1 where id=p_id and owner_id=actor;
  if not found then raise exception 'Activity unavailable' using errcode='42501'; end if;
  delete from activity_archive.shares where entry_id=p_id;
  insert into activity_archive.files(id,entry_id,path,label,mime,bytes)
    values(file_id,p_id,object_path,p_name,media,p_size);
  return jsonb_build_object('id',file_id,'path',object_path,'mime',media,
    'name',p_name,'size',p_size,'state','pending');
end $$;

-- Recover a lost acknowledgement without issuing a second upload.
create function public.os_archive_finish(p_id uuid, p_file uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := activity_archive.actor(); f activity_archive.files; m jsonb;
begin
  perform 1 from activity_archive.entries where id=p_id and owner_id=actor for update;
  if not found then raise exception 'Activity unavailable' using errcode='42501'; end if;
  select * into strict f from activity_archive.files where id=p_file and entry_id=p_id
    and state <> 'removing' for update;
  select metadata into m from storage.objects where bucket_id='os-activity-private'
    and name=f.path and owner_id=actor::text;
  if not found then return false; end if;
  if (m->>'size')::bigint is distinct from f.bytes::bigint
    or lower(split_part(m->>'mimetype',';',1)) is distinct from f.mime then
    raise exception 'Uploaded file does not match reservation';
  end if;
  if f.state='pending' then
    update activity_archive.files set state='ready' where id=p_file;
    update activity_archive.entries set revision=revision+1 where id=p_id;
  end if;
  return true;
end $$;

-- First hide and revoke, then allow Storage removal. A failed request leaves
-- an owner-only tombstone. Never delete directly from storage.objects.
create function public.os_archive_discard(p_id uuid, p_file uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := activity_archive.actor(); object_path text;
begin
  perform 1 from activity_archive.entries where id=p_id and owner_id=actor for update;
  if not found then raise exception 'Activity unavailable' using errcode='42501'; end if;
  update activity_archive.files set state='removing' where entry_id=p_id and id=p_file
    returning path into object_path;
  if not found then return true; end if;
  delete from activity_archive.shares where entry_id=p_id;
  update activity_archive.entries set revision=revision+1 where id=p_id;
  if exists(select 1 from storage.objects where bucket_id='os-activity-private' and name=object_path) then
    return false;
  end if;
  delete from activity_archive.files where id=p_file;
  return true;
end $$;

-- The operation is supplied by Storage, never by an RPC parameter. In particular
-- neither signed URLs nor listing nor copy can reuse a read grant.
create function activity_archive.object_access(p_name text, p_action text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := activity_archive.actor();
begin
  return exists (
    select 1 from activity_archive.files f join activity_archive.entries e on e.id=f.entry_id
    where f.path=p_name and case p_action
      when 'insert' then e.owner_id=actor and f.state='pending'
        and storage.allow_any_operation(array['storage.object.upload','storage.tus.upload.create',
          'storage.tus.upload.part','storage.tus.upload.get'])
      when 'select' then
        (f.state='ready' and storage.allow_only_operation('storage.object.get_authenticated')
          and (e.owner_id=actor or public.is_platform_admin(actor)
            or (activity_archive.active(e.owner_id) and activity_archive.shared(e.id,actor))))
        or (e.owner_id=actor and f.state='removing' and storage.allow_only_operation('storage.object.delete_many'))
      when 'delete' then e.owner_id=actor and f.state='removing'
        and storage.allow_only_operation('storage.object.delete_many')
      else false end
  );
end $$;

revoke all on all functions in schema activity_archive from public, anon, authenticated;
grant execute on function activity_archive.object_access(text,text) to authenticated;

-- Archive members cannot republish, rename, replace or delete this bucket.
create policy os_archive_no_bucket_create on storage.buckets as restrictive for insert to public
  with check (id <> 'os-activity-private' and name <> 'os-activity-private');
create policy os_archive_no_bucket_update on storage.buckets as restrictive for update to public
  using (id <> 'os-activity-private') with check (id <> 'os-activity-private' and name <> 'os-activity-private');
create policy os_archive_no_bucket_delete on storage.buckets as restrictive for delete to public
  using (id <> 'os-activity-private');

-- Restrictive policies also fence this bucket against unrelated permissive policies.
-- CASE avoids evaluating archive helpers for existing buckets.
create policy os_archive_session on storage.objects as restrictive for all to public
  using (bucket_id <> 'os-activity-private' or current_user='authenticated')
  with check (bucket_id <> 'os-activity-private' or current_user='authenticated');
create policy os_archive_select on storage.objects for select to authenticated
  using (bucket_id='os-activity-private');
create policy os_archive_insert on storage.objects for insert to authenticated
  with check (bucket_id='os-activity-private');
create policy os_archive_delete on storage.objects for delete to authenticated
  using (bucket_id='os-activity-private');
create policy os_archive_read_scope on storage.objects as restrictive for select to authenticated
  using (case when bucket_id='os-activity-private' then activity_archive.object_access(name,'select') else true end);
create policy os_archive_upload_scope on storage.objects as restrictive for insert to authenticated
  with check (case when bucket_id='os-activity-private'
    then owner_id=auth.uid()::text and activity_archive.object_access(name,'insert') else true end);
create policy os_archive_remove_scope on storage.objects as restrictive for delete to authenticated
  using (case when bucket_id='os-activity-private' then activity_archive.object_access(name,'delete') else true end);
create policy os_archive_no_update on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'os-activity-private') with check (bucket_id <> 'os-activity-private');

revoke all on function
  public.os_archive_list(text,integer,text),
  public.os_archive_save(uuid,bigint,text,date,text,text,integer,text),
  public.os_archive_delete(uuid,bigint), public.os_archive_recipient_code(),
  public.os_archive_share(uuid,bigint,uuid,boolean),
  public.os_archive_reserve(uuid,text,integer), public.os_archive_finish(uuid,uuid),
  public.os_archive_discard(uuid,uuid)
  from public, anon, authenticated;
grant execute on function
  public.os_archive_list(text,integer,text),
  public.os_archive_save(uuid,bigint,text,date,text,text,integer,text),
  public.os_archive_delete(uuid,bigint), public.os_archive_recipient_code(),
  public.os_archive_share(uuid,bigint,uuid,boolean),
  public.os_archive_reserve(uuid,text,integer), public.os_archive_finish(uuid,uuid),
  public.os_archive_discard(uuid,uuid)
  to authenticated;

commit;
