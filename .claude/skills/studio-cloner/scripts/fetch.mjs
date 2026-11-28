// node studio.mjs fetch <link|file> [more...] [--as v2] [--subs] [--lang en] [--force] [--cookies-from-browser chrome]
// Downloads (yt-dlp) or copies each reference into work/refs/vN/, then normalises it to
// H.264 / constant 30 fps so every later measurement is in frames at 30 fps.
import fs from 'node:fs';
import path from 'node:path';
import { run, ffmpeg, probe, which, ensureDir, writeJSON, readJSON, exists, REFS, listRefs, normId, rel, log, FPS } from './lib.mjs';

const isLink = (s) => /^https?:\/\//i.test(s);

export async function main(args) {
  const inputs = args._;
  if (!inputs.length) throw new Error('Give at least one link or video file: node studio.mjs fetch <link|file> [...]');
  if (args.as && inputs.length > 1) throw new Error('--as works with one input at a time.');
  const done = [];
  for (const src of inputs) {
    try { done.push(await fetchOne(src, args)); }
    catch (e) { log(`\n${src}\n  could not be fetched: ${explain(e.message, src)}`); }
  }
  if (!done.length) throw new Error('Nothing was fetched.');
  log('\nReferences ready:');
  for (const m of done) log(`  ${m.id}  ${m.durationSec.toFixed(1)} s  ${m.width}x${m.height}, 30 fps (source ${m.srcFps} fps)  ${m.title || m.source}`);
  return done;
}

/** Turn yt-dlp errors into one plain sentence and a next step. */
export function explain(msg, src) {
  const m = String(msg);
  if (/login|log in|sign in|cookies|private|rate-limit|429|Too Many Requests|not available|empty media response|Requested content is not available/i.test(m)) {
    const site = /instagram/i.test(src) ? 'Instagram' : /tiktok/i.test(src) ? 'TikTok' : /youtu/i.test(src) ? 'YouTube' : 'The site';
    return `${site} blocked the download (login wall or too many requests). Try again with your browser's login: add --cookies-from-browser chrome (or safari, firefox, edge), wait a few minutes, or download the video yourself and give its file path.`;
  }
  if (/Unsupported URL/i.test(m)) return 'This link is not a video page yt-dlp understands. Open the video itself and copy its address.';
  return m.split('\n').filter((l) => /ERROR/.test(l)).slice(-1)[0] || m.slice(-300);
}

function nextId() { const used = new Set(listRefs()); let n = 1; while (used.has(`v${n}`)) n++; return `v${n}`; }

export async function fetchOne(src, args = {}) {
  const id = args.as ? normId(args.as) : nextId();
  const fresh = !exists(path.join(REFS, id));
  const dir = ensureDir(path.join(REFS, id));
  try { return await fetchInto(id, dir, src, args); }
  catch (e) { fs.rmSync(path.join(dir, 'download'), { recursive: true, force: true }); if (fresh) fs.rmSync(dir, { recursive: true, force: true }); throw e; }
}

async function fetchInto(id, dir, src, args) {
  const out = path.join(dir, 'video.mp4');
  if (exists(out) && !args.force) { log(`${id} already exists (use --force to replace).`); return readJSON(path.join(dir, 'meta.json')); }
  const meta = { id, source: src, fetchedAt: new Date().toISOString() };
  let original;

  if (isLink(src)) {
    if (!(await which('yt-dlp'))) throw new Error('yt-dlp is needed for links. Run: node studio.mjs check');
    log(`${id}: downloading ${src}`);
    const dl = ensureDir(path.join(dir, 'download'));
    const cookies = args['cookies-from-browser'] ? ['--cookies-from-browser', String(args['cookies-from-browser'])] : [];
    const ytArgs = ['--no-playlist', '--no-progress', '-f', 'bv*[height<=2160]+ba/b', '--merge-output-format', 'mp4',
      '-o', path.join(dl, 'source.%(ext)s'), '--print-json', '--no-simulate', ...cookies];
    const r = await run('yt-dlp', [...ytArgs, src]);
    if (args.subs) {
      // subtitles are a separate, optional request: a refusal (e.g. HTTP 429) must not lose the video
      try { await run('yt-dlp', ['--no-playlist', '--skip-download', '--write-subs', '--write-auto-subs', '--sub-format', 'vtt', '--sub-langs', args.lang ? `${args.lang}.*` : 'en.*,.*-orig', '-o', path.join(dl, 'source.%(ext)s'), ...cookies, src]); }
      catch { log(`${id}: subtitles were refused by the site; word timings will come from whisper.cpp or the on-screen captions.`); }
    }
    try {
      const info = JSON.parse(r.stdout.trim().split('\n').filter(Boolean).pop());
      Object.assign(meta, { title: info.title, uploader: info.uploader || info.channel, webpageUrl: info.webpage_url, license: info.license || null });
    } catch { /* metadata is a nice-to-have */ }
    const files = fs.readdirSync(dl);
    const vid = files.find((f) => /^source\.(mp4|mkv|webm|mov|ogv|m4v)$/i.test(f));
    if (!vid) throw new Error(`Download finished but no video file was found in ${rel(dl)}`);
    original = path.join(dl, vid);
    const sub = files.find((f) => f.endsWith('.vtt'));
    if (sub) { fs.renameSync(path.join(dl, sub), path.join(dir, 'subs.vtt')); meta.subs = 'subs.vtt'; }
  } else {
    original = path.resolve(src);
    if (!exists(original)) throw new Error(`File not found: ${src}`);
    meta.source = `local file: ${path.basename(original)}`;
    meta.title = path.basename(original);
  }

  const info = await probe(original);
  if (!info.width) throw new Error('This file has no video track.');
  Object.assign(meta, { durationSec: info.duration, srcWidth: info.width, srcHeight: info.height, srcFps: info.fps ? Math.round(info.fps * 1000) / 1000 : null, hasAudio: info.hasAudio, channels: info.channels || 0 });
  if (info.fps && Math.abs(info.fps - FPS) > 0.05) meta.note = `Source is ${meta.srcFps} fps; normalised to ${FPS} fps (timings stay correct in seconds, frames are at ${FPS} fps).`;

  log(`${id}: normalising to H.264, ${FPS} fps (${info.duration.toFixed(1)} s)`);
  const a = ['-y', '-i', original, '-map', '0:v:0', '-map', '0:a:0?',
    '-vf', `fps=${FPS},scale=trunc(iw*sar/2)*2:trunc(ih/2)*2,setsar=1`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out];
  await ffmpeg(a);
  const norm = await probe(out);
  Object.assign(meta, { width: norm.width, height: norm.height, fps: FPS, frames: Math.round(norm.duration * FPS), durationSec: norm.duration });
  if (isLink(src) && !args.keep) fs.rmSync(path.join(dir, 'download'), { recursive: true, force: true });
  writeJSON(path.join(dir, 'meta.json'), meta);
  return meta;
}
