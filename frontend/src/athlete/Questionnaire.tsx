// The PROVEN questionnaire (form) and what it exposes (card with the video check).
import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Circle, ExternalLink, X } from 'lucide-react';
import { BATTERY } from '../proven/battery';
import type { AthleteRow, Me } from './api';
import { getHeightIn } from './admin';
import {
  ADULT_LEVELS, BODY_AREAS, EMPTY, FOCUS, GOALS, PARQ_URL, PLACES, ageOn, clipCounts, goalsFor, levelText, loadQuestionnaire,
  saveQuestionnaire, suggestLevel, syncBody, typeOf,
} from './questionnaire';
import type { AdultLevel, Answers, Focus, Place, SavedQuestionnaire } from './questionnaire';
import { ProgressPhotos } from './ProgressPhotos';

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

const STEPS = ['You', 'Now', 'Goal', 'Focus', 'Training', 'Body'] as const;

function Big({ on, label, sub, onClick }: { on: boolean; label: string; sub?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`w-full rounded-lg border px-4 py-3 text-left ${on ? 'bg-[#35281E] border-[#805029]' : 'border-[#26354B] bg-[#0A1322] hover:bg-[#182A43]'}`}>
      <span className={`flex items-center gap-2 text-[16px] font-bold ${on ? 'text-[#FFAB6B]' : 'text-white'}`}>{on && <Check className="w-5 h-5 shrink-0" />}{label}</span>
      {sub && <span className="block text-[13px] text-[#9CB0CD] mt-0.5">{sub}</span>}
    </button>
  );
}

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
      const base: Answers = prev?.answers ?? { ...EMPTY, type: t.type ?? 'student', sport: athlete.sport ?? '', date_of_birth: athlete.date_of_birth ?? '' };
      if (!base.height_in && hIn) base.height_in = String(Math.round(hIn));
      setA(base); setLevel(prev?.needs.level ?? t.level);
    });
    return () => { on = false; };
  }, [athlete]);
  if (!a) return <Shell onClose={onClose} title="Questionnaire"><div className="text-[13px] text-[#9CB0CD]">Loading…</div></Shell>;
  const set = (p: Partial<Answers>) => setA({ ...a, ...p });
  const age = ageOn(a.date_of_birth);
  const lvl = a.type === 'adult' ? level ?? suggestLevel(a) : null;
  const steps = a.type === 'adult' ? STEPS : STEPS.filter((x) => x !== 'Focus' && x !== 'Now');
  const name = steps[step];
  const ready0 = name === 'Now' ? !!a.now : true;
  const ready = (name === 'Goal' ? a.goals.length > 0 : true) && ready0;

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const needs = await saveQuestionnaire(athlete, me.profileId, isCoach, a, lvl);
      onSaved({ id: '', created_at: new Date().toISOString(), answers: a, needs, by: me.profileId });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const toggle = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <Shell onClose={onClose} title="Questionnaire" sub={`${step + 1} of ${steps.length}`}>
      <div className="flex gap-1 mb-4" aria-hidden>{steps.map((s, i) => <span key={s} className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-[#FF842B]' : 'bg-[#26354B]'}`} />)}</div>
      {name === 'You' && (
        <div className="flex flex-col gap-2.5">
          <div className="text-[20px] font-bold text-white mb-1">Who are you?</div>
          <Big on={a.type === 'student'} label="Student athlete" sub="I play a sport in school or a club" onClick={() => set({ type: 'student', goals: a.goals.filter((g) => GOALS[g].for === 'student'), focus: [] })} />
          <Big on={a.type === 'adult'} label="Adult" sub="I want sports-type training to look and feel my best" onClick={() => set({ type: 'adult', goals: a.goals.filter((g) => GOALS[g].for === 'adult') })} />
          {a.type === 'student' && <Field label="Your sport"><input className={IN} value={a.sport} onChange={(e) => set({ sport: e.target.value })} placeholder="Soccer, volleyball, track…" /></Field>}
        </div>
      )}
      {name === 'Now' && (
        <div className="flex flex-col gap-2.5">
          <div className="text-[20px] font-bold text-white mb-1">Where are you now?</div>
          {([1, 2, 3, 4, 5] as AdultLevel[]).map((n) => (
            <Big key={n} on={a.now === ADULT_LEVELS[n].now} label={`${ADULT_LEVELS[n].who}`} sub={`Level ${n} · ${ADULT_LEVELS[n].name}`} onClick={() => { set({ now: ADULT_LEVELS[n].now }); setLevel(n); }} />
          ))}
        </div>
      )}
      {name === 'Goal' && (
        <div className="flex flex-col gap-2.5">
          <div className="text-[20px] font-bold text-white">What do you want?</div>
          <div className="text-[13px] text-[#9CB0CD] -mt-1 mb-1">Pick all that fit.</div>
          {goalsFor(a.type).map((g) => <Big key={g} on={a.goals.includes(g)} label={GOALS[g].label} sub={GOALS[g].sub} onClick={() => set({ goals: toggle(a.goals, g), focus: g === 'glutes' && !a.goals.includes('glutes') && !a.focus.includes('glutes') ? [...a.focus, 'glutes'] : a.focus })} />)}
        </div>
      )}
      {name === 'Focus' && (
        <div className="flex flex-col gap-2.5">
          <div className="text-[20px] font-bold text-white">Any areas to focus on?</div>
          <div className="text-[13px] text-[#9CB0CD] -mt-1 mb-1">Pick any, or skip.</div>
          {(Object.keys(FOCUS) as Focus[]).map((f) => <Big key={f} on={a.focus.includes(f)} label={FOCUS[f]} sub={f === 'glutes' ? 'Rounder and fuller, not bulky' : undefined} onClick={() => set({ focus: toggle(a.focus, f) })} />)}
        </div>
      )}
      {name === 'Training' && (
        <div className="flex flex-col gap-4">
          <div className="text-[20px] font-bold text-white">Where and how often?</div>
          <Q label="Where you can train"><Multi value={a.places} onChange={(v) => set({ places: v as Place[] })} options={(Object.keys(PLACES) as Place[]).map((p) => [p, PLACES[p]])} /></Q>
          <Q label="Days a week"><Pick value={a.days_per_week} onChange={(days_per_week) => set({ days_per_week })} options={[['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5+', '5+']]} /></Q>
          <Q label="How"><Pick value={a.how} onChange={(how) => set({ how })} options={[['app', 'On my own with the app'], ['private', 'With Coach Jafar'], ['mix', 'Both']]} /></Q>
        </div>
      )}
      {name === 'Body' && (
        <div className="flex flex-col gap-4">
          <div className="text-[20px] font-bold text-white">About your body</div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Height (inches)"><input inputMode="numeric" className={IN} value={a.height_in} onChange={(e) => set({ height_in: e.target.value.replace(/[^\d.]/g, '') })} placeholder="66" /></Field>
            <Field label="Weight (lb, optional)"><input inputMode="decimal" className={IN} value={a.weight_lb} onChange={(e) => set({ weight_lb: e.target.value.replace(/[^\d.]/g, '') })} placeholder="150" /></Field>
            <Field label="Birthday"><input type="date" className={IN} value={a.date_of_birth} onChange={(e) => set({ date_of_birth: e.target.value })} /></Field>
            <Q label="Sex"><Pick value={a.sex} onChange={(sex) => set({ sex })} options={[['female', 'Female'], ['male', 'Male']]} /></Q>
          </div>
          <Q label="Any pain or injury right now?"><Pick value={a.pain} onChange={(pain) => set({ pain, pain_areas: pain === 'no' ? [] : a.pain_areas })} options={[['no', 'No'], ['yes', 'Yes']]} /></Q>
          {a.pain === 'yes' && <Q label="Where?"><Multi value={a.pain_areas} onChange={(pain_areas) => set({ pain_areas })} options={BODY_AREAS.map((b) => [b, b])} /></Q>}
          <Q label={`Health check (PAR-Q+)${age != null && age < 18 ? ' · with a parent' : ''}`}>
            <a href={PARQ_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#37C9FF] mb-2"><ExternalLink className="w-4 h-4" />Open the PAR-Q+</a>
            <Pick value={a.parq} onChange={(parq) => set({ parq })} options={[['all_no', 'All NO'], ['yes', 'A YES'], ['not_yet', 'Later']]} />
          </Q>
        </div>
      )}
      {err && <div className="mt-3 text-[13px] text-[#E3B85F]">{err}</div>}
      <div className="sticky bottom-0 mt-5 -mx-4 px-4 py-3 bg-[#111D30] border-t border-[#26354B] flex gap-2">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="h-12 px-4 rounded-md border border-[#26354B] text-[15px] font-semibold text-[#E3EAF6] flex items-center gap-1"><ChevronLeft className="w-4 h-4" />Back</button>}
        <span className="flex-1" />
        {step < steps.length - 1
          ? <button type="button" disabled={!ready} onClick={() => setStep(step + 1)} className="h-12 px-6 rounded-md bg-[#FF842B] text-[#10131A] text-[15px] font-bold flex items-center gap-1 disabled:opacity-40">Next<ChevronRight className="w-4 h-4" /></button>
          : <button type="button" disabled={busy} onClick={() => void save()} className="h-12 px-6 rounded-md bg-[#FF842B] text-[#10131A] text-[15px] font-bold disabled:opacity-50">{busy ? 'Saving…' : 'Done'}</button>}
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
          <div className="flex flex-wrap gap-1 mt-1">
            {n.goals.map((g) => <span key={g} className="rounded px-2 py-0.5 text-[12px] font-semibold bg-[#35281E] text-[#FFAB6B]">{g}</span>)}
            {n.focus.map((f) => <span key={f} className="rounded px-2 py-0.5 text-[12px] font-semibold bg-[#182A43] text-[#E3EAF6]">{f}</span>)}
          </div>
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
      {n.photos && <ProgressPhotos me={me} athlete={athlete} />}
      {form}
    </div>
  );
}
