import { withBasePath } from "@/lib/base-path";
import type { Point } from "./christmas-gestures";

type Detector = {
  detectForVideo(frame: HTMLVideoElement, ms: number): { landmarks: Point[][] };
  close(): void;
};

// Decode into one typed array. Uint8Array.from on a multi-megabyte
// string can temporarily allocate an array of millions of JS values.
function decodeInline(text: string) {
  const bytes = atob(text);
  const data = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) data[i] = bytes.charCodeAt(i);
  return data;
}

// The standalone HTML embeds the same pinned gzip bytes as the site's lazy assets.
async function asset(name: string, signal: AbortSignal) {
  const inline =
    process.env.NEXT_PUBLIC_CHRISTMAS_STANDALONE === "true"
      ? document.getElementById("mp-" + name)
      : null;
  const res = inline
    ? new Response(decodeInline(inline.textContent!.trim()))
    : await fetch(withBasePath("/christmas-hands/" + name + ".bin"), {
        signal,
      });
  if (!res.ok || !res.body) throw new Error("Missing hand model");
  return new Response(
    res.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}
export async function loadHands(signal: AbortSignal): Promise<Detector> {
  const [runtime, loader, wasm, model] = await Promise.all(
    ["runtime", "loader", "wasm", "model"].map((name) => asset(name, signal)),
  );
  signal.throwIfAborted();
  const url = (bytes: ArrayBuffer, type = "text/javascript") =>
    URL.createObjectURL(new Blob([bytes], { type }));
  const moduleUrl = url(runtime),
    wasmLoaderPath = url(loader),
    wasmBinaryPath = url(wasm, "application/wasm");
  try {
    const { HandLandmarker } = await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ moduleUrl
    );
    signal.throwIfAborted();
    return await HandLandmarker.createFromOptions(
      { wasmLoaderPath, wasmBinaryPath },
      {
        baseOptions: {
          modelAssetBuffer: new Uint8Array(model),
          delegate: "CPU",
        },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      },
    );
  } finally {
    for (const src of [moduleUrl, wasmLoaderPath, wasmBinaryPath])
      URL.revokeObjectURL(src);
  }
}
