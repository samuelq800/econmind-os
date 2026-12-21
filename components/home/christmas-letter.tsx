"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarPlus, Mail, MailCheck, Snowflake, X } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import {
  letterRequest,
  rememberChristmas,
  type Letter,
} from "@/lib/christmas-parcel";
import { withBasePath } from "@/lib/base-path";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function LetterDesk({
  owner,
  arrival,
  letter,
  error,
  retry,
  update,
  close,
  drive,
  onShare,
}: {
  owner?: string;
  arrival: boolean;
  letter: Letter | null;
  error: boolean;
  retry: () => void;
  update: (letter: Letter) => void;
  close: () => void;
  drive: () => void;
  onShare?: () => void;
}) {
  const { openAuth, viewerAccess } = useAuth();
  const modal = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [erase, setErase] = useState(false);
  const sealed = letter?.sealed;
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => {
      request.current?.abort();
      dialog.close();
    };
  }, []);
  async function submit(remove = false) {
    if (
      !owner ||
      !letter ||
      busy ||
      request.current ||
      (!remove && !draft.trim())
    )
      return;
    const req = new AbortController();
    request.current = req;
    setBusy(true);
    setStatus("");
    try {
      const signal = AbortSignal.any([req.signal, AbortSignal.timeout(12000)]);
      if (remove) {
        const result = await getSupabaseBrowserClient()
          ?.rpc("erase_christmas_letter_2026")
          .abortSignal(signal);
        if (result?.error || result?.data !== true)
          throw new Error("Unavailable");
        if (!req.signal.aborted) {
          update({ ...letter, sealed: false, message: null });
          setErase(false);
          setDraft("");
        }
      } else {
        const receipt = await letterRequest(
          owner,
          signal,
          "seal",
          draft.trim(),
        );
        if (!req.signal.aborted) {
          update(receipt);
          setDraft("");
        }
      }
    } catch (e) {
      if (req.signal.aborted) return;
      if ((e as { code?: string })?.code === "23505") {
        retry();
        setStatus("A wish is already sealed for this account.");
      } else
        setStatus(
          "We couldn’t confirm that. Your gift is still here. Please try again.",
        );
    } finally {
      request.current = null;
      if (!req.signal.aborted) setBusy(false);
    }
  }
  return (
    <dialog
      ref={modal}
      className="post-desk"
      lang="en"
      aria-labelledby="letter-heading"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <article>
        <button
          className="post-close"
          type="button"
          aria-label="Back to the tree"
          onClick={close}
        >
          <X size={19} />
        </button>
        <div className="post-mark">
          <span>ECONMIND · CHRISTMAS POST</span>
          <Snowflake size={24} />
        </div>
        <div
          className="post-seal"
          key={sealed ? "sealed" : "open"}
          data-sealed={!!sealed}
          aria-hidden="true"
        >
          {sealed ? <MailCheck size={28} /> : <Mail size={28} />}
        </div>
        <h2 id="letter-heading">
          {sealed
            ? arrival
              ? "A letter came for you"
              : "Your wish is sealed"
            : arrival
              ? "One wish before we go"
              : "A letter to your future self"}
        </h2>
        {!owner ? (
          <>
            <p>
              {arrival
                ? "There’s a parcel with your name on it. Sign in to open your saved wish or make one now."
                : "Seal a private wish today. On December 25, the red truck will bring it back with a tiny music box for your desktop."}
            </p>
            {viewerAccess ? (
              <p>Leave viewing mode to use your own account.</p>
            ) : (
              <button
                className="post-primary"
                onClick={() => {
                  rememberChristmas(arrival ? "arrival" : "wish");
                  close();
                  openAuth("sign-in");
                }}
              >
                Sign in with EconMind
              </button>
            )}
          </>
        ) : !letter ? (
          error ? (
            <>
              <p role="alert">
                We couldn’t reach your private letters. Nothing was sent.
              </p>
              <button className="post-primary" onClick={retry}>
                Try again
              </button>
            </>
          ) : (
            <p role="status">Looking for your envelope…</p>
          )
        ) : sealed ? (
          <>
            <p>
              {arrival
                ? "The last box on the truck holds your wish and a little music for the road."
                : "Look for the red truck from December 25 through January 1, Beijing time. Sign in with this account to open your letter and keep the music box."}
            </p>
            {!arrival && (
              <a
                className="post-primary"
                href={withBasePath("/christmas-2026.ics")}
                download
              >
                <CalendarPlus size={16} /> Save the date
              </a>
            )}
            {erase ? (
              <div className="post-erase">
                <p>Erase your private wish? Your gift stays yours.</p>
                <button disabled={busy} onClick={() => void submit(true)}>
                  Erase wish
                </button>
                <button disabled={busy} onClick={() => setErase(false)}>
                  Keep it
                </button>
              </div>
            ) : (
              !arrival && (
                <button className="post-quiet" onClick={() => setErase(true)}>
                  Erase my wish
                </button>
              )
            )}
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <p className="post-promise">
              {arrival
                ? "Write a few words to ride with the last gift."
                : "On December 25, the red truck will bring back your words and a music box to keep."}
            </p>
            <label htmlFor="private-letter">
              What’s one thing you’re hoping for?
            </label>
            <textarea
              id="private-letter"
              value={draft}
              maxLength={120}
              disabled={busy}
              placeholder="This Christmas, I wish…"
              dir="auto"
              onChange={(e) => setDraft(e.target.value)}
              aria-describedby="post-privacy"
            />
            <div className="post-count">
              <small id="post-privacy">
                Only you can read this. Never posted to the board.
              </small>
              <small>{draft.length}/120</small>
            </div>
            <button className="post-primary" disabled={busy || !draft.trim()}>
              {busy
                ? "Sealing…"
                : arrival
                  ? "Seal my wish & start delivery"
                  : "Seal my wish"}
            </button>
          </form>
        )}
        <p role="status" aria-live="polite">
          {status}
        </p>
        {arrival ? (
          <button
            className={sealed ? "post-primary" : "post-quiet"}
            disabled={busy}
            onClick={drive}
          >
            {sealed ? "Bring me my gift" : "Continue without a wish"}
          </button>
        ) : (
          <button className="post-quiet" onClick={close}>
            Back to the tree
          </button>
        )}
        {sealed && !erase && !arrival && onShare && (
          <button className="post-quiet post-note" onClick={onShare}>
            Write a separate public wish
          </button>
        )}
        <footer>
          {!arrival && (
            <>
              Opens Dec 25 at 00:00 · UTC+8. <br />
            </>
          )}
          Letters are cleared after Jan 1. Collected charms stay.
        </footer>
      </article>
    </dialog>
  );
}
