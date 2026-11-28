// node studio.mjs check — is this computer ready? Plain-language report + exact fix commands.
import { run, which, exists, ROOT, log } from './lib.mjs';
import path from 'node:path';
import fs from 'node:fs';

const mac = process.platform === 'darwin', win = process.platform === 'win32';
const fix = {
  ffmpeg: mac ? 'brew install ffmpeg' : win ? 'winget install Gyan.FFmpeg' : 'sudo apt install ffmpeg',
  'yt-dlp': mac ? 'brew install yt-dlp' : win ? 'winget install yt-dlp.yt-dlp' : 'sudo apt install yt-dlp  (or: pipx install yt-dlp)',
  node: 'Install Node 18 or newer from https://nodejs.org',
  whisper: mac ? 'brew install whisper-cpp  (then a model: see README, "Optional extras")' : 'Build whisper.cpp from https://github.com/ggml-org/whisper.cpp',
};

export async function main() {
  const rows = []; let blocking = 0;
  const add = (ok, need, name, detail, how) => { rows.push({ ok, need, name, detail, how }); if (!ok && need === 'required') blocking++; };

  const major = Number(process.versions.node.split('.')[0]);
  add(major >= 18, 'required', 'Node.js', `v${process.versions.node}`, fix.node);

  const ff = await which('ffmpeg'); const fp = await which('ffprobe');
  let ffInfo = 'not found';
  if (ff) {
    const v = await run('ffmpeg', ['-hide_banner', '-version']).catch(() => null);
    ffInfo = (v?.stdout.split('\n')[0] || '').replace('ffmpeg version ', '').split(' ')[0];
    const filters = (await run('ffmpeg', ['-hide_banner', '-filters']).catch(() => ({ stdout: '' }))).stdout;
    const enc = (await run('ffmpeg', ['-hide_banner', '-encoders']).catch(() => ({ stdout: '' }))).stdout;
    const missing = ['scdet', 'blend', 'xstack', 'ebur128', 'drawbox'].filter((f) => !new RegExp(`\\s${f}\\s`).test(filters));
    if (!/libx264/.test(enc)) missing.push('libx264 encoder');
    add(missing.length === 0, 'required', 'ffmpeg features', missing.length ? `missing: ${missing.join(', ')}` : 'scene detection, blending, loudness, H.264 all present', `Install a full ffmpeg build: ${fix.ffmpeg}`);
  }
  add(!!ff, 'required', 'ffmpeg', ffInfo, fix.ffmpeg);
  add(!!fp, 'required', 'ffprobe', fp ? 'found' : 'not found', fix.ffmpeg);

  const yt = await which('yt-dlp');
  let ytv = yt ? (await run('yt-dlp', ['--version']).catch(() => ({ stdout: '?' }))).stdout.trim() : 'not found';
  add(!!yt, 'for links', 'yt-dlp', ytv + (yt ? '  (keep it fresh: yt-dlp -U, or brew upgrade yt-dlp)' : ''), fix['yt-dlp']);

  const deno = await which('deno');
  add(!!deno, 'optional', 'deno (YouTube helper)', deno ? 'found (if YouTube still prints "n challenge" warnings: update yt-dlp with yt-dlp -U, or brew upgrade yt-dlp)' : 'not found: yt-dlp may print "n challenge solving failed" warnings; downloads usually still work, sometimes at lower quality', mac ? 'brew install deno  (then: yt-dlp -U)' : 'Install deno from https://deno.com, then update yt-dlp');
  const npx = await which(win ? 'npx.cmd' : 'npx');
  add(!!npx, 'required', 'npm / npx', npx ? 'found (used once to install Remotion for the demo)' : 'not found', fix.node);

  const wh = (await which('whisper-cli')) || (await which('whisper-cpp'));
  add(!!wh, 'optional', 'whisper.cpp (word timings)', wh ? 'found' : 'not found: Claude will use the platform subtitles or read captions on the sheets instead', fix.whisper);
  const dm = await which('demucs');
  add(!!dm, 'optional', 'Demucs (voice / effects split)', dm ? 'found' : 'not found: sound hits are found on the full mix instead (works, slightly less precise)', 'pipx install demucs  (needs Python; skip it if unsure)');

  add(major >= 20, 'optional', 'Node 20+ for the demo render', major >= 20 ? 'yes' : `v${process.versions.node}: the measuring works; Remotion prefers Node 20 or newer`, fix.node);
  const freeGb = fs.statfsSync ? (() => { const st = fs.statfsSync(ROOT); return (st.bavail * st.bsize) / 2 ** 30; })() : null;
  if (freeGb !== null) add(freeGb > 3, 'optional', 'Free disk space', `${freeGb.toFixed(1)} GB`, 'Remotion and the references need about 1-3 GB');

  log('\nStudio Cloner — setup check\n');
  for (const r of rows) {
    const mark = r.ok ? 'OK  ' : r.need === 'required' ? 'FIX ' : r.need === 'for links' ? 'MISS' : 'opt ';
    log(`${mark} ${r.name.padEnd(30)} ${r.detail}`);
    if (!r.ok) log(`     -> ${r.how}`);
  }
  const remotion = exists(path.join(ROOT, 'work', 'remotion', 'node_modules', 'remotion'));
  log(`\nRemotion: ${remotion ? 'installed in work/remotion' : 'not installed yet (the first demo render installs it, ~1-3 min)'}`);
  log(blocking ? `\n${blocking} required item(s) missing. Install them, then run the check again.` : '\nReady. Everything required is installed.');
  return { ok: blocking === 0, rows };
}
