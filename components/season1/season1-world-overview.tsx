"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Globe2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { WORLD_URL } from "@/lib/season1/countries";
import { getSeason1Opening, type Season1Opening } from "@/lib/supabase/season1";

const officeResponsibilities = [
  ["Captain", "Coordinates the national team and reviews decisions assigned to this office."],
  ["Central Bank", "Reviews monetary conditions, banking and settlement."],
  ["Finance & Economy", "Reviews public finances, expenditure and budget decisions."],
  ["Trade", "Reviews cross-border flows, trade plans and logistics."],
  ["Industry", "Reviews production, capacity, facilities and resource needs."],
  ["Labour & Social Development", "Reviews employment and public services."],
] as const;

const formatUtc = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function hasLobbySchedule(value: Season1Opening | null): value is Season1Opening {
  return Boolean(
    value &&
    typeof value.isOpen === "boolean" &&
    typeof value.opensAt === "string" &&
    Number.isFinite(Date.parse(value.opensAt)) &&
    typeof value.serverNow === "string" &&
    Number.isFinite(Date.parse(value.serverNow)),
  );
}

export function Season1WorldOverview() {
  const [opening, setOpening] = useState<Season1Opening | null | undefined>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void getSeason1Opening().then(
      (value) => { if (active) setOpening(hasLobbySchedule(value) ? value : null); },
      () => { if (active) setOpening(null); },
    );
    return () => { active = false; };
  }, [attempt]);

  return (
    <Card className="mb-4 p-5 sm:p-7">
      <p className="text-xs font-bold uppercase tracking-widest text-[var(--accent)]">EconMind World · Season 1</p>
      <h2 className="mt-2 text-2xl font-bold" id="season-overview-title" tabIndex={-1}>Season overview</h2>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--line)] p-4">
          <h3 className="font-bold">Season status</h3>
          <p className="mt-2 text-sm font-semibold">World start time unavailable</p>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {opening === undefined ? "Checking team lobby status…" : opening === null
              ? "Team lobby status is temporarily unavailable."
              : <>Team lobby {opening.isOpen ? "open" : "scheduled"}. Opening time: <time dateTime={opening.opensAt}>{formatUtc.format(new Date(opening.opensAt))} UTC</time>.</>}
          </p>
          {opening === null && <Button className="mt-3" variant="secondary" onClick={() => { setOpening(undefined); setAttempt((value) => value + 1); }}>Retry lobby status</Button>}
        </div>
        <div className="rounded-xl border border-[var(--line)] p-4">
          <h3 className="flex items-center gap-2 font-bold"><Globe2 size={17} aria-hidden="true" /> World map</h3>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">Explore countries and opening data in the public, read-only atlas.</p>
          <a href={WORLD_URL} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-10 items-center gap-2 font-bold text-[var(--accent)]">
            Open the public map <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </div>
      </div>
      <details className="mt-4 rounded-xl border border-[var(--line)] p-4">
        <summary className="cursor-pointer font-bold">Office responsibilities</summary>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          {officeResponsibilities.map(([office, responsibility]) => (
            <div key={office}>
              <dt className="font-semibold">{office}</dt>
              <dd className="text-[var(--ink-muted)]">{responsibility}</dd>
            </div>
          ))}
        </dl>
      </details>
    </Card>
  );
}
