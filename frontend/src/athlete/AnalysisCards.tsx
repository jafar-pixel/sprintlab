// The right-hand cards of the Analysis screen: Movement Metrics, AI Coaching, Notes & Next Steps.
import { useEffect, useState } from 'react';
import { Bot, ClipboardList, Volume2, VolumeX } from 'lucide-react';
import type { Finding } from './analysis';
import type { VideoReport } from './studio';

const CARD = 'rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-4';
const TITLE = 'text-[20px] font-bold text-white';

/** Movement Metrics: the nine numbers of the clip, measured during the run (or the test). */
export function MetricsCard({ n, stepCount, hasTrack }: { n: Record<string, number>; stepCount: number | null; hasTrack: boolean }) {
  const v = (x: number | undefined | null, d = 0) => (x == null || !Number.isFinite(x) ? '—' : d ? x.toFixed(d) : String(Math.round(x)));
  const tiles: [string, string, string, boolean?][] = [
    ['Tracking', v(n.tracked_pct, 1), '%', true],
    ['Steps', stepCount ? String(stepCount) : '—', ''],
    ['Step Rate', v(n.step_rate_hz, 2), '/s'],
    ['Ground Contact', v(n.contact_ms), 'ms'],
    ['Contact Left', v(n.contact_left_ms), 'ms'],
    ['Contact Right', v(n.contact_right_ms), 'ms'],
    ['Trunk Lean', v(n.trunk_lean_deg, 1), '°'],
    ['L-R Knee Diff', v(n.knee_asym_pct, 1), '%'],
    ['Rhythm Var.', v(n.rhythm_cv_pct, 1), '%'],
  ];
  return (
    <div className={CARD}>
      <div className={TITLE}>Movement Metrics</div>
      {!hasTrack && <div className="text-[12px] text-[#8A9AB5] mt-1">Run pose on the clip to measure it.</div>}
      <div className="grid grid-cols-3 gap-2 mt-3">
        {tiles.map(([label, value, unit, accent]) => (
          <div key={label} className={`rounded-xl border px-3 py-2 ${accent ? 'border-[#2BFF88]/50 bg-[#2BFF88]/5 shadow-[inset_3px_0_0_#2BFF88]' : 'border-[#1C2A42] bg-[#0D1728]'}`}>
            <div className={`text-[12px] ${accent ? 'text-[#2BFF88]' : 'text-[#C9D4E5]'}`}>{label}</div>
            <div className={`text-[24px] leading-tight font-bold tabular-nums ${accent ? 'text-[#2BFF88]' : 'text-white'}`}>
              {value}{value !== '—' && unit && <span className="text-[14px] font-semibold ml-0.5">{unit === '/s' ? ' /s' : unit === '%' || unit === '°' ? unit : ` ${unit}`}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Coaching cues for the faults PROVEN measures on a clip. */
const CUE: Record<string, string> = {
  long_contact: 'Quick off the ground: hit and push the track away.',
  overstride: 'Land with your foot under your hips, not out in front.',
  low_knee_drive: 'Drive your knee up to hip height on every step.',
  trunk_control: 'Stay tall and keep your trunk still; let the legs do the work.',
  left_right: 'Match both legs: the same knee drive left and right.',
  rhythm_break: 'Keep the rhythm even: the same beat on every step.',
};
const sev = (s: string) => (s === 'priority' ? 0 : s === 'fix' ? 1 : 2);

function speak(text: string, on: boolean) {
  const ss = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!ss) return;
  ss.cancel();
  if (on) { const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; ss.speak(u); }
}

/** AI Coaching: the cue to give the athlete, from the AI analysis when there is one, else from the measured faults. */
export function AiCoachingCard({ report, findings, hasTrack, onJump, onAnalyze }: { report: VideoReport | null; findings: Finding[]; hasTrack: boolean; onJump: (t: number) => void; onAnalyze: () => void }) {
  const [talking, setTalking] = useState(false);
  const top = report?.findings.length ? [...report.findings].sort((a, b) => sev(a.severity) - sev(b.severity))[0] : null;
  const measured = [...findings].sort((a, b) => sev(a.severity) - sev(b.severity)).filter((f) => CUE[f.key]).slice(0, 2);
  const cue = top?.cues?.length ? top.cues.slice(0, 2).join(' ')
    : measured.length ? measured.map((f) => CUE[f.key]).join(' ')
    : hasTrack ? 'Good rep. Keep the same posture and rhythm on the next one.' : 'Run pose on the clip for coaching cues.';
  const at = top?.times_s?.[0] ?? measured[0]?.times?.[0];
  useEffect(() => () => speak('', false), []);
  return (
    <div className={CARD}>
      <div className="flex items-center gap-3">
        <Bot className="w-7 h-7 text-[#2D9BFF]" />
        <div className={TITLE}>AI Coaching</div>
        <button type="button" onClick={() => { const on = !talking; setTalking(on); speak(cue, on); }} aria-label={talking ? 'Stop' : 'Say it'}
          className="ml-auto w-10 h-10 rounded-xl grid place-items-center bg-[#FF7A1A]/20 text-[#FF9A4A] hover:bg-[#FF7A1A]/30">
          {talking ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>
      </div>
      <div className="mt-2 text-[16px] italic text-[#E6ECF5] leading-snug">“{cue}”</div>
      <div className="mt-2 flex items-center gap-3 text-[11px] text-[#5F7396]">
        <span>{top ? `From the AI analysis · ${top.title}` : measured.length ? `From the measured clip · ${measured.map((f) => f.name).join(', ')}` : ''}</span>
        {at != null && <button type="button" onClick={() => onJump(at)} className="text-[#FF9A4A] font-semibold whitespace-nowrap">See it ▸</button>}
        {!report && hasTrack && <button type="button" onClick={onAnalyze} className="ml-auto text-[#FF9A4A] font-semibold whitespace-nowrap">Analyze with AI</button>}
      </div>
    </div>
  );
}

/** Notes & Next Steps: a checklist for this clip, kept on this device. */
export function NextStepsCard({ videoId, findings, report }: { videoId: string; findings: Finding[]; report: VideoReport | null }) {
  const keys = new Set([...findings.map((f) => f.key), ...(report?.findings ?? []).map((f) => f.fault_key)]);
  const items = [
    ...(keys.has('left_right') ? ['Review left-right symmetry'] : []),
    ...[...findings].filter((f) => f.key !== 'left_right').sort((a, b) => sev(a.severity) - sev(b.severity)).slice(0, 2).map((f) => `Work on: ${f.name.toLowerCase()}`),
    'Compare to previous session',
    'Update training prescription',
  ];
  const store = `proven.nextsteps.${videoId}`;
  const [done, setDone] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(store) ?? '{}'); } catch { return {}; } });
  const toggle = (k: string) => setDone((d) => { const n = { ...d, [k]: !d[k] }; try { localStorage.setItem(store, JSON.stringify(n)); } catch { /* private mode */ } return n; });
  return (
    <div className={CARD}>
      <div className="flex items-center gap-3"><ClipboardList className="w-6 h-6 text-[#C9D4E5]" /><div className={TITLE}>Notes &amp; Next Steps</div></div>
      <div className="mt-3 flex flex-col gap-2.5">
        {items.map((k) => (
          <label key={k} className="flex items-center gap-3 text-[15px] text-[#E6ECF5] cursor-pointer">
            <input type="checkbox" checked={!!done[k]} onChange={() => toggle(k)} className="w-5 h-5 rounded border-[#5C6B82] bg-transparent accent-[#FF7A1A]" />
            <span className={done[k] ? 'line-through text-[#5F7396]' : ''}>{k}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
