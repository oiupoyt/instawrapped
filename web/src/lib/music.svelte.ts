// Background music for the story: a 2-minute original song, synthesized in
// the browser (see synth.ts). Nothing is downloaded and nothing leaves the page.
//
// The song plays as sections. Each is rendered in a worker a few seconds
// before it is due and scheduled to start exactly where the previous one
// ends; the previous one's tail overlaps it. Only two or three sections are
// in memory at a time. The first is rendered while you pick a year.

import type { SectionReply, SectionRequest } from "./music-worker";

const RATE = 44100;
const LEVEL = 0.6; // playback level under the story
const DUCKED = 0.3; // while a slide is held or a panel is open
/** Render the next section once it is this close; a section takes about a second on a phone. */
const LOOKAHEAD = 6;

interface Section {
  buffer: AudioBuffer;
  /** Seconds until the next section starts (the buffer runs on for the tail). */
  seconds: number;
  count: number;
}

type Status = "off" | "loading" | "playing" | "ducked" | "paused";
type Mood = "playing" | "ducked" | "paused";

/**
 * Reactive state for the music button. Muting lasts until the tab closes;
 * nothing is saved on the device (the site records nothing beyond page views).
 */
export const music = $state<{ on: boolean; status: Status }>({ on: true, status: "off" });

let worker: Worker | null = null;
let nextRequest = 0;
const waiting = new Map<number, { resolve: (s: Section) => void; reject: (e: Error) => void }>();

function renderSection(index: number): Promise<Section> {
  if (!worker) {
    worker = new Worker(new URL("./music-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<SectionReply>) => {
      const r = e.data;
      const p = waiting.get(r.id);
      if (!p) return;
      waiting.delete(r.id);
      if ("error" in r) {
        p.reject(new Error(r.error));
        return;
      }
      const buffer = new AudioBuffer({ length: r.left.length, numberOfChannels: 2, sampleRate: r.rate });
      buffer.copyToChannel(r.left, 0);
      buffer.copyToChannel(r.right, 1);
      p.resolve({ buffer, seconds: r.length / r.rate, count: r.count });
    };
    worker.onerror = (e) => {
      const err = new Error(e.message || "music worker failed");
      waiting.forEach((p) => p.reject(err));
      waiting.clear();
    };
  }
  const id = nextRequest++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ id, index, rate: RATE } satisfies SectionRequest);
  });
}

let first: Promise<Section> | null = null; // the intro, kept for replays
let ctx: AudioContext | null = null;
let gain: GainNode | null = null;
let playing = false;
let wanted: Mood | "stopped" = "stopped";
let suspendTimer: ReturnType<typeof setTimeout> | undefined;
let pumpTimer: ReturnType<typeof setInterval> | undefined;
/** Bumped on stop, so renders that finish afterwards are dropped. */
let generation = 0;
const sources = new Set<AudioBufferSourceNode>();
let nextIndex = 0;
let nextTime = 0;
let rendering = false;

/** Read through a call: `wanted` can change while startMusic awaits the render. */
const stopped = () => wanted === "stopped";

/** Starts rendering the first section in the background, if music is on. */
export function prepareMusic() {
  if (!music.on || first) return;
  first = renderSection(0);
  first.catch((e) => {
    // The story plays on without music; say why for anyone debugging.
    console.warn("instawrapped: music could not be rendered:", e);
    first = null;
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

function schedule(s: Section) {
  if (!ctx || !gain) return;
  const src = ctx.createBufferSource();
  src.buffer = s.buffer;
  src.connect(gain);
  src.start(nextTime);
  sources.add(src);
  src.onended = () => {
    sources.delete(src);
    src.disconnect();
  };
  nextTime += s.seconds;
  nextIndex = (nextIndex + 1) % s.count;
}

/** Renders and schedules the next section once it is within LOOKAHEAD seconds. */
function pump() {
  if (!ctx || !playing || rendering || nextTime - ctx.currentTime > LOOKAHEAD) return;
  const gen = generation;
  const index = nextIndex;
  rendering = true;
  (index === 0 && first ? first : renderSection(index)).then(
    (s) => {
      rendering = false;
      if (gen !== generation || !playing || !ctx) return;
      // A render that arrives late (a very slow device) rejoins now rather than in the past.
      if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05;
      schedule(s);
    },
    (e) => {
      rendering = false;
      console.warn("instawrapped: music section could not be rendered:", e);
    },
  );
}

/** Plays the song from the top once the intro is rendered. */
export async function startMusic() {
  if (wanted === "stopped") wanted = "playing";
  if (!music.on || playing) return;
  prepareMusic();
  const pending = first;
  if (!pending || !ctx) return;
  music.status = "loading";
  const gen = generation;
  let intro: Section;
  try {
    intro = await pending;
  } catch {
    return;
  }
  if (gen !== generation || stopped() || !music.on || !ctx || playing) return;
  playing = true;
  gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  nextIndex = 0;
  nextTime = ctx.currentTime + 0.05;
  schedule(intro);
  clearInterval(pumpTimer);
  pumpTimer = setInterval(pump, 500);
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

/** Fades out and releases the audio output. The rendered intro is kept for a replay. */
export function stopMusic() {
  wanted = "stopped";
  generation++;
  playing = false;
  rendering = false;
  clearTimeout(suspendTimer);
  clearInterval(pumpTimer);
  const c = ctx;
  const g = gain;
  const playingNow = [...sources];
  sources.clear();
  ctx = null;
  gain = null;
  music.status = "off";
  if (!c) return;
  const close = () => {
    playingNow.forEach((s) => s.stop());
    c.close().catch(() => {});
  };
  if (g && c.state === "running") {
    g.gain.cancelScheduledValues(c.currentTime);
    g.gain.setValueAtTime(g.gain.value, c.currentTime);
    g.gain.linearRampToValueAtTime(0, c.currentTime + 0.4);
    setTimeout(close, 450);
  } else {
    close();
  }
}

/** Frees everything (the worker and the rendered intro) when the export is forgotten. */
export function releaseMusic() {
  stopMusic();
  worker?.terminate();
  worker = null;
  waiting.forEach((p) => p.reject(new Error("music released")));
  waiting.clear();
  first = null;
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
