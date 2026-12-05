// A small synthesizer for the story's music: a 2-minute song in sections,
// rendered one section at a time into Float32Arrays. Plain TypeScript with no
// DOM, so it runs in a worker and under Node (scripts/render-music.mjs).
//
// Sections are rendered just ahead of playback and played back to back; each
// carries a 2.5 s tail (reverb, delay, the pad's release) that overlaps the
// next, so the joins sound continuous. Rendering a section at a time keeps
// memory to a few MB instead of ~40 MB for the whole song.
//
// It only computes samples while a note sounds. A Web Audio graph processes
// every node for the whole song: the first version took about 10 s to render
// 33 s that way, against well under a second per section here.
//
// The song: 112 BPM, 56 bars = 2:00.
//   intro       4  D A Bm G   filtered pad and hats, kick and bass come in
//   verse       8  D Bm G A   groove, bouncing bass, arpeggio
//   chorus      8  D A Bm G   plucked chords, the lead hook
//   breakdown   8  Bm G D A   drums out, a bell melody, half-time build
//   verse 2     8  D Bm G A   a different arpeggio and a low answer to the hook
//   chorus 2    8  D A Bm G   the hook again, a big fill
//   final       8  up to E    the hook doubled an octave up, with the arpeggio
//   outro       4  A B E E    resolves, the filter closes, fades into the intro

export const BPM = 112;
const BEAT = 60 / BPM;
const BAR = 4 * BEAT;
/** Seconds each section rings past its end, over the start of the next. */
export const TAIL = 2.5;
/**
 * Fixed output gain, the same for every section so levels match across
 * joins. Measured with scripts/render-music.mjs to put the song's peak at
 * about -1 dBFS; a soft limiter catches anything above.
 */
const OUTPUT_GAIN = 1.3;

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

const CHORDS = {
  D: { root: 38, notes: [66, 69, 74] },
  A: { root: 33, notes: [64, 69, 73] },
  Bm: { root: 35, notes: [66, 71, 74] },
  G: { root: 31, notes: [67, 71, 74] },
};
type ChordName = keyof typeof CHORDS;

/** [beat in bar, MIDI note, length in beats] */
type Note = [number, number, number];

/** The hook, one bar per chord of D A Bm G. */
const HOOK: Note[][] = [
  [[0, 78, 0.5], [0.75, 81, 0.5], [1.5, 83, 0.5], [2, 81, 0.5], [2.5, 78, 0.75], [3.5, 76, 0.5]],
  [[0, 76, 0.5], [0.75, 78, 0.5], [1.5, 81, 1], [3, 76, 0.5], [3.5, 73, 0.5]],
  [[0, 74, 0.5], [0.75, 78, 0.5], [1.5, 83, 0.5], [2, 81, 0.5], [2.5, 78, 0.75], [3.5, 76, 0.5]],
  [[0, 74, 0.5], [0.5, 76, 0.5], [1, 78, 1.5], [3, 81, 1]],
];
/** The second time round, the last bar climbs to the top D instead. */
const HOOK_END: Note[] = [[0, 74, 0.5], [0.5, 76, 0.5], [1, 78, 0.5], [1.5, 81, 0.5], [2, 83, 0.5], [2.5, 86, 1.5]];
/** The breakdown's bell melody over Bm G D A, then a variation. */
const BELL: Note[][] = [
  [[0, 83, 1], [1, 81, 0.5], [1.5, 78, 1], [2.5, 76, 0.5], [3, 78, 1]],
  [[0, 79, 1.5], [1.5, 81, 0.5], [2, 83, 1], [3, 86, 1]],
  [[0, 81, 1], [1, 78, 0.5], [1.5, 81, 0.5], [2, 86, 1.5], [3.5, 85, 0.5]],
  [[0, 85, 1.5], [1.5, 83, 0.5], [2, 81, 2]],
  [[0, 83, 0.5], [0.5, 86, 0.5], [1, 83, 0.5], [1.5, 81, 0.5], [2, 78, 2]],
  [[0, 79, 0.5], [0.5, 83, 0.5], [1, 86, 1], [2, 88, 2]],
];
/** The outro's closing line over G A D D, ending on the tonic. */
const OUTRO: Note[][] = [[[0, 83, 2], [2, 81, 2]], [[0, 81, 2], [2, 76, 2]], [[0, 78, 4]], [[0, 74, 4]]];
/** Plucked-chord rhythm (3-3-2 feel), in beats. */
const STABS = [0, 0.75, 1.5, 2, 2.75, 3.5];
const ARP_UP = [0, 1, 2, 3, 2, 1];
const ARP_ROLL = [0, 2, 1, 3, 1, 2, 3, 2];

interface Bar {
  chord: ChordName;
  pad: number;
  kick?: boolean;
  /** Leaves the last beat empty for a fill (end of the intro). */
  kickRest?: boolean;
  clap?: "backbeat" | "halftime";
  hats?: "offbeat" | "eighths" | "sixteenths";
  openHat?: boolean;
  bass?: "roots" | "bounce";
  stabs?: boolean;
  arp?: number[];
  lead?: Note[];
  /** Doubles the lead an octave up (final chorus). */
  leadHigh?: boolean;
  /** A low, soft echo of the hook (second verse). */
  answer?: Note[];
  bell?: Note[];
  fill?: "beat" | "bar";
  riser?: boolean;
  crash?: boolean;
}

interface Section {
  name: string;
  transpose: number;
  bars: Bar[];
  /** Low-pass sweep: opening over the section (intro) or closing (outro). */
  sweep?: "open" | "close";
  /** Fades to silence over the last two bars, tail included. */
  fadeOut?: boolean;
}

const P1: ChordName[] = ["D", "A", "Bm", "G"];
const P2: ChordName[] = ["Bm", "G", "D", "A"];
const P3: ChordName[] = ["D", "Bm", "G", "A"];
/** The hook re-ordered to fit D Bm G A. */
const HOOK_P3 = [HOOK[0], HOOK[2], HOOK[3], HOOK[1]];

const bars = (prog: ChordName[], n: number, each: (i: number) => Omit<Bar, "chord">): Bar[] =>
  Array.from({ length: n }, (_, i) => ({ chord: prog[i % 4], ...each(i) }));

const verse = (second: boolean) =>
  bars(P3, 8, (i) => ({
    pad: 0.035,
    kick: true,
    clap: "backbeat",
    hats: i < 4 ? "eighths" : "sixteenths",
    bass: "bounce",
    arp: second ? ARP_ROLL : ARP_UP,
    answer: second && i >= 4 ? HOOK_P3[i % 4] : undefined,
    crash: i === 0,
    fill: i === 7 ? "beat" : undefined,
  }));

const chorus = (opts: { last: "beat" | "bar"; high?: boolean }) =>
  bars(P1, 8, (i) => ({
    pad: 0.035,
    kick: true,
    clap: "backbeat",
    hats: "sixteenths",
    openHat: opts.high || i % 2 === 1,
    bass: "bounce",
    stabs: true,
    lead: i === 7 ? HOOK_END : HOOK[i % 4],
    leadHigh: opts.high,
    arp: opts.high ? ARP_UP : undefined,
    crash: i === 0,
    fill: i === 7 ? opts.last : undefined,
    riser: i === 7 && opts.last === "bar",
  }));

export const SECTIONS: Section[] = [
  {
    name: "intro",
    transpose: 0,
    sweep: "open",
    bars: bars(P1, 4, (i) => ({
      pad: 0.06,
      hats: "offbeat",
      kick: i >= 2,
      kickRest: i === 3,
      bass: i >= 2 ? "roots" : undefined,
      riser: i === 3,
      fill: i === 3 ? "beat" : undefined,
    })),
  },
  { name: "verse", transpose: 0, bars: verse(false) },
  { name: "chorus", transpose: 0, bars: chorus({ last: "beat" }) },
  {
    name: "breakdown",
    transpose: 0,
    bars: bars(P2, 8, (i) => ({
      pad: i < 4 ? 0.075 : 0.05,
      hats: i < 2 ? undefined : i < 6 ? "offbeat" : "sixteenths",
      clap: i >= 4 && i < 6 ? "halftime" : i >= 6 ? "backbeat" : undefined,
      kick: i >= 6,
      bass: i >= 4 ? "roots" : undefined,
      bell: i < 6 ? BELL[i] : undefined,
      fill: i === 7 ? "bar" : undefined,
      riser: i === 7,
    })),
  },
  { name: "verse 2", transpose: 0, bars: verse(true) },
  { name: "chorus 2", transpose: 0, bars: chorus({ last: "bar" }) },
  { name: "final chorus", transpose: 2, bars: chorus({ last: "beat", high: true }) },
  {
    name: "outro",
    transpose: 2,
    sweep: "close",
    fadeOut: true,
    bars: bars(["G", "A", "D", "D"], 4, (i) => ({
      pad: 0.06,
      kick: i < 2,
      hats: i < 2 ? "eighths" : undefined,
      bass: i < 2 ? "roots" : undefined,
      bell: OUTRO[i],
      crash: i === 0,
    })),
  },
];

/** Section start times in seconds, and the whole song's length. */
export const SECTION_STARTS = SECTIONS.reduce<number[]>((acc, s, i) => {
  acc.push(i === 0 ? 0 : acc[i - 1] + SECTIONS[i - 1].bars.length * BAR);
  return acc;
}, []);
export const SONG_SECONDS = SECTIONS.reduce((t, s) => t + s.bars.length * BAR, 0);

type Wave = "saw" | "square" | "tri" | "sine";
type FilterType = "lowpass" | "highpass" | "bandpass";

/** Smooths the saw and square discontinuities (polyBLEP), which keeps the high notes clean. */
function blep(t: number, dt: number): number {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
}

function wave(kind: Wave, phase: number, dt: number): number {
  switch (kind) {
    case "saw":
      return 2 * phase - 1 - blep(phase, dt);
    case "square": {
      let v = phase < 0.5 ? 1 : -1;
      v += blep(phase, dt);
      v -= blep((phase + 0.5) % 1, dt);
      return v;
    }
    case "tri":
      return 4 * Math.abs(phase - 0.5) - 1;
    case "sine":
      return Math.sin(2 * Math.PI * phase);
  }
}

/** RBJ-cookbook biquad. */
class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  private type: FilterType;
  private rate: number;
  // Plain fields rather than parameter properties: Node's type stripping
  // (scripts/render-music.mjs) does not support those.
  constructor(type: FilterType, rate: number) {
    this.type = type;
    this.rate = rate;
  }

  set(freq: number, q: number) {
    const w = (2 * Math.PI * Math.min(freq, this.rate * 0.45)) / this.rate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    let b0: number, b1: number, b2: number;
    if (this.type === "lowpass") {
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = b0;
    } else if (this.type === "highpass") {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = b0;
    } else {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    }
    const a0 = 1 + alpha;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Deterministic PRNG, so every render is identical. */
function prng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Equal-power pan, -1 (left) to 1 (right). */
const panGains = (pan: number): [number, number] => [
  Math.cos(((pan + 1) * Math.PI) / 4),
  Math.sin(((pan + 1) * Math.PI) / 4),
];


interface Tone {
  t: number;
  len: number;
  freq: number;
  /** [shape, detune in cents, frequency ratio (default 1), weight (default 1)] */
  waves: [Wave, number, number?, number?][];
  peak: number;
  env: [number, number, number, number]; // attack, sustain, decay time constant, release (s)
  filter?: { type: FilterType; from: number; to: number; tau: number; q: number };
  pan?: number;
  vibrato?: number; // cents
  /** Melodic parts dip under the kick (sidechain); drums do not. */
  ducked?: boolean;
  /** At most two sends (reverb, delay). */
  sends?: [Float32Array, number][];
}

export interface Rendered {
  left: Float32Array;
  right: Float32Array;
  /** Samples until the next section starts; the arrays run on for the tail. */
  length: number;
}

/** Soft limiter: transparent below 0.9, rounds off anything above. */
const limit = (x: number) => {
  const a = Math.abs(x);
  return a <= 0.9 ? x : Math.sign(x) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1));
};

// Hot loops update envelopes by multiplying each sample rather than calling
// exp/pow, and write straight into one stereo mix: the kick's sidechain is
// precomputed as a gain curve and applied as melodic notes are written.
export function renderSection(index: number, rate = 44100): Rendered {
  const section = SECTIONS[index];
  const tr = section.transpose;
  const seconds = section.bars.length * BAR;
  const length = Math.round(seconds * rate);
  const total = length + Math.round(TAIL * rate);
  const at = (t: number) => Math.round(t * rate);
  const rand = prng(116 + index * 7919);

  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const verbSend = new Float32Array(total);
  const delaySend = new Float32Array(total);

  const kicks: number[] = [];
  section.bars.forEach((bar, b) => {
    if (bar.kick) for (let k = 0; k < 4; k++) if (!(bar.kickRest && k === 3)) kicks.push(b * BAR + k * BEAT);
  });

  // Sidechain curve: 0.38 for 20 ms after each kick, then back towards 1.
  const duck = new Float32Array(total);
  {
    const m = Math.exp(-1 / (0.085 * rate));
    const hold = Math.round(0.02 * rate);
    let next = 0;
    let dip = 0;
    let held = 0;
    for (let i = 0; i < total; i++) {
      if (next < kicks.length && i >= at(kicks[next])) {
        next++;
        held = hold;
        dip = 0.62;
      }
      if (held > 0) {
        held--;
        duck[i] = 0.38;
      } else {
        duck[i] = 1 - dip;
        dip *= m;
      }
    }
  }

  /** One note of a pitched voice. */
  const tone = (n: Tone) => {
    const i0 = at(n.t);
    const count = Math.min(total, at(n.t + n.len)) - i0;
    if (count <= 0) return;
    const [gl, gr] = panGains(n.pan ?? 0);
    const nw = n.waves.length;
    const kinds = n.waves.map((w) => w[0]);
    const weights = n.waves.map((w) => w[3] ?? 1);
    const phases = n.waves.map((_, k) => k / nw);
    const incs = n.waves.map(([, cents, ratio]) => (n.freq * (ratio ?? 1) * 2 ** (cents / 1200)) / rate);
    const fl = n.filter;
    const f = fl ? new Biquad(fl.type, rate) : null;
    const [attack, sustain, tau, release] = n.env;
    const attackN = Math.max(1, Math.round(attack * rate));
    const relStart = Math.max(attackN, count - Math.round(release * rate));
    const decayMul = Math.exp(-1 / (tau * rate));
    const scale = n.peak / nw;
    const sends = n.sends ?? [];
    const vibStart = Math.round(0.12 * rate);
    const vibrato = n.vibrato ?? 0;
    const vibW = (2 * Math.PI * 5.2) / rate;
    const ducked = n.ducked === true;
    const [s0, a0] = sends[0] ?? [null, 0];
    const [s1, a1] = sends[1] ?? [null, 0];
    let dec = 1 - sustain; // (1 - sustain) * e^(-(t - attack) / tau)
    let level = 0;
    let relLevel = 0;
    for (let j = 0; j < count; j++) {
      const i = i0 + j;
      if (f && fl && (j & 31) === 0) f.set(fl.to + (fl.from - fl.to) * Math.exp(-j / rate / fl.tau), fl.q);
      const vib = vibrato && j > vibStart ? 2 ** ((vibrato * Math.sin(vibW * j)) / 1200) : 1;
      let x = 0;
      for (let k = 0; k < nw; k++) {
        const dt = incs[k] * vib;
        x += wave(kinds[k], phases[k], dt) * weights[k];
        const p = phases[k] + dt;
        phases[k] = p >= 1 ? p - 1 : p;
      }
      if (f) x = f.run(x);
      if (j < attackN) {
        level = j / attackN;
      } else if (j < relStart) {
        level = sustain + dec;
        dec *= decayMul;
      } else {
        if (j === relStart) relLevel = level;
        level = relLevel * (1 - (j - relStart) / (count - relStart));
      }
      x *= scale * level;
      const d = ducked ? duck[i] : 1;
      left[i] += x * gl * d;
      right[i] += x * gr * d;
      if (s0) s0[i] += x * a0;
      if (s1) s1[i] += x * a1;
    }
  };

  /** A filtered noise burst, decaying from `peak` to silence over `len` unless `shape` is given. */
  const hiss = (
    t0: number,
    len: number,
    type: FilterType,
    freq: number,
    q: number,
    peak: number,
    pan = 0,
    sends: [Float32Array, number][] = [],
    shape?: (t: number) => number,
  ) => {
    const i0 = at(t0);
    const i1 = Math.min(total, at(t0 + len));
    const f = new Biquad(type, rate);
    f.set(freq, q);
    const [gl, gr] = panGains(pan);
    const mul = 0.0001 ** (1 / Math.max(1, i1 - i0));
    let a = peak;
    for (let i = i0; i < i1; i++) {
      const amp = shape ? shape((i - i0) / rate) : a;
      a *= mul;
      const x = f.run(rand() * 2 - 1) * amp;
      left[i] += x * gl;
      right[i] += x * gr;
      for (let s = 0; s < sends.length; s++) sends[s][0][i] += x * sends[s][1];
    }
  };

  const kick = (t0: number, vel: number) => {
    const i0 = at(t0);
    const n = Math.min(total - i0, Math.round(0.42 * rate));
    const sweepN = Math.round(0.11 * rate);
    const attackN = Math.round(0.003 * rate);
    const fMul = (46 / 150) ** (1 / sweepN);
    const aMul = 0.0001 ** (1 / n);
    let freq = 150;
    let a = vel * 0.707;
    let phase = 0;
    for (let j = 0; j < n; j++) {
      phase += freq / rate;
      if (phase >= 1) phase -= 1;
      if (j < sweepN) freq *= fMul;
      const x = Math.sin(2 * Math.PI * phase) * a * (j < attackN ? j / attackN : 1);
      a *= aMul;
      left[i0 + j] += x;
      right[i0 + j] += x;
    }
    hiss(t0, 0.012, "highpass", 3000, 0.7, vel * 0.25);
  };

  /** The tonal body under claps and snares. */
  const body = (t0: number, peak: number, len: number) =>
    tone({ t: t0, len, freq: 195, waves: [["tri", 0]], peak, env: [0.001, 0, len / 4, 0.005] });

  const clap = (t0: number, vel: number) => {
    const shape = (t: number) => {
      for (let k = 0; k < 3; k++) {
        const s = t - k * 0.011;
        if (s >= 0 && s < 0.011) return vel * 0.7 * 0.1 ** (s / 0.01);
      }
      return t >= 0.033 ? vel * 0.55 * 0.0001 ** ((t - 0.033) / 0.23) : 0;
    };
    hiss(t0, 0.27, "bandpass", 1350, 0.8, 0, 0, [[verbSend, 0.5]], shape);
    body(t0, vel * 0.35, 0.08);
  };

  const snare = (t0: number, vel: number) => {
    hiss(t0, 0.09, "bandpass", 1900, 0.8, vel);
    body(t0, vel * 0.4, 0.06);
  };

  const hat = (t0: number, vel: number, open: boolean) => hiss(t0, open ? 0.2 : 0.045, "highpass", 7800, 0.7, vel, 0.18);

  // The pad: one held chord per bar. It fades in at the start of the section
  // and rings 0.3 s into the tail, so consecutive sections crossfade.
  {
    const f = new Biquad("lowpass", rate);
    f.set(1500, 0.7);
    const phases = new Float64Array(6).map((_, k) => k / 6);
    const incs = section.bars.map((bar) =>
      Array.from(
        { length: 6 },
        (_, k) => (hz(CHORDS[bar.chord].notes[k >> 1] - 12 + tr) * 2 ** ((k & 1 ? 11 : -11) / 1200)) / rate,
      ),
    );
    const fadeIn = Math.round(0.35 * rate);
    const fadeOut = Math.round(0.3 * rate);
    const smooth = 1 - Math.exp(-1 / (0.1 * rate));
    let level = section.bars[0].pad;
    const end = length + fadeOut;
    const barN = BAR * rate;
    for (let i = 0; i < end; i++) {
      const b = Math.min(section.bars.length - 1, Math.floor(i / barN));
      level += (section.bars[b].pad - level) * smooth;
      const edge = i < fadeIn ? i / fadeIn : i >= length ? 1 - (i - length) / fadeOut : 1;
      const inc = incs[b];
      let x = 0;
      for (let k = 0; k < 6; k++) {
        const p = phases[k];
        x += 4 * Math.abs(p - 0.5) - 1;
        const q = p + inc[k];
        phases[k] = q >= 1 ? q - 1 : q;
      }
      x = f.run(x) * level * edge;
      left[i] += x * 0.707 * duck[i];
      right[i] += x * 0.707 * duck[i];
      verbSend[i] += x * 0.5;
    }
  }

  // Levels are set for phone speakers, which barely play below ~150 Hz:
  // kick and bass sit back, the mids and hats carry the track.
  const quietKick = section.name === "intro" || section.name === "outro";
  kicks.forEach((t) => kick(t, quietKick ? 0.55 : 0.7));

  section.bars.forEach((bar, b) => {
    const t0 = b * BAR;
    const beat = (x: number) => t0 + x * BEAT;
    const c = CHORDS[bar.chord];
    const notes = c.notes.map((m) => m + tr);

    if (bar.hats) {
      for (let s = 0; s < 16; s++) {
        if (bar.hats === "sixteenths") {
          if (bar.openHat && s === 15) continue; // the open hat on 14 rings into it
          const open = bar.openHat === true && s === 14;
          hat(beat(s / 4), [0.11, 0.07, 0.24, 0.07][s % 4] * (open ? 1.4 : 1), open);
        } else if (bar.hats === "eighths" && s % 2 === 0) {
          hat(beat(s / 4), s % 4 === 2 ? 0.22 : 0.1, false);
        } else if (bar.hats === "offbeat" && s % 4 === 2) {
          hat(beat(s / 4), 0.22, false);
        }
      }
    }

    if (bar.clap === "backbeat") {
      clap(beat(1), 0.9);
      if (!bar.fill) clap(beat(3), 0.9);
    } else if (bar.clap === "halftime") {
      clap(beat(2), 0.9);
    }

    if (bar.bass) {
      for (let e = 0; e < 8; e++) {
        const bounce = bar.bass === "bounce";
        if (!bounce && e % 2) continue;
        tone({
          t: beat(e / 2),
          len: BEAT * 0.45,
          freq: hz(c.root + tr + (bounce && e % 2 ? 12 : 0)),
          // A filtered saw alone: its harmonics carry the bass on phone speakers,
          // where a sine at the fundamental (49-73 Hz) would be inaudible.
          waves: [["saw", 0]],
          peak: (bounce ? (e % 2 ? 0.26 : 0.34) : 0.3) * 0.8,
          env: [0.006, 1, 1, 0.03],
          filter: { type: "lowpass", from: 1300, to: 360, tau: 0.06, q: 1.4 },
          ducked: true,
        });
      }
    }

    if (bar.stabs) {
      for (const x of STABS) {
        notes.forEach((m, k) =>
          tone({
            t: beat(x),
            len: BEAT * 0.3 + 0.08,
            freq: hz(m),
            waves: [["saw", -8], ["saw", 8]],
            peak: 0.12,
            env: [0.004, 0.3, 0.08, 0.06],
            filter: { type: "lowpass", from: 3400, to: 850, tau: 0.07, q: 0.9 },
            pan: (k - 1) * 0.35,
            ducked: true,
            sends: [[verbSend, 0.35]],
          }),
        );
      }
    }

    if (bar.arp) {
      const tones = [...notes, notes[0] + 12];
      const order = bar.arp;
      for (let s = 0; s < 16; s++) {
        tone({
          t: beat(s / 4),
          len: BEAT / 4 - 0.004,
          freq: hz(tones[order[s % order.length]] + 12),
          waves: [["square", 0]],
          peak: bar.lead ? 0.045 : 0.075, // under the lead in the final chorus
          env: [0.003, 0.25, 0.04, 0.03],
          filter: { type: "lowpass", from: 2600, to: 700, tau: 0.06, q: 0.7 },
          pan: s % 2 ? 0.25 : -0.25,
          ducked: true,
          sends: [[delaySend, 0.6]],
        });
      }
    }

    if (bar.lead) {
      for (const [x, m, len] of bar.lead) {
        for (const up of bar.leadHigh ? [0, 12] : [0]) {
          tone({
            t: beat(x),
            len: len * BEAT - 0.005,
            freq: hz(m + tr + up),
            waves: [["saw", -6], ["saw", 6]],
            peak: up ? 0.07 : 0.15,
            env: [0.012, 0.75, 0.1, 0.04],
            filter: { type: "lowpass", from: 4200, to: 2400, tau: 0.12, q: 1 },
            pan: up ? 0.2 : 0,
            vibrato: 7,
            ducked: true,
            sends: [[delaySend, 0.5], [verbSend, 0.3]],
          });
        }
      }
    }

    if (bar.answer) {
      for (const [x, m, len] of bar.answer) {
        tone({
          t: beat(x),
          len: len * BEAT - 0.01,
          freq: hz(m + tr - 12),
          waves: [["square", 0], ["tri", 5]],
          peak: 0.09,
          env: [0.006, 0.4, 0.12, 0.05],
          filter: { type: "lowpass", from: 2200, to: 900, tau: 0.1, q: 0.8 },
          pan: -0.3,
          ducked: true,
          sends: [[delaySend, 0.4]],
        });
      }
    }

    if (bar.bell) {
      for (const [x, m, len] of bar.bell) {
        // Sine partials at 1x and 3x with a faint 4.2x: a soft glockenspiel.
        tone({
          t: beat(x),
          len: Math.max(len * BEAT, 0.9),
          freq: hz(m + tr),
          waves: [["sine", 0, 1, 1], ["sine", 0, 3, 0.35], ["sine", 0, 4.2, 0.12]],
          peak: 0.33,
          env: [0.003, 0, 0.35, 0.1],
          pan: 0.15,
          sends: [[verbSend, 0.6], [delaySend, 0.3]],
        });
      }
    }

    if (bar.riser) {
      const i0 = at(t0);
      const n = at(t0 + BAR) - i0;
      const f = new Biquad("bandpass", rate);
      const mul = 10000 ** (1 / n);
      let a = 0.28 * 0.0001;
      for (let j = 0; j < n; j++) {
        if ((j & 31) === 0) f.set(300 * (7000 / 300) ** (j / n), 2);
        const x = f.run(rand() * 2 - 1) * a * 0.707;
        a *= mul;
        left[i0 + j] += x;
        right[i0 + j] += x;
      }
    }
    if (bar.fill === "beat") for (let s = 12; s < 16; s++) snare(beat(s / 4), 0.25 + (s - 12) * 0.12);
    if (bar.fill === "bar") for (let s = 0; s < 16; s++) snare(beat(s / 4), 0.12 + s * 0.035);
    if (bar.crash) hiss(t0, 2, "highpass", 5200, 0.5, 0.3, -0.2, [[verbSend, 0.4]]);
  });

  // Ping-pong delay, dotted eighth, darkened on each repeat; ducks with the music.
  {
    const d = Math.round(BEAT * 0.75 * rate);
    const ringL = new Float32Array(d);
    const ringR = new Float32Array(d);
    const k = 1 - Math.exp((-2 * Math.PI * 2600) / rate);
    let lpL = 0;
    let lpR = 0;
    let w = 0;
    for (let i = 0; i < total; i++) {
      const fromL = ringL[w];
      const fromR = ringR[w];
      lpL += k * (fromL - lpL);
      lpR += k * (fromR - lpR);
      ringL[w] = delaySend[i] + lpR * 0.34;
      ringR[w] = lpL * 0.34;
      w = w + 1 === d ? 0 : w + 1;
      const g = duck[i] * 0.28;
      left[i] += fromL * g;
      right[i] += fromR * g;
    }
  }

  // Reverb (Freeverb-style: parallel damped combs, then allpasses) on the send.
  for (const [out, spread] of [[left, 0], [right, 23]] as const) {
    const scale = rate / 44100;
    const combs = [1116, 1188, 1277, 1356].map((n) => new Float32Array(Math.round((n + spread) * scale)));
    const passes = [556, 441].map((n) => new Float32Array(Math.round((n + spread) * scale)));
    const ci = new Int32Array(4);
    const lp = new Float64Array(4);
    const ai = new Int32Array(2);
    for (let i = 0; i < total; i++) {
      const x = verbSend[i] * 0.3;
      let y = 0;
      for (let c = 0; c < 4; c++) {
        const buf = combs[c];
        const j = ci[c];
        const o = buf[j];
        lp[c] = o * 0.7 + lp[c] * 0.3;
        buf[j] = x + lp[c] * 0.8;
        ci[c] = j + 1 === buf.length ? 0 : j + 1;
        y += o;
      }
      for (let a = 0; a < 2; a++) {
        const buf = passes[a];
        const j = ai[a];
        const o = buf[j];
        buf[j] = y + o * 0.5;
        ai[a] = j + 1 === buf.length ? 0 : j + 1;
        y = o - y;
      }
      out[i] += y * 0.22;
    }
  }

  // Low-pass sweep: the intro opens from 380 Hz to 18 kHz, the outro closes back.
  if (section.sweep) {
    const sl = new Biquad("lowpass", rate);
    const sr = new Biquad("lowpass", rate);
    const end = section.sweep === "open" ? length : total;
    for (let i = 0; i < end; i++) {
      if ((i & 31) === 0) {
        const p = Math.min(1, i / length);
        const f = section.sweep === "open" ? 380 * (18000 / 380) ** p : 18000 * (500 / 18000) ** p;
        sl.set(f, 0.9);
        sr.set(f, 0.9);
      }
      left[i] = sl.run(left[i]);
      right[i] = sr.run(right[i]);
    }
  }

  // Gentle compression: 3.5:1 above -16 dBFS, 4 ms attack, 200 ms release.
  {
    const att = Math.exp(-1 / (0.004 * rate));
    const rel = Math.exp(-1 / (0.2 * rate));
    const threshold = 10 ** (-16 / 20);
    const slope = 1 / 3.5 - 1;
    let env = 0;
    let g = 1;
    for (let i = 0; i < total; i++) {
      const x = Math.max(Math.abs(left[i]), Math.abs(right[i]));
      env = x > env ? att * env + (1 - att) * x : rel * env + (1 - rel) * x;
      if ((i & 15) === 0) g = env > threshold ? (env / threshold) ** slope : 1;
      left[i] *= g;
      right[i] *= g;
    }
  }

  // Same gain for every section; the outro fades out over its last two bars.
  const fadeStart = section.fadeOut ? length - Math.round(2 * BAR * rate) : total;
  for (let i = 0; i < total; i++) {
    const fade = i < fadeStart ? 1 : Math.max(0, 1 - (i - fadeStart) / (length - fadeStart));
    left[i] = limit(left[i] * OUTPUT_GAIN * fade);
    right[i] = limit(right[i] * OUTPUT_GAIN * fade);
  }
  return { left, right, length };
}
