import React from 'react';
import { OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import type { Plan, Rect } from '../types';

/**
 * The talking-head layer. With the user's own clip (styles/<name>/demo/input/) it plays that clip,
 * continuously across cuts. Without one it draws a stand-in: a soft room in the reference's own
 * footage tones, a person cut-out with light falloff, film grain. Never anyone's real face.
 * Jump cuts punch in around the eye line and shift the framing a little, so every cut reads.
 */
export const Face: React.FC<{ plan: Plan; rect: Rect; punch: number; offsetX: number; shotFrom: number; seed: number }> = ({ plan, rect, punch, offsetX, shotFrom, seed }) => {
  const frame = useCurrentFrame(); // relative to the shot's Sequence
  const face = plan.face;
  const eyeY = plan.eyeLineY - rect.y;
  const originY = (eyeY / rect.h) * 100;
  const originX = ((face.x + face.w / 2 - rect.x) / rect.w) * 100;
  const drift = 1 + 0.004 * Math.sin((frame + shotFrom) / 22); // a camera is never perfectly still
  const inner: React.CSSProperties = { position: 'absolute', inset: 0, transform: `translateX(${offsetX}px) scale(${punch * drift})`, transformOrigin: `${originX}% ${originY}%` };
  return (
    <div style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h, overflow: 'hidden' }}>
      {plan.input ? (
        <div style={inner}>
          <div style={{ position: 'absolute', inset: 0, transformOrigin: '0 0', transform: plan.frame ? `translate(${plan.frame.tx}px, ${plan.frame.ty}px) scale(${plan.frame.s})` : undefined }}>
            <OffthreadVideo src={staticFile(plan.input.src)} trimBefore={shotFrom} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
        </div>
      ) : (
        <>
          <div style={inner}><StandIn plan={plan} rect={rect} seed={seed} /></div>
          <Grain w={rect.w} h={rect.h} frame={frame + shotFrom} />
          <ClipTag plan={plan} rect={rect} />
        </>
      )}
    </div>
  );
};

const tone = (plan: Plan) => {
  const f = (plan.footage && plan.footage.length ? plan.footage : [plan.colors.background ?? '#2a2f36', plan.colors.muted ?? '#6b7280']).slice();
  const lum = (h: string) => { const n = parseInt(h.slice(1, 7), 16); return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
  f.sort((a, b) => lum(a) - lum(b));
  return { dark: f[0], mid: f[Math.floor(f.length / 2)], light: f[f.length - 1], all: f };
};

const StandIn: React.FC<{ plan: Plan; rect: Rect; seed: number }> = ({ plan, rect, seed }) => {
  const w = rect.w, h = rect.h; const t = tone(plan);
  const f = plan.face; const cx = f.x + f.w / 2 - rect.x, cy = f.y + f.h / 2 - rect.y;
  const hw = Math.min(f.w * 0.4, f.h * 0.33), hh = hw * 1.27; // head radii (real proportions, not the whole box)
  const sh = cy + hh + hw * 0.5; // shoulder line
  const id = `s${seed % 3}`;
  const bokeh = [0.12, 0.3, 0.55, 0.78, 0.9, 0.2, 0.68].map((k, i) => ({ x: w * k, y: h * (0.12 + ((i * 37) % 50) / 100), r: w * (0.03 + (i % 3) * 0.02), c: t.all[i % t.all.length] }));
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <linearGradient id={`${id}wall`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={t.mid} /><stop offset="0.7" stopColor={t.dark} /><stop offset="1" stopColor={t.dark} /></linearGradient>
        <radialGradient id={`${id}win`} cx="0.15" cy="0.2" r="0.7"><stop offset="0" stopColor={t.light} stopOpacity="0.75" /><stop offset="1" stopColor={t.light} stopOpacity="0" /></radialGradient>
        <radialGradient id={`${id}body`} cx="0.28" cy="0.12" r="1"><stop offset="0" stopColor={t.mid} /><stop offset="0.4" stopColor={t.dark} /><stop offset="1" stopColor="#0b0d10" /></radialGradient>
        <radialGradient id={`${id}skin`} cx="0.35" cy="0.3" r="0.8"><stop offset="0" stopColor={t.mid} /><stop offset="0.7" stopColor={t.dark} /><stop offset="1" stopColor="#0b0d10" /></radialGradient>
        <radialGradient id={`${id}vig`} cx="0.5" cy="0.45" r="0.75"><stop offset="0.6" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.45" /></radialGradient>
        <filter id={`${id}b1`}><feGaussianBlur stdDeviation={w * 0.03} /></filter>
        <filter id={`${id}b2`}><feGaussianBlur stdDeviation={w * 0.004} /></filter>
        <filter id={`${id}rim`}><feGaussianBlur stdDeviation={w * 0.006} /></filter>
      </defs>
      <rect width={w} height={h} fill={`url(#${id}wall)`} />
      <rect width={w} height={h} fill={`url(#${id}win)`} />
      <g filter={`url(#${id}b1)`} opacity={0.45}>{bokeh.map((b, i) => <circle key={i} cx={b.x} cy={b.y} r={b.r} fill={b.c} />)}</g>
      <rect x={-w * 0.1} y={h * 0.86} width={w * 1.2} height={h * 0.2} fill={t.dark} opacity={0.55} filter={`url(#${id}b2)`} />
      {/* person cut-out: head, neck, shoulders; key light from the window side, rim light on the edge */}
      <g filter={`url(#${id}b2)`}>
        <path d={`M ${cx - hw * 3.6} ${h} C ${cx - hw * 3.5} ${sh + hw * 1.2}, ${cx - hw * 3.1} ${sh + hw * 0.1}, ${cx - hw * 1.6} ${sh - hw * 0.15}
                 C ${cx - hw * 0.9} ${sh - hw * 0.35}, ${cx - hw * 0.55} ${cy + hh * 1.05}, ${cx - hw * 0.5} ${cy + hh * 0.7} L ${cx + hw * 0.5} ${cy + hh * 0.7}
                 C ${cx + hw * 0.55} ${cy + hh * 1.05}, ${cx + hw * 0.9} ${sh - hw * 0.35}, ${cx + hw * 1.6} ${sh - hw * 0.15}
                 C ${cx + hw * 3.1} ${sh + hw * 0.1}, ${cx + hw * 3.5} ${sh + hw * 1.2}, ${cx + hw * 3.6} ${h} Z`} fill={`url(#${id}body)`} />
        <ellipse cx={cx} cy={cy} rx={hw} ry={hh} fill={`url(#${id}skin)`} />
        <path d={`M ${cx - hw * 1.04} ${cy - hh * 0.12} C ${cx - hw * 1.12} ${cy - hh * 1.22}, ${cx + hw * 1.12} ${cy - hh * 1.22}, ${cx + hw * 1.04} ${cy - hh * 0.12} C ${cx + hw * 0.9} ${cy - hh * 0.42}, ${cx + hw * 0.3} ${cy - hh * 0.5}, ${cx - hw * 0.1} ${cy - hh * 0.46} C ${cx - hw * 0.6} ${cy - hh * 0.42}, ${cx - hw * 0.95} ${cy - hh * 0.35}, ${cx - hw * 1.04} ${cy - hh * 0.12} Z`} fill="#0b0d10" opacity={0.9} />
      </g>
      <ellipse cx={cx} cy={cy} rx={hw} ry={hh} fill="none" stroke={t.light} strokeOpacity={0.55} strokeWidth={w * 0.006} strokeDasharray={`${hh * 2.2} ${hh * 9}`} filter={`url(#${id}rim)`} />
      <path d={`M ${cx - hw * 3.5} ${sh + hw * 1.3} C ${cx - hw * 3.1} ${sh + hw * 0.1}, ${cx - hw * 2.2} ${sh - hw * 0.1}, ${cx - hw * 1.4} ${sh - hw * 0.2}`} fill="none" stroke={t.light} strokeOpacity={0.45} strokeWidth={w * 0.006} filter={`url(#${id}rim)`} />
      <rect width={w} height={h} fill={`url(#${id}vig)`} />
    </svg>
  );
};

/** Moving film grain so the stand-in reads as footage, not a flat plate. */
const Grain: React.FC<{ w: number; h: number; frame: number }> = ({ w, h, frame }) => (
  <svg width={w} height={h} style={{ position: 'absolute', inset: 0, mixBlendMode: 'overlay', opacity: 0.22, pointerEvents: 'none' }}>
    <filter id={`grain${frame % 6}`}><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={frame % 6} /><feColorMatrix type="saturate" values="0" /></filter>
    <rect width={w} height={h} filter={`url(#grain${frame % 6})`} />
  </svg>
);

/** "Your clip here" tag on the chest: the stand-in is meant to be replaced by the creator's own clip. */
const ClipTag: React.FC<{ plan: Plan; rect: Rect }> = ({ plan, rect }) => {
  const f = plan.face;
  // between the head and the caption zone, never on the caption
  const fs0 = Math.round(plan.canvas.width * 0.026); const tagH = fs0 * 2.6;
  const capTop = (plan.zones.caption?.y ?? plan.caption.centerY - 60) - plan.safeArea.minGap;
  const lo = f.y + f.h + plan.safeArea.minGap * 0.5, hi = capTop - tagH;
  const y = (hi >= lo ? (lo + hi) / 2 : Math.max(plan.safeArea.y, f.y - tagH - plan.safeArea.minGap)) - rect.y;
  const fs = Math.round(plan.canvas.width * 0.026);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: y, display: 'flex', justifyContent: 'center' }}>
      <div style={{ fontFamily: 'system-ui, sans-serif', textAlign: 'center', color: 'rgba(255,255,255,.92)', background: 'rgba(0,0,0,.28)', border: '2px solid rgba(255,255,255,.35)', borderRadius: 18, padding: `${fs * 0.5}px ${fs}px`, backdropFilter: 'blur(6px)' }}>
        <div style={{ fontSize: fs, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase' }}>{plan.placeholderLabel}</div>
        <div style={{ fontSize: fs * 0.72, opacity: 0.8, marginTop: 4 }}>drop your own video in demo/input</div>
      </div>
    </div>
  );
};

/** Stand-in for B-roll / screen footage in split layouts: the same room tones, no person. */
export const FootagePlate: React.FC<{ plan: Plan; rect: Rect; seed: number }> = ({ plan, rect, seed }) => {
  const frame = useCurrentFrame(); const t = tone(plan);
  const fs = Math.round(plan.canvas.width * 0.026);
  return (
    <div style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h, overflow: 'hidden', background: `linear-gradient(${150 + seed * 25}deg, ${t.light}, ${t.mid} 55%, ${t.dark})` }}>
      <div style={{ position: 'absolute', inset: '-10%', background: `radial-gradient(circle at ${30 + ((frame * 0.15 + seed * 20) % 40)}% 40%, rgba(255,255,255,.25), transparent 45%)` }} />
      <Grain w={rect.w} h={rect.h} frame={frame} />
      <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', fontFamily: 'system-ui, sans-serif', fontSize: fs, letterSpacing: 2, textTransform: 'uppercase', color: 'rgba(255,255,255,.85)', background: 'rgba(0,0,0,.25)', borderRadius: 14, padding: '10px 22px' }}>b-roll / screen here</div>
    </div>
  );
};
