"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Snowflake } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/auth-provider";
import { houseWishes } from "@/lib/christmas";
import { withBasePath } from "@/lib/base-path";
import { MusicBox } from "@/components/medals/music-box";
import { createDelivery } from "./delivery-world";

const lines = [
  ["Hey, could you give me a hand with the last box?", "Follow the driver"],
  [
    "The green one with the red ribbon. Easy now, there’s glass inside.",
    "Lift it down",
  ],
  ["Look at the tag. That one’s yours!", "Pull the ribbon"],
  ["Go on. Open it.", "Lift the lid"],
  ["Merry Christmas!", ""],
];
function Scene({ step, next }: { step: number; next: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<ReturnType<typeof createDelivery> | null>(null);
  const pointer = useRef<{
    id: number;
    x: number;
    y: number;
    startX: number;
    startY: number;
  } | null>(null);
  const card = step === 5;
  useEffect(() => {
    const scene = createDelivery(canvas.current!, card);
    world.current = scene;
    const music = (e: Event) => scene.music((e as CustomEvent<boolean>).detail);
    window.addEventListener("econmind:musicbox", music);
    return () => {
      world.current = null;
      window.removeEventListener("econmind:musicbox", music);
      scene.dispose();
    };
  }, [card]);
  useEffect(() => {
    world.current?.step(step);
  }, [step]);
  return (
    <canvas
      className="em-model"
      ref={canvas}
      aria-label={
        card
          ? "Rotate the snow globe"
          : "Snowy Utah highway. Drag to look around."
      }
      onPointerDown={(e) => {
        if (!e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          startX: e.clientX,
          startY: e.clientY,
        };
      }}
      onPointerMove={(e) => {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        world.current?.look(e.clientX - p.x, e.clientY - p.y);
        p.x = e.clientX;
        p.y = e.clientY;
      }}
      onPointerCancel={() => (pointer.current = null)}
      onPointerUp={(e) => {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        pointer.current = null;
        const dx = e.clientX - p.startX,
          dy = e.clientY - p.startY;
        if (card) {
          if (Math.hypot(dx, dy) > 6) e.preventDefault();
          return;
        }
        if (
          Math.hypot(dx, dy) < 7 ||
          (step > 0 && Math.abs(dx) < 60 && (step === 3 ? -dy : dy) > 48)
        )
          next();
      }}
    />
  );
}
export default function ChristmasDelivery({
  close,
  shared,
  canClaim,
}: {
  close: () => void;
  shared: boolean;
  canClaim: boolean;
}) {
  const { user, openAuth } = useAuth();
  const [step, setStep] = useState(0);
  const card = step === 5;
  const [status, setStatus] = useState<"ready" | "saving" | "saved" | "error">(
    "ready",
  );
  const [wish, setWish] = useState("");
  const lock = useRef(0);
  const pending = useRef<AbortController | null>(null);
  function next() {
    if (performance.now() < lock.current || step >= 4) return;
    lock.current =
      performance.now() +
      (matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : step === 0
          ? 2300
          : 750);
    setStep(step + 1);
  }
  useEffect(() => {
    if (step !== 4) return;
    const timer = window.setTimeout(
      () => setStep(5),
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 80 : 1040,
    );
    return () => clearTimeout(timer);
  }, [step]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [close]);
  useEffect(() => {
    const req = new AbortController();
    async function pick() {
      const fallback = houseWishes
        .map((w) => w.content)
        .filter((s) => /^[A-Za-z]/.test(s));
      let choices = fallback;
      try {
        const feed = shared
          ? await getSupabaseBrowserClient()
              ?.rpc("get_christmas_wishes")
              .abortSignal(req.signal)
          : null;
        const messages = Array.isArray(feed?.data)
          ? feed.data
              .map((r) => r.content)
              .filter((s) => typeof s === "string" && s.trim())
          : [];
        if (messages.length) choices = messages;
      } catch {
        /* Built-in wishes are available offline. */
      }
      if (!req.signal.aborted)
        setWish(choices[Math.floor(Math.random() * choices.length)]);
    }
    void pick();
    return () => {
      req.abort();
      pending.current?.abort();
    };
  }, [shared]);
  async function claim() {
    if (!user || user.is_anonymous) {
      close();
      openAuth("sign-in");
      return;
    }
    if (!canClaim || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setStatus("saving");
    try {
      const result = await getSupabaseBrowserClient()
        ?.rpc("claim_christmas_globe")
        .abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (
        !result ||
        result.error ||
        result.data?.owner !== user.id ||
        !result.data.medals?.some((m: { id: string }) => m.id === "globe-2026")
      )
        throw Error();
      setStatus("saved");
      window.dispatchEvent(new Event("econmind:medal"));
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    } finally {
      pending.current = null;
    }
  }
  return createPortal(
    <div
      className="em-story"
      data-step={card ? "card" : step}
      role="dialog"
      aria-modal="true"
      lang="en"
      aria-label="The last delivery"
      style={
        card
          ? undefined
          : {
              backgroundImage:
                'url("' + withBasePath("/images/christmas/utah.webp") + '")',
            }
      }
    >
      <button className="em-back" onClick={close}>
        <ArrowLeft size={17} /> Back to tree
      </button>
      {!card ? (
        <>
          <Scene step={step} next={next} />
          <div aria-hidden="true" className="em-flurry" />
          <div className="em-dialogue" key={step}>
            <p aria-live="polite">{lines[step][0]}</p>
            {step < 4 && (
              <button onClick={next}>
                {lines[step][1]}
                <ArrowRight size={16} />
              </button>
            )}
            <small>
              {step === 0
                ? "Drag to look around"
                : step === 3
                  ? "Swipe up or tap"
                  : step < 3
                    ? "Swipe down or tap"
                    : ""}
            </small>
          </div>
        </>
      ) : (
        <div className="em-keepsake">
          <article className="em-letter">
            <div className="em-post">
              <span>ECONMIND　/　UTAH</span>
              <Snowflake size={25} />
              <span>25　DEC　2026</span>
            </div>
            <p>Dear user,</p>
            <p>Econmind wishes you a Merry Christmas and a Happy New Year!</p>
            <p>
              May you continue to delve into your academic pursuits and discover
              the joys of economics in the coming year!
            </p>
            {wish && (
              <div className="em-postscript">
                <p dir="auto">{wish}</p>
              </div>
            )}
          </article>
          <div className="em-gift">
            <MusicBox>
              <Scene step={step} next={next} />
            </MusicBox>
            <p>Drag to turn · Tap to play the music box</p>
            <div role="status">
              {status === "saved" ? (
                <>
                  <strong>Midnight music box collected</strong>
                  <span>
                    Find your code and EM-Pet downloads on your medal wall.
                  </span>
                  <Link href="/profile#medals">My medal wall →</Link>
                </>
              ) : !canClaim && user && !user.is_anonymous ? (
                <span>Switch to Beta to save this charm.</span>
              ) : (
                <>
                  <button disabled={status === "saving"} onClick={claim}>
                    {status === "saving"
                      ? "Saving…"
                      : status === "error"
                        ? "Try again"
                        : "Claim your charm"}
                  </button>
                  {(!user || user.is_anonymous) && (
                    <span>Sign in to a Beta account to save your charm.</span>
                  )}
                  {status === "error" && (
                    <span>Couldn’t save your charm. Please try again.</span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
