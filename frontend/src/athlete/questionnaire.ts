// The PROVEN questionnaire: every athlete fills it in (youth with a parent). It exposes what the
// athlete wants and needs, sets the athlete type (student athlete or adult, adult level 1–3), and
// builds the video check: the PROVEN tests (battery ids) to film, by the athlete in a session or by
// the coach. Clips filed under those tests fill the assessment as they come in.
// Health screening is the official PAR-Q+ (PAR-Q+ Collaboration), completed on its own form: it
// must be used whole and unchanged, so PROVEN records the result, not a copy of the questions.
import { sb } from '../proven/cloud';
import type { AthleteRow } from './api';

export const PARQ_URL = 'https://eparmedx.com/';

export type AthleteType = 'student' | 'adult';
export type AdultLevel = 1 | 2 | 3 | 4 | 5;
export type NowKey = 'new' | 'comeback' | 'returning' | 'trained' | 'advanced';
/** Adult levels, easiest first. Every level trains upper and lower body with plyometrics; the dose grows with the level. */
export const ADULT_LEVELS: Record<AdultLevel, { name: string; who: string; now: NowKey }> = {
  1: { name: 'Beginner', who: 'New to structured training', now: 'new' },
  2: { name: 'Comeback', who: 'Back from injury or time off', now: 'comeback' },
  3: { name: 'Returning athlete', who: 'Played or trained before, out of shape now', now: 'returning' },
  4: { name: 'Training now', who: 'Lifting regularly for 6 months or more', now: 'trained' },
  5: { name: 'Advanced', who: 'Years of training, athletic', now: 'advanced' },
};
export const LEVEL_OF_NOW: Record<NowKey, AdultLevel> = { new: 1, comeback: 2, returning: 3, trained: 4, advanced: 5 };
export const levelText = (type: AthleteType, lvl: AdultLevel | null) => (type === 'adult' && lvl ? `Adult · Level ${lvl} · ${ADULT_LEVELS[lvl].name}` : type === 'adult' ? 'Adult' : 'Student athlete');
/** The athlete type and adult level from the athlete's level field (read by the level's name, so records saved under the old 3-level list keep their meaning). */
export function typeOf(level: string | null | undefined): { type: AthleteType | null; level: AdultLevel | null } {
  const s = (level ?? '').toLowerCase();
  if (s.startsWith('adult')) {
    const byName: AdultLevel | null = /comeback/.test(s) ? 2 : /out of shape|returning/.test(s) ? 3 : /training now/.test(s) ? 4 : /advanced/.test(s) ? 5 : /beginner/.test(s) ? 1 : null;
    const m = s.match(/level\s*([1-5])/);
    return { type: 'adult', level: byName ?? (m ? (Number(m[1]) as AdultLevel) : null) };
  }
  if (s.startsWith('student')) return { type: 'student', level: null };
  return { type: null, level: null };
}

export type GoalId =
  | 'look_good' | 'glutes' | 'fat_loss' | 'strength' | 'athletic' | 'comeback'
  | 'speed' | 'jump' | 'cod' | 'sport_strength';
export const GOALS: Record<GoalId, { label: string; sub: string; for: AthleteType }> = {
  look_good: { label: 'Look good and tone up', sub: 'Leaner, firmer, more shape', for: 'adult' },
  glutes: { label: 'Rounder, lifted glutes', sub: 'Fuller and more defined, not bulky', for: 'adult' },
  fat_loss: { label: 'Lose body fat', sub: 'Drop weight, keep the muscle', for: 'adult' },
  strength: { label: 'Get stronger', sub: 'Lift more, feel solid', for: 'adult' },
  athletic: { label: 'Move like an athlete', sub: 'Sprint, jump and cut again', for: 'adult' },
  comeback: { label: 'Back in shape after an injury', sub: 'Move well first, then build', for: 'adult' },
  speed: { label: 'Get faster', sub: 'Starts and top speed', for: 'student' },
  jump: { label: 'Jump higher', sub: 'Explosive off the ground', for: 'student' },
  cod: { label: 'Quicker cuts and stops', sub: 'Change direction, stop fast', for: 'student' },
  sport_strength: { label: 'Stronger for my sport', sub: 'Strength that makes you faster', for: 'student' },
};
export const goalsFor = (t: AthleteType) => (Object.keys(GOALS) as GoalId[]).filter((g) => GOALS[g].for === t);

export type Focus = 'glutes' | 'legs' | 'core' | 'arms' | 'full';
export const FOCUS: Record<Focus, string> = { glutes: 'Glutes', legs: 'Legs', core: 'Waist and core', arms: 'Arms', full: 'Full body' };
export const PLACES = { gym: 'Gym', home: 'Home', track: 'Track', field: 'Field' } as const;
export type Place = keyof typeof PLACES;
export const BODY_AREAS = ['Neck / shoulder', 'Back', 'Hip', 'Hamstring', 'Knee', 'Calf / Achilles', 'Ankle / foot', 'Other'] as const;

export interface Answers {
  type: AthleteType;
  sport: string;
  goals: GoalId[];
  focus: Focus[];
  places: Place[]; days_per_week: '1' | '2' | '3' | '4' | '5+' | ''; how: 'app' | 'private' | 'mix' | '';
  height_in: string; weight_lb: string; date_of_birth: string; sex: 'male' | 'female' | '';
  now: NowKey | '';
  pain: 'no' | 'yes' | ''; pain_areas: string[];
  parq: 'all_no' | 'yes' | 'not_yet' | '';
}
export const EMPTY: Answers = {
  type: 'student', sport: '', goals: [], focus: [], places: [], days_per_week: '', how: '',
  height_in: '', weight_lb: '', date_of_birth: '', sex: '', now: '', pain: '', pain_areas: [], parq: '',
};

export const ageOn = (dob: string, on = new Date()) => {
  if (!dob) return null;
  const d = new Date(`${dob}T12:00:00`); if (Number.isNaN(+d)) return null;
  let a = on.getFullYear() - d.getFullYear();
  if (on.getMonth() < d.getMonth() || (on.getMonth() === d.getMonth() && on.getDate() < d.getDate())) a -= 1;
  return a;
};
/** Height in inches (36–96), or null. */
export const heightInches = (a: Pick<Answers, 'height_in'>) => { const h = Number(a.height_in); return h >= 36 && h <= 96 ? h : null; };

/** What the answers expose. */
export interface Needs {
  type: AthleteType; level: AdultLevel | null;
  goals: string[]; focus: string[];
  qualities: string[];   // what the training is aimed at
  flags: string[];       // things the coach must see first
  check: string[];       // PROVEN test ids to film (battery ids)
  selfFilm: string[];    // the part of `check` the athlete can film on their own
  photos: boolean;       // before / after photos track this goal
}

const QUALITY: Record<GoalId, string[]> = {
  look_good: ['Body composition', 'Muscle tone (strength training)'], glutes: ['Glute size and shape (hip extension, hip thrusts, hinges, lunges)'],
  fat_loss: ['Body composition', 'Conditioning'], strength: ['Strength'], athletic: ['Acceleration', 'Power', 'Change of direction'],
  comeback: ['Mobility', 'Pain-free movement', 'Rebuilding strength'],
  speed: ['Acceleration', 'Top speed'], jump: ['Reactive strength', 'Vertical power'], cod: ['Change of direction', 'Deceleration'], sport_strength: ['Strength for speed'],
};
const TESTS: Record<GoalId, string[]> = {
  look_good: [], glutes: [], fat_loss: [], strength: ['broad'], athletic: ['start10', 'broad'], comeback: [],
  speed: ['start10', 'fly20'], jump: ['cmj', 'hops'], cod: ['agility5105', 'accelDecel'], sport_strength: ['broad', 'cmj'],
};
const LOOKS = new Set<GoalId>(['look_good', 'glutes', 'fat_loss']);
const MAX_EFFORT = new Set(['start10', 'fly20', 'agility5105', 'accelDecel', 'drop12', 'hops']);

/** Where they are now sets the adult level; without that answer, the goals decide. Pain alone never sets the level: it turns on a safety gate. */
export function suggestLevel(a: Answers): AdultLevel {
  if (a.now) return LEVEL_OF_NOW[a.now];
  if (a.goals.includes('comeback')) return 2;
  if (a.goals.includes('athletic') || ['3', '4', '5+'].includes(a.days_per_week)) return 3;
  return 1;
}

export function needsOf(a: Answers, level?: AdultLevel | null): Needs {
  const lvl = a.type === 'adult' ? level ?? suggestLevel(a) : null;
  const flags: string[] = [];
  if (a.parq === 'yes') flags.push('PAR-Q+: answered YES. The PAR-Q+ asks for its follow-up pages or a doctor / qualified exercise professional before more activity.');
  if (a.parq !== 'yes' && a.parq !== 'all_no') flags.push('PAR-Q+ not done yet.');
  if (a.pain === 'yes') flags.push(`Pain or injury now${a.pain_areas.length ? `: ${a.pain_areas.join(', ')}` : ''}.`);
  const age = ageOn(a.date_of_birth);
  if (age != null && age < 18) flags.push('Under 18: a parent / guardian answers the PAR-Q+.');
  const check = ['body', ...new Set(a.goals.flatMap((g) => TESTS[g]))];
  const careful = a.parq !== 'all_no' || a.pain === 'yes' || lvl === 2;
  return {
    type: a.type, level: lvl, goals: a.goals.map((g) => GOALS[g].label), focus: a.focus.map((f) => FOCUS[f]),
    qualities: [...new Set(a.goals.flatMap((g) => QUALITY[g]))], flags, check,
    selfFilm: check.filter((t) => !(careful && MAX_EFFORT.has(t))),
    photos: a.type === 'adult' && (a.goals.some((g) => LOOKS.has(g)) || a.focus.length > 0),
  };
}

// ── saving ─────────────────────────────────────────────────────────────────
export interface SavedQuestionnaire { id: string; created_at: string; answers: Answers; needs: Needs; by: string | null }

export async function loadQuestionnaire(athleteId: string): Promise<SavedQuestionnaire | null> {
  if (!sb) return null;
  const { data } = await sb.from('proven_journey_events').select('id, created_at, data, author_profile_id').eq('athlete_id', athleteId).eq('kind', 'note').eq('data->>type', 'questionnaire').order('created_at', { ascending: false }).limit(1);
  const r = data?.[0];
  if (!r?.data) return null;
  const d = r.data as { answers: Answers; needs: Needs };
  const old = d.answers as Answers & { goal?: GoalId | '' };
  const answers = { ...EMPTY, ...old, goals: old.goals ?? (old.goal ? [old.goal] : []) };
  // the level is re-read from "where are you now" (the list grew from 3 to 5 levels)
  return { id: r.id, created_at: r.created_at, answers, needs: needsOf(answers, answers.now ? LEVEL_OF_NOW[answers.now] : null), by: r.author_profile_id };
}

/** Saves the answers, fills the athlete record from them, and (for coaches) the height and weight. */
export async function saveQuestionnaire(athlete: AthleteRow, authorProfileId: string, isCoach: boolean, a: Answers, level: AdultLevel | null): Promise<Needs> {
  const needs = needsOf(a, level);
  if (!sb) return needs;
  const { error } = await sb.from('proven_journey_events').insert({
    athlete_id: athlete.id, kind: 'note', author_profile_id: authorProfileId,
    summary: ['Questionnaire', levelText(a.type, needs.level), ...needs.goals].join(' · '),
    data: { type: 'questionnaire', answers: a, needs },
  });
  if (error) throw new Error(error.message);
  const patch: Record<string, unknown> = {
    level: levelText(a.type, needs.level), goals: [...needs.goals, ...needs.focus.map((f) => `Focus: ${f}`)],
    equipment_access: a.places.map((p) => PLACES[p]), training_location: a.how || null,
    injury_history: a.pain === 'yes' ? `Pain now: ${a.pain_areas.join(', ') || 'yes'}` : null,
  };
  if (a.date_of_birth) patch.date_of_birth = a.date_of_birth;
  if (a.sex) patch.sex = a.sex;
  if (a.type === 'student' && a.sport.trim()) patch.sport = a.sport.trim();
  const up = await sb.from('athletes').update(patch).eq('id', athlete.id);
  if (up.error) throw new Error(`Saved the answers, but not the profile: ${up.error.message}`);
  if (isCoach) await syncBody(athlete.id, a);
  return needs;
}

/** Height and weight go to the body record (coaches write it; athletes' answers are applied when the coach opens them). */
export async function syncBody(athleteId: string, a: Answers) {
  if (!sb) return;
  const h = heightInches(a), w = Number(a.weight_lb);
  const row: Record<string, unknown> = { athlete_id: athleteId };
  if (h) row.height_in = h;
  if (w > 0) row.body_weight_lb = w;
  if (Object.keys(row).length === 1) return;
  await sb.from('proven_athlete_body').upsert(row, { onConflict: 'athlete_id' });
}

/** How many clips this athlete has under each PROVEN test. */
export async function clipCounts(athleteId: string, tests: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = Object.fromEntries(tests.map((t) => [t, 0]));
  if (!sb || !tests.length) return out;
  const { data } = await sb.from('videos').select('drill').eq('athlete_id', athleteId).in('drill', tests);
  for (const r of (data ?? []) as { drill: string }[]) out[r.drill] = (out[r.drill] ?? 0) + 1;
  return out;
}

/** The answers as the Training Intelligence engine's input. */
export function engineInputOf(a: Answers, level: AdultLevel | null): import('../proven/trainingdb/engine').EngineInput {
  const days = a.days_per_week === '5+' ? 5 : a.days_per_week ? Number(a.days_per_week) : null;
  return {
    type: a.type, level: a.type === 'adult' ? level ?? suggestLevel(a) : null, age: ageOn(a.date_of_birth),
    goals: a.goals, focus: a.focus, places: a.places, days, how: a.how,
    pain: a.pain === 'yes', painAreas: a.pain_areas.filter((p) => p !== 'Other'), parq: a.parq, sport: a.sport, position: '',
  };
}
