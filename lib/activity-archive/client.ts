import { requireSupabaseBrowserClient } from "@/lib/supabase/client";
import { supabaseBrowserTransportOptions } from "@/lib/supabase/browser-transport";

export const MAX_FILE_BYTES = 50_000_000;
export const TUS_CHUNK = 6 * 1024 * 1024;
export const formats = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
export const accept = Object.keys(formats)
  .map((ext) => "." + ext)
  .join(",");
const bucket = "os-activity-private";
const uuid = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
export const isCode = (v: string) => new RegExp("^" + uuid + "$", "i").test(v);
export type Scope = "mine" | "shared" | "moderation";
export type Fields = {
  title: string;
  school: string;
  venue: string;
  date: string;
  attendance: number | null;
  notes: string;
};
export type Attachment = {
  id: string;
  path: string;
  name: string;
  size: number;
  mime: string;
  state: "pending" | "ready" | "removing";
};
export type Activity = Fields & {
  id: string;
  revision: number;
  files: Attachment[];
  recipients: string[];
};
export type ArchivePage = {
  items: Activity[];
  hasMore: boolean;
  canModerate: boolean;
};
export type Transfer = {
  source: File;
  slot?: Attachment;
  resource?: string;
  started?: boolean;
};

export class ArchiveError extends Error {}
function invalid(): never {
  throw new ArchiveError(
    "File and reservation do not match. Remove the unfinished file and try again.",
  );
}
export function validateFile(file: Pick<File, "name" | "size">) {
  const ext = file.name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  if (
    !ext ||
    !Object.hasOwn(formats, ext) ||
    /[\\/]|[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(file.name) ||
    file.name.length > 180
  )
    throw new ArchiveError(
      "Choose a supported file with a plain name up to 180 characters.",
    );
  if (
    !Number.isSafeInteger(file.size) ||
    file.size < 1 ||
    file.size > MAX_FILE_BYTES
  )
    throw new ArchiveError(
      "Use a non-empty file up to 50 MB. Your project may have a lower limit.",
    );
  return formats[ext as keyof typeof formats];
}

function checkSlot(id: string, slot: Attachment) {
  const ext = slot.name.split(".").pop()!.toLowerCase();
  if (
    !isCode(id) ||
    !isCode(slot.id) ||
    slot.path !== `${id}/${slot.id}.${ext}` ||
    slot.mime !== validateFile(slot)
  )
    invalid();
}

// Keep the SDK's first-party proxy boundary. The current gateway does not
// forward TUS headers. Do not bypass it to reach a different storage origin.
export function resumableEndpoint(origin: string, proxy: boolean) {
  if (proxy) return null;
  const url = new URL(origin);
  if (
    url.protocol === "https:" &&
    /^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname) &&
    !url.port
  )
    url.hostname = url.hostname.replace(".supabase.co", ".storage.supabase.co");
  else if (!(
    url.protocol === "http:" &&
    ["127.0.0.1", "localhost"].includes(url.hostname)
  ))
    return null;
  return url.origin + "/storage/v1/upload/resumable";
}
export function checkUploadLocation(endpoint: string, location: string | null) {
  if (!location) invalid();
  const u = new URL(location, endpoint);
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !u.href.startsWith(endpoint + "/") ||
    !/^[A-Za-z0-9._~=-]+$/.test(u.href.slice(endpoint.length + 1))
  )
    invalid();
  return u.href;
}

export function createArchiveClient(actor: string, signal: AbortSignal) {
  const base = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
  if (
    (base.protocol !== "https:" &&
      !(
        base.protocol === "http:" &&
        ["127.0.0.1", "localhost"].includes(base.hostname)
      )) ||
    base.username ||
    base.password ||
    base.pathname !== "/" ||
    base.search ||
    base.hash
  )
    throw new ArchiveError("Archive service configuration unavailable.");
  const transport = supabaseBrowserTransportOptions();
  // Never carry a non-default upstream port over to a proxy hostname.
  if (base.port && transport.global)
    throw new ArchiveError("Archive proxy configuration unavailable.");
  const send = transport.global?.fetch ?? fetch;
  const endpoint = resumableEndpoint(base.origin, !!transport.global);
  const objects = base.origin + "/storage/v1/object/" + bucket;
  const user = async () => {
    const { data, error } =
      await requireSupabaseBrowserClient().auth.getSession();
    const session = data.session;
    if (
      signal.aborted ||
      error ||
      !session?.access_token ||
      session.user.id !== actor ||
      session.user.is_anonymous
    )
      throw new ArchiveError("Session changed. Please sign in again.");
    return session.access_token;
  };
  async function request(
    url: string,
    method: string,
    headers: Record<string, string> = {},
    body?: BodyInit,
  ) {
    const token = await user();
    const pending = new AbortController();
    const cancel = () => pending.abort();
    const timeout = setTimeout(
      cancel,
      method === "POST" && body instanceof FormData ? 300_000 : 90_000,
    );
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const response = await send(url, {
        method,
        body,
        signal: pending.signal,
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        headers: {
          ...headers,
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          Authorization: "Bearer " + token,
        },
      });
      if (!response.ok) {
        if (response.status === 413)
          throw new ArchiveError(
            "The project upload limit is lower than this file size.",
          );
        if (response.status === 401 || response.status === 403)
          throw new ArchiveError(
            "Access denied or changed. Check your session and refresh.",
          );
        if (response.status === 404 || response.status === 410)
          throw new ArchiveError(
            "Unavailable or expired. Refresh to check the current archive.",
          );
        throw new ArchiveError(
          "The archive could not complete this request. Check the record before retrying.",
        );
      }
      // Keep cancellation and the deadline active until the body is consumed.
      const payload =
        method === "GET" ? await response.blob() : await response.text();
      if (signal.aborted) throw new ArchiveError("Session changed.");
      return { headers: response.headers, status: response.status, payload };
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
    }
  }
  const json = { "Content-Type": "application/json" };
  async function rpc<T>(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<T> {
    const response = await request(
      base.origin + "/rest/v1/rpc/os_archive_" + name,
      "POST",
      json,
      JSON.stringify(args),
    );
    if (typeof response.payload !== "string") invalid();
    if (!response.payload && !["delete", "share"].includes(name)) {
      throw new ArchiveError(
        "Missing confirmation. Refresh before trying again.",
      );
    }
    return JSON.parse(response.payload || "null") as T;
  }
  function finish(id: string, file: string) {
    return rpc<boolean>("finish", { p_id: id, p_file: file });
  }

  async function transfer(
    id: string,
    task: Transfer,
    progress: (bytes: number) => void,
  ) {
    const file = task.source;
    const mime = validateFile(file);
    if (!task.slot)
      task.slot = await rpc<Attachment>("reserve", {
        p_id: id,
        p_name: file.name,
        p_size: file.size,
      });
    const slot = task.slot;
    checkSlot(id, slot);
    if (
      file.size !== slot.size ||
      mime !== slot.mime ||
      file.name !== slot.name ||
      slot.state !== "pending"
    )
      invalid();
    // Retrying is explicit. Always reconcile a lost final response before
    // sending more bytes. TUS resources are confined to the live page.
    if (task.started && (await finish(id, slot.id))) return;
    task.started = true;
    if (endpoint && file.size > TUS_CHUNK) {
      const tus = { "Tus-Resumable": "1.0.0" };
      if (!task.resource) {
        const metadata = Object.entries({
          bucketName: bucket,
          objectName: slot.path,
          contentType: mime,
          cacheControl: "0",
        })
          .map(([key, val]) => key + " " + btoa(val))
          .join(",");
        const created = await request(endpoint, "POST", {
          ...tus,
          "Upload-Metadata": metadata,
          "Upload-Length": String(file.size),
          "x-upsert": "false",
        });
        if (created.status !== 201) invalid();
        task.resource = checkUploadLocation(
          endpoint,
          created.headers.get("Location"),
        );
      }
      const location = checkUploadLocation(endpoint, task.resource);
      const head = await request(location, "HEAD", tus);
      const remote = head.headers.get("Upload-Offset");
      if (
        !remote ||
        !/^\d+$/.test(remote) ||
        head.headers.get("Upload-Length") !== String(file.size)
      )
        invalid();
      let offset = Number(remote);
      if (!Number.isSafeInteger(offset) || offset > file.size) invalid();
      progress(offset);
      while (offset < file.size) {
        const end = Math.min(file.size, offset + TUS_CHUNK);
        const chunk = await request(
          location,
          "PATCH",
          {
            ...tus,
            "Content-Type": "application/offset+octet-stream",
            "Upload-Offset": String(offset),
          },
          file.slice(offset, end),
        );
        if (
          chunk.status !== 204 ||
          chunk.headers.get("Upload-Offset") !== String(end)
        )
          invalid();
        offset = end;
        progress(offset);
      }
    } else {
      const payload = new FormData();
      payload.append("cacheControl", "0");
      payload.append(
        "",
        file.slice(0, file.size, mime),
        slot.path.split("/")[1],
      );
      await request(
        objects + "/" + slot.path,
        "POST",
        { "x-upsert": "false" },
        payload,
      );
      progress(file.size);
    }
    if (!(await finish(id, slot.id)))
      throw new ArchiveError(
        "Upload could not be verified. Check this file before retrying.",
      );
  }
  return {
    resumable: !!endpoint,
    list: (scope: Scope, page: number, search: string) =>
      rpc<ArchivePage>("list", {
        p_scope: scope,
        p_page: page,
        p_search: search,
      }),
    save: (value: Fields, existing?: Activity) =>
      rpc<string>("save", {
        p_id: existing?.id ?? null,
        p_revision: existing?.revision ?? 0,
        p_title: value.title,
        p_date: value.date,
        p_school: value.school,
        p_venue: value.venue,
        p_attendance: value.attendance,
        p_notes: value.notes,
      }),
    remove: (entry: Activity) =>
      rpc<void>("delete", { p_id: entry.id, p_revision: entry.revision }),
    share: (entry: Activity, code: string, grant: boolean) =>
      rpc<void>("share", {
        p_id: entry.id,
        p_revision: entry.revision,
        p_code: code,
        p_grant: grant,
      }),
    code: () => rpc<string>("recipient_code"),
    transfer,
    finish,
    async discard(id: string, slot: Attachment) {
      checkSlot(id, slot);
      const mark = () => rpc<boolean>("discard", { p_id: id, p_file: slot.id });
      if (await mark()) return;
      await request(
        objects,
        "DELETE",
        json,
        JSON.stringify({ prefixes: [slot.path] }),
      );
      if (!(await mark()))
        throw new ArchiveError("Removal pending. Retry removing the file.");
    },
    async read(id: string, slot: Attachment) {
      checkSlot(id, slot);
      if (slot.state !== "ready") invalid();
      const res = await request(
        base.origin +
          "/storage/v1/object/authenticated/" +
          bucket +
          "/" +
          slot.path,
        "GET",
      );
      const blob = res.payload;
      if (typeof blob === "string") invalid();
      await user();
      if (
        blob.size !== slot.size ||
        blob.type.split(";")[0].toLowerCase() !== slot.mime
      )
        invalid();
      return blob;
    },
  };
}
