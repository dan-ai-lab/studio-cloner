// node studio.mjs render <style> [--still 45] [--guides] [--frames 0-90] [--scale 0.5] [--out file.mp4] [--input your-clip.mp4]
// Builds the plan from styles/<style>/style.json + demo/demo.json, prepares a shared Remotion
// workspace in work/remotion (installed once), copies fonts / SFX / the optional input clip
// into its public/run/ folder and renders. Output: styles/<style>/demo/demo.mp4 (+ cues.json).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { ROOT, WORK, TEMPLATE, ensureDir, exists, readJSON, writeJSON, rel, log, num, probe, styleDir } from './lib.mjs';
import { buildPlan, cueSheet, fontList, applyVariant } from './plan.mjs';
import { decodeMono, envelope, voiceLevel, peakLevel } from './sound.mjs';
import { detectFace, toCanvas } from './face.mjs';

const WS = path.join(WORK, 'remotion');
const AUDIO = /\.(wav|mp3|m4a|aac|ogg|oga|flac|aif|aiff|opus)$/i;
const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;
const isWin = process.platform === 'win32';

function sh(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, shell: isWin, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
    child.on('error', reject); child.on('close', (c) => (c ? reject(new Error(`${cmd} ${args[0]} exited with ${c}`)) : resolve()));
  });
}
function copyDir(src, dst, skip = new Set(['node_modules', 'out', '.cache'])) {
  ensureDir(dst);
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const a = path.join(src, e.name), b = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(a, b, skip); else fs.copyFileSync(a, b);
  }
}
const link = (a, b) => { ensureDir(path.dirname(b)); try { fs.linkSync(a, b); } catch { fs.copyFileSync(a, b); } };
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);

/** Copy the template in and install Remotion once (re-installs only when package.json changes). */
export async function ensureWorkspace() {
  copyDir(TEMPLATE, WS);
  const pkg = fs.readFileSync(path.join(TEMPLATE, 'package.json'), 'utf8');
  const stamp = path.join(WS, 'node_modules', '.studio-cloner-stamp');
  if (!exists(stamp) || fs.readFileSync(stamp, 'utf8') !== hash(pkg)) {
    log('Installing Remotion into work/remotion (first time only, 1-3 minutes) ...');
    await sh(isWin ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], WS);
    fs.writeFileSync(stamp, hash(pkg));
  }
}

/** Download a Google Font (woff2, latin subset) into work/fonts, once. Returns a path or null. */
async function googleFont(family, weight, italic = false) {
  const dir = ensureDir(path.join(WORK, 'fonts'));
  const file = path.join(dir, `${family.replace(/\s+/g, '_')}-${weight}${italic ? 'i' : ''}.woff2`);
  if (exists(file)) return file;
  const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
  const fam = encodeURIComponent(family).replace(/%20/g, '+');
  for (const q of italic ? [`family=${fam}:ital,wght@1,${weight}`, `family=${fam}:ital@1`] : [`family=${fam}:wght@${weight}`, `family=${fam}`]) {
    try {
      const r = await fetch(`https://fonts.googleapis.com/css2?${q}&display=swap`, { headers: { 'User-Agent': ua } });
      if (!r.ok) continue;
      const css = await r.text();
      const blocks = css.split('/*').map((b) => b.trim());
      const latin = blocks.find((b) => b.startsWith('latin */')) || blocks[blocks.length - 1];
      const url = latin.match(/url\((https:[^)]+\.woff2)\)/)?.[1] || css.match(/url\((https:[^)]+)\)/)?.[1];
      if (!url) continue;
      const f = await fetch(url); if (!f.ok) continue;
      fs.writeFileSync(file, Buffer.from(await f.arrayBuffer()));
      return file;
    } catch { /* offline: fall through */ }
  }
  return null;
}

export async function prepare(name, { guides = false, sfxDir: sfxOverride, inputFile, variant } = {}) {
  const sd = styleDir(name);
  const style0 = readJSON(path.join(sd, 'style.json'));
  let demoFile = path.join(sd, 'demo', 'demo.json');
  if (!exists(demoFile)) { demoFile = path.join(ROOT, 'examples', 'demo.example.json'); log(`No demo/demo.json for ${name}; using the example script. Claude should write original lines for this style.`); }
  const demo = readJSON(demoFile);
  const style = applyVariant(style0, variant || demo.variant);
  if (style.activeVariant) log(`  Variant: ${style.activeVariant}`);
  await ensureWorkspace();
  const pub = path.join(WS, 'public', 'run');
  fs.rmSync(pub, { recursive: true, force: true }); ensureDir(pub);

  // fonts
  const fonts = []; const seen = new Set();
  for (const f of Object.values(fontList(style))) {
    const key = `${f.family}-${f.weight}-${!!f.italic}`; if (seen.has(key)) continue; seen.add(key);
    const file = await googleFont(f.family, f.weight, !!f.italic);
    if (!file) { log(`  ! Could not download "${f.family}" ${f.weight} from Google Fonts (offline or not a Google Font). Falling back to system-ui.`); continue; }
    const dst = path.join(pub, 'fonts', path.basename(file)); link(file, dst);
    fonts.push({ family: f.family, weight: f.weight, ...(f.italic ? { italic: true } : {}), src: `run/fonts/${path.basename(file)}` });
  }

  // sound effects dropped by the user: styles/<name>/sfx/<cue-type>/*
  const sfxFiles = {}; let bed = null;
  // --sfx-dir lets a test point at throwaway files (e.g. in work/) without touching the style folder
  const sfxDir = sfxOverride ? path.resolve(sfxOverride) : path.join(sd, 'sfx');
  if (exists(sfxDir)) for (const type of fs.readdirSync(sfxDir)) {
    const d = path.join(sfxDir, type); if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d).filter((x) => AUDIO.test(x)).sort()) {
      const src = path.join(d, f); const levelDb = peakLevel(envelope(await decodeMono(src)));
      const dst = `run/sfx/${type}/${f}`; link(src, path.join(WS, 'public', dst));
      if (type === 'music' || type === 'bed') { if (!bed) bed = { src: dst, levelDb: voiceLevel(envelope(await decodeMono(src))) }; }
      else (sfxFiles[type] ||= []).push({ src: dst, levelDb });
    }
  }

  // optional input clip (the user's own face layer)
  let input = null; let voiceRefDb;
  const inDir = path.join(sd, 'demo', 'input');
  const clip = inputFile ? path.basename(inputFile) : exists(inDir) ? fs.readdirSync(inDir).find((f) => VIDEO.test(f)) : null;
  let inputFace = null;
  if (clip) {
    const src = inputFile ? path.resolve(inputFile) : path.join(inDir, clip); const info = await probe(src);
    // find the real head in the clip (motion envelope), in canvas pixels
    const det = await detectFace(src, { srcW: info.width, srcH: info.height, to: Math.min(info.duration, 60) });
    const canvas = { width: style.canvas?.width || 1080, height: style.canvas?.height || 1920 };
    if (det) { inputFace = toCanvas(det, info.width, info.height, canvas); log(`  Head found in your clip at x${inputFace.x} y${inputFace.y} w${inputFace.w} h${inputFace.h}.`); }
    else log('  Could not find a moving head in your clip; graphics keep the reference positions.');
    const dst = `run/input${path.extname(clip).toLowerCase()}`; link(src, path.join(WS, 'public', dst));
    input = { src: dst, hasAudio: info.hasAudio };
    if (info.hasAudio) voiceRefDb = voiceLevel(envelope(await decodeMono(src)));
    log(`  Using your clip ${clip} as the face layer${info.hasAudio ? ` (voice level ${voiceRefDb.toFixed(1)} dBFS)` : ''}.`);
  }

  // optional images for image slots (covers, icons, logos): styles/<name>/demo/assets/<file>, named in demo.json
  const assets = {}; const aDir = path.join(sd, 'demo', 'assets');
  if (exists(aDir)) for (const f of fs.readdirSync(aDir).filter((x) => /\.(png|jpe?g|webp|svg|gif)$/i.test(x))) { link(path.join(aDir, f), path.join(pub, 'assets', f)); assets[f] = `run/assets/${f}`; }

  const plan = buildPlan(style, demo, { sfxFiles, bed, input, fonts, guides, voiceRefDb, assets, inputFace });
  if (plan.frame) log(`  Reframed your clip x${plan.frame.s} (shift ${plan.frame.tx},${plan.frame.ty}); head now at x${plan.face.x} y${plan.face.y} w${plan.face.w} h${plan.face.h}; graphics above the head scaled x${plan.frame.k}.${plan.frame.clear ? '' : ' WARNING: the head reaches the caption line.'}`);
  writeJSON(path.join(WS, 'props.json'), plan);
  writeJSON(path.join(WS, 'src', 'plan.sample.json'), { ...plan, guides: false }); // so `npm run studio` in work/remotion previews it
  writeJSON(path.join(sd, 'demo', 'cues.json'), { note: 'Where each sound lands. Drop files in sfx/<type>/ to hear them; levels are relative to the voice.', voiceRefDb: voiceRefDb ?? style.sound?.voiceRefDb ?? -20, cues: cueSheet(plan) });
  const missing = [...new Set(plan.sfx.filter((e) => !e.src).map((e) => e.type))];
  if (missing.length) log(`  Sound cues without a file yet (silent): ${missing.map((t) => `sfx/${t}/`).join(', ')}`);
  return { sd, style, plan };
}

export async function main(args) {
  const name = args._[0];
  const { sd, plan } = await prepare(name, { guides: !!args.guides, sfxDir: args['sfx-dir'], inputFile: args.input, variant: args.variant });
  const npx = isWin ? 'npx.cmd' : 'npx';
  const props = `--props=${path.join(WS, 'props.json')}`;
  if (args.still !== undefined) {
    // times in seconds ("1.5" or "1.5s"), or frames with an f ("45f")
    const frames = String(args.still).split(',').map((x) => {
      const t = x.trim(); const fm = t.match(/^(\d+)f$/i), sm = t.match(/^(\d+(?:\.\d+)?)s?$/i);
      if (fm) return Number(fm[1]); if (sm) return Math.round(Number(sm[1]) * plan.fps);
      throw new Error(`--still "${t}": give seconds (1.5 or 1.5s) or frames (45f).`);
    }).map((f) => Math.min(f, plan.durationInFrames - 1));
    const outs = [];
    for (const f of frames) {
      const out = path.resolve(args.out || path.join(sd, 'demo', 'stills', `frame-${String(f).padStart(4, '0')}${args.guides ? '-guides' : ''}.png`));
      ensureDir(path.dirname(out));
      await sh(npx, ['remotion', 'still', 'src/index.ts', 'Demo', out, `--frame=${f}`, props, '--log=error'], WS);
      outs.push(out); log(`still ${f} -> ${rel(out)}`);
    }
    return outs;
  }
  const out = path.resolve(args.out || path.join(sd, 'demo', 'demo.mp4'));
  ensureDir(path.dirname(out));
  const extra = [];
  if (args.frames) extra.push(`--frames=${args.frames}`);
  if (args.scale) extra.push(`--scale=${num(args.scale, 1)}`);
  log(`Rendering ${plan.durationInFrames} frames (${(plan.durationInFrames / plan.fps).toFixed(1)} s) at ${plan.canvas.width}x${plan.canvas.height} ...`);
  await sh(npx, ['remotion', 'render', 'src/index.ts', 'Demo', out, props, '--codec=h264', '--crf=18', '--log=error', ...extra], WS);
  log(`Demo ready: ${rel(out)}`);
  return out;
}
