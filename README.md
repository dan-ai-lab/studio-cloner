# Studio Cloner

**Give Claude a few videos you love. Get their editing style back as numbers, a style card, and a demo video in that style.**

Studio Cloner is a free [Claude Code](https://claude.com/claude-code) skill. You share one or more reference videos (YouTube, Instagram, TikTok links or files on your computer). Claude studies them the way an editor would: it measures the colours, fonts, captions, layout, cut pace, motion and sound with scripts, reads only the frames that matter, and saves the result as a reusable style. Then it renders a short demo with **original** words and graphics in that style, and proves the match by laying its frames over the reference.

You choose which videos, how many, and what to take from each one: *"captions from video 2, colours from video 1"* works.

---

## What you get

| | |
|---|---|
| **Screen-led styles** | For AI and tech creators: full-frame UI or floating windows, cut-ins and eased zooms onto a box, a cursor, windows cascading in, numbered cards that focus one at a time, numbers that count up, titles that assemble letter by letter. Your own screen recordings and images go in `styles/<name>/demo/assets/`; otherwise a generic UI mock in the style's colours stands in. |
| **A style card** | One clean HTML page (plus a Markdown copy) that names the style and shows real measured numbers: colours as hex, closest Google Fonts, caption look and position, layout and safe zones, cuts per minute and shot lengths, entrance and exit timings in frames with their easing curves, up to five signature moves with frame-by-frame timelines, and an **experimental sound map** (when hits and whooshes land relative to cuts, and how loud they are compared with the voice; found by scripts on the full mix unless you have Demucs, not yet checked by ear). Every claim cites `video#N @ mm:ss`. |
| **A saved style** | `styles/<name>/` with the card, a `style.json` of design tokens (colours, fonts, timings, easings, caption spec, layout zones, sound cues), notes per video, and folders for your sounds. Keep as many styles as you like side by side. |
| **A demo video** | 20 to 30 seconds, 1080×1920 (or the reference's shape), 30 fps, rendered with [Remotion](https://remotion.dev). Original words and graphics, never the creator's footage, words, logos or face. Titles (gradient or stepped boxes), fill-in captions, image slots that rise from behind the head, handwritten notes, number markers. Without your clip, a stand-in (a soft room in the reference's tones, a person cut-out, film grain) shows where you go. **Drop your own clip into `styles/<name>/demo/input/` and the demo becomes your video in that style.** |
| **A sound layer** | The demo plays your own sound effects at the measured moments and levels. Drop files into `styles/<name>/sfx/<type>/`. No sounds are bundled, so there is no licensing risk. |
| **A proof check** | A side-by-side video (theirs left, ours right; their sound in your left ear, ours in the right) and onion-skin stills (their frame at 50% over ours) that check **size and position**, not just timing. These contain the creator's footage, so they stay in a private `work/` folder that is never shared. |

## What you need

- **Claude Code** (any plan that runs Claude Code).
- **Node.js 18 or newer** (20+ recommended for the demo render).
- **ffmpeg** (includes ffprobe).
- **yt-dlp**, only if you use links.

That's it. No Python, no API keys, no paid services. Optional extras make it a bit sharper:

- **whisper.cpp** for word timings (otherwise it uses the platform's subtitles or reads the captions on screen).
- **Demucs** to separate the voice from the effects (otherwise sound hits are found on the full mix).

Claude checks all of this for you in the first step and tells you exactly what to install.

## Get started

Open Claude Code in any folder and paste this:

```
Install the Studio Cloner skill from https://github.com/dan-ai-lab/studio-cloner :
clone it into a folder called studio-cloner, open that folder, run `node studio.mjs check`,
and tell me in plain words what (if anything) I still need to install.
```

Then, from inside the `studio-cloner` folder, just talk to Claude:

> Study these two videos and make me a style called *bold-facts*. Take the captions from the second one and the colours from the first. https://... https://...

Claude will tell you how long the videos are and roughly how much it will read before it starts.

## For Claude

If you are Claude reading this repo: the skill is **project-scoped**. It lives in
`.claude/skills/studio-cloner/` inside this folder, so Claude Code picks it up when it is opened here.
Nothing needs to be copied to `~/.claude/skills`. Read `.claude/skills/studio-cloner/SKILL.md` and
follow its steps; the field reference is `.claude/skills/studio-cloner/reference/style-schema.md`.
Run everything through `node studio.mjs <command>` from this folder. Keep creator media in `work/`.

## How it works

1. **Setup check.** Confirms node, ffmpeg and yt-dlp, and says which optional extras are missing and what that means.
2. **Intake and cost estimate.** Your videos, what to take from which, a name. Before any work, Claude tells you the total minutes and about how many still images it will read.
3. **Measure (scripts, on your computer).** Each video is normalised to 30 fps. Scripts find every cut and transition, compute the pace, sample the colours from pixels, map the sound (loudness, voice level, hits, whooshes, music bed) and align it with the cuts.
4. **Read like an editor.** Claude reads an overview sheet (one frame per second, timestamps burned in) and dense 12 fps bursts only around the moments the scripts flagged. It measures entrances and exits frame by frame instead of guessing, and writes notes per video.
5. **Merge.** One style, respecting your mix choices, with a citation for every value.
6. **Style card.** `styles/<name>/card.html`.
7. **Demo.** Original script, rendered with Remotion through a small kit (captions, title cards, numbers, lists, layout zones, entrances and exits with the measured easing, cut rhythm, sound cues).
8. **Proof and fix loop.** The demo is re-measured with the same scripts (pace, where each sound lands, its level), then overlaid on the reference. Anything off by size or position gets corrected and re-rendered.
9. **Hand over.** Paths, what was measured versus judged, and what to do next.

A style is a **handwriting, not a template**. The demo shows the look. Each new video should invent new graphics inside the same rules, not copy the demo.

## Compared with "one-minute, one-video" style tools

| | Typical style-copy skill | Studio Cloner |
|---|---|---|
| Videos | One | One or many, you choose |
| How much of each video | The first minute | The whole video |
| Mix and match | No | Yes: "captions from 2, colours from 1" |
| How it measures | Looks at frames | Scripts measure cuts, colours, motion and sound; Claude reads sampled sheets |
| Timings | Usually eyeballed | In frames at 30 fps, with fitted easing curves |
| Sound | Not covered | Sound map (hit types, timing vs cuts, level vs voice) and a sound layer in the demo |
| Saved, reusable styles | Usually a one-off output | `styles/<name>/` side by side, tweakable later |
| Proof | Usually none | Re-measured demo, side-by-side video, onion-skin overlays for size and position |
| Cost estimate | Rarely given | Estimate before starting; only sampled frames are read |

## Commands (Claude runs these for you)

```
node studio.mjs check                      setup check
node studio.mjs estimate <links/files>     length and how many stills Claude will read
node studio.mjs fetch <link|file> [...]    download / copy into work/refs/v1, v2 ...
node studio.mjs measure v1 v2              cuts, sound, colours, overview and burst sheets
node studio.mjs words v1                   word timings (whisper.cpp or subtitles)
node studio.mjs motion v1 12.0-12.8        measure one entrance/exit (frames, easing, box)
node studio.mjs face --file my-take.mp4    find the head in your own clip (used automatically by render)
node studio.mjs changes v1 --region ...    when captions change, and lead vs the spoken word
node studio.mjs pick v1 12.4 540,1500      exact colour at a pixel
node studio.mjs new-style <name> --from v1,v2 --takes "v1:colors;v2:caption,pace"
node studio.mjs lint <name>                safe area, spacing, citations
node studio.mjs card <name>                style card (HTML + Markdown)
node studio.mjs render <name> [--input my-take.mp4]   demo video, optionally on your own clip
node studio.mjs verify <name>              re-measure the demo against the style
node studio.mjs overlay <name> --ref v2 --pairs 1.4:1.5,16.3:3.9 [--sheet]
node studio.mjs overlay <name> --ref v3 --strip --ref-from 0 --ours-from 0 --dur 1.4   12 fps motion strip
node studio.mjs render <name> --variant <name> | --still 1.5,4 (seconds; 45f = frame)
node studio.mjs compare <name> --ref v2 --ref-from 14.5 --ours-from 2
```

## Sound effects

The sound map is **experimental**: without Demucs, hits are found on the full mix (voice + music + effects), so some can be speech or music beats, and nobody has verified the detection by ear yet. Treat the cue times and levels as a starting point and listen to the compare video (their sound in your left ear, ours in the right).

No sound files ship with Studio Cloner. After a style is made, its `sfx/` folder has one sub-folder per sound type the reference uses (`whoosh`, `hit`, `pop`, `boom`, `click` ...) plus `music/`. Drop your own files in; several files in one folder rotate. Free places to look (always check each sound's licence):

- Pixabay sound effects (free licence, no attribution required)
- Freesound.org (filter by CC0 for no attribution)
- Mixkit free sound effects
- The YouTube Audio Library (for use in YouTube videos)

## Folder layout

```
studio.mjs                          one command line for everything
.claude/skills/studio-cloner/       the skill (SKILL.md), scripts and field reference
template/                           the Remotion project the demo is rendered from
examples/                           a made-up example style.json and demo script
styles/                             your saved styles (ignored by git)
work/                               downloads, sheets, proofs, Remotion install (ignored by git)
```

## FAQ

**Is it OK to copy someone's style?** Studying how a video is edited (pace, colours, type, timing) is how editors learn. Studio Cloner never puts the creator's footage, words, logos or face into your style or demo, and the proof files that do contain their footage stay private in `work/`. Do credit your inspiration when it is obvious, and don't present someone else's look as your invention.

**Does it edit my own video?** Not in this version. You can drop a clip of yourself into `styles/<name>/demo/input/` and the demo will use it as the face layer, but it does not cut or caption it.

**How much does it cost?** The skill is free. Claude's usage depends on your plan; the estimate step tells you how many images it will read before starting (about 1,600 tokens each). Measuring happens on your computer.

**Do I need Python?** No. Only Demucs (optional) needs it.

**Windows?** Written to be cross-platform (no shell tricks, paths with spaces work), but so far tested on macOS only. Reports welcome.

**Remotion licence?** Remotion is free for individuals and for companies of up to 3 people. Larger companies need a [Remotion company licence](https://remotion.dev/license). Studio Cloner's own code is MIT.

## Troubleshooting

- **A link won't download**: update yt-dlp (`yt-dlp -U`, or `brew upgrade yt-dlp`). Instagram and TikTok often ask for a login: Claude retries with `--cookies-from-browser chrome` (or safari, firefox, edge), which uses the login already in your browser. Private posts still can't be fetched; download the file yourself and give Claude the path.
- **"n challenge solving failed" warnings from YouTube**: yt-dlp wants a JavaScript helper. Install deno (`brew install deno`, or from deno.com) and update yt-dlp. Downloads usually work anyway, sometimes at lower quality. Subtitles may be refused (HTTP 429); the video is kept and word timings come from whisper.cpp or the on-screen captions.
- **"ffmpeg features missing"**: install a full ffmpeg build (Homebrew, apt, or the Gyan build on Windows).
- **The demo font looks generic**: the font could not be downloaded from Google Fonts (offline, or not a Google Font). Ask Claude for the next closest Google Font.
- **The first render is slow**: it installs Remotion into `work/remotion` once (1 to 3 minutes).
- **The sound map has odd hits**: without Demucs, hits are found on the full mix, so some speech sounds and music beats can look like hits. Speech-like ones are marked low-confidence and ignored, but music beats can pass; listen to the compare video (theirs in the left ear) and install Demucs for a cleaner map.
- **The demo person is a stand-in**: that is on purpose (no one's real face). Drop a clip of yourself into `styles/<name>/demo/input/` and render again. Images for covers or icons go in `styles/<name>/demo/assets/`.
- **Video looks squashed**: should not happen (pixel aspect is corrected at fetch). If it does, re-fetch with `--force` and report it.

## Credits

Built on [Remotion](https://remotion.dev), [FFmpeg](https://ffmpeg.org), [yt-dlp](https://github.com/yt-dlp/yt-dlp), optionally [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and [Demucs](https://github.com/facebookresearch/demucs), and [Google Fonts](https://fonts.google.com).

MIT licence © 2026 Danai Lab. Remotion has its own licence (see above).

[Lire en français](README.fr.md)
