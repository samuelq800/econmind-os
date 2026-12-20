import { withBasePath } from "@/lib/base-path";

// Load the three short lines only when the player enables sound. The note
// at mile 25 is written, so it has no voice track.
export function highwaySound() {
  const ctx = new AudioContext();
  const controller = new AbortController();
  const clips = ["phone", null, "radio", "television"].map(
    (name) =>
      name &&
      fetch(withBasePath("/audio/mile-25/" + name + ".mp3"), {
        signal: controller.signal,
      })
        .then(async (response) => {
          if (response.ok)
            return ctx.decodeAudioData(await response.arrayBuffer());
        })
        .catch(() => undefined),
  );
  let voice: AudioBufferSourceNode | undefined;
  function stopVoice() {
    if (!voice) return;
    voice.onended = null;
    if (voice.buffer) voice.stop();
    voice.disconnect();
    voice = undefined;
  }
  async function speak(stage: number) {
    stopVoice();
    if (!clips[stage]) return;
    const source = ctx.createBufferSource();
    voice = source;
    const line = await clips[stage];
    // A late download must not speak over the next stop or a new walk.
    if (voice !== source) return;
    const finish = () => {
      if (voice !== source) return;
      source.disconnect();
      voice = undefined;
      if (stage === 3) void ctx.suspend();
    };
    if (!line) return finish();
    source.buffer = line;
    source.connect(output);
    source.onended = finish;
    source.start();
  }
  const output = ctx.createGain();
  output.gain.value = 0.53;
  output.connect(ctx.destination);
  const buffer = ctx.createBuffer(1, 3 * ctx.sampleRate, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  function noise(hz: number) {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    filter.type = "bandpass";
    filter.frequency.value = hz;
    source.connect(filter).connect(gain).connect(output);
    return { source, filter, gain: gain.gain };
  }
  const wind = noise(290);
  wind.gain.value = 0.13;
  wind.source.start();
  const gust = ctx.createOscillator(),
    depth = ctx.createGain();
  gust.frequency.value = 0.086;
  depth.gain.value = 135;
  gust.connect(depth).connect(wind.filter.frequency);
  gust.start();

  function burst(hz: number, volume: number, duration: number, delay = 0) {
    const { source, gain } = noise(hz);
    const t = ctx.currentTime + delay;
    gain.setValueAtTime(0.0001, t);
    gain.linearRampToValueAtTime(volume, t + 0.02);
    gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.start(t, Math.random() * 2);
    source.stop(t + duration);
  }
  function bell(hz: number, volume: number, delay = 0) {
    const source = ctx.createOscillator(),
      gain = ctx.createGain(),
      t = ctx.currentTime + delay;
    source.frequency.value = hz;
    source.connect(gain).connect(output);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.37);
    source.start(t);
    source.stop(t + 0.4);
  }
  return {
    step(snow: boolean) {
      burst(125, 0.33, 0.3);
      burst(snow ? 2300 : 830, snow ? 0.115 : 0.07, 0.33, 0.018);
    },
    ring(distance: number) {
      for (let i = 0; i < 8; i++)
        bell(i % 2 ? 925 : 760, 0.042 / (1 + 0.13 * distance), i * 0.073);
    },
    find(stage: number) {
      if (stage !== 3) burst(530, 0.22, 0.12);
      if (stage === 2) burst(1700, 0.12, 0.28);
      void speak(stage);
    },
    stopVoice,
    pause() {
      void ctx.suspend();
    },
    resume() {
      void ctx.resume();
    },
    dispose() {
      controller.abort();
      stopVoice();
      void ctx.close();
    },
  };
}
