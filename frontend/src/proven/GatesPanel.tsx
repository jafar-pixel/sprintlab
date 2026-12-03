// Camera gates for the 40: assign a camera to each yard line, start them,
// arm before the rep, see each gate fire. Or type split times in.
import { useEffect, useState } from 'react';
import { Check, Radio, Square, Zap } from 'lucide-react';
import { GATE_LINES, gates, splits, useGates } from './gates';
import type { GateLine } from './gates';

const LABEL = 'font-label text-[9px] uppercase tracking-[0.18em] text-zinc-500';
const BTN =
  'flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-sm border border-zinc-700 text-zinc-200 text-[11px] hover:border-proven cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

export function GatesPanel() {
  const g = useGates();
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [manual, setManual] = useState(['', '', '']);

  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.enumerateDevices) return;
    const load = async () => setCams((await md.enumerateDevices()).filter((d) => d.kind === 'videoinput'));
    void load();
    md.addEventListener?.('devicechange', load);
    return () => md.removeEventListener?.('devicechange', load);
  }, [g.running]);

  const assigned = GATE_LINES.filter((l) => g.assign[l]);
  const sp = splits(g.lastRun);
  const num = (s: string) => (s.trim() && !Number.isNaN(+s) && +s > 0 ? +s : null);

  return (
    <div className="rounded-sm border border-zinc-800 px-2 py-2 flex flex-col gap-2 text-[11px]">
      <div className="flex items-center gap-1.5">
        <Zap className="w-3 h-3 text-proven-cyan" />
        <span className={LABEL}>Gates · 10 · 20 · 30 · 40 yd</span>
        {g.running && (
          <span className={`ml-auto font-label text-[8px] tracking-widest ${g.armed ? 'text-proven-cyan' : 'text-zinc-500'}`}>
            {g.armed ? 'ARMED' : 'READY'}
          </span>
        )}
      </div>

      {!g.supported && (
        <span className="text-amber-300">This browser cannot read camera frames for gates. Use Chrome, or enter split times below.</span>
      )}

      {/* camera per line */}
      <div className="flex flex-col gap-1">
        {GATE_LINES.map((l: GateLine) => {
          const st = g.status[l];
          const hit = g.current[l];
          return (
            <div key={l} className="flex items-center gap-1.5">
              <span className="font-metric text-[10px] w-7 text-zinc-400">{l}</span>
              <select
                value={g.assign[l] ?? ''}
                onChange={(e) => gates.assign(l, e.target.value)}
                className="flex-1 min-w-0 h-7 px-1 rounded-sm bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-300"
              >
                <option value="">No gate</option>
                {cams.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>)}
              </select>
              {g.running && g.assign[l] && (
                <>
                  <div className="w-10 h-1.5 bg-zinc-900 overflow-hidden" title="How much of the line is covered">
                    <div className={`h-full ${(st?.level ?? 0) >= 0.3 ? 'bg-proven-orange' : 'bg-proven-cyan'}`} style={{ width: `${Math.min(100, (st?.level ?? 0) * 100)}%` }} />
                  </div>
                  <span className={`font-metric text-[9px] w-9 text-right ${st && st.fps < 100 ? 'text-amber-300' : 'text-zinc-500'}`}>
                    {st?.error ? 'err' : `${Math.round(st?.fps ?? 0)}`}
                  </span>
                  <span className="w-3.5">{hit != null && <Check className="w-3.5 h-3.5 text-proven-cyan" />}</span>
                </>
              )}
            </div>
          );
        })}
      </div>
      {cams.length > 0 && cams.every((c) => !c.label) && (
        <span className="text-zinc-500">Camera names appear after the camera has been allowed once (press Camera below).</span>
      )}
      {Object.entries(g.status).some(([, s]) => s?.error) && (
        <span className="text-red-400">
          {Object.entries(g.status).filter(([, s]) => s?.error).map(([l, s]) => `${l} yd: ${s!.error}`).join(' · ')}
        </span>
      )}

      <div className="flex gap-1.5">
        {!g.running ? (
          <button className={`${BTN} flex-1`} disabled={!g.supported || assigned.length < 2} onClick={() => { gates.start(); gates.arm(); }}>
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
          Each camera looks straight across its line at hip height. A gate fires when the torso covers {Math.round(0.3 * 100)}% of the middle line. Gates under 100 fps are amber.
        </span>
      )}

      {sp.length > 0 && (
        <div className="flex flex-col gap-0.5 border-t border-zinc-900 pt-1.5">
          <span className={LABEL}>This rep · {g.lastRun?.source === 'manual' ? 'entered' : 'gates'}</span>
          {sp.map((x) => (
            <span key={x.from} className="flex justify-between">
              <span className="text-zinc-400">{x.from}–{x.to} yd</span>
              <span className="font-metric text-proven-cyan">{x.s.toFixed(2)} s</span>
            </span>
          ))}
        </div>
      )}

      <details>
        <summary className="cursor-pointer text-zinc-500">Enter split times instead</summary>
        <div className="flex items-end gap-1.5 pt-1.5">
          {['10–20', '20–30', '30–40'].map((lab, i) => (
            <label key={lab} className="flex flex-col gap-0.5 flex-1">
              <span className="text-[9px] text-zinc-500">{lab} s</span>
              <input
                value={manual[i]}
                onChange={(e) => setManual((m) => m.map((v, j) => (j === i ? e.target.value : v)))}
                inputMode="decimal"
                placeholder="1.20"
                className="h-7 px-1.5 rounded-sm bg-zinc-950 border border-zinc-800 text-zinc-200 font-metric text-[10px] w-full"
              />
            </label>
          ))}
          <button
            className={BTN}
            disabled={num(manual[0]) == null}
            onClick={() => gates.manual(num(manual[0]), num(manual[1]), num(manual[2]))}
          >
            Use
          </button>
        </div>
      </details>
    </div>
  );
}
