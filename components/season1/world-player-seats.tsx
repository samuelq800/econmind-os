"use client";

import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  matchesPlayerSeatLocation,
  readPlayerSeats,
  type PlayerAuth,
  type PlayerSeat,
  type SeatDirectory,
} from "@/lib/season1/player-seats";
import {
  openConfirmedCountryMap,
  readConfirmedCountry,
} from "@/lib/season1/confirmed-country";
import { requireSupabaseBrowserClient } from "@/lib/supabase/client";

interface SeatContext extends SeatDirectory {
  auth: PlayerAuth;
}

function AssignedWorkspace({
  seat,
  context,
  close,
}: {
  seat: PlayerSeat;
  context: SeatContext;
  close: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );

  useEffect(() => {
    const iframe = frame.current!;
    let active = true;
    let previous: Document | undefined;
    let loaded: Document | undefined;
    const failed = () => {
      if (active) setStatus("failed");
    };
    const timer = window.setTimeout(failed, 30000);

    async function bind() {
      try {
        const child = iframe.contentWindow as
          | (Window & {
              EconMindPlayerSeat?: {
                bind(input: {
                  auth: PlayerAuth;
                  receipt: unknown;
                  countryDisplayId: string;
                  countryId: string;
                  officeId: string;
                  deploymentRef: string;
                }): Promise<boolean>;
              };
            })
          | null;
        if (!child || child.location.href === "about:blank") return;
        if (
          !matchesPlayerSeatLocation(
            new URL(child.location.href),
            new URL(seat.href, window.location.origin),
          )
        ) {
          failed();
          return;
        }
        if (loaded !== child.document) {
          loaded?.removeEventListener("econmind-country-runtime-ready", bind);
          loaded = child.document;
          loaded.addEventListener("econmind-country-runtime-ready", bind);
        }
        if (!child.EconMindPlayerSeat || previous === child.document) return;
        previous = child.document;
        const bound = await child.EconMindPlayerSeat.bind({
          auth: context.auth,
          receipt: context.receipt,
          countryDisplayId: seat.countryDisplayId,
          countryId: seat.countryId,
          officeId: seat.officeId,
          deploymentRef:
            process.env.NEXT_PUBLIC_WORLD_PLAYER_DEPLOYMENT_REF ?? "",
        });
        if (active) setStatus(bound ? "ready" : "failed");
        window.clearTimeout(timer);
      } catch {
        failed();
      }
    }
    iframe.addEventListener("load", bind);
    void bind();
    return () => {
      active = false;
      window.clearTimeout(timer);
      iframe.removeEventListener("load", bind);
      loaded?.removeEventListener("econmind-country-runtime-ready", bind);
    };
  }, [seat, context]);

  return (
    <div className="mt-4">
      <Button variant="secondary" onClick={close}>
        Close office
      </Button>
      {status === "loading" && <p role="status">Opening your office…</p>}
      {status === "failed" && (
        <p role="alert">
          This office could not be opened. Close it and check your assignment
          again.
        </p>
      )}
      <iframe
        ref={frame}
        hidden={status !== "ready"}
        inert={status !== "ready"}
        title={seat.label}
        src={seat.href}
        className="mt-3 h-[80vh] w-full rounded-lg border border-[var(--line)]"
      />
    </div>
  );
}

export function WorldPlayerSeats({
  subject,
  seatsEnabled,
  countryEnabled,
}: {
  subject: string;
  seatsEnabled: boolean;
  countryEnabled: boolean;
}) {
  const [directory, setDirectory] = useState<SeatContext | "error" | null>(
    null,
  );
  const [country, setCountry] = useState<{
    code: string | null | undefined;
    auth: PlayerAuth;
    signal: AbortSignal;
  } | null>(null);
  const [openingCountry, setOpeningCountry] = useState(false);
  const [selected, setSelected] = useState("");
  const [attempt, retry] = useState(0);

  useEffect(() => {
    if (!seatsEnabled && !countryEnabled) return;
    const client = requireSupabaseBrowserClient();
    const listeners = new Set<() => void>();
    let controller: AbortController | undefined;
    let current: ReturnType<PlayerAuth["currentSession"]> = null;
    let previousToken: string | undefined;
    let active = true;

    const auth: PlayerAuth = {
      currentSession: () =>
        current && current.expiresAtEpochSeconds * 1000 > Date.now() ? current : null,
      async getAccessToken() {
        const snapshot = current;
        const { data, error } = await client.auth.getSession();
        const session = data.session;
        return active &&
          snapshot &&
          auth.currentSession() === snapshot &&
          !error &&
          session?.user.id === subject &&
          session.access_token === previousToken
          ? session.access_token
          : null;
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    };

    async function load(session: Session | null) {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      if (!session || !auth.currentSession()) {
        setDirectory(null);
        return;
      }
      if (countryEnabled)
        void readConfirmedCountry(session.access_token, signal).then(
          (code) => {
            if (active && !signal.aborted && auth.currentSession()) setCountry({ code, auth, signal });
          },
          () => {
            if (active && !signal.aborted)
              setCountry({ code: undefined, auth, signal });
          },
        );
      if (!seatsEnabled) return;
      try {
        const result = await readPlayerSeats(
          subject,
          session.access_token,
          signal,
        );
        if (active && !signal.aborted && auth.currentSession()) setDirectory({ ...result, auth });
      } catch {
        if (active && !signal.aborted) setDirectory("error");
      }
    }
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (
        !active ||
        (event !== "INITIAL_SESSION" && session?.access_token === previousToken)
      )
        return;
      previousToken = session?.access_token;
      current =
        session?.user.id === subject &&
        !session.user.is_anonymous &&
        session.expires_at &&
        session.expires_at * 1000 > Date.now()
          ? {
              subject,
              sessionRef: crypto.randomUUID(),
              expiresAtEpochSeconds: session.expires_at,
            }
          : null;
      listeners.forEach((listener) => listener());
      setCountry(null);
      setOpeningCountry(false);
      setDirectory(null);
      void load(session);
    });
    return () => {
      active = false;
      current = null;
      previousToken = undefined;
      controller?.abort();
      data.subscription.unsubscribe();
      listeners.forEach((listener) => listener());
      listeners.clear();
    };
  }, [subject, attempt, countryEnabled, seatsEnabled]);

  async function openCountry() {
    if (
      !country ||
      country.code === null ||
      country.signal.aborted ||
      openingCountry
    )
      return;
    const { auth, signal } = country;
    setOpeningCountry(true);
    try {
      const token = await auth.getAccessToken();
      if (signal.aborted) return;
      if (!token) throw new Error("Sign in to check your country.");
      const code = await readConfirmedCountry(token, signal);
      if (signal.aborted) return;
      if (code && code === country.code) {
        openConfirmedCountryMap(code);
      } else {
        setCountry({ auth, signal, code });
      }
    } catch {
      if (!signal.aborted) setCountry({ code: undefined, auth, signal });
    } finally {
      if (!signal.aborted) setOpeningCountry(false);
    }
  }

  const seat =
    directory && directory !== "error"
      ? directory.seats.find((s) => s.href === selected)
      : undefined;
  return (
    <>
      {countryEnabled && (
        <Card className="mb-4 p-6">
          <h2 className="text-xl font-bold">Your Season 1 country</h2>
          {country === null ? (
            <p role="status">Checking your country assignment…</p>
          ) : country.code === undefined ? (
            <>
              <p role="alert">Your country assignment could not be loaded.</p>
              <Button
                variant="secondary"
                disabled={openingCountry}
                onClick={() => void openCountry()}
              >
                Retry country lookup
              </Button>
            </>
          ) : country.code === null ? (
            <p>Your team has no confirmed country assignment.</p>
          ) : (
            <Button
              disabled={openingCountry}
              onClick={() => void openCountry()}
            >
              Open C{country.code} country map
            </Button>
          )}
        </Card>
      )}
      {seatsEnabled && (
        <Card className="mb-8 p-6">
          <h2 className="text-xl font-bold">Your World seat</h2>
          {directory === null ? (
            <p role="status">Checking your assignment…</p>
          ) : directory === "error" ? (
            <>
              <p role="alert">Your World seat could not be loaded.</p>
              <Button variant="secondary" onClick={() => retry((n) => n + 1)}>
                Retry
              </Button>
            </>
          ) : seat ? (
            <AssignedWorkspace
              seat={seat}
              context={directory}
              close={() => {
                setSelected("");
                retry((n) => n + 1);
              }}
            />
          ) : directory.seats.length === 0 ? (
            <p>You do not have an assigned World seat.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {directory.seats.map((seat) => (
                <li key={seat.href}>
                  <Button onClick={() => setSelected(seat.href)}>
                    Enter {seat.label}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
