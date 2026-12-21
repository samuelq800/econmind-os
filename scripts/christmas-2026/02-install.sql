-- EconMind Christmas 2026 · Supabase SQL Editor · Run each file in full on the intended project.
-- 使用项目数据库管理角色执行。报错或显示 STOP 时立刻停止，保留错误信息，不手改账本、不删除已有对象。
-- 本批次仅含 20261221210000、20261221211000、20261221212000，依赖已有圣诞日历、勋章、兑换码和 pg_cron。
-- 02 / 03 · 仅在 01 得到 READY 后执行。请先确认项目备份可用。
-- 单事务应用三份迁移，连同版本记录、权限和清理任务一并提交。重复执行完全相同版本时仅复核。
-- 脚本不创建测试用户，不代领勋章，不改活动开关。下方原文中的 begin/commit 仅作账本内容。
-- 公开祝福须单独提交。旧 Beta 祝福默认不扩散。私人愿望在北京时间 2027-01-02 00:00 后由清理任务删除。
begin;
set local lock_timeout='5s';
set local statement_timeout='45s';
do $install_christmas_2026$
declare
  state text;
  src text;
begin
  if not pg_try_advisory_xact_lock(20261221210000::bigint) then
    raise exception 'Another Christmas installation is running';
  end if;
with expected(version,name,digest) as (values
  ('20261221210000','christmas_letters','965dcb37deec00366f80f250ea8f956564d250a88250d254fa1b9b93e8abebe1'),
  ('20261221211000','em_pet_link','5e9f1d8ccfecb5369fc62172467bc4ca7e5970fdecf2583608f3e2af362822fb'),
  ('20261221212000','christmas_member_board','cf2d96468792c87e5b9eac6ad422c44ad0363b86d7ff4a3a96dc93753cd21f61')
), history as (
  select count(m.version) as recorded,
    count(*) filter (where m.name=e.name and cardinality(m.statements)=1
      and encode(sha256(convert_to(m.statements[1],'UTF8')),'hex')=e.digest) as matched
  from expected e left join supabase_migrations.schema_migrations m using(version)
), prerequisites as (
  select
    exists (select 1 from private.christmas_tv where singleton
      and starts_at=timestamptz '2026-12-19 00:00+08'
      and ends_at=timestamptz '2027-01-02 00:00+08') as calendar_ok,
    exists (select 1 from cron.job where jobname='econmind-christmas-2026-expiry' and active)
      and exists (select 1 from pg_proc where pronamespace='cron'::regnamespace
        and proname='schedule' and pronargs=3) as cleanup_ok,
    not exists (select from unnest(array['auth.uid()','public.my_medal_wall()',
      'public.my_pet_code(text)','public.redeem_pet_code(uuid)','public.get_christmas_modes()',
      'private.christmas_open()','public.has_econmind_beta_access()']) as x(sig)
      where to_regprocedure(sig) is null) as baseline_rpc_ok,
    not exists (
      select from (values
        ('auth.users','id'),('auth.users','is_anonymous'),('auth.users','banned_until'),('auth.users','deleted_at'),
        ('public.profiles','user_id'),('public.profiles','account_status'),
        ('private.member_medals','pet_code'),('private.member_medals','earned_at'),
        ('private.member_medals','owner_id'),('private.member_medals','medal'),
        ('private.christmas_hearts','actor'),('private.christmas_hearts','wish'),
        ('private.christmas_wishes','author'),('private.christmas_wishes','approved'),
        ('private.christmas_wishes','id'),('private.christmas_wishes','created_at'),('private.christmas_wishes','content'),
        ('private.credential_audit_logs','action'),('private.credential_audit_logs','details')
      ) required(rel,col) where not exists (
        select 1 from pg_attribute a where a.attrelid=to_regclass(required.rel)
          and a.attname=required.col and not a.attisdropped)
    ) as baseline_columns_ok,
    (select count(*)=2 from pg_roles where rolname in ('anon','authenticated')) as roles_ok
), api(signature,allow_anon) as (values
  ('public.my_christmas_letter_2026(boolean)',false),
  ('public.seal_christmas_letter_2026(text)',false),
  ('public.erase_christmas_letter_2026()',false),
  ('public.claim_christmas_delivery_2026()',false),
  ('public.approve_em_pet(text,bigint)',false),
  ('public.my_em_pet_links()',false),
  ('public.disconnect_em_pet(text)',false),
  ('public.sync_em_pet(text)',true),
  ('public.unlink_em_pet(text)',true),
  ('public.member_christmas_board_2026(boolean)',false),
  ('public.post_member_christmas_wish_2026(text)',false),
  ('public.heart_member_christmas_wish_2026(uuid)',false),
  ('public.withdraw_member_christmas_wish_2026(uuid)',false),
  ('public.christmas_post_status_2026()',true)
), inventory as (
  select not exists (select 1 from api where to_regprocedure(signature) is not null)
    and to_regclass('private.christmas_letters_2026') is null
    and to_regclass('private.em_pet_links') is null
    and to_regprocedure('private.pet_active_owner(uuid)') is null
    and to_regprocedure('private.christmas_recipient_2026()') is null
    and not exists (select from pg_attribute where attrelid='private.christmas_wishes'::regclass
      and attname='member_board' and not attisdropped)
    and not exists (select from cron.job where jobname in ('econmind-letters-2026-expiry','econmind-pet-link-expiry'))
    as targets_empty
), preflight as (
  select case
    when not (calendar_ok and cleanup_ok and baseline_rpc_ok and baseline_columns_ok and roles_ok)
      then 'STOP_BASELINE'
    when recorded=0 and targets_empty then 'READY'
    when recorded=3 and matched=3 then 'ALREADY_INSTALLED'
    else 'STOP_CONFLICT' end as result, p.*,h.*,i.*
  from prerequisites p cross join history h cross join inventory i
)
  select result into strict state from preflight;
  if state='ALREADY_INSTALLED' then return; end if;
  if state is distinct from 'READY' then raise exception 'Christmas preflight failed: %',state; end if;

  -- 20261221210000 · christmas_letters
  src := replace($source_20261221210000$-- Applies after the 2026 medal and legacy EM-Pet code migrations.
-- Keep the public Beta feed and old clients completely independent.
begin;
do $guard$
begin
  if to_regprocedure('public.my_pet_code(text)') is null
    or not exists (select from private.christmas_tv where singleton
      and starts_at = timestamptz '2026-12-19 00:00+08'
      and ends_at = timestamptz '2027-01-02 00:00+08')
    or not exists (select from cron.job where jobname='econmind-christmas-2026-expiry' and active) then
    raise exception 'Check Christmas medals, codes, calendar and cleanup before enabling letters';
  end if;
end $guard$;

create function private.pet_active_owner(p_owner uuid) returns boolean
language sql security definer stable set search_path='' as $$
  select exists (
    select from public.profiles p join auth.users u on u.id=p.user_id
    where p.user_id=p_owner and p.account_status='active' and u.is_anonymous=false
      and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
  )
$$;
revoke all on function private.pet_active_owner(uuid) from public,anon,authenticated;

create table private.christmas_letters_2026 (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 120),
  sealed_at timestamptz not null default now()
);
alter table private.christmas_letters_2026 enable row level security;
revoke all on private.christmas_letters_2026 from public,anon,authenticated;

create function private.christmas_recipient_2026() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not private.pet_active_owner(actor) or private.christmas_open() is not true
    or now() < timestamptz '2026-12-19 00:00+08'
    or now() >= timestamptz '2027-01-02 00:00+08' then
    raise exception 'Christmas is unavailable' using errcode='42501';
  end if;
  return actor;
end $$;
revoke all on function private.christmas_recipient_2026() from public,anon,authenticated;

-- Reading status on the tree never transfers the private message.
create function public.my_christmas_letter_2026(p_open boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=private.christmas_recipient_2026();
  delivery boolean:=now() >= timestamptz '2026-12-25 00:00+08';
  letter private.christmas_letters_2026;
begin
  select * into letter from private.christmas_letters_2026 where owner_id=actor;
  return jsonb_build_object('owner',actor,'sealed',letter.owner_id is not null,
    'delivery',delivery,'message',case when delivery and p_open then letter.message end,
    'collected',exists(select from private.member_medals where owner_id=actor and medal='globe-2026'));
end $$;

create function public.seal_christmas_letter_2026(p_message text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.christmas_recipient_2026();
  clean text:=btrim(regexp_replace(p_message,'[[:space:][:cntrl:]]+',' ','g'));
begin
  if clean is null or char_length(clean) not between 1 and 120 then
    raise exception 'Invalid letter' using errcode='22023';
  end if;
  insert into private.christmas_letters_2026(owner_id,message) values(actor,clean)
    on conflict(owner_id) do nothing;
  if not found and not exists(select from private.christmas_letters_2026
    where owner_id=actor and message=clean) then
    raise exception 'A letter is already sealed' using errcode='23505';
  end if;
  return public.my_christmas_letter_2026(false);
end $$;

create function public.erase_christmas_letter_2026() returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not private.pet_active_owner(actor) then
    raise exception 'Account required' using errcode='42501';
  end if;
  delete from private.christmas_letters_2026 where owner_id=actor;
  return true;
end $$;

-- The public-member award is additive. No guest grants or changes to Beta posting.
create function public.claim_christmas_delivery_2026() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.christmas_recipient_2026();
begin
  if now() < timestamptz '2026-12-25 00:00+08' then
    raise exception 'The delivery has not arrived' using errcode='42501';
  end if;
  insert into private.member_medals(owner_id,medal) values(actor,'globe-2026')
    on conflict do nothing;
  return public.my_medal_wall();
end $$;
revoke all on function public.my_christmas_letter_2026(boolean),
  public.seal_christmas_letter_2026(text),public.erase_christmas_letter_2026(),
  public.claim_christmas_delivery_2026() from public,anon,authenticated;
grant execute on function public.my_christmas_letter_2026(boolean),
  public.seal_christmas_letter_2026(text),public.erase_christmas_letter_2026(),
  public.claim_christmas_delivery_2026() to authenticated;

select cron.schedule('econmind-letters-2026-expiry','5 * * * *',$job$
  do $purge$begin
    if now() >= timestamptz '2027-01-02 00:00+08' then
      delete from private.christmas_letters_2026;
      perform cron.unschedule('econmind-letters-2026-expiry');
    end if;
  end $purge$;
$job$);
notify pgrst, 'reload schema';
commit;
$source_20261221210000$, E'\r\n', E'\n');
  if encode(sha256(convert_to(src,'UTF8')),'hex') <> '965dcb37deec00366f80f250ea8f956564d250a88250d254fa1b9b93e8abebe1' then
    raise exception 'Source checksum mismatch for 20261221210000';
  end if;
  execute left(split_part(src,E'\nbegin;\n',2), -length(E'commit;\n'));
  insert into supabase_migrations.schema_migrations(version,name,statements)
    values ('20261221210000','christmas_letters',array[src]);

  -- 20261221211000 · em_pet_link
  src := replace($source_20261221211000$-- EM-Pet only receives the supported charm IDs. No website session is forwarded.
begin;
create table private.em_pet_links (
  challenge text primary key check (challenge ~ '^[0-9a-f]{64}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  confirm_until bigint not null,
  approved_at timestamptz not null default now(),
  activated_at timestamptz,
  expires_at timestamptz not null default (now()+interval '180 days'),
  revoked boolean not null default false
);
create index em_pet_links_owner on private.em_pet_links(owner_id);
alter table private.em_pet_links enable row level security;
revoke all on private.em_pet_links from public,anon,authenticated;

-- Approval is an explicit action by the signed-in website user.
create function public.approve_em_pet(p_challenge text, p_until bigint) returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if not private.pet_active_owner(actor) or p_challenge is null
      or p_challenge !~ '^[0-9a-f]{64}$' or p_until is null
      or p_until <= extract(epoch from now()) or p_until > extract(epoch from now())+660 then
    raise exception 'Connection request unavailable' using errcode='42501';
  end if;
  -- Serialize the small per-account quota, including repeated browser clicks.
  perform 1 from public.profiles where user_id=actor for update;
  if exists(select from private.em_pet_links where challenge=p_challenge and owner_id=actor
      and confirm_until=p_until and not revoked) then return true; end if;
  if (select count(*) from private.em_pet_links where owner_id=actor and not revoked
      and expires_at>now() and (activated_at is not null or confirm_until>extract(epoch from now()))) >= 10 then
    raise exception 'Disconnect an old desktop first' using errcode='54000';
  end if;
  insert into private.em_pet_links(challenge,owner_id,confirm_until)
    values (p_challenge,actor,p_until) on conflict do nothing;
  return found;
end $$;

create function public.my_em_pet_links() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('challenge',challenge,
    'active',activated_at is not null,'approved',approved_at,'expires',expires_at)
    order by approved_at desc),'[]'::jsonb)
  from private.em_pet_links where owner_id=auth.uid() and private.pet_active_owner(auth.uid())
    and not revoked and expires_at>now()
    and (activated_at is not null or confirm_until>extract(epoch from now()))
$$;

create function public.disconnect_em_pet(p_challenge text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  update private.em_pet_links set revoked=true
    where owner_id=auth.uid() and private.pet_active_owner(auth.uid()) and challenge=p_challenge;
  return found;
end $$;

-- The desktop creates a 256-bit key. Only its SHA-256 digest reaches the browser.
-- The expiry is bound into that key. A revoked link cannot be approved again.
create function public.sync_em_pet(p_device_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare link private.em_pet_links;
  stamp bigint;
begin
  if p_device_key is null or p_device_key !~ '^[0-9]{10}[.][0-9a-f]{64}$' then
    return '{"status":"disconnected"}'::jsonb;
  end if;
  stamp:=split_part(p_device_key,'.',1)::bigint;
  select * into link from private.em_pet_links
    where challenge=encode(sha256(convert_to(p_device_key,'UTF8')),'hex') and confirm_until=stamp
    for update;
  if not found and stamp>extract(epoch from now()) then
    return '{"status":"pending"}'::jsonb;
  end if;
  if link.owner_id is null or link.revoked or link.expires_at<=now()
    or (link.activated_at is null and stamp<=extract(epoch from now()))
    or not private.pet_active_owner(link.owner_id) then
    return '{"status":"disconnected"}'::jsonb;
  end if;
  if link.activated_at is null then
    update private.em_pet_links set activated_at=now() where challenge=link.challenge;
  end if;
  return jsonb_build_object('status','connected','charms',coalesce(
    (select jsonb_agg(medal order by earned_at desc,medal) from private.member_medals
       where owner_id=link.owner_id and medal in ('globe-2026')), '[]'::jsonb));
end $$;

create function public.unlink_em_pet(p_device_key text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if p_device_key is null or p_device_key !~ '^[0-9]{10}[.][0-9a-f]{64}$' then return false; end if;
  update private.em_pet_links set revoked=true
    where challenge=encode(sha256(convert_to(p_device_key,'UTF8')),'hex');
  return found;
end $$;

revoke all on function public.approve_em_pet(text,bigint),public.my_em_pet_links(),
 public.disconnect_em_pet(text),public.sync_em_pet(text),public.unlink_em_pet(text)
 from public,anon,authenticated;
grant execute on function public.approve_em_pet(text,bigint),public.my_em_pet_links(),
 public.disconnect_em_pet(text) to authenticated;
grant execute on function public.sync_em_pet(text),public.unlink_em_pet(text) to anon,authenticated;

select cron.schedule('econmind-pet-link-expiry','45 3 * * *',$job$
 delete from private.em_pet_links where expires_at<=now()
  or ((revoked or activated_at is null) and confirm_until<=extract(epoch from now()));
$job$);
notify pgrst, 'reload schema';
commit;
$source_20261221211000$, E'\r\n', E'\n');
  if encode(sha256(convert_to(src,'UTF8')),'hex') <> '5e9f1d8ccfecb5369fc62172467bc4ca7e5970fdecf2583608f3e2af362822fb' then
    raise exception 'Source checksum mismatch for 20261221211000';
  end if;
  execute left(split_part(src,E'\nbegin;\n',2), -length(E'commit;\n'));
  insert into supabase_migrations.schema_migrations(version,name,statements)
    values ('20261221211000','em_pet_link',array[src]);

  -- 20261221212000 · christmas_member_board
  src := replace($source_20261221212000$-- All active, registered members may now use the Christmas board.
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
$source_20261221212000$, E'\r\n', E'\n');
  if encode(sha256(convert_to(src,'UTF8')),'hex') <> 'cf2d96468792c87e5b9eac6ad422c44ad0363b86d7ff4a3a96dc93753cd21f61' then
    raise exception 'Source checksum mismatch for 20261221212000';
  end if;
  execute left(split_part(src,E'\nbegin;\n',2), -length(E'commit;\n'));
  insert into supabase_migrations.schema_migrations(version,name,statements)
    values ('20261221212000','christmas_member_board',array[src]);
end $install_christmas_2026$;

do $verify_christmas_2026$
declare state text;
begin
with expected(version,name,digest) as (values
  ('20261221210000','christmas_letters','965dcb37deec00366f80f250ea8f956564d250a88250d254fa1b9b93e8abebe1'),
  ('20261221211000','em_pet_link','5e9f1d8ccfecb5369fc62172467bc4ca7e5970fdecf2583608f3e2af362822fb'),
  ('20261221212000','christmas_member_board','cf2d96468792c87e5b9eac6ad422c44ad0363b86d7ff4a3a96dc93753cd21f61')
), history as (
  select count(m.version) as recorded,
    count(*) filter (where m.name=e.name and cardinality(m.statements)=1
      and encode(sha256(convert_to(m.statements[1],'UTF8')),'hex')=e.digest) as matched
  from expected e left join supabase_migrations.schema_migrations m using(version)
), prerequisites as (
  select
    exists (select 1 from private.christmas_tv where singleton
      and starts_at=timestamptz '2026-12-19 00:00+08'
      and ends_at=timestamptz '2027-01-02 00:00+08') as calendar_ok,
    exists (select 1 from cron.job where jobname='econmind-christmas-2026-expiry' and active)
      and exists (select 1 from pg_proc where pronamespace='cron'::regnamespace
        and proname='schedule' and pronargs=3) as cleanup_ok,
    not exists (select from unnest(array['auth.uid()','public.my_medal_wall()',
      'public.my_pet_code(text)','public.redeem_pet_code(uuid)','public.get_christmas_modes()',
      'private.christmas_open()','public.has_econmind_beta_access()']) as x(sig)
      where to_regprocedure(sig) is null) as baseline_rpc_ok,
    not exists (
      select from (values
        ('auth.users','id'),('auth.users','is_anonymous'),('auth.users','banned_until'),('auth.users','deleted_at'),
        ('public.profiles','user_id'),('public.profiles','account_status'),
        ('private.member_medals','pet_code'),('private.member_medals','earned_at'),
        ('private.member_medals','owner_id'),('private.member_medals','medal'),
        ('private.christmas_hearts','actor'),('private.christmas_hearts','wish'),
        ('private.christmas_wishes','author'),('private.christmas_wishes','approved'),
        ('private.christmas_wishes','id'),('private.christmas_wishes','created_at'),('private.christmas_wishes','content'),
        ('private.credential_audit_logs','action'),('private.credential_audit_logs','details')
      ) required(rel,col) where not exists (
        select 1 from pg_attribute a where a.attrelid=to_regclass(required.rel)
          and a.attname=required.col and not a.attisdropped)
    ) as baseline_columns_ok,
    (select count(*)=2 from pg_roles where rolname in ('anon','authenticated')) as roles_ok
), api(signature,allow_anon) as (values
  ('public.my_christmas_letter_2026(boolean)',false),
  ('public.seal_christmas_letter_2026(text)',false),
  ('public.erase_christmas_letter_2026()',false),
  ('public.claim_christmas_delivery_2026()',false),
  ('public.approve_em_pet(text,bigint)',false),
  ('public.my_em_pet_links()',false),
  ('public.disconnect_em_pet(text)',false),
  ('public.sync_em_pet(text)',true),
  ('public.unlink_em_pet(text)',true),
  ('public.member_christmas_board_2026(boolean)',false),
  ('public.post_member_christmas_wish_2026(text)',false),
  ('public.heart_member_christmas_wish_2026(uuid)',false),
  ('public.withdraw_member_christmas_wish_2026(uuid)',false),
  ('public.christmas_post_status_2026()',true)
), inventory as (
  select not exists (select 1 from api where to_regprocedure(signature) is not null)
    and to_regclass('private.christmas_letters_2026') is null
    and to_regclass('private.em_pet_links') is null
    and to_regprocedure('private.pet_active_owner(uuid)') is null
    and to_regprocedure('private.christmas_recipient_2026()') is null
    and not exists (select from pg_attribute where attrelid='private.christmas_wishes'::regclass
      and attname='member_board' and not attisdropped)
    and not exists (select from cron.job where jobname in ('econmind-letters-2026-expiry','econmind-pet-link-expiry'))
    as targets_empty
), preflight as (
  select case
    when not (calendar_ok and cleanup_ok and baseline_rpc_ok and baseline_columns_ok and roles_ok)
      then 'STOP_BASELINE'
    when recorded=0 and targets_empty then 'READY'
    when recorded=3 and matched=3 then 'ALREADY_INSTALLED'
    else 'STOP_CONFLICT' end as result, p.*,h.*,i.*
  from prerequisites p cross join history h cross join inventory i
), audit as (
  select
    (select result='ALREADY_INSTALLED' from preflight) as baseline_and_ledger_ok,
    (select count(*)=14 and bool_and(coalesce(
      p.prosecdef and 'search_path=""'=any(p.proconfig)
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and has_function_privilege('anon',p.oid,'EXECUTE')=api.allow_anon,false))
      from api left join pg_proc p on p.oid=to_regprocedure(api.signature)) as rpc_access_ok,
    (select count(*)=2 and bool_and(c.relrowsecurity
       and not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
       and not has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'))
     from pg_class c where c.relnamespace='private'::regnamespace
       and c.relname in ('christmas_letters_2026','em_pet_links')) as private_tables_ok,
    exists (select from pg_attribute a join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
       where a.attrelid='private.christmas_wishes'::regclass and a.attname='member_board'
       and a.atttypid='boolean'::regtype and a.attnotnull and not a.attisdropped
       and pg_get_expr(d.adbin,d.adrelid)='false') as board_opt_in_ok,
    (select count(*)=3 and count(distinct jobname)=3 and bool_and(active)
     from cron.job where jobname in ('econmind-christmas-2026-expiry',
       'econmind-letters-2026-expiry','econmind-pet-link-expiry')) as cleanup_jobs_ok,
    coalesce(public.christmas_post_status_2026() =
      (public.get_christmas_modes() || '{"post2026":true}'::jsonb),false) as readiness_ok
), verified as (
  select case when baseline_and_ledger_ok and rpc_access_ok and private_tables_ok
    and board_opt_in_ok and cleanup_jobs_ok and readiness_ok then 'PASS' else 'STOP' end as result, a.*
  from audit a
)
  select result into strict state from verified;
  if state is distinct from 'PASS' then raise exception 'Christmas post-install validation failed'; end if;
end $verify_christmas_2026$;
commit;
select 'COMMITTED' as result, 'Run 03-verify.sql' as next_step;
