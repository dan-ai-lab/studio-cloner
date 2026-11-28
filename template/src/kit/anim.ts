import { Easing, interpolate } from 'remotion';
import type { Anim } from '../types';

/** 0..1 progress of an animation that starts at `start` (frames) and lasts anim.frames. */
export const progress = (frame: number, start: number, anim: Anim): number => {
  if (anim.type === 'none' || anim.frames <= 0) return frame >= start ? 1 : 0;
  const [a, b, c, d] = anim.easing;
  return interpolate(frame, [start, start + anim.frames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(a, b, c, d),
  });
};

/** CSS for an element at progress p (0 = hidden, 1 = settled). Works for entrances; for exits pass 1 - p. */
export const animStyle = (anim: Anim, p: number): React.CSSProperties => {
  const base = animCore(anim, p);
  return anim.blur ? { ...base, filter: `blur(${Math.max(0, 1 - p) * anim.blur}px)` } : base;
};

const animCore = (anim: Anim, p: number): React.CSSProperties => {
  const dist = anim.distance ?? 80;
  const s0 = anim.fromScale ?? (anim.type === 'pop' ? 0.6 : 0.9);
  // opacity reaches 1 quickly so an overshooting easing still reads as solid
  const opacity = anim.type === 'none' ? (p > 0 ? 1 : 0) : Math.min(1, Math.max(0, p * 2.5));
  switch (anim.type) {
    case 'pop':
    case 'scale':
      return { opacity, transform: `scale(${s0 + (1 - s0) * p})` };
    case 'fade':
      return { opacity: Math.min(1, Math.max(0, p)) };
    case 'rise': // comes up from below its masked zone (e.g. from behind the head): no fade
      return { transform: `translateY(${(1 - p) * (anim.distance ?? 400)}px)` };
    case 'slide-up':
      return { opacity, transform: `translateY(${(1 - p) * dist}px)` };
    case 'slide-down':
    case 'drop':
      return { opacity, transform: `translateY(${-(1 - p) * dist}px)` };
    case 'slide-left':
      return { opacity, transform: `translateX(${(1 - p) * dist}px)` };
    case 'slide-right':
      return { opacity, transform: `translateX(${-(1 - p) * dist}px)` };
    case 'wipe':
      return { clipPath: `inset(0 ${Math.max(0, (1 - p) * 100)}% 0 0)` };
    default:
      return { opacity };
  }
};

/** Combined entrance + exit for an element living from `from` to `to` (frames, absolute). */
export const lifeStyle = (frame: number, from: number, to: number, enter: Anim, exit: Anim): React.CSSProperties => {
  const exitStart = to - (exit.type === 'none' ? 0 : exit.frames);
  if (frame >= exitStart && exit.type !== 'none') return animStyle(exit, 1 - progress(frame, exitStart, exit));
  return animStyle(enter, progress(frame, from, enter));
};
