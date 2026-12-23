"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Season1OpeningReview } from "@/components/season1/season1-opening-review";
import {
  readWorldLaunchStatus,
  submitWorldLaunch,
  type LaunchStatus,
} from "@/lib/season1/world-launch-api";
import { requireSupabaseBrowserClient } from "@/lib/supabase/client";

type View =
  | { kind: "checking" | "denied" | "unavailable" | "submitting" | "uncertain" }
  | { kind: "status"; value: LaunchStatus };

class LaunchAccessDenied extends Error {}

async function accessToken(id: string, signal: AbortSignal) {
  const client = requireSupabaseBrowserClient();
  const { data, error } = await client
    .rpc("get_season1_world_launch_access")
    .abortSignal(signal);
  if (error || signal.aborted) throw new Error("WORLD_ACCESS_UNAVAILABLE");
  if (data !== true) throw new LaunchAccessDenied();
  const session = await client.auth.getSession();
  if (signal.aborted) throw new Error("WORLD_ACCESS_CANCELLED");
  if (session.error || !session.data.session) throw new LaunchAccessDenied();
  if (
    session.data.session.user.id !== id ||
    session.data.session.user.is_anonymous
  )
    throw new LaunchAccessDenied();
  return session.data.session.access_token;
}

function VerifiedSessionEntry({ userId }: { userId: string }) {
  const [view, setView] = useState<View>({ kind: "checking" });
  const pending = useRef<AbortController | null>(null);
  const attempt = useRef<{ version: string; key: string } | null>(null);

  const refresh = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const current = () => pending.current === controller;
    const timeout = setTimeout(() => controller.abort(), 10_000);
    setView({ kind: "checking" });
    try {
      const token = await accessToken(userId, controller.signal);
      const status = await readWorldLaunchStatus(token, controller.signal);
      if (controller.signal.aborted) throw new Error("WORLD_STATUS_TIMEOUT");
      if (current()) setView({ kind: "status", value: status });
    } catch (error) {
      if (current())
        setView({
          kind: error instanceof LaunchAccessDenied ? "denied" : "unavailable",
        });
    } finally {
      clearTimeout(timeout);
      if (current()) pending.current = null;
    }
  }, [userId]);

  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (live) void refresh();
    });
    return () => {
      live = false;
      const controller = pending.current;
      pending.current = null;
      controller?.abort();
    };
  }, [refresh]);

  async function start() {
    if (
      pending.current ||
      view.kind !== "status" ||
      view.value.status !== "ready"
    )
      return;
    const version = view.value.readinessVersion;
    // Reuse the same key after an uncertain response for the same version.
    // There is never an automatic retry or automatic POST on page refresh.
    if (attempt.current?.version !== version)
      attempt.current = { version, key: crypto.randomUUID() };
    const key = attempt.current.key;
    const controller = new AbortController();
    pending.current = controller;
    const current = () => pending.current === controller;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    let submitted = false;
    setView({ kind: "submitting" });
    try {
      const token = await accessToken(userId, controller.signal);
      if (controller.signal.aborted) throw new Error("WORLD_START_CANCELLED");
      submitted = true;
      const result = await submitWorldLaunch(
        token,
        version,
        key,
        controller.signal,
      );
      if (controller.signal.aborted) throw new Error("WORLD_START_TIMEOUT");
      if (current()) setView({ kind: "status", value: result });
    } catch (error) {
      if (current())
        setView({
          kind: submitted
            ? "uncertain"
            : error instanceof LaunchAccessDenied
              ? "denied"
              : "unavailable",
        });
    } finally {
      clearTimeout(timeout);
      if (current()) pending.current = null;
    }
  }

  const status = view.kind === "status" ? view.value : null;
  const ready = status?.status === "ready";
  const busy = view.kind === "checking" || view.kind === "submitting";
  return (
    <section
      className="mt-5 rounded-2xl border border-[var(--line)] p-5"
      aria-label="Season clock"
    >
      <p className="font-semibold" role="status">
        {view.kind === "checking"
          ? "Checking launch access and World readiness…"
          : view.kind === "denied"
            ? "This account cannot operate the Season 1 launch."
            : view.kind === "unavailable"
              ? "Official start unavailable. No action is enabled."
              : view.kind === "submitting"
                ? "Waiting for the server to commit the start…"
                : view.kind === "uncertain"
                  ? "Start result not verified. Refresh the status before attempting again."
                  : status?.status === "hold"
                    ? "World is not ready for official start."
                    : status?.status === "ready"
                      ? "Server confirms World is ready for official start."
                      : status?.status === "started"
                        ? "Official start committed."
                        : "Official start unavailable."}
      </p>
      {status?.status === "started" && (
        <dl className="mt-2 text-sm">
          <dt>Committed at</dt>
          <dd>{status.receipt.committedAt}</dd>
          <dt>Receipt</dt>
          <dd>{status.receipt.id}</dd>
        </dl>
      )}
      <p className="mt-2">
        Starting the Season 1 clock is an explicit administrator action. Player
        entry, seats and Team Lobby are managed separately.
      </p>
      <button
        type="button"
        className="mt-4 rounded border px-4 py-2 disabled:opacity-50"
        disabled={!ready || busy}
        onClick={() => void start()}
      >
        Start Season 1
      </button>
      <button
        type="button"
        className="ml-3 mt-4 rounded border px-4 py-2 disabled:opacity-50"
        disabled={busy}
        onClick={() => void refresh()}
      >
        Refresh status
      </button>
    </section>
  );
}

export function Season1WorldLaunchEntry() {
  const { user, loading, roleLoading, platformRole, openAuth } = useAuth();
  const id = user?.id;
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-bold">World · Season 1 Launch</h1>
      {loading || roleLoading ? (
        <p role="status">Checking your session…</p>
      ) : !id ? (
        <button
          className="mt-4 underline"
          type="button"
          onClick={() => openAuth("sign-in")}
        >
          Sign in with a Season 1 administrator account
        </button>
      ) : platformRole !== "platform_admin" || user?.is_anonymous ? (
        <p role="status">This account cannot operate the Season 1 launch.</p>
      ) : (
        <div key={id}>
          <Season1OpeningReview userId={id} />
          <VerifiedSessionEntry userId={id} />
        </div>
      )}
    </main>
  );
}
