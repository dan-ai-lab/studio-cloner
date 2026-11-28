// node studio.mjs words <v1> [--model path/to/ggml-model.bin] [--lang auto]
// Word timings for caption-lead and speech-rate measurements. Order of preference:
//   1. whisper.cpp (whisper-cli) if installed and a model is found
//   2. platform subtitles saved by `fetch --subs` (YouTube auto-subs carry per-word times)
//   3. nothing: Claude reads the burned-in captions on the sheets instead (the skill says how)
// The creator's words stay in work/ and are never reused in the demo.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { run, which, ffmpeg, loadRef, writeJSON, exists, round, log } from './lib.mjs';

function findModel(explicit) {
  if (explicit) return exists(explicit) ? explicit : null;
  if (process.env.STUDIO_WHISPER_MODEL && exists(process.env.STUDIO_WHISPER_MODEL)) return process.env.STUDIO_WHISPER_MODEL;
  const dirs = [path.join(os.homedir(), '.cache', 'whisper-cpp'), path.join(os.homedir(), '.cache', 'whisper'), '/opt/homebrew/share/whisper-cpp', '/usr/local/share/whisper-cpp', path.join(process.cwd(), 'models')];
  const pref = ['large-v3-turbo', 'large-v3', 'medium', 'small', 'base'];
  const found = [];
  for (const d of dirs) if (exists(d)) for (const f of fs.readdirSync(d)) if (/^ggml-.*\.bin$/.test(f) && !/for-tests/.test(f)) found.push(path.join(d, f));
  found.sort((a, b) => { const ia = pref.findIndex((p) => a.includes(p)), ib = pref.findIndex((p) => b.includes(p)); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
  return found[0] || null;
}

const ts = (s) => { const m = s.match(/(?:(\d+):)?(\d+):(\d+)[.,](\d+)/); return m ? (Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0').slice(0, 3)) / 1000) : null; };

export function parseVtt(text) {
  const words = [];
  const blocks = text.replace(/\r/g, '').split(/\n\n+/);
  for (const b of blocks) {
    const lines = b.split('\n'); const tl = lines.findIndex((l) => l.includes('-->')); if (tl < 0) continue;
    const [s, e] = lines[tl].split('-->').map((x) => ts(x.trim())); const body = lines.slice(tl + 1).join(' ');
    if (/<\d+:\d+:\d+[.,]\d+>/.test(body)) {
      // YouTube auto-subs: word<00:00:01.234><c> next</c>
      const parts = body.split(/<(\d+:\d+:\d+[.,]\d+)>/);
      let t = s; for (let i = 0; i < parts.length; i++) {
        if (i % 2 === 1) { t = ts(parts[i]); continue; }
        const w = parts[i].replace(/<[^>]+>/g, '').trim(); if (w) for (const x of w.split(/\s+/)) words.push({ w: x, start: t, end: null });
      }
    } else {
      const ws = body.replace(/<[^>]+>/g, '').split(/\s+/).filter(Boolean); const d = (e - s) / Math.max(1, ws.length);
      ws.forEach((x, i) => words.push({ w: x, start: s + i * d, end: s + (i + 1) * d, approx: true }));
    }
  }
  // de-duplicate rolling auto-sub lines and close word ends
  const out = []; for (const w of words) { const last = out[out.length - 1]; if (last && last.w === w.w && Math.abs(last.start - w.start) < 0.05) continue; out.push(w); }
  out.forEach((w, i) => { if (w.end == null) w.end = out[i + 1] ? out[i + 1].start : w.start + 0.3; });
  return out;
}

export async function main(args) {
  const id = args._[0]; if (!id) throw new Error('Usage: node studio.mjs words v1');
  const r = loadRef(id); let words = null, source = null;
  const bin = (await which('whisper-cli')) || (await which('whisper-cpp'));
  const model = findModel(args.model);
  if (bin && model) {
    const wav = path.join(r.dir, 'voice16k.wav');
    await ffmpeg(['-y', '-i', r.video, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
    const base = path.join(r.dir, 'whisper');
    log(`Transcribing with whisper.cpp (${path.basename(model)}) ...`);
    await run(bin, ['-m', model, '-f', wav, '-l', args.lang || 'auto', '-ml', '1', '-sow', '-oj', '-of', base, '-np']);
    const j = JSON.parse(fs.readFileSync(base + '.json', 'utf8'));
    words = (j.transcription || []).map((s) => ({ w: s.text.trim(), start: s.offsets.from / 1000, end: s.offsets.to / 1000 })).filter((x) => x.w && !/^\[.*\]$/.test(x.w));
    source = `whisper.cpp ${path.basename(model)}`; fs.rmSync(wav, { force: true });
  } else if (r.meta.subs && exists(path.join(r.dir, r.meta.subs))) {
    words = parseVtt(fs.readFileSync(path.join(r.dir, r.meta.subs), 'utf8')); source = 'platform subtitles (vtt)';
  }
  if (!words || !words.length) {
    log('No word timings available (no whisper.cpp model and no subtitles). Fallback: read the burned-in captions on the sheets;');
    log('for links, `node studio.mjs fetch <link> --as ' + r.meta.id + ' --force --subs` grabs platform subtitles.');
    return null;
  }
  const spoken = words.reduce((s, w) => s + Math.max(0, w.end - w.start), 0);
  const span = words[words.length - 1].end - words[0].start;
  const res = { ref: r.meta.id, source, count: words.length, wordsPerSec: round(words.length / Math.max(span, 0.1), 2), wordsPerMin: Math.round((words.length / Math.max(span, 0.1)) * 60), talkingShare: round(spoken / Math.max(span, 0.1), 2),
    words: words.map((w) => ({ ...w, start: round(w.start, 3), end: round(w.end, 3) })) };
  writeJSON(path.join(r.dir, 'words.json'), res);
  log(`${r.meta.id}: ${res.count} words via ${source}; ${res.wordsPerSec} words/s (${res.wordsPerMin}/min).`);
  return res;
}
