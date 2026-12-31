import { describe, expect, it } from 'vitest';
import { formatDose, minutesOf, parseDose, setsOf } from '../command/dose';

describe('plan doses', () => {
  it('reads and writes the engine dose format', () => {
    const f = parseDose('2×6–10 reps each side · rest 90 s');
    expect(f).toEqual({ sets: '2', work: '6–10', unit: 'reps each side', rest: '90' });
    expect(formatDose(f)).toBe('2×6–10 reps each side · rest 90 s');
    expect(parseDose('2×6 reps · rest 2 min').rest).toBe('120');
    expect(formatDose({ sets: '3', work: '20', unit: 'm', rest: '120' })).toBe('3×20 m · rest 2 min');
  });
  it('keeps doses it cannot read', () => {
    expect(formatDose(parseDose('Easy 10 min jog'))).toBe('Easy 10 min jog');
  });
  it('counts sets and minutes', () => {
    expect(setsOf('3×5 reps')).toBe(3);
    expect(minutesOf('1×20 min')).toBe(20);
    expect(minutesOf('2×6 reps')).toBe(0);
  });
});
