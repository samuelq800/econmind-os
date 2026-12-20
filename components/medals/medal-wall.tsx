"use client";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { useMemorialMode } from "@/components/layout/memorial-mode-provider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { MusicBox } from "./music-box";

type Wall = {
  owner: string;
  selection: string;
  medals: { id: string; earned: string }[];
};
const platforms = [
  ["Windows", process.env.NEXT_PUBLIC_GLOBE_WINDOWS_URL],
  ["macOS", process.env.NEXT_PUBLIC_GLOBE_MACOS_URL],
] as const;
function useWall(owner: string | undefined) {
  const [wall, setWall] = useState<Wall | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!owner) return;
    const req = new AbortController();
    const load = () => refresh((n) => n + 1);
    window.addEventListener("econmind:medal", load);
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
    };
  }, [owner, revision]);
  return {
    wall: wall?.owner === owner ? wall : null,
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
  const id = wall.selection === "latest" ? wall.medals[0]?.id : wall.selection;
  return id === "globe-2026" && wall.medals.some((m) => m.id === id) ? (
    <MusicBox key={owner} movable zh={navigator.language.startsWith("zh")} />
  ) : null;
}

export function MedalWall({ owner }: { owner: string }) {
  const { wall, setWall, failed, retry } = useWall(owner);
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
        {!wall ? (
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
            ) : (
              <p>
                {zh
                  ? "你获得的勋章会陈列在这里。"
                  : "Your medals will appear here."}
              </p>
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
                {globe && (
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
            {globe && (
              <div className="em-download">
                {zh ? "下载桌宠" : "Desktop downloads"}
                {platforms.map(([name, url]) =>
                  url?.startsWith("https://") ? (
                    <a key={name} href={url} rel="noopener noreferrer">
                      {name} ↓
                    </a>
                  ) : (
                    <span key={name}>
                      {name} · {zh ? "即将开放" : "Coming soon"}
                    </span>
                  ),
                )}
              </div>
            )}
          </>
        )}
      </div>
      {globe && <MusicBox zh={zh} />}
    </section>
  );
}
