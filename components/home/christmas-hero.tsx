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
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Scene } from "./christmas-scene";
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

export function ChristmasHero({ shared, member }: { shared: boolean; member: boolean }) {
  const { user } = useAuth();
  return (
    <Television
      key={JSON.stringify([user?.id, member, shared])}
      member={member}
      shared={shared}
      signedIn={Boolean(user && !user.is_anonymous)}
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
  member,
  shared,
  signedIn,
}: {
  member: boolean;
  shared: boolean;
  signedIn: boolean;
}) {
  const [road, setRoad] = useState(false);
  const [gift, setGift] = useState(false);
  const [delivered, setDelivered] = useState(false);
  const [today, setToday] = useState(() => deliveryOpen(Date.now()));
  function backToTree() {
    setDelivered(false);
    setRoad(false);
  }
  const [hint, setHint] = useState<"gift" | "road" | null>(() =>
    deliveryOpen(Date.now()) ? "gift" : null,
  );
  const [boxPlaying, setBoxPlaying] = useState(false);
  const zh = navigator.language.startsWith("zh");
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
  const [wishes, setWishes] = useState<Wish[]>([]);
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
  const [offline, setOffline] = useState(false);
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
    if (road || boxPlaying) {
      void audio.suspend().catch(() => {});
      return;
    }
    // Browsers may keep a new context suspended until a trusted interaction.
    const resume = () => {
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
  }, [music, road, boxPlaying]);
  const request = useRef(0);
  const [loading, setLoading] = useState(false);
  async function load() {
    drawn.current.clear();
    if (!shared) return;
    const token = ++request.current;
    setLoading(true);
    try {
      const client = getSupabaseBrowserClient()!;
      const [feed, mine] = await Promise.all([
        client.rpc("get_christmas_wishes"),
        signedIn ? client.rpc("get_my_christmas_wish") : null,
      ]);
      if (token !== request.current) return;
      if (feed.error || !Array.isArray(feed.data)) throw feed.error;
      setOffline(Boolean(mine?.error));
      setWishes((prev) =>
        treeWishes(
          prev,
          feed.data,
          mine?.data?.approved === true ? mine.data : null,
        ),
      );
    } catch {
      if (token === request.current) setOffline(true);
    } finally {
      if (token === request.current) setLoading(false);
    }
  }
  const initialLoad = useEffectEvent(() => {
    void load();
  });
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) initialLoad();
    });
    return () => {
      active = false;
    };
  }, [shared]);
  function reveal() {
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
            if (board && !reading) return;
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
      {delivered && <Delivery zh={zh} close={backToTree} shared={shared} canClaim={member} />}
      {hint && playing && !board && !road && (
        <aside className="em-hint" role="status">
          <button className="em-hint-action" onClick={reveal}>
            <Snowflake size={23} />
            <span>
              {hint === "gift"
                ? zh
                  ? "双手合十，领取你的圣诞礼物！"
                  : "Bring your palms together to claim your Christmas gift!"
                : zh
                  ? "双手合十，看看雪夜里有什么。"
                  : "Bring your palms together for a surprise."}
              <small>
                {zh ? "保持一秒，或点这里" : "Hold for a second or tap here"}
              </small>
            </span>
          </button>
          <button
            aria-label={zh ? "关闭提示" : "Dismiss tip"}
            onClick={() => setHint(null)}
          >
            <X size={15} />
          </button>
        </aside>
      )}
      <div className="tv-options">
        {playing && !board && (
          <button
            aria-label={today ? (zh ? "圣诞送礼" : "Christmas delivery") : "Snowy road"}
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
            {!board && (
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
                        Write a wish
                      </button>
                    )}
                  <button onClick={() => openBoard("browse")}>
                    Choose a wish
                  </button>
                </div>
                {guide && !hint && (
                  <small className="gesture-secret">
                    Hold palms together for 1s or tap{" "}
                    <Snowflake size={14} aria-label="the snowflake" /> for a
                    surprise.
                  </small>
                )}
                {!road && (
                  <ChristmasCamera
                    autoStart={null}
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
