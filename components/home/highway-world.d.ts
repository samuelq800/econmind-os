import type { Block } from "@/lib/highway-walk";
export function makeWorld(
  canvas: HTMLCanvasElement,
  gl: WebGL2RenderingContext,
  sky: HTMLImageElement,
  receiver: HTMLImageElement,
): {
  obstacles: Block[];
  resize(w: number, h: number, level: number): void;
  render(
    t: number,
    x: number,
    z: number,
    yaw: number,
    pitch: number,
    bob: number,
    light: boolean,
    stage: number,
  ): void;
  dispose(): void;
};
