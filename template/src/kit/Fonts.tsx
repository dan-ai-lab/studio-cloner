import { useEffect, useState } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';
import type { Plan } from '../types';

/** Loads the style's fonts (downloaded from Google Fonts at render time) before the first frame. */
export const useFonts = (plan: Plan) => {
  const [handle] = useState(() => delayRender('Loading style fonts'));
  useEffect(() => {
    const jobs = plan.fonts.map((f) =>
      new FontFace(f.family, `url(${staticFile(f.src)})`, { weight: String(f.weight), style: f.italic ? 'italic' : 'normal' })
        .load()
        .then((face) => { (document.fonts as unknown as { add: (f: FontFace) => void }).add(face); })
        .catch(() => { /* falls back to system-ui; render.mjs already warned */ }),
    );
    Promise.all(jobs).finally(() => continueRender(handle));
  }, [plan.fonts, handle]);
};
