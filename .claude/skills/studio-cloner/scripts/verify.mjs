// node studio.mjs verify <style>
// Re-measures OUR demo with the same scripts used on the references and compares with style.json:
// pace (cuts/min, median shot), and, when SFX files were dropped in, where each sound really lands
// and how loud it is. Also runs lint. Cheap self-proof before the overlay check.
import path from 'node:path';
import { styleDir, readJSON, exists, probe, round, median, log, FPS, rel } from './lib.mjs';
import { main as cutsMain } from './cuts.mjs';
import { decodeMono, envelope } from './sound.mjs';
import { lint } from './lint.mjs';
import { planPace } from './plan.mjs';
import { WORK } from './lib.mjs';

export async function main(args) {
  const name = args._[0]; const d = styleDir(name);
  const style = readJSON(path.join(d, 'style.json'));
  const demoFile = path.resolve(args.ours || path.join(d, 'demo', 'demo.mp4'));
  if (!exists(demoFile)) throw new Error(`No demo yet at ${rel(demoFile)}. Run: node studio.mjs render ${name}`);
  const info = await probe(demoFile); const total = Math.round(info.duration * FPS);
  const rows = [];
  const row = (what, want, got, ok) => rows.push({ what, want, got, ok });

  // pace: from the shot list the demo was rendered from (work/remotion/props.json). Cuts on the
  // stand-in are reframes of a soft image, so measuring pixels would undercount them.
  const props = readJSON(path.join(WORK, 'remotion', 'props.json'), null);
  let ps;
  if (props && props.name === style.name) { const pp = planPace(props); ps = { cutsPerMin: pp.cutsPerMin, shotFrames: { median: pp.medianShotFrames }, source: 'shot list' }; }
  else { const m = await cutsMain({ _: [], file: demoFile }); ps = { cutsPerMin: m.cutsPerMin, shotFrames: m.shotFrames, source: 'pixels' }; }
  const beatsOnly = props ? new Set(props.shots.map((x) => x.beat)).size - 1 : 0;
  const want = style.pace || {};
  if (want.cutsPerMin && props && beatsOnly / (props.durationInFrames / props.fps / 60) > want.cutsPerMin * 1.25) row('demo script: beats alone cut faster than the style (merge some beats)', want.cutsPerMin, Math.round((beatsOnly / (props.durationInFrames / props.fps / 60)) * 10) / 10, false);
  if (want.cutsPerMin) row(`cuts per minute (${ps.source})`, want.cutsPerMin, ps.cutsPerMin, Math.abs(ps.cutsPerMin - want.cutsPerMin) <= Math.max(3, want.cutsPerMin * 0.25));
  if (want.medianShotFrames) row('median shot (frames)', want.medianShotFrames, ps.shotFrames.median, Math.abs(ps.shotFrames.median - want.medianShotFrames) <= Math.max(8, want.medianShotFrames * 0.3));

  // sound: compare planned cues (with files) to what is in the render
  const cueFile = path.join(d, 'demo', 'cues.json');
  const cues = exists(cueFile) ? readJSON(cueFile).cues.filter((c) => c.volume > 0) : [];
  if (cues.length && info.hasAudio) {
    const env = envelope(await decodeMono(demoFile), { hop: 1 / FPS, win: 1 / FPS }); // one value per frame
    const offs = [], lv = [];
    for (const c of cues) {
      let best = null; for (let f = Math.max(1, c.frame - 6); f <= Math.min(env.length - 1, c.frame + 6); f++) { const jump = env[f] - env[f - 1]; if (env[f] > -60 && (best === null || jump > best.jump)) best = { f, jump }; }
      if (best) { offs.push(best.f - c.frame); lv.push(Math.max(...env.slice(best.f, best.f + 8)) - c.targetDbFS); }
    }
    row('sound cues found in render', cues.length, offs.length, offs.length >= cues.length * 0.8);
    if (offs.length) row('sound timing error (median frames)', 0, median(offs), Math.abs(median(offs)) <= 1);
    if (lv.length) row('sound level error (median dB, 1-frame window vs 50 ms target)', 0, round(median(lv), 1), Math.abs(median(lv)) <= 4);
  } else row('sound cues', 'files in sfx/<type>/', 'none dropped yet: timing listed in demo/cues.json', true);

  // nothing covers the face: graphics zones and the caption block vs the head the demo was built on
  if (props && props.name === style.name && !style.layout?.allowOverFace) {
    const f = props.face; const tol = f.h * 0.12;
    const hit = (r) => r.x < f.x + f.w && r.x + r.w > f.x && r.y < f.y + f.h - tol && r.y + r.h > f.y + tol;
    // the face only exists in full and split shots; in split shots the footage half has no face
    const seam = Math.round(props.canvas.height * props.split.ratio);
    const faceShown = (o) => (o.layout || 'full') === 'full' || (o.layout === 'split' && (props.split.order === 'face-top' ? o.zone.y < seam : o.zone.y + o.zone.h > seam));
    const bad = props.overlays.filter((o) => faceShown(o) && hit(o.zone)).map((o) => `${o.kind}@${(o.from / props.fps).toFixed(1)}s`);
    const c = props.caption; const capH = c.fontSize * c.lineHeight * 2;
    if (hit({ x: 0, y: c.centerY - capH / 2, w: props.canvas.width, h: capH })) bad.push('caption line');
    row(`nothing covers the face (head x${f.x} y${f.y} w${f.w} h${f.h}${props.frame ? ', from your clip' : ''})`, 'clear', bad.length ? bad.join(', ') : 'clear', !bad.length);
  }
  const lr = lint(style, readJSON(path.join(d, 'demo', 'demo.json'), null));
  const fails = lr.filter((r) => r[0] === 'FAIL');
  row('lint (safe area, spacing, citations)', '0 to fix', `${fails.length} to fix`, fails.length === 0);

  log(`\nVerify ${name} (${rel(demoFile)}, ${info.duration.toFixed(1)} s)`);
  for (const r of rows) log(`${r.ok ? 'ok  ' : 'OFF '} ${r.what.padEnd(58)} style ${String(r.want).padEnd(14)} demo ${r.got}`);
  for (const [, m] of fails) log(`     lint: ${m}`);
  log('\nNext: the overlay check (node studio.mjs overlay ...) for size and position.');
  return rows;
}
