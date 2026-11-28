import React from 'react';
import type { Plan, Rect } from '../types';

/** Safe-area and zone outlines, for checking stills only (render --guides). Never in the final demo. */
export const Guides: React.FC<{ plan: Plan }> = ({ plan }) => {
  const box = (r: Rect, color: string, label: string, dashed = false) => (
    <div key={label} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, boxSizing: 'border-box',
      border: `3px ${dashed ? 'dashed' : 'solid'} ${color}`, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: 0, top: -30, font: '600 22px ui-monospace, monospace', color, background: 'rgba(0,0,0,.55)', padding: '2px 8px' }}>{label}</div>
    </div>
  );
  const s = plan.safeArea;
  return (
    <>
      {box(s, '#00e5ff', `safe area x ${s.x}-${s.x + s.w} y ${s.y}-${s.y + s.h}`, true)}
      {Object.entries(plan.zones).filter(([k]) => k !== 'face').map(([k, r]) => box(r, '#ff3df2', k))}
      <div style={{ position: 'absolute', left: 0, right: 0, top: plan.caption.centerY, borderTop: '2px solid #ffe600' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: plan.eyeLineY, borderTop: '2px dotted #7CFF6B' }} />
    </>
  );
};
