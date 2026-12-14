import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { archiveSyntheticFiles } from './archive-synthetic-files.mjs';

const activeProduction = 'vimksjrhaxdpnkvgsavz';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const project = /^[a-z0-9]{20}$/;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

// Operator-only. No users' files, secrets, RLS bypass recipes or signed URLs
// are output. Scope is three checked-in fixtures in one explicitly named
// isolated project. Unknown bytes stay pending for an operator to remove.
export async function verifySyntheticAttachment(options, fetcher = globalThis.fetch) {
  const { enabled, ref, confirmedRef, key, id } = options;
  if (enabled !== true || !project.test(ref ?? '') ||
      ref !== confirmedRef || ref === activeProduction ||
      typeof key !== 'string' || !key.trim() || !uuid.test(id ?? '')) {
    throw new Error('Synthetic verifier requires an explicit non-production project and attachment ID.');
  }
  const base = 'https://' + ref + '.supabase.co';
  const auth = { apikey:key, Authorization:'Bearer '+key };
  const request = (path, init = {}) => fetcher(base+path, {
    ...init, headers:{...auth,...init.headers}, cache:'no-store',
    redirect:'error', signal:AbortSignal.timeout(8000),
  });
  const rpc = (name, payload) => request('/rest/v1/rpc/activity_archive_beta_'+name, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
  });
  const lookup = await rpc('resolve_pending_synthetic', {p_file:id});
  if (!lookup.ok) throw new Error('Pending attachment lookup rejected.');
  const data = await lookup.json();
  if (!Array.isArray(data) || data.length !== 1)
    throw new Error('Pending attachment not available.');
  const row = data[0];
  const segments = String(row?.object_name).split('/');
  if (segments.length !== 3 || !segments.every(part => uuid.test(part)) || segments[2] !== id)
    throw new Error('Invalid pending attachment locator.');
  const fixture = archiveSyntheticFiles().find(item =>
    item.name === row.display_name && item.mimeType === row.mime_type && item.buffer.length === row.byte_size);
  if (!fixture) throw new Error('Attachment is not one of the generated fixtures.');
  const result = await request('/storage/v1/object/authenticated/activity-archive-beta/'+segments.join('/'));
  if (!result.ok || !result.body) throw new Error('Private Storage read rejected.');
  const reader = result.body.getReader();
  const hash = createHash('sha256');
  let count = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      count += value.length;
      if (count > fixture.buffer.length) throw new Error('Downloaded bytes do not match the fixture.');
      hash.update(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const digest = hash.digest('hex');
  if (count !== fixture.buffer.length || digest !== sha(fixture.buffer))
    throw new Error('Downloaded bytes do not match the fixture.');
  const accepted = await rpc('verify_file', {p_file:id,p_clean:true});
  if (!accepted.ok) throw new Error('Attachment attestation rejected.');
  return {id, bytes:count, sha256:digest};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , confirmedRef, id] = process.argv;
  try {
    console.log(JSON.stringify(await verifySyntheticAttachment({
      enabled:process.env.ECONMIND_ARCHIVE_SYNTHETIC_VERIFIER_ENABLED === 'true',
      ref:process.env.ECONMIND_ARCHIVE_BETA_SUPABASE_REF,
      confirmedRef, key:process.env.ECONMIND_ARCHIVE_BETA_SERVICE_ROLE_KEY, id,
    })));
  } catch {
    console.error('No attachment was approved by this command. Inspect isolated pilot state before retrying.');
    process.exitCode = 1;
  }
}
