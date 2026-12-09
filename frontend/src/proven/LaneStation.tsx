// Station setup inside the guided assessment: with the cones out, take the camera's view, tap
// every cone with its distance, check the accuracy grade, save. Every attempt filmed from that
// spot is then measured on this lane by PROVEN Measurement Rules.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Crosshair, X } from 'lucide-react';
import { fitLane, GRADE_TEXT, type Mark } from '../athlete/lanecal';
import { greyFrame, loadStations, packGrey, saveStation, type Station } from '../athlete/station';
import { setupForDrill, UNIT_M, type TestSetup } from '../athlete/testSetups';
import type { ZoneOut } from './rules';

const BTN = 'h-8 px-3 rounded-sm border border-zinc-700 text-[12px] text-zinc-200 hover:border-zinc-500 cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed';
const BTN_GO = 'h-8 px-3 rounded-sm bg-proven text-black text-[12px] font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed';

/** A test is measured on a lane when it has a Test Setup that is not a screen. */
export const laneSetup = (testId: string): TestSetup | null => { const s = setupForDrill(testId); return s && s.kind !== 'screen' ? s : null; };

let cache: Station[] | null = null;
const listeners = new Set<() => void>();
export async function reloadStations() { await refresh(); }
async function refresh() { cache = await loadStations().catch(() => cache ?? []); listeners.forEach((f) => f()); }
/** Saved stations, shared by every part of the assessment. */
export function useStations(): Station[] {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); listeners.add(f); if (!cache) void refresh(); return () => { listeners.delete(f); }; }, []);
  return cache ?? [];
}
export const stationsFor = (all: Station[], testId: string) => { const s = laneSetup(testId); return s ? all.filter((x) => x.ref && (x.test === testId || s.drills.includes(x.test ?? ''))) : []; };

/** The station strip on a test: which station measures it, or setting one up. */
export function LaneStation({ testId, videoEl, hasVideo, loadClip, reason, onSaved }: {
  testId: string; videoEl: () => HTMLVideoElement | null; hasVideo: boolean; loadClip: () => void; reason: string | null; onSaved: () => void;
}) {
  const setup = laneSetup(testId);
  const all = useStations();
  const [open, setOpen] = useState(false);
  if (!setup) return null;
  const mine = stationsFor(all, testId);
  const latest = mine[0];
  return (
    <div className={`flex flex-col gap-1.5 rounded-md border p-2.5 text-[12px] ${latest ? 'border-zinc-800' : 'border-amber-500/40 bg-amber-500/5'}`}>
      <div className="flex items-center gap-2">
        <Crosshair className={`w-3.5 h-3.5 ${latest ? 'text-proven' : 'text-amber-400'}`} />
        <span className="text-zinc-300 font-semibold">Station</span>
        {latest && <span className="text-zinc-400 truncate">{latest.name} · {latest.grade}</span>}
        <button type="button" onClick={() => setOpen(true)} className={`ml-auto ${latest ? BTN : BTN_GO}`}>{latest ? 'Set up again' : 'Set up the station'}</button>
      </div>
      {!latest && <span className="text-zinc-400">With the cones out, take this camera's view and tap every cone with its distance. Times, distances and zones are measured on it.</span>}
      {latest && reason && /does not match/.test(reason) && <span className="text-amber-300">This clip's view does not match the station: the tripod moved. Set up the station again from this clip.</span>}
      {open && <StationSetup setup={setup} testId={testId} videoEl={videoEl} hasVideo={hasVideo} loadClip={loadClip} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); void refresh().then(onSaved); }} />}
    </div>
  );
}

/** Today's stations: every lane test in the plan, set up or not. Tap one to go to it. */
export function StationsToday({ plan, current, names, goTo }: { plan: string[]; current: number; names: (id: string) => string; goTo: (i: number) => void }) {
  const all = useStations();
  const tests = plan.map((id, i) => ({ id, i })).filter((x) => laneSetup(x.id));
  if (!tests.length) return null;
  const ready = tests.filter((x) => stationsFor(all, x.id).length).length;
  return (
    <details className="rounded-md border border-zinc-800 px-2.5 py-1.5 text-[12px]" open={ready < tests.length}>
      <summary className="cursor-pointer text-zinc-300">Today's stations · {ready} of {tests.length} set up</summary>
      <div className="flex flex-col gap-1 pt-2">
        {tests.map((x) => {
          const ok = stationsFor(all, x.id).length > 0;
          return (
            <button key={x.id} type="button" onClick={() => goTo(x.i)} className={`flex items-center gap-2 text-left cursor-pointer ${x.i === current ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'}`}>
              {ok ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <span className="w-3.5 h-3.5 rounded-full border border-amber-400" />}
              <span>{names(x.id)}</span>
              {!ok && <span className="ml-auto text-amber-300">set up</span>}
            </button>
          );
        })}
      </div>
    </details>
  );
}

/** Full-screen cone tapping on a still of the camera's view. */
export function StationSetup({ setup, testId, videoEl, hasVideo, loadClip, onClose, onSaved }: {
  setup: TestSetup; testId: string; videoEl: () => HTMLVideoElement | null; hasVideo: boolean; loadClip: () => void; onClose: () => void; onSaved: () => void;
}) {
  const [still, setStill] = useState<{ url: string; w: number; h: number; ref: { w: number; h: number; data: string } } | null>(null);
  const [cones, setCones] = useState<Mark[]>([]);
  const [tap, setTap] = useState<[number, number] | null>(null);
  const [unit, setUnit] = useState<'yd' | 'm'>(setup.unit === 'm' ? 'm' : 'yd');
  const [dist, setDist] = useState('0');
  const [name, setName] = useState(`${setup.name} · ${new Date().toLocaleDateString()}`);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const tries = useRef(0);

  const grab = useCallback(() => {
    setErr(null);
    const v = videoEl();
    if (!v || v.readyState < 2 || !v.videoWidth) { setErr('Load a clip from this camera with the cones in view first.'); return; }
    // a fresh recording: take the picture a second in, once the camera has settled
    if (v.paused && v.currentTime < 0.5 && v.duration > 1.5) { v.addEventListener('seeked', () => grab(), { once: true }); v.currentTime = 1; return; }
    try {
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d')!.drawImage(v, 0, 0);
      const g = greyFrame(v);
      // a camera or clip that has not painted its picture yet gives a black frame: try again shortly
      let sum = 0; for (let i = 0; i < g.g.length; i += 7) sum += g.g[i];
      if (sum / (g.g.length / 7) < 4 && tries.current < 10) { tries.current++; setTimeout(grab, 300); return; }
      tries.current = 0;
      setStill({ url: c.toDataURL('image/jpeg', 0.85), w: v.videoWidth, h: v.videoHeight, ref: { w: g.w, h: g.h, data: packGrey(g.g) } });
      setCones([]); setTap(null); setDist('0');
    } catch (e) { setErr(`Could not read the video picture: ${(e as Error).message}`); }
  }, [videoEl]);
  useEffect(() => { if (hasVideo) grab(); }, [hasVideo, grab]);

  const U = UNIT_M[unit];
  const fit = cones.length >= 2 ? fitLane(cones) : null;
  const shown = (m: number) => `${+(m / U).toFixed(2)} ${unit}`;
  const onTap = (e: React.MouseEvent<HTMLImageElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTap([+((e.clientX - r.left) / r.width).toFixed(4), +((e.clientY - r.top) / r.height).toFixed(4)]);
  };
  const add = () => {
    const v = Number(dist.replace(',', '.'));
    if (!tap || !(v >= 0)) return;
    const m = +(v * U).toFixed(4);
    setCones((cs) => [...cs.filter((c) => Math.abs(c.m - m) > 0.01), { x: tap[0], y: tap[1], m }].sort((a, b) => a.m - b.m));
    setTap(null);
    setDist(String(+(v + 1).toFixed(2)));
  };
  const canSave = !!still && cones.length >= 5 && !!fit && fit.grade !== 'check' && fit.grade !== 'unchecked';
  const save = async () => {
    if (!still || !canSave) return;
    setBusy(true); setErr(null);
    try {
      await saveStation({ name: name.trim() || setup.name, test: testId, meters: Math.max(...cones.map((c) => c.m)), marks: cones, w: still.w, h: still.h, fps: null, ref: still.ref });
      onSaved();
    } catch (e) { setErr(`Station not saved: ${(e as Error).message}`); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col">
      <div className="flex items-center gap-3 px-4 py-2 border-b border-zinc-800">
        <span className="font-display text-[15px] text-zinc-100">Set up the station · {setup.name}</span>
        <button type="button" onClick={onClose} className="ml-auto text-zinc-400 hover:text-white cursor-pointer" aria-label="Close"><X className="w-5 h-5" /></button>
      </div>
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 p-3">
        <div className="flex-1 min-h-0 flex items-center justify-center relative">
          {still ? (
            <div className="relative" style={{ width: `min(100%, ${((75 * still.w) / still.h).toFixed(1)}vh)` }}>
              <img ref={img} src={still.url} alt="Camera view" onClick={onTap} className="block w-full h-auto cursor-crosshair select-none" draggable={false} />
              {cones.map((c) => {
                const res = fit?.residuals.find((x) => x.m === c.m);
                const bad = res && Math.abs(res.errCm) > 15;
                return (
                  <span key={c.m} className="absolute pointer-events-none" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}>
                    <span className={`absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 ${bad ? 'border-red-400 bg-red-400/40' : 'border-amber-300 bg-amber-300/40'}`} />
                    <span className="absolute left-2 -top-5 text-[11px] font-bold text-amber-200 whitespace-nowrap [text-shadow:0_0_3px_#000]">{shown(c.m)}</span>
                  </span>
                );
              })}
              {tap && <span className="absolute w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-proven-cyan pointer-events-none" style={{ left: `${tap[0] * 100}%`, top: `${tap[1] * 100}%` }} />}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 text-zinc-400 text-[13px]">
              <span>Load a clip from this camera with the cones in view.</span>
              <button type="button" onClick={loadClip} className={BTN_GO}>Load clip</button>
            </div>
          )}
        </div>
        <div className="lg:w-80 flex flex-col gap-3 text-[12px] text-zinc-300">
          <div className="flex items-center gap-2">
            <button type="button" onClick={grab} disabled={!hasVideo} className={BTN}>Take the picture again</button>
            <span className="text-zinc-500">Lane clear, every cone in view.</span>
          </div>
          <div>Tap a cone on the picture, type its distance from the start line, add it. Do every cone: at least 5, and each one checks the others.</div>
          <div className="flex items-center gap-2">
            <span>Distance</span>
            <input inputMode="decimal" value={dist} onChange={(e) => setDist(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} className="w-20 h-8 rounded-sm bg-zinc-900 border border-zinc-700 px-2 text-white font-bold" />
            {(['yd', 'm'] as const).map((u) => (
              <button key={u} type="button" onClick={() => setUnit(u)} disabled={cones.length > 0} className={`h-8 px-2 rounded-sm border font-bold cursor-pointer ${unit === u ? 'border-proven-cyan text-proven-cyan' : 'border-zinc-700 text-zinc-500'}`}>{u}</button>
            ))}
            <button type="button" onClick={add} disabled={!tap} className={`ml-auto ${BTN_GO}`}>Add cone</button>
          </div>
          {!tap && still && <span className="text-zinc-500">Tap the next cone on the picture.</span>}
          <div className="flex flex-wrap gap-1.5">
            {cones.map((c) => {
              const r = fit?.residuals.find((x) => x.m === c.m);
              return (
                <span key={c.m} className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700">
                  {shown(c.m)}
                  {cones.length > 2 && r && <span className={Math.abs(r.errCm) > 15 ? ' text-red-300' : ' text-emerald-300'}> {r.errCm > 0 ? '+' : ''}{r.errCm} cm</span>}
                  <button type="button" className="ml-1 text-zinc-500 hover:text-white cursor-pointer" onClick={() => setCones((cs) => cs.filter((q) => q.m !== c.m))}>✕</button>
                </span>
              );
            })}
          </div>
          {fit && <span className={fit.grade === 'check' ? 'text-red-300' : fit.grade === 'unchecked' ? 'text-amber-300' : 'text-emerald-300'}>{GRADE_TEXT[fit.grade]}{fit.checkCm != null ? ` (worst cone ${fit.checkCm} cm)` : ''}.</span>}
          {cones.length > 0 && cones.length < 5 && <span className="text-amber-300">{5 - cones.length} more cone{5 - cones.length === 1 ? '' : 's'} needed.</span>}
          <label className="flex flex-col gap-1">
            <span className="text-zinc-500">Station name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} className="h-8 rounded-sm bg-zinc-900 border border-zinc-700 px-2 text-white" />
          </label>
          {err && <span className="text-red-300">{err}</span>}
          <button type="button" onClick={() => void save()} disabled={!canSave || busy} className={BTN_GO}>{busy ? 'Saving…' : 'Save station'}</button>
        </div>
      </div>
    </div>
  );
}

/** The zones of a sprint rep: one card per zone with its numbers. */
export function ZonesView({ zones }: { zones: ZoneOut[] | undefined }) {
  if (!zones?.length) return null;
  return (
    <div className="flex flex-col gap-2">
      {zones.map((z) => (
        <div key={z.id} className="rounded-sm border p-2" style={{ borderColor: `${z.color}66`, background: `${z.color}0D` }}>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-[12px] font-bold" style={{ color: z.color }}>{z.name}</span>
            <span className="text-[11px] text-zinc-400">{z.range}</span>
            {z.window && <span className="ml-auto text-[10px] text-zinc-500 font-metric">{z.window}</span>}
          </div>
          {z.note && <span className="block text-[11px] text-amber-300 mt-1">{z.note}</span>}
          {z.stats.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 mt-1.5">
              {z.stats.map((x) => (
                <div key={x.key} className="rounded-sm bg-black/30 px-1.5 py-1">
                  <div className="text-[10px] text-zinc-500">{x.label}</div>
                  <div className="text-[13px] font-metric text-proven-cyan">{x.value}</div>
                  {x.note && <div className="text-[10px] text-zinc-600">{x.note}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
