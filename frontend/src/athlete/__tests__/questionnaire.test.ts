import { describe, expect, it } from 'vitest';
import { EMPTY, heightInches, levelText, needsOf, suggestLevel, typeOf } from '../questionnaire';
import type { Answers } from '../questionnaire';

const adult = (p: Partial<Answers>): Answers => ({ ...EMPTY, type: 'adult', parq: 'all_no', ...p });

describe('questionnaire', () => {
  it('exposes an adult woman wanting fat loss and glutes', () => {
    const n = needsOf(adult({ sex: 'female', goals: ['fat_loss', 'glutes'], main_goal: 'glutes' }));
    expect(n.level).toBe(1);
    expect(n.main).toBe('Build my glutes (glute-focused)');
    expect(n.qualities).toContain('Glute strength and size (hip extension)');
    expect(n.check).toEqual(['body', 'broad']);
  });
  it('exposes a soccer player wanting speed and a volleyball player wanting to jump', () => {
    const s = needsOf({ ...EMPTY, type: 'student', parq: 'all_no', sport: 'Soccer', goals: ['accel', 'top_speed'] });
    expect(s.check).toEqual(['body', 'start10', 'fly20']);
    expect(s.selfFilm).toEqual(s.check);
    const v = needsOf({ ...EMPTY, type: 'student', parq: 'all_no', sport: 'Volleyball', goals: ['jump_up'] });
    expect(v.check).toEqual(['body', 'cmj', 'hops']);
  });
  it('sets the adult level from the answers', () => {
    expect(suggestLevel(adult({}))).toBe(1);
    expect(suggestLevel(adult({ sport_history: 'college' }))).toBe(2);
    expect(suggestLevel(adult({ sport_history: 'college', surgery: 'ACL 2024' }))).toBe(3);
  });
  it('keeps max-effort tests for sessions with the coach when there is a flag', () => {
    const n = needsOf({ ...EMPTY, type: 'student', parq: 'yes', goals: ['accel', 'jump_up'] });
    expect(n.selfFilm).toEqual(['body', 'cmj']);
    expect(n.flags[0]).toMatch(/PAR-Q\+/);
  });
  it('reads the type and level back', () => {
    expect(typeOf(levelText('adult', 3))).toEqual({ type: 'adult', level: 3 });
    expect(typeOf('Student athlete')).toEqual({ type: 'student', level: null });
    expect(typeOf('Level 3 Mobile')).toEqual({ type: null, level: null });
    expect(heightInches({ height_ft: '5', height_in: '10' })).toBe(70);
  });
});
