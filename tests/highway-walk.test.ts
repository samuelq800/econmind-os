import { afterEach, describe, expect, it, vi } from "vitest";
import {
  advance,
  assessFrames,
  cabinet,
  cabinetYaw,
  drivePose,
  stops,
  targetAt,
} from "@/lib/highway-walk";
import {
  createSession,
  initial,
  type WalkState,
} from "@/components/home/highway-session";

const render = vi.hoisted(() => vi.fn());
const dispose = vi.hoisted(() => vi.fn());
const drive = vi.hoisted(() => vi.fn());
const sound = vi.hoisted(() => ({
  find: vi.fn(),
  step: vi.fn(),
  ring: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  stopVoice: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock("@/lib/highway-sound", () => ({ highwaySound: () => sound }));
vi.mock("@/components/home/highway-world", () => ({
  makeWorld: () => ({ render, drive, dispose, resize: vi.fn(), obstacles: [] }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function walk(light = false) {
  const wnd = new EventTarget(),
    doc = new EventTarget();
  vi.stubGlobal("window", wnd);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal(
    "Image",
    class {
      async decode() {}
      removeAttribute() {}
    },
  );
  let frame: FrameRequestCallback | undefined,
    now = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frame = cb;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    frame = undefined;
  });
  const grad = { addColorStop() {} };
  const ink = new Proxy(
    { createLinearGradient: () => grad, createRadialGradient: () => grad },
    {
      get: (target, name) => Reflect.get(target, name) ?? (() => undefined),
    },
  );
  const canvas = Object.assign(new EventTarget(), {
    focus: vi.fn(),
    getContext: (name: string) =>
      light ? (name === "2d" ? ink : null) : { getExtension: () => null },
  });
  let view: WalkState = initial;
  const session = createSession(
    canvas as unknown as HTMLCanvasElement,
    0,
    false,
    (state) => {
      view = state;
    },
    light,
  );
  await vi.dynamicImportSettled();
  function frames(count: number, ms = 16) {
    for (let i = 0; i < count; i++) {
      const next = frame;
      frame = undefined;
      next?.((now += ms));
    }
  }
  const key = (code: string, type = "keydown") =>
    wnd.dispatchEvent(Object.assign(new Event(type), { code }));
  session.enable(true);
  return { frames, key, canvas, session, wnd, view: () => view };
}

describe("Mile 25", () => {
  it("completes the same four objectives with a 2D canvas and no WebGL or decoded art", async () => {
    const run = await walk(true);
    expect(run.view().mode).toBe("ready");
    run.key("KeyW");
    run.key("ShiftLeft");
    run.key("KeyF");
    run.frames(2);
    expect(run.view().flash).toBe(true);
    for (let stage = 0; stage < stops.length; stage++) {
      for (let frame = 0; frame < 800 && !run.view().near; frame++) {
        const angle = run.view().angle;
        run.key("KeyW", Math.abs(angle) < 30 ? "keydown" : "keyup");
        run.key("ArrowLeft", angle < -5 ? "keydown" : "keyup");
        run.key("ArrowRight", angle > 5 ? "keydown" : "keyup");
        run.frames(1, 32);
      }
      expect(run.view().near).toBe(true);
      run.key("KeyE");
      expect(run.view().stage).toBe(stage + 1);
      run.frames(1, 32);
    }
    expect(run.view().mode).toBe("ended");
    run.key("Escape");
    expect(run.view().mode).toBe("ready");
    expect(run.view().stage).toBe(0);
    run.session.dispose();
    expect(render).not.toHaveBeenCalled();
  });

  it.each([
    [420, 830],
    [1024, 768],
    [1280, 720],
    [3440, 1440],
  ])("lets W clear the TV and reach the phone at %i x %i", (w, h) => {
    const center = {
      x:
        cabinet.x - 0.094 * Math.cos(cabinetYaw) + 0.286 * Math.sin(cabinetYaw),
      y: 0.748,
      z:
        cabinet.z + 0.094 * Math.sin(cabinetYaw) + 0.286 * Math.cos(cabinetYaw),
    };
    const pose = drivePose(
      w,
      h,
      h / 2 / Math.tan((65 * Math.PI) / 360),
      1,
      0.712,
      center,
    );
    let { x, z } = pose;
    for (let i = 0; i < 220 && !targetAt(0, x, z, pose.yaw)?.near; i++) {
      ({ x, z } = advance(x, z, pose.yaw, 1, 0, 0.1, [cabinet]));
    }
    expect(targetAt(0, x, z, pose.yaw)?.near).toBe(true);
  });
  it("allows simultaneous stick and look input and releases movement on pause", async () => {
    const run = await walk();
    run.frames(30);
    run.session.start();
    run.session.move(0, -1);
    run.session.look(10, 5);
    run.frames(5);
    const [, x, z, yaw, pitch] = render.mock.lastCall!;
    expect(z).toBeLessThan(9);
    expect(yaw).toBeCloseTo(0.05);
    expect(pitch).toBeCloseTo(-0.135);
    run.session.pause();
    run.session.start();
    run.frames(4);
    expect(render.mock.lastCall!.slice(1, 5)).toEqual([x, z, yaw, pitch]);
    run.session.dispose();
  });
  it("keeps W inactive during the drive and starts at the final camera pose", async () => {
    const run = await walk();
    run.session.enable(false);
    run.frames(30);
    run.key("KeyW");
    expect(run.view().mode).toBe("ready");
    const page = { style: {} } as HTMLElement;
    drive.mockReturnValue({
      x: 5.1,
      y: 1.1,
      z: 8.05,
      yaw: -0.06,
      pitch: -0.085,
      focal: 600,
    });
    run.session.project(12.8, 1, page);
    run.session.enable(true);
    run.key("KeyW");
    run.frames(1);
    expect(render).toHaveBeenLastCalledWith(
      12.8,
      5.1,
      8.05,
      -0.06,
      -0.085,
      0,
      false,
      0,
      { page, eye: 1.1, progress: 0 },
    );
    run.frames(80);
    expect(render.mock.lastCall![8].progress).toBe(1);
    run.session.dispose();
  });
  it("uses frame pacing, tolerates isolated stalls and steps down before exiting", () => {
    expect(assessFrames([215, ...Array(17).fill(16)], 0, true)).toBe(1);
    expect(assessFrames(Array(18).fill(33), 0, true)).toBe(0);
    expect(assessFrames(Array(18).fill(78), 2, false)).toBe(1);
    expect(assessFrames(Array(18).fill(78), 0, false)).toBe(-1);
  });
  it("never enables a slow scene and releases its resources", async () => {
    const run = await walk();
    run.frames(25, 80);
    run.key("KeyW");
    expect(run.view().mode).toBe("unavailable");
    expect(dispose).toHaveBeenCalledTimes(1);
  });
  it("allows diagonal motion without a speed boost, slides at the cabin and stays in bounds", () => {
    const diagonal = advance(0, 0, 0, 1, 1, 1, []);
    expect(Math.hypot(diagonal.x, diagonal.z)).toBeCloseTo(1);
    const wall = advance(10, -61.7, 0, 1, 1, 0.3, [
      { x: 10, z: -64, rx: 2.25, rz: 2 },
    ]);
    expect(wall.x).toBeGreaterThan(10);
    expect(wall.z).toBe(-61.7);
    expect(advance(23, 28, 0, -1, 1, 0.3, [])).toEqual({ x: 23, z: 28 });
    expect(targetAt(0, 6, -6, Math.PI)?.near).toBe(false);
  });
  it("only enters on W, pauses on blur, clears held keys and handles context loss", async () => {
    const run = await walk();
    run.frames(30);
    for (const key of ["KeyA", "KeyS", "KeyD"]) run.key(key);
    expect(run.view().mode).toBe("ready");
    run.key("KeyW");
    run.frames(80);
    expect(run.view().distance).toBeLessThan(17);
    run.wnd.dispatchEvent(new Event("blur"));
    expect(run.view().mode).toBe("paused");
    const distance = run.view().distance;
    run.session.start();
    run.frames(60);
    expect(run.view().distance).toBe(distance);
    run.canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(run.view().mode).toBe("unavailable");
    run.session.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
  it.each([true, false])(
    "requires nearby clues and lets the last line finish (audio %s)",
    async (enabled) => {
      const run = await walk();
      run.frames(26);
      run.session.start();
      if (enabled) run.key("KeyM");
      run.frames(2);
      run.key("KeyE");
      expect(run.view().stage).toBe(0);
      for (const [i, stop] of stops.entries()) {
        const [, x, z, yaw] = render.mock.lastCall!;
        const angle = Math.atan2(stop.x - x, z - stop.z) + yaw;
        // Aim with the keyboard when pointer lock isn't available.
        const turn = angle > 0 ? "ArrowRight" : "ArrowLeft";
        run.key(turn);
        run.frames(Math.round(Math.abs(angle) / (0.016 * 1.75)));
        run.key(turn, "keyup");
        run.key("KeyW");
        for (let j = 0; j < 1900 && !run.view().near; j++) run.frames(1);
        run.key("KeyW", "keyup");
        expect(run.view().near).toBe(true);
        run.key("KeyE");
        expect(run.view().stage).toBe(i + 1);
        run.frames(1);
      }
      expect(run.view().mode).toBe("ended");
      expect(sound.find.mock.calls).toEqual(
        enabled ? [[0], [1], [2], [3]] : [],
      );
      expect(sound.pause).not.toHaveBeenCalled();
      run.session.replayTV();
      expect(sound.find).toHaveBeenLastCalledWith(3);
      run.key("KeyM");
      expect(sound.stopVoice).toHaveBeenCalledOnce();
      expect(sound.pause).toHaveBeenCalledOnce();
      run.key("KeyM");
      expect(sound.find).toHaveBeenLastCalledWith(3);
      run.session.leave();
      expect(sound.stopVoice).toHaveBeenCalledTimes(2);
      expect(run.view().stage).toBe(0);
      run.session.dispose();
    },
  );
});
