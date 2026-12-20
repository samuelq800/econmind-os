import type { Block } from "@/lib/highway-walk";
export function makeWorld(
  canvas: HTMLCanvasElement,
  gl: WebGL2RenderingContext,
  sky: HTMLImageElement,
  receiver: HTMLImageElement,
): {
  obstacles: Block[];
  resize(w: number, h: number, level: number): void;
  drive(
    t: number,
    pull: number,
    page: HTMLElement,
  ): {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    focal: number;
  };
  render(
    t: number,
    x: number,
    z: number,
    yaw: number,
    pitch: number,
    bob: number,
    light: boolean,
    stage: number,
    entry?: { page: HTMLElement; eye: number; progress: number },
  ): void;
  dispose(): void;
};
