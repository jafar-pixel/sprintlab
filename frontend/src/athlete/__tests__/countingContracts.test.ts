import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import DATA from '../workout/countingContracts.json';
import { cameraCounts, contractFor } from '../workout/contracts';

const lib = new Set<string>();
for (const f of ['src/proven/trainingdb/db.json', 'src/proven/trainingdb/ext-v1.1.json']) for (const e of JSON.parse(readFileSync(f, 'utf8')).exercises) lib.add(e.name);
for (const d of JSON.parse(readFileSync('src/athlete/drillLibrary.json', 'utf8'))) lib.add(d.name);

describe('rep counting contracts (draft)', () => {
  it('every contract has the fields the rules require', () => {
    for (const c of DATA.contracts) {
      for (const k of ['unit', 'starting_position', 'phases', 'completion_event', 'reset_condition', 'sides', 'required_landmarks', 'supported_views', 'minimum_excursion', 'partial_cycle', 'pause', 'occlusion', 'recording_boundary']) expect(c, `${c.id}.${k}`).toHaveProperty(k);
      expect(c.rule_version).toBe('0.1-draft');
    }
  });
  it('matches exercises by their exact library names', () => {
    for (const c of DATA.contracts) for (const m of c.matches) expect(lib.has(m), `${c.id}: ${m}`).toBe(true);
    expect(contractFor('Dead Bug (anti-extension)')?.id).toBe('dead_bug');
    expect(contractFor('Single Leg Calf Raise')?.id).toBe('single_leg_calf_raise');
    expect(contractFor('Bulgarian split squat')).toBeNull();
  });
  it('keeps every activity manual until a contract is implemented and released', () => {
    for (const c of DATA.contracts) expect(c.counting).toBe('manual');
    expect(cameraCounts('Dead Bug (anti-extension)')).toBe(false);
    expect(cameraCounts('Romanian deadlift')).toBe(false);
  });
  it('dead bug: one opposite arm-and-leg extension and return; 10 total alternating by default, L/R by the extending leg', () => {
    const d = contractFor('Dead bug')! as unknown as { sides: Record<string, unknown>; default_target: number };
    expect(d.default_target).toBe(10);
    expect(d.sides.side_by).toBe('extending leg');
    expect(d.sides.default_prescription).toBe('10 total, alternating (5 per side)');
  });
  it('no threshold has a value before calibration', () => {
    for (const c of DATA.contracts) { expect(c.minimum_excursion.entry_threshold).toBeNull(); expect(c.minimum_excursion.exit_threshold).toBeNull(); }
  });
});
