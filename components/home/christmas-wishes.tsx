import { useState, type Dispatch, type SetStateAction } from "react";
import { Heart, X } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  houseWishes,
  storeLocalWishes,
  wishLabel,
  type Wish,
} from "@/lib/christmas";

export default function WishBoard({
  shared,
  signedIn,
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
  shared: boolean;
  signedIn: boolean;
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
  const { openAuth } = useAuth();
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const local = wishes.filter((w) => w.id.startsWith("local-"));
  const visible = [...wishes, ...houseWishes].filter((w) =>
    w.content.toLowerCase().includes(search.trim().toLowerCase()),
  );
  function saveLocal(removeId?: string) {
    const entry = {
      id: "local-" + (crypto.randomUUID?.() ?? Date.now().toString(36)),
      content: draft.trim(),
      hearts: 0,
      liked: false,
    };
    const rows = removeId
      ? local.filter((w) => w.id !== removeId)
      : [entry, ...local];
    if (rows.length > 30) {
      setStatus("Remove a saved wish before adding another.");
      return;
    }
    try {
      storeLocalWishes(localStorage, rows);
      setStatus(
        removeId ? "Removed from this browser." : "Saved on this browser only.",
      );
    } catch {
      setStatus("Storage unavailable. Changes last until you close this page.");
    }
    update((prev) => [
      ...rows,
      ...prev.filter((w) => !w.id.startsWith("local-")),
    ]);
    if (removeId) {
      if (selected === removeId) choose(null);
    } else {
      setDraft("");
      setSearch("");
      changeMode("browse");
      choose(entry);
    }
  }
  async function submit(id?: string) {
    if (busy) return;
    setBusy(true);
    setStatus("");
    try {
      const client = getSupabaseBrowserClient()!;
      if (id) {
        const { data, error } = await client.rpc("heart_christmas_wish", {
          p_id: id,
        });
        if (error || typeof data !== "number") throw error;
        update((rows) =>
          rows.map((w) =>
            w.id === id ? { ...w, hearts: data, liked: true } : w,
          ),
        );
      } else {
        const { data, error } = await client.rpc("send_christmas_wish", {
          p_content: draft.trim(),
        });
        if (error?.code === "23505") {
          setStatus("You have already submitted your Christmas wish.");
          return;
        }
        if (error || !data?.id || !data.content) throw error;
        if (data.approved === false) {
          setStatus("Your wish was reviewed and was not published.");
          return;
        }
        update((rows) => [data, ...rows.filter((w) => w.id !== data.id)]);
        setStatus(
          data.approved
            ? "Published."
            : "Saved. Only you and reviewers can see it until approved.",
        );
        setDraft("");
        setSearch("");
        changeMode("browse");
        choose(data);
      }
    } catch {
      setStatus("Could not confirm. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Wish board" className="wish-board">
      <div className="wish-tabs">
        <button
          aria-pressed={mode === "write"}
          onClick={() => changeMode("write")}
        >
          Write a wish
        </button>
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
          <p>
            {shared
              ? "One public wish per account, reviewed before posting. Keep personal details out."
              : "Saved only on this browser. Anyone using it can read your wishes."}
          </p>
          <textarea
            aria-label="Your Christmas wish"
            placeholder="Write a wish…"
            maxLength={120}
            disabled={busy}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="tv-actions">
            {shared &&
              (signedIn ? (
                <button
                  className="tv-red"
                  disabled={busy || loading || !draft.trim()}
                  onClick={() => void submit()}
                >
                  Send for review
                </button>
              ) : (
                <button
                  onClick={() => {
                    close();
                    openAuth("sign-in");
                  }}
                >
                  Sign in to share
                </button>
              ))}
            <button
              disabled={busy || !draft.trim()}
              onClick={() => saveLocal()}
            >
              Save on device
            </button>
            <small>{draft.length}/120</small>
          </div>
        </>
      ) : (
        <>
          {offline && (
            <p>Community wishes are unavailable. Reopen the game to retry.</p>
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
                {w.id.startsWith("local-") ? (
                  <button
                    aria-label="Remove local wish"
                    title="Remove local wish"
                    onClick={() => saveLocal(w.id)}
                  >
                    <X size={16} />
                  </button>
                ) : w.approved === null ? (
                  <small>{wishLabel(w)}</small>
                ) : w.id.startsWith("house-") ? (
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
