import { describe, it, expect } from 'vitest';
import { analyseFinding, rankCauses } from '../decisions';

describe('finding analysis', () => {
  it('ranks causes to 100% and lets the measurements move them', () => {
    const plain = rankCauses('popping_up');
    expect(plain.reduce((n, c) => n + c.pct, 0)).toBe(100);
    expect(plain[0].key).toBe('upright');
    const short = rankCauses('popping_up', { firstStepLength: 0.7 });
    expect(short.find((c) => c.key === 'steps')!.pct).toBeGreaterThan(plain.find((c) => c.key === 'steps')!.pct);
  });
  it('gives impact and confidence and waits for the coach', () => {
    const a = analyseFinding('long_contact', { contactMs: 320, fps: 30 });
    expect(a.impact).toBe('High');
    expect(a.confidence).toBeLessThan(0.82);
    expect(a.decision).toBe('pending');
  });
});
