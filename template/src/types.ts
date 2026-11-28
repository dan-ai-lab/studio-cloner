// Shape of the plan that `node studio.mjs render` builds and passes as props.
// All times are in frames at plan.fps; all positions in px at plan.canvas size.

export type Bezier = [number, number, number, number];
export type Rect = { x: number; y: number; w: number; h: number };
export type Anim = {
  type: 'pop' | 'scale' | 'fade' | 'slide-up' | 'slide-down' | 'slide-left' | 'slide-right' | 'wipe' | 'drop' | 'rise' | 'none';
  frames: number;
  easing: Bezier;
  distance?: number; // px for slides
  fromScale?: number; // for pop/scale
  blur?: number; // px of motion blur at the start of the move
};

export type Colors = Record<string, string>;
export type FontRef = { family: string; weight: number; italic?: boolean };
export type Box = { color: string; opacity: number; radius: number; padX: number; padY: number; perLine?: boolean };

export type CaptionSpec = {
  mode: 'word' | 'phrase' | 'line';
  wordsPerGroup: number;
  uppercase: boolean;
  font: FontRef;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  maxWidth: number;
  color: string;
  highlight: { type: 'color' | 'box' | 'scale' | 'underline' | 'sweep' | 'none'; color: string; textColor?: string; frames?: number };
  /** fill-in captions: words already spoken keep `spoken`, words still to come show `upcoming` */
  fill: { spoken: string; upcoming: string } | null;
  /** emphasis words (demo.json "emphasis"): heavier weight and/or another colour */
  emphasis: { weight?: number; color?: string; italic?: boolean } | null;
  /** second caption style for quotes (beats with "quote": true) */
  quote: { font: FontRef; color: string; italic: boolean } | null;
  stroke: { width: number; color: string } | null;
  shadow: string | null;
  box: Box | null;
  centerY: number;
  left: number;
  lineColors: string[] | null;
  align: 'center' | 'left';
  enter: Anim;
};

export type TitleSpec = {
  font: FontRef;
  size: number;
  lineHeight: number;
  uppercase: boolean;
  color: string;
  gradient: string[] | null; // gradient text
  gradientAngle: number; // 180 = top to bottom, 90 = left to right
  reveal: { type: 'none' | 'type' | 'scramble' | 'random'; frames: number; stagger: number }; // letter-by-letter reveals (random = letters pop in, in random order)
  sweep: { color: string; frames: number } | null; // highlighter sweep behind `highlight` words
  box: Box | null; // perLine: stepped boxes, one per line
  shadow: string | null;
  letterSpacing: number;
};

export type GraphicSpec = {
  radius: number;
  padding: number;
  border: { width: number; color: string } | null;
  shadow: string | null;
  bg: string;
  fg: string;
  accent: string;
  titleFont: FontRef;
  bodyFont: FontRef;
  labelFont: FontRef;
  titleSize: number;
  bodySize: number;
  titleOnCard: boolean;
  uppercaseTitles: boolean;
  align: 'center' | 'left';
  hug: boolean;
  subColor: string;
  statColor: string;
  statSize: number;
  letterSpacing: number;
  title: TitleSpec;
  marker: { font: FontRef; size: number; color: string; shadow: string | null };
  note: { font: FontRef; size: number; color: string; rotate: number };
  image: { size: number; iconSize: number; radius: number; shadow: string | null; gap: number };
  label: { font: FontRef; size: number; color: string; bg: string | null; radius: number };
  count: { frames: number; easing: Bezier }; // stat numbers counting up
  cards: { bg: string; fg: string; numberColor: string; border: string; radius: number; dimOpacity: number; focusScale: number; frames: number; size: number; width: number };
};

export type ScreenShot = {
  from: number; mode: 'full' | 'window'; src: string | null; title: string; rows: string[]; active: number; scrollPxPerSec?: number;
  zooms: { from: number; frames: number; easing: Bezier; box: [number, number, number, number] | null }[];
  cursor: { at: number; x: number; y: number; click?: boolean }[];
  stack?: { count: number; stagger: number; from: number }; // windows popping in one after another
};
export type ScreenSpec = {
  background: string[]; surface: string; ink: string; line: string; scrollPxPerSec: number;
  window: { x: number; y: number; w: number; h: number; radius: number; shadow: string | null };
  dock: boolean; dockY: number; cursor: { size: number; color: string };
};
export type Shot = { from: number; to: number; layout: 'full' | 'split' | 'graphic' | 'screen'; punch: number; offsetX: number; beat: number; screen?: ScreenShot };
export type Graphic = {
  from: number;
  to: number;
  kind: 'title' | 'stat' | 'list' | 'card' | 'label' | 'marker' | 'image' | 'icons' | 'note' | 'cards';
  countFrom?: number; // stat counts up from this value
  highlight?: string[]; // title words that get the highlighter sweep
  cards?: { text: string; label?: string; number?: string }[];
  focus?: { at: number; index: number }[]; // which card is active (absolute frames)
  text?: string;
  value?: string;
  label?: string;
  items?: string[];
  src?: string | null; // image file (public/run/assets/...) or null for a generated stand-in tile
  srcs?: (string | null)[];
  slot?: 'icon' | 'cover' | 'logo' | 'photo';
  zone: Rect;
  mask: boolean; // clip at the zone's bottom edge (rise from behind the head)
  rotate?: number; // degrees, e.g. a slightly tilted cover
  icon?: string; // label with a small icon tile in front (letter or name)
  enter: Anim;
  exit: Anim;
  stagger?: number;
};
export type Word = { text: string; from: number; to: number; emph?: boolean };
export type CaptionGroup = { from: number; to: number; words: Word[]; lines: number[][]; quote: boolean; contiguous: boolean };
export type SfxEvent = { frame: number; type: string; on: string; src: string | null; volume: number };

export type Plan = {
  name: string;
  displayName: string;
  fps: number;
  durationInFrames: number;
  canvas: { width: number; height: number };
  colors: Colors;
  footage: string[]; // tones measured from the reference footage, used only for the stand-in
  safeArea: Rect & { minGap: number };
  zones: Record<string, Rect>;
  face: Rect; // where the head sits
  frame: { s: number; tx: number; ty: number } | null; // reframing of the user's own clip
  eyeLineY: number;
  split: { ratio: number; order: 'footage-top' | 'face-top'; seamShade: boolean };
  transition: { type: 'cut' | 'dissolve' | 'slide' | 'whip' | 'flash'; frames: number };
  graphicBackground: string;
  screen: ScreenSpec;
  shotDrift: { zoomPerSec: number; panXPerSec: number };
  caption: CaptionSpec;
  graphics: GraphicSpec;
  shots: Shot[];
  overlays: Graphic[];
  captions: CaptionGroup[];
  sfx: SfxEvent[];
  bed: { src: string; volume: number } | null;
  input: { src: string; hasAudio: boolean } | null;
  fonts: { family: string; weight: number; italic?: boolean; src: string }[];
  guides: boolean;
  placeholderLabel: string;
};
