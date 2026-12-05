// Live sensors during a session: heart rate (strap or watch) and motion (Holyiot or the phone).

import { useEffect, useRef, useState } from 'react';
import { canBluetooth, connectHeartRate, connectMotion, hrMaxFor, startPhoneMotion, stepsFromAccel, summarizeHr } from './sensors';
import type { AccSample, HrSample, SensorSummary } from './sensors';
import { Card, Label, ORANGE } from './ui';

const ZONE_COLORS = ['#3f3f46', '#2D7BFF', '#00E5FF', '#FFB066', '#FF7A00'];

export function SensorBar({ onSummary, age = null }: { onSummary: (s: SensorSummary | null) => void; age?: number | null }) {
  const t0 = useRef(performance.now());
  const hr = useRef<HrSample[]>([]);
  const acc = useRef<AccSample[]>([]);
  const stops = useRef<(() => void)[]>([]);
  const [bpm, setBpm] = useState<number | null>(null);
  const [devices, setDevices] = useState<string[]>([]);
  const [motion, setMotion] = useState<string | null>(null);
  const [channels, setChannels] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [, tick] = useState(0);
  const hrMax = hrMaxFor(age);
  const now = () => (performance.now() - t0.current) / 1000;

  useEffect(() => () => stops.current.forEach((f) => f()), []);
  useEffect(() => {
    const id = setInterval(() => {
      tick((x) => x + 1);
      if (!hr.current.length && !acc.current.length) return;
      // One HR point per second is enough to keep.
      const perSec = new Map<number, number>();
      for (const s of hr.current) perSec.set(Math.round(s.t), s.bpm);
      onSummary({
        hr: summarizeHr(hr.current, hrMax),
        motion: acc.current.length ? stepsFromAccel(acc.current) : null,
        devices,
        hr_samples: [...perSec.entries()],
      });
    }, 2000);
    return () => clearInterval(id);
  }, [devices, hrMax, onSummary]);

  const addHr = async () => {
    setErr(null);
    try {
      const d = await connectHeartRate((b, rr) => { setBpm(b); hr.current.push({ t: now(), bpm: b, rr }); }, () => setBpm(null));
      stops.current.push(d.disconnect);
      setDevices((x) => [...x, d.name]);
    } catch (e) { if ((e as Error).name !== 'NotFoundError') setErr((e as Error).message); }
  };
  const addMotion = async () => {
    setErr(null);
    try {
      const d = await connectMotion((_raw, dec) => { if (dec) acc.current.push({ t: now(), g: dec.g }); }, () => setMotion(null));
      stops.current.push(d.disconnect);
      setDevices((x) => [...x, d.name]); setMotion(d.name); setChannels(d.channels);
    } catch (e) { if ((e as Error).name !== 'NotFoundError') setErr((e as Error).message); }
  };
  const addPhone = async () => {
    setErr(null);
    try {
      const stop = await startPhoneMotion((g) => acc.current.push({ t: now(), g }));
      stops.current.push(stop);
      setDevices((x) => [...x, 'Phone motion']); setMotion('Phone (in pocket or arm band)');
    } catch (e) { setErr((e as Error).message); }
  };

  const sum = summarizeHr(hr.current, hrMax);
  const mot = acc.current.length ? stepsFromAccel(acc.current) : null;
  const zone = bpm ? Math.min(4, Math.max(0, Math.floor((bpm / hrMax - 0.5) / 0.1))) : 0;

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
      {mot && <div className="text-[11px] text-zinc-400 tabular-nums">{motion}: {mot.steps} steps{mot.cadence_spm ? ` · ${mot.cadence_spm} steps/min` : ''}{mot.peak_g ? ` · peak ${mot.peak_g} g` : ''}</div>}
      <div className="flex flex-wrap gap-1.5">
        {canBluetooth() && bpm == null && <button type="button" onClick={() => void addHr()} className="h-9 px-3 rounded-lg border border-[#2A3A56] text-xs text-zinc-200">♥ Heart rate (strap / watch)</button>}
        {canBluetooth() && !motion && <button type="button" onClick={() => void addMotion()} className="h-9 px-3 rounded-lg border border-[#2A3A56] text-xs text-zinc-200">⟲ Motion sensor (Holyiot)</button>}
        {!motion && <button type="button" onClick={() => void addPhone()} className="h-9 px-3 rounded-lg border border-[#2A3A56] text-xs text-zinc-200">📱 Phone motion</button>}
      </div>
      {!canBluetooth() && <div className="text-[11px] text-[#8A9AB5]">Heart-rate straps and watches need Chrome on Android, or the Bluefy browser on iPhone. Phone motion works here.</div>}
      {channels.length > 0 && <details className="text-[10px] text-zinc-600"><summary>Sensor channels</summary>{channels.map((c) => <div key={c}>{c}</div>)}</details>}
      {err && <div className="text-[11px]" style={{ color: ORANGE }}>{err}</div>}
    </Card>
  );
}
