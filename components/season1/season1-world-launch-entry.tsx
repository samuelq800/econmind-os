"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { requireSupabaseBrowserClient } from "@/lib/supabase/client";

type Access = { id: string; result: "allowed" | "denied" | "unavailable" };

export function Season1WorldLaunchEntry() {
  const { user, loading, openAuth } = useAuth();
  const id = user?.id;
  const [access, setAccess] = useState<Access>();

  useEffect(() => {
    if (loading || !id) return;
    let live = true;
    async function checkAccess(userId: string) {
      try {
        const { data, error } = await requireSupabaseBrowserClient()
          .rpc("get_season1_world_launch_access").abortSignal(AbortSignal.timeout(5_000));
        if (live) setAccess({ id: userId, result: error ? "unavailable" : data === true ? "allowed" : "denied" });
      } catch {
        if (live) setAccess({ id: userId, result: "unavailable" });
      }
    }
    void checkAccess(id);
    return () => { live = false; };
  }, [id, loading]);

  const state = id && access?.id === id ? access.result : undefined;
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-bold">World · Season 1 Launch</h1>
      {loading ? <p role="status">Checking your session…</p> : !id ? (
        <button className="mt-4 underline" type="button" onClick={() => openAuth("sign-in")}>
          Sign in with a Season 1 administrator account
        </button>
      ) : !state ? <p role="status">Checking launch access…</p> : state === "allowed" ? (
        <section className="mt-5 rounded-2xl border border-[var(--line)] p-5" aria-label="Season clock">
          <p className="font-semibold" role="status">Official start unavailable</p>
          <p className="mt-2">A registered production clock start is not connected to this entry. No player access or season clock will be changed here.</p>
          <button type="button" className="mt-4 rounded border px-4 py-2 opacity-50" disabled>Start Season 1</button>
        </section>
      ) : <p role="status">{state === "denied" ? "This account cannot operate the Season 1 launch." : "Launch access is unavailable. No action is enabled."}</p>}
    </main>
  );
}
