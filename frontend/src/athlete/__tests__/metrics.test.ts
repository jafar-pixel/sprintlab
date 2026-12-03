import { describe, expect, it } from 'vitest';
import { compareMeasurements, metricInfo } from '../metrics';

describe('clip comparison', () => {
  it('marks faster and higher as better', () => {
    const rows = compareMeasurements({ speed_ms: 6.5, hop_avg_contact_ms: 210, right_knee_range: 100, duration_s: 4 }, { speed_ms: 7.0, hop_avg_contact_ms: 190, right_knee_range: 110, duration_s: 3 });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(by.speed_ms.tone).toBe('better');
    expect(by.speed_ms.delta).toBe(0.5);
    expect(by.hop_avg_contact_ms.tone).toBe('better');
    expect(by.right_knee_range.tone).toBeNull();
    expect(rows[0].key).toBe('speed_ms');
  });
  it('flags a slower clip and ignores raw min/max angles', () => {
    const rows = compareMeasurements({ speed_ms: 7 }, { speed_ms: 6, right_knee_min: 40 });
    expect(rows.find((r) => r.key === 'speed_ms')!.tone).toBe('worse');
    expect(metricInfo('right_knee_min')).toBeNull();
    expect(rows.find((r) => r.key === 'right_knee_min')).toBeUndefined();
  });
  it('handles a clip with no analysis yet', () => {
    const rows = compareMeasurements(null, { speed_ms: 6 });
    expect(rows[0].a).toBeNull();
    expect(rows[0].delta).toBeNull();
  });
});
