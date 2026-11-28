// node studio.mjs cuts <v1> [--threshold auto|2.2|5] [--file any.mp4]
// Scene-change curve from ffmpeg scdet (one score per frame), thresholded here so jump cuts
// on a talking head (low scores) are still caught. Writes work/refs/vN/cuts.json.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadRef, writeJSON, median, percentile, mean, round, mmss, cite, FPS, num, log, probe, frames, fitSize } from './lib.mjs';

/**
 * Long-range change: compares frame i-k with i+k on a tiny grey copy. Catches dissolves,
 * slides and whip transitions (scdet only sees hard cuts) and partial-frame "visual events"
 * such as a graphic popping in. Returns { boundaries, events }.
 */
export async function changeScan(file, srcW, srcH, { k = 5, boundaryFrac = 0.45, eventFrac = 0.06 } = {}) {
  const [w, h] = fitSize(srcW, srcH, 64);
  const g = [];
  for await (const f of frames(file, { w, h })) { const a = new Uint8Array(w * h); for (let p = 0; p < w * h; p++) a[p] = (f.buf[p * 3] * 0.299 + f.buf[p * 3 + 1] * 0.587 + f.buf[p * 3 + 2] * 0.114) | 0; g.push(a); }
  const n = g.length; const frac = new Float32Array(n); const m1 = new Float32Array(n);
  for (let i = 1; i < n; i++) { let s = 0; for (let p = 0; p < w * h; p++) s += Math.abs(g[i][p] - g[i - 1][p]); m1[i] = s / (w * h); }
  for (let i = k; i < n - k; i++) { let c = 0; const a = g[i - k], b = g[i + k]; for (let p = 0; p < w * h; p++) if (Math.abs(a[p] - b[p]) > 24) c++; frac[i] = c / (w * h); }
  const noise = Math.max(1, median(Array.from(m1)) * 3);
  const boundaries = []; const events = [];
  for (let i = k; i < n - k; i++) {
    const lo = Math.max(0, i - 8), hi = Math.min(n, i + 9);
    let isPeak = true; for (let j = lo; j < hi; j++) if (frac[j] > frac[i] || (frac[j] === frac[i] && j < i)) { isPeak = false; break; }
    if (!isPeak || frac[i] < eventFrac) continue;
    let a = i, b = i; while (a > Math.max(0, i - 20) && m1[a] > noise) a--; while (b < Math.min(n - 1, i + 20) && m1[b + 1] > noise) b++;
    // where in the frame did it change? (box in source pixels)
    let x0 = w, y0 = h, x1 = -1, y1 = -1; const A = g[Math.max(0, a - 1)], B = g[Math.min(n - 1, b + 1)];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(A[y * w + x] - B[y * w + x]) > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const box = x1 < 0 ? null : [Math.round((x0 / w) * srcW), Math.round((y0 / h) * srcH), Math.round(((x1 - x0 + 1) / w) * srcW), Math.round(((y1 - y0 + 1) / h) * srcH)];
    const item = { frame: i, frac: round(frac[i], 2), startFrame: a, endFrame: b, frames: b - a + 1, box };
    (frac[i] >= boundaryFrac ? boundaries : events).push(item);
  }
  return { boundaries, events };
}

/** Per-frame scdet score (0..100) for a video, analysed at 160 px wide. */
export async function sceneCurve(file) {
  const args = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', file, '-an', '-vf', `fps=${FPS},scale=160:-2,scdet=threshold=100,metadata=print:file=-`, '-f', 'null', '-'];
  const child = spawn('ffmpeg', args, { windowsHide: true });
  let text = ''; child.stdout.on('data', (d) => (text += d));
  const err = []; child.stderr.on('data', (d) => err.push(d));
  const code = await new Promise((r) => child.on('close', r));
  if (code) throw new Error('ffmpeg scene detection failed: ' + Buffer.concat(err).toString().slice(-300));
  const scores = [];
  for (const m of text.matchAll(/lavfi\.scd\.score=([\d.]+)/g)) scores.push(Number(m[1]));
  return scores;
}

/**
 * Threshold that adapts to the footage: a locked-off talking head has almost no frame-to-frame
 * change, so its jump cuts score only 2-4; handheld or moving footage needs ~5 to avoid false cuts.
 */
export function autoThreshold(scores) {
  const p97 = percentile(scores, 97) || 0;
  return Math.round(Math.min(5, Math.max(1.8, p97 * 1.6)) * 10) / 10;
}

export function findCuts(scores, { threshold = 5, minGap = 4 } = {}) {
  // adaptive: a cut must clear the fixed threshold AND stand well above the local motion level
  const cuts = []; const soft = [];
  for (let i = 1; i < scores.length; i++) {
    const s = scores[i];
    const local = median(scores.slice(Math.max(0, i - 15), Math.min(scores.length, i + 16)));
    // a cut is a one-frame spike: clearly above the frames just around it (not inside a long motion)
    const around = Math.max(0.05, percentile([...scores.slice(Math.max(0, i - 6), Math.max(0, i - 2)), ...scores.slice(i + 3, i + 7)], 75) || 0);
    const isPeak = s >= Math.max(...scores.slice(Math.max(0, i - 2), i + 3));
    if (!isPeak) continue;
    if (s >= threshold && s >= local * 3 + 0.8 && s >= around * 1.8) {
      if (cuts.length && i - cuts[cuts.length - 1].frame < minGap) { if (s > cuts[cuts.length - 1].score) cuts[cuts.length - 1] = { frame: i, score: s }; continue; }
      cuts.push({ frame: i, score: s });
    } else if (s >= threshold * 0.5 && s >= local * 4 + 0.8) soft.push({ frame: i, score: s });
  }
  return { cuts, soft };
}

export function paceStats(cutFrames, totalFrames) {
  const bounds = [0, ...cutFrames, totalFrames];
  const shots = []; for (let i = 1; i < bounds.length; i++) if (bounds[i] > bounds[i - 1]) shots.push(bounds[i] - bounds[i - 1]);
  const mins = totalFrames / FPS / 60;
  const buckets = [['<0.5s', 0, 15], ['0.5-1s', 15, 30], ['1-2s', 30, 60], ['2-3s', 60, 90], ['3-5s', 90, 150], ['5s+', 150, 1e9]];
  return {
    cuts: cutFrames.length, shots: shots.length,
    cutsPerMin: round(cutFrames.length / Math.max(mins, 1e-6), 1),
    shotFrames: { median: median(shots), mean: round(mean(shots), 1), p10: round(percentile(shots, 10), 1), p90: round(percentile(shots, 90), 1), min: Math.min(...shots), max: Math.max(...shots) },
    medianShotSec: round(median(shots) / FPS, 2),
    distribution: Object.fromEntries(buckets.map(([k, a, b]) => [k, shots.filter((s) => s >= a && s < b).length])),
  };
}

export async function main(args) {
  const id = args._[0];
  let file, dir, totalFrames, refId = id, W, H;
  if (args.file) { file = path.resolve(args.file); const p = await probe(file); totalFrames = Math.round(p.duration * FPS); refId = 'file'; W = p.width; H = p.height; }
  else { const r = loadRef(id); file = r.video; dir = r.dir; totalFrames = r.meta.frames; W = r.meta.width; H = r.meta.height; }
  log(`Scene curve for ${refId} ...`);
  const scores = await sceneCurve(file);
  // 'auto' (default) adapts to how still the footage is; a number forces it
  const threshold = args.threshold && args.threshold !== 'auto' ? Number(args.threshold) : autoThreshold(scores);
  const { cuts, soft } = findCuts(scores, { threshold });
  const scan = await changeScan(file, W, H, { boundaryFrac: num(args.transition, 0.45) });
  // a long-range boundary that is not a hard cut = a transition (dissolve, slide, whip...)
  // two hard cuts a few frames apart = one fast transition (whip, flash, glitch) between two shots
  const hard = []; const fast = [];
  // a chain of cuts each <= 10 frames apart is one fast transition (whips show up as 2-4 cuts)
  for (let i = 0; i < cuts.length; i++) {
    // ...but only when the frames in between are moving too (blur); two clean cuts close together stay two cuts
    const blurBetween = (a, b) => (mean(scores.slice(a.frame + 1, b.frame)) || 0) > 1.5;
    let j = i; while (j + 1 < cuts.length && cuts[j + 1].frame - cuts[j].frame <= 10 && blurBetween(cuts[j], cuts[j + 1])) j++;
    const chain = cuts.slice(i, j + 1);
    if (chain.length > 1) fast.push({ frame: chain[0].frame, type: 'transition', style: 'fast (whip / flash / glitch)', score: round(Math.max(...chain.map((c) => c.score)), 1), frames: chain[chain.length - 1].frame - chain[0].frame + 1, startFrame: chain[0].frame, endFrame: chain[chain.length - 1].frame });
    else hard.push({ frame: chain[0].frame, type: 'cut', score: round(chain[0].score, 1), frames: 1 });
    i = j;
  }
  const trans = [...fast, ...scan.boundaries.filter((b) => !cuts.some((c) => Math.abs(c.frame - b.frame) <= 8))
    .map((b) => ({ frame: b.frame, type: 'transition', style: 'soft (dissolve / slide / move)', score: b.frac, frames: b.frames, startFrame: b.startFrame, endFrame: b.endFrame }))];
  const all = [...hard, ...trans].sort((a, b) => a.frame - b.frame);
  const total = totalFrames || scores.length;
  const stats = paceStats(all.map((c) => c.frame), total);
  const tag = (o) => ({ ...o, t: round(o.frame / FPS, 3), at: mmss(o.frame / FPS), ...(refId !== 'file' ? { cite: cite(refId, o.frame / FPS) } : {}) });
  const out = {
    ref: refId, threshold, fps: FPS, totalFrames: total, ...stats,
    hardCuts: hard.length, transitions: trans.length,
    transitionFrames: trans.length ? median(trans.map((t) => t.frames)) : null,
    cutList: all.map(tag),
    softCandidates: soft.filter((c) => !all.some((a) => Math.abs(a.frame - c.frame) <= 3)).map((c) => tag({ frame: c.frame, score: round(c.score, 1) })),
    visualEvents: scan.events.map((e) => tag({ frame: e.frame, frames: e.frames, startFrame: e.startFrame, area: e.frac, box: e.box })),
    curve: scores.map((s) => round(s, 1)),
  };
  // "beats": every big visual change, shot change or not (animated explainers change scene on a fixed background)
  const beatFrames = [...all.map((c) => c.frame), ...scan.events.filter((e) => e.frac >= 0.12).map((e) => e.frame)].sort((a, b) => a - b)
    .filter((f, i, arr) => i === 0 || f - arr[i - 1] > 8);
  const bs = paceStats(beatFrames, total);
  out.beats = { count: beatFrames.length, perMin: bs.cutsPerMin, medianSec: bs.medianShotSec, shotFrames: bs.shotFrames, frames: beatFrames, note: 'shot changes + visual changes covering >= 12% of the frame' };
  if (dir) writeJSON(path.join(dir, 'cuts.json'), out);
  if (args.out) writeJSON(path.resolve(args.out), out);
  log(`${refId} (threshold ${threshold}): ${all.length} shot changes (${hard.length} hard cuts, ${trans.length} transitions), ${stats.cutsPerMin}/min, median shot ${stats.medianShotSec}s (${stats.shotFrames.median} f); ${out.visualEvents.length} visual events (graphics in/out), ${out.softCandidates.length} soft candidates; beat pace ${out.beats.perMin}/min (median ${out.beats.medianSec}s)`);
  return out;
}
