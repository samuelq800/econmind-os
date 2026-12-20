"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  Music2,
  Snowflake,
} from "lucide-react";
import { withBasePath } from "@/lib/base-path";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/auth-provider";
import { houseWishes } from "@/lib/christmas";
import { MusicBox } from "@/components/medals/music-box";

type Step = "driver" | "help" | "unload" | "ribbon" | "lid" | "card";
const asset = (name: string) =>
  'url("' + withBasePath("/images/christmas/" + name + ".webp") + '")';
export default function ChristmasDelivery({
  zh,
  close,
  shared,
  canClaim,
}: {
  zh: boolean;
  close: () => void;
  shared: boolean;
  canClaim: boolean;
}) {
  const { user } = useAuth();
  const [step, setStep] = useState<Step>("driver");
  const [status, setStatus] = useState<"saving" | "saved" | "error">("saving");
  const [wish, setWish] = useState("");
  const [retry, setRetry] = useState(0);
  const [community, setCommunity] = useState(false);
  const action = useRef<HTMLButtonElement>(null);
  const start = useRef<number | null>(null);
  const driver = step === "driver" || step === "help";
  const card = step === "card";
  const text = (en: string, cn: string) => (zh ? cn : en);
  const labels = {
    driver: [
      text(
        "Hey! Could you give me a hand? I’ve got one last box in the back.",
        "嘿，能搭把手吗？后面还剩一个大箱子。",
      ),
      text("Sure, let’s go.", "好，我来帮你。"),
    ],
    help: [
      text(
        "It’s the one with the red ribbon. Easy now, there’s glass inside.",
        "就那个系着红缎带的。咱们轻点儿，里面有玻璃。",
      ),
      text("Take a look", "去车厢看看"),
    ],
    unload: [
      text("Pull the box down to unload it.", "向下拉，把箱子搬下来。"),
      text("Lift it down", "搬下包裹"),
    ],
    ribbon: [
      text("It’s yours. Go on, pull the ribbon.", "是给你的。拉开缎带看看吧。"),
      text("Untie the ribbon", "解开缎带"),
    ],
    lid: [
      text("There’s something inside…", "里面好像藏着什么……"),
      text("Lift the lid", "打开盒盖"),
    ],
  };
  const next = {
    driver: "help",
    help: "unload",
    unload: "ribbon",
    ribbon: "lid",
    lid: "card",
  } as const;
  useEffect(() => {
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [close]);
  useEffect(() => {
    action.current?.focus({ preventScroll: true });
    if (step === "driver") {
      const img = new Image();
      img.src = withBasePath("/images/christmas/cargo.webp");
    }
  }, [step]);
  useEffect(() => {
    if (!card) return;
    const req = new AbortController();
    const client = getSupabaseBrowserClient();
    async function pick() {
      let choices: string[] = [];
      try {
        const feed = shared ? await client
          ?.rpc("get_christmas_wishes")
          .abortSignal(req.signal) : null;
        if (!feed?.error && Array.isArray(feed?.data))
          choices = feed.data
            .map((row) => row.content)
            .filter((v) => typeof v === "string" && v.trim());
      } catch {
        /* The printed card still opens offline. */
      }
      if (req.signal.aborted) return;
      setCommunity(choices.length > 0);
      if (!choices.length)
        choices = houseWishes
          .map((w) => w.content)
          .filter((s) => /[\u4e00-\u9fff]/.test(s) === zh);
      setWish(choices[Math.floor(Math.random() * choices.length)]);
    }
    void pick();
    return () => req.abort();
  }, [card, zh, shared]);
  useEffect(() => {
    if (!card || !canClaim) return;
    const req = new AbortController();
    async function award() {
      try {
        const result = await getSupabaseBrowserClient()
          ?.rpc("claim_christmas_globe")
          .abortSignal(req.signal);
        if (req.signal.aborted) return;
        if (
          !user ||
          !result ||
          result.error ||
          result.data?.owner !== user.id ||
          !result.data?.medals?.some(
            (m: { id: string }) => m.id === "globe-2026",
          )
        )
          throw Error();
        setStatus("saved");
        window.dispatchEvent(new Event("econmind:medal"));
      } catch {
        if (!req.signal.aborted) setStatus("error");
      }
    }
    void award();
    return () => req.abort();
  }, [card, canClaim, user, retry]);
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      lang={zh ? "zh-CN" : "en"}
      aria-label={text("The last delivery", "最后一件包裹")}
      className="em-story"
      data-step={step}
      style={{ backgroundImage: asset(driver ? "driver" : "cargo") }}
    >
      {!card && <div aria-hidden="true" className="em-flurry" />}
      <button className="em-back" onClick={close}>
        <ArrowLeft size={17} />
        {text("Back to tree", "返回圣诞树")}
      </button>
      {!card ? (
        <>
          {!driver && (
            <button
              key={step}
              className="em-package"
              aria-label={labels[step][1]}
              onPointerDown={(e) => {
                if (!e.isPrimary) return;
                start.current = e.clientY;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (start.current === null || !e.isPrimary) return;
                const dy =
                  (e.clientY - start.current) * (step === "lid" ? -1 : 1);
                e.currentTarget.style.setProperty(
                  "--pull",
                  Math.max(0, Math.min(dy, 85)) + "px",
                );
              }}
              onPointerUp={(e) => {
                if (start.current === null) return;
                const distance =
                  (e.clientY - start.current) * (step === "lid" ? -1 : 1);
                start.current = null;
                e.currentTarget.style.removeProperty("--pull");
                if (distance > 44) setStep(next[step]);
              }}
              onPointerCancel={(e) => {
                start.current = null;
                e.currentTarget.style.removeProperty("--pull");
              }}
              onClick={() => setStep(next[step])}
            >
              <span className="em-crate">
                <span className="em-cap" />
                <span className="em-band" />
                <span className="em-label">
                  For you
                  <br />
                  <small>ECONMIND</small>
                </span>
              </span>
            </button>
          )}
          <div className="em-dialogue" key={"line-" + step}>
            <p aria-live="polite">{labels[step][0]}</p>
            <button ref={action} onClick={() => setStep(next[step])}>
              {labels[step][1]}
              {step === "unload" ? (
                <ArrowDown size={16} />
              ) : (
                <ArrowRight size={16} />
              )}
            </button>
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
            <h2>Merry Christmas</h2>
            <p>
              {text(
                "We left a light on for you at mile 25. Wherever the new year takes you, may there always be a warm room and someone glad to see you.",
                "我们在第 25 英里给你留了一盏灯。愿新的一年，无论走多远，推开门总有一屋暖光，有人笑着说，你回来啦。",
              )}
            </p>
            <em>— EconMind</em>
            {wish && (
              <div className="em-postscript">
                <small>
                  {community
                    ? text("A wish from the tree", "树上捎来的一句祝福")
                    : text("P.S.　A winter wish", "附笔 · 冬日寄语")}
                </small>
                <p dir="auto">{wish}</p>
              </div>
            )}
          </article>
          <div className="em-gift">
            <MusicBox zh={zh} />
            <p>
              <Music2 size={15} />{" "}
              {text("Tap the globe for a tune", "轻点水晶球，听一首八音盒小曲")}
            </p>
            <div role="status">
              {!canClaim ? (
                text("Enjoy the gift and the tune. Saving it as a medal is a Beta feature.", "可以拆礼物、听八音盒；收藏为勋章仍是 Beta 功能。")
              ) : status === "saved" ? (
                <>
                  <strong>
                    {text(
                      "Midnight music box · Medal collected",
                      "已获得勋章 · 雪夜八音盒",
                    )}
                  </strong>
                  <span>
                    {text(
                      "Switch companions and download the desktop pet for Windows or macOS on your profile’s medal wall.",
                      "前往个人主页的勋章墙切换挂件，查看 Windows 和 macOS 桌宠下载。",
                    )}
                  </span>
                  <Link href="/profile#medals">
                    {text("My medal wall", "我的勋章墙")} →
                  </Link>
                </>
              ) : status === "saving" ? (
                text("Saving your medal…", "正在保存勋章……")
              ) : (
                <button
                  ref={action}
                  onClick={() => {
                    setStatus("saving");
                    setRetry((n) => n + 1);
                  }}
                >
                  {text("Couldn’t save medal · Retry", "勋章尚未保存 · 重试")}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
