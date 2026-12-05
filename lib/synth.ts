/**
 * Tiny procedural sound synth: renders a mono 16-bit WAV as a data URI.
 * Fathom's sounds are generated, not downloaded, so every one is original.
 */
export const SAMPLE_RATE = 22_050;

type Voice = (t: number, dur: number) => number;

export function renderWav(durationSec: number, voice: Voice): string {
  const n = Math.max(1, Math.floor(durationSec * SAMPLE_RATE));
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) =>
    [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, SAMPLE_RATE, true);
  v.setUint32(28, SAMPLE_RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, voice(i / SAMPLE_RATE, durationSec)));
    v.setInt16(44 + i * 2, Math.round(s * 32_767), true);
  }
  let bin = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

const TAU = Math.PI * 2;
/** Sine with a frequency sweep: phase is the integral of the sweep. */
function sweep(t: number, dur: number, f0: number, f1: number): number {
  const k = (f1 - f0) / dur;
  return Math.sin(TAU * (f0 * t + 0.5 * k * t * t));
}
const decay = (t: number, rate: number) => Math.exp(-t * rate);
const attack = (t: number, ms = 4) => Math.min(1, t / (ms / 1000));

export type SoundName =
  | "plop"
  | "herring"
  | "bubble"
  | "ping"
  | "deep"
  | "whale"
  | "miss"
  | "tick"
  | "drop"
  | "fuse"
  | "pass"
  | "pop"
  | "nope";

/** Deterministic noise so a sound renders the same every time. */
function noise(t: number): number {
  const x = Math.sin(t * 12_989.8 + 78.233) * 43_758.545;
  return 2 * (x - Math.floor(x)) - 1;
}

export const VOICES: Record<SoundName, [number, Voice]> = {
  plop: [
    0.16,
    (t, d) => 0.7 * attack(t) * decay(t, 22) * sweep(t, d, 620, 140),
  ],
  herring: [
    0.22,
    (t, d) =>
      0.6 *
      attack(t) *
      decay(t, 16) *
      (sweep(t, d, 760, 220) + 0.3 * sweep(t, d, 1520, 440)),
  ],
  bubble: [
    0.3,
    (t) => {
      const b = (start: number, f: number) =>
        t < start
          ? 0
          : 0.5 *
            attack(t - start) *
            decay(t - start, 30) *
            sweep(t - start, 0.12, f, f * 2.4);
      return b(0, 320) + b(0.08, 420) + b(0.17, 380);
    },
  ],
  ping: [
    0.9,
    (t) =>
      0.45 * attack(t, 2) * decay(t, 5) * Math.sin(TAU * 1180 * t) +
      (t > 0.32
        ? 0.15 * decay(t - 0.32, 6) * Math.sin(TAU * 1180 * (t - 0.32))
        : 0),
  ],
  deep: [
    1.1,
    (t) =>
      0.45 * attack(t, 2) * decay(t, 4) * Math.sin(TAU * 880 * t) +
      0.3 * attack(t, 10) * decay(t, 3) * Math.sin(TAU * 440 * t) +
      (t > 0.4
        ? 0.15 * decay(t - 0.4, 5) * Math.sin(TAU * 880 * (t - 0.4))
        : 0),
  ],
  whale: [
    1.6,
    (t, d) => {
      const vib = 1 + 0.03 * Math.sin(TAU * 5 * t);
      const moan = Math.sin(TAU * (150 - 40 * (t / d)) * vib * t);
      const env = Math.min(1, t / 0.25) * Math.min(1, (d - t) / 0.5);
      return (
        0.55 *
        env *
        (moan + 0.35 * Math.sin(TAU * 2 * (150 - 40 * (t / d)) * vib * t))
      );
    },
  ],
  miss: [0.25, (t, d) => 0.6 * attack(t) * decay(t, 14) * sweep(t, d, 120, 60)],
  tick: [0.05, (t) => 0.35 * decay(t, 90) * Math.sin(TAU * 1600 * t)],
  drop: [0.35, (t, d) => 0.4 * attack(t) * decay(t, 9) * sweep(t, d, 500, 180)],
  // Puffer Party: the fuse's lazy-then-frantic tick, a pass, a pop, a refusal.
  fuse: [
    0.06,
    (t) =>
      0.4 *
      decay(t, 70) *
      (Math.sin(TAU * 520 * t) + 0.4 * Math.sin(TAU * 1040 * t)),
  ],
  pass: [
    0.16,
    (t, d) => 0.45 * attack(t) * decay(t, 18) * sweep(t, d, 300, 900),
  ],
  pop: [
    0.55,
    (t, d) =>
      0.8 *
      attack(t, 1) *
      decay(t, 11) *
      (0.7 * noise(t) + 0.5 * sweep(t, d, 180, 40)),
  ],
  nope: [
    0.2,
    (t) => 0.35 * attack(t) * decay(t, 18) * Math.sign(Math.sin(TAU * 140 * t)),
  ],
};
