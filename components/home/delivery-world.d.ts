export function createDelivery(canvas: HTMLCanvasElement, card: boolean): {
  step(index: number): void;
  look(dx: number, dy: number): void;
  music(playing: boolean): void;
  dispose(): void;
};
