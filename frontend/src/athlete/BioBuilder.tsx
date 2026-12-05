// Athlete Bio builder: every athlete has their own checklist (not a fixed process).
// A walk-in can start with intake + a Body Check; a full benchmark adds the tests.
// The Ready banner follows the checklist: Building profile → Ready for Assessment → Ready for Training.
// No scores: done-ness comes from the real data (height on file, Body Check measured, tests saved…).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sb } from '../proven/cloud';
import { BATTERY } from '../proven/battery';
import type { AthleteRow } from './api';
import { Panel, Tag } from './ui';

export type Kind = 'intake' | 'bio_scan' | 'assessment';
interface Item { key: string; kind: Kind; label: string; hint: string; manual?: boolean }

export const CATALOG: Item[] = [
  { key: 'profile', kind: 'intake', label: 'Profile basics', hint: 'name, date of birth, sport / position' },
  { key: 'height', kind: 'intake', label: 'Height on file', hint: 'sizes the athlete in every clip' },
  { key: 'guardian', kind: 'intake', label: 'Parent / guardian contact', hint: 'for youth athletes' },
  { key: 'release', kind: 'intake', label: 'Media release signed', hint: 'Youth Sports Media Release', manual: true },
  { key: 'goals', kind: 'intake', label: 'Goals & injury history', hint: 'what they want, what to watch', manual: true },
  { key: 'body_check', kind: 'bio_scan', label: 'Body Check', hint: 'height, proportions, squat, balance, gait' },
  { key: 'face_id', kind: 'bio_scan', label: 'Face ID', hint: 'consent on + face learned from a clip' },
  { key: 'first_clip', kind: 'bio_scan', label: 'First movement clip', hint: 'any clip analysed for this athlete' },
  ...BATTERY.filter((t) => t.kind !== 'body').map((t) => ({ key: t.id, kind: 'assessment' as const, label: t.name, hint: t.measures[0] ?? '' })),
];
const byKey = new Map(CATALOG.map((i) => [i.key, i]));

export const TEMPLATES: { id: string; label: string; note: string; keys: string[] }[] = [
  { id: 'walkin', label: 'Walk-in', note: 'see if PROVEN is for them', keys: ['profile', 'height', 'guardian', 'release', 'body_check', 'first_clip'] },
  { id: 'speed', label: 'Speed start', note: 'walk-in + 10 yd / 40 yd / fly', keys: ['profile', 'height', 'guardian', 'release', 'body_check', ...BATTERY.filter((t) => t.kind === 'sprint').map((t) => t.id)] },
  { id: 'full', label: 'Full benchmark', note: 'everything', keys: ['profile', 'height', 'guardian', 'release', 'goals', 'body_check', 'face_id', ...BATTERY.filter((t) => t.kind !== 'body').map((t) => t.id)] },
];

interface Row { item_key: string; kind: Kind; sort: number; manual_done: boolean }
interface Facts { profile: boolean; height: boolean; guardian: boolean; faceId: boolean; clips: boolean; tests: Set<string> }

async function loadFacts(a: AthleteRow): Promise<Facts> {
  const none: Facts = { profile: false, height: false, guardian: false, faceId: false, clips: false, tests: new Set() };
  if (!sb) return none;
  const [body, consent, refs, meas, an] = await Promise.all([
    sb.from('proven_athlete_body').select('height_m, height_in').eq('athlete_id', a.id).maybeSingle(),
    sb.from('proven_face_consent').select('consent').eq('athlete_id', a.id).maybeSingle(),
    sb.from('proven_face_refs').select('id', { count: 'exact', head: true }).eq('athlete_id', a.id),
    sb.from('proven_measurements').select('exercise_key').eq('athlete_id', a.id).limit(1000),
    sb.from('proven_video_analyses').select('id', { count: 'exact', head: true }).eq('athlete_id', a.id),
  ]);
  return {
    profile: !!(a.first_name && a.last_name && (a.date_of_birth || a.level) && (a.sport || a.position)),
    height: !!(body.data?.height_m || body.data?.height_in),
    guardian: !!(a.guardian_name && a.guardian_contact),
    faceId: !!consent.data?.consent && (refs.count ?? 0) > 0,
    clips: (an.count ?? 0) > 0,
    tests: new Set((meas.data ?? []).map((r) => String(r.exercise_key))),
  };
}

function isDone(key: string, f: Facts, r: Row): boolean {
  if (r.manual_done) return true;
  switch (key) {
    case 'profile': return f.profile;
    case 'height': return f.height;
    case 'guardian': return f.guardian;
    case 'body_check': return f.tests.has('body');
    case 'face_id': return f.faceId;
    case 'first_clip': return f.clips;
    default: return f.tests.has(key);
  }
}

export type Readiness = 'building' | 'assessment' | 'training';
export function readiness(items: { kind: Kind; done: boolean }[]): Readiness {
  if (!items.length) return 'building';
  const pre = items.filter((i) => i.kind !== 'assessment');
  if (pre.some((i) => !i.done)) return 'building';
  return items.every((i) => i.done) ? 'training' : 'assessment';
}

export function useChecklist(a: AthleteRow) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!sb) return;
    const { data, error } = await sb.from('proven_athlete_checklist').select('item_key, kind, sort, manual_done').eq('athlete_id', a.id).order('sort');
    if (error) { setErr(/does not exist|schema cache/i.test(error.message) ? 'The Bio checklist table isn\'t set up yet: run supabase/2026-12-05c_proven_athlete_checklist.sql.' : error.message); setRows([]); }
    else { setErr(null); setRows((data ?? []) as Row[]); }
    setFacts(await loadFacts(a));
  }, [a]);
  useEffect(() => { void load(); }, [load]);
  const items = useMemo(() => (rows && facts ? rows.filter((r) => byKey.has(r.item_key)).map((r) => ({ ...byKey.get(r.item_key)!, row: r, done: isDone(r.item_key, facts, r) })) : []), [rows, facts]);
  const setKeys = async (keys: string[]) => {
    if (!sb) return;
    const cur = new Set((rows ?? []).map((r) => r.item_key));
    const add = keys.filter((k) => !cur.has(k));
    const del = [...cur].filter((k) => !keys.includes(k));
    if (del.length) { const { error } = await sb.from('proven_athlete_checklist').delete().eq('athlete_id', a.id).in('item_key', del); if (error) throw new Error(error.message); }
    if (add.length) {
      const { error } = await sb.from('proven_athlete_checklist').insert(add.map((k) => ({ athlete_id: a.id, item_key: k, kind: byKey.get(k)!.kind, sort: CATALOG.findIndex((c) => c.key === k) })));
      if (error) throw new Error(error.message);
    }
    await load();
  };
  const tick = async (key: string, done: boolean) => {
    if (!sb) return;
    const { error } = await sb.from('proven_athlete_checklist').update({ manual_done: done, done_at: done ? new Date().toISOString() : null }).eq('athlete_id', a.id).eq('item_key', key);
    if (error) throw new Error(error.message);
    await load();
  };
  return { rows, items, err, setKeys, tick, reload: load, ready: readiness(items) };
}

export function ReadyBanner({ ready, done, total }: { ready: Readiness; done: number; total: number }) {
  const m = ready === 'training'
    ? { t: 'READY FOR TRAINING', s: 'Profile complete — build the plan', c: 'from-[#22C55E] to-[#16A34A]', tx: 'text-black' }
    : ready === 'assessment'
      ? { t: 'READY FOR ASSESSMENT', s: 'Intake and Bio Scans done — run the tests on the checklist', c: 'from-[#22D3EE] to-[#0EA5C6]', tx: 'text-black' }
      : { t: 'BUILDING PROFILE', s: total ? 'Finish intake and Bio Scans to be ready for assessment' : 'Choose this athlete\'s checklist to start', c: 'from-[#FF8A2A] to-[#E8650A]', tx: 'text-white' };
  return (
    <div className={`rounded-xl bg-gradient-to-r ${m.c} ${m.tx} px-4 py-2.5 flex items-center gap-3 shadow-[0_0_24px_rgba(255,122,26,0.18)]`}>
      <span className="text-[15px] font-black tracking-wide">{m.t}</span>
      <span className="text-[12px] font-semibold opacity-80 flex-1">{m.s}</span>
      {total > 0 && <span className="text-[13px] font-black">{done}/{total}</span>}
    </div>
  );
}

export function BioChecklist({ athlete, isCoach, onStartAssessment, banner = true }: { athlete: AthleteRow; isCoach: boolean; onStartAssessment?: (plan?: string[]) => void; banner?: boolean }) {
  const c = useChecklist(athlete);
  const [editing, setEditing] = useState(false);
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const done = c.items.filter((i) => i.done).length;
  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(null); try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const openEdit = () => { setPick(c.items.map((i) => i.key)); setEditing(true); };
  const groups: { kind: Kind; title: string }[] = [{ kind: 'intake', title: 'Intake' }, { kind: 'bio_scan', title: 'Bio Scans' }, { kind: 'assessment', title: 'Assessments' }];

  return (
    <div className="flex flex-col gap-2">
      {banner && <ReadyBanner ready={c.ready} done={done} total={c.items.length} />}
      <Panel title="Athlete Bio" right={isCoach && !editing ? <button type="button" onClick={openEdit} className="text-[12px] font-semibold text-[#FF7A1A]">{c.items.length ? 'Edit checklist' : 'Choose checklist'}</button> : null}>
        {(c.err || err) && <div className="text-xs text-orange-400 mb-2">{c.err ?? err}</div>}
        {editing ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATES.map((t) => (
                <button key={t.id} type="button" onClick={() => setPick(t.keys)} className="px-3 py-1.5 rounded-lg border border-[#1C2A42] bg-[#111E33] text-left hover:border-[#FF7A1A]">
                  <div className="text-[12px] font-bold">{t.label}</div><div className="text-[10px] text-[#8A9AB5]">{t.note}</div>
                </button>
              ))}
            </div>
            {groups.map((g) => (
              <div key={g.kind}>
                <div className="text-[10px] uppercase tracking-widest text-[#8A9AB5] font-semibold mb-1">{g.title}</div>
                <div className="grid sm:grid-cols-2 gap-1">
                  {CATALOG.filter((i) => i.kind === g.kind).map((i) => (
                    <label key={i.key} className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[#111E33] cursor-pointer">
                      <input type="checkbox" checked={pick.includes(i.key)} onChange={(e) => setPick((p) => (e.target.checked ? [...p, i.key] : p.filter((k) => k !== i.key)))} className="accent-[#FF7A1A]" />
                      <span className="text-[12px]">{i.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void run(async () => { await c.setKeys(pick); setEditing(false); })} className="h-9 px-4 rounded-lg bg-[#FF7A1A] text-black text-sm font-bold">{busy ? 'Saving…' : 'Save checklist'}</button>
              <button type="button" onClick={() => setEditing(false)} className="h-9 px-3 text-sm text-[#8A9AB5]">Cancel</button>
            </div>
          </div>
        ) : !c.items.length ? (
          <div className="text-[12px] text-[#8A9AB5]">No checklist yet. {isCoach ? 'Choose one — Walk-in, Speed start, Full benchmark — or pick items yourself.' : 'Your coach sets it up.'}</div>
        ) : (
          <div className="grid md:grid-cols-3 gap-3">
            {groups.map((g) => {
              const list = c.items.filter((i) => i.kind === g.kind);
              if (!list.length) return null;
              return (
                <div key={g.kind}>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] uppercase tracking-widest text-[#8A9AB5] font-semibold">{g.title}</span>
                    <span className="text-[10px] text-[#8A9AB5]">{list.filter((i) => i.done).length}/{list.length}</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {list.map((i) => (
                      <div key={i.key} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-[#0A1424] border border-[#1C2A42]">
                        <button type="button" disabled={!isCoach || !i.manual || busy} onClick={() => void run(() => c.tick(i.key, !i.row.manual_done))}
                          className={`w-5 h-5 shrink-0 rounded-full grid place-items-center text-[11px] font-black ${i.done ? 'bg-[#22C55E] text-black' : 'border border-[#3A4A66] text-transparent'} ${isCoach && i.manual ? 'cursor-pointer' : 'cursor-default'}`}>✓</button>
                        <div className="min-w-0">
                          <div className={`text-[12px] font-semibold truncate ${i.done ? 'text-white' : 'text-[#B8C4D8]'}`}>{i.label}</div>
                          <div className="text-[10px] text-[#8A9AB5] truncate">{i.manual ? (isCoach ? 'tap to tick · ' : '') : ''}{i.hint}</div>
                        </div>
                        {isCoach && !i.done && onStartAssessment && (i.key === 'body_check' || i.kind === 'assessment') && (
                          <button type="button" onClick={() => onStartAssessment(i.key === 'body_check' ? ['body'] : [i.key])} className={`ml-auto shrink-0 h-7 px-2.5 rounded-md text-[11px] font-bold ${i.key === 'body_check' ? 'bg-[#A3E635] text-black' : 'border border-[#FF7A1A] text-[#FF9A4A]'}`}>{i.key === 'body_check' ? 'Run' : 'Test'}</button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {!editing && c.ready !== 'building' && onStartAssessment && c.items.some((i) => i.kind === 'assessment' && !i.done) && (
          <div className="mt-3 flex justify-end"><button type="button" onClick={() => onStartAssessment(c.items.filter((i) => i.kind === 'assessment' && !i.done).map((i) => i.key))} className="h-10 px-4 rounded-lg bg-[#FF7A1A] text-black text-sm font-bold shadow-[0_0_18px_#FF7A1A44]">Start Assessment →</button></div>
        )}
        {!editing && c.items.some((i) => i.kind === 'assessment') && <div className="mt-2"><Tag tone="muted">Assessments tick themselves when results are saved</Tag></div>}
      </Panel>
    </div>
  );
}

/** Just the Ready banner, for the top of the athlete profile. */
export function ReadyStrip({ athlete }: { athlete: AthleteRow }) {
  const c = useChecklist(athlete);
  return <ReadyBanner ready={c.ready} done={c.items.filter((i) => i.done).length} total={c.items.length} />;
}
