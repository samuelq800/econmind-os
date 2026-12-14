// Run against a newly created PGlite database. No network, credentials or seed data.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { once } from 'node:events';
import { createBetaServer } from '../../infra/beta/server.mjs';
import { archiveSyntheticFiles } from '../../infra/beta/archive-synthetic-files.mjs';
import { createActivityArchiveMediaGate } from './activity_archive_beta_media/gate.mjs';

import { createActivityArchiveMemberClient } from './activity_archive_beta_client.mjs';

const require = createRequire(import.meta.url);
const source = process.env.ARCHIVE_PGLITE_PACKAGE;
const { PGlite } = source
  ? await import(pathToFileURL(createRequire(pathToFileURL(source + '/package.json')).resolve(source)).href)
  : require('@electric-sql/pglite');
const migration = await readFile(new URL('./activity_archive_beta.sql', import.meta.url), 'utf8');

const mock = `
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema storage;
create table auth.users(id uuid primary key, is_anonymous boolean);
create table public.schools(id uuid primary key, status text not null);
create table public.profiles(user_id uuid primary key, account_status text, platform_role text, school_id uuid);
create table public.mock_superme(user_id uuid primary key);
create function public.is_superme_platform_admin(p_user_id uuid) returns boolean
language sql stable as $$select exists (select 1 from public.mock_superme where user_id=p_user_id)$$;
create table public.teams(id uuid primary key, school_id uuid);
create table public.team_members(user_id uuid primary key, team_id uuid);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table storage.buckets (
 id text primary key,name text not null,public boolean not null,file_size_limit bigint,allowed_mime_types text[]
);
create table storage.objects (
 id uuid primary key default gen_random_uuid(),
 bucket_id text not null,name text not null,metadata jsonb,unique(bucket_id,name)
);
alter table storage.objects enable row level security;
grant usage on schema storage, auth to anon, authenticated, service_role;
grant select,insert,update,delete on storage.objects to anon, authenticated, service_role;
-- Verify a future broad permissive policy cannot defeat the Archive boundary.
create policy unrelated_policy_test on storage.objects for all to public using(true) with check(true);
`;
const mk = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');

test('Archive proposal denies by default, uses exactly two designated active SuperMe testers, isolates ownership and withdraws new file reads', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(mock);
  const approved = mk(20), pending = mk(21), team = mk(30), pendingTeam = mk(31);
  const A = mk(1), B = mk(2), NS = mk(3), suspended = mk(4), anonymous = mk(5), leader = mk(6), pendingMember = mk(7);
  await db.query("insert into schools values ($1,'approved'),($2,'pending')", [approved,pending]);
  await db.query('insert into teams values ($1,$2),($3,$4)', [team,approved,pendingTeam,pending]);
  for (const id of [A,B,NS,suspended,anonymous,leader,pendingMember]) {
    await db.query('insert into auth.users values ($1,$2)',[id,id===anonymous]);
    await db.query('insert into profiles values ($1,$2,$3,$4)',[id,id===suspended?'suspended':'active',id===leader?'school_leader':'user',approved]);
    if (![NS,leader].includes(id)) await db.query('insert into team_members values ($1,$2)',[id,id===pendingMember?pendingTeam:team]);
  }
  await db.exec(migration);
  async function role(id = '', as = 'authenticated') {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    if (as) await db.exec('set role ' + as);
  }
  const deny = (promise, code='42501') => assert.rejects(promise, error => error.code===code, 'expected SQLSTATE '+code);
  const records = () => db.query('select id,owner_id,visibility from activity_archive_beta_records order by id');
  const meta = () => db.query('select id,display_name,state from activity_archive_beta_files order by id');
  const view = async id => (await db.query('select activity_archive_beta_authorize_file($1) as allowed',[id])).rows[0].allowed;
  const resolve = (id, viewer) => db.query('select * from activity_archive_beta_resolve_file($1,$2)',[id,viewer]);
  const byId = id => db.query('select * from activity_archive_beta_records where id=$1',[id]);
  const setVisibility = (r,version,v,consent = false, title='Test') =>
    db.query('select * from activity_archive_beta_save($1,$2,$3,null,null,null,0,$4,$5)',[r,version,title,v,consent]);
  const reserve = (r,version,name='fixture.mp4') => db.query(
    "select * from activity_archive_beta_reserve_file($1,$2,$3,'video/mp4',10)",[r,version,name],
  );

  await role(A);
  await deny(db.query('select activity_archive_beta_create()'));
  assert.equal((await records()).rows.length,0);
  await role('',null);
  assert.equal((await db.query("select public from storage.buckets where id='activity-archive-beta'")).rows[0].public,false);
  await db.query('insert into public.mock_superme values ($1),($2),($3)', [A,B,leader]);
  await db.query('insert into private.activity_archive_beta_testers values (1,$1),(2,$2)', [A,B]);
  await deny(db.query('insert into private.activity_archive_beta_testers values (3,$1)',[leader]),'23514');
  await db.exec('update private.activity_archive_beta_control set enabled=true');
  for (const id of [NS,suspended,anonymous,pendingMember,leader]) {
    await role(id);
    await deny(db.query('select activity_archive_beta_create()'));
    assert.equal((await records()).rows.length,0);
  }
  await role('', 'anon');
  await deny(db.query('select activity_archive_beta_create()'));
  await deny(db.query("insert into storage.objects(bucket_id,name) values ('activity-archive-beta','forbidden')"));

  await role(A);
  const r = (await db.query('select * from activity_archive_beta_create()')).rows[0];
  assert.equal(r.owner_id,A); assert.equal(r.visibility,'draft');
  await deny(db.query("update activity_archive_beta_records set visibility='league'"));
  await deny(reserve(r.id,0,'bad/name.mp4'),'22023');
  const f = (await reserve(r.id,0)).rows[0];
  assert.equal(f.record_version,1);
  await deny(db.query('select object_name from activity_archive_beta_files'));
  assert.equal((await meta()).rows.length,1);
  await deny(setVisibility(r.id,0,'league',true),'40001');
  await deny(setVisibility(r.id,1,'league',true),'22023');
  assert.equal(await view(f.file_id),false);

  const put = (locator, bytes=10) => db.query(
    "insert into storage.objects(bucket_id,name,metadata) values ('activity-archive-beta',$1,$2)",
    [locator,{size:bytes,mimetype:'video/mp4'}],
  );
  await role(B);
  assert.equal((await records()).rows.length,0); assert.equal((await meta()).rows.length,0);
  await deny(put(f.upload_object_name)); await deny(setVisibility(r.id,1,'league',true));
  await deny(db.query('select activity_archive_beta_withdraw($1)',[r.id]));
  await role(A);
  await deny(put(r.owner_id+'/wrong'));
  await put(f.upload_object_name, 9);
  assert.equal((await db.query("select * from storage.objects where bucket_id='activity-archive-beta'")).rows.length,0);
  await deny(db.query('select activity_archive_beta_verify_file($1,true)',[f.file_id]));
  await role('','service_role');
  await deny(db.query('select activity_archive_beta_verify_file($1,true)',[f.file_id]),'22023');
  await db.query("update storage.objects set metadata='{ \"size\":10,\"mimetype\":\"video/mp4\" }'::jsonb where name=$1",[f.upload_object_name]);
  await db.query('select activity_archive_beta_verify_file($1,true)',[f.file_id]);

  await role(A);
  assert.equal(await view(f.file_id),true);
  await deny(setVisibility(r.id,2,'league',false),'22023');
  const s = (await setVisibility(r.id,2,'league',true,'')).rows[0];
  assert.equal(s.visibility,'league'); assert.ok(s.shared_at); assert.equal(s.participant_count,0);
  await deny(reserve(r.id,3),'22023');
  await role(leader);
  assert.equal((await records()).rows.length,0);
  assert.equal((await meta()).rows.length,0);
  assert.equal(await view(f.file_id),false);
  await deny(put(f.upload_object_name));
  await deny(reserve(r.id,3));
  await role('','service_role');
  assert.equal((await resolve(f.file_id,leader)).rows.length,0);
  await role(B);
  assert.equal((await records()).rows.length,1); assert.equal((await meta()).rows.length,1);
  assert.equal(await view(f.file_id),true);
  await deny(resolve(f.file_id,B));
  await role('','service_role');
  assert.equal((await resolve(f.file_id,B)).rows[0].object_name,f.upload_object_name);
  await role(B);
  assert.equal((await db.query('select * from storage.objects')).rows.length,0);
  assert.equal((await db.query("update storage.objects set metadata='{}'")).affectedRows,0);
  assert.equal((await db.query('delete from storage.objects')).affectedRows,0);
  let storageReads=0;
  const combined = createActivityArchiveMediaGate({
    enabled:true,supabaseUrl:'https://isolated.invalid',allowedOrigin:'https://preview.invalid',
    publicKey:'fixture-public',serviceRoleKey:'fixture-server',
  }, async (url, options) => {
    const path=new URL(url).pathname;
    const headers=new Headers(options.headers);
    if(path==='/auth/v1/user') return Response.json({id:B,is_anonymous:false});
    if (path.endsWith('/activity_archive_beta_authorize_file')) {
      assert.equal(headers.get('authorization'),'Bearer mock.member.jwt');
      await role(B);
      return Response.json(await view(JSON.parse(options.body).p_file));
    }
    if (path.endsWith('/activity_archive_beta_resolve_file')) {
      assert.equal(headers.get('authorization'),'Bearer fixture-server');
      const {p_file,p_verified_viewer}=JSON.parse(options.body);
      assert.equal(p_verified_viewer,B);
      await role('','service_role');
      return Response.json((await resolve(p_file,p_verified_viewer)).rows);
    }
    assert.equal(path, '/storage/v1/object/authenticated/activity-archive-beta/'+f.upload_object_name);
    assert.equal(headers.get('range'),'bytes=1-2');
    storageReads++;
    return new Response('bc',{status:206,headers:{'content-length':'2','content-range':'bytes 1-2/10'}});
  });
  const mediaRequest = () => combined(new Request('https://isolated.invalid/archive-beta-media/'+f.file_id,{
    headers:{authorization:'Bearer mock.member.jwt',range:'bytes=1-2'},
  }));
  const playback=await mediaRequest();
  assert.equal(playback.status,206); assert.equal(await playback.text(),'bc');
  assert.equal(storageReads,1);
  await role(B);
  await deny(setVisibility(r.id,3,'private'));
  await role(A);
  await db.query('select activity_archive_beta_withdraw($1)',[r.id]);
  assert.equal((await byId(r.id)).rows[0].visibility,'private');
  assert.equal(await view(f.file_id),true);
  await role(B);
  assert.equal((await records()).rows.length,0); assert.equal((await meta()).rows.length,0);
  assert.equal(await view(f.file_id),false);
  await role('','service_role');
  assert.equal((await resolve(f.file_id,B)).rows.length,0);
  assert.equal((await mediaRequest()).status,404);
  assert.equal(storageReads,1,'withdrawal prevented any new Storage range read');

  await role(A);
  await setVisibility(r.id,4,'league',true);
  await role('',null);
  await db.query("update profiles set account_status='suspended' where user_id=$1",[A]);
  await role(B);
  assert.equal((await records()).rows.length,0); assert.equal(await view(f.file_id),false);
  await role('',null);
  await db.query("update profiles set account_status='active' where user_id=$1",[A]);
  await db.exec('update private.activity_archive_beta_control set enabled=false');
  await role(A);
  assert.equal((await records()).rows.length,0); assert.equal(await view(f.file_id),false);
  await deny(db.query('select activity_archive_beta_create()'));
});

test('browser client uploads as a member, reads fixture bytes after verification and loses access on withdrawal', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(mock);
  const a = mk(100), b = mk(101), school = mk(102), team = mk(103);
  await db.query("insert into schools values ($1,'approved')",[school]);
  await db.query('insert into teams values ($1,$2)',[team,school]);
  for (const id of [a,b]) {
    await db.query('insert into auth.users values ($1,false)',[id]);
    await db.query("insert into profiles values ($1,'active','user',$2)",[id,school]);
    await db.query('insert into team_members values ($1,$2)',[id,team]);
  }
  await db.exec(migration);
  await db.query('insert into public.mock_superme values ($1),($2)',[a,b]);
  await db.query('insert into private.activity_archive_beta_testers values (1,$1),(2,$2)',[a,b]);
  await db.exec('update private.activity_archive_beta_control set enabled=true');
  async function role(id, as = 'authenticated') {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    await db.exec('set role ' + as);
  }
  const origin = 'https://fixture.invalid', bucket = 'activity-archive-beta';
  const jwt = id => id === a ? 'fixture.owner.jwt' : 'fixture.viewer.jwt';
  const blobs = new Map();
  let storageReads = 0;
  const gate = createActivityArchiveMediaGate({
    enabled:true,supabaseUrl:origin,allowedOrigin:'https://local-preview.invalid',
    publicKey:'fixture-public',serviceRoleKey:'fixture-server',
  }, async (url, init) => {
    const path = new URL(url).pathname;
    const bearer = new Headers(init.headers).get('authorization');
    if (path === '/auth/v1/user') return Response.json({id:bearer === 'Bearer '+jwt(a)?a:b,is_anonymous:false});
    const json = init.body ? JSON.parse(init.body) : null;
    if (path.endsWith('/activity_archive_beta_authorize_file')) {
      await role(bearer === 'Bearer '+jwt(a)?a:b);
      return Response.json((await db.query('select activity_archive_beta_authorize_file($1) as allowed',
        [json.p_file])).rows[0].allowed);
    }
    assert.equal(bearer,'Bearer fixture-server');
    await role('','service_role');
    if (path.endsWith('/activity_archive_beta_resolve_file')) return Response.json(
      (await db.query('select * from activity_archive_beta_resolve_file($1,$2)',
        [json.p_file,json.p_verified_viewer])).rows);
    storageReads++;
    const bytes = blobs.get(path.split('/'+bucket+'/')[1]);
    assert.ok(bytes);
    return new Response(bytes,{headers:{'content-length':String(bytes.byteLength)}});
  });
  let queue = Promise.resolve();
  function upstream(url, init) {
    const run = queue.then(() => upstreamUnlocked(url, init));
    queue = run.catch(() => {});
    return run;
  }
  async function upstreamUnlocked(url, init) {
      const req = new Request(url,init);
      const path = new URL(url).pathname;
      const authorization = req.headers.get('authorization');
      const id = [a,b].find(i => authorization === 'Bearer '+jwt(i));
      if (!id) return new Response(null,{status:401});
      if (path === '/auth/v1/user') return Response.json({id});
      if (path === '/rest/v1/rpc/is_credential_source_observer') return Response.json(true);
      assert.equal(req.headers.get('apikey'),'fixture-public');
      assert.equal(req.redirect,'error');
      if (path.startsWith('/functions/')) return gate(req);
      await role(id);
      try {
        if (path.startsWith('/storage/')) {
          assert.equal(req.headers.get('x-upsert'),'false');
          const form = await req.formData();
          const file = form.get('');
          const object = path.split('/'+bucket+'/')[1];
          assert.equal(form.get('cacheControl'),'0');
          await db.query('insert into storage.objects(bucket_id,name,metadata) values ($1,$2,$3)',
            [bucket,object,{size:file.size,mimetype:file.type}]);
          blobs.set(object,await file.arrayBuffer());
          return Response.json({Key:bucket+'/'+object});
        }
        if (path === '/rest/v1/activity_archive_beta_records') {
          const select = new URL(req.url).searchParams.get('select');
          assert.equal(select,'id,owner_id,title,activity_date,school_name,city,notes,participant_count,version,visibility');
          return Response.json((await db.query('select '+select+' from activity_archive_beta_records')).rows);
        }
        if (path === '/rest/v1/activity_archive_beta_files') {
          return Response.json((await db.query('select id,record_id,display_name,state from activity_archive_beta_files')).rows);
        }
        const j = await req.json();
        const calls = {
          create:[],
          save:['p_id','p_version','p_title','p_activity_date','p_city','p_notes','p_count','p_visibility','p_authorized_share','p_school_name'],
          withdraw:['p_id'],
          reserve_file:['p_id','p_version','p_name','p_type','p_size'],
        };
        const name = path.split('/activity_archive_beta_')[1];
        const args = calls[name].map(key => j[key]);
        const {rows} = await db.query('select * from activity_archive_beta_'+name+'('+
          args.map((_,i) => '$'+(i+1)).join(',')+')',args);
        return Response.json(name === 'reserve_file' ? rows : rows[0]);
      } catch (e) {
        if (e.code==='42501') return new Response(null,{status:403});
        throw e;
      }
  }
  function client(id, enabled = true) {
    return createActivityArchiveMemberClient({
      enabled, supabaseUrl:origin,publicKey:'fixture-public',getAccessToken:async () => jwt(id),
    }, upstream);
  }
  await assert.rejects(client(a,false).createDraft(),/disabled/);
  const owner=client(a), viewer=client(b);
  const draft=await owner.createDraft();
  const file=new File(['fixture data'],'fixture.mp4',{type:'video/mp4'});
  await assert.rejects(viewer.upload({id:draft.id,version:draft.version,file}),e=>e.status===403);
  const upload=await owner.upload({id:draft.id,version:draft.version,file});
  assert.equal(upload.state,'pending_verification');
  assert.equal(blobs.size,1);
  await assert.rejects(owner.read(upload.fileId),e=>e.status===404);
  await role('','service_role');
  await db.query('select activity_archive_beta_verify_file($1,true)',[upload.fileId]); // Fixture attestation only.
  assert.equal(await (await owner.read(upload.fileId)).text(),'fixture data');
  await assert.rejects(viewer.read(upload.fileId),e=>e.status===404);
  await owner.save({id:draft.id,version:upload.recordVersion+1,title:'Fixture',visibility:'league',authorizedShare:true});
  assert.equal(await (await viewer.read(upload.fileId)).text(),'fixture data');
  await owner.withdraw(draft.id);
  await assert.rejects(viewer.read(upload.fileId),e=>e.status===404);
  assert.equal(storageReads,2,'no Storage read for rejected views');
  if (!process.env.ARCHIVE_CHROMIUM) return t.diagnostic("Set ARCHIVE_CHROMIUM to run the protected browser acceptance.");
  const { chromium } = require('playwright');
  // Real loopback web server, no live Auth, Storage, scanner or student records.
  const portPicker = await import('node:net').then(({createServer})=>createServer().listen(0,"127.0.0.1"));
  await once(portPicker,"listening");
  const port = portPicker.address().port;
  await new Promise(resolve=>portPicker.close(resolve));
  const base = "http://localhost:"+port;
  const listener = createBetaServer({enabled:true,siteOrigin:base,
    supabaseOrigin:origin,supabaseKey:"fixture-public",archive:{allowed:new Set([a,b])},fetcher:upstream});
  listener.listen(port,"127.0.0.1");
  await once(listener,"listening");
  t.after(()=>listener.close());
  const browser = await chromium.launch({executablePath:process.env.ARCHIVE_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
  t.after(()=>browser.close());
  assert.equal((await fetch(base+"/beta/archive")).status,404);
  assert.equal((await fetch(base+"/beta/archive/client.js")).status,404);
  assert.equal((await fetch(base+"/beta/session",{method:"POST",headers:{Origin:base,Authorization:"Bearer fixture.ordinary.jwt"}})).status,404);
  async function pageWithSession(id, viewport) {
    const result=await fetch(base+"/beta/session",{method:"POST",headers:{Origin:base,Authorization:"Bearer "+jwt(id)}});
    assert.equal(result.status,204);
    const value=result.headers.get("set-cookie").split(";")[0].split("=")[1];
    const context=await browser.newContext({viewport,acceptDownloads:true});
    await context.addCookies([{name:"__Secure-econmind-beta",value,domain:"localhost",path:"/beta",httpOnly:true,secure:true,sameSite:"Strict"}]);
    const page=await context.newPage();
    await page.goto(base+"/beta");
    await page.getByRole("link",{name:"Activity Archive"}).click();
    await page.getByText("档案已加载。",{exact:true}).waitFor();
    return page;
  }
  const desk = await pageWithSession(a,{width:1280,height:850});
  const phone = await pageWithSession(b,{width:390,height:844});
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await desk.getByLabel("活动名称").fill("Synthetic browser activity");
  await desk.getByLabel("活动日期").fill("2026-12-04");
  await desk.getByLabel("学校").fill("Synthetic School");
  await desk.getByLabel("地点 / 城市").fill("Demo City");
  await desk.getByLabel("参与人数").fill("11");
  await desk.getByLabel("说明").fill("Synthetic outline");
  const fixtures = archiveSyntheticFiles();
  await desk.locator("input[type=file]").setInputFiles(fixtures);
  await desk.getByRole("button",{name:"私有保存"}).click();
  await desk.getByText("已私有保存。附件待核验。",{exact:true}).waitFor();
  assert.equal(await desk.getByText("待核验",{exact:true}).count(),3);
  const record = (await db.query("select id,activity_date::text,school_name,city,notes,participant_count from activity_archive_beta_records where title='Synthetic browser activity'")).rows[0];
  assert.equal(record.city,"Demo City");
  assert.equal(record.school_name,"Synthetic School");
  assert.equal(record.participant_count,11);
  assert.equal(record.activity_date,"2026-12-04");
  assert.equal(record.notes,"Synthetic outline");
  const attachments=(await db.query(
    "select id,display_name from activity_archive_beta_files where record_id=$1",[record.id])).rows;
  assert.equal(attachments.length,3);
  const media = id => base+"/beta/archive/files/"+id;
  for (const attachment of attachments) {
    assert.equal((await desk.request.get(media(attachment.id))).status(),404);
    assert.equal((await phone.request.get(media(attachment.id))).status(),404);
  }
  assert.equal(await phone.getByText("Synthetic browser activity",{exact:true}).count(),0);
  await role('','service_role');
  for (const attachment of attachments) {
    await db.query('select activity_archive_beta_verify_file($1,true)',[attachment.id]); // Test-only fake attestation.
  }
  await desk.getByRole("button",{name:"刷新档案"}).click();
  const recordCard=desk.locator("article").filter({hasText:"Synthetic browser activity"});
  await recordCard.getByRole("link",{name:"下载已核验附件"}).first().waitFor();
  assert.equal(await recordCard.getByRole("link",{name:"下载已核验附件"}).count(),3);
  for (const attachment of attachments) {
    const read = await desk.request.get(media(attachment.id));
    assert.equal(read.status(),200);
    assert.deepEqual(await read.body(),fixtures.find(f=>f.name===attachment.display_name).buffer);
    assert.equal((await phone.request.get(media(attachment.id))).status(),404);
  }
  await recordCard.getByRole("checkbox").check();
  await recordCard.getByRole("button",{name:"分享",exact:true}).click();
  await desk.getByText("已分享。",{exact:true}).waitFor();
  await phone.getByRole("button",{name:"刷新档案"}).click();
  await phone.getByText("Synthetic browser activity",{exact:true}).waitFor();
  await phone.getByText(/Synthetic School.*Demo City/).waitFor();
  for (const attachment of attachments) {
    const read=await phone.request.get(media(attachment.id));
    assert.equal(read.status(),200);
    assert.deepEqual(await read.body(),fixtures.find(f=>f.name===attachment.display_name).buffer);
  }
  await recordCard.getByRole("button",{name:"撤回为私有"}).click();
  await desk.getByText("已撤回。",{exact:true}).waitFor();
  for (const attachment of attachments)
    assert.equal((await phone.request.get(media(attachment.id))).status(),404);
  await phone.getByRole("button",{name:"刷新档案"}).click();
  await phone.getByText("暂无可见活动。",{exact:true}).waitFor();

});
