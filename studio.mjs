#!/usr/bin/env node
// Studio Cloner command line. Claude runs these for you; you never have to.
//   node studio.mjs help
import { parseArgs } from './.claude/skills/studio-cloner/scripts/lib.mjs';

const S = './.claude/skills/studio-cloner/scripts/';
const COMMANDS = {
  check:       [S + 'check.mjs',    'Is this computer ready? (node, ffmpeg, yt-dlp, optional extras)'],
  estimate:    [S + 'estimate.mjs', 'Before starting: how long the references are and how many stills Claude will read'],
  fetch:       [S + 'fetch.mjs',    'Download / copy references into work/refs/vN and normalise to 30 fps'],
  measure:     [S + 'measure.mjs',  'All measurements for one or more refs: cuts, sound, colours, sheets, bursts'],
  cuts:        [S + 'cuts.mjs',     'Shot list and pace stats (cuts/min, median shot, distribution)'],
  sheets:      [S + 'sheets.mjs',   'Overview contact sheets, one frame per second with timestamps'],
  burst:       [S + 'sheets.mjs',   'Dense 12 fps sheets for given windows: burst v1 12.0-13.5'],
  palette:     [S + 'palette.mjs',  'Dominant colours (k-means on sampled pixels), optional --region'],
  pick:        [S + 'palette.mjs',  'Exact colour at a pixel: pick v1 12.4 540,1500'],
  audio:       [S + 'audio.mjs',    'Sound map: loudness, voice level, hits/whooshes vs cuts'],
  words:       [S + 'words.mjs',    'Word timings (whisper.cpp if installed, else platform subtitles)'],
  face:        [S + 'face.mjs',     'Find the head box in a talking-head clip: face v1 (or --file clip.mp4)'],
  motion:      [S + 'motion.mjs',   'Measure an entrance/exit: frames, easing, box: motion v1 12.0-12.8 --region x,y,w,h'],
  changes:     [S + 'motion.mjs',   'When a region changes (caption swaps) and lead vs spoken words'],
  'new-style': [S + 'newstyle.mjs', 'Create styles/<name>/ with style.json, demo script and sfx folders'],
  lint:        [S + 'lint.mjs',     'Check a style: safe area, spacing, colours, citations'],
  card:        [S + 'card.mjs',     'Build the style card (card.html + card.md) from style.json'],
  render:      [S + 'render.mjs',   'Render the demo with Remotion: render <style> [--still 45] [--guides]'],
  compare:     [S + 'compare.mjs',  'Side-by-side proof video, theirs left, ours right (work/proof)'],
  overlay:     [S + 'overlay.mjs',  'Onion-skin stills, their frame at 50% over ours (work/proof)'],
  verify:      [S + 'verify.mjs',   'Re-measure our demo (pace, sound offsets) against style.json'],
};

const argv = process.argv.slice(2);
const cmd = argv[0];
if (!cmd || cmd === 'help' || cmd === '--help' || !COMMANDS[cmd]) {
  if (cmd && !['help', '--help'].includes(cmd)) console.log(`Unknown command "${cmd}".\n`);
  console.log('Studio Cloner — node studio.mjs <command> [options]\n');
  for (const [k, [, d]] of Object.entries(COMMANDS)) console.log(`  ${k.padEnd(10)} ${d}`);
  process.exit(cmd && !['help', '--help'].includes(cmd) ? 1 : 0);
}
try {
  const mod = await import(new URL(COMMANDS[cmd][0], import.meta.url));
  await mod.main(parseArgs(argv.slice(1)), cmd);
} catch (e) {
  console.error(`\n${cmd} failed: ${e.message}`);
  if (process.env.STUDIO_DEBUG) console.error(e.stack);
  process.exit(1);
}
