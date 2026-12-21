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
  const { user, openAuth } = useAuth();
  const [step, setStep] = useState<Step>("driver");
  const [status, setStatus] = useState<"ready" | "saving" | "saved" | "error">(
    "ready",
  );
  const [wish, setWish] = useState("");
  const pending = useRef<AbortController | null>(null);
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
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [close]);
  useEffect(() => {
    action.current?.focus({ preventScroll: true });
    if (step === "driver") {
      const img = new Image();
      img.src = withBasePath("/images/christmas/cargo.webp");
    }
  }, [step]);
  useEffect(() => {
    const req = new AbortController();
    async function pick() {
      const fallback = houseWishes
        .map((w) => w.content)
        .filter((s) => (zh ? /[\u4e00-\u9fff]/.test(s) : /^[A-Za-z]/.test(s)));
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
  }, [shared, zh]);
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
            <p>{text("Dear user,", "亲爱的朋友，")}</p>
            <p>
              {text(
                "Econmind wishes you a Merry Christmas and a Happy New Year!",
                "EconMind 祝你圣诞快乐，新年快乐！",
              )}
            </p>
            <p>
              {text(
                "May you continue to delve into your academic pursuits and discover the joys of economics in the coming year!",
                "愿你在新的一年里继续探索所学，在经济学中发现更多乐趣！",
              )}
            </p>
            {wish && (
              <div className="em-postscript">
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
              {status === "saved" ? (
                <>
                  <strong>
                    {text("Midnight music box collected", "已收藏雪夜八音盒")}
                  </strong>
                  <span>
                    {text(
                      "Find your code and EM-Pet downloads on your medal wall.",
                      "可在勋章墙查看兑换码和 EM-Pet 下载入口。",
                    )}
                  </span>
                  <Link href="/profile#medals">
                    {text("My medal wall", "我的勋章墙")} →
                  </Link>
                </>
              ) : !canClaim && user && !user.is_anonymous ? (
                <span>
                  {text(
                    "Switch to Beta to save this charm.",
                    "请切换到 Beta 版后再领取这枚勋章。",
                  )}
                </span>
              ) : (
                <>
                  <button disabled={status === "saving"} onClick={claim}>
                    {status === "saving"
                      ? text("Saving…", "正在保存……")
                      : status === "error"
                        ? text("Try again", "重试")
                        : text("Claim your charm", "领取勋章")}
                  </button>
                  {(!user || user.is_anonymous) && (
                    <span>
                      {text(
                        "Sign in to a Beta account to save your charm.",
                        "请登录已获 Beta 权限的账号后领取勋章。",
                      )}
                    </span>
                  )}
                  {status === "error" && (
                    <span>
                      {text(
                        "Couldn’t save your charm. Please try again.",
                        "勋章尚未保存，请重试。",
                      )}
                    </span>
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
