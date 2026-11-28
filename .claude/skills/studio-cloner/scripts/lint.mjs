// node studio.mjs lint <style>
// Checks a style before the card and the demo: phone safe area, spacing between elements,
// colours, timings, sound cue names, citations for every section, and the demo script.
import path from 'node:path';
import { styleDir, readJSON, exists, log } from './lib.mjs';
import { scaledSafeArea, faceBox } from './plan.mjs';

const HEX = /^#[0-9a-fA-F]{6}$/;
const CITE = /video#(\d+) @ \d{2}:\d{2}/; // video#N @ mm:ss (ranges and notes may follow)
const ONS = ['start', 'cut', 'beat', 'graphic-in', 'graphic-out', 'caption', 'caption-emphasis', 'list-item'];

export function lint(style, demo) {
  const out = []; const fail = (m) => out.push(['FAIL', m]); const warn = (m) => out.push(['WARN', m]); const ok = (m) => out.push(['ok', m]);
  const canvas = { width: style.canvas?.width || 1080, height: style.canvas?.height || 1920 };
  const safe = scaledSafeArea(canvas, style.safeArea);
  const text = JSON.stringify(style);
  if (style.example) warn('This is still marked "example": true (made-up values).');
  const todos = (text.match(/TODO/g) || []).length; if (todos) fail(`${todos} TODO left in style.json. Fill them from the sheets and measurements.`); else ok('no TODO left');
  if (/example\.com/.test(text) && !style.example) warn('Sources still point to example.com.');

  // colours
  for (const [k, v] of Object.entries(style.colors || {})) if (!['from', 'note', 'roles', 'candidates'].includes(k) && !HEX.test(v)) fail(`colors.${k} = "${v}" is not a #RRGGBB hex.`);
  // safe area + zones
  const z = style.layout?.zones || {};
  const inside = (r) => r.x >= safe.x && r.y >= safe.y && r.x + r.w <= safe.x + safe.w && r.y + r.h <= safe.y + safe.h;
  for (const k of ['graphic', 'caption']) if (!z[k]) warn(`layout.zones.${k} missing (a default will be used).`);
  for (const k of Object.keys(z).filter((n) => n !== 'face')) { const r = z[k]; if (!inside(r)) fail(`zone "${k}" (x${r.x} y${r.y} w${r.w} h${r.h}) leaves the safe area x ${safe.x}-${safe.x + safe.w}, y ${safe.y}-${safe.y + safe.h}.`); else ok(`zone "${k}" inside the safe area`); }
  if (z.caption) for (const k of Object.keys(z).filter((n) => !['face', 'caption'].includes(n))) {
    const g = z[k]; const overlapX = g.x < z.caption.x + z.caption.w && g.x + g.w > z.caption.x; if (!overlapX) continue;
    const gap = z.caption.y >= g.y ? z.caption.y - (g.y + g.h) : g.y - (z.caption.y + z.caption.h);
    if (gap < safe.minGap) fail(`zone "${k}" and the caption zone are ${gap}px apart; keep >= ${safe.minGap}px (resize, never squeeze).`);
  }
  // the face: captions and graphics stay off it unless the reference does it (layout.allowOverFace)
  const fb = faceBox(style, canvas);
  const hits = (r) => r && r.x < fb.x + fb.w && r.x + r.w > fb.x && r.y < fb.y + fb.h && r.y + r.h > fb.y;
  if (!style.layout?.allowOverFace) for (const k of Object.keys(z).filter((n) => n !== 'face' && !(style.layout?.overFaceZones || []).includes(n) && n !== 'image')) if (hits(z[k])) fail(`zone "${k}" covers the face box (x${fb.x} y${fb.y} w${fb.w} h${fb.h}). Move it, or set layout.allowOverFace: true if the reference does this.`);
  const c = style.caption || {};
  if (c.centerY && !style.layout?.allowOverFace) { const half = (c.fontSize || 60) * (c.lineHeight || 1.1); if (c.centerY + half > fb.y && c.centerY - half < fb.y + fb.h) fail(`caption line (centre y ${c.centerY}) crosses the face box (y ${fb.y}-${fb.y + fb.h}).`); }
  if (c.centerY) {
    const half = ((c.fontSize || 60) * (c.lineHeight || 1.1) * 2) / 2 + (c.box?.padY || 0);
    if (c.centerY - half < safe.y || c.centerY + half > safe.y + safe.h) fail(`caption block (centre y ${c.centerY}, two lines) would leave the safe area.`); else ok('caption line inside the safe area (two lines)');
  }
  if ((c.maxWidth || 0) > safe.w) fail(`caption.maxWidth ${c.maxWidth} is wider than the safe area (${safe.w}).`);
  if (c.align === 'left' && c.left !== undefined && (c.left < safe.x || c.left + (c.maxWidth || 0) > safe.x + safe.w)) fail(`left-aligned caption (x ${c.left}, width ${c.maxWidth}) leaves the safe area.`);
  if (c.leadFrames < 0 && !c.leadMeasured) warn(`caption.leadFrames ${c.leadFrames} is negative (after the word): keep it only if measured; add caption.leadMeasured.`);
  if (c.leadFrames !== undefined && (c.leadFrames < -12 || c.leadFrames > 8)) warn(`caption.leadFrames ${c.leadFrames}: unusual (negative = after the word). Check it with node studio.mjs changes.`);
  // motion
  for (const k of ['enter', 'exit']) { const a = style.motion?.[k]; if (!a) continue; if (!Number.isInteger(a.frames) || a.frames < 0 || a.frames > 45) fail(`motion.${k}.frames should be a whole number of frames (0-45), got ${a.frames}.`); if (Array.isArray(a.easing) && a.easing.length !== 4) fail(`motion.${k}.easing needs 4 numbers (cubic-bezier).`); }
  // sound
  for (const q of style.sound?.cues || []) {
    if (!/^[a-z0-9-]+$/.test(q.type)) fail(`sound cue type "${q.type}" must be lowercase-with-dashes (it is a folder name).`);
    if (!ONS.includes(q.on)) fail(`sound cue "${q.type}" on "${q.on}": use one of ${ONS.join(', ')}.`);
    if (typeof q.levelVsVoiceDb !== 'number' || q.levelVsVoiceDb < -40 || q.levelVsVoiceDb > 12) warn(`sound cue "${q.type}" level ${q.levelVsVoiceDb} dB vs voice looks odd.`);
  }
  // citations
  const srcById = Object.fromEntries((style.sources || []).map((s) => [String(s.id).replace(/^v/, ''), s]));
  const sectionOf = (k) => k.startsWith('fonts') ? 'fonts' : k.startsWith('moves') ? 'moves' : k.startsWith('sound') ? 'sound' : k;
  const sections = { ...Object.fromEntries((style.sound?.cues || []).map((q, i) => [`sound.cues[${i}] ${q.type}`, q.from])), colors: style.colors?.from, caption: c.from, layout: style.layout?.from, pace: style.pace?.from, motion: style.motion?.from, graphics: style.graphics?.from, sound: style.sound?.from,
    ...Object.fromEntries(Object.entries(style.fonts || {}).map(([k, f]) => [`fonts.${k}`, f.from])), ...Object.fromEntries((style.moves || []).map((m, i) => [`moves[${i}] ${m.name}`, m.from])) };
  for (const [k, v] of Object.entries(sections)) {
    const list = Array.isArray(v) ? v : v ? [v] : [];
    if (!list.length) { fail(`${k} has no citation ("from": ["video#N @ mm:ss"]).`); continue; }
    for (const s of list) {
      const m = String(s).match(CITE);
      if (!m) { fail(`${k}: "${s}" is not a citation like video#1 @ 00:12.4 (or a range 00:00.0-01:12.3)`); continue; }
      const src = srcById[m[1]];
      if (!src) fail(`${k}: ${s} points to video#${m[1]}, which is not in sources.`);
      else if (src.takes?.length && !src.takes.includes(sectionOf(k))) fail(`${k}: ${s} cites video#${m[1]}, but that video was chosen only for ${src.takes.join(', ')}.`);
    }
  }
  if ((style.moves || []).length > 5) warn('More than 5 signature moves: keep the ones that define the look.');
  for (const m of style.moves || []) if (!m.timeline?.length) warn(`move "${m.name}" has no frame-by-frame timeline.`);
  // demo
  if (demo) {
    const words = (demo.beats || []).reduce((n, b) => n + String(b.say || '').split(/\s+/).filter(Boolean).length, 0);
    const d = demo.durationSec || words / (style.voice?.wordsPerSec || 2.7);
    if (d < 18 || d > 32) warn(`demo lasts ~${Math.round(d)} s; aim for 20-30 s.`); else ok(`demo ~${Math.round(d)} s, ${words} words`);
    if (/TODO/.test(JSON.stringify(demo))) fail('demo.json still has TODO: write original lines.');
  }
  return out;
}

export async function main(args) {
  const name = args._[0]; const d = styleDir(name);
  const style = readJSON(path.join(d, 'style.json'));
  const demoFile = path.join(d, 'demo', 'demo.json');
  const res = lint(style, exists(demoFile) ? readJSON(demoFile) : null);
  for (const [lvl, m] of res) log(`${lvl.padEnd(4)} ${m}`);
  const fails = res.filter((r) => r[0] === 'FAIL').length, warns = res.filter((r) => r[0] === 'WARN').length;
  log(`\n${name}: ${fails} to fix, ${warns} warning(s).`);
  if (fails && args.strict) process.exitCode = 1;
  return res;
}
