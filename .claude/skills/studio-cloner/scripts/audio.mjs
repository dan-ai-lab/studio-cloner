// node studio.mjs audio <v1> [--stems <folder with vocals.wav + no_vocals.wav>] [--sensitivity 1]
// Sound map of a reference: loudness, voice level, left/right balance, a probable music bed,
// and every hit / whoosh / pop with its level vs the voice and its offset to the nearest cut.
// Without Demucs stems, hits are found on the full mix, so some speech plosives slip in:
// each hit gets a confidence and a "near cut" / "free" tag so Claude can check the doubtful ones.
import path from 'node:path';
import fs from 'node:fs';
import { run, loadRef, readJSON, writeJSON, median, percentile, round, mmss, cite, FPS, num, log, exists } from './lib.mjs';
import { decodeMono, envelope, voiceLevel, features, SR } from './sound.mjs';

export const CONFIDENT = 0.65;

async function lufs(file) {
  try {
    const r = await run('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-vn', '-af', 'ebur128=framelog=quiet', '-f', 'null', '-']);
    const m = r.stderr.match(/I:\s+(-?[\d.]+) LUFS/g); return m ? Number(m[m.length - 1].match(/-?[\d.]+/)[0]) : null;
  } catch { return null; }
}

function classify(feat, i, peakRms, voiceHi, vc) {
  // rise time: how long the energy climbs before the peak; decay: how long until -10 dB
  let a = i; while (a > 0 && feat[a - 1].rms < feat[a].rms - 0.3 && i - a < 80) a--;
  let b = i; while (b < feat.length - 1 && feat[b + 1].rms > peakRms - 10 && b - i < 150) b++;
  const rise = (i - a) * 10, decay = (b - i) * 10; // ms
  const c = feat[i].centroid, hi = feat[i].hi;
  let type = 'hit';
  if (rise >= 400) type = 'riser';
  else if (rise >= 120 && c > 1800) type = 'whoosh';
  else if (decay <= 90 && c > 2500) type = 'click';
  else if (decay <= 160 && c > 1500) type = 'pop';
  else if (c < 900) type = 'boom';
  // confidence: effects look different from the voice (brighter, sharper or much louder)
  let conf = 0.35;
  // looks like a syllable? (centroid inside the voice's own middle range, not brighter than the voice)
  const speechLike = c >= vc.p20 && c <= vc.p80 && hi <= voiceHi * 1.3 && rise < 120;
  if (speechLike) { type = 'speech?'; conf = 0.15; }
  if (!speechLike && hi > voiceHi * 1.6) conf += 0.25;
  if (type === 'whoosh' || type === 'riser') conf += 0.15;
  if (type === 'boom' || type === 'click') conf += 0.1;
  if (!speechLike && (c < vc.p20 * 0.8 || c > vc.p80 * 1.4)) conf += 0.1;
  return { type, riseMs: rise, decayMs: decay, centroidHz: Math.round(c), conf: Math.min(0.95, conf), start: a, end: b };
}

export async function analyse(id, { stems, sensitivity = 1 } = {}) {
  const r = loadRef(id);
  if (!r.meta.hasAudio) return { ref: r.meta.id, hasAudio: false };
  const mixFile = r.video;
  const fxFile = stems && exists(path.join(stems, 'no_vocals.wav')) ? path.join(stems, 'no_vocals.wav') : mixFile;
  const voiceFile = stems && exists(path.join(stems, 'vocals.wav')) ? path.join(stems, 'vocals.wav') : mixFile;
  const mix = await decodeMono(voiceFile);
  const env = envelope(mix);
  const voice = voiceLevel(env);
  let balance = null;
  if (r.meta.channels >= 2) {
    const L = voiceLevel(envelope(await decodeMono(mixFile, { channel: 'left' })));
    const R = voiceLevel(envelope(await decodeMono(mixFile, { channel: 'right' })));
    balance = { leftDb: round(L, 1), rightDb: round(R, 1), note: Math.abs(L - R) > 6 ? 'one channel is much quieter: voice may be on one side only' : 'balanced' };
  }
  const fx = fxFile === voiceFile ? mix : await decodeMono(fxFile);
  const feat = features(fx);
  const voiced = feat.filter((f) => f.rms > voice - 6);
  const voiceHi = median(voiced.map((f) => f.hi)) || 0.05;
  const vc = { p20: percentile(voiced.map((f) => f.centroid), 20) || 500, p80: percentile(voiced.map((f) => f.centroid), 80) || 2500 };

  // onset strength = spectral flux, peaks above a running median * k
  const flux = feat.map((f) => f.flux); const hits = [];
  const k = 2.6 / sensitivity;
  for (let i = 5; i < feat.length - 5; i++) {
    const lo = Math.max(0, i - 50), hi = Math.min(feat.length, i + 50);
    const loc = median(flux.slice(lo, hi)); const spread = percentile(flux.slice(lo, hi), 90) - loc;
    if (flux[i] < loc + k * Math.max(spread, 1e-6) * 0.6 || flux[i] < Math.max(...flux.slice(i - 5, i + 6))) continue;
    // must also be a real level jump (>= 6 dB over the previous 100 ms)
    let peak = i; for (let j = i; j < Math.min(feat.length, i + 8); j++) if (feat[j].rms > feat[peak].rms) peak = j;
    const before = Math.min(...feat.slice(Math.max(0, i - 10), i).map((f) => f.rms));
    if (feat[peak].rms - before < 6 / sensitivity) continue;
    const cls = classify(feat, peak, feat[peak].rms, voiceHi, vc);
    const t = feat[cls.start].t; // the sound "lands" where its energy starts rising
    if (hits.length && t - hits[hits.length - 1].t < 0.12) continue;
    hits.push({ t, peakT: feat[peak].t, levelVsVoiceDb: round(feat[peak].rms - voice, 1), ...cls });
  }

  // align with shot changes from cuts.json (and beats when an explainer has no hard cuts)
  const cuts = readJSON(path.join(r.dir, 'cuts.json'), null);
  const marks = cuts ? [...cuts.cutList.map((c) => c.frame), ...(cuts.visualEvents || []).map((e) => e.startFrame ?? e.frame)] : [];
  const near = 6; // frames
  for (const h of hits) {
    const f = Math.round(h.t * FPS); let best = null;
    for (const m of marks) if (best === null || Math.abs(m - f) < Math.abs(best - f)) best = m;
    h.frame = f; h.nearestEventOffsetFrames = best === null ? null : f - best;
    h.tag = best !== null && Math.abs(f - best) <= near ? `near visual change (${f - best >= 0 ? '+' : ''}${f - best} f)` : 'free';
    if (h.tag !== 'free' && h.type !== 'speech?') h.conf = Math.min(0.95, h.conf + 0.2);
    h.at = mmss(h.t, 2); h.cite = cite(r.meta.id, h.t);
    for (const k2 of ['start', 'end']) delete h[k2];
    h.conf = round(h.conf, 2); h.t = round(h.t, 3); h.peakT = round(h.peakT, 3);
  }

  // music bed: energy that stays up in the gaps between words
  const gaps = env.filter((v) => v < voice - 15);
  const bedDb = gaps.length > env.length * 0.05 ? median(gaps) : null;
  const floor = percentile(env, 5);
  const bed = bedDb !== null && bedDb > -55 && bedDb - floor < 20 && bedDb > floor + 3
    ? { likely: true, levelVsVoiceDb: round(bedDb - voice, 1), note: 'steady level under the pauses; confirm by ear in the compare video' }
    : { likely: bedDb !== null && bedDb > -50, levelVsVoiceDb: bedDb !== null ? round(bedDb - voice, 1) : null, note: 'uncertain: check by ear' };

  const byType = {};
  for (const h of hits.filter((x) => x.conf >= CONFIDENT)) {
    const s = (byType[h.type] ||= { count: 0, offsets: [], levels: [], near: 0 });
    s.count++; s.levels.push(h.levelVsVoiceDb); if (h.nearestEventOffsetFrames !== null) s.offsets.push(h.nearestEventOffsetFrames); if (h.tag !== 'free') s.near++;
  }
  const mins = r.meta.durationSec / 60;
  const summary = Object.fromEntries(Object.entries(byType).map(([t, s]) => [t, {
    count: s.count, perMin: round(s.count / mins, 1), medianLevelVsVoiceDb: round(median(s.levels), 1),
    medianOffsetToVisualChangeFrames: s.offsets.length ? median(s.offsets) : null, shareNearVisualChange: round(s.near / s.count, 2),
  }]));
  return {
    ref: r.meta.id, method: stems ? 'stems (Demucs)' : 'full mix (no stems): expect a few speech plosives among low-confidence hits',
    integratedLufs: await lufs(mixFile), voiceLevelDb: round(voice, 1), balance, bed,
    voiceCentroidHz: { p20: Math.round(vc.p20), p80: Math.round(vc.p80) }, summary, hits, note: 'levelVsVoiceDb = loudest 50 ms of the hit minus the median speaking level. Offsets in frames at 30 fps (negative = sound before the visual change).',
  };
}

export async function main(args) {
  const id = args._[0]; if (!id) throw new Error('Usage: node studio.mjs audio v1 [--stems folder]');
  const res = await analyse(id, { stems: args.stems, sensitivity: num(args.sensitivity, 1) });
  const r = loadRef(id); writeJSON(path.join(r.dir, 'audio.json'), res);
  if (!res.hasAudio && res.hasAudio !== undefined) { log(`${r.meta.id}: no audio track.`); return res; }
  log(`${r.meta.id}: ${res.integratedLufs ?? '?'} LUFS, voice ${res.voiceLevelDb} dBFS, bed ${res.bed.likely ? `likely at ${res.bed.levelVsVoiceDb} dB vs voice` : 'not clear'}${res.balance ? `, L/R ${res.balance.leftDb}/${res.balance.rightDb}` : ''}`);
  log(`  ${res.hits.length} hits found, ${res.hits.filter((h) => h.conf >= CONFIDENT).length} confident (>= ${CONFIDENT}). By type: ` + Object.entries(res.summary).map(([t, s]) => `${t} x${s.count} (${s.medianLevelVsVoiceDb} dB vs voice, ${s.medianOffsetToVisualChangeFrames ?? '?'} f from change)`).join('; '));
  return res;
}
