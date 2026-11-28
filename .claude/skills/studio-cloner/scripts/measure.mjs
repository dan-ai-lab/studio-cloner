// node studio.mjs measure <v1> [v2 ...] [--bursts 6] [--every 1] [--stems folder] [--threshold auto|2.2]
// Runs every measuring script on each reference, then picks the key moments worth a dense look
// (sound hits, graphic entrances, transitions, the hook) and makes 12 fps burst sheets only there.
// Writes work/refs/vN/measure.json — the numbers Claude turns into style.json.
import fs from 'node:fs';
import path from 'node:path';
import { loadRef, listRefs, writeJSON, round, mmss, num, log } from './lib.mjs';
import { main as cutsMain } from './cuts.mjs';
import { analyse, CONFIDENT } from './audio.mjs';
import { palette } from './palette.mjs';
import { overview, burst, BURST_SEC } from './sheets.mjs';

export function pickMoments({ cuts, audio, duration }, max = 6) {
  const cand = [{ t: 0.75, why: 'hook (first second)', score: 5 }];
  for (const c of cuts.cutList || []) cand.push({ t: c.t, why: `${c.type} ${c.at}`, score: c.type === 'transition' ? 4 : 2 });
  for (const e of cuts.visualEvents || []) cand.push({ t: (e.startFrame ?? e.frame) / 30 + 0.3, why: `graphic/visual change ${e.at} (area ${Math.round(e.area * 100)}%)`, score: 3 + e.area * 4 });
  for (const h of audio?.hits || []) if (h.conf >= CONFIDENT) cand.push({ t: h.t + 0.1, why: `${h.type} sound ${h.at}`, score: 2 + h.conf * 2 });
  for (const s of (cuts.softCandidates || []).slice().sort((a, b) => b.score - a.score).slice(0, 2)) cand.push({ t: s.t, why: `possible jump cut ${s.at} (confirm by eye)`, score: 2.5 });
  cand.sort((a, b) => b.score - a.score);
  const wins = [];
  for (const c of cand) {
    const a = Math.max(0, c.t - BURST_SEC / 2), b = Math.min(duration, a + BURST_SEC);
    const hit = wins.find((w) => a < w.b && b > w.a);
    if (hit) { if (Math.max(hit.b, b) - Math.min(hit.a, a) <= BURST_SEC + 0.01) { hit.a = Math.min(hit.a, a); hit.b = Math.max(hit.b, b); hit.why.push(c.why); } continue; }
    if (wins.length < max) wins.push({ a, b, why: [c.why] });
  }
  return wins.sort((x, y) => x.a - y.a).map((w) => ({ from: round(w.a, 2), to: round(w.b, 2), why: w.why }));
}

export async function measureOne(id, args) {
  const r = loadRef(id); const t0 = Date.now();
  log(`\n== ${r.meta.id}: ${r.meta.title || r.meta.source} (${r.meta.durationSec.toFixed(1)} s, ${r.meta.width}x${r.meta.height})`);
  const cuts = await cutsMain({ _: [r.meta.id], threshold: args.threshold });
  const audio = r.meta.hasAudio ? await analyse(r.meta.id, { stems: args.stems }) : null;
  if (audio) writeJSON(path.join(r.dir, 'audio.json'), audio);
  const pal = await palette(r.meta.id, {}); writeJSON(path.join(r.dir, 'palette.json'), pal);
  log(`  colours: ${pal.clusters.slice(0, 6).map((c) => `${c.hex} ${Math.round(c.share * 100)}%`).join('  ')}; accents ${pal.accents.join(' ') || 'none'}`);
  if (audio) log(`  sound: ${audio.integratedLufs} LUFS, voice ${audio.voiceLevelDb} dBFS, ${audio.hits.filter((h) => h.conf >= CONFIDENT).length} confident hits, bed ${audio.bed.likely ? 'likely' : 'unclear'}`);
  const ov = await overview(r.meta.id, { every: num(args.every, 1) });
  const moments = pickMoments({ cuts, audio, duration: r.meta.durationSec }, num(args.bursts, 6));
  const sd = path.join(r.dir, 'sheets'); for (const f of fs.readdirSync(sd)) if (f.startsWith('burst-')) fs.rmSync(path.join(sd, f)); // fresh bursts each run
  const bursts = await burst(r.meta.id, moments.map((m) => [m.from, m.to]));
  const summary = {
    ref: r.meta.id, title: r.meta.title, source: r.meta.source, durationSec: round(r.meta.durationSec, 2), size: [r.meta.width, r.meta.height],
    pace: { threshold: cuts.threshold, shotChanges: cuts.cutList.length, hardCuts: cuts.hardCuts, transitions: cuts.transitions, transitionFrames: cuts.transitionFrames, cutsPerMin: cuts.cutsPerMin, medianShotFrames: cuts.shotFrames.median, shotFrames: cuts.shotFrames, distribution: cuts.distribution, beats: { perMin: cuts.beats.perMin, medianSec: cuts.beats.medianSec } },
    visualEvents: cuts.visualEvents.length,
    colors: { clusters: pal.clusters.slice(0, 8), accents: pal.accents, meanLuminance: pal.meanLuminance },
    sound: audio ? { lufs: audio.integratedLufs, voiceLevelDb: audio.voiceLevelDb, bed: audio.bed, balance: audio.balance, byType: audio.summary } : null,
    sheets: { overview: ov.map((o) => path.relative(r.dir, o.file)), bursts: bursts.map((b) => ({ file: path.relative(r.dir, b.file), window: b.window, why: moments.find((m) => m.from === b.window[0])?.why })) },
    readOrder: 'Read overview sheets first (one frame per second), then each burst sheet (12 fps) with its "why".',
    seconds: round((Date.now() - t0) / 1000, 1),
  };
  writeJSON(path.join(r.dir, 'measure.json'), summary);
  log(`  sheets: ${ov.length} overview + ${bursts.length} burst -> ${path.relative(process.cwd(), path.join(r.dir, 'sheets'))}`);
  for (const m of moments) log(`    burst ${mmss(m.from)}-${mmss(m.to)}: ${m.why.join('; ')}`);
  return summary;
}

export async function main(args) {
  const ids = args._.length ? args._ : listRefs();
  if (!ids.length) throw new Error('No references yet. Run: node studio.mjs fetch <link or file>');
  const out = []; for (const id of ids) out.push(await measureOne(id, args));
  const images = out.reduce((n, s) => n + s.sheets.overview.length + s.sheets.bursts.length, 0);
  log(`\nDone. ${out.length} reference(s), ${images} sheet images for Claude to read.`);
  return out;
}
