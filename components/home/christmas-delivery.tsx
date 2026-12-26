"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Snowflake } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/auth-provider";
import { memberBoard } from "@/lib/christmas-board";
import { houseWishes } from "@/lib/christmas";
import { withBasePath } from "@/lib/base-path";
import { MusicBox } from "@/components/medals/music-box";
import {
  letterRequest,
  rememberChristmas,
  type Letter,
} from "@/lib/christmas-parcel";
import { PetDownloads } from "@/components/medals/pet-downloads";
import { createDelivery } from "./delivery-world";

const englishLines = [
  ["Hey, could you give me a hand with the last box?", "Follow the driver"],
  [
    "The green one with the red ribbon. Easy now, there’s glass inside.",
    "Lift it down",
  ],
  ["Look at the tag. That one’s yours!", "Pull the ribbon"],
  ["Go on. Open it.", "Lift the lid"],
  ["Merry Christmas!", ""],
];
const chineseLines = [
  ["能搭把手吗？车上还剩最后一个包裹。", "跟上司机"],
  ["绿色盒子，系着红缎带。里面有玻璃，轻拿轻放。", "搬下包裹"],
  ["看看标签，是送给你的！", "解开缎带"],
  ["打开看看吧。", "掀开盒盖"],
  ["圣诞快乐！", ""],
];
function Scene({
  step,
  next,
  zh = false,
}: {
  step: number;
  next: () => void;
  zh?: boolean;
}) {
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
          : zh
            ? "犹他州的雪夜公路。拖动环顾四周。"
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
  beta,
  postReady,
  owner,
  resumed,
  onErased,
}: {
  close: () => void;
  shared: boolean;
  beta: boolean;
  postReady: boolean;
  owner?: string;
  resumed: boolean;
  onErased: () => void;
}) {
  const { user, openAuth, viewerAccess } = useAuth();
  const [zh] = useState(() => navigator.language.startsWith("zh"));
  const lines = zh ? chineseLines : englishLines;
  const [step, setStep] = useState(resumed ? 5 : 0);
  const card = step === 5;
  const [status, setStatus] = useState<"ready" | "saving" | "saved" | "error">(
    "ready",
  );
  const [wish, setWish] = useState("");
  const [personal, setPersonal] = useState<Letter | null>(null);
  const [retry, refresh] = useState(0);
  const [failed, setFailed] = useState(false);
  const [erase, setErase] = useState<
    "idle" | "ask" | "busy" | "error" | "done"
  >("idle");
  const erasing = useRef<AbortController | null>(null);
  const letter = useRef<HTMLElement>(null);
  useEffect(() => () => erasing.current?.abort(), []);
  async function eraseLetter() {
    if (!owner || !personal?.message || erasing.current) return;
    const req = new AbortController();
    erasing.current = req;
    setErase("busy");
    try {
      const result = await getSupabaseBrowserClient()
        ?.rpc("erase_christmas_letter_2026")
        .abortSignal(AbortSignal.any([req.signal, AbortSignal.timeout(10000)]));
      if (req.signal.aborted) return;
      if (result?.error || result?.data !== true) throw new Error();
      setPersonal({ ...personal, message: null, sealed: false });
      setErase("done");
      onErased();
    } catch {
      if (!req.signal.aborted) setErase("error");
    } finally {
      erasing.current = null;
    }
  }
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    back.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!card || !owner || !postReady) return;
    const req = new AbortController();
    letterRequest(
      owner,
      AbortSignal.any([req.signal, AbortSignal.timeout(10000)]),
      "open",
    )
      .then((data) => {
        if (!req.signal.aborted) {
          setPersonal(data);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!req.signal.aborted) setFailed(true);
      });
    return () => req.abort();
  }, [owner, card, retry, postReady]);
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
      setWish("");
      const fallback = houseWishes
        .map((w) => w.content)
        .filter((s) => /^[A-Za-z]/.test(s));
      let choices = fallback;
      try {
        const board = shared
          ? await memberBoard(
              beta,
              AbortSignal.any([req.signal, AbortSignal.timeout(10000)]),
              postReady,
            )
          : null;
        const messages = board?.entries
          .filter((entry) => entry.id !== board.mine?.id)
          .map((entry) => entry.content);
        if (messages?.length) choices = messages;
      } catch {
        /* Built-in wishes are available offline. */
      }
      if (!req.signal.aborted)
        setWish(choices[Math.floor(Math.random() * choices.length)]);
    }
    void pick();
    return () => {
      req.abort();
    };
  }, [shared, beta, postReady]);
  useEffect(() => () => pending.current?.abort(), []);
  async function claim() {
    if (!user || user.is_anonymous) {
      rememberChristmas("card");
      close();
      openAuth("sign-in");
      return;
    }
    if (!owner || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setStatus("saving");
    try {
      const client = getSupabaseBrowserClient();
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(12000),
      ]);
      let result = await client
        ?.rpc(
          postReady ? "claim_christmas_delivery_2026" : "claim_christmas_globe",
        )
        .abortSignal(signal);
      // Old installations can still honor the original Beta claim.
      if (
        postReady &&
        beta &&
        result?.error?.code === "PGRST202" &&
        !signal.aborted
      )
        result = await client?.rpc("claim_christmas_globe").abortSignal(signal);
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
      lang={zh && !card ? "zh-CN" : "en"}
      aria-label={zh && !card ? "最后一个包裹" : "The last delivery"}
      style={
        card
          ? undefined
          : {
              backgroundImage:
                'url("' + withBasePath("/images/christmas/utah.webp") + '")',
            }
      }
    >
      <button
        ref={back}
        className="em-back"
        onClick={close}
        lang={zh ? "zh-CN" : "en"}
      >
        <ArrowLeft size={17} /> {zh ? "返回圣诞树" : "Back to tree"}
      </button>
      {!card ? (
        <>
          <Scene step={step} next={next} zh={zh} />
          <div aria-hidden="true" className="em-flurry" />
          <div className="em-dialogue" key={step}>
            <div className="post-step" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} data-lit={step >= i} />
              ))}
            </div>
            <p aria-live="polite">{lines[step][0]}</p>
            {step < 4 && (
              <button onClick={next}>
                {lines[step][1]}
                <ArrowRight size={16} />
              </button>
            )}
            <small>
              {step === 0 && (zh ? "拖动环顾四周" : "Drag to look around")}
              {(step === 1 || step === 2) &&
                (zh ? "向下滑动或轻点" : "Swipe down or tap")}
              {step === 3 && (zh ? "向上滑动或轻点" : "Swipe up or tap")}
            </small>
          </div>
        </>
      ) : (
        <div className="em-keepsake">
          <article
            className="em-letter"
            ref={letter}
            tabIndex={-1}
            aria-label="Your Christmas letter"
          >
            <div className="em-post">
              <span>ECONMIND　/　UTAH</span>
              <Snowflake size={25} />
              <span>25　DEC　2026</span>
            </div>
            <p>{personal?.message ? "Dear future me," : "Dear friend,"}</p>
            {personal?.message && (
              <div className="em-postscript">
                <small>YOUR SEALED WISH · JUST FOR YOU</small>
                <p dir="auto" className="post-personal">
                  {personal.message}
                </p>
                {erase === "idle" ? (
                  <button
                    className="post-remove"
                    onClick={() => setErase("ask")}
                  >
                    Erase my wish
                  </button>
                ) : (
                  <>
                    <small role="status">
                      {erase === "error"
                        ? "Couldn’t confirm. Please retry."
                        : "Erase only your private wish? Your charm stays."}
                    </small>
                    <div>
                      <button
                        disabled={erase === "busy"}
                        className="post-remove"
                        onClick={() => void eraseLetter()}
                      >
                        Erase wish
                      </button>
                      <button
                        className="post-remove"
                        disabled={erase === "busy"}
                        onClick={() => setErase("idle")}
                      >
                        Keep it
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            {erase === "done" && (
              <small role="status">Your private wish was erased.</small>
            )}
            {failed && (
              <div className="em-postscript">
                <small>We couldn’t check for your letter. </small>
                <button
                  onClick={() => {
                    setFailed(false);
                    refresh((n) => n + 1);
                  }}
                >
                  Try again
                </button>
              </div>
            )}
            <p>EconMind wishes you a Merry Christmas and a Happy New Year!</p>
            <p>
              May you continue to delve into your academic pursuits and discover
              the joys of economics in the coming year!
            </p>
            {wish && (
              <div className="em-postscript">
                <small>A LITTLE EXTRA WISH</small>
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
              {status === "saved" || personal?.collected ? (
                <>
                  <strong>Midnight music box collected</strong>
                  <span>Yours to keep, even after the snow melts.</span>
                  <Link className="post-link" href="/profile#medals">
                    My medal wall →
                  </Link>
                </>
              ) : !postReady && !beta ? (
                <span>
                  Member collection is not available yet. Please check back
                  later.
                </span>
              ) : viewerAccess ? (
                <span>Leave viewing mode to collect your charm.</span>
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
                    <span>
                      Sign in to keep your charm. We’ll bring you back to this
                      gift.
                    </span>
                  )}
                  {status === "error" && (
                    <span>Couldn’t save your charm. Please try again.</span>
                  )}
                </>
              )}
            </div>
            {personal?.message && (
              <button
                className="post-read"
                onClick={() => {
                  letter.current?.focus({ preventScroll: true });
                  letter.current?.scrollIntoView({
                    block: "center",
                    behavior: matchMedia("(prefers-reduced-motion: reduce)")
                      .matches
                      ? "instant"
                      : "smooth",
                  });
                }}
              >
                Read my wish ↓
              </button>
            )}
            <PetDownloads compact />
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
