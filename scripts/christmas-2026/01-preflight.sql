-- EconMind Christmas 2026 · Supabase SQL Editor · Run each file in full on the intended project.
-- 使用项目数据库管理角色执行。报错或显示 STOP 时立刻停止，保留错误信息，不手改账本、不删除已有对象。
-- 本批次仅含 20261221210000、20261221211000、20261221212000，依赖已有圣诞日历、勋章、兑换码和 pg_cron。
-- 01 / 03 · 只读预检。不读取任何用户愿望正文。
-- READY → 执行 02。ALREADY_INSTALLED → 跳过 02 直接执行 03。其他结果或报错 → 停止。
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
select * from preflight;
