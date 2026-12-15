import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createActivityArchiveMediaGate } from './gate.mjs';

const MEMBER='00000000-0000-4000-8000-000000000001';
const OWNER='00000000-0000-4000-8000-000000000002';
const RECORD='00000000-0000-4000-8000-000000000003';
const FILE='00000000-0000-4000-8000-000000000004';
const DIFFERENT='00000000-0000-4000-8000-000000000005';
const site='https://preview.invalid', server='https://database.invalid';
const endpoint=server+'/functions/v1/archive-beta-media/'+FILE;
const jwt='Bearer fake.jwt.fixture';
const serviceRoleKey='fixture-Service-only';
const publicKey='fixture-public-key';
const config={enabled:true,supabaseUrl:server,publicKey,serviceRoleKey,allowedOrigin:site};
const file={object_name:[OWNER,RECORD,FILE].join('/'),display_name:"活动'样本.mp4",mime_type:'video/mp4',byte_size:10};
function browser(opts={}){
  const {method='GET',path=endpoint,origin=site,token=jwt,extra={}}=opts;
  const headers={...extra,...(origin?{origin}:{}),...(token?{authorization:token}:{})};
  return new Request(path,{method,headers});
}
function fixture(){
  let authorized=true, available=true, account={id:MEMBER,is_anonymous:false}, media={...file}, storageResult=null;
  const calls=[];
  const gate=createActivityArchiveMediaGate(config, async (url,opts)=>{
    const parsed=new URL(url);
    const h=new Headers(opts.headers);
    assert.equal(parsed.origin,server);
    assert.equal(opts.redirect,'error');
    assert.equal(opts.cache,'no-store');
    const body=opts.body ? JSON.parse(opts.body) : null;
    calls.push({path:parsed.pathname,auth:h.get('authorization'),key:h.get('apikey'),range:h.get('range'),body,method:opts.method});
    if(parsed.pathname==='/auth/v1/user'){
      return account ? Response.json(account) : new Response(null,{status:401});
    }
    if(parsed.pathname==='/rest/v1/rpc/activity_archive_beta_authorize_file'){
      assert.deepEqual(body,{p_file:FILE});
      return Response.json(authorized);
    }
    if(parsed.pathname==='/rest/v1/rpc/activity_archive_beta_resolve_file'){
      assert.deepEqual(body,{p_file:FILE,p_verified_viewer:MEMBER});
      return Response.json(available?[media]:[]);
    }
    assert.equal(parsed.pathname,'/storage/v1/object/authenticated/activity-archive-beta/'+file.object_name);
    if(storageResult) return storageResult;
    const range=h.get('range');
    let start=0,end=9;
    if(range) [,start,end]=range.match(/^bytes=(\d+)-(\d+)$/).map(Number);
    return new Response(opts.method==='HEAD'?null:'abcdefghij'.slice(start,end+1),{
      status:range?206:200,
      headers:{
        'content-length':String(end-start+1),
        ...(range?{'content-range':`bytes ${start}-${end}/10`}:{}),
        'content-type':'text/html',
        'set-cookie':'upstream-must-not-leak=1',
      },
    });
  });
  return {gate,calls,
    authorize(v){authorized=v;}, resolve(v){available=v;}, actor(v){account=v;}, meta(v){media=v;}, storage(v){storageResult=v;},
  };
}
function noLeak(res){
  assert.match(res.headers.get('cache-control'), /private, no-store/);
  assert.equal(res.headers.get('location'),null);
  assert.equal(res.headers.get('set-cookie'),null);
  assert.equal(res.headers.get('x-content-type-options'),'nosniff');
}
test('configuration and malformed calls fail closed without upstream network',async()=>{
  const fail=()=>{ throw Error('must not call upstream'); };
  for(const opts of [{enabled:false},{enabled:1},{allowedOrigin:'https://other.example/path'},{serviceRoleKey:publicKey},{supabaseUrl:'http://database.invalid'}]){
    const gate=createActivityArchiveMediaGate({...config,...opts},fail);
    const r=await gate(browser());
    assert.equal(r.status,404); noLeak(r);
  }
  const gate=createActivityArchiveMediaGate(config,fail);
  for(const opts of [{origin:'https://bad.invalid'},{path:endpoint+'?token=ignored'},{path:endpoint+'/extra'},{path:endpoint.slice(0,-36)+'not-a-uuid'}]){
    assert.equal((await gate(browser(opts))).status,404);
  }
  assert.equal((await gate(browser({token:''}))).status,401);
  assert.equal((await gate(browser({token:'Bearer garbage'}))).status,401);
  assert.equal((await gate(browser({method:'POST'}))).status,405);
  const preflight=await gate(browser({method:'OPTIONS',token:'',extra:{'access-control-request-method':'GET','access-control-request-headers':'authorization,range'}}));
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-origin'),site);
  assert.equal(preflight.headers.get('access-control-allow-headers'),'Authorization, Range');
});

test('fetches Auth and live SQL permissions for each GET/HEAD/Range, isolates keys, streams without public URL',async()=>{
  const fx=fixture();
  const whole=await fx.gate(browser());
  assert.equal(whole.status,200); assert.equal(await whole.text(),'abcdefghij');
  assert.equal(whole.headers.get('content-type'),'video/mp4');
  assert.match(whole.headers.get('content-disposition'), /^inline; filename="attachment"; filename\*=UTF-8''/);
  assert.equal(whole.headers.get('access-control-allow-origin'),site); noLeak(whole);
  assert.deepEqual(fx.calls.map(x=>x.key),[publicKey,publicKey,serviceRoleKey,serviceRoleKey]);
  assert.deepEqual(fx.calls.map(x=>x.auth),[jwt,jwt,'Bearer '+serviceRoleKey,'Bearer '+serviceRoleKey]);
  fx.calls.length=0;
  let part=await fx.gate(browser({extra:{range:'bytes=2-4'}}));
  assert.equal(part.status,206); assert.equal(await part.text(),'cde');
  assert.equal(part.headers.get('content-range'),'bytes 2-4/10'); noLeak(part);
  assert.equal(fx.calls.length,4); assert.equal(fx.calls.at(-1).range,'bytes=2-4');
  fx.calls.length=0;
  part=await fx.gate(browser({method:'HEAD',extra:{range:'bytes=-3'}}));
  assert.equal(part.status,206); assert.equal(part.body,null);
  assert.equal(part.headers.get('content-range'),'bytes 7-9/10');
  assert.equal(part.headers.get('content-length'),'3');
  assert.equal(fx.calls.length,4); assert.equal(fx.calls.at(-1).method,'HEAD');
  fx.calls.length=0;
  fx.authorize(false);
  const withdrawn=await fx.gate(browser({extra:{range:'bytes=5-'}}));
  assert.equal(withdrawn.status,404); noLeak(withdrawn);
  assert.equal(fx.calls.length,2,'did not call service-role endpoints after withdrawal');
  fx.calls.length=0;
  fx.authorize(true);fx.resolve(false);
  assert.equal((await fx.gate(browser())).status,404);
  assert.equal(fx.calls.length,3,'revocation between checks never fetched bytes');
});

test('refuses absent/unverified actors, another file locator, multiple ranges, or incorrect Storage response',async()=>{
  const fx=fixture();
  fx.actor(null);
  assert.equal((await fx.gate(browser())).status,401);
  fx.actor({id:MEMBER,is_anonymous:true});
  assert.equal((await fx.gate(browser())).status,403);
  fx.actor({id:MEMBER,is_anonymous:false});
  fx.meta({...file,object_name:[OWNER,RECORD,DIFFERENT].join('/')});
  assert.equal((await fx.gate(browser())).status,404);
  fx.meta({...file,mime_type:'image/svg+xml'});
  assert.equal((await fx.gate(browser())).status,404);
  fx.meta({...file,mime_type:'application/pdf'});
  const pdf=await fx.gate(browser());
  assert.equal(pdf.headers.get('content-type'),'application/octet-stream');
  assert.match(pdf.headers.get('content-disposition'),/^attachment/);
  await pdf.body.cancel();
  for(const range of ['bytes=2-3,5-6','bytes=12-','bytes=-0','bytes=8-3']){
    fx.calls.length=0;
    const r=await fx.gate(browser({extra:{range}}));
    assert.equal(r.status,416); assert.equal(r.headers.get('content-range'),'bytes */10');
    assert.equal(fx.calls.length,3,'all errors are gated and no invalid range reaches Storage');
  }
  fx.storage(new Response('xxx',{status:206,headers:{'content-length':'3','content-range':'bytes 0-2/10'}}));
  assert.equal((await fx.gate(browser({extra:{range:'bytes=2-4'}}))).status,503);
  fx.storage(new Response(null,{status:302,headers:{location:'https://other.invalid/private'}}));
  const r=await fx.gate(browser());
  assert.equal(r.status,503); noLeak(r);
  assert.equal(await r.text(),'');
});
