// node studio.mjs overlay <style> --ref v1 --pairs 12.3:4.1,15.0:6.2 [--guides] [--ours file.mp4]
//   --sheet                 several moments in one image (theirs top, ours bottom)
//   --strip --ref-from 3.2 --ours-from 1.0 --dur 1.2   one move at 12 fps, frame by frame
// Proof stills for size and position, not only timing. For each pair (their time : our time):
//   onion  their frame at 50% over ours, full size (the main check)
//   diff   difference blend (anything misplaced glows)
//   strip  theirs | onion | ours at half size, labelled
// These contain the creator's footage: they stay in work/proof/ (gitignored), for your eyes only.
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg, probe, loadRef, styleDir, ensureDir, WORK, labelPng, mmss, rel, log, readJSON, exists, frameAt, fitSize, blit, drawText, writeImage } from './lib.mjs';
import { scaledSafeArea } from './plan.mjs';

export function parsePairs(args) {
  if (args.pairs) return String(args.pairs).split(',').map((p) => p.split(':').map(Number));
  if (args['ref-t'] !== undefined) return [[Number(args['ref-t']), Number(args['ours-t'] ?? args['ref-t'])]];
  throw new Error('Give --pairs theirT:ourT[,theirT:ourT...] (seconds), e.g. --pairs 12.3:4.1');
}

/** One sheet: their frames on top, ours underneath, for several moments at once. */
async function sheet(name, ref, ours, pairs, out, outFile) {
  const oi = await probe(ours); const [tw, th] = fitSize(oi.width, oi.height, 480);
  const W = tw * pairs.length, H = th * 2; const buf = Buffer.alloc(W * H * 3, 20);
  for (let i = 0; i < pairs.length; i++) {
    const [tr, to] = pairs[i];
    blit(buf, W, await frameAt(ref.video, tr, tw, th), tw, th, i * tw, 0);
    blit(buf, W, await frameAt(ours, to, tw, th), tw, th, i * tw, th);
    drawText(buf, W, H, i * tw + 4, 4, `THEIRS ${mmss(tr, 1)}`, { scale: 2, color: [255, 230, 0] });
    drawText(buf, W, H, i * tw + 4, th + 4, `OURS ${mmss(to, 1)}`, { scale: 2, color: [124, 255, 107] });
  }
  const file = outFile ? path.resolve(outFile) : path.join(out, `sheet-${ref.meta.id}.jpg`); await writeImage(buf, W, H, file); return file;
}

/** Motion strip: the same move at 12 fps, theirs on the top row, ours underneath (frame by frame). */
async function strip(ref, ours, { refFrom, oursFrom, dur, fps, out }) {
  const oi = await probe(ours); const [tw, th] = fitSize(oi.width, oi.height, 300);
  const n = Math.max(2, Math.round(dur * fps)); const W = tw * n, H = th * 2; const buf = Buffer.alloc(W * H * 3, 20);
  for (let i = 0; i < n; i++) {
    const dt = i / fps;
    blit(buf, W, await frameAt(ref.video, refFrom + dt, tw, th), tw, th, i * tw, 0);
    blit(buf, W, await frameAt(ours, oursFrom + dt, tw, th), tw, th, i * tw, th);
    drawText(buf, W, H, i * tw + 3, 3, `+${Math.round(dt * 30)}F`, { scale: 2, color: [255, 230, 0] });
  }
  drawText(buf, W, H, 3, th - 22, `THEIRS ${mmss(refFrom, 2)}`, { scale: 2, color: [255, 230, 0] });
  drawText(buf, W, H, 3, H - 22, `OURS ${mmss(oursFrom, 2)}`, { scale: 2, color: [124, 255, 107] });
  await writeImage(buf, W, H, out); return out;
}

export async function main(args) {
  const name = args._[0]; const sd = styleDir(name);
  const ref = loadRef(args.ref || 'v1');
  const ours = path.resolve(args.ours || path.join(sd, 'demo', 'demo.mp4'));
  if (!exists(ours)) throw new Error(`No demo render at ${rel(ours)}. Run: node studio.mjs render ${name}`);
  const info = await probe(ours); const W = info.width, H = info.height;
  const style = readJSON(path.join(sd, 'style.json'), {});
  const safe = scaledSafeArea({ width: W, height: H }, style.safeArea);
  const out = ensureDir(path.join(WORK, 'proof', name));
  const tmp = ensureDir(path.join(out, '.labels'));
  if (args.strip) {
    const f = path.resolve(args.out || path.join(out, `strip-${ref.meta.id}-${Number(args['ref-from']).toFixed(2)}.jpg`));
    await strip(ref, ours, { refFrom: Number(args['ref-from'] ?? 0), oursFrom: Number(args['ours-from'] ?? 0), dur: Number(args.dur ?? 1), fps: Number(args.fps ?? 12), out: f });
    log(`motion strip (12 fps, theirs top / ours bottom) -> ${rel(f)}`); return f;
  }
  if (args.sheet) { const f = await sheet(name, ref, ours, parsePairs(args), out, args.out); log(`side-by-side sheet -> ${rel(f)}`); return f; }
  const results = [];
  for (const [tr, to] of parsePairs(args)) {
    const base = path.join(out, `overlay-${ref.meta.id}-${tr.toFixed(2)}_ours-${to.toFixed(2)}`);
    const lt = await labelPng(`THEIRS ${ref.meta.id} ${mmss(tr, 2)}`, path.join(tmp, 'lt.png'), { scale: 3, color: [255, 230, 0] });
    const lo = await labelPng(`50/50 OVERLAY`, path.join(tmp, 'lo.png'), { scale: 3, color: [0, 229, 255] });
    const lu = await labelPng(`OURS ${mmss(to, 2)}`, path.join(tmp, 'lu.png'), { scale: 3, color: [124, 255, 107] });
    const hw = Math.round(W / 4) * 2, hh = Math.round(H / 4) * 2;
    const guide = args.guides ? `,drawbox=x=${safe.x}:y=${safe.y}:w=${safe.w}:h=${safe.h}:color=cyan@0.9:t=3` : '';
    const fc = [
      `[0:v]setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,format=gbrp,split=3[t0][t1][t2]`,
      `[1:v]setpts=PTS-STARTPTS,scale=${W}:${H},setsar=1,format=gbrp,split=3[o0][o1][o2]`,
      `[t0][o0]blend=all_mode=average,split=2[onA][onB]`,
      `[onA]format=rgb24${guide}[onion]`,
      `[t1][o1]blend=all_mode=difference,format=rgb24[diff]`,
      `[t2]scale=${hw}:${hh},format=rgb24[ts]`, `[onB]scale=${hw}:${hh},format=rgb24[ons]`, `[o2]scale=${hw}:${hh},format=rgb24[os]`,
      `[ts][2:v]overlay=8:8[ts2]`, `[ons][3:v]overlay=8:8[ons2]`, `[os][4:v]overlay=8:8[os2]`,
      `[ts2][ons2][os2]hstack=inputs=3[strip]`,
    ].join(';');
    await ffmpeg(['-y', '-ss', String(tr), '-i', ref.video, '-ss', String(to), '-i', ours, '-i', lt, '-i', lo, '-i', lu,
      '-filter_complex', fc,
      '-map', '[onion]', '-frames:v', '1', `${base}-onion.png`,
      '-map', '[diff]', '-frames:v', '1', `${base}-diff.png`,
      '-map', '[strip]', '-frames:v', '1', `${base}-strip.jpg`]);
    results.push({ theirs: tr, ours: to, onion: `${base}-onion.png`, diff: `${base}-diff.png`, strip: `${base}-strip.jpg` });
    log(`overlay ${ref.meta.id}@${tr}s vs ours@${to}s -> ${rel(base)}-{onion,diff,strip}`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return results;
}
