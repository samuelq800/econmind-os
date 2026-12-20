import { useEffect, useRef, useState } from "react";
import { ArrowUp, Flashlight, Pause, Volume2, VolumeX } from "lucide-react";
import { stops } from "@/lib/highway-walk";
import { createSession, initial } from "./highway-session";

export function HighwayWalk({
  onWalking,
  soundOn,
}: {
  onWalking: (active: boolean) => void;
  soundOn: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const game = useRef<ReturnType<typeof createSession> | null>(null);
  const [state, set] = useState(initial);
  const [zh] = useState(() => navigator.language.startsWith("zh"));
  const lang = zh ? 1 : 0;
  const { mode, stage, line, near, angle, distance, locked, audio, flash } =
    state;
  const active = mode === "playing" || mode === "paused" || mode === "ended";
  useEffect(() => {
    // No extra context, textures or benchmark on touch-only devices.
    if (
      !matchMedia("(any-pointer: fine)").matches ||
      !window.WebGL2RenderingContext
    )
      return;
    const frame = requestAnimationFrame(() => {
      game.current = createSession(ref.current!, lang, soundOn, set);
    });
    return () => {
      cancelAnimationFrame(frame);
      game.current?.dispose();
      game.current = null;
    };
  }, [lang, soundOn]);
  useEffect(() => {
    onWalking(active);
  }, [active, onWalking]);
  const objective = stops[stage];
  return (
    <>
      <canvas
        ref={ref}
        className="walk-world"
        data-active={active}
        aria-hidden={!active}
        tabIndex={-1}
        aria-label={zh ? "雪夜公路" : "Mile 25"}
      />
      {mode === "ready" && (
        <button
          className="walk-enter"
          aria-label={zh ? "按 W 走上公路" : "Press W to walk the highway"}
          aria-keyshortcuts="W"
          onClick={() => game.current?.start()}
        >
          W
        </button>
      )}
      {active && (
        <div className="walk-overlay" lang={zh ? "zh-CN" : "en"}>
          <div className="walk-location">
            UTAH <i /> MILE 25
          </div>
          {mode === "playing" && (
            <>
              <button
                className="walk-pause"
                onClick={() => game.current?.pause()}
              >
                <Pause size={14} /> Esc
              </button>
              {objective && (
                <div className="walk-target" data-near={near}>
                  {near ? (
                    <kbd>E</kbd>
                  ) : (
                    <ArrowUp
                      size={16}
                      style={{ transform: "rotate(" + angle + "deg)" }}
                    />
                  )}
                  <span>{objective.name[lang]}</span>
                  {!near && <small>{distance} m</small>}
                </div>
              )}
              <div className="walk-dot" />
              <p role="status" className="walk-voice">
                {line}
              </p>
              <div className="walk-controls">
                <span>
                  <kbd>WASD</kbd>
                  {zh ? "移动" : "Move"}
                </span>
                <span>
                  <kbd>Shift</kbd>
                  {zh ? "奔跑" : "Run"}
                </span>
                <span>
                  {locked
                    ? zh
                      ? "鼠标转向"
                      : "Mouse to look"
                    : zh
                      ? "拖动转向 · 点击锁定"
                      : "Drag to look · Click to capture"}
                </span>
                <span>
                  <kbd>E</kbd>
                  {zh ? "调查" : "Inspect"}
                </span>
                <span data-on={flash}>
                  <kbd>F</kbd>
                  <Flashlight size={15} />
                  {zh ? "手电" : "Torch"}
                </span>
                <span data-on={audio}>
                  <kbd>M</kbd>
                  {audio ? <Volume2 size={16} /> : <VolumeX size={16} />}
                  {audio
                    ? zh
                      ? "声音开"
                      : "Sound on"
                    : zh
                      ? "声音关"
                      : "Sound off"}
                </span>
              </div>
            </>
          )}
          {mode !== "playing" && (
            <div className="walk-stop" data-ended={mode === "ended"}>
              <small>DEC 25　 /　 1995</small>
              <h2>
                {mode === "ended"
                  ? zh
                    ? "未接来电"
                    : "Missed call"
                  : zh
                    ? "已暂停"
                    : "Paused"}
              </h2>
              {mode === "ended" ? (
                <p>{line}</p>
              ) : (
                <button autoFocus onClick={() => game.current?.start()}>
                  {zh ? "继续探索" : "Resume walk"}
                </button>
              )}
              <button
                autoFocus={mode === "ended"}
                onClick={() => game.current?.leave()}
              >
                {zh ? "返回路边电视" : "Back to roadside"}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
