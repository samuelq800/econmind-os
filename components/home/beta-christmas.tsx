"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useBetaSelected } from "@/components/layout/beta-edition-switch";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const episodeSha256 = "af75d6030c2a85b051539e8b1b83e9b37283bebc743f3eebde08c2f06a58835d";
const start = Date.parse("2026-12-19T00:00:00+08:00");
const end = Date.parse("2026-12-27T00:00:00+08:00");

async function sha256(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

// A public feature flag only enables the existing same-origin Beta transport.
// Credentials stay in this component. No holiday code or private assets ship in Pages.
export function BetaChristmas({ children }: { children: ReactNode }) {
  const { user, loading, viewerLoading, viewerAccess, roleLoading, profileError } = useAuth();
  const account = process.env.NEXT_PUBLIC_ECONMIND_BETA_CHRISTMAS === "true" &&
    !loading && !viewerLoading && !viewerAccess && !roleLoading && !profileError &&
    user?.is_anonymous === false ? user.id : null;
  const selected = useBetaSelected(account);
  return selected && account ? <AuthorizedEpisode key={account} account={account}>{children}</AuthorizedEpisode> : <>{children}</>;
}

function AuthorizedEpisode({ account, children }: { account: string; children: ReactNode }) {
  const [page, setPage] = useState<string | null>(null);
  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client || !crypto.subtle || Date.now() < start || Date.now() >= end) return;
    const guard = new AbortController();
    const { signal } = guard;
    let pending = false;
    let opened = false;
    let timer = 0;
    let deadline = 0;
    function drop() {
      guard.abort();
      window.clearTimeout(timer);
      window.clearTimeout(deadline);
      setPage(null);
    }
    async function read() {
      if (!client || signal.aborted || pending || document.hidden) return;
      pending = true;
      window.clearTimeout(timer);
      try {
        const { data: { session }, error } = await client.auth.getSession();
        if (signal.aborted) return;
        if (error || session?.user.id !== account || session.user.is_anonymous !== false ||
          !session.access_token || Date.now() >= end) return drop();
        const token = session.access_token;
        async function request(check: boolean) {
          const result = await fetch(check ? "/beta/christmas/check" : "/beta/christmas", {
            method: "POST", cache: "no-store", mode: "same-origin", credentials: "omit",
            redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(check ? 8000 : 30000)]),
            headers: { Authorization: "Bearer " + token, "X-EconMind-Account": account },
          });
          if (result.status !== (check ? 204 : 200) ||
            result.headers.get("X-EconMind-Episode") !== episodeSha256) return null;
          return result;
        }
        const response = await request(opened);
        if (signal.aborted) return;
        if (!response) return drop();
        if (!opened) {
          if (response.headers.get("Content-Type") !== "application/octet-stream") return drop();
          const data = await response.arrayBuffer();
          if (data.byteLength !== 15505680 || await sha256(data) !== episodeSha256) return drop();
          // Isolate the device-local wish shelf across account switches. This is not authorization.
          const shelf = await sha256(new TextEncoder().encode("econmind.wishes.v2/" + account).buffer);
          // The payload may have been in transit during a grant or memorial change.
          if (signal.aborted) return;
          if (!await request(true)) return drop();
          const current = await client.auth.getSession();
          if (signal.aborted) return;
          if (current.error || current.data.session?.user.id !== account ||
            current.data.session.user.is_anonymous !== false || current.data.session.access_token !== token ||
            document.hidden || Date.now() >= end) return drop();
          opened = true;
          setPage(new TextDecoder("utf-8", { fatal: true }).decode(data).replace("__PRIVATE_WISH_SHELF__", shelf));
        }
        timer = window.setTimeout(read, 30000);
      } catch {
        if (!signal.aborted) drop();
      } finally {
        pending = false;
      }
    }
    function visible() {
      if (!document.hidden) {
        if (Date.now() >= end) drop();
        else void read();
      }
    }
    deadline = window.setTimeout(drop, end - Date.now());
    document.addEventListener("visibilitychange", visible);
    void read();
    return () => {
      document.removeEventListener("visibilitychange", visible);
      guard.abort();
      window.clearTimeout(timer);
      window.clearTimeout(deadline);
    };
  }, [account]);

  if (!page) return <>{children}</>;
  return <iframe title="Christmas Wishes" srcDoc={page} allow="camera 'self'; microphone 'none'"
    referrerPolicy="no-referrer" style={{ display: "block", width: "100%", height: "100svh", border: 0 }} />;
}
