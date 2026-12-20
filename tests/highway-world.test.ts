import { afterEach, expect, it, vi } from "vitest";
import { makeWorld } from "@/components/home/highway-world";

// Keep Three's real transforms and camera projection. Only stub GPU drawing
// and unrelated scenery that requires the browser's texture APIs.
vi.mock("three", async (original) => ({
  ...(await original<object>()),
  WebGLRenderer: class {
    debug = {};
    setSize() {}
    setRenderTarget() {}
    dispose() {}
    render(
      scene: { updateMatrixWorld(): void },
      camera: { updateMatrixWorld(): void },
    ) {
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
    }
  },
}));
vi.mock("@/components/home/highway-ground", () => ({
  buildGround: () => vi.fn(),
}));
vi.mock("@/components/home/highway-props", () => ({
  buildProps: () => ({ obstacles: [], update: vi.fn() }),
}));
vi.mock("@/components/home/highway-scrub", () => ({ buildScrub: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([3, 4])(
  "restores the original front-facing TV and glass after leaving stage %i",
  (stage) => {
    vi.stubGlobal("devicePixelRatio", 1);
    const image = {} as HTMLImageElement;
    const world = makeWorld(
      { height: 1294 } as HTMLCanvasElement,
      { isContextLost: () => false } as WebGL2RenderingContext,
      image,
      image,
    );
    const page = { style: {} } as HTMLElement;
    world.resize(2554, 1294, 1);
    const initial = world.drive(12.8, 1, page);
    const glass = page.style.transform;
    world.render(35, 10, -61, 0, 0, 0, false, 3);
    if (stage === 4) world.render(64, 6, 5, 0, 0, 0, false, 4);
    expect(world.drive(12.8, 1, page)).toEqual(initial);
    expect(page.style.transform).toBe(glass);
    world.dispose();
  },
);
