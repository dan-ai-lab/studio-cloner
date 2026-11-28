import React from 'react';
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame } from 'remotion';
import type { Plan, Shot } from './types';
import { Face, FootagePlate } from './kit/Face';
import { Graphic } from './kit/Graphic';
import { Screen } from './kit/Screen';
import { Caption } from './kit/Captions';
import { Sound } from './kit/Sound';
import { Guides } from './kit/Guides';
import { useFonts } from './kit/Fonts';

export const Demo: React.FC<Plan> = (plan) => {
  useFonts(plan);
  return (
    <AbsoluteFill style={{ background: plan.colors.background ?? '#111' }}>
      {plan.shots.map((s, i) => (
        <Sequence key={`shot${i}`} from={s.from} durationInFrames={Math.max(1, s.to - s.from + (['dissolve', 'slide', 'whip'].includes(plan.transition.type) ? plan.transition.frames : 0))} name={`shot ${i + 1} (${s.layout})`}>
          <ShotView plan={plan} shot={s} index={i} />
        </Sequence>
      ))}
      {plan.overlays.map((g, i) => (
        <Sequence key={`g${i}`} from={g.from} durationInFrames={Math.max(1, g.to - g.from)} name={`graphic ${g.kind}`}>
          <Graphic plan={plan} g={g} />
        </Sequence>
      ))}
      {plan.captions.map((c, i) => (
        <Sequence key={`c${i}`} from={c.from} durationInFrames={Math.max(1, c.to - c.from)} name={`caption ${i + 1}`}>
          <Caption plan={plan} group={c} />
        </Sequence>
      ))}
      <Sound plan={plan} />
      {plan.guides && <Guides plan={plan} />}
    </AbsoluteFill>
  );
};

const ShotView: React.FC<{ plan: Plan; shot: Shot; index: number }> = ({ plan, shot, index }) => {
  const frame = useCurrentFrame();
  const W = plan.canvas.width, H = plan.canvas.height;
  const t = plan.transition;
  // measured transition into this shot (cut = none)
  const tin = index > 0 && t.type !== 'cut' && t.frames > 0 ? interpolate(frame, [0, t.frames], [0, 1], { extrapolateRight: 'clamp' }) : 1;
  const wrap: React.CSSProperties =
    t.type === 'dissolve' ? { opacity: tin } :
    t.type === 'slide' ? { transform: `translateX(${(1 - tin) * W}px)` } :
    t.type === 'whip' ? { transform: `translateX(${(1 - tin) * W * 0.6}px)`, filter: `blur(${(1 - tin) * 40}px)` } : {};
  let content: React.ReactNode;
  if (shot.layout === 'split') {
    const topH = Math.round(H * plan.split.ratio);
    const top = { x: 0, y: 0, w: W, h: topH }, bottom = { x: 0, y: topH, w: W, h: H - topH };
    const [foot, face] = plan.split.order === 'face-top' ? [bottom, top] : [top, bottom];
    content = (<>
      {shot.screen ? (
        <div style={{ position: 'absolute', left: foot.x, top: foot.y, width: foot.w, height: foot.h, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: 0, top: -foot.y, width: W, height: H }}><Screen plan={plan} s={shot.screen} shotFrom={shot.from} /></div>
          {plan.split.seamShade && <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '55%', background: 'linear-gradient(180deg, rgba(0,0,0,0), rgba(0,0,0,.78))' }} />}
        </div>
      ) : <FootagePlate plan={plan} rect={foot} seed={shot.beat} />}
      <Face plan={{ ...plan, eyeLineY: face.y + face.h * 0.38, face: { x: face.x + face.w * 0.36, y: face.y + face.h * 0.18, w: face.w * 0.28, h: face.h * 0.34 } }} rect={face} punch={shot.punch} offsetX={shot.offsetX} shotFrom={shot.from} seed={index} />
    </>);
  } else if (shot.layout === 'screen' && shot.screen) {
    // a cut inside a screen beat is a punch-in on the screen
    content = <AbsoluteFill style={{ transform: `scale(${shot.punch})`, transformOrigin: '50% 45%' }}><Screen plan={plan} s={shot.screen} shotFrom={shot.from} /></AbsoluteFill>;
  } else if (shot.layout === 'graphic') {
    content = <AbsoluteFill style={{ background: plan.colors[plan.graphicBackground] ?? plan.graphicBackground }} />;
  } else {
    content = <Face plan={plan} rect={{ x: 0, y: 0, w: W, h: H }} punch={shot.punch} offsetX={shot.offsetX} shotFrom={shot.from} seed={index} />;
  }
  // slow continuous drift / zoom inside every shot, so nothing ever sits frozen
  const d = plan.shotDrift; const sec = frame / plan.fps;
  const drift: React.CSSProperties = d.zoomPerSec || d.panXPerSec ? { transform: `translateX(${d.panXPerSec * sec * (index % 2 ? -1 : 1)}px) scale(${1 + d.zoomPerSec * sec})`, transformOrigin: '50% 45%' } : {};
  return (
    <AbsoluteFill style={wrap}>
      <AbsoluteFill style={drift}>{content}</AbsoluteFill>
      {t.type === 'flash' && index > 0 && frame < t.frames && (
        <AbsoluteFill style={{ background: '#fff', opacity: 1 - frame / Math.max(1, t.frames) }} />
      )}
    </AbsoluteFill>
  );
};
