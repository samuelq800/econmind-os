"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PolicyDesk } from "@/components/season1/policy-desk";
import {
  matchesPlayerSeatLocation,
  readPlayerSeats,
  selectPlayerSeat,
  type PlayerAuth,
  type PlayerSeat,
  type SeatDirectory,
} from "@/lib/season1/player-seats";
import {
  openConfirmedCountryMap,
  readConfirmedCountry,
  type CountryAssignment,
} from "@/lib/season1/confirmed-country";
import { requireSupabaseBrowserClient } from "@/lib/supabase/client";

type FxReceiptRead = () => Promise<"COMMITTED" | "REJECTED" | null>;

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
  const [fx, setFx] = useState<{ check: () => void } | "reading" | "COMMITTED" | "REJECTED" | "unknown" | null>(null);
  const officeHeading = useRef<HTMLHeadingElement>(null);
  const focusOfficeOnOpen = useRef(false);
  const [view, setView] = useState<"office" | "plan">("office");
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );

  useEffect(() => {
    const iframe = frame.current!;
    let active = true;
    let previous: Document | undefined;
    let loaded: Document | undefined;
    const failed = () => {
      if (active) {
        setFx(null);
        setStatus("failed");
      }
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
                  offerFxReceipt?: (read: FxReceiptRead) => void;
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
        const doc = previous;
        const session = context.auth.currentSession();
        const current = () => active && iframe.contentDocument === doc && !!session &&
          context.auth.currentSession()?.sessionRef === session.sessionRef;
        setFx(null);
        let readReceipt: FxReceiptRead | undefined;
        const bound = await child.EconMindPlayerSeat.bind({
          offerFxReceipt(read) { readReceipt = read; },
          auth: context.auth,
          receipt: context.receipt,
          countryDisplayId: seat.countryDisplayId,
          countryId: seat.countryId,
          officeId: seat.officeId,
          deploymentRef:
            process.env.NEXT_PUBLIC_WORLD_PLAYER_DEPLOYMENT_REF ?? "",
        });
        if (!active || iframe.contentDocument !== doc) return;
        setStatus(bound ? "ready" : "failed");
        if (!bound && current() && seat.officeId === "FINANCE" && readReceipt) {
          const read = readReceipt;
          let used = false;
          setFx({ async check() {
            if (used || !current()) return;
            used = true;
            setFx("reading");
            const result = await Promise.resolve().then(read).catch(() => null);
            if (current()) setFx(result === "COMMITTED" || result === "REJECTED" ? result : "unknown");
          } });
        }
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

  function openOfficialOffice() {
    focusOfficeOnOpen.current = true;
    setView("office");
  }

  useEffect(() => {
    if (view !== "office" || !focusOfficeOnOpen.current) return;
    focusOfficeOnOpen.current = false;
    officeHeading.current?.focus();
  }, [view]);

  return (
    <div>
      <header className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-xs tracking-widest text-[var(--accent)]">WORLD SIM / SEASON 1</span>
          <button type="button" onClick={close} className="min-h-10 text-sm underline underline-offset-4">Back to Season Overview</button>
        </div>
        <h2 className="mt-2 text-2xl font-bold sm:text-4xl">{seat.label}</h2>
      </header>
      <div className="my-3 flex flex-wrap items-center gap-2" role="group" aria-label="World workspace">
        <Button type="button" variant={view === "office" ? "primary" : "secondary"} aria-pressed={view === "office"} onClick={() => setView("office")}>Official Office</Button>
        <Button type="button" variant={view === "plan" ? "primary" : "secondary"} aria-pressed={view === "plan"} onClick={() => setView("plan")}>Policy Desk</Button>
        <a className="ml-auto px-2 py-2 text-sm underline" href={`https://world.econmind.group/?atlas=explorer&country=${seat.countryDisplayId}`} target="_blank" rel="noreferrer">Country Map ↗</a>
      </div>
      {view === "plan" && (
        <PolicyDesk
          storageKey={JSON.stringify([
            "world-policy-v1",
            context.auth.currentSession()?.subject,
            seat.worldId,
            seat.countryId,
            seat.officeId,
          ])}
          officialOfficeLink={
            <button type="button" onClick={openOfficialOffice}>
              Open Official Office →
            </button>
          }
        />
      )}
      {view === "office" && (
        <section className="rounded-lg border border-[var(--line)] p-4">
          <h3 ref={officeHeading} tabIndex={-1} className="font-semibold">
            Official Orders & Receipts
          </h3>
          <p className="mt-1 text-sm">
            Review each order and its cost in the workspace below before submitting. The final server receipt confirms any charges and whether the order took effect.
          </p>
          {status === "loading" && <p role="status">Opening your assigned office…</p>}
          {status === "failed" && (fx ? (
            <div>
              <p role="alert">Current balances are unavailable. Do not resubmit the FX order.</p>
              {typeof fx === "object" ? (
                <Button type="button" onClick={fx.check}>Check last FX receipt · 查询上次换汇回执</Button>
              ) : (
                <p role="status">{fx === "reading" ? "Checking the original receipt…" :
                  fx === "COMMITTED" ? "Original FX receipt confirmed. The order was committed." :
                  fx === "REJECTED" ? "Original FX receipt confirmed. The order was rejected." :
                  "Original receipt unconfirmed. Do not resubmit."}</p>
              )}
            </div>
          ) : (
            <p role="alert">Could not open this office. Return to the season overview to check your assignment and sign-in status.</p>
          ))}
        </section>
      )}
      <iframe
        ref={frame}
        hidden={status !== "ready" || view !== "office"}
        inert={status !== "ready" || view !== "office"}
        title={`Official office: ${seat.label}`}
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
  autoOpen = false,
  overview,
}: {
  subject: string;
  seatsEnabled: boolean;
  countryEnabled: boolean;
  autoOpen?: boolean;
  overview?: ReactNode;
}) {
  const [directory, setDirectory] = useState<SeatContext | "error" | null>(
    null,
  );
  const [country, setCountry] = useState<{
    assignment: CountryAssignment | undefined;
    auth: PlayerAuth;
    signal: AbortSignal;
  } | null>(null);
  const [openingCountry, setOpeningCountry] = useState(false);
  const [selected, setSelected] = useState<string | null>();
  const [attempt, retry] = useState(0);

  useEffect(() => {
    if (!seatsEnabled && !countryEnabled) return;
    const client = requireSupabaseBrowserClient();
    const listeners = new Set<() => void>();
    let controller: AbortController | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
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
          (assignment) => {
            if (active && !signal.aborted && auth.currentSession()) setCountry({ assignment, auth, signal });
          },
          () => {
            if (active && !signal.aborted)
              setCountry({ assignment: undefined, auth, signal });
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
      clearTimeout(expiryTimer);
      if (current) {
        const expiresIn = current.expiresAtEpochSeconds * 1000 - Date.now();
        const expire = () => {
          if (!current) return;
          const remaining = current.expiresAtEpochSeconds * 1000 - Date.now();
          if (remaining > 0) {
            expiryTimer = setTimeout(expire, Math.min(remaining, 2_147_483_647));
            return;
          }
          current = null;
          controller?.abort();
          listeners.forEach((listener) => listener());
          setCountry(null);
          setDirectory("error");
        };
        expiryTimer = setTimeout(expire, Math.min(expiresIn, 2_147_483_647));
      }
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
      clearTimeout(expiryTimer);
      data.subscription.unsubscribe();
      listeners.forEach((listener) => listener());
      listeners.clear();
    };
  }, [subject, attempt, countryEnabled, seatsEnabled]);

  async function openCountry() {
    if (
      !country ||
      country.assignment?.kind === "UNBOUND" ||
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
      const assignment = await readConfirmedCountry(token, signal);
      if (signal.aborted) return;
      if (
        assignment.kind === "BOUND" &&
        country.assignment?.kind === "BOUND" &&
        assignment.countryCode === country.assignment.countryCode
      ) {
        openConfirmedCountryMap(assignment.countryCode);
      } else {
        setCountry({ auth, signal, assignment });
      }
    } catch {
      if (!signal.aborted) setCountry({ assignment: undefined, auth, signal });
    } finally {
      if (!signal.aborted) setOpeningCountry(false);
    }
  }

  const session = directory && directory !== "error"
    ? directory.auth.currentSession()
    : null;
  const seat = directory && directory !== "error" && session
    ? selectPlayerSeat(directory.seats, selected, autoOpen)
    : undefined;

  if (seat && session && directory && directory !== "error") {
    return (
      <Card className="mb-8 p-4 sm:p-6">
        <AssignedWorkspace
          key={session.sessionRef + ":" + seat.href}
          seat={seat}
          context={directory}
          close={() => { setSelected(null); retry((value) => value + 1); }}
        />
      </Card>
    );
  }

  return (
    <>
      {overview}
      {countryEnabled && (
        <Card className="mb-4 p-6">
          <h2 className="text-xl font-bold">Your Season 1 country</h2>
          {country === null ? (
            <p role="status">Checking your country assignment…</p>
          ) : country.assignment === undefined ? (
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
          ) : country.assignment.kind === "UNBOUND" ? (
            <>
              <p>{country.assignment.reason === "NO_ACTIVE_MEMBERSHIP"
                ? "No active team membership was found for this account. Check that you are signed in with the account you used to join your team."
                : "Your team is waiting for a confirmed country assignment."}</p>
              <Button variant="secondary" onClick={() => retry((n) => n + 1)}>
                Check country assignment again
              </Button>
            </>
          ) : (
            <Button
              disabled={openingCountry}
              onClick={() => void openCountry()}
            >
              Open C{country.assignment.countryCode} public map (read-only)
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
          ) : directory.seats.length === 0 ? (
            <>
              <p>{country?.assignment?.kind === "BOUND"
                ? "Your country is confirmed. Your World office is still awaiting assignment."
                : "You do not have an assigned World seat."}</p>
              <Button variant="secondary" onClick={() => retry((n) => n + 1)}>
                Check office assignment again
              </Button>
            </>
          ) : (
            <>
              {directory.seats.length > 1 && <p>Choose which assigned office to enter.</p>}
              <ul className="mt-3 space-y-2">
                {directory.seats.map((seat) => (
                  <li key={seat.href}>
                    <Button onClick={() => setSelected(seat.href)}>
                      Enter {seat.label}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}
    </>
  );
}
