import { describe, expect, it } from 'vitest';
import { labTrack } from '../rules';

describe('guided assessment → rules', () => {
  it('maps PROVEN Lab whole-body keypoints onto the layout the rules read', () => {
    const kp = Array.from({ length: 23 }, (_, i) => ({ x: 100 + i, y: 200 + i, score: 0.9 }));
    const tr = labTrack(() => kp, 3, 60, 1920, 1080);
    const k = tr.frames[0].k!;
    expect(tr.fps).toBe(60);
    expect(k[23 * 3]).toBeCloseTo(111 / 1920); // left hip ← COCO 11
    expect(k[29 * 3]).toBeCloseTo(119 / 1920); // left heel ← COCO 19
    expect(k[32 * 3 + 1]).toBeCloseTo(220 / 1080); // right big toe ← COCO 20
    expect(tr.frames[2].t).toBeCloseTo(2 / 60);
  });
  it('a frame with no pose stays empty', () => {
    expect(labTrack(() => [], 1, 30, 100, 100).frames[0].k).toBeNull();
  });
});
