// The drill / exercise card, opened as a pop-up: How to (demo, muscle map, dose for the athlete's
// stage, how it's measured, what to watch for, easier / harder) and My tracking (every set saved).
import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Play, X } from 'lucide-react';
import { DrillTracker } from '../DrillTracker';
import { SetupStrip } from './Setup';
import { bestSide, loadSide, paintSide, ROLE_WORD } from './scan';
import type { Lit, ScanData, SideAssets } from './scan';
import { DemoImg } from './DemoImg';
import { CATEGORY, demosFor, doseFor, faultName, framesOf, musclesOfExercise, videoUrl } from './labData';
import type { Guide, Limiter } from './labData';

const LBL = 'font-label text-[10px] tracking-[.08em] text-[#8ea3cf] uppercase';
const BOX = 'rounded-[14px] border border-[#2D7BFF]/35 bg-[#0a1534]';

/** A small, still body map of the muscles a drill works, coloured by role. */
export function MiniScan({ data, muscles, height = 200 }: { data: ScanData; muscles: [number, 1 | 2 | 3][]; height?: number }) {
  const [v, setV] = useState<SideAssets | null>(null);
  const a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null), c = useRef<HTMLCanvasElement>(null);
  const side = bestSide(data, muscles.filter(([, r]) => r === 1).map(([i]) => i));
  useEffect(() => { let on = true; void loadSide(side).then((s) => on && setV(s)).catch(() => undefined); return () => { on = false; }; }, [side]);
  useEffect(() => { if (v && a.current && b.current && c.current) paintSide(v, new Map<number, Lit>(muscles), a.current, b.current, c.current); }, [v, muscles]);
  const [w, h] = data.dims[side];
  return (
    <div className="relative mx-auto" style={{ height, aspectRatio: `${w}/${h}`, filter: 'drop-shadow(0 0 12px rgba(0,229,255,.35))' }}>
      <canvas ref={a} className="absolute inset-0 w-full h-full" /><canvas ref={b} className="absolute inset-0 w-full h-full" /><canvas ref={c} className="absolute inset-0 w-full h-full" />
    </div>
  );
}

function Demo({ g, dose }: { g: Guide; dose: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const { list, pick } = demosFor(g, dose);
  const [i, setI] = useState(pick);
  useEffect(() => setI(pick), [g.id, pick]);
  const vid = useRef<HTMLVideoElement>(null);
  useEffect(() => { let on = true; setUrl(null); if (g.video) void videoUrl(g.video).then((u) => on && setUrl(u)); return () => { on = false; }; }, [g.video]);
  useEffect(() => { if (vid.current) vid.current.playbackRate = slow ? 0.5 : 1; }, [slow, url]);
  if (g.video && url) return (
    <div className="relative h-full rounded-xl overflow-hidden bg-black">
      <video ref={vid} src={url} crossOrigin="anonymous" className="w-full h-full object-contain" autoPlay muted loop playsInline controls={false} />
      <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">Demo · how to</span>
      <button type="button" onClick={() => setSlow((s) => !s)} className="absolute right-2 bottom-2 rounded-md border border-white/60 bg-black/60 px-2 text-[12px] font-bold text-white">{slow ? '1×' : '0.5×'}</button>
    </div>
  );
  const d = list[Math.min(i, list.length - 1)];
  if (d) return (
    <div className="relative h-full rounded-xl overflow-hidden bg-[#02060f] border border-[#2D7BFF]/30 grid place-items-center">
      <DemoImg src={d.src} alt={`${g.name} demo${d.label ? ` · ${d.label}` : ''}`} className="max-h-full max-w-full object-contain" />
      <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">Demo · how to</span>
      {list.length > 1 && (
        <div className="absolute right-2 top-2 flex gap-1" role="tablist" aria-label="Distance">
          {list.map((x, k) => (
            <button key={x.src} type="button" role="tab" aria-selected={k === i} onClick={() => setI(k)}
              className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold border ${k === i ? 'border-[#00E5FF] bg-[#00E5FF]/25 text-white' : 'border-white/40 bg-black/60 text-[#c9d6e8]'}`}>{x.label}</button>
          ))}
        </div>
      )}
    </div>
  );
  return null;
}

export function LabCard({ g, data, stage, limiters, athleteId, guides, onOpen, onClose, onStart }: {
  g: Guide; data: ScanData; stage: string | null; limiters: Limiter[]; athleteId: string; guides: Guide[];
  onOpen: (g: Guide) => void; onClose: () => void; onStart?: (g: Guide, dose: string | null) => void;
}) {
  const [tab, setTab] = useState<'how' | 'track'>('how');
  const [watch, setWatch] = useState(false);
  const [research, setResearch] = useState(false);
  useEffect(() => { setTab('how'); setWatch(false); setResearch(false); }, [g.id]);
  const { summary, frames } = framesOf(g.instructions);
  const muscles = musclesOfExercise(data, g.name);
  const counts = [1, 2, 3].map((r) => muscles.filter(([, x]) => x === r).length);
  const dose = doseFor(g, stage);
  const fixes = limiters.filter((l) => g.faults.includes(l.fault));
  const others = g.faults.filter((f) => !fixes.some((l) => l.fault === f));
  const byName = (n: string | null) => (n ? guides.find((x) => x.name.toLowerCase() === n.toLowerCase()) ?? null : null);
  const easier = byName(g.regression), harder = byName(g.progression);
  const hasDemo = !!(g.video || g.gif);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    setWide(false);
    const src = demosFor(g).list[0]?.src;
    if (!src || g.video) return;
    const im = new Image(); im.onload = () => setWide(im.naturalWidth / im.naturalHeight > 1.3); im.src = src;
  }, [g]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#02050d]/75 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label={g.name} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-[560px] max-h-[92vh] overflow-y-auto rounded-t-[22px] sm:rounded-[22px] bg-[#071027] border-t sm:border border-[#2D7BFF]/50 shadow-[0_-10px_40px_rgba(45,123,255,.25)] text-[#dbe7ff] pb-4">
        <div className="sticky top-0 z-10 bg-[#071027] px-4 pt-2 pb-2">
          <div className="mx-auto mb-2 h-[5px] w-11 rounded bg-[#2D7BFF] sm:hidden" />
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Close" onClick={onClose} className="w-9 h-9 shrink-0 rounded-full border border-[#2D7BFF]/50 grid place-items-center text-white"><X className="w-4 h-4" /></button>
            <div className="min-w-0 flex-1">
              <div className={LBL}>{g.category && ['strength', 'conditioning'].includes(g.category) ? 'Exercise card' : 'Drill card'} · {CATEGORY[g.category ?? ''] ?? 'Drill'}</div>
              <div className="font-metric text-[20px] font-bold text-white leading-tight">{g.name}</div>
            </div>
          </div>
          {(fixes.length > 0 || others.length > 0) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {fixes.map((l) => <span key={l.fault} className="rounded-full border border-[#FF4D00] bg-[#FF4D00]/15 px-2.5 py-0.5 text-[12px] font-semibold text-[#ffd0b8]">Fixes: {l.name}</span>)}
              {others.map((f) => <span key={f} className="rounded-full border border-[#2D7BFF]/50 px-2.5 py-0.5 text-[12px] text-[#c9d6e8]">{faultName(f)}</span>)}
            </div>
          )}
          <div role="tablist" className="mt-3 grid grid-cols-2 gap-1 rounded-full border border-[#2D7BFF]/35 bg-[#0a1534] p-1">
            {([['how', 'How to'], ['track', 'My tracking']] as const).map(([k, n]) => (
              <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`h-9 rounded-full text-[14px] font-semibold ${tab === k ? 'bg-[#13214a] text-white shadow-[inset_0_0_0_1px_#2D7BFF,0_0_12px_rgba(45,123,255,.4)]' : 'text-[#8ea3cf]'}`}>{n}</button>
            ))}
          </div>
        </div>

        {tab === 'how' ? (
          <div className="px-4 flex flex-col gap-3">
            {hasDemo && wide && <div style={{ aspectRatio: '2 / 1' }}><Demo g={g} dose={dose?.dose ?? null} /></div>}
            <div className={`grid gap-2 ${hasDemo && !wide ? 'grid-cols-[1.35fr_1fr]' : 'grid-cols-1'}`} style={{ height: hasDemo && wide ? 190 : 230 }}>
              {hasDemo && !wide && <Demo g={g} dose={dose?.dose ?? null} />}
              <div className="rounded-xl border border-[#00E5FF]/45 bg-[#02060f] p-2 flex flex-col">
                <div className="flex-1 min-h-0">{muscles.length ? <MiniScan data={data} muscles={muscles} height={hasDemo && !wide ? 150 : 140} /> : <div className="h-full grid place-items-center text-[12px] text-[#8ea3cf]">No muscle links for this drill.</div>}</div>
                {muscles.length > 0 && (
                  <div className="text-[12px] leading-5">
                    {counts.map((n, i) => n ? <div key={i}><span style={{ color: ['#00E5FF', '#4D8DFF', '#7E93C9'][i] }}>●</span> {ROLE_WORD[i + 1]} · {n}</div> : null)}
                  </div>
                )}
              </div>
            </div>
            <SetupStrip id={g.id} dose={dose?.dose ?? null} />
            {summary && <p className="text-[13.5px] leading-relaxed text-[#c9d6e8]">{summary}</p>}
            {frames.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className={LBL}>Frame by frame</div>
                <ol className="flex flex-col gap-1.5">
                  {frames.map((f, i) => (
                    <li key={i} className="flex gap-2.5 rounded-xl border border-[#2D7BFF]/25 bg-[#0a1534] px-3 py-2 text-[13.5px] leading-snug">
                      <span className="w-6 h-6 shrink-0 rounded-full bg-[#2D7BFF]/25 text-[#9cc0ff] grid place-items-center font-metric text-[12px] font-bold">{i + 1}</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {dose && (
              <div className={`${BOX} px-3 py-2.5 flex items-center justify-between gap-3`}>
                <div><div className={LBL}>Your dose · {dose.stage}</div><div className="font-metric text-[22px] font-bold text-white">{dose.dose}</div></div>
                {g.doses[`S${Number(dose.stage[1]) + 1}`] && <div className="text-right text-[12px] text-[#8ea3cf]">Next · {g.doses[`S${Number(dose.stage[1]) + 1}`]}</div>}
              </div>
            )}
            {g.measures.length > 0 && (
              <div className="grid grid-cols-3 gap-1.5">
                {g.measures.slice(0, 6).map((m) => (
                  <div key={m.metric} className="rounded-xl border border-[#2D7BFF]/30 bg-[#0a1534] px-2 py-1.5">
                    <div className="text-[11.5px] text-[#c9d6e8] leading-tight">{m.label}</div>
                    <div className="text-[11px] text-[#2D7BFF]">{m.unit ? `${m.unit} · ` : ''}{m.source}</div>
                  </div>
                ))}
              </div>
            )}
            {(g.working_when || g.progress_when) && (
              <div className="rounded-[14px] border border-[#00D45A]/50 bg-[#00D45A]/[.07] px-3 py-2.5 text-[13.5px] flex flex-col gap-1.5">
                {g.working_when && <div><div className={`${LBL} !text-[#7fe7a8]`}>Working when</div>{g.working_when}</div>}
                {g.progress_when && <div><div className={LBL}>Move up when</div>{g.progress_when}</div>}
              </div>
            )}
            {(g.mistakes.length > 0 || g.safety) && (
              <div className={BOX}>
                <button type="button" onClick={() => setWatch((w) => !w)} className="w-full flex items-center gap-2 px-3 py-2.5 text-[14px] font-semibold text-white">
                  <ChevronDown className={`w-4 h-4 transition-transform ${watch ? '' : '-rotate-90'}`} />Watch for · {g.mistakes.length}
                </button>
                {watch && (
                  <div className="px-3 pb-3 text-[13px] text-[#c9d6e8] flex flex-col gap-1">
                    {g.mistakes.map((m) => <div key={m}>• {m}</div>)}
                    {g.safety && <div className="text-[#ffb38a]">Safety: {g.safety}</div>}
                  </div>
                )}
              </div>
            )}
            {(easier || harder || g.regression || g.progression) && (
              <div className="grid grid-cols-3 gap-1.5 text-center">
                {[['Easier', g.regression, easier], ['This one', g.name, null], ['Harder', g.progression, harder]].map(([k, n, x]) => (
                  <button key={k as string} type="button" disabled={!x} onClick={() => x && onOpen(x as Guide)}
                    className={`rounded-xl px-2 py-2 border ${k === 'This one' ? 'border-[#FF4D00] bg-[#FF4D00]/10' : 'border-[#2D7BFF]/35 bg-[#0a1534]'} disabled:cursor-default`}>
                    <div className="text-[11px] text-[#8ea3cf]">{k as string}</div><div className="text-[13px] font-semibold text-white leading-tight">{(n as string | null) ?? '–'}</div>
                  </button>
                ))}
              </div>
            )}
            {g.evidence.length > 0 && (
              <div className={BOX}>
                <button type="button" aria-expanded={research} onClick={() => setResearch((r) => !r)} className="w-full flex items-center gap-2 px-3 py-2.5 text-[14px] font-semibold text-white">
                  <BookOpen className="w-4 h-4 text-[#4D8DFF]" />Research behind it · {g.evidence.length}<ChevronDown className={`ml-auto w-4 h-4 transition-transform ${research ? '' : '-rotate-90'}`} />
                </button>
                {research && (
                  <div className="px-3 pb-3 flex flex-col gap-2">
                    {g.evidence.map((e, i) => (
                      <div key={i} className="text-[13px] leading-snug">
                        <div className="text-[#c9d6e8]">{e.finding}</div>
                        <div className="text-[11.5px] text-[#6f84ad] mt-0.5">{e.url ? <a href={e.url} target="_blank" rel="noreferrer" className="underline decoration-dotted hover:text-[#9cc0ff]">{e.source}</a> : e.source}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="px-4"><DrillTracker athleteId={athleteId} drill={g.name} /></div>
        )}

        {onStart && (
          <div className="sticky bottom-0 px-4 pt-3 pb-1 bg-gradient-to-t from-[#071027] via-[#071027] to-transparent">
            <button type="button" onClick={() => onStart(g, dose?.dose ?? null)} className="w-full h-12 rounded-[14px] bg-[#2D7BFF] text-white font-bold text-[15px] shadow-[0_0_18px_rgba(45,123,255,.55)] flex items-center justify-center gap-2"><Play className="w-4 h-4" />Start set</button>
          </div>
        )}
      </div>
    </div>
  );
}
