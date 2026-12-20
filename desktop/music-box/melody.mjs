// Original music-box waltz in D. Generate the shared web and desktop recording.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const rate = 44100,
  beat = 0.38;
const melody = [
  [74, 78, 81, 86, 85, 81],
  [83, null, 78, 76, null, 74],
  [71, 74, 78, 83, 81, 78],
  [76, null, null, 73, 74, 76],
  [78, 81, 86, 90, 88, 86],
  [85, null, 81, 83, null, 78],
  [79, 83, 86, 81, 78, 76],
  [74, null, null, null, null, null],
];
const chords = [
  [50, 57, 66],
  [43, 55, 62],
  [47, 54, 62],
  [45, 52, 61],
  [50, 57, 66],
  [47, 54, 62],
  [43, 55, 62],
  [50, 57, 66],
];
const data = new Float32Array(rate * 22);
function note(midi, time, level) {
  const freq = 440 * 2 ** ((midi - 69) / 12);
  for (let i = 0; i < rate * 3.5; i++) {
    const t = i / rate,
      a = t * freq * Math.PI * 2;
    const value =
      level *
      (1 - Math.exp(-350 * t)) *
      (Math.exp(-1.85 * t) * (Math.sin(a) + 0.18 * Math.sin(a * 1.003)) +
        Math.exp(-5 * t) *
          (0.32 * Math.sin(a * 2.001) + 0.19 * Math.sin(a * 3.98)) +
        0.06 * Math.exp(-14 * t) * Math.sin(a * 6.72));
    data[Math.round(time * rate) + i] += value;
  }
}
melody.forEach((bar, b) => {
  bar.forEach((m, i) => {
    const t = (b * 6 + i) * beat + 0.09;
    if (m) note(m, t, i % 3 ? 0.155 : 0.21);
    if (i % 3 === 0) {
      const chord = b === 6 && i === 3 ? chords[3] : chords[b];
      chord.forEach((n, k) => note(n, t + 0.045 * k, 0.085));
    }
  });
});
for (let i = 0; i < data.length; i++) {
  for (const d of [4139, 6677, 11397])
    if (i >= d) data[i] += data[i - d] * 0.145;
}
const output = fileURLToPath(
  new URL("../../public/audio/snow-globe.mp3", import.meta.url),
);
const result = spawnSync(
  "ffmpeg",
  [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "f32le",
    "-ar",
    String(rate),
    "-ac",
    "1",
    "-i",
    "pipe:0",
    "-b:a",
    "96k",
    "-y",
    output,
  ],
  { input: Buffer.from(data.buffer), stdio: ["pipe", "inherit", "inherit"] },
);
if (result.status) throw Error("ffmpeg failed");
