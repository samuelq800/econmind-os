import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Heart, X } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { houseWishes, type Wish } from "@/lib/christmas";

import { isPost, type OwnPost } from "@/lib/christmas-board";
import { rememberChristmas } from "@/lib/christmas-parcel";

export default function WishBoard({
  mine,
  setMine,
  removed,
  reload,
  shared,
  signedIn,
  postReady,
  offline,
  loading,
  wishes,
  update,
  close,
  mode,
  changeMode,
  choose,
  selected,
}: {
  mine: OwnPost | null;
  removed: boolean;
  setMine: (item: OwnPost | null) => void;
  reload: () => void;
  shared: boolean;
  signedIn: boolean;
  postReady: boolean;
  offline: boolean;
  loading: boolean;
  wishes: Wish[];
  update: Dispatch<SetStateAction<Wish[]>>;
  close: () => void;
  mode: "write" | "browse";
  changeMode: (mode: "write" | "browse") => void;
  choose: (wish: Wish | null) => void;
  selected?: string;
}) {
  const { openAuth, viewerAccess } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function withdraw() {
    if (!shared || !signedIn || busy || !mine?.wide || active.current) return;
    const req = new AbortController();
    active.current = req;
    setBusy(true);
    try {
      const result = await getSupabaseBrowserClient()
        ?.rpc("withdraw_member_christmas_wish_2026", { p_id: mine.id })
        .abortSignal(AbortSignal.any([req.signal, AbortSignal.timeout(10000)]));
      if (req.signal.aborted) return;
      if (result?.error || result?.data !== true)
        throw new Error("Unavailable");
      update((rows) => rows.filter((row) => row.id !== mine.id));
      choose(null);
      setMine(null);
      setConfirm(false);
      setStatus("Wish removed.");
      changeMode("browse");
    } catch {
      if (!req.signal.aborted)
        setStatus("Could not confirm removal. Please try again.");
    } finally {
      active.current = null;
      if (!req.signal.aborted) setBusy(false);
    }
  }
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const visible = [...wishes, ...houseWishes].filter((w) =>
    w.content.toLowerCase().includes(search.trim().toLowerCase()),
  );
  async function submit(id?: string) {
    if (!shared || !signedIn || busy || active.current) return;
    const req = new AbortController();
    active.current = req;
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(10000)]);
    setBusy(true);
    setStatus("");
    try {
      const client = getSupabaseBrowserClient()!;
      if (id) {
        const { data, error } = await client
          .rpc(
            postReady
              ? "heart_member_christmas_wish_2026"
              : "heart_christmas_wish",
            {
              p_id: id,
            },
          )
          .abortSignal(signal);
        if (req.signal.aborted) return;
        if (error || typeof data !== "number") throw error;
        update((rows) =>
          rows.map((w) =>
            w.id === id ? { ...w, hearts: data, liked: true } : w,
          ),
        );
      } else {
        const { data, error } = await client
          .rpc(
            postReady
              ? "post_member_christmas_wish_2026"
              : "publish_christmas_wish",
            {
              p_content: draft.trim(),
            },
          )
          .abortSignal(signal);
        if (req.signal.aborted) return;
        if (error?.code === "23505") {
          setStatus("You have already submitted your Christmas wish.");
          reload();
          return;
        }
        if (error || !isPost(data) || (postReady && data.wide !== true))
          throw error;
        if (data.approved !== true) {
          setStatus("Publication was not confirmed. Refresh the board.");
          return;
        }
        update((rows) => [data, ...rows.filter((w) => w.id !== data.id)]);
        setMine(data);
        setStatus(
          postReady
            ? "Published to the member board."
            : "Published to the Beta board.",
        );
        setDraft("");
        setSearch("");
        changeMode("browse");
        choose(data);
      }
    } catch {
      if (!req.signal.aborted)
        setStatus("Could not confirm. Please try again.");
    } finally {
      active.current = null;
      if (!req.signal.aborted) setBusy(false);
    }
  }
  return (
    <section aria-label="Wish board" className="wish-board">
      <div className="wish-tabs">
        {shared && (
          <button
            aria-pressed={mode === "write"}
            onClick={() => changeMode("write")}
          >
            {postReady ? "Public wish" : "Write a wish"}
          </button>
        )}
        <button
          aria-pressed={mode === "browse"}
          onClick={() => changeMode("browse")}
        >
          Choose a wish
        </button>
        <button onClick={close} aria-label="Back to the tree">
          <X size={19} />
        </button>
      </div>
      {mode === "write" ? (
        <>
          {removed ? (
            <p>
              Your public wish was removed. You can still read the board and
              send hearts. Your private letter is separate.
            </p>
          ) : signedIn && shared && mine?.wide ? (
            <>
              <p>
                Your public wish is on the board. It may appear in other
                members’ gifts.
              </p>
              <p className="post-sample" dir="auto">
                {mine.content}
              </p>
              {confirm ? (
                <>
                  <p>
                    Remove this wish and its hearts? You won’t be able to post
                    again this season.
                  </p>
                  <div className="tv-actions">
                    <button
                      className="tv-red"
                      disabled={busy}
                      onClick={() => void withdraw()}
                    >
                      Remove wish
                    </button>
                    <button disabled={busy} onClick={() => setConfirm(false)}>
                      Keep it
                    </button>
                  </div>
                </>
              ) : (
                <div className="tv-actions">
                  <button onClick={() => setConfirm(true)}>
                    Take down my wish
                  </button>
                </div>
              )}
            </>
          ) : signedIn && shared ? (
            <>
              <p id="board-audience">
                {postReady
                  ? "Post one public wish for all signed-in members. It may appear in someone else’s gift. Leave out personal details."
                  : "One wish per account. It appears on the Beta board immediately. Keep personal details out."}
              </p>
              {postReady && mine && !mine.wide && (
                <p>
                  A new post replaces your Beta wish. Your old words stay on the
                  Beta board until you choose to post.
                </p>
              )}
              <textarea
                aria-label="Your public Christmas wish"
                aria-describedby="board-audience"
                placeholder="Wish someone a little joy…"
                maxLength={120}
                disabled={busy}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="tv-actions">
                <button
                  className="tv-red"
                  disabled={busy || loading || !draft.trim()}
                  onClick={() => void submit()}
                >
                  {busy
                    ? "Publishing…"
                    : postReady
                      ? "Publish to members"
                      : "Publish wish"}
                </button>
                <small>{draft.length}/120</small>
              </div>
            </>
          ) : (
            <p>Sign in to share a public wish.</p>
          )}
        </>
      ) : (
        <>
          {postReady && !signedIn && !viewerAccess && (
            <div className="tv-actions">
              <button
                onClick={() => {
                  rememberChristmas("board");
                  close();
                  openAuth("sign-in");
                }}
              >
                Sign in for the member wish board
              </button>
            </div>
          )}
          {offline && (
            <div className="tv-actions">
              <button disabled={loading} onClick={reload}>
                Reload member wishes
              </button>
            </div>
          )}
          <input
            type="search"
            aria-label="Search wishes"
            placeholder="Search wishes"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {!visible.length && <p>No matching wishes.</p>}
          <div className="wish-list">
            {visible.map((w) => (
              <article key={w.id}>
                <button
                  className="wish-select"
                  aria-pressed={selected === w.id}
                  dir="auto"
                  onClick={() => choose(w)}
                >
                  {w.content}
                </button>
                {w.id.startsWith("house-") ? (
                  <small>EconMind OS</small>
                ) : (
                  <button
                    aria-label="Send a heart"
                    aria-pressed={w.liked}
                    disabled={!signedIn || busy || w.liked}
                    onClick={() => void submit(w.id)}
                  >
                    <Heart size={16} fill={w.liked ? "currentColor" : "none"} />{" "}
                    {w.hearts}
                  </button>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      <p role="status">{status}</p>
    </section>
  );
}
