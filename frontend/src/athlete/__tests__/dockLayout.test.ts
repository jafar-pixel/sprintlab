import { describe, expect, it } from 'vitest';
import { clampDock, DEFAULT_DOCK } from '../command/layout';

describe('Command Center dock sizes', () => {
  it('keeps docks inside their limits', () => {
    const d = clampDock({ ...DEFAULT_DOCK, lw: 50, rw: 900, bh: 1000 });
    expect([d.lw, d.rw, d.bh]).toEqual([170, 480, 310]);
  });
  it('leaves sizes inside the limits alone', () => {
    expect(clampDock(DEFAULT_DOCK)).toEqual(DEFAULT_DOCK);
  });
});
