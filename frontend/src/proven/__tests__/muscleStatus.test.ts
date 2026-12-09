import { describe, expect, it } from 'vitest';
import { computeStatus, groupKeyOf } from '../muscleStatus';

describe('muscle status from the latest assessment', () => {
  it('a found fault makes its primary and secondary muscle groups limiters', () => {
    const s = computeStatus([{ fault_key: 'popping_up' }], {});
    expect(s.glutes?.status).toBe('limiter');
    expect(s.quadriceps?.status).toBe('limiter');
    expect(s.calves?.status).toBe('limiter');
    expect(s.glutes?.why[0]).toMatch(/Popping up/);
  });
  it('a rejected finding is left out', () => {
    expect(computeStatus([{ fault_key: 'popping_up', decision: 'rejected' }], {})).toEqual({});
  });
  it('uses the muscles saved with the finding when there are any', () => {
    const s = computeStatus([{ fault_key: 'x', label: 'Custom', muscles: [{ muscle: 'pectoralis_major', role: 'primary' }, { muscle: 'deltoids', role: 'stabilizer' }] }], {});
    expect(s.chest?.status).toBe('limiter');
    expect(s.shoulders_arms).toBeUndefined();
  });
  it('a strong test result makes its primary groups strengths', () => {
    const s = computeStatus([], { broad: { distanceM: 3.2, flightMs: 640 } });
    expect(s.glutes?.status).toBe('strength');
    expect(s.hamstrings?.status).toBe('strength');
    expect(s.glutes?.why[0]).toMatch(/Broad jump/);
  });
  it('a weak test result makes its primary groups limiters', () => {
    expect(computeStatus([], { cmj: { heightCm: 22, concentricMs: 440, eccentricMs: 880 } }).calves?.status).toBe('limiter');
  });
  it('a fault wins over a strong number', () => {
    const s = computeStatus([{ fault_key: 'long_contact' }], { broad: { distanceM: 3.2, flightMs: 640 } });
    expect(s.calves?.status).toBe('limiter');
    expect(s.glutes?.status).toBe('strength');
  });
  it('reads the test-map group labels', () => {
    expect(groupKeyOf('Calves (gastrocnemius / soleus)')).toBe('calves');
    expect(groupKeyOf('Hip flexors / adductors')).toBe('hip_flexors');
    expect(groupKeyOf('Upper body (arm drive / alignment)')).toBeNull();
  });
});
