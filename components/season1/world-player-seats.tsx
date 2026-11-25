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
        title={seat.label}
        src={seat.href}
        className="mt-3 h-[80vh] w-full rounded-lg border border-[var(--line)]"
      />
    </div>
  );
}

export function WorldPlayerSeats({ subject }: { subject: string }) {
  const [directory, setDirectory] = useState<SeatContext | "error" | null>(
    null,
  );
  const [selected, setSelected] = useState("");
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const client = requireSupabaseBrowserClient();
    const listeners = new Set<() => void>();
    let controller: AbortController | undefined;
    let current: ReturnType<PlayerAuth["currentSession"]> = null;
    let previousToken: string | undefined;
    let active = true;

    const auth: PlayerAuth = {
      currentSession: () => current,
      async getAccessToken() {
        const snapshot = current;
        const { data, error } = await client.auth.getSession();
        const session = data.session;
        return active &&
          snapshot &&
          current === snapshot &&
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
      if (!session || session.user.id !== subject || !session.expires_at) {
        setDirectory(null);
        return;
      }
      try {
        const result = await readPlayerSeats(
          subject,
          session.access_token,
          signal,
        );
        if (active && !signal.aborted) setDirectory({ ...result, auth });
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
        session?.user.id === subject && session.expires_at
          ? {
              subject,
              sessionRef: crypto.randomUUID(),
              expiresAtEpochSeconds: session.expires_at,
            }
          : null;
      listeners.forEach((listener) => listener());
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
  }, [subject, attempt]);

  const seat =
    directory && directory !== "error"
      ? directory.seats.find((s) => s.href === selected)
      : undefined;
  return (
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
  );
}
