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
const releases = "https://github.com/EconMind/EM-Pet/releases";
const previewTag = "v1.1.0-beta.1";
const preview = `${releases}/download/${previewTag}/`;
function Downloads({ zh }: { zh: boolean }) {
  return (
    <>
      <div className="em-download">
        EM-Pet
        <a href={`${releases}/tag/v1.0.0`}>
          {zh ? "稳定版下载 · v1.0.0" : "Stable downloads · v1.0.0"}
        </a>
        Windows MSI · macOS ZIP
      </div>
      <p>
        {zh
          ? "这两个版本均未经 Windows 发布者签名或 Apple 公证。系统可能阻止安装，请保持系统防护开启。"
          : "Both releases lack Windows publisher signing and Apple notarization. Your system may block installation. Keep device protections enabled."}
      </p>
      <PreviewDownloads zh={zh} />
    </>
  );
}
function PreviewDownloads({ zh }: { zh: boolean }) {
  const win = process.env.NEXT_PUBLIC_EM_PET_WINDOWS_URL;
  const mac = process.env.NEXT_PUBLIC_EM_PET_MACOS_URL;
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer">
        {zh ? "自愿试用 EM-Pet 1.1 Beta" : "Optional preview · EM-Pet 1.1 Beta"}
      </summary>
      <div className="em-download">
        <a href={`${releases}/tag/${previewTag}`}>
          {zh ? "预览版说明" : "Preview release notes"}
        </a>
        {win?.startsWith("https://") ? (
          <a href={win}>Windows ↓</a>
        ) : (
          <>
            <a href={preview + "EM-Pet-Windows-x64.zip"}>Windows ZIP ↓</a>
            <a href={preview + "EM-Pet-Windows-x64.exe"}>Windows EXE ↓</a>
          </>
        )}
        <a
          href={
            mac?.startsWith("https://")
              ? mac
              : preview + "EM-Pet-macOS-Universal.zip"
          }
        >
          macOS ↓
        </a>
      </div>
      <p>
        {zh
          ? "预览版不会自动退回稳定版 v1.0.0。"
          : "The preview won’t automatically revert to stable v1.0.0."}
      </p>
    </details>
  );
}
function Code({ zh }: { zh: boolean }) {
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      let value = code;
      if (!value) {
        const result = await getSupabaseBrowserClient()?.rpc("my_pet_code", {
          p_medal: "globe-2026",
        });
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
      <p>
        {zh
          ? "长按桌宠，选择 Redeem，粘贴兑换码。首次兑换需联网。"
          : "Hold your pet, choose Redeem and paste your code while online."}
      </p>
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
            {globe && !failed && <Code key={owner} zh={zh} />}
          </>
        )}
        <Downloads zh={zh} />
      </div>
      {globe && <MusicBox zh={zh} />}
    </section>
  );
}
