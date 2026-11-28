// Turns style.json + demo/demo.json into a frame-exact plan for the Remotion template.
// All the timing logic lives here (plain JS), so the template only draws what it is told and
// the same numbers can be printed as a cue sheet and re-checked by `verify`.

export const EASINGS = {
  linear: [0, 0, 1, 1], ease: [0.25, 0.1, 0.25, 1], easeIn: [0.42, 0, 1, 1], easeOut: [0, 0, 0.58, 1], easeInOut: [0.42, 0, 0.58, 1],
  easeOutQuad: [0.5, 1, 0.89, 1], easeOutCubic: [0.33, 1, 0.68, 1], easeOutQuart: [0.25, 1, 0.5, 1], easeOutQuint: [0.22, 1, 0.36, 1],
  easeOutExpo: [0.16, 1, 0.3, 1], easeInCubic: [0.32, 0, 0.67, 0], easeInOutCubic: [0.65, 0, 0.35, 1], easeOutBack: [0.34, 1.56, 0.64, 1],
  easeInBack: [0.36, 0, 0.66, -0.56], snappy: [0.2, 0.9, 0.3, 1.2],
};

export function scaledSafeArea(canvas, safe) {
  if (safe) return { minGap: 56, ...safe };
  const kx = canvas.width / 1080, ky = canvas.height / 1920;
  if (canvas.height > canvas.width) return { x: Math.round(96 * kx), y: Math.round(220 * ky), w: Math.round(888 * kx), h: Math.round(1430 * ky), minGap: Math.round(56 * kx) };
  const m = Math.round(canvas.width * 0.06); return { x: m, y: m, w: canvas.width - 2 * m, h: canvas.height - 2 * m, minGap: Math.round(canvas.width * 0.03) };
}

export function anim(a, fallback) {
  const x = { ...(fallback || { type: 'fade', frames: 6, easing: EASINGS.easeOut }), ...(typeof a === 'string' ? { type: a } : a || {}) };
  if (typeof x.easing === 'string') x.easing = EASINGS[x.easing] || EASINGS.easeOut;
  if (!Array.isArray(x.easing) || x.easing.length !== 4) x.easing = EASINGS.easeOut;
  x.easing = x.easing.map(Number); x.easing[0] = Math.min(1, Math.max(0, x.easing[0])); x.easing[2] = Math.min(1, Math.max(0, x.easing[2]));
  x.frames = Math.max(0, Math.round(Number(x.frames) || 0));
  return x;
}

const strip = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !['from', 'note', 'roles', 'candidates'].includes(k)));
function rng(seedStr) { let h = 1779033703 ^ seedStr.length; for (const ch of seedStr) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); let a = h >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Every font the style uses. label = body unless set; note = handwriting; quote = caption italic unless set. */
export function fontList(style) {
  const f = style.fonts || {};
  const pick = (k, d) => ({ family: f[k]?.family || d.family, weight: Number(f[k]?.weight || d.weight), ...((f[k]?.italic ?? d.italic) ? { italic: true } : {}) });
  const display = pick('display', { family: 'Inter', weight: 800 });
  const body = pick('body', { family: 'Inter', weight: 500 });
  const caption = pick('caption', { family: body.family, weight: 800 });
  const label = pick('label', body);
  const note = pick('note', { family: 'Caveat', weight: 600 });
  const quote = pick('quote', { family: caption.family, weight: caption.weight, italic: true });
  const title = pick('title', display);
  return { display, body, caption, label, note, quote, title };
}

/** The head box: layout.zones.face (where the face sits in the reference). Defaults to a centred head. */
export function faceBox(style, canvas) {
  const z = style.layout?.zones?.face;
  if (z && !(z.w >= canvas.width * 0.95 && z.h >= canvas.height * 0.95)) return z;
  const W = canvas.width, H = canvas.height;
  return H > W ? { x: Math.round(W * 0.33), y: Math.round(H * 0.27), w: Math.round(W * 0.34), h: Math.round(H * 0.2) } : { x: Math.round(W * 0.38), y: Math.round(H * 0.18), w: Math.round(W * 0.24), h: Math.round(H * 0.36) };
}

/** A named alternate look: style.variants[name] is merged over the style (deep for objects). */
export function applyVariant(style, name) {
  if (!name) return style;
  const v = style.variants?.[name]; if (!v) throw new Error(`No variant "${name}" in this style. Variants: ${Object.keys(style.variants || {}).join(', ') || 'none'}`);
  const merge = (a, b) => { if (Array.isArray(b) || typeof b !== 'object' || b === null) return b; const o = { ...(a || {}) }; for (const [k, x] of Object.entries(b)) o[k] = merge(o[k], x); return o; };
  const { variants, ...base } = style; const out = merge(base, v); out.variants = variants; out.activeVariant = name; return out;
}

/** Default zones built around the head so nothing covers the face unless the style says so. */
export function defaultZones(style, canvas, safe) {
  const face = faceBox(style, canvas); const gap = safe.minGap; const z = { ...(style.layout?.zones || {}) };
  const above = face.y - gap - safe.y;
  z.face = face;
  z.graphic ||= above >= 200 ? { x: safe.x, y: safe.y, w: safe.w, h: above } : { x: safe.x, y: face.y + face.h + gap, w: safe.w, h: Math.round(safe.h * 0.3) };
  z.image ||= { x: safe.x, y: safe.y, w: safe.w, h: Math.max(160, Math.round(face.y + face.h * 0.12 - safe.y)) };
  z.marker ||= { x: safe.x, y: Math.round(face.y + face.h * 1.45), w: safe.w, h: Math.round(face.h * 0.9) };
  z.caption ||= { x: safe.x, y: Math.round(safe.y + safe.h * 0.74), w: safe.w, h: Math.round(safe.h * 0.14) };
  z.note ||= { x: safe.x, y: Math.max(safe.y, z.graphic.y + z.graphic.h - 140), w: safe.w, h: 140 };
  return z;
}

/**
 * The user's own clip rarely frames the head where the reference does. Reframe it (zoom <= maxZoom,
 * never showing an edge) to bring the head toward the style's head box while keeping it clear of the
 * caption line, then fit the zones above the head into the room that is left (scaled, never squeezed).
 */
export function fitToClip(det, styleFace, zones, safe, canvas, captionTop, maxZoom = 1.25) {
  const W = canvas.width, H = canvas.height; const scx = styleFace.x + styleFace.w / 2, scy = styleFace.y + styleFace.h / 2;
  const dcx = det.x + det.w / 2, dcy = det.y + det.h / 2;
  let best = null;
  for (let s = 1; s <= maxZoom + 1e-9; s += 0.01) {
    const tx = Math.min(0, Math.max(W * (1 - s), scx - s * dcx)), ty = Math.min(0, Math.max(H * (1 - s), scy - s * dcy));
    const f = { x: Math.round(s * det.x + tx), y: Math.round(s * det.y + ty), w: Math.round(s * det.w), h: Math.round(s * det.h) };
    const clear = f.y + f.h <= captionTop - safe.minGap;
    const score = Math.abs(f.y + f.h / 2 - scy) + 0.3 * Math.abs(f.h - styleFace.h) + 150 * (s - 1) + (clear ? 0 : 1e6);
    if (!best || score < best.score) best = { s: Math.round(s * 100) / 100, tx: Math.round(tx), ty: Math.round(ty), face: f, score, clear };
  }
  // zones that sit above the reference's head are mapped into the band above the new head
  const k = Math.max(0.5, Math.min(1.25, (best.face.y - safe.minGap - safe.y) / Math.max(1, styleFace.y - safe.minGap - safe.y)));
  const out = {};
  for (const [n, z] of Object.entries(zones)) {
    if (n === 'face') continue;
    if (z.y + z.h <= styleFace.y + styleFace.h * 0.25) out[n] = { x: z.x, y: Math.round(safe.y + (z.y - safe.y) * k), w: z.w, h: Math.round(z.h * k) };
    else out[n] = z;
  }
  out.face = best.face;
  return { frame: { s: best.s, tx: best.tx, ty: best.ty }, face: best.face, zones: out, k: Math.round(k * 100) / 100, clear: best.clear };
}

/**
 * @param style  parsed style.json
 * @param demo   parsed demo.json
 * @param opt    { sfxFiles: {type: [{src, levelDb}]}, voiceRefDb, input, fonts, guides, bed, assets: {file: publicPath} }
 */
export function buildPlan(style, demo, opt = {}) {
  const fps = style.canvas?.fps || 30;
  const canvas = { width: style.canvas?.width || 1080, height: style.canvas?.height || 1920 };
  const W = canvas.width, H = canvas.height;
  const safe = scaledSafeArea(canvas, style.safeArea);
  const F = fontList(style);
  const rand = rng(style.name || 'style');
  let zones = defaultZones(style, canvas, safe);
  const gap = safe.minGap;
  // with the user's own clip: reframe it and fit the graphics around their real head
  let frame = null, fitK = 1;
  if (opt.inputFace) {
    const capTop = (style.caption?.centerY || zones.caption.y + zones.caption.h / 2) - (style.caption?.fontSize || 60) * 0.8;
    const fit = fitToClip(opt.inputFace, zones.face, zones, safe, canvas, capTop, style.layout?.maxClipZoom ?? 1.25);
    zones = fit.zones; frame = { ...fit.frame, detected: opt.inputFace, k: fit.k, clear: fit.clear }; fitK = fit.k;
  }
  const face = zones.face;

  // ---------- beats -> frames ----------
  const wps = style.voice?.wordsPerSec || 2.7;
  const beats = (demo.beats || []).map((b) => ({ ...b, words: String(b.say || '').split(/\s+/).filter(Boolean) }));
  if (!beats.length) throw new Error('demo.json has no beats. Write a few short original lines first.');
  const raw = beats.map((b) => b.sec || b.words.length / wps + 0.3);
  const total = demo.durationSec || raw.reduce((a, b) => a + b, 0);
  const k = total / raw.reduce((a, b) => a + b, 0);
  let acc = 0; const bounds = [0];
  for (const r of raw) { acc += r * k; bounds.push(Math.round(acc * fps)); }
  const durationInFrames = bounds[bounds.length - 1];

  // ---------- shots: hit the style's cuts/min; beat boundaries count as cuts ----------
  const pace = style.pace || {};
  const med = pace.medianShotFrames || Math.round(fps * 2.5);
  const p10 = Math.max(8, pace.shotFrames?.p10 || Math.round(med * 0.5)), p90 = pace.shotFrames?.p90 || Math.round(med * 1.8);
  const sample = () => { const u = rand(); return Math.round(u < 0.5 ? p10 + (med - p10) * Math.pow(u / 0.5, 0.7) : med + (p90 - med) * Math.pow((u - 0.5) / 0.5, 1.5)); };
  const target = pace.cutsPerMin ? Math.round((pace.cutsPerMin * durationInFrames) / fps / 60) : Math.round(durationInFrames / med) - 1;
  const segs = beats.map((b, i) => ({ from: bounds[i], to: bounds[i + 1], beat: i, layout: b.layout || 'full' }));
  let extra = Math.max(0, target - (beats.length - 1));
  while (extra > 0) {
    // any layout can take extra cuts (on screens and graphics a cut is a punch-in); `hold: true` keeps a beat whole
    const s = segs.filter((x) => !beats[x.beat].hold).sort((a, b) => (b.to - b.from) - (a.to - a.from))[0];
    if (!s || s.to - s.from < 2 * p10) break;
    const cut = s.from + Math.min(Math.max(sample(), p10), s.to - s.from - p10);
    segs.push({ ...s, from: cut }); s.to = cut; extra--;
  }
  segs.sort((a, b) => a.from - b.from);
  const punches = pace.punchIns?.length ? pace.punchIns : [1, 1.12];
  const offsets = opt.inputFace ? [0] : [0, -0.028, 0.022]; // small reframes so jump cuts read on the stand-in (a real clip punches in on the face only)
  const sp = style.screen || {}; const zoomDef = anim(sp.zoom, { type: 'scale', frames: 12, easing: EASINGS.easeInOutCubic });
  const screenOf = (bi) => {
    const b = beats[bi]; if (b.layout !== 'screen' && !(b.layout === 'split' && b.screen)) return undefined; const sc = b.screen || {}; const a = bounds[bi]; const at = (x) => a + Math.round((x || 0) * fps);
    return { from: a, mode: sc.mode || sp.mode || 'full', src: sc.src ? (opt.assets || {})[sc.src] || null : null, title: sc.title || 'Today', rows: sc.rows || ['First task', 'Second task', 'Third task', 'Fourth task'], active: sc.active ?? 1,
      ...(sc.scroll !== undefined ? { scrollPxPerSec: sc.scroll } : {}),
      zooms: (sc.zooms || []).map((z) => ({ from: at(z.at), frames: z.frames ?? zoomDef.frames, easing: anim(z, zoomDef).easing, box: z.box || null })),
      cursor: (sc.cursor || []).map((c) => ({ at: at(c.at), x: c.x, y: c.y, ...(c.click ? { click: true } : {}) })),
      ...(sc.stack ? { stack: { count: sc.stack.count ?? 6, stagger: sc.stack.stagger ?? sp.stackStagger ?? 4, from: at(sc.stack.at) } } : {}) };
  };
  const shots = segs.map((s, i) => ({ from: s.from, to: s.to, layout: s.layout, punch: punches[i % punches.length], offsetX: Math.round(offsets[i % offsets.length] * W), beat: s.beat, ...(screenOf(s.beat) ? { screen: screenOf(s.beat) } : {}) }));

  // ---------- graphics ----------
  const m = style.motion || {};
  const enter = anim(m.enter, { type: 'pop', frames: 7, easing: EASINGS.easeOutBack });
  const exit = anim(m.exit, { type: 'fade', frames: 5, easing: EASINGS.easeIn });
  const imageEnter = anim(m.imageEnter, { type: 'rise', frames: 12, easing: EASINGS.easeOutCubic });
  const split = { ratio: 0.5, order: 'footage-top', seamShade: false, ...(style.layout?.split || {}) };
  const assets = opt.assets || {};
  const overlays = [];
  beats.forEach((b, i) => {
    const list = [...(b.graphics || []), ...(b.graphic ? [b.graphic] : [])];
    for (const gr of list) {
      const a = bounds[i], e = bounds[i + 1];
      const kind = gr.kind || 'title';
      const zoneName = gr.zone || (kind === 'image' || kind === 'icons' ? 'image' : kind === 'marker' ? 'marker' : kind === 'note' ? 'note' : 'graphic');
      let zone = zones[zoneName] || zones.graphic;
      if (b.layout === 'graphic' && zoneName === 'graphic') zone = b.noCaption ? { x: safe.x, y: safe.y, w: safe.w, h: safe.h } : { x: safe.x, y: safe.y, w: safe.w, h: Math.max(200, zones.caption.y - gap - safe.y) };
      if (b.layout === 'split') {
        const seam = Math.round(H * split.ratio);
        const half = split.order === 'face-top' ? { y0: seam, y1: H } : { y0: 0, y1: seam };
        const g0 = zones[zoneName] || zones.graphic;
        // keep the style's own zone when it already sits in the footage half; otherwise fit one there
        zone = g0.y >= half.y0 && g0.y + g0.h <= half.y1 ? g0
          : split.order === 'face-top' ? { x: safe.x, y: seam + gap, w: safe.w, h: Math.max(200, zones.caption.y - gap - seam - gap) }
          : { x: safe.x, y: safe.y, w: safe.w, h: Math.max(200, seam - gap - safe.y) };
      }
      const from = Math.max(0, a + Math.round((gr.at || 0) * fps) + (m.graphicDelayFrames ?? 0));
      const to = gr.for ? Math.min(e, from + Math.round(gr.for * fps)) : e;
      // notes appear whole (a fade), so a half-typed note is never on screen; titles keep the measured entrance
      const en = kind === 'image' || kind === 'icons' ? anim(gr.enter, imageEnter) : kind === 'note' ? anim(gr.enter, anim(m.noteEnter, { type: 'fade', frames: 6, easing: EASINGS.easeOut })) : anim(gr.enter, enter);
      if (en.type === 'rise' && !en.distance) en.distance = zone.h;
      // card focus: seconds inside the beat -> frames; by default each card takes its turn after they land
      let focus;
      if (kind === 'cards') {
        const n = (gr.cards || []).length; const landed = from + n * (m.listStaggerFrames ?? 3) + en.frames;
        focus = gr.focus ? gr.focus.map((x) => ({ at: a + Math.round(x.at * fps), index: x.index })) : n > 1 ? Array.from({ length: n }, (_, j) => ({ at: Math.round(landed + ((to - landed) * j) / n), index: j })) : [];
      }
      overlays.push({
        ...gr, kind, from, to, zone, ...(focus ? { focus } : {}), beat: i, layout: b.layout || 'full', mask: en.type === 'rise', enter: en, exit: anim(gr.exit, exit), stagger: m.listStaggerFrames ?? 3,
        src: gr.src ? assets[gr.src] || null : null, srcs: (gr.srcs || []).map((x) => (x ? assets[x] || null : null)),
      });
    }
  });

  // ---------- captions: fixed line, change leadFrames before the word, hold until the next group ----------
  const cs = style.caption || {};
  const lead = cs.leadFrames ?? 2;
  const fontSize = cs.fontSize || Math.round(W * 0.06);
  const maxWidth = Math.min(cs.maxWidth || safe.w, safe.w);
  const per = cs.mode === 'word' ? 1 : cs.mode === 'line' ? 99 : cs.wordsPerGroup || 3;
  const em = cs.charWidthEm ?? (cs.uppercase ? 0.7 : 0.56);
  const perLine = Math.max(4, Math.floor(maxWidth / (fontSize * em)));
  const groups = [];
  beats.forEach((b, i) => {
    const a = bounds[i] + 3, e = bounds[i + 1] - 4; const span = Math.max(1, e - a);
    const weights = b.words.map((w) => w.length + 3); const sum = weights.reduce((x, y) => x + y, 0);
    let t = a; const emph = new Set((b.emphasis || []).map((x) => x.toLowerCase()));
    const words = b.words.map((w, j) => { const d = (weights[j] / sum) * span; const o = { text: w, from: Math.round(t), to: Math.round(t + d), emph: emph.has(w.toLowerCase().replace(/[^\p{L}\p{N}$%#]/gu, '')) }; t += d; return o; });
    let cur = [];
    const push = () => { if (cur.length) groups.push({ words: cur, beat: i }); cur = []; };
    for (const w of words) {
      const len = cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
      if (cur.length >= per || (cs.mode === 'line' && len > perLine * 2)) push();
      cur.push(w);
    }
    push();
  });
  for (let i = groups.length - 1; i >= 0; i--) if (beats[groups[i].beat].noCaption) groups.splice(i, 1);
  const captions = groups.map((g, i) => {
    const from = Math.max(0, g.words[0].from - lead);
    const next = groups[i + 1];
    const nextBeatSilent = next && next.beat !== g.beat && beats.slice(g.beat + 1, next.beat).some((b) => b.noCaption);
    const to = next ? (nextBeatSilent ? bounds[g.beat + 1] : Math.max(from + 1, next.words[0].from - lead)) : durationInFrames;
    const lines = []; let cur = [], len = 0;
    g.words.forEach((w, wi) => { const add = (cur.length ? 1 : 0) + w.text.length; if (cur.length && len + add > perLine) { lines.push(cur); cur = []; len = 0; } cur.push(wi); len += (cur.length > 1 ? 1 : 0) + w.text.length; });
    if (cur.length) lines.push(cur);
    return { from, to, words: g.words, lines, quote: !!beats[g.beat].quote, contiguous: false };
  });
  captions.forEach((c, i) => { if (i && captions[i - 1].to >= c.from) c.contiguous = true; });
  const accent = style.colors?.accent || '#ffcc00';
  const caption = {
    mode: cs.mode || 'phrase', wordsPerGroup: per, uppercase: !!cs.uppercase, font: F.caption, fontSize, lineHeight: cs.lineHeight || 1.1,
    letterSpacing: cs.letterSpacing || 0, maxWidth, color: cs.color || style.colors?.text || '#fff',
    highlight: { type: 'none', color: accent, ...(cs.highlight || {}) },
    fill: cs.fill || null, emphasis: cs.emphasis || null,
    quote: cs.quote ? { font: F.quote, color: cs.quote.color || accent, italic: cs.quote.italic ?? true } : null,
    stroke: cs.stroke || null, shadow: cs.shadow || null, box: cs.box || null,
    centerY: cs.centerY || Math.round(zones.caption.y + zones.caption.h / 2), align: cs.align || 'center', left: cs.left ?? safe.x, lineColors: cs.lineColors || null,
    enter: anim(cs.enter, { type: 'none', frames: 0, easing: EASINGS.linear }),
  };

  // ---------- sound cues ----------
  const snd = style.sound || {};
  const voiceRef = opt.voiceRefDb ?? snd.voiceRefDb ?? -20;
  const sources = {
    start: [0],
    cut: shots.slice(1).map((s) => s.from),
    beat: bounds.slice(1, -1),
    'graphic-in': overlays.map((g) => g.from),
    'graphic-out': overlays.map((g) => g.to - (g.exit.type === 'none' ? 0 : g.exit.frames)),
    caption: captions.map((c) => c.from),
    'caption-emphasis': captions.flatMap((c) => c.words.filter((w) => w.emph).map((w) => w.from)),
    'list-item': overlays.filter((g) => g.kind === 'list' || g.kind === 'icons').flatMap((g) => (g.items || []).map((_, j) => g.from + (j + (g.kind === 'list' ? 1 : 0)) * g.stagger)),
  };
  const files = opt.sfxFiles || {}; const rr = {};
  const sfx = [];
  for (const cue of snd.cues || []) {
    const frames = sources[cue.on] || [];
    const every = cue.every ?? 1;
    frames.forEach((f, i) => {
      if (Math.floor((i + 1) * every) === Math.floor(i * every)) return;
      const frame = Math.max(0, Math.min(durationInFrames - 1, f + (cue.offsetFrames || 0)));
      const list = files[cue.type] || [];
      const file = list.length ? list[(rr[cue.type] = ((rr[cue.type] ?? -1) + 1)) % list.length] : null;
      const tgt = voiceRef + (cue.levelVsVoiceDb ?? -10);
      const gainDb = file ? tgt - file.levelDb : 0;
      sfx.push({ frame, type: cue.type, on: cue.on, src: file?.src || null, volume: file ? Math.min(4, Math.pow(10, gainDb / 20)) : 0, targetDb: Math.round(tgt * 10) / 10 });
    });
  }
  sfx.sort((a, b) => a.frame - b.frame);
  let bed = null;
  if (opt.bed && snd.bed?.present !== false) bed = { src: opt.bed.src, volume: Math.min(2, Math.pow(10, (voiceRef + (snd.bed?.levelVsVoiceDb ?? -20) - opt.bed.levelDb) / 20)) };

  const colors = { background: '#111111', surface: '#1c1c1c', text: '#ffffff', accent: '#ffcc00', muted: '#8a8f98', onAccent: '#111111', ...strip(style.colors) };
  const g0 = style.graphics || {};
  // graphics above the head scale with the room the clip leaves (k = 1 with the stand-in)
  const sc = (v) => (v == null ? v : Math.round(v * Math.min(1, fitK)));
  const g = { ...g0, titleSize: sc(g0.titleSize), title: g0.title ? { ...g0.title, size: sc(g0.title.size) } : g0.title, label: g0.label ? { ...g0.label, size: sc(g0.label.size) } : g0.label,
    note: g0.note ? { ...g0.note, size: sc(g0.note.size) } : g0.note, image: g0.image ? { ...g0.image, size: sc(g0.image.size), iconSize: sc(g0.image.iconSize) } : g0.image };
  const titleSize = g.titleSize || Math.round(W * 0.085);
  return {
    name: style.name, displayName: style.displayName || style.name, fps, durationInFrames, canvas, colors,
    footage: style.footage?.palette || (style.palette || []).map((p) => p.hex).filter(Boolean),
    safeArea: safe, zones, face, eyeLineY: frame ? Math.round(face.y + face.h * 0.5) : style.layout?.eyeLineY || Math.round(face.y + face.h * 0.45), split, frame,
    transition: { type: 'cut', frames: 0, ...(pace.transition || {}) },
    graphicBackground: style.layout?.graphicBackground || 'background',
    screen: {
      background: [].concat(sp.background || ['background']), surface: sp.surface || 'surface', ink: sp.ink || 'text', line: sp.line || 'rgba(0,0,0,.08)', scrollPxPerSec: sp.scrollPxPerSec ?? 0,
      window: { x: Math.round(W * 0.06), y: Math.round(H * 0.2), w: Math.round(W * 0.88), h: Math.round(H * 0.5), radius: 24, shadow: '0 30px 80px rgba(0,0,0,.28)', ...(sp.window || {}) },
      dock: !!sp.dock, dockY: sp.dockY ?? Math.round(H * 0.74), cursor: { size: Math.round(W * 0.045), color: '#111111', ...(sp.cursor || {}) },
    },
    shotDrift: { zoomPerSec: 0.012, panXPerSec: 0, ...(style.motion?.shotDrift || {}) },
    caption,
    graphics: {
      radius: g.radius ?? 24, padding: g.padding ?? 40, border: g.border || null, shadow: g.shadow || null, bg: g.bg || 'surface', fg: g.fg || 'text', accent: g.accent || 'accent',
      titleFont: F.display, bodyFont: F.body, labelFont: F.label, titleSize, bodySize: g.bodySize || Math.round(W * 0.042),
      titleOnCard: g.titleOnCard ?? false, uppercaseTitles: !!g.uppercaseTitles, align: g.align || 'center', hug: g.hug ?? true,
      // a bare number (no card) takes the text colour unless the style says otherwise
      subColor: g.subColor || g.fg || 'text', statColor: g.statColor || ((g.titleOnCard ?? false) ? g.accent || 'accent' : g.fg || 'text'), letterSpacing: g.letterSpacing ?? 0,
      count: { frames: g.count?.frames ?? 20, easing: anim(g.count, { type: 'none', frames: 0, easing: EASINGS.easeOutCubic }).easing },
      cards: { bg: '#FFFFFF', fg: 'text', numberColor: 'accent', border: 'accent', radius: 22, dimOpacity: 0.35, focusScale: 1.04, frames: 8, size: Math.round(W * 0.075), width: Math.round(safe.w * 0.92), ...(g.cards || {}) },
      statSize: g.statSize || Math.round(titleSize * 1.6),
      title: {
        font: F.title, size: g.title?.size || titleSize, lineHeight: g.title?.lineHeight || 1.0, uppercase: g.title?.uppercase ?? !!g.uppercaseTitles,
        color: g.title?.color || g.fg || 'text', gradient: g.title?.gradient || null, gradientAngle: g.title?.gradientAngle ?? 180, box: g.title?.box || null,
        reveal: { type: 'none', frames: 8, stagger: 1, ...(g.title?.reveal || {}) }, sweep: g.title?.sweep || null,
        shadow: g.title?.shadow ?? '0 4px 18px rgba(0,0,0,.35)', letterSpacing: g.title?.letterSpacing ?? 0,
      },
      marker: { font: F.display, size: g.marker?.size || Math.round(W * 0.15), color: g.marker?.color || '#FFFFFF', shadow: g.marker?.shadow ?? '0 6px 24px rgba(0,0,0,.45)' },
      note: { font: F.note, size: g.note?.size || Math.round(W * 0.05), color: g.note?.color || '#FFFFFF', rotate: g.note?.rotate ?? -2 },
      label: { font: F.label, size: g.label?.size || g.bodySize || Math.round(W * 0.06), color: g.label?.color || g.fg || 'text', bg: g.label?.bg === undefined ? null : g.label.bg, radius: g.label?.radius ?? 999 },
      image: { size: g.image?.size || Math.round(W * 0.3), iconSize: g.image?.iconSize || Math.round((g.image?.size || W * 0.3) * 0.55), radius: g.image?.radius ?? 18, shadow: g.image?.shadow ?? '0 14px 34px rgba(0,0,0,.4)', gap: g.image?.gap ?? 18 },
    },
    shots, overlays, captions, sfx, bed, input: opt.input || null, fonts: opt.fonts || [], guides: !!opt.guides,
    placeholderLabel: opt.placeholderLabel || 'your clip here',
  };
}

/** Pace of a plan, measured from its shot list (what verify compares with the style). */
export function planPace(plan) {
  const lens = plan.shots.map((s) => s.to - s.from).sort((a, b) => a - b);
  const mid = lens.length >> 1;
  return { cutsPerMin: Math.round(((plan.shots.length - 1) / (plan.durationInFrames / plan.fps / 60)) * 10) / 10, medianShotFrames: lens.length % 2 ? lens[mid] : (lens[mid - 1] + lens[mid]) / 2 };
}

/** Human-readable cue sheet for demo/cues.json */
export function cueSheet(plan) {
  return plan.sfx.map((e) => ({ frame: e.frame, time: (e.frame / plan.fps).toFixed(2) + 's', type: e.type, on: e.on, targetDbFS: e.targetDb, file: e.src ? e.src.split('/').pop() : '(no file yet: drop one in sfx/' + e.type + '/)', volume: Math.round(e.volume * 1000) / 1000 }));
}
