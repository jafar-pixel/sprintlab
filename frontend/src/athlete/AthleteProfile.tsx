import { FlowBanner } from './FlowBanner';
// Coach: the athlete list and one athlete's full profile — videos with their analysis,
// analysis cards, today's training, the workout plan (editable), path, Ask history and
// training history. Any of it works with or without an assessment.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { asAthlete, drillName } from './api';
import type { AthleteRow, Me, Video } from './api';
import { Ask } from './Ask';
import { CardView } from './Cards';
import { Path } from './Path';
import { PlanEditor } from './PlanEditor';
import { Record } from './Record';
import { Today } from './Today';
import { athleteVideos, loadHistory, poseDone, reportsFor } from './profile';
import type { History } from './profile';
import { cardGateNote, reportCards } from './studio';
import type { SavedReport } from './studio';
import { Btn, Card, Clip, Label, fmtDate, plural } from './ui';
import { AthleteForm, MergePanel, ProfileActions } from './AthleteAdmin';
import { ReadyStrip } from './BioBuilder';
import { Overview } from './Overview';
import { PlanBlocks, Prescribe } from './Prescribe';
import { LiveCoaching } from './LiveCoaching';
import { Reassess } from './Reassess';
import { deleteVideos, duplicateGroups, moveVideos } from './admin';

type Sub = 'overview' | 'prescribe' | 'live' | 'reassess' | 'videos' | 'today' | 'plan' | 'path' | 'ask' | 'history';

export function Athletes({ me, athletes, onOpen, onChanged, selectedId = null, newBio = 0 }: { me: Me; athletes: AthleteRow[]; onOpen: (a: AthleteRow) => void; onChanged: () => void; selectedId?: string | null; newBio?: number }) {
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (newBio) setAdding(true); }, [newBio]);
  const [showArchived, setShowArchived] = useState(false);
  const [mergeIdx, setMergeIdx] = useState<number | null>(null);
  const dups = useMemo(() => duplicateGroups(athletes.filter((a) => a.status !== 'archived')), [athletes]);
  const archivedCount = athletes.filter((a) => a.status === 'archived').length;
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return athletes
      .filter((a) => (showArchived ? a.status === 'archived' : a.status !== 'archived'))
      .filter((a) => !s || `${a.first_name} ${a.last_name} ${a.sport ?? ''}`.toLowerCase().includes(s))
      .sort((a, b) => a.first_name.localeCompare(b.first_name) || a.last_name.localeCompare(b.last_name));
  }, [athletes, q, showArchived]);
  if (adding) return <AthleteForm me={me} onCancel={() => setAdding(false)} onDone={(a) => { setAdding(false); onChanged(); if (a) onOpen(a); }} />;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search athletes" className="flex-1 h-11 rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
        <Btn onClick={() => setAdding(true)}>+ New Athlete Bio</Btn>
      </div>
      {dups.length > 0 && !showArchived && (
        <Card className="border-orange-500/30 flex flex-col gap-2">
          <div className="text-xs text-orange-300 font-semibold">{plural(dups.length, 'possible duplicate')} — same name on more than one profile</div>
          {dups.map((g, i) => (
            mergeIdx === i
              ? <MergePanel key={i} group={g} onCancel={() => setMergeIdx(null)} onDone={() => { setMergeIdx(null); onChanged(); }} />
              : (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <span className="flex-1">{g[0].first_name} {g[0].last_name} ×{g.length}</span>
                  <Btn kind="ghost" className="h-8 text-xs" onClick={() => setMergeIdx(i)}>Review & merge</Btn>
                </div>
              )
          ))}
        </Card>
      )}
      {archivedCount > 0 && (
        <button type="button" onClick={() => setShowArchived((x) => !x)} className="self-start text-[11px] text-[#8A9AB5] underline">
          {showArchived ? 'Back to active athletes' : `Show archived (${archivedCount})`}
        </button>
      )}
      {!list.length && <Card className="text-sm text-zinc-400">No athletes found.</Card>}
      {list.map((a) => (
        <button key={a.id} type="button" onClick={() => onOpen(a)} className="text-left">
          <Card className={`flex items-center gap-3 active:bg-[#111E33] hover:border-[#2A3A56] ${selectedId === a.id ? 'border-proven bg-proven/10' : ''}`}>
            <div className="w-10 h-10 rounded-full bg-proven/25 grid place-items-center font-bold text-sky-200">{a.first_name[0]}{a.last_name?.[0] ?? ''}</div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold truncate">{a.first_name} {a.last_name}</div>
              <div className="text-[11px] text-[#8A9AB5]">{[a.sport, a.position].filter(Boolean).join(' · ') || 'Athlete'}{a.profile_id ? ' · has login' : ''}{a.coach_id === me.profileId ? ' · yours' : ''}</div>
            </div>
            <span className="text-zinc-600">›</span>
          </Card>
        </button>
      ))}
    </div>
  );
}

export function AthleteProfile({ me, athlete, athletes, onBack, onAnalyze, refreshKey, onChanged, onAssess }: { me: Me; athlete: AthleteRow; athletes: AthleteRow[]; onBack: () => void; onAnalyze: (v: Video) => void; refreshKey: number; onChanged: () => void; onAssess?: (plan?: string[]) => void }) {
  const [sub, setSub] = useState<Sub>('overview');
  const [view, setView] = useState<Me | null>(null);
  useEffect(() => { void asAthlete(me, athlete).then(setView); }, [me, athlete]);
  const SUBS: { id: Sub; label: string }[] = [
    { id: 'overview', label: 'Overview' }, { id: 'videos', label: 'Videos' }, ...(me.role !== 'athlete' ? [{ id: 'prescribe' as Sub, label: 'Prescribe' }] : []), { id: 'plan', label: 'Training Plan' }, ...(me.role !== 'athlete' ? [{ id: 'live' as Sub, label: 'Live Coaching' }] : []), { id: 'reassess', label: 'Reassess' }, { id: 'today', label: 'Today' },
    { id: 'path', label: 'Path' }, { id: 'ask', label: 'Ask' }, { id: 'history', label: 'History' },
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} className="text-sm text-[#FF9A4A] font-semibold lg:hidden">‹ Athletes</button>
      </div>
      <Card className="flex items-center gap-4 p-4">
        <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#FF7A1A] to-[#E8650A] grid place-items-center text-xl font-black text-black shrink-0">{athlete.first_name[0]}{athlete.last_name?.[0] ?? ''}</div>
        <div className="flex-1 min-w-0">
          <div className="text-[22px] font-black truncate text-white leading-tight">{athlete.first_name} {athlete.last_name}</div>
          <div className="text-[13px] text-[#B8C4D8] mt-0.5">{[athlete.position, athlete.sport, athlete.level, athlete.school].filter(Boolean).join('  |  ') || 'Athlete'}{athlete.status === 'archived' ? ' · archived' : ''}</div>
        </div>
        {me.role !== 'athlete' && onAssess && <button type="button" onClick={() => onAssess(['body'])} className="hidden sm:flex h-11 px-4 rounded-lg border border-[#A3E635] text-[#C5F07A] text-[14px] font-bold items-center gap-2">Run Body Check</button>}
        {me.role !== 'athlete' && onAssess && <button type="button" onClick={() => onAssess()} className="hidden sm:flex h-11 px-5 rounded-lg bg-[#FF7A1A] text-black text-[15px] font-black items-center gap-2 shadow-[0_0_18px_#FF7A1A55]">Start Assessment →</button>}
      </Card>
      <ReadyStrip athlete={athlete} />
      <ProfileActions me={me} athlete={athlete} athletes={athletes} onChanged={onChanged} onDeleted={() => { onChanged(); onBack(); }} />
      <div className="flex gap-1 overflow-x-auto -mx-1 px-1 pb-1">
        {SUBS.map((s) => (
          <button key={s.id} type="button" onClick={() => setSub(s.id)}
            className={`shrink-0 h-10 px-5 rounded-lg text-[13px] font-semibold border ${sub === s.id ? 'border-[#FF7A1A] bg-gradient-to-b from-[#FF8A2A] to-[#E8650A] text-white shadow-[0_0_14px_#FF7A1A55]' : 'border-[#1C2A42] bg-[#0D1728] text-[#B8C4D8] hover:text-white'}`}>{s.label}</button>
        ))}
      </div>
      <FlowBanner athleteId={athlete.id} isCoach={me.role !== 'athlete'} onGo={(t) => setSub(t as Sub)} />
      {sub === 'overview' && <Overview athlete={athlete} isCoach={me.role !== 'athlete'} onAssess={onAssess} onPrescribe={() => setSub('prescribe')} />}
      {sub === 'live' && <LiveCoaching me={me} athleteId={athlete.id} athleteName={`${athlete.first_name} ${athlete.last_name}`} />}
      {sub === 'reassess' && <Reassess athleteId={athlete.id} onUpdatePlan={me.role !== 'athlete' ? () => setSub('prescribe') : undefined} onRetest={me.role !== 'athlete' && onAssess ? (plan) => onAssess(plan) : undefined} />}
      {sub === 'prescribe' && <div className="md:max-w-5xl"><Prescribe athleteId={athlete.id} onPlan={() => setSub('plan')} /></div>}
      {sub === 'videos' && <Videos me={me} athlete={athlete} athletes={athletes} onAnalyze={onAnalyze} refreshKey={refreshKey} />}
      {sub === 'today' && view && <div className="md:max-w-3xl"><Today key={athlete.id} me={view} onRecord={() => setSub('videos')} /></div>}
      {sub === 'plan' && <div className="md:max-w-5xl flex flex-col gap-3"><PlanBlocks athleteId={athlete.id} /><PlanEditor athleteId={athlete.id} /></div>}
      {sub === 'path' && view && <div className="md:max-w-3xl"><Path key={athlete.id} me={view} /></div>}
      {sub === 'ask' && view && <div className="md:max-w-3xl"><Ask key={athlete.id} me={view} docked /></div>}
      {sub === 'history' && <div className="md:max-w-4xl"><HistoryView athleteId={athlete.id} /></div>}
    </div>
  );
}

function Videos({ me, athlete, athletes, onAnalyze, refreshKey }: { me: Me; athlete: AthleteRow; athletes: AthleteRow[]; onAnalyze: (v: Video) => void; refreshKey: number }) {
  const [vids, setVids] = useState<Video[] | null>(null);
  const [reports, setReports] = useState<Record<string, SavedReport>>({});
  const [posed, setPosed] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const v = await athleteVideos(athlete.id);
      setVids(v);
      const ids = v.map((x) => x.id);
      const [r, p] = await Promise.all([reportsFor(ids), poseDone(ids)]);
      setReports(r); setPosed(p);
    } catch (e) { setErr((e as Error).message); setVids([]); }
  }, [athlete.id, me.profileId]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const latest = useMemo(() => Object.values(reports).sort((a, b) => b.created_at.localeCompare(a.created_at)), [reports]);
  const shared = (vids ?? []).filter((v) => v.shared_with_coach_id === me.profileId);

  if (adding) return <Record me={me} athletes={athletes} athleteId={athlete.id} onSaved={(v) => { setAdding(false); void load(); onAnalyze(v); }} />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Btn className="flex-1" onClick={() => setAdding(true)}>● Record / upload for {athlete.first_name}</Btn>
      </div>
      {err && <div className="text-xs text-orange-400">{err}</div>}

      {latest.length > 0 && (
        <div className="flex flex-col gap-2">
          <Label>Latest video analysis</Label>
          <div className="grid gap-2 xl:grid-cols-2">
          {latest.slice(0, 2).map((r) => {
            const v = vids?.find((x) => x.id === r.video_id);
            return (
              <Card key={r.id} className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex-1 text-xs text-zinc-400">{v ? `${v.title || drillName(v.drill)} · ${fmtDate(v.recorded_on ?? v.created_at)}` : 'Clip'} · {r.report.movement}</div>
                  {v && <Btn kind="ghost" className="h-8 text-xs" onClick={() => onAnalyze(v)}>Open</Btn>}
                </div>
                <div className="text-sm">{r.report.summary}</div>
                {cardGateNote(r.report) && <div className="text-xs text-[#8A9AB5] border-l-2 border-[#2A3A56] pl-2">{cardGateNote(r.report)}</div>}
                {reportCards(r.report).slice(0, 2).map((c) => <CardView key={c.key} c={c} compact />)}
              </Card>
            );
          })}
          </div>
        </div>
      )}

      {shared.length > 0 && <Label>Sent to you by {athlete.first_name} ({shared.length})</Label>}
      <Label>All clips {vids ? `(${vids.length})` : ''}</Label>
      {vids === null && <div className="text-sm text-[#8A9AB5]">Loading…</div>}
      {vids && !vids.length && <Card className="text-sm text-zinc-400">No clips linked to {athlete.first_name} yet. Record one, or link clips from your library below.</Card>}
      <div className="grid gap-2 xl:grid-cols-2">
      {(vids ?? []).map((v) => (
        <VideoRow key={v.id} v={v} report={reports[v.id]} posed={posed.has(v.id)} sharedToMe={v.shared_with_coach_id === me.profileId} onOpen={() => onAnalyze(v)} athletes={athletes} onChanged={() => void load()} />
      ))}
      </div>

    </div>
  );
}

function VideoRow({ v, report, posed, sharedToMe, onOpen, athletes = [], onChanged }: { v: Video; report?: SavedReport; posed: boolean; sharedToMe: boolean; onOpen: () => void; athletes?: AthleteRow[]; onChanged?: () => void }) {
  const n = report?.report.findings?.length ?? 0;
  const [manage, setManage] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const act = async (f: () => Promise<void>) => { setErr(null); try { await f(); onChanged?.(); } catch (e) { setErr((e as Error).message); } };
  return (
    <Card className="flex flex-col gap-2 p-2">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onOpen} className="flex items-center gap-3 flex-1 min-w-0 text-left">
          <Clip path={v.storage_path} controls={false} className="w-28 aspect-video rounded shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold truncate">{v.title || drillName(v.drill)}</div>
            <div className="text-[11px] text-[#8A9AB5]">{fmtDate(v.recorded_on ?? v.created_at)}{v.self_recorded ? ' · by athlete' : ''}{sharedToMe ? ' · sent to you' : ''}{v.library === 'public' ? ' · Public' : ''}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {report ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">AI analyzed · {plural(n, 'finding')}</span>
                : posed ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 text-[#FF9A4A]">Pose measured</span>
                  : <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">Not analyzed</span>}
            </div>
          </div>
        </button>
        <div className="flex flex-col gap-1 items-end">
          <button type="button" onClick={onOpen} className="text-xs text-[#FF9A4A] font-semibold">Analyze ›</button>
          <button type="button" onClick={() => setManage((m) => !m)} className="text-[11px] text-zinc-400 border border-[#1C2A42] rounded-md px-2 py-0.5">{manage ? 'Close' : 'Manage'}</button>
        </div>
      </div>
      {manage && (
        <div className="flex flex-wrap gap-1.5 items-center border-t border-[#1C2A42] pt-2">
          <select defaultValue="" onChange={(e) => { const id = e.target.value; if (id) void act(() => moveVideos([v.id], { athlete_id: id === '__none' ? null : id })); }}
            className="h-8 rounded-md bg-[#111E33] border border-[#1C2A42] px-2 text-xs">
            <option value="">Move to athlete…</option>
            <option value="__none">Unlink (coach library)</option>
            {athletes.filter((a) => a.id !== v.athlete_id).map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
          </select>
          <Btn kind="ghost" className="h-8 text-xs" onClick={() => void act(() => moveVideos([v.id], { library: v.library === 'public' ? 'private' : 'public' }))}>{v.library === 'public' ? 'Make private' : 'To Development Cloud'}</Btn>
          <Btn kind="danger" className="h-8 text-xs ml-auto" onClick={() => { if (prompt('Delete this video and its analysis for good? Type DELETE') === 'DELETE') void act(() => deleteVideos([v])); }}>Delete</Btn>
          {err && <div className="w-full text-xs text-orange-400">{err}</div>}
        </div>
      )}
    </Card>
  );
}

export function HistoryView({ athleteId }: { athleteId: string }) {
  const [h, setH] = useState<History | null>(null);
  useEffect(() => { setH(null); void loadHistory(athleteId).then(setH); }, [athleteId]);
  if (!h) return <div className="text-sm text-[#8A9AB5]">Loading…</div>;
  const asked = h.asks.filter((a) => a.role === 'user');
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-4 gap-2">
        {[['Workouts', h.workouts.length], ['Sets logged', h.sets.total], ['Questions', asked.length], ['Assessments', h.assessments.length]].map(([l, n]) => (
          <Card key={l as string} className="p-2 text-center"><div className="text-lg font-bold">{n}</div><div className="text-[10px] text-[#8A9AB5]">{l}</div></Card>
        ))}
      </div>
      <Card>
        <Label>Training</Label>
        {h.sets.total > 0 && <div className="text-xs text-zinc-400 mt-1">{h.sets.good} sets good · {h.sets.needsWork} needs work</div>}
        {!h.workouts.length ? <div className="text-sm text-[#8A9AB5] mt-1">No workouts logged yet.</div> : (
          <ul className="mt-2 flex flex-col gap-1.5">
            {h.workouts.map((w, i) => (
              <li key={i} className="text-xs flex gap-2">
                <span className="text-[#8A9AB5] w-16 shrink-0">{fmtDate(w.completed_at)}</span>
                <span className="flex-1">Week {w.week} · {w.session_key}{w.notes ? ` — ${w.notes}` : ''}</span>
                {w.rpe != null && <span className="text-orange-300">RPE {w.rpe}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {h.sensors.length > 0 && (
        <Card>
          <Label>Heart rate & motion</Label>
          <ul className="mt-2 flex flex-col gap-1.5">
            {h.sensors.map((s, i) => (
              <li key={i} className="text-xs flex gap-2">
                <span className="text-[#8A9AB5] w-16 shrink-0">{fmtDate(s.created_at)}</span>
                <span className="flex-1">{s.hr?.avg ? `avg ${s.hr.avg} bpm, max ${s.hr.max}` : ''}{s.motion?.steps ? ` · ${s.motion.steps} steps` : ''}{s.motion?.reps?.length ? ` · ${s.motion.reps.length} reps${s.motion.reps.some((r) => r.step_rate) ? `, best ${Math.max(...s.motion.reps.map((r) => r.step_rate ?? 0))} steps/min` : ''}${s.motion.reps.some((r) => r.tired) ? `, ${s.motion.reps.filter((r) => r.tired).length} below their best` : ''}` : ''}{s.motion?.back?.trunk_lean_deg != null ? ` · trunk lean ${s.motion.back.trunk_lean_deg}°` : ''}</span>
                <span className="text-[#8A9AB5]">{s.devices.join(', ')}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        <Label>Ask history</Label>
        {!h.asks.length ? <div className="text-sm text-[#8A9AB5] mt-1">No questions yet.</div> : (
          <ul className="mt-2 flex flex-col gap-2">
            {[...h.asks].reverse().slice(-30).map((m, i) => (
              <li key={i} className={`text-xs rounded-lg px-2 py-1.5 ${m.role === 'user' ? 'bg-proven/15 text-sky-100' : 'bg-[#111E33] text-zinc-300'}`}>
                <span className="text-[10px] text-[#8A9AB5]">{fmtDate(m.created_at)} · {m.role === 'user' ? 'asked' : 'PROVEN Coach'}{m.mode ? ` · ${m.mode}` : ''}</span>
                <div className="whitespace-pre-wrap line-clamp-4">{m.content}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <Label>Learning (cards the athlete has)</Label>
        {!h.cards.length ? <div className="text-sm text-[#8A9AB5] mt-1">No cards yet.</div> : (
          <ul className="mt-2 flex flex-col gap-1">
            {h.cards.map((c) => (
              <li key={c.key} className="text-xs flex gap-2">
                <span className="text-[#8A9AB5] w-16 shrink-0">{fmtDate(c.updated_at)}</span>
                <span className="flex-1">{c.card.title}{c.card.subtitle ? <span className="text-[#8A9AB5]"> — {c.card.subtitle}</span> : null}</span>
                <span className="text-[10px] text-[#8A9AB5]">{c.kind}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
