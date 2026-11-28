import React from 'react';
import { Audio, Sequence, staticFile } from 'remotion';
import type { Plan } from '../types';

/**
 * Sound layer driven by the style's sound map. Each cue plays the user's own SFX file
 * (styles/<name>/sfx/<cue-type>/) at the measured frame and at the measured level relative
 * to the voice. No sound files ship with Studio Cloner; cues without a file stay silent
 * and are listed in demo/cues.json.
 */
export const Sound: React.FC<{ plan: Plan }> = ({ plan }) => (
  <>
    {plan.input?.hasAudio && <Audio src={staticFile(plan.input.src)} />}
    {plan.bed && <Audio src={staticFile(plan.bed.src)} volume={plan.bed.volume} loop />}
    {plan.sfx.filter((e) => e.src).map((e, i) => (
      <Sequence key={i} from={e.frame} layout="none" name={`sfx ${e.type} (${e.on})`}>
        <Audio src={staticFile(e.src as string)} volume={e.volume} />
      </Sequence>
    ))}
  </>
);
