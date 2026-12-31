// The PROVEN questionnaire (form) and what it exposes (card with the video check).
import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Circle, ExternalLink, X } from 'lucide-react';
import { BATTERY } from '../proven/battery';
import type { AthleteRow, Me } from './api';
import { getHeightIn } from './admin';
import {
  ADULT_LEVELS, BODY_AREAS, DAYS, EMPTY, EQUIPMENT, GOALS, PARQ_URL, ageOn, clipCounts, goalsFor, levelText, loadQuestionnaire,
  needsOf, saveQuestionnaire, suggestLevel, syncBody, typeOf,
} from './questionnaire';
import type { AdultLevel, Answers, AthleteType, GoalId, SavedQuestionnaire } from './questionnaire';

const testName = (id: string) => BATTERY.find((t) => t.id === id)?.name ?? id;
const IN = 'h-11 w-full rounded-md bg-[#0A1322] border border-[#26354B] px-3 text-[15px] text-white placeholder:text-[#6F84AD]';
const LBL = 'block text-[12px] font-semibold text-[#C8D6EA] mb-1';
const H = 'text-[11px] font-bold tracking-[.08em] uppercase text-[#9CB0CD]';

function Pick<T extends string>({ value, options, onChange }: { value: T | ''; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)} aria-pressed={value === v}
          className={`min-h-10 px-3 rounded-md border text-[13.5px] font-semibold text-left ${value === v ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#E3EAF6] hover:bg-[#182A43]'}`}>{l}</button>
      ))}
    </div>
  );
}
function Multi({ value, options, onChange }: { value: string[]; options: [string, string][]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, l]) => {
        const on = value.includes(v);
        return (
          <button key={v} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== v) : [...value, v])}
            className={`min-h-10 px-3 rounded-md border text-[13.5px] font-semibold flex items-center gap-1.5 text-left ${on ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#E3EAF6] hover:bg-[#182A43]'}`}>
            {on && <Check className="w-4 h-4 shrink-0" />}{l}
          </button>
        );
      })}
    </div>
  );
}
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="block"><span className={LBL}>{label}</span>{children}</label>;
const Q = ({ label, children }: { label: string; children: React.ReactNode }) => <div><div className={LBL}>{label}</div>{children}</div>;

const STEPS = ['About you', 'Goals', 'Health', 'Training', 'Schedule'] as const;

export function QuestionnaireForm({ me, athlete, onClose, onSaved }: { me: Me; athlete: AthleteRow; onClose: () => void; onSaved: (q: SavedQuestionnaire) => void }) {
  const isCoach = me.role !== 'athlete';
  const [a, setA] = useState<Answers | null>(null);
  const [level, setLevel] = useState<AdultLevel | null>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    void Promise.all([loadQuestionnaire(athlete.id), getHeightIn(athlete.id)]).then(([prev, hIn]) => {
      if (!on) return;
      const t = typeOf(athlete.level);
      const base: Answers = prev?.answers ?? {
        ...EMPTY, type: t.type ?? 'student', first_name: athlete.first_name, last_name: athlete.last_name, date_of_birth: athlete.date_of_birth ?? '',
        sport: athlete.sport ?? '', position: athlete.position ?? '', school: athlete.school ?? '', guardian_name: athlete.guardian_name ?? '', guardian_contact: athlete.guardian_contact ?? '',
      };
      if (!base.height_ft && hIn) { base.height_ft = String(Math.floor(hIn / 12)); base.height_in = String(Math.round(hIn % 12)); }
      setA(base); setLevel(prev?.needs.level ?? t.level);
    });
    return () => { on = false; };
  }, [athlete]);
  if (!a) return <Shell onClose={onClose} title="Questionnaire"><div className="text-[13px] text-[#9CB0CD]">Loading…</div></Shell>;
  const set = (p: Partial<Answers>) => setA({ ...a, ...p });
  const age = ageOn(a.date_of_birth);
  const minor = age != null && age < 18;
  const lvl = a.type === 'adult' ? level ?? suggestLevel(a) : null;

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const needs = await saveQuestionnaire(athlete, me.profileId, isCoach, a, lvl);
      onSaved({ id: '', created_at: new Date().toISOString(), answers: a, needs, by: me.profileId });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const page = [
    <div key="0" className="flex flex-col gap-4">
      <Q label="I am">
        <Pick<AthleteType> value={a.type} onChange={(type) => set({ type, goals: a.goals.filter((g) => GOALS[g].for.includes(type)), main_goal: a.main_goal && GOALS[a.main_goal].for.includes(type) ? a.main_goal : '' })}
          options={[['student', 'A student athlete'], ['adult', 'An adult']]} />
      </Q>
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name"><input className={IN} value={a.first_name} onChange={(e) => set({ first_name: e.target.value })} /></Field>
        <Field label="Last name"><input className={IN} value={a.last_name} onChange={(e) => set({ last_name: e.target.value })} /></Field>
        <Field label="Date of birth"><input type="date" className={IN} value={a.date_of_birth} onChange={(e) => set({ date_of_birth: e.target.value })} /></Field>
        <Q label="Sex"><Pick value={a.sex} onChange={(sex) => set({ sex })} options={[['female', 'Female'], ['male', 'Male']]} /></Q>
      </div>
      <Q label="Height">
        <div className="flex items-center gap-2">
          <input inputMode="numeric" aria-label="Feet" className={`${IN} w-20`} value={a.height_ft} onChange={(e) => set({ height_ft: e.target.value.replace(/\D/g, '') })} placeholder="5" /><span className="text-[#9CB0CD]">ft</span>
          <input inputMode="numeric" aria-label="Inches" className={`${IN} w-20`} value={a.height_in} onChange={(e) => set({ height_in: e.target.value.replace(/\D/g, '') })} placeholder="10" /><span className="text-[#9CB0CD]">in</span>
        </div>
        <div className="text-[11px] text-[#9CB0CD] mt-1">Sizes you in every clip, so PROVEN can measure speed and distance.</div>
      </Q>
      <Field label="Body weight (lb, optional)"><input inputMode="decimal" className={`${IN} w-32`} value={a.weight_lb} onChange={(e) => set({ weight_lb: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
      {a.type === 'student' ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Sport"><input className={IN} value={a.sport} onChange={(e) => set({ sport: e.target.value })} placeholder="Soccer" /></Field>
          <Field label="Position / event"><input className={IN} value={a.position} onChange={(e) => set({ position: e.target.value })} placeholder="Winger" /></Field>
          <Field label="School / club"><input className={IN} value={a.school} onChange={(e) => set({ school: e.target.value })} /></Field>
        </div>
      ) : (
        <>
          <Q label="Sports you've played">
            <Pick value={a.sport_history} onChange={(sport_history) => set({ sport_history })} options={[['never', 'None'], ['youth', 'Youth'], ['high_school', 'High school'], ['college', 'College'], ['pro', 'Pro / semi-pro']]} />
          </Q>
          <Field label="Which sport (optional)"><input className={IN} value={a.sport} onChange={(e) => set({ sport: e.target.value })} placeholder="Basketball" /></Field>
        </>
      )}
      {minor && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Parent / guardian"><input className={IN} value={a.guardian_name} onChange={(e) => set({ guardian_name: e.target.value })} /></Field>
          <Field label="Parent phone / email"><input className={IN} value={a.guardian_contact} onChange={(e) => set({ guardian_contact: e.target.value })} /></Field>
        </div>
      )}
    </div>,
    <div key="1" className="flex flex-col gap-4">
      <Q label="What do you want? Pick all that fit">
        <Multi value={a.goals} onChange={(g) => set({ goals: g as GoalId[], main_goal: g.includes(a.main_goal) ? a.main_goal : '' })} options={goalsFor(a.type).map((g) => [g, GOALS[g].label])} />
      </Q>
      {a.goals.length > 1 && <Q label="Which one matters most?"><Pick<GoalId> value={a.main_goal} onChange={(main_goal) => set({ main_goal })} options={a.goals.map((g) => [g, GOALS[g].label])} /></Q>}
      <Field label="In your own words"><textarea rows={3} className={`${IN} h-auto py-2`} value={a.own_words} onChange={(e) => set({ own_words: e.target.value })}
        placeholder={a.type === 'adult' ? 'e.g. lose 20 lb and build my glutes, train like an athlete' : 'e.g. get faster for soccer, beat defenders to the ball'} /></Field>
      <Field label="A date or event you're training for (optional)"><input className={IN} value={a.target} onChange={(e) => set({ target: e.target.value })} placeholder="Spring season, a combine, a wedding…" /></Field>
    </div>,
    <div key="2" className="flex flex-col gap-4">
      <div className="rounded-md border border-[#26354B] bg-[#0A1322] p-3 text-[13px] text-[#E3EAF6] leading-relaxed">
        Fill in the <b>PAR-Q+</b>, the standard health check before exercise, on its official site. {minor ? 'A parent or guardian answers it with you.' : ''}
        <a href={PARQ_URL} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-1.5 font-bold text-[#37C9FF]"><ExternalLink className="w-4 h-4" />Open the PAR-Q+</a>
      </div>
      <Q label="My PAR-Q+ answers">
        <Pick value={a.parq} onChange={(parq) => set({ parq })} options={[['all_no', 'All NO'], ['yes', 'At least one YES'], ['not_yet', 'Not done yet']]} />
      </Q>
      {a.parq === 'yes' && <Field label="Which ones, and what for"><input className={IN} value={a.parq_notes} onChange={(e) => set({ parq_notes: e.target.value })} /></Field>}
      <Q label="Pain right now (tap any)"><Multi value={a.pain_areas} onChange={(pain_areas) => set({ pain_areas })} options={BODY_AREAS.map((b) => [b, b])} /></Q>
      <Q label="Injured in the last 12 months?"><Pick value={a.injured_12mo} onChange={(injured_12mo) => set({ injured_12mo })} options={[['no', 'No'], ['yes', 'Yes']]} /></Q>
      {a.injured_12mo === 'yes' && <Field label="What happened"><input className={IN} value={a.injury_notes} onChange={(e) => set({ injury_notes: e.target.value })} placeholder="Hamstring strain, March" /></Field>}
      <Field label="Surgeries (optional)"><input className={IN} value={a.surgery} onChange={(e) => set({ surgery: e.target.value })} placeholder="ACL, 2024" /></Field>
      <Q label="In rehab or physical therapy now?"><Pick value={a.in_rehab} onChange={(in_rehab) => set({ in_rehab })} options={[['no', 'No'], ['yes', 'Yes']]} /></Q>
    </div>,
    <div key="3" className="flex flex-col gap-4">
      <Q label="Days a week you trained, last 3 months"><Pick value={a.days_per_week} onChange={(days_per_week) => set({ days_per_week })} options={[['0', 'None'], ['1-2', '1–2'], ['3-4', '3–4'], ['5+', '5+']]} /></Q>
      <Q label="Last time you trained hard"><Pick value={a.last_hard} onChange={(last_hard) => set({ last_hard })} options={[['now', 'This month'], ['lt6', 'Under 6 months'], ['6to12', '6–12 months'], ['gt12', 'Over a year']]} /></Q>
      <Q label="Strength training"><Pick value={a.strength_exp} onChange={(strength_exp) => set({ strength_exp })} options={[['none', 'Never'], ['some', 'Some'], ['regular', 'Regularly']]} /></Q>
      <Q label="What you can train with"><Multi value={a.equipment} onChange={(equipment) => set({ equipment })} options={EQUIPMENT.map((x) => [x, x])} /></Q>
    </div>,
    <div key="4" className="flex flex-col gap-4">
      <Q label="Days you can train"><Multi value={a.days} onChange={(days) => set({ days })} options={DAYS.map((d) => [d, d])} /></Q>
      <Q label="How you'll train"><Pick value={a.how} onChange={(how) => set({ how })} options={[['app', 'On my own with the app'], ['private', 'Private training with Coach Jafar'], ['group', 'Group sessions'], ['mix', 'A mix']]} /></Q>
      <Q label="Time per session"><Pick value={a.minutes} onChange={(minutes) => set({ minutes })} options={[['30', '30 min'], ['45', '45 min'], ['60', '60 min'], ['90', '90 min']]} /></Q>
      {a.type === 'adult' && (
        <Q label="Level">
          <div className="flex flex-col gap-1.5">
            {([1, 2, 3] as AdultLevel[]).map((n) => (
              <button key={n} type="button" onClick={() => setLevel(n)} aria-pressed={lvl === n}
                className={`rounded-md border px-3 py-2 text-left ${lvl === n ? 'bg-[#35281E] border-[#805029]' : 'border-[#26354B] hover:bg-[#182A43]'}`}>
                <b className={`block text-[13.5px] ${lvl === n ? 'text-[#FFAB6B]' : 'text-white'}`}>Level {n} · {ADULT_LEVELS[n].name}{suggestLevel(a) === n ? ' · fits your answers' : ''}</b>
                <span className="block text-[12px] text-[#9CB0CD]">{ADULT_LEVELS[n].who}</span>
              </button>
            ))}
          </div>
        </Q>
      )}
    </div>,
  ];

  return (
    <Shell onClose={onClose} title="Questionnaire" sub={`${step + 1} of ${STEPS.length} · ${STEPS[step]}`}>
      <div className="flex gap-1 mb-4" aria-hidden>{STEPS.map((s, i) => <span key={s} className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-[#FF842B]' : 'bg-[#26354B]'}`} />)}</div>
      {page[step]}
      {err && <div className="mt-3 text-[13px] text-[#E3B85F]">{err}</div>}
      <div className="sticky bottom-0 mt-5 -mx-4 px-4 py-3 bg-[#111D30] border-t border-[#26354B] flex gap-2">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="h-11 px-4 rounded-md border border-[#26354B] text-[14px] font-semibold text-[#E3EAF6] flex items-center gap-1"><ChevronLeft className="w-4 h-4" />Back</button>}
        <span className="flex-1" />
        {step < STEPS.length - 1
          ? <button type="button" onClick={() => setStep(step + 1)} className="h-11 px-5 rounded-md bg-[#FF842B] text-[#10131A] text-[14px] font-bold flex items-center gap-1">Next<ChevronRight className="w-4 h-4" /></button>
          : <button type="button" disabled={busy} onClick={() => void save()} className="h-11 px-5 rounded-md bg-[#FF842B] text-[#10131A] text-[14px] font-bold disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>}
      </div>
    </Shell>
  );
}

function Shell({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex justify-center sm:items-start sm:pt-[4vh] overflow-y-auto">
      <div role="dialog" aria-label={title} className="w-full sm:max-w-[620px] min-h-full sm:min-h-0 sm:rounded-lg border border-[#4A6687] bg-[#111D30] text-[#E3EAF6]">
        <div className="sticky top-0 z-10 flex items-center gap-2 h-14 px-4 bg-[#111D30] border-b border-[#26354B]">
          <div className="flex-1 min-w-0"><div className="text-[16px] font-bold text-white">{title}</div>{sub && <div className="text-[12px] text-[#9CB0CD]">{sub}</div>}</div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 grid place-items-center rounded text-[#9CB0CD] hover:bg-[#182A43]"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

/** What the questionnaire exposed, and the video check with how much of it is filmed. */
export function QuestionnaireCard({ me, athlete, refreshKey = 0, onFilm, promptOnly = false }: { me: Me; athlete: AthleteRow; refreshKey?: number; onFilm?: (test: { key: string; name: string }) => void; promptOnly?: boolean }) {
  const isCoach = me.role !== 'athlete';
  const [q, setQ] = useState<SavedQuestionnaire | null | undefined>(undefined);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let on = true;
    void loadQuestionnaire(athlete.id).then(async (r) => {
      if (!on) return;
      setQ(r);
      if (r) {
        setCounts(await clipCounts(athlete.id, r.needs.check));
        if (isCoach && r.by !== me.profileId) void syncBody(athlete.id, r.answers).catch(() => undefined);
      }
    });
    return () => { on = false; };
  }, [athlete.id, refreshKey, tick, isCoach, me.profileId]);
  if (q === undefined) return null;
  const form = open && <QuestionnaireForm me={me} athlete={athlete} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); setTick((x) => x + 1); }} />;
  if (!q) {
    return (
      <div className="rounded-lg border border-[#805029] bg-[#35281E]/60 p-3 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[200px]"><div className="text-[14px] font-bold text-white">Questionnaire</div><div className="text-[12.5px] text-[#C8D6EA]">{isCoach ? 'Not filled in yet. Fill it in with the athlete, or they can do it in their app.' : 'Tell Coach Jafar what you want. It builds your first video check.'}</div></div>
        <button type="button" onClick={() => setOpen(true)} className="h-10 px-4 rounded-md bg-[#FF842B] text-[#10131A] text-[13px] font-bold">Fill it in</button>
        {form}
      </div>
    );
  }
  if (promptOnly) return null;
  const n = q.needs;
  const need = isCoach ? n.check : n.selfFilm;
  const done = need.filter((t) => (counts[t] ?? 0) > 0).length;
  return (
    <div className="rounded-lg border border-[#26354B] bg-[#111D30] p-3 flex flex-col gap-3">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className={H}>Questionnaire</div>
          <div className="text-[15px] font-bold text-white">{levelText(n.type, n.level)}</div>
          <div className="text-[11.5px] text-[#9CB0CD]">{new Date(q.created_at).toLocaleDateString()}</div>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="h-8 px-3 rounded-md border border-[#26354B] text-[12px] font-semibold text-[#E3EAF6] hover:bg-[#182A43]">Edit answers</button>
      </div>
      {n.goals.length > 0 && (
        <div>
          <div className={H}>Wants</div>
          <div className="flex flex-wrap gap-1 mt-1">{n.goals.map((g) => <span key={g} className={`rounded px-2 py-0.5 text-[12px] font-semibold ${g === n.main ? 'bg-[#35281E] text-[#FFAB6B]' : 'bg-[#182A43] text-[#E3EAF6]'}`}>{g}</span>)}</div>
          {q.answers.own_words.trim() && <div className="mt-1.5 text-[13px] text-[#C8D6EA]">“{q.answers.own_words.trim()}”</div>}
        </div>
      )}
      {n.qualities.length > 0 && <div><div className={H}>Training aims at</div><div className="text-[13px] text-white mt-0.5">{n.qualities.join(' · ')}</div></div>}
      {isCoach && n.flags.length > 0 && (
        <div className="rounded-md border border-[#E3B85F]/50 bg-[#E3B85F]/10 p-2">
          <div className="text-[11px] font-bold uppercase tracking-[.08em] text-[#E3B85F]">See first</div>
          {n.flags.map((f) => <div key={f} className="text-[12.5px] text-[#F3E2B5] mt-0.5">{f}</div>)}
        </div>
      )}
      <div>
        <div className="flex items-center"><div className={`${H} flex-1`}>Video check · {done} of {need.length} filmed</div></div>
        <div className="flex flex-col gap-1 mt-1.5">
          {need.map((t) => {
            const c = counts[t] ?? 0;
            return (
              <div key={t} className="flex items-center gap-2 rounded-md bg-[#0A1322] border border-[#26354B] px-2.5 py-2">
                <span className={`w-5 h-5 rounded-full grid place-items-center shrink-0 ${c ? 'bg-[#3CE8B2] text-[#06121F]' : 'border border-[#4A6687]'}`}>{c ? <Check className="w-3.5 h-3.5" /> : null}</span>
                <span className="flex-1 min-w-0 text-[13px] text-white truncate">{testName(t)}</span>
                {c > 0 && <span className="text-[11px] text-[#9CB0CD]">{c} clip{c > 1 ? 's' : ''}</span>}
                {onFilm && <button type="button" onClick={() => onFilm({ key: t, name: testName(t) })} className="h-8 px-2.5 rounded-md bg-[#FF842B] text-[#10131A] text-[12px] font-bold flex items-center gap-1"><Circle className="w-2.5 h-2.5 fill-current" />Film</button>}
              </div>
            );
          })}
        </div>
        {!isCoach && n.check.length > n.selfFilm.length && <div className="text-[12px] text-[#9CB0CD] mt-1.5">The rest is filmed with Coach Jafar.</div>}
        {isCoach && n.check.length > n.selfFilm.length && <div className="text-[12px] text-[#9CB0CD] mt-1.5">The athlete films {n.selfFilm.length} of these on their own; the rest is filmed with you.</div>}
      </div>
      {form}
    </div>
  );
}
