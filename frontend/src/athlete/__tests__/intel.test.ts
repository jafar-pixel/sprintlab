import { describe, expect, it } from 'vitest';
import { changeStatus } from '../command/AthleteIntel';
import { money, totalCents } from '../command/invoices';
import { QUALITIES } from '../Overview';
import type { Trend } from '../Reassess';

const q = QUALITIES[0]; // acceleration, lower is better
const tr = (base: number, now: number, n = 2): Trend => ({ key: 'start10.time', q, points: Array.from({ length: n }, (_, i) => ({ at: `2026-0${i + 1}-01`, value: i ? now : base })), base, now, changePct: (100 * (now - base)) / base, better: now < base, validated: false });

describe('Athlete Intelligence', () => {
  it('claims a change only past the smallest real change', () => {
    expect(changeStatus(tr(1.9, 1.9, 1), 0.1).text).toBe('One test');
    expect(changeStatus(tr(1.9, 1.8), undefined).text).toMatch(/Not confirmed/);
    expect(changeStatus(tr(1.9, 1.85), 0.1).text).toBe('Within measurement error');
    expect(changeStatus(tr(1.9, 1.7), 0.1).text).toBe('Real improvement');
    expect(changeStatus(tr(1.7, 1.9), 0.1).text).toBe('Real decline');
  });
  it('totals invoices', () => {
    expect(totalCents([{ quantity: 1, unit_cents: 7500 }, { quantity: 2, unit_cents: 3500 }])).toBe(14500);
    expect(money(14500)).toBe('$145');
    expect(money(3550)).toBe('$35.50');
  });
});
