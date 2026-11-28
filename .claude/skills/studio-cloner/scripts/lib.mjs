// Shared helpers for Studio Cloner scripts. Node >= 18, no npm dependencies.
// Everything heavy is done by ffmpeg; Node only reads small raw frames and numbers.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(SCRIPTS, '..', '..', '..', '..');
export const WORK = path.join(ROOT, 'work');
export const REFS = path.join(WORK, 'refs');
export const STYLES = path.join(ROOT, 'styles');
export const TEMPLATE = path.join(ROOT, 'template');
export const FPS = 30; // every measurement is expressed in frames at 30 fps

// ---------- small utils ----------
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const ensureDir = (d) => (fs.mkdirSync(d, { recursive: true }), d);
export const exists = (p) => fs.existsSync(p);
export const readJSON = (p, fallback) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Could not read ${rel(p)}: ${e.message}`);
  }
};
export const writeJSON = (p, data) => { ensureDir(path.dirname(p)); fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n'); return p; };
export const rel = (p) => path.relative(ROOT, p) || '.';
export const round = (n, d = 2) => (n == null || Number.isNaN(n) ? null : Math.round(n * 10 ** d) / 10 ** d);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function median(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
export function percentile(a, p) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const i = clamp((p / 100) * (s.length - 1), 0, s.length - 1); const lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); }
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/** "mm:ss.s" */
export function mmss(t, decimals = 1) {
  const m = Math.floor(t / 60); const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(decimals).padStart(decimals ? 3 + decimals : 2, '0')}`;
}
/** Citation used everywhere: "video#2 @ 00:13.4" */
export const cite = (id, t) => `video#${String(id).replace(/^v/, '')} @ ${mmss(t)}`;
export const toFrames = (sec) => Math.round(sec * FPS);

// ---------- args ----------
export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (v !== undefined) out[k] = v;
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) out[k] = argv[++i];
      else out[k] = true;
    } else out._.push(a);
  }
  return out;
}
export const num = (v, d) => (v === undefined || v === true ? d : Number(v));

// ---------- processes ----------
/** Run a command with an argument array (never a shell string, so paths with spaces are safe). */
export function run(cmd, args, { input, quiet = true, onStdout, cwd, env } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(cmd, args, { cwd, env: env ? { ...process.env, ...env } : process.env, windowsHide: true }); }
    catch (e) { return reject(e); }
    const out = []; const err = [];
    child.stdout.on('data', (d) => (onStdout ? onStdout(d) : out.push(d)));
    child.stderr.on('data', (d) => { err.push(d); if (!quiet) process.stderr.write(d); });
    child.on('error', reject);
    child.on('close', (code) => {
      const res = { code, stdout: onStdout ? '' : Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') };
      if (code !== 0) { const e = new Error(`${path.basename(cmd)} exited with ${code}\n${res.stderr.split('\n').slice(-12).join('\n')}`); e.res = res; reject(e); }
      else resolve(res);
    });
    if (input) child.stdin.end(input); else child.stdin.end();
  });
}
export async function which(cmd) {
  const probe = process.platform === 'win32' ? ['where', [cmd]] : ['sh', ['-c', `command -v "${cmd}"`]];
  try { const r = await run(probe[0], probe[1]); return r.stdout.trim().split(/\r?\n/)[0] || null; } catch { return null; }
}
export const ffmpeg = (args, opts) => run('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', ...args], opts);

export async function probe(file) {
  const r = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  const j = JSON.parse(r.stdout);
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  const frac = (s) => { if (!s) return null; const [n, d] = s.split('/').map(Number); return d ? n / d : n; };
  // display size: apply the sample aspect ratio (some files store 1080x1080 pixels shown as 608x1080)
  const sar = frac(v?.sample_aspect_ratio?.replace(':', '/')) || 1;
  let w = v?.width ? Math.round((v.width * (sar > 0 ? sar : 1)) / 2) * 2 : v?.width, h = v?.height;
  const rot = Number(v?.tags?.rotate || v?.side_data_list?.find((x) => x.rotation !== undefined)?.rotation || 0);
  if (Math.abs(rot) === 90 || Math.abs(rot) === 270) [w, h] = [h, w];
  return {
    duration: Number(j.format.duration) || Number(v?.duration) || 0,
    width: w, height: h, fps: frac(v?.avg_frame_rate) || frac(v?.r_frame_rate),
    vcodec: v?.codec_name, hasAudio: !!a, acodec: a?.codec_name, channels: a?.channels, sampleRate: Number(a?.sample_rate) || null,
  };
}

// ---------- raw frames ----------
/**
 * Stream small RGB frames from a video. Yields { i, t, buf } with buf = w*h*3 bytes.
 * Keep w/h small (tile or analysis size). Never pipe full-HD RGB through Node.
 */
export async function* frames(file, { w, h, fps = FPS, ss = 0, t, vf = [] } = {}) {
  const filters = [...vf, `fps=${fps}`, `scale=${w}:${h}:flags=area`, 'format=rgb24'].join(',');
  const args = ['-hide_banner', '-nostdin', '-loglevel', 'error'];
  if (ss) args.push('-ss', String(ss));
  args.push('-i', file);
  if (t) args.push('-t', String(t));
  args.push('-an', '-vf', filters, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1');
  const child = spawn('ffmpeg', args, { windowsHide: true });
  const size = w * h * 3; let pending = Buffer.alloc(0); let i = 0;
  const err = []; child.stderr.on('data', (d) => err.push(d));
  for await (const chunk of child.stdout) {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    while (pending.length >= size) {
      yield { i, t: ss + i / fps, buf: pending.subarray(0, size) };
      pending = pending.subarray(size); i++;
    }
  }
  await new Promise((r) => (child.exitCode !== null ? r() : child.on('close', r)));
  if (child.exitCode && i === 0) throw new Error('ffmpeg could not read frames: ' + Buffer.concat(err).toString().slice(-400));
}

/** Grab one small frame at time t. */
export async function frameAt(file, t, w, h) {
  for await (const f of frames(file, { w, h, ss: Math.max(0, t), t: 1 / FPS + 0.001 })) return f.buf;
  throw new Error(`No frame at ${t}s in ${rel(file)}`);
}

/** Encode an RGB buffer to PNG/JPG with ffmpeg. */
export async function writeImage(buf, w, h, out) {
  ensureDir(path.dirname(out));
  const q = out.endsWith('.jpg') ? ['-q:v', '3'] : [];
  await ffmpeg(['-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', 'pipe:0', '-frames:v', '1', ...q, out], { input: buf });
  return out;
}

export function blit(dst, dw, src, sw, sh, x0, y0) {
  for (let y = 0; y < sh; y++) src.copy(dst, ((y0 + y) * dw + x0) * 3, y * sw * 3, (y + 1) * sw * 3);
}
export function fillRect(buf, W, H, x, y, w, h, [r, g, b]) {
  for (let yy = Math.max(0, y); yy < Math.min(H, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) { const o = (yy * W + xx) * 3; buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; }
}

// ---------- 5x7 bitmap font (ffmpeg builds often lack drawtext, so labels are drawn here) ----------
const G = {
  '0': '01110100011001110101110011000101110', '1': '00100011000010000100001000010001110', '2': '01110100010000100010001000100011111',
  '3': '11111000100010000010000011000101110', '4': '00010001100101010010111110001000010', '5': '11111100001111000001000011000101110',
  '6': '00110010001000011110100011000101110', '7': '11111000010001000100010000100001000', '8': '01110100011000101110100011000101110',
  '9': '01110100011000101111000010001001100', A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110',
  C: '01110100011000010000100001000101110', D: '11100100101000110001100011001011100', E: '11111100001000011110100001000011111',
  F: '11111100001000011110100001000010000', G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001',
  I: '01110001000010000100001000010001110', J: '00111000100001000010000101001001100', K: '10001100101010011000101001001010001',
  L: '10000100001000010000100001000011111', M: '10001110111010110101100011000110001', N: '10001100011100110101100111000110001',
  O: '01110100011000110001100011000101110', P: '11110100011000111110100001000010000', Q: '01110100011000110001101011001001101',
  R: '11110100011000111110101001001010001', S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100',
  U: '10001100011000110001100011000101110', V: '10001100011000110001100010101000100', W: '10001100011000110101101011010101010',
  X: '10001100010101000100010101000110001', Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111',
  ':': '00000011000110000000011000110000000', '.': '00000000000000000000000000110001100', '-': '00000000000000011111000000000000000',
  '@': '01110100011011110101101111000001110', '#': '01010010101111101010111110101001010', '/': '00001000100001000100010000100010000',
  '%': '11001110100001000100010000101110011', '+': '00000001000010011111001000010000000', '(': '00010001000100001000010000010000010',
  ')': '01000001000001000010000100010001000', '=': '00000000001111100000111110000000000', '_': '00000000000000000000000000000011111',
  ',': '00000000000000000000011000010001000', '>': '01000001000001000001000100010001000', '|': '00100001000010000100001000010000100',
  ' ': '00000000000000000000000000000000000',
};
/** Draw text with a dark backing box. Returns the box width. */
export function drawText(buf, W, H, x, y, text, { scale = 2, color = [255, 255, 255], bg = [0, 0, 0] } = {}) {
  const s = String(text).toUpperCase();
  const cw = 6 * scale; const bw = s.length * cw + 2 * scale; const bh = 9 * scale;
  if (bg) fillRect(buf, W, H, x, y, bw, bh, bg);
  for (let c = 0; c < s.length; c++) {
    const g = G[s[c]] || G[' '];
    for (let r = 0; r < 7; r++) for (let k = 0; k < 5; k++) if (g[r * 5 + k] === '1')
      fillRect(buf, W, H, x + scale + c * cw + k * scale, y + scale + r * scale, scale, scale, color);
  }
  return bw;
}

/** Render a standalone label PNG (used as an overlay input for ffmpeg). */
export async function labelPng(text, out, { scale = 4, color = [255, 255, 255], bg = [0, 0, 0] } = {}) {
  const s = String(text); const w = s.length * 6 * scale + 2 * scale; const h = 9 * scale;
  const buf = Buffer.alloc(w * h * 3); drawText(buf, w, h, 0, 0, s, { scale, color, bg });
  return writeImage(buf, w, h, out);
}

// ---------- references (work/refs/<id>) ----------
export function refDir(id) { return path.join(REFS, normId(id)); }
export function normId(id) { const s = String(id); return /^\d+$/.test(s) ? `v${s}` : s; }
export function loadRef(id) {
  const d = refDir(id); const meta = readJSON(path.join(d, 'meta.json'), null);
  if (!meta) throw new Error(`Reference ${normId(id)} not found. Run: node studio.mjs fetch <link or file>`);
  return { dir: d, meta, video: path.join(d, 'video.mp4'), audio: path.join(d, 'audio.wav') };
}
export function listRefs() { if (!exists(REFS)) return []; return fs.readdirSync(REFS).filter((d) => exists(path.join(REFS, d, 'meta.json'))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); }

/** Analysis size that keeps the aspect ratio with the long edge = long. Even numbers. */
export function fitSize(w, h, long) { const k = long / Math.max(w, h); return [Math.max(2, Math.round((w * k) / 2) * 2), Math.max(2, Math.round((h * k) / 2) * 2)]; }

export function styleDir(name) { if (!name) throw new Error('Give a style name, e.g. node studio.mjs card my-style'); return path.join(STYLES, name); }
export function loadStyle(name) { const d = styleDir(name); return { dir: d, style: readJSON(path.join(d, 'style.json')) }; }

export function log(...a) { console.log(...a); }
export function fail(msg) { console.error('\n' + msg); process.exit(1); }
