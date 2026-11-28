// node studio.mjs card <style>
// Builds styles/<style>/card.html (one page, opens in any browser) and card.md from style.json.
// Every number comes from style.json; citations (video#N @ mm:ss) are numbered footnotes.
// No frames from the references are embedded: swatches, specimens, mock-ups and diagrams only.
import fs from 'node:fs';
import path from 'node:path';
import { styleDir, readJSON, rel, log, FPS } from './lib.mjs';
import { scaledSafeArea, anim as normAnim, fontList, defaultZones } from './plan.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const ms = (f) => `${Math.round((f / FPS) * 1000)} ms`;
const HIDDEN = new Set(['from', 'note', 'roles', 'candidates']);
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v));

function curveSvg(a, w = 200, h = 120) {
  if (a.type === 'none' || !a.frames) return `<div class="instant">appears instantly (0 f)</div>`;
  const [x1, y1, x2, y2] = a.easing; const pad = 14; const W = w - 2 * pad, H = h - 2 * pad;
  const lo = Math.min(0, y1, y2), hi = Math.max(1, y1, y2); const Y = (y) => pad + H - ((y - lo) / (hi - lo)) * H; const X = (x) => pad + x * W;
  return `<svg viewBox="0 0 ${w} ${h}" class="curve" role="img" aria-label="easing cubic-bezier(${a.easing.join(', ')})">
    <line x1="${X(0)}" y1="${Y(0)}" x2="${X(1)}" y2="${Y(0)}" class="axis"/><line x1="${X(0)}" y1="${Y(1)}" x2="${X(1)}" y2="${Y(1)}" class="axis dash"/>
    <line x1="${X(0)}" y1="${Y(0)}" x2="${X(x1)}" y2="${Y(y1)}" class="handle"/><line x1="${X(1)}" y1="${Y(1)}" x2="${X(x2)}" y2="${Y(y2)}" class="handle"/>
    <path d="M${X(0)},${Y(0)} C${X(x1)},${Y(y1)} ${X(x2)},${Y(y2)} ${X(1)},${Y(1)}" class="bez"/></svg>`;
}

function histSvg(dist) {
  const e = Object.entries(dist || {}); if (!e.length) return '';
  const max = Math.max(1, ...e.map(([, v]) => v)); const bw = 52, gap = 12, H = 110;
  return `<svg viewBox="0 0 ${e.length * (bw + gap)} ${H + 34}" class="hist" role="img" aria-label="shot length distribution">${e.map(([k, v], i) => {
    const h = (v / max) * H; const x = i * (bw + gap);
    return `<rect x="${x}" y="${H - h}" width="${bw}" height="${Math.max(1, h)}" rx="4" class="bar"/><text x="${x + bw / 2}" y="${H - h - 6}" class="bv">${v}</text><text x="${x + bw / 2}" y="${H + 18}" class="bk">${esc(k)}</text>`;
  }).join('')}</svg>`;
}

export function buildHtml(style) {
  const canvas = { width: style.canvas?.width || 1080, height: style.canvas?.height || 1920 };
  const safe = scaledSafeArea(canvas, style.safeArea);
  const zones = defaultZones(style, canvas, safe); const face = zones.face;
  const F = fontList(style); const c = style.caption || {}; const col = style.colors || {}; const pace = style.pace || {}; const m = style.motion || {};
  const g = style.graphics || {}; const t = g.title || {};
  const tok = (k) => (k && col[k]) || k;
  const usedFonts = Object.entries(F).filter(([k]) => style.fonts?.[k] || ['display', 'body', 'caption'].includes(k));
  const fams = [...new Set(usedFonts.map(([, f]) => f.family))];
  const gf = `https://fonts.googleapis.com/css2?${fams.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:ital,wght@0,400;0,500;0,600;0,700;0,800;0,900;1,600;1,700`).join('&')}&display=swap`;

  // ---- footnotes: every citation gets a number, shown as a superscript next to its claim
  const notes = []; const idx = new Map();
  const cite = (from) => {
    const list = arr(from); if (!list.length) return '<sup class="fn missing">no source</sup>';
    const ns = list.map((s) => { if (!idx.has(s)) { notes.push(s); idx.set(s, notes.length); } return idx.get(s); });
    return `<sup class="fn">${ns.map((n) => `<a href="#fn${n}">${n}</a>`).join(',')}</sup>`;
  };

  // ---- big phone mock-ups (scaled from the real canvas)
  const PW = 330; const k = PW / canvas.width; const PH = Math.round(canvas.height * k);
  const tones = (style.footage?.palette || (style.palette || []).map((p) => p.hex)).filter(isHex);
  const dark = tones[3] || tones[0] || '#2a2f36', mid = tones[0] || '#5b6470', light = tones[4] || tones[1] || '#9aa3ad';
  const fx = (face.x + face.w / 2) * k, fy = (face.y + face.h / 2) * k, hr = Math.min(face.w * 0.4, face.h * 0.33) * k;
  const screenLed = (style.layout?.primary || (style.layout?.layouts || [])[0]) === 'screen';
  const sbg = [].concat(style.screen?.background || ['background']).map((x) => tok(x));
  const scene = screenLed ? `<div class="room" style="background:${sbg.length > 1 ? `linear-gradient(180deg, ${sbg.join(', ')})` : sbg[0]}">
      <div class="win" style="left:${(style.screen?.window?.x ?? canvas.width * 0.06) * k}px;top:${(style.screen?.window?.y ?? canvas.height * 0.2) * k}px;width:${(style.screen?.window?.w ?? canvas.width * 0.88) * k}px;height:${(style.screen?.window?.h ?? canvas.height * 0.5) * k}px;border-radius:${(style.screen?.window?.radius ?? 24) * k}px;background:${tok(style.screen?.surface || 'surface')}"><i></i><i></i><i></i><b></b><b></b><b></b></div></div>` : `<div class="room" style="background:linear-gradient(180deg, ${mid}, ${dark})">
      <div class="person" style="left:${fx - hr * 3.6}px;top:${fy + hr * 1.6}px;width:${hr * 7.2}px;height:${PH}px"></div>
      <div class="head" style="left:${fx - hr}px;top:${fy - hr * 1.27}px;width:${hr * 2}px;height:${hr * 2.54}px;background:radial-gradient(circle at 35% 30%, ${light}, ${dark} 75%)"></div></div>`;
  const tFont = `font-family:'${esc(F.display.family)}';font-weight:${F.display.weight};font-size:${(t.size || g.titleSize || 96) * k}px;line-height:${t.lineHeight || 1};letter-spacing:${(t.letterSpacing || 0) * k}px`;
  const tPaint = t.gradient ? `background:linear-gradient(${t.gradientAngle ?? 180}deg, ${t.gradient.map(tok).join(', ')});-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent` : `color:${tok(t.color || g.fg || 'text')}`;
  const tBox = t.box ? `background:${t.box.color};border-radius:${t.box.radius * k}px;padding:${t.box.padY * k}px ${t.box.padX * k}px;` : '';
  const titleText = (t.uppercase ?? g.uppercaseTitles) ? 'THREE BIG IDEAS' : 'Three big ideas';
  const gz = zones.graphic;
  const capY = (c.centerY || zones.caption.y + zones.caption.h / 2) * k;
  const capFont = `font-family:'${esc(F.caption.family)}';font-weight:${F.caption.weight};font-size:${(c.fontSize || 60) * k}px;line-height:${c.lineHeight || 1.1}`;
  const capBox = c.box ? `background:${c.box.color};opacity:1;border-radius:${c.box.radius * k}px;padding:${c.box.padY * k}px ${c.box.padX * k}px;` : '';
  const words = ['These', 'words', 'fill', 'in'];
  const wordCss = (i) => {
    let s = '';
    if (c.fill) s += `color:${tok(i < 2 ? c.fill.spoken : c.fill.upcoming)};`;
    if (i === 1 && c.emphasis?.weight) s += `font-weight:${c.emphasis.weight};`;
    if (i === 1 && c.highlight?.type === 'color') s += `color:${tok(c.highlight.color)};`;
    if (i === 1 && c.highlight?.type === 'box') s += `background:${tok(c.highlight.color)};color:${tok(c.highlight.textColor) || c.color};border-radius:6px;padding:0 .12em;`;
    if (c.stroke?.width) s += `-webkit-text-stroke:${c.stroke.width * k}px ${c.stroke.color};paint-order:stroke fill;`;
    return s;
  };
  const capAlign = c.align === 'left' ? `left:${(c.left ?? safe.x) * k}px` : `left:0;right:0;justify-content:center`;
  const look = `<div class="phone" style="width:${PW}px;height:${PH}px">${scene}
      <div class="mk" style="left:${gz.x * k}px;top:${gz.y * k}px;width:${gz.w * k}px;height:${gz.h * k}px;justify-content:${g.align === 'left' ? 'flex-start' : 'center'}"><span style="${tBox}"><span style="${tFont};${tPaint}">${titleText}</span></span></div>
      <div class="cap" style="top:${capY}px;${capAlign}"><span style="${capFont};color:${c.color || '#fff'};${capBox}${c.shadow ? `text-shadow:${c.shadow};` : ''}">${words.map((w, i) => `<span style="${wordCss(i)}">${esc(c.uppercase ? w.toUpperCase() : w)}</span>`).join(' ')}</span></div></div>`;
  // labels step sideways so stacked zones never print on top of each other
  const zoneBox = (r, cls, label, i = 0) => (r ? `<div class="z ${cls}" style="left:${r.x * k}px;top:${r.y * k}px;width:${r.w * k}px;height:${r.h * k}px"><span style="left:${3 + (i % 4) * 56}px">${esc(label)}</span></div>` : '');
  const layoutMock = `<div class="phone" style="width:${PW}px;height:${PH}px">${scene}
      ${zoneBox(safe, 'safe', 'safe area')}${zoneBox(face, 'face', 'face')}
      ${Object.entries(zones).filter(([n]) => !['face'].includes(n)).map(([n, r], i) => zoneBox(r, n === 'caption' ? 'capz' : 'gz', n, i)).join('')}
      <div class="line" style="top:${capY}px"></div></div>`;

  // ---- colours: brand tokens only; footage tones listed apart (they only tint the stand-in)
  const brand = Object.entries(col).filter(([key, v]) => !HIDDEN.has(key) && !key.startsWith('placeholder') && isHex(v));
  const enter = normAnim(m.enter), exit = normAnim(m.exit), imageEnter = m.imageEnter ? normAnim(m.imageEnter) : null;
  const cues = style.sound?.cues || [];

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(style.displayName || style.name)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${gf}">
<style>
:root{--bg:#f6f4ef;--panel:#fffdf9;--ink:#17171a;--sub:#5d5d66;--line:#e3dfd6;--chip:#efebe3;--accent:${isHex(col.accent) ? col.accent : '#ff5a1f'}}
@media (prefers-color-scheme:dark){:root{--bg:#121214;--panel:#1a1a1d;--ink:#f1efe9;--sub:#a3a1a8;--line:#2c2c31;--chip:#25252a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:1100px;margin:0 auto;padding:48px 16px 80px}
.kicker{font:600 12px/1 ui-monospace,Menlo,monospace;letter-spacing:.12em;text-transform:uppercase;color:var(--sub)}
h1{font-family:'${esc(F.display.family)}',system-ui,sans-serif;font-weight:${F.display.weight};font-size:clamp(44px,8vw,84px);line-height:.95;margin:10px 0 12px}
.summary{font-size:19px;max-width:62ch;color:var(--sub);margin:0}
section{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:26px;margin:18px 0}
h2{font-size:13px;letter-spacing:.14em;text-transform:uppercase;margin:0 0 18px;color:var(--sub);font-weight:700}
.hero{display:flex;gap:28px;flex-wrap:wrap;align-items:flex-start;margin-top:26px}
.phone{position:relative;border-radius:26px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.25);flex:none;border:6px solid #0d0d0f}
.room{position:absolute;inset:0}.win{position:absolute;box-shadow:0 14px 30px rgba(0,0,0,.25);padding:10px;display:flex;flex-direction:column;gap:7px}.win i{display:inline-block;width:6px;height:6px;border-radius:9px;background:#d9d9d9;margin-right:3px}.win b{display:block;height:12px;border-radius:5px;background:rgba(0,0,0,.08)}.person{position:absolute;border-radius:48% 48% 0 0;background:linear-gradient(180deg, rgba(0,0,0,.35), rgba(0,0,0,.65))}.head{position:absolute;border-radius:50%}
.mk{position:absolute;display:flex;align-items:center;text-align:center}.cap{position:absolute;display:flex;transform:translateY(-50%)}
.z{position:absolute;border:1.5px solid #d43ad0;background:rgba(255,61,242,.08)}.z span{position:absolute;left:3px;top:2px;white-space:nowrap;font:700 9px ui-monospace,Menlo,monospace;color:#fff;background:rgba(0,0,0,.55);padding:1px 4px;border-radius:3px}
.z.safe{border:1.5px dashed #0ab4d4;background:none}.z.face{border-color:#39c35a;background:rgba(57,195,90,.12)}.z.capz{border-color:#d4a700;background:rgba(255,200,0,.12)}
.line{position:absolute;left:0;right:0;border-top:1.5px solid #ffd400}
.caption-under{font-size:13px;color:var(--sub);margin-top:8px;max-width:${PW}px}
.grid{display:grid;gap:18px}.two{grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}
.sw{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:12px}.swatch{border-radius:14px;overflow:hidden;border:1px solid var(--line)}
.swatch .c{height:78px}.swatch .t{padding:8px 10px;font:600 13px/1.3 ui-monospace,Menlo,monospace}.swatch .t small{display:block;font-weight:500;color:var(--sub);font-family:system-ui}
.tones{display:flex;gap:6px;align-items:center;margin-top:14px;font-size:13px;color:var(--sub)}.tones i{width:22px;height:22px;border-radius:6px;display:inline-block;border:1px solid var(--line)}
sup.fn{font-size:11px;margin-left:2px}sup.fn a{color:var(--accent);text-decoration:none;font-weight:700}sup.fn.missing{color:#c33}
.spec{font-size:44px;line-height:1.05;margin:4px 0 6px}.meta{font-size:13px;color:var(--sub)}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--sub);font-weight:600;width:34%}
.num{display:flex;gap:30px;flex-wrap:wrap}.num div{min-width:120px}.num b{display:block;font-size:42px;line-height:1;font-variant-numeric:tabular-nums}.num span{color:var(--sub);font-size:13px}
svg.curve{width:200px;height:120px}.axis{stroke:var(--line);stroke-width:1.5}.dash{stroke-dasharray:4 4}.handle{stroke:var(--sub);stroke-width:1;stroke-dasharray:2 3}.bez{fill:none;stroke:var(--accent);stroke-width:3}
.instant{height:120px;display:flex;align-items:center;color:var(--sub);font-size:14px}
svg.hist{width:100%;max-width:440px}.bar{fill:var(--accent)}.bv,.bk{font:600 11px ui-monospace,Menlo,monospace;fill:var(--sub);text-anchor:middle}
.moves{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}.move{border:1px solid var(--line);border-radius:14px;padding:16px}.move h3{margin:0 0 6px;font-size:18px}
.tl{display:grid;grid-template-columns:64px 1fr;gap:4px 10px;font-size:14px;margin-top:10px}.tl b{font:600 13px ui-monospace,Menlo,monospace;color:var(--accent)}
.snd{display:grid;grid-template-columns:120px 1fr 160px;gap:10px 14px;align-items:center;font-size:14px}
.track{position:relative;height:28px;border-radius:8px;background:var(--chip)}.track .cut{position:absolute;left:50%;top:-4px;bottom:-4px;border-left:2px solid var(--ink)}.track .dot{position:absolute;top:7px;width:14px;height:14px;border-radius:50%;background:var(--accent);transform:translateX(-50%)}
.lvl{height:10px;border-radius:5px;background:var(--accent)}.lvlwrap{display:flex;align-items:center;gap:8px}
ol.fns{font-size:13px;color:var(--sub);padding-left:22px;margin:0}ol.fns li{margin:3px 0}
footer{color:var(--sub);font-size:13px;margin-top:24px}code{font:13px ui-monospace,Menlo,monospace;background:var(--chip);padding:2px 6px;border-radius:6px}
@media (max-width:640px){.snd{grid-template-columns:90px 1fr}.snd .lvlwrap{grid-column:1/-1}}
</style></head><body><main>
<div class="kicker">Studio Cloner · style card · ${canvas.width}×${canvas.height} @ ${style.canvas?.fps || 30} fps</div>
<h1>${esc(style.displayName || style.name)}</h1><p class="summary">${esc(style.summary)}</p>
<div class="hero"><div>${look}<div class="caption-under">The look: title and caption on a stand-in frame, at true scale.</div></div>
<div>${layoutMock}<div class="caption-under">Zones: safe area (blue), face (green), caption line (yellow), graphic zones (pink).${cite(style.layout?.from)}</div></div>
<div style="flex:1;min-width:260px"><table>
${(style.sources || []).map((s) => `<tr><th>video#${esc(String(s.id).replace(/^v/, ''))}</th><td>${esc(s.title)}<br><span class="meta">takes: ${esc((s.takes || []).join(', '))}</span></td></tr>`).join('')}
<tr><th>Pace</th><td>${pace.cutsPerMin ?? '–'} cuts/min, median shot ${pace.medianShotFrames ? (pace.medianShotFrames / FPS).toFixed(1) + ' s' : '–'}${cite(pace.from)}</td></tr>
<tr><th>Captions</th><td>${esc(c.mode)}${c.mode === 'phrase' ? `, ${c.wordsPerGroup} words` : ''}, ${c.fontSize}px, y ${c.centerY}${c.fill ? ', fill-in' : ''}${cite(c.from)}</td></tr>
<tr><th>Motion</th><td>in: ${esc(enter.type)} ${enter.frames} f · out: ${esc(exit.type)} ${exit.frames} f${imageEnter ? ` · images: ${esc(imageEnter.type)} ${imageEnter.frames} f` : ''}${cite(m.from)}</td></tr>
</table></div></div>

<section><h2>Colours${cite(col.from)}</h2><div class="sw">${brand.map(([key, v]) => `<div class="swatch"><div class="c" style="background:${esc(v)}"></div><div class="t">${esc(v)}<small>${esc(key)}</small></div></div>`).join('')}</div>
${col.note ? `<p class="meta">${esc(col.note)}</p>` : ''}
${tones.length ? `<div class="tones">Footage tones (they only tint the stand-in, not brand colours): ${tones.map((h) => `<i style="background:${h}" title="${h}"></i>`).join('')}${cite(style.footage?.from)}</div>` : ''}</section>

<section><h2>Type</h2><div class="grid two">${usedFonts.map(([key, f]) => `<div><div class="meta">${esc(key)} · closest Google Font${cite(style.fonts?.[key]?.from)}</div><div class="spec" style="font-family:'${esc(f.family)}',sans-serif;font-weight:${f.weight};font-style:${f.italic ? 'italic' : 'normal'}">${esc(f.family)}</div><div class="meta">weight ${f.weight}${style.fonts?.[key]?.traits ? ` · ${esc(style.fonts[key].traits)}` : ''}</div></div>`).join('')}</div></section>

<section><h2>Captions${cite(c.from)}</h2><table>
<tr><th>Grouping</th><td>${esc(c.mode)}${c.mode === 'phrase' ? `, ${c.wordsPerGroup} words` : ''}${c.uppercase ? ', UPPERCASE' : ''}</td></tr>
<tr><th>Font / size</th><td>${esc(F.caption.family)} ${F.caption.weight}, ${c.fontSize}px, line ${c.lineHeight}</td></tr>
<tr><th>Colour</th><td>${esc(c.color)}${c.fill ? ` · fill-in: spoken ${esc(tok(c.fill.spoken))}, upcoming ${esc(tok(c.fill.upcoming))}` : ''}${c.highlight && c.highlight.type !== 'none' ? ` · highlight ${esc(c.highlight.type)} ${esc(tok(c.highlight.color))}` : ''}${c.emphasis ? ` · emphasis ${c.emphasis.weight ? `weight ${c.emphasis.weight}` : ''}${c.emphasis.color ? ` ${esc(tok(c.emphasis.color))}` : ''}` : ''}</td></tr>
<tr><th>Box</th><td>${c.box ? `${esc(c.box.color)} at ${c.box.opacity}, radius ${c.box.radius}, padding ${c.box.padY}/${c.box.padX}${c.box.perLine ? ', one box per line (stepped)' : ''}` : 'none'}${c.stroke ? ` · stroke ${c.stroke.width}px ${esc(c.stroke.color)}` : ''}${c.shadow ? ` · shadow` : ''}</td></tr>
${c.quote ? `<tr><th>Quotes</th><td>${c.quote.italic !== false ? 'italic, ' : ''}${esc(tok(c.quote.color || 'accent'))}</td></tr>` : ''}
<tr><th>Position</th><td>fixed line at y ${c.centerY}px, max width ${c.maxWidth}px: never jumps</td></tr>
<tr><th>Timing</th><td>${(c.leadFrames ?? 0) < 0 ? `appears ${-c.leadFrames} f after the word starts` : `changes ${c.leadFrames ?? 0} f before the word`}${c.leadMeasured ? ` (measured, ±${c.leadMeasured.uncertaintyFrames} f: Whisper word times are approximate)` : ''}, holds until the next group; enters with ${esc(c.enter?.type || 'none')} ${c.enter?.frames ?? 0} f</td></tr></table>
${c.note ? `<p class="meta">${esc(c.note)}</p>` : ''}</section>

<section><h2>Cut pace${cite(pace.from)}</h2><div class="num"><div><b>${pace.cutsPerMin ?? '–'}</b><span>cuts / min</span></div><div><b>${pace.medianShotFrames ? (pace.medianShotFrames / FPS).toFixed(2) + 's' : '–'}</b><span>median shot (${pace.medianShotFrames ?? '–'} f)</span></div>
<div><b>${pace.shotFrames ? `${pace.shotFrames.p10}–${pace.shotFrames.p90}` : '–'}</b><span>p10–p90 shot (frames)</span></div><div><b>${esc(pace.transition?.type || 'cut')}</b><span>${pace.transition?.frames ? `${pace.transition.frames} f transition` : 'transition'}</span></div></div>
<div style="margin-top:16px">${histSvg(pace.distribution)}</div><div class="meta">Punch-ins between jump cuts: ${esc((pace.punchIns || []).join(' → '))}${pace.note ? ` · ${esc(pace.note)}` : ''}</div></section>

<section><h2>Motion${cite(m.from)}</h2><div class="grid two">${[['Entrance', enter], ['Exit', exit], ...(imageEnter ? [['Images', imageEnter]] : [])].map(([n, a]) => `<div><div class="meta">${n}</div><div class="spec" style="font-size:28px">${esc(a.type)}${a.frames ? ` · ${a.frames} f <span class="meta">(${ms(a.frames)})</span>` : ''}</div>${curveSvg(a)}${a.frames && a.type !== 'none' ? `<div class="meta">cubic-bezier(${a.easing.join(', ')})</div>` : ''}</div>`).join('')}</div>
${m.note ? `<p class="meta">${esc(m.note)}</p>` : ''}</section>

<section><h2>Signature moves</h2><div class="moves">${(style.moves || []).map((mv) => `<div class="move"><h3>${esc(mv.name)}${cite(mv.from)}</h3><div>${esc(mv.what)}</div><div class="tl">${(mv.timeline || []).map((x) => `<b>F${x.frame >= 0 ? '+' : ''}${x.frame}</b><span>${esc(x.state)}</span>`).join('')}</div>${mv.kit ? `<div class="meta" style="margin-top:8px">kit: ${esc(mv.kit)}</div>` : ''}</div>`).join('')}</div></section>

<section><h2>Sound map · experimental${cite(style.sound?.from)}</h2>
<p class="meta"><b>Experimental:</b> ${style.sound?.method === 'stems' ? 'hits were found on separated effects (Demucs)' : 'hits are found on the full mix (no Demucs), so some may be speech or music beats'}, and they have not been checked by ear. Listen to the compare video before trusting them.</p>
<p class="meta">Each row: when the sound lands around its trigger (the black line = the cut or graphic, ±10 frames), and how loud it is against the voice (the voice is ${style.sound?.voiceRefDb ?? -20} dBFS in the demo; reference ${style.sound?.lufs ?? '?'} LUFS).</p>
<div class="snd">${cues.map((q) => `<div><b>${esc(q.type)}</b>${cite(q.from)}<br><span class="meta">on ${esc(q.on)}, ${q.every === 1 || q.every === undefined ? 'every time' : `${Math.round(q.every * 100)}%`}${q.nearTriggerShare !== undefined ? ` · ${Math.round(q.nearTriggerShare * 100)}% land near a ${q.on === 'cut' ? 'cut' : 'visual change'}` : ''}</span></div>
<div class="track" title="${q.offsetFrames || 0} frames"><div class="cut"></div><div class="dot" style="left:${50 + Math.max(-10, Math.min(10, q.offsetFrames || 0)) * 5}%"></div></div>
<div class="lvlwrap"><div class="lvl" style="width:${Math.max(4, 60 + (q.levelVsVoiceDb || 0) * 3)}px"></div><span>${q.levelVsVoiceDb > 0 ? '+' : ''}${q.levelVsVoiceDb} dB · ${q.offsetFrames > 0 ? '+' : ''}${q.offsetFrames || 0} f</span></div>`).join('')}
${style.sound?.bed?.present ? `<div><b>music bed</b></div><div class="meta">under the whole video</div><div class="lvlwrap"><div class="lvl" style="width:${Math.max(4, 60 + style.sound.bed.levelVsVoiceDb * 3)}px"></div><span>${style.sound.bed.levelVsVoiceDb} dB</span></div>` : ''}</div>
<p class="meta">Drop your own files in <code>styles/${esc(style.name)}/sfx/&lt;type&gt;/</code>; the demo plays them at these times and levels.</p></section>

${style.variants && Object.keys(style.variants).length ? `<section><h2>Variants</h2><p class="meta">A second look kept from a reference that disagreed. Render it with <code>node studio.mjs render ${esc(style.name)} --variant &lt;name&gt;</code> or <code>"variant"</code> in demo.json.</p><table>${Object.entries(style.variants).map(([vn, v]) => `<tr><th>${esc(vn)}${cite(v.from)}</th><td>${esc(v.note || '')}<div class="tones">${Object.entries(v.colors || {}).filter(([kk, x]) => isHex(x)).map(([kk, x]) => `<i style="background:${x}" title="${esc(kk)} ${x}"></i>`).join('')}<span>changes: ${esc(Object.keys(v).filter((x) => !['note', 'from'].includes(x)).join(', '))}</span></div></td></tr>`).join('')}</table></section>` : ''}
<section><h2>Handwriting rules</h2><ul>${(style.rules || []).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
<p class="meta">The demo shows the look. Each new video should invent new graphics inside these rules, not copy the demo.</p></section>

<section><h2>Sources</h2><ol class="fns">${notes.map((n, i) => `<li id="fn${i + 1}">${esc(n)}</li>`).join('')}</ol></section>
<footer>Built by Studio Cloner from <code>styles/${esc(style.name)}/style.json</code>. Times in frames at 30 fps, positions in px at ${canvas.width}×${canvas.height}, colours sampled from pixels.</footer>
</main></body></html>`;
  return html;
}

export function buildMd(style) {
  const c = style.caption || {}, p = style.pace || {}, m = style.motion || {}; const F = fontList(style); const cite = (f) => (arr(f).length ? ` _(${arr(f).join('; ')})_` : '');
  const L = [`# ${style.displayName || style.name}`, '', style.summary || '', '', '## Sources', ...(style.sources || []).map((s) => `- video#${String(s.id).replace(/^v/, '')}: ${s.title} (${s.url}) — takes: ${(s.takes || []).join(', ')}`), '',
    '## Colours' + cite(style.colors?.from), ...Object.entries(style.colors || {}).filter(([k, v]) => !HIDDEN.has(k) && isHex(v)).map(([k, v]) => `- ${k}: \`${v}\``),
    ...(style.footage?.palette ? [`- footage tones (stand-in only): ${style.footage.palette.join(', ')}`] : []), '',
    '## Type', ...Object.entries(F).filter(([k]) => style.fonts?.[k]).map(([k, f]) => `- ${k}: ${f.family} ${f.weight}${f.italic ? ' italic' : ''}${style.fonts?.[k]?.traits ? ` — ${style.fonts[k].traits}` : ''}${cite(style.fonts?.[k]?.from)}`), '',
    '## Captions' + cite(c.from), `- ${c.mode}${c.mode === 'phrase' ? `, ${c.wordsPerGroup} words` : ''}; ${c.fontSize}px; colour ${c.color}${c.fill ? `; fill-in ${c.fill.spoken} / ${c.fill.upcoming}` : ''}`, `- fixed line y ${c.centerY}px; max width ${c.maxWidth}px; changes ${c.leadFrames ?? 0} f before the word`, '',
    '## Layout' + cite(style.layout?.from), ...Object.entries(style.layout?.zones || {}).map(([k, z]) => `- ${k}: x ${z.x} y ${z.y} ${z.w}×${z.h}`), '',
    '## Pace' + cite(p.from), `- ${p.cutsPerMin} cuts/min; median shot ${p.medianShotFrames} f; p10–p90 ${p.shotFrames?.p10}–${p.shotFrames?.p90} f; transition ${p.transition?.type} ${p.transition?.frames || 0} f`, '',
    '## Motion' + cite(m.from), `- enter: ${m.enter?.type} ${m.enter?.frames} f`, `- exit: ${m.exit?.type} ${m.exit?.frames} f`, ...(m.imageEnter ? [`- images: ${m.imageEnter.type} ${m.imageEnter.frames} f`] : []), '',
    '## Signature moves', ...(style.moves || []).flatMap((mv) => [`### ${mv.name}${cite(mv.from)}`, mv.what, ...(mv.timeline || []).map((x) => `- F${x.frame}: ${x.state}`), '']),
    '## Sound map' + cite(style.sound?.from), ...(style.sound?.cues || []).map((q) => `- ${q.type}: on ${q.on}, ${q.offsetFrames} f, ${q.levelVsVoiceDb} dB vs voice${cite(q.from)}`), `- music bed: ${style.sound?.bed?.present ? `${style.sound.bed.levelVsVoiceDb} dB vs voice` : 'none'}`, '',
    '## Rules', ...(style.rules || []).map((r) => `- ${r}`), ''];
  return L.join('\n');
}

export async function main(args) {
  const name = args._[0]; const d = styleDir(name);
  const style = readJSON(path.join(d, 'style.json'));
  fs.writeFileSync(path.join(d, 'card.html'), buildHtml(style));
  fs.writeFileSync(path.join(d, 'card.md'), buildMd(style));
  log(`Style card -> ${rel(path.join(d, 'card.html'))} (+ card.md)`);
  return path.join(d, 'card.html');
}
