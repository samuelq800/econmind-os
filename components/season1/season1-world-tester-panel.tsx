"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { findWorldTester, setWorldTester } from "@/lib/supabase/season1-world-control";

export function Season1WorldTesterPanel() {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof findWorldTester>>>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !query.trim()) return;
    setBusy(true);
    setMessage("");
    setResult(undefined);
    try {
      const account = await findWorldTester(query.trim());
      setResult(account);
      if (!account) setMessage("No active account matched that email.");
    } catch {
      setMessage("The account lookup could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function update() {
    if (!result || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const isTester = await setWorldTester(result.userId, !result.isTester);
      setResult({ ...result, isTester });
      setMessage(isTester ? "Tester added." : "Tester removed.");
    } catch {
      setResult(undefined);
      setMessage("The change could not be confirmed. Search again before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6" aria-labelledby="world-testers">
      <h2 id="world-testers" className="text-lg font-bold">Pilot access</h2>
      <p className="mt-2 text-sm text-[var(--ink-muted)]">Find an active account by its full email address. A tester still needs an assigned World seat.</p>
      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(event) => void search(event)}>
        <label className="grid w-full gap-2 text-sm font-semibold sm:max-w-xs">
          Account email
          <input type="email" required maxLength={254} value={query} disabled={busy}
            onChange={(event) => { setQuery(event.target.value); setResult(undefined); setMessage(""); }}
            className="min-h-10 rounded-lg border border-[var(--line)] bg-[var(--canvas)] px-3" />
        </label>
        <Button type="submit" variant="secondary" disabled={busy}>Find account</Button>
      </form>
      {result && <div className="mt-4 flex flex-wrap items-center gap-3">
        <p className="text-sm">{result.isTester ? "On the tester list" : "Eligible for pilot access"}</p>
        <Button variant={result.isTester ? "secondary" : "primary"} disabled={busy} onClick={() => void update()}>
          {result.isTester ? "Remove tester" : "Add tester"}
        </Button>
      </div>}
      <p className="mt-3 text-sm text-[var(--ink-muted)]" role="status">{message}</p>
    </section>
  );
}
