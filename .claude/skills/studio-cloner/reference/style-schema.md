# style.json — field reference

Units: **frames at 30 fps**, **px at the style canvas** (1080x1920 for vertical), colours `#RRGGBB`.
Every section carries `from: ["video#N @ mm:ss", ...]` (the cited video must be one chosen for that
section) and may carry a free-text `note`. A colour field can hold a token name (`"accent"`) or a raw
hex. Full example: `examples/style.example.json`.

## Identity and sources
| Field | Meaning |
|---|---|
| `name`, `displayName`, `summary` | folder name; human name; one sentence a stranger could picture |
| `sources[]` | `{id, url, title, takes[]}`: which sections each video supplied |
| `canvas` | `{width, height, fps}` of the demo |
| `safeArea` | `{x, y, w, h, minGap}`; default for 9:16 is x 96-984, y 220-1650, gap 56 |

## Colours
| Field | Meaning |
|---|---|
| `colors` | brand tokens sampled from text and graphic pixels: `background, surface, text, accent, accent2, highlight, muted, onAccent` + any extra (e.g. `pill`, `upcoming`) |
| `footage.palette` | whole-frame tones (wall, shirt, desk). Only tint the stand-in; never shown as brand swatches |
| `palette[]` | measured clusters `{hex, share, role}` |

## Fonts (closest Google Fonts)
`fonts.display` (numbers, cards), `fonts.title` (titles, defaults to display), `fonts.body`, `fonts.caption`, `fonts.label` (defaults to body),
`fonts.note` (handwriting, default Caveat), `fonts.quote` (defaults to caption italic). Each:
`{family, weight, italic?, traits}`: traits describe letterforms only, never on-screen words.

## Captions
| Field | Meaning |
|---|---|
| `caption.mode` | `word`, `phrase` (`wordsPerGroup`), `line` |
| `fontSize, lineHeight, letterSpacing, uppercase, color, charWidthEm` | text look; `charWidthEm` breaks lines so the box hugs the widest one |
| `highlight` | `{type: color/box/scale/underline/none, color, textColor?}` on the word being spoken |
| `fill` | `{spoken, upcoming}`: fill-in captions, spoken words keep their colour |
| `emphasis` | `{weight?, color?, italic?}` for demo `emphasis` words |
| `quote` | `{color, italic}`: second caption style for beats with `quote: true` |
| `stroke / shadow / box` | `{width,color}` / CSS text-shadow / `{color, opacity, radius, padX, padY, perLine?}`; `perLine` = stepped boxes |
| `lineColors` | colour per line (two-tone labels) |
| `centerY, align, left, maxWidth` | the fixed line captions sit on; `left` when `align: left` |
| `leadFrames` | the measured lead (positive = before the word, negative = after it), ±3 f; `leadMeasured` = `{medianFrames, perVideo, uncertaintyFrames}`; each group holds until the next starts |
| `enter` | Anim when a new group appears (a replacing group swaps in place, no blink) |

## Layout
| Field | Meaning |
|---|---|
| `layout.zones.face` | the head box. Captions and graphics stay off it unless `layout.allowOverFace` |
| `layout.zones.*` | named boxes `{x,y,w,h}`: `graphic`, `caption`, `image` (its bottom edge is the mask a cover rises from), `marker`, `note`, plus any names the demo uses (`icons`, `label`, `noteTop` ...) |
| `layout.eyeLineY` | punch-ins scale around this line |
| `layout.layouts`, `layout.split` | which of `full`, `split`, `graphic`; `{ratio, order}` |
| `layout.graphicBackground` | colour token behind `graphic` layout shots |

## Screens
| Field | Meaning |
|---|---|
| `layout.primary` | `screen` for screen-led styles (the card shows a screen mock-up) |
| `screen.mode` | `full` (UI fills the frame) or `window` (floating window on a background) |
| `screen.background, surface, ink, line` | stage colours (one colour or a vertical gradient list) and mock UI colours |
| `screen.window` | `{x, y, w, h, radius, shadow}` of the floating window |
| `screen.zoom` | `{frames, easing}` default for punch-ins onto a box (`frames: 0` = cut-in) |
| `screen.scrollPxPerSec, stackStagger, dock, dockY, cursor{size,color}` | slow scroll, window cascade spacing, a dock row, cursor look |
| `layout.split.seamShade` | dark fade at the seam when a screen sits above the speaker |

## Variants
`variants: { name: { note, from, colors?, caption?, screen?, graphics?, ... } }`: a second look kept
when references disagree. Merged over the style by `render --variant name` or `"variant"` in demo.json.

## Pace and motion
| Field | Meaning |
|---|---|
| `pace.cutsPerMin, medianShotFrames, shotFrames{p10,p90}, distribution` | measured by `cuts` (adaptive threshold) |
| `pace.punchIns` | scales alternated on jump cuts, e.g. `[1, 1.14, 1.06]` |
| `pace.transition` | `{type: cut/dissolve/slide/whip/flash, frames}` |
| `motion.enter / exit` | Anim for graphics |
| `motion.imageEnter` | Anim for image slots and icons (e.g. `rise` = up from behind the head) |
| `motion.graphicDelayFrames, listStaggerFrames` | landing after the cut; gap between items |
| `motion.shotDrift` | `{zoomPerSec, panXPerSec}`: slow continuous drift on every shot |

**Anim**: `{type, frames, easing: [x1,y1,x2,y2] or a name, distance?, fromScale?, blur?}`, type
`pop, scale, fade, slide-up, slide-down, slide-left, slide-right, wipe, drop, rise, none`.

## Graphics
| Field | Meaning |
|---|---|
| `graphics.title` | `{size, lineHeight, uppercase, color, gradient[], gradientAngle (90 = left to right), box{...,perLine}, shadow, letterSpacing}` |
| `graphics.title.reveal` | `{type: none/type/scramble/random, stagger (f per letter), frames}` |
| `graphics.title.sweep` | `{color, frames}`: highlighter behind a title's `highlight` words |
| `graphics.count` | `{frames, easing}`: stats with `countFrom` count up |
| `graphics.cards` | `{bg, fg, numberColor, border, radius, dimOpacity, focusScale, frames, size, width}`: focus/dim card lists |
| `graphics.label` | `{size, color, bg (null = no pill), radius}`; labels use the body/label font |
| `graphics.marker` | `{size, color, shadow}`: bare numbers like "#1", no box |
| `graphics.note` | `{size, color, rotate}`: handwriting |
| `graphics.image` | `{size, iconSize, radius, shadow, gap}` |
| `graphics.*` (cards) | `radius, padding, border, shadow, bg, fg, accent, subColor, statColor, statSize, titleOnCard, align, hug` |

## Moves, sound, voice, rules
| Field | Meaning |
|---|---|
| `moves[]` | up to ~5: `{name, what, timeline:[{frame, state}], kit, from}`; frame 0 = the trigger |
| `sound.method` | `full-mix` or `stems` (Demucs); the sound map is experimental either way |
| `sound.cues[].nearTriggerShare` | measured share of hits that land near a cut / visual change |
| `sound.voiceRefDb` | nominal voice level when the demo has no voice (-20 dBFS) |
| `sound.cues[]` | `{type (= sfx folder), on, offsetFrames, levelVsVoiceDb, every, from}`; one cue per type |
| `sound.cues[].on` | `start, cut, beat, graphic-in, graphic-out, caption, caption-emphasis, list-item` |
| `sound.bed` | `{present, levelVsVoiceDb}`; file from `sfx/music/` |
| `voice.wordsPerSec` | speaking speed used to time the demo words |
| `rules[]` | 2-4 handwriting rules seen in every reference |

Levels: voice = median of the 50 ms windows where someone talks; an effect = its loudest 50 ms
window. `levelVsVoiceDb` = effect minus voice, the same when measuring and when playing.

## demo.json
```
{ "durationSec": 24,
  "beats": [ { "say": "Original line.", "layout": "full|split|graphic", "sec": 4.5,
               "emphasis": ["word"], "quote": false, "noCaption": false,
               "graphics": [ { "kind": "title", "text": "Line one\nLine two" },
                             { "kind": "image", "slot": "cover", "text": "Made-up title", "src": "cover.png", "rotate": -4 },
                             { "kind": "icons", "items": ["A", "B"], "zone": "icons", "at": 0.4 },
                             { "kind": "note", "text": "handwritten aside", "at": 1.2, "for": 2 },
                             { "kind": "marker", "text": "#1" }, { "kind": "label", "text": "Name", "icon": "N" } ] } ] }
```
Beat boundaries are always cuts and count toward the style's cuts/min; extra jump cuts fill the
longest beats. `at` / `for` are seconds inside the beat. Images come from `demo/assets/`.
