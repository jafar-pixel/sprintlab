// Video Analysis workspace: clips navigator · video canvas (real clip, overlays, playback, compare)
// · Analysis inspector (Metrics, AI findings, Notes, Tracking, Calibration) · frame timeline.
// All the analysis itself is the existing Studio; this places its parts in the docks.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Circle, Maximize2, Trash2, Upload } from 'lucide-react';
import { deleteLabel, deleteQuestion, removeClip } from './clips';
import { clipName, drillName, listVideos, uploadVideo } from '../api';
import type { AthleteRow, Me, Video } from '../api';
import { Studio } from '../Studio';
import type { StudioParts } from '../Studio';
import { Guard } from '../Guard';
import { MapAthlete } from '../../proven/testMaps';
import { fmtDate } from '../ui';
import { GRADE_TEXT } from '../lanecal';
import { DockLayout, SMALLCAPS, Tabs } from './DockLayout';
import type { Dock } from './layout';
import { ClipThumb, FrameStrip } from './media';

type ITab = 'metrics' | 'findings' | 'notes' | 'tracking' | 'calibration';
const nameOf = (a?: AthleteRow | null) => (a ? `${a.first_name} ${a.last_name}`.trim() : '');

export function VideoWorkspace({ me, athletes, athlete, dock, set, narrow, focus, onFocus, clip, onClip, refreshKey, onChanged, onAthleteCreated, onRecord, onPlan }: {
  me: Me; athletes: AthleteRow[]; athlete: AthleteRow | null; dock: Dock; set: (p: Partial<Dock>) => void; narrow: boolean; focus: boolean; onFocus: () => void;
  clip: Video | null; onClip: (v: Video | null) => void; refreshKey: number; onChanged: () => void; onAthleteCreated: () => void; onRecord: () => void; onPlan: (athleteId: string | null) => void;
}) {
  const [clips, setClips] = useState<Video[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { let on = true; listVideos(me, 'all').then((v) => on && setClips(v)).catch((e) => { if (on) { setErr((e as Error).message); setClips([]); } }); return () => { on = false; }; }, [me, refreshKey, tick]);
  const remove = async (v: Video) => {
    if (!confirm(deleteQuestion(v))) return;
    try { const r = await removeClip(v); if (r === 'deleted' && clip?.id === v.id) onClip(null); setTick((x) => x + 1); onChanged(); } catch (e) { setErr((e as Error).message); }
  };
  // Upload straight from the device: no athlete, test or form first. Whose clip it is gets chosen in the player.
  const fileIn = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    try {
      const day = f.lastModified ? new Date(f.lastModified).toISOString().slice(0, 10) : null;
      const v = await uploadVideo(me, { blob: f, drill: '', title: '', library: 'private', shareWith: null, view: '', recorded: false, athleteId: null, recordedOn: day }, setUploading);
      setTick((x) => x + 1); onChanged(); onClip(v);
    } catch (e) { setErr((e as Error).message); } finally { setUploading(null); }
  };
  const onUpload = () => fileIn.current?.click();
  const left = { title: 'Clips', body: <><input ref={fileIn} type="file" accept="video/*" className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
    <ClipList clips={clips} athletes={athletes} athlete={athlete} selected={clip?.id ?? null} onPick={onClip} onRecord={onRecord} onUpload={onUpload} uploading={uploading} onDelete={(v) => void remove(v)} err={err} /></> };

  if (!clip) {
    return (
      <DockLayout dock={dock} set={set} narrow={narrow} focus={focus} left={left}>
        {narrow ? (
          <div className="h-full overflow-y-auto p-3 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <h1 className="flex-1 text-[20px] font-bold text-white truncate">{athlete ? nameOf(athlete) : 'Clips'}</h1>
            </div>
            {left.body}
          </div>
        ) : (
        <div className="h-full grid place-items-center p-6">
          <div className="max-w-sm text-center flex flex-col items-center gap-3">
            <div className="text-[18px] font-bold text-white">{athlete ? `Pick a clip of ${nameOf(athlete)}` : 'Pick a clip'}</div>
            <div className="text-[13px] text-[#9CB0CD]">Upload or record a clip, then add it to any athlete or make a new one.</div>
            <div className="flex gap-2">
              <button type="button" onClick={onRecord} className="h-10 px-4 rounded-md bg-[#FF842B] text-[#10131A] text-[13px] font-bold flex items-center gap-2"><Circle className="w-3 h-3 fill-current" />Record</button>
              <button type="button" onClick={onUpload} disabled={!!uploading} className="h-10 px-4 rounded-md border border-[#26354B] text-[13px] font-semibold text-[#E3EAF6] flex items-center gap-2 disabled:opacity-50"><Upload className="w-4 h-4" />{uploading ?? 'Upload'}</button>
              {!dock.left && <button type="button" onClick={() => set({ left: true })} className="h-10 px-4 rounded-md border border-[#26354B] text-[13px] font-semibold text-[#E3EAF6]">Show clips</button>}
            </div>
          </div>
        </div>
        )}
      </DockLayout>
    );
  }
  const owner = athletes.find((a) => a.id === clip.athlete_id) ?? null;
  return (
    <MapAthlete.Provider value={clip.athlete_id ?? null}>
      <Guard key={clip.id} onBack={() => onClip(null)}>
        <Studio key={clip.id} me={me} video={clip} athletes={athletes} onClose={() => onClip(null)} onChanged={onChanged} onAthleteCreated={onAthleteCreated}
          workspace={(p) => <Placed p={p} owner={owner} athletes={athletes} dock={dock} set={set} narrow={narrow} focus={focus} onFocus={onFocus} left={left} onPlan={onPlan} clip={clip} onDelete={() => void remove(clip)} />} />
      </Guard>
    </MapAthlete.Provider>
  );
}

function Placed({ p, owner, athletes, dock, set, narrow, focus, onFocus, left, onPlan, clip, onDelete }: {
  p: StudioParts; owner: AthleteRow | null; athletes: AthleteRow[]; dock: Dock; set: (x: Partial<Dock>) => void; narrow: boolean; focus: boolean; onFocus: () => void;
  left: { title: string; body: React.ReactNode }; onPlan: (id: string | null) => void; clip: Video; onDelete: () => void;
}) {
  const [tab, setTab] = useState<ITab>('metrics');
  const [bottomView, setBottomView] = useState<'frames' | 'events'>('frames');
  const who = athletes.find((a) => a.id === p.athleteId) ?? owner;
  const stageBox = useRef<HTMLDivElement>(null);
  const [stageH, setStageH] = useState(360);
  useEffect(() => {
    const el = stageBox.current; if (!el) return;
    const ro = new ResizeObserver(() => setStageH(Math.max(180, el.clientHeight)));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const right = {
    title: 'Analysis inspector',
    body: (
      <div className="flex flex-col gap-3">
        <Tabs value={tab} onChange={setTab} tabs={[['metrics', 'Metrics'], ['findings', `AI findings${p.findingsCount ? ` ${p.findingsCount}` : ''}`], ['notes', `Notes${p.notesCount ? ` ${p.notesCount}` : ''}`], ['tracking', 'Tracking'], ['calibration', 'Calibration']]} />
        {tab === 'metrics' && <MetricsPanel p={p} onFindings={() => setTab('findings')} onPlan={() => onPlan(p.athleteId)} />}
        {tab === 'findings' && <div className="flex flex-col gap-3 [&_*]:max-w-full">{p.aiCard}{p.findingsEl}{p.aiEl}{p.nextSteps}</div>}
        {tab === 'notes' && <div className="flex flex-col gap-2">{p.notesEl}</div>}
        {tab === 'tracking' && <div className="flex flex-col gap-3">{p.peopleEl}{p.hasTrack ? <>{p.strideEl}{p.stepsTableEl}</> : p.noTrackMeasure}</div>}
        {tab === 'calibration' && <div className="flex flex-col gap-3">{p.sprintTimingCard}{p.hasTrack ? <>{p.testEl}{p.zonesEl}{p.numbersEl}</> : p.noTrackMeasure}</div>}
      </div>
    ),
  };

  const bottomTitle = (
    <>
      <span>{bottomView === 'frames' ? (p.running ? 'Frames · foot contacts' : 'Frames') : (p.running ? 'Events · speed' : 'Events')}</span>
      <span className="flex gap-1 normal-case tracking-normal">
        {(['frames', 'events'] as const).map((v) => (
          <button key={v} type="button" onClick={() => setBottomView(v)} className={`h-6 px-2 rounded text-[11px] font-semibold ${bottomView === v ? 'bg-[#35281E] text-[#FFAB6B]' : 'text-[#9CB0CD] hover:bg-[#182A43]'}`}>{v === 'frames' ? 'Frames' : 'Events'}</button>
        ))}
      </span>
    </>
  );
  const bottom = bottomView === 'frames'
    ? <FrameStrip url={p.url} dur={p.dur} t={p.t} fps={p.fps} steps={p.allSteps} onJump={p.jump} follow={p.follow} />
    : p.timelineEl;

  const sub = [who?.sport, who?.position, fmtDate(clip.recorded_on ?? clip.created_at)].filter(Boolean).join(' · ');
  return (
    <DockLayout dock={dock} set={set} narrow={narrow} focus={focus} left={left} right={right} bottom={bottom} bottomTitle={bottomTitle}>
      {p.labEl}
      <div className={`h-full flex flex-col min-h-0 gap-2.5 p-3 md:p-4 ${narrow ? 'overflow-y-auto' : ''}`}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[20px] leading-tight font-bold text-white truncate">{nameOf(who) || 'No athlete on this clip'}</h1>
            <div className="flex items-center gap-1.5 text-[12px] text-[#9CB0CD] min-w-0"><span className="truncate">{sub}</span><span>·</span>{p.titleEl}</div>
          </div>
          <button type="button" onClick={onFocus} className="h-8 px-3 rounded-md border border-[#26354B] text-[12px] font-semibold text-[#C8D6EA] hover:bg-[#182A43] flex items-center gap-1.5"><Maximize2 className="w-3.5 h-3.5" />{focus ? 'Restore' : 'Focus'}</button>
        </div>
        {p.newAthEl}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">{p.toolsRail}<span className="flex-1" /><div className="flex items-center gap-1.5">{p.actionsEl}<button type="button" onClick={onDelete} title={deleteLabel(clip)} aria-label={deleteLabel(clip)} className="h-9 w-9 rounded-md border border-[#26354B] grid place-items-center text-[#C8D6EA] hover:bg-[#3A1F24] hover:border-[#8A3B45] hover:text-[#FF9AA5]"><Trash2 className="w-4 h-4" /></button></div></div>
        {p.drawBar}{p.moreBar}
        {narrow
          ? <div className="shrink-0 min-w-0 flex items-center [&>div]:w-full" style={{ ['--stage-h' as string]: dock.bottom ? 'max(240px, calc(100dvh - 550px))' : 'max(320px, calc(100dvh - 380px))' }}>{p.stageEl}</div>
          : <div ref={stageBox} className="flex-1 min-h-[180px] min-w-0 flex items-center [&>div]:w-full" style={{ ['--stage-h' as string]: `${stageH}px` }}>{p.stageEl}</div>}
        {p.compareBar}{p.poseMsgEl}
        <div className="rounded-md bg-[#14233A] px-2 py-1">{p.playbackEl}</div>
        {p.choicesEl}{p.errEl}
      </div>
    </DockLayout>
  );
}

type Status = 'Verified' | 'Estimated' | 'Unavailable';
const TONE: Record<Status, string> = { Verified: '#3CE8B2', Estimated: '#E3B85F', Unavailable: '#9CB0CD' };

function MetricsPanel({ p, onFindings, onPlan }: { p: StudioParts; onFindings: () => void; onPlan: () => void }) {
  const n = p.numbers;
  const frameMs = 1000 / (p.fps || 30);
  const laneOk = p.calibrated && (p.laneGrade === 'excellent' || p.laneGrade === 'good') && !p.follows;
  const fmt = (x: number | undefined, d = 0) => (x == null || !Number.isFinite(x) ? null : d ? x.toFixed(d) : String(Math.round(x)));
  const rows: { label: string; value: string | null; unit: string; status: Status; why?: string }[] = useMemo(() => {
    const pose = (label: string, x: number | undefined, unit: string, d = 0, why?: string) => {
      const v = p.hasTrack ? fmt(x, d) : null;
      return { label, value: v, unit, status: (v == null ? 'Unavailable' : 'Estimated') as Status, why: v == null ? (p.hasTrack ? 'Not found in this clip' : 'Run pose to measure') : why };
    };
    const dist = (label: string, x: number | undefined, unit: string, d = 2) => {
      const v = fmt(x, d);
      if (v == null) return { label, value: null, unit, status: 'Unavailable' as Status, why: p.follows ? 'Camera follows the runner' : 'Needs the lane set' };
      return { label, value: v, unit, status: (laneOk ? 'Verified' : 'Estimated') as Status, why: laneOk ? `Lane: ${p.lanes} cones` : p.scaleSource === 'height' ? 'Scaled from height' : 'Lane not checked' };
    };
    const mv = p.movement;
    if (mv.kind === 'upper' && mv.shoulder) {
      const sh = mv.shoulder, est = 'Estimated' as Status;
      const plane = sh.view === 'front' ? 'Filmed from the front: arm raised out to the side' : 'Filmed from the side: arm raised forward';
      return [
        { label: 'Left arm, highest', value: String(Math.round(sh.left)), unit: '°', status: est, why: plane },
        { label: 'Right arm, highest', value: String(Math.round(sh.right)), unit: '°', status: est },
        { label: 'Left-right difference', value: String(Math.round(sh.diff)), unit: '°', status: est },
        { label: 'Trunk lean at the top', value: sh.trunkAtPeak.toFixed(1), unit: '°', status: est, why: 'Leaning the trunk adds range the shoulder did not make' },
        { label: 'Raises', value: String(sh.raises), unit: '', status: est },
      ];
    }
    if (!p.running) return [pose('Trunk lean', n.trunk_lean_deg, '°', 1), pose('L-R knee difference', n.knee_asym_pct, '%', 1)];
    return [
      pose('Step rate', n.step_rate_hz, '/s', 2),
      pose('Ground contact', n.contact_ms, 'ms', 0, `Each frame is ${frameMs.toFixed(0)} ms at ${p.fps} fps: can be off by a frame at touchdown and at toe-off`),
      { label: 'Steps', value: p.hasTrack && p.stride?.count ? String(p.stride.count) : null, unit: '', status: (!p.hasTrack || !p.stride?.count ? 'Unavailable' : p.manualSteps ? 'Verified' : 'Estimated') as Status, why: p.manualSteps ? 'Marked by the coach' : p.trackedFrom != null && p.trackedFrom > 0.5 ? `Athlete tracked from ${p.trackedFrom.toFixed(1)} s: steps before that are not counted` : undefined },
      pose('Trunk lean', n.trunk_lean_deg, '°', 1),
      pose('L-R knee difference', n.knee_asym_pct, '%', 1),
      dist('Step length', n.step_length_m, 'm'),
      dist('Speed (step × rate)', n.speed_from_steps_ms, 'm/s'),
    ];
  }, [p.movement, p.running, p.trackedFrom, n, p.hasTrack, p.stride, p.manualSteps, p.fps, frameMs, laneOk, p.lanes, p.follows, p.scaleSource]);

  const contacts = p.steps.filter((s) => s.contactMs != null);
  const maxC = Math.max(1, ...contacts.map((s) => s.contactMs!));
  const tracked = fmt(n.tracked_pct, 0);
  const calText = !p.running ? '' : p.calibrated && p.laneGrade ? `Lane · ${GRADE_TEXT[p.laneGrade as keyof typeof GRADE_TEXT] ?? p.laneGrade}` : p.scaleSource === 'height' && p.heightM ? `Scaled from height ${p.heightM.toFixed(2)} m (estimate)` : 'Calibration not set';
  return (
    <div className="flex flex-col">
      {rows.map((r) => (
        <div key={r.label} className="py-2.5 border-b border-[#26354B]">
          <div className="flex items-center gap-2">
            <span className="flex-1 text-[12px] text-[#C8D6EA]">{r.label}</span>
            <span className="text-[10px] font-bold uppercase tracking-[.06em]" style={{ color: TONE[r.status] }}>{r.status}</span>
          </div>
          <div className="text-[24px] leading-tight font-bold tabular-nums text-white">{r.value ?? '—'}{r.value != null && r.unit && <span className="text-[14px] font-semibold text-[#C8D6EA]"> {r.unit}</span>}</div>
          {r.why && <div className="text-[11px] text-[#9CB0CD] leading-snug">{r.why}</div>}
        </div>
      ))}
      {p.hasTrack && <div className="pt-2.5 text-[12px] text-[#C8D6EA]">Movement seen: <b className="text-white">{p.movement.label}</b></div>}
      {p.running && <><div className={`${SMALLCAPS} mt-4`}>Contact time by step</div>
      {contacts.length ? (
        <div className="flex items-end gap-1 h-24 mt-2 border-b border-[#26354B]" aria-label="Contact time for each step">
          {contacts.map((s) => (
            <button key={`${s.t}-${s.side}`} type="button" onClick={() => p.jump(s.t)} title={`${s.side} · ${s.contactMs} ms · ${s.t.toFixed(2)} s`}
              className="flex-1 min-w-[4px] rounded-t-sm" style={{ height: `${(100 * s.contactMs!) / maxC}%`, background: s.side === 'L' ? '#FF842B' : '#37C9FF' }} />
          ))}
        </div>
      ) : <div className="text-[12px] text-[#9CB0CD] mt-1">{p.hasTrack ? 'No contacts measured in this clip.' : 'Run pose to measure contacts.'}</div>}
      {contacts.length > 0 && <div className="flex gap-3 mt-1 text-[11px] text-[#9CB0CD]"><span><i className="inline-block w-2 h-2 rounded-full bg-[#FF842B] mr-1" />Left</span><span><i className="inline-block w-2 h-2 rounded-full bg-[#37C9FF] mr-1" />Right</span></div>}</>}
      <div className="mt-4 text-[12px] leading-relaxed">
        <div style={{ color: tracked != null && +tracked >= 90 ? '#3CE8B2' : '#E3B85F' }}>{p.hasTrack ? `Tracking: ${tracked ?? '—'}% of frames` : 'Tracking: pose not run'}</div>
        <div className="text-[#9CB0CD]">{calText}</div>
        <div className="text-[#9CB0CD]">{Math.round(p.fps)} fps · pose {p.poseModel ?? '—'}</div>
      </div>
      {!p.hasTrack && <button type="button" onClick={p.runPose} className="mt-3 h-10 rounded-md bg-[#37C9FF] text-[#06121F] text-[13px] font-bold">Run pose</button>}
      <button type="button" onClick={onFindings} className="mt-3 h-10 rounded-md border border-[#26354B] text-[13px] font-semibold text-[#E3EAF6] hover:bg-[#182A43]">Review findings</button>
      <button type="button" onClick={onPlan} disabled={!p.athleteId} className="mt-2 h-10 rounded-md bg-[#35281E] border border-[#805029] text-[13px] font-bold text-[#FFAB6B] disabled:opacity-40">Build training plan</button>
    </div>
  );
}

function ClipList({ clips, athletes, athlete, selected, onPick, onRecord, onUpload, uploading, onDelete, err }: { clips: Video[] | null; athletes: AthleteRow[]; athlete: AthleteRow | null; selected: string | null; onPick: (v: Video) => void; onRecord: () => void; onUpload: () => void; uploading: string | null; onDelete: (v: Video) => void; err: string | null }) {
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<'all' | 'athlete' | 'none'>(athlete ? 'athlete' : 'all');
  useEffect(() => { if (athlete) setScope('athlete'); }, [athlete]);
  const byId = useMemo(() => new Map(athletes.map((a) => [a.id, a])), [athletes]);
  const list = (clips ?? []).filter((v) => {
    if (scope === 'athlete' && athlete && v.athlete_id !== athlete.id) return false;
    if (scope === 'none' && v.athlete_id) return false;
    const hay = `${v.title ?? ''} ${drillName(v.drill)} ${nameOf(byId.get(v.athlete_id ?? ''))}`.toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1.5">
        <button type="button" onClick={onRecord} className="flex-1 h-9 rounded-md bg-[#FF842B] text-[#10131A] text-[12px] font-bold flex items-center justify-center gap-1.5"><Circle className="w-2.5 h-2.5 fill-current" />Record</button>
        <button type="button" onClick={onUpload} disabled={!!uploading} title="Upload a clip" aria-label="Upload a clip" className="w-9 h-9 rounded-md border border-[#26354B] grid place-items-center text-[#C8D6EA] hover:bg-[#182A43] disabled:opacity-50"><Upload className="w-4 h-4" /></button>
      </div>
      {uploading && <div className="text-[12px] text-[#37C9FF]">{uploading}</div>}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search clips…" aria-label="Search clips" className="h-9 rounded-md bg-[#0A1322] border border-[#26354B] px-2.5 text-[13px] text-white placeholder:text-[#6F84AD]" />
      <div className="flex flex-wrap gap-1">
        {athlete && <Chip on={scope === 'athlete'} onClick={() => setScope('athlete')}>{athlete.first_name}</Chip>}
        <Chip on={scope === 'all'} onClick={() => setScope('all')}>All</Chip>
        <Chip on={scope === 'none'} onClick={() => setScope('none')}>No athlete</Chip>
      </div>
      {err && <div className="text-[12px] text-[#E3B85F]">{err}</div>}
      {clips == null && <div className="text-[12px] text-[#9CB0CD]">Loading clips…</div>}
      {clips != null && !list.length && <div className="text-[12px] text-[#9CB0CD]">No clips here.</div>}
      {list.map((v) => (
        <div key={v.id} className={`group flex items-center rounded-md border ${v.id === selected ? 'border-[#805029] bg-[#35281E]' : 'border-transparent hover:bg-[#182A43]'}`}>
        <button type="button" onClick={() => onPick(v)} aria-current={v.id === selected} className="flex-1 min-w-0 flex items-center gap-2 p-1.5 text-left">
          <ClipThumb path={v.storage_path} className="w-16 h-10 rounded shrink-0" />
          <span className="min-w-0 flex-1">
            <b className="block text-[12.5px] text-white truncate">{clipName(v.title, v.drill)}</b>
            <span className="block text-[11px] text-[#9CB0CD] truncate">{nameOf(byId.get(v.athlete_id ?? '')) || 'No athlete'} · {fmtDate(v.recorded_on ?? v.created_at)}{v.library === 'public' ? ' · Public' : ''}</span>
          </span>
        </button>
        <button type="button" onClick={() => onDelete(v)} title={deleteLabel(v)} aria-label={`${deleteLabel(v)}: ${clipName(v.title, v.drill)}`}
          className="shrink-0 w-8 h-8 mr-1 rounded grid place-items-center text-[#9CB0CD] opacity-60 group-hover:opacity-100 focus:opacity-100 hover:text-[#FF9AA5] hover:bg-[#3A1F24]"><Trash2 className="w-4 h-4" /></button>
        </div>
      ))}
    </div>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={`h-7 px-2.5 rounded-md border text-[11.5px] font-semibold ${on ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA] hover:bg-[#182A43]'}`}>{children}</button>;
}
