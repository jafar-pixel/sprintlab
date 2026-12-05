// Analyze: findings from the athlete's assessments, each with likely causes (ranked %), impact
// and confidence. The coach decides: Confirm (with the cause) · Change cause · Reject.
import { useCallback, useEffect, useState } from 'react';
import { decide, loadFindings } from '../proven/decisions';
import type { ReviewFinding } from '../proven/decisions';
import { Panel, Tag } from './ui';

export function FindingsReview({ athleteId, isCoach, onPrescribe }: { athleteId: string; isCoach: boolean; onPrescribe?: () => void }) {
  const [list, setList] = useState<ReviewFinding[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [changing, setChanging] = useState<string | null>(null);
  const load = useCallback(async () => { try { const l = await loadFindings(athleteId); setList(l); setOpen((o) => o ?? l.find((f) => f.decision === 'pending')?.id ?? l[0]?.id ?? null); } catch (e) { setErr((e as Error).message); } }, [athleteId]);
  useEffect(() => { void load(); }, [load]);
  const act = async (f: ReviewFinding, d: 'confirmed' | 'rejected') => {
    try { await decide(f, d, pick[f.id] ?? f.cause ?? f.causes[0]?.key ?? null); setChanging(null); await load(); } catch (e) { setErr((e as Error).message); }
  };
  if (!list) return null;
  const pending = list.filter((f) => f.decision === 'pending').length;
  const confirmed = list.filter((f) => f.decision === 'confirmed').length;
  return (
    <Panel title={`Findings from Analysis (${list.length})`} glow={pending > 0}
      right={<span className="flex items-center gap-2">{pending > 0 && <Tag tone="orange">{pending} to review</Tag>}{confirmed > 0 && onPrescribe && <button type="button" onClick={onPrescribe} className="text-[12px] font-bold text-[#FF7A1A]">Prescribe →</button>}</span>}>
      {err && <div className="text-xs text-orange-400 mb-2">{err}</div>}
      {!list.length ? <div className="text-[12px] text-[#8A9AB5]">No findings yet. They appear here after an assessment is saved.</div> : (
        <div className="flex flex-col gap-2">
          {list.map((f) => {
            const isOpen = open === f.id;
            const chosen = pick[f.id] ?? f.cause ?? f.causes[0]?.key;
            const decided = f.decision !== 'pending';
            return (
              <div key={f.id} className={`rounded-xl border ${f.decision === 'rejected' ? 'border-[#1C2A42] opacity-60' : f.decision === 'confirmed' ? 'border-[#22C55E]/50' : 'border-[#FF7A1A]/60'} bg-[#0A1424]`}>
                <button type="button" onClick={() => setOpen(isOpen ? null : f.id)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left">
                  <Tag tone="red">Limiter</Tag>
                  <div className="flex-1 min-w-0">
                    <div className="text-[14px] font-bold text-white truncate">{f.name}</div>
                    <div className="text-[11px] text-[#8A9AB5]">{f.testName || f.test} · Impact: <b className="text-white">{f.impact}</b> · Confidence: <b className="text-white">{Math.round(f.confidence * 100)}%</b> · {f.sessionDate}</div>
                  </div>
                  {f.decision === 'confirmed' && <Tag tone="green">Confirmed</Tag>}
                  {f.decision === 'rejected' && <Tag tone="muted">Rejected</Tag>}
                  <span className="text-[#8A9AB5]">{isOpen ? '▴' : '▾'}</span>
                </button>
                {isOpen && (
                  <div className="px-3 pb-3 grid md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-3">
                    <div>
                      <div className="text-[12px] font-bold text-white mb-1">What happened</div>
                      <div className="text-[12px] text-[#B8C4D8]"><span className="text-[#EF4444]">●</span> {f.label}: <b className="text-white">{f.value}</b> <span className="text-[#8A9AB5]">(limit {f.rule})</span></div>
                      {f.note && <div className="text-[11px] text-[#8A9AB5] mt-1">Coach note: {f.note}</div>}
                    </div>
                    <div>
                      <div className="text-[12px] font-bold text-white mb-1">Likely causes (ranked)</div>
                      <div className="flex flex-col gap-1">
                        {f.causes.map((c) => {
                          const on = c.key === chosen;
                          const canPick = isCoach && (!decided || changing === f.id);
                          return (
                            <button key={c.key} type="button" disabled={!canPick} onClick={() => setPick((p) => ({ ...p, [f.id]: c.key }))}
                              className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border text-left ${on ? 'border-[#FF7A1A] bg-[#FF7A1A]/10' : 'border-[#1C2A42]'} ${canPick ? 'cursor-pointer' : 'cursor-default'}`}>
                              <span className={`w-4 h-4 rounded-sm grid place-items-center text-[10px] font-black ${on ? 'bg-[#FF7A1A] text-black' : 'border border-[#3A4A66]'}`}>{on ? '✓' : ''}</span>
                              <span className="flex-1 text-[12px] text-white">{c.label}</span>
                              <span className="w-16 h-1.5 rounded-full bg-[#1C2A42] overflow-hidden"><span className="block h-full bg-[#FF7A1A] proven-bar" style={{ width: `${c.pct}%` }} /></span>
                              <span className="w-9 text-right text-[11px] font-bold text-[#FFB066]">{c.pct}%</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {isCoach && (
                      <div className="md:col-span-2 grid grid-cols-3 gap-2 mt-1">
                        <button type="button" onClick={() => void act(f, 'confirmed')} className="h-12 rounded-lg bg-gradient-to-b from-[#22C55E] to-[#15803D] text-white text-left px-3">
                          <div className="text-[14px] font-black">✓ Confirm</div><div className="text-[10px] opacity-85">Accept finding, cause and plan</div>
                        </button>
                        <button type="button" onClick={() => setChanging(changing === f.id ? null : f.id)} className={`h-12 rounded-lg border text-left px-3 ${changing === f.id ? 'border-[#22D3EE] bg-[#22D3EE]/10' : 'border-[#2A3A56] bg-[#111E33]'}`}>
                          <div className="text-[14px] font-black text-white">⇄ Change Cause</div><div className="text-[10px] text-[#8A9AB5]">{changing === f.id ? 'pick a cause, then Confirm' : 'Select a different cause'}</div>
                        </button>
                        <button type="button" onClick={() => void act(f, 'rejected')} className="h-12 rounded-lg bg-gradient-to-b from-[#B91C1C] to-[#7F1D1D] text-white text-left px-3">
                          <div className="text-[14px] font-black">✕ Reject</div><div className="text-[10px] opacity-85">Not a current priority</div>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
