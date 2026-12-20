"use client";

import { LoaderCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  getDesignatedAccountAccessStatus,
  setDesignatedAccountAccess,
} from "@/lib/supabase/account-moderation";

export function AccountAccessConsole({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [suspended, setSuspended] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const loading = suspended === null && !message;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    let active = true;
    void getDesignatedAccountAccessStatus()
      .then((state) => {
        if (active) setSuspended(state.suspended);
      })
      .catch((caught) => {
        if (active)
          setMessage(caught instanceof Error ? caught.message : "Account access control is unavailable.");
      });
    return () => {
      active = false;
      element.close();
    };
  }, []);

  async function onChange(next: boolean) {
    if (busy || suspended === null) return;
    setBusy(true);
    setMessage("");
    try {
      const state = await setDesignatedAccountAccess(next);
      setSuspended(state.suspended);
      setMessage(state.suspended ? "Account access is suspended." : "Account access has been restored.");
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Account access could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  const stream = [
    "01001000 01100001 01110010 01101101 01101111 01101110 01101001 01111010 01100101",
    "ACCESS::CONTROL  AUTH::VERIFIED  POLICY::REVERSIBLE",
    "01100001 01100011 01100011 01100101 01110011 01110011 00101101 01101100 01101111 01100011 01101011",
    "SUPABASE::AUTH  SESSION::REVOKE  AUDIT::WRITE",
  ];
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto h-dvh max-h-none w-full max-w-none bg-[#020617]/95 p-5 text-blue-100 open:grid open:place-items-center"
      aria-label="Account access control"
    >
      <div className="account-access-code-rain" aria-hidden="true">
        {Array.from({ length: 11 }, (_, index) => (
          <span
            key={index}
            className="account-access-code-stream"
            style={{ left: `${index * 10 + 2}%`, animationDelay: `${-index * 1.15}s` }}
          >
            {stream[index % stream.length]}
            <br />
            {stream[(index + 1) % stream.length]}
            <br />
            {stream[(index + 2) % stream.length]}
          </span>
        ))}
      </div>
      <section className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-blue-400/45 bg-[#06112b]/95 shadow-[0_0_80px_rgba(37,99,235,.32)]">
        <div className="flex items-center justify-between border-b border-blue-300/25 bg-blue-500/10 px-5 py-3 font-mono text-[10px] font-bold tracking-[.2em] text-blue-200">
          <span>ECONMIND // ACCOUNT ACCESS CONSOLE</span>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded p-1 text-blue-100 hover:bg-blue-300/15"
            aria-label="Close account access control"
          >
            <X size={16} />
          </button>
        </div>
        <div className="p-6 sm:p-8">
          <p className="font-mono text-[10px] font-bold tracking-[.22em] text-cyan-300">
            DESIGNATED ACCOUNT · REVERSIBLE CONTROL
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-[-.04em] text-white">
            {loading
              ? "Checking access state…"
              : suspended === null
                ? "Access unavailable"
                : suspended
                  ? "Access suspended"
                  : "Access active"}
          </h2>
          <p className="mt-3 max-w-lg text-sm leading-6 text-blue-100/75">
            This control affects the designated account only. Every change is recorded and can be reversed
            here.
          </p>
          <div className="mt-6 rounded-xl border border-blue-300/25 bg-black/30 p-4 font-mono text-xs leading-6 text-blue-200">
            <p>&gt; identity: designated account</p>
            <p>
              &gt; status:{" "}
              {loading ? "QUERYING" : suspended === null ? "UNKNOWN" : suspended ? "SUSPENDED" : "ACTIVE"}
            </p>
            <p>&gt; audit trail: ENABLED</p>
          </div>
          {message && (
            <p
              role="status"
              className="mt-4 rounded-lg border border-blue-300/25 bg-blue-400/10 px-4 py-3 text-sm text-blue-100"
            >
              {message}
            </p>
          )}
          <div className="mt-7 flex flex-wrap gap-3">
            {loading ? (
              <span className="inline-flex items-center gap-2 rounded-lg border border-blue-300/30 px-4 py-2.5 text-sm font-semibold text-blue-100">
                <LoaderCircle className="animate-spin" size={16} /> Checking…
              </span>
            ) : suspended === null ? null : suspended ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onChange(false)}
                className="rounded-lg bg-cyan-300 px-4 py-2.5 text-sm font-bold text-[#06112b] hover:bg-cyan-200 disabled:opacity-50"
              >
                {busy ? "Restoring…" : "Restore account access"}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onChange(true)}
                className="rounded-lg border border-blue-300/45 bg-blue-500/20 px-4 py-2.5 text-sm font-bold text-blue-50 hover:bg-blue-500/30 disabled:opacity-50"
              >
                {busy ? "Suspending…" : "Suspend account access"}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-lg border border-blue-300/25 px-4 py-2.5 text-sm font-semibold text-blue-100 hover:bg-blue-300/10"
            >
              Close
            </button>
          </div>
        </div>
      </section>
    </dialog>
  );
}
