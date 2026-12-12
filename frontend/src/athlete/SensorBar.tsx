// Live sensors during a session: heart rate (strap or watch) and motion — one sensor on the
// shin (steps, cadence, ground contact load) and one on the lower back (load, trunk lean).
// WitMotion, Holyiot or the phone itself. Reps are found on their own with the detector for the
// drill being done (see trainingReps.ts), with a signal to end the set when quality drops and a
// rest timer that says when heart rate is back down for the next rep.

import { useEffect, useRef, useState } from 'react';
import { canBluetooth, connectHeartRate, connectMotion, hrMaxFor, restState, startPhoneMotion, stepsFromAccel, summarizeBack, summarizeHr } from './sensors';
import { COLUMNS, MODES, SCORE_NAME, TIRED_PCT, findReps, type Mode, type ModeAt } from './trainingReps';
import type { AccSample, BackSample, HrSample, SensorSummary } from './sensors';
import { Card, Label, ORANGE } from './ui';

const ZONE_COLORS = ['#3f3f46', '#2D7BFF', '#00E5FF', '#FFB066', '#FF7A00'];
type Slot = 'shin' | 'back';
const SLOT_NAME: Record<Slot, string> = { shin: 'Shin', back: 'Lower back' };

/** `drill`: the drill being done now (from Today); its detector takes over from that moment. */
export function SensorBar({ onSummary, age = null, suggested = 'sprint', drill = null, setAt = 0 }: { onSummary: (s: SensorSummary | null) => void; age?: number | null; suggested?: Mode | null; drill?: { name: string; mode: Mode | null; at: number } | null; /** wall-clock ms when a new set starts */ setAt?: number }) {
  const t0 = useRef(performance.now());
  const t0Wall = useRef(Date.now());
  const hr = useRef<HrSample[]>([]);
  const shin = useRef<AccSample[]>([]);
  const back = useRef<BackSample[]>([]);
  const stops = useRef<(() => void)[]>([]);
  const [bpm, setBpm] = useState<number | null>(null);
  const [devices, setDevices] = useState<string[]>([]);
  const [worn, setWorn] = useState<Partial<Record<Slot, string>>>({});
  const [channels, setChannels] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [setStarts, setSetStarts] = useState<number[]>([]);
  const [restPct, setRestPct] = useState(60);
  const [timeline, setTimeline] = useState<ModeAt[]>([{ t: 0, mode: suggested ?? 'sprint' }]);
  const mode = timeline[timeline.length - 1].mode;
  const pickMode = (m: Mode | null) => { if (m !== mode) setTimeline((x) => [...x, { t: now(), mode: m }]); };
  const lastSet = useRef(0);
  useEffect(() => {
    if (!setAt || setAt === lastSet.current) return;
    lastSet.current = setAt;
    setSetStarts((x) => [...x, (setAt - t0Wall.current) / 1000]);
  }, [setAt]);
  const lastDrill = useRef<number | null>(null);
  useEffect(() => {
    if (!drill || drill.at === lastDrill.current) return;
    lastDrill.current = drill.at;
    setTimeline((x) => [...x, { t: (performance.now() - t0.current) / 1000, mode: drill.mode }]);
  }, [drill]);
  const [, tick] = useState(0);
  const hrMax = hrMaxFor(age);
  const now = () => (performance.now() - t0.current) / 1000;

  useEffect(() => () => stops.current.forEach((f) => f()), []);
  useEffect(() => {
    const id = setInterval(() => {
      tick((x) => x + 1);
      if (!hr.current.length && !shin.current.length && !back.current.length) return;
      const reps = findReps(shin.current, back.current, hr.current, setStarts, timeline);
      // One HR point per second is enough to keep.
      const perSec = new Map<number, number>();
      for (const s of hr.current) perSec.set(Math.round(s.t), s.bpm);
      onSummary({
        hr: summarizeHr(hr.current, hrMax),
        motion: shin.current.length || reps.length ? { ...stepsFromAccel(shin.current.length ? shin.current : back.current), reps } : null,
        back: back.current.length ? summarizeBack(back.current) : undefined,
        devices,
        hr_samples: [...perSec.entries()],
        t0: t0Wall.current,
      });
    }, 1000);
    return () => clearInterval(id);
  }, [devices, hrMax, onSummary, setStarts, timeline]);

  const push = (slot: Slot, g: number, pitch?: number, yaw?: number, gz?: number) => {
    if (slot === 'shin') shin.current.push({ t: now(), g, pitch });
    else back.current.push({ t: now(), g, pitch, yaw, gz });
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
      const d = await connectMotion((s) => push(slot, s.g, s.pitch, s.yaw, s.gz), () => setWorn((w) => ({ ...w, [slot]: undefined })));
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
  const reps = findReps(shin.current, back.current, hr.current, setStarts, timeline);
  const tNow = now();
  const last = reps[reps.length - 1];
  const running = !!last && tNow - last.end < 2;
  const rest = last && !running ? restState(hr.current, last.end, tNow, Math.round((restPct / 100) * hrMax)) : null;
  const curSet = setStarts.length + 1;
  const setReps = reps.filter((r) => r.set === curSet);
  const lastRep = setReps[setReps.length - 1];
  const endSet = setReps.length >= 2 && lastRep.tired;
  const shown = reps.filter((r) => r.mode === (mode ?? lastRep?.mode)).slice(-12);
  const cols = COLUMNS[(mode ?? lastRep?.mode ?? 'sprint') as Mode].filter((c) => c.key !== 'lean_deg' || worn.back);
  const fmt = (v: number | null | undefined, unit?: string) => (v == null ? '—' : `${v}${unit ? (unit === '°' ? '°' : ` ${unit}`) : ''}`);
  const what = ({ sprint: 'sprint', rhythm: 'run-through', plyo: 'jump', landing: 'landing', agility: 'run', lift: 'lift', hold: 'hold', carry: 'carry', throw: 'throw', conditioning: 'run' } as Record<Mode, string>)[mode ?? 'sprint'];
  const mmss = (x: number) => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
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
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-[#8A9AB5]">{drill ? <>Now: <span className="text-zinc-200">{drill.name}</span></> : 'Measuring'}</span>
        <select value={mode ?? ''} onChange={(e) => pickMode((e.target.value || null) as Mode | null)} className="ml-auto h-8 rounded-md bg-[#111E33] border border-[#1C2A42] text-[12px] px-2">
          {MODES.map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}
          <option value="">Warm-up / rest (heart rate only)</option>
        </select>
      </div>
      {mode && (worn.shin || worn.back) && !shown.length && <div className="text-[10px] text-[#8A9AB5]">Stand still for 2 seconds after connecting, then start. Each {what} shows here as a rep. Best sensor for {MODES.find((m) => m.key === mode)!.name.toLowerCase()}: {MODES.find((m) => m.key === mode)!.sensor}.</div>}
      {shown.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <Label>{MODES.find((m) => m.key === shown[0].mode)!.name} · set {curSet}</Label>
            <button type="button" onClick={() => setSetStarts((x) => [...x, now()])} className="ml-auto h-7 px-2.5 rounded-md border border-[#2A3A56] text-[11px] text-zinc-200">New set</button>
          </div>
          <table className="w-full text-[11px] tabular-nums">
            <thead><tr className="text-[#8A9AB5] text-left"><th className="font-normal">Rep</th>{cols.map((c) => <th key={c.key} className="font-normal">{c.label}</th>)}{bpm != null || reps.some((r) => r.hr_start) ? <th className="font-normal">♥ start</th> : null}<th className="font-normal">vs best</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.n} className={r.tired ? 'text-orange-300' : r.drop_pct === 0 ? 'text-[#2BFF88]' : 'text-zinc-200'}>
                  <td>{r.set > 1 ? `${r.set}.` : ''}{reps.filter((x) => x.set === r.set && x.mode === r.mode && x.n <= r.n).length}</td>
                  {cols.map((c) => <td key={c.key}>{fmt(r.metrics[c.key], c.unit)}</td>)}
                  {bpm != null || reps.some((x) => x.hr_start) ? <td>{r.hr_start ?? '—'}</td> : null}
                  <td>{r.drop_pct == null ? 'first' : r.drop_pct === 0 ? 'best' : `−${r.drop_pct}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {endSet && <div className="rounded-lg border border-orange-500/60 bg-orange-500/10 px-2.5 py-1.5 text-[12px] text-orange-200 font-semibold">{SCORE_NAME[lastRep.mode]} is down {lastRep.drop_pct}% from the best rep. End this set — quality is gone.</div>}
          {running && <div className="text-[11px] text-[#00E5FF]">Rep in progress…</div>}
          {rest && (
            <div className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-2 ${rest.ready ? 'border-[#2BFF88]/70 bg-[#2BFF88]/10' : 'border-[#2A3A56]'}`}>
              <span className="text-[12px] font-semibold tabular-nums">Rest {mmss(rest.resting_s)}</span>
              {rest.bpm != null
                ? <span className="text-[12px] tabular-nums">{rest.ready ? <span className="text-[#2BFF88] font-bold">Ready — go</span> : <>♥ {rest.bpm} → {rest.target}</>}</span>
                : <span className="text-[11px] text-[#8A9AB5]">Wear the heart-rate strap to rest by heart rate</span>}
              {rest.bpm != null && (
                <select value={restPct} onChange={(e) => setRestPct(+e.target.value)} className="ml-auto h-7 rounded bg-[#111E33] border border-[#1C2A42] text-[11px] px-1" title="Start the next rep when heart rate is under this share of max">
                  {[55, 60, 65, 70].map((p) => <option key={p} value={p}>{p}% max</option>)}
                </select>
              )}
            </div>
          )}
          <div className="text-[10px] text-[#8A9AB5]">Green is the best rep of the set. Orange is {TIRED_PCT[shown[0].mode]}% or more below it.</div>
        </div>
      )}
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
