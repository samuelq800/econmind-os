"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import localFont from "next/font/local";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  X,
  TreePine,
  Sparkles,
  Snowflake,
  Hand,
  HandFist,
  Gift,
  Mail,
  MailCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { withBasePath } from "@/lib/base-path";
import { useAuth } from "@/components/auth/auth-provider";
import ChristmasRoad from "./christmas-road";
import { ChristmasCamera } from "./christmas-camera";
import { type Gesture } from "@/lib/christmas-gestures";
import {
  deliveryOpen,
  christmasMorning,
  drawWish,
  treeWishes,
  houseWishes,
  type Wish,
} from "@/lib/christmas";
import { memberBoard, type OwnPost } from "@/lib/christmas-board";
import type { Scene } from "./christmas-scene";
import {
  letterRequest,
  resumeChristmas,
  type Letter,
} from "@/lib/christmas-parcel";
import { LetterDesk } from "./christmas-letter";
import { ChristmasTree } from "./christmas-tree";

const scriptFont = localFont({
  src: "./lobster.woff2",
  variable: "--christmas-script",
  preload: false,
});
const Delivery = dynamic(() => import("./christmas-delivery"));
const WishBoard = dynamic(() => import("./christmas-wishes"));

function Pinch() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M13 11V4a1.5 1.5 0 0 1 3 0v7m0-5a1.5 1.5 0 0 1 3 0v6m0-3a1.5 1.5 0 0 1 3 0v5a8 8 0 0 1-8 8h-2c-3 0-5-2-7-5l-2-3a2 2 0 0 1 3-2l3 3" />
      <path d="m5 12-1-1a2 2 0 0 1 1-3l3-1q2 0 5 5m-5 2-1.5-3 2-.5L10 13l-1 2" />
    </svg>
  );
}

function startBells() {
  const audio = new AudioContext();
  let stopped = false;
  const phrase = [
    0, 4, 7, 12, 11, 7, 4, 2, 5, 9, 12, 14, 12, 9, 7, 4, 0, 7, 11, 12, 16, 12,
    11, 7, 5, 9, 7, 4, 2, 4, 0,
  ];
  function play() {
    if (stopped) return;
    phrase.forEach((note, i) => {
      const start = audio.currentTime + i * 0.42;
      const tone = audio.createOscillator(),
        volume = audio.createGain();
      tone.frequency.value = 392 * 2 ** (note / 12);
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(
        i % 4 === 0 ? 0.07 : 0.04,
        start + 0.018,
      );
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 1.9);
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      // The audio clock pauses on the highway. A wall timer would queue
      // multiple copies of the melody while the player is away.
      const last = i === phrase.length - 1;
      if (last) tone.onended = play;
      tone.stop(start + (last ? 2.4 : 2));
    });
  }
  play();
  return {
    audio,
    stop() {
      stopped = true;
      void audio.close();
    },
  };
}

export function ChristmasHero({
  shared,
  member,
  postReady,
}: {
  shared: boolean;
  member: boolean;
  postReady: boolean;
}) {
  const { user, loading, viewerAccess, viewerLoading } = useAuth();
  const owner =
    !viewerAccess && !viewerLoading && user && !user.is_anonymous
      ? user.id
      : undefined;
  // Share the one automatic request across channel changes and account re-mounts.
  const cameraRequest = useRef(true);
  return (
    <Television
      cameraRequest={loading || viewerLoading ? null : cameraRequest}
      key={owner ?? "guest"}
      owner={owner}
      postReady={postReady}
      member={member}
      shared={shared && Boolean(owner)}
      signedIn={Boolean(owner)}
    />
  );
}

function TapeCounter() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span className="tv-time" aria-hidden="true">
      ▶ PLAY{"\u2002"}
      {[
        Math.floor(seconds / 3600) % 100,
        Math.floor(seconds / 60) % 60,
        seconds % 60,
      ]
        .map((n) => String(n).padStart(2, "0"))
        .join(":")}
    </span>
  );
}

function Television({
  cameraRequest,
  owner,
  member,
  shared,
  postReady,
  signedIn,
}: {
  member: boolean;
  shared: boolean;
  cameraRequest: { current: boolean } | null;
  owner?: string;
  signedIn: boolean;
  postReady: boolean;
}) {
  const [road, setRoad] = useState(false);
  const [gift, setGift] = useState(false);
  const [delivered, setDelivered] = useState(false);
  const [today, setToday] = useState(() => deliveryOpen(Date.now()));
  const { authOpen } = useAuth();
  const [desk, setDesk] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [letter, setLetter] = useState<Letter | null>(null);
  const [letterError, setLetterError] = useState(false);
  const [revision, refreshLetter] = useState(0);
  const receipt = useRef(0);

  useEffect(() => {
    if (!owner || !postReady) return;
    const req = new AbortController();
    const version = ++receipt.current;
    const refresh = () => refreshLetter((n) => n + 1);
    const visible = () => {
      if (!document.hidden) refresh();
    };
    window.addEventListener("econmind:medal", refresh);
    document.addEventListener("visibilitychange", visible);
    queueMicrotask(async () => {
      if (req.signal.aborted) return;
      const intent = resumeChristmas(Date.now());
      if (intent === "card") {
        setResumed(true);
        setDelivered(true);
        setHint(null);
      } else if (intent === "board") setBoard("browse");
      else if (intent) setDesk(true);
      setLetterError(false);
      try {
        const info = await letterRequest(
          owner,
          AbortSignal.any([req.signal, AbortSignal.timeout(10000)]),
          "status",
        );
        if (!req.signal.aborted && version === receipt.current) setLetter(info);
      } catch {
        if (!req.signal.aborted && version === receipt.current) {
          setLetter(null);
          setLetterError(true);
        }
      }
    });
    return () => {
      req.abort();
      window.removeEventListener("econmind:medal", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [owner, revision, today, postReady]);

  function backToTree() {
    setResumed(false);
    setDelivered(false);
    setRoad(false);
  }
  const [hint, setHint] = useState<"gift" | "road" | null>(() =>
    deliveryOpen(Date.now()) ? "gift" : null,
  );
  const [boxPlaying, setBoxPlaying] = useState(false);

  useEffect(() => {
    function onMusic(e: Event) {
      setBoxPlaying((e as CustomEvent<boolean>).detail);
    }
    window.addEventListener("econmind:musicbox", onMusic);
    const delay = christmasMorning - Date.now();
    const timer =
      delay > 0
        ? window.setTimeout(() => {
            setToday(true);
            setHint("gift");
          }, delay)
        : undefined;
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("econmind:musicbox", onMusic);
    };
  }, []);
  const [crt, setCrt] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [scattered, setScattered] = useState(false);
  const [opened, setOpened] = useState(0);
  const [selected, setWish] = useState<Wish | null>(null);
  const [board, setBoard] = useState<"write" | "browse" | null>(null);
  const [focus, setFocus] = useState(false);
  const scene = useRef<Scene | null>(null);
  // Keep the top of the TV visible when a channel or card changes height.
  function showScreen() {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const [music, setMusic] = useState(true);
  const bells = useRef<ReturnType<typeof startBells> | null>(null);
  const [mine, setMine] = useState<OwnPost | null>(null);
  const [removed, setRemoved] = useState(false);
  const [community, setWishes] = useState<Wish[]>([]);
  const wishes = shared ? community : [];
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(false);
  const audience = shared
    ? !postReady
      ? "legacy-beta"
      : member
        ? "beta"
        : "member"
    : "guest";
  const [previousShared, setPreviousShared] = useState(audience);
  // The private feed resets on a permission change. Keep the TV and camera
  // mounted when the entitlement check finishes after camera permission.
  if (previousShared !== audience) {
    setPreviousShared(audience);
    setWishes([]);
    setMine(null);
    setRemoved(false);
    if (!shared) setBoard(null);
    setFocus(false);
    setWish(null);
    setOffline(false);
    setLoading(false);
  }
  const all = [...wishes, ...houseWishes];
  const wish = all.find((w) => w.id === selected?.id);
  const reading = focus && !!wish;
  const guide = !road && !reading;
  function choose(entry: Wish | null) {
    setWish(entry);
    setFocus(!!entry);
    showScreen();
  }
  function step(delta: number) {
    const index = all.findIndex((w) => w.id === wish?.id);
    setWish(all[(index + delta + all.length) % all.length]);
  }
  function openBoard(mode: "write" | "browse") {
    showScreen();
    scene.current?.hand(null, null);
    setBoard(mode);
    setFocus(false);
  }
  function closeBoard() {
    showScreen();
    setBoard(null);
    setFocus(false);
  }
  const complete = opened >= 3;
  const drawn = useRef(new Set<string>());
  function pick() {
    setOpened((previous) => Math.min(previous + 1, 3));
    const chosen = drawWish(wishes, drawn.current);
    drawn.current.add(chosen.id);
    choose(chosen);
    setHint(deliveryOpen(Date.now()) ? "gift" : "road");
  }
  function gesture(
    action: Gesture | null,
    position: number | null,
    vertical?: number,
  ) {
    scene.current?.hand(position, vertical ?? null);
    if (!action) return;
    if (action === "fist") {
      setScattered(false);
      setFocus(false);
    }
    if (action === "open") {
      setFocus(false);
      setScattered(true);
    }
    if (action === "pinch" && !focus) {
      pick();
      setFocus(true);
    }
  }
  useEffect(() => {
    if (!music) return;
    try {
      bells.current = startBells();
    } catch {
      // A browser without Web Audio can still run the TV and the game.
      queueMicrotask(() => setMusic(false));
      return;
    }
    return () => {
      bells.current?.stop();
      bells.current = null;
    };
  }, [music]);
  useEffect(() => {
    const audio = bells.current?.audio;
    if (!audio) return;
    if (road || delivered || boxPlaying) {
      void audio.suspend().catch(() => {});
      return;
    }
    // Browsers may keep a new context suspended until a trusted interaction.
    const resume = () => {
      if (document.hidden) {
        void audio.suspend().catch(() => {});
        return;
      }
      if (!document.hidden && audio.state !== "running")
        void audio.resume().catch(() => {});
    };
    resume();
    document.addEventListener("click", resume, true);
    document.addEventListener("keydown", resume, true);
    document.addEventListener("visibilitychange", resume);
    return () => {
      document.removeEventListener("click", resume, true);
      document.removeEventListener("keydown", resume, true);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [music, road, delivered, boxPlaying]);
  const request = useRef(0);
  async function load() {
    drawn.current.clear();
    if (!shared) return;
    const token = ++request.current;
    setLoading(true);
    try {
      const board = await memberBoard(
        member,
        AbortSignal.timeout(10000),
        postReady,
      );
      if (token !== request.current) return;
      setMine(board.mine);
      setRemoved(board.removed === true);
      setOffline(false);
      setWishes((prev) => treeWishes(prev, board.entries, board.mine));
    } catch {
      if (token === request.current) {
        setWishes([]);
        setMine(null);
        setOffline(true);
      }
    } finally {
      if (token === request.current) setLoading(false);
    }
  }
  const initialLoad = useEffectEvent(() => {
    if (shared) void load();
  });
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) initialLoad();
    });
    const resume = () => {
      if (!document.hidden && active) initialLoad();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      active = false;
      request.current += 1;
    };
  }, [shared, member, postReady]);
  function openDesk() {
    showScreen();
    scene.current?.hand(null, null);
    setHint(null);
    setFocus(false);
    setDesk(true);
  }
  function reveal() {
    if (
      postReady &&
      deliveryOpen(Date.now()) &&
      !letter?.sealed &&
      !letter?.collected
    ) {
      openDesk();
      return;
    }
    drive();
  }
  function reopen() {
    window.dispatchEvent(new Event("econmind:quiet"));
    scene.current?.hand(null, null);
    showScreen();
    setFocus(false);
    setHint(null);
    setResumed(true);
    setDelivered(true);
  }
  function drive() {
    setDesk(false);
    window.dispatchEvent(new Event("econmind:quiet"));
    setGift(deliveryOpen(Date.now()));
    setHint(null);
    showScreen();
    setFocus(false);
    setScattered(false);
    scene.current?.hand(null, null);
    setRoad(true);
  }
  function tune() {
    closeBoard();
    scene.current?.hand(null, null);
    if (!playing) {
      void load();
      setOpened(0);
      setHint(today ? "gift" : null);
      setScattered(false);
      setWish(null);
    }
    setPlaying(!playing);
  }
  function unwrap() {
    pick();
  }
  return (
    <section
      className={"xmas " + scriptFont.variable}
      data-crt={crt}
      data-playing={playing}
      data-road={road}
      aria-label="EconMind Christmas special"
    >
      <div
        className="tv-set"
        data-playing={playing}
        style={{
          backgroundImage: playing
            ? "none"
            : 'url("' + withBasePath("/images/christmas/convoy.webp") + '")',
        }}
        aria-hidden="true"
      />
      {playing && !delivered && (
        <ChristmasTree
          scene={scene}
          wishes={all}
          selected={reading ? wish.id : undefined}
          scattered={scattered}
          complete={complete}
          onChoose={(id) => {
            if (desk || (board && !reading)) return;
            if (id === "gift") {
              unwrap();
              return;
            }
            choose(all.find((entry) => entry.id === id) ?? null);
          }}
        />
      )}
      {crt && !playing && <div className="tv-snow" aria-hidden="true" />}
      <button
        type="button"
        onClick={tune}
        className="tv-channel"
        title="Change channel"
        aria-label={playing ? "Switch to Channel 24" : "Switch to Channel 25"}
      >
        {playing ? "CH 25" : "CH 24"}
      </button>
      {road && (
        <ChristmasRoad
          gift={gift}
          soundOn={music}
          close={backToTree}
          onDelivered={() => setDelivered(true)}
        />
      )}
      {delivered && (
        <Delivery
          close={backToTree}
          shared={shared && signedIn}
          beta={member}
          postReady={postReady}
          resumed={resumed}
          onErased={() => {
            receipt.current += 1;
            setLetter((previous) =>
              previous ? { ...previous, sealed: false, message: null } : null,
            );
          }}
          owner={owner}
        />
      )}
      {postReady && desk && !authOpen && (
        <LetterDesk
          owner={owner}
          arrival={today}
          letter={letter}
          error={letterError}
          retry={() => refreshLetter((n) => n + 1)}
          update={(info) => {
            receipt.current += 1;
            setLetter(info);
            if (info.sealed && deliveryOpen(Date.now())) drive();
          }}
          close={() => setDesk(false)}
          onShare={
            shared && !mine?.wide && !removed && !offline
              ? () => {
                  setDesk(false);
                  openBoard("write");
                }
              : undefined
          }
          drive={drive}
        />
      )}
      {postReady &&
        playing &&
        !reading &&
        !board &&
        !road &&
        !delivered &&
        !desk &&
        !hint && (
          <button
            className="post-ticket"
            data-sealed={!!letter?.sealed}
            onClick={today ? (letter?.collected ? reopen : reveal) : openDesk}
          >
            {today ? (
              <Gift size={21} />
            ) : letter?.sealed ? (
              <MailCheck size={21} />
            ) : (
              <Mail size={21} />
            )}
            <span>
              {today
                ? letter?.collected
                  ? "Open again"
                  : "Open my gift"
                : letter?.sealed
                  ? "Wish sealed"
                  : "Make a wish"}
              <small>{today ? "Christmas delivery" : "Open Dec 25"}</small>
            </span>
          </button>
        )}
      {hint &&
        playing &&
        !board &&
        !road &&
        !delivered &&
        !desk &&
        !reading && (
          <aside className="em-hint" role="status">
            <button
              className="em-hint-action"
              onClick={today && letter?.collected ? reopen : reveal}
            >
              <Snowflake size={23} />
              <span>
                {hint === "gift"
                  ? letter?.collected
                    ? "Your music box is here"
                    : letter?.sealed
                      ? "Your letter is on the last truck"
                      : postReady
                        ? "Bring your palms together to make a wish"
                        : "Bring your palms together for a surprise."
                  : "Bring your palms together for a surprise."}
                <small>
                  {hint === "gift" && letter?.collected
                    ? "Tap to reopen · Snowflake to replay"
                    : hint === "gift" && letter?.sealed
                      ? "Hold palms together for 1s or tap here"
                      : "Hold for a second or tap here"}
                </small>
              </span>
            </button>
            <button aria-label="Dismiss tip" onClick={() => setHint(null)}>
              <X size={15} />
            </button>
          </aside>
        )}
      <div className="tv-options">
        {playing && !board && (
          <button
            aria-label={today ? "Christmas delivery" : "Snowy road"}
            title="Bring your palms together or click to discover"
            onClick={reveal}
          >
            <Snowflake size={20} />
          </button>
        )}
        <button onClick={() => setCrt(!crt)} aria-pressed={crt}>
          CRT {crt ? "on" : "off"}
        </button>
        <button onClick={() => setMusic(!music)} aria-pressed={music}>
          {music ? <Volume2 size={17} /> : <VolumeX size={17} />} Sound{" "}
          {music ? "on" : "off"}
        </button>
      </div>
      {crt && (
        <>
          <TapeCounter />
          <span className="tv-date" aria-hidden="true">
            DEC. 25 1995
          </span>
        </>
      )}
      <div key={String(playing)} aria-hidden="true" className="tv-retune" />
      <div className="tv-copy">
        {!playing ? (
          <>
            <p className="tv-kicker">EconMind OS presents</p>
            <h1>
              Merry
              <br />
              Christmas
            </h1>
            <p className="tv-description">From our little world to yours.</p>
            <div className="tv-actions">
              <button className="tv-red" onClick={tune}>
                <Gift size={19} /> Play the Christmas game
              </button>
              <Link href="/season1/my-team/#world-office">
                Enter World <ArrowRight size={16} />
              </Link>
            </div>
          </>
        ) : (
          <>
            <h1 className="tv-game-title">Merry Christmas</h1>
            <div className="tree-stage">
              {board && (
                <div className="tree-board" hidden={reading}>
                  <WishBoard
                    key={audience}
                    postReady={postReady}
                    mine={mine}
                    removed={removed}
                    setMine={(post) => {
                      setMine(post);
                      setRemoved(!post);
                    }}
                    reload={() => void load()}
                    shared={shared}
                    signedIn={signedIn}
                    offline={offline}
                    loading={loading}
                    wishes={wishes}
                    update={setWishes}
                    close={closeBoard}
                    choose={choose}
                    selected={focus ? selected?.id : undefined}
                    mode={board}
                    changeMode={setBoard}
                  />
                </div>
              )}
              {reading && (
                <article className="wish-card">
                  <button
                    aria-label="Close card"
                    className="card-close"
                    onClick={() => {
                      setFocus(false);
                      showScreen();
                    }}
                  >
                    <X size={20} />
                  </button>
                  <p dir="auto" aria-live="polite">
                    {wish.content}
                  </p>
                  <div>
                    <button aria-label="Previous wish" onClick={() => step(-1)}>
                      <ChevronLeft />
                    </button>
                    {all.findIndex((w) => w.id === wish.id) + 1} / {all.length}
                    <button aria-label="Next wish" onClick={() => step(1)}>
                      <ChevronRight />
                    </button>
                  </div>
                </article>
              )}
            </div>
            {!board && !desk && !delivered && (
              <div className="tree-controls" data-guide={guide}>
                {guide && <h2 className="gesture-title">Hand gestures</h2>}
                <div className="tree-dock">
                  <button
                    aria-pressed={!scattered && !reading}
                    onClick={() => {
                      setScattered(false);
                      choose(null);
                    }}
                  >
                    {guide ? <HandFist /> : <TreePine size={16} />}
                    <span>{guide && <strong>Fist</strong>}Gather tree</span>
                  </button>
                  <button
                    aria-pressed={scattered && !reading}
                    onClick={() => {
                      setScattered(true);
                      choose(null);
                    }}
                  >
                    {guide ? <Hand /> : <Sparkles size={16} />}
                    <span>
                      {guide && <strong>Open palm</strong>}Scatter gifts
                    </span>
                  </button>
                  <button aria-pressed={reading} onClick={unwrap}>
                    {guide ? <Pinch /> : <Gift size={16} />}
                    <span>
                      {guide && <strong>Pinch</strong>}
                      Open wish
                    </span>
                  </button>
                  {shared && (
                    <button onClick={() => openBoard("write")}>
                      <Mail size={16} />
                      {postReady ? "Public wish" : "Write a wish"}
                    </button>
                  )}
                  <button onClick={() => openBoard("browse")}>
                    Choose a wish
                  </button>
                </div>
                {guide && !hint && (
                  <small className="gesture-secret">
                    Hold palms together for 1s or tap{" "}
                    <Snowflake size={14} aria-label="the snowflake" />{" "}
                    {today ? (
                      "for a surprise."
                    ) : (
                      <button
                        className="post-mile"
                        type="button"
                        onClick={reveal}
                      >
                        Play Mile 25
                      </button>
                    )}
                  </small>
                )}
                {!road && !authOpen && (
                  <ChristmasCamera
                    autoStart={cameraRequest}
                    onHand={gesture}
                    onReveal={reveal}
                  />
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
