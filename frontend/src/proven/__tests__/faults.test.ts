import { describe, expect, it } from 'vitest';
import { findingsOf, weakMuscles } from '../faults';

describe('limiter findings → muscles', () => {
  it('maps a hit rule to its fault and weak muscles, a passed one to none', () => {
    const f = findingsOf('start10', '40 yd', {
      limiters: [
        { ruleId: 'd4aaec4e-c3aa-4f2f-b3f5-0b8bd977e61c', hit: true, label: 'Shin angle', value: '58°', rule: '> 55°' },
        { ruleId: '4b52c51a-c3ff-403f-aaec-00cd91339b24', hit: false, label: 'First step', value: '1.1 m', rule: '< 0.9 m' },
      ],
    });
    expect(f.map((x) => [x.fault, x.hit])).toEqual([['popping_up', true], ['popping_up', false]]);
    expect(weakMuscles(f).sort()).toEqual(['gastrocnemius', 'gluteus_maximus', 'soleus', 'vastus_lateralis', 'vastus_medialis']);
  });

  it('drop jump contact uses the 250 ms landing rule', () => {
    expect(findingsOf('drop12', 'Drop', { data: { contactMs: 262 } })[0]).toMatchObject({ fault: 'long_contact', hit: true });
    expect(findingsOf('drop12', 'Drop', { data: { contactMs: 238 } })[0].hit).toBe(false);
  });
});
