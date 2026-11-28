// node studio.mjs palette <v1> [--k 8] [--region x,y,w,h] [--from 0 --to 20]
//   Dominant colours from sampled pixels (k-means in Lab-ish space). --region limits it to a
//   box in source pixels (e.g. the caption area) so caption / card colours can be isolated.
// node studio.mjs pick <v1> <time> <x,y> [<x,y> ...]
//   Exact colour at pixels (5x5 average at full resolution).
import path from 'node:path';
import { frames, loadRef, writeJSON, readJSON, fitSize, round, cite, num, log } from './lib.mjs';
import { spawn } from 'node:child_process';

const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
function toLab([r, g, b]) {
  const f = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, Y = R * 0.2126 + G * 0.7152 + B * 0.0722, Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * h(Y) - 16, 500 * (h(X) - h(Y)), 200 * (h(Y) - h(Z))];
}
const sat = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; };
const lum = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

export function kmeans(points, k, iters = 18) {
  // deterministic k-means++ seeding on a stride sample
  const lab = points.map(toLab); const C = [lab[0]]; const dist = new Float64Array(lab.length).fill(Infinity);
  while (C.length < k) {
    let best = -1, bd = -1; const c = C[C.length - 1];
    for (let i = 0; i < lab.length; i++) { const d = (lab[i][0] - c[0]) ** 2 + (lab[i][1] - c[1]) ** 2 + (lab[i][2] - c[2]) ** 2; if (d < dist[i]) dist[i] = d; if (dist[i] > bd) { bd = dist[i]; best = i; } }
    if (bd <= 1) break; C.push(lab[best]);
  }
  const assign = new Int32Array(lab.length);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < lab.length; i++) { let b = 0, bd = Infinity; for (let j = 0; j < C.length; j++) { const d = (lab[i][0] - C[j][0]) ** 2 + (lab[i][1] - C[j][1]) ** 2 + (lab[i][2] - C[j][2]) ** 2; if (d < bd) { bd = d; b = j; } } assign[i] = b; }
    const sum = C.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < lab.length; i++) { const s = sum[assign[i]]; s[0] += lab[i][0]; s[1] += lab[i][1]; s[2] += lab[i][2]; s[3]++; }
    sum.forEach((s, j) => { if (s[3]) C[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  // report each cluster by the mean RGB of its members (true pixel colours, not Lab maths)
  const rgb = C.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < points.length; i++) { const s = rgb[assign[i]]; s[0] += points[i][0]; s[1] += points[i][1]; s[2] += points[i][2]; s[3]++; }
  return rgb.filter((s) => s[3]).map((s) => { const c = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; return { hex: hex(c), rgb: c.map(Math.round), share: s[3] / points.length, saturation: round(sat(c), 2), luminance: round(lum(c), 2) }; })
    .sort((a, b) => b.share - a.share);
}

export async function palette(id, { k = 8, region, from = 0, to, samples = 48 } = {}) {
  const r = loadRef(id); const dur = (to ?? r.meta.durationSec) - from;
  const crop = region ? region.split(',').map(Number) : null;
  const vf = crop ? [`crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]}`] : [];
  const [w, h] = crop ? fitSize(crop[2], crop[3], 96) : fitSize(r.meta.width, r.meta.height, 96);
  const pts = []; const fps = Math.min(4, samples / Math.max(dur, 0.1));
  for await (const f of frames(r.video, { w, h, fps, ss: from, t: dur, vf })) {
    for (let p = 0; p < w * h; p += 2) pts.push([f.buf[p * 3], f.buf[p * 3 + 1], f.buf[p * 3 + 2]]);
  }
  const clusters = kmeans(pts, k);
  // accents: small but saturated clusters (a brand orange that covers 3% of the frame)
  const accents = clusters.filter((c) => c.saturation > 0.45 && c.luminance > 0.12).sort((a, b) => b.saturation * Math.sqrt(b.share) - a.saturation * Math.sqrt(a.share)).slice(0, 3);
  return { ref: r.meta.id, region: crop, from, to: from + dur, clusters: clusters.map((c) => ({ ...c, share: round(c.share, 3) })), accents: accents.map((a) => a.hex),
    meanLuminance: round(clusters.reduce((s, c) => s + c.luminance * c.share, 0), 2) };
}

export async function pick(id, t, points) {
  const r = loadRef(id); const out = [];
  for (const p of points) {
    const [x, y] = p.split(',').map(Number);
    const x0 = Math.max(0, x - 2), y0 = Math.max(0, y - 2);
    const buf = await new Promise((resolve, reject) => {
      const c = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', r.video, '-frames:v', '1', '-vf', `crop=5:5:${x0}:${y0},format=rgb24`, '-f', 'rawvideo', 'pipe:1']);
      const ch = []; c.stdout.on('data', (d) => ch.push(d)); c.on('close', (code) => (code ? reject(new Error('pick failed')) : resolve(Buffer.concat(ch)))); c.on('error', reject);
    });
    const n = buf.length / 3; const s = [0, 0, 0]; for (let i = 0; i < n; i++) { s[0] += buf[i * 3]; s[1] += buf[i * 3 + 1]; s[2] += buf[i * 3 + 2]; }
    out.push({ x, y, hex: hex(s.map((v) => v / n)), cite: cite(r.meta.id, Number(t)) });
  }
  return out;
}

export async function main(args, cmd) {
  const id = args._[0]; if (!id) throw new Error(`Usage: node studio.mjs ${cmd} v1 ...`);
  if (cmd === 'pick') {
    const [, t, ...pts] = args._; if (!t || !pts.length) throw new Error('Usage: node studio.mjs pick v1 12.4 540,1500 [x,y ...]');
    const res = await pick(id, Number(t), pts); for (const p of res) log(`${p.hex}  at ${p.x},${p.y}  (${p.cite})`); return res;
  }
  // --at <seconds>: one moment (a single frame) instead of a range
  const at = args.at !== undefined ? num(args.at) : undefined;
  const res = await palette(id, { k: num(args.k, 8), region: args.region, from: at ?? num(args.from, 0), to: at !== undefined ? at + 1 / 30 : args.to !== undefined ? num(args.to) : undefined, samples: at !== undefined ? 1 : 48 });
  const r = loadRef(id);
  if (!args.region && args.from === undefined && args.at === undefined) writeJSON(path.join(r.dir, 'palette.json'), res);
  else { const extra = readJSON(path.join(r.dir, 'palette-regions.json'), []); extra.push(res); writeJSON(path.join(r.dir, 'palette-regions.json'), extra); }
  log(`${r.meta.id} palette${args.region ? ` (region ${args.region})` : ''}: ` + res.clusters.map((c) => `${c.hex} ${Math.round(c.share * 100)}%`).join('  '));
  log(`accents: ${res.accents.join(' ') || 'none'}; mean luminance ${res.meanLuminance}`);
  return res;
}
