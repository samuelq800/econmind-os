"use client";

import { useEffect, useRef, useState } from "react";
import { requireSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  verifyOpeningReview,
  type VerifiedOpeningReview,
} from "@/lib/season1/opening-review";

type View =
  | { kind: "idle" | "loading" | "confirming" | "unavailable" | "uncertain" }
  | { kind: "verified" | "recorded"; evidence: VerifiedOpeningReview };

async function requireSameAdmin(userId: string, signal: AbortSignal) {
  const client = requireSupabaseBrowserClient();
  const checkIdentity = async () => {
    const session = await client.auth.getSession();
    const current = session.data.session;
    if (
      signal.aborted ||
      session.error ||
      !current ||
      current.user.id !== userId ||
      current.user.is_anonymous
    ) {
      throw new Error("OPENING_REVIEW_SESSION_CHANGED");
    }
  };
  await checkIdentity();
  const access = await client
    .rpc("get_season1_world_launch_access")
    .abortSignal(signal);
  if (signal.aborted || access.error || access.data !== true)
    throw new Error("OPENING_REVIEW_ACCESS_REQUIRED");
  await checkIdentity();
  return { client, checkIdentity };
}

/** The two existing administrators independently review the same exact
 * opening data through their own authenticated browser session. This panel
 * is independent of Seoul HTTP readiness and never starts the season clock. */
export function Season1OpeningReview({ userId }: { userId: string }) {
  const [view, setView] = useState<View>({ kind: "idle" });
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      const active = pending.current;
      pending.current = null;
      active?.abort();
    },
    [userId],
  );

  async function load() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const current = () => pending.current === controller;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    setView({ kind: "loading" });
    try {
      const { client, checkIdentity } = await requireSameAdmin(
        userId,
        controller.signal,
      );
      const response = await client
        .rpc("get_season1_opening_review")
        .abortSignal(controller.signal);
      if (response.error || controller.signal.aborted)
        throw new Error("OPENING_REVIEW_READ_UNAVAILABLE");
      const evidence = verifyOpeningReview(response.data);
      await checkIdentity();
      if (current()) setView({ kind: "verified", evidence });
    } catch {
      if (current()) setView({ kind: "unavailable" });
    } finally {
      clearTimeout(timeout);
      if (current()) pending.current = null;
    }
  }

  async function confirm() {
    if (pending.current || view.kind !== "verified") return;
    const evidence = view.evidence;
    const controller = new AbortController();
    pending.current = controller;
    const current = () => pending.current === controller;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    setView({ kind: "confirming" });
    let submitted = false;
    try {
      const { client, checkIdentity } = await requireSameAdmin(
        userId,
        controller.signal,
      );
      if (controller.signal.aborted)
        throw new Error("OPENING_REVIEW_CONFIRM_CANCELLED");
      submitted = true;
      const response = await client
        .rpc("confirm_season1_opening_review", {
          p_evidence_sha256: evidence.evidenceSha256,
        })
        .abortSignal(controller.signal);
      if (
        response.error ||
        response.data !== evidence.evidenceSha256 ||
        controller.signal.aborted
      )
        throw new Error("OPENING_REVIEW_CONFIRM_UNVERIFIED");
      await checkIdentity();
      if (current()) setView({ kind: "recorded", evidence });
    } catch {
      if (current()) setView({ kind: submitted ? "uncertain" : "unavailable" });
    } finally {
      clearTimeout(timeout);
      if (current()) pending.current = null;
    }
  }

  const evidence =
    view.kind === "verified" || view.kind === "recorded" ? view.evidence : null;
  const busy = view.kind === "loading" || view.kind === "confirming";
  return (
    <section
      className="mt-5 rounded-2xl border border-[var(--line)] p-5"
      aria-labelledby="world-opening-review-title"
    >
      <h2 id="world-opening-review-title" className="text-lg font-bold">
        Official opening data review
      </h2>
      <p className="mt-2 text-sm">
        Each of the two existing administrators independently verifies the
        official 490 records through their own account. Recording this review
        does not start Season 1 or open player entry.
      </p>
      <p className="mt-3 font-semibold" role="status">
        {view.kind === "idle"
          ? "Load the production evidence to review it."
          : view.kind === "loading"
            ? "Checking the 490 production record digests…"
            : view.kind === "verified"
              ? "All 490 records match the official Release."
              : view.kind === "confirming"
                ? "Recording your review…"
                : view.kind === "recorded"
                  ? "Your opening data review is recorded. The season remains closed."
                  : view.kind === "uncertain"
                    ? "Review receipt not verified. Reload the evidence before trying again."
                    : "Opening review is unavailable, not installed, or does not match the official data. No confirmation is enabled."}
      </p>
      {evidence && (
        <dl className="mt-3 grid gap-1 break-all text-sm">
          <dt>Country roster</dt>
          <dd>70 countries · 490/490 records</dd>
          <dt>Canonical opening bytes</dt>
          <dd>{evidence.seedOctets.toLocaleString("en-US")}</dd>
          <dt>Native import run</dt>
          <dd>{evidence.nativeRunId}</dd>
          <dt>Official simulation SHA-256</dt>
          <dd className="font-mono">{evidence.simulationSha256}</dd>
          <dt>Current readback digest</dt>
          <dd className="font-mono">{evidence.evidenceSha256}</dd>
        </dl>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded border px-4 py-2 disabled:opacity-50"
          onClick={() => void load()}
          disabled={busy}
        >
          {view.kind === "idle"
            ? "Load opening evidence"
            : "Refresh opening evidence"}
        </button>
        <button
          type="button"
          className="rounded border px-4 py-2 disabled:opacity-50"
          onClick={() => void confirm()}
          disabled={busy || view.kind !== "verified"}
        >
          Confirm my opening data review
        </button>
      </div>
    </section>
  );
}
