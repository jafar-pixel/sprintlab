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
export type AdultLevel = 1 | 2 | 3;
export const ADULT_LEVELS: Record<AdultLevel, { name: string; who: string }> = {
  1: { name: 'Beginner', who: 'New to sports-type training' },
  2: { name: 'Athlete (out of shape)', who: 'Played or trained before, getting back in shape' },
  3: { name: 'Mobility · on the comeback', who: 'Coming back from injury, surgery or time off; moving well comes first' },
};
export const levelText = (type: AthleteType, lvl: AdultLevel | null) => (type === 'adult' && lvl ? `Adult · Level ${lvl} · ${ADULT_LEVELS[lvl].name}` : type === 'adult' ? 'Adult' : 'Student athlete');
/** The athlete type and adult level from the athlete's level field. */
export function typeOf(level: string | null | undefined): { type: AthleteType | null; level: AdultLevel | null } {
  const s = (level ?? '').toLowerCase();
  if (s.startsWith('adult')) { const m = s.match(/level\s*([123])/); return { type: 'adult', level: m ? (Number(m[1]) as AdultLevel) : null }; }
  if (s.startsWith('student')) return { type: 'student', level: null };
  return { type: null, level: null };
}

export type GoalId =
  | 'accel' | 'top_speed' | 'jump_up' | 'jump_out' | 'cod' | 'sport_strength' | 'stay_healthy' | 'return_injury'
  | 'fat_loss' | 'glutes' | 'strength' | 'athletic' | 'power' | 'mobility' | 'pain_free' | 'back_to_sport';
export const GOALS: Record<GoalId, { label: string; for: AthleteType[] }> = {
  accel: { label: 'Faster off the start (acceleration)', for: ['student', 'adult'] },
  top_speed: { label: 'Higher top speed', for: ['student'] },
  jump_up: { label: 'Jump higher', for: ['student', 'adult'] },
  jump_out: { label: 'Jump farther', for: ['student'] },
  cod: { label: 'Cut, change direction and stop faster', for: ['student', 'adult'] },
  sport_strength: { label: 'Stronger for my sport', for: ['student'] },
  stay_healthy: { label: 'Stay healthy, fewer injuries', for: ['student'] },
  return_injury: { label: 'Come back from an injury', for: ['student', 'adult'] },
  fat_loss: { label: 'Lose weight / body fat', for: ['adult'] },
  glutes: { label: 'Build my glutes (glute-focused)', for: ['adult'] },
  strength: { label: 'Get stronger', for: ['adult'] },
  athletic: { label: 'Move and train like an athlete', for: ['adult'] },
  power: { label: 'More explosive power', for: ['adult'] },
  mobility: { label: 'Move better (mobility)', for: ['adult', 'student'] },
  pain_free: { label: 'Move without pain', for: ['adult'] },
  back_to_sport: { label: 'Get back to playing a sport', for: ['adult'] },
};
export const goalsFor = (t: AthleteType) => (Object.keys(GOALS) as GoalId[]).filter((g) => GOALS[g].for.includes(t));

export const BODY_AREAS = ['Neck', 'Shoulder', 'Elbow / wrist', 'Upper back', 'Lower back', 'Hip / groin', 'Hamstring', 'Quad', 'Knee', 'Shin', 'Calf / Achilles', 'Ankle / foot'] as const;
export const EQUIPMENT = ['Nothing', 'Bands', 'Dumbbells / kettlebells', 'Full gym', 'Track', 'Field', 'Boxes / steps', 'Sled'] as const;
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export interface Answers {
  type: AthleteType;
  first_name: string; last_name: string; date_of_birth: string; sex: 'male' | 'female' | '';
  height_ft: string; height_in: string; weight_lb: string;
  sport: string; position: string; school: string; guardian_name: string; guardian_contact: string;
  sport_history: 'never' | 'youth' | 'high_school' | 'college' | 'pro' | '';
  goals: GoalId[]; main_goal: GoalId | ''; own_words: string; target: string;
  parq: 'all_no' | 'yes' | 'not_yet' | ''; parq_notes: string;
  pain_areas: string[]; injured_12mo: 'yes' | 'no' | ''; injury_notes: string; surgery: string; in_rehab: 'yes' | 'no' | '';
  days_per_week: '0' | '1-2' | '3-4' | '5+' | ''; last_hard: 'now' | 'lt6' | '6to12' | 'gt12' | ''; strength_exp: 'none' | 'some' | 'regular' | '';
  equipment: string[]; days: string[]; how: 'app' | 'private' | 'group' | 'mix' | ''; minutes: '30' | '45' | '60' | '90' | '';
}
export const EMPTY: Answers = {
  type: 'student', first_name: '', last_name: '', date_of_birth: '', sex: '', height_ft: '', height_in: '', weight_lb: '',
  sport: '', position: '', school: '', guardian_name: '', guardian_contact: '', sport_history: '',
  goals: [], main_goal: '', own_words: '', target: '', parq: '', parq_notes: '',
  pain_areas: [], injured_12mo: '', injury_notes: '', surgery: '', in_rehab: '',
  days_per_week: '', last_hard: '', strength_exp: '', equipment: [], days: [], how: '', minutes: '',
};

export const ageOn = (dob: string, on = new Date()) => {
  if (!dob) return null;
  const d = new Date(`${dob}T12:00:00`); if (Number.isNaN(+d)) return null;
  let a = on.getFullYear() - d.getFullYear();
  if (on.getMonth() < d.getMonth() || (on.getMonth() === d.getMonth() && on.getDate() < d.getDate())) a -= 1;
  return a;
};
export const heightInches = (a: Pick<Answers, 'height_ft' | 'height_in'>) => {
  const ft = Number(a.height_ft), inch = Number(a.height_in || 0);
  if (!(ft > 0) || inch < 0 || inch >= 12) return null;
  return ft * 12 + inch;
};

/** What the answers expose. */
export interface Needs {
  type: AthleteType; level: AdultLevel | null;
  goals: string[]; main: string | null;
  qualities: string[];   // what the training is aimed at
  flags: string[];       // things the coach must see first
  check: string[];       // PROVEN test ids to film (battery ids)
  selfFilm: string[];    // the part of `check` the athlete can film on their own
}

const QUALITY: Partial<Record<GoalId, string>> = {
  accel: 'Acceleration', top_speed: 'Top speed', jump_up: 'Reactive strength · vertical power', jump_out: 'Horizontal power',
  cod: 'Change of direction · deceleration', sport_strength: 'Strength for speed', return_injury: 'Return to sport',
  fat_loss: 'Conditioning · body composition', glutes: 'Glute strength and size (hip extension)', strength: 'Strength', athletic: 'Athletic movement',
  power: 'Power', mobility: 'Mobility', pain_free: 'Pain-free movement', back_to_sport: 'Return to sport', stay_healthy: 'Robustness',
};
const TESTS: Partial<Record<GoalId, string[]>> = {
  accel: ['start10'], top_speed: ['fly20'], jump_up: ['cmj', 'hops'], jump_out: ['broad'], cod: ['agility5105', 'accelDecel'],
  sport_strength: ['broad', 'cmj'], athletic: ['start10', 'broad'], power: ['cmj', 'broad'], glutes: ['broad'], back_to_sport: ['start10', 'agility5105'],
};
const MAX_EFFORT = new Set(['start10', 'fly20', 'agility5105', 'accelDecel', 'drop12', 'hops']);

export function suggestLevel(a: Answers): AdultLevel {
  const comeback = a.in_rehab === 'yes' || a.injured_12mo === 'yes' || !!a.surgery.trim() || a.goals.includes('return_injury') || a.goals.includes('pain_free') || a.pain_areas.length > 0;
  if (comeback) return 3;
  const played = a.sport_history !== '' && a.sport_history !== 'never';
  if (played || a.strength_exp === 'regular') return 2;
  return 1;
}

export function needsOf(a: Answers, level?: AdultLevel | null): Needs {
  const lvl = a.type === 'adult' ? level ?? suggestLevel(a) : null;
  const flags: string[] = [];
  if (a.parq === 'yes') flags.push(`PAR-Q+: answered YES${a.parq_notes.trim() ? ` (${a.parq_notes.trim()})` : ''}. The PAR-Q+ asks for its follow-up pages or a doctor / qualified exercise professional before more activity.`);
  if (a.parq === 'not_yet' || a.parq === '') flags.push('PAR-Q+ not done yet.');
  if (a.in_rehab === 'yes') flags.push('In rehab or physical therapy now.');
  if (a.injured_12mo === 'yes') flags.push(`Injured in the last 12 months${a.injury_notes.trim() ? `: ${a.injury_notes.trim()}` : ''}.`);
  if (a.surgery.trim()) flags.push(`Surgery: ${a.surgery.trim()}.`);
  if (a.pain_areas.length) flags.push(`Pain now: ${a.pain_areas.join(', ')}.`);
  const age = ageOn(a.date_of_birth);
  if (age != null && age < 18 && !a.guardian_contact.trim()) flags.push('Under 18: parent / guardian contact missing.');

  const goals = a.goals.map((g) => GOALS[g].label);
  const qualities = [...new Set(a.goals.map((g) => QUALITY[g]).filter((x): x is string => !!x))];
  const check = ['body', ...new Set(a.goals.flatMap((g) => TESTS[g] ?? []))];
  // Body Check always. Max-effort sprints, cuts and drop jumps are filmed with the coach when there is
  // a health or injury flag or the adult is Level 3; the athlete films the rest on their own.
  const careful = a.parq !== 'all_no' || a.in_rehab === 'yes' || a.injured_12mo === 'yes' || a.pain_areas.length > 0 || lvl === 3;
  const selfFilm = check.filter((t) => !(careful && MAX_EFFORT.has(t)));
  return { type: a.type, level: lvl, goals, main: a.main_goal ? GOALS[a.main_goal].label : null, qualities, flags, check, selfFilm };
}

// ── saving ─────────────────────────────────────────────────────────────────
export interface SavedQuestionnaire { id: string; created_at: string; answers: Answers; needs: Needs; by: string | null }

export async function loadQuestionnaire(athleteId: string): Promise<SavedQuestionnaire | null> {
  if (!sb) return null;
  const { data } = await sb.from('proven_journey_events').select('id, created_at, data, author_profile_id').eq('athlete_id', athleteId).eq('kind', 'questionnaire').order('created_at', { ascending: false }).limit(1);
  const r = data?.[0];
  if (!r?.data) return null;
  const d = r.data as { answers: Answers; needs: Needs };
  return { id: r.id, created_at: r.created_at, answers: { ...EMPTY, ...d.answers }, needs: d.needs, by: r.author_profile_id };
}

/** Saves the answers, fills the athlete record from them, and (for coaches) the height and weight. */
export async function saveQuestionnaire(athlete: AthleteRow, authorProfileId: string, isCoach: boolean, a: Answers, level: AdultLevel | null): Promise<Needs> {
  const needs = needsOf(a, level);
  if (!sb) return needs;
  const { error } = await sb.from('proven_journey_events').insert({
    athlete_id: athlete.id, kind: 'questionnaire', author_profile_id: authorProfileId,
    summary: [levelText(a.type, needs.level), needs.main ?? needs.goals[0]].filter(Boolean).join(' · '),
    data: { answers: a, needs },
  });
  if (error) throw new Error(error.message);
  const t = (s: string) => s.trim() || null;
  const injuries = [a.injury_notes, a.surgery && `Surgery: ${a.surgery}`, a.pain_areas.length && `Pain: ${a.pain_areas.join(', ')}`].filter(Boolean).join(' · ');
  const patch: Record<string, unknown> = {
    level: levelText(a.type, needs.level), goals: needs.goals, available_days: a.days, equipment_access: a.equipment,
    training_location: a.how || null, injury_history: injuries || null,
  };
  if (a.first_name.trim()) patch.first_name = a.first_name.trim();
  if (a.last_name.trim()) patch.last_name = a.last_name.trim();
  if (a.date_of_birth) patch.date_of_birth = a.date_of_birth;
  if (a.sex) patch.sex = a.sex;
  if (a.type === 'student') Object.assign(patch, { sport: t(a.sport), position: t(a.position), school: t(a.school), guardian_name: t(a.guardian_name), guardian_contact: t(a.guardian_contact) });
  else if (a.sport.trim()) patch.sport = a.sport.trim();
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
