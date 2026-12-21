"use client";
import { useEffect, useState, useRef } from "react";
import { withBasePath } from "@/lib/base-path";
import lamps from "./globe-lights.json";

export function MusicBox({
  children,
  movable = false,
  zh = false,
}: {
  children?: React.ReactNode;
  movable?: boolean;
  zh?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const moved = useRef(false);
  function place(x: number, y: number) {
    const el = button.current!;
    const limit = (n: number, max: number) => Math.max(4, Math.min(n, max - 4));
    el.style.left = limit(x, innerWidth - el.offsetWidth) + "px";
    el.style.top = limit(y, innerHeight - el.offsetHeight) + "px";
  }
  useEffect(() => {
    const el = button.current!;
    function resize() {
      if (movable && el.style.left) place(el.offsetLeft, el.offsetTop);
    }
    function quiet() {
      player.current?.pause();
    }
    function hide() {
      if (document.hidden) quiet();
    }
    window.addEventListener("resize", resize);
    window.addEventListener("econmind:quiet", quiet);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("econmind:quiet", quiet);
      document.removeEventListener("visibilitychange", hide);
      quiet();
      if (player.current) player.current.onpause = player.current.onplay = null;
    };
  }, [movable]);
  useEffect(() => {
    if (!playing) return;
    const signal = (active: boolean) =>
      window.dispatchEvent(
        new CustomEvent("econmind:musicbox", { detail: active }),
      );
    signal(true);
    return () => {
      signal(false);
    };
  }, [playing]);
  function toggle() {
    if (!player.current) {
      const a = new Audio(withBasePath("/audio/snow-globe.mp3"));
      a.onplay = () => setPlaying(true);
      a.onpause = () => setPlaying(false);
      player.current = a;
    }
    const a = player.current;
    if (!a.paused) {
      a.pause();
      return;
    }
    window.dispatchEvent(new Event("econmind:quiet"));
    a.currentTime = 0;
    void a.play().catch(() => setPlaying(false));
  }
  const label = zh
    ? playing
      ? "暂停八音盒"
      : "播放八音盒"
    : playing
      ? "Pause music box"
      : "Play music box";
  return (
    <button
      ref={button}
      type="button"
      className={"em-globe" + (movable ? " em-pet" : "")}
      aria-pressed={playing}
      title={
        label + (movable ? (zh ? " · 拖动换位置" : " · Drag to move") : "")
      }
      aria-label={label}
      onPointerDown={(e) => {
        moved.current = false;
        if ((!movable && !children) || !e.isPrimary || e.button !== 0) return;
        const el = e.currentTarget;
        if (movable) el.setPointerCapture(e.pointerId);
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          left: el.offsetLeft,
          top: el.offsetTop,
        };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x,
          dy = e.clientY - d.y;
        if (Math.hypot(dx, dy) > 5) moved.current = true;
        if (movable && moved.current) place(d.left + dx, d.top + dy);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={(e) => {
        if (!movable || !e.key.startsWith("Arrow")) return;
        e.preventDefault();
        place(
          e.currentTarget.offsetLeft +
            (e.key === "ArrowRight" ? 16 : e.key === "ArrowLeft" ? -16 : 0),
          e.currentTarget.offsetTop +
            (e.key === "ArrowDown" ? 16 : e.key === "ArrowUp" ? -16 : 0),
        );
      }}
      onClick={(e) => {
        if (!e.detail || !moved.current) toggle();
      }}
    >
      {children ?? (
        <span
          className="em-toy"
          style={{
            backgroundImage:
              'url("' + withBasePath("/images/christmas/music-box.webp") + '")',
          }}
        >
          <span aria-hidden="true" className="em-dome">
            {Array.from({ length: movable ? 12 : 26 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: ((i * 37) % 96) + 2 + "%",
                  animationDelay: -i * 0.81 + "s",
                  animationDuration: (playing ? 1.8 : 4) + (i % 4) * 0.51 + "s",
                }}
              />
            ))}
          </span>
          {lamps.map(([left, top], i) => (
            <b
              key={i}
              style={{
                left: left + "%",
                top: top + "%",
                animationDelay: -i * 0.33 + "s",
              }}
            />
          ))}
        </span>
      )}
    </button>
  );
}
