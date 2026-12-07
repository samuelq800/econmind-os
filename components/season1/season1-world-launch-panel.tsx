"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  getSeason1LaunchStatus, recordSeason1LaunchDecision, type Season1LaunchStatus,
} from "@/lib/supabase/season1-world-launch";

export function Season1WorldLaunchPanel({ refreshKey }: { refreshKey: number }) {
  const [status, setStatus] = useState<Season1LaunchStatus | null>();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void getSeason1LaunchStatus().then(
      (value) => { if (active) setStatus(value); },
      () => { if (active) setStatus(null); },
    );
    return () => { active = false; };
  }, [refreshKey]);

  async function record() {
    if (busy || !confirm || status?.state !== "ready") return;
    setBusy(true);
    setNotice("");
    try {
      setStatus(await recordSeason1LaunchDecision(status));
      setNotice("Administrator decision recorded. No runtime controls were changed.");
    } catch {
      setStatus(null);
      setNotice("The decision could not be confirmed. Refresh status before retrying.");
    } finally {
      setConfirm(false);
      setBusy(false);
    }
  }

  const heading = status === undefined ? "Checking…" : status === null ? "Check unavailable" :
    status.state === "missing" ? "No verified launch check" :
    status.state === "stale" ? "Launch check expired" :
    status.state === "blocked" ? "Launch checks have not passed" :
    status.state === "recorded" ? "Administrator decision recorded" : "Ready for administrator decision";
  return (
    <section className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6" aria-labelledby="world-launch-title">
      <h2 id="world-launch-title" className="text-lg font-bold">Season launch decision</h2>
      <p className="mt-2 text-sm font-semibold" role="status">{heading}</p>
      <p className="mt-2 text-sm text-[var(--ink-muted)]">
        A platform administrator can record the decision after automated checks pass. This does not start the clock, open player entry, or change permissions.
      </p>
      {status && status.state !== "missing" && <>
        <p className="mt-3 text-sm">World {status.worldId} · Evidence checked {new Date(status.checkedAt).toLocaleString("en-GB", { timeZone: "UTC" })} UTC</p>
        <ul className="mt-2 space-y-1 text-sm">
          <li>Database connection: {status.databaseConnected ? "Verified" : "Not verified"}</li>
          <li>Opening package: {status.openingVerified ? "Verified" : "Not verified"}</li>
          <li>Runtime permissions: {status.runtimeAuthorized ? "Verified" : "Not verified"}</li>
        </ul>
      </>}
      {status?.state === "ready" && <div className="mt-4 flex flex-wrap gap-2">
        {!confirm ? <Button variant="secondary" onClick={() => setConfirm(true)}>Review launch decision</Button> : <>
          <Button disabled={busy} onClick={() => void record()}>{busy ? "Recording…" : "Record decision for this candidate"}</Button>
          <Button variant="secondary" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Button>
        </>}
      </div>}
      {notice && <p className="mt-3 text-sm" role="status">{notice}</p>}
    </section>
  );
}
