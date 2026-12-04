import { describe, expect, it } from 'vitest';
import { duplicateGroups } from '../admin';
import type { AthleteRow } from '../api';

const A = (id: string, f: string, l: string): AthleteRow => ({ id, first_name: f, last_name: l, coach_id: null, sport: null, position: null });

describe('duplicate profiles', () => {
  it('groups the same name regardless of case and spaces', () => {
    const g = duplicateGroups([A('1', 'Mark', 'Turner'), A('2', 'mark ', 'TURNER'), A('3', 'Liz', 'Loving'), A('4', 'Marcus', 'Johnson')]);
    expect(g).toHaveLength(1);
    expect(g[0].map((x) => x.id).sort()).toEqual(['1', '2']);
  });
  it('finds nothing when names differ', () => {
    expect(duplicateGroups([A('1', 'Mark', 'Turner'), A('2', 'Marcus', 'Turner')])).toEqual([]);
  });
});
