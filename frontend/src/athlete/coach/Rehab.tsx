// Coaches App · Rehab & return: the limits on an athlete's plan and the return steps. Each step
// opens only when the coach (or the PT) clears it; the plan, the AI and anything the athlete
// swaps stay inside the limits.
import { useState } from 'react';
import type { AthleteRow, Me } from '../api';
import { isOn, RULES, saveRestrictions } from '../train/adjust';
import type { Restrictions } from '../train/adjust';

type R = Pick<Restrictions, 'noRun' | 'noJump' | 'noCut' | 'noFootLoad'>;
export const STEPS: { name: string; does: string; r: R }[] = [
  { name: 'Off feet', does: 'Upper body and core, seated or lying', r: { noFootLoad: true, noRun: true, noJump: true, noCut: true } },
  { name: 'Standing', does: 'Standing strength comes back', r: { noFootLoad: false, noRun: true, noJump: true, noCut: true } },
  { name: 'Running & sprinting', does: 'Straight-line running and sprint work', r: { noFootLoad: false, noRun: false, noJump: true, noCut: true } },
  { name: 'Jumping', does: 'Plyometrics and landings', r: { noFootLoad: false, noRun: false, noJump: false, noCut: true } },
  { name: 'Full training', does: 'Cutting and change of direction', r: { noFootLoad: false, noRun: false, noJump: false, noCut: false } },
];
const same = (a: R, b: R) => a.noRun === b.noRun && a.noJump === b.noJump && a.noCut === b.noCut && a.noFootLoad === b.noFootLoad;
const LBL = 'font-label text-[10px] tracking-[.08em] text-[#cfe0ff] uppercase';

export function Rehab({ me, athlete, start, onSaved, onCancel }: { me: Me; athlete: AthleteRow; start: Restrictions; onSaved: (r: Restrictions) => void; onCancel: () => void }) {
  const [r, setR] = useState<Restrictions>(start);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const step = STEPS.findIndex((s) => same(s.r, r));
  const save = () => { setBusy(true); setErr(null); saveRestrictions(athlete.id, me.profileId, r).then(() => onSaved(r)).catch((e) => setErr((e as Error).message)).finally(() => setBusy(false)); };
  const inp = 'h-11 w-full rounded-xl border border-[#2D7BFF]/40 bg-[#0a1534] px-3 text-[14px] text-white';
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px]"><div className="font-metric text-[20px] font-extrabold text-white">{athlete.first_name} {athlete.last_name} · Rehab &amp; return</div><div className="text-[13px] text-[#9db0d8]">Limits apply to the plan, the AI and anything the athlete swaps.</div></div>
        <button type="button" onClick={onCancel} className="h-10 px-4 rounded-xl border border-[#2D7BFF]/55 text-[13px] font-bold text-white">Cancel</button>
        <button type="button" disabled={busy} onClick={save} className="h-10 px-4 rounded-xl bg-[#FF7A1F] text-[13px] font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save limits'}</button>
      </div>
      {err && <div className="text-[13px] text-orange-400">{err}</div>}
      <div className="grid md:grid-cols-2 gap-5">
        <div className="flex flex-col gap-2">
          <div className={LBL}>Reason (the athlete sees this)</div>
          <input className={inp} value={r.note} onChange={(e) => setR({ ...r, note: e.target.value })} placeholder="e.g. Foot surgery, rehab with PT" />
          <div className={`${LBL} mt-2`}>Limits</div>
          {RULES.map((x) => (
            <label key={x.key} className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 cursor-pointer ${r[x.key] ? 'border-[#ff4d6d]/50 bg-[#ff4d6d]/[.06]' : 'border-[#2D7BFF]/25 bg-[#0a1534]'}`}>
              <span><span className="block text-[14px] font-semibold text-white">{x.label}</span><span className="block text-[12px] text-[#9db0d8]">Takes out {x.takesOut}</span></span>
              <input type="checkbox" checked={r[x.key]} onChange={(e) => setR({ ...r, [x.key]: e.target.checked })} className="w-5 h-5 accent-[#ff4d6d]" />
            </label>
          ))}
          <div className={`${LBL} mt-2`}>Review on</div>
          <input type="date" className={inp} value={r.until ?? ''} onChange={(e) => setR({ ...r, until: e.target.value || null })} />
          <div className="text-[12px] text-[#8ea3cf]">The limits end on this date unless you change them. Leave it empty to keep them until you do.</div>
        </div>
        <div className="flex flex-col gap-2">
          <div className={LBL}>Return steps</div>
          {STEPS.map((s, i) => {
            const on = i === step, past = step > i;
            return (
              <button key={s.name} type="button" onClick={() => setR({ ...r, ...s.r })}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left ${on ? 'border-[#FF7A1F] bg-[#FF7A1F]/15' : 'border-[#2D7BFF]/25 bg-[#0a1534]'}`}>
                <span className={`w-7 h-7 rounded-full grid place-items-center font-metric text-[12px] font-extrabold text-white ${on || past ? 'bg-[#FF7A1F]' : 'bg-[#13214a]'}`}>{i + 1}</span>
                <span className="flex-1"><span className="block text-[14px] font-semibold text-white">{s.name}</span><span className="block text-[12px] text-[#9db0d8]">{s.does}</span></span>
                <span className={`text-[12px] font-bold ${on ? 'text-[#FF9A4D]' : 'text-[#8ea3cf]'}`}>{on ? 'Now' : past ? 'Cleared' : 'Coach unlocks'}</span>
              </button>
            );
          })}
          <div className="rounded-xl border border-[#00E5FF]/40 bg-[#00E5FF]/[.07] px-3 py-2.5 text-[12.5px] text-[#c8f7ff]">Pick the step the athlete is cleared for, by you or the PT. The plan then adds that work back, dosed from the guides for the athlete's stage.{!isOn(r) ? ' No limits: the athlete trains the full plan.' : ''}</div>
        </div>
      </div>
    </div>
  );
}
