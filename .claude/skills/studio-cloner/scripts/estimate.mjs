// node studio.mjs estimate <link|file|vN> [...] [--bursts 6] [--every 1]
// Before any work: how long are the references, and how many still images will Claude read?
// Links are probed with yt-dlp without downloading. Numbers match what `measure` will produce.
import { run, probe, loadRef, listRefs, exists, round, log, num } from './lib.mjs';
import { overviewCount } from './sheets.mjs';

const TOKENS_PER_SHEET = 1600; // roughly what one ~1500 px contact sheet costs Claude to read

async function info(src) {
  if (/^v\d+$/.test(src)) { const r = loadRef(src); return { src, dur: r.meta.durationSec, w: r.meta.width, h: r.meta.height }; }
  if (/^https?:\/\//.test(src)) {
    const r = await run('yt-dlp', ['--no-playlist', '--skip-download', '--print', '%(duration)s|%(width)s|%(height)s|%(title)s', src]);
    const [d, w, h, ...t] = r.stdout.trim().split('\n').pop().split('|');
    return { src, title: t.join('|'), dur: Number(d) || 0, w: Number(w) || 1080, h: Number(h) || 1920 };
  }
  if (!exists(src)) throw new Error(`Not found: ${src}`);
  const p = await probe(src); return { src, dur: p.duration, w: p.width, h: p.height };
}

export async function main(args) {
  const items = args._.length ? args._ : listRefs();
  if (!items.length) throw new Error('Give links, files or fetched refs (v1 v2 ...).');
  const every = num(args.every, 1), bursts = num(args.bursts, 6);
  const rows = []; let sheets = 0, total = 0;
  for (const it of items) {
    const i = await info(it);
    const ov = overviewCount(i.dur, i.w, i.h, every);
    rows.push({ ...i, overview: ov, bursts }); sheets += ov + bursts; total += i.dur;
  }
  const PROOF = 10; // overlay strips, side-by-side sheets and guide stills over 2-3 fix rounds
  const tok = (sheets + PROOF) * TOKENS_PER_SHEET;
  log('\nWork estimate');
  for (const r of rows) log(`  ${r.title || r.src}: ${Math.floor(r.dur / 60)} min ${Math.round(r.dur % 60)} s  ->  ${r.overview} overview sheet(s) + up to ${r.bursts} burst sheet(s)`);
  log(`\n  Total footage: ${round(total / 60, 1)} min across ${rows.length} video(s).`);
  log(`  Claude will read about ${sheets} contact-sheet images, plus ~${PROOF} proof images in the fix rounds: ${sheets + PROOF} images (~${Math.round(tok / 1000)}k tokens), not every frame.`);
  log(`  Claude's own reading and writing (notes, style, demo script, fixes): roughly 10 minutes per run.`);
  log(`  The measuring (cuts, sound, colours) is done by scripts on your computer: about ${Math.max(1, Math.round((total / 60) * 0.5))} min.`);
  if (total > 600) log(`  Tip: that is a lot of footage. Sampling every 2 s (--every 2) halves the overview sheets.`);
  return { rows, sheets, tokens: tok, minutes: total / 60 };
}
