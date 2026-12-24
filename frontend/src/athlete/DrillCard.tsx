// The PROVEN drill card in the app: logo header, the drill and its athlete artwork (animated when it
// has a sequence), Start / Action / Finish, the muscle map (athlete front and back for every age
// group and sex, muscles lit by role, muscle tiles), key coaching cues and the progression.
// Every drill name in the app opens it: Today, Prescribe, Path, Knowledge, the plan editor.
import { useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Flag, Gauge, Play, Timer, Footprints, Layers, Check, X } from 'lucide-react';
import LIB from './drillLibrary.json';
import { ART_FILES } from './drillArt';
import { DRILL_EXTRAS } from './drillExtras';
import { MuscleMap } from './MuscleMap';
import { ProvenLockup } from '../proven/brand/ProvenLogo';
import { MapAthlete } from '../proven/testMaps';
import { DrillMeasure, DrillTracker } from './DrillTracker';
import { useMuscleStatus, STATUS_STYLE, type GroupKey, type Status } from '../proven/muscleStatus';
import { FIGS, regionBoxes } from './figureRegions';
import { LabCard } from './lab/LabCard';
import { guideByName } from './lab/labData';
import type { Guide } from './lab/labData';
import { loadScanData } from './lab/scan';
import type { ScanData } from './lab/scan';
import { useGuides } from './lab/useGuides';

export interface LibDrill { name: string; pri: string; cat: string; slug: string; frames: string[]; prim: string[]; sec: string[]; stab: string[]; faults: string[]; reg: string | null; prog: string | null; guide: string | null }
const DRILLS = LIB as LibDrill[];

const norm = (s: string) => s.toLowerCase().replace(/^proven\s*\|\s*/, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
const BY_NAME = new Map<string, LibDrill>();
for (const d of DRILLS) { BY_NAME.set(norm(d.name), d); BY_NAME.set(norm(d.slug), d); }
/** The library drill a name refers to (case, punctuation and the "PROVEN |" prefix ignored). */
export const findDrill = (name: string | null | undefined): LibDrill | null => (name ? BY_NAME.get(norm(name)) ?? null : null);

// ── muscle groups ────────────────────────────────────────────────────────────
interface Group { key: string; label: string; lib: string; muscles: string[] }
const GROUPS: Group[] = [
  { key: 'glutes', label: 'Glutes', lib: 'Glutes', muscles: ['gluteus_maximus', 'gluteus_medius'] },
  { key: 'quadriceps', label: 'Quadriceps', lib: 'Quadriceps', muscles: ['vastus_lateralis', 'vastus_medialis', 'rectus_femoris'] },
  { key: 'hamstrings', label: 'Hamstrings', lib: 'Hamstrings', muscles: ['biceps_femoris', 'semitendinosus'] },
  { key: 'adductors', label: 'Adductors', lib: 'Adductors', muscles: ['adductor_longus_pectineus'] },
  { key: 'calves', label: 'Calves', lib: 'Calves', muscles: ['gastrocnemius', 'soleus'] },
  { key: 'core', label: 'Core', lib: 'Core', muscles: ['rectus_abdominis', 'external_obliques'] },
  { key: 'hip_flexors', label: 'Hip Flexors', lib: 'Hip Flexors*', muscles: ['rectus_femoris', 'sartorius', 'tensor_fasciae_latae'] },
  { key: 'shins', label: 'Shins', lib: 'Shins*', muscles: ['extensor_digitorum_longus'] },
  { key: 'shoulders_arms', label: 'Shoulders & Arms', lib: 'Shoulders & Arms*', muscles: ['deltoids', 'biceps_brachii', 'triceps_brachii'] },
  { key: 'upper_back', label: 'Upper Back', lib: 'Upper Back*', muscles: ['trapezius_upper', 'teres_major', 'latissimus_dorsi'] },
  { key: 'chest', label: 'Chest', lib: 'Chest*', muscles: ['pectoralis_major'] },
];
type Role = 'primary' | 'secondary' | 'stabilizer';
const ROLE: Record<Role, { name: string; color: string; what: string; detail: string }> = {
  primary: { name: 'Primary', color: '#FF7A1A', what: 'Main driver of force', detail: 'drive, extension, power' },
  secondary: { name: 'Secondary', color: '#00E5FF', what: 'Supports the movement', detail: 'control, assist, transfer' },
  stabilizer: { name: 'Stabilizer', color: '#2D7BFF', what: 'Provides alignment and balance', detail: 'posture, control, force efficiency' },
};
const roleOf = (d: LibDrill, g: Group): Role | null => (d.prim.includes(g.lib) ? 'primary' : d.sec.includes(g.lib) ? 'secondary' : d.stab.includes(g.lib) ? 'stabilizer' : null);

const FAULT: Record<string, [string, string, string]> = {
  popping_up: ['Popping up', 'Push back, not up', 'Trunk rise'], long_contact: ['Long ground contact', 'Punch the ground', 'Ground contact (ms)'],
  overstride: ['Overstriding', 'Strike under the hips', 'Touchdown ahead of hip'], low_knee_drive: ['Low knee drive', 'Drive the knee through', 'Knee drive angle'],
  backside_recovery: ['Back-side recovery', 'Quick heel recovery', 'Thigh at toe-off'], rhythm_break: ['Rhythm breaks', 'Hold the rhythm', 'Step rhythm'],
  trunk_control: ['Trunk control', 'Brace and stay tall', 'Trunk angle'], arm_swing: ['Arm swing', 'Drive the arms', 'Arm swing range'], left_right: ['Left–right difference', 'Even both sides', 'Left vs right'],
};

// ── age group, sex and artwork ───────────────────────────────────────────────
type Age = 'a0810' | 'a1113' | 'a1418' | 'acol';
type Sex = 'f' | 'm';
const AGES: [Age, string][] = [['a0810', '8–10'], ['a1113', '11–13'], ['a1418', '14–18'], ['acol', 'College / adult']];
const ageOfYears = (y: number | null | undefined): Age | null => (y == null || !Number.isFinite(y) ? null : y < 11 ? 'a0810' : y < 14 ? 'a1113' : y < 19 ? 'a1418' : 'acol');
export function ageGroup(dob: string | null | undefined): Age | null {
  if (!dob) return null;
  return ageOfYears((Date.now() - new Date(dob).getTime()) / (365.25 * 864e5));
}
const HAVE = new Set(ART_FILES);
const artUrl = (p: string) => `${import.meta.env.BASE_URL}drillcard/${p}`;
/** The athlete's age and sex first, then the same sex at other ages, then the other sex. */
function variants(age: Age, sex: Sex): [Age, Sex][] {
  // nearest age group first
  const NEAR: Record<Age, Age[]> = { a0810: ['a0810', 'a1113', 'a1418', 'acol'], a1113: ['a1113', 'a0810', 'a1418', 'acol'], a1418: ['a1418', 'acol', 'a1113', 'a0810'], acol: ['acol', 'a1418', 'a1113', 'a0810'] };
  const ages = NEAR[age];
  const other: Sex = sex === 'f' ? 'm' : 'f';
  return [...ages.map((a) => [a, sex] as [Age, Sex]), ...ages.map((a) => [a, other] as [Age, Sex])];
}
function pick(age: Age, sex: Sex, file: (a: Age, x: Sex) => string): string | null {
  for (const [a, x] of variants(age, sex)) { const p = file(a, x); if (HAVE.has(p)) return artUrl(p); }
  return null;
}
function drillArt(d: LibDrill, age: Age, sex: Sex): { seq: string[]; frames: { fr: string; src: string }[] } {
  for (const [a, x] of variants(age, sex)) {
    const seq: string[] = [];
    for (let n = 1; n <= 40; n++) { const p = `${d.slug}/${d.slug}_seq${String(n).padStart(2, '0')}_${a}_${x}.webp`; if (!HAVE.has(p)) break; seq.push(artUrl(p)); }
    if (seq.length) return { seq, frames: [] };
  }
  return { seq: [], frames: d.frames.flatMap((fr) => { const src = pick(age, sex, (a, x) => `${d.slug}/${d.slug}_${fr}_${a}_${x}.webp`); return src ? [{ fr, src }] : []; }) };
}
/** The muscle-map athlete for a view: the figure and one mask per muscle group, from the same age/sex set. */
function athleteArt(view: 'front' | 'back', age: Age, sex: Sex): { base: string; key: string } | null {
  for (const [a, x] of variants(age, sex)) {
    const p = `athletes/${view}_${a}_${x}.webp`;
    if (HAVE.has(p) && FIGS[`${view}_${a}_${x}`]) return { base: artUrl(p), key: `${view}_${a}_${x}` };
  }
  return null;
}

const STEP_ICON: Record<string, typeof Play> = { start: Play, action: Footprints, finish: Flag };

/** A drill name that opens its card (plain text when the drill is not in the library). */
export function DrillLink({ name, alias, dob, className = '' }: { name: string; /** the drill to open, when the label is not its name */ alias?: string; dob?: string | null; className?: string }) {
  const d = findDrill(alias ?? name);
  const guides = useGuides();
  const athleteId = useContext(MapAthlete);
  const guide = guideByName(guides, alias ?? name);
  const [open, setOpen] = useState<LibDrill | null>(null);
  const [card, setCard] = useState<Guide | null>(null);
  const [scan, setScan] = useState<ScanData | null>(null);
  useEffect(() => { if (card && !scan) void loadScanData().then(setScan).catch(() => undefined); }, [card, scan]);
  if (!d && !guide) return <span className={className}>{name}</span>;
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); if (guide) setCard(guide); else setOpen(d); }} className={`${className} text-left underline decoration-dotted decoration-[#FF7A1A]/70 underline-offset-4 hover:text-white cursor-pointer`}>{name}</button>
      {card && scan && createPortal(<LabCard g={card} data={scan} stage={null} limiters={[]} athleteId={athleteId ?? ''} guides={guides} onOpen={setCard} onClose={() => setCard(null)} />, document.body)}
      {open && <DrillCard drill={open} dob={dob} onClose={() => setOpen(null)} onOpen={setOpen} />}
    </>
  );
}

const PANEL = 'rounded-2xl border border-[#2D7BFF]/40 bg-[#050b14]/90 shadow-[0_0_24px_rgba(45,123,255,0.12)_inset]';
const H2 = ({ a, b }: { a: string; b: string }) => <div className="text-[15px] sm:text-[17px] font-black italic uppercase tracking-wide">{a} <span className="font-normal text-[#c9d6e8]">— {b}</span></div>;

export function DrillCard({ drill: d, dob, onClose, onOpen }: { drill: LibDrill; dob?: string | null; onClose: () => void; onOpen?: (d: LibDrill) => void }) {
  const athleteId = useContext(MapAthlete);
  const ms = useMuscleStatus(athleteId);
  // the athlete in view sets the artwork's age group and sex; the selects override it
  const [ageSel, setAge] = useState<Age | null>(null);
  const [sexSel, setSex] = useState<Sex | null>(null);
  const age: Age = ageSel ?? ageGroup(dob) ?? ageOfYears(ms?.age) ?? (localStorage.getItem('proven.drillAge') as Age | null) ?? 'a1418';
  const sex: Sex = sexSel ?? ms?.sex ?? (localStorage.getItem('proven.drillSex') as Sex | null) ?? 'f';
  useEffect(() => { try { localStorage.setItem('proven.drillAge', age); localStorage.setItem('proven.drillSex', sex); } catch { /* private mode */ } }, [age, sex]);
  const x = DRILL_EXTRAS[d.slug] ?? {};
  const art = useMemo(() => drillArt(d, age, sex), [d, age, sex]);
  const n = art.seq.length || art.frames.length;
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => { setI(0); setFocus(null); }, [d, age, sex]);
  useEffect(() => {
    if (n < 2) return;
    const ms = art.seq.length ? (i === 0 ? 700 : i === n - 1 ? 1100 : 160) : 1400;
    const t = setTimeout(() => setI((k) => (k + 1) % n), Math.max(ms, hold - Date.now()));
    return () => clearTimeout(t);
  }, [i, n, art.seq.length, hold]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);

  const steps = art.seq.length ? d.frames.map((fr, k) => ({ fr, at: d.frames.length === 1 ? 0 : Math.round(((n - 1) * k) / (d.frames.length - 1)) })) : art.frames.map((f, k) => ({ fr: f.fr, at: k }));
  const activeStep = steps.length ? steps.reduce((b, s, k) => (Math.abs(s.at - i) < Math.abs(steps[b].at - i) ? k : b), 0) : -1;
  const words = d.name.split(' ');
  const chips = [d.pri === 'P1' ? 'Primary' : d.pri === 'P2' ? 'Secondary' : d.pri, ...(d.guide ? d.guide.split(/\s+·\s+(?=Zone)/).map((s) => s.replace(/\s*·\s*/, ': ')) : [])];
  const groups = GROUPS.map((g) => ({ g, role: roleOf(d, g) })).filter((r) => r.role);
  const lit = (role: Role) => groups.filter((r) => r.role === role && (!focus || r.g.key === focus)).flatMap((r) => r.g.muscles);
  const cues: [string, string][] = x.cues ?? d.faults.filter((f) => FAULT[f]).map((f) => [FAULT[f][0], `“${FAULT[f][1]}” · video check: ${FAULT[f][2]}`]);
  const ladder: { t: string; nm: string; me: boolean; icon: typeof Play; open: LibDrill | null }[] = [
    ...(x.base || d.reg ? [{ t: 'Base', nm: x.base ?? d.reg!, me: false, icon: Layers, open: x.base ? null : findDrill(d.reg) }] : []),
    { t: 'Main Drill', nm: d.name, me: true, icon: Gauge, open: null },
    ...(x.advanced || d.prog ? [{ t: 'Advanced', nm: x.advanced ?? d.prog!, me: false, icon: Timer, open: x.advanced ? null : findDrill(d.prog) }] : []),
  ];
  const fig = (['front', 'back'] as const).map((v) => ({ v, a: athleteArt(v, age, sex) }));
  const st = (k: string): Status | null => ms?.groups[k as GroupKey]?.status ?? null;
  const offDrill = ms ? (Object.keys(ms.groups) as GroupKey[]).filter((k) => ms.groups[k]!.status === 'limiter' && !groups.some((r) => r.g.key === k)) : [];
  const labelOf = (k: string) => GROUPS.find((g) => g.key === k)?.label ?? k;
  const tile = (g: Group) => pick(age, sex, (a, s) => `muscles/${g.key}_${a}_${s}.webp`);

  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/85 flex items-start justify-center overflow-y-auto" onClick={onClose}>
      <div className="w-full max-w-4xl h-fit shrink-0 sm:my-6 bg-[radial-gradient(ellipse_at_70%_0%,rgba(45,123,255,0.18),transparent_60%),#02050a] sm:rounded-2xl border border-[#2D7BFF]/40 p-4 sm:p-6 flex flex-col gap-4 text-[#eaf4ff]" onClick={(e) => e.stopPropagation()}>
        {/* header: logo | category */}
        <div className="flex items-center gap-4 border-b border-[#2D7BFF]/30 pb-3">
          <ProvenLockup height={34} theme="dark" />
          <span className="h-8 w-px bg-[#8fa6c0]/50 rotate-12" />
          <span className="text-[15px] sm:text-[18px] tracking-[0.25em] uppercase text-[#dfe8f5]">{d.cat}</span>
          <button type="button" onClick={onClose} className="ml-auto h-10 w-10 rounded-full border border-[#8fa6c0]/50 grid place-items-center text-white hover:border-white cursor-pointer" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        {/* hero: title, description, chips, age/sex — and the drill art */}
        <div className="grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-3 items-center">
          <div className="flex flex-col gap-3">
            <div className="text-[30px] sm:text-[42px] leading-[0.95] font-black italic uppercase">
              {words.length > 1 ? <>{words.slice(0, -1).join(' ')} <span className="text-[#FF7A1A]">{words[words.length - 1]}</span></> : <span className="text-[#FF7A1A]">{d.name}</span>}
            </div>
            {x.desc && <div className="text-[15px] text-[#dfe8f5]">{x.desc}</div>}
            <div className="flex flex-wrap gap-2">
              {chips.map((c, k) => <span key={c} className={`text-[13px] px-3 py-1 rounded-full border ${k === 0 ? 'border-[#FF7A1A] text-[#FF9A4A] bg-[#FF7A1A]/10' : 'border-[#8fa6c0]/60'}`}>{c}</span>)}
            </div>
            <div className="flex gap-2">
              <select value={age} onChange={(e) => setAge(e.target.value as Age)} className="h-10 rounded-lg bg-[#02060c] border border-[#8fa6c0]/50 px-3 text-[15px]">{AGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <select value={sex} onChange={(e) => setSex(e.target.value as Sex)} className="h-10 rounded-lg bg-[#02060c] border border-[#8fa6c0]/50 px-3 text-[15px]"><option value="f">Female</option><option value="m">Male</option></select>
            </div>
          </div>
          {n > 0 && (
            <div className="relative aspect-[4/3] rounded-xl overflow-hidden">
              {(art.seq.length ? art.seq : art.frames.map((f) => f.src)).map((src, k) => (
                <img key={src} src={src} alt={`${d.name} ${k + 1}`} className={`absolute inset-0 w-full h-full object-contain object-bottom ${k === i ? 'opacity-100' : 'opacity-0'} ${art.seq.length ? '' : 'transition-opacity duration-300'}`} />
              ))}
            </div>
          )}
        </div>

        {steps.length > 0 && (
          <div className="grid grid-cols-3 gap-3">
            {(['start', 'action', 'finish'] as const).map((name) => {
              const k = steps.findIndex((s) => s.fr === name);
              const Icon = STEP_ICON[name];
              const on = k >= 0 && k === activeStep;
              return (
                <button key={name} type="button" disabled={k < 0} onClick={() => { setI(steps[k].at); setHold(Date.now() + 2500); }}
                  className={`h-12 sm:h-14 rounded-xl border flex items-center justify-center gap-2 text-[16px] sm:text-[19px] font-bold capitalize cursor-pointer disabled:opacity-35 disabled:cursor-default ${on ? 'border-[#FF7A1A] bg-gradient-to-b from-[#FF7A1A]/30 to-[#FF7A1A]/5 shadow-[0_0_18px_rgba(255,122,0,0.45)]' : 'border-[#8fa6c0]/50'}`}>
                  <Icon className={`w-5 h-5 ${on ? 'text-[#FF7A1A] fill-[#FF7A1A]' : ''}`} /> {name}
                </button>
              );
            })}
          </div>
        )}

        {/* muscle map */}
        <section className={`${PANEL} p-3 sm:p-4 flex flex-col gap-3`}>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <H2 a="Muscle map" b="what it trains" />
            <span className="ml-auto text-[12px] text-[#c9d6e8]">Tap a muscle to see it on the athlete.</span>
          </div>
          <div className="grid md:grid-cols-[auto_minmax(0,1fr)] gap-4 items-center">
            <div className="flex justify-center gap-2">
              {fig.every((f) => f.a)
                ? fig.map(({ v, a }) => {
                  const f = FIGS[a!.key];
                  const glow = (k: string, color: string) => regionBoxes(f, v, k).map((b, j) => (
                    <span key={`${k}${j}`} className="absolute rounded-[50%] pointer-events-none" style={{ left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%`, background: `radial-gradient(closest-side, ${color}cc 0%, ${color}55 55%, transparent 100%)`, mixBlendMode: 'screen', filter: 'blur(2px)' }} />
                  ));
                  return (
                    <div key={v} className="relative h-[300px]" style={{ aspectRatio: `${f.w} / ${f.h}` }}>
                      <img src={a!.base} alt={`Athlete ${v}`} className="absolute inset-0 w-full h-full" />
                      {groups.filter((r) => !focus || r.g.key === focus).flatMap((r) => glow(r.g.key, ROLE[r.role!].color))}
                      {(Object.keys(ms?.groups ?? {}) as GroupKey[]).filter((k) => !focus || k === focus).flatMap((k) => {
                        const s2 = st(k)!;
                        return regionBoxes(f, v, k).map((b, j) => (
                          <span key={`s${k}${j}`} className={`absolute rounded-[50%] pointer-events-none ${s2 === 'limiter' ? 'proven-status-limiter' : 'proven-status-strength'}`}
                            style={{ left: `${b.left - 1}%`, top: `${b.top - 0.5}%`, width: `${b.width + 2}%`, height: `${b.height + 1}%`, border: `2px solid ${STATUS_STYLE[s2].color}`, boxShadow: `0 0 10px ${STATUS_STYLE[s2].color}, inset 0 0 8px ${STATUS_STYLE[s2].color}99` }} />
                        ));
                      })}
                    </div>
                  );
                })
                : <MuscleMap target={lit('primary')} support={[...lit('secondary'), ...lit('stabilizer')]} height={240} legend={false} />}
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
              {groups.map(({ g, role }) => {
                const r = ROLE[role!];
                const src = tile(g);
                const on = focus === g.key;
                const s2 = st(g.key);
                const sc = s2 ? STATUS_STYLE[s2] : null;
                return (
                  <button key={g.key} type="button" onClick={() => setFocus(on ? null : g.key)} title={ms?.groups[g.key as GroupKey]?.why.join('\n')}
                    className={`relative rounded-xl border-2 overflow-hidden flex flex-col items-center justify-end text-center aspect-[5/6] cursor-pointer bg-[#03070d] ${on ? 'scale-[1.04]' : ''} ${s2 === 'limiter' ? 'proven-pulse-limiter' : ''}`}
                    style={{ borderColor: r.color, boxShadow: sc ? `0 0 0 3px ${sc.color}, 0 0 18px ${sc.color}aa` : `0 0 ${on ? 22 : 12}px ${r.color}66` }}>
                    {sc && <span className="absolute top-1 left-1 right-1 z-10 text-[9px] font-black tracking-wider rounded-sm text-black" style={{ background: sc.color }}>{sc.name.toUpperCase()}</span>}
                    {src ? <img src={src} alt={g.label} className="w-full flex-1 min-h-0 object-cover" /> : <><span className="flex-1 w-full" style={{ background: `radial-gradient(circle at 50% 45%, ${r.color}55, transparent 65%)` }} /><span className="text-[11px] font-extrabold uppercase leading-tight px-1 pt-1 break-words">{g.label}</span></>}
                    <span className="mb-1.5 mt-1 text-[10px] px-2 rounded-full border" style={{ borderColor: r.color, color: r.color }}>{r.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid sm:grid-cols-[auto_1fr_1fr_1fr] gap-3 items-center rounded-xl border border-[#2D7BFF]/30 px-3 py-2">
            <span className="text-[14px] font-black italic uppercase">Muscle role key</span>
            {(Object.keys(ROLE) as Role[]).map((k) => (
              <div key={k} className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-md shrink-0" style={{ background: ROLE[k].color, boxShadow: `0 0 10px ${ROLE[k].color}` }} />
                <div className="leading-tight"><div className="text-[13px] font-extrabold uppercase">{ROLE[k].name}</div><div className="text-[11px] text-[#c9d6e8]">{ROLE[k].what}<br />({ROLE[k].detail})</div></div>
              </div>
            ))}
          </div>
          <div className="grid sm:grid-cols-[auto_1fr_1fr] gap-3 items-center rounded-xl border border-[#2D7BFF]/30 px-3 py-2">
            <span className="text-[14px] font-black italic uppercase leading-tight">Athlete status<br /><span className="text-[11px] font-normal not-italic normal-case text-[#c9d6e8]">{!athleteId ? 'Open from an athlete to see theirs' : !ms ? 'Loading…' : Object.keys(ms.groups).length ? `${ms.name ?? 'Athlete'} · ${ms.date ? `assessment ${ms.date}` : 'latest results'}` : `${ms.name ?? 'Athlete'} · no assessment results yet`}</span></span>
            {(Object.keys(STATUS_STYLE) as Status[]).map((k) => (
              <div key={k} className="flex items-center gap-2">
                <span className={`w-8 h-8 rounded-md shrink-0 border-2 ${k === 'limiter' ? 'proven-status-limiter' : ''}`} style={{ borderColor: STATUS_STYLE[k].color, boxShadow: `0 0 10px ${STATUS_STYLE[k].color}` }} />
                <div className="leading-tight"><div className="text-[13px] font-extrabold uppercase" style={{ color: STATUS_STYLE[k].color }}>{STATUS_STYLE[k].name}</div><div className="text-[11px] text-[#c9d6e8]">{STATUS_STYLE[k].what}</div></div>
              </div>
            ))}
          </div>
          {(groups.some((r) => st(r.g.key)) || offDrill.length > 0) && (
            <div className="flex flex-col gap-1 text-[12px] text-[#dfe8f5]">
              {groups.filter((r) => st(r.g.key)).map((r) => {
                const x = ms!.groups[r.g.key as GroupKey]!;
                return <div key={r.g.key}><span className="font-extrabold uppercase" style={{ color: STATUS_STYLE[x.status].color }}>{r.g.label} · {STATUS_STYLE[x.status].name}</span> — {x.why.join('; ')}</div>;
              })}
              {offDrill.length > 0 && <div className="text-[#c9d6e8]">Limiters this drill does not train: {offDrill.map(labelOf).join(', ')}</div>}
            </div>
          )}
        </section>

        <DrillMeasure drill={d.name} />
        {athleteId && <DrillTracker athleteId={athleteId} drill={d.name} />}

        {/* coaching cues · progression */}
        <div className="grid sm:grid-cols-2 gap-4">
          {cues.length > 0 && (
            <section className={`${PANEL} p-3 sm:p-4 flex flex-col gap-2`}>
              <H2 a="Key coaching cues" b="the what" />
              {cues.map(([t, c]) => (
                <div key={t} className="flex items-center gap-3 rounded-xl border border-[#8fa6c0]/35 bg-[#02060c] px-3 py-2">
                  <span className="w-7 h-7 rounded-full bg-[#FF7A1A] grid place-items-center shrink-0 shadow-[0_0_10px_rgba(255,122,0,0.6)]"><Check className="w-4 h-4 text-black" strokeWidth={3} /></span>
                  <div className="leading-tight"><div className="text-[15px] font-bold">{t}</div><div className="text-[13px] text-[#dfe8f5]">{c}</div></div>
                </div>
              ))}
            </section>
          )}
          {ladder.length > 1 && (
            <section className={`${PANEL} p-3 sm:p-4 flex flex-col gap-2`}>
              <H2 a="Progression" b="the how" />
              {ladder.map(({ t, nm, me, icon: Icon, open }) => (
                <button key={t} type="button" disabled={!open || !onOpen} onClick={() => open && onOpen?.(open)}
                  className={`flex items-center gap-3 text-left rounded-xl border px-3 py-2.5 ${me ? 'border-[#FF7A1A] bg-[#FF7A1A]/10 shadow-[0_0_18px_rgba(255,122,0,0.35)]' : 'border-[#8fa6c0]/35'} ${open && onOpen ? 'cursor-pointer hover:border-[#00E5FF]/70' : 'cursor-default'}`}>
                  <span className="w-10 h-10 rounded-full border border-[#8fa6c0]/50 grid place-items-center shrink-0"><Icon className="w-5 h-5" /></span>
                  <div className="leading-tight"><div className="text-[13px] text-[#c9d6e8]">{t}</div><div className={`font-bold ${me ? 'text-[19px]' : 'text-[16px]'}`}>{nm}</div></div>
                </button>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
