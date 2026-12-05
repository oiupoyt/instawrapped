// A small synthesizer that renders the story's music loop into two
// Float32Arrays. Plain TypeScript with no DOM, so it runs in a worker and
// under Node (scripts/render-music.mjs writes it to a WAV).
//
// It only computes samples while a note sounds. A Web Audio graph processes
// every node for the whole song: the same arrangement took about 10 s to
// render that way, against a fraction of a second here.
//
// The track: 116 BPM, D major, I–V–vi–IV (D A Bm G), 16 bars.
//   bars 1–4   filtered intro: pad, hats, then kick and bass come in
//   bars 5–8   the drop: claps, plucked chords, arpeggio
//   bars 9–16  the hook on a lead synth, twice; a snare fill leads back to bar 1

export const BPM = 116;
const BEAT = 60 / BPM;
const BAR = 4 * BEAT;
const BARS = 16;
export const LOOP_SECONDS = BARS * BAR;
/** Reverb and delay ring past the loop end; that tail is folded onto the start. */
const TAIL = 2.5;
const PEAK = 0.89; // about -1 dBFS after normalising

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

const CHORDS = [
  { root: 38, notes: [66, 69, 74] }, // D
  { root: 33, notes: [64, 69, 73] }, // A
  { root: 35, notes: [66, 71, 74] }, // Bm
  { root: 31, notes: [67, 71, 74] }, // G
];

/** The hook, one bar per chord: [beat in bar, MIDI note, length in beats]. */
type Note = [number, number, number];
const HOOK: Note[][] = [
  [[0, 78, 0.5], [0.75, 81, 0.5], [1.5, 83, 0.5], [2, 81, 0.5], [2.5, 78, 0.75], [3.5, 76, 0.5]],
  [[0, 76, 0.5], [0.75, 78, 0.5], [1.5, 81, 1], [3, 76, 0.5], [3.5, 73, 0.5]],
  [[0, 74, 0.5], [0.75, 78, 0.5], [1.5, 83, 0.5], [2, 81, 0.5], [2.5, 78, 0.75], [3.5, 76, 0.5]],
  [[0, 74, 0.5], [0.5, 76, 0.5], [1, 78, 1.5], [3, 81, 1]],
];
/** The second time round, the last bar climbs to the top D instead. */
const HOOK_END: Note[] = [[0, 74, 0.5], [0.5, 76, 0.5], [1, 78, 0.5], [1.5, 81, 0.5], [2, 83, 0.5], [2.5, 86, 1.5]];
/** Plucked-chord rhythm (3-3-2 feel), in beats. */
const STABS = [0, 0.75, 1.5, 2, 2.75, 3.5];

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
  waves: [Wave, number][]; // [shape, detune in cents]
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

export interface Loop {
  left: Float32Array;
  right: Float32Array;
  /** Samples in one loop; the arrays are longer (the folded tail is left after it). */
  length: number;
}

// Hot loops update envelopes by multiplying each sample rather than calling
// exp/pow, and write straight into one stereo mix: the kick's sidechain is
// precomputed as a gain curve and applied as melodic notes are written.
export function renderLoop(rate = 44100): Loop {
  const total = Math.ceil((LOOP_SECONDS + TAIL) * rate);
  const length = Math.round(LOOP_SECONDS * rate);
  const at = (t: number) => Math.round(t * rate);
  const rand = prng(116);

  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const verbSend = new Float32Array(total);
  const delaySend = new Float32Array(total);

  // Kicks: every beat from bar 3, except the intro's last beat (left for the fill).
  const kicks: number[] = [];
  for (let b = 2; b < BARS; b++) for (let k = 0; k < 4; k++) if (!(b === 3 && k === 3)) kicks.push(b * BAR + k * BEAT);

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
    const phases = n.waves.map((_, k) => k / nw);
    const incs = n.waves.map(([, cents]) => (n.freq * 2 ** (cents / 1200)) / rate);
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
    // Up to two sends; unrolled so the inner loop has no per-sample array walk.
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
        x += wave(kinds[k], phases[k], dt);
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

  // The pad: one held chord per bar, fading in at the start and out before the
  // loop point, so the seam is clean.
  {
    const level = (t: number) => {
      if (t < 0.35) return (0.06 * t) / 0.35;
      if (t < 4 * BAR - 0.1) return 0.06;
      if (t < 4 * BAR) return 0.06 - (0.025 * (t - (4 * BAR - 0.1))) / 0.1;
      if (t < LOOP_SECONDS - 0.3) return 0.035;
      return Math.max(0, (0.035 * (LOOP_SECONDS - t)) / 0.3);
    };
    const f = new Biquad("lowpass", rate);
    f.set(1500, 0.7);
    const phases = new Float64Array(6).map((_, k) => k / 6);
    // Phase increments per chord: three notes, each as a ±11-cent pair.
    const incs = CHORDS.map((c) =>
      Array.from({ length: 6 }, (_, k) => (hz(c.notes[k >> 1] - 12) * 2 ** ((k & 1 ? 11 : -11) / 1200)) / rate),
    );
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const inc = incs[Math.floor(t / BAR) % 4];
      let x = 0;
      for (let k = 0; k < 6; k++) {
        const p = phases[k];
        x += 4 * Math.abs(p - 0.5) - 1;
        const q = p + inc[k];
        phases[k] = q >= 1 ? q - 1 : q;
      }
      // Summed, not averaged: the pad carries the intro on its own.
      x = f.run(x) * level(t);
      left[i] += x * 0.707 * duck[i];
      right[i] += x * 0.707 * duck[i];
      verbSend[i] += x * 0.5;
    }
  }

  // Levels are set for phone speakers, which barely play below ~150 Hz:
  // kick and bass sit back, the mids and hats carry the track.
  kicks.forEach((t) => kick(t, t < 4 * BAR ? 0.55 : 0.7));

  for (let b = 0; b < BARS; b++) {
    const t0 = b * BAR;
    const beat = (x: number) => t0 + x * BEAT;
    const c = CHORDS[b % 4];
    const drop = b >= 4;
    const fill = b === 3 || b === BARS - 1;

    for (let s = 0; s < 16; s++) {
      if (drop) {
        if (s === 15 && b % 2 === 1) continue; // the open hat on 14 rings into it
        const open = s === 14 && b % 2 === 1;
        hat(beat(s / 4), [0.11, 0.07, 0.24, 0.07][s % 4] * (open ? 1.4 : 1), open);
      } else if (s % 4 === 2) {
        hat(beat(s / 4), 0.22, false);
      }
    }

    if (b >= 2) {
      for (let e = 0; e < 8; e++) {
        if (!drop && e % 2) continue;
        tone({
          t: beat(e / 2),
          len: BEAT * 0.45,
          freq: hz(c.root + (drop && e % 2 ? 12 : 0)),
          // A filtered saw alone: its harmonics carry the bass on phone speakers,
          // where a sine at the fundamental (49-73 Hz) would be inaudible.
          waves: [["saw", 0]],
          peak: (drop ? (e % 2 ? 0.26 : 0.34) : 0.3) * 0.8,
          env: [0.006, 1, 1, 0.03],
          filter: { type: "lowpass", from: 1300, to: 360, tau: 0.06, q: 1.4 },
          ducked: true,
        });
      }
    }

    if (drop) {
      clap(beat(1), 0.9);
      if (!fill) clap(beat(3), 0.9);
      for (const x of STABS) {
        c.notes.forEach((m, k) =>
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

    if (b >= 4 && b < 8) {
      const tones = [...c.notes, c.notes[0] + 12];
      const order = [0, 1, 2, 3, 2, 1];
      for (let s = 0; s < 16; s++) {
        tone({
          t: beat(s / 4),
          len: BEAT / 4 - 0.004,
          freq: hz(tones[order[s % order.length]] + 12),
          waves: [["square", 0]],
          peak: 0.075,
          env: [0.003, 0.25, 0.04, 0.03],
          filter: { type: "lowpass", from: 2600, to: 700, tau: 0.06, q: 0.7 },
          pan: s % 2 ? 0.25 : -0.25,
          ducked: true,
          sends: [[delaySend, 0.6]],
        });
      }
    }

    if (b >= 8) {
      for (const [x, m, len] of b === BARS - 1 ? HOOK_END : HOOK[b % 4]) {
        tone({
          t: beat(x),
          len: len * BEAT - 0.005,
          freq: hz(m),
          waves: [["saw", -6], ["saw", 6]],
          peak: 0.15,
          env: [0.012, 0.75, 0.1, 0.04],
          filter: { type: "lowpass", from: 4200, to: 2400, tau: 0.12, q: 1 },
          vibrato: 7,
          ducked: true,
          sends: [[delaySend, 0.5], [verbSend, 0.3]],
        });
      }
    }

    // A riser builds into the drop; the last bar only gets the snare fill,
    // since the loop goes back to the quiet intro after it.
    if (b === 3) {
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
    if (fill) for (let s = 12; s < 16; s++) snare(beat(s / 4), 0.25 + (s - 12) * 0.12);
    if (b === 4) hiss(t0, 2, "highpass", 5200, 0.5, 0.3, -0.2, [[verbSend, 0.4]]);
  }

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

  // The intro's low-pass sweep: 380 Hz opening to 18 kHz over the first 4 bars.
  {
    const sl = new Biquad("lowpass", rate);
    const sr = new Biquad("lowpass", rate);
    const end = at(4 * BAR);
    for (let i = 0; i < end; i++) {
      if ((i & 31) === 0) {
        const f = 380 * (18000 / 380) ** (i / end);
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

  // Fold the tail onto the start so the loop is seamless, then normalise.
  for (let i = length; i < total; i++) {
    left[i - length] += left[i];
    right[i - length] += right[i];
  }
  let peak = 0;
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const gain = peak > 0 ? PEAK / peak : 1;
  for (let i = 0; i < length; i++) {
    left[i] *= gain;
    right[i] *= gain;
  }
  return { left, right, length };
}
