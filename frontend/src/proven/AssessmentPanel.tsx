// PROVEN Assessment: one flow that advances itself.
// Check-in → Testing (battery order) → Review flags → Assessment report.
// The coach enters the athlete once, then just loads or records a clip for
// each test; the AI analyzes it, the coach accepts, the next test comes up.
import type { ReactNode } from 'react';
import {
  Activity, AlertTriangle, ArrowRight, Bot, Check, CheckCircle2, ChevronRight, Crosshair, Download,
  Repeat, RotateCcw, SkipForward, Upload, UserRound,
} from 'lucide-react';
import { BATTERY, CAMERAS, FAMILY, familyOf, testById } from './battery';
import type { Family } from './battery';
import { FamilyChip, FamilyIcon, RepBars, SplitsChart, SplitsTable, StatTiles } from './graphics';
import type { FlowReport } from './analysis';
import { parseHeight } from './analysis';
import type { ProvenFlow } from './useProvenFlow';
import { GatesPanel } from './GatesPanel';
import { LaneStation, StationsToday, ZonesView } from './LaneStation';
import { TestMapView } from './testMaps';
import { useAthleteContext } from './context';
import { BodyCheckMap } from './BodyCheckMap';
import { BODY_STEPS } from './bodySteps';
import { findingsOf } from './faults';
import { useState } from 'react';
import { createAthlete, loadPrevious, loadSession, openSession, openSessions, saveAssessment, saveScreens, signIn, signOut, syncAttempts, syncSession, updateAthleteBasics, useCloud } from './cloud';
import type { OpenSession } from './cloud';
import { CUE_SCALE, SCREEN_FALLBACK, SCREEN_ITEMS, dose, scoreOf, useProtocols } from './protocols';
import type { Gate, Readiness } from './session';
import type { Previous } from './cloud';
import { benchFor, betterOf, cohortFor, cohortName, useBenchmarks } from './benchmarks';
import { BenchBar } from './graphics';
import { useEffect } from 'react';
import { assessmentRecord, session, useSession } from './session';
import type { Session, Stage } from './session';

// ── PROVEN primitives ─────────────────────────────────────────────────────
const LABEL = 'font-label text-[9px] uppercase tracking-[0.18em] text-zinc-500';
const INPUT =
  'h-9 px-2.5 rounded-sm bg-zinc-950 border border-zinc-800 focus:border-proven outline-none text-sm text-zinc-100 placeholder:text-zinc-600';
const BTN =
  'flex items-center justify-center gap-1.5 h-9 px-3 rounded-sm border border-zinc-700 text-zinc-200 hover:border-proven hover:text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const BTN_PRIMARY =
  'flex items-center justify-center gap-2 h-10 px-3 rounded-sm bg-proven text-white font-display text-[13px] tracking-wide hover:bg-sky-400 cursor-pointer disabled:bg-zinc-800 disabled:text-zinc-500 disabled:cursor-not-allowed';

const Label = ({ children }: { children: ReactNode }) => <span className={LABEL}>{children}</span>;

const STAGES: { id: Stage; name: string }[] = [
  { id: 'checkin', name: 'Check-in' },
  { id: 'screening', name: 'Screen' },
  { id: 'testing', name: 'Testing' },
  { id: 'review', name: 'Review' },
  { id: 'report', name: 'Report' },
];

function StageRail({ s }: { s: Session }) {
  const at = STAGES.findIndex((x) => x.id === s.stage);
  return (
    <div className="flex items-center gap-1 px-3 py-2 border-b border-zinc-800">
      {STAGES.map((x, i) => (
        <button key={x.id} type="button" onClick={() => session.goStage(x.id)} title={`Go to ${x.name}`} className="flex items-center gap-1 flex-1 min-w-0 text-left cursor-pointer hover:opacity-90">
          <div className="flex flex-col gap-1 flex-1 min-w-0">
            <div className={`h-[3px] rounded-full ${i < at ? 'bg-gradient-to-r from-proven to-proven-cyan' : i === at ? 'bg-proven-cyan shadow-[0_0_8px_#00E5FF]' : 'bg-zinc-800'}`} />
            <span className={`font-label text-[8px] uppercase tracking-[0.16em] truncate ${i === at ? 'text-zinc-100' : 'text-zinc-600'}`}>
              {x.name}
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}

function AthleteBar({ s }: { s: Session }) {
  if (s.stage === 'checkin') return null;
  const done = s.plan.filter((id) => s.results[id]).length;
  return (
    <div className="flex items-center gap-2 px-3 py-2 border-b border-zinc-800">
      <UserRound className="w-3.5 h-3.5 text-proven" />
      <span className="font-display text-[13px] text-zinc-100 truncate">{s.athlete}</span>
      <span className="text-zinc-500 text-[11px]">{s.heightText}</span>
      <span className="ml-auto font-metric text-[11px] text-proven-cyan tabular-nums">
        {done}/{s.plan.length}
      </span>
    </div>
  );
}

// ── PROVEN cloud: coach sign-in + roster ──────────────────────────────────
const ftIn = (m: number) => { const inch = Math.round(m / 0.0254); return `${Math.floor(inch / 12)}'${inch % 12}`; };

function CoachSignIn() {
  const c = useCloud();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  if (!c.enabled || !c.ready) return null;
  if (c.coach) {
    return (
      <div className="flex items-center gap-2 text-[11px] text-zinc-400 rounded-sm border border-zinc-800 px-2 py-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-proven-cyan" />
        <span className="flex-1 truncate">Saving to PROVEN as <span className="text-zinc-100">{c.coach.name || 'coach'}</span></span>
        <button onClick={() => void signOut()} className="text-zinc-500 hover:text-zinc-300 cursor-pointer">Sign out</button>
      </div>
    );
  }
  return (
    <details className="rounded-sm border border-zinc-800 px-2 py-1.5 text-[11px]">
      <summary className="cursor-pointer text-zinc-400">Coach sign-in · save results to PROVEN</summary>
      <form
        className="flex flex-col gap-1.5 pt-2"
        onSubmit={async (e) => { e.preventDefault(); setBusy(true); await signIn(email.trim(), pw); setBusy(false); setPw(''); }}
      >
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="username" placeholder="Email" className={INPUT} />
        <input value={pw} onChange={(e) => setPw(e.target.value)} type="password" autoComplete="current-password" placeholder="Password" className={INPUT} />
        <button disabled={busy || !email || !pw} className={BTN}>{busy ? 'Signing in…' : 'Sign in'}</button>
        {c.error && <span className="text-red-400">{c.error}</span>}
        <span className="text-zinc-600">You can assess without signing in; results then stay on this device and in the saved file.</span>
      </form>
    </details>
  );
}

function RosterPick({ s }: { s: Session }) {
  const c = useCloud();
  const [busy, setBusy] = useState(false);
  if (!c.coach) return null;
  const q = s.athlete.trim().toLowerCase();
  const name = (a: { first_name: string; last_name: string }) => `${a.first_name} ${a.last_name}`.trim();
  const picked = c.athletes.find((a) => a.id === s.athleteId);
  if (picked) {
    return <span className="text-[11px] text-proven-cyan -mt-1">From your roster{picked.sport ? ` · ${picked.sport}` : ''}{picked.position ? ` · ${picked.position}` : ''}</span>;
  }
  const matches = c.athletes.filter((a) => !q || name(a).toLowerCase().includes(q)).slice(0, 6);
  const parts = s.athlete.trim().split(/\s+/);
  return (
    <div className="flex flex-col gap-1 -mt-1">
      <div className="flex flex-wrap gap-1">
        {matches.map((a) => (
          <button
            key={a.id}
            onClick={() => { session.pickAthlete(a.id, name(a), a.height_m ? ftIn(a.height_m) : undefined); session.setCohort(cohortFor(a.sport, a.position)); }}
            className="px-2 py-1 rounded-sm border border-zinc-800 text-[11px] text-zinc-300 hover:border-proven cursor-pointer"
          >
            {name(a)}
          </button>
        ))}
      </div>
      {q && !c.athletes.some((a) => name(a).toLowerCase() === q) && parts.length >= 2 && (
        <button
          disabled={busy}
          onClick={async () => { setBusy(true); const a = await createAthlete(parts[0], parts.slice(1).join(' ')); setBusy(false); if (a) session.pickAthlete(a.id, name(a)); }}
          className="self-start text-[11px] text-proven hover:text-sky-300 cursor-pointer"
        >
          + Add “{s.athlete.trim()}” to your roster
        </button>
      )}
      {q && parts.length < 2 && !matches.length && <span className="text-[11px] text-zinc-600">Type first and last name to add a new athlete.</span>}
    </div>
  );
}

// ── Body Check: guided setup (the camera's Record then calls each movement) ──

function BodyCheckSetup() {
  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-zinc-800 bg-zinc-950 p-3">
      <span className="text-[13px] font-semibold text-zinc-100">Set up</span>
      <ol className="flex flex-col gap-1.5 text-[12px] text-zinc-300 list-decimal pl-4">
        <li>Camera side-on to the lane, about 7 m away, waist high, landscape.</li>
        <li>Two cones 10 m apart in the lane. They give the Bio Scan its scale, so it measures height.</li>
        <li>Athlete in fitted clothes, shoes on, standing between the cones. Whole body and both cones in view.</li>
        <li>Press <b className="text-white">Camera</b>, then <b className="text-white">Record Body Check</b>. PROVEN shows each movement with a countdown and beeps, and stops by itself.</li>
      </ol>
      <span className="text-[13px] font-semibold text-zinc-100 pt-1">The 6 movements · one clip</span>
      <ol className="flex flex-col gap-1">
        {BODY_STEPS.map((m, i) => (
          <li key={m.name} className="flex items-center gap-2.5 text-[12px]">
            <span className="w-5 h-5 shrink-0 rounded grid place-items-center bg-proven-orange/15 text-proven-orange font-metric text-[10px]">{i + 1}</span>
            <span className="text-zinc-200">{m.name}</span>
            <span className="ml-auto text-zinc-500">{m.reps ? `${m.reps} reps` : i < 4 ? `hold ${m.secs} s` : '10 m'}</span>
          </li>
        ))}
      </ol>
      <span className="text-[11px] text-zinc-500">Have a clip from the athlete's phone Check-in? Use Load clip below instead.</span>
    </div>
  );
}

// ── Check-in ──────────────────────────────────────────────────────────────
// 1. Coach signs in. 2. Pick or add the athlete. 3. Confirm the profile basics (age, sex,
// sport, event): benchmarks and the body figure come from them. Height is optional: the
// Body Check's Bio Scan measures it from the video. 4. Today's battery → Begin.
const ageOf = (dob: string | null | undefined) => {
  if (!dob) return null;
  const d = new Date(dob + 'T12:00:00'); if (isNaN(+d)) return null;
  const n = new Date(); let a = n.getFullYear() - d.getFullYear();
  if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--;
  return a;
};

function AthleteBasics({ s }: { s: Session }) {
  const c = useCloud();
  const a = c.athletes.find((x) => x.id === s.athleteId);
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ dob: '', sex: '' as '' | 'male' | 'female', sport: '', event: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (a) setF({ dob: a.date_of_birth ?? '', sex: a.sex ?? '', sport: a.sport ?? '', event: a.position ?? '' }); }, [a?.id, a?.date_of_birth, a?.sex, a?.sport, a?.position]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return null;
  const complete = !!(a.date_of_birth && a.sex && a.sport);
  const age = ageOf(a.date_of_birth);
  if (complete && !edit) {
    return (
      <div className="flex items-center gap-3 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2.5">
        <div className="flex-1 min-w-0 text-[13px] text-zinc-200 leading-snug">
          {age !== null ? `${age} yrs` : '—'} · {a.sex === 'female' ? 'Female' : 'Male'} · {a.sport}{a.position ? ` · ${a.position}` : ''}
          <span className="block text-[11px] text-zinc-500">Benchmarks: {cohortName(s.cohort)}</span>
        </div>
        <button onClick={() => setEdit(true)} className="text-[12px] text-proven hover:text-sky-300 cursor-pointer">Edit</button>
      </div>
    );
  }
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await updateAthleteBasics(a.id, { date_of_birth: f.dob || null, sex: f.sex || null, sport: f.sport.trim() || null, position: f.event.trim() || null });
      session.setCohort(cohortFor(f.sport, f.event));
      setEdit(false);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-proven/50 bg-proven/5 p-3">
      <span className="text-[13px] font-semibold text-zinc-100">Athlete profile</span>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1"><Label>Date of birth</Label>
          <input type="date" value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} className={INPUT} /></label>
        <div className="flex flex-col gap-1"><Label>Sex</Label>
          <div className="grid grid-cols-2 gap-1 h-10">
            {(['male', 'female'] as const).map((x) => (
              <button key={x} type="button" onClick={() => setF({ ...f, sex: x })}
                className={`rounded-sm border text-[13px] cursor-pointer ${f.sex === x ? 'border-proven bg-proven/20 text-white font-semibold' : 'border-zinc-800 text-zinc-400'}`}>
                {x === 'male' ? 'Male' : 'Female'}
              </button>
            ))}
          </div>
        </div>
        <label className="flex flex-col gap-1"><Label>Sport</Label>
          <input value={f.sport} onChange={(e) => setF({ ...f, sport: e.target.value })} placeholder="Track, football…" className={INPUT} /></label>
        <label className="flex flex-col gap-1"><Label>Event / position</Label>
          <input value={f.event} onChange={(e) => setF({ ...f, event: e.target.value })} placeholder="400 m, WR…" className={INPUT} /></label>
      </div>
      {err && <span className="text-[12px] text-red-400">{err}</span>}
      <button onClick={() => void save()} disabled={busy || !f.dob || !f.sex || !f.sport.trim()} className={BTN_PRIMARY}>
        {busy ? 'Saving…' : 'Save profile'}
      </button>
    </div>
  );
}

function CheckIn({ s }: { s: Session }) {
  const c = useCloud();
  const h = parseHeight(s.heightText);
  const picked = c.athletes.find((x) => x.id === s.athleteId);
  const profileOk = !c.coach || !picked || !!(picked.date_of_birth && picked.sex && picked.sport);
  const heightOk = !s.heightText.trim() || !!h;
  const battery = s.plan.filter((id) => id !== 'body');
  const ready = !!s.athlete.trim() && heightOk && battery.length > 0;
  const startBody = () => session.startFor({ athleteId: s.athleteId, athlete: s.athlete.trim(), plan: ['body'] });
  return (
    <div className="px-3 py-3 flex flex-col gap-3.5">
      <CoachSignIn />
      {/* Body Check is its own process: setup → guided recording or the athlete's clip → Bio Scan. */}
      <div className="flex flex-col gap-2 rounded-md border border-[#A3E635]/50 bg-[#A3E635]/5 p-3">
        <div className="flex items-center gap-2">
          <FamilyIcon family="body" className="w-4 h-4 shrink-0" />
          <span className="text-[14px] font-semibold text-zinc-100">Body Check · Bio Scan</span>
        </div>
        <span className="text-[12px] text-zinc-400">Markerless scan of stand, squat, balance and gait. Measures height. No check-in needed; a new athlete is created from the result.</span>
        <button onClick={startBody} className="h-10 rounded-md bg-[#A3E635] text-black text-[14px] font-bold cursor-pointer hover:brightness-110">
          Start Body Check{s.athlete.trim() ? ` for ${s.athlete.trim()}` : ''}
        </button>
      </div>
      <div className="flex items-center gap-2 pt-1">
        <span className="h-px flex-1 bg-zinc-800" /><span className="text-[11px] text-zinc-500 uppercase tracking-widest">or the test battery</span><span className="h-px flex-1 bg-zinc-800" />
      </div>
      <label className="flex flex-col gap-1.5">
        <Label>Athlete</Label>
        <input value={s.athlete} onChange={(e) => session.setAthlete(e.target.value)} placeholder="First and last name" className={INPUT} />
      </label>
      <RosterPick s={s} />
      <AthleteBasics s={s} />
      {!picked && (
        <span className="text-[12px] text-zinc-500 -mt-1">
          Benchmarks: {cohortName(s.cohort)}
        </span>
      )}

      <label className="flex flex-col gap-1.5">
        <Label>Height · optional</Label>
        <input
          value={s.heightText}
          onChange={(e) => session.setHeight(e.target.value)}
          placeholder="Measured by the Body Check"
          className={`${INPUT} ${s.heightText && !h ? 'border-red-500' : ''}`}
        />
        <span className="text-[12px] text-zinc-500">
          {s.heightText && !h
            ? "Not recognized. Type it like 5'10, 5,10, 70 (inches) or 178cm."
            : 'Leave it empty: the Body Check measures height from the video (two cones 10 m apart give the scale).'}
        </span>
      </label>

      <div className="flex flex-col gap-1.5">
        <Label>Today's battery</Label>
        {BATTERY.filter((t) => t.kind !== 'body').map((t, i) => {
          const on = s.plan.includes(t.id);
          return (
            <button
              key={t.id}
              disabled={!t.available}
              onClick={() => session.togglePlan(t.id)}
              className={`flex items-center gap-2.5 text-left px-2.5 py-2 rounded-md border text-[13px] ${
                !t.available
                  ? 'border-zinc-900 text-zinc-600 cursor-not-allowed'
                  : on
                    ? 'border-proven/60 bg-proven/10 text-zinc-100 cursor-pointer'
                    : 'border-zinc-800 text-zinc-500 cursor-pointer hover:border-zinc-600'
              }`}
            >
              <span className="w-0.5 self-stretch rounded-full" style={{ background: t.available ? FAMILY[familyOf(t)].color : '#27272a' }} />
              <span className="font-metric text-[10px] w-4 text-zinc-500">{i + 1}</span>
              <FamilyIcon family={familyOf(t)} className="w-4 h-4 shrink-0" />
              <span className="flex-1">{t.kind === 'body' ? 'Body Check · Bio Scan' : t.name}</span>
              <span className="font-label text-[8px] tracking-widest text-zinc-500">{CAMERAS[t.camera].label}</span>
              {t.available ? (
                <span className={`w-4 h-4 rounded-sm border flex items-center justify-center ${on ? 'bg-proven border-proven' : 'border-zinc-600'}`}>
                  {on && <Check className="w-3 h-3 text-white" />}
                </span>
              ) : (
                <span className="text-[9px] text-zinc-600">soon</span>
              )}
            </button>
          );
        })}
      </div>

      {!profileOk && <span className="text-[12px] text-amber-400">Tip: save {s.athlete.trim() || 'the athlete'}'s profile above so benchmarks match their age, sex and sport.</span>}
      <ResumeOpen s={s} />
      <ReadinessGate s={s} ready={ready} />
    </div>
  );
}

const READINESS: { key: keyof Omit<Readiness, 'note'>; name: string; scale: [string, string, string] }[] = [
  { key: 'sleep', name: 'Sleep last night', scale: ['Good', 'Short', 'Poor'] },
  { key: 'fatigue', name: 'Fatigue', scale: ['Fresh', 'Some', 'High'] },
  { key: 'soreness', name: 'Soreness', scale: ['None', 'Some', 'High'] },
  { key: 'pain', name: 'Pain', scale: ['None', 'Mild', 'Yes'] },
  { key: 'illness', name: 'Recent illness', scale: ['No', 'Recovering', 'Ill now'] },
  { key: 'exertion', name: 'Hard training in last 48 h', scale: ['No', 'Some', 'Yes'] },
];

function Score3({ value, scale, onPick, invert }: { value: number | null | undefined; scale: [string, string, string]; onPick: (v: number) => void; invert?: boolean }) {
  // invert: 0 is good (readiness); otherwise 2 is good (screens)
  const tone = (i: number) => { const good = invert ? i === 0 : i === 2; const bad = invert ? i === 2 : i === 0; return good ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200' : bad ? 'bg-red-500/20 border-red-400 text-red-200' : 'bg-amber-500/15 border-amber-400 text-amber-200'; };
  return (
    <div className="grid grid-cols-3 gap-1">
      {scale.map((label, i) => (
        <button key={label} type="button" onClick={() => onPick(i)}
          className={`min-h-8 px-1 rounded-sm border text-[11px] leading-tight cursor-pointer ${value === i ? tone(i) : 'border-zinc-800 text-zinc-400 hover:border-zinc-600'}`}>
          {invert ? label : `${i} · ${label}`}
        </button>
      ))}
    </div>
  );
}

/** Open sessions for this athlete in the database: resume on this device. */
function ResumeOpen({ s }: { s: Session }) {
  const c = useCloud();
  const [list, setList] = useState<OpenSession[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (c.coach && s.athleteId && !s.cloudId) void openSessions(s.athleteId).then(setList); else setList([]); }, [c.coach, s.athleteId, s.cloudId]);
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/5 p-2.5">
      <span className="text-[12px] text-amber-200">{s.athlete} has an assessment in progress.</span>
      {list.map((o) => (
        <button key={o.id} disabled={busy} className={BTN} onClick={async () => {
          setBusy(true);
          const r = await loadSession(o.id);
          setBusy(false);
          if (r) session.restore({ ...session.get(), ...r } as Session);
        }}>
          Resume from {o.date} · at {o.step ?? 'screening'}
        </button>
      ))}
    </div>
  );
}

/** Intake gate: consent + readiness, then the coach decides proceed / modify / defer. The session starts in the database here. */
function ReadinessGate({ s, ready }: { s: Session; ready: boolean }) {
  const c = useCloud();
  const protocols = useProtocols();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const picked = c.athletes.find((x) => x.id === s.athleteId);
  const age = picked?.date_of_birth ? Math.floor((Date.now() - Date.parse(picked.date_of_birth)) / 31557600000) : null;
  const r = s.readiness;
  const answered = READINESS.every((q) => r[q.key] != null);
  const redFlag = r.pain === 2 || r.illness === 2;
  const needCloud = c.enabled;
  const canStart = ready && s.consent && answered && (s.gate === 'proceed' || s.gate === 'modify') && (!needCloud || (!!c.coach && !!s.athleteId));
  const start = async () => {
    setBusy(true); setErr(null);
    try {
      if (s.plan.includes('body')) session.togglePlan('body');
      if (needCloud) {
        const versions = Object.fromEntries(protocols.map((p) => [p.test_key, p.version]));
        const id = await openSession(session.get(), versions);
        session.setCloudId(id);
      }
      session.begin();
      void syncSession(session.get());
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-zinc-800 p-3">
      <Label>Consent and readiness</Label>
      <button type="button" onClick={() => session.setConsent(!s.consent)} className="flex items-start gap-2 text-left text-[12px] text-zinc-300 cursor-pointer">
        <span className={`w-4 h-4 mt-px shrink-0 rounded-sm border flex items-center justify-center ${s.consent ? 'bg-proven border-proven' : 'border-zinc-600'}`}>{s.consent && <Check className="w-3 h-3 text-white" />}</span>
        <span>{age != null && age < 18 ? 'Parent or guardian' : 'Athlete'} consents to testing and to video recording for this assessment.</span>
      </button>
      {READINESS.map((q) => (
        <div key={q.key} className="flex flex-col gap-1">
          <span className="text-[12px] text-zinc-400">{q.name}</span>
          <Score3 invert value={r[q.key]} scale={q.scale} onPick={(v) => session.setReadiness({ [q.key]: v })} />
        </div>
      ))}
      <input value={r.note} onChange={(e) => session.setReadiness({ note: e.target.value })} placeholder="Note (where it hurts, what changed)" className={INPUT} />
      {redFlag && <span className="text-[12px] text-red-300 flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> Pain or illness reported. Maximal tests should not run today unless you clear them.</span>}
      <div className="flex flex-col gap-1">
        <span className="text-[12px] text-zinc-400">Coach decision</span>
        <div className="grid grid-cols-3 gap-1">
          {(['proceed', 'modify', 'defer'] as Gate[]).map((g) => (
            <button key={g} type="button" disabled={!answered} onClick={() => session.setGate(s.gate === g ? null : g)}
              className={`h-9 rounded-sm border text-[12px] capitalize cursor-pointer disabled:opacity-40 ${s.gate === g ? (g === 'defer' ? 'bg-red-500/20 border-red-400 text-red-200' : g === 'modify' ? 'bg-amber-500/15 border-amber-400 text-amber-200' : 'bg-emerald-500/20 border-emerald-400 text-emerald-200') : 'border-zinc-800 text-zinc-400'}`}>{g}</button>
          ))}
        </div>
        {s.gate === 'modify' && <span className="text-[11px] text-zinc-500">Untick the tests to leave out today above, then start.</span>}
        {s.gate === 'defer' && <span className="text-[11px] text-zinc-500">No testing today. The readiness check is kept when you start another day.</span>}
      </div>
      {needCloud && !c.coach && <span className="text-[11px] text-zinc-500">Sign in as coach above: every step is saved to PROVEN as you go.</span>}
      {needCloud && c.coach && !s.athleteId && <span className="text-[11px] text-zinc-500">Pick the athlete from your roster (or add them) to start.</span>}
      {err && <span className="text-[12px] text-red-400">{err}</span>}
      <button disabled={!canStart || busy} onClick={start} className={BTN_PRIMARY}>
        {busy ? 'Starting…' : 'Start assessment'} <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}

// ── Movement screening: six screens, 0–2 per item (ASSESSMENT_PROTOCOLS §2.6) ──
function Screening({ s }: { s: Session }) {
  const protocols = useProtocols();
  const list = protocols.some((p) => p.stage === 'screen') ? protocols.filter((p) => p.stage === 'screen').map((p) => ({ test_key: p.test_key, name: p.name, setup: p.setup ?? '', focus: p.joint_focus, validity: p.validity })) : SCREEN_FALLBACK.map((x) => ({ ...x, focus: null, validity: null }));
  const [open, setOpen] = useState<string | null>(list.find((x) => !doneScreen(s, x.test_key))?.test_key ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const names = Object.fromEntries(list.map((x) => [x.test_key, x.name]));
  const finished = list.filter((x) => doneScreen(s, x.test_key)).length;
  const go = async () => {
    setBusy(true); setErr(null);
    try { await saveScreens(session.get(), SCREEN_ITEMS, names); session.toTesting(); await syncSession(session.get()); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="px-3 py-3 flex flex-col gap-2.5">
      <div className="flex flex-col gap-0.5">
        <Label>Movement screening · before maximal tests</Label>
        <span className="font-display text-[15px] text-zinc-100">{finished} of {list.length} screens</span>
        <span className="text-[11px] text-zinc-500">Score each item 0–2. Every 0 becomes a limiter finding for your review. Defer a screen with a reason if it can't be done.</span>
      </div>
      {list.map((x) => {
        const sc = s.screens[x.test_key];
        const isOpen = open === x.test_key;
        const done = doneScreen(s, x.test_key);
        return (
          <div key={x.test_key} className={`rounded-md border ${isOpen ? 'border-proven/60' : 'border-zinc-800'}`}>
            <button type="button" onClick={() => setOpen(isOpen ? null : x.test_key)} className="w-full flex items-center gap-2 px-2.5 py-2 text-left cursor-pointer">
              <span className={`w-4 h-4 rounded-sm border flex items-center justify-center ${done ? 'bg-proven border-proven' : 'border-zinc-600'}`}>{done && <Check className="w-3 h-3 text-white" />}</span>
              <span className="flex-1 text-[13px] text-zinc-100">{x.name}</span>
              {sc?.deferred && <span className="text-[10px] text-amber-300">deferred</span>}
              <ChevronRight className={`w-3.5 h-3.5 text-zinc-500 ${isOpen ? 'rotate-90' : ''}`} />
            </button>
            {isOpen && (
              <div className="px-2.5 pb-2.5 flex flex-col gap-2">
                <span className="text-[12px] text-zinc-400">{x.setup}</span>
                {x.focus && <span className="text-[11px] text-zinc-500">Watch: {x.focus}</span>}
                {SCREEN_ITEMS.map((it) => (
                  <div key={it.key} className="flex flex-col gap-1">
                    <span className="text-[12px] text-zinc-300">{it.name}</span>
                    <Score3 value={sc?.scores[it.key]} scale={it.scale} onPick={(v) => session.setScreen(x.test_key, { scores: { [it.key]: v }, deferred: null })} />
                  </div>
                ))}
                <input value={sc?.note ?? ''} onChange={(e) => session.setScreen(x.test_key, { note: e.target.value })} placeholder="Note (side, compensation)" className={INPUT} />
                <div className="flex gap-2">
                  <button type="button" className={`${BTN} flex-1`} onClick={() => { const why = prompt('Why is this screen deferred?'); if (why) session.setScreen(x.test_key, { deferred: why }); }}>Defer</button>
                  <button type="button" className={`${BTN} flex-1`} disabled={!done} onClick={() => setOpen(list.find((y) => y.test_key !== x.test_key && !doneScreen(s, y.test_key))?.test_key ?? null)}>Next screen</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      <div className="flex flex-col gap-1">
        <span className="text-[12px] text-zinc-300">Cue responsiveness (whole session)</span>
        <Score3 value={s.cue} scale={CUE_SCALE} onPick={(v) => session.setCue(v)} />
      </div>
      {err && <span className="text-[12px] text-red-400">{err}</span>}
      <button disabled={finished < list.length || busy} onClick={go} className={BTN_PRIMARY}>
        {busy ? 'Saving…' : 'Save screening · start the battery'} <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}
const doneScreen = (s: Session, key: string) => { const sc = s.screens[key]; return !!sc && (!!sc.deferred || SCREEN_ITEMS.every((it) => sc.scores[it.key] != null)); };

// ── Result body (shared by Testing and the final report) ───────────────────
function MetricTable({ r }: { r: FlowReport }) {
  return (
    <table className="w-full">
      <tbody>
        {r.metrics.map((m) => (
          <tr key={m.label} className="border-b border-zinc-900 align-top">
            <td className="py-1.5 pr-2 text-zinc-400">
              {m.label}
              {m.note && <span className="block text-[10px] text-zinc-600">{m.note}</span>}
            </td>
            <td className="py-1.5 text-right font-metric text-[12px] text-proven-cyan tabular-nums whitespace-nowrap">{m.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ResultBody({ r, seek, family }: { r: FlowReport; seek?: (f: number) => void; family: Family }) {
  const tiles = r.metrics.slice(0, 3);
  const rest = { ...r, metrics: r.metrics.slice(3) };
  return (
    <div className="flex flex-col gap-3">
      <StatTiles metrics={tiles} family={family} />
      {r.splits && r.splits.length > 0 && (
        <div className="flex flex-col gap-1 rounded-sm border border-zinc-800 p-1.5 bg-gradient-to-b from-proven/10 to-transparent">
          <Label>Splits · speed per segment</Label>
          <SplitsChart splits={r.splits} />
          <SplitsTable splits={r.splits} />
        </div>
      )}
      <ZonesView zones={r.zones} />
      {r.reps && r.reps.length > 1 && <RepBars reps={r.reps} />}
      <MetricTable r={rest} />

      {r.reps && r.reps.length > 0 && (
        <div className="flex flex-col gap-1">
          <Label>{r.reps.length > 1 ? `Reps · ${r.reps.length}` : 'Jump'}</Label>
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-zinc-600 text-left">
                <th className="font-normal">#</th>
                <th className="font-normal text-right">Contact</th><th className="font-normal text-right">Flight</th>
                <th className="font-normal text-right">Height</th><th className="font-normal text-right">RSI</th>{seek && <th />}
              </tr>
            </thead>
            <tbody className="font-metric text-[10px] tabular-nums text-zinc-300">
              {r.reps.map((x) => (
                <tr key={x.n} className="border-t border-zinc-900">
                  <td className="py-0.5">{x.n}</td>
                  <td className="text-right">{x.contactMs != null ? `${x.contactMs.toFixed(0)}` : '—'}</td>
                  <td className="text-right">{x.flightMs.toFixed(0)}</td>
                  <td className="text-right">{x.heightCm.toFixed(1)}</td>
                  <td className="text-right text-proven-cyan">{x.rsi != null ? x.rsi.toFixed(2) : '—'}</td>
                  {seek && <td className="text-right"><button onClick={() => seek(x.frame)} className="text-proven cursor-pointer">Go</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
          <span className="text-[10px] text-zinc-600">ms · ms · cm · m/s</span>
        </div>
      )}

      {r.steps.length > 0 && (
        <div className="flex flex-col gap-1">
          <Label>Steps · {r.steps.length}</Label>
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-zinc-600 text-left">
                <th className="font-normal">#</th><th className="font-normal">Foot</th>
                <th className="font-normal text-right">Contact</th><th className="font-normal text-right">Flight</th>
                <th className="font-normal text-right">Length</th>{seek && <th />}
              </tr>
            </thead>
            <tbody className="font-metric text-[10px] tabular-nums text-zinc-300">
              {r.steps.map((st) => (
                <tr key={st.n} className="border-t border-zinc-900">
                  <td className="py-0.5">{st.n}</td>
                  <td className={st.foot === 'left' ? 'text-proven-cyan' : 'text-proven-orange'}>{st.foot === 'left' ? 'L' : 'R'}</td>
                  <td className="text-right">{st.contactMs}</td>
                  <td className="text-right">{st.flightMs ?? '—'}</td>
                  <td className="text-right">{st.lengthM != null ? st.lengthM.toFixed(2) : '—'}</td>
                  {seek && <td className="text-right"><button onClick={() => seek(st.frame)} className="text-proven cursor-pointer">Go</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
          <span className="text-[10px] text-zinc-600">{r.stepSource} · ms · ms · m</span>
        </div>
      )}

      {r.limiters.length > 0 && (
        <div className="flex flex-col gap-1">
          <Label>Limiters · {r.limiters.filter((l) => l.hit).length} of {r.limiters.length}</Label>
          {r.limiters.map((l) => (
            <div key={l.ruleId} className={`p-1.5 rounded-sm border ${l.hit ? 'border-proven-orange/60' : 'border-zinc-800'}`}>
              <div className="flex items-center gap-1.5">
                <span className={`font-label text-[8px] px-1 py-px rounded-sm uppercase tracking-widest ${l.hit ? 'bg-proven-orange/15 text-proven-orange' : 'bg-zinc-800 text-zinc-400'}`}>
                  {l.hit ? 'Limiter' : 'Pass'}
                </span>
                <span className="flex-1 text-zinc-300">{l.label} <span className="text-zinc-600">({l.measuredAt})</span></span>
                <span className="font-metric text-[11px] tabular-nums text-proven-cyan">{l.value}</span>
              </div>
              <span className="block text-[10px] text-zinc-500 mt-0.5">Rule {l.rule}{l.hit ? ` · ${l.description}` : ''}</span>
            </div>
          ))}
        </div>
      )}

      {r.flags.length > 0 && (
        <div className="flex flex-col gap-1">
          <Label>For coach review · {r.flags.length}</Label>
          {r.flags.map((fl, i) => (
            <div key={i} className={`flex gap-1.5 p-1.5 rounded-sm border ${fl.level === 'error' ? 'border-red-800 text-red-300' : 'border-amber-900/70 text-amber-200'}`}>
              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
              <span className="flex-1">{fl.message}</span>
              {seek && fl.frame !== undefined && (
                <button onClick={() => seek(fl.frame!)} className="shrink-0 text-proven cursor-pointer">Go</button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Benchmarks + change since last assessment ─────────────────────────────
function Benchmarks({ testId, data, cohort }: { testId: string; data: Record<string, number | null>; cohort: string }) {
  const c = useCloud();
  const bench = useBenchmarks(!!c.coach);
  const rows = benchFor(bench, testId, data, cohort);
  if (!rows.length) return null;
  return (
    <div className="flex flex-col gap-2 rounded-sm border border-zinc-800 p-2 bg-gradient-to-b from-proven/5 to-transparent">
      <Label>Benchmarks · % of athletes beaten</Label>
      {rows.map((r, i) => <BenchBar key={i} {...r} />)}
    </div>
  );
}

const LABELS: Record<string, string> = {
  gate_total: 'Time', gate_split0_10: '0–10', gate_split10_20: '10–20', gate_split20_30: '20–30', gate_split30_40: '30–40', gate_fly20: '10–30', gate_topSpeed: 'Top speed',
  heightCm: 'Height', contactMs: 'Contact', rsi: 'RSI', bestRsi: 'Best RSI', avgRsi: 'Avg RSI', avgContactMs: 'Avg contact', distanceM: 'Distance',
  totalS: 'Total', leg1S: 'Leg 1', leg2S: 'Leg 2', leg3S: 'Leg 3', plant1Ms: 'Plant 1', plant2Ms: 'Plant 2', entrySpeedMs: 'Speed at 20', stopDistanceM: 'Stop distance', timeToStopS: 'Time to stop',
};

function Changes({ s, prev }: { s: Session; prev: Previous }) {
  const rows = s.plan.filter((id) => s.results[id] && prev.values[id]).flatMap((id) => {
    const d = s.results[id].report.data ?? {};
    return Object.entries(d).flatMap(([k, v]) => {
      const old = prev.values[id][k];
      const dir = betterOf(k);
      if (typeof v !== 'number' || old == null || !dir || !LABELS[k]) return [];
      const delta = v - old;
      if (Math.abs(delta) < 1e-6) return [];
      const better = dir === 'lower' ? delta < 0 : delta > 0;
      return [{ id, k, v, old, delta, better }];
    });
  });
  if (!rows.length) return <span className="text-[11px] text-zinc-500">No matching tests in the last assessment ({new Date(prev.date).toLocaleDateString()}).</span>;
  return (
    <table className="w-full text-[11px]">
      <tbody>
        {rows.map((r) => (
          <tr key={r.id + r.k} className="border-t border-zinc-900">
            <td className="py-1 text-zinc-400">{testById(r.id).short} · {LABELS[r.k]}</td>
            <td className="text-right font-metric text-[10px] text-zinc-500">{+r.old.toFixed(2)}</td>
            <td className="text-right font-metric text-[10px] text-zinc-200">{+r.v.toFixed(2)}</td>
            <td className="text-right font-metric text-[10px]" style={{ color: r.better ? '#2D7BFF' : '#FF7A00' }}>
              {r.delta > 0 ? '+' : ''}{+r.delta.toFixed(2)} {r.better ? '▲' : '▼'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ── Testing ───────────────────────────────────────────────────────────────
function Testing({ f, s }: { f: ProvenFlow; s: Session }) {
  const t = f.test;
  const cam = CAMERAS[t.camera];
  const n = s.current + 1;
  return (
    <div className="flex flex-col">
      {/* Test queue */}
      <div className="flex gap-1 px-3 pt-2.5">
        {s.plan.map((id, i) => {
          const done = !!s.results[id];
          const skipped = s.skipped.includes(id);
          return (
            <button
              key={id}
              title={testById(id).name}
              onClick={() => session.goTo(i)}
              className={`h-1.5 flex-1 rounded-full cursor-pointer ${i === s.current ? 'animate-pulse' : ''}`}
              style={{
                background: i === s.current ? '#ffffff' : done ? FAMILY[familyOf(testById(id))].color : skipped ? '#3f3f46' : '#27272a',
                boxShadow: i === s.current ? `0 0 8px ${FAMILY[familyOf(testById(id))].color}` : undefined,
              }}
            />
          );
        })}
      </div>

      <div className="px-3 pt-2.5 pb-3 flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <Label>Test {n} of {s.plan.length} · {cam.label}</Label>
            <span className="ml-auto"><FamilyChip family={familyOf(t)} /></span>
          </div>
          <span className="font-display text-[15px] text-zinc-100 leading-snug">{t.name}</span>
          <span className="text-[11px] text-zinc-500">{t.kind === 'body' ? 'One camera, side-on to the lane, about 7 m away' : cam.where}</span>
        </div>
        <StationsToday plan={s.plan} current={s.current} names={(id) => testById(id).name} goTo={(i) => session.goTo(i)} />
        <LaneStation testId={t.id} videoEl={f.videoEl} hasVideo={f.hasVideo} loadClip={f.loadClip} reason={f.rulesReason} onSaved={f.remeasure} />
        {t.kind !== 'body' && <Station s={s} testId={t.id} />}
        {s.syncError && <span className="text-[11px] text-amber-300 flex gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {s.syncError}</span>}

        {f.phase === 'setup' && t.kind === 'body' && <BodyCheckSetup />}
        {t.kind === 'body' && <BodyCheckMap compact metrics={f.phase === 'report' && f.report ? f.report.metrics : null} />}
        <ArtGate><TestMapView testId={t.id} compact data={f.phase === 'report' && f.report ? f.report.data : null} faults={f.phase === 'report' && f.report ? findingsOf(t.id, t.name, f.report).filter((x) => x.hit).map((x) => x.fault) : []} /></ArtGate>

        {(t.id === 'start10' || t.id === 'fly20') && <GatesPanel />}

        {/* AI actions */}
        {f.phase !== 'setup' && f.actions.length > 0 && (
          <div className="rounded-sm border border-zinc-800 px-2 py-1.5 flex flex-col gap-1">
            <span className={`${LABEL} flex items-center gap-1 text-proven`}><Bot className="w-3 h-3" /> AI</span>
            {f.actions.map((x, i) => (
              <span key={i} className="flex gap-1.5 text-[11px] text-zinc-300">
                <Check className="w-3 h-3 shrink-0 mt-0.5 text-proven" />
                <span>{x.label}{x.detail && <span className="text-zinc-500"> · {x.detail}</span>}</span>
              </span>
            ))}
          </div>
        )}

        {f.phase === 'setup' && (
          <>
            {t.kind !== 'body' && <ul className="flex flex-col gap-1 text-[11px] text-zinc-400">
              {t.measures.map((m) => (
                <li key={m} className="flex gap-1.5"><ChevronRight className="w-3 h-3 mt-0.5 text-proven shrink-0" />{m}</li>
              ))}
            </ul>}
            <button onClick={f.loadClip} className={BTN_PRIMARY}>
              <Upload className="w-4 h-4" /> Load clip
            </button>
            <span className="text-[11px] text-zinc-500 -mt-1.5">
              Or record with the camera below. The AI starts as soon as the clip is in.
            </span>
            {f.canAnalyzeNow && f.hasVideo && (
              <button onClick={f.kickOff} className={BTN}>Analyze the loaded clip</button>
            )}
            {!f.isJump && <Poles f={f} />}
          </>
        )}

        {f.calNeeded && (
          <div className="flex flex-col gap-2 border border-amber-500/40 bg-amber-500/5 p-2">
            <span className="flex gap-1.5 text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {t.kind === 'body'
                ? 'Give the Bio Scan its scale: press Draw ruler, click the first cone, then the second cone, and enter 10 m. Height is then measured from the video.'
                : "Calibrate this clip: the athlete's height didn't size them. Draw a ruler on something of known length, mark the poles, or skip."}
            </span>
            <div className="flex gap-2">
              <button onClick={f.startCalibration} className={`${BTN} h-7 flex-1`}>Draw ruler</button>
              <button onClick={f.skipCalibration} className={`${BTN} h-7 flex-1`}>Skip calibration</button>
            </div>
          </div>
        )}
        {f.phase === 'setup' && f.missing.includes('athlete height') && !f.isJump && t.kind !== 'body' && (
          <button onClick={f.skipCalibration} className={`${BTN} h-7`}>No height? Skip calibration</button>
        )}

        {f.phase === 'analyzing' && !f.calNeeded && (
          <div className="flex flex-col gap-2">
            {f.poseError ? (
              <span className="text-red-400">Pose server not reachable. Check that PROVEN Lab is running.</span>
            ) : (
              <>
                <div className="h-1 bg-zinc-900 overflow-hidden">
                  <div className="h-full bg-proven-cyan transition-all" style={{ width: `${f.posePct ?? 2}%` }} />
                </div>
                <span className="flex justify-between text-[11px] text-zinc-500">
                  <span>{f.posePct === null ? 'Uploading clip' : 'Tracking the athlete'}</span>
                  <span className="font-metric text-proven-cyan">{(f.posePct ?? 0).toFixed(0)}%</span>
                </span>
              </>
            )}
          </div>
        )}

        {f.phase === 'report' && f.failure && (
          <div className="flex flex-col gap-2">
            <span className="flex gap-1.5 text-red-400"><AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {f.failure}</span>
            <button onClick={f.loadClip} className={BTN}><Upload className="w-3.5 h-3.5" /> Load another clip</button>
          </div>
        )}

        {f.phase === 'report' && !f.report && !f.failure && <span className="text-zinc-500">Measuring…</span>}

        {f.phase === 'report' && f.report && (
          <>
            <ResultBody r={f.report} seek={f.seek} family={familyOf(t)} />
            <Benchmarks testId={t.id} data={f.report.data} cohort={s.cohort} />
            <button onClick={f.replay} className={BTN}><Repeat className="w-3.5 h-3.5" /> Replay at ¼ speed</button>
            <button onClick={f.accept} className={BTN_PRIMARY}>
              <Check className="w-4 h-4" /> {t.kind === 'body' ? `Accept · ${n < s.plan.length ? 'next test' : 'review'}` : `Keep attempt ${(s.attempts[t.id]?.length ?? 0) + 1} of ${dose(t.id).target}`}
            </button>
            <button onClick={f.loadClip} className={BTN}><RotateCcw className="w-3.5 h-3.5" /> Retake (load a new clip)</button>
          </>
        )}

        <div className="flex gap-2 pt-1 border-t border-zinc-900">
          <button onClick={f.skip} className="flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-300 cursor-pointer pt-2">
            <SkipForward className="w-3 h-3" /> Skip this test
          </button>
          {s.plan.some((id) => s.results[id]) && (
            <button onClick={session.toReview} className="ml-auto flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-300 cursor-pointer pt-2">
              Finish testing <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The station's protocol: attempts n of target, rest between them, every attempt kept, best by the rule. */
function Station({ s, testId }: { s: Session; testId: string }) {
  useProtocols();
  const d = dose(testId);
  const list = s.attempts[testId] ?? [];
  const best = s.results[testId]?.savedAt;
  const [now, setNow] = useState(Date.now());
  const resting = s.restUntil != null && s.restUntil > now && list.length > 0;
  useEffect(() => { if (!resting) return; const id = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(id); }, [resting]);
  const left = resting ? Math.ceil((s.restUntil! - now) / 1000) : 0;
  const fmt = (v: number | null) => (v == null ? '—' : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
  const toggle = (n: number, valid: boolean) => { session.setValid(testId, n, valid); void syncAttempts(session.get(), testId); };
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-zinc-800 p-2.5">
      <div className="flex items-center gap-2">
        <Label>Attempts {list.length} of {d.target}</Label>
        <span className="ml-auto text-[10px] text-zinc-500">protocol v{d.version}{d.rest_s ? ` · rest ${Math.round(d.rest_s / 60)} min` : ''}</span>
      </div>
      {d.rule && <span className="text-[11px] text-zinc-500">Best: {d.rule.toLowerCase()}</span>}
      {list.map((a) => (
        <div key={a.n} className={`flex items-center gap-2 text-[12px] ${a.valid ? 'text-zinc-200' : 'text-zinc-600 line-through'}`}>
          <span className="font-metric w-5 text-zinc-500">#{a.n}</span>
          <span className="flex-1 font-metric">{fmt(scoreOf(testId, a.report.data as Record<string, unknown>))}</span>
          {a.savedAt === best && <span className="text-[10px] px-1.5 rounded-sm bg-proven/20 text-proven-cyan">best</span>}
          {!a.attemptId && s.cloudId && <span className="text-[10px] text-zinc-600">saving…</span>}
          <button type="button" onClick={() => toggle(a.n, !a.valid)} className="text-[10px] text-zinc-500 hover:text-zinc-200 cursor-pointer no-underline">{a.valid ? 'Mark invalid' : 'Mark valid'}</button>
        </div>
      ))}
      {resting && <span className="text-[13px] text-amber-200 font-metric">Rest {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} · then record attempt {list.length + 1}</span>}
      {list.length > 0 && list.length < d.target && !resting && <span className="text-[12px] text-proven-cyan">Ready for attempt {list.length + 1}: load or record the clip.</span>}
      {list.length > 0 && (
        <button type="button" onClick={() => { session.nextStation(); void syncSession(session.get()); }} className={BTN}>
          {list.length >= d.target ? 'Next station' : 'End station early · next'} <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

function Poles({ f }: { f: ProvenFlow }) {
  return (
    <details className="rounded-sm border border-zinc-800 px-2 py-1.5 text-[11px]">
      <summary className="cursor-pointer text-zinc-500">
        Exact distances (optional){f.usePoles ? ': poles marked' : ''}
      </summary>
      <div className="flex flex-col gap-1.5 pt-2">
        <span className="text-zinc-500">
          Without poles the AI sizes distances from the athlete's height. For exact distances, mark this camera's poles
          once per session (the {f.test.lines[0]} and {f.test.lines[1]} yd lines, {f.zoneMeters.toFixed(2)} m apart).
        </span>
        {f.station && f.stationMatchesVideo ? (
          <span className="flex items-center gap-1 text-emerald-400">
            <CheckCircle2 className="w-3 h-3" /> Poles marked; used for every clip.
            <button onClick={f.resetStation} className="ml-auto text-zinc-500 hover:text-zinc-300 cursor-pointer" title="Clear and re-mark">
              <RotateCcw className="w-3 h-3" />
            </button>
          </span>
        ) : f.markingStation ? (
          <span className="text-proven">
            On the video: click the <b>{f.test.lines[0]}-yd</b> pole at hip height, then the <b>{f.test.lines[1]}-yd</b> pole.
            Enter <b>{f.zoneMeters.toFixed(2)}</b> m.
          </span>
        ) : (
          <button onClick={f.markStation} disabled={!f.hasVideo} className={`${BTN} h-7`}>
            <Crosshair className="w-3.5 h-3.5" /> Mark the poles
          </button>
        )}
      </div>
    </details>
  );
}

// ── Review flags ──────────────────────────────────────────────────────────
function Review({ s }: { s: Session }) {
  const items = s.plan.flatMap((id) =>
    (s.results[id]?.report.flags ?? []).map((fl, i) => ({ id, key: `${id}:${i}`, fl })),
  );
  const open = items.filter((x) => !s.reviewed.includes(x.key)).length;
  const missing = s.plan.filter((id) => !s.results[id]);
  return (
    <div className="px-3 py-3 flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <Label>Review</Label>
        <span className="font-display text-[15px] text-zinc-100">
          {items.length === 0 ? 'Nothing flagged' : `${open} of ${items.length} flags to check`}
        </span>
        <span className="text-[11px] text-zinc-500">Tick each one after you've looked at it. Retake a test if a flag is real.</span>
      </div>

      {s.plan.map((id, i) => {
        const fl = items.filter((x) => x.id === id);
        if (!fl.length) return null;
        return (
          <div key={id} className="flex flex-col gap-1">
            <div className="flex items-center">
              <Label>{testById(id).short}</Label>
              <button onClick={() => session.goTo(i)} className="ml-auto text-[10px] text-proven cursor-pointer">Retake</button>
            </div>
            {fl.map(({ key, fl: f }) => {
              const done = s.reviewed.includes(key);
              return (
                <button
                  key={key}
                  onClick={() => session.toggleReviewed(key)}
                  className={`flex gap-1.5 p-1.5 rounded-sm border text-left cursor-pointer ${
                    done ? 'border-zinc-800 text-zinc-500' : f.level === 'error' ? 'border-red-800 text-red-300' : 'border-amber-900/70 text-amber-200'
                  }`}
                >
                  <span className={`w-3.5 h-3.5 mt-px shrink-0 rounded-sm border flex items-center justify-center ${done ? 'bg-proven border-proven' : 'border-zinc-600'}`}>
                    {done && <Check className="w-3 h-3 text-white" />}
                  </span>
                  <span className="flex-1">{f.message}</span>
                </button>
              );
            })}
          </div>
        );
      })}

      {missing.length > 0 && (
        <div className="flex flex-col gap-1 text-[11px] text-zinc-500">
          <Label>Not run</Label>
          {missing.map((id) => (
            <button key={id} onClick={() => session.goTo(s.plan.indexOf(id))} className="flex items-center text-left hover:text-zinc-300 cursor-pointer">
              {testById(id).name}{s.skipped.includes(id) ? ' · skipped' : ''}<ChevronRight className="w-3 h-3 ml-auto" />
            </button>
          ))}
        </div>
      )}

      <button onClick={session.toReport} disabled={open > 0} className={BTN_PRIMARY}>
        Build assessment report <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}

// ── Assessment report ─────────────────────────────────────────────────────
function CloudSave({ s }: { s: Session }) {
  const c = useCloud();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!c.enabled) return null;
  if (!c.coach) return <span className="text-[11px] text-zinc-500">Sign in as coach at check-in to save this to PROVEN.</span>;
  if (!s.athleteId) return <NewAthleteFromResult s={s} />;
  if (s.savedSessionId) return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-[11px] text-proven-cyan"><CheckCircle2 className="w-3.5 h-3.5" /> Session closed and saved{msg ? ` · ${msg}` : ''}</span>
      <span className="text-[11px] text-zinc-500">Next: confirm or reject each finding in the athlete's Overview, then build the 4-week plan in Prescribe.</span>
      <button className={BTN_PRIMARY} onClick={() => window.dispatchEvent(new CustomEvent('proven:review-findings'))}>Review findings <ArrowRight className="w-4 h-4" /></button>
    </div>
  );
  return (
    <div className="flex flex-col gap-1">
      <button
        disabled={busy}
        className={BTN_PRIMARY}
        onClick={async () => {
          setBusy(true); setErr(null);
          try {
            const r = await saveAssessment(s, parseHeight(s.heightText));
            setMsg(`${r.measurements} measurements, ${r.findings} limiters, ${r.weak} weak muscles`);
            session.markSaved(r.sessionId);
          } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save'); }
          setBusy(false);
        }}
      >
        <Download className="w-4 h-4" /> {busy ? 'Saving…' : 'Close session · save report'}
      </button>
      {err && <span className="text-[11px] text-red-400">{err} The file download still works.</span>}
    </div>
  );
}

/** No athlete yet (walk-in / new clip): create them from this result, or pick from the roster, then save. */
function NewAthleteFromResult({ s }: { s: Session }) {
  const c = useCloud();
  const parts0 = s.athlete.trim().split(/\s+/);
  const [first, setFirst] = useState(parts0[0] ?? '');
  const [last, setLast] = useState(parts0.slice(1).join(' '));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const name = (a: { first_name: string; last_name: string }) => `${a.first_name} ${a.last_name}`.trim();
  const q = `${first} ${last}`.trim().toLowerCase();
  const matches = q ? c.athletes.filter((a) => name(a).toLowerCase().includes(q)).slice(0, 4) : [];
  return (
    <div className="flex flex-col gap-2 rounded-md border border-proven/50 bg-proven/5 p-3">
      <span className="text-[13px] font-semibold text-zinc-100">Save to an athlete</span>
      <span className="text-[12px] text-zinc-400">This result has no athlete yet. Create the athlete from it, or add it to someone on your roster.</span>
      <div className="grid grid-cols-2 gap-2">
        <input value={first} onChange={(e) => setFirst(e.target.value)} placeholder="First name" className={INPUT} />
        <input value={last} onChange={(e) => setLast(e.target.value)} placeholder="Last name" className={INPUT} />
      </div>
      {matches.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {matches.map((a) => (
            <button key={a.id} onClick={() => session.pickAthlete(a.id, name(a))} className="px-2 py-1 rounded-sm border border-zinc-700 text-[12px] text-zinc-200 hover:border-proven cursor-pointer">
              Add to {name(a)}
            </button>
          ))}
        </div>
      )}
      {err && <span className="text-[12px] text-red-400">{err}</span>}
      <button disabled={busy || !first.trim() || !last.trim()} className={BTN_PRIMARY}
        onClick={async () => {
          setBusy(true); setErr(null);
          const a = await createAthlete(first.trim(), last.trim());
          setBusy(false);
          if (a) session.pickAthlete(a.id, name(a)); else setErr(c.error ?? 'Could not create the athlete.');
        }}>
        {busy ? 'Creating…' : `Create ${`${first} ${last}`.trim() || 'athlete'}`}
      </button>
    </div>
  );
}

function FinalReport({ s }: { s: Session }) {
  const cloud = useCloud();
  const cloudReady = !!(cloud.coach && s.athleteId);
  const [prev, setPrev] = useState<Previous | null>(null);
  useEffect(() => {
    if (!cloud.coach || !s.athleteId) { setPrev(null); return; }
    let live = true;
    void loadPrevious(s.athleteId, s.savedSessionId).then((p) => { if (live) setPrev(p); });
    return () => { live = false; };
  }, [cloud.coach, s.athleteId, s.savedSessionId]);
  const done = s.plan.filter((id) => s.results[id]);
  const priorities = done.flatMap((id) =>
    s.results[id].report.limiters.filter((l) => l.hit).map((l) => ({ id, l })),
  );
  const save = () => {
    const rec = assessmentRecord(s);
    const blob = new Blob([JSON.stringify(rec, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safe = (x: string) => x.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
    a.href = url;
    a.download = `PROVEN-assessment-${safe(s.athlete || 'athlete')}-${rec.completedAt.slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="px-3 py-3 flex flex-col gap-4">
      <div className="relative overflow-hidden rounded-sm border border-proven/50 p-3 bg-[radial-gradient(120%_120%_at_0%_0%,#2D7BFF40,transparent_60%),radial-gradient(80%_80%_at_100%_100%,#FF7A0026,transparent_60%)]">
        <Label>Assessment report</Label>
        <div className="font-display text-[19px] text-white mt-0.5">{s.athlete}</div>
        <div className="text-[11px] text-zinc-400">
          {new Date(s.startedAt).toLocaleDateString()} · {s.heightText}
        </div>
        <div className="flex gap-1.5 mt-2">
          {(['body', 'jump', 'cod', 'sprint'] as Family[]).map((fam) => {
            const ids = s.plan.filter((id) => familyOf(testById(id)) === fam);
            if (!ids.length) return null;
            const d = ids.filter((id) => s.results[id]).length;
            return (
              <div key={fam} className="flex-1 rounded-sm px-1.5 py-1" style={{ background: `${FAMILY[fam].color}14`, boxShadow: `inset 0 0 0 1px ${FAMILY[fam].color}40` }}>
                <div className="flex items-center gap-1"><FamilyIcon family={fam} className="w-3 h-3" /><span className="font-label text-[7px] uppercase tracking-widest text-zinc-400">{FAMILY[fam].name}</span></div>
                <div className="font-metric text-[13px]" style={{ color: FAMILY[fam].color }}>{d}/{ids.length}</div>
              </div>
            );
          })}
        </div>
      </div>

      {prev && (
        <div className="flex flex-col gap-1">
          <Label>Since last assessment · {new Date(prev.date).toLocaleDateString()}</Label>
          <Changes s={s} prev={prev} />
        </div>
      )}

      <div className="flex flex-col gap-1">
        <Label>Development priorities</Label>
        {priorities.length === 0 ? (
          <span className="text-[11px] text-zinc-500">No limiters hit in the tests that have rules.</span>
        ) : (
          priorities.map(({ id, l }) => (
            <div key={`${id}:${l.ruleId}`} className="flex gap-2 p-1.5 rounded-sm border border-proven-orange/50">
              <span className="font-label text-[8px] uppercase tracking-widest text-proven-orange mt-0.5">{testById(id).short}</span>
              <span className="flex-1 text-zinc-300">{l.label}: <span className="text-zinc-500">{l.description}</span></span>
              <span className="font-metric text-[11px] text-proven-cyan">{l.value}</span>
            </div>
          ))
        )}
      </div>

      {done.map((id) => {
        const fam = familyOf(testById(id));
        const r = s.results[id].report;
        return (
          <div key={id} className="flex flex-col gap-1.5 border-t pt-3" style={{ borderColor: `${FAMILY[fam].color}44` }}>
            <span className="flex items-center gap-1.5">
              <FamilyIcon family={fam} />
              <span className="font-display text-[13px] text-zinc-100">{testById(id).name}</span>
            </span>
            {testById(id).kind === 'body' && <BodyCheckMap metrics={r.metrics} />}
            <ArtGate><TestMapView testId={id} data={r.data} faults={findingsOf(id, testById(id).name, r).filter((x) => x.hit).map((x) => x.fault)} /></ArtGate>
            <StatTiles metrics={r.metrics.slice(0, 3)} family={fam} />
            <Benchmarks testId={id} data={r.data} cohort={s.cohort} />
            {r.splits && r.splits.length > 0 && <SplitsChart splits={r.splits} />}
            <ZonesView zones={r.zones} />
            {r.reps && r.reps.length > 1 && <RepBars reps={r.reps} />}
            <MetricTable r={{ ...r, metrics: r.metrics.slice(3) }} />
          </div>
        );
      })}

      <a
        href="/bio/"
        className="flex items-center justify-center gap-2 h-10 px-3 rounded-sm border border-proven-orange/70 text-zinc-100 font-display text-[13px] hover:bg-proven-orange/10"
        style={{ background: 'linear-gradient(90deg,#FF7A0022,#2D7BFF22)' }}
      >
        <Activity className="w-4 h-4 text-proven-orange" /> Bio-diagnostic map · weak &amp; strong muscles
      </a>
      <CloudSave s={s} />
      <div className="flex gap-2">
        <button onClick={save} className={`${cloudReady ? BTN : BTN_PRIMARY} flex-1`}><Download className="w-4 h-4" /> {cloudReady ? 'Download file' : 'Save assessment'}</button>
      </div>
      <div className="flex gap-2">
        <button onClick={session.backToTesting} className={`${BTN} flex-1`}>Back to testing</button>
        <button
          onClick={() => { if (window.confirm(`Start a new athlete? ${s.athlete}'s results stay only in the saved file.`)) session.reset(); }}
          className={`${BTN} flex-1`}
        >
          New athlete
        </button>
      </div>
    </div>
  );
}

export function AssessmentPanel({ flow }: { flow: ProvenFlow | null }) {
  const s = useSession();
  useEffect(() => { if (s.cloudId && !s.savedSessionId) void syncSession(session.get()); }, [s.stage, s.cloudId, s.savedSessionId, s.reviewed.length]);
  if (!flow) return <div className={`p-4 ${LABEL}`}>Loading…</div>;
  return (
    <div className="flex flex-col text-xs text-zinc-300 font-sans bg-zinc-950">
      <StageRail s={s} />
      <AthleteBar s={s} />
      {s.stage === 'checkin' && <CheckIn s={s} />}
      {s.stage === 'screening' && <Screening s={s} />}
      {s.stage === 'testing' && <Testing f={flow} s={s} />}
      {s.stage === 'review' && <Review s={s} />}
      {s.stage === 'report' && <FinalReport s={s} />}
    </div>
  );
}

/** The test-map artwork is male: shown for a male athlete; otherwise say why it is not shown. */
function ArtGate({ children }: { children: React.ReactNode }) {
  const s = useSession();
  const { ctx } = useAthleteContext(s.athleteId);
  if (ctx?.art === 'male') return <>{children}</>;
  if (!ctx) return null;
  return <div className="text-[11px] text-zinc-500">{ctx.art === 'female' ? 'Muscle map: the female artwork for this test is not in PROVEN yet.' : 'Muscle map: set the athlete’s sex on the profile to show it.'}</div>;
}
