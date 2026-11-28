// node studio.mjs motion <v1> <from-to> [--region x,y,w,h] [--exit]
//   Measures one entrance (or exit with --exit) inside a window: first and settled frame,
//   duration in frames, best-fitting easing, final box (px), start scale, travel and overshoot.
// node studio.mjs changes <v1> --region x,y,w,h [--from 0 --to 30]
//   Frames where a region changes (caption swaps, label updates) and, if words.json exists,
//   how many frames before the spoken word the change lands.
import path from 'node:path';
import { frames, loadRef, readJSON, writeJSON, fitSize, median, round, mmss, cite, FPS, log, exists } from './lib.mjs';
import { EASINGS } from './plan.mjs';
import { parseWindow } from './sheets.mjs';

function bezierAt([x1, y1, x2, y2], x) {
  // solve x(t) = x by bisection, return y(t)
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 30; i++) { t = (lo + hi) / 2; const bx = 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t ** 2 * x2 + t ** 3; if (bx < x) lo = t; else hi = t; }
  return 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3;
}

async function grab(file, { ss, t, crop, srcW, srcH }) {
  const [w, h] = crop ? fitSize(crop[2], crop[3], 160) : fitSize(srcW, srcH, 160);
  const vf = crop ? [`crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]}`] : [];
  const out = []; for await (const f of frames(file, { w, h, ss, t, vf })) { const g = new Float32Array(w * h); for (let p = 0; p < w * h; p++) g[p] = f.buf[p * 3] * 0.299 + f.buf[p * 3 + 1] * 0.587 + f.buf[p * 3 + 2] * 0.114; out.push({ t: f.t, g }); }
  return { list: out, w, h };
}
const mad = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
function bbox(a, b, w, h, thr = 30) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(a[y * w + x] - b[y * w + x]) > thr) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return n < 4 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n };
}

export async function motion(id, win, { region, exit = false } = {}) {
  const r = loadRef(id); const crop = region ? region.split(',').map(Number) : null;
  const [a, b] = win;
  const { list, w, h } = await grab(r.video, { ss: a, t: b - a, crop, srcW: r.meta.width, srcH: r.meta.height });
  if (list.length < 3) throw new Error('Window too short.');
  const A = list[0].g, B = list[list.length - 1].g;
  const total = mad(A, B); if (total < 1) throw new Error('Nothing changes in this window/region. Widen it or move the region.');
  // a single frame that carries most of the change = the element appears on a cut, not an animation
  const d1 = list.map((f, i) => (i ? mad(f.g, list[i - 1].g) : 0));
  const jump = d1.indexOf(Math.max(...d1));
  if (d1[jump] >= 0.6 * total) {
    const kx0 = (crop ? crop[2] : r.meta.width) / w, ky0 = (crop ? crop[3] : r.meta.height) / h, ox0 = crop ? crop[0] : 0, oy0 = crop ? crop[1] : 0;
    const bx = bbox(list[Math.max(0, jump - 1)].g, list[jump].g, w, h);
    const box = bx && { x: Math.round(ox0 + bx.x * kx0), y: Math.round(oy0 + bx.y * ky0), w: Math.round(bx.w * kx0), h: Math.round(bx.h * ky0) };
    return { ref: r.meta.id, kind: 'cut', box, boxNote: 'area that changed at the cut (includes a new background if the whole shot changed: give --region to isolate the element)', window: [a, b], region: crop, startFrame: Math.round(a * FPS) + jump, settleFrame: Math.round(a * FPS) + jump, frames: 0,
      startAt: mmss(a + jump / FPS, 2), cite: cite(r.meta.id, a + jump / FPS), easing: null, appearsOnCut: true,
      note: 'appears on a cut (one frame carries most of the change): no entrance animation, 0 f' };
  }
  const p = list.map((f) => { const da = mad(f.g, A), db = mad(f.g, B); return da / (da + db + 1e-9); });
  const s = p.findIndex((v) => v > 0.05); let e = p.findIndex((v) => v >= 0.95); if (e < 0) e = p.length - 1;
  const s0 = Math.max(0, s - 1);
  const xs = []; for (let i = s0; i <= e; i++) xs.push({ x: (i - s0) / Math.max(1, e - s0), y: p[i] });
  const fits = Object.entries(EASINGS).map(([name, bz]) => ({ name, bezier: bz, err: Math.sqrt(xs.reduce((acc, q) => acc + (bezierAt(bz, q.x) - q.y) ** 2, 0) / xs.length) })).sort((x, y) => x.err - y.err);
  // geometry: the element is what differs from the empty frame (A for entrances, B for exits)
  const empty = exit ? B : A; const full = exit ? A : B;
  const kx = (crop ? crop[2] : r.meta.width) / w, ky = (crop ? crop[3] : r.meta.height) / h, ox = crop ? crop[0] : 0, oy = crop ? crop[1] : 0;
  const final = bbox(empty, full, w, h);
  const boxes = list.map((f) => bbox(empty, f.g, w, h));
  let firstVis = null, overshoot = 0, peakF = null;
  if (final) {
    const order = exit ? [...boxes.keys()].reverse() : [...boxes.keys()];
    for (const i of order) if (boxes[i] && boxes[i].n > final.n * 0.08) { firstVis = i; break; }
    for (let i = 0; i < boxes.length; i++) if (boxes[i]) { const o = boxes[i].w / final.w - 1; if (o > overshoot) { overshoot = o; peakF = i; } }
  }
  const px = (bx) => bx && { x: Math.round(ox + bx.x * kx), y: Math.round(oy + bx.y * ky), w: Math.round(bx.w * kx), h: Math.round(bx.h * ky) };
  const fb = px(final), vb = firstVis !== null ? px(boxes[firstVis]) : null;
  const res = {
    ref: r.meta.id, kind: exit ? 'exit' : 'entrance', window: [a, b], region: crop,
    startFrame: Math.round(a * FPS) + s0, settleFrame: Math.round(a * FPS) + e, frames: e - s0,
    startAt: mmss(a + s0 / FPS, 2), cite: cite(r.meta.id, a + s0 / FPS),
    easing: { best: fits[0].name, bezier: fits[0].bezier, rmse: round(fits[0].err, 3), runnerUp: fits[1].name },
    box: fb, firstVisibleBox: vb,
    startScale: fb && vb ? round(Math.max(vb.w / fb.w, vb.h / fb.h), 2) : null,
    travelPx: fb && vb ? { x: Math.round(vb.x + vb.w / 2 - (fb.x + fb.w / 2)), y: Math.round(vb.y + vb.h / 2 - (fb.y + fb.h / 2)) } : null,
    overshoot: overshoot > 0.03 ? { percent: round(overshoot * 100, 1), atFrame: Math.round(a * FPS) + peakF } : null,
    curve: p.map((v) => round(v, 3)),
    note: 'frames at 30 fps; box in source pixels. Progress is image-based, so overshoot shows in overshoot{} (box size), not in the easing curve.',
  };
  return res;
}

export async function changes(id, { region, from = 0, to } = {}) {
  const r = loadRef(id); const crop = region ? region.split(',').map(Number) : null;
  const end = to ?? r.meta.durationSec;
  const { list } = await grab(r.video, { ss: from, t: end - from, crop, srcW: r.meta.width, srcH: r.meta.height });
  const d = list.map((f, i) => (i ? mad(f.g, list[i - 1].g) : 0));
  const thr = Math.max(3, median(d) * 4);
  const ch = [];
  // a caption swap = a spike with a steady region before and after (moving footage under it is ignored)
  const calm = (from, to) => { const seg = d.slice(Math.max(1, from), Math.max(1, to)); return seg.length > 0 && median(seg) < thr * 0.5; };
  for (let i = 1; i < d.length; i++) {
    if (!(d[i] > thr && d[i] >= (d[i - 1] || 0) && d[i] >= (d[i + 1] || 0))) continue;
    if (!calm(i - 5, i - 1) || !calm(i + 2, i + 6)) continue;
    if (ch.length && i - ch[ch.length - 1].i < 4) continue; ch.push({ i, t: list[i].t });
  }
  const words = readJSON(path.join(r.dir, 'words.json'), null);
  const items = ch.map((c) => {
    const o = { frame: Math.round(c.t * FPS), at: mmss(c.t, 2), cite: cite(r.meta.id, c.t) };
    if (words?.words?.length) {
      const nw = words.words.find((w) => w.start >= c.t - 0.35 && w.start <= c.t + 0.6);
      if (nw) { o.word = nw.w; o.leadFrames = Math.round((nw.start - c.t) * FPS); }
    }
    return o;
  });
  const leads = items.filter((x) => x.leadFrames !== undefined).map((x) => x.leadFrames);
  return { ref: r.meta.id, region: crop, from, to: end, changes: items, count: items.length,
    medianLeadFrames: leads.length ? median(leads) : null,
    note: leads.length ? 'leadFrames > 0: the caption changes that many frames BEFORE the word is heard' : 'no words.json: run `node studio.mjs words vN` to measure caption lead' };
}

export async function main(args, cmd) {
  const id = args._[0]; if (!id) throw new Error(`Usage: node studio.mjs ${cmd} v1 ...`);
  const r = loadRef(id);
  if (cmd === 'changes') {
    if (!args.region) throw new Error('Give the caption box: --region x,y,w,h (source pixels, read it off a sheet)');
    const res = await changes(id, { region: args.region, from: Number(args.from || 0), to: args.to !== undefined ? Number(args.to) : undefined });
    writeJSON(path.join(r.dir, `changes-${args.region.replace(/,/g, '_')}.json`), res);
    log(`${res.count} changes in region ${args.region}; median lead ${res.medianLeadFrames ?? '?'} frames. ${res.note}`);
    for (const c of res.changes.slice(0, 12)) log(`  ${c.at} F${c.frame}${c.word ? `  word "${c.word}" lead ${c.leadFrames} f` : ''}`);
    return res;
  }
  const win = parseWindow(args._[1] || ''); const res = await motion(id, win, { region: args.region, exit: !!args.exit });
  const file = path.join(r.dir, 'motion.json'); const all = exists(file) ? readJSON(file, []) : []; all.push(res); writeJSON(file, all);
  if (res.kind === 'cut') { log(`appears on a cut at ${res.startAt} (F${res.startFrame}): 0 f, no entrance animation${res.box ? `; box x${res.box.x} y${res.box.y} w${res.box.w} h${res.box.h}` : ''}`); return res; }
  log(`${res.kind} at ${res.startAt} (F${res.startFrame}): ${res.frames} frames, easing ${res.easing.best} [${res.easing.bezier}] (rmse ${res.easing.rmse})`);
  if (res.box) log(`  final box x${res.box.x} y${res.box.y} w${res.box.w} h${res.box.h} (text: cap height ~${Math.round(res.box.h * 0.7)} px per line if one line -> font-size ~ box h); starts at ${res.startScale ?? '?'}x size, travel ${res.travelPx ? `${res.travelPx.x},${res.travelPx.y} px` : '?'}${res.overshoot ? `; overshoot ${res.overshoot.percent}% at F${res.overshoot.atFrame}` : ''}`);
  return res;
}
