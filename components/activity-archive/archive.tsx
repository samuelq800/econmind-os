"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Download,
  Eye,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Image as Photo,
  KeyRound,
  LockKeyhole,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import {
  accept,
  ArchiveError,
  createArchiveClient,
  isCode,
  validateFile,
  type Activity,
  type ArchivePage,
  type Attachment,
  type Fields,
  type Scope,
  type Transfer,
} from "@/lib/activity-archive/client";
import { Editor, fileHelp, Modal } from "./editor";
import s from "./archive.module.css";

type Client = ReturnType<typeof createArchiveClient>;
type Preview = { entry: string; file: Attachment; blob: Blob };
const notice = (e: unknown) =>
  e instanceof ArchiveError
    ? e.message
    : "Could not reach the archive. Refresh to check your files.";
const size = (bytes: number) =>
  bytes < 1_000_000
    ? Math.ceil(bytes / 1000) + " KB"
    : (bytes / 1_000_000).toFixed(1) + " MB";
const formatDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function Intro() {
  const {
    configured,
    openAuth,
    loading,
    viewerAccess,
    user,
    roleLoading,
    profileError,
    retryProfile,
  } = useAuth();
  const waiting = loading || (user && roleLoading);
  return (
    <section className={s.intro}>
      <div>
        <p className={s.eyebrow}>
          <LockKeyhole size={14} /> Personal workspace
        </p>
        <h1>Activity Archive</h1>
        <p className={s.lead}>
          Keep notes, photos, videos and documents together for each activity.
          Choose who can see them.
        </p>
        {waiting ? (
          <p role="status">Checking your account…</p>
        ) : !configured ? (
          <p role="alert">Account access is unavailable on this deployment.</p>
        ) : profileError && user ? (
          <button className={s.primary} onClick={retryProfile}>
            Retry account check
          </button>
        ) : (
          <button className={s.primary} onClick={() => openAuth("sign-in")}>
            Sign in to your archive <ArrowRight size={17} />
          </button>
        )}
        <p className={s.hint}>
          {viewerAccess
            ? "View-only invitations do not open private archives."
            : "Use your EconMind account. Files stay private by default."}
        </p>
      </div>
      <div className={s.art} aria-hidden="true">
        <span className={s.photo}>
          <Photo size={38} />
        </span>
        <span className={s.paper}>
          <FileText size={36} />
        </span>
        <span className={s.film}>
          <Film size={36} />
        </span>
        <div>
          <LockKeyhole size={20} />
          <span>ECONMIND &nbsp; / &nbsp; ARCHIVE</span>
        </div>
      </div>
    </section>
  );
}

export function ActivityArchive() {
  const {
    user,
    loading,
    roleLoading,
    profileError,
    viewerAccess,
    viewerLoading,
    configured,
  } = useAuth();
  return (
    <main className={s.root}>
      {!configured ||
      !user ||
      user.is_anonymous ||
      loading ||
      roleLoading ||
      profileError ||
      viewerAccess ||
      viewerLoading ? (
        <Intro />
      ) : (
        <SessionArchive key={user.id} actor={user.id} />
      )}
    </main>
  );
}

// No archive data or file capabilities enter the static export or browser storage.
function SessionArchive({ actor }: { actor: string }) {
  const [client, setClient] = useState<Client | null>(null);
  const [failure, setFailure] = useState(false);
  useEffect(() => {
    const session = new AbortController();
    queueMicrotask(() => {
      if (session.signal.aborted) return;
      try {
        setClient(createArchiveClient(actor, session.signal));
      } catch {
        setFailure(true);
      }
    });
    return () => session.abort();
  }, [actor]);
  if (!client)
    return (
      <p role="status">
        {failure ? "Archive service unavailable." : "Opening your archive…"}
      </p>
    );
  return <Workspace client={client} />;
}

function Media({ value, onClose }: { value: Preview; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const isVideo = value.file.mime.startsWith("video/");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const item = ref.current!.querySelector("video,img") as
      HTMLVideoElement | HTMLImageElement;
    const local = URL.createObjectURL(value.blob);
    item.src = local;
    return () => {
      item.removeAttribute("src");
      if (item instanceof HTMLVideoElement) item.load();
      URL.revokeObjectURL(local);
    };
  }, [value]);
  return (
    <Modal title={value.file.name} onClose={onClose}>
      <div className={s.media} ref={ref}>
        {isVideo ? (
          <video
            controls
            playsInline
            preload="metadata"
            aria-label={value.file.name}
            onError={() => setFailed(true)}
          />
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element -- Ephemeral authenticated local blob, never sent to an image optimizer. */
          <img alt={value.file.name} onError={() => setFailed(true)} />
        )}
        {failed && (
          <p className={s.hint}>
            This browser cannot preview that format. Use Download to open it on
            your device.
          </p>
        )}
      </div>
    </Modal>
  );
}

function Workspace({ client }: { client: Client }) {
  const [scope, setScope] = useState<Scope>("mine");
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [result, setResult] = useState<ArchivePage | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState("");
  const [edit, setEdit] = useState<Activity | "new" | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [code, setCode] = useState("");
  const [recipient, setRecipient] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  const waiting = useRef(new Map<string, Transfer>());
  const [retryable, setRetryable] = useState<string[]>([]);
  const lock = useRef(false);
  const sequence = useRef(0);
  const refresh = useCallback(() => setReload((n) => n + 1), []);
  const clear = useCallback(() => {
    sequence.current++;
    setResult(null);
    setPreview(null);
    setLoading(true);
  }, []);
  useEffect(() => {
    let active = true;
    let fetching = false;
    async function load() {
      if (!active || fetching || document.hidden) return;
      fetching = true;
      const current = ++sequence.current;
      try {
        const data = await client.list(scope, page, filter);
        if (!active || current !== sequence.current) return;
        setResult(data);
        setPreview((old) =>
          old &&
          data.items.some(
            (item) =>
              item.id === old.entry &&
              item.files.some(
                (f) => f.id === old.file.id && f.state === "ready",
              ),
          )
            ? old
            : null,
        );
        if (!data.items.length && page > 0) setPage(page - 1);
      } catch (e) {
        if (!active || current !== sequence.current) return;
        setPreview(null);
        setResult(null);
        setError(notice(e));
      } finally {
        fetching = false;
        if (active && current === sequence.current) setLoading(false);
      }
    }
    const sync = () => {
      if (document.hidden) {
        setPreview(null);
        if (scope !== "mine") clear();
      } else void load();
    };
    const restore = () => {
      if (!document.hidden) void load();
    };
    void load();
    const poll =
      scope !== "mine" ? window.setInterval(restore, 15000) : undefined;
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pageshow", restore);
    return () => {
      active = false;
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pageshow", restore);
    };
  }, [client, scope, page, filter, reload, clear]);

  function change(to: Scope, nextPage = 0, query = "") {
    clear();
    setSelected("");
    setRecipient("");
    setStatus("");
    setError("");
    setScope(to);
    setPage(nextPage);
    setSearch(query);
    setFilter(query);
    refresh();
  }
  async function perform(action: () => Promise<void>, update = true) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await action();
    } catch (e) {
      setStatus("");
      setError(notice(e));
      setPreview(null);
      if (scope !== "mine") clear();
    } finally {
      setBusy(false);
      lock.current = false;
      setProgress(null);
      if (update || scope !== "mine") refresh();
    }
  }

  async function upload(id: string, tasks: Transfer[]) {
    let failed = 0;
    let last = "";
    for (const [n, task] of tasks.entries()) {
      setStatus(`Uploading ${n + 1} of ${tasks.length} · ${task.source.name}`);
      setProgress(null);
      try {
        await client.transfer(id, task, (bytes) =>
          setProgress(Math.round((100 * bytes) / task.source.size)),
        );
        if (task.slot) waiting.current.delete(task.slot.id);
      } catch (e) {
        if (task.slot) {
          waiting.current.set(task.slot.id, task);
          setRetryable(Array.from(waiting.current.keys()));
        }
        failed++;
        last = notice(e);
      }
    }
    setStatus(
      tasks.length === 1 && !failed
        ? "File saved."
        : `${tasks.length - failed} of ${tasks.length} files saved.`,
    );
    if (failed)
      setError(
        `${failed} unfinished. ${last} Check pending files below. Add any missing files again.`,
      );
  }

  async function save(fields: Fields, files: File[]) {
    const existing = edit && edit !== "new" ? edit : undefined;
    const id = await client.save(fields, existing);
    setEdit(null);
    change("mine", existing ? page : 0, existing ? filter : "");
    setSelected(id);
    if (files.length)
      await perform(() =>
        upload(
          id,
          files.map((source) => ({ source })),
        ),
      );
    else setStatus("Activity saved.");
  }
  function add(entry: Activity, files: File[]) {
    if (!files.length) return;
    try {
      files.forEach(validateFile);
    } catch (e) {
      setError(notice(e));
      return;
    }
    if (
      entry.recipients.length &&
      !confirm("Adding files ends all shares for this activity. Continue?")
    )
      return;
    void perform(() =>
      upload(
        entry.id,
        files.map((source) => ({ source })),
      ),
    );
  }
  function view(entry: Activity, file: Attachment, download: boolean) {
    void perform(async () => {
      setStatus("Checking access and opening file…");
      const blob = await client.read(entry.id, file);
      // A slow transfer can straddle revocation. Check shared access again
      // before presenting the bytes, without storing them between reads.
      if (scope !== "mine") {
        const latest = await client.list(scope, page, filter);
        if (
          !latest.items.some(
            (item) =>
              item.id === entry.id &&
              item.revision === entry.revision &&
              item.files.some((f) => f.id === file.id && f.state === "ready"),
          )
        )
          throw new ArchiveError("Access changed. Refresh the archive.");
      }
      if (document.hidden) {
        setStatus("");
        return;
      }
      if (download) {
        const url = URL.createObjectURL(
          blob.slice(0, blob.size, "application/octet-stream"),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else setPreview({ entry: entry.id, file, blob });
      setStatus("");
    }, false);
  }
  const tabs: [Scope, string][] = [
    ["mine", "My activities"],
    ["shared", "Shared with me"],
  ];
  if (result?.canModerate || scope === "moderation")
    tabs.push(["moderation", "Admin review"]);
  const own = scope === "mine";
  const current = result?.items.find((entry) => entry.id === selected);

  function fileRow(entry: Activity, file: Attachment) {
    const isVideo = file.mime.startsWith("video/");
    const isPhoto = file.mime.startsWith("image/");
    const Icon = isVideo ? Film : isPhoto ? Photo : FileText;
    const pending = retryable.includes(file.id);
    return (
      <li className={s.file} key={file.id}>
        <Icon size={19} />
        <div className={s.fileLabel}>
          <strong>{file.name}</strong>
          <small>
            {size(file.size)}
            {file.state === "pending"
              ? " · Upload not verified"
              : file.state === "removing"
                ? " · Removal pending"
                : ""}
          </small>
        </div>
        <div className={s.actions}>
          {file.state === "ready" && (
            <>
              {(isVideo || isPhoto) && (
                <button
                  className={s.icon}
                  aria-label={"Preview " + file.name}
                  title="Preview"
                  disabled={busy}
                  onClick={() => view(entry, file, false)}
                >
                  <Eye />
                </button>
              )}
              <button
                className={s.icon}
                aria-label={"Download " + file.name}
                title="Download"
                disabled={busy}
                onClick={() => view(entry, file, true)}
              >
                <Download />
              </button>
            </>
          )}
          {own && file.state === "pending" && (
            <>
              {pending && (
                <button
                  className={s.secondary}
                  disabled={busy}
                  onClick={() =>
                    void perform(async () => {
                      const task = waiting.current.get(file.id);
                      if (task) await upload(entry.id, [task]);
                    })
                  }
                >
                  Retry
                </button>
              )}
              <button
                className={s.secondary}
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    if (!(await client.finish(entry.id, file.id)))
                      throw new ArchiveError(
                        "Upload incomplete. Retry, or remove this file and add it again.",
                      );
                    waiting.current.delete(file.id);
                    setStatus("File verified.");
                  })
                }
              >
                Check upload
              </button>
            </>
          )}
          {own && (
            <button
              className={s.icon}
              title="Remove file"
              aria-label={"Remove " + file.name}
              disabled={busy}
              onClick={() => {
                if (
                  !confirm(
                    "Remove this file permanently? This also ends all shares for this activity.",
                  )
                )
                  return;
                void perform(async () => {
                  await client.discard(entry.id, file);
                  waiting.current.delete(file.id);
                  setStatus("File removed.");
                });
              }}
            >
              <Trash2 />
            </button>
          )}
        </div>
      </li>
    );
  }

  function detail(entry: Activity) {
    return (
      <div className={s.detail}>
        {entry.attendance !== null && (
          <p className={s.muted}>
            <UsersRound size={15} />
            {entry.attendance.toLocaleString("en")} participants (self-reported)
          </p>
        )}
        {entry.notes && <p className={s.notes}>{entry.notes}</p>}
        <div className={s.row}>
          <h3>
            Attachments <span>{entry.files.length}</span>
          </h3>
          {own && (
            <label className={s.picker}>
              <Paperclip size={15} />
              Add files
              <input
                type="file"
                disabled={busy}
                multiple
                accept={accept}
                aria-label="Add files"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  add(entry, files);
                }}
              />
            </label>
          )}
        </div>
        {entry.files.length > 0 && (
          <ul>{entry.files.map((file) => fileRow(entry, file))}</ul>
        )}
        {own && (
          <p className={s.hint}>
            {fileHelp}{" "}
            {client.resumable
              ? "Retry large uploads in this tab to continue from the last confirmed chunk."
              : "Retry restarts an incomplete transfer."}
          </p>
        )}
        {scope !== "shared" && (
          <section className={s.sharing}>
            <h3>
              <ShieldCheck size={17} />{" "}
              {own ? "Account access" : "Access review"}
            </h3>
            {own && (
              <>
                <p className={s.hint}>
                  Ask the recipient for their archive code. Approval gives that
                  account read and download access to this activity and its
                  current files. Revoking stops new reads. Copies already saved
                  cannot be recalled.
                </p>
                <form
                  className={s.shareForm}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const value = recipient.trim();
                    if (!isCode(value)) {
                      setError("Enter the full recipient archive code.");
                      return;
                    }
                    if (
                      !confirm(
                        "Grant read and download access to the account with archive code " +
                          value +
                          "?",
                      )
                    )
                      return;
                    void perform(async () => {
                      await client.share(entry, value, true);
                      setRecipient("");
                      setStatus("Read access granted.");
                    });
                  }}
                >
                  <input
                    type="text"
                    aria-label="Recipient archive code"
                    required
                    maxLength={36}
                    placeholder="Recipient archive code"
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    autoComplete="off"
                  />
                  <button
                    className={s.secondary}
                    disabled={
                      busy || entry.files.some((f) => f.state !== "ready")
                    }
                    type="submit"
                  >
                    <UserPlus size={15} />
                    Approve access
                  </button>
                </form>
              </>
            )}
            {entry.recipients.length === 0 ? (
              <p className={s.hint}>No active shares.</p>
            ) : (
              entry.recipients.map((value) => (
                <div className={s.file} key={value}>
                  <code>{value}</code>
                  <button
                    className={s.secondary}
                    disabled={busy}
                    onClick={() => {
                      if (!confirm("Revoke this account’s access now?")) return;
                      void perform(async () => {
                        await client.share(entry, value, false);
                        setStatus("Access revoked.");
                      });
                    }}
                  >
                    Revoke
                  </button>
                </div>
              ))
            )}
          </section>
        )}
        {own && (
          <div className={s.row}>
            <button
              className={s.secondary}
              disabled={busy}
              onClick={() => setEdit(entry)}
            >
              <Pencil size={15} />
              Edit activity
            </button>
            <button
              className={s.danger}
              disabled={busy || entry.files.length > 0}
              title={
                entry.files.length
                  ? "Remove all files before deleting this activity."
                  : undefined
              }
              onClick={() => {
                if (
                  !confirm(
                    "Delete this activity and end all access? This cannot be undone.",
                  )
                )
                  return;
                void perform(async () => {
                  await client.remove(entry);
                  setSelected("");
                  setStatus("Activity deleted.");
                });
              }}
            >
              <Trash2 size={15} />
              Delete activity
            </button>
          </div>
        )}
        {own && entry.files.length > 0 && (
          <p className={s.hint}>
            Remove the files first to delete this activity.
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <header className={s.heading}>
        <div>
          <p className={s.eyebrow}>
            <LockKeyhole size={14} /> Personal workspace
          </p>
          <h1>Activity Archive</h1>
          <p className={s.lead}>
            Your activities and materials, private by default.
          </p>
        </div>
        <div className={s.actions}>
          <button
            className={s.secondary}
            disabled={busy}
            onClick={() =>
              void perform(async () => setCode(await client.code()), false)
            }
          >
            <KeyRound size={16} />
            My archive code
          </button>
          <button
            className={s.primary}
            disabled={busy || !result}
            onClick={() => setEdit("new")}
          >
            <Plus size={18} />
            New activity
          </button>
        </div>
      </header>

      <div className={s.tabs} role="group" aria-label="Archive views">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={scope === key}
            disabled={busy}
            onClick={() => change(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={s.toolbar}>
        <form
          className={s.search}
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            change(scope, 0, search.trim());
          }}
        >
          <Search size={18} />
          <input
            disabled={busy}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            type="search"
            aria-label="Search activities"
            placeholder="Search activities"
            maxLength={150}
          />
          <button className={s.secondary} disabled={busy}>
            Search
          </button>
        </form>
        {filter && (
          <button
            className={s.secondary}
            disabled={busy}
            onClick={() => change(scope)}
          >
            Clear
          </button>
        )}
        <button
          className={s.icon}
          aria-label="Refresh archive"
          title="Refresh archive"
          disabled={busy}
          onClick={() => {
            setError("");
            setStatus("");
            refresh();
          }}
        >
          <RefreshCw />
        </button>
      </div>
      {scope === "moderation" && (
        <p className={s.hint}>
          Platform review only. Review records and revoke access when required.
          Editing or sharing another account’s files is unavailable.
        </p>
      )}
      {status && (
        <div className={s.status} role="status">
          {status}
          {busy && (
            <progress
              max={100}
              value={progress ?? undefined}
              aria-label="Upload progress"
            />
          )}
        </div>
      )}
      {error && (
        <div className={s.error} role="alert">
          {error}
        </div>
      )}
      {!result && loading && (
        <p className={s.empty} role="status">
          Loading activities…
        </p>
      )}
      {!result && !loading && (
        <div className={s.empty}>
          <button className={s.secondary} onClick={() => change("mine")}>
            Reload my archive
          </button>
        </div>
      )}
      {result && !result.items.length && (
        <div className={s.empty}>
          <FolderOpen size={33} strokeWidth={1.6} />
          <h2>
            {filter
              ? "No matching activities"
              : own
                ? "Your first activity starts here"
                : scope === "shared"
                  ? "Nothing shared with you yet"
                  : "No activities to review"}
          </h2>
          <p>
            {filter
              ? "Try another title, school or location."
              : own
                ? "Record an activity, then add photos, video or documents."
                : scope === "shared"
                  ? "Give your archive code to the owner so they can approve your account."
                  : ""}
          </p>
          {own && !filter && (
            <button
              className={s.secondary}
              disabled={busy}
              onClick={() => setEdit("new")}
            >
              <Plus size={16} />
              Create your first activity
            </button>
          )}
        </div>
      )}
      {result?.items.map((entry) => {
        const open = current?.id === entry.id;
        return (
          <article key={entry.id} className={s.card} data-open={open}>
            <button
              className={s.summary}
              aria-expanded={open}
              disabled={busy}
              onClick={() => {
                setSelected(open ? "" : entry.id);
                setRecipient("");
              }}
            >
              <span className={s.folder}>
                {open ? <FolderOpen size={22} /> : <Folder size={22} />}
              </span>
              <span className={s.description}>
                <strong>{entry.title}</strong>
                <span>
                  {[
                    "Archive date · " +
                      formatDate.format(new Date(entry.date + "T00:00:00Z")),
                    entry.school,
                    entry.venue,
                  ]
                    .filter(Boolean)
                    .join("  ·  ")}
                </span>
              </span>
              <span className={s.info}>
                <span>
                  <Paperclip size={14} />
                  {entry.files.length}
                </span>
                {scope === "shared" ? (
                  <span>
                    <Eye size={14} />
                    Read only
                  </span>
                ) : entry.recipients.length ? (
                  <span>
                    <UsersRound size={14} />
                    Shared ({entry.recipients.length})
                  </span>
                ) : (
                  <span>
                    <LockKeyhole size={14} />
                    Private
                  </span>
                )}
              </span>
              <ChevronDown size={19} className={s.chevron} />
            </button>
            {open && detail(entry)}
          </article>
        );
      })}
      {result && (page > 0 || result.hasMore) && (
        <div className={s.row}>
          <button
            className={s.secondary}
            disabled={busy || page === 0}
            onClick={() => change(scope, page - 1, filter)}
          >
            Previous
          </button>
          Page {page + 1}
          <button
            className={s.secondary}
            disabled={busy || !result.hasMore}
            onClick={() => change(scope, page + 1, filter)}
          >
            Next
          </button>
        </div>
      )}
      <p className={s.privacy}>
        <ShieldCheck size={16} />
        Only you, accounts you approve and authorized platform administrators
        can view your records. Share materials only with permission.
      </p>
      {edit && (
        <Editor
          activity={edit === "new" ? undefined : edit}
          onClose={() => setEdit(null)}
          onSave={save}
        />
      )}
      {preview && <Media value={preview} onClose={() => setPreview(null)} />}
      {code && (
        <Modal title="My archive code" onClose={() => setCode("")}>
          <p className={s.hint}>
            Give this code to an activity owner to receive access. It cannot be
            used to sign in or open your own activities.
          </p>
          <input
            className={s.code}
            readOnly
            aria-label="My archive code"
            value={code}
            onFocus={(e) => e.target.select()}
          />
          <button
            className={s.primary}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(code);
                setCode("");
                setStatus("Archive code copied.");
              } catch {
                document
                  .querySelector<HTMLInputElement>(
                    "input[aria-label='My archive code']",
                  )
                  ?.select();
              }
            }}
          >
            Copy code
          </button>
        </Modal>
      )}
    </>
  );
}
