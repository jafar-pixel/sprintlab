// The Training Intelligence engine's plan as program weeks the app already shows, edits and plays.
import type { Emphasis, EnginePlan } from '../../proven/trainingdb/engine';
import type { PlanWeek } from '../training';
import type { ProgramSession } from './program';

const ISO_DAY = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export interface EngineMeta {
  source: 'training-intelligence'; release: string; programId: string; program: string; goal: string; population: string; restrictions: string;
  gates: EnginePlan['gates']; held: EnginePlan['held']; assessments: EnginePlan['assessments']; phases: EnginePlan['phases']; notes: string[];
  /** safety gates the coach overrode, and extra work the coach asked for */
  cleared?: string[]; emphasis?: Emphasis[];
}

export function weeksFromEngine(p: EnginePlan, n = p.weeks.length): PlanWeek[] {
  return p.weeks.slice(0, n).map((w) => ({
    week: w.week,
    theme: `${w.phase} · ${w.stage}`,
    sessions: w.days.map((d): ProgramSession => ({
      key: `w${w.week}_${ISO_DAY[d.dow].slice(0, 3).toLowerCase()}`,
      day: ISO_DAY[d.dow], kind: 'training', title: d.name, by: 'ai', type: d.intensity === 'low' ? 'strength' : 'strength',
      blocks: d.items.map((x) => ({ name: x.name, dose: x.dose, note: [x.note, x.added && `Added: ${x.added}`, x.swappedFrom && `In place of ${x.swappedFrom}`].filter(Boolean).join(' · ') })),
    })),
  }));
}

export function engineMetaOf(p: EnginePlan, coach: { cleared?: string[]; emphasis?: Emphasis[] } = {}): EngineMeta {
  return {
    ...coach,
    source: 'training-intelligence', release: p.release, programId: p.programId, program: p.programName, goal: p.programGoal, population: p.population,
    restrictions: p.restrictions, gates: p.gates, held: p.held, assessments: p.assessments, phases: p.phases, notes: p.notes,
  };
}
