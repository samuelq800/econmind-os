"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MonitorCheck, Snowflake } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  type PetLink,
  parsePetLink,
  rememberPetApproval,
  pairLabel,
} from "@/lib/em-pet";

export default function ConnectPet() {
  const {
    user,
    loading,
    viewerLoading,
    viewerAccess,
    openAuth,
    profileDisplayName,
  } = useAuth();
  const [link, setLink] = useState<PetLink | null | undefined>(undefined);
  useEffect(() => {
    function read() {
      const parsed = parsePetLink(window.location.hash);
      if (parsed) rememberPetApproval(null);
      setLink(parsed);
    }
    queueMicrotask(read);
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const owner =
    !viewerAccess && user && !user.is_anonymous ? user.id : undefined;
  return (
    <main className="post-pair" lang="en">
      <section>
        <Snowflake aria-hidden="true" size={28} />
        <small>ECONMIND　/　EM-PET</small>
        <h1>Connect your desktop</h1>
        {loading || viewerLoading || link === undefined ? (
          <p>Checking your request…</p>
        ) : !link ? (
          <p>Open EM-Pet and choose Sign in to start a new connection.</p>
        ) : (
          <Approval
            key={link.challenge + link.until + (owner ?? "")}
            link={link}
            owner={owner}
            viewer={!!viewerAccess}
            label={profileDisplayName || user?.email || "your EconMind account"}
            signIn={() => {
              rememberPetApproval(link);
              openAuth("sign-in");
            }}
          />
        )}
        <Link href="/">Back to EconMind</Link>
      </section>
    </main>
  );
}

function Approval({
  link,
  owner,
  viewer,
  label,
  signIn,
}: {
  link: PetLink;
  owner?: string;
  viewer: boolean;
  label: string;
  signIn: () => void;
}) {
  const [status, setStatus] = useState<
    "idle" | "busy" | "done" | "expired" | "error" | "limit" | "cancelled"
  >("idle");
  const [matched, setMatched] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        setStatus((state) =>
          state === "done" || state === "cancelled" ? state : "expired",
        ),
      Math.max(0, link.until * 1000 - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [link]);
  function finish(next: "cancelled" | "done") {
    setStatus(next);
    rememberPetApproval(null);
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
  }
  async function approve() {
    if (!owner || !matched || status === "busy") return;
    if (Date.now() >= link.until * 1000) {
      setStatus("expired");
      return;
    }
    setStatus("busy");
    try {
      const client = getSupabaseBrowserClient();
      if (
        !client ||
        (await client.auth.getSession()).data.session?.user.id !== owner
      )
        throw Error();
      const r = await client
        .rpc("approve_em_pet", {
          p_challenge: link.challenge,
          p_until: link.until,
        })
        .abortSignal(AbortSignal.timeout(12000));
      if (r.error?.code === "54000") {
        setStatus("limit");
        return;
      }
      if (r.error || r.data !== true) throw Error();
      finish("done");
    } catch {
      setStatus(Date.now() >= link.until * 1000 ? "expired" : "error");
    }
  }
  if (status === "done")
    return (
      <div role="status">
        <MonitorCheck size={34} />
        <h2>Approved</h2>
        <p>
          Return to EM-Pet. Leave it open while it syncs. You can disconnect
          this desktop at any time.
        </p>
        <Link href="/profile#medals">Manage my collection</Link>
      </div>
    );
  if (status === "cancelled" || status === "expired")
    return (
      <p role="status">
        {status === "cancelled"
          ? "Connection cancelled."
          : "This request has expired. Choose Sign in again on your desktop."}
      </p>
    );
  return (
    <>
      <p>
        Only continue if you opened EM-Pet on this computer. Never approve a
        link sent by someone else.
      </p>
      <strong className="post-pair-id">{pairLabel(link.challenge)}</strong>
      <p>
        EM-Pet can read your supported charm IDs for 180 days. Your letters,
        email and website session stay private. The desktop keeps an offline
        collection.
      </p>
      {viewer ? (
        <p>Leave viewing mode and sign in to your own account.</p>
      ) : !owner ? (
        <button onClick={signIn}>Sign in with EconMind</button>
      ) : (
        <>
          <label>
            <input
              type="checkbox"
              checked={matched}
              onChange={(e) => setMatched(e.target.checked)}
            />{" "}
            This matches the request on my desktop.
          </label>
          <button
            disabled={!matched || status === "busy"}
            onClick={() => void approve()}
          >
            {status === "busy" ? "Connecting…" : "Connect as " + label}
          </button>
          {status === "error" && (
            <p role="alert">
              Couldn’t confirm. Check your connection and try again.
            </p>
          )}
          {status === "limit" && (
            <p role="alert">
              Ten desktops connected.{" "}
              <Link href="/profile#medals">Disconnect an old one</Link> before
              trying again.
            </p>
          )}
        </>
      )}
      <button
        className="post-cancel"
        disabled={status === "busy"}
        onClick={() => finish("cancelled")}
      >
        Cancel
      </button>
    </>
  );
}
