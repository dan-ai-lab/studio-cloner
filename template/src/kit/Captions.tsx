import React from 'react';
import { useCurrentFrame } from 'remotion';
import type { Box, CaptionGroup, Plan } from '../types';
import { animStyle, progress } from './anim';

export const hexA = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
export const boxCss = (b: Box | null): React.CSSProperties =>
  b ? { background: hexA(b.color, b.opacity), borderRadius: b.radius, padding: `${b.padY}px ${b.padX}px`, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' } : {};

/**
 * One caption group on a fixed centre line (caption.centerY): captions never jump.
 * Groups change a few frames before the word and hold until the next group starts.
 * Options from style.json: fill-in (spoken words keep their colour), emphasis weight,
 * a quote style, per-line stepped boxes, two-tone lines.
 */
export const Caption: React.FC<{ plan: Plan; group: CaptionGroup }> = ({ plan, group }) => {
  const frame = useCurrentFrame() + group.from;
  const c = plan.caption;
  const col = (k?: string) => (k ? plan.colors[k] ?? k : undefined);
  // a group that replaces another one swaps in place (no fade from zero, so nothing blinks)
  const ent = progress(frame, group.from, c.enter);
  const enter = group.contiguous ? { ...animStyle(c.enter, ent), opacity: 1 } : animStyle(c.enter, ent);
  const q = group.quote && c.quote ? c.quote : null;
  const font = q ? q.font : c.font;
  const text = (t: string) => (c.uppercase && !q ? t.toUpperCase() : t);
  const strokeCss: React.CSSProperties = c.stroke && c.stroke.width > 0 ? { WebkitTextStroke: `${c.stroke.width}px ${c.stroke.color}`, paintOrder: 'stroke fill' } : {};
  const perLine = !!c.box?.perLine;
  const left = c.align === 'center' ? (plan.canvas.width - c.maxWidth) / 2 : c.left;
  return (
    <div style={{ position: 'absolute', left, width: c.maxWidth, top: c.centerY, transform: 'translateY(-50%)', display: 'flex', justifyContent: c.align === 'center' ? 'center' : 'flex-start' }}>
      <div style={{
        ...enter, display: 'inline-flex', flexDirection: 'column', alignItems: c.align === 'center' ? 'center' : 'flex-start', width: 'max-content', maxWidth: c.maxWidth,
        fontFamily: `'${font.family}', system-ui, sans-serif`, fontWeight: font.weight, fontStyle: q?.italic || font.italic ? 'italic' : 'normal', fontSize: c.fontSize,
        lineHeight: c.lineHeight, letterSpacing: c.letterSpacing, color: q ? col(q.color) : c.color, textShadow: c.shadow ?? undefined, textAlign: c.align,
        ...(perLine ? {} : boxCss(c.box)), transformOrigin: '50% 50%',
      }}>
        {group.lines.map((line, li) => (
          <div key={li} style={{ whiteSpace: 'nowrap', color: !q && c.lineColors?.[li] ? col(c.lineColors[li]) : undefined, ...(perLine ? { ...boxCss(c.box), marginTop: li ? -Math.round((c.box?.padY ?? 0) * 0.35) : 0 } : {}) }}>
            {line.map((wi, k) => {
              const w = group.words[wi];
              const hl = c.highlight;
              const style: React.CSSProperties = { ...strokeCss, display: 'inline-block', position: 'relative', marginRight: k < line.length - 1 ? '0.28em' : 0 };
              if (c.fill && !q) style.color = col(frame >= w.from ? c.fill.spoken : c.fill.upcoming);
              if (w.emph && c.emphasis) {
                if (c.emphasis.weight) style.fontWeight = c.emphasis.weight;
                if (c.emphasis.color) style.color = col(c.emphasis.color);
                if (c.emphasis.italic) style.fontStyle = 'italic';
              }
              const active = frame >= w.from && frame < w.to && hl.type !== 'none';
              if (active || (w.emph && !c.emphasis && hl.type !== 'none')) {
                if (hl.type === 'color') style.color = col(hl.color);
                if (hl.type === 'scale') style.transform = 'scale(1.12)';
                if (hl.type === 'box') { style.background = col(hl.color); style.color = col(hl.textColor) ?? c.color; style.borderRadius = 10; style.padding = '0 0.15em'; style.margin = `0 ${k < line.length - 1 ? '0.13em' : '-0.15em'} 0 -0.15em`; }
                if (hl.type === 'underline') style.boxShadow = `inset 0 -0.18em 0 ${col(hl.color)}`;
                if (hl.type === 'sweep') { const p = Math.min(1, Math.max(0, (frame - w.from) / Math.max(1, hl.frames ?? 6))); style.backgroundImage = `linear-gradient(${col(hl.color)}, ${col(hl.color)})`; style.backgroundRepeat = 'no-repeat'; style.backgroundSize = `${p * 100}% 72%`; style.backgroundPosition = '0 70%'; style.padding = '0 0.08em'; }
              }
              return <span key={wi} style={style}>{text(w.text)}</span>;
            })}
          </div>
        ))}
      </div>
    </div>
  );
};
