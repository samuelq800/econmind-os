"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import { useAuth } from "@/components/auth/auth-provider";
import { useMemorialMode } from "@/components/layout/memorial-mode-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { downloads } from "@/lib/em-pet";
import { PetDownloads } from "./pet-downloads";
import { PairedDesktops } from "./pet-devices";
import { MusicBox } from "./music-box";

type Wall = {
  owner: string;
  selection: string;
  medals: { id: string; earned: string }[];
  includedPets?: string[];
};

function includesMusicBox(wall?: Wall | null) {
  return (
    Array.isArray(wall?.includedPets) &&
    wall.includedPets.includes("globe-2026")
  );
}
function Code({ zh }: { zh: boolean }) {
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function copy() {
    try {
      let value = code;
      if (!value) {
        const result = await getSupabaseBrowserClient()?.rpc("my_pet_code", {
          p_medal: "globe-2026",
        });
        if (!alive.current) return;
        if (!result || result.error || typeof result.data !== "string") {
          setMessage(
            zh ? "暂时无法获取兑换码" : "Code unavailable. Try again.",
          );
          return;
        }
        value = result.data;
        setCode(value);
      }
      await navigator.clipboard.writeText(value);
      setMessage(zh ? "已复制" : "Copied");
    } catch {
      setMessage(zh ? "请重试或手动复制" : "Retry or copy manually");
    }
  }
  return (
    <div className="em-code">
      <p>
        {zh
          ? "若使用早期版本，长按桌宠，选择 Redeem 并粘贴兑换码。1.0 选择 Save，1.1 选择 Redeem。首次兑换需联网。请保密，持码者均可解锁。"
          : "Using v1.0 or 1.1? Hold your pet, choose Redeem and paste the code while online. Choose Save in 1.0 or Redeem in 1.1. Keep this reusable code private. Anyone with it can unlock your charm."}
      </p>
      <button type="button" onClick={copy}>
        {zh ? "复制桌宠兑换码" : "Copy EM-Pet code"}
      </button>{" "}
      <span role="status">{message}</span>
      {code && (
        <input
          aria-label="EM-Pet code"
          readOnly
          onFocus={(e) => e.currentTarget.select()}
          value={code}
        />
      )}
    </div>
  );
}
function useWall(owner: string | undefined) {
  const [wall, setWall] = useState<Wall | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!owner) return;
    const req = new AbortController();
    const load = () => refresh((n) => n + 1);
    window.addEventListener("econmind:medal", load);
    const visible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", visible);
    async function read() {
      try {
        const result = await getSupabaseBrowserClient()
          ?.rpc("my_medal_wall")
          .abortSignal(req.signal);
        if (req.signal.aborted) return;
        if (!result || result.error || result.data?.owner !== owner)
          throw Error();
        setWall(result.data);
        setFailed(false);
      } catch {
        if (!req.signal.aborted) setFailed(true);
      }
    }
    void read();
    return () => {
      req.abort();
      window.removeEventListener("econmind:medal", load);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [owner, revision]);
  const included = wall?.owner === owner && includesMusicBox(wall);
  useEffect(() => {
    if (!owner || !included) return;
    // Role-only companions are rechecked while the tab remains open.
    const timer = window.setInterval(() => {
      if (!document.hidden) refresh((n) => n + 1);
    }, 60000);
    return () => window.clearInterval(timer);
  }, [included, owner]);
  return {
    wall: !failed && wall?.owner === owner ? wall : null,
    setWall,
    failed,
    retry: () => refresh((n) => n + 1),
  };
}

export function HomeCompanion() {
  const { user, viewerAccess, viewerLoading, loading } = useAuth();
  const { enabled } = useMemorialMode();
  const owner =
    !enabled &&
    !viewerAccess &&
    !loading &&
    !viewerLoading &&
    !user?.is_anonymous
      ? user?.id
      : undefined;
  const { wall } = useWall(owner);
  if (!owner || !wall) return null;
  const id =
    wall.selection === "latest"
      ? (wall.medals[0]?.id ?? wall.includedPets?.[0])
      : wall.selection;
  return id === "globe-2026" &&
    (wall.medals.some((m) => m.id === id) || includesMusicBox(wall)) ? (
    <MusicBox key={owner} movable zh={navigator.language.startsWith("zh")} />
  ) : null;
}

export function MedalWall({ owner }: { owner: string }) {
  const { wall, setWall, failed, retry } = useWall(owner);
  const { showChristmas, shared, postReady, seasonal } = useMemorialMode();
  const { viewerAccess, viewerLoading } = useAuth();
  const { ready: syncEnabled, syncPreview } = downloads();
  useEffect(() => {
    if (window.location.hash === "#medals")
      document.getElementById("medals")?.scrollIntoView({ block: "center" });
  }, []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const zh =
    (!!wall || failed) &&
    typeof navigator !== "undefined" &&
    navigator.language.startsWith("zh");
  const globe = wall?.medals.find((m) => m.id === "globe-2026");
  const included = includesMusicBox(wall);
  const hasPet = !!globe || included;
  async function choose(selection: string) {
    setSaving(true);
    setError(false);
    try {
      const result = await getSupabaseBrowserClient()?.rpc("choose_companion", {
        p_selection: selection,
      });
      if (!result || result.error || result.data?.owner !== owner)
        throw Error();
      setWall(result.data);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <section id="medals" className="em-wall">
      <div>
        <small>
          ECONMIND　/　{String(wall?.medals.length ?? 0).padStart(2, "0")}
        </small>
        <h2>{zh ? "勋章墙" : "Medal wall"}</h2>
        {!wall || failed ? (
          failed ? (
            <button onClick={retry}>
              {zh ? "暂时无法加载，点击重试" : "Couldn’t load medals. Retry"}
            </button>
          ) : (
            <p>{zh ? "正在加载…" : "Loading…"}</p>
          )
        ) : (
          <>
            {globe ? (
              <>
                <h3>
                  {zh ? "雪夜八音盒" : "Midnight music box"}　·　
                  {new Date(globe.earned).toLocaleDateString(
                    zh ? "zh-CN" : "en-US",
                  )}
                </h3>
                <p>
                  {zh
                    ? "在首页拖动水晶球，轻点就能听一首小曲。"
                    : "Drag the globe on your home screen. Tap it to play a tune."}
                </p>
              </>
            ) : included ? (
              <>
                <h3>{zh ? "雪夜八音盒" : "Midnight music box"} · Superme</h3>
                <p>
                  {zh
                    ? "已自动解锁全部桌宠。在支持登录的 EM-Pet 中连接此账户即可同步。圣诞礼物仍可在 12 月 25 日拆开。"
                    : "All pets are included with Superme. Connect this account in a sign-in enabled EM-Pet build to sync. Your Christmas gift is still yours to open on December 25."}
                </p>
                {syncPreview && (
                  <p>
                    {zh
                      ? "请展开下方「浏览器登录」下载试用版。Superme 权限无需兑换码，也不会生成兑换码。"
                      : "Expand Browser sign-in below for the preview. Superme access syncs without a redemption code and does not issue one."}
                  </p>
                )}
              </>
            ) : (
              <p>
                {zh
                  ? "你获得的勋章会陈列在这里。"
                  : "Your medals will appear here."}
              </p>
            )}
            {!globe &&
              showChristmas &&
              postReady &&
              shared &&
              !viewerAccess &&
              !viewerLoading && (
                <div className="em-download">
                  <Link href="/" prefetch={false}>
                    {zh
                      ? "去圣诞树下许愿或拆礼物"
                      : "Visit the tree to make a wish or open your gift"}{" "}
                    →
                  </Link>
                </div>
              )}
            <label>
              {zh ? "首页挂件" : "Home companion"}
              <select
                value={wall.selection}
                disabled={saving}
                onChange={(e) => void choose(e.target.value)}
              >
                <option value="latest">
                  {zh ? "最近获得（默认）" : "Newest earned (default)"}
                </option>
                {hasPet && (
                  <option value="globe-2026">
                    {zh ? "雪夜八音盒" : "Midnight music box"}
                  </option>
                )}
                <option value="hidden">
                  {zh ? "隐藏挂件" : "Hide companion"}
                </option>
              </select>
            </label>
            {error && (
              <p role="alert">
                {zh
                  ? "没有保存成功，请重试。"
                  : "Couldn’t save. Please try again."}
              </p>
            )}
            {globe && !syncEnabled && <Code key={owner} zh={zh} />}
          </>
        )}
        <PetDownloads zh={zh} />
        {globe && syncEnabled && (
          <details className="post-devices">
            <summary>
              {zh
                ? "使用 1.0 或 1.1？通过兑换码启用"
                : "Using 1.0 or 1.1? Redeem with a code"}
            </summary>
            <Code key={owner} zh={zh} />
          </details>
        )}
        {wall && !failed && (postReady || !seasonal || syncEnabled) && (
          <PairedDesktops key={owner} />
        )}
      </div>
      {hasPet && !failed && <MusicBox zh={zh} />}
    </section>
  );
}
