// The PROVEN drill card in the app: the drill's artwork (animated when it has a sequence),
// the muscles it works (primary / secondary / stabilizer), the limiters it fixes with the cue
// and the video check, and its progression (easier · this drill · harder).
// Every drill name in the app opens it: Today, Prescribe, Path, Knowledge, the plan editor.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import LIB from './drillLibrary.json';
import { ART_FILES } from './drillArt';
import { MuscleMap } from './MuscleMap';

export interface LibDrill { name: string; pri: string; cat: string; slug: string; frames: string[]; prim: string[]; sec: string[]; stab: string[]; faults: string[]; reg: string | null; prog: string | null; guide: string | null }
const DRILLS = LIB as LibDrill[];

const norm = (s: string) => s.toLowerCase().replace(/^proven\s*\|\s*/, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
const BY_NAME = new Map<string, LibDrill>();
for (const d of DRILLS) { BY_NAME.set(norm(d.name), d); BY_NAME.set(norm(d.slug), d); }
/** The library drill a name refers to (case, punctuation and the "PROVEN |" prefix ignored). */
export const findDrill = (name: string | null | undefined): LibDrill | null => (name ? BY_NAME.get(norm(name)) ?? null : null);

// card muscle groups → the app's muscle map
const GROUP_MUSCLES: Record<string, string[]> = {
  Glutes: ['gluteus_maximus', 'gluteus_medius'], Quadriceps: ['vastus_lateralis', 'vastus_medialis', 'rectus_femoris'],
  Hamstrings: ['biceps_femoris', 'semitendinosus'], Adductors: ['adductor_longus_pectineus'], Calves: ['gastrocnemius', 'soleus'],
  Core: ['rectus_abdominis', 'external_obliques'], 'Hip Flexors*': ['rectus_femoris', 'sartorius', 'tensor_fasciae_latae'],
  'Shins*': ['extensor_digitorum_longus'], 'Shoulders & Arms*': ['deltoids', 'biceps_brachii', 'triceps_brachii'],
  'Upper Back*': ['trapezius_upper', 'teres_major', 'latissimus_dorsi'], 'Chest*': ['pectoralis_major'],
};
const muscles = (groups: string[]) => [...new Set(groups.flatMap((g) => GROUP_MUSCLES[g] ?? []))];
const label = (g: string) => g.replace('*', '');

const FAULT: Record<string, [string, string, string]> = {
  popping_up: ['Popping up', 'Push back, not up', 'Trunk rise'], long_contact: ['Long ground contact', 'Punch the ground', 'Ground contact (ms)'],
  overstride: ['Overstriding', 'Strike under the hips', 'Touchdown ahead of hip'], low_knee_drive: ['Low knee drive', 'Drive the knee through', 'Knee drive angle'],
  backside_recovery: ['Back-side recovery', 'Quick heel recovery', 'Thigh at toe-off'], rhythm_break: ['Rhythm breaks', 'Hold the rhythm', 'Step rhythm'],
  trunk_control: ['Trunk control', 'Brace and stay tall', 'Trunk angle'], arm_swing: ['Arm swing', 'Drive the arms', 'Arm swing range'], left_right: ['Left–right difference', 'Even both sides', 'Left vs right'],
};

type Age = 'a0810' | 'a1113' | 'a1418' | 'acol';
type Sex = 'f' | 'm';
const AGES: [Age, string][] = [['a0810', '8–10'], ['a1113', '11–13'], ['a1418', '14–18'], ['acol', 'College / adult']];
export function ageGroup(dob: string | null | undefined): Age | null {
  if (!dob) return null;
  const y = (Date.now() - new Date(dob).getTime()) / (365.25 * 864e5);
  return !Number.isFinite(y) ? null : y < 11 ? 'a0810' : y < 14 ? 'a1113' : y < 19 ? 'a1418' : 'acol';
}

const HAVE = new Set(ART_FILES);
/** Closest artwork: the athlete's age and sex, then the same sex at other ages, then the other sex. */
function variants(age: Age, sex: Sex): [Age, Sex][] {
  const ages = [age, ...(['a1418', 'acol', 'a1113', 'a0810'] as Age[]).filter((a) => a !== age)];
  const other: Sex = sex === 'f' ? 'm' : 'f';
  return [...ages.map((a) => [a, sex] as [Age, Sex]), ...ages.map((a) => [a, other] as [Age, Sex])];
}
const artUrl = (p: string) => `${import.meta.env.BASE_URL}drillcard/${p}`;
function artOf(d: LibDrill, age: Age, sex: Sex): { seq: string[]; frames: { fr: string; src: string }[] } {
  for (const [a, x] of variants(age, sex)) {
    const seq: string[] = [];
    for (let n = 1; n <= 40; n++) { const p = `${d.slug}/${d.slug}_seq${String(n).padStart(2, '0')}_${a}_${x}.webp`; if (!HAVE.has(p)) break; seq.push(artUrl(p)); }
    if (seq.length) return { seq, frames: [] };
  }
  const frames = d.frames.flatMap((fr) => {
    for (const [a, x] of variants(age, sex)) { const p = `${d.slug}/${d.slug}_${fr}_${a}_${x}.webp`; if (HAVE.has(p)) return [{ fr, src: artUrl(p) }]; }
    return [];
  });
  return { seq: [], frames };
}

/** A drill name that opens its card (plain text when the drill is not in the library). */
export function DrillLink({ name, alias, dob, className = '' }: { name: string; /** the drill to open, when the label is not its name */ alias?: string; dob?: string | null; className?: string }) {
  const d = findDrill(alias ?? name);
  const [open, setOpen] = useState<LibDrill | null>(null);
  if (!d) return <span className={className}>{name}</span>;
  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(d); }} className={`${className} text-left underline decoration-dotted decoration-[#FF7A1A]/70 underline-offset-4 hover:text-white cursor-pointer`}>{name}</button>
      {open && <DrillCard drill={open} dob={dob} onClose={() => setOpen(null)} onOpen={setOpen} />}
    </>
  );
}

export function DrillCard({ drill: d, dob, onClose, onOpen }: { drill: LibDrill; dob?: string | null; onClose: () => void; onOpen?: (d: LibDrill) => void }) {
  const [age, setAge] = useState<Age>(() => ageGroup(dob) ?? (localStorage.getItem('proven.drillAge') as Age) ?? 'a1418');
  const [sex, setSex] = useState<Sex>(() => (localStorage.getItem('proven.drillSex') as Sex) ?? 'f');
  useEffect(() => { try { localStorage.setItem('proven.drillAge', age); localStorage.setItem('proven.drillSex', sex); } catch { /* private mode */ } }, [age, sex]);
  const art = useMemo(() => artOf(d, age, sex), [d, age, sex]);
  const n = art.seq.length || art.frames.length;
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(0);
  useEffect(() => { setI(0); }, [d, age, sex]);
  useEffect(() => {
    if (n < 2) return;
    const ms = art.seq.length ? (i === 0 ? 700 : i === n - 1 ? 1100 : 160) : 1400;
    const t = setTimeout(() => setI((k) => (k + 1) % n), Math.max(ms, hold - Date.now()));
    return () => clearTimeout(t);
  }, [i, n, art.seq.length, hold]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);

  // step buttons: the drill's phases; on a sequence they jump to the matching frame
  const steps = art.seq.length ? d.frames.map((fr, k) => ({ fr, at: d.frames.length === 1 ? 0 : Math.round(((n - 1) * k) / (d.frames.length - 1)) })) : art.frames.map((f, k) => ({ fr: f.fr, at: k }));
  const activeStep = steps.reduce((b, s, k) => (Math.abs(s.at - i) < Math.abs(steps[b].at - i) ? k : b), 0);
  const words = d.name.split(' ');
  const faults = d.faults.filter((f) => FAULT[f]);
  const ladder: [string, string, boolean][] = [...(d.reg ? [['Easier', d.reg, false] as [string, string, boolean]] : []), ['This drill', d.name, true], ...(d.prog ? [['Harder', d.prog, false] as [string, string, boolean]] : [])];
  const roles: [string, string, string[]][] = [['Primary', '#FF7A1A', d.prim], ['Secondary', '#00E5FF', d.sec], ['Stabilizer', '#2D7BFF', d.stab]];

  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/80 flex items-start justify-center overflow-y-auto" onClick={onClose}>
      <div className="w-full max-w-3xl h-fit shrink-0 my-0 sm:my-6 bg-[#03060b] sm:rounded-2xl border border-[#00E5FF]/30 shadow-[0_0_40px_rgba(0,229,255,0.12)] p-4 sm:p-6 flex flex-col gap-4 text-[#eaf4ff]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-[11px] tracking-wider text-[#8fa6c0] uppercase">{d.cat}</div>
            <div className="text-[26px] sm:text-[32px] leading-none font-black italic uppercase">
              {words.length > 1 ? <>{words.slice(0, -1).join(' ')} <span className="text-[#FF7A1A]">{words[words.length - 1]}</span></> : <span className="text-[#FF7A1A]">{d.name}</span>}
            </div>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className={`text-[11px] px-2.5 py-1 rounded-full border ${d.pri === 'P1' ? 'border-[#FF7A1A] text-[#FF7A1A]' : 'border-[#00E5FF]/40'}`}>{d.pri} priority</span>
              {d.guide && <span className="text-[11px] px-2.5 py-1 rounded-full border border-[#00E5FF]/40">{d.guide}</span>}
            </div>
          </div>
          <button type="button" onClick={onClose} className="h-9 w-9 rounded-full border border-[#2A3A56] text-zinc-300 hover:text-white cursor-pointer" aria-label="Close">✕</button>
        </div>

        <div className="flex flex-wrap gap-2">
          <select value={age} onChange={(e) => setAge(e.target.value as Age)} className="h-9 rounded-lg bg-[#02060c] border border-[#00E5FF]/35 px-2 text-sm">{AGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select value={sex} onChange={(e) => setSex(e.target.value as Sex)} className="h-9 rounded-lg bg-[#02060c] border border-[#00E5FF]/35 px-2 text-sm"><option value="f">Female</option><option value="m">Male</option></select>
        </div>

        {n > 0 && (
          <div>
            <div className="relative aspect-[16/10] rounded-xl overflow-hidden bg-[radial-gradient(ellipse_at_50%_92%,rgba(0,229,255,0.22),transparent_55%),#02060c]">
              {(art.seq.length ? art.seq : art.frames.map((f) => f.src)).map((src, k) => (
                <img key={src} src={src} alt={`${d.name} ${k + 1}`} className={`absolute inset-[4%] w-[92%] h-[92%] object-contain object-bottom ${k === i ? 'opacity-100' : 'opacity-0'} ${art.seq.length ? '' : 'transition-opacity duration-300'}`} />
              ))}
              {art.seq.length > 1 && <div className="absolute left-[8%] right-[8%] bottom-[3%] h-[3px] rounded bg-[#00E5FF]/20"><div className="h-full rounded bg-[#FF7A1A] shadow-[0_0_10px_#FF7A1A]" style={{ width: `${(i / (n - 1)) * 100}%` }} /></div>}
            </div>
            {steps.length > 1 && (
              <div className="flex gap-2 mt-2">
                {steps.map((s, k) => (
                  <button key={s.fr} type="button" onClick={() => { setI(s.at); setHold(Date.now() + 2500); }} className={`flex-1 h-10 rounded-lg border text-[12px] capitalize cursor-pointer ${k === activeStep ? 'border-[#FF7A1A] text-white bg-[#FF7A1A]/10 shadow-[0_0_14px_rgba(255,122,0,0.4)]' : 'border-[#00E5FF]/35 text-[#8fa6c0]'}`}>{s.fr}</button>
                ))}
              </div>
            )}
          </div>
        )}

        <section className="rounded-xl border border-[#00E5FF]/25 bg-[#060d16] p-4">
          <div className="text-[11px] tracking-wider text-[#8fa6c0] uppercase mb-3">What it works — the why</div>
          <div className="flex flex-col sm:flex-row gap-4 items-center">
            <MuscleMap target={muscles(d.prim)} support={muscles([...d.sec, ...d.stab])} height={200} legend={false} />
            <div className="flex-1 flex flex-col gap-2 w-full">
              {roles.filter(([, , g]) => g.length).map(([r, c, g]) => (
                <div key={r}>
                  <div className="text-[11px] font-bold" style={{ color: c }}>{r}</div>
                  <div className="flex flex-wrap gap-1 mt-0.5">{g.map((m) => <span key={m} className="text-[12px] px-2 py-0.5 rounded-full border" style={{ borderColor: `${c}80` }}>{label(m)}</span>)}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="grid sm:grid-cols-2 gap-4">
          {faults.length > 0 && (
            <section className="rounded-xl border border-[#00E5FF]/25 bg-[#060d16] p-4 flex flex-col gap-2">
              <div className="text-[11px] tracking-wider text-[#8fa6c0] uppercase">Limiters it fixes — the what</div>
              {faults.map((f) => (
                <div key={f} className="rounded-lg border border-[#00E5FF]/20 bg-[#040a12] px-3 py-2">
                  <div className="text-sm font-bold flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-[#FF7A1A] shadow-[0_0_8px_#FF7A1A]" />{FAULT[f][0]}</div>
                  <div className="text-[12px] text-[#8fa6c0]">Cue: “{FAULT[f][1]}” · video check: {FAULT[f][2]}</div>
                </div>
              ))}
            </section>
          )}
          {ladder.length > 1 && (
            <section className="rounded-xl border border-[#00E5FF]/25 bg-[#060d16] p-4 flex flex-col gap-2">
              <div className="text-[11px] tracking-wider text-[#8fa6c0] uppercase">Progression — the how</div>
              {ladder.map(([t, nm, me]) => {
                const next = me ? null : findDrill(nm);
                return (
                  <button key={t} type="button" disabled={!next || !onOpen} onClick={() => next && onOpen?.(next)}
                    className={`text-left rounded-lg border px-3 py-2 ${me ? 'border-[#FF7A1A] bg-[#FF7A1A]/5 shadow-[0_0_14px_rgba(255,122,0,0.3)]' : 'border-[#00E5FF]/20'} ${next && onOpen ? 'cursor-pointer hover:border-[#00E5FF]/60' : 'cursor-default'}`}>
                    <div className="text-[11px] text-[#8fa6c0]">{t}</div>
                    <div className="text-sm font-bold">{nm}</div>
                  </button>
                );
              })}
            </section>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
