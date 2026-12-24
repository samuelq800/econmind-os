"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  getSeason1LaunchStatus, recordSeason1LaunchDecision, type Season1LaunchStatus,
} from "@/lib/supabase/season1-world-launch";

type LaunchReview = { refreshKey: number; status: Season1LaunchStatus };

export function isCurrentLaunchReview(
  review: LaunchReview | null,
  refreshKey: number,
  status: Season1LaunchStatus | null | undefined,
): boolean {
  return review !== null && review.refreshKey === refreshKey &&
    review.status === status && status?.state === "ready";
}

export function Season1WorldLaunchPanel({ refreshKey }: { refreshKey: number }) {
  const [loaded, setLoaded] = useState<{ refreshKey: number; status: Season1LaunchStatus | null }>();
  const [review, setReview] = useState<LaunchReview | null>(null);
  const status = loaded?.refreshKey === refreshKey ? loaded.status : undefined;
  const confirm = isCurrentLaunchReview(review, refreshKey, status);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ refreshKey: number; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    void getSeason1LaunchStatus().then(
      (value) => { if (active) setLoaded({ refreshKey, status: value }); },
      () => { if (active) setLoaded({ refreshKey, status: null }); },
    );
    return () => { active = false; };
  }, [refreshKey]);

  async function record() {
    if (busy || !confirm || status?.state !== "ready") return;
    setBusy(true);
    setNotice(null);
    try {
      const saved = await recordSeason1LaunchDecision(status);
      setLoaded((current) => current?.refreshKey === refreshKey ? { refreshKey, status: saved } : current);
      setNotice({ refreshKey, text: "Administrator decision recorded. No runtime controls were changed." });
    } catch {
      setLoaded((current) => current?.refreshKey === refreshKey ? { refreshKey, status: null } : current);
      setNotice({ refreshKey, text: "The decision could not be confirmed. Refresh status before retrying." });
    } finally {
      setReview(null);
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
        {!confirm ? <Button variant="secondary" disabled={busy} onClick={() => setReview({ refreshKey, status })}>Review launch decision</Button> : <>
          <Button disabled={busy} onClick={() => void record()}>{busy ? "Recording…" : "Record decision for this candidate"}</Button>
          <Button variant="secondary" disabled={busy} onClick={() => setReview(null)}>Cancel</Button>
        </>}
      </div>}
      {notice?.refreshKey === refreshKey && <p className="mt-3 text-sm" role="status">{notice.text}</p>}
    </section>
  );
}
