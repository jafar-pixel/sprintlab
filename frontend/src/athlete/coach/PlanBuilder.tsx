// Coaches App · Plans: the engine drafts a program from the athlete's limiters, stage, identity,
// equipment and limits, using approved guides and their stage doses. The coach edits any day,
// sees the week's load (sprint + jump + strength together) and every change, then publishes.
// Nothing reaches the athlete until it is published.
import { useEffect, useMemo, useState } from 'react';
import type { AthleteRow, Me } from '../api';
import type { PlanWeek, Program } from '../training';
import { activeProgram, saveProgram } from '../profile';
import { useEngineWeek } from '../train/useEngineWeek';
import { DayEditor, RxBanner } from '../train/MyWeek';
import { isOn } from '../train/adjust';
import { DAYS, dateOf, iso, loadOf, metaOf, mondayOf, planFromWeek, typeOf, weeksToPeak, withChange } from '../train/program';
import type { Meta, ProgramSession } from '../train/program';
import { TYPE_COLOR } from '../train/Calendar';
import { buildPlan, loadDb } from '../../proven/trainingdb/engine';
import { engineMetaOf, weeksFromEngine } from '../train/fromEngine';
import type { EngineMeta } from '../train/fromEngine';
import { engineInputOf, levelText, loadQuestionnaire, typeOf as athleteTypeOf } from '../questionnaire';
import type { SavedQuestionnaire } from '../questionnaire';

const LBL = 'font-label text-[10px] tracking-[.08em] text-[#cfe0ff] uppercase';
const INP = 'h-10 rounded-lg border border-[#2D7BFF]/45 bg-[#02060f] px-3 text-[14px] text-white';
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const WHO = { athlete: 'Athlete', coach: 'Coach', ai: 'AI' } as const;
const WHO_C = { athlete: '#2D7BFF', coach: '#FF7A1F', ai: '#00E5FF' } as const;

export function PlanBuilder({ me, athlete }: { me: Me; athlete: AthleteRow }) {
  const { week: engine, guides, stage, rx, err } = useEngineWeek(athlete);
  const [prog, setProg] = useState<Program | null | undefined>(undefined);
  const [wk, setWk] = useState(1);
  const [edit, setEdit] = useState<{ date: Date; label: string; start?: ProgramSession } | null>(null);
  const [form, setForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [quest, setQuest] = useState<SavedQuestionnaire | null | undefined>(undefined);
  useEffect(() => { let on = true; void loadQuestionnaire(athlete.id).then((q) => on && setQuest(q)).catch(() => on && setQuest(null)); return () => { on = false; }; }, [athlete.id]);
  const adult = (quest?.answers.type ?? athleteTypeOf(athlete.level).type) === 'adult';
  useEffect(() => { let on = true; setProg(undefined); void activeProgram(athlete.id).then((p) => { if (on) { setProg(p); setWk(p ? Math.min(p.weeks, Math.max(1, Math.floor((Date.now() - new Date(p.start_date + 'T00:00').getTime()) / (7 * 864e5)) + 1)) : 1); } }); return () => { on = false; }; }, [athlete.id]);

  const meta: Meta = metaOf(prog);
  const eng = (meta as Meta & { engine?: EngineMeta }).engine;
  const weekRow = (prog?.plan?.weeks ?? []).find((w) => w.week === wk) as PlanWeek | undefined;
  const load = useMemo(() => (weekRow && guides ? loadOf(weekRow.sessions, guides) : null), [weekRow, guides]);
  const prevLoad = useMemo(() => { const p = (prog?.plan?.weeks ?? []).find((w) => w.week === wk - 1); return p && guides ? loadOf(p.sessions, guides) : null; }, [prog, wk, guides]);

  const persist = async (p: Program, weeks: PlanWeek[], m: Meta) => {
    const saved = await saveProgram({ id: p.id, athlete_id: p.athlete_id, start_date: p.start_date, weeks: p.weeks, focus: p.focus ?? [], plan: { weeks, meta: m } });
    setProg(saved); return saved;
  };
  const publish = async () => {
    if (!prog) return; setBusy(true); setMsg(null);
    try { await persist(prog, (prog.plan?.weeks ?? []) as PlanWeek[], withChange({ ...meta, published: true }, 'coach', 'Published to the athlete')); setMsg('Published. The athlete sees it now.'); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };

  if (err) return <div className="text-sm text-orange-400">{err}</div>;
  if (prog === undefined || !engine || !guides) return <div className="text-[13px] text-[#8ea3cf]">Loading the plan…</div>;
  if (edit) return <DayEditor athleteId={athlete.id} date={edit.date} label={edit.label} start={edit.start && edit.start.blocks.length ? edit.start : undefined} rx={rx}
    onCancel={() => setEdit(null)} onSaved={(p) => { setProg(p); setEdit(null); }} />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[220px]">
          <div className="font-metric text-[20px] font-extrabold text-white">{athlete.first_name} {athlete.last_name} · {prog ? meta.title || 'Program' : 'No program yet'}</div>
          <div className="text-[12.5px] text-[#9db0d8]">{adult ? levelText('adult', quest?.needs.level ?? athleteTypeOf(athlete.level).level) : [athlete.sport, athlete.position].filter(Boolean).join(' · ') || 'Sport not set'}{!adult && stage ? ` · Stage ${stage}` : ''}{prog ? ` · ${prog.weeks} weeks from ${new Date(prog.start_date + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}{meta.peak ? ` · ${meta.peak.label || 'Peak'} ${new Date(meta.peak.date + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}</div>
        </div>
        <button type="button" onClick={() => setForm((x) => !x)} className="h-10 px-4 rounded-xl border border-[#2D7BFF]/55 text-[13px] font-bold text-white">{prog ? 'New draft' : 'Draft a program'}</button>
        {prog && meta.published === false && <button type="button" disabled={busy} onClick={() => void publish()} className="h-10 px-4 rounded-xl bg-[linear-gradient(90deg,#FF7A1F,#FF4D00)] text-[13px] font-bold text-white disabled:opacity-50">Publish to athlete</button>}
        {prog && meta.published !== false && <span className="h-10 px-3 inline-flex items-center rounded-xl border border-[#3DDC97]/50 text-[12.5px] font-bold text-[#8ff0b8]">Published</span>}
      </div>
      {msg && <div className="text-[13px] text-[#c9f7e2]">{msg}</div>}
      {isOn(rx) && <RxBanner rx={rx} />}
      {form && <DraftForm athlete={athlete} adult={adult} hasQuestionnaire={!!quest} hasLimiters={!engine.general} onCancel={() => setForm(false)} onMake={async (o) => {
        setBusy(true); setMsg(null);
        try {
          if (adult) {
            if (!quest) throw new Error('Fill in the questionnaire first: the adult program is built from it.');
            const db = await loadDb();
            const plan = buildPlan(db, engineInputOf(quest.answers, quest.needs.level));
            const weeks = weeksFromEngine(plan);
            const m = withChange({ title: o.title || plan.programName, peak: null, published: false, testWeek: false, engine: engineMetaOf(plan) } as Meta, 'ai', `Drafted ${plan.weeks.length} weeks: ${plan.programName} (${plan.population}) from the questionnaire`);
            const saved = await saveProgram({ athlete_id: athlete.id, start_date: o.start, weeks: weeks.length, focus: [], plan: { weeks, meta: m } });
            setProg(saved); setWk(1); setForm(false); setMsg('Draft ready. Review the weeks, change any day, then publish.');
            return;
          }
          const weeks = planFromWeek(engine, o.weeks, { testWeek: o.testWeek });
          const m: Meta = withChange({ title: o.title, peak: o.peak, published: false, testWeek: o.testWeek }, 'ai', `Drafted ${o.weeks} weeks from the athlete's ${engine.general ? 'general development' : 'confirmed limiters'}${isOn(rx) ? ' and limits' : ''}`);
          const saved = await saveProgram({ athlete_id: athlete.id, start_date: o.start, weeks: o.weeks, focus: [], plan: { weeks, meta: m } });
          setProg(saved); setWk(1); setForm(false); setMsg('Draft ready. Review the weeks, change any day, then publish.');
        } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
      }} />}
      {prog && meta.published === false && <div className="rounded-xl border border-[#00E5FF]/40 bg-[#00E5FF]/[.07] px-3 py-2.5 text-[12.5px] text-[#c8f7ff]"><b>Draft</b> {eng ? 'from the questionnaire, using the PROVEN Training Intelligence program, phases, doses and safety gates.' : "from the athlete's limiters, stage, identity and limits, using approved guides and their stage doses."} The athlete keeps their current plan until you publish.</div>}
      {eng && <EnginePanel e={eng} />}

      {prog && (
        <div className="grid xl:grid-cols-[minmax(0,1fr)_300px] gap-4 items-start">
          <div className="flex flex-col gap-3 min-w-0">
            <div className="flex gap-1 overflow-x-auto no-scrollbars">
              {(prog.plan?.weeks ?? []).map((w) => (
                <button key={w.week} type="button" onClick={() => setWk(w.week)}
                  className={`shrink-0 min-w-[56px] h-8 rounded-lg border px-2 text-[12px] font-bold ${w.week === wk ? 'border-[#2D7BFF] bg-[#13214a] text-white' : 'border-[#2D7BFF]/20 bg-[#0a1534] text-[#9db0d8]'}`}>W{w.week}{/test/i.test(w.theme ?? '') ? ' · Test' : ''}</button>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {ORDER.map((dow) => {
                const day = DAYS[dow], s = weekRow?.sessions.find((x) => x.day === day) as ProgramSession | undefined;
                const date = dateOf(prog, wk, day), t = s ? typeOf(s, guides) : null, c = t ? TYPE_COLOR[t] : '#3a4a72';
                const label = date.toLocaleDateString(undefined, { weekday: 'short' });
                return (
                  <div key={dow} className="flex flex-col gap-1.5 rounded-xl border bg-[#0a1534] p-2 min-w-0" style={{ borderColor: `${c}66` }}>
                    <div className="flex justify-between items-center"><b className="text-[12.5px] text-white">{label} {date.getDate()}</b><span className="w-2 h-2 rounded-full" style={{ background: c }} /></div>
                    <div className="text-[11px] font-bold" style={{ color: c }}>{s ? s.title : 'Rest'}</div>
                    {s?.blocks.map((b, k) => <div key={k} className="rounded-md bg-[#071230] px-1.5 py-1 text-[11px] text-white border-l-2" style={{ borderColor: c }}>{b.name}<div className="text-[10px] text-[#9db0d8]">{b.dose}</div></div>)}
                    {(!s || s.kind === 'training' || s.kind === 'coach') && (
                      <button type="button" onClick={() => setEdit({ date, label: label, start: s })} className="mt-auto text-left text-[11px] font-semibold text-[#8ea3cf] hover:text-white">{s?.blocks.length ? 'Edit day' : '+ Build day'}</button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <aside className="flex flex-col gap-3 rounded-2xl border border-[#2D7BFF]/25 bg-[#050d1f] p-3">
            <div className={LBL}>Week {wk} load · sprint + jump + strength</div>
            {load && ([['Sprint distance', load.sprintM, prevLoad?.sprintM, 'm', '#FF7A1F'], ['Jump contacts', load.contacts, prevLoad?.contacts, '', '#00E5FF'], ['Strength sets', load.strengthSets, prevLoad?.strengthSets, '', '#2D7BFF']] as const).map(([l, v, p, u, c]) => (
              <div key={l} className="rounded-lg border border-white/5 bg-[#0a1534] px-3 py-2">
                <div className="flex justify-between text-[12px] text-[#dbe7ff]"><span>{l}</span>{p != null && <span className="text-[#8ea3cf]">{v === p ? 'same as' : v > p ? `+${v - p}${u} vs` : `${v - p}${u} vs`} week {wk - 1}</span>}</div>
                <div className="font-metric text-[20px] font-extrabold" style={{ color: c }}>{v}<span className="text-[11px] text-[#9db0d8]"> {u}</span></div>
              </div>
            ))}
            <div className="text-[11.5px] text-[#8ea3cf]">Counted from the doses in this week's own days and any work you put in your Saturday and Sunday sessions.</div>
            <div className={`${LBL} mt-1`}>Changes</div>
            {(meta.changes ?? []).slice(0, 8).map((c, i) => (
              <div key={i} className="rounded-lg border bg-[#0a1534] px-2.5 py-2 text-[12px] text-[#dbe7ff]" style={{ borderColor: `${WHO_C[c.by]}55` }}>
                <b style={{ color: WHO_C[c.by] }}>{WHO[c.by]}</b> {c.text}
                <div className="text-[10.5px] text-[#8ea3cf]">{new Date(c.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</div>
              </div>
            ))}
            {!(meta.changes ?? []).length && <div className="text-[12px] text-[#8ea3cf]">No changes yet.</div>}
          </aside>
        </div>
      )}
      {!prog && !form && <div className="rounded-xl border border-[#2D7BFF]/30 bg-[#0a1534] px-3 py-3 text-[13.5px] text-[#c9d6e8]">No program yet. Draft one from the athlete's assessment, or build days by hand from their week.</div>}
    </div>
  );
}

function DraftForm({ athlete, adult, hasQuestionnaire, hasLimiters, onMake, onCancel }: { athlete: AthleteRow; adult: boolean; hasQuestionnaire: boolean; hasLimiters: boolean; onMake: (o: { title: string; start: string; weeks: number; peak: Meta['peak']; testWeek: boolean }) => Promise<void>; onCancel: () => void }) {
  const nextMon = useMemo(() => { const m = mondayOf(); m.setDate(m.getDate() + 7); return iso(m); }, []);
  const [title, setTitle] = useState(adult ? '' : `${athlete.sport ? `${athlete.sport} · ` : ''}Speed & Strength`);
  const [start, setStart] = useState(nextMon);
  const [weeks, setWeeks] = useState(6);
  const [usePeak, setUsePeak] = useState(false);
  const [peak, setPeak] = useState('');
  const [peakLabel, setPeakLabel] = useState('');
  const [testWeek, setTestWeek] = useState(true);
  const [busy, setBusy] = useState(false);
  const n = usePeak && peak ? weeksToPeak(start, peak) : weeks;
  return (
    <div className="rounded-2xl border border-[#2D7BFF]/45 bg-[#0a1534] p-3 flex flex-col gap-2.5">
      <div className={LBL}>Draft a program</div>
      {adult && <div className="text-[12.5px] text-[#c8f7ff]">{hasQuestionnaire ? 'Built from the questionnaire: the program, weeks, phases, doses and safety gates come from PROVEN Training Intelligence.' : 'Fill in the questionnaire first: the adult program is built from it.'}</div>}
      {!adult && !hasLimiters && <div className="text-[12.5px] text-[#ffe8b0]">No confirmed limiters yet: the draft covers every drill family evenly until the assessment is confirmed.</div>}
      <label className="text-[12px] text-[#9db0d8]">Title<input className={`${INP} w-full mt-1`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={adult ? 'The program name' : undefined} /></label>
      <div className={`grid gap-2 ${adult ? 'grid-cols-1' : 'grid-cols-2'}`}>
        <label className="text-[12px] text-[#9db0d8]">Starts (Monday)<input type="date" className={`${INP} w-full mt-1`} value={start} onChange={(e) => setStart(e.target.value)} /></label>
        {!adult && <label className="text-[12px] text-[#9db0d8]">Weeks<input type="number" min={1} max={16} disabled={usePeak} className={`${INP} w-full mt-1 disabled:opacity-50`} value={n} onChange={(e) => setWeeks(Math.max(1, Math.min(16, Number(e.target.value) || 1)))} /></label>}
      </div>
      {!adult && <><label className="flex items-center gap-2 text-[13.5px] text-white"><input type="checkbox" checked={usePeak} onChange={(e) => setUsePeak(e.target.checked)} className="w-4 h-4 accent-[#FFC233]" />Build toward a peak date</label>
      {usePeak && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[12px] text-[#9db0d8]">Peak date<input type="date" className={`${INP} w-full mt-1`} value={peak} onChange={(e) => setPeak(e.target.value)} /></label>
          <label className="text-[12px] text-[#9db0d8]">What it is<input className={`${INP} w-full mt-1`} value={peakLabel} onChange={(e) => setPeakLabel(e.target.value)} placeholder="Meet, combine, opener" /></label>
        </div>
      )}
      <label className="flex items-center gap-2 text-[13.5px] text-white"><input type="checkbox" checked={testWeek} onChange={(e) => setTestWeek(e.target.checked)} className="w-4 h-4 accent-[#FFC233]" />End with a testing week (Saturday reassessment)</label></>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="h-10 px-4 rounded-xl border border-[#2D7BFF]/50 text-[13px] text-white">Cancel</button>
        <button type="button" disabled={busy || (usePeak && !peak) || (adult && !hasQuestionnaire)} onClick={() => { setBusy(true); void onMake({ title: title.trim(), start: iso(mondayOf(new Date(start + 'T00:00'))), weeks: Math.min(16, n), peak: usePeak && peak ? { date: peak, label: peakLabel.trim() } : null, testWeek }).finally(() => setBusy(false)); }}
          className="flex-1 h-10 rounded-xl bg-[#2D7BFF] text-[13px] font-bold text-white disabled:opacity-50">{busy ? 'Drafting…' : adult ? 'Draft the program' : `Draft ${Math.min(16, n)} weeks`}</button>
      </div>
    </div>
  );
}

function EnginePanel({ e }: { e: EngineMeta }) {
  return (
    <div className="grid lg:grid-cols-3 gap-2">
      <div className="rounded-xl border border-[#2D7BFF]/35 bg-[#0a1534] px-3 py-2.5">
        <div className={LBL}>Program</div>
        <div className="text-[14px] font-bold text-white mt-0.5">{e.program}</div>
        <div className="text-[12px] text-[#9db0d8]">{e.population} · {e.goal}</div>
        <div className="text-[11.5px] text-[#8ea3cf] mt-1">{e.restrictions}</div>
        {e.notes.map((n) => <div key={n} className="text-[11.5px] text-[#c8f7ff] mt-1">{n}</div>)}
      </div>
      <div className="rounded-xl border border-[#FFC233]/40 bg-[#0a1534] px-3 py-2.5">
        <div className={LBL}>Safety gates on</div>
        {!e.gates.length && <div className="text-[12px] text-[#9db0d8] mt-0.5">None</div>}
        {e.gates.map((g) => <div key={g.id} className="text-[12px] text-[#ffe8b0] mt-1"><b>{g.name}</b> · {g.why}<div className="text-[11px] text-[#c9b98a]">{g.action}</div></div>)}
        {e.held.length > 0 && <div className="text-[11.5px] text-[#9db0d8] mt-1.5">Held: {e.held.map((h) => `${h.exercise} (${h.reason})`).join('; ')}</div>}
      </div>
      <div className="rounded-xl border border-[#2D7BFF]/35 bg-[#0a1534] px-3 py-2.5">
        <div className={LBL}>Phases · progression</div>
        {e.phases.map((p) => <div key={p.name} className="text-[12px] text-white mt-1"><b>{p.name}</b> · {p.weeks}<div className="text-[11px] text-[#9db0d8]">{p.goal}</div></div>)}
        <div className="text-[11px] text-[#8ea3cf] mt-1">{e.phases[0]?.progression}</div>
        {e.assessments.length > 0 && <div className="text-[11.5px] text-[#c9d6e8] mt-1.5">Retest: {e.assessments.map((a) => a.name).join(', ')}</div>}
      </div>
    </div>
  );
}
