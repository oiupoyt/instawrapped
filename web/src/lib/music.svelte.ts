// Background music for the story: an original loop, synthesized in the
// browser (see synth.ts). Nothing is downloaded and nothing leaves the page.
//
// The loop is rendered once in a worker while you pick a year, then played
// from memory with looping on, so playback needs no main-thread work.

const RATE = 44100;
const LEVEL = 0.6; // playback level under the story
const DUCKED = 0.3; // while a slide is held or a panel is open

/** Renders the loop in a worker and wraps it in an AudioBuffer. */
function render(): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./music-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer>; length: number; rate: number }>) => {
      worker.terminate();
      const { left, right, length, rate } = e.data;
      const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: rate });
      buffer.copyToChannel(left.subarray(0, length), 0);
      buffer.copyToChannel(right.subarray(0, length), 1);
      resolve(buffer);
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || "music worker failed"));
    };
    worker.postMessage({ rate: RATE });
  });
}

type Status = "off" | "loading" | "playing" | "ducked" | "paused";
type Mood = "playing" | "ducked" | "paused";

/**
 * Reactive state for the music button. Muting lasts until the tab closes;
 * nothing is saved on the device (the site records nothing beyond page views).
 */
export const music = $state<{ on: boolean; status: Status }>({ on: true, status: "off" });

let ctx: AudioContext | null = null;
let loop: Promise<AudioBuffer> | null = null;
let source: AudioBufferSourceNode | null = null;
let gain: GainNode | null = null;
let wanted: Mood | "stopped" = "stopped";
let suspendTimer: ReturnType<typeof setTimeout> | undefined;
/** Read through a call: `wanted` can change while startMusic awaits the render. */
const stopped = () => wanted === "stopped";

/** Starts rendering the loop in the background, if music is on. */
export function prepareMusic() {
  if (!music.on || loop) return;
  loop = render();
  loop.catch((e) => {
    // The story plays on without music; say why for anyone debugging.
    console.warn("instawrapped: music could not be rendered:", e);
    loop = null;
    music.status = "off";
  });
}

/**
 * Creates the audio output. Must run inside a tap: phones only let audio
 * start from one (iPhone also needs a sound played within that tap).
 */
export function unlockMusic() {
  if (!music.on) return;
  ctx ??= new AudioContext({ latencyHint: "playback" });
  ctx.resume().catch(() => {});
  const blip = ctx.createBufferSource();
  blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
  blip.connect(ctx.destination);
  blip.start();
}

/** Plays the loop from the top once it is rendered. */
export async function startMusic() {
  if (wanted === "stopped") wanted = "playing";
  if (!music.on || source) return;
  prepareMusic();
  const pending = loop;
  if (!pending || !ctx) return;
  music.status = "loading";
  let buffer: AudioBuffer;
  try {
    buffer = await pending;
  } catch {
    return;
  }
  if (stopped() || !music.on || !ctx || source) return;
  gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(gain);
  source.start();
  apply(0.8);
}

/** Follows the story: full volume, quieter while held, silent and suspended while paused. */
export function setMusicMood(mood: Mood) {
  if (wanted === "stopped") return;
  wanted = mood;
  apply(0.25);
}

function apply(fade: number) {
  if (!ctx || !gain || wanted === "stopped") return;
  clearTimeout(suspendTimer);
  const now = ctx.currentTime;
  const g = gain.gain;
  g.cancelScheduledValues(now);
  g.setValueAtTime(g.value, now);
  if (wanted === "paused") {
    g.linearRampToValueAtTime(0, now + 0.2);
    const c = ctx;
    suspendTimer = setTimeout(() => wanted === "paused" && c.suspend().catch(() => {}), 250);
  } else {
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    g.linearRampToValueAtTime(wanted === "ducked" ? DUCKED : LEVEL, now + fade);
  }
  music.status = wanted;
}

/** Fades out and releases the audio output. The rendered loop is kept for a replay. */
export function stopMusic() {
  wanted = "stopped";
  clearTimeout(suspendTimer);
  const c = ctx;
  const s = source;
  const g = gain;
  ctx = null;
  source = null;
  gain = null;
  music.status = "off";
  if (!c) return;
  if (g && s && c.state === "running") {
    g.gain.cancelScheduledValues(c.currentTime);
    g.gain.setValueAtTime(g.gain.value, c.currentTime);
    g.gain.linearRampToValueAtTime(0, c.currentTime + 0.4);
    setTimeout(() => c.close().catch(() => {}), 450);
  } else {
    c.close().catch(() => {});
  }
}

/** Frees the rendered loop (about 12 MB) when the export is forgotten. */
export function releaseMusic() {
  stopMusic();
  loop = null;
}

/** The music button. Runs inside a tap, so it can start audio. */
export function toggleMusic(mood: Mood) {
  music.on = !music.on;
  if (!music.on) {
    stopMusic();
    return;
  }
  unlockMusic();
  wanted = mood;
  startMusic();
}
