// Review-only browser adapter. Wire getAccessToken to the existing OS Supabase session.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LIMIT = 6 * 1024 * 1024; // Conservative single-request pilot cap; no resumable upload yet.
const base = value => {
  const url = new URL(value);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' &&
    ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) || url.pathname !== '/' ||
    url.username || url.password || url.search || url.hash) throw new Error('Invalid Archive API origin');
  return url.origin;
};
const checkedId = value => {
  if (typeof value !== 'string' || !uuid.test(value)) throw new Error('Invalid Archive ID');
  return value;
};
export function createActivityArchiveMemberClient(options = {}, fetcher = globalThis.fetch) {
  async function send(path, { method = 'GET', body, headers = {}, signal } = {}) {
    if (options.enabled !== true) throw new Error('Archive Member Beta is disabled');
    const origin = base(options.supabaseUrl);
    const key = options.publicKey;
    if (typeof key !== 'string' || !key || typeof options.getAccessToken !== 'function')
      throw new Error('Archive member connection is unavailable');
    const access = await options.getAccessToken();
    if (typeof access !== 'string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(access))
      throw new Error('Sign in to use Archive Member Beta');
    const r = await fetcher(origin + path, {
      method, body, signal, redirect:'error', cache:'no-store', credentials:'omit',
      headers:{ ...headers, apikey:key, authorization:'Bearer ' + access },
    });
    if (!r.ok) throw Object.assign(new Error('Archive request rejected'), { status:r.status });
    return r;
  }
  async function rpc(name, payload, signal) {
    const r = await send('/rest/v1/rpc/activity_archive_beta_' + name, {
      method:'POST', body:JSON.stringify(payload), headers:{'content-type':'application/json'}, signal,
    });
    return r.json();
  }
  return {
    async list(signal) {
      const [records, files] = await Promise.all([
        send('/rest/v1/activity_archive_beta_records?select=id,owner_id,title,activity_date,school_name,city,notes,participant_count,version,visibility&order=created_at.desc,id.asc&limit=100',{signal}),
        send('/rest/v1/activity_archive_beta_files?select=id,record_id,display_name,state&order=created_at.asc,id.asc&limit=1500',{signal}),
      ]);
      return {records:await records.json(),files:await files.json()};
    },
    createDraft: signal => rpc('create', {}, signal),
    save: ({id, version, title, activityDate, schoolName, city, notes, count, visibility, authorizedShare}, signal) => rpc('save', {
      p_id:checkedId(id), p_version:version, p_title:title, p_activity_date:activityDate ?? null,
      p_city:city ?? null, p_notes:notes ?? null, p_count:count ?? null,
      p_visibility:visibility, p_authorized_share:authorizedShare === true,
      p_school_name:schoolName ?? null,
    }, signal),
    withdraw: (id, signal) => rpc('withdraw', {p_id:checkedId(id)}, signal),
    async upload({id, version, file}, signal) {
      checkedId(id);
      if (!(file instanceof Blob) || typeof file.name !== 'string' || !file.type || file.size < 1 || file.size > LIMIT)
        throw new Error('Select a supported non-empty attachment up to 6 MiB');
      const result = await rpc('reserve_file', {
        p_id:id,p_version:version,p_name:file.name,p_type:file.type,p_size:file.size,
      }, signal);
      const reserved = Array.isArray(result) && result.length === 1 ? result[0] : undefined;
      const segments = typeof reserved?.upload_object_name === 'string' ? reserved.upload_object_name.split('/') : [];
      if (segments.length !== 3 || !uuid.test(segments[0]) || segments[1] !== id ||
          segments[2] !== checkedId(reserved?.file_id) || reserved.record_version !== version + 1)
        throw new Error('Archive attachment reservation was invalid');
      const receipt = { fileId:reserved.file_id, recordVersion:reserved.record_version };
      const form = new FormData();
      form.append('cacheControl', '0');
      form.append('', file, file.name);
      try {
        await send('/storage/v1/object/activity-archive-beta/' + segments.join('/'), {
          method:'POST',body:form,headers:{'x-upsert':'false'},signal,
        });
      } catch (error) {
        // Reservation already consumed a version. Never auto-reserve another slot after an ambiguous write.
        throw Object.assign(new Error('Upload not confirmed; reload activity before retrying'), {receipt,cause:error});
      }
      return { ...receipt, state:'pending_verification' };
    },
    read(fileId, {range, signal} = {}) {
      return send('/functions/v1/archive-beta-media/' + checkedId(fileId), {
        headers:range ? {range} : {}, signal,
      });
    },
  };
}
