"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { withBasePath } from "@/lib/base-path";

const TOKEN = "econmind-memorial-tribute-token-v1";
const PAID = "econmind-memorial-tribute-paid-v1";

type CountResult = { count: number; accepting: boolean };

export function MemorialTribute() {
  const [count, setCount] = useState<number | null>(null);
  const [accepting, setAccepting] = useState(true);
  const [open, setOpen] = useState(false);
  const [paid, setPaid] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [justLit, setJustLit] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    const client = getSupabaseBrowserClient();
    if (!client) return;
    try {
      const { data, error } = await client.rpc("get_memorial_tribute_count");
      if (!error && data && Number.isSafeInteger((data as CountResult).count)) {
        setCount((data as CountResult).count);
        setAccepting((data as CountResult).accepting);
      }
    } catch { /* Keep the last confirmed count. */ }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => void refresh(), 0); return () => window.clearTimeout(timer); }, [refresh]);
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = triggerRef.current;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
      if (event.key === "Tab") {
        const dialog = document.getElementById("memorial-tribute-dialog");
        const buttons = Array.from(dialog?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
        if (!buttons.length) return;
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (event.shiftKey && index <= 0) { event.preventDefault(); buttons[buttons.length - 1]?.focus(); }
        else if (!event.shiftKey && index === buttons.length - 1) { event.preventDefault(); buttons[0]?.focus(); }
      }
    };
    document.addEventListener("keydown", keydown);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", keydown); trigger?.focus(); };
  }, [open]);

  function show() {
    try { setPaid(localStorage.getItem(PAID) === "yes"); } catch { setPaid(false); }
    setJustLit(false); setError(""); setOpen(true); void refresh();
  }

  async function light() {
    if (inFlight.current) return;
    const client = getSupabaseBrowserClient();
    if (!client) { setError("Unable to connect. Please try again."); return; }
    let token: string;
    try {
      token = localStorage.getItem(TOKEN) || crypto.randomUUID();
      localStorage.setItem(TOKEN, token);
    } catch { setError("Your browser could not save your tribute. Please enable site storage and try again."); return; }
    inFlight.current = true; setPending(true); setError("");
    try {
      const { data, error: requestError } = await client.rpc("light_memorial_candle", { p_token: token });
      if (requestError || !data?.recorded || !Number.isSafeInteger(data.count)) {
        if (data?.reason === "closed") { setAccepting(false); setError("Tributes are no longer being accepted."); }
        else setError("Your tribute could not be recorded. Please try again.");
        return;
      }
      // A lost response can safely be retried with the same stored token.
      localStorage.setItem(PAID, "yes");
      setCount(data.count); setJustLit(true); setPaid(true);
    } catch { setError("Your tribute could not be recorded. Please try again."); }
    finally { inFlight.current = false; setPending(false); }
  }

  return <>
    <div className="tribute-entry">
      <button ref={triggerRef} className="memorial-button memorial-button-primary tribute-entry-button" onClick={show}>Pay Tribute</button>
      <a href={withBasePath("/images/memorial/econmind-remembrance-letter.pdf")} target="_blank" rel="noopener noreferrer">Read Our Letter ↗</a>
    </div>
    {count !== null && <p className="tribute-count">{count.toLocaleString()} candles lit in remembrance.</p>}
    {open && createPortal(
      <div id="memorial-tribute-dialog" role="dialog" aria-modal="true" aria-labelledby="tribute-title" className={`tribute-overlay ${paid ? "is-lit" : ""} ${justLit ? "is-igniting" : ""}`}>
        <button ref={closeRef} className="tribute-close" aria-label="Close tribute" onClick={() => setOpen(false)}>×</button>
        <p className="tribute-overline">ECONMIND · IN MEMORIAM</p>
        <div className="tribute-center">
          <div className="tribute-candle-scene" aria-hidden="true">
            <div className="tribute-glow" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="tribute-candle" src={withBasePath("/images/memorial/candle.png")} alt="" />
            <div className="tribute-flame"><svg viewBox="0 0 30 70" aria-hidden="true"><defs><radialGradient id="tribute-flame-gradient" cx="50%" cy="76%" r="70%"><stop offset="0%" stopColor="#fffdf0"/><stop offset="36%" stopColor="#fff2cb"/><stop offset="72%" stopColor="#e7c889"/><stop offset="100%" stopColor="#c8a675" stopOpacity=".15"/></radialGradient></defs><path className="tribute-flame-shape" fill="url(#tribute-flame-gradient)" d="M15 1 C16 12 25 22 27 36 C30 54 24 67 15 68 C6 67 1 55 3 40 C4 25 12 12 15 1Z"/><path fill="#fffbea" opacity=".8" d="M15 36 C19 45 20 50 19 57 C18 62 12 62 11 57 C10 51 12 44 15 36Z"/></svg></div>
          </div>
          <h2 id="tribute-title">A Light in Remembrance</h2>
          <p className="tribute-subtitle">For Warren E. Buffett, 1930–2026.</p>
          <div className="tribute-result" aria-live="polite">
            {paid && <><p>In remembrance.</p><p>May his wisdom live on.</p><small>Your tribute has been paid.</small></>}
          </div>
          {!paid && <button className="tribute-light" disabled={pending || !accepting} onClick={() => void light()}>{pending ? "Lighting…" : "Light a Candle"}</button>}
          {error && <p role="alert" className="tribute-error">{error}</p>}
          {!accepting && !paid && !error && <p className="tribute-error">Tributes are no longer being accepted.</p>}
        </div>
      </div>, document.body)}
  </>;
}
