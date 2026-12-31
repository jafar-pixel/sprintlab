// Training Plan workspace (concept 05): athletes on the left, the week in the middle (training days
// wide, rest days as thin markers), the selected day's session sequence below, and the prescription
// editor on the right. "+ Add exercise" opens the visual exercise picker (concept 06).
import { useEffect, useMemo, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, Dumbbell, Move, Plus, Search, Trash2, Wind, X, Zap } from 'lucide-react';
import type { AthleteRow, Me } from '../api';
import type { PlanWeek, Program } from '../training';
import { activeProgram, saveProgram } from '../profile';
import { useEngineWeek } from '../train/useEngineWeek';
import { DAYS, dateOf, iso, metaOf, mondayOf, planFromWeek, withChange } from '../train/program';
import type { Meta, ProgramSession } from '../train/program';
import { buildPlan, loadDb, type Emphasis } from '../../proven/trainingdb/engine';
import type { Db } from '../../proven/trainingdb/engine';
import { engineMetaOf, weeksFromEngine } from '../train/fromEngine';
import type { EngineMeta } from '../train/fromEngine';
import { engineInputOf, levelText, loadQuestionnaire, typeOf as levelOf } from '../questionnaire';
import type { SavedQuestionnaire } from '../questionnaire';
import { useGuides } from '../lab/useGuides';
import type { Guide } from '../lab/labData';
import { CATEGORY } from '../lab/labData';
import { DemoImg } from '../lab/DemoImg';
import { DockLayout, SMALLCAPS, Tabs } from './DockLayout';
import type { DockSlot } from './DockLayout';
import type { Dock } from './layout';
import { UNITS, formatDose, minutesOf, parseDose, setsOf } from './dose';
import type { DoseFields } from './dose';

type Kind = 'mobility' | 'speed' | 'plyo' | 'strength' | 'conditioning';
const KIND: Record<Kind, { label: string; color: string }> = {
  mobility: { label: 'Warm-up & mobility', color: '#3CE8B2' }, speed: { label: 'Speed', color: '#FF842B' }, plyo: { label: 'Plyometrics', color: '#E3B85F' },
  strength: { label: 'Strength', color: '#37C9FF' }, conditioning: { label: 'Conditioning', color: '#9CB0CD' },
};
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const norm = (s: string) => s.trim().toLowerCase();

function kindOf(name: string, guides: Guide[], db: Db | null): Kind {
  const g = guides.find((x) => norm(x.name) === norm(name));
  const c = g?.category ?? '';
  if (c === 'mobility_recovery') return 'mobility';
  if (/sprint|acceleration|speed|mechanics|agility/.test(c)) return 'speed';
  if (c === 'plyometric') return 'plyo';
  if (c === 'conditioning') return 'conditioning';
  if (c === 'strength') return 'strength';
  const d = db?.exercises.find((e) => norm(e.name) === norm(name))?.domain_id ?? '';
  if (d === 'MOB' || (d === 'FIT' && /balance|stretch/i.test(name))) return 'mobility';
  if (['ACC', 'MAX', 'END', 'COD', 'AGI'].includes(d)) return 'speed';
  if (/sprint intervals/i.test(name)) return 'speed'; // machine sprint days
  if (d === 'PLY' || d === 'JMP') return 'plyo';
  if (d === 'CON' || d === 'BODY') return 'conditioning';
  return 'strength';
}
function KindIcon({ k }: { k: Kind }) {
  const I = k === 'strength' ? Dumbbell : k === 'speed' ? Zap : k === 'plyo' ? Activity : k === 'mobility' ? Move : Wind;
  return <I className="w-5 h-5" style={{ color: KIND[k].color }} aria-label={KIND[k].label} />;
}
const blockOfKind = (k: Kind) => (k === 'mobility' ? 0 : k === 'conditioning' ? 2 : 1);
const BLOCKS = ['Warm-up', 'Main work', 'Finish'];

const GATE_PLAIN: Record<string, string> = {
  G01: 'Stop for chest pain, fainting or unusual breathlessness.',
  G02: 'Pain reported: ask where, and keep load off it until it settles.',
  G03: 'Landing practice before bounding.',
  G04: 'No running sprints yet: sprint days on machines.',
  G05: 'Youth: adjust for growth and fatigue.',
  G06: 'Count sport practice in the load.',
  G07: 'PAR-Q+ follow-up before hard work.',
  G08: 'Suspected concussion: medical return-to-play first.',
  G09: 'No weight-focused targets.',
  G10: 'No advanced jumps, sleds or overspeed without you there.',
  G11: 'Throwing pain: stop throwing and refer.',
};

interface Sel { day: string; index: number }

export function PlanWorkspace({ me, athlete, dock, set, narrow, focus, left }: { me: Me; athlete: AthleteRow | null; dock: Dock; set: (p: Partial<Dock>) => void; narrow: boolean; focus: boolean; left: DockSlot }) {
  if (!athlete) {
    return (
      <DockLayout dock={dock} set={set} narrow={narrow} focus={focus} left={left}>
        <div className="h-full grid place-items-center p-6 text-center"><div><div className="text-[18px] font-bold text-white">Pick an athlete</div><div className="text-[13px] text-[#9CB0CD] mt-1">Choose an athlete to see or draft their plan.</div></div></div>
      </DockLayout>
    );
  }
  return <Plan key={athlete.id} me={me} athlete={athlete} dock={dock} set={set} narrow={narrow} focus={focus} left={left} />;
}

function Plan({ athlete, dock, set, narrow, focus, left }: { me: Me; athlete: AthleteRow; dock: Dock; set: (p: Partial<Dock>) => void; narrow: boolean; focus: boolean; left: DockSlot }) {
  const guides = useGuides();
  const { week: engine } = useEngineWeek(athlete);
  const [db, setDb] = useState<Db | null>(null);
  const [prog, setProg] = useState<Program | null | undefined>(undefined);
  const [quest, setQuest] = useState<SavedQuestionnaire | null | undefined>(undefined);
  const [wk, setWk] = useState(1);
  const [day, setDay] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [tab, setTab] = useState<'rx' | 'about' | 'changes'>('rx');
  const [picker, setPicker] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { void loadDb().then(setDb).catch(() => undefined); }, []);
  useEffect(() => {
    let on = true;
    void loadQuestionnaire(athlete.id).then((q) => on && setQuest(q)).catch(() => on && setQuest(null));
    void activeProgram(athlete.id).then((p) => {
      if (!on) return;
      setProg(p);
      if (p) setWk(Math.min(p.weeks, Math.max(1, Math.floor((Date.now() - new Date(p.start_date + 'T00:00').getTime()) / (7 * 864e5)) + 1)));
    });
    return () => { on = false; };
  }, [athlete.id]);

  const adult = (quest?.answers.type ?? levelOf(athlete.level).type) === 'adult';
  const meta: Meta & { engine?: EngineMeta } = metaOf(prog);
  const weeks = (prog?.plan?.weeks ?? []) as PlanWeek[];
  const week = weeks.find((w) => w.week === wk);
  const sessions = (week?.sessions ?? []) as ProgramSession[];
  const sessionOf = (d: string) => sessions.find((s) => s.day === d);
  const firstDay = ORDER.map((d) => DAYS[d]).find((d) => sessionOf(d)?.blocks.length) ?? null;
  const curDay = day && sessionOf(day) ? day : firstDay;
  const cur = curDay ? sessionOf(curDay) : undefined;
  const selBlock = sel && sessionOf(sel.day)?.blocks[sel.index];

  const persist = async (nextWeeks: PlanWeek[], m: Meta, note?: string) => {
    if (!prog) return;
    setBusy(true); setMsg(null);
    try {
      const saved = await saveProgram({ id: prog.id, athlete_id: prog.athlete_id, start_date: prog.start_date, weeks: prog.weeks, focus: prog.focus ?? [], plan: { weeks: nextWeeks, meta: m } });
      setProg(saved); if (note) setMsg(note);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const editDay = (d: string, f: (s: ProgramSession) => ProgramSession | null, change: string) => {
    const next = weeks.map((w) => {
      if (w.week !== wk) return w;
      const has = w.sessions.some((s) => s.day === d);
      const base: ProgramSession = { key: `w${wk}_${d.slice(0, 3).toLowerCase()}`, day: d, kind: 'training', title: 'Training', blocks: [], by: 'coach' };
      const list = has ? w.sessions.map((s) => (s.day === d ? f(s as ProgramSession) : s)) : [...w.sessions, f(base)];
      return { ...w, sessions: list.filter(Boolean) as ProgramSession[] };
    });
    void persist(next, withChange(meta, 'coach', change));
  };

  const draft = async (o: { start: string; weeks: number; title: string; emphasis?: Emphasis[]; cleared?: string[]; why?: string }) => {
    setBusy(true); setMsg(null);
    try {
      let plan: PlanWeek[]; let m: Meta;
      if (adult) {
        if (!quest) throw new Error('Fill in the questionnaire first: the adult program is built from it.');
        const d = db ?? await loadDb();
        const coach = { cleared: o.cleared ?? [], emphasis: o.emphasis ?? [] };
        const p = buildPlan(d, { ...engineInputOf(quest.answers, quest.needs.level), ...coach });
        plan = weeksFromEngine(p);
        m = withChange({ title: o.title || p.programName, published: false, engine: engineMetaOf(p, coach) } as Meta, o.why ? 'coach' : 'ai', o.why ?? `Drafted ${p.programName}${coach.emphasis.length ? ` · more ${coach.emphasis.join(', ')}` : ''}`);
      } else {
        if (!engine) throw new Error('The speed engine is still loading.');
        plan = planFromWeek(engine, o.weeks, { testWeek: true });
        m = withChange({ title: o.title || 'Speed & Strength', published: false, testWeek: true }, 'ai', `Drafted ${o.weeks} weeks`);
      }
      const saved = await saveProgram({ athlete_id: athlete.id, start_date: o.start, weeks: plan.length, focus: [], plan: { weeks: plan, meta: m } });
      setProg(saved); setWk(1); setDay(null); setSel(null); setDrafting(false);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const publish = () => void persist(weeks, withChange({ ...meta, published: true }, 'coach', 'Published'), 'Published. The athlete sees it now.');

  // week load: only what the plan has
  const load = useMemo(() => {
    let strength = 0, minutes = 0, speedReps = 0, jumps = 0;
    for (const s of sessions) for (const b of s.blocks) {
      const k = kindOf(b.name, guides, db);
      if (k === 'strength' || k === 'mobility') strength += k === 'strength' ? setsOf(b.dose) : 0;
      if (k === 'conditioning') minutes += minutesOf(b.dose);
      if (k === 'speed') speedReps += setsOf(b.dose);
      if (k === 'plyo') jumps += setsOf(b.dose);
    }
    return { strength, minutes, speedReps, jumps, days: sessions.filter((s) => s.blocks.length || s.kind !== 'training').length };
  }, [sessions, guides, db]);

  const subtitle = [adult ? levelText('adult', quest?.needs.level ?? levelOf(athlete.level).level) : [athlete.sport, athlete.position].filter(Boolean).join(' · '),
    prog ? `${prog.weeks} weeks from ${new Date(prog.start_date + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : null].filter(Boolean).join(' · ');

  const right: DockSlot = {
    title: 'Prescription',
    body: (
      <div className="flex flex-col gap-3">
        <Tabs value={tab} onChange={setTab} tabs={[['rx', 'Exercise'], ['about', 'About this plan'], ['changes', 'Changes']]} />
        {tab === 'rx' && (selBlock && sel
          ? <RxEditor key={`${wk}-${sel.day}-${sel.index}-${selBlock.name}`} block={selBlock} guide={guides.find((g) => norm(g.name) === norm(selBlock.name))} kind={kindOf(selBlock.name, guides, db)} busy={busy}
              onSave={(b) => editDay(sel.day, (s) => ({ ...s, blocks: s.blocks.map((x, i) => (i === sel.index ? b : x)) }), `Changed ${b.name} on ${sel.day}, week ${wk}`)}
              onRemove={() => { editDay(sel.day, (s) => ({ ...s, blocks: s.blocks.filter((_, i) => i !== sel.index) }), `Removed ${selBlock.name} from ${sel.day}, week ${wk}`); setSel(null); }}
              onMove={(dir) => { const j = sel.index + dir; editDay(sel.day, (s) => { const b = [...s.blocks]; if (j < 0 || j >= b.length) return s; [b[sel.index], b[j]] = [b[j], b[sel.index]]; return { ...s, blocks: b }; }, `Reordered ${sel.day}, week ${wk}`); setSel({ ...sel, index: Math.max(0, Math.min(j, (sessionOf(sel.day)?.blocks.length ?? 1) - 1)) }); }} />
          : <div className="text-[13px] text-[#9CB0CD]">Pick an exercise in the week to see and change its prescription.</div>)}
        {tab === 'about' && <About meta={meta} load={load} busy={busy} onOverride={adult && prog ? (id, on) => { const e = meta.engine; const cleared = on ? [...(e?.cleared ?? []), id] : (e?.cleared ?? []).filter((x) => x !== id); void draft({ start: prog.start_date, weeks: weeks.length, title: meta.title ?? '', emphasis: e?.emphasis ?? [], cleared, why: `${on ? 'Overrode' : 'Restored'} safety guidance: ${GATE_PLAIN[id] ?? id}` }); } : undefined} />}
        {tab === 'changes' && (
          <div className="flex flex-col gap-1.5">
            {(meta.changes ?? []).slice(0, 30).map((c, i) => (
              <div key={i} className="rounded-md bg-[#0A1322] border border-[#26354B] px-2.5 py-2 text-[12.5px] text-[#E3EAF6]">
                <b className="text-[#FFAB6B]">{c.by === 'ai' ? 'Plan engine' : c.by === 'coach' ? 'Coach' : 'Athlete'}</b> · {c.text}
                <div className="text-[11px] text-[#9CB0CD]">{new Date(c.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
              </div>
            ))}
            {!(meta.changes ?? []).length && <div className="text-[13px] text-[#9CB0CD]">No changes yet.</div>}
          </div>
        )}
      </div>
    ),
  };

  const bottom = cur ? (
    <div className="grid grid-cols-3 gap-2 h-full min-h-0">
      {BLOCKS.map((label, bi) => {
        const items = cur.blocks.map((b, i) => ({ b, i, k: kindOf(b.name, guides, db) })).filter((x) => blockOfKind(x.k) === bi);
        return (
          <div key={label} className="rounded-md bg-[#0A1322] border border-[#26354B] p-2 min-h-0 overflow-auto">
            <div className="text-[10.5px] font-bold uppercase tracking-[.08em] text-[#9CB0CD]">Block {bi + 1}</div>
            <div className="text-[14px] font-bold text-white">{label}</div>
            {items.map(({ b, i, k }) => (
              <button key={i} type="button" onClick={() => { setSel({ day: cur.day, index: i }); setTab('rx'); }} className="mt-1 w-full text-left text-[12.5px] text-[#E3EAF6] truncate hover:text-white">
                <span className="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle" style={{ background: KIND[k].color }} />{b.name}<span className="text-[#9CB0CD]"> · {b.dose}</span>
              </button>
            ))}
            {!items.length && <div className="text-[12px] text-[#5F7396] mt-1">—</div>}
          </div>
        );
      })}
    </div>
  ) : <div className="text-[13px] text-[#9CB0CD]">Pick a training day.</div>;
  const bottomTitle = <span>Session sequence{cur ? ` · ${cur.day} · ${cur.title}` : ''}</span>;

  return (
    <DockLayout dock={dock} set={set} narrow={narrow} focus={focus} left={left} right={right} bottom={bottom} bottomTitle={bottomTitle}>
      <div className="p-3 md:p-4 flex flex-col gap-3 min-h-full">
        <div className="flex flex-wrap items-start gap-2">
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-[22px] leading-tight font-bold text-white truncate">{athlete.first_name} {athlete.last_name}{prog ? ` · ${meta.title || 'Program'}` : ''}</h1>
            <div className="text-[12.5px] text-[#9CB0CD] truncate">{subtitle}</div>
          </div>
          {prog && <button type="button" onClick={() => setPicker(true)} className="h-10 px-4 rounded-md border border-[#805029] bg-[#35281E] text-[13px] font-bold text-[#FFAB6B] flex items-center gap-1.5"><Plus className="w-4 h-4" />Add exercise</button>}
          <button type="button" onClick={() => setDrafting(true)} className="h-10 px-4 rounded-md border border-[#26354B] text-[13px] font-semibold text-[#E3EAF6] hover:bg-[#182A43]">{prog ? 'New draft' : 'Draft a program'}</button>
          {prog && meta.published === false && <button type="button" disabled={busy} onClick={publish} className="h-10 px-4 rounded-md bg-[#FF842B] text-[#10131A] text-[13px] font-bold disabled:opacity-50">Publish</button>}
          {prog && meta.published !== false && <span className="h-10 px-3 inline-flex items-center rounded-md border border-[#2F6E5C] text-[12.5px] font-bold text-[#3CE8B2]">Published</span>}
        </div>
        {msg && <div className="text-[13px] text-[#C8F7E2]">{msg}</div>}
        {prog === undefined && <div className="text-[13px] text-[#9CB0CD]">Loading the plan…</div>}
        {prog === null && !drafting && <div className="rounded-lg border border-[#26354B] bg-[#111D30] p-4 text-[13.5px] text-[#C8D6EA]">No program yet. {adult ? (quest ? 'Draft one from the questionnaire.' : 'Fill in the questionnaire first, then draft.') : 'Draft one from the assessment.'}</div>}

        {prog && (
          <>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbars">
              {weeks.map((w) => (
                <button key={w.week} type="button" onClick={() => { setWk(w.week); setSel(null); }} aria-current={w.week === wk}
                  className={`shrink-0 h-12 px-3 rounded-md border text-left ${w.week === wk ? 'bg-[#35281E] border-[#805029]' : 'border-[#26354B] hover:bg-[#182A43]'}`}>
                  <b className={`block text-[13px] ${w.week === wk ? 'text-[#FFAB6B]' : 'text-white'}`}>Week {w.week}</b>
                  <span className="block text-[11px] text-[#9CB0CD] capitalize">{(w.theme ?? '').split(' · ')[0] || ' '}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-2 items-stretch min-h-[360px] overflow-x-auto pb-1">
              {ORDER.map((n) => {
                const d = DAYS[n], s = sessionOf(d), date = dateOf(prog, wk, d);
                const label = `${date.toLocaleDateString(undefined, { weekday: 'short' })} ${date.getDate()}`;
                if (!s || (!s.blocks.length && s.kind === 'training')) {
                  return (
                    <div key={d} className="w-12 shrink-0 rounded-lg border border-dashed border-[#26354B] flex flex-col items-center py-2 gap-2">
                      <span className="text-[11px] font-bold text-[#9CB0CD] [writing-mode:vertical-rl] rotate-180">{label} · Rest</span>
                      <button type="button" onClick={() => { setDay(d); setPicker(true); }} title={`Add a session on ${d}`} aria-label={`Add a session on ${d}`} className="mt-auto w-8 h-8 rounded-md grid place-items-center text-[#9CB0CD] hover:bg-[#182A43] hover:text-white"><Plus className="w-4 h-4" /></button>
                    </div>
                  );
                }
                const on = curDay === d;
                return (
                  <div key={d} onClick={() => setDay(d)} className={`flex-1 min-w-[200px] rounded-lg border bg-[#111D30] p-2.5 flex flex-col gap-2 cursor-pointer ${on ? 'border-[#805029]' : 'border-[#26354B]'}`}>
                    <div><b className="text-[13px] text-white">{label}</b><div className="text-[13px] font-semibold text-[#FFAB6B] truncate">{s.title}</div></div>
                    {s.kind !== 'training' && !s.blocks.length && <div className="text-[12.5px] text-[#9CB0CD]">{s.kind === 'assessment' ? 'Reassessment' : 'Session with the coach'}</div>}
                    {s.blocks.map((b, i) => {
                      const k = kindOf(b.name, guides, db), g = guides.find((x) => norm(x.name) === norm(b.name));
                      const picked = sel?.day === d && sel.index === i;
                      return (
                        <button key={i} type="button" onClick={(e) => { e.stopPropagation(); setDay(d); setSel({ day: d, index: i }); setTab('rx'); }}
                          className={`flex items-center gap-2.5 rounded-md bg-[#0A1322] border text-left p-1.5 pr-2 ${picked ? 'border-[#FF842B]' : 'border-[#26354B] hover:border-[#4A6687]'}`}
                          style={{ boxShadow: `inset 3px 0 0 ${KIND[k].color}` }}>
                          <span className="w-12 h-12 shrink-0 rounded bg-[#0F1C30] overflow-hidden grid place-items-center">
                            {g?.gif ? <DemoImg src={g.gif} alt="" className="w-full h-full object-cover" /> : <KindIcon k={k} />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <b className="block text-[13.5px] leading-snug font-semibold text-white line-clamp-2" title={b.name}>{b.name}</b>
                            <span className="block text-[12px] leading-snug text-[#9CB0CD]">{b.dose}</span>
                          </span>
                        </button>
                      );
                    })}
                    <button type="button" onClick={(e) => { e.stopPropagation(); setDay(d); setPicker(true); }} className="mt-auto h-8 rounded-md border border-dashed border-[#26354B] text-[12px] text-[#9CB0CD] hover:text-white hover:border-[#4A6687]">+ Add exercise</button>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-3 text-[11.5px] text-[#9CB0CD]">
              {(Object.keys(KIND) as Kind[]).map((k) => <span key={k} className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm" style={{ background: KIND[k].color }} />{KIND[k].label}</span>)}
            </div>
          </>
        )}
      </div>
      {picker && prog && (
        <Picker guides={guides} db={db} day={curDay && day ? day : curDay ?? 'Monday'} onClose={() => setPicker(false)}
          onAdd={(name, dose) => { const d = day ?? curDay ?? 'Monday'; editDay(d, (s) => ({ ...s, blocks: [...s.blocks, { name, dose }] }), `Added ${name} on ${d}, week ${wk}`); setDay(d); setPicker(false); }} />
      )}
      {drafting && <DraftDialog adult={adult} hasQuestionnaire={!!quest} busy={busy} emphasis={meta.engine?.emphasis ?? []} onClose={() => setDrafting(false)} onMake={(o) => void draft({ ...o, cleared: meta.engine?.cleared ?? [] })} />}
    </DockLayout>
  );
}

function About({ meta, load, busy, onOverride }: { meta: Meta & { engine?: EngineMeta }; load: { strength: number; minutes: number; speedReps: number; jumps: number; days: number }; busy: boolean; onOverride?: (gateId: string, override: boolean) => void }) {
  const e = meta.engine;
  return (
    <div className="flex flex-col gap-3 text-[13px] text-[#E3EAF6]">
      {e && <div><div className={SMALLCAPS}>Program</div><div className="font-semibold text-white mt-0.5">{e.program}</div><div className="text-[12.5px] text-[#9CB0CD]">{e.goal}</div></div>}
      <div>
        <div className={SMALLCAPS}>This week</div>
        <div className="grid grid-cols-2 gap-1.5 mt-1">
          <Stat label="Training days" v={load.days} />
          {load.strength > 0 && <Stat label="Strength sets" v={load.strength} />}
          {load.minutes > 0 && <Stat label="Aerobic minutes" v={load.minutes} />}
          {load.speedReps > 0 && <Stat label="Speed sets" v={load.speedReps} />}
          {load.jumps > 0 && <Stat label="Jump sets" v={load.jumps} />}
        </div>
      </div>
      {e && (e.gates.length > 0 || (e.cleared ?? []).length > 0) && (
        <div><div className={SMALLCAPS}>Safety</div>
          {e.gates.map((g) => (
            <div key={g.id} className="mt-1 flex items-start gap-2 text-[12.5px] text-[#F3E2B5]">
              <span className="flex-1">{GATE_PLAIN[g.id] ?? g.name}</span>
              {onOverride && <button type="button" disabled={busy} onClick={() => onOverride(g.id, true)} className="shrink-0 h-7 px-2 rounded border border-[#805029] text-[11.5px] font-semibold text-[#FFAB6B] disabled:opacity-50">Override</button>}
            </div>
          ))}
          {(e.cleared ?? []).map((id) => (
            <div key={id} className="mt-1 flex items-start gap-2 text-[12.5px] text-[#9CB0CD]">
              <span className="flex-1">Overridden by you: {GATE_PLAIN[id] ?? id}</span>
              {onOverride && <button type="button" disabled={busy} onClick={() => onOverride(id, false)} className="shrink-0 h-7 px-2 rounded border border-[#26354B] text-[11.5px] font-semibold text-[#C8D6EA] disabled:opacity-50">Restore</button>}
            </div>
          ))}
          {e.notes.filter((n) => /pain location/i.test(n)).map((n) => <div key={n} className="mt-1 text-[12.5px] text-[#F3E2B5]">{n}</div>)}
          {e.held.length > 0 && <div className="mt-1 text-[12px] text-[#9CB0CD]">Not in the plan yet: {e.held.map((h) => h.exercise).join(', ')}.</div>}
        </div>
      )}
      {e && <div><div className={SMALLCAPS}>Phases</div>{e.phases.map((p) => <div key={p.name} className="mt-1"><b className="text-white">{p.name}</b> <span className="text-[#9CB0CD]">· {p.weeks}</span><div className="text-[12px] text-[#9CB0CD]">{p.goal}</div></div>)}
        <div className="mt-1 text-[12px] text-[#9CB0CD]">Moves to the next phase when the work looks and feels right, not by the calendar.</div></div>}
      {e && e.assessments.length > 0 && <div><div className={SMALLCAPS}>Retest</div><div className="mt-1 text-[12.5px]">{e.assessments.map((a) => a.name).join(' · ')}</div></div>}
    </div>
  );
}
const Stat = ({ label, v }: { label: string; v: number }) => <div className="rounded-md bg-[#0A1322] border border-[#26354B] px-2.5 py-2"><div className="text-[11px] text-[#9CB0CD]">{label}</div><div className="text-[20px] font-bold tabular-nums text-white">{v}</div></div>;

function RxEditor({ block, guide, kind, busy, onSave, onRemove, onMove }: { block: { name: string; dose?: string; note?: string }; guide?: Guide; kind: Kind; busy: boolean; onSave: (b: { name: string; dose: string; note?: string }) => void; onRemove: () => void; onMove: (dir: -1 | 1) => void }) {
  const [f, setF] = useState<DoseFields>(() => parseDose(block.dose));
  const [note, setNote] = useState(block.note ?? '');
  const IN = 'h-10 w-full rounded-md bg-[#0A1322] border border-[#26354B] px-3 text-[14px] text-white';
  const L = 'block text-[12px] font-semibold text-[#C8D6EA] mb-1';
  return (
    <div className="flex flex-col gap-2.5">
      <div><div className={SMALLCAPS}>Selected exercise</div><div className="text-[20px] font-bold text-white leading-tight">{block.name}</div><div className="text-[12px]" style={{ color: KIND[kind].color }}>{KIND[kind].label}</div></div>
      <div className="aspect-[4/3] rounded-md bg-[#0A1322] border border-[#26354B] overflow-hidden grid place-items-center">
        {guide?.gif ? <DemoImg src={guide.gif} alt={block.name} className="w-full h-full object-contain" /> : <span className="text-[12px] text-[#5F7396]">No demo linked</span>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label><span className={L}>Sets</span><input inputMode="numeric" className={IN} value={f.sets} onChange={(e) => setF({ ...f, sets: e.target.value.replace(/\D/g, '') })} /></label>
        <label><span className={L}>Reps / amount</span><input className={IN} value={f.work} onChange={(e) => setF({ ...f, work: e.target.value.replace(/[^\d.–-]/g, '') })} /></label>
        <label><span className={L}>Unit</span>
          <select className={IN} value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>
            {[...new Set([f.unit, ...UNITS])].filter((u) => u !== undefined).map((u) => <option key={u} value={u}>{u || '—'}</option>)}
          </select></label>
        <label><span className={L}>Rest (seconds)</span><input inputMode="numeric" className={IN} value={f.rest} onChange={(e) => setF({ ...f, rest: e.target.value.replace(/\D/g, '') })} /></label>
      </div>
      <label><span className={L}>Effort and cues</span><textarea rows={3} className={`${IN} h-auto py-2 text-[13px]`} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <div className="text-[12px] text-[#9CB0CD]">Shows as: <b className="text-white">{formatDose(f)}</b></div>
      <button type="button" disabled={busy} onClick={() => onSave({ name: block.name, dose: formatDose(f), note: note.trim() || undefined })} className="h-10 rounded-md bg-[#35281E] border border-[#805029] text-[13px] font-bold text-[#FFAB6B] disabled:opacity-50">Update prescription</button>
      <div className="flex gap-1.5">
        <button type="button" onClick={() => onMove(-1)} className="flex-1 h-9 rounded-md border border-[#26354B] text-[12px] text-[#C8D6EA] flex items-center justify-center gap-1"><ChevronUp className="w-4 h-4" />Earlier</button>
        <button type="button" onClick={() => onMove(1)} className="flex-1 h-9 rounded-md border border-[#26354B] text-[12px] text-[#C8D6EA] flex items-center justify-center gap-1"><ChevronDown className="w-4 h-4" />Later</button>
        <button type="button" onClick={onRemove} className="h-9 px-3 rounded-md border border-[#26354B] text-[12px] text-[#FF9AA5] flex items-center gap-1"><Trash2 className="w-4 h-4" />Remove</button>
      </div>
    </div>
  );
}

const CHIPS: { key: string; label: string; test: (g: Guide) => boolean }[] = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'acc', label: 'Acceleration', test: (g) => g.category === 'acceleration_drill' },
  { key: 'max', label: 'Max velocity', test: (g) => /sprint_drill|speed_drill|mechanics/.test(g.category ?? '') },
  { key: 'ply', label: 'Plyometrics', test: (g) => g.category === 'plyometric' },
  { key: 'str', label: 'Strength', test: (g) => g.category === 'strength' },
  { key: 'mob', label: 'Mobility', test: (g) => g.category === 'mobility_recovery' },
  { key: 'con', label: 'Conditioning', test: (g) => g.category === 'conditioning' },
];

function Picker({ guides, db, day, onClose, onAdd }: { guides: Guide[]; db: Db | null; day: string; onClose: () => void; onAdd: (name: string, dose: string) => void }) {
  const [q, setQ] = useState('');
  const [chip, setChip] = useState('all');
  const [pick, setPick] = useState<Guide | null>(null);
  const t = norm(q);
  const list = guides.filter((g) => CHIPS.find((c) => c.key === chip)!.test(g) && (!t || norm(`${g.name} ${(g.faults ?? []).join(' ')} ${g.category ?? ''}`).includes(t))).slice(0, 120);
  const doseOf = (g: Guide) => {
    const d = Object.values(g.doses ?? {}).find(Boolean);
    if (d) return d;
    const ex = db?.exercises.find((e) => norm(e.name) === norm(g.name));
    const rx = ex && db?.prescriptions.find((p) => p.exercise_id === ex.id && p.stage === 'foundation');
    return rx ? formatDose({ sets: String(rx.sets), work: rx.work_min === rx.work_max ? String(rx.work_min) : `${rx.work_min}–${rx.work_max}`, unit: rx.work_unit.replace('_per_side', ' each side').replace('seconds', 's').replace('minutes', 'min'), rest: String(rx.rest_seconds) }) : '';
  };
  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-start justify-center overflow-y-auto p-3 pt-[5vh]" onClick={onClose}>
      <div role="dialog" aria-label="Exercise library" className="w-full max-w-[920px] rounded-lg border border-[#4A6687] bg-[#111D30] text-[#E3EAF6] p-4 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center"><div className="flex-1"><div className="text-[22px] font-bold text-white">Exercise Library</div><div className="text-[12.5px] text-[#9CB0CD]">Adding to {day}</div></div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 grid place-items-center rounded text-[#9CB0CD] hover:bg-[#182A43]"><X className="w-5 h-5" /></button></div>
        <label className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6F84AD]" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search drills, muscles, limiters…" className="h-11 w-full rounded-md bg-[#0A1322] border border-[#26354B] pl-9 pr-3 text-[14px] text-white placeholder:text-[#6F84AD]" /></label>
        <div className="flex flex-wrap gap-1.5">{CHIPS.map((c) => <button key={c.key} type="button" onClick={() => setChip(c.key)} className={`h-9 px-3.5 rounded-md border text-[13px] font-semibold ${chip === c.key ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#E3EAF6] hover:bg-[#182A43]'}`}>{c.label}</button>)}</div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2 max-h-[52vh] overflow-y-auto pr-1">
          {list.map((g) => (
            <button key={g.id} type="button" onClick={() => setPick(g)} className={`text-left rounded-md border overflow-hidden ${pick?.id === g.id ? 'border-[#FF842B]' : 'border-[#26354B] hover:border-[#4A6687]'}`}>
              <span className="block aspect-[4/3] bg-[#0A1322]">{g.gif ? <DemoImg src={g.gif} alt="" className="w-full h-full object-cover" /> : null}</span>
              <span className="block px-2 py-1.5"><b className="block text-[13px] text-white truncate">{g.name}</b><span className="block text-[11.5px] text-[#9CB0CD] truncate">{CATEGORY[g.category ?? ''] ?? g.category ?? ''}</span></span>
            </button>
          ))}
          {!list.length && <div className="text-[13px] text-[#9CB0CD]">Nothing found.</div>}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex-1 text-[12.5px] text-[#9CB0CD] truncate">{pick ? <>{pick.name}{doseOf(pick) ? ` · ${doseOf(pick)}` : ''}</> : 'Select a drill to preview and add it to the session.'}</div>
          <button type="button" disabled={!pick} onClick={() => pick && onAdd(pick.name, doseOf(pick))} className="h-10 px-5 rounded-md border border-[#805029] bg-[#35281E] text-[13px] font-bold text-[#FFAB6B] disabled:opacity-40">Add to session</button>
        </div>
      </div>
    </div>
  );
}

const EMPH: { id: Emphasis; label: string }[] = [{ id: 'upper', label: 'More upper body' }, { id: 'lower', label: 'More lower body' }, { id: 'plyo', label: 'More plyometrics' }];
function DraftDialog({ adult, hasQuestionnaire, busy, emphasis, onClose, onMake }: { adult: boolean; hasQuestionnaire: boolean; busy: boolean; emphasis: Emphasis[]; onClose: () => void; onMake: (o: { start: string; weeks: number; title: string; emphasis: Emphasis[] }) => void }) {
  const next = useMemo(() => { const m = mondayOf(); m.setDate(m.getDate() + 7); return iso(m); }, []);
  const [emph, setEmph] = useState<Emphasis[]>(emphasis);
  const [start, setStart] = useState(next);
  const [weeks, setWeeks] = useState(6);
  const [title, setTitle] = useState('');
  const IN = 'h-10 w-full rounded-md bg-[#0A1322] border border-[#26354B] px-3 text-[14px] text-white';
  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-start justify-center p-3 pt-[10vh]" onClick={onClose}>
      <div role="dialog" aria-label="Draft a program" className="w-full max-w-[460px] rounded-lg border border-[#4A6687] bg-[#111D30] text-[#E3EAF6] p-4 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
        <div className="text-[17px] font-bold text-white">Draft a program</div>
        <div className="text-[13px] text-[#C8D6EA]">{adult ? (hasQuestionnaire ? 'Built from the questionnaire. The program sets its own length.' : 'Fill in the questionnaire first.') : 'Built from the assessment and confirmed limiters.'}</div>
        <label className="text-[12px] text-[#C8D6EA]">Name (optional)<input className={`${IN} mt-1`} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className={`grid gap-2 ${adult ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <label className="text-[12px] text-[#C8D6EA]">Starts (Monday)<input type="date" className={`${IN} mt-1`} value={start} onChange={(e) => setStart(e.target.value)} /></label>
          {!adult && <label className="text-[12px] text-[#C8D6EA]">Weeks<input type="number" min={1} max={16} className={`${IN} mt-1`} value={weeks} onChange={(e) => setWeeks(Math.max(1, Math.min(16, Number(e.target.value) || 1)))} /></label>}
        </div>
        {adult && (
          <div className="flex flex-wrap gap-1.5" aria-label="Extra work">
            {EMPH.map((x) => { const on = emph.includes(x.id); return (
              <button key={x.id} type="button" aria-pressed={on} onClick={() => setEmph((a) => (on ? a.filter((y) => y !== x.id) : [...a, x.id]))}
                className={`h-8 px-3 rounded-full border text-[12.5px] font-semibold ${on ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA]'}`}>{x.label}</button>); })}
          </div>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-md border border-[#26354B] text-[13px]">Cancel</button>
          <button type="button" disabled={busy || (adult && !hasQuestionnaire)} onClick={() => onMake({ start: iso(mondayOf(new Date(start + 'T00:00'))), weeks, title: title.trim(), emphasis: emph })} className="flex-1 h-10 rounded-md bg-[#FF842B] text-[#10131A] text-[13px] font-bold disabled:opacity-50">{busy ? 'Drafting…' : 'Draft'}</button>
        </div>
      </div>
    </div>
  );
}
