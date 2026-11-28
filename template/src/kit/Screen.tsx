import React from 'react';
import { Easing, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame } from 'remotion';
import type { Plan, ScreenShot } from '../types';

const col = (plan: Plan, k?: string) => (k ? plan.colors[k] ?? k : undefined);
const ease = (b: [number, number, number, number]) => Easing.bezier(b[0], b[1], b[2], b[3]);

/**
 * Full-frame screen layout: the user's screen recording or image (demo/assets), or a generic UI mock
 * in the style's colours (never a real product's UI). Moves measured from screen-led creators:
 * a floating window with rounded corners and a shadow on a background, slow scroll, eased punch-ins
 * onto a named box (px on the canvas), and a cursor that glides and clicks.
 */
export const Screen: React.FC<{ plan: Plan; s: ScreenShot; shotFrom: number }> = ({ plan, s, shotFrom }) => {
  const local = useCurrentFrame(); // relative to the shot
  const f = local + shotFrom; // absolute frame
  const W = plan.canvas.width, H = plan.canvas.height;
  const st = plan.screen;
  const win = s.mode === 'window' ? st.window : { x: 0, y: 0, w: W, h: H, radius: 0, shadow: null };

  // camera: eased zooms onto boxes, starting from the whole frame
  let cam = { x: 0, y: 0, w: W, h: H };
  for (const z of s.zooms) {
    if (f < z.from) break;
    const p = interpolate(f, [z.from, z.from + Math.max(1, z.frames)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease(z.easing) });
    const target = z.box ? fitBox(z.box, W, H) : { x: 0, y: 0, w: W, h: H };
    cam = { x: cam.x + (target.x - cam.x) * p, y: cam.y + (target.y - cam.y) * p, w: cam.w + (target.w - cam.w) * p, h: cam.h + (target.h - cam.h) * p };
  }
  const k = W / cam.w;
  const camera: React.CSSProperties = { position: 'absolute', inset: 0, transformOrigin: '0 0', transform: `scale(${k}) translate(${-cam.x}px, ${-cam.y}px)` };

  // slow scroll inside the screen content
  const scroll = (s.scrollPxPerSec ?? st.scrollPxPerSec) * ((f - s.from) / plan.fps);
  const bg = st.background.length > 1 ? `linear-gradient(180deg, ${st.background.map((c) => col(plan, c)).join(', ')})` : col(plan, st.background[0]);

  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: bg }}>
      <div style={camera}>
        {!s.stack && <div style={{ position: 'absolute', left: win.x, top: win.y, width: win.w, height: win.h, borderRadius: win.radius, overflow: 'hidden', boxShadow: win.shadow ?? undefined, background: col(plan, st.surface) }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: -scroll }}>
            {s.src ? (
              /\.(mp4|mov|webm|m4v)$/i.test(s.src)
                ? <OffthreadVideo src={staticFile(s.src)} trimBefore={Math.max(0, f - s.from)} muted style={{ width: '100%', display: 'block' }} />
                : <Img src={staticFile(s.src)} style={{ width: '100%', display: 'block' }} />
            ) : <MockUI plan={plan} w={win.w} h={win.h * 1.6} title={s.title} rows={s.rows} active={s.active} />}
          </div>
        </div>}
        {s.stack && <Stack plan={plan} s={s} f={f} />}
        {st.dock && <Dock plan={plan} />}
        {s.cursor.length > 0 && <Cursor plan={plan} pts={s.cursor} f={f} />}
      </div>
    </div>
  );
};

/** Keep the zoom box at the canvas aspect ratio (centred on the requested box). */
function fitBox(b: [number, number, number, number], W: number, H: number) {
  const [x, y, w, h] = b; const r = W / H;
  let bw = w, bh = h; if (bw / bh > r) bh = bw / r; else bw = bh * r;
  const cx = x + w / 2, cy = y + h / 2;
  return { x: Math.min(Math.max(0, cx - bw / 2), W - bw), y: Math.min(Math.max(0, cy - bh / 2), H - bh), w: bw, h: bh };
}

/** Generic app mock: window bar, sidebar, title, rows with progress dots. Style colours only. */
const MockUI: React.FC<{ plan: Plan; w: number; h: number; title: string; rows: string[]; active: number }> = ({ plan, w, h, title, rows, active }) => {
  const c = plan.colors; const st = plan.screen;
  const ink = col(plan, st.ink) ?? '#222', muted = c.muted ?? '#999', accent = c.accent ?? '#e76', line = col(plan, st.line) ?? 'rgba(0,0,0,.08)';
  const fs = w * 0.034; const font = `'${plan.graphics.bodyFont.family}', system-ui, sans-serif`;
  return (
    <div style={{ width: w, height: h, position: 'relative', fontFamily: font, color: ink }}>
      <div style={{ height: w * 0.07, display: 'flex', alignItems: 'center', gap: w * 0.012, padding: `0 ${w * 0.03}px`, borderBottom: `1px solid ${line}` }}>
        {['#ff5f57', '#febc2e', '#28c840'].map((d) => <span key={d} style={{ width: w * 0.018, height: w * 0.018, borderRadius: 99, background: d, opacity: 0.9 }} />)}
        <div style={{ marginLeft: w * 0.04, height: w * 0.03, width: w * 0.35, borderRadius: 8, background: line }} />
      </div>
      <div style={{ display: 'flex' }}>
        <div style={{ width: w * 0.22, padding: w * 0.03, borderRight: `1px solid ${line}`, display: 'flex', flexDirection: 'column', gap: w * 0.022 }}>
          {[0.7, 0.5, 0.62, 0.45, 0.55].map((k, i) => <div key={i} style={{ height: w * 0.018, width: `${k * 100}%`, borderRadius: 6, background: i === 1 ? accent : line, opacity: i === 1 ? 0.8 : 1 }} />)}
        </div>
        <div style={{ flex: 1, padding: w * 0.05 }}>
          <div style={{ fontFamily: `'${plan.graphics.titleFont.family}', serif`, fontWeight: 700, fontSize: fs * 1.6, marginBottom: w * 0.02 }}>{title}</div>
          <div style={{ display: 'inline-block', fontSize: fs * 0.7, color: muted, border: `1px solid ${line}`, borderRadius: 99, padding: `${fs * 0.15}px ${fs * 0.6}px`, marginBottom: w * 0.04 }}>Today</div>
          {rows.map((r, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${fs * 0.75}px ${fs * 0.6}px`, marginBottom: fs * 0.45, borderRadius: 12, border: `1px solid ${line}`, background: i === active ? `${accent}14` : 'transparent', fontSize: fs }}>
              <span>{r}</span>
              <span style={{ display: 'flex', gap: fs * 0.25 }}>{[0, 1, 2, 3, 4].map((d) => <i key={d} style={{ width: fs * 0.7, height: fs * 0.7, borderRadius: 99, background: d <= (i * 2 + 1) % 5 ? accent : line, display: 'inline-block' }} />)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/** A cascade of small app windows popping in one after another (measured stagger, slight overshoot). */
const Stack: React.FC<{ plan: Plan; s: ScreenShot; f: number }> = ({ plan, s, f }) => {
  const W = plan.canvas.width, H = plan.canvas.height; const st = s.stack!;
  const pos = [[0.05, 0.22], [0.42, 0.2], [0.3, 0.3], [0.6, 0.36], [0.08, 0.46], [0.5, 0.48], [0.25, 0.58], [0.62, 0.62], [0.1, 0.66]];
  return (
    <>
      {Array.from({ length: st.count }, (_, i) => {
        const t0 = st.from + i * st.stagger; if (f < t0) return null;
        const p = interpolate(f, [t0, t0 + 6], [0, 1], { extrapolateRight: 'clamp', easing: Easing.bezier(0.34, 1.4, 0.64, 1) });
        const [px, py] = pos[i % pos.length]; const w = W * 0.5, h = w * 0.62;
        return (
          <div key={i} style={{ position: 'absolute', left: px * W, top: py * H, width: w, height: h, borderRadius: 16, overflow: 'hidden', background: plan.colors[plan.screen.surface] ?? '#fff', boxShadow: '0 18px 40px rgba(0,0,0,.18)', transform: `scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 2), transformOrigin: '50% 60%' }}>
            <MockUI plan={plan} w={w} h={h} title={s.rows[i % s.rows.length]} rows={s.rows.slice(0, 3)} active={i % 3} />
          </div>
        );
      })}
    </>
  );
};

const Dock: React.FC<{ plan: Plan }> = ({ plan }) => {
  const W = plan.canvas.width; const st = plan.screen; const n = 11; const s = W * 0.05;
  const tones = [plan.colors.accent, plan.colors.accent2, plan.colors.highlight, plan.colors.text, plan.colors.muted].filter(Boolean) as string[];
  return (
    <div style={{ position: 'absolute', left: (W - n * (s + 10)) / 2 - 12, top: st.dockY, padding: 10, borderRadius: 18, background: 'rgba(255,255,255,.45)', backdropFilter: 'blur(10px)', display: 'flex', gap: 10, boxShadow: '0 8px 24px rgba(0,0,0,.12)' }}>
      {Array.from({ length: n }, (_, i) => <span key={i} style={{ width: s, height: s, borderRadius: s * 0.24, background: `linear-gradient(145deg, ${tones[i % tones.length]}, ${tones[(i + 2) % tones.length]})`, display: 'inline-block' }} />)}
    </div>
  );
};

/** Cursor gliding between points (canvas px) with an ease, and a click ring. */
const Cursor: React.FC<{ plan: Plan; pts: { at: number; x: number; y: number; click?: boolean }[]; f: number }> = ({ plan, pts, f }) => {
  const st = plan.screen.cursor;
  let x = pts[0].x, y = pts[0].y; let clickAge = 999;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (f >= b.at) { x = b.x; y = b.y; continue; }
    if (f > a.at) { const p = interpolate(f, [a.at, b.at], [0, 1], { easing: Easing.bezier(0.65, 0, 0.35, 1) }); x = a.x + (b.x - a.x) * p; y = a.y + (b.y - a.y) * p; }
    break;
  }
  for (const p of pts) if (p.click && f >= p.at) clickAge = f - p.at;
  const sz = st.size;
  return (
    <>
      {clickAge < 12 && <div style={{ position: 'absolute', left: x - sz, top: y - sz, width: sz * 2, height: sz * 2, borderRadius: 99, border: `3px solid ${col(plan, st.color)}`, opacity: 1 - clickAge / 12, transform: `scale(${0.4 + clickAge / 12})` }} />}
      <svg width={sz} height={sz * 1.4} viewBox="0 0 20 28" style={{ position: 'absolute', left: x, top: y, filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.35))' }}>
        <path d="M1 1 L1 22 L7 17 L11 26 L15 24 L11 15 L19 15 Z" fill={col(plan, st.color)} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    </>
  );
};
