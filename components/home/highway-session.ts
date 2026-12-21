import { advance, assessFrames, stops, targetAt } from "@/lib/highway-walk";
import { highwaySound } from "@/lib/highway-sound";
import { withBasePath } from "@/lib/base-path";
import type { makeWorld } from "./highway-world";
import { makeLightWorld } from "./highway-light";

export type WalkState = {
  mode: "testing" | "ready" | "playing" | "paused" | "ended" | "unavailable";
  stage: number;
  audio: boolean;
  flash: boolean;
  locked: boolean;
  line: string;
  near: boolean;
  distance: number;
  angle: number;
};
export const initial: WalkState = {
  mode: "testing",
  stage: 0,
  audio: false,
  flash: false,
  locked: false,
  line: "",
  near: false,
  distance: 0,
  angle: 0,
};
const moves = ["KeyW", "KeyA", "KeyS", "KeyD"];
async function image(name: string) {
  const img = new Image();
  img.src = withBasePath("/images/christmas/" + name + ".webp");
  await img.decode();
  return img;
}

export function createSession(
  canvas: HTMLCanvasElement,
  lang: number,
  soundOn: boolean,
  notify: (state: WalkState) => void,
  light = false,
) {
  const state = { ...initial, audio: soundOn };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const keys = new Set<string>();
  const touch = matchMedia("(any-pointer: coarse)").matches;
  let stickX = 0,
    stickY = 0;
  const controller = new AbortController();
  const { signal } = controller;
  let world:
    | ReturnType<typeof makeWorld>
    | ReturnType<typeof makeLightWorld>
    | undefined;
  let audio: ReturnType<typeof highwaySound> | undefined;
  let entry: { page: HTMLElement; eye: number; progress: number } | undefined;
  let rise = 0;
  let enabled = false;
  let frame = 0,
    previous = 0,
    elapsed = 0,
    level = 0,
    warmup = 4,
    ceiling = touch ? 0 : 3;
  let x = 4.55,
    z = 9,
    yaw = light ? -0.06 : 0.1,
    pitch = -0.11,
    stride = 0,
    bob = 0,
    ringAt = 0,
    lineUntil = 0;
  const times: number[] = [];
  const gl = light
    ? null
    : canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        powerPreference: touch ? "default" : "high-performance",
      });
  const emit = () => notify({ ...state });
  function freeMouse() {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    state.locked = false;
  }
  function dispose() {
    if (signal.aborted) return;
    controller.abort();
    if (entry) entry.page.style.opacity = "";
    cancelAnimationFrame(frame);
    freeMouse();
    audio?.dispose();
    world?.dispose();
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.width = canvas.height = 1;
  }
  function fail() {
    if (signal.aborted) return;
    dispose();
    state.mode = "unavailable";
    emit();
  }
  function resize() {
    if (state.mode === "paused") return;
    world?.resize(window.innerWidth, window.innerHeight, level);
    if (state.mode === "ended") showEnding();
    times.length = 0;
    warmup = 4;
    previous = 0;
  }
  function showEnding() {
    try {
      world?.render(elapsed, x, z, yaw, pitch, 0, false, state.stage);
    } catch {
      fail();
    }
  }
  function changeMode(mode: WalkState["mode"]) {
    state.mode = mode;
    keys.clear();
    stickX = stickY = 0;
    previous = 0;
    times.length = 0;
    cancelAnimationFrame(frame);
    if (mode !== "playing") {
      freeMouse();
      // Stop drawing the ending, but let the TV play through its static tail.
      if (mode !== "ended") audio?.pause();
    }
    emit();
  }
  function pause() {
    if (state.mode === "playing") changeMode("paused");
    if (state.mode === "ended") audio?.pause();
  }
  function syncSound() {
    if (!state.audio) {
      audio?.stopVoice();
      audio?.pause();
      return;
    }
    try {
      audio ??= highwaySound();
      audio.resume();
    } catch {
      state.audio = false;
    }
  }
  function toggleSound() {
    state.audio = !state.audio;
    syncSound();
    if (state.audio && state.line) {
      audio?.find(state.stage - 1);
      lineUntil = elapsed + 9;
    }
    emit();
  }
  function replayTV() {
    if (state.mode !== "ended") return;
    state.audio = true;
    syncSound();
    audio?.find(3);
    emit();
  }
  function grab() {
    if (touch || document.pointerLockElement === canvas) return;
    // Browsers can decline capture, e.g. right after Esc. Drag still works.
    try {
      void canvas.requestPointerLock?.()?.catch(() => {});
    } catch {}
  }
  function start() {
    if (state.mode !== "ready" && state.mode !== "paused") return;
    const resume = state.mode === "paused";
    changeMode("playing");
    syncSound();
    // Resizing an already visible WebGL buffer clears the last drive frame.
    if (resume) resize();
    canvas.focus({ preventScroll: true });
    grab();
    frame = requestAnimationFrame(tick);
  }
  function leave() {
    audio?.stopVoice();
    if (state.mode === "ended") state.stage = 0;
    state.line = "";
    state.near = false;
    state.flash = false;
    bob = stride = 0;
    if (light) {
      x = 4.55;
      z = 9;
      yaw = -0.06;
      pitch = -0.11;
    }
    changeMode("ready");
  }
  function interact() {
    if (state.mode !== "playing") return;
    if (!targetAt(state.stage, x, z, yaw)?.near) return;
    if (state.audio) audio?.find(state.stage);
    state.line = stops[state.stage].line[lang];
    state.stage++;
    state.near = false;
    lineUntil = elapsed + 9;
    if (state.stage === stops.length) {
      changeMode("ended");
      showEnding();
    } else emit();
  }
  function turn(dx: number, dy: number) {
    yaw -= dx;
    pitch = Math.max(-1.41, Math.min(1.41, pitch - dy));
  }
  function update(dt: number) {
    const down = (key: string) => Number(keys.has(key));
    turn(
      (down("ArrowRight") - down("ArrowLeft")) * dt * 1.75,
      (down("ArrowDown") - down("ArrowUp")) * dt * 1.36,
    );
    const at = advance(
      x,
      z,
      yaw,
      down("KeyW") - down("KeyS") - stickY,
      down("KeyD") - down("KeyA") + stickX,
      (keys.has("ShiftLeft") ||
      keys.has("ShiftRight") ||
      Math.hypot(stickX, stickY) > 0.91
        ? 5.4
        : 2.75) * dt,
      world!.obstacles,
    );
    const moved = Math.hypot(at.x - x, at.z - z);
    x = at.x;
    z = at.z;
    stride += moved;
    if (stride > 0.93) {
      stride -= 0.93;
      if (state.audio) audio?.step(Math.abs(x) > 4.5);
    }
    bob +=
      ((moved && !reduced
        ? 0.021 * Math.sin((stride * Math.PI * 2) / 0.93)
        : 0) -
        bob) *
      Math.min(1, dt * 15);
    const goal = targetAt(state.stage, x, z, yaw)!;
    if (state.stage === 0 && elapsed >= ringAt) {
      ringAt = elapsed + 4.6;
      if (state.audio) audio?.ring(goal.distance);
    }
    const distance = Math.round(goal.distance),
      angle = Math.round((goal.angle * 180) / Math.PI);
    const clear = state.line !== "" && elapsed > lineUntil;
    if (
      clear ||
      goal.near !== state.near ||
      distance !== state.distance ||
      angle !== state.angle
    ) {
      if (clear) state.line = "";
      state.near = goal.near;
      state.distance = distance;
      state.angle = angle;
      emit();
    }
  }
  function tick(now: number) {
    if (signal.aborted || !world) return;
    const testing = state.mode === "testing";
    if (!testing && state.mode !== "playing") return;
    if (document.hidden) {
      previous = 0;
      return;
    }
    const ms = previous ? now - previous : 0;
    previous = now;
    try {
      if (!testing) {
        const dt = Math.min(ms / 1000, 0.065);
        elapsed += dt;
        update(dt);
      }
      if (entry && rise < 1) {
        rise = Math.min(1, rise + (reduced ? 1 : Math.min(ms, 65) / 1150));
        entry.progress = rise * rise * (3 - 2 * rise);
      }
      world.render(
        elapsed,
        x,
        z,
        yaw,
        pitch,
        bob,
        state.flash,
        state.stage,
        entry,
      );
      if (
        testing &&
        ms > 150 &&
        !warmup &&
        times.filter((v) => v > 150).length >= 2
      ) {
        fail();
        return;
      }
      if (light) {
        frame = requestAnimationFrame(tick);
        return;
      }
      if (warmup) warmup--;
      else if (ms > 0) times.push(ms);
      if (times.length >= (testing ? 18 : 75)) {
        const next = Math.min(ceiling, assessFrames(times, level, testing));
        times.length = 0;
        if (next < 0) {
          fail();
          return;
        }
        // Don't bounce between tiers when the higher resolution is too heavy.
        if (next < level) ceiling = next;
        if (level !== next) {
          level = next;
          resize();
        }
        if (testing) {
          changeMode("ready");
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    } catch {
      fail();
    }
  }
  function key(event: KeyboardEvent) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing)
      return;
    const code = event.code;
    if (state.mode === "ready" && enabled && code === "KeyW") start();
    if (
      code === "KeyM" &&
      !event.repeat &&
      (state.mode === "playing" || state.mode === "ended")
    ) {
      toggleSound();
      return;
    }
    if (state.mode === "paused" || state.mode === "ended") {
      if (code === "Escape" && !event.repeat) leave();
      return;
    }
    if (state.mode !== "playing") return;
    if (code === "Escape") {
      pause();
      return;
    }
    if (code === "Tab") {
      pause();
      return;
    }
    if (
      moves.includes(code) ||
      code.startsWith("Arrow") ||
      code.startsWith("Shift")
    ) {
      event.preventDefault();
      keys.add(code);
    }
    if (event.repeat) return;
    if (code === "KeyE") interact();
    if (code === "KeyF") toggleLight();
  }
  function toggleLight() {
    state.flash = !state.flash;
    emit();
  }
  document.addEventListener(
    "pointerlockchange",
    () => {
      const locked = document.pointerLockElement === canvas;
      if (!locked && state.locked) pause();
      if (locked && state.mode !== "playing") {
        freeMouse();
        return;
      }
      state.locked = locked;
      emit();
    },
    { signal },
  );
  window.addEventListener("blur", pause, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) pause();
      if (state.mode === "testing" && world) {
        cancelAnimationFrame(frame);
        previous = 0;
        if (!document.hidden) frame = requestAnimationFrame(tick);
      }
    },
    { signal },
  );
  window.addEventListener("resize", resize, { signal });
  window.addEventListener("keydown", key, { signal });
  window.addEventListener("keyup", (e) => keys.delete(e.code), { signal });
  document.addEventListener(
    "mousemove",
    (e) => {
      if (
        state.mode === "playing" &&
        (state.locked || (e.buttons === 1 && e.target === canvas))
      )
        turn(e.movementX * 0.0022, e.movementY * 0.0022);
    },
    { signal },
  );
  canvas.addEventListener(
    "click",
    () => {
      if (state.mode === "playing" && !state.locked) grab();
    },
    { signal },
  );
  canvas.addEventListener("webglcontextlost", fail, { signal });
  async function prepare() {
    if (light) {
      world = makeLightWorld(canvas, reduced);
      resize();
      changeMode("ready");
      return;
    }
    if (!gl) {
      fail();
      return;
    }
    const [module, sky, tv] = await Promise.all([
      import("./highway-world"),
      image("mesa"),
      image("receiver"),
    ]);
    if (signal.aborted) return;
    world = module.makeWorld(canvas, gl, sky, tv);
    resize();
    frame = requestAnimationFrame(tick);
  }
  void prepare().catch(fail);
  function project(t: number, pull: number, page: HTMLElement) {
    if (
      state.mode !== "ready" ||
      !world ||
      !("drive" in world) ||
      signal.aborted
    )
      return;
    try {
      const pose = world.drive(t, pull, page);
      ({ x, z, yaw, pitch } = pose);
      elapsed = t;
      rise = ringAt = 0;
      entry = { page, eye: pose.y, progress: 0 };
      return pose;
    } catch {
      fail();
    }
  }
  return {
    start,
    leave,
    dispose,
    pause,
    replayTV,
    interact,
    toggleSound,
    toggleLight,
    move(dx: number, dy: number) {
      if (state.mode === "playing") {
        stickX = dx;
        stickY = dy;
      }
    },
    look(dx: number, dy: number) {
      if (state.mode === "playing") turn(dx * 0.005, dy * 0.005);
    },
    project,
    enable(value: boolean) {
      enabled = value;
    },
  };
}
