import React from 'react';
import { Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import type { Graphic as G, Plan } from '../types';
import { lifeStyle, animStyle, progress } from './anim';
import { boxCss } from './Captions';

const col = (plan: Plan, key: string) => plan.colors[key] ?? key; // a token name or a raw hex
const ff = (f: { family: string; weight: number; italic?: boolean }) => ({ fontFamily: `'${f.family}', system-ui, sans-serif`, fontWeight: f.weight, fontStyle: f.italic ? 'italic' : 'normal' } as const);

/**
 * One on-screen graphic inside its layout zone: title, stat, list, card, label, marker (a bare
 * number like "#1"), image / icons (slots for covers, app icons, logos), or a handwritten note.
 * Every colour, font, size and timing comes from style.json via the plan. The demo shows the look;
 * real videos should invent new graphics in the same handwriting.
 */
export const Graphic: React.FC<{ plan: Plan; g: G }> = ({ plan, g }) => {
  const frame = useCurrentFrame() + g.from; // absolute frame (Sequence makes it relative)
  const s = plan.graphics;
  const fg = col(plan, s.fg), bg = col(plan, s.bg), accent = col(plan, s.accent);
  const life = lifeStyle(frame, g.from, g.to, g.enter, g.exit);
  const z = g.zone;
  const card: React.CSSProperties = {
    background: bg, color: fg, borderRadius: s.radius, padding: s.padding,
    border: s.border ? `${s.border.width}px solid ${col(plan, s.border.color)}` : undefined,
    boxShadow: s.shadow ?? undefined, maxWidth: z.w, boxSizing: 'border-box', letterSpacing: s.letterSpacing,
  };
  const fill = s.hug ? undefined : z.w;
  const U = (t?: string) => (s.uppercaseTitles ? (t ?? '').toUpperCase() : t);
  let body: React.ReactNode = null;

  if (g.kind === 'title') {
    const t = s.title;
    const lines = String(g.text ?? '').split('\n');
    const textCss: React.CSSProperties = {
      ...ff(t.font), fontSize: t.size, lineHeight: t.lineHeight, letterSpacing: t.letterSpacing, textShadow: t.gradient ? undefined : t.shadow ?? undefined,
      color: col(plan, t.color),
      ...(t.gradient ? { backgroundImage: `linear-gradient(${t.gradientAngle}deg, ${t.gradient.map((c) => col(plan, c)).join(', ')})`, WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent', filter: t.shadow ? `drop-shadow(${t.shadow})` : undefined } : {}),
    };
    const upper0 = (x: string) => (t.uppercase ? x.toUpperCase() : x);
    // letter-by-letter reveal: type-on (letters appear) or scramble (random glyphs settle in order)
    let charIndex = 0;
    const reveal = (x: string) => {
      if (t.reveal.type === 'none') return x;
      return [...x].map((ch) => {
        const i = charIndex++; const settle = g.from + i * t.reveal.stagger + t.reveal.frames;
        if (ch === ' ' || frame >= settle) return ch;
        if (t.reveal.type === 'type') return frame >= g.from + i * t.reveal.stagger ? ch : '\u2007';
        if (t.reveal.type === 'random') { const order = (i * 7919 + 13) % Math.max(1, x.length + 3); return frame >= g.from + order * t.reveal.stagger ? ch : '\u2007'; }
        const pool = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*'; return frame < g.from + i * t.reveal.stagger * 0.5 ? '\u2007' : pool[(i * 7 + frame * 13) % pool.length];
      }).join('');
    };
    // highlighter sweep behind chosen words, after the title has landed
    const sweepWord = (word: string, wi: number) => {
      if (!t.sweep || !(g.highlight ?? []).some((h) => h.toLowerCase() === word.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase())) return word;
      const start = g.from + Math.max(g.enter.frames, t.reveal.frames + charIndex * t.reveal.stagger) + wi * 2;
      const p = interpolate(frame, [start, start + t.sweep.frames], [0, 100], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
      return <span key={wi} style={{ backgroundImage: `linear-gradient(${col(plan, t.sweep.color)}, ${col(plan, t.sweep.color)})`, backgroundRepeat: 'no-repeat', backgroundSize: `${p}% 70%`, backgroundPosition: '0 70%', WebkitTextFillColor: 'currentColor' }}>{word}</span>;
    };
    const upper = (x: string) => { const r = reveal(upper0(x)); const words = r.split(/(\s+)/); return t.sweep && g.highlight?.length ? words.map((w, wi) => (/\s/.test(w) ? w : sweepWord(w, wi))) : r; };
    if (t.box?.perLine) {
      body = (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: s.align === 'left' ? 'flex-start' : 'center', textAlign: s.align }}>
          {lines.map((l, i) => <div key={i} style={{ ...boxCss(t.box), marginTop: i ? -Math.round((t.box?.padY ?? 0) * 0.35) : 0 }}><span style={textCss}>{upper(l)}</span></div>)}
        </div>
      );
    } else {
      body = <div style={{ ...boxCss(t.box), textAlign: s.align }}>{lines.map((l, i) => <div key={i} style={textCss}>{upper(l)}</div>)}</div>;
    }
    if (s.titleOnCard && !t.box) body = <div style={card}>{body}</div>;
  } else if (g.kind === 'stat') {
    const inner = (
      <>
        <div style={{ ...ff(s.titleFont), fontSize: s.statSize, lineHeight: 1, color: col(plan, s.statColor), fontVariantNumeric: 'tabular-nums' }}>{countUp(g.value ?? '', g.countFrom, frame - g.from, s.count)}</div>
        {g.label && <div style={{ ...ff(s.labelFont), fontSize: s.bodySize, marginTop: 12, color: s.titleOnCard ? fg : col(plan, s.statColor) }}>{U(g.label)}</div>}
      </>
    );
    body = <div style={s.titleOnCard ? { ...card, textAlign: 'center' } : { textAlign: 'center' }}>{inner}</div>;
  } else if (g.kind === 'cards') {
    // stacked cards; the active one is full opacity and slightly larger, the others dimmed
    const cs = s.cards; const items = g.cards ?? [];
    const focusAt = (fr: number) => { let idx = -1; for (const x of g.focus ?? []) if (fr >= x.at) idx = x.index; return idx; };
    const cur = focusAt(frame); const prev = focusAt(frame - cs.frames);
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: cs.size * 0.35, width: cs.width }}>
        {items.map((it, i) => {
          const on = cur === -1 || cur === i; const was = prev === -1 || prev === i;
          const lastChange = (g.focus ?? []).filter((x) => x.at <= frame).slice(-1)[0]?.at ?? g.from;
          const p = interpolate(frame, [lastChange, lastChange + cs.frames], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.34, 1.4, 0.64, 1) });
          const a = was ? 1 : 0, b = on ? 1 : 0; const k = a + (b - a) * p; // 1 = focused
          return (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: cs.size * 0.45, background: col(plan, cs.bg), color: col(plan, cs.fg), borderRadius: cs.radius, padding: `${cs.size * 0.42}px ${cs.size * 0.55}px`, ...animStyle(g.enter, progress(frame, g.from + i * (g.stagger ?? 3), g.enter)), border: `3px solid ${cur === i && k > 0.5 ? col(plan, cs.border) : 'transparent'}`,
              // focus/dim is applied on top of the entrance (the entrance must not reset the dim)
              opacity: (cs.dimOpacity + (1 - cs.dimOpacity) * k) * Math.min(1, Number(animStyle(g.enter, progress(frame, g.from + i * (g.stagger ?? 3), g.enter)).opacity ?? 1)), transform: `${animStyle(g.enter, progress(frame, g.from + i * (g.stagger ?? 3), g.enter)).transform ?? ''} scale(${1 + (cs.focusScale - 1) * (cur === -1 ? 0 : k)})`, transformOrigin: '0% 50%', boxShadow: '0 10px 28px rgba(0,0,0,.08)' }}>
              <span style={{ ...ff(s.titleFont), fontSize: cs.size, color: col(plan, cs.numberColor), lineHeight: 1 }}>{it.number ?? String(i + 1).padStart(2, '0')}</span>
              <span style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ ...ff(s.titleFont), fontSize: cs.size * 0.9, lineHeight: 1.05 }}>{it.text}</span>
                {it.label && <span style={{ ...ff(s.labelFont), fontSize: cs.size * 0.36, opacity: 0.7 }}>{it.label}</span>}
              </span>
            </div>
          );
        })}
      </div>
    );
  } else if (g.kind === 'marker') {
    // a bare number / tag in its own zone, no box (e.g. "#1" on the chest)
    const m = s.marker;
    body = <div style={{ ...ff(m.font), fontSize: m.size, lineHeight: 1, color: col(plan, m.color), textShadow: m.shadow ?? undefined }}>{g.text}</div>;
  } else if (g.kind === 'note') {
    const n = s.note;
    body = <div style={{ ...ff(n.font), fontSize: n.size, lineHeight: 1.1, color: col(plan, n.color), transform: `rotate(${n.rotate}deg)`, whiteSpace: 'pre-line', textShadow: '0 2px 6px rgba(0,0,0,.35)' }}>{g.text}</div>;
  } else if (g.kind === 'image' || g.kind === 'icons') {
    const im = s.image;
    const items = g.kind === 'icons' ? (g.items ?? []) : [g.text ?? ''];
    const srcs = g.kind === 'icons' ? (g.srcs ?? []) : [g.src ?? null];
    const slot = g.kind === 'icons' ? 'icon' : g.slot ?? 'cover';
    const stagger = g.stagger ?? 3;
    body = (
      <div style={{ display: 'flex', gap: im.gap, alignItems: 'flex-end' }}>
        {items.map((it, i) => (
          <div key={i} style={g.kind === 'icons' ? animStyle({ ...g.enter, type: g.enter.type === 'rise' ? 'pop' : g.enter.type }, progress(frame, g.from + i * stagger, g.enter)) : undefined}>
            <Tile plan={plan} slot={slot} label={it} src={srcs[i] ?? null} size={g.kind === 'icons' ? im.iconSize : im.size} seed={g.kind === 'icons' ? i : [...it].reduce((h, c) => h + c.charCodeAt(0), 0)} />
          </div>
        ))}
      </div>
    );
  } else if (g.kind === 'list') {
    const stagger = g.stagger ?? g.enter.frames;
    body = (
      <div style={{ ...card, width: fill, display: 'flex', flexDirection: 'column', gap: Math.round(s.bodySize * 0.6) }}>
        {g.text && <div style={{ ...ff(s.titleFont), fontSize: s.titleSize * 0.6, lineHeight: 1.05 }}>{U(g.text)}</div>}
        {(g.items ?? []).map((it, i) => (
          <div key={i} style={{ ...ff(s.labelFont), fontSize: s.bodySize, display: 'flex', alignItems: 'center', gap: 18, ...animStyle(g.enter, progress(frame, g.from + (i + 1) * stagger, g.enter)) }}>
            <span style={{ width: s.bodySize * 0.45, height: s.bodySize * 0.45, borderRadius: 999, background: accent, flex: 'none' }} />
            {it}
          </div>
        ))}
      </div>
    );
  } else if (g.kind === 'card') {
    body = (
      <div style={{ ...card, width: fill }}>
        <div style={{ ...ff(s.titleFont), fontSize: s.titleSize * 0.62, lineHeight: 1.05 }}>{U(g.text)}</div>
        {g.label && <div style={{ ...ff(s.labelFont), fontSize: s.bodySize, lineHeight: 1.15, marginTop: 8, color: col(plan, s.subColor) }}>{g.label}</div>}
      </div>
    );
  } else if (g.kind === 'label') {
    const l = s.label;
    const iconTile = g.icon ? <Tile plan={plan} slot="icon" label={g.icon} src={g.src ?? null} size={Math.round(l.size * 1.15)} seed={0} /> : null;
    body = <div style={{ display: 'flex', alignItems: 'center', gap: Math.round(l.size * 0.3), ...ff(l.font), fontSize: l.size, color: col(plan, l.color), lineHeight: 1.05, textShadow: l.bg ? undefined : '0 3px 14px rgba(0,0,0,.35)', ...(l.bg ? { background: col(plan, l.bg), borderRadius: l.radius, padding: '14px 30px' } : {}) }}>{iconTile}{g.text}</div>;
  }

  const justify = s.align === 'left' ? 'flex-start' : 'center';
  return (
    // mask = clip at the zone's bottom edge, so a "rise" entrance comes up from behind the head
    <div style={{ position: 'absolute', left: z.x, top: z.y, width: z.w, height: z.h, display: 'flex', alignItems: g.mask ? 'flex-end' : 'center', justifyContent: justify, overflow: g.mask ? 'hidden' : 'visible' }}>
      <div style={{ ...life, transformOrigin: s.align === 'left' ? '0% 50%' : '50% 50%' }}>{g.rotate ? <div style={{ transform: `rotate(${g.rotate}deg)` }}>{body}</div> : body}</div>
    </div>
  );
};

/** Count a number up from `from` to the target, keeping its prefix/suffix ("$44M", "50%", "3x"). */
function countUp(value: string, from: number | undefined, t: number, c: { frames: number; easing: [number, number, number, number] }) {
  const m = value.match(/^([^\d-]*)(-?[\d,]*\.?\d+)(.*)$/);
  if (from === undefined || !m) return value;
  const target = Number(m[2].replace(/,/g, '')); const dec = (m[2].split('.')[1] ?? '').length;
  const p = interpolate(t, [0, Math.max(1, c.frames)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(...c.easing) });
  const v = from + (target - from) * p;
  return `${m[1]}${v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })}${m[3]}`;
}

/**
 * Image slot. With a file (styles/<name>/demo/assets/...) it shows that image. Without one it draws
 * a generic stand-in tile (app icon, book cover, logo, photo) so the demo shows size and motion
 * without anyone's brand.
 */
const Tile: React.FC<{ plan: Plan; slot: string; label: string; src: string | null; size: number; seed: number }> = ({ plan, slot, label, src, size, seed }) => {
  const s = plan.graphics.image;
  // brand colours only (footage tones are greys and browns that read as dead tiles)
  const tones = [plan.colors.accent, plan.colors.accent2, plan.colors.highlight, plan.colors.text].filter((x, i, a) => x && /^#[0-9a-f]{6}$/i.test(x) && a.indexOf(x) === i);
  const a = tones[seed % tones.length], b = tones[(seed + 1) % tones.length];
  const w = slot === 'cover' ? size * 0.68 : size, h = size;
  const radius = slot === 'icon' ? size * 0.22 : slot === 'logo' ? size / 2 : slot === 'cover' ? 6 : s.radius;
  const frame: React.CSSProperties = { width: w, height: h, borderRadius: radius, overflow: 'hidden', boxShadow: s.shadow ?? undefined, position: 'relative', flex: 'none' };
  if (src) return <div style={frame}><Img src={staticFile(src)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>;
  const initial = (label || '?').trim().charAt(0).toUpperCase();
  if (slot === 'cover') {
    return (
      <div style={{ ...frame, background: `linear-gradient(160deg, ${a}, ${b})`, padding: w * 0.09, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div style={{ fontFamily: `'${plan.graphics.titleFont.family}', serif`, fontWeight: 800, color: '#fff', fontSize: w * 0.15, lineHeight: 1.02, textTransform: 'uppercase' }}>{label}</div>
        <div style={{ height: 3, width: '40%', background: 'rgba(255,255,255,.8)' }} />
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: w * 0.06, background: 'rgba(0,0,0,.18)' }} />
      </div>
    );
  }
  return (
    <div style={{ ...frame, background: slot === 'photo' ? `radial-gradient(circle at 50% 35%, ${b}, ${a})` : `linear-gradient(145deg, ${a}, ${b})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span style={{ fontFamily: `'${plan.graphics.titleFont.family}', system-ui`, fontWeight: 800, color: '#fff', fontSize: size * 0.48, lineHeight: 1 }}>{initial}</span>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(255,255,255,.22), rgba(255,255,255,0) 45%)' }} />
    </div>
  );
};
