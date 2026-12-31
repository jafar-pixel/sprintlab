import { describe, expect, it } from 'vitest';
import { EMPTY, heightInches, levelText, needsOf, suggestLevel, typeOf } from '../questionnaire';
import type { Answers } from '../questionnaire';

const adult = (p: Partial<Answers>): Answers => ({ ...EMPTY, type: 'adult', parq: 'all_no', ...p });
const student = (p: Partial<Answers>): Answers => ({ ...EMPTY, type: 'student', parq: 'all_no', ...p });

describe('questionnaire', () => {
  it('exposes a woman who wants rounder, lifted glutes', () => {
    const n = needsOf(adult({ sex: 'female', goals: ['glutes'], focus: ['glutes'] }));
    expect(n.goals).toEqual(['Rounder, lifted glutes']);
    expect(n.focus).toEqual(['Glutes']);
    expect(n.photos).toBe(true);
    expect(n.check).toEqual(['body']);
  });
  it('exposes a soccer player who wants speed and a volleyball player who wants to jump', () => {
    const s = needsOf(student({ sport: 'Soccer', goals: ['speed'] }));
    expect(s.check).toEqual(['body', 'start10', 'fly20']);
    expect(s.selfFilm).toEqual(s.check);
    expect(s.photos).toBe(false);
    expect(needsOf(student({ sport: 'Volleyball', goals: ['jump'] })).check).toEqual(['body', 'cmj', 'hops']);
  });
  it('takes more than one goal', () => {
    const n = needsOf(adult({ goals: ['fat_loss', 'glutes', 'athletic'] }));
    expect(n.goals).toHaveLength(3);
    expect(n.check).toEqual(['body', 'start10', 'broad']);
    expect(n.photos).toBe(true);
  });
  it('sets the adult level from the answers', () => {
    expect(suggestLevel(adult({ goals: ['look_good'], days_per_week: '2' }))).toBe(1);
    expect(suggestLevel(adult({ goals: ['athletic'] }))).toBe(3);
    expect(suggestLevel(adult({ goals: ['fat_loss'], pain: 'yes' }))).toBe(1);
    expect(suggestLevel(adult({ now: 'comeback' }))).toBe(2);
    expect(suggestLevel(adult({ now: 'trained' }))).toBe(4);
    expect(suggestLevel(adult({ now: 'returning', goals: ['glutes'] }))).toBe(3);
  });
  it('keeps max-effort tests for sessions with the coach when there is a flag', () => {
    const n = needsOf(student({ parq: 'yes', goals: ['speed'] }));
    expect(n.selfFilm).toEqual(['body']);
    expect(n.flags[0]).toMatch(/PAR-Q\+/);
  });
  it('reads the type, level and height back', () => {
    expect(typeOf(levelText('adult', 3))).toEqual({ type: 'adult', level: 3 });
    expect(typeOf('Student athlete')).toEqual({ type: 'student', level: null });
    // saved under the old three levels: read by name
    expect(typeOf('Adult · Level 3 · Comeback').level).toBe(2);
    expect(typeOf('Adult · Level 2 · Athlete (out of shape)').level).toBe(3);
    expect(heightInches({ height_in: '70' })).toBe(70);
    expect(heightInches({ height_in: '7' })).toBeNull();
  });
});
