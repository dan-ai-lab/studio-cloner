// Contact sheets Claude reads instead of the whole video.
//   node studio.mjs sheets <v1> [--every 1]            overview: one frame per second, timestamp on each tile
//   node studio.mjs burst  <v1> <12.0-13.5> [...]      12 fps bursts around key moments (dense)
// Labels are drawn by our own bitmap font, so ffmpeg does not need drawtext.
import fs from 'node:fs';
import path from 'node:path';
import { frames, writeImage, blit, drawText, ensureDir, loadRef, writeJSON, mmss, num, log, round, FPS } from './lib.mjs';

/** Tile size + grid so a sheet stays around 1500 px on the long edge with readable captions. */
export function layoutFor(w, h) {
  if (h > w * 1.2) return { tw: 216, th: Math.round((216 * h) / w / 2) * 2, cols: 5, rows: 4 }; // vertical
  if (w > h * 1.2) return { tw: 384, th: Math.round((384 * h) / w / 2) * 2, cols: 4, rows: 6 }; // horizontal
  return { tw: 300, th: Math.round((300 * h) / w / 2) * 2, cols: 5, rows: 4 };
}
/** One burst sheet = 18-20 frames = about 1.5 s at 12 fps. */
export function burstLayout(w, h) {
  if (h > w * 1.2) return { tw: 216, th: Math.round((216 * h) / w / 2) * 2, cols: 6, rows: 3 };
  if (w > h * 1.2) return { tw: 384, th: Math.round((384 * h) / w / 2) * 2, cols: 4, rows: 5 };
  return { tw: 240, th: Math.round((240 * h) / w / 2) * 2, cols: 6, rows: 3 };
}
export const BURST_SEC = 1.5;

export const overviewCount = (dur, w, h, every = 1) => { const l = layoutFor(w, h); return Math.ceil(Math.ceil(dur / every) / (l.cols * l.rows)); };

async function compose(file, { id, ss, t, fps, lay, outBase, label }) {
  const { tw, th, cols, rows } = lay; const per = cols * rows; const W = tw * cols, H = th * rows;
  const outs = []; let sheet = null; let n = 0; let first = null;
  const flush = async () => {
    if (!sheet) return; const out = `${outBase}-${String(outs.length + 1).padStart(2, '0')}.jpg`;
    await writeImage(sheet, W, H, out); outs.push({ file: out, from: round(first, 2), count: n }); sheet = null; n = 0;
  };
  for await (const f of frames(file, { w: tw, h: th, fps, ss, t })) {
    if (!sheet) { sheet = Buffer.alloc(W * H * 3, 24); first = f.t; }
    const x = (n % cols) * tw, y = Math.floor(n / cols) * th;
    blit(sheet, W, f.buf, tw, th, x, y);
    drawText(sheet, W, H, x + 3, y + 3, label(f.t), { scale: 2, color: [255, 236, 0], bg: [0, 0, 0] });
    n++; if (n === per) await flush();
  }
  await flush();
  return outs;
}

export async function overview(id, { every = 1 } = {}) {
  const r = loadRef(id); const lay = layoutFor(r.meta.width, r.meta.height);
  const dir = ensureDir(path.join(r.dir, 'sheets'));
  for (const f of fs.readdirSync(dir)) if (f.startsWith('overview-')) fs.rmSync(path.join(dir, f));
  const outs = await compose(r.video, { id, ss: 0, fps: 1 / every, lay, outBase: path.join(dir, 'overview'), label: (t) => `${r.meta.id} ${mmss(t)} F${Math.round(t * FPS)}` });
  return outs;
}

export async function burst(id, windows, { fps = 12 } = {}) {
  const r = loadRef(id); const lay = burstLayout(r.meta.width, r.meta.height);
  const dir = ensureDir(path.join(r.dir, 'sheets'));
  const all = [];
  for (const [a, b] of windows) {
    const outs = await compose(r.video, { id, ss: Math.max(0, a), t: b - a, fps, lay, outBase: path.join(dir, `burst-${a.toFixed(2)}-${b.toFixed(2)}`),
      label: (t) => `${mmss(t, 2)} F${Math.round(t * FPS)}` });
    all.push(...outs.map((o) => ({ ...o, window: [a, b] })));
  }
  return all;
}

export const parseWindow = (s) => {
  const m = String(s).match(/^([\d.]+)\s*[-:]\s*([\d.]+)$/); if (m) return [Number(m[1]), Number(m[2])];
  const c = Number(s); if (!Number.isNaN(c)) return [Math.max(0, c - 0.75), c + 0.75];
  throw new Error(`Window "${s}" should look like 12.0-13.5 (seconds) or a single time like 12.4`);
};

export async function main(args, cmd = 'sheets') {
  const id = args._[0]; if (!id) throw new Error(`Usage: node studio.mjs ${cmd} v1 ...`);
  if (cmd === 'burst') {
    const wins = args._.slice(1).map(parseWindow);
    if (!wins.length) throw new Error('Give one or more windows, e.g. node studio.mjs burst v1 12.0-13.5 20.2');
    const outs = await burst(id, wins, { fps: num(args.fps, 12) });
    for (const o of outs) log(`burst ${o.window[0]}-${o.window[1]}s -> ${path.relative(process.cwd(), o.file)}`);
    return outs;
  }
  const outs = await overview(id, { every: num(args.every, 1) });
  const r = loadRef(id); writeJSON(path.join(r.dir, 'sheets', 'index.json'), { overview: outs.map((o) => ({ ...o, file: path.basename(o.file) })) });
  for (const o of outs) log(`overview from ${mmss(o.from)} (${o.count} frames) -> ${path.relative(process.cwd(), o.file)}`);
  return outs;
}
