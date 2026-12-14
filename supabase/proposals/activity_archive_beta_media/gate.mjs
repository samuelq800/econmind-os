// Review-only private beta gateway. Not deployed or registered in config.toml.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROUTE = /^\/(?:functions\/v1\/)?archive-beta-media\/([0-9a-f-]{36})$/i;
const BUCKET = 'activity-archive-beta';
const MAX_SIZE = 52_428_800;
const SAFE_INLINE = new Set([
  'image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime','audio/mpeg','audio/wav',
]);
const ATTACHMENT = new Set([
  'application/pdf','text/plain','application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

function configuredOrigin(value, { local = false } = {}) {
  try {
    const u = new URL(value);
    const loopback = ['localhost','127.0.0.1','[::1]'].includes(u.hostname);
    if ((u.protocol === 'https:' || (local && loopback && u.protocol === 'http:')) &&
        !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash) return u.origin;
  } catch { /* reject invalid configuration */ }
  return null;
}

function requestedRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d{0,9})-(\d{0,9})$/.exec(header);
  if (!m || (!m[1] && !m[2])) return false;
  if (!m[1]) {
    const suffix = Number(m[2]);
    if (suffix < 1) return false;
    return [Math.max(0, size - suffix), size - 1];
  }
  const start = Number(m[1]);
  const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start >= size || end < start ? false : [start,end];
}

function disposition(file, inline) {
  // Always emit attribute-safe ASCII in the header; the Unicode display name
  // remains useful to the viewer without carrying HTML or control bytes.
  const name = /[\u0000-\u001f\u007f/\\]/u.test(file.display_name) ? 'attachment' : file.display_name;
  const encoded = encodeURIComponent(name).replace(/['()*]/g, ch => '%' + ch.charCodeAt(0).toString(16));
  return `${inline ? 'inline' : 'attachment'}; filename="attachment"; filename*=UTF-8''${encoded}`;
}

function validFile(file, fileId) {
  if (!file || typeof file !== 'object' || Array.isArray(file) || typeof file.object_name !== 'string' ||
      typeof file.display_name !== 'string' || !file.display_name || file.display_name.length > 180 ||
      !Number.isSafeInteger(file.byte_size) || file.byte_size < 1 || file.byte_size > MAX_SIZE ||
      !(SAFE_INLINE.has(file.mime_type) || ATTACHMENT.has(file.mime_type))) return false;
  const segments = file.object_name.split('/');
  return segments.length === 3 && segments.every(s => UUID.test(s)) &&
    segments[2].toLowerCase() === fileId.toLowerCase();
}

/** @param {{ enabled?: boolean, supabaseUrl?: string, publicKey?: string, serviceRoleKey?: string, allowedOrigin?: string }} config */
export function createActivityArchiveMediaGate(config, transport = globalThis.fetch) {
  const base = configuredOrigin(config.supabaseUrl, { local:true });
  const allowedOrigin = configuredOrigin(config.allowedOrigin, { local:true });
  const { publicKey, serviceRoleKey } = config;
  const configured = config.enabled === true && base && allowedOrigin &&
    typeof publicKey === 'string' && publicKey.trim() &&
    typeof serviceRoleKey === 'string' && serviceRoleKey.trim() && publicKey !== serviceRoleKey;

  return async function handle(req) {
    const origin = req.headers.get('origin');
    const headers = new Headers({
      'cache-control':'private, no-store, max-age=0',
      'cdn-cache-control':'no-store','surrogate-control':'no-store','pragma':'no-cache',
      'x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox",
      'referrer-policy':'no-referrer','vary':'Origin, Authorization, Range',
    });
    if (origin && allowedOrigin && origin === allowedOrigin) {
      headers.set('access-control-allow-origin',allowedOrigin);
      headers.set('access-control-expose-headers','Content-Range, Content-Disposition, Accept-Ranges');
    }

    const finish = (status, body = null) => new Response(body,{status,headers});
    if (!configured || (origin && origin !== allowedOrigin)) return finish(404);
    const url = new URL(req.url);
    const match = ROUTE.exec(url.pathname);
    if (!match || url.search || !UUID.test(match[1])) return finish(404);
    const id = match[1].toLowerCase();
    if (req.method === 'OPTIONS') {
      if (origin !== allowedOrigin || !['GET','HEAD'].includes(req.headers.get('access-control-request-method') || '')) return finish(404);
      headers.set('access-control-allow-methods','GET, HEAD, OPTIONS');
      headers.set('access-control-allow-headers','Authorization, Range');
      return finish(204);
    }
    if (!['GET','HEAD'].includes(req.method)) {
      headers.set('allow','GET, HEAD, OPTIONS'); return finish(405);
    }
    const viewerToken = req.headers.get('authorization');
    if (!viewerToken || viewerToken.length > 8192 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(viewerToken)) {
      return finish(401);
    }
    // No key or URL input is derived from caller-controlled path portions. Do
    // not let any upstream service move an authorized request to another host.
    async function call(path, options) {
      const timeout = new AbortController();
      const alarm = setTimeout(() => timeout.abort(),15_000);
      const signal = AbortSignal.any([timeout.signal, req.signal]);
      let res;
      try {
        res = await transport(base+path,{...options,signal,redirect:'error',cache:'no-store'});
      } finally { clearTimeout(alarm); }
      if (res.redirected || (res.status >= 300 && res.status < 400)) {
        await res.body?.cancel();
        throw Error('Unexpected upstream redirect');
      }
      return res;
    }
    const rpc = (name, body, key, bearer) => call('/rest/v1/rpc/'+name,{
      method:'POST',headers:{apikey:key,authorization:bearer,'content-type':'application/json'},
      body:JSON.stringify(body),
    });

    try {
      const auth = await call('/auth/v1/user',{headers:{apikey:publicKey,authorization:viewerToken}});
      if (!auth.ok) {
        await auth.body?.cancel();
        return finish(auth.status === 401 || auth.status === 403 ? 401 : 503);
      }
      const actor = await auth.json();
      if (!actor || typeof actor.id !== 'string' || !UUID.test(actor.id) || actor.is_anonymous !== false) return finish(403);

      const authorized = await rpc('activity_archive_beta_authorize_file',{p_file:id},publicKey,viewerToken);
      if (!authorized.ok) { await authorized.body?.cancel(); return finish(503); }
      if (await authorized.json() !== true) return finish(404);

      const serviceBearer = 'Bearer '+serviceRoleKey;
      const resolution = await rpc('activity_archive_beta_resolve_file',{
        p_file:id,p_verified_viewer:actor.id,
      },serviceRoleKey,serviceBearer);
      if (!resolution.ok) { await resolution.body?.cancel(); return finish(503); }
      const files = await resolution.json();
      if (!Array.isArray(files) || files.length !== 1 || !validFile(files[0],id)) return finish(404);
      const file = files[0];

      const range = requestedRange(req.headers.get('range'),file.byte_size);
      if (range === false) {
        headers.set('content-range',`bytes */${file.byte_size}`);
        return finish(416);
      }
      const [start,end] = range || [0,file.byte_size-1];
      const size = end - start + 1;
      const objectName = file.object_name.split('/').map(encodeURIComponent).join('/');
      const bytes = await call(`/storage/v1/object/authenticated/${BUCKET}/${objectName}`,{
        method:req.method,headers:{
          apikey:serviceRoleKey,authorization:serviceBearer,
          ...(range ? {range:`bytes=${start}-${end}`} : {}),
        },
      });
      const expected = range ? 206 : 200;
      const expectedRange = `bytes ${start}-${end}/${file.byte_size}`;
      if (bytes.status !== expected || bytes.headers.get('content-length') !== String(size) ||
          (range && bytes.headers.get('content-range') !== expectedRange) ||
          (req.method === 'GET' && !bytes.body)) {
        await bytes.body?.cancel();
        return finish(bytes.status === 404 ? 404 : 503);
      }
      const inline = SAFE_INLINE.has(file.mime_type);
      headers.set('content-type',inline ? file.mime_type : 'application/octet-stream');
      headers.set('content-disposition',disposition(file,inline));
      headers.set('content-length',String(size));
      headers.set('accept-ranges','bytes');
      if (range) headers.set('content-range',expectedRange);
      return finish(expected,req.method === 'HEAD' ? null : bytes.body);
    } catch {
      // Never reflect requests, upstream URLs, errors, account IDs or secrets.
      return finish(503);
    }
  };
}
