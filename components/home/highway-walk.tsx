import type { RefObject } from "react";
import { useRef, type PointerEvent } from "react";
import {
  Footprints,
  ArrowUp,
  Flashlight,
  Pause,
  Volume2,
  VolumeX,
} from "lucide-react";
import { stops } from "@/lib/highway-walk";
import type { createSession, WalkState } from "./highway-session";

type Game = RefObject<ReturnType<typeof createSession> | null>;
function TouchControls({
  game,
  state,
  zh,
}: {
  game: Game;
  state: WalkState;
  zh: boolean;
}) {
  const look = useRef<{ id: number; x: number; y: number } | null>(null);
  const stick = useRef<number | null>(null);
  function aim(e: PointerEvent<HTMLDivElement>) {
    const p = look.current;
    if (p?.id !== e.pointerId) return;
    game.current?.look(e.clientX - p.x, e.clientY - p.y);
    p.x = e.clientX;
    p.y = e.clientY;
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerId !== stick.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - rect.x - rect.width / 2,
      dy = e.clientY - rect.y - rect.height / 2;
    const radius = rect.width * 0.32;
    const len = Math.hypot(dx, dy);
    const scale = len < 6 ? 0 : 1 / Math.max(len, radius);
    e.currentTarget.style.setProperty("--dx", dx * scale * radius + "px");
    e.currentTarget.style.setProperty("--dy", dy * scale * radius + "px");
    game.current?.move(dx * scale, dy * scale);
  }
  return (
    <div className="walk-touch">
      <div
        className="walk-look"
        onPointerDown={(e) => {
          if (look.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          look.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={aim}
        onLostPointerCapture={(e) => {
          if (look.current?.id === e.pointerId) look.current = null;
        }}
      />
      <div
        className="walk-stick"
        onPointerDown={(e) => {
          if (stick.current !== null) return;
          stick.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={move}
        onLostPointerCapture={(e) => {
          if (stick.current !== e.pointerId) return;
          stick.current = null;
          game.current?.move(0, 0);
          e.currentTarget.style.removeProperty("--dx");
          e.currentTarget.style.removeProperty("--dy");
        }}
      >
        <span />
      </div>
      <div className="walk-actions">
        <button
          aria-label={zh ? "声音" : "Sound"}
          aria-pressed={state.audio}
          onClick={() => game.current?.toggleSound()}
        >
          {state.audio ? <Volume2 /> : <VolumeX />}
        </button>
        <button
          aria-label={zh ? "手电" : "Torch"}
          aria-pressed={state.flash}
          onClick={() => game.current?.toggleLight()}
        >
          <Flashlight />
        </button>
        {state.near && (
          <button className="walk-use" onClick={() => game.current?.interact()}>
            {zh ? "调查" : "Inspect"}
          </button>
        )}
      </div>
      {!state.line && !state.near && state.stage === 0 && (
        <small>
          {zh
            ? "左手移动 · 右手滑动转向"
            : "Left to move · Swipe right side to look"}
        </small>
      )}
    </div>
  );
}
export function HighwayWalk({
  game,
  state,
  zh,
}: {
  game: RefObject<ReturnType<typeof createSession> | null>;
  state: WalkState;
  zh: boolean;
}) {
  const lang = zh ? 1 : 0;
  const { mode, stage, line, near, angle, distance, locked, audio, flash } =
    state;
  const active = mode === "playing" || mode === "paused" || mode === "ended";
  const objective = stops[stage];
  return (
    <>
      {mode === "ready" && (
        <button
          className="walk-enter"
          aria-label={zh ? "按 W 走上公路" : "Press W to walk the highway"}
          aria-keyshortcuts="W"
          onClick={() => game.current?.start()}
        >
          <span>W</span>
          <Footprints />
        </button>
      )}
      {active && (
        <div className="walk-overlay" lang={zh ? "zh-CN" : "en"}>
          <div className="walk-location">
            UTAH <i /> MILE 25
          </div>
          {mode === "playing" && (
            <>
              <TouchControls game={game} state={state} zh={zh} />
              <button
                className="walk-pause"
                aria-label={zh ? "暂停" : "Pause"}
                onClick={() => game.current?.pause()}
              >
                <Pause size={14} /> <span>Esc</span>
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
              {mode === "ended" ? (
                <>
                  <p role="status">{line}</p>
                  <button onClick={() => game.current?.replayTV()}>
                    <Volume2 size={16} />
                    {audio
                      ? zh
                        ? "重听"
                        : "Replay audio"
                      : zh
                        ? "播放录音"
                        : "Play audio"}
                  </button>
                </>
              ) : (
                <>
                  <small>DEC 25　 /　 1995</small>
                  <h2>{zh ? "已暂停" : "Paused"}</h2>
                  <button autoFocus onClick={() => game.current?.start()}>
                    {zh ? "继续探索" : "Resume walk"}
                  </button>
                </>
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
