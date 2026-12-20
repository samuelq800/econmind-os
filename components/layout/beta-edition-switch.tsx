"use client";

import { useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const editionChanged = "econmind-beta-edition-changed";

type Edition = "public" | "beta";
type VerifiedEdition = { userId: string; edition: Edition };

function preference(userId: string, edition?: Edition): Edition {
  const key = `econmind.edition.${userId}`;
  try {
    if (edition === "beta") sessionStorage.setItem(key, edition);
    if (edition === "public") sessionStorage.removeItem(key);
    if (edition) window.dispatchEvent(new Event(editionChanged));
    return sessionStorage.getItem(key) === "beta" ? "beta" : "public";
  } catch {
    return "public";
  }
}

async function verifyBetaAccess(userId: string, signal: AbortSignal) {
  try {
    const client = getSupabaseBrowserClient();
    if (!client) return false;
    const { data: { session }, error } = await client.auth.getSession();
    if (error || session?.user.id !== userId || signal.aborted) return false;
    const result = await client.rpc("has_econmind_beta_access").abortSignal(signal);
    return !result.error && result.data === true;
  } catch {
    return false;
  }
}

// The menu preference is not an entitlement. Revalidate it under the active
// session, and revoke the mounted experience immediately when leaving Beta.
export function useSelectedBeta(userId: string | undefined) {
  const [previousUserId, setPreviousUserId] = useState(userId);
  const [verifiedUser, setVerifiedUser] = useState<string | null>(null);
  if (previousUserId !== userId) {
    setPreviousUserId(userId);
    setVerifiedUser(null);
  }

  useEffect(() => {
    if (!userId) return;
    let pending: AbortController | undefined;
    let active = true;
    async function refresh() {
      if (!active || !userId) return;
      pending?.abort();
      if (preference(userId) !== "beta") {
        setVerifiedUser(null);
        return;
      }
      const request = new AbortController();
      pending = request;
      const timeout = window.setTimeout(() => {
        if (active && pending === request && !request.signal.aborted) {
          request.abort();
          setVerifiedUser(null);
        }
      }, 8000);
      try {
        const allowed = await verifyBetaAccess(userId, request.signal);
        if (active && !request.signal.aborted)
          setVerifiedUser(allowed && preference(userId) === "beta" ? userId : null);
      } finally {
        window.clearTimeout(timeout);
      }
    }
    const onVisible = () => { if (!document.hidden) void refresh(); };
    window.addEventListener(editionChanged, refresh);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onVisible, 15000);
    queueMicrotask(() => void refresh());
    return () => {
      active = false;
      pending?.abort();
      window.clearInterval(timer);
      window.removeEventListener(editionChanged, refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId]);

  return Boolean(userId && verifiedUser === userId);
}

export function useBetaEdition(userId: string | undefined, menuOpen: boolean) {
  const [previousUserId, setPreviousUserId] = useState(userId);
  const [verified, setVerified] = useState<VerifiedEdition | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);

  if (previousUserId !== userId) {
    setPreviousUserId(userId);
    setVerified(null);
    setBusy(false);
  }

  useEffect(() => {
    if (!userId) return;
    let active = true;

    // This preference only selects the shell label after server verification.
    async function restore() {
      if (!active || !userId || (!menuOpen && preference(userId) !== "beta")) return;
      const request = new AbortController();
      pending.current?.abort();
      pending.current = request;
      const allowed = await verifyBetaAccess(userId, request.signal);
      if (!active || request.signal.aborted) return;
      pending.current = null;
      setBusy(false);
      setVerified(allowed ? { userId, edition: preference(userId) } : null);
    }

    void restore();
    const onVisible = () => {
      if (!document.hidden) void restore();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      pending.current?.abort();
      pending.current = null;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, menuOpen]);

  const current = userId && verified?.userId === userId ? verified : null;

  async function toggle() {
    if (!current || busy) return;
    const { userId, edition } = current;
    if (edition === "beta") {
      preference(userId, "public");
      setVerified({ userId, edition: "public" });
      return;
    }

    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    const allowed = await verifyBetaAccess(userId, request.signal);
    if (request.signal.aborted) return;

    pending.current = null;
    setBusy(false);
    if (!allowed) {
      setVerified(null);
      return;
    }
    preference(userId, "beta");
    setVerified({ userId, edition: "beta" });
  }

  return {
    available: current !== null,
    enabled: current?.edition === "beta",
    busy,
    toggle,
  };
}

export function BetaEditionSwitch({ available, enabled, busy, toggle }: ReturnType<typeof useBetaEdition>) {
  if (!available) return null;
  return (
    <div className="py-1">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        disabled={busy}
        onClick={() => void toggle()}
        className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-semibold hover:bg-[var(--surface-subtle)] disabled:opacity-50"
      >
        <span>Beta edition</span>
        <span aria-hidden="true" className="text-[var(--ink-muted)]">{enabled ? "On" : "Off"}</span>
      </button>
      {enabled && <p className="px-3 pb-1 text-[11px] text-[var(--ink-muted)]">No Beta releases yet.</p>}
    </div>
  );
}
