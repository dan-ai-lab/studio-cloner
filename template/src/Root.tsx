import React from 'react';
import { Composition } from 'remotion';
import { Demo } from './Demo';
import type { Plan } from './types';
import samplePlan from './plan.sample.json';

// The plan (timings, colours, fonts, sound cues) is built by `node studio.mjs render <style>`
// from styles/<style>/style.json + demo/demo.json and passed in as props.
export const Root: React.FC = () => (
  <Composition
    id="Demo"
    component={Demo}
    defaultProps={samplePlan as unknown as Plan}
    durationInFrames={samplePlan.durationInFrames}
    fps={samplePlan.fps}
    width={samplePlan.canvas.width}
    height={samplePlan.canvas.height}
    calculateMetadata={({ props }) => ({
      durationInFrames: props.durationInFrames,
      fps: props.fps,
      width: props.canvas.width,
      height: props.canvas.height,
    })}
  />
);
