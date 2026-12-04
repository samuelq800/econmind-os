"use client";

import { Clock3, Globe2, LockKeyhole, Pause, Play, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { getSeason1Opening, setSeason1Opening, type Season1Opening } from "@/lib/supabase/season1";
import { getWorldEntryControl, setWorldEntryControl, type WorldEntryControl } from "@/lib/supabase/season1-world-control";
import { Season1WorldLaunchPanel } from "./season1-world-launch-panel";
import { Season1WorldTesterPanel } from "./season1-world-tester-panel";

const utc = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "medium", timeZone: "UTC",
});
const labels = { preparing: "Preparing", open: "Open", paused: "Paused" } as const;
type Change = "open" | "paused";

export function Season1WorldAdmin() {
  const { user, loading, roleLoading, worldSupervisor, openAuth } = useAuth();
  if (loading || roleLoading) return <p className="mx-auto max-w-5xl p-8" role="status">Checking administrator access…</p>;
  if (!user || !worldSupervisor) return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <LockKeyhole aria-hidden="true" className="text-[var(--accent)]" />
      <h1 className="mt-4 text-2xl font-bold">World administration</h1>
      <p className="mt-2 text-[var(--ink-muted)]">Platform administrator access is required.</p>
      {!user && <Button className="mt-5" onClick={() => openAuth("sign-in")}>Sign in</Button>}
    </main>
  );
  return <WorldControls key={user.id} />;
}

function WorldControls() {
  const [entry, setEntry] = useState<WorldEntryControl | null>();
  const [opening, setOpening] = useState<Season1Opening | null>();
  const [opensAt, setOpensAt] = useState("");
  const [request, setRequest] = useState<Change | null>(null);
  const [refreshKey, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void getWorldEntryControl().then(
      (value) => { if (active) setEntry(value); },
      () => { if (active) setEntry(null); },
    );
    void getSeason1Opening().then(
      (value) => {
        if (!active) return;
        if (!value || !Number.isFinite(Date.parse(value.opensAt))) {
          setOpening(null);
          return;
        }
        setOpening(value);
        setOpensAt(new Date(value.opensAt).toISOString().slice(0, 16));
      },
      () => { if (active) setOpening(null); },
    );
    return () => { active = false; };
  }, [refreshKey]);

  async function changeEntry() {
    if (!request || !entry || busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const saved = await setWorldEntryControl(request, entry.revision);
      setEntry(saved);
      setNotice(saved.state === "open" ? "Player entry opened." : "Player entry paused.");
    } catch {
      setEntry(null);
      setError("The change could not be confirmed. Refresh the status before trying again.");
    } finally {
      setRequest(null);
      setBusy(false);
    }
  }

  async function saveOpening(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = new Date(opensAt + "Z");
    if (busy || !opening || !Number.isFinite(date.getTime())) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const updated = await setSeason1Opening(date.toISOString());
      setOpening(updated);
      setNotice("Team lobby opening time saved.");
    } catch {
      setOpening(null);
      setError("The lobby schedule could not be confirmed. Refresh the status before trying again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-6">
        <div>
          <p className="text-sm font-semibold text-[var(--accent)]">EconMind World · Season 1</p>
          <h1 className="mt-2 font-serif text-4xl tracking-tight sm:text-5xl">World administration</h1>
        </div>
        <Button variant="secondary" disabled={busy} onClick={() => {
          setEntry(undefined);
          setOpening(undefined);
          setRequest(null);
          setError("");
          setNotice("");
          refresh((value) => value + 1);
        }}>
          <RefreshCw size={16} aria-hidden="true" /> Refresh status
        </Button>
      </header>

      {notice && <p className="mt-5 text-sm font-semibold text-[var(--accent)]" role="status">{notice}</p>}
      {error && <p className="mt-5 text-sm text-[var(--red)]" role="alert">{error}</p>}

      <div className="mt-7 grid items-start gap-5 md:grid-cols-[1.35fr_1fr]">
        <section className="rounded-2xl bg-[#142219] p-6 text-[#f4f5ea] sm:p-8" aria-labelledby="world-entry-title">
          <Globe2 size={23} aria-hidden="true" className="text-[#d2de9c]" />
          <h2 id="world-entry-title" className="mt-4 text-xl font-semibold">World player entry</h2>
          <p className="mt-2 font-serif text-4xl tracking-tight">{entry ? labels[entry.state] : entry === null ? "Unavailable" : "Checking…"}</p>
          {entry && <p className="mt-2 text-sm text-[#d2ddcf]">Last changed <time dateTime={entry.changedAt}>{utc.format(new Date(entry.changedAt))} UTC</time></p>}
          <p className="mt-4 max-w-sm text-sm leading-6 text-[#d2ddcf]">Controls office access from My Team. Players can still prepare in the Team Lobby and explore the public map.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy || !entry || entry.state === "open"} onClick={() => setRequest("open")}>
              <Play size={15} aria-hidden="true" /> Open player entry
            </Button>
            <Button variant="secondary" disabled={busy || entry?.state !== "open"} onClick={() => setRequest("paused")}>
              <Pause size={15} aria-hidden="true" /> Pause player entry
            </Button>
          </div>
          {request && <div className="mt-5 rounded-xl border border-[#5d6e57] p-4">
            <p className="text-sm">{request === "open"
              ? "Open the My Team office entry for approved testers with an assigned seat?"
              : "Close the My Team office entry for all players?"}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => void changeEntry()}>{busy ? "Saving…" : request === "open" ? "Confirm opening" : "Confirm pause"}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => setRequest(null)}>Cancel</Button>
            </div>
          </div>}
        </section>

        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6" aria-labelledby="world-lobby-title">
          <Clock3 size={20} aria-hidden="true" className="text-[var(--accent)]" />
          <h2 id="world-lobby-title" className="mt-3 text-lg font-bold">Team Lobby schedule</h2>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">{opening ? (opening.isOpen ? "The lobby is open." : "The lobby is scheduled to open.") : opening === null ? "The schedule is unavailable." : "Checking the schedule…"}</p>
          <form className="mt-5 grid gap-3" onSubmit={(event) => void saveOpening(event)}>
            <label className="grid gap-2 text-sm font-semibold">
              Opening time (UTC)
              <input type="datetime-local" required disabled={!opening || busy} value={opensAt}
                onChange={(event) => setOpensAt(event.target.value)}
                className="min-h-10 rounded-lg border border-[var(--line)] bg-[var(--canvas)] px-3 text-sm" />
            </label>
            <Button className="justify-self-start" type="submit" disabled={!opening || busy || !opensAt}>Save lobby schedule</Button>
          </form>
        </section>
      </div>

      <Season1WorldTesterPanel />
      <Season1WorldLaunchPanel key={refreshKey} refreshKey={refreshKey} />

      <section className="mt-5 border-t border-[var(--line)] pt-5">
        <h2 className="font-bold">Simulation clock and settlement</h2>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">Runtime controls are unavailable here. The registered simulation service must be connected and authorized before an operator can start or pause the world clock.</p>
      </section>
    </main>
  );
}
