"use client";
import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { pairLabel } from "@/lib/em-pet";

type Device = {
  challenge: string;
  active: boolean;
  approved: string;
  expires: string;
};
export function PairedDesktops() {
  const [open, setOpen] = useState(false);
  const [reload, refresh] = useState(0);
  const [rows, setRows] = useState<Device[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    async function list() {
      try {
        const r = await getSupabaseBrowserClient()
          ?.rpc("my_em_pet_links")
          .abortSignal(
            AbortSignal.any([request.signal, AbortSignal.timeout(9000)]),
          );
        if (!r || r.error || !Array.isArray(r.data)) throw Error();
        if (!request.signal.aborted) {
          setRows(r.data);
          setError("");
        }
      } catch {
        if (!request.signal.aborted) {
          setRows(null);
          setError("Couldn’t load your desktops.");
        }
      }
    }
    void list();
    return () => request.abort();
  }, [open, reload]);
  async function disconnect(challenge: string) {
    if (
      busy ||
      !window.confirm(
        "Disconnect EM-Pet " +
          pairLabel(challenge) +
          "? This stops future sync. Offline copies may remain until the device reconnects.",
      )
    )
      return;
    setBusy(true);
    try {
      const r = await getSupabaseBrowserClient()
        ?.rpc("disconnect_em_pet", { p_challenge: challenge })
        .abortSignal(AbortSignal.timeout(10000));
      if (!r || r.error || r.data !== true) throw Error();
      setRows(
        (old) => old?.filter((row) => row.challenge !== challenge) ?? null,
      );
      setError("");
    } catch {
      setError("Couldn’t disconnect. Refresh the list and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="post-devices"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Connected desktops</summary>
      <p>
        Each connection can read supported charm IDs for 180 days. Signing out
        of the website leaves these connections in place.
      </p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !rows ? (
        <p role="status">Checking…</p>
      ) : !rows.length ? (
        <p>No desktops connected.</p>
      ) : (
        rows.map((row) => (
          <div key={row.challenge}>
            <strong>{pairLabel(row.challenge)}</strong> ·{" "}
            {row.active ? "Connected" : "Waiting"} ·{" "}
            {new Date(row.approved).toLocaleDateString("en-GB")}{" "}
            <button
              disabled={busy}
              onClick={() => void disconnect(row.challenge)}
            >
              Disconnect
            </button>
          </div>
        ))
      )}
      <button disabled={busy} onClick={() => refresh((n) => n + 1)}>
        Refresh list
      </button>
    </details>
  );
}
