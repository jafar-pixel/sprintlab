// Athlete Intelligence canvas: key results, development trend, baseline → latest with real-change
// status (published smallest real change, MDC95), limiters (coach-confirmed vs candidates),
// latest clips (open in Video Analysis) and invoices.
import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { bestOnly, sb } from '../../proven/cloud';
import { loadFindings } from '../../proven/decisions';
import type { ReviewFinding } from '../../proven/decisions';
import { loadMdc, mdcFor } from '../../proven/reliability';
import type { Mdc } from '../../proven/reliability';
import { QUALITIES } from '../Overview';
import { trendOf } from '../Reassess';
import type { Trend } from '../Reassess';
import { athleteVideos } from '../profile';
import { drillName } from '../api';
import type { AthleteRow, Video } from '../api';
import { fmtDate } from '../ui';
import { ageOn, levelText, typeOf } from '../questionnaire';
import { ClipThumb } from './media';
import { SMALLCAPS } from './DockLayout';
import { SERVICES, createInvoice, loadInvoices, money, setInvoiceStatus, today, totalCents } from './invoices';
import type { Invoice, InvoiceLine } from './invoices';

type Row = { exercise_key: string; metric: string; value: number; measured_at: string };
type Status = { text: string; tone: string };
const CARD = 'rounded-lg border border-[#26354B] bg-[#111D30] p-4 min-w-0';

/** A change counts only when it beats the published smallest real change; otherwise it is not claimed. */
export function changeStatus(t: Trend, mdc: number | undefined): Status {
  if (t.points.length < 2) return { text: 'One test', tone: '#9CB0CD' };
  if (mdc == null) return { text: 'Not confirmed · no reliability reference', tone: '#9CB0CD' };
  if (Math.abs(t.now - t.base) < mdc) return { text: 'Within measurement error', tone: '#E3B85F' };
  return t.better ? { text: 'Real improvement', tone: '#3CE8B2' } : { text: 'Real decline', tone: '#FF6B7A' };
}

export function AthleteIntel({ athlete, refreshKey, onEdit, onOpenClip }: { athlete: AthleteRow; refreshKey: number; onEdit: () => void; onOpenClip: (v: Video) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [mdc, setMdc] = useState<Record<string, Mdc>>({});
  const [finds, setFinds] = useState<ReviewFinding[]>([]);
  const [clips, setClips] = useState<Video[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    setRows(null);
    void loadMdc().then((m) => on && setMdc(m)).catch(() => undefined);
    void loadFindings(athlete.id, 6).then((f) => on && setFinds(f)).catch(() => on && setFinds([]));
    void athleteVideos(athlete.id).then((v) => on && setClips(v)).catch(() => on && setClips([]));
    if (sb) void sb.from('proven_measurements').select('exercise_key, metric, value, measured_at, attempt:proven_assessment_attempts(is_best)').eq('athlete_id', athlete.id).order('measured_at').limit(4000)
      .then(({ data }) => on && setRows(bestOnly(data) as Row[]));
    else setRows([]);
    return () => { on = false; };
  }, [athlete.id, refreshKey]);
  const trends = useMemo(() => (rows ? QUALITIES.map((q) => trendOf(q, rows)).filter(Boolean) as Trend[] : []), [rows]);
  const focus = trends.find((t) => t.q.key === sel) ?? trends[0] ?? null;
  const mdcOf = (t: Trend) => mdcFor(mdc[t.key], t.base);
  const confirmed = finds.filter((f) => f.decision === 'confirmed');
  const candidates = finds.filter((f) => f.decision !== 'confirmed' && f.decision !== 'rejected');
  const t = typeOf(athlete.level);
  const age = ageOn(athlete.date_of_birth ?? '');
  const sub = [t.type ? levelText(t.type, t.level) : null, [athlete.sport, athlete.position].filter(Boolean).join(' · ') || null, age != null ? `${age} yrs` : null].filter(Boolean).join(' · ');

  return (
    <div className="p-3 md:p-4 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <h1 className="text-[22px] leading-tight font-bold text-white truncate">{athlete.first_name} {athlete.last_name}</h1>
          <div className="text-[12.5px] text-[#9CB0CD] truncate">{sub || 'Profile not filled in'}</div>
        </div>
        <button type="button" onClick={onEdit} className="h-9 px-3 rounded-md border border-[#26354B] text-[12.5px] font-semibold text-[#E3EAF6] hover:bg-[#182A43] flex items-center gap-1.5"><Pencil className="w-4 h-4" />Edit profile</button>
      </div>

      {rows == null ? <div className="text-[13px] text-[#9CB0CD]">Loading…</div> : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {trends.slice(0, 2).map((tr) => (
              <button key={tr.q.key} type="button" onClick={() => setSel(tr.q.key)} className={`${CARD} text-left ${focus?.q.key === tr.q.key ? 'border-[#805029]' : ''}`}>
                <div className={SMALLCAPS}>{tr.q.name}</div>
                <div className="text-[26px] font-bold tabular-nums text-white mt-1">{tr.q.fmt(tr.now)}</div>
                <div className="text-[12px]" style={{ color: changeStatus(tr, mdcOf(tr)).tone }}>{changeStatus(tr, mdcOf(tr)).text}</div>
              </button>
            ))}
            {trends.length < 2 && Array.from({ length: 2 - trends.length }).map((_, i) => (
              <div key={i} className={CARD}><div className={SMALLCAPS}>Key result</div><div className="text-[26px] font-bold text-[#4A5A76] mt-1">—</div><div className="text-[12px] text-[#9CB0CD]">No test yet</div></div>
            ))}
            <div className={CARD}>
              <div className={SMALLCAPS}>Development priority</div>
              <div className="text-[20px] font-bold text-white mt-1 leading-tight">{confirmed[0]?.limiter || confirmed[0]?.name || '—'}</div>
              <div className="text-[12px] text-[#9CB0CD]">{confirmed.length ? 'Coach-confirmed limiter' : candidates.length ? `${candidates.length} candidate${candidates.length > 1 ? 's' : ''} to review` : 'No limiter found yet'}</div>
            </div>
          </div>

          <div className={CARD}>
            <div className="flex items-center gap-2 flex-wrap">
              <div className={`${SMALLCAPS} flex-1`}>Development trend{focus ? ` · ${focus.q.name}` : ''}</div>
              {trends.map((tr) => (
                <button key={tr.q.key} type="button" onClick={() => setSel(tr.q.key)} className={`h-7 px-2.5 rounded-md border text-[11.5px] font-semibold ${focus?.q.key === tr.q.key ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA]'}`}>{tr.q.name}</button>
              ))}
            </div>
            {focus ? <TrendChart t={focus} /> : <div className="h-40 grid place-items-center text-[13px] text-[#9CB0CD]">No test results yet. The trend starts with the first assessment.</div>}
          </div>

          <div className={CARD}>
            <div className={SMALLCAPS}>Baseline → latest</div>
            {trends.length ? (
              <table className="w-full mt-2 text-[13px]">
                <thead><tr className="text-[11px] text-[#9CB0CD] text-left"><th className="py-2 font-semibold">Measure</th><th className="font-semibold">Baseline</th><th className="font-semibold">Latest</th><th className="font-semibold">Change</th><th className="font-semibold">Status</th></tr></thead>
                <tbody>
                  {trends.map((tr) => {
                    const st = changeStatus(tr, mdcOf(tr));
                    const m = mdcOf(tr);
                    return (
                      <tr key={tr.q.key} className="border-t border-[#26354B]">
                        <td className="py-2.5 text-white">{tr.q.name}</td>
                        <td className="tabular-nums text-[#C8D6EA]">{tr.q.fmt(tr.base)}</td>
                        <td className="tabular-nums text-white font-semibold">{tr.q.fmt(tr.now)}</td>
                        <td className="tabular-nums text-[#C8D6EA]">{tr.points.length > 1 ? `${tr.changePct > 0 ? '+' : ''}${tr.changePct.toFixed(1)}%` : '—'}</td>
                        <td style={{ color: st.tone }} title={m != null ? `Smallest real change ${tr.q.fmt(m)}${mdc[tr.key]?.source === 'published' ? ' (published reference)' : ''}` : undefined}>{st.text}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : <div className="text-[13px] text-[#9CB0CD] mt-1">No results yet.</div>}
          </div>

          <div className={CARD}>
            <div className={SMALLCAPS}>Limiters</div>
            {!finds.length && <div className="text-[13px] text-[#9CB0CD] mt-1">None found yet. Limiters come from assessments and analyzed clips.</div>}
            <div className="flex flex-col gap-1.5 mt-2">
              {[...confirmed, ...candidates].slice(0, 8).map((f) => (
                <div key={f.id} className="flex items-center gap-2 rounded-md bg-[#0A1322] border border-[#26354B] px-3 py-2">
                  <span className="flex-1 min-w-0"><b className="block text-[13px] text-white truncate">{f.name}</b><span className="block text-[11.5px] text-[#9CB0CD] truncate">{f.testName} · {f.label} {f.value} · {fmtDate(f.sessionDate)}</span></span>
                  <span className="text-[11px] font-bold" style={{ color: f.decision === 'confirmed' ? '#3CE8B2' : '#E3B85F' }}>{f.decision === 'confirmed' ? 'Confirmed' : 'Candidate'}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      <div className={CARD}>
        <div className={SMALLCAPS}>Clips · {clips.length}</div>
        {!clips.length && <div className="text-[13px] text-[#9CB0CD] mt-1">No clips yet.</div>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 mt-2">
          {clips.slice(0, 12).map((v) => (
            <button key={v.id} type="button" onClick={() => onOpenClip(v)} className="text-left rounded-md border border-[#26354B] overflow-hidden hover:border-[#37C9FF]">
              <ClipThumb path={v.storage_path} className="aspect-video w-full" />
              <span className="block px-2 py-1.5"><b className="block text-[12px] text-white truncate">{v.title || drillName(v.drill)}</b><span className="block text-[11px] text-[#9CB0CD]">{fmtDate(v.recorded_on ?? v.created_at)}</span></span>
            </button>
          ))}
        </div>
      </div>

      <Invoices athlete={athlete} />
    </div>
  );
}

function TrendChart({ t }: { t: Trend }) {
  const pts = t.points;
  const lo = Math.min(...pts.map((p) => p.value)), hi = Math.max(...pts.map((p) => p.value));
  const y = (v: number) => (hi === lo ? 50 : 8 + 84 * (t.q.lowerIsBetter ? (v - lo) / (hi - lo) : (hi - v) / (hi - lo)));
  const x = (i: number) => (pts.length === 1 ? 50 : 3 + (94 * i) / (pts.length - 1));
  return (
    <div className="mt-2">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-44" role="img" aria-label={`${t.q.name} over ${pts.length} tests`}>
        {[25, 50, 75].map((g) => <line key={g} x1="0" x2="100" y1={g} y2={g} stroke="#26354B" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />)}
        {pts.length > 1 && <polyline points={pts.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} fill="none" stroke="#FF842B" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
        {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r="1.4" fill="#37C9FF" />)}
      </svg>
      <div className="flex justify-between text-[11px] text-[#9CB0CD] tabular-nums">{pts.map((p, i) => <span key={i}>{fmtDate(p.at)} · {t.q.fmt(p.value)}</span>).filter((_, i) => i === 0 || i === pts.length - 1)}</div>
      <div className="text-[11px] text-[#9CB0CD] mt-1">Higher on the chart is better.</div>
    </div>
  );
}

function Invoices({ athlete }: { athlete: AthleteRow }) {
  const [list, setList] = useState<Invoice[] | null>(null);
  const [making, setMaking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { let on = true; void loadInvoices(athlete.id).then((l) => on && setList(l)).catch((e) => { if (on) { setErr((e as Error).message); setList([]); } }); return () => { on = false; }; }, [athlete.id, tick]);
  const owed = (list ?? []).filter((i) => i.status === 'unpaid').reduce((s, i) => s + totalCents(i.lines), 0);
  const act = async (id: string, st: Invoice['status']) => { try { await setInvoiceStatus(id, st); setTick((x) => x + 1); } catch (e) { setErr((e as Error).message); } };
  return (
    <div className={CARD}>
      <div className="flex items-center gap-2">
        <div className={`${SMALLCAPS} flex-1`}>Invoices{owed ? ` · ${money(owed)} owed` : ''}</div>
        <button type="button" onClick={() => setMaking(true)} className="h-8 px-3 rounded-md bg-[#FF842B] text-[#10131A] text-[12px] font-bold flex items-center gap-1"><Plus className="w-4 h-4" />New invoice</button>
      </div>
      {err && <div className="text-[12px] text-[#E3B85F] mt-1">{err}</div>}
      {list && !list.length && <div className="text-[13px] text-[#9CB0CD] mt-1">No invoices yet. Make one any time, also for sessions already done.</div>}
      <div className="flex flex-col gap-1.5 mt-2">
        {(list ?? []).map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-md bg-[#0A1322] border border-[#26354B] px-3 py-2">
            <span className="flex-1 min-w-[160px]"><b className="block text-[13px] text-white">#{i.number} · {money(totalCents(i.lines))}</b>
              <span className="block text-[11.5px] text-[#9CB0CD] truncate">{fmtDate(i.issued_on)} · {i.lines.map((l) => l.description).join(', ') || 'No lines'}</span></span>
            <span className="text-[11px] font-bold uppercase" style={{ color: i.status === 'paid' ? '#3CE8B2' : i.status === 'void' ? '#9CB0CD' : '#E3B85F' }}>{i.status}</span>
            {i.status === 'unpaid' && <button type="button" onClick={() => void act(i.id, 'paid')} className="h-8 px-2.5 rounded-md border border-[#2F6E5C] text-[12px] font-semibold text-[#3CE8B2]">Mark paid</button>}
            {i.status !== 'void' && <button type="button" onClick={() => { if (confirm(`Void invoice #${i.number}?`)) void act(i.id, 'void'); }} className="h-8 px-2.5 rounded-md border border-[#26354B] text-[12px] text-[#9CB0CD]">Void</button>}
          </div>
        ))}
      </div>
      {making && <NewInvoice athlete={athlete} onClose={() => setMaking(false)} onSaved={() => { setMaking(false); setTick((x) => x + 1); }} />}
    </div>
  );
}

function NewInvoice({ athlete, onClose, onSaved }: { athlete: AthleteRow; onClose: () => void; onSaved: () => void }) {
  const [billTo, setBillTo] = useState(athlete.guardian_name || `${athlete.first_name} ${athlete.last_name}`);
  const [issued, setIssued] = useState(today());
  const [status, setStatus] = useState<'unpaid' | 'paid'>('unpaid');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const add = (s: typeof SERVICES[number]) => setLines([...lines, { description: s.name, service_date: issued, quantity: 1, unit_cents: s.cents }]);
  const upd = (i: number, p: Partial<InvoiceLine>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const IN = 'h-9 rounded-md bg-[#0A1322] border border-[#26354B] px-2 text-[13px] text-white';
  const save = async () => {
    if (!lines.length) { setErr('Add at least one line.'); return; }
    setBusy(true); setErr(null);
    try { await createInvoice(athlete.id, { bill_to: billTo, issued_on: issued, due_on: null, status, notes, lines }); onSaved(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-start justify-center overflow-y-auto p-3 pt-[5vh]" onClick={onClose}>
      <div role="dialog" aria-label="New invoice" className="w-full max-w-[640px] rounded-lg border border-[#4A6687] bg-[#111D30] text-[#E3EAF6] p-4 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
        <div className="text-[16px] font-bold text-white">New invoice · {athlete.first_name} {athlete.last_name}</div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[12px] text-[#C8D6EA]">Bill to<input className={`${IN} w-full mt-1`} value={billTo} onChange={(e) => setBillTo(e.target.value)} /></label>
          <label className="text-[12px] text-[#C8D6EA]">Invoice date<input type="date" className={`${IN} w-full mt-1`} value={issued} onChange={(e) => setIssued(e.target.value)} /></label>
        </div>
        <div>
          <div className="text-[12px] text-[#C8D6EA] mb-1">Add a service</div>
          <div className="flex flex-wrap gap-1.5">{SERVICES.map((s) => <button key={s.key} type="button" onClick={() => add(s)} className="h-9 px-3 rounded-md border border-[#26354B] text-[12.5px] font-semibold hover:bg-[#182A43]">{s.name} · {money(s.cents)}</button>)}
            <button type="button" onClick={() => setLines([...lines, { description: '', service_date: issued, quantity: 1, unit_cents: 0 }])} className="h-9 px-3 rounded-md border border-dashed border-[#4A6687] text-[12.5px] text-[#C8D6EA]">Other…</button></div>
        </div>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_130px_56px_80px_32px] gap-1.5 items-center">
            <input aria-label="Description" className={IN} value={l.description} onChange={(e) => upd(i, { description: e.target.value })} placeholder="Description" />
            <input aria-label="Service date" type="date" className={IN} value={l.service_date ?? ''} onChange={(e) => upd(i, { service_date: e.target.value })} />
            <input aria-label="Quantity" inputMode="decimal" className={IN} value={l.quantity} onChange={(e) => upd(i, { quantity: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} />
            <input aria-label="Price in dollars" inputMode="decimal" className={IN} value={l.unit_cents / 100} onChange={(e) => upd(i, { unit_cents: Math.round((Number(e.target.value.replace(/[^\d.]/g, '')) || 0) * 100) })} />
            <button type="button" aria-label="Remove line" onClick={() => setLines(lines.filter((_, k) => k !== i))} className="h-9 w-8 grid place-items-center text-[#9CB0CD] hover:text-[#FF9AA5]"><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-[#C8D6EA]">Status</span>
          {(['unpaid', 'paid'] as const).map((s) => <button key={s} type="button" onClick={() => setStatus(s)} className={`h-8 px-3 rounded-md border text-[12px] font-semibold capitalize ${status === s ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B]'}`}>{s}</button>)}
          <span className="flex-1" /><span className="text-[16px] font-bold tabular-nums text-white">{money(totalCents(lines))}</span>
        </div>
        <input className={IN} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Note (optional)" />
        {err && <div className="text-[12px] text-[#E3B85F]">{err}</div>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-md border border-[#26354B] text-[13px] font-semibold">Cancel</button>
          <button type="button" disabled={busy} onClick={() => void save()} className="flex-1 h-10 rounded-md bg-[#FF842B] text-[#10131A] text-[13px] font-bold disabled:opacity-50">{busy ? 'Saving…' : 'Save invoice'}</button>
        </div>
      </div>
    </div>
  );
}
