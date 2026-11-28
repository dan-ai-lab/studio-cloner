// Audio primitives shared by audio.mjs (measuring references) and render.mjs (calibrating SFX).
// One definition of loudness everywhere:
//   voice level = median of the 50 ms RMS windows where someone is talking
//   effect level = loudest 50 ms RMS window of the effect
// so "levelVsVoiceDb" means the same thing when we measure and when we play.
import { spawn } from 'node:child_process';
import { median, percentile } from './lib.mjs';

export const SR = 22050;

/** Decode any audio/video file to mono float32 at SR. channel: 'mix' | 'left' | 'right'. */
export async function decodeMono(file, { ss, t, channel = 'mix' } = {}) {
  const pan = channel === 'left' ? ['-af', 'pan=mono|c0=c0'] : channel === 'right' ? ['-af', 'pan=mono|c0=c1'] : ['-ac', '1'];
  const args = ['-hide_banner', '-nostdin', '-loglevel', 'error'];
  if (ss) args.push('-ss', String(ss));
  args.push('-i', file);
  if (t) args.push('-t', String(t));
  args.push('-vn', ...pan, '-ar', String(SR), '-f', 'f32le', 'pipe:1');
  const child = spawn('ffmpeg', args, { windowsHide: true });
  const chunks = []; for await (const c of child.stdout) chunks.push(c);
  await new Promise((r) => (child.exitCode !== null ? r() : child.on('close', r)));
  const buf = Buffer.concat(chunks);
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
}

export const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));

/** RMS envelope in dBFS. hop and win in seconds. */
export function envelope(x, { hop = 0.01, win = 0.05 } = {}) {
  const H = Math.round(hop * SR), N = Math.round(win * SR); const out = [];
  if (x.length && x.length < N) { let e = 0; for (const v of x) e += v * v; return [db(Math.sqrt(e / x.length))]; } // very short effect: one window
  for (let s = 0; s + N <= x.length; s += H) { let e = 0; for (let i = s; i < s + N; i++) e += x[i] * x[i]; out.push(db(Math.sqrt(e / N))); }
  return out;
}

/** Level of a talking track: median of active windows (above the noise floor + 12 dB). */
export function voiceLevel(env) {
  if (!env.length) return null;
  const floor = percentile(env, 10);
  const active = env.filter((v) => v > Math.max(floor + 12, -60));
  return active.length ? median(active) : median(env);
}

/** Level of a one-shot effect: loudest 50 ms window. */
export const peakLevel = (env) => (env.length ? Math.max(...env) : -120);

// ---------- tiny FFT for spectral features ----------
export function fftMag(frame) {
  const n = frame.length; const re = Float64Array.from(frame); const im = new Float64Array(n);
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len; const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) {
      const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
      re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai; re[i + k] += ar; im[i + k] += ai;
      const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
  const mag = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(re[i], im[i]); return mag;
}

/** Per-10ms features: rms dB, spectral flux (onset strength), centroid Hz, high-band share (>4 kHz). */
export function features(x, { hop = 0.01 } = {}) {
  const N = 1024, H = Math.round(hop * SR); const win = new Float64Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  const out = []; let prev = null; const hiBin = Math.floor((4000 / SR) * N);
  for (let s = 0; s + N <= x.length; s += H) {
    const f = new Float64Array(N); let e = 0; for (let i = 0; i < N; i++) { f[i] = x[s + i] * win[i]; e += x[s + i] * x[s + i]; }
    const mag = fftMag(f); let flux = 0, num = 0, den = 0, hi = 0;
    for (let k = 1; k < mag.length; k++) { const m = Math.log1p(mag[k]); if (prev) flux += Math.max(0, m - prev[k]); num += k * mag[k]; den += mag[k]; if (k >= hiBin) hi += mag[k]; }
    out.push({ t: (s + N / 2) / SR, rms: db(Math.sqrt(e / N)), flux, centroid: den ? ((num / den) * SR) / N : 0, hi: den ? hi / den : 0 });
    prev = Float64Array.from(mag, (m) => Math.log1p(m));
  }
  return out;
}
