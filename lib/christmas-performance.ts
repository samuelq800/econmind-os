// Sample once per scene so browser chrome and the keyboard cannot switch renderers.
export function mobileScene() {
  return window.matchMedia("(pointer: coarse), (max-width: 760px)").matches;
}

export function renderScale(
  width: number,
  height: number,
  dpr: number,
  mobile: boolean,
  backoff = false,
) {
  const pixels = mobile ? (backoff ? 340000 : 580000) : 2100000;
  return Math.min(
    dpr,
    mobile ? (backoff ? 1 : 1.4) : 1.75,
    Math.sqrt(pixels / (width * height)),
  );
}

// Ignore isolated stalls (compilation, rotation, asset decoding). One reduction
// per mount prevents reallocating all render targets around a threshold.
export function framePressure() {
  let samples = 0,
    slow = 0;
  return (ms: number) => {
    if (ms <= 0 || ms > 250) return false;
    if (ms > 48) slow++;
    if (++samples < 24) return false;
    const overloaded = slow >= 14;
    samples = slow = 0;
    return overloaded;
  };
}
