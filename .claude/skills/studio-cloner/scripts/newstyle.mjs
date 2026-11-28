// node studio.mjs new-style <name> [--from v1,v2] [--takes "v1:colors,caption;v2:pace,sound"] [--force]
// Creates styles/<name>/ and pre-fills every number the scripts already measured, taking each
// section from the video the user chose. Claude then fills what needs eyes (fonts, caption look,
// layout zones, moves) from the sheets, and replaces every "TODO" before the card is built.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, STYLES, ensureDir, exists, readJSON, writeJSON, loadRef, listRefs, normId, round, median, rel, log } from './lib.mjs';
import { scaledSafeArea, defaultZones } from './plan.mjs';

export const SECTIONS = ['colors', 'fonts', 'caption', 'layout', 'pace', 'motion', 'graphics', 'moves', 'sound', 'voice'];
const vnum = (id) => String(id).replace(/^v/, '');
const whole = (id, d) => `video#${vnum(id)} @ 00:00.0-${String(Math.floor(d / 60)).padStart(2, '0')}:${(d % 60).toFixed(1).padStart(4, '0')} (measured)`;

export function parseTakes(str, ids) {
  const owner = Object.fromEntries(SECTIONS.map((s) => [s, [...ids]]));
  if (!str) return owner;
  const explicit = {};
  for (const part of String(str).split(';').map((x) => x.trim()).filter(Boolean)) {
    const [id, list] = part.split(':'); const v = normId(id.trim());
    for (const s of (list || 'all').split(',').map((x) => x.trim())) {
      const keys = s === 'all' ? SECTIONS : [s === 'colours' ? 'colors' : s === 'captions' ? 'caption' : s];
      for (const k of keys) { if (!SECTIONS.includes(k)) throw new Error(`Unknown section "${s}". Use: ${SECTIONS.join(', ')}`); (explicit[k] ||= []).push(v); }
    }
  }
  // sections nobody claimed are shared by all chosen videos
  for (const k of SECTIONS) owner[k] = explicit[k] || ids;
  return owner;
}

function canvasFor(meta) {
  const r = meta.width / meta.height;
  if (r < 0.8) return { width: 1080, height: 1920, fps: 30 };
  if (r > 1.25) return { width: 1920, height: 1080, fps: 30 };
  return { width: 1080, height: 1080, fps: 30 };
}

export function prefill(name, ids, takes) {
  const refs = Object.fromEntries(ids.map((id) => { const r = loadRef(id); return [r.meta.id, { ...r, m: readJSON(path.join(r.dir, 'measure.json'), null), words: readJSON(path.join(r.dir, 'words.json'), null), audio: readJSON(path.join(r.dir, 'audio.json'), null) }]; }));
  for (const [id, r] of Object.entries(refs)) {
    if (!r.m) throw new Error(`${id} has not been measured yet. Run: node studio.mjs measure ${id}`);
    const c = readJSON(path.join(r.dir, 'cuts.json'), null);
    if (c) r.m.pace = { ...r.m.pace, threshold: c.threshold, shotChanges: c.cutList.length, hardCuts: c.hardCuts, transitions: c.transitions, transitionFrames: c.transitionFrames, cutsPerMin: c.cutsPerMin, medianShotFrames: c.shotFrames.median, shotFrames: c.shotFrames, distribution: c.distribution, beats: { perMin: c.beats.perMin, medianSec: c.beats.medianSec } };
  }
  const own = parseTakes(takes, Object.keys(refs));
  const first = refs[own.layout[0]] || Object.values(refs)[0];
  const canvas = canvasFor(first.meta);
  const style = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'style.example.json'), 'utf8'));
  delete style.example;
  Object.assign(style, { name, displayName: 'TODO: a short evocative name', summary: 'TODO: one sentence a stranger could picture.' });
  style.sources = Object.values(refs).map((r) => ({ id: r.meta.id, url: r.meta.webpageUrl || r.meta.source, title: r.meta.title || r.meta.id, takes: SECTIONS.filter((s) => own[s].includes(r.meta.id)) }));
  style.canvas = canvas; style.safeArea = scaledSafeArea(canvas);

  // colours: palette clusters from the "colors" video(s)
  const pr = own.colors.map((id) => refs[id]);
  const clusters = pr.flatMap((r) => r.m.colors.clusters.map((c) => ({ ...c, id: r.meta.id })));
  clusters.sort((a, b) => b.share - a.share);
  const accents = pr.flatMap((r) => r.m.colors.accents);
  const bg = clusters[0]; const dark = [...clusters].filter((c) => c.share > 0.02).sort((a, b) => a.luminance - b.luminance)[0];
  const light = [...clusters].filter((c) => c.share > 0.02 && c.hex !== bg.hex && Math.abs(c.luminance - bg.luminance) > 0.04).sort((a, b) => b.luminance - a.luminance)[0];
  const grey = clusters.find((c) => c.saturation < 0.15 && c.luminance > 0.3 && c.luminance < 0.75);
  const onDark = bg.luminance < 0.4;
  // Whole-frame colours are the FOOTAGE (wall, shirt, desk), not the brand. They only tint the stand-in.
  style.footage = { palette: clusters.slice(0, 6).map((c) => c.hex), from: pr.map((r) => whole(r.meta.id, r.m.durationSec).replace('(measured)', '(pixel k-means, palette.mjs)')) };
  // Brand colours come from text and graphic pixels: use region palettes if Claude already sampled them.
  const regional = pr.flatMap((r) => readJSON(path.join(r.dir, 'palette-regions.json'), []).flatMap((x) => x.clusters || []));
  const regAccents = regional.filter((c) => c.saturation > 0.45 && c.share > 0.03).sort((a, b) => b.saturation - a.saturation);
  const sampleHow = 'TODO: sample from caption / title pixels: node studio.mjs pick vN <time> x,y (or palette vN --region x,y,w,h)';
  style.colors = {
    background: dark?.hex || '#111111', surface: '#FFFFFF',
    // never pre-filled from pixels: Claude samples them on caption / title pixels (candidates listed below)
    text: sampleHow, accent: sampleHow, accent2: '#FFFFFF', muted: grey?.hex || '#8A8F98', onAccent: '#FFFFFF',
    candidates: regional.length ? [...new Set([...regAccents, ...regional].map((c) => c.hex))].slice(0, 6) : [],
    note: 'text / accent / highlight are sampled from caption and graphic pixels, never from the whole frame (that is footage: see footage.palette).',
    from: [],
  };
  void bg; void light; void onDark; void accents;
  style.palette = clusters.slice(0, 8).map((c) => ({ hex: c.hex, share: round(c.share / pr.length, 3), role: 'TODO', from: whole(c.id, refs[c.id].m.durationSec) }));

  // pace: duration-weighted mean of the chosen video(s)
  const pp = own.pace.map((id) => refs[id]); const dur = pp.reduce((s, r) => s + r.m.durationSec, 0);
  const wmean = (f) => round(pp.reduce((s, r) => s + f(r) * r.m.durationSec, 0) / dur, 1);
  const tr = pp.reduce((s, r) => s + r.m.pace.transitions, 0), hc = pp.reduce((s, r) => s + r.m.pace.hardCuts, 0);
  style.pace = {
    cutsPerMin: wmean((r) => r.m.pace.cutsPerMin), medianShotFrames: Math.round(median(pp.map((r) => r.m.pace.medianShotFrames))),
    shotFrames: { p10: Math.round(median(pp.map((r) => r.m.pace.shotFrames.p10))), p90: Math.round(median(pp.map((r) => r.m.pace.shotFrames.p90))) },
    distribution: Object.fromEntries(Object.keys(pp[0].m.pace.distribution).map((k) => [k, pp.reduce((n, r) => n + (r.m.pace.distribution[k] || 0), 0)])), beatsPerMin: wmean((r) => r.m.pace.beats.perMin),
    punchIns: [1.0, 1.12],
    transition: tr > hc ? { type: 'TODO: dissolve | slide | flash (read the bursts)', frames: Math.round(median(pp.map((r) => r.m.pace.transitionFrames || 6))) } : { type: 'cut', frames: 0 },
    from: pp.map((r) => whole(r.meta.id, r.m.durationSec)),
  };

  // sound: cue types from confident hits of the "sound" video(s)
  const sp = own.sound.map((id) => refs[id]).filter((r) => r.audio && r.audio.hits);
  const cues = [];
  const merge = (c) => {
    // several videos for "sound": one cue per type, levels/offsets/rates averaged, citations kept
    const o = cues.find((x) => x.type === c.type);
    if (!o) { cues.push({ ...c, _n: 1 }); return; }
    const n = o._n; o.levelVsVoiceDb = round((o.levelVsVoiceDb * n + c.levelVsVoiceDb) / (n + 1), 1); o.offsetFrames = Math.round((o.offsetFrames * n + c.offsetFrames) / (n + 1));
    o.every = round((o.every * n + c.every) / (n + 1), 2); o.nearTriggerShare = round((o.nearTriggerShare * n + c.nearTriggerShare) / (n + 1), 2); if (c.on === 'cut') o.on = 'cut'; o.from.push(...c.from); o.note += ' | ' + c.note; o._n = n + 1;
  };
  for (const r of sp) for (const [type, s] of Object.entries(r.audio.summary || {})) {
    if (s.count < 2) continue;
    const onCut = s.shareNearVisualChange >= 0.5;
    const pace = r.m.pace.beats.perMin || r.m.pace.cutsPerMin || 1;
    const example = r.audio.hits.find((h) => h.type === type && h.conf >= 0.65);
    merge({ type, on: onCut ? 'cut' : 'beat', nearTriggerShare: s.shareNearVisualChange, offsetFrames: onCut ? Math.max(-10, Math.min(10, s.medianOffsetToVisualChangeFrames || 0)) : 0,
      levelVsVoiceDb: s.medianLevelVsVoiceDb, every: round(Math.min(1, s.perMin / pace), 2),
      from: [example ? example.cite : whole(r.meta.id, r.m.durationSec)], note: `${s.count} found, ${s.perMin}/min, ${Math.round(s.shareNearVisualChange * 100)}% near a visual change. Check by ear in the compare video.` });
  }
  for (const c of cues) delete c._n;
  const a0 = sp[0]?.audio;
  style.sound = { method: sp.some((r) => /^stems/i.test(r.audio.method)) ? 'stems' : 'full-mix', voiceRefDb: -20, lufs: a0?.integratedLufs ?? -14, cues,
    bed: { present: !!a0?.bed?.likely, levelVsVoiceDb: a0?.bed?.levelVsVoiceDb ?? -20, from: sp.map((r) => whole(r.meta.id, r.m.durationSec).replace('(measured)', '(audio.mjs)')) },
    from: sp.map((r) => whole(r.meta.id, r.m.durationSec).replace('(measured)', `(audio.mjs, ${r.audio.method})`)) };

  const vws = own.voice.map((id) => refs[id]).filter((r) => r.words);
  style.voice = { wordsPerSec: vws.length ? round(vws.reduce((s0, r) => s0 + r.words.wordsPerSec, 0) / vws.length, 2) : 2.7, perVideo: Object.fromEntries(vws.map((r) => [r.meta.id, r.words.wordsPerSec])),
    from: vws.length ? vws.map((r) => whole(r.meta.id, r.m.durationSec).replace('(measured)', `(words.mjs, ${r.words.source})`)) : ['TODO: default 2.7 w/s (no word timings): count words on the sheets and cite them'] };

  // sections that need eyes: keep the example values but mark them TODO with the owner video(s)
  for (const k of ['fonts', 'caption', 'layout', 'motion', 'graphics', 'moves']) {
    const who = own[k].map((id) => `video#${vnum(id)}`).join(' + ');
    if (k === 'fonts') for (const f of Object.values(style.fonts)) { delete f.observed; f.traits = `TODO from ${who}: weight, width, case only (never copy on-screen words)`; f.from = []; }
    else if (k === 'moves') style.moves = [{ name: `TODO from ${who}`, what: 'TODO', timeline: [], kit: 'TODO', from: [] }];
    else { style[k].from = []; style[k].todo = `Fill from ${who}: read the sheets, then measure with motion/changes/pick.${k === 'layout' ? ' Set zones.face to the head box you see on the sheets (px at the canvas); keep captions and graphics off it unless the reference covers the face (then set layout.allowOverFace: true).' : ''}`; }
  }
  // zones built around the head (layout.zones.face), so nothing covers the face unless the reference does
  style.layout.zones = defaultZones({ layout: {} }, canvas, style.safeArea);
  style.layout.eyeLineY = Math.round(style.layout.zones.face.y + style.layout.zones.face.h * 0.45);
  style.caption.centerY = Math.round(style.layout.zones.caption.y + style.layout.zones.caption.h / 2);
  if (canvas.width !== 1080 || canvas.height !== 1920) {
    const s = style.safeArea; const kx = canvas.width / 1080, ky = canvas.height / 1920;
    style.caption.maxWidth = s.w; style.caption.fontSize = Math.round(style.caption.fontSize * Math.min(kx, ky * 1.4));
    style.graphics.titleSize = Math.round(style.graphics.titleSize * Math.min(1, kx, ky * 1.4));
  }
  // caption timing: keep the measured lead from `changes` (never a house rule)
  const leads = own.caption.map((id) => refs[id]).flatMap((r) => fs.readdirSync(r.dir).filter((f) => f.startsWith('changes-')).map((f) => readJSON(path.join(r.dir, f), {})).filter((x) => x.medianLeadFrames != null).map((x) => ({ id: r.meta.id, lead: x.medianLeadFrames, n: x.count })));
  if (leads.length) { style.caption.leadFrames = Math.round(median(leads.map((l) => l.lead))); style.caption.leadMeasured = { medianFrames: style.caption.leadFrames, perVideo: Object.fromEntries(leads.map((l) => [l.id, l.lead])), uncertaintyFrames: 3, method: 'changes.mjs vs word timings' }; }
  style.rules = ['A style is a handwriting, not a template: keep the tokens, invent new graphics for every video.', 'TODO: 2-4 rules you saw in every reference (cite them).'];
  return style;
}

export async function main(args) {
  const name = args._[0];
  if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error('Give a name in lowercase-with-dashes: node studio.mjs new-style warm-paper');
  const dir = path.join(STYLES, name);
  if (exists(path.join(dir, 'style.json')) && !args.force) throw new Error(`${rel(dir)} already exists. Pick another name, or --force to rebuild style.json (notes and demo are kept).`);
  const ids = (args.from ? String(args.from).split(',') : listRefs()).map(normId);
  if (!ids.length) throw new Error('No references. Run fetch + measure first.');
  const style = prefill(name, ids, args.takes);
  ensureDir(path.join(dir, 'notes')); ensureDir(path.join(dir, 'demo', 'input'));
  writeJSON(path.join(dir, 'style.json'), style);
  const demo = path.join(dir, 'demo', 'demo.json');
  if (!exists(demo)) { const ex = readJSON(path.join(ROOT, 'examples', 'demo.example.json')); ex.about = 'TODO: write ORIGINAL lines for this style (never the creator\'s words). ' + ex.about; writeJSON(demo, ex); }
  fs.writeFileSync(path.join(dir, 'demo', 'input', 'README.txt'), 'Optional: drop ONE video of yourself here (mp4/mov). The demo uses it as the face layer instead of the placeholder.\nIt is not cut or captioned; it simply plays under the style. Your own words stay yours.\n');
  const types = [...new Set((style.sound.cues || []).map((c) => c.type))]; // only sounds the references really use
  for (const t of [...types, 'music']) {
    const d = ensureDir(path.join(dir, 'sfx', t));
    fs.writeFileSync(path.join(d, 'README.txt'), t === 'music'
      ? 'Optional: one music bed file. It loops under the demo at the measured level vs the voice.\n'
      : `Drop one or more "${t}" sound files here (wav/mp3). The demo plays them at the measured times and levels; several files rotate.\nFree sources: see README.md, "Sound effects".\n`);
  }
  log(`Created ${rel(dir)} from ${ids.join(', ')}.`);
  log('Sections and their video(s): ' + SECTIONS.map((k) => `${k}=${style.sources.filter((s) => s.takes.includes(k)).map((s) => s.id).join('+')}`).join('  '));
  log('Pre-filled from measurements: colours, palette, pace, sound cues, voice speed. Marked TODO: fonts, caption, layout, motion, graphics, moves.');
  return style;
}
