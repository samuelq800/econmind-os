import { useEffect, useEffectEvent, useState } from "react";
import { Video, VideoOff } from "lucide-react";
import { mobileScene } from "@/lib/christmas-performance";
import { loadHands } from "@/lib/christmas-camera";
import {
  prayerTracker,
  handTracker,
  type Gesture,
} from "@/lib/christmas-gestures";

export function ChristmasCamera({
  onHand,
  onReveal,
  autoStart,
}: {
  onReveal: () => void;
  autoStart: { current: boolean } | null;
  onHand: (
    pose: Gesture | null,
    position: number | null,
    vertical?: number,
  ) => void;
}) {
  const [message, setMessage] = useState("");
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    function enter() {
      if (active && autoStart?.current && !document.hidden) {
        autoStart.current = false;
        setMessage("Allow camera access for gestures");
        setEnabled(true);
      }
    }
    queueMicrotask(enter);
    document.addEventListener("visibilitychange", enter);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", enter);
    };
  }, [autoStart]);
  const reveal = useEffectEvent(onReveal);
  const notify = useEffectEvent(onHand);
  useEffect(() => {
    if (!enabled) return;
    const el = document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    const controller = new AbortController();
    const { signal } = controller;
    const mobile = mobileScene();
    const track = handTracker();
    const prayer = prayerTracker();
    let camera: MediaStream | undefined,
      detector: Awaited<ReturnType<typeof loadHands>> | undefined;
    let timer = 0,
      prev = -1;
    function stop() {
      controller.abort();
      window.clearTimeout(timer);
      camera?.getTracks().forEach((t) => t.stop());
      camera = undefined;
      el.srcObject = null;
      detector?.close();
      detector = undefined;
    }
    function end(text: string) {
      stop();
      notify(null, null);
      setEnabled(false);
      setMessage(text);
    }
    function detect() {
      if (signal.aborted) return;
      if (el.readyState >= 2 && el.currentTime !== prev && detector) {
        prev = el.currentTime;
        try {
          const now = performance.now();
          const hands = detector.detectForVideo(el, now).landmarks;
          const aspect = el.videoWidth / el.videoHeight;
          const together = prayer(hands, aspect, now);
          if (together === "reveal") {
            end("Camera off");
            reveal();
            return;
          }
          const hand = track(
            hands.length === 1 && together === "idle" ? hands[0] : [],
            aspect,
          );
          notify(hand?.action ?? null, hand?.position ?? null, hand?.vertical);
          setMessage(
            together === "holding"
              ? "Hold your palms together…"
              : hands.length === 2
                ? "Bring palms together"
                : !hand
                  ? "Show one hand"
                  : hand.pose === "open"
                    ? "Open palm"
                    : hand.pose === "pinch"
                      ? "Pinch"
                      : hand.pose === "fist"
                        ? "Fist"
                        : "Hand detected",
          );
        } catch {
          end("Tracking stopped. Use the on-screen controls.");
          return;
        }
      }
      timer = window.setTimeout(detect, mobile ? 105 : 80);
    }
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        end("Camera unavailable · Use the buttons");
        return;
      }
      try {
        setMessage("Allow camera access for gestures");
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: mobile ? 480 : 640 },
            height: { ideal: mobile ? 360 : 480 },
            ...(mobile ? { frameRate: { ideal: 15, max: 20 } } : {}),
            facingMode: "user",
          },
          audio: false,
        });
        if (signal.aborted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        camera = stream;
        stream
          .getVideoTracks()[0]
          .addEventListener("ended", () => end("Camera disconnected."), {
            signal,
          });
        setMessage("Starting gesture controls…");
        const hands = await loadHands(signal);
        if (signal.aborted) {
          hands.close();
          return;
        }
        detector = hands;
        el.srcObject = stream;
        await el.play();
        detect();
      } catch (error) {
        if (!signal.aborted)
          end(
            error instanceof DOMException && error.name === "NotAllowedError"
              ? "Camera blocked · Use the buttons"
              : camera && !detector
                ? "Gesture model unavailable"
                : "Camera unavailable",
          );
      }
    }
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) end("Camera off.");
      },
      { signal },
    );
    window.addEventListener("pagehide", () => end("Camera off"), { signal });
    const visible = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && !signal.aborted) end("Camera off");
    });
    const hero = document.querySelector('.xmas[data-playing="true"]');
    if (hero) visible.observe(hero);
    signal.addEventListener("abort", () => visible.disconnect(), {
      once: true,
    });
    queueMicrotask(() => {
      if (!signal.aborted) void start();
    });
    return stop;
  }, [enabled]);
  return (
    <div className="tv-gestures">
      <button
        type="button"
        aria-pressed={enabled}
        onClick={() => {
          setMessage(enabled ? "" : "Allow camera access for gestures");
          if (enabled) onHand(null, null);
          setEnabled(!enabled);
        }}
      >
        {enabled ? <VideoOff size={17} /> : <Video size={17} />}
        {enabled ? "Stop camera" : "Enable gestures"}
      </button>
      <span>{message || "Video stays on this device."}</span>
      {enabled && <p>Palm · scatter　 Pinch · read　 Fist · gather</p>}
    </div>
  );
}
