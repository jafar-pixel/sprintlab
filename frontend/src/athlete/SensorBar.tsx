// Live sensors during a session: heart rate (strap or watch) and motion — one sensor on the
// shin (steps, cadence, ground contact load) and one on the lower back (load, trunk lean).
// WitMotion, Holyiot or the phone itself.

import { useEffect, useRef, useState } from 'react';
import { canBluetooth, connectHeartRate, connectMotion, hrMaxFor, startPhoneMotion, stepsFromAccel, summarizeBack, summarizeHr } from './sensors';
import type { AccSample, BackSample, HrSample, SensorSummary } from './sensors';
import { Card, Label, ORANGE } from './ui';

const ZONE_COLORS = ['#3f3f46', '#2D7BFF', '#00E5FF', '#FFB066', '#FF7A00'];
type Slot = 'shin' | 'back';
const SLOT_NAME: Record<Slot, string> = { shin: 'Shin', back: 'Lower back' };

export function SensorBar({ onSummary, age = null }: { onSummary: (s: SensorSummary | null) => void; age?: number | null }) {
  const t0 = useRef(performance.now());
  const hr = useRef<HrSample[]>([]);
  const shin = useRef<AccSample[]>([]);
  const back = useRef<BackSample[]>([]);
  const stops = useRef<(() => void)[]>([]);
  const [bpm, setBpm] = useState<number | null>(null);
  const [devices, setDevices] = useState<string[]>([]);
  const [worn, setWorn] = useState<Partial<Record<Slot, string>>>({});
  const [channels, setChannels] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [, tick] = useState(0);
  const hrMax = hrMaxFor(age);
  const now = () => (performance.now() - t0.current) / 1000;

  useEffect(() => () => stops.current.forEach((f) => f()), []);
  useEffect(() => {
    const id = setInterval(() => {
      tick((x) => x + 1);
      if (!hr.current.length && !shin.current.length && !back.current.length) return;
      // One HR point per second is enough to keep.
      const perSec = new Map<number, number>();
      for (const s of hr.current) perSec.set(Math.round(s.t), s.bpm);
      onSummary({
        hr: summarizeHr(hr.current, hrMax),
        motion: shin.current.length ? stepsFromAccel(shin.current) : null,
        back: back.current.length ? summarizeBack(back.current) : undefined,
        devices,
        hr_samples: [...perSec.entries()],
      });
    }, 2000);
    return () => clearInterval(id);
  }, [devices, hrMax, onSummary]);

  const push = (slot: Slot, g: number, pitch?: number) => {
    if (slot === 'shin') shin.current.push({ t: now(), g });
    else back.current.push({ t: now(), g, pitch });
  };
  const fail = (e: unknown) => { if ((e as Error).name !== 'NotFoundError') setErr((e as Error).message); };

  const addHr = async () => {
    setErr(null);
    try {
      const d = await connectHeartRate((b, rr) => { setBpm(b); hr.current.push({ t: now(), bpm: b, rr }); }, () => setBpm(null));
      stops.current.push(d.disconnect);
      setDevices((x) => [...x, d.name]);
    } catch (e) { fail(e); }
  };
  const addMotion = async (slot: Slot) => {
    setErr(null);
    try {
      const d = await connectMotion((s) => push(slot, s.g, s.pitch), () => setWorn((w) => ({ ...w, [slot]: undefined })));
      stops.current.push(d.disconnect);
      setDevices((x) => [...x, `${d.name} (${SLOT_NAME[slot]})`]);
      setWorn((w) => ({ ...w, [slot]: d.name }));
      setChannels(d.channels);
    } catch (e) { fail(e); }
  };
  const addPhone = async (slot: Slot) => {
    setErr(null);
    try {
      const stop = await startPhoneMotion((g) => push(slot, g));
      stops.current.push(stop);
      setDevices((x) => [...x, `Phone motion (${SLOT_NAME[slot]})`]);
      setWorn((w) => ({ ...w, [slot]: 'Phone' }));
    } catch (e) { setErr((e as Error).message); }
  };

  const sum = summarizeHr(hr.current, hrMax);
  const mot = shin.current.length ? stepsFromAccel(shin.current) : null;
  const bk = back.current.length ? summarizeBack(back.current) : null;
  const zone = bpm ? Math.min(4, Math.max(0, Math.floor((bpm / hrMax - 0.5) / 0.1))) : 0;
  const phoneUsed = Object.values(worn).includes('Phone');
  const btn = 'h-9 px-3 rounded-lg border border-[#2A3A56] text-xs text-zinc-200';

  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Label>Sensors</Label>
        {bpm != null && <span className="ml-auto text-2xl font-bold tabular-nums" style={{ color: ZONE_COLORS[zone] === '#3f3f46' ? '#e4e4e7' : ZONE_COLORS[zone] }}>♥ {bpm}</span>}
      </div>
      {sum && (
        <div className="flex flex-col gap-1">
          <div className="flex h-2 rounded-full overflow-hidden bg-[#111E33]">
            {sum.zones_s.map((z, i) => <span key={i} style={{ flex: z || 0.0001, background: ZONE_COLORS[i] }} />)}
          </div>
          <div className="text-[11px] text-zinc-400 tabular-nums">avg {sum.avg} · peak {sum.max} bpm{sum.recovery_60s != null ? ` · recovery −${sum.recovery_60s} in 60 s` : ''}</div>
        </div>
      )}
      {mot && <div className="text-[11px] text-zinc-400 tabular-nums">Shin · {worn.shin}: {mot.steps} steps{mot.cadence_spm ? ` · ${mot.cadence_spm} steps/min` : ''}{mot.peak_g ? ` · peak ${mot.peak_g} g` : ''}</div>}
      {bk && <div className="text-[11px] text-zinc-400 tabular-nums">Lower back · {worn.back}: peak {bk.peak_g} g{bk.trunk_lean_deg != null ? ` · trunk lean ${bk.trunk_lean_deg}°` : ''}</div>}
      {(worn.shin || worn.back) && <div className="text-[10px] text-[#8A9AB5]">Stand still for 2 seconds after connecting, then start.</div>}
      <div className="flex flex-wrap gap-1.5">
        {canBluetooth() && bpm == null && <button type="button" onClick={() => void addHr()} className={btn}>♥ Heart rate (strap / watch)</button>}
        {(['shin', 'back'] as Slot[]).filter((s) => !worn[s]).map((s) => (
          <span key={s} className="contents">
            {canBluetooth() && <button type="button" onClick={() => void addMotion(s)} className={btn}>⟲ {SLOT_NAME[s]} sensor</button>}
            {!phoneUsed && <button type="button" onClick={() => void addPhone(s)} className={btn}>📱 Phone on {SLOT_NAME[s].toLowerCase()}</button>}
          </span>
        ))}
      </div>
      {!canBluetooth() && <div className="text-[11px] text-[#8A9AB5]">Heart-rate straps and motion sensors need Chrome on Android, or the Bluefy browser on iPhone. Phone motion works here.</div>}
      {channels.length > 0 && <details className="text-[10px] text-zinc-600"><summary>Sensor channels</summary>{channels.map((c) => <div key={c}>{c}</div>)}</details>}
      {err && <div className="text-[11px]" style={{ color: ORANGE }}>{err}</div>}
    </Card>
  );
}
