import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, RotateCcw, X } from "lucide-react";
import { mobileScene } from "@/lib/christmas-performance";
import { withBasePath } from "@/lib/base-path";
import { createSession, initial } from "./highway-session";
import { HighwayWalk } from "./highway-walk";
import {
  deliveryDistance,
  roadFrameSeconds,
  passingTruck,
  glow,
  tubeWidth,
  tubeHeight,
  tubeProjection,
} from "@/lib/christmas-highway";

const asset = (name: string) =>
  withBasePath("/images/christmas/" + name + ".webp");
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
const finish = 12.8;

function nightDrive(
  back: HTMLCanvasElement,
  front: HTMLCanvasElement,
  receiver: HTMLElement,
  page: HTMLElement,
  land: HTMLImageElement,
  rig: HTMLImageElement,
  game: ReturnType<typeof createSession> | null,
  onArrive: () => void,
  gift: boolean,
) {
  const mobile = mobileScene();
  if (mobile) {
    receiver.style.width = tubeWidth / 2 + "px";
    receiver.style.height = tubeHeight / 2 + "px";
  }
  const c = back.getContext("2d")!;
  const s = front.getContext("2d")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let paused = false;
  let width = 0,
    height = 0,
    frame = 0,
    last = 0,
    time = reduced ? finish : 0,
    still = reduced,
    arrived = false,
    redraw = true;
  const snow = Array.from({ length: 570 }, () => ({
    x: Math.random(),
    y: Math.random(),
    near: Math.random() ** 2,
  }));
  function resize() {
    if (width === window.innerWidth && height === window.innerHeight) return;
    width = window.innerWidth;
    height = window.innerHeight;
    const ratio = Math.min(
      devicePixelRatio,
      mobile ? 1.35 : 1.45,
      Math.sqrt((mobile ? 620000 : 1850000) / (width * height)),
    );
    for (const canvas of [back, front]) {
      const scale = canvas === front ? Math.min(1, ratio) : ratio;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas.getContext("2d")!.setTransform(scale, 0, 0, scale, 0, 0);
    }
    redraw = true;
  }
  function paint() {
    const portrait = width < height;
    const pull = ease(time / 6.8);
    const pose = game?.project(time, pull, page);
    receiver.hidden = !!pose;
    let vx, vy, focal;
    if (pose) {
      c.clearRect(0, 0, width, height);
      // The truck travels in the oncoming lane, using the game lens.
      focal = pose.focal;
      vx = width / 2 + (focal * Math.tan(pose.yaw)) / Math.cos(pose.pitch);
      vy = height / 2 + focal * Math.tan(pose.pitch);
    } else {
      page.style.opacity = "";
      const { scale, perspective } = tubeProjection(width, height, pull);
      const drift = ease((time - 0.85) / 6.1);
      const dx = width * (portrait ? 0.155 : 0.18) * drift,
        dy = height * (portrait ? 0.091 : 0.054) * drift;
      const turn = ease((time - 0.3) / 5.7);
      const transform = `translate(-50%, -50%) translate(${dx}px, ${dy}px) perspective(${perspective}px) rotateY(${-14 * turn}deg) rotateX(${-6 * turn}deg) rotateZ(${1.65 * turn}deg) scale(${scale})`;
      page.style.transform = transform;
      // The cabinet can use half-size textures on mobile while keeping
      // exactly the same projected aperture and centre as the page.
      receiver.style.transform = mobile ? transform + " scale(2)" : transform;
      const curve = 4 + 8 * turn;
      page.style.borderRadius = curve + "% / " + (curve + 2) + "%";
      // The photographic horizon and shoulder fix the vehicle's vanishing point.
      const aspect = land.naturalWidth / land.naturalHeight;
      const w = Math.max(width, height * aspect) * (1 + (1 - drift) * 0.19);
      const h = w / aspect;
      const left = (width - w) * (portrait ? 0.46 : 0.52);
      const top = (height - h) * 0.44;
      vx = left + w * 0.445;
      vy = top + h * 0.438;
      focal = Math.min(h * 1.07, width * 0.67);
      // Only sample the visible section of the wide road in portrait mode.
      c.drawImage(
        land,
        (-left * land.naturalWidth) / w,
        (-top * land.naturalHeight) / h,
        (width * land.naturalWidth) / w,
        (height * land.naturalHeight) / h,
        0,
        0,
        width,
        height,
      );
    }
    const z = gift ? deliveryDistance(time) : still ? 12 : (10.7 - time) * 9.5;
    const headlight = clamp(1 - Math.abs(z - 4) / 14) ** 2;
    const tail = clamp(1 - Math.abs(z + 12) / 8) ** 2;
    if (still || (time > 1 && (gift || time < finish)))
      passingTruck(
        c,
        vx,
        vy,
        focal,
        z,
        rig,
        gift
          ? Math.max(-3.65, (-width * 0.224 * z) / focal)
          : pose
            ? -2.06 - pose.x
            : undefined,
        pose?.y,
      );
    if (headlight)
      glow(
        c,
        width * 0.59,
        height * 0.88,
        width * 0.65,
        height * 0.39,
        "#ffbf72",
        headlight * 0.54,
      );
    if (tail)
      glow(
        c,
        width * 0.28,
        height * 0.77,
        width * 0.47,
        height * 0.3,
        "#f52412",
        tail * 0.24,
      );
    receiver.style.setProperty(
      "--lamps",
      String(headlight * 0.74 + tail * 0.18),
    );
  }
  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    if (document.hidden) {
      last = 0;
      return;
    }
    if (last && now - last < (arrived ? 46 : 31)) return;
    if (last) time += roadFrameSeconds(now - last, gift);
    last = now;
    if (!arrived || redraw) {
      paint();
      redraw = false;
    }
    if (!arrived && time >= (gift ? 10.6 : finish)) {
      arrived = true;
      onArrive();
    }
    s.clearRect(0, 0, width, height);
    const amount = Math.min(snow.length, Math.round((width * height) / 1850));
    s.fillStyle = "#f0f6ff";
    for (let i = 0; i < amount; i++) {
      const f = snow[i],
        depth = 0.2 + f.near;
      const x =
        ((f.x * width + time * depth * 21 + 9 * Math.sin(i + time * 0.52)) %
          (width + 30)) -
        12;
      const y = ((f.y * height + time * depth * 69) % (height + 24)) - 12;
      const r = depth * 1.45;
      s.globalAlpha = (0.25 + 0.54 * f.near) * ease((time - 0.7) / 3);
      s.beginPath();
      s.ellipse(x, y, r * 0.71, r * 1.53, -0.4, 0, Math.PI * 2);
      s.fill();
    }
    if (reduced && arrived) cancelAnimationFrame(frame);
  }
  function layout() {
    resize();
    if (reduced && !paused) paint();
  }
  const resetFrameClock = () => {
    last = 0;
  };
  document.addEventListener("visibilitychange", resetFrameClock);
  window.addEventListener("resize", layout);
  resize();
  tick(performance.now());
  return {
    refresh() {
      redraw = true;
      if (reduced && arrived && !paused) paint();
    },
    pause(value: boolean) {
      if (value === paused) return;
      paused = value;
      cancelAnimationFrame(frame);
      if (!paused) {
        redraw = true;
        last = 0;
        tick(performance.now());
      }
    },

    replay() {
      still = false;
      arrived = false;
      last = 0;
      time = 0;
      cancelAnimationFrame(frame);
      tick(performance.now());
    },
    dispose() {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", resetFrameClock);
      window.removeEventListener("resize", layout);
      back.width = front.width = 0;
    },
  };
}

function Lesson({ close }: { close: () => void }) {
  const [zh, setZh] = useState(true);
  return (
    <article className="road-lesson" aria-labelledby="road-title">
      <div className="road-tools">
        <span>ECONMIND OS　 /　 1931</span>
        <button onClick={() => setZh(!zh)}>{zh ? "English" : "中文"}</button>
        <button autoFocus onClick={close} aria-label="Close story">
          <X size={20} />
        </button>
      </div>
      <div lang={zh ? "zh-CN" : "en"}>
        <h2 id="road-title">
          {zh ? "没看到商标，你想到了谁？" : "Which brand came to mind?"}
        </h2>
        {zh ? (
          <>
            <p>
              看到刚才那辆红色货车，要是你第一反应就是可口可乐，那正是品牌联想在起作用。
            </p>
            <p>
              圣诞老人穿红衣服，其实不是可口可乐的发明，早在它的圣诞广告出现之前就有了。不过从
              1931
              年起，插画家海顿·桑德布洛姆开始为可口可乐画圣诞老人：白胡子，笑眯眯，一身红袍。广告一年接一年地投，这个形象也就慢慢走进了越来越多的家庭。
            </p>
            <p>
              对一家卖冷饮的公司来说，冬天是个麻烦，天一冷，谁还想喝冰汽水？于是他们把汽水画进了圣诞夜的客厅，让人在大冷天也有理由开一瓶。
              <strong>
                如果价格不变，人们在冬天也愿意多买一些，冬季的需求曲线就整体向右移动了。
              </strong>
            </p>
          </>
        ) : (
          <>
            <p>
              If Coca-Cola came to mind the moment you saw that red truck,
              that’s brand association at work.
            </p>
            <p>
              Santa had worn red long before Coca-Cola’s Christmas ads. In 1931,
              illustrator Haddon Sundblom began painting a warm, white-bearded
              Santa for the company. Years of holiday ads helped make that
              version familiar around the world.
            </p>
            <p>
              Winter posed a problem for a cold drink. Showing a bottle in a
              Christmas living room gave families a new occasion to buy one.{" "}
              <strong>
                If shoppers want more at the same price, the winter demand curve
                shifts to the right.
              </strong>
            </p>
          </>
        )}
      </div>
      <a
        href="https://americanhistory.si.edu/explore/stories/how-santa-brought-coca-cola-cold"
        target="_blank"
        rel="noopener noreferrer"
      >
        Smithsonian · National Museum of American History ↗
      </a>
    </article>
  );
}

export default function ChristmasRoad({
  close,
  gift,
  onDelivered,
  soundOn,
}: {
  gift: boolean;
  onDelivered: () => void;
  close: () => void;
  soundOn: boolean;
}) {
  const [state, setState] = useState(initial);
  const delivered = useEffectEvent(onDelivered);
  const [zh] = useState(() => navigator.language.startsWith("zh"));
  const zhDelivery = gift && zh;
  const walking =
    state.mode === "playing" ||
    state.mode === "paused" ||
    state.mode === "ended";
  const game = useRef<ReturnType<typeof createSession> | null>(null);
  const world = useRef<HTMLCanvasElement>(null);
  const lite = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement>(null),
    front = useRef<HTMLCanvasElement>(null),
    receiver = useRef<HTMLDivElement>(null);
  const drive = useRef<ReturnType<typeof nightDrive> | null>(null);
  const ring = useRef<HTMLButtonElement>(null);
  const [phase, setPhase] = useState<
    "loading" | "playing" | "ready" | "story" | "failed" | "delivery"
  >("loading");
  const [slow, setSlow] = useState(false);
  const skipped = useRef(false);
  useEffect(() => {
    if (phase !== "loading") return;
    const timer = window.setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(timer);
  }, [phase]);
  useEffect(() => {
    let active = true;
    const page = document.querySelector<HTMLElement>(
      ".visual-pilot:has(.xmas)",
    )!;
    const previous = page.style.transform,
      opacity = page.style.opacity,
      radius = page.style.borderRadius,
      wasInert = page.inert;
    const focused = document.activeElement;
    const imgs = ["utah", "receiver", "drift", "rig"].map((name) => {
      const img = new Image();
      img.src = asset(name);
      return img;
    });
    // Choose the renderer before the bezel becomes visible. Slow or missing
    // WebGL must never hold the original lightweight drive indefinitely.
    let timeout: number | undefined;
    const probe = new Promise<void>((resolve) => {
      if (gift) {
        resolve();
        return;
      }
      let usingLight = false;
      function switchToLight() {
        if (!active || usingLight) return;
        usingLight = true;
        window.clearTimeout(timeout);
        game.current?.dispose();
        // A canvas with a WebGL context cannot subsequently become a 2D canvas.
        // Keep the original photographic drive and start the same walk from it.
        world.current!.hidden = true;
        lite.current!.hidden = false;
        game.current = createSession(
          lite.current!,
          zh ? 1 : 0,
          soundOn,
          (next) => {
            if (!active) return;
            setState(next);
            resolve();
          },
          true,
        );
        drive.current?.refresh();
      }
      if (
        (mobileScene() &&
          ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ??
            4) <= 2) ||
        !window.WebGL2RenderingContext
      ) {
        queueMicrotask(switchToLight);
        return;
      }
      // React may run setup and cleanup twice in development. Acquire the
      // WebGL context only once the mount has survived that first cleanup.
      queueMicrotask(() => {
        if (!active) return;
        world.current!.hidden = false;
        lite.current!.hidden = true;
        timeout = window.setTimeout(switchToLight, 2600);
        try {
          game.current = createSession(
            world.current!,
            zh ? 1 : 0,
            soundOn,
            (next) => {
              if (!active || usingLight) return;
              if (next.mode === "testing") return;
              window.clearTimeout(timeout);
              if (next.mode === "unavailable") {
                queueMicrotask(switchToLight);
                return;
              }
              setState(next);
              resolve();
            },
          );
        } catch {
          switchToLight();
        }
      });
    });
    Promise.all([probe, ...imgs.map((img) => img.decode())])
      .then(() => {
        if (!active || skipped.current) return;
        const box = receiver.current!;
        box.style.setProperty("--cabinet", 'url("' + imgs[1].src + '")');
        box.style.setProperty("--snowbank", 'url("' + imgs[2].src + '")');
        page.inert = true;
        document.body.style.setProperty("--tube-width", tubeWidth + "px");
        document.body.style.setProperty("--tube-height", tubeHeight + "px");
        document.body.dataset.snowRoad = "on";
        if (gift) {
          void import("./christmas-delivery");
        }
        setPhase("playing");
        drive.current = nightDrive(
          back.current!,
          front.current!,
          box,
          page,
          imgs[0],
          imgs[3],
          game.current,
          () => {
            if (gift) {
              setPhase("delivery");
              delivered();
            } else setPhase("ready");
          },
          gift,
        );
      })
      .catch(() => {
        if (active && !skipped.current) setPhase("failed");
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      game.current?.dispose();
      game.current = null;
      drive.current?.dispose();
      drive.current = null;
      delete document.body.dataset.snowRoad;
      document.body.style.removeProperty("--tube-width");
      document.body.style.removeProperty("--tube-height");
      page.inert = wasInert;
      page.style.opacity = opacity;
      page.style.transform = previous;
      page.style.borderRadius = radius;
      if (focused instanceof HTMLElement && focused.isConnected)
        focused.focus({ preventScroll: true });
    };
  }, [soundOn, zh, gift]);
  useEffect(() => {
    game.current?.enable(phase === "ready" || (!gift && phase === "failed"));
    drive.current?.pause(walking || phase === "delivery");
    if (walking || phase === "delivery") return;
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (phase === "story") setPhase("ready");
        else close();
      }
    }
    window.addEventListener("keydown", escape);
    if (phase === "ready") ring.current?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", escape);
  }, [phase, close, walking, gift, state.mode]);
  return createPortal(
    <>
      <div className="road-back" aria-hidden={!walking} data-walking={walking}>
        <canvas
          ref={world}
          className="walk-world"
          tabIndex={-1}
          aria-label={zh ? "雪夜公路" : "Mile 25"}
        />
        <canvas
          ref={lite}
          className="walk-world walk-light"
          hidden
          tabIndex={-1}
          aria-label={zh ? "雪夜公路" : "Mile 25"}
        />
        <canvas ref={back} />
        <div ref={receiver} className="road-receiver">
          <div className="road-bank" />
          <div className="road-wood" />
          <div className="road-face" />
        </div>
      </div>
      <div
        className="road-hud"
        data-walking={walking}
        role="dialog"
        aria-modal="true"
        lang={zhDelivery ? "zh-CN" : undefined}
        aria-label={
          gift
            ? zhDelivery
              ? "圣诞送礼"
              : "Christmas delivery"
            : "Christmas Eve on a snowy highway in Utah"
        }
      >
        <canvas ref={front} aria-hidden="true" />
        {phase !== "story" && phase !== "delivery" && !walking && (
          <button className="road-return" onClick={close}>
            <ArrowLeft size={17} /> {zhDelivery ? "返回圣诞树" : "Back to tree"}
          </button>
        )}
        {gift &&
          (phase === "playing" ||
            phase === "failed" ||
            (phase === "loading" && slow)) && (
            <button
              className="road-skip post-shortcut"
              onClick={() => {
                skipped.current = true;
                drive.current?.pause(true);
                setPhase("delivery");
                onDelivered();
              }}
            >
              {zh ? "去见司机" : "Meet the driver"}
            </button>
          )}
        {phase === "loading" && (
          <span className="road-loading" role="status">
            {zhDelivery ? "正在调台…" : "Tuning…"}
          </span>
        )}
        {!gift && phase === "loading" && slow && state.mode === "ready" && (
          <button
            className="road-skip post-shortcut"
            onClick={() => {
              skipped.current = true;
              setPhase("failed");
              game.current?.start();
            }}
          >
            Play Mile 25
          </button>
        )}
        {phase === "failed" && !walking && (
          <button
            className="road-loading"
            onClick={
              !gift && state.mode === "ready"
                ? () => game.current?.start()
                : close
            }
          >
            {!gift && state.mode === "ready"
              ? "Snowy road · Press W or tap the footprints"
              : zhDelivery
                ? "场景无法加载，返回圣诞树"
                : "Scene unavailable · Return"}
          </button>
        )}

        {(phase === "ready" || (!gift && phase === "failed")) && (
          <HighwayWalk game={game} state={state} zh={zh} />
        )}
        {phase === "ready" && !walking && (
          <>
            <button
              className="road-skip"
              onClick={() => {
                setPhase("playing");
                drive.current?.replay();
              }}
            >
              <RotateCcw size={15} />
              Replay
            </button>
            <button
              ref={ring}
              className="road-ring"
              onClick={() => setPhase("story")}
            >
              <span />
              Click to explore
            </button>
            <div className="road-caption">UTAH　 ·　 CHRISTMAS EVE</div>
          </>
        )}
        {phase === "story" && <Lesson close={() => setPhase("ready")} />}
      </div>
    </>,
    document.body,
  );
}
