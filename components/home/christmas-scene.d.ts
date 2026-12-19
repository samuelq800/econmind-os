export type Scene = {
  dispose(): void;
  hand(x: number | null, y: number | null): void;
  update(
    entries: { id: string; content: string; note: string }[],
    mode: "TREE" | "SCATTER" | "FOCUS",
    focusId: string | undefined,
    complete: boolean,
  ): void;
};
export function createChristmasScene(
  host: HTMLDivElement,
  onChoose: (id: string | null) => void,
  onLost: () => void,
  forceSoftware?: boolean,
): Scene;
