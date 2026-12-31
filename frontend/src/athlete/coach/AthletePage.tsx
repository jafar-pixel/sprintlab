// Coaches App · one athlete: Overview · Library · Chat · History · Plan. Everything about the
// athlete is here, one tap from the roster and back.
import { typeOf as typeOfLevel } from '../questionnaire';
import { lazy, Suspense, useEffect, useState } from 'react';
import { ClipboardList, MessageCircle, Radio } from 'lucide-react';
import type { AthleteRow, Me, Video } from '../api';
import { athleteVideos } from '../profile';
import { ProfileActions } from '../AthleteAdmin';
import { Ask } from '../Ask';
import { AnalysisTab, ProgressTab, SensorsTab } from '../WorkspaceTabs';
import { RxBanner } from '../train/MyWeek';
import { isOn } from '../train/adjust';
import type { Restrictions } from '../train/adjust';
import { metaOf } from '../train/program';
import { sessionsSince } from '../trainingData';
import { Rehab } from './Rehab';
import type { AthleteStatus } from './status';
const MyWeek = lazy(() => import('../train/MyWeek').then((m) => ({ default: m.MyWeek })));
const PlanBuilder = lazy(() => import('./PlanBuilder').then((m) => ({ default: m.PlanBuilder })));

export type ATab = 'overview' | 'library' | 'chat' | 'history' | 'plan' | 'rehab' | 'sensors';
const TABS: { id: ATab; label: string }[] = [{ id: 'overview', label: 'Overview' }, { id: 'library', label: 'Library' }, { id: 'chat', label: 'Chat' }, { id: 'history', label: 'History' }, { id: 'plan', label: 'Plan' }];
const LBL = 'font-label text-[10px] tracking-[.08em] text-[#cfe0ff] uppercase';
const LOAD = <div className="text-[13px] text-[#8ea3cf]">Loading…</div>;
const initials = (s: string) => s.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
const mondayIso = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); d.setHours(0, 0, 0, 0); return d.toISOString(); };

export function AthletePage({ me, athlete, athletes, status, view, tab, onTab, seed, refreshKey, onChanged, onAssess }: {
  me: Me; athlete: AthleteRow; athletes: AthleteRow[]; status?: AthleteStatus; view: Me | null; tab: ATab; onTab: (t: ATab) => void;
  seed: Video | null; refreshKey: number; onChanged: () => void; onAssess: (plan?: string[]) => void;
}) {
  const name = `${athlete.first_name} ${athlete.last_name}`.trim();
  const [clips, setClips] = useState<Video[]>([]);
  const [done, setDone] = useState<number | null>(null);
  const [rx, setRx] = useState<Restrictions | null>(null);
  const [clip, setClip] = useState<Video | null>(seed);
  useEffect(() => setClip(seed), [seed]);
  useEffect(() => { setRx(status?.rx ?? null); }, [status]);
  useEffect(() => {
    let on = true;
    void athleteVideos(athlete.id).then((v) => on && setClips(v)).catch(() => undefined);
    void sessionsSince(athlete.id, mondayIso()).then((r) => on && setDone(r.length)).catch(() => undefined);
    return () => { on = false; };
  }, [athlete.id, refreshKey]);
  const meta = metaOf(status?.program);
  const planned = status?.program?.plan?.weeks?.find((w) => w.week === Math.max(1, Math.floor((Date.now() - new Date((status.program?.start_date ?? '') + 'T00:00').getTime()) / (7 * 864e5)) + 1))?.sessions.filter((s) => s.blocks.length || s.kind === 'coach').length;

  return (
    <div className="flex flex-col gap-4 min-w-0">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-14 h-14 rounded-full bg-[#13214a] grid place-items-center font-metric text-[18px] font-extrabold text-white shrink-0">{initials(name)}</span>
        <div className="flex-1 min-w-[200px]">
          <div className="font-metric text-[22px] font-extrabold text-white">{name}</div>
          <div className="text-[13px] text-[#9db0d8]">{(typeOfLevel(athlete.level).type === 'adult' ? [athlete.level] : [athlete.sport, athlete.position, athlete.school, athlete.level]).filter(Boolean).join(' · ') || 'Profile not filled in yet'}</div>
        </div>
        <button type="button" onClick={() => onTab('chat')} className="h-10 px-4 rounded-xl border border-[#2D7BFF]/55 text-[13px] font-bold text-white flex items-center gap-1.5"><MessageCircle className="w-4 h-4" />Message</button>
        <button type="button" onClick={() => onAssess()} className="h-10 px-4 rounded-xl border border-[#2D7BFF]/55 text-[13px] font-bold text-white flex items-center gap-1.5"><ClipboardList className="w-4 h-4" />Assessment</button>
        <button type="button" onClick={() => onTab('plan')} className="h-10 px-4 rounded-xl bg-[#FF7A1F] text-[13px] font-bold text-white">Open plan</button>
      </div>
      <div className="flex gap-1 rounded-xl border border-[#2D7BFF]/30 bg-[#050d1f] p-1 w-max max-w-full overflow-x-auto no-scrollbars" role="tablist" aria-label={`${name}`}>
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => onTab(t.id)}
            className={`shrink-0 h-9 px-4 rounded-lg text-[13px] font-bold ${tab === t.id ? 'bg-[#13214a] text-white shadow-[inset_0_0_0_1px_#2D7BFF]' : 'text-[#9db0d8]'}`}>{t.label}</button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="flex flex-col gap-4">
          {rx && isOn(rx) ? <RxBanner rx={rx} onEdit={() => onTab('rehab')} />
            : <button type="button" onClick={() => onTab('rehab')} className="self-start h-9 px-3 rounded-xl border border-[#2D7BFF]/50 text-[13px] font-semibold text-[#cfe0ff]">Add a restriction (injury, rehab)</button>}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Tile l="This week" v={done == null ? '—' : `${done}${planned ? ` / ${planned}` : ''}`} u="workouts" />
            <Tile l="Plan" v={status?.program ? (meta.published === false ? 'Draft' : 'Published') : 'None'} u={status?.program ? `${status.program.weeks} wk` : ''} />
            <Tile l="Plan changes by athlete" v={String(status?.changes.length ?? 0)} u="this week" />
            <Tile l="Clips to review" v={String(status?.toReview ?? 0)} u="" />
          </div>
          <div className="grid lg:grid-cols-[1.3fr_1fr] gap-4">
            <div className="rounded-2xl border border-[#2D7BFF]/30 bg-[#0a1534] p-3">
              <div className={`${LBL} mb-2`}>Latest clips</div>
              {clips.length ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {clips.slice(0, 6).map((v) => (
                    <button key={v.id} type="button" onClick={() => { setClip(v); onTab('library'); }} className="rounded-xl border border-[#2D7BFF]/25 bg-[#02060f] p-2 text-left">
                      <div className="text-[12.5px] font-bold text-white truncate">{v.drill || v.title || 'Clip'}</div>
                      <div className="text-[11px] text-[#8ea3cf]">{new Date(v.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}{v.shared_with_coach_id === me.profileId && !v.coach_feedback ? ' · to review' : ''}</div>
                    </button>
                  ))}
                </div>
              ) : <div className="text-[13px] text-[#8ea3cf]">No clips yet.</div>}
            </div>
            <div className="rounded-2xl border border-[#2D7BFF]/30 bg-[#0a1534] p-3 flex flex-col gap-2">
              <div className={LBL}>Plan activity</div>
              {(meta.changes ?? []).slice(0, 5).map((c, i) => <div key={i} className="text-[12.5px] text-[#dbe7ff] border-b border-[#2D7BFF]/15 pb-1.5"><b className={c.by === 'athlete' ? 'text-[#6FA4FF]' : c.by === 'coach' ? 'text-[#FF9A4D]' : 'text-[#7ff0ff]'}>{c.by === 'athlete' ? athlete.first_name : c.by === 'coach' ? 'Coach' : 'AI'}</b> {c.text}<div className="text-[11px] text-[#8ea3cf]">{new Date(c.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</div></div>)}
              {!(meta.changes ?? []).length && <div className="text-[13px] text-[#8ea3cf]">Nothing yet.</div>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => onTab('sensors')} className="h-9 px-3 rounded-xl border border-[#2D7BFF]/40 text-[13px] text-[#cfe0ff] flex items-center gap-1.5"><Radio className="w-4 h-4" />Sensors &amp; devices</button>
            <ProfileActions me={me} athlete={athlete} athletes={athletes} onChanged={onChanged} onDeleted={onChanged} />
          </div>
        </div>
      )}
      {tab === 'library' && <AnalysisTab key={athlete.id} me={me} athlete={athlete} athletes={athletes} seed={clip} refreshKey={refreshKey} onChanged={onChanged} />}
      {tab === 'chat' && <div className="max-w-3xl"><Ask me={me} athleteId={athlete.id} docked /></div>}
      {tab === 'history' && <ProgressTab view={view} athlete={athlete} isCoach onAssess={onAssess} />}
      {tab === 'plan' && (
        <Suspense fallback={LOAD}>
          <div className="flex flex-col gap-6">
            <PlanBuilder me={me} athlete={athlete} />
            <details className="rounded-2xl border border-[#2D7BFF]/25 bg-[#050d1f] p-3">
              <summary className="cursor-pointer text-[13px] font-bold text-white">This week, day by day (what {athlete.first_name} sees)</summary>
              <div className="mt-3"><MyWeek me={me} athlete={athlete} isCoach /></div>
            </details>
          </div>
        </Suspense>
      )}
      {tab === 'rehab' && <Rehab me={me} athlete={athlete} start={rx ?? { noRun: false, noJump: false, noCut: false, noFootLoad: false, note: '', until: null }} onCancel={() => onTab('overview')} onSaved={(r) => { setRx(r); onChanged(); onTab('overview'); }} />}
      {tab === 'sensors' && <SensorsTab me={me} athlete={athlete} />}
    </div>
  );
}

function Tile({ l, v, u }: { l: string; v: string; u: string }) {
  return <div className="rounded-xl border border-[#2D7BFF]/25 bg-[#0a1534] px-3 py-2.5"><div className="text-[11.5px] text-[#9db0d8]">{l}</div><div className="font-metric text-[19px] font-extrabold text-white">{v}<span className="text-[11px] font-semibold text-[#9db0d8]"> {u}</span></div></div>;
}
