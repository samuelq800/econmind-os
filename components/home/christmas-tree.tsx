import { useEffect, useEffectEvent, useRef, useState } from "react";
import { wishLabel, type Wish } from "@/lib/christmas";
import type { Scene } from "./christmas-scene";

export function ChristmasTree({
  wishes,
  selected,
  scattered,
  complete,
  onChoose,
  scene,
}: {
  wishes: Wish[];
  selected?: string;
  scattered: boolean;
  complete: boolean;
  onChoose: (id: string | null) => void;
  scene: { current: Scene | null };
}) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const pick = useEffectEvent(onChoose);
  const sync = useEffectEvent(() => {
    scene.current?.update(
      wishes.map((w) => ({
        id: w.id,
        content: w.content,
        note: wishLabel(w) || "EconMind · Christmas 2026",
      })),
      selected ? "FOCUS" : scattered ? "SCATTER" : "TREE",
      selected,
      complete,
    );
  });
  useEffect(() => {
    let active = true;
    import("./christmas-scene")
      .then(({ createChristmasScene }) => {
        if (!active) return;
        scene.current = createChristmasScene(host.current!, (id) => pick(id));
        sync();
      })
      .catch((e) => {
        if (active) {
          console.error("Christmas scene unavailable", e);
          setFailed(true);
        }
      });
    return () => {
      active = false;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [scene]);
  useEffect(() => {
    sync();
  }, [wishes, selected, scattered, complete]);
  return (
    <div ref={host} className="tv-glass" aria-hidden="true">
      {failed && <span>3D view unavailable. Choose a wish below.</span>}
    </div>
  );
}
