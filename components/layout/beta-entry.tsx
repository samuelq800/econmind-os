"use client";

import { useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const betaEnabled = process.env.NEXT_PUBLIC_ECONMIND_BETA_ENTRY === "true";

async function requestBetaSession(check: boolean, userId: string, signal?: AbortSignal) {
  const client = getSupabaseBrowserClient();
  const result = await client?.auth.getSession();
  const session = result?.data.session;
  if (result?.error || session?.user.id !== userId) return false;

  const response = await fetch(check ? "/beta/session?check=1" : "/beta/session", {
    method: "POST",
    cache: "no-store",
    headers: { Authorization: `Bearer ${session.access_token}` },
    signal,
  });
  return response.status === 204;
}

export function BetaEntry({ userId }: { userId: string }) {
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!betaEnabled) return;
    const request = new AbortController();
    void requestBetaSession(true, userId, request.signal).then((allowed) => {
      if (!request.signal.aborted) setVerified(allowed);
    }).catch(() => {
      if (!request.signal.aborted) setVerified(false);
    });
    return () => { request.abort(); pending.current?.abort(); };
  }, [userId]);

  if (!verified) return null;

  async function open() {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setError(false);
    try {
      const allowed = await requestBetaSession(false, userId, request.signal);
      if (request.signal.aborted) return;
      if (allowed) {
        // The separate server handles this document request, not the Next router.
        window.location.assign(new URL("/beta", window.location.origin));
        return;
      }
      setError(true);
    } catch {
      if (!request.signal.aborted) setError(true);
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }

  return <>
    <button type="button" onClick={() => void open()} disabled={busy} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]">
      Open Beta
    </button>
    {error && <p role="alert" className="px-3 text-xs text-[var(--ink-muted)]">Beta is unavailable.</p>}
  </>;
}
