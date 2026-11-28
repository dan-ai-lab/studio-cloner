---
name: studio-cloner
description: Study one or more reference videos (YouTube, Instagram, TikTok links or files) the way an editor would, measure their editing style with scripts (colours, fonts, captions, layout, cut pace, motion, signature moves, sound map), save it as a reusable style (style card + style.json), render a 20-30 s Remotion demo with original words in that style, and prove it with side-by-side and onion-skin overlay checks. Use when the user shares reference videos and asks to copy, clone, match, learn or "steal" a style or edit, asks "make my videos look like this", wants a style card, or asks to tweak a saved style or make another one.
---

# Studio Cloner

You turn reference videos into a measured, reusable editing style. Scripts do the measuring;
you read sampled contact sheets and make editor judgements. Everything you claim cites
`video#N @ mm:ss`.

**Voice.** The user may not be technical. Do every step yourself. Tell them only what they must
do (pick videos, say what to take from which, drop sound files, approve). Short sentences, no
jargon, no command lines unless they ask.

**All commands** run from the repo root: `node studio.mjs <command>`. `node studio.mjs help` lists them.
Outputs: references and proofs in `work/` (gitignored, may contain the creator's footage, for the
user's eyes only); styles in `styles/<name>/` (no creator media, ever).

---

## Step 0 — Setup check

Run `node studio.mjs check`. If something required is missing, give the user the exact install
line it prints (one line per tool) and wait. yt-dlp is only needed for links. whisper.cpp and Demucs
are optional; say what the fallback is and move on.

## Step 1 — Intake and cost estimate

Ask once (one question, all options in it) only for what is missing:
- Which videos (links or files) and how many. 1 is fine; 2-5 gives a steadier style.
- Optional mix: what to take from which video, e.g. "captions from video 2, colours from video 1".
  Sections: colors, fonts, caption, layout, pace, motion, graphics, moves, sound, voice.
- Optional name for the style (lowercase-with-dashes; suggest one if they have none).

Then run `node studio.mjs estimate <links/files>` and tell the user in one or two lines:
total minutes, about how many images you will read (contact sheets plus ~10 proof images in the fix
rounds, ~1.6k tokens each), that your own reading and writing takes roughly 10 minutes, and that the
measuring runs on their computer. If it is over ~15 minutes of footage, suggest `--every 2` or fewer
videos. Start when they agree (or immediately if they already said "go").

## Step 2 — Measure (scripts only)

```
node studio.mjs fetch <link or file> [...]        # -> work/refs/v1, v2 ... (H.264, 30 fps, true aspect)
node studio.mjs words v1                          # optional: word timings (whisper.cpp or --subs)
node studio.mjs measure v1 v2 ...                 # cuts, sound, colours, overview + burst sheets
```
For links, add `--subs` to fetch when whisper.cpp is missing (platform subtitles give word times;
a refusal does not lose the video). If Instagram or TikTok (or YouTube) blocks a download, retry with
`--cookies-from-browser chrome` (or safari, firefox, edge); if that fails, ask the user to save the
video and give you the file path.
If Demucs is installed, split voice from effects for a cleaner sound map:
`demucs --two-stems=vocals -o work/stems work/refs/vN/video.mp4`, then
`node studio.mjs audio vN --stems work/stems/htdemucs/video` (re-run after `measure`).
`measure` prints, per video: shot changes (hard cuts vs transitions), cuts/min, median shot,
beat pace, colours, loudness, voice level, confident sound hits, and the burst windows it chose
(with the reason). Read `work/refs/vN/measure.json` for the numbers.

## Step 3 — Read the sheets, write per-video notes

For each video, read **all overview sheets first** (`work/refs/vN/sheets/overview-*.jpg`, one frame
per second, label = `vN mm:ss.s F<frame>`), then **each burst sheet** (12 fps around the moments
the scripts flagged; the reason is in measure.json). Do not request more frames than that unless a
specific question needs it; if so, use `node studio.mjs burst vN 12.0-13.5` for one window.

Look like an editor. For each item note what you see and where (`video#N @ mm:ss`):
- **Colours**: brand colours come from **text and graphic pixels only** (caption text and box, title
  letters, cards). Sample them: `node studio.mjs pick vN <time> x,y [x,y]` and
  `palette vN --region x,y,w,h`. Whole-frame colours are the footage (wall, shirt, desk): new-style
  keeps them in `footage.palette`, where they only tint the stand-in. Gradients: pick both ends.
- **Text size**: never guess. Run `motion vN <window> --region x,y,w,h` around one line of text;
  the final box height of one line is the cap height plus a little; font-size is about box height / 0.7
  for caps (Bebas-like condensed fonts: width / characters / 0.36 also works). Check it later on the
  overlay.
- **Type**: weight, width, case, tracking. In style.json write these as `traits` (letterforms only),
  never the creator's on-screen words. Name the closest Google Font (Inter, Montserrat,
  Archivo Black, Poppins, Anton, Bebas Neue, DM Sans, Space Grotesk, Playfair Display...).
- **Captions**: words per group, case, size, colour, highlight (colour / box / scale / underline),
  stroke, shadow, box, alignment, and the exact line they sit on. Measure when captions change:
  `node studio.mjs changes vN --region x,y,w,h` (with words.json it gives the lead in frames).
- **Layout**: where the **face** sits (head box), footage, graphics and captions (px at source size;
  convert to the style canvas), split screens, eye line. The head box becomes `layout.zones.face`:
  captions and graphics stay off it unless the reference covers the face (`layout.allowOverFace`).
  Name extra zones freely (e.g. `icons`, `label`, `noteTop`) and point graphics at them.
- **Screens** (tech and AI creators): full-frame UI or a floating window on a background? cut-ins
  (0 f, a `motion` result "appears on a cut") or eased zooms (frames + easing from `motion`)? a cursor?
  windows cascading in (count the frames between them on a burst)? Note the stage colour with
  `palette vN --region x,y,w,h --at <seconds>`.
- **Motion inside shots**: letters assembling or scrambling (count frames per letter on a burst),
  numbers counting up, a highlighter sweep, cards where the active one stays lit and the rest dim
  (how fast, how dim), overshoot when things land, a slow drift on every shot.
- **Graphics**: titles (gradient? stepped boxes per line?), bare number markers, image slots (app
  icons, covers, logos, photos) and how they enter (e.g. rising from behind the head), handwritten
  notes, labels. Each has a kind in the kit (see Step 7).
- **Pace**: trust the numbers; from the bursts say what the transitions are (cut, whip, dissolve,
  slide, flash) and whether cuts are jump cuts with punch-ins. `cuts.json` lists `softCandidates`
  (possible jump cuts below the threshold); a burst marked "possible jump cut" settles it. The cut
  threshold adapts to the footage (a locked-off talking head gets ~2, handheld ~5). Compare the cut
  count with the overview sheet (framing jumps between tiles = jump cuts). If cuts are missed or false,
  re-run `node studio.mjs cuts vN --threshold 2.2` (or 4) and say which you used; new-style reads the
  latest cuts.json.
- **Appears on a cut**: if `motion` says "appears on a cut, 0 f", that element has no entrance
  animation: write `{ "type": "none", "frames": 0 }`.
- **Motion**: for each kind of entrance/exit, measure it:
  `node studio.mjs motion vN 12.0-12.8 [--region x,y,w,h] [--exit]` gives frames, best easing,
  final box, start scale, travel and overshoot. Never guess timings.
- **Signature moves**: up to ~5 things that make this style recognisable, each with a frame-by-frame
  timeline (frame 0 = the trigger) measured from bursts and `motion`.
- **Sound (experimental)**: say so to the user. Without Demucs, hits come from the full mix and
  nobody has validated the detector by ear. Use audio.json (hits with type, level vs voice, offset to the nearest visual change,
  confidence). Without Demucs some low-confidence hits are speech; ignore those below 0.65 unless
  the sheet shows a matching visual event.

Write `styles/<name>/notes/vN.md` (create the style first in step 4, or keep notes in
`work/refs/vN/notes.md` and move them). Text only, never frames.

## Step 4 — Merge into one style (respect the user's mix)

```
node studio.mjs new-style <name> --from v1,v2 --takes "v1:colors;v2:caption,pace,sound"
```
This pre-fills every measured number from the right video (footage tones, pace, merged sound cues,
voice speed) and marks the rest TODO, including text and accent colours you must sample. Fill the TODOs in `styles/<name>/style.json` from your notes.
Schema and meaning of every field: `reference/style-schema.md` (read it once per session).
Rules:
- Each section takes values only from the video(s) the user chose for it. Unclaimed sections
  combine all videos: prefer what most videos share; note disagreements in `note`.
- Every section has `from: ["video#N @ mm:ss", ...]`. No citation, no claim.
- Convert positions to the style canvas (1080x1920 for vertical refs; the reference aspect otherwise).
- Keep graphics inside the phone safe area (x 96-984, y 220-1650 at 1080x1920) and at least 56 px
  apart; if the reference breaks this, resize, never squeeze, and say so in a `note`.
- Captions sit on one fixed line and never jump. Their timing is the **measured** lead from
  `changes` (it can be negative: captions that land a few frames after the word), with ±3 f
  uncertainty from Whisper; store it with `caption.leadMeasured`. Offer "captions slightly early"
  (+2 f) only as an optional tweak.
- **When videos disagree inside a section** (different colours, fonts, caption chips, stage): give
  that section to one video (`--takes`), say so in the section's `note`, and keep the other look as
  a named variant in `style.variants` (e.g. `"peach-stage": { colors, caption, screen }`, cited, with
  the other video's `takes` including `variants`). Ask the user once which look is the default; the
  demo can switch with `"variant"` in demo.json or `render <name> --variant <name>`.
Run `node studio.mjs lint <name>` until it shows 0 to fix.

## Step 5 — Style card

`node studio.mjs card <name>` builds `styles/<name>/card.html` (and `card.md`) from style.json:
swatches, type specimens, caption mock, layout diagram, pace histogram, easing curves with a live
loop, moves with timelines, sound map, rules, all with citations. If a section looks wrong on the
card, fix style.json, not the HTML. Open it for the user (macOS `open`, Windows `start`, Linux `xdg-open`).

## Step 6 — Kit (sound folders)

`new-style` already created `styles/<name>/sfx/<cue-type>/` for every cue in the sound map, plus
`sfx/music/`. Tell the user, in one line per folder, which kind of sound goes where (e.g. "a short
whoosh for graphics coming in"), and where to find free ones (README, "Sound effects"). Never
download or generate sounds as the real result. If they drop nothing, the demo is silent and
`demo/cues.json` lists where each sound would land.

## Step 7 — Demo build

Write `styles/<name>/demo/demo.json` (format: `examples/demo.example.json`):
- **Original words only**, on a neutral topic, 20-30 s at the measured speaking speed
  (voice.wordsPerSec). Never reuse the creator's words, names, logos, brands or face.
- One beat per idea. Fewer, longer beats when the style cuts slowly: beat boundaries are cuts and
  count toward cuts/min (verify flags a script that cuts faster than the style). Extra cuts to reach
  the style's pace go inside beats of any layout: on faces and screens they are punch-ins; mark a
  beat `"hold": true` to keep it whole (e.g. a card list).
- Screen beats: `"layout": "screen"` with `"screen": { src?, mode: full|window, title, rows,
  zooms: [{ at, box: [x,y,w,h], frames? }], cursor: [{ at, x, y, click? }], stack: { count, at }, scroll }`
  (seconds inside the beat, px on the canvas). `src` = a screen recording or image in demo/assets;
  without it a generic UI mock in the style's colours is drawn (never a real product's UI). A split
  beat with `screen` puts the screen in the footage half.
- In-shot motion: `stat` with `countFrom`; titles reveal per `graphics.title.reveal` (type,
  scramble, random); `highlight: [words]` on a title sweeps a highlighter behind them; `cards` with
  `cards: [{number, text, label}]` and optional `focus: [{at, index}]` (default: each card in turn).
- Each beat: `layout` (full / split / graphic) and `graphics`, a list of
  `{ kind, zone?, at?, for?, enter?, ... }` with kind = title (`\n` for stepped lines), stat, marker
  ("#1" with no box), image (`slot`: cover / icon / logo / photo, `text`, `src` from
  `demo/assets/`, `rotate`), icons (`items`), note (handwriting), label (`icon`), card, list.
  `at` / `for` are seconds inside the beat, so several graphics can stagger.
- Without image files, image slots draw generic tiles in the brand colours (never real logos or
  covers). The user can drop their own images in `styles/<name>/demo/assets/` and name them in `src`.
- `emphasis` words get the emphasis weight or colour; `quote: true` uses the quote caption style;
  `noCaption: true` for beats like full-screen number cards.
- If the user dropped a clip of themselves in `styles/<name>/demo/input/`, it becomes the face
  layer (played as is, not cut or captioned). Otherwise a stand-in is drawn: a soft room in the
  reference's footage tones, a person cut-out where the reference's head is, film grain, and a
  "your clip here" tag. Tell the user the demo looks best with their own clip dropped in.
- With a clip (`demo/input/` or `render <name> --input path/to/clip.mp4 --out ...`), the render
  finds the real head (`node studio.mjs face --file clip.mp4`: motion, no model), reframes the clip
  (zoom up to 1.25, never showing an edge, face kept clear of the caption line) toward the reference's
  head position, fits the graphics above the head into the room left, and centres punch-ins on the
  face. Its voice plays if it has one. Check the result with `verify` ("nothing covers the face").

Render: `node studio.mjs render <name>` -> `styles/<name>/demo/demo.mp4` (first run installs
Remotion into `work/remotion`, 1-3 min). Quick checks: `--frames 0-90`, `--scale 0.5`,
`--still 1.5,4 --guides` (stills at those seconds; `45f` = frame 45), `--variant <name>`.
Every command takes times in seconds.

## Step 8 — Proof check and fix loop

1. `node studio.mjs verify <name>`: checks the demo's pace from its shot list (cuts on a stand-in
   are reframes, invisible to pixel detection), where sounds land and how loud, plus lint. Fix OFF.
2. Overlays, for size and position, not only timing. Pick 2-4 pairs (their moment : our moment)
   that show the same kind of thing (a caption, a card, a number, a split):
   `node studio.mjs overlay <name> --ref v2 --pairs 1.42:1.5,16.3:3.9 --guides`
   Read each `-strip.jpg` (theirs | 50/50 | ours). In the onion, edges that do not line up are
   errors: measure the offset in px (strip is half size) and correct style.json (centreY, left,
   fontSize, padding, statSize, zone boxes). Write the correction in the section's `note`.
3. A 12 fps motion strip for each signature move, theirs on the top row, ours below, frame by frame:
   `node studio.mjs overlay <name> --ref v3 --strip --ref-from 0 --ours-from 0 --dur 1.4`. Compare when
   each step lands (+F labels) and correct the move's frames, stagger or easing.
4. One side-by-side sheet for several moments (theirs on top, ours below):
   `node studio.mjs overlay <name> --ref v2 --pairs 11.0:10.9,9.4:13.0,1.5:1.8 --sheet`. Use it to
   judge the whole look (positions, sizes, colours) at a glance before the fine overlays.
5. `node studio.mjs compare <name> --ref v2 --ref-from 14.5 --ours-from 2 --dur 8`: side-by-side
   video; with `--audio both` (default) theirs plays in the left ear and ours in the right.
6. Re-render and repeat until verify is all ok and the overlays line up (2-3 rounds at most;
   say what still differs and why if a difference is inherent, e.g. different line counts).

Proof files live in `work/proof/<name>/` and contain the creator's footage: they are for the user
only. Never put them in `styles/`, never publish them.

## Step 9 — Hand over

Tell the user, briefly:
- The style name and one sentence describing it.
- Paths: `styles/<name>/card.html`, `styles/<name>/demo/demo.mp4`, the proof folder.
- What was measured vs judged, and anything uncertain. Always say the sound map is experimental
  (full-mix detection, not checked by ear) and suggest listening to the compare video.
- What they can do next: drop sounds into `sfx/<type>/`, drop their own clip into
  `demo/input/`, ask for tweaks, or make another style.
- This reminder: **the demo shows the look; a style is a handwriting, not a template.** Every new
  video should invent new graphics inside these rules rather than repeat the demo.

---

## Tweak requests

"Make captions bigger", "less pink", "slower cuts", "use video 3's transitions":
edit only the named fields in `styles/<name>/style.json` (keep citations; add a `note` saying it is
the user's choice, not measured), then `lint`, `card`, `render`, and `verify`. If a tweak needs a new
reference, fetch + measure it as the next `vN` and update only the sections it should own.

## Make another style

Each style is separate. Never merge into or change an existing style unless asked. New references
continue the numbering (`v3`, `v4` ...) or use `fetch --as` to choose; `new-style <other-name>
--from v3,v4`. Styles live side by side in `styles/`.

## When something fails

- Download fails: update yt-dlp (`yt-dlp -U` or the package manager). Private or login-only posts
  cannot be fetched: ask the user to download the file themselves and give you the path.
- No sound track: skip the sound map and say so.
- Font not on Google Fonts or offline: the render falls back to system-ui and warns; pick the next
  closest Google Font.
- Remotion install or render fails: show the last lines of the error; check Node version
  (Remotion needs a recent Node, 20+ recommended) and free disk space.
- Fewer than ~6 shots in a reference: pace numbers are weak; say so and lean on other videos.
