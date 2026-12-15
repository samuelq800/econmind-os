import * as assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { archiveSyntheticFiles } from './archive-synthetic-files.mjs';
import { verifySyntheticAttachment } from './verify-synthetic-attachment.mjs';

const id = '00000000-0000-4000-8000-000000000001';
const parent = '00000000-0000-4000-8000-000000000002';
const ref = 'fixtureonly000000000';
const fixture = archiveSyntheticFiles()[0];
const input = {enabled:true,ref,confirmedRef:ref,key:'synthetic-test-secret',id};

function transport({bytes=fixture.buffer,name=fixture.name}={}) {
  const calls = [];
  const fetcher = async (url, init) => {
    assert.equal(new URL(url).origin,'https://'+ref+'.supabase.co');
    assert.equal(init.redirect,'error');
    const path = new URL(url).pathname;
    calls.push(path);
    if (path.endsWith('_resolve_pending_synthetic')) {
      assert.deepEqual(JSON.parse(init.body),{p_file:id});
      return Response.json([{object_name:parent+'/'+parent+'/'+id,
        display_name:name,mime_type:fixture.mimeType,byte_size:fixture.buffer.length}]);
    }
    if (path.startsWith('/storage/v1/object/authenticated/activity-archive-beta/')) {
      assert.ok(path.endsWith('/'+id));
      return new Response(bytes);
    }
    assert.ok(path.endsWith('_verify_file'));
    assert.deepEqual(JSON.parse(init.body),{p_file:id,p_clean:true});
    return new Response(null,{status:204});
  };
  return {fetcher,calls};
}
test('synthetic verifier performs no requests when disabled or pointed at production', async () => {
  const {fetcher,calls} = transport();
  await assert.rejects(verifySyntheticAttachment({...input,enabled:false},fetcher));
  const prod = 'vimksjrhaxdpnkvgsavz';
  await assert.rejects(verifySyntheticAttachment({...input,ref:prod,confirmedRef:prod},fetcher));
  await assert.rejects(verifySyntheticAttachment({...input,confirmedRef:'other'},fetcher));
  assert.equal(calls.length,0);
});
test('only exact generated attachment bytes are attested', async () => {
  const snapshot = await (async () => {
    const {fetcher,calls} = transport();
    const receipt = await verifySyntheticAttachment(input,fetcher);
    assert.equal(calls.length,3);
    return receipt;
  })();
  assert.deepEqual(snapshot,{id,bytes:fixture.buffer.length,
    sha256:createHash('sha256').update(fixture.buffer).digest('hex')});
  const altered=Buffer.from(fixture.buffer);
  altered[0]^=0xff;
  for(const spec of [{bytes:altered},{bytes:Buffer.concat([altered,altered])},{name:'not-a-fixture.png'}]){
    const {fetcher,calls} = transport(spec);
    await assert.rejects(verifySyntheticAttachment(input,fetcher));
    assert.ok(calls.length>0);
    assert.ok(!calls.some(path=>path.endsWith('_verify_file')));
  }
});
