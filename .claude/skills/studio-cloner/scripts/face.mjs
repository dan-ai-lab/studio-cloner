// node studio.mjs face <vN | --file clip.mp4> [--from 0 --to 60]
// Finds where the head is in a talking-head clip, without any model: the room is still, the person
// moves, so the head is the top of the moving region. Skin colour is NOT used (warm walls look like
// skin). Returns the head box (cap/hair to chin, including the sway) in source pixels.
// Meant for raw takes (your own clip). On edited references, graphics above the head also move:
// measure the head box on the sheets instead.
import path from 'node:path';
import { frames, loadRef, probe, writeJSON, percentile, fitSize, round, log, num } from './lib.mjs';

export async function detectFace(file, { from = 0, to, srcW, srcH } = {}) {
  if (!srcW) { const p = await probe(file); srcW = p.width; srcH = p.height; to ??= p.duration; }
  const [W, H] = fitSize(srcW, srcH, 96);
  const s1 = new Float64Array(W * H), s2 = new Float64Array(W * H); let n = 0;
  const dur = Math.max(1, (to ?? from + 60) - from);
  for await (const f of frames(file, { w: W, h: H, fps: Math.min(2, 60 / dur), ss: from, t: dur })) {
    n++; for (let p = 0; p < W * H; p++) { const Y = 0.299 * f.buf[p * 3] + 0.587 * f.buf[p * 3 + 1] + 0.114 * f.buf[p * 3 + 2]; s1[p] += Y; s2[p] += Y * Y; }
  }
  if (n < 4) throw new Error('Clip too short to find the face (need a few seconds).');
  const sd = Array.from(s1, (v, p) => Math.sqrt(Math.max(0, s2[p] / n - (v / n) ** 2)));
  const thr = Math.max(12, (percentile(sd, 90) || 0) * 0.5);
  const moving = (x, y) => sd[y * W + x] > thr;
  const rowCount = (y) => { let c = 0; for (let x = 0; x < W; x++) if (moving(x, y)) c++; return c; };
  // head top = first row (upper 70%) with a solid run of moving pixels
  let top = -1;
  for (let y = 1; y < Math.floor(H * 0.7); y++) if (rowCount(y) >= Math.max(3, W * 0.06) && rowCount(y + 1) >= Math.max(3, W * 0.06)) { top = y; break; }
  if (top < 0) return null;
  // head width from the rows just under the top (5th-95th percentile of moving columns)
  const cols = [];
  for (let y = top; y < Math.min(H, top + Math.round(H * 0.12)); y++) for (let x = 0; x < W; x++) if (moving(x, y)) cols.push(x);
  const x0 = percentile(cols, 5), x1 = percentile(cols, 95) + 1;
  const kx = srcW / W, ky = srcH / H;
  // flat hair / caps barely change inside, so the first moving row is a little under the real top
  const w = (x1 - x0) * kx, h = w * 1.3, y0 = Math.max(0, top * ky - w * 0.12);
  return { x: Math.round(x0 * kx), y: Math.round(y0), w: Math.round(w), h: Math.round(Math.min(h, srcH - y0)), samples: n, method: 'motion envelope (head incl. sway)' };
}

/** Map a box from a source clip to the canvas the way objectFit: cover does. */
export function toCanvas(box, srcW, srcH, canvas) {
  const s = Math.max(canvas.width / srcW, canvas.height / srcH);
  const ox = (canvas.width - srcW * s) / 2, oy = (canvas.height - srcH * s) / 2;
  return { x: Math.round(box.x * s + ox), y: Math.round(box.y * s + oy), w: Math.round(box.w * s), h: Math.round(box.h * s) };
}

export async function main(args) {
  let file, dir, srcW, srcH, label;
  if (args.file) { file = path.resolve(args.file); const p = await probe(file); srcW = p.width; srcH = p.height; label = path.basename(file); }
  else { const r = loadRef(args._[0]); file = r.video; dir = r.dir; srcW = r.meta.width; srcH = r.meta.height; label = r.meta.id; }
  const box = await detectFace(file, { from: num(args.from, 0), to: args.to !== undefined ? num(args.to) : undefined, srcW, srcH });
  if (!box) { log(`${label}: no moving head found (is the camera moving, or is nobody on screen?). Measure the head box on the sheets instead.`); return null; }
  const canvas = { width: 1080, height: Math.round((1080 * srcH) / srcW) };
  const res = { file: label, source: box, canvas1080: toCanvas(box, srcW, srcH, canvas), note: 'head box incl. hair/cap and sway; use it as layout.zones.face (convert to the style canvas)' };
  if (dir) writeJSON(path.join(dir, 'face.json'), res);
  log(`${label}: head box x${box.x} y${box.y} w${box.w} h${box.h} (source px, ${box.samples} frames sampled); at 1080 wide: ${JSON.stringify(res.canvas1080)}`);
  return res;
}
