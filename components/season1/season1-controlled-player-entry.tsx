"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { Card } from "@/components/ui/card";
import { getWorldEntryControl, type WorldEntryState } from "@/lib/supabase/season1-world-control";
import { startVisiblePolling } from "@/lib/visible-polling";
import { WorldPlayerSeats } from "./world-player-seats";

const statusText = {
  preparing: "World is being prepared. Office access will open after the organizers are ready.",
  paused: "World office access is paused. You can still use the team lobby and public map.",
  restricted: "World office access is currently limited to approved testers.",
  ineligible: "Your Season 1 participation does not currently permit office access. You can still use the Team Lobby and public map.",
  unavailable: "World office availability could not be verified. This page will retry.",
} as const;

export function Season1ControlledPlayerEntry(props: ComponentProps<typeof WorldPlayerSeats>) {
  const [state, setState] = useState<WorldEntryState | "unavailable" | "restricted" | "ineligible">();

  useEffect(() => {
    if (!props.seatsEnabled) return;
    let active = true;
    let inFlight = false;
    const read = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const control = await getWorldEntryControl();
        if (active) setState(
          control.isSeasonEligible === false ? "ineligible" :
          control.state === "open" && !control.isTester ? "restricted" : control.state,
        );
      } catch {
        if (active) setState("unavailable");
      } finally {
        inFlight = false;
      }
    };
    void read();
    const stop = startVisiblePolling(() => { void read(); }, 8_000);
    return () => { active = false; stop(); };
  }, [props.seatsEnabled]);

  const mayEnter = props.seatsEnabled && state === "open";
  const overview = <>
    {props.overview}
    {props.seatsEnabled && !mayEnter && (
      <Card className="mb-4 p-4">
        <h2 className="text-xl font-bold">Your World seat</h2>
        <p className="mt-2 text-sm text-[var(--ink-muted)]" role="status">
          {state === undefined || state === "open" ? "Checking your assignment and World availability…" : statusText[state]}
        </p>
      </Card>
    )}
  </>;
  return <WorldPlayerSeats key={mayEnter ? "open" : "closed"} {...props} seatsEnabled={mayEnter} overview={overview} />;
}
