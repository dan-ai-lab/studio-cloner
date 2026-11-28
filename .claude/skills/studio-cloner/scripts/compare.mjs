// node studio.mjs compare <style> --ref v1 [--ref-from 12] [--ours-from 0] [--dur 10] [--audio ours|theirs|both]
// Side-by-side proof video: theirs left, ours right, same height and 30 fps, labelled.
// --audio both puts theirs in the LEFT ear and ours in the RIGHT ear, to compare where sounds land.
// Contains the creator's footage: it stays in work/proof/ (gitignored), for your eyes only.
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg, probe, loadRef, styleDir, ensureDir, WORK, labelPng, mmss, rel, log, num, exists, FPS } from './lib.mjs';

export async function main(args) {
  const name = args._[0]; const sd = styleDir(name);
  const ref = loadRef(args.ref || 'v1');
  const ours = path.resolve(args.ours || path.join(sd, 'demo', 'demo.mp4'));
  if (!exists(ours)) throw new Error(`No demo render at ${rel(ours)}. Run: node studio.mjs render ${name}`);
  const oi = await probe(ours);
  const rf = num(args['ref-from'], 0), of = num(args['ours-from'], 0);
  const dur = num(args.dur, Math.min(ref.meta.durationSec - rf, oi.duration - of, 30));
  const mode = args.audio || 'both';
  const out = ensureDir(path.join(WORK, 'proof', name));
  const tmp = ensureDir(path.join(out, '.labels'));
  const lt = await labelPng(`THEIRS ${ref.meta.id} FROM ${mmss(rf)}`, path.join(tmp, 'lt.png'), { scale: 4, color: [255, 230, 0] });
  const lo = await labelPng(`OURS FROM ${mmss(of)}`, path.join(tmp, 'lo.png'), { scale: 4, color: [124, 255, 107] });
  const Hh = 1280;
  const vf = [
    `[0:v]setpts=PTS-STARTPTS,fps=${FPS},scale=-2:${Hh},setsar=1[a]`, `[1:v]setpts=PTS-STARTPTS,fps=${FPS},scale=-2:${Hh},setsar=1[b]`,
    `[a][2:v]overlay=12:12[a2]`, `[b][3:v]overlay=12:12[b2]`, `[a2][b2]hstack=inputs=2[v]`,
  ];
  const map = ['-map', '[v]'];
  const theirsA = ref.meta.hasAudio, oursA = oi.hasAudio;
  if (mode === 'both' && theirsA && oursA) {
    vf.push(`[0:a]pan=mono|c0=0.5*c0+0.5*c1[l]`, `[1:a]pan=mono|c0=0.5*c0+0.5*c1[r]`, `[l][r]join=inputs=2:channel_layout=stereo[aud]`);
    map.push('-map', '[aud]');
  } else if ((mode === 'theirs' || (mode === 'both' && !oursA)) && theirsA) map.push('-map', '0:a');
  else if (oursA) map.push('-map', '1:a');
  const file = path.join(out, `compare-${ref.meta.id}-${rf.toFixed(1)}_ours-${of.toFixed(1)}.mp4`);
  await ffmpeg(['-y', '-ss', String(rf), '-t', String(dur), '-i', ref.video, '-ss', String(of), '-t', String(dur), '-i', ours, '-i', lt, '-i', lo,
    '-filter_complex', vf.join(';'), ...map, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest', file]);
  fs.rmSync(tmp, { recursive: true, force: true });
  log(`compare (${dur.toFixed(1)} s, audio: ${mode === 'both' ? 'theirs left ear / ours right ear' : mode}) -> ${rel(file)}`);
  return file;
}
