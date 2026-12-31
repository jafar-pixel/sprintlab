// PROVEN Command Center — the Coaches App. One fixed full-screen workspace: top bar with the five
// workspaces, toolbar (Navigator · Inspector · Timeline · Search · Record · Focus · Reset), icon rail,
// docks around the canvas, status line. The page itself never scrolls; each panel scrolls on its own.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, CalendarRange, Pencil, Circle, Dumbbell, LayoutDashboard, Maximize2, Minimize2, PanelBottom, PanelLeft, PanelRight, Plus, RotateCcw, Search, Timer, UserPlus, Video as VideoIcon, X } from 'lucide-react';
import { ProvenLockup } from '../../proven/brand/ProvenLogo';
import { MapAthlete } from '../../proven/testMaps';
import { asAthlete, listMyAthletes, signOut } from '../api';
import type { AthleteRow, Me, Video } from '../api';
import { AthleteForm } from '../AthleteAdmin';
import { Guard } from '../Guard';
import { QuestionnaireCard } from '../Questionnaire';
import { Record } from '../Record';
import { MediaUpload } from '../lab/MediaUpload';
import { AthletePage } from '../coach/AthletePage';
import type { ATab } from '../coach/AthletePage';
import { chipOf, loadStatuses, TONE } from '../coach/status';
import type { AthleteStatus } from '../coach/status';
import { isOn } from '../train/adjust';
import { DockLayout, SMALLCAPS } from './DockLayout';
import { useDock, useNarrow } from './layout';
import type { WorkspaceId } from './layout';
import { VideoWorkspace, Chip } from './VideoWorkspace';
import { AthleteIntel } from './AthleteIntel';
import { ProfileEditor } from './ProfileEditor';
import { PlanWorkspace } from './PlanWorkspace';
const ExerciseLab = lazy(() => import('../lab/ExerciseLab').then((m) => ({ default: m.ExerciseLab })));
const LabView = lazy(() => import('../LabView'));

declare const __BUILD__: string;
const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
const WS: { id: WorkspaceId; label: string; icon: React.ReactNode }[] = [
  { id: 'intelligence', label: 'Athlete Intelligence', icon: <LayoutDashboard className="w-5 h-5" /> },
  { id: 'analysis', label: 'Video Analysis', icon: <VideoIcon className="w-5 h-5" /> },
  { id: 'plan', label: 'Training Plan', icon: <CalendarRange className="w-5 h-5" /> },
  { id: 'lab', label: 'Exercise Lab', icon: <Dumbbell className="w-5 h-5" /> },
  { id: 'assessment', label: 'Live Assessment', icon: <Timer className="w-5 h-5" /> },
];
const nameOf = (a: AthleteRow) => `${a.first_name} ${a.last_name}`.trim();
const initials = (s: string) => s.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
const LOAD = <div className="p-4 text-[13px] text-[#9CB0CD]">Loading…</div>;
const WS_KEY = 'proven-cc-ws';

export function CommandCenter({ me }: { me: Me }) {
  const [ws, setWs] = useState<WorkspaceId>(() => { try { const w = localStorage.getItem(WS_KEY) as WorkspaceId | null; if (w && WS.some((x) => x.id === w)) return w; } catch { /* storage unavailable */ } return 'analysis'; });
  const narrow = useNarrow();
  const { dock, set, reset } = useDock(me.profileId, ws, narrow);
  const [focus, setFocus] = useState(false);
  const [athletes, setAthletes] = useState<AthleteRow[]>([]);
  const [status, setStatus] = useState<Record<string, AthleteStatus>>({});
  const [athlete, setAthlete] = useState<AthleteRow | null>(null);
  const [view, setView] = useState<Me | null>(null);
  const [clip, setClip] = useState<Video | null>(null);
  const [palette, setPalette] = useState(false);
  const [rec, setRec] = useState<false | true | { key: string; name: string }>(false);
  const [newAthlete, setNewAthlete] = useState(false);
  const [adding, setAdding] = useState(false);
  const [assess, setAssess] = useState<{ plan?: string[] } | null>(null);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState<AthleteRow | null>(null);
  const [intelTab, setIntelTab] = useState<'overview' | 'chat' | 'history' | 'rehab' | 'plan'>('overview');
  const [refresh, setRefresh] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const go = (w: WorkspaceId) => { setWs(w); setFocus(false); try { localStorage.setItem(WS_KEY, w); } catch { /* storage unavailable */ } };
  const reload = useCallback(() => {
    listMyAthletes().then((list) => {
      const live = list.filter((a) => a.status !== 'archived');
      setAthletes(live);
      setAthlete((cur) => (cur ? live.find((a) => a.id === cur.id) ?? null : null));
      void loadStatuses(live, me.profileId).then(setStatus).catch(() => undefined);
    }).catch((e) => setErr((e as Error).message));
  }, [me.profileId]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { if (!athlete) { setView(null); return; } let on = true; void asAthlete(me, athlete).then((v) => on && setView(v)); return () => { on = false; }; }, [me, athlete]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); }
      if (e.key === 'Escape') { setPalette(false); setMenu(false); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  const changed = () => { setRefresh((r) => r + 1); reload(); };
  // Switching athlete leaves another athlete's clip behind: the Video workspace then shows this athlete's clips.
  const chooseAthlete = (a: AthleteRow) => { setAthlete(a); setClip((c) => (c && c.athlete_id !== a.id ? null : c)); };
  const pickAthlete = (a: AthleteRow) => { chooseAthlete(a); if (narrow) set({ left: false }); };

  const roster = { title: ws === 'assessment' ? 'Athlete queue' : 'Athletes', body: <Roster athletes={athletes} status={status} selected={athlete?.id ?? null} onPick={pickAthlete} onNew={() => setNewAthlete(true)} onEdit={setEditing} /> };
  const context = [WS.find((w) => w.id === ws)?.label, ws === 'analysis' ? (clip ? clip.title || 'Clip' : 'No clip') : athlete ? nameOf(athlete) : 'No athlete'].filter(Boolean).join(' · ');
  const hasBottom = (ws === 'analysis' && !!clip) || (ws === 'plan' && !!athlete);
  const hasRight = ws === 'intelligence' || ws === 'plan' ? !!athlete : ws === 'analysis' ? !!clip : false;

  let work: React.ReactNode;
  if (ws === 'analysis') {
    work = <VideoWorkspace me={me} athletes={athletes} athlete={athlete} dock={dock} set={set} narrow={narrow} focus={focus} onFocus={() => setFocus((f) => !f)}
      clip={clip} onClip={(v) => { setClip(v); if (v?.athlete_id) { const a = athletes.find((x) => x.id === v.athlete_id); if (a) setAthlete(a); } if (narrow) set({ left: false }); }}
      refreshKey={refresh} onChanged={changed} onAthleteCreated={reload} onRecord={() => setRec(true)} onPlan={(id) => { const a = athletes.find((x) => x.id === id); if (a) chooseAthlete(a); go('plan'); }} />;
  } else if (ws === 'intelligence') {
    work = (
      <DockLayout dock={dock} set={set} narrow={narrow} focus={focus} left={roster}
        right={athlete ? { title: 'Development inspector', body: <DevInspector me={me} a={athlete} s={status[athlete.id]} onGo={go} onAssess={() => setAssess({})} onTab={() => setIntelTab('rehab')} onEdit={() => setEditing(athlete)} onFilm={(t) => setRec(t)} refreshKey={refresh} /> } : null}>
        {athlete ? (
          <div className="flex flex-col min-h-0">
            <div role="tablist" className="flex gap-1 px-3 md:px-4 pt-3">
              {([['overview', 'Overview'], ['chat', 'Chat'], ['history', 'History'], ['rehab', 'Rehab'], ['plan', 'Plan']] as const).map(([k, l]) => (
                <button key={k} type="button" role="tab" aria-selected={intelTab === k} onClick={() => (k === 'plan' ? go('plan') : setIntelTab(k))}
                  className={`h-8 px-3 rounded-md border text-[12px] font-semibold ${intelTab === k ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA] hover:bg-[#182A43]'}`}>{l}</button>
              ))}
            </div>
            {intelTab === 'overview' ? <AthleteIntel athlete={athlete} refreshKey={refresh} onEdit={() => setEditing(athlete)} onOpenClip={(v) => { setClip(v); go('analysis'); }} />
              : <div className="p-3 md:p-4"><MapAthlete.Provider value={athlete.id}>
                <AthletePage key={athlete.id} me={me} athlete={athlete} athletes={athletes} status={status[athlete.id]} view={view} tab={intelTab} onTab={(t) => setIntelTab(t === 'library' || t === 'sensors' ? 'overview' : t)} seed={null} refreshKey={refresh} onChanged={changed} onAssess={(plan) => setAssess({ plan })} />
              </MapAthlete.Provider></div>}
          </div>
        ) : <Empty title="Pick an athlete" text="Choose an athlete in the Athletes panel, or make a new one." action={<button type="button" onClick={() => setNewAthlete(true)} className={PRIMARY}><UserPlus className="w-4 h-4" />New athlete</button>} />}
      </DockLayout>
    );
  } else if (ws === 'plan') {
    work = <PlanWorkspace me={me} athlete={athlete} dock={dock} set={set} narrow={narrow} focus={focus} left={roster} />;
  } else if (ws === 'lab') {
    work = (
      <DockLayout dock={dock} set={set} narrow={narrow} focus={focus} left={roster}>
        <div className="p-3 md:p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2"><h1 className="flex-1 text-[20px] font-bold text-white">Exercise Lab</h1>
            <button type="button" onClick={() => setAdding(true)} className={GHOST}><Plus className="w-4 h-4" />Add exercise or demo</button></div>
          {athlete ? <MapAthlete.Provider value={athlete.id}><Suspense fallback={LOAD}><ExerciseLab me={view ?? me} athlete={athlete} isCoach /></Suspense></MapAthlete.Provider>
            : <div className="text-[13px] text-[#9CB0CD]">Pick an athlete in the panel to see the lab for them.</div>}
        </div>
      </DockLayout>
    );
  } else {
    work = (
      <DockLayout dock={dock} set={set} narrow={narrow} focus={focus} left={roster}>
        <Empty title={athlete ? `Assess ${nameOf(athlete)}` : 'Live assessment'} text={athlete ? 'Opens the assessment: tests, timing and recording for this athlete.' : 'Pick the athlete from the queue, or start without one.'}
          action={<button type="button" onClick={() => setAssess({})} className={PRIMARY}><Activity className="w-4 h-4" />Start assessment</button>} />
      </DockLayout>
    );
  }

  return (
    <div className="fixed inset-0 flex flex-col bg-[#080F1C] text-[#E3EAF6] overflow-hidden">
      <header className="shrink-0 h-14 flex items-center gap-3 px-3 md:px-4 border-b border-[#26354B] min-w-0">
        <ProvenLockup height={24} />
        <span className="hidden xl:block text-[10px] font-bold tracking-[.14em] text-[#9CB0CD]">COMMAND CENTER</span>
        <nav aria-label="Workspaces" className="flex gap-1 min-w-0 overflow-x-auto no-scrollbars ml-1">
          {WS.map((w) => (
            <button key={w.id} type="button" onClick={() => go(w.id)} aria-current={ws === w.id ? 'page' : undefined}
              className={`shrink-0 h-9 px-3 rounded-md border text-[13px] font-semibold ${ws === w.id ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA] hover:bg-[#182A43]'}`}>
              <span className="lg:hidden">{w.icon}</span><span className="hidden lg:inline">{w.label}</span>
            </button>
          ))}
        </nav>
        <span className="flex-1" />
        <div className="relative">
          <button type="button" onClick={() => setMenu((m) => !m)} title={me.name} aria-label="Account" className="w-9 h-9 rounded-full bg-[#182A43] grid place-items-center text-[12px] font-bold">{initials(me.name)}</button>
          {menu && (
            <div className="absolute right-0 top-11 z-40 w-56 rounded-lg border border-[#4A6687] bg-[#111D30] p-2 shadow-[0_18px_60px_#0009]">
              <div className="px-2 py-1.5 text-[13px] font-bold text-white">{me.name}</div>
              <div className="px-2 pb-2 text-[11px] text-[#9CB0CD] capitalize">{me.role} · build {BUILD}</div>
              <button type="button" onClick={() => void signOut()} className="w-full h-9 rounded-md border border-[#26354B] text-[13px] hover:bg-[#182A43]">Sign out</button>
            </div>
          )}
        </div>
      </header>
      <div className="shrink-0 h-12 flex items-center gap-1.5 px-2 md:px-3 border-b border-[#26354B] bg-[#0C1626] min-w-0">
        <ToolToggle on={dock.left && !focus} onClick={() => set({ left: !dock.left })} icon={<PanelLeft className="w-4 h-4" />} label="Navigator" />
        <ToolToggle on={dock.right && hasRight && !focus} disabled={!hasRight} onClick={() => set({ right: !dock.right })} icon={<PanelRight className="w-4 h-4" />} label="Inspector" />
        <ToolToggle on={dock.bottom && hasBottom && !focus} disabled={!hasBottom} onClick={() => set({ bottom: !dock.bottom })} icon={<PanelBottom className="w-4 h-4" />} label="Timeline" />
        <span className="hidden md:block ml-2 text-[12px] text-[#9CB0CD] truncate min-w-0">{context}</span>
        <span className="flex-1" />
        <button type="button" onClick={() => setPalette(true)} className="h-8 px-2.5 rounded-md border border-[#26354B] flex items-center gap-2 text-[12px] text-[#9CB0CD] hover:bg-[#182A43]"><Search className="w-4 h-4" /><span className="hidden md:inline">Search</span><kbd className="hidden lg:inline text-[10px] font-semibold">Ctrl K</kbd></button>
        <button type="button" onClick={() => setRec(true)} className="h-8 px-3 rounded-md bg-[#FF842B] text-[#10131A] text-[12px] font-bold flex items-center gap-1.5"><Circle className="w-2.5 h-2.5 fill-current" /><span className="hidden sm:inline">Record</span></button>
        <button type="button" onClick={() => setFocus((f) => !f)} className="h-8 px-2.5 rounded-md border border-[#26354B] flex items-center gap-1.5 text-[12px] font-semibold text-[#C8D6EA] hover:bg-[#182A43]">{focus ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}<span className="hidden md:inline">{focus ? 'Restore' : 'Focus'}</span></button>
        <button type="button" onClick={() => { reset(); setFocus(false); }} title="Reset this workspace's layout" className="h-8 px-2.5 rounded-md text-[12px] text-[#9CB0CD] hover:bg-[#182A43] flex items-center gap-1.5"><RotateCcw className="w-4 h-4" /><span className="hidden lg:inline">Reset</span></button>
      </div>
      <div className="flex flex-1 min-h-0 min-w-0">
        {!focus && (
          <nav aria-label="Workspaces" className="hidden sm:flex shrink-0 w-[52px] flex-col items-center gap-2 py-2 bg-[#0C1524] border-r border-[#26354B]">
            {WS.map((w) => (
              <button key={w.id} type="button" onClick={() => go(w.id)} title={w.label} aria-label={w.label}
                className={`w-10 h-10 rounded-md grid place-items-center ${ws === w.id ? 'bg-[#35281E] text-[#FFAB6B]' : 'text-[#A8C0DA] hover:bg-[#182A43]'}`}>{w.icon}</button>
            ))}
          </nav>
        )}
        {err && <div className="absolute top-28 left-1/2 -translate-x-1/2 z-30 rounded-md border border-[#E3B85F]/60 bg-[#111D30] px-3 py-1.5 text-[12px] text-[#E3B85F]">{err}</div>}
        <Guard key={ws} onBack={() => go('analysis')}>{work}</Guard>
      </div>
      <footer className="shrink-0 h-7 flex items-center gap-4 px-3 text-[11px] text-[#9CB0CD] bg-[#0E1828] border-t border-[#26354B]">
        <span>{athletes.length} athletes</span>
        <span className="hidden sm:inline">build {BUILD}</span>
        <span className="flex-1" />
        <span className="font-bold tracking-[.08em]">MEASURE. TRAIN. PROVE.</span>
      </footer>

      {palette && <Palette athletes={athletes} status={status} onClose={() => setPalette(false)}
        onAthlete={(a) => { chooseAthlete(a); setPalette(false); if (ws === 'analysis' || ws === 'lab') return; }}
        onWorkspace={(w) => { go(w); setPalette(false); }}
        onCommand={(c) => { setPalette(false); if (c === 'record') setRec(true); if (c === 'athlete') setNewAthlete(true); if (c === 'exercise') setAdding(true); if (c === 'assess') setAssess({}); }} />}
      {rec && (
        <Overlay title="Record" onClose={() => setRec(false)}>
          <Record me={me} athletes={athletes} athleteId={athlete?.id ?? null} preset={typeof rec === 'object' ? rec : null} onSaved={(v) => { setRec(false); changed(); setClip(v); go('analysis'); }} />
          <div className="mt-2 text-[12px] text-[#9CB0CD]">No athlete yet? Save the clip, then pick “New athlete from this clip” in Video Analysis.</div>
        </Overlay>
      )}
      {newAthlete && (
        <div className="fixed inset-0 z-50 bg-black/70 grid place-items-center p-3">
          <div className="w-full max-w-xl max-h-[92vh] overflow-auto rounded-lg border border-[#4A6687] bg-[#111D30] p-4">
            <AthleteForm me={me} onCancel={() => setNewAthlete(false)} onDone={(a) => { setNewAthlete(false); reload(); if (a) chooseAthlete(a); }} />
          </div>
        </div>
      )}
      {adding && <MediaUpload me={me} onClose={() => setAdding(false)} />}
      {editing && <ProfileEditor athlete={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); changed(); }} />}
      {assess && (
        <Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-[#080F1C] text-sm text-[#9CB0CD]">Opening assessment…</div>}>
          <MapAthlete.Provider value={athlete?.id ?? null}>
            <div className="fixed inset-0 z-50 overflow-y-auto bg-[#080F1C]">
              <LabView title="Assessment" onClose={() => { setAssess(null); changed(); }} start={athlete ? { athleteId: athlete.id, athlete: nameOf(athlete), plan: assess.plan } : null} />
            </div>
          </MapAthlete.Provider>
        </Suspense>
      )}
    </div>
  );
}

const PRIMARY = 'h-10 px-4 rounded-md bg-[#FF842B] text-[#10131A] text-[13px] font-bold flex items-center gap-2';
const GHOST = 'h-9 px-3 rounded-md border border-[#26354B] text-[12.5px] font-semibold text-[#E3EAF6] hover:bg-[#182A43] flex items-center gap-1.5';

function ToolToggle({ on, onClick, icon, label, disabled }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={on} title={label}
      className={`h-8 px-2.5 rounded-md border flex items-center gap-1.5 text-[12px] font-semibold disabled:opacity-35 ${on ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA] hover:bg-[#182A43]'}`}>
      {icon}<span className="hidden md:inline">{label}</span>
    </button>
  );
}

function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="h-full grid place-items-center p-6">
      <div className="max-w-sm text-center flex flex-col items-center gap-3">
        <div className="text-[18px] font-bold text-white">{title}</div>
        <div className="text-[13px] text-[#9CB0CD]">{text}</div>
        {action}
      </div>
    </div>
  );
}

function Overlay({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-start justify-center overflow-y-auto p-3 pt-[6vh]" onClick={onClose}>
      <div className="w-full max-w-xl rounded-lg border border-[#4A6687] bg-[#111D30] shadow-[0_18px_80px_#000d]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center h-12 px-4 border-b border-[#26354B]"><strong className="flex-1 text-[15px] text-white">{title}</strong>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 grid place-items-center rounded text-[#9CB0CD] hover:bg-[#182A43]"><X className="w-4 h-4" /></button></div>
        <div className="p-3">{children}</div>
      </div>
    </div>
  );
}

function StatusChip({ s }: { s?: AthleteStatus }) {
  const c = chipOf(s);
  if (!c.label) return null;
  return <span className="inline-block shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold" style={{ color: TONE[c.tone], background: `${TONE[c.tone]}1f` }}>{c.label}</span>;
}

type Filter = 'all' | 'rehab' | 'review' | 'changed';
const matches = (f: Filter, s?: AthleteStatus) => (f === 'all' ? true : !s ? false : f === 'rehab' ? isOn(s.rx) : f === 'review' ? s.toReview > 0 : s.changes.length > 0);

function Roster({ athletes, status, selected, onPick, onNew, onEdit }: { athletes: AthleteRow[]; status: Record<string, AthleteStatus>; selected: string | null; onPick: (a: AthleteRow) => void; onNew: () => void; onEdit: (a: AthleteRow) => void }) {
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('all');
  const list = athletes.filter((a) => matches(f, status[a.id]) && nameOf(a).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={onNew} className={GHOST}><UserPlus className="w-4 h-4" />New athlete</button>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search athletes…" aria-label="Search athletes" className="h-9 rounded-md bg-[#0A1322] border border-[#26354B] px-2.5 text-[13px] text-white placeholder:text-[#6F84AD]" />
      <div className="flex flex-wrap gap-1">
        {([['all', 'All'], ['rehab', 'Rehab'], ['review', 'To review'], ['changed', 'Changed']] as const).map(([k, l]) => <Chip key={k} on={f === k} onClick={() => setF(k)}>{l}</Chip>)}
      </div>
      {list.map((a) => (
        <div key={a.id} className={`group flex items-center rounded-md border ${selected === a.id ? 'border-[#805029] bg-[#35281E]' : 'border-transparent hover:bg-[#182A43]'}`}>
        <button type="button" onClick={() => onPick(a)} aria-current={selected === a.id} className="flex-1 min-w-0 flex items-center gap-2 p-2 text-left">
          <span className="w-8 h-8 rounded-full bg-[#253B57] grid place-items-center text-[11px] font-bold text-[#D6E7FB] shrink-0">{initials(nameOf(a))}</span>
          <span className="min-w-0 flex-1"><b className="block text-[13px] text-white truncate">{nameOf(a)}</b><span className="block text-[11px] text-[#9CB0CD] truncate">{[a.sport, a.position].filter(Boolean).join(' · ') || '—'}</span><span className="block mt-0.5 empty:hidden"><StatusChip s={status[a.id]} /></span></span>
        </button>
        <button type="button" onClick={() => onEdit(a)} aria-label={`Edit ${nameOf(a)}`} title="Edit profile" className="shrink-0 w-8 h-8 mr-1 rounded grid place-items-center text-[#9CB0CD] opacity-60 group-hover:opacity-100 focus:opacity-100 hover:bg-[#182A43] hover:text-white"><Pencil className="w-3.5 h-3.5" /></button>
        </div>
      ))}
      {!list.length && <div className="text-[12px] text-[#9CB0CD]">No athletes here.</div>}
    </div>
  );
}

function DevInspector({ me, a, s, onGo, onAssess, onTab, onEdit, onFilm, refreshKey }: { me: Me; a: AthleteRow; s?: AthleteStatus; onGo: (w: WorkspaceId) => void; onAssess: () => void; onTab: (t: ATab) => void; onEdit: () => void; onFilm: (t: { key: string; name: string }) => void; refreshKey: number }) {
  return (
    <div className="flex flex-col gap-3">
      <div><div className="flex items-center"><div className={`${SMALLCAPS} flex-1`}>Athlete</div><button type="button" onClick={onEdit} className="h-7 px-2 rounded-md border border-[#26354B] text-[11.5px] font-semibold text-[#E3EAF6] hover:bg-[#182A43] flex items-center gap-1"><Pencil className="w-3.5 h-3.5" />Edit</button></div><div className="text-[17px] font-bold text-white">{nameOf(a)}</div><div className="text-[12px] text-[#9CB0CD]">{[a.sport, a.position].filter(Boolean).join(' · ') || '—'}</div></div>
      <div className="flex flex-col divide-y divide-[#26354B] border-y border-[#26354B]">
        <Row k="Plan" v={s ? (s.program ? 'Published plan' : 'No plan yet') : '—'} />
        <Row k="Clips to review" v={s ? String(s.toReview) : '—'} />
        <Row k="Plan changes" v={s ? String(s.changes.length) : '—'} />
        <Row k="Rehab limits" v={s ? (isOn(s.rx) ? s.rx.note || 'On' : 'Off') : '—'} />
      </div>
      <QuestionnaireCard me={me} athlete={a} onFilm={onFilm} refreshKey={refreshKey} />
      <button type="button" onClick={() => onGo('analysis')} className={GHOST}>Review video</button>
      <button type="button" onClick={() => onGo('plan')} className={GHOST}>Open training plan</button>
      <button type="button" onClick={() => onTab('rehab')} className={GHOST}>Rehab and limits</button>
      <button type="button" onClick={onAssess} className={PRIMARY}>Start assessment</button>
    </div>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex items-center justify-between gap-2 py-2"><span className="text-[12px] text-[#9CB0CD]">{k}</span><span className="text-[13px] font-semibold text-white text-right truncate">{v}</span></div>;
}

type Cmd = 'record' | 'athlete' | 'exercise' | 'assess';
function Palette({ athletes, status, onClose, onAthlete, onWorkspace, onCommand }: { athletes: AthleteRow[]; status: Record<string, AthleteStatus>; onClose: () => void; onAthlete: (a: AthleteRow) => void; onWorkspace: (w: WorkspaceId) => void; onCommand: (c: Cmd) => void }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  type Item = { key: string; label: string; hint: string; run: () => void; s?: AthleteStatus };
  const items = useMemo<Item[]>(() => {
    const t = q.trim().toLowerCase();
    const cmds: Item[] = [
      { key: 'c-record', label: 'Record a clip', hint: 'Command', run: () => onCommand('record') },
      { key: 'c-athlete', label: 'New athlete', hint: 'Command', run: () => onCommand('athlete') },
      { key: 'c-exercise', label: 'Add exercise or demo', hint: 'Command', run: () => onCommand('exercise') },
      { key: 'c-assess', label: 'Start assessment', hint: 'Command', run: () => onCommand('assess') },
      ...WS.map((w) => ({ key: `w-${w.id}`, label: w.label, hint: 'Workspace', run: () => onWorkspace(w.id) })),
    ];
    const ath: Item[] = athletes.map((a) => ({ key: a.id, label: nameOf(a), hint: [a.sport, a.position].filter(Boolean).join(' · ') || 'Athlete', run: () => onAthlete(a), s: status[a.id] }));
    return [...ath, ...cmds].filter((x) => !t || x.label.toLowerCase().includes(t)).slice(0, 10);
  }, [q, athletes, status, onAthlete, onWorkspace, onCommand]);
  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-start justify-center pt-[12vh] px-3" onClick={onClose}>
      <div role="dialog" aria-label="Search" className="w-full max-w-[520px] rounded-lg border border-[#4A6687] bg-[#111D30] p-2 shadow-[0_20px_60px_rgba(0,0,0,.6)]" onClick={(e) => e.stopPropagation()}>
        <input ref={ref} value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} placeholder="Search athletes, workspaces, commands…" aria-label="Search"
          onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); } if (e.key === 'Enter' && items[i]) items[i].run(); }}
          className="w-full h-11 rounded-md bg-[#0A1322] border border-[#26354B] px-3 text-[15px] text-white" />
        <div className="mt-1 flex flex-col">
          {items.map((x, k) => (
            <button key={x.key} type="button" onClick={x.run} onMouseEnter={() => setI(k)} className={`flex items-center gap-2 rounded-md px-2.5 py-2 text-left ${k === i ? 'bg-[#182A43]' : ''}`}>
              <span className="flex-1 min-w-0 text-[14px] text-white truncate">{x.label}</span>
              {x.s && <StatusChip s={x.s} />}
              <span className="text-[11px] text-[#9CB0CD]">{x.hint}</span>
            </button>
          ))}
          {!items.length && <div className="px-2.5 py-2 text-[13px] text-[#9CB0CD]">Nothing found.</div>}
        </div>
      </div>
    </div>
  );
}
