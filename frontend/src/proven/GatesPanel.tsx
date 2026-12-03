// Camera gates for the 40 yd (start gate + 10/20/30/40) and the 30 m fly
// (0/10/20/30 m): a camera per line, live meters, start / arm / done, the
// splits as they come in, or typed split times from another system.
import { useEffect, useState } from 'react';
import { Check, Loader2, Radio, Square, Zap } from 'lucide-react';
import { PROFILES, gates, splits, toMeters, useGates } from './gates';

const LABEL = 'font-label text-[9px] uppercase tracking-[0.18em] text-zinc-500';
const BTN =
  'flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-sm border border-zinc-700 text-zinc-200 text-[11px] hover:border-proven cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

export function GatesPanel() {
  const g = useGates();
  const p = PROFILES[g.profile];
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [manual, setManual] = useState<string[]>([]);

  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.enumerateDevices) return;
    const load = async () => setCams((await md.enumerateDevices()).filter((d) => d.kind === 'videoinput'));
    void load();
    md.addEventListener?.('devicechange', load);
    return () => md.removeEventListener?.('devicechange', load);
  }, [g.running]);

  const assign = g.assign[g.profile];
  const nAssigned = p.positions.filter((x) => assign[x]).length;
  const sp = splits(g.lastRun?.profile === g.profile ? g.lastRun : null);
  const num = (s?: string) => (s && s.trim() && !Number.isNaN(+s) && +s > 0 ? +s : null);
  const maxV = Math.max(...sp.map((x) => toMeters(p, x.to - x.from) / x.s), 1);

  return (
    <div className="rounded-sm border border-proven/40 bg-gradient-to-b from-proven/10 to-transparent px-2 py-2 flex flex-col gap-2 text-[11px]">
      <div className="flex items-center gap-1.5">
        <Zap className="w-3 h-3 text-proven-cyan" />
        <span className={`${LABEL} text-zinc-300`}>Gates · {p.positions.join(' · ')} {p.unit}</span>
        {g.running && (
          <span className={`ml-auto font-label text-[8px] tracking-widest px-1.5 py-px rounded-sm ${g.armed ? 'bg-proven-cyan/15 text-proven-cyan animate-pulse' : 'bg-zinc-800 text-zinc-400'}`}>
            {g.armed ? 'ARMED' : 'READY'}
          </span>
        )}
      </div>

      {!g.supported && (
        <span className="text-amber-300">This browser cannot read camera frames for gates. Use Chrome, or enter split times below.</span>
      )}

      {/* lane: one row per gate */}
      <div className="flex flex-col gap-1">
        {p.positions.map((pos, i) => {
          const st = g.status[pos];
          const hit = g.current[pos];
          const isStart = p.start === 'movement' && i === 0;
          return (
            <div key={pos} className="flex items-center gap-1.5">
              <span className={`font-metric text-[10px] w-8 ${isStart ? 'text-proven-orange' : 'text-zinc-300'}`}>
                {isStart ? 'GO' : pos}
              </span>
              <select
                value={assign[pos] ?? ''}
                onChange={(e) => gates.assign(pos, e.target.value)}
                className="flex-1 min-w-0 h-7 px-1 rounded-sm bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-300"
                title={isStart ? 'Start gate: starts the clock on first movement' : `Gate at ${pos} ${p.unit}`}
              >
                <option value="">{isStart ? 'Start gate camera' : 'No gate'}</option>
                {cams.map((c, k) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${k + 1}`}</option>)}
              </select>
              {g.running && assign[pos] && (
                <>
                  <div className="w-10 h-1.5 bg-zinc-900 overflow-hidden" title={isStart ? 'Movement' : 'Line covered'}>
                    <div className={`h-full ${(st?.level ?? 0) >= 0.3 ? 'bg-proven-orange' : 'bg-proven-cyan'}`} style={{ width: `${Math.min(100, (st?.level ?? 0) * 100)}%` }} />
                  </div>
                  <span className={`font-metric text-[9px] w-8 text-right ${st && st.fps > 0 && st.fps < 100 ? 'text-amber-300' : 'text-zinc-500'}`}>
                    {st?.error ? 'err' : `${Math.round(st?.fps ?? 0)}`}
                  </span>
                  <span className="w-3.5">{hit != null && <Check className="w-3.5 h-3.5 text-proven-cyan" />}</span>
                </>
              )}
            </div>
          );
        })}
      </div>
      {p.start === 'movement' && !assign[p.positions[0]] && (
        <span className="text-amber-300">Pick the start gate camera: the clock starts on the athlete's first movement at the line.</span>
      )}
      {cams.length > 0 && cams.every((c) => !c.label) && (
        <span className="text-zinc-500">Camera names appear after the camera has been allowed once (press Camera below).</span>
      )}
      {Object.entries(g.status).some(([, s]) => s?.error) && (
        <span className="text-red-400">
          {Object.entries(g.status).filter(([, s]) => s?.error).map(([l, s]) => `${l}: ${s!.error}`).join(' · ')}
        </span>
      )}

      <div className="flex gap-1.5">
        {!g.running ? (
          <button className={`${BTN} flex-1`} disabled={!g.supported || nAssigned < 2} onClick={() => { gates.start(); gates.arm(); }}>
            <Radio className="w-3.5 h-3.5" /> Start gates
          </button>
        ) : (
          <>
            {g.armed ? (
              <button className={`${BTN} flex-1`} onClick={gates.finishNow}>Done (keep what fired)</button>
            ) : (
              <button className={`${BTN} flex-1 border-proven text-proven`} onClick={gates.arm}>Arm for next rep</button>
            )}
            <button className={BTN} onClick={gates.stopCameras} title="Stop gate cameras"><Square className="w-3 h-3" /></button>
          </>
        )}
      </div>
      {g.running && (
        <span className="text-zinc-500">
          {p.start === 'movement' ? 'Athlete set and still at the start line; the clock starts on first movement. ' : ''}
          Gates look straight across their line at hip height. Under 100 fps shows amber.
        </span>
      )}

      {sp.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-zinc-800 pt-1.5">
          <span className="flex items-center gap-1.5">
            <span className={LABEL}>This rep · {g.lastRun?.source === 'manual' ? 'entered' : 'gates'}</span>
            {g.lastRun?.stepsStatus === 'working' && (
              <span className="ml-auto flex items-center gap-1 text-[10px] text-proven-cyan"><Loader2 className="w-3 h-3 animate-spin" /> counting steps</span>
            )}
          </span>
          {sp.map((x) => {
            const v = toMeters(p, x.to - x.from) / x.s;
            return (
              <div key={x.from} className="grid grid-cols-[3.5rem_1fr_3rem] items-center gap-1.5">
                <span className="text-zinc-400">{x.from}–{x.to}</span>
                <div className="h-2 bg-zinc-900 overflow-hidden rounded-sm">
                  <div className="h-full bg-gradient-to-r from-proven to-proven-cyan" style={{ width: `${(v / maxV) * 100}%` }} />
                </div>
                <span className="font-metric text-[10px] text-proven-cyan text-right">{x.s.toFixed(2)}</span>
              </div>
            );
          })}
        </div>
      )}

      <details>
        <summary className="cursor-pointer text-zinc-500">Enter split times instead</summary>
        <div className="flex items-end gap-1.5 pt-1.5 flex-wrap">
          {p.positions.slice(1).map((to, i) => (
            <label key={to} className="flex flex-col gap-0.5 w-[4.2rem]">
              <span className="text-[9px] text-zinc-500">{p.positions[i]}–{to} s</span>
              <input
                value={manual[i] ?? ''}
                onChange={(e) => setManual((m) => { const n = [...m]; n[i] = e.target.value; return n; })}
                inputMode="decimal"
                placeholder={i === 0 && p.start === 'movement' ? '1.70' : '1.10'}
                className="h-7 px-1.5 rounded-sm bg-zinc-950 border border-zinc-800 text-zinc-200 font-metric text-[10px] w-full"
              />
            </label>
          ))}
          <button
            className={BTN}
            disabled={num(manual[0]) == null}
            onClick={() => gates.manual(p.positions.slice(1).map((_, i) => num(manual[i])))}
          >
            Use
          </button>
        </div>
      </details>
    </div>
  );
}
